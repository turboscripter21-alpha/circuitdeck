// Unit tests for routes.js (guards) and learn-progress.js (merge). Run: node tests/onboarding-unit.mjs
import { ROUTES, decide, afterSignIn, safeNext, firstStop, learnUrl, sandboxUrl } from '../shared/routes.js';
import { merge, normalize, hasCertificate, emptyProgress } from '../shared/learn-progress.js';
let pass = 0, fail = 0;
const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (!c && i ? ' — ' + i : '')); };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' != ' + JSON.stringify(b));
const B = { level: 'beginner', track: 'pi5' }, I = { level: 'intermediate', track: 'esp32' };

// guards
eq('signed-out dashboard -> signin with next', decide('dashboard', { signedIn: false, here: '/welcome/dashboard/' }), '/welcome/signin/?next=%2Fwelcome%2Fdashboard%2F');
eq('signed-out sandbox -> signin', decide('sandbox', { signedIn: false, here: '/sandbox/' }), '/welcome/signin/?next=%2Fsandbox%2F');
eq('signed-out learn -> signin keeps query', decide('learn', { signedIn: false, here: '/welcome/learn/?board=pi5' }), '/welcome/signin/?next=%2Fwelcome%2Flearn%2F%3Fboard%3Dpi5');
eq('new user dashboard -> level step', decide('dashboard', { signedIn: true, profile: null }), ROUTES.START_LEVEL);
eq('level only -> level step', decide('learn', { signedIn: true, profile: { level: 'beginner' } }), ROUTES.START_LEVEL);
eq('complete user on start -> dashboard', decide('start', { signedIn: true, profile: B }), ROUTES.DASHBOARD);
eq('complete user on start edit stays', decide('start', { signedIn: true, profile: B, edit: true }), null);
eq('new user on start stays', decide('start', { signedIn: true, profile: null }), null);
eq('beginner locked out of sandbox', decide('sandbox', { signedIn: true, profile: B, unlocked: false }), '/welcome/dashboard/?locked=sandbox');
eq('beginner with certificate in sandbox', decide('sandbox', { signedIn: true, profile: B, unlocked: true }), null);
eq('intermediate in sandbox', decide('sandbox', { signedIn: true, profile: I, unlocked: false }), null);
eq('intermediate may open lessons', decide('learn', { signedIn: true, profile: I }), null);
eq('dashboard ok', decide('dashboard', { signedIn: true, profile: B }), null);
eq('signin while signed in (returning) -> dashboard', decide('signin', { signedIn: true, profile: B }), ROUTES.DASHBOARD);
eq('signin while signed in (new) -> level', decide('signin', { signedIn: true, profile: null }), ROUTES.START_LEVEL);
eq('signin signed-out stays', decide('signin', { signedIn: false }), null);
eq('afterSignIn honours safe next', afterSignIn(B, '/welcome/learn/?board=pi5'), '/welcome/learn/?board=pi5');
eq('afterSignIn new user ignores next', afterSignIn(null, '/sandbox/'), ROUTES.START_LEVEL);
eq('safeNext blocks //evil', safeNext('//evil.com'), null);
eq('safeNext blocks absolute', safeNext('https://evil.com/'), null);
eq('safeNext blocks backslash', safeNext('/\\evil.com'), null);
eq('safeNext blocks signin loop', safeNext('/welcome/signin/?x'), null);
eq('beginner first stop = learn', firstStop(B), '/welcome/learn/?board=pi5');
eq('intermediate first stop = sandbox', firstStop(I), '/sandbox/?board=esp32');
eq('learnUrl bad board -> esp32', learnUrl('x'), '/welcome/learn/?board=esp32');
eq('sandboxUrl pi5', sandboxUrl('pi5'), '/sandbox/?board=pi5');

// progress merge
const A = { version: 2, passMark: 0.8, boards: { esp32: { total: 20, done: 2, lessons: { l1: { best: 1, solved: true }, l2: { best: 0.5, solved: true }, l3: { best: 0.4, solved: false } }, test: { attempts: 1, best: 0.6, last: 0.6, passed: false, weak: ['l3'] }, certificate: null } } };
const Bd = { version: 2, passMark: 0.8, boards: { esp32: { total: 20, done: 1, lessons: { l2: { best: 0.9, solved: true }, l4: { best: 1, solved: true } }, test: { attempts: 3, best: 0.85, last: 0.85, passed: true, weak: [] }, certificate: { id: 'C1', name: 'T', date: '2026-12-16', score: 0.85 } }, pi5: { total: 20, done: 1, lessons: { p1: { best: 1, solved: true } } } } };
const m = merge(A, Bd);
eq('lesson best = max', m.boards.esp32.lessons.l2, { best: 0.9, solved: true });
eq('lessons union', Object.keys(m.boards.esp32.lessons).sort(), ['l1', 'l2', 'l3', 'l4']);
eq('done = solved count', m.boards.esp32.done, 3);
eq('attempts = max', m.boards.esp32.test.attempts, 3);
eq('test best = max', m.boards.esp32.test.best, 0.85);
eq('last/weak from side with more attempts', [m.boards.esp32.test.last, m.boards.esp32.test.weak], [0.85, []]);
eq('passed sticks', m.boards.esp32.test.passed, true);
eq('certificate kept', m.boards.esp32.certificate && m.boards.esp32.certificate.id, 'C1');
eq('certificate kept when other side null (order)', merge(Bd, A).boards.esp32.certificate.id, 'C1');
eq('other board kept', m.boards.pi5.done, 1);
ok('hasCertificate', hasCertificate(m) && !hasCertificate(A));
eq('merge is symmetric for lessons', merge(A, Bd).boards.esp32.lessons, merge(Bd, A).boards.esp32.lessons);
eq('missing key -> empty', normalize(null), emptyProgress());
eq('garbage json -> empty', normalize('{oops'), emptyProgress());
ok('scores clamped', normalize({ boards: { esp32: { lessons: { a: { best: 7, solved: 1 } } } } }).boards.esp32.lessons.a.best === 1);
ok('merged fits rules size', JSON.stringify(m).length < 40000);
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
