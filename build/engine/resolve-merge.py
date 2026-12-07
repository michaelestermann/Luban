"""Resolves the one conflict of merging CuraEngine 5.14.1 into LunarSlicer: keep the colour slicing, take upstream's log line."""
import re
import sys

path = sys.argv[1]
with open(path, encoding='utf-8') as f:
    source = f.read()

conflict = re.compile(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n', re.S)
blocks = conflict.findall(source)
if len(blocks) != 1 or 'buildColorFace' not in blocks[0][0] or 'Slice of mesh took' not in blocks[0][1]:
    sys.exit(f'unexpected merge conflict in {path}')

resolved = '''    if (colorful_slicing_enable) {
        buildColorFace(*mesh, zbbox, layers);
    }

''' + blocks[0][1]

with open(path, 'w', encoding='utf-8') as f:
    f.write(conflict.sub(lambda _: resolved, source, count=1))
