"""SDL 2.32 for Emscripten: real audio locking. Usage: sdl-audio-lock.py <SDL source dir>

Upstream stubs LockDevice/UnlockDevice, right only without threads. Here SDL's callback runs on the browser's main thread
while the engine calls SDL_mixer from workers: a worker seeking (or freeing) an ogg the callback is decoding corrupts the
heap. Use SDL's default mixer lock and take it in the callback. The callback never waits for it (the main thread must not
block): a busy lock gives one silent buffer."""
import pathlib, sys
p = pathlib.Path(sys.argv[1]) / 'src/audio/emscripten/SDL_emscriptenaudio.c'
s = p.read_text()
if 'AlterSpace' in s:
    sys.exit(0)
def sub(a, b):
    global s
    if s.count(a) != 1:
        sys.exit(f'sdl-audio-lock: {s.count(a)} matches of {a[:60]!r}')
    s = s.replace(a, b)
sub('''static void EMSCRIPTENAUDIO_LockOrUnlockDeviceWithNoMixerLock(SDL_AudioDevice *device)
{
}

''', '')
sub('''    impl->LockDevice = impl->UnlockDevice = EMSCRIPTENAUDIO_LockOrUnlockDeviceWithNoMixerLock;
''', '')
head = '''    if (!SDL_AtomicGet(&this->enabled) || SDL_AtomicGet(&this->paused)) {
        if (this->stream) {
            SDL_AudioStreamClear(this->stream);
        }

        SDL_memset(this->work_buffer, this->spec.silence, this->spec.size);
        FeedAudioDevice(this, this->work_buffer, this->spec.size);
        return;
    }
'''
sub(head, head + '''
    /* AlterSpace: the mixer is used from other threads, see the lock in SDL_audio.c. Never wait on the main thread. */
    if (SDL_TryLockMutex(this->mixer_lock) != 0) {
        SDL_memset(this->work_buffer, this->spec.silence, this->spec.size);
        FeedAudioDevice(this, this->work_buffer, this->spec.size);
        return;
    }
''')
a = s.index('static void HandleAudioProcess(_THIS)')
b = s.index('static void HandleCaptureProcess(_THIS)')
body = s[a:b]
tail = '    FeedAudioDevice(this, this->work_buffer, this->spec.size);\n}'
if body.count(tail) != 1:
    sys.exit('sdl-audio-lock: end of HandleAudioProcess not found')
s = s[:a] + body.replace(tail, '    SDL_UnlockMutex(this->mixer_lock);\n' + tail) + s[b:]
p.write_text(s)
print('sdl-audio-lock: patched', p)
