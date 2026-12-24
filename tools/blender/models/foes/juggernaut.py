"""IRON EXECUTIONER: a giant with a furnace riveted into the chest, a horned iron hood without a face, and a hammer made from an anvil."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("juggernaut", 1.42); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]; P = "metal"; T = "trim"
F.slots = dict(skin="foe_pale", bone="foe_horn", dark="foe_black", cloth="foe_leather", eye="foe_fire", glow="foe_fire", metal="foe_iron", trim="foe_brass", wood="wood", blade="foe_steel"); F.reps = dict(metal=1.4, blade=1.3, bone=2.4); F.rep = 1.4
def paint(part, mat, v, n):
    if mat in (P, T, "blade"): return grime(v, .5, 12, 3)
    if mat == "skin": c = np.ones(3) * np.array([.62, .52, .50]); return c * (1 - smooth(1.2, .95, v[:, 1])[:, None] * np.array([.35, .45, .45])) if part.startswith("arm") else c * blood(v, (0, 1.40, -.24), (.34, .20, .20), 3)
    return np.ones(3)
F.paint = paint; F.vox["torso"] = .0085
torso_shapes(F, m=1.1, belly=.55, waist=1.12, chest=1.05); arm_shapes(F, m=1.3, thin=1.08); leg_shapes(F, m=1.0, thin=1.08, foot="human", claws=0)
add_hand(F, "claw", 1.55, 1.35, .5, .6, at=(0, 1.06, -.03), side="L"); grip(F, (ax, .975, -.152), (0, -.30, -1), (-1, 0, 0), 1.55, 1.4, .4, side="R", rw=.024)
F.skin["torso"] += [rough(.0035, 30, 3), E((0, 1.68, X(.045)), (X(.115), .080, X(.075)), k=.04)]; F.skin["arm"] += [rough(.0026, 40, 4)]
F.skin["head"] = [E((0, 1.90, .01), (.085, .10, .10), k=.02), L((0, 1.70, .02), (0, 1.85, .02), .08, .08, .03)]; F.tris.update(head=500)
F.body()
# ---- the hood: beaten iron bucket, no mouth, one burning slit
c0 = (0, .012); R_ = lambda y, w, f, b: (y, w, f, b)
F.give("head|main", P, lathe([(1.70, .128, .150, .130), (1.75, .134, .170, .135), (1.83, .136, .178, .138), (1.895, .134, .176, .138), (1.905, .133, .170, .138)], 20, c=c0, keel=.022, sq=2.6, wob=.0014))
F.give("head|main", P, lathe([(1.952, .133, .170, .138), (1.965, .133, .175, .138), (2.02, .124, .150, .130), (2.075, .094, .108, .102), (2.105, .048, .052, .052), (2.112, .004, .004, .004)], 20, c=c0, keel=.018, sq=2.5, wob=.0014))
F.give("head|main", P, lathe([(1.90, .1335, .12, .1385), (1.958, .1335, .12, .1385)], 14, math.radians(58), math.radians(302), c=c0, sq=2.6)); F.solid("head|main", "dark", [E((0, 1.925, .005), (.122, .050, .115), k=0)], 160, .009)
for y in (1.899, 1.957): F.give("head|main", T, lathe([(y - .010, .141, .183, .146), (y + .010, .141, .182, .146)], 20, c=c0, keel=.020, sq=2.6))
F.give("head|main", "eye", lathe([(1.917, .118, .154, .10), (1.938, .118, .153, .10)], 12, -.95, .95, c=c0, sq=2.6), np.ones(3))
F.give("head|main", P, beam((0, 1.925, -.186), (.026, .060, .020))); F.give("head|main", T, tube([(0, 1.71, -.190), (0, 1.80, -.202), (0, 1.89, -.204)], .013, .010, 6, 5, .7))
for a in np.linspace(.5, 5.78, 11): F.give("head|main", T, rivet((math.sin(a) * .135, 1.727, .012 - math.cos(a) * (.163 if math.cos(a) > 0 else .134)), (math.sin(a), 0, -math.cos(a)), .010))
for s_ in (-1, 1):
    pts = bend([(s_ * .105, 2.010, .010), (s_ * .205, 2.030, .015), (s_ * .275, 2.000, -.030), (s_ * .300, 1.945, -.120), (s_ * .270, 1.955, -.215)], 12); F.give("head|main", "bone", tube(pts, .050, .003, 9, 30, 1, lambda t: 1 + .07 * math.sin(t * 90) * (1 - t))); F.give("head|main", T, tube([(s_ * .108, 2.010, .010), (s_ * .150, 2.020, .012)], .060, .056, 10, 2))
    for i in range(3): F.give("head|main", "dark", beam((s_ * (.055 + .026 * i), 1.80, -.166 + .020 * i), (.010, .055, .016), (0, -s_ * .4, 0)))
# ---- furnace in the chest: round iron mouth, bars, fire behind
fz = -.335; fy = 1.447
F.give("torso|main", P, lathe([(-.14, .215, .185, .185), (.05, .205, .175, .175), (.105, .190, .160, .160), (.150, .172, .142, .142)], 20, R=rot(-math.pi / 2, 0, 0), at=(0, fy, -.215), ang=30, keel=0))
F.give("torso|main", T, lathe([(.135, .185, .152, .152), (.165, .178, .146, .146)], 20, R=rot(-math.pi / 2, 0, 0), at=(0, fy, -.215), thick=.030)); v = ell_cap(A3(0, fy, fz + .022), .158, (1, .82, .18), 16, 8); F.give("torso|main", "eye", v[:3], np.ones(3))
for i in range(5): x = -.10 + i * .05; h_ = math.sqrt(max(0, 1 - (x / .17) ** 2)) * .138; F.give("torso|main", P, tube([(x, fy - h_, fz - .038), (x, fy, fz - .046), (x, fy + h_, fz - .038)], .0095, sides=6, steps=4))
F.give("torso|main", P, tube([(-.165, fy, fz - .040), (0, fy, fz - .052), (.165, fy, fz - .040)], .0105, sides=6, steps=4))
for a in np.linspace(0, math.tau, 13)[:-1]: F.give("torso|main", T, rivet((math.sin(a) * .192, fy + math.cos(a) * .163, -.330), (math.sin(a), math.cos(a), -1), .011))
for s_ in (-1, 1):  # straps, chimneys on the back
    F.give("torso|main", "cloth", tube(bend([(s_ * .15, 1.56, -.30), (s_ * X(.13), 1.70, -X(.06)), (s_ * X(.12), 1.66, X(.12)), (s_ * X(.05), 1.45, X(.165))], 10), .034, sides=6, steps=16, flat=.35)); F.give("torso|main", P, lathe([(1.45, .062, .062, .062), (1.80, .056, .056, .056), (1.985 - .06 * (s_ > 0), .060, .060, .060)], 10, c=(s_ * X(.105), X(.155)), thick=.012)); F.give("torso|main", T, lathe([(1.955 - .06 * (s_ > 0), .068, .068, .068), (1.99 - .06 * (s_ > 0), .068, .068, .068)], 10, c=(s_ * X(.105), X(.155)))); F.give("torso|main", "glow", ell_cap(A3(s_ * X(.105), 1.935 - .06 * (s_ > 0), X(.155)), .044, (1, .5, 1), 8, 4)[:3], np.ones(3))
F.give("torso|main", P, lathe([(1.60, X(.225), X(.110), X(.120)), (1.665, X(.180), X(.088), X(.110)), (1.725, X(.105), X(.080), X(.096))], 22, c=(0, X(.014)), sq=2.2))
# belt, iron skirt, apron stiff with blood
F.give("torso|main", "cloth", lathe([(.965, X(.178), X(.180), X(.140)), (1.045, X(.176), X(.186), X(.138))], 24, c=(0, X(.012)), thick=.014)); F.give("torso|main", T, beam((0, 1.005, -X(.176)), (.105, .085, .022))); F.give("torso|main", P, beam((0, 1.005, -X(.186)), (.060, .044, .016)))
hem = ragged(14, .78, 1.0, 41, .12)
def apron(u, v): t = v * hem(u) * .52; a = (u - .5) * 1.75; return np.sin(a) * X(.182) * (1 + .18 * t), .985 - t, X(.012) - np.cos(a) * X(.180) - .05 * t - .006 * np.sin(u * 14 + v * 4)
cloth(F, "torso|main", "cloth", apron, 14, 8, (1.0, 1.1), (0, .8, .2), .012)
for i in range(7):
    a = .95 + i * (math.tau - 1.9) / 6; q = A3(math.sin(a), 0, -math.cos(a)); F.give("torso|main", P, beam(A3(0, .880, X(.012)) + A3(q[0] * X(.186), 0, q[2] * X(.152)), (.125, .185, .014), rot(.10, 0, 0) @ np.eye(3) if False else rot(0, -a, 0) @ rot(.10, 0, 0)))
for i, s_ in ((0, -1), (1, 1)): mini_skull(F, "torso|main", "teeth" if False else "bone2", "dark", (s_ * X(.150), .925, -X(.125)), rot(.1, s_ * -.5, 0), .55)
F.slots["bone2"] = "foe_bone"
# ---- arms: huge riveted pauldron on the left, spiked bands, wrapped fists
sh = A3(-X(.272), 1.625, 0)
for sd, big in (("L", 1.0), ("R", .82)):
    Rs = rot(0, 0, .35)
    for i in range(3): r = X(.118 - .008 * i) * big; y = .055 - i * .058; F.both("arm|main", P, lathe([(y - .052, r * 1.08, r * 1.12, r * 1.12), (y - .012, r, r * 1.05, r * 1.05), (y + .025, r * .78, r * .84, r * .84)] + ([(y + .056, r * .34, r * .38, r * .38), (y + .066, r * .04, r * .04, r * .04)] if i == 0 else []), 16, R=Rs, at=sh, thick=.012), box=True, side=sd)
    F.both("arm|main", T, lathe([(-.006, X(.1295) * big, X(.135) * big, X(.135) * big), (.014, X(.128) * big, X(.133) * big, X(.133) * big)], 16, R=Rs, at=sh), box=True, side=sd)
    for a, l in ((-.9, .10), (0, .13), (.9, .10)) if big == 1 else ((0, .09),): F.both("arm|main", "bone", tube([sh + Rs @ A3(-.10 * big, .055, a * .10), sh + Rs @ A3(-.10 - l * .8, .055 + l, a * .13)], .030, .001, 7, 3), box=True, side=sd)
F.both("arm|main", "cloth", lathe([(1.385, X(.066), X(.068), X(.064)), (1.425, X(.068), X(.070), X(.066))], 14, c=(ax, 0), thick=.012), box=True)
F.both("arm|lower", P, lathe([(1.10, X(.050), X(.050), X(.050)), (1.18, X(.058), X(.058), X(.058)), (1.27, X(.068), X(.068), X(.066))], 14, c=(ax, -.018), thick=.012), box=True)
for y, r in ((1.108, .054), (1.262, .071)): F.both("arm|lower", T, lathe([(y - .012, X(r), X(r), X(r)), (y + .012, X(r), X(r), X(r))], 14, c=(ax, -.018)), box=True)
for a in (-1.2, 0, 1.2): F.both("arm|lower", "bone", tube([(ax - math.cos(a) * X(.056), 1.185, -.018 + math.sin(a) * X(.056)), (ax - math.cos(a) * X(.092), 1.205, -.018 + math.sin(a) * X(.092))], .019, .001, 6, 2), box=True)
# ---- legs: greaves and nailed boots
F.both("leg|main", P, lathe([(.355, X(.056), X(.076), X(.046)), (.405, X(.072), X(.094), X(.052)), (.462, X(.062), X(.080), X(.052))], 14, c=(lx, -.02), keel=.022, thick=.012), box=True)
F.both("leg|lower", P, lathe([(.10, X(.050), X(.050), X(.052)), (.20, X(.060), X(.060), X(.066)), (.32, X(.064), X(.070), X(.066))], 14, c=(lx, .004), keel=.014, thick=.012), box=True); F.both("leg|lower", T, lathe([(.310, X(.068), X(.076), X(.070)), (.330, X(.068), X(.076), X(.070))], 14, c=(lx, .004), keel=.014), box=True)
F.solid("leg|lower", "cloth", [E((lx, .058, X(.030)), (X(.048), .066, X(.050)), k=.02), L((lx, .055, -X(.02)), (lx, .048, -X(.085)), X(.044), X(.040), .02), E((lx, -.02, -.02), (.3, .022, .3), k=.004, op="-")], 700, .006, both=True); F.both("leg|lower", P, lathe([(.030, X(.052), X(.030), X(.02)), (.075, X(.044), X(.026), X(.02)), (.095, X(.022), X(.015), X(.01))], 12, -1.6, 1.6, c=(lx, -X(.098)), thick=.010), box=True)
# ---- the hammer (right hand): iron-bound shaft, an anvil with a spiked face and a chisel tail
A = lambda y: A3(ax, 1.35 + y, -.10 + .1245 * y); d = A(-1) - A(0); d /= np.linalg.norm(d); H = A(-1.27); Rh = frame(-d, (0, 0, -1)); W_ = lambda x, y, z: H + Rh @ A3(x, y, -z)
F.both("arm|lower", "wood", tube([A(.05), A(-1.52)], .030, .034, 8, 2), box=True, side="R")
for y in (-.02, -.20, -.52, -.60, -.98): F.both("arm|lower", T, tube([A(y - .025), A(y + .025)], .040, sides=8, steps=2), box=True, side="R")
F.both("arm|lower", "cloth", tube([A(-.24), A(-.50)], .037, sides=8, steps=16, prof=lambda t: 1 + .08 * math.sin(t * 70)), box=True, side="R")
hb = lambda x, y, z, s_: F.both("arm|lower", "blade", beam(W_(x, y, z), s_, Rh, .10), box=True, side="R")
hb(0, 0, -.02, (.150, .235, .60)); hb(0, 0, -.40, (.185, .330, .26)); hb(0, 0, -.535, (.165, .295, .05)); F.both("arm|lower", "blade", blade([W_(0, .0, .26), W_(0, .0, .40), W_(0, .0, .505)], [.115, .135, .165], .060, tuple(Rh @ A3(0, 1, 0)), 20), box=True, side="R")
for y in (-.095, 0, .095):
    for x in (-.05, .05): F.both("arm|lower", "blade", tube([W_(x, y, -.55), W_(x, y, -.625)], .030, .002, 4, 2), box=True, side="R")
for z in (-.27, .16): F.both("arm|lower", T, beam(W_(0, 0, z), (.170, .255, .045), Rh), box=True, side="R")
F.both("arm|lower", "blade", tube([A(-1.44), A(-1.66)], .045, .002, 6, 3), box=True, side="R")
F.save(sys.argv[sys.argv.index("--") + 1])
