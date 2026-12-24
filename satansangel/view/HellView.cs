using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>The moving things in hell: rock spikes and the bubbles on the lava.</summary>
public sealed partial class HellView : Node3D
{
    readonly World world; readonly Cards spikes, bubbles, drops; double last = double.NaN;
    sealed class Bubble { public float X, Y, Z, T, Dur, R; }
    sealed class Drop { public Vector3 At, V; public float S, Floor; }
    readonly List<Bubble> bubs = new(); readonly List<Drop> drips = new();
    static Vector3 V(double x, double y, double z) => new((float)x, (float)y, (float)z);
    static ArrayMesh? spike;
    static ShaderMaterial Rock => Assets.Surface("wall_hell*.85,.72,.66");

    public HellView(World w)
    {
        world = w; var L = w.Level;
        spikes = new Cards(Spike(), Assets.Make("lit_many", ("tex", Assets.Tex("wall_hell")), ("tint", new Vector3(.85f, .72f, .66f))), Math.Max(1, w.Spikes.Count)); spikes.Node.CastShadow = GeometryInstance3D.ShadowCastingSetting.On; AddChild(spikes.Node);
        Cards Hot(float r, float g, float b, int max) { var c = new Cards(new SphereMesh { Radius = 1, Height = 2, RadialSegments = 10, Rings = 6 }, Assets.Make("lit", ("tint", Vector3.Zero), ("glow", new Vector3(r, g, b)), ("shine", 0f)), max); AddChild(c.Node); return c; }
        bubbles = Hot(1.7f, .7f, .18f, 48); drops = Hot(1.8f, .8f, .2f, 220);
    }

    /// <summary>A rough rock spike, one metre long and wide: broad end at 0, point down.</summary>
    public static ArrayMesh Spike()
    {
        if (spike != null) return spike;
        var g = new GeoBuf(); System.Numerics.Vector3 P(double r, double y, double a)
        {
            double x = r * Math.Sin(a), z = -r * Math.Cos(a), b = Math.Atan2(z, x), k = 1 + .22 * Math.Sin(b * 3 + y * 7) + .12 * Math.Sin(b * 7 - y * 13); return new((float)(x * k), (float)y, (float)(z * k));
        }
        for (int j = 0; j <= 6; j++) for (int i = 0; i <= 7; i++) g.Vert(P(j / 6.0, j / 6.0 - 1, i * Math.Tau / 7), default, new(i / 7f, 1 - j / 6f));
        for (int j = 0; j < 6; j++) for (int i = 0; i < 7; i++) { int a = j * 8 + i, b = a + 8; if (j > 0) g.Tri(a, b, a + 1); g.Tri(b, b + 1, a + 1); }
        int top = g.Vert(default, default, new(.5f, .5f));
        for (int i = 0; i <= 7; i++) { double a = i * Math.Tau / 7; g.Vert(P(1, 0, a), default, new((float)(Math.Cos(a) * .5 + .5), (float)(Math.Sin(a) * -.5 + .5))); }
        for (int i = 1; i <= 7; i++) g.Tri(top + i, top + i + 1, top);
        // which way round: the broad end looks up
        if (System.Numerics.Vector3.Cross(g.Pos[top + 2] - g.Pos[top + 1], g.Pos[top] - g.Pos[top + 1]).Y < 0) for (int t = 0; t < g.Idx.Count; t += 3) (g.Idx[t + 1], g.Idx[t + 2]) = (g.Idx[t + 2], g.Idx[t + 1]);
        g.Smooth(); return spike = Assets.FromGeo(g, Rock);
    }
    /// <summary>One spike by itself, pointing along +z, for the harpoon or flying through the air. from = where its broad end is.</summary>
    public static MeshInstance3D Lying(double r, double len, double from)
    {
        var n = Assets.Node(Spike()); n.Transform = new Transform3D(Assets.Rot(-Math.PI / 2, 0, 0) * Basis.FromScale(V(r, len, r)), V(0, 0, from)); return n;
    }
    static Basis Point(Vector3 dir) => new(dir.Y > .9999f ? new Quaternion(Vector3.Right, MathF.PI) : new Quaternion(Vector3.Down, dir));

    void Spikes(double time)
    {
        spikes.Count = 0;
        foreach (var s in world.Spikes)
        {
            Basis turn; Vector3 at = V(s.X, s.BaseY, s.Z); double id = s.Id;
            switch (s.State)
            {
                case Stalactite.Is.Hanging or Stalactite.Is.Cracking or Stalactite.Is.Falling:
                    double sx = 0, sz = 0; if (s.State == Stalactite.Is.Cracking) { sx = Math.Sin(time * 61 + id) * .06; sz = Math.Cos(time * 53 + id * 1.7) * .06; }
                    turn = Assets.Rot(sz * .6, id * 1.37, -sx * .6); at += V(sx, 0, sz); break;
                case Stalactite.Is.InFloor: turn = Assets.Rot(Math.Sin(id * 3.1) * .12, id * 1.37, Math.Cos(id * 2.3) * .12); break;
                case Stalactite.Is.InBody when s.Body is { Removed: false } e:
                    double yaw = Math.Atan2(s.Dir.X, s.Dir.Z), fx = Math.Sin(yaw), fz = Math.Cos(yaw); turn = Basis.FromEuler(new Vector3(MathF.PI / 2 - .15f, (float)Math.Atan2(-fx, -fz), 0));
                    at = V(e.X - fx * s.Len * .55, e.Y + e.LeapY + .45 * e.Def.Scale + .1, e.Z - fz * s.Len * .55); break;
                case Stalactite.Is.Flying or Stalactite.Is.Buried: { var d = V(s.Dir.X, s.Dir.Y, s.Dir.Z).Normalized(); turn = Point(d); at = V(s.Tip.X, s.Tip.Y, s.Tip.Z) - d * (float)s.Len; break; }
                case Stalactite.Is.HeldBySatan when s.Holder is { Removed: false } h:
                    {
                        double hx = -Math.Sin(h.Yaw), hz = -Math.Cos(h.Yaw); var d = V(hx, h.LeapY > 2 ? -.32 : -.08, hz).Normalized(); turn = Point(d);
                        at = V(h.X + hx * 1.35, h.Y + h.LeapY + 1.9 * h.Def.Scale + .35, h.Z + hz * 1.35) - d * (float)(s.Len * .45); break;
                    }
                default: continue;
            }
            if (world.Far(at.X, at.Z) < 130) spikes.Add(new Transform3D(turn * Basis.FromScale(V(s.R, s.Len, s.R)), at), 0, 0, 0, 0);
        }
        spikes.Send();
    }

    /// <summary>Bubbles swell up out of the lava and burst into glowing drops.</summary>
    void Bubbling(double time, float dt)
    {
        static float Rnd() => Random.Shared.NextSingle(); var L = world.Level;
        var pools = L.BloodPits.FindAll(b => b.Lava && world.Far((b.X0 + b.X1) / 2, (b.Z0 + b.Z1) / 2) < 55);
        for (int k = 0; k < 3 && pools.Count > 0; k++)
        {
            if (Rnd() >= dt * 7 || bubs.Count >= 48) continue;
            var b = pools[Random.Shared.Next(pools.Count)]; double x = b.X0 + .5 + Rnd() * (b.X1 - b.X0 - 1), z = b.Z0 + .5 + Rnd() * (b.Z1 - b.Z0 - 1);
            if (!L.LavaAt(x, z) || !L.LavaAt(x + .8, z) || !L.LavaAt(x - .8, z) || !L.LavaAt(x, z + .8) || !L.LavaAt(x, z - .8)) continue;
            bubs.Add(new Bubble { X = (float)x, Y = (float)(b.Y + 1.3), Z = (float)z, Dur = .8f + Rnd() * 1.4f, R = .25f + Rnd() * .6f });
        }
        bubbles.Count = drops.Count = 0;
        for (int i = bubs.Count - 1; i >= 0; i--)
        {
            var b = bubs[i]; b.T += dt; float k = b.T / b.Dur;
            if (k < 1) { float g = b.R * MathF.Sin(Math.Min(1, k * 1.15f) * MathF.PI * .5f); bubbles.Add(new Transform3D(Basis.FromScale(new(g, g * (.7f + .3f * (float)Math.Sin(time * 9 + i)), g)), new(b.X, b.Y - .02f, b.Z)), 0, 0, 0, 0); continue; }
            for (int n = 5 + (int)(b.R * 12); n > 0 && drips.Count < 220; n--)
            {
                float a = Rnd() * MathF.Tau, sp = 1 + Rnd() * 3 * (.5f + b.R);
                drips.Add(new Drop { At = new(b.X, b.Y + b.R * .3f, b.Z), V = new(MathF.Cos(a) * sp * .45f, 2 + Rnd() * 3.5f * (.4f + b.R), MathF.Sin(a) * sp * .45f), S = .05f + Rnd() * .09f * (.5f + b.R), Floor = b.Y });
            }
            bubs.RemoveAt(i);
        }
        for (int i = drips.Count - 1; i >= 0; i--)
        {
            var d = drips[i]; d.V.Y -= 14 * dt; d.At += d.V * dt; if (d.At.Y < d.Floor) { drips.RemoveAt(i); continue; }
            drops.Add(new Transform3D(Basis.FromScale(Vector3.One * d.S), d.At), 0, 0, 0, 0);
        }
        bubbles.Send(); drops.Send();
    }

    public void Update(double time)
    {
        float dt = double.IsNaN(last) ? 0 : (float)Math.Clamp(time - last, 0, .05); last = time;
        Spikes(time); Bubbling(time, dt);
    }
}
