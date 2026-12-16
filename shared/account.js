// Circuit Sim account: sign-in (Google or an emailed sign-in link), the user's
// level/track profile and the Learn progress record, kept per account in
// Firestore at users/{uid}/account/main (see firestore.rules) with
// localStorage as the offline copy. Firebase JS SDK v11 from the official CDN.
import { firebaseConfig } from './firebase-config.js';
import { merge, normalize, hasCertificate, KEY, UNLOCK_KEY, NAME_KEY } from './learn-progress.js';
import { isComplete } from './routes.js';

const V = '11.6.0';
const CDN = (m) => 'https://www.gstatic.com/firebasejs/' + V + '/firebase-' + m + '.js';
const EMU_KEY = 'circuitdeck:firebase-emulator';
const EMAIL_KEY = 'cs-signin-email';
const PROFILE_PREFIX = 'cs-account:';       // + uid -> { level, track, at }
const SYNCED_PREFIX = 'cs-account-synced:'; // + uid -> last learn JSON pushed/pulled
const MAX_LEARN = 40000;                    // chars; keep in step with firestore.rules

const isLocal = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* full or blocked */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
function emulator() {
  if (!isLocal()) return null;
  try { const c = JSON.parse(ls.get(EMU_KEY) || 'null'); return c && c.auth && c.firestore ? c : null; } catch { return null; }
}

let ready = null;
export function boot() {
  if (ready) return ready;
  ready = (async () => {
    const [A, U, F] = await Promise.all([import(CDN('app')), import(CDN('auth')), import(CDN('firestore'))]);
    let app;
    try { app = A.getApp(); } catch { try { app = A.initializeApp(firebaseConfig); } catch { app = A.getApp(); } }
    const auth = U.getAuth(app);
    const db = F.getFirestore(app);
    const emu = emulator();
    if (emu) {
      try { U.connectAuthEmulator(auth, emu.auth, { disableWarnings: true }); } catch { /* already connected */ }
      try { F.connectFirestoreEmulator(db, emu.firestore.host, emu.firestore.port); } catch { /* already connected */ }
    }
    const first = new Promise((res) => { const off = U.onAuthStateChanged(auth, (u) => { off(); res(u); }); });
    return { U, F, auth, db, emu, first };
  })();
  return ready;
}

export async function currentUser() { const { first, auth } = await boot(); await first; return auth.currentUser; }

// ---------------------------------------------------------------- sign-in
export async function signInGoogle() {
  const { U, auth } = await boot();
  const p = new U.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { return (await U.signInWithPopup(auth, p)).user; }
  catch (e) {
    if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) { await U.signInWithRedirect(auth, p); return null; }
    throw e;
  }
}

export async function sendEmailLink(email, next) {
  const { U, auth } = await boot();
  const url = new URL(location.origin + '/welcome/signin/');
  url.searchParams.set('finish', '1');
  if (next) url.searchParams.set('next', next);
  await U.sendSignInLinkToEmail(auth, email, { url: url.href, handleCodeInApp: true });
  ls.set(EMAIL_KEY, email);
}

export async function isEmailLink() { const { U, auth } = await boot(); return U.isSignInWithEmailLink(auth, location.href); }
export const rememberedEmail = () => ls.get(EMAIL_KEY);
export async function finishEmailLink(email) {
  const { U, auth } = await boot();
  const r = await U.signInWithEmailLink(auth, email, location.href);
  ls.del(EMAIL_KEY);
  return r.user;
}

export async function signOut() { const { U, auth } = await boot(); stopSync(); await U.signOut(auth); }

// Emulator-only test hook (localhost + emulator config), same as shared/auth.js.
export async function signInForTest(c) {
  const { U, auth, emu } = await boot();
  if (!emu) throw new Error('emulator hook not enabled');
  const cred = U.GoogleAuthProvider.credential(JSON.stringify({ sub: c.sub, email: c.email, email_verified: true, name: c.name || c.email }));
  return (await U.signInWithCredential(auth, cred)).user;
}

// ---------------------------------------------------------------- account doc
async function cloudRef(uid) { const { F, db } = await boot(); return F.doc(db, 'users', uid, 'account', 'main'); }
async function cloudGet(uid) { const { F } = await boot(); const s = await F.getDoc(await cloudRef(uid)); return s.exists() ? s.data() : null; }
async function cloudPut(uid, patch) {
  const { F } = await boot();
  await F.setDoc(await cloudRef(uid), { v: 1, ...patch, updatedAt: F.serverTimestamp() }, { merge: true });
}

const localProfile = (uid) => { try { return JSON.parse(ls.get(PROFILE_PREFIX + uid) || 'null'); } catch { return null; } };

const state = { uid: null, profile: null, unlocked: false, cloud: 'off', timer: 0, listeners: new Set() };
const emit = () => state.listeners.forEach((f) => { try { f(snapshot()); } catch { /* ignore */ } });
export const snapshot = () => ({ uid: state.uid, profile: state.profile, unlocked: state.unlocked, cloud: state.cloud, learn: normalize(ls.get(KEY)) });
export function onAccount(cb) { state.listeners.add(cb); return () => state.listeners.delete(cb); }

function applyUnlock(learn, cloudUnlocked) {
  const on = ls.get(UNLOCK_KEY) === '1' || !!cloudUnlocked || hasCertificate(learn);
  if (on) ls.set(UNLOCK_KEY, '1');
  state.unlocked = on;
  return on;
}

async function pushLearn(force = false) {
  const uid = state.uid; if (!uid) return;
  const raw = ls.get(KEY);
  const learn = normalize(raw);
  const unlocked = applyUnlock(learn, false);
  const json = JSON.stringify(learn);
  if (!force && json === ls.get(SYNCED_PREFIX + uid)) return;
  if (json.length > MAX_LEARN) { state.cloud = 'error'; emit(); return; }
  try { await cloudPut(uid, { learn: json, learnAt: Date.now(), unlocked }); ls.set(SYNCED_PREFIX + uid, json); state.cloud = 'ok'; }
  catch { state.cloud = 'error'; }
  emit();
}

// Start (or restart) sync for the signed-in user. Resolves once the first pull/merge is done.
export async function startSync(user) {
  stopSync();
  state.uid = user.uid;
  if (user.displayName) ls.set(NAME_KEY, user.displayName);
  let cloud = null;
  try { cloud = await cloudGet(user.uid); state.cloud = 'ok'; } catch { state.cloud = 'error'; }
  // profile: the newer of this device and the account wins
  const lp = localProfile(user.uid);
  const cp = cloud && cloud.level ? { level: cloud.level, track: cloud.track, at: cloud.profileAt || 0 } : null;
  state.profile = (lp && (!cp || (lp.at || 0) > (cp.at || 0))) ? lp : (cp || lp || null);
  if (state.profile) ls.set(PROFILE_PREFIX + user.uid, JSON.stringify(state.profile));
  // learn: merge this device with the account copy
  const hadLocal = ls.get(KEY) != null;
  const merged = merge(ls.get(KEY), cloud && cloud.learn);
  const json = JSON.stringify(merged);
  if (hadLocal || (cloud && cloud.learn)) ls.set(KEY, json);
  applyUnlock(merged, cloud && cloud.unlocked);
  if (state.cloud === 'ok') {
    const patch = {};
    if (state.profile && lp === state.profile && isComplete(lp)) Object.assign(patch, { level: lp.level, track: lp.track, profileAt: lp.at || Date.now() });
    if (!cloud || cloud.learn !== json || !!cloud.unlocked !== state.unlocked) Object.assign(patch, { learn: json, learnAt: Date.now(), unlocked: state.unlocked });
    if (Object.keys(patch).length) { try { await cloudPut(user.uid, patch); } catch { state.cloud = 'error'; } }
    ls.set(SYNCED_PREFIX + user.uid, json);
  }
  // keep syncing: other tabs (storage event), the Learn module, a light poll, and page hide
  const onStorage = (e) => { if (e.key === KEY || e.key === UNLOCK_KEY) pushLearn(); };
  addEventListener('storage', onStorage);
  const onHide = () => { if (document.visibilityState === 'hidden') pushLearn(); };
  document.addEventListener('visibilitychange', onHide);
  state.timer = setInterval(() => pushLearn(), 5000);
  state.off = () => { removeEventListener('storage', onStorage); document.removeEventListener('visibilitychange', onHide); };
  import('/welcome/learn/progress.js').then((m) => { if (m && typeof m.onProgress === 'function') m.onProgress(() => pushLearn()); }).catch(() => { /* Learn module not deployed here */ });
  emit();
  return snapshot();
}

export function stopSync() {
  clearInterval(state.timer); state.timer = 0;
  if (state.off) { state.off(); state.off = null; }
  state.uid = null; state.profile = null; state.cloud = 'off';
}

export async function syncNow() { return pushLearn(true); }

// Save level and/or track for the signed-in user (keeps all Learn progress).
export async function setProfile(patch) {
  if (!state.uid) throw new Error('not signed in');
  const p = { ...(state.profile || {}), ...patch, at: Date.now() };
  state.profile = p;
  ls.set(PROFILE_PREFIX + state.uid, JSON.stringify(p));
  try {
    const out = { profileAt: p.at };
    if (p.level) out.level = p.level;
    if (p.track) out.track = p.track;
    await cloudPut(state.uid, out); state.cloud = 'ok';
  } catch { state.cloud = 'error'; }
  emit();
  return p;
}

export function theme() {
  const t = ls.get('cs-landing-theme');
  return ['cream', 'green', 'black'].includes(t) ? t : 'cream';
}
