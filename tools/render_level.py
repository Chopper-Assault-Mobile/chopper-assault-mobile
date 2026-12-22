"""Render a whole level to a PNG to check the tile mapping.

Usage: python render_level.py <levels.json> <media_dir> <level_index> <out.png> [scale]
"""
import glob
import json
import os
import sys

from PIL import Image

from tilesets import tile_media

levels = json.load(open(sys.argv[1]))
media = sys.argv[2]
lv = levels[int(sys.argv[3])]
out = sys.argv[4]
scale = float(sys.argv[5]) if len(sys.argv) > 5 else 1


def uncompress(s):
    c = [int(float(x)) for x in s.split(",") if x != ""]
    w, h = c[0], c[1]
    c = c[2:]
    u = []
    i = 0
    while i < len(c):
        n = c[i]
        if n < 0:
            u += [c[i + 1]] * (-n)
            i += 2
        else:
            u.append(n)
            i += 1
    u += [0] * (w * h - len(u))
    return [[u[y * w + x] for x in range(w)] for y in range(h)], w, h


tm = tile_media(lv["t"])
cache = {}


def tile(n):
    if n not in cache:
        mid = tm.get(n)
        g = glob.glob(os.path.join(media, f"Media_{mid}__*.png")) if mid else []
        cache[n] = Image.open(g[0]).convert("RGBA") if g else None
    return cache[n]


fgmap, w, h = uncompress(lv["d"])
bgmap, bw, bh = uncompress(lv["b"])
img = Image.new("RGBA", (w * 32 + 2, h * 32 + 2), (60, 70, 90, 255))
missing = set()
for layer, lw, lh in ((bgmap, bw, bh), (fgmap, w, h)):
    for y in range(min(lh, h)):
        for x in range(min(lw, w)):
            n = layer[y][x]
            if n:
                t = tile(n)
                if t is None:
                    missing.add(n)
                else:
                    img.alpha_composite(t, (x * 32, y * 32))
if scale != 1:
    img = img.resize((int(img.width * scale), int(img.height * scale)), Image.NEAREST)
img.save(out)
used = sorted({n for row in fgmap for n in row} | {n for row in bgmap for n in row})
print(lv["name"], f"{w}x{h}", "bg", f"{bw}x{bh}", "max tile", used[-1], "missing", sorted(missing))
