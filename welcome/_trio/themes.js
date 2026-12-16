// Theme switch for the trio layouts. ?theme=cream|green|black wins and is saved;
// otherwise the saved choice; otherwise cream (the live /welcome/ theme).
// The <head> runs boot() inline-early via <script src> before first paint.
export const THEMES = ['cream', 'green', 'black'];
const KEY = 'cs-landing-theme';
const META = { cream: '#f8f1e6', green: '#0f3d2e', black: '#0a0d0c' };

export function pick() {
  let t = null;
  try { t = new URLSearchParams(location.search).get('theme'); } catch {}
  if (THEMES.includes(t)) { try { localStorage.setItem(KEY, t); } catch {} return t; }
  try { t = localStorage.getItem(KEY); } catch {}
  return THEMES.includes(t) ? t : 'cream';
}

export function setTheme(t, save = true) {
  if (!THEMES.includes(t)) return;
  const root = document.documentElement;
  root.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META[t]);
  document.querySelectorAll('[data-set-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setTheme === t)));
  if (save) { try { localStorage.setItem(KEY, t); } catch {} }
  // keep ?theme in the layout links so a switch of layout keeps the theme
  document.querySelectorAll('[data-layout-link]').forEach((a) => { const u = new URL(a.getAttribute('href'), location.href); u.searchParams.set('theme', t); a.href = u.pathname + u.search; });
  dispatchEvent(new CustomEvent('trio:theme', { detail: t }));
}

export function initDock() {
  document.querySelectorAll('[data-set-theme]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.setTheme)));
  setTheme(document.documentElement.dataset.theme || pick(), false);
}
