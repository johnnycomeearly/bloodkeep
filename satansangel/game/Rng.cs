using System;
namespace Bloodkeep;

/// <summary>The same random number maker as the browser game: the same seed gives the same castle.</summary>
public sealed class Rng
{
    uint s;
    public Rng(uint seed) { s = seed; }
    public double Next()
    {
        unchecked
        {
            s += 1831565813u;
            uint t = s;
            t = (t ^ (t >> 15)) * (t | 1u);
            t ^= t + (t ^ (t >> 7)) * (t | 61u);
            return (t ^ (t >> 14)) / 4294967296.0;
        }
    }
    public double Range(double min, double max) => min + (max - min) * Next();
    public int Int(int min, int max) => (int)Math.Floor(Range(min, max + 1));
    public int Sign() => Next() < .5 ? -1 : 1;
    /// <summary>The castle's own seed inside a run (same formula as the browser game's joined world).</summary>
    public static uint LevelSeed(uint runSeed, int index)
    {
        unchecked { uint v = runSeed * 2654435761u + (uint)index * 40503u; return v == 0 ? 1 : v; }
    }
}

public static class M
{
    public static double Hypot(double a, double b) => Math.Sqrt(a * a + b * b);
    public static double Hypot(double a, double b, double c) => Math.Sqrt(a * a + b * b + c * c);
    public static double Clamp(double v, double lo, double hi) => Math.Max(lo, Math.Min(hi, v));
    /// <summary>Rounds halves up, like JavaScript.</summary>
    public static double Round(double v) => Math.Floor(v + .5);
    public static int Fl(double v) => (int)Math.Floor(v);
    public static double AngleDiff(double a, double b)
    {
        double d = (b - a) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        return d;
    }
    public static double YawToward(double dx, double dz) => Math.Atan2(-dx, -dz);
}
