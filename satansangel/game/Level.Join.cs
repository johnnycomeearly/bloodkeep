using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>Joins the five levels into one world. Each lies north of the one before it, and a passage one cell wide leads from every gate to the next start.
/// Only hell has no passage: Satan drags you down there himself.</summary>
public sealed partial class Level
{
    // the column of the gate and of the start, the first row of the gate's room, and the first row south of the start room
    int exitCol, exitRow, startCol, startRow;

    /// <summary>The same world for the same number. If a passage would cut through a room, the next number is tried.</summary>
    public static Level Build(uint seed)
    {
        for (uint k = 0; k < 30; k++) { uint s = unchecked(seed + k * 7919); if (Join(s == 0 ? 1 : s) is { } w) return w; }
        throw new InvalidOperationException("The levels could not be joined.");
    }
    /// <summary>Begins at level n: the gates before it are already open.</summary>
    public void StartAt(int n)
    {
        Index = n;
        foreach (var s in Stages) if (s != null) { s.Gate.Unlocked = s.Index < n || s.Index == 3; s.Gate.Open = s.Index < n ? 1 : 0; }
    }

    static Level? Join(uint seed)
    {
        var parts = new Level[6]; var min = new (int X, int Z)[6]; var max = new (int X, int Z)[6]; var off = new (int X, int Z)[6];
        for (int n = 1; n <= 5; n++)
        {
            var l = parts[n] = new Level(Rng.LevelSeed(seed, n), n); min[n] = (int.MaxValue, int.MaxValue); max[n] = (-1, -1);
            for (int z = 0; z < l.Size; z++) for (int x = 0; x < l.Size; x++) if (!l.IsSolid(x, z)) { min[n] = (Math.Min(min[n].X, x), Math.Min(min[n].Z, z)); max[n] = (Math.Max(max[n].X, x), Math.Max(max[n].Z, z)); }
            if (n > 1) off[n] = (off[n - 1].X + parts[n - 1].exitCol - l.startCol, off[n - 1].Z + min[n - 1].Z - 3 - max[n].Z);
        }
        // the whole thing fits inside the grid with a few cells to spare
        int x0 = int.MaxValue, z0 = int.MaxValue, x1 = int.MinValue, z1 = int.MinValue;
        for (int n = 1; n <= 5; n++) { x0 = Math.Min(x0, min[n].X + off[n].X); z0 = Math.Min(z0, min[n].Z + off[n].Z); x1 = Math.Max(x1, max[n].X + off[n].X); z1 = Math.Max(z1, max[n].Z + off[n].Z); }
        for (int n = 1; n <= 5; n++) off[n] = (off[n].X + 3 - x0, off[n].Z + 3 - z0);

        var w = new Level(seed, Math.Max(x1 - x0, z1 - z0) + 7, 1); w.lavaCell = new byte[w.Size * w.Size]; w.lavaShore = new float[w.Size * w.Size];
        for (int n = 1; n <= 5; n++) if (!w.Take(parts[n], off[n].X, off[n].Z)) return null;
        for (int n = 1; n < 4; n++)
        {
            var a = parts[n]; var b = parts[n + 1]; int col = off[n].X + a.exitCol, from = off[n + 1].Z + b.startRow, to = off[n].Z + a.exitRow - 1;
            if (to < from) return null;
            for (int z = from; z <= to; z++) if (!w.IsSolid(col, z)) return null;
            double lo = a.FloorAtCell(a.exitCol, a.exitRow), hi = b.FloorAtCell(b.startCol, b.startRow - 1); bool cloud = n == 3; // out of the towers you step straight onto a path of cloud
            var r = new Region
            {
                Id = "passage_" + n, Name = cloud ? "The Golden Clouds" : "Passage", Theme = cloud ? "cloud" : "stone", Level = n + 1, Passage = true, Corridor = true, Outdoor = cloud, NoTorches = true,
                X = col, Z = from, W = 1, H = to - from + 1, Floor = lo, FloorEnd = hi, SlopesNorth = Math.Abs(hi - lo) > .01, Ceil = cloud ? lo + 30 : Math.Max(lo, hi) + 5,
            };
            w.Regions.Add(r); w.Carve(r);
        }
        for (int n = 1; n <= 5; n++) { var e = w.Stages[n].Exit; w.Stages[n].Gate = new Gate { Level = n, X = e.X, Y = e.Y, Z = e.Z }; }
        // behind the two golden gates stands a thick white fog, with a light in it that comes on when the gate opens
        for (int n = 3; n <= 4; n++) { var g = w.Stages[n].Gate; w.Torches.Add(new Torch { X = g.X, Y = g.Y + 2.6, Z = g.Z - 2.4, R = .94, G = 1, B = 1, Lantern = true, Glow = true, BaseY = g.Y - .5, Behind = g }); }
        w.StartAt(1); w.BuildRoofs(); w.BuildHouse();
        return w;
    }
    /// <summary>Moves a level into this world, dx and dz cells along. False if it would overlap another.</summary>
    bool Take(Level l, int dx, int dz)
    {
        for (int z = 0; z < l.Size; z++) for (int x = 0; x < l.Size; x++)
            {
                if (l.IsSolid(x, z)) continue;
                int s = l.Idx(x, z), d = Idx(x + dx, z + dz); if (Grid[d] == 0) return false;
                Grid[d] = 0; Outdoor[d] = l.Outdoor[s]; Pit[d] = l.Pit[s]; FloorY[d] = l.FloorY[s]; Ceil[d] = l.Ceil[s]; SlopeLow[d] = l.SlopeLow[s]; SlopeHigh[d] = l.SlopeHigh[s]; Theme[d] = l.Theme[s]; RegionOf[d] = l.RegionOf[s];
                if (l.lavaCell != null) { lavaCell![d] = l.lavaCell[s]; lavaShore![d] = l.lavaShore![s]; }
            }
        double mx = dx * Cell, mz = dz * Cell; V3 At(V3 v) => new(v.X + mx, v.Y, v.Z + mz);
        foreach (var r in l.Regions) { r.X += dx; r.Z += dz; Regions.Add(r); }
        foreach (var c in l.Catwalks) { c.X0 += mx; c.X1 += mx; c.Z0 += mz; c.Z1 += mz; Catwalks.Add(c); }
        foreach (var o in l.Obstacles) { o.X0 += mx; o.X1 += mx; o.Z0 += mz; o.Z1 += mz; Obstacles.Add(o); }
        foreach (var t in l.Torches) { t.X += mx; t.Z += mz; Torches.Add(t); }
        foreach (var p in l.Props) { p.X += mx; p.Z += mz; Props.Add(p); }
        foreach (var e in l.EnemySpawns) { e.X += mx; e.Z += mz; e.Level = l.Index; EnemySpawns.Add(e); }
        foreach (var (x, z) in l.BoneSpots) BoneSpots.Add((x + mx, z + mz));
        foreach (var b in l.BloodPits) { b.X0 += mx; b.X1 += mx; b.Z0 += mz; b.Z1 += mz; BloodPits.Add(b); }
        foreach (var s in l.PitSpikes) { s.X += mx; s.Z += mz; PitSpikes.Add(s); }
        foreach (var k in l.Impaled) { k.X += mx; k.Z += mz; Impaled.Add(k); }
        foreach (var t in l.Temples) { t.X0 += mx; t.X1 += mx; t.Z0 += mz; t.Z1 += mz; t.X += mx; t.Z += mz; Temples.Add(t); }
        foreach (var t in l.Towers) { t.X += mx; t.Z += mz; t.Cx += dx; t.Cz += dz; Towers.Add(t); }
        foreach (var b in l.Bridges) { b.X0 += mx; b.X1 += mx; b.Z0 += mz; b.Z1 += mz; Bridges.Add(b); }
        var q = l.Now; q.Start = At(q.Start); q.Exit = At(q.Exit); q.Key = At(q.Key); q.Throne = At(q.Throne); q.Dx = dx; q.Dz = dz; Stages[q.Index] = q;
        return true;
    }
}
