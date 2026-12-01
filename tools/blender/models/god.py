"""GOD (Blender): a very human, androgynous figure seated on the throne: soft, calm face (no beard), long
flowing hair, a long white robe with wide sleeves, a red sash across the chest and round the waist, bare
hands resting on the armrests, bare feet. Human size, feet at the origin, facing -z (the game turns it).
    python tools/blender/models/god.py <out.json>
Writes keys god|body|main|<slot> with slots: skin, robe, hair, sash, eye, dark."""
import sys, json
from kit import *

def head():
    skin, hair, eye, dark = [], [], [], []
    hx, hy, hz = 0, 1.55, .03
    skin += [sh(E((hx, hy + .02, hz + .01), (.088, .108, .1)), .03),            # cranium
             sh(E((hx, hy - .045, hz - .035), (.07, .075, .068)), .03),        # lower face
             sh(E((hx, hy - .1, hz - .05), (.04, .03, .035)), .02),            # soft chin
             sh(C((hx, hy + .025, hz - .08), (hx, hy - .03, hz - .102), .011), .012),  # nose bridge
             sh(E((hx, hy - .035, hz - .1), (.014, .012, .014)), .008),        # nose tip
             sh(C((0, 1.38, .02), (0, 1.5, .03), .045), .03)]                  # neck
    for sx in (-1, 1):
        skin += [sh(E((sx * .052, hy - .02, hz - .06), (.026, .02, .025)), .015),   # cheeks
                 sh(E((sx * .085, hy - .005, hz + .01), (.01, .022, .016)), .008)]  # ears (mostly under hair)
        skin.append(cut(E((sx * .033, hy + .006, hz - .085), (.016, .011, .014)), .008))    # gentle eye sockets
        eye.append(sh(E((sx * .033, hy + .006, hz - .082), (.0095, .006, .006)), .003))     # eyes
        dark.append(sh(C((sx * .018, hy + .03, hz - .088), (sx * .05, hy + .028, hz - .08), .0035), .003))  # brows
    dark.append(sh(E((0, hy - .068, hz - .094), (.018, .0035, .006)), .003))   # closed calm lips line
    skin.append(sh(E((0, hy - .068, hz - .092), (.02, .007, .009)), .005))     # lips
    # long hair: a cap over the skull, falling down the back and in front over both shoulders
    hair.append(sh(E((hx, hy + .04, hz + .025), (.097, .1, .108)), .02))
    hair.append(cut(E((hx, hy - .02, hz - .07), (.075, .1, .07)), .02))          # face left open
    for k in range(13):
        a = -1.25 + k * (2.5 / 12)
        x0, z0 = math.sin(a) * .085, .02 + math.cos(a) * .085
        front = abs(a) > 1.0
        pts = [(x0, hy + .03, z0), (x0 * 1.15, hy - .1, z0 + (.0 if front else .02)), (x0 * 1.3, 1.36, z0 + (-.03 if front else .04)),
               (x0 * 1.35, 1.2, z0 + (-.06 if front else .05)), (x0 * 1.3, 1.05, z0 + (-.07 if front else .045))]
        hair += chainS(pts, .022, .012, .012)
    return skin, hair, eye, dark

def build_model():
    skin, robe, sash, hair, eye, dark = [], [], [], [], [], []
    s, h, e, d = head()
    skin += s; hair += h; eye += e; dark += d
    # ---- seated body under the robe (robe shapes enclose it) ----
    robe += [sh(E((0, 1.13, .05), (.17, .22, .11)), .05),                       # chest
             sh(E((0, 1.3, .06), (.2, .07, .1)), .05),                          # shoulders
             sh(E((0, .9, .05), (.16, .12, .12)), .05),                         # waist
             sh(E((0, .6, .02), (.2, .1, .17)), .05),                           # hips on the seat
             sh(E((0, 1.37, .05), (.105, .07, .095)), .04)]                     # high soft collar round the neck
    for sx in (-1, 1):
        robe += [sh(cone((sx * .1, .6, .02), (sx * .11, .58, -.38), .1, .085), .05),      # thigh (lap)
                 sh(E((sx * .11, .57, -.38), (.075, .07, .07)), .04),                     # knee
                 sh(cone((sx * .11, .55, -.4), (sx * .12, .14, -.43), .07, .085), .04)]   # shin (robe falls straight)
    # ONE piece from the knees to the floor: a solid skirt joining both legs (no gap between them), front to back
    robe.append(sh(BOX((0, .3, -.33), (.44, .56, .24)), .06))
    robe.append(sh(E((0, .56, -.33), (.24, .06, .13)), .05))                     # lap joining the knees
    # the robe hangs from the knees to the floor in a long front drape with folds, and pools at the feet
    robe.append(Noisy(BOX((0, .3, -.42), (.42, .55, .06), (.0, 0, 0)), .04, amp=.008, freq=14, seed=3))
    for j in range(5):
        x = (j - 2) * .085
        robe.append(sh(C((x, .56, -.44), (x * 1.15, .04, -.47), .022), .02))              # deep folds
    robe.append(Noisy(E((0, .03, -.36), (.27, .04, .14)), .03, amp=.008, freq=12, seed=4))  # hem pooling on the floor
    # arms: wide sleeves, forearms resting forward on the armrests, bare hands
    for sx in (-1, 1):
        robe += [sh(E((sx * .2, 1.29, .06), (.07, .065, .07)), .03),
                 sh(cone((sx * .21, 1.27, .06), (sx * .25, 1.0, .05), .06, .055), .03),       # upper arm
                 sh(E((sx * .25, .99, .03), (.06, .06, .06)), .03),                          # elbow
                 sh(cone((sx * .25, .98, .02), (sx * .27, .87, -.2), .056, .09), .03),        # wide bell sleeve
                 cut(cone((sx * .27, .9, -.15), (sx * .275, .86, -.215), .045, .075), .02)]   # open cuff
        hx, hy, hz = sx * .27, .85, -.27
        skin += [sh(cone((sx * .27, .88, -.16), (hx, hy + .005, hz + .03), .028, .024), .02),  # wrist
                 sh(E((hx, hy, hz), (.032, .016, .045)), .015)]                              # back of the hand (palm down)
        for i in range(4):
            fx = hx + (i - 1.5) * .014 * sx
            skin += chainS([(fx, hy - .002, hz - .035), (fx, hy - .01, hz - .065), (fx, hy - .025, hz - .085)], .0075, .006, .004)
        skin += chainS([(hx - sx * .03, hy - .004, hz - .01), (hx - sx * .042, hy - .015, hz - .04)], .008, .0065, .004)   # thumb
        # bare feet peeking out under the hem
        fx = sx * .11
        skin += [sh(E((fx, .035, -.5), (.035, .028, .07)), .02)]
        for i in range(5):
            tx = fx + (i - 2) * .013 * sx
            skin.append(sh(E((tx, .022, -.57 - (.008 if i in (1, 2) else 0)), (.007, .007, .01)), .004))
    # ---- red sash: from the left shoulder across the chest to the right hip, and tied round the waist ----
    pts = [(-.16, 1.31, -.02), (-.08, 1.22, -.12), (.02, 1.1, -.13), (.11, .98, -.11), (.17, .88, -.06)]
    sash += [Shape(sp, .015) for sp in chain(pts, .028, .028)]
    for k in range(32):  # smooth band round the waist
        a = k / 32 * math.tau
        sash.append(sh(E((math.sin(a) * .168, .88, .05 + math.cos(a) * -.132), (.035, .038, .03), (0, a, 0)), .045))
    sash += [Noisy(BOX((.12, .7, -.13), (.06, .32, .015), (.08, 0, -.12)), .01, amp=.005, freq=20, seed=6),   # hanging tails
             Noisy(BOX((.16, .68, -.11), (.05, .27, .015), (.05, 0, .1)), .01, amp=.005, freq=20, seed=7),
             sh(E((.14, .86, -.13), (.04, .035, .03)), .015)]                                                 # the knot
    return {"skin": skin, "robe": robe, "sash": sash, "hair": hair, "eye": eye, "dark": dark}

VOXG = {"skin": .0026, "robe": .0055, "sash": .0034, "hair": .0034, "eye": .002, "dark": .002}

if __name__ == "__main__":
    S.DETAIL.update({"robe": ("MARBLE", .03, .0012), "sash": ("MARBLE", .025, .0008), "hair": ("WOOD", .01, .0012), "skin": ("STUCCI", .02, .0004)})
    S.TRIS_PER_M2 = 16000
    S.MAX_TRIS = 7000
    out = {}
    for slot, shapes in build_model().items():
        surf = surface(shapes, VOXG[slot])
        if surf is None:
            continue
        mesh = S.blender_finish(surf[0], surf[1], slot, len(out))
        out[f"god|body|main|{slot}"] = mesh
        print(slot, len(mesh["f"]) // 3, "tris", flush=True)
    json.dump(out, open(sys.argv[1], "w"))
