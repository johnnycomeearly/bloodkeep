using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>The way out of a level: locked until you have its key, then it opens when you come near (Open goes from 0 to 1). The gate of the towers (3) needs no key.</summary>
public sealed class Gate { public int Level; public double X, Y, Z, Open; public bool Unlocked, Seen; }

/// <summary>What only the Golden Clouds have: temples with roofs you can stand on, and a throne room no enemy may enter.</summary>
public sealed partial class Level
{
    public bool IsHeaven => Index == 4;
    public readonly List<Temple> Temples = new(); public V3 Throne => Now.Throne;

    /// <summary>Height of a temple's dome or sloped roof at (x, z); NaN beside it.</summary>
    public static double TempleTop(Temple t, double x, double z)
    {
        double dx = x - t.X, dz = z - t.Z;
        if (t.Dome) { double q = t.R * t.R - (dx * dx + dz * dz); return q < 0 ? double.NaN : t.DomeBase + Math.Sqrt(q); }
        double across = Math.Abs(t.AlongX ? dz : dx), along = Math.Abs(t.AlongX ? dx : dz), half = t.Span * .5;
        return across > half || along > t.Len * .5 ? double.NaN : t.WalkY + t.Rise * (1 - across / half);
    }
    public bool EnemyForbiddenAt(double x, double z) => RegionAt(x, z)?.Theme == "gold";
}
