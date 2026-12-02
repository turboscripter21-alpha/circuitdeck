// Unit tests for shared/sync.js reconcile(): pure logic, in-memory local + cloud, no browser, no network.
//   node tests/sync-unit.mjs
import { reconcile, saveId, normProgress, hashOf, MAX_DATA } from '../shared/sync.js';

let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${!cond && info ? ' — ' + info : ''}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function memLocal(init = {}) {
  const s = { progress: {}, cur: {}, saves: { sandbox: [], canvas: [] }, ...init };
  return {
    s,
    getProgress: async (t) => (t in s.progress ? s.progress[t] : null),
    setProgress: async (t, raw) => { s.progress[t] = raw; },
    getCurrent: async (k) => s.cur[k] ?? null,
    setCurrent: async (k, v) => { s.cur[k] = v; },
    listSaves: async (k) => s.saves[k].map((x) => ({ ...x })),
    putSave: async (k, r) => { s.saves[k] = [...s.saves[k].filter((x) => x.name !== r.name), { name: r.name, at: r.at, json: r.json }]; },
    deleteSave: async (k, n) => { s.saves[k] = s.saves[k].filter((x) => x.name !== n); },
  };
}
function memBackend(init = {}) {
  const b = {
    progress: init.progress || {}, circuits: init.circuits || {}, migrated: !!init.migrated,
    calls: { loadAll: 0, setProgress: 0, setCircuit: 0, deleteCircuit: 0, markMigrated: 0 }, failNext: 0,
    async loadAll() { b.calls.loadAll++; return { progress: structuredClone(b.progress), circuits: structuredClone(b.circuits), migrated: b.migrated }; },
    async setProgress(_u, t, v) { if (b.failNext) { b.failNext--; throw new Error('boom'); } b.calls.setProgress++; b.progress[t] = { ...v }; },
    async setCircuit(_u, id, v) { if (b.failNext) { b.failNext--; throw new Error('boom'); } b.calls.setCircuit++; b.circuits[id] = { ...v }; },
    async deleteCircuit(_u, id) { b.calls.deleteCircuit++; delete b.circuits[id]; },
    async markMigrated() { b.calls.markMigrated++; b.migrated = true; },
  };
  return b;
}
const sb = (name, extra = {}) => JSON.stringify({ v: 1, board: 'esp32', name, parts: [], wires: [], ...extra });
const cv = (name) => JSON.stringify({ v: 1, kind: 'canvas', name, boards: [], parts: [], wires: [], files: {} });
const run = (local, backend, meta, mode = 'full', now = 1000) => reconcile({ local, backend, uid: 'u1', meta, mode, now });
const newMeta = () => ({ v: 1, base: {}, seen: {}, migrated: false });

// ---- helpers
{
  const ids = ['Blink', 'blink', 'Ünïcødé ✓ circuit', 'a'.repeat(60), ''].map((n) => saveId('sandbox', n));
  ok('saveId matches the rules regex', ids.every((i) => /^(sandbox|canvas)-[0-9a-f]{20}$/.test(i)), ids.join());
  ok('saveId is stable and case-sensitive', saveId('canvas', 'Blink') === saveId('canvas', 'Blink') && saveId('canvas', 'Blink') !== saveId('canvas', 'blink'));
  ok('saveId depends on kind', saveId('sandbox', 'x') !== saveId('canvas', 'x'));
  ok('normProgress sorts, dedupes, drops junk', normProgress('["b","a","a",3,null,""]') === '["a","b"]' && normProgress('nope') === '[]' && normProgress('{"a":1}') === '[]' && normProgress(null) === '[]');
}

// ---- 1. first sign-in on a device with local data and an empty account: everything migrates up
{
  const local = memLocal({
    progress: { pi5: '["board","blink"]', esp32: '["l1"]' },
    cur: { sandbox: sb('Work'), canvas: cv('Cwork') },
    saves: { sandbox: [{ name: 'Blink', at: 5, json: sb('Blink') }, { name: 'Fade', at: 6, json: sb('Fade') }], canvas: [{ name: 'Rover', at: 7, json: cv('Rover') }] },
  });
  const before = structuredClone(local.s);
  const be = memBackend(); const meta = newMeta();
  const r = await run(local, be, meta);
  ok('migration: no errors', r.errors.length === 0, r.errors.join());
  ok('migration: progress tracks pushed', be.progress.pi5?.raw === '["blink","board"]' && be.progress.esp32?.raw === '["l1"]' && !be.progress.tinyml);
  ok('migration: current circuits pushed', be.circuits['sandbox-current']?.data === sb('Work') && be.circuits['canvas-current']?.data === cv('Cwork'));
  ok('migration: named saves pushed under hashed ids', be.circuits[saveId('sandbox', 'Blink')]?.name === 'Blink' && be.circuits[saveId('sandbox', 'Fade')]?.at === 6 && be.circuits[saveId('canvas', 'Rover')]?.slot === 'save');
  ok('migration: doc shape matches rules fields', Object.keys(be.circuits['sandbox-current']).sort().join() === 'at,data,kind,name,slot');
  ok('migration: marked migrated (device + account)', meta.migrated === true && be.calls.markMigrated === 1 && be.migrated);
  ok('migration: local data untouched', eq(local.s.cur, before.cur) && eq(local.s.saves, before.saves) && local.s.progress.pi5 === before.progress.pi5);
  ok('migration: no reload needed (nothing pulled)', r.needsReload === false);
  const r2 = await run(local, be, meta, 'full', 2000);
  ok('second full run is a no-op', !r2.changed && be.calls.setCircuit === 5 && be.calls.setProgress === 2, JSON.stringify(r2));
}

// ---- 2. fresh device, existing account: pull everything, ask for one reload
{
  const be = memBackend({
    migrated: true,
    progress: { pi5: { raw: '["a","b"]', at: 3 }, canvas: { raw: '["c"]', at: 3 } },
    circuits: {
      'sandbox-current': { kind: 'sandbox', slot: 'current', name: 'Work', at: 9, data: sb('Work') },
      [saveId('sandbox', 'Blink')]: { kind: 'sandbox', slot: 'save', name: 'Blink', at: 5, data: sb('Blink') },
      [saveId('canvas', 'Rover')]: { kind: 'canvas', slot: 'save', name: 'Rover', at: 7, data: cv('Rover') },
    },
  });
  const local = memLocal(); const meta = newMeta();
  const r = await run(local, be, meta);
  ok('fresh device: progress pulled', local.s.progress.pi5 === '["a","b"]' && local.s.progress.canvas === '["c"]');
  ok('fresh device: current circuit pulled', local.s.cur.sandbox === sb('Work') && local.s.cur.canvas === undefined);
  ok('fresh device: saves pulled to the right kind', local.s.saves.sandbox.length === 1 && local.s.saves.sandbox[0].name === 'Blink' && local.s.saves.sandbox[0].at === 5 && local.s.saves.canvas[0].name === 'Rover');
  ok('fresh device: reload requested (progress/current changed)', r.needsReload === true);
  ok('fresh device: nothing pushed, nothing marked twice', be.calls.setCircuit === 0 && be.calls.setProgress === 0 && be.calls.markMigrated === 0);
  const r2 = await run(local, be, meta, 'full', 2000);
  ok('fresh device: converged', !r2.changed && !r2.needsReload);
}

// ---- 3. first merge with data on both sides
{
  const local = memLocal({
    progress: { pi5: '["a","b"]' },
    cur: { sandbox: sb('Mine') },
    saves: { sandbox: [{ name: 'Blink', at: 50, json: sb('Blink', { note: 'local-newer' }) }, { name: 'OnlyLocal', at: 1, json: sb('OnlyLocal') }, { name: 'Fade', at: 10, json: sb('Fade', { note: 'local-older' }) }], canvas: [] },
  });
  const be = memBackend({
    progress: { pi5: { raw: '["b","c"]', at: 3 } },
    circuits: {
      'sandbox-current': { kind: 'sandbox', slot: 'current', name: 'Theirs', at: 20, data: sb('Theirs') },
      [saveId('sandbox', 'Blink')]: { kind: 'sandbox', slot: 'save', name: 'Blink', at: 40, data: sb('Blink', { note: 'cloud-older' }) },
      [saveId('sandbox', 'Fade')]: { kind: 'sandbox', slot: 'save', name: 'Fade', at: 30, data: sb('Fade', { note: 'cloud-newer' }) },
      [saveId('sandbox', 'OnlyCloud')]: { kind: 'sandbox', slot: 'save', name: 'OnlyCloud', at: 2, data: sb('OnlyCloud') },
    },
  });
  const meta = newMeta();
  const r = await run(local, be, meta);
  ok('merge: no errors', r.errors.length === 0, r.errors.join());
  ok('merge: progress is the union on both sides', local.s.progress.pi5 === '["a","b","c"]' && be.progress.pi5.raw === '["a","b","c"]');
  ok('merge: reload requested for union', r.needsReload === true);
  ok('merge: working circuit stays local', local.s.cur.sandbox === sb('Mine') && be.circuits['sandbox-current'].data === sb('Mine'));
  const stash = local.s.saves.sandbox.find((s) => s.name === 'Theirs (cloud copy)');
  ok('merge: the other working circuit is kept as a "(cloud copy)" save, locally and in the cloud', !!stash && JSON.parse(stash.json).name === 'Theirs' && !!be.circuits[saveId('sandbox', 'Theirs (cloud copy)')]);
  const byName = Object.fromEntries(local.s.saves.sandbox.map((s) => [s.name, s]));
  ok('merge: same-name save, newest wins (local newer)', JSON.parse(byName.Blink.json).note === 'local-newer' && JSON.parse(be.circuits[saveId('sandbox', 'Blink')].data).note === 'local-newer');
  ok('merge: same-name save, newest wins (cloud newer)', JSON.parse(byName.Fade.json).note === 'cloud-newer' && JSON.parse(be.circuits[saveId('sandbox', 'Fade')].data).note === 'cloud-newer');
  ok('merge: both-only saves are exchanged', !!byName.OnlyCloud && !!be.circuits[saveId('sandbox', 'OnlyLocal')]);
  const r2 = await run(local, be, meta, 'full', 5000);
  ok('merge: converged on the next run', !r2.changed && r2.errors.length === 0, JSON.stringify(r2));
}

// ---- 4. push mode: cheap, local-only, and never before the first full merge
{
  const local = memLocal({ cur: { sandbox: sb('A') } });
  const be = memBackend(); const meta = newMeta();
  await run(local, be, meta, 'push');
  ok('push before migration is upgraded to a full merge', be.calls.loadAll === 1 && meta.migrated);
  const loads = be.calls.loadAll, writes = be.calls.setCircuit;
  await run(local, be, meta, 'push', 2000);
  ok('push with no change does nothing (no cloud read or write)', be.calls.loadAll === loads && be.calls.setCircuit === writes);
  local.s.cur.sandbox = sb('A', { edit: 1 });
  const r = await run(local, be, meta, 'push', 3000);
  ok('push sends only the local edit, with no cloud read', r.pushed.join() === 'sandbox-current' && be.calls.loadAll === loads && JSON.parse(be.circuits['sandbox-current'].data).edit === 1);
  ok('push stamps at with the time the edit was seen', be.circuits['sandbox-current'].at === 3000);
  local.s.saves.sandbox.push({ name: 'New', at: 77, json: sb('New') });
  local.s.progress.pi5 = '["x"]';
  const r2 = await run(local, be, meta, 'push', 4000);
  ok('push sends a new save and progress together', r2.pushed.length === 2 && be.circuits[saveId('sandbox', 'New')]?.at === 77 && be.progress.pi5.raw === '["x"]');
}

// ---- 5. deletes and resets
{
  const local = memLocal({ progress: { esp32: '["a","b"]', pi5: '["a"]' }, saves: { sandbox: [{ name: 'Keep', at: 1, json: sb('Keep') }, { name: 'Drop', at: 2, json: sb('Drop') }], canvas: [] } });
  const be = memBackend(); const meta = newMeta();
  await run(local, be, meta);
  await local.deleteSave('sandbox', 'Drop');
  const r = await run(local, be, meta, 'push', 2000);
  ok('deleting a save locally deletes it in the cloud', r.deletedRemote.length === 1 && !be.circuits[saveId('sandbox', 'Drop')] && !!be.circuits[saveId('sandbox', 'Keep')]);
  delete local.s.progress.esp32; // the ESP32 track resets with removeItem
  local.s.progress.pi5 = '[]';  // the Pi 5 track resets by writing []
  await run(local, be, meta, 'push', 3000);
  ok('progress reset (removeItem or []) clears the cloud copy', be.progress.esp32.raw === '[]' && be.progress.pi5.raw === '[]');
  const r3 = await run(local, be, meta, 'full', 4000);
  ok('after a reset the next full run changes nothing locally', !r3.needsReload && !('esp32' in local.s.progress) && r3.errors.length === 0, JSON.stringify(r3));
  // another device deleted a save and reset progress
  const other = memLocal(); const otherMeta = newMeta();
  await run(other, be, otherMeta);
  ok('second device sees the remaining save and the reset', other.s.saves.sandbox.length === 1 && other.s.saves.sandbox[0].name === 'Keep');
  delete be.circuits[saveId('sandbox', 'Keep')];
  const r4 = await run(other, be, otherMeta, 'full', 6000);
  ok('a save deleted in the cloud is removed locally when unchanged here', r4.deletedLocal.length === 1 && other.s.saves.sandbox.length === 0);
}

// ---- 6. conflicts after the first merge
{
  const local = memLocal({ cur: { sandbox: sb('v1') }, progress: { pi5: '["a"]' } });
  const be = memBackend(); const meta = newMeta();
  await run(local, be, meta, 'full', 1000);
  // edited here at t=2000 (seen by a push run), edited in the cloud at t=1500
  local.s.cur.sandbox = sb('v2-local');
  await run(local, memBackend({ migrated: true, progress: be.progress, circuits: be.circuits }), meta, 'push', 2000).catch(() => {});
  // rebuild a cloud state with a different edit that is OLDER than the local edit
  be.circuits['sandbox-current'] = { kind: 'sandbox', slot: 'current', name: 'v2-cloud', at: 1500, data: sb('v2-cloud') };
  meta.base['sandbox-current'] = { h: hashOf(sb('v1')), at: 1000 };
  const r = await run(local, be, meta, 'full', 3000);
  ok('conflict: the newer local edit wins and is pushed', local.s.cur.sandbox === sb('v2-local') && be.circuits['sandbox-current'].data === sb('v2-local') && r.pushed.includes('sandbox-current'));
  local.s.cur.sandbox = sb('v3-local');
  await run(local, be, meta, 'full', 3500); // pushes v3 at 3500; now make the cloud newer
  local.s.cur.sandbox = sb('v4-local');
  meta.seen['sandbox-current'] = { h: hashOf(sb('v4-local')), t: 4000 };
  be.circuits['sandbox-current'] = { kind: 'sandbox', slot: 'current', name: 'v4-cloud', at: 9000, data: sb('v4-cloud') };
  const r2 = await run(local, be, meta, 'full', 10000);
  ok('conflict: the newer cloud edit wins and asks for a reload', local.s.cur.sandbox === sb('v4-cloud') && r2.needsReload === true);
  // progress: both changed after the first merge -> newest wins (a reset on the newer side is respected)
  local.s.progress.pi5 = '["a","b"]';
  await run(local, be, meta, 'push', 11000);
  local.s.progress.pi5 = '[]';
  meta.seen['p:pi5'] = { h: hashOf('[]'), t: 12000 };
  be.progress.pi5 = { raw: '["a","b","c"]', at: 11500 };
  await run(local, be, meta, 'full', 13000);
  ok('conflict (progress): the newer side wins, reset respected', be.progress.pi5.raw === '[]' && local.s.progress.pi5 === '[]');
}

// ---- 7. failures
{
  const local = memLocal({ cur: { sandbox: sb('A') }, saves: { sandbox: [{ name: 'Big', at: 1, json: sb('Big', { pad: 'x'.repeat(MAX_DATA + 10) }) }, { name: 'Small', at: 2, json: sb('Small') }], canvas: [] } });
  const be = memBackend(); const meta = newMeta();
  const r = await run(local, be, meta);
  ok('an oversized circuit is skipped with a readable error, the rest still syncs', r.errors.length === 1 && /too large/.test(r.errors[0]) && !!be.circuits[saveId('sandbox', 'Small')] && !!be.circuits['sandbox-current'] && !be.circuits[saveId('sandbox', 'Big')]);
  ok('a run with errors does not mark migration complete', meta.migrated === false);

  const local2 = memLocal({ cur: { sandbox: sb('A') } });
  const be2 = memBackend(); const meta2 = newMeta(); be2.failNext = 1;
  const r2 = await run(local2, be2, meta2);
  ok('a failed write is reported and not recorded as synced', r2.errors.length === 1 && !meta2.base['sandbox-current'] && !meta2.migrated);
  const r3 = await run(local2, be2, meta2, 'full', 2000);
  ok('the next run retries it and completes the migration', r3.errors.length === 0 && !!be2.circuits['sandbox-current'] && meta2.migrated);

  const dead = { loadAll: async () => { throw new Error('offline'); } };
  let threw = false; try { await run(memLocal(), dead, newMeta()); } catch { threw = true; }
  ok('a failed cloud read throws (the controller reports offline) and changes nothing', threw);
}

// ---- 8. local storage with junk in it never breaks a run
{
  const local = memLocal({ progress: { pi5: 'not json', esp32: '{"a":1}' }, cur: { sandbox: 'not json at all' }, saves: { sandbox: [{ name: '', at: 1, json: '{}' }], canvas: [] } });
  const be = memBackend(); const meta = newMeta();
  const r = await run(local, be, meta);
  ok('junk local values do not throw', r.errors.length === 0 || r.errors.every((e) => typeof e === 'string'), r.errors.join());
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
