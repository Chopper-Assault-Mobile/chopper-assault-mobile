"""Convert the level definitions in the original ActionScript into game/src/data/levels.json.

Usage: python build_levels.py <Page_1.as> <out.json>
"""
import json
import re
import sys

src = open(sys.argv[1], encoding="utf-8").read()
start = src.index("levels = new Array();")
end = src.index("//guns needing unlock")
block = re.sub(r"/\*.*?\*/", "", src[start:end], flags=re.S)

ENV = {"0": 0, "ENVIRONMENT_SNOW": 1, "ENVIRONMENT_LEAF": 2}
BS = chr(92)  # backslash


def field(body, key):
    """Return the quoted string value of `key:` in an object literal body."""
    m = re.search(r"(?:^|[\s,{])" + key + r"\s*:\s*\"", body)
    if not m:
        return None
    i = m.end()
    out = []
    while body[i] != '"':
        if body[i] == BS:
            nxt = body[i + 1]
            out.append("\n" if nxt == "n" else nxt)
            i += 2
        else:
            out.append(body[i])
            i += 1
    return "".join(out)


levels = []
for m in re.finditer(r"levels\[(\d+)\]\s*=\s*\{(.*?)\n\}", block, flags=re.S):
    idx, body = int(m.group(1)), m.group(2)
    lv = {"index": idx}
    for key in ("d", "c", "b", "e", "t", "bg", "name", "bgm"):
        v = field(body, key)
        if v is not None:
            lv[key] = v
    for key in ("bs", "s", "gunUnlock", "mapd", "mapdx", "mapdy"):
        mm = re.search(r"(?:^|[\s,{])" + key + r"\s*:\s*(-?\d+)", body)
        if mm:
            lv[key] = int(mm.group(1))
    mm = re.search(r"env\s*:\s*(\w+)", body)
    lv["env"] = ENV[mm.group(1)] if mm else 0
    levels.append(lv)

levels.sort(key=lambda l: l["index"])
assert [l["index"] for l in levels] == list(range(len(levels))), [l["index"] for l in levels]
json.dump(levels, open(sys.argv[2], "w"), separators=(",", ":"))
for l in levels:
    w, h = l["d"].split(",")[:2]
    n = len([x for x in l["e"].split("|") if x])
    print(l["index"], l["name"], f"{w}x{h}", l["t"], l["bg"], l["bgm"], "entities:", n)
