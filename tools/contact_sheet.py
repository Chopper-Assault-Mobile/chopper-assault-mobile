"""Make a labelled contact sheet of extracted media. Usage: contact_sheet.py <media_dir> <out.png> <scale> <id> [id ...] (ranges a-b ok)"""
import sys, glob, os
from PIL import Image, ImageDraw
media, out, scale = sys.argv[1], sys.argv[2], int(sys.argv[3])
ids = []
for a in sys.argv[4:]:
    if "-" in a:
        lo, hi = a.split("-"); ids += list(range(int(lo), int(hi) + 1))
    else:
        ids.append(int(a))
imgs = []
for i in ids:
    g = glob.glob(os.path.join(media, f"Media_{i}__*.png"))
    if g:
        im = Image.open(g[0]).convert("RGBA")
        imgs.append((i, im.resize((im.width * scale, im.height * scale), Image.NEAREST)))
pad, label = 6, 12
cols = min(len(imgs), max(1, 1400 // (max(im.width for _, im in imgs) + pad)))
rows = (len(imgs) + cols - 1) // cols
cw = max(im.width for _, im in imgs) + pad
ch = max(im.height for _, im in imgs) + pad + label
sheet = Image.new("RGBA", (cols * cw, rows * ch), (255, 0, 255, 255))
d = ImageDraw.Draw(sheet)
for n, (i, im) in enumerate(imgs):
    x, y = (n % cols) * cw, (n // cols) * ch
    d.rectangle([x, y, x + cw - 2, y + ch - 2], fill=(90, 90, 110, 255))
    sheet.alpha_composite(im, (x + 2, y + label))
    d.text((x + 2, y), str(i), fill=(255, 255, 0, 255))
sheet.save(out)
print(out, sheet.size)
