"""CRYPT GHOUL: a starved corpse in the rags of its burial shroud, jaw hanging, ribs through the skin."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("ghoul", .9); K = 1
F.slots = dict(skin="foe_dead", bone="foe_bone", dark="foe_black", cloth="foe_shroud", eye="foe_glow_yellow", hair="foe_fur_black")
def paint(part, mat, v, n):
    c = np.ones((len(v), 3))
    if mat == "skin":
        if part == "head": c *= blood(v, (0, 1.80, -.12), (.06, .05, .06), 1); c *= 1 - .55 * np.exp(-(((np.abs(v[:, 0]) - .038) / .024) ** 2 + ((v[:, 1] - 1.905) / .022) ** 2 + ((v[:, 2] + .09) / .05) ** 2))[:, None]
        if part.startswith("arm"): t = smooth(1.12, .92, v[:, 1])[:, None]; c *= 1 - t * np.array([.35, .72, .70])  # blood up to the wrists
        if part.startswith("leg"): c *= 1 - smooth(.22, .0, v[:, 1])[:, None] * np.array([.45, .5, .55])
        if part == "torso": c *= blood(v, (.03, 1.60, -.10), (.09, .14, .10), 2)
    return c
F.paint = paint
torso_shapes(F, m=.10, g=1.0, ribs=1.0, waist=.62, chest=.97); arm_shapes(F, m=.02, thin=.74); add_hand(F, "claw", 1.12, .86, 1.5, .7, long=1.12); leg_shapes(F, m=.0, thin=.76, foot="claw", toes=5, claws=1.0)
F.skin["torso"] += [rough(.0014, 55, 3)]; F.skin["arm"] += [rough(.0010, 70, 4)]; F.skin["leg"] += [rough(.0012, 60, 5)]
# head: a skull with thin skin
h = [E((0, 1.955, .020), (.078, .083, .098), k=.02), E((0, 1.905, -.040), (.062, .060, .062), k=.025), E((0, 1.842, -.062), (.043, .034, .044), k=.02), L((0, 1.70, .010), (0, 1.86, .030), .038, .044, .03)]
s = [M((-.012, 1.930, -.100), (-.070, 1.944, -.062), .011, .013, (0, .3, -1), .008), E((-.057, 1.872, -.068), (.021, .013, .026), (0, .5, .15), k=.008), E((-.077, 1.89, .010), (.010, .026, .017), (0, 0, .2), k=.008), L((-.068, 1.866, -.050), (-.066, 1.885, .012), .0075, .0075, .008), L((-.03, 1.71, -.030), (-.058, 1.85, .040), .011, .013, .012),
     E((-.033, 1.900, -.108), (.0205, .0190, .028), k=.006, op="-"), E((-.056, 1.838, -.070), (.020, .026, .030), k=.012, op="-"), E((-.072, 1.925, -.035), (.014, .026, .030), k=.014, op="-")]
F.skin["head"] = h + s + flipx(s) + [L((0, 1.915, -.104), (0, 1.880, -.113), .0085, .0075, .008), E((-.0068, 1.862, -.116), (.0062, .013, .014), (0, 0, -.18), k=.004, op="-"), E((.0068, 1.862, -.116), (.0062, .013, .014), (0, 0, .18), k=.004, op="-"), E((0, 1.800, -.075), (.040, .020, .058), k=.006, op="-")] + [L((-.05, 1.985 + .012 * i, -.075 + .012 * i), (.05, 1.985 + .012 * i, -.075 + .012 * i), .0022, .0022, .005, "-") for i in range(3)] + [rough(.0010, 90, 6)]
j = [L((-.058, 1.822, -.004), (-.050, 1.752, -.030), .0125, .013, .012), L((-.050, 1.752, -.030), (-.020, 1.732, -.092), .013, .0145, .012)]
F.skin["jaw"] = j + flipx(j) + [E((0, 1.734, -.094), (.026, .017, .017), k=.012), E((0, 1.752, -.055), (.036, .010, .040), k=.012)] + [rough(.0008, 90, 7)]
F.body()
F.solid("head|main", "dark", [E((-.033, 1.900, -.086), (.019, .018, .016), k=0), E((.033, 1.900, -.086), (.019, .018, .016), k=0), E((0, 1.862, -.097), (.013, .015, .010), k=0), E((0, 1.808, -.045), (.040, .017, .045), k=.004)], 220, .004)
F.solid("head|lower", "dark", [E((0, 1.762, -.055), (.033, .006, .036), k=.003), M((0, 1.768, -.030), (.006, 1.772, -.110), .013, .006, (0, 1, 0))], 160, .0035)
eyes(F, (-.033, 1.899, -.101), .0095); teeth(F, "head|main", 9, .064, 1.824, -.106, .034, .021, .0052, seed=1); teeth(F, "head|lower", 8, .056, 1.752, -.104, .032, .018, .0050, True, seed=2, fang=1.4)
# straggly hair round a bald crown
g = np.random.default_rng(5); P, N = F.scatter("head", 34, 3, lambda p, n: (p[:, 1] > 1.90) & (p[:, 1] < 1.985) & (p[:, 2] > -.01)); strands(F, "head|main", "hair", P, N, .24, .0062, 6, 4, 1.0)
# shroud: a torn sash over one shoulder and rags round the hips
hem = ragged(40, .24, .50, 11, .3)
def rag(u, v): a = u * math.tau; t = v * hem(u); r = .137 + .040 * t / .4; r = r * (1 + (.03 + .16 * v) * folds(a, 4, (6, 9, 13))); return np.sin(a) * r * 1.02, .985 - t + .015 * np.sin(a * 2), -np.cos(a) * r * .80 + .010
cloth(F, "torso|main", "cloth", rag, 40, 6, (2.2, .8), (0, .8, 0)); F.give("torso|main", "cloth", tube([(math.sin(a) * .139, .980 + .015 * math.sin(a * 2), -math.cos(a) * .112 + .010) for a in np.linspace(0, math.tau, 17)], .014, sides=6, steps=30, flat=.8, prof=lambda t: 1 + .2 * math.sin(t * 60)))
hem2 = ragged(14, .75, 1.0, 12, .2)
def sash(u, v): a = -.55 + v * hem2(u) * 3.9; w = (u - .5) * (.13 + .03 * np.sin(v * 9)); x = -.175 + .30 * (1 - np.cos(a.clip(0, 3.2))) / 2 * 1.05; yy = 1.665 - .62 * np.clip(a, 0, 3.2) / 3.2; z = -.118 * np.sin(np.clip(a, -.6, 2.6) * .95 + .35) - .014 - .012 * np.sin(u * 9 + v * 6); return x + w * .85, yy + w * .75 - .05 * (v > .9) * (v - .9) * 10, z + .05 * (v < .12)
cloth(F, "torso|main", "cloth", sash, 8, 22, (.35, 1.8), (0, 1.35, .3))
for y, t in ((1.10, 0), (1.135, .4), (1.165, .9)): x = F.rc("armL")[0]; F.both("arm|lower", "cloth", tube([(x + math.sin(a) * .0265, y + .008 * math.sin(a + t), -.024 - math.cos(a) * .0265) for a in np.linspace(0, math.tau, 11)], .0105, sides=5, steps=16, flat=.45), box=True)
F.save(sys.argv[sys.argv.index("--") + 1])
