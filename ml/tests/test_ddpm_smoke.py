"""Tiny CPU run of the whole Part B path: train 2 steps -> ONNX export -> DDIM sampling -> PNG."""
import numpy as np
import pytest

torch = pytest.importorskip("torch")


def test_train_export_sample(tmp_path):
    from ml.gen.ddim import Generator
    from ml.gen.export_onnx import export
    from ml.gen.schedule import alphas_cumprod, ddim_timesteps
    from ml.gen.train import drop_labels, main, parse_utk_name
    from ml.gen.unet import UNet
    from ml.gen.vocab import V

    assert parse_utk_name("26_1_2_20170116174525125.jpg") == (26, 1, 2)
    assert parse_utk_name("bad_name.jpg") is None
    abar = alphas_cumprod(1000)
    assert abar[0] > 0.99 and abar[-1] < 1e-3 and np.all(np.diff(abar) < 0)
    assert list(ddim_timesteps(1000, 5)) == [999, 749, 500, 250, 0]
    y = torch.ones(2000, V)
    kept = drop_labels(y, 0.1)
    assert 0.75 < kept.mean() < 0.86 and (kept.sum(1) == 0).float().mean() > 0.05

    m = UNet(base=16, blocks=1)
    w = torch.zeros(2, V); w[0, 3] = 1
    assert m(torch.randn(2, 3, 32, 32), torch.tensor([1, 999]), w).shape == (2, 3, 32, 32)
    m64 = UNet(base=16, blocks=1, mults=(1, 2, 2, 4), attn_res=(16, 8), img_size=64)
    assert m64(torch.randn(1, 3, 64, 64), torch.tensor([5]), w[:1]).shape == (1, 3, 64, 64)

    ckpt = main(["--synthetic", "8", "--epochs", "1", "--base", "16", "--blocks", "1", "--batch", "4",
                 "--max_steps", "2", "--out", str(tmp_path)])
    onnx_path = str(tmp_path / "circuitsim-gen.onnx")
    meta = export(ckpt, onnx_path)
    assert len(meta["sha256"]) == 64 and len(meta["vocab"]) == V
    g = Generator(onnx_path, threads=2)
    imgs = g.sample(["dog", "animal"], steps=5, guidance=2.0, seed=0)
    assert imgs.shape == (1, 32, 32, 3) and imgs.dtype == np.uint8
    assert np.array_equal(imgs, g.sample(["dog", "animal"], steps=5, guidance=2.0, seed=0))  # seeded = repeatable
    r = g.generate_png("a red car", steps=5, seed=1)
    assert r["png"][:8] == b"\x89PNG\r\n\x1a\n" and "automobile" in r["parsed"]["words"]

    with open(onnx_path, "ab") as f:  # a tampered ONNX file is refused
        f.write(b"x")
    with pytest.raises(ValueError, match="sha256"):
        Generator(onnx_path)
