#!/usr/bin/env bash
# Builds the VCMI 1.6.8 wasm client and its data pack natively (no Docker):
#   tools/vcmi-engine/build.sh <workdir>     result: vcmi/vcmiclient.1.6.8-0.{js,wasm}, vcmi/vcmi.data.1.6.8{,.js}
# OUT=<dir> puts the result elsewhere (to compare it with the engine in use before replacing it).
# Needs git, cmake, python3 >= 3.10 (PYTHON=... to choose one), ~6 GB of disk.
#  - vcmi-1.6.8-html5.patch: everything on top of the vcmi/vcmi tag 1.6.8: the HTML5 client of caiiiycuk/vcmi-wasm (that
#    repository is gone from GitHub), video through a minimal ffmpeg, vcmi_html5_resize() for the page.
#  - sdl-audio-lock.py: SDL's Emscripten driver has no audio lock; without it the engine's threads corrupt the heap.
#  - sdl-mixer-fade-wait.py: SDL_mixer waits on the main thread for a fade-out that only the main thread can advance (freeze).
#  - proxy-finish-order.py: a race of Emscripten's proxied calls that overwrote the stack of the waiting thread.
# Emscripten stays at 4.0.23: with 6.0.x the engine did not find config/filesystem.json at startup.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; mkdir -p "$1"; W="$(cd "$1" && pwd)"; G="${OUT:-$HERE/../../vcmi}"; J="${JOBS:-10}"
export EMSDK_PYTHON="${PYTHON:-$(command -v python3)}"
[ -d "$W/emsdk" ] || git clone --depth 1 https://github.com/emscripten-core/emsdk "$W/emsdk"
"$W/emsdk/emsdk" install 4.0.23; "$W/emsdk/emsdk" activate 4.0.23
export EM_CONFIG="$W/emsdk/.emscripten" PATH="$W/emsdk/upstream/emscripten:$PATH" EM_CACHE="$W/emsdk/upstream/emscripten/cache"
[ "$(emcc -dumpversion)" = 4.0.23 ] || { echo "wrong emcc: $(command -v emcc)"; exit 1; }

if [ ! -d "$W/vcmi" ]; then
  git clone --depth 1 -b 1.6.8 https://github.com/vcmi/vcmi "$W/vcmi"
  (cd "$W/vcmi" && git submodule update --init --depth 1 AI/FuzzyLite && git apply "$HERE/vcmi-1.6.8-html5.patch")
fi
"$EMSDK_PYTHON" -I "$HERE/proxy-finish-order.py" "$W/emsdk/upstream/emscripten"; embuilder build libc-mt --force
embuilder build sdl2-mt
SDL="$(dirname "$(find "$EM_CACHE/ports/sdl2" -maxdepth 2 -name src -type d | head -1)")"
"$EMSDK_PYTHON" -I "$HERE/sdl-audio-lock.py" "$SDL"; embuilder build sdl2-mt --force
# SDL_mixer: fetch the sources (embuilder has no ogg variant), patch them; the ogg library is built from them at link time.
embuilder build sdl2_mixer-none-mt
MIXER="$(dirname "$(find "$EM_CACHE/ports/sdl2_mixer" -maxdepth 2 -name src -type d | head -1)")"
"$EMSDK_PYTHON" -I "$HERE/sdl-mixer-fade-wait.py" "$MIXER"; rm -f "$EM_CACHE"/sysroot/lib/wasm32-emscripten/libSDL2_mixer-ogg-mt.a
# One by one, before make: parallel compilers that each start building a port deadlock on the cache.
for lib in zlib freetype harfbuzz-mt sdl2_ttf-mt ogg vorbis; do embuilder build "$lib"; done
[ -f "$W/ffprefix/lib/libavutil.a" ] || bash "$HERE/build-ffmpeg.sh" "$W"
mkdir -p "$W/emb"; cd "$W/emb"
[ -f Makefile ] || emcmake cmake -G"Unix Makefiles" -DCMAKE_BUILD_TYPE=MinSizeRel -DCMAKE_EXE_LINKER_FLAGS=--emit-symbol-map -DFFMPEG_PREFIX="$W/ffprefix" "$W/vcmi"
rm -f bin/vcmiclient.js bin/vcmiclient.wasm  # make does not see a changed system library
make -j"$J" boost-lib tbb-lib; make -j"$J" vcmiclient

cp bin/vcmiclient.wasm "$G/vcmiclient.1.6.8-0.wasm"
"$EMSDK_PYTHON" -I "$HERE/glue.py" bin/vcmiclient.js "$G/vcmiclient.1.6.8-0.js"
"$EMSDK_PYTHON" -I -c 'import lzma, sys; open(sys.argv[2], "wb").write(lzma.compress(open(sys.argv[1], "rb").read(), preset=9 | lzma.PRESET_EXTREME))' \
  bin/vcmiclient.js.symbols "${OUT:-$HERE}/vcmiclient.1.6.8-0.symbols.xz"  # names for crash reports (symbols.py)

# Data: VCMI's config/ and Mods/, plus the empty Mp3/*.ogg whose names make the engine ask the page for the music.
S="$W/pack"; mkdir -p "$S/html5" "$S/Mp3"; cp -R "$W/vcmi/config" "$W/vcmi/Mods" "$S/"
while IFS= read -r f; do : > "$S/Mp3/$f"; done < "$HERE/music-names.txt"
cd "$S"; "$EMSDK_PYTHON" "$W/emsdk/upstream/emscripten/tools/file_packager.py" html5/vcmi.data --no-node --from-emcc \
  --preload config@config --preload Mods@Mods --preload Mp3@Mp3 --js-output=vcmi.data.js
cp html5/vcmi.data "$G/vcmi.data.1.6.8"; cp vcmi.data.js "$G/vcmi.data.1.6.8.js"
