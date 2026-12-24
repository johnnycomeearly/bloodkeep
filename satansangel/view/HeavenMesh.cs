using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
namespace Bloodkeep;

/// <summary>What only the Golden Clouds have: puffs of cloud along every edge, round temple columns and roofs, the throne, and the frame of the huge golden gate.</summary>
public sealed partial class LevelMesh
{
    const string TempleGold = "wall_gold*0.95,0.84,0.66", Marble = "floor_cloud*1.08,1.03,0.92", ThroneGold = "wall_gold*0.9,0.8,0.64";
    public readonly List<Plant> Clouds = new(); public readonly List<(Vector3 At, float Seed, float Size)> Mist = new();
    /// <summary>The fog behind a golden gate: west, bottom, north, east, top, south.</summary>
    public static (double X0, double Y0, double Z0, double X1, double Y1, double Z1) Veil(Gate g) => (g.X - Cs / 2 - .35, g.Y - .3, g.Z - 9.5, g.X + Cs / 2 + .35, g.Y + (g.Level == 4 ? 14 : 9.5), g.Z - 1.1);

    void Heaven()
    {
        MakeClouds(); foreach (var o in L.Obstacles) if (o.Kind == "temple_column") Column(o); foreach (var t in L.Temples) Roof(t);
        Throne(L.Regions.First(r => r.Level == 4 && r.Id == "throne_room")); GoldenGate(L.Stages[4].Gate);
    }

    void MakeClouds()
    {
        long seed = 77; double Rnd() { seed = seed * 16807 % 2147483647; return seed / 2147483647.0; }
        // nothing floats in the openings of the golden gates or through the rooms of the towers
        var clear = L.Regions.Where(r => r.Level == 3).Select(r => (X0: r.X * Cs, X1: (r.X + r.W) * Cs, Z0: r.Z * Cs, Z1: (r.Z + r.H) * Cs, Y0: r.Floor - 2, Y1: r.Ceil + 6)).ToList();
        foreach (int n in new[] { 3, 4 }) { var v = Veil(L.Stages[n].Gate); clear.Add((v.X0 - 1.5, v.X1 + 1.5, v.Z0 - 1, v.Z1 + 2.5, v.Y0 - 3, v.Y1 + 2)); }
        bool Blocked(double x, double y, double z, double rx, double ry, double rz) => clear.Exists(b => x + rx > b.X0 && x - rx < b.X1 && z + rz > b.Z0 && z - rz < b.Z1 && y + ry > b.Y0 && y - ry < b.Y1);
        var puffs = new List<(double X, double Y, double Z, double R, double Sy, bool Rim)>();
        void Puff(double x, double y, double z, double r, double sy = .75, bool rim = false) { if (!Blocked(x, y, z, r * 1.25, r * sy, r * 1.25)) puffs.Add((x, y, z, r, sy, rim)); }
        foreach (var c in L.Catwalks)
        {
            if (c.Theme != "cloud") continue;
            double Top(double x, double z) { double y = Level.CatwalkTop(c, Math.Min(c.X1 - .01, Math.Max(c.X0 + .01, x)), Math.Min(c.Z1 - .01, Math.Max(c.Z0 + .01, z)), .1); return double.IsNaN(y) ? c.Y0 : y; }
            void Edge(double x, double z) { double r = 1.4 + Rnd() * 1.1; Puff(x, Top(x, z) - r * .62, z, r, .75, true); }
            const double Per = 2.2;
            for (double x = c.X0; x <= c.X1; x += Per) { Edge(x, c.Z0); Edge(x, c.Z1); }
            for (double z = c.Z0 + Per; z < c.Z1; z += Per) { Edge(c.X0, z); Edge(c.X1, z); }
            for (double x = c.X0 + 2; x < c.X1 - 1; x += 3.5) for (double z = c.Z0 + 2; z < c.Z1 - 1; z += 3.5)
                {
                    double r = 2 + Rnd() * 1.4, px = x + Rnd() - .5, y = Top(x, z) - c.Thickness - r * .45; Puff(px, y, z + Rnd() - .5, r, .6);
                }
        }
        // banks of cloud hide where the plain ends
        for (int cz = 0; cz < L.Size; cz++) for (int cx = 0; cx < L.Size; cx++)
            {
                if (L.IsSolid(cx, cz) || L.Theme[L.Idx(cx, cz)] != "cloud") continue;
                double fy = L.FloorY[L.Idx(cx, cz)]; bool narrow = L.RegionOf[L.Idx(cx, cz)]!.Passage;
                foreach (var (dx, dz) in Level.Dirs)
                {
                    if (!L.IsSolid(cx + dx, cz + dz)) continue;
                    for (int k = 0; k < 2; k++)
                    {
                        double along = (k + .5) / 2, ex = (cx + .5 + dx * .5) * Cs + (dz != 0 ? (along - .5) * Cs : 0), ez = (cz + .5 + dz * .5) * Cs + (dx != 0 ? (along - .5) * Cs : 0), r = narrow ? 1.2 + Rnd() * .6 : 3.2 + Rnd() * 2.4;
                        Puff(ex + dx * r * .55, fy + r * .2, ez + dz * r * .55, r, .8); if (!narrow && Rnd() < .6) Puff(ex + dx * r, fy + r * 1.1, ez + dz * r, r * .8, .8);
                    }
                }
            }
        // the rim of a cloud you can stand on is tinted gold
        foreach (var p in puffs) Clouds.Add(new Plant(new((float)p.X, (float)p.Y, (float)p.Z), new(0, (float)(Rnd() * 6.28), 0), new((float)(p.R * 1.25), (float)(p.R * p.Sy), (float)(p.R * 1.1)), p.Rim ? new(1.05f, .86f, .52f) : Vector3.One));
        foreach (var r in L.Regions)
        {
            if (r.Theme != "cloud") continue;
            for (int k = 0, n = (int)M.Round(r.W * r.H * .16); k < n; k++)
            {
                double x = (r.X + Rnd() * r.W) * Cs, y = r.Floor + .2 + Rnd() * 1.6, z = (r.Z + Rnd() * r.H) * Cs, s = Rnd() * 100, size = 5 + Rnd() * 7;
                if (!Blocked(x, y, z, 2.5 + size * .5, 2, 2.5 + size * .5)) Mist.Add((new((float)x, (float)y, (float)z), (float)s, (float)size));
            }
        }
    }
    /// <summary>A round cloud: a ball made of 180 even triangles.</summary>
    public static GeoBuf PuffShape()
    {
        const float T = 1.618034f; const int N = 3; var b = new GeoBuf();
        Vector3[] v = { new(-1, T, 0), new(1, T, 0), new(-1, -T, 0), new(1, -T, 0), new(0, -1, T), new(0, 1, T), new(0, -1, -T), new(0, 1, -T), new(T, 0, -1), new(T, 0, 1), new(-T, 0, -1), new(-T, 0, 1) };
        int[] f = { 0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1 };
        void Corner(Vector3 p, List<Vector2> uv) { p = Vector3.Normalize(p); uv.Add(new(MathF.Atan2(p.Z, -p.X) / (2 * MathF.PI) + .5f, MathF.Atan2(-p.Y, MathF.Sqrt(p.X * p.X + p.Z * p.Z)) / MathF.PI + .5f)); b.Vert(p, p, default); }
        for (int i = 0; i < f.Length; i += 3)
        {
            Vector3 A = v[f[i]], B = v[f[i + 1]], C = v[f[i + 2]]; Vector3 P(int x, int y) => A + (B - A) * x / N + (C - A) * y / N;
            void Tri(Vector3 p, Vector3 q, Vector3 r)
            {
                int at = b.Pos.Count; var uv = new List<Vector2>(); Corner(p, uv); Corner(q, uv); Corner(r, uv); bool seam = uv.Max(u => u.X) > .9f && uv.Min(u => u.X) < .1f;
                for (int k = 0; k < 3; k++) b.Uv[at + k] = uv[k] with { X = uv[k].X + (seam && uv[k].X < .2f ? 1 : 0) };
                b.Tri(at, at + 1, at + 2);
            }
            for (int x = 0; x < N; x++) for (int y = 0; x + y < N; y++) { Tri(P(x, y), P(x + 1, y), P(x, y + 1)); if (x + y < N - 1) Tri(P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)); }
        }
        return b;
    }

    void Column(Obstacle o)
    {
        double x = (o.X0 + o.X1) / 2, z = (o.Z0 + o.Z1) / 2, h = o.MaxY - o.MinY, r = (o.X1 - o.X0) / 2; var g = Geo.At(TempleGold, x, z);
        GeoSet.Cylinder(Geo.At(Marble, x, z), GeoSet.Xf(x, o.MinY + .4 + (h - .8) / 2, z), r * .82, r * .92, h - .8, 16);
        GeoSet.Box(g, GeoSet.Xf(x, o.MinY + .2, z), r * 2.3, .4, r * 2.3); GeoSet.Cylinder(g, GeoSet.Xf(x, o.MaxY - .2, z), r * 1.25, r * .85, .4, 16);
    }
    void Roof(Temple t)
    {
        double w = t.X1 - t.X0, d = t.Z1 - t.Z0, y = t.RoofY; var g = Geo.At(TempleGold, t.X, t.Z);
        GeoSet.Box(g, GeoSet.Xf(t.X, y + .15, t.Z), w - .3, .3, d - .3);
        if (t.Dome)
        {
            GeoSet.Cylinder(Geo.At(Marble, t.X, t.Z), GeoSet.Xf(t.X, y + 1.08, t.Z), t.R, t.R, 1.68, 24); GeoSet.Dome(g, GeoSet.Xf(t.X, y + 1.88, t.Z), t.R, 24, 12);
            GeoSet.Cylinder(g, GeoSet.Xf(t.X, y + 1.88 + t.R + 1.1, t.Z), 0, .35, 2.4, 8); return;
        }
        // a sloped roof with a triangle at each end
        double l = t.Len / 2, s = t.Span / 2, y0 = y + .28, y1 = y0 + t.Rise;
        (double, double, double) P(double along, double across, double h) => t.AlongX ? (t.X + along, h, t.Z + across) : (t.X - across, h, t.Z + along);
        Vector2 Uw(Vector3 p) => new((float)((p.X - t.X + p.Z - t.Z) / 3.2), (float)((p.Y - y0) / 3.2));
        Piece(TempleGold, Uw, P(-l, s, y0), P(l, s, y0), P(l, 0, y1), P(-l, 0, y1)); Piece(TempleGold, Uw, P(l, -s, y0), P(-l, -s, y0), P(-l, 0, y1), P(l, 0, y1));
        Piece(TempleGold, Uw, P(l, s, y0), P(l, -s, y0), P(l, 0, y1)); Piece(TempleGold, Uw, P(-l, -s, y0), P(-l, s, y0), P(-l, 0, y1));
    }

    /// <summary>Two rows of golden pillars, and the throne at the far end with a crown of rays.</summary>
    void Throne(Region r)
    {
        double y = r.Floor, gx = (r.X + r.W / 2.0) * Cs, gz = (r.Z + 1.7) * Cs;
        void Box(double w, double h, double d, double x, double py, double z) => GeoSet.Box(Geo.At(ThroneGold, x, z), GeoSet.Xf(x, y + py, z), w, h, d);
        foreach (double px in new[] { r.X + 1.1, r.X + r.W - 1.1 }) for (double pz = r.Z + 3; pz < r.Z + r.H - .5; pz += 2)
            {
                GeoSet.Cylinder(Geo.At(ThroneGold, px * Cs, pz * Cs), GeoSet.Xf(px * Cs, y + 8, pz * Cs), .75, .85, 16, 14); Box(2.2, .6, 2.2, px * Cs, 16.2, pz * Cs); Box(2.2, .5, 2.2, px * Cs, .25, pz * Cs);
            }
        Box(12, 1, 7, gx, .5, gz - .5); Box(9, 1, 5.5, gx, 1.5, gz - .8); Box(5.2, 2, 2.4, gx, 3, gz - 1.05); Box(5.6, 9, 1, gx, 7, gz - 2.6);
        foreach (int s in new[] { -1, 1 }) Box(.8, 1.6, 3.4, gx + s * 2.6, 4.6, gz - .6);
        for (int k = 0; k < 15; k++) { double a = (k / 14.0 - .5) * Math.PI * 1.1; GeoSet.Cylinder(Geo.At(ThroneGold, gx, gz), GeoSet.Xf(gx + Math.Sin(a) * 3.6, y + 11 + Math.Cos(a) * 3.6, gz - 2.75, 0, 0, -a), 0, .35, 4.5, 6); }
    }

    /// <summary>Walls beside the huge gate, the arch over it and its rays.</summary>
    void GateFrame(GeoBuf g, double x, double y, double z)
    {
        const double P = 1.3, Tall = 15;
        foreach (int s in new[] { -1, 1 }) GeoSet.Box(g, GeoSet.Xf(x + s * (Cs / 2 + P + 4.75), y + 6.5, z), 9.5, 13, 1.2);
        GeoSet.Torus(g, GeoSet.Xf(x, y + Tall, z), Cs / 2 + P, .7, 8, 24, Math.PI);
        for (int k = 0; k < 11; k++) { double a = (k / 10.0 - .5) * Math.PI * .9, r = Cs / 2 + P + 2.2; GeoSet.Cylinder(g, GeoSet.Xf(x + Math.Sin(a) * r, y + Tall + Math.Cos(a) * r, z, 0, 0, -a), 0, .3, 4, 6); }
    }
}
