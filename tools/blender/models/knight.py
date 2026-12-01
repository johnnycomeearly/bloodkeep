"""KNIGHT (from scratch): a rotting undead body under a full suit of new plate armour that breaks off piece
by piece. Body = type "knight", armour = type "knight_armor" (same parts and hinges). Sword (left hand) and
crossbow (right hand) are rebuilt crisp exactly where the attack animations expect them.
    python tools/blender/models/knight.py <out.json>"""
import sys, math
from kit import *

T = "knight"
k = SK[T]["bulk"] / .9

def skull_head(seg, k):
    """bare undead skull with rags of skin (seen once the helmet is knocked off)"""
    skin, bone, dark, eye = [], [], [], []
    X = lambda v: v * k
    if seg == "segM":
        bone += [sh(E((0, 1.962, X(.02)), (X(.1), .105, X(.118))), .03),          # cranium
                 sh(E((0, 1.915, X(-.055)), (X(.084), .075, X(.066))), .03),       # face
                 sh(C((X(-.056), 1.948, X(-.1)), (X(.056), 1.948, X(-.1)), .015), .02),
                 sh(E((0, 1.828, X(-.07)), (X(.056), .032, X(.05))), .02)]         # upper jaw
        for sx in (-1, 1):
            bone.append(sh(E((sx * X(.064), 1.886, X(-.08)), (X(.026), .016, X(.026))), .015))   # cheekbones
        c, d, e = eye_pair(X(.037), 1.915, X(-.106), .010, True, k)
        bone += c; dark += d; eye += e
        bone.append(cut(E((0, 1.862, X(-.122)), (X(.017), .021, X(.02))), .006))                 # nose hole
        dark.append(sh(E((0, 1.865, X(-.112)), (X(.012), .014, X(.01))), .004))
        skin += [Noisy(E((X(.04), 1.99, X(.03)), (X(.07), .06, X(.09))), .02, amp=.012, freq=28, seed=7),  # rags of dead skin
                 Noisy(E((X(-.06), 1.9, X(.06)), (X(.05), .07, X(.06))), .02, amp=.012, freq=28, seed=8)]
        bone += teeth_row(8, 1.816, 1.794, X(-.106), X(.068), .0055)
        bone += neck_stub(k, .04)
    else:
        for sx in (-1, 1):
            bone += chainS([(sx * X(.054), 1.815, X(-.02)), (sx * X(.047), 1.772, X(-.055)), (sx * X(.02), 1.754, X(-.087))], .015, .013, .02)
        bone.append(sh(E((0, 1.756, X(-.087)), (X(.028), .019, X(.02))), .015))
        bone += teeth_row(7, 1.78, 1.798, X(-.098), X(.058), .005, spread=0)
    return {"skin": skin, "bone": bone, "dark": dark, "eye": eye}

def body():
    m = new_model()
    human_body(m, k=k, muscle=0, gaunt=.8, upper=.03, fore=.025, thigh=.05, shin=.03, claws=0, foot="human")
    # under-padding (dark gambeson) where armour plates meet
    add(m, "torso", "segM", "dark", [sh(E((0, 1.47, 0), (.17 * k, .2, .118 * k)), .03), sh(E((0, 1.0, 0), (.13 * k, .25, .09 * k)), .04)])
    # red tabard: front and back panels hanging from the belt, torn hems
    for z, ry in ((-.13, 0), (.13, math.pi)):
        add(m, "torso", "segM", "cloth", [Noisy(BOX((0, .78, z * k), (.27 * k, .5, .014), (.04 if z < 0 else -.04, 0, 0)), .008, amp=.01, freq=18, seed=3 if z < 0 else 4)])
    for seg in ("segM", "segL"):
        for part, g in skull_head(seg, k).items():
            add(m, "head", seg, part, g)
    # weapons, exactly where the old ones were
    bp = BP["weapons"]
    for part, wname in (("armL", "KNIGHT_SWORD"), ("armR", "KNIGHT_CROSSBOW")):
        groups = from_blueprint(bp[wname], T, part)
        main, low = split_by_hinge(groups, part, ELBOW_Y)
        add_groups(m, part, "segL", {**{s: v for s, v in low.items()}})
        add_groups(m, part, "segM", main)
    return m

def armour():
    a = new_model()
    X = lambda v: v * k
    rivets = lambda pts: [sh(E(p, (.008, .008, .008)), .003) for p in pts]
    # --- torso: breastplate with a centre ridge, backplate, gorget, banded skirt (faulds) ---
    def oval_cyl(c, rx, rz, h, top):
        return {"kind": "cyl", "x": c[0], "y": c[1], "z": c[2], "sx": 2 * rx, "sy": h, "sz": 2 * rz, "rx": 0, "ry": 0, "rz": 0, "topScale": top}
    t = [sh(oval_cyl((0, 1.4, X(-.005)), X(.15), X(.115), .5, 1.3), .03),               # cuirass: broad chest tapering to the waist
         sh(E((0, 1.5, X(-.07)), (X(.15), .15, X(.09))), .05),                           # rounded chest front
         sh(C((0, 1.64, X(-.155)), (0, 1.2, X(-.13)), .011), .012),                      # centre ridge
         sh(E((0, 1.2, X(-.04)), (X(.15), .07, X(.12))), .025),                          # plackart
         sh(CYL((0, 1.72, 0), X(.085), .07, top=.85), .012)]                             # gorget
    for i in range(4):                                                                   # faulds: banded skirt
        t.append(sh(oval_cyl((0, 1.1 - i * .052, 0), X(.155 + i * .012), X(.118 + i * .01), .05, .95), .006))
    t += rivets([(X(sx * .14), 1.58, X(-.12)) for sx in (-1, 1)] + [(X(sx * .13), 1.2, X(-.13)) for sx in (-1, 1)])
    t.append(cut(oval_cyl((0, 1.38, 0), X(.13), X(.095), .56, 1.3), .01))              # hollow inside (a shell)
    add(a, "torso", "segM", "metal", t)
    for sx in (-1, 1):  # tassets hanging over the thighs
        add(a, "torso", "segM", "metal", [sh(BOX((sx * X(.11), .86, X(-.11)), (X(.12), .14, .012), (.12, 0, sx * .06)), .004)])
    # --- arms ---
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        pa = []
        pa.append(sh(E((s * X(.265), 1.655, 0), (X(.1), .075, X(.1))), .012))         # pauldron dome
        for i, (y, r) in enumerate(((1.6, .098), (1.555, .09), (1.515, .08))):         # overlapping lames below it
            pa.append(sh(E((s * X(.285), y, 0), (X(r) * .95, .03, X(r)), (0, 0, -s * .25)), .004))
        pa.append(sh(BOX((s * X(.29), 1.72, 0), (.012, .07, X(.11)), (0, 0, -s * .35)), .004))   # haute-piece
        pa.append(sh(cone((s * X(.272), 1.58, 0), (x, 1.34, -.008), .066, .056), .006))  # rerebrace
        pa.append(sh(E((x, 1.33, .006), (.062, .058, .064)), .006))                    # couter (elbow cop)
        pa.append(sh(claw((x, 1.33, .05), (x, 1.31, .11), .022), .003))                # elbow spike
        pa += rivets([(s * X(.33), 1.66, X(-.05)), (s * X(.33), 1.66, X(.05))])
        add(a, part, "segM", "metal", pa)
        pl = [sh(cone((x, 1.34, -.008), (x, 1.08, -.038), .058, .046), .006),          # vambrace
              sh(CYL((x, 1.06, -.04), .056, .08, top=1.25), .005),                    # gauntlet cuff
              sh(E((x, 1.0, -.055), (.03, .05, .045)), .006)]                         # back of the hand plate
        for i in range(4):
            z = -.08 + i * .021
            pl.append(sh(cone((x, .97, z), (x, .9, z - .02), .011, .009), .003))      # finger plates
        add(a, part, "segL", "metal", pl)
    # --- legs ---
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(a, part, "segM", "metal", [sh(cone((x, .72, 0), (x, .4, -.044), .08, .062), .006),  # cuisse
                                        sh(E((x, .385, -.058), (.06, .06, .05)), .006),         # poleyn (knee cop)
                                        sh(E((x, .39, -.1), (.045, .03, .01), (0, 0, 0)), .004)])   # knee wing
        add(a, part, "segL", "metal", [sh(cone((x, .4, -.046), (x, .08, .02), .058, .044), .006),   # greave
                                        sh(E((x, .035, -.03), (.046, .034, .09)), .006),        # sabaton
                                        sh(claw((x, .03, -.1), (x, .02, -.16), .02), .004)])     # pointed toe
    # --- helm: a great helm with an eye slit, breaths and a red plume ---
    hm = [sh(CYL((0, 1.93, 0), X(.135), .27, top=.92), .015),
          sh(E((0, 2.065, 0), (X(.125), .05, X(.125))), .02),
          sh(C((0, 2.1, X(-.135)), (0, 1.81, X(-.145)), .01), .008)]                    # nose ridge
    hm.append(cut(BOX((0, 1.915, X(-.14)), (X(.16), .018, .08)), .004))                   # eye slit
    for i in range(5):
        hm.append(cut(E((X(.05 + (i % 3) * .015), 1.86 - (i // 3) * .025, X(-.14)), (.005, .005, .05)), .002))  # breaths
    hm.append(cut(CYL((0, 1.92, 0), X(.122), .25, top=.92), .01))                         # hollow
    add(a, "head", "segM", "metal", hm)
    add(a, "head", "segM", "cloth", [Noisy(E((0, 2.12, X(.02)), (X(.03), .06, X(.12))), .02, amp=.012, freq=20, seed=12)])  # plume
    return a

if __name__ == "__main__":
    dst = sys.argv[1]
    build(T, body(), dst)
    build("knight_armor", armour(), dst)
