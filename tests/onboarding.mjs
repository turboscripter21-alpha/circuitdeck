// End-to-end: sign-in, onboarding, dashboard, guards and cross-device Learn sync, with the real
// Firebase SDK against the LOCAL Auth + Firestore emulators (never production), firestore.rules loaded.
//   python3 serve.py 8099 &
//   BASE=http://127.0.0.1:8099 npx -y firebase-tools@latest emulators:exec --only auth,firestore --project circuitsim-app "node tests/onboarding.mjs"
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8099';
const FS = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const [FH, FP] = FS.split(':');
const EMU = JSON.stringify({ auth: 'http://' + AUTH, firestore: { host: FH, port: Number(FP) } });
const SHOT = process.env.SHOT || '';
const b = await chromium.launch({ channel: 'chrome' });
let pass = 0, fail = 0;
const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (!c && i ? ' — ' + i : '')); };
const sub = 'u' + Date.now();

async function device(seed) {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await c.addInitScript(([emu, seed]) => {
    try {
      localStorage.setItem('circuitdeck:firebase-emulator', emu);
      if (seed && !sessionStorage.getItem('seeded')) { localStorage.setItem('cs-learn-progress', seed); sessionStorage.setItem('seeded', '1'); }
    } catch {}
  }, [EMU, seed ? JSON.stringify(seed) : null]);
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  if (process.env.DEBUG) { p.on('console', (m) => console.log('  [console]', m.type(), m.text())); p.on('requestfailed', (r) => console.log('  [reqfail]', r.url(), r.failure()?.errorText)); }
  return { c, p, errors };
}
const path = (p) => { const u = new URL(p.url()); return u.pathname + u.search; };
const waitPath = (p, re) => p.waitForURL((u) => re.test(u.pathname + u.search), { timeout: 20000 }).then(() => true, () => false);
const shown = (p) => p.waitForFunction(() => !document.documentElement.classList.contains('cs-guard'), null, { timeout: 20000 }).then(() => true, () => false);

const progA = { version: 2, passMark: 0.8, boards: { pi5: { total: 20, done: 2, lessons: { 'pi-01': { best: 1, solved: true }, 'pi-02': { best: 0.6, solved: true } }, test: { attempts: 1, best: 0.6, last: 0.6, passed: false, weak: ['pi-02'] }, certificate: null } } };
const progB = { version: 2, passMark: 0.8, boards: { pi5: { total: 20, done: 20, lessons: { 'pi-02': { best: 0.95, solved: true }, 'pi-03': { best: 1, solved: true } }, test: { attempts: 2, best: 0.9, last: 0.9, passed: true, weak: [] }, certificate: { id: 'CS-TEST-1', name: 'Test User', date: '2026-12-16', score: 0.9 } } } };

// 1. signed-out guard
const A = await device(progA);
await A.p.goto(BASE + '/welcome/dashboard/');
ok('signed-out dashboard redirects to sign-in with next', await waitPath(A.p, /^\/welcome\/signin\/\?next=%2Fwelcome%2Fdashboard%2F$/), path(A.p));
ok('sign-in page visible', await shown(A.p));
ok('google + email options', await A.p.locator('#google').isVisible() && await A.p.locator('#email').isVisible());
// 2. new user -> level -> track -> learn
await A.p.evaluate((s) => window.CircuitSimSignin.signInForTest({ sub: s, email: s + '@example.test', name: 'Test User' }), sub);
ok('new user goes to level step', await waitPath(A.p, /^\/welcome\/start\/\?step=level$/), path(A.p));
await shown(A.p);
ok('cs-learn-name set from display name', (await A.p.evaluate(() => localStorage.getItem('cs-learn-name'))) === 'Test User');
await A.p.click('[data-level=beginner]');
ok('track step next', await waitPath(A.p, /^\/welcome\/start\/\?step=track$/), path(A.p));
await shown(A.p);
await A.p.click('[data-track=pi5]');
ok('beginner lands on Learn for pi5', await waitPath(A.p, /^\/welcome\/learn\/\?board=pi5$/), path(A.p));
// 3. dashboard reads progress
await A.p.goto(BASE + '/welcome/dashboard/'); await shown(A.p);
await A.p.waitForFunction(() => document.getElementById('sync').dataset.state === 'ok', null, { timeout: 15000 }).catch(() => {});
ok('dashboard track/level', (await A.p.textContent('#track-pill')) === 'Raspberry Pi 5' && (await A.p.textContent('#level-pill')) === 'Beginner');
ok('dashboard lessons 2/20', (await A.p.textContent('#lessons-num')) === '2 / 20');
ok('dashboard test 60% + weak lesson link', (await A.p.textContent('#test-num')) === '60%' && (await A.p.locator('#weak a[href*="lesson=pi-02"]').count()) === 1);
ok('synced to account', (await A.p.getAttribute('#sync', 'data-state')) === 'ok');
// 4. sandbox locked for beginner
await A.p.goto(BASE + '/sandbox/');
ok('beginner without certificate bounced from sandbox', await waitPath(A.p, /^\/welcome\/dashboard\/\?locked=sandbox$/), path(A.p));
await shown(A.p);
ok('locked notice shown', await A.p.locator('#locked').isVisible());
// 5. second device, returning user, merge
const B = await device(progB);
await B.p.goto(BASE + '/welcome/signin/'); await shown(B.p);
await B.p.evaluate((s) => window.CircuitSimSignin.signInForTest({ sub: s, email: s + '@example.test', name: 'Test User' }), sub);
ok('returning user skips onboarding -> dashboard', await waitPath(B.p, /^\/welcome\/dashboard\/$/), path(B.p));
await shown(B.p);
ok('device B keeps profile from account', (await B.p.textContent('#track-pill')) === 'Raspberry Pi 5');
const mB = await B.p.evaluate(() => JSON.parse(localStorage.getItem('cs-learn-progress')));
const pb = mB.boards.pi5;
ok('merge: best per lesson + union', pb.lessons['pi-01'].best === 1 && pb.lessons['pi-02'].best === 0.95 && !!pb.lessons['pi-03'], JSON.stringify(pb.lessons));
ok('merge: higher attempts, certificate kept', pb.test.attempts === 2 && pb.certificate && pb.certificate.id === 'CS-TEST-1');
ok('cs-intermediate-unlocked set', (await B.p.evaluate(() => localStorage.getItem('cs-intermediate-unlocked'))) === '1');
ok('certificate card + verify link', (await B.p.locator('#cert a[href="/welcome/verify/?id=CS-TEST-1"]').count()) === 1);
// 6. device A pulls the certificate on next load
await A.p.goto(BASE + '/welcome/dashboard/'); await shown(A.p);
ok('device A sees certificate after reload', (await A.p.locator('#cert a[href*="certificate"]').count()) === 1);
await A.p.goto(BASE + '/sandbox/?board=pi5');
await A.p.waitForTimeout(2500);
ok('certificate unlocks sandbox for beginner', path(A.p).startsWith('/sandbox/'), path(A.p));
// 7. live sync of a lesson change
await A.p.evaluate(() => { const p = JSON.parse(localStorage.getItem('cs-learn-progress')); p.boards.pi5.lessons['pi-04'] = { best: 1, solved: true }; localStorage.setItem('cs-learn-progress', JSON.stringify(p)); });
await A.p.waitForTimeout(6500);
await B.p.reload(); await shown(B.p);
ok('lesson change on A reaches B', (await B.p.evaluate(() => !!JSON.parse(localStorage.getItem('cs-learn-progress')).boards.pi5.lessons['pi-04'])));
// 8. switch level / track, Switch to Beginner on sandbox keeps progress
await B.p.click('#switch-level');
await B.p.waitForFunction(() => document.getElementById('level-pill').textContent === 'Intermediate');
ok('switch to Intermediate', true);
await B.p.click('#switch-track');
await B.p.waitForFunction(() => document.getElementById('track-pill').textContent === 'ESP32');
ok('switch track to ESP32', true);
await B.p.click('#switch-track');
await B.p.waitForFunction(() => document.getElementById('track-pill').textContent === 'Raspberry Pi 5');
if (SHOT) await B.p.screenshot({ path: SHOT });
await B.p.goto(BASE + '/sandbox/?board=pi5');
const chip = B.p.locator('#cs-switch-beginner');
ok('Switch to Beginner shown in sandbox', await chip.waitFor({ timeout: 15000 }).then(() => true, () => false), await B.p.evaluate(async () => JSON.stringify({ cls: document.documentElement.className, n: document.querySelectorAll('#cs-switch-beginner').length, g: window.CircuitSimGuard && await window.CircuitSimGuard.guarded.then((r) => ({ ok: r.ok, bypass: r.bypass, offline: r.offline, to: r.to })), snap: window.CircuitSimGuard && window.CircuitSimGuard.snapshot().profile })));
await chip.click();
ok('Switch to Beginner -> Learn', await waitPath(B.p, /^\/welcome\/learn\/\?board=pi5$/), path(B.p));
await B.p.goto(BASE + '/welcome/dashboard/'); await shown(B.p);
ok('level back to Beginner, progress kept', (await B.p.textContent('#level-pill')) === 'Beginner' && (await B.p.evaluate(() => !!JSON.parse(localStorage.getItem('cs-learn-progress')).boards.pi5.lessons['pi-04'])));
// 9. rules: another user cannot read this account
const C = await device(null);
await C.p.goto(BASE + '/welcome/signin/'); await shown(C.p);
await C.p.evaluate(() => window.CircuitSimSignin.signInForTest({ sub: 'other' + Date.now(), email: 'o@example.test', name: 'Other' }));
await waitPath(C.p, /^\/welcome\/start\//);
const denied = await C.p.evaluate(async (victim) => {
  const A = await import('https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js');
  const F = await import('https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js');
  const db = F.getFirestore(A.getApp());
  const r = {};
  try { await F.getDoc(F.doc(db, 'users', victim, 'account', 'main')); r.read = 'allowed'; } catch (e) { r.read = e.code; }
  const me = (await import('https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js')).getAuth(A.getApp()).currentUser.uid;
  try { await F.setDoc(F.doc(db, 'users', me, 'account', 'main'), { v: 1, level: 'wizard', updatedAt: F.serverTimestamp() }); r.bad = 'allowed'; } catch (e) { r.bad = e.code; }
  try { await F.setDoc(F.doc(db, 'users', me, 'account', 'other'), { v: 1, updatedAt: F.serverTimestamp() }); r.other = 'allowed'; } catch (e) { r.other = e.code; }
  return r;
}, await A.p.evaluate(async () => (await import('https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js')).getAuth().currentUser.uid));
ok('rules: other user cannot read', denied.read === 'permission-denied', JSON.stringify(denied));
ok('rules: invalid level rejected', denied.bad === 'permission-denied', JSON.stringify(denied));
ok('rules: only account/main allowed', denied.other === 'permission-denied', JSON.stringify(denied));
// 10. email link sign-in
const E = await device(null);
await E.p.goto(BASE + '/welcome/signin/'); await shown(E.p);
const email = 'mail' + Date.now() + '@example.test';
await E.p.fill('#email', email); await E.p.click('#email-go');
await E.p.waitForFunction(() => /Check /.test(document.getElementById('msg').textContent), null, { timeout: 15000 }).catch(() => {});
ok('email link sent', /Check /.test(await E.p.textContent('#msg')), await E.p.textContent('#msg'));
const codes = await (await fetch('http://' + AUTH + '/emulator/v1/projects/circuitsim-app/oobCodes')).json();
const link = (codes.oobCodes || []).filter((c) => c.email === email).pop();
ok('emulator has the sign-in link', !!link);
if (link) { await E.p.goto(link.oobLink); ok('email link signs in -> onboarding', await waitPath(E.p, /^\/welcome\/start\/\?step=level$/), path(E.p)); }
const errs = [A, B, C, E].flatMap((d) => d.errors);
ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
