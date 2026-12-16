// A "Dial It In". The knob drives the instrument: board in the screen (live 3D on
// capable devices, rendered stills otherwise), the readout, the LED and the spec sheet.
import { initDock } from '/welcome/_trio/themes.js';
import { LESSONS, LEVELS } from '/welcome/_trio/lessons.js';

initDock();
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 760px)').matches;
const IMG = '/welcome/_trio/img/';
const D = Math.PI / 180;

const DETENTS = [
  { key: 'esp32', label: 'ESP32', cap: 'ESP32 DevKit V1', sub: 'Dual-core, 240 MHz. 20 lessons in Arduino C++.' },
  { key: 'pi5', label: 'PI 5', cap: 'Raspberry Pi 5', sub: 'Quad-core, 2.4 GHz. 29 projects in Python.' },
  { key: 'both', label: 'BOTH', cap: 'ESP32 and Raspberry Pi 5', sub: 'Two tracks, 49 lessons and projects, one sign-in.' },
  { key: 'sandbox', label: 'SANDBOX', cap: 'Sandbox bench', sub: '33 parts and 12 starter circuits. Wire anything.' },
];
const ANG = [-90, -30, 30, 90];
const srcset = (k) => IMG + k + '-560.webp 560w, ' + IMG + k + '-960.webp 960w';

const screen = $('[data-screen]'), stage = $('[data-stage]');
const posterA = $('[data-poster]'), posterB = $('[data-poster-b]');
const dial = $('[data-knob]'), cap = $('[data-knob-cap]'), led = $('[data-led]');
const labs = $$('.knob__lab'), keys = $$('.keys .key'), sheet = $('[data-sheet]');
const S = { idx: 0, live: false, loading: false, ready: true, swaps: 0 };

// ------------------------------------------------------------------ the knob
function set(i, how = 'code') {
  i = Math.max(0, Math.min(3, i));
  if (i === S.idx && how !== 'init') return;
  const d = DETENTS[i];
  S.idx = i; S.swaps++;
  cap.style.setProperty('--rot', ANG[i] + 'deg');
  dial.setAttribute('aria-valuenow', String(i));
  dial.setAttribute('aria-valuetext', d.label);
  labs.forEach((b, j) => b.classList.toggle('is-on', j === i));
  keys.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  sheet.dataset.sel = String(i);
  $('[data-label]').textContent = d.label;
  $('[data-sub]').textContent = d.sub;
  $('[data-ch]').textContent = d.label;
  $('[data-cap]').textContent = d.cap;
  posterA.alt = d.cap + ' in 3D';
  if (how === 'init') return;
  if (how === 'user') { try { navigator.vibrate?.(8); } catch {} }
  led.classList.remove('is-hit'); void led.offsetWidth; led.classList.add('is-hit');
  clearTimeout(set.t); set.t = setTimeout(() => led.classList.remove('is-hit'), 420);
  $('[data-hint]').textContent = 'Turned to ' + d.label;
  swapView(i);
}
set(0, 'init');
labs.forEach((b) => b.addEventListener('click', () => set(+b.dataset.detent, 'user')));
keys.forEach((b) => b.addEventListener('click', () => set(+b.dataset.detent, 'user')));
dial.addEventListener('keydown', (e) => {
  const k = e.key; let n = null;
  if (k === 'ArrowRight' || k === 'ArrowUp') n = S.idx + 1;
  else if (k === 'ArrowLeft' || k === 'ArrowDown') n = S.idx - 1;
  else if (k === 'Home') n = 0; else if (k === 'End') n = 3;
  if (n == null) return;
  e.preventDefault(); set(n, 'user');
});
// drag in a circle: stepped, it jumps detent to detent as the pointer passes them
{
  let drag = null;
  const angleOf = (e) => { const r = dial.getBoundingClientRect(); return Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) / D; };
  dial.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, moved: false, a0: angleOf(e) }; dial.setPointerCapture(e.pointerId); });
  dial.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const a = angleOf(e);
    if (!drag.moved && Math.abs(a - drag.a0) < 8) return;
    drag.moved = true;
    const c = Math.max(-120, Math.min(120, a));
    set(Math.round((c + 90) / 60), 'user');
  });
  const end = (e) => { if (!drag) return; if (!drag.moved) set((S.idx + 1) % 4, 'user'); drag = null; };
  dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', () => { drag = null; });
}

// ------------------------------------------------------------------ stills and the 200 ms cross-dissolve
function swapView(i) {
  const k = DETENTS[i].key;
  if (!S.live) {
    posterB.srcset = srcset(k); posterB.sizes = posterA.sizes; posterB.src = IMG + k + '-560.webp';
    const go = () => {
      posterB.classList.add('is-on'); posterA.classList.remove('is-on');
      clearTimeout(swapView.t);
      swapView.t = setTimeout(() => {
        posterA.style.transition = posterB.style.transition = 'none';
        posterA.srcset = posterB.srcset; posterA.src = posterB.src;
        posterA.classList.add('is-on'); posterB.classList.remove('is-on');
        void posterA.offsetWidth; posterA.style.transition = posterB.style.transition = '';
      }, 210);
    };
    posterB.decode().then(go, go);
    return;
  }
  posterA.srcset = srcset(k); posterA.src = IMG + k + '-560.webp';
  const fadeIn = () => {
    posterA.classList.add('is-fading', 'is-on');
    setTimeout(async () => { await V.show(k); posterA.classList.remove('is-fading'); }, 100);
  };
  posterA.decode().then(fadeIn, fadeIn);
}

// ------------------------------------------------------------------ live 3D (capable devices only)
const V = { show: async () => {} };
function webglOK() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }
async function goLive() {
  if (S.live || S.loading || !webglOK()) return;
  S.loading = true; $('[data-mode]').textContent = 'LOADING';
  try {
    const [THREE, { mount }, { viewDir, PRESET }, { buildBoard }, { makePart, drawScreen }] = await Promise.all([
      import('three'), import('/src/three/scene-manager.js'), import('/src/three/scene-setup.js'), import('/welcome/lib/board.js'), import('/src/core/parts.js'),
    ]);
    const hold = (o) => { const g = new THREE.Group(); g.add(o); return g; };
    const lift = (g) => { g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(g); g.position.y -= bb.min.y; return g; };
    const configs = {};
    const build = async (k) => {
      if (configs[k]) return configs[k];
      let g;
      if (k === 'esp32' || k === 'pi5') g = lift(hold(await buildBoard(k)));
      else if (k === 'both') {
        g = new THREE.Group();
        const a = lift(hold(await buildBoard('esp32'))), c = lift(hold(await buildBoard('pi5')));
        const ba = new THREE.Box3().setFromObject(a), bc = new THREE.Box3().setFromObject(c);
        a.position.x = -(ba.max.x - ba.min.x) / 2 - 0.9 - (ba.min.x + ba.max.x) / 2 - 1.6; a.position.z = 1.2;
        c.position.x = (bc.max.x - bc.min.x) / 2 - (bc.min.x + bc.max.x) / 2 - 0.4; c.position.z = -0.6;
        g.add(a, c);
      } else {
        g = new THREE.Group(); g.add(lift(hold(await buildBoard('esp32'))));
        const put = (type, x, z, deg, opts = {}) => { const inst = makePart(type, opts); const h = lift(hold(inst.group)); h.position.set(x, h.position.y, z); h.rotation.y = deg * D; g.add(h); return inst; };
        put('dht22', -3.9, -3.2, 14); const o = put('oled', 4.4, -2.6, -14); put('led', -3.7, 2.6, 0, { color: 'red' }); put('ring', 4.3, 2.8, 0);
        try { drawScreen(o, (ctx, w, h) => { ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#bfefff'; ctx.font = 'bold 56px monospace'; ctx.textBaseline = 'middle'; ctx.fillText('Hello', 34, h / 2 + 4); }); } catch {}
      }
      return (configs[k] = g);
    };
    const first = await build(DETENTS[S.idx].key);
    const root = new THREE.Group(); root.add(first);
    const viewer = mount(stage, { object: root, theme: 'light', paused: true, controls: false, preserveDrawingBuffer: false, fill: 0.9, label: '3D board' });
    viewer.ground.grid.visible = false;
    viewer.ground.shadowMat.color.set('#000000'); viewer.ground.shadowMat.opacity = 0.22;
    viewer.scene.traverse((l) => { if (l.isLight && l.castShadow && l.shadow) { l.shadow.mapSize.set(2048, 2048); l.shadow.radius = 4; l.shadow.map?.dispose(); l.shadow.map = null; } });
    viewer.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    viewer.resize?.();
    viewer.canvas.style.touchAction = 'pan-y';
    viewer.canvas.setAttribute('role', 'img');
    let target = null, az = 0, el = 0, pAz = 0, pEl = 0, tpAz = 0, tpEl = 0;
    const home = () => { viewer.frame(); target = viewer.getView().target.clone(); };
    const apply = () => {
      const cam = viewer.camera;
      cam.position.copy(target).addScaledVector(viewDir(PRESET.view.azimuth + az, PRESET.view.elevation + el), PRESET.camera.distance);
      cam.lookAt(target); cam.updateMatrixWorld();
    };
    const draw = () => { apply(); viewer.render(); };
    home(); viewer.renderer.shadowMap.needsUpdate = true; draw();
    let cur = first, t0 = performance.now();
    V.show = async (k) => {
      const g = await build(k);
      if (g !== cur) { root.remove(cur); root.add(g); cur = g; }
      t0 = performance.now(); pAz = 0; V.resetUser?.();   // reset the yaw
      home(); viewer.renderer.shadowMap.needsUpdate = true; draw();
    };
    new ResizeObserver(() => { home(); viewer.renderer.shadowMap.needsUpdate = true; draw(); }).observe(stage);
    // follow pointer (fine pointers) or tilt (phones); not with reduced motion
    if (!reduce) {
      addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || drag) return; tpAz = (e.clientX / innerWidth - 0.5) * 16 * D; tpEl = (e.clientY / innerHeight - 0.5) * -6 * D; }, { passive: true });
      addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; tpAz = Math.max(-1, Math.min(1, e.gamma / 30)) * 10 * D; tpEl = Math.max(-1, Math.min(1, ((e.beta || 45) - 45) / 30)) * -4 * D; }, { passive: true });
    }
    // drag sideways on the board to turn it (vertical stays page scroll)
    let drag = null, uAz = 0;
    const cv = viewer.canvas; cv.style.cursor = 'grab';
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, a: uAz }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; kick(); });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; uAz = drag.a + (e.clientX - drag.x) / 150; kick(); });
    const up = () => { drag = null; cv.style.cursor = 'grab'; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    V.resetUser = () => { uAz = 0; };
    S.probe = () => { draw(); const gl = viewer.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); let n = 0; for (let i = 3; i < px.length; i += 16) if (px[i] > 20) n++; return { w, h, painted: n / (px.length / 16), cw: viewer.canvas.clientWidth, ch: viewer.canvas.clientHeight }; };
    // idle yaw at 30 fps, paused off screen or in a hidden tab
    let on = true, last = 0, yawShown = 0;
    function kick() { if (!loop.raf) loop.raf = requestAnimationFrame(loop); }
    new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) kick(); }).observe(screen);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    function loop(now) {
      loop.raf = 0;
      if (!on || document.hidden) return;
      if (!reduce || drag) loop.raf = requestAnimationFrame(loop);
      if (now - last < 33 && !reduce) return; last = now;
      pAz += (tpAz - pAz) * 0.08; pEl += (tpEl - pEl) * 0.08;
      const yaw = reduce ? 0 : Math.sin((now - t0) / 1000 * 0.42) * 14 * D;
      az = yaw + pAz + uAz; el = pEl; draw();
      if (now - yawShown > 200) { yawShown = now; const v = Math.round(az / D); $('[data-yaw]').textContent = (v < 0 ? '-' : '+') + String(Math.abs(v)).padStart(2, '0'); }
    }
    S.live = true; posterB.classList.remove('is-on'); screen.classList.add('is-live'); $('[data-mode]').textContent = 'LIVE 3D';
    if (cur !== configs[DETENTS[S.idx].key]) await V.show(DETENTS[S.idx].key);   // the dial moved while loading
    $('[data-hint]').textContent = 'Live 3D. Turn the dial';
    kick();
  } catch (err) {
    console.warn('[dial] kept the stills:', err);
    $('[data-mode]').textContent = 'STILL';
  } finally { S.loading = false; }
}
// live 3D on every device with WebGL; the poster is only a placeholder while it loads
if (webglOK()) {
  const start = () => setTimeout(() => goLive(), phone ? 150 : 250);
  if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });
} else $('[data-hint]').textContent = 'Still image. Turn the dial';

// ------------------------------------------------------------------ parts drawer: 2 s loops on tap
$$('.pc').forEach((li) => {
  const b = $('.pc__btn', li); let t = 0;
  b.addEventListener('click', () => {
    li.classList.remove('is-play'); void li.offsetWidth; li.classList.add('is-play'); b.setAttribute('aria-pressed', 'true');
    clearTimeout(t); t = setTimeout(() => { li.classList.remove('is-play'); b.setAttribute('aria-pressed', 'false'); }, reduce ? 2600 : 2200);
  });
});

// ------------------------------------------------------------------ lessons with level switches
const list = $('[data-list]');
const L = { track: 'esp32', on: new Set([1, 2, 3]) };
const arrow = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function renderList() {
  const all = LESSONS.filter((x) => x[0] === L.track);
  const rows = all.filter((x) => L.on.has(x[3]));
  list.innerHTML = rows.map(([, n, t, lv, href]) => '<li><a href="' + href + '"><span class="n">' + String(n).padStart(2, '0') + '</span><span class="t">' + esc(t) + '</span><span class="l"><i aria-hidden="true">' + [1, 2, 3].map((k) => '<b' + (k <= lv ? ' class="on"' : '') + '></b>').join('') + '</i>' + LEVELS[lv - 1] + '</span>' + arrow + '</a></li>').join('');
  $('[data-count]').textContent = String(rows.length);
  $('[data-total]').textContent = String(all.length);
  $('[data-empty]').hidden = rows.length > 0;
}
$$('[data-track]').forEach((b) => b.addEventListener('click', () => { L.track = b.dataset.track; $$('[data-track]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderList(); }));
$$('[data-lvl]').forEach((b) => b.addEventListener('click', () => { const v = +b.dataset.lvl; const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(on)); on ? L.on.add(v) : L.on.delete(v); renderList(); }));
renderList();

// ------------------------------------------------------------------ phone: sticky Google button after the hero
{
  const go = $('[data-dock-go]'), link = $('a', go);
  let pastHero = false, atEnd = false;
  const upd = () => { const v = pastHero && !atEnd; go.classList.toggle('is-on', v); go.setAttribute('aria-hidden', String(!v)); link.tabIndex = v ? 0 : -1; };
  new IntersectionObserver(([e]) => { pastHero = !e.isIntersecting && e.boundingClientRect.top < 0; upd(); }).observe($('.dev'));
  new IntersectionObserver(([e]) => { atEnd = e.isIntersecting; upd(); }).observe($('.cta-band'));
}

window.__dial = { state: () => ({ idx: S.idx, label: $('[data-label]').textContent, aria: dial.getAttribute('aria-valuetext'), live: S.live, sel: sheet.dataset.sel, swaps: S.swaps, rot: cap.style.getPropertyValue('--rot'), rows: list.children.length }), goLive, probe: () => S.probe?.() || null };
