"""Paints the enemies' surfaces (seamless pictures, 256 px): blender -b --factory-startup -P tools/blender/models/foes/skins.py -- <folder> [names]"""
import bpy, numpy as np, sys, math, os
A = sys.argv[sys.argv.index("--") + 1:]; D = os.path.abspath(A[0]); ONLY = A[1:]; N = 512; y, x = np.mgrid[0:N, 0:N].astype(float); V3 = lambda *c: np.array(c)[None, None]
def noise(f, seed, ax=1, ay=1):
    fx, fy = max(1, int(f * ax)), max(1, int(f * ay)); g = np.random.default_rng(seed).random((fy, fx)); u, v = x / N * fx, y / N * fy; i, j = u.astype(int), v.astype(int); a, b = u - i, v - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); G = lambda q, p: g[q % fy, p % fx]
    return (G(j, i) * (1 - a) + G(j, i + 1) * a) * (1 - b) + (G(j + 1, i) * (1 - a) + G(j + 1, i + 1) * a) * b
fbm = lambda f, s, ax=1, ay=1, o=4: sum(noise(f * 2 ** k, s + k, ax, ay) * .5 ** (k + 1) for k in range(o)) / (1 - .5 ** o)
st = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def warp(img, amt, s): a, b = (fbm(5, s) - .5) * amt, (fbm(5, s + 9) - .5) * amt; return img[(y + a).astype(int) % N, (x + b).astype(int) % N]
def cells(n, seed, wob=22):
    """distance to the nearest border between cells, and the number of the cell"""
    g = np.random.default_rng(seed); P = g.random((n, 2)) * N; X, Y = x + (fbm(8, seed + 3) - .5) * wob, y + (fbm(8, seed + 5) - .5) * wob; d1 = np.full((N, N), 1e9); d2 = d1.copy(); c = np.zeros((N, N), int)
    for i, (px, py) in enumerate(P): dx = np.abs(X - px) % N; dy = np.abs(Y - py) % N; d = np.hypot(np.minimum(dx, N - dx), np.minimum(dy, N - dy)); m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); c = np.where(m, i, c); d1 = np.minimum(d, d1)
    return d2 - d1, c, g.random(n)
def vein(f, seed, w=.03): return 1 - st(0, w, np.abs(warp(fbm(f, seed, 1, 1, 3), 26, seed + 20) - .5))
def spots(f, seed, lo, hi): return st(lo, hi, warp(noise(f, seed), 8, seed + 1))
GAIN = dict(foe_ember=1.35, foe_iron=2.4, foe_steel=1.6, foe_horn=3.2, foe_leather=2.0, foe_fur_black=2.0, foe_fur_brown=1.7, foe_fur_gray=1.75, foe_robe=1.75, foe_membrane=1.8, foe_feather_dark=1.6, foe_shroud=1.3, foe_stone=1.15, foe_flayed=1.2, foe_tabard=1.3, foe_crimson=1.25)  # brighter than life: the game is dark
def save(name, h, col, k=1.5):
    col = col * GAIN.get(name, 1)
    if ONLY and name not in ONLY: return
    if 'feather' in name: col = col.mean((0, 1)) * .45 + col * .55; k *= .14  # calm enough not to flicker on far wings
    gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0); c = np.clip(col * np.clip(1 + (gx * .6 + gy) * k, .3, 1.9)[..., None], 0, 1); c = c.reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3)); im = bpy.data.images.new(name, N // 2, N // 2); im.pixels = np.dstack([c[::-1], np.ones((N // 2, N // 2))]).ravel().tolist(); im.filepath_raw = os.path.join(D, name + ".png"); im.file_format = "PNG"; im.save(); print("OK", name, c.mean((0, 1)).round(3))
mix = lambda a, b, t: a * (1 - t[..., None]) + b * t[..., None]
pore = noise(128, 7) * .5 + noise(256, 8) * .5; big = fbm(4, 11); mid = fbm(12, 12)
def flesh(base, dark, veinc, sore, s=0, vw=.028, va=.55, sa=.8):
    b, m = fbm(4, 11 + s), fbm(12, 12 + s); c = mix(V3(*dark), V3(*base), st(.25, .75, b * .6 + m * .4)); v = vein(4, 31 + s, vw) * st(.35, .6, fbm(4, 41 + s)); c = mix(c, V3(*veinc), v * va); so = spots(14, 51 + s, .74, .86) * st(.45, .6, fbm(3, 61 + s)); c = mix(c, V3(*sore), so * sa); wr = 1 - st(0, .05, np.abs(fbm(20, 71 + s, .6, 1.6) - .5)); return c * (.86 + .28 * pore)[..., None] * (1 - .20 * wr)[..., None], pore * .25 + v * .5 - so * .4 - wr * .3
c, h = flesh((.50, .53, .42), (.28, .33, .26), (.20, .13, .22), (.32, .10, .09)); save("foe_dead", h, c)
c, h = flesh((.64, .47, .42), (.44, .29, .29), (.34, .14, .22), (.45, .09, .08), 100, .03, .6); save("foe_pale", h, c)
c, h = flesh((.52, .075, .055), (.24, .022, .022), (.055, .008, .012), (.10, .01, .012), 200, .035, .8); e, i, r = cells(420, 5, 10); sc = st(0, 9, e); save("foe_crimson", h + sc * .5, c * (.62 + .45 * sc)[..., None])
c, h = flesh((.80, .77, .74), (.62, .60, .62), (.48, .50, .62), (.55, .38, .36), 300, .02, .4, .3); save("foe_porcelain", h * .4, mix(c, V3(.16, .12, .10), (1 - st(0, .010, np.abs(warp(fbm(3, 331, 1, 1, 3), 40, 7) - .5))) * st(.45, .55, fbm(3, 337)) * .8))
# a baby's skin: warm, soft and even, a little rosy
b = st(.25, .75, fbm(4, 351) * .6 + fbm(10, 352) * .4); c = mix(V3(.97, .78, .69), V3(1.0, .83, .74), b) * (.97 + .06 * pore)[..., None]; save("foe_baby", pore * .06, c)
# charred crust over glowing fire
e, i, r = cells(46, 21, 34); e2, i2, r2 = cells(260, 22, 14); crack = 1 - st(1, 13, e); hot = 1 - st(1, 7, e); heat = st(.28, .55, fbm(4, 25)); c = mix(V3(.26, .075, .060), V3(.135, .070, .068), st(.3, .7, fbm(6, 26)))
c = c * (.55 + .5 * r[i] + .35 * st(0, 6, e2))[..., None] * (.8 + .4 * pore)[..., None]; c = mix(c, V3(.42, .045, .012), crack * heat); c = mix(c, V3(1.0, .46, .10), hot * heat * .95); save("foe_ember", st(0, 9, e) * .8 + st(0, 5, e2) * .35, c)
# stone
cr = 1 - st(0, .020, np.abs(warp(fbm(3, 81, 1, 1, 4), 36, 82) - .5)); chip = spots(26, 83, .72, .8); c = mix(V3(.27, .28, .30), V3(.46, .46, .46), st(.25, .75, fbm(5, 84))) * (.75 + .5 * noise(200, 85))[..., None]; c = mix(c, V3(.07, .07, .08), cr * .85); moss = st(.56, .70, fbm(5, 86)) * (.5 + .5 * noise(120, 87)); c = mix(c, V3(.17, .22, .10), moss * .75); run = st(.55, .8, fbm(14, 88, 1, .12)); save("foe_stone", noise(90, 89) * .35 - cr * 1.1 - chip * .7, c * (1 - .45 * run)[..., None])
# metals
def metal(name, base, rust, s, ra=.8, ham=1.0):
    e, i, r = cells(150, s, 6); d = st(0, 22, e); scr = sum((np.abs(((x * math.cos(a) + y * math.sin(a)) * f + 30 * noise(3, s + k)) % 170 - 85) < .9) * st(.55, .7, noise(9, s + 40 + k)) for k, (a, f) in enumerate(((.6, 1), (2.2, 1), (1.2, 1), (2.8, 1)))); ru = st(.55, .70, fbm(6, s + 7)) * ra; g = st(.3, .8, fbm(4, s + 9)); c = V3(*base) * (.55 + .7 * g + .18 * d * ham)[..., None] * (.92 + .16 * noise(256, s + 2))[..., None]; c = mix(c, V3(*rust) * (.6 + .8 * noise(90, s + 5))[..., None], ru); c = c + (np.clip(scr, 0, 1) * (1 - ru))[..., None] * V3(*base) * .9; save(name, d * .28 * ham + ru * noise(110, s + 4) * .5, c, 1.2)
metal("foe_steel", (.27, .28, .31), (.20, .085, .038), 300); metal("foe_iron", (.105, .105, .115), (.17, .062, .028), 320); metal("foe_brass", (.52, .33, .11), (.12, .13, .08), 340, .6); metal("foe_gold", (.86, .60, .20), (.42, .22, .06), 360, .35, .3)
# bone
cr = 1 - st(0, .016, np.abs(warp(fbm(4, 401, 2, .5, 3), 20, 402) - .5)); c = mix(V3(.42, .33, .21), V3(.78, .71, .56), st(.25, .7, fbm(5, 403))) * (.85 + .3 * noise(140, 404, 1, .4))[..., None]; save("foe_bone", noise(120, 405, 1, .3) * .3 - cr * .8, mix(c, V3(.17, .11, .07), cr * .75 + spots(30, 407, .78, .88) * .6))
c = mix(V3(.030, .026, .028), V3(.115, .095, .085), st(.3, .8, fbm(6, 411, .5, 2))) * (.7 + .6 * noise(100, 412, .3, 2))[..., None]; save("foe_horn", np.sin((y + 14 * fbm(6, 413)) * math.pi / 16) * .25 + noise(120, 414, .3, 1.5) * .3, c)
# flayed meat: fibres, fat, rests of skin
fib = noise(90, 421, 1.6, .10) * .6 + noise(180, 422, 1.2, .14) * .4; fib = warp(fib, 30, 423); c = mix(V3(.16, .014, .016), V3(.50, .085, .068), st(.25, .75, fib)); fas = st(.62, .8, warp(fbm(7, 424, 1.4, .5), 24, 425)); c = mix(c, V3(.58, .43, .35), fas * .6); sk = st(.57, .60, warp(fbm(5, 426), 20, 427)); rim_ = st(.545, .57, warp(fbm(5, 426), 20, 427)) - sk; c = mix(c, V3(.47, .32, .26) * (.75 + .5 * mid)[..., None], sk * .9); c = mix(c, V3(.10, .008, .010), np.clip(rim_, 0, 1) * .8); save("foe_flayed", fib * .7 * (1 - sk) + sk * .8 + vein(5, 428) * .3, c)
# fur: hairs run along v
def fur(name, a, b, tip, s): q = warp(noise(100, s, 1.7, .10) * .5 + noise(200, s + 1, 1.25, .14) * .5, 22, s + 2); cl = fbm(6, s + 3, 1.5, .5); c = mix(V3(*a), V3(*b), st(.25, .75, q * .65 + cl * .35)); save(name, q * 1.1, mix(c, V3(*tip), st(.70, .86, q) * .6))
fur("foe_fur_gray", (.055, .055, .065), (.23, .23, .26), (.42, .42, .45), 500); fur("foe_fur_brown", (.055, .034, .024), (.235, .145, .090), (.40, .28, .18), 520); fur("foe_fur_black", (.018, .014, .016), (.085, .060, .055), (.17, .12, .10), 540); fur("foe_hair_gold", (.32, .19, .055), (.72, .50, .19), (.92, .76, .42), 560)
# cloth
T = 8; over = ((x // T + y // T) % 2) == 0; wv = np.where(over, np.abs(np.sin(math.pi * (x + 2 * noise(24, 5)) / T)) ** .7 * .55 + .2, np.abs(np.sin(math.pi * (y + 2 * noise(24, 6)) / T)) ** .7 * .5 + .1)
def cloth(name, base, dirt, stain, s, sa=.8): b = fbm(4, s); d = st(.48, .72, fbm(6, s + 10, 1, .5)); o = st(.60, .72, fbm(5, s + 20)); c = V3(*base) * (.6 + .8 * b)[..., None] * (.72 + .5 * wv)[..., None]; c = mix(c, V3(*dirt), d * .65); c = mix(c, V3(*stain) * (.7 + .5 * wv)[..., None], o * sa); hole = 1 - st(0, .012, np.abs(fbm(9, s + 30, .4, 2) - .5)); save(name, wv * .5 - hole * .4, c * (1 - .5 * hole)[..., None])
cloth("foe_shroud", (.27, .245, .205), (.13, .105, .075), (.15, .030, .026), 600); cloth("foe_tabard", (.36, .032, .030), (.085, .030, .026), (.05, .008, .010), 640); cloth("foe_white", (.74, .71, .66), (.52, .46, .38), (.44, .33, .20), 680, .35)
u, v = x % 128, y % 128; dm = np.abs(np.abs(u - 64) + np.abs(v - 64) - 58); fl = np.abs(np.hypot(u - 64, v - 64) - (20 + 9 * np.cos(np.arctan2(v - 64, u - 64) * 6))); go = np.clip((dm < 2.6) * 1. + (fl < 2.6) + (np.hypot(u - 64, v - 64) < 6), 0, 1) * (st(.38, .5, fbm(6, 701))); c = V3(.135, .030, .150) * (.55 + .9 * fbm(4, 702))[..., None] * (.72 + .5 * wv)[..., None]; c = mix(c, V3(.55, .37, .11), go * .85); c = mix(c, V3(.045, .018, .040), st(.52, .72, fbm(5, 703, 1, .5)) * .7); save("foe_robe", wv * .4 + go * .5, c)
cr = 1 - st(0, .035, np.abs(warp(fbm(9, 711, 1, 1, 3), 18, 712) - .5)); c = mix(V3(.055, .038, .030), V3(.185, .115, .075), st(.3, .75, fbm(5, 713))) * (.8 + .4 * pore)[..., None]; save("foe_leather", pore * .3 - cr * .7, c * (1 - .55 * cr)[..., None])
vv = np.clip(vein(3, 721, .035) + .7 * vein(7, 722, .03), 0, 1); c = mix(V3(.050, .022, .026), V3(.165, .055, .055), st(.3, .8, fbm(5, 723))); save("foe_membrane", vv * .8 + noise(60, 724, 1, .3) * .3, mix(c, V3(.26, .055, .050), vv * .6))
# feathers: one feather fills the picture: shaft in the middle (u), tip at v = 1
def feather(name, a, b, bar, s, nb=5, ba=.7): U = x / N; W = y / N; barb = np.sin((W * 46 - np.abs(U - .5) * 34 + 1.5 * noise(6, s)) * math.pi * 2); shaft = 1 - st(.010, .030, np.abs(U - .5)); bb = st(.35, .65, .5 + .5 * np.sin((W * nb + .25 * np.abs(U - .5) + .10 * noise(8, s + 1)) * math.pi * 2)); c = mix(V3(*a), V3(*b), st(.2, .8, fbm(6, s + 2))) * (.92 + .06 * barb)[..., None]; c = mix(c, V3(*bar), bb * ba); c = mix(c, V3(.55, .48, .38), shaft * .6); save(name, barb * .25 + shaft * .8, c)
feather("foe_feather_dark", (.12, .080, .052), (.30, .205, .130), (.050, .034, .026), 800); feather("foe_feather_white", (.70, .69, .70), (.93, .92, .90), (.60, .60, .66), 820, 2, .35); feather("foe_feather_pale", (.42, .36, .28), (.66, .58, .46), (.15, .095, .06), 840, 4, .75)
save("foe_black", pore * 0, V3(.012, .008, .009) * (.7 + .6 * mid)[..., None])
# fire that shines by itself: eyes, coals, spells
def glow(name, a, b): e, i, r = cells(60, 901, 30); t = st(0, 26, e) * .6 + .4 * fbm(6, 902); save(name, t * 0, mix(V3(*a), V3(*b), st(.2, .8, t)))
glow("foe_fire", (.95, .20, .02), (1, .80, .30)); glow("foe_glow_blue", (.10, .40, .95), (.70, .95, 1)); glow("foe_glow_red", (.75, .02, .02), (1, .35, .16)); glow("foe_glow_violet", (.40, .06, .90), (.85, .62, 1)); glow("foe_glow_yellow", (.85, .50, .02), (1, .95, .45)); glow("foe_glow_gold", (1, .70, .22), (1, .97, .80))
