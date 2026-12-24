using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>A way through a tower's round wall: along x or z, on the side Sgn, T metres off the tower's middle line.</summary>
public sealed class TowerDoor { public bool AlongX; public int Sgn; public double T, Half, Y0, Y1, End; }
public sealed class TowerWindow { public double A, Y0, Y1, Half; }
/// <summary>One round stone tower. Its wall is not made of grid cells: collision and drawing use these numbers directly.</summary>
public sealed class Tower
{
    public const double R = 15, Rout = 18;
    public double X, Z, Base, Top, Ceil; public int Cx, Cz;
    public readonly List<TowerDoor> Doors = new(); public readonly List<TowerWindow> Windows = new();
}
public sealed class SkyBridge { public double X0, Z0, X1, Z1, Y; }

/// <summary>The Moon Towers: four round towers, each 14 m higher than the last, joined by bridges in the sky.
/// Inside each, wooden ramps climb one lap up the wall to a top deck; from there a door leads out to the bridge.</summary>
public static class TowerGenerator
{
    const double Cs = Level.Cell, Rise = 3.5, B = 8.5, In = 6.5, Out = 10.5;
    static readonly (int Cx, int Cz, double Base, string Name)[] Plan = { (20, 60, 0, "The First Tower"), (33, 60, 14, "The Second Tower"), (33, 47, 28, "The Third Tower"), (20, 47, 42, "The Moon Tower") };
    sealed class Way { public TowerDoor D = null!; public double Line, Start; public int Cell, K; public Tower T = null!; public (int X, int Z) At => D.AlongX ? (T.Cx + (D.Sgn > 0 ? K : -K - 1), Cell) : (Cell, T.Cz + (D.Sgn > 0 ? K : -K - 1)); }

    static double CellDist(Tower t, int cx, int cz) => M.Hypot(Math.Max(cx * Cs, Math.Min(t.X, (cx + 1) * Cs)) - t.X, Math.Max(cz * Cs, Math.Min(t.Z, (cz + 1) * Cs)) - t.Z);

    public static CastlePlan Generate(Rng rng)
    {
        var g = new CastlePlan { StartId = "tower_gate" };
        void Walk(double x0, double z0, double x1, double z1, double y0, double y1, int slope = 0, double thick = .5, bool rails = true, bool pillars = false, bool cage = false) =>
            g.Catwalks.Add(new CatwalkSpec { Id = "tw_" + g.Catwalks.Count, Theme = "wood", Cx0 = x0 / Cs, Cz0 = z0 / Cs, Cx1 = x1 / Cs, Cz1 = z1 / Cs, Y0 = y0, Y1 = y1, Slope = slope, Thickness = thick, Railings = rails, Pillars = pillars, Cage = cage });
        void Foe(string type, double x, double z, double y) => g.Spawns.Add(new SpawnSpec { Type = type, Cx = x / Cs, Cz = z / Cs, Y = y, Yaw = rng.Range(0, Math.PI * 2) });

        for (int n = 0; n < 4; n++)
        {
            var (pcx, pcz, floor, name) = Plan[n];
            var t = new Tower { Cx = pcx, Cz = pcz, X = pcx * Cs, Z = pcz * Cs, Base = floor, Top = floor + 14, Ceil = floor + 21 }; g.Towers.Add(t);
            double X = t.X, Z = t.Z;
            for (int cz = pcz - 5; cz < pcz + 5; cz++)
                for (int cx = pcx - 5, x0 = -1; cx <= pcx + 5; cx++)
                {
                    bool inside = cx < pcx + 5 && CellDist(t, cx, cz) < Tower.Rout + .01;
                    if (inside && x0 < 0) x0 = cx;
                    if (inside || x0 < 0) continue;
                    g.Regions.Add(new Region { Id = "tower" + n + "_" + cz + "_" + x0, X = x0, Z = cz, W = cx - x0, H = 1, Floor = floor, Ceil = t.Ceil, Name = name, NoWalls = true, NoTorches = true });
                    x0 = -1;
                }
            // four ramps along the north, east, south and west sides, with a flat landing in every corner
            for (int k = 0; k < 4; k++)
            {
                double y0 = floor + k * Rise, y1 = y0 + Rise;
                if (k == 0) Walk(X - In, Z - Out, X + In, Z - In, y0, y1, 3, .55, true, true);
                else if (k == 1) Walk(X + In, Z - In, X + Out, Z + In, y0, y1, 2, .55, true, true);
                else if (k == 2) Walk(X - In, Z + In, X + In, Z + Out, y0, y1, 4, .55);
                else Walk(X - Out, Z - In, X - In, Z + In, y0, y1, 1, .55);
                if (k == 0) Walk(X + In, Z - Out, X + Out, Z - In, y1, y1, rails: false);
                else if (k == 1) Walk(X + In, Z + In, X + Out, Z + Out, y1, y1, rails: false);
                else if (k == 2) Walk(X - Out, Z + In, X - In, Z + Out, y1, y1, rails: false);
                else Walk(X - Out, Z - Out, X - In, Z - In, y1, y1, rails: false);
                g.Lanterns.Add(new V3(k < 2 ? X + B : X - B, y1 + 3.1, k is 0 or 3 ? Z - B : Z + B));
                g.Lanterns.Add(new V3(k is 0 or 2 ? X : k == 1 ? X + B : X - B, y0 + Rise / 2 + 3.1, k is 1 or 3 ? Z : k == 0 ? Z - B : Z + B));
            }
            Walk(X - In, Z - Out, X + Out, Z + Out, t.Top, t.Top, 0, .8, false);
            foreach (var (dx, dz, y) in new[] { (-3.0, 3.0, floor), (3, -3, floor), (4, 4, t.Top), (8, -6, t.Top) }) g.Braziers.Add(((X + dx) / Cs, (Z + dz) / Cs, y));
        }

        Way Door(Tower t, char dir, double off, double y, double half, double tall)
        {
            bool ax = dir is 'E' or 'W'; int sgn = dir is 'E' or 'S' ? 1 : -1; double mid = ax ? t.Z : t.X;
            var w = new Way { T = t, Cell = M.Fl((mid + off) / Cs) }; w.Line = (w.Cell + .5) * Cs; w.D = new TowerDoor { AlongX = ax, Sgn = sgn, T = w.Line - mid, Half = half, Y0 = y - .35, Y1 = y + tall };
            for (; w.K < 30; w.K++) { var (cx, cz) = w.At; if (CellDist(t, cx, cz) >= Tower.Rout + .01) break; }
            w.Start = w.K * Cs; w.D.End = w.Start + .2; t.Doors.Add(w.D); return w;
        }
        void DeckExit(Way w, double y, double half = 1.9)
        {
            double c = w.D.AlongX ? w.T.X : w.T.Z, reach = w.Start + 1.2, from = w.D.Sgn > 0 ? c + Out - .2 : c - Out + .2, to = w.D.Sgn > 0 ? c + reach : c - reach, a = Math.Min(from, to), b = Math.Max(from, to);
            if (w.D.AlongX) Walk(a, w.Line - half, b, w.Line + half, y, y, cage: true); else Walk(w.Line - half, a, w.Line + half, b, y, y, cage: true);
        }
        var links = new[] { ('E', 2.25, 'W'), ('N', -2.25, 'S'), ('W', -6.75, 'E') };
        for (int n = 0; n < 3; n++)
        {
            var (da, off, db) = links[n]; double y = g.Towers[n].Top;
            var a = Door(g.Towers[n], da, off, y, 1.9, 4.2); var b = Door(g.Towers[n + 1], db, off, y, 1.9, 4.2); DeckExit(a, y);
            int x0 = Math.Min(a.At.X, b.At.X), x1 = Math.Max(a.At.X, b.At.X), z0 = Math.Min(a.At.Z, b.At.Z), z1 = Math.Max(a.At.Z, b.At.Z);
            var r = new Region { Id = "tw_bridge_" + n, X = x0, Z = z0, W = x1 - x0 + 1, H = z1 - z0 + 1, Floor = y, Ceil = y + 1.3, Name = "Sky Bridge", Outdoor = true, NoTorches = true, Corridor = true, Bridge = true }; g.Regions.Add(r);
            g.Bridges.Add(new SkyBridge { X0 = r.X * Cs, Z0 = r.Z * Cs, X1 = (r.X + r.W) * Cs, Z1 = (r.Z + r.H) * Cs, Y = y });
            Foe("knight", (r.X + r.W / 2.0) * Cs, (r.Z + r.H / 2.0) * Cs, y);
        }
        var gate = Door(g.Towers[0], 'S', 0, 0, 4.2, 7);
        g.Regions.Add(new Region { Id = "tower_gate", X = gate.Cell - 1, Z = g.Towers[0].Cz + gate.K, W = 3, H = 4, Ceil = 8, Name = "Tower Gate" });
        double top = g.Towers[3].Top; var exit = Door(g.Towers[3], 'N', -2.25, top, 2.2, 5); int ez = exit.At.Z;
        g.Regions.Add(new Region { Id = "tw_exit_corr", X = exit.Cell - 1, Z = ez - 1, W = 2, H = 2, Floor = top, Ceil = top + 5, Corridor = true });
        var ex = new Region { Id = "exit_room", X = exit.Cell - 4, Z = ez - 10, W = 8, H = 9, Floor = top, Ceil = top + 9, Theme = "blood", Name = "Moon Throne", Banner = true, Carpet = 3 }; g.Regions.Add(ex);
        DeckExit(exit, top, 2.2);

        // windows for the moonlight, two rows, clear of the doors
        foreach (var t in g.Towers)
            for (int i = 0; i < 8; i++)
            {
                double a = (i + .5) / 8 * Math.PI * 2;
                foreach (double y in new[] { t.Base + 3.5 + i % 2 * 2, t.Base + 10 + i % 2 * 1.5 })
                {
                    bool near = t.Doors.Any(d => { double q = a - (d.AlongX ? d.Sgn > 0 ? 0 : Math.PI : d.Sgn > 0 ? Math.PI / 2 : -Math.PI / 2); return Math.Abs(Math.Atan2(Math.Sin(q), Math.Cos(q))) < .45 && y + 3.4 > d.Y0 - 1.5 && y < d.Y1 + 1.5; });
                    if (!near) t.Windows.Add(new TowerWindow { A = a, Y0 = y, Y1 = y + 3.4, Half = 1 });
                }
            }

        // knights hold the ramps, demon archers the landings and top decks
        for (int n = 0; n < 4; n++)
        {
            var t = g.Towers[n];
            for (int k = 0; k < 4; k++)
            {
                if (n == 0 && k == 0) continue; // let the player get going first
                double f = rng.Range(.3, .7), y = t.Base + (k + f) * Rise, s = -In + 2 * In * f;
                var (x, z) = k switch { 0 => (t.X + s, t.Z - B), 1 => (t.X + B, t.Z + s), 2 => (t.X - s, t.Z + B), _ => (t.X - B, t.Z - s) };
                Foe(k >= 2 && rng.Next() < .35 ? "archer" : "knight", x, z, y);
            }
            Foe("archer", t.X + B, t.Z + B, t.Base + 2 * Rise); Foe("archer", t.X - B, t.Z + B, t.Base + 3 * Rise); Foe("archer", t.X + 6, t.Z + 5, t.Top);
            if (n > 0) Foe("knight", t.X + 2, t.Z - 2, t.Base);
        }
        Foe("knight", g.Towers[0].X + 4, g.Towers[0].Z - 3, 0);
        Foe("knight", (ex.X + ex.W * .3) * Cs, (ex.Z + ex.H * .45) * Cs, top); Foe("knight", (ex.X + ex.W * .7) * Cs, (ex.Z + ex.H * .45) * Cs, top);
        return g;
    }
}
