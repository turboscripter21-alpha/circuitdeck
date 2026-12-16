import { currentUser, startSync, setProfile, signOut, onAccount, snapshot } from '/shared/account.js';
import { decide, ROUTES, learnUrl, testUrl, certificateUrl, verifyUrl, sandboxUrl } from '/shared/routes.js';
import { emptyBoard } from '/shared/learn-progress.js';

const $ = (id) => document.getElementById(id);
const pct = (f) => Math.round((f || 0) * 100) + '%';
const NAMES = { esp32: 'ESP32', pi5: 'Raspberry Pi 5', beginner: 'Beginner', intermediate: 'Intermediate' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function render(s) {
  const p = s.profile; if (!p) return;
  const t = p.track;
  const b = (s.learn.boards && s.learn.boards[t]) || emptyBoard();
  const pass = s.learn.passMark || 0.8;
  $('level-pill').textContent = NAMES[p.level];
  $('track-pill').textContent = NAMES[t];
  const sandboxOpen = p.level === 'intermediate' || s.unlocked;
  const prim = $('primary');
  if (p.level === 'intermediate') { prim.textContent = 'Open the sandbox'; prim.href = sandboxUrl(t); }
  else { prim.textContent = b.done >= b.total ? 'Take the final test' : 'Continue lessons'; prim.href = b.done >= b.total && !b.certificate ? testUrl(t) : learnUrl(t); }
  $('switch-level').textContent = p.level === 'intermediate' ? 'Switch to Beginner' : 'Switch to Intermediate';
  $('switch-track').textContent = 'Switch to ' + NAMES[t === 'pi5' ? 'esp32' : 'pi5'];
  $('locked').hidden = !(new URLSearchParams(location.search).get('locked') === 'sandbox' && !sandboxOpen);
  // lessons
  $('lessons-num').textContent = b.done + ' / ' + b.total;
  $('lessons-bar').style.width = Math.min(100, (b.done / b.total) * 100) + '%';
  $('lessons-link').href = learnUrl(t);
  $('lessons-link').textContent = b.done ? 'Continue lessons' : 'Start lesson 1';
  // test
  const T = b.test;
  if (!T.attempts) { $('test-num').textContent = '—'; $('test-note').textContent = 'Five small projects. Pass mark ' + pct(pass) + '. Unlocks after the 20 lessons.'; }
  else {
    $('test-num').textContent = pct(T.best);
    $('test-note').textContent = 'Best of ' + T.attempts + ' attempt' + (T.attempts > 1 ? 's' : '') + ' · last ' + pct(T.last) + (T.passed || T.best >= pass ? ' · passed' : ' · pass mark ' + pct(pass));
  }
  const weak = !(T.passed || T.best >= pass) && T.weak.length ? T.weak : [];
  $('weak').innerHTML = weak.length
    ? '<p>Review these lessons, then retry the test:</p><ul>' + weak.map((id) => '<li><a href="' + esc(learnUrl(t) + '&lesson=' + encodeURIComponent(id)) + '">' + esc(id) + '</a></li>').join('') + '</ul><a class="btn" href="' + esc(testUrl(t)) + '">Retry the test</a>'
    : '';
  // certificate
  const c = b.certificate;
  $('cert').innerHTML = c
    ? '<p><b>Earned</b> ' + esc(c.date) + ' · score ' + pct(c.score) + '</p><div class="row"><a class="btn btn--go" href="' + esc(certificateUrl(t)) + '">View certificate</a><a class="btn" href="' + esc(verifyUrl(c.id)) + '">Verify link</a></div>'
    : '<p class="mute">Score ' + pct(pass) + ' or more on the final test to earn your ' + NAMES[t] + ' certificate. It also unlocks the Intermediate sandbox.</p>';
  const sy = $('sync'); sy.textContent = s.cloud === 'ok' ? 'Synced' : s.cloud === 'error' ? 'Saved on this device' : 'Offline';
  sy.dataset.state = s.cloud;
}

async function main() {
  const user = await currentUser();
  const s = user ? await startSync(user) : null;
  const to = decide('dashboard', { signedIn: !!user, profile: s && s.profile, unlocked: s && s.unlocked, here: location.pathname + location.search });
  if (to) return location.replace(to);
  $('who').textContent = user.displayName || user.email || '';
  render(s);
  onAccount(render);
  addEventListener('storage', () => render(snapshot()));
  document.documentElement.classList.remove('cs-guard');
}

$('switch-level').addEventListener('click', async () => {
  const p = snapshot().profile;
  await setProfile({ level: p.level === 'intermediate' ? 'beginner' : 'intermediate' });
});
$('switch-track').addEventListener('click', async () => {
  const p = snapshot().profile;
  await setProfile({ track: p.track === 'pi5' ? 'esp32' : 'pi5' });
});
$('signout').addEventListener('click', async () => { await signOut(); location.replace(ROUTES.LANDING); });

main().catch((e) => { console.error('dashboard', e); document.documentElement.classList.remove('cs-guard'); });
