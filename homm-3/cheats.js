// Cheats in the game menu (☰ / F9): a list of the game's own cheat codes. A pick closes the list and types the code into
// the game for the player, one key at a time, the way it would be typed on a real keyboard (games/gta-vc is the first
// game with it). The page gives the menu, the codes and, when its engine needs it, its own way of typing.
//
//   const cheats = AlterCheats.attach({
//     menu: $('menu'),                 // the menu: the item goes in before `before` (or at the end)
//     before: $('exit'),
//     lang: 'uk',                      // 'uk' | 'en'
//     cheats: [['hesoyam', 'Здоров’я, броня і $250 000', 'Health, armour and $250,000'], ...],
//     note: { uk: '…', en: '…' },      // optional: what the player should know (where codes work, what they keep)
//     available: () => true,           // optional: false hides the item (e.g. a network game)
//     focusGame,                       // gives the keys back to the game when the list closes
//     type: async (code) => {},        // optional: the page's own typing; default AlterCheats.typeKeys(code)
//     pointerLock: () => canvas,       // optional, for games that capture the mouse: the element to lock again in the
//                                      // pick's own click (docs/game-shell.md §2), desktop only
//   });
//   cheats.isOpen()                    // the page's key handler returns early while the list is open
//   cheats.refresh()                   // re-checks available()
(function () {
  'use strict';
  const TEXT = {
    uk: { item: 'Чити', title: 'Чити', close: 'Закрити', hint: 'Виберіть чит під час гри — код буде введено за вас.', typing: 'Вводимо код ' },
    en: { item: 'Cheats', title: 'Cheats', close: 'Close', hint: 'Pick a cheat while playing: the code is typed into the game for you.', typing: 'Typing the code ' },
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // A key as the engines read it: key, code and the Windows key code (0 in a synthetic event unless set here). Engines
  // keep keys as held levels read once a frame, so each key is held for a few frames before it is released. A game that
// runs slowly in the browser (an emulated PC game) needs long holds: hold/gap above its longest frame.
  // Named keys ("{Enter}", "{Backquote}", "{F1}"): KeyboardEvent.code → Windows key code.
  const VK = { Space: 32, Enter: 13, Backspace: 8, Escape: 27, Tab: 9, Backquote: 192, Minus: 189, Equal: 187,
    BracketLeft: 219, BracketRight: 221, Backslash: 220, Semicolon: 186, Quote: 222, Comma: 188, Period: 190, Slash: 191,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35, PageUp: 33, PageDown: 34, Delete: 46,
    Insert: 45, ShiftLeft: 16, ControlLeft: 17, AltLeft: 18 };
  for (let n = 1; n <= 12; n++) VK['F' + n] = 111 + n;
  // Characters on a US keyboard: the key and, for the upper ones, Shift.
  const CHAR = { '`': 'Backquote', '-': 'Minus', '=': 'Equal', '[': 'BracketLeft', ']': 'BracketRight', '\\': 'Backslash',
    ';': 'Semicolon', "'": 'Quote', ',': 'Comma', '.': 'Period', '/': 'Slash' };
  const SHIFTED = { '~': '`', '_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/',
    '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0' };
  const MOD = { Ctrl: { key: 'Control', code: 'ControlLeft', vk: 17, flag: 'ctrlKey' },
    Shift: { key: 'Shift', code: 'ShiftLeft', vk: 16, flag: 'shiftKey' }, Alt: { key: 'Alt', code: 'AltLeft', vk: 18, flag: 'altKey' } };
  function keyOf(ch, shift) {
    if (ch === ' ') return { key: ' ', code: 'Space', vk: 32 };
    if (/^[a-z]$/i.test(ch)) {
      const up = shift || ch !== ch.toLowerCase();
      return { key: up ? ch.toUpperCase() : ch.toLowerCase(), code: 'Key' + ch.toUpperCase(), vk: ch.toUpperCase().charCodeAt(0), shift: up && ch !== ch.toLowerCase() };
    }
    if (/^[0-9]$/.test(ch)) return { key: ch, code: 'Digit' + ch, vk: ch.charCodeAt(0) };
    if (CHAR[ch]) return { key: ch, code: CHAR[ch], vk: VK[CHAR[ch]] };
    if (SHIFTED[ch]) return { ...keyOf(SHIFTED[ch]), key: ch, shift: true };
    if (VK[ch]) return { key: ch === 'Space' ? ' ' : ch, code: ch, vk: VK[ch] };
    return null;
  }
  function sendKey(target, type, k, flags, charCode) {
    const event = new KeyboardEvent(type, { key: k.key, code: k.code, bubbles: true, cancelable: true, charCode: charCode || 0, ...flags });
    const vk = charCode || k.vk;
    Object.defineProperty(event, 'keyCode', { get: () => vk });
    Object.defineProperty(event, 'which', { get: () => vk });
    target.dispatchEvent(event);
  }
  // Types text: letters (upper case is typed with Shift), digits, US punctuation, whole keys in braces ("{Enter}",
  // "{Backquote}", "{F1}"), chords ("{Ctrl+Shift+C}": the modifiers are held around the key) and pauses ("{wait:500}",
  // ms; e.g. for a console to open). target: window by default. keypress: also a keypress event with the character after
  // each keydown of a character or Enter (SDL ports take typed text from keypress: VCMI, Emscripten games).
  async function typeKeys(text, { target = window, hold = 60, gap = 40, keypress = false } = {}) {
    const parts = String(text).match(/\{[\w:+]+\}|./g) || [];
    for (const part of parts) {
      const inner = part.length > 1 ? part.slice(1, -1) : null;
      const pause = inner && /^wait:(\d+)$/.exec(inner);
      if (pause) { await wait(+pause[1]); continue; }
      const names = inner ? inner.split('+') : [part];
      const mods = names.slice(0, -1).map((name) => MOD[name]);
      if (mods.some((m) => !m)) continue;
      const k = keyOf(names[names.length - 1]);
      if (!k) continue;
      if (k.shift && !mods.includes(MOD.Shift)) mods.push(MOD.Shift);
      const flags = {};
      for (const m of mods) { flags[m.flag] = true; sendKey(target, 'keydown', m, flags); await wait(gap); }
      sendKey(target, 'keydown', k, flags);
      if (keypress && !mods.some((m) => m !== MOD.Shift) && (k.key.length === 1 || k.code === 'Enter')) {
        sendKey(target, 'keypress', k, flags, k.code === 'Enter' ? 13 : k.key.charCodeAt(0));
      }
      await wait(hold);
      sendKey(target, 'keyup', k, flags);
      for (const m of mods.slice().reverse()) { await wait(gap); delete flags[m.flag]; sendKey(target, 'keyup', m, flags); }
      await wait(gap);
    }
  }

  const STYLE = `
.alter-cheats { position: fixed; inset: 0; z-index: 2147483000; display: none; align-items: center; justify-content: center;
  padding: 12px; background: rgba(0,0,0,.6); font: 15px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; }
.alter-cheats.open { display: flex; }
.alter-cheats-box { display: flex; flex-direction: column; box-sizing: border-box; width: min(32rem, 100%); max-height: 100%;
  border-radius: 10px; background: rgba(18,18,22,.97); color: var(--alter-cheats-color, #eee); box-shadow: 0 8px 28px rgba(0,0,0,.6); }
.alter-cheats-head { display: flex; align-items: center; gap: 8px; padding: 12px 14px 6px; }
.alter-cheats-head strong { flex: 1; font-size: 17px; }
.alter-cheats-head button, .alter-cheats li button { font: inherit; color: inherit; cursor: pointer; }
.alter-cheats-head button { padding: 8px 12px; border: 1px solid currentColor; border-radius: 6px; background: transparent; opacity: .85; }
.alter-cheats p { margin: 0; padding: 0 14px 8px; opacity: .75; font-size: 13px; }
.alter-cheats ol { margin: 0; padding: 4px 6px 10px; overflow-y: auto; list-style: none; -webkit-overflow-scrolling: touch; }
.alter-cheats li button { display: flex; gap: 10px; align-items: baseline; width: 100%; box-sizing: border-box; min-height: 40px;
  padding: 8px 10px; border: 0; border-radius: 6px; background: transparent; text-align: left; }
.alter-cheats li button:hover, .alter-cheats li button:focus-visible { background: rgba(255,255,255,.12); outline: none; }
.alter-cheats li span { flex: 1; }
.alter-cheats li code { font: 12px/1.3 ui-monospace, Menlo, Consolas, monospace; opacity: .6; text-transform: uppercase; }
.alter-cheats-typing { position: fixed; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom)); z-index: 2147483000;
  transform: translateX(-50%); padding: 6px 12px; border-radius: 6px; background: rgba(0,0,0,.7); color: #eee;
  font: 13px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif; pointer-events: none; }
.alter-cheats-typing[hidden] { display: none; }`;

  function attach(opts) {
    const T = TEXT[opts.lang] || TEXT.uk;
    const lang = TEXT[opts.lang] ? opts.lang : 'uk';
    const focusGame = opts.focusGame || (() => {});
    const type = opts.type || ((code) => typeKeys(code));

    if (!document.getElementById('alter-cheats-style')) {
      const style = document.createElement('style');
      style.id = 'alter-cheats-style'; style.textContent = STYLE;
      document.head.appendChild(style);
    }

    // the menu item, built like the menu's other items (the menu's own click handler closes the menu)
    const item = document.createElement('button');
    item.type = 'button'; item.setAttribute('role', 'menuitem'); item.textContent = T.item;
    opts.menu.insertBefore(item, opts.before && opts.before.parentNode === opts.menu ? opts.before : null);

    // the list: a dialog over the game; while it is open no key or press reaches the game
    const panel = document.createElement('div');
    panel.className = 'alter-cheats';
    panel.innerHTML = '<div class="alter-cheats-box" role="dialog" aria-modal="true"><div class="alter-cheats-head"><strong></strong>'
      + '<button type="button"></button></div><p></p><ol></ol></div>';
    const box = panel.firstChild;
    box.setAttribute('aria-label', T.title);
    panel.querySelector('strong').textContent = T.title;
    const closeBtn = panel.querySelector('.alter-cheats-head button');
    closeBtn.textContent = T.close;
    const note = opts.note && (opts.note[lang] || opts.note.uk);
    panel.querySelector('p').textContent = note ? T.hint + ' ' + note : T.hint;
    const list = panel.querySelector('ol');
    for (const [code, uk, en] of opts.cheats) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      const label = document.createElement('span'); label.textContent = lang === 'en' ? en : uk;
      const shown = document.createElement('code'); shown.textContent = code.replace(/\{[\w:+]+\}/g, '');
      button.append(label, shown);
      button.addEventListener('click', () => pick(code));
      li.appendChild(button); list.appendChild(li);
    }
    document.body.appendChild(panel);
    // while a code is being typed (seconds in a slow game): "Typing the code HESOYAM…" under the game
    const status = document.createElement('div');
    status.className = 'alter-cheats-typing'; status.hidden = true; status.setAttribute('role', 'status');
    document.body.appendChild(status);
    try {
      const color = getComputedStyle(item).color;
      if (color) panel.style.setProperty('--alter-cheats-color', color);
    } catch (_) {}

    let open = false, typing = Promise.resolve();
    const show = () => {
      if (document.pointerLockElement) try { document.exitPointerLock(); } catch (_) {}
      open = true; panel.classList.add('open');
      setTimeout(() => { const first = list.querySelector('button'); (first || closeBtn).focus(); }, 0);
    };
    const hide = () => { open = false; panel.classList.remove('open'); focusGame(); };
    function pick(code) {
      hide();
      if (opts.pointerLock && matchMedia('(hover: hover) and (pointer: fine)').matches) {
        try { const el = opts.pointerLock(); const r = el && el.requestPointerLock && el.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {}
      }
      // after the list is gone and the game has the focus again (a few frames)
      const shown = code.replace(/\{[\w:+]+\}/g, '').toUpperCase();
      typing = typing.then(() => wait(150)).then(async () => {
        status.textContent = T.typing + shown + '…'; status.hidden = false;
        try { await type(code); } finally { status.hidden = true; }
      }).catch((error) => console.warn('[cheats]', error));
    }
    item.addEventListener('click', () => setTimeout(show, 0));
    closeBtn.addEventListener('click', hide);
    panel.addEventListener('pointerdown', (event) => { if (event.target === panel) hide(); });
    for (const t of ['pointerdown', 'pointerup', 'click', 'contextmenu', 'wheel', 'touchstart', 'touchend']) {
      panel.addEventListener(t, (event) => event.stopPropagation(), { passive: t !== 'contextmenu' && t !== 'click' });
    }
    // Keys: the page's own handler returns while the list is open (cheats.isOpen()); this one keeps every key from the
    // game. Esc and F9 close the list; Tab, Enter and Space still move and press its buttons (their defaults are kept).
    const onKey = (event) => {
      if (!open || !event.isTrusted) return;
      event.stopImmediatePropagation();
      if (event.code === 'Escape' || event.code === 'F9') {
        event.preventDefault();
        if (event.type === 'keydown') hide();
      }
    };
    for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, onKey, { capture: true });

    const refresh = () => { item.hidden = opts.available ? !opts.available() : false; if (item.hidden && open) hide(); };
    refresh();
    return { isOpen: () => open, refresh, open: show, close: hide };
  }

  window.AlterCheats = { attach, typeKeys };
})();
