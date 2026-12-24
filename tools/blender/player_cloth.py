"""Paints the player's cloth (seamless pictures): player_cloth = heavy black wool, worn, dusty, with old stains, pulled threads and
stitched-up tears; player_pants = black twill with worn pale thighs, seams with gold thread and dried mud.
    blender -b --factory-startup -P tools/blender/player_cloth.py -- <folder>"""
import bpy, numpy as np, sys, math, os
D = os.path.abspath(sys.argv[sys.argv.index("--") + 1]); N = 512; y, x = np.mgrid[0:N, 0:N].astype(float)
def noise(f, seed, ax=1, ay=1):
    fx, fy = int(f * ax), int(f * ay); g = np.random.default_rng(seed).random((fy, fx)); u, v = x / N * fx, y / N * fy; i, j = u.astype(int), v.astype(int); a, b = u - i, v - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); G = lambda q, p: g[q % fy, p % fx]
    return (G(j, i) * (1 - a) + G(j, i + 1) * a) * (1 - b) + (G(j + 1, i) * (1 - a) + G(j + 1, i + 1) * a) * b
fbm = lambda f, s, ax=1, ay=1: sum(noise(f * 2 ** k, s + k, ax, ay) * .5 ** (k + 1) for k in range(4)) / .9375
st = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); wrap = lambda d: (d + N / 2) % N - N / 2
def line(p, q):  # distance to a line piece, across the edges of the picture; and how far along
    p, q = np.array(p, float), np.array(q, float); e = q - p; dx, dy = wrap(x - (p[0] + q[0]) / 2) + e[0] / 2, wrap(y - (p[1] + q[1]) / 2) + e[1] / 2; t = np.clip((dx * e[0] + dy * e[1]) / (e @ e), 0, 1); return np.hypot(dx - t * e[0], dy - t * e[1]), t * np.hypot(*e)
def save(name, h, col):
    gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0); shade = np.clip(1 + (gx * .7 + gy * 1.0) * 1.6, .25, 2.2); c = np.clip(col * shade[..., None], 0, 1); c = c.reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3)); im = bpy.data.images.new(name, N // 2, N // 2); im.pixels = np.dstack([c[::-1], np.ones((N // 2, N // 2))]).ravel().tolist(); im.filepath_raw = os.path.join(D, name + ".png"); im.file_format = "PNG"; im.save(); print("OK", name, c.mean((0, 1)).round(3))
# ---- wool: thick threads over and under each other
T = 8; over = ((x // T + y // T) % 2) == 0; warp = np.abs(np.sin(math.pi * (x + 2 * noise(24, 5)) / T)); weft = np.abs(np.sin(math.pi * (y + 2 * noise(24, 6)) / T)); h = np.where(over, warp ** .7 * .55 + .2, weft ** .7 * .5 + .1) * .55 + .35 * noise(128, 7) * .4; big = fbm(4, 11); old = st(.58, .74, fbm(5, 21)); dust = st(.52, .74, fbm(7, 31, 1, .5)); run = st(.55, .8, fbm(16, 41, 1, .125))
c = np.array([.092, .092, .108])[None, None] * (.62 + .85 * big)[..., None] * (.75 + .5 * h)[..., None]; c = c * (1 - .45 * run[..., None]); c = c + dust[..., None] * np.array([.060, .060, .066]) * (.4 + .6 * noise(64, 9))[..., None]; c = c * (1 - .7 * old[..., None]) + old[..., None] * np.array([.060, .012, .014]) * (.6 + .5 * h)[..., None]  # dust, old blood
g = np.random.default_rng(4)
for k in range(34):  # pulled threads
    p = g.uniform(0, N, 2); a = g.choice([0, math.pi / 2]) + g.normal(0, .12); L = g.uniform(20, 90); d, t = line(p, p + [math.cos(a) * L, math.sin(a) * L]); m = st(1.8, .6, d); c = c + m[..., None] * .05 * g.uniform(.3, 1); h = h + m * .25
for p, q in (((70, 110), (150, 235)), ((330, 300), (300, 430)), ((400, 60), (480, 95)), ((205, 390), (120, 440))):  # tears sewn up with rough stitches
    d, t = line(p, q); d2 = d + 5 * (noise(40, 3) - .5); rip = st(5.5, 2, d2); c = c * (1 - .85 * rip[..., None]); h = h - rip * .4 + st(12, 6, d2) * .25; e = np.subtract(q, p) / np.hypot(*np.subtract(q, p)); n = np.array([-e[1], e[0]]); L = np.hypot(*np.subtract(q, p))
    for s in np.arange(8, L - 4, 15): m0 = np.array(p) + e * s; d, _ = line(m0 - n * 10 + e * 3, m0 + n * 10 - e * 3); m = st(2.6, 1.3, d); c = c * (1 - m[..., None]) + m[..., None] * np.array([.20, .175, .15]); h = h + m * .5
save("player_cloth", h * .55, c)
# ---- trousers: slanting twill, u goes round the leg, seam at the side
tw = np.abs(np.sin(math.pi * (x + y) / 8)) ** .8; h = tw * .42 + .3 * noise(128, 17); big = fbm(4, 61); fade = st(.42, .75, fbm(5, 71, 1, .6)); cr = fbm(8, 81, .5, 2); crease = 1 - st(0, .035, np.abs(cr - .5)); mud = st(.54, .7, fbm(6, 91))
c = np.array([.080, .085, .108])[None, None] * (.6 + .8 * big)[..., None] * (.65 + .6 * tw)[..., None]; c = c + fade[..., None] * np.array([.085, .092, .115]) * (.45 + .75 * tw)[..., None]; c = c * (1 - .55 * crease[..., None]); c = c * (1 - .7 * mud[..., None]) + mud[..., None] * np.array([.115, .082, .055]) * (.6 + .5 * noise(48, 19))[..., None]; h = h - crease * .3
for X in (128, 384):  # seams with double gold stitching
    d = np.abs(wrap(x - X + 1.5 * (noise(6, 5, .17, 1) - .5))); c = c * (1 - .75 * st(4, 1.5, d))[..., None]; h = h + st(16, 9, d) * .35
    for o in (-9, 9): m = st(2.6, 1.4, np.abs(wrap(x - X - o))) * (np.mod(y, 16) < 10); c = c * (1 - m[..., None]) + m[..., None] * np.array([.36, .24, .07]); h = h + m * .3
for p, q in (((30, 200), (95, 214)), ((230, 90), (310, 78)), ((445, 330), (500, 345))):  # frayed cuts
    d, t = line(p, q); rip = st(7, 2, d + 6 * (noise(60, 23) - .5)); thr = (np.mod(x, 7) < 2.2); c = c * (1 - .9 * rip[..., None]) + (rip * thr)[..., None] * np.array([.19, .19, .21]); c = c + (st(13, 7, d) * (1 - rip))[..., None] * .09; h = h - rip * .4
save("player_pants", h * .55, c)
