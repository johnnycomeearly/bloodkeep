using System;
using System.Collections.Generic;
namespace Bloodkeep;

public sealed class ShatterEvent { public double X, Y, Z, R; }
/// <summary>The scene in which Satan drags you down to hell: how far it is, how red and how dark the screen is, how much it shakes.</summary>
public sealed class HellDrag { public double T, Red, Fade, Shake, FloorY, LandT; public bool Roared, Grabbed, Landed; public Enemy? Satan; public V3 From; public Seat Who = null!; }

/// <summary>Hell: fire on your clothes, lava, falling and thrown rock spikes, Satan's scene and winning the game.</summary>
public sealed partial class World
{
    public readonly List<Stalactite> Spikes; public HellDrag? Scene; public bool Won; bool dragged;
    double spikeCd, winT = double.NaN;

    // ---------- you and the lava ----------
    void Ignite(double secs, double x, double y, double z)
    {
        var p = Player; if (!p.Alive || Dead || Won || Scene != null) return;
        bool was = p.BurnT > .15; p.BurnT = Math.Max(p.BurnT, secs); p.BurnMax = Math.Max(p.BurnMax == 0 ? secs : p.BurnMax, p.BurnT);
        Particles.Fire(x, y, z, 0, 1.8, 0, was ? 6 : 20, 2.1, 1.1);
        Particles.Sparks(x, y, z, 0, 1.4, 0, was ? 5 : 18);
        Bus.Emit("lava:burn", new V3(x, y, z));
        if (!was) Bus.Emit("player:ignite");
        if (Me.ScreamCd <= 0) { Me.ScreamCd = 2.15; Bus.Emit("player:scream"); }
    }
    void TouchLava(V3 at)
    {
        if (!Player.Alive || Dead || Won) return;
        Ignite(4.4, at.X, at.Y + .2, at.Z);
        if (Me.LavaCd > 0) return;
        Me.LavaCd = .48; HurtPlayer(10, at.X, at.Z, 0, "fire");
    }
    /// <summary>Swallowed by a pit: you are back on the last safe spot, hurt, and on fire if it was lava.</summary>
    void Pitfall(PitfallEvent ev)
    {
        var p = Player; if (!p.Alive || Dead || Won) return;
        bool lava = !double.IsNaN(ev.LavaY);
        if (lava)
        {
            Particles.Sparks(ev.FromX, ev.LavaY + .6, ev.FromZ, 0, 1, 0, 40);
            Particles.Fire(ev.FromX, ev.LavaY + .5, ev.FromZ, 0, 2.2, 0, 24, 2.5, 1.4);
            Bus.Emit("lava:burn", new V3(ev.FromX, ev.LavaY, ev.FromZ));
            Ignite(4.5, p.X, p.Y + .7, p.Z);
        }
        if (!InfHealth) p.Health = Math.Max(1, p.Health - 12);
        Bus.Emit("player:hurt", new HurtEvent { Dmg = 12, Kind = lava ? "fire" : "pitfall" });
    }
    void Burn(double dt)
    {
        var p = Player; Me.ScreamCd = Math.Max(0, Me.ScreamCd - dt); Me.LavaCd = Math.Max(0, Me.LavaCd - dt);
        if (p.BurnT <= 0 || !p.Alive) { Me.BurnDmgT = Me.BurnFxT = 0; return; }
        p.BurnT = Math.Max(0, p.BurnT - dt); Me.BurnFxT -= dt;
        if (Me.BurnFxT <= 0)
        {
            Me.BurnFxT = .055;
            double x = p.X + (Rng.Next() - .5) * .65, z = p.Z + (Rng.Next() - .5) * .65;
            Particles.Fire(x, p.Y + .35 + Rng.Next() * 1.1, z, p.Vx * .15, 1.7, p.Vz * .15, 3, 1.45, .65);
            if (Rng.Next() < .45) Particles.Sparks(x, p.Y + .5 + Rng.Next() * .9, z, p.Vx * .12, 1.4, p.Vz * .12, 2);
        }
        Me.BurnDmgT += dt;
        if (Me.BurnDmgT < .55) return;
        Me.BurnDmgT = 0; HurtPlayer(5, p.X, p.Z, 0, "fire");
        if (p.Alive && p.BurnT > 1.35 && Me.ScreamCd <= 0) { Me.ScreamCd = 2.4; Bus.Emit("player:scream"); }
    }
    /// <summary>Any body that touches lava burns, dies and slowly sinks out of sight.</summary>
    void LavaBurns(double dt)
    {
        foreach (var e in Enemies)
        {
            if (e.Removed || e.Pinned != null) continue;
            if (double.IsNaN(e.LavaT))
            {
                double y = Level.LavaSurfaceAt(e.X, e.Z);
                if (double.IsNaN(y) || e.Y + e.LeapY > y + .15) continue;
                e.LavaT = 0; e.LavaY = y; e.Harpooned = false;
                LetGoOf(e);
                KillEnemy(e, "burned", default);
                Particles.Sparks(e.X, y + .3, e.Z, 0, 1, 0, 30);
                Bus.Emit("lava:burn", new V3(e.X, y, e.Z)); Bus.Emit("enemy:pain", e);
            }
            double surf = e.LavaY, scale = e.Def.Scale, was = e.LavaT, drag = Math.Max(0, 1 - 3 * dt); e.LavaT += dt;
            e.LeapY = e.LeapVy = 0; e.Vx *= drag; e.Vz *= drag;
            e.Y = surf - e.LavaT * .55 * Math.Max(1, scale * .6);
            e.BurnFx -= dt;
            if (e.BurnFx <= 0)
            {
                e.BurnFx = .06;
                double h = Math.Max(.2, 2 * scale + (e.Y - surf)), rx = (Rng.Next() - .5) * e.Radius * 2, rz = (Rng.Next() - .5) * e.Radius * 2;
                Particles.Sparks(e.X + rx, surf + .2 + Rng.Next() * h * .8, e.Z + rz, 0, 1.2, 0, 3);
                Particles.Dust(e.X + rx, surf + .4 + Rng.Next() * h, e.Z + rz, 0, 1.6, 0, 1);
            }
            if (e.LavaT > .5 && Math.Floor(was / .45) != Math.Floor(e.LavaT / .45)) Bus.Emit("lava:burn", new V3(e.X, surf, e.Z));
            if (e.Y < surf - 2.4 * scale - .4) e.Removed = true;
        }
    }

    // ---------- rock spikes ----------
    /// <summary>The first spike, hanging or stuck in the floor, on the harpoon's way.</summary>
    Stalactite? FindSpike(Harpoon h, double maxT)
    {
        Stalactite? best = null; double hl = M.Hypot(h.Dx, h.Dz); if (hl < 1e-4) return null;
        foreach (var s in Spikes)
        {
            if (s.State is not (Stalactite.Is.Hanging or Stalactite.Is.InFloor)) continue;
            double t = ((s.X - h.X) * h.Dx + (s.Z - h.Z) * h.Dz) / (hl * hl);
            if (t < 0 || t > maxT) continue;
            double x = h.X + h.Dx * t - s.X, z = h.Z + h.Dz * t - s.Z, y = h.Y + h.Dy * t, tip = s.TipY;
            if (y < tip - .1 || y > s.BaseY + .1) continue;
            double r = s.R * Math.Max(.25, (y - tip) / s.Len) + .22; // thinner towards the tip
            if (x * x + z * z <= r * r) { best = s; maxT = t; }
        }
        return best;
    }
    void GrabSpike(Harpoon h, Stalactite s)
    {
        double top = s.BaseY; h.X = s.X; h.Y = (top + s.TipY) / 2; h.Z = s.Z;
        s.State = Stalactite.Is.OnHarpoon; h.Carry = new Carried { Spike = s, Seed = s.Id };
        Particles.Dust(s.X, top - .1, s.Z, 0, -1, 0, 10); Particles.Dust(s.X, h.Y, s.Z, -h.Dx, .3, -h.Dz, 6);
        Bus.Emit("stalactite:crack", new V3(s.X, top, s.Z));
        h.Phase = Harpoon.Phases.Retracting;
    }
    /// <summary>A flying spike snatched out of the air.</summary>
    void CatchSpike(Harpoon h, Projectile p)
    {
        Shots.List.Remove(p); Bus.Emit("projectile:remove", p);
        p.Spike!.State = Stalactite.Is.OnHarpoon; p.Spike.Holder = null;
        h.X = p.X; h.Y = p.Y; h.Z = p.Z; h.Carry = new Carried { Spike = p.Spike, Seed = p.Id };
        Particles.Dust(p.X, p.Y, p.Z, -h.Dx, .4, -h.Dz, 7); Particles.Sparks(p.X, p.Y, p.Z, -h.Dx, .35, -h.Dz, 5);
        Bus.Emit("stalactite:crack", new V3(p.X, p.Y, p.Z)); Bus.Emit("player:hitconfirm", true);
        h.Phase = Harpoon.Phases.Retracting;
    }
    /// <summary>A spike you hurled runs an enemy through and carries it off to the nearest wall. Satan is only hurt.</summary>
    void SpikeHit(Stalactite s, Enemy e, PartHit hit)
    {
        var h = Hook;
        if (e.Def.Boss) { SpikeThrough(s, e, hit.Px, hit.Py, hit.Pz, h.Dx, h.Dz, true); return; }
        double dy = Math.Abs(h.Dy) < .35 ? 0 : h.Dy, l = M.Hypot(h.Dx, dy, h.Dz); // nearly level throws fly dead flat
        s.State = Stalactite.Is.Flying; s.Tip = new V3(hit.Px, hit.Py, hit.Pz); s.Dir = new V3(h.Dx / l, dy / l, h.Dz / l); s.Flown = s.Dy = 0; s.Body = e;
        KillEnemy(e, "impaled", new V3(h.Dx, 0, h.Dz));
        e.Pinned = s; e.Harpooned = e.Flung = false;
        Particles.Blood(hit.Px, hit.Py, hit.Pz, h.Dx * .6, .6, h.Dz * .6, 26, 5, 2.2);
        Bus.Emit("enemy:splat", e); Bus.Emit("player:hitconfirm", true);
        Hitstop = Math.Max(Hitstop, .05);
    }
    void SpikeThrough(Stalactite s, Enemy e, double x, double y, double z, double dx, double dz, bool yours)
    {
        if (e.Def.Boss)
        {
            e[Part.Torso].Hp -= HarpoonCfg.ThrowDmg * 2; e.HurtFlash = .2; s.State = Stalactite.Is.Broken;
            if (e[Part.Torso].Hp <= 0) KillEnemy(e, "impaled", new V3(dx, 0, dz));
        }
        else
        {
            KillEnemy(e, "impaled", new V3(dx, 0, dz)); e.Vx += dx * 6; e.Vz += dz * 6;
            s.State = Stalactite.Is.InBody; s.Body = e; s.Dir = new V3(dx, 0, dz);
        }
        Particles.Blood(x, y, z, dx * .5, .8, dz * .5, 26, 5, 2.2); Particles.Mist(x, y, z, 0, .8, 0, 5, 2, 1.4);
        Bus.Emit("enemy:splat", e); if (yours) Bus.Emit("player:hitconfirm", true);
        Hitstop = Math.Max(Hitstop, .05);
    }
    void Shatter(Stalactite s, double x, double y, double z) => Bus.Emit("stalactite:shatter", new ShatterEvent { X = x, Y = y, Z = z, R = s.R });
    /// <summary>Whoever holds a spike lets it drop.</summary>
    void DropSpike(Enemy e, double y)
    {
        foreach (var s in Spikes) if (s.State == Stalactite.Is.HeldBySatan && s.Holder == e) s.Fall(e.X, y + 4 + s.Len, e.Z);
    }

    /// <summary>One player and one hanging spike. True once it has come loose.</summary>
    bool UnderSpike(Stalactite s, Seat q)
    {
        var p = q.P; double d = M.Hypot(p.X - s.X, p.Z - s.Z), head = p.Y + 1.85, tip = s.TipY; if (!p.Alive || d > 6) return false;
        if (head > tip && spikeCd <= 0 && d < s.R * Math.Min(1, (head - tip) / s.Len) + .4)
        {
            As(q, () => HurtPlayer(10, s.X, s.Z, 3, "stalactite"));
            p.Vy = Math.Min(p.Vy, -4); spikeCd = .8;
            Particles.Dust(p.X, head, p.Z, 0, -1, 0, 8);
        }
        if (!s.Drops || d >= 2.4 || head >= tip) return false;
        s.State = Stalactite.Is.Cracking; s.T = 0; s.Yours = true;
        Particles.Dust(s.X, s.Top - .2, s.Z, 0, -1, 0, 6);
        Bus.Emit("stalactite:crack", new V3(s.X, s.Top, s.Z));
        return true;
    }
    /// <summary>Hanging spikes hurt when you fly into them; loose ones crack when you walk under them, and fall.</summary>
    void UpdateSpikes(double dt)
    {
        spikeCd = Math.Max(0, spikeCd - dt);
        foreach (var s in Spikes)
        {
            if (s.State >= Stalactite.Is.Broken) continue;
            double tip = s.TipY;
            if (s.State == Stalactite.Is.Hanging)
            {
                foreach (var q in Seats) if (UnderSpike(s, q)) break;
                continue;
            }
            if (s.State == Stalactite.Is.Cracking) { s.T += dt; if (s.T > .6) s.State = Stalactite.Is.Falling; continue; }
            s.Vy -= 24 * dt; s.Dy += s.Vy * dt; tip = s.TipY;
            bool lava = Level.LavaAt(s.X, s.Z), hitYou = false; double floor = lava ? -.3 : Level.FloorAtForY(s.X, s.Z, tip + .6, .6);
            foreach (var q in Seats) if (q.P is { Alive: true } p && M.Hypot(p.X - s.X, p.Z - s.Z) < s.R + .45 && tip < p.Y + 1.85 && tip > p.Y - .3) { hitYou = true; As(q, () => HurtPlayer(20, s.X, s.Z, 2.5, "stalactite")); }
            Enemy? victim = null;
            foreach (var e in Enemies) if (e.Alive && !e.Removed && M.Hypot(e.X - s.X, e.Z - s.Z) < e.Radius + s.R * .6 && tip < e.Y + e.LeapY + 1.9 * e.Def.Scale && tip > e.Y - .2) { victim = e; break; }
            if (victim != null && !hitYou) { SpikeThrough(s, victim, s.X, tip, s.Z, 0, 0, s.Yours); continue; }
            if (!hitYou && tip > floor) continue;
            if (!hitYou && !lava)
            {
                // it stays stuck in the floor, and can be pulled out again
                s.State = Stalactite.Is.InFloor; s.Fy = floor;
                Particles.Dust(s.X, floor + .2, s.Z, 0, 1, 0, 14); Shatter(s, s.X, floor, s.Z);
                continue;
            }
            s.State = Stalactite.Is.Broken; double y = Math.Max(floor, tip);
            Particles.Dust(s.X, y + .2, s.Z, 0, 1, 0, 16);
            if (lava) { Particles.Sparks(s.X, y + .3, s.Z, 0, 1, 0, 24); Bus.Emit("lava:burn", new V3(s.X, y, s.Z)); }
            Shatter(s, s.X, y, s.Z);
        }
    }
    /// <summary>A hurled spike with a body on it flies until it buries itself; the body hangs there from then on.</summary>
    void UpdateSkewers(double dt)
    {
        foreach (var s in Spikes)
        {
            if (s.State is not (Stalactite.Is.Flying or Stalactite.Is.Buried)) continue;
            var e = s.Body!; var d = s.Dir;
            if (s.State == Stalactite.Is.Flying)
            {
                double step = 34 * dt; var t = s.Tip;
                if (Physics.Raycast(t.X, t.Y, t.Z, d.X, d.Y, d.Z, step + .15, out var r))
                {
                    s.State = Stalactite.Is.Buried; s.Tip = new V3(r.X + d.X * .3, r.Y + d.Y * .3, r.Z + d.Z * .3); s.InGround = r.Kind == Surface.Floor;
                    Particles.Dust(r.X, r.Y, r.Z, r.Nx, r.Ny, r.Nz, 14); Particles.Sparks(r.X, r.Y, r.Z, r.Nx, r.Ny, r.Nz, 8);
                    Particles.Blood(r.X - d.X * .5, r.Y - d.Y * .5, r.Z - d.Z * .5, r.Nx, .4, r.Nz, 20, 3, 1.6);
                    if (r.Kind == Surface.Wall) Bus.Emit("blood:wallsplat", new SplatEvent { X = r.X, Y = r.Y, Z = r.Z, Nx = r.Nx, Nz = r.Nz, Size = 1.6 });
                    Shatter(s, r.X, r.Y, r.Z); Hitstop = Math.Max(Hitstop, .04);
                }
                else
                {
                    s.Tip = t = new V3(t.X + d.X * step, t.Y + d.Y * step, t.Z + d.Z * step); s.Flown += step;
                    if (s.Flown > 150) { s.Fall(t.X, t.Y + s.Len, t.Z); e.Pinned = null; continue; }
                }
            }
            if (e.Removed) continue;
            double back = e.Radius + .35, x = s.Tip.X - d.X * back, y = s.Tip.Y - d.Y * back, z = s.Tip.Z - d.Z * back;
            if (s.State == Stalactite.Is.Buried) { e.ImpaleT += dt; ImpaleBleed(e, x, y - .1, z, dt); }
            e.X = x; e.Z = z; e.Vx = e.Vz = e.LeapY = e.LeapVy = 0; e.Yaw = Math.Atan2(d.X, d.Z);
            if (s.State == Stalactite.Is.Buried && s.InGround) { e.Y = Level.FloorAtForY(x, z, y + .5, .6); e.Pitch = -1.5; }
            else { e.Y = Math.Max(y - 1.05 * e.Def.Scale, Level.FloorAtForY(x, z, y, .6)); e.Pitch = 0; }
        }
    }
    void BleedStaked(double dt)
    {
        foreach (var s in Spikes)
        {
            if (s.State != Stalactite.Is.InBody || s.Body is not { Removed: false } e) continue;
            e.ImpaleT += dt; ImpaleBleed(e, e.X, e.Y + .5 * e.Def.Scale, e.Z, dt);
        }
    }
    /// <summary>A gush at first, then a steady run of drips. Only drawn near you.</summary>
    void ImpaleBleed(Enemy e, double x, double y, double z, double dt)
    {
        if (Online ? !Array.Exists(Seats, s => Math.Abs(s.P.X - x) + Math.Abs(s.P.Z - z) <= 60) : Math.Abs(Player.X - x) + Math.Abs(Player.Z - z) > 60) return;
        double k = Math.Exp(-e.ImpaleT * .5);
        if (Loose() < dt * (3 + 12 * k)) Particles.Blood(x + (Loose() - .5) * .2, y, z + (Loose() - .5) * .2, 0, -.2, 0, 2 + (e.ImpaleT < 2 ? 2 : 0), 1 + k * 1.5, .5);
    }

    // ---------- winning ----------
    void BossDefeated(Enemy e)
    {
        if (!double.IsNaN(winT)) return;
        winT = 3.2; Bus.Emit("enemy:roar", e); Bus.Emit("boss:dead", e);
        Hitstop = Math.Max(Hitstop, .12);
    }
    void UpdateWin(double dt)
    {
        if (double.IsNaN(winT) || Dead || Won) return;
        if (Boss is { } b && Loose() < dt * 9) Particles.Sparks(b.X + (Loose() - .5) * 5, b.Y + Loose() * 3, b.Z + (Loose() - .5) * 5, 0, 1, 0, 10);
        winT -= dt;
        if (winT > 0 || !AnyAlive) return;
        winT = double.NaN; Won = true; Bus.Emit("game:won");
    }

    // ---------- Satan drags you down ----------
    const double GrabReach = 3.1, GrabHeight = 3;
    /// <summary>Close to God's throne a huge Satan comes up through the floor.</summary>
    void CheckThrone()
    {
        if (!Level.IsHeaven || Scene != null || dragged || !AnyAlive || Dead) return;
        Seat? who = null; double best = 11; foreach (var q in Seats) if (q.P.Alive && M.Hypot(q.P.X - Level.Throne.X, q.P.Z - Level.Throne.Z) is var far && far < best) { best = far; who = q; }
        if (who == null) return;
        var p = who.P; double dx = Level.Throne.X - p.X, dz = Level.Throne.Z - p.Z, d = M.Hypot(dx, dz);
        if (d == 0) d = 1;
        double x = p.X + dx / d * 6.5, z = p.Z + dz / d * 6.5;
        var s = new Enemy(Enemies.Count + 1000, EnemyDef.All["satan"], x, z, M.YawToward(p.X - x, p.Z - z)) { Y = p.Y - 12, Actor = true };
        Enemies.Add(s); Bus.Emit("enemy:spawn", s);
        Scene = new HellDrag { Who = who, Satan = s, FloorY = p.Y }; Bus.Emit("cutscene:start");
    }
    static double Smooth(double a, double b, double x) { double k = M.Clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }
    void UpdateScene(double dt)
    {
        if (Scene is not { } c) return;
        var p = c.Who.P; double was = c.T, t = c.T += dt;
        if (c.Landed)
        {
            // you drop into hell out of the dark
            t -= c.LandT;
            c.Shake = Math.Max(0, .5 - t * .4); c.Fade = 1 - Smooth(.3, 2.2, t); c.Red = .9 * (1 - Smooth(.5, 3, t));
            Each(() => Player.Update(dt, default));
            if (t > 2.4) { Scene = null; Bus.Emit("cutscene:end"); }
            return;
        }
        var s = c.Satan!;
        void LookAt(double x, double y, double z) { double dx = x - p.X, dz = z - p.Z, d = M.Hypot(dx, dz); p.Yaw = Math.Atan2(-dx, -dz); p.Pitch = Math.Atan2(y - p.EyeY, d == 0 ? .01 : d); }
        // the floor shakes, all turns red, fire bursts up and he rises out of the ground
        c.Red = Smooth(0, 1.2, t) * .6; c.Shake = .55; s.Y = c.FloorY - 12 * (1 - Smooth(.2, 2, t));
        if (t > .2 && Math.Floor(t * 8) != Math.Floor(was * 8))
        {
            for (int k = 0; k < 3; k++) { double a = Loose() * Math.PI * 2, r = 2 + Loose() * 4; Particles.Sparks(s.X + Math.Cos(a) * r, c.FloorY + .2, s.Z + Math.Sin(a) * r, 0, 1, 0, 12); }
            Bus.Emit("cutscene:fire", new V3(s.X, c.FloorY, s.Z));
        }
        if (!c.Roared && t > 1.2) { c.Roared = true; Bus.Emit("enemy:roar", s); }
        double headY = s.Y + 7.6;
        // he leans in and seizes you in both hands
        s.Yaw = M.YawToward(p.X - s.X, p.Z - s.Z);
        if (t > 1.8) { s.AttackKind = "grab"; s.AttackT = .5; }
        if (t > 2.1 && !c.Grabbed) { c.Grabbed = true; c.From = new V3(p.X, p.Y, p.Z); As(c.Who, () => Bus.Emit("player:hurt", new HurtEvent { Dmg = 40, Kind = "scene" })); }
        double fx = -Math.Sin(s.Yaw), fz = -Math.Cos(s.Yaw), hx = s.X + fx * GrabReach, hz = s.Z + fz * GrabReach, sink = Smooth(2.6, 4.2, t);
        s.Y = Math.Min(s.Y, c.FloorY - sink * 13);
        if (c.Grabbed)
        {
            // lifted into his grip, struggling, and dragged down through the floor
            double k = Smooth(2.1, 2.55, t);
            p.X = c.From.X + (hx - c.From.X) * k; p.Z = c.From.Z + (hz - c.From.Z) * k; p.Y = c.From.Y + (s.Y + GrabHeight - c.From.Y) * k + Math.Sin(t * 17) * .05 * k;
        }
        c.Fade = Smooth(2.9, 4.1, t); c.Red = Math.Max(c.Red, .6 + sink * .3);
        if (c.Grabbed) LookAt(s.X + fx * 1.2, s.Y + 5, s.Z + fz * 1.2); else LookAt(s.X, Math.Max(headY, p.EyeY + .5), s.Z);
        // the other player can only watch
        var other = Coop && !Seats[1 - c.Who.Id].Away ? Seats[1 - c.Who.Id].P : null;
        if (other is { Alive: true })
        {
            double ox = s.X - other.X, oz = s.Z - other.Z, od = M.Hypot(ox, oz), turn = Math.Min(1, dt * 6);
            other.Yaw += M.AngleDiff(other.Yaw, Math.Atan2(-ox, -oz)) * turn; other.Pitch += (Math.Atan2(Math.Max(s.Y + 4.5, other.EyeY) - other.EyeY, od == 0 ? .01 : od) - other.Pitch) * turn;
        }
        if (t <= 4.3) return;
        var at = Level.Stages[5].Start; (p.X, p.Y, p.Z) = (at.X, Level.FloorAt(at.X, at.Z) + 4, at.Z); p.Vy = -6; p.OnGround = false;
        if (other != null) { PlaceNear(other, p); other.Y = p.Y; other.Vy = -6; other.OnGround = false; }
        s.Alive = false; s.Removed = c.Landed = dragged = true; c.LandT = t;
    }
}
