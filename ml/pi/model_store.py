"""Versioned model folder on the Pi with an atomic 'current' switch.

  <root>/versions/v3/model.tflite + meta.json
  <root>/current -> versions/v3        (symlink, replaced in one os.replace)

install(): download -> verify sha256 -> stage -> load + test prediction -> swap.
Any failure deletes the staged copy and leaves 'current' (and the loaded model) untouched.
"""
import hashlib
import json
import os
import shutil
import tempfile
import urllib.request

from .runner import TFLiteModel

MAX_MODEL_BYTES = 50 * 1024 * 1024


class InstallError(Exception):
    pass


class ModelStore:
    def __init__(self, root: str):
        self.root = os.path.abspath(root)
        self.versions = os.path.join(self.root, "versions")
        os.makedirs(self.versions, exist_ok=True)
        self.current_link = os.path.join(self.root, "current")
        self.model = None
        self.version = None

    def current_version(self):
        try:
            target = os.readlink(self.current_link)
        except OSError:
            return None
        name = os.path.basename(target.rstrip("/"))
        return int(name[1:]) if name.startswith("v") and name[1:].isdigit() else None

    def load_current(self):
        v = self.current_version()
        if v is None:
            return None
        d = os.path.join(self.versions, f"v{v}")
        meta = json.load(open(os.path.join(d, "meta.json")))
        self.model, self.version = TFLiteModel(os.path.join(d, "model.tflite"), meta), v
        return v

    def _download(self, url: str, dest: str, timeout: float = 30):
        req = urllib.request.Request(url, headers={"User-Agent": "circuitsim-pi/1"})
        with urllib.request.urlopen(req, timeout=timeout) as r, open(dest, "wb") as f:
            total = 0
            while True:
                chunk = r.read(65536)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_MODEL_BYTES:
                    raise InstallError("model is larger than 50 MB")
                f.write(chunk)

    def install(self, version: int, url: str, sha256: str, meta: dict, on_stage=lambda stage, detail=None: None,
                fetch=None) -> dict:
        version = int(version)
        tmp = tempfile.mkdtemp(prefix=f".v{version}-", dir=self.versions)
        final = os.path.join(self.versions, f"v{version}")
        try:
            on_stage("downloading", f"v{version}")
            path = os.path.join(tmp, "model.tflite")
            (fetch or self._download)(url, path)
            on_stage("verifying", "sha256")
            h = hashlib.sha256()
            with open(path, "rb") as f:
                for chunk in iter(lambda: f.read(65536), b""):
                    h.update(chunk)
            if h.hexdigest() != sha256.lower():
                raise InstallError("sha256 mismatch: the download is corrupted or was tampered with")
            with open(os.path.join(tmp, "meta.json"), "w") as f:
                json.dump(meta, f)
            on_stage("loading", "ai-edge-litert")
            model = TFLiteModel(path, meta)
            test = model.predict(meta.get("sample_input", {}))
            # stage is valid: move it into place, then switch 'current' in one atomic step
            if os.path.exists(final):
                shutil.rmtree(final)
            os.replace(tmp, final)
            link_tmp = os.path.join(self.root, f".current-{version}")
            if os.path.lexists(link_tmp):
                os.remove(link_tmp)
            os.symlink(os.path.join("versions", f"v{version}"), link_tmp)
            os.replace(link_tmp, self.current_link)
            self.model = TFLiteModel(os.path.join(final, "model.tflite"), meta)
            self.version = version
            return test
        except Exception:
            shutil.rmtree(tmp, ignore_errors=True)
            raise

    def prune(self, keep: int = 3):
        """Keep the newest 'keep' versions plus the current one."""
        cur = self.current_version()
        vs = sorted(int(n[1:]) for n in os.listdir(self.versions) if n.startswith("v") and n[1:].isdigit())
        for v in vs[:-keep]:
            if v != cur:
                shutil.rmtree(os.path.join(self.versions, f"v{v}"), ignore_errors=True)
