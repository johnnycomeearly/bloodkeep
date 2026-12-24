using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>What Satan is fetching to throw at you: a rock spike (flying up or swooping for it) or a crate.</summary>
public sealed class SatanTask { public enum Step { Go, Grab, Aim, Release, Land } public Step At; public double T, X, Z, Up; public bool FromFloor; public Stalactite? Spike; public Crate? Box; }
/// <summary>What only Satan has: when he next throws a spike or a crate, and his wing beat.</summary>
public sealed class BossMind { public double SpikeCool = 4.2, CrateCool = 5.5, Flap; public SatanTask? Task; }

/// <summary>Satan in his pit: waits until you come in, roars, stalks you; claws, stomps, throws fire, rock spikes and crates. Angrier under half health. Nothing staggers or stuns him.</summary>
public sealed partial class EnemyAI
{
    const double SatanReach = 7;
    void InitSatan(Enemy e) { e.Cool = 1.5; e.Reload = 3; e.Boss = new BossMind(); e.Set("dormant"); }

    (double X0, double X1, double Z0, double Z1, double Ceil) Arena()
    {
        var r = L.Regions.First(r => r.Arena); const double m = 3.2;
        return (r.X * Level.Cell + m, (r.X + r.W) * Level.Cell - m, r.Z * Level.Cell + m, (r.Z + r.H) * Level.Cell - m, r.Ceil);
    }
    void DropTask(Enemy e)
    {
        var b = e.Boss!; if (b.Task is not { } t) return;
        if (t.Spike is { State: Stalactite.Is.HeldBySatan } s && s.Holder == e) s.Fall(e.X, e.Y + e.LeapY + 1.8 * e.Def.Scale + s.Len, e.Z);
        if (t.Box is { } c)
        {
            if (c.Held == e) { c.Held = null; c.X = e.X; c.Z = e.Z; c.Y = e.Y; }
            if (c.Claimed == e) c.Claimed = null;
        }
        b.Task = null; e.ThrowArm = double.NaN;
        if (e.AttackKind == "throw") e.AttackKind = null;
    }
    /// <summary>Flies towards a spot at a height above the floor, inside his pit. True once he is there.</summary>
    bool Fly(Enemy e, double dt, double tx, double tz, double up, double speed)
    {
        var a = Arena(); double dx = tx - e.X, dz = tz - e.Z, far = M.Hypot(dx, dz), dy = up - e.LeapY;
        if (far > .05) { double step = Math.Min(far, speed * dt); e.X += dx / far * step; e.Z += dz / far * step; }
        e.X = M.Clamp(e.X, a.X0, a.X1); e.Z = M.Clamp(e.Z, a.Z0, a.Z1); e.Y = L.FloorAt(e.X, e.Z);
        e.LeapY = Math.Max(0, e.LeapY + Math.Sign(dy) * Math.Min(Math.Abs(dy), speed * (dy > 0 ? .9 : 1.1) * dt));
        e.LeapVy = e.Vx = e.Vz = 0; e.SpeedNow = far > .2 ? speed : 0;
        var b = e.Boss!; double was = b.Flap; b.Flap += dt * 7.8;
        if (e.LeapY > .8 && Math.Floor(was / (Math.PI * 2)) != Math.Floor(b.Flap / (Math.PI * 2))) w.Bus.Emit("enemy:wingFlap", e);
        return far < 1.35 && Math.Abs(up - e.LeapY) < .85;
    }
    /// <summary>One of the closest spikes in his pit, hanging or stuck in the floor, and the spot to grab it from.</summary>
    SatanTask? PickSpike(Enemy e)
    {
        var a = Arena(); var up = new List<(Stalactite S, double D)>(); var down = new List<(Stalactite S, double D)>();
        foreach (var s in w.Spikes)
        {
            if (s.State is not (Stalactite.Is.Hanging or Stalactite.Is.InFloor) || s.X < a.X0 - .5 || s.X > a.X1 + .5 || s.Z < a.Z0 - .5 || s.Z > a.Z1 + .5) continue;
            double d = M.Hypot(s.X - e.X, s.Z - e.Z); if (d > 75) continue;
            if (s.State == Stalactite.Is.InFloor) down.Add((s, d)); else if (s.Len >= 1.35) up.Add((s, d));
        }
        var pool = down.Count > 0 && (up.Count == 0 || R.Next() < .42) ? down : up;
        if (pool.Count == 0) return null;
        // not one right above you: he wants a clean throw
        var near = pool.OrderBy(q => q.D + (M.Hypot(q.S.X - P.X, q.S.Z - P.Z) < 7 ? 24 : 0)).ToList();
        var pick = near[M.Fl(R.Next() * Math.Min(near.Count, 6))].S; bool floor = pick.State == Stalactite.Is.InFloor;
        double dx = pick.X - e.X, dz = pick.Z - e.Z, dist = M.Hypot(dx, dz), off = floor ? 2.3 : 1.8, x = pick.X, z = pick.Z;
        if (dist > off) { x -= dx / dist * off; z -= dz / dist * off; }
        x = M.Clamp(x, a.X0, a.X1); z = M.Clamp(z, a.Z0, a.Z1); double ground = L.FloorAt(x, z);
        double high = floor ? Math.Max(.4, Math.Min(2.2, pick.Fy - ground + .6)) : Math.Max(5.5, Math.Min(Math.Max(3, a.Ceil - ground - 8.2), pick.Top - pick.Len - ground - 4.2));
        return new SatanTask { Spike = pick, FromFloor = floor, X = x, Z = z, Up = high };
    }
    Crate? PickCrate(Enemy e)
    {
        var a = Arena(); Crate? best = null; double bd = double.PositiveInfinity;
        foreach (var c in w.Crates.List)
        {
            if (c.Held != null || c.Claimed != null || c.Harpooned || c.X < a.X0 - 1.5 || c.X > a.X1 + 1.5 || c.Z < a.Z0 - 1.5 || c.Z > a.Z1 + 1.5) continue;
            double d = M.Hypot(c.X - e.X, c.Z - e.Z); if (d < bd) { bd = d; best = c; }
        }
        return best;
    }
    /// <summary>Throws in an arc at where you are heading.</summary>
    void Hurl(Enemy e, string kind, double ahead, double up, double lead, double aimUp, double speed, double gravity, double dmg, Stalactite? spike)
    {
        double ox = e.X - Math.Sin(e.Yaw) * (e.Radius + ahead), oz = e.Z - Math.Cos(e.Yaw) * (e.Radius + ahead), oy = e.Y + e.LeapY + up;
        double dx = P.X + P.Vx * lead - ox, dz = P.Z + P.Vz * lead - oz, flat = M.Hypot(dx, dz), t = M.Clamp((flat == 0 ? 1 : flat) / speed, .22, 2.8);
        w.Shots.Spawn(kind, ox, oy, oz, dx / t, (P.Y + aimUp - oy) / t + .5 * gravity * t, dz / t, dmg, e, gravity, spike);
        w.Bus.Emit("prop:throw", new V3(ox, oy, oz));
    }

    void Satan(Enemy e, double dt)
    {
        var b = e.Boss!; UpdateSenses(e, dt);
        e.StateT += dt; e.Cool -= dt; e.Reload -= dt; b.SpikeCool -= dt; b.CrateCool -= dt;
        e.Stagger = 0; e.Stunned = e.Harpooned = false;
        double dx = P.X - e.X, dz = P.Z - e.Z, dist = M.Hypot(dx, dz), toward = YawToPlayer(e);
        bool rage = e[Part.Torso].Hp < e[Part.Torso].Max * .5;
        switch (e.State)
        {
            case "dormant":
                Halt(e, dt);
                if (!P.Alive || L.RegionAt(P.X, P.Z) is not { Arena: true } && dist >= 34 || Math.Abs(P.Y - e.Y) >= 8 || !Ph.HasLOS(e.X, e.Y + 6, e.Z, P.X, P.EyeY, P.Z)) return;
                e.Alert = true; e.AttackKind = "roar"; e.AttackT = 0;
                w.Bus.Emit("enemy:roar", e); w.Bus.Emit("boss:awake", e); e.Set("roar");
                return;
            case "roar":
                Halt(e, dt); TurnToward(e, toward, 2, dt);
                e.AttackT = Math.Min(1, e.StateT / 2.2);
                if (e.AttackT >= 1) { e.AttackKind = null; e.Cool = .6; e.Set("stalk"); }
                return;
            case "stalk": Stalk(e, b, dt, dist, rage); return;
            case "fly_stalactite": SpikeThrow(e, b, dt, toward, rage); return;
            case "throw_crate": CrateThrow(e, b, dt, toward, rage); return;
            case "swipe":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / (rage ? .95 : 1.15));
                if (e.AttackT < .4) TurnToward(e, toward, 3, dt);
                if (!e.Hit && e.AttackT >= .5)
                {
                    e.Hit = true;
                    if (P.Alive && dist < SatanReach + .6 && (dist > .01 ? Facing(e, dx, dz, dist) : 1) > .2 && Math.Abs(P.Y - e.Y) < 4.5) w.HurtPlayer(rage ? 30 : 24, e.X, e.Z, 12, "heavy");
                    w.Bus.Emit("enemy:crash", e);
                }
                if (e.AttackT >= 1) { e.AttackKind = null; e.Cool = rage ? R.Range(.5, 1.1) : R.Range(1, 1.8); e.Set("stalk"); }
                return;
            case "stomp":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / 1.6);
                if (e.AttackT < .45) TurnToward(e, toward, 2.6, dt);
                if (!e.Hit && e.AttackT >= .68)
                {
                    e.Hit = true; double x = e.X - Math.Sin(e.Yaw) * 3, z = e.Z - Math.Cos(e.Yaw) * 3;
                    if (P.Alive && M.Hypot(P.X - x, P.Z - z) < 4 && Math.Abs(P.Y - e.Y) < 3) w.HurtPlayer(34, x, z, 14, "heavy");
                    w.Shots.SpawnWave(x, e.Y + .08, z, 18, 12, 20, true);
                    w.Bus.Emit("enemy:crash", e); w.Bus.Emit("cutscene:fire", new V3(x, e.Y, z));
                    if (rage) for (int k = 0; k < 10; k++) { double a = k / 10.0 * Math.PI * 2, c = Math.Cos(a), s = Math.Sin(a); w.Shots.Spawn("fireorb", x + c * 1.2, e.Y + 1.1, z + s * 1.2, c * 10, 0, s * 10, 10, e); }
                }
                if (e.AttackT >= 1) { e.AttackKind = null; e.Cool = rage ? R.Range(.7, 1.3) : R.Range(1.4, 2.4); e.Set("stalk"); }
                return;
            case "fire":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / 1.4); TurnToward(e, toward, 3, dt);
                if (!e.Hit && e.AttackT >= .48)
                {
                    e.Hit = true; int n = rage ? 5 : 3;
                    double hx = e.X - Math.Sin(e.Yaw) * 1.6, hz = e.Z - Math.Cos(e.Yaw) * 1.6, hy = e.Y + 1.75 * e.Def.Scale, flat = M.Hypot(P.X - hx, P.Z - hz); if (flat == 0) flat = 1;
                    double vy = (P.EyeY - .4 - hy) / flat, norm = M.Hypot(1, vy);
                    for (int k = 0; k < n; k++) { double yaw = e.Yaw + (k - (n - 1) / 2.0) * .2; w.Shots.Spawn("fireorb", hx, hy, hz, -Math.Sin(yaw) / norm * 14, vy / norm * 14, -Math.Cos(yaw) / norm * 14, 14, e); }
                }
                if (e.AttackT >= 1) { e.AttackKind = null; e.Cool = rage ? .6 : 1.2; e.Reload = rage ? R.Range(2.5, 4) : R.Range(4.5, 6.5); e.Set("stalk"); }
                return;
            default: e.Set("dormant"); return;
        }
    }
    /// <summary>Walks after you and picks his next attack.</summary>
    void Stalk(Enemy e, BossMind b, double dt, double dist, bool rage)
    {
        e.AttackKind = null; e.ThrowArm = double.NaN;
        if (e.LeapY > .05) { Fly(e, dt, e.X, e.Z, 0, 14); return; }
        e.LeapY = 0;
        if (!P.Alive) { Halt(e, dt); return; }
        bool reachable = Math.Abs(P.Y - e.Y) < 4.5, low = P.Shells <= 3, arms = e.Arms > 0;
        if (e.Cool <= 0)
        {
            if (dist < SatanReach && reachable && arms) { Begin(e, "swipe", "swipe"); return; }
            // sooner when you are short of shells: a crate caught in the air fills your shotgun
            if (arms && (b.CrateCool <= 0 || low && b.CrateCool <= 2.5) && dist >= 7.5 && dist <= 58)
            {
                var box = PickCrate(e); bool conjured = box == null;
                if (box == null)
                {
                    bool barrel = R.Next() >= .5; double x = e.X - Math.Sin(e.Yaw) * (e.Radius + 1.1), z = e.Z - Math.Cos(e.Yaw) * (e.Radius + 1.1);
                    box = w.Crates.Spawn(barrel, x, z, e.Y); w.Particles.Sparks(x, e.Y + .4, z, 0, 1, 0, 14);
                }
                box.Claimed = e; b.Task = new SatanTask { Box = box, At = conjured ? SatanTask.Step.Grab : SatanTask.Step.Go };
                if (conjured) { box.Held = e; w.Bus.Emit("prop:grab", new V3(e.X, e.Y + 2, e.Z)); }
                e.Set("throw_crate");
                return;
            }
            if (b.SpikeCool <= 0 && arms)
            {
                if ((b.Task = PickSpike(e)) != null) { w.Bus.Emit("enemy:wingFlap", e); e.Set("fly_stalactite"); return; }
                b.SpikeCool = 3;
            }
            if (dist < 12 && reachable && e.Legs > 0) { Begin(e, "slam", "stomp"); return; }
            if (e.Reload <= 0 && e.SeesPlayer && (dist > 9 || !reachable)) { Begin(e, "cast", "fire"); return; }
        }
        MoveToward(e, P.X, P.Z, e.Speed * (rage ? 1.25 : 1), dt, 4.2, 2.4);
    }
    /// <summary>Flies up to a hanging spike (or swoops to one in the floor), rips it loose and hurls it from the air.</summary>
    void SpikeThrow(Enemy e, BossMind b, double dt, double toward, bool rage)
    {
        if (b.Task is not { Box: null } t || !P.Alive || e.Arms == 0) { DropTask(e); e.Set("stalk"); return; }
        t.T += dt; double speed = rage ? 17.5 : 14.5; void Next(SatanTask.Step s) { t.At = s; t.T = 0; }
        switch (t.At)
        {
            case SatanTask.Step.Go:
                {
                    var s = t.Spike!;
                    if (s.State is not (Stalactite.Is.Hanging or Stalactite.Is.InFloor) || t.T > 6.5) { Next(SatanTask.Step.Land); return; }
                    TurnToward(e, M.YawToward(s.X - e.X, s.Z - e.Z), 4.5, dt);
                    if (!Fly(e, dt, t.X, t.Z, t.Up, speed)) return;
                    Next(SatanTask.Step.Grab); s.State = Stalactite.Is.HeldBySatan; s.Holder = e;
                    double y = t.FromFloor ? s.Fy + .4 : s.Top - .3;
                    w.Particles.Dust(s.X, y, s.Z, 0, t.FromFloor ? 1 : -1, 0, 14);
                    w.Bus.Emit("stalactite:crack", new V3(s.X, y, s.Z)); w.Bus.Emit("prop:grab", new V3(s.X, y, s.Z));
                    return;
                }
            case SatanTask.Step.Grab:
                Fly(e, dt, e.X, e.Z, t.FromFloor ? Math.Max(t.Up, 6.2) : t.Up, speed * .75); TurnToward(e, toward, 5, dt);
                e.ThrowArm = Math.Min(2.6, t.T / .55 * 2.6);
                if (t.T >= .55) { Next(SatanTask.Step.Aim); e.AttackKind = "throw"; w.Bus.Emit("enemy:attack", e); }
                return;
            case SatanTask.Step.Aim:
                Fly(e, dt, e.X, e.Z, Math.Max(4.5, e.LeapY == 0 ? 5 : e.LeapY), speed * .5); TurnToward(e, toward, 6.5, dt);
                e.ThrowArm = 2.6; e.AttackT = Math.Min(1, t.T / .7);
                if (t.T < .7) return;
                Next(SatanTask.Step.Release);
                t.Spike!.State = Stalactite.Is.OnHarpoon; t.Spike.Holder = null; // in the air: the flying shot carries it
                Hurl(e, "stalactite", .8, 1.85 * e.Def.Scale, .28, 1.15, rage ? 25 : 21, 8.5, rage ? 28 : 24, t.Spike);
                t.Spike = null;
                return;
            case SatanTask.Step.Release:
                Fly(e, dt, e.X, e.Z, e.LeapY, speed * .4);
                e.ThrowArm = Math.Max(-.4, 2.6 - t.T / .24 * 3);
                if (t.T >= .38) { e.ThrowArm = double.NaN; e.AttackKind = null; Next(SatanTask.Step.Land); }
                return;
            default:
                if (!Fly(e, dt, e.X, e.Z, 0, speed * 1.15) && e.LeapY > .15 && t.T <= 3.5) return;
                e.LeapY = 0; b.Task = null; e.ThrowArm = double.NaN; e.AttackKind = null;
                e.Cool = rage ? R.Range(.7, 1.2) : R.Range(1.1, 1.8); b.SpikeCool = rage ? R.Range(5.5, 8.5) : R.Range(8, 12);
                w.Particles.Dust(e.X, e.Y + .2, e.Z, 0, 1, 0, 14); w.Bus.Emit("enemy:crash", e);
                e.Set("stalk");
                return;
        }
    }
    /// <summary>Fetches a crate or barrel from his pit and lobs it at you, slowly enough to catch with the harpoon.</summary>
    void CrateThrow(Enemy e, BossMind b, double dt, double toward, bool rage)
    {
        if (b.Task is not { Box: { Removed: false, Harpooned: false } c } t || !P.Alive || e.Arms == 0) { DropTask(e); b.CrateCool = R.Range(3, 5); e.Set("stalk"); return; }
        t.T += dt;
        if (t.At == SatanTask.Step.Go)
        {
            double d = M.Hypot(c.X - e.X, c.Z - e.Z);
            if (t.T > 5.5) { DropTask(e); b.CrateCool = R.Range(3, 5); e.Set("stalk"); return; }
            if (d > 11) { TurnToward(e, M.YawToward(c.X - e.X, c.Z - e.Z), 5, dt); Fly(e, dt, c.X, c.Z, Math.Min(3.2, (d - 4) * .25), rage ? 15 : 12.5); }
            else if (e.LeapY > .1) Fly(e, dt, c.X, c.Z, 0, 13);
            else MoveToward(e, c.X, c.Z, e.Speed * (rage ? 1.4 : 1.2), dt, e.Radius + 1.15, 4.5);
            if (M.Hypot(c.X - e.X, c.Z - e.Z) > e.Radius + 1.65 || e.LeapY >= 1.2) return;
            e.LeapY = 0; t.At = SatanTask.Step.Grab; t.T = 0; c.Held = e;
            w.Bus.Emit("prop:grab", new V3(e.X, e.Y + 1.5, e.Z));
            return;
        }
        Halt(e, dt);
        if (t.At == SatanTask.Step.Grab)
        {
            TurnToward(e, toward, 5, dt); e.ThrowArm = Math.Min(2.6, t.T / .48 * 2.6);
            if (t.T >= .48) { t.At = SatanTask.Step.Aim; t.T = 0; e.AttackKind = "throw"; w.Bus.Emit("enemy:attack", e); }
            return;
        }
        TurnToward(e, toward, 6.5, dt); e.ThrowArm = 2.6; e.AttackT = Math.Min(1, t.T / .65);
        if (t.T < .65) return;
        t.T = 0; w.Crates.Remove(c); // with nothing left in his hands he goes back to stalking on the next frame
        Hurl(e, c.Barrel ? "barrel" : "crate", .5, 1.9 * e.Def.Scale + .3, .22, 1.2, 14.5, 11, 18, null);
    }
}
