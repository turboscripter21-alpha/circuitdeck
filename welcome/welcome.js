// Circuit Sim welcome page: live 3D boards (rendered on demand), the pin-header
// signature, and a signed-in hint. No Firebase SDK is loaded on this page.
import { mount } from '/src/three/scene-manager.js';
import { viewDir, PRESET } from '/src/three/scene-setup.js';
import {
  preloadDetailedBoards, buildEsp32ForApp, buildEsp32S3ForApp, buildPi5ForApp,
} from '/src/three/detailed-boards.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------------------------------------------------------------- 3D boards
function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

const BUILDERS = {
  esp32: async () => { await preloadDetailedBoards(); return buildEsp32ForApp(); },
  s3: async () => buildEsp32S3ForApp({ cam: true }),
  pi5: async () => buildPi5ForApp(),
};
const FILL = { esp32: 0.78, s3: 0.74, pi5: 0.78 };
const viewers = {};

function makeViewer(fig, id, built) {
  const stage = fig.querySelector('.board__stage');
  const viewer = mount(stage, {
    object: built.group || built, theme: 'light', paused: true, controls: false, preserveDrawingBuffer: false,
    fill: FILL[id], label: fig.querySelector('img')?.alt || '3D board',
  });
  viewer.canvas.style.touchAction = 'pan-y';   // never trap page scroll on phones
  viewer.canvas.setAttribute('role', 'img');
  const st = { viewer, id, az: 0, el: 0, tAz: 0, tEl: 0, raf: 0, dirty: true, target: null, k: 0.16 };

  function home() {
    viewer.frame();
    st.target = viewer.getView().target.clone();
  }
  function apply() {
    const cam = viewer.camera;
    const dir = viewDir(PRESET.view.azimuth + st.az, PRESET.view.elevation + st.el);
    cam.position.copy(st.target).addScaledVector(dir, PRESET.camera.distance);
    cam.lookAt(st.target);
    cam.updateMatrixWorld();
  }
  function tick() {
    st.raf = 0;
    const k = reduce ? 1 : st.k;
    st.az += (st.tAz - st.az) * k;
    st.el += (st.tEl - st.el) * k;
    const moving = Math.abs(st.tAz - st.az) > 1e-4 || Math.abs(st.tEl - st.el) > 1e-4;
    if (!moving) { st.az = st.tAz; st.el = st.tEl; }
    apply();
    viewer.render();
    if (moving) st.raf = requestAnimationFrame(tick);
    else st.settle(350);
  }
  st.request = () => { if (!st.raf) st.raf = requestAnimationFrame(tick); };
  st.setTarget = (az, el = 0) => { st.tAz = az; st.tEl = el; st.request(); };

  // The app renders every frame; this page renders on demand. After a (re)frame
  // it runs a short settle burst so the VSM soft shadow converges exactly as it
  // does in the app, then stops drawing until something moves.
  let settleUntil = 0, settleRaf = 0;
  st.settle = (ms = 900) => {
    settleUntil = Math.max(settleUntil, performance.now() + ms);
    if (settleRaf) return;
    const loop = () => {
      settleRaf = 0;
      viewer.renderer.shadowMap.needsUpdate = true;
      apply(); viewer.render();
      if (performance.now() < settleUntil) settleRaf = requestAnimationFrame(loop);
    };
    settleRaf = requestAnimationFrame(loop);
  };
  home(); apply(); viewer.render(); st.settle();
  let w0 = stage.clientWidth, h0 = stage.clientHeight;
  new ResizeObserver(() => {
    if (stage.clientWidth === w0 && stage.clientHeight === h0) return;
    w0 = stage.clientWidth; h0 = stage.clientHeight;
    home(); apply(); viewer.render(); st.settle(500);
  }).observe(stage);
  fig.classList.add('is-live');
  return st;
}

async function bootBoard(fig) {
  const id = fig.dataset.board;
  if (viewers[id] || fig.dataset.state) return;
  fig.dataset.state = 'loading';
  try {
    const built = await BUILDERS[id]();
    viewers[id] = makeViewer(fig, id, built);
    if (id === 'pi5') wirePiDrag(fig, viewers[id]);
    if (id === 'esp32') wireDrag(fig, viewers[id], heroUser, heroAim);
    fig.dataset.state = 'live';
    onScroll();
  } catch (err) {
    fig.dataset.state = 'poster';          // the poster image stays up
    console.warn('[welcome] 3D board kept as a still image:', id, err);
  }
}

if (webglOK()) {
  const figs = [...document.querySelectorAll('[data-board]')];
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); bootBoard(e.target); }
  }, { rootMargin: '60% 0px 60% 0px' });
  figs.forEach((f) => io.observe(f));
  // Build the later boards while the reader is still on the hero, one per idle
  // slot, so the model build and shader compile never land mid-scroll.
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
  const warm = (list) => {
    const f = list.shift(); if (!f) return;
    idle(() => { io.unobserve(f); bootBoard(f).then(() => setTimeout(() => warm(list), 400)); }, { timeout: 4000 });
  };
  addEventListener('load', () => setTimeout(() => warm(figs.filter((f) => f.dataset.board !== 'esp32')), 1200), { once: true });
}

// Hero: the board leans toward the pointer (desktop only, never on touch).
const hero = document.querySelector('.hero');
if (finePointer && !reduce && hero) {
  hero.addEventListener('pointermove', (e) => {
    const v = viewers.esp32; if (!v) return;
    const r = hero.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    heroLean.az = x * 0.32; heroLean.el = -y * 0.12; heroAim();
  });
  hero.addEventListener('pointerleave', () => { heroLean.az = 0; heroLean.el = 0; heroAim(); });
}

// ------------------------------------------- the Pi 5 turns under your hand
// Scroll turns it (the peak); a sideways drag adds the reader's own turn on top,
// so the two never fight. Touch: the canvas keeps touch-action: pan-y, so a
// vertical swipe still scrolls the page and only a sideways drag turns the board.
const piScroll = { az: 0, el: 0 };
const piUser = { az: 0, v: 0, fling: 0 };
let piFig = null;
function piAim() { viewers.pi5?.setTarget(piScroll.az + piUser.az, piScroll.el); }

// Hero: the ESP32 leans toward a mouse pointer and turns under a drag, the same way.
const heroLean = { az: 0, el: 0 };
const heroUser = { az: 0, v: 0, fling: 0 };
function heroAim() { viewers.esp32?.setTarget(heroLean.az + heroUser.az, heroLean.el); }
// read-only hook for the test suite: the scroll turn and the reader's own turn
window.__welcome = {
  piView: () => ({ scroll: +piScroll.az.toFixed(3), user: +piUser.az.toFixed(3) }),
  heroView: () => ({ user: +heroUser.az.toFixed(3) }),
};

function wirePiDrag(fig, st) { piFig = fig; wireDrag(fig, st, piUser, piAim); }

function wireDrag(fig, st, user, aim) {
  const stage = fig.querySelector('.board__stage');
  let id = null, x0 = 0, az0 = 0, lastX = 0, lastT = 0;
  const RAD_PER_PX = 1 / 170;
  stage.addEventListener('pointerdown', (e) => {
    if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;   // one pointer only
    id = e.pointerId; x0 = lastX = e.clientX; lastT = e.timeStamp; az0 = user.az; user.v = 0;
    cancelAnimationFrame(user.fling); user.fling = 0;
    st.k = 0.5;                                    // follow the finger closely
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 4 && !stage.hasPointerCapture(e.pointerId)) {
      try { stage.setPointerCapture(e.pointerId); } catch {}
      fig.classList.add('was-dragged');
    }
    const dt = Math.max(1, e.timeStamp - lastT);
    user.v = 0.8 * user.v + 0.2 * ((e.clientX - lastX) * RAD_PER_PX / dt);   // rad per ms
    lastX = e.clientX; lastT = e.timeStamp;
    user.az = az0 + dx * RAD_PER_PX;
    aim();
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null; st.k = 0.16;
    if (reduce || Math.abs(user.v) < 0.0004 || e.type === 'pointercancel') return;
    // a flick carries on and slows down (friction, not a hard stop)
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
  stage.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    user.az += d * 0.26; fig.classList.add('was-dragged'); aim();
  });
  aim();
}

// ------------------------------------------------- scroll: Pi orbit + header
const piAct = document.getElementById('pi5');
const pins = [...document.querySelectorAll('.header a[data-pin]')];
const headerEl = document.querySelector('.header');
const sections = pins.map((a) => document.getElementById(a.dataset.pin));
let anchors = [];

function measure() {
  const vh = innerHeight;
  const max = Math.max(1, document.documentElement.scrollHeight - vh);
  anchors = sections.map((s, i) => {
    if (i === 0) return 0;
    if (i === sections.length - 1) return max;
    return Math.min(max, Math.max(0, s.getBoundingClientRect().top + scrollY - vh * 0.45));
  });
}

function piProgress() {
  const r = piAct.getBoundingClientRect();
  const travel = Math.max(1, piAct.offsetHeight - innerHeight);
  return clamp01(-r.top / travel);
}

let scheduled = false;
function onScroll() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    const y = scrollY;
    // the wire: piecewise between exhibit anchors, so each pin is reached exactly
    let wire = 0;
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i], b = anchors[i + 1];
      if (y >= b) { wire = (i + 1) / (anchors.length - 1); continue; }
      if (y > a) wire = (i + clamp01((y - a) / Math.max(1, b - a))) / (anchors.length - 1);
      break;
    }
    headerEl.style.setProperty('--wire', wire.toFixed(4));
    let current = 0;
    pins.forEach((a, i) => {
      const high = y >= anchors[i] - 2;
      a.classList.toggle('is-high', high);
      if (high) current = i;
    });
    pins.forEach((a, i) => a.setAttribute('aria-current', String(i === current)));
    document.body.classList.toggle('is-closed', wire >= 0.999);

    // the peak: scroll turns the Pi 5 (camera only; the model is untouched)
    const pi = viewers.pi5;
    if (pi && reduce) piFig?.classList.add('show-hint');
    if (pi && !reduce) {
      const r = piAct.getBoundingClientRect();
      if (r.bottom > -50 && r.top < innerHeight + 50) {
        const p = piProgress();
        piScroll.az = -0.75 + p * 2.3;
        piScroll.el = -0.16 * Math.sin(p * Math.PI);
        piFig?.classList.toggle('show-hint', p > 0.35);
        piAim();
      }
    }
  });
}

measure();
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { measure(); onScroll(); });
addEventListener('load', () => { measure(); onScroll(); });
document.fonts?.ready.then(() => { measure(); onScroll(); });
onScroll();

// Keyboard on the rail: the rail is translated by scroll, so a focused card can
// sit off to the side. Scroll the page to the point where that card is in view.
const tracksAct = document.getElementById('tracks');
const rail = tracksAct?.querySelector('.rail');
if (rail && !reduce) {
  rail.addEventListener('focusin', (e) => {
    const card = e.target.closest('.item, .rail__lead, .rail__note'); if (!card) return;
    const over = rail.scrollWidth - innerWidth; if (over <= 0) return;
    const extra = 1 + (parseFloat(rail.dataset.scPan) || 0);
    const want = Math.max(0, Math.min(over * extra, card.offsetLeft - (innerWidth - card.offsetWidth) / 2));
    rail.parentElement.scrollLeft = 0;          // the browser may have scrolled the clipped stage sideways
    const top = tracksAct.getBoundingClientRect().top + scrollY;
    const travel = tracksAct.offsetHeight - innerHeight;
    scrollTo({ top: top + travel * (want / (over * extra)), behavior: 'instant' });
  });
}

// rail items settle in sequence (CSS reads --i against the act's --sc-p)
document.querySelectorAll('.tracks .item').forEach((el, i) => el.style.setProperty('--i', String(i)));

// ------------------------------------------- signed-in hint (read only, no SDK)
// If Firebase already has a signed-in user in this browser, the sign-in buttons
// say "Open Circuit Sim" instead. We only look; we never create the database.
(async () => {
  try {
    if (!indexedDB.databases) return;
    const dbs = await indexedDB.databases();
    if (!dbs.some((d) => d.name === 'firebaseLocalStorageDb')) return;
    const req = indexedDB.open('firebaseLocalStorageDb');
    req.onupgradeneeded = () => { req.transaction.abort(); };
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); return; }
      const all = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAllKeys();
      all.onsuccess = () => {
        const signedIn = (all.result || []).some((k) => String(k).startsWith('firebase:authUser:'));
        db.close();
        if (signedIn) document.querySelectorAll('[data-signin]').forEach((a) => { a.textContent = 'Open my dashboard'; a.href = '/welcome/dashboard/'; });
      };
    };
  } catch { /* the default label is fine */ }
})();
