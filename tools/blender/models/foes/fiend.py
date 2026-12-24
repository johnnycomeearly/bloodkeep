"""FIEND: a hulking demon burnt to a crust, fire showing through the cracks; great swept horns, a mouth full of fangs, spikes down its back."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("fiend", 1.3); k = F.k / .9; X = lambda v: v * k
F.slots = dict(skin="foe_ember", bone="foe_horn", dark="foe_black", cloth="foe_leather", eye="foe_fire", glow="foe_fire", metal="foe_iron", wood="wood", teeth="foe_bone"); F.reps = dict(bone=2.4, metal=2.0); F.rep = 1.5
def paint(part, mat, v, n):
    if mat == "skin" and part.startswith("arm"): return 1 - smooth(1.15, .95, v[:, 1])[:, None] * np.array([.45, .55, .55])
    return np.ones(3)
F.paint = paint; F.tris.update(torso=6200, head=4200)
torso_shapes(F, m=1.25, waist=.90, chest=1.04); arm_shapes(F, m=1.15); add_hand(F, "claw", 1.62, 1.15, 1.7, .75, at=(0, 1.06, -.03), fingers=3); leg_shapes(F, m=1.05, foot="claw", toes=3, claws=1.6, size=1.15)
F.skin["torso"] += [rough(.0045, 34, 3)] + [E((0, 1.66, X(.060)), (X(.13), .075, X(.075)), k=.04)]; F.skin["arm"] += [rough(.0030, 45, 4)]; F.skin["leg"] += [rough(.0035, 40, 5)]
# head: low, broad, all jaw
h = [E((0, 1.930, .015), (.098, .082, .115), k=.03), E((0, 1.885, -.060), (.082, .058, .072), k=.03), E((0, 1.846, -.095), (.062, .034, .062), k=.022), L((0, 1.70, .03), (0, 1.87, .03), .080, .075, .04)]
s = [M((-.006, 1.922, -.140), (-.092, 1.962, -.070), .017, .024, (0, .6, -1), .008), E((-.076, 1.876, -.082), (.030, .019, .036), (0, .5, .2), k=.010), E((-.038, 1.898, -.128), (.026, .015, .024), (0, 0, -.42), k=.006, op="-"), L((-.020, 1.862, -.146), (-.066, 1.826, -.112), .011, .011, .009), E((-.012, 1.868, -.158), (.0065, .0085, .013), (0, 0, -.3), k=.005, op="-"), L((-.098, 1.90, .01), (-.150, 1.955, .050), .018, .002, .012), E((-.09, 1.985, -.028), (.036, .036, .036), k=.014)]
s += [L((-.010, 1.905 + .011 * i, -.150 + .008 * i), (-.016, 1.955 + .012 * i, -.118 + .02 * i), .0055, .004, .005) for i in range(2)]
F.skin["head"] = h + s + flipx(s) + [E((0, 1.868, -.140), (.022, .016, .024), k=.012), E((0, 1.803, -.105), (.058, .022, .080), k=.006, op="-"), rough(.0026, 60, 6)]
j = [L((-.082, 1.830, .000), (-.074, 1.756, -.050), .026, .023, .015), L((-.074, 1.756, -.050), (-.030, 1.738, -.140), .022, .023, .015), L((-.045, 1.735, -.115), (-.060, 1.715, -.160), .014, .001, .008)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.738, -.135), (.040, .022, .026), k=.015), E((0, 1.752, -.075), (.055, .014, .065), k=.015), rough(.0022, 60, 7)]
F.body(); T = np.ones(3)
F.solid("head|main", "glow", [E((0, 1.806, -.060), (.052, .012, .070), k=.004)], 120, .005); F.solid("head|lower", "glow", [E((0, 1.766, -.085), (.044, .006, .055), k=.004)], 100, .005)
v = ell_cap(A3(-.040, 1.899, -.121), .0165, (1.35, .62, .8), 8, 6); ca, sa = math.cos(-.42), math.sin(-.42); q = v[0] - A3(-.040, 1.899, 0); v = (np.stack([q[:, 0] * ca - q[:, 1] * sa, q[:, 0] * sa + q[:, 1] * ca, q[:, 2]], 1) + A3(-.040, 1.899, 0), *v[1:]); o = np.ones((len(v[0]), 3)); F.give("head|main", "eye", v, o); F.give("head|main", "eye", mirror(v), o)
teeth(F, "head|main", 13, .112, 1.826, -.150, .062, .036, .0085, mat="teeth", seed=3, fang=1.7); teeth(F, "head|lower", 12, .104, 1.752, -.152, .060, .032, .0085, True, mat="teeth", seed=4, fang=1.75)
# horns: thick, ringed, sweeping out, back and up again
for s_ in (-1, 1):
    pts = bend([(s_ * .070, 1.985, -.035), (s_ * .165, 2.030, .015), (s_ * .255, 2.020, .085), (s_ * .300, 2.075, .100), (s_ * .290, 2.200, .035), (s_ * .235, 2.300, -.060)], 14); F.give("head|main", "bone", tube(pts, .052, .003, 9, 34, 1, lambda t: 1 + .075 * math.sin(t * 95) * (1 - t)))
    for (a, b, r) in (((.085, 1.965, -.075), (.120, 2.045, -.125), .020), ((.105, 1.925, .02), (.185, 1.930, .055), .018), ((.050, 2.005, .03), (.075, 2.085, .075), .018)): F.give("head|main", "bone", tube([(s_ * a[0], a[1], a[2]), (s_ * (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + .01, (a[2] + b[2]) / 2 + .01), (s_ * b[0], b[1], b[2])], r, .001, 6, 6))
# spikes: spine, shoulders, elbows, knees
for i in range(9): y = 1.74 - i * .085; q = (1 - abs(i - 2.5) / 9); z = X(np.interp(y, [.95, 1.1, 1.25, 1.4, 1.55, 1.64, 1.76], [.105, .108, .122, .140, .150, .145, .118])); F.give("torso|main", "bone", tube([(0, y, z - .02), (0, y + .02, z + .055 * q), (0, y + .07 * q, z + .125 * q)], .026 * q, .001, 6, 7, 1.3))
for a, b, c, r in (((-.255, 1.655, .02), (-.320, 1.730, .03), (-.345, 1.815, .010), .026), ((-.290, 1.61, .05), (-.360, 1.650, .075), (-.400, 1.725, .070), .022), ((-.215, 1.68, .055), (-.250, 1.76, .080), (-.255, 1.83, .070), .020)): F.both("arm|main", "bone", tube([[X(p[0]), p[1], X(p[2])] for p in (a, b, c)], r * 1.2, .001, 6, 8), box=True)
ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.both("arm|lower", "bone", tube([(ax, 1.300, X(.03)), (ax - .01, 1.31, X(.085)), (ax - .015, 1.355, X(.135))], .022, .001, 6, 7), box=True)
for i in range(3): F.both("arm|lower", "bone", tube([(ax - X(.030), 1.25 - i * .055, X(.012)), (ax - X(.060), 1.262 - i * .055, X(.030)), (ax - X(.080), 1.295 - i * .055, X(.038))], .014 - .002 * i, .001, 6, 5), box=True)
F.both("leg|main", "bone", tube([(lx, .405, -X(.075)), (lx, .43, -X(.105)), (lx - .005, .475, -X(.118))], .020, .001, 6, 6), box=True); F.both("leg|lower", "bone", tube([(lx, .12, X(.045)), (lx, .145, X(.085)), (lx, .20, X(.100))], .018, .001, 6, 6), box=True)
# broken shackles and a rag of hide
def ring(c, r, w, h_, key, both=True): F.both(key, "metal", lathe([(-h_, r * w, r, r), (0, r * w * 1.06, r * 1.06, r * 1.06), (h_, r * w, r, r)], 14, at=c), box=True)
ring((ax, 1.115, -.032), X(.041), 1.0, .020, "arm|lower")
for i in range(4): q = A3(ax - X(.045), 1.095 - i * .036, -.030 + .006 * i); F.both("arm|lower", "metal", tube([q + rot(0, i * 1.5, 0) @ A3(.012 * math.cos(a), .022 * math.sin(a), 0) for a in np.linspace(0, math.tau, 9)], .0052, sides=5, steps=10), box=True)
hem = ragged(34, .30, .62, 31, .3)
def kilt(u, v): a = u * math.tau; t = v * hem(u) * (.60 + .40 * np.abs(np.cos(a)) ** 1.5); r = 1 + .30 * t; return np.sin(a) * X(.156) * r, 1.000 - t + .02 * np.cos(a * 2), X(.012) - np.cos(a) * X(.122) * r * (1 + .06 * np.sin(a * 9))
cloth(F, "torso|main", "cloth", kilt, 34, 6, (2.4, 1.0), (0, .8, 0)); F.give("torso|main", "metal", tube([(math.sin(a) * X(.158), 1.002 + .02 * math.cos(a * 2), X(.012) - math.cos(a) * X(.126)) for a in np.linspace(0, math.tau, 25)], .017, sides=6, steps=44, prof=lambda t: 1 + .22 * math.sin(t * 138)))
F.solid("torso|main", "teeth", [E((0, .985, -X(.128)), (.036, .036, .030), k=0), E((0, .957, -X(.132)), (.022, .020, .020), k=.008), E((-.015, .985, -X(.128) - .026), (.010, .010, .014), k=.002, op="-"), E((.015, .985, -X(.128) - .026), (.010, .010, .014), k=.002, op="-")], 420, .0035)
F.save(sys.argv[sys.argv.index("--") + 1])
