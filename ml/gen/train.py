"""Train our keyword-conditioned DDPM on CIFAR-10 + CIFAR-100 + UTKFace (32 px by default).

Colab:  python -m ml.gen.train --cifar /content/cifar --utk /content/UTKFace --out /content/drive/MyDrive/circuitsim-ddpm --epochs 30
Smoke:  python -m ml.gen.train --synthetic 32 --epochs 1 --base 16 --blocks 1 --batch 8 --out /tmp/ddpm-smoke
"""
import argparse
import copy
import json
import os
import time

import numpy as np
import torch
import torch.nn.functional as F
from torch.utils.data import DataLoader, Dataset

from .schedule import T_DEFAULT, alphas_cumprod
from .unet import UNet
from .vocab import CIFAR10, CIFAR100, V, VOCAB, color_words, multi_hot, person_words, with_groups


def parse_utk_name(name: str):
    """'26_1_2_2017....jpg' -> (age, gender, race) or None for a bad file name."""
    parts = os.path.basename(name).split("_")
    if len(parts) < 4:
        return None
    try:
        age, gender, race = int(parts[0]), int(parts[1]), int(parts[2])
    except ValueError:
        return None
    if gender not in (0, 1) or race not in range(5) or not 0 <= age <= 116:
        return None
    return age, gender, race


def resize_all(images: np.ndarray, size: int) -> np.ndarray:
    if images.shape[1] == size:
        return images
    from PIL import Image
    return np.stack([np.asarray(Image.fromarray(im).resize((size, size), Image.BICUBIC)) for im in images])


def load_cifar(root: str, size: int):
    """-> images (N,S,S,3 uint8), list of word lists. Uses torchvision only to download/read the files."""
    import torchvision
    imgs, words = [], []
    for cls, names in ((torchvision.datasets.CIFAR10, CIFAR10), (torchvision.datasets.CIFAR100, CIFAR100)):
        ds = cls(root, train=True, download=True)
        if list(ds.classes) != names:
            raise SystemExit(f"{cls.__name__} classes differ from vocab.py")
        cols = color_words(ds.data)
        for lab, col in zip(ds.targets, cols):
            w = [names[lab]] + ([col] if col else [])
            if names[lab] in ("baby", "boy", "girl", "man", "woman"):
                w = [names[lab]]  # no skin/clothes colour words for people
                w += {"baby": ["age_child"], "boy": ["male", "age_child"], "girl": ["female", "age_child"],
                      "man": ["male"], "woman": ["female"]}[names[lab]]
            words.append(with_groups(w))
        imgs.append(resize_all(ds.data, size))
        print(f"{cls.__name__}: {len(ds)} images")
    return np.concatenate(imgs), words


def load_utk(root: str, size: int):
    from PIL import Image
    items = []
    for dirpath, _, names in os.walk(root):
        for n in names:
            if n.lower().endswith((".jpg", ".jpeg", ".png")):
                lab = parse_utk_name(n)
                if lab:
                    items.append((os.path.join(dirpath, n), lab))
    items.sort()
    if not items:
        raise SystemExit(f"No UTKFace images found under {root}")
    imgs = np.stack([np.asarray(Image.open(p).convert("RGB").resize((size, size), Image.BICUBIC)) for p, _ in items])
    print(f"UTKFace: {len(items)} images")
    return imgs, [person_words(*lab) for _, lab in items]


class WordImages(Dataset):
    def __init__(self, images: np.ndarray, words, flip: bool = True):
        self.x = images
        self.y = np.stack([multi_hot(w) for w in words])
        self.flip = flip

    def __len__(self):
        return len(self.x)

    def __getitem__(self, i):
        x = torch.from_numpy(self.x[i].astype(np.float32) / 127.5 - 1.0).permute(2, 0, 1)
        if self.flip and torch.rand(()) < 0.5:
            x = x.flip(2)
        return x, torch.from_numpy(self.y[i])


def synthetic(n: int, size: int):
    """Random images + random word sets, only for the CPU smoke test."""
    rng = np.random.default_rng(0)
    imgs = rng.integers(0, 256, (n, size, size, 3), dtype=np.uint8)
    words = [with_groups([CIFAR10[i % 10]]) if i % 2 else person_words(int(rng.integers(0, 90)), i % 2, i % 5)
             for i in range(n)]
    return imgs, words


def drop_labels(y: torch.Tensor, p: float) -> torch.Tensor:
    """Classifier-free guidance + partial prompts: drop all words with prob p, and each word with prob p,
    so the model learns both the unconditional case and prompts that mention only some words."""
    keep = (torch.rand(y.shape, device=y.device) >= p).float()
    keep = keep * (torch.rand(y.shape[0], 1, device=y.device) >= p).float()
    return y * keep


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--cifar", help="folder to download/read CIFAR-10 and CIFAR-100")
    ap.add_argument("--utk", help="folder with UTKFace images")
    ap.add_argument("--synthetic", type=int, default=0, help="use N random images (smoke test)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--epochs", type=int, default=30)
    ap.add_argument("--batch", type=int, default=128)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--base", type=int, default=64)
    ap.add_argument("--blocks", type=int, default=2)
    ap.add_argument("--size", type=int, default=32, choices=[32, 64])
    ap.add_argument("--p_uncond", type=float, default=0.1)
    ap.add_argument("--ema", type=float, default=0.999)
    ap.add_argument("--max_steps", type=int, default=0, help="stop after N steps (0 = no limit)")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--workers", type=int, default=2)
    a = ap.parse_args(argv)

    torch.manual_seed(0)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    if a.synthetic:
        imgs, words = synthetic(a.synthetic, a.size)
    else:
        parts = [load_cifar(a.cifar, a.size)] if a.cifar else []
        parts += [load_utk(a.utk, a.size)] if a.utk else []
        if not parts:
            raise SystemExit("give --cifar and/or --utk (or --synthetic N)")
        imgs = np.concatenate([p[0] for p in parts])
        words = [w for p in parts for w in p[1]]
    ds = WordImages(imgs, words)
    counts = ds.y.sum(0)
    print("words never seen in training:", [VOCAB[i] for i in range(V) if counts[i] == 0][:20])
    dl = DataLoader(ds, batch_size=a.batch, shuffle=True, drop_last=len(ds) >= a.batch,
                    num_workers=0 if a.synthetic else a.workers, pin_memory=dev == "cuda")
    mults, attn = ((1, 2, 2), (16,)) if a.size == 32 else ((1, 2, 2, 4), (16, 8))
    model = UNet(base=a.base, mults=mults, attn_res=attn, blocks=a.blocks, img_size=a.size).to(dev)
    ema = copy.deepcopy(model).eval().requires_grad_(False)
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=0.0)
    scaler = torch.amp.GradScaler("cuda", enabled=dev == "cuda")
    abar = torch.tensor(alphas_cumprod(T_DEFAULT), dtype=torch.float32, device=dev)
    os.makedirs(a.out, exist_ok=True)
    ckpt_path = os.path.join(a.out, "ckpt.pt")
    step, start_epoch = 0, 0
    if a.resume and os.path.exists(ckpt_path):
        ck = torch.load(ckpt_path, map_location=dev)
        model.load_state_dict(ck["model"]); ema.load_state_dict(ck["ema"]); opt.load_state_dict(ck["opt"])
        step, start_epoch = ck["step"], ck["epoch"] + 1
        print(f"resumed at epoch {start_epoch}, step {step}")
    print(f"device={dev} images={len(ds)} params={sum(p.numel() for p in model.parameters())/1e6:.1f}M")

    t0 = time.time()
    for epoch in range(start_epoch, a.epochs):
        model.train()
        losses = []
        for x, y in dl:
            x, y = x.to(dev, non_blocking=True), y.to(dev, non_blocking=True)
            t = torch.randint(0, T_DEFAULT, (x.shape[0],), device=dev)
            noise = torch.randn_like(x)
            ab = abar[t][:, None, None, None]
            xt = ab.sqrt() * x + (1 - ab).sqrt() * noise
            yd = drop_labels(y, a.p_uncond)
            with torch.autocast(device_type="cuda", dtype=torch.float16, enabled=dev == "cuda"):
                pred = model(xt, t, yd)
                loss = F.mse_loss(pred.float(), noise)
            opt.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            with torch.no_grad():
                d = min(a.ema, (1 + step) / (10 + step))
                for pe, pm in zip(ema.parameters(), model.parameters()):
                    pe.mul_(d).add_(pm.detach(), alpha=1 - d)
            losses.append(loss.item())
            step += 1
            if a.max_steps and step >= a.max_steps:
                break
        print(f"epoch {epoch+1}/{a.epochs} step {step} loss {np.mean(losses):.4f} ({time.time()-t0:.0f}s)", flush=True)
        torch.save({"model": model.state_dict(), "ema": ema.state_dict(), "opt": opt.state_dict(),
                    "step": step, "epoch": epoch, "config": model.config, "vocab": VOCAB}, ckpt_path)
        if a.max_steps and step >= a.max_steps:
            break
    with open(os.path.join(a.out, "train_info.json"), "w") as f:
        json.dump({"steps": step, "images": len(ds), "config": model.config, "T": T_DEFAULT, "vocab": VOCAB}, f, indent=2)
    print("saved", ckpt_path)
    return ckpt_path


if __name__ == "__main__":
    main()
