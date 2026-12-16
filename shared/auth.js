// Circuit Sim authentication. Google sign-in first, with a slot on the
// sign-in screen for a later email + OTP / email-link provider.
// Firebase JS SDK v11, modular, loaded from the official CDN (no bundler).
// Once someone is signed in, shared/sync.js keeps their learning progress and
// saved circuits in Firestore (users/{uid}); see firestore.rules.

import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';

const FIREBASE_APP = 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
const FIREBASE_AUTH = 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';

async function loadFirebase() {
  const [appMod, authMod] = await Promise.all([import(FIREBASE_APP), import(FIREBASE_AUTH)]);
  return {
    initializeApp: appMod.initializeApp,
    getAuth: authMod.getAuth,
    GoogleAuthProvider: authMod.GoogleAuthProvider,
    signInWithPopup: authMod.signInWithPopup,
    signInWithRedirect: authMod.signInWithRedirect,
    getRedirectResult: authMod.getRedirectResult,
    onAuthStateChanged: authMod.onAuthStateChanged,
    signOut: authMod.signOut,
    signInWithCredential: authMod.signInWithCredential,
    connectAuthEmulator: authMod.connectAuthEmulator,
  };
}

// Test hook, honoured on localhost only: point the SDKs at the local Firebase
// emulators. localStorage['circuitdeck:firebase-emulator'] =
//   '{"auth":"http://127.0.0.1:9099","firestore":{"host":"127.0.0.1","port":8080}}'
const EMU_KEY = 'circuitdeck:firebase-emulator';
function emulatorConfig() {
  if (!isLocal()) return null;
  try { const c = JSON.parse(localStorage.getItem(EMU_KEY) || 'null'); return c && c.auth && c.firestore ? c : null; } catch { return null; }
}

const BYPASS_KEY = 'circuitdeck:local-bypass';
const FORCE_KEY = 'circuitdeck:auth-gate';
const NOTICE = '[Circuit Sim] Firebase is not configured yet. Paste the web-app keys into /shared/firebase-config.js. Sign-in stays off until then.';

const LOGO = `<svg class="cd-auth-logo" viewBox="0 0 88 70" aria-hidden="true">
  <g>
    <path class="waves" d="M32 15h24a9 9 0 0 1 9 9v22a9 9 0 0 1-9 9H32a9 9 0 0 1-9-9V24a9 9 0 0 1 9-9zM6 27h7M6 43h7M75 27h7M75 43h7"/>
    <circle class="dot" cx="44" cy="35" r="6.5"/>
  </g>
</svg>`;

const GOOGLE_ICON = `<svg viewBox="0 0 18 18" aria-hidden="true">
  <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84A4.13 4.13 0 0 1 12 13.4v2.26h3.16c1.85-1.7 2.48-4.2 2.48-6.46z"/>
  <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-3.16-2.26c-.88.6-2 0.96-2.8.96-2.15 0-3.97-1.45-4.62-3.4H1.1v2.33A8.99 8.99 0 0 0 9 18z"/>
  <path fill="#FBBC05" d="M4.38 10.12A5.4 5.4 0 0 1 4.1 9c0-.39.07-.76.18-1.12V5.55H1.1A9 9 0 0 0 0 9c0 1.45.35 2.82 1.1 4.03l3.28-2.91z"/>
  <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.34l2.58-2.58C13.46.89 11.43 0 9 0A8.99 8.99 0 0 0 1.1 5.55l3.28 2.33C5.03 5.03 6.85 3.58 9 3.58z"/>
</svg>`;

const isLocal = () => {
  const h = location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
};

// Read once, at load: a page script (the gallery filters) may rewrite the query string later,
// and the signed-out check below only runs after the Firebase SDK has loaded.
const FORCED = (() => {
  try {
    return /(?:^|[?&])auth=force(?:&|$)/.test(location.search)
      || localStorage.getItem(FORCE_KEY) === 'force';
  } catch {
    return false;
  }
})();
const isForced = () => FORCED;

const hasLocalBypass = () => {
  try { return sessionStorage.getItem(BYPASS_KEY) === '1'; } catch { return false; }
};

const isMobile = () => {
  try {
    return matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  } catch {
    return false;
  }
};

const configured = isFirebaseConfigured();
let fb = null;
let auth = null;
let app = null;
let emu = null;
let syncMod = null;
let syncUid = null;
let currentUser = null;
let bypassed = false;

function setOk(on) {
  document.documentElement.classList.toggle('cd-auth-ok', !!on);
}

function showGate() {
  setOk(false);
  const gate = ensureGate();
  gate.hidden = false;
}

function hideGate() {
  const gate = document.getElementById('cd-auth-gate');
  if (gate) gate.hidden = true;
  setOk(true);
}

function setError(msg) {
  const el = document.querySelector('#cd-auth-gate .cd-auth-err');
  if (!el) return;
  el.textContent = msg || '';
  el.hidden = !msg;
}

function ensureGate() {
  let gate = document.getElementById('cd-auth-gate');
  if (gate) return gate;
  gate = document.createElement('div');
  gate.id = 'cd-auth-gate';
  gate.setAttribute('role', 'dialog');
  gate.setAttribute('aria-modal', 'true');
  gate.setAttribute('aria-labelledby', 'cd-auth-title');
  const dev = !configured
    ? `<p class="cd-auth-dev" data-auth-dev>
        Firebase is not configured yet, so Google sign-in is turned off.
        Paste the web-app keys into <code>shared/firebase-config.js</code>
        and enable the Google provider in the Firebase console.
      </p>
      ${isLocal() ? '<button type="button" class="cd-auth-bypass" data-auth="bypass">Continue without signing in (this computer only)</button>' : ''}`
    : '';
  gate.innerHTML = `
    <div class="cd-auth-card">
      ${LOGO}
      <h1 id="cd-auth-title">Circuit <span>Sim</span></h1>
      <p class="cd-auth-lead">Sign in to use the project tracks, the sandbox and the canvas.</p>
      <div class="cd-auth-providers" data-auth-providers>
        <button type="button" class="cd-auth-google" data-auth="google"${configured ? '' : ' disabled'}>
          ${GOOGLE_ICON}
          <span>Continue with Google</span>
        </button>
        <!-- A later email + OTP / email-link provider should be added in this list. -->
      </div>
      ${dev}
      <p class="cd-auth-err" role="alert" hidden></p>
    </div>`;
  const mount = () => {
    if (!document.body) return document.addEventListener('DOMContentLoaded', () => document.body.appendChild(gate), { once: true });
    document.body.appendChild(gate);
  };
  mount();
  gate.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-auth]');
    if (!btn) return;
    const act = btn.getAttribute('data-auth');
    if (act === 'google') startGoogle(btn);
    else if (act === 'bypass') applyBypass();
  });
  return gate;
}

function applyBypass() {
  if (!isLocal()) return;
  try { sessionStorage.setItem(BYPASS_KEY, '1'); } catch {}
  bypassed = true;
  hideGate();
  renderUser(null);
}

async function startGoogle(btn) {
  setError('');
  const errEl = document.querySelector('#cd-auth-gate .cd-auth-err');
  if (errEl) errEl.hidden = true;
  if (!auth) {
    setError('Firebase is not configured yet.');
    if (errEl) errEl.hidden = false;
    return;
  }
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  if (btn) btn.disabled = true;
  try {
    // Popup on phones too: the redirect flow through authDomain (firebaseapp.com)
    // loses the result on mobile Chrome (third-party storage partitioning).
    await fb.signInWithPopup(auth, provider);
  } catch (err) {
    const code = err && err.code;
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      try {
        await fb.signInWithRedirect(auth, provider);
        return;
      } catch (err2) {
        setError(messageFor(err2));
      }
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      // The visitor closed the popup; stay on the sign-in screen.
    } else {
      setError(messageFor(err));
    }
  } finally {
    if (btn) btn.disabled = !configured;
  }
}

function messageFor(err) {
  const code = err && err.code;
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorised in the Firebase console. Add it under Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'The Google provider is not enabled yet. Turn it on under Authentication → Sign-in method.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Check your connection and try again.';
  }
  return (err && err.message) ? String(err.message).replace(/^Firebase:\s*/, '') : 'Sign-in failed. Try again.';
}

function renderUser(user) {
  document.querySelectorAll('.cd-user').forEach((el) => el.remove());
  if (!user) return;
  const chip = document.createElement('div');
  chip.className = 'cd-user';
  const name = (user.displayName || user.email || 'Signed in').trim();
  const initial = (name.replace(/[^A-Za-z0-9]/g, ' ').trim()[0] || '?').toUpperCase();
  const photo = user.photoURL
    ? `<img class="cd-user-av" alt="" referrerpolicy="no-referrer" src="${user.photoURL.replace(/"/g, '')}">`
    : `<span class="cd-user-fallback" aria-hidden="true">${initial}</span>`;
  chip.innerHTML = `
    <button type="button" class="cd-user-btn" aria-haspopup="menu" aria-expanded="false" title="${name.replace(/"/g, '&quot;')}">
      ${photo}
      <span class="cd-user-name">${escapeHtml(name)}</span>
    </button>
    <div class="cd-user-menu" hidden role="menu">
      <div class="cd-user-sync" role="status" aria-live="polite" data-sync></div>
      <button type="button" data-auth="signout" role="menuitem">Sign out</button>
    </div>`;
  const btn = chip.querySelector('.cd-user-btn');
  const menu = chip.querySelector('.cd-user-menu');
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });
  menu.querySelector('[data-auth="signout"]').addEventListener('click', () => {
    close();
    doSignOut();
  });
  const onDoc = (e) => { if (!chip.contains(e.target)) close(); };
  document.addEventListener('click', onDoc);
  // Drop a previous document listener when the chip is replaced.
  const prev = renderUser._onDoc;
  if (prev) document.removeEventListener('click', prev);
  renderUser._onDoc = onDoc;
  placeChip(chip);
  paintSync(syncMod ? syncMod.syncStatus() : { state: 'off' });
}

const SYNC_TEXT = {
  syncing: 'Syncing your progress…',
  synced: 'Progress and circuits synced',
  offline: 'Offline: will sync when you are back',
  error: 'Sync problem: your data is still safe on this device',
};
function paintSync(s) {
  document.querySelectorAll('[data-sync]').forEach((el) => {
    el.textContent = SYNC_TEXT[s.state] || '';
    el.hidden = !SYNC_TEXT[s.state];
    el.setAttribute('data-state', s.state || 'off');
    if (s.message) el.title = s.message; else el.removeAttribute('title');
  });
  document.querySelectorAll('.cd-user').forEach((el) => el.setAttribute('data-sync-state', s.state || 'off'));
}
window.addEventListener('circuitsim:sync', (e) => paintSync(e.detail || { state: 'off' }));

async function beginSync(user) {
  if (syncUid === user.uid) return;
  syncUid = user.uid;
  try {
    const [sync, { createFirestoreBackend }] = await Promise.all([import('./sync.js'), import('./sync-firestore.js')]);
    syncMod = sync;
    window.CircuitSimSync = { status: sync.syncStatus, syncNow: sync.syncNow, flush: sync.flushSync };
    if (syncUid !== user.uid) return;
    await sync.startSync({ uid: user.uid, makeBackend: () => createFirestoreBackend(app, emu && emu.firestore) });
  } catch (err) {
    console.warn('[Circuit Sim] cloud sync could not start:', err);
    paintSync({ state: 'error', message: String(err && err.message || err) });
  }
}

function endSync() {
  syncUid = null;
  if (syncMod) syncMod.stopSync();
}

function placeChip(chip) {
  const chrome = document.querySelector('.cd-chrome');
  if (chrome) {
    chrome.appendChild(chip);
    window.dispatchEvent(new Event('resize'));
    return;
  }
  // 404 (and any page without the track bar): float the chip in the corner.
  const host = document.createElement('div');
  host.className = 'cd-user-float';
  host.appendChild(chip);
  const add = () => document.body.appendChild(host);
  if (document.body) add();
  else document.addEventListener('DOMContentLoaded', add, { once: true });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

async function doSignOut() {
  try { sessionStorage.removeItem(BYPASS_KEY); } catch {}
  bypassed = false;
  if (syncMod && currentUser) {
    // Send any last local changes before the session ends (never blocks sign-out for long).
    try { await Promise.race([syncMod.flushSync(), new Promise((r) => setTimeout(r, 4000))]); } catch {}
  }
  currentUser = null;
  if (auth && fb) {
    try { await fb.signOut(auth); } catch {}
  } else {
    showGate();
    renderUser(null);
  }
}

function onUser(user) {
  currentUser = user;
  if (user) {
    try { sessionStorage.removeItem(BYPASS_KEY); } catch {}
    bypassed = false;
    hideGate();
    renderUser(user);
    beginSync(user);
    return;
  }
  endSync();
  // No Firebase user. A localhost bypass (human or Playwright) may still be in effect.
  if (isLocal() && hasLocalBypass()) {
    bypassed = true;
    hideGate();
    renderUser(null);
    return;
  }
  if (isLocal() && navigator.webdriver && !isForced()) {
    bypassed = true;
    hideGate();
    renderUser(null);
    return;
  }
  showGate();
  renderUser(null);
}

async function start() {
  if (!configured) {
    console.warn(NOTICE);
    if (isLocal() && (hasLocalBypass() || (navigator.webdriver && !isForced()))) {
      bypassed = true;
      hideGate();
    } else {
      showGate();
    }
    return;
  }

  // Automated browsers on localhost (the offline test suite) are bypassed anyway, so do not
  // fetch the SDK for them. ?auth=force and the emulator hook still load it.
  if (isLocal() && navigator.webdriver && !isForced() && !emulatorConfig()) {
    bypassed = true;
    hideGate();
    return;
  }
  try {
    fb = await loadFirebase();
  } catch (err) {
    console.warn('[Circuit Sim] could not load the sign-in service:', err);
    if (isLocal() && (hasLocalBypass() || (navigator.webdriver && !isForced()))) { bypassed = true; hideGate(); return; }
    showGate();
    document.querySelectorAll('#cd-auth-gate [data-auth="google"]').forEach((b) => { b.disabled = true; });
    setError('Could not load the sign-in service. Check your connection and reload the page.');
    return;
  }
  app = fb.initializeApp(firebaseConfig);
  auth = fb.getAuth(app);
  emu = emulatorConfig();
  if (emu) fb.connectAuthEmulator(auth, emu.auth, { disableWarnings: true });

  try { await fb.getRedirectResult(auth); } catch (err) {
    showGate();
    setError(messageFor(err));
  }

  fb.onAuthStateChanged(auth, onUser);
}

window.CircuitSimAuth = {
  isConfigured: () => configured,
  isLocal,
  user: () => currentUser,
  bypassed: () => bypassed,
  signOut: doSignOut,
  // Only with the localhost emulator hook above: sign in as a fake Google user.
  async signInForTest(claims) {
    if (!emu || !fb) throw new Error('emulator hook not enabled');
    const cred = fb.GoogleAuthProvider.credential(JSON.stringify({ sub: claims.sub, email: claims.email, email_verified: true, name: claims.name || claims.email }));
    return fb.signInWithCredential(auth, cred);
  },
};

start();
