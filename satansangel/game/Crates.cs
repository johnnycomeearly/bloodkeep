using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

public sealed class Crate { public int Id; public bool Barrel, Harpooned, Removed, Caught; /* Caught = snatched out of the air */ public Enemy? Held, Claimed; public double X, Y, Z, Rot, Tilt, Hp, HitFlash, Bump; public double Mid => Barrel ? .425 : .3; }
public sealed class SmashEvent { public double X, Y, Z; public bool Barrel; public V3 Dir; }
public struct CrateHit { public Crate C; public double T, Px, Py, Pz, Nx, Ny, Nz; }

/// <summary>Loose crates and barrels. Breaking one, or reeling it in with the harpoon, gives shotgun shells.</summary>
public sealed class Crates
{
    const double Hr = .34;
    public readonly List<Crate> List = new();
    readonly World w; int nextId = 1;
    public Crates(World world) { w = world; }

    static double Hh(Crate c) => c.Barrel ? .44 : .32;
    /// <summary>Its middle, also when a juggernaut holds it overhead.</summary>
    public static V3 Mid(Crate c) => c.Held is not { } e ? new V3(c.X, c.Y + c.Mid, c.Z) : new V3(e.X - Math.Sin(e.Yaw) * .15, e.Y + e.LeapY + 1.9 * e.Def.Scale + .45, e.Z - Math.Cos(e.Yaw) * .15);
    /// <summary>Whoever holds it, or was on the way to it, forgets about it.</summary>
    public static void Free(Crate c)
    {
        foreach (var e in new[] { c.Held, c.Claimed }) if (e?.Throw?.C == c) { e.Throw = null; e.ThrowArm = double.NaN; if (e.AttackKind == "throw") e.AttackKind = null; }
        c.Held = c.Claimed = null;
    }
    public void Remove(Crate c) { c.Removed = true; List.Remove(c); }
    /// <summary>What an enemy was carrying falls at its feet.</summary>
    public void DropHeld(Enemy e)
    {
        if (e.Throw?.C is { } c)
        {
            if (c.Held == e) { c.Held = null; c.X = e.X; c.Z = e.Z; c.Y = e.Y; }
            if (c.Claimed == e) c.Claimed = null;
        }
        e.Throw = null; e.ThrowArm = double.NaN;
    }
    /// <summary>The closest free crate on about the same floor, with a clear line to it.</summary>
    public Crate? Nearest(Enemy e, double range)
    {
        Crate? best = null;
        foreach (var c in List)
        {
            double d = M.Hypot(c.X - e.X, c.Z - e.Z);
            if (c.Held != null || c.Harpooned || c.Claimed != null && c.Claimed != e || Math.Abs(c.Y - e.Y) > 1.2 || d >= range || !w.Physics.HasLOS(e.X, e.Y + .7, e.Z, c.X, c.Y + .3, c.Z)) continue;
            best = c; range = d;
        }
        return best;
    }
    public Crate Spawn(bool barrel, double x, double z, double y) { var c = Make(barrel, x, z, y); List.Add(c); return c; }
    Crate Make(bool barrel, double x, double z, double y) => new() { Id = nextId++, Barrel = barrel, X = x, Y = y, Z = z, Rot = w.Rng.Range(0, 6.28), Hp = barrel ? 24 : 18 };

    public bool Raycast(double ox, double oy, double oz, double dx, double dy, double dz, double maxT, double pad, out CrateHit best)
    {
        best = default; bool any = false; double bestT = maxT;
        foreach (var c in List)
        {
            if (c.Harpooned) continue;
            var b = Mid(c); double t0 = 0, t1 = bestT; int axis = 0, sign = 1;
            bool Slab(double o, double d, double mid, double half, int a)
            {
                double lo = mid - half, hi = mid + half;
                if (Math.Abs(d) <= 1e-8) return o >= lo && o <= hi;
                double n = (lo - o) / d, f = (hi - o) / d; int s = -1;
                if (n > f) { (n, f) = (f, n); s = 1; }
                if (n > t0) { t0 = n; axis = a; sign = s; }
                if (f < t1) t1 = f;
                return t0 <= t1;
            }
            if (!Slab(ox, dx, b.X, Hr + pad, 0) || !Slab(oy, dy, b.Y, Hh(c) + pad * .6, 1) || !Slab(oz, dz, b.Z, Hr + pad, 2) || t0 <= 0 || t0 >= bestT) continue;
            bestT = t0; any = true;
            best = new CrateHit { C = c, T = t0, Px = ox + dx * t0, Py = oy + dy * t0, Pz = oz + dz * t0, Nx = axis == 0 ? sign : 0, Ny = axis == 1 ? sign : 0, Nz = axis == 2 ? sign : 0 };
        }
        return any;
    }

    /// <summary>True when this shot broke it.</summary>
    public bool Damage(in CrateHit h, double dmg, V3 dir)
    {
        h.C.Hp -= dmg; h.C.HitFlash = .14;
        w.Particles.Dust(h.Px, h.Py, h.Pz, h.Nx, h.Ny, h.Nz, 2);
        if (h.C.Hp > 0) return false;
        Break(h.C, dir, true);
        return true;
    }
    public void Break(Crate c, V3 d, bool byPlayer)
    {
        if (c.Removed) return;
        var m = Mid(c); Free(c);
        if (w.Hook.Reel == c) w.Hook.Reel = null;
        c.Harpooned = false; Remove(c);
        w.Particles.Dust(m.X, m.Y, m.Z, d.X * .3, .6, d.Z * .3, 6);
        w.Particles.Sparks(m.X, m.Y, m.Z, d.X * .4, .6, d.Z * .4, 8);
        w.Bus.Emit("crate:smash", new SmashEvent { X = m.X, Y = m.Y, Z = m.Z, Barrel = c.Barrel, Dir = d });
        if (!byPlayer || !w.Player.Alive) return;
        int gain = Math.Min(PlayerCfg.MaxShells - w.Player.Shells, c.Caught ? 4 : 3);
        w.Player.Shells += gain;
        w.Bus.Emit("hud:message", (c.Caught ? "Mid-air catch! " : "") + (gain > 0 ? $"Shotgun shells +{gain}" : c.Caught ? "Shells full" : "Shotgun shells full"));
    }

    /// <summary>What the sword reaches this moment.</summary>
    public void Slash(double fx, double fz, HashSet<object> hit)
    {
        var p = w.Player;
        for (int i = List.Count - 1; i >= 0; i--)
        {
            var c = List[i];
            if (c.Harpooned || hit.Contains(c)) continue;
            var m = Mid(c); double dx = m.X - p.X, dz = m.Z - p.Z, dist = M.Hypot(dx, dz), cy = m.Y;
            if (dist > 3.1 || dist < 1e-3 || (dx * fx + dz * fz) / dist < .3 || cy + Hh(c) < p.Y - .2 || cy - Hh(c) > p.Y + 2.4) continue;
            if (!w.Physics.HasLOS(p.X, p.EyeY, p.Z, m.X, cy, m.Z)) continue;
            hit.Add(c);
            w.Bus.Emit("sword:hit", new V3(m.X, cy, m.Z));
            Break(c, new V3(fx, .25, fz), true);
        }
    }

    public void Update(double dt)
    {
        for (int i = List.Count - 1; i >= 0; i--)
        {
            var c = List[i];
            if (c.HitFlash > 0) c.HitFlash = Math.Max(0, c.HitFlash - dt);
            if (c.Harpooned || c.Held != null) continue;
            bool bumped = false;
            foreach (var e in w.Enemies)
            {
                if (!e.Alive || e.Exec != null || e.Throw?.C == c || Math.Abs(e.Y + e.LeapY - c.Y) > 1.5) continue; // it may walk up to the crate it wants
                double dx = c.X - e.X, dz = c.Z - e.Z, dist = M.Hypot(dx, dz), dl = dist == 0 ? 1 : dist;
                bool melee = e.AttackKind is not (null or "shoot" or "spit" or "throw" or "cast" or "wavecast" or "roar" or "stun" or "screech" or "howl" or "pound"), fast = e.Charging || e.Flung || e.Harpooned || e.LeapY > .25 || M.Hypot(e.Vx, e.Vz) > 5.2;
                if (dist < e.Radius + .52 && (fast || melee || e.Def.Giant && e.Alert)) { Break(c, new V3(dx / dl, .35, dz / dl), e.Flung || e.Harpooned); break; }
                if (melee && dist < e.Radius + 1.4 && (dist > 1e-3 ? (dx * -Math.Sin(e.Yaw) + dz * -Math.Cos(e.Yaw)) / dist : 1) > .1) { Break(c, new V3(dx / dl, .35, dz / dl), false); break; }
                if (e.Flung || e.Harpooned || e.LeapY > .3 || e.Throw != null || Math.Abs(e.Y - c.Y) > 1.1 || dist >= e.Radius + .42) continue;
                if (e.Alert)
                {
                    // a hunting enemy pushes through quickly, so it never gets stuck
                    bumped = true; c.Bump += dt;
                    if (c.Bump >= .22) { Break(c, new V3(dx / dl, .3, dz / dl), false); break; }
                }
                Push(ref e.X, ref e.Z, c, e.Radius, e.Y);
            }
            if (c.Removed) continue;
            if (!bumped && c.Bump > 0) c.Bump = Math.Max(0, c.Bump - dt * 2);
            var p = w.Player;
            if (p.Alive && Math.Abs(p.Y - c.Y) < 1.1) Push(ref p.X, ref p.Z, c, p.Radius, p.Y);
        }
    }
    void Push(ref double x, ref double z, Crate c, double radius, double y)
    {
        double dx = x - c.X, dz = z - c.Z, r = radius + .38, d = M.Hypot(dx, dz);
        if (d >= r) return;
        x = c.X + (d > 1e-4 ? dx / d : 1) * r; z = c.Z + (d > 1e-4 ? dz / d : 0) * r;
        w.Physics.Resolve(ref x, ref z, radius, y, .95, false);
    }

    /// <summary>Places 3 near every juggernaut, 18 around the castle floor, plus up to 5 on the walkways.</summary>
    public void Scatter(Level l)
    {
        var rng = w.Rng; int crates = 0, barrels = 0, count = 0;
        bool Clear(double x, double z, double y)
        {
            if (M.Hypot(x - l.PlayerStart.X, z - l.PlayerStart.Z) < 6 && Math.Abs(y - l.PlayerStart.Y) < 3 || M.Hypot(x - l.Exit.X, z - l.Exit.Z) < 3.5 && Math.Abs(y - l.Exit.Y) < 3) return false;
            foreach (var p in l.Props) if (M.Hypot(x - p.X, z - p.Z) < Math.Max(p.W == 0 ? 1.4 : p.W, p.D == 0 ? 1.4 : p.D) * .6 + .9 && Math.Abs(y - p.Y) < 1.5) return false;
            foreach (var o in l.Obstacles) if (y + .85 > o.MinY && y < o.MaxY - .05 && x > o.X0 - .6 && x < o.X1 + .6 && z > o.Z0 - .6 && z < o.Z1 + .6) return false;
            foreach (var c in List) if (Math.Abs(y - c.Y) < 1.8 && M.Hypot(x - c.X, z - c.Z) < 2.2) return false;
            return true;
        }
        void Add(double x, double z, double y)
        {
            bool barrel = crates == 0 && barrels >= 2 ? false : barrels == 0 && crates >= 2 ? true : rng.Next() >= .52;
            if (barrel) barrels++; else crates++;
            Spawn(barrel, x, z, y); count++;
        }
        foreach (var s in l.EnemySpawns)
        {
            if (s.Type != "juggernaut" || !EnemyDef.All.ContainsKey(s.Type)) continue;
            for (int t = 0, n = 0; t < 80 && n < 3; t++)
            {
                double a = rng.Range(0, 6.28), d = rng.Range(2.5, 6.5), x = s.X + Math.Cos(a) * d, z = s.Z + Math.Sin(a) * d;
                if (l.IsSolidAt(x, z) || !w.Nav.IsWalkableAt(x, z) || l.IsPitAt(x, z) || !Clear(x, z, l.FloorAt(x, z)) || Math.Abs(l.FloorAt(x, z) - (s.Y ?? l.FloorAt(s.X, s.Z))) > .6) continue;
                Add(x, z, l.FloorAt(x, z)); n++;
            }
        }
        count = 0;
        var regs = l.Regions.Where(r => !r.Pit && r.W >= 3 && r.H >= 3).ToList();
        double total = 0; foreach (var r in regs) total += Math.Max(1, r.W * r.H);
        for (int t = 0; t < 400 && count < 18 && regs.Count > 0; t++)
        {
            double pick = rng.Next() * total; var reg = regs[0];
            foreach (var r in regs) { pick -= Math.Max(1, r.W * r.H); if (pick <= 0) { reg = r; break; } }
            double x = rng.Range((reg.X + .45) * Level.Cell, (reg.X + reg.W - .45) * Level.Cell), z = rng.Range((reg.Z + .45) * Level.Cell, (reg.Z + reg.H - .45) * Level.Cell);
            if (l.IsSolidAt(x, z) || !w.Nav.IsWalkableAt(x, z) || l.IsPitAt(x, z) || !Clear(x, z, l.FloorAt(x, z))) continue;
            Add(x, z, l.FloorAt(x, z));
        }
        var walks = l.Catwalks.Where(c => c.Slope == 0 && c.X1 - c.X0 >= 2.2 && c.Z1 - c.Z0 >= 2.2 && l.RegionAt((c.X0 + c.X1) * .5, (c.Z0 + c.Z1) * .5) != null).ToList();
        count = 0;
        for (int t = 0; t < 80 && count < 5 && walks.Count > 0; t++)
        {
            var c = walks[M.Fl(rng.Next() * walks.Count) % walks.Count];
            double x = rng.Range(c.X0 + .9, c.X1 - .9), z = rng.Range(c.Z0 + .9, c.Z1 - .9);
            if (Clear(x, z, c.Y0)) Add(x, z, c.Y0);
        }
    }
}
