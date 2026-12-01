"""Bloodkeep BLOOD textures rendered in Blender (metaball fluid splatter, seen from straight above).
    python blood.py <out_dir>
then  python3 tools/blender/pack_blood.py <out_dir>   (writes src/bloodTextures.js)

  splat0-4  floor splatter: a thick pooled centre, a crown of flung streaks with beads at their tips (biased to
            one side, like a real impact), satellite droplets and fine mist dots
  wall0-2   wall splatter: the same, plus drips running down (bottom of the image = down) that end in fat beads
  pool      a big irregular pool for bodies to bleed into
  drop      one flying droplet (glossy, lit from above, with a wet highlight): flying blood drops are drawn
            with it, stretched into a streak along their flight
  clot      a lumpy dark clot with wet glints, for the heavier flying gore
Shading comes from the fluid's thickness (surface slope): thick = deep dark red, thin edges = brighter red,
with a darker dried rim right at the edge. Alpha = coverage.
"""
import sys, os, math, random
import bpy

RES = 256

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 12
    sc.render.resolution_x = sc.render.resolution_y = RES
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 1.7
    cam.location = (0, 0, 5)
    sc.collection.objects.link(cam); sc.camera = cam
    return sc

def blood_material():
    m = bpy.data.materials.new("blood"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 18
    shade = nt.nodes.new("ShaderNodeMapRange")  # noise only varies brightness a little (no colour shift)
    shade.inputs["To Min"].default_value = .82; shade.inputs["To Max"].default_value = 1.15
    mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs["Factor"].default_value = 1.0
    nt.links.new(geo.outputs["Normal"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    # normal z: 1 = flat top of thick blood, lower = sloped thin edge
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0; cr.elements[0].color = (0.07, 0.0, 0.0, 1)      # dried rim
    cr.elements[1].position = 1.0; cr.elements[1].color = (0.085, 0.0, 0.0, 1)       # thick pooled centre
    e = cr.elements.new(0.3); e.color = (0.26, 0.003, 0.002, 1)                     # thin bright edge
    e = cr.elements.new(0.7); e.color = (0.14, 0.001, 0.001, 1)
    nt.links.new(noise.outputs["Fac"], shade.inputs["Value"])
    nt.links.new(ramp.outputs["Color"], mul.inputs[6])
    nt.links.new(shade.outputs["Result"], mul.inputs[7])
    nt.links.new(mul.outputs[2], em.inputs["Color"])
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(em.outputs[0], out.inputs[0])
    return m

def metaball():
    mb = bpy.data.metaballs.new("mb")
    mb.resolution = 0.012; mb.render_resolution = 0.006; mb.threshold = 0.6
    o = bpy.data.objects.new("mb", mb)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(blood_material())
    return mb

def ball(mb, x, y, r, flat=0.25, stretch=1.0, ang=0.0):
    el = mb.elements.new(type="ELLIPSOID")
    el.co = (x, y, 0); el.radius = r
    el.size_x, el.size_y, el.size_z = stretch, 1.0, flat
    el.rotation = (math.cos(ang / 2), 0, 0, math.sin(ang / 2))
    return el

def splatter(mb, rnd, scale=1.0, streaks=10, droplets=34, bias=None):
    bias = rnd.uniform(0, math.tau) if bias is None else bias
    for _ in range(rnd.randint(3, 6)):  # pooled centre
        a = rnd.uniform(0, math.tau); d = rnd.uniform(0, .12) * scale
        ball(mb, math.cos(a) * d, math.sin(a) * d, rnd.uniform(.2, .3) * scale, .22, rnd.uniform(.9, 1.3), rnd.uniform(0, math.pi))
    for _ in range(streaks):  # flung streaks, mostly toward the impact direction, with beads at the tips
        a = bias + rnd.gauss(0, .9); L = rnd.uniform(.25, .62) * scale
        n = 6
        for k in range(n):
            t = (k + 1) / n
            ball(mb, math.cos(a) * L * t * .9 + .05, math.sin(a) * L * t * .9, (.055 - .03 * t) * scale, .2, 2.2, a)
        ball(mb, math.cos(a) * L, math.sin(a) * L, rnd.uniform(.035, .06) * scale, .3)
    for _ in range(droplets):  # satellite droplets + mist
        a = bias + rnd.gauss(0, 1.3); d = rnd.uniform(.35, .9) * scale
        x, y = math.cos(a) * d, math.sin(a) * d
        if abs(x) < .9 and abs(y) < .9:
            ball(mb, x, y, rnd.uniform(.012, .045) * scale, .35, rnd.uniform(1, 1.8), a)

def drips(mb, rnd, n=5):
    for _ in range(n):
        x = rnd.uniform(-.35, .35); y0 = rnd.uniform(-.15, .1); L = rnd.uniform(.25, .7)
        w = rnd.uniform(.022, .034)
        for k in range(26):
            t = k / 25
            ball(mb, x + .01 * math.sin(t * 6), y0 - L * t, w * 1.25 * (1 - .2 * t), .25, 1.0, math.pi / 2)
        ball(mb, x, y0 - L - .02, w * 1.6, .35)  # bead at the bottom

def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

def lit_drop(path, lumpy, seed):
    sc = reset()
    sc.render.resolution_x = sc.render.resolution_y = 64
    sc.camera.data.ortho_scale = 2.2
    sc.cycles.samples = 32
    mb = metaball(); rnd = random.Random(seed)
    m = bpy.data.materials.new("wet"); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (.2, .004, .003, 1) if not lumpy else (.09, .002, .002, 1)
    b.inputs["Roughness"].default_value = .12 if not lumpy else .28
    b.inputs["Coat Weight"].default_value = .6
    mb_obj = bpy.data.objects["mb"]; mb_obj.data.materials.clear(); mb_obj.data.materials.append(m)
    if lumpy:
        for _ in range(7):
            ball(mb, rnd.uniform(-.35, .35), rnd.uniform(-.35, .35), rnd.uniform(.3, .45), rnd.uniform(.6, 1))
    else:
        ball(mb, 0, 0, .8, .9)
    for name, loc, en in (("key", (-2, 3, 5), 900), ("fill", (3, -2, 1), 120)):
        ld = bpy.data.lights.new(name, "POINT"); ld.energy = en; ld.shadow_soft_size = .4
        lo = bpy.data.objects.new(name, ld); lo.location = loc; sc.collection.objects.link(lo)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.02, .02, .02, 1)
    render(path)

def main():
    out = sys.argv[-1]; os.makedirs(out, exist_ok=True)
    for i in range(5):
        reset(); mb = metaball(); rnd = random.Random(100 + i)
        splatter(mb, rnd, scale=rnd.uniform(.9, 1.05), streaks=rnd.randint(7, 13), droplets=rnd.randint(26, 44))
        render(os.path.join(out, f"splat{i}.png"))
    for i in range(3):
        reset(); mb = metaball(); rnd = random.Random(200 + i)
        splatter(mb, rnd, scale=.8, streaks=rnd.randint(6, 10), droplets=rnd.randint(18, 30), bias=rnd.uniform(0, math.tau))
        drips(mb, rnd, rnd.randint(3, 6))
        render(os.path.join(out, f"wall{i}.png"))
    reset(); mb = metaball(); rnd = random.Random(300)
    for _ in range(10):
        a = rnd.uniform(0, math.tau); d = rnd.uniform(0, .4)
        ball(mb, math.cos(a) * d, math.sin(a) * d, rnd.uniform(.3, .42), .2, rnd.uniform(.9, 1.4), rnd.uniform(0, math.pi))
    for _ in range(14):
        a = rnd.uniform(0, math.tau); d = rnd.uniform(.5, .66)
        ball(mb, math.cos(a) * d, math.sin(a) * d, rnd.uniform(.05, .1), .22)
    render(os.path.join(out, "pool.png"))
    lit_drop(os.path.join(out, "drop.png"), False, 1)
    lit_drop(os.path.join(out, "clot.png"), True, 2)

if __name__ == "__main__":
    main()
