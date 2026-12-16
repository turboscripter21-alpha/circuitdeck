"""Local FastAPI for the image generator. Binds to 127.0.0.1 only; the helper relays requests to it.

  CIRCUITSIM_GEN_MODEL=~/circuitsim-models/circuitsim-gen.onnx uvicorn ml.pi.gen_server:app --host 127.0.0.1 --port 8765
"""
import base64
import os
import threading

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from ..gen.prompt import parse_prompt

MODEL = os.path.expanduser(os.environ.get("CIRCUITSIM_GEN_MODEL", "~/circuitsim-models/circuitsim-gen.onnx"))
app = FastAPI(title="CircuitSim image generator (local)")
_gen, _err, _lock = None, None, threading.Lock()


def generator():
    global _gen, _err
    with _lock:
        if _gen is None and _err is None:
            try:
                from ..gen.ddim import Generator
                _gen = Generator(MODEL, threads=int(os.environ.get("CIRCUITSIM_GEN_THREADS", "4")))
            except Exception as e:
                _err = str(e)
        return _gen


class GenRequest(BaseModel):
    prompt: str = Field("", max_length=300)
    steps: int = Field(20, ge=5, le=100)
    guidance: float = Field(2.0, ge=1.0, le=6.0)
    seed: int | None = None


@app.get("/health")
def health():
    g = generator()
    return {"ready": g is not None, "model": os.path.basename(MODEL), "error": _err}


@app.get("/parse")
def parse(q: str = ""):
    return parse_prompt(q)


@app.post("/generate")
def generate(req: GenRequest):
    g = generator()
    if g is None:
        raise HTTPException(503, f"model not loaded: {_err}")
    with _lock:  # one image at a time keeps the Pi responsive
        r = g.generate_png(req.prompt, steps=req.steps, guidance=req.guidance, seed=req.seed)
    return {"png_b64": base64.b64encode(r["png"]).decode(), "parsed": r["parsed"], "seconds": r["seconds"],
            "steps": r["steps"], "guidance": r["guidance"], "seed": r["seed"]}
