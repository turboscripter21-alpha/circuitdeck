// Circuit Sim Learn: lessons (default) and the final test (body[data-mode=test]) on the real 3D board.
import { mountThemeMenu } from './theme.js';
import { checkLesson, hintFor, fillBlanks, runCode, valueAt, setPassMark, testScore, certificateEligible } from './checker.js';
import { getProgress, getBoard, onProgress, setLesson, recordTest, getXp, addXp } from './progress.js';
import { createBench, hasWebGL } from './bench3d.js';
import { explainLine } from './explain.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
mountThemeMenu($('#themeMenu'));
const TEST = document.body.dataset.mode === 'test';
const qs = new URLSearchParams(location.search);
const BOARD = qs.get('board') === 'pi5' ? 'pi5' : 'esp32';
const NAMES = { esp32: 'ESP32', pi5: 'Raspberry Pi 5' };
document.querySelectorAll('[data-board-link]').forEach((a) => { const b = a.dataset.boardLink; a.href = location.pathname + '?board=' + b + (qs.get('theme') ? '&theme=' + qs.get('theme') : ''); if (b === BOARD) a.setAttribute('aria-current', 'page'); });
const data = await (await fetch('/welcome/learn/lessons-' + BOARD + '.json')).json();
const stored = getProgress().passMark; setPassMark(qs.get('pass') || stored || data.passMark);
const L = data.lessons, LIST = TEST ? data.finalTest : L;
const byId = Object.fromEntries(L.map((l) => [l.id, l]));
document.querySelectorAll('[data-board-name]').forEach((e) => (e.textContent = NAMES[BOARD]));

let bench = null;
if (hasWebGL()) {
  bench = await createBench({ canvas: $('#board3d'), overlay: $('#overlay'), onChange: () => update(), board: BOARD });
  bench.setTheme(document.documentElement.dataset.theme);
  addEventListener('trio:theme', (e) => bench.setTheme(e.detail));
} else { $('#benchHelp').textContent = 'This browser has no 3D graphics, so the board cannot be shown. Try Chrome on your phone or computer.'; }

let cur, tries = 0, codeTries = 0, hintStep = 0, vals = {}, timer = 0, revealed = {};
const scores = {}; // test mode: project id -> best score this attempt
const values = () => [...document.querySelectorAll('#code input')].map((i) => i.value);

// ---------- lesson list grouped by level, locked in order
function renderList() {
  const b = getBoard(BOARD), done = b.done;
  $('#xp').textContent = getXp(BOARD) + ' XP';
  $('#lvl').textContent = done + ' / ' + L.length + ' lessons';
  $('#bar').style.width = (100 * done / L.length) + '%';
  const unlocked = done >= L.length;
  $('#testLink').hidden = TEST; $('#testLink').toggleAttribute('aria-disabled', !unlocked);
  $('#testLink').textContent = unlocked ? 'Take the final test' : 'Final test (locked until ' + L.length + '/' + L.length + ')';
  $('#testLink').href = unlocked ? '/welcome/learn/test/?board=' + BOARD : '#';
  $('#certLink').hidden = !b.certificate; $('#certLink').href = '/welcome/learn/certificate/?board=' + BOARD;
  if (TEST) {
    $('#projects').innerHTML = LIST.map((p, i) => '<button type="button" data-go="' + i + '"' + (p === cur ? ' aria-current="step"' : '') + '>' + (i + 1) + '. ' + esc(p.title.replace(/^Project \d+: /, '')) + (scores[p.id] != null ? ' · ' + Math.round(scores[p.id] * 100) + '%' : '') + '</button>').join('');
    return;
  }
  const levels = [...new Set(L.map((l) => l.level))];
  $('#lessonGroups').innerHTML = levels.map((lv) => '<h3>' + esc(lv) + '</h3><div class="lessons">' + L.map((l, i) => [l, i]).filter(([l]) => l.level === lv).map(([l, i]) => {
    const st = b.lessons[l.id] || {}, locked = i > firstOpen() && !qs.has('all');
    return '<button type="button" data-go="' + i + '"' + (l === cur ? ' aria-current="step"' : '') + (locked ? ' disabled aria-label="Lesson ' + l.n + ' ' + esc(l.title) + ', locked"' : '') + '>' + (st.solved ? '✓ ' : locked ? '🔒 ' : '') + l.n + '. ' + esc(l.title) + '<small>' + esc(l.idea || '') + (st.best && !st.solved ? ' · best ' + Math.round(st.best * 100) + '%' : '') + '</small></button>';
  }).join('') + '</div>').join('');
}
// lessons open one at a time: the first unsolved is open, everything before it too
function firstOpen() { const b = getBoard(BOARD); const i = L.findIndex((l) => !b.lessons[l.id]?.solved); return i < 0 ? L.length : i; }

// ---------- one lesson / project
function open(i) {
  cur = LIST[i]; tries = 0; codeTries = 0; hintStep = 0; clearInterval(timer);
  $('#lnum').textContent = TEST ? 'Project ' + (i + 1) + ' of ' + LIST.length : 'Lesson ' + cur.n + ' · ' + cur.level;
  $('#ltitle').textContent = TEST ? cur.title.replace(/^Project \d+: /, '') : cur.title;
  $('#lintro').textContent = cur.intro;
  $('#result').innerHTML = ''; $('#reveal').hidden = true; $('#reveal').innerHTML = '';
  
  if (bench) { bench.load(BOARD); $('#tray').innerHTML = cur.parts.map((p) => '<button type="button" data-place="' + p.id + '" aria-pressed="false">Place ' + esc(p.label) + '</button>').join(''); }
  renderCode(); renderList(); update();
  if (!TEST) history.replaceState(null, '', '?board=' + BOARD + '&lesson=' + cur.id + (qs.get('theme') ? '&theme=' + qs.get('theme') : ''));
}
function renderCode() {
  const saved = vals[cur.id] || [];
  let k = 0;
  const html = cur.code.template.split('\n').map((line) => {
    const has = /\{\{\d+\}\}/.test(line);
    const out = esc(line).replace(/\{\{(\d+)\}\}/g, (m, n) => { const b = cur.code.blanks[n - 1]; k++; return '<input type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Blank ' + n + '" data-b="' + (n - 1) + '" style="--w:' + Math.max(3, String(b.answer).length + 1) + '" value="' + esc(saved[n - 1] || '') + '">'; })
      .replace(/(\/\/.*|#(?!include).*)$/, (c) => '<span class="c-cm">' + c + '</span>');
    return '<span class="ln' + (has ? ' has' : '') + '">' + (out || ' ') + '</span>';
  }).join('');
  $('#code').innerHTML = html;
  $('#codeGoal').textContent = cur.codeGoal || 'Fill in the blanks, then press Check.';
}
function update() {
  if (!cur) return;
  const w = bench ? bench.wires() : [], placed = bench ? bench.placed() : [];
  document.querySelectorAll('[data-place]').forEach((b) => { const on = placed.includes(b.dataset.place); b.setAttribute('aria-pressed', String(on)); b.textContent = (on ? '✓ ' : 'Place ') + cur.parts.find((p) => p.id === b.dataset.place).label; });
  // next step: place parts, then the first wiring group not yet joined
  const r = checkLesson(cur, { wires: w, parts: placed, values: values() });
  let goal, terms = [];
  const missPart = cur.parts.find((p) => !placed.includes(p.id));
  const missG = r.wiring.issues.find((x) => x.code === 'wire:missing');
  if (missPart) { goal = 'Place the ' + missPart.label + ' (button above the board).'; document.querySelectorAll('[data-place]').forEach((b) => b.classList.toggle('target', !TEST && b.dataset.place === missPart.id)); }
  else { document.querySelectorAll('.tray .target').forEach((b) => b.classList.remove('target')); if (missG) { const g = cur.wiring.groups[missG.group]; goal = g.goal; terms = g.terminals; } else goal = 'Wiring done. Now fill in the blanks and press Check.'; }
  $('#stepGoal').textContent = TEST ? cur.goal : goal;
  $('#stepN').textContent = TEST ? 'Goal' : missPart ? 'Parts' : missG ? 'Wire' : 'Code';
  bench?.highlight(TEST ? [] : terms);
  if (bench) {
    const pd = bench.pending();
    $('#pending').textContent = pd ? 'Wiring from ' + bench.label(pd) + '. Tap another pin.' : '';
    $('#wireList').innerHTML = bench.rawWires().map(([a, b], i) => '<li>' + esc(bench.label(a)) + ' ↔ ' + esc(bench.label(b)) + '<button type="button" data-del="' + i + '" aria-label="Remove wire ' + (i + 1) + '">✕</button></li>').join('');
  }
}

// ---------- check
function check() {
  const v = values(); vals[cur.id] = v;
  const r = checkLesson(cur, { wires: bench ? bench.wires() : [], parts: bench ? bench.placed() : [], values: v });
  document.querySelectorAll('#code input').forEach((inp, i) => inp.classList.toggle('ok', r.code.ok || (cur.code.blanks[i].accept || [cur.code.blanks[i].answer]).map(String).includes(inp.value.trim())));
  const pct = Math.round(r.score * 100);
  if (TEST) {
    scores[cur.id] = Math.max(scores[cur.id] || 0, r.score);
    const h = r.solved ? '' : hintFor(cur, r.issues[0], 1, null);
    $('#result').innerHTML = '<p class="win">' + (r.solved ? 'Project works! 100%' : 'Score ' + pct + '%') + '</p>' + (h ? '<p class="hint">' + esc(h) + '</p>' : '');
    renderList(); return;
  }
  tries++;
  if (r.solved) {
    const first = setLesson(BOARD, cur.id, 1, L.length);
    let gain = 0; if (first) { gain = revealed[cur.id] ? Math.round(cur.xp * 0.7) : cur.xp; addXp(BOARD, gain); }
    $('#result').innerHTML = '<p class="win">Solved! 100%' + (gain ? ' · +' + gain + ' XP' + (revealed[cur.id] ? ' (you peeked at the code, so 30% less)' : '') : '') + '</p>' + output(r) + (LIST.indexOf(cur) < LIST.length - 1 ? '<p><button type="button" class="btn-run" data-go="' + (LIST.indexOf(cur) + 1) + '">Next lesson →</button></p>' : '<p><a class="btn btn-run" href="/welcome/learn/test/?board=' + BOARD + '">All done: take the final test →</a></p>');
    animate(v); renderList(); return;
  }
  setLesson(BOARD, cur.id, r.score, L.length);
  const issue = r.issues[0];
  if (issue && issue.code.startsWith('code:')) codeTries++;
  const lvl = issue && issue.code.startsWith('code:') ? codeTries : tries;
  $('#result').innerHTML = '<p>Score ' + pct + '% · wiring ' + Math.round(r.wiring.score * 100) + '%, code ' + Math.round(r.code.score * 100) + '%</p><p class="hint">Hint ' + Math.min(lvl, 3) + ': ' + esc(hintFor(cur, issue, lvl, v)) + '</p>' + (r.code.ok ? '' : '<p class="muted">Stuck on the code? Try "Code hint" (one small step at a time) or "Show the code".</p>');
  renderList();
}
function output(r) { const s = r.code?.serial || []; return s.length ? '<pre class="code">' + esc(s.slice(-6).join('\n')) + '</pre>' : ''; }
function animate(v) {
  if (!bench) return; const res = runCode(cur.code.lang, fillBlanks(cur.code.template, v), cur.code.scn || {}, 6000);
  if (!res.trace) return;
  const pinPart = {};
  for (const g of cur.wiring.groups) { const pin = g.terminals.find((t) => /^(esp|pi)\.\d+$/.test(t)); const led = g.terminals.find((t) => /\.(A|R|G|B|\+)$/.test(t)); if (pin && led) pinPart[pin.split('.')[1]] = led.split('.')[0]; }
  let t = 0; clearInterval(timer);
  timer = setInterval(() => { t += 100; if (t > res.ms) { clearInterval(timer); return; } for (const [pin, id] of Object.entries(pinPart)) bench.setLed(id, valueAt(res.trace, +pin, t) > 0); }, 100);
}
// gentle code hints: one blank at a time, three small steps each, never fills it in
function codeHint() {
  const v = values(), bl = cur.code.blanks;
  const i = bl.findIndex((b, k) => !(b.accept || [b.answer]).map(String).includes(String(v[k] ?? '').trim()));
  if (i < 0) { $('#result').innerHTML = '<p class="hint">All blanks look right. Check the wiring, then press Check.</p>'; return; }
  hintStep = (hintStep % 3) + 1;
  const line = cur.code.template.split('\n').find((l) => l.includes('{{' + (i + 1) + '}}')) || '';
  const cm = (line.match(/(?:\/\/|#)\s*(.*)$/) || [])[1];
  const a = String(bl[i].answer);
  const lines = [
    'Blank ' + (i + 1) + ': ' + (cm ? 'the comment says "' + cm + '".' : 'read the line it sits on.') + ' ' + explainLine(fillBlanks(line.replace(/\{\{(\d+)\}\}/g, (m, n) => (+n === i + 1 ? '…' : bl[n - 1].answer)), []), cur.code.lang).replace(/…/g, 'something'),
    'Blank ' + (i + 1) + ' is ' + (/^\d+(\.\d+)?$/.test(a) ? 'a number' : /^[A-Z_]+$/.test(a) ? 'a word in CAPITALS' : 'a word') + ' with ' + a.length + ' character' + (a.length > 1 ? 's' : '') + ', starting with "' + a[0] + '".',
    'Blank ' + (i + 1) + ' should be ' + a + '. The finished line is: ' + fillBlanks(line, bl.map((b) => b.answer)).trim() + '  Type it in yourself.',
  ];
  $('#result').innerHTML = '<p class="hint">Code hint ' + hintStep + ' of 3: ' + esc(lines[hintStep - 1]) + '</p>';
  document.querySelector('#code input[data-b="' + i + '"]')?.focus();
}
function showCode() {
  const box = $('#reveal');
  if (!box.hidden) { box.hidden = true; $('#showCode').setAttribute('aria-expanded', 'false'); return; }
  if (!getBoard(BOARD).lessons[cur.id]?.solved) revealed[cur.id] = true;
  const full = fillBlanks(cur.code.template, cur.code.blanks.map((b) => b.answer));
  box.innerHTML = '<h3>The full working code, line by line</h3><p class="small">Read it, then type the missing parts into the blanks yourself. (Peeking before you solve it costs 30% of this lesson\'s XP.)</p><ol>' +
    full.split('\n').filter((l) => l.trim()).map((l) => '<li><code>' + esc(l) + '</code><span>' + esc(explainLine(l, cur.code.lang)) + '</span></li>').join('') + '</ol>';
  box.hidden = false; $('#showCode').setAttribute('aria-expanded', 'true');
}
function finishTest() {
  const s = testScore(LIST.map((p) => scores[p.id] || 0));
  const weak = [...new Set(LIST.filter((p) => (scores[p.id] || 0) < 1).flatMap((p) => p.lessons || []))];
  const b = recordTest(BOARD, s, weak);
  const pass = s >= (getProgress().passMark || 0.8) - 1e-9;
  const elig = b?.done >= L.length || getBoard(BOARD).done >= L.length;
  $('#testResult').hidden = false;
  $('#testResult').className = 'card ' + (pass ? 'ok-box' : 'bad-box');
  const demo = pass && !elig && qs.has('force'); // demo run: link to the demo certificate with this exact score
  $('#testResult').innerHTML = demo
    ? '<h2>You passed: ' + Math.round(s * 100) + '%</h2><p>Demo run: your ' + NAMES[BOARD] + ' certificate preview shows this score.</p><p><a class="btn btn-run" href="/welcome/learn/certificate/?board=' + BOARD + '&demo">See the certificate →</a></p>'
    : pass && elig
    ? '<h2>You passed: ' + Math.round(s * 100) + '%</h2><p>Your ' + NAMES[BOARD] + ' certificate is ready.</p><p><a class="btn btn-run" href="/welcome/learn/certificate/?board=' + BOARD + '">Get your certificate →</a></p>'
    : '<h2>Score ' + Math.round(s * 100) + '%: not yet</h2><p>You need ' + Math.round((getProgress().passMark || 0.8) * 100) + '% to pass. Practise these lessons, then try again:</p><ul>' + weak.map((id) => '<li><a href="/welcome/learn/?board=' + BOARD + '&lesson=' + id + '">' + esc(byId[id]?.title || id) + '</a></li>').join('') + '</ul><p><button type="button" class="btn-run" id="retry">Retry test</button></p>';
  $('#testResult').scrollIntoView({ block: 'nearest' });
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button, a'); if (!b) return;
  if (b.id === 'check') check();
  else if (b.id === 'codeHint') codeHint();
  else if (b.id === 'showCode') showCode();
  else if (b.id === 'reset') { vals[cur.id] = []; open(LIST.indexOf(cur)); }
  else if (b.id === 'finish') finishTest();
  else if (b.id === 'retry') { for (const k in scores) delete scores[k]; vals = {}; $('#testResult').hidden = true; open(0); }
  else if (b.id === 'testLink' && b.hasAttribute('aria-disabled')) e.preventDefault();
  else if (b.dataset.go) { open(+b.dataset.go); $('#lesson').scrollIntoView({ block: 'start' }); }
  else if (b.dataset.del) bench?.removeWire(+b.dataset.del);
  else if (b.dataset.place) bench?.addPart(cur.parts.find((p) => p.id === b.dataset.place));
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('#code input')) { e.preventDefault(); check(); } });
onProgress(() => renderList());

if (TEST && getBoard(BOARD).done < L.length && !qs.has('force')) {
  $('#lesson').hidden = true;
  $('#locked').hidden = false;
  $('#locked').innerHTML = '<h2>The final test is locked</h2><p>Finish all ' + L.length + ' ' + NAMES[BOARD] + ' lessons first (you have ' + getBoard(BOARD).done + ').</p><p><a class="btn btn-run" href="/welcome/learn/?board=' + BOARD + '">Back to the lessons</a></p>';
  renderList();
} else {
  const want = qs.get('lesson'); const i = want ? LIST.findIndex((l) => l.id === want) : -1;
  const latest = TEST ? 0 : Math.min(firstOpen(), L.length - 1);
  if (!TEST && i >= 0 && i > latest && !qs.has('all')) {
    open(latest);
    const n = document.createElement('p'); n.className = 'hint'; n.id = 'lockNote'; n.setAttribute('role', 'status');
    n.textContent = 'Lesson ' + LIST[i].n + ' (' + LIST[i].title + ') is still locked. Here is your latest unlocked lesson.';
    $('#lesson').insertBefore(n, $('#lesson').firstChild);
  } else open(i >= 0 ? i : latest);
}
window.__learn = { ready: true, bench, board: BOARD, mode: TEST ? 'test' : 'lessons', cur: () => cur, open, check, list: LIST };
