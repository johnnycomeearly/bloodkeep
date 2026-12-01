"""WEREWOLF (from scratch): a lean, powerful wolf-man that runs hunched over: deep chest, big shoulders, long
wolf head with a real muzzle, wet nose, fangs top and bottom, tall pointed ears, glowing eyes; long clawed
hands, clawed paw-feet. Keeps its fur tufts (shoulders, neck ruff, arms, legs) and bushy tail.
    python tools/blender/models/wolf.py <out.json>"""
import sys, math
from kit import *

T = "wolf"
k = SK[T]["bulk"] / .9
OLD = BP[T]

def bp(part, filt, lift=0.0):
    specs = [dict(s, y=s["y"] + (lift if s["y"] > -.05 else 0)) for s in OLD[part] if filt(s)]
    return from_blueprint(specs, T, part)

def head(m):
    X = lambda v: v * k
    sk, dark, eye, bone = [], [], [], []
    sk += [sh(E((0, 1.93, X(.03)), (X(.09), .085, X(.1))), .035),                       # skull
           sh(E((0, 1.9, X(-.05)), (X(.07), .065, X(.06))), .035),                      # brow / cheeks
           sh(cone((0, 1.89, X(-.07)), (0, 1.86, X(-.23)), X(.055), X(.032)), .03),      # long muzzle
           sh(E((0, 1.868, X(-.235)), (X(.026), .02, X(.02))), .015)]                    # nose pad
    for sx in (-1, 1):
        sk += [sh(claw((sx * X(.05), 1.97, X(.03)), (sx * X(.085), 2.09, X(.06)), .032), .012),    # tall ears
               sh(E((sx * X(.065), 1.88, X(-.02)), (X(.035), .04, X(.045))), .025)]             # jaw muscle
        dark.append(sh(E((sx * X(.012), 1.872, X(-.248)), (X(.006), .006, X(.006))), .003))   # nostrils
    c, d, e = eye_pair(X(.04), 1.915, X(-.08), .011, True, k)
    sk += c; dark += d; eye += e
    dark.append(sh(E((0, 1.874, X(-.248)), (X(.022), .014, X(.01))), .006))
    for sx in (-1, 1):                                                                  # upper fangs
        bone.append(sh(claw((sx * X(.022), 1.845, X(-.2)), (sx * X(.024), 1.81, X(-.205)), .006), .002))
    for i in range(4):
        z = X(-.18 + i * .03)
        for sx in (-1, 1):
            bone.append(sh(claw((sx * X(.03), 1.85, z), (sx * X(.031), 1.833, z), .004), .002))
    sk += neck_stub(k, .06)
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "eye", eye); add(m, "head", "segM", "bone", bone)
    add_groups(m, "head", "segM", bp("head", lambda s: s["slot"] == "cloth"))                 # neck/cheek fur tufts
    # lower jaw: long, with its own fangs
    jaw = [sh(cone((0, 1.825, X(-.05)), (0, 1.825, X(-.21)), X(.04), X(.022)), .02)]
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.055), 1.84, X(-.01)), (sx * X(.04), 1.826, X(-.08)), (sx * X(.02), 1.822, X(-.2))], .014, .009, .015)
    add(m, "head", "segL", "skin", jaw)
    jb = [sh(claw((sx * X(.02), 1.835, X(-.19)), (sx * X(.022), 1.865, X(-.195)), .005), .002) for sx in (-1, 1)]
    add(m, "head", "segL", "bone", jb)
    add(m, "head", "segL", "dark", [sh(E((0, 1.84, X(-.12)), (X(.025), .008, X(.07))), .005)])  # tongue

def build_model():
    m = new_model()
    human_body(m, k=k, muscle=.75, gaunt=.2, upper=.052, fore=.042, thigh=.08, shin=.045, claws=.055, hand=1.15,
               finger_len=1.1, foot="clawed", toes=4, toe_claws=.035, ribs=True)
    head(m)
    # deeper chest + raised shoulder hump (a running animal)
    add(m, "torso", "segM", "skin", [sh(E((0, 1.48, -.03 * k), (.17 * k, .2, .14 * k)), .05),
                                     sh(E((0, 1.62, .07 * k), (.16 * k, .09, .1 * k)), .05)])
    # fur tufts (shoulders, ruff, chest) and the bushy tail
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["slot"] == "cloth" and s["y"] > -.05, lift=.28))
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["y"] < -.2 and s["z"] > .1))
    for part in ("armL", "armR"):
        g = bp(part, lambda s: s["slot"] == "cloth")
        main, low = split_by_hinge(g, part, ELBOW_Y)
        add_groups(m, part, "segM", main); add_groups(m, part, "segL", low)
    for part in ("legL", "legR"):
        g = bp(part, lambda s: s["slot"] == "cloth")
        main, low = split_by_hinge(g, part, KNEE_Y)
        add_groups(m, part, "segM", main); add_groups(m, part, "segL", low)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
