// Shared live-board helper for the welcome variants. Uses the app's own model
// builders and scene (src/three), never restyles the canvas, and renders on
// demand: a short settle burst after any change, then nothing until it moves.
import { mount } from '/src/three/scene-manager.js';
import { viewDir, PRESET } from '/src/three/scene-setup.js';
import {
  preloadDetailedBoards, buildEsp32ForApp, buildEsp32S3ForApp, buildPi5ForApp,
} from '/src/three/detailed-boards.js';

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

export function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch { return false; }
}

const cache = {}, built_ = {};
// One Object3D can live in one scene only, so a board already on screen is built again.
export async function buildBoard(id) {
  if (cache[id] && !cache[id].parent) return cache[id];
  let built;
  if (id === 'esp32') { await preloadDetailedBoards(); built = buildEsp32ForApp(); }
  else if (id === 's3') built = buildEsp32S3ForApp({ cam: true });
  else if (id === 'pi5') built = buildPi5ForApp();
  else throw new Error('unknown board ' + id);
  const g = built.group || built;
  if (!cache[id]) { cache[id] = g; }
  built_[id] = built; g.userData.built = built;
  return g;
}
/** the full builder result (pinPoint, physPoint, size) for the last board of this kind */
export const builtOf = (id) => built_[id];

/**
 * stage: an element with a size. opts: { id, theme, fill, label, drag }
 * returns { setTarget(az, el), swap(id), settle(ms), az, viewer }
 */
export async function liveBoard(stage, opts = {}) {
  const group = await buildBoard(opts.id);
  const viewer = mount(stage, {
    object: group, theme: opts.theme || 'light', paused: true, controls: false, preserveDrawingBuffer: false,
    fill: opts.fill ?? 0.76, label: opts.label || '3D board',
  });
  viewer.canvas.style.touchAction = 'pan-y';
  viewer.canvas.setAttribute('role', 'img');
  const st = { viewer, az: 0, el: 0, tAz: 0, tEl: 0, raf: 0, target: null, id: opts.id, group, built: group.userData.built };

  const home = () => { viewer.frame(); st.target = viewer.getView().target.clone(); };
  const apply = () => {
    const cam = viewer.camera;
    cam.position.copy(st.target).addScaledVector(viewDir(PRESET.view.azimuth + st.az, PRESET.view.elevation + st.el), PRESET.camera.distance);
    cam.lookAt(st.target); cam.updateMatrixWorld();
  };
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
  const tick = () => {
    st.raf = 0;
    const k = reduceMotion ? 1 : (opts.lerp ?? 0.16);
    st.az += (st.tAz - st.az) * k; st.el += (st.tEl - st.el) * k;
    const moving = Math.abs(st.tAz - st.az) > 1e-4 || Math.abs(st.tEl - st.el) > 1e-4;
    if (!moving) { st.az = st.tAz; st.el = st.tEl; }
    apply(); viewer.render();
    if (moving) st.raf = requestAnimationFrame(tick); else st.settle(350);
  };
  st.request = () => { if (!st.raf) st.raf = requestAnimationFrame(tick); };
  st.setTarget = (az, el = 0) => { st.tAz = az; st.tEl = el; st.request(); };
  st.swap = async (id) => {
    if (id === st.id) return;
    const g = await buildBoard(id);
    viewer.content.clear(); viewer.content.add(g); st.id = id; st.group = g; st.built = g.userData.built;
    home(); apply(); viewer.render(); st.settle();
  };

  home(); apply(); viewer.render(); st.settle();
  let w0 = stage.clientWidth, h0 = stage.clientHeight;
  new ResizeObserver(() => {
    if (stage.clientWidth === w0 && stage.clientHeight === h0) return;
    w0 = stage.clientWidth; h0 = stage.clientHeight;
    home(); apply(); viewer.render(); st.settle(500);
  }).observe(stage);

  if (opts.drag) {
    // drag sideways to turn the board (camera only). Vertical stays page scroll.
    let x0 = null, az0 = 0;
    const c = viewer.canvas;
    c.style.cursor = 'grab';
    c.addEventListener('pointerdown', (e) => { x0 = e.clientX; az0 = st.tAz; c.style.cursor = 'grabbing'; });
    addEventListener('pointermove', (e) => { if (x0 == null) return; st.setTarget(az0 + (e.clientX - x0) / 180); });
    const up = () => { x0 = null; c.style.cursor = 'grab'; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  return st;
}

/** Mount boards lazily when [data-live-board] figures approach the viewport. */
export function autoBoards(onLive = () => {}, defaults = {}) {
  if (!webglOK()) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const fig = e.target;
      fig.dataset.state = 'loading';
      liveBoard(fig.querySelector('[data-stage]') || fig, {
        ...defaults, id: fig.dataset.liveBoard, fill: +fig.dataset.fill || defaults.fill,
        drag: fig.hasAttribute('data-drag'), label: fig.querySelector('img')?.alt,
      }).then((st) => { fig.dataset.state = 'live'; fig.classList.add('is-live'); onLive(fig, st); })
        .catch((err) => { fig.dataset.state = 'poster'; console.warn('[welcome] board kept as a still:', err); });
    }
  }, { rootMargin: '50% 0px' });
  document.querySelectorAll('[data-live-board]').forEach((f) => io.observe(f));
}
