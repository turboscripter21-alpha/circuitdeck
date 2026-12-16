// Theme: "main" (the live app's look, default), "green" (PCB green), "black" (PCB black).
// localStorage 'cs-landing-theme' and ?theme= as before; the old value "cream" means "main".
// One paintbrush button opens a small menu (Escape or a tap outside closes it).
export const THEMES = { main: 'Circuit Sim (default)', green: 'PCB green', black: 'PCB black' };
const KEY = 'cs-landing-theme', META = { main: '#f8f1e6', green: '#0f3d2e', black: '#0a0d0c' };
export const norm = (t) => (t === 'cream' ? 'main' : THEMES[t] ? t : null);
export function pick() {
  let t = null;
  try { t = norm(new URLSearchParams(location.search).get('theme')); if (t) localStorage.setItem(KEY, t); else t = norm(localStorage.getItem(KEY)); } catch {}
  return t || 'main';
}
export function setTheme(t) {
  t = norm(t) || 'main';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META[t]);
  try { localStorage.setItem(KEY, t); } catch {}
  document.querySelectorAll('[data-set-theme]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.setTheme === t)));
  dispatchEvent(new CustomEvent('trio:theme', { detail: t }));
}
const BRUSH = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8 9.2 12z"/><path d="M9.2 12c-2.2 0-3.7 1.6-3.7 3.6 0 1.6-1 2.9-2.5 3.4 1 1.4 2.8 2 4.6 2 3 0 5.2-2.3 5.2-5.2z"/></svg>';
export function mountThemeMenu(host) {
  host.classList.add('paint');
  host.innerHTML = '<button type="button" id="paintBtn" aria-label="Change theme" aria-haspopup="menu" aria-expanded="false" aria-controls="paintMenu">' + BRUSH + '</button>' +
    '<div role="menu" id="paintMenu" aria-label="Themes" hidden>' + Object.entries(THEMES).map(([k, v]) => '<button type="button" role="menuitemradio" data-set-theme="' + k + '" aria-checked="false"><span class="sw sw--' + k + '" aria-hidden="true"></span>' + v + '</button>').join('') + '</div>';
  const btn = host.querySelector('#paintBtn'), menu = host.querySelector('#paintMenu');
  const show = (on) => { menu.hidden = !on; btn.setAttribute('aria-expanded', String(on)); if (on) menu.querySelector('[aria-checked=true]')?.focus(); };
  btn.addEventListener('click', () => show(menu.hidden));
  menu.addEventListener('click', (e) => { const b = e.target.closest('[data-set-theme]'); if (b) { setTheme(b.dataset.setTheme); show(false); btn.focus(); } });
  document.addEventListener('click', (e) => { if (!host.contains(e.target)) show(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { show(false); btn.focus(); } });
  setTheme(document.documentElement.dataset.theme || pick());
}
