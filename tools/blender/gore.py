"""Bloodkeep GORE models, sculpted the same way as the enemies (signed distances + Blender finish).
    python gore.py gore_baked.json
Writes meshes keyed gore|<model>|<material> (materials: flesh, wound, organ, bone), all at unit size:
  stump    torn limb/neck stump: cut face points +y (ragged skin flaps, muscle bundles + torn strands,
           splintered bone with hollow marrow, two severed arteries)
  wound    torn bullet/blade wound facing +z: ragged flesh lip around a dark crater, a bone splinter
  ribcage  opened chest facing -z: torn skin frame, ribs + sternum, heart, lungs, spilling intestines
  chunk0-3 gibs: meat lump with torn face, rib slab, organ/intestine cluster, splintered bone in meat
"""
import sys, math, json
import numpy as np
from skimage.measure import marching_cubes
sys.path.insert(0, __import__("os").path.dirname(__file__))
import sculpt as S
from sculpt import E, C, Shape

S.VOX = 0.012  # gore is modelled at unit size (about 1 m across), scaled down in the game
S.TRIS_PER_M2 = 260
S.MIN_TRIS, S.MAX_TRIS = 80, 1400
S.DETAIL.update({"flesh": ("STUCCI", .06, .006), "wound": ("STUCCI", .05, .008), "organ": ("CLOUDS", .08, .006), "bone": ("STUCCI", .05, .003)})

# ---- 3D value noise (for ragged torn edges and lumpy meat) ----
def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 144665) & 0xFFFFFFFF
    h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0
def vnoise(p, freq, seed):
    q = p * freq
    i = np.floor(q).astype(np.int64); f = q - i
    u = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2])
                out = out + w * _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
    return out * 2 - 1
def fbm(p, freq, seed):
    return vnoise(p, freq, seed) * .65 + vnoise(p, freq * 2.3, seed + 7) * .35

class Noisy(Shape):
    def __init__(self, sp, k, op="add", amp=0.0, freq=8.0, seed=1):
        super().__init__(sp, k, op); self.amp, self.freq, self.seed = amp, freq, seed
        self.lo = self.lo - amp; self.hi = self.hi + amp
    def dist(self, p):
        d = super().dist(p)
        return d + self.amp * fbm(p, self.freq, self.seed) if self.amp else d

def CYL(c, r, h, rot=(0, 0, 0), top=1.0):
    return {"kind": "cyl", "x": c[0], "y": c[1], "z": c[2], "sx": 2 * r, "sy": h, "sz": 2 * r, "rx": rot[0], "ry": rot[1], "rz": rot[2], "topScale": top}
def BOX(c, s, rot=(0, 0, 0)):
    return {"kind": "box", "x": c[0], "y": c[1], "z": c[2], "sx": s[0], "sy": s[1], "sz": s[2], "rx": rot[0], "ry": rot[1], "rz": rot[2]}
def chain(pts, r0, r1):
    out = []
    for i in range(len(pts) - 1):
        out.append(C(pts[i], pts[i + 1], r0 + (r1 - r0) * i / max(1, len(pts) - 2)))
    return out

def stump():
    m = {"flesh": [], "wound": [], "bone": [], "organ": []}
    m["flesh"].append(Noisy(CYL((0, -.32, 0), .5, .6, top=1.02), .04, amp=.025, freq=6, seed=3))
    for i in range(7):  # ragged skin flaps curling up/out round the rim
        a = i / 7 * math.tau + .3
        m["flesh"].append(Noisy(E((math.cos(a) * .47, .0, math.sin(a) * .47), (.13, .14, .035), (0, -a + math.pi / 2, .0)), .03, amp=.02, freq=12, seed=10 + i))
        m["flesh"][-1].sp["rx"] = .5 * math.sin(a * 3)
    m["wound"].append(Noisy(E((0, -.01, 0), (.46, .06, .46)), .05, amp=.025, freq=9, seed=4))
    for i in range(6):  # muscle bundles on the cut face
        a = i / 6 * math.tau
        m["wound"].append(Noisy(E((math.cos(a) * .27, .03, math.sin(a) * .27), (.14, .06, .12), (0, -a, 0)), .05, amp=.02, freq=14, seed=20 + i))
    for i in range(4):  # torn muscle strands
        a = i / 4 * math.tau + .7
        m["wound"] += [Noisy(sp, .02, amp=.01, freq=20, seed=30 + i) for sp in chain([(math.cos(a) * .3, .02, math.sin(a) * .3), (math.cos(a) * .4, .14, math.sin(a) * .4), (math.cos(a) * .48, .18, math.sin(a) * .5)], .045, .02)]
    m["bone"].append(Noisy(C((0, -.15, 0), (0, .34, 0), .14), .02, amp=.01, freq=10, seed=5))
    for i in range(3):  # splinters
        a = i / 3 * math.tau + .4
        m["bone"].append(Shape(E((math.cos(a) * .07, .44, math.sin(a) * .07), (.035, .13, .03), (math.sin(a) * .35, 0, -math.cos(a) * .35)), .015))
    m["bone"].append(Shape(E((0, .36, 0), (.09, .1, .09)), .02, "cut"))  # hollow marrow
    m["wound"].append(Shape(E((0, .3, 0), (.075, .05, .075)), .02))       # marrow
    for x, z in ((-.26, .14), (.22, -.18)):                                  # severed arteries
        m["organ"].append(Noisy(C((x, -.1, z), (x * 1.1, .2, z * 1.1), .055), .02, amp=.008, freq=16, seed=40))
        m["organ"].append(Shape(E((x * 1.1, .22, z * 1.1), (.03, .05, .03)), .015, "cut"))
    return m

def wound():
    m = {"flesh": [], "wound": [], "bone": [], "organ": []}
    for i in range(9):  # torn ring of flesh
        a = i / 9 * math.tau
        m["flesh"].append(Noisy(E((math.cos(a) * .33, math.sin(a) * .33, 0), (.16, .16, .11)), .06, amp=.04, freq=10, seed=50 + i))
    m["flesh"].append(Shape(E((0, 0, .05), (.3, .3, .2)), .06, "cut"))
    m["wound"].append(Noisy(E((0, 0, -.06), (.34, .34, .16)), .05, amp=.03, freq=12, seed=60))
    m["wound"].append(Noisy(E((.08, -.06, .0), (.14, .12, .1)), .04, amp=.02, freq=16, seed=61))
    m["bone"].append(Shape(E((-.1, .08, .12), (.03, .03, .16), (.5, .4, 0)), .015))
    return m

def ribcage():
    m = {"flesh": [], "wound": [], "bone": [], "organ": []}
    m["wound"].append(Noisy(E((0, .05, .1), (.5, .58, .14)), .05, amp=.03, freq=7, seed=70))
    for i in range(24):  # torn skin frame round the opening
        a = i / 24 * math.tau
        r = 1 + .08 * math.sin(a * 5) + .05 * math.sin(a * 11)
        m["flesh"].append(Noisy(E((math.cos(a) * .52 * r, .05 + math.sin(a) * .6 * r, -.02), (.11, .1, .05), (0, 0, a)), .09, amp=.04, freq=11, seed=80 + i))
    m["bone"] += [Shape(C((0, .42, -.07), (0, -.12, -.07), .035), .01)]           # sternum
    for i in range(5):                                                                 # ribs
        y = .36 - i * .11
        for sx in (-1, 1):
            pts = [(sx * .03, y, -.07), (sx * .2, y - .02, -.09), (sx * .36, y - .05, -.03), (sx * .44, y - .08, .06)]
            m["bone"] += [Shape(sp, .012) for sp in chain(pts, .026, .022)]
    m["organ"] += [Noisy(E((-.08, .14, -.0), (.13, .16, .11), (0, 0, .3)), .04, amp=.015, freq=10, seed=90),   # heart
                   Noisy(E((-.25, .18, .04), (.16, .25, .1)), .05, amp=.02, freq=8, seed=91),                 # lungs
                   Noisy(E((.25, .18, .04), (.16, .25, .1)), .05, amp=.02, freq=8, seed=92)]
    pts = [(-.28 + .56 * t, -.16 - .14 * t + .06 * math.sin(t * 15), -.02 - .1 * math.sin(t * 7)) for t in np.linspace(0, 1, 16)]
    pts += [(.28 - .4 * t, -.34 - .2 * t, -.1 - .06 * math.cos(t * 9)) for t in np.linspace(0, 1, 9)[1:]]
    m["organ"] += [Noisy(sp, .02, amp=.008, freq=18, seed=93) for sp in chain(pts, .055, .05)]          # intestines
    return m

def chunk(v):
    m = {"flesh": [], "wound": [], "bone": [], "organ": []}
    if v == 0:
        m["flesh"].append(Noisy(E((0, 0, 0), (.5, .38, .44)), .05, amp=.07, freq=5, seed=100))
        m["wound"].append(Noisy(E((.2, -.04, 0), (.34, .32, .34)), .05, amp=.05, freq=8, seed=101))
        m["bone"].append(Shape(E((-.1, .2, .1), (.05, .2, .05), (.4, 0, .5)), .015))
    elif v == 1:
        m["wound"].append(Noisy(E((0, 0, 0), (.5, .24, .42)), .05, amp=.05, freq=6, seed=110))
        m["flesh"].append(Noisy(E((0, -.12, 0), (.48, .12, .4)), .04, amp=.04, freq=7, seed=111))
        for i in (-1, 0, 1):
            m["bone"] += [Shape(sp, .01) for sp in chain([(i * .25, .1, -.4), (i * .27, .22, -.05), (i * .25, .18, .35)], .05, .045)]
    elif v == 2:
        pts = [(.3 * math.cos(t), .12 * math.sin(t * 2.5), .3 * math.sin(t)) for t in np.linspace(0, math.tau * 1.4, 22)]
        m["organ"] += [Noisy(sp, .02, amp=.012, freq=14, seed=120) for sp in chain(pts, .1, .09)]
        m["organ"].append(Noisy(E((-.15, .05, .1), (.28, .14, .22)), .05, amp=.03, freq=8, seed=121))
        m["flesh"].append(Noisy(E((.18, -.06, -.14), (.2, .15, .18)), .04, amp=.04, freq=9, seed=122))
    else:
        m["bone"].append(Noisy(C((0, -.45, 0), (0, .38, 0), .13), .02, amp=.01, freq=10, seed=130))
        m["bone"].append(Noisy(E((0, -.5, 0), (.2, .17, .2)), .04, amp=.015, freq=9, seed=131))
        for i in range(3):
            a = i / 3 * math.tau
            m["bone"].append(Shape(E((math.cos(a) * .06, .48, math.sin(a) * .06), (.03, .12, .03), (math.sin(a) * .4, 0, -math.cos(a) * .4)), .012))
        m["flesh"].append(Noisy(E((0, -.15, 0), (.3, .32, .3)), .05, amp=.06, freq=7, seed=132))
        m["wound"].append(Noisy(E((0, .1, 0), (.22, .1, .22)), .04, amp=.03, freq=10, seed=133))
    return m

def build(model):
    out = {}
    for slot, shapes in model.items():
        if not shapes:
            continue
        shapes = [s for s in shapes if s.op == "add"] + [s for s in shapes if s.op == "cut"]
        field, lo, axes = S.evaluate(shapes, 1.0)
        if field.min() >= 0:
            continue
        pad = np.pad(field, 1, constant_values=1.0)
        v, f, _, _ = marching_cubes(pad, level=0.0, spacing=(S.VOX,) * 3, gradient_direction="ascent")
        out[slot] = S.blender_finish(v - S.VOX + lo, f, slot, hash(slot) % 1000)
    return out

def main():
    models = {"stump": stump(), "wound": wound(), "ribcage": ribcage()}
    for v in range(4):
        models[f"chunk{v}"] = chunk(v)
    res = {}
    for name, model in models.items():
        for slot, mesh in build(model).items():
            res[f"gore|{name}|{slot}"] = mesh
            print(f"gore {name} {slot}: {len(mesh['f']) // 3} tris", flush=True)
    json.dump(res, open(sys.argv[-1], "w"))

if __name__ == "__main__":
    main()
