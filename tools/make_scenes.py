"""App icons made from the game's own art: its helicopters, soldier, skies, explosions and ground,
turned, lit and dirtied. The lettering is cut out of the levels' rock, moss and metal.

Run:  python3 tools/make_scenes.py FOLDER [NUMBER ...]      draws them, 1024 x 1024

Drawn on 256 x 256 with most of the art at twice its size, as the game shows it on a phone.
"""
import math
import os
import random
import subprocess
import sys
import tempfile

from make_icons import IMG, ROUND, letter
from make_logo import GAME, UI
from pixels import bigger, canvas, read, write

N = 256
TILES = os.path.join(GAME, "public", "assets", "tiles")
_art = {}


# ------------------------------------------------------------------ the game's pictures
def art(name):
    if name not in _art:
        path = os.path.join(UI if name in ("portrait", "menu_overlay") else IMG, name + ".png")
        if not os.path.exists(path):  # one background is a JPEG
            with tempfile.TemporaryDirectory() as d:
                out = os.path.join(d, "a.png")
                subprocess.run(["sips", "-s", "format", "png", path[:-3] + "jpg", "--out", out], check=True, stdout=subprocess.DEVNULL)
                _art[name] = read(out)
        else:
            _art[name] = read(path)
    return _art[name]


def tile(zone, i):
    key = (zone, i)
    if key not in _art:
        if zone not in _art:
            _art[zone] = read(os.path.join(TILES, zone + "Tiles.png"))
        x, y = i % 16 * 36 + 1, i // 16 * 36 + 1
        _art[key] = [r[x:x + 32] for r in _art[zone][y:y + 32]]
    return _art[key]


def place(img, spr, x, y, k=2.0, deg=0.0, flip=False, at=None, tint=None, alpha=1.0, glow=False, stretch=1.0):
    """Put a sprite down with its point `at` (its middle) on x, y: enlarged, mirrored, then turned clockwise."""
    w, h = len(spr[0]), len(spr)
    ax, ay = at or (w / 2, h / 2)
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    reach = math.hypot(max(ax, w - ax) * stretch, max(ay, h - ay)) * k + 2
    for v in range(max(0, int(y - reach)), min(len(img), int(y + reach) + 1)):
        for u in range(max(0, int(x - reach)), min(len(img[0]), int(x + reach) + 1)):
            dx, dy = (u + 0.5 - x) / k, (v + 0.5 - y) / k
            sx, sy = dx * c + dy * s, -dx * s + dy * c
            sx = (-sx if flip else sx) / stretch
            i, j = math.floor(sx + ax), math.floor(sy + ay)
            if not (0 <= i < w and 0 <= j < h):
                continue
            p = spr[j][i]
            a = p[3] / 255 * alpha
            if a <= 0.01:
                continue
            if tint:
                p = tint(p)
            q = img[v][u]
            if glow:
                img[v][u] = (*(min(255, round(q[n] + p[n] * a)) for n in range(3)), 255)
            else:
                img[v][u] = (*(round(p[n] * a + q[n] * (1 - a)) for n in range(3)), max(q[3], round(a * 255)))


def helicopter(kind, gun=20, dead=False, flash=False, tail=True):
    """One of the three, put together as the game does it (enemies.ts), nose to the right, rotor turning."""
    spec = {1: ("heli_gun", (6, 9), (22, 17), (10, -27), 52, (-42, -14)), 2: ("heli_gun", (6, 9), (38, 19), (22, -23), 72, (-56, -12)),
            3: ("heli3_gun", (6, 7), (68, 30), (16, -44), 112, (-92, -8))}[kind]
    body = art(f"heli{kind}" + ("_dead" if dead else ""))
    w, h = len(body[0]) + 80, len(body) + 70
    out, cx, cy = canvas(w, h), w / 2, h / 2
    if not dead and tail:
        place(out, art("heli_tailrotor"), cx + spec[5][0], cy + spec[5][1], 1, alpha=0.8)
    place(out, body, cx, cy, 1)
    if not dead:
        gx, gy = cx + spec[2][0], cy + spec[2][1]
        place(out, art(spec[0]), gx, gy, 1, gun, at=spec[1])
        if flash:
            r = math.radians(gun)
            place(out, art("muzzle6"), gx + math.cos(r) * 30, gy + math.sin(r) * 30, 0.8, gun, at=(4, 30))
        rx, ry, rr = cx + spec[3][0], cy + spec[3][1], spec[4]
        for v in range(-4, 5):  # the blades, blurred to a disc seen almost edge on
            for u in range(-rr, rr + 1):
                d = (u / rr) ** 2 + (v / 4.6) ** 2
                X, Y = int(rx + u), int(ry + v)
                if d <= 1 and 0 <= X < w and 0 <= Y < h:
                    solid = abs(v - u * 0.022) < 0.8 or abs(v + u * 0.03) < 0.6
                    a = 255 if solid else 120 if d > 0.72 else 70
                    if out[Y][X][3] < a or solid:
                        out[Y][X] = (22, 24, 16, a) if solid else (196, 200, 176, a)
    return out


GUNS = {"machinegun": ((5, 5), (45, 5)), "rocketlauncher": ((15, 21), (59, 10)), "shotgun0": ((5, 5), (45, 5)), "minigun": ((4, 8), (58, 13))}


def soldier(aim, gun="machinegun", legs="legs_idle", flash="muzzle9"):
    """The player, put together as the game does it (Player.ts), facing right. `aim`: -90 is straight up.
    Returns the picture at twice its size, the point between his feet, and the muzzle."""
    out, ox, oy = canvas(300, 300), 100, 110
    place(out, art(legs), ox, oy + (0 if legs in ("legs_idle",) else -6), 2, at=(0, 0))
    place(out, art(f"torso{max(0, min(7, int((aim + 90) / 180 * 8)))}"), ox, oy, 2, at=(0, 0))
    pivot, barrel = GUNS[gun]
    sx, sy = ox + 24, oy + 38
    place(out, art("gun_" + gun), sx, sy, 2, aim, at=pivot)
    r, bx, by = math.radians(aim), (barrel[0] - pivot[0]) * 2, (barrel[1] - pivot[1]) * 2
    mx, my = sx + bx * math.cos(r) - by * math.sin(r), sy + bx * math.sin(r) + by * math.cos(r)
    if flash:
        place(out, art(flash), mx, my, 1.6, aim, at=(3, len(art(flash)) / 2))
    return out, (ox + 32, oy + 96), (mx, my)


def put_soldier(img, x, y, aim, flip=False, k=1.0, tint=None, **how):
    """Stand him with his feet at x, y. Returns where the muzzle is."""
    pic, feet, muzzle = soldier(aim, **how)
    place(img, pic, x, y, k, flip=flip, at=feet, tint=tint)
    return x + (muzzle[0] - feet[0]) * (-k if flip else k), y + (muzzle[1] - feet[1]) * k


# ------------------------------------------------------------------ light and dirt
def noise(seed, size):
    """Smooth random hills, 0 to 1, about `size` pixels across."""
    rnd = random.Random(seed)
    g = [[rnd.random() for _ in range(N // size + 3)] for _ in range(N // size + 3)]

    def at(x, y):
        x, y = x / size, y / size
        i, j = int(x), int(y)
        a, b = x - i, y - j
        a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
        return (g[j][i] * (1 - a) + g[j][i + 1] * a) * (1 - b) + (g[j + 1][i] * (1 - a) + g[j + 1][i + 1] * a) * b
    return at


def sky(name, x, y, k=1.0, tint=None):
    img = canvas(N, N, (0, 0, 0, 255))
    place(img, art(name), 0, 0, k, at=(x, y), tint=tint)
    return img


def grade(mult=(1, 1, 1), sat=1.0, lift=0, contrast=1.0):
    def f(p):
        m = p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11
        return (*(max(0, min(255, round(((m + (p[i] - m) * sat) * mult[i] - 128) * contrast + 128 + lift))) for i in range(3)), p[3])
    return f


def light(img, x, y, r, colour, power=0.8):
    """Fire lights up whatever is near it."""
    for v in range(N):
        for u in range(N):
            d = math.hypot(u - x, v - y) / r
            if d < 1:
                k = (1 - d) ** 2 * power
                q = img[v][u]
                img[v][u] = (*(min(255, round(q[n] + colour[n] * k * (0.35 + q[n] / 255))) for n in range(3)), 255)


def grime(img, seed=1, dirt=0.55, edge=0.6, grain=9, scratches=14, camo=0.5):
    """The menus' camouflage and halftone, stains, scratches, grain, and corners gone dark."""
    rnd, big, small, over = random.Random(seed), noise(seed, 46), noise(seed + 9, 9), art("menu_overlay")
    for v in range(N):
        for u in range(N):
            p = img[v][u]
            o = over[min(319, v + 20)][min(447, u + 10)]
            k = 1 - o[3] / 255 * camo
            stain = big(u, v) * 0.65 + small(u, v) * 0.35
            if stain > 0.56:
                k *= 1 - (stain - 0.56) * 2.4 * dirt
            d = math.hypot(u - 128, v - 128) / 181
            k *= 1 - max(0, d - 0.45) ** 1.6 * 2 * edge
            hot = max(0, min(p[0], p[1] * 1.25) - 170) / 85
            k = 1 - (1 - k) * (1 - 0.75 * min(1, hot))
            g = rnd.uniform(-grain, grain)
            img[v][u] = (*(max(0, min(255, round(c * k + g))) for c in p[:3]), 255)
    for _ in range(scratches):
        x, y, n, s = rnd.uniform(0, N), rnd.uniform(0, N), rnd.randrange(8, 46), rnd.uniform(-0.6, 0.6)
        tone = rnd.choice((34, 34, -46))
        for i in range(n):
            u, v = int(x + i), int(y + i * s)
            if 0 <= u < N and 0 <= v < N and rnd.random() < 0.8:
                img[v][u] = (*(max(0, min(255, c + tone)) for c in img[v][u][:3]), 255)


def ground(img, zone, ids, y, k=2, tint=None, seed=2, fill=()):
    """A row of the level's own floor, and more of it underneath."""
    rnd = random.Random(seed)
    for row in range(5):
        for i in range(-1, N // (32 * k) + 2):
            place(img, tile(zone, rnd.choice(ids if row == 0 or not fill else fill)), i * 32 * k, y + row * 32 * k, k, at=(0, 0), tint=tint)


def streak(img, x0, y0, x1, y1, core, halo, width=1.6):
    n = int(math.hypot(x1 - x0, y1 - y0))
    for i in range(n):
        t = i / max(1, n - 1)
        x, y, w = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width * (0.35 + 0.65 * t)
        for v in range(int(y - w - 1), int(y + w + 2)):
            for u in range(int(x - w - 1), int(x + w + 2)):
                if 0 <= u < N and 0 <= v < N:
                    d = math.hypot(u + 0.5 - x, v + 0.5 - y)
                    if d < w:
                        img[v][u] = (*core, 255) if d < w * 0.55 else (*halo, 255)


# ------------------------------------------------------------------ lettering cut from the levels
def slab(img, word, y, zone, ids, w=15, h=16, s=4, gap=2, edge=(14, 10, 8), tone=(1, 1, 1), gain=1.5, base=(60, 50, 40),
         shine=(255, 240, 200), slope=0.0, wear=0.4, seed=3, x=None, thick=2, chop=2, shadow=2, calm=0.25):
    """A word in the material of a level: lit from above, chipped, with a heavy dark edge. Measures are in game pixels."""
    rnd = random.Random(seed)
    total = len(word) * w + (len(word) - 1) * gap
    x0, dots = (128 - total) // 2 if x is None else x, set()
    for i, c in enumerate(word):
        g = set()
        for a, b, p, q in letter(c, w, h, s):
            g |= {(u, v) for u in range(a, p) for v in range(b, q)}
        for k, (cx, cy) in {"a": (0, 0), "b": (w - 1, 0), "c": (0, h - 1), "d": (w - 1, h - 1)}.items():
            if k in ROUND.get(c, ""):
                g = {(u, v) for u, v in g if abs(u - cx) + abs(v - cy) >= chop}
        up = round((i - (len(word) - 1) / 2) * slope)
        dots |= {(x0 + i * (w + gap) + u, y + v - up) for u, v in g}
    chips, fine = noise(seed, 5), noise(seed + 4, 3)
    # bites out of the edges
    rim = {(u, v) for u, v in dots if any((u + a, v + b) not in dots for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))}
    dots -= {(u, v) for u, v in rim if chips(u * 2 % 250, v * 2 % 250) * 0.6 + fine(u * 2 % 250, v * 2 % 250) * 0.4 > 1 - wear * 0.62}
    fat = {(u + a, v + b) for u, v in dots for a in range(-thick, thick + 1) for b in range(-thick, thick + 1 + shadow) if abs(a) + abs(min(b, thick)) < 2 * thick}
    for u, v in fat:
        for a in (0, 1):
            for b in (0, 1):
                if 0 <= u * 2 + a < N and 0 <= v * 2 + b < N:
                    img[v * 2 + b][u * 2 + a] = (*edge, 255)
    pick = {}
    for u, v in dots:
        for a in (0, 1):
            for b in (0, 1):
                X, Y = u * 2 + a, v * 2 + b
                if not (0 <= X < N and 0 <= Y < N):
                    continue
                cell = (X // 32, Y // 32)
                if cell not in pick:
                    pick[cell] = tile(zone, rnd.choice(ids))
                p = pick[cell][Y % 32][X % 32]
                p = p if p[3] > 128 else (*base, 255)
                c = [(p[n] * (1 - calm) + base[n] * calm) * gain * tone[n] + base[n] * 0.35 for n in range(3)]
                if (u, v - 1) not in dots:
                    c = [c[n] * 0.4 + shine[n] * 0.72 for n in range(3)]
                elif (u, v + 1) not in dots or (u + 1, v) not in dots:
                    c = [q * 0.58 for q in c]
                elif chips(X, Y) > 1 - wear * 0.42:
                    c = [q * 0.5 for q in c]
                img[Y][X] = (*(max(0, min(255, round(q))) for q in c), 255)


def name(img, zone, ids, y=80, small=None, **how):
    slab(img, "CHOPPER", y, zone, ids, seed=3, **how)
    slab(img, "ASSAULT", y + 19, zone, ids, seed=8, **how)
    how = {**how, **(small or {})}
    for k in ("w", "h", "s", "gap", "thick", "chop", "wear", "shadow"):
        how.pop(k, None)
    slab(img, "MOBILE", y + 38, zone, ids, w=8, h=8, s=2, gap=2, thick=1, chop=1, wear=0.2, shadow=1, **how)


ROCK = [9, 10, 15, 17, 27, 29, 30, 56, 61, 47]
STONE = [1, 15, 16, 18, 23, 57, 71, 72, 73, 74]
MOSS = [57, 58, 59, 37, 38, 17]
METAL = [13, 14, 15, 16, 31, 32, 38, 39]


# ------------------------------------------------------------------ the scenes
def fire(p):
    return (p[0], round(p[1] * (0.62 + 0.24 * p[2] / 255)), round(p[2] * 0.42), p[3])


def flat(c):
    return lambda p: (*c, p[3] if p[3] > 110 else 0)


CANYON = dict(tone=(1.0, 0.95, 0.9), gain=1.35, base=(150, 66, 20), shine=(255, 226, 170), edge=(24, 8, 6))


def showdown():
    """Canyon: he stands his ground, it comes round at him."""
    img = sky("bg_canyon", 130, 58, 1.0, grade((1.02, 0.84, 0.74), 1.0, -4, 1.12))
    dusty = grade((1.02, 0.95, 0.86), 1.0, 2, 1.1)
    light(img, 150, 70, 150, (255, 150, 70), 0.6)
    place(img, helicopter(1, gun=26, flash=True), 176, 58, 1.8, -17, True, tint=dusty)
    ground(img, "canyon", [8, 9, 25, 56, 57], 154, tint=grade((0.76, 0.66, 0.62), 0.9, -6), fill=ROCK)
    mx, my = put_soldier(img, 30, 156, -33, k=0.9, tint=dusty)
    light(img, mx, my, 60, (255, 170, 70), 0.7)
    grime(img, 4, dirt=0.45, edge=0.5)
    name(img, "canyon", ROCK, **CANYON)
    return img


def strafing():
    """Snow: running for it, with a line of bullets catching up."""
    cold = grade((0.92, 0.98, 1.04), 0.85, 0, 1.12)
    img = sky("bg_snow", 60, 60, 1.0, grade((0.8, 0.9, 1.05), 0.8, -10, 1.15))
    place(img, helicopter(2, gun=36, flash=True), 178, 50, 1.75, -21, True, tint=cold)
    for x, n, k in ((206, 6, 0.8), (156, 4, 0.8), (114, 3, 0.75)):
        place(img, art("muzzle12"), x + 4, 128, k * 1.5, -90, alpha=0.6)
        place(img, art(f"explosion{n}"), x, 156 - 14 * k, k, tint=fire)
    ground(img, "snow", [30, 31, 32, 36, 29], 154, tint=grade((0.74, 0.82, 0.95), 0.7, 0), fill=STONE)
    mx, my = put_soldier(img, 34, 156, -36, k=0.9, legs="legs_run2", tint=cold)
    light(img, 138, 142, 80, (255, 150, 60), 0.7)
    rnd = random.Random(6)
    for _ in range(110):
        x, y, r = rnd.randrange(N), rnd.randrange(N), rnd.choice((1, 2, 2))
        for a in range(r):
            for b in range(r):
                if x + a < N and y + b < N:
                    img[y + b][x + a] = (232, 240, 248, 255)
    grime(img, 11, camo=0.35, dirt=0.4)
    name(img, "snow", STONE, tone=(0.95, 1.0, 1.12), gain=1.9, base=(84, 90, 98), shine=(248, 252, 255), edge=(10, 12, 20), calm=0.45)
    return img


def direct_hit():
    """Jungle: the rocket goes in."""
    deep = grade((0.98, 1.0, 0.84), 1.0, 0, 1.12)
    img = sky("bg_jungle", 90, 40, 1.0, grade((0.74, 0.78, 0.44), 0.95, -26, 1.2))
    place(img, art("nuke_smoke"), 70, 24, 2.0, -20, alpha=0.6, tint=grade((0.36, 0.32, 0.26), 0.3))
    place(img, art("explosion13"), 74, 62, 1.7, tint=fire)
    place(img, helicopter(1, gun=64), 84, 62, 1.75, 17, False, tint=grade((0.72, 0.62, 0.5), 0.8, -26, 1.25))
    place(img, art("explosion4"), 104, 92, 1.0, tint=fire)
    for a, q, i in ((8, 84, 0), (-52, 78, 1), (160, 74, 2), (112, 66, 3), (-18, 100, 2)):
        place(img, art(f"shard{i}"), 92 + q * math.cos(math.radians(a)), 66 + q * math.sin(math.radians(a)), 1.2, a * 2, tint=grade((0.5, 0.42, 0.36), 0.6))
    ground(img, "jungle", [37, 38, 57, 58, 59], 154, tint=grade((0.72, 0.74, 0.6), 0.9, -4), fill=MOSS)
    mx, my = put_soldier(img, 226, 156, -26, True, k=0.86, gun="rocketlauncher", flash=None, tint=deep)
    for i in range(6):
        t = i / 5
        place(img, art("smoke"), mx - 6 + (116 - mx) * t, my - 2 + (90 - my) * t, 0.42 + 0.2 * (1 - t), i * 40, alpha=0.85, tint=grade((1.0, 0.95, 0.82), 0.5, 20))
    for x, y, i, f in ((22, 14, 65, 0), (232, 14, 65, 1), (170, 6, 68, 0), (110, 4, 67, 0), (4, 60, 78, 0)):
        place(img, tile("jungle", i), x, y, 2, flip=bool(f), tint=grade((0.5, 0.55, 0.45)))
    light(img, 90, 66, 130, (255, 150, 50), 0.7)
    grime(img, 21, camo=0.35, dirt=0.45)
    name(img, "jungle", MOSS, tone=(1.1, 1.05, 0.7), gain=1.5, base=(110, 120, 34), shine=(246, 248, 170), edge=(10, 14, 6), calm=0.5)
    return img


def gunship():
    """The factory: the big one, letting everything go at once."""
    img = sky("bg_training", 70, 60, 1.0, grade((1.05, 1.0, 0.62), 0.9, 10, 1.15))
    light(img, 170, 90, 180, (255, 210, 110), 0.9)
    place(img, helicopter(3, gun=22, flash=True), 98, 56, 1.42, 14, False, tint=grade((0.98, 0.98, 0.84), 1.05, -4, 1.2))
    ground(img, "training", [42, 42, 45, 43], 154, tint=grade((0.66, 0.66, 0.58), 0.8, -10), fill=METAL + [26])
    a = math.radians(24)
    for x, y, far in ((118, 98, 76), (104, 112, 40)):  # rockets out of the pods
        for i in range(8):
            t = i / 7
            place(img, art("smoke"), x + far * t * math.cos(a), y + far * t * math.sin(a), 0.75 - 0.3 * t, i * 55, alpha=0.8, tint=grade((1.0, 0.92, 0.74), 0.5, 24))
        x, y = x + (far + 8) * math.cos(a), y + (far + 8) * math.sin(a)
        place(img, art("muzzle4"), x - 8, y - 4, 1.0, 204, at=(3, len(art("muzzle4")) / 2), tint=fire)
        place(img, art("rocket"), x + 8, y + 3, 1.7, 24)
    for x, y, k in ((236, 150, 0.8), (212, 152, 0.5)):
        place(img, art("explosion6"), x, y, k, tint=fire)
    light(img, 226, 140, 80, (255, 170, 70), 0.8)
    grime(img, 31, dirt=0.5)
    name(img, "training", METAL, tone=(1, 1, 0.92), gain=1.15, base=(120, 122, 84), shine=(246, 250, 214), edge=(12, 14, 8), calm=0.2, wear=0.6)
    return img


def goggles():
    """Close up: the soldier, and what he can see coming."""
    img = sky("bg_canyon", 60, 60, 1.6, grade((1.1, 0.6, 0.36), 0.9, -20, 1.2))
    place(img, art("explosion13"), 222, 66, 1.9, tint=fire)
    place(img, helicopter(1, gun=40, tail=False), 214, 44, 0.95, -15, True, tint=flat((26, 14, 12)))
    face = [[p if p[3] == 255 else (0, 0, 0, 0) for p in r] for r in art("portrait")]
    solid = {(x, y) for y, r in enumerate(face) for x, p in enumerate(r) if p[3]}
    hull = [[(18, 10, 8, 255) if any((x + a, y + b) in solid for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))) else (0, 0, 0, 0) for x in range(66)] for y in range(66)]
    place(img, hull, 92, 102, 3, tint=None)
    place(img, face, 92, 102, 3, tint=grade((1.06, 0.93, 0.8), 1.05, -6, 1.18))
    for lx, ly, k in ((34.5, 29.5, 0.24), (49.5, 28, 0.2)):  # it is in his goggles too
        x, y = 92 + (lx - 33) * 3, 102 + (ly - 33) * 3
        light(img, x, y, 20, (255, 130, 40), 1.6)
        place(img, helicopter(1, tail=False), x, y, k, -10, True, tint=flat((10, 6, 6)))
    light(img, 230, 60, 190, (255, 100, 30), 0.5)
    ground(img, "canyon", ROCK, 156, tint=grade((0.5, 0.4, 0.38), 0.9, -10))
    grime(img, 41, dirt=0.7, camo=0.25, edge=0.4)
    name(img, "canyon", ROCK, **CANYON)
    return img


def poster():
    """A poster that has been up for years: two inks on dirty paper, and a gunsight."""
    paper, ink, red = (212, 200, 150), (30, 32, 20), (196, 48, 26)
    img = canvas(N, N, (*paper, 255))
    for v in range(156):
        for u in range(N):
            d = math.hypot(u - 160, v - 66)
            if 54 < d < 62 or (min(abs(u - 160), abs(v - 66)) < 2.5 and 40 < d < 82):
                img[v][u] = (*red, 255)
    layer = canvas(N, N)
    place(layer, helicopter(1, gun=30, tail=False), 166, 60, 1.5, -15, True)
    pic, feet, _ = soldier(-34, flash=None)
    place(layer, pic, 30, 156, 0.8, at=feet)
    solid = {(u, v) for v in range(N) for u in range(N) if layer[v][u][3] > 110}
    for u, v in {(u + a, v + b) for u, v in solid for a in range(-3, 4) for b in range(-3, 4)} - solid:
        if 0 <= u < N and 0 <= v < N:
            img[v][u] = (*paper, 255)
    for u, v in solid:
        near = [layer[b][a] for a in range(max(0, u - 1), min(N, u + 2)) for b in range(max(0, v - 1), min(N, v + 2)) if layer[b][a][3] > 110]
        m = sum(p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11 for p in near) / len(near)
        img[v][u] = (*(ink if m < 74 or (m < 104 and (u + v) % 4 < 2) else paper), 255)
    mx, my = 30 + (124 + 80 * math.cos(math.radians(-34)) - feet[0]) * 0.8, 156 + (148 + 80 * math.sin(math.radians(-34)) - feet[1]) * 0.8
    for i in range(9):  # a burst at the muzzle
        a, q = math.radians(-34 + (i - 4) * 24), 17 if i % 2 == 0 else 9
        streak(img, mx + q * math.cos(a), my + q * math.sin(a), mx, my, red, red, 3)
    for v in range(154, N):
        for u in range(N):
            img[v][u] = (*ink, 255)
    grime(img, 51, dirt=0.7, camo=0.4, scratches=34, grain=10, edge=0.45)
    name(img, "snow", STONE, tone=(1.35, 1.25, 0.95), gain=0.7, base=(420, 396, 296), shine=(226, 214, 164), edge=ink, thick=1, shadow=0, wear=0.62, calm=0.1)
    return img


def wreck():
    """Afterwards: one down, more coming, and he is still standing."""
    img = sky("bg_canyon", 150, 60, 1.1, grade((1.15, 0.72, 0.46), 0.95, -10, 1.2))
    for i, (x, y, k) in enumerate(((196, 74, 1.5), (214, 40, 1.8), (190, 8, 2.1))):
        place(img, art("nuke_smoke"), x, y, k, i * 50, alpha=0.6, tint=grade((0.32, 0.26, 0.22), 0.3))
    for x, y, k, a in ((52, 34, 0.5, -10), (20, 58, 0.36, -6), (92, 20, 0.34, -8)):
        place(img, helicopter(1, tail=False), x, y, k, a, tint=flat((44, 20, 16)))
    place(img, art("explosion13"), 206, 108, 1.15, tint=fire)
    place(img, art("explosion7"), 160, 120, 0.9, tint=fire)
    place(img, helicopter(2, dead=True), 148, 126, 1.9, 9, False, tint=grade((0.95, 0.78, 0.66), 1.0, -4, 1.2))
    ground(img, "canyon", [8, 9, 25, 56, 57], 154, tint=grade((0.68, 0.54, 0.48), 0.9, -6), fill=ROCK)
    mx, my = put_soldier(img, 140, 104, -24, True, k=0.86, tint=grade((1.05, 0.9, 0.76), 1.0, 0, 1.12))
    light(img, 196, 100, 110, (255, 130, 40), 0.7)
    light(img, mx, my, 50, (255, 180, 80), 0.6)
    grime(img, 61, dirt=0.45, edge=0.5)
    name(img, "canyon", ROCK, **CANYON)
    return img


def swarm():
    """Dusk: everything they have got, and one man. A few flat tones and fire."""
    img = canvas(N, N, (0, 0, 0, 255))
    base = sky("bg_canyon", 60, 70, 1.0)
    ramp = ((66, 14, 16), (142, 32, 16), (214, 78, 18), (248, 146, 36), (255, 214, 110))
    for v in range(N):
        for u in range(N):
            p = base[v][u]
            m = (p[0] + p[1] + p[2]) / 765
            k = 1 - math.hypot((u - 128) * 0.75, v - 112) / 150
            q = k * 3.4 + (m - 0.5) * 1.5 + ((u // 2 ^ v // 2) & 1) * 0.35
            img[v][u] = (*ramp[max(0, min(4, int(q)))], 255)
            if math.hypot(u - 128, v - 104) < 50:
                img[v][u] = (*(ramp[4] if math.hypot(u - 128, v - 104) < 46 else ramp[3]), 255)
    black = flat((24, 8, 10))
    for kind, x, y, k, a, f in ((2, 26, 96, 0.5, 8, False), (1, 236, 102, 0.55, -10, True), (1, 50, 44, 1.02, 15, False), (2, 212, 44, 0.86, -17, True)):
        place(img, helicopter(kind, tail=False), x, y, k, a, f, tint=black)
    ground(img, "canyon", [8, 9, 25, 56, 57], 154, tint=lambda p: (round(p[0] * 0.3), round(p[1] * 0.16), round(p[2] * 0.3) + 6, p[3]))
    mx, my = put_soldier(img, 122, 156, -72, k=0.95, tint=grade((0.92, 0.66, 0.46), 0.9, -26, 1.35))
    light(img, mx, my, 50, (255, 190, 90), 0.8)
    grime(img, 71, dirt=0.4, camo=0.3, edge=0.45)
    name(img, "canyon", ROCK, tone=(1.05, 1.1, 0.9), gain=1.6, base=(220, 130, 40), shine=(255, 244, 196), edge=(20, 6, 8), calm=0.45)
    return img


SCENES = {
    "15-showdown": showdown, "16-strafing": strafing, "17-direct-hit": direct_hit, "18-gunship": gunship,
    "19-goggles": goggles, "20-poster": poster, "21-wreck": wreck, "22-swarm": swarm,
}

if __name__ == "__main__":
    os.makedirs(sys.argv[1], exist_ok=True)
    for title, draw in SCENES.items():
        if len(sys.argv) < 3 or title.split("-")[0] in sys.argv[2:]:
            write(os.path.join(sys.argv[1], title + ".png"), bigger(draw(), 4), alpha=False)
