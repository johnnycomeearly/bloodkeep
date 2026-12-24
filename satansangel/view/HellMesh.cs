using System;
using System.Collections.Generic;
using System.Numerics;
namespace Bloodkeep;

/// <summary>What only hell is built from: lava with rocky shores, a lumpy ceiling, and the frame of bone round the flesh door.</summary>
public sealed partial class LevelMesh
{
    /// <summary>A triangle that is turned so it faces along n.</summary>
    void Tri(string key, Vector3 a, Vector3 b, Vector3 c, Vector3 n, U uv)
    {
        if (Vector3.Dot(Vector3.Cross(b - a, c - a), n) < 0) (b, c) = (c, b);
        var g = Geo.At(key, a.X, a.Z); int at = g.Pos.Count;
        foreach (var p in new[] { a, b, c }) g.Vert(p, n, Tex(uv, p.X, p.Y, p.Z, n));
        g.Tri(at, at + 1, at + 2);
    }
    /// <summary>One lava cell, cut along the wobbly shore: rock at floor height, a rim going down, and the molten surface.</summary>
    void LavaCell(int cx, int cz, double shore, string theme)
    {
        const int N = 12; const double St = Cs / N; double x0 = cx * Cs, z0 = cz * Cs; string floor = "floor_" + theme, rim = "wall_" + theme; var up = Vector3.UnitY;
        float top = (float)shore, lava = (float)(shore - .3), low = (float)(shore - 1.4); var v = new double[N + 1, N + 1];
        for (int j = 0; j <= N; j++) for (int i = 0; i <= N; i++) { double x = Math.Clamp(x0 + i * St, x0 + .001, x0 + Cs - .001), z = Math.Clamp(z0 + j * St, z0 + .001, z0 + Cs - .001); v[i, j] = L.LavaField(x, z) - L.LavaEdge(x, z); }
        void Rim(double ax, double az, double bx, double bz, Vector3 n)
        {
            Vector3 a = new((float)ax, top, (float)az), b = new((float)bx, top, (float)bz);
            Tri(rim, a, b, b with { Y = low }, n, U.Wall); Tri(rim, a, b with { Y = low }, a with { Y = low }, n, U.Wall);
        }
        var hot = new List<(double X, double Z)>(); var rock = new List<(double X, double Z)>(); var cut = new List<(double X, double Z)>();
        void Split((double X, double Z, double V) a, (double X, double Z, double V) b, (double X, double Z, double V) c)
        {
            hot.Clear(); rock.Clear(); cut.Clear(); double mx = 0, mz = 0; int m = 0; var p = new[] { a, b, c };
            for (int k = 0; k < 3; k++)
            {
                var q = p[k]; var r = p[(k + 1) % 3]; (q.V > 0 ? hot : rock).Add((q.X, q.Z)); if (q.V > 0) { mx += q.X; mz += q.Z; m++; }
                if (q.V > 0 == r.V > 0) continue;
                double t = q.V / (q.V - r.V); var x = (q.X + (r.X - q.X) * t, q.Z + (r.Z - q.Z) * t); hot.Add(x); rock.Add(x); cut.Add(x);
            }
            foreach (var (list, key, y) in new[] { (hot, "lava|n", lava), (rock, floor, top) })
                for (int k = 1; k + 1 < list.Count; k++) Tri(key, new((float)list[0].X, y, (float)list[0].Z), new((float)list[k].X, y, (float)list[k].Z), new((float)list[k + 1].X, y, (float)list[k + 1].Z), up, U.Flat);
            if (cut.Count != 2) return;
            // the rim looks at the lava
            var (ax, az) = cut[0]; var (bx, bz) = cut[1]; double nx = az - bz, nz = bx - ax, l = M.Hypot(nx, nz); if (l == 0) return;
            if (nx * (mx / m - (ax + bx) / 2) + nz * (mz / m - (az + bz) / 2) < 0) l = -l;
            Rim(ax, az, bx, bz, new((float)(nx / l), 0, (float)(nz / l)));
        }
        for (int j = 0; j < N; j++) for (int i = 0; i < N; i++)
            {
                (double, double, double) P(int a, int b) => (x0 + (i + a) * St, z0 + (j + b) * St, v[i + a, j + b]);
                Split(P(0, 0), P(1, 0), P(1, 1)); Split(P(0, 0), P(1, 1), P(0, 1));
            }
        // where it meets ground without lava, rock runs down under the edge
        foreach (var (dx, dz) in Level.Dirs)
        {
            int ax = cx + dx, az = cz + dz; if (!L.InBounds(ax, az) || L.IsSolid(ax, az) || L.IsLavaCell(ax, az)) continue;
            double ex = dx > 0 ? x0 + Cs : x0, ez = dz > 0 ? z0 + Cs : z0; Rim(ex, ez, dx != 0 ? ex : ex + Cs, dx != 0 ? ez + Cs : ez, new(-dx, 0, -dz));
        }
    }
    /// <summary>Rock bulging down from the ceiling; flat along the edge to a lower or higher room.</summary>
    void LumpyCeiling(string key, int cx, int cz, double top)
    {
        const int N = 8; const double St = Cs / N, E = .01; double x0 = cx * Cs, z0 = cz * Cs, room = L.LumpyRoom(cx, cz); var y = new double[N + 1, N + 1];
        bool Flat(double x, double z)
        {
            for (int ax = M.Fl((x - E) / Cs); ax <= M.Fl((x + E) / Cs); ax++) for (int az = M.Fl((z - E) / Cs); az <= M.Fl((z + E) / Cs); az++)
                {
                    if (ax == cx && az == cz || !L.InBounds(ax, az) || L.IsSolid(ax, az)) continue;
                    if (L.LumpyRoom(ax, az) != room || Math.Abs(L.WallTopAt(ax, az) - top) > .01) return true;
                }
            return false;
        }
        for (int j = 0; j <= N; j++) for (int i = 0; i <= N; i++)
            {
                double x = x0 + i * St, z = z0 + j * St; bool edge = i is 0 or N || j is 0 or N;
                y[i, j] = edge && Flat(x, z) ? top : top - L.CeilDrop(Math.Clamp(x, x0 + .001, x0 + Cs - .001), Math.Clamp(z, z0 + .001, z0 + Cs - .001));
            }
        var b = Geo.At(key, x0 + Cs / 2, z0 + Cs / 2); int at = b.Pos.Count;
        for (int j = 0; j <= N; j++) for (int i = 0; i <= N; i++)
            {
                int i0 = Math.Max(0, i - 1), i1 = Math.Min(N, i + 1), j0 = Math.Max(0, j - 1), j1 = Math.Min(N, j + 1); double x = x0 + i * St, z = z0 + j * St;
                var n = Vector3.Normalize(new((float)((y[i1, j] - y[i0, j]) / ((i1 - i0) * St)), -1, (float)((y[i, j1] - y[i, j0]) / ((j1 - j0) * St)))); b.Vert(new((float)x, (float)y[i, j], (float)z), n, Tex(U.Flat, x, 0, z, n));
            }
        for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { int a = at + j * (N + 1) + i, d = a + N + 2; b.Tri(a, a + 1, d); b.Tri(a, d, d - 1); }
    }

    /// <summary>Floor heights at both ends of a cell's edge, in the same order as Edge.</summary>
    (double A, double B) EdgeFloor(int cx, int cz, int dx, int dz)
    {
        int i = L.Idx(cx, cz); if (!L.Slopes(cx, cz)) return (L.FloorY[i], L.FloorY[i]);
        double south = L.SlopeLow[i], north = L.SlopeHigh[i]; return dx > 0 ? (north, south) : dx < 0 ? (south, north) : dz > 0 ? (south, south) : (north, north);
    }

    /// <summary>Jambs of bone, ribs and three skulls round the flesh door.</summary>
    void FleshFrame(Gate g)
    {
        const string frame = "bone*.75,.72,.72"; double x = g.X, z = DoorZ(g) + .06; var bone = Geo.At("bone", x, z);
        foreach (int s in new[] { -1, 1 }) GeoSet.Box(Geo.At(frame, x, z), GeoSet.Xf(x + s * 1.85, g.Y + 2.4, z), .8, 4.8, .92);
        GeoSet.Box(Geo.At(frame, x, z), GeoSet.Xf(x, g.Y + 4.6, z), Cs, .8, .96);
        for (int k = 0; k < 6; k++) foreach (int s in new[] { -1, 1 }) GeoSet.Torus(bone, GeoSet.Xf(x + s * 2.2, g.Y + .5 + k * .75, z, 0, Math.PI / 2, s * Math.PI / 2), .42, .06, 5, 10, Math.PI);
        for (int s = -1; s <= 1; s++) GeoSet.Ball(bone, GeoSet.Xf(x + s * 1.4, g.Y + 5.25, z), .32, 10, 8);
    }
    /// <summary>The door stands in the plane of the wall.</summary>
    public static double DoorZ(Gate g) => g.Z - .15 * Cs + .14;
}
