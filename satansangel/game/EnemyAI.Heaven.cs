using System;
namespace Bloodkeep;

/// <summary>The two enemies of the clouds. Both only fight on foot, like the gargoyle and the owl, when a wing or both legs are gone.</summary>
public sealed partial class EnemyAI
{
    double AirRoom(Enemy e) => Math.Max(0, L.CeilAt(e.X, e.Z) - e.Y - 2.4);
    /// <summary>In the air and you are out of sight: fly to where you were last seen and look around.</summary>
    void FlyToLastSeen(Enemy e, double dt, double speed)
    {
        if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); return; }
        double d = M.Hypot(lk.X - e.X, lk.Z - e.Z);
        if (d > 2) FlyInDir(e, (lk.X - e.X) / d, (lk.Z - e.Z) / d, speed, dt); else { Halt(e, dt, 1, true); ScanLook(e, dt); }
    }

    // ---------- angel: keeps watch over its spot, holds a station high up, then plunges down on you ----------
    void InitAngel(Enemy e)
    {
        InitGargoyle(e); var f = e.Fly!;
        f.Cruise = R.Range(5, 7); f.Vigil = R.Range(2.2, 3.4); f.Orbit = R.Range(9, 12); e.Cool = R.Range(2.5, 4); f.Side = R.Sign();
        e.LeapY = Math.Min(Math.Max(.4, L.CeilAt(e.X, e.Z) - e.Y - 2.4), f.Vigil);
    }
    void Angel(Enemy e, double dt)
    {
        var f = e.Fly!;
        if (e.Legs == 0 || f.Clipped || e.State is "dive" or "claw") { f.Dived |= e.State == "dive"; Gargoyle(e, dt); return; }
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; f.Hover += dt;
        if (f.Dived) { f.Dived = false; e.Cool = Math.Max(e.Cool, R.Range(4.5, 6.5)); }
        if (Staggered(e, dt)) return;
        double speed = e.Speed, high = AirRoom(e);
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { f.Route = null; e.Set("fly"); } else FlyPatrol(e, dt, .45, f.Vigil + .6, .9, .35);
                return;
            case "fly":
                {
                    e.AttackKind = null;
                    ClimbTo(e, Math.Min(high, f.Cruise + (P.Alive ? Math.Max(0, P.Y - e.Y) : 0) + Math.Sin(f.Hover * 1.1) * .3), 2, dt);
                    if (!P.Alive) { Halt(e, dt, 1, true); return; }
                    if (!e.SeesPlayer) { FlyToLastSeen(e, dt, speed * .8); return; }
                    TurnToward(e, YawToPlayer(e), 5, dt);
                    if (e.Cool <= 0 && e.DistP < 2.8 && HeightClose(e, P, 2.2) && e.Arms > 0) { StartAttack(e, "sword"); e.Set("smite"); return; }
                    if (e.Cool <= 0 && e.DistP > 4 && e.DistP < 18 && high > 2.2) { f.Diving = false; e.LeapVy = 0; StartAttack(e, "dive"); e.Set("dive"); return; }
                    // its station: a point away from you, on the side of its own post, drifting from side to side
                    double bx = e.PostX - P.X, bz = e.PostZ - P.Z;
                    if (M.Hypot(bx, bz) < 2) { bx = e.X - P.X; bz = e.Z - P.Z; }
                    double a = Math.Atan2(bz, bx) + f.Side * Math.Sin(f.Hover * .25) * .9, dx = P.X + Math.Cos(a) * f.Orbit - e.X, dz = P.Z + Math.Sin(a) * f.Orbit - e.Z, d = M.Hypot(dx, dz);
                    if (d > 1) FlyInDir(e, dx / d, dz / d, speed * Math.Min(1, d / 4 + .25), dt, false); else Halt(e, dt, 1, true);
                    return;
                }
            case "smite":
                Halt(e, dt, 1, true);
                e.AttackT = Math.Min(1, e.StateT / .9);
                TurnToward(e, YawToPlayer(e), 6, dt);
                if (!e.Hit && e.AttackT >= .55) { e.Hit = true; Strike(e, 15, 3.2, .2, 5); }
                if (e.AttackT >= 1) { e.Cool = R.Range(1.5, 2.5); e.AttackKind = null; e.Set("fly"); }
                return;
        }
    }

    // ---------- cherub: darts about in the air 10 to 16 m away and shoots arrows ----------
    void InitCherub(Enemy e)
    {
        InitOwl(e); var f = e.Fly!;
        e.Reload = R.Range(1.2, 2.5); f.Cruise = R.Range(3, 5);
        e.LeapY = Math.Min(Math.Max(.4, L.CeilAt(e.X, e.Z) - e.Y - 2.4), 2.8);
    }
    void Cherub(Enemy e, double dt)
    {
        var f = e.Fly!;
        if (e.Legs == 0 || f.Clipped)
        {
            if (e.State is not ("fly" or "peck")) e.Set("fly");
            double reload = e.Reload; Owl(e, dt); e.Reload = reload; return; // on foot the bow is not used
        }
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; e.Reload -= dt; f.Hover += dt;
        if (Staggered(e, dt)) return;
        double speed = e.Speed, high = AirRoom(e), lift = P.Alive ? Math.Max(0, P.Y - e.Y) : 0;
        double BowY() => e.Y + e.LeapY + 1.05 * e.Def.Scale;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { f.Route = null; e.Set("fly"); } else FlyPatrol(e, dt, .55, 2.8, 1.5, .55);
                return;
            case "fly":
                {
                    e.AttackKind = null;
                    if (!P.Alive) { ClimbTo(e, Math.Min(high, f.Cruise), 3, dt); Halt(e, dt, 1, true); return; }
                    if (!e.SeesPlayer) { ClimbTo(e, Math.Min(high, f.Cruise + lift), 3, dt); FlyToLastSeen(e, dt, speed); return; }
                    double dist = e.DistP;
                    if (dist < 6)
                    {
                        // too close: up and away
                        ClimbTo(e, Math.Min(high, f.Cruise + lift + 2.5), 4, dt);
                        double dd = dist == 0 ? 1 : dist, ax = (e.X - P.X) / dd, az = (e.Z - P.Z) / dd;
                        FlyInDir(e, ax - az * .4 * f.Strafe, az + ax * .4 * f.Strafe, speed * 1.4, dt);
                        f.Spot = null;
                        return;
                    }
                    ClimbTo(e, Math.Min(high, f.Cruise + lift + Math.Sin(f.Hover * 2.3) * .5), 3, dt);
                    TurnToward(e, YawToPlayer(e), 7, dt);
                    f.SpotT -= dt;
                    if (f.Spot == null || f.SpotT <= 0)
                    {
                        for (int i = 0; i < 6; i++)
                        {
                            double a = Math.Atan2(e.Z - P.Z, e.X - P.X) + R.Range(-1.3, 1.3), r = R.Range(10, 16), tx = P.X + Math.Cos(a) * r, tz = P.Z + Math.Sin(a) * r;
                            if (L.CastGrid(e.X, e.Z, tx - e.X, tz - e.Z, M.Hypot(tx - e.X, tz - e.Z), out _)) continue;
                            f.Spot = (tx, tz); break;
                        }
                        f.Spot ??= (e.X, e.Z);
                        f.SpotT = R.Range(2.2, 3.6);
                        if (R.Next() < .5) f.Strafe = -f.Strafe;
                    }
                    double sx = f.Spot.Value.X - e.X, sz = f.Spot.Value.Z - e.Z, d = M.Hypot(sx, sz);
                    if (d > 1.2) FlyInDir(e, sx / d, sz / d, speed * 1.3, dt, false); else Halt(e, dt, 1, true);
                    if (d >= 3 || e.Reload > 0 || e.Arms == 0 || dist > 26 || w.Time - lastShot < RangedGap || !Ph.HasLOS(e.X, BowY(), e.Z, P.X, P.EyeY - .2, P.Z)) return;
                    lastShot = w.Time;
                    f.Volley = R.Next() < .3 ? 3 : 1;
                    StartAttack(e, "shoot"); e.Fired = false; e.Set("aim");
                    return;
                }
            case "aim":
                {
                    Halt(e, dt, 1, true);
                    e.AttackT = Math.Min(1, e.StateT / .5);
                    double by = BowY(), dx = P.X - e.X, dy = P.EyeY - .35 - by, dz = P.Z - e.Z;
                    TurnToward(e, M.YawToward(dx, dz), 10, dt);
                    if (!e.Fired && e.StateT >= .45)
                    {
                        e.Fired = true;
                        const double v = 26; double d = M.Hypot(dx, dy, dz); if (d == 0) d = 1;
                        for (int k = 0; k < f.Volley; k++)
                        {
                            double s = (k - (f.Volley - 1) / 2.0) * .12, c = Math.Cos(s), sn = Math.Sin(s);
                            w.Shots.Spawn("arrow", e.X, by, e.Z, (dx * c - dz * sn) / d * v, dy / d * v, (dx * sn + dz * c) / d * v, 7, e);
                        }
                        e.Reload = R.Range(2.4, 3.8) + (f.Volley > 1 ? 1 : 0);
                    }
                    if (e.StateT > .7) { e.AttackKind = null; f.SpotT = Math.Min(f.SpotT, .4); e.Set("fly"); }
                    return;
                }
        }
    }
}
