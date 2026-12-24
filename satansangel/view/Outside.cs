using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
namespace Bloodkeep;

/// <summary>The land around the five levels: valley, pine trees, mountains and watchtowers.</summary>
public sealed class Outside
{
    public readonly GeoBuf Valley = new(), Mountains = new(), Towers = new(), Spires = new(), Tree = new();
    public readonly List<(Vector3 At, float Rot, float R, float H, float Tint)> Trees = new();
    /// <summary>Ground that is taken: a level (with trees planted round it) or a passage.</summary>
    record struct Plot(double MinX, double MaxX, double MinZ, double MaxZ, bool Level, bool Forest);
    readonly double minX, maxX, minZ, maxZ, spread; readonly Level level; readonly List<Plot> plots = new();
    /// <summary>West, north, east and south edge of everything built.</summary>
    public (double, double, double, double) Land => (minX, minZ, maxX, maxZ);

    public Outside(Level l)
    {
        level = l; double c = Level.Cell, mid = l.Size * c * .5; spread = Math.Max(0, mid - 184.5);
        Plot Round(IEnumerable<Region> all, double wide, bool isLevel, bool forest) { var r = all.ToList(); return new((r.Min(q => q.X) - 1.2) * c - wide, (r.Max(q => q.X + q.W) + 1.2) * c + wide, (r.Min(q => q.Z) - 1.2) * c, (r.Max(q => q.Z + q.H) + 1.2) * c, isLevel, forest); }
        for (int n = 1; n <= 5; n++)
        {
            if (n != 3) { plots.Add(Round(l.Regions.Where(r => r.Level == n && !r.Passage), 0, true, n == 2)); continue; }
            // only the towers and the bridges keep the ground away; trees grow up close
            const double w = Tower.Rout + 2; plots.Add(new(Math.Min(l.Towers.Min(t => t.X) - w, l.Bridges.Min(b => b.X0) - 2), Math.Max(l.Towers.Max(t => t.X) + w, l.Bridges.Max(b => b.X1) + 2), Math.Min(l.Towers.Min(t => t.Z) - w, l.Bridges.Min(b => b.Z0) - 2), Math.Max(l.Towers.Max(t => t.Z) + w, l.Bridges.Max(b => b.Z1) + 2), true, false));
        }
        foreach (var r in l.Regions) if (r.Passage) plots.Add(Round(new[] { r }, c * .6, false, false));
        minX = plots.Min(p => p.MinX); maxX = plots.Max(p => p.MaxX); minZ = plots.Min(p => p.MinZ); maxZ = plots.Max(p => p.MaxZ);
        double cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2; MakeMountains(cx, cz); MakeValley(cx, cz); PlantTrees(mid);
        var k = plots[0]; double kx = (k.MinX + k.MaxX) / 2, kz = (k.MinZ + k.MaxZ) / 2; // the castle has watchtowers
        foreach (var (x, z) in new[] { (k.MinX - 2, k.MinZ - 2), (k.MaxX + 2, k.MinZ - 2), (k.MinX - 2, k.MaxZ + 2), (k.MaxX + 2, k.MaxZ + 2), (kx, k.MinZ - 4), (k.MinX - 4, kz), (k.MaxX + 4, kz) })
        {
            if (plots.Skip(1).Any(p => x > p.MinX - 8 && x < p.MaxX + 8 && z > p.MinZ - 8 && z < p.MaxZ + 8)) continue; // never on top of another level
            GeoSet.Cylinder(Towers, GeoSet.Xf(x, 13, z), 5.5, 6.4, 30, 8, flat: true);
            GeoSet.Cylinder(Towers, GeoSet.Xf(x, 29, z), 6.6, 6.2, 3.2, 8, flat: true);
            GeoSet.Cylinder(Spires, GeoSet.Xf(x, 38, z), 0, 6.4, 15, 8, flat: true);
        }
        void Part(double rt, double rb, double h, double y, int seg, Vector3 col)
        {
            GeoSet.Cylinder(Tree, GeoSet.Xf(0, y, 0), rt, rb, h, seg, flat: true);
            while (Tree.Col.Count < Tree.Pos.Count) Tree.Col.Add(col);
        }
        // colours = the original's tree green times its three shades
        Vector3 green = new(.011f, .0343f, .0212f), bark = new(.0194f, .0116f, .0075f);
        Part(.24 * .45, .48 * .45, .38, .19, 6, bark);
        Part(0, 1, .48, .44, 7, green * new Vector3(.08f, .19f, .14f)); Part(0, .78, .42, .68, 7, green * new Vector3(.1f, .23f, .18f)); Part(0, .52, .36, .9, 7, green * new Vector3(.14f, .28f, .24f));
    }

    double Height(double x, double z)
    {
        double stone = 1e9, wood = 1e9;
        foreach (var p in plots)
        {
            double q = M.Hypot(Math.Max(0, Math.Max(p.MinX - x, x - p.MaxX)), Math.Max(0, Math.Max(p.MinZ - z, z - p.MaxZ)));
            if (p.Forest) wood = Math.Min(wood, q); else stone = Math.Min(stone, q);
        }
        if (stone <= .1) return -16;
        // around the forest the ground stays flat for a while, so it runs on from the forest floor
        double d = Math.Min(stone, wood), f = Math.Clamp((stone - wood + 24) / 48, 0, 1);
        return -1.4 + 1.34 * f + (Noise.Fbm(x * .011 + 3.1, z * .011 + 7.4, 3) - .35) * 14 * Math.Min(1, Math.Max(0, d - 12 * f) / (22 + 8 * f)) + Math.Min(28, Math.Max(0, (d - 140) * .1));
    }
    bool Inside(double x, double z, double pad) => plots.Exists(p => x > p.MinX - pad && x < p.MaxX + pad && z > p.MinZ - pad && z < p.MaxZ + pad);

    void MakeValley(double cx, double cz)
    {
        double size = Math.Max(980 + spread * 2, Math.Max(maxX - minX, maxZ - minZ) + 1120); int n = (int)Math.Min(140, M.Round(size / 13.6));
        for (int j = 0; j <= n; j++) for (int i = 0; i <= n; i++)
            {
                double x = cx - size / 2 + size * i / n, z = cz - size / 2 + size * j / n, y = Height(x, z), shade = .92 + Noise.Fbm(x * .025, z * .025, 2) * .14, rock = M.Clamp((y - 8) / 24, 0, 1);
                Valley.Vert(new((float)x, (float)y, (float)z), default, new((float)(x / 3.2), (float)(z / 3.2)));
                Valley.Col.Add(new Vector3((float)(1 - rock * .22), (float)(1 - rock * .16), (float)(1 - rock * .06)) * (float)shade);
            }
        // no ground over the acid ravine
        void Tri(int a, int b, int c)
        {
            Vector3 p = Valley.Pos[a], q = Valley.Pos[b], r = Valley.Pos[c], lo = Vector3.Min(p, Vector3.Min(q, r)), hi = Vector3.Max(p, Vector3.Max(q, r)); const double cs = Level.Cell;
            if (!level.Regions.Any(g => g.Pit && g.Theme == "forest" && hi.X > g.X * cs && lo.X < (g.X + g.W) * cs && hi.Z > g.Z * cs && lo.Z < (g.Z + g.H) * cs)) Valley.Tri(a, b, c);
        }
        for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { int a = j * (n + 1) + i, c = a + n + 1; Tri(a, c, a + 1); Tri(c, c + 1, a + 1); }
        Valley.Smooth();
    }

    void PlantTrees(double mid)
    {
        long s = 42071; double Rnd() { s = s * 16807 % 2147483647; return s / 2147483647.0; }
        void Add(double x, double y, double z, double h, double r) { double rot = Rnd() * Math.PI * 2; Trees.Add((new((float)x, (float)y, (float)z), (float)rot, (float)r, (float)h, 0)); }
        void Tint(double lo, double span) => Trees[^1] = Trees[^1] with { Tint = (float)(lo + Rnd() * span) };
        double grow = 1 + spread / 184.5; int tries = (int)M.Round(6500 * grow), want = (int)M.Round(860 * grow);
        for (int k = 0; k < tries && Trees.Count < want; k++)
        {
            double a = Rnd() * Math.PI * 2, dist = 165 + spread + Math.Pow(Rnd(), .85) * 195, x = mid + Math.Cos(a) * dist + (Rnd() - .5) * 28, z = mid + Math.Sin(a) * dist + (Rnd() - .5) * 28;
            if (Inside(x, z, 9)) continue;
            double y = Height(x, z); if (y < -6) continue;
            double h = 13 + Rnd() * 17, r = 2.6 + Rnd() * 2.5;
            Add(x, y - .6, z, h, r); Tint(.72, .52);
        }
        foreach (var (minX, maxX, minZ, maxZ, isLevel, _) in plots) for (int side = 0; isLevel && side < 4; side++) for (int k = 0; k < 48; k++)
            {
                double t = (k + Rnd() * .8) / 48, depth = 11 + Rnd() * 34, along = side < 2 ? minX - 24 + t * (maxX - minX + 48) : minZ - 24 + t * (maxZ - minZ + 48);
                double x = side < 2 ? along : side == 2 ? minX - depth : maxX + depth, z = side == 0 ? minZ - depth : side == 1 ? maxZ + depth : along;
                if (Inside(x, z, 6)) continue;
                double y = Height(x, z); if (y < -6) continue;
                double h = 15 + Rnd() * 14, r = 2.8 + Rnd() * 2.1;
                Add(x, y - .5, z, h, r); Tint(.78, .44);
            }
    }

    void MakeMountains(double cx, double cz)
    {
        const int na = 128, nr = 14; var p = new Vector3[(na + 1) * (nr + 1)]; var col = new Vector3[p.Length];
        for (int ir = 0; ir <= nr; ir++) for (int ia = 0; ia <= na; ia++)
            {
                double fr = (double)ir / nr, env = Math.Sin(Math.Pow(fr, .82) * Math.PI), a = (double)ia / na * Math.PI * 2, ux = Math.Cos(a), uz = Math.Sin(a);
                double ex = Math.Abs(ux) > 1e-6 ? (maxX - cx) / Math.Abs(ux) : 1e9, ez = Math.Abs(uz) > 1e-6 ? (maxZ - cz) / Math.Abs(uz) : 1e9, rad = Math.Min(ex, ez) + 170 + 290 * fr;
                double peak = .55 + .45 * Math.Sin(a * 5 + .8) * Math.Cos(a * 3 - .5), crag = Noise.Ridge(ux * 3.8 + fr * 2.1 + 11.3, uz * 3.8 + fr * 2.1 + 5.7, 4), det = Noise.Ridge(ux * 9.5 + 2.4, uz * 9.5 + 8.1, 3);
                double y = -4 + env * ((48 + peak * 85) * crag + det * 28), snow = M.Clamp((y - 78) / 42, 0, 1), rock = M.Clamp((y - 18) / 48, 0, 1), moon = Math.Max(0, ux * .34 + uz * .78) * .25;
                int i = ir * (na + 1) + ia;
                p[i] = new((float)(cx + ux * rad), (float)y, (float)(cz + uz * rad));
                col[i] = new((float)Math.Min(.92, .06 + rock * .14 + snow * .42 + moon * (.1 + snow * .18)), (float)Math.Min(.95, .085 + rock * .17 + snow * .48 + moon * (.13 + snow * .2)), (float)Math.Min(1, .13 + rock * .24 + snow * .58 + moon * (.18 + snow * .24)));
            }
        void Tri(int a, int b, int c)
        {
            var n = Vector3.Normalize(Vector3.Cross(p[b] - p[a], p[c] - p[a])); int at = Mountains.Pos.Count;
            foreach (int i in new[] { a, b, c }) { Mountains.Vert(p[i], n, default); Mountains.Col.Add(col[i]); }
            Mountains.Tri(at, at + 1, at + 2);
        }
        for (int ir = 0; ir < nr; ir++) for (int ia = 0; ia < na; ia++) { int a = ir * (na + 1) + ia, c = a + na + 1; Tri(a, c, a + 1); Tri(a + 1, c, c + 1); }
    }
}
