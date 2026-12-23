using System;
namespace Bloodkeep;

/// <summary>Hollow knight: keeps its distance and shoots two crossbow bolts at a time, swings its sword when you get close, runs when both arms are gone.</summary>
public sealed partial class EnemyAI
{
    void InitKnight(Enemy e) { e.Reload = R.Range(.5, 1.5); e.Strafe = R.Sign(); e.Cool = 0; }
    static bool CanShoot(Enemy e) => e.Arms == 2 && !e[Part.Head].Severed;
    void KnightAttack(Enemy e, string kind, string state)
    {
        e.AttackKind = kind;
        w.Bus.Emit("enemy:attack", e);
        e.Set(state);
    }
    void Knight(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Reload -= dt; e.Cool -= dt;
        if (Staggered(e, dt)) return;
        double speed = e.Speed;
        if (e.Arms == 0 && e.Alert && e.State != "flee") { e.AttackKind = null; e.Set("flee"); }
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("engage"); return; }
                e.Patrol ??= PickPatrol(e);
                if (!MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, speed * .4, dt, .7, 2.5)) return;
                Halt(e, dt);
                e.PauseT += dt;
                if (e.PauseT > 2) { e.PauseT = 0; e.Patrol = PickPatrol(e); }
                return;
            case "engage": KnightEngage(e, dt, speed); return;
            case "aim":
                {
                    Damp(e, dt * .6); StepBody(e, dt);
                    e.AttackT = Math.Min(1, e.StateT / .7);
                    double tx = P.X + P.Vx * .22, tz = P.Z + P.Vz * .22; // aims a little ahead of you
                    TurnToward(e, M.YawToward(tx - e.X, tz - e.Z), 6, dt);
                    if (!CanShoot(e)) { e.AttackKind = null; e.Set("engage"); return; }
                    if (e.StateT >= .7 && e.BurstLeft > 0 && (e.BurstCool -= dt) <= 0)
                    {
                        e.BurstLeft--; e.BurstCool = .24;
                        double my = e.Y + 1.52, dx = tx - e.X, dy = P.Y + 1.15 - my, dz = tz - e.Z, d = M.Hypot(dx, dy, dz); if (d == 0) d = 1;
                        w.Shots.Spawn("bolt", e.X - Math.Sin(e.Yaw) * .6, my, e.Z - Math.Cos(e.Yaw) * .6, dx / d * 30, dy / d * 30, dz / d * 30, 11, e);
                        if (e.BurstLeft <= 0) { e.Fired = true; e.Reload = 2 + R.Range(0, .8); }
                    }
                    if (e.Fired && e.StateT > 1.25) { e.AttackKind = null; e.Set("engage"); }
                    return;
                }
            case "sword":
                {
                    Halt(e, dt);
                    e.AttackT = Math.Min(1, e.StateT / .88);
                    TurnToward(e, YawToPlayer(e), 4.5, dt);
                    if (!e.Hit && e.AttackT >= .52)
                    {
                        e.Hit = true;
                        double dx = P.X - e.X, dz = P.Z - e.Z, d = M.Hypot(dx, dz);
                        if (P.Alive && HeightClose(e, P) && d < 2.65 && Facing(e, dx, dz, d) > .3) w.HurtPlayer(16, e.X, e.Z, 3);
                    }
                    if (e.AttackT >= 1) { e.Cool = 1.3; e.AttackKind = null; e.Set("engage"); }
                    return;
                }
            case "flee":
                {
                    e.AttackKind = null;
                    var (rx, rz) = e.LastKnown is { } lk ? (lk.X, lk.Z) : (P.X, P.Z);
                    double d = M.Hypot(e.X - rx, e.Z - rz); if (d == 0) d = 1;
                    double fx = (e.X - rx) / d, fz = (e.Z - rz) / d;
                    if (Ph.SweepClear(e.X, e.Z, fx, fz, 3, e.Radius, e.Y)) MoveInDir(e, fx, fz, speed * 1.2, dt, 6);
                    else MoveInDir(e, -fz, fx, speed, dt, 6);
                    return;
                }
        }
    }
    void KnightEngage(Enemy e, double dt, double speed)
    {
        e.AttackKind = null;
        if (!P.Alive) { Halt(e, dt); return; }
        double dist = e.DistP;
        if (e.SeesPlayer && HeightClose(e, P) && e.Arms > 0 && dist < 2 && e.Cool <= 0) { e.Hit = false; KnightAttack(e, "sword", "sword"); return; }
        if (!CanShoot(e))
        {
            if (e.SeesPlayer && e.Arms > 0) MoveToward(e, P.X, P.Z, speed * 1.1, dt, 2.15 * .7);
            else if (e.LastKnown is { } k) MoveToward(e, k.X, k.Z, speed, dt);
            return;
        }
        if (!e.SeesPlayer)
        {
            if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); return; }
            if (MoveToward(e, lk.X, lk.Z, speed * 1.1, dt, 1.5)) { Halt(e, dt); ScanLook(e, dt); }
            return;
        }
        double aim = YawToPlayer(e);
        TurnToward(e, aim, 5, dt);
        if (dist < 7)
        {
            double dd = dist == 0 ? 1 : dist, bx = (e.X - P.X) / dd, bz = (e.Z - P.Z) / dd;
            if (Ph.SweepClear(e.X, e.Z, bx, bz, 2.5, e.Radius, e.Y)) MoveInDir(e, bx, bz, speed * .9, dt, 5, false);
            else if (e.Cool <= 0 && dist < 4 && HeightClose(e, P)) { e.Hit = false; KnightAttack(e, "sword", "sword"); return; }
            else Halt(e, dt);
        }
        else if (dist > 18) MoveToward(e, P.X, P.Z, speed, dt, 16);
        else
        {
            e.StrafeT -= dt;
            if (e.StrafeT <= 0) { e.Strafe = R.Sign(); e.StrafeT = R.Range(1.2, 2.8); }
            double sx = Math.Cos(e.Yaw) * e.Strafe, sz = -Math.Sin(e.Yaw) * e.Strafe;
            if (Ph.SweepClear(e.X, e.Z, sx, sz, 1.8, e.Radius, e.Y)) MoveInDir(e, sx, sz, speed * .75, dt, 5, false);
            else { e.Strafe = -e.Strafe; e.StrafeT = 1.5; Halt(e, dt); }
        }
        if (e.Reload <= 0 && dist > 4 && Math.Abs(M.AngleDiff(e.Yaw, aim)) < .35) { e.Fired = false; e.BurstLeft = 2; e.BurstCool = 0; KnightAttack(e, "shoot", "aim"); }
    }
}
