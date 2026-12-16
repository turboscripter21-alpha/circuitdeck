// B "See Inside". Hero: live 3D ESP32 or Pi 5 (the app's own models) between a
// graticule and projected pin labels; pointer or tilt shifts the camera 7 degrees.
// Exploded trace: the real 3D ESP32 is split into its layers in three.js. Scroll
// progress p (0..1) through the pinned section drives the dolly, the split, a DHT22 to
// chip to OLED trace (projected from 3D) and the "Hello" ending on the 3D OLED.
import { initDock } from '/welcome/_trio/themes.js';
import { LESSONS } from '/welcome/_trio/lessons.js';
import { hasWebGL, stage3d, hold, lift } from '/welcome/_trio/three-stage.js';

initDock();
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const D = Math.PI / 180;
const GL = hasWebGL();
const X = { p: 0, step: 0, temp: '--.-', oled: 'blank', hello: false, e: 0, stills: 0, heroLive: false, heroBoard: 'esp32', xsLive: false };

// split the app's ESP32 into its layers: the DevKit PCB (with its small parts), the two
// header rows, the WROOM module PCB (antenna) and the metal shield over the ESP32 chip
function layersOf(THREE, board) {
  let leaf = board; while (leaf.children.length === 1) leaf = leaf.children[0];
  const kids = leaf.children;
  const zc = (o) => { const bb = new THREE.Box3().setFromObject(o); return (bb.min.z + bb.max.z) / 2; };
  const hgt = (o) => { const bb = new THREE.Box3().setFromObject(o); return bb.max.y - bb.min.y; };
  const mm = []; kids[3].traverse((o) => { if (o.isMesh) mm.push(o); });
  mm.sort((a, b) => hgt(a) - hgt(b));
  const front = zc(kids[1]) > zc(kids[2]) ? kids[1] : kids[2], back = front === kids[1] ? kids[2] : kids[1];
  const s = leaf.getWorldScale(new THREE.Vector3()).y || 1;
  return { s, pcb: kids.filter((k, i) => i > 3 || i === 0), back: [back], front: [front], module: [mm[0]], shield: mm.slice(1) };
}

// ------------------------------------------------------------------ hero: live 3D board
const hero = { fig: $('[data-par]'), stage: $('[data-hero-stage]'), tags: $('[data-tags]'), btns: $$('[data-board]') };
const TAGS = {
  esp32: (THREE, b) => { const L = layersOf(THREE, b); const box = (o) => new THREE.Box3().setFromObject(o);
    const m = box(L.module[0]), sh = box(L.shield[0]), bk = box(L.back[0]); let usb = null;
    const pcbBoxes = L.pcb.map(box).filter((x) => !x.isEmpty()).sort((a, b2) => b2.max.x - a.max.x); usb = pcbBoxes[0];
    return [['ESP32-WROOM-32', new THREE.Vector3((sh.min.x + sh.max.x) / 2, sh.max.y, (sh.min.z + sh.max.z) / 2), 'r'],
      ['Wi-Fi antenna', new THREE.Vector3(m.min.x + 0.25, m.max.y, (m.min.z + m.max.z) / 2), 'l'],
      ['30 header pins', new THREE.Vector3((bk.min.x + bk.max.x) / 2 + 0.8, bk.max.y, (bk.min.z + bk.max.z) / 2), 'r'],
      ['USB', new THREE.Vector3(usb.max.x - 0.2, (usb.min.y + usb.max.y) / 2, (usb.min.z + usb.max.z) / 2), 'r']]; },
  pi5: (THREE, b, built) => { const w = (v) => b.localToWorld(v.clone());
    const out = [['BCM2712 chip', w(new THREE.Vector3(-1.2, 0.5, 0.3)), 'l'], ['USB 3 and Ethernet', w(new THREE.Vector3(4.3, 1.0, 0)), 'l']];
    if (built?.physPoint) { const pp = built.physPoint(21); if (pp) out.unshift(['40-pin GPIO header', w(pp), 'r']); }
    return out; },
};
async function heroLive() {
  const S = await stage3d(hero.stage, { fill: 0.84, label: 'ESP32 DevKit V1 in 3D' });
  const { THREE, M } = S;
  const cfg = {};
  const get = async (id) => {
    if (cfg[id]) return cfg[id];
    const g = lift(THREE, hold(THREE, await M.buildBoard(id)));
    g.updateMatrixWorld(true);
    const board = g.children[0];
    return (cfg[id] = { g, tags: TAGS[id](THREE, board, M.builtOf(id)) });
  };
  let cur = null, tagEls = [];
  const show = async (id) => {
    const c = await get(id);
    if (cur) S.root.remove(cur.g);
    S.root.add(c.g); cur = c; X.heroBoard = id;
    S.home([c.g]);
    S.canvas.setAttribute('aria-label', (id === 'pi5' ? 'Raspberry Pi 5' : 'ESP32 DevKit V1') + ' in 3D');
    hero.tags.innerHTML = c.tags.map(([t]) => '<span class="pt"><b>' + t + '</b></span>').join('');
    tagEls = $$('.pt', hero.tags);
    S.request();
  };
  // pointer / tilt aim, eased
  let tx = 0, ty = 0, nx = 0, ny = 0, drag = null, uAz = 0;
  const place = () => {
    const W = hero.stage.clientWidth;
    cur?.tags.forEach(([, p, side], i) => { const [x, y] = S.project(p); const el = tagEls[i]; if (!el) return; const sd = W < 520 ? (x > W * 0.5 ? 'l' : 'r') : (side || (x > W * 0.55 ? 'r' : 'l')); el.className = 'pt ' + (sd === 'r' ? 'pt--r' : 'pt--l'); el.hidden = W < 520 && i > 1; el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; });
  };
  const tick = () => {
    nx += (tx - nx) * 0.12; ny += (ty - ny) * 0.12;
    S.az = nx * 7 * D + uAz; S.el = -ny * 5 * D;
    $$('.par[data-depth="0.25"]', hero.fig).forEach((l) => { l.style.transform = 'translate3d(' + (-nx * 10).toFixed(1) + 'px,' + (-ny * 8).toFixed(1) + 'px,0)'; });
    place();
    return Math.abs(tx - nx) > 0.002 || Math.abs(ty - ny) > 0.002;
  };
  const tickRender = (now) => { const more = tick(now); return more; };
  S.onResize = () => { if (cur) S.home([cur.g]); };
  if (!reduce) {
    hero.fig.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || drag) return; const r = hero.fig.getBoundingClientRect(); tx = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1); ty = clamp((e.clientY - r.top) / r.height * 2 - 1, -1, 1); S.request(); });
    hero.fig.addEventListener('pointerleave', () => { tx = ty = 0; S.request(); });
    addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; tx = clamp(e.gamma / 25, -1, 1); ty = clamp(((e.beta || 45) - 45) / 25, -1, 1); S.request(); }, { passive: true });
  }
  // drag sideways to turn the board
  S.canvas.style.cursor = 'grab';
  S.canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, a: uAz }; S.canvas.setPointerCapture(e.pointerId); S.canvas.style.cursor = 'grabbing'; });
  S.canvas.addEventListener('pointermove', (e) => { if (!drag) return; uAz = drag.a + (e.clientX - drag.x) / 160; S.request(); });
  const up = () => { drag = null; S.canvas.style.cursor = 'grab'; };
  S.canvas.addEventListener('pointerup', up); S.canvas.addEventListener('pointercancel', up);
  S.onTick(tickRender);
  hero.btns.forEach((b) => b.addEventListener('click', async () => { hero.btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); uAz = 0; await show(b.dataset.board); }));
  await show('esp32');
  hero.fig.classList.add('is-live'); X.heroLive = true;
  $('[data-hero-mode]').textContent = matchMedia('(pointer: coarse)').matches ? 'Live 3D' : 'Live 3D. Drag to turn';
  X.heroS = S;
}

// ------------------------------------------------------------------ exploded trace in 3D
const xs = $('[data-xs]'), stageEl = $('[data-stage]'), host = $('[data-xs3d]');
const steps = $$('[data-steps] li'), temp = $('[data-temp]'), oledTxt = $('[data-oled]');
const path = $('[data-path]', stageEl), head = $('[data-head]', stageEl), svg = $('[data-trace]', stageEl);
const lbs = {}; $$('[data-lb]', stageEl).forEach((el) => { lbs[el.dataset.lb] = el; });
const OFF = { shield: 4.6, module: 2.7, pcb: 0, back: -2.4, front: -2.4 };
async function xsLive() {
  const S = await stage3d(host, { fill: 0.9, label: 'ESP32 DevKit V1 in 3D, split into its layers' });
  const { THREE, M } = S;
  const board = lift(THREE, hold(THREE, await M.buildBoard('esp32')));
  S.root.add(board); board.updateMatrixWorld(true);
  const L = layersOf(THREE, board.children[0]);
  const items = []; for (const k of ['pcb', 'back', 'front', 'module', 'shield']) for (const o of L[k]) items.push({ o, k, y0: o.position.y });
  const dht = M.makePart('dht22'), oled = M.makePart('oled');
  const dG = lift(THREE, hold(THREE, dht.group)), oG = lift(THREE, hold(THREE, oled.group));
  S.root.add(dG, oG);
  const bb = new THREE.Box3().setFromObject(board), bw = bb.max.x - bb.min.x;
  const tall = () => host.clientWidth / host.clientHeight < 1.05;
  const POS = () => tall() ? { d: [-bw * 0.2, 4.6], o: [bw * 0.25, -4.4], slide: bw * 0.7 } : { d: [-bw * 0.3, 4.4], o: [bw * 0.62, -3.0], slide: bw * 0.8 };
  const blank = (ctx, w, h) => { ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, w, h); };
  const hello = (ctx, w, h) => { blank(ctx, w, h); ctx.fillStyle = '#bfefff'; ctx.font = 'bold 60px monospace'; ctx.textBaseline = 'middle'; ctx.fillText('Hello', 34, h / 2 + 4); };
  M.drawScreen(oled, blank);
  let helloOn = false;
  const setE = (e) => { for (const it of items) it.o.position.y = it.y0 + (OFF[it.k] * e) / L.s; board.updateMatrixWorld(true); };
  const setParts = (k) => { const P = POS(); dG.position.x = P.d[0] - (1 - k) * P.slide; dG.position.z = P.d[1]; oG.position.x = P.o[0] + (1 - k) * P.slide; oG.position.z = P.o[1]; dG.visible = oG.visible = k > 0.001; };
  // two framings: the assembled board alone, and the split board with both parts
  let A, B;
  const frames = () => { setParts(1); setE(1); B = S.fit([S.root]); B.zoom *= tall() ? 1.3 : 1.42; setE(0); dG.visible = oG.visible = false; A = S.fit([board], { fill: 0.82 }); A.zoom *= 1.1; };
  S.onResize = () => { frames(); X.render?.(X.p); };
  frames();
  const v3 = (o, dx = 0, dy = 0, dz = 0) => { const b2 = new THREE.Box3().setFromObject(o); return new THREE.Vector3((b2.min.x + b2.max.x) / 2 + dx, (b2.min.y + b2.max.y) / 2 + dy, (b2.min.z + b2.max.z) / 2 + dz); };
  const render = (p) => {
    const dolly = easeOut(seg(p, 0, 0.25));
    const e = p < 0.6 ? ease(seg(p, 0.25, 0.6)) : p < 0.9 ? 1 - 0.25 * ease(seg(p, 0.6, 0.75)) : 0.75 * (1 - ease(seg(p, 0.9, 0.97)));
    const k = easeOut(seg(p, 0.45, 0.6));
    setE(e); setParts(k);
    const w = Math.max(e, k);
    S.center.lerpVectors(A.center, B.center, w);
    S.zoom = lerp(A.zoom, B.zoom, w) * (0.78 + 0.22 * dolly);
    const h = p >= 0.93;
    if (h !== helloOn) { helloOn = h; M.drawScreen(oled, h ? hello : blank); }
    S.render();
    // labels for each layer, to the left of the split board
    const W = host.clientWidth, H = host.clientHeight;
    const la = tall() ? 0 : clamp((e - 0.55) / 0.25) * (1 - k * 0);
    const bx = S.project(new THREE.Vector3(bb.min.x, 0, bb.max.z))[0];
    const lx = Math.max(140, Math.min(bx, S.project(new THREE.Vector3(bb.min.x, 0, bb.min.z))[0]) - 18);
    const anchor = { shield: v3(L.shield[0]), module: v3(L.module[0], -1.3, 0, 0), back: v3(L.back[0], -1.2, 0.3, 0), pcb: v3(L.pcb[0], -1.6, 0, 0) };
    for (const [n, el] of Object.entries(lbs)) { const [x, y] = S.project(anchor[n]); el.style.setProperty('--ln', Math.max(12, x - lx).toFixed(0) + 'px'); el.style.transform = 'translate(' + lx.toFixed(1) + 'px,' + (y - 14).toFixed(1) + 'px) translateX(-100%)'; el.style.opacity = la.toFixed(3); }
    // the trace, projected from 3D points: DHT22 data pin, the chip, the OLED header
    const t = seg(p, 0.6, 0.88);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const P1 = S.project(v3(dG, 0, 0.2, 0)), chip = S.project(v3(L.shield[0], 0, 0.2, 0)), P2 = S.project(v3(oG, 0, 0.1, 0));
    const d = tall() ? 'M' + P1[0] + ' ' + P1[1] + 'V' + chip[1] + 'H' + chip[0] + 'H' + P2[0] + 'V' + P2[1]
      : 'M' + P1[0] + ' ' + P1[1] + 'H' + chip[0] + 'V' + chip[1] + 'H' + (P2[0] - 24) + 'V' + P2[1] + 'H' + P2[0];
    path.setAttribute('d', d);
    path.style.strokeDashoffset = (1 - t).toFixed(4);
    path.style.opacity = t <= 0 || !k ? '0' : p > 0.97 ? '0.6' : '1';
    if (t > 0 && t < 1) { const pt = path.getPointAtLength(path.getTotalLength() * t); head.setAttribute('cx', pt.x); head.setAttribute('cy', pt.y); head.style.opacity = '1'; } else head.style.opacity = '0';
    return { e, t, hello: h };
  };
  X.render = render; X.xsS = S;
  stageEl.classList.add('is-live'); X.xsLive = true;
  return { S, render };
}

function updateUI(o) {
  X.e = o.e; X.hello = o.hello;
  const step = X.p < 0.25 ? 0 : X.p < 0.6 ? 1 : X.p < 0.9 ? 2 : 3;
  if (step !== X.step) { X.step = step; steps.forEach((li, i) => li.classList.toggle('is-on', i === step)); }
  const tv = o.t >= 0.5 ? '24.0' : '--.-'; if (tv !== X.temp) { X.temp = tv; temp.textContent = tv; }
  const ov = o.hello ? 'Hello' : 'blank'; if (ov !== X.oled) { X.oled = ov; oledTxt.textContent = ov; }
}
const progress = () => { const r = xs.getBoundingClientRect(); return clamp(-r.top / Math.max(1, xs.offsetHeight - innerHeight)); };
let xsRaf = 0;
const frame = () => { xsRaf = 0; X.p = progress(); if (X.render) updateUI(X.render(X.p)); else { const fake = { e: 0, t: seg(X.p, 0.6, 0.88), hello: X.p >= 0.93 }; updateUI(fake); } };

async function startXs() {
  try { await xsLive(); } catch (err) { console.warn('[inside] exploded view kept as a still:', err); }
  if (!reduce) {
    addEventListener('scroll', () => { if (!xsRaf) xsRaf = requestAnimationFrame(frame); }, { passive: true });
    addEventListener('resize', () => { if (!xsRaf) xsRaf = requestAnimationFrame(frame); });
    frame();
  } else if (X.render) {
    // reduced motion: three stacked stills rendered from the live 3D scene, no pinning
    const box = $('[data-stills]'); box.hidden = false;
    const caps = [['01 Close up', 0.02], ['02 Four layers', 0.58], ['03 One signal, then Hello', 1]];
    for (const [c, p] of caps) {
      X.p = p; updateUI(X.render(p));
      const url = X.xsS.viewer.canvas.toDataURL('image/png');
      const fig = document.createElement('figure'); fig.className = 'still wrap'; fig.style.margin = '0 auto';
      const st = document.createElement('div'); st.className = 'xs__stage'; st.style.position = 'relative';
      st.innerHTML = '<img alt="' + c.slice(3) + '" src="' + url + '" style="position:absolute;inset:0">' + (p === 1 ? '<svg class="trace" viewBox="' + svg.getAttribute('viewBox') + '" style="position:absolute;inset:0;width:100%;height:100%"><path d="' + path.getAttribute('d') + '" pathLength="1" style="stroke-dashoffset:0;opacity:.8"/></svg>' : '');
      fig.innerHTML = '<figcaption><p>' + c + '</p></figcaption>'; fig.append(st); box.append(fig);
      X.stills++;
    }
    temp.textContent = '24.0'; oledTxt.textContent = 'Hello'; X.temp = '24.0'; X.oled = 'Hello'; X.hello = true;
  }
}

if (GL) {
  // load the 3D right away on every WebGL device; the poster is only a placeholder
  heroLive().catch((err) => { console.warn('[inside] hero kept as a still:', err); $('[data-hero-mode]').textContent = 'Still image'; });
  const go = () => startXs();
  if (reduce) go();
  else new IntersectionObserver((en, io) => { if (en[0].isIntersecting) { io.disconnect(); go(); } }, { rootMargin: '150% 0px' }).observe(xs);
} else {
  $('[data-hero-mode]').textContent = 'Still image';
  hero.btns.forEach((b) => { b.disabled = true; });
  if (!reduce) { addEventListener('scroll', () => { if (!xsRaf) xsRaf = requestAnimationFrame(frame); }, { passive: true }); frame(); }
}

// ------------------------------------------------------------------ lessons with signal bars
{
  const ll = $('[data-ll]'), more = $('[data-more]'), tabs = $$('[data-tab]'), panel = $('#lesson-panel');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const NAMES = ['Beginner', 'Intermediate', 'Advanced'];
  let track = 'esp32', open = false;
  const draw = () => {
    const rows = LESSONS.filter((x) => x[0] === track);
    ll.innerHTML = rows.map(([, n, t, lv, href]) => '<li><a href="' + href + '"><span class="n">' + String(n).padStart(2, '0') + '</span><span class="t">' + esc(t) + '</span><span class="bars" role="img" aria-label="' + NAMES[lv - 1] + '">' + [1, 2, 3].map((k) => '<i' + (k <= lv ? ' class="on"' : '') + '></i>').join('') + '</span></a></li>').join('');
    ll.classList.toggle('is-short', !open);
    more.textContent = open ? 'Show fewer' : 'Show all ' + rows.length;
    more.setAttribute('aria-expanded', String(open));
  };
  const select = (b) => { track = b.dataset.tab; tabs.forEach((x) => { const on = x === b; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; }); panel.setAttribute('aria-labelledby', b.id); draw(); };
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => select(b));
    b.addEventListener('keydown', (e) => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; e.preventDefault(); const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); select(n); });
  });
  more.addEventListener('click', () => { open = !open; draw(); });
  draw();
}

window.__inside = {
  state: () => ({ p: +X.p.toFixed(3), step: X.step, temp: X.temp, oled: X.oled, hello: X.hello, e: +X.e.toFixed(3), stills: X.stills, heroLive: X.heroLive, heroBoard: X.heroBoard, xsLive: X.xsLive }),
  probe: (which) => { const S = which === 'hero' ? X.heroS : X.xsS; return S ? { ...S.probe(), canvas: !!S.canvas.isConnected, cw: S.canvas.clientWidth, ch: S.canvas.clientHeight } : null; },
};
