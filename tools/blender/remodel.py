"""Blender remodel of the enemy bodies (run with Blender's Python: `python remodel.py in.json out.json`).
For every body part segment and material slot it:
  1. rebuilds the exported pieces as Blender meshes,
  2. fuses them into ONE closed skin with a voxel remesh (no seams, no overlapping shells),
  3. relaxes the surface with smoothing so it reads as sculpted flesh instead of joined shapes,
  4. reduces the triangle count to a game budget (decimate), and writes the result back as plain vertex/face lists.
"""
import sys, json, math
import bpy, bmesh

VOXEL = 0.0105          # metres: small enough to keep fingers and horns, large enough to melt the seams
SMOOTH_ITER = 6
SMOOTH_FACTOR = 0.55
TRIS_PER_M2 = 9000      # triangle budget by surface area
MIN_TRIS, MAX_TRIS = 120, 2600

def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)

def piece_mesh(flat):
    verts = [(flat[i], -flat[i + 2], flat[i + 1]) for i in range(0, len(flat), 3)]  # three.js y-up -> Blender z-up
    faces = [(i, i + 1, i + 2) for i in range(0, len(verts), 3)]
    me = bpy.data.meshes.new("p")
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return me

# sculpted surface detail per material: [large lumps (size, strength), fine detail (type, size, strength)]
DETAIL = {
    "skin":  [(0.07, 0.0065), ("STUCCI", 0.02, 0.0022)],   # muscle lumps + pitted, wrinkled hide
    "cloth": [(0.05, 0.0045), ("MARBLE", 0.03, 0.0025)],   # folds and creases
    "bone":  [(0.05, 0.0025), ("STUCCI", 0.015, 0.0012)],  # knobbly, porous bone
    "dark":  [(0.06, 0.0040), ("STUCCI", 0.02, 0.0015)],
    "wood":  [(0.08, 0.0020), ("WOOD", 0.04, 0.0015)],
    "metal": [(0.10, 0.0008), None],                       # hammered, but mostly smooth
}

def add_detail(o, slot, seed):
    cfg = DETAIL.get(slot, DETAIL["skin"])
    big = bpy.data.textures.new(f"big{seed}", "CLOUDS")
    big.noise_scale = cfg[0][0]
    big.noise_depth = 2
    d = o.modifiers.new("lumps", "DISPLACE")
    d.texture = big
    d.strength = cfg[0][1] * 2
    d.mid_level = 0.5
    d.texture_coords = "LOCAL"
    if cfg[1]:
        kind, size, strength = cfg[1]
        fine = bpy.data.textures.new(f"fine{seed}", kind)
        fine.noise_scale = size
        d2 = o.modifiers.new("fine", "DISPLACE")
        d2.texture = fine
        d2.strength = strength * 2
        d2.mid_level = 0.5
        d2.texture_coords = "LOCAL"

def process(pieces, slot="skin", seed=0):
    clear()
    objs = []
    for flat in pieces:
        o = bpy.data.objects.new("p", piece_mesh(flat))
        bpy.context.scene.collection.objects.link(o)
        objs.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    r = o.modifiers.new("remesh", "REMESH")
    r.mode = "VOXEL"
    r.voxel_size = VOXEL
    r.adaptivity = 0.0
    s = o.modifiers.new("smooth", "LAPLACIANSMOOTH")
    s.iterations = SMOOTH_ITER
    s.lambda_factor = SMOOTH_FACTOR
    s.use_volume_preserve = True
    s.use_normalized = True
    bpy.ops.object.modifier_apply(modifier="remesh")
    bpy.ops.object.modifier_apply(modifier="smooth")
    add_detail(o, slot, seed)
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    me = o.data
    area = sum(p.area for p in me.polygons)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    target = max(MIN_TRIS, min(MAX_TRIS, int(area * TRIS_PER_M2)))
    if tris > target:
        d = o.modifiers.new("dec", "DECIMATE")
        d.decimate_type = "COLLAPSE"
        d.ratio = target / tris
        d.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier="dec")
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    v = []
    for vert in bm.verts:
        x, y, z = vert.co
        v += [round(x, 5), round(z, 5), round(-y, 5)]  # back to three.js y-up
    bm.verts.index_update()
    f = [vert.index for face in bm.faces for vert in face.verts]
    bm.free()
    return {"v": v, "f": f}

def main():
    src, dst = sys.argv[-2], sys.argv[-1]
    groups = json.load(open(src))
    out = {}
    for i, g in enumerate(groups):
        res = process(g["pieces"], g["slot"], i)
        out[g["key"] + "|" + g["slot"]] = res
        print(f"[{i + 1}/{len(groups)}] {g['key']} {g['slot']}: {len(g['pieces'])} pieces -> {len(res['f']) // 3} tris", flush=True)
    json.dump(out, open(dst, "w"))

main()
