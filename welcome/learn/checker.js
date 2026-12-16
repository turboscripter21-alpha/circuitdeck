// Circuit Sim Learn: the automatic checker. Pure ES module (runs in the browser and in Node).
// 1) Wiring: the learner's wires become nets (union-find). Each lesson lists the groups of
//    terminals that must share a net; terminals from different groups must NOT share one (short).
// 2) Code: the Arduino-style sketch is turned into JS and run on a virtual clock with
//    pinMode/digitalWrite/digitalRead/delay/millis/Serial. The pin trace is compared with the
//    lesson's expected behaviour (blink, follow a button, light sequence).
// 3) Score: wiring and code checks give a 0..1 score; a lesson is solved at 1.0; the course pass
//    mark (certificate) is configurable, default 0.8.

export const config = { passMark: 0.8, wiringWeight: 0.5, codeWeight: 0.5, simMs: 8000 };
export function setPassMark(x) { const v = Number(x); if (v > 0 && v <= 1) config.passMark = v; return config.passMark; }

// ---------- wiring ----------
export function nets(wires) {
  const parent = new Map();
  const find = (a) => { if (!parent.has(a)) parent.set(a, a); let r = a; while (parent.get(r) !== r) r = parent.get(r); parent.set(a, r); return r; };
  for (const [a, b] of wires) { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); }
  return { same: (a, b) => a === b || (parent.has(a) && parent.has(b) && find(a) === find(b)), find };
}

export function checkWiring(lesson, wires, parts) {
  const n = nets(wires);
  // parts: ids placed on the 3D breadboard (optional); a lesson part that isn't placed fails first
  const missingParts = parts ? lesson.parts.filter((p) => !parts.includes(p.id)) : [];
  const groups = lesson.wiring.groups;
  const issues = missingParts.map((p) => ({ code: 'part:missing', part: p.id }));
  let okGroups = 0;
  groups.forEach((g, i) => {
    const t = g.terminals, missing = t.filter((x) => !n.same(t[0], x));
    if (missing.length) issues.push({ code: 'wire:missing', group: i, terminals: t, missing }); else okGroups++;
  });
  const shorts = [];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    const a = groups[i].terminals[0], b = groups[j].terminals[0];
    if (n.same(a, b)) shorts.push([i, j]);
  }
  for (const [i, j] of shorts) issues.push({ code: 'wire:short', groups: [i, j] });
  const total = groups.length;
  const nParts = parts ? lesson.parts.length : 0, okParts = nParts - missingParts.length;
  const score = Math.max(0, (okGroups + okParts - shorts.length) / (total + nParts));
  return { ok: okGroups === total && !shorts.length && !missingParts.length, okParts, nParts, score, okGroups, total, issues, groupOk: groups.map((g) => g.terminals.every((x) => n.same(g.terminals[0], x))) };
}

// ---------- code: a tiny Arduino-style runner ----------
export function translate(src) {
  let s = String(src).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, '');
  s = s.replace(/^\s*#\s*include.*$/gm, '');
  s = s.replace(/^\s*#\s*define\s+([A-Za-z_]\w*)\s+(.+)$/gm, 'const $1 = $2;');
  s = s.replace(/\b(?:void|int|long|bool|boolean|float|byte)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/g, (m, n, a) => 'function ' + n + '(' + a.replace(/\bvoid\b/, '').split(',').map((x) => x.trim().split(/\s+/).pop()).filter(Boolean).join(', ') + ') {');
  s = s.replace(/\b(?:static\s+)?(?:const\s+)?(?:unsigned\s+)?(?:int|long|byte|bool|boolean|float|double|uint8_t|int8_t|uint16_t|char|short)\s+(?=[A-Za-z_])/g, 'let ');
  s = s.replace(/\b(while|for)\s*\(([^{]*)\)\s*\{/g, '$1 ($2) { __g();');
  return s;
}

const NAMES = ['pinMode', 'digitalWrite', 'digitalRead', 'delay', 'millis', 'HIGH', 'LOW', 'OUTPUT', 'INPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'Serial', 'true', 'false'];

// inputs(t, pin, mode) -> 0|1 for digitalRead. Returns { error } or { trace, modes, writesWithoutMode, serial }.
export function runSketch(src, { ms = config.simMs, inputs = () => 1 } = {}) {
  let t = 0, steps = 0;
  const trace = [], modes = {}, serial = [], noMode = new Set(), state = {};
  const STOP = {};
  const guard = () => { if (++steps > 200000) throw STOP; return true; };
  const api = {
    pinMode: (p, m) => { modes[+p] = m; },
    digitalWrite: (p, v) => { guard(); p = +p; v = v ? 1 : 0; if (modes[p] !== 'OUTPUT') noMode.add(p); if (state[p] !== v) { state[p] = v; trace.push({ t, pin: p, v }); } },
    digitalRead: (p) => { guard(); t += 1; return inputs(t, +p, modes[+p]) ? 1 : 0; },
    delay: (d) => { guard(); t += Math.max(0, +d || 0); if (t > ms) throw STOP; },
    millis: () => t,
    HIGH: 1, LOW: 0, OUTPUT: 'OUTPUT', INPUT: 'INPUT', INPUT_PULLUP: 'INPUT_PULLUP', LED_BUILTIN: 2,
    Serial: { begin() {}, print(x) { serial.push(String(x)); }, println(x = '') { serial.push(String(x)); } },
  };
  let prog;
  try {
    const js = translate(src) + '\n;return { setup: typeof setup === "function" ? setup : null, loop: typeof loop === "function" ? loop : null };';
    prog = new Function('__g', ...NAMES.slice(0, 12), js)(guard, ...NAMES.slice(0, 12).map((k) => api[k]));
  } catch (e) { return { error: 'syntax', message: String(e.message || e) }; }
  if (!prog.setup || !prog.loop) return { error: 'structure', message: 'Your sketch needs void setup() and void loop().' };
  try {
    prog.setup();
    while (t <= ms) { const before = t; prog.loop(); if (t === before) t += 1; guard(); }
  } catch (e) { if (e !== STOP) return { error: 'runtime', message: String(e.message || e) }; }
  return { trace, modes, serial, writesWithoutMode: [...noMode], ms: Math.min(t, ms) };
}

// value of a pin at time t from a trace
export function valueAt(trace, pin, t) { let v = 0; for (const e of trace) { if (e.t > t) break; if (e.pin === pin) v = e.v; } return v; }

function checkBlink(e, r) {
  const ev = r.trace.filter((x) => x.pin === e.pin);
  if (!ev.length) return { code: 'code:no-write', pin: e.pin };
  const changes = ev.length;
  if (changes < 3) return { code: 'code:no-toggle', pin: e.pin };
  const gaps = ev.slice(1).map((x, i) => x.t - ev[i].t);
  if (gaps.some((g) => g < e.minMs || g > e.maxMs)) return { code: 'code:timing', pin: e.pin, gaps };
  return null;
}

function checkFollow(e, src) {
  // Run twice: button held down the whole time, then released the whole time.
  const pressed = e.activeLow ? 0 : 1;
  for (const held of [true, false]) {
    const r = runSketch(src, { ms: 600, inputs: (t, pin, mode) => {
      if (pin !== e.in) return 0;
      if (held) return pressed;
      if (e.activeLow) return mode === 'INPUT_PULLUP' ? 1 : 0; // floating input reads LOW here
      return 0;
    } });
    if (r.error) return { code: 'code:' + r.error, message: r.message };
    if (r.modes[e.in] !== e.mode) return { code: 'code:input-mode', pin: e.in, want: e.mode };
    const v = valueAt(r.trace, e.out, 500);
    if (v !== (held ? 1 : 0)) return { code: 'code:follow', held };
  }
  return null;
}

function checkSequence(e, r) {
  // collapse the trace into the list of distinct one-hot states and look for the cycle
  const states = [];
  const times = [...new Set(r.trace.map((x) => x.t))];
  for (const t of times) {
    const s = e.pins.map((p) => valueAt(r.trace, p, t)).join('');
    if (states[states.length - 1] !== s) states.push(s);
  }
  const want = e.states.map((s) => s.join(''));
  const seen = states.filter((s) => s.includes('1'));
  if (seen.some((s) => !want.includes(s))) return { code: 'code:sequence-mix', states: seen };
  const str = seen.join(' ');
  if (!str.includes(want.join(' '))) return { code: 'code:sequence-order', states: seen };
  return null;
}

export function checkCode(lesson, src) {
  const e = lesson.code.expect;
  const r = runSketch(src);
  const issues = [];
  if (r.error) { issues.push({ code: 'code:' + r.error, message: r.message }); return { ok: false, score: 0, issues, run: r }; }
  const checks = [];
  for (const p of lesson.code.outputs) checks.push(r.modes[p] === 'OUTPUT' ? null : { code: 'code:pinmode', pin: p });
  if (e.type === 'blink') checks.push(checkBlink(e, r));
  if (e.type === 'follow') checks.push(checkFollow(e, src));
  if (e.type === 'sequence') checks.push(checkSequence(e, r));
  const wrong = r.trace.map((x) => x.pin).filter((p) => !lesson.code.outputs.includes(p));
  checks.push(wrong.length ? { code: 'code:wrong-pin', pins: [...new Set(wrong)] } : null);
  for (const c of checks) if (c) issues.push(c);
  const passed = checks.filter((c) => !c).length;
  return { ok: !issues.length, score: passed / checks.length, issues, run: r };
}

// ---------- scoring and hints ----------
export function checkLesson(lesson, { wires, code, parts }) {
  const w = checkWiring(lesson, wires, parts), c = checkCode(lesson, code);
  const score = config.wiringWeight * w.score + config.codeWeight * c.score;
  return { wiring: w, code: c, score, solved: w.ok && c.ok, issues: [...w.issues, ...c.issues] };
}

// Course score for tests and the certificate: mean of best lesson scores vs the pass mark.
export function courseResult(bestScores, lessonCount) {
  const n = lessonCount || bestScores.length || 1;
  const sum = bestScores.reduce((a, b) => a + (b || 0), 0);
  const score = sum / n;
  return { score, passMark: config.passMark, passed: score >= config.passMark };
}

// Pick the hint for the first issue; tries (1, 2, 3+) escalate from a nudge to the exact fix.
export function hintFor(lesson, issue, tries) {
  if (!issue) return '';
  let h;
  if (issue.code === 'part:missing') { const p = lesson.parts.find((x) => x.id === issue.part); h = ['A part is missing from the breadboard.', 'Place the ' + p.label + ' first.', 'Tap "Place ' + p.label + '" above the 3D board.']; }
  else if (issue.code === 'wire:missing') h = lesson.wiring.groups[issue.group].hint;
  else if (issue.code === 'wire:short') h = lesson.hints['wire:short'] || ['Two things that should be apart are joined.'];
  else h = lesson.hints[issue.code] || lesson.hints.default || ['Check your code against the goal.'];
  if (!Array.isArray(h)) h = [h];
  let text = h[Math.min(h.length, Math.max(1, tries)) - 1];
  if (issue.message && /syntax|runtime|structure/.test(issue.code)) text += ' (' + issue.message + ')';
  return text;
}
