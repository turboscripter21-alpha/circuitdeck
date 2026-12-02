// Firestore security rules tests. Needs the Firestore emulator (Java 11+):
//   npx -y firebase-tools@latest emulators:exec --only firestore "node tests/firestore-rules.mjs"
// and `npm i --no-save @firebase/rules-unit-testing firebase` (kept out of the repo).
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, collection, getDocs, setLogLevel } from 'firebase/firestore';

setLogLevel('silent');
let pass = 0, fail = 0;
const t = async (name, p) => { try { await p; pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FAIL', name, '-', String(e.message).split('\n')[0]); } };

const env = await initializeTestEnvironment({
  projectId: 'circuitsim-rules-test',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8080) },
});
const alice = env.authenticatedContext('alice').firestore();
const bob = env.authenticatedContext('bob').firestore();
const anon = env.unauthenticatedContext().firestore();

const ts = () => serverTimestamp();
const HEX = 'a'.repeat(20);
const circ = (o = {}) => ({ v: 1, kind: 'sandbox', slot: 'save', name: 'Blink', at: Date.now(), data: '{"v":1}', updatedAt: ts(), ...o });
const user = (o = {}) => ({ v: 1, progress: { pi5: { raw: '["a"]', at: 1 } }, updatedAt: ts(), ...o });
const cdoc = (db, uid, id) => doc(db, 'users', uid, 'circuits', id);

console.log('user doc');
await t('owner creates profile', assertSucceeds(setDoc(doc(alice, 'users/alice'), user())));
await t('owner reads profile', assertSucceeds(getDoc(doc(alice, 'users/alice'))));
await t('owner updates profile', assertSucceeds(setDoc(doc(alice, 'users/alice'), user({ progress: { esp32: { raw: '[]', at: 2 } } }))));
await t('other user cannot read', assertFails(getDoc(doc(bob, 'users/alice'))));
await t('other user cannot write', assertFails(setDoc(doc(bob, 'users/alice'), user())));
await t('anonymous cannot read', assertFails(getDoc(doc(anon, 'users/alice'))));
await t('anonymous cannot write', assertFails(setDoc(doc(anon, 'users/alice'), user())));
await t('cannot delete profile', assertFails(deleteDoc(doc(alice, 'users/alice'))));
await t('extra field rejected (create)', assertFails(setDoc(doc(alice, 'users/alice2'), { ...user(), isAdmin: true })));
await t('extra field rejected (update)', assertFails(updateDoc(doc(alice, 'users/alice'), { role: 'admin', updatedAt: ts() })));
await t('wrong version rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ v: 2 }))));
await t('missing updatedAt rejected', assertFails(setDoc(doc(alice, 'users/alice'), { v: 1 })));
await t('client-chosen updatedAt rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ updatedAt: new Date(0) }))));
await t('unknown progress track rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ progress: { hack: { raw: '[]', at: 1 } } }))));
await t('track with extra key rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ progress: { pi5: { raw: '[]', at: 1, x: 1 } } }))));
await t('raw wrong type rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ progress: { pi5: { raw: ['a'], at: 1 } } }))));
await t('oversized raw (4001) rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ progress: { pi5: { raw: 'x'.repeat(4001), at: 1 } } }))));
await t('negative at rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ progress: { pi5: { raw: '[]', at: -1 } } }))));
await t('non-int at rejected', assertFails(setDoc(doc(alice, 'users/alice'), user({ progress: { pi5: { raw: '[]', at: 1.5 } } }))));

console.log('circuits');
await t('owner creates current', assertSucceeds(setDoc(cdoc(alice, 'alice', 'sandbox-current'), circ({ slot: 'current' }))));
await t('owner creates named save', assertSucceeds(setDoc(cdoc(alice, 'alice', `sandbox-${HEX}`), circ())));
await t('owner creates canvas save', assertSucceeds(setDoc(cdoc(alice, 'alice', `canvas-${HEX}`), circ({ kind: 'canvas' }))));
await t('owner updates save', assertSucceeds(setDoc(cdoc(alice, 'alice', `sandbox-${HEX}`), circ({ name: 'Blink 2' }))));
await t('owner lists circuits', assertSucceeds(getDocs(collection(alice, 'users/alice/circuits'))));
await t('owner deletes save', assertSucceeds(deleteDoc(cdoc(alice, 'alice', `canvas-${HEX}`))));
await t('other user cannot read circuit', assertFails(getDoc(cdoc(bob, 'alice', 'sandbox-current'))));
await t('other user cannot list circuits', assertFails(getDocs(collection(bob, 'users/alice/circuits'))));
await t('other user cannot write circuit', assertFails(setDoc(cdoc(bob, 'alice', `sandbox-${'b'.repeat(20)}`), circ())));
await t('other user cannot delete circuit', assertFails(deleteDoc(cdoc(bob, 'alice', 'sandbox-current'))));
await t('anonymous cannot read circuit', assertFails(getDoc(cdoc(anon, 'alice', 'sandbox-current'))));
await t('anonymous cannot write circuit', assertFails(setDoc(cdoc(anon, 'alice', `sandbox-${'c'.repeat(20)}`), circ())));
await t('bad id rejected', assertFails(setDoc(cdoc(alice, 'alice', 'whatever'), circ())));
await t('uppercase hex id rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'A'.repeat(20)}`), circ())));
await t('short hex id rejected', assertFails(setDoc(cdoc(alice, 'alice', 'sandbox-abc'), circ())));
await t('kind/id mismatch rejected', assertFails(setDoc(cdoc(alice, 'alice', `canvas-${'d'.repeat(20)}`), circ({ kind: 'sandbox' }))));
await t('slot/id mismatch (save under -current) rejected', assertFails(setDoc(cdoc(alice, 'alice', 'canvas-current'), circ({ kind: 'canvas', slot: 'save' }))));
await t('slot/id mismatch (current under hex) rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'e'.repeat(20)}`), circ({ slot: 'current' }))));
await t('unknown kind rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'f'.repeat(20)}`), circ({ kind: 'admin' }))));
await t('extra field rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'1'.repeat(20)}`), circ({ owner: 'bob' }))));
await t('missing field rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'2'.repeat(20)}`), (({ name, ...r }) => r)(circ()))));
await t('empty name rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'3'.repeat(20)}`), circ({ name: '' }))));
await t('61-char name rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'4'.repeat(20)}`), circ({ name: 'x'.repeat(61) }))));
await t('60-char name accepted', assertSucceeds(setDoc(cdoc(alice, 'alice', `sandbox-${'5'.repeat(20)}`), circ({ name: 'x'.repeat(60) }))));
await t('name wrong type rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'6'.repeat(20)}`), circ({ name: 5 }))));
await t('data wrong type (map) rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'7'.repeat(20)}`), circ({ data: { v: 1 } }))));
await t('oversized data (900001) rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'8'.repeat(20)}`), circ({ data: 'x'.repeat(900001) }))));
await t('data at limit (900000) accepted', assertSucceeds(setDoc(cdoc(alice, 'alice', `sandbox-${'9'.repeat(20)}`), circ({ data: 'x'.repeat(900000) }))));
await t('update to oversized data rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'9'.repeat(20)}`), circ({ data: 'x'.repeat(900001) }))));
await t('update that drops a field rejected', assertFails(updateDoc(cdoc(alice, 'alice', `sandbox-${HEX}`), { data: null, updatedAt: ts() })));
await t('update changing kind rejected', assertFails(updateDoc(cdoc(alice, 'alice', 'sandbox-current'), { kind: 'canvas', updatedAt: ts() })));
await t('update changing slot rejected', assertFails(updateDoc(cdoc(alice, 'alice', 'sandbox-current'), { slot: 'save', updatedAt: ts() })));
await t('negative at rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'a1'.repeat(10)}`), circ({ at: -5 }))));
await t('client-chosen updatedAt rejected', assertFails(setDoc(cdoc(alice, 'alice', `sandbox-${'b1'.repeat(10)}`), circ({ updatedAt: new Date(0) }))));

console.log('default deny');
await t('cannot read other top-level collections', assertFails(getDoc(doc(alice, 'public/x'))));
await t('cannot write other top-level collections', assertFails(setDoc(doc(alice, 'public/x'), { a: 1 })));
await t('cannot write unknown subcollection', assertFails(setDoc(doc(alice, 'users/alice/secrets/x'), { a: 1 })));
await t('cannot list all users', assertFails(getDocs(collection(alice, 'users'))));

await env.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
