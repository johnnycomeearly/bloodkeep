using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
namespace Bloodkeep;

/// <summary>All the lights: torches, fire bowls, lanterns, moonbeams, the moon, the player's own soft glow and gun flashes.</summary>
public sealed partial class Lights : Node3D
{
    const int PointPool = 16, SpotPool = 14;
    public static readonly Vector3 Cool = new(.478f, .659f, 1f), Warm = new(1f, .416f, .102f), Fire = new(1, .45f, .12f);
    static readonly Vector3 MoonDir = new Vector3(-5.2f, 20, -11.9f).Normalized();
    struct Glow { public Vector3 At, Rgb; public float I, Range; }
    sealed class Flash { public Vector3 At, Rgb; public float I, Range, Dur, T; public OmniLight3D Light = null!; }
    readonly Level level; readonly List<Grate> grates;
    readonly OmniLight3D[] balls = new OmniLight3D[4]; readonly List<Projectile> burning = new(); readonly OmniLight3D[] bowls; readonly SpotLight3D[] spots; // spots: wall torches first, then grates, then the towers' windows
    readonly Vector3[] windows; readonly Torch[] bowlOf; readonly Torch[] wallOf;
    readonly OmniLight3D lantern; readonly DirectionalLight3D moon;
    readonly List<Glow> active = new(); readonly List<Flash> flashes = new(); readonly List<(int I, double D)> near = new(), nearSpots = new();
    double moonBlend = double.NaN; float day;
    /// <summary>The white light in the fog behind the two golden gates (towers, Heaven): comes on as the gate opens (0 to 1).</summary>
    public readonly double[] Veil = new double[5];

    /// <summary>Cool moonlight, or by day the warm white sun.</summary>
    Vector3 Sky => Cool.Lerp(new(1, .96f, .88f), day);
    static Color C(Vector3 v) => new Color(v.X, v.Y, v.Z).LinearToSrgb();
    public static Vector3 ColorOf(Torch t) => t.G > t.R ? new((float)t.R, (float)t.G, (float)t.B) : Warm;
    public static double Flicker(double time, double seed) { double t = time * 9 + seed; return .85 + .15 * Math.Sin(t) + .08 * Math.Sin(t * 2.7 + 1.3) + .05 * Math.Sin(t * 5.1); }

    /// <summary>own = the mark of the player these lights are for, casters = which things throw a shadow in them.</summary>
    public Lights(Level l, List<Grate> g, uint own, uint casters)
    {
        this.own = own; this.casters = casters;
        level = l; grates = g; bowlOf = l.Torches.Where(t => t.Brazier || t.Lantern).ToArray(); wallOf = l.Torches.Where(t => !t.Brazier && !t.Lantern).ToArray();
        bowls = bowlOf.Select(t =>
        {
            var o = new OmniLight3D { Position = new((float)t.X, (float)(t.Lantern ? t.Y : t.BaseY + 1.7), (float)t.Z), LightColor = C(ColorOf(t)), OmniRange = 90, OmniAttenuation = 2, Visible = false };
            AddChild(Soft(o)); return o;
        }).ToArray();
        spots = wallOf.Select(t =>
        {
            var at = new Vector3((float)(t.X + t.Nx * .45), (float)(t.Y + .35), (float)(t.Z + t.Nz * .45));
            return Spot(at, new Vector3((float)t.Nx * 1.6f, -2.6f, (float)t.Nz * 1.6f), 1.3f, 1.2f, 90, ColorOf(t));
        }).Concat(g.Select(t => Spot(new((float)t.X, (float)t.Y, (float)t.Z), new((float)t.Tx, -6, (float)t.Tz), .42f, 1.5f, (float)t.Dist, Cool))).Concat(l.Towers.SelectMany(t => t.Windows.Select(w =>
        {
            float c = (float)Math.Cos(w.A), s = (float)Math.Sin(w.A), r = (float)Tower.R - .75f; // moonlight falling in through a window
            return Spot(new((float)t.X + c * r, (float)(w.Y0 + w.Y1) / 2, (float)t.Z + s * r), new(-c * 3, -1.8f, -s * 3), .55f, 1.45f, 90, Cool);
        }))).ToArray();
        windows = spots.Skip(wallOf.Length + g.Count).Select(s => s.Position).ToArray();
        for (int i = 0; i < balls.Length; i++) AddChild(Soft(balls[i] = new OmniLight3D { LightColor = C(Fire), OmniRange = 8, OmniAttenuation = 2, Visible = false }));
        lantern = new OmniLight3D { LightColor = C(new(1, .82f, .62f)), LightEnergy = 2.6f / MathF.PI, OmniRange = 90, OmniAttenuation = 1, LightSpecular = 1, Layers = own };
        AddChild(lantern);
        moon = new DirectionalLight3D
        {
            LightColor = C(Cool), Basis = Basis.LookingAt(-MoonDir), ShadowEnabled = true, DirectionalShadowMode = DirectionalLight3D.ShadowMode.Parallel2Splits,
            DirectionalShadowMaxDistance = 110, DirectionalShadowSplit1 = .25f, ShadowBias = .03f, ShadowNormalBias = 1f, LightSpecular = 1, SkyMode = DirectionalLight3D.SkyModeEnum.LightOnly, Layers = own, ShadowCasterMask = casters,
        };
        AddChild(moon);
    }
    readonly uint own, casters;
    T Soft<T>(T l) where T : Light3D { l.Layers = own; l.ShadowCasterMask = casters; l.LightSpecular = 1; l.ShadowBias = .04f; l.ShadowNormalBias = 1f; return l; }
    SpotLight3D Spot(Vector3 at, Vector3 dir, float angle, float cone, float range, Vector3 rgb)
    {
        var s = new SpotLight3D { Position = at, Basis = Basis.LookingAt(dir, Math.Abs(dir.Normalized().Y) > .97f ? Vector3.Forward : Vector3.Up), SpotAngle = Mathf.RadToDeg(angle), SpotAngleAttenuation = cone, SpotRange = range, SpotAttenuation = 2, LightColor = C(rgb), Visible = false };
        AddChild(Soft(s)); return s;
    }

    /// <summary>A short burst of light.</summary>
    public void Burst(double x, double y, double z, Vector3 rgb, float intensity, float range, float dur)
    {
        var f = new Flash { At = new((float)x, (float)y, (float)z), Rgb = rgb, I = intensity, Range = range, Dur = dur, Light = new OmniLight3D { LightColor = C(rgb), OmniRange = range, OmniAttenuation = 2, LightSpecular = 1, Layers = own } };
        f.Light.Position = f.At; AddChild(f.Light); flashes.Add(f);
    }

    /// <summary>daylight: 0 = night, 1 = the bright day in Heaven.</summary>
    public void Update(double time, double dt, double px, double py, double pz, double yaw, List<Projectile> shots, double daylight)
    {
        if (day != (float)daylight) { day = (float)daylight; moon.LightColor = C(Sky); }
        var (shadowBowls, shadowSpots) = level.Index == 3 ? (2, 2) : (4, 6); // the towers are the heaviest level: fewer shadows
        active.Clear(); foreach (var t in bowlOf) if (t.Behind is { } g) t.Intensity = 2.6 * (Veil[g.Level] += (g.Open - Veil[g.Level]) * Math.Min(1, dt * 5));
        double fx = -Math.Sin(yaw), fz = -Math.Cos(yaw); if (moon.ShadowEnabled != Settings.Shadows) moon.ShadowEnabled = Settings.Shadows;
        for (int k = flashes.Count - 1; k >= 0; k--)
        {
            var f = flashes[k]; f.T += (float)dt;
            if (f.T >= f.Dur) { f.Light.QueueFree(); flashes.RemoveAt(k); continue; }
            float fade = 1 - f.T / f.Dur; f.Light.LightEnergy = f.I * fade * fade / MathF.PI;
            active.Add(new Glow { At = f.At, Rgb = f.Rgb, I = f.I * fade * fade, Range = f.Range });
        }
        // the nearest fireballs light up their surroundings
        burning.Clear(); foreach (var s in shots) if (s.Kind == "fireorb") burning.Add(s);
        burning.Sort((a, b) => M.Hypot(a.X - px, a.Z - pz).CompareTo(M.Hypot(b.X - px, b.Z - pz)));
        int lit = Math.Min(burning.Count, Math.Max(0, balls.Length - flashes.Count));
        for (int i = 0; i < balls.Length; i++)
        {
            balls[i].Visible = i < lit; if (i >= lit) continue;
            var s = burning[i]; float it = (float)(9 * Flicker(time * 2, s.Id)); balls[i].Position = new((float)s.X, (float)s.Y, (float)s.Z); balls[i].LightEnergy = it / MathF.PI;
            active.Add(new Glow { At = balls[i].Position, Rgb = Fire, I = it, Range = 8 });
        }
        // things behind you count as a little further away
        double View(double x, double z, double d) => d * ((x - px) * fx + (z - pz) * fz > -2 ? 1 : 1.15);
        near.Clear(); nearSpots.Clear();
        for (int i = 0; i < bowlOf.Length; i++) { var t = bowlOf[i]; double d = M.Hypot(t.X - px, t.Z - pz) + (t.Lantern ? Math.Abs(t.Y - py) * .6 : 0); bowls[i].Visible = false; if (d <= 120) near.Add((i, View(t.X, t.Z, d))); }
        for (int i = 0; i < wallOf.Length; i++) { var t = wallOf[i]; double d = M.Hypot(t.X - px, t.Z - pz); if (d <= 120) nearSpots.Add((i, View(t.X, t.Z, d))); }
        for (int i = 0; i < grates.Count; i++) { var g = grates[i]; double d = M.Hypot(g.X - px, g.Z - pz) + Math.Abs(g.Y - py) * .5; if (d < 64) nearSpots.Add((wallOf.Length + i, View(g.X, g.Z, d) * .42)); }
        for (int i = 0; i < windows.Length; i++) { var a = windows[i]; double d = M.Hypot(a.X - px, a.Z - pz) * .5 + Math.Abs(a.Y - py) * 1.4; if (d < 70) nearSpots.Add((wallOf.Length + grates.Count + i, d)); }
        foreach (var s in spots) s.Visible = false;
        near.Sort((a, b) => a.D.CompareTo(b.D)); nearSpots.Sort((a, b) => a.D.CompareTo(b.D));
        static double Fade(List<(int I, double D)> l, int n, int k) => n < l.Count ? M.Clamp((l[n].D - l[k].D) / 4, 0, 1) : 1;
        int nb = Math.Min(near.Count, PointPool - Math.Min(4, flashes.Count + lit));
        for (int k = 0; k < nb; k++)
        {
            var t = bowlOf[near[k].I]; var l = bowls[near[k].I];
            float it = (float)((t.Lantern ? 34 : 46) * t.Intensity * Flicker(time, t.X * .37 + t.Z * .71) * Fade(near, nb, k));
            Show(l, it, k < shadowBowls); active.Add(new Glow { At = l.Position, Rgb = ColorOf(t), I = it, Range = 36 });
        }
        int ns = Math.Min(nearSpots.Count, SpotPool);
        for (int k = 0; k < ns; k++)
        {
            int i = nearSpots[k].I; var l = spots[i]; float fade = (float)Fade(nearSpots, ns, k);
            if (i >= wallOf.Length + grates.Count) { Show(l, 190 * fade, k < shadowSpots); active.Add(new Glow { At = l.Position, Rgb = Cool, I = 190 * fade * .55f, Range = 36 }); continue; }
            if (i >= wallOf.Length) { Show(l, 70 * fade, k < shadowSpots); active.Add(new Glow { At = l.Position + Vector3.Down * 2, Rgb = Cool, I = 70 * fade * .35f, Range = 12 }); continue; }
            var t = wallOf[i]; float it = (float)(52 * t.Intensity * Flicker(time, t.X * .37 + t.Z * .71)) * fade;
            Show(l, it, k < shadowSpots); active.Add(new Glow { At = l.Position, Rgb = ColorOf(t), I = it * .55f, Range = 36 });
        }
        double roof = level.CeilAtForY(px, pz, py);
        lantern.Position = new((float)px, (float)Math.Max(py + .3, Math.Min(py + 2.2, roof - .35)), (float)pz);
        active.Add(new Glow { At = new((float)px, (float)py + .15f, (float)pz), Rgb = new(1, .82f, .62f), I = 24, Range = 26 });
        // the moon shines whenever any open-air part of the castle is near enough to see
        bool open = level.IsOutdoorAt(px, pz) || level.IsOnRoofAt(px, pz, py);
        if (!open) foreach (var r in level.Regions)
            {
                if (!r.Outdoor) continue;
                double c = Level.Cell, dx = Math.Max(Math.Max(r.X * c - px, 0), px - (r.X + r.W) * c), dz = Math.Max(Math.Max(r.Z * c - pz, 0), pz - (r.Z + r.H) * c);
                if (dx * dx + dz * dz < 8100) { open = true; break; }
            }
        double want = open ? 1 : 0; if (double.IsNaN(moonBlend)) moonBlend = want;
        moonBlend += (want - moonBlend) * Math.Min(1, dt * 6);
        moon.LightEnergy = (float)((2.8 + 3 * day) * moonBlend) / MathF.PI; moon.Visible = moonBlend > .004;
    }
    static void Show(Light3D l, float intensity, bool shadow)
    {
        l.Visible = intensity > .001f; l.LightEnergy = intensity / MathF.PI;
        shadow &= Settings.Shadows; if (l.ShadowEnabled != shadow) l.ShadowEnabled = shadow;
    }

    /// <summary>How bright it is somewhere, for things that cannot catch real light (particles, pools of blood).</summary>
    public Vector3 Sample(double x, double y, double z)
    {
        var at = new Vector3((float)x, (float)y, (float)z); var sum = Vector3.Zero;
        foreach (var s in active)
        {
            float d = Math.Max(.01f, s.At.DistanceTo(at)); if (d > s.Range) continue;
            float w = Math.Max(0, 1 - MathF.Pow(d / s.Range, 4));
            sum += s.Rgb * (s.I / Math.Max(d * d, .01f) * w * w / MathF.PI);
        }
        if (level.IsOutdoorAt(x, z) || level.IsOnRoofAt(x, z, y)) sum += Sky * (float)((2.8 + 3 * day) * (double.IsNaN(moonBlend) ? 1 : moonBlend)) / MathF.PI;
        sum += new Vector3(.21f, .2f, .24f) * (1.7f + 1.5f * day) / MathF.PI;
        return new(Math.Min(1.6f, sum.X), Math.Min(1.6f, sum.Y), Math.Min(1.6f, sum.Z));
    }
}
