"""THE DAMAGE: torn stumps (arm, leg, neck), wounds (shot crater, deep hole to the bone, sword gash, stab hole), the opened chest and pieces of meat.
All in units of about 1; the game sizes them. Stumps: cut face +y. Wounds: out of the skin = +z (skin at 0). Chest: front -z, skin at 0, the hole in the skin has a radius of .60."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
class Gore(Foe):
    def rc(s, p): return A3(0, 0, 0)
F = Gore("gore", .9, 1.0); F.reps = dict(flesh=1.6, bone=1.2, organ=1.6, wound=1.3); g = np.random.default_rng(5); pi, tau = math.pi, math.tau
ring = lambda a, r, y=0.: A3(math.cos(a) * r, y, math.sin(a) * r)
FAT = np.array([1, .80, .42]); DARK = np.array([.30, .10, .10])
def paint(part, mat, v, n):
    """dried dark blood low down, wet and bright in the cut; marrow and old blood on bone"""
    q = sum(np.sin(v @ w) for w in np.random.default_rng(len(part)).normal(0, 9, (5, 3)))[:, None] / 5
    if part.startswith("stump"):
        if mat == "bone": t = np.clip(.9 - v[:, 1:2] * 1.6 + q * .5, 0, 1); return 1 - t * np.array([.25, .72, .74])
        if mat == "flesh": return np.clip(.70 + v[:, 1:2] * .7 + q * .22, .25, .9) * np.ones(3)
    if mat == "bone": return 1 - np.clip(.45 + q * .9, 0, 1) * np.array([.22, .66, .70])
    return np.clip(.66 + q * .22, .35, .9) * np.ones(3)
F.paint = paint
def bone_end(at, r, up, seed, hollow=True, lean=(0, 0, 0)):
    """a snapped bone: shaft, splinters, open marrow"""
    h = np.random.default_rng(seed); at = A3(*at); d = A3(*lean) + A3(0, 1, 0); d /= np.linalg.norm(d); o = [L(at - d * .22, at + d * up, r, r * .92, .02)]; R = frame(d, (0, 0, 1))
    for i in range(5): a = i / 5 * tau + h.uniform(-.3, .3); p = at + d * up + R @ (ring(a, r * .66)); o.append(L(p - d * .05, p + d * h.uniform(.05, .22) + R @ ring(a, r * .1), r * .34, .008, .01))
    if hollow: o.append(E(at + d * (up + .05), (r * .56, .16, r * .56), R, k=.01, op="-"))
    return o, at + d * (up - .05), R
def muscle(c, r, h, seed):
    """cut ends of muscle: a cushion made of bundles"""
    return [E(A3(*c) + ring(a, r * .55, q * .02), (r * .50, h * (1 + .3 * q), r * .46), k=.012) for a, q in zip(np.linspace(0, tau, 6)[:5] + seed, np.random.default_rng(seed).normal(0, 1, 5))] + [E(c, (r * .6, h, r * .6), k=.02)]
def flaps(key, n, r, y, l, seed, down=.0):
    """torn skin round the edge, folded outward and hanging"""
    h = np.random.default_rng(seed); o = []
    for i in range(n):
        a = i / n * tau + h.uniform(-.2, .2); w = tau * r / n * h.uniform(.38, .62); ln = l * h.uniform(.5, 1.25); t = ring(a + pi / 2, 1); pts = [ring(a, r * .97, y - .10), ring(a, r * 1.02, y + ln * .35), ring(a, r * (1.10 + ln * .5), y + ln * .45), ring(a, r * (1.12 + ln * .9), y + ln * .1 - down)]
        for j in range(3): o.append(E((pts[j] + pts[j + 1]) / 2, (w * (1 - .28 * j), np.linalg.norm(pts[j + 1] - pts[j]) * .68, .026), frame(pts[j + 1] - pts[j], ring(a, 1)), k=.03))
    return o
def vessel(key, p, d, l, r, seed, mat="organ"): h = np.random.default_rng(seed); q = [A3(*p)]; d = A3(*d); [q.append(q[-1] + (d + h.normal(0, .35, 3)) * l / 4) for _ in range(4)]; F.give(key, mat, tube(q, r, r * .75, 6, 10)); F.give(key, "wound", ell_cap(q[-1], r * .72, (1, 1, 1), 6, 4)[:3], np.ones(3) * .25)
def strand(key, p, q, r, seed, mat="wound", sag=.12): h = np.random.default_rng(seed); p, q = A3(*p), A3(*q); F.give(key, mat, tube([p, (p * 2 + q) / 3 + h.normal(0, .03, 3), (p + q * 2) / 3 - A3(0, sag, 0), q - A3(0, sag * 1.4, 0)], r, r * .25, 5, 8, 1, lambda t: 1 + .35 * math.sin(t * 9 + seed)))
def stump(key, groups, bones, seed, r=.47):
    out = [L((0, -.62, 0), (0, -.10, 0), r * .92, r * 1.0, .02), E((0, .13, 0), (r * 1.3, .20, r * 1.3), k=.05, op="-")] + flaps(key, 9, r, -.03, .24, seed) + [rough(.012, 11, seed)]; F.solid(key, "flesh", out, 1150, .022)
    F.solid(key, "bone", [E((0, -.085, 0), (r * .97, .055, r * .97), k=.01), rough(.012, 22, seed + 1)], 180, .025); F.parts["gore|" + key]["bone"][-1] = (*F.parts["gore|" + key]["bone"][-1][:4], F.parts["gore|" + key]["bone"][-1][4] * 0 + FAT * .8)   # a ring of fat under the skin
    F.solid(key, "wound", sum([muscle(c, q, h, seed + i) for i, (c, q, h) in enumerate(groups)], [E((0, -.10, 0), (r * .88, .07, r * .88), k=.02)]) + [rough(.010, 30, seed + 2)], 900, .017)
    for i, (c, br, up, lean) in enumerate(bones): s_, m, R = bone_end(c, br, up, seed + 9 + i, lean=lean); F.solid(key, "bone", s_ + [rough(.004, 26, 3)], 300, .013); F.give(key, "organ", ell_cap(m, br * .60, (1, .5, 1), 8, 5)[:3])
    h = np.random.default_rng(seed + 50)
    for i in range(7): a = h.uniform(0, tau); strand(key, ring(a, r * h.uniform(.35, .8), .02), ring(a + h.uniform(-.4, .4), r * h.uniform(1.0, 1.35), h.uniform(.02, .22)), h.uniform(.014, .032), seed + i, "wound" if i % 3 else "flesh")
# arm: one bone; leg: thick bone, four muscles; neck: spine, windpipe, gullet, big vessels
stump("stump", [((-.22, .0, -.12), .21, .10), ((.20, .0, -.15), .20, .085), ((.02, .0, .23), .24, .105)], [((.01, 0, .0), .125, .25, (.06, 0, .05))], 11)
for p, d in (((-.02, .02, -.26), (.1, 1, -.2)), ((.27, .02, .06), (.5, 1, .1)), ((-.23, .02, .14), (-.4, .9, .3))): vessel("stump", p, d, .22, .034, int(abs(p[0]) * 99) + 1)
stump("stump_leg", [((-.24, .0, -.15), .21, .10), ((.0, .0, -.27), .20, .115), ((.25, .0, -.11), .21, .09), ((-.17, .0, .21), .22, .10), ((.19, .0, .20), .22, .11)], [((.0, 0, -.01), .150, .24, (-.07, 0, .04))], 23, .48)
for p, d in (((.12, .02, .05), (.4, 1, .2)), ((-.20, .02, .02), (-.5, .9, .1)), ((.08, .02, .33), (.1, .8, .6))): vessel("stump_leg", p, d, .24, .038, int(abs(p[0]) * 99) + 3)
stump("stump_neck", [((-.26, .0, .0), .19, .10), ((.26, .0, .0), .19, .10), ((-.17, .0, .24), .19, .09), ((.17, .0, .24), .19, .09)], [], 37, .46)
F.solid("stump_neck", "bone", sum([[E((0, y, .12), (.115, .062, .100), k=.02), L((-.19, y, .15), (.19, y, .15), .032, .032, .02), L((0, y, .18), (0, y - .05, .32), .035, .018, .02)] for y in (-.03, .13, .29)], []) + [E((0, .34, .20), (.040, .12, .034), k=.01, op="-"), rough(.006, 24, 4)], 620, .014); F.give("stump_neck", "organ", tube([(0, .28, .20), (.01, .42, .21), (.07, .50, .18), (.12, .47, .12)], .030, .010, 6, 10))
F.solid("stump_neck", "flesh", sum([[E((0, y, -.22), (.118 + .012 * (i % 2), .034, .108 + .012 * (i % 2)), k=.012)] for i, y in enumerate(np.linspace(-.06, .22, 7))], []) + [E((0, .24, -.22), (.082, .22, .072), k=.01, op="-"), rough(.006, 24, 5)], 420, .014); F.give("stump_neck", "wound", ell_cap(A3(0, .09, -.22), .085, (1, .3, .9), 10, 5)[:3], np.ones(3) * .12)
for s_ in (-1, 1): vessel("stump_neck", (s_ * .17, .0, -.14), (s_ * .3, 1.1, -.2), .30, .044, 6 + s_); vessel("stump_neck", (s_ * .24, .0, -.06), (s_ * .5, .8, .1), .20, .030, 16 + s_)
# --- wounds
def star(n, r, seed, z=.02, w=.09):
    """thin splashes running out from the wound"""
    h = np.random.default_rng(seed); o = []
    for i in range(n): a = i / n * tau + h.uniform(-.2, .2); l = r * h.uniform(.72, 1.25); q = w * h.uniform(.6, 1.2); d = A3(math.cos(a), math.sin(a), 0); o += [L(d * .3 + A3(0, 0, z), d * l + A3(0, 0, z * .4), q * .55, q * .16, .02), E(d * l + A3(0, 0, z * .4), q * .30, k=.02)]
    return o
def crater(key, r, rim, seed, deep=False, sq=1.0):
    h = np.random.default_rng(seed); o = star(9, .56, seed)
    for i in range(9): a = i / 9 * tau; q = r * h.uniform(.92, 1.12); d = A3(math.cos(a) * q, math.sin(a) * q * sq, 0); t = A3(-math.sin(a), math.cos(a) * sq, 0); o.append(E(d + A3(0, 0, rim * h.uniform(.35, .75)), (r * .20, r * .42, rim * h.uniform(.7, 1.15)), frame(t, (0, 0, 1)) @ rot(0, 0, 0), k=.035))
    F.solid(key, "flesh", o + [E((0, 0, rim), (r * .84, r * .84 * sq, rim * 1.3), k=.03, op="-"), rough(.012, 18, seed)], 620, .017)
    F.solid(key, "wound", [E((0, 0, -.02), (r * 1.0, r * 1.0 * sq, .055), k=.02)] + [E((math.cos(a) * r * .66, math.sin(a) * r * .66 * sq, .035), (r * .27, r * .24, .05), (0, 0, a), k=.02) for a in np.linspace(0, tau, 8)[:7]] + [E((0, 0, .10), (r * .42, r * .42 * sq, .11), k=.02, op="-"), rough(.012, 30, seed + 1)], 420, .015)
    k_ = f"gore|{key}"; v, f, n, u, c = F.parts[k_]["wound"][-1]; t = smooth(r * .15, r * .75, np.hypot(v[:, 0], v[:, 1] / sq))[:, None]; F.parts[k_]["wound"][-1] = (v, f, n, u, c * (.16 + .84 * t))   # pitch black in the middle
    for i in range(5): a = h.uniform(0, tau); d = A3(math.cos(a), math.sin(a) * sq, 0); F.give(key, "wound", tube([d * r * .85 + A3(0, 0, .06), d * r * .4 + A3(0, 0, .10), d * r * .05 + h.normal(0, .06, 3) * [1, 1, 0] + A3(0, 0, .055)], .024, .007, 5, 6))
crater("wound", .34, .115, 41); F.solid("wound", "bone", [L((-.14, .05, .02), (-.03, .13, .17), .034, .006, .01), L((.16, -.08, .02), (.10, .0, .13), .028, .005, .01)], 70, .012)
crater("wound_deep", .43, .150, 53)
for i, y in enumerate((-.17, .06, .27)):  # broken ribs or bone showing in the deep one
    w = .37 * math.sqrt(max(.05, 1 - (y / .43) ** 2)); s_ = [L((-w, y - .03, .06), (-.09 + .05 * i, y, .105), .044, .036, .01), L((w, y + .02, .06), (.10 + .04 * i, y + .02, .10), .042, .034, .01)]; [s_.append(L(q[0], q[1], .026, .004, .008)) for q in (((-.09 + .05 * i, y, .105), (-.02 + .05 * i, y + .035, .135)), ((.10 + .04 * i, y + .02, .10), (.05 + .04 * i, y - .02, .13)))]; F.solid("wound_deep", "bone", s_ + [rough(.004, 26, i)], 150, .012)
F.solid("wound_deep", "organ", [E((.06, -.06, .045), (.16, .13, .06), k=.03), E((-.12, .16, .04), (.12, .10, .05), k=.03), rough(.012, 20, 8)], 160, .016); strand("wound_deep", (-.2, -.26, .10), (-.13, -.52, .09), .028, 3, "organ", .05); strand("wound_deep", (.12, -.28, .11), (.17, -.60, .08), .022, 5, "wound", .05)
def gash():
    """a sword cut along x: 1.8 long, gaping, lips curled, layers of fat and muscle inside"""
    h = np.random.default_rng(7); W = lambda x: .165 * max(0, 1 - (abs(x) / .92) ** 2.2) ** .7; o = []; xs = np.linspace(-.90, .90, 22)
    for s_ in (-1, 1):
        p = [A3(x, s_ * (W(x) + .030) + h.uniform(-.012, .012), .045 + .05 * W(x) / .165 * h.uniform(.7, 1.3)) for x in xs]; o += chain(p, .050, .050, .02) + [L(p[i], p[i] + A3(h.uniform(-.05, .05), s_ * h.uniform(.05, .17), -.03), .034, .010, .02) for i in range(1, 21, 2)]
    F.solid("gash", "flesh", o + [rough(.010, 22, 9)], 760, .017); q = [];
    for s_ in (-1, 1): q += chain([A3(x, s_ * W(x) * .70, .040) for x in xs[1:-1]], .036, .036, .01)
    F.solid("gash", "bone", q + [rough(.008, 34, 10)], 200, .016); v, f, n, u, c = F.parts["gore|gash"]["bone"][-1]; F.parts["gore|gash"]["bone"][-1] = (v, f, n, u, c * 0 + FAT * .75); m = [L(A3(x, -W(x) * .55, .01), A3(x + .05, W(x) * .55, .01), .030, .030, .012) for x in xs[2:-2]]; F.solid("gash", "wound", m + [rough(.006, 40, 11)], 330, .015); v, f, n, u, c = F.parts["gore|gash"]["wound"][-1]; F.parts["gore|gash"]["wound"][-1] = (v, f, n, u, c * np.where(np.abs(v[:, 1:2]) < .045, .28, .95))
    F.give("gash", "wound", (ell_cap(A3(0, 0, .0), .86, (1, .145, .02), 16, 5))[:3], np.ones(3) * .10)
    for i in range(6): x = -.55 + i * .22 + h.uniform(-.05, .05); F.give("gash", "wound", tube([(x, -W(x), .055), (x + .04, 0, .045), (x + .02, W(x), .06)], .014, .010, 5, 6))
    for x, l in ((-.42, .30), (.05, .46), (.38, .24)): strand("gash", (x, -W(x) * .8, .07), (x + .03, -W(x) - l, .035), .030, int(l * 50), "wound", 0)
gash()
def hole():
    h = np.random.default_rng(3); o = star(7, .50, 71, .02, .08) + [E(A3(math.cos(a) * .27, math.sin(a) * .27, .06), (.085, .12, .085 * h.uniform(.8, 1.2)), (0, 0, a), k=.03) for a in np.linspace(0, tau, 9)[:8]]; F.solid("hole", "flesh", o + [E((0, 0, .12), (.20, .20, .2), k=.02, op="-"), rough(.010, 22, 2)], 460, .016); v = ell_cap(A3(0, 0, .0), .25, (1, 1, .16), 12, 5); F.give("hole", "wound", v[:3], np.ones(3) * .13); F.solid("hole", "wound", [E(A3(math.cos(a) * .19, math.sin(a) * .19, .035), (.05, .08, .05), (0, 0, a), k=.02) for a in np.linspace(.3, tau + .3, 8)[:7]], 160, .015); strand("hole", (0, -.18, .07), (.03, -.62, .03), .034, 4, "wound", 0); strand("hole", (.09, -.17, .07), (.12, -.44, .03), .022, 6, "wound", 0)
hole()
# --- the opened chest
def chest():
    k = "ribcage"; h = np.random.default_rng(12); R0 = .60; Z = lambda x, y: .62 * x * x * 1.2 + .10 * y * y; o = []; n = 22
    for i in range(n):  # rolled, torn edge that follows the round of the chest
        a = i / n * tau; b = (i + 1) / n * tau; q = R0 * h.uniform(.96, 1.05); p, p2 = [A3(math.cos(t) * R0 * 1.0, math.sin(t) * R0 * 1.0, Z(math.cos(t) * R0, math.sin(t) * R0) - .02) for t in (a, b)]; o.append(L(p, p2, .085 * h.uniform(.8, 1.2), .085, .03)); d = A3(math.cos(a), math.sin(a), 0)
        if i % 2: e = p + d * h.uniform(.10, .26) + A3(0, 0, -.10 * h.uniform(.4, 1.2)); o.append(E((p + e) / 2, (.095, np.linalg.norm(e - p) * .7, .034), frame(e - p, (0, 0, -1)), k=.03))
    F.solid(k, "flesh", o + [rough(.014, 14, 13)], 1000, .026)
    # the dark bowl behind it, seen from the front only
    V, Q = [], []; m = 9
    for j in range(m):
        t = j / (m - 1); r = R0 * 1.14 * math.cos(t * pi / 2) ** .6 if j < m - 1 else .02; z = .02 + .72 * math.sin(t * pi / 2)
        for i in range(24): a = i / 24 * tau; x, y = math.cos(a) * r, math.sin(a) * r; V.append((x, y, z + Z(x, y) * (1 - t) + .02 * math.sin(a * 9 + j * 2)))
    for j in range(m - 1):
        for i in range(24): a, b = j * 24 + i, j * 24 + (i + 1) % 24; Q += [(a, b, b + 24), (a, b + 24, a + 24)]
    V = np.array(V); Q = np.array(Q); N = normals(V, Q)
    if N[24 * 7, 2] > 0: Q, N = Q[:, ::-1], -N
    F.give(k, "wound", (V, Q, N), np.clip(1.0 - V[:, 2:3] * 1.15, .16, 1) * np.ones(3)); F.solid(k, "bone", sum([[E((0, y, .60), (.095, .060, .085), k=.02), L((-.16, y, .62), (.16, y, .62), .030, .030, .02)] for y in np.linspace(-.42, .50, 7)], []), 420, .022)
    for i in range(6):  # ribs: whole on the outside, snapped toward the middle, some bent out
        y = .47 - i * .155
        for s_ in (-1, 1):
            w = math.sqrt(max(.02, R0 ** 2 - (y * .92) ** 2)); e = h.uniform(.10, .30); b_ = h.uniform(-.17, .03) * (1 if i > 0 else .3); p = bend([(s_ * (w + .10), y - .06, .30), (s_ * w * .93, y - .02, .17), (s_ * (w * .62 + e * .15), y + .02, .055 + b_ * .3), (s_ * max(.09, w * .55 - e * .3), y + .01, .02 + b_)], 6); q = chain(p, .044, .036, .015); d = p[-1] - p[-2]; d /= np.linalg.norm(d); q += [L(p[-1], p[-1] + d * h.uniform(.05, .11) + A3(0, .02 * s_, 0), .026, .004, .008), L(p[-1] + A3(0, -.02, 0), p[-1] + d * .05 + A3(0, -.035, 0), .020, .004, .008)]; F.solid(k, "bone", q + [rough(.005, 20, i)], 130, .018)
    F.solid(k, "bone", [L((-.17, .44, .02), (-.13, .10, -.05), .052, .046, .02), L((-.13, .10, -.05), (-.115, .0, -.07), .040, .008, .01), rough(.007, 20, 3)], 150, .017)
    for s_, sy in ((-1, 1), (1, .86)): F.solid(k, "flesh", [E((s_ * .29, .20, .36), (.19, .31 * sy, .17), (0, 0, s_ * .12), k=.03), E((s_ * .27, -.02, .33), (.17, .17, .15), k=.04), L((s_ * .10, .16, .22), (s_ * .46, .05, .24), .010, .010, .02, "-"), rough(.012, 16, 6 + s_)], 330, .024); v, f, n_, u, c = F.parts["gore|" + k]["flesh"][-1]; F.parts["gore|" + k]["flesh"][-1] = (v, f, n_, u, c * [.62, .42, .46])
    F.solid(k, "organ", [E((.03, .08, .16), (.135, .165, .13), (0, 0, .45), k=.03), E((-.03, .19, .15), (.09, .07, .09), k=.03), L((-.02, .20, .16), (-.08, .36, .20), .045, .038, .02), L((.05, .20, .17), (.09, .40, .22), .040, .034, .02), rough(.007, 20, 7)], 380, .016); v, f, n_, u, c = F.parts["gore|" + k]["organ"][-1]; F.parts["gore|" + k]["organ"][-1] = (v, f, n_, u, np.clip(c * 2.4, 0, 1)); [F.give(k, "wound", tube(q, .010, .004, 4, 7)) for q in ([(-.06, .16, .05), (-.02, .06, .025), (.05, -.04, .04)], [(.08, .18, .06), (.07, .08, .03), (.11, .0, .06)])]
    # guts pushing out below
    p = [(-.34 + .68 * t, -.27 - .10 * t + .09 * math.sin(t * 13), .04 - .10 * math.sin(t * 6)) for t in np.linspace(0, 1, 9)] + [(.26 - .50 * t, -.45 - .10 * t + .06 * math.cos(t * 11), -.10 - .07 * math.sin(t * 5)) for t in np.linspace(0, 1, 8)] + [(-.20 + .1 * t, -.60 - .34 * t, -.13 + .02 * t) for t in np.linspace(.15, 1, 4)] + [(-.04, -1.00, -.12), (.05, -.92, -.13), (.09, -.74, -.14), (.12, -.55, -.10)]
    F.give(k, "flesh", tube(bend(p, 70), .072, .062, 7, 70, 1, lambda t: 1 + .13 * math.sin(t * 190))); v, f, n_, u, c = F.parts["gore|" + k]["flesh"][-1]; F.parts["gore|" + k]["flesh"][-1] = (v, f, n_, u, np.clip(c * [1.0, .66, .62], 0, 1)); F.solid(k, "organ", [E((-.22, -.16, .20), (.24, .13, .15), (0, 0, .2), k=.03), E((.17, -.20, .22), (.16, .10, .12), (0, 0, -.3), k=.03), rough(.010, 14, 9)], 260, .022)
    for i in range(7): a = h.uniform(-pi * .95, -.05); strand(k, (math.cos(a) * R0, math.sin(a) * R0, Z(math.cos(a) * R0, 0) - .08), (math.cos(a) * R0 * 1.1, math.sin(a) * R0 - h.uniform(.15, .45), Z(math.cos(a) * R0, 0) - .05), .026, i, "wound", .03)
chest()
# --- pieces that fly off
def bits(key, **m):
    for mat, (s_, tris, vox) in m.items(): F.solid(key, mat, s_, tris, vox)
g = np.random.default_rng(9); bits("chunk0", flesh=([E((0, -.04, 0), (.46, .30, .40), k=.05), E((.18, -.10, .16), (.27, .22, .24), k=.05), E((0, .16, 0), (.37, .17, .32), k=.05, op="-"), rough(.045, 7, 1)], 560, .025), wound=(sum([muscle((x, .06, z), .19, .10, i) for i, (x, z) in enumerate(((-.17, -.08), (.14, .10), (.12, -.17), (-.10, .18)))], []) + [rough(.012, 26, 2)], 480, .020), bone=(bone_end((-.06, .10, .02), .085, .22, 5, lean=(-.5, 0, .3))[0], 200, .015)); [strand("chunk0", ring(a, .30, .02), ring(a, .56, h_), .026, i) for i, (a, h_) in enumerate(((.3, .1), (1.6, -.12), (2.9, .16), (4.4, -.05), (5.4, .05)))]
r_ = [];
for i in range(4): z = -.30 + i * .20; p = bend([(-.46, .02, z), (-.22, .17, z + .02), (.12, .19, z + .03), (.40 + .08 * (i % 2), .05, z + .02)], 6); r_ += chain(p, .046, .040, .012) + [L(p[-1], p[-1] + A3(.10, -.03, .02), .030, .004, .008)]
bits("chunk1", bone=(r_ + [rough(.006, 20, 1)], 520, .018), wound=([E((-.02, .06, 0), (.40, .11, .40), k=.05), rough(.030, 13, 2)], 480, .022), flesh=([E((-.05, -.05, 0), (.45, .11, .42), k=.05), E((.25, -.05, .25), (.20, .10, .22), k=.05), rough(.028, 9, 3)], 360, .025)); [strand("chunk1", (-.4 + .2 * i, 0, .36 * (-1) ** i), (-.45 + .25 * i, -.12, .56 * (-1) ** i), .026, i) for i in range(4)]
c_ = [(.30 * math.cos(t) * (1 - .02 * t), .13 * math.sin(t * 2.4), .28 * math.sin(t)) for t in np.linspace(0, tau * 1.6, 26)] + [(.42, .10, .20), (.56, -.02, .12), (.62, -.16, .02)]; F.give("chunk2", "flesh", tube(bend(c_, 90), .092, .070, 8, 90, 1, lambda t: 1 + .14 * math.sin(t * 230)), None); bits("chunk2", organ=([E((-.05, .02, .0), (.22, .13, .20), k=.04), rough(.02, 12, 4)], 220, .022), wound=([E((-.24, -.08, .12), (.20, .08, .18), k=.04), E((.10, -.12, -.12), (.18, .07, .16), k=.04), rough(.02, 18, 5)], 260, .022))
b_, m_, R_ = bone_end((0, .10, 0), .10, .32, 6); bits("chunk3", bone=(b_ + [L((0, -.46, 0), (0, .15, 0), .095, .10, .03), E((-.08, -.50, .02), (.115, .12, .13), k=.03), E((.09, -.50, -.01), (.115, .12, .13), k=.03), rough(.006, 18, 7)], 460, .018), flesh=([E((0, -.18, 0), (.23, .25, .22), k=.05), E((.10, -.10, .10), (.17, .20, .16), k=.05), E((0, .12, 0), (.25, .13, .25), k=.05, op="-"), rough(.035, 10, 8)], 380, .022), wound=(muscle((0, -.0, 0), .25, .07, 3) + [rough(.012, 28, 9)], 220, .018)); F.give("chunk3", "organ", ell_cap(m_, .058, (1, .5, 1), 7, 4)[:3]); [strand("chunk3", ring(a, .17, .0), ring(a + .3, .36, .16 - .1 * i), .024, i) for i, a in enumerate((.5, 2.2, 3.9, 5.3))]
s_ = [];   # a piece of spine with the ends of the ribs
for i in range(5): y = -.44 + i * .21; x = .10 * math.sin(i * .9); s_ += [E((x, y, 0), (.115, .080, .105), k=.02), L((x - .22, y + .02, .07), (x + .22, y + .02, .07), .036, .036, .02), L((x, y, .08), (x + .01, y - .09, .27), .042, .016, .02)] + ([L((x - .2, y + .02, .06), (x - .40, y - .03, -.10), .036, .010, .01)] if i % 2 else [L((x + .2, y + .02, .06), (x + .38, y - .02, -.12), .036, .010, .01)])
bits("chunk4", bone=(s_ + [rough(.007, 18, 2)], 760, .018), wound=([E((.10 * math.sin(i * .9 + .4), -.34 + i * .21, .01), (.125, .055, .115), k=.03) for i in range(4)] + [E((.05, -.10, .10), (.16, .30, .07), k=.04), rough(.018, 18, 3)], 360, .020)); F.give("chunk4", "organ", tube([(.09, .46, .06), (.14, .60, .05), (.24, .66, .0)], .026, .008, 6, 8)); [strand("chunk4", (.1, y, .08), (.34, y - .1, .16), .024, i) for i, y in enumerate((-.3, 0, .3))]
j_ = bend([(-.36, .24, .30), (-.33, -.06, .20), (-.18, -.13, -.24), (0, -.13, -.33), (.18, -.13, -.24), (.26, -.10, -.06)], 14); F.solid("chunk5", "bone", chain(j_, .070, .062, .02) + [L(j_[-1], j_[-1] + A3(.03, .05, .13), .045, .006, .01), rough(.006, 18, 5)], 420, .017)   # half a jaw
for i in range(11): t = 3.6 + i * .92; q = j_[int(t)] * (1 - t % 1) + j_[min(14, int(t) + 1)] * (t % 1); F.give("chunk5", "bone", tube([q + A3(0, .03, 0), q + A3(0, .10, 0), q + A3(0, .10 + g.uniform(.03, .11), 0)], .034, .006, 5, 4), np.ones(3) * [.95, .88, .70]) if i != 6 else 0
bits("chunk5", flesh=([E((-.33, .02, .16), (.13, .23, .19), k=.04), E((-.05, -.21, -.22), (.27, .08, .14), k=.04), rough(.030, 12, 6)], 420, .022), wound=([E((-.02, -.10, -.04), (.20, .06, .23), k=.04), rough(.014, 22, 7)], 200, .020)); F.give("chunk5", "organ", tube(bend([(-.02, -.06, .12), (.0, .02, -.08), (.05, .05, -.28), (.10, -.05, -.46), (.13, -.18, -.52)], 14), .085, .030, 7, 14, .5))
F.save(sys.argv[sys.argv.index("--") + 1])
