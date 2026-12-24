using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

public sealed class Platform { public int X, Z, W, H; public double Y; public string? Theme; }
public sealed class Region
{
    public string Id = "", Theme = "stone", Name = "";
    public int X, Z, W, H, Level;
    public double Floor, FloorEnd, Ceil, PitFloor = -6, Carpet;
    public bool Outdoor, Pit, Corridor, Banner, Chains;
    /// <summary>Only in the towers: part of a round tower (no square walls), or a bridge in the sky.</summary>
    public bool NoWalls, NoTorches, Bridge;
    /// <summary>Only in hell: a pit of lava, a cave, Satan's pit, or a floor that climbs north from Floor to FloorEnd.</summary>
    public bool Lava, Cave, Arena, SlopesNorth;
    /// <summary>The way from the level before.</summary>
    public bool Passage;
    public Platform[]? Platforms;
}
public sealed class CatwalkSpec { public string Id = "", Theme = "stone"; public double Cx0, Cz0, Cx1, Cz1, Y0, Y1, Thickness = .6; public int Slope; public bool Stairs, Railings = true, Pillars = true, Canopy, Branch, Cage; }
public sealed class ObstacleSpec { public string Id = "", Kind = "", Theme = "stone"; public bool Cover; public double Cx0, Cz0, Cx1, Cz1, MinY, MaxY; }
public sealed class PropSpec { public string Kind = ""; public double Cx, Cz, Rot, W, D; public bool Solid = true; }
public sealed class SpawnSpec { public string Type = ""; public double Cx, Cz, Yaw; public double? Y; public bool Perch; }

/// <summary>Everything the random level maker decides. The order of random numbers must stay exactly as it is,
/// or the same seed would no longer give the same level as the browser game.</summary>
public sealed class CastlePlan
{
    public readonly List<Region> Regions = new();
    public readonly List<CatwalkSpec> Catwalks = new();
    public readonly List<ObstacleSpec> Obstacles = new();
    public readonly List<(int X, int Z)> Pillars = new();
    public readonly List<(double Cx, double Cz, double? Y)> Braziers = new();
    public readonly List<PropSpec> Props = new();
    public readonly List<SpawnSpec> Spawns = new();
    public readonly List<(double Cx, double Cz)> Bones = new();
    /// <summary>Hanging lanterns, in metres.</summary>
    public readonly List<V3> Lanterns = new();
    /// <summary>The light rising off the lava, in metres.</summary>
    public readonly List<V3> Glows = new();
    public readonly List<Tower> Towers = new(); public readonly List<SkyBridge> Bridges = new();
    public (double Cx, double Cz) KeyPos; public string StartId = "drawbridge", ExitId = "exit_room";
    /// <summary>Only in the clouds: the temples, the height the key lies at, and the throne.</summary>
    public readonly List<Temple> Temples = new(); public double? KeyY; public V3 Throne;
}

/// <summary>Makes a random castle, or a demon forest: both have the same flow of rooms. What only the forest has is in ForestGenerator.cs.</summary>
public sealed partial class CastleGenerator
{
    const int SIZE = 82;
    sealed class Kind
    {
        public string Theme = "stone"; public bool Outdoor, Banner, Chains, Altar, Sarcophagi; public int C0, C1, T0, T1; public string[] Names = Array.Empty<string>(); public double Carpet;
    }
    static readonly Dictionary<string, Kind> Kinds = new()
    {
        ["courtyard"] = new() { Theme = "courtyard", Outdoor = true, C0 = 14, C1 = 17, Names = new[] { "Moonlit Courtyard", "Broken Parade Ground" } },
        ["yard"] = new() { Theme = "stone", Outdoor = true, C0 = 14, C1 = 16, Names = new[] { "Garrison Yard", "Siege Yard" } },
        ["hall"] = new() { Theme = "stone", C0 = 11, C1 = 14, Names = new[] { "Great Hall", "Hall of Banners", "Feast Hall" }, Banner = true, Carpet = 2.6 },
        ["chapel"] = new() { Theme = "blood", C0 = 10, C1 = 13, Names = new[] { "Ruined Chapel", "Bloody Chapel" }, Banner = true, Carpet = 2.4, Altar = true },
        ["crypt"] = new() { Theme = "crypt", C0 = 6, C1 = 8, Names = new[] { "Bone Crypt", "Ossuary", "Catacomb Hall" }, Chains = true, Sarcophagi = true },
        ["pit"] = new() { Theme = "blood", Outdoor = true, C0 = 15, C1 = 17, Names = new[] { "Sunken Blood Yard", "Slaughter Yard" } },
    };
    sealed class Walk { public CatwalkSpec Spine = null!; public double H; public bool AlongX; }
    sealed class Room { public string Role = "", KindName = ""; public Kind Kd = null!; public Region R = null!; public int Depth; public readonly List<Walk> Walks = new(), Canopy = new(); public readonly List<(int X, int Z, int S)> Trunks = new(); public (int z0, int z1) LedgeFar, LedgeNear; }

    readonly Rng rng; readonly bool forest;
    CastlePlan g = null!;
    byte[] occ = null!, walkMask = null!, solid = null!;
    readonly List<Room> rooms = new();
    readonly HashSet<int> blocked = new(); int cwId;

    CastleGenerator(Rng r, bool f) { rng = r; forest = f; }
    public static CastlePlan Generate(Rng rng, bool forest = false)
    {
        for (int i = 0; i < 40; i++) { var p = new CastleGenerator(rng, forest).Try(); if (p != null) return p; }
        throw new Exception("Level generation failed");
    }

    static bool Inb(int x, int z) => x >= 0 && z >= 0 && x < SIZE && z < SIZE;
    Region Add(Region r)
    {
        g.Regions.Add(r);
        for (int z = r.Z; z < r.Z + r.H; z++) for (int x = r.X; x < r.X + r.W; x++) if (Inb(x, z)) occ[z * SIZE + x] = 1;
        return r;
    }
    bool IsFree(int x, int z, int w, int h, int pad)
    {
        if (x - pad < 1 || z - pad < 1 || x + w + pad > SIZE - 1 || z + h + pad > SIZE - 1) return false;
        for (int cz = z - pad; cz < z + h + pad; cz++) for (int cx = x - pad; cx < x + w + pad; cx++) if (occ[cz * SIZE + cx] != 0) return false;
        return true;
    }
    string PickKey(params string[] keys) => keys[(int)Math.Floor(rng.Next() * keys.Length)];
    void Corr(string id, int x, int z, int w, int h) => Add(new Region { Id = id, X = x, Z = z, W = w, H = h, Theme = forest ? "forest" : "crypt", Ceil = forest ? 34 : 7, Corridor = true });
    Room MakeRoom(string role, string kind, int x, int z, int w, int h, int depth)
    {
        var kd = (forest ? ForestKinds : Kinds)[kind];
        double ceil = rng.Int(kd.C0, kd.C1);
        string name = kd.Names[(int)Math.Floor(rng.Next() * kd.Names.Length)];
        var r = Add(new Region { Id = role + "_" + rooms.Count, X = x, Z = z, W = w, H = h, Ceil = ceil, Theme = kd.Theme, Outdoor = kd.Outdoor, Name = name, Banner = kd.Banner, Carpet = kd.Carpet, Chains = kd.Chains });
        var room = new Room { Role = role, KindName = kind, Kd = kd, R = r, Depth = depth };
        rooms.Add(room);
        return room;
    }

    /// <summary>The fixed way in: drawbridge, gatehouse, entry corridor.</summary>
    void CastleStart()
    {
        Add(new Region { Id = "drawbridge_entry", X = 34, Z = 77, W = 8, H = 3, Ceil = 14, Outdoor = true, Theme = "courtyard", Name = "Castle Drawbridge" });
        Add(new Region { Id = "drawbridge", X = 30, Z = 70, W = 16, H = 7, Ceil = 16, Outdoor = true, Pit = true, PitFloor = -7.5, Theme = "courtyard", Name = "Castle Drawbridge", Platforms = new[] { new Platform { X = 37, Z = 70, W = 2, H = 7, Y = 0, Theme = "stone" } } });
        Add(new Region { Id = "gatehouse", X = 34, Z = 66, W = 8, H = 4, Ceil = 8, Theme = "stone", Name = "Outer Gatehouse" });
        Add(new Region { Id = "entry_corridor", X = 36, Z = 62, W = 4, H = 4, Ceil = 14, Outdoor = true, Theme = "courtyard", Corridor = true });
        g.Obstacles.Add(new ObstacleSpec { Id = "db_rail_w", Kind = "drawbridge_rail", Cx0 = 36.96, Cz0 = 70, Cx1 = 37.09, Cz1 = 77, MinY = 0, MaxY = 1.15 });
        g.Obstacles.Add(new ObstacleSpec { Id = "db_rail_e", Kind = "drawbridge_rail", Cx0 = 38.91, Cz0 = 70, Cx1 = 39.04, Cz1 = 77, MinY = 0, MaxY = 1.15 });
    }

    CastlePlan? Try()
    {
        g = new CastlePlan();
        occ = new byte[SIZE * SIZE]; walkMask = new byte[SIZE * SIZE];
        if (forest) ForestStart(); else CastleStart();

        int hAh = rng.Int(14, 18), c1h = rng.Int(4, 6), hBh = rng.Int(14, 16), c2h = rng.Int(6, 7), exh = rng.Int(10, 11);
        int hAw = rng.Int(18, 26);
        int hAx = Math.Max(3, Math.Min(SIZE - 3 - hAw, 38 - (hAw >> 1) + rng.Int(-3, 3)));
        var hubA = MakeRoom("hubA", forest ? PickKey("glade", "grove", "ridge", "hollow") : PickKey("courtyard", "yard", "hall"), hAx, 62 - hAh, hAw, hAh, 1);
        int hBw = rng.Int(20, 28);
        int hBx = Math.Max(3, Math.Min(SIZE - 3 - hBw, 38 - (hBw >> 1) + rng.Int(-3, 3)));
        int c1x = rng.Int(Math.Max(hubA.R.X + 2, hBx + 2), Math.Min(hubA.R.X + hAw - 6, hBx + hBw - 6));
        int c1z = hubA.R.Z - c1h;
        Corr("corr_1", c1x, c1z, 4, c1h);
        var hubB = MakeRoom("hubB", forest ? PickKey("glade", "grove", "ridge", "hollow") : PickKey("hall", "chapel", "pit", "crypt"), hBx, c1z - hBh, hBw, hBh, 2);
        int exw = rng.Int(14, 20);
        int c2x = rng.Int(hubB.R.X + 2, hubB.R.X + hBw - 6);
        int c2z = hubB.R.Z - c2h;
        Corr("corr_2", c2x, c2z, 4, c2h);
        int exx = Math.Max(3, Math.Min(SIZE - 3 - exw, c2x + 2 - (exw >> 1)));
        var exit = MakeRoom("exit", forest ? "glade" : "hall", exx, c2z - exh, exw, exh, 3);
        exit.R.Id = "exit_room"; exit.R.Name = forest ? "Heartwood Hollow" : "Throne Room"; exit.R.Carpet = forest ? 0 : 3; exit.R.Banner = !forest; if (forest) exit.R.Ceil = 36;
        if (exit.R.Z < 3) return null;
        exit.R.Outdoor = false;

        int keySide = rng.Sign();
        if (!KeyRoom(hubA, keySide)) return null;
        SideRoom(hubA, -keySide, 1);
        if (rng.Next() < .85) SideRoom(hubB, rng.Sign(), 2);
        if (rng.Next() < .5) SideRoom(hubB, rng.Sign(), 2);

        foreach (var room in rooms)
        {
            if (room.Role == "key") continue;
            bool want = room.Role is "hubA" or "hubB" || (forest ? room.KindName == "ridge" || room.KindName is "grove" or "thicket" && rng.Next() < .5 : room.Role == "exit" && rng.Next() < .3);
            if (want && rng.Next() < .92) Walkway(room);
        }
        return Fill(exit);
    }

    bool KeyRoom(Room hub, int keySide)
    {
        for (int tries = 0; tries < 40; tries++)
        {
            int side = tries < 20 ? keySide : -keySide;
            bool flip = rng.Next() < .5;
            int kw = rng.Int(12, 14), kh = 19, clen = rng.Int(3, 6);
            int corrZ = rng.Int(hub.R.Z + 1, hub.R.Z + hub.R.H - 4);
            int kz = flip ? corrZ - 1 : corrZ - 14;
            int cx0, kx;
            if (side < 0) { cx0 = hub.R.X - clen; kx = cx0 - kw; } else { cx0 = hub.R.X + hub.R.W; kx = cx0 + clen; }
            if (!IsFree(kx, kz, kw, kh, 1) || !IsFree(cx0, corrZ, clen, 4, 0)) continue;
            Corr("corr_key", cx0, corrZ, clen, 4);
            var kr = Add(new Region { Id = "key_room", X = kx, Z = kz, W = kw, H = kh, Ceil = forest ? 34 : 9, Theme = forest ? "forest" : "blood", Name = forest ? "The Hollow Ravine" : "The Crimson Abyss", Chains = !forest });
            string stone = forest ? "wood" : "blood";
            int bandZ = flip ? kz + 5 : kz + 6, pw = Math.Max(2, kw / 4), px = kx + ((kw - pw) >> 1);
            g.Regions.Add(new Region
            {
                Id = "key_chasm", X = kx, Z = bandZ, W = kw, H = 8, Ceil = kr.Ceil, Theme = kr.Theme, Pit = true, PitFloor = -9.5, Name = forest ? "The Black Ravine" : kr.Name,
                Platforms = new[] { new Platform { X = px, Z = bandZ + 1, W = pw, H = 2, Y = -.2, Theme = stone }, new Platform { X = px, Z = bandZ + 4, W = pw, H = 2, Y = -.3, Theme = stone } }
            });
            g.KeyPos = (kx + kw / 2.0, flip ? kz + kh - 2 : kz + 1.5);
            rooms.Add(new Room
            {
                Role = "key", KindName = "ravine", Kd = new Kind(), R = kr, Depth = 2,
                LedgeFar = (flip ? bandZ + 8 : kz, flip ? kz + kh : bandZ), LedgeNear = (flip ? kz : bandZ + 8, flip ? bandZ : kz + kh)
            });
            return true;
        }
        return false;
    }

    void SideRoom(Room hub, int side, int depth)
    {
        for (int tries = 0; tries < 25; tries++)
        {
            int clen = rng.Int(3, 6), rw = rng.Int(11, 16), rh = rng.Int(12, 18);
            int corrZ = rng.Int(hub.R.Z + 1, hub.R.Z + hub.R.H - 4);
            int rz = rng.Int(Math.Max(2, corrZ + 4 - rh), Math.Min(corrZ, 79 - rh));
            int cx0, rx;
            if (side < 0) { cx0 = hub.R.X - clen; rx = cx0 - rw; } else { cx0 = hub.R.X + hub.R.W; rx = cx0 + clen; }
            if (rx < 2 || rx + rw > SIZE - 2) continue;
            if (!IsFree(rx, rz, rw, rh, 1) || !IsFree(cx0, corrZ, clen, 4, 0)) continue;
            Corr("corr_s" + rooms.Count, cx0, corrZ, clen, 4);
            MakeRoom("side", forest ? PickKey("glade", "grove", "hollow", "thicket", "ridge") : PickKey("crypt", "chapel", "yard", "hall", "pit"), rx, rz, rw, rh, depth);
            return;
        }
    }

    void MarkWalk(CatwalkSpec c, int pad)
    {
        for (int cz = M.Fl(c.Cz0) - pad; cz <= (int)Math.Ceiling(c.Cz1) + pad; cz++) for (int cx = M.Fl(c.Cx0) - pad; cx <= (int)Math.Ceiling(c.Cx1) + pad; cx++) if (Inb(cx, cz)) walkMask[cz * SIZE + cx] = 1;
    }

    void Walkway(Room room)
    {
        var r = room.R;
        if (!forest && !r.Outdoor && r.Ceil < 12) return;
        double maxH = r.Outdoor ? 7 : Math.Min(7, r.Ceil - 5.5);
        if (!forest && maxH < 5.5) return;
        double H = M.Round((forest ? rng.Range(4, 6) : rng.Range(5.5, maxH)) * 10) / 10;
        int rampLen = (int)Math.Ceiling(H / .8);
        string theme = forest ? "wood" : r.Theme == "courtyard" ? "courtyard" : "stone";
        bool north = rng.Next() < .5;
        const double wid = 1.7;
        bool alongZ = r.H >= rampLen + (forest ? 6 : 7) && r.W >= (forest ? 12 : 14) && rng.Next() < .6;
        bool alongX = !alongZ && r.W >= rampLen + 14 && r.H >= 9;
        if (!alongZ && !alongX) return;
        var parts = new List<CatwalkSpec>();
        CatwalkSpec Mk(double x0, double z0, double x1, double z1, double y0, double y1, int slope, double thick) => new() { Id = "cw_" + cwId++, Theme = theme, Cx0 = x0, Cz0 = z0, Cx1 = x1, Cz1 = z1, Y0 = y0, Y1 = y1, Slope = slope, Thickness = thick };
        CatwalkSpec spine;
        double sz0 = north ? r.Z + 2 : r.Z + r.H - 2 - wid;
        if (alongZ)
        {
            double x0 = r.X + 4, x1 = r.X + r.W - 4;
            spine = Mk(x0, sz0, x1, sz0 + wid, H, H, 0, .6);
            parts.Add(spine);
            int n = rng.Next() < .65 ? 2 : 1;
            bool westFirst = rng.Next() < .5;
            for (int k = 0; k < n; k++)
            {
                double rx0 = (k == 0) == westFirst ? x0 : x1 - wid;
                var c = north ? Mk(rx0, spine.Cz1, rx0 + wid, spine.Cz1 + rampLen, 0, H, 1, .55) : Mk(rx0, spine.Cz0 - rampLen, rx0 + wid, spine.Cz0, 0, H, 2, .55);
                c.Stairs = !forest && rng.Next() < .5;
                parts.Add(c);
            }
        }
        else
        {
            bool two = r.W >= 2 * rampLen + 14 && rng.Next() < .6;
            double wx0 = r.X + 2, ex1 = r.X + r.W - 2, sx0 = wx0 + rampLen, sx1 = two ? ex1 - rampLen : ex1;
            spine = Mk(sx0, sz0, sx1, sz0 + wid, H, H, 0, .6);
            parts.Add(spine);
            var a = Mk(wx0, sz0, sx0, sz0 + wid, 0, H, 3, .55); a.Stairs = !forest && rng.Next() < .5; parts.Add(a);
            if (two) { var b = Mk(sx1, sz0, ex1, sz0 + wid, 0, H, 4, .55); b.Stairs = !forest && rng.Next() < .5; parts.Add(b); }
        }
        if (forest) { WalkwayTrunks(room, spine, alongZ, north); Branches(room, spine, parts, alongZ, Mk); }
        foreach (var c in parts) { g.Catwalks.Add(c); MarkWalk(c, 1); }
        room.Walks.Add(new Walk { Spine = spine, H = H });
    }

    bool NearDoor(Room room, int x, int z, int w, int h)
    {
        var r = room.R;
        foreach (var c in g.Regions)
        {
            if (!c.Corridor) continue;
            if (c.X + c.W < r.X - 1 || c.X > r.X + r.W + 1 || c.Z + c.H < r.Z - 1 || c.Z > r.Z + r.H + 1) continue;
            if (x - 3 < c.X + c.W && x + w + 3 > c.X && z - 3 < c.Z + c.H && z + h + 3 > c.Z) return true;
        }
        return false;
    }
    bool PitAt(int cx, int cz)
    {
        foreach (var r in g.Regions)
        {
            if (!r.Pit || cx < r.X || cz < r.Z || cx >= r.X + r.W || cz >= r.Z + r.H) continue;
            if (r.Platforms != null) foreach (var p in r.Platforms) if (cx >= p.X && cz >= p.Z && cx < p.X + p.W && cz < p.Z + p.H) return false;
            return true;
        }
        return false;
    }
    bool CellOpen(int cx, int cz) => Inb(cx, cz) && solid[cz * SIZE + cx] == 0 && walkMask[cz * SIZE + cx] == 0 && !PitAt(cx, cz);

    CastlePlan? Fill(Room exit)
    {
        blocked.Clear(); if (forest) foreach (var room in rooms) Canopy(room);
        foreach (var room in rooms)
        {
            if (room.Role == "key") continue;
            var r = room.R;
            if (forest) { Trunks(room); continue; }
            var rowsX = r.W < 12 ? new[] { r.X + 3 } : new[] { r.X + 3, r.X + r.W - 4 };
            int step = rng.Int(5, 7);
            foreach (int px in rowsX) for (int pz = r.Z + 3; pz < r.Z + r.H - 2; pz += step)
                {
                    int k = pz * SIZE + px;
                    if (NearDoor(room, px, pz, 1, 1) || walkMask[k] != 0 || blocked.Contains(k)) continue;
                    if (room.Role == "exit" && pz < r.Z + 4) continue;
                    g.Pillars.Add((px, pz)); blocked.Add(k);
                }
        }
        // broken walls, or stumps and logs, to hide behind
        var cover = new HashSet<int>();
        foreach (var room in rooms)
        {
            var r = room.R;
            if (room.Role == "key" || r.W * r.H < (forest ? 120 : 100)) continue;
            int want = Math.Min(forest ? 7 : 6, Math.Max(2, (int)M.Round(r.W * r.H / (forest ? 60.0 : 55))));
            for (int tries = 0; tries < 80 && want > 0; tries++)
            {
                string kind = !forest ? "rubble" : rng.Next() < .55 ? "stump" : "log"; bool stump = kind == "stump", flip = rng.Next() < .5;
                int w = flip || stump ? 1 : 2, h = flip && !stump ? 2 : 1;
                int x = rng.Int(r.X + 2, r.X + r.W - 2 - w), z = rng.Int(r.Z + 2, r.Z + r.H - 2 - h);
                if (NearDoor(room, x, z, w, h) || room.Role == "exit" && z < r.Z + 7) continue;
                bool bad = false;
                for (int cz = z - 1; cz < z + h + 1 && !bad; cz++) for (int cx = x - 1; cx < x + w + 1; cx++)
                    { int k = cz * SIZE + cx; if (blocked.Contains(k) || walkMask[k] != 0 || cover.Contains(k)) { bad = true; break; } }
                if (bad) continue;
                for (int cz = z; cz < z + h; cz++) for (int cx = x; cx < x + w; cx++) cover.Add(cz * SIZE + cx);
                double m = stump ? .08 : .05, thick = forest ? .42 : .38;
                g.Obstacles.Add(new ObstacleSpec
                {
                    Id = "cover_" + g.Obstacles.Count, Kind = kind, Theme = forest ? "wood" : "stone", Cover = true, MinY = 0, MaxY = stump ? M.Round(rng.Range(2.6, 3.4) * 10) / 10 : 2.5,
                    Cx0 = stump ? x + m : flip ? x + (1 - thick) / 2 : x + m, Cx1 = stump ? x + 1 - m : flip ? x + (1 + thick) / 2 : x + w - m,
                    Cz0 = stump || flip ? z + m : z + (1 - thick) / 2, Cz1 = stump ? z + 1 - m : flip ? z + h - m : z + (1 + thick) / 2
                });
                want--;
            }
        }
        // every open spot must be reachable from the start
        solid = new byte[SIZE * SIZE];
        Array.Fill(solid, (byte)1);
        foreach (var r in g.Regions) for (int cz = r.Z; cz < r.Z + r.H; cz++) for (int cx = r.X; cx < r.X + r.W; cx++) solid[cz * SIZE + cx] = 0;
        foreach (var (px, pz) in g.Pillars) solid[pz * SIZE + px] = 1;
        foreach (int c in cover) solid[c] = 1;
        var st = g.Regions.First(r => r.Id == g.StartId); // where the player starts
        int sx = st.X + (st.W >> 1), sz = st.Z + st.H - 1;
        var seen = new byte[SIZE * SIZE];
        var q = new List<int> { sz * SIZE + sx };
        seen[q[0]] = 1;
        for (int qi = 0; qi < q.Count; qi++)
        {
            int cx = q[qi] % SIZE, cz = q[qi] / SIZE;
            foreach (var (dx, dz) in Level.Dirs)
            {
                int nx = cx + dx, nz = cz + dz, ni = nz * SIZE + nx;
                if (!Inb(nx, nz) || seen[ni] != 0 || solid[ni] != 0) continue;
                seen[ni] = 1; q.Add(ni);
            }
        }
        if (q.Count < solid.Count(v => v == 0)) return null;
        var ex = exit.R;
        if (seen[(ex.Z + 1) * SIZE + ex.X + (ex.W >> 1)] == 0) return null;
        Decorate(ex);
        Enemies(sx, sz);
        return g;
    }

    void Decorate(Region ex)
    {
        var used = new List<(int x, int z)>();
        (int x, int z)? Find(Region r, double d, int margin)
        {
            for (int i = 0; i < 40; i++)
            {
                int m = Math.Min(margin, (Math.Min(r.W, r.H) >> 1) - 1);
                int cx = rng.Int(r.X + m, r.X + r.W - 1 - m), cz = rng.Int(r.Z + m, r.Z + r.H - 1 - m);
                if (!CellOpen(cx, cz) || used.Any(u => M.Hypot(u.x - cx, u.z - cz) < d)) continue;
                used.Add((cx, cz));
                return (cx, cz);
            }
            return null;
        }
        foreach (var room in rooms)
        {
            var r = room.R;
            int nB = Math.Max(1, (int)M.Round(r.W * r.H / (forest ? 75.0 : 110)));
            for (int i = 0; i < nB; i++) if (Find(r, 7, 2) is { } c) g.Braziers.Add((c.x + .5, c.z + .5, null));
            foreach (var w in room.Walks)
            {
                var sp = w.Spine;
                g.Braziers.Add((sp.Cx0 + 1, (sp.Cz0 + sp.Cz1) / 2, w.H));
                g.Braziers.Add((sp.Cx1 - 1, (sp.Cz0 + sp.Cz1) / 2, w.H));
            }
            if (room.Kd.Altar) g.Props.Add(new PropSpec { Kind = "altar", Cx = r.X + r.W / 2.0, Cz = r.Z + 1.5, W = 3.4, D = 1.6 });
            if (room.Kd.Sarcophagi) for (int i = 0; i < 3; i++)
                    if (Find(r, 6, 3) is { } c) g.Props.Add(new PropSpec { Kind = "sarcophagus", Cx = c.x + .5, Cz = c.z + .5, Rot = rng.Next() < .5 ? 0 : Math.PI / 2, W = 1.6, D = 2.6 });
            bool court = room.KindName == "courtyard";
            if ((court || room.KindName == "yard") && r.W >= 14)
            {
                int mx = M.Fl(r.X + r.W / 2.0), mz = M.Fl(r.Z + r.H / 2.0);
                if (CellOpen(mx, mz) && CellOpen(mx + 1, mz) && CellOpen(mx, mz + 1) && CellOpen(mx - 1, mz) && CellOpen(mx, mz - 1))
                {
                    g.Props.Add(new PropSpec { Kind = court ? "fountain" : "rack", Cx = mx + .5, Cz = mz + .5, Rot = Math.PI / 4, W = court ? 3.4 : 1.5, D = court ? 3.4 : 2.4 });
                    used.Add((mx, mz));
                }
            }
            if (room.KindName == "hall" || room.KindName == "yard") for (int i = 0; i < 2; i++)
                    if (Find(r, 6, 3) is { } c) g.Props.Add(new PropSpec { Kind = "rack", Cx = c.x + .5, Cz = c.z + .5, Rot = Math.PI / 4, W = 1.5, D = 2.4 });
            for (int i = 0; i < 2; i++) if (Find(r, 6, 2) is { } c) g.Bones.Add((c.x + .5, c.z + .5));
        }
        if (forest) g.Props.Add(new PropSpec { Kind = "altar", Cx = ex.X + ex.W / 2.0, Cz = ex.Z + 4, W = 3.4, D = 1.6 });
        else g.Props.Add(new PropSpec { Kind = "throne", Cx = ex.X + ex.W / 2.0, Cz = ex.Z + 4, W = 2.5, D = 2.1 });
    }

    static readonly (string, double)[][] Tiers =
    {
        new[] { ("ghoul", 5.0), ("knight", 3), ("stalker", 2), ("gargoyle", 2), ("warlock", 1) },
        new[] { ("ghoul", 2.0), ("knight", 3), ("stalker", 2), ("gargoyle", 3), ("warlock", 3), ("fiend", 1), ("juggernaut", 1) },
        new[] { ("knight", 2.0), ("stalker", 1), ("gargoyle", 3), ("warlock", 3), ("fiend", 2), ("juggernaut", 2), ("ghoul", 1) },
    };
    void Enemies(int sx, int sz)
    {
        var counts = new Dictionary<string, int>();
        int Count(string t) => counts.TryGetValue(t, out int n) ? n : 0;
        bool Capped(string t) => t == "fiend" && Count(t) >= 5 || t == "juggernaut" && Count(t) >= 3 || t == "sasquatch" && Count(t) >= 7;
        var taken = new List<(double x, double z)>();
        void Spawn(string type, double cx, double cz, double? y = null, bool perch = false)
        {
            counts[type] = Count(type) + 1;
            g.Spawns.Add(new SpawnSpec { Type = type, Cx = cx, Cz = cz, Y = y, Yaw = rng.Range(0, Math.PI * 2), Perch = perch });
            taken.Add((cx, cz));
        }
        bool Far(double cx, double cz, double d) => !taken.Any(t => M.Hypot(t.x - cx, t.z - cz) < d);
        string Weighted((string, double)[] table)
        {
            double total = 0;
            foreach (var (k, v) in table) if (!Capped(k)) total += v;
            if (total <= 0) return table[0].Item1;
            double r = rng.Next() * total;
            foreach (var (k, v) in table) { if (Capped(k)) continue; r -= v; if (r <= 0) return k; }
            return table[0].Item1;
        }
        foreach (var room in rooms)
        {
            var r = room.R;
            int n = room.Role == "key" ? 0 : Math.Max(3, Math.Min(12, (int)M.Round(r.W * r.H / 34.0)));
            if (room.Role == "hubB") n += 3;
            if (room.Role == "exit") n += 2;
            var tier = (forest ? ForestTiers : Tiers)[Math.Min(2, Math.Max(0, room.Depth - 1))];
            int heavy = 0;
            for (int i = 0, tries = 0; i < n && tries < 200; tries++)
            {
                int cx = rng.Int(r.X + 2, r.X + r.W - 3), cz = rng.Int(r.Z + 2, r.Z + r.H - 3);
                if (!CellOpen(cx, cz) || !Far(cx, cz, 2.2)) continue;
                if (M.Hypot(cx - sx, cz - sz) < 17) continue;
                string type = Weighted(tier);
                bool big = type is "fiend" or "juggernaut" or "sasquatch";
                if (big && heavy >= 2) continue;
                if (big) heavy++;
                Spawn(type, cx + .5, cz + .5);
                // wolves hunt in packs
                if (type == "wolf" && rng.Next() < .55) for (int k = 0; k < 2; k++)
                    {
                        int ox = cx + rng.Int(-2, 2), oz = cz + rng.Int(-2, 2);
                        if (CellOpen(ox, oz) && Far(ox, oz, 1.4)) { Spawn("wolf", ox + .5, oz + .5); i++; }
                    }
                i++;
            }
            // two or three on each high walkway, and they stay up there
            foreach (var c in room.Canopy)
            {
                var sp = c.Spine; int m = rng.Int(2, 3);
                for (int k = 0; k < m; k++)
                {
                    double t = (k + .5) / m, cx = c.AlongX ? sp.Cx0 + 1 + t * (sp.Cx1 - sp.Cx0 - 2) : (sp.Cx0 + sp.Cx1) / 2, cz = c.AlongX ? (sp.Cz0 + sp.Cz1) / 2 : sp.Cz0 + 1 + t * (sp.Cz1 - sp.Cz0 - 2);
                    Spawn(rng.Next() < .2 && !Capped("sasquatch") ? "sasquatch" : "wolf", cx, cz, c.H, true);
                }
            }
            foreach (var w in room.Walks)
            {
                var sp = w.Spine;
                string[] types = forest ? new[] { "wolf", "wolf", "owl" } : new[] { "ghoul", "stalker", "knight" };
                for (int k = 0; k < 3; k++)
                {
                    double cx = sp.Cx0 + 2 + rng.Next() * Math.Max(1, sp.Cx1 - sp.Cx0 - 4), cz = (sp.Cz0 + sp.Cz1) / 2;
                    if (M.Hypot(cx - sx, cz - sz) < 17) continue;
                    Spawn(types[k], cx, cz, types[k] == "owl" ? null : w.H);
                }
            }
            if (room.Role != "key") continue;
            string[] guards = forest ? new[] { "wolf", "wolf", "owl", "sasquatch" } : new[] { "knight", "warlock", "stalker", "ghoul", "gargoyle" };
            int gi = 0;
            for (int side = 0; side < 2; side++)
            {
                var led = side == 0 ? room.LedgeFar : room.LedgeNear;
                int rows = led.z1 - led.z0;
                for (int k = 0; k < (side == 0 ? 3 : 2); k++)
                {
                    int cx = r.X + 2 + (int)Math.Floor(rng.Next() * (r.W - 4));
                    int cz = led.z0 + 1 + (int)Math.Floor(rng.Next() * Math.Max(1, rows - 2));
                    if (!CellOpen(cx, cz) || !Far(cx, cz, 2)) continue;
                    string type = guards[gi++ % guards.Length];
                    if (Capped(type)) continue;
                    Spawn(type, cx + .5, cz + .5);
                }
            }
        }
    }
}
