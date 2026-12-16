"""CircuitSim ML server: CSV -> Keras -> TFLite training, model versions, Pi pairing,
and an outbound-WebSocket hub that the Pi helper connects to (the Pi exposes no ports).

Run:  uvicorn ml.server.app:app --host 0.0.0.0 --port 8000
Env:  ML_DATA_DIR (default ./ml-data), ML_SIGNING_SECRET (HMAC key for download URLs; set it in the host's env),
      ML_PUBLIC_URL (https://... used to build download URLs), ML_ALLOWED_ORIGIN_REGEX
"""
import asyncio
import base64
import json
import os
import secrets
import time

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from ..gen.prompt import parse_prompt
from . import security as sec
from .csvdata import CSVError, inspect
from .store import Store

STAGES = ["queued", "downloading", "verifying", "loading", "running", "failed"]
MAX_CSV_BYTES = 2 * 1024 * 1024
MAX_PNG_BYTES = 2 * 1024 * 1024
ONLINE_SECONDS = 60

app = FastAPI(title="CircuitSim ML server", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=os.environ.get(
        "ML_ALLOWED_ORIGIN_REGEX",
        r"https://(circuitsim-app|circuitdeck|lockin-redesign|(circuitsim|lockin-redesign)(-[a-z0-9-]+)?-brwal)\.vercel\.app|http://(localhost|127\.0\.0\.1)(:\d+)?"),
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

store = Store(os.path.join(os.environ.get("ML_DATA_DIR", "ml-data"), "circuitsim-ml.sqlite3"))
connections: dict[int, WebSocket] = {}   # device_id -> live socket
pending: dict[str, asyncio.Future] = {}  # predict job_id -> future
gen_jobs: dict[str, dict] = {}           # generate job_id -> {status, workspace, ...}
train_slot = asyncio.Semaphore(1)        # one training at a time (small free instance)

rl_workspace = sec.RateLimiter(20, 3600)
rl_pair_claim = sec.RateLimiter(10, 600)
rl_pair_claim_global = sec.RateLimiter(200, 600)
rl_train = sec.RateLimiter(10, 600)
rl_generate = sec.RateLimiter(30, 600)


def client_ip(request) -> str:
    # Use the entry added by our own proxy (rightmost), not the client-supplied leftmost one.
    hops = int(os.environ.get("ML_TRUSTED_PROXY_HOPS", "1"))
    parts = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
    if parts and hops > 0:
        return parts[-min(hops, len(parts))]
    return request.client.host if request.client else "?"


def bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "missing_token")
    return authorization[7:].strip()


def workspace(authorization: str | None = Header(None)) -> int:
    ws = store.workspace_by_token(sec.hash_token(bearer(authorization)))
    if not ws:
        raise HTTPException(401, "invalid_token")
    return ws


def public_url(request: Request) -> str:
    env = os.environ.get("ML_PUBLIC_URL")
    if env:
        return env.rstrip("/")
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    host = request.headers.get("x-forwarded-host", request.headers.get("host", request.url.netloc))
    return f"{proto}://{host}"


def device_view(d) -> dict:
    st = json.loads(d["status"] or "{}")
    return {"id": d["id"], "name": d["name"], "online": d["id"] in connections,
            "last_seen": d["last_seen"], "current_version": d["current_version"],
            "gen_ready": bool(st.get("gen_ready")), "status": st}


def push_stage(device_id: int, stage: str, detail=None, job_id=None, current_version=None, extra=None):
    d = store.device(device_id)
    st = json.loads(d["status"] or "{}")
    if job_id and st.get("job_id") != job_id:
        st["history"] = []
    if job_id:
        st["job_id"] = job_id
    st["stage"] = stage
    st["detail"] = detail
    st.setdefault("history", []).append({"stage": stage, "at": time.time(), "detail": detail})
    st["history"] = st["history"][-20:]
    if extra:
        st.update(extra)
    store.set_device_status(device_id, st, current_version)


@app.get("/")
def health():
    return {"ok": True, "service": "circuitsim-ml", "devices_online": len(connections)}


@app.post("/api/workspace")
def create_workspace(request: Request):
    if not rl_workspace.allow(client_ip(request)):
        raise HTTPException(429, "rate_limited")
    token = sec.new_token()
    store.create_workspace(sec.hash_token(token))
    return {"token": token}


# ---------- pairing ----------
@app.post("/api/pair/start")
def pair_start(ws: int = Depends(workspace)):
    for _ in range(20):
        code = sec.new_pair_code()
        if store.add_pair_code(code, ws, sec.PAIR_CODE_TTL):
            return {"code": code, "expires_in": sec.PAIR_CODE_TTL}
    raise HTTPException(503, "try_again")


@app.post("/api/pair/claim")
async def pair_claim(request: Request):
    ip = client_ip(request)
    if not rl_pair_claim.allow(ip) or not rl_pair_claim_global.allow("all"):
        raise HTTPException(429, "rate_limited")
    body = await request.json()
    code = str(body.get("code", "")).strip()
    name = str(body.get("name", "Raspberry Pi 5"))[:60] or "Raspberry Pi 5"
    if not (len(code) == 6 and code.isdigit()):
        raise HTTPException(400, "code_must_be_6_digits")
    ws = store.claim_pair_code(code)
    if not ws:
        raise HTTPException(403, "invalid_or_expired_code")
    token = sec.new_token()
    device_id = store.add_device(ws, name, sec.hash_token(token))
    return {"device_id": device_id, "token": token}


# ---------- devices ----------
@app.get("/api/devices")
def list_devices(ws: int = Depends(workspace)):
    return {"devices": [device_view(d) for d in store.devices(ws)]}


@app.get("/api/devices/{device_id}")
def get_device(device_id: int, ws: int = Depends(workspace)):
    d = store.device(device_id, ws)
    if not d:
        raise HTTPException(404, "no_such_device")
    return device_view(d)


@app.delete("/api/devices/{device_id}")
async def delete_device(device_id: int, ws: int = Depends(workspace)):
    if not store.device(device_id, ws):
        raise HTTPException(404, "no_such_device")
    store.delete_device(device_id, ws)
    sock = connections.pop(device_id, None)
    if sock:
        await sock.close(code=4403)
    return {"ok": True}


# ---------- datasets and models ----------
async def read_csv_upload(file: UploadFile) -> str:
    raw = await file.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(413, "csv_too_large_max_2mb")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(400, "csv_must_be_utf8")


@app.post("/api/datasets/inspect")
async def dataset_inspect(file: UploadFile = File(...), ws: int = Depends(workspace)):
    text = await read_csv_upload(file)
    try:
        return inspect(text)
    except CSVError as e:
        return JSONResponse({"error": "invalid_csv", "message": str(e)}, status_code=400)


@app.post("/api/models/train")
async def train(file: UploadFile = File(...), target: str = Form(...), name: str = Form("model"),
                ws: int = Depends(workspace)):
    if not rl_train.allow(str(ws)):
        raise HTTPException(429, "rate_limited")
    text = await read_csv_upload(file)
    from .trainer import train_from_csv  # TensorFlow loads only when someone trains
    async with train_slot:
        try:
            tflite, meta = await run_in_threadpool(train_from_csv, text, target)
        except CSVError as e:
            return JSONResponse({"error": "invalid_csv", "message": str(e)}, status_code=400)
    model_id, version, meta = store.add_model(ws, (name or "model")[:60], tflite, meta)
    return {"model_id": model_id, "version": version, "meta": meta}


@app.get("/api/models")
def list_models(ws: int = Depends(workspace)):
    return {"models": [{"id": m["id"], "version": m["version"], "name": m["name"], "sha256": m["sha256"],
                        "created": m["created"], "meta": json.loads(m["meta"])} for m in store.models(ws)]}


@app.get("/api/models/{model_id}/file")
def model_file(model_id: int, ws: int = Depends(workspace)):
    m = store.model(model_id, ws)
    if not m:
        raise HTTPException(404, "no_such_model")
    return Response(m["tflite"], media_type="application/octet-stream",
                    headers={"Content-Disposition": f'attachment; filename="model-v{m["version"]}.tflite"'})


@app.get("/api/dl/{model_id}")
def signed_download(model_id: int, d: int, exp: int, n: str, sig: str):
    """Short-lived (ML_DOWNLOAD_TTL s), single-use, HMAC-signed URL handed to one device."""
    if exp < time.time() or not sec.check_sig(sig, model_id, d, exp, n):
        raise HTTPException(403, "expired_or_bad_signature")
    if not store.use_nonce(n, model_id, d):
        raise HTTPException(403, "url_already_used")
    m = store.model(model_id)
    if not m:
        raise HTTPException(404, "no_such_model")
    return Response(m["tflite"], media_type="application/octet-stream")


async def send(device_id: int, msg: dict) -> bool:
    sock = connections.get(device_id)
    if not sock:
        return False
    try:
        await sock.send_text(json.dumps(msg))
        return True
    except Exception:
        connections.pop(device_id, None)
        return False


@app.post("/api/devices/{device_id}/load")
async def load_model(device_id: int, request: Request, ws: int = Depends(workspace)):
    body = await request.json()
    d = store.device(device_id, ws)
    m = store.model(int(body.get("model_id", 0)), ws)
    if not d or not m:
        raise HTTPException(404, "no_such_device_or_model")
    if device_id not in connections:
        raise HTTPException(409, "device_offline")
    job_id = secrets.token_hex(8)
    exp = int(time.time()) + sec.DOWNLOAD_TTL
    nonce = secrets.token_urlsafe(16)
    store.add_nonce(nonce, m["id"], device_id, exp)
    url = f"{public_url(request)}/api/dl/{m['id']}?d={device_id}&exp={exp}&n={nonce}&sig={sec.sign(m['id'], device_id, exp, nonce)}"
    push_stage(device_id, "queued", f"v{m['version']}", job_id, extra={"target_version": m["version"]})
    ok = await send(device_id, {"type": "load_model", "job_id": job_id, "model_id": m["id"], "version": m["version"],
                                "url": url, "sha256": m["sha256"], "meta": json.loads(m["meta"])})
    if not ok:
        push_stage(device_id, "failed", "device went offline", job_id)
        raise HTTPException(409, "device_offline")
    return {"job_id": job_id, "stage": "queued"}


@app.post("/api/devices/{device_id}/predict")
async def predict(device_id: int, request: Request, ws: int = Depends(workspace)):
    body = await request.json()
    if not store.device(device_id, ws):
        raise HTTPException(404, "no_such_device")
    job_id = secrets.token_hex(8)
    fut = asyncio.get_running_loop().create_future()
    pending[job_id] = fut
    try:
        if not await send(device_id, {"type": "predict", "job_id": job_id, "row": body.get("row", {})}):
            raise HTTPException(409, "device_offline")
        return await asyncio.wait_for(fut, 15)
    except asyncio.TimeoutError:
        raise HTTPException(504, "device_timeout")
    finally:
        pending.pop(job_id, None)


# ---------- image generation (runs on the Pi) ----------
@app.get("/api/prompt/parse")
def prompt_parse(q: str = ""):
    return parse_prompt(q[:300])


@app.post("/api/devices/{device_id}/generate")
async def generate(device_id: int, request: Request, ws: int = Depends(workspace)):
    if not rl_generate.allow(str(ws)):
        raise HTTPException(429, "rate_limited")
    body = await request.json()
    if not store.device(device_id, ws):
        raise HTTPException(404, "no_such_device")
    prompt = str(body.get("prompt", ""))[:300]
    steps = max(5, min(int(body.get("steps", 20)), 100))
    guidance = max(1.0, min(float(body.get("guidance", 2.0)), 6.0))
    seed = body.get("seed")
    seed = int(seed) if seed not in (None, "") else None
    job_id = secrets.token_hex(8)
    now = time.time()
    for k in [k for k, j in gen_jobs.items() if now - j["created"] > 600]:
        gen_jobs.pop(k, None)
    gen_jobs[job_id] = {"workspace": ws, "device_id": device_id, "status": "queued", "created": now,
                        "parsed": parse_prompt(prompt)}
    if not await send(device_id, {"type": "generate", "job_id": job_id, "prompt": prompt, "steps": steps,
                                  "guidance": guidance, "seed": seed}):
        gen_jobs.pop(job_id, None)
        raise HTTPException(409, "device_offline")
    return {"job_id": job_id, "status": "queued", "parsed": gen_jobs[job_id]["parsed"]}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str, ws: int = Depends(workspace)):
    j = gen_jobs.get(job_id)
    if not j or j["workspace"] != ws:
        raise HTTPException(404, "no_such_job")
    return {k: v for k, v in j.items() if k != "workspace"}


# ---------- the Pi's outbound WebSocket ----------
@app.websocket("/ws/device")
async def device_socket(sock: WebSocket):
    await sock.accept()
    try:
        hello = json.loads(await asyncio.wait_for(sock.receive_text(), 10))
    except Exception:
        await sock.close(code=4400)
        return
    d = store.device_by_token(sec.hash_token(str(hello.get("token", "")))) if hello.get("type") == "hello" else None
    if not d:
        await sock.close(code=4401)
        return
    device_id = d["id"]
    old = connections.get(device_id)
    connections[device_id] = sock
    if old:
        try:
            await old.close(code=4409)
        except Exception:
            pass
    st = json.loads(d["status"] or "{}")
    st["gen_ready"] = bool(hello.get("gen_ready"))
    st["agent"] = str(hello.get("agent", ""))[:40]
    store.set_device_status(device_id, st, hello.get("current_version"))
    await sock.send_text(json.dumps({"type": "welcome", "device_id": device_id}))
    try:
        while True:
            msg = json.loads(await sock.receive_text())
            t = msg.get("type")
            if t == "ping":
                store.touch_device(device_id)
                await sock.send_text(json.dumps({"type": "pong"}))
            elif t == "status" and msg.get("stage") in STAGES:
                push_stage(device_id, msg["stage"], str(msg.get("detail") or "")[:300] or None, msg.get("job_id"),
                           msg.get("current_version"),
                           extra={"test_prediction": msg.get("test_prediction")} if msg.get("test_prediction") is not None else None)
            elif t == "predict_result":
                fut = pending.get(msg.get("job_id"))
                if fut and not fut.done():
                    fut.set_result({"ok": bool(msg.get("ok")), "result": msg.get("result"), "error": msg.get("error")})
            elif t == "generate_result":
                j = gen_jobs.get(msg.get("job_id"))
                if j and j["device_id"] == device_id:
                    png = msg.get("png_b64") or ""
                    if msg.get("ok") and png and len(png) * 3 // 4 <= MAX_PNG_BYTES:
                        base64.b64decode(png, validate=True)
                        j.update(status="done", png_b64=png, seconds=msg.get("seconds"), parsed=msg.get("parsed", j["parsed"]))
                    else:
                        j.update(status="failed", error=str(msg.get("error") or "generation failed")[:300])
            elif t == "generate_progress":
                j = gen_jobs.get(msg.get("job_id"))
                if j and j["device_id"] == device_id and j["status"] in ("queued", "running"):
                    j.update(status="running", step=msg.get("step"), steps=msg.get("steps"))
            elif t == "gen_ready":
                st = json.loads(store.device(device_id)["status"] or "{}")
                st["gen_ready"] = bool(msg.get("value"))
                store.set_device_status(device_id, st)
    except (WebSocketDisconnect, RuntimeError, json.JSONDecodeError):
        pass
    finally:
        if connections.get(device_id) is sock:
            connections.pop(device_id, None)
