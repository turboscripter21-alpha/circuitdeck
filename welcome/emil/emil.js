import { liveBoard, webglOK, reduceMotion, finePointer } from '../lib/board.js';

const stage = document.querySelector('.stage');
const tabs = [...document.querySelectorAll('.seg [role=tab]')];
const seg = document.querySelector('.seg');
const facts = [...document.querySelectorAll('.fact')];
const POSTERS = { esp32: '../boards/esp32.webp', s3: '../boards/s3.webp', pi5: '../boards/pi5.webp' };
const ALTS = {
  esp32: 'The detailed ESP32 DevKit V1 board in 3D, as it appears in Circuit Sim',
  s3: 'The detailed ESP32-S3-DevKitC-1 with its camera connector, in 3D',
  pi5: 'The detailed Raspberry Pi 5 board in 3D',
};
let board = null, current = 'esp32', token = 0;

if (webglOK()) {
  liveBoard(stage, { id: 'esp32', fill: 0.74, drag: true, label: ALTS.esp32 })
    .then((st) => { board = st; stage.classList.add('is-live'); })
    .catch((e) => console.warn('[welcome] board kept as a still:', e));
}
stage.addEventListener('pointerdown', () => stage.classList.add('touched'), { once: true });

async function select(id) {
  if (id === current) return;
  current = id;
  const i = tabs.findIndex((t) => t.dataset.board === id);
  seg.style.setProperty('--i', i);
  tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.board === id)));
  facts.forEach((f) => f.classList.toggle('is-on', f.dataset.for === id));
  const poster = stage.querySelector('.poster');
  poster.src = POSTERS[id]; poster.alt = ALTS[id];
  if (!board) return;
  // interruptible: a newer click wins, the veil masks the swap in one beat
  const my = ++token;
  stage.classList.add('is-swapping');
  await new Promise((r) => setTimeout(r, reduceMotion ? 0 : 130));
  if (my !== token) return;
  await board.swap(id);
  board.setTarget(0, 0);
  if (my !== token) return;
  requestAnimationFrame(() => stage.classList.remove('is-swapping'));
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => select(t.dataset.board));
  t.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); select(n.dataset.board);
  });
});

// Hover preview that trails the pointer (desktop only). Springy lerp, one rAF, stops when settled.
const float = document.querySelector('.float');
if (finePointer && float) {
  const img = float.querySelector('img');
  let x = 0, y = 0, tx = 0, ty = 0, raf = 0, shown = false;
  const loop = () => {
    raf = 0;
    const k = reduceMotion ? 1 : 0.2;
    x += (tx - x) * k; y += (ty - y) * k;
    float.style.translate = `${x}px ${y}px`;
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.3) raf = requestAnimationFrame(loop);
  };
  const go = () => { if (!raf) raf = requestAnimationFrame(loop); };
  document.querySelectorAll('.row').forEach((row) => {
    row.addEventListener('pointerenter', (e) => {
      img.src = `../shots/${row.dataset.shot}-640.webp`;
      tx = e.clientX + 24; ty = e.clientY - 90;
      if (!shown) { x = tx; y = ty; float.style.translate = `${x}px ${y}px`; }
      shown = true; float.classList.add('on'); go();
    });
    row.addEventListener('pointermove', (e) => { tx = e.clientX + 24; ty = e.clientY - 90; go(); });
    row.addEventListener('pointerleave', () => { shown = false; float.classList.remove('on'); });
  });
}
