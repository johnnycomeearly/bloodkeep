"""DEMON ARCHER: a lean, scarlet hunter with swept horns, one shoulder in iron, a hood of rags, a bow of horn and sinew."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("archer", .9); k = 1; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]; P = "metal"
F.slots = dict(skin="foe_crimson", bone="foe_horn", dark="foe_black", cloth="player_cloak", eye="foe_glow_yellow", metal="foe_iron", wood="foe_horn", strap="foe_leather", teeth="foe_bone", string="foe_shroud", fletch="foe_feather_dark"); F.reps = dict(metal=2, strap=2.4, cloth=2, wood=3, bone=3); F.rep = 1.6
def paint(part, mat, v, n):
    if mat == P: return grime(v, .5, 20, 2)
    if mat == "cloth": return np.ones(3) * np.array([.55, .42, .40])
    if mat == "skin" and part.startswith("leg"): return 1 - .55 * smooth(.35, .02, v[:, 1])[:, None] * np.ones(3)
    return np.ones(3)
F.paint = paint
torso_shapes(F, m=.62, g=.35, waist=.78, chest=.96); arm_shapes(F, m=.50, thin=.95); leg_shapes(F, m=.52, thin=.95, foot="claw", toes=3, claws=1.5, size=1.1)
grip(F, (ax, .905, -.020), (.25, -1, -.10), (-1, -.25, 0), 1.12, 1.0, .8, side="L", nail="bone"); add_hand(F, "claw", 1.18, .92, 1.5, .7, side="R")
h = [E((0, 1.940, .015), (.076, .078, .095), k=.02), E((0, 1.890, -.055), (.056, .054, .062), k=.025), E((0, 1.846, -.075), (.040, .030, .044), k=.018), L((0, 1.70, .015), (0, 1.88, .02), .050, .052, .035)]
s = [M((-.006, 1.922, -.112), (-.070, 1.950, -.064), .012, .014, (0, .5, -1), .007), E((-.058, 1.878, -.075), (.020, .013, .026), (0, .5, .2), k=.008), E((-.032, 1.906, -.108), (.019, .011, .020), (0, 0, -.38), k=.004, op="-"), E((-.052, 1.842, -.070), (.016, .022, .028), k=.010, op="-"), E((-.010, 1.862, -.126), (.005, .006, .008), k=.003, op="-")] + chain(bend([(-.070, 1.895, .010), (-.120, 1.935, .045), (-.170, 1.985, .075)], 4), .017, .002, .010) + [E((-.108, 1.925, .028), (.008, .028, .006), (0, .4, 1.0), k=.005, op="-")]
F.skin["head"] = h + s + flipx(s) + [L((0, 1.915, -.110), (0, 1.872, -.126), .0085, .0095, .008), E((0, 1.810, -.090), (.036, .015, .058), k=.004, op="-")]
j = [L((-.058, 1.825, -.004), (-.048, 1.765, -.030), .015, .015, .012), L((-.048, 1.765, -.030), (-.014, 1.742, -.108), .014, .015, .012)]; F.skin["jaw"] = j + flipx(j) + [L((0, 1.742, -.108), (0, 1.712, -.128), .013, .003, .010), E((0, 1.758, -.065), (.034, .010, .045), k=.012)]
F.body(); F.solid("head|main", "dark", [E((0, 1.812, -.050), (.034, .012, .046), k=0), E((-.032, 1.905, -.092), (.017, .011, .012), k=0), E((.032, 1.905, -.092), (.017, .011, .012), k=0)], 160, .004); eyes(F, (-.032, 1.904, -.104), .0100)
teeth(F, "head|main", 10, .060, 1.826, -.120, .038, .018, .0052, mat="teeth", seed=2, fang=1.9); teeth(F, "head|lower", 9, .054, 1.757, -.112, .036, .017, .0050, True, mat="teeth", seed=3, fang=1.7)
for s_ in (-1, 1): F.give("head|main", "bone", tube(bend([(s_ * .045, 1.995, -.045), (s_ * .085, 2.065, .000), (s_ * .115, 2.105, .095), (s_ * .110, 2.090, .205), (s_ * .080, 2.140, .290)], 14), .028, .002, 8, 30, 1, lambda t: 1 + .08 * math.sin(t * 90) * (1 - t))); F.give("head|main", "bone", tube([(s_ * .030, 1.995, -.070), (s_ * .036, 2.035, -.085), (s_ * .036, 2.075, -.075)], .010, .001, 6, 4))
strands(F, "head|main", "dark", [(x, 2.005 - abs(x) * .6, z) for x in (-.04, -.02, 0, .02, .04) for z in (.01, .04, .07, .095)], [(x * 3, .5, 1) for x in (-.04, -.02, 0, .02, .04) for z in range(4)], .30, .008, 7, 4, .9)
# scarf-hood thrown back, one iron shoulder, bracers, straps
hm = ragged(26, .45, 1.0, 71, .28)
def mantle(u, v): a = u * math.tau; q = v * (.6 + .4 * hm(u)); w = .085 + .150 * smooth(0, .6, q); return np.sin(a) * w, 1.735 - .20 * q ** 1.4 - .03 * np.cos(a) * q, .012 - np.cos(a) * (.080 + .062 * smooth(0, .6, q)) * (1 + .10 * np.sin(a * 7 + v * 3))
cloth(F, "torso|main", "cloth", mantle, 28, 7, (2.2, .7), (0, 1.55, 0), .009)
hc = ragged(14, .45, 1.0, 72, .3); cloth(F, "torso|main", "cloth", lambda u, v: (.05 + (u - .5) * (.26 + .10 * v), 1.62 - v * hc(u) * 1.02, .115 + .10 * v + .016 * np.sin(u * 19) * (v + .2)), 14, 12, (1.0, 2.0), (0, 1.2, -.2), .008)
sh = A3(-.262, 1.615, 0); Rs = rot(0, 0, .35)
for i in range(3): r = .094 - .008 * i; y = .046 - i * .046; F.both("arm|main", P, lathe([(y - .040, r * 1.08, r * 1.1, r * 1.1), (y - .010, r, r * 1.04, r * 1.04), (y + .020, r * .78, r * .83, r * .83)] + ([(y + .046, r * .34, r * .38, r * .38), (y + .055, r * .04, r * .04, r * .04)] if i == 0 else []), 14, R=Rs, at=sh), box=True, side="L")
for a, l in ((-.8, .07), (0, .11), (.8, .07)): F.both("arm|main", "bone", tube([sh + Rs @ A3(-.065, .050, a * .07), sh + Rs @ A3(-.065 - l * .9, .05 + l, a * .10)], .018, .001, 6, 3), box=True, side="L")
F.both("arm|lower", "strap", lathe([(1.095, .035, .035, .035), (1.18, .040, .040, .040), (1.275, .048, .047, .046)], 12, c=(ax, -.016)), box=True)
for y in (1.12, 1.18, 1.24): F.both("arm|lower", P, lathe([(y - .007, .044 + (y - 1.12) * .06, .044 + (y - 1.12) * .06, .044), (y + .007, .044 + (y - 1.12) * .06, .044 + (y - 1.12) * .06, .044)], 12, c=(ax, -.018)), box=True)
F.give("torso|main", "strap", tube(bend([(.19, 1.655, -.045), (.06, 1.45, -.128), (-.09, 1.20, -.108), (-.135, 1.03, -.02), (-.05, 1.15, .115), (.12, 1.50, .125), (.19, 1.66, .02)], 24), .019, sides=6, steps=30, flat=.35)); F.give("torso|main", P, beam((.01, 1.375, -.137), (.050, .050, .014), (0, 0, .85)))
hem = ragged(34, .45, .95, 73, .3)
def skirt(u, v): a = u * math.tau; t = v * hem(u) * .46 * (.55 + .45 * np.abs(np.cos(a)) ** 2); r = 1 + .45 * t; return np.sin(a) * .142 * r, .985 - t, .012 - np.cos(a) * .108 * r * (1 + .06 * np.sin(a * 9))
cloth(F, "torso|main", "strap", skirt, 34, 6, (2.2, 1), (0, .8, 0), .009); F.give("torso|main", "strap", tube([(math.sin(a) * .147, .985, .012 - math.cos(a) * .114) for a in np.linspace(0, math.tau, 21)], .018, sides=6, steps=24, flat=.6)); mini_skull(F, "torso|main", "teeth", "dark", (0, .980, -.128), rot(.1, 0, 0), .40)
F.both("leg|lower", "strap", lathe([(.12, .038, .038, .044), (.22, .046, .044, .056), (.315, .048, .054, .052)], 12, c=(lx, 0)), box=True)
# quiver
qd = A3(-.10, .30, .03); qd /= np.linalg.norm(qd); Rq = frame(qd, (0, 0, 1)); q0 = A3(-.02, 1.38, .175); F.give("torso|main", "strap", lathe([(0, .040, .040, .040), (.02, .052, .052, .052), (.34, .060, .060, .060)], 10, R=Rq, at=q0, thick=.010)); F.give("torso|main", P, lathe([(.32, .066, .066, .066), (.35, .066, .066, .066)], 10, R=Rq, at=q0)); g = np.random.default_rng(3); l = []
for i in range(8):
    p = q0 + Rq @ A3(g.uniform(-.034, .034), .05, g.uniform(-.034, .034)); e = p + qd * g.uniform(.40, .47) + g.normal(0, .010, 3); F.give("torso|main", "string", tube([p, e], .0042, sides=4, steps=2))
    for a in (0, 2.1, 4.2): o = Rq @ A3(math.cos(a), 0, math.sin(a)); l.append((e - qd * .085 + o * .004, e - qd * .005 + o * .016, .010, np.cross(o, qd), 0, 5, 2))
feathers(F, "torso|main", "fletch", l)
# bow of two horns (left hand), string of sinew
c = lambda y, z: A3(ax, 1.35 + y, z)
for s_ in (-1, 1): F.both("arm|lower", "wood", tube(bend([c(-.448, 0), c(-.440, s_ * .12), c(-.405, s_ * .28), c(-.335, s_ * .42), c(-.285, s_ * .505), c(-.300, s_ * .560)], 14), .021, .005, 7, 26, 1, lambda t: 1 + .09 * math.sin(t * 80) * (1 - t)), box=True, side="L"); F.both("arm|lower", "string", tube([c(-.290, s_ * .505), c(-.276, 0)], .0035, sides=4, steps=2), box=True, side="L"); F.both("arm|lower", "teeth", tube([c(-.42, s_ * .20), c(-.47, s_ * .235), c(-.50, s_ * .285)], .010, .001, 5, 4), box=True, side="L")
F.both("arm|lower", "strap", tube([c(-.447, -.065), c(-.450, .065)], .0255, sides=7, steps=12, prof=lambda t: 1 + .08 * math.sin(t * 60)), box=True, side="L")
F.save(sys.argv[sys.argv.index("--") + 1])
