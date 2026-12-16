"""Our own keyword-conditioned U-Net for a small DDPM (written from scratch).

eps = UNet(x_t, t, words)      words: multi-hot float [B, V] over vocab.VOCAB
The condition is the SUM of the learned embeddings of the words present
(a bias-free Linear on the multi-hot vector). All-zero words = unconditional,
used for classifier-free guidance.
"""
import math

import torch
import torch.nn as nn
import torch.nn.functional as F

from .vocab import V


def timestep_embedding(t: torch.Tensor, dim: int) -> torch.Tensor:
    half = dim // 2
    freqs = torch.exp(-math.log(10000.0) * torch.arange(half, device=t.device, dtype=torch.float32) / half)
    args = t.float()[:, None] * freqs[None, :]
    return torch.cat([torch.sin(args), torch.cos(args)], dim=1)


def norm(ch: int) -> nn.GroupNorm:
    return nn.GroupNorm(min(32, ch // 4), ch)


class ResBlock(nn.Module):
    def __init__(self, cin: int, cout: int, emb_dim: int, dropout: float = 0.1):
        super().__init__()
        self.n1, self.c1 = norm(cin), nn.Conv2d(cin, cout, 3, padding=1)
        self.emb = nn.Linear(emb_dim, cout * 2)  # scale and shift
        self.n2, self.c2 = norm(cout), nn.Conv2d(cout, cout, 3, padding=1)
        self.drop = nn.Dropout(dropout)
        self.skip = nn.Conv2d(cin, cout, 1) if cin != cout else nn.Identity()
        nn.init.zeros_(self.c2.weight)
        nn.init.zeros_(self.c2.bias)

    def forward(self, x, emb):
        h = self.c1(F.silu(self.n1(x)))
        scale, shift = self.emb(F.silu(emb))[:, :, None, None].chunk(2, dim=1)
        h = self.n2(h) * (1 + scale) + shift
        h = self.c2(self.drop(F.silu(h)))
        return h + self.skip(x)


class Attention(nn.Module):
    def __init__(self, ch: int, heads: int = 4):
        super().__init__()
        self.heads = heads
        self.n = norm(ch)
        self.qkv = nn.Conv2d(ch, ch * 3, 1)
        self.out = nn.Conv2d(ch, ch, 1)
        nn.init.zeros_(self.out.weight)
        nn.init.zeros_(self.out.bias)

    def forward(self, x):
        b, c, h, w = x.shape
        q, k, v = self.qkv(self.n(x)).reshape(b, 3, self.heads, c // self.heads, h * w).unbind(1)
        attn = torch.softmax(torch.einsum("bhdi,bhdj->bhij", q, k) / math.sqrt(c // self.heads), dim=-1)
        o = torch.einsum("bhij,bhdj->bhdi", attn, v).reshape(b, c, h, w)
        return x + self.out(o)


class UNet(nn.Module):
    def __init__(self, base: int = 64, mults=(1, 2, 2), attn_res=(16,), blocks: int = 2,
                 img_size: int = 32, dropout: float = 0.1, vocab_size: int = V):
        super().__init__()
        self.config = dict(base=base, mults=list(mults), attn_res=list(attn_res), blocks=blocks,
                           img_size=img_size, dropout=dropout, vocab_size=vocab_size)
        emb = base * 4
        self.base = base
        self.t_mlp = nn.Sequential(nn.Linear(base, emb), nn.SiLU(), nn.Linear(emb, emb))
        self.word_emb = nn.Linear(vocab_size, emb, bias=False)  # sum of word embeddings
        self.inp = nn.Conv2d(3, base, 3, padding=1)

        self.down = nn.ModuleList()
        chans, ch, res = [base], base, img_size
        for i, m in enumerate(mults):
            for _ in range(blocks):
                layer = nn.ModuleList([ResBlock(ch, base * m, emb, dropout)])
                ch = base * m
                if res in attn_res:
                    layer.append(Attention(ch))
                self.down.append(layer)
                chans.append(ch)
            if i != len(mults) - 1:
                self.down.append(nn.ModuleList([nn.Conv2d(ch, ch, 3, stride=2, padding=1)]))
                chans.append(ch)
                res //= 2

        self.mid1, self.mid_attn, self.mid2 = ResBlock(ch, ch, emb, dropout), Attention(ch), ResBlock(ch, ch, emb, dropout)

        self.up = nn.ModuleList()
        for i, m in reversed(list(enumerate(mults))):
            for _ in range(blocks + 1):
                layer = nn.ModuleList([ResBlock(ch + chans.pop(), base * m, emb, dropout)])
                ch = base * m
                if res in attn_res:
                    layer.append(Attention(ch))
                self.up.append(layer)
            if i != 0:
                self.up.append(nn.ModuleList([nn.Upsample(scale_factor=2, mode="nearest"),
                                              nn.Conv2d(ch, ch, 3, padding=1)]))
                res *= 2
        self.out = nn.Sequential(norm(ch), nn.SiLU(), nn.Conv2d(ch, 3, 3, padding=1))
        nn.init.zeros_(self.out[-1].weight)
        nn.init.zeros_(self.out[-1].bias)

    def forward(self, x, t, words):
        emb = self.t_mlp(timestep_embedding(t, self.base))
        emb = emb + self.word_emb(words)
        h = self.inp(x)
        hs = [h]
        for layer in self.down:
            if isinstance(layer[0], ResBlock):
                h = layer[0](h, emb)
                for extra in layer[1:]:
                    h = extra(h)
            else:
                h = layer[0](h)
            hs.append(h)
        h = self.mid2(self.mid_attn(self.mid1(h, emb)), emb)
        for layer in self.up:
            if isinstance(layer[0], ResBlock):
                h = layer[0](torch.cat([h, hs.pop()], dim=1), emb)
                for extra in layer[1:]:
                    h = extra(h)
            else:
                h = layer[1](layer[0](h))
        return self.out(h)
