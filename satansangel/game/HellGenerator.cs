using System;
using System.Linq;
namespace Bloodkeep;

/// <summary>Hell: a cave of black rock, the Ash Plain with burning caves on both sides, the River of Fire with one narrow bridge, the Hall of Fire
/// with ledges climbing to the skull key, and behind the door of flesh the pit where Satan waits.</summary>
public static class HellGenerator
{
    const double Cs = Level.Cell;
    public static CastlePlan Generate(Rng rng)
    {
        var g = new CastlePlan { StartId = "hell_start", ExitId = "flesh_gate" };
        Region Room(string id, int x, int z, int w, int h, double ceil, string name, double floor = 0)
        {
            var r = new Region { Id = id, X = x, Z = z, W = w, H = h, Floor = floor, FloorEnd = floor, Ceil = ceil, Theme = "hell", NoTorches = true, Name = name };
            g.Regions.Add(r); return r;
        }
        void Lava(string id, int x, int z, int w, int h, double ceil, string name) { var r = Room(id, x, z, w, h, ceil, name); r.Pit = r.Lava = true; r.PitFloor = -5; }
        void Cave(string id, int x, int z, int w, int h, double ceil, bool mouth = false) { var r = Room(id, x, z, w, h, ceil, "Burning Caves"); r.NoTorches = false; r.Cave = true; r.Corridor = mouth; }

        Room("hell_start", 36, 66, 10, 8, 16, "Hell");
        Room("hell_corr", 39, 62, 4, 4, 10, "Hell").Corridor = true;
        Room("ash_plain", 24, 48, 34, 14, 26, "The Ash Plain");
        // the river: its middle two rows are always lava, the outer ones come and go
        Room("river_bank", 24, 44, 34, 4, 26, "River of Fire");
        Room("rock_bridge", 40, 44, 3, 4, 26, "River of Fire");
        int top = 1, bot = 1, runX = 24, run = -1, k = 0;
        for (int x = 24; x <= 58; x++)
        {
            bool gap = x is >= 40 and <= 42 or 58;
            if (!gap) { if (rng.Next() < .35) top = 1 - top; if (rng.Next() < .35) bot = 1 - bot; }
            int key = gap ? -1 : top * 2 + bot;
            if (key == run) continue;
            if (run >= 0) Lava("lava_r" + k++, runX, 44 + (run > 1 ? 0 : 1), x - runX, 2 + (run > 1 ? 1 : 0) + run % 2, 26, "River of Fire");
            run = key; runX = x;
        }
        Room("fire_hall", 24, 28, 20, 16, 30, "The Hall of Fire");
        Room("pool_shore", 44, 36, 6, 8, 30, "The Hall of Fire");
        k = 0;
        foreach (var (x, z, w, h) in new[] { (45, 37, 4, 6), (44, 38, 1, 3), (49, 40, 1, 2), (46, 36, 2, 1), (45, 43, 2, 1), (48, 42, 1, 1) }) Lava("lava_pool" + k++, x, z, w, h, 30, "The Hall of Fire");
        Cave("cave_w_mouth", 21, 54, 3, 2, 6, true);
        k = 0; foreach (var (x, z, w, h, c) in new[] { (13, 50, 8, 6, 7), (15, 56, 6, 4, 6), (11, 52, 2, 4, 5), (16, 47, 4, 3, 5), (19, 53, 2, 4, 6) }) Cave("cave_w" + k++, x, z, w, h, c);
        Cave("cave_e_mouth", 58, 52, 3, 2, 6, true);
        k = 0; foreach (var (x, z, w, h, c) in new[] { (61, 48, 7, 5, 7), (62, 53, 7, 5, 6), (68, 50, 2, 4, 5), (61, 58, 4, 3, 5) }) Cave("cave_e" + k++, x, z, w, h, c);
        var ramp = Room("terrace_ramp", 50, 36, 8, 8, 30, "The Hall of Fire"); ramp.SlopesNorth = true; ramp.FloorEnd = 5;
        Room("terrace", 44, 28, 14, 8, 30, "The Burning Terrace", 5);
        Room("flesh_gate", 36, 20, 10, 8, 14, "The Flesh Door");
        Room("flesh_pass", 41, 19, 1, 1, 8, "Satan's Pit").Corridor = true;
        Room("satan_arena", 28, 3, 26, 16, 34, "Satan's Pit").Arena = true;

        void Ledge(double x0, double z0, double x1, double z1, double y0, double y1) =>
            g.Catwalks.Add(new CatwalkSpec { Id = "hl_" + g.Catwalks.Count, Theme = "rock", Cx0 = x0 / Cs, Cz0 = z0 / Cs, Cx1 = x1 / Cs, Cz1 = z1 / Cs, Y0 = y0, Y1 = y1, Slope = y0 == y1 ? 0 : 1, Thickness = 1.2, Railings = false, Pillars = false });
        void Foe(string type, double x, double z, double y) => g.Spawns.Add(new SpawnSpec { Type = type, Cx = x / Cs, Cz = z / Cs, Y = y, Yaw = rng.Range(0, Math.PI * 2) });
        // rock ledges climb the west wall of the hall to the skull key
        const double wx = 109.5;
        Ledge(wx, 186, wx + 4.5, 196, 0, 3); Ledge(wx, 176, wx + 6, 186, 3, 3);
        Ledge(wx, 164, wx + 4.5, 176, 3, 6); Ledge(wx, 154, wx + 6, 164, 6, 6);
        Ledge(wx, 142, wx + 4.5, 154, 6, 9); Ledge(wx, 128, wx + 9, 142, 9, 9);
        g.KeyPos = ((wx + 4.5) / Cs, 134 / Cs); g.KeyY = 9;
        Ledge(184, 150, 196, 160, 3, 3); // a shelf over the lava pool

        foreach (var (x, z) in new[] { (38, 70), (44, 70), (28, 52), (54, 52), (34, 58), (48, 58), (28, 32), (40, 40), (34, 30), (48, 30), (55, 30), (38, 24), (44, 24), (31, 8), (51, 8), (31, 16), (51, 16) })
            g.Braziers.Add((x + .5, z + .5, z < 36 && x >= 44 && z >= 28 ? 5 : 0));
        foreach (var r in g.Regions) if (r.Lava) for (int x = r.X + 1; x < r.X + r.W; x += 4) g.Glows.Add(new V3((x + .5) * Cs, .8, (r.Z + r.H / 2.0) * Cs));

        void Some(int n, double chance, string a, string b, double x0, double x1, double z0, double z1, double y)
        {
            for (int i = 0; i < n; i++) { string t = a == b || rng.Next() < chance ? a : b; double x = rng.Range(x0, x1), z = rng.Range(z0, z1); Foe(t, x, z, y); }
        }
        Some(10, .4, "crawler", "husk", 112, 255, 220, 275, 0);
        Some(8, .5, "brute", "husk", 112, 190, 130, 195, 0);
        Some(4, 1, "crawler", "crawler", 205, 255, 130, 155, 5);
        Foe("brute", wx + 4, 182, 3); Foe("husk", wx + 3, 158, 6); Foe("brute", wx + 5, 136, 9);
        Some(3, 1, "husk", "husk", 166, 202, 94, 118, 0);
        // boulders to weave round in the caves, and a few creatures lurking there
        foreach (var r in g.Regions.Where(r => r.Cave && !r.Corridor).ToList())
        {
            for (int i = 0; i < r.W * r.H / 14; i++)
            {
                double bx = r.X + .6 + rng.Next() * (r.W - 1.2), bz = r.Z + .6 + rng.Next() * (r.H - 1.2), s = .25 + rng.Next() * .22;
                g.Obstacles.Add(new ObstacleSpec { Id = "boulder_" + g.Obstacles.Count, Kind = "rubble", Theme = "hell", Cx0 = bx - s, Cz0 = bz - s, Cx1 = bx + s, Cz1 = bz + s, MaxY = .8 + rng.Next() * 1.4 });
            }
            if (r.W * r.H >= 24) Foe(rng.Next() < .5 ? "crawler" : "husk", (r.X + r.W / 2.0) * Cs, (r.Z + r.H / 2.0) * Cs, 0);
        }
        Foe("satan", 41.5 * Cs, 7 * Cs, 0); g.Spawns[^1].Yaw = Math.PI; // at the far end, facing the door
        return g;
    }
}
