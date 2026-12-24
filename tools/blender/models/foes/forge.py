"""Sculpting kit for the new enemies of the Godot game (foes/<type>.py). Runs inside Blender 5.3, needs nothing else.
Everything is made in DRAWN BODY coordinates (metres before the enemy's size; feet 0, knee .38, hip .74, elbow 1.33, shoulder 1.63,
neck 1.71, jaw hinge 1.80, head middle 1.88; faces -z) and cut into the game's parts at the end. Neighbouring parts are cut out of ONE
flowing skin, so a body has no seams while it stands still. Soft shadows in creases and paint (blood, dirt) go into the corner colours.
"""
import sys, os, math, json
import numpy as np
import bpy, openvdb
A3 = lambda *p: np.array(p, float)
def rot(rx, ry, rz):  # three.js / Assets.Rot order XYZ
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    return np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
def smooth(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ------------------------------------------------------------------ mesh = (verts, faces, normals, uvs)
def normals(v, f):
    n = np.zeros_like(v); c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def weld_normals(v, f):  # same place = same normal (closed rings)
    n = normals(v, f); _, i = np.unique(np.round(v, 5), axis=0, return_inverse=True); i = i.ravel(); s = np.zeros((i.max() + 1, 3)); np.add.at(s, i, n); s = s[i]
    return s / np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-12)
def boxuv(v, n, rep):
    a = np.abs(n); u = np.where(a[:, :1] > np.maximum(a[:, 1:2], a[:, 2:]), v[:, [2, 1]], np.where(a[:, 1:2] > a[:, 2:], v[:, [0, 2]], v[:, [0, 1]])); return u * rep
def flip(m): return m[0], m[1][:, ::-1], -m[2], m[3]
def mirror(m): S = np.array([-1, 1, 1]); return m[0] * S, m[1][:, ::-1], m[2] * S, m[3]

def tube(pts, r0, r1=None, sides=8, steps=None, flat=1.0, prof=None):
    """a round bar along a smooth curve; r0 -> r1; flat < 1 = pressed flat; prof(t) = extra thickness"""
    P = np.array(pts, float); r1 = r0 if r1 is None else r1
    if len(P) > 2:  # catmull-rom
        steps = steps or 6 * (len(P) - 1); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
        for t in np.linspace(0, len(P) - 1, steps + 1):
            i = min(int(t), len(P) - 2); s = t - i; a, b, c, d = Q[i:i + 4]; out.append(.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (3 * b - a - 3 * c + d) * s ** 3))
        P = np.array(out)
    elif steps: P = P[0] + (P[1] - P[0]) * np.linspace(0, 1, steps + 1)[:, None]
    n = len(P); T = np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    up = A3(0, 1, 0) if abs(T[0][1]) < .9 else A3(0, 0, 1); V = []; L = 0
    for i in range(n):
        s = np.cross(T[i], up); s /= np.linalg.norm(s); up = np.cross(s, T[i]); t = i / (n - 1); r = r0 + (r1 - r0) * t; r *= prof(t) if prof else 1
        for k in range(sides): a = math.tau * k / sides; V.append(P[i] + s * math.cos(a) * r + up * math.sin(a) * r * flat)
    V += [P[0], P[-1]]; F = []
    for i in range(n - 1):
        for k in range(sides): a, b = i * sides + k, i * sides + (k + 1) % sides; F += [(a, b, b + sides), (a, b + sides, a + sides)]
    for k in range(sides): F += [(n * sides, (k + 1) % sides, k), (n * sides + 1, (n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides)]
    V, F = np.array(V), np.array(F); F = outward(V, F); N = normals(V, F); return V, F, N, boxuv(V, N, 6)
def outward(V, F): return F if np.sum(V[F[:, 0]] * np.cross(V[F[:, 1]], V[F[:, 2]])) > 0 else F[:, ::-1]
def ring(c, R, r, ax=(0, 0, 0), sides=6, steps=12, arc=math.tau, sx=1.0):
    p = [(math.cos(t) * R * sx, math.sin(t) * R, 0) for t in np.linspace(0, arc, steps + 1)]; return tube((np.array(p) @ rot(*ax).T + np.array(c)).tolist(), r, sides=sides, steps=steps * 2)

def sheet(fn, nu, nv, rep=(3, 3), away=None, thick=.012, keep=None):
    """cloth: fn(u, v) -> point for arrays of u, v in 0..1. Gives (outside, inside)."""
    U, W = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij"); v = np.stack(fn(U.ravel(), W.ravel()), -1); f = []
    g = lambda i, j: i * (nv + 1) + j
    for i in range(nu):
        for j in range(nv):
            q = [g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)]
            f += [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if (i + j) % 2 else [(q[0], q[1], q[3]), (q[1], q[2], q[3])]
    f = np.array(f)
    a = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1); f = f[a > 1e-9]
    if keep is not None: f = f[keep(U.ravel(), W.ravel())[f].all(1)]
    n = weld_normals(v, f)
    if away is not None and np.sum(n * (v - np.array(away))) < 0: f, n = f[:, ::-1], -n
    u = np.stack([U.ravel() * rep[0], W.ravel() * rep[1]], -1); return (v, f, n, u), (v - n * thick, f[:, ::-1], -n, u)

# ------------------------------------------------------------------ sculpting with distances (smooth clay)
def smax(a, b, k): return -smin(-a, -b, k)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def ell(p, c, r, R=None):
    q = p - np.array(c, np.float32); q = q @ R.astype(np.float32) if R is not None else q; r = np.array(r, np.float32); a = np.linalg.norm(q / r, axis=-1); b = np.linalg.norm(q / (r * r), axis=-1); return a * (a - 1) / np.maximum(b, 1e-6)
def limb(p, a, b, ra, rb):  # bone with a different thickness at each end
    a, b = np.array(a, np.float32), np.array(b, np.float32); d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)
def clay(field, lo, hi, vox, tris, rep=6, relax=2):
    """field(p) -> distance; meshes it, smooths it and brings it down to `tris` triangles"""
    lo, hi = np.array(lo, float), np.array(hi, float); n = np.ceil((hi - lo) / vox).astype(int) + 1; ax = [(lo[i] + np.arange(n[i]) * vox).astype(np.float32) for i in range(3)]
    d = np.concatenate([field(np.stack(np.meshgrid(ax[0][i:i + 24], ax[1], ax[2], indexing="ij"), -1)) for i in range(0, n[0], 24)]).astype(np.float32); d = np.clip(d / vox, -4, 4)
    d[[0, -1]] = np.maximum(d[[0, -1]], 1); d[:, [0, -1]] = np.maximum(d[:, [0, -1]], 1); d[:, :, [0, -1]] = np.maximum(d[:, :, [0, -1]], 1)
    g = openvdb.FloatGrid(4.0); g.copyFromArray(d); v, t, q = g.convertToPolygons(0.0, 0.0); v = v * vox + lo; f = np.vstack([t.reshape(-1, 3), q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(int)
    me = bpy.data.meshes.new("c"); me.from_pydata(v.tolist(), [], outward(v, f).tolist()); o = bpy.data.objects.new("c", me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    if relax: m = o.modifiers.new("s", "SMOOTH"); m.factor = .5; m.iterations = relax
    m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, tris / len(f)); m.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); V = np.array([x.co[:] for x in e.vertices]); F = []
    for p in e.polygons: k = list(p.vertices); F += [(k[0], k[i], k[i + 1]) for i in range(1, len(k) - 1)]
    F = outward(V, np.array(F)); bpy.data.objects.remove(o); N = normals(V, F); return V, F, N, boxuv(V, N, rep)


def ell_cap(c, r, sq=(1, 1, 1), nu=14, nv=8):
    a, b = np.meshgrid(np.linspace(0, math.tau, nu + 1), np.linspace(0, math.pi, nv + 1), indexing="ij"); v = np.stack([np.sin(b) * np.cos(a), np.cos(b), np.sin(b) * np.sin(a)], -1).reshape(-1, 3); f = []
    for i in range(nu):
        for j in range(nv): p, q = i * (nv + 1) + j, (i + 1) * (nv + 1) + j; f += [(p, q, q + 1), (p, q + 1, p + 1)]
    v2 = v * r * np.array(sq); f = outward(v2, np.array(f)); return v2 + np.array(c), f, v / np.array(sq) / np.linalg.norm(v / np.array(sq), axis=1, keepdims=True), np.stack([a.ravel() * .5, b.ravel() * .5], -1)

def ragged(n, lo, hi, seed, drop=.18):
    """length of a torn hem at every column: long shreds, short bites"""
    g = np.random.default_rng(seed); a = g.uniform(lo, hi, n + 1); a[1::2] -= (hi - lo) * g.uniform(.2, .9, len(a[1::2])); d = g.random(n + 1) < drop; a[d] -= (hi - lo) * .7; a[-1] = a[0]; return lambda u: np.interp(u, np.linspace(0, 1, n + 1), a)
def folds(a, seed, k=(5, 9, 14)):
    g = np.random.default_rng(seed); return sum(w * np.sin(a * m + g.uniform(0, 6.28)) for w, m in zip((.5, .33, .2), k))
# ------------------------------------------------------------------ clay shapes: (distance function, low corner, high corner, softness, kind)
def _box(pts, r): P = np.array(pts, float); r = np.array(r, float).reshape(-1, 1) * np.ones(3) if np.ndim(r) else np.full((len(P), 3), float(r)); return (P - r).min(0), (P + r).max(0)
def E(c, r, turn=(0, 0, 0), k=.02, op="+"):
    """egg shape"""
    R = turn if isinstance(turn, np.ndarray) else rot(*turn); r = np.array(r, float) * np.ones(3); h = np.sqrt(((R * r) ** 2).sum(1)); c = np.array(c, float)
    return (lambda p: ell(p, c, r, R)), c - h, c + h, k, op
def L(a, b, ra, rb=None, k=.02, op="+"):
    """tapered bar with round ends"""
    rb = ra if rb is None else rb; lo, hi = _box([a, b], [ra, rb]); return (lambda p: limb(p, a, b, ra, rb)), lo, hi, k, op
def boxsplit(v, f, n, c, rep):
    """lays the picture on from the side each triangle faces; corners between two sides are doubled, so nothing smears"""
    a = np.abs(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])) * [1, .8, 1]; ax = a.argmax(1); key = f * 3 + ax[:, None]; q, i = np.unique(key.ravel(), return_inverse=True); o, w = q // 3, q % 3; p = v[o]; u = np.where((w == 0)[:, None], p[:, [2, 1]], np.where((w == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])) * rep; return p, i.reshape(-1, 3), n[o], u, np.broadcast_to(c, (len(v), 3))[o]
def frame(d, out):
    y = np.array(d, float); y /= np.linalg.norm(y); z = np.array(out, float); z = z - y * (z @ y); n = np.linalg.norm(z); z = z / n if n > 1e-6 else frame(d, (1, .1, .2))[:, 2]; return np.stack([np.cross(y, z), y, z], 1)
def M(a, b, w, thick, out, k=.012, op="+", over=1.12):
    """muscle from a to b: w = half width, thick = half thickness toward `out`"""
    a, b = np.array(a, float), np.array(b, float); return E((a + b) / 2, (w, np.linalg.norm(b - a) / 2 * over, thick), frame(b - a, out), k, op)
def chain(pts, r0, r1, k=.006, op="+"):
    n = len(pts) - 1; return [L(pts[i], pts[i + 1], r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n, k, op) for i in range(n)]
def bend(pts, n):
    """smooth curve through the points, as n + 1 points"""
    P = np.array(pts, float); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); o = []
    for t in np.linspace(0, len(P) - 1, n + 1): i = min(int(t), len(P) - 2); s = t - i; a, b, c, d = Q[i:i + 4]; o.append(.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (3 * b - a - 3 * c + d) * s ** 3))
    return np.array(o)
def rough(amp, f, seed=0, lo=(-9, -9, -9), hi=(9, 9, 9)):
    """uneven skin"""
    g = np.random.default_rng(seed); W = g.normal(0, f, (7, 3)); ph = g.uniform(0, 6.28, 7); return (lambda p: amp * sum(np.sin(p @ W[i].astype(np.float32) + ph[i]) for i in range(7)) / 2.6), np.array(lo, float), np.array(hi, float), 0, "n"
def flipx(s):
    """the same shapes for the other side"""
    X = np.array([-1, 1, 1], np.float32); return [((lambda p, f=f: f(p * X)), np.array([-hi[0], lo[1], lo[2]]), np.array([-lo[0], hi[1], hi[2]]), k, op) for f, lo, hi, k, op in s]
def moved(s, pos=(0, 0, 0), R=None, k=1.0):
    R = np.eye(3) if R is None else R; pos = np.array(pos, float); o = []
    for f, lo, hi, kk, op in s:
        C = np.array([[(lo, hi)[i][0], (lo, hi)[j][1], (lo, hi)[m][2]] for i in (0, 1) for j in (0, 1) for m in (0, 1)]) @ R.T * k + pos; o.append(((lambda p, f=f: f(((p - pos.astype(np.float32)) @ R.astype(np.float32)) / k) * k), C.min(0), C.max(0), kk * k, op))
    return o

class Grid:
    def __init__(s, lo, hi, vox): s.v = vox; s.lo = np.array(lo, float); s.n = np.ceil((np.array(hi, float) - s.lo) / vox).astype(int) + 1; s.ax = [(s.lo[i] + np.arange(s.n[i]) * vox).astype(np.float32) for i in range(3)]
    def eval(s, shapes, far=.2, pad=.05):
        D = np.full(s.n, far, np.float32)
        for f, lo, hi, k, op in shapes:
            q = pad + k if op != "n" else 0; a = np.maximum(np.floor((lo - q - s.lo) / s.v).astype(int), 0); b = np.minimum(np.ceil((hi + q - s.lo) / s.v).astype(int) + 1, s.n)
            if (b <= a).any(): continue
            sl = tuple(slice(a[i], b[i]) for i in range(3)); p = np.stack(np.meshgrid(*[s.ax[i][sl[i]] for i in range(3)], indexing="ij"), -1); d = f(p).astype(np.float32); c = D[sl]
            D[sl] = c + d if op == "n" else (smin(c, d, k) if k > 0 else np.minimum(c, d)) if op == "+" else (smax(c, -d, max(k, 1e-4)))
        return D
    def pts(s): return np.stack(np.meshgrid(*s.ax, indexing="ij"), -1)
    def at(s, D, p):  # value between the grid corners
        q = np.clip((p - s.lo) / s.v, 0, np.array(s.n) - 1.001); i = q.astype(int); f = q - i; o = 0
        for x in (0, 1):
            for y in (0, 1):
                for z in (0, 1): o = o + D[i[:, 0] + x, i[:, 1] + y, i[:, 2] + z] * np.abs(1 - x - f[:, 0]) * np.abs(1 - y - f[:, 1]) * np.abs(1 - z - f[:, 2])
        return o
    def mesh(s, D, tris, relax=1):
        d = np.clip(D / s.v, -4, 4)
        for i in range(3): e = [slice(None)] * 3; e[i] = [0, -1]; d[tuple(e)] = np.maximum(d[tuple(e)], 1)
        g = openvdb.FloatGrid(4.0); g.copyFromArray(d); v, t, q = g.convertToPolygons(0.0, 0.0)
        if len(v) < 4: return None
        v = v * s.v + s.lo; f = np.vstack([t.reshape(-1, 3), q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(int); me = bpy.data.meshes.new("c"); me.from_pydata(v.tolist(), [], outward(v, f).tolist()); o = bpy.data.objects.new("c", me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
        if relax: m = o.modifiers.new("s", "SMOOTH"); m.factor = .5; m.iterations = relax
        m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, tris / len(f)); m.use_collapse_triangulate = True; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); V = np.zeros(len(e.vertices) * 3); e.vertices.foreach_get("co", V); V = V.reshape(-1, 3); e.calc_loop_triangles(); F = np.zeros(len(e.loop_triangles) * 3, int); e.loop_triangles.foreach_get("vertices", F); F = outward(V, F.reshape(-1, 3)); bpy.data.objects.remove(o)
        N = np.stack([s.at(D, V + np.eye(3)[i] * s.v) - s.at(D, V - np.eye(3)[i] * s.v) for i in range(3)], -1); L_ = np.linalg.norm(N, axis=1, keepdims=True); N2 = normals(V, F); N = np.where(L_ > 1e-6, N / np.maximum(L_, 1e-9), N2); N = np.where((np.sum(N * N2, 1) < .3)[:, None], N2, N); return V, F, N

HINGE = {"arm": 1.33, "leg": .38}
class Foe:
    """collects one enemy; k = its bulk (width)"""
    def __init__(s, name, k, tex=1.7):
        s.name, s.k, s.rep = name, k, tex; s.skin = {p: [] for p in ("torso", "head", "jaw", "arm", "leg", "L", "R")}; s.mat = dict(torso="skin", head="skin", jaw="skin", arm="skin", leg="skin"); s.other = {}; s.parts = {}; s.extra = []; s.slots = {}; s.own = {}; s.paint = None; s.tris = dict(torso=5200, head=3400, jaw=900, arm=1500, hand=2300, leg=1500, foot=1700); s.vox = dict(torso=.0062, head=.0036, jaw=.0033, arm=.0038, leg=.0044); s.split = {"arm": True, "leg": True}; s.fields = {}; s.rj = dict(arm=.10 * k / .9, leg=.115 * k / .9, neck=.075); s.t0 = __import__("time").time(); s.reps = {}
    def rc(s, p):
        k = s.k; H = 1.07 - .74; return {"head": A3(0, 1.55 + H, 0), "torso": A3(0, 1.07, 0), "armL": A3(-.33 * k, 1.02 + H, 0), "armR": A3(.33 * k, 1.02 + H, 0), "legL": A3(-.12 * k, .38, 0), "legR": A3(.12 * k, .38, 0), "wingL": A3(0, 1.07, 0), "wingR": A3(0, 1.07, 0)}[p]
    def shade(s, part, mat, v, n, g=None, D=None, soft=1.0):
        ao = np.ones(len(v))
        if g is not None:
            for h, w in ((.012, .24), (.028, .34), (.06, .30)): ao -= w * soft * (1 - np.clip(g.at(D, v + n * h) / h, 0, 1))
        c = np.repeat(np.clip(ao, .26, 1)[:, None], 3, 1); return c * s.paint(part, mat, v, n) if s.paint else c
    def give(s, key, mat, mesh, c=None):
        """a finished piece: key = part|seg, corners in body coordinates"""
        v, f, n = mesh[:3]; part = key.split("|")[0]
        if c is None: c = s.shade(part, mat, v, n)
        u = mesh[3] if len(mesh) > 3 and mesh[3] is not None else None
        if u is None: v, f, n, u, c = boxsplit(v, f, n, c, s.reps.get(mat, s.rep))
        s.parts.setdefault(f"{s.name}{'_armor' if key.endswith('*') else ''}|{key.rstrip('*')}", {}).setdefault(mat, []).append((v - s.rc(part), f, n, u, c))
    def both(s, key, mat, mesh, c=None, box=False, side="B"):
        """made for the left side (x < 0); goes on the left (L), mirrored on the right (R), or on both (B)"""
        if box or len(mesh) < 4: mesh = (*mesh[:3], None)
        q = key.split("|")[0]; [s.give(key.replace(q, q + "L", 1), mat, mesh, c)] if side in "BL" else 0; [s.give(key.replace(q, q + "R", 1), mat, mirror(mesh), c)] if side in "BR" else 0
    def solid(s, key, mat, shapes, tris, vox=.004, both=False, soft=1.0, relax=1):
        """separate sculpted thing of one material"""
        lo = np.min([q[1] for q in shapes if q[4] == "+"], 0) - .03; hi = np.max([q[2] for q in shapes if q[4] == "+"], 0) + .03; g = Grid(lo, hi, vox); D = g.eval(shapes); m = g.mesh(D, tris, relax)
        if m is None: print("EMPTY", key, mat); return
        c = s.shade(key.split("|")[0], mat, m[0], m[2], g, D, soft); m = (*m, None)
        s.both(key, mat, m, c, side="B" if both is True else both) if both else s.give(key, mat, m, c); return m
    def body(s):
        """turns the skin shapes into parts"""
        k = s.k; J = {"arm": A3(-.27 * k, 1.60, 0), "leg": A3(-.115 * k, .76, 0), "neck": A3(0, 1.72, .01)}; ball = lambda P, c, r: np.linalg.norm(P - c.astype(np.float32), axis=-1) - r; sk = s.skin
        def bounds(a, m=.05): a = [q for q in a if q[4] == "+"]; return np.min([q[1] for q in a], 0) - m, np.max([q[2] for q in a], 0) + m
        def cut(own, near, joints, g):
            A = g.eval(own); B = g.eval(near) if near else None; P = g.pts(); al = A if B is None else smin(A, B, s.blend); r = A - .008
            for c, rad in joints: r = np.minimum(r, ball(P, c, rad))
            return (np.maximum(al, r) if B is not None else A), al, P
        s.blend = getattr(s, "blend", .035); arms = sk["arm"] + flipx(sk["arm"]) if sk["arm"] else []; legs = sk["leg"] + flipx(sk["leg"]) if sk["leg"] else []; X = np.array([-1, 1, 1])
        if sk["torso"]:
            g = Grid(*bounds(sk["torso"]), s.vox["torso"]); D, al, _ = cut(sk["torso"], arms + legs, [(J["arm"], s.rj["arm"] * .8), (J["arm"] * X, s.rj["arm"] * .8), (J["leg"], s.rj["leg"] * .8), (J["leg"] * X, s.rj["leg"] * .8)], g); m = g.mesh(D, s.tris["torso"]); s.fields["torso"] = (g, al, m); q = s.mat["torso"]; s.give("torso|main", q, m, s.shade("torso", q, m[0], m[2], g, al))
        for p, lower, sd in (("arm", "hand", "L"), ("arm", "hand", "R"), ("leg", "foot", "B")) if sk["L"] or sk["R"] else (("arm", "hand", "B"), ("leg", "foot", "B")):
            sp = sk[p] + sk.get(sd, []) if p == "arm" else sk[p]
            if not sp: continue
            mt = s.mat[p]; g = Grid(*bounds(sp), s.vox[p]); D, al, P = cut(sp, sk["torso"], [(J[p], s.rj[p])], g); h = HINGE[p]; hx = float(s.own.get(p + "x", s.rc(p + "L")[0])); hz = -.01 * k if p == "arm" else -.05 * k; c = A3(hx, h, hz); r = s.own.get(p + "r", .052 * k / .9 if p == "arm" else .066 * k / .9); y = P[..., 1]
            for seg, cutoff, n in (("main", h - y, s.tris[p]), ("lower", y - h, s.tris[lower])):
                m = g.mesh(np.maximum(D, np.minimum(cutoff, ball(P, c, r if seg == "main" else r * .97))) if s.split[p] else D, n)
                if m is None or (seg == "lower" and not s.split[p]): continue
                s.fields[p + seg] = (g, al, m); s.both(f"{p}|{seg}", mt, (*m, None), s.shade(p + "L", mt, m[0], m[2], g, al), side=sd)
        if sk["head"]:
            g = Grid(*bounds(sk["head"]), s.vox["head"]); D = g.eval(sk["head"]); m = g.mesh(D, s.tris["head"]); s.fields["head"] = (g, D, m); q = s.mat["head"]; s.give("head|main", q, m, s.shade("head", q, m[0], m[2], g, D))
        if sk["jaw"]:
            g = Grid(*bounds(sk["jaw"]), s.vox["jaw"]); D = g.eval(sk["jaw"]); m = g.mesh(D, s.tris["jaw"]); s.fields["jaw"] = (g, D, m); q = s.mat["jaw"]; s.give("head|lower", q, m, s.shade("head", q, m[0], m[2], g, D))
    def scatter(s, field, n, seed=1, keep=None):
        """n random spots on a sculpted surface: places and outward directions"""
        v, f, nn = s.fields[field][2][:3]; g = np.random.default_rng(seed); a = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1); i = g.choice(len(f), n * 4, p=a / a.sum()); u = g.random((n * 4, 2)); u = np.where(u.sum(1, keepdims=True) > 1, 1 - u, u); w = np.stack([1 - u.sum(1), u[:, 0], u[:, 1]], 1); p = (v[f[i]] * w[..., None]).sum(1); q = (nn[f[i]] * w[..., None]).sum(1); q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
        if keep is not None: o = keep(p, q); p, q = p[o], q[o]
        return p[:n], q[:n]
    def save(s, out):
        o = {}; tot = 0
        for n, ms in s.parts.items():
            o[n] = {}
            for mat, l in ms.items():
                at = 0; V, F, N, U, C = [], [], [], [], []
                for v, f, nn, u, c in l: V.append(v); F.append(f + at); N.append(nn); U.append(u); C.append(np.broadcast_to(c, (len(v), 3))); at += len(v)
                V, F, N, U, C = map(np.concatenate, (V, F, N, U, C)); tot += len(F); o[n][mat] = {"v": np.round(V, 5).ravel().tolist(), "f": F.ravel().tolist(), "n": np.round(N, 4).ravel().tolist(), "u": np.round(U, 4).ravel().tolist(), "c": np.round(np.clip(C, 0, 1) * 255).astype(int).ravel().tolist()}
        json.dump({"parts": o, "slots": {s.name: s.slots}}, open(out, "w")); print("FOE", s.name, tot, "tris", round(__import__("time").time() - s.t0, 1), "s", {n: sum(len(q["f"]) // 3 for q in m.values()) for n, m in o.items()})

# ------------------------------------------------------------------ anatomy (left side, x < 0; s.k = width)
POSE = {"claw": (.20, .50, .45, .30, .60, .50, .05), "relax": (.34, .52, .40, .13, .34, .60, .20), "grip": (.85, 1.20, .80, .04, .35, .62, .42), "spread": (.05, .30, .34, .42, .85, .42, .0)}
def hand_shapes(pose="claw", size=1.0, thin=1.0, claws=1.0, long=1.0, web=0.0, fingers=4):
    """left hand: palm at zero, fingers to -z curling to -y. Gives (shapes, claw curves)"""
    c0, c1, c2, spread, tout, tfwd, tup = POSE[pose]; s = -1; o, nails = [], []; q = thin
    o += [E((0, .001, .004), (.038, .0145 * q ** .5, .046), k=.01), L((0, -.001, .035), (0, -.002, .080), .023 * q ** .5, .0215 * q ** .5, .014), E((-s * .022, -.008, .012), (.017, .013, .027), k=.01), E((s * .027, -.006, .006), (.012, .011, .028), k=.01)]
    F_ = ((-.029, .040, .029, .023, .0084, -1.12, -.04), (-.0095, .046, .034, .025, .0087, -.25, 0), (.0105, .041, .031, .024, .0082, .45, .06), (.0285, .034, .025, .020, .0073, 1.18, .13)) if fingers == 4 else ((-.026, .042, .032, .025, .0112, -1.1, 0), (0, .048, .036, .027, .0118, .05, 0), (.026, .040, .030, .024, .0108, 1.15, .1))
    for x, l1, l2, l3, rad, spr, curl in F_:
        x *= s; sx = spr * s * spread; a = c0 + curl; b = a + c1; c = b + c2; p = [A3(x, .003, -.036)]; rad *= q
        for l, ang in ((l1 * long, a), (l2 * long, b), (l3 * long, c)): p.append(p[-1] + A3(sx * l, -math.sin(ang) * l, -math.cos(ang) * l))
        for i in range(3): o += [L(p[i], p[i + 1], rad * (.96 - .12 * i), rad * (.80 - .1 * i), .004), E(p[i], rad * (1.26 - .13 * i), k=.004)]
        o += [L(p[0] + A3(0, .005 * q, 0), A3(x * .5, .0075, .05), .0032, .0024, .004)]; d = A3(sx * .45, -math.sin(c + .1), -math.cos(c + .1)); d /= np.linalg.norm(d); claws = max(claws, .01); out = A3(0, math.cos(c), -math.sin(c)); ln = .034 * claws; r = p[3] - d * .006 + out * rad * .2; nails.append(((r, r + d * ln * .5 + out * .004, r + d * ln * 1.05 - out * .007 * claws), rad * .74))
    t0 = A3(-s * .033, -.004, .002); t1 = t0 + A3(-s * .029 * tout, .02 * tup - .006, -.036 * tfwd) * long; t2 = t1 + A3(-s * .016 * (tout - .2), .014 * tup - .013, -.032 * tfwd) * long; o += [L(A3(-s * .018, -.003, .028), t0, .0135 * q, .012 * q, .010), L(t0, t1, .0118 * q, .0088 * q, .005), E(t1, .0112 * q, k=.004), L(t1, t2, .0094 * q, .007 * q, .004)]
    d = t2 - t1 + A3(0, -.004, 0); d /= np.linalg.norm(d); r = t2 - d * .006; nails.append(((r, r + d * .017 * claws + A3(0, .004, 0), r + d * .033 * claws + A3(0, -.005, 0)), .0078 * q)); return moved(o, k=size), [((*(A3(*z) * size for z in c),), r * size) for c, r in nails]
def grip(F, hold, fwd, back, size=1.0, thin=1.0, claws=.6, nail="bone", side="B", pose="grip", wrist=(0, 1.062, -.030), rw=.0185, **kw):
    """a hand closed round a bar at `hold`; fwd = where the fingers point, back = where the back of the hand looks (left hand)"""
    sh, nails = hand_shapes(pose, size, thin, claws, **kw); x = F.own.get("handx", F.rc("armL")[0]); z_ = -A3(*fwd); z_ /= np.linalg.norm(z_); y_ = A3(*back); y_ -= z_ * (y_ @ z_); y_ /= np.linalg.norm(y_); R = np.stack([np.cross(y_, z_), y_, z_], 1); o = A3(*hold) - R @ A3(0, -.030, -.046) * size
    F.skin["arm" if side == "B" else side] += moved(sh, o, R) + [L((x + wrist[0], wrist[1] + .03, wrist[2]), o + R @ A3(0, 0, .058) * size, rw * F.k / .9, rw * F.k / .9, .015)]
    for c_, r in nails if claws > .05 else (): F.both("arm|lower", nail, tube([R @ q + o for q in c_], r, .0005, 6, 6, .72, lambda t: 1 - .12 * t), box=True, side=side)
def add_hand(F, pose="claw", size=1.0, thin=1.0, claws=1.0, palm=.7, at=(0, 1.055, -.03), nail="bone", side="B", **kw):
    """hangs the hand on the wrist; palm = how far the palm is turned back (0 = toward the leg, 1.57 = backward)"""
    sh, nails = hand_shapes(pose, size, thin, claws, **kw); x = F.own.get("handx", F.rc("armL")[0]); c, s_ = math.cos(palm), math.sin(palm)
    y_ = A3(-c, 0, -s_); z_ = A3(0, .985, .17 if at[2] < -.02 else .1); z_ /= np.linalg.norm(z_); y_ -= z_ * (y_ @ z_); y_ /= np.linalg.norm(y_); R = np.stack([np.cross(y_, z_), y_, z_], 1); o = A3(x, at[1], at[2]) - R @ A3(0, 0, .072 * size)
    F.skin["arm" if side == "B" else side] += moved(sh, o, R)
    for c_, r in nails if claws > .05 else (): m = tube([R @ q + o for q in c_], r, .0005, 6, 6, .72, lambda t: 1 - .12 * t); F.both("arm|lower", nail, m, box=True, side=side)
    F.hand = (o, R); return o, R
def arm_shapes(F, m=.3, thin=1.0, g=.0):
    """m = muscle 0..1.3, g = bony 0..1"""
    k = F.k / .9; x = F.rc("armL")[0]; X = lambda v: v * k; el = A3(x, 1.33, -.004); wr = A3(x, 1.062, -.030); sh = A3(X(-.262), 1.605, .002); u = X(.026 + .010 * m) * thin; z = X(1.0); a = []
    a += [L(sh, el, u * 1.05, u * .92, .02), E(sh, X(.040 + .014 * m) * thin, k=.03), M(sh + A3(X(.012), .045, X(-.02)), A3(x - X(.006), 1.475, X(-.014)), X(.024 + .016 * m) * thin, X(.020 + .014 * m) * thin, (-.5, 0, -1), .010), M(sh + A3(X(-.01), .052, 0), A3(x - X(.012), 1.465, 0), X(.026 + .017 * m) * thin, X(.022 + .015 * m) * thin, (-1, 0, 0), .010), M(sh + A3(X(.012), .040, X(.024)), A3(x - X(.004), 1.48, X(.016)), X(.022 + .015 * m) * thin, X(.018 + .013 * m) * thin, (-.4, 0, 1), .010)]
    a += [M((x + X(.004), 1.535, X(-.018)), (x + X(.004), 1.352, X(-.022)), X(.021 + .015 * m) * thin, X(.017 + .017 * m) * thin, (0, 0, -1), .009), M((x - X(.012), 1.54, X(.020)), (x - X(.008), 1.385, X(.022)), X(.016 + .012 * m) * thin, X(.016 + .015 * m) * thin, (-.4, 0, 1), .009), M((x + X(.014), 1.54, X(.018)), (x + X(.010), 1.375, X(.020)), X(.016 + .011 * m) * thin, X(.015 + .013 * m) * thin, (.4, 0, 1), .009)]
    f0 = X(.0265 + .009 * m) * thin; a += [E(el, f0 * 1.06, k=.018), E(el + A3(0, -.004, X(.027) * thin), (X(.0145), .018, X(.014)), k=.007), E(el + A3(X(.026) * thin, .004, .004), X(.0125), k=.007), E(el + A3(X(-.027) * thin, .002, -.002), X(.0125), k=.007), L(el, wr, f0 * .82, X(.0175 + .004 * m) * (.6 + .4 * thin), .018)]
    a += [M((x - X(.016), 1.385, X(-.010)), (x - X(.008), 1.17, X(-.030)), X(.016 + .011 * m) * thin, X(.014 + .010 * m) * thin, (-1, 0, -.4), .008), M((x + X(.012), 1.33, X(-.018)), (x + X(.006), 1.15, X(-.034)), X(.016 + .010 * m) * thin, X(.013 + .010 * m) * thin, (.4, 0, -1), .008), M((x - X(.002), 1.335, X(.018)), (x - X(.002), 1.14, X(-.008)), X(.015 + .009 * m) * thin, X(.012 + .009 * m) * thin, (-.3, 0, 1), .008), L((x, 1.31, X(.026) * thin), (x - X(.010), 1.08, X(-.012)), .0065, .006, .010)]
    a += [E((x - X(.015), 1.075, X(-.020)), (X(.0105), .012, X(.0105)), k=.006)]
    F.skin["arm"] += a
def leg_shapes(F, m=.3, thin=1.0, foot="human", toes=5, claws=.7, nail="bone", size=1.0):
    k = F.k / .9; x = F.rc("legL")[0]; X = lambda v: v * k; hip = A3(x, .77, .004); kn = A3(x, .385, X(-.040)); an = A3(x, .085, X(.020)); a = []; T = thin
    a += [L(hip, kn, X(.046 + .014 * m) * T, X(.033 + .006 * m) * T, .03), E(hip + A3(0, .01, 0), X(.066 + .016 * m) * (.5 + .5 * T), k=.03), M((x - X(.030), .80, X(-.012)), (x - X(.022), .43, X(-.050)), X(.026 + .017 * m) * T, X(.022 + .017 * m) * T, (-1, 0, -.6), .011), M((x, .80, X(-.035)), (x + X(.002), .455, X(-.066)), X(.026 + .013 * m) * T, X(.020 + .016 * m) * T, (0, 0, -1), .010), M((x + X(.028), .72, X(-.020)), (x + X(.022), .415, X(-.052)), X(.024 + .017 * m) * T, X(.022 + .018 * m) * T, (1, 0, -.7), .011), M((x + X(.036), .82, X(.006)), (x + X(.016), .52, X(-.010)), X(.026 + .013 * m) * T, X(.026 + .012 * m) * T, (1, 0, 0), .014)]
    a += [M((x - X(.018), .80, X(.034)), (x - X(.020), .40, X(-.012)), X(.024 + .014 * m) * T, X(.022 + .017 * m) * T, (-.4, 0, 1), .010), M((x + X(.018), .80, X(.034)), (x + X(.018), .40, X(-.012)), X(.023 + .013 * m) * T, X(.021 + .016 * m) * T, (.4, 0, 1), .010)]
    a += [E(kn, X(.034 + .004 * m) * (.5 + .5 * T), k=.02), E(kn + A3(0, .010, X(-.030)), (X(.021), .027, X(.013)), k=.006), E(kn + A3(0, -.036, X(-.026)), (X(.013), .016, X(.011)), k=.006), E(kn + A3(X(.024), -.004, 0), X(.018), k=.008), E(kn + A3(X(-.024), -.004, 0), X(.018), k=.008)]
    a += [L(kn, an, X(.029 + .004 * m) * T, X(.0195 + .003 * m) * (.5 + .5 * T), .02), M((x + X(.013), .375, X(.004)), (x + X(.010), .185, X(.030)), X(.020 + .013 * m) * T, X(.020 + .016 * m) * T, (.4, 0, 1), .009), M((x - X(.015), .37, X(.004)), (x - X(.012), .205, X(.028)), X(.019 + .012 * m) * T, X(.018 + .014 * m) * T, (-.5, 0, 1), .009), L((x, .22, X(.040)), (x, .055, X(.052)), X(.011), X(.0105), .012), M((x - X(.013), .355, X(-.044)), (x - X(.004), .13, X(-.004)), X(.014 + .007 * m) * T, X(.013 + .008 * m) * T, (-.8, 0, -1), .008), L((x + X(.006), .34, X(-.062)), (x + X(.008), .11, X(-.002)), .008, .008, .010)]
    z = size
    if foot == "hoof":
        a[:] = [q for q in a if q[2][1] > .30 or q[4] != "+"]; an2 = A3(x, .20, X(.060)); a += [L(kn, an2, X(.036 + .006 * m), X(.024), .02), M((x, .37, X(.010)), (x, .22, X(.062)), X(.026 + .010 * m), X(.024 + .012 * m), (0, 0, 1), .01), E(an2, X(.029), k=.01), L(an2, (x, .075, X(.002)), X(.024), X(.029), .02)]
        for s_ in (-1, 1): F.solid("leg|lower", nail, [L((x + s_ * X(.017), .060, X(.004)), (x + s_ * X(.024), .020, -X(.040)), X(.022), X(.027), .008), E((x + s_ * X(.022), .012, X(.020)), (X(.020), .022, X(.022)), k=.01), E((x, -.03, 0), (.4, .030, .4), k=.002, op="-"), E((x - s_ * X(.002), .02, -X(.060)), (X(.0035), .08, X(.050)), k=.002, op="-")], 260, .004, both=True)
    if foot in ("human", "claw"):
        a += [E((x + X(.021), .088, X(.020)), X(.0135), k=.006), E((x - X(.022), .078, X(.024)), X(.0135), k=.006), E((x, .038, X(.052)), (X(.029) * z, .035, X(.032) * z), k=.018), L((x, .075, X(.010)), (x + X(.003), .038, X(-.080) * z), X(.030), X(.023), .02), E((x, .024, X(-.050) * z), (X(.040) * z, .020, X(.062) * z), k=.016), E((x + X(.018), .024, X(-.085) * z), (X(.020) * z, .021, X(.026) * z), k=.01)]; ts = 0
        for i in range(toes):
            t = i / max(1, toes - 1); tx = x + X((.028 - .062 * t) * z); r = X(.0125 - .0045 * t) * z * (1.25 if toes < 5 else 1); z0 = X(-.088 + .020 * t) * z; ln = X(.046 - .016 * t) * z * (1.5 if foot == "claw" else 1); sp = X(.010 * (.5 - t) * (2.4 if foot == "claw" else 1)); p = [A3(tx, .026, z0), A3(tx + sp * .6, .027 + (.010 if foot == "claw" else 0), z0 - ln * .5), A3(tx + sp, .014, z0 - ln)]
            a += [L(p[0], p[1], r * .95, r * .9, .005), E(p[1], r * 1.02, k=.004), L(p[1], p[2], r * .88, r * .78, .005)]; d = p[2] - p[1]; d /= np.linalg.norm(d)
            if claws: F.both("leg|lower" if F.split["leg"] else "leg|main", nail, tube([p[2] - d * r * .4, p[2] + d * .013 * claws + A3(0, .006, 0), p[2] + d * .032 * claws + A3(0, -.006 * claws, 0)], r * .8, .0006, 6, 5, .7), box=True)
    F.skin["leg"] += a
def torso_shapes(F, m=.3, g=.0, belly=0.0, ribs=0.0, waist=1.0, chest=1.0):
    """m muscle, g gaunt (sunken belly, sharp bones), belly = pot, ribs = how far the ribs show"""
    k = F.k / .9; X = lambda v: v * k; a = []; w = waist; c = chest
    a += [E((0, 1.455, X(.012)), (X(.150 + .022 * m) * c, .185, X(.105 + .014 * m) * c), k=.03), E((0, 1.585, X(.010)), (X(.178 + .030 * m) * c, .075, X(.082 + .018 * m) * c), k=.04), L((0, 1.30, X(.016)), (0, 1.02, X(.010)), X(.098 + .020 * m) * w, X(.094 + .018 * m) * w, .05), E((0, .905, X(.012)), (X(.142 + .014 * m), .105, X(.098 + .012 * m)), k=.045), E((0, .80, X(.012)), (X(.115), .085, X(.082)), k=.04), L((0, 1.60, X(.026)), (0, 1.775, X(.002)), X(.046 + .020 * m), X(.042 + .016 * m), .03)]
    if belly: a += [E((0, 1.10, X(-.035 * belly)), (X(.115 + .070 * belly), .165, X(.090 + .085 * belly)), k=.05)]
    if ribs: a[0] = E((0, 1.455, X(.012)), (X(.140) * c, .175, X(.098) * c), k=.03)
    b = [E((X(-.105), 1.632, X(-.006)), (X(.115), .036, X(.056 + .012 * m)), (0, 0, .18), k=.03), E((X(-.085), 1.612, X(-.046)), (X(.105), .040, X(.030 + .020 * m)), k=.03)]
    b += [M((X(-.028), 1.735, X(.018)), (X(-.215), 1.640, X(.014)), X(.034 + .022 * m), X(.026 + .022 * m), (0, 1, .3), .018), E((X(-.235), 1.600, .002), X(.046 + .016 * m), k=.03), L((X(-.016), 1.652, X(-.082 - .006 * m)), (X(-.120), 1.668, X(-.070)), .0115, .010, .010), L((X(-.120), 1.668, X(-.070)), (X(-.225), 1.655, X(-.012)), .010, .012, .010), L((X(-.012), 1.655, X(-.070)), (X(-.044), 1.775, X(.004)), X(.0125 + .006 * m), X(.013 + .006 * m), .008)]
    b += [M((X(-.035), 1.52, X(-.092 - .012 * m)), (X(-.200), 1.585, X(-.050)), X(.050 + .012 * m), X(.018 + .026 * m), (0, -.1, -1), .012), M((X(-.030), 1.475, X(-.096 - .012 * m)), (X(-.185), 1.565, X(-.052)), X(.030 + .018 * m), X(.013 + .022 * m), (0, -.2, -1), .012)] if m > .05 else []
    b += [M((X(-.150) * c, 1.56, X(.050)), (X(-.105) * w, 1.17, X(.045)), X(.036 + .018 * m), X(.022 + .022 * m), (-1, 0, .7), .018), M((X(-.060), 1.60, X(.085)), (X(-.160), 1.44, X(.075)), X(.044 + .012 * m), X(.018 + .012 * m), (-.3, 0, 1), .012), L((X(-.050), 1.63, X(.096)), (X(-.085), 1.44, X(.108)), .010, .012, .012), M((X(-.030), 1.42, X(.092)), (X(-.030), .94, X(.082)), X(.022 + .010 * m), X(.017 + .012 * m), (0, 0, 1), .014)]  # lats, shoulder blade, long back muscles
    if m > .05:
        for i, (y, h) in enumerate(((1.325, .034), (1.245, .036), (1.160, .038), (1.055, .058))): b += [E((X(-.031), y, X(-.092 - .010 * m + .006 * (i == 3)) * w), (X(.027 + .004 * m), h, X(.010 + .014 * m)), k=.007)]
        for i in range(4): b += [M((X(-.098) * c, 1.41 - i * .050, X(-.074)), (X(-.142) * c, 1.445 - i * .050, X(-.012)), X(.017), X(.010 + .010 * m), (-1, 0, -.6), .007)]  # serratus
        b += [M((X(-.105) * w, 1.24, X(-.040)), (X(-.085) * w, 1.00, X(-.062)), X(.036), X(.014 + .014 * m), (-1, 0, -.6), .014)]
    b += [L((X(-.128), 1.000, X(.014)), (X(-.096), .950, X(-.062)), X(.013 + .008 * g), X(.011 + .006 * g), .014), M((X(-.055), .99, X(.075)), (X(-.080), .80, X(.070)), X(.058), X(.040 + .012 * m), (-.2, 0, 1), .018)]
    if ribs:
        for i in range(8):
            y = 1.575 - i * .038; r = 1 - .018 * i - .05 * (i > 5) * (i - 5); p = [(X(-.154 * c * r) * math.sin(t) - X(.006), y - .050 * math.sin(t * .9) ** 1.0 + .020 * (t > 1.7) * (t - 1.7), X(.012) - X(.114 * c * r) * math.cos(t)) for t in np.linspace(.22 + .035 * max(0, i - 4) * 1.6, 2.6, 9)]; b += chain(p, .0068 + .0035 * ribs, .0060 + .003 * ribs, .008)
    if g: b += [E((X(-.040), 1.13, X(-.112)), (X(.062), .115, X(.042 * g)), k=.03, op="-"), E((X(-.075), 1.715, X(-.030)), (X(.030), .018, X(.022)), k=.014, op="-"), E((X(-.125), .985, X(-.075)), (X(.030), .050, X(.018 * g)), k=.02, op="-")]
    a += b + flipx(b)
    a += [E((0, 1.70 - i * .053, X(np.interp(1.70 - i * .053, [.95, 1.1, 1.25, 1.4, 1.55, 1.64, 1.70], [.086, .094, .102, .112, .101, .084, .064]) - .006)), (X(.011 + .003 * g), .0135, X(.012 + .012 * g)), k=.007) for i in range(15)] if g > .15 else [L((0, 1.62, X(.128)), (0, 1.0, X(.118)), .008, .008, .016, "-")]
    if m > .05: a += [L((0, 1.62, X(-.128 - .022 * m)), (0, 1.40, X(-.124 - .020 * m)), .008, .007, .012, "-"), L((0, 1.36, X(-.116 - .020 * m) * w), (0, 1.0, X(-.112 - .014 * m) * w), .005, .005, .010, "-"), E((0, 1.105, X(-.113 - .012 * m) * w - .055 * belly), (.008, .011, .012), k=.006, op="-")]
    F.skin["torso"] += a
def eyes(F, c, r, mat="eye", glow=1.0):
    """two eyes; c = the left one"""
    v = ell_cap(A3(*c), r, (1, .9, .8), 10, 7); o = np.full((len(v[0]), 3), glow); F.give("head|main", mat, v, o); F.give("head|main", mat, mirror(v), o)
def teeth(F, key, n, width, y, z0, bow, length, r, up=False, mat="bone", fang=1.6, seed=0, lean=0.0):
    """a bow of teeth; the third from the middle is a fang"""
    g = np.random.default_rng(seed); d = 1 if up else -1
    for i in range(n):
        t = (i / (n - 1) - .5) * 2; x = t * width / 2; z = z0 + bow * t * t; f = fang if abs(abs(t) - .5) < 1.05 / (n - 1) else 1; h = length * f * g.uniform(.75, 1.1); F.give(key, mat, tube([(x, y - d * .004, z), (x * 1.02, y + d * h * .55, z - .002 - lean), (x * (1 - .05), y + d * h, z + .002 - lean)], r * (1 + .25 * (f > 1)), r * .12, 5, 3, .8))
def strands(F, key, mat, roots, dirs, length, r, n=6, seed=1, fall=1.0, wave=.012, flat=.45, sides=4, c=None, spread=.3):
    """hair: thin locks that fall down from their roots"""
    g = np.random.default_rng(seed)
    for p, d in zip(roots, dirs):
        ln = length * g.uniform(.6, 1.1); p = np.array(p, float); q = np.array(d, float) + g.normal(0, spread, 3); q /= np.linalg.norm(q); pts = [p - q * .006]; v = q * .9
        for i in range(n): v = v * (1 - .33 * fall) + A3(0, -.55 * fall, 0) + g.normal(0, .10, 3); v /= np.linalg.norm(v); pts.append(pts[-1] + v * ln / n)
        F.give(key, mat, tube(pts, r, r * .1, sides, n + 1, flat, lambda t: 1 - .2 * t), c)
def tufts(F, key, mat, P, N, flow, length, w, seed=1, lift=.35, both=False, thick=.35, col=None, tip=.55):
    """fur: short flat pointed locks lying over the skin along flow(p, n)"""
    g = np.random.default_rng(seed); V, Fc, Nn, U, C = [], [], [], [], []; at = 0
    for p, n in zip(P, N):
        d = np.array(flow(p, n), float); d = d - n * (d @ n); q = np.linalg.norm(d)
        if q < 1e-5: continue
        d = d / q + g.normal(0, .16, 3); ln = length * g.uniform(.65, 1.25) * (1 - .30 * max(0, n[1])); s_ = np.cross(d, n); s_ /= np.linalg.norm(s_); ww = w * g.uniform(.7, 1.2); a = p - n * ww * .3; m_ = p + d * ln * .5 + n * ln * lift * .42; e = p + d * ln + n * ln * lift * .10; t = n * ww * thick; up = max(0, n[1]); m_[1] -= ln * up * .16; e[1] -= ln * up * .62
        v = np.array([a - s_ * ww * .8, a + t * 1.6, a + s_ * ww * .8, m_ - s_ * ww, m_ + t * 1.7, m_ + s_ * ww, e]); f = np.array([(0, 3, 1), (1, 3, 4), (1, 4, 2), (2, 4, 5), (3, 6, 4), (4, 6, 5)]); c = np.cross(v[4] - v[3], v[1] - v[3]); f = f if c @ n > 0 else f[:, ::-1]
        nn = np.array([n - s_ * .7, n, n + s_ * .7, n - s_ * .8, n, n + s_ * .8, n + d * .4]); nn /= np.linalg.norm(nn, axis=1, keepdims=True); u0 = g.random(2); V.append(v); Fc.append(f + at); Nn.append(nn); U.append(u0 + np.array([(0, 0), (.5, 0), (1, 0), (0, .5), (.5, .5), (1, .5), (.5, 1)]) * [ww * 2, ln] * F.reps.get(mat, F.rep)); b = g.uniform(.72, 1); C.append(np.outer([.45, .5, .45, .8, .9, .8, 1], np.ones(3)) * b * (np.array(col) if col is not None else 1)); at += 7
    if not V: return
    m = tuple(map(np.concatenate, (V, Fc, Nn, U))); (F.both if both else F.give)(key, mat, m, np.concatenate(C))
def cloth(F, key, mat, fn, nu, nv, rep, away, thick=.007, both=False, dark=.35, inner=None, keep=None):
    """torn cloth seen from both sides; folds get soft shadows"""
    o, i = sheet(fn, nu, nv, rep, away, thick, keep); v, f, n, u = o; r = np.array(v) - v.mean(0); lap = np.zeros(len(v)); cnt = np.zeros(len(v)); s_ = np.zeros_like(v)
    for a, b in ((0, 1), (1, 2), (2, 0)): np.add.at(s_, f[:, a], v[f[:, b]]); np.add.at(cnt, f[:, a], 1)
    h = np.sum((s_ / np.maximum(cnt, 1)[:, None] - v) * n, 1); c = np.clip(.86 - h * 60, .35, 1)[:, None] * np.ones(3); g = F.both if both else F.give; p = F.paint(key.split("|")[0], mat, v, n) if F.paint else 1; g(key, mat, o, c * p); g(key, inner or mat, i, c * p * dark)
def blood(v, at, r, seed=0):
    """multiplier that turns the surface blood red near a spot"""
    d = np.linalg.norm((v - np.array(at)) / np.array(r), axis=1); g = np.random.default_rng(seed); W = g.normal(0, 60, (5, 3)); d = d + .25 * sum(np.sin(v @ w) for w in W) / 2.2; t = np.clip(1.3 - d, 0, 1)[:, None]; return 1 - t * np.array([.45, .93, .93])

# ------------------------------------------------------------------ hard things: plates, blades, beams (sharp edges stay sharp)
def hard(v, f, ang=38):
    """corners doubled where two faces meet at a sharp angle"""
    v, f = np.array(v, float), np.array(f, int); q = np.unique(np.round(v, 6), axis=0, return_inverse=True)[1].ravel(); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); ar = np.linalg.norm(fn, axis=1); ok = ar > 1e-10; f, fn = f[ok], fn[ok]; un = fn / ar[ok][:, None]; at = {}
    for i, t in enumerate(f):
        for c in t: at.setdefault(q[c], []).append(i)
    P, N, Fo, seen = [], [], [], {}; lim = math.cos(math.radians(ang))
    for i, t in enumerate(f):
        o = []
        for c in t:
            l = at[q[c]]; n = fn[[j for j in l if un[j] @ un[i] > lim]].sum(0); n /= max(np.linalg.norm(n), 1e-12); key = (q[c], *np.round(n, 2))
            if key not in seen: seen[key] = len(P); P.append(v[c]); N.append(n)
            o.append(seen[key])
        Fo.append(o)
    return np.array(P), np.array(Fo), np.array(N)
def lathe(prof, n=20, a0=-math.pi, a1=math.pi, c=(0, 0), keel=0.0, thick=.007, R=None, at=None, wob=0.0, ang=38, sq=2.0, kw=.16):
    """a plate bent round the body: rows of (height, half width, front, back); a = 0 looks forward. keel = ridge down the front. Has a rim, seen from both sides"""
    A = np.linspace(a0, a1, n + 1); full = a1 - a0 > 6.28; P = np.array(prof, float); g = np.random.default_rng(int(abs(P).sum() * 1e4) % 9999); rows = []
    for y, w, fr, bk in P: s_, c_ = np.sin(A), np.cos(A); q = (np.abs(s_) ** sq + np.abs(c_) ** sq) ** (-1 / sq); z = np.where(c_ > 0, fr + keel * np.exp(-(A / kw) ** 2), bk); rows.append(np.stack([c[0] + s_ * w * q, np.full(n + 1, y), c[1] - c_ * z * q], 1))
    V = np.array(rows); mid = V.mean((0, 1)); m = len(P); V += g.normal(0, 1, V.shape) * wob
    if full: V[:, -1] = V[:, 0]
    d = np.zeros_like(V); d[:, :, 0] = np.sin(A); d[:, :, 2] = -np.cos(A); I = V - d * thick; v = np.concatenate([V.reshape(-1, 3), I.reshape(-1, 3)]); o = m * (n + 1); G = lambda i, j: i * (n + 1) + j; f = []
    up = P[-1, 0] > P[0, 0]
    for i in range(m - 1):
        for j in range(n): a, b, e, h = G(i, j), G(i, j + 1), G(i + 1, j + 1), G(i + 1, j); t = [(a, e, b), (a, h, e)]; f += t if up else [x[::-1] for x in t]; t = [(a + o, b + o, e + o), (a + o, e + o, h + o)]; f += t if up else [x[::-1] for x in t]
    for i, top in ((0, not up), (m - 1, up)):
        for j in range(n): a, b = G(i, j), G(i, j + 1); t = [(a, b, b + o), (a, b + o, a + o)]; f += [x[::-1] for x in t] if top else t
    if not full:
        for j, e in ((0, 1), (n, 0)):
            for i in range(m - 1): a, b = G(i, j), G(i + 1, j); t = [(a, b, b + o), (a, b + o, a + o)]; f += t if bool(e) == up else [x[::-1] for x in t]
    V2, F2, N2 = hard(v, f, ang)
    if R is not None or at is not None: R = np.eye(3) if R is None else R; V2 = V2 @ R.T + (A3(*at) if at is not None else 0); N2 = N2 @ R.T
    return V2, F2, N2
def blade(pts, width, thick, wdir, ang=20, tip=True):
    """diamond-shaped blade along the points; width in direction wdir"""
    P = np.array(pts, float); n = len(P); W = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(width)), width) if np.ndim(width) else np.full(n, float(width)); v, f = [], []; wd = A3(*wdir)
    for i in range(n): t = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]; t /= np.linalg.norm(t); w = wd - t * (wd @ t); w /= np.linalg.norm(w); h = np.cross(t, w) * thick * (min(1, W[i] / max(W) + .15)); v += [P[i] - w * W[i], P[i] + h, P[i] + w * W[i], P[i] - h]
    for i in range(n - 1):
        for j in range(4): a, b = i * 4 + j, i * 4 + (j + 1) % 4; f += [(a, b, b + 4), (a, b + 4, a + 4)]
    f += [(0, 2, 1), (0, 3, 2), (4 * n - 4, 4 * n - 3, 4 * n - 2), (4 * n - 4, 4 * n - 2, 4 * n - 1)]; v = np.array(v); return hard(v, outward(v, np.array(f)), ang)
def beam(c, size, R=None, bev=.12):
    """block with cut-off edges"""
    x, y, z = np.array(size, float) / 2; b = bev * min(x, y, z) * 2; S = [(a, d) for a, d in ((-x + b, -z), (x - b, -z), (x, -z + b), (x, z - b), (x - b, z), (-x + b, z), (-x, z - b), (-x, -z + b))]; v = [(a, -y + b, d) for a, d in S] + [(a, y - b, d) for a, d in S]; k = [1 - b / x, 1 - b / z]; v += [(a * k[0], -y, d * k[1]) for a, d in S] + [(a * k[0], y, d * k[1]) for a, d in S]; f = []
    for j in range(8): a, e = j, (j + 1) % 8; f += [(a, e, e + 8), (a, e + 8, a + 8), (a + 8, e + 8, e + 24), (a + 8, e + 24, a + 24), (a, a + 16, e + 16), (a, e + 16, e)]
    f += [(16, 16 + j, 17 + j) for j in range(1, 7)] + [(24, 25 + j, 24 + j) for j in range(1, 7)]; v = np.array(v); R = np.eye(3) if R is None else (R if isinstance(R, np.ndarray) else rot(*R)); v, f, n = hard(v, outward(v, np.array(f)), 25); return v @ R.T + A3(*c), f, n @ R.T
def lace(v, f, n): return v, f, n
def rivet(p, d, r=.008): d = A3(*d); d /= np.linalg.norm(d); v, f, n = ell_cap(A3(0, 0, 0), r, (1, .6, 1), 6, 4)[:3]; Q = frame(d, (.1, .2, .3)); return v @ Q.T + A3(*p), f, n @ Q.T
def grime(v, lo=.45, f=22, seed=0):
    """uneven dirt for hard things"""
    g = np.random.default_rng(seed); W = g.normal(0, f, (6, 3)); p = g.uniform(0, 6, 6); q = sum(np.sin(v @ W[i] + p[i]) for i in range(6)) / 3; return np.clip(.85 + .35 * q, lo, 1)[:, None] * np.ones(3)
def skull_shapes(open_=.0):
    """bare skull (head part) and jaw bone (lower part)"""
    h = [E((0, 1.960, .018), (.076, .080, .095), k=.02), E((0, 1.900, -.045), (.056, .056, .056), k=.022), E((0, 1.840, -.066), (.038, .028, .040), k=.016)]
    s = [M((-.012, 1.934, -.098), (-.066, 1.940, -.064), .010, .011, (0, .3, -1), .008), E((-.054, 1.874, -.072), (.019, .012, .024), (0, .5, .1), k=.007), L((-.064, 1.868, -.052), (-.066, 1.888, .012), .0075, .008, .008), E((-.032, 1.903, -.106), (.0215, .0205, .030), k=.005, op="-"), E((-.058, 1.845, -.060), (.018, .030, .036), k=.010, op="-"), E((-.074, 1.925, -.030), (.012, .026, .030), k=.012, op="-")]
    H = h + s + flipx(s) + [E((-.0075, 1.862, -.112), (.0075, .0165, .018), (0, 0, -.25), k=.004, op="-"), E((.0075, 1.862, -.112), (.0075, .0165, .018), (0, 0, .25), k=.004, op="-")] + [L((-.030 + .0075 * i, 1.838, -.112 + .55 * abs(-.030 + .0075 * i) ** 1.5), (-.030 + .0075 * i, 1.818, -.108 + .55 * abs(-.030 + .0075 * i) ** 1.5), .0009, .0009, .002, "-") for i in range(9)] + [L((0, 1.74, .012), (0, 1.88, .030), .022, .030, .02)]
    j = [L((-.060, 1.835, .000), (-.052, 1.765, -.016), .0095, .012, .010), L((-.052, 1.765, -.016), (-.018, 1.742, -.090), .012, .013, .010)]; return H, j + flipx(j) + [E((0, 1.742, -.092), (.024, .015, .014), k=.01)]
def sockets(F, y=1.903, x=.032, z=-.086, mat="dark"):
    F.solid("head|main", mat, [E((-x, y, z), (.019, .018, .016), k=0), E((x, y, z), (.019, .018, .016), k=0), E((0, 1.862, -.092), (.012, .015, .010), k=0)], 160, .004)

def bones_body(F, ribs=9):
    """a bare skeleton: spine, ribs, breastbone, shoulder blades, hips, long bones"""
    k = F.k / .9; X = lambda v: v * k; b = []; sp = lambda y: np.interp(y, [.90, 1.0, 1.15, 1.30, 1.45, 1.60, 1.72], [.050, .040, .038, .060, .082, .060, .020])
    t = [E((0, y, X(sp(y))), (X(.021), .017, X(.022)), k=.006) for y in np.arange(.93, 1.74, .038)] + [L((0, y, X(sp(y)) + .012), (0, y - .010, X(sp(y)) + .046), .0085, .005, .006) for y in np.arange(.95, 1.72, .038)] + [L((0, 1.62, -X(.088)), (0, 1.40, -X(.110)), X(.017), X(.012), .010), L((0, .93, X(.04)), (0, 1.70, X(.045)), .012, .012, .012)]
    for i in range(ribs):
        y = 1.60 - i * .038; w = np.interp(i, [0, 2, 5, 9], [.085, .125, .142, .118]); d = np.interp(i, [0, 3, 6, 9], [.080, .112, .118, .098]); dr = .055 + .006 * i; e = .12 if i < 6 else .5 + .28 * (i - 6); b += chain([(-X(w) * math.sin(a) - .004, y - dr * (1 + math.cos(a)) / 2 * 1.0 + (.030 * max(0, 1 - a / .9) if i > 2 else 0), X(.012) - X(d) * math.cos(a) + X(.030) * (a > 2.4) * (a - 2.4)) for a in np.linspace(e, 2.95, 12)], .0078, .0074, .004)
    b += [L((-.012, 1.645, -X(.080)), (-X(.110), 1.668, -X(.055)), .0095, .009, .006), L((-X(.110), 1.668, -X(.055)), (-X(.235), 1.640, X(.004)), .009, .012, .006), M((-X(.070), 1.61, X(.085)), (-X(.125), 1.43, X(.088)), X(.045), X(.008), (-.35, 0, 1), .008), L((-X(.055), 1.60, X(.092)), (-X(.225), 1.635, X(.035)), .010, .013, .008)]
    b += [M((-X(.075), 1.005, X(.018)), (-X(.060), .85, X(.020)), X(.062), X(.014), (-.6, 0, -.8), .010), L((-X(.135), .985, -X(.02)), (-X(.050), 1.02, X(.055)), .012, .013, .010), L((-X(.07), .86, -X(.02)), (0, .845, -X(.045)), .012, .012, .010), E((-X(.108), .800, .002), X(.030), k=.014)]
    F.skin["torso"] += t + b + flipx(b); x = F.rc("armL")[0]; l = F.rc("legL")[0]
    F.skin["arm"] += [E((-X(.262), 1.612, .002), X(.027), k=.008), L((-X(.265), 1.60, .0), (x, 1.345, -.002), .0135, .0115, .010), E((x - .012, 1.338, 0), .016, k=.006), E((x + .012, 1.338, 0), .016, k=.006), L((x - .010, 1.33, .004), (x - .013, 1.075, -.026), .0088, .0085, .005), L((x + .010, 1.345, .016), (x + .010, 1.075, -.030), .0092, .007, .005), E((x, 1.066, -.030), (.022, .014, .015), k=.006), L((x - .006, 1.56, -.006), (x + .004, 1.31, -.022), .0042, .0042, .004)]
    F.skin["leg"] += [E((-X(.112), .775, .002), X(.028), k=.01), L((-X(.118), .76, .002), (l, .405, -X(.038)), .0165, .014, .012), E((l - .015, .395, -X(.034)), (.018, .020, .022), k=.006), E((l + .015, .395, -X(.034)), (.018, .020, .022), k=.006), E((l, .405, -X(.066)), (.015, .018, .009), k=.004), L((l + .004, .365, -X(.034)), (l + .002, .085, X(.012)), .0135, .0105, .008), L((l - .019, .35, -X(.022)), (l - .016, .085, X(.018)), .0062, .0065, .005)]
def tatter_sleeve(F, key, mat, pts, r0, r1, seed, rep=(1, 1.4), both=True, lo=.7, side=None, thick=.007, n=16):
    """torn sleeve along a line"""
    h_ = ragged(n, lo, 1.0, seed, .2); P = np.array(bend(pts, 20))
    def fn(u, v):
        t = v * h_(u) * 20; j = np.minimum(t.astype(int), 19); f = (t - j)[:, None]; c = P[j] * (1 - f) + P[j + 1] * f; a = u * math.tau; r = (r0 + (r1 - r0) * v ** 1.5) * (np.minimum(1, v * 5 + .04) ** .5 if key == 'arm|main' else 1) * (1 + .09 * np.sin(a * 5 + v * 4)); d = P[-1] - P[0]; d /= np.linalg.norm(d); q = frame(d, (0, 0, -1)); return (c + (q[:, 0] * np.cos(a)[:, None] + q[:, 2] * np.sin(a)[:, None]) * r[:, None]).T
    cloth(F, key, mat, fn, n, 7, rep, tuple(np.mean(P, 0)), thick, both=both)
def flame(F, key, mat, at, h, w, n=7, seed=1, both=False, side=None):
    g = np.random.default_rng(seed)
    for i in range(n): a = i * 2.4; q = w * .55 * (i / n) ** .5; p = A3(*at) + A3(math.cos(a) * q, 0, math.sin(a) * q); l = h * (1 - .5 * i / n) * g.uniform(.8, 1.1); m = tube(bend([p, p + A3(g.normal(0, w * .18), l * .35, g.normal(0, w * .18)), p + A3(-math.cos(a) * w * .25, l * .7, -math.sin(a) * w * .2), p + A3(g.normal(0, w * .2), l, g.normal(0, w * .2))], 6), w * (.42 - .025 * i), .001, 6, 7, 1, lambda t: math.sin(min(1, t * 2.2 + .35) * math.pi / 2)); (F.both(key, mat, m, np.ones(3), side=side, box=True) if side else F.give(key, mat, m, np.ones(3)))
def mini_skull(F, key, mat, dark, at, R, k, side=None, tris=420):
    H, J = skull_shapes(); sh = moved(H[:-1] + [E((0, 1.79, -.075), (.034, .030, .040), k=.01)], A3(*at) - R @ A3(0, 1.90, 0) * k, R, k); F.solid(key, mat, sh, tris, .0062 * k / .5, both=side or False)
    for s_ in (-1, 1): m = ell_cap(A3(s_ * .032, 1.903, -.080), .021, (1, 1, .9), 6, 4); m = ((m[0] - A3(0, 1.90, 0)) @ R.T * k + A3(*at), m[1], m[2] @ R.T); (F.both(key, dark, m, side=side) if side else F.give(key, dark, m))
def fur(F, field, key, n, length, w, mat, flow=(0, -1, .10), lift=.35, both=False, keep=None, seed=1, col=None, thick=.35):
    """a coat of fur over a sculpted surface"""
    P, N = F.scatter(field, n, seed, keep); f = flow if callable(flow) else (lambda p, q: flow); tufts(F, key, mat, P, N, f, length, w, seed, lift, both, thick, col)
def plume(root, tip, w, up, curl=.0, n=5, seg=5):
    """one feather: flat vane with a slight roof shape, picture laid along it"""
    a, b = A3(*root), A3(*tip); d = b - a; ln = np.linalg.norm(d); d /= ln; up = A3(*up); s_ = np.cross(d, up); s_ /= np.linalg.norm(s_); h = np.cross(s_, d); v, u, f = [], [], []
    prof = [.35, .85, 1.0, .95, .72, .10] if seg == 5 else np.interp(np.linspace(0, 1, seg + 1), [0, .2, .4, .6, .8, 1], [.35, .85, 1, .95, .72, .1])
    for i in range(seg + 1): t = i / seg; c = a + d * ln * t + h * curl * ln * t * t; q = w * prof[i]; v += [c - s_ * q - h * q * .22, c, c + s_ * q - h * q * .22]; u += [(.5 - .48 * prof[i], t), (.5, t), (.5 + .48 * prof[i], t)]
    for i in range(seg):
        for j in range(2): p = i * 3 + j; f += [(p, p + 1, p + 4), (p, p + 4, p + 3)]
    v, f, u = np.array(v), np.array(f), np.array(u); nn = normals(v, f)
    if nn.mean(0) @ h < 0: f, nn = f[:, ::-1], -nn
    return v, f, nn, u
def feathers(F, key, mat, l, both=False, dark=.62, tone=1.0, seed=1, sides=(1, -1)):
    """many feathers as one piece, seen from both sides; l = (root, tip, half width, up[, curl])"""
    g = np.random.default_rng(seed); V, Fc, N, U, C = [], [], [], [], []; at = 0
    for q in l:
        v, f, n, u = plume(*q); b = g.uniform(.80, 1.0) * tone; c = np.repeat(np.interp(u[:, 1], [0, .35, 1], [.45, .85, 1.0]) * b, 3).reshape(-1, 3)
        for s_ in sides: V.append(v if s_ == 1 else v - n * .0015); Fc.append((f if s_ == 1 else f[:, ::-1]) + at); N.append(n * s_); U.append(u); C.append(c * (1 if s_ == 1 else dark)); at += len(v)
    (F.both if both else F.give)(key, mat, tuple(map(np.concatenate, (V, Fc, N, U))), np.concatenate(C))
def coat(F, field, key, mat, n, length, w, flow, both=False, keep=None, seed=1, lift=.22, tone=1.0):
    """small overlapping feathers on a sculpted surface"""
    P, N = F.scatter(field, n, seed, keep); g = np.random.default_rng(seed); l = []; o = np.argsort(P[:, 1])
    for p, nn in zip(P[o], N[o]): d = A3(*(flow(p, nn) if callable(flow) else flow)); d = d - nn * (d @ nn) + g.normal(0, .10, 3); d /= max(np.linalg.norm(d), 1e-6); ln = length * g.uniform(.75, 1.2); l.append((p - nn * .003, p + d * ln + nn * ln * lift, w * g.uniform(.8, 1.15), nn, -.10, 5, 3))
    feathers(F, key, mat, l, both, .5, tone, seed, (1,))
def bird_wing(F, mat, root, wrist, tip, span=9, prim=.62, sec=.46, down=(0, -1, .10), bone=None, cov=None, tone=1.0, w=.055):
    """wing: long fingers at the end, shorter feathers to the body, two rows of small ones on top"""
    R_, W_, T_ = A3(*root), A3(*wrist), A3(*tip); D = A3(*down); D /= np.linalg.norm(D); el_ = R_ * .5 + W_ * .5 + A3(0, -.10, .03); arm = np.array(bend([R_, el_, W_, W_ * .45 + T_ * .55 + A3(0, .03, 0)], 24)); out = T_ - W_; out /= np.linalg.norm(out); up = np.cross(out, D); up = up if up[2] > 0 else -up; l = []; m = []
    for i in range(span): t = i / (span - 1); p = arm[24 - int(t * 7)]; d = out * (1 - t) ** 1.1 * 1.0 + D * (t * 1.0 + .06); d /= np.linalg.norm(d); l.append((p, p + d * prim * (1 - .22 * t), w * 1.05, up + D * .0, -.06)); m.append((p + up * .012, p + d * prim * .50 + up * .014, w * .95, up, -.05))
    for i in range(12): t = i / 11; p = arm[17 - int(t * 16)]; d = D + out * (.16 - .20 * t); d /= np.linalg.norm(d); l.append((p + up * .004 * (i % 2), p + d * sec * (1 - .32 * t), w * 1.1, up, -.06)); m.append((p + up * .014, p + d * sec * .50 + up * .016, w, up, -.05))
    s_ = [(arm[i] + up * .024 + D * .0, arm[i] + (D * .8 + out * .45) * .135 + up * .030, w * .66, up, -.10, 5, 3) for i in range(1, 25)]; F_ = [(arm[i] - up * .010, arm[i] + (D * .8 + out * .45) * .20 - up * .016, w * .8, -up, -.05, 5, 3) for i in range(1, 25, 2)]
    feathers(F, "wing|main", mat, l, True, .8, tone, 3); feathers(F, "wing|main", cov or mat, m, True, .7, tone * .92, 4); feathers(F, "wing|main", cov or mat, s_ + F_, True, .7, tone, 5); F.both("wing|main", bone or "skin", tube(arm, .034, .012, 7, 20), box=True)

def bat_wing(F, key, bone, skin, root, el_, wrist, tips, inner, sag=.26, r=.040, holes=(1, 3), hook=1.0, rep=(1.1, 1.3), nv=9):
    """wing of bones and skin; key "wing|main" = its own part, or "torso|main" """
    own = key.startswith("wing"); root, el_, wrist = A3(*root), A3(*el_), A3(*wrist); tips = [A3(*t) for t in tips]
    def give(mat, m): m = (*m[:3], None); F.both(key, mat, m) if own else (F.give(key, mat, m), F.give(key, mat, mirror(m)))
    bone_ = lambda pts, r0, r1: give(bone, tube(bend(pts, 10), r0, r1, 7, 12)); bone_([root, el_, wrist], r, r * .6); give(bone, tube([wrist - A3(-.01, .01, 0), wrist + A3(-.02, .09, -.02) * hook, wrist + A3(-.075, .150, -.045) * hook], r * .55, .001, 6, 6)); give(bone, ell_cap(el_, r, (1, 1, 1), 8, 6)); give(bone, ell_cap(wrist, r * .85, (1, 1, 1), 8, 6))
    L_ = np.linalg.norm(tips[0] - wrist); ribs = [np.array(bend([wrist, (wrist + t) / 2 + A3(-.03, .08 - .02 * i, .05) * L_, t], 10)) for i, t in enumerate(tips)] + [np.array(bend([el_, *[A3(*q) for q in inner[0]]], 10)), np.array(bend([root, *[A3(*q) for q in inner[1]]], 10))]; n = len(tips)
    for i in range(n): give(bone, tube(ribs[i], r * .43, r * .07, 6, 14))
    give(bone, tube(ribs[n], r * .3, r * .07, 5, 10))
    for i in range(n + 1):
        a, b = ribs[i], ribs[i + 1]
        def web(u, v, a=a, b=b, i=i): t = v * 10; j = np.minimum(t.astype(int), 9); f = (t - j)[:, None]; P = a[j] * (1 - f) + a[j + 1] * f; Q = b[j] * (1 - f) + b[j + 1] * f; o = P * (1 - u[:, None]) + Q * u[:, None]; m = np.sin(u * math.pi) * v; mid = (wrist + root) / 2; o = o + (mid - o) * (m * v * sag * (1 + .25 * np.sin(u * 31 + i)))[:, None]; o[:, 2] += .05 * m; return o.T
        kp = lambda u, v, i=i: ~((np.abs(u - .55) < .13) & (np.abs(v - .74 + .05 * i) < .08) & (i in holes)); aw = (-.6, 1.4, -2)
        if own: cloth(F, key, skin, web, 7, nv, rep, aw, .010, both=True, dark=.8, keep=kp)
        else: cloth(F, key, skin, web, 7, nv, rep, aw, .010, dark=.8, keep=kp); cloth(F, key, skin, lambda u, v, w=web: (lambda q: np.stack([-q[0], q[1], q[2]]))(w(u, v)), 7, nv, rep, (.6, 1.4, -2), .010, dark=.8, keep=kp)
def stitches(F, key, pts, mat="dark", w=.016, n=9, r=.0032, out=(0, 0, -1)):
    """a sewn-up cut"""
    P = np.array(bend(pts, n * 2)); F.give(key, mat, tube(P, r * 1.2, sides=4, steps=n * 2)); o = A3(*out)
    for i in range(1, n * 2, 2): d = P[min(i + 1, len(P) - 1)] - P[i - 1]; s_ = np.cross(d, o); s_ /= max(np.linalg.norm(s_), 1e-9); F.give(key, mat, tube([P[i] - s_ * w - o * .004, P[i] + o * .006, P[i] + s_ * w - o * .004], r, sides=4, steps=3))
def on_skin(F, field, x, y, front=True):
    """the point of the sculpted surface right in front of (x, y)"""
    v = F.fields[field][2][0]; q = v[(v[:, 2] < .02) if front else (v[:, 2] > .0)]; i = ((q[:, 0] - x) ** 2 + (q[:, 1] - y) ** 2).argmin(); return A3(x, y, q[i, 2])
