"""Puts the player made by models/player.py into the Godot game: replaces those pieces in satansangel/assets/models.bin + .json.
    python tools/blender/put_player.py <out.json>     (plain Python; run again after the models were exported anew from the browser game)"""
import json, sys, os, array
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "satansangel", "assets") + os.sep
new = json.load(open(sys.argv[1])); d = json.load(open(P + "models.json")); old = open(P + "models.bin", "rb").read()
HAND = {"graySkin", "blackNail", "hoodie", "hoodieCuff"}  # of the gun and the sword only the hand and the sleeve are ours
KEEP = {"gun", "sword"}; out = bytearray(); size = {"pos": ("nv", 12), "nrm": ("nv", 12), "uv": ("nv", 8), "idx": ("ni", 4)}
def add(b): at = len(out); out.extend(b); return at
for name in dict.fromkeys([*d["index"], *new["parts"]]):
    l = []
    for e in d["index"].get(name, []):
        if name in new["parts"] and not (name in KEEP and e["mat"] not in HAND): continue
        l.append({**e, **{k: add(old[e[k]:e[k] + e[n] * w]) for k, (n, w) in size.items()}})
    for m, q in new["parts"].get(name, {}).items(): l.append({"mat": m, "nv": len(q["v"]) // 3, "ni": len(q["f"]), "pos": add(array.array("f", q["v"]).tobytes()), "nrm": add(array.array("f", q["n"]).tobytes()), "uv": add(array.array("f", q["u"]).tobytes()), "idx": add(array.array("i", q["f"]).tobytes())})
    d["index"][name] = l
d["avatar"].update(new["avatar"]); m = d["mats"]
m["hoodie"].update(tex="player_cloth", tint=[3.4, 3.4, 3.6], side=2); m["hoodieCuff"].update(tex="player_cloth", tint=[.8, .8, .85], side=2); m["pants"] = {"tex": "player_pants", "tint": [1.1, 1.1, 1.15], "rim": 0, "rough": .9, "side": 2}
m["graySkin"].update(tint=[.46, .47, .50])
json.dump(d, open(P + "models.json", "w"), separators=(",", ":")); open(P + "models.bin", "wb").write(out); print("models.bin", len(old), "->", len(out))
