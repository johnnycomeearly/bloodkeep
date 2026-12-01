"""Renders a quick turnaround of remodelled enemies in Blender (Cycles, CPU) to check the sculpt.
Usage: python preview.py baked.json specs_preview.json out_prefix type[,type...]"""
import sys, json, math
import bpy, bmesh
baked_p, prev_p, out_prefix, types = sys.argv[-4:]
baked, prev = json.load(open(baked_p)), json.load(open(prev_p))
COL = {"skin": (0.75, 0.52, 0.42), "cloth": (0.35, 0.3, 0.24), "bone": (0.85, 0.8, 0.68), "dark": (0.12, 0.08, 0.07),
       "metal": (0.6, 0.6, 0.65), "wood": (0.4, 0.27, 0.15), "eye": (1, 0.2, 0.1)}
mats = {}
def mat(slot):
    if slot not in mats:
        m = bpy.data.materials.new(slot); m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*COL.get(slot, (.5, .5, .5)), 1)
        b.inputs["Roughness"].default_value = 0.35 if slot == "metal" else 0.6
        if slot == "metal": b.inputs["Metallic"].default_value = 0.8
        mats[slot] = m
    return mats[slot]
def add(verts, faces, slot, off, bulk_dummy=None):
    me = bpy.data.meshes.new("m")
    me.from_pydata([(x + off[0], -(z + off[2]), y + off[1]) for x, y, z in verts], [], faces)
    for p in me.polygons: p.use_smooth = slot != "metal" or True
    o = bpy.data.objects.new("o", me); o.data.materials.append(mat(slot)); bpy.context.scene.collection.objects.link(o)
def build(t):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    meta = prev["meta"][t]
    for key, m in baked.items():
        tt, part, seg, slot = key.split("|")
        if tt != t: continue
        v = m["v"]; add([v[i:i + 3] for i in range(0, len(v), 3)], [m["f"][i:i + 3] for i in range(0, len(m["f"]), 3)], slot, meta[part])
    for c in prev["crisp"]:
        tt, part, seg = c["key"].split("|")
        if tt != t: continue
        tr = c["tris"]; vs = [tr[i:i + 3] for i in range(0, len(tr), 3)]
        add(vs, [(i, i + 1, i + 2) for i in range(0, len(vs), 3)], c["slot"], meta[part])
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.cycles.device = "CPU"
sc.render.resolution_x = 360; sc.render.resolution_y = 480; sc.render.film_transparent = False
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.05, 0.06, 1)
for t in types.split(","):
    build(t)
    for name, loc, en in (("key", (2, -3, 3), 900), ("rim", (-3, 3, 2.5), 600)):
        ld = bpy.data.lights.new(name, "AREA"); ld.energy = en; ld.size = 2
        lo = bpy.data.objects.new(name, ld); lo.location = loc; sc.collection.objects.link(lo)
        lo.rotation_euler = (math.atan2(math.hypot(loc[0], loc[1]), loc[2] - 1), 0, math.atan2(loc[1], loc[0]) + math.pi / 2)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    for i, ang in enumerate((0.35, math.pi / 2, math.pi)):
        r = 3.4; cam.location = (math.sin(ang) * -r * -1, -math.cos(ang) * r, 1.15)
        cam.rotation_euler = (math.radians(88), 0, ang)
        cam.data.lens = 50
        sc.render.filepath = f"{out_prefix}_{t}_{i}.png"; bpy.ops.render.render(write_still=True)
        print("rendered", sc.render.filepath, flush=True)
