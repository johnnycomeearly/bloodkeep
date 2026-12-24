using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>A rock spike under hell's ceiling, and what has become of it.</summary>
public sealed class Stalactite
{
    public enum Is { Hanging, Cracking, Falling, Broken, InFloor, OnHarpoon, InBody, Flying, Buried, HeldBySatan }
    public int Id; public double X, Z, Top, Len, R; public bool Drops;
    /// <summary>Yours = you made it fall. T = seconds it has been cracking, Dy = how far it has dropped, Fy = the floor it stands in.</summary>
    public Is State; public bool Yours; public double T, Vy, Dy, Fy;
    /// <summary>Thrown with a body on it: where the tip is, which way it flies, how far already.</summary>
    public V3 Tip, Dir; public double Flown; public bool InGround; public Enemy? Body, Holder;
    public double BaseY => State == Is.InFloor ? Fy + Len - .3 : Top + Dy;
    public double TipY => State == Is.InFloor ? Fy - .3 : Top + Dy - Len;
    public void Fall(double x, double top, double z) { State = Is.Falling; Holder = null; X = x; Top = top; Z = z; Dy = Vy = 0; }
}

/// <summary>What only hell has: lava with round, wobbly shores, a lumpy rock ceiling and the spikes that hang from it.</summary>
public sealed partial class Level
{
    public bool IsHell => Index == 5;
    byte[]? lavaCell; float[]? lavaShore;

    // ---------- smooth random hills ----------
    static double Hash(int x, int z)
    {
        unchecked { uint h = (uint)x * 374761393u ^ (uint)z * 668265263u; h = (h ^ (h >> 13)) * 1274126177u; return (h ^ (h >> 16)) / 4294967296.0; }
    }
    public static double Noise(double x, double z)
    {
        int ix = M.Fl(x), iz = M.Fl(z); double fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
        double a = Hash(ix, iz), b = Hash(ix + 1, iz), c = Hash(ix, iz + 1), d = Hash(ix + 1, iz + 1);
        return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    }

    // ---------- the rock ceiling ----------
    /// <summary>Height of a room with a lumpy ceiling; 0 where the ceiling is flat.</summary>
    public double LumpyRoom(int cx, int cz)
    {
        if (IsSolid(cx, cz)) return 0;
        int i = Idx(cx, cz); if (Theme[i] != "hell") return 0; double h = Ceil[i] - RegionOf[i]!.Floor;
        return h >= 4.5 ? h : 0;
    }
    /// <summary>How far the ceiling bulges down at (x, z).</summary>
    public double CeilDrop(double x, double z)
    {
        double room = LumpyRoom(C(x), C(z)); if (room == 0) return 0;
        double n = Noise(x * .17 + 31, z * .17 - 7) * .55 + Noise(x * .47 - 3, z * .47 + 11) * .3 + Noise(x * 1.25, z * 1.25) * .15;
        return Math.Min(3.2, (room - 3.5) * .3) * Math.Max(0, n * 1.35 - .2);
    }
    /// <summary>The hanging spikes: the same ones for the same seed. Their tips stay well above your head; some come down when you walk under them.</summary>
    public List<Stalactite> MakeStalactites()
    {
        var list = new List<Stalactite>();
        uint s = Seed ^ 0x2c1b3c6du; var rng = new Rng(s == 0 ? 5 : s);
        for (int cz = 0; cz < Size; cz++) for (int cx = 0; cx < Size; cx++)
            {
                double room = LumpyRoom(cx, cz);
                if (room == 0 || rng.Next() > Math.Min(.3, .08 + room * .008)) continue;
                int n = 1 + (int)(rng.Next() * 2); double floor = RegionOf[Idx(cx, cz)]!.Floor;
                for (int k = 0; k < n; k++)
                {
                    double x = (cx + .15 + rng.Next() * .7) * Cell, z = (cz + .15 + rng.Next() * .7) * Cell, top = Ceil[Idx(cx, cz)] - CeilDrop(x, z), max = Math.Min(5, top - floor - 2.7);
                    if (max < .7) continue;
                    double len = .7 + rng.Next() * (max - .7) * (rng.Next() < .3 ? 1 : .55);
                    list.Add(new Stalactite { Id = list.Count, X = x, Z = z, Top = top + .25, Len = len + .25, R = .14 + len * .13 + rng.Next() * .12, Drops = rng.Next() < .18 });
                }
            }
        return list;
    }

    // ---------- lava ----------
    void MakeLava()
    {
        lavaCell = new byte[Size * Size]; lavaShore = new float[Size * Size];
        foreach (var r in Regions)
        {
            if (!r.Lava) continue;
            BloodPits.Add(new BloodPit { X0 = r.X * Cell, Z0 = r.Z * Cell, X1 = (r.X + r.W) * Cell, Z1 = (r.Z + r.H) * Cell, Y = r.Floor - 1.6, Lava = true });
            for (int cz = r.Z; cz < r.Z + r.H; cz++) for (int cx = r.X; cx < r.X + r.W; cx++) { lavaCell[Idx(cx, cz)] = 1; lavaShore[Idx(cx, cz)] = (float)r.Floor; }
        }
    }
    public bool IsLavaCell(int cx, int cz) => lavaCell != null && InBounds(cx, cz) && lavaCell[Idx(cx, cz)] == 1;
    /// <summary>0 to 1: how much of the 4.2 m square around (x, z) is lava cells. This rounds off every corner.</summary>
    public double LavaField(double x, double z)
    {
        const double r = 2.1; double x0 = x - r, x1 = x + r, z0 = z - r, z1 = z + r, area = 0;
        for (int cz = C(z0); cz <= C(z1); cz++) for (int cx = C(x0); cx <= C(x1); cx++)
            {
                if (!IsLavaCell(cx, cz)) continue;
                double ox = Math.Min(x1, (cx + 1) * Cell) - Math.Max(x0, cx * Cell), oz = Math.Min(z1, (cz + 1) * Cell) - Math.Max(z0, cz * Cell);
                if (ox > 0 && oz > 0) area += ox * oz;
            }
        return area / (4 * r * r);
    }
    /// <summary>How much counts as lava: this wobbles along the shore, but never lets lava out of its own cells.</summary>
    public double LavaEdge(double x, double z)
    {
        double s = Seed % 997, n = Noise(x * .23 + s, z * .23 - s) * .7 + Noise(x * .61 - s, z * .61 + s * .5) * .3;
        return Math.Max(.54, .52 + (n - .5) * .5);
    }
    /// <summary>Is (x, z) molten lava? The rest of a lava cell is rock shore.</summary>
    public bool LavaAt(double x, double z) => IsLavaCell(C(x), C(z)) && LavaField(x, z) > LavaEdge(x, z);
    /// <summary>Height of the molten surface, a little under the shore; NaN where there is no lava.</summary>
    public double LavaSurfaceAt(double x, double z) => LavaAt(x, z) ? lavaShore![Idx(C(x), C(z))] - .3 : double.NaN;
}
