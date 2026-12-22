"""Print the extracted media manifest grouped by original import folder."""
import json, collections, sys, ntpath
m = json.load(open(sys.argv[1]))
groups = collections.defaultdict(list)
for k, v in m.items():
    d = ntpath.dirname(v.get("path", "")).lower()
    groups[d].append((int(k.split()[1]), v.get("name"), v.get("w"), v.get("h"), v.get("linkage"), v.get("kind")))
for d in sorted(groups):
    items = sorted(groups[d])
    if "tiles" in d:
        print(d, len(items), "tiles:", items[0][0], items[0][1], "..", items[-1][0], items[-1][1])
        continue
    print(d, len(items))
    print("   " + " | ".join("%s:%s %sx%s%s" % (i, n, w, h, (" [" + l + "]") if l else "") for i, n, w, h, l, k in items))
