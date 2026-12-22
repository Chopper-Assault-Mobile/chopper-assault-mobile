"""App icons with the game's full name in them, in the game's own styles.

1 to 8 are flat; 9 to 14 use a helicopter modelled in three dimensions (chopper3d.mjs, needs Node.js).

Run:  python3 tools/make_icons.py FOLDER          draws all of them, 1024 x 1024
      python3 tools/make_icons.py --use NAME      makes that one the app's icon, everywhere

All are drawn on 128 x 128 squares, so they enlarge to 1024 in whole pixels.
"""
import json
import math
import os
import random
import subprocess
import sys
import tempfile

from make_logo import ANDROID, BLACK, DARK, GAME, GREEN, IOS, PALE, UI, from_side, head_on
from pixels import CLEAR, bigger, canvas, disc, fit, paste, poly, read, rect, write

IMG = os.path.join(GAME, "public", "assets", "img")
N = 128
WHITE = (241, 244, 228, 255)


# ------------------------------------------------------------------ lettering
def letter(c, w, h, s):
    """A block letter as rectangles, for any width, height and stroke."""
    m = (h - s) // 2
    left, right, top = (0, 0, s, h), (w - s, 0, w, h), (0, 0, w, s)
    mid, bottom = (0, m, w, m + s), (0, h - s, w, h)
    arm = max(1, (h - 3 * s) // 2 - 1)
    return {
        "A": [left, right, top, mid], "B": [left, top, bottom, (0, m, w - 1, m + s), (w - s, 0, w, m), (w - s, m + s, w, h)],
        "C": [left, top, bottom, (w - s, 0, w, s + arm), (w - s, h - s - arm, w, h)],
        "E": [left, top, bottom, (0, m, w - s // 2 - 1, m + s)], "H": [left, right, mid],
        "I": [((w - s) // 2, 0, (w - s) // 2 + s, h), (1, 0, w - 1, s), (1, h - s, w - 1, h)],
        "L": [left, bottom], "M": [left, right, top, ((w - s) // 2, 0, (w - s) // 2 + s, h * 2 // 3)],
        "O": [left, right, top, bottom], "P": [left, top, mid, (w - s, 0, w, m + s)],
        "R": [left, top, (0, m, w - 1, m + s), (w - s, 0, w, m), (w - s, m + s, w, h)],
        "S": [top, mid, bottom, (0, 0, s, m + s), (w - s, m, w, h)],
        "T": [top, ((w - s) // 2, 0, (w - s) // 2 + s, h)], "U": [left, right, bottom],
    }[c]


ROUND = {"A": "ab", "B": "bd", "C": "abcd", "M": "ab", "O": "abcd", "P": "bd", "R": "b", "S": "abcd", "U": "cd"}


def text(img, word, y, w, h, s, colour, gap=2, edge=None, thick=2, chop=2, stencil=0, x=None, slope=0.0, lean=0):
    """A centred word. `colour` is one colour or a function of (x, y, how far down the letter, 0 to 1).
    `slope` lifts each letter that many pixels above the one before; `lean` tilts them, one pixel every so many rows."""
    total = len(word) * w + (len(word) - 1) * gap
    x0 = (N - total) // 2 if x is None else x
    dots, tops = set(), {}
    for i, c in enumerate(word):
        g = set()
        for a, b, p, q in letter(c, w, h, s):
            g |= {(u, v) for u in range(a, p) for v in range(b, q)}
        for k, (cx, cy) in {"a": (0, 0), "b": (w - 1, 0), "c": (0, h - 1), "d": (w - 1, h - 1)}.items():
            if k in ROUND.get(c, ""):
                g = {(u, v) for u, v in g if abs(u - cx) + abs(v - cy) >= chop}
        if stencil and c in "ABOPRSCEU":
            m = (w - stencil) // 2
            g = {(u, v) for u, v in g if not m <= u < m + stencil}
        up = round((i - (len(word) - 1) / 2) * slope)
        dots |= {(x0 + i * (w + gap) + u + ((h - 1 - v) // lean - h // (2 * lean) if lean else 0), y + v - up) for u, v in g}
        tops.update({x0 + i * (w + gap) + u: y - up for u in range(-4, w + 4)})
    if edge:
        for u, v in {(u + a, v + b) for u, v in dots for a in range(-thick, thick + 1) for b in range(-thick, thick + 1) if abs(a) + abs(b) < 2 * thick}:
            if 0 <= u < N and 0 <= v < N:
                img[v][u] = edge
    for u, v in dots:
        if 0 <= u < N and 0 <= v < N:
            img[v][u] = colour(u, v, (v - tops.get(u, y)) / h) if callable(colour) else colour


def art(name):
    return read(os.path.join(IMG, name + ".png"))


def flip(img):
    return [r[::-1] for r in img]


def shrink(img, w, h):
    """Smaller, but still with hard edges."""
    return [[(*p[:3], 255) if p[3] > 127 else CLEAR for p in row] for row in fit(img, w, h)]


def bands(*steps):
    """The hard colour bands of the game's bars and buttons."""
    return lambda x, y, t: next(c for upto, c in steps if t < upto)


RED = bands((0.16, (255, 154, 140, 255)), (0.45, (234, 58, 44, 255)), (0.75, (207, 29, 26, 255)), (9, (160, 16, 19, 255)))
GOLD = bands((0.16, (255, 250, 200, 255)), (0.45, (255, 214, 64, 255)), (0.75, (240, 160, 30, 255)), (9, (196, 96, 14, 255)))
CREAM = bands((0.5, (255, 255, 246, 255)), (9, (214, 224, 190, 255)))


# ------------------------------------------------------------------ the eight
def two_tone():
    """The logo's two blocks: every colour turns over at the middle."""
    img = canvas(N, N, BLACK)
    rect(img, 64, 0, N, N, GREEN)
    for y, row in enumerate(head_on(60, 48, PALE, CLEAR)):
        for x, p in enumerate(row):
            if p[3]:
                img[12 + y][34 + x] = PALE if 34 + x < 64 else BLACK
    turn = lambda x, y, t: PALE if x < 64 else BLACK
    text(img, "CHOPPER", 65, 15, 19, 4, turn)
    text(img, "ASSAULT", 87, 15, 19, 4, turn)
    text(img, "MOBILE", 109, 9, 10, 2, turn, chop=1)
    return img


def stencil():
    """An ammunition crate: olive steel, rivets and stencilled paint."""
    rnd = random.Random(3)
    img = canvas(N, N)
    for y in range(N):
        for x in range(N):
            k = 1.08 - 0.3 * y / N + rnd.uniform(-0.03, 0.03)
            img[y][x] = (*(max(0, min(255, round(c * k))) for c in (92, 104, 58)), 255)
    rect(img, 0, 40, N, 42, (52, 60, 32, 255))
    rect(img, 0, 42, N, 43, (124, 138, 84, 255))
    for x, y in ((15, 15), (N - 16, 15), (15, N - 16), (N - 16, N - 16)):
        disc(img, x + 1.5, y + 1.5, 3.6, (48, 56, 30, 255))
        disc(img, x + 1, y + 1, 2.6, (134, 148, 92, 255))
    paint = (236, 226, 178, 255)
    mark = fit(head_on(68 * 4, 54 * 4, paint, CLEAR), 36, 29)
    for y, row in enumerate(mark):
        for x, p in enumerate(row):
            if p[3] > 120 and abs(x - 17.5) > 1:
                img[7 + y][46 + x] = paint
    text(img, "CHOPPER", 53, 14, 19, 4, paint, stencil=2)
    text(img, "ASSAULT", 76, 14, 19, 4, paint, stencil=2)
    text(img, "MOBILE", 99, 9, 11, 3, paint, chop=1)
    for _ in range(420):  # worn paint
        x, y = rnd.randrange(N), rnd.randrange(48, N)
        if img[y][x] == paint and rnd.random() < 0.3:
            img[y][x] = (104, 116, 68, 255)
    for _ in range(16):  # scratches
        x, y, n = rnd.randrange(N), rnd.randrange(N), rnd.randrange(3, 10)
        for i in range(n):
            if x + i < N and y - i // 2 >= 0:
                img[y - i // 2][x + i] = (132, 146, 92, 255)
    return img


def bars():
    """The game's own display: the soldier, and the name as its three glossy bars."""
    img = canvas(N, N)
    wall = read(os.path.join(UI, "menu_overlay.png"))
    for y in range(N):
        for x in range(N):
            p = wall[y * 2 % len(wall)][x * 2 % len(wall[0])]
            a = p[3] / 255
            img[y][x] = (*(round(p[i] * a + (87, 115, 46)[i] * (1 - a)) for i in range(3)), 255)
    face = art("hud_portrait1")
    paste(img, face, 43, 9)
    looks = [
        ("CHOPPER", 56, (42, 5, 6), (255, 154, 140), (234, 58, 44), (207, 29, 26), (160, 16, 19)),
        ("ASSAULT", 78, (8, 22, 43), (156, 200, 244), (63, 131, 210), (39, 103, 181), (26, 76, 142)),
        ("MOBILE", 100, (18, 32, 5), (220, 245, 154), (140, 198, 58), (107, 164, 34), (76, 125, 20)),
    ]
    for name, y, edge, shine, light, mid, dark in looks:
        e, wide = (*edge, 255), 0 if name != "MOBILE" else 8
        x0, x1, h = 6 + wide, N - 6 - wide, 20
        for v in range(h):
            cut = 3 if v in (0, h - 1) else 2 if v in (1, h - 2) else 1 if v in (2, h - 3) else 0
            for u in range(x0 + cut, x1 - cut):
                inside = 2 <= v < h - 2 and x0 + cut + 2 <= u < x1 - cut - 2
                t = (v - 2) / (h - 4)
                c = shine if t < 0.13 else light if t < 0.42 else mid if t < 0.75 else dark
                img[y + v][u] = (*c, 255) if inside else e
        text(img, name, y + 5, 13, 11, 3, WHITE, gap=2, edge=e, thick=1, chop=1)
    return img


def canyon():
    """A picture from the game: its sky, its helicopter, its soldier."""
    img = [r[60:60 + N] for r in art("bg_canyon")[118:118 + N]]
    img = [list(r) for r in img]
    paste(img, flip(art("heli1")), 14, 56)
    rect(img, 12, 55, 98, 57, (24, 28, 20, 255))
    text(img, "CHOPPER", 13, 14, 17, 4, CREAM, edge=BLACK)
    text(img, "ASSAULT", 33, 14, 17, 4, CREAM, edge=BLACK)
    text(img, "MOBILE", 112, 9, 10, 2, GOLD, edge=BLACK, thick=2, chop=1)
    return img


def sunset():
    """Black shapes against a low sun, in the hard bands of old arcade skies."""
    img = canvas(N, N)
    sky = [(44, 20, 58), (74, 24, 68), (112, 30, 68), (158, 42, 58), (204, 66, 44), (232, 104, 38), (246, 148, 46), (252, 190, 78)]
    for y in range(N):
        rect(img, 0, y, N, y + 1, (*sky[min(7, y * 8 // 104)], 255))
    disc(img, 64, 80, 33, (255, 226, 138, 255))
    for i, y in enumerate((84, 91, 97, 103)):
        rect(img, 24, y, 104, y + 2 + i // 2, (*sky[min(7, y * 8 // 104)], 255))
    paste(img, shrink(from_side((18, 8, 18, 255), (255, 226, 138, 255)), 70, 56), 28, 54)
    poly(img, [(0, 110), (14, 104), (30, 109), (48, 106), (66, 110), (86, 105), (104, 109), (118, 104), (128, 108), (128, 128), (0, 128)], (18, 8, 18, 255))
    ink = (24, 8, 28, 255)
    text(img, "CHOPPER", 13, 14, 17, 4, CREAM, edge=ink)
    text(img, "ASSAULT", 33, 14, 17, 4, CREAM, edge=ink)
    text(img, "MOBILE", 114, 8, 10, 2, (252, 190, 78, 255), chop=1)
    return img


def radar():
    """On the enemy's screen."""
    img = canvas(N, N, (4, 16, 8, 255))
    dim, line, hot = (10, 44, 20, 255), (28, 104, 46, 255), (150, 255, 130, 255)
    for y in range(N):
        for x in range(N):
            dx, dy = x + 0.5 - 64, y + 0.5 - 64
            r, a = math.hypot(dx, dy), (math.degrees(math.atan2(dy, dx)) + 360) % 360
            if r < 61:
                img[y][x] = dim
                if 262 < a < 318:
                    k = (a - 262) / 56
                    img[y][x] = (round(10 + 26 * k), round(44 + 86 * k), round(20 + 34 * k), 255)
            if any(abs(r - q) < 0.75 for q in (20, 40, 61)) or (r < 61 and (abs(dx) < 0.6 or abs(dy) < 0.6)):
                img[y][x] = line
            if y % 3 == 0:
                img[y][x] = (*(round(c * 0.78) for c in img[y][x][:3]), 255)
    paste(img, fit(from_side(hot, dim), 48, 39), 40, 12)
    text(img, "CHOPPER", 55, 14, 18, 4, hot, edge=(4, 16, 8, 255))
    text(img, "ASSAULT", 77, 14, 18, 4, hot, edge=(4, 16, 8, 255))
    text(img, "MOBILE", 100, 8, 10, 2, (96, 206, 92, 255), edge=(4, 16, 8, 255), thick=1, chop=1)
    return img


def folder():
    """One of the level select's mission folders, with the name printed on it."""
    img = canvas(N, N, DARK)
    page = read(os.path.join(UI, "zone_training.png"))
    clean = [list(r) for r in page]
    for y in range(24, 50):  # lift the small mark off: straight across from one clean side to the other
        a, b = clean[y][9], clean[y][38]
        for x in range(10, 38):
            t = (x - 9) / 29
            clean[y][x] = (*(round(a[i] + (b[i] - a[i]) * t) for i in range(3)), 255)
    paste(img, bigger(clean, 2), 0, 6)
    ink = (34, 48, 20, 255)
    text(img, "CHOPPER", 42, 13, 18, 4, ink)
    text(img, "ASSAULT", 64, 13, 18, 4, ink)
    text(img, "MOBILE", 86, 8, 10, 2, ink, chop=1, x=13)
    stamp = (196, 30, 24, 255)
    rect(img, 70, 99, 116, 100, stamp)
    rect(img, 70, 113, 116, 114, stamp)
    rect(img, 70, 99, 71, 114, stamp)
    rect(img, 115, 99, 116, 114, stamp)
    text(img, "SECRET", 103, 5, 7, 1, stamp, gap=2, chop=1, x=73)
    return img


def fireball():
    """The moment after a rocket lands."""
    boom = fit([r[20:330] for r in art("bigboom")[20:330]], N + 24, N + 24)
    img = canvas(N, N, (40, 10, 6, 255))
    for y in range(N):
        for x in range(N):
            d = math.hypot(x - 64, y - 60) / 90
            img[y][x] = (max(0, round(150 - 130 * d)), max(0, round(48 - 44 * d)), max(0, round(14 - 12 * d)), 255)
    paste(img, boom, -12, -18)
    paste(img, art("heli1_dead"), 14, 54)
    ink = (46, 8, 4, 255)
    text(img, "CHOPPER", 13, 14, 17, 4, RED, edge=ink)
    text(img, "ASSAULT", 33, 14, 17, 4, RED, edge=ink)
    text(img, "MOBILE", 112, 9, 10, 2, WHITE, edge=ink, thick=2, chop=1)
    return img


# ------------------------------------------------------------------ in three dimensions
POSES = {
    "strafe": dict(yaw=-56, pitch=-19, roll=-21, dist=6.0, fov=50, x=0.1, y=0.72, look="dusk", light=[0.75, 0.65, 0.6], radius=2.9, turn=0.42, sweep="ffe6b0", fill=0.2),
    "dive": dict(yaw=-66, pitch=-24, roll=-24, dist=5.6, fov=51, x=0.05, y=0.7, radius=2.9, turn=0.12, light=[0.3, 0.85, 0.5], fill=0.22),
    "breakout": dict(yaw=-126, pitch=-15, roll=20, dist=5.9, fov=51, x=0.0, y=0.72, radius=2.9, turn=0.3, light=[-0.5, 0.8, 0.5], sweep="fff0c0", fill=0.24),
    "bank": dict(yaw=-50, pitch=-14, roll=30, dist=6.2, fov=50, x=0.2, y=0.72, radius=2.9, turn=0.05, light=[0.4, 0.8, 0.5], fill=0.2),
    "night": dict(yaw=-122, pitch=-9, roll=24, dist=5.8, fov=51, x=0, y=0.75, look="night", light=[-0.7, 0.7, 0.5], radius=2.9, turn=0.42, fill=0.2),
    "logo": dict(yaw=-58, pitch=-19, roll=-22, dist=6.0, fov=48, x=0.05, y=0.78, radius=2.9, turn=0.42, light=[0.5, 0.8, 0.5], outline=0),
}
_drawn = {}


def chopper(name):
    if not _drawn:
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "poses.json"), "w") as f:
                json.dump(POSES, f)
            here = os.path.dirname(os.path.abspath(__file__))
            subprocess.run(["node", os.path.join(here, "chopper3d.mjs"), os.path.join(d, "poses.json"), d], check=True)
            for k in POSES:
                b = open(os.path.join(d, k + ".rgba"), "rb").read()
                _drawn[k] = [[tuple(b[(y * N + x) * 4:(y * N + x) * 4 + 4]) for x in range(N)] for y in range(N)]
    return _drawn[name]


def rays(img, cx, cy, a, b, count, turn=0.0):
    """Light bursting out from one point, in two flat colours."""
    for y in range(N):
        for x in range(N):
            k = (math.atan2(y + 0.5 - cy, x + 0.5 - cx) / (2 * math.pi) * count + turn) % 1
            img[y][x] = a if k < 0.5 else b


FIRE = bands((0.18, (255, 252, 214, 255)), (0.45, (255, 222, 84, 255)), (0.72, (255, 152, 36, 255)), (9, (224, 70, 24, 255)))
ICE = bands((0.45, (255, 255, 255, 255)), (0.72, (206, 232, 244, 255)), (9, (140, 188, 220, 255)))


def title(img, one, two, small, edge, top=73, slope=1.3):
    text(img, "CHOPPER", top, 14, 18, 4, one, edge=edge, slope=slope, lean=6)
    text(img, "ASSAULT", top + 20, 14, 18, 4, two, edge=edge, slope=slope, lean=6)
    text(img, "MOBILE", top + 41, 8, 9, 2, small, edge=edge, thick=1, chop=1, slope=slope * 0.6, lean=6)


def strafe():
    """Out of a setting sun."""
    img = canvas(N, N)
    sky = [(52, 22, 66), (92, 28, 74), (146, 38, 68), (200, 62, 50), (236, 104, 40), (250, 156, 52), (255, 204, 96)]
    rays(img, 84, 50, (0, 0, 0, 255), (1, 1, 1, 255), 18, 0.2)
    for y in range(N):
        for x in range(N):
            d = math.hypot(x - 84, y - 50)
            i = max(0, 6 - int(d / 15))
            if img[y][x][0] and i < 6:
                i += 1
            img[y][x] = (*sky[i], 255)
    disc(img, 84, 50, 27, (255, 238, 170, 255))
    paste(img, chopper("strafe"), 0, 0)
    title(img, CREAM, CREAM, (255, 214, 90, 255), (34, 10, 38, 255))
    return img


def dive():
    """Straight at you out of a clear sky."""
    img = canvas(N, N)
    rays(img, 66, 44, (74, 160, 214, 255), (112, 190, 232, 255), 20)
    for x, y, r in ((8, 66, 13), (24, 72, 11), (118, 60, 14), (104, 70, 11), (-2, 84, 16), (128, 82, 17), (64, 84, 16), (44, 82, 14), (88, 82, 14)):
        disc(img, x, y, r, (232, 246, 252, 255))
    for x, y, r in ((8, 74, 13), (24, 80, 11), (118, 70, 14), (104, 78, 11), (64, 92, 16), (44, 90, 14), (88, 90, 14)):
        disc(img, x, y, r, (190, 222, 240, 255))
    rect(img, 0, 92, N, N, (150, 196, 226, 255))
    paste(img, chopper("dive"), 0, 0)
    title(img, FIRE, FIRE, WHITE, (58, 14, 12, 255))
    return img


def breakout():
    """Through its own explosion."""
    img = canvas(N, N, (60, 14, 8, 255))
    rays(img, 62, 48, (92, 22, 10, 255), (128, 34, 12, 255), 22, 0.1)
    rnd = random.Random(5)
    for tone, far, n, big in (((214, 58, 18), 50, 26, 15), ((248, 128, 30), 40, 24, 14), ((255, 204, 74), 29, 20, 13), ((255, 246, 190), 14, 12, 14)):
        for i in range(n):
            a = i / n * 2 * math.pi + rnd.uniform(-0.1, 0.1)
            q = far * rnd.uniform(0.75, 1.05)
            disc(img, 62 + math.cos(a) * q, 48 + math.sin(a) * q, big * rnd.uniform(0.7, 1), (*tone, 255))
    for _ in range(22):  # what is left of the target
        a, q, z = rnd.uniform(0, 6.28), rnd.uniform(38, 66), rnd.uniform(1.5, 3.4)
        x, y = 62 + math.cos(a) * q, 48 + math.sin(a) * q
        poly(img, [(x - z, y), (x, y - z * 1.4), (x + z * 1.2, y + z * 0.4), (x, y + z)], (36, 14, 12, 255))
    paste(img, chopper("breakout"), 0, 0)
    title(img, CREAM, CREAM, (255, 214, 90, 255), (44, 8, 6, 255), slope=-1.3)
    return img


def run():
    """Banking hard over the game's own canyon."""
    img = [list(r[150:150 + N]) for r in art("bg_canyon")[132:132 + N]]
    paste(img, chopper("bank"), 0, 0)
    title(img, CREAM, CREAM, GOLD, BLACK)
    return img


def night():
    """The searchlight finds you."""
    img = canvas(N, N)
    for y in range(N):
        rect(img, 0, y, N, y + 1, (*[(10, 14, 42), (14, 22, 58), (20, 34, 78), (30, 52, 100), (42, 74, 122)][min(4, y * 5 // 110)], 255))
    rnd = random.Random(8)
    for _ in range(46):
        x, y = rnd.randrange(N), rnd.randrange(70)
        img[y][x] = (190, 214, 240, 255)
    disc(img, 104, 24, 15, (240, 244, 220, 255))
    disc(img, 99, 20, 3.2, (208, 214, 190, 255))
    disc(img, 109, 29, 2.4, (208, 214, 190, 255))
    x = 0
    while x < N:  # a town below
        w, h = rnd.randrange(7, 15), rnd.randrange(10, 28)
        rect(img, x, 92 - h, x + w, N, (12, 18, 38, 255))
        for a in range(x + 2, x + w - 2, 3):
            for b in range(94 - h, 90, 4):
                if rnd.random() < 0.4:
                    img[b][min(N - 1, a)] = (255, 206, 96, 255)
        x += w
    for y in range(52, N):
        for x in range(N):
            c, half = 50 + (y - 52) * 0.12, (y - 52) * 0.75 + 3
            if abs(x + 0.5 - c) < half:
                k = 0.62 if abs(x + 0.5 - c) < half * 0.6 else 0.4
                p = img[y][x]
                img[y][x] = (*(round(p[i] * (1 - k) + (255, 240, 160)[i] * k) for i in range(3)), 255)
    paste(img, chopper("night"), 0, 0)
    disc(img, 50, 62, 5, (255, 240, 160, 255))
    disc(img, 50, 62, 3, (255, 255, 240, 255))
    title(img, ICE, ICE, (255, 224, 110, 255), (6, 10, 30, 255), slope=-1.3)
    return img


def badge():
    """The logo in motion: its three colours only."""
    edge = lambda x: 78 - x * 0.19
    img = canvas(N, N, GREEN)
    poly(img, [(0, 0), (N, 0), (N, edge(N)), (0, edge(0))], BLACK)
    pic = chopper("logo")
    for y in range(N):
        for x in range(N):
            r, g, b, a = pic[y][x]
            if y > edge(x) + 5:
                continue  # the lettering's ground stays clean
            if a > 200:
                v = (r * 3 + g * 6 + b) / 10
                glass = b > r + 24
                img[y][x] = (PALE if v > 205 else BLACK) if glass else PALE if v > 112 or r > 190 else GREEN if v > 58 else BLACK
            elif a > 60 and y < edge(x) and (x + y) % 2 == 0:
                img[y][x] = (58, 84, 40, 255)
    solid = {(x, y) for y in range(N) for x in range(N) if pic[y][x][3] > 200 and y <= edge(x) + 5}
    for x, y in {(x + a, y + b) for x, y in solid for a in (-1, 0, 1) for b in (-1, 0, 1)} - solid:
        if 0 <= x < N and 0 <= y < N:
            img[y][x] = PALE if y < edge(x) else BLACK
    text(img, "CHOPPER", 71, 14, 18, 4, BLACK, edge=GREEN, slope=1.3 * 2, lean=6)
    text(img, "ASSAULT", 91, 14, 18, 4, BLACK, edge=GREEN, slope=1.3 * 2, lean=6)
    text(img, "MOBILE", 110, 6, 8, 2, BLACK, chop=1, slope=1.4, lean=6, x=68, gap=2)
    return img


ICONS = {
    "1-two-tone": two_tone, "2-stencil": stencil, "3-bars": bars, "4-canyon": canyon,
    "5-sunset": sunset, "6-radar": radar, "7-folder": folder, "8-fireball": fireball,
    "9-strafe": strafe, "10-dive": dive, "11-breakout": breakout, "12-canyon-run": run, "13-night": night, "14-badge": badge,
}


def use(name):
    if name in ICONS:
        small = ICONS[name]()
    else:  # 15 to 22 are made from the game's own art, 23 and up are inked
        from make_grit import GRIT
        from make_scenes import SCENES
        small = {**SCENES, **GRIT}[name]()
    big = bigger(small, 1024 // len(small))
    write(os.path.join(GAME, "resources", "icon.png"), big, alpha=False)
    write(os.path.join(IOS, "AppIcon.appiconset", "AppIcon-512@2x.png"), big, alpha=False)
    for d, k in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
        to, px = os.path.join(ANDROID, f"mipmap-{d}"), round(48 * k)
        write(os.path.join(to, "ic_launcher.png"), fit(small, px, px))
        ring, inner = canvas(px * 4, px * 4), round(px * 4 * 0.7)
        disc(ring, px * 2, px * 2, px * 2, DARK)
        paste(ring, fit(small, inner, inner), (px * 4 - inner) // 2, (px * 4 - inner) // 2)
        write(os.path.join(to, "ic_launcher_round.png"), fit(ring, px, px))
        fg, size = round(108 * k), round(108 * k * 0.5)
        front = canvas(fg, fg)
        paste(front, fit(small, size, size), (fg - size) // 2, (fg - size) // 2)
        write(os.path.join(to, "ic_launcher_foreground.png"), front)
    print(name, "is now the app icon")


if __name__ == "__main__":
    if sys.argv[1] == "--use":
        use(sys.argv[2])
    else:
        os.makedirs(sys.argv[1], exist_ok=True)
        for name, draw in ICONS.items():
            if len(sys.argv) > 2 and name.split("-")[0] not in sys.argv[2:]:
                continue
            write(os.path.join(sys.argv[1], name + ".png"), bigger(draw(), 8), alpha=False)
        print(len(ICONS), "icons")
