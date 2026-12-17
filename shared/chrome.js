// CircuitDeck shared chrome: the track switcher (ESP32 · Pi 5 · TinyML · Sandbox · Gallery),
// the light/dark theme toggle, and the AI tutor button (it loads /shared/ai.js on every page). Plain script, no dependencies, used by every page.
// The theme itself is applied before first paint by the tiny inline snippet in each
// page's <head> (see THEME_BOOT in README); this file only wires the button.
(() => {
  const KEY = 'circuitdeck:theme';
  const root = document.documentElement;
  const TRACKS = [
    { id: 'esp32', href: '/', label: 'ESP32' },
    { id: 'pi5', href: '/pi5/', label: 'Pi 5' },
    { id: 'tinyml', href: '/tinyml/', label: 'TinyML' },
    { id: 'sandbox', href: '/sandbox/', label: 'Sandbox' },
    { id: 'canvas', href: '/canvas/', label: 'Canvas' },
    { id: 'gallery', href: '/gallery/', label: 'Gallery' },
  ];
  const current = () => {
    const p = location.pathname;
    if (p.startsWith('/pi5')) return 'pi5';
    if (p.startsWith('/sandbox')) return 'sandbox';
    if (p.startsWith('/canvas')) return 'canvas';
    if (p.startsWith('/gallery')) return 'gallery';
    if (p.startsWith('/tinyml')) return 'tinyml';
    return 'esp32';
  };
  // PCB Green / PCB Black are dark-based: data-theme stays "dark" (so every dark rule and
  // the 3D stage's dark look apply) and data-pcb picks the PCB colours on top.
  const PCB = { 'pcb-green': 'green', 'pcb-black': 'black' };
  const META_COLOR = { light: '#f8f1e6', dark: '#121821', 'pcb-green': '#0f3d2e', 'pcb-black': '#0a0d0c' };
  const getTheme = () => (root.dataset.pcb === 'green' ? 'pcb-green' : root.dataset.pcb === 'black' ? 'pcb-black' : root.dataset.theme === 'dark' ? 'dark' : 'light');
  function setTheme(t) {
    if (!META_COLOR[t]) t = 'light';
    if (t === 'light') delete root.dataset.theme;
    else root.dataset.theme = 'dark';
    if (PCB[t]) root.dataset.pcb = PCB[t];
    else delete root.dataset.pcb;
    try { localStorage.setItem(KEY, t); } catch {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = META_COLOR[t];
    syncButton();
    window.dispatchEvent(new CustomEvent('cd-theme', { detail: { theme: t } }));
  }
  let btn, menuT;
  const THEMES = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'pcb-green', label: 'PCB Green' },
    { id: 'pcb-black', label: 'PCB Black' },
  ];
  function showMenuClose() { if (menuT) { menuT.hidden = true; btn.setAttribute('aria-expanded', 'false'); } }
  // Settings > "Dark theme" switch on the Pi 5, sandbox and canvas pages: keep it in step
  // with the theme picked from the paintbrush menu.
  function syncDarkSwitches() {
    const dark = root.dataset.theme === 'dark';
    document.querySelectorAll('input[data-set="dark"]').forEach((c) => { c.checked = dark; });
  }
  function syncButton() {
    if (!btn) return;
    const cur = getTheme();
    if (menuT) menuT.querySelectorAll('[data-cd-theme-item]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cdThemeItem === cur)));
    syncDarkSwitches();
  }
  function build() {
    const host = document.querySelector('[data-cd-chrome]') || document.querySelector('.brand');
    if (!host || host.querySelector('.cd-chrome')) return;
    const here = current();
    const wrap = document.createElement('div');
    wrap.className = 'cd-chrome';
    wrap.innerHTML = `
      <nav class="cd-tracks" aria-label="Tracks" id="cd-tracks">
        ${TRACKS.map((t) => `<a href="${t.href}" data-track="${t.id}"${t.id === here ? ' aria-current="page"' : ''}>${t.label}</a>`).join('')}
      </nav>
      <button type="button" class="cd-menu" aria-label="Tracks menu" aria-expanded="false" aria-controls="cd-tracks">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      </button>
      ${here !== 'gallery' ? `<button type="button" class="cd-theme cd-ai-open-btn" data-cd-ai title="Ask the AI tutor" aria-label="Ask the AI tutor">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l1.7 4.6 4.6 1.7-4.6 1.7L12 16.1l-1.7-4.6-4.6-1.7 4.6-1.7z"/><path d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>
      </button>` : ''}
      ${SOUND_PAGES.includes(here) ? `<button type="button" class="cd-theme cd-sound" data-cd-sound>
        <svg class="spk-on" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2"/></svg>
        <svg class="spk-off" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>
      </button>` : ''}
      <button type="button" class="cd-theme" data-cd-theme title="Change theme" aria-label="Change theme" aria-haspopup="menu" aria-expanded="false" aria-controls="cd-theme-menu">
        <svg class="brush" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8 9.2 12z"/><path d="M9.2 12c-2.2 0-3.7 1.6-3.7 3.6 0 1.6-1 2.9-2.5 3.4 1 1.4 2.8 2 4.6 2 3 0 5.2-2.3 5.2-5.2z"/></svg>
      </button>
      <div class="cd-theme-menu" id="cd-theme-menu" role="menu" aria-label="Themes" hidden>
        ${THEMES.map((t) => `<button type="button" role="menuitemradio" data-cd-theme-item="${t.id}" aria-checked="false"><span class="cd-sw cd-sw-${t.id}" aria-hidden="true"></span>${t.label}</button>`).join('')}
      </div>`;
    host.appendChild(wrap);
    btn = wrap.querySelector('[data-cd-theme]');
    menuT = wrap.querySelector('.cd-theme-menu');
    const items = () => [...menuT.querySelectorAll('[data-cd-theme-item]')];
    // The menu lives on <body> with position:fixed, so no header stacking, scaling or
    // overlapping panel can sit on top of it and swallow the tap on a theme.
    document.body.appendChild(menuT);
    menuT.addEventListener('keydown', (e) => e.stopPropagation());
    const place = () => {
      const r = btn.getBoundingClientRect();
      const w = menuT.offsetWidth || 170;
      menuT.style.position = 'fixed';
      menuT.style.zIndex = '2147483000';
      menuT.style.top = Math.round(r.bottom + 8) + 'px';
      menuT.style.left = Math.round(Math.max(8, Math.min(r.right - w, innerWidth - w - 8))) + 'px';
      menuT.style.right = 'auto';
    };
    addEventListener('resize', () => { if (!menuT.hidden) place(); });
    addEventListener('scroll', () => { if (!menuT.hidden) place(); }, true);
    const showMenu = (on, focus) => {
      menuT.hidden = !on;
      if (on) place();
      btn.setAttribute('aria-expanded', String(on));
      if (on && focus !== false) (menuT.querySelector('[aria-checked=true]') || items()[0]).focus();
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); showMenu(menuT.hidden, e.detail === 0); });
    btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); showMenu(true); } });
    // Pick on touch release too: some phones never deliver the click to the menu.
    let pickedAt = 0;
    const pick = (e) => {
      const b = e.target.closest('[data-cd-theme-item]');
      if (!b) return;
      if (e.type === 'click' && Date.now() - pickedAt < 600) return;
      if (e.type !== 'click') pickedAt = Date.now();
      setTheme(b.dataset.cdThemeItem);
      showMenu(false);
      if (e.type === 'click' && e.detail === 0) btn.focus();
    };
    menuT.addEventListener('click', pick);
    menuT.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') pick(e); });
    menuT.addEventListener('keydown', (e) => {
      const list = items(), i = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); list[(i + list.length - 1) % list.length].focus(); }
      if (e.key === 'Escape') { e.preventDefault(); showMenu(false); btn.focus(); }
      if (e.key === 'Tab') showMenu(false);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menuT.hidden) { showMenu(false); btn.focus(); } });
    const menu = wrap.querySelector('.cd-menu');
    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = wrap.classList.toggle('is-open');
      menu.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => {
      if (!wrap.contains(e.target)) { wrap.classList.remove('is-open'); menu.setAttribute('aria-expanded', 'false'); }
      if (menuT && !menuT.hidden && !menuT.contains(e.target) && !btn.contains(e.target)) showMenuClose();
    });
    // keyboard shortcuts of the ESP32 track must not fire while typing/pressing here
    wrap.addEventListener('keydown', (e) => e.stopPropagation());
    syncButton();
    snd = wrap.querySelector('[data-cd-sound]');
    if (snd) snd.addEventListener('click', () => setSound(!getSound()));
    syncSound();
    const ai = wrap.querySelector('[data-cd-ai]');
    if (ai) ai.addEventListener('click', () => window.CircuitDeckAI?.open());
    // Fold the track links into the menu when they would run under the progress card
    // (the 3D pages pin .status to the top right).
    const fit = () => {
      wrap.classList.remove('cd-fold', 'cd-tight');
      const st = document.querySelector('.status');
      if (!st || !st.offsetWidth || getComputedStyle(st).position === 'static') return;
      const hits = () => { const a = wrap.getBoundingClientRect(), b = st.getBoundingClientRect(); return a.right > b.left - 8 && a.bottom > b.top && a.top < b.bottom; };
      if (hits()) { wrap.classList.add('cd-tight'); if (hits()) { wrap.classList.remove('cd-tight'); wrap.classList.add('cd-fold'); } }
      if (!wrap.classList.contains('cd-fold')) { wrap.classList.remove('is-open'); menu.setAttribute('aria-expanded', 'false'); }
    };
    let fitT;
    window.addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(fit, 80); });
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener('load', fit);
    setTimeout(fit, 1500);
  }
  // sound on/off (pages with simulated parts); the audio itself lives in src/core/sound.js
  const SKEY = 'circuitdeck:sound';
  const SOUND_PAGES = ['pi5', 'sandbox', 'tinyml', 'canvas'];
  let snd;
  const getSound = () => { try { return localStorage.getItem(SKEY) !== '0'; } catch { return true; } };
  function setSound(on) {
    try { localStorage.setItem(SKEY, on ? '1' : '0'); } catch {}
    window.dispatchEvent(new CustomEvent('cd-sound', { detail: { on: !!on } }));
  }
  function syncSound() {
    if (!snd) return;
    const on = getSound();
    snd.classList.toggle('is-muted', !on);
    snd.setAttribute('aria-pressed', String(!on));
    snd.title = on ? 'Mute sounds' : 'Unmute sounds';
    snd.setAttribute('aria-label', snd.title);
    document.querySelectorAll('input[data-set="sound"]').forEach((c) => { c.checked = on; });
  }
  window.addEventListener('cd-sound', syncSound);
  window.CircuitDeck = { getTheme, setTheme };
  // ESP32 track: the original bundle ignores an unknown #lesson and keeps showing the
  // previous lesson, leaving the bad hash in the address bar. Point the URL back at
  // the lesson on screen (overlay only; the bundle itself is untouched).
  if (current() === 'esp32') {
    const IDS = ['board', 'blink', 'button', 'wifi', 'sound', 'piano', 'knob', 'rgb', 'light', 'sensor', 'motor', 'servo', 'bluetooth', 'espnow', 'project', 'pump', 'keypad', 'solar', 'radar', 'stepper'];
    const shown = () => {
      const items = [...document.querySelectorAll('.lesson-list .lesson, .lesson')];
      const i = items.findIndex((e) => e.classList.contains('is-active'));
      return items.length === IDS.length && i >= 0 ? IDS[i] : IDS[0];
    };
    const fixHash = () => {
      let id = location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch {}
      if (!id || IDS.includes(id)) return;
      history.replaceState(history.state, '', location.pathname + location.search + '#' + shown());
    };
    window.addEventListener('hashchange', () => setTimeout(fixHash, 0));
    const boot = () => {
      if (!document.querySelector('.lesson.is-active')) return setTimeout(boot, 200);
      fixHash();
    };
    if (location.hash) setTimeout(boot, 0);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
  // AI layer (tutor, editor help, run hints, recommendations): one shared script for every page
  if (!document.querySelector('script[src="/shared/ai.js"]')) {
    const sc = document.createElement('script'); sc.src = '/shared/ai.js'; sc.defer = true; document.head.appendChild(sc);
  }
  // the theme may change in another tab
  window.addEventListener('storage', (e) => { if (e.key === KEY) setTheme(e.newValue); });
})();
