// Fast Node test: every lesson and final-test project passes at 100% with its reference answer;
// wrong answers fail with hints; certificate rules; verify IDs; progress module.
//   node tests/learn-node.mjs
import fs from 'node:fs';
import * as C from '../welcome/learn/checker.js';
let fails = 0, passes = 0;
const ok = (n, c, i = '') => { if (!c || process.env.V) console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' (' + i + ')' : '')); c ? passes++ : fails++; };
const A = JSON.parse(fs.readFileSync(new URL('./learn-answers.json', import.meta.url)));
const boards = ['esp32', 'pi5'].map((b) => JSON.parse(fs.readFileSync(new URL('../welcome/learn/lessons-' + b + '.json', import.meta.url))));
for (const B of boards) {
  ok(B.board + ' has 20 lessons', B.lessons.length === 20); ok(B.board + ' has 5 test projects', B.finalTest.length === 5);
  for (const L of [...B.lessons, ...B.finalTest]) {
    const a = A[L.id];
    const r = C.checkLesson(L, { wires: a.wires, values: a.values, parts: L.parts.map((p) => p.id) });
    ok(B.board + ' ' + L.id + ' solves at 100%', r.solved && r.score === 1, JSON.stringify(r.issues).slice(0, 300));
    for (const k of ['goal', 'steps', 'parts', 'wiring', 'code', 'hints']) if (!L[k]) ok(L.id + ' has ' + k, false);
    // wrong wiring: drop the first wire
    const w = C.checkLesson(L, { wires: a.wires.slice(1), values: a.values, parts: L.parts.map((p) => p.id) });
    ok(L.id + ' missing wire fails with hint', !w.solved && !!C.hintFor(L, w.issues[0], 1));
    // wrong code: break the first blank
    const bad = a.values.slice(); bad[0] = bad[0] === '0' ? '7' : 'xx' + bad[0];
    const c = C.checkLesson(L, { wires: a.wires, values: bad, parts: L.parts.map((p) => p.id) });
    ok(L.id + ' wrong blank fails with hint', !c.solved && !!C.hintFor(L, c.issues[0], 3, bad), JSON.stringify(c.issues).slice(0, 200));
  }
}
// sample wrong solutions and hints
const E = Object.fromEntries(boards[0].lessons.map((l) => [l.id, l])), P = Object.fromEntries(boards[1].lessons.map((l) => [l.id, l]));
const run = (L, vals, wires) => C.checkLesson(L, { wires: wires || A[L.id].wires, values: vals, parts: L.parts.map((p) => p.id) });
ok('blink: LOW instead of HIGH fails', run(E.blink, ['2', 'LOW', '500']).issues[0].code === 'code:blink');
ok('blink: wrong pinMode pin fails', run(E.blink, ['4', 'HIGH', '500']).issues.some((i) => i.code === 'code:pinmode'));
ok('button: INPUT instead of INPUT_PULLUP fails', run(E.button, ['INPUT', 'LOW']).issues.some((i) => i.code === 'code:case'));
ok('empty blank fails with blank hint', run(E.blink, ['', 'HIGH', '500']).issues[0].code === 'code:blank');
ok('pi-blink: misspelt method fails (runtime)', run(P['pi-blink'], ['17', 'onn', '0.5']).issues[0].code === 'code:runtime');
ok('pi-traffic: wrong order fails', !run(P['pi-traffic'], ['22', 'on', '2']).solved);
ok('pi-counter: no +1 fails', !run(P['pi-counter'], ['0', 'pressed']).solved);
ok('short GPIO-GND fails', run(E.blink, A.blink.values, [...A.blink.wires, ['esp.2', 'esp.GND']]).issues.some((i) => i.code === 'wire:short'));
ok('unplaced part fails', C.checkLesson(E.blink, { wires: A.blink.wires, values: A.blink.values, parts: [] }).issues[0].code === 'part:missing');
const h = [1, 2, 3].map((n) => C.hintFor(E.blink, { code: 'code:blink' }, n, ['2', 'LOW', '500']));
ok('code hints escalate and level 3 names the blank', new Set(h).size === 3 && /Blank 2 should be HIGH/.test(h[2]), h.join(' | '));

// certificate rules
const board = (done, best) => ({ lessons: Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['l' + i, { best: 1, solved: i < done }])), test: { best } });
C.setPassMark(0.8);
ok('19/20 lessons + 100% test = no certificate', !C.certificateEligible(board(19, 1), 20));
ok('20/20 + 80% = certificate', C.certificateEligible(board(20, 0.8), 20));
ok('20/20 + 79% = no certificate', !C.certificateEligible(board(20, 0.79), 20));
C.setPassMark(0.9); ok('pass mark configurable (0.9 blocks 85%)', !C.certificateEligible(board(20, 0.85), 20)); C.setPassMark(0.8);
ok('test score is the mean', Math.abs(C.testScore([1, 1, 1, 1, 0]) - 0.8) < 1e-9);

// verification IDs
const cert = await import('../welcome/learn/cert.js');
const id = cert.makeId({ name: 'Maverick', board: 'esp32', date: '2026-12-16', score: 0.92 });
const v = cert.verifyId(id);
ok('verify accepts a real ID', v.ok && v.name === 'Maverick' && v.board === 'esp32' && v.score === 0.92, JSON.stringify(v));
const t = id.slice(0, -1) + (id.endsWith('a') ? 'b' : 'a');
ok('verify rejects a tampered checksum', !cert.verifyId(t).ok);
const forged = cert.makeId({ name: 'Maverick', board: 'esp32', date: '2026-12-16', score: 0.5 }).split('-')[0] + '-' + id.split('-')[1];
ok('verify rejects a changed payload', !cert.verifyId(forged).ok);
const pdf = cert.certificatePdf({ name: 'Maverick', board: 'esp32', date: '2026-12-16', score: 0.92, id });
ok('PDF is a PDF', pdf.startsWith('%PDF-1.4') && pdf.includes('%%EOF') && pdf.includes('Maverick') && pdf.includes('Dilum Sanjaya'));

// progress module (localStorage shim)
const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
store['cs-learn-progress'] = JSON.stringify({ esp32: { best: { blink: 1 }, solved: { blink: true }, xp: 50 } });
const P2 = await import('../welcome/learn/progress.js');
const g = P2.getProgress();
ok('progress v2 shape after migration', g.version === 2 && g.boards.esp32.total === 20 && g.boards.esp32.done === 1 && g.boards.esp32.lessons.blink.solved === true && g.boards.pi5.certificate === null && g.passMark === 0.8 && g.boards.esp32.test.attempts === 0, JSON.stringify(g).slice(0, 300));
let fired = 0; P2.onProgress(() => fired++);
P2.setLesson('esp32', 'blink-fast', 1);
ok('setLesson updates done and fires onProgress', P2.getBoard('esp32').done === 2 && fired === 1);
P2.recordTest('esp32', 0.6, ['blink']);
const tb = P2.getBoard('esp32').test;
ok('recordTest keeps attempts/best/last/passed/weak', tb.attempts === 1 && tb.best === 0.6 && tb.last === 0.6 && tb.passed === false && tb.weak[0] === 'blink');
console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
