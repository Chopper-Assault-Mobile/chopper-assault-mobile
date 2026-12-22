"""Draws the game's logo and everything made from it, and puts each in its place:
the logo in the menus, the mark on the five level folders and the "level complete" banner, and the launch screens.

Run:  python3 tools/make_logo.py        (nothing to install)

The logo is the name in straight letters (make_title.py). The mark on the folders and the
banner is a helicopter seen head-on, in the colours of the original game's menus.
The app icon is made by make_icons.py --use 31-chosen (master: game/resources/icon.png).
"""
import os

from make_title import title
from pixels import bigger, canvas, disc, fit, paste, poly, read, rect, write

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
GAME = os.path.join(ROOT, "game")
UI = os.path.join(GAME, "public", "assets", "ui")
IOS = os.path.join(GAME, "ios", "App", "App", "Assets.xcassets")
ANDROID = os.path.join(GAME, "android", "app", "src", "main", "res")

BLACK = (3, 4, 2, 255)
GREEN = (97, 140, 66, 255)
PALE = (220, 239, 209, 255)
DARK = (16, 22, 11, 255)  # behind the logo on launch screens and the Android icon

# ------------------------------------------------------------------ lettering
# Block letters, 11 x 17 with strokes of 3, as rectangles (x0, y0, x1, y1).
L, R, T, M, B = (0, 0, 3, 17), (8, 0, 11, 17), (0, 0, 11, 3), (0, 7, 11, 10), (0, 14, 11, 17)
LETTERS = {
    "A": [L, R, T, M], "B": [L, R, T, M, B], "C": [L, T, B, (8, 0, 11, 6), (8, 11, 11, 17)],
    "E": [L, T, B, (0, 7, 9, 10)], "H": [L, R, M], "I": [(4, 0, 7, 17), (1, 0, 10, 3), (1, 14, 10, 17)],
    "L": [L, B], "M": [L, R, T, (4, 0, 7, 11)], "O": [L, R, T, B], "P": [L, T, M, (8, 0, 11, 10)],
    "R": [L, T, M, (8, 0, 11, 9), (8, 11, 11, 17), (6, 9, 9, 12)],
    "S": [T, M, B, (0, 0, 3, 10), (8, 7, 11, 17)], "T": [T, (4, 0, 7, 17)], "U": [L, R, B],
    "V": [(0, 0, 3, 14), (8, 0, 11, 14), (3, 14, 8, 17)],
}
# corners taken off, so the letters match the stepped corners of the game's buttons
SOFT = {
    "A": "ab", "B": "bd", "C": "abcd", "E": "", "H": "", "I": "", "L": "", "M": "ab", "O": "abcd",
    "P": "b", "R": "b", "S": "abcd", "T": "", "U": "cd", "V": "",
}
# the same letters at 8 x 12 with strokes of 2: where each edge above goes
SMALL_X = {0: 0, 1: 1, 2: 2, 3: 2, 4: 3, 6: 5, 7: 5, 8: 6, 9: 6, 10: 7, 11: 8}
SMALL_Y = {0: 0, 3: 2, 6: 4, 7: 5, 9: 6, 10: 7, 11: 8, 12: 8, 14: 10, 17: 12}


def word(img, text, x, y, colour, small=False):
    w, h = (8, 12) if small else (11, 17)
    for c in text:
        glyph = canvas(w, h)
        for x0, y0, x1, y1 in LETTERS[c]:
            if small:
                x0, y0, x1, y1 = SMALL_X[x0], SMALL_Y[y0], SMALL_X[x1], SMALL_Y[y1]
            rect(glyph, x0, y0, x1, y1, colour)
        for corner, (cx, cy) in {"a": (0, 0), "b": (w - 1, 0), "c": (0, h - 1), "d": (w - 1, h - 1)}.items():
            if corner in SOFT[c]:
                glyph[cy][cx] = (0, 0, 0, 0)
        paste(img, glyph, x, y)
        x += w + 1


# ------------------------------------------------------------------ the two helicopters
def head_on(w, h, colour, hole):
    """The mark: rotor, round cockpit, skids. Drawn to fill w x h (designed at 68 x 54)."""
    k = w / 68
    img = canvas(w, h)
    rect(img, 0, 0, w, 7 * k, colour)
    rect(img, 30 * k, 7 * k, 38 * k, 13 * k, colour)
    disc(img, 34 * k, 29 * k, 19 * k, colour)
    disc(img, 34 * k, 29 * k, 11.5 * k, hole)
    disc(img, 34 * k, 29 * k, 4.6 * k, colour)
    for side in (0, 1):
        def at(x):
            return (68 - x if side else x) * k
        poly(img, [(at(20), 38 * k), (at(26), 43 * k), (at(18), 50 * k), (at(11), 50 * k)], colour)
        a, b = sorted((at(6), at(22)))
        rect(img, a, 49 * k, b, 54 * k, colour)
    return img


def from_side(colour, glass):
    """The helicopter on the green block, 82 x 66."""
    img = canvas(82, 66)
    rect(img, 0, 2, 70, 7, colour)  # rotor
    rect(img, 31, 7, 38, 16, colour)
    poly(img, [(3, 37), (8, 26), (17, 18), (30, 14), (46, 14), (53, 21), (80, 24), (80, 31), (56, 36), (48, 47), (40, 51), (14, 51), (6, 46)], colour)
    poly(img, [(68, 9), (75, 9), (82, 24), (82, 33), (74, 31)], colour)  # tail fin
    poly(img, [(8, 36), (12, 28), (19, 22), (27, 20), (27, 36)], glass)
    rect(img, 31, 21, 41, 32, glass)  # door window
    rect(img, 15, 51, 19, 59, colour)
    rect(img, 37, 51, 41, 59, colour)
    rect(img, 7, 59, 52, 63, colour)  # skid
    poly(img, [(1, 55), (5, 55), (10, 60), (10, 63), (6, 63)], colour)
    rect(img, 0, 44, 12, 47, colour)  # gun
    return img


# ------------------------------------------------------------------ the level folders
# The original's folders carry its logo, printed as a darker green. It is lifted off and the new mark
# printed in its place. Each folder: where the old print is, and where the new mark goes (x, y, width).
FOLDERS = {
    "training": ((9, 20, 32, 52), (11, 26, 25)), "jungle": ((9, 20, 31, 52), (10, 26, 21)),
    "city": ((9, 20, 31, 52), (10, 26, 21)), "snow": ((36, 14, 59, 46), (38, 21, 20)),
    "canyon": ((36, 14, 59, 46), (38, 21, 20)),
}
PRINT = 0.3  # how much of the folder's colour is left where it is printed


def green(p):
    """Folder, printed or not, as against the photograph clipped to it."""
    return p[3] == 255 and p[1] > p[0] * 1.12 and p[1] > p[2] * 1.45


def folder(name, originals):
    img = [list(r) for r in read(os.path.join(originals, f"zone_{name}.png"))]
    plain = [list(r) for r in read(os.path.join(originals, "zone_training.png"))]
    (x0, y0, x1, y1), _ = FOLDERS["training"]
    for y in range(y0, y1):  # the bare folder: across each row, from one clean side to the other
        a, b = plain[y][x0 - 1], plain[y][x1 + 1]
        for x in range(x0, x1 + 1):
            t = (x - x0 + 1) / (x1 - x0 + 2)
            plain[y][x] = (*(round(a[i] + (b[i] - a[i]) * t) for i in range(3)), 255)
    (x0, y0, x1, y1), (mx, my, mw) = FOLDERS[name]
    for y in range(y0, y1):
        for x in range(x0, x1):
            p, q = img[y][x], plain[y][x]
            if green(p) and p[1] < q[1] * 0.93:
                img[y][x] = q
    mh = round(mw * 54 / 68)
    mark = fit(head_on(68 * 6, 54 * 6, (0, 0, 0, 255), (0, 0, 0, 0)), mw, mh)
    for y in range(mh):
        for x in range(mw):
            p = img[my + y][mx + x]
            if mark[y][x][3] and green(p):
                k = 1 - (1 - PRINT) * mark[y][x][3] / 255
                img[my + y][mx + x] = (*(round(p[i] * k) for i in range(3)), 255)
    return img


def level_complete(originals):
    """The banner at the end of a level: the original's folder shape, with our mark and lettering."""
    img = [[p if p[3] < 128 else BLACK for p in r] for r in read(os.path.join(originals, "levelcomplete.png"))]
    paste(img, head_on(44, 35, PALE, BLACK), 12, 15)
    rect(img, 65, 2, 147, 58, GREEN)
    rect(img, 67, 4, 145, 56, PALE)
    word(img, "LEVEL", 77, 11, BLACK)
    word(img, "COMPLETE", 71, 35, BLACK, small=True)
    return img


# ------------------------------------------------------------------ putting everything in its place
def launch(size, width):
    """The logo in the middle of a dark screen, in whole pixels where it comes out close enough."""
    name = [[tuple(round(p[i] * p[3] / 255 + DARK[i] * (1 - p[3] / 255)) for i in range(3)) + (255,) for p in r] for r in title()]
    wide = len(name[0])
    k = max(1, round(width / wide))
    pic = bigger(name, k) if abs(k * wide - width) <= width * 0.25 else fit(name, width, round(width * len(name) / wide))
    w, h = size
    img = [[DARK] * w] * h
    top, left = (h - len(pic)) // 2, (w - len(pic[0])) // 2
    done = {}
    for y, row in enumerate(pic):
        if id(row) not in done:
            done[id(row)] = [DARK] * left + list(row) + [DARK] * (w - left - len(row))
        img[top + y] = done[id(row)]
    return img


def main():
    write(os.path.join(UI, "logo.png"), bigger(title(), 8))
    originals = os.path.join(ROOT, "extracted", "media", "ui_original")
    for name in FOLDERS:
        write(os.path.join(UI, f"zone_{name}.png"), folder(name, originals))
    write(os.path.join(UI, "..", "img", "levelcomplete.png"), level_complete(originals))

    for n in ("", "-1", "-2"):
        write(os.path.join(IOS, "Splash.imageset", f"splash-2732x2732{n}.png"), launch((2732, 2732), 940), alpha=False)

    for name in sorted(os.listdir(ANDROID)):
        path = os.path.join(ANDROID, name, "splash.png")
        if name.startswith("drawable") and os.path.exists(path):
            with open(path, "rb") as f:
                head = f.read(24)
            size = (int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big"))
            write(path, launch(size, round(min(size) * 0.5)), alpha=False)
    print("logo, level folders and launch screens written")


if __name__ == "__main__":
    main()
