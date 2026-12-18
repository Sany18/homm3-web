"""Names for the stack of a crash report: symbols.py '<report text or stack>' [symbols file]

Reports carry wasm function numbers ("f21967:476b8a<f4481<f33", innermost first). The numbers belong to one build:
vcmiclient.<version>.symbols.xz next to this script is written by build.sh together with the engine.
"""
import lzma
import pathlib
import re
import subprocess
import sys

path = sys.argv[2] if len(sys.argv) > 2 else sorted(pathlib.Path(__file__).parent.glob('*.symbols.xz'))[-1]
raw = (lzma.open if str(path).endswith('.xz') else open)(path, 'rt', encoding='utf-8').read()
names = dict(line.split(':', 1) for line in raw.splitlines() if ':' in line)
for number in re.findall(r'\bf(\d+)|wasm-function\[(\d+)\]', sys.argv[1]):
    number = number[0] or number[1]
    name = re.sub(r'\\([0-9a-f]{2})', lambda m: chr(int(m[1], 16)), names.get(number, '?'))
    if name.startswith('_Z'):
        name = subprocess.run(['c++filt', name if sys.platform != 'darwin' else '_' + name], capture_output=True, text=True).stdout.strip() or name
    print('f' + number, name[:240])
