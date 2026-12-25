using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>How a deathmatch is set up. Hard: 0 = easy, 1 = mild, 2 = extra angry.</summary>
public sealed class MatchSetup { public int Bots = 3, Hard = 1, Humans = 1; }
/// <summary>A safe place on the floor of the arena, to appear at or to walk to.</summary>
public sealed class Spot { public double X, Y, Z; public string Region = ""; public bool Corridor; }
/// <summary>Where a shot or blade meets a player.</summary>
public struct BodyHit { public Part Part; public double T, Px, Py, Pz, Nx, Ny, Nz; }
public sealed class LimbEvent { public Seat Victim = null!, By = null!; public Part Part; public V3 At; public bool Caught; }
public sealed class KillEvent { public Seat Victim = null!; public Seat? By; }

/// <summary>Deathmatch: you against computer opponents, or two players with half the screen each (Split), in one level. The first with 10 kills wins, or whoever leads after 3 minutes.</summary>
public sealed partial class World
{
    public const int KillLimit = 10; public const double MatchTime = 180, MatchRespawn = 3.5, FocusMax = 2.2;
    public const double AimPad = .14;
    static readonly Part[] BodyParts = { Part.Head, Part.Torso, Part.ArmL, Part.ArmR, Part.LegL, Part.LegR };
    public readonly MatchSetup? Match; public double Clock; public bool MatchOver; public string MatchEnd = ""; public List<Spot> Spots = new();
    /// <summary>Slow motion works in a bubble around whoever uses it, instead of on the whole world.</summary>
    public bool Bubbles => Seats.Length > 1;
    public static string Label(Seat s) => (s.Bot != null ? "BOT " : "P") + (s.Id + 1);
    /// <summary>All players, the leader first.</summary>
    public List<Seat> Standings => Seats.Where(s => !s.Away).OrderByDescending(s => s.P.Kills).ThenBy(s => s.P.Deaths).ThenByDescending(s => s.P.LimbsTaken).ThenBy(s => s.P.Alive ? 0 : 1).ThenBy(s => s.Id).ToList();
    static double L(double a, double b, double c) => a + (b - a) * c;

    int watching;
    /// <summary>While you lie dead you look through the eyes of somebody who still stands.</summary>
    Seat Watched
    {
        get
        {
            if (You.P.Alive) return Seats[watching = You.Id];
            if (!Seats[watching].P.Alive) watching = Math.Max(0, Array.FindIndex(Seats, s => s.P.Alive));
            return Seats[watching];
        }
    }
    /// <summary>Look through the next one's eyes.</summary>
    public void WatchNext(int dir) { if (You.P.Alive || Won) return; for (int i = 0; i < Seats.Length; i++) { watching = (watching + dir + Seats.Length) % Seats.Length; if (Seats[watching].P.Alive) return; } }

    // ---------- places in the arena ----------
    List<Spot> CollectSpots(int lv)
    {
        var l = Level; const double pad = .85, diag = pad * .75; var list = new List<Spot>(); var seen = new HashSet<(double, double, double)>();
        bool Bad(Region? r) => r == null || r.Level != lv || r.Pit || r.Lava || r.Id.StartsWith("passage_") || r.Id.EndsWith("gate_porch") || r.Id.EndsWith("throne_room");
        void Try(double x, double z, double? hint, bool nav)
        {
            int gx = M.Fl(x / Level.Cell), gz = M.Fl(z / Level.Cell); if (!l.InBounds(gx, gz) || l.IsSolid(gx, gz) || l.IsPitAt(x, z)) return;
            var r = l.RegionAt(x, z); if (Bad(r) || nav && !Nav.IsWalkable(gx, gz)) return;
            double y = hint is { } h ? l.FloorAtForY(x, z, h + .5, 1.2) : l.FloorAt(x, z);
            if (!double.IsFinite(y) || hint is { } q && Math.Abs(y - q) > 1.8 || l.InTowerShell(x, z, y + 1, pad) || l.Ceil[l.Idx(gx, gz)] - y < 2.2) return;
            foreach (var s in l.Stages) if (s?.Gate is { } g && !(g.Unlocked && g.Open >= .85) && M.Hypot(x - g.X, z - g.Z) < 4.2 && Math.Abs(y - g.Y) < 5) return;
            foreach (var o in l.Obstacles) if (o.Cover && x + pad > o.X0 && x - pad < o.X1 && z + pad > o.Z0 && z - pad < o.Z1) return;
            foreach (var p in l.Props) if (p.Solid && Math.Abs(p.Y - y) <= 2.2 && Math.Abs(x - p.X) < (p.W == 0 ? 1.2 : p.W) * .5 + pad && Math.Abs(z - p.Z) < (p.D == 0 ? 1.2 : p.D) * .5 + pad) return;
            foreach (var (dx, dz) in new[] { (pad, 0), (-pad, 0), (0, pad), (0, -pad), (diag, diag), (diag, -diag), (-diag, diag), (-diag, -diag) })
            {
                double nx = x + dx, nz = z + dz; int cx = M.Fl(nx / Level.Cell), cz = M.Fl(nz / Level.Cell);
                if (!l.InBounds(cx, cz) || l.IsSolid(cx, cz) || l.IsPitAt(nx, nz) || Bad(l.RegionAt(nx, nz)) || l.InTowerShell(nx, nz, y + 1, .15) || Math.Abs(l.FloorAtForY(nx, nz, y + .5, 1.2) - y) > 1.05) return;
            }
            if (seen.Add((M.Round(x / 3.2), M.Round(z / 3.2), M.Round(y / 2)))) list.Add(new Spot { X = x, Y = y, Z = z, Region = r!.Id, Corridor = r.Corridor });
        }
        foreach (var r in l.Regions)
        {
            if (Bad(r)) continue; int step = r.W * r.H > 350 ? 2 : 1;
            for (int cz = r.Z; cz < r.Z + r.H; cz += step) for (int cx = r.X; cx < r.X + r.W; cx += step) Try((cx + .5) * Level.Cell, (cz + .5) * Level.Cell, null, true);
        }
        foreach (var s in l.EnemySpawns) if (s.Level == lv && !s.Perch) Try(s.X, s.Z, s.Y, false);
        var st = l.Stages[lv]; if (lv != 3) Try(st.Key.X, st.Key.Z, lv >= 4 ? st.Key.Y : null, false);
        var rooms = list.FindAll(s => !s.Corridor); if (rooms.Count >= 16) list = rooms;
        if (list.Count == 0) list.Add(new Spot { X = st.Start.X, Y = st.Start.Y, Z = st.Start.Z, Region = "start" });
        return list;
    }
    T Any<T>(List<T> from) => from[M.Fl(Rng.Next() * from.Count)];
    void Shuffle<T>(List<T> a) { for (int i = a.Count - 1; i > 0; i--) { int j = M.Fl(Rng.Next() * (i + 1)); (a[i], a[j]) = (a[j], a[i]); } }
    static double Apart(double x, double y, double z, double x2, double y2, double z2) => M.Hypot(x - x2, (y - y2) * 1.35, z - z2);
    /// <summary>Places far apart, out of each other's sight and in different rooms, if there are any.</summary>
    List<Spot> PickSpawns(List<Spot> cands, int n)
    {
        double sep = Math.Max(45, Math.Min(95, M.Hypot(cands.Max(c => c.X) - cands.Min(c => c.X), cands.Max(c => c.Z) - cands.Min(c => c.Z)) * .3));
        var chosen = new List<Spot> { Any(Any(cands.GroupBy(c => c.Region).Select(g => g.ToList()).ToList())) };
        bool Sees(Spot c) => chosen.Exists(p => Math.Abs(c.Y - p.Y) <= 4.2 && M.Hypot(c.X - p.X, c.Z - p.Z) <= 140 && Level.LineClear(c.X, c.Z, p.X, p.Z));
        while (chosen.Count < n)
        {
            var scored = cands.Select(c => (C: c, D: chosen.Min(p => Apart(c.X, c.Y, c.Z, p.X, p.Y, p.Z)), Same: chosen.Exists(p => p.Region == c.Region))).Where(s => s.D >= 1.5).ToList();
            if (scored.Count == 0) { chosen.Add(Any(cands)); continue; }
            foreach (double min in new[] { sep, sep * .78, sep * .58, sep * .4, 22, 10, 0 })
            {
                var far = scored.FindAll(s => s.D >= min); if (far.Count == 0) continue;
                var hidden = far.FindAll(s => !Sees(s.C)); var pool = hidden.FindAll(s => !s.Same); if (pool.Count == 0) pool = hidden; if (pool.Count == 0) pool = far.FindAll(s => !s.Same); if (pool.Count == 0) pool = far;
                double floor = Math.Max(min, pool.Max(s => s.D) * .62); chosen.Add(Any(pool.FindAll(s => s.D >= floor)).C); break;
            }
        }
        Shuffle(chosen); return chosen;
    }
    /// <summary>Looking into the open, not at a wall.</summary>
    double ClearYaw(Spot s)
    {
        double off = Rng.Next() * (Math.PI * 2 / 12); var dirs = new List<(double Yaw, double Clear)>();
        for (int i = 0; i < 12; i++) { double yaw = off + i / 12.0 * Math.PI * 2; dirs.Add((yaw, Level.CastGrid(s.X, s.Z, -Math.Sin(yaw), -Math.Cos(yaw), 24, out var h, s.Y + 1.4, 0) ? h.T : 24)); }
        double best = dirs.Max(d => d.Clear); var good = dirs.FindAll(d => d.Clear >= Math.Max(8, best * .72));
        return good.Count > 0 ? Any(good).Yaw : dirs.Find(d => d.Clear == best).Yaw;
    }
    Spot PickRespawn(Seat me)
    {
        var others = Array.FindAll(Seats, s => s != me && s.P.Alive); if (others.Length == 0) return Any(Spots);
        var scored = Spots.ConvertAll(c => (C: c, D: others.Min(s => Apart(c.X, c.Y, c.Z, s.P.X, s.P.Y, s.P.Z)),
            Seen: Array.Exists(others, s => Math.Abs(c.Y - s.P.Y) <= 4.2 && Apart(c.X, c.Y, c.Z, s.P.X, s.P.Y, s.P.Z) < 120 && Level.LineClear(c.X, c.Z, s.P.X, s.P.Z))));
        var pool = scored.FindAll(s => !s.Seen && s.D >= 16); if (pool.Count == 0) pool = scored.FindAll(s => s.D >= 12); if (pool.Count == 0) pool = scored;
        double max = pool.Max(s => s.D); return Any(pool.FindAll(s => s.D >= max * .65)).C;
    }

    // ---------- start, clock, coming back, end ----------
    void StartMatch()
    {
        foreach (var s in Level.Stages) if (s != null) { s.Gate.Unlocked = false; s.Gate.Open = 0; s.KeyTaken = true; } // no keys here
        Spots = CollectSpots(Level.Index); var at = PickSpawns(Spots, Seats.Length);
        for (int i = 0; i < Seats.Length; i++) Seats[i].P.PutAt(at[i].X, at[i].Y, at[i].Z, ClearYaw(at[i]));
    }
    /// <summary>A few ghouls wander through every level. They attack everybody.</summary>
    void SpawnGhouls()
    {
        for (int lv = 1; lv <= 5; lv++)
        {
            var pool = lv == Level.Index ? Spots : CollectSpots(lv); var mixed = new List<Spot>(pool); Shuffle(mixed);
            int want = Math.Min(8, Math.Max(1, Math.Min(mixed.Count, Math.Max(6, mixed.Count / 8)))); var chosen = new List<Spot>();
            foreach (var (fromYou, apart) in new[] { (10, 9), (6, 5), (0, 2) })
                foreach (var s in mixed)
                {
                    if (chosen.Count >= want) break;
                    if (chosen.Contains(s) || lv == Level.Index && Array.Exists(Seats, q => M.Hypot(s.X - q.P.X, s.Z - q.P.Z) < fromYou) || chosen.Exists(c => M.Hypot(s.X - c.X, s.Z - c.Z) < apart)) continue;
                    chosen.Add(s);
                }
            foreach (var s in chosen)
            {
                var e = new Enemy(Enemies.Count + 1, EnemyDef.All["ghoul"], s.X, s.Z, Rng.Range(0, Math.PI * 2)) { Y = s.Y, Home = lv, Roam = pool };
                AI.Init(e); Enemies.Add(e);
            }
        }
    }
    void UpdateMatch(double dt)
    {
        if (Won) return; Clock += dt;
        foreach (var s in Seats)
        {
            if (s.P.Alive || s.Away) continue;
            if (s.RespawnT <= 0) s.RespawnT = MatchRespawn;
            s.RespawnT = Math.Max(0, s.RespawnT - dt); if (s.RespawnT <= 0) As(s, () => ComeBack(s));
        }
        if (Clock >= MatchTime) Finish("time");
    }
    void ComeBack(Seat s)
    {
        var at = PickRespawn(s); s.P.ComeBack(at, ClearYaw(at)); s.Bot?.Reset(); s.In = default; s.BurnDmgT = 0;
        s.Gun.Phase = Shotgun.Phases.Ready; s.Gun.T = 0; s.Blade.T = -1; s.Blade.Cool = 0; s.Blade.Hit.Clear(); s.HookHeld = false;
        s.Hook.Carry = null; ReleaseHarpoon(); s.Hook.Cooldown = s.Hook.Recoil = 0; s.Hook.FlingHold = false; s.Scale = 1; s.Slow = s.Bubble = 0; s.Slowing = false; s.Focus = FocusMax;
        Bus.Emit("player:respawn"); if (s.Bot == null) Bus.Emit("hud:message", "Back in the fight!");
    }
    void Finish(string why)
    {
        if (MatchOver) return;
        MatchOver = Won = true; MatchEnd = why; Bus.Emit("dm:gameover"); Bus.Emit("game:won");
    }
    /// <summary>A player's health is gone.</summary>
    void Eliminated(Seat s, Seat? by)
    {
        if (by == s) by = null;
        s.P.Deaths++; s.RespawnT = MatchRespawn; if (by != null) by.P.Kills++;
        Bus.Emit("player:eliminated", new KillEvent { Victim = s, By = by });
        As(You, () => Tell(by != null ? $"{Label(by)} eliminated {Label(s)}!" : $"{Label(s)} fell!"));
        if (Array.Exists(Seats, q => q.P.Kills >= KillLimit)) Finish("kills");
    }

    // ---------- hitting each other ----------
    /// <summary>The middle and half size of one part of a player, turned with the body: x = right, y = up, z = back.</summary>
    static (V3 C, V3 H) Box(Player t, Part part)
    {
        double c = t.Crawl;
        return part switch
        {
            Part.Head => (new(0, L(1.84, .6, c), L(0, -.18, c)), new(.22, L(.22, .2, c), .22)),
            Part.Torso => (new(0, L(1.24, .42, c), L(0, .08, c)), new(L(.27, .3, c), L(.36, .24, c), L(.22, .34, c))),
            Part.ArmL or Part.ArmR => (new(part == Part.ArmL ? -.42 : .42, L(1.28, .42, c), L(-.08, -.16, c)), new(.18, L(.35, .2, c), L(.24, .26, c))),
            _ => (new(part == Part.LegL ? -.17 : .17, .46, 0), new(.16, .46, .18))
        };
    }
    static V3 BodyAt(Player t, Part part)
    {
        var (c, _) = Box(t, part); double z = part == Part.Torso ? 0 : c.Z, cy = Math.Cos(t.Yaw), sy = Math.Sin(t.Yaw);
        return new V3(t.X + c.X * cy + z * sy, t.Y + c.Y, t.Z - c.X * sy + z * cy);
    }
    static bool BodyRay(Player t, double ox, double oy, double oz, double dx, double dy, double dz, double max, double pad, out BodyHit hit)
    {
        hit = default; double cy = Math.Cos(t.Yaw), sy = Math.Sin(t.Yaw), rx = ox - t.X, rz = oz - t.Z; bool any = false;
        var o = new V3(rx * cy - rz * sy, oy - t.Y, rx * sy + rz * cy); var d = new V3(dx * cy - dz * sy, dy, dx * sy + dz * cy);
        for (int pass = 0; pass < (pad > 0 ? 2 : 1) && !any; pass++) foreach (var part in BodyParts) // first exactly, then with a little help
        {
            if (t.Lost(part)) continue; var (c, h) = Box(t, part); double p = pass * pad, near = 0, far = max; int axis = -1, sign = 1;
            if (!Slab(o.X, d.X, c.X, h.X + p, 0) || !Slab(o.Y, d.Y, c.Y, h.Y + p * .8, 1) || !Slab(o.Z, d.Z, c.Z, h.Z + p, 2) || near <= 0 || near > max || any && near >= hit.T) continue;
            double lx = axis == 0 ? sign : 0, lz = axis == 2 ? sign : 0; any = true;
            hit = new BodyHit { Part = part, T = near, Px = ox + dx * near, Py = oy + dy * near, Pz = oz + dz * near, Nx = lx * cy + lz * sy, Ny = axis == 1 ? sign : 0, Nz = -lx * sy + lz * cy };

            bool Slab(double from, double dir, double mid, double half, int a)
            {
                double lo = mid - half, hi = mid + half; if (Math.Abs(dir) < 1e-8) return from >= lo && from <= hi;
                double t1 = (lo - from) / dir, t2 = (hi - from) / dir; int s = -1; if (t1 > t2) { (t1, t2) = (t2, t1); s = 1; }
                if (t1 > near) { near = t1; axis = a; sign = s; }
                far = Math.Min(far, t2); return near <= far;
            }
        }
        return any;
    }
    /// <summary>The nearest other player on a line.</summary>
    bool RivalOnRay(double ox, double oy, double oz, double dx, double dy, double dz, double max, double pad, out Seat? who, out BodyHit best)
    {
        who = null; best = default; if (Match == null) return false;
        foreach (var s in Seats)
        {
            if (s == Me || !s.P.Alive || M.Hypot(s.P.X - ox, s.P.Z - oz) > max + 2.8) continue;
            if (BodyRay(s.P, ox, oy, oz, dx, dy, dz, max, pad, out var h) && (who == null || h.T < best.T)) { best = h; who = s; }
        }
        return who != null;
    }
    /// <summary>Somebody almost in the harpoon's sights: it bends a little towards them.</summary>
    bool Assist(double max, out V3 at, out double dist)
    {
        at = default; dist = 0; if (Match == null) return false;
        var p = Player; var f = p.Forward(); double best = double.PositiveInfinity;
        foreach (var s in Seats)
        {
            var o = s.P; if (s == Me || !o.Alive) continue;
            double y = o.Y + L(1.24, .42, o.Crawl), dx = o.X - p.X, dy = y - p.EyeY, dz = o.Z - p.Z, d = M.Hypot(dx, dy, dz); if (d < 1.2 || d > max) continue;
            double dot = (dx * f.X + dy * f.Y + dz * f.Z) / d; if (dot < Math.Cos(.085)) continue;
            double ang = Math.Acos(Math.Min(1, dot)); if (!(ang < best - .004 || Math.Abs(ang - best) <= .004 && d < dist) || !Physics.HasLOS(p.X, p.EyeY, p.Z, o.X, y, o.Z)) continue;
            best = ang; dist = d; at = new V3(o.X, y, o.Z);
        }
        return best < 1;
    }
    /// <summary>One player hurts another: heads count more, arms and legs can come off. True = a critical hit.</summary>
    bool HitRival(Seat s, BodyHit h, V3 d, double dmg, string kind, bool caught = false)
    {
        if (!s.P.Alive || Dead || Won) return false; bool crit = false; double body = dmg; var by = Me;
        Particles.Blood(h.Px, h.Py, h.Pz, h.Nx * .6 - d.X * .25, h.Ny * .5 + .35, h.Nz * .6 - d.Z * .25, 3 + M.Fl(dmg / 3), 4.6, 1.8);
        Particles.Mist(h.Px, h.Py, h.Pz, -d.X * .35, .28, -d.Z * .35, 2, 2.2, 1.1);
        if (dmg >= 6) Particles.Clots(h.Px, h.Py, h.Pz, d.X * .5, .6, d.Z * .5, 2, 4, 1.6);
        if (h.Part == Part.Head) { body = dmg * 1.45; crit = true; }
        else if (h.Part != Part.Torso && !s.P.Lost(h.Part))
        {
            ref var hp = ref s.P.Limbs[(int)h.Part]; hp = Math.Max(0, hp - dmg * (kind == "sword" ? 1.45 : kind == "shotgun" ? 1.35 : 1.4)); body = dmg * .85;
            if (hp <= 0) { Sever(s, h, d, caught); crit = true; body += 8; }
        }
        double knock = kind switch { "sword" => 5.5, "harpoon_throw" => 4.5, "harpoon" => 2.5, _ => .42 };
        As(s, () => Hurt(body, by.P.X, by.P.Z, knock, kind, by));
        return crit;
    }
    void Sever(Seat s, BodyHit h, V3 d, bool caught)
    {
        var by = Me; var p = s.P; Player.LimbsTaken++; p.Gone[(int)h.Part] = true;
        if (h.Part == Part.ArmR) { As(s, () => { Hook.Carry = null; ReleaseHarpoon(); }); s.Gun.Phase = Shotgun.Phases.Ready; s.Gun.T = 0; } else if (h.Part == Part.ArmL) s.Blade.T = -1;
        if (p.Crawling) p.WingFlying = false;
        Particles.Blood(h.Px, h.Py, h.Pz, -d.X * .4, .8, -d.Z * .4, 24, 5.6, 2.3); Particles.Clots(h.Px, h.Py, h.Pz, d.X * .5, .9, d.Z * .5, 6, 4.8, 1.9);
        Bus.Emit("blood:splat", new SplatEvent { X = h.Px, Y = Level.FloorAtForY(h.Px, h.Pz, p.Y + .4, PlayerCfg.StepHeight), Z = h.Pz, Size = .95 });
        if (!caught) { double vx = d.X * 4.5 + (Rng.Next() - .5) * 3.4, vy = 2.8 + Rng.Next() * 2.2, vz = d.Z * 4.5 + (Rng.Next() - .5) * 3.4; Gibs.Spawn(h.Part, "player", h.Px, h.Py, h.Pz, vx, vy, vz, .24, .26); }
        Bus.Emit("player:sever", new LimbEvent { Victim = s, By = by, Part = h.Part, At = new V3(h.Px, h.Py, h.Pz), Caught = caught });
        if (s.Bot == null) As(s, () => Bus.Emit("hud:message", h.Part == Part.ArmL ? "LEFT ARM SEVERED! Sword lost!" : h.Part == Part.ArmR ? "RIGHT ARM SEVERED! Shotgun lost!" : p.Crawling ? "BOTH LEGS SEVERED! Crawling!" : "LEG SEVERED! Movement slowed!"));
        if (by.Bot == null && !caught) Bus.Emit("hud:message", $"Severed {Label(s)}'s {(h.Part == Part.ArmL ? "left arm" : h.Part == Part.ArmR ? "right arm" : "leg")}!");
    }
    void StrikeRivals(double fx, double fz, double tx, double ty, double tz)
    {
        if (Match == null) return; var p = Player;
        foreach (var s in Seats)
        {
            var o = s.P; if (s == Me || !o.Alive || Blade.Hit.Contains(s)) continue;
            double dx = o.X - p.X, dz = o.Z - p.Z, dist = M.Hypot(dx, dz); if (dist > 2.95 + o.Radius || dist < 1e-3 || (dx * fx + dz * fz) / dist < .32) continue;
            if (o.Y > p.Y + 2.3 || o.Y + (o.Crawling ? .95 : 2.15) < p.Y - .3 || !Physics.HasLOS(p.X, p.EyeY, p.Z, o.X, o.Y + (o.Crawling ? .45 : 1.1), o.Z)) continue;
            var part = Part.Torso; double bd = double.PositiveInfinity;
            foreach (var q in BodyParts) { if (o.Lost(q)) continue; var at = BodyAt(o, q); double d = M.Hypot(at.X - tx, at.Y - ty, at.Z - tz) - (q >= Part.ArmL ? .14 : 0); if (d < bd) { bd = d; part = q; } }
            var c = BodyAt(o, part); Blade.Hit.Add(s); Bus.Emit("sword:hit", c);
            Bus.Emit("player:hitconfirm", HitRival(s, new BodyHit { Part = part, Px = c.X, Py = c.Y, Pz = c.Z, Nx = -fx, Ny = .1, Nz = -fz }, new V3(fx, .08, fz), 44, "sword"));
        }
    }

    // ---------- the harpoon against players ----------
    void HookRival(Harpoon h, Seat s, BodyHit hit)
    {
        h.X = hit.Px; h.Y = hit.Py; h.Z = hit.Pz; var o = s.P; var dir = new V3(h.Dx, h.Dy, h.Dz);
        if (h.Thrown is { } t)
        {
            HitRival(s, hit, dir, t.Spike != null ? 60 : 42, "harpoon_throw");
            o.Vx += h.Dx * 8.5; o.Vz += h.Dz * 8.5; o.Vy = Math.Max(o.Vy, 3);
            Particles.Blood(hit.Px, hit.Py, hit.Pz, h.Dx * .45, .7, h.Dz * .45, 18, 5.2, 2.1); Particles.Mist(hit.Px, hit.Py, hit.Pz, h.Dx * .3, .5, h.Dz * .3, 4, 2.4, 1.3);
            Hitstop = Math.Max(Hitstop, .035); Bus.Emit("harpoon:hook", h); Bus.Emit("player:hitconfirm", true); DropThrown(hit.Px, hit.Py, hit.Pz, -h.Dx, .25, -h.Dz);
        }
        else
        {
            bool can = hit.Part >= Part.ArmL && !o.Lost(hit.Part) && h.Carry == null && h.Reel == null, crit = HitRival(s, hit, dir, 36, "harpoon", can), caught = can && o.Lost(hit.Part);
            if (caught)
            {
                bool arm = hit.Part is Part.ArmL or Part.ArmR; h.Carry = new Carried { Part = hit.Part, Type = "player", Seed = s.Id * .137 + ((int)hit.Part - (int)Part.ArmL) * .31, Dmg = .6 };
                if (arm) Player.Shells = PlayerCfg.MaxShells;
                Bus.Emit("hud:message", $"Ripped {Label(s)}'s {(arm ? "arm! Shotgun loaded — fire harpoon to launch!" : "leg! Fire harpoon to launch!")}");
            }
            double tug = caught ? 4.5 : 7.5; o.Vx -= h.Dx * tug; o.Vz -= h.Dz * tug; o.Vy = Math.Max(o.Vy, 2.2);
            Bus.Emit("harpoon:hook", h); Bus.Emit("player:hitconfirm", crit || caught);
        }
        h.Phase = Harpoon.Phases.Retracting; h.Cooldown = h.CooldownMax = .55;
    }
    /// <summary>Somebody's arm or leg lying about: the harpoon can pick it up to throw.</summary>
    Gib? GroundLimb(double ox, double oy, double oz, double dx, double dy, double dz, double max)
    {
        Gib? best = null; if (Match == null) return null;
        foreach (var g in Gibs.Bodies)
        {
            if (g.Type != "player" || g.Part is not >= Part.ArmL) continue;
            double x = g.X - ox, y = g.Y - oy, z = g.Z - oz, t = x * dx + y * dy + z * dz, r = g.Radius + .36; if (t < 0 || t > max) continue;
            x -= dx * t; y -= dy * t; z -= dz * t; if (x * x + y * y + z * z > r * r) continue;
            best = g; max = t;
        }
        return best;
    }
    void GrabLimb(Harpoon h, Gib g)
    {
        Gibs.Take(g); h.X = g.X; h.Y = g.Y; h.Z = g.Z; h.Carry = new Carried { Part = g.Part!.Value, Type = "player", Seed = g.Id * .31, Dmg = .6 };
        Particles.Blood(g.X, g.Y, g.Z, -h.Dx * .4, .6, -h.Dz * .4, 10, 3.4, 1.4); Bus.Emit("harpoon:hook", h); Bus.Emit("hud:message", "Limb snagged! Fire harpoon to launch!");
        h.Phase = Harpoon.Phases.Retracting;
    }
    /// <summary>In a match slow motion only comes from aiming the harpoon, as long as your focus lasts.</summary>
    void SlowAim(double dt, Seat s)
    {
        var inp = s.In; bool aiming = s.Bot == null && s.P.Alive && !Dead && !Won && s.P.HasArmR && !inp.LetGo && inp.Harpoon && (s.Hook.Phase == Harpoon.Phases.Aiming || s.Hook.Phase == Harpoon.Phases.Idle && s.Hook.Cooldown <= 0 && !s.HookHeld);
        bool want = aiming && (s.Slowing ? s.Focus > 0 : s.Focus >= .25);
        if (want) s.Focus = Math.Max(0, s.Focus - dt); else if (!aiming) s.Focus = Math.Min(FocusMax, s.Focus + dt * .42);
        if (want && !s.Slowing) As(s, () => Bus.Emit("world:slowmo")); s.Slowing = want; double ease = Math.Min(1, dt * (want ? HarpoonCfg.SlowMoIn : HarpoonCfg.SlowMoOut));
        s.Scale += ((want ? .38 : 1) - s.Scale) * ease; if (!want && s.Scale >= .995) s.Scale = 1;
        s.Slow = M.Clamp((1 - s.Scale) / .72, 0, 1); s.Bubble += ((want ? 1 : 0) - s.Bubble) * ease; if (s.Bubble < .005) s.Bubble = 0;
    }
}
