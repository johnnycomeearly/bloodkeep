using System;
using System.Collections.Generic;
namespace Bloodkeep;

public sealed class Sword { public const double Dur = .54; public double T = -1, Cool; public readonly HashSet<object> Hit = new(); }

/// <summary>The sword: one swing per press, cutting everything in front of you once.</summary>
public sealed partial class World
{
    void UpdateSword(double dt, bool pressed)
    {
        var s = Blade;
        if (s.Cool > 0) s.Cool -= dt;
        if (Dead || Won || !Player.Alive || Exec != null || !Player.HasArmL) { s.T = -1; return; }
        if (pressed && s.T < 0 && s.Cool <= 0) { s.T = 0; s.Hit.Clear(); Bus.Emit("sword:swing"); }
        if (s.T < 0) return;
        s.T += dt;
        double p = s.T / Sword.Dur;
        if (!Guest && p >= .22 && p <= .62) Aimed(Strike);
        if (!Guest && p >= .12 && p <= .78) Block();
        if (s.T >= Sword.Dur) { s.T = -1; s.Cool = .1; }
    }
    /// <summary>The swinging blade knocks bolts out of the air.</summary>
    void Block()
    {
        var p = Player; var f = p.Forward();
        for (int i = Shots.List.Count - 1; i >= 0; i--)
        {
            var s = Shots.List[i]; double dx = s.X - p.X, dy = s.Y - (p.EyeY - .3), dz = s.Z - p.Z, d = M.Hypot(dx, dy, dz);
            if (d > 3.1 || d < 1e-3 || (dx * f.X + dy * f.Y + dz * f.Z) / d < .2) continue;
            Particles.Sparks(s.X, s.Y, s.Z, -f.X, .4, -f.Z, 14);
            Bus.Emit("sword:block", s);
            Shots.Remove(i);
        }
    }
    void Strike()
    {
        var p = Player; var f = p.Forward();
        double fl = M.Hypot(f.X, f.Z); if (fl == 0) fl = 1;
        double fx = f.X / fl, fz = f.Z / fl, tx = p.X + f.X * 1.7, ty = p.EyeY - .35 + f.Y * 1.2, tz = p.Z + f.Z * 1.7; StrikeRivals(fx, fz, tx, ty, tz);
        foreach (var e in Enemies)
        {
            if (!e.Alive || e.Gibbed || e.Exec != null || Blade.Hit.Contains(e)) continue;
            double dx = e.X - p.X, dz = e.Z - p.Z, dist = M.Hypot(dx, dz), by = e.Y + e.LeapY;
            if (dist > 2.9 + e.Radius || dist < 1e-3 || (dx * fx + dz * fz) / dist < .35) continue;
            if (by > p.Y + 2.4 || by + 2.2 * e.Def.Scale < p.Y - .2 || !Physics.HasLOS(p.X, p.EyeY, p.Z, e.X, by + 1, e.Z)) continue;
            // cut the part of the body closest to the blade
            var part = Part.Torso; double bd = double.PositiveInfinity; V3 c = default;
            foreach (var q in Skeleton.Parts)
            {
                if (e[q].Severed) continue;
                var at = e.PartCenter(q); double d = M.Hypot(at.X - tx, at.Y - ty, at.Z - tz);
                if (d < bd) { bd = d; part = q; c = at; }
            }
            var box = Skeleton.Get(e.Def, part); double cy = Math.Cos(e.Yaw), sy = Math.Sin(e.Yaw);
            Blade.Hit.Add(e);
            Bus.Emit("sword:hit", c);
            HitEnemy(e, new PartHit { T = dist, Part = part, Px = c.X, Py = c.Y, Pz = c.Z, Nx = -fx, Nz = -fz, Lx = box.C.X + (-fx * cy + fz * sy) * box.H.X, Ly = box.C.Y, Lz = box.C.Z + (-fx * sy - fz * cy) * box.H.Z }, new V3(fx, 0, fz), 48, WoundKind.Slash);
            if (e.Alive) { e.Stagger = Math.Max(e.Stagger, .45); e.Vx += fx * 4; e.Vz += fz * 4; }
            Hitstop = Math.Max(Hitstop, .04);
        }
        Crates.Slash(fx, fz, Blade.Hit);
    }
}
