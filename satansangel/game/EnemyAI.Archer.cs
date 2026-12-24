using System;
namespace Bloodkeep;

/// <summary>Demon archer: holds its perch and never steps off it, strafes, and looses single aimed arrows when the shot is clear. Claws at you up close.</summary>
public sealed partial class EnemyAI
{
    const double AimTime = .85, ArrowSpeed = 28;
    void InitArcher(Enemy e) { e.Reload = R.Range(.8, 2); e.Strafe = R.Sign(); e.StrafeT = 0; e.Cool = 0; }
    static bool CanDraw(Enemy e) => e.Arms == 2 && !e[Part.Head].Severed;
    /// <summary>Would an arrow reach you at this height, past the edges of the walkways?</summary>
    bool ShotClear(Enemy e, double up)
    {
        double y = e.Y + 1.5, dx = P.X - e.X, dy = P.Y + up - y, dz = P.Z - e.Z, d = M.Hypot(dx, dy, dz); if (d == 0) d = 1;
        return !Ph.Raycast(e.X, y, e.Z, dx / d, dy / d, dz / d, d - .4, out _);
    }
    /// <summary>Takes back a step that would lead off the edge of what it stands on.</summary>
    void LedgeGuard(Enemy e, double px, double pz, double py)
    {
        if (!e.Alive || e.Flung || e.Harpooned || e.LeapY > .3 || L.FloorAtForY(e.X, e.Z, py, 1.15) >= py - .7) return;
        e.X = px; e.Z = pz; e.Y = py; e.Vx = e.Vz = 0; e.Strafe = -e.Strafe;
    }
    void Archer(Enemy e, double dt)
    {
        double px = e.X, py = e.Y, pz = e.Z;
        ArcherThink(e, dt); LedgeGuard(e, px, pz, py);
    }
    void ArcherThink(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Reload -= dt; e.Cool -= dt;
        if (Staggered(e, dt)) return;
        if (e.Arms == 0 && e.Alert && e.State != "flee") { e.AttackKind = null; e.Set("flee"); }
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("engage"); return; }
                if (e.Patrol == null || M.Hypot(e.Patrol.Value.X - e.HomeX, e.Patrol.Value.Z - e.HomeZ) > 5) { double x = e.HomeX + R.Range(-3, 3), z = e.HomeZ + R.Range(-3, 3); e.Patrol = (x, z); }
                if (!MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, e.Speed * .35, dt, .7, 2.2)) return;
                Halt(e, dt);
                if ((e.PauseT += dt) > 2.5) { e.PauseT = 0; e.Patrol = null; }
                return;
            case "engage": ArcherEngage(e, dt); return;
            case "aim":
                {
                    Halt(e, dt, .6);
                    e.AttackT = Math.Min(1, e.StateT / AimTime);
                    double y = e.Y + 1.5, ty = P.Y + (e.AimH == 0 ? 1.2 : e.AimH), far = M.Hypot(P.X - e.X, ty - y, P.Z - e.Z); if (far == 0) far = 1;
                    double lead = far / ArrowSpeed, dx = P.X + P.Vx * lead - e.X, dy = ty - y, dz = P.Z + P.Vz * lead - e.Z;
                    TurnToward(e, M.YawToward(dx, dz), 6, dt);
                    if (!CanDraw(e)) { e.AttackKind = null; e.Set("engage"); return; }
                    if (!e.Fired && e.StateT >= AimTime)
                    {
                        e.Fired = true; double d = M.Hypot(dx, dy, dz); if (d == 0) d = 1;
                        w.Shots.Spawn("arrow", e.X - Math.Sin(e.Yaw) * .55, y, e.Z - Math.Cos(e.Yaw) * .55, dx / d * ArrowSpeed, dy / d * ArrowSpeed, dz / d * ArrowSpeed, 10, e);
                        e.Reload = R.Range(2.1, 3.2);
                    }
                    if (e.Fired && e.StateT > AimTime + .4) { e.AttackKind = null; e.Set("engage"); }
                    return;
                }
            case "claw":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / .7);
                TurnToward(e, YawToPlayer(e), 4.5, dt);
                if (!e.Hit && e.AttackT >= .5)
                {
                    e.Hit = true; double dx = P.X - e.X, dz = P.Z - e.Z, dist = M.Hypot(dx, dz);
                    if (P.Alive && HeightClose(e, P) && dist < 2.3 && Facing(e, dx, dz, dist) > .3) w.HurtPlayer(12, e.X, e.Z, 2.5);
                }
                if (e.AttackT >= 1) { e.Cool = 1.2; e.AttackKind = null; e.Set("engage"); }
                return;
            case "flee":
                {
                    e.AttackKind = null;
                    var (x, z) = e.LastKnown ?? (P.X, P.Z); double d = M.Hypot(e.X - x, e.Z - z); if (d == 0) d = 1;
                    double fx = (e.X - x) / d, fz = (e.Z - z) / d;
                    if (Ph.SweepClear(e.X, e.Z, fx, fz, 3, e.Radius, e.Y)) MoveInDir(e, fx, fz, e.Speed * 1.1, dt, 6); else MoveInDir(e, -fz, fx, e.Speed, dt, 6);
                    return;
                }
        }
    }
    void ArcherEngage(Enemy e, double dt)
    {
        e.AttackKind = null;
        if (!P.Alive) { Halt(e, dt); return; }
        double dist = e.DistP;
        if (e.SeesPlayer && HeightClose(e, P) && dist < 1.9 && e.Cool <= 0 && e.Arms > 0) { e.AttackKind = "claw"; e.Hit = false; w.Bus.Emit("enemy:attack", e); e.Set("claw"); return; }
        if (!e.SeesPlayer)
        {
            // keeps its post and watches where you were, then forgets about you
            if (e.LastKnown is { } lk) TurnToward(e, M.YawToward(lk.X - e.X, lk.Z - e.Z), 3, dt);
            Halt(e, dt); ScanLook(e, dt);
            if (e.LostT > 7) { e.Alert = false; e.Set("idle"); }
            return;
        }
        double aim = YawToPlayer(e), away = dist == 0 ? 1 : dist; TurnToward(e, aim, 5, dt);
        e.AimH = ShotClear(e, 1.2) ? 1.2 : ShotClear(e, 1.6) ? 1.6 : 0;
        if (e.AimH == 0 && dist >= 6) MoveToward(e, P.X, P.Z, e.Speed * .7, dt, 2);
        else if (dist < 6 && HeightClose(e, P, 3))
        {
            double bx = (e.X - P.X) / away, bz = (e.Z - P.Z) / away;
            if (Ph.SweepClear(e.X, e.Z, bx, bz, 2.2, e.Radius, e.Y)) MoveInDir(e, bx, bz, e.Speed * .85, dt, 5, false); else Halt(e, dt);
        }
        else
        {
            if ((e.StrafeT -= dt) <= 0) { e.Strafe = R.Sign(); e.StrafeT = R.Range(1.4, 3); }
            double sx = Math.Cos(e.Yaw) * e.Strafe, sz = -Math.Sin(e.Yaw) * e.Strafe;
            if (Ph.SweepClear(e.X, e.Z, sx, sz, 1.6, e.Radius, e.Y)) MoveInDir(e, sx, sz, e.Speed * .45, dt, 5, false); else { e.Strafe = -e.Strafe; Halt(e, dt); }
        }
        if (e.Reload <= 0 && e.AimH != 0 && CanDraw(e) && Math.Abs(M.AngleDiff(e.Yaw, aim)) < .3) { e.AttackKind = "shoot"; e.Fired = false; w.Bus.Emit("enemy:attack", e); e.Set("aim"); }
    }
}
