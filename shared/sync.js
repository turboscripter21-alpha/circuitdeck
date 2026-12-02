// Circuit Sim cloud sync: learning progress and saved sandbox / canvas circuits.
//
// This file has NO Firebase imports. It is a three-way reconcile between
//   local   (localStorage + the canvas IndexedDB the app already uses),
//   remote  (Firestore, through the small backend in sync-firestore.js), and
//   base    (what the two agreed on at the last sync, kept per user in localStorage).
// The app's own modules are not touched: sync only reads and writes the same
// storage keys the app already uses, so the 3D scenes and the editors are unaffected.
//
// Data model (see firestore.rules):
//   users/{uid}                     progress: { esp32|pi5|tinyml|sandbox|canvas: { raw, at } }
//   users/{uid}/circuits/{cid}      cid = '<sandbox|canvas>-current' or '<kind>-<20 hex of name hash>'
//
// Rules of the road:
//   * Local data is never deleted by signing in or out, only by an explicit delete
//     in the app (a deleted save is deleted in the cloud too).
//   * First sign-in on a device is a migration: progress is unioned, saves are merged
//     (newest wins per name) and the working circuit that differs is kept as a save
//     named "<name> (cloud copy)" rather than being overwritten.
//   * After a page load has pulled new data, the page reloads once so the app
//     (which read its storage at startup) shows it. Live remote changes are never
//     applied under a running editor.

export const TRACKS = {
  esp32: 'learn-esp32:done',
  pi5: 'circuitdeck:pi5:done',
  tinyml: 'circuitdeck:tinyml:done',
  sandbox: 'circuitdeck:sandbox:done',
  canvas: 'circuitdeck:canvas:done',
};
const LS_KEYS = {
  sandbox: { cur: 'circuitdeck:sandbox:current', saves: 'circuitdeck:sandbox:saves' },
  canvas: { cur: 'circuitdeck:canvas:current', saves: 'circuitdeck:canvas:saves' },
};
export const KINDS = ['sandbox', 'canvas'];
export const MAX_DATA = 900000;       // chars; keep in step with firestore.rules
export const MAX_RAW = 4000;          // chars; keep in step with firestore.rules
const MAX_NAME = 60;
const SANDBOX_MAX_SAVES = 30;
const CANVAS_MAX_SAVES_LS = 50;

// ---------------------------------------------------------------- hashing
export function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
export const hashOf = (s) => `${cyrb53(s).toString(36)}.${s.length}`;
// Stable, device-independent id for a named save: 20 lowercase hex chars.
export function saveId(kind, name) {
  const a = cyrb53(name, 1).toString(16).padStart(14, '0');
  const b = cyrb53(name, 2).toString(16).padStart(14, '0');
  return `${kind}-${(a + b).slice(0, 20)}`;
}
const kindOf = (cid) => (cid.startsWith('sandbox-') ? 'sandbox' : 'canvas');
const isCurrent = (cid) => cid.endsWith('-current');
const clampName = (n) => String(n || '').replace(/[<>]/g, '').trim().slice(0, MAX_NAME) || 'Untitled';

export function normProgress(raw) {
  try {
    const a = JSON.parse(raw ?? '[]');
    if (!Array.isArray(a)) return '[]';
    return JSON.stringify([...new Set(a.filter((x) => typeof x === 'string' && x && x.length <= 60))].sort());
  } catch { return '[]'; }
}
const unionProgress = (a, b) => normProgress(JSON.stringify([...JSON.parse(a), ...JSON.parse(b)]));

// ---------------------------------------------------------------- local storage adapter (browser)
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const lsArr = (k) => { try { const a = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

let canvasDb = null;
function openCanvasDb() {
  if (!('indexedDB' in globalThis)) return Promise.resolve(null);
  return (canvasDb ||= new Promise((res) => {
    try {
      const r = indexedDB.open('circuitdeck-canvas', 1);
      // Same schema as src/canvas/model.js, so whichever opens first creates it.
      r.onupgradeneeded = () => r.result.createObjectStore('saves', { keyPath: 'name' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch { res(null); }
  }));
}
const idb = (d, mode, fn) => new Promise((res, rej) => {
  const t = d.transaction('saves', mode);
  const r = fn(t.objectStore('saves'));
  t.oncomplete = () => res(r?.result);
  t.onerror = () => rej(t.error);
  t.onabort = () => rej(t.error);
});

export function browserLocal() {
  const sandboxSaves = () => lsArr(LS_KEYS.sandbox.saves)
    .filter((s) => s && typeof s.name === 'string' && s.circuit && typeof s.circuit === 'object')
    .map((s) => ({ name: s.name, at: Number(s.at) || 0, json: JSON.stringify(s.circuit) }));
  return {
    getProgress: (track) => lsGet(TRACKS[track]),
    setProgress: (track, raw) => lsSet(TRACKS[track], raw),
    getCurrent: (kind) => lsGet(LS_KEYS[kind].cur),
    setCurrent: (kind, str) => lsSet(LS_KEYS[kind].cur, str),
    async listSaves(kind) {
      if (kind === 'sandbox') return sandboxSaves();
      const d = await openCanvasDb();
      const all = d ? await idb(d, 'readonly', (s) => s.getAll()).catch(() => lsArr(LS_KEYS.canvas.saves)) : lsArr(LS_KEYS.canvas.saves);
      return (all || [])
        .filter((s) => s && typeof s.name === 'string' && s.canvas && typeof s.canvas === 'object')
        .map((s) => ({ name: s.name, at: Number(s.at) || 0, json: JSON.stringify(s.canvas) }));
    },
    async putSave(kind, { name, at, json }) {
      const circuit = JSON.parse(json);
      if (kind === 'sandbox') {
        const list = lsArr(LS_KEYS.sandbox.saves).filter((s) => s && s.name !== name);
        list.push({ name, at, circuit });
        list.sort((a, b) => (b.at || 0) - (a.at || 0));
        if (!lsSet(LS_KEYS.sandbox.saves, JSON.stringify(list.slice(0, SANDBOX_MAX_SAVES)))) throw new Error('storage full');
        return;
      }
      const d = await openCanvasDb();
      if (d) { await idb(d, 'readwrite', (s) => s.put({ name, at, canvas: circuit })); return; }
      const list = lsArr(LS_KEYS.canvas.saves).filter((s) => s && s.name !== name);
      list.unshift({ name, at, canvas: circuit });
      if (!lsSet(LS_KEYS.canvas.saves, JSON.stringify(list.slice(0, CANVAS_MAX_SAVES_LS)))) throw new Error('storage full');
    },
    async deleteSave(kind, name) {
      if (kind === 'sandbox') { lsSet(LS_KEYS.sandbox.saves, JSON.stringify(lsArr(LS_KEYS.sandbox.saves).filter((s) => s && s.name !== name))); return; }
      const d = await openCanvasDb();
      if (d) await idb(d, 'readwrite', (s) => s.delete(name));
      else lsSet(LS_KEYS.canvas.saves, JSON.stringify(lsArr(LS_KEYS.canvas.saves).filter((s) => s && s.name !== name)));
    },
  };
}

// ---------------------------------------------------------------- snapshots
// A snapshot is { items: Map<key, { value, at?, name?, kind?, slot? }> }.
// key is 'p:<track>' for progress and the Firestore circuit id for circuits.
async function snapshotLocal(local) {
  const items = new Map();
  for (const track of Object.keys(TRACKS)) {
    const raw = await local.getProgress(track);
    if (raw != null) items.set(`p:${track}`, { value: normProgress(raw) });
  }
  for (const kind of KINDS) {
    const cur = await local.getCurrent(kind);
    if (cur) {
      let name = 'Current';
      try { name = clampName(JSON.parse(cur).name); } catch { /* keep default */ }
      items.set(`${kind}-current`, { value: cur, name, kind, slot: 'current' });
    }
    for (const s of await local.listSaves(kind)) {
      if (!s.name) continue;
      items.set(saveId(kind, s.name), { value: s.json, name: clampName(s.name), at: s.at, kind, slot: 'save', rawName: s.name });
    }
  }
  return { items };
}
function snapshotRemote(all) {
  const items = new Map();
  for (const [track, t] of Object.entries(all.progress || {})) {
    if (t && typeof t.raw === 'string') items.set(`p:${track}`, { value: normProgress(t.raw), at: Number(t.at) || 0 });
  }
  for (const [cid, c] of Object.entries(all.circuits || {})) {
    if (c && typeof c.data === 'string') items.set(cid, { value: c.data, at: Number(c.at) || 0, name: c.name, kind: c.kind, slot: c.slot });
  }
  return { items, migrated: !!all.migrated };
}

// ---------------------------------------------------------------- the reconcile
// mode 'full': read the cloud, three-way merge, apply pulls and pushes.
// mode 'push': no cloud read; only send what changed locally since the last sync
//              (cheap enough to run every few seconds).
// meta is mutated in place; the caller persists it.
export async function reconcile({ local, backend, uid, meta, mode = 'full', now = Date.now() }) {
  const out = { pulled: [], pushed: [], deletedLocal: [], deletedRemote: [], stashed: [], errors: [], needsReload: false, changed: false };
  meta.base ||= {};
  meta.seen ||= {};
  // Never push blindly before the first full merge: that could overwrite cloud data.
  if (mode === 'push' && !meta.migrated) mode = 'full';
  const L = await snapshotLocal(local);

  // Remember when each local item last changed (for last-write-wins on conflicts).
  for (const [key, it] of L.items) {
    const h = hashOf(it.value);
    if (meta.seen[key]?.h !== h) meta.seen[key] = { h, t: now };
  }

  let R = null;
  if (mode === 'full') R = snapshotRemote(await backend.loadAll(uid));

  const keys = new Set([...L.items.keys(), ...Object.keys(meta.base), ...(R ? R.items.keys() : [])]);
  const ops = [];
  const firstMerge = !meta.migrated;

  for (const key of keys) {
    const isP = key.startsWith('p:');
    const b = meta.base[key];
    const l = L.items.get(key);
    const r = R ? R.items.get(key) : undefined;
    // A progress key the app removed (ESP32 "reset") reads as an empty list, not as "missing".
    const lv = l ? l.value : (isP && b ? '[]' : undefined);
    const lh = lv === undefined ? null : hashOf(lv);
    const bh = b ? b.h : null;
    const lChanged = lh !== bh;

    if (!R) {
      if (!lChanged) continue;
      ops.push(lv === undefined ? { t: 'delRemote', key } : { t: 'push', key, value: lv, it: l });
      continue;
    }
    const rv = r ? r.value : undefined;
    const rh = rv === undefined ? null : hashOf(rv);
    const rChanged = rh !== bh;
    if (!lChanged && !rChanged) continue;
    if (lh === rh) { ops.push({ t: 'agree', key, value: lv }); continue; }
    if (lChanged && !rChanged) { ops.push(lv === undefined ? { t: 'delRemote', key } : { t: 'push', key, value: lv, it: l }); continue; }
    if (!lChanged && rChanged) { ops.push(rv === undefined ? { t: 'delLocal', key, it: l } : { t: 'pull', key, value: rv, it: r }); continue; }

    // Both sides changed since the last sync.
    if (lv === undefined) { ops.push({ t: 'pull', key, value: rv, it: r }); continue; }       // deleted here, edited there: keep the edit
    if (rv === undefined) { ops.push({ t: 'push', key, value: lv, it: l }); continue; }       // edited here, deleted there: keep the edit
    if (isP) {
      if (!b) { const u = unionProgress(lv, rv); ops.push({ t: 'both', key, value: u, it: l }); }
      else if ((meta.seen[key]?.t ?? now) >= (r.at || 0)) ops.push({ t: 'push', key, value: lv, it: l });
      else ops.push({ t: 'pull', key, value: rv, it: r });
      continue;
    }
    if (isCurrent(key) && !b) {
      // First merge on this device and the two working circuits differ: keep the local one
      // as the working circuit and preserve the cloud one as a named save.
      const kind = kindOf(key);
      ops.push({ t: 'stash', kind, from: r });
      ops.push({ t: 'push', key, value: lv, it: l });
      continue;
    }
    const lAt = isCurrent(key) ? (meta.seen[key]?.t ?? now) : (l.at || 0);
    if ((r.at || 0) > lAt) ops.push({ t: 'pull', key, value: rv, it: r });
    else ops.push({ t: 'push', key, value: lv, it: l });
  }

  const setBase = (key, value, at) => { meta.base[key] = { h: hashOf(value), at: at || now }; };
  for (const op of ops) {
    try {
      const { key } = op;
      if (op.t === 'agree') {
        if (op.value === undefined) delete meta.base[key]; else setBase(key, op.value, now);
      } else if (op.t === 'push' || op.t === 'both') {
        if (key.startsWith('p:')) {
          if (op.value.length > MAX_RAW) throw new Error('progress too large');
          const track = key.slice(2);
          await backend.setProgress(uid, track, { raw: op.value, at: now });
          if (op.t === 'both') { await local.setProgress(track, op.value); out.needsReload = true; }
        } else {
          const it = op.it;
          if (op.value.length > MAX_DATA) throw new Error(`${key}: circuit too large to sync (${op.value.length} chars)`);
          const at = it.slot === 'current' ? (meta.seen[key]?.t ?? now) : (it.at || now);
          await backend.setCircuit(uid, key, { kind: it.kind, slot: it.slot, name: it.name, at: Math.round(at), data: op.value });
        }
        setBase(key, op.value, now);
        out.pushed.push(key);
      } else if (op.t === 'delRemote') {
        if (key.startsWith('p:')) await backend.setProgress(uid, key.slice(2), { raw: '[]', at: now });
        else await backend.deleteCircuit(uid, key);
        if (key.startsWith('p:')) setBase(key, '[]', now); else delete meta.base[key];
        out.deletedRemote.push(key);
      } else if (op.t === 'pull') {
        if (key.startsWith('p:')) {
          await local.setProgress(key.slice(2), op.value);
        } else if (isCurrent(key)) {
          await local.setCurrent(kindOf(key), op.value);
        } else {
          const it = op.it;
          await local.putSave(it.kind, { name: it.name, at: it.at || now, json: op.value });
        }
        setBase(key, op.value, op.it?.at);
        out.pulled.push(key);
        if (key.startsWith('p:') || isCurrent(key)) out.needsReload = true;
      } else if (op.t === 'delLocal') {
        const it = op.it;
        if (it && it.slot === 'save') await local.deleteSave(it.kind, it.rawName ?? it.name);
        delete meta.base[key];
        out.deletedLocal.push(key);
      } else if (op.t === 'stash') {
        const name = `${clampName(op.from.name).slice(0, MAX_NAME - 14)} (cloud copy)`;
        const cid = saveId(op.kind || op.from.kind, name);
        await local.putSave(op.kind, { name, at: op.from.at || now, json: op.from.value });
        await backend.setCircuit(uid, cid, { kind: op.kind, slot: 'save', name, at: Math.round(op.from.at || now), data: op.from.value });
        setBase(cid, op.from.value, op.from.at);
        out.stashed.push(name);
      }
    } catch (e) {
      out.errors.push(`${op.key || op.t}: ${e && e.message ? e.message : e}`);
    }
  }
  if (R && !out.errors.length) {
    if (!meta.migrated) { meta.migrated = true; if (!R.migrated && backend.markMigrated) { try { await backend.markMigrated(uid); } catch (e) { out.errors.push(`markMigrated: ${e.message}`); } } }
  }
  out.changed = !!(out.pulled.length || out.pushed.length || out.deletedLocal.length || out.deletedRemote.length || out.stashed.length);
  return out;
}

// ---------------------------------------------------------------- controller (browser)
const META_PREFIX = 'circuitdeck:sync:v1:';
const RELOAD_KEY = 'circuitdeck:sync:reloaded';
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

function loadMeta(uid) { try { const m = JSON.parse(localStorage.getItem(META_PREFIX + uid) || 'null'); return m && typeof m === 'object' ? m : { v: 1, base: {}, seen: {}, migrated: false }; } catch { return { v: 1, base: {}, seen: {}, migrated: false }; } }
function saveMeta(uid, m) { try { localStorage.setItem(META_PREFIX + uid, JSON.stringify(m)); } catch { /* storage full: next run re-detects */ } }

let active = null;
const emit = (detail) => { try { window.dispatchEvent(new CustomEvent('circuitsim:sync', { detail })); } catch { /* ignore */ } };

export function syncStatus() { return active ? { ...active.status } : { state: 'off' }; }
export async function syncNow() { return active ? active.run('full') : null; }
export async function flushSync() { return active ? active.run('push') : null; }

// Start syncing for a signed-in user. makeBackend: async () => backend.
export async function startSync({ uid, makeBackend, local = browserLocal(), reload = () => location.reload(), intervalMs = 6000 }) {
  stopSync();
  const ctl = { uid, status: { state: 'syncing' }, timer: null, busy: Promise.resolve(), stopped: false, backend: null };
  active = ctl;
  const set = (s) => { ctl.status = s; emit(s); };
  ctl.run = (mode) => {
    ctl.busy = ctl.busy.then(async () => {
      if (ctl.stopped) return null;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { set({ state: 'offline', at: ctl.status.at }); return null; }
      if (mode === 'push' && (ctl.status.state === 'syncing' || (ctl.status.state === 'error' && Date.now() - (ctl.errAt || 0) < 60000))) return null;
      const wasState = ctl.status;
      if (mode === 'full') set({ state: 'syncing' });
      try {
        ctl.backend ||= await withTimeout(makeBackend(), 20000, 'Cloud connection');
        const meta = loadMeta(uid);
        const res = await withTimeout(reconcile({ local, backend: ctl.backend, uid, meta, mode }), 60000, 'Sync');
        saveMeta(uid, meta);
        if (res.errors.length) { ctl.errAt = Date.now(); set({ state: 'error', message: res.errors[0], at: ctl.status.at }); console.warn('[Circuit Sim] sync problems:', res.errors); }
        else if (mode === 'full' || res.changed || wasState.state !== 'synced') set({ state: 'synced', at: Date.now() });
        else ctl.status = wasState;
        return res;
      } catch (e) {
        const denied = /permission/i.test(String(e && e.message));
        if (denied) ctl.errAt = Date.now();
        set({ state: denied ? 'error' : 'offline', message: String(e && e.message || e), at: ctl.status.at });
        console.warn('[Circuit Sim] sync failed:', e);
        return null;
      }
    });
    return ctl.busy;
  };
  const first = await ctl.run('full');
  if (first && first.needsReload) {
    let recent = false;
    try { recent = Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) || 0) < 60000; sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* ignore */ }
    if (!recent) { reload(); return ctl; }
  }
  ctl.timer = setInterval(() => { if (!document.hidden) ctl.run('push'); }, intervalMs);
  ctl.onHide = () => { if (document.visibilityState === 'hidden') ctl.run('push'); };
  ctl.onOnline = () => ctl.run('full').then(() => {});
  document.addEventListener('visibilitychange', ctl.onHide);
  window.addEventListener('pagehide', ctl.onHide);
  window.addEventListener('online', ctl.onOnline);
  return ctl;
}

export function stopSync() {
  if (!active) return;
  active.stopped = true;
  clearInterval(active.timer);
  document.removeEventListener('visibilitychange', active.onHide);
  window.removeEventListener('pagehide', active.onHide);
  window.removeEventListener('online', active.onOnline);
  active = null;
  emit({ state: 'off' });
}
