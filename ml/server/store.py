"""SQLite storage (one file in ML_DATA_DIR). Tokens are stored only as sha256 hashes."""
import json
import os
import sqlite3
import threading
import time

SCHEMA = """
CREATE TABLE IF NOT EXISTS workspaces (id INTEGER PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, created REAL);
CREATE TABLE IF NOT EXISTS pair_codes (code TEXT PRIMARY KEY, workspace_id INTEGER, expires REAL, attempts INTEGER DEFAULT 0, used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS devices (id INTEGER PRIMARY KEY, workspace_id INTEGER, name TEXT, token_hash TEXT UNIQUE,
  created REAL, last_seen REAL, current_version INTEGER, status TEXT);
CREATE TABLE IF NOT EXISTS models (id INTEGER PRIMARY KEY, workspace_id INTEGER, version INTEGER, name TEXT,
  tflite BLOB, meta TEXT, sha256 TEXT, created REAL, UNIQUE(workspace_id, version));
CREATE TABLE IF NOT EXISTS download_nonces (nonce TEXT PRIMARY KEY, model_id INTEGER, device_id INTEGER, expires REAL, used INTEGER DEFAULT 0);
"""


class Store:
    def __init__(self, path: str):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.RLock()
        with self.lock:
            self.db.execute("PRAGMA journal_mode=WAL")
            self.db.executescript(SCHEMA)

    def q(self, sql, args=(), one=False):
        with self.lock:
            cur = self.db.execute(sql, args)
            rows = cur.fetchall()
            return (rows[0] if rows else None) if one else rows

    def x(self, sql, args=()):
        with self.lock:
            return self.db.execute(sql, args).lastrowid

    # workspaces
    def create_workspace(self, token_hash):
        return self.x("INSERT INTO workspaces(token_hash, created) VALUES(?,?)", (token_hash, time.time()))

    def workspace_by_token(self, token_hash):
        r = self.q("SELECT id FROM workspaces WHERE token_hash=?", (token_hash,), one=True)
        return r["id"] if r else None

    # pairing
    def add_pair_code(self, code, ws, ttl):
        with self.lock:
            self.db.execute("DELETE FROM pair_codes WHERE expires < ? OR used=1", (time.time(),))
            if self.q("SELECT 1 FROM pair_codes WHERE code=?", (code,), one=True):
                return False
            self.x("INSERT INTO pair_codes(code, workspace_id, expires) VALUES(?,?,?)", (code, ws, time.time() + ttl))
            return True

    def claim_pair_code(self, code):
        """Single use; returns workspace id or None."""
        with self.lock:
            r = self.q("SELECT * FROM pair_codes WHERE code=?", (code,), one=True)
            if not r or r["used"] or r["expires"] < time.time():
                return None
            self.db.execute("UPDATE pair_codes SET used=1 WHERE code=?", (code,))
            return r["workspace_id"]

    # devices
    def add_device(self, ws, name, token_hash):
        st = json.dumps({"stage": "idle", "history": []})
        return self.x("INSERT INTO devices(workspace_id,name,token_hash,created,status) VALUES(?,?,?,?,?)",
                      (ws, name, token_hash, time.time(), st))

    def device_by_token(self, token_hash):
        return self.q("SELECT * FROM devices WHERE token_hash=?", (token_hash,), one=True)

    def device(self, device_id, ws=None):
        if ws is None:
            return self.q("SELECT * FROM devices WHERE id=?", (device_id,), one=True)
        return self.q("SELECT * FROM devices WHERE id=? AND workspace_id=?", (device_id, ws), one=True)

    def devices(self, ws):
        return self.q("SELECT * FROM devices WHERE workspace_id=? ORDER BY id", (ws,))

    def set_device_status(self, device_id, status: dict, current_version=None):
        with self.lock:
            if current_version is not None:
                self.db.execute("UPDATE devices SET status=?, current_version=?, last_seen=? WHERE id=?",
                                (json.dumps(status), current_version, time.time(), device_id))
            else:
                self.db.execute("UPDATE devices SET status=?, last_seen=? WHERE id=?",
                                (json.dumps(status), time.time(), device_id))

    def touch_device(self, device_id):
        self.x("UPDATE devices SET last_seen=? WHERE id=?", (time.time(), device_id))

    def delete_device(self, device_id, ws):
        self.x("DELETE FROM devices WHERE id=? AND workspace_id=?", (device_id, ws))

    # models
    def add_model(self, ws, name, tflite, meta):
        with self.lock:
            r = self.q("SELECT COALESCE(MAX(version),0)+1 AS v FROM models WHERE workspace_id=?", (ws,), one=True)
            v = r["v"]
            meta = dict(meta, version=v, name=name)
            mid = self.x("INSERT INTO models(workspace_id,version,name,tflite,meta,sha256,created) VALUES(?,?,?,?,?,?,?)",
                         (ws, v, name, tflite, json.dumps(meta), meta["sha256"], time.time()))
            return mid, v, meta

    def models(self, ws):
        return self.q("SELECT id, version, name, meta, sha256, created FROM models WHERE workspace_id=? ORDER BY version DESC", (ws,))

    def model(self, model_id, ws=None):
        if ws is None:
            return self.q("SELECT * FROM models WHERE id=?", (model_id,), one=True)
        return self.q("SELECT * FROM models WHERE id=? AND workspace_id=?", (model_id, ws), one=True)

    # single-use download nonces
    def add_nonce(self, nonce, model_id, device_id, expires):
        with self.lock:
            self.db.execute("DELETE FROM download_nonces WHERE expires < ?", (time.time() - 3600,))
            self.x("INSERT INTO download_nonces(nonce,model_id,device_id,expires) VALUES(?,?,?,?)",
                   (nonce, model_id, device_id, expires))

    def use_nonce(self, nonce, model_id, device_id):
        with self.lock:
            r = self.q("SELECT * FROM download_nonces WHERE nonce=?", (nonce,), one=True)
            if not r or r["used"] or r["expires"] < time.time() or r["model_id"] != model_id or r["device_id"] != device_id:
                return False
            self.db.execute("UPDATE download_nonces SET used=1 WHERE nonce=?", (nonce,))
            return True
