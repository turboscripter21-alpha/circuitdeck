"""Noise schedule shared by training (PyTorch) and sampling (NumPy on the Pi).

Cosine schedule (Nichol & Dhariwal 2021), written here from the formula.
NumPy only, so the Pi never needs PyTorch.
"""
import numpy as np

T_DEFAULT = 1000


def alphas_cumprod(T: int = T_DEFAULT, s: float = 0.008) -> np.ndarray:
    """alpha_bar[t] for t = 0..T-1 (float64)."""
    steps = np.arange(T + 1, dtype=np.float64)
    f = np.cos(((steps / T) + s) / (1 + s) * np.pi / 2) ** 2
    abar = f / f[0]
    betas = np.clip(1 - abar[1:] / abar[:-1], 0.0, 0.999)
    return np.cumprod(1.0 - betas)


def ddim_timesteps(T: int, steps: int) -> np.ndarray:
    """Evenly spaced timesteps, descending, e.g. T=1000, steps=20 -> 999, 948, ..., 0."""
    steps = max(1, min(int(steps), T))
    ts = np.linspace(0, T - 1, steps).round().astype(np.int64)
    return np.unique(ts)[::-1]
