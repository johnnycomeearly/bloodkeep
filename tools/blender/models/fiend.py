"""FIEND (from scratch): a hulking, heavily muscled demon with a bull-like face, heavy V brow, flared
nostrils, tusk-like fangs, pointed ears and glowing eyes; clawed hands and feet. Keeps its signature
curved horns, arm/back/knee spikes and hide skirt from the old design, in the same places.
    python tools/blender/models/fiend.py <out.json>"""
import sys, math
from kit import *

T = "fiend"
k = SK[T]["bulk"] / .9
OLD = BP[T]

def old(part, filt, slots):
    return from_blueprint([sp for sp in OLD[part] if filt(sp)], T, part, slots=slots)

def head(m):
    X = lambda v: v * k
    sk, dark, eye, bone = [], [], [], []
    sk += [sh(E((0, 1.955, X(.02)), (X(.1), .1, X(.112))), .035),            # skull
           sh(E((0, 1.885, X(-.07)), (X(.078), .065, X(.07))), .035),         # brow / upper face
           sh(E((0, 1.835, X(-.115)), (X(.068), .045, X(.06))), .03),         # muzzle
           sh(E((0, 1.855, X(-.158)), (X(.036), .026, X(.026))), .02)]        # broad nose
    for sx in (-1, 1):
        sk += [sh(C((0, 1.9, X(-.125)), (sx * X(.078), 1.935, X(-.095)), .024), .02),     # V-shaped brow
               sh(E((sx * X(.072), 1.84, X(-.05)), (X(.045), .05, X(.05))), .03),        # jaw muscles
               sh(claw((sx * X(.092), 1.9, 0), (sx * X(.165), 1.965, X(.035)), .026), .01)]   # pointed ears
        sk.append(cut(E((sx * X(.017), 1.85, X(-.18)), (X(.009), .009, X(.014))), .005))       # nostrils
        dark.append(sh(E((sx * X(.017), 1.85, X(-.172)), (X(.007), .007, X(.008))), .003))
    c, d, e = eye_pair(X(.043), 1.895, X(-.112), .019, True, k)
    sk += c; dark += d; eye += e
    dark.append(sh(E((0, 1.805, X(-.09)), (X(.055), .02, X(.05))), .01))            # mouth inside
    for sx in (-1, 1):                                                              # upper fangs
        bone.append(sh(claw((sx * X(.032), 1.808, X(-.13)), (sx * X(.034), 1.765, X(-.135)), .009), .003))
    bone += teeth_row(6, 1.808, 1.792, X(-.14), X(.045), .005)
    sk += neck_stub(k, .075)
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "eye", eye)
    add(m, "head", "segM", "bone", bone)
    # horns from the old design (bone pieces high on the head)
    add_groups(m, "head", "segM", old("head", lambda sp: sp["slot"] == "bone" and sp["y"] > .12, ["bone"]))
    # jaw: heavy, underbite tusks
    jaw = [sh(E((0, 1.77, X(-.07)), (X(.072), .033, X(.06))), .025), sh(E((0, 1.755, X(-.105)), (X(.04), .022, X(.026))), .02)]
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.07), 1.8, X(-.02)), (sx * X(.06), 1.765, X(-.07)), (sx * X(.03), 1.75, X(-.11))], .02, .017, .02)
    add(m, "head", "segL", "skin", jaw)
    jb = [sh(claw((sx * X(.04), 1.775, X(-.12)), (sx * X(.046), 1.83, X(-.125)), .011), .003) for sx in (-1, 1)]
    jb += teeth_row(5, 1.786, 1.8, X(-.125), X(.05), .0048)
    add(m, "head", "segL", "bone", jb)
    add(m, "head", "segL", "dark", [sh(E((0, 1.79, X(-.08)), (X(.05), .012, X(.045))), .008)])

def build_model():
    m = new_model()
    human_body(m, k=k, muscle=1.0, gaunt=0, upper=.072, fore=.06, thigh=.1, shin=.064, claws=.06, hand=1.45,
               finger_len=.95, foot="clawed", toes=3, toe_claws=.045, ribs=False)
    head(m)
    # old spikes on arms (not the old claws), back/shoulders, knees; hide skirt + belt
    for part in ("armL", "armR"):
        # spikes on the new arm: big ones on the shoulder, a row down the outside of the forearm
        s = -1 if part == "armL" else 1
        x = s * .297 * k
        add(m, part, "segM", "bone", [sh(claw((s * .29 * k, 1.66, 0), (s * .33 * k, 1.8, -.02), .03), .01),
                                      sh(claw((s * .33 * k, 1.62, .02), (s * .45 * k, 1.68, .03), .026), .01)])
        add(m, part, "segL", "bone", [sh(claw((x + s * .05, y, -.02), (x + s * .14, y + .03, -.01), .018), .008) for y in (1.25, 1.18, 1.11)])
    add_groups(m, "torso", "segM", old("torso", lambda sp: (sp["slot"] == "bone" and sp["kind"] == "cone") or sp["slot"] == "cloth", ["bone", "cloth"]))
    for part in ("legL", "legR"):
        g = old(part, lambda sp: sp["slot"] == "bone" and sp["kind"] == "cone" and sp["y"] > -.28, ["bone"])
        main, low = split_by_hinge(g, part, KNEE_Y)
        add_groups(m, part, "segM", main); add_groups(m, part, "segL", low)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
