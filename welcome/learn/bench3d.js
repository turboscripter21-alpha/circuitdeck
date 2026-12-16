// Circuit Sim Learn: the 3D bench. Adapted from the app's sandbox (src/sandbox/main.js):
// same stage (src/core/stage.js), same ESP32 builder, breadboard and parts (src/core/parts.js),
// same circuit JSON ({ board, parts:[{id,type,opts,x,z}], wires:[[refA, refB]] }) and pin refs
// ("GPIO2", "GND@…", "led1.A"). Learners place parts and tap pin dots to wire; the page reads
// this state (as lesson terminals) for the checker, the step highlights and the hints.
import * as THREE from 'three';
import { createStage } from '/src/core/stage.js';
import { buildBreadboard } from '/src/core/boards.js';
import { preloadDetailedBoards, buildEsp32ForApp } from '/src/three/detailed-boards.js';
import { makePart, PARTS } from '/src/core/parts.js';
import { pinsOf, boardPin, isBoardRef, splitRef, refLabel } from '/src/sandbox/circuit.js';

const BB = { x: 3.2, z: 0.6, w: 7.5, d: 5.5 };
const BOARD_POS = new THREE.Vector3(-4.2, 0, 0.6);
const ROLE_DOT = { gnd: 0x2f3547, v3: 0xf08a24 };
const PICK_PX = 24; // a tap within 24 px of a dot picks it (48 px target on a phone)
const PAL = { cream: { grid: '#e0d0b9', shadow: '#7a5532', target: 0xef5f12 }, green: { grid: '#2e6b53', shadow: '#000000', target: 0xe9c46a }, black: { grid: '#2a332e', shadow: '#000000', target: 0xe2b659 } };

export async function createBench({ canvas, overlay, onChange }) {
  try { await preloadDetailedBoards(); } catch (e) { console.warn('detailed boards preload failed', e); }
  const tip = Object.assign(document.createElement('div'), { className: 'tip', ariaHidden: 'true' });
  tip.innerHTML = '<b></b><span></span>';
  const tags = Object.assign(document.createElement('div'), { className: 'tags' });
  const leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  overlay.append(tip, tags, leaders);
  const stage = createStage({ canvas, tagsEl: tags, leadersEl: leaders, tipEl: tip, viewbar: overlay.querySelector('.viewbar') });
  // DPR cap 1.5, also when the stage's own quality governor resets the ratio
  const setPR = stage.renderer.setPixelRatio.bind(stage.renderer);
  stage.renderer.setPixelRatio = (r) => setPR(Math.min(r || 1, 1.5));
  stage.renderer.setPixelRatio(devicePixelRatio || 1);
  stage.resize();
  // pause when off-screen or the tab is hidden (newer stages pause by themselves and have no start())
  if (stage.start) {
    let onScreen = true;
    const sync = () => (onScreen && !document.hidden ? stage.start() : stage.stop());
    new IntersectionObserver((es) => { onScreen = es[0].isIntersecting; sync(); }).observe(canvas);
    document.addEventListener('visibilitychange', sync);
  }

  const arrow = Object.assign(document.createElement('div'), { className: 'arrow3d', hidden: true, textContent: '▼' });
  arrow.setAttribute('aria-hidden', 'true');
  overlay.append(arrow);

  let circ = { v: 1, board: 'esp32', name: 'lesson', parts: [], wires: [] };
  let board = null, insts = {}, dots = {}, pending = null, targets = [], theme = 'cream';
  const worldOf = (obj, v) => { obj.updateMatrixWorld(true); return obj.localToWorld(v.clone()); };

  function setTheme(t) {
    theme = PAL[t] ? t : 'cream';
    stage.scene.traverse((o) => {
      const m = o.material;
      if (m?.uniforms?.color && m.uniforms.inner) m.uniforms.color.value.set(PAL[theme].grid);
      if (m?.isShadowMaterial) { m.color.set(PAL[theme].shadow); m.opacity = theme === 'cream' ? 0.32 : 0.5; }
    });
    paintDots();
  }

  // lesson terminals <-> sandbox refs
  const gnds = () => pinsOf('esp32').filter((p) => p.kind === 'gnd').map((p) => p.id);
  function termOf(ref) {
    if (!isBoardRef(ref)) return ref;
    const p = boardPin('esp32', ref);
    if (!p) return 'esp.' + ref;
    if (p.kind === 'gnd') return 'esp.GND';
    if (p.kind === 'power') return 'esp.' + (p.volts > 4 ? '5V' : '3V3');
    return 'esp.' + String(p.id).replace(/^GPIO/, '');
  }
  function refsOf(term) {
    const [o, p] = term.split('.');
    if (o !== 'esp') return [term];
    if (p === 'GND') return gnds();
    if (/^\d+$/.test(p)) return ['GPIO' + p];
    return pinsOf('esp32').filter((x) => termOf(x.id) === term).map((x) => x.id);
  }

  function dotHex(ref) {
    if (isBoardRef(ref)) { const p = boardPin('esp32', ref); return p?.kind === 'gnd' ? ROLE_DOT.gnd : p?.kind === 'power' ? ROLE_DOT.v3 : p?.kind === 'gpio' ? 0xd9b44a : 0x8a94a3; }
    const [id, pin] = splitRef(ref);
    const d = PARTS[circ.parts.find((x) => x.id === id)?.type]?.pins.find((q) => q.n === pin);
    return d?.role === 'gnd' ? ROLE_DOT.gnd : 0x3d8fe0;
  }
  function endPoint(ref) {
    if (isBoardRef(ref)) { const p = boardPin('esp32', ref); const local = p && (p.phys ? board.physPoint?.(p.phys) : board.pinPoint?.(ref)); return local ? worldOf(board.group, local) : null; }
    const [id, pin] = splitRef(ref); const inst = insts[id];
    return inst?.pins[pin] ? worldOf(inst.group, inst.pins[pin]) : null;
  }
  const dotGeo = new THREE.SphereGeometry(1, 14, 10);
  function addDot(ref, point, r) {
    const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: dotHex(ref), transparent: true, opacity: 0.9, depthTest: false }));
    m.renderOrder = 5; m.scale.setScalar(r); m.position.copy(point).add(new THREE.Vector3(0, 0.06, 0));
    m.userData.pick = { pin: ref };
    m.userData.info = { title: refLabel(circ, ref), hint: 'Tap to start a wire' };
    m.userData.base = { color: dotHex(ref), r };
    stage.content.add(m); dots[ref] = m;
  }
  function paintDots(t = 0) {
    const tset = new Set(targets.flatMap(refsOf));
    for (const [ref, m] of Object.entries(dots)) {
      const sel = ref === pending, tg = tset.has(ref);
      m.material.color.setHex(sel ? 0x00b3ff : tg ? PAL[theme].target : m.userData.base.color);
      m.scale.setScalar(m.userData.base.r * (sel ? 1.9 : tg ? 1.6 + 0.35 * Math.sin(t * 6) : 1));
      m.userData.info.hint = pending ? (sel ? 'Tap again to cancel' : 'Tap to finish the wire') : 'Tap to start a wire';
    }
  }
  function place(part) { // left to right along the breadboard (same idea as the sandbox's place())
    const i = circ.parts.indexOf(part), n = 4;
    part.x = +(BB.x - BB.w / 2 + 1.2 + (i % n) * 1.7).toFixed(2);
    part.z = +(BB.z - 1.2 + Math.floor(i / n) * 2.2).toFixed(2);
  }
  function build(frame = false) {
    const view = stage.getView();
    stage.clearTicks(); stage.clear(); insts = {}; dots = {};
    board = buildEsp32ForApp(); board.group.position.copy(BOARD_POS); stage.content.add(board.group);
    const bb = buildBreadboard(BB.w, BB.d); bb.group.position.set(BB.x, 0, BB.z); stage.content.add(bb.group);
    for (const part of circ.parts) {
      if (part.x == null) place(part);
      const inst = makePart(part.type, part.opts || {});
      inst.group.position.set(part.x, bb.top, part.z);
      inst.group.userData.pick = { part: part.id };
      stage.content.add(inst.group); insts[part.id] = inst;
      if (inst.tick) stage.addTick((t, dt) => inst.tick(t, dt));
    }
    for (const p of pinsOf('esp32')) { const pt = endPoint(p.id); if (pt) addDot(p.id, pt, p.phys ? 0.085 : 0.16); }
    for (const part of circ.parts) for (const d of PARTS[part.type].pins) { const ref = part.id + '.' + d.n; const pt = endPoint(ref); if (pt) addDot(ref, pt, 0.12); }
    buildWires(); board.resetPins?.(); setTheme(theme);
    stage.addTick((t) => { paintDots(t); placeArrow(); });
    if (frame) stage.frame([stage.content], { fill: 1 }); else stage.setView(view);
  }
  const COLORS = [0xf0a53a, 0x3d6fc4, 0x2fa36b, 0x8f45b8, 0xe05a8a, 0x1aa3b8];
  function buildWires() {
    stage.clearWires();
    circ.wires.forEach(([a, b], i) => { const pa = endPoint(a), pb = endPoint(b); if (pa && pb) stage.addWire(pa, pb, [a, b].some((r) => termOf(r) === 'esp.GND') ? 0x2f3547 : COLORS[i % COLORS.length], { width: 0.9, pick: { wire: i } }); });
  }
  function project(v) { const r = canvas.getBoundingClientRect(); const p = v.clone().project(stage.camera); return { x: (p.x + 1) / 2 * r.width, y: (1 - p.y) / 2 * r.height, r }; }
  function placeArrow() {
    const ref = targets.length ? refsOf(targets[0])[0] : null; const m = ref && dots[ref];
    if (!m) { arrow.hidden = true; return; }
    const { x, y } = project(m.position); arrow.hidden = false;
    arrow.style.transform = 'translate(' + (x - 11) + 'px,' + (y - 34) + 'px)';
  }
  const changed = () => onChange?.();

  function tap(ref) { // the same path a tap on a 3D pin dot takes
    if (!dots[ref]) return false;
    if (!pending) { pending = ref; changed(); return true; }
    if (pending === ref) { pending = null; changed(); return true; }
    const a = pending; pending = null;
    if (!circ.wires.some(([x, y]) => (x === a && y === ref) || (x === ref && y === a))) { circ.wires.push([a, ref]); buildWires(); }
    changed(); return true;
  }
  stage.onPick((hit, e) => {
    let ref = hit?.pick?.pin;
    if (!ref && e) { // forgiving touch: nearest dot within PICK_PX
      const r = canvas.getBoundingClientRect(); let best = PICK_PX;
      for (const [k, m] of Object.entries(dots)) { const p = project(m.position); const d = Math.hypot(p.x - (e.clientX - r.left), p.y - (e.clientY - r.top)); if (d < best) { best = d; ref = k; } }
    }
    if (ref) return tap(ref);
    if (pending) { pending = null; changed(); }
  });

  build(true);
  return {
    stage,
    tap, setTheme,
    load(parts = []) { circ = { ...circ, parts: [], wires: [] }; pending = null; targets = []; build(true); },
    addPart(p) { if (circ.parts.some((x) => x.id === p.id)) return; const part = { id: p.id, type: p.type, opts: p.type === 'led' ? { color: p.color } : p.type === 'resistor' ? { ohms: '220' } : {} }; circ.parts.push(part); build(); changed(); },
    placed: () => circ.parts.map((p) => p.id),
    wires: () => circ.wires.map(([a, b]) => [termOf(a), termOf(b)]),
    rawWires: () => circ.wires.slice(),
    removeWire(i) { circ.wires.splice(i, 1); buildWires(); changed(); },
    pending: () => pending,
    label: (ref) => refLabel(circ, ref),
    refFor: (term) => refsOf(term)[0],
    screenPoint(term) { const m = dots[refsOf(term)[0]]; if (!m) return null; const { x, y, r } = project(m.position); return { x: x + r.left, y: y + r.top }; },
    highlight(terms) { targets = terms || []; },
    setLed(id, on) { insts[id]?.set({ on: !!on }); },
    press(id, down) { insts[id]?.set({ pressed: !!down }); },
  };
}

export function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
