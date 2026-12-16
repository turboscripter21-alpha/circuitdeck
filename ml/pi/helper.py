"""CircuitSim Pi helper: pairs once, then keeps ONE outbound WebSocket to the CircuitSim ML server.
The Pi opens no inbound ports. The image generator (gen_server.py) listens on 127.0.0.1 only.

  python -m ml.pi.helper pair --server https://circuitsim-ml.onrender.com --code 123456
  python -m ml.pi.helper run
"""
import argparse
import asyncio
import json
import logging
import os
import platform
import stat
import sys
import urllib.request

import websockets

from .model_store import ModelStore

CONFIG_DIR = os.environ.get("CIRCUITSIM_HOME", os.path.expanduser("~/.circuitsim"))
CONFIG = os.path.join(CONFIG_DIR, "device.json")
GEN_URL = os.environ.get("CIRCUITSIM_GEN_URL", "http://127.0.0.1:8765")
log = logging.getLogger("circuitsim-pi")


def save_config(cfg: dict):
    os.makedirs(CONFIG_DIR, mode=0o700, exist_ok=True)
    tmp = CONFIG + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, stat.S_IRUSR | stat.S_IWUSR)
    with os.fdopen(fd, "w") as f:
        json.dump(cfg, f)
    os.replace(tmp, CONFIG)


def load_config() -> dict:
    with open(CONFIG) as f:
        return json.load(f)


def pair(server: str, code: str, name: str):
    body = json.dumps({"code": code, "name": name}).encode()
    req = urllib.request.Request(server.rstrip("/") + "/api/pair/claim", data=body,
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            res = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"Pairing failed ({e.code}): {e.read().decode(errors='replace')[:200]}")
    save_config({"server": server.rstrip("/"), "device_id": res["device_id"], "token": res["token"]})
    print(f"Paired as device {res['device_id']}. Token saved to {CONFIG} (mode 600). Now run: python -m ml.pi.helper run")


def gen_ready() -> bool:
    try:
        with urllib.request.urlopen(GEN_URL + "/health", timeout=2) as r:
            return bool(json.load(r).get("ready"))
    except Exception:
        return False


def call_gen(payload: dict) -> dict:
    req = urllib.request.Request(GEN_URL + "/generate", data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)


class Helper:
    def __init__(self, cfg: dict, models_dir: str):
        self.cfg = cfg
        self.store = ModelStore(models_dir)
        self.sock = None
        self.busy = asyncio.Lock()
        try:
            self.store.load_current()
        except Exception as e:  # a broken 'current' must not stop the helper
            log.warning("could not load current model: %s", e)

    def ws_url(self) -> str:
        s = self.cfg["server"]
        return ("wss://" + s[8:] if s.startswith("https://") else "ws://" + s[7:]) + "/ws/device"

    async def send(self, msg: dict):
        if self.sock:
            await self.sock.send(json.dumps(msg))

    async def handle_load(self, msg: dict):
        job, loop = msg["job_id"], asyncio.get_running_loop()

        def on_stage(stage, detail=None):
            asyncio.run_coroutine_threadsafe(self.send({"type": "status", "job_id": job, "stage": stage, "detail": detail}), loop)

        async with self.busy:
            try:
                test = await asyncio.to_thread(self.store.install, msg["version"], msg["url"], msg["sha256"],
                                               msg["meta"], on_stage)
                await asyncio.to_thread(self.store.prune)
                await self.send({"type": "status", "job_id": job, "stage": "running", "detail": f"v{self.store.version} loaded",
                                 "current_version": self.store.version, "test_prediction": test})
            except Exception as e:
                log.warning("load failed: %s", e)
                prev = self.store.version
                await self.send({"type": "status", "job_id": job, "stage": "failed",
                                 "detail": f"{e}. Kept v{prev}" if prev else str(e), "current_version": prev})

    async def handle_predict(self, msg: dict):
        try:
            if not self.store.model:
                raise RuntimeError("no model loaded on the Pi")
            res = await asyncio.to_thread(self.store.model.predict, msg.get("row") or {})
            await self.send({"type": "predict_result", "job_id": msg["job_id"], "ok": True,
                             "result": dict(res, version=self.store.version)})
        except Exception as e:
            await self.send({"type": "predict_result", "job_id": msg["job_id"], "ok": False, "error": str(e)})

    async def handle_generate(self, msg: dict):
        job = msg["job_id"]
        try:
            await self.send({"type": "generate_progress", "job_id": job, "step": 0, "steps": msg.get("steps")})
            res = await asyncio.to_thread(call_gen, {k: msg.get(k) for k in ("prompt", "steps", "guidance", "seed")})
            await self.send({"type": "generate_result", "job_id": job, "ok": True, "png_b64": res["png_b64"],
                             "parsed": res.get("parsed"), "seconds": res.get("seconds")})
        except Exception as e:
            await self.send({"type": "generate_result", "job_id": job, "ok": False,
                             "error": f"image generator not reachable on the Pi: {e}"})

    async def session(self):
        async with websockets.connect(self.ws_url(), open_timeout=20, ping_interval=None, max_size=4 * 1024 * 1024) as sock:
            self.sock = sock
            await sock.send(json.dumps({"type": "hello", "token": self.cfg["token"], "current_version": self.store.version,
                                        "gen_ready": await asyncio.to_thread(gen_ready),
                                        "agent": f"circuitsim-pi/1 {platform.machine()}"}))
            welcome = json.loads(await asyncio.wait_for(sock.recv(), 15))
            if welcome.get("type") != "welcome":
                raise RuntimeError("server refused the device token")
            log.info("connected as device %s", welcome.get("device_id"))

            async def pinger():
                while True:
                    await asyncio.sleep(20)
                    await sock.send(json.dumps({"type": "ping"}))

            ping_task = asyncio.create_task(pinger())
            tasks = set()
            try:
                async for raw in sock:
                    msg = json.loads(raw)
                    handler = {"load_model": self.handle_load, "predict": self.handle_predict,
                               "generate": self.handle_generate}.get(msg.get("type"))
                    if handler:
                        t = asyncio.create_task(handler(msg))
                        tasks.add(t)
                        t.add_done_callback(tasks.discard)
            finally:
                ping_task.cancel()
                self.sock = None

    async def run_forever(self, max_sessions=None):
        delay, n = 1, 0
        while max_sessions is None or n < max_sessions:
            n += 1
            try:
                await self.session()
                delay = 1
            except websockets.exceptions.InvalidStatus as e:
                log.warning("server rejected the connection: %s", e)
            except websockets.exceptions.ConnectionClosedError as e:
                if e.rcvd and e.rcvd.code == 4401:
                    log.error("device token rejected; pair again")
                    return
                log.warning("connection closed: %s", e)
            except (OSError, asyncio.TimeoutError, RuntimeError, websockets.exceptions.WebSocketException) as e:
                log.warning("connection problem: %s", e)
            await asyncio.sleep(delay)
            delay = min(delay * 2, 60)


def main():
    ap = argparse.ArgumentParser(prog="circuitsim-pi")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("pair")
    p.add_argument("--server", required=True)
    p.add_argument("--code", required=True)
    p.add_argument("--name", default=platform.node() or "Raspberry Pi 5")
    r = sub.add_parser("run")
    r.add_argument("--models", default=os.path.join(CONFIG_DIR, "models"))
    a = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if a.cmd == "pair":
        pair(a.server, a.code, a.name)
    else:
        asyncio.run(Helper(load_config(), a.models).run_forever())


if __name__ == "__main__":
    main()
