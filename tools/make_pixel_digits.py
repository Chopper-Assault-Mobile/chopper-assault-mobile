"""Draws the game's own pixel numbers and a few capitals: game/src/fonts/ha3-digits-400.ttf and -600.ttf.

The pixel lettering (Pixelify Sans) has a 5, 2, 7 and Z that are hard to tell from S, Z, 1 and each
other, which matters for scores and level names, a B that reads as G, a C that reads as O and a T like
an arrow. These are drawn for this game on the same grid
(5 x 7 pixels, same pixel size, spacing and baseline), so they sit in a line of it unnoticed.

Run:  python3 tools/make_pixel_digits.py      (no extra packages needed)
"""
import struct
from pathlib import Path

GLYPHS = {
    "0": ".###. #...# #...# #...# #...# #...# .###.",
    "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
    "2": ".###. #...# ....# ...#. ..#.. .#... #####",
    "3": "####. ....# ....# .###. ....# ....# ####.",
    "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.",
    "5": "##### #.... ####. ....# ....# #...# .###.",
    "6": "..##. .#... #.... ####. #...# #...# .###.",
    "7": "##### ....# ....# ...#. ..#.. ..#.. ..#..",
    "8": ".###. #...# #...# .###. #...# #...# .###.",
    "9": ".###. #...# #...# .#### ....# ...#. .##..",
    "Z": "##### ....# ...#. ..#.. .#... #.... #####",
    "B": "####. #...# #...# ####. #...# #...# ####.",
    "C": ".###. #...# #.... #.... #.... #...# .###.",
    "E": "##### #.... #.... ####. #.... #.... #####",
    "G": ".###. #...# #.... #.### #...# #...# .###.",
    "H": "#...# #...# #...# ##### #...# #...# #...#",
    "T": "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
}
# weight: (left edge, step across, pixel width, bottom, step up, pixel height, advance), measured in Pixelify Sans
GRIDS = {400: (60, 91, 101, -12, 90.33, 101, 586), 600: (61, 89.25, 118, -11, 87.33, 123, 597)}


def outlines(rows, grid):
    """One rectangle for each unbroken run of pixels in a row; touching pixels overlap a little."""
    left, dx, w, bottom, dy, h, _ = grid
    boxes = []
    for r, row in enumerate(rows):
        x = 0
        while x < 5:
            if row[x] != "#":
                x += 1
                continue
            end = x
            while end + 1 < 5 and row[end + 1] == "#":
                end += 1
            y0 = round(bottom + (6 - r) * dy)
            boxes.append((round(left + x * dx), y0, round(left + end * dx) + w, y0 + h))
            x = end + 1
    return boxes


def glyf(boxes):
    if not boxes:
        return b""
    pts = [p for a, b, c, d in boxes for p in ((a, b), (a, d), (c, d), (c, b))]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    out = struct.pack(">hhhhh", len(boxes), min(xs), min(ys), max(xs), max(ys))
    out += b"".join(struct.pack(">H", i * 4 + 3) for i in range(len(boxes))) + struct.pack(">H", 0)
    out += bytes([1]) * len(pts)
    for vals in (xs, ys):
        last = 0
        for v in vals:
            out += struct.pack(">h", v - last)
            last = v
    return out + b"\0" * (-len(out) % 4)


def font(weight):
    grid = GRIDS[weight]
    adv = grid[6]
    chars = sorted(GLYPHS)
    drawn = [[(60, 0, 460, 640)]] + [outlines(GLYPHS[c].split(), grid) for c in chars]
    data, loca = b"", [0]
    for b in drawn:
        data += glyf(b)
        loca.append(len(data))
    n = len(drawn)
    segs = [(ord(c), i + 1) for i, c in enumerate(chars)] + [(0xFFFF, 0)]
    sc = len(segs)
    p = 1
    while p * 2 <= sc:
        p *= 2
    sub = struct.pack(">HHHH", sc * 2, p * 2, p.bit_length() - 1, sc * 2 - p * 2)
    sub += b"".join(struct.pack(">H", c) for c, _ in segs) + b"\0\0" + b"".join(struct.pack(">H", c) for c, _ in segs)
    sub += b"".join(struct.pack(">H", (g - c) & 0xFFFF if g else 1) for c, g in segs) + b"\0\0" * sc
    sub = struct.pack(">HHH", 4, len(sub) + 6, 0) + sub
    family, style = "HA3 Digits", "Bold" if weight > 500 else "Regular"
    names = [(1, family), (2, style), (3, f"{family} {weight}"), (4, f"{family} {weight}"), (5, "Version 1.0"), (6, f"HA3Digits-{weight}")]
    store, recs = b"", b""
    for nid, text in names:
        raw = text.encode("utf-16-be")
        recs += struct.pack(">HHHHHH", 3, 1, 0x409, nid, len(raw), len(store))
        store += raw
    tables = {
        "OS/2": struct.pack(">HhHHHhhhhhhhhhhh10sIIII4sHHHhhhHHIIhhHHH", 4, adv, weight, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350,
                            50, 300, 0, bytes(10), 1, 0, 0, 0, b"HA3 ", 0x20 if weight > 500 else 0x40, 0x30, 0x5A, 920, -280, 0,
                            920, 280, 1, 0, 450, 700, 0, 32, 1),
        "cmap": struct.pack(">HHHHI", 0, 1, 3, 1, 12) + sub,
        "glyf": data,
        "head": struct.pack(">IIIIHHQQhhhhHHhhh", 0x10000, 0x10000, 0, 0x5F0F3CF5, 3, 1000, 3600000000, 3600000000, 0, -20, 600, 660,
                            1 if weight > 500 else 0, 8, 2, 1, 0),
        "hhea": struct.pack(">IhhhHhhhhhh8xhH", 0x10000, 920, -280, 0, adv, 0, 0, 600, 1, 0, 0, 0, n),
        "hmtx": b"".join(struct.pack(">Hh", adv, min((b[0] for b in d), default=0)) for d in drawn),
        "loca": b"".join(struct.pack(">I", v) for v in loca),
        "maxp": struct.pack(">IHHHHHHHHHHHHHH", 0x10000, n, max(len(d) for d in drawn) * 4, max(len(d) for d in drawn), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0),
        "name": struct.pack(">HHH", 0, len(names), 6 + 12 * len(names)) + recs + store,
        "post": struct.pack(">IIhhIIIII", 0x30000, 0, -100, 50, 0, 0, 0, 0, 0),
    }

    def checksum(b):
        b += b"\0" * (-len(b) % 4)
        return sum(struct.unpack(f">{len(b) // 4}I", b)) & 0xFFFFFFFF

    k = len(tables)
    p = 1
    while p * 2 <= k:
        p *= 2
    head = struct.pack(">IHHHH", 0x10000, k, p * 16, p.bit_length() - 1, (k - p) * 16)
    off, directory, body = 12 + 16 * k, b"", b""
    for tag in sorted(tables):
        t = tables[tag]
        directory += struct.pack(">4sIII", tag.encode(), checksum(t), off + len(body), len(t))
        body += t + b"\0" * (-len(t) % 4)
    whole = bytearray(head + directory + body)
    at = whole.index(tables["head"])
    whole[at + 8:at + 12] = struct.pack(">I", (0xB1B0AFBA - checksum(bytes(whole))) & 0xFFFFFFFF)
    return bytes(whole)


out = Path(__file__).resolve().parent.parent / "game" / "src" / "fonts"
out.mkdir(exist_ok=True)
for w in GRIDS:
    (out / f"ha3-digits-{w}.ttf").write_bytes(font(w))
    print(f"ha3-digits-{w}.ttf", (out / f"ha3-digits-{w}.ttf").stat().st_size, "bytes")
