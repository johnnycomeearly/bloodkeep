"""CRAWLER: something that runs on its hands: starved, long in the arm, its back split open along the spine, a crocodile's jaws on a human skull, no eyes left but two sparks."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("crawler", .88); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_pale", bone="foe_bone", dark="foe_black", cloth="foe_shroud", eye="foe_glow_red", metal="foe_iron", wood="wood", raw="foe_flayed"); F.reps = dict(raw=2.4); F.rep = 1.6
def paint(part, mat, v, n):
    if mat != "skin": return np.ones(3)
    c = np.ones(3) * np.array([.80, .74, .72])
    if part == "torso": t = smooth(.16, .07, np.abs(v[:, 0])) * smooth(.02, .07, v[:, 2]) * smooth(.85, .98, v[:, 1]); return c * (1 - t[:, None] * np.array([.40, .85, .85]))
    if part.startswith("arm"): return c * (1 - smooth(1.12, .95, v[:, 1])[:, None] * np.array([.45, .80, .80]))
    return c * blood(v, (0, 1.80, -.22), (.06, .05, .12), 1) if part == "head" else c
F.paint = paint
torso_shapes(F, m=.12, g=1.0, ribs=1.0, waist=.60, chest=.95); arm_shapes(F, m=.10, thin=.78); add_hand(F, "spread", 1.30, .85, 1.9, .85, long=1.25); leg_shapes(F, m=.10, thin=.80, foot="claw", toes=4, claws=1.7, size=1.1)
cut = [E((0, 1.33, X(.150)), (X(.052), .33, X(.062)), k=.010, op="-")]; F.skin["torso"] += cut + [rough(.0014, 60, 3)]
s = [M((-.010, 1.925, -.085), (-.062, 1.935, -.050), .010, .011, (0, .3, -1), .008), E((-.031, 1.898, -.088), (.017, .013, .024), k=.005, op="-"), L((-.040, 1.850, -.06), (-.021, 1.838, -.235), .013, .009, .01), E((-.010, 1.862, -.232), (.005, .006, .012), k=.003, op="-"), E((-.070, 1.92, -.02), (.012, .026, .03), k=.012, op="-"), L((-.03, 1.71, -.02), (-.054, 1.85, .04), .011, .012, .010)]
F.skin["head"] = [E((0, 1.945, .025), (.068, .072, .100), k=.02), E((0, 1.885, -.040), (.052, .046, .070), k=.025), L((0, 1.865, -.06), (0, 1.848, -.225), .036, .021, .02), L((0, 1.70, .01), (0, 1.86, .035), .036, .042, .03)] + s + flipx(s) + [E((0, 1.818, -.150), (.032, .016, .120), k=.004, op="-"), rough(.0011, 80, 6)]
j = [L((-.056, 1.830, .0), (-.044, 1.775, -.050), .014, .013, .012), L((-.044, 1.775, -.050), (-.013, 1.765, -.230), .0125, .0105, .010)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.766, -.232), (.017, .012, .016), k=.01), E((0, 1.770, -.10), (.030, .008, .085), k=.01)]
F.body(); F.solid("head|main", "dark", [E((-.031, 1.898, -.076), (.016, .012, .012), k=0), E((.031, 1.898, -.076), (.016, .012, .012), k=0)], 90, .0035); F.solid("head|main", "raw", [E((0, 1.824, -.120), (.034, .008, .105), k=0)], 100, .005); eyes(F, (-.031, 1.898, -.087), .0070)
g = np.random.default_rng(4)
for s_ in (-1, 1):
    for i in range(11): z = -.236 + i * .017; x = s_ * (.017 + .022 * i / 10); l = g.uniform(.016, .030) * (1.5 if i in (1, 4) else 1); F.give("head|main", "bone", tube([(x, 1.838, z), (x * 1.15, 1.838 - l * .6, z - .004), (x * 1.1, 1.838 - l, z + .003)], .0050, .0005, 5, 3)); l = g.uniform(.015, .028) * (1.4 if i in (2, 5) else 1); z += .008; F.give("head|lower", "bone", tube([(x * .92, 1.772, z), (x * 1.12, 1.772 + l * .6, z - .004), (x * 1.08, 1.772 + l, z + .002)], .0048, .0005, 5, 3))
F.give("head|lower", "raw", tube(bend([(0, 1.780, -.03), (.004, 1.790, -.12), (.010, 1.782, -.225), (.022, 1.735, -.275), (.026, 1.675, -.270), (.018, 1.630, -.285)], 14), .015, .003, 6, 16, .5))
strands(F, "head|main", "dark", *[list(q) for q in F.scatter("head", 18, 3, lambda p, n: (p[:, 1] > 1.92) & (p[:, 2] > .0))], .26, .0055, 6, 4, .9)
# the open back: raw flesh, bare vertebrae, rib ends sticking up, peeled edges
F.solid("torso|main", "raw", [E((0, 1.33, X(.070)), (X(.050), .32, X(.030)), k=0)], 260, .008)
for i in range(13): y = 1.62 - i * .049; z = X(np.interp(y, [.95, 1.1, 1.25, 1.4, 1.55, 1.64], [.085, .095, .106, .116, .108, .085])); F.solid("torso|main", "bone", [E((0, y, z), (X(.022), .017, .018), k=0), L((0, y, z + .008), (0, y - .012, z + .052), .009, .004, .006), L((-.030, y + .004, z), (.030, y + .004, z), .007, .007, .006)], 90, .0055)
for s_ in (-1, 1):
    for i in range(7): y = 1.55 - i * .070; z = X(np.interp(y, [1.1, 1.25, 1.4, 1.55], [.095, .106, .116, .108])); F.give("torso|main", "bone", tube(bend([(s_ * .025, y, z), (s_ * .065, y + .012, z + .040), (s_ * .088, y + .020, z + .098 - .006 * i)], 5), .0095, .0035, 6, 6))
    e = np.linspace(0, 1, 13); hh = ragged(12, .4, 1.0, 5 + s_, .3); cloth(F, "torso|main", "skin", lambda u, v, s_=s_, hh=hh: (s_ * (X(.050) * np.sin(u * math.pi) ** .5 + .004 + v * hh(u) * .050), 1.65 - u * .64, X(np.interp(1.65 - u * .64, [.95, 1.1, 1.25, 1.4, 1.55, 1.64], [.095, .104, .116, .130, .126, .10])) + .030 * v * hh(u) - .004), 12, 3, (1.0, .15), (0, 1.3, 0), .006, inner="raw", dark=1)
hem = ragged(24, .3, .9, 99, .35)
def rag(u, v): a = u * math.tau; t = v * hem(u) * .42; r = 1 + .35 * t + .10 * v * folds(a, 4, (6, 9, 13)); return np.sin(a) * X(.128) * r, .975 - t, .010 - np.cos(a) * X(.104) * r
cloth(F, "torso|main", "cloth", rag, 24, 5, (2.2, .7), (0, .8, 0)); F.give("torso|main", "metal", tube([(math.sin(a) * .066, 1.690 - .02 * math.cos(a), .012 - math.cos(a) * .064) for a in np.linspace(0, math.tau, 17)], .012, sides=6, steps=18))
for i in range(6): p = A3(.006 * (-1) ** i, 1.655 - i * .036, -.075 - .012 * i); F.give("torso|main", "metal", tube([p + rot(0, i * 1.5, 0) @ A3(.012 * math.cos(a), .023 * math.sin(a), 0) for a in np.linspace(0, math.tau, 9)], .0052, sides=5, steps=10))
F.save(sys.argv[sys.argv.index("--") + 1])
