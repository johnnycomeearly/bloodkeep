using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
namespace Bloodkeep;

/// <summary>One tree, bush or branch: where it stands, how it leans, its size (x, y, z) and its shade.</summary>
public record struct Plant(Vector3 At, Vector3 Turn, Vector3 Size, Vector3 Shade);

/// <summary>Works out what grows in the demon forest: rows of round trees where a castle has walls, giant trunks, bushes and fallen branches.
/// You bump into the same things as before: every tree stands behind the line you cannot cross.</summary>
public sealed class ForestPlan
{
    public struct EdgeLine { public double X, Z, Y0, Y1; public int Tx, Tz, Nx, Nz; }
    record struct Giant(double X, double Z, double Half, double Floor, double Top);
    const double Cs = Level.Cell;
    /// <summary>Solid ground among the trees that still gets a forest floor and leaves overhead.</summary>
    public readonly Dictionary<int, (double Floor, double Top)> Band = new();
    public readonly List<(int X, int Z)> OuterFloor = new();
    public readonly List<EdgeLine> Edges = new();
    public readonly HashSet<int> InGiant = new();
    public readonly List<Plant> Trees = new(), Giants = new(), Bushes = new();
    public readonly List<Plant>[] Branches = { new(), new(), new(), new() };
    readonly List<Giant> giants = new(); readonly Level L; readonly (int X0, int X1, int Z0, int Z1)[] others; // where the other levels lie

    bool Open(int cx, int cz) => L.InBounds(cx, cz) && !L.IsSolid(cx, cz) && L.Theme[L.Idx(cx, cz)] == "forest";
    double Ground(int cx, int cz) => L.IsPit(cx, cz) ? 0 : L.FloorAtCell(cx, cz);

    public ForestPlan(Level level)
    {
        L = level; others = new[] { 1, 3, 4, 5 }.Select(n => L.Regions.Where(r => r.Level == n && !r.Passage).ToList()).Select(l => (l.Min(r => r.X), l.Max(r => r.X + r.W), l.Min(r => r.Z), l.Max(r => r.Z + r.H))).ToArray(); int S = L.Size; var seen = new HashSet<int>(); int fx0 = S, fx1 = -1, fz0 = S, fz1 = -1;
        for (int cz = 0; cz < S; cz++) for (int cx = 0; cx < S; cx++)
            {
                if (!Open(cx, cz)) continue;
                foreach (var (dx, dz) in Level.Dirs) if (L.InBounds(cx + dx, cz + dz) && L.IsSolid(cx + dx, cz + dz) && !seen.Contains(L.Idx(cx + dx, cz + dz))) Block(cx + dx, cz + dz, seen);
                fx0 = Math.Min(fx0, cx); fx1 = Math.Max(fx1, cx); fz0 = Math.Min(fz0, cz); fz1 = Math.Max(fz1, cz);
                double fl = Ground(cx, cz), top = L.WallTopAt(cx, cz);
                for (int dz = -2; dz <= 2; dz++) for (int dx = -2; dx <= 2; dx++)
                    {
                        int bx = cx + dx, bz = cz + dz; if (!L.InBounds(bx, bz) || !L.IsSolid(bx, bz)) continue;
                        int k = L.Idx(bx, bz); Band[k] = Band.TryGetValue(k, out var b) ? (Math.Min(b.Floor, fl), Math.Max(b.Top, top)) : (fl, top);
                    }
            }
        if (fx1 < fx0) return;
        // the rest of the ground between the clearings, and a wide collar around the ravine
        var done = new HashSet<(int, int)>();
        void Outer(int x0, int x1, int z0, int z1)
        {
            for (int bz = z0; bz <= z1; bz++) for (int bx = x0; bx <= x1; bx++)
                    if (!(L.InBounds(bx, bz) && (!L.IsSolid(bx, bz) || Band.ContainsKey(L.Idx(bx, bz)))) && !NearStone(bx, bz) && done.Add((bx, bz))) OuterFloor.Add((bx, bz));
        }
        Outer(fx0 - 3, fx1 + 3, fz0 - 3, fz1 + 3);
        foreach (var r in L.Regions) if (r.Pit && r.Theme == "forest") Outer(r.X - 6, r.X + r.W + 5, r.Z - 6, r.Z + r.H + 5);
    }
    bool NearStone(int bx, int bz)
    {
        foreach (var (x0, x1, z0, z1) in others) if (bx >= x0 - 1 && bx < x1 + 1 && bz >= z0 - 1 && bz < z1 + 1) return true;
        for (int dz = -1; dz <= 1; dz++) for (int dx = -1; dx <= 1; dx++) if (L.InBounds(bx + dx, bz + dz) && !L.IsSolid(bx + dx, bz + dz) && !Open(bx + dx, bz + dz)) return true;
        return false;
    }
    /// <summary>A small solid block with open ground all round is one giant trunk.</summary>
    void Block(int sx, int sz, HashSet<int> done)
    {
        var cells = new List<(int X, int Z)> { (sx, sz) }; var mine = new HashSet<int> { L.Idx(sx, sz) }; bool big = false;
        for (int k = 0; k < cells.Count && !big; k++) foreach (var (ex, ez) in Level.Dirs)
            {
                int bx = cells[k].X + ex, bz = cells[k].Z + ez;
                if (!L.InBounds(bx, bz)) { big = true; break; }
                if (!L.IsSolid(bx, bz) || !mine.Add(L.Idx(bx, bz))) continue;
                cells.Add((bx, bz)); if (cells.Count > 12) { big = true; break; }
            }
        done.UnionWith(mine); if (big) return;
        int x0 = 999, x1 = -1, z0 = 999, z1 = -1; double floor = 1e9, top = -1e9;
        foreach (var (ax, az) in cells)
        {
            x0 = Math.Min(x0, ax); x1 = Math.Max(x1, ax + 1); z0 = Math.Min(z0, az); z1 = Math.Max(z1, az + 1);
            foreach (var (ex, ez) in Level.Dirs) if (Open(ax + ex, az + ez)) { floor = Math.Min(floor, Ground(ax + ex, az + ez)); top = Math.Max(top, L.WallTopAt(ax + ex, az + ez)); }
        }
        if (floor > 1e8) return;
        giants.Add(new((x0 + x1) / 2.0 * Cs, (z0 + z1) / 2.0 * Cs, Math.Max(x1 - x0, z1 - z0) / 2.0 * Cs, floor, top)); InGiant.UnionWith(mine);
    }

    static Func<double, double, double> Dice(uint seed) => (a, b) =>
    {
        unchecked { seed = (seed ^ seed >> 15) * 2246822519u + 3266489917u; seed ^= seed >> 13; }
        return a + (b - a) * (seed / 4294967296.0);
    };
    static Vector3 V(double x, double y, double z) => new((float)x, (float)y, (float)z);

    /// <summary>Plants the trees; call it once all edges are known.</summary>
    public void Grow()
    {
        var rand = Dice(L.Seed == 0 ? 1 : L.Seed); var near = new Dictionary<(int, int), List<(double X, double Z, double R)>>();
        void Add(double x, double z, double r, double y0, double y1)
        {
            // a tree must stand fully inside solid ground, and not inside another tree
            if (!L.IsSolidAt(x, z)) return;
            for (int k = 0; k < 8; k++) { double a = k * Math.PI / 4; if (!L.IsSolidAt(x + Math.Cos(a) * r * .97, z + Math.Sin(a) * r * .97)) return; }
            int hx = M.Fl(x / 3), hz = M.Fl(z / 3);
            for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) if (near.TryGetValue((hx + a, hz + b), out var l)) foreach (var t in l) if (M.Hypot(t.X - x, t.Z - z) < (t.R + r) * .62) return;
            double rot = rand(0, 6.28), lx = rand(-.035, .035), lz = rand(-.035, .035), s = rand(.62, 1.12);
            Trees.Add(new(V(x, y0 - 1.5, z), V(lx, rot, lz), V(r, y1 - y0 + 3, r), V(s, s * .97, s * .94)));
            if (!near.TryGetValue((hx, hz), out var list)) near[(hx, hz)] = list = new(); list.Add((x, z, r));
        }
        foreach (var t in L.Torches)
        {
            // trunks the torches hang on
            if (t.Brazier || t.Lantern || t.Nx == 0 && t.Nz == 0 || !Open(M.Fl((t.X + t.Nx * .5) / Cs), M.Fl((t.Z + t.Nz * .5) / Cs))) continue;
            double d = Cs * .06 + .87; Add(t.X - t.Nx * d, t.Z - t.Nz * d, .85, t.Y - 2.9, t.Y + 30);
        }
        foreach (var e in Edges)
        {
            (double, double) At(double t, double depth) => (e.X + e.Tx * t + e.Nx * depth, e.Z + e.Tz * t + e.Nz * depth);
            // front row shoulder to shoulder, then two rows of bigger trees that hide what is beyond
            for (double t = rand(0, .5); t < Cs;) { double r = rand(.5, 1.05); var (x, z) = At(t, r + rand(.02, .45)); Add(x, z, r, e.Y0, e.Y1); t += r * rand(1.9, 2.25) + rand(.05, .3); }
            for (double t = rand(0, 1.5); t < Cs; t += rand(1.7, 2.8)) { double r = rand(.65, 1.35); var (x, z) = At(t, rand(2, 3.4) + r * .3); Add(x, z, r, e.Y0, e.Y1); }
            for (double t = rand(0, 2); t < Cs; t += rand(2.4, 3.8)) { double r = rand(.8, 1.6); var (x, z) = At(t, rand(4.2, 6.5)); Add(x, z, r, e.Y0, e.Y1); }
        }
        foreach (var g in giants) { double rot = rand(0, 6.28), s = rand(.85, 1.05); Giants.Add(new(V(g.X, g.Floor - 1.5, g.Z), V(0, rot, 0), V(g.Half, g.Top - g.Floor + 3, g.Half), V(s, s * .97, s * .94))); }
        foreach (var e in Edges) for (double t = rand(0, 1); t < Cs; t += rand(1.1, 2.4))
            {
                double sz = rand(.55, 1.1), depth = sz * rand(.35, .7), x = e.X + e.Tx * t + e.Nx * depth, z = e.Z + e.Tz * t + e.Nz * depth;
                if (!L.IsSolidAt(x, z)) continue;
                double wx = sz * rand(1, 1.6), wy = sz * rand(.55, .9), wz = sz * rand(1, 1.6), rot = rand(0, 6.28), s = rand(.7, 1.15);
                Bushes.Add(new(V(x, e.Y0 - .1, z), V(0, rot, 0), V(wx, wy, wz), V(s * .85, s, s * .85)));
            }
        // branches lying around on the open ground
        uint seed = unchecked(L.Seed * 31 + 7); rand = Dice(seed == 0 ? 1 : seed);
        for (int cz = 0; cz < L.Size; cz++) for (int cx = 0; cx < L.Size; cx++)
            {
                if (!Open(cx, cz) || L.IsPit(cx, cz)) continue;
                for (int n = rand(0, 1) < .55 ? 1 : rand(0, 1) < .5 ? 2 : 0; n > 0; n--)
                {
                    double x = (cx + rand(.15, .85)) * Cs, z = (cz + rand(.15, .85)) * Cs;
                    if (L.Obstacles.Exists(o => x > o.X0 - 1.2 && x < o.X1 + 1.2 && z > o.Z0 - 1.2 && z < o.Z1 + 1.2)) continue;
                    double rot = rand(0, Math.PI * 2), s = rand(.6, 1.35); int v = M.Fl(rand(0, 4)); double tilt = rand(-.06, .06), sh = rand(.75, 1.15);
                    Branches[v].Add(new(V(x, L.FloorAtCell(cx, cz) + .005, z), V(tilt, rot, 0), V(s, s, s), V(sh * .62, sh * .54, sh * .46)));
                }
            }
    }

    static readonly (double Y, double R)[] Trunk = { (0, 1.5), (.012, 1.32), (.03, 1.17), (.055, 1.08), (.09, 1.02), (.14, .98), (.22, .95), (.34, .92), (.5, .88), (.7, .84), (1, .8) };
    /// <summary>A round trunk one metre high and wide: broad roots, gentle taper.</summary>
    public static GeoBuf TrunkShape(double roots)
    {
        const int seg = 11; int n = Trunk.Length; var b = new GeoBuf();
        for (int i = 0; i <= seg; i++) for (int j = 0; j < n; j++)
            {
                double a = i * Math.PI * 2 / seg, r = Trunk[j].R > 1 ? 1 + (Trunk[j].R - 1) * roots : Trunk[j].R;
                b.Vert(V(r * Math.Sin(a), Trunk[j].Y, r * Math.Cos(a)), default, new((float)(i * 4.0 / seg), (float)(j * 11.0 / (n - 1))));
            }
        for (int i = 0; i < seg; i++) for (int j = 0; j < n - 1; j++) { int a = j + i * n; b.Tri(a, a + n, a + 1); b.Tri(a + n + 1, a + 1, a + n); }
        b.Smooth(); return b;
    }
    /// <summary>A crooked stick with a few side twigs, lying flat.</summary>
    public static GeoBuf BranchShape(int v)
    {
        long s = 1000 + v * 77; double R() { s = s * 16807 % 2147483647; return s / 2147483647.0; } var b = new GeoBuf();
        void Stick(double x, double z, double a, double len, double rad, int depth)
        {
            for (int i = 0; i < 3; i++)
            {
                double l = len / 3, r0 = rad * (1 - i / 3.0 * .55), r1 = rad * (1 - (i + 1) / 3.0 * .55);
                GeoSet.Cylinder(b, Matrix4x4.CreateRotationZ(-MathF.PI / 2) * Matrix4x4.CreateTranslation((float)l / 2, 0, 0) * Matrix4x4.CreateRotationY((float)-a) * Matrix4x4.CreateTranslation(V(x, r0 * .8, z)), r1, r0, l, 5, flat: true);
                if (depth < 1 && R() < .6) { int side = R() < .5 ? -1 : 1; Stick(x + Math.Cos(a) * l * .5, z + Math.Sin(a) * l * .5, a + side * (.5 + R() * .5), len * (.3 + R() * .25), r1 * .55, depth + 1); }
                x += Math.Cos(a) * l; z += Math.Sin(a) * l; a += (R() - .5) * .45;
            }
        }
        double length = 1.2 + R() * .6, thick = .035 + R() * .025; Stick(-.6, 0, 0, length, thick, 0);
        for (int i = 0; i < b.Pos.Count; i++) { var p = b.Pos[i]; b.Uv[i] = new(p.X * 1.5f + p.Z * .3f, p.Y * 6 + i % 5 * .2f); } // the bark runs along the stick
        return b;
    }
    /// <summary>Five thin layers of mist over the open forest floor. Colour = (how high the layer is, fade towards the trees).</summary>
    public static GeoBuf Mist(Level l)
    {
        var b = new GeoBuf(); double[] high = { .08, .27, .48, .72, 1 };
        bool Open(int cx, int cz) => l.InBounds(cx, cz) && !l.IsSolid(cx, cz) && l.Theme[l.Idx(cx, cz)] == "forest" && !l.IsPit(cx, cz);
        for (int cz = 0; cz < l.Size; cz++) for (int cx = 0; cx < l.Size; cx++)
            {
                if (!Open(cx, cz)) continue;
                for (int k = 0; k < 5; k++)
                {
                    int at = b.Pos.Count;
                    foreach (var (vx, vz) in new[] { (cx, cz), (cx + 1, cz), (cx + 1, cz + 1), (cx, cz + 1) })
                    {
                        b.Vert(V(vx * Cs, l.FloorAtCell(cx, cz) + high[k], vz * Cs), Vector3.UnitY, default);
                        b.Col.Add(new(k / 5f, Open(vx - 1, vz - 1) && Open(vx, vz - 1) && Open(vx - 1, vz) && Open(vx, vz) ? 1 : 0, 0));
                    }
                    b.Tri(at, at + 2, at + 1); b.Tri(at, at + 3, at + 2);
                }
            }
        return b;
    }
}
