using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Draws the forest: trees, bushes, fallen branches, ground mist, and the bubbles in the acid.</summary>
public sealed partial class ForestView : Node3D
{
    sealed class Bubble { public float X, Y, Z, T, Dur, R; }
    sealed class Drop { public Vector3 At, V; public float S, Floor; }
    readonly Level L; readonly Cards bubbles, drops; readonly List<Bubble> bubs = new(); readonly List<Drop> drips = new(); double last = double.NaN;

    public ForestView(Level level, ForestPlan plan)
    {
        L = level; ShaderMaterial bark = Assets.Make("lit_many", ("tex", Assets.Tex("wall_forest"))), leaf = Assets.Make("lit_many", ("tex", Assets.Tex("ceil_forest")));
        Put(this, plan.Trees, ForestPlan.TrunkShape(1), bark, true); Put(this, plan.Giants, ForestPlan.TrunkShape(1.25), bark, true);
        var bush = new GeoBuf(); GeoSet.Ball(bush, System.Numerics.Matrix4x4.Identity, 1, 9, 5); Put(this, plan.Bushes, bush, leaf, true);
        for (int v = 0; v < 4; v++) Put(this, plan.Branches[v], ForestPlan.BranchShape(v), bark, false);
        var mist = Assets.Make("mist"); mist.RenderPriority = 2; AddChild(Assets.Node(Assets.FromGeo(ForestPlan.Mist(L), mist), false));
        ShaderMaterial Glow(float r, float g, float b) => Assets.Make("lit", ("tint", Vector3.Zero), ("glow", new Vector3(r, g, b)));
        bubbles = new Cards(new SphereMesh { Radius = 1, Height = 1, IsHemisphere = true, RadialSegments = 10, Rings = 6 }, Glow(.48f, 1.45f, .18f), 64);
        drops = new Cards(new SphereMesh { Radius = 1, Height = 2, RadialSegments = 5, Rings = 4 }, Glow(.55f, 1.6f, .22f), 240);
        AddChild(bubbles.Node); AddChild(drops.Node);
    }
    /// <summary>Many copies of one shape, in squares of 40 m so whatever is out of view is skipped.</summary>
    public static void Put(Node3D to, List<Plant> all, GeoBuf shape, Material mat, bool shadow)
    {
        if (all.Count == 0) return;
        var mesh = Assets.FromGeo(shape, mat); var chunks = new Dictionary<(int, int), List<Plant>>();
        foreach (var p in all) { var k = (M.Fl(p.At.X / 40), M.Fl(p.At.Z / 40)); if (!chunks.TryGetValue(k, out var l)) chunks[k] = l = new(); l.Add(p); }
        foreach (var l in chunks.Values)
        {
            var mm = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseColors = true, Mesh = mesh, InstanceCount = l.Count };
            for (int i = 0; i < l.Count; i++)
            {
                var p = l[i]; mm.SetInstanceColor(i, new Color(p.Shade.X, p.Shade.Y, p.Shade.Z));
                mm.SetInstanceTransform(i, new Transform3D(Assets.Rot(p.Turn.X, p.Turn.Y, p.Turn.Z) * Basis.FromScale(new(p.Size.X, p.Size.Y, p.Size.Z)), new(p.At.X, p.At.Y, p.At.Z)));
            }
            to.AddChild(new MultiMeshInstance3D { Multimesh = mm, CastShadow = shadow ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off });
        }
    }

    /// <summary>Bubbles swell on the acid and burst into drops.</summary>
    public void Update(double time, World world)
    {
        float dt = double.IsNaN(last) ? 0 : (float)Math.Clamp(time - last, 0, .05); last = time;
        static float Rnd() => Random.Shared.NextSingle();
        var pools = L.BloodPits.FindAll(b => b.Acid && world.Far((b.X0 + b.X1) / 2, (b.Z0 + b.Z1) / 2) < 75);
        for (int k = 0; k < 4 && pools.Count > 0; k++)
        {
            if (Rnd() >= dt * 11 || bubs.Count >= 64) continue;
            var b = pools[Random.Shared.Next(pools.Count)]; double x = b.X0 + .45 + Rnd() * (b.X1 - b.X0 - .9), z = b.Z0 + .45 + Rnd() * (b.Z1 - b.Z0 - .9);
            if (!L.IsPitAt(x, z) || !L.IsPitAt(x + .5, z) || !L.IsPitAt(x - .5, z) || !L.IsPitAt(x, z + .5) || !L.IsPitAt(x, z - .5)) continue; // only on open acid
            bubs.Add(new Bubble { X = (float)x, Y = (float)b.Y, Z = (float)z, Dur = .55f + Rnd() * 1.15f, R = .18f + Rnd() * .42f });
        }
        bubbles.Count = drops.Count = 0;
        for (int i = bubs.Count - 1; i >= 0; i--)
        {
            var b = bubs[i]; b.T += dt; float k = b.T / b.Dur;
            if (k < 1)
            {
                float g = b.R * MathF.Sin(Math.Min(1, k * 1.15f) * MathF.PI * .5f);
                bubbles.Add(new Transform3D(Basis.FromScale(new(g, g * (.72f + .28f * (float)Math.Sin(time * 12 + i)), g)), new(b.X, b.Y - .02f, b.Z)), 0, 0, 0, 0); continue;
            }
            for (int n = 4 + (int)(b.R * 12); n > 0 && drips.Count < 240; n--)
            {
                float a = Rnd() * MathF.Tau, sp = .9f + Rnd() * 2.6f * (.5f + b.R);
                drips.Add(new Drop { At = new(b.X, b.Y + b.R * .3f, b.Z), V = new(MathF.Cos(a) * sp * .45f, 1.8f + Rnd() * 3.1f * (.4f + b.R), MathF.Sin(a) * sp * .45f), S = .045f + Rnd() * .075f * (.5f + b.R), Floor = b.Y });
            }
            bubs.RemoveAt(i);
        }
        for (int i = drips.Count - 1; i >= 0; i--)
        {
            var d = drips[i]; d.V.Y -= 13.5f * dt; d.At += d.V * dt; if (d.At.Y < d.Floor) { drips.RemoveAt(i); continue; }
            drops.Add(new Transform3D(Basis.FromScale(Vector3.One * d.S), d.At), 0, 0, 0, 0);
        }
        bubbles.Send(); drops.Send();
    }
}
