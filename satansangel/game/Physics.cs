using System;
using System.Collections.Generic;
namespace Bloodkeep;

public enum Surface { Wall, Floor, Ceil }
public struct RayHit { public double T, X, Y, Z, Nx, Ny, Nz; public Surface Kind; }

/// <summary>The game's own collision rules (not Godot's), carried over so movement feels the same.</summary>
public sealed class Physics
{
    public readonly Level L;
    public readonly List<Box> PropBoxes = new(), Boxes = new();

    public Physics(Level level)
    {
        L = level;
        foreach (var p in level.Props)
        {
            if (!p.Solid) continue;
            double h = p.Kind == "fountain" ? 1.55 : p.Kind == "throne" ? 2.8 : 1.35;
            PropBoxes.Add(new Box { MinX = p.X - p.W * .5, MaxX = p.X + p.W * .5, MinZ = p.Z - p.D * .5, MaxZ = p.Z + p.D * .5, MinY = p.Y - .1, MaxY = p.Y + h });
        }
        foreach (var o in level.Obstacles) Boxes.Add(new Box { MinX = o.X0, MaxX = o.X1, MinZ = o.Z0, MaxZ = o.Z1, MinY = o.MinY, MaxY = o.MaxY });
        Boxes.AddRange(level.SupportPillars()); Boxes.AddRange(level.CageBoxes());
        foreach (var s in level.Stages) if (s?.Gate is { } g) Boxes.Add(new Box { MinX = g.X - Level.Cell * .5, MaxX = g.X + Level.Cell * .5, MinZ = g.Z - .15 * Level.Cell - .3, MaxZ = g.Z - .15 * Level.Cell + .55, MinY = g.Y - .5, MaxY = g.Y + 5.5, Gate = g });
        foreach (var t in level.Torches) if (t.Brazier) Boxes.Add(new Box { MinX = t.X - .42, MaxX = t.X + .42, MinZ = t.Z - .42, MaxZ = t.Z + .42, MinY = t.BaseY, MaxY = t.BaseY + 1.45 });
    }

    static bool RayBox(double ox, double oy, double oz, double dx, double dy, double dz, Box b, double maxT, out RayHit h)
    {
        h = default;
        double t0 = 0, t1 = maxT; int axis = -1, sign = 0;
        bool Slab(double o, double d, double lo, double hi, int ax)
        {
            if (Math.Abs(d) < 1e-9) return o >= lo && o <= hi;
            double a = (lo - o) / d, c = (hi - o) / d; int s = -1;
            if (a > c) { (a, c) = (c, a); s = 1; }
            if (a > t0) { t0 = a; axis = ax; sign = s; }
            if (c < t1) t1 = c;
            return t0 <= t1;
        }
        if (!Slab(ox, dx, b.MinX, b.MaxX, 0) || !Slab(oy, dy, b.MinY, b.MaxY, 1) || !Slab(oz, dz, b.MinZ, b.MaxZ, 2)) return false;
        if (axis < 0 || t0 <= 0 || t0 > maxT) return false;
        h = new RayHit { T = t0, X = ox + dx * t0, Y = oy + dy * t0, Z = oz + dz * t0, Nx = axis == 0 ? sign : 0, Ny = axis == 1 ? sign : 0, Nz = axis == 2 ? sign : 0, Kind = axis != 1 ? Surface.Wall : sign > 0 ? Surface.Floor : Surface.Ceil };
        return true;
    }

    bool CellBlocks(int cx, int cz, double feetY, double step, bool avoidPits, int px, int pz)
    {
        if (cx == px && cz == pz) return false;
        bool valid = L.InBounds(px, pz), curSolid = valid && L.IsSolid(px, pz), curOut = valid && L.IsOutdoor(px, pz);
        double curRoof = valid ? L.RoofTopAt(px, pz) : double.NaN, roof = L.RoofTopAt(cx, cz);
        bool indoor = valid && !curSolid && !curOut && (double.IsNaN(curRoof) || feetY < curRoof - .45);
        if (L.IsSolid(cx, cz)) return double.IsNaN(roof) || indoor || feetY + step < roof;
        if (L.House is { } h && !indoor && feetY + step >= h.Eave && L.InBounds(cx, cz) && L.RegionOf[L.Idx(cx, cz)] is { Level: 3, Id: "exit_room" }) return false; // over the wooden roof
        bool onRoof = feetY + step >= roof;
        if (avoidPits && L.IsPit(cx, cz) && !onRoof) return true;
        if (!onRoof && (L.Slopes(cx, cz) ? L.SlopeLow[L.Idx(cx, cz)] : L.FloorAtCell(cx, cz)) > feetY + step) return true;
        if (valid && !curSolid && !indoor)
        {
            double cur = L.WallTopAt(px, pz), tgt = L.WallTopAt(cx, cz);
            if (curOut && !L.IsOutdoor(cx, cz) && tgt < cur - .05 && feetY + 1.15 > tgt && feetY + step < cur) return true;
            if (!curOut && L.IsOutdoor(cx, cz) && cur < tgt - .05 && feetY + step < tgt) return true;
        }
        return !L.IsOutdoor(cx, cz) && (indoor || !onRoof) && L.WallTopAt(cx, cz) < feetY + 1.15;
    }

    static void PushOut(ref double x, ref double z, double r, double x0, double x1, double z0, double z1)
    {
        double qx = Math.Max(x0, Math.Min(x, x1)), qz = Math.Max(z0, Math.Min(z, z1)), dx = x - qx, dz = z - qz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        double d = Math.Sqrt(d2);
        if (d > 1e-6) { double p = r - d; x += dx / d * p; z += dz / d * p; return; }
        double ox = Math.Min(x - x0, x1 - x), oz = Math.Min(z - z0, z1 - z);
        if (ox < oz) x += x - x0 < x1 - x ? -ox - r : ox + r;
        else z += z - z0 < z1 - z ? -oz - r : oz + r;
    }

    public void Resolve(ref double x, ref double z, double r, double feetY, double step, bool avoidPits)
    {
        const double cs = Level.Cell;
        double headY = feetY + 1.72;
        for (int it = 0; it < 3; it++)
        {
            int px = M.Fl(x / cs), pz = M.Fl(z / cs), x0 = M.Fl((x - r) / cs), x1 = M.Fl((x + r) / cs), z0 = M.Fl((z - r) / cs), z1 = M.Fl((z + r) / cs);
            for (int cz = z0; cz <= z1; cz++) for (int cx = x0; cx <= x1; cx++)
                    if (CellBlocks(cx, cz, feetY, step, avoidPits, px, pz)) PushOut(ref x, ref z, r, cx * cs, (cx + 1) * cs, cz * cs, (cz + 1) * cs);
            foreach (var b in PropBoxes) if (feetY < b.MaxY - .1 && headY > b.MinY) PushOut(ref x, ref z, r, b.MinX, b.MaxX, b.MinZ, b.MaxZ);
            foreach (var b in Boxes)
                if (b.Gate is { } g) { if (g.Open <= .8 && headY > b.MinY) PushOut(ref x, ref z, r, b.MinX - .45, b.MaxX + .45, b.MinZ, b.MaxZ); } // nobody gets over a shut gate either
                else if (feetY < b.MaxY - step * .5 && headY > b.MinY) PushOut(ref x, ref z, r, b.MinX, b.MaxX, b.MinZ, b.MaxZ);
            foreach (var t in L.Temples) TemplePush(ref x, ref z, r, feetY, headY, step, t);
            foreach (var t in L.Towers) TowerPush(ref x, ref z, r, feetY, t);
            foreach (var c in L.Catwalks)
            {
                if (x + r <= c.X0 || x - r >= c.X1 || z + r <= c.Z0 || z - r >= c.Z1) continue;
                double top = Level.CatwalkTop(c, M.Clamp(x, c.X0, c.X1), M.Clamp(z, c.Z0, c.Z1), .05);
                if (feetY + step >= top || headY <= top - c.Thickness + .04) continue;
                PushOut(ref x, ref z, r, c.X0, c.X1, c.Z0, c.Z1);
            }
        }
    }

    /// <summary>Keeps a body out of a temple's dome or sloped roof, where it is too steep to walk up.</summary>
    static void TemplePush(ref double x, ref double z, double r, double feetY, double headY, double step, Temple t)
    {
        if (headY <= t.WalkY) return;
        double dx = x - t.X, dz = z - t.Z, reach = feetY + step;
        if (t.Dome)
        {
            void Away(double lim, ref double x, ref double z)
            {
                double ax = x - t.X, az = z - t.Z, d = M.Hypot(ax, az); if (d == 0) d = 1e-6;
                if (d < lim) { x = t.X + ax * (lim / d); z = t.Z + az * (lim / d); }
            }
            if (reach < t.Peak)
            {
                double up = Math.Min(t.R, reach - t.DomeBase);
                Away((reach <= t.DomeBase ? t.R : Math.Sqrt(Math.Max(0, t.R * t.R - up * up))) + r, ref x, ref z);
            }
            if (headY > t.Peak && feetY < t.Spire) Away(.35 + r, ref x, ref z);
            return;
        }
        if (reach >= t.Peak) return;
        double u = t.AlongX ? dz : dx, v = t.AlongX ? dx : dz, hu = Math.Abs(u), hv = Math.Abs(v), hs = t.Span * .5, hl = t.Len * .5;
        if (hu > hs || hv > hl) return;
        double wall = reach <= t.WalkY ? hs : Math.Max(0, hs * (1 - (reach - t.WalkY) / t.Rise));
        if (hu >= wall + r) return;
        double pu = wall + r - hu, pv = hl + r - hv;
        if (pu <= pv) u = (u >= 0 ? 1 : -1) * (hu + pu); else v = (v >= 0 ? 1 : -1) * (hv + pv);
        bool across = pu <= pv;
        if (across == t.AlongX) z = t.Z + (across ? u : v); else x = t.X + (across ? u : v);
    }
    /// <summary>Keeps a body inside the round wall, or between the sides of a door through it.</summary>
    static void TowerPush(ref double x, ref double z, double r, double feetY, Tower t)
    {
        double dx = x - t.X, dz = z - t.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1e-6;
        if (d < Tower.R - r) return;
        foreach (var o in t.Doors)
        {
            double rel = o.AlongX ? dz : dx, outward = (o.AlongX ? dx : dz) * o.Sgn, lim = o.Half - r;
            if (outward < 0 || Math.Abs(rel - o.T) > o.Half || feetY < o.Y0 - .25 || feetY > o.Y1 - 1) continue;
            if (d > o.End + r || d < Tower.R) return;
            double c = Math.Max(o.T - lim, Math.Min(o.T + lim, rel));
            if (o.AlongX) z = t.Z + c; else x = t.X + c;
            return;
        }
        if (d >= Tower.R + 1.5) return;
        double k = (Tower.R - r) / d; x = t.X + dx * k; z = t.Z + dz * k;
    }
    public (double X, double Z) MoveCircle(double x, double z, double dx, double dz, double r, double feetY = 0, double step = .95, bool avoidPits = false)
    {
        int steps = Math.Max(1, (int)Math.Ceiling(M.Hypot(dx, dz) / (r * .5)));
        double y = feetY;
        for (int i = 0; i < steps; i++)
        {
            x += dx / steps; z += dz / steps;
            Resolve(ref x, ref z, r, y, step, avoidPits);
            double f = L.FloorAtForY(x, z, y, step);
            if (f > y && f <= y + step) y = f;
        }
        return (x, z);
    }

    public bool HasLOS(double x1, double y1, double z1, double x2, double y2, double z2)
    {
        double dx = x2 - x1, dy = y2 - y1, dz = z2 - z1, dist = M.Hypot(dx, dy, dz), horiz = M.Hypot(dx, dz);
        if (horiz < 1e-5) return true;
        if (L.CastGrid(x1, z1, dx, dz, horiz, out var w, y1, dy / horiz) && w.T < horiz - .1) return false;
        double inv = 1 / dist;
        foreach (var b in Boxes) if (b.StopsShots && RayBox(x1, y1, z1, dx * inv, dy * inv, dz * inv, b, dist - .1, out _)) return false;
        int steps = Math.Min(28, Math.Max(2, (int)Math.Ceiling(horiz / 1.8)));
        double prev = y1;
        for (int i = 1; i < steps; i++)
        {
            double t = i / (double)steps, px = x1 + dx * t, py = y1 + dy * t, pz = z1 + dz * t, ry = L.RoofAt(px, pz);
            if (L.IsSolidAt(px, pz)) { if (double.IsNaN(ry) || py <= ry + .05) return false; }
            else
            {
                if (py < L.FloorAt(px, pz) - .05) return false;
                if (prev < ry - .02 && py > ry + .02 || prev > ry + .02 && py < ry - .02) return false;
            }
            if (py > L.CeilAtForY(px, pz, py) + .05) return false;
            prev = py;
        }
        return true;
    }

    public bool SweepClear(double x, double z, double dx, double dz, double dist, double r, double feetY = 0, bool avoidPits = true)
    {
        double len = M.Hypot(dx, dz);
        if (len < 1e-6) return true;
        double nx = dx / len, nz = dz / len, px = -nz * r, pz = nx * r;
        if (L.CastGrid(x + px, z + pz, nx, nz, dist, out _) || L.CastGrid(x - px, z - pz, nx, nz, dist, out _) || L.CastGrid(x, z, nx, nz, dist, out _)) return false;
        int n = Math.Max(2, (int)Math.Ceiling(dist / 1.8));
        double prev = feetY;
        for (int i = 1; i <= n; i++)
        {
            double s = dist * i / n, sx = x + nx * s, sz = z + nz * s;
            if (avoidPits && L.IsPitAt(sx, sz)) return false;
            double fy = L.FloorAtForY(sx, sz, prev, 1.35);
            if (Math.Abs(fy - prev) > 1.35) return false;
            prev = fy;
        }
        return true;
    }

    public bool Raycast(double ox, double oy, double oz, double dx, double dy, double dz, double maxDist, out RayHit best)
    {
        best = default; bool any = false;
        double horiz = M.Hypot(dx, dz), hl = horiz == 0 ? 1 : horiz;
        if (horiz > 1e-6 && L.CastGrid(ox, oz, dx, dz, maxDist * horiz, out var w, oy, dy / horiz))
        {
            double t = w.T / horiz, hy = oy + dy * t;
            if (t <= maxDist && hy <= L.CeilAtForY(w.X - w.Nx * .1, w.Z - w.Nz * .1, hy) + 18) { best = new RayHit { T = t, X = w.X, Y = hy, Z = w.Z, Nx = w.Nx, Nz = w.Nz }; any = true; }
        }
        foreach (var b in Boxes) if (b.StopsShots && RayBox(ox, oy, oz, dx, dy, dz, b, any ? best.T : maxDist, out var h) && (!any || h.T < best.T)) { best = h; any = true; }
        double lim = any ? best.T : maxDist, pX = ox, pY = oy, pZ = oz;
        for (double t = .25; t <= lim; t += .25)
        {
            double x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
            RayHit Floor(double fy) => new() { T = t, X = x, Y = fy, Z = z, Ny = 1, Kind = Surface.Floor };
            RayHit Ceil(double cy) => new() { T = t, X = x, Y = cy, Z = z, Ny = -1, Kind = Surface.Ceil };
            RayHit Side() => new() { T = t, X = x, Y = y, Z = z, Nx = -dx / hl, Nz = -dz / hl };
            foreach (var c in L.Catwalks)
            {
                double top = Level.CatwalkTop(c, x, z), bot = top - c.Thickness;
                if (!(y <= top && y >= bot)) continue;
                best = pY > top ? Floor(top) : pY < bot ? Ceil(bot) : Side();
                return true;
            }
            double ry = L.RoofAt(x, z);
            if (pY > ry && y <= ry) { best = Floor(ry); return true; }
            if (!L.IsSolidAt(x, z) && pY < ry - .03 && y >= ry - .03) { best = Ceil(ry - .03); return true; }
            double fl = L.FloorAt(x, z);
            if (y <= fl) { best = pY < fl - .15 && L.FloorAt(pX, pZ) < fl - .15 ? Side() : Floor(fl); return true; }
            double cl = L.CeilAtForY(x, z, pY);
            if (y >= cl) { best = Ceil(cl); return true; }
            pX = x; pY = y; pZ = z;
        }
        return any;
    }
}
