"""DIRE WOLF: a werewolf of the black woods: heavy shoulders under a ruff of fur, long jaws, wasted belly. It runs on all fours (the body tips forward), so its back is made to be seen."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("wolf", .86); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_fur_gray", bone="foe_bone", dark="foe_black", cloth="foe_fur_black", eye="foe_glow_red", metal="foe_iron", wood="wood", gum="foe_flayed", claw="foe_horn"); F.reps = dict(cloth=2.4, gum=3); F.rep = 2.2
def paint(part, mat, v, n):
    if mat == "skin" and part == "head": return blood(v, (0, 1.80, -.20), (.05, .035, .09), 2) * (1 - .45 * smooth(1.93, 2.0, v[:, 1])[:, None])
    if mat == "skin" and part == "torso": return 1 - .40 * smooth(.0, .10, v[:, 2])[:, None] * np.ones(3)
    return np.ones(3)
F.paint = paint; F.tris.update(torso=4200, head=3600, arm=1000, leg=1100)
torso_shapes(F, m=.75, g=.55, waist=.70, chest=1.05, ribs=.35); arm_shapes(F, m=.62); leg_shapes(F, m=.75, foot="claw", toes=4, claws=1.4, nail="claw", size=1.05); add_hand(F, "claw", 1.28, 1.15, 1.5, .8, nail="claw", long=1.02)
F.skin["torso"] += [E((0, 1.62, X(.065)), (X(.15), .10, X(.09)), k=.04), rough(.002, 45, 3)]
h = [E((0, 1.935, .020), (.072, .066, .090), k=.02), E((0, 1.895, -.045), (.056, .050, .070), k=.025), L((0, 1.880, -.080), (0, 1.848, -.235), .040, .0265, .02), L((0, 1.68, .03), (0, 1.90, .03), .068, .060, .04), L((0, 1.905, -.08), (0, 1.872, -.225), .017, .015, .012)]
s = [M((-.010, 1.930, -.090), (-.060, 1.958, -.035), .013, .013, (0, .6, -1), .007), E((-.058, 1.890, -.030), (.020, .022, .045), (0, .3, 0), k=.012), E((-.031, 1.912, -.092), (.015, .010, .017), (0, 0, -.45), k=.004, op="-"), L((-.030, 1.848, -.215), (-.045, 1.835, -.070), .010, .012, .008), E((-.012, 1.862, -.262), (.005, .006, .008), k=.003, op="-")] + [L((-.012 - .004 * i, 1.893 - .004 * i, -.130 - .026 * i), (-.034, 1.872, -.125 - .024 * i), .0036, .0036, .004) for i in range(4)]
ear = [E((-.058, 2.020, .015), (.024, .062, .011), (.10, -.35, .28), k=.012), E((-.058, 2.022, .004), (.014, .046, .010), (.10, -.35, .28), k=.004, op="-")]
F.skin["head"] = h + s + ear + flipx(s + ear) + [E((0, 1.872, -.250), (.018, .014, .015), k=.008), E((0, 1.815, -.145), (.030, .019, .105), k=.004, op="-"), rough(.0010, 90, 6)]
j = [L((-.052, 1.838, .000), (-.042, 1.780, -.040), .020, .017, .012), L((-.042, 1.780, -.040), (-.015, 1.773, -.205), .0155, .0135, .012)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.776, -.205), (.021, .013, .020), k=.01), E((0, 1.780, -.110), (.030, .010, .080), k=.01)]
F.body(); F.solid("head|main", "gum", [E((0, 1.826, -.140), (.032, .009, .098), k=0)], 120, .005); F.solid("head|lower", "gum", [E((0, 1.788, -.115), (.022, .008, .090), k=.004), L((0, 1.797, -.10), (.008, 1.800, -.225), .015, .012, .006)], 200, .004)
F.solid("head|main", "dark", [E((0, 1.876, -.257), (.0175, .013, .012), k=0)], 100, .003); eyes(F, (-.032, 1.911, -.092), .0095)
for s_ in (-1, 1):
    for i, (z, l) in enumerate(((-.242, .020), (-.225, .044), (-.198, .017), (-.175, .020), (-.150, .022), (-.125, .020), (-.100, .017))): x = s_ * (.016 + .020 * min(1, (z + .25) / .13)); F.give("head|main", "bone", tube([(x, 1.838, z), (x * 1.05, 1.838 - l * .6, z - .003), (x, 1.838 - l, z + .003)], .0062, .0006, 5, 3))
    for z, l in ((-.215, .017), (-.200, .038), (-.175, .016), (-.150, .019), (-.125, .018), (-.100, .015)): x = s_ * (.014 + .020 * min(1, (z + .225) / .13)); F.give("head|lower", "bone", tube([(x, 1.784, z), (x * 1.1, 1.784 + l * .6, z - .003), (x * 1.05, 1.784 + l, z + .002)], .0056, .0006, 5, 3))
# coat: long black ruff and mane, gray body
back = lambda p, n: (p[0] * .5, -1, .25); fur(F, "torso", "torso|main", 460, .095, .016, "skin", back, .30, seed=2, keep=lambda p, n: p[:, 1] < 1.66); fur(F, "torso", "torso|main", 330, .150, .019, "cloth", back, .55, seed=3, keep=lambda p, n: (n[:, 2] > .25) & (np.abs(p[:, 0]) < .13) | (p[:, 1] > 1.56) & (n[:, 1] > -.2))
fur(F, "head", "head|main", 210, .062, .011, "skin", lambda p, n: (p[0] * 2, -.35, 1), .30, seed=4, keep=lambda p, n: (p[:, 2] > -.05) & (p[:, 1] < 1.985)); fur(F, "head", "head|main", 120, .120, .016, "cloth", lambda p, n: (p[0], -.6, 1), .5, seed=5, keep=lambda p, n: (p[:, 2] > .015) & (np.abs(p[:, 0]) < .062) & (p[:, 1] < 2.0))
fur(F, "armmain", "arm|main", 120, .085, .015, "skin", (0, -1, .35), .32, True, seed=6); fur(F, "armlower", "arm|lower", 90, .070, .013, "cloth", (0, -1, .5), .35, True, seed=7, keep=lambda p, n: p[:, 1] > 1.09); fur(F, "legmain", "leg|main", 130, .085, .015, "skin", (0, -1, .35), .30, True, seed=8); fur(F, "leglower", "leg|lower", 70, .060, .012, "cloth", (0, -1, .5), .35, True, seed=9, keep=lambda p, n: p[:, 1] > .13)
T = np.array(bend([(0, .95, X(.10)), (0, .84, .235), (0, .62, .335), (.02, .40, .42), (.03, .22, .55)], 16)); g = np.random.default_rng(3); F.give("torso|main", "cloth", tube(T, .030, .012, 7, 16)); P, N, D = [], [], []
for i in range(190): q = g.random() ** .8 * 15; j = int(q); c = T[j] + (T[j + 1] - T[j]) * (q - j); d = T[j + 1] - T[j]; d /= np.linalg.norm(d); a = g.random() * math.tau; Q = frame(d, (1, 0, .1)); nn = Q[:, 0] * math.cos(a) + Q[:, 2] * math.sin(a); P.append(c + nn * .025); N.append(nn); D.append(d)
it = iter(D); tufts(F, "torso|main", "cloth", P, N, lambda p, n: next(it), .135, .019, 4, .55)
F.save(sys.argv[sys.argv.index("--") + 1])
