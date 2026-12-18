"""Emscripten 4.0.23: signal the end of a proxied call before unlocking its mutex. Usage: proxy-finish-order.py <emscripten dir>

A thread that asks the main thread for something (every console line, every file operation) waits with the context of the
call on its own stack. The main thread set the state, unlocked the mutex and only then signalled the condition: the waiting
thread could already have returned, and the signal was written over its stack. Seen as AI turns that never end and traps at
random places. The fix of emscripten-core/emscripten#26582 (5.0.4); the engine stays at 4.0.23 (build.sh)."""
import pathlib, sys
p = pathlib.Path(sys.argv[1]) / 'system/lib/pthread/proxying.c'
s = p.read_text()
bad = '    pthread_mutex_unlock(&ctx->sync.mutex);\n    pthread_cond_signal(&ctx->sync.cond);\n'
good = '    pthread_cond_signal(&ctx->sync.cond);\n    pthread_mutex_unlock(&ctx->sync.mutex);\n'
if s.count(good) == 2 and not s.count(bad):
    sys.exit(0)
if s.count(bad) != 2:
    sys.exit(f'proxy-finish-order: {s.count(bad)} places, 2 expected')
p.write_text(s.replace(bad, good))
print('proxy-finish-order: patched', p)
