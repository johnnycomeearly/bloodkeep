"""ANGEL: a judge, not a comforter: a cracked porcelain face with burning gold eyes, a crown of blades behind the head, gilded armour over torn white robes."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("angel", .94); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]; P = "metal"
F.slots = dict(skin="foe_porcelain", bone="foe_hair_gold", dark="foe_black", cloth="foe_white", eye="foe_glow_gold", glow="foe_glow_gold", metal="foe_gold", wood="foe_feather_white", steel="foe_steel", red="foe_tabard"); F.reps = dict(metal=2, bone=3, cloth=1.4)
def paint(part, mat, v, n):
    if mat == P: return grime(v, .55, 18, 2)
    if mat == "skin" and part == "head": t = np.exp(-((np.abs(np.abs(v[:, 0]) - .030) / .009) ** 2)) * smooth(1.90, 1.885, v[:, 1]) * smooth(1.77, 1.80, v[:, 1]) * (v[:, 2] < -.05); return 1 - t[:, None] * np.array([.55, .88, .90])  # tears of blood
    return np.ones(3)
F.paint = paint; F.tris.update(torso=2600, arm=900, leg=900)
torso_shapes(F, m=.35, waist=.80, chest=.92); arm_shapes(F, m=.30, thin=.88); leg_shapes(F, m=.35, thin=.92, foot="human", claws=0)
grip(F, (ax, .932, -.020), (.25, -1, -.12), (-1, -.25, 0), 1.10, .92, 0, side="R"); add_hand(F, "spread", 1.10, .85, 0, .6, side="L")
s = [M((-.010, 1.925, -.094), (-.058, 1.930, -.066), .008, .007, (0, .3, -1), .010), E((-.048, 1.872, -.068), (.022, .018, .024), k=.018), E((-.030, 1.902, -.100), (.0165, .0080, .013), (0, 0, .10), k=.004, op="-"), L((-.008, 1.838, -.098), (-.020, 1.834, -.090), .0045, .003, .004)]
F.skin["head"] = [E((0, 1.945, .012), (.072, .080, .092), k=.02), E((0, 1.885, -.045), (.056, .062, .058), k=.025), L((0, 1.70, .012), (0, 1.88, .02), .042, .044, .03), L((0, 1.915, -.094), (0, 1.872, -.112), .0068, .0090, .008), E((0, 1.866, -.106), (.0105, .0065, .008), k=.004), L((-.010, 1.840, -.100), (.010, 1.840, -.100), .0045, .0045, .004)] + s + flipx(s)
F.skin["jaw"] = [E((0, 1.812, -.055), (.042, .030, .044), k=.015), E((0, 1.800, -.082), (.017, .015, .014), k=.012), L((-.010, 1.829, -.095), (.010, 1.829, -.095), .0050, .0050, .004)]
F.body(); F.solid("head|main", "dark", [E((-.030, 1.902, -.088), (.015, .008, .010), k=0), E((.030, 1.902, -.088), (.015, .008, .010), k=0)], 100, .003); eyes(F, (-.030, 1.902, -.094), .0082)
# cracks through the mask, light behind them
for pts in ([(-.012, 1.975, -.076), (-.026, 1.945, -.084), (-.020, 1.925, -.090), (-.036, 1.905, -.086)], [(.030, 1.890, -.092), (.044, 1.865, -.084), (.040, 1.842, -.080), (.052, 1.822, -.066)], [(.010, 1.985, -.070), (.018, 1.960, -.082), (.040, 1.950, -.074)]): F.give("head|main", "glow", tube([A3(*q) for q in pts], .0022, .001, 4, 5), np.ones(3))
# hair, band, halo of blades
g = np.random.default_rng(2); pr, nr = F.scatter("head", 95, 4, lambda p, n: (p[:, 1] > 1.89) & (p[:, 2] > -.030)); strands(F, "head|main", "bone", pr, [n * A3(1.0, .4, 1) + A3(0, .1, .9) for n in nr], .40, .015, 7, 5, .9, spread=.12, sides=5, flat=.4)
front = [(x, 1.990 - abs(x) * .4, -.070 + abs(x) * .3) for x in np.linspace(-.066, .066, 12)]; strands(F, "head|main", "bone", front, [(x * 22, .5, .55) for x, _, _ in front], .42, .015, 9, 6, .8, spread=.06, sides=5, flat=.4)
F.give("head|main", P, lathe([(1.965, .080, .096, .092), (1.985, .081, .094, .092)], 20, c=(0, .012), thick=.010)); F.give("head|main", "eye", ell_cap(A3(0, 1.977, -.086), .011, (.8, 1.2, .6), 8, 5)[:3], np.ones(3))
hc = A3(0, 1.965, .150); F.give("head|main", P, tube([hc + A3(math.sin(a) * .150, math.cos(a) * .150, 0) for a in np.linspace(0, math.tau, 33)], .011, sides=6, steps=32)); F.give("head|main", "glow", tube([hc + A3(math.sin(a) * .128, math.cos(a) * .128, -.002) for a in np.linspace(0, math.tau, 25)], .0045, sides=5, steps=24), np.ones(3))
for i in range(16):
    a = i * math.tau / 16; d = A3(math.sin(a), math.cos(a), 0)
    if d[1] < -.80: continue
    l = .175 if i % 2 == 0 else .095; F.give("head|main", P, blade([hc + d * .150, hc + d * (.150 + l * .35), hc + d * (.150 + l)], [.008, .019 if i % 2 == 0 else .014, .001], .007, (d[1], -d[0], 0)))
# armour
c0 = (0, X(.010)); F.give("torso|main", P, lathe([(1.225, X(.122), X(.112), X(.096)), (1.30, X(.138), X(.128), X(.108)), (1.42, X(.176), X(.158), X(.132)), (1.52, X(.190), X(.158), X(.140)), (1.59, X(.186), X(.142), X(.128)), (1.64, X(.130), X(.100), X(.098))], 24, c=c0, keel=.018)); F.give("torso|main", P, lathe([(1.625, X(.122), X(.092), X(.095)), (1.70, X(.082), X(.074), X(.078)), (1.745, X(.092), X(.084), X(.088))], 20, c=(0, .010)))
F.give("torso|main", P, lathe([(1.545, X(.232), X(.166), X(.146)), (1.60, X(.232), X(.156), X(.138)), (1.65, X(.205), X(.132), X(.128)), (1.69, X(.150), X(.102), X(.108)), (1.725, X(.098), X(.078), X(.090))], 24, c=c0, keel=.012))
for y, w, f, b in ((1.225, .128, .118, .102), (1.50, .194, .166, .146), (1.545, .237, .171, .150)): F.give("torso|main", P, lathe([(y - .010, X(w), X(f), X(b)), (y + .010, X(w), X(f), X(b))], 24, c=c0, keel=.018))
v = ell_cap(A3(0, 1.500, -X(.168)), .024, (.8, 1.25, .5), 8, 6); F.give("torso|main", "eye", v[:3], np.ones(3))
for s_ in (-1, 1):
    for i in range(4): F.give("torso|main", P, blade(bend([(s_ * .02, 1.495 - i * .012, -X(.160)), (s_ * (.075 + .01 * i), 1.535 - i * .038, -X(.156)), (s_ * (.135 - .006 * i), 1.530 - i * .055, -X(.118))], 6), [.007, .013, .012, .002], .007, (0, 1, 0)))
F.give("torso|main", P, lathe([(.965, X(.142), X(.118), X(.108)), (1.015, X(.140), X(.118), X(.106))], 22, c=c0, thick=.012)); F.give("torso|main", "eye", ell_cap(A3(0, .990, -X(.112)), .017, (1.2, 1, .5), 8, 5)[:3], np.ones(3))
hem = ragged(44, .72, 1.0, 81, .16)
def robe(u, v): a = u * math.tau; t = v * hem(u); y = 1.235 - t * 1.10; w = np.interp(y, [.1, .5, .8, .97, 1.10, 1.24], [.235, .205, .170, .137, .126, .130]); q = 1 + (.02 + .11 * smooth(.95, .3, y)) * folds(a, 8, (8, 13, 21)); return np.sin(a) * X(w) * q, y, X(.012) - np.cos(a) * X(w * .90) * q
cloth(F, "torso|main", "cloth", robe, 44, 16, (2.4, 2.0), (0, .8, 0), .009, dark=.55); hs = ragged(8, .8, 1.0, 82, .1)
def stole(u, v): t = v * hs(u); y = .975 - t * .78; return (u - .5) * X(.105 + .02 * v), y, X(.012) - X(np.interp(y, [.1, .5, .8, .97], [.242, .205, .160, .120])) - .014
cloth(F, "torso|main", "red", stole, 8, 9, (.4, 1.1), (0, .7, .2), .008); e = np.linspace(0, 1, 10)
for u in (.04, .96): F.give("torso|main", P, tube(np.stack(stole(np.full(10, u), e * .9), 1) - A3(0, 0, .004), .006, sides=5, steps=10))
sh = A3(-X(.262), 1.612, 0); Rs = rot(0, 0, .32)
for i in range(3): r = X(.090 - .008 * i); y = .044 - i * .044; F.both("arm|main", P, lathe([(y - .044, r * 1.12, r * 1.12, r * 1.12), (y - .010, r, r * 1.03, r * 1.03), (y + .020, r * .78, r * .83, r * .83)] + ([(y + .044, r * .34, r * .38, r * .38), (y + .054, r * .04, r * .04, r * .04)] if i == 0 else []), 16, R=Rs, at=sh), box=True)
for i in range(3): F.both("arm|main", P, blade([sh + Rs @ A3(-.050, .050, (i - 1) * .040), sh + Rs @ A3(-.100, .115, (i - 1) * .070), sh + Rs @ A3(-.125, .205 - .03 * abs(i - 1), (i - 1) * .105)], [.018, .022, .001], .007, (0, 0, 1)), box=True)
tatter_sleeve(F, "arm|main", "cloth", [(-X(.258), 1.62, 0), (ax, 1.48, 0), (ax, 1.335, .004)], .052, .064, 83, (1.2, 1), lo=.7, n=14)
F.both("arm|lower", P, lathe([(1.085, X(.032), X(.032), X(.032)), (1.18, X(.038), X(.038), X(.038)), (1.285, X(.049), X(.049), X(.047)), (1.31, X(.045), X(.045), X(.043))], 14, c=(ax, -.015)), box=True); F.both("arm|lower", P, blade([(ax - .036, 1.20, .0), (ax - .060, 1.28, .030), (ax - .062, 1.38, .055)], [.014, .016, .001], .006, (0, .3, 1)), box=True)
F.both("leg|lower", P, lathe([(.085, X(.036), X(.036), X(.042)), (.20, X(.044), X(.044), X(.052)), (.32, X(.050), X(.060), X(.050)), (.375, X(.036), X(.066), X(.030))], 14, c=(lx, 0), keel=.012), box=True); tatter_sleeve(F, "leg|main", "cloth", [(lx, .74, .01), (lx, .56, -.005), (lx, .36, .0)], .090, .100, 84, (1.4, 1.1), lo=.6, n=14)
# sword of judgement (right hand, blade forward)
q = lambda x, y, z: A3(ax + x, .932 + y, z); F.both("arm|lower", "steel", blade([q(0, 0, z) for z in (-.14, -.30, -.70, -.88, -.98)], [.030, .028, .025, .021, .001], .008, (0, 1, 0)), box=True, side="R"); F.both("arm|lower", "glow", beam(q(0, 0, -.50), (.0172, .008, .66)), np.ones(3), side="R", box=True)
F.both("arm|lower", P, tube(bend([q(0, .125, -.175), q(0, .070, -.125), q(0, 0, -.118), q(0, -.070, -.125), q(0, -.125, -.175)], 8), .013, sides=6, steps=12), box=True, side="R"); F.both("arm|lower", "red", tube([q(0, 0, -.11), q(0, 0, .075)], .0145, sides=7, steps=14, prof=lambda t: 1 + .1 * math.sin(t * 66)), box=True, side="R"); F.both("arm|lower", P, ell_cap(q(0, 0, .092), .022, (1, 1, 1), 8, 6)[:3], box=True, side="R"); F.both("arm|lower", P, ell_cap(q(0, 0, -.125), .026, (.7, 1, .8), 8, 6)[:3], box=True, side="R")
bird_wing(F, "wood", (-X(.11), 1.47, X(.125)), (-.86, 1.92, .32), (-1.62, 2.06, .38), 10, .86, .72, (0, -1, .10), bone="skin", w=.066)
F.save(sys.argv[sys.argv.index("--") + 1])
