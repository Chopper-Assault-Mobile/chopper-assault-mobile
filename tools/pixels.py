"""Reading and writing PNG pictures and drawing hard-edged shapes, with nothing to install."""
import struct
import zlib

CLEAR = (0, 0, 0, 0)


def read(path):
    """A PNG as rows of (r, g, b, a)."""
    b = open(path, "rb").read()
    i, data, pal, trans = 8, b"", b"", b""
    while i < len(b):
        n, kind = struct.unpack(">I4s", b[i:i + 8])
        c = b[i + 8:i + 8 + n]
        if kind == b"IHDR":
            w, h, _, ct = struct.unpack(">IIBB", c[:10])
        elif kind == b"IDAT":
            data += c
        elif kind == b"PLTE":
            pal = c
        elif kind == b"tRNS":
            trans = c
        i += 12 + n
    raw = zlib.decompress(data)
    ch = {6: 4, 2: 3, 3: 1, 0: 1, 4: 2}[ct]
    stride, prev, k, rows = w * ch, bytearray(w * ch), 0, []
    for _ in range(h):
        f, r = raw[k], bytearray(raw[k + 1:k + 1 + stride])
        k += 1 + stride
        for x in range(stride):
            a = r[x - ch] if x >= ch else 0
            u = prev[x]
            c = prev[x - ch] if x >= ch else 0
            if f == 1:
                r[x] = (r[x] + a) & 255
            elif f == 2:
                r[x] = (r[x] + u) & 255
            elif f == 3:
                r[x] = (r[x] + (a + u) // 2) & 255
            elif f == 4:
                p = a + u - c
                r[x] = (r[x] + min((abs(p - a), 0, a), (abs(p - u), 1, u), (abs(p - c), 2, c))[2]) & 255
        prev, row = r, []
        for x in range(w):
            v = r[x * ch:x * ch + ch]
            if ct == 6:
                row.append(tuple(v))
            elif ct == 2:
                row.append((v[0], v[1], v[2], 255))
            elif ct == 3:
                row.append((*pal[v[0] * 3:v[0] * 3 + 3], trans[v[0]] if v[0] < len(trans) else 255))
            elif ct == 4:
                row.append((v[0], v[0], v[0], v[1]))
            else:
                row.append((v[0], v[0], v[0], 255))
        rows.append(row)
    return rows


def write(path, rows, alpha=True):
    n = 4 if alpha else 3
    raw, last, packed = bytearray(), None, b""
    for r in rows:
        if r is not last:  # enlarged pictures repeat the same row object
            packed, last = b"\0" + b"".join(bytes(p[:n]) for p in r), r
        raw += packed

    def chunk(kind, c):
        return struct.pack(">I", len(c)) + kind + c + struct.pack(">I", zlib.crc32(kind + c))

    head = struct.pack(">IIBBBBB", len(rows[0]), len(rows), 8, 6 if alpha else 2, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))


def canvas(w, h, colour=CLEAR):
    return [[colour] * w for _ in range(h)]


def rect(img, x0, y0, x1, y1, colour):
    for y in range(max(0, round(y0)), min(len(img), round(y1))):
        for x in range(max(0, round(x0)), min(len(img[0]), round(x1))):
            img[y][x] = colour


def disc(img, cx, cy, r, colour):
    for y in range(len(img)):
        for x in range(len(img[0])):
            if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r:
                img[y][x] = colour


def poly(img, pts, colour):
    for y in range(len(img)):
        cy, hits = y + 0.5, []
        for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
            if (y0 <= cy) != (y1 <= cy):
                hits.append(x0 + (cy - y0) * (x1 - x0) / (y1 - y0))
        hits.sort()
        for a, b in zip(hits[::2], hits[1::2]):
            for x in range(max(0, round(a)), min(len(img[0]), round(b))):
                img[y][x] = colour


def paste(img, top, x0, y0):
    for y, row in enumerate(top):
        for x, p in enumerate(row):
            if p[3] and 0 <= y0 + y < len(img) and 0 <= x0 + x < len(img[0]):
                q = img[y0 + y][x0 + x]
                a = p[3] / 255
                img[y0 + y][x0 + x] = p if p[3] == 255 else (
                    *(round(p[i] * a + q[i] * (1 - a)) for i in range(3)), max(q[3], p[3]))


def bigger(img, k):
    """Whole-number enlargement: every pixel becomes a clean k x k square."""
    out = []
    for r in img:
        row = [p for p in r for _ in range(k)]
        out.extend([row] * k)
    return out


def fit(img, w, h):
    """Any other size: the average of what falls on each new pixel."""
    sh, sw, out = len(img), len(img[0]), []
    for y in range(h):
        y0, y1 = y * sh / h, (y + 1) * sh / h
        row = []
        for x in range(w):
            x0, x1 = x * sw / w, (x + 1) * sw / w
            t = [0.0] * 5
            for sy in range(int(y0), min(sh, int(y1 - 1e-9) + 1)):
                wy = min(y1, sy + 1) - max(y0, sy)
                for sx in range(int(x0), min(sw, int(x1 - 1e-9) + 1)):
                    k = wy * (min(x1, sx + 1) - max(x0, sx))
                    p = img[sy][sx]
                    for i in range(3):
                        t[i] += k * p[i] * p[3]
                    t[3] += k * p[3]
                    t[4] += k
            row.append((*(round(t[i] / t[3]) for i in range(3)), round(t[3] / t[4])) if t[3] else CLEAR)
        out.append(row)
    return out
