"""PYRE WARLOCK: a crowned, burning skull above layered robes of purple and gold; a staff with a horned skull, a fire in the open hand."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("warlock", .96); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_dead", bone="foe_bone", dark="foe_black", cloth="foe_robe", eye="foe_fire", glow="foe_fire", metal="foe_gold", wood="foe_horn", lining="foe_tabard", strap="foe_leather"); F.reps = dict(metal=2.2, cloth=1.5, wood=2.5)
def paint(part, mat, v, n):
    if mat == "metal": return grime(v, .5, 30, 2)
    if mat == "bone" and part == "head": return 1 - .75 * smooth(1.96, 2.05, v[:, 1])[:, None] * np.ones(3)  # scorched crown of the head
    return np.ones(3)
F.paint = paint; F.split["leg"] = False; F.tris.update(torso=2600, leg=900, arm=900); F.vox["torso"] = .008
torso_shapes(F, m=.08, g=.8, ribs=.8, waist=.7, chest=.88); arm_shapes(F, m=.02, thin=.72); leg_shapes(F, m=0, thin=.68, foot="claw", claws=.9)
P0 = A3(ax, 1.35 - .36, -.095)  # staff through the right hand
add_hand(F, "spread", 1.18, .78, 1.2, 0, at=(0, 1.05, -.05), side="L", long=1.12) if False else None
sh, nails = hand_shapes("spread", 1.18, .80, 1.1, long=1.15); Rh = np.stack([A3(-1, 0, 0), A3(0, .94, -.34), np.cross(A3(-1, 0, 0), A3(0, .94, -.34))], 1); Rh = np.array([[-1, 0, 0], [0, .96, .28], [0, .28, -.96]]).T if False else rot(-.45, 0, 0); oh = A3(ax, 1.030, -.115)
F.skin["L"] += moved(sh, oh, Rh @ np.diag([1, -1, 1.0])[:, :] if False else Rh @ rot(0, 0, math.pi)) + [L((ax, 1.09, -.028), oh + A3(0, .012, .075), .017, .018, .02)]
for c_, r in nails: F.both("arm|lower", "bone", tube([Rh @ rot(0, 0, math.pi) @ q + oh for q in c_], r, .0005, 6, 6, .72), box=True, side="L")
grip(F, P0, (0, -.1, -1), (-1, 0, 0), 1.18, .9, 1.0, side="R")
F.skin["head"], F.skin["jaw"] = skull_shapes(); F.mat.update(head="bone", jaw="bone"); F.body()
F.solid("head|main", "dark", [E((-.032, 1.903, -.086), (.019, .018, .016), k=0), E((.032, 1.903, -.086), (.019, .018, .016), k=0), E((0, 1.862, -.092), (.012, .015, .010), k=0)], 160, .004); eyes(F, (-.032, 1.903, -.101), .0135); F.give("head|main", "glow", ell_cap(A3(0, 1.805, -.055), .030, (1, .55, 1.1), 8, 5)[:3], np.ones(3))
teeth(F, "head|main", 10, .056, 1.822, -.104, .030, .016, .0050, seed=2, fang=1.3); teeth(F, "head|lower", 9, .050, 1.754, -.100, .030, .015, .0048, True, seed=3, fang=1.3)
# ---- crown of seven gold thorns, fire where the hair was
F.give("head|main", "metal", lathe([(1.972, .087, .100, .092), (1.990, .091, .104, .096), (2.008, .088, .101, .093)], 22, c=(0, .012), thick=.012))
for i in range(9):
    a = i * math.tau / 9; d = A3(math.sin(a), 0, -math.cos(a)); q = d * A3(.090, 0, .102) + A3(0, 1.995, .012); h_ = .150 if i % 3 == 0 else .095; F.give("head|main", "metal", tube([q, q + d * .024 + A3(0, h_ * .5, 0), q + d * .012 + A3(0, h_, 0)], .0145, .001, 5, 5))
v = ell_cap(A3(0, 1.992, -.097), .016, (.8, 1.2, .6), 8, 5); F.give("head|main", "eye", v[:3], np.ones(3)); flame(F, "head|main", "glow", (0, 2.005, .015), .205, .085, 9, 3)
# ---- standing collar, robe, gold bands, long stole with runes
def collar(u, v): a = .62 + u * (math.tau - 1.24); q = v; return np.sin(a) * (X(.090) + .085 * q), 1.690 + q * (.200 + .075 * np.cos(a - math.pi) ** 3) - .0, X(.030) - np.cos(a) * (X(.080) + .080 * q)
cloth(F, "torso|main", "cloth", collar, 20, 5, (1.6, .5), (0, 1.8, .02), .012, inner="lining", dark=.8); n_ = 20; e = np.linspace(0, 1, n_ + 1); F.give("torso|main", "metal", tube(np.stack(collar(e, np.ones(n_ + 1)), 1), .0085, sides=5, steps=n_))
hem = ragged(44, .80, 1.0, 61, .10)
def robe(u, v): a = u * math.tau; t = v; y = 1.70 - v * (1.70 - .02) * hem(u) ** v; w = np.interp(y, [0, .3, .7, .98, 1.10, 1.35, 1.52, 1.62, 1.70], [.300, .262, .205, .152, .140, .172, .205, .200, .130]); d = np.interp(y, [0, .3, .7, .98, 1.10, 1.35, 1.52, 1.62, 1.70], [.290, .245, .180, .126, .120, .146, .142, .125, .100]); q = 1 + (.012 + .085 * smooth(.95, .15, y)) * folds(a, 7, (9, 14, 22)); return np.sin(a) * X(w) * q, y, X(.012) - np.cos(a) * X(d) * q
cloth(F, "torso|main", "cloth", robe, 46, 22, (2.6, 2.6), (0, .9, 0), .010, inner="lining", dark=.6)
F.give("torso|main", "metal", tube([(math.sin(a) * X(.158), 1.025 - .012 * math.cos(a), X(.012) - math.cos(a) * X(.134)) for a in np.linspace(0, math.tau, 25)], .021, sides=6, steps=30, flat=.55))
hs = ragged(8, .92, 1.0, 62, .06)
def stole(u, v): y = 1.555 - v * 1.28 * hs(u); return (u - .5) * X(.115 + .055 * v), y, X(.012) - X(np.interp(y, [0, .3, .7, .98, 1.10, 1.35, 1.52, 1.62], [.326, .272, .198, .142, .136, .160, .156, .130])) - .012
cloth(F, "torso|main", "lining", stole, 8, 14, (.4, 2.0), (0, .9, .3), .008); e = np.linspace(0, .97, 14)
for u in (.04, .96): F.give("torso|main", "metal", tube(np.stack(stole(np.full(14, u), e), 1) - A3(0, 0, .004), .0065, sides=5, steps=16))
for i in range(4): y = .88 - i * .165; z = float(np.interp(y, [0, .3, .7, .98], [.326, .272, .198, .142])); q = A3(0, y, X(.012) - X(z) - .022); F.give("torso|main", "metal", tube([q + A3(.030 * math.sin(a) * (1 if i % 2 else 1.2), .038 * math.cos(a), 0) for a in np.linspace(0, math.tau, 13)], .0052, sides=5, steps=14)); F.give("torso|main", "metal", tube([q + A3(0, .055, 0), q - A3(0, .055, 0)], .0052, sides=5, steps=2)); F.give("torso|main", "metal", tube([q + A3(-.028, .010 * (-1) ** i, 0), q + A3(.028, -.014 * (-1) ** i, 0)], .0045, sides=5, steps=2))
# chest gem in a gold sun, chain of office, skulls on the belt
gz = -X(.170); F.give("torso|main", "metal", lathe([(-.012, .050, .050, .050), (.006, .046, .046, .046), (.016, .034, .034, .034)], 14, R=rot(-math.pi / 2, 0, 0), at=(0, 1.505, gz), thick=.020)); F.give("torso|main", "eye", ell_cap(A3(0, 1.505, gz - .008), .036, (1, 1, .55), 10, 6)[:3], np.ones(3))
for i in range(10): a = i * math.tau / 10; F.give("torso|main", "metal", tube([A3(math.sin(a) * .045, 1.505 + math.cos(a) * .045, gz), A3(math.sin(a) * .078, 1.505 + math.cos(a) * .078, gz + .006)], .009, .001, 5, 2))
for s_ in (-1, 1): F.give("torso|main", "metal", tube(bend([(s_ * .045, 1.52, gz), (s_ * X(.12), 1.60, -X(.110)), (s_ * X(.13), 1.665, -X(.02)), (s_ * X(.07), 1.68, X(.09))], 12), .0085, sides=5, steps=44, prof=lambda t: 1 + .3 * math.sin(t * 140))); mini_skull(F, "torso|main", "bone", "dark", (s_ * X(.110), .955, -X(.120)), rot(.05, -s_ * .5, 0), .42)
def pauld(u, v): a = u * math.tau; r = X(.008 + .127 * v ** .55); return -X(.225) + np.sin(a) * r * .9 - .02 * v, 1.700 - .120 * v ** 1.9 + .010 * np.sin(a * 5) * v, np.cos(a) * r * 1.05 + .004
for s_ in (1, -1): cloth(F, "torso|main", "cloth", (lambda u, v, s_=s_: (lambda p: (p[0] * s_, p[1], p[2]))(pauld(u, v))), 18, 5, (1.4, .4), (s_ * -X(.225), 1.5, 0), .010, inner="lining"); e = np.linspace(0, 1, 19); q = np.stack(pauld(e, np.ones(19)), 1) * [s_, 1, 1]; F.give("torso|main", "metal", tube(q, .0075, sides=5, steps=18))
# ---- wide sleeves with gold hems
tatter_sleeve(F, "arm|main", "cloth", [(-X(.255), 1.665, 0), (ax, 1.50, 0), (ax, 1.315, .004)], .058, .066, 63, (1.3, 1.1), lo=.96, n=14); tatter_sleeve(F, "arm|lower", "cloth", [(ax, 1.375, .004), (ax, 1.22, .006), (ax, 1.055, .020)], .060, .125, 64, (1.6, 1.0), lo=.80, n=18)
F.both("arm|lower", "metal", lathe([(1.090, .034, .034, .034), (1.120, .036, .036, .036)], 12, c=(ax, -.030), thick=.010), box=True)
# robe panels that swing with the legs
hp = ragged(10, .86, 1.0, 65, .08)
def panel(u, v): a = (u - .5) * 2.3; y = .74 - v * .70 * hp(u); r = X(.105 + .060 * v); return lx + np.sin(a) * r * .95 - .01, y, .02 - np.cos(a) * r * 1.35
cloth(F, "leg|main", "cloth", panel, 12, 8, (.8, 1.2), (lx, .4, .1), .008, both=True, inner="lining")
# ---- fire in the left hand, staff in the right
flame(F, "arm|lower", "eye", (ax, 1.015, -.165), .165, .062, 8, 5, side="L")
S = lambda y: A3(ax, 1.35 + y, P0[2] - (y + .36) * .235); tw = [S(y) + A3(.010 * math.sin(y * 13), 0, .010 * math.cos(y * 11)) for y in np.linspace(-.94, .50, 18)]; F.both("arm|lower", "wood", tube(tw, .0165, .0215, 7, 44, 1, lambda t: 1 + .16 * math.sin(t * 60) * math.sin(t * 23)), box=True, side="R")
for y in (-.92, -.16, .16, .44): F.both("arm|lower", "metal", tube([S(y - .018), S(y + .018)], .027, sides=8, steps=2), box=True, side="R")
mini_skull(F, "arm|lower", "bone", "eye", S(.64), rot(.15, 0, 0), 1.0, side="R", tris=1100)
for s_ in (-1, 1): F.both("arm|lower", "wood", tube(bend([S(.70) + A3(s_ * .060, 0, .01), S(.74) + A3(s_ * .135, 0, .015), S(.86) + A3(s_ * .165, 0, .0), S(.95) + A3(s_ * .110, 0, -.03)], 8), .024, .002, 7, 16, 1, lambda t: 1 + .06 * math.sin(t * 60)), box=True, side="R"); F.both("arm|lower", "metal", tube(bend([S(.44), S(.52) + A3(s_ * .070, 0, 0), S(.60) + A3(s_ * .085, 0, .02)], 6), .013, .003, 6, 8), box=True, side="R")
flame(F, "arm|lower", "eye", S(.74), .20, .060, 7, 9, side="R")
F.save(sys.argv[sys.argv.index("--") + 1])
