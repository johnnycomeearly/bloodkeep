"""GARGOYLE (from scratch): a stone-skinned winged demon: powerful build, snarling beast face with a short
snout, big fangs, pointed ears, glowing eyes, clawed hands and feet, back spikes; new bat wings (bones,
finger struts, scalloped membrane, thumb claw) spanning the same shape as before so the flapping still fits.
    python tools/blender/models/gargoyle.py <out.json>"""
import sys, math
from kit import *

T = "gargoyle"
k = SK[T]["bulk"] / .9
OLD = BP[T]
TRC = SK[T]["parts"]["torso"]["rc"]
BULK = SK[T]["bulk"]

def W(x, y, z):
    """old wing-model coordinates -> drawn coordinates"""
    return (TRC[0] + x * BULK, TRC[1] + y, TRC[2] + z * BULK)

def bp(part, filt, lift=0.0):
    specs = [dict(s, y=s["y"] + (lift if s["y"] > -.05 else 0)) for s in OLD[part] if filt(s)]
    return from_blueprint(specs, T, part)

def head(m):
    X = lambda v: v * k
    sk, dark, eye, bone = [], [], [], []
    sk += [sh(E((0, 1.95, X(.025)), (X(.098), .095, X(.11))), .035), sh(E((0, 1.89, X(-.06)), (X(.08), .07, X(.07))), .035),
           sh(E((0, 1.84, X(-.115)), (X(.06), .042, X(.06))), .03), sh(E((0, 1.857, X(-.16)), (X(.03), .022, X(.024))), .02)]
    for sx in (-1, 1):
        sk += [sh(C((0, 1.905, X(-.12)), (sx * X(.075), 1.94, X(-.09)), .022), .02),
               sh(E((sx * X(.068), 1.84, X(-.05)), (X(.04), .045, X(.045))), .03),
               sh(claw((sx * X(.085), 1.92, X(.01)), (sx * X(.19), 2.02, X(.06)), .03), .012)]       # bat ears
        sk.append(cut(E((sx * X(.015), 1.852, X(-.18)), (X(.008), .008, X(.012))), .004))
    c, d, e = eye_pair(X(.04), 1.895, X(-.108), .016, True, k)
    sk += c; dark += d; eye += e
    dark.append(sh(E((0, 1.806, X(-.09)), (X(.052), .02, X(.05))), .01))
    for sx in (-1, 1):
        bone.append(sh(claw((sx * X(.03), 1.81, X(-.13)), (sx * X(.033), 1.76, X(-.135)), .009), .003))
    bone += teeth_row(6, 1.81, 1.794, X(-.138), X(.042), .0048)
    sk += neck_stub(k, .07)
    add(m, "head", "segM", "skin", sk); add(m, "head", "segM", "dark", dark); add(m, "head", "segM", "eye", eye); add(m, "head", "segM", "bone", bone)
    add_groups(m, "head", "segM", bp("head", lambda s: s["slot"] == "bone" and s["y"] > .12))           # horns
    jaw = [sh(E((0, 1.772, X(-.07)), (X(.066), .03, X(.058))), .025)]
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.064), 1.8, X(-.02)), (sx * X(.055), 1.765, X(-.07)), (sx * X(.026), 1.752, X(-.11))], .018, .015, .02)
    add(m, "head", "segL", "skin", jaw)
    add(m, "head", "segL", "bone", [sh(claw((sx * X(.036), 1.778, X(-.118)), (sx * X(.04), 1.826, X(-.122)), .01), .003) for sx in (-1, 1)] + teeth_row(5, 1.788, 1.802, X(-.12), X(.046), .0045))
    add(m, "head", "segL", "dark", [sh(E((0, 1.79, X(-.08)), (X(.046), .012, X(.042))), .008)])

def build_model():
    m = new_model()
    human_body(m, k=k, muscle=.9, gaunt=0, upper=.06, fore=.05, thigh=.088, shin=.056, claws=.055, hand=1.3,
               finger_len=1.05, foot="clawed", toes=3, toe_claws=.045, ribs=False)
    head(m)
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["slot"] == "bone" and s["y"] > -.05, lift=.28))  # back spikes
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["y"] < -.2 and s["z"] > .05))                    # the tail and its spike
    add(m, "torso", "segM", "skin", [sh(E((sx * .2 * k, 1.5, .14 * k), (.07 * k, .1, .06 * k)), .04) for sx in (-1, 1)])   # wing muscles
    for part, side in (("wingL", -1), ("wingR", 1)):
        f = lambda x, y, z: W(side * x, y, z)
        w = bat_wing(side, f(.2, .44, .14), f(1.02, .9, .38),
                     [f(1.44, 1.03, .44), f(1.46, .5, .46), f(1.23, .06, .42), f(.85, -.19, .34)], f(.15, .05, .12), bone_r=.028, t=.014)
        for mat, shapes in w.items():
            add(m, part, "W", mat, shapes)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
