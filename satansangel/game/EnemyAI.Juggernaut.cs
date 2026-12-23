using System;
namespace Bloodkeep;

/// <summary>Picking up a crate to throw: walking to it, lifting it, holding it overhead.</summary>
public sealed class CrateThrow { public Crate C = null!; public int Phase; public double T; }

/// <summary>Iron Executioner: a slow armoured giant. It slams the ground, which sends out a ring of spikes, and hurls crates from further away.</summary>
public sealed partial class EnemyAI
{
    void Juggernaut(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt;
        if (e.State != "slam" && Staggered(e, dt)) return;
        double speed = e.Speed;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("march"); return; }
                if (e.Patrol == null || e.StateT > 8) { e.Patrol = PickPatrol(e); e.StateT = 0; }
                if (MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, speed * .35, dt, 1, 1.5)) Halt(e, dt);
                return;
            case "march":
                e.AttackKind = null;
                if (!P.Alive) { Halt(e, dt); return; }
                if (e.SeesPlayer && HeightClose(e, P, 2.2) && e.DistP < 5.5 && e.Cool <= 0 && e.Arms > 0)
                {
                    e.AttackKind = "slam"; e.AttackT = 0; e.Hit = false;
                    w.Bus.Emit("enemy:roar", e);
                    e.Set("slam");
                }
                else if (e.SeesPlayer) MoveToward(e, P.X, P.Z, speed, dt, 2.3, 3.2);
                else if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); }
                else if (MoveToward(e, lk.X, lk.Z, speed, dt, 1.4)) { Halt(e, dt); ScanLook(e, dt); }
                return;
            case "slam":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / 1.55);
                if (e.AttackT < .38) TurnToward(e, YawToPlayer(e), 3.4, dt);
                if (!e.Hit && e.AttackT >= .54)
                {
                    e.Hit = true;
                    double x = e.X - Math.Sin(e.Yaw) * 1.45, z = e.Z - Math.Cos(e.Yaw) * 1.45;
                    if (P.Alive && HeightClose(e, P) && M.Hypot(P.X - x, P.Z - z) < 2.25) w.HurtPlayer(28, x, z, 8, "heavy");
                    w.Shots.SpawnWave(x, e.Y + .08, z, 12.5, 10.5, 18);
                    w.Bus.Emit("enemy:crash", e);
                    e.Stunned = true; // wide open until it straightens up again
                }
                if (e.AttackT >= 1) { e.Stunned = false; e.Cool = R.Range(5.5, 8); e.AttackKind = null; e.Set("march"); }
                return;
        }
    }

    void EndThrow(Enemy e, double cool) { w.Crates.DropHeld(e); if (e.AttackKind == "throw") e.AttackKind = null; e.Reload = cool; }
    /// <summary>Fetches a loose crate and hurls it at you. True while it is busy with that.</summary>
    bool RunThrow(Enemy e, double dt)
    {
        if (double.IsNaN(e.Reload)) e.Reload = R.Range(1.5, 5);
        if (e.Throw == null)
        {
            e.Reload -= dt;
            if (e.Reload > 0 || !e.Alert || !e.SeesPlayer || !P.Alive || e.State != e.Def.Base || e.AttackKind != null || e.Stunned || e.Stagger > 0 || e.LeapY > .2) return false;
            if (e.Arms == 0 || e.Legs < 2 || e.DistP < 6 || e.DistP > 24) return false;
            if (w.Crates.Nearest(e, 8) is not { } c) { e.Reload = R.Range(1.5, 3); return false; }
            c.Claimed = e; e.Throw = new CrateThrow { C = c };
        }
        var th = e.Throw; th.T += dt;
        UpdateSenses(e, dt);
        // hurt, dazed, or the crate is gone (also right after throwing it): back to normal
        if (e.Arms == 0 || e.Legs < 2 || e.Stunned || e.Stagger > 0 || e.HurtFlash > .25 || !P.Alive || th.C.Removed) { EndThrow(e, R.Range(2, 4)); return false; }
        if (th.Phase == 0)
        {
            if (th.T > 6) { EndThrow(e, R.Range(4, 8)); return false; }
            e.AttackKind = null;
            if (MoveToward(e, th.C.X, th.C.Z, e.Speed, dt, e.Radius + .85)) { th.Phase = 1; th.T = 0; th.C.Held = e; w.Bus.Emit("prop:grab", e); }
            return true;
        }
        Halt(e, dt);
        if (th.Phase == 1)
        {
            TurnToward(e, YawToPlayer(e), 5, dt);
            e.ThrowArm = Math.Min(2.6, th.T / .5 * 2.6);
            if (th.T >= .5) { th.Phase = 2; th.T = 0; e.AttackKind = "throw"; }
            return true;
        }
        TurnToward(e, YawToPlayer(e), 7, dt);
        e.ThrowArm = 2.6;
        if (th.T < .55) return true;
        // aims a little ahead of where you are running
        double ox = e.X - Math.Sin(e.Yaw) * (e.Radius + .1), oz = e.Z - Math.Cos(e.Yaw) * (e.Radius + .1), oy = e.Y + 1.9 * e.Def.Scale + .3;
        double dx = P.X + P.Vx * .25 - ox, dz = P.Z + P.Vz * .25 - oz, dist = M.Hypot(dx, dz), t = (dist == 0 ? 1 : dist) / 17;
        w.Crates.Remove(th.C);
        w.Shots.Spawn(th.C.Barrel ? "barrel" : "crate", ox, oy, oz, dx / t, (P.Y + 1.1 - oy) / t + .5 * 14 * t, dz / t, 18, e, 14);
        w.Bus.Emit("prop:throw", e);
        return true;
    }
}
