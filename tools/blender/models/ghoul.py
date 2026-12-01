"""NEW GHOUL, modelled from scratch (not traced from the old shapes).
    python tools/blender/models/ghoul.py <out.json>  [--preview out_prefix]
Everything is designed in BODY coordinates (metres, the ghoul's own skeleton: hips 0.74, shoulders 1.30,
neck 1.38, ground 0, faces -z) and then cut into the game's parts and hinge segments:
  head segM / segL (jaw, hinge at y 1.47), torso, arms segM / segL (elbow, y 1.00), legs segM / segL (knee, y 0.38).
Materials: skin, bone (claws, teeth, toenails), dark (mouth, eye pits, hair), cloth (loincloth), eye.
"""
import sys, os, math, json
import numpy as np
from skimage.measure import marching_cubes
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import sculpt as S
from sculpt import E, C, Shape
from gore import Noisy, CYL, chain

S.TRIS_PER_M2 = 9000
S.MIN_TRIS, S.MAX_TRIS = 40, 2600
S.DETAIL.update({"skin": ("STUCCI", .012, .0009), "eye": None, "cloth": ("MARBLE", .025, .0015)})

TYPE = "ghoul"
# where the game DRAWS each part's centre: head + arms hang off the torso group, which puts them 0.33 m above
# their skeleton centres (torso joint 1.07 - hip joint 0.74); legs and torso are drawn at their skeleton centres
HANG = 1.07 - .74
RC = {"head": (0, 1.55 + HANG, 0), "torso": (0, 1.07, 0), "armL": (-.297, 1.02 + HANG, 0), "armR": (.297, 1.02 + HANG, 0),
      "legL": (-.108, .38, 0), "legR": (.108, .38, 0)}
# hinge lines (body y) and which side is the lower segment
ELBOW_Y, KNEE_Y, JAW_Y = 1.00, .38, 1.47   # in design coordinates (head and arms are lifted by HANG when cut)

def lift(mats, dy):
    """move every shape of a part up by dy (head + arms are designed at skeleton height, drawn HANG higher)"""
    for shapes in mats.values():
        for sh in shapes:
            remap(sh, lambda y: y + dy, lambda y: 1.0)
    return mats

def remap(sh, Y, dY):
    sp = sh.sp
    if sp["kind"] == "capsule":
        sp["a"] = [sp["a"][0], Y(sp["a"][1]), sp["a"][2]]
        sp["b"] = [sp["b"][0], Y(sp["b"][1]), sp["b"][2]]
    else:
        f = 1.0  # shapes keep their size; only their height moves
        sp["y"] = Y(sp["y"]); sp["sy"] = sp["sy"] * f
    extra = (sh.amp, sh.freq, sh.seed) if isinstance(sh, Noisy) else None
    Shape.__init__(sh, sp, sh.k, sh.op)
    if extra:
        sh.amp, sh.freq, sh.seed = extra
        sh.lo = sh.lo - sh.amp; sh.hi = sh.hi + sh.amp

# torso: keep the hips, stretch the waist into a long starved belly, lift the chest so the shoulders and neck meet
# the drawn arms and head (design chest 1.0-1.43 -> 1.28-1.71)
def TY(y):
    if y < .86: return y
    if y < 1.0: return .86 + (y - .86) * 3.14
    return y + HANG - .03
def dTY(y):
    return 3.14 if .86 <= y < 1.0 else 1.0

def cone(a, b, r0, r1):
    """tapered limb from a (radius r0) to b (radius r1) as a capped cone, rounded by the smooth blend"""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a; L = float(np.linalg.norm(d)); u = d / L
    # Euler XYZ that turns +y into u
    rx = math.atan2(-u[2], u[1]) if abs(u[0]) < .999 else 0.0
    q = math.hypot(u[1], u[2])
    rz = -math.atan2(u[0], q)
    m = (a + b) / 2
    return CYL(tuple(m), r0, L, (rx, 0, rz), r1 / r0)

def claw(base, tip, r):
    return cone(base, tip, r, r * .08)

# ------------------------------------------------------------------ head
def head(seg):
    sk, bone, dark, eye = [], [], [], []
    cut, cutd = [], []
    if seg == "segM":
        sk += [Shape(E((0, 1.632, .02), (.104, .108, .124)), .03),        # cranium
               Shape(E((0, 1.585, -.055), (.088, .078, .07)), .03),       # face block
               Shape(C((-.058, 1.618, -.104), (.058, 1.618, -.104), .017), .02),   # brow ridge
               Shape(E((0, 1.497, -.072), (.058, .034, .052)), .02),      # upper jaw / maxilla
               Shape(C((0, 1.37, .018), (0, 1.49, .022), .046), .03)]     # neck stub
        for sx in (-1, 1):
            sk += [Shape(E((sx * .066, 1.556, -.083), (.028, .017, .028)), .015),   # cheekbones
                   Shape(E((sx * .101, 1.575, .012), (.011, .03, .02)), .01),       # ears
                   Shape(C((sx * .03, 1.605, .1), (sx * .055, 1.515, .045), .02), .03)]  # back of skull to neck
            cut += [Shape(E((sx * .038, 1.585, -.112), (.027, .025, .026)), .012, "cut"),  # eye sockets
                    Shape(E((sx * .07, 1.512, -.088), (.026, .032, .03)), .02, "cut"),    # hollow cheeks
                    Shape(E((sx * .095, 1.62, -.02), (.02, .03, .04)), .02, "cut")]       # sunken temples
            dark.append(Shape(E((sx * .038, 1.585, -.097), (.02, .019, .016)), .008))       # dark of the eye pit
            eye.append(Shape(E((sx * .038, 1.583, -.106), (.0115, .011, .009)), .004))      # glowing eye
        sk.append(Shape(C((0, 1.592, -.112), (0, 1.555, -.128), .011), .01))                # nose bridge
        cut.append(Shape(E((0, 1.532, -.128), (.017, .02, .02)), .006, "cut"))             # rotted-away nose: nasal cavity
        dark.append(Shape(E((0, 1.534, -.118), (.012, .014, .01)), .004))
        cut.append(Shape(E((0, 1.474, -.112), (.042, .013, .03)), .008, "cut"))            # mouth slit
        dark.append(Shape(E((0, 1.48, -.074), (.044, .024, .044)), .01))                   # mouth inside
        for i in range(8):                                                                   # upper teeth
            x = (i / 7 - .5) * .07
            z = -.108 + abs(x) * .55
            bone.append(Shape(cone((x, 1.486, z), (x * 1.02, 1.462 - .004 * (i % 2), z - .002), .0055, .0035), .003))
        for k in range(7):                                                                   # stringy hair
            a = -1.2 + k * .4
            x0, z0 = math.sin(a) * .07, .06 + math.cos(a) * .05
            pts = [(x0, 1.72, z0), (x0 * 1.25, 1.66, z0 + .05), (x0 * 1.35, 1.57, z0 + .07), (x0 * 1.35, 1.48, z0 + .055)]
            dark += [Shape(sp, .004) for sp in chain(pts, .007, .004)]
    else:  # jaw
        for sx in (-1, 1):
            sk += [Shape(sp, .02) for sp in chain([(sx * .055, 1.485, -.02), (sx * .048, 1.44, -.055), (sx * .02, 1.422, -.088)], .016, .014)]
        sk += [Shape(E((0, 1.424, -.088), (.03, .021, .022)), .015),       # chin
               Shape(E((0, 1.447, -.07), (.048, .026, .043)), .02)]       # lower face
        dark.append(Shape(E((0, 1.458, -.064), (.036, .011, .036)), .008))  # tongue / lower mouth
        for i in range(7):                                                   # lower teeth
            x = (i / 6 - .5) * .06
            z = -.1 + abs(x) * .55
            bone.append(Shape(cone((x, 1.448, z), (x, 1.466 + .003 * (i % 2), z + .002), .005, .0032), .003))
    return {"skin": sk + cut, "bone": bone, "dark": dark, "eye": eye}

# ------------------------------------------------------------------ torso
def torso():
    sk, cloth, bone = [], [], []
    sk += [Noisy(E((0, 1.17, 0), (.158, .188, .108)), .04, amp=.002, freq=30, seed=1),   # ribcage
           Shape(E((0, 1.29, .012), (.185, .068, .088)), .04),                              # shoulder girdle
           Shape(E((0, .985, 0), (.105, .12, .078)), .05),                                  # waist
           Shape(E((0, .8, .005), (.148, .09, .1)), .05),                                   # pelvis
           Shape(C((0, 1.3, .0), (0, 1.43, .012), .05), .03),                               # neck base
           Shape(C((0, 1.31, -.1), (0, 1.07, -.104), .011), .012)]                          # sternum ridge
    for sx in (-1, 1):
        sk += [Shape(C((sx * .04, 1.392, .02), (sx * .2, 1.312, .01), .044), .03),        # trapezius slope
               Shape(E((sx * .228, 1.3, 0), (.058, .058, .058)), .03),                     # shoulder socket
               Shape(C((sx * .02, 1.335, -.072), (sx * .19, 1.333, -.04), .013), .012),   # collarbone
               Shape(E((sx * .09, 1.24, .093), (.066, .078, .024), (0, sx * .25, sx * .15)), .03),  # shoulder blade
               Shape(E((sx * .12, .865, -.03), (.033, .024, .05)), .02),                  # hip bone crest
               Shape(E((sx * .108, .72, 0), (.074, .074, .074)), .04)]                     # hip socket
        for i in range(6):                                                                  # ribs showing through
            y = 1.255 - i * .044
            pts = []
            for t in np.linspace(.3, 1.75, 7):
                pts.append((sx * .152 * math.sin(t) * (1 - .035 * i), y - .03 * (t - .3), -.103 * math.cos(t) * (1 - .03 * i)))
            sk += [Shape(sp, .012) for sp in chain(pts, .0085, .007)]
    sk.append(Shape(E((0, .995, -.105), (.088, .075, .04)), .025, "cut"))                  # starved, sunken belly
    for i in range(8):                                                                      # spine knobs (upper back)
        y = 1.37 - i * .046
        zb = .1
        sk.append(Shape(E((0, y, zb), (.014, .013, .016)), .008))
    sk.append(Shape(C((0, 1.34, .118), (0, 1.02, .1), .012), .015, "cut"))                 # groove beside the spine
    # torn loincloth: a wrapped band + ragged hanging flaps
    cloth.append(Noisy(E((0, .79, .004), (.162, .055, .113)), .02, amp=.004, freq=25, seed=5))
    for k, (x, z, ry) in enumerate(((-.07, -.105, .1), (.06, -.11, -.15), (-.05, .1, -.2), (.08, .1, .15), (-.15, 0, 1.5))):
        cloth.append(Noisy({"kind": "box", "x": x, "y": .67, "z": z, "sx": .12, "sy": .2, "sz": .012, "rx": .08 * (1 if z < 0 else -1), "ry": ry, "rz": 0}, .01, amp=.012, freq=22, seed=10 + k))
    out = {"skin": sk, "cloth": cloth, "bone": bone}
    for shapes in out.values():
        for sh in shapes:
            remap(sh, TY, dTY)
    # the long starved abdomen between the ribs (now ~1.3) and the pelvis (0.8), modelled at its real height
    sk += [Shape(E((0, 1.06, .005), (.098, .2, .072)), .05),                       # abdomen
           Shape(E((0, .9, .005), (.125, .08, .088)), .05),                        # lower belly into the pelvis
           Shape(C((0, .86, .07), (0, 1.3, .085), .03), .04)]                      # lower back
    for sx in (-1, 1):
        sk += [Shape(E((sx * .085, 1.07, -.01), (.03, .16, .05)), .04),           # obliques, stretched thin
               Shape(E((sx * .1, 1.29, -.02), (.05, .05, .07)), .04)]             # bottom of the ribcage flaring out
    sk.append(Shape(E((0, 1.08, -.098), (.07, .14, .032)), .03, "cut"))           # hollow belly
    for i in range(6):                                                              # spine knobs down the lower back
        sk.append(Shape(E((0, 1.25 - i * .07, .095 - .004 * i), (.013, .012, .015)), .008))
    return out

# ------------------------------------------------------------------ arms
def arm(s, seg):
    sk, bone = [], []
    x = .297 * s
    if seg == "segM":
        sk += [Shape(E((s * .262, 1.255, 0), (.054, .074, .058)), .03),                # deltoid
               Shape(E((s * .25, 1.29, 0), (.054, .054, .054)), .03),                  # shoulder ball
               Shape(cone((s * .27, 1.24, 0), (x, .985, -.008), .041, .03), .03),      # upper arm
               Shape(E((s * .284, 1.13, -.022), (.028, .058, .026)), .02),             # biceps (wasted)
               Shape(E((s * .289, 1.15, .02), (.03, .068, .028)), .02),                # triceps
               Shape(E((x, 1.0, .002), (.03, .032, .03)), .025),                      # elbow
               Shape(E((x, .99, .03), (.02, .022, .018)), .01)]                       # point of the elbow
    else:
        sk += [Shape(E((x, 1.0, -.004), (.028, .03, .028)), .02),                   # elbow (inside, covers the bend)
               Shape(cone((x, 1.02, -.006), (x, .745, -.038), .031, .02), .025),       # forearm
               Shape(E((s * .3, .915, -.02), (.031, .058, .028)), .02),                # forearm muscle
               Shape(E((x, .727, -.04), (.021, .02, .022)), .01),                      # wrist
               Shape(E((s * .312, .732, -.03), (.009, .011, .009)), .005),             # ulna knob
               Shape(E((x, .67, -.052), (.016, .048, .036)), .015)]                    # palm (faces the body)
        for i in range(4):                                                              # long bony fingers
            z = -.082 + i * .021
            pts = [(x, .628, z), (x + s * .003, .582, z - .008), (x + s * .004, .543, z - .02), (x + s * .004, .51, z - .036)]
            sk += [Shape(sp, .006) for sp in chain(pts, .0085 - i * .0005, .0058)]
            sk += [Shape(E(p, (.0095, .0095, .0095)), .004) for p in pts[1:3]]       # knuckles
            bone.append(Shape(claw(pts[-1], (x + s * .004, .468, z - .062), .0062), .003))
        tp = [(s * .292, .675, -.084), (s * .288, .628, -.104), (s * .286, .596, -.11)]  # thumb
        sk += [Shape(sp, .006) for sp in chain(tp, .01, .007)]
        bone.append(Shape(claw(tp[-1], (s * .286, .566, -.126), .0065), .003))
    return {"skin": sk, "bone": bone}

# ------------------------------------------------------------------ legs
def leg(s, seg):
    sk, bone = [], []
    x = .108 * s
    if seg == "segM":
        sk += [Shape(E((x, .71, 0), (.068, .068, .068)), .03),                       # hip ball
               Shape(cone((x, .7, 0), (x, .365, -.044), .062, .038), .03),           # thigh
               Shape(E((x, .565, -.03), (.046, .095, .042)), .025),                  # quads
               Shape(E((x, .6, .028), (.042, .088, .038)), .025),                    # hamstrings
               Shape(E((x - s * .034, .62, 0), (.032, .075, .038)), .02),            # inner thigh
               Shape(E((x, .385, -.045), (.036, .038, .036)), .028),                 # knee
               Shape(E((x, .39, -.085), (.024, .029, .017)), .01)]                   # kneecap
    else:
        sk += [Shape(E((x, .38, -.045), (.033, .034, .033)), .02),                  # knee (inside, covers the bend)
               Shape(cone((x, .4, -.046), (x, .06, .022), .036, .022), .025),        # shin, down into the ankle
               Shape(E((x, .075, .02), (.024, .03, .026)), .02),                     # ankle
               Shape(E((x, .29, -.006), (.033, .068, .04)), .02),                    # calf
               Shape(C((x, .35, -.077), (x, .13, -.012), .008), .008),               # shin bone ridge
               Shape(E((x + .024, .09, .025), (.014, .015, .014)), .006),            # ankle bones
               Shape(E((x - .024, .092, .025), (.014, .015, .014)), .006),
               Shape(E((x, .034, .036), (.029, .032, .032)), .025),                  # heel
               Shape(E((x, .028, -.028), (.033, .022, .066)), .025)]                 # foot
        for i in range(4):                                                            # toes + toenail claws
            tx = x + (i - 1.5) * .017 * s
            pts = [(tx, .024, -.085), (tx, .016, -.112), (tx, .011, -.132)]
            sk += [Shape(sp, .005) for sp in chain(pts, .0095, .007)]
            bone.append(Shape(claw(pts[-1], (tx, .006, -.158), .0065), .003))
    return {"skin": sk, "bone": bone}

# ------------------------------------------------------------------ build
VOX = {"head": .0034, "torso": .0048, "arm_segM": .0045, "arm_segL": .0028, "leg_segM": .0048, "leg_segL": .0034}

def surface(shapes, vox):
    shapes = [s for s in shapes if s.op == "add"] + [s for s in shapes if s.op == "cut"]
    S.VOX = vox
    field, lo, axes = S.evaluate(shapes, 1.0)
    if field.min() >= 0:
        return None
    pad = np.pad(field, 1, constant_values=1.0)
    v, f, _, _ = marching_cubes(pad, level=0.0, spacing=(vox,) * 3, gradient_direction="ascent")
    return v - vox + lo, f

def pieces():
    out = []
    for seg in ("segM", "segL"):
        out.append(("head", seg, lift(head(seg), HANG), VOX["head"]))
    out.append(("torso", "segM", torso(), VOX["torso"]))
    for part, s in (("armL", -1), ("armR", 1)):
        for seg in ("segM", "segL"):
            out.append((part, seg, lift(arm(s, seg), HANG), VOX["arm_" + seg]))
    for part, s in (("legL", -1), ("legR", 1)):
        for seg in ("segM", "segL"):
            out.append((part, seg, leg(s, seg), VOX["leg_" + seg]))
    return out

def main():
    dst = sys.argv[1]
    res, body = {}, {}
    for part, seg, mats, vox in pieces():
        for slot, shapes in mats.items():
            if not any(s.op == "add" for s in shapes):
                continue
            surf = surface(shapes, vox)
            if surf is None:
                continue
            v, f = surf
            mesh = S.blender_finish(v, f, slot, len(res))
            key = f"{TYPE}|{part}|{seg}|{slot}"
            body[key] = mesh
            rc = RC[part]  # the game wants each part relative to its own centre
            vv = mesh["v"]
            res[key] = {"v": [round(vv[i] - rc[i % 3], 5) for i in range(len(vv))], "f": mesh["f"]}
            print(f"{key}: {len(mesh['f']) // 3} tris", flush=True)
    json.dump(res, open(dst, "w"))
    json.dump(body, open(dst.replace(".json", "_body.json"), "w"))

if __name__ == "__main__":
    main()
