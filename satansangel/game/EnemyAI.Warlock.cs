using System;
namespace Bloodkeep;

/// <summary>Pyre warlock: floats at its post, never comes looking for you, throws three fireballs that curve after you, and bursts into a ring of fire when you are near.</summary>
public sealed partial class EnemyAI
{
    void InitWarlock(Enemy e) { e.Reload = R.Range(.8, 1.6); e.Cool = R.Range(2.2, 3.8); e.Strafe = R.Sign(); e.StrafeT = 1.5; }
    void Cast(Enemy e, string kind)
    {
        e.AttackKind = kind; e.AttackT = 0; e.Fired = false;
        w.Bus.Emit("enemy:cast", e);
        e.Set(kind);
    }
    void Warlock(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Reload -= dt; e.Cool -= dt;
        if (Staggered(e, dt)) return;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("hover"); return; }
                Halt(e, dt); ScanLook(e, dt);
                return;
            case "hover": Hover(e, dt); return;
            case "cast":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / .95);
                TurnToward(e, YawToPlayer(e), 7, dt);
                if (!e.Fired && e.AttackT >= .58)
                {
                    e.Fired = true;
                    double y = e.Y + 1.55, yaw = YawToPlayer(e), flat = M.Hypot(P.X - e.X, P.Z - e.Z); if (flat == 0) flat = 1;
                    double slope = (P.Y + 1.15 - y) / flat, norm = M.Hypot(1, slope);
                    for (int i = -1; i <= 1; i++)
                    {
                        double a = yaw + i * .2, fx = -Math.Sin(a), fz = -Math.Cos(a);
                        w.Shots.Spawn("fireorb", e.X + fx * .7, y, e.Z + fz * .7, fx / norm * 16.5, slope / norm * 16.5, fz / norm * 16.5, 12, e);
                    }
                    e.Reload = R.Range(2.2, 3.2);
                }
                break;
            case "wavecast":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / 1.05);
                TurnToward(e, YawToPlayer(e), 5, dt);
                if (!e.Fired && e.AttackT >= .62)
                {
                    // nine fireballs in a ring: stand in a gap between them
                    e.Fired = true;
                    double off = R.Range(0, Math.PI * 2);
                    for (int k = 0; k < 9; k++)
                    {
                        double a = off + k / 9.0 * Math.PI * 2, c = Math.Cos(a), s = Math.Sin(a);
                        w.Shots.Spawn("fireorb", e.X + c * .8, e.Y + 1.05, e.Z + s * .8, c * 9.5, 0, s * 9.5, 9, e).Life = 2.3;
                    }
                    e.Cool = R.Range(4.2, 5.8);
                }
                break;
        }
        if (e.AttackT >= 1) { e.AttackKind = null; e.Set("hover"); }
    }
    void Hover(Enemy e, double dt)
    {
        e.AttackKind = null;
        if (!P.Alive) { Halt(e, dt); return; }
        double speed = e.Speed, home = M.Hypot(e.HomeX - e.X, e.HomeZ - e.Z), dist = e.DistP;
        if (!e.SeesPlayer)
        {
            if (home > 1.5) MoveToward(e, e.HomeX, e.HomeZ, speed * .6, dt); else { Halt(e, dt); ScanLook(e, dt); }
            return;
        }
        TurnToward(e, YawToPlayer(e), 6, dt);
        e.StrafeT -= dt;
        if (e.StrafeT <= 0) { e.Strafe = R.Sign(); e.StrafeT = R.Range(1.4, 2.8); }
        // drifts sideways, backs off when you come close, and turns back when it is too far from its post
        double fx = -Math.Sin(e.Yaw), fz = -Math.Cos(e.Yaw), mx = -fz * e.Strafe * .85, mz = fx * e.Strafe * .85;
        if (dist < 7.5) { mx -= fx * .8; mz -= fz * .8; }
        if (home > 5) { mx = (e.HomeX - e.X) / home; mz = (e.HomeZ - e.Z) / home; }
        double ml = M.Hypot(mx, mz); if (ml == 0) ml = 1;
        if (Ph.SweepClear(e.X, e.Z, mx / ml, mz / ml, 1.8, e.Radius, e.Y)) MoveInDir(e, mx / ml, mz / ml, speed, dt, 6, false);
        else { e.Strafe = -e.Strafe; Halt(e, dt); }
        if (e.Arms == 0) return;
        if (e.Cool <= 0 && dist < 13.5 && HeightClose(e, P, 2.4)) Cast(e, "wavecast");
        else if (e.Reload <= 0 && dist > 3.5) Cast(e, "cast");
    }
}
