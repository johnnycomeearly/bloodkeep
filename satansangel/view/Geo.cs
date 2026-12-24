using System;
using System.Collections.Generic;
using System.Numerics;
namespace Bloodkeep;

/// <summary>A pile of triangles that share one material.</summary>
public sealed class GeoBuf
{
    public readonly List<Vector3> Pos = new(), Nrm = new(), Col = new(); public readonly List<Vector2> Uv = new(); public readonly List<int> Idx = new();
    public int Vert(Vector3 p, Vector3 n, Vector2 uv) { Pos.Add(p); Nrm.Add(n); Uv.Add(uv); return Pos.Count - 1; }
    public void Tri(int a, int b, int c) { Idx.Add(a); Idx.Add(b); Idx.Add(c); }
    /// <summary>Works out which way every corner faces, blended over the triangles around it.</summary>
    public void Smooth()
    {
        for (int t = 0; t < Idx.Count; t += 3)
        {
            int a = Idx[t], b = Idx[t + 1], c = Idx[t + 2]; var n = Vector3.Cross(Pos[b] - Pos[a], Pos[c] - Pos[a]);
            Nrm[a] += n; Nrm[b] += n; Nrm[c] += n;
        }
        for (int i = 0; i < Nrm.Count; i++) Nrm[i] = Nrm[i].LengthSquared() > 0 ? Vector3.Normalize(Nrm[i]) : Vector3.UnitY;
    }
}

/// <summary>
/// Builds the basic shapes (boxes, cylinders, balls...) with the same corners and texture placement as the browser game.
/// Pieces are grouped by material and by 24 m squares of the map, so whatever is out of view is skipped cheaply.
/// Material names: texture[*r,g,b][!]; "!" = throws no shadow.
/// </summary>
public sealed class GeoSet
{
    const double Chunk = 36;
    public readonly Dictionary<(string Mat, int Cx, int Cz), GeoBuf> Bufs = new();
    public GeoBuf At(string mat, double x, double z)
    {
        var k = (mat, M.Fl(x / Chunk), M.Fl(z / Chunk));
        if (!Bufs.TryGetValue(k, out var b)) Bufs[k] = b = new();
        return b;
    }
    /// <summary>Place + turn, like the browser game's position and rotation (x, y, z order).</summary>
    public static Matrix4x4 Xf(double x, double y, double z, double rx = 0, double ry = 0, double rz = 0) =>
        Matrix4x4.CreateRotationZ((float)rz) * Matrix4x4.CreateRotationY((float)ry) * Matrix4x4.CreateRotationX((float)rx) * Matrix4x4.CreateTranslation((float)x, (float)y, (float)z);
    /// <summary>Turns "straight up" into the given direction.</summary>
    public static Matrix4x4 Aim(Vector3 dir, Vector3 at)
    {
        dir = Vector3.Normalize(dir);
        var c = Vector3.Cross(Vector3.UnitY, dir); float w = 1 + dir.Y;
        var q = w < 1e-6f ? new Quaternion(1, 0, 0, 0) : Quaternion.Normalize(new Quaternion(c, w));
        return Matrix4x4.CreateFromQuaternion(q) * Matrix4x4.CreateTranslation(at);
    }

    delegate (Vector3 P, Vector3 N, Vector2 Uv) Fn(int i, int j);
    static void Sheet(GeoBuf b, in Matrix4x4 m, int nu, int nv, Fn f, bool skipFirst = false, bool skipLast = false)
    {
        int at = b.Pos.Count; Matrix4x4.Invert(m, out var inv); var nm = Matrix4x4.Transpose(inv);
        for (int j = 0; j <= nv; j++) for (int i = 0; i <= nu; i++) { var (p, n, uv) = f(i, j); b.Vert(Vector3.Transform(p, m), Vector3.Normalize(Vector3.TransformNormal(n, nm)), uv); }
        for (int j = 0; j < nv; j++) for (int i = 0; i < nu; i++)
            {
                int a = at + j * (nu + 1) + i, c = a + nu + 1;
                if (!(skipFirst && j == 0)) b.Tri(a, c, a + 1);
                if (!(skipLast && j == nv - 1)) b.Tri(c, c + 1, a + 1);
            }
    }

    /// <summary>Box with one picture per side; uv can replace the texture placement (position in the box, side facing) -> uv.</summary>
    public static void Box(GeoBuf b, Matrix4x4 m, double w, double h, double d, Func<Vector3, Vector3, Vector2, Vector2>? uv = null, int sx = 1, int sz = 1, bool bottom = true)
    {
        float W = (float)w / 2, H = (float)h / 2, D = (float)d / 2;
        void Side(int nu, int nv, Vector3 n, Vector3 u, Vector3 v) => Sheet(b, m, nu, nv, (i, j) =>
        {
            float a = (float)i / nu, c = (float)j / nv; var p = n * new Vector3(W, H, D) + u * (a * 2 - 1) + v * (c * 2 - 1);
            var t = new Vector2(a, 1 - c);
            return (p, n, uv == null ? t : uv(p, n, t));
        });
        Side(sz, 1, Vector3.UnitX, new(0, 0, -D), new(0, -H, 0));
        Side(sz, 1, -Vector3.UnitX, new(0, 0, D), new(0, -H, 0));
        Side(sx, sz, Vector3.UnitY, new(W, 0, 0), new(0, 0, D));
        if (bottom) Side(sx, sz, -Vector3.UnitY, new(W, 0, 0), new(0, 0, -D));
        Side(sx, 1, Vector3.UnitZ, new(W, 0, 0), new(0, -H, 0));
        Side(sx, 1, -Vector3.UnitZ, new(-W, 0, 0), new(0, -H, 0));
    }
    public static void Cylinder(GeoBuf b, Matrix4x4 m, double rTop, double rBot, double h, int seg, bool open = false, bool flat = false)
    {
        float rt = (float)rTop, rb = (float)rBot, H = (float)h, slope = (rb - rt) / H;
        Vector3 Dir(double t) => new((float)Math.Sin(t * Math.PI * 2), 0, (float)Math.Cos(t * Math.PI * 2));
        if (flat) for (int s = 0; s < seg; s++)
            {
                int s0 = s; var n = Vector3.Normalize(Dir((s + .5) / seg) with { Y = slope * (float)Math.Cos(Math.PI / seg) });
                Sheet(b, m, 1, 1, (i, j) => (Dir((double)(s0 + i) / seg) * (j == 0 ? rt : rb) + new Vector3(0, H / 2 - j * H, 0), n, new((float)(s0 + i) / seg, 1 - j)), rt == 0, rb == 0);
            }
        else Sheet(b, m, seg, 1, (i, j) => { var d = Dir((double)i / seg); return (d * (j == 0 ? rt : rb) + new Vector3(0, H / 2 - j * H, 0), Vector3.Normalize(d with { Y = slope }), new((float)i / seg, 1 - j)); }, rt == 0, rb == 0);
        if (open) return;
        for (int e = 0; e < 2; e++)
        {
            float r = e == 0 ? rt : rb, sg = e == 0 ? 1 : -1; if (r <= 0) continue;
            var n = Vector3.Normalize(Vector3.TransformNormal(new(0, sg, 0), m)); int at = b.Vert(Vector3.Transform(new Vector3(0, sg * H / 2, 0), m), n, new(.5f, .5f));
            for (int i = 0; i <= seg; i++) { var d = Dir((double)i / seg); b.Vert(Vector3.Transform(d * r + new Vector3(0, sg * H / 2, 0), m), n, new(d.Z * .5f + .5f, d.X * .5f * sg + .5f)); }
            for (int i = 1; i <= seg; i++) if (e == 0) b.Tri(at + i, at + i + 1, at); else b.Tri(at + i + 1, at + i, at);
        }
    }
    public static void Ball(GeoBuf b, Matrix4x4 m, double r, int ws, int hs) => Sheet(b, m, ws, hs, (i, j) =>
    {
        double u = (double)i / ws, v = (double)j / hs, a = u * Math.PI * 2, t = v * Math.PI;
        var n = new Vector3((float)(-Math.Cos(a) * Math.Sin(t)), (float)Math.Cos(t), (float)(Math.Sin(a) * Math.Sin(t)));
        return (n * (float)r, n, new((float)u, (float)(1 - v)));
    }, true, true);
    /// <summary>The upper half of a ball.</summary>
    public static void Dome(GeoBuf b, Matrix4x4 m, double r, int ws, int hs) => Sheet(b, m, ws, hs, (i, j) =>
    {
        double u = (double)i / ws, v = (double)j / hs, a = u * Math.PI * 2, t = v * Math.PI / 2;
        var n = new Vector3((float)(-Math.Cos(a) * Math.Sin(t)), (float)Math.Cos(t), (float)(Math.Sin(a) * Math.Sin(t)));
        return (n * (float)r, n, new((float)u, (float)(1 - v)));
    }, true);
    public static void Torus(GeoBuf b, Matrix4x4 m, double r, double tube, int rs, int ts, double arc) => Sheet(b, m, ts, rs, (i, j) =>
    {
        // rows run the other way round so the outside faces out
        double u = (double)i / ts * arc, v = (1 - (double)j / rs) * Math.PI * 2;
        var c = new Vector3((float)(r * Math.Cos(u)), (float)(r * Math.Sin(u)), 0);
        var p = new Vector3((float)((r + tube * Math.Cos(v)) * Math.Cos(u)), (float)((r + tube * Math.Cos(v)) * Math.Sin(u)), (float)(tube * Math.Sin(v)));
        return (p, Vector3.Normalize(p - c), new((float)i / ts, (float)j / rs));
    });
}

/// <summary>The smooth random hills used for the land outside.</summary>
public static class Noise
{
    static double Hash(int x, int y)
    {
        unchecked
        {
            int n = x * 374761393 ^ y * 668265263;
            n = (n ^ (int)((uint)n >> 13)) * 1274126177;
            return (uint)(n ^ (int)((uint)n >> 16)) / 4294967296.0;
        }
    }
    public static double At(double x, double y)
    {
        int xi = M.Fl(x), yi = M.Fl(y); double xf = x - xi, yf = y - yi, ux = xf * xf * (3 - 2 * xf), uy = yf * yf * (3 - 2 * yf);
        double a = Hash(xi, yi), b = Hash(xi + 1, yi), c = Hash(xi, yi + 1), d = Hash(xi + 1, yi + 1);
        return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }
    public static double Fbm(double x, double y, int oct) { double s = 0, a = .5, f = 1; for (int i = 0; i < oct; i++) { s += a * At(x * f, y * f); f *= 2.05; a *= .5; } return s; }
    public static double Ridge(double x, double y, int oct) { double s = 0, a = .55, f = 1; for (int i = 0; i < oct; i++) { double n = 1 - Math.Abs(At(x * f, y * f) * 2 - 1); s += a * n * n; f *= 2.1; a *= .48; } return s; }
}
