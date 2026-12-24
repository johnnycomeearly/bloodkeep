"""BRUTE: hell's butcher: three corpses sewn into one: a third arm on the ribs, a sack of leather stitched over half the face, a blood-stiff apron, a cleaver as long as an arm."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("brute", 1.16); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_pale", bone="foe_bone", dark="foe_black", cloth="foe_leather", eye="foe_glow_red", metal="foe_steel", wood="wood", raw="foe_flayed", iron="foe_iron"); F.reps = dict(cloth=1.5, metal=2, iron=2.5); F.rep = 1.5
def paint(part, mat, v, n):
    if mat == "skin":
        c = np.ones(3) * np.array([.92, .84, .80])
        if part.startswith("arm"): return c * (1 - smooth(1.2, .95, v[:, 1])[:, None] * np.array([.30, .72, .72]))
        if part == "head": return c * blood(v, (0, 1.79, -.13), (.07, .05, .07), 1)
        return c * blood(v, (.05, 1.20, -.18), (.22, .16, .14), 3)
    if mat == "metal": return blood(v, (ax * np.sign(v[:, :1].mean()), .75, -.30), (.05, .10, .16), 4)
    if mat == "cloth" and part == "torso": return blood(v, (0, .95, -.2), (.16, .30, .16), 5)
    return np.ones(3)
F.paint = paint; F.tris.update(torso=6500)
torso_shapes(F, m=.95, belly=.80, waist=1.14, chest=1.02); arm_shapes(F, m=1.15, thin=1.05); leg_shapes(F, m=.95, thin=1.05, foot="human", claws=.4)
grip(F, (ax, .910, -.020), (.25, -1, -.10), (-1, -.25, 0), 1.42, 1.35, .6, side="R", rw=.024); add_hand(F, "claw", 1.45, 1.30, .9, .7, side="L")
# third arm: out of the right ribs, reaching forward
a0, a1, a2, a3 = A3(X(.135), 1.36, -X(.03)), A3(X(.235), 1.235, -X(.140)), A3(X(.165), 1.10, -X(.330)), None; t3 = [L(a0, a1, X(.050), X(.038), .03), M(a0, a1, X(.036), X(.030), (0, .6, -1), .01), E(a1, X(.038), k=.015), L(a1, a2, X(.040), X(.024), .02), M(a1, a1 * .4 + a2 * .6, X(.034), X(.026), (1, .5, 0), .01)]; sh, nl = hand_shapes("claw", 1.30, 1.20, .9); d3 = a2 - a1; d3 /= np.linalg.norm(d3); z_ = -(d3 * .8 + A3(-.2, .1, -.5)); z_ /= np.linalg.norm(z_); y_ = A3(.3, 1, 0) - z_ * (A3(.3, 1, 0) @ z_); y_ /= np.linalg.norm(y_); R3 = np.stack([np.cross(y_, z_), y_, z_], 1); o3 = a2 - R3 @ A3(0, 0, .085)
F.skin["torso"] += t3 + moved(sh, o3, R3) + [rough(.0028, 36, 3), E((0, 1.68, X(.05)), (X(.12), .075, X(.075)), k=.04), E((X(.13), 1.70, X(.05)), (X(.060), .045, X(.055)), k=.03)]
for c_, r in nl: F.give("torso|main", "bone", tube([R3 @ q + o3 for q in c_], r, .0005, 6, 6, .72))
s = [M((-.008, 1.918, -.108), (-.074, 1.938, -.062), .014, .018, (0, .3, -1), .008), E((-.066, 1.866, -.066), (.032, .022, .034), k=.015), E((-.034, 1.896, -.112), (.019, .014, .022), k=.005, op="-"), E((-.090, 1.89, .015), (.013, .028, .020), k=.01)]
F.skin["head"] = [E((0, 1.940, .015), (.090, .076, .100), k=.02), E((0, 1.880, -.050), (.074, .054, .064), k=.025), L((0, 1.68, .03), (0, 1.88, .03), .088, .080, .05), E((0, 1.870, -.116), (.021, .016, .018), k=.010), E((-.009, 1.862, -.132), (.006, .006, .010), k=.003, op="-"), E((.009, 1.862, -.132), (.006, .006, .010), k=.003, op="-"), E((0, 1.808, -.090), (.052, .018, .060), k=.005, op="-"), rough(.0020, 60, 6)] + s + flipx(s)
j = [L((-.076, 1.828, .0), (-.072, 1.758, -.045), .024, .026, .015), L((-.072, 1.758, -.045), (-.030, 1.745, -.125), .026, .026, .015)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.745, -.125), (.042, .026, .026), k=.015), E((0, 1.755, -.065), (.055, .014, .062), k=.012), rough(.0016, 60, 7)]
F.body(); F.solid("head|main", "dark", [E((0, 1.810, -.065), (.048, .013, .055), k=0), E((-.034, 1.896, -.098), (.017, .013, .012), k=0)], 140, .004); F.solid("head|lower", "raw", [E((0, 1.768, -.075), (.042, .010, .050), k=.004)], 100, .005)
v = ell_cap(A3(-.034, 1.896, -.107), .0115, (1, .9, .8), 8, 6); F.give("head|main", "eye", v[:3], np.ones(3))
teeth(F, "head|main", 8, .070, 1.826, -.128, .045, .014, .0075, seed=1, fang=1.1); teeth(F, "head|lower", 9, .084, 1.762, -.136, .050, .024, .0085, True, seed=2, fang=2.0)
# leather sewn over the right half of the face, big stitches everywhere
def patch(u, v): a = .03 + u * 1.55; b = 1.850 + v * .165; r = np.interp(b, [1.84, 1.87, 1.90, 1.94, 1.98, 2.02], [.106, .110, .108, .104, .092, .058]); return np.sin(a) * r * 1.0, b, .012 - np.cos(a) * r * np.interp(b, [1.84, 1.88, 1.93, 2.02], [1.13, 1.17, 1.16, 1.10])
cloth(F, "head|main", "cloth", patch, 10, 9, (.5, .5), (0, 1.92, .02), .008); e = np.linspace(0, 1, 9); stitches(F, "head|main", np.stack(patch(np.zeros(9), e), 1) - A3(0, 0, .004), "bone", .013, 6, .0032); stitches(F, "head|main", np.stack(patch(e, np.zeros(9)), 1) - A3(0, 0, .003), "bone", .012, 6, .0032)
for pts in ([(-.16, 1.60), (-.06, 1.46), (.03, 1.38), (.16, 1.40)], [(-.10, 1.30), (-.06, 1.18), (-.07, 1.06)], [(.02, 1.62), (.06, 1.52), (.05, 1.43)]): stitches(F, "torso|main", [on_skin(F, "torso", X(x), y) - A3(0, 0, .003) for x, y in pts], "dark", .024, 8, .0055)
r3 = [a0 + frame(a1 - a0, (0, 0, -1)) @ (A3(math.cos(a), .15, math.sin(a)) * X(.058)) for a in np.linspace(0, math.tau, 15)]; F.give("torso|main", "raw", tube(r3, .010, sides=5, steps=16))
for i in range(0, 14, 2): d = (a1 - a0) / np.linalg.norm(a1 - a0); F.give("torso|main", "dark", tube([r3[i] - d * .022, r3[i] + (r3[i] - a0) * .1, r3[i] + d * .022], .0050, sides=4, steps=3))
for i in range(5): y = 1.66 - i * .085; F.give("torso|main", "bone", tube([(0, y, X(.105)), (0, y + .025, X(.165)), (0, y + .075, X(.195))], .022, .001, 6, 5, 1.2))
# apron with straps, hooks and chains
hem = ragged(18, .82, 1.0, 97, .12)
def apron(u, v): t = v * hem(u); y = 1.34 - t * .98; a = (u - .5) * np.interp(y, [.3, .9, 1.05, 1.34], [2.0, 2.0, 1.9, .95]); w = np.interp(y, [.3, .8, 1.02, 1.15, 1.34], [.205, .190, .185, .195, .178]); d = np.interp(y, [.3, .8, 1.02, 1.15, 1.34], [.215, .205, .222, .238, .176]); return np.sin(a) * X(w), y, X(.012) - np.cos(a) * X(d) - .006 * np.sin(u * 15 + v * 5) * v
cloth(F, "torso|main", "cloth", apron, 18, 14, (1.0, 1.6), (0, .9, .2), .012)
F.give("torso|main", "cloth", tube([(math.sin(a) * X(.196), 1.000, X(.012) - math.cos(a) * X(.128 + .100 * max(0, math.cos(a)) ** .5)) for a in np.linspace(0, math.tau, 25)], .024, sides=6, steps=28, flat=.45))
for s_ in (-1, 1): F.give("torso|main", "cloth", tube(bend([A3(s_ * X(.080), 1.335, -X(.175)), *[on_skin(F, 'torso', s_ * X(x), y) - A3(0, 0, .012) for x, y in ((.085, 1.42), (.095, 1.50), (.102, 1.58), (.106, 1.64))], (s_ * X(.110), 1.70, X(.02)), (s_ * X(.04), 1.45, X(.140))], 12), .019, sides=6, steps=18, flat=.35)); q = A3(s_ * X(.150), .985, -X(.165)); F.give("torso|main", "iron", tube(bend([q, q + A3(0, -.09, -.01), q + A3(0, -.155, -.05), q + A3(0, -.125, -.095), q + A3(0, -.085, -.095)], 10), .0085, .001, 6, 14))
hb = ragged(26, .6, 1.0, 98, .2)
def seat(u, v): a = .75 + u * (math.tau - 1.5); t = v * hb(u); y = 1.0 - t * .52; r = 1 + .16 * t; return np.sin(a) * X(.176) * r, y, X(.012) - np.cos(a) * X(np.interp(y, [.45, .75, 1.0], [.150, .168, .134])) * r * (1 + .05 * np.sin(u * 40))
cloth(F, "torso|main", "cloth", seat, 26, 7, (1.8, .9), (0, .8, 0), .010)
# cleaver (right hand): heavy, notched, with a hole
q = lambda x, y, z: A3(ax + x, 1.35 + y, z); F.both("arm|lower", "wood", tube([q(0, -.440, .095), q(0, -.440, -.110)], .021, sides=8, steps=8, prof=lambda t: 1 + .18 * math.cos(t * 6.2)), box=True, side="R"); F.both("arm|lower", "iron", tube([q(0, -.44, -.095), q(0, -.44, -.125)], .029, sides=8, steps=2), box=True, side="R")
O = [(-.425, -.12), (-.415, -.30), (-.420, -.50), (-.445, -.525), (-.60, -.530), (-.685, -.500), (-.680, -.430), (-.655, -.415), (-.682, -.395), (-.690, -.28), (-.668, -.265), (-.688, -.245), (-.672, -.140), (-.640, -.125), (-.500, -.118)]; n_ = len(O); V = []
for s_, b in ((1, 0), (-1, 0)): V += [q(s_ * .011 * (1 if y > -.60 else .12), y, z) for y, z in O]
V += [q(.011, -.50, -.32), q(-.011, -.50, -.32)]; f = []
for i in range(n_): e_ = (i + 1) % n_; f += [(i, e_, e_ + n_), (i, e_ + n_, i + n_), (2 * n_, e_, i), (2 * n_ + 1, i + n_, e_ + n_)]
V = np.array(V); f = np.array(f); fc = V[f].mean(1); nn = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]); bad = np.sum(nn * (fc - q(0, -.53, -.32)), 1) < 0; f[bad] = f[bad][:, ::-1]; F.both("arm|lower", "metal", hard(V, f, 25), box=True, side="R"); F.both("arm|lower", "dark", tube([q(-.0125, -.455, -.475), q(.0125, -.455, -.475)], .015, sides=8, steps=2), box=True, side="R")
F.both("arm|lower", "cloth", lathe([(1.10, X(.044), X(.044), X(.044)), (1.19, X(.052), X(.052), X(.052)), (1.265, X(.060), X(.060), X(.058))], 14, c=(ax, -.018), thick=.010), box=True)
F.save(sys.argv[sys.argv.index("--") + 1])
