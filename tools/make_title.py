"""The name as the game shows it, in the menus and on the launch screen: straight block letters in the
app icon's bone white and amber, bevelled like the game's own bars. make_logo.py puts it in its place.

Every stroke and every gap in the big letters is 4 or 5 dots, so they stay clear when small.
"""
import random

from pixels import canvas

W, H = 16, 20  # a big letter; upright strokes are 5 wide, level ones 4
L, R, T, M, B = (0, 0, 5, 20), (11, 0, 16, 20), (0, 0, 16, 4), (0, 8, 16, 12), (0, 16, 16, 20)
BIG = {  # strokes, then the outer corners to cut: top left, top right, bottom left, bottom right
    "A": ([L, R, T, M], (3, 3, 0, 0)), "C": ([L, T, B, (11, 0, 16, 7), (11, 13, 16, 20)], (3, 3, 3, 3)),
    "E": ([L, T, B, (0, 8, 13, 12)], (1, 0, 1, 0)), "H": ([L, R, M], (0, 0, 0, 0)), "L": ([L, B], (0, 0, 1, 0)),
    "O": ([L, R, T, B], (3, 3, 3, 3)), "P": ([L, T, M, (11, 0, 16, 12)], (1, 3, 0, 0)),
    "R": ([L, T, (0, 8, 14, 12), (11, 0, 16, 9), (11, 11, 16, 20)], (1, 3, 0, 0)),
    "S": ([T, M, B, (0, 0, 5, 12), (11, 8, 16, 20), (11, 0, 16, 6), (0, 14, 5, 20)], (3, 3, 3, 3)),
    "T": ([T, (5, 0, 11, 20)], (0, 0, 0, 0)), "U": ([L, R, B], (0, 0, 3, 3)),
}
SMALL = {  # 10 high: width, strokes, corners
    "M": (12, [(0, 0, 3, 10), (9, 0, 12, 10), (3, 1, 5, 4), (7, 1, 9, 4), (5, 3, 7, 6)], (0, 0, 0, 0)),
    "O": (10, [(0, 0, 3, 10), (7, 0, 10, 10), (0, 0, 10, 2), (0, 8, 10, 10)], (1, 1, 1, 1)),
    "B": (10, [(0, 0, 3, 10), (7, 0, 10, 10), (0, 0, 10, 2), (0, 4, 10, 6), (0, 8, 10, 10)], (0, 1, 0, 1)),
    "I": (3, [(0, 0, 3, 10)], (0, 0, 0, 0)), "L": (9, [(0, 0, 3, 10), (0, 8, 9, 10)], (0, 0, 0, 0)),
    "E": (9, [(0, 0, 3, 10), (0, 0, 9, 2), (0, 4, 8, 6), (0, 8, 9, 10)], (0, 0, 0, 0)),
}
BONE = ((255, 254, 244), (246, 241, 218), (226, 218, 186), (190, 180, 140), (142, 131, 94))
AMBER = ((255, 240, 176), (255, 212, 88), (244, 168, 44), (206, 118, 24), (146, 74, 14))
INK = (12, 10, 7, 255)


def shape(strokes, corners, w, h):
    dots = {(x, y) for a, b, c, d in strokes for x in range(a, c) for y in range(b, d)}
    for (cx, cy), cut in zip(((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)), corners):
        dots = {(x, y) for x, y in dots if abs(x - cx) + abs(y - cy) >= cut}
    return dots


def lay(img, dots, x0, y0, h, tones, wear=None):
    """Paint: a bright top edge, three flat bands, a dark foot, and a shaded right side."""
    light, high, middle, low, dark = tones
    for x, y in dots:
        c = high if y < h * 0.4 else middle if y < h * 0.7 else low
        if (x, y - 1) not in dots:
            c = light
        elif (x, y + 1) not in dots:
            c = dark if y > h * 0.6 else low
        elif (x + 1, y) not in dots:
            c = middle if c == high else low if c == middle else dark
        if wear and wear.random() < 0.05 and y > h * 0.3 and c != light:
            c = tones[min(4, tones.index(c) + 1)]
        img[y0 + y][x0 + x] = (*c, 255)


def title():
    """130 x 65 dots, nothing behind it."""
    pad, gap = 3, 2
    wide = 7 * W + 6 * gap
    img, rnd, ink = canvas(wide + 2 * pad, 2 * H + 3 + 4 + 10 + 2 * pad + 2), random.Random(4), set()
    todo = []
    for row, name in enumerate(("CHOPPER", "ASSAULT")):
        for i, c in enumerate(name):
            todo.append((shape(*BIG[c], W, H), pad + i * (W + gap), pad + row * (H + 4), H, BONE, rnd))
    y, space = pad + 2 * H + 4 + 5, 4
    total = sum(SMALL[c][0] for c in "MOBILE") + 5 * space
    x = pad + (wide - total) // 2
    for side in (pad + 1, x + total + 7):  # a bar on each side of the small word
        n = x - 7 - (pad + 1)
        todo.append((shape([(0, 0, n, 4)], (1, 1, 1, 1), n, 4), side, y + 3, 4, AMBER, None))
    for c in "MOBILE":
        w, strokes, corners = SMALL[c]
        todo.append((shape(strokes, corners, w, 10), x, y, 10, AMBER, None))
        x += w + space
    for dots, x0, y0, h, tones, wear in todo:  # the outline, heavier underneath
        ink |= {(x0 + u + a, y0 + v + b) for u, v in dots for a in range(-2, 3) for b in range(-2, 5) if abs(a) + max(-b, b - 2) < 4}
    # close the slivers between the letters, so that the outline is one solid edge
    near = [(a, b) for a in range(-4, 5) for b in range(-4, 5)]
    fat = {(u + a, v + b) for u, v in ink for a, b in near}
    ink |= {(u, v) for u, v in fat if all((u + a, v + b) in fat for a, b in near)}
    for u, v in ink:
        if 0 <= v < len(img) and 0 <= u < len(img[0]):
            img[v][u] = INK
    for dots, x0, y0, h, tones, wear in todo:
        lay(img, dots, x0, y0, h, tones, wear)
    return img
