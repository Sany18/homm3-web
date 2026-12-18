#!/usr/bin/env python3
"""Pack your HoMM3 maps into the English language pack the launcher loads: homm-3/vcmi/en.data (+ en.data.js).

    python3 tools/pack-maps.py <your HoMM3 folder>/Maps

The pack is an Emscripten file_packager package mounted at /Maps; en.data.js (the loader, kept in the repo) gets the new
list of files and offsets. Takes *.h3m and *.tut.
"""
import json, os, re, sys

maps = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)
vcmi = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'homm-3', 'vcmi')
names = sorted(n for n in os.listdir(maps) if n.lower().endswith(('.h3m', '.tut')))
if not names:
    sys.exit('no .h3m maps in ' + maps)
meta, pos = [], 0
with open(os.path.join(vcmi, 'en.data'), 'wb') as out:
    for n in names:
        data = open(os.path.join(maps, n), 'rb').read()
        out.write(data)
        meta.append({'filename': '/Maps/' + n, 'start': pos, 'end': pos + len(data)})
        pos += len(data)
js_path = os.path.join(vcmi, 'en.data.js')
js = open(js_path, encoding='utf-8').read()
js = re.sub(r'loadPackage\(\{.*\}\);', lambda _: 'loadPackage(' + json.dumps({'files': meta, 'remote_package_size': pos}) + ');',
            js, flags=re.S)
open(js_path, 'w', encoding='utf-8').write(js)
print('en.data: %d maps, %.1f MB' % (len(names), pos / 1e6))
