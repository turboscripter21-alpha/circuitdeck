"""DDIM sampler (eta = 0) over the exported ONNX U-Net. NumPy + onnxruntime only (runs on the Pi).

Classifier-free guidance: eps = eps_uncond + w * (eps_cond - eps_uncond).
"""
import hashlib
import io
import json
import os
import time

import numpy as np

from .prompt import parse_prompt
from .vocab import VOCAB, multi_hot
from .schedule import alphas_cumprod, ddim_timesteps


class Generator:
    def __init__(self, onnx_path: str, threads: int = 4, verify_sha: bool = True):
        import onnxruntime as ort
        meta_path = os.path.splitext(onnx_path)[0] + ".json"
        self.meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {"T": 1000, "img_size": 32}
        if verify_sha and self.meta.get("sha256"):
            h = hashlib.sha256()
            with open(onnx_path, "rb") as f:
                for chunk in iter(lambda: f.read(1 << 20), b""):
                    h.update(chunk)
            if h.hexdigest() != self.meta["sha256"]:
                raise ValueError("ONNX file does not match the sha256 in its .json")
        so = ort.SessionOptions()
        so.intra_op_num_threads = threads
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.sess = ort.InferenceSession(onnx_path, so, providers=["CPUExecutionProvider"])
        if self.meta.get("vocab", VOCAB) != VOCAB:
            raise ValueError("this model was trained with a different vocabulary than ml/gen/vocab.py")
        self.T = int(self.meta.get("T", 1000))
        self.size = int(self.meta.get("img_size", 64))
        self.abar = alphas_cumprod(self.T)

    def _eps(self, x, t, words, guidance):
        b = x.shape[0]
        w = np.repeat(words[None, :], b, 0).astype(np.float32)
        if guidance == 1.0:
            return self.sess.run(["eps"], {"x": x, "t": np.full(b, t, np.int64), "words": w})[0]
        feeds = {"x": np.concatenate([x, x]), "t": np.full(2 * b, t, np.int64),
                 "words": np.concatenate([w, np.zeros_like(w)])}
        e = self.sess.run(["eps"], feeds)[0]
        ec, eu = e[:b], e[b:]
        return eu + guidance * (ec - eu)

    def sample(self, words, steps: int = 20, guidance: float = 2.0, seed=None, n: int = 1) -> np.ndarray:
        """Returns uint8 images, shape (n, H, W, 3)."""
        words = multi_hot(words) if not isinstance(words, np.ndarray) else words
        rng = np.random.default_rng(seed)
        x = rng.standard_normal((n, 3, self.size, self.size)).astype(np.float32)
        ts = ddim_timesteps(self.T, steps)
        for i, t in enumerate(ts):
            ab_t = self.abar[t]
            ab_prev = self.abar[ts[i + 1]] if i + 1 < len(ts) else 1.0
            eps = self._eps(x, int(t), words, guidance).astype(np.float64)
            x0 = np.clip((x - np.sqrt(1 - ab_t) * eps) / np.sqrt(ab_t), -1, 1)
            eps = (x - np.sqrt(ab_t) * x0) / np.sqrt(1 - ab_t)  # re-derive after clipping
            x = (np.sqrt(ab_prev) * x0 + np.sqrt(1 - ab_prev) * eps).astype(np.float32)
        img = ((np.clip(x, -1, 1) + 1) * 127.5).round().astype(np.uint8)
        return img.transpose(0, 2, 3, 1)

    def generate_png(self, prompt: str, steps: int = 20, guidance: float = 2.0, seed=None) -> dict:
        from PIL import Image
        parsed = parse_prompt(prompt)
        t0 = time.time()
        img = self.sample(parsed["words"], steps=steps, guidance=guidance, seed=seed)[0]
        secs = time.time() - t0
        buf = io.BytesIO()
        Image.fromarray(img).save(buf, format="PNG")  # small (32/64 px); the UI scales it up
        return {"png": buf.getvalue(), "parsed": parsed, "seconds": round(secs, 2), "steps": steps,
                "guidance": guidance, "seed": seed}
