using System;
namespace Bloodkeep;

/// <summary>The Demon Forest: wolf (circles, pounces, howls), owl (circles, swoops, screeches) and sasquatch (stomps up and swings).</summary>
public sealed partial class EnemyAI
{
    /// <summary>An enemy posted on a high walkway never steps or leaps off it. Pulled or thrown off by you, it is an ordinary enemy from then on.</summary>
    void PerchGuard(Enemy e, double px, double pz, double py)
    {
        if (e.Flung || e.Harpooned) { e.Perch = false; return; }
        if (!e.Alive) return;
        if (L.FloorAtForY(e.X, e.Z, py, .6) < py - .5)
        {
            e.X = px; e.Z = pz; e.Y = py; e.Vx = e.Vz = e.LeapY = e.LeapVy = 0;
            if (e.Fly != null) e.Fly.Strafe = -e.Fly.Strafe; else e.Strafe = -e.Strafe;
        }
        else if (e.Y < py - .5) e.Y = py;
    }

    // ---------- wolf ----------
    void InitWolf(Enemy e) { e.Cool = R.Range(.8, 2); e.Reload = R.Range(3, 8); e.Strafe = R.Sign(); e.Orbit = R.Range(5, 8); }
    void Wolf(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; e.Reload -= dt;
        double speed = e.Speed; int legs = e.Legs;
        if (e.State != "pounce" && e.LeapY > 0) { e.LeapVy -= 24 * dt; e.LeapY = Math.Max(0, e.LeapY + e.LeapVy * dt); }
        if (e.State != "pounce" && Staggered(e, dt)) return;
        switch (e.State)
        {
            case "idle": CalmPatrol(e, dt, speed * .3, 5, .8, 2, "prowl"); return;
            case "prowl": Prowl(e, dt, speed, legs); return;
            case "howl":
                // every enemy that hears it runs faster for a while, and comes for you
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / 1.2);
                TurnToward(e, YawToPlayer(e), 3, dt);
                if (!e.Fired && e.AttackT >= .35)
                {
                    e.Fired = true;
                    w.Bus.Emit("enemy:howl", e);
                    foreach (var o in w.Enemies)
                    {
                        if (!o.Alive || M.Hypot(o.X - e.X, o.Z - e.Z) > 26) continue;
                        o.BuffT = 7;
                        if (o != e && !o.Alert) { o.Alert = true; o.LastKnown = (P.X, P.Z); }
                    }
                }
                if (e.AttackT >= 1) { e.Reload = R.Range(16, 24); e.Cool = Math.Min(e.Cool, .3); e.AttackKind = null; e.Set("prowl"); }
                return;
            case "rake":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / .62);
                TurnToward(e, YawToPlayer(e), 7, dt);
                if (!e.Hit && e.AttackT >= .35) { e.Hit = true; Strike(e, e.AttackKind == "snap" ? 6 : 7, 2.35, .3, 2.2); }
                if (e.AttackT >= 1) { e.AttackKind = null; e.Cool = R.Range(1.2, 2); e.Set(legs == 2 ? "retreat" : "prowl"); }
                return;
            case "retreat":
                {
                    // hit and run: darts backwards, still facing you
                    double dx = e.X - P.X, dz = e.Z - P.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
                    TurnToward(e, YawToPlayer(e), 8, dt);
                    if (e.StateT < .85 && Ph.SweepClear(e.X, e.Z, dx / d, dz / d, 2, e.Radius, e.Y)) MoveInDir(e, dx / d, dz / d, speed * 1.5, dt, 8, false); else Halt(e, dt);
                    if (e.StateT >= .85) { e.Strafe = R.Sign(); e.Set("prowl"); }
                    return;
                }
            case "pounce": Pounce(e, dt); return;
            case "recover": Halt(e, dt, 1.5); if (e.StateT > .7) e.Set("prowl"); return;
        }
    }
    void Prowl(Enemy e, double dt, double speed, int legs)
    {
        e.AttackKind = null;
        if (!P.Alive) { Halt(e, dt); return; }
        if (!e.SeesPlayer) { SearchLastSeen(e, dt, speed); return; }
        double dist = e.DistP; bool level = HeightClose(e, P);
        void Begin(string kind, string state) { e.AttackKind = kind; e.AttackT = 0; e.Hit = e.Fired = false; if (state == "rake") w.Bus.Emit("enemy:attack", e); e.Set(state); }
        if (e.Reload <= 0 && dist > 6 && !e[Part.Head].Severed && legs == 2) { Begin("howl", "howl"); return; }
        if (level && dist < 2.3 && e.Cool <= 0) { Begin(e.Arms > 0 ? "rake" : "snap", "rake"); return; }
        if (legs == 2 && level && dist > 4 && dist < 10.5 && e.Cool <= 0 && Ph.SweepClear(e.X, e.Z, P.X - e.X, P.Z - e.Z, dist, e.Radius, e.Y)) { Begin("pounce", "pounce"); return; }
        // circle at pouncing range
        TurnToward(e, YawToPlayer(e), 7, dt);
        if (legs < 2 || e.Arms == 0 && e.Cool <= 0) { MoveToward(e, P.X, P.Z, speed, dt, 1.2); return; }
        double dd = dist == 0 ? 1 : dist, ax = (e.X - P.X) / dd, az = (e.Z - P.Z) / dd, radial = M.Clamp((dist - e.Orbit) / 3, -1, 1);
        double mx = -az * e.Strafe * .8 - ax * radial, mz = ax * e.Strafe * .8 - az * radial, ml = M.Hypot(mx, mz); if (ml == 0) ml = 1;
        if (Ph.SweepClear(e.X, e.Z, mx / ml, mz / ml, 1.6, e.Radius, e.Y)) MoveInDir(e, mx / ml, mz / ml, speed, dt, 7, false);
        else { e.Strafe = -e.Strafe; MoveToward(e, P.X, P.Z, speed, dt, 1.5); }
        if (R.Next() < dt * .25) e.Strafe = -e.Strafe;
    }
    /// <summary>Crouches, then leaps at where you are heading.</summary>
    void Pounce(Enemy e, double dt)
    {
        double t = e.StateT;
        if (t < .45)
        {
            e.AttackT = t / .45 * .4;
            Halt(e, dt);
            TurnToward(e, YawToPlayer(e), 10, dt);
            if (t + dt < .45) return;
            double dx = P.X + P.Vx * .25 - e.X, dz = P.Z + P.Vz * .25 - e.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
            double sp = M.Clamp(d / .62, 8, 15);
            e.Vx = dx / d * sp; e.Vz = dz / d * sp; e.LeapVy = 7.6;
            w.Bus.Emit("enemy:lunge", e);
            return;
        }
        e.AttackT = Math.Min(.95, .4 + (t - .45) / .7 * .55);
        e.LeapVy -= 24 * dt; e.LeapY = Math.Max(0, e.LeapY + e.LeapVy * dt);
        StepBody(e, dt);
        if (!e.Hit && P.Alive && HeightClose(e, P, 2.4) && M.Hypot(P.X - e.X, P.Z - e.Z) < e.Radius + .85) { e.Hit = true; w.HurtPlayer(14, e.X, e.Z, 9, "heavy"); e.Vx *= .25; e.Vz *= .25; }
        if (e.LeapY > .02 || t <= .6) return;
        e.LeapY = e.LeapVy = 0; e.Vx *= .2; e.Vz *= .2; e.AttackKind = null; e.Cool = R.Range(.7, 1); e.Set("recover");
    }

    // ---------- shared by the walking forest enemies ----------
    void CalmPatrol(Enemy e, double dt, double speed, double maxT, double stop, double turn, string fight)
    {
        e.AttackKind = null;
        if (e.Alert) { e.Set(fight); return; }
        if (e.Patrol == null || e.StateT > maxT) { e.Patrol = PickPatrol(e); e.StateT = 0; }
        if (MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, speed, dt, stop, turn)) Halt(e, dt);
    }
    void SearchLastSeen(Enemy e, double dt, double speed)
    {
        if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); }
        else if (MoveToward(e, lk.X, lk.Z, speed, dt, 1.4)) { Halt(e, dt); ScanLook(e, dt); }
    }
    /// <summary>A close blow: hits if you are near enough and in front (facing 1 = dead ahead, 0 = beside it).</summary>
    void Strike(Enemy e, double dmg, double reach, double facing, double knock, double tol = 2.1, string kind = "melee")
    {
        double dx = P.X - e.X, dz = P.Z - e.Z, dist = M.Hypot(dx, dz);
        if (P.Alive && HeightClose(e, P, tol) && dist < reach && Facing(e, dx, dz, dist) > facing) w.HurtPlayer(dmg, e.X, e.Z, knock, kind); else w.Bus.Emit("enemy:whiff", e);
    }

    // ---------- owl ----------
    void InitOwl(Enemy e)
    {
        var f = e.Fly = new Flight();
        e.Cool = R.Range(1.5, 3); e.Reload = R.Range(3, 7); f.Strafe = R.Sign(); f.Cruise = R.Range(4, 6.5); f.Orbit = R.Range(9, 13); f.Hover = R.Range(0, 6);
        e.LeapY = Math.Min(Math.Max(.4, L.CeilAt(e.X, e.Z) - e.Y - 2.4), f.Cruise * .8);
    }
    static void ClimbTo(Enemy e, double h, double k, double dt) { e.LeapY += (h - e.LeapY) * Math.Min(1, k * dt); e.LeapVy = 0; }
    void Owl(Enemy e, double dt)
    {
        var f = e.Fly!;
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; e.Reload -= dt; f.Hover += dt;
        double speed = e.Speed; bool grounded = e.Legs == 0 || f.Clipped, flying = !grounded && e.State is ("idle" or "fly" or "swoop" or "screech");
        if (grounded && e.State is ("swoop" or "screech")) e.Set("fly");
        if (!flying && e.LeapY > 0) { e.LeapVy -= 24 * dt; e.LeapY = Math.Max(0, e.LeapY + e.LeapVy * dt); }
        if (e.State != "swoop" && Staggered(e, dt)) return;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { f.Route = null; e.Set("fly"); return; }
                if (grounded) Halt(e, dt); else FlyPatrol(e, dt, .58, f.Cruise * .8, 1.4, .45);
                return;
            case "fly":
                e.AttackKind = null;
                if (grounded) OwlOnFoot(e, dt, speed); else OwlFly(e, dt, speed);
                return;
            case "screech":
                // a blast of sound that shoves you away
                Halt(e, dt, 1.5, true);
                ClimbTo(e, Math.Max(e.LeapY, f.Cruise * .8), 4, dt);
                e.AttackT = Math.Min(1, e.StateT / .95);
                TurnToward(e, YawToPlayer(e), 8, dt);
                if (!e.Fired && e.AttackT >= .5)
                {
                    e.Fired = true;
                    w.Bus.Emit("enemy:screech", e); w.Bus.Emit("enemy:crash", e);
                    if (P.Alive && M.Hypot(P.X - e.X, P.Z - e.Z) < 12 && HeightClose(e, P, 8)) w.HurtPlayer(5, e.X, e.Z, 13);
                }
                if (e.AttackT >= 1) { e.Reload = R.Range(7, 11); e.Cool = Math.Min(e.Cool, 1); e.AttackKind = null; e.Set("fly"); }
                return;
            case "swoop": Swoop(e, dt); return;
            case "peck":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / .7);
                TurnToward(e, YawToPlayer(e), 6, dt);
                if (!e.Hit && e.AttackT >= .5) { e.Hit = true; Strike(e, 6, 2.1, -2, 1.5); }
                if (e.AttackT >= 1) { e.Cool = R.Range(.8, 1.4); e.AttackKind = null; e.Set("fly"); }
                return;
        }
    }
    void OwlOnFoot(Enemy e, double dt, double speed)
    {
        if (!P.Alive || !e.SeesPlayer) { Halt(e, dt); return; }
        TurnToward(e, YawToPlayer(e), 7, dt);
        if (e.DistP < 2 && e.Cool <= 0 && HeightClose(e, P) && !e[Part.Head].Severed)
        {
            e.AttackKind = "peck"; e.AttackT = 0; e.Hit = false;
            w.Bus.Emit("enemy:attack", e);
            e.Set("peck");
        }
        else MoveToward(e, P.X, P.Z, speed, dt, 1.3);
    }
    void OwlFly(Enemy e, double dt, double speed)
    {
        var f = e.Fly!; double dist = e.DistP, high = Math.Max(0, L.CeilAt(e.X, e.Z) - e.Y - 2.4), lift = P.Alive ? Math.Max(0, P.Y - e.Y) : 0;
        ClimbTo(e, Math.Min(high, f.Cruise + lift + Math.Sin(f.Hover * 1.7) * .5), 3, dt);
        if (!P.Alive) { Halt(e, dt, 1, true); return; }
        if (!e.SeesPlayer)
        {
            if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); return; }
            double d = M.Hypot(lk.X - e.X, lk.Z - e.Z);
            if (d > 2) FlyInDir(e, (lk.X - e.X) / d, (lk.Z - e.Z) / d, speed, dt); else { Halt(e, dt, 1, true); ScanLook(e, dt); }
            return;
        }
        TurnToward(e, YawToPlayer(e), 6, dt);
        if (e.Reload <= 0 && dist > 3 && dist < 10 && !e[Part.Head].Severed) { e.AttackKind = "screech"; e.AttackT = 0; e.Fired = false; e.Set("screech"); return; }
        if (e.Cool <= 0 && dist > 7 && dist < 22 && high > 2.2 && Ph.HasLOS(e.X, e.Y + e.LeapY, e.Z, P.X, P.EyeY, P.Z))
        {
            e.AttackKind = "swoop"; e.AttackT = 0; e.Hit = f.Diving = false;
            w.Bus.Emit("enemy:screech", e);
            e.Set("swoop");
            return;
        }
        double dd = dist == 0 ? 1 : dist, ax = (e.X - P.X) / dd, az = (e.Z - P.Z) / dd, radial = M.Clamp((dist - f.Orbit) / 4, -1, 1);
        FlyInDir(e, -az * f.Strafe * .85 - ax * radial * .8, ax * f.Strafe * .85 - az * radial * .8, speed, dt, false);
        if (R.Next() < dt * .2) f.Strafe = -f.Strafe;
    }
    /// <summary>Rears up, then sweeps low and straight through the spot where you stood, claws first.</summary>
    void Swoop(Enemy e, double dt)
    {
        var f = e.Fly!;
        if (e.StateT < .6)
        {
            e.AttackT = e.StateT / .6 * .3;
            ClimbTo(e, Math.Max(e.LeapY, f.Cruise + 1), 5, dt);
            TurnToward(e, YawToPlayer(e), 10, dt);
            Halt(e, dt, 1, true);
            return;
        }
        if (!f.Diving)
        {
            f.Diving = true;
            double dx = P.X - e.X, dz = P.Z - e.Z, d = M.Hypot(dx, dz), dd = d == 0 ? 1 : d;
            f.DiveX = dx / dd; f.DiveZ = dz / dd; f.FlybyX = e.X; f.FlybyZ = e.Z; f.FromH = e.LeapY; f.FromD = dd;
        }
        double k = Math.Min(1, 7 * dt);
        e.Vx += (f.DiveX * 17 - e.Vx) * k; e.Vz += (f.DiveZ * 17 - e.Vz) * k;
        e.Yaw = M.YawToward(f.DiveX, f.DiveZ);
        double run = M.Hypot(e.X - f.FlybyX, e.Z - f.FlybyZ), prog = Math.Min(1, run / Math.Max(3, f.FromD));
        // down to claw height at your spot, then up again on the far side
        double want = prog < 1 ? f.FromH + (Math.Max(0, P.Y - e.Y) + 1.1 - f.FromH) * prog : e.LeapY + (f.Cruise - e.LeapY) * Math.Min(1, 3 * dt);
        e.LeapY += (want - e.LeapY) * Math.Min(1, 10 * dt);
        double ox = e.X, oz = e.Z;
        StepBody(e, dt, true);
        e.AttackT = Math.Min(.95, .35 + prog * .5);
        if (!e.Hit && P.Alive && M.Hypot(P.X - e.X, P.Z - e.Z) < e.Radius + .95 && Math.Abs(P.Y + 1 - (e.Y + e.LeapY)) < 1.6) { e.Hit = true; w.HurtPlayer(13, e.X, e.Z, 5); }
        bool blocked = e.StateT > 1 && M.Hypot(e.X - ox, e.Z - oz) < 17 * dt * .25;
        if (run <= f.FromD + 7 && !blocked && e.StateT <= 2.4) return;
        e.Cool = R.Range(3, 5); e.AttackKind = null; f.Diving = false; e.Vx *= .4; e.Vz *= .4; e.Set("fly");
    }

    // ---------- sasquatch ----------
    void InitSasquatch(Enemy e) { e.Cool = R.Range(.8, 1.8); e.Reload = R.Range(4, 9); }
    void Sasquatch(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt;
        bool frenzy = e.BuffT > 0;
        e.Cool -= dt * (frenzy ? 1.6 : 1); e.Reload -= dt;
        if (e.State is not ("haymaker" or "pound") && Staggered(e, dt)) return;
        double speed = e.Speed;
        switch (e.State)
        {
            case "idle": CalmPatrol(e, dt, speed * .35, 8, 1, 1.5, "roam"); return;
            case "roam":
                {
                    e.AttackKind = null;
                    if (!P.Alive) { Halt(e, dt); return; }
                    double dist = e.DistP; int arms = e.Arms;
                    if (e.SeesPlayer && e.Reload <= 0 && dist > 1.5 && dist < 22 && arms > 0 && e.Legs == 2 && !frenzy) { e.AttackKind = "pound"; e.AttackT = 0; e.Beats = 0; e.Set("pound"); return; }
                    if (e.SeesPlayer && HeightClose(e, P, 2.2) && e.Cool <= 0 && dist < (arms > 0 ? 3.6 : 2.8))
                    {
                        e.AttackKind = arms > 0 ? "haymaker" : "bodycheck"; e.AttackT = 0; e.Hit = false;
                        w.Bus.Emit("enemy:attack", e);
                        e.Set("haymaker");
                        return;
                    }
                    if (e.SeesPlayer) MoveToward(e, P.X, P.Z, speed, dt, 2.2, 3.4); else SearchLastSeen(e, dt, speed);
                    return;
                }
            case "pound":
                {
                    // three beats on its chest, then it rages: faster steps and faster blows
                    Halt(e, dt, 2);
                    e.AttackT = Math.Min(1, e.StateT / 1.7);
                    TurnToward(e, YawToPlayer(e), 2.5, dt);
                    int beat = (int)Math.Floor(e.StateT / .45);
                    if (beat > e.Beats && beat <= 3) { e.Beats = beat; w.Bus.Emit("enemy:pound", e); }
                    if (e.AttackT >= 1) { e.BuffT = 8; e.Reload = R.Range(16, 24); e.Cool = .3; e.AttackKind = null; e.Set("roam"); }
                    return;
                }
            case "haymaker":
                {
                    Halt(e, dt);
                    bool body = e.AttackKind == "bodycheck";
                    e.AttackT = Math.Min(1, e.StateT / (body ? .9 : 1.15));
                    if (e.AttackT < .45) TurnToward(e, YawToPlayer(e), 3.2, dt);
                    if (!e.Hit && e.AttackT >= .55) { e.Hit = true; if (body) Strike(e, 12, 3.1, .2, 14, 2.2, "heavy"); else Strike(e, 24, 4, -.15, 13, 2.2, "heavy"); }
                    if (e.AttackT >= 1) { e.Cool = R.Range(1.2, 2); e.AttackKind = null; e.Set("roam"); }
                    return;
                }
        }
    }
}
