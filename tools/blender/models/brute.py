"""BRUTE (from scratch): a huge, stitched-together slab of a man from hell: massive shoulders and gut, crude stitch
seams across the chest and belly; a small bald stitched head with tiny glowing eyes, a flat nose and a heavy
underbite jaw with tusks; a leather butcher's apron on a belt; a THIRD ARM growing out of the right side of the
ribs (built in the torso part so it stays attached), clawed; keeps its meat cleaver (right hand) and the bone
spikes on its upper back (old pieces).
    python tools/blender/models/brute.py <out.json>"""
import sys, math
from kit import *

T = "brute"
k = SK[T]["bulk"] / .9
OLD = BP[T]

def bp(part, filt, lift=0.0):
    specs = [dict(s, y=s["y"] + (lift if s["y"] > -.05 else 0)) for s in OLD[part] if filt(s)]
    return from_blueprint(specs, T, part)

def stitches(a, b, n, w=.012, z_out=-.004):
    """a sewn seam from a to b: the cut line + cross stitches"""
    out = [sh(C(a, b, .004), .002)]
    for i in range(n):
        t = (i + .5) / n
        p = tuple(a[j] + (b[j] - a[j]) * t for j in range(3))
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L * w, dx / L * w
        out.append(sh(C((p[0] - nx, p[1] - ny, p[2] + z_out), (p[0] + nx, p[1] + ny, p[2] + z_out), .0035), .002))
    return out

def head(m):
    X = lambda v: v * k
    hy = 1.88
    sk = [Noisy(E((0, hy + .01, X(.015)), (X(.075), .09, X(.085))), .03, amp=.004, freq=28, seed=101),
          sh(E((0, hy - .05, X(-.02)), (X(.072), .06, X(.065))), .04),                                 # thick lower face
          sh(C((-X(.045), hy + .025, X(-.07)), (X(.045), hy + .025, X(-.07)), .014), .02),            # brow
          sh(E((0, hy - .015, X(-.088)), (X(.022), .018, X(.018))), .012)]                             # flat nose
    sk += neck_stub(k, .07)
    for sx in (-1, 1):
        sk.append(sh(E((sx * X(.075), hy - .005, X(.0)), (X(.012), .022, X(.018))), .008))             # small ears
    c, d, e = eye_pair(X(.03), hy + .006, X(-.075), .008, True, k)
    sk += c
    dark = d + stitches((-X(.05), hy + .085, X(-.02)), (X(.04), hy + .07, X(.08)), 6) \
             + stitches((X(.06), hy + .03, X(-.05)), (X(.07), hy - .04, X(-.03)), 4)
    dark.append(sh(E((0, hy - .05, X(-.085)), (X(.04), .007, X(.02))), .004))                          # mouth line
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "eye", e)
    # heavy underbite jaw (hinge 8 cm below the head centre) with two tusks
    add(m, "head", "segL", "skin", [sh(E((0, hy - .08, X(-.04)), (X(.07), .035, X(.06))), .03)])
    add(m, "head", "segL", "bone", [sh(cone((sx * X(.03), hy - .065, X(-.085)), (sx * X(.033), hy - .025, X(-.09)), .009, .002), .003) for sx in (-1, 1)])

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=1.0, gaunt=0, belly=.45, upper=.068, fore=.06, thigh=.095, shin=.066, fingers=4,
               finger_len=1.0, claws=.025, hand=1.35, foot="human", toes=4, toe_claws=.018, ribs=False)
    add(m, "torso", "segM", "skin", [sh(E((0, 1.66, X(.04)), (X(.21), .08, X(.11))), .06)])           # traps
    # stitch seams across the chest and gut
    dark = stitches((-X(.16), 1.52, X(-.115)), (X(.13), 1.36, X(-.13)), 9) + stitches((X(.1), 1.62, X(-.08)), (X(.18), 1.3, X(-.1)), 7)
    dark += stitches((-X(.12), 1.2, X(-.16)), (-X(.02), 1.04, X(-.18)), 5)
    add(m, "torso", "segM", "dark", dark)
    # leather apron on a belt
    apron = [Noisy(BOX((0, .86, X(-.17)), (X(.24), .5, .016), (-.12, 0, 0)), .02, amp=.005, freq=18, seed=102),
             sh(E((0, 1.14, X(-.17)), (X(.17), .14, .02)), .03)]
    for i in range(30):
        a0, a1 = i / 30 * math.tau, (i + 1) / 30 * math.tau
        apron.append(sh(C((math.sin(a0) * X(.18), 1.0, math.cos(a0) * X(.15) - X(.01)), (math.sin(a1) * X(.18), 1.0, math.cos(a1) * X(.15) - X(.01)), .02), .01))
    add(m, "torso", "segM", "cloth", apron)
    # the third arm out of the right side of the ribs, hanging forward, with a clawed hand
    sh0, el, wr = (X(.2), 1.22, X(-.02)), (X(.33), 1.08, X(-.13)), (X(.35), .9, X(-.27))
    arm3 = [sh(E(sh0, (X(.065), .06, X(.06))), .04), sh(cone(sh0, el, X(.055), X(.045)), .03), sh(E(el, (X(.045),) * 3), .02),
            sh(cone(el, wr, X(.045), X(.035)), .02), sh(E((wr[0], wr[1] - .03, wr[2] - .01), (X(.04), .04, X(.03))), .02)]
    claws3 = []
    for i in range(4):
        fx = wr[0] + (i - 1.5) * X(.018)
        arm3 += chainS([(fx, wr[1] - .05, wr[2] - .015), (fx, wr[1] - .1, wr[2] - .03)], .011, .009, .006)
        claws3.append(sh(claw((fx, wr[1] - .1, wr[2] - .03), (fx, wr[1] - .14, wr[2] - .05), .008), .003))
    add(m, "torso", "segM", "skin", arm3); add(m, "torso", "segM", "bone", claws3)
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["slot"] == "bone" and s["y"] > .3, lift=.28))   # back spikes
    add_groups(m, "armR", "segL", bp("armR", lambda s: s["y"] < -.3 and s["slot"] in ("wood", "metal", "dark")))   # meat cleaver

def build_model():
    m = new_model()
    body(m)
    head(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
