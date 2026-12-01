"""Bloodkeep enemy SCULPT (the "bigger redesign"), run with the Blender Python module:
    python sculpt.py all_specs.json baked.json [type,type,...]

Every body part segment (main / below the hinge) and material slot is rebuilt as a sculpted surface:
  1. the enemy's own thick shapes are melted together with SMOOTH unions (soft, organic joins),
  2. an anatomy kit adds real muscle groups on the flesh: deltoids, biceps, triceps, forearm flexors, knuckles,
     quads, hamstrings, kneecaps, calves, shins, pecs, abs, obliques, serratus, lats, traps, a carved spine
     groove, a hollow belly on starved creatures, and on faces a brow ridge, carved eye sockets, cheekbones,
     nose bridge, chin and jaw angles,
  3. the surface is extracted (marching cubes), then Blender relaxes it, adds fine skin/cloth detail
     and reduces it to a game triangle budget.
Thin or pointy pieces (claws, teeth, horns tips, spikes, flaps, eyes) are not touched: they stay crisp in the game.
"""
import sys, json, math
import numpy as np
from skimage.measure import marching_cubes
import bpy, bmesh

VOX = 0.0055
TRIS_PER_M2 = 2400
MIN_TRIS, MAX_TRIS = 60, 900
# how strongly each material's shapes melt into each other (smooth-union radius, metres)
BLEND = {"skin": 0.032, "cloth": 0.012, "bone": 0.010, "dark": 0.012, "metal": 0.004, "wood": 0.006}
# muscle definition per enemy (0 = no anatomy, just the smooth melt)
MUSCLE = {"fiend": 1.45, "gargoyle": 1.4, "brute": 1.5, "satan": 1.45, "sasquatch": 1.3, "wolf": 1.25,
          "angel": 1.1, "archer": 1.2, "ghoul": .95, "husk": 1.05, "crawler": .9}
GAUNT = {"ghoul", "husk", "crawler"}
FACES = {"ghoul", "husk", "brute", "archer", "angel", "satan", "fiend", "sasquatch", "gargoyle", "crawler", "cherub"}
HUMAN_NOSE = {"ghoul", "husk", "brute", "archer", "angel", "satan", "cherub", "fiend"}

# ---------------- signed distance functions (negative inside) ----------------
def euler_xyz(rx, ry, rz):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rx @ Ry @ Rz  # three.js Euler "XYZ"

def sd_ellipsoid(p, r):
    k0 = np.linalg.norm(p / r, axis=-1)
    k1 = np.linalg.norm(p / (r * r), axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)

def sd_capped_cone(p, h, r1, r2):
    qx = np.hypot(p[..., 0], p[..., 2]); qy = p[..., 1]
    k1 = np.array([r2, h]); k2 = np.array([r2 - r1, 2 * h])
    cax = qx - np.minimum(qx, np.where(qy < 0, r1, r2)); cay = np.abs(qy) - h
    t = np.clip(((k1[0] - qx) * k2[0] + (k1[1] - qy) * k2[1]) / (k2 @ k2), 0, 1)
    cbx = qx - k1[0] + k2[0] * t; cby = qy - k1[1] + k2[1] * t
    s = np.where((cbx < 0) & (cay < 0), -1.0, 1.0)
    return s * np.sqrt(np.minimum(cax * cax + cay * cay, cbx * cbx + cby * cby))

def sd_round_box(p, b, r):
    q = np.abs(p) - b + r
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(np.max(q, axis=-1), 0) - r

def sd_capsule(p, a, b, r):
    pa = p - a; ba = b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - r

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)

def ssub(field, d, k):  # carve d out of field
    h = np.clip(0.5 - 0.5 * (field + d) / k, 0, 1)
    return field + (-d - field) * h + k * h * (1 - h)

class Shape:
    """One shape in model space (unbulked): spec-like dict, or a capsule. op = 'add' or 'cut'."""
    def __init__(self, sp, k, op="add"):
        self.sp, self.k, self.op = sp, k, op
        if sp["kind"] == "capsule":
            a, b, r = np.array(sp["a"]), np.array(sp["b"]), sp["r"]
            self.lo, self.hi = np.minimum(a, b) - r, np.maximum(a, b) + r
            return
        self.R = euler_xyz(sp.get("rx", 0), sp.get("ry", 0), sp.get("rz", 0))
        self.c = np.array([sp["x"], sp["y"], sp["z"]])
        # tight box around the rotated shape (a long thin staff must not get a huge cube of space)
        h = 0.5 * np.array([sp["sx"], sp["sy"], sp["sz"]]) + .004
        ext = np.abs(self.R) @ h
        self.lo, self.hi = self.c - ext, self.c + ext

    def dist(self, p):  # p: (..., 3) unbulked model coords
        sp = self.sp
        if sp["kind"] == "capsule":
            return sd_capsule(p, np.array(sp["a"]), np.array(sp["b"]), sp["r"])
        q = (p - self.c) @ self.R  # = R^T (p - c)
        rx, ry, rz = sp["sx"] / 2, sp["sy"] / 2, sp["sz"] / 2
        if sp["kind"] in ("sphere", "dodec"):
            return sd_ellipsoid(q, np.array([rx, ry, rz]))
        if sp["kind"] == "box":
            return sd_round_box(q, np.array([rx, ry, rz]), min(0.012, 0.45 * min(rx, ry, rz)))
        if sp["kind"] == "cyl":
            q = q.copy(); q[..., 0] *= rz / max(rx, 1e-6)
            return sd_capped_cone(q, ry, rz, rz * sp.get("topScale", 1)) - 0.003
        raise ValueError(sp["kind"])

def E(c, r, rot=(0, 0, 0)):
    return {"kind": "sphere", "x": c[0], "y": c[1], "z": c[2], "sx": 2 * r[0], "sy": 2 * r[1], "sz": 2 * r[2], "rx": rot[0], "ry": rot[1], "rz": rot[2]}

def C(a, b, r):
    return {"kind": "capsule", "a": list(a), "b": list(b), "r": r}

# ---------------- anatomy kit ----------------
# A muscle = (anchor inside the body, direction it faces, width, height, depth). It is placed by looking for the
# actual skin surface from the anchor along that direction, then sunk so only PROUD of its depth shows above the
# skin. So muscles always sit right on the body, whatever its size. Directions: angle around the vertical axis,
# 0 = front (-z), pi = back, -pi/2 = +x side.
PROUD = .38
def M(anchor, theta, w, h, d):
    return ("muscle", anchor, theta, w, h, d)

def arm_anatomy(s, seg, c, m):
    sh, u0, u1, f0, f1 = c["sh"], c["u0"], c["u1"], c["f0"], c["f1"]
    out = -s * math.pi / 2
    if seg == "segM":
        return [M((0, .22, 0), out, sh * .7, sh * .9, sh * .45 * m),                 # lateral deltoid
                M((0, .22, 0), out / 2, sh * .55, sh * .8, sh * .38 * m),             # front deltoid
                M((0, .22, 0), math.pi - out / 2, sh * .55, sh * .8, sh * .38 * m),   # rear deltoid
                M((0, .1, -.003), 0, u0 * .6, .1, u0 * .5 * m),                       # biceps
                M((0, .14, 0), math.pi, u0 * .65, .12, u0 * .5 * m)], \
               [C((s * u0, .16, 0), (s * u0 * .95, .04, -.005), u0 * .1)]           # groove between them
    marks = [M((0, -.07, -.015), out / 2, f0 * .7, .1, f0 * .5 * m),                  # extensors
             M((0, -.09, -.02), -out / 2, f0 * .62, .09, f0 * .45 * m)]               # flexors
    for i in range(4):
        x = (i / 3 - .5) * f1 * 1.8
        marks.append(E((x, -.395, -.075), (f1 * .3, f1 * .3, f1 * .3)))              # knuckles
    return marks, []

def leg_anatomy(s, seg, c, m):
    t0, t1, s0, s1 = c["t0"], c["t1"], c["s0"], c["s1"]
    out = -s * math.pi / 2
    if seg == "segM":
        return [M((0, .15, -.02), 0, t0 * .8, .14, t0 * .45 * m),                     # quads
                M((0, .13, -.01), out * .8, t0 * .55, .14, t0 * .4 * m),               # vastus lateralis
                M((0, .05, -.04), -out * .45, t1 * .5, .06, t1 * .45 * m),             # vastus medialis
                M((0, .17, 0), math.pi, t0 * .7, .14, t0 * .45 * m),                   # hamstrings
                M((0, 0, -.05), 0, t1 * .45, t1 * .5, t1 * .4)], []                    # kneecap
    return [M((0, -.08, -.02), math.pi - .45, s0 * .5, .11, s0 * .5 * m),             # calf heads
            M((0, -.08, -.02), math.pi + .45, s0 * .5, .11, s0 * .5 * m),
            M((0, -.12, -.03), out * .3, s0 * .4, .12, s0 * .3 * m),                   # shin muscle
            M((0, -.285, .03), out, s1 * .4, s1 * .45, s1 * .4),                       # ankle bones
            M((0, -.285, .03), -out, s1 * .4, s1 * .45, s1 * .4)], []

def torso_anatomy(type_, hw, m, front, back):
    """hw(y): half width of the body at height y."""
    marks, cut = [], []
    for sx in (-1, 1):
        out = -sx * math.pi / 2
        w22 = hw(.22)
        marks += [M((sx * w22 * .42, .22, 0), 0, w22 * .42, .085, .04 * m),                  # pecs
                  M((sx * hw(-.04) * .5, -.04, 0), out * .55, hw(-.04) * .32, .12, .03 * m),  # obliques
                  M((sx * hw(.15) * .4, .15, 0), math.pi - out * .45, hw(.15) * .4, .15, .035 * m),  # lats
                  M((sx * hw(.3) * .25, .31, 0), math.pi, hw(.3) * .3, .06, .03 * m)]  # traps
        for i in range(3):
            y = .19 - .05 * i
            marks.append(M((sx * hw(y) * .55, y, 0), out * .7, .03, .02, .016 * m))          # serratus
        for y in (.07, -.01, -.09):
            marks.append(M((sx * hw(y) * .17, y, 0), 0, hw(y) * .16, .034, .022 * m))        # abs
    ys = np.linspace(.34, -.2, 7)
    for a, b in zip(ys[:-1], ys[1:]):
        cut.append(C((0, a, back(a) + .004), (0, b, back(b) + .004), .016))                     # spine groove
    yf = np.linspace(.18, -.14, 5)
    for a, b in zip(yf[:-1], yf[1:]):
        cut.append(C((0, a, front(a) - .003), (0, b, front(b) - .003), .009))                   # chest / abs split
    if type_ in GAUNT:
        cut.append(E((0, -.06, front(-.06) - .02), (hw(-.06) * .55, .1, .045)))                 # starved hollow belly
    return marks, cut

def face_anatomy(type_, seg, eyes, box):
    if not eyes:
        return [], []
    (x0, y0, z0), (x1, y1, z1) = box
    ex = max(abs(e[0]) for e in eyes) or .05
    ey = sum(e[1] for e in eyes) / len(eyes)
    ez = min(e[2] for e in eyes)
    er = max(e[3] for e in eyes)
    add, cut = [], []
    if seg == "segM":
        add.append(E((0, ey + er * 1.7, ez + .012), (ex * 1.15, .02, .026)))                            # brow ridge
        for sx in (-1, 1):
            add.append(E((sx * ex * 1.25, ey - er * 2.3, ez + .022), (.032, .018, .03)))               # cheekbones
        for e in eyes:
            cut.append(E((e[0], e[1], e[2] + er * .5), (er * 1.9, er * 1.7, er * 1.6)))                  # eye sockets
        if type_ in HUMAN_NOSE:
            add.append(E((0, ey - er * .6, ez - .004), (.013, .03, .018)))                              # nose bridge
    else:
        add.append(E((0, y0 + .025, z0 + .03), (.034, .022, .024)))                                     # chin
        for sx in (-1, 1):
            add.append(E((sx * (x1 - x0) * .38, (y0 + y1) / 2, (z0 + z1) / 2 + .03), (.026, .03, .03)))   # jaw angles
    return add, cut

# ---------------- building one surface ----------------
def spec_box(specs):
    lo = np.array([1e9] * 3); hi = -lo
    for sp in specs:
        ext = 0.5 * math.sqrt(sp["sx"] ** 2 + sp["sy"] ** 2 + sp["sz"] ** 2)
        c = np.array([sp["x"], sp["y"], sp["z"]])
        lo = np.minimum(lo, c - ext); hi = np.maximum(hi, c + ext)
    return lo, hi

def evaluate(shapes, bulk):
    lo = np.min([s.lo for s in shapes if s.op == "add"], axis=0) - .03
    hi = np.max([s.hi for s in shapes if s.op == "add"], axis=0) + .03
    lo_b, hi_b = lo * [bulk, 1, bulk], hi * [bulk, 1, bulk]
    n = np.maximum(np.ceil((hi_b - lo_b) / VOX).astype(int) + 1, 4)
    axes = [lo_b[i] + np.arange(n[i]) * VOX for i in range(3)]
    field = np.full(n, 1.0, dtype=np.float32)
    for s in shapes:  # adds first, then cuts (the list is ordered that way)
        m = s.k * 2 + .01
        a = [np.searchsorted(axes[i], (s.lo[i] - m) * (bulk if i != 1 else 1)) for i in range(3)]
        b = [np.searchsorted(axes[i], (s.hi[i] + m) * (bulk if i != 1 else 1)) for i in range(3)]
        if any(b[i] <= a[i] for i in range(3)):
            continue
        g = np.stack(np.meshgrid(axes[0][a[0]:b[0]].astype(np.float32), axes[1][a[1]:b[1]].astype(np.float32), axes[2][a[2]:b[2]].astype(np.float32), indexing="ij"), -1)
        g = g / np.array([bulk, 1, bulk], dtype=np.float32)
        d = (s.dist(g) * min(bulk, 1.0)).astype(np.float32)
        sub = field[a[0]:b[0], a[1]:b[1], a[2]:b[2]]
        field[a[0]:b[0], a[1]:b[1], a[2]:b[2]] = smin(sub, d, s.k) if s.op == "add" else ssub(sub, d, s.k)
    return field, lo_b, axes

def surface_finder(field, axes, bulk):
    """front(y)/back(y): z of the body surface on the centre line (x = 0) at height y (unbulked y = bulked y)."""
    ix = int(np.argmin(np.abs(axes[0])))
    col = field[ix]  # (ny, nz)
    def find(y, sign):
        iy = int(np.clip(np.searchsorted(axes[1], y), 0, len(axes[1]) - 1))
        inside = np.where(col[iy] < 0)[0]
        if not len(inside):
            return 0.0
        k = inside[0] if sign < 0 else inside[-1]
        return axes[2][k] / bulk
    return (lambda y: find(y, -1)), (lambda y: find(y, 1))

def make_sampler(field, axes, bulk):
    lo = np.array([axes[i][0] for i in range(3)])
    n = np.array(field.shape)
    def inside(pu):  # unbulked point -> is it inside the body?
        pb = np.array([pu[0] * bulk, pu[1], pu[2] * bulk])
        idx = np.round((pb - lo) / VOX).astype(int)
        if np.any(idx < 0) or np.any(idx >= n):
            return False
        return field[tuple(idx)] < 0
    def surf(anchor, theta, maxd=.5):
        d = np.array([-math.sin(theta), 0, -math.cos(theta)])
        p = np.array(anchor, dtype=float)
        last = None
        for i in range(int(maxd / .002)):
            q = p + d * (i * .002)
            if inside(q):
                last = q
            elif last is not None:
                return last
        return last
    def half_width(y):
        p = surf((0, y, 0), -math.pi / 2)
        return abs(p[0]) if p is not None else .15
    return surf, half_width

def place(marks, surf):
    out = []
    for mk in marks:
        if not (isinstance(mk, tuple) and mk[0] == "muscle"):
            out.append(mk); continue
        _, anchor, theta, w, h, d = mk
        p = surf(anchor, theta)
        if p is None:
            continue
        dirv = np.array([-math.sin(theta), 0, -math.cos(theta)])
        c = p - dirv * d * (1 - PROUD)  # only PROUD of its depth shows above the skin
        out.append(E(tuple(c), (w, h, d), (0, theta, 0)))
    return out

def sculpt_group(g, info):
    type_, part, seg, slot, bulk, specs = g["type"], g["part"], g["seg"], g["slot"], g["bulk"], g["specs"]
    k = BLEND.get(slot, .012)
    m = MUSCLE.get(type_, 0)
    arm = info.get("arm")
    if m and arm and part in ("armL", "armR") and seg == "segM":
        # the old round shoulder ball is oversized: shrink it and let the deltoids shape the shoulder
        specs = [dict(sp, sx=sp["sx"] * .78, sy=sp["sy"] * .78, sz=sp["sz"] * .78) if sp["kind"] == "sphere" and abs(sp["y"] - .28) < .02 and abs(sp["sx"] / 2 - arm["sh"]) < .02 else sp for sp in specs]
    shapes = [Shape(sp, k) for sp in specs]
    main_slot = (info.get("arm") or info.get("leg") or {}).get("m", "skin")
    add, cut = [], []
    want = m and slot == main_slot and ((part in ("armL", "armR") and info.get("arm")) or (part in ("legL", "legR") and info.get("leg")) or part == "torso")
    face = part == "head" and slot == "skin" and type_ in FACES
    if want or face:
        field, _, axes = evaluate(shapes, bulk)
        surf, hw = make_sampler(field, axes, bulk)
    if want:
        if part in ("armL", "armR"):
            add, cut = arm_anatomy(-1 if part == "armL" else 1, seg, info["arm"], m)
        elif part in ("legL", "legR"):
            add, cut = leg_anatomy(-1 if part == "legL" else 1, seg, info["leg"], m)
        else:
            front, back = surface_finder(field, axes, bulk)
            add, cut = torso_anatomy(type_, hw, m, front, back)
        add = place(add, surf)
    if face:
        fa, fc = face_anatomy(type_, seg, g["eyes"], spec_box(specs))
        add += fa; cut += fc
    shapes += [Shape(sp, .02) for sp in add] + [Shape(sp, .014, "cut") for sp in cut]
    field, lo_b, axes = evaluate(shapes, bulk)
    if field.min() >= 0:
        return None
    pad = np.pad(field, 1, constant_values=1.0)
    v, f, _, _ = marching_cubes(pad, level=0.0, spacing=(VOX, VOX, VOX), gradient_direction="ascent")
    v = v - VOX + lo_b
    return v, f

# ---------------- Blender clean-up ----------------
DETAIL = {"skin": ("STUCCI", .02, .0014), "cloth": ("MARBLE", .03, .0018), "bone": ("STUCCI", .015, .001),
          "dark": ("STUCCI", .02, .001), "wood": ("WOOD", .04, .0012), "metal": None}

def blender_finish(v, f, slot, seed):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new("s")
    me.from_pydata([(x, -z, y) for x, y, z in v], [], [tuple(t) for t in f])  # y-up -> z-up
    o = bpy.data.objects.new("s", me)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    sm = o.modifiers.new("relax", "LAPLACIANSMOOTH")
    sm.iterations = 2; sm.lambda_factor = .4; sm.use_volume_preserve = True; sm.use_normalized = True
    det = DETAIL.get(slot, DETAIL["skin"])
    if det:
        tex = bpy.data.textures.new(f"t{seed}", det[0]); tex.noise_scale = det[1]
        d = o.modifiers.new("detail", "DISPLACE"); d.texture = tex; d.strength = det[2] * 2; d.mid_level = .5; d.texture_coords = "LOCAL"
    for mod in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    area = sum(p.area for p in o.data.polygons)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    target = max(MIN_TRIS, min(MAX_TRIS, int(area * TRIS_PER_M2)))
    if tris > target:
        dec = o.modifiers.new("dec", "DECIMATE"); dec.decimate_type = "COLLAPSE"; dec.ratio = target / tris; dec.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier="dec")
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    out_v = []
    for vert in bm.verts:
        x, y, z = vert.co
        out_v += [round(x, 5), round(z, 5), round(-y, 5)]
    out_f = [vert.index for face in bm.faces for vert in face.verts]
    bm.free()
    return {"v": out_v, "f": out_f}

def main():
    args = [a for a in sys.argv if not a.endswith(".py")]
    src, dst = args[-2], args[-1]
    only = None
    if len(args) >= 3 and not args[-1].endswith(".json"):
        src, dst, only = args[-3], args[-2], args[-1].split(",")
    data = json.load(open(src))
    out = {}
    groups = [g for g in data["groups"] if not only or g["type"] in only or (g["type"] == "knight_armor" and "knight" in only)]
    for i, g in enumerate(groups):
        res = sculpt_group(g, data["types"].get(g["type"], {}))
        if res is None:
            continue
        r = blender_finish(res[0], res[1], g["slot"], i)
        out[g["key"] + "|" + g["slot"]] = r
        print(f"[{i + 1}/{len(groups)}] {g['key']} {g['slot']}: {len(r['f']) // 3} tris", flush=True)
    json.dump(out, open(dst, "w"))

if __name__ == "__main__":
    main()
