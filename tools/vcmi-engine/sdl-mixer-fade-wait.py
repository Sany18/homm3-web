"""SDL_mixer 2.8 for Emscripten: no waiting for a fade-out on the browser's main thread. Usage: sdl-mixer-fade-wait.py <SDL_mixer source dir>

Mix_FreeMusic and Mix_FadeInMusicPos wait (SDL_Delay loop) until the playing music has faded out. The fade only moves in the
audio callback, and in the browser that callback runs on the main thread: called there, the loop never ends and the game
freezes (seen on Android phones at the change of a week, the main thread stuck in Mix_FreeMusic -> SDL_Delay). On the main
thread skip the wait: the old music is halted at once, as after a finished fade."""
import pathlib, sys
p = pathlib.Path(sys.argv[1]) / 'src/music.c'
s = p.read_text()
if 'AlterSpace' in s:
    sys.exit(0)
def sub(a, b):
    global s
    if s.count(a) != 1:
        sys.exit(f'sdl-mixer-fade-wait: {s.count(a)} matches of {a[:60]!r}')
    s = s.replace(a, b)
sub('#include "SDL_timer.h"\n', '''#include "SDL_timer.h"
#ifdef __EMSCRIPTEN__
#include <emscripten/threading.h>
/* AlterSpace: the audio callback runs on the browser's main thread, a fade-out never ends while that thread waits for it */
#define FADE_WAIT_POSSIBLE() (!emscripten_is_main_browser_thread())
#else
#define FADE_WAIT_POSSIBLE() 1
#endif
''')
sub('while (music_active && music->fading == MIX_FADING_OUT) {',
    'while (FADE_WAIT_POSSIBLE() && music_active && music->fading == MIX_FADING_OUT) {')
sub('while (music_playing && (music_playing->fading == MIX_FADING_OUT)) {',
    'while (FADE_WAIT_POSSIBLE() && music_playing && (music_playing->fading == MIX_FADING_OUT)) {')
p.write_text(s)
print('sdl-mixer-fade-wait: patched', p)
