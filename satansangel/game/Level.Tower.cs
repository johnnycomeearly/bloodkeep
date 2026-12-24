using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

public enum StubKind { None, Tunnel, Bridge }
/// <summary>The short stretch of a tower door outside the round wall, up to the next room (tunnel) or sky bridge. A0 = the wall, A1 = where the next part starts.</summary>
public sealed class DoorStub { public Tower T = null!; public TowerDoor D = null!; public double Line, W0, W1, A0, A1; public double Floor => D.Y0 + .35; public StubKind Kind; public Region? Next; }
/// <summary>The pointed wooden roof over the Moon Throne.</summary>
public sealed class ExitHouse { public double Xw, Xe, Zn, Zs, Yt, Rx0, Rx1, Rn, Rs, Xm, H, Run, Eave, Ridge; }

/// <summary>What only the Moon Towers have: round walls with doors in them, caged bridges, and the roof over the throne room.</summary>
public sealed partial class Level
{
    /// <summary>Height of the barred cage roofs above a bridge.</summary>
    public const double CageH = 3.6;
    public readonly List<Tower> Towers = new(); public readonly List<SkyBridge> Bridges = new(); public ExitHouse? House;
    List<Box>? cages; List<DoorStub>? stubs;
    public bool IsTower => Index == 3;

    public bool InTowerArea(double x, double z) => RegionAt(x, z) is { } r ? r.Level == 3 : Towers.Any(t => M.Hypot(x - t.X, z - t.Z) < Tower.Rout + 2);
    /// <summary>Inside one of the doors through a round wall? y = the height of the feet (NaN = any height).</summary>
    public bool TowerOpenAt(double x, double z, double y, Tower? only = null)
    {
        foreach (var t in Towers)
        {
            if (only != null && t != only) continue;
            foreach (var d in t.Doors)
            {
                if (Math.Abs((d.AlongX ? z - t.Z : x - t.X) - d.T) > d.Half || (d.AlongX ? x - t.X : z - t.Z) * d.Sgn < 0) continue;
                if (y < d.Y0 - .25 || y > d.Y1 - 1) continue;
                return true;
            }
        }
        return false;
    }
    /// <summary>In the solid stone of a round wall, or of the corners between it and the grid.</summary>
    public bool InTowerShell(double x, double z)
    {
        bool ring = false;
        foreach (var t in Towers) { double d = M.Hypot(x - t.X, z - t.Z); if (d <= Tower.R) return false; ring |= d < Tower.Rout; }
        if (!ring && RegionAt(x, z) is not { NoWalls: true }) return false;
        return !TowerOpenAt(x, z, double.NaN);
    }
    /// <summary>The same at a height, and with some room to spare.</summary>
    public bool InTowerShell(double x, double z, double y, double pad)
    {
        if (Towers.Count == 0) return false; bool ring = false;
        foreach (var t in Towers) { double d = M.Hypot(x - t.X, z - t.Z); if (d <= Tower.R - pad) return false; ring |= d < Tower.Rout + pad; }
        if (!ring && RegionAt(x, z) is not { NoWalls: true }) return false;
        return !TowerOpenAt(x, z, y);
    }
    /// <summary>No wall between two spots, whatever the height.</summary>
    public bool LineClear(double x1, double z1, double x2, double z2) { double dx = x2 - x1, dz = z2 - z1, d = M.Hypot(dx, dz); return d < .05 || !CastGrid(x1, z1, dx / d, dz / d, d - .15, out _); }
    bool TowerRayHit(double ox, double oz, double dx, double dz, double max, double oy, double dyh, out GridHit best)
    {
        best = default; bool any = false;
        foreach (var w in Towers)
        {
            double px = ox - w.X, pz = oz - w.Z;
            foreach (double R in new[] { Tower.R, Tower.Rout })
            {
                double b = px * dx + pz * dz, disc = b * b - (px * px + pz * pz - R * R);
                if (disc < 0) continue;
                double sq = Math.Sqrt(disc);
                foreach (double t in new[] { -b - sq, -b + sq })
                {
                    if (t <= 1e-4 || t > max || any && t >= best.T) continue;
                    double hx = px + dx * t, hz = pz + dz * t;
                    if (TowerOpenAt(hx + w.X, hz + w.Z, oy + dyh * t, w)) continue;
                    double nx = hx / R, nz = hz / R; if (dx * nx + dz * nz > 0) { nx = -nx; nz = -nz; }
                    best = new GridHit { T = t, X = hx + w.X, Z = hz + w.Z, Nx = nx, Nz = nz }; any = true;
                }
            }
        }
        return any;
    }
    /// <summary>Near a tower or part of one: it has its own roof there.</summary>
    bool TowerOwn(int cx, int cz) => RegionOf[Idx(cx, cz)] is { } r && (r.NoWalls || r.Bridge) || Towers.Any(t => M.Hypot((cx + .5) * Cell - t.X, (cz + .5) * Cell - t.Z) < Tower.Rout + 3);
    double HouseRoofAt(double x, double z) => House is { } h && x >= h.Rx0 && x <= h.Rx1 && z >= h.Rn && z <= h.Rs ? h.Ridge - Math.Abs(x - h.Xm) * (h.H / h.Run) : double.NaN;
    void BuildHouse()
    {
        var r = Regions.First(q => q is { Level: 3, Id: "exit_room" }); double xw = r.X * Cell - .5, xe = (r.X + r.W) * Cell + .5, zn = r.Z * Cell - .05, zs = (r.Z + r.H) * Cell + .5, yt = r.Ceil + .3, xm = (xw + xe) * .5, h = Math.Min(9, (xe - xw) * .22);
        House = new ExitHouse { Xw = xw, Xe = xe, Zn = zn, Zs = zs, Yt = yt, Rx0 = xw - .9, Rx1 = xe + .9, Rn = zn - .9, Rs = zs + .9, Xm = xm, H = h, Run = xm - xw, Eave = yt - .9 * h / (xm - xw), Ridge = yt + h };
    }

    public List<DoorStub> TowerStubs()
    {
        if (stubs != null) return stubs;
        stubs = new();
        foreach (var t in Towers) foreach (var d in t.Doors)
            {
                double line = (d.AlongX ? t.Z : t.X) + d.T, a0 = (d.AlongX ? t.X : t.Z) + d.Sgn * Tower.Rout, a = a0;
                Region? At(double q) => d.AlongX ? RegionAt(q, line) : RegionAt(line, q);
                for (int n = 0; n < 60 && At(a + d.Sgn * .05) is { NoWalls: true }; n++) a += d.Sgn * .25;
                double a1 = d.Sgn > 0 ? Math.Ceiling((a - .01) / Cell) * Cell : Math.Floor((a + .01) / Cell) * Cell, am = (a0 + a1) / 2; var next = At(a1 + d.Sgn * .3);
                double Span(int dir)
                {
                    double w = 0;
                    for (; w < d.Half; w += .05) { double c = line + dir * (w + .05); if (d.AlongX ? IsSolid(C(am), C(c)) : IsSolid(C(c), C(am))) break; }
                    return Math.Min(d.Half, w);
                }
                stubs.Add(new DoorStub { T = t, D = d, Line = line, W0 = line - Span(-1), W1 = line + Span(1), A0 = a0, A1 = Math.Abs(a1 - a0) < .2 ? a0 : a1, Next = next, Kind = next is { Bridge: true } ? StubKind.Bridge : next is { Outdoor: false, NoWalls: false } ? StubKind.Tunnel : StubKind.None });
            }
        return stubs;
    }
    /// <summary>How far a row of bars must run on past the end of a bridge to reach the curved stone.</summary>
    double WallInset(bool alongX, double end, int dir, double cross)
    {
        foreach (var t in Towers)
        {
            double c = alongX ? t.X : t.Z, off = Math.Abs(cross - (alongX ? t.Z : t.X)); if (off >= Tower.Rout - .5) continue;
            double face = Math.Sqrt(Tower.Rout * Tower.Rout - off * off), gap = ((dir > 0 ? c - face : c + face) - end) * dir;
            if (gap >= -.05 && gap < 3) return gap + .3;
        }
        return 0;
    }
    /// <summary>Iron bars round the bridges: they stop bodies, but shots and sight pass between them.</summary>
    public List<Box> CageBoxes()
    {
        if (cages != null) return cages;
        cages = new(); const double T = .45;
        void Add(bool alongX, double a0, double a1, double c0, double c1, double y0, double y1, bool roof = false) => cages.Add(new Box { MinX = alongX ? a0 : c0, MaxX = alongX ? a1 : c1, MinZ = alongX ? c0 : a0, MaxZ = alongX ? c1 : a1, MinY = y0, MaxY = y1, Cage = true, Roof = roof });
        void Rows(bool ax, double c0, double c1, (double L, double H) p, (double L, double H) q, double y)
        {
            Add(ax, p.L, p.H, c0 - T, c0, y - .1, y + CageH); Add(ax, q.L, q.H, c1, c1 + T, y - .1, y + CageH);
            Add(ax, Math.Min(p.L, q.L), Math.Max(p.H, q.H), c0 - T, c1 + T, y + CageH, y + CageH + .2, true);
        }
        foreach (var b in Bridges)
        {
            bool ax = b.X1 - b.X0 > b.Z1 - b.Z0; double a0 = ax ? b.X0 : b.Z0, a1 = ax ? b.X1 : b.Z1, c0 = ax ? b.Z0 : b.X0, c1 = ax ? b.Z1 : b.X1;
            (double, double) Row(double c) => (a0 - WallInset(ax, a0, -1, c), a1 + WallInset(ax, a1, 1, c));
            Rows(ax, c0, c1, Row(c0 - T / 2), Row(c1 + T / 2), b.Y);
        }
        foreach (var s in TowerStubs())
        {
            if (s.Kind != StubKind.Bridge || s.A1 == s.A0) continue;
            double w0 = s.Line - Cell / 2, w1 = s.Line + Cell / 2, mid = s.D.AlongX ? s.T.Z : s.T.X;
            (double, double) Row(double c) { double off = Math.Abs(c - mid), from = s.A0 - s.D.Sgn * (Tower.Rout - Math.Sqrt(Math.Max(0, Tower.Rout * Tower.Rout - off * off)) + .3); return (Math.Min(from, s.A1), Math.Max(from, s.A1)); }
            Rows(s.D.AlongX, w0, w1, Row(w0 - T / 2), Row(w1 + T / 2), s.Floor);
        }
        return cages;
    }
}
