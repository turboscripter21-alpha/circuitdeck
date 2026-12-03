import { autoBoards, builtOf } from '../lib/board.js';
import * as THREE from 'three';

let hero = null;
const fig = document.querySelector('.fig--pins');
const mark = fig.querySelector('.mark');
const label = mark.querySelector('em');
const v = new THREE.Vector3();
let pin = 0;

function place() {
  if (!hero || !pin) return;
  const b = builtOf('esp32');
  const p = b?.physPoint?.(pin);
  if (!p) { mark.classList.remove('on'); return; }
  const g = b.group || hero.viewer.content;
  g.updateMatrixWorld(true);
  v.copy(p); g.localToWorld(v); v.project(hero.viewer.camera);
  const st = fig.querySelector('.fig__stage');
  mark.style.transform = `translate(${(v.x * 0.5 + 0.5) * st.clientWidth}px, ${(-v.y * 0.5 + 0.5) * st.clientHeight}px)`;
}
function show(row) {
  pin = +row.dataset.pin;
  document.querySelectorAll('.pins tr.on').forEach((r) => r.classList.remove('on'));
  row.classList.add('on');
  label.textContent = `${pin} · ${row.children[1].textContent}`;
  if (!hero) return;
  place(); mark.classList.add('on');
}
function hide() { pin = 0; mark.classList.remove('on'); document.querySelectorAll('.pins tr.on').forEach((r) => r.classList.remove('on')); }
document.querySelectorAll('.pins tbody tr').forEach((row) => {
  row.addEventListener('pointerenter', () => show(row));
  row.addEventListener('focus', () => show(row));
  row.addEventListener('click', () => show(row));
  row.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  row.addEventListener('blur', hide);
});

autoBoards((f, st) => {
  if (f !== fig) return;
  hero = st;
  // keep the mark on its pin while the board turns
  const render = st.viewer.render.bind(st.viewer);
  st.viewer.render = (...a) => { const r = render(...a); place(); return r; };
}, { fill: 0.78 });
