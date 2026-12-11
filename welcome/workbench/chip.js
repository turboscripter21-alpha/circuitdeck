// Circuit Sim landing, workbench v2: "Peel off the cap". A pinned, scroll-scrubbed
// isometric drawing in ink on white: the matte black cap lifts straight up on
// four guide lines that run from each chip corner to the matching corner of the
// cap, the die is uncovered, and one signal path draws itself from an input pin,
// through the blocks, to the output pin. Everything stays inside the figure frame.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';
const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
const DU = 560, DV = 380, BODY = 46, CAP = 30, INSET = 16, HEAD = 480;
const iso = (u, v) => [C30 * (u - v), S30 * (u + v)];
const IN_V = [80, 190, 290], OUT_V = [75, 190, 305];
const PATHS = {
  blink: [[-46, 80], [90, 80], [230, 80], [230, 110], [370, 110], [370, 75], [495, 75], [606, 75]],
  sensor: [[-46, 290], [90, 290], [300, 290], [300, 150], [370, 150], [370, 190], [495, 190], [606, 190]],
  wifi: [[-46, 190], [230, 190], [230, 170], [370, 170], [370, 305], [495, 305], [606, 305]],
};
const CHIPS = {
  esp32: {
    cap: 'ESP32', capSub: 'WROOM-32 \u00B7 CIRCUIT SIM',
    blocks: [['GPIO Input', 30, 30, 120, 140], ['ADC', 30, 210, 120, 140], ['GPIO Matrix', 180, 30, 100, 320], ['Dual-Core LX6', 310, 30, 120, 200], ['SRAM', 310, 260, 120, 90], ['PWM', 455, 30, 80, 90], ['UART', 455, 145, 80, 90], ['Wi-Fi', 455, 260, 80, 90]],
    ins: ['GPIO 0 \u00B7 button', 'GPIO 27 \u00B7 PIR', 'GPIO 34 \u00B7 LDR'],
    outs: ['GPIO 2 \u00B7 LED', 'TX \u00B7 serial', 'Antenna'],
    route: {
      blink: [0, ['GPIO Input', 'GPIO Matrix', 'Dual-Core LX6', 'PWM'], 0, 'Press the button and GPIO 2 lights the LED.'],
      sensor: [2, ['ADC', 'Dual-Core LX6', 'UART'], 1, 'The LDR voltage is read by the ADC and printed over serial.'],
      wifi: [1, ['GPIO Matrix', 'Dual-Core LX6', 'Wi-Fi'], 2, 'The PIR trips, the cores wake Wi-Fi, and an alert goes out.'],
    },
  },
  pi5: {
    cap: 'BCM2712', capSub: 'RASPBERRY PI 5 \u00B7 CIRCUIT SIM',
    blocks: [['Sensor Input', 30, 30, 120, 140], ['I2C', 30, 210, 120, 140], ['RP1 I/O', 180, 30, 100, 320], ['Quad Cortex-A76', 310, 30, 120, 200], ['VideoCore VII', 310, 260, 120, 90], ['GPIO 18', 455, 30, 80, 90], ['Display', 455, 145, 80, 90], ['Wi-Fi', 455, 260, 80, 90]],
    ins: ['GPIO 17 \u00B7 button', 'GPIO 4 \u00B7 PIR', 'GPIO 2/3 \u00B7 BME280'],
    outs: ['GPIO 18 \u00B7 LED', 'HDMI \u00B7 display', 'Antenna'],
    route: {
      blink: [0, ['Sensor Input', 'RP1 I/O', 'Quad Cortex-A76', 'GPIO 18'], 0, 'Press the button and GPIO 18 fades the LED with PWM.'],
      sensor: [2, ['I2C', 'Quad Cortex-A76', 'Display'], 1, 'The BME280 reports over I2C and the reading goes to the screen.'],
      wifi: [1, ['RP1 I/O', 'Quad Cortex-A76', 'Wi-Fi'], 2, 'The PIR trips, Python sees it, and Wi-Fi sends the alert.'],
    },
  },
};

const sec = document.querySelector('[data-chip]');
if (sec) {
  const svg = sec.querySelector('svg.chip__svg');
  const frameEl = sec.querySelector('.chip__frame');
  const caseBtns = [...sec.querySelectorAll('[data-case]')];
  const boardBtns = [...sec.querySelectorAll('[data-chip-board]')];
  const readout = sec.querySelector('[data-path]');
  const note = sec.querySelector('[data-note]');
  const narrowQ = matchMedia('(max-width: 720px)');
  let board = 'esp32', cur = 'blink', P = 0, raf = 0, refs = {}, lEnd = 1000;
  const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.appendChild(e); return e; };
  const pts = (arr, dy = 0) => arr.map(([u, v]) => { const [x, y] = iso(u, v); return x.toFixed(1) + ',' + (y + dy).toFixed(1); }).join(' ');
  const plane = 'matrix(' + C30 + ',' + S30 + ',' + (-C30) + ',' + S30 + ',0,0)';

  function draw() {
    const chipDef = CHIPS[board];
    svg.replaceChildren();
    const side = narrowQ.matches ? 46 : 260;
    const x0 = iso(0, DV)[0] - side, x1 = iso(DU, 0)[0] + side, y0 = -HEAD, y1 = iso(DU, DV)[1] + BODY + 70;
    svg.setAttribute('viewBox', [x0, y0, x1 - x0, y1 - y0].map((n) => n.toFixed(0)).join(' '));
    const g = el('g', {}, svg);
    refs = { cases: {}, glows: {}, outs: [], ins: [], blocks: {} };
    // soft floor shadow and the two visible body sides
    el('polygon', { class: 'c-shadow', points: pts([[-30, -10], [DU + 40, -10], [DU + 40, DV + 40], [-30, DV + 40]], BODY + 6) }, g);
    el('polygon', { class: 'c-side c-side--l', points: pts([[0, DV], [DU, DV]]) + ' ' + pts([[DU, DV], [0, DV]], BODY) }, g);
    el('polygon', { class: 'c-side c-side--r', points: pts([[DU, 0], [DU, DV]]) + ' ' + pts([[DU, DV], [DU, 0]], BODY) }, g);
    // DIP leads on both long edges, outlined in ink
    const LEFT = [35, 80, 135, 190, 240, 290, 340], RIGHT = [30, 75, 130, 190, 250, 305, 350];
    for (const [u, du, list, vs] of [[0, -40, refs.ins, LEFT], [DU, 40, refs.outs, RIGHT]]) for (const v of vs) {
      const [ax, ay] = iso(u, v), [bx, by] = iso(u + du, v);
      const d = 'M' + ax.toFixed(1) + ' ' + (ay + BODY * 0.4).toFixed(1) + 'L' + bx.toFixed(1) + ' ' + (by + BODY * 0.4).toFixed(1) + 'l0 ' + (BODY * 1.0);
      el('path', { class: 'c-lead-o', d }, g);
      const p = el('path', { class: 'c-lead', d }, g);
      p.dataset.v = String(v); list.push(p);
    }
    el('polygon', { class: 'c-die', points: pts([[0, 0], [DU, 0], [DU, DV], [0, DV]]) }, g);
    const pg = el('g', { transform: plane }, g);
    for (let u = 20; u < DU; u += 20) el('line', { class: 'c-grid', x1: u, y1: 8, x2: u, y2: DV - 8 }, pg);
    for (let v = 20; v < DV; v += 20) el('line', { class: 'c-grid', x1: 8, y1: v, x2: DU - 8, y2: v }, pg);
    for (const [name, u, v, w, h] of chipDef.blocks) {
      const b = el('g', { class: 'c-blk' }, pg);
      el('rect', { x: u, y: v, width: w, height: h, rx: 4 }, b);
      const t = el('text', { x: u + w / 2, y: v + h / 2 + 7, 'text-anchor': 'middle' }, b);
      const words = name.split(' ');
      if (words.length > 1 && w < 130) { t.setAttribute('y', v + h / 2 - 4); words.forEach((wd, i) => { const s = el('tspan', { x: u + w / 2, dy: i ? 22 : 0 }, t); s.textContent = wd; }); }
      else t.textContent = name;
      refs.blocks[name] = b;
    }
    for (const k of Object.keys(PATHS)) {
      const d = 'M' + PATHS[k].map(([u, v]) => u + ' ' + v).join('L');
      el('path', { class: 'c-route', d }, pg);
      refs.glows[k] = el('path', { class: 'c-glow c-sig--' + k, d, pathLength: 1 }, pg);
      refs.cases[k] = el('path', { class: 'c-sig c-sig--' + k, d, pathLength: 1 }, pg);
    }
    const tags = el('g', { class: 'c-tags' }, g);
    refs.inTags = IN_V.map((v, i) => tag(tags, iso(-40, v), chipDef.ins[i], 'end'));
    refs.outTags = OUT_V.map((v, i) => tag(tags, iso(DU + 40, v), chipDef.outs[i], 'start'));
    // guides: chip corner to the matching bottom corner of the cap
    refs.guideG = el('g', { class: 'c-guides' }, g);
    const corners = [[INSET, INSET], [DU - INSET, INSET], [DU - INSET, DV - INSET], [INSET, DV - INSET]];
    refs.guides = corners.map(([u, v]) => { const [x, y] = iso(u, v); const l = el('line', { class: 'c-guide', x1: x.toFixed(1), y1: y.toFixed(1), x2: x.toFixed(1), y2: y.toFixed(1) }, refs.guideG); l.dataset.y = y.toFixed(1); return l; });
    refs.ticks = corners.map(([u, v]) => { const [x, y] = iso(u, v); return el('circle', { class: 'c-tick', cx: x.toFixed(1), cy: y.toFixed(1), r: 4 }, refs.guideG); });
    refs.cap = el('g', { class: 'c-cap' }, g);
    el('polygon', { class: 'c-cap__l', points: pts([[INSET, DV - INSET], [DU - INSET, DV - INSET]], -CAP) + ' ' + pts([[DU - INSET, DV - INSET], [INSET, DV - INSET]]) }, refs.cap);
    el('polygon', { class: 'c-cap__r', points: pts([[DU - INSET, INSET], [DU - INSET, DV - INSET]], -CAP) + ' ' + pts([[DU - INSET, DV - INSET], [DU - INSET, INSET]]) }, refs.cap);
    el('polygon', { class: 'c-cap__t', points: pts(corners, -CAP) }, refs.cap);
    const cp = el('g', { transform: 'translate(0,' + (-CAP) + ') ' + plane }, refs.cap);
    el('circle', { class: 'c-cap__dot', cx: INSET + 34, cy: INSET + 34, r: 11 }, cp);
    const ct = el('text', { class: 'c-cap__name', x: DU / 2, y: DV / 2 + 10, 'text-anchor': 'middle' }, cp); ct.textContent = chipDef.cap;
    const cs = el('text', { class: 'c-cap__sub', x: DU / 2, y: DV / 2 + 52, 'text-anchor': 'middle' }, cp); cs.textContent = chipDef.capSub;
    sec.querySelectorAll('[data-cap-label]').forEach((n) => { n.textContent = chipDef.cap === 'BCM2712' ? 'Pi 5' : chipDef.cap; });
    setCase(cur, false);
    fit();
  }
  function tag(parent, [x, y], text, anchor) {
    const g = el('g', { class: 'c-tag', transform: 'translate(' + x.toFixed(1) + ',' + (y + BODY * 0.4).toFixed(1) + ')' }, parent);
    const dir = anchor === 'end' ? -1 : 1, w = text.length * 10.4 + 28;
    el('line', { x1: 0, y1: 0, x2: dir * 28, y2: 0 }, g);
    el('rect', { x: dir < 0 ? -28 - w : 28, y: -18, width: w, height: 36, rx: 18 }, g);
    const t = el('text', { x: dir < 0 ? -28 - w / 2 : 28 + w / 2, y: 6, 'text-anchor': 'middle' }, g);
    t.textContent = text;
    return g;
  }
  // how far the cap must travel to leave the visible frame, in drawing units
  function fit() {
    const m = svg.getScreenCTM(), fr = frameEl.getBoundingClientRect();
    if (!m || !fr.height) { lEnd = 1000; return; }
    const topY = (fr.top - m.f) / m.d;
    lEnd = Math.max(HEAD + 470, iso(DU - INSET, DV - INSET)[1] - topY + 24);
    paint();
  }
  function setCase(k, repaint = true) {
    cur = k;
    const r = CHIPS[board].route[k], chipDef = CHIPS[board];
    caseBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.case === k)));
    for (const [n, p] of Object.entries(refs.cases)) { p.classList.toggle('is-on', n === k); refs.glows[n].classList.toggle('is-on', n === k); }
    for (const [n, b] of Object.entries(refs.blocks)) b.classList.toggle('is-on', r[1].includes(n));
    refs.inTags.forEach((t, i) => t.classList.toggle('is-on', i === r[0]));
    refs.outTags.forEach((t, i) => t.classList.toggle('is-on', i === r[2]));
    readout.textContent = [chipDef.ins[r[0]], ...r[1], chipDef.outs[r[2]]].join(' \u2192 ');
    note.textContent = r[3];
    sec.dataset.case = k;
    if (repaint) paint();
  }
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function paint() {
    // storyboard keyframes: seated at 0, hovering mid-frame around 50%, gone by 88%; trace draws 35 to 90%
    const p = reduce ? 1 : P;
    const lift = reduce ? 330 : Math.pow(clamp(p / 0.88), 1.6) * lEnd;
    const drawn = reduce ? 1 : clamp((p - 0.35) / 0.55);
    refs.cap.setAttribute('transform', 'translate(0,' + (-lift).toFixed(1) + ')');
    refs.guides.forEach((l) => l.setAttribute('y2', (+l.dataset.y - lift).toFixed(1)));
    refs.guideG.style.opacity = String(reduce ? 1 : clamp(p / 0.06) * (1 - clamp((p - 0.86) / 0.1)));
    for (const [n, path] of Object.entries(refs.cases)) { const off = n === cur ? String(1 - drawn) : '1'; path.style.strokeDashoffset = off; refs.glows[n].style.strokeDashoffset = off; }
    const lit = drawn >= 0.98, r = CHIPS[board].route[cur];
    refs.outTags.forEach((t, i) => t.classList.toggle('is-lit', lit && i === r[2]));
    refs.outs.forEach((pin) => pin.classList.toggle('is-lit', lit && +pin.dataset.v === OUT_V[r[2]]));
    refs.ins.forEach((pin) => pin.classList.toggle('is-lit', drawn > 0 && +pin.dataset.v === IN_V[r[0]]));
    sec.classList.toggle('is-open', p >= 0.9);
    sec.dataset.p = p.toFixed(3);
  }
  function measure() {
    raf = 0;
    const r = sec.getBoundingClientRect(), span = r.height - innerHeight;
    P = span > 0 ? clamp(-r.top / span) : 1;
    paint();
  }
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(measure); }, { passive: true });
  let narrow = narrowQ.matches;
  new ResizeObserver(() => { if (narrowQ.matches !== narrow) { narrow = narrowQ.matches; draw(); } else fit(); if (!raf) raf = requestAnimationFrame(measure); }).observe(frameEl);
  caseBtns.forEach((b) => b.addEventListener('click', () => setCase(b.dataset.case)));
  function setBoard(id, fromHero = false) {
    if (!CHIPS[id]) return;
    board = id;
    boardBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.chipBoard === id)));
    sec.dataset.board = id;
    draw(); measure();
    if (!fromHero && window.__wbSwitch) window.__wbSwitch(id);
  }
  boardBtns.forEach((b) => b.addEventListener('click', () => setBoard(b.dataset.chipBoard)));
  document.addEventListener('wb:board', (e) => { if (e.detail !== board) setBoard(e.detail, true); });
  let start = 'esp32';
  try { if (localStorage.getItem('cs-wb-board') === 'pi5') start = 'pi5'; } catch {}
  setBoard(start, true);
  window.__chip = { state: () => ({ p: P, board, case: cur, lift: refs.cap.getAttribute('transform'), lEnd, path: readout.textContent, drawn: refs.cases[cur].style.strokeDashoffset }) };
}
