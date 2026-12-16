"""Load a .tflite with ai-edge-litert (LiteRT) and run predictions using meta.json's encoding."""
import math

import numpy as np


def _interpreter_class():
    try:
        from ai_edge_litert.interpreter import Interpreter  # Raspberry Pi 5: pip install ai-edge-litert
        return Interpreter
    except ImportError:
        try:
            from tflite_runtime.interpreter import Interpreter  # older Pi images
            return Interpreter
        except ImportError:
            import tensorflow as tf  # last resort (desktop testing)
            return tf.lite.Interpreter


def _num(v):
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def encode_row(meta: dict, row: dict) -> np.ndarray:
    """Mirror of ml/server/csvdata.encode_row (kept dependency-free for the Pi)."""
    out = []
    for spec in meta["inputs"]:
        v = row.get(spec["name"], "")
        v = "" if v is None else str(v).strip()
        if spec["type"] == "numeric":
            n = _num(v) if v != "" else None
            out.append(((n if n is not None else spec["mean"]) - spec["mean"]) / spec["std"])
        else:
            out += [1.0 if v == c else 0.0 for c in spec["categories"]]
    return np.array([out], np.float32)


class TFLiteModel:
    def __init__(self, path: str, meta: dict):
        self.meta = meta
        self.interp = _interpreter_class()(model_path=path)
        self.interp.allocate_tensors()
        self.inp = self.interp.get_input_details()[0]
        self.out = self.interp.get_output_details()[0]
        if int(self.inp["shape"][-1]) != int(meta["n_features"]):
            raise ValueError(f"model expects {self.inp['shape'][-1]} features, meta.json says {meta['n_features']}")

    def raw(self, x: np.ndarray) -> np.ndarray:
        self.interp.set_tensor(self.inp["index"], x.astype(np.float32))
        self.interp.invoke()
        return self.interp.get_tensor(self.out["index"])[0]

    def predict(self, row: dict) -> dict:
        y = self.raw(encode_row(self.meta, row))
        if not np.all(np.isfinite(y)):
            raise ValueError("model produced NaN/inf")
        if self.meta["task"] == "classification":
            i = int(np.argmax(y))
            return {"label": self.meta["labels"][i], "confidence": round(float(y[i]), 4),
                    "probabilities": {l: round(float(p), 4) for l, p in zip(self.meta["labels"], y)}}
        s = self.meta["target_scaling"]
        return {"value": round(float(y[0]) * s["std"] + s["mean"], 6)}
