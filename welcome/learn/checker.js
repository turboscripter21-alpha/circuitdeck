// Circuit Sim Learn: the automatic checker. Pure ES module (browser and Node).
// 1) Wiring: the 3D bench's wires become nets (union-find). Each lesson lists terminal groups that
//    must share a net; terminals from different groups sharing a net = short. Parts must be placed.
// 2) Code: fill-in-the-blanks templates are completed, then run on a pretend clock:
//    Arduino C (ESP32) is translated to JS; Python (Pi 5, gpiozero subset) is translated to JS.
//    Both drive the same simulated hardware (Hw), whose pin record is compared with the lesson's checks.
// 3) Score: 0.5 wiring + 0.5 code. A lesson is solved at 100%. The final test passes at config.passMark.

export const config = { passMark: 0.8, wiringWeight: 0.5, codeWeight: 0.5, simMs: 8000 };
export function setPassMark(x) { const v = Number(x); if (v > 0 && v <= 1) config.passMark = v; return config.passMark; }

// ---------------------------------------------------------------- wiring
export function nets(wires) {
  const parent = new Map();
  const find = (a) => { if (!parent.has(a)) parent.set(a, a); let r = a; while (parent.get(r) !== r) r = parent.get(r); parent.set(a, r); return r; };
  for (const [a, b] of wires) { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); }
  return { same: (a, b) => a === b || (parent.has(a) && parent.has(b) && find(a) === find(b)), find };
}

export function checkWiring(lesson, wires, parts) {
  const n = nets(wires);
  const missingParts = parts ? lesson.parts.filter((p) => !parts.includes(p.id)) : [];
  const groups = lesson.wiring.groups;
  const issues = missingParts.map((p) => ({ code: 'part:missing', part: p.id }));
  let okGroups = 0;
  const groupOk = groups.map((g, i) => {
    const t = g.terminals, missing = t.filter((x) => !n.same(t[0], x));
    if (missing.length) issues.push({ code: 'wire:missing', group: i, missing }); else okGroups++;
    return !missing.length;
  });
  const shorts = [];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) if (n.same(groups[i].terminals[0], groups[j].terminals[0])) shorts.push([i, j]);
  for (const g of shorts) issues.push({ code: 'wire:short', groups: g });
  const total = groups.length, nParts = parts ? lesson.parts.length : 0, okParts = nParts - missingParts.length;
  const score = total + nParts ? Math.max(0, (okGroups + okParts - shorts.length) / (total + nParts)) : 1;
  return { ok: okGroups === total && !shorts.length && !missingParts.length, score, okGroups, total, okParts, nParts, issues, groupOk };
}

// ---------------------------------------------------------------- simulated hardware
const STOP = { stop: true };
export class Hw {
  constructor(scn = {}, ms = config.simMs) { Object.assign(this, { scn, ms, t: 0, trace: [], serial: [], modes: {}, state: {}, noMode: new Set(), bg: new Map(), watch: [], inCb: false, steps: 0, freq: {} }); }
  guard() { if (++this.steps > 300000) throw STOP; }
  write(pin, v, digital) {
    this.guard(); pin = +pin; v = Math.round(+v * 1000) / 1000;
    if (digital && this.modes[pin] !== 'OUTPUT') this.noMode.add(pin);
    if (this.state[pin] !== v) { this.state[pin] = v; this.trace.push({ t: this.t, pin, v }); }
  }
  active(pin) { const d = this.scn.digital?.[pin]; if (!d) return false; const a = d.act; if (a === true || a === false) return a; return (a || []).some(([t0, t1]) => this.t >= t0 && this.t < t1); }
  level(pin) {
    const d = this.scn.digital?.[pin], a = this.active(pin), kind = d?.kind || 'button';
    if (kind === 'high') return a ? 1 : 0;
    if (kind === 'low') return a ? 0 : 1;
    const pu = this.modes[pin] === 'INPUT_PULLUP' || this.modes[pin] === 'PUD_UP';
    return a ? 0 : pu ? 1 : 0; // a button to GND reads LOW when pressed; floating reads LOW here
  }
  analog(key) { const v = this.scn.analog?.[key]; if (Array.isArray(v)) { let x = v[0][1]; for (const [t, y] of v) if (this.t >= t) x = y; return x; } return v ?? 0.5; }
  print(s) { this.serial.push({ t: this.t, s: String(s) }); }
  delay(ms) {
    this.guard(); ms = Math.max(0, +ms || 0); const end = this.t + ms;
    if (this.bg.size || this.watch.length) {
      while (this.t < end) { this.guard(); this.t = Math.min(end, this.t + 5); for (const f of [...this.bg.values()]) f(this.t); this.poll(); if (this.t > this.ms) throw STOP; }
    } else this.t = end;
    if (this.t > this.ms) throw STOP;
  }
  poll() {
    if (this.inCb) return;
    for (const w of this.watch) { const v = w.get(); if (v !== w.last) { w.last = v; const fn = v ? w.on : w.off; if (typeof fn === 'function') { this.inCb = true; try { fn(); } finally { this.inCb = false; } } } }
  }
}

// ---------------------------------------------------------------- Arduino C (ESP32)
export function translateC(src) {
  let s = String(src).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, '');
  s = s.replace(/^\s*#\s*include.*$/gm, '');
  s = s.replace(/^\s*#\s*define\s+([A-Za-z_]\w*)\s+(.+)$/gm, 'const $1 = $2;');
  s = s.replace(/^\s*(Servo|DHT)\s+(\w+)\s*(?:\(([^;]*)\))?\s*;/gm, 'let $2 = new $1($3);');
  s = s.replace(/\b(?:void|int|long|bool|boolean|float|byte|String)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/g, (m, n, a) => 'function ' + n + '(' + a.replace(/\bvoid\b/, '').split(',').map((x) => x.trim().split(/\s+/).pop()).filter(Boolean).join(', ') + ') {');
  s = s.replace(/\b(?:const\s+)?(?:int|byte|long|float|bool|String)\s+(\w+)\s*\[\s*\w*\s*\]\s*=\s*\{([^}]*)\}/g, 'let $1 = [$2]');
  s = s.replace(/\((?:int|float|long|byte)\)/g, '');
  s = s.replace(/\b(?:static\s+)?(?:const\s+)?(?:unsigned\s+)?(?:int|long|byte|short)\s+([A-Za-z_]\w*)\s*=\s*([^;,]+);/g, 'let $1 = Math.trunc($2);');
  s = s.replace(/\b(?:static\s+)?(?:const\s+)?(?:unsigned\s+)?(?:int|long|byte|bool|boolean|float|double|uint8_t|char|short|String)\s+(?=[A-Za-z_])/g, 'let ');
  s = s.replace(/\b(while|for)\s*\(([^{]*)\)\s*\{/g, '$1 ($2) { __g();');
  return s;
}

function cApi(hw) {
  const ledc = {}, chPin = {}, chRes = {};
  class Servo { attach(p) { this.p = +p; hw.modes[this.p] = 'OUTPUT'; } write(a) { hw.write(this.p, Math.max(0, Math.min(180, +a)) / 180); } }
  class DHT { begin() {} readTemperature() { return hw.scn.temp ?? 22; } readHumidity() { return hw.scn.hum ?? 50; } }
  const fmt = (x, d) => (typeof x === 'number' && d != null ? x.toFixed(d) : String(x));
  let line = '';
  const Serial = { begin() {}, print(x = '', d) { line += fmt(x, d); }, println(x = '', d) { line += fmt(x, d); hw.print(line); line = ''; } };
  return {
    pinMode: (p, m) => { hw.modes[+p] = m; },
    digitalWrite: (p, v) => hw.write(p, v ? 1 : 0, true),
    digitalRead: (p) => { hw.guard(); hw.t += 1; return hw.level(+p); },
    analogRead: (p) => { hw.guard(); hw.t += 1; return Math.round(hw.analog(+p) * 4095); },
    analogWrite: (p, v) => { hw.modes[+p] = 'OUTPUT'; hw.write(p, Math.max(0, Math.min(255, +v)) / 255); },
    ledcAttach: (p, f, res = 8) => { ledc[+p] = res; hw.modes[+p] = 'OUTPUT'; return true; },
    ledcSetup: (ch, f, res) => { chRes[ch] = res; },
    ledcAttachPin: (p, ch) => { chPin[ch] = +p; ledc[+p] = chRes[ch] ?? 8; hw.modes[+p] = 'OUTPUT'; },
    ledcWrite: (p, d) => { const pin = chPin[p] ?? +p; hw.write(pin, Math.max(0, Math.min(1, d / (2 ** (ledc[pin] ?? 8) - 1)))); },
    tone: (p, f) => { hw.modes[+p] = 'OUTPUT'; hw.freq[+p] = f; hw.write(p, 1); },
    noTone: (p) => hw.write(p, 0),
    delay: (d) => hw.delay(d), delayMicroseconds: (us) => hw.delay(us / 1000),
    millis: () => Math.floor(hw.t), micros: () => Math.floor(hw.t * 1000),
    pulseIn: () => { hw.guard(); const cm = hw.scn.distance ?? 100; hw.t += cm * 0.058; return Math.round(cm * 58.2); },
    map: (x, a, b, c, d) => Math.trunc(((x - a) * (d - c)) / (b - a) + c),
    constrain: (x, a, b) => Math.min(b, Math.max(a, x)),
    min: Math.min, max: Math.max, abs: Math.abs,
    random: (a, b) => (b == null ? Math.floor(Math.random() * a) : a + Math.floor(Math.random() * (b - a))),
    HIGH: 1, LOW: 0, OUTPUT: 'OUTPUT', INPUT: 'INPUT', INPUT_PULLUP: 'INPUT_PULLUP', LED_BUILTIN: 2, DHT22: 22, DHT11: 11,
    Serial, Servo, DHT,
  };
}

// ---------------------------------------------------------------- Python (Pi 5): a small subset
const PY_WORDS = [[/\bTrue\b/g, 'true'], [/\bFalse\b/g, 'false'], [/\bNone\b/g, 'null'], [/\bis not\b/g, '!=='], [/\bnot\s+/g, '!'], [/\band\b/g, '&&'], [/\bor\b/g, '||'], [/\bis\b/g, '==='], [/\.append\(/g, '.push(']];
function pyExpr(e) {
  return e.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/).map((seg, i) => {
    if (i % 2) return seg;
    let s = seg;
    for (const [re, r] of PY_WORDS) s = s.replace(re, r);
    s = s.replace(/(^|[^\w\]\)\s]|[=,(\[]\s*|\breturn\s+)\(([^()]*,[^()]*)\)/g, '$1[$2]'); // tuples -> arrays (not calls)
    return s;
  }).join('');
}
function stripComment(line) { let q = null; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '\\') i++; else if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '#') return line.slice(0, i); } return line; }

export function translatePy(src) {
  const lines = String(src).replace(/\t/g, '    ').replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '""').split('\n');
  const out = ['/*VARS0*/'];
  const scopes = [{ vars: new Set(), globals: new Set(), params: new Set(), id: 0 }];
  let nextId = 1;
  const stack = [0], blocks = [];
  let open = false, lineNo = 0;
  const declare = (n) => { const sc = scopes[scopes.length - 1]; if (!sc.globals.has(n) && !sc.params.has(n)) sc.vars.add(n); };
  const close = () => { stack.pop(); const b = blocks.pop(); out.push('}'); if (b === 'def') { const sc = scopes.pop(); out.push('/*END' + sc.id + '*/'); finish.push(sc); } };
  const finish = [];
  for (const raw of lines) {
    lineNo++;
    const code = stripComment(raw);
    if (!code.trim()) continue;
    const ind = code.match(/^ */)[0].length, s = code.trim();
    if (open) { if (ind <= stack[stack.length - 1]) throw new SyntaxError('expected an indented block (line ' + lineNo + ')'); stack.push(ind); open = false; }
    else if (ind > stack[stack.length - 1]) throw new SyntaxError('unexpected indent (line ' + lineNo + ')');
    while (ind < stack[stack.length - 1]) close();
    if (ind !== stack[stack.length - 1]) throw new SyntaxError('indentation does not match (line ' + lineNo + ')');
    let m, js;
    const block = (type, head) => { blocks.push(type); open = true; return head; };
    if (/^(import|from)\s/.test(s)) js = '';
    else if ((m = s.match(/^def\s+(\w+)\s*\((.*)\)\s*:$/))) {
      declare(m[1]);
      const id = nextId++; const params = m[2].split(',').map((x) => x.trim().split('=')[0].trim()).filter(Boolean);
      scopes.push({ vars: new Set(), globals: new Set(), params: new Set(params), id });
      js = block('def', 'function ' + m[1] + '(' + pyExpr(m[2]) + ') { /*VARS' + id + '*/');
    } else if ((m = s.match(/^(if|elif|while)\s+(.+):$/))) js = block(m[1], (m[1] === 'elif' ? 'else if' : m[1]) + ' (' + pyExpr(m[2]) + ') {' + (m[1] === 'while' ? ' __g();' : ''));
    else if (/^else\s*:$/.test(s)) js = block('else', 'else {');
    else if ((m = s.match(/^for\s+(.+?)\s+in\s+(.+):$/))) { const tg = m[1].includes(',') ? '[' + m[1] + ']' : m[1]; js = block('for', 'for (const ' + tg + ' of __it(' + pyExpr(m[2]) + ')) { __g();'); }
    else if (/^try\s*:$/.test(s)) js = block('try', 'try {');
    else if (/^except\b.*:$/.test(s)) js = block('except', 'catch (__e) { if (__e === __STOP) throw __e;');
    else if (/^finally\s*:$/.test(s)) js = block('finally', 'finally {');
    else if ((m = s.match(/^global\s+(.+)$/))) { for (const n of m[1].split(',')) scopes[scopes.length - 1].globals.add(n.trim()); js = ''; }
    else if (s === 'pass') js = ';';
    else if ((m = s.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*(.+)$/))) { declare(m[1]); js = m[1] + ' = ' + pyExpr(m[2]) + ';'; }
    else if (/:$/.test(s)) throw new SyntaxError('this line is not supported here (line ' + lineNo + ')');
    else js = pyExpr(s) + ';';
    out.push(' '.repeat(ind) + js);
  }
  if (open) throw new SyntaxError('expected an indented block at the end');
  while (stack.length > 1) close();
  finish.push(scopes[0]);
  let js = out.join('\n');
  for (const sc of finish) { const v = [...sc.vars]; js = js.replace('/*VARS' + sc.id + '*/', v.length ? 'var ' + v.join(', ') + ';' : ''); }
  return js.replace(/\/\*END\d+\*\//g, '');
}

function pyApi(hw) {
  const pinOf = (p) => (typeof p === 'string' ? +String(p).replace(/\D/g, '') : +p);
  const out = (p) => { hw.modes[p] = 'OUTPUT'; return p; };
  class OutputDevice {
    constructor(pin) { this.pin = out(pinOf(pin)); this._v = 0; for (const k of ['on', 'off', 'toggle', 'blink', 'beep', 'pulse', 'close']) this[k] = this[k].bind(this); }
    _set(v) { this._v = v; hw.write(this.pin, v); }
    _stop() { hw.bg.delete(this); }
    on() { this._stop(); this._set(1); }
    off() { this._stop(); this._set(0); }
    toggle() { this._stop(); this._set(this._v ? 0 : 1); }
    blink(on_time = 1, off_time = 1, n = null) {
      this._stop(); const t0 = hw.t, on = on_time * 1000, per = (on_time + off_time) * 1000;
      this._set(1);
      hw.bg.set(this, (t) => { const k = t - t0; if (n != null && k >= n * per) { this._set(0); this._stop(); return; } this._set(k % per < on ? 1 : 0); });
    }
    beep(a = 1, b = 1, n = null) { this.blink(a, b, n); }
    pulse(fi = 1, fo = 1) { this._stop(); const t0 = hw.t, a = fi * 1000, per = (fi + fo) * 1000; hw.bg.set(this, (t) => { const k = (t - t0) % per; this._set(k < a ? k / a : 1 - (k - a) / (per - a)); }); }
    close() { this._stop(); }
    get value() { return this._v; } set value(v) { this._stop(); this._set(Math.max(0, Math.min(1, +v))); }
    get is_lit() { return !!this._v; } get is_active() { return !!this._v; }
  }
  class LED extends OutputDevice {} class PWMLED extends OutputDevice {} class Buzzer extends OutputDevice {}
  class DigitalOutputDevice extends OutputDevice {}
  class RGBLED {
    constructor(r, g, b) { this.pins = [r, g, b].map((p) => out(pinOf(p))); this._c = [0, 0, 0]; this.on = () => (this.color = [1, 1, 1]); this.off = () => (this.color = [0, 0, 0]); }
    get color() { return this._c; } set color(c) { this._c = [...c]; c.forEach((v, i) => hw.write(this.pins[i], +v)); }
    get red() { return this._c[0]; } set red(v) { this.color = [v, this._c[1], this._c[2]]; }
    get green() { return this._c[1]; } set green(v) { this.color = [this._c[0], v, this._c[2]]; }
    get blue() { return this._c[2]; } set blue(v) { this.color = [this._c[0], this._c[1], v]; }
  }
  class InputDevice {
    constructor(pin) { this.pin = pinOf(pin); hw.modes[this.pin] = 'INPUT'; this._w = { get: () => hw.active(this.pin), last: false, on: null, off: null }; hw.watch.push(this._w); }
    get is_active() { hw.guard(); return hw.active(this.pin); } get value() { return this.is_active ? 1 : 0; }
    _wait(want) { while (hw.active(this.pin) !== want) hw.delay(5); }
  }
  class Button extends InputDevice {
    get is_pressed() { return this.is_active; }
    wait_for_press() { this._wait(true); } wait_for_release() { this._wait(false); }
    set when_pressed(f) { this._w.on = f; } set when_released(f) { this._w.off = f; }
  }
  class MotionSensor extends InputDevice {
    get motion_detected() { return this.is_active; }
    wait_for_motion() { this._wait(true); } wait_for_no_motion() { this._wait(false); }
    set when_motion(f) { this._w.on = f; } set when_no_motion(f) { this._w.off = f; }
  }
  class DigitalInputDevice extends InputDevice { set when_activated(f) { this._w.on = f; } set when_deactivated(f) { this._w.off = f; } }
  class DistanceSensor { constructor(echo, trigger) { out(pinOf(trigger)); this.echo = pinOf(echo); } get distance() { hw.guard(); return Math.min(1, (hw.scn.distance ?? 100) / 100); } }
  class Servo { constructor(pin) { this.pin = out(pinOf(pin)); this.min = () => (this.value = -1); this.mid = () => (this.value = 0); this.max = () => (this.value = 1); } set value(v) { this._v = v; hw.write(this.pin, (+v + 1) / 2); } get value() { return this._v; } }
  class AngularServo extends Servo { set angle(a) { hw.write(this.pin, (Math.max(-90, Math.min(90, +a)) + 90) / 180); } }
  const sleep = (s) => hw.delay(+s * 1000);
  const str = (x) => (x === true ? 'True' : x === false ? 'False' : x == null ? 'None' : Array.isArray(x) ? '[' + x.map(str).join(', ') + ']' : String(x));
  const range = (a, b, c = 1) => { if (b == null) { b = a; a = 0; } const r = []; if (c > 0) for (let i = a; i < b; i += c) r.push(i); else for (let i = a; i > b; i += c) r.push(i); return r; };
  const mk = (K) => (...a) => new K(...a); // Python calls classes without "new"
  return {
    ...Object.fromEntries(Object.entries({ LED, PWMLED, Buzzer, RGBLED, Button, MotionSensor, DigitalInputDevice, DigitalOutputDevice, OutputDevice, DistanceSensor, Servo, AngularServo }).map(([k, K]) => [k, mk(K)])),
    sleep, time: { sleep, time: () => hw.t / 1000, monotonic: () => hw.t / 1000 }, pause: () => { for (;;) hw.delay(1000); },
    print: (...a) => hw.print(a.map(str).join(' ')),
    range, len: (x) => x.length, str, int: (x) => Math.trunc(+x), float: (x) => +x, abs: Math.abs, min: Math.min, max: Math.max,
    round: (x, n = 0) => (n ? Math.round(x * 10 ** n) / 10 ** n : Math.round(x)),
    __it: (x) => (typeof x === 'string' ? [...x] : x),
  };
}

// ---------------------------------------------------------------- running a sketch
export function fillBlanks(template, values = []) { return String(template).replace(/\{\{(\d+)\}\}/g, (m, i) => (values[+i - 1] ?? '').toString().trim()); }

export function runCode(lang, src, scn = {}, ms = config.simMs) {
  const hw = new Hw(scn, ms);
  const guard = () => { hw.guard(); return true; };
  try {
    if (lang === 'py') {
      const api = pyApi(hw), names = Object.keys(api);
      const fn = new Function('__g', '__STOP', ...names, translatePy(src));
      try { fn(guard, STOP, ...names.map((k) => api[k])); } catch (e) { if (e !== STOP) throw e; }
      try { if (hw.bg.size || hw.watch.length) for (;;) hw.delay(1000); } catch (e) { if (e !== STOP) throw e; }
    } else {
      const api = cApi(hw), names = Object.keys(api);
      const js = translateC(src) + '\n;return { setup: typeof setup === "function" ? setup : null, loop: typeof loop === "function" ? loop : null };';
      let prog;
      try { prog = new Function('__g', ...names, js)(guard, ...names.map((k) => api[k])); } catch (e) { if (e === STOP) throw e; return { error: 'syntax', message: String(e.message || e) }; }
      if (!prog.setup || !prog.loop) return { error: 'structure', message: 'The sketch needs void setup() and void loop().' };
      try { prog.setup(); while (hw.t <= ms) { const b = hw.t; prog.loop(); if (hw.t === b) hw.t += 1; guard(); } } catch (e) { if (e !== STOP) throw e; }
    }
  } catch (e) {
    return { error: e instanceof SyntaxError ? 'syntax' : 'runtime', message: String(e.message || e) };
  }
  return { trace: hw.trace, serial: hw.serial, modes: hw.modes, noMode: [...hw.noMode], freq: hw.freq, ms: Math.min(hw.t, ms) };
}

export function valueAt(trace, pin, t) { let v = 0; for (const e of trace) { if (e.t > t) break; if (e.pin === pin) v = e.v; } return v; }
const near = (a, b, tol = 0.06) => Math.abs(a - b) <= tol;

// ---------------------------------------------------------------- checks
const CHECKS = {
  blink(c, r) {
    const ev = r.trace.filter((x) => x.pin === c.pin);
    if (ev.length < (c.minToggles || 3)) return { code: 'code:blink', pin: c.pin };
    const gaps = ev.slice(1).map((x, i) => x.t - ev[i].t);
    if (gaps.some((g) => g < c.minMs || g > c.maxMs)) return { code: 'code:timing', pin: c.pin };
  },
  sequence(c, r) {
    const states = [];
    for (const t of [...new Set(r.trace.map((x) => x.t))]) { const s = c.pins.map((p) => (valueAt(r.trace, p, t) ? 1 : 0)).join(''); if (states[states.length - 1] !== s) states.push(s); }
    const want = c.states.map((s) => s.join('')), seen = states.filter((s) => s.includes('1'));
    if (seen.some((s) => !want.includes(s))) return { code: 'code:sequence-mix' };
    if (!seen.join(' ').includes(want.join(' '))) return { code: 'code:sequence-order' };
  },
  pwm(c, r) {
    const v = r.trace.filter((x) => x.pin === c.pin).map((x) => x.v);
    if (new Set(v.filter((x) => x > 0 && x < 1)).size < (c.levels || 5)) return { code: 'code:pwm' };
    if (c.fade) { let up = false, down = false; for (let i = 1; i < v.length; i++) { if (v[i] > v[i - 1]) up = true; if (v[i] < v[i - 1]) down = true; } if (!up || !down) return { code: 'code:fade' }; }
  },
  pulses(c, r) {
    const ev = r.trace.filter((x) => x.pin === c.pin), ons = [];
    for (let i = 0; i < ev.length; i++) if (ev[i].v > 0) ons.push((ev[i + 1]?.t ?? r.ms) - ev[i].t);
    if (c.count != null && ons.length !== c.count) return { code: 'code:pulses', got: ons.length };
    if (c.pattern === 'sos') {
      const p = ons.slice(0, 9); if (p.length < 9) return { code: 'code:pulses', got: p.length };
      const s = Math.max(...p.slice(0, 3), ...p.slice(6, 9)), l = Math.min(...p.slice(3, 6));
      if (!(l >= 2 * s)) return { code: 'code:sos' };
    }
  },
  rgb(c, r) {
    const seen = new Set();
    for (const t of [...new Set(r.trace.map((x) => x.t))]) { const k = c.pins.map((p) => Math.round(valueAt(r.trace, p, t) * 4)).join(','); if (k !== '0,0,0') seen.add(k); }
    if (seen.size < c.colors) return { code: 'code:rgb', got: seen.size };
  },
  servo(c, r) {
    const v = r.trace.filter((x) => x.pin === c.pin).map((x) => x.v);
    if (!c.at.every((a) => v.some((x) => near(x, a, 0.03)))) return { code: 'code:servo' };
  },
  serial(c, r) { if (!new RegExp(c.re, 'i').test(r.serial.map((x) => x.s).join('\n'))) return { code: 'code:serial' }; },
  value(c, r) { // pin values at given times (cases use this with their own scenario)
    for (const [pin, want] of Object.entries(c.expect || {})) if (!near(valueAt(r.trace, +pin, c.at), want, c.tol ?? 0.06)) return { code: c.code || 'code:case', pin: +pin };
    if (c.serialLast != null) { const last = r.serial.filter((x) => x.t <= c.at).pop(); if (!last || last.s.trim() !== String(c.serialLast)) return { code: c.code || 'code:case' }; }
  },
};

export function checkCode(lesson, src) {
  const lang = lesson.code.lang || 'cpp';
  const issues = [];
  const blanks = lesson.code.blanks || [];
  const cache = new Map();
  const run = (scn = {}, ms) => { const k = JSON.stringify([scn, ms]); if (!cache.has(k)) cache.set(k, runCode(lang, src, scn, ms)); return cache.get(k); };
  const base = run(lesson.code.scn || {});
  if (base.error) return { ok: false, score: 0, issues: [{ code: 'code:' + base.error, message: base.message }], run: base };
  const results = [];
  // the basic hygiene checks (C only: pinMode; both: no writes to pins without a part)
  if (lang === 'cpp') results.push(base.noMode.length ? { code: 'code:pinmode', pin: base.noMode[0] } : null);
  const wrong = [...new Set(base.trace.map((x) => x.pin))].filter((p) => !lesson.code.outputs.includes(p));
  results.push(wrong.length ? { code: 'code:wrong-pin', pins: wrong } : null);
  for (const c of lesson.code.checks) {
    const r = c.scn || c.ms ? run(c.scn || {}, c.ms || 3000) : base;
    if (r.error) { results.push({ code: 'code:' + r.error, message: r.message }); continue; }
    results.push(CHECKS[c.type](c, r) || null);
  }
  for (const x of results) if (x) issues.push(x);
  const passed = results.filter((x) => !x).length;
  return { ok: !issues.length, score: passed / results.length, issues, run: base, blanks: blanks.length };
}

export function checkLesson(lesson, { wires, code, values, parts }) {
  const src = code ?? fillBlanks(lesson.code.template, values);
  const empty = values ? (lesson.code.blanks || []).map((b, i) => i).filter((i) => !String(values[i] ?? '').trim()) : [];
  const w = checkWiring(lesson, wires, parts);
  const c = empty.length ? { ok: false, score: 0, issues: [{ code: 'code:blank', blank: empty[0] + 1 }] } : checkCode(lesson, src);
  const score = config.wiringWeight * w.score + config.codeWeight * c.score;
  return { wiring: w, code: c, score, solved: w.ok && c.ok, issues: [...w.issues, ...c.issues] };
}

// ---------------------------------------------------------------- hints
const GENERIC = {
  'part:missing': ['A part is missing from the breadboard.', 'Place every part listed above the 3D board.', 'Tap each "Place" button above the board.'],
  'wire:short': ['Two things that should be apart are joined (a short).', 'Look for a wire from a GPIO straight to GND, or two groups joined by mistake.', 'Remove your last wire and try again.'],
  'code:blank': ['Fill in every blank in the code.', 'Each blank needs a value: a pin number, a word or a number.', 'Look at the comment next to each blank.'],
  'code:syntax': ['The code has a typo the board can\'t read.', 'Check the blanks: a missing bracket, quote or a misspelt word breaks the code.', 'Compare each blank with the comment beside it.'],
  'code:runtime': ['The code stopped with an error.', 'A name in a blank may be misspelt (names are case-sensitive).', 'Check spelling and capital letters in each blank.'],
  'code:structure': ['The sketch needs setup() and loop().', 'Don\'t delete setup() or loop().', 'Press Reset lesson to get the starter code back.'],
  'code:pinmode': ['A pin is written without being set as an output.', 'Use pinMode(pin, OUTPUT) in setup() for every LED or buzzer pin.', 'Check the pin number inside pinMode().'],
  'code:wrong-pin': ['The code drives a pin with nothing wired to it.', 'Use the same GPIO numbers you wired on the board.', 'Check each pin number in the blanks.'],
  default: ['The circuit doesn\'t do what the goal says yet.', 'Re-read the goal and check each blank.', 'Check each blank against the goal.'],
};

export function hintFor(lesson, issue, tries, values) {
  if (!issue) return '';
  let h;
  if (issue.code === 'wire:missing') h = lesson.wiring.groups[issue.group].hint;
  else h = lesson.hints?.[issue.code] || GENERIC[issue.code] || lesson.hints?.default || GENERIC.default;
  if (!Array.isArray(h)) h = [h];
  const lvl = Math.min(h.length, Math.max(1, tries));
  let text = h[lvl - 1];
  // level 3 on code: point at the first blank that differs from an accepted answer
  if (lvl >= 3 && issue.code.startsWith('code:') && values && lesson.code.blanks) {
    const i = lesson.code.blanks.findIndex((b, k) => !(b.accept || [b.answer]).map(String).includes(String(values[k] ?? '').trim()));
    if (i >= 0) text += ' Blank ' + (i + 1) + ' should be ' + lesson.code.blanks[i].answer + '.';
  }
  if (issue.message && /syntax|runtime|structure/.test(issue.code)) text += ' (' + issue.message + ')';
  return text;
}

// ---------------------------------------------------------------- course rules
// Certificate: every lesson of the board solved AND final-test best score >= pass mark.
export function certificateEligible(board, lessonCount) {
  if (!board) return false;
  const done = Object.values(board.lessons || {}).filter((l) => l.solved).length;
  return done >= lessonCount && !!board.test && board.test.best >= config.passMark;
}
export function testScore(projectScores) { return projectScores.length ? projectScores.reduce((a, b) => a + (b || 0), 0) / projectScores.length : 0; }
export function courseResult(bestScores, lessonCount) { const n = lessonCount || bestScores.length || 1; const score = bestScores.reduce((a, b) => a + (b || 0), 0) / n; return { score, passMark: config.passMark, passed: score >= config.passMark }; }
