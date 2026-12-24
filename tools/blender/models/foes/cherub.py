"""CHERUB: a carved church cherub gone wrong: a chubby, cracked doll in a stained tunic, black hollow eyes with a gold spark, too many little teeth."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("cherub", 1.28); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]; P = "metal"
F.slots = dict(skin="foe_porcelain", bone="foe_hair_gold", dark="foe_black", cloth="foe_white", eye="foe_glow_gold", metal="foe_gold", wood="foe_feather_white", teeth="foe_bone", sash="foe_tabard", strap="foe_leather", string="foe_shroud"); F.reps = dict(metal=2, bone=3, cloth=1.4)
def paint(part, mat, v, n):
    if mat == "skin" and part == "head": q = np.exp(-(((np.abs(v[:, 0]) - .062) / .030) ** 2 + ((v[:, 1] - 1.862) / .024) ** 2)) * (v[:, 2] < -.04); t = np.exp(-((np.abs(np.abs(v[:, 0]) - .045) / .011) ** 2)) * smooth(1.895, 1.875, v[:, 1]) * (v[:, 2] < -.05); return (1 - q[:, None] * np.array([.08, .45, .42])) * (1 - t[:, None] * .80)  # rouge, and black tears
    return np.ones(3)
F.paint = paint; F.tris.update(torso=2200, arm=1100, leg=1200)
torso_shapes(F, m=0, belly=.75, waist=1.12, chest=.92); r_ = lambda a, b, ra, rb, kk=.02: L(a, b, ra, rb, kk)
F.skin["arm"] = [E((-X(.250), 1.595, 0), X(.062), k=.03), r_((-X(.27), 1.58, 0), (ax, 1.35, 0), X(.058), X(.050)), r_((ax, 1.325, 0), (ax, 1.15, -.02), X(.052), X(.042)), L((ax, 1.085, -.028), (ax, 1.09, -.028), X(.036), X(.036), .012), E((ax, 1.30, -.004), X(.050), k=.02)]
F.skin["leg"] = [r_((lx, .76, .004), (lx, .42, -.03), X(.088), X(.072), .03), r_((lx, .34, -.03), (lx, .16, .01), X(.070), X(.056)), E((lx, .385, -.035), X(.064), k=.02), E((lx, .060, .010), (X(.048), .055, X(.052)), k=.02), L((lx, .045, 0), (lx, .038, -X(.075)), X(.040), X(.038), .02)] + [E((lx + X(.030 - .016 * i), .030, -X(.112 - .008 * i)), X(.0145 - .0018 * i), k=.006) for i in range(5)]
grip(F, (ax, .905, -.020), (.25, -1, -.10), (-1, -.25, 0), 1.28, 1.55, 0, side="L", rw=.026); add_hand(F, "claw", 1.25, 1.5, .9, .7, side="R", nail="teeth")
s = [E((-.062, 1.855, -.075), (.040, .034, .036), k=.025), E((-.042, 1.910, -.118), (.027, .024, .026), k=.008, op="-"), M((-.016, 1.948, -.128), (-.072, 1.955, -.098), .010, .009, (0, .5, -1), .010), E((-.118, 1.895, .010), (.012, .026, .018), (0, .3, .1), k=.008)]
F.skin["head"] = [E((0, 1.955, .010), (.116, .112, .124), k=.03), E((0, 1.880, -.055), (.082, .060, .068), k=.03), L((0, 1.70, .01), (0, 1.86, .01), .065, .070, .04), E((0, 1.884, -.134), (.015, .012, .013), k=.010), E((0, 1.822, -.105), (.042, .018, .050), k=.005, op="-")] + s + flipx(s)
F.skin["jaw"] = [E((0, 1.792, -.070), (.052, .024, .048), k=.015), E((0, 1.788, -.108), (.024, .018, .018), k=.012), E((-.05, 1.81, -.03), (.024, .024, .03), k=.02), E((.05, 1.81, -.03), (.024, .024, .03), k=.02), E((0, 1.822, -.09), (.034, .010, .045), k=.004, op="-")]
F.body(); F.solid("head|main", "dark", [E((-.042, 1.910, -.098), (.025, .022, .016), k=0), E((.042, 1.910, -.098), (.025, .022, .016), k=0), E((0, 1.824, -.070), (.040, .013, .048), k=0)], 180, .004); eyes(F, (-.041, 1.908, -.111), .0085)
teeth(F, "head|main", 13, .070, 1.834, -.136, .055, .013, .0040, mat="teeth", seed=2, fang=1.3); teeth(F, "head|lower", 13, .066, 1.808, -.128, .052, .013, .0040, True, mat="teeth", seed=3, fang=1.3)
for pts in ([(.020, 2.030, -.090), (.034, 1.995, -.106), (.026, 1.970, -.114), (.050, 1.940, -.106)], [(-.070, 1.885, -.094), (-.086, 1.860, -.080), (-.080, 1.835, -.074)]): F.give("head|main", "dark", tube([A3(*q) for q in pts], .0030, .001, 4, 5))
# golden curls, thin crown of wire
P_, N_ = F.scatter("head", 120, 4, lambda p, n: (p[:, 1] > 1.90) & ((p[:, 2] > -.050) | (p[:, 1] > 2.022)))
for i, (p, n) in enumerate(zip(P_, N_)): Q = frame(n, (0, 1, .2)); a = np.linspace(0, 9, 13); r = np.linspace(.024, .004, 13); F.give("head|main", "bone", tube([p + Q @ A3(math.cos(t) * q, .008 + .0022 * t, math.sin(t) * q) for t, q in zip(a, r)], .010, .004, 5, 13))
hc = A3(0, 2.125, .02); F.give("head|main", P, tube([hc + rot(.22, 0, .10) @ A3(math.sin(a) * .098, 0, math.cos(a) * .098) for a in np.linspace(0, math.tau, 25)], .0085, sides=6, steps=24))
for i in range(8): a = i * math.tau / 8; q = hc + rot(.22, 0, .10) @ A3(math.sin(a) * .098, 0, math.cos(a) * .098); F.give("head|main", P, tube([q, q + A3(math.sin(a) * .014, .046, math.cos(a) * .014)], .007, .001, 5, 2))
# tunic to the knees, sash, quiver
hem = ragged(38, .84, 1.0, 91, .10)
def tunic(u, v): a = u * math.tau; t = v * hem(u); y = 1.690 - t * 1.20; w = np.interp(y, [.45, .8, 1.0, 1.15, 1.35, 1.52, 1.62, 1.69], [.240, .205, .195, .195, .182, .215, .240, .118]); d = np.interp(y, [.45, .8, 1.0, 1.15, 1.35, 1.52, 1.62, 1.69], [.225, .200, .212, .218, .182, .165, .140, .095]); q = 1 + (.012 + .06 * smooth(1.0, .6, y)) * folds(a, 9, (8, 13, 19)); return np.sin(a) * X(w) * q, y, X(.012) - np.cos(a) * X(d) * q
cloth(F, "torso|main", "cloth", tunic, 38, 15, (2.4, 1.8), (0, 1.1, 0), .009, dark=.55); F.give("torso|main", "sash", tube([(math.sin(a) * X(.204), .965 + .035 * math.sin(a), X(.012) - math.cos(a) * X(.214)) for a in np.linspace(0, math.tau, 25)], .026, sides=6, steps=26, flat=.5)); hs = ragged(6, .6, 1, 92, .3); cloth(F, "torso|main", "sash", lambda u, v: (X(.150) + (u - .5) * .10 + .02 * v, .985 - v * hs(u) * .42, -X(.130) - .05 * v - .008 * np.sin(u * 9)), 6, 7, (.4, .8), (0, .8, .1), .008)
tatter_sleeve(F, "arm|main", "cloth", [(-X(.242), 1.625, 0), (-X(.30), 1.51, 0), (ax, 1.42, 0)], X(.074), X(.094), 93, (1.4, .7), lo=.8, n=14)
qd = A3(-.10, .30, .02); qd /= np.linalg.norm(qd); Rq = frame(qd, (0, 0, 1)); q0 = A3(-.03, 1.36, X(.175)); F.give("torso|main", "strap", lathe([(0, .036, .036, .036), (.02, .046, .046, .046), (.28, .054, .054, .054)], 10, R=Rq, at=q0, thick=.010)); F.give("torso|main", P, lathe([(.26, .059, .059, .059), (.29, .059, .059, .059)], 10, R=Rq, at=q0)); g = np.random.default_rng(3); l = []
for i in range(6):
    p = q0 + Rq @ A3(g.uniform(-.028, .028), .05, g.uniform(-.028, .028)); e = p + qd * g.uniform(.33, .38); F.give("torso|main", P, tube([p, e], .0042, sides=4, steps=2))
    for a in (0, 2.1, 4.2): o = Rq @ A3(math.cos(a), 0, math.sin(a)); l.append((e - qd * .07 + o * .004, e + o * .014, .010, np.cross(o, qd), 0, 5, 2))
feathers(F, "torso|main", "wood", l)
c = lambda y, z: A3(ax, 1.35 + y, z)
for s_ in (-1, 1): F.both("arm|lower", P, tube(bend([c(-.447, 0), c(-.430, s_ * .10), c(-.370, s_ * .26), c(-.310, s_ * .38), c(-.235, s_ * .47), c(-.185, s_ * .500), c(-.170, s_ * .465), c(-.195, s_ * .450)], 18), .017, .005, 7, 26, 1, lambda t: 1 + .10 * math.sin(t * 60) * (1 - t)), box=True, side="L"); F.both("arm|lower", "string", tube([c(-.215, s_ * .480), c(-.200, 0)], .0035, sides=4, steps=2), box=True, side="L")
F.both("arm|lower", "sash", tube([c(-.446, -.055), c(-.446, .055)], .0225, sides=7, steps=10, prof=lambda t: 1 + .1 * math.sin(t * 60)), box=True, side="L")
bird_wing(F, "wood", (-X(.10), 1.48, X(.125)), (-.72, 1.78, .32), (-1.16, 1.90, .36), 8, .52, .44, (0, -1, .10), bone="skin", w=.052)
for kk in ('cherub|head|main', 'cherub|head|lower'):  # a child's big head
    for l in F.parts[kk].values(): l[:] = [((v - A3(0, -.09, 0)) * 1.22 + A3(0, -.09, 0), *q) for v, *q in l]
F.save(sys.argv[sys.argv.index("--") + 1])
