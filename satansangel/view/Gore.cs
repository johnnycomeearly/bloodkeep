using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Torn flesh, stumps and bones, plus the pieces that fly off.</summary>
public static class Gore
{
    static readonly Dictionary<(int, float, float, float), ArrayMesh> bits = new();
    public static MeshInstance3D Model(string name) => Assets.Node(Assets.ModelMesh("gore|" + name, Assets.GoreMat));
    /// <summary>Which torn end fits: an arm, a thigh with its thick bone, or a neck with spine and windpipe.</summary>
    public static string Stump(Part p) => p switch { Part.Head => "stump_neck", Part.LegL or Part.LegR => "stump_leg", _ => "stump" };
    /// <summary>How thick a torn arm, thigh or neck of this enemy is.</summary>
    public static float Wide(EnemyDef d, Part p) => (float)d.Bulk * p switch { Part.Head => .165f, Part.LegL or Part.LegR => .215f, _ => .155f };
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
    public static MeshInstance3D Cap(V3 half, bool flip, V3 joint, V3 mid, Part part = Part.ArmL, string? type = null)
    {
        double w = half.X * 2.1, d = half.Z * 2.1; if (type != null) w = d = Wide(EnemyDef.All[type], part); var cap = Model(Stump(part));
        cap.Transform = new Transform3D((flip ? Assets.Rot(Math.PI, 0, 0) : Basis.Identity) * Basis.FromScale(new((float)(w * .95), (float)(Math.Min(w, d) * .7), (float)(d * .95))), new((float)(joint.X - mid.X), (float)(joint.Y - mid.Y), (float)(joint.Z - mid.Z)));
        return cap;
    }
    /// <summary>A limb or head held on the spear: centred, arms and legs lying along it. fit = longest side in metres (0 = use scale).</summary>
    public static Node3D Held(Carried c, double scale, double fit = 0)
    {
        if (c.Spike is { } spike)
        {
            // a broken-off rock spike lies along the harpoon, point first
            var o = new Node3D(); o.AddChild(HellView.Lying(spike.R, spike.Len, 0)); o.Scale = Vector3.One * (float)(fit > 0 ? Math.Min(1, fit * 1.6 / spike.Len) : 1); return o;
        }
        var inner = new Node3D(); var outer = new Node3D(); outer.AddChild(inner);
        if (c.Type == "player") OwnLimb(inner, c.Part); else { var d = EnemyView.Draw(EnemyDef.All[c.Type], c.Part); Limb(inner, c.Type, c.Part, (float)c.Dmg, (float)c.Seed); inner.AddChild(Cap(d.Rh, d.J.Y < d.Rc.Y, d.J, d.Rc, c.Part, c.Type)); }
        if (c.Part != Part.Head) inner.Rotation = new(MathF.PI / 2, 0, 0);
        float longest = Centre(inner); outer.Scale = Vector3.One * (float)(fit > 0 ? fit / Math.Max(.01, longest) : scale);
        return outer;
    }
    public static double Size(string type) => type == "player" ? 1.18 : EnemyDef.All[type].Scale;
    /// <summary>A player's own arm or leg: the same sleeve, hand and boot as on the body, torn at the top.</summary>
    static void OwnLimb(Node3D into, Part part)
    {
        void Add(string name, Transform3D at) { var m = Assets.Node(Assets.ModelMesh("body|" + name, Assets.CloakMat)); m.Transform = at; into.AddChild(m); }
        Add(part.ToString()[..1].ToLowerInvariant() + part.ToString()[1..], Transform3D.Identity); if (part == Part.ArmL) Add("handL", PlayerView.HandL(.45, -.15, 1.45));
        into.AddChild(Cap(new V3(.085, 0, .085), false, default, default));
    }
    /// <summary>Moves the pieces so that the middle is at zero; gives the longest side.</summary>
    static float Centre(Node3D inner)
    {
        Aabb box = default; bool any = false;
        foreach (var n in inner.GetChildren()) if (n is MeshInstance3D m) { var b = inner.Transform * m.Transform * m.GetAabb(); box = any ? box.Merge(b) : b; any = true; }
        inner.Position = -box.GetCenter(); return box.GetLongestAxisSize();
    }
    public static Node3D OwnLimb(Part part) { var g = new Node3D(); var inner = new Node3D(); g.AddChild(inner); OwnLimb(inner, part); Centre(inner); return g; }
    public static MeshInstance3D Lump(string mat) => Bit(1, 0, 0, 0, mat, g => GeoSet.Ball(g, System.Numerics.Matrix4x4.Identity, .55, 5, 4));
}

public sealed partial class GibView : Node3D
{
    readonly Dictionary<int, Node3D> nodes = new();
    public void Add(Gib b)
    {
        var g = new Node3D();
        if (b.Bone != null) { var n = Assets.Node(Bones(b.Bone)); n.Scale = Vector3.One * (float)b.Size; g.AddChild(n); }
        else if (b.Armor && b.Part == null)
        {
            // a bent splinter of plate
            shard ??= Shard(); var m = Assets.Node(shard); m.SetInstanceShaderParameter("dmg", .25f); m.SetInstanceShaderParameter("seed", b.Id * .37f);
            m.Scale = new Vector3(1.35f, .28f, .95f) * (float)(b.Radius * 2.2); g.AddChild(m);
        }
        else if (b.Armor) { Gore.Limb(g, b.Type, b.Part!.Value, .22f, b.Id * .31f, true); g.Scale = Vector3.One * (float)EnemyDef.All[b.Type].Scale; }
        else if (b.Type == "player") { g.AddChild(Gore.OwnLimb(b.Part!.Value)); g.Scale = Vector3.One * (float)Gore.Size(b.Type); }
        else if (b.Part is not Part part) { var c = Gore.Model("chunk" + b.Id % 6); c.Scale = Vector3.One * (float)(b.Radius * 2.15 * 1.1); g.AddChild(c); }
        else
        {
            var def = EnemyDef.All[b.Type]; var box = Skeleton.Get(def, part); Gore.Limb(g, b.Type, part, .55f, b.Id * .31f);
            var d = EnemyView.Draw(def, part); g.AddChild(Gore.Cap(d.Rh, box.J.Y < box.C.Y, box.J, box.C, part, b.Type));
            g.Scale = Vector3.One * (float)def.Scale;
        }
        AddChild(g); nodes[b.Id] = g; Place(g, b);
    }
    static readonly Dictionary<string, ArrayMesh> bones = new();
    /// <summary>What the acid leaves: a skull, a ribcage or a limb bone.</summary>
    static ArrayMesh Bones(string kind)
    {
        if (bones.TryGetValue(kind, out var done)) return done;
        var pale = new GeoBuf(); var dark = new GeoBuf(); const float pi = MathF.PI;
        static System.Numerics.Matrix4x4 At(double x, double y, double z) => System.Numerics.Matrix4x4.CreateTranslation((float)x, (float)y, (float)z);
        if (kind == "skull")
        {
            GeoSet.Ball(pale, System.Numerics.Matrix4x4.CreateScale(.92f, 1.02f, 1.1f) * At(0, .05, 0), .13, 9, 7); GeoSet.Box(pale, At(0, -.03, .06), .13, .08, .12);
            foreach (int s in new[] { -1, 1 }) GeoSet.Ball(dark, At(s * .048, .055, .105), .032, 6, 5);
            GeoSet.Cylinder(dark, At(0, .015, .125), 0, .018, .035, 4);
        }
        else if (kind == "ribcage")
        {
            GeoSet.Cylinder(pale, System.Numerics.Matrix4x4.CreateRotationX(pi / 2) * At(0, -.02, 0), .034, .038, .44, 6); GeoSet.Box(pale, At(0, .14, -.01), .06, .024, .26);
            for (int i = 0; i < 4; i++) GeoSet.Torus(pale, System.Numerics.Matrix4x4.CreateRotationZ(-pi * .125f) * At(0, .02, -.15 + i * .1), .17 - Math.Abs(i - 1.5) * .018, .018, 5, 10, Math.PI * 1.25);
        }
        else
        {
            GeoSet.Cylinder(pale, System.Numerics.Matrix4x4.CreateRotationZ(pi / 2), .026, .03, .42, 6);
            foreach (double x in new[] { -.21, .21 }) foreach (double z in new[] { -.024, .024 }) GeoSet.Ball(pale, At(x, 0, z), .038, 6, 5);
        }
        var m = Assets.FromGeo(pale, Assets.GoreMat("acid_bone")); if (dark.Pos.Count > 0) Assets.Append(m, dark, Assets.GoreMat("hollow"));
        return bones[kind] = m;
    }
    static ArrayMesh? shard;
    static ArrayMesh Shard() { var g = new GeoBuf(); GeoSet.Ball(g, System.Numerics.Matrix4x4.Identity, .5, 5, 4); return Assets.FromGeo(g, Assets.BodyMat("knight", "metal")); }
    public void Remove(Gib b) { if (nodes.Remove(b.Id, out var n)) n.QueueFree(); }
    // a piece in the acid shrinks away
    void Place(Node3D n, Gib b) { var s = double.IsNaN(b.AcidT) ? n.Scale : Vector3.One * (float)((b.Part is null ? 1 : Gore.Size(b.Type)) * Math.Max(.35, 1 - Math.Min(1, b.AcidT / .75) * .65)); n.Transform = new Transform3D(Assets.Rot(b.Rx, b.Ry, b.Rz) * Basis.FromScale(s), new((float)b.X, (float)b.Y, (float)b.Z)); }
    public void Update(List<Gib> bodies) { foreach (var b in bodies) if (nodes.TryGetValue(b.Id, out var n)) Place(n, b); }
}
