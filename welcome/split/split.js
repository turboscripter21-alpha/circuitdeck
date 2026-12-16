// Circuit Sim split landing: the divider, the paintbrush theme menu, the live 3D stages and
// the signature move (parts cross the divider and arrive on the board as live 3D parts).
import { setTheme, THEMES } from '/welcome/_trio/themes.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const phone = () => innerWidth <= 860;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (p, a, b) => clamp((p - a) / (b - a));
const ease = (t) => 1 - Math.pow(1 - t, 3);

// ------------------------------------------------------------ paintbrush theme menu
const NAMES = { cream: 'Default', green: 'PCB green', black: 'PCB black' };
const BRUSH = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8 9.2 12z"/><path d="M9.2 12c-2.2 0-3.7 1.6-3.7 3.6 0 1.6-1 2.9-2.5 3.4 1 1.4 2.8 2 4.6 2 3 0 5.2-2.3 5.2-5.2z"/></svg>';
(function menu() {
  const host = $('#paint');
  host.innerHTML = '<button type="button" id="paintBtn" aria-label="Change theme" aria-haspopup="menu" aria-expanded="false" aria-controls="paintMenu">' + BRUSH + '</button>' +
    '<div role="menu" id="paintMenu" aria-label="Themes" hidden>' + THEMES.map((k) => '<button type="button" role="menuitemradio" data-theme-item="' + k + '" aria-checked="false"><span class="sw sw--' + k + '" aria-hidden="true"></span>' + NAMES[k] + '</button>').join('') + '</div>';
  const btn = $('#paintBtn'), m = $('#paintMenu'), items = $$('[role=menuitemradio]', m);
  const mark = () => items.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeItem === root.dataset.theme)));
  const show = (on) => { m.hidden = !on; btn.setAttribute('aria-expanded', String(on)); if (on) (m.querySelector('[aria-checked=true]') || items[0]).focus(); };
  btn.addEventListener('click', () => show(m.hidden));
  m.addEventListener('click', (e) => { const b = e.target.closest('[data-theme-item]'); if (!b) return; setTheme(b.dataset.themeItem); mark(); show(false); btn.focus(); });
  m.addEventListener('keydown', (e) => {
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i + items.length - 1) % items.length].focus(); }
  });
  document.addEventListener('click', (e) => { if (!host.contains(e.target)) show(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) { show(false); btn.focus(); } });
  setTheme(root.dataset.theme || 'cream', false); mark();
})();

// ------------------------------------------------------------ hints (the same stepwise help the lessons use)
const HINTS = [
  'Hint 1: pinMode tells the board which way a pin points. To drive an LED, the pin sends power out.',
  'Hint 2: digitalWrite sets an output pin to one of two words: LOW is off, HIGH is on.',
  'The code: pinMode(2, OUTPUT); sets GPIO 2 as an output. digitalWrite(2, HIGH); turns it on. Now type it yourself in the lesson.',
];
$$('[data-hint]').forEach((b) => b.addEventListener('click', () => {
  const on = b.getAttribute('aria-expanded') !== 'true';
  $$('[data-hint]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
  b.setAttribute('aria-expanded', String(on));
  $('#hint').textContent = on ? HINTS[+b.dataset.hint] : '';
}));

// ------------------------------------------------------------ engine
if (reduce) { $('#led').setAttribute('data-sc-span', '1.4'); }
window.ScrollCraft?.mount(document.body);

// ------------------------------------------------------------ scroll state: --split, rounds, the peak
const acts = $$('main > section[data-split]');
const pinned = (el) => el.dataset.scAct === 'pin';
function progress(el) {
  const r = el.getBoundingClientRect(), vh = innerHeight;
  if (pinned(el)) return clamp(-r.top / Math.max(1, r.height - vh));
  return clamp((vh * 0.5 - r.top) / r.height);
}
const rounds = $$('.divider__rounds a');
const ledEl = $('#led'), ledStage = $('.led__stage'), startEl = $('#start');
let burnt = false;
const P = { led: 0, start: 0, hero: 0 };

function splitFor(el, p) {
  const [a, b] = el.dataset.split.split(' ').map(Number);
  if (el === ledEl) return lerp(a, b, ease(ramp(p, 0.42, 0.8)));
  if (el === startEl) return lerp(a, b, ease(ramp(p, 0.02, 0.6)));
  return lerp(a, b, p);
}

function frame() {
  raf = 0;
  const vh = innerHeight, mid = vh * 0.5;
  let split = 50, cur = null;
  for (const el of acts) {
    const r = el.getBoundingClientRect();
    const p = progress(el);
    if (el === ledEl) P.led = p; else if (el === startEl) P.start = p; else if (el.id === 'top') P.hero = p;
    if (r.top <= mid && r.bottom > mid) { split = splitFor(el, p); cur = el.id; }
    else if (r.bottom <= mid) split = splitFor(el, 1);
  }
  if (startEl.getBoundingClientRect().top <= 1) split = splitFor(startEl, P.start);
  root.style.setProperty('--split', split.toFixed(2));
  root.classList.toggle('is-collapsed', split < 6);
  const total = document.documentElement.scrollHeight - vh;
  root.style.setProperty('--prog', (scrollY / Math.max(1, total)).toFixed(3));
  const ids = rounds.map((a) => a.dataset.round);
  const ci = ids.indexOf(cur);
  rounds.forEach((a, i) => { a.classList.toggle('is-past', ci >= 0 ? i < ci : cur !== 'top' && scrollY > vh); if (i === ci) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
  peak(P.led);
  for (const s of Object.values(stages)) s?.scroll?.();
}
let raf = 0;
const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
addEventListener('scroll', kick, { passive: true });
addEventListener('resize', () => { measure(); kick(); });

// ------------------------------------------------------------ the signature: parts cross the divider
const crossLed = $('.cross--led'), crossRes = $('.cross--res');
const ghostLed = $('.ghost--led'), ghostRes = $('.ghost--res');
let geo = null;
function measure() {
  // place the travelling drawings exactly over their outlines on the drawn breadboard
  const s = ledStage.getBoundingClientRect();
  const gl = ghostLed.getBoundingClientRect(), gr = ghostRes.getBoundingClientRect();
  const put = (el, g) => { el.style.left = (g.left - s.left) + 'px'; el.style.top = (g.top - s.top) + 'px'; el.style.width = g.width + 'px'; el.style.height = g.height + 'px'; };
  put(crossLed, gl); put(crossRes, gr);
  geo = { s, gl, gr };
}
function crossT(p) { return reduce ? 1 : ease(ramp(p, 0.1, 0.4)); }
function peak(p) {
  if (!geo) measure();
  const t = crossT(p);
  const vw = innerWidth;
  if (!reduce) {
    if (phone()) {
      // phone: the line between desk and browser is horizontal, so the parts fall through it
      const line = geo.s.height * 0.46;
      const dl = (line - (geo.gl.top - geo.s.top)) + 10, dr = (line - (geo.gr.top - geo.s.top)) + 10;
      crossLed.style.transform = 'translate3d(0,' + (dl * t * 1.2).toFixed(1) + 'px,0)';
      crossRes.style.transform = 'translate3d(0,' + (dr * t * 1.2).toFixed(1) + 'px,0)';
    } else {
      const div = (parseFloat(root.style.getPropertyValue('--split')) || 47) / 100 * vw;
      const dl = div - (geo.gl.left - geo.s.left) + 8, dr = div - (geo.gr.left - geo.s.left) + 8;
      crossLed.style.transform = 'translate3d(' + (dl * t).toFixed(1) + 'px,' + (-30 * Math.sin(t * Math.PI)).toFixed(1) + 'px,0) rotate(' + (t * 14).toFixed(1) + 'deg)';
      crossRes.style.transform = 'translate3d(' + (dr * t).toFixed(1) + 'px,' + (-18 * Math.sin(t * Math.PI)).toFixed(1) + 'px,0)';
    }
  }
  ledStage.classList.toggle('is-left', t > 0.02);
  ledStage.classList.toggle('is-plug', reduce || p > 0.4);
  const flash = !reduce && p > 0.5 && p < 0.56;
  ledStage.classList.toggle('is-flash', flash);
  const dead = reduce || p >= 0.56;
  ledStage.classList.toggle('is-dead', dead);
  if (dead && !burnt && p > 0) { burnt = true; root.classList.add('has-burnt'); }
  stages.led?.cross?.(t, p);
}

// ------------------------------------------------------------ live 3D (app's own builders; 2D stills without WebGL)
const stages = {};
let three = null;
async function make(key, el) {
  const { stage3d, hasWebGL, lift, hold } = await import('/welcome/_trio/three-stage.js');
  if (!hasWebGL()) return null;
  const S = await stage3d(el, { fill: key === 'close' ? 0.8 : 0.84, label: { hero: 'Live 3D ESP32', led: 'Live 3D ESP32 with an LED and a resistor', pi: 'Live 3D Raspberry Pi 5', close: 'Live 3D ESP32 and Raspberry Pi 5' }[key] });
  const { THREE, buildBoard, makePart } = S.M;
  three = THREE;
  const D = Math.PI / 180;
  const obj = {};
  if (key === 'hero' || key === 'led') {
    const b = lift(THREE, hold(THREE, await buildBoard('esp32'))); S.root.add(b); obj.board = b;
    if (key === 'led') {
      const bb = new THREE.Box3().setFromObject(b);
      const led = makePart('led', { color: 'red' }), res = makePart('resistor', {});
      // parts drawn larger than life (x2) so the LED and resistor read clearly on a tablet; bottoms re-seated after scaling
      const big = (o) => { o.scale.setScalar(2); return o; };
      const lg = lift(THREE, big(hold(THREE, led.group))), rg = lift(THREE, big(hold(THREE, res.group)));
      // the app's own breadboard (src/core/boards.js), beside the ESP32 on its +x side as in the sandbox;
      // 400 tie points
      const { buildBreadboard } = await import('/src/core/boards.js');
      const bbd = buildBreadboard(8.25, 5.5); const bbg = bbd.group;
      bbg.position.set(bb.max.x + 0.5 + 8.25 / 2, 0, (bb.min.z + bb.max.z) / 2);
      S.root.add(bbg); obj.bb = bbg;
      // sandbox rule: a part on the breadboard sits at bb.top, so its leg tips rest in the holes
      const top = bbd.top;
      obj.ledRest = new THREE.Vector3(bbg.position.x - 1.6, lg.position.y + top, bbg.position.z - 1.2);
      obj.resRest = new THREE.Vector3(bbg.position.x + 1.3, rg.position.y + top, bbg.position.z + 1.1);
      rg.rotation.y = Math.PI / 2;
      S.root.add(lg, rg); obj.lg = lg; obj.rg = rg; obj.led = led;
    }
  } else if (key === 'pi') {
    const b = lift(THREE, hold(THREE, await buildBoard('pi5'))); S.root.add(b); obj.board = b;
  } else {
    const a = lift(THREE, hold(THREE, await buildBoard('esp32'))), c = lift(THREE, hold(THREE, await buildBoard('pi5')));
    const ba = new THREE.Box3().setFromObject(a), bc = new THREE.Box3().setFromObject(c);
    a.position.x = -(ba.max.x - ba.min.x) / 2 - 0.9 - (ba.min.x + ba.max.x) / 2 - 1.2; a.position.z = 1.4;
    c.position.x = (bc.max.x - bc.min.x) / 2 - (bc.min.x + bc.max.x) / 2 - 0.2; c.position.z = -0.8;
    S.root.add(a, c);
  }
  S.home([S.root]);
  S.viewer.renderer.shadowMap.needsUpdate = true;
  // pointer lean on fine pointers (not with reduced motion); scroll turns the board a little
  let lean = 0, leanT = 0, elv = 0, elvT = 0;
  if (fine && !reduce && key !== 'led') addEventListener('pointermove', (e) => { leanT = (e.clientX / innerWidth - 0.5) * 14 * D; elvT = (e.clientY / innerHeight - 0.5) * -5 * D; S.request(); }, { passive: true });
  const base = { hero: -8, led: 0, pi: 10, close: -6 }[key] * D;
  S.onTick(() => {
    lean += (leanT - lean) * 0.12; elv += (elvT - elv) * 0.12;
    let turn = 0;
    if (!reduce) { if (key === 'hero') turn = P.hero * 24 * D; if (key === 'close') turn = (P.start - 0.5) * 16 * D; }
    S.az = base + lean + turn; S.el = elv;
    return Math.abs(leanT - lean) > 0.0005 || Math.abs(elvT - elv) > 0.0005;
  });
  S.scroll = () => S.request();
  if (key === 'led') {
    // the 3D halves of the crossing: each part comes out of the divider and settles on the breadboard
    const tmp = new THREE.Vector3();
    const entry = (rest) => {
      // world offset that puts the part at the divider's screen position (x on desktop, top edge on phones)
      S.aim();
      const [x0, y0] = S.project(rest);
      tmp.copy(rest).x += 1; const [x1] = S.project(tmp);
      tmp.copy(rest).z -= 1; const [, y1] = S.project(tmp);
      const r = el.getBoundingClientRect();
      if (phone()) { const pxU = Math.max(1, y0 - y1); return new THREE.Vector3(0, 0, -(y0 + 30) / pxU); }
      const divX = (parseFloat(root.style.getPropertyValue('--split')) || 47) / 100 * innerWidth - r.left;
      const pxU = Math.max(1, x1 - x0); return new THREE.Vector3((divX - x0 - 20) / pxU, 0, 0);
    };
    let lit = null;
    S.cross = (t, p) => {
      for (const [g, rest, delay] of [[obj.lg, obj.ledRest, 0], [obj.rg, obj.resRest, 0.12]]) {
        const tt = reduce ? 1 : clamp((t - 0.35 - delay) / (0.65 - delay));
        const off = entry(rest);
        g.position.copy(rest).addScaledVector(off, 1 - ease(tt));
        g.position.y = rest.y + (1 - ease(tt)) * 1.2;
        g.visible = tt > 0;
      }
      const on = reduce || p >= 0.76;
      if (on !== lit) { lit = on; obj.led.set({ on }); }
      S.viewer.renderer.shadowMap.needsUpdate = true;
      S.request();
    };
    S.cross(crossT(P.led), P.led);
  }
  el.classList.add('is-live');
  S.request();
  return S;
}
const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return;
  io.unobserve(e.target);
  const k = e.target.dataset.stage;
  make(k, e.target).then((s) => { stages[k] = s; kick(); }).catch((err) => { console.warn('3D stage ' + k + ' stayed 2D:', err?.message || err); });
}), { rootMargin: '60% 0px' });
$$('[data-stage]').forEach((el) => io.observe(el));

measure(); kick();
