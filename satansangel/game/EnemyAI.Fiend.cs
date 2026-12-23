using System;
namespace Bloodkeep;

/// <summary>Blood fiend: a giant that claws up close, spits three arcs of boiling blood, or roars and charges. It knocks itself silly on walls.</summary>
public sealed partial class EnemyAI
{
    const double ChargeSpeed = 14, ChargeTime = 1.85, RoarTime = .9;
    void InitFiend(Enemy e) { e.Cool = R.Range(1, 2.5); e.Reload = R.Range(1, 2.5); }
    void Fiend(Enemy e, double dt)
    {
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; e.Reload -= dt;
        if (e.State is not ("charge" or "roar") && Staggered(e, dt)) return;
        double speed = e.Speed;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { e.Set("stalk"); return; }
                if (e.Patrol == null || e.StateT > 7) { e.Patrol = PickPatrol(e); e.StateT = 0; }
                if (MoveToward(e, e.Patrol.Value.X, e.Patrol.Value.Z, speed * .3, dt, 1, 1.5)) Halt(e, dt);
                return;
            case "stalk": FiendStalk(e, dt, speed); return;
            case "spit":
                Halt(e, dt, 1.5);
                e.AttackT = Math.Min(1, e.StateT / 1.05);
                TurnToward(e, YawToPlayer(e), 5, dt);
                if (!e.Fired && e.AttackT >= .5)
                {
                    e.Fired = true;
                    double oy = e.Y + 1.7 * e.Def.Scale, aim = YawToPlayer(e), t = Math.Max(3, M.Hypot(P.X - e.X, P.Z - e.Z)) / 17;
                    for (int k = -1; k <= 1; k++)
                    {
                        double yaw = aim + k * .17, fx = -Math.Sin(yaw), fz = -Math.Cos(yaw), vy = (P.Y + 1.0 - oy) / t + .5 * 13 * t;
                        w.Shots.Spawn("gob", e.X + fx * .9, oy, e.Z + fz * .9, fx * 17, vy, fz * 17, 9, e, 13);
                    }
                }
                if (e.AttackT >= 1) { e.Reload = R.Range(5.5, 8.5); e.Cool = Math.Max(e.Cool, .8); e.AttackKind = null; e.Set("stalk"); }
                return;
            case "roar":
                Halt(e, dt, 1.5);
                e.AttackT = Math.Min(1, e.StateT / RoarTime);
                if (e.StateT < RoarTime * .7) TurnToward(e, YawToPlayer(e), 5, dt);
                if (e.StateT == dt) w.Bus.Emit("enemy:roar", e);
                if (e.StateT < RoarTime) return;
                e.ChargeX = -Math.Sin(e.Yaw); e.ChargeZ = -Math.Cos(e.Yaw); e.Hit = false; e.AttackKind = "charge"; e.Charging = true;
                w.Bus.Emit("enemy:charge", e);
                e.Set("charge");
                return;
            case "charge":
                {
                    e.AttackT = Math.Min(1, e.StateT / ChargeTime);
                    double cx = e.ChargeX, cz = e.ChargeZ, k = Math.Min(1, 6 * dt), ox = e.X, oz = e.Z;
                    e.Vx += (cx * ChargeSpeed - e.Vx) * k; e.Vz += (cz * ChargeSpeed - e.Vz) * k;
                    StepBody(e, dt);
                    if (!e.Hit && P.Alive && HeightClose(e, P) && M.Hypot(P.X - e.X, P.Z - e.Z) < e.Radius + .8) { e.Hit = true; w.HurtPlayer(26, e.X, e.Z, 11); }
                    if (L.CastGrid(e.X, e.Z, cx, cz, e.Radius + .7, out _) || M.Hypot(e.X - ox, e.Z - oz) < ChargeSpeed * dt * .25)
                    {
                        // ran into something: dazed for a while, and hurt more easily
                        e.Charging = false; e.AttackKind = "stun"; e.Stunned = true; e.Vx = -cx * 2; e.Vz = -cz * 2;
                        w.Bus.Emit("enemy:crash", e);
                        e.Set("stunned");
                    }
                    else if (e.StateT > ChargeTime) { e.Charging = false; e.AttackKind = null; e.Cool = 2.5; e.Set("stalk"); }
                    return;
                }
            case "stunned":
                e.AttackT = Math.Min(1, e.StateT / 2.1);
                Halt(e, dt);
                if (e.StateT > 2.1) { e.Stunned = false; e.AttackKind = null; e.Cool = R.Range(1, 2); e.Set("stalk"); }
                return;
            case "swipe":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT);
                TurnToward(e, YawToPlayer(e), 3.5, dt);
                if (!e.Hit && e.AttackT >= .5)
                {
                    e.Hit = true; bool butt = e.AttackKind == "headbutt";
                    double dx = P.X - e.X, dz = P.Z - e.Z, d = M.Hypot(dx, dz);
                    if (P.Alive && HeightClose(e, P) && d < (butt ? 2 : 2.9) + .4 && Facing(e, dx, dz, d) > .3) w.HurtPlayer(butt ? 12 : 22, e.X, e.Z, 4);
                }
                if (e.AttackT >= 1) { e.Cool = R.Range(.7, 1.4); e.AttackKind = null; e.Set("stalk"); }
                return;
        }
    }
    void FiendStalk(Enemy e, double dt, double speed)
    {
        e.AttackKind = null;
        if (!P.Alive) { Halt(e, dt); return; }
        double dist = e.DistP;
        if (e.SeesPlayer && HeightClose(e, P) && dist < 2.5 && e.Cool <= 0)
        {
            e.AttackKind = e.Arms > 0 ? "swipe" : "headbutt"; e.Hit = false;
            w.Bus.Emit("enemy:attack", e);
            e.Set("swipe");
        }
        else if (e.SeesPlayer && e.Reload <= 0 && dist > 3.2 && dist < 19 && e.Arms > 0 && !e[Part.Head].Severed && HeightClose(e, P, 3))
        {
            e.AttackKind = "spit"; e.AttackT = 0; e.Fired = false;
            w.Bus.Emit("enemy:spit", e);
            e.Set("spit");
        }
        else if (e.Legs == 2 && e.SeesPlayer && HeightClose(e, P, 1.5) && dist > 6.5 && dist < 24 && e.Cool <= 0 && Ph.SweepClear(e.X, e.Z, P.X - e.X, P.Z - e.Z, Math.Min(dist, 24), e.Radius, e.Y))
        {
            e.AttackKind = "roar"; e.AttackT = 0;
            e.Set("roar");
        }
        else if (e.SeesPlayer) MoveToward(e, P.X, P.Z, speed, dt, 2);
        else if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); }
        else if (MoveToward(e, lk.X, lk.Z, speed, dt, 1)) { Halt(e, dt); ScanLook(e, dt); }
    }
    /// <summary>A giant that is almost dead sinks to its knees and stays there.</summary>
    void Slumped(Enemy e, double dt)
    {
        e.SlumpT += dt;
        double k = Math.Min(1, e.SlumpT / .7);
        e.SlumpDrop = e.Def.Slump * k * k * (3 - 2 * k);
        e.AttackKind = null; e.Charging = false;
        if (e.LeapY > 0) { e.LeapVy -= 24 * dt; e.LeapY = Math.Max(0, e.LeapY + e.LeapVy * dt); }
        Halt(e, dt);
    }
}
