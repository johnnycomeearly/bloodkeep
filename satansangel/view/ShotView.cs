using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Draws what enemies shoot: crossbow bolts, demon arrows, fireballs and gobs of boiling blood (with a glow and a trail), thrown crates, and the ring of green spikes from a ground slam.</summary>
public sealed partial class ShotView : Node3D
{
    sealed class Shot { public Node3D Node = null!; public Node3D? Blob; public readonly List<Vector3> Past = new(); }
    readonly Dictionary<int, Shot> shots = new(); static ArrayMesh[]? bolt, arrow;
    readonly Cards glows = new(new QuadMesh(), Assets.Make("sprite", ("tex", Assets.Tex("glow"))), 512), smears = new(new QuadMesh(), Assets.Make("sprite_dark", ("tex", Assets.Tex("glow"))), 128);
    public ShotView() { AddChild(glows.Node); AddChild(smears.Node); AddChild(spikes.Node); AddChild(tips.Node); AddChild(rings.Node); AddChild(cores.Node); AddChild(shells.Node); AddChild(flames.Node); AddChild(red.Node); AddChild(redRim.Node); }

    // a fireball: hot core, two glowing skins, seven tongues of flame streaming backwards
    readonly Cards cores = new(new SphereMesh { Radius = .1f, Height = .2f, RadialSegments = 10, Rings = 7, Material = Assets.Make("lit", ("tint", Vector3.Zero), ("glow", new Vector3(1, .97f, .75f)), ("shine", 0f)) }, null!, 64),
        shells = new(new SphereMesh { Radius = .17f, Height = .34f, RadialSegments = 12, Rings = 8 }, Assets.Make("shell_glow"), 128), flames = new(Part(Vector3.Zero, g => GeoSet.Cylinder(g, GeoSet.Xf(0, 0, -.21, -Math.PI / 2), 0, .075, .42, 6)), Assets.Make("shell_glow"), 448);
    void Fireball(Projectile p, Vector3 at, Basis turn)
    {
        double t = p.Life, seed = p.Id * 1.7, pulse = 1.4 + .25 * Math.Sin(t * 31 + seed); turn *= Assets.Rot(0, 0, t * 9);
        cores.Add(new Transform3D(turn, at), 0, 0, 0, 0); shells.Add(new Transform3D(turn, at), 1, .45f, .08f, .8f); shells.Add(new Transform3D(turn.Scaled(Vector3.One * 1.35f), at), .9f, .16f, .03f, .55f);
        for (int i = 0; i < 7; i++)
        {
            double a = i / 7.0 * Math.PI * 2, c = Math.Cos(a), s = Math.Sin(a); float k = (float)(.75 + .45 * Math.Abs(Math.Sin(t * 23 + i * 1.9 + seed)));
            flames.Add(new Transform3D(turn * Assets.Rot(s * .5, -c * .5, 0) * Basis.FromScale(new Vector3(1, 1, k)), at + turn * new Vector3((float)(c * .09), (float)(s * .09), -.04f)), 1.8f, .99f, .18f, .75f);
        }
        Glow(glows, at, pulse, 1, .42f, .1f, 1); Glow(glows, at, .6, 1.6f, 1.36f, .72f, 1);
    }

    static Cards Cone(Vector3 color) => new(Part(color, g => GeoSet.Cylinder(g, GeoSet.Xf(0, .5, 0), 0, .16, 1, 5)), null!, 320);
    readonly Cards spikes = Cone(new(.05f, .85f, .04f)), tips = Cone(new(.25f, 1, .1f)), red = new(Hoop(), Assets.Make("flat_glow"), 8), redRim = new(Ring(), Assets.Make("flat_glow"), 8), rings = new(Ring(), Assets.Make("flat_glow"), 8);
    static ArrayMesh Hoop() { var g = new GeoBuf(); GeoSet.Torus(g, GeoSet.Xf(0, 0, 0, Math.PI / 2), .95, .08, 8, 40, Math.PI * 2); return Assets.FromGeo(g, Assets.Make("flat_glow")); }
    static ArrayMesh Ring()
    {
        var v = new List<Vector3>();
        for (int i = 0; i < 40; i++) foreach (var (k, r) in new[] { (i, .84f), (i, 1f), (i + 1, 1f), (i, .84f), (i + 1, 1f), (i + 1, .84f) }) v.Add(new(MathF.Cos(k * MathF.Tau / 40) * r, 0, MathF.Sin(k * MathF.Tau / 40) * r));
        using var a = new Godot.Collections.Array(); a.Resize((int)Mesh.ArrayType.Max); a[(int)Mesh.ArrayType.Vertex] = v.ToArray();
        var m = new ArrayMesh(); Assets.Give(m, a); return m;
    }
    /// <summary>Two rings of spikes: the outer one bursts up at the front of the wave, the inner one sinks back behind it.</summary>
    void Waves(List<Shockwave> list)
    {
        spikes.Count = tips.Count = rings.Count = red.Count = redRim.Count = 0;
        foreach (var s in list)
        {
            double r = Math.Max(.25, s.Radius), fade = Math.Max(0, 1 - s.Radius / s.Max); var o = new Vector3((float)s.X, (float)s.Y, (float)s.Z); float wide = (float)(1 + r * .03);
            if (s.Crimson)
            {
                // Satan's stomp: a red hoop rolling outwards
                red.Add(new Transform3D(Basis.FromScale(new Vector3((float)r, (float)(1 + fade * .4), (float)r)), o + new Vector3(0, .16f, 0)), 1, .16f, .24f, (float)(.25 + .72 * fade));
                redRim.Add(new Transform3D(Basis.FromScale(new Vector3((float)(r * 1.06), 1, (float)(r * 1.06))), o + new Vector3(0, .08f, 0)), 1, .16f, .24f, (float)(.15 + .45 * fade)); continue;
            }
            for (int ring = 0; ring < 2; ring++) for (int i = 0; i < 40; i++)
                {
                    double a = (i + ring * .5) / 40 * Math.PI * 2, j = Math.Sin(i * 12.9898 + ring * 78.233 + s.Id) * 43758.5453, rnd = j - Math.Floor(j), lean = (rnd - .5) * .9;
                    double rr = ring == 0 ? r : Math.Max(.2, r - 1.1), h = (ring == 0 ? 1.5 : .8) * (.35 + rnd * rnd * 1.4) * (.35 + .65 * fade); if (h <= .05) continue;
                    ((i + ring) % 4 == 0 ? tips : spikes).Add(new Transform3D(Assets.Rot(Math.Sin(a) * lean, 0, -Math.Cos(a) * lean) * Basis.FromScale(new Vector3(wide, (float)h, wide)), o + new Vector3((float)(Math.Cos(a) * rr), 0, (float)(Math.Sin(a) * rr))), 0, 0, 0, 0);
                }
            if (5 * fade * fade > .1) Glow(glows, o + new Vector3(0, .5f, 0), 5 * fade * fade, .1f, .9f, .05f, 1);
            rings.Add(new Transform3D(Basis.FromScale(new Vector3((float)r, 1, (float)r)), o + new Vector3(0, .06f, 0)), .05f, .8f, .05f, (float)(.2 + .5 * fade));
        }
        spikes.Send(); tips.Send(); rings.Send(); red.Send(); redRim.Send();
    }

    static ArrayMesh Part(Vector3 color, Action<GeoBuf> make) { var g = new GeoBuf(); make(g); return Assets.FromGeo(g, Assets.Make("lit", ("tint", Vector3.Zero), ("glow", color), ("shine", 0f))); }
    /// <summary>Wooden shaft, iron head in front, three red feathers at the back.</summary>
    static ArrayMesh[] Bolt() => new[]
    {
        Part(new(.45f, .3f, .16f), g => GeoSet.Cylinder(g, GeoSet.Xf(0, 0, 0, Math.PI / 2), .014, .014, .56, 6)),
        Part(new(.62f, .64f, .7f), g => GeoSet.Cylinder(g, GeoSet.Xf(0, 0, .33, Math.PI / 2), 0, .035, .12, 4)),
        Part(new(.7f, .1f, .08f), g => { for (int i = 0; i < 3; i++) { double a = i / 3.0 * Math.PI * 2; GeoSet.Box(g, GeoSet.Xf(Math.Cos(a) * .03, Math.Sin(a) * .03, -.21, 0, 0, a + Math.PI / 2), .004, .055, .13); } }),
    };
    /// <summary>Longer and darker, with a bone point and black feathers.</summary>
    static ArrayMesh[] Arrow() => new[]
    {
        Part(new(.16f, .1f, .08f), g => GeoSet.Cylinder(g, GeoSet.Xf(0, 0, 0, Math.PI / 2), .014, .014, .56 * 1.45, 6)),
        Part(new(.85f, .8f, .68f), g => GeoSet.Cylinder(g, GeoSet.Xf(0, 0, .46, Math.PI / 2), 0, .0385, .156, 4)),
        Part(new(.06f, .05f, .06f), g => { for (int i = 0; i < 3; i++) { double a = i / 3.0 * Math.PI * 2; GeoSet.Box(g, GeoSet.Xf(Math.Cos(a) * .03, Math.Sin(a) * .03, -.33, 0, 0, a + Math.PI / 2), .004, .066, .169); } }),
    };
    static readonly SphereMesh ball = new() { RadialSegments = 10, Rings = 8 }; static ShaderMaterial? gore, wet;
    static MeshInstance3D Ball(Node3D on, Material mat, double r, double x, double y, double z)
    {
        var n = new MeshInstance3D { Mesh = ball, MaterialOverride = mat, Scale = Vector3.One * (float)(r * 2), Position = new((float)x, (float)y, (float)z), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
        on.AddChild(n); return n;
    }
    /// <summary>A wobbling blob with a wet shine, and three drops flying after it.</summary>
    static Node3D Gob(Node3D on)
    {
        gore ??= Assets.Make("lit", ("tint", Vector3.Zero), ("glow", new Vector3(.42f, .02f, .03f)), ("shine", 0f)); wet ??= Assets.Make("lit", ("tint", Vector3.Zero), ("glow", new Vector3(1, .55f, .5f)), ("shine", 0f));
        var blob = new Node3D(); on.AddChild(blob); Ball(blob, gore, .15, 0, 0, 0); Ball(blob, wet, .04, -.05, .07, .06);
        for (int i = 0; i < 3; i++) Ball(on, gore, .05 * (.6 + i * .2), (i - 1) * .1, -.06 + i % 2 * .1, -.16 - i * .05);
        return blob;
    }
    public void Remove(Projectile p) { if (shots.Remove(p.Id, out var s)) s.Node.QueueFree(); }
    public void Update(Projectiles all, double time)
    {
        var list = all.List; glows.Count = smears.Count = cores.Count = shells.Count = flames.Count = 0; Waves(all.Waves);
        foreach (var p in list)
        {
            var at = new Vector3((float)p.X, (float)p.Y, (float)p.Z); var dir = new Vector3((float)p.Vx, (float)p.Vy, (float)p.Vz).Normalized();
            bool blood = p.Kind == "gob", fire = p.Kind == "fireorb";
            if (!shots.TryGetValue(p.Id, out var s))
            {
                shots[p.Id] = s = new Shot { Node = new Node3D() }; AddChild(s.Node);
                if (p.Spike != null) s.Node.AddChild(HellView.Lying(p.Spike.R, p.Spike.Len, -p.Spike.Len * .45)); else if (p.Box) s.Node.AddChild(CrateView.Build(p.Kind == "barrel")); else if (blood) s.Blob = Gob(s.Node); else if (!fire) foreach (var m in p.Kind == "arrow" ? arrow ??= Arrow() : bolt ??= Bolt()) s.Node.AddChild(Assets.Node(m, false));
            }
            if (p.Box) { s.Node.Transform = new Transform3D(Assets.Rot(p.Life * 7, p.Life * 5, p.Life * 3), at); continue; }
            s.Node.Transform = new Transform3D(Basis.LookingAt(-dir, Math.Abs(dir.Y) > .99f ? Vector3.Right : Vector3.Up), at); // its point is at +z
            if (s.Blob != null) { float k = (float)(Math.Sin(time * 18 + p.Id * 2.3) * .12); s.Blob.Scale = new(1 + k, 1 - k, 1 + k * .5f); }
            if (fire) Fireball(p, at, s.Node.Basis); else if (blood) Glow(glows, at, .7, .7f, .04f, .05f, .55); else Glow(glows, at + dir * .3f, .3, .9f, .75f, .5f, .35);
            int len = fire ? 12 : p.Spike != null ? 8 : blood ? 7 : 6;
            s.Past.Insert(0, at); if (s.Past.Count > len + 1) s.Past.RemoveAt(len + 1);
            for (int i = 1; i < s.Past.Count; i++) { double k = 1 - (i - 1) / (double)len; if (fire) Glow(glows, s.Past[i] + new Vector3(0, (i - 1) * .01f, 0), .25 + .7 * k, 1, (float)(.75 - .6 * (1 - k)), (float)(.3 - .28 * (1 - k)), .85 * k); else if (blood) Glow(smears, s.Past[i] - new Vector3(0, (i - 1) * .015f, 0), .08 + .16 * k, .35f, .01f, .02f, .8 * k); else Glow(glows, s.Past[i], .05 + .1 * k, .8f, .72f, .6f, .3 * k); }
        }
        glows.Send(); smears.Send(); cores.Send(); shells.Send(); flames.Send();
    }
    static void Glow(Cards on, Vector3 at, double size, float r, float g, float b, double strength) => on.Add(new Transform3D(Basis.FromScale(Vector3.One * (float)size), at), r, g, b, (float)strength);
}
