using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>What only winged enemies need: how high they like to fly, where they are headed, and their wings.</summary>
public sealed class Flight
{
    public double Cruise, Orbit, RoutineT, Hover, FlybyX, FlybyZ, Wait, RouteT, StuckT, DiveX, DiveZ, FlapRate = 14, FlapPhase, PrevUp = double.NaN, FromH, FromD; public int Home; public string Routine = "orbit"; public int Strafe = 1; public bool Diving;
    public List<(double X, double Z)>? Route;
    /// <summary>Angel: height it keeps watch at, side it drifts to, just plunged. Cherub: the spot it darts to next, seconds until it picks another, arrows in this shot.</summary>
    public double Vigil, SpotT; public int Side = 1, Volley = 1; public bool Dived; public (double X, double Z)? Spot;
    /// <summary>Left and right wing: health left, and shot off or not.</summary>
    public readonly double[] WingHp = { 16, 16 }; public readonly bool[] Lost = new bool[2];
    public bool Clipped => Lost[0] || Lost[1];
}

/// <summary>Stone gargoyle: flies from room to room, circles you, then plunges down on you. With a wing or its legs gone it fights on the ground.</summary>
public sealed partial class EnemyAI
{
    void InitGargoyle(Enemy e)
    {
        var f = e.Fly = new Flight();
        e.Cool = R.Range(1.5, 3); f.Strafe = R.Sign(); f.Cruise = R.Range(3, 4.6); f.Orbit = R.Range(7, 11); f.RoutineT = R.Range(2, 4); f.Hover = R.Range(0, 6);
        e.LeapY = Math.Min(Math.Max(.4, L.CeilAt(e.X, e.Z) - e.Y - 2.4), f.Cruise * .85);
    }
    static double BodyHeight(Enemy e) => 1.75 * e.Def.Scale;

    void Gargoyle(Enemy e, double dt)
    {
        var f = e.Fly!;
        UpdateSenses(e, dt); CrawlPitch(e, dt);
        e.StateT += dt; e.Cool -= dt; f.Hover += dt;
        double speed = e.Speed; bool grounded = e.Legs == 0 || f.Clipped, flying = !grounded && e.State is ("idle" or "fly" or "dive");
        if (grounded && e.State == "dive") e.Set("fly");
        if (!flying && e.LeapY > 0) { e.LeapVy -= 24 * dt; e.LeapY = Math.Max(0, e.LeapY + e.LeapVy * dt); }
        if (e.State != "dive" && Staggered(e, dt)) return;
        switch (e.State)
        {
            case "idle":
                e.AttackKind = null;
                if (e.Alert) { f.Route = null; e.Set("fly"); return; }
                if (grounded) Halt(e, dt); else FlyPatrol(e, dt, .55, f.Cruise * .85, 1.6, .4);
                return;
            case "fly":
                e.AttackKind = null;
                if (grounded) GargoyleOnFoot(e, dt, speed); else GargoyleFly(e, dt, speed);
                return;
            case "dive": Dive(e, dt); return;
            case "claw":
                Halt(e, dt);
                e.AttackT = Math.Min(1, e.StateT / .78);
                TurnToward(e, YawToPlayer(e), 6, dt);
                if (!e.Hit && e.AttackT >= .48)
                {
                    e.Hit = true;
                    // a wide wing beat that shoves you away
                    if (P.Alive && HeightClose(e, P) && M.Hypot(P.X - e.X, P.Z - e.Z) < 3.4) w.HurtPlayer(7, e.X, e.Z, 11); else w.Bus.Emit("enemy:whiff", e);
                }
                if (e.AttackT >= 1) { e.Cool = R.Range(.8, 1.4); e.AttackKind = null; e.Set("fly"); }
                return;
        }
    }
    void GargoyleOnFoot(Enemy e, double dt, double speed)
    {
        if (!P.Alive || !e.SeesPlayer) { Halt(e, dt); return; }
        TurnToward(e, YawToPlayer(e), 7, dt);
        if (e.DistP < 2.2 && e.Cool <= 0 && HeightClose(e, P) && e.Arms > 0)
        {
            e.AttackKind = "buffet"; e.AttackT = 0; e.Hit = false;
            w.Bus.Emit("enemy:attack", e);
            e.Set("claw");
        }
        else MoveToward(e, P.X, P.Z, speed, dt, 1.5);
    }
    void GargoyleFly(Enemy e, double dt, double speed)
    {
        var f = e.Fly!; double dist = e.DistP, high = Math.Max(0, L.CeilAt(e.X, e.Z) - e.Y - 2.4), lift = P.Alive ? Math.Max(0, P.Y - e.Y) : 0;
        e.LeapY += (Math.Min(high, f.Cruise + lift + Math.Sin(f.Hover * 1.9) * .45) - e.LeapY) * Math.Min(1, 3 * dt);
        e.LeapVy = 0;
        if (!P.Alive) { Halt(e, dt, 1, true); return; }
        if (!e.SeesPlayer)
        {
            if (e.LastKnown is not { } lk) { e.Alert = false; e.Set("idle"); return; }
            double d = M.Hypot(lk.X - e.X, lk.Z - e.Z);
            if (d > 2) FlyInDir(e, (lk.X - e.X) / d, (lk.Z - e.Z) / d, speed, dt); else { Halt(e, dt, 1, true); ScanLook(e, dt); }
            return;
        }
        TurnToward(e, YawToPlayer(e), 6, dt);
        if (e.Cool <= 0 && dist > 3 && dist < 20 && high > 2.2)
        {
            e.AttackKind = "dive"; e.AttackT = 0; e.Hit = f.Diving = false; e.LeapVy = 0;
            w.Bus.Emit("enemy:screech", e);
            e.Set("dive");
            return;
        }
        f.RoutineT -= dt;
        if (f.RoutineT <= 0)
        {
            double r = R.Next();
            f.Routine = r < .4 ? "orbit" : r < .6 ? "drift" : r < .85 ? "flyby" : "retreat";
            f.RoutineT = R.Range(1.6, 3.6);
            if (R.Next() < .5) f.Strafe = -f.Strafe;
            if (f.Routine == "flyby")
            {
                double away = M.Hypot(e.X - P.X, e.Z - P.Z); if (away == 0) away = 1;
                f.FlybyX = P.X - (e.X - P.X) / away * 8; f.FlybyZ = P.Z - (e.Z - P.Z) / away * 8;
            }
        }
        double dd = dist == 0 ? 1 : dist, ax = (e.X - P.X) / dd, az = (e.Z - P.Z) / dd, tx = -az * f.Strafe, tz = ax * f.Strafe, dx, dz;
        if (f.Routine == "orbit") { double radial = Math.Max(-1, Math.Min(1, (dist - f.Orbit) / 4)); dx = tx * .85 - ax * radial * .8; dz = tz * .85 - az * radial * .8; }
        else if (f.Routine == "drift") { dx = tx * .25; dz = tz * .25; speed *= .6; }
        else if (f.Routine == "flyby")
        {
            double fx = f.FlybyX - e.X, fz = f.FlybyZ - e.Z, fd = M.Hypot(fx, fz); if (fd == 0) fd = 1;
            dx = fx / fd; dz = fz / fd; speed *= 1.35;
            if (fd < 2) f.RoutineT = 0;
        }
        else { dx = ax * .9 + tx * .3; dz = az * .9 + tz * .3; }
        FlyInDir(e, dx, dz, speed, dt, false);
    }
    /// <summary>Climbs while watching you, then drops onto the spot where you stood. Keep moving to dodge it.</summary>
    void Dive(Enemy e, double dt)
    {
        var f = e.Fly!; e.AttackT = Math.Min(1, e.StateT);
        if (e.StateT < .55)
        {
            double apex = Math.Max(e.LeapY + .4, Math.Min(L.CeilAt(e.X, e.Z) - e.Y - 2.4, 5));
            e.LeapY += (apex - e.LeapY) * Math.Min(1, 6 * dt);
            TurnToward(e, YawToPlayer(e), 10, dt);
            Halt(e, dt, 1, true);
            return;
        }
        const double g = 24 * 1.4;
        if (!f.Diving)
        {
            f.Diving = true;
            double dx = P.X - e.X, dz = P.Z - e.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
            double fall = (-6 + Math.Sqrt(36 + 2 * g * Math.Max(.5, e.LeapY))) / g, lat = Math.Min(24, d / Math.Max(.15, fall));
            e.Vx = dx / d * lat; e.Vz = dz / d * lat; e.LeapVy = -6;
        }
        e.LeapVy -= g * dt; e.LeapY = Math.Max(0, e.LeapY + e.LeapVy * dt);
        StepBody(e, dt, true);
        if (e.LeapY > .05) return;
        e.LeapY = e.LeapVy = 0; e.Vx *= .2; e.Vz *= .2;
        if (!e.Hit)
        {
            e.Hit = true;
            if (P.Alive && HeightClose(e, P) && M.Hypot(P.X - e.X, P.Z - e.Z) < 2.6) w.HurtPlayer(20, e.X, e.Z, 7);
            w.Bus.Emit("enemy:crash", e);
        }
        e.Cool = R.Range(3, 4.8); e.AttackKind = null; e.Set("fly");
    }

    // ---------- flying, for every winged enemy ----------
    /// <summary>Flies that way; slides along walls, and does not care about pits.</summary>
    void FlyInDir(Enemy e, double dx, double dz, double speed, double dt, bool face = true)
    {
        double len = M.Hypot(dx, dz);
        if (len < 1e-4) { Halt(e, dt, 1, true); return; }
        dx /= len; dz /= len;
        bool Clear(double x, double z) => Ph.SweepClear(e.X, e.Z, x, z, 2.4, e.Radius, e.Y, false);
        if (!Clear(dx, dz))
        {
            e.Fly!.Strafe = -e.Fly.Strafe;
            if (Clear(-dz, dx)) (dx, dz) = (-dz, dx);
            else if (Clear(dz, -dx)) (dx, dz) = (dz, -dx);
            else { Halt(e, dt, 1, true); return; }
        }
        MoveInDir(e, dx, dz, speed, dt, 8, face, true);
    }
    /// <summary>One step in the air: its real height counts, so walkways and ceilings are solid.</summary>
    void StepFlying(Enemy e, double mx, double mz, double dt)
    {
        double total = e.Y + e.LeapY;
        var n = Ph.MoveCircle(e.X, e.Z, mx, mz, e.Radius, total, .3, false);
        double moved = M.Hypot(n.X - e.X, n.Z - e.Z);
        e.X = n.X; e.Z = n.Z;
        ResolveOverlap(e);
        double under = L.FloorAtForY(e.X, e.Z, total, .05), ceil = L.CeilAtForY(e.X, e.Z, under), body = BodyHeight(e);
        total = Math.Max(total, under);
        if (total + body > ceil) total = Math.Max(under, ceil - body);
        e.Y = under; e.LeapY = total - under;
        e.SpeedNow = moved / Math.Max(dt, 1e-4);
        if (e.Alive) e.WalkPhase += moved * 2.6;
    }
    /// <summary>Wing beat: quick when taking off or landing, slow when cruising.</summary>
    public void Flap(Enemy e, double dt)
    {
        var f = e.Fly!; double up = e.LeapY, vy = double.IsNaN(f.PrevUp) ? 0 : Math.Abs(up - f.PrevUp) / Math.Max(dt, 1e-4);
        f.PrevUp = up;
        if (up <= .3) { f.FlapRate = 14; return; }
        f.FlapRate += ((up < 1.6 || vy > .8 ? 27 : 14) - f.FlapRate) * Math.Min(1, 6 * dt);
        double before = f.FlapPhase; f.FlapPhase += f.FlapRate * dt;
        if (Math.Floor(f.FlapPhase / (Math.PI * 2)) > Math.Floor(before / (Math.PI * 2))) w.Bus.Emit("enemy:wingFlap", e);
    }

    static readonly (int X, int Z)[] Dirs = { (1, 0), (-1, 0), (0, 1), (0, -1) };
    /// <summary>A route through the air to a random spot, mostly in another room.</summary>
    List<(double, double)>? PickRoute(Enemy e)
    {
        int S = L.Size, sx = M.Fl(e.X / Level.Cell), sz = M.Fl(e.Z / Level.Cell);
        if (!L.InBounds(sx, sz)) return null;
        int start = L.Idx(sx, sz); var home = L.RegionOf[start]; if (e.Fly!.Home == 0 && home != null) e.Fly.Home = home.Level; double body = BodyHeight(e);
        var parent = new Dictionary<int, int> { [start] = -1 }; var depth = new Dictionary<int, int> { [start] = 0 }; var queue = new List<int> { start }; List<int> other = new(), same = new();
        for (int head = 0; head < queue.Count && parent.Count < 240; head++)
        {
            int cur = queue[head], d = depth[cur], cx = cur % S, cz = cur / S; double wx = (cx + .5) * Level.Cell, wz = (cz + .5) * Level.Cell, floor = L.FloorAtCell(cx, cz), ceil = L.CeilAt(wx, wz);
            if (d >= 2 && M.Hypot(wx - e.HomeX, wz - e.HomeZ) <= 56) { var r = L.RegionOf[cur]; (r != null && home != null && r != home ? other : same).Add(cur); }
            if (d >= 16) continue;
            int off = cur + M.Fl(e.Fly!.Hover * 7) + e.Id & 3;
            for (int k = 0; k < 4; k++)
            {
                var (ox, oz) = Dirs[k + off & 3]; int nx = cx + ox, nz = cz + oz;
                if (L.IsSolid(nx, nz) || parent.ContainsKey(L.Idx(nx, nz))) continue;
                // it stays in its own level, and out of the passages between them
                if (L.RegionOf[L.Idx(nx, nz)] is { } to && (to.Passage || e.Fly.Home != 0 && to.Level != e.Fly.Home) || L.InTowerShell((nx + .5) * Level.Cell, (nz + .5) * Level.Cell)) continue;
                if (Math.Min(ceil, L.CeilAt((nx + .5) * Level.Cell, (nz + .5) * Level.Cell)) - Math.Max(floor, L.FloorAtCell(nx, nz)) < body + .75) continue;
                int ni = L.Idx(nx, nz); parent[ni] = cur; depth[ni] = d + 1; queue.Add(ni);
            }
        }
        var pool = other.Count > 0 && (same.Count == 0 || R.Next() < .72) ? other : same;
        if (pool.Count == 0) return null;
        var route = new List<(double, double)>();
        for (int cur = pool[M.Fl(R.Next() * pool.Count)]; cur != -1 && cur != start; cur = parent[cur]) route.Add(((cur % S + .5) * Level.Cell, (cur / S + .5) * Level.Cell));
        route.Reverse();
        return route.Count > 0 ? route : null;
    }
    /// <summary>Calm flight from room to room, ducking under doorways, with a short pause at the end of each trip.</summary>
    void FlyPatrol(Enemy e, double dt, double pace, double high, double bobRate, double bobSize)
    {
        var f = e.Fly!; double speed = e.Speed * pace, body = BodyHeight(e), bob = Math.Sin(f.Hover * bobRate) * bobSize;
        e.PostX = e.X; e.PostZ = e.Z;
        if (f.Wait > 0)
        {
            f.Wait -= dt;
            double most = Math.Max(.4, L.CeilAtForY(e.X, e.Z, e.Y) - e.Y - body - .35);
            e.LeapY += (Math.Min(most, high + bob) - e.LeapY) * Math.Min(1, 2.5 * dt); e.LeapVy = 0;
            Halt(e, dt, 1, true);
            e.Yaw += Math.Sin(f.Hover * 1.1 + e.Id) * dt * .65;
            return;
        }
        f.RouteT += dt;
        if (f.Route == null || f.Route.Count == 0 || f.RouteT > 18 || f.StuckT > 1.4)
        {
            f.Route = PickRoute(e); f.RouteT = f.StuckT = 0;
            if (f.Route == null) { f.Wait = R.Range(.8, 1.6); return; }
        }
        // cut corners where the way is open
        while (f.Route.Count > 0)
        {
            if (M.Hypot(f.Route[0].X - e.X, f.Route[0].Z - e.Z) < 1.8) { f.Route.RemoveAt(0); f.StuckT = 0; continue; }
            if (f.Route.Count < 2) break;
            var (nx, nz) = f.Route[1]; double d1 = M.Hypot(nx - e.X, nz - e.Z), mx = (e.X + nx) * .5, mz = (e.Z + nz) * .5;
            if (d1 >= 10 || !AirClear(e.X, e.Z, nx - e.X, nz - e.Z, d1, e.Radius + .25) || L.CeilAt(mx, mz) - L.FloorAt(mx, mz) < body + .85) break;
            f.Route.RemoveAt(0);
        }
        if (f.Route.Count == 0) { f.Wait = R.Range(.8, 2.2); return; }
        double dx = f.Route[0].X - e.X, dz = f.Route[0].Z - e.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
        dx /= d; dz /= d;
        double look = Math.Min(d, 3), ax = e.X + dx * look, az = e.Z + dz * look, ahead = L.FloorAt(ax, az), top = Math.Min(L.CeilAtForY(e.X, e.Z, e.Y), L.CeilAtForY(ax, az, ahead)) - body - .35;
        double want = Math.Min(top, Math.Max(e.Y + .4, Math.Max(Math.Max(e.Y, ahead) + .85, e.Y + high + bob)));
        e.LeapY += (Math.Max(.4, want - e.Y) - e.LeapY) * Math.Min(1, 3.2 * dt); e.LeapVy = 0;
        MoveInDir(e, dx, dz, speed, dt, 6, true, true);
        f.StuckT = e.SpeedNow < .45 ? f.StuckT + dt : Math.Max(0, f.StuckT - dt * 2);
    }
    bool AirClear(double x, double z, double dx, double dz, double dist, double radius)
    {
        double len = M.Hypot(dx, dz); if (len < 1e-6) return true;
        dx /= len; dz /= len; double px = -dz * radius, pz = dx * radius;
        return !L.CastGrid(x + px, z + pz, dx, dz, dist, out _) && !L.CastGrid(x - px, z - pz, dx, dz, dist, out _) && !L.CastGrid(x, z, dx, dz, dist, out _);
    }
}
