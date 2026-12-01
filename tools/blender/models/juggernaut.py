"""IRON JUGGERNAUT (from scratch): a hulking executioner sealed in riveted iron plate with brass trims: barrel
cuirass, banded skirt, huge layered spiked pauldrons, heavy gauntlets and boots, a closed bucket helm with a
glowing visor slit and breathing grille. Keeps its furnace window + grille on the chest, the twin smokestacks
on its back, the brass curved horns and the giant hammer (right hand; the whole hammer moves with the hand).
    python tools/blender/models/juggernaut.py <out.json>"""
import sys, math
from kit import *

T = "juggernaut"
k = SK[T]["bulk"] / .9
OLD = BP[T]

def bp(part, filt, lift=0.0):
    specs = [dict(s, y=s["y"] + (lift if s["y"] > -.05 else 0)) for s in OLD[part] if filt(s)]
    return from_blueprint(specs, T, part)

def oval_cyl(c, rx, rz, h, top):
    return {"kind": "cyl", "x": c[0], "y": c[1], "z": c[2], "sx": 2 * rx, "sy": h, "sz": 2 * rz, "rx": 0, "ry": 0, "rz": 0, "topScale": top}

def build_model():
    m = new_model()
    X = lambda v: v * k
    rivet = lambda p: sh(E(p, (.012, .012, .012)), .004)
    # iron body under the plates: thick and heavy
    human_body(m, k=k, muscle=.7, gaunt=0, upper=.075, fore=.065, thigh=.105, shin=.07, claws=0, hand=1.5, finger_len=.85,
               foot="human", toes=0, ribs=False)
    # cuirass, faulds, gorget, brass trims
    t = [sh(oval_cyl((0, 1.38, X(-.005)), X(.17), X(.13), .58, 1.3), .03), sh(E((0, 1.5, X(-.06)), (X(.18), .17, X(.1))), .05),
         sh(CYL((0, 1.72, 0), X(.1), .08, top=.85), .012)]
    for i in range(4):
        t.append(sh(oval_cyl((0, 1.08 - i * .06, 0), X(.17 + i * .012), X(.13 + i * .01), .055, .95), .006))
    t += [rivet((X(sx * .15), 1.62 - i * .1, X(-.13 + .01 * i))) for sx in (-1, 1) for i in range(4)]
    add(m, "torso", "segM", "skin", t)
    add(m, "torso", "segM", "cloth", [sh(oval_cyl((0, 1.66, 0), X(.17), X(.13), .025, 1.0), .004),        # brass collar band
                                       sh(oval_cyl((0, 1.1, 0), X(.18), X(.14), .03, 1.0), .004)])          # brass belt
    # furnace window + grille, smokestacks, brass bits (old pieces, lifted to the new chest)
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["slot"] in ("eye", "dark") and s["kind"] != "sphere" or (s["slot"] == "metal" and s["kind"] in ("box", "cyl") and s["y"] > .3) or (s["slot"] == "metal" and s["kind"] == "box"), lift=.28))
    add_groups(m, "torso", "segM", bp("torso", lambda s: s["slot"] == "cloth" and s["kind"] == "cone", lift=.28))
    # arms: layered spiked pauldrons, rerebrace, couter, vambrace, gauntlet
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        pa = [sh(E((s * X(.27), 1.67, 0), (X(.13), .095, X(.125))), .012)]
        for i, (y, r) in enumerate(((1.6, .12), (1.55, .11), (1.505, .1))):
            pa.append(sh(E((s * X(.29), y, 0), (X(r), .035, X(r) * 1.05), (0, 0, -s * .3)), .004))
        pa += [sh(claw((s * X(.27), 1.74, 0), (s * X(.3), 1.9, -.02), .04), .008),
               sh(claw((s * X(.33), 1.71, X(-.07)), (s * X(.4), 1.84, X(-.14)), .03), .008),
               sh(claw((s * X(.33), 1.71, X(.07)), (s * X(.4), 1.84, X(.14)), .03), .008),
               sh(cone((s * X(.27), 1.56, 0), (x, 1.36, -.01), .088, .076), .006),
               sh(E((x, 1.33, .006), (.082, .075, .085)), .006),
               sh(claw((x, 1.33, .07), (x, 1.31, .15), .03), .004)]
        pa += [rivet((s * X(.38), 1.67, z)) for z in (X(-.06), X(.06))]
        add(m, part, "segM", "skin", pa)
        add(m, part, "segM", "cloth", [sh(E((s * X(.27), 1.645, 0), (X(.135), .02, X(.13))), .004)])         # brass rim
        add(m, part, "segL", "skin", [sh(cone((x, 1.34, -.01), (x, 1.08, -.04), .078, .066), .006),
                                       sh(oval_cyl((x, 1.04, -.045), .075, .07, .1, 1.25), .006),
                                       sh(E((x, .98, -.06), (.05, .07, .065)), .006)])
        add(m, part, "segL", "cloth", [sh(oval_cyl((x, 1.1, -.04), .08, .072, .025, 1.0), .004)])          # brass cuff
    # the hammer: handle, head, grip ring, spikes (all with the hand)
    hammer = bp("armR", lambda s: s["slot"] == "wood" or (s["y"] < -.45 and s["slot"] in ("metal", "cloth")))
    add_groups(m, "armR", "segL", hammer)
    # legs: cuisses, knee cops, greaves, boots
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segM", "skin", [sh(cone((x, .72, 0), (x, .4, -.045), .118, .09), .006),
                                       sh(E((x, .385, -.06), (.085, .085, .07)), .006),
                                       sh(claw((x, .39, -.13), (x, .41, -.2), .025), .004)])
        add(m, part, "segL", "skin", [sh(cone((x, .4, -.046), (x, .1, .02), .088, .07), .006),
                                       sh(E((x, .05, -.02), (.07, .05, .12)), .008),
                                       sh(E((x, .05, .05), (.06, .05, .05)), .008)])
        add(m, part, "segL", "cloth", [sh(oval_cyl((x, .14, .0), .08, .078, .025, 1.0), .004)])
    # head: closed bucket helm, glowing visor slit, breathing grille, brass crown band, brass horns (old)
    hm = [sh(CYL((0, 1.93, 0), X(.15), .3, top=.92), .015), sh(E((0, 2.075, 0), (X(.14), .055, X(.14))), .02),
          sh(C((0, 2.1, X(-.15)), (0, 1.8, X(-.16)), .012), .008), cut(BOX((0, 1.93, X(-.16)), (X(.2), .02, .08)), .004),
          cut(CYL((0, 1.9, 0), X(.135), .28, top=.92), .01)]
    for i in range(5):
        hm.append(sh(BOX((X((i - 2) * .035), 1.84, X(-.152)), (.012, .07, .02)), .002))                      # grille bars
    add(m, "head", "segM", "skin", hm)
    add(m, "head", "segM", "eye", [sh(BOX((0, 1.93, X(-.13)), (X(.17), .012, .02)), .003)])                     # glowing visor
    add(m, "head", "segM", "dark", [sh(CYL((0, 1.9, 0), X(.13), .26, top=.92), .01)])                          # dark inside
    add(m, "head", "segM", "cloth", [sh(CYL((0, 2.05, 0), X(.153), .025, top=1), .004)])
    add_groups(m, "head", "segM", bp("head", lambda s: s["slot"] == "cloth" and abs(s["x"]) > .15))
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
