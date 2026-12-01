"""Shared kit for the from-scratch enemy models (tools/blender/models/<type>.py).

All enemies share one skeleton layout (drawn coordinates, metres, before each enemy's overall size):
  ground 0, ankle .09, knee .38 (KNEE HINGE), hip .74, chest ~1.47, shoulder 1.63, neck 1.71, head centre 1.88,
  jaw hinge ~1.80, elbow 1.33 (ELBOW HINGE), wrist ~1.06, fingertips ~.83.  Faces -z.  x = left/right.
Widths scale with the enemy's `bulk` (k = bulk / .9; the ghoul is .9).

A model is a dict  part -> segment -> material -> [Shape].  `build(type, model)` turns it into game meshes:
signed-distance surfaces (marching cubes) -> Blender relax/detail/decimate -> each part relative to where the
game draws it (skeletons.json) -> keys type|part|segM/segL|material (wings: type|wingL|W, relative to the torso).
"""
import sys, os, math, json
import numpy as np
from skimage.measure import marching_cubes
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import sculpt as S
from sculpt import E, C, Shape
from gore import Noisy, CYL, chain

SK = json.load(open(os.path.join(HERE, "skeletons.json")))
S.TRIS_PER_M2 = 9000
S.MIN_TRIS, S.MAX_TRIS = 40, 2600
S.DETAIL.update({"skin": ("STUCCI", .012, .0009), "eye": None, "cloth": ("MARBLE", .025, .0015), "metal": None, "wood": ("WOOD", .03, .0008)})

# hinge lines in drawn coordinates
ELBOW_Y, KNEE_Y = 1.33, .38

def cone(a, b, r0, r1):
    """tapered round limb from a (radius r0) to b (radius r1)"""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a; L = float(np.linalg.norm(d)); u = d / L
    rx = math.atan2(-u[2], u[1]) if abs(u[0]) < .999 else 0.0
    rz = -math.atan2(u[0], math.hypot(u[1], u[2]))
    m = (a + b) / 2
    return CYL(tuple(m), r0, L, (rx, 0, rz), max(.02, r1 / r0))

def claw(base, tip, r):
    return cone(base, tip, r, r * .08)

def BOX(c, s, rot=(0, 0, 0)):
    return {"kind": "box", "x": c[0], "y": c[1], "z": c[2], "sx": s[0], "sy": s[1], "sz": s[2], "rx": rot[0], "ry": rot[1], "rz": rot[2]}

def sh(sp, k=.02, op="add"): return Shape(sp, k, op)
def cut(sp, k=.015): return Shape(sp, k, "cut")
def chainS(pts, r0, r1, k=.006): return [Shape(sp, k) for sp in chain(pts, r0, r1)]

def new_model():
    return {p: {} for p in ("head", "torso", "armL", "armR", "legL", "legR")}

def add(model, part, seg, mat, shapes):
    model.setdefault(part, {}).setdefault(seg, {}).setdefault(mat, []).extend(shapes)

# ------------------------------------------------------------------ body kit
def torso(k=1.0, muscle=0.0, gaunt=1.0, belly=0.0, ribs=True, spine=True):
    """Human torso. k = width factor. muscle 0..1 (pecs, abs, lats, traps), gaunt 0..1 (hollow belly, ribs),
    belly 0..1 (pot belly)."""
    X = lambda v: v * k
    sk = []
    sk += [Noisy(E((0, 1.47, 0), (X(.158 + .03 * muscle), .19, X(.108 + .02 * muscle))), .04, amp=.002, freq=30, seed=1),   # ribcage
           sh(E((0, 1.595, X(.012)), (X(.185 + .04 * muscle), .07, X(.088 + .02 * muscle))), .04),                         # shoulder girdle
           sh(E((0, 1.06, X(.005)), (X(.098 + .05 * muscle + .07 * belly), .2, X(.072 + .03 * muscle + .09 * belly))), .05),  # abdomen
           sh(E((0, .9, X(.005)), (X(.125 + .03 * muscle + .04 * belly), .08, X(.088 + .02 * muscle + .04 * belly))), .05),
           sh(E((0, .8, X(.005)), (X(.148 + .02 * muscle), .09, X(.1 + .01 * muscle))), .05),                              # pelvis
           sh(C((0, 1.6, 0), (0, 1.735, X(.012)), X(.05 + .025 * muscle)), .03),                                           # neck base
           sh(C((0, .86, X(.07)), (0, 1.6, X(.085)), X(.03)), .04)]                                                       # back
    for sx in (-1, 1):
        sk += [sh(C((sx * X(.04), 1.722, X(.02)), (sx * X(.2), 1.642, X(.01)), X(.044 + .03 * muscle)), .03),             # trapezius
               sh(E((sx * X(.228), 1.6, 0), (X(.058 + .02 * muscle),) * 3), .03),                                         # shoulder socket
               sh(C((sx * X(.02), 1.665, X(-.072)), (sx * X(.19), 1.663, X(-.04)), .013), .012),                          # collarbone
               sh(E((sx * X(.09), 1.57, X(.093)), (X(.066), .078, X(.024)), (0, sx * .25, sx * .15)), .03),               # shoulder blade
               sh(E((sx * X(.12), .876, X(-.03)), (X(.033), .024, X(.05))), .02),                                         # hip crest
               sh(E((sx * X(.108), .72, 0), (X(.074),) * 3), .04),                                                        # hip socket
               sh(E((sx * X(.085), 1.07, X(-.01)), (X(.03 + .02 * muscle), .16, X(.05))), .04),                          # obliques
               sh(E((sx * X(.1), 1.29, X(-.02)), (X(.05), .05, X(.07))), .04)]                                            # ribcage flare
        if muscle > 0:
            m = muscle
            sk += [sh(E((sx * X(.085), 1.53, X(-.085 - .015 * m)), (X(.08 * m + .02), .06, X(.03 * m + .01)), (0, 0, sx * .12)), .03),  # pecs
                   sh(E((sx * X(.13), 1.47, X(.07)), (X(.07 * m + .02), .14, X(.035 * m + .01))), .04)]                                  # lats
            for y in (1.24, 1.15, 1.06):
                sk.append(sh(E((sx * X(.04), y, X(-.07 - .02 * m)), (X(.034), .036, X(.02 * m + .006))), .02))                          # abs
        if ribs:
            for i in range(6):
                y = 1.555 - i * .044
                pts = [(sx * X(.152) * math.sin(t) * (1 - .035 * i), y - .03 * (t - .3), X(-.103) * math.cos(t) * (1 - .03 * i)) for t in np.linspace(.3, 1.75, 7)]
                sk += chainS(pts, .0085 * gaunt + .002, .007 * gaunt + .002, .012)
    if gaunt > 0:
        sk.append(cut(E((0, 1.08, X(-.098)), (X(.07), .14, X(.032 * gaunt))), .03))                                     # hollow belly
    sk.append(sh(C((0, 1.31, X(-.1)), (0, 1.07, X(-.104)), .011), .012) if gaunt > .3 else sh(C((0, 1.62, X(-.1)), (0, 1.4, X(-.11)), .012), .012))  # sternum
    if spine:
        for i in range(14):
            y = 1.7 - i * .062
            sk.append(sh(E((0, y, X(.1 if y > 1.3 else .09)), (X(.014), .013, X(.016))), .008))
    sk.append(cut(C((0, 1.67, X(.118)), (0, 1.32, X(.1)), .012), .015))                                             # groove beside the spine
    return sk

def arm(s, seg, k=1.0, upper=.041, fore=.032, muscle=0.0, fingers=4, finger_len=1.0, claws=.04, hand=1.0, knuckles=True):
    """Arm hanging at the side. s = -1 left, +1 right. Returns {skin:[], bone:[]} for one hinge segment."""
    X = lambda v: v * k
    x = s * .297 * k  # arm line follows the shoulder width
    skin, bone = [], []
    m = muscle
    if seg == "segM":
        skin += [sh(E((s * X(.262), 1.585, 0), (upper * 1.3 + .02 * m, .074 + .01 * m, upper * 1.4 + .02 * m)), .03),     # deltoid
                 sh(E((s * X(.25), 1.62, 0), (upper * 1.3,) * 3), .03),                                                 # shoulder ball
                 sh(cone((s * X(.27), 1.57, 0), (x, 1.315, -.008), upper, upper * .74), .03),                           # upper arm
                 sh(E((x, 1.46, -.022 - .01 * m), (upper * .68 + .01 * m, .058 + .01 * m, upper * .63 + .01 * m)), .02),  # biceps
                 sh(E((x, 1.48, .02 + .008 * m), (upper * .73 + .01 * m, .068, upper * .68 + .01 * m)), .02),            # triceps
                 sh(E((x, 1.33, .002), (fore * .95, fore, fore * .95)), .025),                                          # elbow
                 sh(E((x, 1.32, .03), (.02, .022, .018)), .01)]                                                         # point of the elbow
    else:
        skin += [sh(E((x, 1.33, -.004), (fore * .88, fore * .94, fore * .88)), .02),                                    # elbow inside the bend
                 sh(cone((x, 1.35, -.006), (x, 1.075, -.038), fore, fore * .64), .025),                                 # forearm
                 sh(E((x + s * .003, 1.245, -.02), (fore * .97 + .01 * m, .058, fore * .88 + .008 * m)), .02),           # forearm muscle
                 sh(E((x, 1.057, -.04), (fore * .66, .02, fore * .69)), .01),                                           # wrist
                 sh(E((x + s * .015, 1.062, -.03), (.009, .011, .009)), .005),                                          # ulna knob
                 sh(E((x, 1.0, -.052), (.016 * hand, .048 * hand, .036 * hand)), .015)]                                 # palm (faces the body)
        fl = finger_len * hand
        for i in range(fingers):
            z = -.082 * hand + i * (.063 * hand / max(1, fingers - 1))
            pts = [(x, .958, z), (x + s * .003, .958 - .046 * fl, z - .008), (x + s * .004, .958 - .085 * fl, z - .02), (x + s * .004, .958 - .118 * fl, z - .036)]
            skin += chainS(pts, (.0085 - i * .0005) * hand, .0058 * hand)
            if knuckles:
                skin += [sh(E(p, (.0095 * hand,) * 3), .004) for p in pts[1:3]]
            if claws > 0:
                tip = pts[-1]
                bone.append(sh(claw(tip, (tip[0], tip[1] - claws, tip[2] - claws * .65), .0062 * hand), .003))
        tp = [(x - s * .005, 1.005, -.084 * hand), (x - s * .009, .958, -.104 * hand), (x - s * .011, .926, -.11 * hand)]  # thumb
        skin += chainS(tp, .01 * hand, .007 * hand)
        if claws > 0:
            bone.append(sh(claw(tp[-1], (tp[-1][0], tp[-1][1] - claws * .75, tp[-1][2] - claws * .4), .0065 * hand), .003))
    return {"skin": skin, "bone": bone}

def leg(s, seg, k=1.0, thigh=.062, shin=.037, muscle=0.0, foot="human", toes=4, claws=.026):
    """Leg. foot: human | clawed (toes with claws) | hoof (split goat hoof) | talon (bird) | paw."""
    x = s * .108 * k
    skin, bone, dark = [], [], []
    m = muscle
    if seg == "segM":
        skin += [sh(E((x, .71, 0), (thigh * 1.1,) * 3), .03),                                                  # hip ball
                 sh(cone((x, .7, 0), (x, .365, -.044), thigh, thigh * .62), .03),                               # thigh
                 sh(E((x, .565, -.03 - .008 * m), (thigh * .75 + .012 * m, .095, thigh * .68 + .01 * m)), .025),  # quads
                 sh(E((x, .6, .028 + .006 * m), (thigh * .68 + .01 * m, .088, thigh * .62 + .01 * m)), .025),     # hamstrings
                 sh(E((x - s * .034 * k, .62, 0), (thigh * .52, .075, thigh * .62)), .02),                      # inner thigh
                 sh(E((x, .385, -.045), (shin * .97, shin, shin * .97)), .028),                                 # knee
                 sh(E((x, .39, -.085), (shin * .65, shin * .78, shin * .46)), .01)]                             # kneecap
    else:
        skin += [sh(E((x, .38, -.045), (shin * .9,) * 3), .02),                                                 # knee inside the bend
                 sh(cone((x, .4, -.046), (x, .06, .022), shin, shin * .6), .025),                               # shin
                 sh(E((x, .29, -.006), (shin * .9 + .01 * m, .068, shin * 1.08 + .01 * m)), .02),                # calf
                 sh(C((x, .35, -.077), (x, .13, -.012), .008), .008)]                                           # shin bone ridge
        if foot in ("human", "clawed", "paw"):
            skin += [sh(E((x, .075, .02), (shin * .65, .03, shin * .7)), .02),                                   # ankle
                     sh(E((x + .024, .09, .025), (.014, .015, .014)), .006), sh(E((x - .024, .092, .025), (.014, .015, .014)), .006),
                     sh(E((x, .034, .036), (.029, .032, .032)), .025),                                          # heel
                     sh(E((x, .028, -.028), (.033, .022, .066)), .025)]                                         # foot
            for i in range(toes):
                tx = x + (i - (toes - 1) / 2) * .017 * s
                pts = [(tx, .024, -.085), (tx, .016, -.112), (tx, .011, -.132)]
                skin += chainS(pts, .0095, .007, .005)
                if foot != "human" and claws > 0:
                    bone.append(sh(claw(pts[-1], (tx, .006, -.132 - claws), .0065), .003))
        elif foot == "hoof":
            skin += [sh(E((x, .1, .015), (shin * .7, .04, shin * .75)), .02)]
            for sx in (-1, 1):
                dark.append(sh(E((x + sx * .016, .035, -.01), (.019, .035, .038)), .008))                          # split hoof halves
        elif foot == "talon":
            skin += [sh(E((x, .07, .01), (shin * .55, .04, shin * .6)), .02)]
            for a in (-.5, 0, .5):
                pts = [(x, .04, 0), (x + math.sin(a) * .05, .02, -math.cos(a) * .05), (x + math.sin(a) * .09, .012, -math.cos(a) * .09)]
                skin += chainS(pts, .011, .008, .005)
                bone.append(sh(claw(pts[-1], (x + math.sin(a) * .12, -.002, -math.cos(a) * .12), .008), .003))
            pts = [(x, .04, .01), (x, .02, .06)]
            skin += chainS(pts, .01, .008, .005)
            bone.append(sh(claw(pts[-1], (x, .0, .085), .007), .003))
    return {"skin": skin, "bone": bone, "dark": dark}

def human_body(model, k=1.0, muscle=0.0, gaunt=0.0, belly=0.0, upper=.041, fore=.032, thigh=.062, shin=.037,
               fingers=4, finger_len=1.0, claws=.04, hand=1.0, foot="human", toes=4, toe_claws=.026, ribs=True, skin="skin"):
    add(model, "torso", "segM", skin, torso(k, muscle, gaunt, belly, ribs))
    for part, s in (("armL", -1), ("armR", 1)):
        for seg in ("segM", "segL"):
            a = arm(s, seg, k, upper, fore, muscle, fingers, finger_len, claws, hand)
            add(model, part, seg, skin, a["skin"]); add(model, part, seg, "bone", a["bone"])
    for part, s in (("legL", -1), ("legR", 1)):
        for seg in ("segM", "segL"):
            l = leg(s, seg, k, thigh, shin, muscle, foot, toes, toe_claws)
            add(model, part, seg, skin, l["skin"]); add(model, part, seg, "bone", l["bone"]); add(model, part, seg, "dark", l["dark"])

def neck_stub(k=1.0, r=.046):
    return [sh(C((0, 1.70, .018 * k), (0, 1.82, .022 * k), r * k), .03)]

def eye_pair(x, y, z, r=.0115, socket=True, k=1.0):
    """returns (skin cuts, dark pits, eyes)"""
    cuts, dark, eyes = [], [], []
    for sx in (-1, 1):
        if socket:
            cuts.append(cut(E((sx * x, y, z - .006), (r * 2.3, r * 2.2, r * 2.2)), .012))
            dark.append(sh(E((sx * x, y, z + .009), (r * 1.7, r * 1.65, r * 1.4)), .008))
        eyes.append(sh(E((sx * x, y, z + .002), (r, r * .95, r * .8)), .004))
    return cuts, dark, eyes

def teeth_row(n, y0, y1, z0, width, r=.0055, curve=.55, spread=0):
    out = []
    for i in range(n):
        x = (i / max(1, n - 1) - .5) * width
        z = z0 + abs(x) * curve
        out.append(sh(cone((x, y0, z), (x * (1 + spread), y1, z - .002), r, r * .6), .003))
    return out

def horn(pts, r0, r1, k=.008):
    """curved horn through points, tapering to a sharp tip"""
    out = chainS(pts[:-1], r0, r1 * 1.4, k)
    out.append(sh(claw(pts[-2], pts[-1], r1 * 1.4), .004))
    return out

# ------------------------------------------------------------------ build
VOX = {"head": .0034, "torso": .0048, "armL_segM": .0045, "armR_segM": .0045, "armL_segL": .0028, "armR_segL": .0028,
       "legL_segM": .0048, "legR_segM": .0048, "legL_segL": .0034, "legR_segL": .0034, "wingL": .006, "wingR": .006}

def surface(shapes, vox):
    shapes = [s for s in shapes if s.op == "add"] + [s for s in shapes if s.op == "cut"]
    S.VOX = vox
    field, lo, axes = S.evaluate(shapes, 1.0)
    if field.min() >= 0:
        return None
    pad = np.pad(field, 1, constant_values=1.0)
    v, f, _, _ = marching_cubes(pad, level=0.0, spacing=(vox,) * 3, gradient_direction="ascent")
    return v - vox + lo, f

def build(type_, model, dst, scale_vox=1.0, vox_override=None):
    """model: part -> seg -> material -> shapes (drawn body coordinates)."""
    sk = SK[type_ if type_ != "knight_armor" else "knight"]["parts"]
    res, body = {}, {}
    for part, segs in model.items():
        for seg, mats in segs.items():
            for slot, shapes in mats.items():
                if not any(s.op == "add" for s in shapes):
                    continue
                vox = VOX.get(part if part.startswith("wing") or part in ("head", "torso") else f"{part}_{seg}", .0045) * scale_vox
                if vox_override and (part, slot) in vox_override:
                    vox = vox_override[(part, slot)]
                if slot in ("bone", "eye", "dark", "metal"):
                    vox = min(vox, .0034 * scale_vox)
                surf = surface(shapes, vox)
                if surf is None:
                    continue
                mesh = S.blender_finish(surf[0], surf[1], slot, len(res))
                key = f"{type_}|{part}|{seg}|{slot}"
                body[key] = mesh
                rc = sk["torso" if part.startswith("wing") else part]["rc"]
                vv = mesh["v"]
                res[key] = {"v": [round(vv[i] - rc[i % 3], 5) for i in range(len(vv))], "f": mesh["f"]}
                print(f"{key}: {len(mesh['f']) // 3} tris", flush=True)
    old = json.load(open(dst)) if os.path.exists(dst) else {}
    old = {k: v for k, v in old.items() if k.split("|")[0] != type_}
    old.update(res)
    json.dump(old, open(dst, "w"))
    bp = dst.replace(".json", "_body.json")
    oldb = json.load(open(bp)) if os.path.exists(bp) else {}
    oldb = {k: v for k, v in oldb.items() if k.split("|")[0] != type_}
    oldb.update(body)
    json.dump(oldb, open(bp, "w"))

# ------------------------------------------------------------------ reuse old blueprint pieces (weapons) in place
BP = json.load(open(os.path.join(HERE, "blueprints.json")))

def from_blueprint(specs, type_, part, k_blend=.004, slots=None, scale=1.0):
    """Old blueprint shapes (part model coords) -> crisp Shapes in drawn coordinates, grouped by material.
    Used for weapons, so they sit exactly where the attack animations expect them."""
    sk = SK[type_]
    bulk = sk["bulk"]
    rc = sk["parts"][part]["rc"]
    out = {}
    for sp in specs:
        if slots and sp["slot"] not in slots:
            continue
        kind = sp["kind"]
        if kind in ("tri", "torus"):
            continue
        d = dict(sp)
        d["x"] = rc[0] + sp["x"] * bulk; d["y"] = rc[1] + sp["y"]; d["z"] = rc[2] + sp["z"] * bulk
        d["sx"] = sp["sx"] * bulk * scale; d["sz"] = sp["sz"] * bulk * scale; d["sy"] = sp["sy"] * scale
        if kind == "cone":
            d["kind"] = "cyl"; d["topScale"] = .03
        out.setdefault(sp["slot"], []).append(Shape(d, k_blend))
    return out

def add_groups(model, part, seg, groups, rename=None):
    for slot, shapes in groups.items():
        add(model, part, seg, (rename or {}).get(slot, slot), shapes)

def split_by_hinge(groups, part, hinge_y):
    """split blueprint-derived shapes into the main / lower segment by height (weapon in the hand -> lower)"""
    m, l = {}, {}
    for slot, shapes in groups.items():
        for s in shapes:
            y = s.sp["y"] if s.sp["kind"] != "capsule" else (s.sp["a"][1] + s.sp["b"][1]) / 2
            (l if y < hinge_y else m).setdefault(slot, []).append(s)
    return m, l

# ------------------------------------------------------------------ thin membranes (wings, cloaks)
class Tri(Shape):
    """a thin triangular slab (wing membrane / cloth panel): distance to the triangle minus half the thickness"""
    def __init__(self, a, b, c, t=.012, k=.01, op="add"):
        self.sp = {"kind": "tri"}; self.k = k; self.op = op
        self.a, self.b, self.c, self.t = np.array(a, float), np.array(b, float), np.array(c, float), t
        pts = np.stack([self.a, self.b, self.c])
        self.lo, self.hi = pts.min(0) - t, pts.max(0) + t
    def dist(self, p):
        a, b, c = self.a, self.b, self.c
        ba, pa, cb, pb, ac, pc = b - a, p - a, c - b, p - b, a - c, p - c
        nor = np.cross(ba, ac)
        def dot2(v): return np.sum(v * v, axis=-1)
        s = (np.sign(np.sum(np.cross(ba, nor) * pa, -1)) + np.sign(np.sum(np.cross(cb, nor) * pb, -1)) + np.sign(np.sum(np.cross(ac, nor) * pc, -1)))
        e1 = dot2(ba[None] * np.clip(np.sum(ba * pa, -1) / dot2(ba), 0, 1)[..., None] - pa)
        e2 = dot2(cb[None] * np.clip(np.sum(cb * pb, -1) / dot2(cb), 0, 1)[..., None] - pb)
        e3 = dot2(ac[None] * np.clip(np.sum(ac * pc, -1) / dot2(ac), 0, 1)[..., None] - pc)
        face = np.sum(nor * pa, -1) ** 2 / np.dot(nor, nor)
        d = np.sqrt(np.where(s < 2, np.minimum(np.minimum(e1, e2), e3), face))
        return d - self.t / 2

def bat_wing(side, root, wrist, tips, foot, bone_r=.022, t=.012, scallop=True):
    """bat wing in drawn coords: arm bone root->wrist, finger struts wrist->tips, membrane between the fingers and
    down to `foot` on the body side; scalloped trailing edge; thumb claw. Returns {skin, cloth, bone}."""
    skin, cloth, bone = [], [], []
    skin += [sh(cone(root, wrist, bone_r * 1.6, bone_r), .01), sh(E(wrist, (bone_r * 1.4,) * 3), .008)]
    for tp in tips:
        mid = tuple(np.array(wrist) + (np.array(tp) - np.array(wrist)) * .5)
        skin += [sh(cone(wrist, mid, bone_r * .8, bone_r * .55), .006), sh(E(mid, (bone_r * .65,) * 3), .004),
                 sh(cone(mid, tp, bone_r * .55, bone_r * .25), .004)]
    pts = [wrist] + list(tips) + [foot]
    for i in range(1, len(pts) - 1):
        cloth.append(Tri(wrist, pts[i], pts[i + 1], t))
    cloth.append(Tri(root, wrist, foot, t))
    if scallop:
        for i in range(1, len(pts) - 1):
            a, b = np.array(pts[i]), np.array(pts[i + 1])
            mid = (a + b) / 2 + (np.array(wrist) - (a + b) / 2) * .08
            r = np.linalg.norm(b - a) * .28
            cloth.append(cut(E(tuple(mid), (r, r, r)), .01))
    thumb = tuple(np.array(wrist) + np.array([0, .06, -.02]))
    bone.append(sh(claw(wrist, thumb, bone_r * .7), .004))
    return {"skin": skin, "cloth": cloth, "bone": bone}
