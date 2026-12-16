// Circuit Sim Learn page: game-style guided lessons on top of checker.js.
import { initDock } from '/welcome/_trio/themes.js';
import { checkLesson, checkWiring, hintFor, runSketch, valueAt, courseResult, setPassMark } from './checker.js';

const $ = (s) => document.querySelector(s);
const KEY = 'cs-learn-progress';
const data = await (await fetch('/welcome/learn/lessons.json')).json();
setPassMark(data.passMark);
const L = data.lessons;
let prog = { best: {}, solved: {}, xp: 0 };
try { prog = { ...prog, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prog)); } catch {} };

let cur, wires, sel, tries, codeBy = {}, timer = 0;
const LEG = { led: [['A', '+ long'], ['K', '− short']], resistor: [['1', 'leg 1'], ['2', 'leg 2']], button: [['1', 'leg 1'], ['2', 'leg 2']] };

function label(t) {
  const [o, p] = t.split('.');
  if (o === 'esp') return /^\d+$/.test(p) ? 'GPIO ' + p : p;
  if (o === 'bb') return p === 'gnd' ? '− rail' : 'Row ' + p;
  const part = cur.parts.find((x) => x.id === o);
  return (part ? part.label.replace(/ 220 Ω/, '') : o) + ' ' + (LEG[part?.type]?.find((l) => l[0] === p)?.[1] || p);
}
const term = (t, text) => '<button type="button" class="t" data-t="' + t + '" aria-pressed="false" aria-label="' + label(t) + '">' + text + '</button>';

function renderLessons() {
  $('#lessons').innerHTML = L.map((l, i) => {
    const locked = i > 0 && !prog.solved[L[i - 1].id];
    return '<button type="button" data-lesson="' + l.id + '"' + (l === cur ? ' aria-current="step"' : '') + (locked ? ' disabled' : '') + '>' + (prog.solved[l.id] ? '✓ ' : '') + 'Level ' + l.level + ': ' + l.title + '<small>' + (locked ? 'Locked: solve the one before' : prog.best[l.id] != null ? 'Best ' + Math.round(prog.best[l.id] * 100) + '%' : l.xp + ' XP') + '</small></button>';
  }).join('');
  const n = L.filter((l) => prog.solved[l.id]).length;
  $('#bar').setAttribute('aria-valuenow', n); $('#bar i').style.width = (n / L.length) * 100 + '%';
  $('#count').textContent = n + ' of ' + L.length + ' lessons solved';
  $('#level').textContent = 'Level ' + (1 + Math.floor(prog.xp / 150));
  $('#xp').textContent = prog.xp + ' XP';
}

function open(id) {
  cur = L.find((l) => l.id === id); wires = []; sel = null; tries = 0; clearInterval(timer);
  $('#title').textContent = 'Level ' + cur.level + ': ' + cur.title;
  $('#intro').textContent = cur.intro;
  $('#codeGoal').textContent = cur.codeGoal;
  $('#boardPins').innerHTML = data.board.pins.map((p) => term('esp.' + p, /^\d+$/.test(p) ? 'GPIO ' + p : p)).join('');
  $('#bbPins').innerHTML = Array.from({ length: data.breadboard.rows }, (_, i) => term('bb.' + (i + 1), 'Row ' + (i + 1))).join('') + term('bb.gnd', '− rail');
  $('#parts').innerHTML = cur.parts.map((p) => '<div class="part" data-part="' + p.id + '"><span class="part__name">' + (p.type === 'led' ? '<span class="lamp ' + p.color + '" data-lamp="' + p.id + '"></span>' : '') + p.label + '</span><span class="part__legs">' + LEG[p.type].map(([k, t]) => term(p.id + '.' + k, t)).join('') + '</span></div>').join('');
  $('#editor').value = codeBy[cur.id] ?? cur.code.starter;
  $('#hold').hidden = cur.code.expect.type !== 'follow';
  $('#result').innerHTML = '';
  renderLessons(); update();
}

function update() {
  const w = checkWiring(cur, wires);
  const next = w.groupOk.findIndex((ok) => !ok);
  const steps = cur.wiring.groups.length + 2;
  document.querySelectorAll('.target').forEach((e) => e.classList.remove('target'));
  let n, goal;
  if (next >= 0) {
    n = next + 1; goal = cur.wiring.groups[next].goal;
    for (const t of cur.wiring.groups[next].terminals) if (!w.groupOk[next]) document.querySelector('[data-t="' + t + '"]')?.classList.add('target');
  } else if (!prog.solved[cur.id] || tries === 0) {
    n = steps - 1; goal = 'Wiring done. Now write the code: ' + cur.codeGoal; $('#editor').classList.add('target');
    if (/digitalWrite/.test($('#editor').value)) { n = steps; goal = 'Press Check my circuit.'; $('#editor').classList.remove('target'); $('#check').classList.add('target'); }
  }
  if (prog.solved[cur.id] && tries > 0 && next < 0) { n = steps; goal = 'Solved! Pick the next level above.'; }
  $('#stepN').textContent = 'Step ' + n + ' of ' + steps;
  $('#stepGoal').textContent = goal;
  // wires: list, marks, lines
  const used = new Set(wires.flat());
  document.querySelectorAll('.t').forEach((b) => { b.classList.toggle('wired', used.has(b.dataset.t)); b.setAttribute('aria-pressed', String(b.dataset.t === sel)); });
  $('#wireCount').textContent = '(' + wires.length + ')';
  $('#wireList').innerHTML = wires.map(([a, b], i) => '<li>' + label(a) + ' ↔ ' + label(b) + '<button type="button" data-del="' + i + '" aria-label="Remove wire ' + label(a) + ' to ' + label(b) + '">Remove</button></li>').join('');
  draw();
}

function draw() {
  const st = $('#stage').getBoundingClientRect();
  const c = (t) => { const r = document.querySelector('[data-t="' + t + '"]').getBoundingClientRect(); return [r.left + r.width / 2 - st.left, r.top + r.height / 2 - st.top]; };
  $('#wiresSvg').innerHTML = wires.map(([a, b]) => { const [x1, y1] = c(a), [x2, y2] = c(b); return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>'; }).join('');
}

function tap(t) {
  if (!sel) { sel = t; return update(); }
  if (sel !== t && !wires.some(([a, b]) => (a === sel && b === t) || (a === t && b === sel))) wires.push([sel, t]);
  sel = null; update();
}

function lamps(trace, t, ok) {
  for (const p of cur.parts.filter((x) => x.type === 'led')) {
    const g = cur.wiring.groups.find((gr) => gr.terminals.includes(p.id + '.A'));
    const pin = +g.terminals.find((x) => x.startsWith('esp.')).slice(4);
    document.querySelector('[data-lamp="' + p.id + '"]')?.classList.toggle('on', ok && valueAt(trace, pin, t) === 1);
  }
}

function play(res) {
  clearInterval(timer);
  const r = res.code.run; if (!r || r.error || cur.code.expect.type === 'follow') return lamps([], 0, false);
  const t0 = performance.now(), span = Math.max(1000, r.ms);
  const step = () => lamps(r.trace, (performance.now() - t0) % span, res.wiring.ok);
  step(); timer = setInterval(step, 50);
}

function check() {
  codeBy[cur.id] = $('#editor').value;
  const res = checkLesson(cur, { wires, code: $('#editor').value });
  prog.best[cur.id] = Math.max(prog.best[cur.id] || 0, res.score);
  const pct = Math.round(res.score * 100);
  const sum = '<ul><li>Wiring: ' + res.wiring.okGroups + ' of ' + res.wiring.total + ' connections right' + (res.wiring.issues.some((i) => i.code === 'wire:short') ? ', with a short' : '') + '</li><li>Code: ' + (res.code.ok ? 'works' : Math.round(res.code.score * 100) + '% of checks pass') + '</li></ul>';
  if (res.solved) {
    const first = !prog.solved[cur.id];
    if (first) { prog.solved[cur.id] = true; prog.xp += cur.xp; }
    const c = courseResult(L.map((l) => prog.best[l.id] || 0), L.length);
    $('#result').innerHTML = '<p class="win" data-state="solved">Solved! ' + pct + '%' + (first ? ' · +' + cur.xp + ' XP' : '') + '</p>' + sum + (c.passed ? '<p>Course score ' + Math.round(c.score * 100) + '%: certificate pass mark reached.</p>' : '');
    tries = 1;
  } else {
    tries++;
    $('#result').innerHTML = '<p data-state="failed">Not yet: ' + pct + '%. Try ' + tries + '.</p>' + sum + '<p class="hint" data-hint>Hint: ' + hintFor(cur, res.issues[0], tries) + '</p>';
  }
  save(); renderLessons(); play(res); update();
}

function hold(down) {
  const e = cur.code.expect;
  const r = runSketch($('#editor').value, { ms: 300, inputs: (t, pin, mode) => (pin === e.in ? (down ? 0 : mode === 'INPUT_PULLUP' ? 1 : 0) : 0) });
  lamps(r.trace || [], 250, !r.error && checkWiring(cur, wires).ok);
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.t) tap(b.dataset.t);
  else if (b.dataset.del) { wires.splice(+b.dataset.del, 1); update(); }
  else if (b.dataset.lesson) open(b.dataset.lesson);
  else if (b.id === 'check') check();
  else if (b.id === 'reset') { delete codeBy[cur.id]; open(cur.id); }
});
const hb = $('#hold');
hb.addEventListener('pointerdown', () => hold(true));
for (const e of ['pointerup', 'pointerleave', 'pointercancel']) hb.addEventListener(e, () => hold(false));
$('#editor').addEventListener('input', () => { codeBy[cur.id] = $('#editor').value; update(); });
addEventListener('resize', () => draw());
initDock();
open((L.find((l, i) => !prog.solved[l.id] && (i === 0 || prog.solved[L[i - 1].id])) || L[0]).id);
window.__learn = { ready: true };
