"""Export the EMA U-Net from ckpt.pt to ONNX plus a .json with its sha256 and vocabulary.

python -m ml.gen.export_onnx --ckpt /content/drive/MyDrive/circuitsim-ddpm/ckpt.pt --out circuitsim-gen.onnx
"""
import argparse
import hashlib
import json
import os

import torch

from .schedule import T_DEFAULT
from .unet import UNet
from .vocab import VOCAB


def export(ckpt: str, out: str, opset: int = 17) -> dict:
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    ck = torch.load(ckpt, map_location="cpu")
    cfg = ck["config"]
    model = UNet(**cfg)
    model.load_state_dict(ck.get("ema", ck["model"]))
    model.eval()
    s = cfg["img_size"]
    x = torch.randn(2, 3, s, s)
    t = torch.tensor([500, 500])
    words = torch.zeros(2, cfg["vocab_size"])
    if ck.get("vocab", VOCAB) != VOCAB:
        raise SystemExit("checkpoint vocabulary differs from ml/gen/vocab.py")
    torch.onnx.export(
        model, (x, t, words), out, opset_version=opset, dynamo=False,
        input_names=["x", "t", "words"], output_names=["eps"],
        dynamic_axes={k: {0: "batch"} for k in ["x", "t", "words", "eps"]},
    )
    with open(out, "rb") as f:
        sha = hashlib.sha256(f.read()).hexdigest()
    meta = {"format": "circuitsim-ddpm-onnx/2", "img_size": s, "T": T_DEFAULT, "schedule": "cosine",
            "config": cfg, "steps_trained": ck.get("step"), "sha256": sha,
            "vocab": VOCAB}
    meta_path = os.path.splitext(out)[0] + ".json"
    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=2)
    print(f"wrote {out} ({os.path.getsize(out)/1e6:.1f} MB) and {meta_path}")
    return meta


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", required=True)
    ap.add_argument("--out", default="circuitsim-gen.onnx")
    ap.add_argument("--opset", type=int, default=17)
    a = ap.parse_args()
    export(a.ckpt, a.out, a.opset)
