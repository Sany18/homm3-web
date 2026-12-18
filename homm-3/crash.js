// The engine died in the middle of a game: say so instead of leaving a frozen picture, and report it as fatal (a wasm
// trap reaches the monitor only as a "console" line otherwise). Classic script, loaded before the page module.
//
// What a crash looks like from the page (VCMI built with pthreads; the main loop and SDL's audio callback run here, the
// AI and the game logic in workers):
//   worker  the thread is gone: worker.onerror of the engine rethrows its ErrorEvent, and the browser reports the
//           worker's own error to the window without an error object. The game cannot go on.
//   main    a trap (WebAssembly.RuntimeError / Exception) thrown on the page. From the main loop it stops the loop; from
//           the audio callback the loop keeps running and the player can still save. Frames drawn after it tell which
//           (window.__homm3Frames, counted by Module.postMainLoop in vcmi-launcher.js).
//   fatal   "FATAL ERROR ENCOUNTERED, VCMI WILL NOW TERMINATE" in the console, the reason on a line of its own.
//
// Reports end with the engine's stack as function numbers, innermost first (" @ f21967:476b8a<f4481"); names:
// tools/vcmi-engine/symbols.py. watch() reports a frozen main thread, which throws nothing and leaves no line anywhere.
(function () {
    'use strict';
    try { Error.stackTraceLimit = 30; } catch (_) {}
    const TRAP = /RuntimeError|WebAssembly\.Exception|out of bounds|null function|unaligned access|(divide|division|remainder) by zero|unreachable/i;
    const MEMORY = /out of memory|could not allocate memory|bad_alloc/i;

    // An 'error' event of the window -> 'worker' | 'main' | null (not the engine).
    function classify(event) {
        const error = event.error;
        const message = String(event.message || '');
        if (typeof ErrorEvent !== 'undefined' && error instanceof ErrorEvent) return 'worker';
        if (typeof WebAssembly !== 'undefined' && (error instanceof WebAssembly.RuntimeError ||
            (WebAssembly.Exception && error instanceof WebAssembly.Exception))) return 'main';
        if (error === null || error === undefined) return TRAP.test(message) ? 'worker' : null;
        return null;
    }

    function textOf(event) {
        const error = event.error;
        const text = (error && error.message) || event.message || 'engine crash';
        return String(text).replace(/^Uncaught /, '');
    }

    // A browser's stack -> "f21967:476b8a<f4481<f33": wasm frames only (Chrome, Firefox and Safari all write
    // "wasm-function[N]"), the offset only for the innermost; short, since a report is cut at 300 characters.
    function frames(stack) {
        const found = [], re = /wasm-function\[(\d+)\](?::0x([0-9a-f]+))?/g;
        for (let m; found.length < 24 && (m = re.exec(String(stack || '')));) found.push('f' + m[1] + (!found.length && m[2] ? ':' + m[2] : ''));
        return found.join('<');
    }
    const withStack = (text, stack) => { const f = frames(stack); return f ? text + ' @ ' + f : text; };

    // options: running() the game is on screen; frames() frames drawn so far; report(text); screen({ memory }) the game is
    // over; notice() it still runs. Returns { crashed() }.
    function attach(options) {
        const win = options.window || window, doc = options.document || document, log = options.console || console;
        let crashed = false, noticed = false, checking = false, reason = '', threadStack = '';
        // The engine's glue (tools/vcmi-engine/glue.py) hands over the stack of a thread that died.
        win.__homm3ThreadCrash = (stack) => { threadStack = threadStack || String(stack); };

        function crash(kind, text, stack) {
            if (crashed) return;
            crashed = true;
            // The reason of a fatal error is printed next to it, before or after: wait for the rest of the lines.
            setTimeout(() => {
                const full = reason && !text.includes(reason) ? text + ': ' + reason : text;
                options.report(withStack('engine crash (' + kind + '): ' + full.slice(0, 160), stack || threadStack));
                options.screen({ memory: MEMORY.test(full) });
            }, 300);
        }

        // A trap on the page: still drawing a second and a half later? A hidden tab draws nothing, so wait until it shows.
        function probe(text, stack) {
            if (crashed || checking) return;
            checking = true;
            const start = () => {
                const before = options.frames();
                setTimeout(() => {
                    if (doc.hidden) { whenVisible(); return; }
                    checking = false;
                    if (crashed) return;
                    if (options.frames() === before) { crash('main', text, stack); return; }
                    if (noticed) return; // told already; a later trap may still stop the loop
                    noticed = true;
                    options.report(withStack('engine error, game still runs: ' + text.slice(0, 160), stack));
                    options.notice();
                }, 1500);
            };
            const whenVisible = () => doc.addEventListener('visibilitychange', function shown() {
                if (doc.hidden) return;
                doc.removeEventListener('visibilitychange', shown);
                start();
            });
            if (doc.hidden) whenVisible(); else start();
        }

        win.addEventListener('error', (event) => {
            if (!options.running() || (event.target && event.target !== win)) return;
            const kind = classify(event);
            if (kind === 'worker') crash('worker', textOf(event));
            else if (kind === 'main') probe(textOf(event), event.error.stack);
        });

        const original = log.error;
        log.error = function () {
            try {
                const line = Array.prototype.join.call(arguments, ' ');
                const found = /Reason: (.+)/.exec(line);
                if (found) reason = found[1].slice(0, 160);
                if (options.running() && line.includes('VCMI WILL NOW TERMINATE')) crash('fatal', 'VCMI terminated');
            } catch (_) {}
            return original.apply(this, arguments);
        };

        return { crashed: () => crashed };
    }

    // The watchdog thread. It counts its own ticks, not time: a sleeping device stops both sides. When the page's beat
    // has not moved for `limit` ticks, it asks for the stack (S.WANT), gives the page two ticks to write it and reports,
    // once; if the page comes back later, it says so (a long pause, not a freeze).
    const S = { BEAT: 0, ACTIVE: 1, WANT: 2, LENGTH: 3, TEXT: 16, SIZE: 4096 };
    function watchdog(S, limit, tick) {
        let state, url, last = -1, still = 0, reported = false;
        const send = (text) => { fetch(url + encodeURIComponent(text), { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); };
        self.onmessage = (e) => {
            state = new Int32Array(e.data.buffer); url = e.data.url;
            setInterval(() => {
                const beat = Atomics.load(state, S.BEAT);
                if (beat !== last || !Atomics.load(state, S.ACTIVE)) {
                    if (reported && beat !== last) { send('engine freeze ended after ' + Math.round(still * tick / 1000) + ' s'); reported = false; }
                    last = beat; still = 0; Atomics.store(state, S.WANT, 0); return;
                }
                still++;
                if (still === limit) Atomics.store(state, S.WANT, 1);
                if (still === limit + 2 && !reported) {
                    reported = true;
                    const bytes = new Uint8Array(e.data.buffer, S.TEXT, Math.max(0, Atomics.load(state, S.LENGTH))).slice();
                    const text = new TextDecoder().decode(bytes);
                    send('engine freeze: the page does not answer for ' + Math.round(still * tick / 1000) + ' s' + (text ? ' @ ' + text : ''));
                }
            }, tick);
        };
    }

    // options: running(); url: the address of a report up to its text. seconds: how long a pause counts as a freeze.
    function watch(options) {
        const buffer = new SharedArrayBuffer(S.SIZE), state = new Int32Array(buffer), tick = options.tick || 1000;
        const beat = () => {
            Atomics.store(state, S.ACTIVE, options.running() && !document.hidden ? 1 : 0);
            Atomics.add(state, S.BEAT, 1);
        };
        setInterval(beat, tick / 2);
        document.addEventListener('visibilitychange', beat);
        window.__homm3Now = () => {
            if (!state[S.WANT]) return;
            const bytes = new TextEncoder().encode(frames(new Error().stack).slice(0, 220));
            new Uint8Array(buffer, S.TEXT).set(bytes);
            Atomics.store(state, S.LENGTH, bytes.length);
            Atomics.store(state, S.WANT, 0);
        };
        const source = URL.createObjectURL(new Blob(['(' + watchdog + ')(' + JSON.stringify(S) + ',' + Math.round((options.seconds || 15) * 1000 / tick) + ',' + tick + ')'], { type: 'text/javascript' }));
        const worker = new Worker(source);
        worker.postMessage({ buffer, url: options.url });
        return worker;
    }

    window.AlterHomm3Crash = { attach, classify, frames, watch };
})();
