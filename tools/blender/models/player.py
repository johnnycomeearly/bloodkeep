"""The PLAYER for the Godot game, designed from scratch: tattered black cloak with a hollow pointed hood (the fire eyes are
drawn by the game, view/shaders/eye_fire.gdshader), bony gray hands with long black nails, tall black Doc Martens with gold
stitching, gold laces and a heel loop, ragged spiked bat wings.
    blender -b --factory-startup -P tools/blender/models/player.py -- <out.json>      then
    python tools/blender/put_player.py <out.json>                                     (writes satansangel/assets/models.*)
Coordinates: metres, y up, facing -z. Every part is written relative to the joint it hangs from (view/PlayerView.cs), so the
hinges and the places of the hands must stay as they are, or weapons and finishers no longer fit.
"""
import sys, os, math, json
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "foes"))
from forge import *
OUT = sys.argv[sys.argv.index("--") + 1]
ONLY = sys.argv[sys.argv.index("--") + 2:]
rng = np.random.default_rng(666)
parts = {}
def put(part, mat, mesh, pos=(0, 0, 0), r=(0, 0, 0), k=1.0):
    v, f, n, u = mesh; R = rot(*r) if not isinstance(r, np.ndarray) else r
    parts.setdefault(part, {}).setdefault(mat, []).append((v @ R.T * k + np.array(pos, float), f, n @ R.T, u))

# ------------------------------------------------------------------ hands
POSE = {"grip": (.72, 1.05, .72, .05, .35, .55, .48), "sword": (.92, 1.25, .85, .03, .28, .68, .35), "pump": (.48, .82, .62, .07, .45, .52, .36), "claw": (.16, .46, .42, .22, .62, .46, .08)}
def hand(part, side, pose, tris, nail, skin, claws, pos=(0, 0, 0), r=(0, 0, 0), k=1.0, forearm=.2):
    """Bony gray hand: palm at the origin, fingers to -z curling to -y, forearm to +z. side 1 = right."""
    c0, c1, c2, spread, tout, tfwd, tup = POSE[pose]; s = side; bones, nails, cords = [], [], []
    for x, l1, l2, l3, rad, spr, curl in ((-.029, .037, .027, .022, .0076, -1.12, -.35 if pose == "grip" else -.04), (-.0095, .042, .031, .023, .0079, -.25, 0), (.0105, .038, .028, .022, .0074, .45, .06), (.0285, .031, .023, .019, .0066, 1.18, .13)):
        x *= s; sx = spr * s * spread; a = c0 + curl; b = a + c1 + curl * .4; c = b + c2; p = [A3(x, .0045, -.037)]
        for L, ang in ((l1, a), (l2, b), (l3, c)): p.append(p[-1] + A3(sx * L, -math.sin(ang) * L, -math.cos(ang) * L))
        for i in range(3): bones.append((p[i], p[i + 1], rad * (1.0 - .14 * i), rad * (.72 - .1 * i), rad * (1.28 - .16 * i)))
        cords.append((p[0] + A3(0, .0035, 0), A3(x * .45, .006, .05)))
        d = A3(sx * .45, -math.sin(c + .1), -math.cos(c + .1)); d /= np.linalg.norm(d); out = A3(0, math.cos(c), -math.sin(c)); L = .031 * claws; q = p[3] - d * .007 + out * rad * .25
        nails.append((q, q + d * L * .5 + out * .0035, q + d * L * 1.05 - out * .006 * claws, rad * .66))
    t0 = A3(-s * .033, -.004, .002); t1 = t0 + A3(-s * .027 * tout, .02 * tup - .006, -.033 * tfwd); t2 = t1 + A3(-s * .015 * (tout - .22), .014 * tup - .012, -.03 * tfwd)
    bones += [(A3(-s * .018, -.003, .026), t0, .012, .0105, .012), (t0, t1, .0105, .008, .0115), (t1, t2, .0085, .0062, .0095)]; d = t2 - t1 + A3(0, -.004, 0); d /= np.linalg.norm(d); L = .031 * claws; q = t2 - d * .006 + A3(0, .002, 0)
    nails.append((q, q + d * L * .5 + A3(0, .003, 0), q + d * L + A3(0, -.004, 0), .0066))
    def f(p):
        o = ell(p, (0, .001, .004), (.037, .0135, .044)); o = smin(o, limb(p, (0, -.001, .035), (0, -.003, .075), .0215, .0165), .014)
        o = smin(o, np.linalg.norm((p - A3(0, -.002, .068).astype(np.float32)) / np.array([1.35, .85, 1.15], np.float32), axis=-1) - .0165, .012)  # wrist
        o = smin(o, limb(p, (s * .009, -.003, .07), (s * .012, -.004, .075 + forearm), .0125, .021), .012); o = smin(o, limb(p, (-s * .009, -.003, .07), (-s * .012, -.004, .075 + forearm), .0125, .021), .012)  # two bones of the forearm
        o = smin(o, ell(p, (s * .015, .0085, .062), (.0085, .0085, .0095)), .005)  # ulna knob
        o = smin(o, ell(p, (-s * .024, -.007, .014), (.016, .012, .024)), .01); o = smin(o, ell(p, (s * .026, -.006, .008), (.012, .010, .026)), .01)
        for a, b in cords: o = smin(o, limb(p, a, b, .0028, .0022), .0035)
        for a, b, ra, rb, rk in bones: o = np.minimum(o, 9); o = smin(o, smin(limb(p, a, b, ra * .92, rb), np.linalg.norm(p - a.astype(np.float32), axis=-1) - rk, .004), .0035)
        return o + .0005 * np.sin(p[..., 0] * 420) * np.sin(p[..., 2] * 380) * np.sin(p[..., 1] * 400)
    pts = np.array([q for b in bones for q in b[:2]]); put(part, skin, clay(f, np.minimum(pts.min(0), [-.045, -.03, -.05]) - .014, np.maximum(pts.max(0), [.045, .02, .075 + forearm]) + [.014, .014, .012], .0016, tris, 5), pos, r, k)
    for a, b, c, w in nails: put(part, nail, tube([a, b, c], w, .0004, 6, 6, .62, lambda t: 1 - .15 * t), pos, r, k)


def sleeve(part, wrist, mats, r0=.088, r1=.122, seed=1, hang=.13, root=(0, 0, 0), nu=40, nv=12, rep=(2, 1.3)):
    """wide torn sleeve from the shoulder to just before the hand; the lower side hangs down"""
    root, wrist = np.array(root, float), np.array(wrist, float); d = wrist - root; L = np.linalg.norm(d); d /= L; s = np.cross(d, A3(0, 1, 0)); s /= np.linalg.norm(s); up = np.cross(s, d); hem = ragged(nu, .80, .98, seed)
    def f(u, v):
        a = u * math.tau; low = np.clip(-np.cos(a), 0, 1) ** 1.5; t = v * hem(u) + low * v * v * .10; r = r0 + (r1 - r0) * t ** 1.4; r = r * (1 + .16 * t * folds(a, seed, (4, 7, 11))) * (1 + .035 * np.sin(v * 19 + np.sin(a) * 2) * (1 - v))
        p = root + d * (t * L)[:, None] + s * (np.sin(a) * r * .9)[:, None] + up * (np.cos(a) * r)[:, None]; p[:, 1] -= low * hang * v ** 2.2; return p.T
    o, i = sheet(f, nu, nv, rep, thick=.008); c = (root + wrist) / 2
    w = o[0] - root; w = w - (w @ d)[:, None] * d; print('  sleeve', part, 'outward', round(float(np.mean(np.sum(o[2] * w, 1))), 4))
    if np.sum(o[2] * w) < 0: o, i = (o[0], o[1][:, ::-1], -o[2], o[3]), (o[0] + o[2] * .008, o[1], o[2], o[3])
    put(part, mats[0], o); put(part, mats[1], i)
    e = ell_cap(root, r0 * 1.02); put(part, mats[0], e)
# ------------------------------------------------------------------ boots (raw size: sole bottom -.12, collar .47, toe -z)
FOOT = np.array([[0, -.118], [.04, -.116], [.062, -.09], [.066, -.05], [.061, -.01], [.063, .05], [.076, .11], [.084, .17], [.082, .225], [.066, .268], [.036, .292], [0, .297]])
FOOT = np.vstack([FOOT, FOOT[1:-1][::-1] * [-1, 1]])
def foot2d(x, z):  # distance to the outline of the foot, x across, s forward
    s = -z; d = np.full(x.shape, 9., np.float32); inside = np.zeros(x.shape, bool)
    for i in range(len(FOOT)):
        a, b = FOOT[i], FOOT[(i + 1) % len(FOOT)]; e = b - a; t = np.clip(((x - a[0]) * e[0] + (s - a[1]) * e[1]) / (e @ e), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - t * e[0], s - a[1] - t * e[1]))
        inside ^= ((a[1] > s) != (b[1] > s)) & (x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1] if b[1] != a[1] else 1e-9) + a[0])
    return np.where(inside, -d, d)
def outline(off, n):
    P = FOOT.copy(); c = P.mean(0); T = np.roll(P, -1, 0) - np.roll(P, 1, 0); N = np.stack([T[:, 1], -T[:, 0]], -1); N /= np.linalg.norm(N, axis=1, keepdims=True); N *= np.sign(np.sum(N * (P - c), 1))[:, None]; P = P + N * off; P = np.vstack([P, P[:1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, L[-1], n, endpoint=False); return np.stack([np.interp(t, L, P[:, 0]), np.zeros(n), -np.interp(t, L, P[:, 1])], -1)
def boot(part, m, pos, k, tl, ts, sides=5, stitches=64):
    TOP = .45
    def upper(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]; s = -z; d = foot2d(x, z)
        h = np.interp(s, [-.12, -.06, .02, .08, .13, .18, .235, .28, .3], [.10, .10, .115, .085, .045, .024, .030, .005, -.02])  # how high the foot part is: heel .. instep .. dip .. bulging toe
        side = d + .012 + .024 * np.clip((y + .05) / .1, 0, 1.6) ** 1.6 - .008 * np.exp(-((s - .235) / .055) ** 2 - ((y + .005) / .03) ** 2)
        o = smax(smax(side, y - h - .02 + 2.4 * x * x * 2, .035), -.066 - y, .004)
        r = np.interp(y, [0, .08, .16, .3, .43, .46], [.066, .062, .060, .066, .072, .070]); q = np.hypot(x * 1.06, (z - .05) * .93) - r; shaft = smax(smax(q, y - TOP, .012), -.05 - y, .01); o = smin(o, shaft, .03)
        o = smin(o, np.hypot(np.hypot(x * 1.05, (z - .052) * .92) - .071, y - .445) - .013, .008)  # padded collar
        o = smax(o, -(np.hypot(x * 1.06, (z - .05) * .93) - .057 + np.clip(.40 - y, 0, 1) * 3), .008)  # hollow top
        for zz, w in ((-.088, .0035), (-.104, .003), (-.12, .0025)): o = o + w * np.exp(-((z - zz - .12 * y) / .005) ** 2) * smooth(-.02, .03, y)  # creases of walking
        o = o + .0025 * np.exp(-((y - .15 - .25 * (z - .05)) / .006) ** 2) * (z > .0) + .002 * np.exp(-((y - .20) / .008) ** 2) + .0015 * np.sin(y * 60 + x * 14) * smooth(.16, .22, y) * smooth(.4, .34, y)
        o = o + .0035 * np.exp(-((s - .188 + 1.2 * x * x * 4) / .0045) ** 2) * (y > -.05)  # seam of the toe cap
        return np.minimum(o, np.maximum(np.maximum(np.abs(x) - .030, np.abs(z + .024 + .02 * (y - .25)) - .011), np.abs(y - .27) - .20) - .004)  # tongue
    put(part, m["leather"], clay(upper, (-.105, -.085, -.325), (.105, .495, .145), .0044, tl, 5, 1), pos, (0, 0, 0), k)
    def sole(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]; d = foot2d(x, z); o = smax(d - .011 + .0035 * (np.abs(np.sin((y + .118) * 190)) ** 6) * (y < -.07), np.abs(y + .088) - .031, .006)
        lug = np.maximum(-.112 - (-y) if False else -y - .112, 0); cut = np.maximum(np.abs(np.mod(z + .5, .036) - .018) - .0075, y + .110); o = np.maximum(o, -cut); o = np.maximum(o, -np.maximum(np.abs(z - .0) - .024, y + .100)); return o  # treads and the step before the heel
    put(part, m["sole"], clay(sole, (-.11, -.128, -.325), (.11, -.05, .145), .0042, ts, 5, 0), pos, (0, 0, 0), k)
    O = outline(.0055, stitches * 2)  # gold welt stitching all the way round
    for i in range(stitches): a, b = O[i * 2], O[(i * 2 + 1) % len(O)]; put(part, m["gold"], tube([a + A3(0, -.0545, 0), b + A3(0, -.0545, 0)], .0036, sides=4), pos, (0, 0, 0), k)
    # laces: gold criss-cross over a black tongue, silver eyelets
    n = 9; row = []
    for i in range(n): y = .055 + i * .044; z = np.interp(y, [.055, .10, .145, .45], [-.108, -.062, -.034, -.036]); row.append((y, z))
    for sx in (-1, 1):
        put(part, m["leather"], tube([(sx * .034, row[0][0] - .02, row[0][1] - .004), (sx * .034, row[1][0], row[1][1] - .004), (sx * .035, row[2][0], row[2][1] - .002), (sx * .035, .36, row[7][1] - .002), (sx * .035, .43, row[8][1])], .0105, .0105, 6, 14, .7), pos, (0, 0, 0), k)
        for y, z in row: put(part, m["eyelet"], ring((sx * .034, y, z - .0125), .0062, .0024, (0, 0, 0), 3 if tl < 4000 else 5, 4 if tl < 4000 else 8), pos, (0, 0, 0), k)
    for i in range(n - 1):
        (y0, z0), (y1, z1) = row[i], row[i + 1]
        for sx in (-1, 1): put(part, m["lace"], tube([(-sx * .034, y0, z0 - .014), (0, (y0 + y1) / 2, (z0 + z1) / 2 - .021 - .003 * sx), (sx * .034, y1, z1 - .014)], .0048, sides=sides, steps=4), pos, (0, 0, 0), k)
    y, z = row[-1]
    put(part, m["lace"], tube([(-.034, y, z - .014), (0, y + .002, z - .022), (.034, y, z - .014)], .0048, sides=sides, steps=4), pos, (0, 0, 0), k)
    for sx in (-1, 1):  # bow
        put(part, m["lace"], tube([(0, y, z - .024), (sx * .035, y + .024, z - .034), (sx * .058, y + .006, z - .034), (sx * .040, y - .018, z - .032), (0, y - .002, z - .024)], .0046, sides=sides, steps=10), pos, (0, 0, 0), k)
        put(part, m["lace"], tube([(0, y, z - .024), (sx * .018, y - .045, z - .034), (sx * .030, y - .095, z - .024)], .0044, sides=sides, steps=5), pos, (0, 0, 0), k)
    # the loop at the back, black with gold stitching
    lp = [(0, .39, .127), (0, .45, .137), (0, .525, .150), (0, .56, .136), (0, .525, .118), (0, .44, .112)]; put(part, m["leather"], tube(lp, .017, .017, 6, 18, .32), pos, (0, 0, 0), k)
    for sx in (-1, 1): put(part, m["gold"], tube([(sx * .010 + x, yy, zz + (.0062 if i < 3 else 0)) for i, (x, yy, zz) in enumerate(lp[:3])] + [(sx * .010, .566, .137)], .0024, sides=4, steps=8), pos, (0, 0, 0), k)
    put(part, m["gold"], tube([(0, .02, .1185), (0, .20, .1175), (0, .37, .1265)], .0026, sides=4, steps=8), pos, (0, 0, 0), k)  # back seam

# ------------------------------------------------------------------ wings
def wing(part, side, m, k=1.0, fine=1.0):
    s = side; P0 = (0, 0, 0); elb = (s * .23, -.02, .08); wr = (s * .47, .47, -.05); crv = lambda q, n: tube(q, 1, steps=n)  # landmarks
    F = [[wr, (s * .88, .62, -.13), (s * 1.36, .40, -.26)], [wr, (s * .86, .28, -.17), (s * 1.24, -.10, -.27)], [wr, (s * .70, .04, -.14), (s * .92, -.46, -.22)], [wr, (s * .52, -.10, -.09), (s * .58, -.66, -.14)], [wr, (s * .33, -.12, -.03), (s * .27, -.60, -.05)]]
    B, C, W = m
    knot = lambda n, d: (lambda t: 1 + d * np.exp(-((t - .5) / .1) ** 2) + d * .8 * np.exp(-((t) / .06) ** 2) + d * .4 * math.sin(t * n) ** 2)
    sd = max(5, int(8 * fine))
    put(part, B, tube([P0, (s * .11, -.05, .06), elb], .045, .031, sd, 10, 1, knot(9, .16)), k=k); put(part, B, tube([elb, (s * .345, .25, .02), wr], .033, .026, sd, 12, 1, knot(11, .16)), k=k)
    for c, r in ((elb, .043), (wr, .039)): put(part, B, ell_cap(c, r, nu=10, nv=6), k=k)
    for i, f in enumerate(F): put(part, B, tube(f, .023 - .0028 * i, .0055, max(5, sd - 2), 14, 1, knot(12, .22)), k=k)
    # hooks: a big one and a small one on the wrist, thorns along the arm, points on the fingers
    w = np.array(wr); put(part, C, tube([w, w + [s * .035, .11, -.035], w + [-s * .045, .215, -.13]], .024, .001, sd, 8), k=k); put(part, C, tube([w + [s * .02, 0, 0], w + [s * .085, .07, -.03], w + [s * .07, .14, -.09]], .015, .001, sd, 6), k=k)
    e = np.array(elb); put(part, C, tube([e, e + [s * .02, -.045, .06], e + [s * .035, -.045, .135]], .021, .001, sd, 6), k=k)
    for t in (.3, .55, .8): a = e + (w - e) * t + [-s * .035 * math.sin(t * 3.1), .02, 0]; put(part, C, tube([a, a + [-s * .03, .022, .012], a + [-s * .05, .05, .01]], .0095, .0008, 5, 4), k=k)
    for f in F: a, b = np.array(f[1]), np.array(f[2]); d = (b - a) / np.linalg.norm(b - a); put(part, C, tube([b - d * .02, b + d * .04, b + d * .085 + A3(0, -.012, -.02)], .0095, .0006, 5, 4), k=k)
    # skin between the fingers: hangs in, torn along the edge and full of holes
    def curve(q, v):
        q = np.array(q, float); a, b, c = q; b = 2 * b - (a + c) / 2; v = v[:, None]; return (1 - v) ** 2 * a + 2 * v * (1 - v) * b + v * v * c
    flank = [P0 if False else (s * .10, -.05, .06), (s * .05, -.26, .05), (s * .04, -.50, .03)]
    webs = list(zip(F, F[1:])) + [([elb, F[4][1], F[4][2]], flank)]; g = np.random.default_rng(13)
    for wi, (a, b) in enumerate(webs):
        nu, nv = (int(12 * fine), int(14 * fine)); bite = g.uniform(0, .10, nu + 1); bite[0] = bite[-1] = 0; bite[g.integers(2, nu - 1)] += .16; hol = [(g.uniform(.25, .75), g.uniform(.5, .86), g.uniform(.05, .10)) for _ in range(2)]
        def f(u, v, a=a, b=b, bite=bite):
            arch = 4 * u * (1 - u); vv = v * (1 - .30 * arch - np.interp(u, np.linspace(0, 1, nu + 1), bite) * arch ** .3); p = curve(a, vv) * (1 - u)[:, None] + curve(b, vv) * u[:, None]
            p[:, 2] += .075 * arch * np.sin(np.pi * np.clip(v, 0, 1) * .8) + .006 * np.sin(u * 40) * v; return p.T
        keep = lambda u, v, hol=hol: ~np.any([(np.hypot((u - x) * 1.0, (v - y) * 1.25) < r * (1 + .5 * np.sin(np.arctan2(v - y, u - x) * 5))) for x, y, r in hol], axis=0)
        o, _ = sheet(f, nu, nv, (1, 1), keep=keep); put(part, W, o, k=k)
        for q in (.33, .66):  # veins
            v = np.linspace(.04, .8, 7); p = np.stack(f(np.full(7, q), v), -1); put(part, B, tube(p, .0052, .0014, 4, 8), k=k)

# ================================================================== the body
want = lambda n: not ONLY or n in ONLY
AV = dict(leather="leather_boot", sole="sole", gold="yellow", lace="lace", eyelet="eyelet"); FP = dict(leather="dmLeather", sole="dmSole", gold="dmYellow", lace="dmYellow", eyelet="dmEyelet")

if want("skirt"):  # hangs from the belt (y .86); open at the front so the boots show
    hem = ragged(60, .74, .885, 4, .22)
    def f(u, v):
        gap = .10 + .42 * v ** 1.2; a = gap + u * (math.tau - 2 * gap); back = .5 - .5 * np.cos(a); t = v * hem(u) + .05 * v * back  # a = 0 at the front
        r = .175 + .225 * t ** .85; r = r * (1 + (.04 + .20 * v) * folds(a, 8, (7, 11, 17))); x, z = np.sin(a) * r * 1.02, -np.cos(a) * r * (.80 + .30 * v * back); return x, .04 - t, z + .10 * v * v * back
    o, i = sheet(f, 84, 16, (5, 2.1), (0, -.4, .02), .012); put("body|skirt", "cloak", o); put("body|skirt", "void", i)
    hem2 = ragged(40, .42, .60, 9, .25)  # a second, shorter torn layer over it
    def f2(u, v):
        gap = .55 + .25 * v; a = gap + u * (math.tau - 2 * gap); t = v * hem2(u); r = .200 + .20 * t ** .85; r = r * (1 + (.03 + .17 * v) * folds(a, 21, (6, 10, 15))); return np.sin(a) * r * 1.05, .05 - t, -np.cos(a) * r * .88 + .035 * v * (.5 - .5 * np.cos(a))
    o, i = sheet(f2, 60, 9, (5, 1.4), (0, -.3, .02), .008); put("body|skirt", "cloak_trim", o); put("body|skirt", "void", i)

if want("leg"):
    for n, sx in (("body|legL", -1), ("body|legR", 1)):
        def f(u, v):
            a = u * math.tau; r = np.interp(v, [0, .35, .55, .70, .79, 1], [.092, .078, .072, .070, .040, .036]) * (1 + .05 * folds(a, 5, (3, 5, 8)) + .05 * np.sin(v * 34 + np.sin(a) * 1.5) * smooth(.5, .8, v)); return np.sin(a) * r, .02 - v * .425, np.cos(a) * r + .012 * np.sin(v * 3)
        o, _ = sheet(f, 16, 14, (1, 1), (0, -.2, .01)); put(n, "cloak_dark", o); boot(n, AV, (0, -.666, -.03), .62, 2300, 1100, 4, 40)

if want("torso"):  # origin y 1.08
    def f(u, v):
        a = u * math.tau; y = .36 - v * .66; r = np.interp(y, [-.30, -.23, -.05, .15, .30, .36], [.195, .185, .205, .235, .19, .02]) * (1 + .055 * folds(a, 3, (6, 9, 14)) * smooth(.3, .1, y)); return np.sin(a) * r * 1.08, y, -np.cos(a) * r * .80
    o, _ = sheet(f, 40, 12, (3, 1.6), (0, 0, 0)); put("body|torso", "cloak", o)
    # torn mantle over the shoulders, two layers
    for hem, y0, wide, mat, sd, nv in ((ragged(56, .40, .56, 31, .25), .43, 1.0, "cloak", 31, 12), (ragged(48, .20, .31, 32, .2), .455, .97, "cloak_trim", 32, 8)):
        def f(u, v, hem=hem, y0=y0, wide=wide, sd=sd):
            a = u * math.tau; sh = np.abs(np.sin(a)); t = v * hem(u) * (1 - .25 * np.clip(np.cos(a), 0, 1) ** 2); q = np.clip(t / .20, 0, 1) ** .55
            rx = .105 + .275 * q + .10 * np.clip(t - .1, 0, 1); rz = .10 + .125 * q + .12 * np.clip(t - .1, 0, 1); w = 1 + .11 * folds(a, sd, (7, 11, 16)) * smooth(.06, .4, t); return np.sin(a) * rx * w * wide, y0 - t + .055 * sh ** 3 * np.exp(-((t - .1) / .07) ** 2), -np.cos(a) * rz * w * wide + .01
        o, i = sheet(f, 72, nv, (5, 1.3), (0, .1, 0), .010); put("body|torso", mat, o); put("body|torso", "void", i)
    # heavy rolled collar
    put("body|torso", "cloak_trim", tube([(math.sin(a) * .165 * (1 + .05 * math.sin(5 * a)), .335 + .035 * math.cos(a + math.pi) + .012 * math.sin(3 * a), -math.cos(a) * .150 - .012) for a in np.linspace(0, math.tau, 19)], .046, sides=8, steps=36, flat=.8))
    # black spikes through the cloth on the shoulders
    for s in (-1, 1):
        for x, y, z, L, dx, dz in ((.27, .33, -.03, .19, .55, -.18), (.335, .28, .035, .15, .85, .12), (.20, .36, .045, .15, .28, .22)): a = A3(s * x, y, z); d = A3(s * dx, 1, dz); d /= np.linalg.norm(d); put("body|torso", "horn", tube([a - d * .05, a + d * L * .5, a + d * L + A3(-s * .022, .012, 0)], .025, .001, 7, 8, 1, lambda t: 1 + .10 * abs(math.sin(t * 16)))); put("body|torso", "clasp", ring(a + d * .015, .026, .0065, (math.pi / 2 + .25 * dz, 0, -s * .5 * dx), 4, 8))
    # iron skull that holds the cloak, with chains to the shoulders
    def skull(p):
        x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; q = np.stack([x, y, z], -1); o = ell(p, (0, .018, .004), (.040, .040, .040)); o = smin(o, ell(p, (0, -.024, -.006), (.026, .026, .026)), .012); o = smin(o, ell(q, (.026, -.004, -.018), (.014, .009, .016)), .006); o = smax(o, -ell(q, (.0165, .008, -.036), (.012, .0125, .02), rot(0, 0, .35)), .003); o = smax(o, -ell(p, (0, -.010, -.034), (.005, .008, .012)), .002)
        t = np.maximum(np.abs(np.mod(x + .0035, .007) - .0035) - .0012, np.maximum(np.abs(y + .032) - .010, z + .012)); return smax(o, -t, .001)
    put("body|torso", "clasp", clay(skull, (-.055, -.062, -.055), (.055, .068, .055), .0021, 700, 6, 0), (0, .235, -.222), (.12, 0, 0), 1.12)
    for s in (-1, 1):  # horns of the skull and hanging chain
        put("body|torso", "horn", tube([(s * .034, .27, -.216), (s * .075, .295, -.225), (s * .095, .345, -.232)], .0125, .0008, 6, 7))
        for j, sag in enumerate((.035, .085)):
            for i in range(9): t = (i + .5) / 9; put("body|torso", "clasp", ring((s * (.045 + .215 * t), .225 + .085 * t - sag * math.sin(t * math.pi), -.232 + .085 * t * t - .012 * math.sin(t * math.pi)), .0115, .0034, (0, (i % 2) * 1.4, s * (.35 - .6 * (t < .5))), 3, 4, sx=1.35))
    # belt with a buckle
    put("body|torso", "leather_boot", tube([(math.sin(a) * .212, -.235 - .02 * math.cos(a), -math.cos(a) * .160) for a in np.linspace(0, math.tau, 17)], .030, sides=6, steps=28, flat=1.0, prof=lambda t: .9)); put("body|torso", "clasp", ring((0, -.255, -.196), .036, .0075, (0, 0, math.pi / 4), 5, 4))
    for a in np.linspace(.5, math.tau - .5, 13): put("body|torso", "clasp", tube([(math.sin(a) * .235, -.235 - .02 * math.cos(a), -math.cos(a) * .180), (math.sin(a) * .268, -.232 - .02 * math.cos(a), -math.cos(a) * .206)], .0095, .0008, 5))

if want("head"):  # origin y 1.55, z -.015. Hollow: outside cloth, inside nothing but black
    def f(u, v):
        # v 0 = edge of the opening .. 1 = back; u = left bottom over the top to right bottom
        a = (u - .5) * 2; s = np.abs(a); w = np.interp(v, [0, .15, .4, .7, .9, 1], [.150, .165, .185, .165, .10, .015]); top = np.interp(v, [0, .12, .35, .6, .8, .93, 1], [.300, .325, .322, .275, .19, .085, .02]); bot = np.interp(v, [0, .3, 1], [-.27, -.27, -.20])
        y = top + (bot - top) * (s ** 1.75 * .93 + .07 * s); x = np.sign(a) * w * np.sin(np.clip(s * 1.28, 0, 1) * math.pi / 2) ** .80 * (1 - .28 * smooth(.62, 1, s)) * (1 + .02 * np.sin(v * 13 + a * 5))
        z = np.interp(v, [0, .4, .7, .9, 1], [-.255, -.05, .10, .19, .225]); peak = np.exp(-(a / .16) ** 2)
        lean = np.where(v < .5, np.clip(1 - v / .5, 0, 1) ** 1.6, 0); z = z - .145 * lean * (1 - s ** 1.2) - .055 * lean * peak + .085 * lean * s ** 3; y = y - .075 * lean * peak * (1 - v * 2).clip(0, 1) - .012 * lean * (1 - s)  # the brow juts out and droops into a point
        rid = .014 * np.sin(v * 25 + 2.2 * s) * smooth(.12, .3, v) * smooth(.25, .6, s) * (1 - v) + .010 * np.exp(-(a / .06) ** 2) * smooth(.05, .2, v); y = y + .012 * np.sin(a * 9 + v * 6) * v * (1 - s); return x * (1 + rid * 3), y + rid, z + .02 * np.sin(s * 9) * lean * s
    o, i = sheet(f, 48, 26, (3, 2), (0, 0, 0), .014); put("body|head", "cloak", o); put("body|head", "void", i)
    P = np.stack(f(np.linspace(0, 1, 33), np.zeros(33)), -1); put("body|head", "cloak_trim", tube(P, .0145, sides=6, steps=44, flat=.8, prof=lambda t: 1 + .14 * math.sin(t * 40)))  # hem of the hood
    put("body|head", "void", ell_cap((0, -.02, .055), .15, (.95, 1.35, .62))); put("body|head", "void", ell_cap((0, -.115, -.05), .145, (1.0, 1.05, .92))); put("body|head", "void", tube([(0, -.13, -.01), (0, -.33, -.01)], .145, .150, 12)); g = np.random.default_rng(3)
    put("body|head", "cloak", tube([(0, .06, .19), (0, -.03, .262), (.012, -.19, .285), (-.012, -.36, .268)], .075, .002, 8, 12, .55, lambda t: 1 + .1 * math.sin(t * 15)))  # the tail of the hood hangs down the back

# where the hands sit, read from the old model so that every weapon still fits
GRIP = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "player_grips.json")))
if want("arm"):
    for n, pose in (("armR", "claw" if False else "grip"), ("armR_hold", "grip")):
        q = GRIP[n]; p = np.array(q["p"]); hand("body|" + n, 1, pose, 2100, "nail", "skin", 1.5, p, np.array(q["r"]), q["k"], .11); sleeve("body|" + n, p * .93, ("cloak", "void"), seed=41)
    p = A3(0, -.42, -.24); hand("body|handL", -1, "sword", 2100, "nail", "skin", 1.5, forearm=.11); sleeve("body|armL", p * .93, ("cloak", "void"), seed=43)
if want("wing"):
    for n, s in (("wingL", -1), ("wingR", 1)): wing("body|" + n, s, ("wing_bone", "horn", "wing")); wing(n, s, ("wingBone", "blackNail", "wingMembrane"), .53)

# ================================================================== what you see of yourself
def fpsleeve(part, pos, r, k, seed):
    hem = ragged(34, .0, .055, seed)
    def f(u, v): a = u * math.tau; z = .075 + hem(u) + v * (.36 - hem(u)); q = np.interp(v, [0, .12, .4, 1], [.072, .060, .060, .078]) * (1 + .13 * folds(a, seed, (4, 7, 11)) * (1 - .6 * v)) * (1 + .03 * np.sin(v * 30 + 2 * np.sin(a))); return np.sin(a) * q, np.cos(a) * q - .004 - .012 * (1 - v) * (np.cos(a) < 0), z
    o, i = sheet(f, 34, 10, (1, 1), (0, 0, .2), .006); put(part, "hoodie", o, pos, r, k); put(part, "hoodieCuff", i, pos, r, k)
if want("fp"):
    for n, s, pose, pos, r, k in (("gun", 1, "grip", (.024, -.072, .165), (.18, .12, -1.25), 1.08), ("pump_hand", -1, "pump", (0, 0, 0), (0, 0, 0), 1.0), ("sword", -1, "sword", (-.024, -.016, .115), (.12, -.18, 1.48), .96)):
        hand(n, s, pose, 4200, "blackNail", "graySkin", 1.35, pos, r, k, .12); fpsleeve(n, pos, r, k, 50 + len(n))
        if n == "sword":  # the swing shows the whole arm: an elbow and an upper arm that leaves the picture
            d = A3(.58, .625, 1.12); d /= np.linalg.norm(d); e = A3(0, -.004, .40); v, f, nn, u = tube([e - A3(0, 0, .06), e + A3(0, 0, .015), e + d * .10, e + d * .30, e + d * .55], .080, .115, 14, 16, 1, lambda t: 1 + .035 * math.sin(t * 34)); put(n, "hoodie", (v, f, nn, u * .4), pos, r, k)
if want("boot"):
    boot("boot", FP, (0, 0, 0), 1, 6500, 2600, 6, 64)
    def f(u, v): a = u * math.tau; y = .40 + v * .95; q = np.interp(v, [0, .20, .27, 1], [.053, .056, .084, .115]) * (1 + .05 * folds(a, 5, (3, 5, 8)) + .04 * np.sin(v * 30 + np.sin(a) * 2) * (1 - v)); return np.sin(a) * q, y, np.cos(a) * q + .055 + .02 * v
    o, _ = sheet(f, 20, 16, (1, 2.3), (0, .9, .06)); put("boot", "pants", o)

CLOTH = lambda t: {"tint": t, "tex": "player_cloth", "rough": .92, "metal": .02, "glow": [0, 0, 0], "side": 2, "flat": False}
out = {}
for n, ms in parts.items():
    t = 0; out[n] = {}
    for mat, l in ms.items():
        at = 0; V, F, N, U = [], [], [], []
        for v, f, nn, u in l: V.append(v); F.append(f + at); N.append(nn); U.append(u); at += len(v)
        V, F, N, U = map(np.concatenate, (V, F, N, U)); t += len(F); out[n][mat] = {"v": np.round(V, 5).ravel().tolist(), "f": F.ravel().tolist(), "n": np.round(N, 4).ravel().tolist(), "u": np.round(U, 4).ravel().tolist()}
    print("PART", n, t, "tris", {m: len(q["f"]) // 3 for m, q in out[n].items()}, "x %.2f..%.2f y %.2f..%.2f z %.2f..%.2f" % tuple(x for i in range(3) for x in (min(min(q["v"][i::3]) for q in out[n].values()), max(max(q["v"][i::3]) for q in out[n].values()))))
if ONLY and os.path.exists(OUT): old = json.load(open(OUT))["parts"]; old.update(out); out = old
json.dump({"parts": out, "avatar": {"cloak": CLOTH([4.0, 4.0, 4.3]), "cloak_trim": CLOTH([5.4, 5.3, 5.5]), "cloak_dark": dict(CLOTH([3.6, 3.6, 3.7]), tex="player_pants"), "wing": {**CLOTH([1.5, 1.45, 1.6]), "tex": "player_wing", "rough": .62}, "wing_bone": {**CLOTH([.028, .025, .034]), "tex": None, "rough": .44, "metal": .1, "side": 0}, "horn": {"tint": [.012, .011, .013], "tex": None, "rough": .38, "metal": .15, "glow": [0, 0, 0], "side": 0, "flat": False}, "lace": {"tint": [.80, .48, .03], "tex": None, "rough": .6, "metal": .1, "glow": [0, 0, 0], "side": 0, "flat": False}}}, open(OUT, "w"))
