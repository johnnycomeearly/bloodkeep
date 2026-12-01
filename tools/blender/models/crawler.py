"""CRAWLER (from scratch): a skeletal human thing that runs on all fours (the game tilts it forward): starved body,
its BACK SPLIT OPEN down the spine (a long dark wound with the bare vertebrae and rib ends showing); a long narrow
skull with small sunken eyes, a LONG toothy jaw (lower half on the jaw hinge) and a long tongue hanging out; long
thin arms with big claws, clawed feet, a rag loincloth.
    python tools/blender/models/crawler.py <out.json>"""
import sys, math
from kit import *

T = "crawler"
k = SK[T]["bulk"] / .9

def head(m):
    X = lambda v: v * k
    hy = 1.9
    sk = [sh(E((0, hy + .02, X(.03)), (X(.075), .085, X(.095))), .03),                           # narrow skull
          sh(E((0, hy - .015, X(-.09)), (X(.052), .04, X(.08))), .03), sh(E((0, hy - .03, X(-.16)), (X(.036), .028, X(.06))), .025),
          sh(E((0, hy - .036, X(-.205)), (X(.024), .02, X(.025))), .015),                          # long tapering snout
          sh(C((-X(.04), hy + .035, X(-.06)), (X(.04), hy + .035, X(-.06)), .012), .02)]          # brow
    for sx in (-1, 1):
        sk.append(cut(E((sx * X(.034), hy + .012, X(-.065)), (X(.018), .016, X(.018))), .008))     # sunken sockets
        sk.append(cut(E((sx * X(.012), hy - .02, X(-.2)), (X(.006), .008, X(.01))), .003))         # nostril holes
        sk.append(cut(E((sx * X(.05), hy - .03, X(-.04)), (X(.018), .025, X(.04))), .01))          # hollow cheeks
    sk += neck_stub(k, .04)
    c, d, e = eye_pair(X(.034), hy + .012, X(-.062), .0075, False, k)
    dark = d + [sh(E((0, hy - .055, X(-.12)), (X(.035), .01, X(.09))), .006)]                     # inside of the mouth
    bone = []
    for i in range(9):                                                                             # long upper teeth rows
        z = X(-.04 - i * .019)
        w = X(.042 - i * .0022)
        for sx in (-1, 1):
            bone.append(sh(claw((sx * w, hy - .043, z), (sx * w, hy - .066 - (.008 if i % 3 == 0 else 0), z), .0045), .002))
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark)
    add(m, "head", "segM", "eye", e); add(m, "head", "segM", "bone", bone)
    # the long lower jaw with its own teeth, and a long tongue hanging out of it
    jaw = [sh(E((0, hy - .08, X(-.08)), (X(.042), .022, X(.075))), .02), sh(E((0, hy - .078, X(-.17)), (X(.026), .016, X(.045))), .015)]
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.055), hy - .05, X(.0)), (sx * X(.045), hy - .075, X(-.07)), (sx * X(.022), hy - .08, X(-.19))], .011, .008, .012)
    jb = []
    for i in range(8):
        z = X(-.05 - i * .019)
        w = X(.038 - i * .0022)
        for sx in (-1, 1):
            jb.append(sh(claw((sx * w, hy - .072, z), (sx * w, hy - .052, z), .004), .002))
    tongue = chainS([(0, hy - .07, X(-.1)), (0, hy - .075, X(-.2)), (X(.01), hy - .12, X(-.25)), (X(.015), hy - .19, X(-.25))], .016, .01, .015)
    add(m, "head", "segL", "skin", jaw); add(m, "head", "segL", "bone", jb); add(m, "head", "segL", "dark", tongue)

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=.3, gaunt=1.0, upper=.034, fore=.03, thigh=.05, shin=.033, fingers=4, finger_len=1.35,
               claws=.06, hand=1.15, foot="clawed", toes=4, toe_claws=.035, ribs=True)
    # the back split open down the spine
    add(m, "torso", "segM", "skin", [cut(E((0, 1.36, X(.12)), (X(.045), .3, X(.05))), .015)])
    dark = [sh(E((0, 1.36, X(.09)), (X(.04), .29, X(.03))), .01)]                                   # raw wound inside
    bone = []
    for j in range(11):
        y = 1.64 - j * .055
        bone.append(sh(E((0, y, X(.11)), (X(.02), .018, X(.022))), .006))                           # bare vertebrae
        bone.append(sh(cone((0, y, X(.13)), (0, y + .02, X(.155)), X(.012), X(.004)), .004))        # spinous spikes
        if 1 <= j <= 7:
            for sx in (-1, 1):                                                                       # rib ends curling out
                bone.append(sh(claw((sx * X(.03), y - .01, X(.12)), (sx * X(.065), y - .03, X(.14)), .008), .004))
    add(m, "torso", "segM", "dark", dark); add(m, "torso", "segM", "bone", bone)
    # rag loincloth
    rag = [sh(E((0, .93, 0), (X(.13), .05, X(.1))), .02),
           Noisy(BOX((0, .8, X(-.1)), (X(.08), .2, .012), (-.1, 0, 0)), .01, amp=.005, freq=24, seed=111),
           Noisy(BOX((0, .81, X(.1)), (X(.08), .18, .012), (.1, 0, 0)), .01, amp=.005, freq=24, seed=112)]
    add(m, "torso", "segM", "cloth", rag)

def build_model():
    m = new_model()
    body(m)
    head(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
