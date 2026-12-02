// End-to-end cloud sync test: real Firebase SDK from the CDN, talking to the LOCAL Auth and
// Firestore emulators (never production), with firestore.rules loaded. Needs Java 11+ and a static server:
//   python3 serve.py 8099 &
//   BASE=http://127.0.0.1:8099 npx -y firebase-tools@latest emulators:exec --only auth,firestore --project circuitsim-app "node tests/sync.mjs"
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:8099';
const FS = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const [FS_HOST, FS_PORT] = FS.split(':');
const EMU = JSON.stringify({ auth: `http://${AUTH}`, firestore: { host: FS_HOST, port: Number(FS_PORT) } });

const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${!cond && info ? ' — ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000, step = 250) { const end = Date.now() + ms; for (;;) { try { const v = await fn(); if (v) return v; } catch { /* retry */ } if (Date.now() > end) return null; await sleep(step); } }

const sb = (name, extra = {}) => ({ v: 1, board: 'esp32', name, parts: [], wires: [], ...extra });
const cvs = (name) => ({ v: 1, kind: 'canvas', name, boards: [], parts: [], wires: [], files: {} });

async function newDevice() {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await c.addInitScript((emu) => {
    // localhost-only hooks: use the emulators, and show the real sign-in gate even though Playwright is automated
    try { localStorage.setItem('circuitdeck:firebase-emulator', emu); localStorage.setItem('circuitdeck:auth-gate', 'force'); } catch {}
  }, EMU);
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  return { c, p, errors };
}
async function signIn(p, sub) {
  await p.waitForFunction(() => window.CircuitSimAuth && document.getElementById('cd-auth-gate') && !document.getElementById('cd-auth-gate').hidden, null, { timeout: 30000 });
  await p.evaluate((s) => window.CircuitSimAuth.signInForTest({ sub: s, email: `${s}@example.test`, name: `Test ${s}` }), sub);
  await p.waitForFunction(() => document.getElementById('cd-auth-gate')?.hidden === true && document.querySelector('.cd-user'), null, { timeout: 20000 });
}
const syncState = (p) => p.evaluate(() => document.querySelector('.cd-user')?.getAttribute('data-sync-state'));
async function seedLocal(p, { saves = true } = {}) {
  await p.evaluate(async (d) => {
    localStorage.setItem('circuitdeck:pi5:done', JSON.stringify(['board', 'blink']));
    localStorage.setItem('learn-esp32:done', JSON.stringify(['l1', 'l2']));
    localStorage.setItem('circuitdeck:sandbox:done', JSON.stringify(['first']));
    localStorage.setItem('circuitdeck:sandbox:current', JSON.stringify(d.work));
    localStorage.setItem('circuitdeck:sandbox:saves', JSON.stringify(d.saves));
    localStorage.setItem('circuitdeck:canvas:current', JSON.stringify(d.canvasWork));
    await new Promise((res, rej) => {
      const r = indexedDB.open('circuitdeck-canvas', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('saves', { keyPath: 'name' });
      r.onerror = () => rej(r.error);
      r.onsuccess = () => { const t = r.result.transaction('saves', 'readwrite'); t.objectStore('saves').put({ name: 'Rover', at: 7000, canvas: d.rover }); t.oncomplete = () => { r.result.close(); res(); }; };
    });
  }, {
    work: sb('Working circuit'),
    canvasWork: cvs('Canvas work'),
    rover: cvs('Rover'),
    saves: saves ? [{ name: 'Blink', at: 5000, circuit: sb('Blink') }, { name: 'Fade', at: 6000, circuit: sb('Fade') }] : [],
  });
}
// Firestore emulator REST with the "owner" bearer token bypasses rules, so we can look at what is really stored.
async function adminList(uid, sub) {
  const r = await fetch(`http://${FS}/v1/projects/circuitsim-app/databases/(default)/documents/users/${uid}${sub}`, { headers: { Authorization: 'Bearer owner' } });
  return r.status === 200 ? r.json() : null;
}
const val = (f) => (f && ('stringValue' in f ? f.stringValue : 'integerValue' in f ? Number(f.integerValue) : f));
async function cloudCircuits(uid) {
  const j = await adminList(uid, '/circuits');
  const out = {};
  for (const d of j?.documents || []) out[d.name.split('/').pop()] = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, val(v)]));
  return out;
}
const readCanvasIdb = (p) => p.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('circuitdeck-canvas', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('saves', { keyPath: 'name' });
  r.onsuccess = () => { const t = r.result.transaction('saves'); const q = t.objectStore('saves').getAll(); t.oncomplete = () => { r.result.close(); res(q.result.map((x) => x.name)); }; };
  r.onerror = () => res(null);
}));
const ls = (p, k) => p.evaluate((key) => localStorage.getItem(key), k);

// ======================================================================= device A: first sign-in migrates local data
const A = await newDevice();
await A.p.goto(`${BASE}/gallery/`, { waitUntil: 'domcontentloaded' });
await A.p.waitForFunction(() => window.CircuitSimAuth, null, { timeout: 30000 });
await seedLocal(A.p);
ok('A: sign-in gate is showing before sign-in (forced)', await A.p.evaluate(() => !document.getElementById('cd-auth-gate')?.hidden));
await signIn(A.p, 'alice');
const uidA = await A.p.evaluate(() => window.CircuitSimAuth.user().uid);
ok('A: signed in through the real SDK (emulator) and the gate hid', !!uidA);
ok('A: sync reaches "synced"', !!(await until(async () => (await syncState(A.p)) === 'synced')), await syncState(A.p));
const docs = await cloudCircuits(uidA);
const ids = Object.keys(docs);
ok('A: working sandbox + canvas circuits are in the cloud', docs['sandbox-current']?.name === 'Working circuit' && docs['canvas-current']?.name === 'Canvas work', ids.join());
ok('A: 2 sandbox saves + 1 canvas save (from IndexedDB) are in the cloud', ids.filter((i) => /^sandbox-[0-9a-f]{20}$/.test(i)).length === 2 && ids.filter((i) => /^canvas-[0-9a-f]{20}$/.test(i)).length === 1, ids.join());
ok('A: saves keep their names and times', Object.values(docs).some((d) => d.name === 'Rover' && d.at === 7000 && d.slot === 'save') && Object.values(docs).some((d) => d.name === 'Fade' && d.at === 6000));
const user = await adminList(uidA, '');
ok('A: progress stored per track, and the profile is marked migrated', !!user?.fields?.progress?.mapValue?.fields?.pi5 && !!user.fields.progress.mapValue.fields.esp32 && !!user.fields.migratedAt?.timestampValue && !user.fields.progress.mapValue.fields.tinyml);
ok('A: no email / name / photo is written to Firestore', !JSON.stringify(user).match(/example\.test|Test alice/) && !JSON.stringify(docs).match(/example\.test/));
ok('A: local data is untouched by the migration', (await ls(A.p, 'circuitdeck:pi5:done')) === JSON.stringify(['board', 'blink']) && (await readCanvasIdb(A.p)).includes('Rover'));
ok('A: account menu shows the sync status', /synced/i.test(await A.p.evaluate(() => document.querySelector('[data-sync]')?.textContent || '')));

// ======================================================================= device B: new browser, same account: pulls everything and reloads once
const B = await newDevice();
let navs = 0; B.p.on('framenavigated', (f) => { if (f === B.p.mainFrame()) navs++; });
await B.p.goto(`${BASE}/gallery/`, { waitUntil: 'domcontentloaded' });
await signIn(B.p, 'alice');
const pulled = await until(async () => (await ls(B.p, 'circuitdeck:pi5:done')) && (await readCanvasIdb(B.p)).includes('Rover'), 25000);
ok('B: a fresh device receives the progress and the canvas IndexedDB save', !!pulled);
ok('B: page reloaded after the pull so the app sees it', !!(await until(async () => navs >= 2, 15000)), `navs=${navs}`);
await B.p.waitForFunction(() => document.querySelector('.cd-user') && (!document.getElementById('cd-auth-gate') || document.getElementById('cd-auth-gate').hidden), null, { timeout: 25000 });
ok('B: user is still signed in after the reload (session persisted)', !!(await B.p.evaluate(() => window.CircuitSimAuth.user()?.uid)));
const lsB = await B.p.evaluate(() => ({ cur: localStorage.getItem('circuitdeck:sandbox:current'), saves: JSON.parse(localStorage.getItem('circuitdeck:sandbox:saves') || '[]'), esp: localStorage.getItem('learn-esp32:done'), canvas: localStorage.getItem('circuitdeck:canvas:current') }));
ok('B: working circuit, saves and ESP32 progress arrived', JSON.parse(lsB.cur).name === 'Working circuit' && lsB.saves.map((s) => s.name).sort().join() === 'Blink,Fade' && JSON.parse(lsB.esp).join() === 'l1,l2' && JSON.parse(lsB.canvas).name === 'Canvas work', JSON.stringify(lsB).slice(0, 300));
const navsAfter = navs; await sleep(9000);
ok('B: it does not keep reloading', navs === navsAfter, `navs ${navsAfter} -> ${navs}`);
ok('B: no console errors', B.errors.length === 0, B.errors.join(' | '));

// ======================================================================= edits and deletes travel between devices
await B.p.evaluate(() => {
  const saves = JSON.parse(localStorage.getItem('circuitdeck:sandbox:saves')).filter((s) => s.name !== 'Fade');
  saves.unshift({ name: 'Added on B', at: 9000, circuit: { v: 1, board: 'esp32', name: 'Added on B', parts: [], wires: [] } });
  localStorage.setItem('circuitdeck:sandbox:saves', JSON.stringify(saves));
  localStorage.setItem('circuitdeck:pi5:done', JSON.stringify(['board', 'blink', 'servo']));
});
const pushed = await until(async () => { const d = await cloudCircuits(uidA); return Object.values(d).some((x) => x.name === 'Added on B') && !Object.values(d).some((x) => x.name === 'Fade'); }, 20000);
ok('B edits (new save + deleted save + progress) reach the cloud within a few seconds, without a reload', !!pushed);
await A.p.evaluate(() => window.CircuitSimSync.syncNow());
const lsA = await A.p.evaluate(() => ({ saves: JSON.parse(localStorage.getItem('circuitdeck:sandbox:saves')).map((s) => s.name).sort(), pi5: localStorage.getItem('circuitdeck:pi5:done') }));
ok('A picks up B\'s new save and the deletion on the next sync (and reloads for progress)', lsA.saves.join() === 'Added on B,Blink' && JSON.parse(lsA.pi5).includes('servo'), JSON.stringify(lsA));

// ======================================================================= sign out keeps local data; another user cannot see it
await A.p.waitForFunction(() => document.querySelector('.cd-user'), null, { timeout: 20000 });
await A.p.click('.cd-user-btn');
await A.p.click('[data-auth="signout"]');
await A.p.waitForFunction(() => !document.getElementById('cd-auth-gate')?.hidden, null, { timeout: 15000 });
ok('A: signing out shows the gate again', true);
ok('A: signing out does not delete local progress or circuits', JSON.parse(await ls(A.p, 'circuitdeck:sandbox:saves')).length === 2 && !!(await ls(A.p, 'circuitdeck:pi5:done')) && (await readCanvasIdb(A.p)).includes('Rover'));

// Bob signs in on a clean device: sees nothing of Alice's data; and the rules block him from her path.
const C = await newDevice();
await C.p.goto(`${BASE}/gallery/`, { waitUntil: 'domcontentloaded' });
await signIn(C.p, 'bob');
await until(async () => (await syncState(C.p)) === 'synced');
const uidC = await C.p.evaluate(() => window.CircuitSimAuth.user().uid);
ok('C: a different account gets a different uid and an empty cloud', uidC !== uidA && Object.keys(await cloudCircuits(uidC)).length === 0 && (await ls(C.p, 'circuitdeck:pi5:done')) === null);
const denied = await C.p.evaluate(async (uid) => {
  const fs = await import('https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js');
  const app = (await import('https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js')).getApp();
  const db = fs.getFirestore(app);
  const res = {};
  try { await fs.getDocs(fs.collection(db, 'users', uid, 'circuits')); res.list = 'allowed'; } catch (e) { res.list = e.code; }
  try { await fs.getDoc(fs.doc(db, 'users', uid)); res.get = 'allowed'; } catch (e) { res.get = e.code; }
  try { await fs.setDoc(fs.doc(db, 'users', uid), { v: 1, updatedAt: fs.serverTimestamp() }); res.set = 'allowed'; } catch (e) { res.set = e.code; }
  return res;
}, uidA);
ok('C: another signed-in user is denied by the rules (list, get, set on Alice\'s path)', denied.list === 'permission-denied' && denied.get === 'permission-denied' && denied.set === 'permission-denied', JSON.stringify(denied));
ok('C: no console errors besides expected permission denials', C.errors.every((e) => /permission|Missing or insufficient/i.test(e)), C.errors.join(' | '));

// ======================================================================= offline: local editing keeps working, then syncs
const D = await newDevice();
await D.p.goto(`${BASE}/gallery/`, { waitUntil: 'domcontentloaded' });
await signIn(D.p, 'dora');
await until(async () => (await syncState(D.p)) === 'synced');
const uidD = await D.p.evaluate(() => window.CircuitSimAuth.user().uid);
await D.c.setOffline(true);
await D.p.evaluate(() => localStorage.setItem('circuitdeck:sandbox:current', JSON.stringify({ v: 1, board: 'esp32', name: 'Edited offline', parts: [], wires: [] })));
await sleep(8000);
ok('D: offline edits stay in local storage', JSON.parse(await ls(D.p, 'circuitdeck:sandbox:current')).name === 'Edited offline');
await D.c.setOffline(false);
const back = await until(async () => (await cloudCircuits(uidD))['sandbox-current']?.name === 'Edited offline', 40000);
ok('D: the offline edit reaches the cloud after reconnecting', !!back);

for (const x of [A, B, C, D]) await x.c.close();
await b.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
