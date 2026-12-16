// Circuit Sim Learn progress, for the lessons pages and the dashboard.
// localStorage 'cs-learn-progress' holds exactly:
// {"version":2,"boards":{"esp32":{"total":20,"done":N,"lessons":{"<id>":{"best":0-1,"solved":bool}},
//   "test":{"attempts":N,"best":0-1,"last":0-1,"passed":bool,"weak":["<lessonId>"]},
//   "certificate":null|{"id":"..","name":"..","date":"YYYY-MM-DD","score":0-1}},"pi5":{...}},"passMark":0.8}
// XP lives apart in 'cs-learn-xp' ({ esp32: n, pi5: n }) so the shape above stays exact.
const KEY = 'cs-learn-progress', XP = 'cs-learn-xp', BOARDS = ['esp32', 'pi5'];
const subs = new Set();
const emptyBoard = () => ({ total: 20, done: 0, lessons: {}, test: { attempts: 0, best: 0, last: 0, passed: false, weak: [] }, certificate: null });
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };

function normalise(raw) {
  const p = { version: 2, boards: {}, passMark: typeof raw?.passMark === 'number' ? raw.passMark : 0.8 };
  for (const b of BOARDS) {
    const src = raw?.version === 2 ? raw.boards?.[b] : null;
    const old = raw && raw.version !== 2 ? (b === 'esp32' && raw.best ? raw : raw[b]) : null; // v1: { best, solved, xp } (ESP32) or per board
    const o = { ...emptyBoard(), ...(src || {}) };
    o.test = { ...emptyBoard().test, ...(src?.test || {}) };
    if (old) for (const [id, best] of Object.entries(old.best || {})) o.lessons[id] = { best: +best || 0, solved: !!old.solved?.[id] };
    o.done = Object.values(o.lessons).filter((l) => l.solved).length;
    p.boards[b] = o;
  }
  return p;
}
export function getProgress() {
  const raw = read(KEY, null), p = normalise(raw);
  if (!raw || raw.version !== 2) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
  return p;
}
export function getBoard(board) { return getProgress().boards[board] || null; }
function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} for (const f of subs) try { f(p); } catch {} }
export function onProgress(cb) {
  subs.add(cb);
  const h = (e) => { if (e.key === KEY) cb(getProgress()); };
  if (typeof addEventListener === 'function') addEventListener('storage', h);
  return () => { subs.delete(cb); if (typeof removeEventListener === 'function') removeEventListener('storage', h); };
}
export function setLesson(board, id, score, total) {
  const p = getProgress(), b = p.boards[board];
  const prev = b.lessons[id] || { best: 0, solved: false };
  b.lessons[id] = { best: Math.max(prev.best, score), solved: prev.solved || score >= 1 };
  if (total) b.total = total;
  b.done = Object.values(b.lessons).filter((l) => l.solved).length;
  save(p);
  return !prev.solved && score >= 1; // first solve
}
export function recordTest(board, score, weak) {
  const p = getProgress(), t = p.boards[board].test;
  const d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  t.attempts++; t.last = score; t.lastAt = day; if (score >= t.best || !t.bestAt) t.bestAt = day; t.best = Math.max(t.best, score); t.passed = t.passed || score >= p.passMark; t.weak = score >= p.passMark ? [] : weak;
  save(p);
}
export function setCertificate(board, cert) { const p = getProgress(); p.boards[board].certificate = cert; save(p); try { localStorage.setItem('cs-intermediate-unlocked', '1'); } catch {} }
export function setPassMarkStored(x) { const p = getProgress(); p.passMark = x; save(p); }
export function getXp(board) { return (read(XP, {}) || {})[board] || 0; }
export function addXp(board, n) { const x = read(XP, {}) || {}; x[board] = Math.max(0, (x[board] || 0) + n); try { localStorage.setItem(XP, JSON.stringify(x)); } catch {} return x[board]; }
