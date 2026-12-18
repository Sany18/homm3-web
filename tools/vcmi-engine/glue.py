"""Page-side changes to the engine's JS glue. Usage: glue.py <vcmiclient.js from emcc> <result.js>

- Module.HEAP*: the launcher's save hook (fsUpdate) reads Module.HEAPU8, which this emsdk does not export: without it
  saves never reach IndexedDB.
- A trap in a thread reaches the page without its stack: the thread sends it first (window.__homm3ThreadCrash, crash.js).
- __homm3Now: called whenever the engine reads the clock. A frozen main thread spins in such a loop, so this is the only
  place that can still tell where it is stuck (crash.js, watch()).
Every step does nothing when it was already applied.
"""
import re
import sys

s = open(sys.argv[1], encoding='utf-8').read()
if 'Module["HEAPU8"]=HEAPU8=new ' not in s:
    s, n = re.subn(r'(?<![\w"\]])(HEAP(?:8|16|U8|U16|32|U32|F32|F64|64|U64))=new ', lambda m: 'Module["%s"]=%s=new ' % (m[1], m[1]), s, count=10)
    assert n == 10, n
if '__homm3Now' not in s:
    for old, new in (
        ('self.onunhandledrejection=e=>{throw e.reason||e};',
         'self.onunhandledrejection=e=>{throw e.reason||e};Error.stackTraceLimit=30;'
         'self.addEventListener("error",e=>{const t=e.error&&e.error.stack;if(t)postMessage({cmd:"threadCrash",stack:String(t)})});'),
        ('else if(cmd==="callHandler"){',
         'else if(cmd==="threadCrash"){globalThis.__homm3ThreadCrash?.(d.stack)}else if(cmd==="callHandler"){'),
        ('_emscripten_get_now=()=>performance.timeOrigin+performance.now()',
         '_emscripten_get_now=()=>{globalThis.__homm3Now&&globalThis.__homm3Now();return performance.timeOrigin+performance.now()}'),
    ):
        assert s.count(old) == 1, (s.count(old), old)
        s = s.replace(old, new)
open(sys.argv[2], 'w', encoding='utf-8').write(s)
