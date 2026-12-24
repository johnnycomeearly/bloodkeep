"""HORROR OWL: a man-sized owl: two burning discs of eyes, hooked beak, barred breast, legs in feather trousers with hooked talons."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("owl", .9); k = 1; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_leather", bone="foe_horn", dark="foe_black", cloth="foe_leather", eye="foe_glow_yellow", metal="foe_iron", wood="foe_feather_dark", pale="foe_feather_pale", gum="foe_flayed"); F.reps = dict(bone=3)
def paint(part, mat, v, n): return np.ones(3) * np.array([1, .92, .85])
F.paint = paint; F.tris.update(torso=2000, head=2200, arm=700, leg=800); W = "wood"
torso_shapes(F, m=.55, belly=.45, waist=1.0, chest=1.05); arm_shapes(F, m=.18, thin=.9); add_hand(F, "claw", 1.35, .85, 2.1, .75, long=1.10, fingers=3); leg_shapes(F, m=.5, foot="claw", toes=3, claws=2.2, size=1.25)
F.skin["head"] = [E((0, 1.930, .015), (.112, .098, .105), k=.02), E((-.048, 1.915, -.075), (.060, .066, .030), (0, .25, 0), k=.02), E((.048, 1.915, -.075), (.060, .066, .030), (0, -.25, 0), k=.02), L((0, 1.70, .02), (0, 1.88, .02), .075, .085, .04), E((-.046, 1.922, -.112), (.034, .034, .020), k=.008, op="-"), E((.046, 1.922, -.112), (.034, .034, .020), k=.008, op="-")] + flipx([M((-.004, 1.935, -.108), (-.085, 1.985, -.070), .013, .014, (0, .6, -1), .008)])+[M((-.004, 1.935, -.108), (-.085, 1.985, -.070), .013, .014, (0, .6, -1), .008)]
F.skin["jaw"] = [E((0, 1.826, -.070), (.026, .016, .035), k=.01), E((0, 1.815, -.030), (.040, .022, .035), k=.015)]
F.body()
# eyes like lamps, black pupils, beak
for s_ in (-1, 1): v = ell_cap(A3(s_ * .046, 1.921, -.088), .0285, (1, 1, .75), 12, 7); F.give("head|main", "eye", v, np.ones((len(v[0]), 3))); F.give("head|main", "dark", ell_cap(A3(s_ * .044, 1.920, -.104), .0135, (1, 1, .60), 8, 5)[:3])
F.give("head|main", "bone", tube(bend([(0, 1.905, -.085), (0, 1.893, -.140), (0, 1.858, -.170), (0, 1.812, -.158)], 8), .026, .001, 7, 12, .75)); F.give("head|lower", "bone", tube(bend([(0, 1.846, -.060), (0, 1.836, -.110), (0, 1.832, -.138)], 5), .019, .002, 7, 6, .7)); F.solid("head|lower", "gum", [E((0, 1.850, -.080), (.012, .005, .040), k=0)], 60, .004)
# face discs: feathers raying out from each eye; horn tufts
for s_ in (-1, 1):
    c = A3(s_ * .046, 1.920, -.098); l = []
    for r0, r1, z, nn in ((.030, .094, -.004, 22), (.055, .118, .014, 24)):
        for i in range(nn): a = i * math.tau / nn; d = A3(math.cos(a), math.sin(a), 0); q = 1 if d[0] * s_ > -.35 else .55; l.append((c + d * r0 + A3(0, 0, z), c + d * r1 * q + A3(0, 0, z + .030 * q), .0145, (0, 0, -1), -.15, 5, 3))
    feathers(F, "head|main", "pale", l, seed=4 + s_, tone=1); l = [(A3(s_ * .070, 1.985, -.045 + .014 * i), A3(s_ * (.125 + .014 * i), 2.150 - .030 * i, -.02 + .030 * i), .019, (s_ * .6, .2, -1 + .5 * i), .10) for i in range(5)]; feathers(F, "head|main", W, l, seed=9)
down = lambda p, n: (p[0] * .5, -1, .04)
coat(F, "head", "head|main", W, 230, .070, .017, lambda p, n: (p[0], -.8, .8), keep=lambda p, n: p[:, 2] > -.055, seed=2); coat(F, "torso", "torso|main", W, 330, .120, .027, down, keep=lambda p, n: (n[:, 2] > -.25) | (p[:, 1] > 1.60), seed=3); coat(F, "torso", "torso|main", "pale", 230, .115, .026, down, keep=lambda p, n: (n[:, 2] < -.05) & (p[:, 1] < 1.66), seed=4)
coat(F, "armmain", "arm|main", W, 90, .105, .022, (0, -1, .1), True, seed=5); coat(F, "armlower", "arm|lower", W, 60, .100, .020, (0, -1, .3), True, seed=6, keep=lambda p, n: p[:, 1] > 1.13); coat(F, "legmain", "leg|main", "pale", 130, .120, .026, (0, -1, .05), True, seed=7); coat(F, "leglower", "leg|lower", "pale", 60, .085, .019, (0, -1, .1), True, seed=8, keep=lambda p, n: p[:, 1] > .22)
l = [(A3((i - 3) * .030, .93, .105), A3((i - 3) * .085, .50 - .03 * (3 - abs(i - 3)), .36), .046, (0, .5, 1), .05) for i in range(7)]; feathers(F, "torso|main", W, l, seed=12)
bird_wing(F, W, (-.12, 1.47, .13), (-.72, 1.74, .30), (-1.30, 1.80, .33), 9, .66, .52, (0, -1, .10), cov="pale" if False else W)
F.save(sys.argv[sys.argv.index("--") + 1])
