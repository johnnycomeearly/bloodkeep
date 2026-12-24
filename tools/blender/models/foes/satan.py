"""SATAN: lord of the pit: great ram's horns, burning eyes, a crown of thorns of iron, crimson hide over a titan's muscle, goat's legs, bat wings and a barbed tail."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("satan", 1.3); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]; P = "metal"
F.slots = dict(skin="foe_crimson", bone="foe_horn", dark="foe_membrane", cloth="foe_fur_black", eye="foe_fire", glow="foe_fire", metal="foe_iron", wood="foe_horn", trim="foe_gold", teeth="foe_bone", hole="foe_black", strap="foe_leather"); F.reps = dict(metal=1.6, trim=2.2, bone=2.2, cloth=1.7, dark=.9); F.rep = 1.25
def paint(part, mat, v, n):
    if mat in (P, "trim"): return grime(v, .5, 14, 2)
    if mat == "skin":
        if part.startswith("arm"): return 1 - smooth(1.20, .92, v[:, 1])[:, None] * np.array([.78, .70, .70])
        if part.startswith("leg"): return 1 - smooth(.75, .45, v[:, 1])[:, None] * np.array([.75, .60, .55])
    return np.ones(3)
F.paint = paint; F.tris.update(torso=8500, head=6000, arm=1900, hand=3000, jaw=1500, leg=1400)
torso_shapes(F, m=1.25, waist=.90, chest=1.08); arm_shapes(F, m=1.20); leg_shapes(F, m=1.15, foot="hoof", nail="bone"); add_hand(F, "claw", 1.62, 1.10, 2.1, .75, long=1.08)
F.skin["torso"] += [rough(.0022, 45, 3), E((0, 1.67, X(.05)), (X(.12), .075, X(.075)), k=.04)]; F.skin["arm"] += [rough(.0018, 50, 4)]
v_ = [chain(bend([(-X(.05), 1.60, -X(.155)), (-X(.10), 1.53, -X(.168)), (-X(.14), 1.55, -X(.140)), (-X(.20), 1.50, -X(.09))], 6), .006, .003, .008), chain(bend([(-X(.04), 1.06, -X(.125)), (-X(.07), 1.14, -X(.120)), (-X(.06), 1.24, -X(.125))], 5), .006, .003, .008)]; F.skin["torso"] += sum([q + flipx(q) for q in v_], [])
h = [E((0, 1.945, .012), (.092, .088, .112), k=.025), E((0, 1.892, -.062), (.072, .060, .070), k=.03), E((0, 1.848, -.092), (.050, .032, .050), k=.02), L((0, 1.70, .02), (0, 1.88, .025), .076, .074, .04)]
s = [M((-.004, 1.918, -.136), (-.090, 1.962, -.070), .015, .022, (0, .6, -1), .007), M((-.020, 1.945, -.118), (-.070, 1.985, -.072), .010, .010, (0, .5, -1), .008), E((-.072, 1.882, -.080), (.026, .015, .032), (0, .5, .3), k=.008), E((-.037, 1.904, -.126), (.024, .013, .022), (0, 0, -.42), k=.005, op="-"), E((-.062, 1.842, -.080), (.018, .026, .034), k=.010, op="-"), L((-.018, 1.868, -.140), (-.050, 1.834, -.112), .007, .008, .007), E((-.012, 1.862, -.156), (.006, .007, .010), k=.003, op="-")] + chain(bend([(-.086, 1.895, .010), (-.145, 1.935, .050), (-.205, 1.985, .085)], 4), .021, .002, .010) + [E((-.128, 1.924, .034), (.010, .034, .007), (0, .4, 1.0), k=.005, op="-")]
F.skin["head"] = h + s + flipx(s) + [L((0, 1.915, -.134), (0, 1.868, -.160), .011, .014, .009), E((0, 1.812, -.110), (.048, .019, .070), k=.005, op="-"), rough(.0014, 70, 6)] + [L((-.018 * q, 1.922, -.146), (-.022 * q, 1.952, -.136), .0035, .003, .004, "-") for q in (-.4, .4)]
j = [L((-.074, 1.828, -.002), (-.064, 1.760, -.045), .021, .020, .012), L((-.064, 1.760, -.045), (-.022, 1.742, -.142), .020, .021, .012)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.742, -.140), (.030, .022, .022), k=.012), E((0, 1.756, -.080), (.045, .012, .060), k=.012), rough(.0012, 70, 7)]
F.body(); F.solid("head|main", "glow", [E((0, 1.812, -.055), (.044, .012, .055), k=0)], 100, .005); F.solid("head|lower", "glow", [E((0, 1.766, -.085), (.036, .006, .050), k=.004)], 80, .005); F.solid("head|main", "hole", [E((-.037, 1.904, -.110), (.021, .012, .012), k=0), E((.037, 1.904, -.110), (.021, .012, .012), k=0)], 90, .004)
v = ell_cap(A3(-.038, 1.903, -.121), .0135, (1.35, .60, .8), 9, 6); o = np.ones(3); ca, sa = math.cos(-.42), math.sin(-.42); q = v[0] - A3(-.038, 1.903, 0); v = (np.stack([q[:, 0] * ca - q[:, 1] * sa, q[:, 0] * sa + q[:, 1] * ca, q[:, 2]], 1) + A3(-.038, 1.903, 0), *v[1:3]); F.give("head|main", "eye", v, o); F.give("head|main", "eye", mirror((*v, None)) if False else (v[0] * [-1, 1, 1], v[1][:, ::-1], v[2] * [-1, 1, 1]), o)
teeth(F, "head|main", 14, .088, 1.830, -.150, .058, .026, .0062, mat="teeth", seed=3, fang=2.0); teeth(F, "head|lower", 13, .082, 1.757, -.146, .056, .024, .0060, True, mat="teeth", seed=4, fang=1.8)
# ram's horns: ringed, curling back, down, forward and out
for s_ in (-1, 1):
    pts = [];
    for t in np.linspace(0, 1, 26): a = 1.05 - t * 6.6; r = .185 * (1 - .42 * t); pts.append((s_ * (.080 + .060 * min(1, t * 6) + .235 * t ** 1.4), 1.945 + math.sin(a) * r * .92 - .10 * t + .010, .100 - math.cos(a) * r))
    F.give("head|main", "bone", tube(pts, .066, .004, 10, 60, 1, lambda t: (1 + .085 * math.sin(t * 150)) * (1 - .15 * t))); F.give("head|main", "bone", tube([(s_ * .040, 1.990, -.080), (s_ * .052, 2.060, -.105), (s_ * .050, 2.130, -.085)], .020, .001, 7, 7))
    F.give("head|main", "trim", tube([pts[2], pts[3]], .072, .071, 10, 2)); F.give("head|main", "trim", tube([pts[9], pts[10]], .062, .061, 10, 2))
F.give("head|main", P, lathe([(1.968, .094, .118, .108), (1.988, .092, .112, .106)], 22, c=(0, .010), thick=.010))
for i in range(12): a = i * math.tau / 12; d = A3(math.sin(a), 0, -math.cos(a)); q = A3(d[0] * .094, 1.980, .010 + d[2] * .112); F.give("head|main", P, tube([q, q + d * .040 + A3(0, .035, 0), q + d * .035 + A3(0, .085, 0)], .010, .001, 5, 5))
g = np.random.default_rng(6); R0 = [(x, 1.735 + abs(x) * .4, -.140 + abs(x) * .6) for x in np.linspace(-.032, .032, 13)] + [(x, 1.750, -.105) for x in np.linspace(-.04, .04, 9)]; strands(F, "head|lower", "cloth", R0, [(0, -1, -.25)] * len(R0), .19, .0125, 7, 5, .35, spread=.10); pr, nr = F.scatter("head", 46, 5, lambda p, n: (p[:, 1] > 1.93) & (p[:, 2] > .02)); strands(F, "head|main", "cloth", pr, [n + A3(0, .2, .6) for n in nr], .42, .014, 9, 5, .8, spread=.15, sides=5)
# goat legs in thick fur
fl = lambda p, n: (p[0] * .3, -1, .20); keep = lambda p, n: (p[:, 1] < .66)
fur(F, "legmain", "leg|main", 260, .135, .022, "cloth", fl, .30, True, seed=8, keep=keep); fur(F, "leglower", "leg|lower", 230, .115, .020, "cloth", fl, .32, True, seed=9, keep=lambda p, n: p[:, 1] > .095)
# iron: collar, one spiked pauldron each side, bracers, belt with a skull, war skirt
F.give("torso|main", P, lathe([(1.610, X(.185), X(.125), X(.110)), (1.665, X(.150), X(.105), X(.105)), (1.725, X(.105), X(.086), X(.096))], 24, c=(0, X(.012)), keel=.012, thick=.012)); F.give("torso|main", "trim", lathe([(1.600, X(.192), X(.131), X(.115)), (1.620, X(.187), X(.128), X(.112))], 24, c=(0, X(.012)), keel=.012))
F.give("torso|main", "eye", ell_cap(A3(0, 1.625, -X(.128)), .027, (.85, 1.3, .6), 8, 6)[:3], o); sh = A3(-X(.272), 1.620, 0); Rs = rot(0, 0, .35)
for i in range(3): r = X(.106 - .008 * i); y = .050 - i * .054; F.both("arm|main", P, lathe([(y - .050, r * 1.12, r * 1.14, r * 1.14), (y - .012, r, r * 1.05, r * 1.05), (y + .024, r * .78, r * .84, r * .84)] + ([(y + .052, r * .34, r * .38, r * .38), (y + .062, r * .04, r * .04, r * .04)] if i == 0 else []), 16, R=Rs, at=sh, thick=.011), box=True); F.both("arm|main", "trim", lathe([(y - .054, r * 1.15, r * 1.17, r * 1.17), (y - .040, r * 1.12, r * 1.14, r * 1.14)], 16, R=Rs, at=sh), box=True)
for a, l in ((-.9, .10), (-.3, .16), (.3, .16), (.9, .10)): F.both("arm|main", "bone", tube([sh + Rs @ A3(-.080, .055, a * .10), sh + Rs @ A3(-.115 - l * .3, .06 + l * .6, a * .13), sh + Rs @ A3(-.105 - l * .4, .07 + l * 1.35, a * .15)], .028, .001, 7, 7), box=True)
F.both("arm|lower", P, lathe([(1.095, X(.043), X(.043), X(.043)), (1.18, X(.051), X(.051), X(.051)), (1.275, X(.062), X(.062), X(.060))], 16, c=(ax, -.018), thick=.011), box=True)
for y, r in ((1.103, .047), (1.268, .066)): F.both("arm|lower", "trim", lathe([(y - .009, X(r), X(r), X(r)), (y + .009, X(r), X(r), X(r))], 16, c=(ax, -.018)), box=True)
for i in range(3): F.both("arm|lower", "bone", tube([(ax - X(.045), 1.135 + i * .050, -.005), (ax - X(.080), 1.150 + i * .050, .010), (ax - X(.100), 1.190 + i * .050, .020)], .016, .001, 6, 5), box=True)
F.both("arm|lower", "bone", tube([(ax, 1.300, X(.03)), (ax - .01, 1.31, X(.085)), (ax - .012, 1.36, X(.130))], .021, .001, 6, 7), box=True)
F.give("torso|main", "strap", lathe([(.965, X(.158), X(.130), X(.122)), (1.030, X(.152), X(.126), X(.118))], 24, c=(0, X(.012)), thick=.012)); mini_skull(F, "torso|main", "teeth", "eye", (0, .985, -X(.135)), rot(.1, 0, 0), .72, tris=900)
for a in np.linspace(.75, math.tau - .75, 9): d = A3(math.sin(a), 0, -math.cos(a)); F.give("torso|main", "trim", rivet((d[0] * X(.160), .998, X(.012) + d[2] * X(.128)), d, .016))
hem = ragged(40, .50, 1.0, 111, .25)
def skirt(u, v): a = u * math.tau; t = v * hem(u) * .66 * (.62 + .38 * np.abs(np.cos(a)) ** 2); r = 1 + .32 * t; return np.sin(a) * X(.154) * r, .985 - t, X(.012) - np.cos(a) * X(.126) * r * (1 + .07 * np.sin(a * 9))
cloth(F, "torso|main", "strap", skirt, 40, 7, (2.4, 1.3), (0, .8, 0), .010)
for i in range(9): y = 1.72 - i * .085; q = 1 - abs(i - 2.5) / 10; z = X(np.interp(y, [.95, 1.1, 1.25, 1.4, 1.55, 1.64, 1.76], [.105, .108, .122, .140, .150, .145, .115])); F.give("torso|main", "bone", tube([(0, y, z - .02), (0, y + .015, z + .050 * q), (0, y + .06 * q, z + .105 * q)], .024 * q, .001, 6, 6, 1.3))
# wings folded back, tail with a barb
bat_wing(F, "torso|main", "bone", "dark", (-X(.13), 1.46, X(.120)), (-.48, 1.72, .42), (-.70, 2.18, .52), [(-1.36, 2.02, .92), (-1.40, 1.45, 1.06), (-1.16, .92, 1.02), (-.74, .62, .84)], [[(-.46, 1.25, .50), (-.38, .78, .48)], [(-X(.12), 1.22, X(.14)), (-X(.10), .98, X(.12))]], r=.046, holes=(1, 2), hook=1.5, nv=11)
T = bend([(0, .92, X(.10)), (.02, .80, .34), (.08, .55, .52), (.05, .28, .70), (-.10, .20, .92), (-.20, .42, 1.10), (-.16, .66, 1.18)], 24); F.give("torso|main", "skin", tube(T, .050, .011, 8, 34, 1, lambda t: 1 + .04 * math.sin(t * 120))); e = T[-1]; d = T[-1] - T[-2]; d /= np.linalg.norm(d); F.give("torso|main", "bone", blade([e - d * .01, e + d * .035, e + d * .07, e + d * .19], [.012, .075, .055, .001], .016, (1, 0, .3)))
for i in range(4, 20, 2): d = T[i + 1] - T[i - 1]; d /= np.linalg.norm(d); u = A3(0, 1, 0) - d * d[1]; u /= np.linalg.norm(u); F.give("torso|main", "bone", tube([T[i], T[i] + u * .070 + d * .03], .015, .001, 5, 2))
F.save(sys.argv[sys.argv.index("--") + 1])
