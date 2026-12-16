import { boot, currentUser, signInGoogle, sendEmailLink, isEmailLink, rememberedEmail, finishEmailLink, startSync, signInForTest } from '/shared/account.js';
import { afterSignIn, safeNext } from '/shared/routes.js';

const q = new URLSearchParams(location.search);
const next = safeNext(q.get('next'));
const $ = (id) => document.getElementById(id);
const msg = (t, err = false) => { $('msg').textContent = t || ''; $('msg').classList.toggle('err', !!err); };
const busy = (on) => { $('google').disabled = on; $('email-go').disabled = on; };

const ERR = {
  'auth/operation-not-allowed': 'Email sign-in is not switched on for this site yet. Use Google for now.',
  'auth/unauthorized-domain': 'This web address is not on the sign-in allow list yet.',
  'auth/unauthorized-continue-uri': 'This web address is not on the sign-in allow list yet.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/invalid-action-code': 'That sign-in link has expired or was already used. Ask for a new one.',
  'auth/expired-action-code': 'That sign-in link has expired. Ask for a new one.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/quota-exceeded': 'Too many sign-in emails today. Try Google, or try again tomorrow.',
};
const explain = (e) => (e && e.code in ERR ? ERR[e.code] : 'Sign-in failed (' + ((e && e.code) || 'error') + '). Try again.');

async function go(user) {
  const s = await startSync(user);
  location.replace(afterSignIn(s.profile, next));
}

async function main() {
  await boot();
  if (await isEmailLink()) {
    const email = rememberedEmail();
    if (email) {
      msg('Signing you in…');
      try { return go(await finishEmailLink(email)); } catch (e) { msg(explain(e), true); }
    } else {
      $('email-label').textContent = 'Opened the link on another device? Type the same email to finish signing in.';
      $('email-go').textContent = 'Finish signing in';
      $('email-form').dataset.mode = 'finish';
    }
  }
  const u = await currentUser();
  if (u) return go(u);
  document.documentElement.classList.remove('cs-guard');
}

$('google').addEventListener('click', async () => {
  busy(true); msg('');
  try { const u = await signInGoogle(); if (u) await go(u); } catch (e) { msg(explain(e), true); }
  busy(false);
});

$('email-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const email = $('email').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg('Type a valid email address.', true); return; }
  busy(true); msg('');
  try {
    if ($('email-form').dataset.mode === 'finish') { await go(await finishEmailLink(email)); return; }
    await sendEmailLink(email, next);
    msg('Check ' + email + ' for the sign-in link (also your spam folder). Open it on this device.');
  } catch (e) { msg(explain(e), true); }
  busy(false);
});

window.CircuitSimSignin = { signInForTest: async (c) => go(await signInForTest(c)) };
main().catch((e) => { document.documentElement.classList.remove('cs-guard'); msg(explain(e), true); });
