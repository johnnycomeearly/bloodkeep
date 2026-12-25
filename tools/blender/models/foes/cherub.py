"""CHERUB: a chubby baby from a church ceiling gone wrong: rosy human skin, rolls of fat, a big round head and a loincloth, but black eyes with a gold spark and too many little teeth."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("cherub", 1.28); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]; P = "metal"
F.slots = dict(skin="foe_baby", bone="foe_hair_gold", dark="foe_black", cloth="foe_white", eye="foe_glow_gold", metal="foe_gold", wood="foe_feather_white", teeth="foe_bone", sash="foe_tabard", strap="foe_leather", string="foe_shroud"); F.reps = dict(metal=2, bone=3, cloth=1.4)
def paint(part, mat, v, n):
    if mat != "skin": return np.ones(3)
    x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]; spot = lambda cx, cy, r, w: np.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / r ** 2)) * w
    if part == "head": q = spot(.066, 1.850, .030, .9) * (z < -.03) + spot(0, 1.868, .014, .5) * (z < -.12)
    elif part.startswith("arm"): q = spot(ax_, 1.33, .06, .45) + .55 * smooth(1.05, .95, y)
    elif part.startswith("leg"): q = spot(-lx, .40, .07, .55) * (z < 0) + .5 * smooth(.10, .02, y)
    else: q = spot(0, 1.10, .10, .22) * (z < 0)
    return 1 - np.clip(q, 0, 1)[:, None] * np.array([.05, .36, .34])  # rosy cheeks, nose, elbows, knees, fingers and toes
ax_ = -ax; F.paint = paint; F.tris.update(torso=3000, arm=1100, leg=1300, head=4200, jaw=1100); F.own.update(armr=.074, legr=.098); F.rj = dict(arm=.115, leg=.135, neck=.10); F.blend = .03
# round belly, soft chest, no neck, big bottom
s = [E((-.250, 1.530, .004), (.115, .085, .100), (0, 0, .5), k=.08), E((-.215, 1.005, .020), (.115, .070, .150), (0, 0, .25), k=.03), E((-.110, .885, .105), (.135, .125, .120), k=.03)]
F.skin["torso"] = [E((0, 1.430, .000), (.275, .215, .195), k=.03), E((0, 1.150, -.050), (.335, .260, .275), k=.09), E((0, .910, .010), (.285, .160, .205), k=.05), E((0, 1.600, .005), (.200, .090, .135), k=.06)] + s + flipx(s) + [E((0, 1.100, -.330), (.020, .024, .040), k=.016, op="-")]
# arms and legs in fat rolls, creases at every joint
F.skin["arm"] = [L((-.345, 1.535, 0), (ax, 1.395, 0), .088, .094, .03), E((ax, 1.268, -.008), (.098, .078, .096), k=.012), E((ax, 1.175, -.016), (.086, .066, .084), k=.012), L((ax, 1.13, -.024), (ax, 1.055, -.030), .058, .050, .016)]
F.skin["leg"] = [E((lx + .004, .720, .004), (.165, .150, .165), k=.03), E((lx, .535, -.014), (.148, .170, .148), k=.03), L((lx, .43, -.025), (lx, .33, -.022), .112, .110, .03), E((lx, .240, -.008), (.126, .115, .130), k=.02), L((lx, .14, .012), (lx, .06, .012), .076, .074, .012), E((lx, .058, .018), (.080, .062, .082), k=.015), L((lx, .058, -.01), (lx + .004, .048, -.095), .066, .056, .02)] + [E((lx + .054 - .026 * i, .038, -.150 + .009 * abs(i - .4)), .0245 - .0024 * i, k=.006) for i in range(5)]
grip(F, (ax, .905, -.020), (.25, -1, -.10), (-1, -.25, 0), 1.30, 2.0, 0, side="L", rw=.034, long=.86); add_hand(F, "relax", 1.30, 2.0, 0, .7, side="R", long=.72)
# baby face: high round forehead, big low eyes, fat cheeks, button nose, tiny chin with a second one below
s = [E((-.062, 1.846, -.066), (.054, .044, .050), k=.026), E((-.046, 1.887, -.114), (.031, .031, .028), k=.010, op="-"), L((-.070, 1.919, -.090), (-.024, 1.915, -.114), .007, .007, .014), E((-.122, 1.880, .012), (.013, .025, .019), (0, .3, .1), k=.008)]
F.skin["head"] = [E((0, 1.935, .008), (.126, .104, .126), k=.03), E((0, 1.866, -.036), (.104, .062, .080), k=.035), E((0, 1.800, .020), (.098, .050, .085), k=.03), L((0, 1.72, .012), (0, 1.86, .010), .080, .085, .03), E((0, 1.868, -.126), (.0140, .0105, .012), k=.010), E((0, 1.823, -.108), (.034, .012, .045), k=.005, op="-")] + s + flipx(s)
s = [E((-.056, 1.806, -.042), (.040, .028, .044), k=.02)]
F.skin["jaw"] = [E((0, 1.796, -.070), (.052, .026, .048), k=.015), E((0, 1.792, -.112), (.022, .017, .016), k=.010), E((0, 1.766, -.050), (.062, .020, .050), k=.008)] + s + flipx(s) + [E((0, 1.824, -.092), (.027, .010, .045), k=.004, op="-")]
F.body(); F.solid("head|main", "dark", [E((-.046, 1.887, -.085), (.032, .032, .018), k=0), E((.046, 1.887, -.085), (.032, .032, .018), k=0), E((0, 1.824, -.066), (.034, .010, .042), k=0)], 220, .004); eyes(F, (-.045, 1.886, -.1005), .0095)
teeth(F, "head|main", 10, .056, 1.832, -.124, .055, .0085, .0034, mat="teeth", seed=2, fang=1.35); teeth(F, "head|lower", 10, .052, 1.812, -.114, .052, .0085, .0034, True, mat="teeth", seed=3, fang=1.3)
P_, N_ = F.scatter("head", 130, 4, lambda p, n: (p[:, 1] > 1.87) & ((p[:, 2] > -.030) | (p[:, 1] > 1.985)))
for i, (p, n) in enumerate(zip(P_, N_)): Q = frame(n, (0, 1, .2)); a = np.linspace(0, 9, 13); r = np.linspace(.024, .004, 13); F.give("head|main", "bone", tube([p + Q @ A3(math.cos(t) * q, .008 + .0022 * t, math.sin(t) * q) for t, q in zip(a, r)], .010, .004, 5, 13))
hc = A3(0, 2.098, .02); F.give("head|main", P, tube([hc + rot(.22, 0, .10) @ A3(math.sin(a) * .098, 0, math.cos(a) * .098) for a in np.linspace(0, math.tau, 25)], .0085, sides=6, steps=24))
for i in range(8): a = i * math.tau / 8; q = hc + rot(.22, 0, .10) @ A3(math.sin(a) * .098, 0, math.cos(a) * .098); F.give("head|main", P, tube([q, q + A3(math.sin(a) * .014, .046, math.cos(a) * .014)], .007, .001, 5, 2))
# loincloth under the belly, sash, strap of the quiver: laid onto the skin
g_, D_, _ = F.fields["torso"]
def skin_r(o, d, lift):
    """how far the skin is from each point o along d"""
    r = np.linspace(.05, .46, 140); q = np.stack([g_.at(D_, o + d * t) for t in r]); q[-1] = 1; return r[(q > 0).argmax(0)] + lift
def belt(o, R, lift, n=36): a = np.linspace(0, math.tau, n + 1); d = np.stack([np.sin(a), 0 * a, -np.cos(a)], 1) @ R.T; o = np.broadcast_to(A3(*o), d.shape); return o + d * skin_r(o, d, lift)[:, None]
hem = ragged(30, .80, 1.0, 91, .10)
def wrap(u, v): a = u * math.tau; y = .985 - v * hem(u) * .40 + .030 * np.cos(a) * -(1 - v); d = np.stack([np.sin(a), 0 * a, -np.cos(a)], 1); o = np.stack([0 * a, np.maximum(y, .90), 0 * a + .01], 1); r = skin_r(o, d, .012) + .075 * v ** 1.5 * (1 + .5 * folds(a, 9, (8, 13, 19))) + .008 * folds(a, 5, (7, 11, 17)); return o[:, 0] + d[:, 0] * r, y, o[:, 2] + d[:, 2] * r
cloth(F, "torso|main", "cloth", wrap, 38, 10, (2.4, .8), (0, .8, 0), .009, dark=.55)
F.give("torso|main", "sash", tube(belt((0, .965, .01), rot(.10, 0, .06), .014), .026, sides=6, steps=36, flat=.6)); hs = ragged(6, .6, 1, 92, .3); tail = lambda u, v: (lambda q: (q[0] * 1.07, q[1], q[2] * 1.09))(wrap((.60 + (u - .5) * .32) / math.tau, v * .9 * hs(u))); cloth(F, "torso|main", "sash", tail, 6, 7, (.4, .8), (0, .8, .1), .008)
F.give("torso|main", "strap", tube(belt((0, 1.36, .01), rot(0, 0, .72), .006), .017, sides=6, steps=40, flat=.45))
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
    for l in F.parts[kk].values(): l[:] = [((v - A3(0, -.09, 0)) * A3(2.02, 1.92, 1.95) + A3(0, -.130, .015), *q) for v, *q in l]
F.save(sys.argv[sys.argv.index("--") + 1])
