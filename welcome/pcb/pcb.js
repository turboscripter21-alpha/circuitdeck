// Circuit Sim landing, PCB v2: the live Pi 5 on the test bench (rendered on
// demand by the app's own scene code, camera only, model untouched), the
// matte black / PCB green switch, and one copper pulse along the track bus.
import { liveBoard, webglOK, reduceMotion } from '../lib/board.js';

// ------------------------------------------------------------ board colour
const root = document.documentElement;
const themeBtns = [...document.querySelectorAll('[data-set-theme]')];
const metaTheme = document.querySelector('meta[name="theme-color"]');
function setTheme(t, save = true) {
  root.dataset.theme = t;
  themeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setTheme === t)));
  metaTheme?.setAttribute('content', t === 'green' ? '#0f3d2e' : '#0a0d0c');
  if (save) { try { localStorage.setItem('cs-pcb-theme', t); } catch {} }
}
themeBtns.forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.setTheme)));
setTheme(root.dataset.theme === 'green' ? 'green' : 'black', false);

// ------------------------------------------------------- the Pi 5 on the bench
const fig = document.querySelector('.bench');
const stage = fig.querySelector('[data-stage]');
const degEl = fig.querySelector('[data-deg]');
const stateEl = fig.querySelector('[data-state-label]');
const user = { az: 0, v: 0, fling: 0 };
let st = null;
const RAD_PER_PX = 1 / 170;

function showDeg() {
  let d = Math.round((user.az * 180) / Math.PI) % 360;
  if (d > 180) d -= 360; if (d < -180) d += 360;
  degEl.textContent = d + '\u00B0';
}
function aim() { showDeg(); st?.setTarget(user.az, 0); }

window.__pcb = { view: () => ({ user: +user.az.toFixed(3), live: !!st, theme: root.dataset.theme }) };

function wireDrag() {
  let id = null, x0 = 0, az0 = 0, lastX = 0, lastT = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    id = e.pointerId; x0 = lastX = e.clientX; lastT = e.timeStamp; az0 = user.az; user.v = 0;
    cancelAnimationFrame(user.fling); user.fling = 0;
    if (st) st.k = 0.5;
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 4 && !stage.hasPointerCapture(e.pointerId)) {
      try { stage.setPointerCapture(e.pointerId); } catch {}
      fig.classList.add('was-dragged');
    }
    const dt = Math.max(1, e.timeStamp - lastT);
    user.v = 0.8 * user.v + 0.2 * ((e.clientX - lastX) * RAD_PER_PX / dt);
    lastX = e.clientX; lastT = e.timeStamp;
    user.az = az0 + dx * RAD_PER_PX;
    aim();
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (reduceMotion || Math.abs(user.v) < 0.0004 || e.type === 'pointercancel') return;
    let v = Math.max(-0.006, Math.min(0.006, user.v)), t = performance.now();
    const fling = (now) => {
      const dt = Math.min(32, now - t); t = now;
      user.az += v * dt; v *= Math.pow(0.994, dt);
      aim();
      user.fling = Math.abs(v) > 0.00005 ? requestAnimationFrame(fling) : 0;
    };
    user.fling = requestAnimationFrame(fling);
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  const nudge = (d) => { cancelAnimationFrame(user.fling); user.az += d * 0.26; fig.classList.add('was-dragged'); aim(); };
  stage.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return; e.preventDefault(); nudge(d);
  });
  fig.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', () => nudge(+b.dataset.turn)));
}
wireDrag();

if (webglOK()) {
  fig.dataset.state = 'loading';
  liveBoard(stage, { id: 'pi5', theme: 'dark', fill: 0.8, label: 'Raspberry Pi 5 in 3D' })
    .then((s) => {
      st = s;
      // the shared helper shows the board straight on; start a little turned so it reads as 3D
      if (!user.az) user.az = -0.35;
      aim();
      fig.dataset.state = 'live'; fig.classList.add('is-live');
    })
    .catch((err) => { fig.dataset.state = 'poster'; stateEl.textContent = 'Still image'; console.warn('[pcb] board kept as a still:', err); });
} else {
  fig.dataset.state = 'poster'; stateEl.textContent = 'Still image';
}

// --------------------------------------------- one copper pulse along the bus
const bus = document.querySelector('.bus__list');
if (bus) {
  bus.querySelectorAll('.chip-mod').forEach((el, i) => el.style.setProperty('--i', String(i)));
  const replay = () => { bus.classList.remove('is-pulsing'); void bus.offsetWidth; bus.classList.add('is-pulsing'); };
  if (!reduceMotion) {
    new IntersectionObserver((es, io) => { if (es[0].isIntersecting) { replay(); io.disconnect(); } }, { threshold: 0.4 }).observe(bus);
    bus.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') replay(); });
  }
}
