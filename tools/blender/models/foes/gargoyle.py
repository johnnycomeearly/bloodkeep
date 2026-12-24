"""GARGOYLE: weathered cathedral stone come alive: hunched muscle, a snarling beast's face, wings of stone skin."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("gargoyle", 1.05); k = F.k / .9; X = lambda v: v * k
F.slots = dict(skin="foe_stone", bone="foe_stone", dark="foe_black", cloth="foe_stone", eye="foe_glow_red", metal="foe_iron", wood="wood"); F.rep = 1.5
def paint(part, mat, v, n): return np.clip(.80 + .30 * n[:, 1:2], .5, 1) * np.ones(3)  # rain-washed tops, dirty undersides
F.paint = paint
torso_shapes(F, m=1.0, waist=.88, chest=1.0); arm_shapes(F, m=.85); add_hand(F, "claw", 1.42, 1.1, 1.5, .75, nail="bone", fingers=3); leg_shapes(F, m=.85, foot="claw", toes=3, claws=1.5, size=1.2)
F.skin["torso"] += [rough(.0035, 40, 3)]; F.skin["arm"] += [rough(.0024, 50, 4)]; F.skin["leg"] += [rough(.0026, 48, 5)]
h = [E((0, 1.940, .015), (.082, .076, .100), k=.025), E((0, 1.890, -.070), (.060, .046, .070), k=.025), E((0, 1.862, -.120), (.042, .030, .045), k=.02), L((0, 1.70, .02), (0, 1.88, .03), .062, .062, .04)]
s = [M((-.006, 1.932, -.128), (-.080, 1.968, -.060), .015, .021, (0, .5, -1), .007), E((-.070, 1.886, -.066), (.022, .016, .034), (0, .5, .2), k=.009), E((-.035, 1.908, -.112), (.021, .013, .022), (0, 0, -.35), k=.005, op="-"), L((-.014, 1.885, -.150), (-.050, 1.846, -.118), .011, .011, .008), E((-.012, 1.874, -.162), (.006, .008, .012), k=.004, op="-"), L((-.030, 1.90, -.13), (-.058, 1.862, -.10), .005, .005, .006)]
s += chain(bend([(-.078, 1.925, .012), (-.135, 1.985, .040), (-.165, 2.055, .060)], 3), .020, .002, .012) + [E((-.118, 1.965, .018), (.012, .030, .008), (0, 0, .65), k=.006, op="-")] + chain(bend([(-.048, 1.995, -.030), (-.085, 2.060, -.010), (-.095, 2.135, .040), (-.070, 2.190, .095)], 6), .026, .004, .006)
s += [L((-.055, 1.985 - .0 * i, -.055 + .035 * i), (-.066, 2.030, -.045 + .05 * i), .010, .002, .006) for i in range(1, 3)]
F.skin["head"] = h + s + flipx(s) + [E((0, 1.885, -.158), (.020, .015, .016), k=.010), E((0, 1.822, -.105), (.044, .020, .070), k=.005, op="-"), rough(.0018, 70, 6)]
j = [L((-.066, 1.832, .000), (-.058, 1.768, -.040), .019, .018, .012), L((-.058, 1.768, -.040), (-.022, 1.752, -.140), .018, .018, .012)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.752, -.138), (.030, .018, .022), k=.012), E((0, 1.762, -.080), (.042, .012, .060), k=.012), L((0, 1.745, -.150), (0, 1.700, -.165), .014, .002, .010), rough(.0016, 70, 7)]
F.body(); F.solid("head|main", "dark", [E((0, 1.820, -.060), (.040, .012, .060), k=0), E((-.035, 1.908, -.100), (.018, .012, .014), k=0), E((.035, 1.908, -.100), (.018, .012, .014), k=0)], 160, .004); F.solid("head|lower", "dark", [E((0, 1.776, -.085), (.034, .005, .050), k=.004)], 80, .005); eyes(F, (-.036, 1.907, -.113), .0115)
teeth(F, "head|main", 11, .080, 1.843, -.158, .062, .028, .0072, seed=3, fang=1.8); teeth(F, "head|lower", 10, .074, 1.766, -.152, .060, .026, .0070, True, seed=4, fang=1.8)
# crest of broken stone down the back, brow of thorns, ivy-worn collar chain
for i in range(8): y = 1.70 - i * .085; z = X(np.interp(y, [.95, 1.1, 1.25, 1.4, 1.55, 1.70], [.098, .104, .116, .132, .138, .115])); q = 1 - i * .07; F.give("torso|main", "bone", tube([(0, y, z - .015), (0, y + .015, z + .040 * q), (0, y + .045 * q, z + .075 * q)], .024 * q, .003, 5, 4, 1.4))
F.give("torso|main", "metal", tube([(math.sin(a) * X(.102), 1.690 - .045 * math.cos(a), .012 - math.cos(a) * X(.098)) for a in np.linspace(0, math.tau, 21)], .015, sides=6, steps=40, prof=lambda t: 1 + .3 * math.sin(t * 125)))
for i in range(5): q = A3(.006 * (-1) ** i, 1.632 - i * .042, -X(.108) - .010 - .003 * i); F.give("torso|main", "metal", tube([q + rot(0, i * 1.5, 0) @ A3(.014 * math.cos(a), .027 * math.sin(a), 0) for a in np.linspace(0, math.tau, 9)], .0062, sides=5, steps=10))
ax = F.rc("armL")[0]; F.both("arm|lower", "bone", tube([(ax, 1.300, X(.02)), (ax, 1.32, X(.065)), (ax - .01, 1.365, X(.100))], .018, .002, 5, 5), box=True)
# wings: arm, three long fingers, skin sagging between them, holes at the hem
bat_wing(F, "wing|main", "bone", "cloth", (-X(.13), 1.42, X(.115)), (-.40, 1.62, .30), (-.70, 1.98, .28), [(-1.50, 1.92, .36), (-1.42, 1.38, .40), (-1.10, .98, .40), (-.66, .92, .34)], [[(-.38, 1.30, .30), (-.30, 1.02, .24)], [(-X(.13), 1.22, X(.13)), (-X(.12), 1.02, X(.115))]])
F.save(sys.argv[sys.argv.index("--") + 1])
