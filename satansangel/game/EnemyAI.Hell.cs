using System;
namespace Bloodkeep;

/// <summary>What a creature of hell keeps in mind between frames.</summary>
public sealed class HellMind
{
    // husk: bursts of lurching, time until it shuffles somewhere else, and its one shriek
    public double Lurch, Mourn; public bool Shrieked;
    // brute: next rush, how long you have kept away, its pause at the end of its beat
    public double Rush, Kite, Pause; public int BeatDir = 1; public (double X, double Z)? BeatA, BeatB;
    // crawler: dashes and freezes, zig-zag side, where it hides and how long
    public double Dart, Freeze, HideWait; public int Zig = 1; public (double X, double Z)? Hide;
}

/// <summary>Hell: flesh husk (mourns, shrieks, lurches), three-armed brute (guards its beat, chops, rushes) and crawler (darts, pounces, hides).</summary>
public sealed partial class EnemyAI
{
    bool OpenSpot(Enemy e, double x, double z) => w.Nav.IsWalkableAt(x, z) && Math.Abs(L.FloorAt(x, z) - e.Y) <= 1.2;
    void Begin(Enemy e, string kind, string state) { e.AttackKind = kind; e.AttackT = 0; e.Hit = e.Fired = false; w.Bus.Emit("enemy:attack", e); e.Set(state); }

    // ---------- husk ----------
    void InitHusk(Enemy e) { e.Cool = R.Range(.4, 1); e.Hell = new HellMind { Lurch = R.Range(0, .6), Mourn = R.Range(3, 9) }; }
    void Husk(Enemy e, double dt)
    {
        var m = e.Hell!; UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt;
        if (Staggered(e, dt)) return;
        double speed = e.Speed; bool legless = e.Legs == 0;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert)
                {
                    if (m.Shrieked || e[Part.Head].Severed || !P.Alive) { e.Set("lurch"); return; }
                    m.Shrieked = true; e.Fired = false; e.Set("shriek"); return;
                }
                // stands mourning and sways; now and then it shuffles a few steps and stares somewhere else
                if (e.Patrol is { } to) { if (MoveToward(e, to.X, to.Z, speed * .16, dt, .6, 1.2) || e.StateT > 6) e.Patrol = null; return; }
                Halt(e, dt);
                e.Yaw += Math.Sin(e.StateT * .9 + e.Id) * dt * .35;
                m.Mourn -= dt;
                if (m.Mourn > 0) return;
                m.Mourn = R.Range(6, 13); e.StateT = 0;
                double a = R.Range(0, Math.PI * 2), r = R.Range(1.5, 3.5), px = e.HomeX + Math.Cos(a) * r, pz = e.HomeZ + Math.Sin(a) * r;
                if (OpenSpot(e, px, pz)) e.Patrol = (px, pz);
                return;
            case "shriek":
                Halt(e, dt);
                e.AttackKind = "roar"; e.AttackT = Math.Min(1, e.StateT / .95);
                TurnToward(e, YawToPlayer(e), 6, dt);
                if (!e.Fired && e.AttackT >= .3)
                {
                    e.Fired = true; w.Bus.Emit("enemy:roar", e);
                    foreach (var o in w.Enemies)
                    {
                        // the other husks close by hear it and come too
                        if (o == e || !o.Alive || o.Hell == null || o.Def.Type != "husk" || o.Alert || o.Returning || M.Hypot(o.X - e.X, o.Z - e.Z) > 18) continue;
                        o.Alert = o.Hell.Shrieked = true; o.LastKnown = (P.X, P.Z);
                    }
                }
                if (e.AttackT >= 1) { e.AttackKind = null; e.Set("lurch"); }
                return;
            case "lurch": Lurch(e, m, dt, speed, legless); return;
            case "rake":
                {
                    Halt(e, dt); bool bite = e.AttackKind == "bite";
                    e.AttackT = Math.Min(1, e.StateT / (bite ? .9 : 1));
                    TurnToward(e, YawToPlayer(e), 7, dt);
                    if (!e.Hit && e.AttackT >= (bite ? .45 : .32)) { e.Hit = true; Strike(e, bite ? 6 : 5, 2.3, .25, 1.8); }
                    if (!bite && !e.Fired && e.AttackT >= .68) { e.Fired = true; Strike(e, 7, 2.3, .25, 2.4); }
                    if (e.AttackT >= 1) { e.Cool = R.Range(.9, 1.5); e.AttackKind = null; e.Set(legless ? "lurch" : "recoil"); }
                    return;
                }
            case "spring":
                {
                    double t = e.StateT;
                    if (t < .4)
                    {
                        e.AttackT = t / .4 * .4; Halt(e, dt); TurnToward(e, YawToPlayer(e), 9, dt);
                        if (t + dt >= .4) { e.Vx = -Math.Sin(e.Yaw) * 11; e.Vz = -Math.Cos(e.Yaw) * 11; w.Bus.Emit("enemy:lunge", e); }
                    }
                    else if (t < .8)
                    {
                        e.AttackT = .4 + (t - .4) / .4 * .4; StepBody(e, dt);
                        if (!e.Hit && P.Alive && HeightClose(e, P) && M.Hypot(P.X - e.X, P.Z - e.Z) < e.Radius + .75) { e.Hit = true; w.HurtPlayer(9, e.X, e.Z, 2.5); }
                    }
                    else
                    {
                        e.AttackT = .8 + Math.Min(.2, (t - .8) / .4 * .2); Halt(e, dt, 2);
                        if (t > 1.2) { e.Cool = R.Range(1.4, 2.2); e.AttackKind = null; e.Set("recoil"); }
                    }
                    return;
                }
            case "recoil":
                {
                    // stumbles back, twitching, still facing you
                    double dx = e.X - P.X, dz = e.Z - P.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
                    TurnToward(e, YawToPlayer(e), 6, dt);
                    e.Yaw += Math.Sin(e.StateT * 19) * dt * .6;
                    if (Ph.SweepClear(e.X, e.Z, dx / d, dz / d, 1.6, e.Radius, e.Y)) MoveInDir(e, dx / d, dz / d, speed * .5, dt, 6, false); else Halt(e, dt);
                    if (e.StateT > .75) e.Set("lurch");
                    return;
                }
        }
    }
    void Lurch(Enemy e, HellMind m, double dt, double speed, bool legless)
    {
        e.AttackKind = null;
        if (!P.Alive) { Halt(e, dt); return; }
        double tx = P.X, tz = P.Z, reach = legless ? 1.5 : 1.9;
        if (!e.SeesPlayer)
        {
            if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); return; }
            if (M.Hypot(lk.X - e.X, lk.Z - e.Z) <= 1.4) { Halt(e, dt); ScanLook(e, dt); return; }
            (tx, tz) = lk;
        }
        else
        {
            if (HeightClose(e, P) && e.DistP < reach + .3 && e.Cool <= 0)
            {
                if (e.Arms > 0) { Begin(e, "combo", "rake"); return; }
                if (!e[Part.Head].Severed) { Begin(e, "bite", "rake"); return; }
            }
            if (e.Legs == 2 && HeightClose(e, P, 1.5) && e.DistP > 3 && e.DistP < 6.5 && e.Cool <= 0 && R.Next() < dt * 1.2 && Ph.SweepClear(e.X, e.Z, P.X - e.X, P.Z - e.Z, e.DistP, e.Radius, e.Y)) { Begin(e, "lunge", "spring"); return; }
        }
        // a burst forward, then a twitching pause
        m.Lurch -= dt;
        if (m.Lurch <= -.4 - e.Id % 3 * .08) m.Lurch = R.Range(.55, .85);
        if (m.Lurch > 0 || legless) { MoveToward(e, tx, tz, speed * (legless ? 1 : 1.2), dt, reach * .7, 9); return; }
        Halt(e, dt, 2);
        TurnToward(e, M.YawToward(tx - e.X, tz - e.Z), 3, dt);
        e.Yaw += Math.Sin(e.StateT * 23 + e.Id) * dt * .8;
    }

    // ---------- brute ----------
    void InitBrute(Enemy e) { e.Cool = R.Range(.8, 1.6); e.Hell = new HellMind { Rush = R.Range(3, 6) }; }
    void Brute(Enemy e, double dt)
    {
        var m = e.Hell!; UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; m.Rush -= dt;
        if (e.State is not ("chop" or "rush") && Staggered(e, dt)) return;
        double speed = e.Speed; int arms = e.Arms;
        switch (e.State)
        {
            case "idle":
                {
                    e.AttackKind = null;
                    if (e.Alert) { m.Kite = 0; e.Set("advance"); return; }
                    // paces to one end of its beat, looks around, and back
                    if (m.BeatA is not { } a || M.Hypot(a.X - e.HomeX, a.Z - e.HomeZ) > .5) { m.BeatA = a = (e.HomeX, e.HomeZ); m.BeatB = PickPatrol(e); }
                    var end = m.BeatDir > 0 ? m.BeatB!.Value : a;
                    if (m.Pause > 0) { m.Pause -= dt; Halt(e, dt); ScanLook(e, dt); if (m.Pause <= 0) m.BeatDir = -m.BeatDir; return; }
                    if (MoveToward(e, end.X, end.Z, speed * .32, dt, .9, 2)) m.Pause = R.Range(2, 3.5);
                    return;
                }
            case "advance":
                {
                    e.AttackKind = null;
                    if (!P.Alive) { Halt(e, dt); return; }
                    if (!e.SeesPlayer) { SearchLastSeen(e, dt, speed * .8); return; }
                    double dist = e.DistP;
                    if (HeightClose(e, P, 2.2) && e.Cool <= 0)
                    {
                        if (arms > 0 && dist < 2.7) { Begin(e, "slam", "chop"); return; }
                        if (dist < 3.3) { Begin(e, arms > 0 ? "haymaker" : "bodycheck", "sweep"); return; }
                    }
                    // you keep backing off out of reach: it lowers its shoulder and rushes you
                    m.Kite = dist > 4.5 && dist < 11 ? m.Kite + dt : Math.Max(0, m.Kite - dt * 2);
                    if (m.Kite > 2.5 && m.Rush <= 0 && e.Cool <= 0 && e.Legs == 2 && HeightClose(e, P, 1.5) && Ph.SweepClear(e.X, e.Z, P.X - e.X, P.Z - e.Z, dist, e.Radius, e.Y))
                    {
                        e.ChargeX = (P.X - e.X) / dist; e.ChargeZ = (P.Z - e.Z) / dist; e.Yaw = M.YawToward(e.ChargeX, e.ChargeZ); e.Charging = true;
                        w.Bus.Emit("enemy:charge", e); Begin(e, "charge", "rush");
                        return;
                    }
                    MoveToward(e, P.X, P.Z, speed * .8, dt, 2.2, 2.6);
                    return;
                }
            case "chop":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / 1.3);
                if (e.AttackT < .45) TurnToward(e, YawToPlayer(e), 2.6, dt);
                if (!e.Hit && e.AttackT >= .6) { e.Hit = true; Strike(e, 20, 2.9, .3, 6, 2.1, "heavy"); }
                if (e.AttackT >= 1) { e.Cool = R.Range(1.6, 2.4); e.AttackKind = null; e.Set("advance"); }
                return;
            case "sweep":
                {
                    Halt(e, dt); bool body = e.AttackKind == "bodycheck";
                    e.AttackT = Math.Min(1, e.StateT / (body ? .9 : 1.1));
                    if (e.AttackT < .45) TurnToward(e, YawToPlayer(e), 3, dt);
                    if (!e.Hit && e.AttackT >= .55) { e.Hit = true; Strike(e, body ? 11 : 15, body ? 2.8 : 3.4, body ? .2 : -.2, 9, 2.1, "heavy"); }
                    if (e.AttackT >= 1) { e.Cool = R.Range(1.4, 2); e.AttackKind = null; e.Set("advance"); }
                    return;
                }
            case "rush":
                {
                    e.AttackT = Math.Min(1, e.StateT / .9);
                    double k = Math.Min(1, 6 * dt), ox = e.X, oz = e.Z, cx = e.ChargeX, cz = e.ChargeZ;
                    e.Vx += (cx * 10.5 - e.Vx) * k; e.Vz += (cz * 10.5 - e.Vz) * k;
                    StepBody(e, dt);
                    if (!e.Hit && P.Alive && HeightClose(e, P) && M.Hypot(P.X - e.X, P.Z - e.Z) < e.Radius + .8) { e.Hit = true; w.HurtPlayer(16, e.X, e.Z, 10, "heavy"); }
                    if (e.StateT > .2 && (L.CastGrid(e.X, e.Z, cx, cz, e.Radius + .6, out _) || M.Hypot(e.X - ox, e.Z - oz) < 10.5 * dt * .25))
                    {
                        // rammed a wall: dazed
                        e.Charging = false; e.Stunned = true; e.AttackKind = "stun"; e.Vx = -cx * 2; e.Vz = -cz * 2;
                        w.Bus.Emit("enemy:crash", e); e.Set("dazed");
                    }
                    else if (e.StateT > .9) { e.Charging = false; e.AttackKind = null; e.Cool = 1.5; m.Rush = R.Range(7, 10); m.Kite = 0; e.Set("advance"); }
                    return;
                }
            case "dazed":
                e.AttackT = Math.Min(1, e.StateT / 1.3);
                Halt(e, dt);
                if (e.StateT > 1.3) { e.Stunned = false; e.AttackKind = null; e.Cool = R.Range(.8, 1.4); m.Rush = R.Range(7, 10); m.Kite = 0; e.Set("advance"); }
                return;
        }
    }

    // ---------- crawler ----------
    void InitCrawler(Enemy e) { InitWolf(e); e.Reload = 1e9; e.Hell = new HellMind { Freeze = R.Range(1.5, 3.5), Zig = R.Sign() }; }
    void Crawler(Enemy e, double dt)
    {
        // it attacks with the wolf's moves; after each one it runs off to hide
        if (e.State is "pounce" or "rake" or "retreat" or "recover") { Wolf(e, dt); if (e.State == "prowl") e.Set("hide"); return; }
        var m = e.Hell!; UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt;
        if (e.LeapY > 0) { e.LeapVy -= 24 * dt; e.LeapY = Math.Max(0, e.LeapY + e.LeapVy * dt); }
        if (Staggered(e, dt)) return;
        double speed = e.Speed; int legs = e.Legs;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("creep"); return; }
                // a short dart, then dead still for a few seconds
                m.Dart -= dt;
                if (m.Dart > 0 && e.Patrol is { } to) { if (MoveToward(e, to.X, to.Z, speed * .9, dt, .6, 12)) m.Dart = 0; return; }
                Halt(e, dt, 2);
                if (m.Dart <= -m.Freeze) { e.Patrol = PickPatrol(e); m.Dart = R.Range(.35, .7); m.Freeze = R.Range(1.5, 4); }
                return;
            case "creep":
                {
                    e.AttackKind = null;
                    if (!P.Alive) { Halt(e, dt); return; }
                    if (!e.SeesPlayer) { SearchLastSeen(e, dt, speed); return; }
                    double dist = e.DistP; bool level = HeightClose(e, P);
                    if (level && dist < 2.2 && e.Cool <= 0) { Begin(e, e.Arms > 0 ? "rake" : "snap", "rake"); return; }
                    if (legs == 2 && level && dist > 4 && dist < 9 && e.Cool <= 0 && Ph.SweepClear(e.X, e.Z, P.X - e.X, P.Z - e.Z, dist, e.Radius, e.Y)) { e.AttackKind = "pounce"; e.AttackT = 0; e.Hit = false; e.Set("pounce"); return; }
                    // zig-zag dashes with sudden freezes
                    m.Dart -= dt;
                    if (m.Dart <= -.3) { m.Dart = R.Range(.45, .75); m.Zig = -m.Zig; }
                    if (m.Dart > 0 || legs < 2)
                    {
                        double a = Math.Atan2(P.Z - e.Z, P.X - e.X) + (legs < 2 || dist < 3 ? 0 : m.Zig * .6), mx = Math.Cos(a), mz = Math.Sin(a);
                        if (Ph.SweepClear(e.X, e.Z, mx, mz, 1.8, e.Radius, e.Y)) MoveInDir(e, mx, mz, speed * 1.15, dt, 12); else MoveToward(e, P.X, P.Z, speed, dt, 1.4, 12);
                    }
                    else { Halt(e, dt, 2); TurnToward(e, YawToPlayer(e), 8, dt); }
                    return;
                }
            case "hide":
                {
                    e.AttackKind = null;
                    if (!P.Alive || e.DistP < 2.5 || e.StateT > 6 || legs < 2) { m.Hide = null; e.Set("creep"); return; }
                    if (m.Hide == null)
                    {
                        m.Hide = FindCover(e);
                        if (m.Hide == null)
                        {
                            double dx = e.X - P.X, dz = e.Z - P.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
                            double tx = e.X + dx / d * 6, tz = e.Z + dz / d * 6;
                            m.Hide = OpenSpot(e, tx, tz) ? (tx, tz) : (e.X, e.Z);
                        }
                        m.HideWait = R.Range(1.2, 2.6);
                    }
                    if (!MoveToward(e, m.Hide.Value.X, m.Hide.Value.Z, speed * 1.2, dt, 1, 12)) return;
                    Halt(e, dt); TurnToward(e, YawToPlayer(e), 5, dt);
                    m.HideWait -= dt;
                    if (m.HideWait > 0) return;
                    m.Hide = null; if (P.Alive) e.LastKnown = (P.X, P.Z);
                    e.Set("creep");
                    return;
                }
        }
    }
}
