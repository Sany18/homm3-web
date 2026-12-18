#!/usr/bin/env python3
"""Збирає vcmi/uk.data + vcmi/uk.data.js (emscripten-пакет українізації) з розпакованого HD-пакета.

  python3 -I tools/build-uk-data.py <каталог Pack_Ukr_*> [<каталог vcmi>]

Джерело: HoMM3 HD Pack - Ukr (Inno Setup; розпаковується `innoextract`), каталог `_HD3_Data/Packs/Pack_Ukr_*`.
Розкладка у віртуальній ФС VCMI (filesystem.json: «Data» як dir має пріоритет над lod):
  *.h3m, *.tut           -> /Maps/     (мапи; бракуючі беремо з en.data, як і раніше)
  *.TXT, *.FNT, *.bmp,
  *.H3C                  -> /Data/     (тексти cp1251, кириличні шрифти, меню, кампанії)
  *.DEF                  -> /Sprites/
Не беремо: Pack.ini (службовий), CRANIM.TXT (анімації, без тексту).
"""
import json, re, struct, sys
from pathlib import Path

SKIP = {'pack.ini', 'cranim.txt'}

def read_pkg(vcmi: Path, name: str):
    meta = json.loads(re.search(r'loadPackage\((\{.*?\})\);\s*\n', (vcmi / f'{name}.data.js').read_text(), re.S).group(1))
    blob = (vcmi / f'{name}.data').read_bytes()
    return {f['filename']: blob[f['start']:f['end']] for f in meta['files']}

def main():
    pack = Path(sys.argv[1])
    vcmi = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / 'vcmi'
    files = {}
    for f in sorted(pack.iterdir()):
        if not f.is_file() or f.name.lower() in SKIP:
            continue
        ext = f.suffix.lower()
        if ext in ('.h3m', '.tut'):
            files[f'/Maps/{f.name}'] = f.read_bytes()
        elif ext == '.def':
            files[f'/Sprites/{f.name}'] = f.read_bytes()
        elif ext in ('.txt', '.fnt', '.bmp', '.h3c'):
            files[f'/Data/{f.name}'] = f.read_bytes()
        else:
            print('пропущено:', f.name)
    # мапи, яких немає в українському пакеті (напр. Land of Titans (Allied)), лишаються англійськими
    low = {k.lower() for k in files}
    for k, v in read_pkg(vcmi, 'en').items():
        if k.lower() not in low:
            files[k] = v
            print('з en.data:', k)

    out, meta, pos = bytearray(), [], 0
    for name, data in files.items():
        meta.append({'filename': name, 'start': pos, 'end': pos + len(data)})
        out += data
        pos += len(data)
    (vcmi / 'uk.data').write_bytes(out)

    js = (vcmi / 'ru.data.js').read_text()
    js = js.replace("'ru.data'", "'uk.data'")
    js = js.replace('Module[\'FS_createPath\']("/", "Maps", true, true);',
                    '\n'.join(f'Module[\'FS_createPath\']("/", "{d}", true, true);' for d in ('Maps', 'Data', 'Sprites')))
    js = re.sub(r'loadPackage\(\{.*\}\);', lambda _: 'loadPackage(' + json.dumps({'files': meta, 'remote_package_size': pos}) + ');', js, flags=re.S)
    assert 'uk.data' in js and '"Sprites"' in js
    (vcmi / 'uk.data.js').write_text(js)
    print(f'uk.data: {len(files)} файлів, {pos} байт')

main()
