"""ANGEL (from scratch): a tall, graceful warrior angel: serene androgynous face with glowing blue eyes, long golden
hair, a gold halo; a white robe (a tunic on the body and robe panels that move with each leg); keeps its gold
breastplate, belt, pauldrons, bracers, sandal straps and the glowing gold sword in the right hand (old pieces, in
place); new great white feathered wings spanning the same shape as before so the flapping still fits.
    python tools/blender/models/angel.py <out.json>"""
import sys, math
import numpy as np
from kit import *

T = "angel"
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
    X = lambda v: v * k
    skin, hair, eye, dark, gold = [], [], [], [], []
    hx, hy, hz = 0, 1.93, X(.02)
    skin += [sh(E((hx, hy + .02, hz + .01), (X(.084), .1, X(.095))), .03),
             sh(E((hx, hy - .04, hz - X(.03)), (X(.066), .072, X(.064))), .03),
             sh(C((hx, hy + .02, hz - X(.078)), (hx, hy - .03, hz - X(.098)), .011), .012),     # straight nose
             sh(E((hx, hy - .033, hz - X(.097)), (X(.013), .011, X(.013))), .008)]
    skin += neck_stub(k, .045)
    for sx in (-1, 1):
        skin += [sh(E((sx * X(.05), hy - .015, hz - X(.058)), (X(.024), .02, X(.024))), .015),   # high cheekbones
                 cut(E((sx * X(.032), hy + .006, hz - X(.082)), (X(.016), .011, X(.014))), .008)]
        eye.append(sh(E((sx * X(.032), hy + .006, hz - X(.079)), (X(.01), .0065, X(.006))), .003))
        dark.append(sh(C((sx * X(.017), hy + .03, hz - X(.086)), (sx * X(.05), hy + .032, hz - X(.077)), .0035), .003))   # fine brows
    skin.append(sh(E((0, hy - .064, hz - X(.088)), (X(.019), .007, X(.009))), .005))                # lips
    dark.append(sh(E((0, hy - .064, hz - X(.09)), (X(.017), .0032, X(.006))), .003))
    # long golden hair: cap, then locks falling to the shoulder blades and over the shoulders
    hair.append(sh(E((hx, hy + .04, hz + X(.02)), (X(.094), .1, X(.104))), .02))
    hair.append(cut(E((hx, hy - .02, hz - X(.07)), (X(.072), .1, X(.068))), .02))
    for i in range(13):
        a = -1.25 + i * (2.5 / 12)
        x0, z0 = math.sin(a) * X(.082), hz + math.cos(a) * X(.082)
        front = abs(a) > 1.0
        pts = [(x0, hy + .03, z0), (x0 * 1.15, hy - .1, z0 + (0 if front else .02)), (x0 * 1.3, hy - .22, z0 + (-.02 if front else .04)),
               (x0 * 1.3, hy - .36, z0 + (-.04 if front else .05))]
        hair += chainS(pts, .02, .011, .012)
    # halo: a ring of gold floating above and slightly behind the head
    R, cy, cz = .125, hy + .17, hz + X(.03)
    for i in range(24):
        a0, a1 = i / 24 * math.tau, (i + 1) / 24 * math.tau
        p0 = (math.sin(a0) * R, cy + math.cos(a0) * R * .18, cz + math.cos(a0) * R)
        p1 = (math.sin(a1) * R, cy + math.cos(a1) * R * .18, cz + math.cos(a1) * R)
        gold.append(sh(C(p0, p1, .011), .006))
    add(m, "head", "segM", "skin", skin); add(m, "head", "segM", "bone", hair); add(m, "head", "segM", "eye", eye)
    add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "metal", gold)
    add(m, "head", "segL", "skin", [sh(E((0, hy - .088, hz - X(.07)), (X(.026), .018, X(.024))), .015)])   # chin (jaw hinge)

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=.45, gaunt=0, upper=.042, fore=.034, thigh=.066, shin=.04, fingers=4, finger_len=1.05,
               claws=0, hand=1.0, foot="human", toes=5, toe_claws=0, ribs=False)
    # white robe: a gown over the body that flares out to the knees (folds down the front), long panels below
    robe = [Noisy(E((0, 1.36, X(.0)), (X(.215), .32, X(.15))), .05, amp=.003, freq=24, seed=31),
            sh(E((0, 1.6, X(.01)), (X(.235), .085, X(.12))), .05), sh(cone((0, 1.66, X(.01)), (0, 1.74, X(.02)), X(.075), X(.055)), .03),
            sh(cone((0, 1.12, 0), (0, .5, X(.01)), X(.19), X(.25)), .06)]
    for j in range(9):
        a = (j - 4) * .34
        robe.append(sh(C((math.sin(a) * X(.15), 1.0, -math.cos(a) * X(.15)), (math.sin(a) * X(.24), .52, -math.cos(a) * X(.24)), .014), .025))
    add(m, "torso", "segM", "cloth", robe)
    # gold armour, sculpted: breastplate with a chest ridge, belt + buckle, small layered pauldrons
    gold = [sh(E((0, 1.42, X(-.035)), (X(.2), .2, X(.125))), .04),
            sh(C((0, 1.56, X(-.162)), (0, 1.27, X(-.158)), .012), .015)]
    for sx in (-1, 1):
        gold.append(sh(E((sx * X(.08), 1.47, X(-.14)), (X(.075), .07, X(.03))), .03))           # pectoral plates
    for i in range(28):
        a0, a1 = i / 28 * math.tau, (i + 1) / 28 * math.tau
        gold.append(sh(C((math.sin(a0) * X(.17), 1.06, math.cos(a0) * X(.12)), (math.sin(a1) * X(.17), 1.06, math.cos(a1) * X(.12)), .02), .01))
    gold.append(sh(E((0, 1.06, X(-.128)), (X(.03), .03, X(.012))), .01))                           # buckle
    add(m, "torso", "segM", "metal", gold)
    # long robe panels on each leg (below the gown), gold sandal straps
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segM", "cloth", [sh(cone((x, .7, 0), (x, .38, 0), X(.085), X(.09)), .04)])
        add(m, part, "segL", "cloth", [Noisy(cone((x, .4, 0), (x, .13, X(.0)), X(.09), X(.1)), .03, amp=.004, freq=20, seed=32 + s)])
        add_groups(m, part, "segL", bp(part, lambda s_: s_["slot"] == "metal"))
    # pauldrons, sleeves, bracers; the glowing gold sword in the right hand (old piece)
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        add(m, part, "segM", "metal", [sh(E((x + s * .01, 1.67 - j * .045, X(-.005)), (X(.075 - j * .008), .035, X(.078 - j * .008))), .02) for j in range(3)])
        add(m, part, "segM", "cloth", [sh(E((x + s * .005, 1.6, 0), (X(.09), .08, X(.088))), .03), sh(cone((x, 1.6, 0), (x + s * .012, 1.4, 0), X(.08), X(.065)), .03)])
        add(m, part, "segL", "metal", [sh(cone((x, 1.21, -.01), (x, 1.06, -.02), X(.044), X(.038)), .015)])
    add_groups(m, "armR", "segL", bp("armR", lambda s_: s_["y"] <= -.3 and s_["slot"] in ("metal", "eye")))

def wings(m):
    for part, side in (("wingL", -1), ("wingR", 1)):
        f = lambda x, y, z: W(side * x, y, z)
        A = lambda p: np.array(p, float)
        root, elbow, wrist, hand = f(.45, .42, .22), f(.82, .7, .32), f(1.18, .92, .42), f(1.5, .95, .45)
        sk = [sh(cone(root, elbow, .055, .045), .02), sh(cone(elbow, wrist, .045, .036), .015),
              sh(cone(wrist, hand, .036, .022), .01), sh(E(wrist, (.045, .045, .045)), .01)]
        edge = [f(1.62, .92, .46), f(1.66, .74, .47), f(1.56, .56, .47), f(1.38, .44, .47), f(1.18, .36, .45),
                f(1.0, .22, .42), f(.86, .08, .38), f(.72, 0, .33), f(.58, -.04, .29), f(.48, .14, .25)]
        for a, b in zip(edge, edge[1:]):
            sk.append(Tri(wrist, a, b, .015))
        sk += [Tri(wrist, hand, edge[0], .015), Tri(root, wrist, edge[-1], .015), Tri(elbow, wrist, edge[-4], .015),
               Tri(root, elbow, edge[-1], .015), Tri(elbow, edge[-4], edge[-1], .015)]
        for i, (tx, ty) in enumerate([(2.11, .86), (2.05, .7), (1.94, .56), (1.8, .45), (1.64, .38)]):     # long primaries
            base = A(edge[0]) * (1 - i / 4) + A(edge[3]) * (i / 4) + A(f(-.12, 0, 0)) - A(f(0, 0, 0))
            sk += feather(tuple(base), f(tx, ty, .47), .1, .013)
        for a, b in zip(edge[3:-1], edge[4:]):                                                              # trailing edge
            mid = (A(a) + A(b)) / 2
            sk += feather(tuple(mid + np.array([0, .1, 0])), tuple(mid + np.array([side * .015, -.09, 0])), .15, .013)
        for i in range(9):                                                                                  # coverts
            u = i / 8
            base = A(hand) * (1 - u) + A(root) * u + np.array([0, -.03, -.01])
            sk += feather(tuple(base), tuple(base + np.array([side * .03, -.2, -.006])), .16, .013)
        add(m, part, "W", "wood", sk)

def build_model():
    m = new_model()
    body(m)
    head(m)
    wings(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1], vox_override={(w, "wood"): .0042 for w in ("wingL", "wingR")})
