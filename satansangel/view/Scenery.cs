using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Everything that stands still: the castle or forest, its furniture, the land outside, the sky, flames and moonbeams.</summary>
public sealed partial class Scenery : Node3D
{
    readonly World world;
    readonly Cards flames, glows; readonly ForestView? forest;
    public readonly List<Grate> Grates;

    static QuadMesh Quad => new() { Size = Vector2.One };
    void Put(GeoSet g)
    {
        foreach (var ((mat, _, _), b) in g.Bufs) AddChild(Assets.Node(Assets.FromGeo(b, Assets.Surface(mat)), !mat.Contains("|n")));
    }

    public Scenery(World w, CastleProps props)
    {
        world = w; Grates = props.Grates;
        var mesh = new LevelMesh(w.Level); Put(mesh.Geo); Put(props.Geo); if (mesh.Woods != null) AddChild(forest = new ForestView(w.Level, mesh.Woods));
        BuildOutside(); BuildGrates();
        AddChild(new MeshInstance3D { Mesh = new BoxMesh { Size = Vector3.One * 2 }, MaterialOverride = Assets.Make("sky"), CustomAabb = new Aabb(Vector3.One * -5000, Vector3.One * 10000), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, SortingOffset = -9000 });
        foreach (var b in w.Level.BloodPits)
        {
            double x = (b.X0 + b.X1) / 2, z = (b.Z0 + b.Z1) / 2, sx = b.X1 - b.X0, sz = b.Z1 - b.Z0;
            var m = b.Acid ? Assets.Make("acid", ("wave_amp", .048f), ("wave_speed", .68f)) : Assets.Make("liquid"); m.RenderPriority = -100;
            var n = Assets.Node(new PlaneMesh { Size = new((float)sx, (float)sz), SubdivideWidth = (int)(sx / .45), SubdivideDepth = (int)(sz / .45), Material = m }, false);
            n.Position = new((float)x, (float)b.Y, (float)z); AddChild(n);
        }
        int torches = w.Level.Torches.Count;
        flames = new Cards(Quad, Assets.Make("sprite", ("tex", Assets.Tex("flame"))), torches); glows = new Cards(Quad, Assets.Make("sprite", ("tex", Assets.Tex("glow"))), torches + 1);
        AddChild(glows.Node); AddChild(flames.Node);
    }

    void BuildOutside()
    {
        var o = new Outside(world.Level);
        var valley = Assets.Make("lit", ("tex", Assets.Tex("floor_forest")), ("far_fade", 0f)); AddChild(Assets.Node(Assets.FromGeo(o.Valley, valley), false));
        var night = new Color("0c1424").SrgbToLinear() * .65f;
        AddChild(Assets.Node(Assets.FromGeo(o.Mountains, Assets.Make("lit", ("glow", new Vector3(night.R, night.G, night.B)), ("far_fade", 0f))), false));
        AddChild(Assets.Node(Assets.FromGeo(o.Towers, Assets.Surface("#383d48")), false)); AddChild(Assets.Node(Assets.FromGeo(o.Spires, Assets.Surface("#1b2130")), false));
        // tree colours are very dark: stored 50 times brighter and dimmed again by the material, so no shade is lost
        for (int i = 0; i < o.Tree.Col.Count; i++) o.Tree.Col[i] *= 50;
        var mm = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseColors = true, Mesh = Assets.FromGeo(o.Tree, Assets.Make("lit_many", ("tint", Vector3.One * .02f))), InstanceCount = o.Trees.Count };
        for (int i = 0; i < o.Trees.Count; i++)
        {
            var t = o.Trees[i];
            mm.SetInstanceTransform(i, new Transform3D(new Basis(Vector3.Up, t.Rot) * Basis.FromScale(new(t.R, t.H, t.R)), new(t.At.X, t.At.Y, t.At.Z))); mm.SetInstanceColor(i, new Color(t.Tint, t.Tint, t.Tint));
        }
        AddChild(new MultiMeshInstance3D { Multimesh = mm, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
    }

    void BuildGrates()
    {
        var sky = new GeoSet(); var beam = Assets.Make("shaft"); var motes = new Cards(Quad, Assets.Make("mote"), Math.Max(1, Grates.Count * 34)); var rnd = new Random(1);
        foreach (var g in Grates)
        {
            var b = new GeoBuf(); GeoSet.Cylinder(b, GeoSet.Xf(0, -g.Len / 2, 0), .95, g.RBot, g.Len, 16, true);
            var n = Assets.Node(Assets.FromGeo(b, beam), false);
            n.Transform = new Transform3D(Assets.Rot(-Math.Atan2(g.Tz, 6), 0, Math.Atan2(g.Tx, 6)), new((float)g.X, (float)g.Y + .03f, (float)g.Z)); AddChild(n);
            for (int i = 0; i < 34; i++)
            {
                double f = rnd.NextDouble(), r = (.95 + (g.RBot - .95) * f) * Math.Sqrt(rnd.NextDouble()) * .85, a = rnd.NextDouble() * Math.PI * 2;
                motes.Add(new Transform3D(Basis.Identity, n.Transform * new Vector3((float)(Math.Cos(a) * r), (float)(-f * g.Len), (float)(Math.Sin(a) * r))), (float)rnd.NextDouble() * 100, (float)(g.Len * f), (float)g.Len, 0);
            }
            var p = new PlaneMesh { Size = Vector2.One * 1.5f, FlipFaces = true, Material = Assets.Make("lit", ("tint", Vector3.Zero), ("glow", Lights.Cool * 1.7f), ("pull", .045f)) };
            var s = Assets.Node(p, false); s.Position = new((float)g.X, (float)g.Y + .055f, (float)g.Z); AddChild(s);
        }
        motes.Send(); AddChild(motes.Node);
    }

    public void Update(double time, double range)
    {
        var p = world.Player; flames.Count = glows.Count = 0; int i = -1;
        foreach (var t in world.Level.Torches)
        {
            double seed = ++i * 17.31 + 1.7, off = t.Brazier || t.Lantern ? 0 : .24, x = t.X + t.Nx * off, z = t.Z + t.Nz * off, y = t.Brazier ? t.BaseY + 1.56 : t.Lantern ? t.Y - .02 : t.Y + .3;
            if (t.Glow || M.Hypot(x - p.X, z - p.Z) >= range) continue;
            double f = Lights.Flicker(time, seed), k = t.Brazier ? 1.45 : 1, g = (t.Brazier ? 4 : 2.9) + .45 * f; var c = Lights.ColorOf(t);
            flames.Add(At(x, y + (f - .85) * .12, z, .7 * k * (.92 + .12 * Math.Sin((time * 9 + seed) * 1.7)), .95 * k * f), c.X * 1.8f, c.Y * 1.8f, c.Z * 1.8f, 1);
            glows.Add(At(x, y + .1, z, g, g), c.X, c.Y, c.Z, (float)((t.Brazier ? .5 : .42) + .18 * f));
        }
        var e = world.Level.Exit; // the red lamp over the locked door
        glows.Add(At(e.X, e.Y + 4.4, e.Z + .55, 2, 2), 1, .1f, .05f, (float)(.45 + .25 * Math.Sin(time * 2)));
        flames.Send(); glows.Send(); forest?.Update(time, p.X, p.Z);
    }
    static Transform3D At(double x, double y, double z, double sx, double sy) => new(Basis.FromScale(new((float)sx, (float)sy, 1)), new((float)x, (float)y, (float)z));
}
