using System;
namespace Bloodkeep;

/// <summary>What only the bone stalker needs: its hiding place, how long it has been sneaking or frozen, and its sidestep.</summary>
public sealed class Sneaking { public double Zig, Cool, Ambush, T, Frozen, HideX, HideZ, DashX = 1, DashZ; }

/// <summary>Bone stalker: weaves at you, slips from cover to cover behind your back, freezes when you look, sidesteps your aim and slashes twice.</summary>
public sealed partial class EnemyAI
{
    void InitStalker(Enemy e)
    {
        e.Cool = R.Range(.3, .8); R.Sign(); // the unused draw keeps the dice in step with the browser game
        e.Sneak = new Sneaking { Zig = R.Range(0, 6.28) }; e.BurstCool = R.Range(1.5, 3);
    }
    /// <summary>A spot nearer to you that you cannot see.</summary>
    bool FindHide(Enemy e)
    {
        double bd = 1e9; var s = e.Sneak!;
        for (int i = 0; i < 26; i++)
        {
            double a = R.Range(0, Math.PI * 2), r = R.Range(3, 8), x = e.X + Math.Cos(a) * r, z = e.Z + Math.Sin(a) * r;
            if (!w.Nav.IsWalkableAt(x, z)) continue;
            double fy = L.FloorAt(x, z);
            if (Math.Abs(fy - e.Y) > 1.2 || Ph.HasLOS(x, fy + 1.3, z, P.X, P.EyeY, P.Z)) continue;
            double d = M.Hypot(x - P.X, z - P.Z);
            if (d < 2.5 || d >= e.DistP - 1.5 || d >= bd) continue;
            bd = d; s.HideX = x; s.HideZ = z;
        }
        return bd < 1e9;
    }
    /// <summary>How far your view is turned away from it.</summary>
    double AimOff(Enemy e) => Math.Abs(M.AngleDiff(P.Yaw, M.YawToward(e.X - P.X, e.Z - P.Z)));
    void Ambush(Enemy e, double rush, double cool) { e.Sneak!.Ambush = rush; e.Sneak.Cool = cool; e.Set("weave"); }

    void Stalker(Enemy e, double dt)
    {
        var s = e.Sneak!;
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; e.BurstCool -= dt; s.Cool -= dt;
        if (s.Ambush > 0) s.Ambush -= dt;
        if (Staggered(e, dt)) return;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("weave"); return; }
                if (e.Patrol == null || e.StateT > 4.5) { e.Patrol = PickPatrol(e); e.StateT = 0; }
                if (MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, e.Speed * .3, dt, .7)) Halt(e, dt);
                return;
            case "weave": Weave(e, s, dt); return;
            case "sneak": Sneak(e, s, dt); return;
            case "blink":
                e.Vx = s.DashX * 19; e.Vz = s.DashZ * 19;
                StepBody(e, dt);
                TurnToward(e, YawToPlayer(e), 14, dt);
                if (e.StateT > .2) { e.Vx *= .3; e.Vz *= .3; e.AttackKind = null; e.Set("weave"); }
                return;
            case "combo":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / .92);
                TurnToward(e, YawToPlayer(e), 8, dt);
                if (!e.Hit && e.AttackT >= .32) { e.Hit = true; Slash(e, 8); }
                if (!e.Fired && e.AttackT >= .68) { e.Fired = true; Slash(e, 10); }
                if (e.AttackT >= 1) { e.Cool = R.Range(.6, 1.1); e.AttackKind = null; e.Set("weave"); }
                return;
        }
    }
    void Slash(Enemy e, double dmg)
    {
        double dx = P.X - e.X, dz = P.Z - e.Z, dist = M.Hypot(dx, dz);
        if (P.Alive && HeightClose(e, P) && dist < 2.55 && Facing(e, dx, dz, dist) > .25) w.HurtPlayer(dmg, e.X, e.Z, 2.4); else w.Bus.Emit("enemy:whiff", e);
    }
    void Weave(Enemy e, Sneaking s, double dt)
    {
        e.AttackKind = null;
        if (!P.Alive) { Halt(e, dt); return; }
        double speed = e.Speed;
        if (!e.SeesPlayer)
        {
            if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); return; }
            if (MoveToward(e, lk.X, lk.Z, speed, dt, 1.4)) { Halt(e, dt); ScanLook(e, dt); }
            return;
        }
        double dist = e.DistP, dd = dist == 0 ? 1 : dist, tx = (P.X - e.X) / dd, tz = (P.Z - e.Z) / dd;
        if (HeightClose(e, P) && dist < 2.25 && e.Cool <= 0 && e.Arms > 0)
        {
            e.AttackKind = "combo"; e.AttackT = 0; e.Hit = e.Fired = false;
            w.Bus.Emit("enemy:attack", e);
            e.Set("combo");
            return;
        }
        // far away: slip from cover to cover and strike from behind
        if (e.Legs == 2 && dist > 6 && s.Ambush <= 0 && s.Cool <= 0)
        {
            if (FindHide(e)) { s.T = s.Frozen = 0; e.Set("sneak"); return; }
            s.Cool = R.Range(1.5, 3);
        }
        // you are aiming at it: dash sideways
        if (e.Legs == 2 && dist > 3.5 && dist < 12 && e.BurstCool <= 0 && AimOff(e) < .35)
        {
            int side = R.Sign(); double sx = -tz * side * .85 + tx * .5, sz = tx * side * .85 + tz * .5;
            if (Ph.SweepClear(e.X, e.Z, sx, sz, 3.6, e.Radius, e.Y))
            {
                s.DashX = sx; s.DashZ = sz; e.BurstCool = R.Range(2.6, 4.2); e.AttackKind = "blink";
                w.Bus.Emit("enemy:blink", e);
                e.Set("blink");
                return;
            }
        }
        s.Zig += dt * 4.4;
        double zig = Math.Sin(s.Zig) * (dist > 3.5 ? .72 : .25), mx = tx - tz * zig, mz = tz + tx * zig, ml = M.Hypot(mx, mz); if (ml == 0) ml = 1;
        if (s.Ambush > 0) speed *= 1.5;
        if (Ph.SweepClear(e.X, e.Z, mx / ml, mz / ml, 2.2, e.Radius, e.Y)) MoveInDir(e, mx / ml, mz / ml, speed, dt, 10);
        else MoveToward(e, P.X, P.Z, speed, dt, 1.5);
    }
    void Sneak(Enemy e, Sneaking s, double dt)
    {
        e.AttackKind = null;
        if (!P.Alive || e.Legs == 0) { e.Set("weave"); return; }
        s.T += dt;
        if (e.DistP < 4 || s.T > 14) { Ambush(e, 2.2, 5); return; }
        // stands still like a statue while you look right at it
        if (Ph.HasLOS(P.X, P.EyeY, P.Z, e.X, e.Y + 1.2, e.Z) && AimOff(e) < .85)
        {
            Halt(e, dt); TurnToward(e, YawToPlayer(e), 4, dt);
            s.Frozen += dt;
            if (s.Frozen > 2.5) { s.Frozen = 0; FindHide(e); }
            return;
        }
        s.Frozen = 0;
        if (!MoveToward(e, s.HideX, s.HideZ, e.Speed * .85, dt, .9)) return;
        if (e.DistP < 9) Ambush(e, 2.4, 5); // close and still unseen
        else if (!FindHide(e)) Ambush(e, 2, 4);
    }
}
