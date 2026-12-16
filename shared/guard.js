// Route guard. Add to any page:
//   <script type="module" src="/shared/guard.js?g=learn"></script>
// g = auth | learn | sandbox | dashboard | start | signin   (see decide() in routes.js)
// Pages that add class="cs-guard" on <html> stay hidden until the guard allows them.
// Also starts per-account sync of cs-learn-progress and, for Intermediate users
// on the sandbox, adds the "Switch to Beginner" button.
import { currentUser, startSync, setProfile, snapshot } from './account.js';
import { decide, learnUrl } from './routes.js';

const page = new URL(import.meta.url).searchParams.get('g') || 'auth';
const here = location.pathname + location.search;
const reveal = () => document.documentElement.classList.remove('cs-guard');

// Same local-test bypass as shared/auth-boot.js: automated browsers on localhost
// without the emulator hook skip the guard so the existing app tests still run.
const testBypass = (() => {
  try {
    const h = location.hostname;
    return ['localhost', '127.0.0.1', '[::1]'].includes(h) && navigator.webdriver && !localStorage.getItem('circuitdeck:firebase-emulator');
  } catch { return false; }
})();

export const guarded = (async () => {
  if (testBypass) { reveal(); return { ok: true, bypass: true }; }
  let user = null;
  try { user = await currentUser(); } catch { reveal(); return { ok: true, offline: true }; }   // SDK unreachable: fail open, the page's own gate still applies
  const s = user ? await startSync(user) : null;
  const to = decide(page, { signedIn: !!user, profile: s && s.profile, unlocked: s && s.unlocked, here, edit: false });
  if (to) { location.replace(to); return { ok: false, to }; }
  reveal();
  if (user && page !== 'dashboard') keepSwitch();
  return { ok: true, user };
})();

// "Switch to Beginner" for Intermediate users, kept in step with the account profile.
function keepSwitch() {
  const b = document.createElement('button');
  b.id = 'cs-switch-beginner';
  b.type = 'button';
  b.textContent = 'Switch to Beginner';
  b.title = 'Go to the guided lessons. Your progress is kept.';
  b.style.cssText = 'position:fixed;left:12px;bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483000;font:600 13px/1 system-ui,sans-serif;padding:10px 14px;border-radius:999px;border:1px solid rgba(0,0,0,.25);background:#f4efe4;color:#1b1b1b;box-shadow:0 4px 14px rgba(0,0,0,.18);cursor:pointer';
  b.addEventListener('click', async () => {
    b.disabled = true;
    const p = await setProfile({ level: 'beginner' });
    location.href = learnUrl(p.track);
  });
  const tick = () => {
    const p = snapshot().profile;
    const want = !!(p && p.level === 'intermediate');
    if (want && !b.isConnected) (document.body || document.documentElement).appendChild(b);
    if (!want && b.isConnected) b.remove();
  };
  tick();
  setInterval(tick, 1000);   // the app may rebuild the page, and the level can change in another tab
}

window.CircuitSimGuard = { page, guarded, snapshot };
