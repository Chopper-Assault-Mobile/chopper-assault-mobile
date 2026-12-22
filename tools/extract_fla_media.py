"""Extract every library bitmap from a binary (pre-CS5) Flash .fla file as PNG.

Usage: python extract_fla_media.py <file.fla> <out_dir>
Needs: pip install olefile pillow

Writes <out_dir>/<Media_N>__<library name>.png plus manifest.json, which maps each
Media stream to its library name, original import path and (for sounds) linkage id.
"""
import json, os, re, struct, sys, zlib
import olefile
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
ole = olefile.OleFileIO(src)

# --- names: "Media N", <library name>, <import path>[, <linkage id>] in the Contents stream
data = ole.openstream("Contents").read()
strs = [m.group().decode("utf-16le") for m in re.finditer(rb"(?:[\x20-\x7e]\x00){2,160}", data)]
names = {}
for i, s in enumerate(strs):
    if re.fullmatch(r"Media \d+", s) and i + 2 < len(strs):
        entry = {"name": strs[i + 1], "path": strs[i + 2]}
        nxt = strs[i + 3] if i + 3 < len(strs) else ""
        if nxt and not nxt.startswith("Media ") and not re.search(r"[\/.]", nxt):
            entry["linkage"] = nxt
        names.setdefault(s, entry)

def decode_bitmap(d):
    kind = d[1]
    stride, w, h = struct.unpack_from("<HHH", d, 2)
    pos = 24
    pos += 1  # flag
    pal = None
    if kind == 3:
        n = struct.unpack_from("<H", d, pos)[0]; pos += 2
        if n == 0:
            n = 256
        pal = d[pos:pos + n * 4]; pos += n * 4
    compressed = d[pos]; pos += 1
    if compressed:
        comp = bytearray()
        while pos + 2 <= len(d):
            n = struct.unpack_from("<H", d, pos)[0]; pos += 2
            if n == 0:
                break
            comp += d[pos:pos + n]; pos += n
        raw = zlib.decompress(bytes(comp))
    else:
        raw = d[pos:]
    buf = bytearray(w * h * 4)
    for y in range(h):
        row = raw[y * stride:(y + 1) * stride]
        for x in range(w):
            if kind == 3:
                i = row[x] * 4
                a, r, g, b = pal[i], pal[i + 1], pal[i + 2], pal[i + 3]
            else:
                a, r, g, b = row[x * 4:x * 4 + 4]
            # stored premultiplied; un-premultiply
            if 0 < a < 255:
                r = min(255, r * 255 // a); g = min(255, g * 255 // a); b = min(255, b * 255 // a)
            o = (y * w + x) * 4
            buf[o:o + 4] = bytes((r, g, b, a))
    return Image.frombytes("RGBA", (w, h), bytes(buf))

manifest, ok, fail, other = {}, 0, 0, 0
for s in ole.listdir():
    name = "/".join(s)
    if not name.startswith("Media"):
        continue
    d = ole.openstream(name).read()
    info = dict(names.get(name, {}))
    info["bytes"] = len(d)
    if d[:2] in (b"\x03\x03", b"\x03\x05"):
        try:
            img = decode_bitmap(d)
            safe = re.sub(r"[^A-Za-z0-9_.-]", "_", os.path.splitext(info.get("name", "unnamed"))[0])
            fn = f"{name.replace(' ', '_')}__{safe}.png"
            img.save(os.path.join(out, fn))
            info.update(kind="bitmap", file=fn, w=img.width, h=img.height)
            ok += 1
        except Exception as e:
            info.update(kind="bitmap", error=str(e)); fail += 1
    elif d[:2] == b"\xff\xd8":
        fn = f"{name.replace(' ', '_')}.jpg"
        open(os.path.join(out, fn), "wb").write(d)
        info.update(kind="jpeg", file=fn); ok += 1
    else:
        info.update(kind="other"); other += 1
    manifest[name] = info
json.dump(manifest, open(os.path.join(out, "manifest.json"), "w"), indent=1)
print(f"bitmaps ok={ok} failed={fail} other(sound etc)={other}")
