"""HOLLOW KNIGHT: a dead man's bones and dried skin inside heavy, dented plate; a slit of cold blue light where the face was."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("knight", 1.04); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_dead", bone="foe_bone", dark="foe_leather", cloth="foe_tabard", eye="foe_glow_blue", metal="foe_steel", wood="wood", hole="foe_black", trim="foe_brass"); F.reps = dict(metal=1.5, trim=2.2, cloth=1.4)
def paint(part, mat, v, n):
    if mat in ("metal", "trim"): c = grime(v, .40, 14, 3); return c * blood(v, (.12, 1.42, -.15), (.09, .16, .12), 4) if part == "torso" else c
    if mat == "skin": return np.ones(3) * np.array([.80, .74, .70])
    return np.ones(3)
F.paint = paint
torso_shapes(F, m=.08, g=.8, ribs=.8, waist=.72, chest=.88); arm_shapes(F, m=.05, thin=.80); leg_shapes(F, m=.05, thin=.80, foot="human", claws=0)
F.mat.update(head="bone", jaw="bone"); F.skin["head"], F.skin["jaw"] = skull_shapes()
# both hands hold upright things: the sword (left), the crossbow's handle (right)
grip(F, (ax, 1.005, -.020), (0, -.25, -1), (-1, 0, 0), 1.12, 1.1, 0, side="L"); grip(F, (ax, .975, -.070), (0, -.35, -1), (-1, 0, 0), 1.12, 1.1, 0, side="R")
F.body(); sockets(F, mat="hole"); eyes(F, (-.032, 1.903, -.104), .011)
P = "metal"; T = "trim"
def ring_(key, prof, both=False, mat=T, **kw): m = lathe(prof, **kw); (F.both if both else F.give)(key, mat, m)
# ---- helmet: a pointed bucket helm, split by a brass cross, breaths along the jaw
H = [(1.735, .100, .108, .100), (1.79, .106, .122, .108), (1.86, .112, .142, .114), (1.885, .113, .148, .116)]; F.give("head|main*", P, lathe(H, 22, c=(0, .010), keel=.034, kw=.22, wob=.0006))
F.give("head|main*", P, lathe([(1.915, .114, .150, .117), (1.95, .113, .142, .117), (2.005, .104, .122, .108), (2.055, .080, .088, .083), (2.095, .042, .044, .043), (2.125, .010, .010, .010)], 22, c=(0, .010), keel=.028, kw=.22, wob=.0006))
F.give("head|main*", P, lathe([(1.880, .1125, .10, .116), (1.920, .1135, .10, .117)], 14, math.radians(62), math.radians(298), c=(0, .010)))  # the back of the eye slit
for y in (1.888, 1.913): ring_("head|main*", [(y - .008, .118, .157, .122), (y + .008, .118, .156, .122)], n=22, c=(0, .010), keel=.034, kw=.22)
F.give("head|main*", T, tube([(0, 1.72, -.140), (0, 1.80, -.156), (0, 1.885, -.182), (0, 1.96, -.170), (0, 2.03, -.128), (0, 2.09, -.062), (0, 2.13, .012)], .010, .004, 6, 14, .7))
F.solid("head|main*", "hole", [E((0, 1.90, .0), (.106, .075, .100), k=0)], 160, .008)
for s_ in (-1, 1):
    v = ell_cap(A3(s_ * .042, 1.901, -.134), .016, (1.7, .62, .6), 8, 6); F.give("head|main*", "eye", v, np.ones((len(v[0]), 3)))
    for i in range(3):
        for j in range(2): a = s_ * (.42 + .22 * i); y = 1.79 + .033 * j; F.give("head|main*", "hole", beam((math.sin(a) * .112, y, .010 - math.cos(a) * .137), (.012, .022, .008), (0, -a, 0)))
for a in np.linspace(.7, 5.58, 9): F.give("head|main*", T, rivet((math.sin(a) * .106, 1.752, .010 - math.cos(a) * (.117 if math.cos(a) > 0 else .108)), (math.sin(a), 0, -math.cos(a)), .007))
for s_ in (-1, 1):  # broken horns
    F.give("head|main*", "bone", tube([(s_ * .098, 1.985, .005), (s_ * .150, 2.02, .0), (s_ * .185, 2.085, -.012), (s_ * .180, 2.17 if s_ < 0 else 2.12, -.030)], .025, .004 if s_ < 0 else .013, 7, 10, 1, lambda t: 1 + .06 * math.sin(t * 40))); F.give("head|main*", T, tube([(s_ * .094, 1.983, .005), (s_ * .118, 1.996, .003)], .034, .031, 8, 2))
F.give("head|main*", P, lathe([(1.70, .098, .100, .108), (1.76, .083, .088, .090)], 18, c=(0, .012)))
# ---- chest: breastplate with a sharp ridge, a trimmed collar, hoops over the belly
c0 = (0, X(.012)); F.give("torso|main*", P, lathe([(1.285, X(.150), X(.128), X(.118)), (1.33, X(.166), X(.150), X(.128)), (1.42, X(.186), X(.172), X(.138)), (1.52, X(.194), X(.164), X(.140)), (1.595, X(.176), X(.128), X(.122)), (1.645, X(.118), X(.088), X(.092))], 26, c=c0, keel=.030, wob=.0009))
ring_("torso|main*", [(1.635, X(.124), X(.094), X(.098)), (1.665, X(.112), X(.086), X(.092))], n=22, c=c0); ring_("torso|main*", [(1.278, X(.155), X(.134), X(.123)), (1.30, X(.160), X(.142), X(.127))], n=26, c=c0, keel=.028)
F.give("torso|main*", P, lathe([(1.66, X(.108), X(.082), X(.088)), (1.70, X(.100), X(.080), X(.092)), (1.745, X(.112), X(.096), X(.108))], 20, c=(0, .012)))
F.give("torso|main*", P, lathe([(1.585, X(.232), X(.140), X(.128)), (1.63, X(.214), X(.122), X(.120)), (1.685, X(.160), X(.096), X(.106)), (1.722, X(.104), X(.082), X(.096))], 24, c=c0, keel=.012)); ring_("torso|main*", [(1.580, X(.237), X(.145), X(.133)), (1.596, X(.233), X(.142), X(.130))], n=24, c=c0, keel=.012)
for i in range(4): y = 1.268 - i * .062; w = .148 + .006 * i; F.give("torso|main*", P, lathe([(y - .058, X(w + .006), X(.124), X(.118)), (y - .02, X(w + .001), X(.122), X(.114)), (y + .012, X(w - .012), X(.112), X(.106))], 24, c=c0, keel=.018))
for i in range(3): y = 1.02 - i * .060; w = .160 + .014 * i; F.give("torso|main*", P, lathe([(y - .062, X(w + .012), X(.142 + .010 * i), X(.136 + .010 * i)), (y - .02, X(w + .004), X(.136 + .008 * i), X(.130 + .008 * i)), (y + .014, X(w - .010), X(.124 + .006 * i), X(.118 + .006 * i))], 24, c=c0, keel=.012))
F.give("torso|main*", "dark", tube([(math.sin(a) * X(.170), 1.012, X(.012) - math.cos(a) * X(.143)) for a in np.linspace(0, math.tau, 21)], .018, sides=6, steps=24, flat=.6)); F.give("torso|main*", T, beam((0, 1.010, -X(.142)), (.062, .050, .018), (.05, 0, 0))); F.give("torso|main*", P, beam((0, 1.010, -X(.151)), (.034, .026, .012), (.05, 0, 0)))
for s_ in (-1, 1):
    for y in (1.35, 1.44, 1.53): F.give("torso|main*", T, rivet((s_ * X(.10), y, -X(.012 * 0 + .148 + .010 * (y == 1.44))), (s_ * .5, 0, -1), .009))
# ---- red tabard, torn, front and back; a ragged cape stub
hem = ragged(12, .66, 1.0, 21, .22); W_ = lambda u, v: (u - .5) * (.200 + .05 * v)
def tab(u, v, z=-1): q = v * hem(u) * .56; t = v * hem(u); return X(W_(u, v)) + .008 * np.sin(v * 7), 1.00 - q, z * (X(.182) + .034 * t + .010 * np.sin(u * 11 + v * 3) * t) + X(.012)
cloth(F, "torso|main", "cloth", tab, 12, 8, (.55, 1.0), (0, 1, .1)); cloth(F, "torso|main", "cloth", lambda u, v: tab(1 - u, v, 1), 12, 8, (.55, 1.0), (0, 1, -.1))
hemc = ragged(16, .55, 1.0, 22, .25)
def cape(u, v): q = v * hemc(u); a = (u - .5) * 1.9; return np.sin(a) * X(.190 + .06 * q), 1.640 - q * .92, X(.10) + np.cos(a) * X(.055 + .05 * q) + .012 * np.sin(u * 17 + 2) * (q + .2)
cloth(F, "torso|main", "cloth", cape, 16, 12, (1.2, 1.9), (0, 1.3, -.2))
# ---- arms: layered shoulder plates, elbow cops, gauntlets
sh = A3(-X(.268), 1.615, 0); Rs = rot(0, 0, .30)
for i in range(4): r = X(.100 - .009 * i); y = .050 - i * .045; F.both("arm|main*", P, lathe([(y - .040, r * 1.06, r * 1.08, r * 1.08), (y - .010, r, r * 1.03, r * 1.03), (y + .022, r * .78, r * .82, r * .82)] + ([(y + .048, r * .36, r * .40, r * .40), (y + .058, r * .05, r * .05, r * .05)] if i == 0 else []), 18, R=Rs, at=sh + Rs @ A3(-.012 * i * .4, -.004, 0)), box=True)
F.both("arm|main*", T, lathe([(.006, X(.108), X(.111), X(.111)), (.020, X(.107), X(.110), X(.110))], 18, R=Rs, at=sh), box=True)
for a in (-.6, .4): F.both("arm|main*", P, tube([sh + Rs @ A3(-.070, .055, a * .07), sh + Rs @ A3(-.115, .115, a * .10)], .016, .001, 6, 2), box=True)
F.both("arm|main*", P, lathe([(1.375, X(.052), X(.054), X(.050)), (1.47, X(.060), X(.062), X(.058)), (1.53, X(.056), X(.058), X(.054))], 14, c=(ax, 0)), box=True)
F.both("arm|main*", P, lathe([(1.285, X(.046), X(.044), X(.050)), (1.335, X(.062), X(.052), X(.068)), (1.385, X(.050), X(.048), X(.054))], 14, c=(ax, .002)), box=True); F.both("arm|main*", P, tube([(ax - .01, 1.335, X(.055)), (ax - .015, 1.342, X(.108))], .017, .002, 6, 2), box=True)
F.both("arm|lower*", P, lathe([(1.075, X(.040), X(.040), X(.040)), (1.16, X(.046), X(.046), X(.046)), (1.27, X(.056), X(.056), X(.054)), (1.300, X(.061), X(.060), X(.058))], 14, c=(ax, -.014)), box=True); F.both("arm|lower*", T, lathe([(1.292, X(.064), X(.063), X(.061)), (1.306, X(.064), X(.063), X(.061))], 14, c=(ax, -.014)), box=True)
F.both("arm|lower*", P, lathe([(1.105, X(.052), X(.052), X(.052)), (1.055, X(.040), X(.040), X(.040)), (1.02, X(.046), X(.050), X(.040))][::-1], 14, c=(ax, -.022)), box=True)
for i in range(3): F.both("arm|lower*", P, beam((ax - X(.040), 1.022 - .001 * i, -.030 - .030 * i), (.012, .070, .034), (0, .1, .06)), box=True)
# ---- legs
F.both("leg|main*", P, lathe([(.440, X(.062), X(.066), X(.058)), (.55, X(.073), X(.080), X(.068)), (.68, X(.082), X(.088), X(.080))], 16, c=(lx, -.012), keel=.010), box=True)
F.both("leg|main*", P, lathe([(.345, X(.050), X(.066), X(.040)), (.392, X(.066), X(.086), X(.046)), (.445, X(.056), X(.070), X(.046))], 16, c=(lx, -.018), keel=.020), box=True); F.both("leg|main*", T, rivet((lx - X(.066), .392, -.03), (-1, 0, 0), .014), box=True)
F.both("leg|lower*", P, lathe([(.075, X(.044), X(.044), X(.048)), (.16, X(.050), X(.050), X(.054)), (.27, X(.058), X(.060), X(.066)), (.340, X(.055), X(.066), X(.054))], 16, c=(lx, -.002), keel=.012), box=True); F.both("leg|lower*", T, lathe([(.332, X(.060), X(.071), X(.060)), (.346, X(.060), X(.071), X(.060))], 16, c=(lx, -.002), keel=.012), box=True)
for i in range(5): z = .030 - .040 * i; q = 1 - .10 * max(0, i - 2) ** 1.4; F.both("leg|lower*", P, lathe([(-.030, X(.050) * q, X(.082 - .010 * i), X(.03)), (.014, X(.046) * q, X(.074 - .011 * i), X(.03))], 10, -1.7, 1.7, R=rot(1.35, 0, 0) @ np.eye(3), at=(lx, .010, z)), box=True)
# ---- sword (left hand, blade down) and crossbow (right hand)
w = A3(ax, 0, -.020); F.both("arm|lower", P, blade([w + A3(0, y, 0) for y in (.895, .78, .5, .2, .0, -.08)], [.040, .036, .034, .030, .022, .001], .008, (1, 0, 0)), box=True, side="L"); F.both("arm|lower", "hole", beam(w + A3(0, .62, 0), (.007, .50, .0172)), box=True, side="L")
F.both("arm|lower", T, tube([w + A3(-.185, .872, 0), w + A3(-.10, .905, 0), w + A3(0, .912, 0), w + A3(.10, .905, 0), w + A3(.185, .872, 0)], .015, sides=6, steps=12, prof=lambda t: .75 + 1.1 * abs(t - .5) ** 1.5 * 2), box=True, side="L"); F.both("arm|lower", "dark", tube([w + A3(0, .905, 0), w + A3(0, 1.115, 0)], .0155, sides=7, steps=18, prof=lambda t: 1 + .10 * math.sin(t * 80)), box=True, side="L"); F.both("arm|lower", T, ell_cap(w + A3(0, 1.138, 0), .030, (1, 1, .7), 8, 6)[:3], box=True, side="L"); F.both("arm|lower", "eye", ell_cap(w + A3(0, 1.138, -.017), .010, (1, 1, .6), 6, 4)[:3], np.ones((35, 3)), side="L")
cb = lambda x, y, z: A3(ax + x, 1.35 + y, z); F.both("arm|lower", "wood", beam(cb(0, -.300, -.36), (.050, .055, .76)), box=True, side="R"); F.both("arm|lower", "wood", beam(cb(0, -.372, -.075), (.040, .15, .045), (-.25, 0, 0)), box=True, side="R"); F.both("arm|lower", "wood", beam(cb(0, -.325, .000), (.048, .095, .10), (.2, 0, 0)), box=True, side="R")
F.both("arm|lower", P, blade([cb(x, -.300, z) for x, z in ((-.40, -.500), (-.33, -.575), (-.20, -.635), (0, -.665), (.20, -.635), (.33, -.575), (.40, -.500))], [.010, .020, .026, .028, .026, .020, .010], .010, (0, 1, 0), 30), box=True, side="R")
for s_ in (-1, 1): F.both("arm|lower", "dark", tube([cb(s_ * .398, -.300, -.505), cb(0, -.272, -.285)], .004, sides=4, steps=2), box=True, side="R"); F.both("arm|lower", P, tube([cb(s_ * .030, -.30, -.66), cb(s_ * .038, -.30, -.735), cb(0, -.30, -.775)], .008, sides=5, steps=5), box=True, side="R")
F.both("arm|lower", T, beam(cb(0, -.300, -.64), (.062, .066, .050)), box=True, side="R"); F.both("arm|lower", T, beam(cb(0, -.300, -.30), (.058, .062, .030)), box=True, side="R"); F.both("arm|lower", P, tube([cb(0, -.264, -.28), cb(0, -.264, -.74)], .006, sides=5, steps=2), box=True, side="R"); F.both("arm|lower", P, tube([cb(0, -.264, -.74), cb(0, -.264, -.80)], .013, .001, 5, 2), box=True, side="R")
F.save(sys.argv[sys.argv.index("--") + 1])
