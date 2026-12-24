"""BONE STALKER: a skeleton held together by dry sinew under a hooded, shredded cloak; long curved blades grown out of its forearms."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("stalker", .78); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_bone", bone="foe_bone", dark="foe_black", cloth="player_cloak", eye="foe_glow_violet", metal="foe_steel", wood="wood", strap="foe_leather", rag="foe_shroud"); F.reps = dict(metal=2, cloth=2, strap=2.4)
def paint(part, mat, v, n):
    if mat == "cloth": return np.ones(3) * np.array([.30, .26, .36])
    if mat == "metal": return blood(v, (ax * np.sign(v[:, :1].mean()), .55, -.25), (.06, .28, .16), 5)
    return np.ones(3) * np.array([.86, .82, .78]) * grime(v, .5, 30, 2)
F.paint = paint; F.vox["torso"] = .0050; F.vox["arm"] = .0034; F.tris.update(torso=8200, arm=900, hand=1900, leg=900, foot=1400)
F.own.update(armr=.026, legr=.032); F.rj = dict(arm=.045, leg=.05, neck=.05); F.blend = .012
bones_body(F, 9); add_hand(F, "claw", 1.25, .62, 1.6, .7, long=1.15); F.skin["head"], F.skin["jaw"] = skull_shapes(); F.mat.update(head="bone", jaw="bone")
s = [M((-.008, 1.944, -.100), (-.074, 1.962, -.056), .010, .012, (0, .6, -1), .006)]; F.skin["head"] += s + flipx(s)
p = [E((lx, .058, X(.03)), (.022, .028, .034), k=.012), L((lx, .06, .0), (lx, .028, -X(.075)), .016, .013, .012)]
for i in range(3): q = (i - 1) * .017; p += [L((lx + q, .030, -.055), (lx + q * 1.7, .036, -.105), .0085, .0075, .005), L((lx + q * 1.7, .036, -.105), (lx + q * 2.1, .012, -.150), .0078, .006, .004)]; F.both("leg|lower", "bone", tube([(lx + q * 2.1, .014, -.146), (lx + q * 2.3, .016, -.170), (lx + q * 2.4, .002, -.195)], .0065, .0005, 6, 5), box=True)
F.skin["leg"] += p; F.body(); sockets(F); eyes(F, (-.032, 1.903, -.103), .011); teeth(F, "head|main", 10, .056, 1.822, -.104, .030, .020, .0050, seed=2, fang=1.9); teeth(F, "head|lower", 9, .050, 1.754, -.100, .030, .017, .0048, True, seed=3, fang=1.7)
F.solid("torso|main", "dark", [E((0, 1.46, X(.012)), (X(.085), .12, X(.065)), k=0), L((0, 1.0, .03), (0, 1.40, .04), .020, .03, .02)], 300, .010)  # darkness inside the ribs
# ---- hood and cloak in shreds
def hood(u, v):
    a = (u - .5) * 2 * 2.35; z = -.165 + v * .325; r = .142 * np.sqrt(np.clip(1 - (np.maximum(0, v - .30) / .71) ** 2, .0004, 1)); y = 1.905 + np.cos(a) * (r * 1.05 + .045 * np.exp(-(a / .5) ** 2) * (1 - v)) - .035 * (1 - v) * np.exp(-(a / .8) ** 2); return np.sin(a) * r * (1 - .10 * np.cos(a)) * (1 + .03 * np.sin(v * 14 + a * 3)), np.where(y < 1.83, 1.83 - (1.83 - y) * 1.9, y), z + .030 * np.abs(np.sin(a)) + .02 * np.cos(a)
cloth(F, "head|main", "cloth", hood, 18, 9, (1.2, .7), (0, 1.90, 0), .012, inner="dark", dark=1)
hm = ragged(30, .45, 1.0, 51, .3)
def mantle(u, v): a = u * math.tau; q = v * (.55 + .45 * hm(u)); w = X(.100 + .215 * smooth(0, .55, q)); return np.sin(a) * w, 1.750 - .40 * q ** 1.5 - .015 * np.cos(a) * q, X(.012) - np.cos(a) * X(.090 + .060 * smooth(0, .6, q)) * (1 + .07 * np.sin(a * 9))
cloth(F, "torso|main", "cloth", mantle, 32, 7, (2.4, .8), (0, 1.55, 0), .008)
hc = ragged(22, .50, 1.0, 52, .28)
def cape(u, v): q = v * hc(u); a = (u - .5) * 2.3; return np.sin(a) * X(.205 + .10 * q), 1.660 - q * 1.32, X(.060) + np.cos(a) * X(.085 + .10 * q) + .020 * np.sin(u * 23) * (q + .15)
cloth(F, "torso|main", "cloth", cape, 24, 14, (1.8, 2.6), (0, 1.2, -.3), .008)
hl = ragged(12, .45, 1.0, 53, .25)
for z in (-1, 1): cloth(F, "torso|main", "rag", lambda u, v, z=z: ((u - .5) * X(.16 - .03 * v), .955 - v * hl(u if z < 0 else 1 - u) * .50, z * (X(.075) + .06 * v) + .008 * np.sin(u * 12) * v), 12, 7, (.4, .9), (0, .9, 0), .007)
F.give("torso|main", "strap", tube([(math.sin(a) * X(.142), .962 - .01 * math.cos(a), X(.008) - math.cos(a) * X(.082)) for a in np.linspace(0, math.tau, 19)], .014, sides=6, steps=24, flat=.5)); F.give("torso|main", "strap", tube(bend([(-X(.19), 1.64, -X(.05)), (-X(.02), 1.42, -X(.125)), (X(.13), 1.16, -X(.07)), (X(.13), 1.00, .0)], 10), .013, sides=6, steps=14, flat=.4))
mini_skull(F, "torso|main", "bone", "dark", (X(.115), .905, -X(.060)), rot(0, -.4, .1), .42)
# ---- blades: out of the forearm, forward and down past the hand
for (y0, z0), (y1, z1), (y2, z2), w in (((1.235, -.030), (.72, -.115), (.295, -.340), .036),): F.both("arm|lower", "metal", blade(bend([(ax - .020, y0, z0), (ax - .024, (y0 + y1) / 2, z0 - .005), (ax - .026, y1, z1), (ax - .022, y2, z2)], 12), [.012, .026, w, w, w * .95, w * .8, w * .5, .002], .0065, (0, .1, 1), 20), box=True)
F.both("arm|lower", "metal", blade(bend([(ax - .018, 1.30, .015), (ax - .022, 1.36, .060), (ax - .020, 1.47, .115)], 6), [.018, .022, .014, .001], .006, (0, .3, 1), 20), box=True)
for y in (1.10, 1.17, 1.24): F.both("arm|lower", "strap", tube([(ax - .008 + math.sin(a) * .030, y + .006 * math.sin(a), -.022 - math.cos(a) * .024) for a in np.linspace(0, math.tau, 11)], .0095, sides=5, steps=14, flat=.5), box=True)
tatter_sleeve(F, "arm|main", "cloth", [(-X(.262), 1.655, 0), (ax - .01, 1.52, .0), (ax - .012, 1.36, .008)], .056, .075, 54, (1.0, .9), lo=.45)
tatter_sleeve(F, "arm|lower", "cloth", [(ax, 1.375, .004), (ax, 1.25, .006), (ax, 1.08, .010)], .050, .085, 55, (1.0, .9), lo=.35, n=14)
F.save(sys.argv[sys.argv.index("--") + 1])
