"""DEMON ARCHER (from scratch): a lean, sinewy red demon hunter with a narrow horned head, swept-back pointed
ears, slit glowing eyes, a lipless fanged grin, long clawed fingers and clawed feet. Keeps its bow (left hand,
the whole bow moves with the hand), quiver of arrows, leather straps, belt, shoulder guards and back spikes.
    python tools/blender/models/archer.py <out.json>"""
import sys, math
from kit import *

T = "archer"
k = SK[T]["bulk"] / .9
OLD = BP[T]

def bp(part, filt, lift=0.0):
    specs = [dict(s, y=s["y"] + (lift if s["y"] > -.05 else 0)) for s in OLD[part] if filt(s)]
    return from_blueprint(specs, T, part)

def head(m):
    X = lambda v: v * k
    sk, dark, eye, bone = [], [], [], []
    sk += [sh(E((0, 1.955, X(.03)), (X(.085), .095, X(.11))), .035), sh(E((0, 1.885, X(-.05)), (X(.07), .075, X(.065))), .035),
           sh(E((0, 1.83, X(-.09)), (X(.05), .035, X(.05))), .025), sh(E((0, 1.86, X(-.13)), (X(.018), .03, X(.022))), .015)]   # long narrow face, nose
    for sx in (-1, 1):
        sk += [sh(C((0, 1.905, X(-.108)), (sx * X(.07), 1.935, X(-.08)), .016), .015),           # sharp brow
               sh(E((sx * X(.06), 1.865, X(-.07)), (X(.028), .02, X(.03))), .015),               # cheekbones
               sh(claw((sx * X(.075), 1.9, X(.02)), (sx * X(.18), 1.95, X(.11)), .02), .01)]      # swept-back ears
        sk.append(cut(E((sx * X(.055), 1.835, X(-.07)), (X(.02), .025, X(.02))), .012))          # hollow cheeks
    c, d, e = eye_pair(X(.036), 1.895, X(-.1), .011, True, k)
    sk += c; dark += d; eye += e
    dark.append(sh(E((0, 1.808, X(-.085)), (X(.045), .014, X(.045))), .008))
    bone += teeth_row(9, 1.812, 1.79, X(-.115), X(.07), .0042, curve=.7)
    sk += neck_stub(k, .045)
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "eye", eye); add(m, "head", "segM", "bone", bone)
    add_groups(m, "head", "segM", bp("head", lambda s: s["slot"] == "bone" and s["y"] > .15))            # horns
    jaw = [sh(E((0, 1.775, X(-.065)), (X(.05), .025, X(.05))), .02)]
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.05), 1.8, X(-.015)), (sx * X(.044), 1.77, X(-.06)), (sx * X(.018), 1.76, X(-.095))], .013, .011, .015)
    add(m, "head", "segL", "skin", jaw)
    add(m, "head", "segL", "bone", teeth_row(8, 1.78, 1.8, X(-.1), X(.06), .004, curve=.7))
    add(m, "head", "segL", "dark", [sh(E((0, 1.79, X(-.075)), (X(.04), .01, X(.04))), .006)])

def build_model():
    m = new_model()
    human_body(m, k=k, muscle=.55, gaunt=.25, upper=.045, fore=.036, thigh=.07, shin=.042, claws=.05, hand=1.05,
               finger_len=1.2, foot="clawed", toes=3, toe_claws=.04, ribs=True)
    head(m)
    # straps, belt + buckle, loin cloth, quiver of arrows, back spikes (old pieces; upper ones lifted to the new chest)
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["kind"] != "tri" and s["slot"] in ("cloth", "wood", "metal", "dark", "bone"), lift=.28))
    for part in ("armL", "armR"):
        g = bp(part, lambda s: s["slot"] == "metal" and s["y"] > .2)                                       # shoulder guards
        add_groups(m, part, "segM", g)
        add_groups(m, part, "segM", bp(part, lambda s: s["slot"] == "cloth" and s["kind"] == "cyl" and s["y"] > -.25))  # bracer
    add_groups(m, "armL", "segL", bp("armL", lambda s: s["slot"] in ("wood", "dark") or (s["slot"] == "cloth" and s["kind"] == "sphere")))  # the bow
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
