using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>How good a computer opponent is. The numbers are the middle setting; Easy and ExtraAngry change what differs.</summary>
public sealed record BotCfg
{
    public double Vision = 42, HalfCos = Math.Cos(1.12), CloseAware = 5, FireRange = 24, Melee = 2.8, MinDist = 6, MaxDist = 14, YawTurn = 3.1, PitchTurn = 2.2, PatrolTurn = 3.6,
        ReactMin = .36, ReactMax = .62, SpreadYaw = .165, SpreadPitch = .105, MoveSpread = .065, FireTol = .28, PauseMin = .52, PauseMax = .92,
        BurstMin = .45, BurstMax = .85, RestMin = 1.4, RestMax = 2.8, Strafe = .55, Memory = 1.8, Alert = 2.4, Move = 1, Advance = .85, Acquire = .1,
        FlyStart = 48, FlyReserve = 18, FlyHeight = 6.2, FlyCoolMin = 2.4, FlyCoolMax = 4.8, FlyMin = 1.8, FlyMax = 3.4, FlyCombat = .48, FlyPatrol = .38, FlyEvade = .55;
    public const double Reach = 2.8, Whisker = 3.6, SideFeel = 2.2, StuckCheck = .85, StuckMin = .55, WhiskerEvery = .085, NavEvery = .28, ProbeEvery = .12, FlyHeadroom = 4.2, FlyDecide = .55;
    public static readonly BotCfg Mild = new(),
        Easy = new()
        {
            Vision = 30, HalfCos = Math.Cos(.92), CloseAware = 3.5, FireRange = 19, MinDist = 7.5, MaxDist = 16.5, YawTurn = 2, PitchTurn = 1.6, PatrolTurn = 2.8, ReactMin = .68, ReactMax = 1.1,
            SpreadYaw = .28, SpreadPitch = .17, MoveSpread = .1, FireTol = .34, PauseMin = 1.05, PauseMax = 1.65, BurstMin = .25, BurstMax = .48, RestMin = 2.6, RestMax = 4.5, Strafe = .32,
            Memory = 1.1, Alert = 1.5, Move = .84, Advance = .72, Acquire = .14, FlyStart = 62, FlyReserve = 24, FlyHeight = 4.2, FlyCoolMin = 4.8, FlyCoolMax = 8.2, FlyMin = 1.2, FlyMax = 2.3, FlyCombat = .24, FlyPatrol = .2, FlyEvade = .25
        },
        ExtraAngry = new()
        {
            Vision = 56, HalfCos = Math.Cos(1.38), CloseAware = 9, FireRange = 31, MinDist = 4.2, MaxDist = 10.5, YawTurn = 5.8, PitchTurn = 4.2, PatrolTurn = 4.9, ReactMin = .12, ReactMax = .24,
            SpreadYaw = .068, SpreadPitch = .045, MoveSpread = .028, FireTol = .2, PauseMin = .18, PauseMax = .36, BurstMin = .55, BurstMax = 1, RestMin = .9, RestMax = 1.8, Strafe = .72,
            Memory = 3.4, Alert = 4.2, Move = 1, Advance = 1, Acquire = .06, FlyStart = 34, FlyReserve = 14, FlyHeight = 8.2, FlyCoolMin = 1.2, FlyCoolMax = 2.6, FlyMin = 2.2, FlyMax = 4.2, FlyCombat = .78, FlyPatrol = .58, FlyEvade = .85
        };
    public static BotCfg Of(int hard) => hard == 0 ? Easy : hard == 2 ? ExtraAngry : Mild;
}

/// <summary>A computer opponent in a deathmatch. It looks, thinks and then "presses buttons" like a player: walking, aiming with errors, shooting, the sword and the wings.</summary>
public sealed class Bot
{
    enum Fly { None, Escape, Combat, Gap, Patrol, Climb }
    struct Space { public double Floor, Head, Top, Lava; public bool Outdoor, Pit; }

    readonly World w; readonly int slot; readonly BotCfg c;
    Seat? target; Spot? waypoint; V3? lastSeen; int targetId = -1;
    double waypointT, lostT, reactT, pauseT, strafeT, spreadYaw, spreadPitch, spreadT, alertT, health, stuckT, stuckX, stuckZ, turnT;
    double acquireT, whiskerT, navT, probeT, sideClear, backClear, steerYaw, navX, navZ; int strafe, turnDir; bool stuckInit, first, sideHazard, hasNav, hasSteer;
    Fly mode; double flyT, flyCool, flyY, flyDecide; bool pulse;

    public Bot(World world, int slot, int hard) { w = world; this.slot = slot; c = BotCfg.Of(hard); Reset(); }
    public void Reset()
    {
        target = null; waypoint = null; lastSeen = null; targetId = -1; first = true; stuckInit = sideHazard = hasNav = hasSteer = pulse = false; strafe = turnDir = 0; mode = Fly.None;
        waypointT = lostT = reactT = pauseT = spreadYaw = spreadPitch = spreadT = alertT = stuckT = stuckX = stuckZ = turnT = flyT = flyY = 0; strafeT = 1; health = 100; sideClear = backClear = 99;
        flyCool = .5 + slot % 4 * .35; flyDecide = .25 + slot % 4 * .12; acquireT = whiskerT = navT = probeT = slot % 4 * .025;
    }
    double Rand() => w.Rng.Next();
    double Range(double a, double b) => a + (b - a) * Rand();

    // ---------- wings ----------
    Space Around(Player p)
    {
        var l = w.Level; double floor = l.FloorAtForY(p.X, p.Z, p.Y, 1), ceil = l.CeilAtForY(p.X, p.Z, p.Y); bool outdoor = l.IsOutdoorAt(p.X, p.Z) || l.IsOnRoofAt(p.X, p.Z, p.Y);
        if (!double.IsFinite(ceil)) ceil = floor + 26;
        return new Space { Floor = floor, Head = ceil - floor, Outdoor = outdoor, Top = Math.Min(ceil - 2.25, floor + c.FlyHeight + (outdoor ? 2.4 : 0)), Pit = l.IsPitAt(p.X, p.Z), Lava = l.LavaSurfaceAt(p.X, p.Z) };
    }
    bool CanFly(Player p, bool emergency)
    {
        if (!p.Alive || p.Crawling || p.WingExhausted) return false;
        if (emergency) return p.WingEnergy > 0;
        return mode != Fly.None || p.WingFlying ? p.WingEnergy > c.FlyReserve : p.WingEnergy >= c.FlyStart;
    }
    void Start(Fly m, double secs, double y, Space s) { mode = m; flyT = Math.Max(.4, secs); flyY = Math.Max(s.Floor + 1.4, Math.Min(s.Top, y)); pulse = true; }
    bool Wings(Player p, double dt, Player? foe, V3? goal, bool hurt, bool hazard, bool hop)
    {
        var s = Around(p); if (flyCool > 0) flyCool = Math.Max(0, flyCool - dt); flyDecide -= dt;
        // out of blood, acid and lava first
        if (p.InBlood || p.InAcid || p.Y <= s.Lava + 2.4 || s.Pit && !p.OnGround && p.Y < s.Floor + 3.5)
        {
            if (CanFly(p, true)) { Start(Fly.Escape, .9, Math.Max(s.Floor + 3.2, (double.IsNaN(s.Lava) ? s.Floor : s.Lava) + 3.6), s); return true; }
            mode = Fly.None; pulse = false; return false;
        }
        if (mode != Fly.None)
        {
            flyT -= dt;
            if (!CanFly(p, mode == Fly.Escape) || mode != Fly.Escape && s.Head < BotCfg.FlyHeadroom - .5 || flyT <= 0)
            {
                flyCool = mode == Fly.Escape ? Math.Min(1, c.FlyCoolMin * .4) : Range(c.FlyCoolMin, c.FlyCoolMax); mode = Fly.None; pulse = false;
            }
            else if (mode == Fly.Combat && foe != null) flyY = Math.Max(s.Floor + 1.4, Math.Min(s.Top, Math.Max(s.Floor + 2.2, foe.Y + 1.4)));
            else if (mode == Fly.Climb && goal is { } g)
            {
                flyY = Math.Max(s.Floor + 1.4, Math.Min(s.Top, Math.Max(s.Floor + 1.6, g.Y + 1.2)));
                if (p.Y >= g.Y + .45 && flyT < .6) flyT = Math.Min(flyT, .25);
            }
        }
        if (mode == Fly.None && s.Head >= BotCfg.FlyHeadroom && CanFly(p, false))
        {
            double hi = Math.Max(s.Floor + 1.8, Math.Min(s.Top, s.Floor + c.FlyHeight)), lo = Math.Min(hi, s.Floor + 2.2);
            if (foe != null)
            {
                bool up = !foe.OnGround && foe.Y > s.Floor + 1.3 || foe.WingFlying || foe.Y > p.Y + 1.5;
                if (up && flyCool <= .6) { double d = Range(c.FlyMin, c.FlyMax); Start(Fly.Combat, d, Math.Max(lo, foe.Y + Range(.8, 2)), s); }
                else if (hurt && flyCool <= .4 && Rand() < c.FlyEvade) { double d = Range(c.FlyMin * .85, c.FlyMax * .9); Start(Fly.Combat, d, Range(lo, hi), s); }
                else if (flyDecide <= 0 && flyCool <= 0)
                {
                    flyDecide = BotCfg.FlyDecide;
                    if (Rand() < Math.Min(.92, c.FlyCombat + (s.Outdoor ? .14 : 0))) { double d = Range(c.FlyMin, c.FlyMax); Start(Fly.Combat, d, Range(lo, hi), s); }
                }
            }
            else if (hazard) Start(Fly.Gap, Range(1.3, 2.2), Math.Min(hi, s.Floor + 3.2), s);
            else if (hop) Start(Fly.Patrol, Range(1.1, 1.8), Math.Min(hi, s.Floor + 2.8), s);
            else if (goal is { } g)
            {
                if (g.Y > p.Y + 1.35) Start(Fly.Climb, Range(1.6, 3), g.Y + 1.25, s);
                else if (flyDecide <= 0 && flyCool <= 0)
                {
                    flyDecide = BotCfg.FlyDecide;
                    if (M.Hypot(g.X - p.X, g.Z - p.Z) > 7 && Rand() < Math.Min(.88, c.FlyPatrol + (s.Outdoor ? .2 : 0))) { double d = Range(c.FlyMin, c.FlyMax); Start(Fly.Patrol, d, Range(lo, hi), s); }
                }
            }
        }
        else if (flyDecide <= 0) flyDecide = BotCfg.FlyDecide;
        if (mode == Fly.None) return pulse = false;
        // beat the wings only as much as it takes to stay at that height
        double want = Math.Max(s.Floor + 1.35, Math.Min(s.Top, flyY));
        if (p.Y >= s.Top - .15) return pulse = false;
        if (mode == Fly.Escape && p.Y < want) return pulse = true;
        double soon = p.Y + p.Vy * .15;
        if (soon < want - .35 || p.Vy < -3.4 && p.Y < want + .5) pulse = true; else if (soon > want + .45) pulse = false;
        return pulse;
    }

    // ---------- seeing and aiming ----------
    void Jitter(double flat, double speed)
    {
        double far = Math.Min(1.35, .9 + flat / 38), move = speed > 1.2 ? c.MoveSpread : 0, yaw = c.SpreadYaw * far + move, pitch = c.SpreadPitch * far + move * .5;
        int sign = Rand() < .5 ? -1 : 1; spreadYaw = sign * (.3 + .7 * Rand()) * yaw; spreadPitch = Range(-pitch, pitch); spreadT = Range(.24, .48);
    }
    Seat? Look(Player p)
    {
        Seat? best = null; double bd = double.PositiveInfinity;
        foreach (var s in w.Seats)
        {
            var o = s.P; if (o == p || !o.Alive) continue;
            double dx = o.X - p.X, dz = o.Z - p.Z, ay = o.Y + (o.Crawling ? .55 : 1.15), dist = M.Hypot(dx, ay - p.EyeY, dz), flat = M.Hypot(dx, dz); if (dist > c.Vision) continue;
            bool cone = flat <= c.Vision && (flat < 1e-4 || (dx * -Math.Sin(p.Yaw) + dz * -Math.Cos(p.Yaw)) / flat >= c.HalfCos);
            if (!cone && flat > c.CloseAware && alertT <= 0 && s.Id != targetId || !w.Physics.HasLOS(p.X, p.EyeY, p.Z, o.X, ay, o.Z) || dist >= bd) continue;
            bd = dist; best = s;
        }
        return best;
    }
    double Clear(double x, double y, double z, double dx, double dz, double max) => w.Physics.Raycast(x, y, z, dx, 0, dz, max, out var h) ? h.T : max;
    bool Hazard(double x, double z, double dx, double dz, double d) => w.Level.IsPitAt(x + dx * d, z + dz * d) || !double.IsNaN(w.Level.LavaSurfaceAt(x + dx * d, z + dz * d));
    /// <summary>Feels ahead, left and right for walls and pits and bends the way round them.</summary>
    double Around(Player p, double dirX, double dirZ, bool flying)
    {
        double yaw = Math.Atan2(-dirX, -dirZ), y = p.Y + .9;
        (double Clear, bool Hazard) Feel(double a) { double dx = -Math.Sin(a), dz = -Math.Cos(a); return (Clear(p.X, y, p.Z, dx, dz, BotCfg.Whisker), !flying && Hazard(p.X, p.Z, dx, dz, 1.8)); }
        var (mid, l, r) = (Feel(yaw), Feel(yaw + .56), Feel(yaw - .56));
        if (mid.Hazard || mid.Clear < 2.2) return yaw + ((l.Hazard ? 0 : l.Clear) >= (r.Hazard ? 0 : r.Clear) ? 1.05 : -1.05);
        return l.Clear < 1.9 || l.Hazard ? yaw - .52 : r.Clear < 1.9 || r.Hazard ? yaw + .52 : yaw;
    }
    Spot? NextWaypoint(Player p)
    {
        var list = w.Spots; if (list.Count < 2) return list.Count == 0 ? null : list[0];
        Spot? spare = null;
        for (int i = 0; i < Math.Min(24, list.Count); i++)
        {
            var s = list[M.Fl(Rand() * list.Count)]; if (s == waypoint) continue;
            double d = M.Hypot(s.X - p.X, s.Z - p.Z); if (d >= 10 && d <= 85) return s;
            if (spare == null && d >= 8) spare = s;
        }
        return spare ?? list.Find(s => s != waypoint);
    }

    /// <summary>What it does with its "controller" this moment.</summary>
    public PlayerInput Sample(Player p, double dt)
    {
        var o = new PlayerInput(); if (!p.Alive || dt <= 0) return o;
        bool now = first; first = false;
        bool hurt = p.Health < health - .5 || p.HurtFlash > .12; if (hurt) { alertT = c.Alert; acquireT = 0; }
        health = p.Health; alertT = Math.Max(0, alertT - dt); turnT = Math.Max(0, turnT - dt); pauseT = Math.Max(0, pauseT - dt);
        acquireT -= dt; if (now || acquireT <= 0 || target is { P.Alive: false }) { acquireT = c.Acquire; target = Look(p); }
        if (target is { } t)
        {
            if (targetId != t.Id) { targetId = t.Id; reactT = Range(c.ReactMin, c.ReactMax); strafe = 0; strafeT = Range(.7, 1.5); spreadT = 0; }
            lastSeen = new V3(t.P.X, t.P.Y, t.P.Z); lostT = c.Memory; Fight(p, t.P, dt, hurt, now, ref o); return o;
        }
        if (lostT > 0) { lostT = Math.Max(0, lostT - dt); if (lostT <= 0) { targetId = -1; lastSeen = null; } } else targetId = -1;
        Wander(p, dt, hurt, now, ref o); return o;
    }
    void Fight(Player p, Player t, double dt, bool hurt, bool now, ref PlayerInput o)
    {
        reactT = Math.Max(0, reactT - dt);
        double dx = t.X - p.X, dz = t.Z - p.Z, flat = M.Hypot(dx, dz), speed = M.Hypot(t.Vx, t.Vz), dy = t.Y + (t.Crawling ? .5 : 1.15) - p.EyeY; if (flat == 0) flat = 1e-4;
        spreadT -= dt; if (spreadT <= 0) Jitter(flat, speed);
        double yaw = c.YawTurn * dt, pitch = c.PitchTurn * dt;
        o.LookYaw = M.Clamp(M.AngleDiff(p.Yaw, Math.Atan2(-dx, -dz) + spreadYaw), -yaw, yaw); o.LookPitch = M.Clamp(M.Clamp(Math.Atan2(dy, flat) + spreadPitch, -1.15, 1.15) - p.Pitch, -pitch, pitch);
        o.Fly = Wings(p, dt, t, null, hurt, false, false); bool airborne = mode != Fly.None || p.WingFlying || !p.OnGround;
        // now and then a short step aside
        strafeT -= dt; probeT -= dt;
        if (now || probeT <= 0)
        {
            probeT = BotCfg.ProbeEvery; sideClear = backClear = 99; sideHazard = false;
            if (strafe != 0) { double sx = Math.Cos(p.Yaw) * strafe, sz = -Math.Sin(p.Yaw) * strafe; sideClear = Clear(p.X, p.Y + .9, p.Z, sx, sz, BotCfg.SideFeel); sideHazard = !airborne && Hazard(p.X, p.Z, sx, sz, 1.5); }
            if (flat < c.MinDist) backClear = Clear(p.X, p.Y + .9, p.Z, Math.Sin(p.Yaw), Math.Cos(p.Yaw), 2);
        }
        if (strafe != 0 && (sideClear < 1.35 || sideHazard)) { strafe = 0; strafeT = Range(c.RestMin, c.RestMax); probeT = 0; }
        else if (strafeT <= 0)
        {
            if (strafe != 0) { strafe = 0; strafeT = Range(c.RestMin, c.RestMax); }
            else { strafe = Rand() < .5 ? -1 : 1; strafeT = Range(c.BurstMin, c.BurstMax); probeT = 0; }
        }
        o.MoveX = strafe * c.Strafe;
        bool gun = p.HasArmR && p.Shells > 0;
        o.MoveZ = mode == Fly.Escape ? 1 : !gun && p.HasArmL ? c.Move : flat > c.MaxDist ? c.Advance * c.Move : flat < c.MinDist ? backClear > 1.4 ? -.6 * c.Move : 0 : .2 * c.Move;
        double off = Math.Abs(M.AngleDiff(p.Yaw, Math.Atan2(-dx, -dz))); if (reactT > 0) return;
        if (flat <= c.Melee && Math.Abs(dy) < 2.2 && p.HasArmL && off < .55) o.Sword = true;
        if (gun && flat <= c.FireRange && off <= c.FireTol && pauseT <= 0) { o.Fire = true; pauseT = Range(c.PauseMin, c.PauseMax); Jitter(flat, speed); }
    }
    void Wander(Player p, double dt, bool hurt, bool now, ref PlayerInput o)
    {
        if (!stuckInit) { stuckX = p.X; stuckZ = p.Z; stuckInit = true; }
        bool hop = false; stuckT += dt;
        if (stuckT >= BotCfg.StuckCheck)
        {
            hop = M.Hypot(p.X - stuckX, p.Z - stuckZ) < BotCfg.StuckMin; stuckX = p.X; stuckZ = p.Z; stuckT = 0;
            if (hop) { turnDir = Rand() < .5 ? 1 : -1; turnT = .55; waypoint = NextWaypoint(p); waypointT = navT = whiskerT = 0; }
        }
        // after someone it just lost, otherwise from place to place
        V3? goal = null;
        if (lastSeen is { } seen && lostT > 0) { if (M.Hypot(seen.X - p.X, seen.Z - p.Z) < 2.2) { lastSeen = null; lostT = 0; } else goal = seen; }
        if (goal == null)
        {
            waypointT += dt;
            if (waypoint == null || M.Hypot(waypoint.X - p.X, waypoint.Z - p.Z) <= BotCfg.Reach || waypointT > 14) { waypoint = NextWaypoint(p); waypointT = navT = whiskerT = 0; }
            if (waypoint != null) goal = new V3(waypoint.X, waypoint.Y, waypoint.Z);
        }
        bool hazard = Hazard(p.X, p.Z, -Math.Sin(p.Yaw), -Math.Cos(p.Yaw), 2.2);
        o.Fly = Wings(p, dt, null, goal, hurt, hazard, hop); bool flying = mode is Fly.Gap or Fly.Escape or Fly.Patrol or Fly.Climb || p.WingFlying;
        double steer = p.Yaw;
        if (turnT > 0 && mode == Fly.None) steer = p.Yaw + turnDir * 1.4;
        else if (goal is { } g)
        {
            navT -= dt;
            if (now || navT <= 0 || !hasNav)
            {
                navT = BotCfg.NavEvery; double dx = g.X - p.X, dz = g.Z - p.Z;
                if (!flying && w.Nav.Steer(p.X, p.Z, g.X, g.Z, p.Radius, p.Y, out double sx, out double sz)) { dx = sx; dz = sz; }
                double len = M.Hypot(dx, dz); hasNav = len > 1e-4; if (hasNav) { navX = dx / len; navZ = dz / len; }
            }
            whiskerT -= dt;
            if (hasNav) { if (now || whiskerT <= 0 || !hasSteer) { whiskerT = BotCfg.WhiskerEvery; steerYaw = Around(p, navX, navZ, flying); hasSteer = true; } steer = steerYaw; }
        }
        else if (alertT > 0) steer = p.Yaw + 2.2;
        double off = M.AngleDiff(p.Yaw, steer), turn = c.PatrolTurn * dt, tilt = c.PitchTurn * .6 * dt;
        o.LookYaw = M.Clamp(off, -turn, turn); o.LookPitch = M.Clamp((mode != Fly.None ? -.14 : 0) - p.Pitch, -tilt, tilt);
        o.MoveZ = mode == Fly.Escape ? 1 : (Math.Abs(off) > 1.25 ? .35 : .95) * c.Move; if (turnT > 0 && mode == Fly.None) o.MoveX = turnDir * .55;
    }
}
