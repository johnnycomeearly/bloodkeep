using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

public sealed class Catwalk { public string Id = "", Theme = ""; public double X0, Z0, X1, Z1, Y0, Y1, Thickness; public int Slope; public bool Stairs, Railings, Pillars, Canopy, Cage; }
public sealed class Obstacle { public string Id = "", Kind = "", Theme = ""; public bool Cover; public double X0, Z0, X1, Z1, MinY, MaxY; }
public sealed class Torch { public double X, Y, Z, Nx, Nz, R, G, B, Intensity, BaseY; public bool Brazier, Lantern, Glow; public Gate? Behind; }
/// <summary>A solid or decorative thing standing in a room.</summary>
public sealed class Prop { public string Kind = ""; public double X, Y, Z, Rot, W, D; public bool Solid; }
public sealed class EnemySpawn { public string Type = ""; public double X, Z, Yaw; public double? Y; public bool Perch; public int Level; }
/// <summary>A pit filled with blood, with acid in the forest, or with lava in hell.</summary>
public sealed class BloodPit { public double X0, Z0, X1, Z1, Y; public bool Acid, Lava; }
public sealed class PitSpike { public double X, Z, Y0, H, R, Tx, Tz; }
public sealed class Impaled { public double X, Y, Z, Yaw, Slump; }
public sealed class Box { public double MinX, MaxX, MinY, MaxY, MinZ, MaxZ; public bool Cage, Roof; public Gate? Gate; public bool StopsShots => !Cage && !(Gate?.Open > .8); }
public struct GridHit { public double T, X, Z, Nx, Nz; }

/// <summary>What belongs to one of the five levels inside the joined world: where you start, its key, its gate, and God's throne.</summary>
public sealed class Stage { public int Index, Dx, Dz; public uint Seed; public V3 Start, Exit, Key, Throne; public bool KeyTaken, KeySeen; public Gate Gate = null!; }

/// <summary>The whole journey as one grid of 4.5 m cells: the castle (1), the demon forest (2), the moon towers (3), the golden clouds (4) and hell (5),
/// plus walkways and obstacles, with all the floor / ceiling / wall questions.</summary>
public sealed partial class Level
{
    public static readonly (int, int)[] Dirs = { (1, 0), (-1, 0), (0, 1), (0, -1) };
    public const double Cell = 4.5;
    public readonly int Size;
    public readonly uint Seed;
    /// <summary>The level you are in now. It changes as you walk on.</summary>
    public int Index; public bool Forest => Index == 2;
    /// <summary>The five levels, by their number (0 is not used).</summary>
    public readonly Stage[] Stages = new Stage[6]; public Stage Now => Stages[Index];
    public readonly byte[] Grid, Outdoor, Pit;
    public readonly float[] FloorY, Ceil;
    /// <summary>How much higher a sloping cell is at its north edge than at its south edge (0 = flat; only in hell).</summary>
    public readonly float[] SlopeLow, SlopeHigh;
    public readonly string[] Theme;
    public readonly Region?[] RegionOf;
    public readonly List<Region> Regions;
    public readonly List<Catwalk> Catwalks = new();
    public readonly List<Obstacle> Obstacles = new();
    public readonly List<Torch> Torches = new();
    public readonly List<Prop> Props = new();
    public readonly List<EnemySpawn> EnemySpawns = new();
    public readonly List<(double X, double Z)> BoneSpots = new();
    public readonly List<BloodPit> BloodPits = new();
    public readonly List<PitSpike> PitSpikes = new();
    public readonly List<Impaled> Impaled = new();
    public V3 PlayerStart => Now.Start; public V3 Exit => Now.Exit; public V3 KeyPos => Now.Key;
    // the solid tops of walls and roofs: NaN = none there
    public readonly float[] RoofTop, MassTop, MassBase;
    public readonly string?[] MassTheme;

    Level(uint seed, int size, int index)
    {
        Seed = seed; Size = size; Index = index; Regions = new();
        int n = Size * Size;
        Grid = new byte[n]; Outdoor = new byte[n]; Pit = new byte[n]; FloorY = new float[n]; Ceil = new float[n]; SlopeLow = new float[n]; SlopeHigh = new float[n];
        Theme = new string[n]; RegionOf = new Region?[n];
        RoofTop = new float[n]; MassTop = new float[n]; MassBase = new float[n]; MassTheme = new string?[n];
        Array.Fill(Grid, (byte)1); Array.Fill(Ceil, 6f); Array.Fill(Theme, "stone");
    }
    /// <summary>One level on its own: only made to be joined with the others.</summary>
    Level(uint seed, int index) : this(seed, 82, index)
    {
        var g = IsHell ? HellGenerator.Generate(new Rng(seed)) : IsHeaven ? HeavenGenerator.Generate(new Rng(seed)) : IsTower ? TowerGenerator.Generate(new Rng(seed)) : CastleGenerator.Generate(new Rng(seed), Forest);
        Towers.AddRange(g.Towers); Bridges.AddRange(g.Bridges); Temples.AddRange(g.Temples);
        Regions.AddRange(g.Regions);
        foreach (var r in Regions) { r.Level = index; Carve(r); }
        if (IsHell) MakeLava();
        foreach (var c in g.Catwalks) Catwalks.Add(new Catwalk { Id = c.Id, Theme = c.Theme, X0 = c.Cx0 * Cell, Z0 = c.Cz0 * Cell, X1 = c.Cx1 * Cell, Z1 = c.Cz1 * Cell, Y0 = c.Y0, Y1 = c.Y1, Slope = c.Slope, Stairs = c.Stairs, Thickness = c.Thickness, Railings = c.Railings, Pillars = c.Pillars, Canopy = c.Canopy, Cage = c.Cage });
        foreach (var o in g.Obstacles) Obstacles.Add(new Obstacle { Id = o.Id, Kind = o.Kind, Theme = o.Theme, Cover = o.Cover, X0 = o.Cx0 * Cell, Z0 = o.Cz0 * Cell, X1 = o.Cx1 * Cell, Z1 = o.Cz1 * Cell, MinY = o.MinY, MaxY = o.MaxY });
        foreach (var (px, pz) in g.Pillars) if (InBounds(px, pz)) Grid[Idx(px, pz)] = 1;
        var db = Regions.First(r => r.Id == g.StartId);
        double sx = (db.X + db.W * .5) * Cell, sz = (db.Z + db.H - .65) * Cell;
        var tr = Regions.First(r => r.Id == g.ExitId);
        double ex = (tr.X + tr.W * .5) * Cell, ez = (tr.Z + .15) * Cell;
        exitCol = M.Fl(tr.X + tr.W / 2.0); exitRow = tr.Z; startCol = db.X + (db.W >> 1); startRow = db.Z + db.H;
        // you start in line with the passage that leads in, and the gate stands on the middle of a cell
        Stages[index] = new Stage { Index = index, Seed = seed, Start = new V3(index == 1 ? sx : (startCol + .5) * Cell, FloorAt(sx, sz), sz), Exit = new V3((exitCol + .5) * Cell, FloorAt(ex, ez), ez), Throne = g.Throne };
        foreach (var (bx, bz) in g.Bones) BoneSpots.Add((bx * Cell, bz * Cell));
        PlaceTorches();
        foreach (var (bx, bz, by) in g.Braziers)
        {
            double wx = bx * Cell, wz = bz * Cell, fy = by ?? FloorAt(wx, wz);
            Torches.Add(new Torch { X = wx, Y = fy + 1.35, Z = wz, R = Forest ? .8 : 1, G = Forest ? .95 : .62, B = Forest ? .55 : .25, Intensity = 1.3, Brazier = true, BaseY = fy });
        }
        foreach (var l in g.Lanterns) Torches.Add(new Torch { X = l.X, Y = l.Y, Z = l.Z, R = 1, G = .7, B = .38, Intensity = 1, Lantern = true, BaseY = l.Y - 3.1 });
        foreach (var l in g.Glows) Torches.Add(new Torch { X = l.X, Y = l.Y, Z = l.Z, R = 1, G = .36, B = .06, Intensity = 3.2, Lantern = true, Glow = true, BaseY = l.Y - 3.1 });
        foreach (var p in g.Props) Props.Add(new Prop { Kind = p.Kind, X = p.Cx * Cell, Z = p.Cz * Cell, Y = FloorAt(p.Cx * Cell, p.Cz * Cell), Rot = p.Rot, Solid = p.Solid, W = p.W, D = p.D });
        foreach (var e in g.Spawns) EnemySpawns.Add(new EnemySpawn { Type = e.Type, X = e.Cx * Cell, Z = e.Cz * Cell, Y = e.Y, Yaw = e.Yaw, Perch = e.Perch });
        Now.Key = new V3(g.KeyPos.Cx * Cell, g.KeyY ?? FloorAt(g.KeyPos.Cx * Cell, g.KeyPos.Cz * Cell), g.KeyPos.Cz * Cell);
        if (Forest) AcidRavine(); else if (Index == 1) CastlePits();
    }
    void CastlePits()
    {
        uint ps = Seed ^ 0x5bd1e995u;
        MakeBloodPits(new Rng(ps == 0 ? 7 : ps));
    }

    public int Idx(int cx, int cz) => cz * Size + cx;
    public bool InBounds(int cx, int cz) => cx >= 0 && cz >= 0 && cx < Size && cz < Size;
    public bool IsSolid(int cx, int cz) => !InBounds(cx, cz) || Grid[Idx(cx, cz)] == 1;
    public bool IsPit(int cx, int cz) => InBounds(cx, cz) && Pit[Idx(cx, cz)] == 1;
    public bool IsOutdoor(int cx, int cz) => InBounds(cx, cz) && Outdoor[Idx(cx, cz)] == 1;
    static int C(double v) => (int)Math.Floor(v / Cell);
    public bool IsOutdoorAt(double x, double z) => IsOutdoor(C(x), C(z));
    public bool IsPitAt(double x, double z) => IsPit(C(x), C(z)) && (!IsLavaCell(C(x), C(z)) || LavaAt(x, z));
    public bool IsSolidAt(double x, double z) => Towers.Count > 0 && InTowerShell(x, z) || IsSolid(C(x), C(z));
    public double FloorAtCell(int cx, int cz) => InBounds(cx, cz) ? FloorY[Idx(cx, cz)] : 0;
    public bool Slopes(int cx, int cz) => InBounds(cx, cz) && SlopeHigh[Idx(cx, cz)] != SlopeLow[Idx(cx, cz)];
    public double FloorAt(double x, double z)
    {
        int cx = C(x), cz = C(z); if (!InBounds(cx, cz)) return 0;
        int i = Idx(cx, cz);
        if (IsLavaCell(cx, cz) && !LavaAt(x, z)) return lavaShore![i];
        if (!Slopes(cx, cz)) return FloorY[i];
        double lo = SlopeLow[i];
        return lo + ((double)SlopeHigh[i] - lo) * (1 - M.Clamp((z - cz * Cell) / Cell, 0, 1));
    }
    public double WallTopAt(int cx, int cz) => InBounds(cx, cz) ? Ceil[Idx(cx, cz)] : 6;
    public Region? RegionAt(double x, double z) { int cx = C(x), cz = C(z); return InBounds(cx, cz) ? RegionOf[Idx(cx, cz)] : null; }

    /// <summary>Top of a walkway or ramp at (x, z); NaN outside it.</summary>
    public static double CatwalkTop(Catwalk c, double x, double z, double pad = 0)
    {
        if (x < c.X0 - pad || x > c.X1 + pad || z < c.Z0 - pad || z > c.Z1 + pad) return double.NaN;
        if (c.Slope == 0) return c.Y0;
        double fx = M.Clamp((x - c.X0) / Math.Max(.01, c.X1 - c.X0), 0, 1), fz = M.Clamp((z - c.Z0) / Math.Max(.01, c.Z1 - c.Z0), 0, 1);
        return c.Y0 + (c.Y1 - c.Y0) * (c.Slope switch { 1 => 1 - fz, 2 => fz, 3 => fx, _ => 1 - fx });
    }
    public double RoofTopAt(int cx, int cz) => InBounds(cx, cz) ? RoofTop[Idx(cx, cz)] : double.NaN;
    public double RoofAt(double x, double z) { double h = HouseRoofAt(x, z); return double.IsNaN(h) ? RoofTopAt(C(x), C(z)) : h; }
    public bool IsOnRoofAt(double x, double z, double feetY) => feetY >= RoofAt(x, z) - .45; // false when NaN

    public double FloorAtForY(double x, double z, double feetY, double step = .95)
    {
        double best = FloorAt(x, z), ry = RoofAt(x, z);
        if (ry <= feetY + step && ry > best) best = ry;
        foreach (var c in Catwalks) { double t = CatwalkTop(c, x, z, .16); if (t <= feetY + step && t > best) best = t; }
        foreach (var o in Obstacles)
            if (x >= o.X0 - .15 && x <= o.X1 + .15 && z >= o.Z0 - .15 && z <= o.Z1 + .15 && o.MaxY <= feetY + step && o.MaxY > best) best = o.MaxY;
        foreach (var t in Temples) { double y = TempleTop(t, x, z); if (y <= feetY + step && y > best) best = y; }
        return best;
    }
    public double CeilAt(double x, double z)
    {
        int cx = C(x), cz = C(z);
        if (!InBounds(cx, cz)) return 6;
        int i = Idx(cx, cz);
        return Outdoor[i] == 1 ? FloorY[i] + 80 : Ceil[i] - CeilDrop(x, z);
    }
    public double CeilAtForY(double x, double z, double feetY)
    {
        double ry = RoofAt(x, z), best = feetY >= ry - .45 ? ry + 80 : CeilAt(x, z);
        foreach (var c in Catwalks) { double bot = CatwalkTop(c, x, z, .05) - c.Thickness; if (bot >= feetY + .5 && bot < best) best = bot; }
        foreach (var o in Obstacles)
            if (x >= o.X0 - .05 && x <= o.X1 + .05 && z >= o.Z0 - .05 && z <= o.Z1 + .05 && o.MinY >= feetY + .5 && o.MinY < best) best = o.MinY;
        if (Towers.Count > 0) foreach (var c in CageBoxes()) if (c.Roof && x >= c.MinX && x <= c.MaxX && z >= c.MinZ && z <= c.MaxZ && c.MinY >= feetY + .5 && c.MinY < best) best = c.MinY;
        return best;
    }
    public BloodPit? BloodPoolAt(double x, double z) => PoolAt(x, z, false);
    public BloodPit? AcidPoolAt(double x, double z) => PoolAt(x, z, true);
    BloodPit? PoolAt(double x, double z, bool acid)
    {
        foreach (var b in BloodPits) if (!b.Lava && b.Acid == acid && x >= b.X0 && x <= b.X1 && z >= b.Z0 && z <= b.Z1) return b;
        return null;
    }

    void Carve(Region r)
    {
        for (int cz = r.Z; cz < r.Z + r.H; cz++) for (int cx = r.X; cx < r.X + r.W; cx++)
            {
                if (!InBounds(cx, cz)) continue;
                int i = Idx(cx, cz);
                Grid[i] = 0; Ceil[i] = (float)r.Ceil; Theme[i] = r.Theme; RegionOf[i] = r;
                Outdoor[i] = (byte)(r.Outdoor ? 1 : 0); Pit[i] = (byte)(r.Pit ? 1 : 0);
                FloorY[i] = (float)(r.Pit ? r.PitFloor : r.Floor); SlopeLow[i] = SlopeHigh[i] = 0;
                if (!r.SlopesNorth) continue;
                double lo = r.Floor + (r.FloorEnd - r.Floor) * ((r.Z + r.H - (cz + 1)) / (double)r.H), hi = r.Floor + (r.FloorEnd - r.Floor) * ((r.Z + r.H - cz) / (double)r.H);
                SlopeLow[i] = (float)lo; SlopeHigh[i] = (float)hi; FloorY[i] = (float)((lo + hi) * .5);
            }
        if (r.Platforms == null) return;
        foreach (var p in r.Platforms) for (int cz = p.Z; cz < p.Z + p.H; cz++) for (int cx = p.X; cx < p.X + p.W; cx++)
                {
                    if (!InBounds(cx, cz)) continue;
                    int i = Idx(cx, cz);
                    Grid[i] = 0; Pit[i] = 0; FloorY[i] = (float)p.Y;
                    if (p.Theme != null) Theme[i] = p.Theme;
                }
    }

    /// <summary>The Black Ravine is full of bubbling green acid, which glows.</summary>
    void AcidRavine()
    {
        foreach (var r in Regions)
        {
            if (!r.Pit) continue;
            double y = r.Floor - 1.6;
            BloodPits.Add(new BloodPit { X0 = r.X * Cell, Z0 = r.Z * Cell, X1 = (r.X + r.W) * Cell, Z1 = (r.Z + r.H) * Cell, Y = y, Acid = true });
            for (double gz = r.Z + 1.5; gz < r.Z + r.H - .5; gz += 3.5) for (double gx = r.X + 1.5; gx < r.X + r.W - .5; gx += 3.5)
                    Torches.Add(new Torch { X = gx * Cell, Y = y + 2.2, Z = gz * Cell, R = .22, G = 1, B = .16, Intensity = 2.6, Lantern = true, Glow = true, BaseY = y + .2 });
        }
    }
    void MakeBloodPits(Rng rng)
    {
        foreach (var r in Regions)
        {
            if (!r.Pit) continue;
            double y = r.Floor - 1.6;
            BloodPits.Add(new BloodPit { X0 = r.X * Cell, Z0 = r.Z * Cell, X1 = (r.X + r.W) * Cell, Z1 = (r.Z + r.H) * Cell, Y = y });
            for (int cz = r.Z; cz < r.Z + r.H; cz++) for (int cx = r.X; cx < r.X + r.W; cx++)
                {
                    if (!IsPit(cx, cz)) continue;
                    int n = rng.Int(2, 4);
                    for (int k = 0; k < n; k++)
                    {
                        double x = (cx + rng.Range(.12, .88)) * Cell, z = (cz + rng.Range(.12, .88)) * Cell;
                        bool edge = false;
                        foreach (var (dx, dz) in Dirs) if (!IsPitAt(x + dx * .45, z + dz * .45) || IsSolidAt(x + dx * .45, z + dz * .45)) edge = true;
                        if (edge) continue;
                        double h = rng.Range(.95, 1.9), rad = rng.Range(.13, .22), tx = rng.Range(-.16, .16), tz = rng.Range(-.16, .16);
                        PitSpikes.Add(new PitSpike { X = x, Z = z, Y0 = y - .6, H = h, R = rad, Tx = tx, Tz = tz });
                    }
                }
        }
        var tall = PitSpikes.Where(s => s.H > 1.45).ToList();
        int count = Math.Min(tall.Count, rng.Int(1, 2));
        for (int i = 0; i < count; i++)
        {
            int k = (int)Math.Floor(rng.Next() * tall.Count);
            var sp = tall[k]; tall.RemoveAt(k);
            sp.Tx = sp.Tz = 0; sp.H = 1.85;
            double yaw = rng.Range(0, Math.PI * 2), slump = rng.Range(-.3, .3);
            rng.Int(1, 9999);
            Impaled.Add(new Impaled { X = sp.X, Z = sp.Z, Y = sp.Y0 + sp.H - .35, Yaw = yaw, Slump = slump });
        }
    }

    void PlaceTorches()
    {
        foreach (var r in Regions)
        {
            if (r.Pit || r.NoTorches) continue;
            int step = r.Outdoor ? 6 : 4;
            var (cr, cg, cb) = r.Theme switch { "forest" => (.8, .95, .55), "crypt" => (.7, .95, .72), "blood" => (1, .52, .24), _ => (1.0, .65, .3) };
            for (int cz = r.Z; cz < r.Z + r.H; cz++) for (int cx = r.X; cx < r.X + r.W; cx++)
                {
                    if (IsSolid(cx, cz) || IsPit(cx, cz) || (cx + cz) % step != 0) continue;
                    foreach (var (dx, dz) in Dirs)
                    {
                        if (!IsSolid(cx + dx, cz + dz)) continue;
                        double tx = (cx + .5 + dx * .44) * Cell, tz = (cz + .5 + dz * .44) * Cell, ty = FloorAtCell(cx, cz) + (r.Outdoor ? 2.9 : 2.45);
                        if (!Torches.Any(t => M.Hypot(t.X - tx, t.Z - tz) < 11.5))
                            Torches.Add(new Torch { X = tx, Y = ty, Z = tz, Nx = -dx, Nz = -dz, R = cr, G = cg, B = cb, Intensity = r.Outdoor ? 1.2 : 1 });
                        break;
                    }
                }
        }
    }

    /// <summary>Solid blocks between the rooms get real tops, and indoor rooms get roofs you can walk on.</summary>
    void BuildRoofs()
    {
        int n = Size; var skip = new bool[n * n];
        Array.Fill(MassTop, float.NaN); Array.Fill(MassBase, float.NaN); Array.Fill(RoofTop, float.NaN);
        for (int cz = 0; cz < n; cz++) for (int cx = 0; cx < n; cx++)
            {
                if (!IsSolid(cx, cz)) continue;
                if (TowerOwn(cx, cz)) { skip[Idx(cx, cz)] = true; continue; }
                double top = -1e9, lo = 1e9; string? th = null; bool own = false; // the forest draws trees there instead, and the towers have their own stone
                for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++)
                    {
                        int nx = cx + a, nz = cz + b;
                        if (!InBounds(nx, nz) || IsSolid(nx, nz)) continue;
                        own |= Theme[Idx(nx, nz)] is "forest" or "cloud" || RegionOf[Idx(nx, nz)] is { Level: 3, Id: "exit_room" or "tw_exit_corr" } || TowerOwn(nx, nz); double t = WallTopAt(nx, nz);
                        if (t > top) { top = t; th = Theme[Idx(nx, nz)]; }
                        lo = Math.Min(lo, FloorY[Idx(nx, nz)]);
                    }
                int i = Idx(cx, cz); skip[i] = own;
                if (th == null || own) continue;
                MassTop[i] = (float)top; MassBase[i] = (float)lo; MassTheme[i] = th;
            }
        for (int pass = 0; pass < 2; pass++)
        {
            var add = new List<(int, double, double, string?)>();
            for (int cz = 0; cz < n; cz++) for (int cx = 0; cx < n; cx++)
                {
                    int i = Idx(cx, cz), c = 0;
                    if (!IsSolid(cx, cz) || skip[i] || !float.IsNaN(MassTop[i])) continue;
                    double top = -1e9, lo = 1e9; string? th = null;
                    foreach (var (a, b) in Dirs)
                    {
                        if (!InBounds(cx + a, cz + b)) continue;
                        int j = Idx(cx + a, cz + b);
                        if (float.IsNaN(MassTop[j])) continue;
                        c++;
                        if (MassTop[j] > top) { top = MassTop[j]; th = MassTheme[j]; }
                        lo = Math.Min(lo, MassBase[j]);
                    }
                    if (c >= 2) add.Add((i, top, lo, th));
                }
            foreach (var (i, top, lo, th) in add) { MassTop[i] = (float)top; MassBase[i] = (float)lo; MassTheme[i] = th; }
        }
        for (int i = 0; i < n * n; i++)
        {
            // nobody walks on top of hell
            if (Grid[i] == 1) { if (!float.IsNaN(MassTop[i]) && MassTheme[i] is not ("hell" or "rock")) RoofTop[i] = (float)(MassTop[i] + .03); }
            else if (Outdoor[i] == 0 && Theme[i] != "forest" && RegionOf[i]!.Level != 5 && !(RegionOf[i]!.NoWalls || RegionOf[i] is { Level: 3, Id: "exit_room" } || Towers.Any(t => M.Hypot((i % n + .5) * Cell - t.X, (i / n + .5) * Cell - t.Z) < Tower.Rout + 1))) RoofTop[i] = (float)(Ceil[i] + .03);
        }
    }

    public List<Box> SupportPillars()
    {
        var list = new List<Box>();
        void Add(double x, double z, double h, double y0, double y1) => list.Add(new Box { MinX = x - h, MaxX = x + h, MinZ = z - h, MaxZ = z + h, MinY = y0, MaxY = y1 });
        foreach (var c in Catwalks)
        {
            if (!c.Pillars) continue;
            double w = c.X1 - c.X0, d = c.Z1 - c.Z0, mx = (c.X0 + c.X1) / 2, mz = (c.Z0 + c.Z1) / 2;
            if (c.Slope == 0)
            {
                double bot = c.Y0 - c.Thickness, len = Math.Max(w, d); bool ew = w >= d;
                int count = Math.Max(2, (int)M.Round(len / 24) + 1);
                for (int k = 0; k < count; k++)
                {
                    double t = 1.1 + (len - 2.2) * k / Math.Max(1, count - 1), px = ew ? c.X0 + t : mx, pz = ew ? mz : c.Z0 + t, g = FloorAt(px, pz);
                    if (bot - g > .4) Add(px, pz, .5, g - .1, bot);
                }
            }
            else
            {
                double hz = c.Slope == 1 ? c.Z0 + 1 : c.Z1 - 1, hy = CatwalkTop(c, mx, hz) - c.Thickness, g1 = FloorAt(mx, hz);
                if (hy - g1 > .5) Add(mx, hz, .55, g1 - .1, hy);
                double my = CatwalkTop(c, mx, mz) - c.Thickness, g2 = FloorAt(mx, mz);
                if (my - g2 > 1.2) Add(mx, mz, .45, g2 - .1, my);
            }
        }
        return list;
    }

    /// <summary>First solid wall along a flat ray. Pass a height (oy, dyh) to also see over roofs and hit the walls above low rooms.</summary>
    public bool CastGrid(double ox, double oz, double dx, double dz, double maxDist, out GridHit hit, double oy = double.NaN, double dyh = 0)
    {
        hit = default;
        double len = M.Hypot(dx, dz);
        if (len < 1e-8) return false;
        dx /= len; dz /= len;
        if (Towers.Count == 0) return CastCells(ox, oz, dx, dz, maxDist, out hit, oy, dyh);
        bool round = TowerRayHit(ox, oz, dx, dz, maxDist, oy, dyh, out var th);
        if (CastCells(ox, oz, dx, dz, round ? th.T : maxDist, out hit, oy, dyh)) return true;
        hit = th; return round;
    }
    bool CastCells(double ox, double oz, double dx, double dz, double maxDist, out GridHit hit, double oy, double dyh)
    {
        hit = default; double len = M.Hypot(dx, dz); dx /= len; dz /= len;
        int cx = C(ox), cz = C(oz), sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
        double ddx = dx != 0 ? Math.Abs(Cell / dx) : 1e9, ddz = dz != 0 ? Math.Abs(Cell / dz) : 1e9;
        double tx = dx != 0 ? ((cx + (dx > 0 ? 1 : 0)) * Cell - ox) / dx : 1e9, tz = dz != 0 ? ((cz + (dz > 0 ? 1 : 0)) * Cell - oz) / dz : 1e9;
        bool hasY = !double.IsNaN(oy);
        for (int i = 0; i < 160; i++)
        {
            int px = cx, pz = cz, nx = 0, nz = 0; double t;
            if (tx < tz) { t = tx; tx += ddx; cx += sx; nx = -sx; } else { t = tz; tz += ddz; cz += sz; nz = -sz; }
            if (t > maxDist) return false;
            double hy = oy + dyh * t;
            bool stop = false;
            if (IsSolid(cx, cz)) { if (hasY && hy > RoofTopAt(cx, cz) + .05) continue; stop = true; }
            else if (hasY && InBounds(px, pz) && !IsSolid(px, pz))
            {
                double pTop = WallTopAt(px, pz), nTop = WallTopAt(cx, cz);
                stop = !IsOutdoor(cx, cz) && nTop < pTop - .05 && hy >= nTop && hy <= pTop + .05
                    || !IsOutdoor(px, pz) && pTop < nTop - .05 && hy >= pTop && hy <= nTop + .05;
            }
            if (!stop) continue;
            hit = new GridHit { T = t, X = ox + dx * t, Z = oz + dz * t, Nx = nx, Nz = nz };
            return true;
        }
        return false;
    }
}
