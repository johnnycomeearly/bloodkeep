"""OWL BEAST (from scratch): a hulking owl-man: big round head with two facial discs, huge glowing eyes, a hooked
beak (lower beak on the jaw hinge), feather ear tufts; barrel chest with a pale barred breast; feathered arms with
three taloned fingers; feathered "trousers" ending in a ragged hem at the knee, bare scaly shins and bird talons;
a fan of tail feathers; new feathered wings (arm bone, long primaries, secondaries, coverts) spanning the same
shape as the old wings so the flapping still fits.
    python tools/blender/models/owl.py <out.json>"""
import sys, math
import numpy as np
from kit import *

T = "owl"
k = SK[T]["bulk"] / .9
TRC = SK[T]["parts"]["torso"]["rc"]
BULK = SK[T]["bulk"]

def W(x, y, z):
    """old wing-model coordinates -> drawn coordinates"""
    return (TRC[0] + x * BULK, TRC[1] + y, TRC[2] + z * BULK)

def feather(base, tip, w, t=.012):
    """one flat feather lying roughly in the x-y plane: a tapering blade with a rounded tip"""
    b, tp = np.array(base, float), np.array(tip, float)
    d = tp - b; d /= np.linalg.norm(d)
    n = np.cross(d, [0, 0, 1.0]); n /= np.linalg.norm(n)
    m = b + (tp - b) * .78
    b0, b1, m0, m1 = b - n * w * .35, b + n * w * .35, m - n * w * .5, m + n * w * .5
    return [Tri(b0, b1, m1, t), Tri(b0, m1, m0, t), Tri(m0, m1, tp, t)]

def head(m):
    X = lambda v: v * k
    sk, cl, dark, eye = [], [], [], []
    hy = 1.93
    sk += [Noisy(E((0, hy, X(.0)), (X(.125), .112, X(.118))), .04, amp=.003, freq=26, seed=11),   # big round head
           sh(E((0, hy - .07, X(.02)), (X(.11), .07, X(.1))), .05)]                            # full feathered throat
    sk += neck_stub(k, .085)
    for sx in (-1, 1):
        cl.append(sh(E((sx * X(.052), hy + .005, X(-.088)), (X(.062), .068, X(.035))), .02))       # facial disc
        cl.append(cut(E((sx * X(.05), hy + .005, X(-.13)), (X(.05), .055, X(.035))), .02))         # dished in
        eye.append(sh(E((sx * X(.048), hy + .01, X(-.098)), (X(.03), .03, X(.02))), .006))          # huge eyes
        dark.append(sh(E((sx * X(.048), hy + .01, X(-.116)), (X(.013), .015, X(.006))), .003))      # pupils
        sk.append(sh(C((sx * X(.012), hy + .045, X(-.112)), (sx * X(.09), hy + .07, X(-.07)), .012), .015))   # stern brow (V)
        # ear tufts: two feather horns each side
        sk.append(sh(claw((sx * X(.07), hy + .085, X(-.02)), (sx * X(.12), hy + .2, X(.02)), .03), .015))
        sk.append(sh(claw((sx * X(.055), hy + .09, X(.02)), (sx * X(.09), hy + .17, X(.06)), .022), .012))
        # ruff of feathers framing the discs
        for j in range(5):
            a = -.9 + j * .45
            p0 = (sx * X(.1 + .01 * math.cos(a)), hy + .07 * math.sin(a), X(-.06))
            p1 = (sx * X(.125 + .02 * math.cos(a)), hy + .09 * math.sin(a) - .015, X(-.03))
            sk.append(sh(claw(p0, p1, .02), .012))
    cl.append(sh(C((0, hy + .03, X(-.115)), (0, hy - .03, X(-.12)), .014), .012))           # pale ridge between the discs
    # hooked upper beak
    dark += chainS([(0, hy - .005, X(-.115)), (0, hy - .02, X(-.135)), (0, hy - .04, X(-.138)), (0, hy - .055, X(-.128))], .02, .014, .004)
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "cloth", cl)
    add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "eye", eye)
    # lower beak (jaw hinge)
    add(m, "head", "segL", "dark", chainS([(0, hy - .085, X(-.1)), (0, hy - .088, X(-.118)), (0, hy - .086, X(-.13))], .014, .01, .006))
    add(m, "head", "segL", "skin", [sh(E((0, hy - .095, X(-.07)), (X(.05), .02, X(.04))), .02)])

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=0, gaunt=0, belly=.6, upper=.056, fore=.046, thigh=.09, shin=.032, fingers=3,
               finger_len=1.15, claws=.06, hand=1.1, foot="talon", toes=4, toe_claws=.045, ribs=False)
    # fluffy barrel body over the frame
    add(m, "torso", "segM", "skin", [Noisy(E((0, 1.36, X(.0)), (X(.2), .34, X(.15))), .06, amp=.004, freq=22, seed=13),
                                     sh(E((0, 1.1, X(-.01)), (X(.17), .14, X(.13))), .06)])
    # pale barred breast (the whole front, belly to throat)
    bx, by, bz, rx, ry, rz = 0, 1.32, X(-.06), X(.14), .3, X(.12)
    add(m, "torso", "segM", "cloth", [Noisy(E((bx, by, bz), (rx, ry, rz)), .07, amp=.003, freq=30, seed=12)])
    bars = []
    for row in range(11):
        y = 1.6 - row * .055
        for col in range(-4, 5):
            x = col * X(.036) + (X(.018) if row % 2 else 0)
            q = 1 - (x / rx) ** 2 - ((y - by) / ry) ** 2
            if q < .1:
                continue
            z = bz - rz * math.sqrt(q) - .002
            for sx in (-1, 1):  # little chevron
                bars.append(sh(C((x, y - .006, z), (x + sx * X(.014), y + .004, z + .002), .0045), .003))
    add(m, "torso", "segM", "dark", bars)
    # feather mantle over the shoulders + back, and a fan of tail feathers
    sk = [sh(E((0, 1.58, X(.04)), (X(.22), .08, X(.12))), .05)]
    for i in range(7):
        a = (i - 3) * .17
        sk += feather((math.sin(a) * X(.04), .86, X(.12)), (math.sin(a) * X(.2), .5, X(.36)), .075, .014)
    add(m, "torso", "segM", "skin", sk)
    # feathered trousers with a ragged hem over the knee; bare scaly shins
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        hem = [sh(E((x, .58, 0), (X(.1), .2, X(.1))), .05)]
        for i in range(9):
            a = i / 9 * math.tau
            hem.append(sh(claw((x + math.sin(a) * X(.075), .5, math.cos(a) * X(.075)), (x + math.sin(a) * X(.1), .37, math.cos(a) * X(.1)), .03), .015))
        add(m, part, "segM", "skin", hem)
        scales = [sh(cone((x, .4, .0), (x, .09, .01), .034, .026), .01)]
        for j in range(6):
            y = .34 - j * .045
            scales.append(sh(E((x, y, X(-.015)), (X(.034), .008, X(.025))), .006))
        add(m, part, "segL", "bone", scales)
    # feathered upper arms (a ragged edge of feathers hanging off the back of each arm)
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        f = []
        for j in range(4):
            y = 1.58 - j * .065
            f.append(sh(claw((x + s * X(.02), y, X(.03)), (x + s * X(.06), y - .1, X(.08)), .028), .014))
        add(m, part, "segM", "skin", f)

def wings(m):
    """one solid feathered wing: a single surface from the arm bone down to a jagged feather edge, five long separate
    'finger' primaries at the tip, a pale covert band along the top and dark bars across the flight feathers"""
    for part, side in (("wingL", -1), ("wingR", 1)):
        f = lambda x, y, z: W(side * x, y, z)
        A = lambda p: np.array(p, float)
        root, elbow, wrist, hand = f(.45, .42, .22), f(.72, .62, .3), f(.98, .74, .36), f(1.22, .76, .39)
        skin, cloth, dark = [], [], []
        skin += [sh(cone(root, elbow, .05, .04), .02), sh(cone(elbow, wrist, .04, .032), .015),
                 sh(cone(wrist, hand, .032, .02), .01), sh(E(wrist, (.04, .04, .04)), .01)]
        # outline of the wing surface (behind the arm): hand tip -> round the outer edge -> along the trailing edge -> body
        edge = [f(1.3, .72, .4), f(1.32, .58, .4), f(1.24, .44, .4), f(1.1, .34, .39), f(.95, .26, .37), f(.8, .2, .34),
                f(.66, .16, .31), f(.54, .14, .28), f(.46, .2, .25)]
        for a, b in zip(edge, edge[1:]):
            skin.append(Tri(wrist, a, b, .014))
        skin += [Tri(wrist, hand, edge[0], .014), Tri(root, wrist, edge[-1], .014), Tri(elbow, wrist, edge[-3], .014),
                 Tri(root, elbow, edge[-1], .014), Tri(elbow, edge[-3], edge[-1], .014)]
        # five long finger primaries fanning off the wing tip
        for i, (tx, ty) in enumerate([(1.62, .72), (1.6, .62), (1.53, .52), (1.44, .43), (1.33, .36)]):
            base = A(edge[0]) * (1 - i / 4) + A(edge[3]) * (i / 4) + A(f(-.1, 0, 0)) - A(f(0, 0, 0))
            tip = A(f(tx, ty, .405))
            skin += feather(tuple(base), tuple(tip), .085, .012)
            for k in (.45, .7):                                   # dark bars across each finger
                p = base + (tip - base) * k
                dark.append(sh(E(tuple(p), (.03, .03, .009)), .004))
        # jagged trailing edge: the tips of the secondaries
        for a, b in zip(edge[3:-1], edge[4:]):
            mid = (A(a) + A(b)) / 2
            skin += feather(tuple(mid + np.array([0, .08, 0])), tuple(mid + np.array([side * .015, -.07, .0])), .13, .012)
        # dark bars across the flight feathers (parallel to the trailing edge)
        for a, b in zip(edge[3:-2], edge[4:-1]):
            for k in (.25, .5):
                pa, pb = A(a) + (A(wrist) - A(a)) * k, A(b) + (A(wrist) - A(b)) * k
                dark.append(sh(C(tuple(pa + [0, 0, .006]), tuple(pb + [0, 0, .006]), .011), .004))
        add(m, part, "W", "skin", skin); add(m, part, "W", "dark", dark)

def build_model():
    m = new_model()
    body(m)
    head(m)
    wings(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1], vox_override={(w, sl): .0042 for w in ('wingL', 'wingR') for sl in ('skin', 'cloth', 'dark')})
