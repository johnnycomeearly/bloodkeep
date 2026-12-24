using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>A golden temple on the cloud plain. On top of its flat roof stands a dome (wide temples) or a sloped roof; both are solid.</summary>
public sealed class Temple
{
    public double X0, Z0, X1, Z1, FloorY, RoofY, WalkY, X, Z, Peak;
    public bool Dome, HasKey;
    /// <summary>Dome: radius, height of its foot, tip of the spire.</summary>
    public double R, DomeBase, Spire;
    /// <summary>Sloped roof: does its ridge run along x, how wide, how long, how high.</summary>
    public bool AlongX; public double Span, Len, Rise;
}

/// <summary>The Golden Clouds: a wide plain of cloud with golden temples on it, six clouds climbing to the highest one, and more floating free.
/// The huge golden gate in the north opens into the throne room.</summary>
public static class HeavenGenerator
{
    const double Cs = Level.Cell, H = 56;
    public static CastlePlan Generate(Rng rng)
    {
        var g = new CastlePlan { StartId = "heaven_gate", ExitId = "gate_court" };
        void Room(string id, int x, int z, int w, int h, double tall, string theme, string name) => g.Regions.Add(new Region { Id = id, X = x, Z = z, W = w, H = h, Floor = H, Ceil = H + tall, Theme = theme, Outdoor = true, NoTorches = true, Name = name });
        Room("heaven_gate", 37, 70, 8, 6, 30, "cloud", "The Golden Clouds");
        Room("cloud_plain", 20, 22, 42, 48, 30, "cloud", "The Golden Clouds");
        Room("gate_court", 35, 14, 12, 8, 30, "cloud", "The Golden Gate");
        Room("gate_porch", 41, 13, 1, 1, 14, "gold", "Throne of Heaven"); g.Regions[^1].Corridor = true;
        Room("throne_room", 33, 2, 16, 11, 22, "gold", "Throne of Heaven");
        void Cloud(double x0, double z0, double x1, double z1, double y0, double y1, int slope = 0) =>
            g.Catwalks.Add(new CatwalkSpec { Id = "cl_" + g.Catwalks.Count, Theme = "cloud", Cx0 = x0 / Cs, Cz0 = z0 / Cs, Cx1 = x1 / Cs, Cz1 = z1 / Cs, Y0 = y0, Y1 = y1, Slope = slope, Thickness = 1.4, Railings = false, Pillars = false });
        void Foe(string type, double x, double z, double y) => g.Spawns.Add(new SpawnSpec { Type = type, Cx = x / Cs, Cz = z / Cs, Y = y, Yaw = rng.Range(0, Math.PI * 2) });

        // the way up on foot: six clouds going north, each 4 m higher, joined by cloud ramps
        var route = new List<(double X, double Z, double Y, double R)>(); var ramps = new List<(double X0, double Z0, double X1, double Z1)>();
        double cx = 150 + rng.Range(-25, 25), cz = 292, y = H;
        for (int k = 0; k < 6; k++)
        {
            const double L = 12, half = 2.6; double R = k == 5 ? 9 : 7;
            Cloud(cx - half, cz - L, cx + half, cz, y, y + 4, 1); ramps.Add((cx - half, cz - L, cx + half, cz));
            cx += rng.Range(-(R - 3.5), R - 3.5); double mz = cz - L - R; y += 4;
            Cloud(cx - R, mz - R, cx + R, mz + R, y, y); route.Add((cx, mz, y, R));
            cz = mz - R;
        }

        bool Clear(double x0, double z0, double x1, double z1, double pad) => !ramps.Any(r => x1 + pad > r.X0 && x0 - pad < r.X1 && z1 + pad > r.Z0 && z0 - pad < r.Z1)
            && !route.Any(r => x1 + pad > r.X - r.R && x0 - pad < r.X + r.R && z1 + pad > r.Z - r.R && z0 - pad < r.Z + r.R)
            && !g.Temples.Any(t => x1 + pad > t.X0 && x0 - pad < t.X1 && z1 + pad > t.Z0 && z0 - pad < t.Z1);
        void Block(string kind, double x0, double z0, double x1, double z1, double y0, double y1) =>
            g.Obstacles.Add(new ObstacleSpec { Id = "tp_" + g.Obstacles.Count, Kind = kind, Theme = "gold", Cx0 = x0 / Cs, Cz0 = z0 / Cs, Cx1 = x1 / Cs, Cz1 = z1 / Cs, MinY = y0, MaxY = y1 });
        int want = 3 + M.Fl(rng.Next() * 3);
        for (int tries = 0; tries < 60 && g.Temples.Count < want; tries++)
        {
            double w = rng.Range(9, 18), d = rng.Range(9, 15), tall = rng.Range(5, 9), x0 = rng.Range(98, 270 - w), z0 = rng.Range(115, 300 - d), x1 = x0 + w, z1 = z0 + d;
            if (!Clear(x0, z0, x1, z1, 4)) continue;
            const double inset = 1.2, cr = .55;
            // two broad steps, low enough to walk straight up
            Block("temple_step", x0, z0, x1, z1, H - .3, H + .4);
            Block("temple_step", x0 + inset, z0 + inset, x1 - inset, z1 - inset, H - .3, H + .8);
            double ix0 = x0 + inset + .6, iz0 = z0 + inset + .6, ix1 = x1 - inset - .6, iz1 = z1 - inset - .6, roof = H + .8 + tall;
            int nx = Math.Max(2, (int)M.Round((ix1 - ix0) / 3.2)), nz = Math.Max(2, (int)M.Round((iz1 - iz0) / 3.2));
            void Column(double x, double z) => Block("temple_column", x - cr, z - cr, x + cr, z + cr, H + .8, roof);
            for (int k = 0; k <= nx; k++)
            {
                double x = ix0 + (ix1 - ix0) * k / nx;
                Column(x, iz0);
                if (Math.Abs(x - (ix0 + ix1) / 2) > 1.8) Column(x, iz1); // the doorway
            }
            for (int k = 1; k < nz; k++) { double z = iz0 + (iz1 - iz0) * k / nz; Column(ix0, z); Column(ix1, z); }
            var t = new Temple { X0 = x0, Z0 = z0, X1 = x1, Z1 = z1, X = (x0 + x1) / 2, Z = (z0 + z1) / 2, FloorY = H + .8, RoofY = roof + .8, WalkY = roof + .8 + .3 };
            Block("temple_roof", x0 + inset * .5, z0 + inset * .5, x1 - inset * .5, z1 - inset * .5, roof, t.WalkY);
            if (Math.Min(w, d) > 12) { t.Dome = true; t.R = Math.Min(w, d) * .3; t.DomeBase = t.WalkY + 1.6; t.Peak = t.DomeBase + t.R; t.Spire = t.Peak + 2.3; }
            else { t.AlongX = w >= d; t.Span = (t.AlongX ? d : w) - .4; t.Len = (t.AlongX ? w : d) - .4; t.Rise = t.Span * .28; t.Peak = t.WalkY + t.Rise; }
            g.Temples.Add(t);
        }

        // the large golden key lies on the highest cloud, or in one of the temples
        var top = route[^1]; g.KeyPos = (top.X / Cs, top.Z / Cs); g.KeyY = top.Y;
        if (g.Temples.Count > 0 && rng.Next() < .5)
        {
            var t = g.Temples[M.Fl(rng.Next() * g.Temples.Count)];
            g.KeyPos = (t.X / Cs, t.Z / Cs); g.KeyY = t.FloorY; t.HasKey = true;
        }

        // more floating clouds, to fly to
        var free = new List<(double X, double Z, double Y, double R)>();
        for (int i = 0; i < 14; i++)
        {
            double x = rng.Range(100, 270), z = rng.Range(110, 300), fy = H + rng.Range(5, 20), R = rng.Range(4, 9);
            if (route.Any(r => M.Hypot(r.X - x, r.Z - z) < r.R + R + 6) || free.Any(r => M.Hypot(r.X - x, r.Z - z) < r.R + R + 5)) continue;
            Cloud(x - R, z - R, x + R, z + R, fy, fy); free.Add((x, z, fy, R));
        }

        for (int i = 0; i < 9; i++) { double x = rng.Range(110, 260), z = rng.Range(120, 290); Foe("angel", x, z, H); }
        foreach (var r in route) if (rng.Next() < .6) { double x = r.X + rng.Range(-2, 2), z = r.Z + rng.Range(-2, 2); Foe("cherub", x, z, r.Y); }
        foreach (var r in free) Foe(rng.Next() < .55 ? "cherub" : "angel", r.X, r.Z, r.Y);
        for (int i = 0; i < 3; i++) { double x = rng.Range(170, 200), z = rng.Range(70, 92); Foe("angel", x, z, H); }
        g.Throne = new V3(41 * Cs, H, 3.6 * Cs);
        return g;
    }
}
