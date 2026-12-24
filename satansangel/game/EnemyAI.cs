using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>How enemies sense, move, take turns attacking, and give up. Same rules and numbers as the browser game.</summary>
public sealed partial class EnemyAI
{
    const int MeleeSlots = 2;
    const double MeleeGap = .4, RangedGap = .8, TurnMax = 7;
    readonly World w;
    readonly List<Enemy> holders = new();
    double frame = -1, lastMelee = -9, lastShot = -9;
    public EnemyAI(World world) { w = world; }
    Player P => w.Prey; Level L => w.Level; Physics Ph => w.Physics; Rng R => w.Rng;

    // ---------- senses and movement ----------
    static void TurnToward(Enemy e, double yaw, double rate, double dt)
    {
        double diff = M.AngleDiff(e.Yaw, yaw), step = rate * dt;
        e.Yaw += Math.Abs(diff) <= step ? diff : Math.Sign(diff) * step;
    }
    double YawToPlayer(Enemy e) => M.YawToward(P.X - e.X, P.Z - e.Z);
    static double Facing(Enemy e, double dx, double dz, double dist) => (dx * -Math.Sin(e.Yaw) + dz * -Math.Cos(e.Yaw)) / (dist == 0 ? 1 : dist);
    static bool HeightClose(Enemy e, Player p, double tol = 2.1) => Math.Abs(p.Y - (e.Y + e.LeapY)) < tol;
    bool OutsideTerritory(Enemy e) => !e.Perch && e.ProvokedT <= 0 && M.Hypot(P.X - e.PostX, P.Z - e.PostZ) > e.Def.Leash + 3;

    void UpdateSenses(Enemy e, double dt)
    {
        double dx = P.X - e.X, dz = P.Z - e.Z, dist = M.Hypot(dx, dz);
        e.DistP = dist;
        e.PainCool = Math.Max(0, e.PainCool - dt);
        if (e.ParriedT > 0) e.ParriedT = Math.Max(0, e.ParriedT - dt);
        if (e.BuffT > 0) e.BuffT = Math.Max(0, e.BuffT - dt);
        if (e[Part.Head].Severed) { e.SeesPlayer = false; return; }
        // ghouls are dim: they only notice you very close, until something hurts them
        double range = e.Alert ? 54 : e.Def.Notice;
        bool sees = P.Alive && dist < range && Math.Abs(P.Y - e.Y) < e.Def.SeeUp
            && (e.Def.SeesAround && !e.Alert || Facing(e, dx, dz, dist) > (e.Alert ? -.35 : .15) || dist < 5.5)
            && Ph.HasLOS(e.X, e.Y + 1.45, e.Z, P.X, P.EyeY, P.Z);
        if (sees && !e.Alert && OutsideTerritory(e) && dist > 7) sees = false;
        e.SeesPlayer = sees;
        if (sees)
        {
            if (!e.Alert) { e.Alert = true; w.Bus.Emit("enemy:alert", e); }
            e.LastKnown = (P.X, P.Z);
            e.LostT = 0;
        }
        else if (e.Alert) e.LostT += dt;
    }

    public void StepBody(Enemy e, double dt, bool air = false)
    {
        double sx = 0, sz = 0;
        foreach (var o in w.Enemies)
        {
            if (o == e || !o.Alive || Math.Abs(o.Y - e.Y) > 2.2) continue;
            Push(e.X - o.X, e.Z - o.Z, e.Radius + o.Radius + .15, 4, ref sx, ref sz);
        }
        if (e.Alive && P.Alive && Math.Abs(P.Y - e.Y) < 1.8 && e.LeapY < 1.2) Push(e.X - P.X, e.Z - P.Z, e.Radius + P.Radius + .1, 6, ref sx, ref sz);
        if (e.Fly != null && e.LeapY > .25) { StepFlying(e, (e.Vx + sx) * dt, (e.Vz + sz) * dt, dt); return; }
        double step = air ? 2.5 : 1.15; // flyers cross pits and tall steps
        var n = Ph.MoveCircle(e.X, e.Z, (e.Vx + sx) * dt, (e.Vz + sz) * dt, e.Radius, e.Y, step, !air);
        double moved = M.Hypot(n.X - e.X, n.Z - e.Z);
        e.X = n.X; e.Z = n.Z;
        ResolveOverlap(e);
        e.Y += (L.FloorAtForY(e.X, e.Z, e.Y, step) - e.Y) * Math.Min(1, 14 * dt);
        e.SpeedNow = moved / Math.Max(dt, 1e-4);
        if (e.Alive) e.WalkPhase += moved * (e.Legs == 0 ? 4.5 : 2.6);
    }
    static void Push(double dx, double dz, double min, double force, ref double sx, ref double sz)
    {
        double d = M.Hypot(dx, dz);
        if (d >= min || d <= 1e-4) return;
        double f = (min - d) / min;
        sx += dx / d * f * force; sz += dz / d * f * force;
    }
    void ResolveOverlap(Enemy e)
    {
        for (int pass = 0; pass < 2; pass++)
        {
            Enemy? o = null;
            foreach (var c in w.Enemies)
            {
                if (c == e || !c.Alive || Math.Abs(c.Y - e.Y) > 2.2) continue;
                double min = (e.Radius + c.Radius) * .96, ax = e.X - c.X, az = e.Z - c.Z;
                if (ax * ax + az * az < min * min) { o = c; break; }
            }
            if (o == null) return;
            double dx = e.X - o.X, dz = e.Z - o.Z, d = M.Hypot(dx, dz);
            if (d < 1e-4) { double a = e.Id * 2.399; dx = Math.Cos(a); dz = Math.Sin(a); d = 1; }
            double need = (e.Radius + o.Radius) * .98 - d + .01;
            (e.X, e.Z) = Ph.MoveCircle(e.X, e.Z, dx / d * need, dz / d * need, e.Radius, e.Y, 1.15, false);
        }
    }
    public static void Damp(Enemy e, double dt) { double k = Math.Max(0, 1 - 10 * dt); e.Vx *= k; e.Vz *= k; }
    void Halt(Enemy e, double dt, double brake = 1, bool air = false) { Damp(e, dt * brake); StepBody(e, dt, air); }
    void MoveInDir(Enemy e, double dx, double dz, double speed, double dt, double turn = 7, bool face = true, bool air = false)
    {
        double k = Math.Min(1, 8 * dt);
        e.Vx += (dx * speed - e.Vx) * k; e.Vz += (dz * speed - e.Vz) * k;
        if (face && dx * dx + dz * dz > 1e-4) TurnToward(e, M.YawToward(dx, dz), turn, dt);
        StepBody(e, dt, air);
    }
    /// <summary>True once it has arrived.</summary>
    bool MoveToward(Enemy e, double tx, double tz, double speed, double dt, double stop = 1, double turn = 7, bool face = true)
    {
        if (M.Hypot(tx - e.X, tz - e.Z) <= stop) return true;
        if (w.Nav.Steer(e.X, e.Z, tx, tz, e.Radius, e.Y, out double dx, out double dz)) MoveInDir(e, dx, dz, speed, dt, turn, face);
        else Halt(e, dt);
        return false;
    }
    (double, double) PickPatrol(Enemy e)
    {
        double hx = e.HomeX, hz = e.HomeZ, floor = L.FloorAt(hx, hz);
        for (int i = 0; i < 12; i++)
        {
            double a = R.Range(0, Math.PI * 2), r = R.Range(3, 8), x = hx + Math.Cos(a) * r, z = hz + Math.Sin(a) * r, fy = L.FloorAt(x, z);
            if (w.Nav.IsWalkableAt(x, z) && Math.Abs(fy - floor) <= 1.2 && Ph.HasLOS(e.X, e.Y + 1, e.Z, x, fy + 1, z)) return (x, z);
        }
        return (hx, hz);
    }
    /// <summary>In a deathmatch: walks from place to place through the whole level.</summary>
    void RoamOn(Enemy e, double dt)
    {
        if (e.RoamPause > 0) { e.RoamPause -= dt; Halt(e, dt); return; }
        e.RoamStuck += dt; bool stuck = false; if (double.IsNaN(e.RoamX)) { e.RoamX = e.X; e.RoamZ = e.Z; }
        if (e.RoamStuck >= 1.6) { stuck = M.Hypot(e.X - e.RoamX, e.Z - e.RoamZ) < .35; e.RoamX = e.X; e.RoamZ = e.Z; e.RoamStuck = 0; }
        if (e.Patrol == null || stuck || e.StateT > 11) { e.HomeX = e.X; e.HomeZ = e.Z; e.Patrol = PickRoam(e); e.StateT = e.RoamStuck = 0; e.RoamX = e.X; e.RoamZ = e.Z; }
        if (MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, e.Speed * .54, dt, 1.1, 2.6)) { e.Patrol = null; e.RoamPause = R.Range(.35, 1.35); e.StateT = 0; Halt(e, dt); }
    }
    (double, double) PickRoam(Enemy e)
    {
        var pool = e.Roam!; Spot? spare = null; double floor = L.FloorAt(e.X, e.Z);
        for (int i = 0; i < 16; i++)
        {
            var s = pool[M.Fl(R.Next() * pool.Count)]; double d = M.Hypot(s.X - e.X, s.Z - e.Z); if (d < 5 || d > 44 || Math.Abs(s.Y - e.Y) > 4.5) continue;
            if (d >= 9 && d <= 34) return (s.X, s.Z);
            spare ??= s;
        }
        if (spare != null) return (spare.X, spare.Z);
        for (int i = 0; i < 16; i++)
        {
            double a = R.Range(0, Math.PI * 2), r = R.Range(5, 14), x = e.X + Math.Cos(a) * r, z = e.Z + Math.Sin(a) * r;
            if (L.InBounds(M.Fl(x / Level.Cell), M.Fl(z / Level.Cell)) && !L.IsSolid(M.Fl(x / Level.Cell), M.Fl(z / Level.Cell)) && !L.IsPitAt(x, z) && w.Nav.IsWalkableAt(x, z) && Math.Abs(L.FloorAt(x, z) - floor) <= 1.8) return (x, z);
        }
        return PickPatrol(e);
    }
    static void ScanLook(Enemy e, double dt) => e.Yaw += Math.Sin(e.StateT * 2.1) * dt * 1.4;
    static void CrawlPitch(Enemy e, double dt) => e.Pitch += ((e.Legs == 0 ? -1.42 : 0) - e.Pitch) * Math.Min(1, 8 * dt);
    bool Staggered(Enemy e, double dt)
    {
        if (e.Stagger <= 0) return false;
        e.Stagger = Math.Max(0, e.Stagger - dt);
        Halt(e, dt);
        return true;
    }

    // ---------- turns: only two enemies may attack at once ----------
    void Release(Enemy e, double rest) { holders.Remove(e); e.HasTurn = false; e.TurnT = 0; e.TurnRest = rest; }
    void RefreshTurns()
    {
        if (frame == w.Time) return;
        frame = w.Time;
        foreach (var e in holders.ToArray())
            if (!w.Enemies.Contains(e) || !e.Alive || e.Removed || e.Flung || e.Harpooned || e.Slumped || !e.Alert || e.Returning || e.TurnT > TurnMax && e.AttackKind == null) Release(e, R.Range(1, 2.2));
        if (holders.Count >= MeleeSlots || !(w.Match != null ? w.AnyAlive : P.Alive)) return;
        var cands = new List<(Enemy E, double Score)>();
        foreach (var e in w.Enemies)
        {
            if (!e.Alive || e.Def.Boss || e.Actor || e.HasTurn || !e.Alert || e.Returning || e.Flung || e.Harpooned || e.Slumped || e.TurnRest > 0) continue;
            var near = w.Match != null ? w.Nearest(e.X, e.Z).P : P; double dist = M.Hypot(e.X - near.X, e.Z - near.Z);
            if (dist > 32 || Math.Abs(e.Y - near.Y) > 8) continue;
            cands.Add((e, dist - (e.SeesPlayer ? 3 : 0) - Math.Min(6, e.WaitT * 1.2) + (e.Def.Ranged ? 6 : 0)));
        }
        foreach (var (e, _) in cands.OrderBy(c => c.Score))
        {
            if (holders.Count >= MeleeSlots) break;
            holders.Add(e); e.HasTurn = true; e.TurnT = 0; e.WaitT = 0;
        }
    }
    bool ShouldWait(Enemy e)
    {
        if (e.HasTurn || e.Def.HoldRing == 0 || !e.Alert || !e.SeesPlayer || !P.Alive || e.State != e.Def.Base || e.AttackKind != null || e.Tac != null || e.Stunned || e.Stagger > 0 || e.LeapY > .2) return false;
        if (e.Legs == 0 || !HeightClose(e, P, 2.5) || e.DistP < 2.1) return false;
        return e.DistP < e.Def.HoldRing + 1.5;
    }
    /// <summary>No turn yet: circle at a distance, facing the player.</summary>
    void WaitTurn(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt;
        if (Staggered(e, dt)) return;
        double dist = e.DistP, dd = dist == 0 ? 1 : dist;
        TurnToward(e, YawToPlayer(e), 6, dt);
        e.WaitStrafeT -= dt;
        if (e.WaitStrafeT <= 0) { e.WaitStrafe = R.Next() < .25 ? 0 : R.Sign(); e.WaitStrafeT = R.Range(1.1, 2.6); }
        double ax = (e.X - P.X) / dd, az = (e.Z - P.Z) / dd; int s = e.WaitStrafe;
        double radial = M.Clamp((dist - e.Def.HoldRing) / 2.5, -1, 1), mx = -az * s * .6 - ax * radial, mz = ax * s * .6 - az * radial, ml = M.Hypot(mx, mz);
        if (ml < .08) { Halt(e, dt); return; }
        mx /= ml; mz /= ml;
        if (Ph.SweepClear(e.X, e.Z, mx, mz, 1.6, e.Radius, e.Y)) MoveInDir(e, mx, mz, e.Speed * .45, dt, 6, false);
        else { e.WaitStrafe = -s; Halt(e, dt); }
    }

    // ---------- tactics: flank, lurk, take cover ----------
    void EndTactic(Enemy e, double cool = double.NaN) { e.Tac = null; e.TacCool = double.IsNaN(cool) ? R.Range(3.5, 7.5) : cool; }
    (double X, double Z)? FindCover(Enemy e)
    {
        (double, double)? best = null; double bd = 1e9;
        for (int i = 0; i < 14; i++)
        {
            double a = R.Range(0, Math.PI * 2), r = R.Range(4, 9), x = e.X + Math.Cos(a) * r, z = e.Z + Math.Sin(a) * r;
            if (!w.Nav.IsWalkableAt(x, z)) continue;
            double fy = L.FloorAt(x, z);
            if (Math.Abs(fy - e.Y) > 1.2 || Ph.HasLOS(x, fy + 1.45, z, P.X, P.EyeY, P.Z)) continue;
            double d = M.Hypot(x - e.X, z - e.Z);
            if (d < bd) { bd = d; best = (x, z); }
        }
        return best;
    }
    bool RunTactics(Enemy e, double dt)
    {
        if (e.Def.Tactics.Length == 0) return false;
        if (double.IsNaN(e.TacCool)) e.TacCool = R.Range(1, 4);
        if (e.Tac == null)
        {
            e.TacCool -= dt;
            if (e.TacCool > 0 || !e.Alert || !e.SeesPlayer || !P.Alive || e.State != e.Def.Base || e.AttackKind != null || e.Stunned || e.Stagger > 0 || e.LeapY > .2 || e.DistP < 6 || e.DistP > 28) return false;
            double total = 0; foreach (var (_, wt) in e.Def.Tactics) total += wt;
            double r = R.Next() * total; string kind = "flank";
            foreach (var (k, wt) in e.Def.Tactics) { r -= wt; if (r <= 0) { kind = k; break; } }
            var nt = new Tactic { Kind = kind, Dur = R.Range(2.2, 4.2), Dir = R.Sign() };
            if (kind == "cover")
            {
                if (FindCover(e) is not { } pt) { e.TacCool = R.Range(1, 2); return false; }
                nt.X = pt.X; nt.Z = pt.Z; nt.Dur = 6;
            }
            e.Tac = nt;
        }
        var tac = e.Tac;
        UpdateSenses(e, dt);
        tac.T += dt;
        bool tooClose = e.DistP < e.Def.TacticMinDist, hurt = e.HurtFlash > .1;
        if (!P.Alive || hurt || e.Stunned || e.Stagger > 0 || e.AttackKind != null || e.State != e.Def.Base || tac.T > tac.Dur + (tac.Kind == "cover" ? 2 : 0) || !tac.Waiting && tooClose)
        {
            if (hurt || tooClose) e.Alert = true;
            EndTactic(e, hurt ? 1.5 : double.NaN);
            return false;
        }
        double toP = YawToPlayer(e);
        if (tac.Kind == "lurk") { Halt(e, dt); TurnToward(e, toP, 5, dt); return true; }
        if (tac.Kind == "flank")
        {
            double a0 = Math.Atan2(e.Z - P.Z, e.X - P.X), rad = Math.Max(6, Math.Min(e.DistP, 13));
            double px = 0, pz = 0;
            bool Try()
            {
                px = P.X + Math.Cos(a0 + tac.Dir * .7) * rad; pz = P.Z + Math.Sin(a0 + tac.Dir * .7) * rad;
                return w.Nav.IsWalkableAt(px, pz) && Math.Abs(L.FloorAt(px, pz) - e.Y) <= 1.2;
            }
            if (!Try()) { tac.Dir = -tac.Dir; if (!Try()) { EndTactic(e, R.Range(1.5, 3)); return false; } }
            MoveToward(e, px, pz, e.Speed * .9, dt, .8, 7, false);
            TurnToward(e, toP, 6, dt);
            return true;
        }
        if (tac.Kind == "fallback")
        {
            // back off, still facing you
            double dx = e.X - P.X, dz = e.Z - P.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
            if (d > 15 || !Ph.SweepClear(e.X, e.Z, dx / d, dz / d, 2.2, e.Radius, e.Y)) { EndTactic(e, R.Range(1.5, 3)); return false; }
            MoveInDir(e, dx / d, dz / d, e.Speed * .85, dt, 7, false);
            TurnToward(e, toP, 6, dt);
            return true;
        }
        // cover: slip behind something, wait out of sight, then resume the hunt
        if (!tac.Waiting)
        {
            if (MoveToward(e, tac.X, tac.Z, e.Speed, dt)) { tac.Waiting = true; tac.Wait = R.Range(1, 2.2); }
            return true;
        }
        Halt(e, dt); ScanLook(e, dt);
        tac.Wait -= dt;
        if (tac.Wait <= 0) { e.Alert = true; e.LastKnown = (P.X, P.Z); EndTactic(e); }
        return true;
    }

    // ---------- one frame of one enemy ----------
    public void Init(Enemy e) { e.HomeX = e.PostX = e.X; e.HomeZ = e.PostZ = e.Z; if (e.Def.Type == "knight") InitKnight(e); else if (e.Def.Type == "fiend") InitFiend(e); else if (e.Def.Type == "gargoyle") InitGargoyle(e); else if (e.Def.Type == "stalker") InitStalker(e); else if (e.Def.Type == "warlock") InitWarlock(e); else if (e.Def.Type == "archer") InitArcher(e); else if (e.Def.Type == "wolf") InitWolf(e); else if (e.Def.Type == "owl") InitOwl(e); else if (e.Def.Type == "angel") InitAngel(e); else if (e.Def.Type == "cherub") InitCherub(e); else if (e.Def.Type == "sasquatch") InitSasquatch(e); else if (e.Def.Type == "husk") InitHusk(e); else if (e.Def.Type == "brute") InitBrute(e); else if (e.Def.Type == "crawler") InitCrawler(e); else if (e.Def.Boss) InitSatan(e); else if (e.Def.Type == "juggernaut") { e.Cool = R.Range(.8, 1.8); e.Reload = double.NaN; } else e.Cool = R.Range(0, .5); }
    public void Run(Enemy e, double dt)
    {
        RefreshTurns();
        if (e.Def.Wanderer && !e.Alert) { e.PostX = e.X; e.PostZ = e.Z; } // a wanderer's spot follows it
        if (e.TurnRest > 0) e.TurnRest -= dt;
        if (e.HasTurn) e.TurnT += dt;
        e.ProvokedT = e.HurtFlash > .1 || e.Harpooned ? 7 : Math.Max(0, e.ProvokedT - dt);
        string? was = e.AttackKind; double px = e.X, py = e.Y, pz = e.Z;
        if (e.ProvokedT == 7 && e.Returning) { e.Returning = false; e.Alert = true; e.LastKnown = (P.X, P.Z); }
        if (e.Slumped) { Slumped(e, dt); return; }
        if (L.EnemyForbiddenAt(e.X, e.Z))
        {
            // knocked into the throne room: put back out in front of the gate
            var g = L.Stages[4].Gate; e.X = g.X + (World.Loose() - .5) * 3; e.Z = g.Z + 4; e.Vx = e.Vz = 0; return;
        }
        bool guard = e.Fly == null && e.Def.Type != "archer" && L.InTowerArea(e.X, e.Z);
        if (e.Returning) { if (!ReturnHome(e, dt)) Fight(e, dt); }
        else { CheckGiveUp(e); if (e.Returning) ReturnHome(e, dt); else Fight(e, dt); }
        if (guard) LedgeGuard(e, px, pz, py);
        if (e.Perch) PerchGuard(e, px, pz, py);
        if (L.EnemyForbiddenAt(e.X, e.Z)) { e.X = px; e.Z = pz; e.Vx = e.Vz = 0; e.Strafe = -e.Strafe; if (e.Fly != null) e.Fly.Strafe = -e.Fly.Strafe; }
        if (e.AttackKind != null && e.AttackKind != was) { if (e.AttackKind is "shoot" or "spit" or "throw" or "cast" or "wavecast" or "screech") lastShot = w.Time; else if (e.AttackKind is not ("roar" or "stun" or "howl" or "pound")) lastMelee = w.Time; }
        if (was is not (null or "shoot" or "spit" or "throw" or "cast" or "wavecast" or "screech" or "roar" or "howl" or "pound") && e.AttackKind == null && e.HasTurn) Release(e, R.Range(1.2, 2.6));
    }
    void Fight(Enemy e, double dt)
    {
        if (e.Def.Boss) { Satan(e, dt); return; }
        if (e.Alert && !e.HasTurn) e.WaitT += dt;
        // hold back attacks that would pile on
        bool pointBlank = e.DistP < 2.1 && w.Time - lastMelee > 1.1;
        if (!e.HasTurn && !pointBlank || w.Time - lastMelee < MeleeGap) e.Cool = Math.Max(e.Cool, .2);
        if (e.Def.Type is not ("ghoul" or "gargoyle" or "stalker" or "wolf" or "sasquatch" or "angel" or "husk" or "brute" or "crawler") && w.Time - lastShot < RangedGap && !(e.Reload >= .15)) e.Reload = R.Range(.2, .7);
        if (e.Def.Type == "warlock" && w.Time - lastShot < RangedGap && e.Cool < .15) e.Cool = R.Range(.2, .7);
        if (e.Def.Type == "juggernaut" && RunThrow(e, dt)) return;
        if (ShouldWait(e)) WaitTurn(e, dt);
        else if (!RunTactics(e, dt)) { if (e.Def.Type == "knight") Knight(e, dt); else if (e.Def.Type == "fiend") Fiend(e, dt); else if (e.Def.Type == "juggernaut") Juggernaut(e, dt); else if (e.Def.Type == "gargoyle") Gargoyle(e, dt); else if (e.Def.Type == "stalker") Stalker(e, dt); else if (e.Def.Type == "warlock") Warlock(e, dt); else if (e.Def.Type == "archer") Archer(e, dt); else if (e.Def.Type == "wolf") Wolf(e, dt); else if (e.Def.Type == "owl") Owl(e, dt); else if (e.Def.Type == "angel") Angel(e, dt); else if (e.Def.Type == "cherub") Cherub(e, dt); else if (e.Def.Type == "sasquatch") Sasquatch(e, dt); else if (e.Def.Type == "husk") Husk(e, dt); else if (e.Def.Type == "brute") Brute(e, dt); else if (e.Def.Type == "crawler") Crawler(e, dt); else Ghoul(e, dt); }
    }
    /// <summary>Walks back to its post. True while still on the way.</summary>
    bool ReturnHome(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.ReturnT += dt;
        if (e.Alert) { e.Returning = false; return false; } // saw you near its post again
        if (Staggered(e, dt)) return true;
        double d = M.Hypot(e.PostX - e.X, e.PostZ - e.Z);
        if (d > 1.2) MoveToward(e, e.PostX, e.PostZ, e.Speed * .55, dt, 1.2, 3);
        if (d > 1.5 && e.ReturnT <= 25) return true;
        e.Returning = false; e.HomeX = e.PostX; e.HomeZ = e.PostZ; e.Patrol = null;
        e.Set("idle");
        return false;
    }
    void CheckGiveUp(Enemy e)
    {
        if (double.IsInfinity(e.Def.Leash) || e.Perch || !e.Alert || e.AttackKind != null || e.State != e.Def.Base || e.Flung || e.Harpooned) return;
        double leash = e.Def.Leash;
        bool far = e.ProvokedT <= 0 && M.Hypot(e.X - e.PostX, e.Z - e.PostZ) > leash && M.Hypot(P.X - e.PostX, P.Z - e.PostZ) > leash + 4 && e.DistP > 6;
        if (P.Alive && e.LostT <= e.Def.GiveUp && !far) return;
        e.Alert = false; e.LastKnown = null; e.LostT = 0; e.AttackKind = null;
        if (e.Tac != null) EndTactic(e);
        if (e.Throw != null) EndThrow(e, R.Range(4, 8));
        if (e.HasTurn) Release(e, 1);
        e.Patrol = null; e.ReturnT = 0;
        if (e.Def.Wanderer) { e.PostX = e.X; e.PostZ = e.Z; } else e.Returning = true;
        e.Set("idle");
    }

    void StartAttack(Enemy e, string kind)
    {
        e.AttackKind = kind; e.AttackT = 0; e.Hit = false;
        e.Set(kind == "lunge" ? "lunge" : "attack");
        w.Bus.Emit("enemy:attack", e);
    }
    /// <summary>Crypt ghoul: wanders aimlessly, then runs at you and claws, bites or leaps.</summary>
    void Ghoul(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt;
        if (Staggered(e, dt)) return;
        bool legless = e.Legs == 0, hasArms = e.Arms > 0;
        double reach = legless ? 1.55 : hasArms ? 1.95 : 1.45;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("chase"); return; }
                if (e.Roam != null) { RoamOn(e, dt); return; }
                if (e.Patrol == null || e.StateT > 6) { e.HomeX = e.X; e.HomeZ = e.Z; e.Patrol = PickPatrol(e); e.StateT = 0; }
                if (MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, e.Speed * .3, dt, .8, 1.6)) { Halt(e, dt); if (e.StateT > 2) e.StateT = 6; }
                return;
            case "chase":
                {
                    e.AttackKind = null;
                    if (e.Roam != null && (!P.Alive || !e.SeesPlayer && (e.LostT > 4.5 || e.DistP > 20 || e.LastKnown is { } at && e.LostT > 1.8 && M.Hypot(at.X - e.X, at.Z - e.Z) <= 1.4))) { e.Alert = false; e.LastKnown = e.Patrol = null; e.Set("idle"); return; }
                    if (!P.Alive) { Halt(e, dt); return; }
                    double tx = P.X, tz = P.Z;
                    if (!e.SeesPlayer)
                    {
                        if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); return; }
                        if (M.Hypot(lk.X - e.X, lk.Z - e.Z) <= 1.4) { Halt(e, dt); ScanLook(e, dt); return; }
                        (tx, tz) = lk;
                    }
                    if (e.SeesPlayer && HeightClose(e, P) && e.DistP < reach + .35 && e.Cool <= 0) { StartAttack(e, hasArms ? "claw" : "bite"); return; }
                    if (e.SeesPlayer && HeightClose(e, P, 1.5) && e.Legs == 2 && e.DistP > 3.5 && e.DistP < 8.5 && e.Cool <= 0 && R.Next() < dt * .9
                        && Ph.SweepClear(e.X, e.Z, P.X - e.X, P.Z - e.Z, e.DistP, e.Radius, e.Y)) { StartAttack(e, "lunge"); return; }
                    if (MoveToward(e, tx, tz, e.Speed, dt, reach * .7) && !e.SeesPlayer) e.Set("chase");
                    return;
                }
            case "attack":
                {
                    Halt(e, dt);
                    e.AttackT = Math.Min(1, e.StateT / (e.AttackKind == "bite" ? 1 : .82));
                    TurnToward(e, YawToPlayer(e), 5, dt);
                    if (!e.Hit && e.AttackT >= .5)
                    {
                        e.Hit = true;
                        double dx = P.X - e.X, dz = P.Z - e.Z, dist = M.Hypot(dx, dz);
                        if (P.Alive && HeightClose(e, P) && dist < reach + .5 && Facing(e, dx, dz, dist) > .4) w.HurtPlayer(e.AttackKind == "bite" ? 5 : 9, e.X, e.Z, 2);
                        else w.Bus.Emit("enemy:whiff", e);
                    }
                    if (e.AttackT >= 1) { e.Cool = R.Range(.25, .7); e.AttackKind = null; e.Set("chase"); }
                    return;
                }
            case "lunge":
                {
                    double t = e.StateT;
                    if (t < .35)
                    {
                        e.AttackT = t / .35 * .4;
                        Halt(e, dt);
                        TurnToward(e, YawToPlayer(e), 9, dt);
                        if (t + dt >= .35) { e.Vx = -Math.Sin(e.Yaw) * 12.5; e.Vz = -Math.Cos(e.Yaw) * 12.5; w.Bus.Emit("enemy:lunge", e); }
                    }
                    else if (t < .77)
                    {
                        e.AttackT = .4 + (t - .35) / .42 * .4;
                        StepBody(e, dt);
                        if (!e.Hit && P.Alive && HeightClose(e, P) && M.Hypot(P.X - e.X, P.Z - e.Z) < e.Radius + .75) { e.Hit = true; w.HurtPlayer(11, e.X, e.Z, 2); }
                    }
                    else
                    {
                        e.AttackT = .8 + Math.Min(.2, (t - .77) / .5 * .2);
                        Damp(e, dt * 2);
                        StepBody(e, dt);
                        if (t > 1.27) { e.Cool = R.Range(1.2, 2.2); e.AttackKind = null; e.Set("chase"); }
                    }
                    return;
                }
        }
    }
}
