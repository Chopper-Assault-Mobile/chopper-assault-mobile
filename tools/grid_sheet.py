"""Zoomed sheet of game sprites with an 8-pixel grid, for measuring pivots and muzzles.

Usage: python grid_sheet.py <out.png> <scale> <cols> <key> [key ...]
Keys are sprite names in game/public/assets/img (without .png).
"""
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
IMG = os.path.join(ROOT, "game", "public", "assets", "img")

out, scale, cols = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
keys = sys.argv[4:]
imgs = [(k, Image.open(os.path.join(IMG, k + ".png")).convert("RGBA")) for k in keys]
cw = max(im.width for _, im in imgs) * scale + 10
ch = max(im.height for _, im in imgs) * scale + 26
rows = (len(imgs) + cols - 1) // cols
sheet = Image.new("RGBA", (cols * cw, rows * ch), (90, 90, 110, 255))
d = ImageDraw.Draw(sheet)
for n, (k, im) in enumerate(imgs):
    x0, y0 = (n % cols) * cw + 4, (n // cols) * ch + 16
    big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    sheet.alpha_composite(big, (x0, y0))
    for gy in range(0, im.height + 1, 8):
        d.line([(x0, y0 + gy * scale), (x0 + im.width * scale, y0 + gy * scale)], fill=(255, 255, 255, 80))
    for gx in range(0, im.width + 1, 8):
        d.line([(x0 + gx * scale, y0), (x0 + gx * scale, y0 + im.height * scale)], fill=(255, 255, 255, 80))
    d.text((x0, y0 - 14), "%s %dx%d" % (k.replace("gun_", ""), im.width, im.height), fill=(255, 255, 0, 255))
sheet.save(out)
print(out, sheet.size)
