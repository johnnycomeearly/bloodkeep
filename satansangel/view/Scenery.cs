using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Everything that stands still: the level, its furniture, the land outside, the sky, flames and moonbeams.</summary>
public sealed partial class Scenery : Node3D
{
    readonly World world;
    readonly Cards flames, glows; readonly ForestView forest; readonly HeavenView heaven; readonly HellView hell; readonly GatesView gates;
    public readonly List<Grate> Grates;
    /// <summary>West, north, east and south edge of everything built.</summary>
    public Vector4 Land;

    static QuadMesh Quad => new() { Size = Vector2.One };
    void Put(GeoSet g)
    {
        foreach (var ((mat, _, _), b) in g.Bufs) (LevelMesh.OfHeaven(mat) ? heaven.Realm : (Node)this).AddChild(Assets.Node(Assets.FromGeo(b, Assets.Surface(mat)), !mat.Contains("|n")));
    }

    public Scenery(World w, CastleProps props)
    {
        world = w; Grates = props.Grates;
        var mesh = new LevelMesh(w.Level); AddChild(forest = new ForestView(w.Level, mesh.Woods)); AddChild(heaven = new HeavenView(w, mesh)); AddChild(hell = new HellView(w)); AddChild(gates = new GatesView(w, mesh, heaven.Realm)); Put(mesh.Geo); Put(props.Geo);
        BuildOutside(); BuildWallBlockers(); BuildGrates(); Moonbeams();
        AddChild(new MeshInstance3D { Mesh = new BoxMesh { Size = Vector3.One * 2 }, MaterialOverride = Assets.Make("sky"), CustomAabb = new Aabb(Vector3.One * -5000, Vector3.One * 10000), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, SortingOffset = -9000 });
        foreach (var b in w.Level.BloodPits)
        {
            if (b.Lava) continue; // part of the ground
            double x = (b.X0 + b.X1) / 2, z = (b.Z0 + b.Z1) / 2, sx = b.X1 - b.X0, sz = b.Z1 - b.Z0;
            var m = b.Acid ? Assets.Make("acid", ("wave_amp", .048f), ("wave_speed", .68f)) : Assets.Make("liquid"); m.RenderPriority = -100;
            var n = Assets.Node(new PlaneMesh { Size = new((float)sx, (float)sz), SubdivideWidth = (int)(sx / .45), SubdivideDepth = (int)(sz / .45), Material = m }, false);
            n.Position = new((float)x, (float)b.Y, (float)z); AddChild(n);
        }
        int torches = w.Level.Torches.Count;
        flames = new Cards(Quad, Assets.Make("sprite", ("tex", Assets.Tex("flame"))), torches); glows = new Cards(Quad, Assets.Make("sprite", ("tex", Assets.Tex("glow"))), torches);
        AddChild(glows.Node); AddChild(flames.Node);
    }

    /// <summary>Where the solid walls stand, so whatever is hidden behind them is not drawn at all. Left out: the towers (round walls) and rooms closed in by trees or clouds.</summary>
    void BuildWallBlockers()
    {
        var l = world.Level; const double cs = Level.Cell; var at = new List<Vector3>(); var tri = new List<int>();
        foreach (var (dx, dz) in Level.Dirs) for (int row = 0; row < l.Size; row++)
            {
                int from = -1; double y0 = 0, y1 = 0;
                for (int k = 0; k <= l.Size; k++)
                {
                    int cx = dx != 0 ? row : k, cz = dx != 0 ? k : row; bool wall = k < l.Size && !l.IsSolid(cx, cz) && l.IsSolid(cx + dx, cz + dz) && l.RegionOf[l.Idx(cx, cz)] is { Level: not 3 } && l.Theme[l.Idx(cx, cz)] is not ("forest" or "cloud");
                    double lo = wall ? l.FloorY[l.Idx(cx, cz)] : 0, hi = wall ? l.WallTopAt(cx, cz) : 0;
                    if (from >= 0 && (!wall || lo != y0 || hi != y1))
                    {
                        double a = from * cs, b = k * cs, side = (row + (dx + dz > 0 ? 1 : 0)) * cs; int n = at.Count; Vector3 P(double along, double y) => dx != 0 ? new((float)side, (float)y, (float)along) : new((float)along, (float)y, (float)side);
                        at.AddRange(new[] { P(a, y0), P(b, y0), P(b, y1), P(a, y1) }); tri.AddRange(new[] { n, n + 1, n + 2, n, n + 2, n + 3 }); from = -1;
                    }
                    if (wall && from < 0) (from, y0, y1) = (k, lo, hi);
                }
            }
        var walls = new ArrayOccluder3D(); walls.SetArrays(at.ToArray(), tri.ToArray()); AddChild(new OccluderInstance3D { Occluder = walls });
    }

    void BuildOutside()
    {
        var o = new Outside(world.Level); var (west, north, east, south) = o.Land; Land = new((float)west, (float)north, (float)east, (float)south); var night = new Color("0c1424").SrgbToLinear() * .65f;
        AddChild(Assets.Node(Assets.FromGeo(o.Mountains, Assets.Make("lit", ("glow", new Vector3(night.R, night.G, night.B)), ("far_fade", 0f))), false));
        var valley = Assets.Make("lit", ("tex", Assets.Tex("floor_forest")), ("far_fade", 0f)); AddChild(Assets.Node(Assets.FromGeo(o.Valley, valley), false));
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

    /// <summary>A pale beam slanting down from every tower window, widening on the way.</summary>
    void Moonbeams()
    {
        var all = world.Level.Towers; if (all.Count == 0) return;
        const float Len = (float)Tower.R * .85f, W0 = .9f, H0 = 1.53f, K = 2.3f; Vector3 V(int far, int s, int u) => new(-far * Len, -far * Len * .55f + u * H0 * (far == 1 ? K : 1), s * W0 * (far == 1 ? K : 1));
        var v = new List<Vector3>(); foreach (var (a, b) in new[] { ((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1)) }) foreach (var (f, c) in new[] { (0, a), (0, b), (1, b), (0, a), (1, b), (1, a) }) v.Add(V(f, c.Item1, c.Item2));
        using var arr = new Godot.Collections.Array(); arr.Resize((int)Mesh.ArrayType.Max); arr[(int)Mesh.ArrayType.Vertex] = v.ToArray(); var mesh = new ArrayMesh(); Assets.Give(mesh, arr);
        var beams = new Cards(mesh, Assets.Make("flat_glow"), 64);
        foreach (var t in all) foreach (var w in t.Windows) beams.Add(new Transform3D(new Basis(Vector3.Up, (float)-w.A), new((float)(t.X + Math.Cos(w.A) * Tower.R), (float)(w.Y0 + w.Y1) / 2, (float)(t.Z + Math.Sin(w.A) * Tower.R))), .42f, .52f, .85f, .022f);
        beams.Send(); AddChild(beams.Node);
    }

    public void Update(double time, double range, double[] veil, List<Eye> eyes)
    {
        flames.Count = glows.Count = 0; int i = -1;
        foreach (var t in world.Level.Torches)
        {
            double seed = ++i * 17.31 + 1.7, off = t.Brazier || t.Lantern ? 0 : .24, x = t.X + t.Nx * off, z = t.Z + t.Nz * off, y = t.Brazier ? t.BaseY + 1.56 : t.Lantern ? t.Y - .02 : t.Y + .3;
            if (t.Glow || world.Far(x, z) >= range) continue;
            double f = Lights.Flicker(time, seed), k = t.Brazier ? 1.45 : 1, g = (t.Brazier ? 4 : 2.9) + .45 * f; var c = Lights.ColorOf(t);
            flames.Add(At(x, y + (f - .85) * .12, z, .7 * k * (.92 + .12 * Math.Sin((time * 9 + seed) * 1.7)), .95 * k * f), c.X * 1.8f, c.Y * 1.8f, c.Z * 1.8f, 1);
            glows.Add(At(x, y + .1, z, g, g), c.X, c.Y, c.Z, (float)((t.Brazier ? .5 : .42) + .18 * f));
        }
        flames.Send(); glows.Send(); forest.Update(time, world); heaven.Update(time, veil, eyes, range); hell.Update(time); gates.Update(time, range);
    }
    static Transform3D At(double x, double y, double z, double sx, double sy) => new(Basis.FromScale(new((float)sx, (float)sy, 1)), new((float)x, (float)y, (float)z));
}
