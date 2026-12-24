using System;
using System.Linq;
using System.Numerics;
namespace Bloodkeep;

/// <summary>Turns the floor plan into walls, floors, ceilings, roofs, walkways and rubble (same shapes as the browser game).</summary>
public sealed partial class LevelMesh
{
    const double Cs = Level.Cell, Uv = 3.2;
    public readonly GeoSet Geo = new();
    readonly Level L; public readonly ForestPlan Woods;
    enum U { Wall, Flat, Face, Cap }

    public LevelMesh(Level level)
    {
        L = level; Woods = new ForestPlan(L);
        SolidMass();
        for (int cz = 0; cz < L.Size; cz++) for (int cx = 0; cx < L.Size; cx++) if (!L.IsSolid(cx, cz)) Cell(cx, cz);
        for (int i = 0; i < L.Catwalks.Count; i++) Walkway(L.Catwalks[i], (i % 13 + 1) * .004);
        foreach (var o in L.Obstacles) Obstacle(o);
        Towers(); Heaven(); FleshFrame(L.Stages[5].Gate); AmongTheTrees(Woods); Gatehouses(); Woods.Grow();
    }

    /// <summary>Things made of cloud or gold belong to Heaven, which is not drawn while you are outside it.</summary>
    public static bool OfHeaven(string mat) => mat.Split('*', '|')[0] is "floor_cloud" or "wall_cloud" or "ceil_cloud" or "floor_gold" or "wall_gold" or "ceil_gold";

    static Vector2 Tex(U u, double x, double y, double z, Vector3 n) => u switch
    {
        U.Wall => new((float)((x + z) / Uv), (float)(y / Uv)),
        U.Flat => new((float)(x / Uv), (float)(z / Uv)),
        U.Face => new((float)((x * Math.Abs(n.Z) + z * Math.Abs(n.X)) / Uv), (float)(y / Uv)),
        _ => new((float)((x * Math.Abs(n.X) + z * Math.Abs(n.Z)) / Uv), (float)(y / Uv)),
    };
    void Grid(string key, double x, double y, double z, double ux, double uz, double vx, double vy, double vz, int su, int sv, Vector3 n, U uv)
    {
        var b = Geo.At(key, x + (ux * su + vx * sv) * .5, z + (uz * su + vz * sv) * .5); int at = b.Pos.Count;
        for (int j = 0; j <= sv; j++) for (int i = 0; i <= su; i++)
            {
                double px = x + ux * i + vx * j, py = y + vy * j, pz = z + uz * i + vz * j;
                b.Vert(new((float)px, (float)py, (float)pz), n, Tex(uv, px, py, pz, n));
            }
        for (int j = 0; j < sv; j++) for (int i = 0; i < su; i++)
            {
                int a = at + j * (su + 1) + i, d = a + su + 2;
                b.Tri(a, a + 1, d); b.Tri(a, d, d - 1);
            }
    }
    void Quad(string key, (double X, double Y, double Z) p0, (double X, double Y, double Z) p1, (double X, double Y, double Z) p2, (double X, double Y, double Z) p3, Vector3 n, U uv)
    {
        var b = Geo.At(key, (p0.X + p2.X) * .5, (p0.Z + p2.Z) * .5); int at = b.Pos.Count;
        foreach (var p in new[] { p0, p1, p2, p3 }) b.Vert(new((float)p.X, (float)p.Y, (float)p.Z), n, Tex(uv, p.X, p.Y, p.Z, n));
        b.Tri(at, at + 1, at + 2); b.Tri(at, at + 2, at + 3);
    }
    /// <summary>Upright box standing on y.</summary>
    void Block(string key, double cx, double y0, double cz, double w, double h, double d, bool bottom = false)
    {
        double x0 = cx - w * .5, x1 = cx + w * .5, y1 = y0 + h, z0 = cz - d * .5, z1 = cz + d * .5;
        Quad(key, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), Vector3.UnitZ, U.Wall);
        Quad(key, (x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), -Vector3.UnitZ, U.Wall);
        Quad(key, (x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), Vector3.UnitX, U.Wall);
        Quad(key, (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), -Vector3.UnitX, U.Wall);
        Quad(key, (x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), Vector3.UnitY, U.Flat);
        if (bottom) Quad(key, (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), -Vector3.UnitY, U.Flat);
    }

    /// <summary>The solid blocks between rooms: stone tops, and sides wherever they stand above what is next to them.</summary>
    void SolidMass()
    {
        for (int cz = 0; cz < L.Size; cz++) for (int cx = 0; cx < L.Size; cx++)
            {
                int i = L.Idx(cx, cz); if (float.IsNaN(L.MassTop[i])) continue;
                double top = L.MassTop[i] + .03, ground = L.MassTheme[i] == "gold" ? L.MassBase[i] - 4 : Math.Min(-2, L.MassBase[i] - 4); string key = "wall_" + L.MassTheme[i];
                Grid(key, cx * Cs, top, cz * Cs, 0, Cs, Cs, 0, 0, 1, 1, Vector3.UnitY, U.Flat);
                foreach (var (dx, dz) in Level.Dirs)
                {
                    int nx = cx + dx, nz = cz + dz; double y0;
                    if (!L.InBounds(nx, nz)) y0 = ground;
                    else if (L.IsSolid(nx, nz)) { float t = L.MassTop[L.Idx(nx, nz)]; y0 = float.IsNaN(t) ? ground : t + .03; }
                    else y0 = L.WallTopAt(nx, nz);
                    double h = top - y0; if (h < .05) continue;
                    var (sx, sz, ux, uz) = Edge(nx, nz, -dx, -dz, 1);
                    int seg = Math.Max(1, (int)Math.Ceiling(h / 4));
                    Grid(key, sx, y0, sz, ux, uz, 0, h / seg, 0, 1, seg, new(dx, 0, dz), U.Face);
                }
            }
    }
    /// <summary>Start corner and step along the edge of a cell towards (dx, dz), for a face looking back into the cell.</summary>
    static (double, double, double, double) Edge(int cx, int cz, int dx, int dz, int sub)
    {
        double wx = cx * Cs, wz = cz * Cs, ex = dx > 0 ? wx + Cs : wx, ez = dz > 0 ? wz + Cs : wz; int tx = -dz, tz = dx;
        return dx != 0 ? (ex, tz > 0 ? wz : wz + Cs, 0, tz * Cs / sub) : (tx > 0 ? wx : wx + Cs, ez, tx * Cs / sub, 0);
    }

    /// <summary>Forest floor and leaves carry on between the trees.</summary>
    void AmongTheTrees(ForestPlan w)
    {
        foreach (var (i, b) in w.Band)
        {
            double wx = i % L.Size * Cs, wz = i / L.Size * Cs;
            Grid("floor_forest", wx, b.Floor, wz + Cs, Cs / 2, 0, 0, 0, -Cs / 2, 2, 2, Vector3.UnitY, U.Flat); Grid("ceil_forest", wx, b.Top, wz, Cs / 2, 0, 0, 0, Cs / 2, 2, 2, -Vector3.UnitY, U.Flat);
        }
        foreach (var (x, z) in w.OuterFloor) Grid("floor_forest", x * Cs, 0, (z + 1) * Cs, Cs, 0, 0, 0, -Cs, 1, 1, Vector3.UnitY, U.Flat);
    }

    /// <summary>Where a stone passage comes out among the trees: a stone front with a cornice, and leaves over the gap above it.</summary>
    void Gatehouses()
    {
        for (int cz = 0; cz < L.Size; cz++) for (int cx = 0; cx < L.Size; cx++)
            {
                if (L.IsSolid(cx, cz) || !L.RegionOf[L.Idx(cx, cz)]!.Passage || L.IsOutdoor(cx, cz)) continue;
                foreach (var (dx, dz) in Level.Dirs)
                {
                    int fx = cx + dx, fz = cz + dz; if (L.IsSolid(fx, fz) || L.Theme[L.Idx(fx, fz)] != "forest") continue;
                    int i = L.Idx(cx, cz); string wall = "wall_" + L.Theme[i]; double floor = L.FloorY[i], roof = L.WallTopAt(cx, cz), behind = roof + 4.2;
                    foreach (int s in new[] { -1, 1 }) { double m = L.MassTop[L.Idx(cx - dx + (dz != 0 ? s : 0), cz - dz + (dx != 0 ? s : 0))]; if (m > behind) behind = m; }
                    double top = Math.Min(behind, roof + 6.5); const double Wing = 3.3;
                    Grid("ceil_forest", cx * Cs, L.WallTopAt(fx, fz), cz * Cs, Cs / 2, 0, 0, 0, Cs / 2, 2, 2, -Vector3.UnitY, U.Flat);
                    bool ax = dx != 0; int g = dx + dz; double mid = ((ax ? cx : cz) + .5) * Cs, c0 = (ax ? cz : cx) * Cs, c1 = c0 + Cs, mouth = mid + g * Cs / 2, back = mid - g * (Cs / 2 + .55), front = mouth + g * .58, lo = Math.Min(back, front), hi = Math.Max(back, front);
                    void B(double a0, double a1, double b0, double b1, double y0, double y1) { if (ax) Block(wall, (a0 + a1) / 2, y0, (b0 + b1) / 2, a1 - a0, y1 - y0, b1 - b0, true); else Block(wall, (b0 + b1) / 2, y0, (a0 + a1) / 2, b1 - b0, y1 - y0, a1 - a0, true); }
                    B(lo, hi, c0 - Wing, c0 - .02, floor - 1.2, top); B(lo, hi, c1 + .02, c1 + Wing, floor - 1.2, top);
                    B(lo, hi, c0 - Wing, c1 + Wing, roof + .05, top); B(Math.Min(mouth + g * .02, front), Math.Max(mouth + g * .02, front), c0 - .04, c1 + .04, roof - .02, roof + .06);
                    B(lo - .18, hi + .18, c0 - Wing - .25, c1 + Wing + .25, top, top + .45); B(lo, hi, c0 - Wing, c1 + Wing, floor - 1.2, floor - .02);
                }
            }
    }

    void Cell(int cx, int cz)
    {
        int i = L.Idx(cx, cz); string theme = L.Theme[i], wall = "wall_" + theme;
        double top = L.WallTopAt(cx, cz), floor = L.FloorY[i], wx = cx * Cs, wz = cz * Cs, h2 = Cs / 2; bool isOut = L.Outdoor[i] == 1, woods = theme == "forest";
        var room = L.RegionOf[i]!; if (room.NoWalls && CutByWall(cx, cz, "floor_" + theme, "ceil_" + theme, floor, top)) return;
        bool lava = L.IsLavaCell(cx, cz), slopes = L.Slopes(cx, cz);
        if (lava) LavaCell(cx, cz, room.Floor, theme);
        else if (slopes)
        {
            double lo = L.SlopeLow[i], hi = L.SlopeHigh[i];
            Quad("floor_" + theme, (wx, lo, wz + Cs), (wx + Cs, lo, wz + Cs), (wx + Cs, hi, wz), (wx, hi, wz), Vector3.Normalize(new(0, (float)Cs, (float)(hi - lo))), U.Flat);
        }
        else Grid(L.Pit[i] == 1 ? "floor_crypt" : "floor_" + theme, wx, floor, wz + Cs, h2, 0, 0, 0, -h2, 2, 2, Vector3.UnitY, U.Flat);
        if (!isOut)
        {
            if (L.LumpyRoom(cx, cz) > 0) LumpyCeiling("ceil_" + theme, cx, cz, top); else Grid("ceil_" + theme, wx, top, wz, h2, 0, 0, 0, h2, 2, 2, -Vector3.UnitY, U.Flat);
            if (!woods && !(room.Level == 3 && (room.NoWalls || room.Id == "exit_room" || L.Towers.Any(t => M.Hypot(wx + h2 - t.X, wz + h2 - t.Z) < Tower.Rout + 1)))) Grid(wall, wx, top + .03, wz, 0, Cs, Cs, 0, 0, 1, 1, Vector3.UnitY, U.Flat);
        }
        if (room.NoWalls || room.Bridge || theme == "cloud") return; // round walls, open bars or banks of cloud instead
        foreach (var (dx, dz) in Level.Dirs)
        {
            int nx = cx + dx, nz = cz + dz; var n = new Vector3(-dx, 0, -dz); var (sx, sz, ux, uz) = Edge(cx, cz, dx, dz, 2); if (slopes) { var (a, b) = EdgeFloor(cx, cz, dx, dz); floor = Math.Min(a, b); }
            if (woods && L.IsSolid(nx, nz))
            {
                // trees instead of a wall; only the ravine has rock sides
                bool pit = L.Pit[i] == 1;
                if (pit && floor < -.05) { int seg = Math.Max(1, (int)Math.Ceiling(-floor / 1.4)); Grid("wall_crypt", sx, floor, sz, ux, uz, 0, -floor / seg, 0, 2, seg, n, U.Face); }
                if (!L.InBounds(nx, nz) || !Woods.InGiant.Contains(L.Idx(nx, nz))) Woods.Edges.Add(new() { X = sx, Z = sz, Tx = Math.Sign(ux), Tz = Math.Sign(uz), Nx = dx, Nz = dz, Y0 = pit ? 0 : floor, Y1 = top });
                continue;
            }
            if (L.IsSolid(nx, nz))
            {
                double h = top - floor;
                if (h > .05) { int seg = Math.Max(1, (int)Math.Ceiling(h / .9)); Grid(wall, sx, floor, sz, ux, uz, 0, h / seg, 0, 2, seg, n, U.Face); }
                double mass = L.InBounds(nx, nz) ? L.MassTop[L.Idx(nx, nz)] : double.NaN;
                if (isOut && theme != "gold" && !(mass > top + .05)) Merlons(wall, wx, wz, dx, dz, top + .03);
                continue;
            }
            int ni = L.Idx(nx, nz); if (woods && L.Theme[ni] != "forest") continue; double nTop = L.WallTopAt(nx, nz);
            if (L.Outdoor[ni] != 1 && nTop < top - .05) StepUp(cx, cz, dx, dz, wall, top, nTop, isOut);
            // a step up to a higher floor next door; along a slope it is higher at one end
            var (y0, y1) = lava ? (room.Floor, room.Floor) : EdgeFloor(cx, cz, dx, dz); var (n1, n0) = EdgeFloor(nx, nz, -dx, -dz);
            if (n0 > y0 + .04 || n1 > y1 + .04) Quad("wall_" + L.Theme[ni], (sx, y0, sz), (sx + ux * 2, y1, sz + uz * 2), (sx + ux * 2, Math.Max(y1, n1), sz + uz * 2), (sx, Math.Max(y0, n0), sz), n, U.Face);
        }
    }
    void Merlons(string wall, double wx, double wz, int dx, int dz, double y)
    {
        double ex = dx > 0 ? wx + Cs : wx, ez = dz > 0 ? wz + Cs : wz, off = Cs * .26;
        double bx = dx != 0 ? ex + dx * .31 : wx + Cs * .5, bz = dz != 0 ? ez + dz * .31 : wz + Cs * .5, w = dx != 0 ? .6 : 1.55, d = dz != 0 ? .6 : 1.55;
        foreach (int s in new[] { -1, 1 }) Block(wall, dx != 0 ? bx : bx + s * off, y, dx != 0 ? bz + s * off : bz, w, 1.32, d);
    }
    /// <summary>Wall above a lower room next door, with thickness, a top and closed ends.</summary>
    void StepUp(int cx, int cz, int dx, int dz, string wall, double top, double y0, bool isOut)
    {
        double y1 = top + .03, h = y1 - y0, thick = isOut ? .62 : .32; int seg = Math.Max(1, (int)Math.Ceiling(h / .9)), tx = -dz, tz = dx;
        var (sx, sz, ux, uz) = Edge(cx, cz, dx, dz, 2); double ex = sx + ux * 2, ez = sz + uz * 2, ox = dx * thick, oz = dz * thick;
        Grid(wall, sx, y0, sz, ux, uz, 0, h / seg, 0, 2, seg, new(-dx, 0, -dz), U.Face);
        Grid(wall, ex + ox, y0, ez + oz, -ux, -uz, 0, h / seg, 0, 2, seg, new(dx, 0, dz), U.Face);
        Quad(wall, (sx, y1, sz), (ex, y1, ez), (ex + ox, y1, ez + oz), (sx + ox, y1, sz + oz), Vector3.UnitY, U.Flat);
        bool Next(int ax, int az)
        {
            if (!L.InBounds(ax, az)) return true;
            if (L.IsSolid(ax, az)) return L.MassTop[L.Idx(ax, az)] >= top - .05;
            int bx = ax + dx, bz = az + dz;
            return !L.IsSolid(bx, bz) && L.Outdoor[L.Idx(bx, bz)] != 1 && Math.Abs(L.WallTopAt(ax, az) - top) < .05 && L.WallTopAt(bx, bz) < top - .05;
        }
        if (!Next(cx - tx, cz - tz)) Quad(wall, (sx + ox, y0, sz + oz), (sx, y0, sz), (sx, y1, sz), (sx + ox, y1, sz + oz), new(-tx, 0, -tz), U.Face);
        if (!Next(cx + tx, cz + tz)) Quad(wall, (ex, y0, ez), (ex + ox, y0, ez + oz), (ex + ox, y1, ez + oz), (ex, y1, ez), new(tx, 0, tz), U.Face);
        if (isOut) Merlons(wall, cx * Cs, cz * Cs, dx, dz, y1);
    }

    void Walkway(Catwalk c, double lift)
    {
        string floor = "floor_" + c.Theme, wall = "wall_" + c.Theme;
        double mx = (c.X0 + c.X1) * .5, mz = (c.Z0 + c.Z1) * .5, t = c.Thickness, w = c.X1 - c.X0, d = c.Z1 - c.Z0;
        double Top(double x, double z) { double y = Level.CatwalkTop(c, x, z); return (double.IsNaN(y) ? c.Y0 : y) + lift; }
        if (c.Slope == 0)
        {
            double y1 = c.Y0 + lift, y0 = y1 - t; int su = Math.Max(1, (int)M.Round(w / 3)), sv = Math.Max(1, (int)M.Round(d / 3)); bool ew = w >= d; double len = ew ? w : d;
            Grid(floor, c.X0, y1, c.Z1, w / su, 0, 0, 0, -d / sv, su, sv, Vector3.UnitY, U.Flat);
            Grid(wall, c.X0, y0, c.Z0, w / su, 0, 0, 0, d / sv, su, sv, -Vector3.UnitY, U.Flat);
            Quad(wall, (c.X0, y0, c.Z1), (c.X1, y0, c.Z1), (c.X1, y1, c.Z1), (c.X0, y1, c.Z1), Vector3.UnitZ, U.Wall);
            Quad(wall, (c.X1, y0, c.Z0), (c.X0, y0, c.Z0), (c.X0, y1, c.Z0), (c.X1, y1, c.Z0), -Vector3.UnitZ, U.Wall);
            Quad(wall, (c.X1, y0, c.Z1), (c.X1, y0, c.Z0), (c.X1, y1, c.Z0), (c.X1, y1, c.Z1), Vector3.UnitX, U.Wall);
            Quad(wall, (c.X0, y0, c.Z0), (c.X0, y0, c.Z1), (c.X0, y1, c.Z1), (c.X0, y1, c.Z0), -Vector3.UnitX, U.Wall);
            // a piece of railing: along = place along the walkway, side = -1 / 1
            void Rail(double along, int side, double inset, double l, double h, double thick)
            {
                double across = (side < 0 ? (ew ? c.Z0 : c.X0) + inset : (ew ? c.Z1 : c.X1) - inset);
                if (ew) Block(wall, along, y1, across, l, h, thick); else Block(wall, across, y1, along, thick, h, l);
            }
            if (c.Railings)
            {
                int spans = Math.Max(2, M.Fl(len / 6.5));
                for (int k = 0; k <= spans; k++)
                {
                    double p = (ew ? c.X0 : c.Z0) + .6 + (len - 1.2) * k / spans;
                    if (ew && Math.Abs(p - 38 * Cs) < Cs * 1.15) continue;
                    Rail(p, -1, .16, .36, .85, .32); Rail(p, 1, .16, .36, .85, .32);
                }
                foreach (int s in new[] { -1, 1 }) Rail(ew ? mx : mz, s, .14, Math.Max(.2, len - .02), .34, .24);
            }
            if (!c.Pillars) return;
            int count = Math.Max(2, (int)M.Round(len / 24) + 1);
            for (int k = 0; k < count; k++)
            {
                double p = 1.1 + (len - 2.2) * k / Math.Max(1, count - 1), px = ew ? c.X0 + p : mx, pz = ew ? mz : c.Z0 + p, g = L.FloorAt(px, pz), h = y0 - g;
                if (h <= .4) continue;
                double cap = Math.Min(.64, Math.Max(.12, h - .02)), shaft = h - cap - .01;
                if (shaft > .05) Block(wall, px, g, pz, .95, shaft, .95);
                Block(wall, px, y0 - .01 - cap, pz, 1.55, cap, 1.55, true);
            }
            return;
        }
        double sw = Top(c.X0, c.Z1), se = Top(c.X1, c.Z1), ne = Top(c.X1, c.Z0), nw = Top(c.X0, c.Z0); bool stairs = c.Stairs && c.Slope <= 2;
        if (stairs)
        {
            int steps = Math.Max(8, (int)M.Round(Math.Abs(c.Y1 - c.Y0) * 3.2)); double sd = d / steps, sy = (c.Y1 - c.Y0) / steps;
            for (int s = 0; s < steps; s++)
            {
                double ya = c.Y0 + lift + sy * s, yb = ya + sy, lo = Math.Min(ya, yb), hi = Math.Max(ya, yb), tread = c.Y1 >= c.Y0 ? yb : ya;
                double z0 = c.Slope == 1 ? c.Z1 - (s + 1) * sd : c.Z0 + s * sd, z1 = z0 + sd, b0 = Top(mx, z0) - t, b1 = Top(mx, z1) - t;
                Quad(floor, (c.X0, tread, z1), (c.X1, tread, z1), (c.X1, tread, z0), (c.X0, tread, z0), Vector3.UnitY, U.Flat);
                Quad(wall, (c.X0, b0, z0), (c.X0, b1, z1), (c.X0, tread, z1), (c.X0, tread, z0), -Vector3.UnitX, U.Wall);
                Quad(wall, (c.X1, b1, z1), (c.X1, b0, z0), (c.X1, tread, z0), (c.X1, tread, z1), Vector3.UnitX, U.Wall);
                if (c.Slope == 1) Quad(wall, (c.X0, lo, z1), (c.X1, lo, z1), (c.X1, hi, z1), (c.X0, hi, z1), Vector3.UnitZ, U.Wall);
                else Quad(wall, (c.X1, lo, z0), (c.X0, lo, z0), (c.X0, hi, z0), (c.X1, hi, z0), -Vector3.UnitZ, U.Wall);
            }
        }
        else
        {
            double dy = c.Y1 - c.Y0, l = M.Hypot(c.Slope <= 2 ? d : w, dy), up = (c.Slope <= 2 ? d : w) / l, k = dy / l * (c.Slope is 1 or 4 ? 1 : -1);
            var n = c.Slope <= 2 ? new Vector3(0, (float)up, (float)k) : new Vector3((float)k, (float)up, 0);
            Quad(floor, (c.X0, sw, c.Z1), (c.X1, se, c.Z1), (c.X1, ne, c.Z0), (c.X0, nw, c.Z0), n, U.Flat);
        }
        Quad(wall, (c.X0, nw - t, c.Z0), (c.X1, ne - t, c.Z0), (c.X1, se - t, c.Z1), (c.X0, sw - t, c.Z1), -Vector3.UnitY, U.Flat);
        if (!stairs)
        {
            Quad(wall, (c.X0, nw - t, c.Z0), (c.X0, sw - t, c.Z1), (c.X0, sw, c.Z1), (c.X0, nw, c.Z0), -Vector3.UnitX, U.Wall);
            Quad(wall, (c.X1, se - t, c.Z1), (c.X1, ne - t, c.Z0), (c.X1, ne, c.Z0), (c.X1, se, c.Z1), Vector3.UnitX, U.Wall);
        }
        Quad(wall, (c.X1, ne - t, c.Z0), (c.X0, nw - t, c.Z0), (c.X0, nw, c.Z0), (c.X1, ne, c.Z0), -Vector3.UnitZ, U.Wall);
        Quad(wall, (c.X0, sw - t, c.Z1), (c.X1, se - t, c.Z1), (c.X1, se, c.Z1), (c.X0, sw, c.Z1), Vector3.UnitZ, U.Wall);
        if (!c.Pillars) return;
        double hz = c.Slope == 1 ? c.Z0 + 1 : c.Z1 - 1, hy = Top(mx, hz) - t, gy = L.FloorAt(mx, hz), my = Top(mx, mz) - t, gm = L.FloorAt(mx, mz);
        if (hy - gy > .5) Block(wall, mx, gy, hz, 1.05, hy - gy - .01, 1.05);
        if (my - gm > 1.2) Block(wall, mx, gm, mz, .85, my - gm - .01, .85);
    }

    void Obstacle(Obstacle o)
    {
        if (o.Kind == "temple_column") return; // drawn round
        double cx = (o.X0 + o.X1) * .5, cz = (o.Z0 + o.Z1) * .5, w = o.X1 - o.X0, d = o.Z1 - o.Z0, h = o.MaxY - o.MinY;
        if (o.Kind == "drawbridge_rail")
        {
            Block("wood", cx, o.MinY + h * .58, cz, w * .85, h * .36, d, true);
            Block("wood", cx, o.MinY, cz, w * .92, h * .28, d);
            int posts = Math.Max(3, M.Fl(d / 3.8));
            for (int k = 0; k <= posts; k++) Block("iron", cx, o.MinY, o.Z0 + .35 + (d - .7) * k / posts, w * 1.05, h + .16, .34);
            return;
        }
        string key = o.Kind == "iron_truss" ? "iron" : "wall_" + o.Theme;
        Block(key, cx, o.MinY, cz, w, h, d, true);
        if (o.Kind == "arch_beam")
        {
            double hw = Math.Min(w * .14, 4.2);
            Block(key, o.X0 + hw * .5 - .02, o.MinY - 2.4, cz, hw + .04, 2.44, d * 1.08, true);
            Block(key, o.X1 - hw * .5 + .02, o.MinY - 2.4, cz, hw + .04, 2.44, d * 1.08, true);
            Block(key, cx, o.MaxY - .02, cz, Math.Min(3.2, w * .12), 1.42, d * 1.15);
        }
        else if (o.Kind == "stump")
        {
            Block(key, cx, o.MinY, cz, w * 1.22, Math.Min(1.1, Math.Max(.2, h - .08)), d * 1.22);
            Block(key, cx, o.MaxY - .15, cz, w * 1.06, .3, d * 1.06);
        }
        else if (o.Kind == "log")
        {
            Block(key, cx, o.MinY, cz, w * 1.04, Math.Min(.7, Math.Max(.2, h - .08)), d * 1.18);
            Block(key, cx, o.MaxY - .46, cz, w * .96, .52, d * 1.06);
        }
        else if (o.Kind == "rubble")
        {
            Block(key, cx, o.MinY, cz, w * 1.1, Math.Min(.9, Math.Max(.2, h - .08)), d * 1.5);
            Block(key, cx + w * .22, o.MaxY - .35, cz, w * .5, .7, d * 1.12);
        }
        else if (o.Kind == "monolith")
        {
            Block(key, cx, o.MinY, cz, w * 1.25, Math.Min(.9, Math.Max(.2, h - .08)), d * 1.25);
            Block(key, cx, o.MaxY - .02, cz, w * .62, 1.37, d * .62);
        }
        else if (o.Kind == "iron_truss")
        {
            int spikes = Math.Max(3, M.Fl(w / 8));
            for (int k = 0; k < spikes; k++)
            {
                double px = o.X0 + (k + .5) * w / spikes;
                Block("iron", px, o.MinY - 1.52, cz, .38, 1.56, .38, true);
                Block("iron", px, o.MinY - 1.78, cz, 1.35, .3, 1.35, true);
            }
        }
    }
}
