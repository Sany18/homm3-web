# Heroes of Might and Magic III — веб-версія AlterSpace (для налагодження)

Браузерна збірка HoMM3 з [alter-space.biz.ua/homm-3](https://alter-space.biz.ua/homm-3/): рушій [VCMI](https://vcmi.eu/) 1.6.8,
зібраний у WebAssembly, з HTML5-лаунчером [caiiiycuk/vcmi-wasm](https://github.com/caiiiycuk/vcmi-wasm) і нашими правками.
Тут — усе, щоб запустити гру локально й налагоджувати рушій. **Файлів оригінальної гри тут немає**: потрібна власна копія
HoMM3 (Complete / Shadow of Death, напр. GOG).

## Що де

| Шлях | Що це |
| --- | --- |
| `homm-3/index.html` | Сторінка гри: екран завантаження, меню ☰ (F9), експорт/імпорт сейвів, чіти |
| `homm-3/vcmi-launcher.js`, `.css` | Лаунчер VCMI (мініфікований бандл з нашими правками, див. `NOTES.md`) |
| `homm-3/vcmi/vcmiclient.1.6.8-0.{js,wasm}` | Рушій — та сама збірка, що на сайті (wasm md5 `0bafa157`) |
| `homm-3/vcmi/vcmi.data.1.6.8`, `vcmi.mods.data.1.6.3` | Конфіги й моди VCMI |
| `homm-3/vcmi/en.data(.js)` | Мапи (збирається з ваших `Maps/`, див. нижче) |
| `homm-3/crash.js` | Звіти про вильоти й зависання (стек рушія, сторож зависань) |
| `homm-3/loader.js` | Мінімальна заміна лоадера сайту (без воркера, хмарних сейвів, меню сайту) |
| `homm-3/data/` | **Ваші** файли гри (не в репозиторії) |
| `tools/vcmi-engine/` | Рецепт збірки рушія: патч до VCMI 1.6.8, правки SDL/Emscripten, таблиця символів |
| `tools/pack-maps.py` | Пакує ваші мапи в `en.data` |
| `tools/trim-video-vid.py` | Урізає `VIDEO.VID` до коротких роликів |
| `NOTES.md` | Технічні нотатки: правки лаунчера, відомі вильоти й зависання, як читати стек |
| `known-bugs.json` | Відомі баги |

## Запуск

Потрібні Python 3 і Chrome (або інший браузер із WebAssembly threads).

1. Покладіть файли гри в `homm-3/data/` (або зробіть `homm-3/data` посиланням на теку):
   ```
   homm-3/data/Data/H3bitmap.lod  H3sprite.lod  H3ab_bmp.lod  H3ab_spr.lod  Heroes3.snd  H3ab_ahd.snd  VIDEO.VID
   homm-3/data/Mp3/*.ogg          (музика, необов'язково)
   ```
   - `VIDEO.VID` з гри завеликий (~630 МБ, лаунчер читає його в пам'ять цілим), уріжте:
     `python3 tools/trim-video-vid.py <гра>/Data/VIDEO.VID homm-3/data/Data/VIDEO.VID`
   - Музика: рушій бере `Mp3/<ім'я>.ogg`. З mp3 гри:
     `for f in <гра>/MP3/*.mp3; do ffmpeg -i "$f" -c:a libvorbis -b:a 128k "homm-3/data/Mp3/$(basename "${f%.*}").ogg"; done`
2. Мапи: `python3 tools/pack-maps.py <гра>/Maps`
3. `python3 serve.py` і відкрийте http://127.0.0.1:8080/

Сервер віддає сторінку з потрібними заголовками COOP/COEP (рушій працює в потоках), Range-запити й `offline.json` за
фактичними файлами. Мова лаунчера — `?lang=en` (типово з `/`); українська (`?lang=uk`) потребує пакета `vcmi/uk.data`
(збирається `tools/build-uk-data.py` з HoMM3 HD Pack - Ukr), тут його немає.

Сейви й налаштування рушія лежать в IndexedDB браузера (`vcmi-files`); «Очистити» в меню ☰ їх стирає.

## Налагодження

- Вильоти й зависання: `crash.js` пише в консоль звіт зі стеком рушія (` @ f21967:476b8a<f4481`). Імена функцій:
  `python3 tools/vcmi-engine/symbols.py '<звіт>'` (таблиця `vcmiclient.1.6.8-0.symbols.xz` — саме для цієї збірки).
- Відомі причини й уже зроблені виправлення — у `NOTES.md` (розділи про SDL-аудіо, Emscripten proxy, зміну тижня).
- Своя збірка рушія: `OUT=/tmp/vcmi-out tools/vcmi-engine/build.sh /tmp/vcmi-work` (ставить emsdk 4.0.23 сам, без Docker),
  потім скопіюйте `vcmiclient.1.6.8-0.{js,wasm}` у `homm-3/vcmi/`.

## Як передати виправлення

Pull request у цей репозиторій: зміни патча (`tools/vcmi-engine/`), сторінки чи лаунчера з описом, як відтворити проблему.
Ми перенесемо їх на сайт.

## Ліцензії

Рушій VCMI — GPL-2.0-or-later (вихідний код: тег `1.6.8` репозиторію [vcmi/vcmi](https://github.com/vcmi/vcmi) +
`tools/vcmi-engine/vcmi-1.6.8-html5.patch`). Лаунчер — caiiiycuk/vcmi-wasm. Heroes of Might and Magic III —
© New World Computing, 3DO, Ubisoft; файли гри сюди не входять.
