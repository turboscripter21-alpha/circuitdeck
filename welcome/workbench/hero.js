// Circuit Sim landing, workbench: one live 3D scene with the app's own ESP32 or
// Raspberry Pi 5 on a cutting mat, real Circuit Sim library parts around it,
// camera presets, callout labels and an assembly animation. The board and part
// builders are imported as they are; this file only places them and moves the camera.
import * as THREE from 'three';
import { mount } from '/src/three/scene-manager.js';
import { viewDir, PRESET } from '/src/three/scene-setup.js';
import { makePart } from '/src/core/parts.js';
import { buildBoard, builtOf, webglOK, reduceMotion } from '../lib/board.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const D = Math.PI / 180;

// ------------------------------------------------------------------ the two benches
// parts: [library id, x, z, turn (deg), options, callout]
const BENCH = {
  esp32: {
    title: 'ESP32', level: 'Beginner', href: '/', boardName: 'ESP32 DevKit V1',
    sub: 'From your first blink to Wi-Fi in 20 Arduino lessons.',
    alt: 'ESP32 DevKit V1 on a cutting mat with an ultrasonic sensor, OLED, servo, LEDs, resistors, a button, a potentiometer, a buzzer and a DHT22',
    parts: [
      ['hcsr04', 0.2, -5.6, 0, {}, 'HC-SR04 ultrasonic'],
      ['oled', -6.6, -3.4, 14, {}, 'OLED 0.96"'],
      ['servo', 7.0, -3.4, -18, {}, 'SG90 servo'],
      ['dht22', -8.4, 2.6, -8, {}, 'DHT22 sensor'],
      ['led', -4.6, 4.4, 0, { color: 'red' }, 'Red LED'],
      ['led', -2.2, 5.2, 0, { color: 'green' }, null],
      ['resistor', 0.4, 4.6, 20, {}, '220 \u03A9 resistor'],
      ['resistor', 0.9, 5.6, 20, {}, null],
      ['button', 3.0, 4.6, 0, {}, 'Push button'],
      ['pot', 5.2, 4.2, 0, {}, 'Potentiometer'],
      ['buzzer', 8.0, 2.2, 0, {}, 'Buzzer'],
    ],
    labels: (b) => [
      ['ESP32-WROOM module', V(-1.6, 0.7, 0)],
      ['Micro-USB', V(2.62, 0.45, 0)],
      ['GPIO 2, onboard LED', b.pinPoint ? b.pinPoint('GPIO2') : null],
    ],
  },
  pi5: {
    title: 'Raspberry Pi 5', level: 'Intermediate', href: '/pi5/', boardName: 'Raspberry Pi 5',
    sub: 'Python projects on a real quad-core Linux board.',
    alt: 'Raspberry Pi 5 on a cutting mat with Camera Module 3, a 16x2 LCD, a PIR sensor, a NeoPixel ring, a relay, a BME280, an RGB LED, a button and a buzzer',
    parts: [
      ['lcd1602', -12.6, -1.4, 16, {}, 'LCD 16\u00D72'],
      ['cam3', -2.4, -7.0, 0, {}, 'Camera Module 3'],
      ['pir', 4.4, -7.2, -6, {}, 'PIR motion sensor'],
      ['ring', 11.6, -3.6, 0, {}, 'NeoPixel ring'],
      ['relay', 12.6, 3.8, -90, {}, 'Relay module'],
      ['bme280', 7.8, 6.2, 0, {}, 'BME280'],
      ['rgbled', -7.6, 6.2, 0, {}, 'RGB LED'],
      ['button', -3.6, 6.6, 0, {}, 'Push button'],
      ['buzzer', 0.4, 7.0, 0, {}, 'Buzzer'],
      ['mpu6050', 4.2, 6.8, 0, {}, 'MPU-6050'],
    ],
    labels: (b) => [
      ['40-pin GPIO header', b.physPoint ? b.physPoint(21) : null],
      ['Pin 1, 3V3', b.physPoint ? b.physPoint(1) : null],
      ['BCM2712 chip', V(-1.2, 0.5, 0.3)],
      ['USB 3 and Ethernet', V(4.3, 1.0, 0)],
    ],
  },
};

// on a tall phone the parts move into rows above and below the board
const TALL = {
  esp32: [[0, -5.4], [-4.6, -8.6], [4.6, -8.8], [-5.0, 4.4], [-2.6, 5.6], [-1.6, 6.8], [0.6, 5.4], [1.0, 6.6], [3.0, 5.0], [4.8, 6.4], [5.4, 3.6]],
  pi5: [[-4.6, -11.0], [-2.4, -5.8], [4.2, -6.4], [4.0, -11.2], [3.6, 9.2], [-4.4, 6.4], [-6.0, 9.2], [-2.0, 9.4], [0.4, 6.4], [3.8, 5.8]],
};
const TALL_TURN = { esp32: [0, 0, 0, -8, 0, 0, 20, 20, 0, 0, 0], pi5: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };

// ------------------------------------------------------------------ DOM
const root = document.documentElement;
const hero = document.querySelector('.wb');
const stage = hero.querySelector('[data-stage]');
const card = hero.querySelector('.wb__card');
const bar = hero.querySelector('.wb__bar');
const top = document.querySelector('.top');
const tagLayer = hero.querySelector('[data-tags]');
const titleEl = hero.querySelector('[data-title]');
const subEl = hero.querySelector('[data-sub]');
const levelEl = hero.querySelector('[data-level]');
const goEl = hero.querySelector('[data-go]');
const boardBtns = [...hero.querySelectorAll('[data-board]')];
const viewBtns = [...hero.querySelectorAll('[data-view]')];
const rotBtn = hero.querySelector('[data-rotate]');
const labBtn = hero.querySelector('[data-labels]');
const asmBtn = hero.querySelector('[data-assemble]');
const posters = [...hero.querySelectorAll('[data-poster]')];
const live = hero.querySelector('[data-live]');

let boardId = 'esp32';
const S = {
  viewer: null, ready: false, mat: null, items: [], labels: [], tags: [],
  az: 0, el: 0, tw: null, rotate: false, showLabels: false, view: 'home', anim: null, raf: 0, last: 0, tall: false,
};
// home view: the app's own preset angle, turned a little so the bench reads left to right
const VIEWS = {
  home: { az: -16 * D, el: PRESET.view.elevation },
  top: { az: 0, el: 89.4 * D },
  bottom: { az: 0, el: -62 * D },
  front: { az: 0, el: 9 * D },
};

function setCopy(id) {
  const b = BENCH[id];
  titleEl.textContent = b.title;
  subEl.textContent = b.sub;
  levelEl.textContent = b.level;
  levelEl.dataset.level = b.level.toLowerCase();
  goEl.href = b.href;
  goEl.setAttribute('aria-label', 'Start journey on the ' + b.title);
  boardBtns.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.board === id)));
  hero.dataset.board = id;
  posters.forEach((p) => { p.hidden = p.dataset.poster !== id; });
  stage.setAttribute('aria-label', b.alt + '. Use the buttons below to change the view.');
  document.dispatchEvent(new CustomEvent('wb:board', { detail: id }));
}

// ------------------------------------------------------------------ the cutting mat
function matTexture() {
  const W = 2048, H = 1366, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#1d5644'; g.fillRect(0, 0, W, H);
  const cm = W / 48;
  for (let i = 0, x = 0; x <= W; i++, x = i * cm) {
    g.strokeStyle = i % 5 ? 'rgba(214,236,224,.16)' : 'rgba(226,244,234,.42)';
    g.lineWidth = i % 5 ? 2 : 3.5;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
  }
  for (let i = 0, y = 0; y <= H; i++, y = i * cm) {
    g.strokeStyle = i % 5 ? 'rgba(214,236,224,.16)' : 'rgba(226,244,234,.42)';
    g.lineWidth = i % 5 ? 2 : 3.5;
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
  }
  g.strokeStyle = 'rgba(226,244,234,.22)'; g.lineWidth = 2.5;
  for (const k of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 - k * H / 2, 0); g.lineTo(W / 2 + k * H / 2, H); g.stroke(); }
  g.beginPath(); g.arc(W / 2, H / 2, cm * 9, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(232,246,238,.62)';
  g.font = '600 ' + Math.round(cm * 0.42) + 'px ui-monospace, Menlo, monospace';
  for (let i = 1; i < 48; i++) if (i % 5 === 0) { g.fillText(String(i), i * cm + 6, cm * 0.62); g.fillText(String(i), i * cm + 6, H - cm * 0.3); }
  for (let i = 1; i < 32; i++) if (i % 5 === 0) g.fillText(String(i), 8, i * cm - 6);
  g.font = '700 ' + Math.round(cm * 0.5) + 'px ui-monospace, Menlo, monospace';
  g.fillText('CIRCUIT SIM  \u00B7  SELF-HEALING MAT  \u00B7  A3', W - cm * 15.6, H - cm * 1.2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function makeMat() {
  const geo = new THREE.PlaneGeometry(48, 32);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 0.94, metalness: 0 }));
  m.receiveShadow = true; m.name = 'workbench-mat';
  // a thin edge so the mat reads as a sheet on the desk
  const edge = new THREE.Mesh(new THREE.BoxGeometry(48, 0.25, 32), new THREE.MeshStandardMaterial({ color: '#123a2d', roughness: 0.9 }));
  edge.position.y = -0.13; edge.receiveShadow = true;
  const g = new THREE.Group(); g.add(m, edge); g.userData.outline = false;
  m.userData.outline = false; edge.userData.outline = false;
  m.layers.set(1); edge.layers.set(1);
  return g;
}

// ------------------------------------------------------------------ building a bench
const MAT_Y = -0.55;
const partCache = {}, boardCache = {};
// every model goes into a page-owned holder; the model itself is never moved or changed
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
    const t = S.tall ? TALL[id][i] : [x, z];
    const turn = S.tall ? TALL_TURN[id][i] : deg;
    items.push({ obj: partCache[id][i], home: V(t[0], MAT_Y, t[1]), rot: turn * D, kind: 'part', name: label, type });
  });
  const labels = b.labels(bc.built).filter((l) => l[1]).map(([t, p], i) => ({ text: t, local: p.clone(), obj: bc.board, lift: i % 2 }));
  const MINOR = ['led', 'resistor', 'button', 'pot', 'buzzer', 'rgbled', 'mpu6050', 'bme280'];
  for (const it of items) if (it.kind === 'part' && it.name) labels.push({ text: it.name, local: V(0, 0.9, 0), obj: it.obj, part: true, minor: MINOR.includes(it.type) });
  return { items, labels };
}

function placeAll() {
  for (const it of S.items) {
    it.obj.position.copy(it.home);
    it.obj.rotation.set(0, it.rot, 0);
  }
}

// ------------------------------------------------------------------ camera
const tmp = new THREE.Vector3();
function contentPoints() {
  const pts = [];
  for (const it of S.items) {
    const b = new THREE.Box3();
    // bounds at the resting pose, so framing does not chase the animation
    const p0 = it.obj.position.clone(), r0 = it.obj.rotation.clone();
    it.obj.position.copy(it.home); it.obj.rotation.set(0, it.rot, 0); it.obj.updateMatrixWorld(true);
    b.setFromObject(it.obj);
    it.obj.position.copy(p0); it.obj.rotation.copy(r0); it.obj.updateMatrixWorld(true);
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(V(x, y, z));
  }
  return pts;
}
let PTS = [], CENTER = V(0, 0, 0);
function freeRect() {
  const r = stage.getBoundingClientRect();
  const W = r.width, H = r.height;
  const tb = top.getBoundingClientRect().height;
  const cr = card.getBoundingClientRect(), br = bar.getBoundingClientRect();
  if (S.tall) {
    const y0 = cr.bottom - r.top + 8, y1 = br.top - r.top - 8;
    return { x: 0, y: y0, w: W, h: Math.max(120, y1 - y0), W, H };
  }
  const x0 = cr.right - r.left + 8, y0 = tb + 8, y1 = br.top - r.top - 8;
  return { x: x0, y: y0, w: Math.max(200, W - x0 - 16), h: Math.max(160, y1 - y0), W, H };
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
  for (const p of PTS) { tmp.copy(p).sub(CENTER); const a = tmp.dot(right), b = tmp.dot(up); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  return { x0, x1, y0, y1 };
}
let ZOOM_AT = new Map();
function zoomFor(el, fr) {
  // the zoom that fits the bench at every turn of this elevation, so auto-rotate never pumps
  const key = Math.round(el * 1000) + ':' + Math.round(fr.w) + 'x' + Math.round(fr.h);
  if (ZOOM_AT.has(key)) return ZOOM_AT.get(key);
  let z = Infinity;
  for (let i = 0; i < 12; i++) {
    const e = extents(VIEWS.home.az + i * Math.PI / 6, el);
    z = Math.min(z, fr.w / (e.x1 - e.x0), fr.h / (e.y1 - e.y0));
  }
  const e = extents(S.az, el);
  const own = Math.min(fr.w / (e.x1 - e.x0), fr.h / (e.y1 - e.y0));
  z = Math.min(own, Math.max(z, own * 0.82)) * (S.tall ? 0.96 : 0.92);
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
}

// ------------------------------------------------------------------ labels
function buildTags() {
  tagLayer.replaceChildren();
  S.tags = S.labels.map((l) => {
    const el = document.createElement('span');
    el.className = 'tag' + (l.part ? ' tag--part' : ' tag--board') + (l.lift ? ' tag--hi' : '') + (l.minor ? ' tag--minor' : '');
    el.innerHTML = '<span class="tag__t"></span>';
    el.firstChild.textContent = l.text;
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
    el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
  });
}

// ------------------------------------------------------------------ animation loop
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t) => { const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
function frame(now) {
  S.raf = 0;
  const dt = Math.min(0.2, (now - (S.last || now)) / 1000); S.last = now;
  let busy = false, zoomK = 1;
  if (S.tw) {
    const k = Math.min(1, (now - S.tw.t0) / S.tw.ms), e = ease(k);
    S.az = S.tw.a0 + (S.tw.a1 - S.tw.a0) * e;
    S.el = S.tw.e0 + (S.tw.e1 - S.tw.e0) * e;
    if (k >= 1) S.tw = null; else busy = true;
  }
  if (S.rotate) { S.az += dt * 0.32; busy = true; }
  if (S.anim) {
    const t = (now - S.anim.t0) / 1000;
    let done = true;
    S.items.forEach((it, i) => {
      const d = it.kind === 'board' ? 0.15 : 0.55 + i * 0.075;
      const len = it.kind === 'board' ? 1.05 : 0.8;
      const k = Math.max(0, Math.min(1, (t - d) / len));
      if (k < 1) done = false;
      const s = it.start;
      const kk = easeOutBack(k), ky = 1 - Math.pow(1 - k, 3);
      it.obj.visible = k > 0;
      it.obj.position.set(s.x + (it.home.x - s.x) * kk, s.y + (it.home.y - s.y) * ky, s.z + (it.home.z - s.z) * kk);
      it.obj.rotation.set(s.rx * (1 - ky), it.rot + s.ry * (1 - kk), s.rz * (1 - ky));
    });
    // camera: in from above and a little wide, then onto the bench
    const kc = Math.min(1, t / 1.9), ec = ease(kc);
    zoomK = 0.78 + 0.22 * ec;
    if (!S.tw && !S.rotate) { S.el = S.anim.e0 + (VIEWS[S.view].el - S.anim.e0) * ec; S.az = S.anim.a0 + (S.anim.a1 - S.anim.a0) * ec; }
    if (done && kc >= 1) { S.anim = null; placeAll(); hero.classList.remove('is-assembling'); asmBtn.removeAttribute('aria-busy'); live.textContent = BENCH[boardId].title + ' assembled on the workbench.'; }
    else busy = true;
  }
  applyCamera(zoomK);
  if (S.anim) S.viewer.renderer.shadowMap.needsUpdate = true;
  S.viewer.render();
  placeTags();
  if (busy) S.raf = requestAnimationFrame(frame);
  else S.last = 0;
}
function kick() { if (!S.raf && S.viewer) S.raf = requestAnimationFrame(frame); }

function assemble() {
  if (!S.viewer) return;
  hero.classList.add('is-assembling');
  if (reduceMotion) { S.anim = null; placeAll(); S.items.forEach((it) => { it.obj.visible = true; }); hero.classList.remove('is-assembling'); live.textContent = BENCH[boardId].title + ' assembled on the workbench.'; kick(); return; }
  asmBtn.setAttribute('aria-busy', 'true');
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  S.items.forEach((it) => {
    const out = it.kind === 'board' ? 0 : 1.6;
    it.start = {
      x: it.home.x * (1 + out * 0.6) + rnd() * 2, y: it.home.y + (it.kind === 'board' ? 9 : 6 + rnd() * 4), z: it.home.z * (1 + out * 0.6) + rnd() * 2,
      rx: rnd() * 0.9, ry: rnd() * 1.6, rz: rnd() * 0.9,
    };
    it.obj.visible = false;
  });
  S.tw = null;
  const end = VIEWS[S.view];
  S.anim = { t0: performance.now(), e0: Math.min(80 * D, end.el + 30 * D), a0: S.az - 40 * D, a1: S.az };
  kick();
}

function goView(name) {
  S.view = name;
  viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
  const v = VIEWS[name];
  // keep the current turn for Rotate, but Top / Bottom / Front square up to the board
  const a1 = name === 'home' ? v.az : Math.round((S.az - v.az) / (2 * Math.PI)) * 2 * Math.PI + v.az;
  if (reduceMotion) { S.az = a1; S.el = v.el; S.tw = null; kick(); return; }
  S.tw = { t0: performance.now(), ms: 900, a0: S.az, a1, e0: S.el, e1: v.el };
  kick();
}

function setRotate(on) {
  S.rotate = on; rotBtn.setAttribute('aria-pressed', String(on));
  if (on && S.tw) S.tw = null;
  kick();
}
function setLabels(on) {
  S.showLabels = on; labBtn.setAttribute('aria-pressed', String(on));
  hero.classList.toggle('show-tags', on);
  kick();
}

async function loadBench(id, animate = true) {
  const { items, labels } = await benchItems(id);
  const content = S.viewer.content;
  content.clear();
  for (const it of items) { content.add(it.obj); it.obj.visible = true; }
  S.items = items; S.labels = labels;
  placeAll();
  content.updateMatrixWorld(true);
  PTS = contentPoints();
  CENTER = new THREE.Box3().setFromPoints(PTS).getCenter(V(0, 0, 0));
  ZOOM_AT = new Map();
  S.viewer.lights.fitShadow(V(CENTER.x, MAT_Y, CENTER.z), 18);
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

// ------------------------------------------------------------------ boot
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
    S.viewer = mount(stage, { object: new THREE.Group(), theme: 'light', paused: true, controls: false, preserveDrawingBuffer: false, autoframe: false, label: '3D workbench' });
    const c = S.viewer.canvas;
    c.style.touchAction = 'pan-y';
    c.setAttribute('aria-hidden', 'true');
    S.viewer.ground.grid.visible = false;
    S.viewer.ground.floor.visible = false;
    S.mat = makeMat(); S.mat.position.y = MAT_Y; S.viewer.scene.add(S.mat);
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
    tags: S.tags.length, title: titleEl.textContent, level: levelEl.textContent, href: goEl.getAttribute('href'), boardObj: S.items[0]?.obj.name || '', visible: S.items.filter((i) => i.obj.visible).length }),
};
