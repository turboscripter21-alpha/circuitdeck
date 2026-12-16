// The shared per-account Learn record. localStorage 'cs-learn-progress' is owned by
// the Learn pages (Vladimir 3 Son); this file only reads, normalises and merges it.
// Shape (version 2):
// { version: 2, passMark: 0.8,
//   boards: { esp32|pi5: { total: 20, done: N,
//     lessons: { <id>: { best: 0..1, solved: bool } },
//     test: { attempts: N, best: 0..1, last: 0..1, passed: bool, weak: [<lessonId>] },
//     certificate: null | { id, name, date: 'YYYY-MM-DD', score: 0..1 } } } }
export const KEY = 'cs-learn-progress';
export const UNLOCK_KEY = 'cs-intermediate-unlocked';
export const NAME_KEY = 'cs-learn-name';
export const THEME_KEY = 'cs-landing-theme';
export const BOARDS = ['esp32', 'pi5'];

const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const frac = (v) => Math.max(0, Math.min(1, num(v)));

export function emptyBoard() {
  return { total: 20, done: 0, lessons: {}, test: { attempts: 0, best: 0, last: 0, passed: false, weak: [] }, certificate: null };
}
export function emptyProgress() {
  return { version: 2, boards: { esp32: emptyBoard(), pi5: emptyBoard() }, passMark: 0.8 };
}

function normBoard(b) {
  const out = emptyBoard();
  if (!b || typeof b !== 'object') return out;
  out.total = Math.max(1, Math.round(num(b.total, 20)));
  if (b.lessons && typeof b.lessons === 'object') {
    for (const [id, l] of Object.entries(b.lessons)) {
      if (l && typeof l === 'object') out.lessons[id] = { best: frac(l.best), solved: !!l.solved };
    }
  }
  const solved = Object.values(out.lessons).filter((l) => l.solved).length;
  out.done = Math.max(solved, Math.round(num(b.done)));
  const t = b.test && typeof b.test === 'object' ? b.test : {};
  out.test = {
    attempts: Math.max(0, Math.round(num(t.attempts))), best: frac(t.best), last: frac(t.last),
    passed: !!t.passed, weak: Array.isArray(t.weak) ? t.weak.filter((w) => typeof w === 'string').slice(0, 40) : [],
  };
  const c = b.certificate;
  out.certificate = c && typeof c === 'object' && c.id ? { id: String(c.id), name: String(c.name || ''), date: String(c.date || ''), score: frac(c.score) } : null;
  return out;
}

export function normalize(p) {
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch { p = null; } }
  const out = emptyProgress();
  if (!p || typeof p !== 'object') return out;
  out.passMark = num(p.passMark, 0.8);
  const boards = p.boards && typeof p.boards === 'object' ? p.boards : {};
  for (const k of Object.keys(boards)) if (/^[a-z0-9_-]{1,20}$/.test(k)) out.boards[k] = normBoard(boards[k]);
  return out;
}

function mergeBoard(a, b) {
  const out = emptyBoard();
  out.total = Math.max(a.total, b.total);
  for (const id of [...new Set([...Object.keys(a.lessons), ...Object.keys(b.lessons)])].sort()) {
    const x = a.lessons[id], y = b.lessons[id];
    out.lessons[id] = { best: Math.max(x?.best || 0, y?.best || 0), solved: !!(x?.solved || y?.solved) };
  }
  const solved = Object.values(out.lessons).filter((l) => l.solved).length;
  out.done = Math.max(solved, a.done, b.done);
  const ta = a.test, tb = b.test;
  const lead = tb.attempts > ta.attempts ? tb : ta;   // latest attempt lives on the side that tried more
  out.test = { attempts: Math.max(ta.attempts, tb.attempts), best: Math.max(ta.best, tb.best), last: lead.last, passed: ta.passed || tb.passed, weak: lead.weak.slice() };
  const ca = a.certificate, cb = b.certificate;
  out.certificate = ca && cb ? (cb.score > ca.score ? cb : ca) : (ca || cb || null);
  return out;
}

// Merge two devices' records: best score per lesson, the higher attempt count,
// and never lose an earned certificate.
export function merge(a, b) {
  a = normalize(a); b = normalize(b);
  const out = emptyProgress();
  out.passMark = a.passMark || b.passMark || 0.8;
  for (const k of new Set([...Object.keys(a.boards), ...Object.keys(b.boards)])) {
    out.boards[k] = mergeBoard(a.boards[k] || emptyBoard(), b.boards[k] || emptyBoard());
  }
  return out;
}

export const hasCertificate = (p) => Object.values(normalize(p).boards).some((b) => !!b.certificate);

export function readLocal(storage = globalThis.localStorage) {
  try { return normalize(storage.getItem(KEY)); } catch { return emptyProgress(); }
}
