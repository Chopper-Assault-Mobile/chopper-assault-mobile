"""App icons: the game's helicopters from new angles, inked and dirty, with the leaning lettering.

Run:  python3 tools/make_grit.py FOLDER [NUMBER ...]      draws them, 1024 x 1024 (needs node on the PATH)

Drawn on 128 x 128, so every dot is eight across. The helicopters come from chopper_ink.mjs.
"""
import json
import math
import os
import random
import subprocess
import sys
import tempfile

from make_icons import N, art, text
from make_logo import BLACK, GREEN, PALE
from make_scenes import noise
from pixels import bigger, canvas, disc, paste, poly, rect, write

POSES = {
    "sunset": dict(rimAt=0.22, model="scout", yaw=-58, pitch=-20, roll=-24, dist=5.3, fov=51, x=0.12, y=0.86, turn=0.1, tint=[1.06, 0.88, 0.72], rimColour="ffc860", rim=[0.8, 0.35, -0.5], light=[0.5, 0.8, 0.35]),
    "storm": dict(rimAt=0.24, model="gunship", yaw=-64, pitch=-20, roll=-20, dist=5.5, fov=51, x=0.0, y=0.78, turn=0.12, tint=[0.94, 1.0, 1.0], rimColour="dcecec", rim=[-0.6, 0.5, -0.5], light=[0.2, 0.9, 0.4]),
    "breakout": dict(rimAt=0.2, model="scout", yaw=-138, pitch=-28, roll=15, dist=5.25, fov=52, x=-0.12, y=0.98, turn=0.05, tint=[1.1, 0.94, 0.76], rimColour="ffb84c", rim=[0.7, 0.4, -0.5], light=[-0.3, 0.85, 0.45]),
    "canyon": dict(rimAt=0.24, model="gunship", yaw=-44, pitch=-12, roll=24, dist=5.9, fov=50, x=0.16, y=0.78, turn=0.05, tint=[1.08, 0.94, 0.8], rimColour="ffe2b0", rim=[-0.7, 0.5, -0.4], light=[0.4, 0.8, 0.4]),
    "night": dict(rimAt=0.2, model="scout", yaw=-120, pitch=-10, roll=22, dist=5.4, fov=51, x=0.0, y=0.86, turn=0.02, tint=[0.6, 0.76, 0.86], rimColour="c4e0ee", rim=[0.8, 0.6, -0.4], light=[0.3, 0.8, 0.3]),
    "logo": dict(model="scout", yaw=-58, pitch=-19, roll=-22, dist=5.4, fov=49, x=0.05, y=0.88, turn=0.1, dirt=0.5, outline=0),
    "attack": dict(rimAt=0.2, model="gunship", yaw=-140, pitch=-24, roll=20, dist=5.35, fov=52, x=-0.12, y=0.92, turn=0.05, tint=[1.08, 0.95, 0.8], rimColour="ffb04c", rim=[0.7, 0.5, -0.5], light=[-0.2, 0.9, 0.45]),
    "chosen": dict(rimAt=0.22, model="gunship", yaw=-140, pitch=-24, roll=20, dist=5.35, fov=52, x=-0.12, y=0.92, turn=0.05, tint=[1.0, 1.0, 0.8], rimColour="f2eebc", rim=[0.7, 0.5, -0.5], light=[-0.2, 0.9, 0.45]),
    "jungle": dict(model="scout", yaw=-46, pitch=-13, roll=26, dist=5.6, fov=50, x=0.12, y=0.86, turn=0.05, tint=[0.86, 0.98, 0.72], rimColour="e6f0a0", rim=[-0.7, 0.6, -0.4], light=[0.2, 0.9, 0.3]),
    "far": dict(model="scout", yaw=-30, pitch=-10, roll=-8, dist=26, fov=50, x=0, y=0, turn=0.1),
}
_drawn = {}


def chopper(name):
    """A picture of the helicopter, and where its guns and nose are."""
    if name not in _drawn:
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "poses.json"), "w") as f:
                json.dump({name: POSES[name]}, f)
            here = os.path.dirname(os.path.abspath(__file__))
            subprocess.run(["node", os.path.join(here, "chopper_ink.mjs"), os.path.join(d, "poses.json"), d], check=True)
            b = open(os.path.join(d, name + ".rgba"), "rb").read()
            pic = [[tuple(b[(y * N + x) * 4:(y * N + x) * 4 + 4]) for x in range(N)] for y in range(N)]
            _drawn[name] = pic, json.load(open(os.path.join(d, name + ".points.json")))
    return _drawn[name]


# ------------------------------------------------------------------ rough paint
def mottled(tones, value, seed, rough=0.5, big=34, small=7):
    """Flat tones with torn edges: `value(x, y)` runs 0 to 1, dark to light."""
    a, b, rnd = noise(seed, big), noise(seed + 5, small), random.Random(seed)
    img = canvas(N, N)
    for y in range(N):
        for x in range(N):
            v = value(x, y) + (a(x, y) * 0.6 + b(x, y) * 0.4 - 0.5) * rough + ((x + y) % 2 - 0.5) * 0.05 + rnd.uniform(-0.02, 0.02)
            img[y][x] = (*tones[max(0, min(len(tones) - 1, int(v * len(tones))))], 255)
    return img


def burst(x, y, cx, cy, count, turn=0.0):
    return 1 if (math.atan2(y + 0.5 - cy, x + 0.5 - cx) / (2 * math.pi) * count + turn) % 1 < 0.5 else 0


FLAME = ((0.86, (255, 250, 206)), (0.68, (255, 220, 92)), (0.52, (250, 146, 30)), (0.38, (196, 62, 16)), (0.26, (96, 26, 14)), (0.12, (34, 18, 16)))
SOOT = ((0.62, (50, 42, 40)), (0.4, (38, 31, 30)), (0.16, (26, 21, 21)))
MIST = ((0.6, (206, 200, 178)), (0.42, (166, 160, 140)), (0.2, (122, 118, 104)))


def cloud(img, cx, cy, r, seed, tones=FLAME, squash=1.0, rough=0.95):
    """Fire or smoke with ragged edges."""
    a, b = noise(seed, 13), noise(seed + 3, 5)
    for y in range(max(0, int(cy - r * 1.4)), min(N, int(cy + r * 1.4))):
        for x in range(max(0, int(cx - r * 1.4)), min(N, int(cx + r * 1.4))):
            v = 1 - math.hypot(x + 0.5 - cx, (y + 0.5 - cy) / squash) / r + (a(x, y) * 0.6 + b(x, y) * 0.4 - 0.5) * rough + ((x + y) % 2 - 0.5) * 0.06
            for at, c in tones:
                if v > at:
                    img[y][x] = (*c, 255)
                    break


def plume(img, points, seed, tones=SOOT):
    """Smoke rising through these points, (x, y, size), billowing."""
    rnd = random.Random(seed)
    for (x0, y0, r0), (x1, y1, r1) in zip(points, points[1:]):
        for i in range(7):
            t = i / 7
            q = r0 + (r1 - r0) * t
            cloud(img, x0 + (x1 - x0) * t + rnd.uniform(-0.35, 0.35) * q, y0 + (y1 - y0) * t, q * rnd.uniform(0.75, 1.1), rnd.randrange(999), tones, rough=1.1)


def flash(img, x, y, r, seed=1):
    """A muzzle flash: a ragged star."""
    rnd = random.Random(seed)
    for far, c in ((1.0, (214, 84, 18, 255)), (0.72, (255, 190, 54, 255)), (0.42, (255, 252, 220, 255))):
        spin, pts = rnd.uniform(0, 1), []
        for i in range(16):
            q = r * far * (rnd.uniform(0.8, 1.15) if i % 2 == 0 else 0.42)
            pts.append((x + q * math.cos((i + spin) * math.pi / 8), y + q * math.sin((i + spin) * math.pi / 8)))
        poly(img, pts, c)


def tracer(img, x0, y0, x1, y1, w0=0.6, w1=1.8, start=0.25, core=(255, 248, 200), halo=(255, 156, 40)):
    n = int(math.hypot(x1 - x0, y1 - y0) * 2)
    for i in range(int(n * start), n):
        t = i / n
        x, y, w = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w0 + (w1 - w0) * t
        for v in range(int(y - w), int(y + w) + 1):
            for u in range(int(x - w), int(x + w) + 1):
                if 0 <= u < N and 0 <= v < N and math.hypot(u + 0.5 - x, v + 0.5 - y) < w:
                    img[v][u] = (*(core if math.hypot(u + 0.5 - x, v + 0.5 - y) < w * 0.6 else halo), 255)


def embers(img, count, seed, cx=64, cy=50, near=20, far=78, tones=((255, 220, 110), (255, 140, 40), (200, 70, 20))):
    rnd = random.Random(seed)
    for _ in range(count):
        a, q = rnd.uniform(0, 2 * math.pi), rnd.uniform(near, far)
        x, y, c, n = int(cx + q * math.cos(a)), int(cy + q * math.sin(a)), rnd.choice(tones), rnd.choice((1, 1, 2, 3))
        for i in range(n):
            u, v = int(x + i * math.cos(a)), int(y + i * math.sin(a))
            if 0 <= u < N and 0 <= v < N:
                img[v][u] = (*c, 255)


def shrapnel(img, count, seed, cx=64, cy=48, near=34, far=70, c=(20, 14, 12, 255)):
    rnd = random.Random(seed)
    for _ in range(count):
        a, q, z, t = rnd.uniform(0, 2 * math.pi), rnd.uniform(near, far), rnd.uniform(1.4, 4.2), rnd.uniform(0, 6)
        x, y = cx + q * math.cos(a), cy + q * math.sin(a)
        poly(img, [(x + z * k * math.cos(t + g), y + z * k * math.sin(t + g)) for g, k in ((0, 1), (1.9, 0.6), (3.0, 1.1), (4.6, 0.5))], c)


def grime(img, seed, dirt=0.4, edge=0.6, grain=6, scratches=9, keep=()):
    """Stains, scratches, worn specks and dark corners over everything. Bright fire stays bright."""
    rnd, a, b = random.Random(seed), noise(seed, 26), noise(seed + 9, 6)
    for y in range(N):
        for x in range(N):
            p, s = img[y][x], a(x, y) * 0.6 + b(x, y) * 0.4
            k = 1 - max(0, s - 0.55) * 2.0 * dirt
            k *= 1 - max(0, math.hypot(x - 63.5, y - 63.5) / 90 - 0.5) ** 1.5 * 1.9 * edge
            hot = min(1, max(0, min(p[0], p[1] * 1.2) - 190) / 60)
            k, g = 1 - (1 - k) * (1 - 0.7 * hot), rnd.uniform(-grain, grain)
            img[y][x] = (*(max(0, min(255, round(c * k + g))) for c in p[:3]), 255)
    for _ in range(scratches):
        x, y, n, s, tone = rnd.uniform(0, N), rnd.uniform(0, N), rnd.randrange(5, 24), rnd.uniform(-0.7, 0.7), rnd.choice((32, 32, -44))
        for i in range(n):
            u, v = int(x + i), int(y + i * s)
            if 0 <= u < N and 0 <= v < N and rnd.random() < 0.8:
                img[v][u] = (*(max(0, min(255, c + tone)) for c in img[v][u][:3]), 255)


# ------------------------------------------------------------------ the lettering
def worn(tones, seed, wear=0.5, bare=None):
    """Letter paint in bands from top to bottom, with rough joins, stains and chips.
    `tones`: (how far down it goes, colour), then what shows where it has chipped."""
    chip, stain, rnd = noise(seed, 4), noise(seed + 2, 11), random.Random(seed)

    def colour(x, y, k):
        k += (chip(x * 2, y * 2) - 0.5) * 0.24
        c = next((c for at, c in tones if k < at), tones[-1][1])
        if chip(x * 1.7 + 40, y * 1.7 + 9) > 1 - wear * 0.36:
            return (*(bare or tuple(v * 0.42 for v in c)), 255) if bare else (*(round(v * 0.42) for v in c), 255)
        if stain(x, y) > 0.62:
            c = tuple(round(v * 0.84) for v in c)
        g = rnd.randrange(-7, 8)
        return (*(max(0, min(255, v + g)) for v in c), 255)
    return colour


BONE = ((0.18, (255, 254, 240)), (0.56, (246, 241, 216)), (0.84, (214, 206, 170)), (9, (168, 158, 120)))
BLAZE = ((0.16, (255, 250, 206)), (0.42, (255, 214, 78)), (0.7, (246, 140, 30)), (9, (198, 62, 20)))
RUST = ((0.16, (255, 226, 170)), (0.45, (240, 140, 60)), (0.75, (200, 84, 30)), (9, (132, 44, 20)))
STEEL = ((0.16, (250, 253, 255)), (0.46, (196, 212, 220)), (0.76, (136, 156, 168)), (9, (108, 128, 142)))
MOSS = ((0.16, (250, 252, 206)), (0.46, (208, 214, 120)), (0.78, (164, 174, 80)), (9, (112, 124, 52)))
AMBER = ((0.5, (255, 214, 90)), (9, (226, 150, 40)))


def title(img, tones, small, edge, top=74, slope=1.3, wear=0.5, seed=5):
    text(img, "CHOPPER", top, 14, 18, 4, worn(tones, seed, wear), edge=edge, slope=slope, lean=6)
    text(img, "ASSAULT", top + 20, 14, 18, 4, worn(tones, seed + 7, wear), edge=edge, slope=slope, lean=6)
    text(img, "MOBILE", top + 41, 8, 9, 2, worn(small, seed + 3, wear * 0.4), edge=edge, thick=1, chop=1, slope=slope * 0.6, lean=6)


def shade(img, y0=70, y1=128, depth=0.6, c=(12, 6, 8)):
    """Darker toward the bottom, so the name stands out. Dithered, not smooth."""
    for y in range(y0, N):
        for x in range(N):
            k = min(1, (y - y0) / (y1 - y0) * 1.6) * depth
            k = round(k * 5 + ((x + y) % 2 - 0.5) * 0.6) / 5
            img[y][x] = (*(round(img[y][x][i] * (1 - k) + c[i] * k) for i in range(3)), 255)


# ------------------------------------------------------------------ the scenes
def sunset():
    """Out of a filthy sunset."""
    def value(x, y):
        return 1.06 - math.hypot(x - 84, (y - 46) * 1.05) / 96 + burst(x, y, 84, 46, 16, 0.2) * 0.11
    img = mottled(((38, 14, 24), (74, 20, 26), (128, 34, 26), (184, 60, 26), (228, 104, 34), (248, 158, 58), (255, 214, 120)), value, 3, 0.42)
    disc(img, 84, 46, 24, (255, 232, 164, 255))
    plume(img, ((22, 74, 9), (12, 48, 13), (2, 20, 20)), 4)
    plume(img, ((112, 76, 7), (120, 60, 10), (130, 44, 13)), 9)
    embers(img, 40, 6)
    pic, at = chopper("sunset")
    paste(img, pic, 0, 0)
    for k, s in (("gunR", 3), ("gunL", 8)):
        flash(img, *at[k], 6.5, s)
    shade(img, 64, depth=0.7, c=(24, 8, 14))
    title(img, BONE, AMBER, (20, 8, 12, 255))
    grime(img, 4)
    return img


def storm():
    """The gunship, dropping out of a storm."""
    img = mottled(((20, 26, 32), (34, 44, 52), (54, 68, 76), (82, 98, 104), (120, 136, 138), (164, 176, 170), (208, 214, 198)),
                  lambda x, y: 0.86 - math.hypot(x - 58, (y - 40) * 1.2) / 110, 17, 0.75, 30, 8)
    x, y, rnd = 112, 0, random.Random(4)
    while y < 70:  # lightning
        u, v = x + rnd.randrange(-7, 5), y + rnd.randrange(5, 11)
        for w, c in ((1.6, (150, 196, 206)), (0.8, (250, 255, 255))):
            tracer(img, x, y, u, v, w, w, 0, c, c)
        x, y = u, v
    pic, at = chopper("storm")
    paste(img, pic, 0, 0)
    flash(img, *at["gunR"], 9, 5)
    shade(img, 66, depth=0.75, c=(12, 14, 18))
    for i in range(80):  # rain
        x, y = rnd.randrange(-10, N), rnd.randrange(N)
        for j in range(rnd.randrange(3, 7)):
            if 0 <= x - j // 2 < N and y + j < N:
                p = img[y + j][x - j // 2]
                img[y + j][x - j // 2] = (*(round(p[n] * 0.6 + (200, 214, 216)[n] * 0.4) for n in range(3)), 255)
    title(img, BLAZE, BONE, (30, 10, 8, 255))
    grime(img, 14)
    return img


def breakout():
    """Through its own explosion."""
    img = mottled(((26, 10, 10), (54, 16, 12), (92, 26, 14), (134, 40, 16)), lambda x, y: 0.7 - math.hypot(x - 60, y - 46) / 120 + burst(x, y, 60, 46, 14) * 0.12, 5, 0.5)
    for x, y, r, s in ((14, 20, 24, 2), (112, 16, 24, 5), (120, 58, 22, 8), (6, 62, 22, 11), (62, 4, 20, 14)):
        cloud(img, x, y, r, s, SOOT)
    for x, y, r, s in ((60, 46, 60, 3), (34, 30, 28, 6), (94, 34, 28, 7), (92, 64, 24, 9), (26, 62, 24, 12)):
        cloud(img, x, y, r, s, FLAME, rough=1.05)
    shrapnel(img, 26, 5)
    embers(img, 60, 9)
    pic, at = chopper("breakout")
    paste(img, pic, 0, 0)
    shade(img, 64, depth=0.8, c=(22, 6, 6))
    title(img, BONE, AMBER, (24, 6, 6, 255))
    grime(img, 24)
    return img


def over_canyon():
    """The gunship, banking hard over the game's canyon."""
    img = [list(r[150:150 + N]) for r in art("bg_canyon")[132:132 + N]]
    a = noise(9, 22)
    for y in range(N):
        for x in range(N):
            p = img[y][x]
            m = p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11
            k = 0.86 - 0.3 * a(x, y)
            img[y][x] = (*(max(0, min(255, round(((m + (p[i] - m) * 0.85) * (1.1, 0.88, 0.72)[i] - 110) * 1.25 * k + 104 * k))) for i in range(3)), 255)
    plume(img, ((112, 66, 6), (118, 44, 9), (112, 20, 13), (104, -4, 18)), 3)
    cloud(img, 112, 68, 9, 5, FLAME)
    pic, at = chopper("canyon")
    paste(img, pic, 0, 0)
    flash(img, *at["gunR"], 8, 4)
    shade(img, 66, depth=0.65, c=(24, 6, 8))
    title(img, BONE, RUST, (20, 6, 8, 255))
    grime(img, 34)
    return img


def night():
    """The searchlight finds you."""
    img = mottled(((6, 10, 18), (12, 20, 32), (20, 34, 50), (32, 52, 70), (50, 76, 94)), lambda x, y: 0.74 - math.hypot(x - 100, y - 24) / 118, 12, 0.6)
    disc(img, 102, 24, 16, (222, 224, 196, 255))
    for x, y, r in ((97, 19, 3.4), (108, 29, 2.6), (106, 16, 1.8), (98, 31, 1.6)):
        disc(img, x, y, r, (178, 180, 154, 255))
    for x, y, r, s in ((122, 34, 13, 3), (84, 36, 10, 6), (110, 40, 12, 9)):
        cloud(img, x, y, r, s, ((0.5, (52, 66, 78)), (0.2, (28, 40, 52))), 0.6)
    rnd, x = random.Random(8), 0
    while x < N:  # what is left of a town, some of it burning
        w, h = rnd.randrange(6, 14), rnd.randrange(12, 34)
        for a in range(x, min(N, x + w)):
            for b in range(94 - h + rnd.randrange(0, 5), N):
                img[b][a] = (7, 10, 16, 255)
        for a in range(x + 2, min(N, x + w - 1), 3):
            for b in range(100 - h, 90, 4):
                if rnd.random() < 0.3:
                    img[b][a] = (228, 148, 52, 255)
        x += w
    pic, at = chopper("night")
    nx, ny = at["nose"]
    for y in range(int(ny), N):  # the beam
        for x in range(N):
            c, half = nx - (y - ny) * 0.2, (y - ny) * 0.62 + 3
            d = abs(x + 0.5 - c) / half
            if d < 1 and (d < 0.75 or (x + y) % 2):
                k = 0.66 if d < 0.5 else 0.42
                img[y][x] = (*(round(img[y][x][i] * (1 - k) + (246, 232, 160)[i] * k) for i in range(3)), 255)
    paste(img, pic, 0, 0)
    disc(img, nx, ny, 6, (236, 200, 110, 255))
    disc(img, nx, ny, 4, (255, 252, 226, 255))
    for i in range(90):
        x, y = rnd.randrange(-10, N), rnd.randrange(N)
        for j in range(rnd.randrange(3, 7)):
            if 0 <= x - j // 2 < N and y + j < N:
                p = img[y + j][x - j // 2]
                img[y + j][x - j // 2] = (*(round(p[n] * 0.68 + (170, 196, 206)[n] * 0.32) for n in range(3)), 255)
    shade(img, 84, depth=0.45, c=(6, 8, 14))
    title(img, STEEL, AMBER, (6, 8, 14, 255), slope=-1.3)
    grime(img, 44)
    return img


def stamp():
    """The logo in motion: its three colours, badly printed."""
    edge = lambda x: 78 - x * 0.19
    rough, fine, rnd = noise(3, 9), noise(8, 3), random.Random(2)
    img = canvas(N, N, GREEN)
    poly(img, [(0, 0), (N, 0), (N, edge(N)), (0, edge(0))], BLACK)
    pic, at = chopper("logo")
    inside = lambda x, y: y <= edge(x) + 6
    solid = {(x, y) for y in range(N) for x in range(N) if pic[y][x][3] > 200 and inside(x, y)}
    for x, y in {(x + a, y + b) for x, y in solid for a in (-1, 0, 1) for b in (-1, 0, 1)} - solid:
        if 0 <= x < N and 0 <= y < N:
            img[y][x] = PALE if y < edge(x) else BLACK
    for y in range(N):
        for x in range(N):
            r, g, b, a = pic[y][x]
            if (x, y) in solid:
                v = r * 0.3 + g * 0.59 + b * 0.11 + ((x + y) % 2 - 0.5) * 14
                img[y][x] = PALE if v > 126 else GREEN if v > 66 else BLACK
            elif a > 40 and y < edge(x) and (x + y) % 2 == 0 and rough(x, y) > 0.35:
                img[y][x] = (58, 84, 40, 255)
    ink = lambda x, y, k: BLACK if fine(x * 2, y * 2) < 0.9 else (54, 78, 36, 255)
    text(img, "CHOPPER", 71, 14, 18, 4, ink, edge=GREEN, slope=1.3 * 2, lean=6)
    text(img, "ASSAULT", 91, 14, 18, 4, ink, edge=GREEN, slope=1.3 * 2, lean=6)
    text(img, "MOBILE", 110, 6, 8, 2, BLACK, chop=1, slope=1.4, lean=6, x=68, gap=2)
    for y in range(N):
        for x in range(N):  # where the ink did not take
            p = img[y][x]
            if rough(x, y) * 0.55 + fine(x, y) * 0.45 > (0.7 if p != BLACK or y < edge(x) else 0.8):
                img[y][x] = (74, 106, 52, 255) if p == GREEN else GREEN if p == PALE else (30, 44, 20, 255)
    grime(img, 54, dirt=0.35, edge=0.35, grain=5, scratches=16)
    return img


def attack():
    """The gunship's attack run."""
    img = mottled(((30, 14, 12), (62, 22, 14), (112, 38, 16), (170, 66, 22), (222, 112, 38), (248, 176, 80)), lambda x, y: 1.0 - math.hypot(x - 64, (y - 40) * 1.1) / 100 + burst(x, y, 64, 40, 18, 0.1) * 0.12, 25, 0.5)
    plume(img, ((10, 80, 8), (2, 54, 11), (-4, 24, 15)), 2)
    plume(img, ((116, 80, 8), (125, 54, 11), (131, 22, 15)), 6)
    embers(img, 40, 3)
    pic, at = chopper("attack")
    paste(img, pic, 0, 0)
    shade(img, 66, depth=0.75, c=(22, 8, 8))
    title(img, BLAZE, BONE, (28, 8, 8, 255), slope=1.3)
    grime(img, 64)
    return img


def jungle():
    """Low over the trees. Somebody very small is waiting for it."""
    img = mottled(((22, 32, 14), (44, 60, 24), (84, 102, 40), (134, 150, 64), (186, 194, 100), (226, 226, 150)), lambda x, y: 1.0 - math.hypot(x - 44, (y - 52) * 1.05) / 104, 31, 0.5)
    rnd = random.Random(7)
    for side in (0, 1):  # hanging leaves
        for _ in range(30):
            x = rnd.triangular(-6, 34, 0) if side == 0 else N - rnd.triangular(-6, 34, 0)
            y, a, z = rnd.triangular(-4, 40 if side == 0 else 74, 0) - abs(x - (0 if side == 0 else N)) * 0.5, rnd.uniform(0.6, 2.4), rnd.uniform(8, 16)
            poly(img, [(x, y), (x + z * 0.5 * math.cos(a - 0.5), y + z * 0.5 * math.sin(a - 0.5)), (x + z * math.cos(a), y + z * math.sin(a)), (x + z * 0.5 * math.cos(a + 0.5), y + z * 0.5 * math.sin(a + 0.5))], rnd.choice(((8, 14, 6, 255), (14, 24, 8, 255), (24, 38, 12, 255))))
    pic, at = chopper("jungle")
    paste(img, pic, 0, 0)
    shade(img, 78, depth=0.85, c=(10, 16, 6))
    title(img, MOSS, AMBER, (8, 12, 6, 255))
    man = ("..##....", ".####..#", "..##..#.", ".#####..", ".###....", ".###....", ".#.##...", "##..##..")
    for v, row in enumerate(man):
        for u, c in enumerate(row):
            if c == "#":
                img[67 + v][15 + u] = (6, 9, 4, 255)
    flash(img, 23.5, 66.5, 2.6, 2)
    tracer(img, 24, 66, 44, 50, 0.6, 1.0, 0.35)
    grime(img, 74)
    return img


def chosen(green=0.62):
    """The owner's pick: the gunship of 29 turned round, the canyon of 26 but greener, the lettering of 23."""
    img = [list(r[150:150 + N]) for r in art("bg_canyon")[132:132 + N]]
    a = noise(9, 22)
    warm, moss = (1.1, 0.88, 0.72), (0.9, 1.02, 0.62)
    for y in range(N):
        for x in range(N):
            p = img[y][x]
            m = p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11
            k, sat = 0.9 - 0.3 * a(x, y), 0.85 - 0.3 * green
            t = [warm[i] + (moss[i] - warm[i]) * green for i in range(3)]
            img[y][x] = (*(max(0, min(255, round(((m + (p[i] - m) * sat) * t[i] - 110) * 1.25 * k + 104 * k))) for i in range(3)), 255)
    plume(img, ((118, 68, 5), (123, 48, 7), (121, 24, 10), (116, -2, 14)), 3)
    cloud(img, 118, 70, 9, 5, FLAME)
    pic, at = chopper("chosen")
    paste(img, [r[::-1] for r in pic], 0, 0)
    shade(img, 66, depth=0.7, c=(16, 14, 8))
    title(img, BONE, AMBER, (16, 12, 8, 255))
    grime(img, 34)
    return img


GRIT = {"23-sunset": sunset, "24-storm": storm, "25-breakout": breakout, "26-canyon": over_canyon,
        "27-night": night, "28-stamp": stamp, "29-attack": attack, "30-jungle": jungle, "31-chosen": chosen}

if __name__ == "__main__":
    os.makedirs(sys.argv[1], exist_ok=True)
    for name, draw in GRIT.items():
        if len(sys.argv) < 3 or name.split("-")[0] in sys.argv[2:]:
            write(os.path.join(sys.argv[1], name + ".png"), bigger(draw(), 8), alpha=False)
