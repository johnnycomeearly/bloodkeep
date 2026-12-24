"""HUSK: a man without skin, still standing: raw muscle, rests of hide, a mouth torn open to the ears, a third eye, iron nails driven in."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("husk", .9); ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_flayed", bone="foe_bone", dark="foe_black", cloth="foe_shroud", eye="foe_glow_red", metal="foe_iron", wood="wood", hide="foe_pale"); F.reps = dict(cloth=1.6, metal=3); F.rep = 1.6
def paint(part, mat, v, n): return np.ones(3) * np.array([1, .86, .82]) if mat == "cloth" else np.ones(3)
F.paint = paint
torso_shapes(F, m=.30, g=.75, ribs=.75, waist=.70, chest=.97); arm_shapes(F, m=.26, thin=.86); add_hand(F, "claw", 1.18, .85, 1.6, .7, long=1.1); leg_shapes(F, m=.28, thin=.88, foot="claw", toes=5, claws=1.0)
F.skin["torso"] += [rough(.0018, 60, 3)]; F.skin["arm"] += [rough(.0014, 70, 4)]; F.skin["leg"] += [rough(.0014, 60, 5)]
s = [M((-.012, 1.930, -.100), (-.068, 1.940, -.060), .011, .012, (0, .3, -1), .008), E((-.055, 1.875, -.068), (.020, .013, .026), (0, .5, .15), k=.008), E((-.032, 1.900, -.108), (.0195, .0185, .028), k=.005, op="-"), E((-.052, 1.828, -.062), (.026, .020, .044), (0, .4, -.30), k=.006, op="-"), L((-.035, 1.985, -.055), (-.045, 2.035, -.062), .013, .002, .008), L((-.03, 1.71, -.03), (-.056, 1.85, .04), .012, .013, .010), E((-.072, 1.925, -.035), (.013, .026, .03), k=.012, op="-")]
F.skin["head"] = [E((0, 1.952, .020), (.076, .082, .097), k=.02), E((0, 1.900, -.040), (.060, .058, .062), k=.025), E((0, 1.845, -.066), (.044, .032, .046), k=.018), L((0, 1.70, .01), (0, 1.86, .03), .040, .046, .03)] + s + flipx(s) + [E((-.007, 1.862, -.112), (.007, .014, .016), (0, 0, -.2), k=.004, op="-"), E((.007, 1.862, -.112), (.007, .014, .016), (0, 0, .2), k=.004, op="-"), E((0, 1.962, -.088), (.011, .021, .018), k=.005, op="-"), E((0, 1.808, -.075), (.046, .020, .062), k=.005, op="-"), rough(.0011, 80, 6)]
j = [L((-.062, 1.825, -.002), (-.054, 1.755, -.030), .013, .014, .012), L((-.054, 1.755, -.030), (-.020, 1.736, -.096), .014, .0145, .012)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.737, -.096), (.026, .017, .017), k=.012), E((0, 1.752, -.055), (.038, .010, .042), k=.012), rough(.0009, 80, 7)]
F.body(); F.solid("head|main", "dark", [E((-.032, 1.900, -.086), (.0185, .0175, .015), k=0), E((.032, 1.900, -.086), (.0185, .0175, .015), k=0), E((0, 1.862, -.094), (.012, .013, .009), k=0), E((0, 1.962, -.074), (.010, .019, .010), k=0), E((0, 1.812, -.045), (.046, .017, .050), k=.004)], 260, .004); F.solid("head|lower", "dark", [E((0, 1.762, -.055), (.034, .006, .038), k=.003)], 80, .004)
eyes(F, (-.032, 1.899, -.101), .0088); v = ell_cap(A3(0, 1.962, -.084), .0095, (.75, 1.35, .7), 8, 6); F.give("head|main", "eye", v[:3], np.ones(3))
teeth(F, "head|main", 17, .104, 1.830, -.108, .070, .021, .0048, seed=1, fang=1.25); teeth(F, "head|lower", 16, .096, 1.755, -.106, .068, .020, .0047, True, seed=2, fang=1.25)
g = np.random.default_rng(7)  # nails driven in along the spine and shoulders
P, N = F.scatter("torso", 16, 8, lambda p, n: (p[:, 1] > 1.30) & (n[:, 2] > -.4))
for p, n in zip(P, N): d = n + g.normal(0, .25, 3); d /= np.linalg.norm(d); F.give("torso|main", "metal", tube([p - d * .02, p + d * .055], .0052, sides=5, steps=2)); F.give("torso|main", "metal", tube([p + d * .052, p + d * .060], .0115, sides=6, steps=2))
P, N = F.scatter("armmain", 4, 5, lambda p, n: n[:, 0] < -.3)
for p, n in zip(P, N): F.both("arm|main", "metal", tube([p - n * .02, p + n * .050], .0052, sides=5, steps=2), box=True); F.both("arm|main", "metal", tube([p + n * .047, p + n * .055], .0115, sides=6, steps=2), box=True)
# hide hanging off in flaps, rags, rope, barbed wire
for x, y, w, l, sd in ((-.10, 1.50, .11, .22, 1), (.09, 1.22, .10, .16, 2), (.05, 1.56, .09, .13, 3)): z = on_skin(F, "torso", x, y)[2]; hh = ragged(6, .5, 1, sd, .3); cloth(F, "torso|main", "hide", lambda u, v, x=x, y=y, w=w, l=l, z=z, hh=hh: (x + (u - .5) * w * (1 - .3 * v), y - v * hh(u) * l, z - .004 - .030 * v + .02 * v * v - .006 * np.sin(u * 7)), 6, 5, (.4, .4), (0, 1.3, 0), .005, inner="skin")
hem = ragged(34, .35, .95, 95, .3)
def rag(u, v): a = u * math.tau; t = v * hem(u) * .50; r = 1 + .30 * t + (.02 + .12 * v) * folds(a, 4, (6, 9, 13)); return np.sin(a) * .135 * r, .985 - t, .010 - np.cos(a) * .108 * r
cloth(F, "torso|main", "cloth", rag, 34, 6, (2.2, .8), (0, .8, 0)); F.give("torso|main", "cloth", tube([(math.sin(a) * .137, .982 + .01 * math.sin(a * 2), .010 - math.cos(a) * .110) for a in np.linspace(0, math.tau, 21)], .013, sides=6, steps=40, prof=lambda t: 1 + .22 * math.sin(t * 150)))
sp = [(math.sin(a) * np.interp(a, [0, 12], [.150, .125]), 1.42 - a * .022, .012 - math.cos(a) * np.interp(a, [0, 12], [.128, .108])) for a in np.linspace(0, 12, 50)]; F.give("torso|main", "metal", tube(sp, .0040, sides=4, steps=60))
for i in range(2, 48, 3): p = A3(*sp[i]); d = p - A3(0, p[1], .012); d /= np.linalg.norm(d); [F.give("torso|main", "metal", tube([p - q * .016, p + q * .016], .0028, .0005, 4, 2)) for q in (d + A3(0, .6, 0), d - A3(0, .6, 0))]
for y, t in ((1.10, 0), (1.14, .5), (1.18, 1), (1.22, .3)): F.both("arm|lower", "cloth", tube([(ax + math.sin(a) * .030, y + .008 * math.sin(a + t), -.022 - math.cos(a) * .030) for a in np.linspace(0, math.tau, 11)], .012, sides=5, steps=14, flat=.45), box=True)
F.save(sys.argv[sys.argv.index("--") + 1])
