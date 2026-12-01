"""PYRE WARLOCK (from scratch): a tall, hooded sorcerer in a heavy flowing robe with wide sleeves, a gaunt
corpse-pale face, glowing eyes and a long ragged beard; bony hands. Keeps its golden crown, shoulder
ornaments and chest jewel, the skull staff (right hand, the whole staff moves with the hand) and the
fire in its left hand, in their old places.
    python tools/blender/models/warlock.py <out.json>"""
import sys, math
from kit import *

T = "warlock"
k = SK[T]["bulk"] / .9
OLD = BP[T]

def bp(part, idx=None, filt=None):
    specs = OLD[part] if idx is None else [OLD[part][i] for i in idx]
    # the old staff shaft leaned back while its skull sat in front: lean it forward so they meet
    specs = [dict(s, rx=-abs(s["rx"])) if s["slot"] == "wood" and s["kind"] == "cyl" else s for s in specs]
    if part == "torso":  # the old torso was shorter than where the game draws the shoulders: lift its upper ornaments
        specs = [dict(s, y=s["y"] + .28) if s["y"] > -.05 else s for s in specs]
    if filt: specs = [s for s in specs if filt(s)]
    return from_blueprint(specs, T, part)

def build_model():
    m = new_model()
    X = lambda v: v * k
    robe = []
    # robe: shoulders and chest, then a long bell skirt down to the floor (the legs are hidden inside)
    robe += [sh(E((0, 1.5, 0), (X(.17), .2, X(.12))), .04), sh(E((0, 1.62, X(.01)), (X(.2), .06, X(.1))), .04),
             sh(E((0, 1.15, 0), (X(.14), .25, X(.11))), .05)]
    robe.append(Noisy(CYL((0, .62, 0), X(.24), .9, top=.62), .05, amp=.01, freq=9, seed=3))           # bell skirt
    for j in range(9):                                                                           # deep folds
        a = j / 9 * math.tau
        robe.append(sh(cone((math.sin(a) * X(.15), 1.0, math.cos(a) * X(.12)), (math.sin(a) * X(.25), .2, math.cos(a) * X(.21)), .025, .045), .03))
    robe.append(cut(CYL((0, .12, 0), X(.2), .26, top=.9), .02))                                  # hem hollow
    add(m, "torso", "segM", "cloth", robe)
    add(m, "torso", "segM", "dark", [sh(CYL((0, 1.0, 0), X(.15), .05, top=1), .006)])            # sash
    add_groups(m, "torso", "segM", bp("torso", filt=lambda s: s["slot"] in ("metal", "eye", "bone") and s["kind"] != "torus"))
    # legs: just robe columns (it floats; no knees)
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segM", "cloth", [Noisy(cone((x, .74, 0), (x, .02, 0), .09, .12), .03, amp=.008, freq=12, seed=5)])
    # arms: wide bell sleeves (upper), bony forearms and hands
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        add(m, part, "segM", "cloth", [sh(E((s * X(.25), 1.62, 0), (.07, .065, .07)), .03),
                                       Noisy(cone((s * X(.26), 1.6, 0), (x, 1.3, -.01), .06, .075), .03, amp=.006, freq=16, seed=7)])
        sleeve = [Noisy(cone((x, 1.34, -.01), (x, 1.1, -.04), .075, .1), .03, amp=.01, freq=14, seed=8),
                  cut(cone((x, 1.2, -.03), (x, 1.06, -.05), .06, .085), .02)]
        add(m, part, "segL", "cloth", sleeve)
        a = arm(s, "segL", k, .03, .024, 0, 4, 1.15, .012, .95, True)
        add(m, part, "segL", "bone", a["skin"] + a["bone"])
    # the staff (right hand) and the fire (left hand), all moving with the hand
    staff = bp("armR", filt=lambda s: s["slot"] in ("wood", "eye", "dark") or (s["slot"] == "bone" and s["y"] > .3) or (s["slot"] == "metal" and s["kind"] == "cone"))
    add_groups(m, "armR", "segL", staff)
    add_groups(m, "armL", "segL", bp("armL", filt=lambda s: s["slot"] == "eye"))
    # head: gaunt face deep in a hood, long beard, golden crown
    face = [sh(E((0, 1.94, X(.01)), (X(.082), .095, X(.095))), .03), sh(E((0, 1.885, X(-.05)), (X(.064), .07, X(.055))), .03),
            sh(C((X(-.05), 1.925, X(-.088)), (X(.05), 1.925, X(-.088)), .012), .015),
            sh(C((0, 1.915, X(-.1)), (0, 1.86, X(-.118)), .011), .01), sh(E((0, 1.855, X(-.118)), (X(.014), .012, X(.012))), .008)]
    for sx in (-1, 1):
        face += [cut(E((sx * X(.055), 1.85, X(-.07)), (X(.024), .03, X(.026))), .015)]                  # hollow cheeks
    c, d, e = eye_pair(X(.032), 1.9, X(-.09), .009, True, k)
    face += c
    face += [sh(C((0, 1.7, X(.01)), (0, 1.82, X(.01)), .035), .02)]
    add(m, "head", "segM", "bone", face); add(m, "head", "segM", "dark", d + [sh(E((0, 1.808, X(-.085)), (X(.03), .01, X(.03))), .006)])
    add(m, "head", "segM", "eye", e)
    hood = [Noisy(E((0, 1.95, X(.03)), (X(.135), .15, X(.14))), .03, amp=.006, freq=14, seed=11), cut(E((0, 1.9, X(-.08)), (X(.09), .12, X(.11))), .025),
            sh(claw((0, 1.98, X(.12)), (0, 1.88, X(.25)), .05), .02)]                                   # hood tip falling back
    add(m, "head", "segM", "cloth", hood)
    add_groups(m, "head", "segM", bp("head", filt=lambda s: s["slot"] == "metal" or (s["slot"] == "eye" and s["kind"] == "dodec")))
    beard = []
    for j in range(7):                                                                                # long ragged beard on the jaw
        x0 = (j / 6 - .5) * X(.08)
        beard += chainS([(x0, 1.79, X(-.09) + abs(x0) * .4), (x0 * 1.1, 1.72, X(-.1)), (x0 * .9, 1.64, X(-.095)), (x0 * .7, 1.57, X(-.085))], .012, .004, .006)
    add(m, "head", "segL", "dark", beard)
    add(m, "head", "segL", "bone", [sh(E((0, 1.775, X(-.075)), (X(.05), .028, X(.045))), .02)])
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1], vox_override={("torso", "cloth"): .0075, ("legL", "cloth"): .0065, ("legR", "cloth"): .0065})
