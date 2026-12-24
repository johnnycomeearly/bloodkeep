"""Puts enemies and gore made by models/foes/*.py into the Godot game: replaces those pieces in satansangel/assets/models.bin + .json.
    python tools/blender/put_foes.py <ghoul.json> <knight.json> ...     (plain Python; run again after the models were exported anew from the browser game)"""
import json, sys, os, array
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "satansangel", "assets") + os.sep
d = json.load(open(P + "models.json")); old = open(P + "models.bin", "rb").read(); new = {}
for a in sys.argv[1:]:
    q = json.load(open(a)); new.update(q["parts"])
    for t, s in q["slots"].items(): d["slots"].setdefault(t, {}).update(s)
types = {n.split("|")[0] for n in new if not n.startswith("gore|")}; out = bytearray(); size = {"pos": ("nv", 12), "nrm": ("nv", 12), "uv": ("nv", 8), "col": ("nv", 4), "idx": ("ni", 4)}
def add(b): at = len(out); out.extend(b); return at
for name in dict.fromkeys([*d["index"], *new]):
    if name not in new:
        if name.split("|")[0] in types: del d["index"][name]; continue
        d["index"][name] = [{**e, **{k: add(old[e[k]:e[k] + e[n] * w]) for k, (n, w) in size.items() if k in e}} for e in d["index"][name]]; continue
    l = d["index"][name] = []
    for m, q in new[name].items():
        c = q["c"]; nv = len(q["v"]) // 3; col = bytearray(b"\xff" * (nv * 4)); col[0::4] = bytes(c[0::3]); col[1::4] = bytes(c[1::3]); col[2::4] = bytes(c[2::3])
        l.append({"mat": m, "nv": nv, "ni": len(q["f"]), "pos": add(array.array("f", q["v"]).tobytes()), "nrm": add(array.array("f", q["n"]).tobytes()), "uv": add(array.array("f", q["u"]).tobytes()), "col": add(bytes(col)), "idx": add(array.array("i", q["f"]).tobytes())})
# the torn-open chest sits just inside the front of the new ribs
def corners(name, mats): return [(e["pos"], e["nv"]) for e in d["index"][name] if e["mat"] in mats]
def pts(name, mats): return [t for p, n in corners(name, mats) for t in (lambda a: list(zip(a[0::3], a[1::3], a[2::3])))(array.array("f", bytes(out[p:p + n * 12])))]
for t in types:
    if t + "|torso|main" not in d["index"] or t not in d["rib"]: continue
    q = [p for p in pts(t + "|torso|main", {"skin"}) if abs(p[0]) < .09 and .22 < p[1] < .46]
    if q: r = d["rib"][t]; f = sorted(p[2] for p in q)[len(q) // 6]; r["pos"] = [0, .33, f]; print(t, "chest front", round(f, 3), r)
json.dump(d, open(P + "models.json", "w"), separators=(",", ":")); open(P + "models.bin", "wb").write(out); print("models.bin", len(old), "->", len(out))
