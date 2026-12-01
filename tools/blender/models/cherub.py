"""CHERUB (from scratch): a chubby flying child: big round head with golden curls, big blue eyes, button nose, chubby
cheeks + double chin, a small smile; round pot belly, baby-fat rolls at the wrists and ankles, dimpled little hands
and feet; a white sash across the chest and a loincloth; small feathered wings spanning the old wing shape. Keeps
its gold bow (left hand, whole bow moves with the hand) and the quiver of arrows on its back (old pieces).
    python tools/blender/models/cherub.py <out.json>"""
import sys, math
import numpy as np
from kit import *

T = "cherub"
k = SK[T]["bulk"] / .9
OLD = BP[T]
TRC = SK[T]["parts"]["torso"]["rc"]
BULK = SK[T]["bulk"]

def W(x, y, z):
    return (TRC[0] + x * BULK, TRC[1] + y, TRC[2] + z * BULK)

def bp(part, filt, lift=0.0):
    specs = [dict(s, y=s["y"] + (lift if s["y"] > -.05 else 0)) for s in OLD[part] if filt(s)]
    return from_blueprint(specs, T, part)

def feather(base, tip, w, t=.012):
    b, tp = np.array(base, float), np.array(tip, float)
    d = tp - b; d /= np.linalg.norm(d)
    n = np.cross(d, [0, 0, 1.0]); n /= np.linalg.norm(n)
    m = b + (tp - b) * .78
    b0, b1, m0, m1 = b - n * w * .35, b + n * w * .35, m - n * w * .5, m + n * w * .5
    return [Tri(b0, b1, m1, t), Tri(b0, m1, m0, t), Tri(m0, m1, tp, t)]

def head(m):
    hy, hz = 1.97, .0
    skin = [sh(E((0, hy + 0.0244, hz), (0.1525, 0.1525, 0.1525)), 0.0488),                    # big round baby head
            sh(E((0, hy - 0.0854, hz - 0.0244), (0.1098, 0.0732, 0.0976)), 0.061),                 # double chin / neck fat
            sh(E((0, hy - 0.0305, hz - 0.144), (0.0195, 0.0159, 0.0159)), 0.0122)]            # button nose
    skin += neck_stub(1.3, 0.0732)
    for sx in (-1, 1):
        skin.append(sh(E((sx * 0.0756, hy - 0.0488, hz - 0.0976), (0.0549, 0.0488, 0.0488)), 0.0366))         # chubby cheeks
        skin.append(cut(E((sx * 0.0512, hy + 0.0122, hz - 0.144), (0.0293, 0.0244, 0.0195)), 0.0122))      # soft sockets
    eye = [sh(E((sx * 0.0512, hy + 0.0122, hz - 0.1318), (0.0232, 0.0232, 0.0146)), 0.0049) for sx in (-1, 1)]   # big eyes
    dark = [sh(E((sx * 0.0512, hy + 0.0122, hz - 0.1452), (0.0098, 0.011, 0.0037)), 0.0024) for sx in (-1, 1)]  # pupils
    dark += [sh(C((sx * 0.0366, hy + 0.0549, hz - 0.144), (sx * 0.0756, hy + 0.0512, hz - 0.1318), 0.0037), 0.0024) for sx in (-1, 1)]   # little brows
    dark.append(sh(C((-0.0244, hy - 0.0805, hz - 0.1366), (0, hy - 0.0878, hz - 0.1415), 0.0043), 0.0024))                            # smile
    dark.append(sh(C((0, hy - 0.0878, hz - 0.1415), (0.0244, hy - 0.0805, hz - 0.1366), 0.0043), 0.0024))
    # golden curls: a cap of little round curls all over the head, a few spilling onto the forehead
    hair = [sh(E((0, hy + 0.061, hz + 0.0146), (0.1464, 0.122, 0.144)), 0.0244)]
    for i in range(30):
        a = i * 2.39996
        y = hy + .14 - (i / 30) * .17
        r = math.sqrt(max(0, 0.1562 ** 2 - (y - hy - 0.0244) ** 2)) + 0.0098
        x, z = math.sin(a) * r, hz + math.cos(a) * r
        if z < hz - 0.0732 and y < hy + 0.0854:
            continue                                                                  # keep the face clear
        hair.append(sh(E((x, y, z), (0.039, 0.0366, 0.039)), 0.0122))
    add(m, "head", "segM", "skin", skin); add(m, "head", "segM", "eye", eye)
    add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "bone", hair)
    add(m, "head", "segL", "skin", [sh(E((0, hy - 0.1122, hz - 0.0854), (0.0488, 0.0268, 0.039)), 0.0244)])   # little chin (jaw hinge)

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=0, gaunt=0, belly=1.0, upper=.05, fore=.045, thigh=.08, shin=.055, fingers=4,
               finger_len=.7, claws=0, hand=1.0, foot="human", toes=5, toe_claws=0, ribs=False)
    torso = [sh(E((0, 1.15, X(-.03)), (X(.16), .16, X(.14))), .08),                # round pot belly
             sh(E((0, 1.42, 0), (X(.16), .2, X(.12))), .06)]                         # soft chest
    add(m, "torso", "segM", "skin", torso)
    # white sash over the left shoulder to the right hip, and a loincloth
    pts = [(-X(.12), 1.67, X(.02)), (-X(.07), 1.48, X(-.14)), (X(.04), 1.3, X(-.165)), (X(.13), 1.1, X(-.15)), (X(.17), .95, X(-.06))]
    sash = [Shape(sp, .015) for sp in chain(pts, .026, .026)]
    sash += [sh(E((0, .9, X(-.02)), (X(.15), .07, X(.12))), .03),
             Noisy(BOX((0, .78, X(-.12)), (X(.09), .14, .02), (-.1, 0, 0)), .02, amp=.004, freq=20, seed=41)]
    add(m, "torso", "segM", "cloth", sash)
    q = [dict(s_, z=s_["z"] - .06) for s_ in OLD["torso"] if s_["slot"] == "wood" or (s_["slot"] == "cloth" and s_["kind"] == "cyl")]
    add_groups(m, "torso", "segM", from_blueprint([dict(s_, y=s_["y"] + .28) for s_ in q], T, "torso"))      # quiver + arrows, snug on the back
    # baby-fat rolls at the wrists and ankles
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        add(m, part, "segL", "skin", [sh(E((x, 1.06, -.01), (X(.05), .02, X(.05))), .015)])
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segL", "skin", [sh(E((x, .12, 0), (X(.06), .025, X(.06))), .015)])
    add_groups(m, "armL", "segL", bp("armL", lambda s: s["slot"] in ("metal", "cloth")))                     # the gold bow

def wings(m):
    for part, side in (("wingL", -1), ("wingR", 1)):
        f = lambda x, y, z: W(side * x, y, z)
        A = lambda p: np.array(p, float)
        root, wrist, hand = f(.45, .42, .22), f(.86, .66, .32), f(1.0, .68, .33)
        sk = [sh(cone(root, wrist, .045, .032), .015), sh(cone(wrist, hand, .032, .02), .01), sh(E(wrist, (.04, .04, .04)), .01)]
        edge = [f(1.08, .65, .34), f(1.08, .54, .34), f(.98, .44, .33), f(.84, .38, .31), f(.7, .36, .28), f(.56, .36, .25), f(.48, .4, .23)]
        for a, b in zip(edge, edge[1:]):
            sk.append(Tri(wrist, a, b, .014))
        sk += [Tri(wrist, hand, edge[0], .014), Tri(root, wrist, edge[-1], .014)]
        for i, (tx, ty) in enumerate([(1.26, .63), (1.2, .54), (1.1, .47), (1.0, .43)]):
            base = A(edge[0]) * (1 - i / 3) + A(edge[2]) * (i / 3) + A(f(-.08, 0, 0)) - A(f(0, 0, 0))
            sk += feather(tuple(base), f(tx, ty, .35), .08, .012)
        for a, b in zip(edge[2:-1], edge[3:]):
            mid = (A(a) + A(b)) / 2
            sk += feather(tuple(mid + np.array([0, .06, 0])), tuple(mid + np.array([side * .01, -.06, 0])), .1, .012)
        add(m, part, "W", "wood", sk)

def build_model():
    m = new_model()
    body(m)
    head(m)
    wings(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1], vox_override={(w, "wood"): .0042 for w in ("wingL", "wingR")})
