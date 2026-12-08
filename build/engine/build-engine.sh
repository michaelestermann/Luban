#!/bin/bash
# Builds the 3D printing slicer: LunarSlicer (Snapmaker's CuraEngine fork, carried forward by rmcc) merged with CuraEngine 5.14.1,
# every dependency compiled from source. The result goes to resources/engine/<platform>-<arch>.
# Needs cmake, ninja, python3 and a C++20 compiler (on Windows: Visual Studio, run from Git Bash).
# Usage: build/engine/build-engine.sh [arm64|x64]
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
    MINGW*|MSYS*|CYGWIN*) PLATFORM=windows ;;
    *) echo "unsupported platform $(uname -s)"; exit 1 ;;
esac
ARCH="${1:-$(uname -m)}"
case "$ARCH" in
    arm64|aarch64|armv8) ARCH=arm64; CONAN_ARCH=armv8 ;;
    x64|x86_64|amd64) ARCH=x64; CONAN_ARCH=x86_64 ;;
    *) echo "unsupported arch $ARCH"; exit 1 ;;
esac

WORK="${ENGINE_WORK_DIR:-$ROOT/local/engine-build}"
OUT="$ROOT/resources/engine/$PLATFORM-$ARCH"
SRC="$WORK/LunarSlicer"
RUNTIME="$WORK/runtime-$PLATFORM-$ARCH"
export CONAN_HOME="$WORK/conan"

PYTHON="$(command -v python3 || command -v python)"
EXE=LunarSlicer
VENV_BIN=bin
if [ "$PLATFORM" = windows ]; then
    EXE=LunarSlicer.exe
    VENV_BIN=Scripts
fi

mkdir -p "$WORK"

if [ ! -x "$WORK/venv/$VENV_BIN/conan" ] && [ ! -x "$WORK/venv/$VENV_BIN/conan.exe" ]; then
    "$PYTHON" -m venv "$WORK/venv"
    "$WORK/venv/$VENV_BIN/python" -m pip install -q "conan>=2.7,<3"
fi
CONAN="$WORK/venv/$VENV_BIN/conan"

if [ ! -d "$CONAN_HOME/profiles" ] || [ ! -f "$CONAN_HOME/profiles/cura.jinja" ]; then
    "$CONAN" config install "$CONAN_CONFIG"
    "$CONAN" profile detect --exist-ok
fi
cp "$__dirname/conan-profile" "$CONAN_HOME/profiles/luban"
# when a project's own download server is unreachable, the same source archive from Conan Center's backup (checked against the recipe's checksum)
if ! grep -q "core.sources:download_urls" "$CONAN_HOME/global.conf" 2>/dev/null; then
    echo 'core.sources:download_urls=["origin", "https://c3i.jfrog.io/artifactory/conan-center-backup-sources/"]' >> "$CONAN_HOME/global.conf"
fi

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
        "$PYTHON" "$__dirname/resolve-merge.py" src/slicer.cpp
        git add src/slicer.cpp
        git -c user.name=luban-build -c user.email=luban-build@localhost commit -q --no-edit
    fi
fi

# --build='*': no prebuilt binaries from the conan remotes, everything is compiled here
# runtime_deploy: the shared libraries of the dependencies, to ship next to the engine
rm -rf "$RUNTIME"
"$CONAN" build . -pr:h luban -s:h arch="$CONAN_ARCH" --build='*' -s build_type=Release \
    --deployer=runtime_deploy --deployer-folder="$RUNTIME"

ENGINE="$(find build -type f -name "$EXE" -path '*Release*' | head -1)"

rm -rf "$OUT"
mkdir -p "$OUT"
cp "$ENGINE" "$OUT/"
cp LICENSE "$OUT/LICENSE.LunarSlicer"

if [ "$PLATFORM" = macos ]; then
    # bundle the shared libraries next to the engine
    for lib in $(otool -L "$OUT/LunarSlicer" | awk '/@rpath/ {print $1}'); do
        name="${lib#@rpath/}"
        cp -L "$RUNTIME/$name" "$OUT/$name"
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
elif [ "$PLATFORM" = linux ]; then
    # the libraries the engine loads, once each under the name it asks for, found next to it ($ORIGIN)
    pending=("$OUT/LunarSlicer")
    while [ ${#pending[@]} -gt 0 ]; do
        file="${pending[0]}"
        pending=("${pending[@]:1}")
        for name in $(readelf -d "$file" | awk '/NEEDED/ {gsub(/[][]/, "", $5); print $5}'); do
            if [ -e "$RUNTIME/$name" ] && [ ! -e "$OUT/$name" ]; then
                cp -L "$RUNTIME/$name" "$OUT/$name"
                pending+=("$OUT/$name")
            fi
        done
    done
    for file in "$OUT/LunarSlicer" "$OUT"/*.so*; do
        if [ -e "$file" ]; then
            patchelf --set-rpath '$ORIGIN' "$file"
        fi
    done
else
    cp "$RUNTIME"/*.dll "$OUT/" 2>/dev/null || true
    # the Visual C++ runtime next to the engine, as the previous engine shipped it: no redistributable to install
    VS="$("/c/Program Files (x86)/Microsoft Visual Studio/Installer/vswhere.exe" -latest -property installationPath | tr -d '\r')"
    CRT="$(find "$(cygpath -u "$VS")/VC/Redist/MSVC" -type d -path '*/x64/Microsoft.VC*.CRT' ! -path '*onecore*' | sort | tail -1)"
    cp "$CRT"/*.dll "$OUT/"
fi

"$OUT/$EXE" help 2>&1 | grep -m1 "version" || true
echo "engine written to $OUT"
ls -l "$OUT"
