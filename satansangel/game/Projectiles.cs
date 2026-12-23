using System.Collections.Generic;
using System;
namespace Bloodkeep;

public sealed class Projectile { public int Id; public string Kind = ""; public double X, Y, Z, Vx, Vy, Vz, Dmg, Gravity, Life, Nx, Nz; public bool Box => Kind is "crate" or "barrel"; public Enemy? Owner; }

/// <summary>A ring of spikes running outward over the ground. Jump or fly over it.</summary>
public sealed class Shockwave { public int Id; public double X, Y, Z, Radius = .7, Max, Speed, Dmg; public bool Hit; }

/// <summary>Things enemies shoot: they fly (blood gobs in an arc) until they hit you, a wall, another enemy or a crate.</summary>
public sealed class Projectiles
{
    public readonly List<Projectile> List = new();
    public readonly List<Shockwave> Waves = new();
    readonly World w; int nextId = 1, nextWave = 1;
    public Projectiles(World world) { w = world; }

    public Projectile Spawn(string kind, double x, double y, double z, double vx, double vy, double vz, double dmg, Enemy? owner, double gravity = 0)
    {
        var p = new Projectile { Id = nextId++, Kind = kind, X = x, Y = y, Z = z, Vx = vx, Vy = vy, Vz = vz, Dmg = dmg, Owner = owner, Gravity = gravity, Life = kind is "crate" or "barrel" or "fireorb" ? 4.5 : 4 };
        List.Add(p);
        w.Bus.Emit("projectile:spawn", p);
        return p;
    }
    public void SpawnWave(double x, double y, double z, double max, double speed, double dmg)
    {
        var s = new Shockwave { Id = nextWave++, X = x, Y = y, Z = z, Max = max, Speed = speed, Dmg = dmg };
        Waves.Add(s);
        w.Bus.Emit("shockwave:spawn", s);
    }
    public void Remove(int i) { var p = List[i]; List.RemoveAt(i); w.Bus.Emit("projectile:remove", p); }

    public void Update(double dt)
    {
        for (int i = List.Count - 1; i >= 0; i--)
        {
            var p = List[i];
            p.Life -= dt; p.Vy -= p.Gravity * dt;
            if (p.Kind == "fireorb" && p.Life > 2.2 && w.Player.Alive) Curve(p, dt);
            double nx = p.X + p.Vx * dt, ny = p.Y + p.Vy * dt, nz = p.Z + p.Vz * dt; var pl = w.Player;
            if (pl.Alive && M.Hypot(nx - pl.X, nz - pl.Z) < (p.Box ? .82 : p.Kind == "fireorb" ? .68 : .56) && ny > pl.Y && ny < pl.Y + 1.85)
            {
                w.HurtPlayer(p.Dmg, p.X - p.Vx * .1, p.Z - p.Vz * .1, p.Box ? 6 : 3.2, "projectile");
                if (p.Box) Smash(p);
                Remove(i);
                continue;
            }
            if (Blocked(p, nx, ny, nz))
            {
                w.Bus.Emit("projectile:impact", p);
                if (p.Box) { w.Particles.Sparks(p.X, p.Y, p.Z, p.Nx * .6, .5, p.Nz * .6, 12); Smash(p); }
                Remove(i);
                continue;
            }
            if (p.Life <= 0) { Remove(i); continue; }
            p.X = nx; p.Y = ny; p.Z = nz;
        }
        for (int i = Waves.Count - 1; i >= 0; i--)
        {
            var s = Waves[i]; double was = s.Radius; s.Radius += s.Speed * dt; var pl = w.Player;
            double d = M.Hypot(pl.X - s.X, pl.Z - s.Z), up = pl.Y - s.Y;
            if (pl.Alive && !s.Hit && d >= was - .55 && d <= s.Radius + .55 && up > -1.2 && up < .72) { s.Hit = true; w.HurtPlayer(s.Dmg, s.X, s.Z, 7.5, "shockwave"); }
            for (int k = w.Crates.List.Count - 1; k >= 0; k--)
            {
                var c = w.Crates.List[k];
                if (c.Held != null || c.Harpooned) continue;
                double dx = c.X - s.X, dz = c.Z - s.Z, l = M.Hypot(dx, dz);
                if (l < was - .65 || l > s.Radius + .65 || Math.Abs(c.Y - s.Y) >= 1.6) continue;
                if (l == 0) l = 1;
                w.Crates.Break(c, new V3(dx / l, .5, dz / l), false);
            }
            if (s.Radius >= s.Max) { Waves.RemoveAt(i); w.Bus.Emit("shockwave:remove", s); }
        }
    }
    /// <summary>A young fireball bends towards you.</summary>
    void Curve(Projectile p, double dt)
    {
        double x = w.Player.X - p.X, y = w.Player.Y + 1.15 - p.Y, z = w.Player.Z - p.Z, len = M.Hypot(x, y, z), speed = M.Hypot(p.Vx, p.Vy, p.Vz), pull = 1.65 * dt; if (len == 0) len = 1; if (speed == 0) speed = 1;
        p.Vx += (x / len * speed - p.Vx) * pull; p.Vy += (y / len * speed - p.Vy) * pull; p.Vz += (z / len * speed - p.Vz) * pull;
    }
    void Smash(Projectile p) => w.Bus.Emit("crate:smash", new SmashEvent { X = p.X, Y = p.Y, Z = p.Z, Barrel = p.Kind == "barrel", Dir = new V3(0, .4, 0) });
    bool Blocked(Projectile p, double nx, double ny, double nz)
    {
        double dx = nx - p.X, dy = ny - p.Y, dz = nz - p.Z, flat = M.Hypot(dx, dz), len = M.Hypot(dx, dy, dz); p.Nx = p.Nz = 0;
        if (flat > 1e-6 && w.Level.CastGrid(p.X, p.Z, dx, dz, flat, out var g, p.Y, dy / flat)) { p.Nx = g.Nx; p.Nz = g.Nz; return true; }
        if (len > 1e-6 && w.Physics.Raycast(p.X, p.Y, p.Z, dx / len, dy / len, dz / len, len + .12, out var r3)) { p.Nx = r3.Nx; p.Nz = r3.Nz; return true; }
        if (ny <= w.Level.FloorAtForY(nx, nz, p.Y, .05) || ny >= w.Level.CeilAtForY(nx, nz, p.Y)) return true;
        foreach (var o in w.Enemies)
        {
            if (o == p.Owner || !o.Alive) continue;
            double by = o.Y + o.LeapY, ex = nx - o.X, ez = nz - o.Z, r = o.Radius + .12;
            if (ny >= by - .1 && ny <= by + 1.9 * o.Def.Scale && ex * ex + ez * ez < r * r) { double l = M.Hypot(ex, ez); if (l == 0) l = 1; p.Nx = ex / l; p.Nz = ez / l; return true; }
        }
        if (len > 1e-6 && w.Crates.Raycast(p.X, p.Y, p.Z, dx / len, dy / len, dz / len, len + .15, .08, out var c))
        {
            w.Crates.Break(c.C, new V3(dx / len, dy / len, dz / len), false); p.Nx = c.Nx; p.Nz = c.Nz;
            return true;
        }
        return false;
    }
}
