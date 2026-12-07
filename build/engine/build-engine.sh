#!/bin/bash
# Builds the 3D printing slicer: LunarSlicer (Snapmaker's CuraEngine fork, carried forward by rmcc) merged with CuraEngine 5.14.1,
# every dependency compiled from source. The result goes to resources/engine/<platform>-<arch>.
# Needs cmake, ninja, python3 and a C++20 compiler. Usage: build/engine/build-engine.sh [arm64|x64]
set -euo pipefail

__dirname="$(CDPATH= cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$__dirname/../.." && pwd)"

LUNAR_REPO=https://github.com/rmcc/LunarSlicer.git
LUNAR_COMMIT=595c00a2b46ee3649b989ef2f1f8dc509a729718
CURA_REPO=https://github.com/Ultimaker/CuraEngine.git
CURA_TAG=5.14.1
CONAN_CONFIG=https://github.com/ultimaker/conan-config.git

case "$(uname -s)" in
    Darwin) PLATFORM=macos ;;
    Linux) PLATFORM=linux ;;
    *) echo "unsupported platform $(uname -s)"; exit 1 ;;
esac
ARCH="${1:-$(uname -m)}"
case "$ARCH" in
    arm64|aarch64|armv8) ARCH=arm64; CONAN_ARCH=armv8 ;;
    x64|x86_64) ARCH=x64; CONAN_ARCH=x86_64 ;;
    *) echo "unsupported arch $ARCH"; exit 1 ;;
esac

WORK="${ENGINE_WORK_DIR:-$ROOT/local/engine-build}"
OUT="$ROOT/resources/engine/$PLATFORM-$ARCH"
SRC="$WORK/LunarSlicer"
export CONAN_HOME="$WORK/conan"

mkdir -p "$WORK"

if [ ! -x "$WORK/venv/bin/conan" ]; then
    python3 -m venv "$WORK/venv"
    "$WORK/venv/bin/pip" install -q "conan>=2.7,<3"
fi
CONAN="$WORK/venv/bin/conan"

if [ ! -d "$CONAN_HOME/profiles" ] || [ ! -f "$CONAN_HOME/profiles/cura.jinja" ]; then
    "$CONAN" config install "$CONAN_CONFIG"
    "$CONAN" profile detect --exist-ok
fi
cp "$__dirname/conan-profile" "$CONAN_HOME/profiles/luban"

if [ ! -d "$SRC/.git" ]; then
    git clone "$LUNAR_REPO" "$SRC"
fi
cd "$SRC"
if ! git rev-parse -q --verify luban >/dev/null; then
    git fetch -q origin
    git fetch -q "$CURA_REPO" "refs/tags/$CURA_TAG:refs/tags/$CURA_TAG"
    git checkout -q -B luban "$LUNAR_COMMIT"
    if ! git -c user.name=luban-build -c user.email=luban-build@localhost merge -q --no-edit "$CURA_TAG"; then
        # the only conflict: LunarSlicer's colour slicing call next to upstream's new timer log line
        python3 "$__dirname/resolve-merge.py" src/slicer.cpp
        git add src/slicer.cpp
        git -c user.name=luban-build -c user.email=luban-build@localhost commit -q --no-edit
    fi
fi

# --build='*': no prebuilt binaries from the conan remotes, everything is compiled here
"$CONAN" build . -pr:h luban -s:h arch="$CONAN_ARCH" --build='*' -s build_type=Release

rm -rf "$OUT"
mkdir -p "$OUT"
cp build/Release/LunarSlicer "$OUT/"
cp LICENSE "$OUT/LICENSE.LunarSlicer"

if [ "$PLATFORM" = macos ]; then
    # bundle the shared libraries next to the engine
    for lib in $(otool -L "$OUT/LunarSlicer" | awk '/@rpath/ {print $1}'); do
        name="${lib#@rpath/}"
        found="$(find "$CONAN_HOME/p" -path "*/p/lib/$name" | head -1)"
        cp -L "$found" "$OUT/$name"
        chmod u+w "$OUT/$name"
        install_name_tool -id "@rpath/$name" "$OUT/$name"
    done
    # no paths into the build machine's conan cache: everything is found next to the engine
    for file in "$OUT/LunarSlicer" "$OUT"/*.dylib; do
        for rpath in $(otool -l "$file" | awk '/LC_RPATH/ {getline; getline; print $2}'); do
            install_name_tool -delete_rpath "$rpath" "$file"
        done
    done
    install_name_tool -add_rpath @executable_path "$OUT/LunarSlicer"
    for lib in "$OUT"/*.dylib; do
        install_name_tool -add_rpath @loader_path "$lib"
    done
    codesign --force -s - "$OUT"/*.dylib "$OUT/LunarSlicer"
fi

"$OUT/LunarSlicer" help 2>&1 | grep -m1 "version"
echo "engine written to $OUT"
