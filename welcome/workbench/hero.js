// Circuit Sim landing, workbench v2: a sunlit studio desk. The app's own ESP32
// or Raspberry Pi 5 sits big in the middle of a light sage cutting mat, with
// three or four Circuit Sim library parts at the edges. The board and part
// builders are imported as they are; this file only places them, lights the
// desk and moves the camera.
import * as THREE from 'three';
import { mount } from '/src/three/scene-manager.js';
import { viewDir, PRESET } from '/src/three/scene-setup.js';
import { makePart } from '/src/core/parts.js';
import { buildBoard, builtOf, webglOK, reduceMotion } from '../lib/board.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const D = Math.PI / 180;
const DESK = '#cfd7d4';

// parts: [library id, x, z, turn (deg), options, callout]; positions in board widths
const BENCH = {
  esp32: {
    title: 'ESP32', level: 'Beginner', href: '/', boardName: 'ESP32 DevKit V1',
    sub: 'From your first blink to Wi-Fi in 20 Arduino lessons.',
    alt: 'ESP32 DevKit V1 on a studio cutting mat, with an ultrasonic sensor, an OLED screen, a servo and an LED at the edges',
    parts: [
      ['dht22', -2.6, -3.9, 12, {}, 'DHT22 sensor'],
      ['oled', 4.3, -3.0, -12, {}, 'OLED 0.96"'],
      ['pot', 4.0, 3.0, -10, {}, 'Potentiometer'],
      ['led', -3.6, 2.4, 0, { color: 'red' }, 'Red LED'],
    ],
    tall: [[-1.5, -4.6, 0], [2.4, -4.3, -10], [2.2, 4.0, -20], [-2.4, 3.5, 0]],
    labels: (b) => [
      ['ESP32-WROOM module', V(-1.6, 0.7, 0)],
      ['Micro-USB', V(2.62, 0.45, 0)],
      ['GPIO 2, onboard LED', b.pinPoint ? b.pinPoint('GPIO2') : null],
    ],
  },
  pi5: {
    title: 'Raspberry Pi 5', level: 'Intermediate', href: '/pi5/', boardName: 'Raspberry Pi 5',
    sub: 'Python projects on a real quad-core Linux board.',
    alt: 'Raspberry Pi 5 on a studio cutting mat, with Camera Module 3, a PIR sensor, a NeoPixel ring and a 16x2 LCD at the edges',
    parts: [
      ['cam3', -7.2, -5.0, 18, {}, 'Camera Module 3'],
      ['pir', 7.0, -5.2, -12, {}, 'PIR motion sensor'],
      ['ring', 7.8, 4.6, 0, {}, 'NeoPixel ring'],
      ['mpu6050', -7.4, 4.4, 10, {}, 'MPU-6050 IMU'],
    ],
    tall: [[-2.4, -6.0, 0], [2.8, -6.2, -8], [2.6, 6.2, 0], [-1.8, 7.4, 0]],
    labels: (b) => [
      ['40-pin GPIO header', b.physPoint ? b.physPoint(21) : null],
      ['BCM2712 chip', V(-1.2, 0.5, 0.3)],
      ['USB 3 and Ethernet', V(4.3, 1.0, 0)],
    ],
  },
};

const hero = document.querySelector('.wb');
const stage = hero.querySelector('[data-stage]');
const card = hero.querySelector('.wb__card');
const bar = hero.querySelector('.wb__bar');
const top = document.querySelector('.top');
const tagLayer = hero.querySelector('[data-tags]');
const titleEl = hero.querySelector('[data-title]');
const subEl = hero.querySelector('[data-sub]');
const levelEl = hero.querySelector('[data-level-text]');
const goEl = hero.querySelector('[data-go]');
const boardBtns = [...hero.querySelectorAll('[data-board]')];
const viewBtns = [...hero.querySelectorAll('[data-view]')];
const rotBtn = hero.querySelector('[data-rotate]');
const labBtn = hero.querySelector('[data-labels]');
const asmBtn = hero.querySelector('[data-assemble]');
const posters = [...hero.querySelectorAll('[data-poster]')];
const live = hero.querySelector('[data-live]');

let boardId = 'esp32';
const S = { viewer: null, ready: false, desk: null, items: [], labels: [], tags: [], az: 0, el: 0, tw: null, rotate: false, showLabels: false, view: 'home', anim: null, raf: 0, last: 0, tall: false };
const VIEWS = {
  home: { az: -22 * D, el: 47 * D },
  top: { az: 0, el: 89.4 * D },
  bottom: { az: 0, el: -62 * D },
  front: { az: 0, el: 9 * D },
};

function setCopy(id) {
  const b = BENCH[id];
  titleEl.textContent = b.title;
  subEl.textContent = b.sub;
  levelEl.textContent = b.level;
  hero.querySelector('.wb__go .lvl').dataset.level = b.level.toLowerCase();
  goEl.href = b.href;
  goEl.setAttribute('aria-label', 'Start journey on the ' + b.title);
  boardBtns.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.board === id)));
  hero.dataset.board = id;
  posters.forEach((p) => { p.hidden = p.dataset.poster !== id; });
  stage.setAttribute('aria-label', b.alt + '. Use the buttons below to change the view.');
  document.dispatchEvent(new CustomEvent('wb:board', { detail: id }));
}

// ---------------------------------------------------------------- the desk
function gridLines(half, step, y, color, opacity, majorEvery, majorOpacity) {
  const minor = [], major = [];
  const n = Math.round(half / step);
  for (let i = -n; i <= n; i++) {
    const v = i * step, arr = (majorEvery && i % majorEvery === 0) ? major : minor;
    arr.push(-half, y, v, half, y, v, v, y, -half, v, y, half);
  }
  const g = new THREE.Group();
  for (const [arr, op] of [[minor, opacity], [major, majorOpacity || opacity]]) {
    if (!arr.length) continue;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false }));
    l.userData.outline = false; l.layers.set(1); g.add(l);
  }
  return g;
}
function makeDesk() {
  const g = new THREE.Group(); g.name = 'studio-desk';
  // the floor runs far past the camera, so the frame is always desk, never void
  const fgeo = new THREE.PlaneGeometry(600, 600); fgeo.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(fgeo, new THREE.MeshBasicMaterial({ color: '#cfd7d4' }));
  floor.position.y = -0.3; floor.receiveShadow = true;
  // the cutting mat: one step lighter, with a fine centimetre grid
  const mgeo = new THREE.PlaneGeometry(40, 40); mgeo.rotateX(-Math.PI / 2);
  const mat = new THREE.Mesh(mgeo, new THREE.MeshBasicMaterial({ color: '#e2e7e5' }));
  mat.receiveShadow = true;
  const edge = new THREE.Mesh(new THREE.BoxGeometry(40, 0.26, 40), new THREE.MeshStandardMaterial({ color: '#9fb0ab', roughness: 0.9 }));
  edge.position.y = -0.135; edge.receiveShadow = true;
  for (const m of [floor, mat, edge]) { m.userData.outline = false; m.layers.set(1); }
  const fl = gridLines(150, 5, -0.29, '#111715', 0.06);
  const ml = gridLines(20, 1, 0.003, '#111715', 0.09, 5, 0.2);
  g.add(floor, fl, edge, mat, ml);
  return g;
}
function studioLights(scene) {
  // soft three-point light on top of the app's own key and hemisphere
  const fill = new THREE.DirectionalLight('#eef6ff', 0.55); fill.position.set(60, 50, 40);
  const rim = new THREE.DirectionalLight('#fff4e6', 0.45); rim.position.set(-20, 40, -70);
  const sky = new THREE.HemisphereLight('#ffffff', '#c3ccc9', 0.35);
  scene.add(fill, rim, sky);
  scene.fog = new THREE.Fog(DESK, 120, 260);
}

// ---------------------------------------------------------------- building
const MAT_Y = -0.02;
const partCache = {}, boardCache = {};
function holder(obj, name) { const h = new THREE.Group(); h.name = name; h.add(obj); return h; }
async function benchItems(id) {
  const b = BENCH[id];
  if (!boardCache[id]) {
    const board = await buildBoard(id);
    const box = new THREE.Box3().setFromObject(board);
    boardCache[id] = { h: holder(board, 'board-' + id), lift: MAT_Y - box.min.y, built: builtOf(id), board };
  }
  const bc = boardCache[id];
  const items = [{ obj: bc.h, home: V(0, bc.lift, 0), rot: 0, kind: 'board', name: b.boardName, type: id }];
  partCache[id] ||= b.parts.map(([type, , , , opts]) => holder(makePart(type, opts).group, 'part-' + type));
  b.parts.forEach(([type, x, z, deg, , label], i) => {
    const t = S.tall ? b.tall[i] : [x, z, deg];
    items.push({ obj: partCache[id][i], home: V(t[0], MAT_Y, t[1]), rot: t[2] * D, kind: 'part', name: label, type });
  });
  const labels = b.labels(bc.built).filter((l) => l[1]).map(([t, p], i) => ({ text: t, local: p.clone(), obj: bc.board, lift: i % 2 }));
  for (const it of items) if (it.kind === 'part') labels.push({ text: it.name, local: V(0, 0.9, 0), obj: it.obj, part: true });
  return { items, labels };
}
function placeAll() { for (const it of S.items) { it.obj.position.copy(it.home); it.obj.rotation.set(0, it.rot, 0); } }

// ---------------------------------------------------------------- camera
const tmp = new THREE.Vector3();
let BOARD_PTS = [], CENTER = V(0, 0, 0);
function boardPoints() {
  const it = S.items[0]; const pts = [];
  it.obj.position.copy(it.home); it.obj.rotation.set(0, 0, 0); it.obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(it.obj);
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(V(x, y, z));
  return pts;
}
function freeRect() {
  const r = stage.getBoundingClientRect();
  const W = r.width, H = r.height;
  const tb = top.getBoundingClientRect().bottom - r.top;
  const cr = card.getBoundingClientRect(), br = bar.getBoundingClientRect();
  if (S.tall) { const y0 = cr.bottom - r.top + 6, y1 = br.top - r.top - 6; return { x: 0, y: y0, w: W, h: Math.max(120, y1 - y0), W, H }; }
  const x0 = Math.min(W * 0.34, cr.right - r.left), y0 = Math.max(0, tb), y1 = br.top - r.top;
  return { x: x0, y: y0, w: Math.max(200, W - x0), h: Math.max(160, y1 - y0), W, H };
}
function basis(az, el) {
  const dir = viewDir(PRESET.view.azimuth + az, el);
  const up0 = Math.abs(el) > 89 * D ? V(0, 0, -1) : V(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up0, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  return { dir, right, up, up0 };
}
function extents(az, el) {
  const { right, up } = basis(az, el);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of BOARD_PTS) { tmp.copy(p).sub(CENTER); const a = tmp.dot(right), b = tmp.dot(up); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  return { x0, x1, y0, y1 };
}
let ZOOM_AT = new Map();
function zoomFor(el, fr) {
  // the board is the hero: it fills most of the free area, at every turn of this elevation
  const key = Math.round(el * 1000) + ':' + Math.round(fr.w) + 'x' + Math.round(fr.h);
  if (ZOOM_AT.has(key)) return ZOOM_AT.get(key);
  let z = Infinity;
  for (let i = 0; i < 12; i++) { const e = extents(i * Math.PI / 6, el); z = Math.min(z, fr.w / (e.x1 - e.x0), fr.h / (e.y1 - e.y0)); }
  const fill = S.tall ? 0.8 : 0.62;
  z *= fill;
  ZOOM_AT.set(key, z);
  return z;
}
function applyCamera(zoomK = 1) {
  const v = S.viewer; if (!v) return;
  const cam = v.camera, fr = freeRect();
  const { dir, right, up, up0 } = basis(S.az, S.el);
  const z = zoomFor(S.el, fr) * zoomK;
  const e = extents(S.az, S.el);
  const q = CENTER.clone().addScaledVector(right, (e.x0 + e.x1) / 2).addScaledVector(up, (e.y0 + e.y1) / 2);
  const fx = fr.x + fr.w / 2, fy = fr.y + fr.h / 2;
  const target = q.addScaledVector(right, -(fx - fr.W / 2) / z).addScaledVector(up, (fy - fr.H / 2) / z);
  cam.up.copy(up0);
  cam.position.copy(target).addScaledVector(dir, PRESET.camera.distance);
  cam.lookAt(target);
  cam.zoom = z; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  // from below, the desk would hide the board: let the studio colour show instead
  if (S.desk) { S.desk.visible = S.el > 2 * D; v.ground.floor.visible = S.desk.visible; }
}

// ---------------------------------------------------------------- labels
function buildTags() {
  tagLayer.replaceChildren();
  S.tags = S.labels.map((l) => {
    const el = document.createElement('span');
    el.className = 'tag' + (l.part ? ' tag--part' : ' tag--board') + (l.lift ? ' tag--hi' : '');
    const t = document.createElement('span'); t.className = 'tag__t'; t.textContent = l.text; el.appendChild(t);
    tagLayer.appendChild(el);
    return el;
  });
}
function placeTags() {
  if (!S.showLabels || !S.viewer) return;
  const cam = S.viewer.camera, r = stage.getBoundingClientRect();
  S.labels.forEach((l, i) => {
    l.obj.updateMatrixWorld();
    const p = l.local.clone().applyMatrix4(l.obj.matrixWorld).project(cam);
    const x = (p.x + 1) / 2 * r.width, y = (1 - p.y) / 2 * r.height;
    const el = S.tags[i];
    el.hidden = x < 8 || x > r.width - 8 || y < 70 || y > r.height - 8;
    el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
  });
}

// ---------------------------------------------------------------- loop
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t) => { const c1 = 1.2, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
function frame(now) {
  S.raf = 0;
  const dt = Math.min(0.2, (now - (S.last || now)) / 1000); S.last = now;
  let busy = false, zoomK = 1;
  if (S.tw) {
    const k = Math.min(1, (now - S.tw.t0) / S.tw.ms), e = ease(k);
    S.az = S.tw.a0 + (S.tw.a1 - S.tw.a0) * e; S.el = S.tw.e0 + (S.tw.e1 - S.tw.e0) * e;
    if (k >= 1) S.tw = null; else busy = true;
  }
  if (S.rotate) { S.az += dt * 0.32; busy = true; }
  if (S.anim) {
    const t = (now - S.anim.t0) / 1000;
    let done = true;
    S.items.forEach((it, i) => {
      const d = it.kind === 'board' ? 0.1 : 0.7 + i * 0.12;
      const len = it.kind === 'board' ? 1.1 : 0.8;
      const k = Math.max(0, Math.min(1, (t - d) / len));
      if (k < 1) done = false;
      const s = it.start, kk = easeOutBack(k), ky = 1 - Math.pow(1 - k, 3);
      it.obj.visible = k > 0;
      it.obj.position.set(s.x + (it.home.x - s.x) * kk, s.y + (it.home.y - s.y) * ky, s.z + (it.home.z - s.z) * kk);
      it.obj.rotation.set(s.rx * (1 - ky), it.rot + s.ry * (1 - kk), s.rz * (1 - ky));
    });
    const kc = Math.min(1, t / 1.9), ec = ease(kc);
    zoomK = 0.82 + 0.18 * ec;
    if (!S.tw && !S.rotate) { S.el = S.anim.e0 + (VIEWS[S.view].el - S.anim.e0) * ec; S.az = S.anim.a0 + (S.anim.a1 - S.anim.a0) * ec; }
    if (done && kc >= 1) { S.anim = null; placeAll(); hero.classList.remove('is-assembling'); asmBtn.removeAttribute('aria-busy'); live.textContent = BENCH[boardId].title + ' assembled on the workbench.'; }
    else busy = true;
  }
  applyCamera(zoomK);
  if (S.anim) S.viewer.renderer.shadowMap.needsUpdate = true;
  S.viewer.render();
  placeTags();
  if (busy) S.raf = requestAnimationFrame(frame); else S.last = 0;
}
function kick() { if (!S.raf && S.viewer) S.raf = requestAnimationFrame(frame); }

function assemble() {
  if (!S.viewer) return;
  hero.classList.add('is-assembling');
  if (reduceMotion) { S.anim = null; placeAll(); S.items.forEach((it) => { it.obj.visible = true; }); hero.classList.remove('is-assembling'); live.textContent = BENCH[boardId].title + ' assembled on the workbench.'; kick(); return; }
  asmBtn.setAttribute('aria-busy', 'true');
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  S.items.forEach((it) => {
    const board = it.kind === 'board';
    it.start = { x: it.home.x * (board ? 1 : 1.5), y: it.home.y + (board ? 10 : 7 + rnd() * 3), z: it.home.z * (board ? 1 : 1.5), rx: rnd() * 0.7, ry: rnd() * 1.4, rz: rnd() * 0.7 };
    it.obj.visible = false;
  });
  S.tw = null;
  S.anim = { t0: performance.now(), e0: Math.min(80 * D, VIEWS[S.view].el + 28 * D), a0: S.az - 36 * D, a1: S.az };
  kick();
}
function goView(name) {
  S.view = name;
  viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
  const v = VIEWS[name];
  const a1 = name === 'home' ? v.az : Math.round((S.az - v.az) / (2 * Math.PI)) * 2 * Math.PI + v.az;
  if (reduceMotion) { S.az = a1; S.el = v.el; S.tw = null; kick(); return; }
  S.tw = { t0: performance.now(), ms: 900, a0: S.az, a1, e0: S.el, e1: v.el };
  kick();
}
function setRotate(on) { S.rotate = on; rotBtn.setAttribute('aria-pressed', String(on)); if (on) S.tw = null; kick(); }
function setLabels(on) { S.showLabels = on; labBtn.setAttribute('aria-pressed', String(on)); hero.classList.toggle('show-tags', on); kick(); }

async function loadBench(id, animate = true) {
  const { items, labels } = await benchItems(id);
  const content = S.viewer.content;
  content.clear();
  for (const it of items) { content.add(it.obj); it.obj.visible = true; }
  S.items = items; S.labels = labels;
  BOARD_PTS = boardPoints();
  placeAll();
  content.updateMatrixWorld(true);
  CENTER = new THREE.Box3().setFromPoints(BOARD_PTS).getCenter(V(0, 0, 0));
  ZOOM_AT = new Map();
  S.viewer.lights.fitShadow(V(0, MAT_Y, 0), 22);
  S.viewer.renderer.shadowMap.needsUpdate = true;
  buildTags();
  if (animate) assemble(); else kick();
}
async function switchBoard(id) {
  if (id === boardId && S.ready) return;
  boardId = id; setCopy(id);
  try { localStorage.setItem('cs-wb-board', id); } catch {}
  if (!S.viewer) return;
  await loadBench(id, true);
  live.textContent = BENCH[id].title + ' selected. ' + BENCH[id].level + '.';
}

boardBtns.forEach((b) => b.addEventListener('click', () => switchBoard(b.dataset.board)));
viewBtns.forEach((b) => b.addEventListener('click', () => goView(S.view === b.dataset.view ? 'home' : b.dataset.view)));
rotBtn.addEventListener('click', () => setRotate(!S.rotate));
labBtn.addEventListener('click', () => setLabels(!S.showLabels));
asmBtn.addEventListener('click', () => assemble());

try { const saved = localStorage.getItem('cs-wb-board'); if (saved === 'pi5' || saved === 'esp32') boardId = saved; } catch {}
setCopy(boardId);
const tallQ = matchMedia('(max-width: 720px) and (orientation: portrait)');
S.tall = tallQ.matches;

async function boot() {
  if (!webglOK()) { hero.dataset.state = 'poster'; return; }
  hero.dataset.state = 'loading';
  try {
    S.viewer = mount(stage, { object: new THREE.Group(), theme: 'light', clearColor: DESK, clearAlpha: 1, paused: true, controls: false, preserveDrawingBuffer: false, autoframe: false, label: '3D workbench' });
    const c = S.viewer.canvas;
    c.style.touchAction = 'pan-y';
    c.setAttribute('aria-hidden', 'true');
    S.viewer.ground.grid.visible = false;
    // the app's own shadow catcher gives the soft contact shadow; just re-tinted for the light desk
    S.viewer.ground.floor.position.y = MAT_Y + 0.006;
    S.viewer.ground.shadowMat.color.set('#2a3834');
    S.viewer.ground.shadowMat.opacity = 0.26;
    S.viewer.setAmbient(1.0);
    studioLights(S.viewer.scene);
    S.desk = makeDesk(); S.desk.position.y = MAT_Y; S.viewer.scene.add(S.desk);
    S.az = VIEWS.home.az; S.el = VIEWS.home.el;
    await loadBench(boardId, !reduceMotion);
    S.ready = true;
    hero.dataset.state = 'live';
    let w0 = stage.clientWidth, h0 = stage.clientHeight;
    new ResizeObserver(() => {
      if (stage.clientWidth === w0 && stage.clientHeight === h0) return;
      w0 = stage.clientWidth; h0 = stage.clientHeight;
      const t = tallQ.matches;
      if (t !== S.tall) { S.tall = t; loadBench(boardId, false); }
      ZOOM_AT = new Map(); S.viewer.resize(); kick();
    }).observe(stage);
  } catch (err) {
    hero.dataset.state = 'poster';
    console.warn('[workbench] kept the still image:', err);
  }
}
boot();

window.__wbSwitch = (id) => { if (BENCH[id]) switchBoard(id); };
// test hook (read only)
window.__wb = {
  state: () => ({ ready: S.ready, board: boardId, view: S.view, rotate: S.rotate, labels: S.showLabels, assembling: !!S.anim,
    az: +S.az.toFixed(3), el: +S.el.toFixed(3), items: S.items.length, parts: S.items.filter((i) => i.kind === 'part').map((i) => i.type),
    tags: S.tags.length, title: titleEl.textContent, level: levelEl.textContent, href: goEl.getAttribute('href'), boardObj: S.items[0]?.obj.name || '', visible: S.items.filter((i) => i.obj.visible).length,
    zoom: S.viewer ? +S.viewer.camera.zoom.toFixed(2) : 0 }),
};
