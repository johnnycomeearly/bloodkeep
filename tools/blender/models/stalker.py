"""BONE STALKER (from scratch): a walking skeleton (skull, spine, curved ribs, pelvis, real limb bones with
knobbly joints, finger and toe bones) wrapped in a tattered hooded cloak and rag bindings, violet eyes
glowing deep in the skull. Its forearm blades stay exactly where its attacks expect them.
    python tools/blender/models/stalker.py <out.json>"""
import sys, math
from kit import *

T = "stalker"
k = SK[T]["bulk"] / .9
OLD = BP[T]

def bone_seg(a, b, r):
    """a long bone: shaft plus knobbly ends"""
    return [sh(cone(a, b, r, r * .85), .006), sh(E(a, (r * 1.6, r * 1.5, r * 1.6)), .008), sh(E(b, (r * 1.5, r * 1.4, r * 1.5)), .008)]

def build_model():
    m = new_model()
    X = lambda v: v * k
    B = []
    # --- torso: spine, ribcage, sternum, clavicles, shoulder blades, pelvis ---
    for i in range(16):
        y = 1.71 - i * .062
        B.append(sh(E((0, y, X(.03 if y > 1.3 else .01)), (X(.024), .022, X(.026))), .006))       # vertebrae
        B.append(sh(claw((0, y, X(.05 if y > 1.3 else .03)), (0, y - .02, X(.085 if y > 1.3 else .06)), .01), .003))  # spinous process
    for i in range(7):                                                                      # ribs
        y = 1.6 - i * .045
        for sx in (-1, 1):
            pts = [(sx * X(.02), y, X(.035)), (sx * X(.11), y - .01, X(.04)), (sx * X(.15), y - .035, X(-.03)), (sx * X(.11), y - .07, X(-.095)), (sx * X(.03), y - .09, X(-.11))]
            B += chainS(pts, .0075, .006, .005)
    B += [sh(C((0, 1.62, X(-.11)), (0, 1.34, X(-.115)), .012), .006),                         # sternum
          sh(E((0, .88, X(.01)), (X(.13), .07, X(.07))), .02),                                 # pelvis
          sh(cut(E((0, .9, X(-.02)), (X(.07), .05, X(.08))), .01).sp, .01, "cut")]             # pelvic opening
    for sx in (-1, 1):
        B += [sh(C((sx * X(.02), 1.665, X(-.07)), (sx * X(.19), 1.66, X(-.03)), .011), .006),   # clavicles
              sh(E((sx * X(.1), 1.57, X(.07)), (X(.06), .075, X(.012)), (0, sx * .3, 0)), .008),  # shoulder blades
              sh(E((sx * X(.12), .9, X(-.01)), (X(.06), .05, X(.03)), (0, sx * .4, 0)), .01),     # hip wings
              sh(E((sx * X(.108), .73, 0), (X(.035),) * 3), .01),                               # hip joints
              sh(E((sx * X(.228), 1.62, 0), (X(.035),) * 3), .01)]                              # shoulder joints
    add(m, "torso", "segM", "bone", B)
    # --- tattered robe: hood over the shoulders, wrapped chest bindings, long ragged skirt ---
    cl = [Noisy(E((0, 1.66, X(.02)), (X(.21), .07, X(.14))), .03, amp=.008, freq=20, seed=2)]
    for j in range(7):                                                                       # ragged skirt strips
        a = j / 7 * math.tau
        cl.append(Noisy(BOX((math.sin(a) * X(.14), .78, math.cos(a) * X(.11)), (X(.09), .42, .012), (.1 * math.cos(a), a, 0)), .006, amp=.012, freq=20, seed=20 + j))
    add(m, "torso", "segM", "cloth", cl)
    # --- arms: humerus, radius/ulna, hand bones ---
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        add(m, part, "segM", "bone", bone_seg((s * X(.25), 1.6, 0), (x, 1.34, -.006), .016) + [sh(E((x, 1.33, 0), (.024,) * 3), .008)])
        low = bone_seg((x - s * .006, 1.32, -.006), (x - s * .004, 1.075, -.036), .011) + bone_seg((x + s * .008, 1.32, -.006), (x + s * .008, 1.075, -.04), .009)
        low.append(sh(E((x, 1.05, -.042), (.016, .018, .022)), .006))                        # wrist bones
        for i in range(4):
            z = -.072 + i * .017
            pts = [(x, 1.03, z), (x, .985, z - .006), (x, .95, z - .016), (x, .92, z - .03)]
            low += chainS(pts, .0055, .004, .003)
            low += [sh(E(p, (.0065,) * 3), .003) for p in pts[1:3]]
        add(m, part, "segL", "bone", low)
        add(m, part, "segM", "cloth", [Noisy(cone((s * X(.25), 1.62, 0), (x, 1.45, 0), .05, .04), .01, amp=.008, freq=22, seed=30)])   # sleeve rag
        add(m, part, "segL", "cloth", [Noisy(CYL((x, 1.12, -.03), .03, .1, top=1.1), .006, amp=.005, freq=30, seed=31)])               # wrist binding
        g = from_blueprint([sp for sp in OLD[part] if sp["slot"] in ("metal", "dark") and sp["y"] < -.25], T, part)   # forearm blades
        main, lo = split_by_hinge(g, part, ELBOW_Y)
        add_groups(m, part, "segL", lo); add_groups(m, part, "segM", main)
    # --- legs: femur, tibia/fibula, foot bones ---
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segM", "bone", bone_seg((x, .72, 0), (x, .4, -.044), .019) + [sh(E((x, .385, -.06), (.016, .02, .012)), .005)])
        low = bone_seg((x, .37, -.044), (x, .08, .02), .014) + bone_seg((x + s * .02, .36, -.035), (x + s * .02, .09, .02), .007)
        low += [sh(E((x, .045, .03), (.018, .022, .022)), .008)]                             # heel
        for i in range(4):
            tx = x + (i - 1.5) * .014 * s
            low += chainS([(tx, .04, .0), (tx, .025, -.06), (tx, .015, -.1), (tx, .01, -.125)], .006, .0045, .003)
        add(m, part, "segL", "bone", low)
        add(m, part, "segL", "cloth", [Noisy(CYL((x, .2, -.01), .03, .12, top=1.1), .006, amp=.005, freq=30, seed=40)])     # shin wraps
    # --- head: skull deep inside a ragged hood ---
    hb = [sh(E((0, 1.96, X(.02)), (X(.085), .09, X(.1))), .025), sh(E((0, 1.91, X(-.05)), (X(.07), .065, X(.055))), .025),
          sh(E((0, 1.83, X(-.065)), (X(.048), .028, X(.044))), .02)]
    c, d, e = eye_pair(X(.032), 1.915, X(-.096), .0095, True, k)
    hb += c
    hb.append(cut(E((0, 1.865, X(-.11)), (X(.014), .018, X(.018))), .005))
    hb += teeth_row(8, 1.818, 1.797, X(-.096), X(.056), .0048)
    hb += [sh(C((0, 1.7, X(.02)), (0, 1.82, X(.02)), .02), .01)]
    add(m, "head", "segM", "bone", hb); add(m, "head", "segM", "dark", d); add(m, "head", "segM", "eye", e)
    hood = [Noisy(E((0, 1.97, X(.03)), (X(.13), .14, X(.14))), .02, amp=.006, freq=18, seed=50),
            cut(E((0, 1.92, X(-.07)), (X(.095), .12, X(.12))), .02)]
    for j in range(5):
        a = (j / 4 - .5) * 2.4
        hood.append(Noisy(BOX((math.sin(a) * X(.12), 1.8, math.cos(a) * X(.1)), (X(.08), .14, .012), (0, a, 0)), .006, amp=.01, freq=20, seed=60 + j))
    add(m, "head", "segM", "cloth", hood)
    jaw = []
    for sx in (-1, 1):
        jaw += chainS([(sx * X(.046), 1.815, X(-.02)), (sx * X(.04), 1.775, X(-.055)), (sx * X(.016), 1.758, X(-.084))], .011, .01, .015)
    jaw += teeth_row(7, 1.778, 1.796, X(-.088), X(.048), .0045)
    add(m, "head", "segL", "bone", jaw)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
