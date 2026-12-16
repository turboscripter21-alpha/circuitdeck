#!/usr/bin/env python3
"""Crop the renders from tests/trio-render.mjs to their alpha box and save WebP stills
for /welcome/dial/ and /welcome/inside/ in welcome/_trio/img/.
   python3 tests/trio-pack.py /tmp/trio-raw"""
import sys, os, glob
from PIL import Image
RAW = sys.argv[1] if len(sys.argv) > 1 else '/tmp/trio-raw'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'welcome', '_trio', 'img')
os.makedirs(OUT, exist_ok=True)
def bbox(ims):
    bs = [im.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox() for im in ims]
    bs = [b for b in bs if b]
    return (min(b[0] for b in bs), min(b[1] for b in bs), max(b[2] for b in bs), max(b[3] for b in bs))
def save(im, name, widths, q=80):
    for w in widths:
        x = im if im.width <= w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        p = os.path.join(OUT, f'{name}-{w}.webp'); x.save(p, 'WEBP', quality=(70 if w >= 900 else q), method=6)
        print(f'{name}-{w}.webp {x.width}x{x.height} {os.path.getsize(p)//1024} KB')
load = lambda n: Image.open(os.path.join(RAW, n + '.png')).convert('RGBA')
for n in ['esp32', 'pi5', 'both', 'sandbox']:
    im = load(n); im = im.crop(bbox([im])); save(im, n, [560, 960])
xp = {n: load('xp-' + n) for n in ['pcb', 'back', 'front', 'module', 'shield', 'shadow-full']}
b = bbox(list(xp.values()))
for n, im in xp.items():
    save(im.crop(b), 'xp-' + n, [520, 900])
for n in ['led', 'dht22', 'oled', 'oled-hello', 'cam3', 'ring']:
    im = load('part-' + n); im = im.crop(bbox([im])); save(im, 'part-' + n, [320])
