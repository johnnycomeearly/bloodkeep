using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
namespace Bloodkeep;

/// <summary>The stone and iron only the Moon Towers have: round walls and roofs, doorways, sky bridges in cages, the ground far below, the throne room's house and the golden gate.</summary>
public sealed partial class LevelMesh
{
    const string Stone = "wall_stone", Planks = "wall_wood*1.35,1.2,1.05", RoofWood = "wall_wood*0.62,0.5,0.46", Bars = "iron*0.3,0.29,0.3", Gold = "wall_gold*0.9,0.78,0.6";

    void Towers()
    {
        foreach (var t in L.Towers) RoundWall(t);
        Bridges(); foreach (var c in L.CageBoxes()) Cage(c);
        TowerGround(); ExitHouse(L.House!); GoldenGate(L.Stages[3].Gate);
    }

    /// <summary>A flat piece with its corners given counter-clockwise, seen from the side it faces.</summary>
    void Piece(string key, Func<Vector3, Vector2> uv, params (double X, double Y, double Z)[] p)
    {
        var v = p.Select(q => new Vector3((float)q.X, (float)q.Y, (float)q.Z)).ToArray(); var n = Vector3.Normalize(Vector3.Cross(v[1] - v[0], v[2] - v[0]));
        var b = Geo.At(key, (p[0].X + p[2].X) * .5, (p[0].Z + p[2].Z) * .5); int at = b.Pos.Count;
        foreach (var q in v) b.Vert(q, n, uv(q));
        for (int i = 2; i < v.Length; i++) b.Tri(at, at + i - 1, at + i);
    }
    /// <summary>Block between two corners; the texture keeps its size in the world.</summary>
    void Slab(string key, double x0, double y0, double z0, double x1, double y1, double z1, float scale = 3.2f)
    {
        if (x1 - x0 <= .01 || y1 - y0 <= .01 || z1 - z0 <= .01) return;
        GeoSet.Box(Geo.At(key, (x0 + x1) / 2, (z0 + z1) / 2), GeoSet.Xf((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), x1 - x0, y1 - y0, z1 - z0, (p, n, _) =>
        {
            float x = p.X + (float)(x0 + x1) / 2, y = p.Y + (float)(y0 + y1) / 2, z = p.Z + (float)(z0 + z1) / 2;
            return new((Math.Abs(n.X) > .5 ? z : x) / scale, (Math.Abs(n.Y) > .5 ? z : y) / scale);
        });
    }

    /// <summary>Floor and ceiling squares cut by the round wall: small tiles, only those inside it or in a doorway at that height.</summary>
    bool CutByWall(int cx, int cz, string floorKey, string ceilKey, double floor, double top)
    {
        double wx = cx * Cs, wz = cz * Cs, st = Cs / 8, lim = Tower.Rout - .1;
        var t = L.Towers.Find(t => M.Hypot(wx + Cs / 2 - t.X, wz + Cs / 2 - t.Z) < Tower.Rout + Cs); if (t == null) return false;
        bool Out(double x, double z, double s) => M.Hypot(x - t.X, z - t.Z) > lim || M.Hypot(x + s - t.X, z - t.Z) > lim || M.Hypot(x - t.X, z + s - t.Z) > lim || M.Hypot(x + s - t.X, z + s - t.Z) > lim;
        if (!Out(wx, wz, Cs)) return false;
        for (int a = 0; a < 8; a++) for (int b = 0; b < 8; b++)
            {
                double x = wx + a * st, z = wz + b * st; bool cut = Out(x, z, st);
                if (!cut || L.TowerOpenAt(x + st / 2, z + st / 2, floor + .4, t)) Grid(floorKey, x, floor, z + st, st, 0, 0, 0, -st, 1, 1, Vector3.UnitY, U.Flat);
                if (!cut || L.TowerOpenAt(x + st / 2, z + st / 2, top + .4, t)) Grid(ceilKey, x, top, z, st, 0, 0, 0, st, 1, 1, -Vector3.UnitY, U.Flat);
            }
        return true;
    }

    void RoundWall(Tower t)
    {
        const int Seg = 128; const double In = Tower.R, Out = Tower.Rout;
        double Ang(double j) => j / Seg * Math.PI * 2;
        List<(double Lo, double Hi, bool Window)> Holes(double a, double r)
        {
            var o = new List<(double, double, bool)>();
            foreach (var w in t.Windows) if (Math.Abs(Math.Atan2(Math.Sin(a - w.A), Math.Cos(a - w.A))) * In < w.Half) o.Add((w.Y0, w.Y1, true));
            foreach (var d in t.Doors)
            {
                double x = Math.Cos(a) * r, z = Math.Sin(a) * r;
                if ((d.AlongX ? x : z) * d.Sgn > 0 && Math.Abs((d.AlongX ? z : x) - d.T) < d.Half + .46) o.Add((Math.Max(0, d.Y0 + .35), d.Y1 + .15, false));
            }
            o.Sort((p, q) => p.Item1.CompareTo(q.Item1)); return o;
        }
        void Face(double[] a, double[] r, double[] y, Vector3[] n, bool flat)
        {
            var b = Geo.At(Stone, t.X + Math.Cos(a[0]) * r[0], t.Z + Math.Sin(a[0]) * r[0]); int at = b.Pos.Count;
            for (int i = 0; i < 4; i++) b.Vert(new((float)(t.X + Math.Cos(a[i]) * r[i]), (float)y[i], (float)(t.Z + Math.Sin(a[i]) * r[i])), n[i], flat ? new((float)(a[i] * (y[0] == y[2] ? In : r[i]) / Uv), (float)((y[0] == y[2] ? r[i] : y[i]) / Uv)) : new((float)(r[i] / Uv), (float)(y[i] / Uv)));
            // the stone faces the open side, whichever way round its corners were given
            int turn = Vector3.Dot(Vector3.Cross(b.Pos[at + 1] - b.Pos[at], b.Pos[at + 2] - b.Pos[at]), n[0]) < 0 ? 2 : 0;
            b.Tri(at, at + 1 + turn / 2, at + 2 - turn / 2); b.Tri(at, at + 2 + turn / 2, at + 3 - turn / 2);
        }
        var holesIn = Enumerable.Range(0, Seg).Select(j => Holes(Ang(j + .5), In)).ToArray(); var holesOut = Enumerable.Range(0, Seg).Select(j => Holes(Ang(j + .5), Out)).ToArray();
        for (int j = 0; j < Seg; j++)
        {
            double a0 = Ang(j), a1 = Ang(j + 1); Vector3 o0 = new((float)Math.Cos(a0), 0, (float)Math.Sin(a0)), o1 = new((float)Math.Cos(a1), 0, (float)Math.Sin(a1));
            void Column(List<(double Lo, double Hi, bool)> holes, double from, bool inner)
            {
                double y = from;
                foreach (var (lo, hi, _) in holes.Append((t.Ceil, t.Ceil, false)))
                {
                    int rows = Math.Max(1, (int)M.Round((lo - y) / 1.6));
                    for (int k = 0; lo > y && k < rows; k++)
                    {
                        double ya = y + (lo - y) * k / rows, yb = y + (lo - y) * (k + 1) / rows; var ys = new[] { ya, ya, yb, yb };
                        if (inner) Face(new[] { a0, a1, a1, a0 }, new[] { In, In, In, In }, ys, new[] { -o0, -o1, -o1, -o0 }, true); else Face(new[] { a1, a0, a0, a1 }, new[] { Out, Out, Out, Out }, ys, new[] { o1, o0, o0, o1 }, true);
                    }
                    y = Math.Max(y, hi);
                }
            }
            Column(holesIn[j], 0, true); Column(holesOut[j], -2, false);
            // the sides of the window slots
            foreach (var h in holesIn[j])
            {
                if (!h.Window) continue;
                Vector3[] Four(Vector3 v) => new[] { v, v, v, v };
                Face(new[] { a0, a0, a1, a1 }, new[] { In, Out, Out, In }, new[] { h.Lo, h.Lo, h.Lo, h.Lo }, Four(Vector3.UnitY), true);
                Face(new[] { a1, a1, a0, a0 }, new[] { In, Out, Out, In }, new[] { h.Hi, h.Hi, h.Hi, h.Hi }, Four(-Vector3.UnitY), true);
                if (!holesIn[(j + Seg - 1) % Seg].Contains(h)) Face(new[] { a0, a0, a0, a0 }, new[] { In, In, Out, Out }, new[] { h.Lo, h.Hi, h.Hi, h.Lo }, Four(new((float)-Math.Sin(a0), 0, (float)Math.Cos(a0))), false);
                if (!holesIn[(j + 1) % Seg].Contains(h)) Face(new[] { a1, a1, a1, a1 }, new[] { Out, Out, In, In }, new[] { h.Lo, h.Hi, h.Hi, h.Lo }, Four(new((float)Math.Sin(a1), 0, (float)-Math.Cos(a1))), false);
            }
        }
        // pointed wooden roof with a rim, a ring closing it from below, and the stone cap it stands on
        double rr = Out + .9, rh = Out * .75; const double Rim = .38; float around = (float)Math.Max(1, M.Round(Math.PI * 2 * rr / 2.6));
        void Wood(double cy, double top, double h, float up) { var b = new GeoBuf(); GeoSet.Cylinder(b, GeoSet.Xf(t.X, cy, t.Z), top, rr, h, 32, true); for (int i = 0; i < b.Uv.Count; i++) b.Uv[i] *= new Vector2(around, up); Join(RoofWood, b); }
        Wood(t.Ceil + rh / 2 - .05, 0, rh, (float)(M.Hypot(rr, rh) / 2.6)); Wood(t.Ceil - Rim / 2 - .05, rr, Rim, (float)(Rim / 2.6));
        for (int i = 0; i < 32; i++)
        {
            (double, double, double) P(int k, double r, double y) => (t.X + Math.Cos(k / 32.0 * Math.PI * 2) * r, y, t.Z + Math.Sin(k / 32.0 * Math.PI * 2) * r);
            Piece(RoofWood, p => new((float)(p.X - t.X) / 2.6f, (float)(p.Z - t.Z) / 2.6f), P(i, Out - .05, t.Ceil - Rim - .05), P(i, rr, t.Ceil - Rim - .05), P(i + 1, rr, t.Ceil - Rim - .05), P(i + 1, Out - .05, t.Ceil - Rim - .05));
            Piece(Stone, p => new((float)(p.X - t.X) / 3.2f, (float)(p.Z - t.Z) / 3.2f), (t.X, t.Ceil + .02, t.Z), P(i + 1, Out, t.Ceil + .02), P(i, Out, t.Ceil + .02));
        }
        foreach (var w in t.Windows) foreach (double off in new[] { -.45, 0, .45 })
            {
                double c = Math.Cos(w.A), s = Math.Sin(w.A), x = t.X + c * (In + Out) / 2 - s * off, z = t.Z + s * (In + Out) / 2 + c * off;
                GeoSet.Box(Geo.At("iron", x, z), GeoSet.Xf(x, (w.Y0 + w.Y1) / 2, z), .09, w.Y1 - w.Y0 + .04, .09);
            }
    }
    void Join(string key, GeoBuf g)
    {
        // cut into the same map squares as everything else would lose the round shape's shared corners; it is small enough to stay whole
        var b = Geo.At(key, g.Pos.Average(p => p.X), g.Pos.Average(p => p.Z)); int at = b.Pos.Count;
        for (int i = 0; i < g.Pos.Count; i++) b.Vert(g.Pos[i], g.Nrm[i], g.Uv[i]);
        for (int i = 0; i < g.Idx.Count; i += 3) b.Tri(at + g.Idx[i], at + g.Idx[i + 1], at + g.Idx[i + 2]);
    }

    void Bridges()
    {
        const double T = .45;
        foreach (var b in L.Bridges)
        {
            bool ax = b.X1 - b.X0 > b.Z1 - b.Z0; double y = b.Y;
            if (ax) { Slab(Stone, b.X0, y - 1.2, b.Z0 - T, b.X1, y, b.Z0); Slab(Stone, b.X0, y - 1.2, b.Z1, b.X1, y, b.Z1 + T); }
            else { Slab(Stone, b.X0 - T, y - 1.2, b.Z0, b.X0, y, b.Z1); Slab(Stone, b.X1, y - 1.2, b.Z0, b.X1 + T, y, b.Z1); }
            Slab(Stone, b.X0, y - 1.2, b.Z0, b.X1, y - .05, b.Z1);
            int n = Math.Max(1, (int)M.Round((ax ? b.X1 - b.X0 : b.Z1 - b.Z0) / 9));
            for (int k = 1; k <= n; k++)
            {
                double f = k / (n + 1.0), px = ax ? b.X0 + (b.X1 - b.X0) * f : (b.X0 + b.X1) / 2, pz = ax ? (b.Z0 + b.Z1) / 2 : b.Z0 + (b.Z1 - b.Z0) * f;
                Slab(Stone, px - 1.1, -2, pz - 1.1, px + 1.1, y - 1.14, pz + 1.1);
            }
        }
        foreach (var s in L.TowerStubs()) Doorway(s);
    }
    /// <summary>Stone frame round a tower door, and what joins it to the bridge or room outside.</summary>
    void Doorway(DoorStub s)
    {
        const double Jamb = 1.25, Curb = .45; var d = s.D; int g = d.Sgn; double c = d.AlongX ? s.T.X : s.T.Z, cc = d.AlongX ? s.T.Z : s.T.X, w0 = s.Line - d.Half, w1 = s.Line + d.Half, y = s.Floor, top = d.Y1;
        void B(double a0, double a1, double c0, double c1, double y0, double y1) { if (d.AlongX) Slab(Stone, a0, y0, c0, a1, y1, c1); else Slab(Stone, c0, y0, a0, c1, y1, a1); }
        void Span(double a, double b, double c0, double c1, double y0, double y1) => B(Math.Min(a, b), Math.Max(a, b), c0, c1, y0, y1);
        double Chord(double r, double off) { off = Math.Min(r - .5, off); return Math.Sqrt(r * r - off * off); }
        double Far(double pad) => Math.Max(Math.Abs(w0 - pad - cc), Math.Abs(w1 + pad - cc));
        double inner = c + g * Math.Max(Tower.R * .55, Chord(Tower.R, Far(.46)) - .35), outer = c + g * Math.Min(Tower.Rout + .45, Math.Max(Chord(Tower.Rout, Math.Min(Math.Abs(w0 - cc), Math.Abs(w1 - cc))) + .32, Chord(Tower.Rout, Far(Jamb)) + .65));
        bool bridge = s.Kind == StubKind.Bridge, tunnel = s.Kind == StubKind.Tunnel; var r = s.Next; double edge = 0;
        if (bridge) { edge = d.AlongX ? (g > 0 ? r!.X : r!.X + r.W) * Cs : (g > 0 ? r!.Z : r!.Z + r.H) * Cs; if ((edge - outer) * g < 0) outer = edge; }
        if (tunnel && s.A1 != s.A0 && (s.A1 - outer) * g < 0) outer = s.A1;
        Span(inner, outer, w0 - Jamb, w1 + Jamb, tunnel ? Math.Min(-2, y - 1.2) : y - 1.2, y - .015);
        Span(inner, outer, w0 - Jamb, w0, y - .015, top); Span(inner, outer, w1, w1 + Jamb, y - .015, top); Span(inner, outer, w0 - Jamb, w1 + Jamb, top, top + .85);
        if (bridge && (edge - outer) * g > .01)
        {
            double b0 = s.Line - Cs / 2, b1 = s.Line + Cs / 2;
            Span(outer, edge, b0, b1, y - 1.2, y - .015); Span(outer, edge, b0 - Curb, b0, y - 1.2, y); Span(outer, edge, b1, b1 + Curb, y - 1.2, y);
        }
        if (!tunnel) return;
        if (s.W0 > w0 + .02) Span(outer - g * .45, outer, w0, s.W0, y - .015, top);
        if (s.W1 < w1 - .02) Span(outer - g * .45, outer, s.W1, w1, y - .015, top);
        if ((s.A1 - outer) * g > .01)
        {
            Span(outer, s.A1, s.W0 - .6, s.W1 + .6, Math.Min(-2, y - .8), y - .02); Span(outer, s.A1, s.W0 - .6, s.W0, y - .02, top);
            Span(outer, s.A1, s.W1, s.W1 + .6, y - .02, top); Span(outer, s.A1, s.W0 - .6, s.W1 + .6, top, top + .5);
        }
        // the wall of the room outside, closed round the opening
        double a = s.A1 - g * .04, r0 = (d.AlongX ? r!.Z : r!.X) * Cs, r1 = r0 + (d.AlongX ? r.H : r.W) * Cs;
        Span(a, a - g * .3, r0, s.W0 - .6, y - .02, r.Ceil); Span(a, a - g * .3, s.W1 + .6, r1, y - .02, r.Ceil); Span(a, a - g * .3, s.W0 - .6, s.W1 + .6, top + .5, r.Ceil);
    }

    /// <summary>A square iron bar twisted round its own length.</summary>
    void Twisted(double x, double y, double z, double len, double turns, int lie = 0)
    {
        const double H = .017; int rows = Math.Max(4, (int)M.Round(len * 6)); var b = Geo.At(Bars, x, z);
        for (int f = 0; f < 4; f++)
        {
            int at = b.Pos.Count;
            for (int j = 0; j <= rows; j++)
            {
                double q = (double)j / rows, a = q * turns * Math.PI * 2 + f * Math.PI / 2, c = Math.Cos(a), s = Math.Sin(a), h = (q - .5) * len;
                Vector3 Put(double px, double py, double pz) => lie == 0 ? new((float)px, (float)py, (float)pz) : lie == 1 ? new((float)px, (float)-pz, (float)py) : new((float)-py, (float)px, (float)pz);
                for (int k = 0; k < 2; k++) { double e = k == 0 ? H : -H; b.Vert(Put(H * c - e * s, h, H * s + e * c) + new Vector3((float)x, (float)y, (float)z), Put(c, 0, s), new(k, (float)q)); }
            }
            for (int j = 0; j < rows; j++) { int i = at + j * 2; b.Tri(i, i + 1, i + 3); b.Tri(i, i + 3, i + 2); }
        }
    }
    /// <summary>Black wrought iron: twisted bars with collars and knobs, rails, and a row of scrolls along the top.</summary>
    void Cage(Box c)
    {
        const double Gap = .42; bool ax = c.MaxX - c.MinX >= c.MaxZ - c.MinZ; double mx = (c.MinX + c.MaxX) / 2, mz = (c.MinZ + c.MaxZ) / 2;
        void Rod(double x0, double y0, double z0, double x1, double y1, double z1) => GeoSet.Box(Geo.At(Bars, (x0 + x1) / 2, (z0 + z1) / 2), GeoSet.Xf((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.Max(.05, x1 - x0), Math.Max(.04, y1 - y0), Math.Max(.05, z1 - z0));
        if (c.Roof)
        {
            double y = c.MinY + .05;
            if (ax) { for (double x = c.MinX + .1; x <= c.MaxX; x += Gap) Twisted(x, y, mz, c.MaxZ - c.MinZ, 2, 1); foreach (double z in new[] { c.MinZ + .05, mz, c.MaxZ - .05 }) Rod(c.MinX, y - .03, z - .035, c.MaxX, y + .03, z + .035); }
            else { for (double z = c.MinZ + .1; z <= c.MaxZ; z += Gap) Twisted(mx, y, z, c.MaxX - c.MinX, 2, 2); foreach (double x in new[] { c.MinX + .05, mx, c.MaxX - .05 }) Rod(x - .035, y - .03, c.MinZ, x + .035, y + .03, c.MaxZ); }
            return;
        }
        double y0 = c.MinY + .1, y1 = c.MaxY, h = y1 - y0, a0 = ax ? c.MinX : c.MinZ, a1 = ax ? c.MaxX : c.MaxZ, band = y1 - .45;
        (double X, double Z) At(double a) => ax ? (a, mz) : (mx, a);
        for (double a = a0 + .1; a <= a1; a += Gap)
        {
            var (x, z) = At(a); var b = Geo.At(Bars, x, z);
            Twisted(x, y0 + h / 2, z, h, Math.Max(2, M.Round(h * 1.5)));
            foreach (double y in new[] { y0 + .25, band - .08 }) GeoSet.Box(b, GeoSet.Xf(x, y, z), .062, .05, .062);
            foreach (double y in new[] { y0 + .04, band, y1 - .04 }) GeoSet.Ball(b, GeoSet.Xf(x, y, z), .024, 5, 4);
            if (a + Gap > a1 + .01) continue;
            const double R = Gap / 4;
            foreach (int s in new[] { -1, 1 }) { var (sx, sz) = At(a + Gap / 2 + s * R); GeoSet.Torus(Geo.At(Bars, sx, sz), Matrix4x4.CreateRotationZ((float)(s > 0 ? -Math.PI * .25 : Math.PI * .75)) * Matrix4x4.CreateRotationY(ax ? 0 : MathF.PI / 2) * Matrix4x4.CreateTranslation((float)sx, (float)((band + y1 - .04) / 2), (float)sz), R * .92, .011, 4, 10, Math.PI * 1.5); }
        }
        foreach (double y in new[] { y0 + .04, band, y1 - .04 }) if (ax) Rod(a0, y - .0225, mz - .03, a1, y + .0225, mz + .03); else Rod(mx - .03, y - .0225, a0, mx + .03, y + .0225, a1);
    }

    /// <summary>Earth under the towers and bridges, so you never look down into nothing.</summary>
    void TowerGround()
    {
        const string key = "floor_forest*0.55,0.7,0.5|n"; var all = L.Regions.Where(r => r.Level == 3).ToList(); int x0 = all.Min(r => r.X) - 3, x1 = all.Max(r => r.X + r.W) + 3, z0 = all.Min(r => r.Z) - 3, z1 = all.Max(r => r.Z + r.H) + 3;
        for (int cz = z0; cz < z1; cz++) for (int cx = x0; cx < x1; cx++)
            {
                double mx = (cx + .5) * Cs, mz = (cz + .5) * Cs;
                if (!L.InBounds(cx, cz) || L.Towers.Any(t => M.Hypot(mx - t.X, mz - t.Z) < Tower.R - 1)) continue;
                if (!L.IsSolid(cx, cz) && L.RegionOf[L.Idx(cx, cz)] is { } r && (r.Level != 3 || !r.NoWalls && L.FloorY[L.Idx(cx, cz)] < 1)) continue;
                Grid(key, cx * Cs, -.03, (cz + 1) * Cs, Cs, 0, 0, 0, -Cs, 1, 1, Vector3.UnitY, U.Flat); var b = Geo.At(key, mx, mz);
                while (b.Col.Count < b.Pos.Count) { var p = b.Pos[b.Col.Count]; float n = (MathF.Sin(p.X * .11f + p.Z * .07f) + MathF.Sin(p.X * .031f - p.Z * .053f)) * .25f + .5f; b.Col.Add(new(.55f + n * .2f, .62f + n * .2f, .5f + n * .15f)); }
            }
    }

    /// <summary>The Moon Throne room from outside: stone walls down to the ground and a pitched wooden roof.</summary>
    void ExitHouse(ExitHouse h)
    {
        static Vector2 Uw(Vector3 p) => new(p.X / 3.2f, p.Y / 3.2f); static Vector2 Side(Vector3 p) => new(p.Z / 3.2f, p.Y / 3.2f);
        static Vector2 Gable(Vector3 p) => new(p.X / 2.2f, p.Y / 2.2f); static Vector2 Edge(Vector3 p) => new(p.Z / 2.2f, p.Y / 2.2f);
        double xw = h.Xw, xe = h.Xe, zn = h.Zn, zs = h.Zs, yt = h.Yt; const double Yb = -2; var c = L.Regions.First(r => r.Id == "tw_exit_corr"); double c0 = c.X * Cs, c1 = (c.X + c.W) * Cs, c2 = (c.Z + c.H) * Cs, f = c.Floor - .02;
        void North(double x0, double x1, double y0, double y1) => Piece(Stone, Uw, (x1, y0, zn), (x0, y0, zn), (x0, y1, zn), (x1, y1, zn));
        var gate = L.Stages[3].Gate; double g0 = gate.X - Cs / 2, g1 = gate.X + Cs / 2, door = gate.Y + 5.2, low = gate.Y - .02, zi = zn + .07; North(xw, g0, Yb, yt); North(g1, xe, Yb, yt); North(g0, g1, door, yt); North(g0, g1, Yb, low);
        // the doorway itself, and the wall over the gate seen from inside
        var room = L.Regions.First(r => r.Level == 3 && r.Id == "exit_room"); static Vector2 Flat(Vector3 p) => new(p.X / 3.2f, p.Z / 3.2f);
        Piece("wall_" + room.Theme, Uw, (g0, door, zi), (g1, door, zi), (g1, room.Ceil, zi), (g0, room.Ceil, zi));
        Piece(Stone, Side, (g0, low, zi), (g0, low, zn), (g0, door, zn), (g0, door, zi)); Piece(Stone, Side, (g1, low, zn), (g1, low, zi), (g1, door, zi), (g1, door, zn));
        Piece(Stone, Flat, (g0, door, zn), (g1, door, zn), (g1, door, zi), (g0, door, zi)); Piece(Stone, Flat, (g0, low, zi), (g1, low, zi), (g1, low, zn), (g0, low, zn));
        Piece(Stone, Side, (xw, Yb, zn), (xw, Yb, zs), (xw, yt, zs), (xw, yt, zn)); Piece(Stone, Side, (xe, Yb, zs), (xe, Yb, zn), (xe, yt, zn), (xe, yt, zs));
        void South(double x0, double x1, double y0, double y1) => Piece(Stone, Uw, (x0, y0, zs), (x1, y0, zs), (x1, y1, zs), (x0, y1, zs));
        South(xw, c0, Yb, yt); South(c1, xe, Yb, yt); South(c0, c1, c.Ceil, yt); South(c0, c1, Yb, f);
        Slab(Stone, c0 - .65, Yb, zs, c1 + .65, f, c2); Slab(Stone, c0 - .65, f, zs, c0 - .02, c.Ceil + .5, c2); Slab(Stone, c1 + .02, f, zs, c1 + .65, c.Ceil + .5, c2); Slab(Stone, c0 - .65, c.Ceil + .04, zs, c1 + .65, c.Ceil + .5, c2);
        const double Rt = .34; double xm = h.Xm, e = h.Eave, r = h.Ridge, eb = e - Rt, rb = r - Rt, n = h.Rn, s = h.Rs, slope = M.Hypot(h.Run + .9, r - e);
        foreach (int side in new[] { -1, 1 })
        {
            double x = side < 0 ? h.Rx0 : h.Rx1; Vector2 Roof(Vector3 p) => new(p.Z / 2.2f, (float)(Math.Abs(p.X - x) / Math.Abs(xm - x) * slope / 2.2));
            void Two(Func<Vector3, Vector2> uv, params (double, double, double)[] p) { if (side > 0) Array.Reverse(p); Piece(Planks, uv, p); }
            Two(Roof, (x, e, n), (x, e, s), (xm, r, s), (xm, r, n)); Two(Roof, (x, eb, s), (x, eb, n), (xm, rb, n), (xm, rb, s)); Two(Edge, (x, eb, n), (x, eb, s), (x, e, s), (x, e, n));
            Two(Gable, (xm, rb, n), (x, eb, n), (x, e, n), (xm, r, n)); Two(Gable, (x, eb, s), (xm, rb, s), (xm, r, s), (x, e, s));
        }
        Piece(Planks, Gable, (xe, yt, zn), (xw, yt, zn), (xm, rb + .04, zn)); Piece(Planks, Gable, (xw, yt, zs), (xe, yt, zs), (xm, rb + .04, zs));
        Slab(Planks, xw, yt - .35, zn - .36, xe, yt, zn - .01, 2.2f); Slab(Planks, xw, yt - .35, zs + .01, xe, yt, zs + .36, 2.2f);
    }

    /// <summary>The golden gates out of the towers (3) and Heaven (4): what stands still, and the two halves, each drawn round its own hinge.</summary>
    public readonly Dictionary<int, (GeoSet Frame, GeoSet West, GeoSet East)> Golden = new() { [3] = (new(), new(), new()), [4] = (new(), new(), new()) };
    /// <summary>The ornate golden double gate out of the Moon Throne room, or Heaven's huge one.</summary>
    void GoldenGate(Gate of)
    {
        bool huge = of.Level == 4; var (still, west, east) = Golden[of.Level];
        const double W = Cs / 2 - .06; double H = huge ? 11 : 4.5, Bar = huge ? .14 : .08, Low = H * .2, Mid = H * .55, P = huge ? 1.3 : .55, tall = huge ? 15 : 5.2, lintel = huge ? 1.4 : .6, crest = huge ? 1.6 : 0; double ex = of.X, ey = of.Y, ez = DoorZ(of);
        var frame = still.At(Gold, ex, ez); double Top(double x) => H + crest * Math.Sin(Math.Min(1, x / W) * Math.PI / 2);
        foreach (int side in new[] { -1, 1 })
        {
            var set = side < 0 ? west : east; int s = -side; var g = set.At(Gold, 0, 0);
            Matrix4x4 At(double x, double y, double rx = 0, double rz = 0) => GeoSet.Xf(x, y, 0, rx, 0, rz);
            void Rail(double y, double t, double d) => GeoSet.Box(g, At(s * W / 2, y), W, Bar * t, Bar * d);
            Rail(.15, 2, 1.65); Rail(H, 2, 1.65); Rail(Mid, 1.6, 1.45); Rail(Low, 1.6, 1.45);
            GeoSet.Box(g, At(0, H / 2), Bar * 2.4, H, Bar * 2.4); GeoSet.Box(g, At(s * W, (H + crest) / 2), Bar * 2, H + crest, Bar * 2.1);
            // the top of the huge gate sweeps up towards the middle
            for (int k = 0; huge && k < 10; k++) { double xa = W * k / 10, xb = W * (k + 1) / 10, ya = Top(xa), yb = Top(xb); GeoSet.Box(g, At(s * (xa + xb) / 2, (ya + yb) / 2, 0, s * Math.Atan2(yb - ya, xb - xa)), M.Hypot(xb - xa, yb - ya) + Bar, Bar * 1.8, Bar * 1.8); }
            foreach (double y in new[] { .15, Low, Mid, H }) foreach (double x in new[] { 0, s * W }) GeoSet.Ball(g, At(x, y), Bar * 1.7, 10, 8);
            int N = huge ? 7 : 6; double Bay = W / N;
            for (int k = 1; k < N; k++)
            {
                double x = s * W * k / N, top = Top(W * k / N);
                GeoSet.Cylinder(g, At(x, top / 2), Bar * .55, Bar * .55, top, 6); GeoSet.Torus(g, At(x, H * .38, Math.PI / 2), Bar * .9, Bar * .3, 6, 10, Math.PI * 2);
                GeoSet.Ball(g, At(x, top + Bar * 1.1), Bar * 1.1, 8, 6); GeoSet.Cylinder(g, At(x, top + Bar * 4.5), 0, Bar * 1.3, Bar * 6, 6);
                foreach (int c in new[] { -1, 1 }) GeoSet.Torus(g, At(x + c * Bar * 1.3, top + Bar * 2), Bar * 1.3, Bar * .38, 6, 10, Math.PI);
            }
            for (int k = 0; k < N; k++)
            {
                double x = s * Bay * (k + .5), rr = Math.Min(Bay, Low - .15) * .36, cr = Bay * .26, cy = Mid + (H - Mid) * .22;
                GeoSet.Torus(g, At(x, (.15 + Low) / 2), rr, Bar * .35, 6, 14, Math.PI * 2); GeoSet.Ball(g, At(x, (.15 + Low) / 2), rr * .35, 8, 6);
                foreach (int c in new[] { -1, 1 }) GeoSet.Torus(g, At(x, cy + c * cr * 1.05, 0, c > 0 ? 0 : Math.PI), cr, Bar * .35, 6, 12, Math.PI);
            }
            // a sunburst with a shining blue jewel and four rubies; the huge gate has two
            Sun(Mid + (H - Mid) * .62, Math.Min(W * .2, (H - Mid) * .2)); if (huge) Sun(H * .37, W * .22);
            void Sun(double sy, double R)
            {
                double sx = s * W / 2;
                GeoSet.Torus(g, At(sx, sy), R, Bar * .55, 8, 24, Math.PI * 2); GeoSet.Torus(g, At(sx, sy), R * .55, Bar * .4, 8, 18, Math.PI * 2);
                for (int k = 0; k < 16; k++) { double a = k / 16.0 * Math.PI * 2, r0 = R * .55, r1 = R * (k % 2 == 1 ? 1.35 : 1.6); GeoSet.Box(g, At(sx + Math.Sin(a) * (r0 + r1) / 2, sy + Math.Cos(a) * (r0 + r1) / 2, 0, -a), Bar * .55, r1 - r0, Bar * .55); }
                GeoSet.Ball(set.At("jewel|n", 0, 0), At(sx, sy), R * .32, 8, 6);
                for (int k = 0; k < 4; k++) { double a = (k + .5) * Math.PI / 2; GeoSet.Ball(set.At("ruby|n", 0, 0), At(sx + Math.Sin(a) * R, sy + Math.Cos(a) * R), R * .1, 6, 4); }
            }
            GeoSet.Box(frame, GeoSet.Xf(ex + side * (Cs / 2 + P / 2), ey + (tall - lintel) / 2, ez), P, tall - lintel, P * 1.4);
        }
        GeoSet.Box(frame, GeoSet.Xf(ex, ey + tall - lintel / 2, ez), Cs + P * 2, lintel, P * 1.46); if (huge) GateFrame(frame, ex, ey, ez);
    }
}
