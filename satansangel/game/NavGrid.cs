using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>Path finding on the castle grid: a spreading "how far to the goal" map that enemies walk down.</summary>
public sealed class NavGrid
{
    static readonly (int, int)[] Dirs8 = { (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1) };
    const double MaxStep = 1.25;
    sealed class Field { public int Key, MaxSteps; public short[] Dist = null!; public double Built, Used; }
    readonly Level level; readonly Physics physics; readonly int S; readonly byte[] blocked; readonly int[] queue;
    readonly List<Field> cache = new();
    short[] dist; double clock;

    public NavGrid(Level l, Physics p)
    {
        level = l; physics = p; S = l.Size; blocked = new byte[S * S]; queue = new int[S * S]; dist = new short[S * S];
        for (int z = 0; z < S; z++) for (int x = 0; x < S; x++) blocked[z * S + x] = (byte)(l.IsSolid(x, z) || l.IsPit(x, z) || l.InTowerShell((x + .5) * Level.Cell, (z + .5) * Level.Cell) ? 1 : 0);
        foreach (var o in l.Obstacles)
        {
            if (!o.Cover) continue;
            for (int cz = M.Fl(o.Z0 / Level.Cell); cz <= M.Fl((o.Z1 - .01) / Level.Cell); cz++) for (int cx = M.Fl(o.X0 / Level.Cell); cx <= M.Fl((o.X1 - .01) / Level.Cell); cx++)
                    if (l.InBounds(cx, cz)) blocked[cz * S + cx] = 1;
        }
        foreach (var pr in l.Props)
        {
            if (!pr.Solid || pr.W * .5 <= 1 && pr.D * .5 <= 1) continue;
            int cx = M.Fl(pr.X / Level.Cell), cz = M.Fl(pr.Z / Level.Cell);
            if (l.InBounds(cx, cz)) blocked[cz * S + cx] = 1;
        }
    }
    bool CanStep(int ax, int az, int bx, int bz) => Math.Abs(level.FloorAtCell(bx, bz) - level.FloorAtCell(ax, az)) <= MaxStep;
    public bool IsWalkable(int cx, int cz) => level.InBounds(cx, cz) && blocked[cz * S + cx] == 0;
    public bool IsWalkableAt(double x, double z) => IsWalkable(M.Fl(x / Level.Cell), M.Fl(z / Level.Cell));
    public void Tick(double dt) => clock += dt;

    void EnsureField(double tx, double tz, int maxSteps = 90)
    {
        int gx = M.Fl(tx / Level.Cell), gz = M.Fl(tz / Level.Cell);
        if (!level.InBounds(gx, gz)) return;
        int key = gz * S + gx;
        foreach (var e in cache) if (e.Key == key && clock - e.Built < 1.5 && e.MaxSteps >= maxSteps) { e.Used = clock; dist = e.Dist; return; }
        Field slot;
        if (cache.Count < 4) { slot = new Field { Dist = cache.Count == 0 ? dist : new short[S * S] }; cache.Add(slot); }
        else { slot = cache[0]; foreach (var e in cache) if (e.Used < slot.Used) slot = e; }
        slot.Key = key; slot.Built = slot.Used = clock; slot.MaxSteps = maxSteps;
        dist = slot.Dist;
        Array.Fill(dist, (short)-1);
        int start = key;
        if (blocked[key] != 0)
            for (int r = 1; r <= 3 && start == key; r++) foreach (var (dx, dz) in Dirs8)
                    if (level.InBounds(gx + dx * r, gz + dz * r) && blocked[(gz + dz * r) * S + gx + dx * r] == 0) { start = (gz + dz * r) * S + gx + dx * r; break; }
        if (blocked[start] != 0) return;
        dist[start] = 0;
        int head = 0, tail = 0;
        queue[tail++] = start;
        while (head < tail)
        {
            int cur = queue[head++], nd = dist[cur] + 1;
            if (nd > maxSteps) continue;
            int cx = cur % S, cz = cur / S;
            foreach (var (dx, dz) in Dirs8)
            {
                int nx = cx + dx, nz = cz + dz, ni = nz * S + nx;
                if (nx < 0 || nz < 0 || nx >= S || nz >= S || blocked[ni] != 0 || dist[ni] >= 0 || !CanStep(cx, cz, nx, nz)) continue;
                if (dx != 0 && dz != 0 && (blocked[cz * S + nx] != 0 || blocked[nz * S + cx] != 0 || !CanStep(cx, cz, nx, cz) || !CanStep(cx, cz, cx, nz))) continue;
                dist[ni] = (short)nd;
                queue[tail++] = ni;
            }
        }
    }

    /// <summary>Which way to walk to get to (tx, tz). False = no way.</summary>
    public bool Steer(double x, double z, double tx, double tz, double radius, double feetY, out double ox, out double oz)
    {
        ox = oz = 0;
        double dx = tx - x, dz = tz - z, d = M.Hypot(dx, dz);
        if (d < .05) return false;
        if (physics.SweepClear(x, z, dx, dz, Math.Min(d, 16), radius, feetY, true)) { ox = dx / d; oz = dz / d; return true; }
        EnsureField(tx, tz);
        const double cs = Level.Cell;
        int cx = M.Fl(x / cs), cz = M.Fl(z / cs);
        if (!level.InBounds(cx, cz)) return false;
        int best = dist[cz * S + cx], bx = cx, bz = cz;
        if (best < 0) best = 9999;
        foreach (var (ax, az) in Dirs8)
        {
            int nx = cx + ax, nz = cz + az;
            if (nx < 0 || nz < 0 || nx >= S || nz >= S || !CanStep(cx, cz, nx, nz)) continue;
            if (ax != 0 && az != 0 && (blocked[cz * S + nx] != 0 || blocked[nz * S + cx] != 0)) continue;
            int nd = dist[nz * S + nx];
            if (nd >= 0 && nd < best) { best = nd; bx = nx; bz = nz; }
        }
        if (bx == cx && bz == cz) return false;
        double wx = (bx + .5) * cs, wz = (bz + .5) * cs;
        foreach (var (ax, az) in Dirs8)
        {
            int nx = bx + ax, nz = bz + az;
            if (nx < 0 || nz < 0 || nx >= S || nz >= S || dist[nz * S + nx] != best - 1 || !CanStep(bx, bz, nx, nz)) continue;
            double lx = (nx + .5) * cs, lz = (nz + .5) * cs;
            if (physics.SweepClear(x, z, lx - x, lz - z, M.Hypot(lx - x, lz - z), radius, feetY, true)) { wx = lx; wz = lz; }
            break;
        }
        double sl = M.Hypot(wx - x, wz - z);
        if (sl == 0) sl = 1;
        ox = (wx - x) / sl; oz = (wz - z) / sl;
        return true;
    }
}
