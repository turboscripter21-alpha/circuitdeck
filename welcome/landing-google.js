// Landing "Continue with Google" buttons ([data-signin]) open the Firebase
// Google sign-in directly: popup first, redirect only if the popup is blocked.
// Firebase is loaded ahead of time so the popup call happens inside the click
// (no await before it), otherwise browsers block the popup.
// After sign-in the routing is the same as /welcome/signin/: new users (no level
// or track) go to /welcome/start/?step=level, returning users to the dashboard.
import { boot, startSync } from '/shared/account.js';
import { afterSignIn } from '/shared/routes.js';

const ERR = {
  'auth/unauthorized-domain': 'This web address is not on the sign-in allow list yet.',
  'auth/operation-not-allowed': 'Google sign-in is not switched on for this site yet.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/popup-closed-by-user': 'Sign-in was cancelled.',
  'auth/cancelled-popup-request': '',
};
const explain = (e) => (e && e.code in ERR ? ERR[e.code] : 'Sign-in failed (' + ((e && e.code) || 'error') + '). Try again.');

let fb = null;          // { U, auth } once Firebase is loaded
let busy = false;
const buttons = () => [...document.querySelectorAll('[data-signin]')];

function say(text, anchor) {
  const group = (anchor && anchor.closest('.ctas, .cta, .actions')) || anchor || buttons()[0];
  if (!group) return;
  let el = group.parentNode.querySelector(':scope > .cs-landing-msg');
  if (!el) {
    el = document.createElement('p');
    el.className = 'cs-landing-msg';
    el.setAttribute('role', 'status');
    el.style.cssText = 'margin:10px 0 0;font:500 14px/1.4 system-ui,sans-serif;color:#b3261e';
    group.insertAdjacentElement('afterend', el);
  }
  el.textContent = text || '';
  el.hidden = !text;
}

async function go(user) {
  const s = await startSync(user);
  location.assign(afterSignIn(s.profile, null));
}

const ready = boot().then(async (x) => {
  fb = x;
  // Back from a redirect sign-in (only used when the popup was blocked).
  try {
    const r = await x.U.getRedirectResult(x.auth);
    if (r && r.user) await go(r.user);
  } catch (e) { say(explain(e)); }
  return x;
}).catch((e) => { fb = null; console.warn('Firebase did not load', e); });

function onClick(ev) {
  const a = ev.currentTarget;
  if ((a.getAttribute('href') || '').startsWith('/welcome/dashboard/')) return;   // already signed in: open the dashboard
  ev.preventDefault();
  if (busy) return;
  if (!fb) { say('Sign-in is still loading. Tap again in a moment.', a); ready.then(() => {}); return; }
  if (fb.auth.currentUser) { go(fb.auth.currentUser); return; }
  say('', a);
  const p = new fb.U.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  busy = true;
  // Called synchronously from the click so the popup is allowed.
  fb.U.signInWithPopup(fb.auth, p).then(
    (r) => go(r.user),
    async (e) => {
      const code = e && e.code;
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try { await fb.U.signInWithRedirect(fb.auth, p); return; } catch (e2) { say(explain(e2), a); return; }
      }
      say(explain(e), a);
    },
  ).finally(() => { busy = false; });
}

buttons().forEach((a) => a.addEventListener('click', onClick));
window.CircuitSimLandingGoogle = { ready };
