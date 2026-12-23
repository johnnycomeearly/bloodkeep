using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Torn flesh, stumps and bones, plus the pieces that fly off.</summary>
public static class Gore
{
    static readonly Dictionary<(int, float, float, float), ArrayMesh> bits = new();
    public static MeshInstance3D Model(string name) => Assets.Node(Assets.ModelMesh("gore|" + name, Assets.GoreMat));
    static MeshInstance3D Bit(int kind, double a, double b, double c, string mat, Action<GeoBuf> make)
    {
        var key = (kind + mat[0] * 8, (float)a, (float)b, (float)c);
        if (!bits.TryGetValue(key, out var m)) { var g = new GeoBuf(); make(g); bits[key] = m = Assets.FromGeo(g, Assets.GoreMat(mat)); }
        return Assets.Node(m);
    }
    public static MeshInstance3D Rod(double top, double bot, double len, int sides, string mat) => Bit(0, top, bot, len, mat, g => GeoSet.Cylinder(g, System.Numerics.Matrix4x4.Identity, top, bot, len, sides));
    /// <summary>The whole torn-off arm, leg or head.</summary>
    public static void Limb(Node3D into, string type, Part part, float dmg, float seed, bool armor = false)
    {
        foreach (string seg in new[] { "main", "lower" })
        {
            var m = Assets.Node(Assets.BodyMesh(type, part, seg, armor)); if (m.Mesh.GetSurfaceCount() == 0) { m.Free(); continue; }
            m.SetInstanceShaderParameter("dmg", dmg); m.SetInstanceShaderParameter("seed", seed); into.AddChild(m);
        }
    }
    public static MeshInstance3D Cap(V3 half, bool flip, V3 joint, V3 mid)
    {
        double w = half.X * 2.1, d = half.Z * 2.1; var cap = Model("stump");
        cap.Transform = new Transform3D((flip ? Assets.Rot(Math.PI, 0, 0) : Basis.Identity) * Basis.FromScale(new((float)(w * .95), (float)(Math.Min(w, d) * .5), (float)(d * .95))), new((float)(joint.X - mid.X), (float)(joint.Y - mid.Y), (float)(joint.Z - mid.Z)));
        return cap;
    }
    /// <summary>A limb or head held on the spear: centred, arms and legs lying along it. fit = longest side in metres (0 = use scale).</summary>
    public static Node3D Held(Carried c, double scale, double fit = 0)
    {
        var def = EnemyDef.All[c.Type]; var d = EnemyView.Draw(def, c.Part); var inner = new Node3D(); var outer = new Node3D(); outer.AddChild(inner);
        Limb(inner, c.Type, c.Part, (float)c.Dmg, (float)c.Seed); inner.AddChild(Cap(d.Rh, d.J.Y < d.Rc.Y, d.J, d.Rc));
        if (c.Part != Part.Head) inner.Rotation = new(MathF.PI / 2, 0, 0);
        Aabb box = default; bool any = false;
        foreach (var n in inner.GetChildren()) if (n is MeshInstance3D m) { var b = inner.Transform * m.Transform * m.GetAabb(); box = any ? box.Merge(b) : b; any = true; }
        inner.Position = -box.GetCenter(); outer.Scale = Vector3.One * (float)(fit > 0 ? fit / Math.Max(.01, box.GetLongestAxisSize()) : scale);
        return outer;
    }
    public static MeshInstance3D Lump(string mat) => Bit(1, 0, 0, 0, mat, g => GeoSet.Ball(g, System.Numerics.Matrix4x4.Identity, .55, 5, 4));
}

public sealed partial class GibView : Node3D
{
    readonly Dictionary<int, Node3D> nodes = new();
    public void Add(Gib b)
    {
        var g = new Node3D();
        if (b.Armor && b.Part == null)
        {
            // a bent splinter of plate
            shard ??= Shard(); var m = Assets.Node(shard); m.SetInstanceShaderParameter("dmg", .25f); m.SetInstanceShaderParameter("seed", b.Id * .37f);
            m.Scale = new Vector3(1.35f, .28f, .95f) * (float)(b.Radius * 2.2); g.AddChild(m);
        }
        else if (b.Armor) { Gore.Limb(g, b.Type, b.Part!.Value, .22f, b.Id * .31f, true); g.Scale = Vector3.One * (float)EnemyDef.All[b.Type].Scale; }
        else if (b.Part is not Part part) { var c = Gore.Model("chunk" + b.Id % 4); c.Scale = Vector3.One * (float)(b.Radius * 2.15 * 1.1); g.AddChild(c); }
        else
        {
            var def = EnemyDef.All[b.Type]; var box = Skeleton.Get(def, part); Gore.Limb(g, b.Type, part, .55f, b.Id * .31f);
            var d = EnemyView.Draw(def, part); g.AddChild(Gore.Cap(d.Rh, box.J.Y < box.C.Y, box.J, box.C));
            g.Scale = Vector3.One * (float)def.Scale;
        }
        AddChild(g); nodes[b.Id] = g; Place(g, b);
    }
    static ArrayMesh? shard;
    static ArrayMesh Shard() { var g = new GeoBuf(); GeoSet.Ball(g, System.Numerics.Matrix4x4.Identity, .5, 5, 4); return Assets.FromGeo(g, Assets.BodyMat("knight", "metal")); }
    public void Remove(Gib b) { if (nodes.Remove(b.Id, out var n)) n.QueueFree(); }
    static void Place(Node3D n, Gib b) { var s = n.Scale; n.Transform = new Transform3D(Assets.Rot(b.Rx, b.Ry, b.Rz) * Basis.FromScale(s), new((float)b.X, (float)b.Y, (float)b.Z)); }
    public void Update(List<Gib> bodies) { foreach (var b in bodies) if (nodes.TryGetValue(b.Id, out var n)) Place(n, b); }
}
