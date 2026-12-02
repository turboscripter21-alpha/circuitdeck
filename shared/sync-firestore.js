// Firestore backend for shared/sync.js. Loaded only after a real sign-in.
// Same SDK version as shared/auth.js. Paths and fields match firestore.rules exactly.
const FIREBASE_FIRESTORE = 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

export async function createFirestoreBackend(app, emulator = null) {
  const fs = await import(FIREBASE_FIRESTORE);
  const db = fs.getFirestore(app);
  if (emulator) fs.connectFirestoreEmulator(db, emulator.host, emulator.port);
  const userRef = (uid) => fs.doc(db, 'users', uid);
  const circuitRef = (uid, id) => fs.doc(db, 'users', uid, 'circuits', id);
  return {
    async loadAll(uid) {
      const [u, cs] = await Promise.all([fs.getDoc(userRef(uid)), fs.getDocs(fs.collection(db, 'users', uid, 'circuits'))]);
      const ud = u.exists() ? u.data() : {};
      const circuits = {};
      cs.forEach((d) => { const x = d.data(); circuits[d.id] = { kind: x.kind, slot: x.slot, name: x.name, at: x.at, data: x.data }; });
      return { progress: ud.progress || {}, circuits, migrated: !!ud.migratedAt };
    },
    async setProgress(uid, track, { raw, at }) {
      await fs.setDoc(userRef(uid), { v: 1, progress: { [track]: { raw, at } }, updatedAt: fs.serverTimestamp() }, { merge: true });
    },
    async markMigrated(uid) {
      await fs.setDoc(userRef(uid), { v: 1, migratedAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() }, { merge: true });
    },
    async setCircuit(uid, id, { kind, slot, name, at, data }) {
      await fs.setDoc(circuitRef(uid, id), { v: 1, kind, slot, name, at, data, updatedAt: fs.serverTimestamp() });
    },
    async deleteCircuit(uid, id) {
      await fs.deleteDoc(circuitRef(uid, id));
    },
  };
}
