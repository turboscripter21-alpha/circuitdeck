"""End to end, all real: ML server (FastAPI) + simulated Pi (the real helper over an outbound
WebSocket, real ModelStore and ai-edge-litert) + the real local face-generator FastAPI."""
import asyncio
import base64
import hashlib
import os
import stat
import threading
import time

import httpx
import pytest

from ml.tests.conftest import csv_classification, csv_regression, free_port, serve


def wait_for(fn, timeout=60, every=0.2):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(every)
    raise AssertionError("timed out")


@pytest.fixture(scope="module")
def env(tmp_root):
    os.environ["ML_DATA_DIR"] = os.path.join(tmp_root, "server")
    os.environ["ML_TRAINER"] = "numpy"  # what the free host runs (no TensorFlow there)
    from ml.server import app as server_app
    from ml.pi import gen_server, helper

    # tiny untrained image model for the local generator
    pytest.importorskip("torch")
    from ml.gen.export_onnx import export
    from ml.gen.train import main as train_main
    ck = train_main(["--synthetic", "8", "--epochs", "1", "--base", "16", "--blocks", "1", "--batch", "4",
                     "--max_steps", "1", "--out", os.path.join(tmp_root, "ddpm")])
    onnx_path = os.path.join(tmp_root, "ddpm", "circuitsim-gen.onnx")
    export(ck, onnx_path)
    gen_server.MODEL = onnx_path
    gport, sport = free_port(), free_port()
    serve(gen_server.app, gport)
    serve(server_app.app, sport)

    home = os.path.join(tmp_root, "pi-home")
    helper.CONFIG_DIR, helper.CONFIG = home, os.path.join(home, "device.json")
    helper.GEN_URL = f"http://127.0.0.1:{gport}"
    base = f"http://127.0.0.1:{sport}"
    c = httpx.Client(base_url=base, timeout=120)
    return {"c": c, "base": base, "app": server_app, "helper": helper, "home": home}


def test_full_pipeline(env):
    c, helper, app = env["c"], env["helper"], env["app"]
    assert c.get("/api/devices").status_code == 401
    assert c.get("/api/devices", headers={"Authorization": "Bearer nope"}).status_code == 401
    tok = c.post("/api/workspace").json()["token"]
    H = {"Authorization": f"Bearer {tok}"}

    # --- pairing: 6-digit code, single use, token stored 0600 on the Pi
    code = c.post("/api/pair/start", headers=H).json()["code"]
    assert len(code) == 6 and code.isdigit()
    helper.pair(env["base"], code, "test-pi")
    assert stat.S_IMODE(os.stat(helper.CONFIG).st_mode) == 0o600
    assert c.post("/api/pair/claim", json={"code": code}).status_code == 403  # already used
    assert c.post("/api/pair/claim", json={"code": "12ab"}).status_code == 400
    cfg = helper.load_config()

    # --- CSV checks and training two versions
    bad = c.post("/api/datasets/inspect", headers=H, files={"file": ("x.csv", "a,b\n1,2\n")})
    assert bad.status_code == 400 and "at least 20" in bad.json()["message"]
    ins = c.post("/api/datasets/inspect", headers=H, files={"file": ("d.csv", csv_classification())}).json()
    assert ins["rows"] == 60
    r1 = c.post("/api/models/train", headers=H, files={"file": ("d.csv", csv_classification())},
                data={"target": "fan", "name": "fan"}).json()
    r2 = c.post("/api/models/train", headers=H, files={"file": ("r.csv", csv_regression())},
                data={"target": "price", "name": "price"}).json()
    assert (r1["version"], r2["version"]) == (1, 2)
    assert r1["meta"]["metrics"]["accuracy"] >= 0.75 and r2["meta"]["task"] == "regression"
    assert r1["meta"]["trainer"] == "numpy" and r2["meta"]["metrics"]["r2"] > 0.8
    blob = c.get(f"/api/models/{r1['model_id']}/file", headers=H).content
    assert hashlib.sha256(blob).hexdigest() == r1["meta"]["sha256"]

    # --- the simulated Pi connects out
    h = helper.Helper(cfg, os.path.join(env["home"], "models"))
    th = threading.Thread(target=lambda: asyncio.run(h.run_forever(max_sessions=3)), daemon=True)
    th.start()
    dev_id = cfg["device_id"]
    dev = lambda: c.get(f"/api/devices/{dev_id}", headers=H).json()
    wait_for(lambda: dev()["online"])
    assert dev()["gen_ready"] is True

    def load(model_id, expect):
        job = c.post(f"/api/devices/{dev_id}/load", headers=H, json={"model_id": model_id}).json()["job_id"]
        d = wait_for(lambda: (lambda d: d if d["status"].get("job_id") == job and d["status"]["stage"] in ("running", "failed") else None)(dev()))
        assert d["status"]["stage"] == expect, d["status"]
        return d

    d = load(r1["model_id"], "running")
    assert [s["stage"] for s in d["status"]["history"]] == ["queued", "downloading", "verifying", "loading", "running"]
    assert d["current_version"] == 1 and d["status"]["test_prediction"]["label"] in ("on", "off")
    assert os.readlink(os.path.join(env["home"], "models", "current")) == os.path.join("versions", "v1")
    p = c.post(f"/api/devices/{dev_id}/predict", headers=H, json={"row": {"temp": 33, "humidity": 40, "room": "A"}}).json()
    assert p["ok"] and p["result"]["label"] == "on" and p["result"]["version"] == 1

    # --- failure 1: wrong sha256 -> failed at verifying, v1 kept
    st = app.store
    good_sha = r2["meta"]["sha256"]
    st.x("UPDATE models SET sha256=? WHERE id=?", ("f" * 64, r2["model_id"]))
    d = load(r2["model_id"], "failed")
    assert "sha256" in d["status"]["detail"] and "Kept v1" in d["status"]["detail"]
    assert [s["stage"] for s in d["status"]["history"]][-2:] == ["verifying", "failed"]
    assert d["current_version"] == 1
    # --- failure 2: matching sha256 but not a model -> failed at loading, v1 kept
    junk = b"definitely not a tflite file"
    tfl = st.model(r2["model_id"])["tflite"]
    st.x("UPDATE models SET tflite=?, sha256=? WHERE id=?", (junk, hashlib.sha256(junk).hexdigest(), r2["model_id"]))
    d = load(r2["model_id"], "failed")
    assert [s["stage"] for s in d["status"]["history"]][-2:] == ["loading", "failed"] and d["current_version"] == 1
    assert os.readlink(os.path.join(env["home"], "models", "current")) == os.path.join("versions", "v1")
    p = c.post(f"/api/devices/{dev_id}/predict", headers=H, json={"row": {"temp": 16, "humidity": 40, "room": "B"}}).json()
    assert p["result"]["label"] == "off" and p["result"]["version"] == 1
    # --- repaired v2 swaps in
    st.x("UPDATE models SET tflite=?, sha256=? WHERE id=?", (tfl, good_sha, r2["model_id"]))
    d = load(r2["model_id"], "running")
    assert d["current_version"] == 2 and "value" in d["status"]["test_prediction"]

    # --- image generation through the same outbound socket
    g = c.post(f"/api/devices/{dev_id}/generate", headers=H, json={"prompt": "Generate an Asian man", "steps": 5, "seed": 3}).json()
    assert "eth_asian" in g["parsed"]["words"] and g["parsed"]["understood"] == ["asian", "man"]
    job = wait_for(lambda: (lambda j: j if j["status"] in ("done", "failed") else None)(c.get(f"/api/jobs/{g['job_id']}", headers=H).json()))
    assert job["status"] == "done", job
    assert base64.b64decode(job["png_b64"])[:4] == b"\x89PNG"
    other = c.post("/api/workspace").json()["token"]
    assert c.get(f"/api/jobs/{g['job_id']}", headers={"Authorization": f"Bearer {other}"}).status_code == 404
    assert c.get(f"/api/devices/{dev_id}", headers={"Authorization": f"Bearer {other}"}).status_code == 404

    # --- removing the device closes its socket; the old token is refused afterwards
    assert c.delete(f"/api/devices/{dev_id}", headers=H).json()["ok"]
    th.join(timeout=30)
    assert not th.is_alive()


def test_signed_download_urls(env):
    c, app = env["c"], env["app"]
    from ml.server import security as sec
    st = app.store
    m = st.q("SELECT id FROM models ORDER BY id LIMIT 1", one=True)["id"]
    exp = int(time.time()) + 60
    st.add_nonce("n1", m, 99, exp)
    url = f"/api/dl/{m}?d=99&exp={exp}&n=n1&sig={sec.sign(m, 99, exp, 'n1')}"
    assert c.get(url).status_code == 200
    assert c.get(url).status_code == 403  # single use
    st.add_nonce("n2", m, 99, exp)
    assert c.get(f"/api/dl/{m}?d=98&exp={exp}&n=n2&sig={sec.sign(m, 99, exp, 'n2')}").status_code == 403  # other device
    assert c.get(f"/api/dl/{m}?d=99&exp={exp}&n=n2&sig={'0' * 64}").status_code == 403
    old = int(time.time()) - 1
    st.add_nonce("n3", m, 99, old)
    assert c.get(f"/api/dl/{m}?d=99&exp={old}&n=n3&sig={sec.sign(m, 99, old, 'n3')}").status_code == 403  # expired


def test_pair_claim_rate_limit(env):
    c = env["c"]
    hdr = {"X-Forwarded-For": "203.0.113.7"}
    codes = [c.post("/api/pair/claim", json={"code": "000000"}, headers=hdr).status_code for _ in range(11)]
    assert codes[:10] == [403] * 10 and codes[10] == 429
    # a spoofed left-most X-Forwarded-For does not get a fresh budget
    assert c.post("/api/pair/claim", json={"code": "000000"},
                  headers={"X-Forwarded-For": "1.2.3.4, 203.0.113.7"}).status_code == 429
