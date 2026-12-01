"""SATAN (from scratch): a towering, heavily muscled red devil: great curling ram horns, long pointed ears, a sharp
brow over glowing slit eyes, a hooked nose, a wide fanged grin and a pointed goatee (on the jaw hinge); shaggy
satyr fur from the hips down to black split hooves; long claws and spiked iron bracers; and, built into the torso
part (they do not flap), big bat wings, a row of spikes down the spine and a long tail ending in a spade.
    python tools/blender/models/satan.py <out.json>"""
import sys, math
import numpy as np
from kit import *

T = "satan"
k = SK[T]["bulk"] / .9
TRC = SK[T]["parts"]["torso"]["rc"]
BULK = SK[T]["bulk"]

def W(x, y, z):
    """old torso-local coordinates -> drawn coordinates"""
    return (TRC[0] + x * BULK, TRC[1] + y, TRC[2] + z * BULK)

def locks(a, b, r, n_around, n_along, length, thick, seed=0):
    out = []
    for j in range(n_along):
        t = (j + .5) / n_along
        cx, cy, cz = (a[i] + (b[i] - a[i]) * t for i in range(3))
        for i in range(n_around):
            ang = (i + (j % 2) * .5) / n_around * math.tau + seed
            sx, sz = math.sin(ang), math.cos(ang)
            p0 = (cx + sx * r * .92, cy + length * .2, cz + sz * r * .92)
            p1 = (cx + sx * (r + length * .12), cy - length, cz + sz * (r + length * .12))
            out.append(sh(cone(p0, p1, thick, thick * .25), thick * 1.1))
    return out

def ram_horn(sx, base):
    """a thick ridged ram horn: from the temple it rises, sweeps back and out, curls down behind the ear and comes
    round forward beside the cheek (a spiral in a plane tilted out to the side)"""
    X = lambda v: v * k
    b = np.array(base, float)
    up = np.array([0, 1.0, 0])
    v = np.array([sx * .75, 0, .66]); v /= np.linalg.norm(v)              # back-and-out
    side = np.array([sx * 1.0, 0, -.25]); side /= np.linalg.norm(side)
    R0 = X(.075)
    c = b + v * R0
    pts = []
    for i in range(16):
        t = i / 15
        a = t * 1.75 * math.pi
        R = R0 * (1 - .4 * t)
        pts.append(c + R * (-math.cos(a) * v + math.sin(a) * up) + side * X(.05) * t)
    out = []
    for i in range(len(pts) - 1):
        t = i / (len(pts) - 1)
        r = .036 * (1 - .72 * t) + .006
        out.append(sh(C(tuple(pts[i]), tuple(pts[i + 1]), r), .012))
        out.append(sh(E(tuple(pts[i]), (r * 1.12, r * 1.12, r * 1.12)), .004))
    return out

def head(m):
    X = lambda v: v * k
    hy = 1.9
    sk = [sh(E((0, hy + .02, X(.02)), (X(.078), .095, X(.092))), .035),
          sh(E((0, hy - .04, X(-.035)), (X(.066), .072, X(.064))), .035),
          sh(E((0, hy - .015, X(-.098)), (X(.016), .03, X(.02))), .015),                                # hooked nose
          sh(E((0, hy - .045, X(-.1)), (X(.012), .01, X(.012))), .01)]
    for sx in (-1, 1):
        sk += [sh(C((sx * X(.01), hy + .028, X(-.082)), (sx * X(.062), hy + .05, X(-.058)), .011), .02),     # sharp angry brow
               sh(E((sx * X(.055), hy - .015, X(-.06)), (X(.026), .02, X(.028))), .015),               # cheekbones
               sh(claw((sx * X(.07), hy + .005, X(.0)), (sx * X(.16), hy + .07, X(.06)), .022), .01)]   # long pointed ears
        sk.append(cut(E((sx * X(.052), hy - .045, X(-.06)), (X(.018), .022, X(.02))), .01))           # hollow cheeks
    c, d, e = eye_pair(X(.034), hy + .008, X(-.085), .011, True, k)
    sk += c
    sk.append(cut(E((0, hy - .07, X(-.098)), (X(.052), .014, X(.035))), .008))                       # wide grin, carved in
    dark = d + [sh(E((0, hy - .07, X(-.055)), (X(.048), .012, X(.035))), .006)]
    bone = teeth_row(10, hy - .062, hy - .078, X(-.093), X(.065), .0045, curve=.8)
    for sx in (-1, 1):
        bone.append(sh(claw((sx * X(.03), hy - .06, X(-.093)), (sx * X(.032), hy - .1, X(-.096)), .008), .003))   # fangs
        bone += ram_horn(sx, (sx * X(.05), hy + .075, X(-.01)))
    sk += neck_stub(k, .06)
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark)
    add(m, "head", "segM", "eye", e); add(m, "head", "segM", "bone", bone)
    jaw = [sh(E((0, hy - .095, X(-.06)), (X(.05), .028, X(.05))), .02)]
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.062), hy - .07, X(-.01)), (sx * X(.05), hy - .1, X(-.05)), (sx * X(.02), hy - .11, X(-.088))], .013, .011, .015)
    add(m, "head", "segL", "skin", jaw)
    add(m, "head", "segL", "bone", teeth_row(9, hy - .088, hy - .072, X(-.09), X(.058), .004, curve=.8))
    add(m, "head", "segL", "cloth", [sh(cone((0, hy - .1, X(-.085)), (0, hy - .2, X(-.1)), X(.026), X(.004)), .012)])   # goatee

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=1.0, gaunt=.1, upper=.066, fore=.056, thigh=.09, shin=.05, fingers=4, finger_len=1.25,
               claws=.075, hand=1.3, foot="hoof", toes=2, toe_claws=.02, ribs=True)
    # satyr fur: a shaggy loin round the hips, fur down the thighs and shins to the hooves
    fur = [Noisy(cone((0, 1.02, 0), (0, .84, X(.0)), X(.17), X(.19)), .04, amp=.01, freq=26, seed=121)]
    fur += locks((0, 1.0, 0), (0, .86, 0), X(.17), 22, 2, .09, .03, seed=.3)
    add(m, "torso", "segM", "cloth", fur)
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segM", "cloth", [Noisy(cone((x, .76, 0), (x, .4, 0), X(.098), X(.075)), .03, amp=.008, freq=26, seed=122 + s)] +
            locks((x, .74, 0), (x, .44, 0), X(.09), 12, 4, .08, .026, seed=s))
        add(m, part, "segL", "cloth", [Noisy(cone((x, .4, 0), (x, .1, X(.0)), X(.075), X(.058)), .03, amp=.008, freq=26, seed=124 + s)] +
            locks((x, .38, 0), (x, .14, 0), X(.072), 11, 3, .07, .024, seed=s + .5))
    # spiked iron bracers
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        br = [sh(cone((x, 1.25, -.01), (x, 1.08, -.02), X(.05), X(.045)), .015)]
        for i in range(5):
            a = i / 5 * math.tau
            p = (x + math.sin(a) * X(.05), 1.165, -.015 + math.cos(a) * X(.05))
            br.append(sh(claw(p, (p[0] + math.sin(a) * .05, p[1], p[2] + math.cos(a) * .05), .012), .003))
        add(m, part, "segL", "metal", br)
    # spine spikes, spaded tail
    horn = [sh(cone((0, 1.66 - j * .085, X(.12 - .004 * j)), (0, 1.69 - j * .085, X(.19 - .006 * j)), .022 - j * .0015, .004), .008) for j in range(8)]
    tail_pts = [(0, .92, X(.1)), (0, .78, X(.22)), (X(.03), .62, X(.36)), (X(.08), .5, X(.5)), (X(.14), .48, X(.64)), (X(.19), .52, X(.76))]
    skin = chainS(tail_pts, .045, .016, .02)
    tip = np.array(tail_pts[-1])
    skin += [Tri(tuple(tip), tuple(tip + [X(.09), .05, X(.07)]), tuple(tip + [X(-.03), .1, X(.12)]), .014),
             Tri(tuple(tip), tuple(tip + [X(-.03), .1, X(.12)]), tuple(tip + [X(.1), -.06, X(.1)]), .014),
             Tri(tuple(tip + [X(-.03), .1, X(.12)]), tuple(tip + [X(.1), -.06, X(.1)]), tuple(tip + [X(.04), .02, X(.2)]), .014)]
    add(m, "torso", "segM", "bone", horn)
    add(m, "torso", "segM", "skin", skin)
    # bat wings, fixed on the back
    for side in (-1, 1):
        f = lambda x, y, z: W(side * x, y, z)
        w = bat_wing(side, f(.28, .45, .22), f(.75, .72, .4), [f(1.0, .82, .46), f(.98, .4, .5), f(.86, .02, .48), f(.68, -.18, .42)],
                     f(.22, -.15, .28), bone_r=.032, t=.016)
        add(m, "torso", "segM", "skin", w["skin"]); add(m, "torso", "segM", "dark", w["cloth"]); add(m, "torso", "segM", "bone", w["bone"])

def build_model():
    m = new_model()
    body(m)
    head(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
