"""HUSK (from scratch): a starved, flayed human thing from hell: gaunt body with ribs and a hollow belly, sagging
skin, spine nubs breaking through the back; a bald head with stub horns breaking through the scalp, a third eye
in the forehead, sunken eye sockets, a wide mouth TORN back across both cheeks and full of teeth (the lower half on
the jaw hinge); long bony fingers with claws, clawed feet; torn rags: strips hanging from a rope belt, a rag over one
shoulder, wraps on the forearms and shins.
    python tools/blender/models/husk.py <out.json>"""
import sys, math
from kit import *

T = "husk"
k = SK[T]["bulk"] / .9

def head(m):
    X = lambda v: v * k
    hy = 1.9
    sk = [Noisy(E((0, hy + .02, X(.02)), (X(.082), .1, X(.098))), .03, amp=.004, freq=30, seed=51),    # bald, lumpy skull
          sh(E((0, hy - .04, X(-.035)), (X(.07), .07, X(.062))), .03),
          sh(C((-X(.042), hy + .03, X(-.078)), (X(.042), hy + .03, X(-.078)), .013), .025),           # brow ridge
          sh(C((0, hy + .01, X(-.09)), (0, hy - .03, X(-.104)), .01), .012)]                          # thin nose
    for sx in (-1, 1):
        sk.append(cut(E((sx * X(.033), hy + .004, X(-.085)), (X(.02), .017, X(.018))), .008))      # deep sockets
        sk.append(cut(E((sx * X(.055), hy - .05, X(-.06)), (X(.022), .03, X(.022))), .012))         # hollow cheeks
        sk.append(cut(E((sx * X(.01), hy - .03, X(-.106)), (X(.006), .006, X(.008))), .003))        # nostril slits
        sk.append(cut(C((sx * X(.02), hy - .062, X(-.09)), (sx * X(.075), hy - .05, X(-.035)), .011), .005))   # torn cheek slits
    sk += neck_stub(k, .04)
    c, d, e = eye_pair(X(.033), hy + .004, X(-.082), .01, False, k)
    e.append(sh(E((0, hy + .07, X(-.088)), (X(.012), .014, X(.007))), .003))                       # THIRD EYE
    sk.append(cut(E((0, hy + .07, X(-.095)), (X(.017), .02, X(.012))), .006))
    sk.append(cut(E((0, hy - .064, X(-.1)), (X(.055), .016, X(.04))), .008))                       # the torn-open mouth, carved in
    dark = d + [sh(E((0, hy - .064, X(-.05)), (X(.05), .013, X(.04))), .006)]                     # dark throat inside it
    bone = teeth_row(14, hy - .052, hy - .07, X(-.09), X(.075), .004, curve=.9)                       # upper teeth, ear to ear
    for sx in (-1, 1):                                                                              # stub horns breaking out
        bone.append(sh(cone((sx * X(.04), hy + .08, X(-.02)), (sx * X(.06), hy + .14, X(-.01)), .018, .006), .008))
        bone.append(sh(E((sx * X(.04), hy + .08, X(-.02)), (X(.026), .012, X(.026))), .006))
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark)
    add(m, "head", "segM", "eye", e); add(m, "head", "segM", "bone", bone)
    jaw = [sh(E((0, hy - .095, X(-.06)), (X(.05), .025, X(.05))), .02)]
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.06), hy - .07, X(-.01)), (sx * X(.055), hy - .1, X(-.05)), (sx * X(.02), hy - .11, X(-.085))], .012, .01, .014)
    add(m, "head", "segL", "skin", jaw)
    add(m, "head", "segL", "bone", teeth_row(13, hy - .08, hy - .062, X(-.088), X(.072), .0038, curve=.9))

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=.25, gaunt=1.0, upper=.036, fore=.03, thigh=.054, shin=.034, fingers=4, finger_len=1.3,
               claws=.045, hand=1.05, foot="clawed", toes=4, toe_claws=.03, ribs=True)
    # spine nubs breaking through the back, sagging skin folds under the ribs
    bone = [sh(E((0, 1.62 - j * .065, X(.11 - .004 * j)), (X(.018), .014, X(.02))), .006) for j in range(8)]
    add(m, "torso", "segM", "bone", bone)
    add(m, "torso", "segM", "skin", [sh(C((-X(.1), 1.2 - j * .02, X(-.08)), (X(.1), 1.2 - j * .02, X(-.08)), .008), .01) for j in range(2)])
    # rags: rope belt, hanging torn strips, a rag over the right shoulder
    rag = []
    for i in range(24):
        a0, a1 = i / 24 * math.tau, (i + 1) / 24 * math.tau
        rag.append(sh(C((math.sin(a0) * X(.135), .98, math.cos(a0) * X(.1)), (math.sin(a1) * X(.135), .98, math.cos(a1) * X(.1)), .012), .006))
    for i in range(9):
        a = (i - 4) * .55 + .15
        L = .16 + .1 * ((i * 7) % 3) / 2
        x0, z0 = math.sin(a) * X(.14), -math.cos(a) * X(.105)
        rag.append(Noisy(BOX((x0 * 1.04, .96 - L / 2, z0 * 1.04), (X(.05), L, .012), (0, a, 0)), .01, amp=.005, freq=24, seed=52 + i))
        if i in (2, 6):
            rag.append(Noisy(BOX((-x0 * 1.04, .96 - L / 2, -z0 * 1.04), (X(.05), L, .012), (0, a, 0)), .01, amp=.005, freq=24, seed=62 + i))
    rag.append(Noisy(BOX((X(.1), 1.52, 0), (X(.1), .26, X(.2)), (0, 0, -.35)), .03, amp=.006, freq=20, seed=71))
    add(m, "torso", "segM", "cloth", rag)
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        add(m, part, "segL", "cloth", [Noisy(cone((x, 1.24, -.01), (x, 1.08, -.02), X(.038), X(.034)), .01, amp=.004, freq=26, seed=80 + s)])
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segL", "cloth", [Noisy(cone((x, .3, 0), (x, .15, 0), X(.046), X(.04)), .01, amp=.004, freq=26, seed=90 + s)])

def build_model():
    m = new_model()
    body(m)
    head(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
