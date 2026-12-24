using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>The flying harpoon with its rope, and any limb or head it carries back.</summary>
public sealed partial class HarpoonView : Node3D
{
    readonly Node3D spear = new(), held = new() { Position = new(0, 0, .02f) }; readonly MeshInstance3D[] rope = new MeshInstance3D[Harpoon.RopeN - 1]; Carried? shown;
    public HarpoonView()
    {
        AddChild(spear); spear.AddChild(held);
        MeshInstance3D Bit(string col, Action<GeoBuf> make) { var b = new GeoBuf(); make(b); var n = Assets.Node(Assets.FromGeo(b, Assets.Surface(col))); spear.AddChild(n); return n; }
        const string steel = "#9a948c"; double q = Math.PI / 2;
        Bit(steel, b =>
        {
            GeoSet.Cylinder(b, GeoSet.Xf(0, 0, -.28, q), .014, .014, .72, 6); GeoSet.Cylinder(b, GeoSet.Xf(0, 0, .14, q), 0, .042, .22, 4);
            GeoSet.Box(b, GeoSet.Xf(-.036, 0, 0, 0, .48), .08, .015, .13); GeoSet.Box(b, GeoSet.Xf(.036, 0, 0, 0, -.48), .08, .015, .13);
        });
        Bit("#8a4a26", b => GeoSet.Box(b, GeoSet.Xf(0, 0, -.06), .04, .04, .05));
        var g = new GeoBuf(); GeoSet.Cylinder(g, System.Numerics.Matrix4x4.Identity, .011, .011, 1, 5); var link = Assets.FromGeo(g, Assets.Surface("#5c4630"));
        for (int i = 0; i < rope.Length; i++) AddChild(rope[i] = Assets.Node(link));
        Visible = false;
    }
    static Vector3 V(V3 a) => new((float)a.X, (float)a.Y, (float)a.Z);
    public void Update(Harpoon h)
    {
        Visible = h.Phase is not (Harpoon.Phases.Idle or Harpoon.Phases.Aiming); if (!Visible) return;
        var c = h.Carry ?? h.Thrown;
        if (c != shown) { shown = c; foreach (var n in held.GetChildren()) n.QueueFree(); if (c != null) held.AddChild(Gore.Held(c, c.Spike != null ? 1 : Gore.Size(c.Type) * 1.5)); }
        var z = V(new V3(h.Dx, h.Dy, h.Dz)).Normalized(); var x = (Math.Abs(z.Y) > .999f ? Vector3.Right : Vector3.Up).Cross(z).Normalized();
        spear.Transform = new Transform3D(new Basis(x, z.Cross(x), z), new((float)h.X, (float)h.Y, (float)h.Z));
        for (int i = 0; i < rope.Length; i++)
        {
            Vector3 a = V(h.Pts[i]), d = V(h.Pts[i + 1]) - a; float l = d.Length(); rope[i].Visible = h.RopeOn && l > 1e-4f; if (!rope[i].Visible) continue;
            d /= l; var turn = d.Y < -.9999f ? new Quaternion(Vector3.Right, MathF.PI) : new Quaternion(Vector3.Up, d);
            rope[i].Transform = new Transform3D(new Basis(turn) * Basis.FromScale(new(1, l * 1.04f, 1)), a + d * l * .5f);
        }
    }
}

/// <summary>Crates and barrels, and the pieces they break into.</summary>
public sealed partial class CrateView : Node3D
{
    sealed class Shard { public MeshInstance3D N = null!; public Vector3 V, Spin, Rot; public double T, Life; public float S; }
    readonly Dictionary<Crate, Node3D> nodes = new(); readonly List<Shard> shards = new(); readonly World w;
    const string Wood = "#7a5230", Plank = "#5f391e", Band = "#2e392a";
    static ArrayMesh Make(string mat, Action<GeoBuf> f) { var b = new GeoBuf(); f(b); return Assets.FromGeo(b, Assets.Surface(mat)); }
    static void Box(GeoBuf b, double y, double x, double h, double z) => GeoSet.Box(b, GeoSet.Xf(0, y, 0), x, h, z);
    static readonly Lazy<ArrayMesh[]> barrel = new(() => new[] {
        Make(Wood, b => GeoSet.Cylinder(b, System.Numerics.Matrix4x4.Identity, .3, .27, .85, 12)),
        Make(Band, b => { foreach (double y in new[] { -.28, .28 }) GeoSet.Cylinder(b, GeoSet.Xf(0, y, 0), .315, .315, .06, 12); }) });
    static readonly Lazy<ArrayMesh[]> crate = new(() => new[] {
        Make(Wood, b => Box(b, 0, .6, .6, .6)), Make(Plank, b => { Box(b, -.24, .64, .08, .64); Box(b, .24, .64, .08, .64); }),
        Make(Band, b => { Box(b, 0, .04, .618, .622); Box(b, 0, .622, .626, .04); }) });
    static readonly Lazy<ArrayMesh[]> bits = new(() => new[] {
        Make(Wood, b => Box(b, 0, .44, .06, .13)), Make(Plank, b => Box(b, 0, .44, .06, .13)), Make(Wood, b => Box(b, 0, .1, .46, .06)), Make(Plank, b => Box(b, 0, .1, .46, .06)), Make(Band, b => Box(b, 0, .36, .05, .04)) });

    public CrateView(World world)
    {
        w = world;
        foreach (var c in w.Crates.List) Add(c);
    }
    void Add(Crate c) => AddChild(nodes[c] = Build(c.Barrel));
    public static Node3D Build(bool isBarrel) { var n = new Node3D(); foreach (var m in (isBarrel ? barrel : crate).Value) n.AddChild(Assets.Node(m)); return n; }
    public void Smash(SmashEvent e)
    {
        static double R() => Random.Shared.NextDouble(); double up = Math.Max(.2, e.Dir.Y);
        for (int i = 0; i < 10; i++)
        {
            double a = i / 10.0 * Math.PI * 2 + (R() - .5) * .6, s = 2.6 + R() * 4.2;
            var n = Assets.Node(bits.Value[i >= 8 ? 4 : (e.Barrel ? 2 : 0) + i % 2]); n.Position = new((float)(e.X + (R() - .5) * .35), (float)(e.Y + (R() - .5) * .3), (float)(e.Z + (R() - .5) * .35)); AddChild(n);
            shards.Add(new Shard { N = n, S = (float)(.75 + R() * .55), Life = 1 + R() * .5, Rot = new((float)R() * 6.28f, (float)R() * 6.28f, (float)R() * 6.28f), Spin = new((float)(R() - .5) * 14, (float)(R() - .5) * 14, (float)(R() - .5) * 14), V = new((float)(Math.Cos(a) * s + e.Dir.X * 3.5), (float)(2.2 + R() * 3.4 + up * 2.5), (float)(Math.Sin(a) * s + e.Dir.Z * 3.5)) });
        }
        while (shards.Count > 90) { shards[0].N.QueueFree(); shards.RemoveAt(0); }
    }
    public void Update(double dt, double range)
    {
        foreach (var c in w.Crates.List) if (!nodes.ContainsKey(c)) Add(c); // one caught in the air
        foreach (var (c, n) in nodes)
        {
            if (c.Removed) { n.QueueFree(); nodes.Remove(c); continue; }
            var mid = Crates.Mid(c); if (c.Held is { } by) { n.Visible = true; n.Transform = new Transform3D(new Basis(Vector3.Up, (float)by.Yaw), new((float)mid.X, (float)mid.Y, (float)mid.Z)); continue; }
            n.Visible = w.Far(c.X, c.Z) < range; if (!n.Visible) continue;
            double jolt = c.HitFlash > 0 ? Math.Sin(c.HitFlash * 60) * .05 : 0;
            if (c.Harpooned) n.Transform = new Transform3D(Assets.Rot(c.Tilt, c.Rot, c.Tilt * .6) * Basis.FromScale(Vector3.One * .92f), new((float)c.X, (float)(c.Y + c.Mid), (float)c.Z));
            else n.Transform = new Transform3D(Assets.Rot(jolt * 1.4, c.Rot, -jolt * 1.4) * Basis.FromScale(Vector3.One * (float)(1 + c.HitFlash * .35)), new((float)(c.X + jolt), (float)(c.Y + c.Mid), (float)(c.Z - jolt)));
        }
        float d = (float)dt;
        for (int i = shards.Count - 1; i >= 0; i--)
        {
            var s = shards[i]; s.T += dt; if (s.T >= s.Life) { s.N.QueueFree(); shards.RemoveAt(i); continue; }
            s.V.Y -= 18 * d; var p = s.N.Position + s.V * d; float fy = (float)w.Level.FloorAtForY(p.X, p.Z, p.Y + .2, .6) + .05f;
            if (p.Y < fy) { p.Y = fy; s.V = new(s.V.X * .62f, Math.Abs(s.V.Y) * .35f, s.V.Z * .62f); s.Spin *= .6f; }
            s.Rot += s.Spin * d; float fade = (float)Math.Max(.001, 1 - Math.Max(0, s.T - s.Life * .65) / (s.Life * .35));
            s.N.Transform = new Transform3D(Assets.Rot(s.Rot.X, s.Rot.Y, s.Rot.Z) * Basis.FromScale(Vector3.One * s.S * fade), p);
        }
    }
}
