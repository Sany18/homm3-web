set -euo pipefail
W="$1"; cd "$W"
[ -d ffmpeg-src ] || { curl -fsSL https://ffmpeg.org/releases/ffmpeg-7.1.1.tar.xz | tar xJ && mv ffmpeg-7.1.1 ffmpeg-src; }
mkdir -p ffobj && cd ffobj
FL="-pthread -fwasm-exceptions -Oz"
emconfigure ../ffmpeg-src/configure \
  --prefix=$W/ffprefix --enable-cross-compile --target-os=none --arch=x86_32 \
  --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=emnm \
  --disable-everything --disable-programs --disable-doc --disable-network --disable-asm --disable-debug \
  --disable-autodetect --disable-iconv --disable-avdevice --disable-avfilter --disable-postproc \
  --enable-small --enable-static --disable-shared \
  --enable-avcodec --enable-avformat --enable-avutil --enable-swscale --enable-swresample \
  --enable-decoder=bink,binkaudio_dct,binkaudio_rdft,smackvid,smackaud \
  --enable-demuxer=bink,smacker --enable-parser=bink \
  --extra-cflags="$FL" --extra-cxxflags="$FL" --extra-ldflags="$FL"
emmake make -j12
emmake make install
ls -la $W/ffprefix/lib
