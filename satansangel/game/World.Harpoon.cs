using System;
namespace Bloodkeep;

public static class HarpoonCfg
{
    public const double Speed = 58, RetractSpeed = 64, PullSpeed = 18, MaxRange = 42, StopDist = 1.38, SlowMoScale = .35, ExecScale = .45, SlowMoMax = 3, SlowMoIn = 20, SlowMoOut = 6,
        Dmg = 8, StunDur = 3.4, Kick = .042, FlingSpeed = 26, FlingUpVy = 10.5, SplatMinSpeed = 11, TetherSpring = 55, TetherDamp = 9, TetherMaxSpeed = 46, DropSplatHeight = 6, GiantHeadAt = .3, ThrowDmg = 30, ImpactHeal = 10;
}
/// <summary>A torn-off limb or head, or a rock spike, held on the spear.</summary>
public sealed class Carried { public Part Part; public string Type = ""; public double Seed, Dmg; public Stalactite? Spike; }
public sealed class Harpoon
{
    public enum Phases { Idle, Aiming, Flying, Pulling, Retracting }
    public Phases Phase; public double X, Y, Z, Dx, Dy, Dz = -1, Traveled, Recoil, ReelSpin, ReelTick, Cooldown, CooldownMax = .55;
    public Enemy? Target; public Part TargetPart = Part.Torso; public Carried? Carry, Thrown; public Crate? Reel;
    public bool Reeling, FlingHold, AimLock;
    // the rope while an enemy hangs on it
    public Enemy? TetherFor; public double Angle, Omega, Len, Time, Vx, Vz, BodyY, BodyVy, Rope;
    public const int RopeN = 22; public readonly V3[] Pts = new V3[RopeN]; public readonly V3[] Prev = new V3[RopeN], Free = new V3[RopeN]; public bool RopeOn;
}

/// <summary>The harpoon: hook an enemy, reel it in, swing it about, throw it, or tear a limb off and throw that.</summary>
public sealed partial class World
{
    public double TimeScale = 1; public bool InfSlow; public double SlowMo => Me.Slow;
    void UpdateSlowMo(double dt, PlayerInput inp)
    {
        var s = Me; s.SlowT = inp.SlowMo && !InfSlow ? s.SlowT + dt : 0;
        bool want = Player.Alive && !Dead && (Exec != null || inp.SlowMo && s.SlowT < HarpoonCfg.SlowMoMax || Hook.FlingHold && !inp.HarpoonPad);
        if (want && !s.Slowing) Bus.Emit("world:slowmo"); s.Slowing = want;
        if (want) TimeScale += ((Exec != null ? HarpoonCfg.ExecScale : HarpoonCfg.SlowMoScale) - TimeScale) * Math.Min(1, dt * HarpoonCfg.SlowMoIn);
        else { TimeScale += (1 - TimeScale) * Math.Min(1, dt * HarpoonCfg.SlowMoOut); if (TimeScale >= .995) TimeScale = 1; }
        s.Scale = TimeScale; s.Slow = M.Clamp((1 - TimeScale) / .72, 0, 1);
    }
    void HarpoonInput(PlayerInput inp)
    {
        var h = Hook; bool can = !Dead && Player.Alive && Player.HasArmR && !(Match != null && Won), held = can && inp.Harpoon, pressed = held && !Me.HookHeld;
        Me.HookHeld = held;
        if (!held) h.Reeling = false;
        if (!can) { h.FlingHold = false; if (h.Phase == Harpoon.Phases.Aiming) h.Phase = Harpoon.Phases.Idle; return; }
        if (Match != null && inp.LetGo)
        {
            if (h.Phase == Harpoon.Phases.Aiming) h.Phase = Harpoon.Phases.Idle; else if (h.Phase == Harpoon.Phases.Pulling) ReleaseTether(); else if (h.Phase == Harpoon.Phases.Flying) h.Phase = Harpoon.Phases.Retracting;
        }
        // in a match: hold to aim, let go to shoot
        else if (Match != null && pressed && h.Phase == Harpoon.Phases.Idle && h.Cooldown <= 0) { h.Phase = Harpoon.Phases.Aiming; Bus.Emit("harpoon:draw"); }
        else if (Match != null && h.Phase == Harpoon.Phases.Aiming) { if (!held) FireHarpoon(); }
        else if (pressed)
        {
            if (h.Phase == Harpoon.Phases.Idle) { if (Match == null) FireHarpoon(); }
            else if (h.Phase == Harpoon.Phases.Pulling) { if (ReeledIn()) h.FlingHold = true; else h.Reeling = true; }
        }
        if (h.FlingHold)
        {
            if (!ReeledIn()) h.FlingHold = false;
            else if (!held) { h.FlingHold = false; FlingReeled(); }
        }
        if (!inp.LetGo || Match != null) return;
        if (h.Phase == Harpoon.Phases.Pulling) ReleaseTether(); else if (h.Phase == Harpoon.Phases.Flying) h.Phase = Harpoon.Phases.Retracting;
    }
    /// <summary>Tip of the launcher, pulled back when a wall is in the way.</summary>
    V3 Muzzle(double reach)
    {
        var p = Player; var f = p.Forward(); double oy = p.EyeY - .1;
        double dx = f.X * reach + Math.Cos(p.Yaw) * .2, dy = -.11 + f.Y * reach, dz = f.Z * reach - Math.Sin(p.Yaw) * .2, len = M.Hypot(dx, dy, dz), k = 1;
        if (len == 0) len = 1;
        if (Physics.Raycast(p.X, oy, p.Z, dx / len, dy / len, dz / len, len + .1, out var hit) && hit.T < len + .08) k = Math.Max(0, hit.T - .1) / len;
        return new V3(p.X + dx * k, oy + dy * k, p.Z + dz * k);
    }
    bool EnemyOnRay(double ox, double oy, double oz, double dx, double dy, double dz, double maxT, out Enemy? who, out PartHit best)
    {
        who = null; best = default;
        foreach (var e in Enemies)
        {
            if (!e.Alive || e.Gibbed || M.Hypot(e.X - ox, e.Z - oz) > maxT + 2.5) continue;
            if (e.Raycast(ox, oy, oz, dx, dy, dz, maxT, out var h) && (who == null || h.T < best.T)) { best = h; who = e; }
        }
        return who != null;
    }
    public void ReleaseHarpoon()
    {
        var h = Hook;
        h.Thrown = null; h.TetherFor = null; h.Reeling = false;
        if (h.Target != null) { h.Target.Harpooned = false; h.Target = null; }
        if (h.Reel is { } r) { h.Reel = null; r.Harpooned = false; r.Tilt = 0; if (!r.Removed) r.Y = Level.FloorAtForY(r.X, r.Z, r.Y + .5, 1.5); }
        h.Phase = Harpoon.Phases.Idle; h.Traveled = 0;
    }
    void FireHarpoon()
    {
        var p = Player; var h = Hook; var f = p.Forward(); double ox = p.X, oy = p.EyeY, oz = p.Z; p.Protect = 0;
        double aim = Physics.Raycast(ox, oy, oz, f.X, f.Y, f.Z, HarpoonCfg.MaxRange, out var wall) ? wall.T : HarpoonCfg.MaxRange;
        bool direct = RivalOnRay(ox, oy, oz, f.X, f.Y, f.Z, aim, AimPad, out _, out var body); if (direct) aim = body.T;
        if (EnemyOnRay(ox, oy, oz, f.X, f.Y, f.Z, aim, out _, out var eh) && eh.T < aim) aim = eh.T;
        if (Crates.Raycast(ox, oy, oz, f.X, f.Y, f.Z, aim, .14, out var ch)) aim = ch.T;
        var at = new V3(ox + f.X * Math.Max(1.8, aim), oy + f.Y * Math.Max(1.8, aim), oz + f.Z * Math.Max(1.8, aim));
        if (!direct && Assist(Math.Min(aim, HarpoonCfg.MaxRange), out var to, out double far)) { far = Math.Max(1.8, far); double B(double from, double dir, double want) { double raw = from + dir * far; return raw + (want - raw) * .78; } at = new V3(B(ox, f.X, to.X), B(oy, f.Y, to.Y), B(oz, f.Z, to.Z)); }
        var m = Muzzle(.68); h.X = m.X; h.Y = m.Y; h.Z = m.Z;
        double dx = at.X - h.X, dy = at.Y - h.Y, dz = at.Z - h.Z, len = M.Hypot(dx, dy, dz);
        if (len == 0) len = 1;
        h.Dx = dx / len; h.Dy = dy / len; h.Dz = dz / len;
        h.Phase = Harpoon.Phases.Flying; h.Traveled = 0; h.Target = null; h.TargetPart = Part.Torso; h.Recoil = 1; h.ReelTick = h.Cooldown = 0;
        h.Thrown = h.Carry; h.Carry = null; // a held limb is hurled instead of hooking
        if (h.Thrown != null) Bus.Emit("harpoon:throw", h);
        p.KickPitch += HarpoonCfg.Kick;
        Bus.Emit("harpoon:fire", h);
    }
    void UpdateAimLock()
    {
        var h = Hook; var p = Player; h.AimLock = false;
        if (Dead || Match != null && Won || !p.Alive || h.Phase is not (Harpoon.Phases.Idle or Harpoon.Phases.Aiming)) return;
        var f = p.Forward(); double max = Physics.Raycast(p.X, p.EyeY, p.Z, f.X, f.Y, f.Z, HarpoonCfg.MaxRange, out var wall) ? wall.T : HarpoonCfg.MaxRange;
        h.AimLock = EnemyOnRay(p.X, p.EyeY, p.Z, f.X, f.Y, f.Z, max, out _, out _) || h.Carry == null && Crates.Raycast(p.X, p.EyeY, p.Z, f.X, f.Y, f.Z, max, .14, out _);
        if (Match != null && !h.AimLock) h.AimLock = RivalOnRay(p.X, p.EyeY, p.Z, f.X, f.Y, f.Z, max, AimPad, out _, out _) || Assist(max, out _, out _) || h.Carry == null && (GroundLimb(p.X, p.EyeY, p.Z, f.X, f.Y, f.Z, max) != null || Passing(p.X, p.EyeY, p.Z, f.X, f.Y, f.Z, max, 1.55) != null);
    }

    void UpdateHarpoon(double dt, double real)
    {
        var h = Hook; var p = Player; bool waiting = h.Cooldown > 0; h.Cooldown = Math.Max(0, h.Cooldown - real);
        h.Recoil = Math.Max(0, h.Recoil - dt * 5.2);
        if (h.Phase is Harpoon.Phases.Idle or Harpoon.Phases.Aiming) { if (waiting && h.Cooldown <= 0) Bus.Emit("harpoon:ready"); return; }
        if (!p.Alive || !p.HasArmR) { ReleaseHarpoon(); return; }
        if (h.Phase == Harpoon.Phases.Flying) { Fly(h, dt); return; }
        if (h.Phase == Harpoon.Phases.Pulling) { Pull(h, dt); return; }
        // coming back
        h.ReelSpin += dt * 32;
        if (h.Thrown != null) DropThrown(h.X, h.Y, h.Z, -h.Dx, 0, -h.Dz);
        var m = Muzzle(.56); double rx = m.X - h.X, ry = m.Y - h.Y, rz = m.Z - h.Z, dist = M.Hypot(rx, ry, rz), step = HarpoonCfg.RetractSpeed * (h.Reel != null ? .65 : 1) * dt;
        if (dist <= step + .35)
        {
            if (h.Reel is { } c) { h.Reel = null; CollectCrate(c); }
            h.Phase = Harpoon.Phases.Idle;
            if (h.Cooldown <= 0) Bus.Emit("harpoon:ready");
            return;
        }
        h.X += rx / dist * step; h.Y += ry / dist * step; h.Z += rz / dist * step;
        if (h.Reel is { } r)
        {
            if (r.Removed) h.Reel = null;
            else { r.X = h.X; r.Y = h.Y - r.Mid; r.Z = h.Z; r.Rot += dt * 9; r.Tilt += dt * 7; }
        }
    }
    void CollectCrate(Crate c)
    {
        if (c.Removed) return;
        var f = Player.Forward(); c.Harpooned = false;
        c.X = Player.X + f.X * .9; c.Y = Player.EyeY - .45; c.Z = Player.Z + f.Z * .9;
        Crates.Break(c, new V3(-f.X * .4, .45, -f.Z * .4), true);
    }

    void Fly(Harpoon h, double dt)
    {
        double step = HarpoonCfg.Speed * dt; bool blocked = Physics.Raycast(h.X, h.Y, h.Z, h.Dx, h.Dy, h.Dz, step, out var wall);
        double max = blocked ? wall.T : step;
        EnemyOnRay(h.X, h.Y, h.Z, h.Dx, h.Dy, h.Dz, max, out var e, out var hit);
        double near = e != null ? hit.T : max;
        if (RivalOnRay(h.X, h.Y, h.Z, h.Dx, h.Dy, h.Dz, max, AimPad, out var rival, out var struck) && (e == null || struck.T < hit.T)) { HookRival(h, rival!, struck); return; }
        if (h.Thrown == null && h.Carry == null && FindSpike(h, near + .3) is { } spike) { GrabSpike(h, spike); return; }
        if (h.Thrown == null && h.Carry == null && GroundHead(h, near) is { } head)
        {
            // a giant's head lying about can be picked up and thrown
            Gibs.Take(head); h.X = head.X; h.Y = head.Y; h.Z = head.Z;
            h.Carry = new Carried { Part = Part.Head, Type = head.Type, Seed = head.Id * .31, Dmg = .55 };
            Particles.Blood(head.X, head.Y, head.Z, -h.Dx * .4, .6, -h.Dz * .4, 8, 3.4, 1.4);
            h.Phase = Harpoon.Phases.Retracting;
            return;
        }
        if (h.Thrown == null && h.Carry == null && GroundLimb(h.X, h.Y, h.Z, h.Dx, h.Dy, h.Dz, near) is { } limb) { GrabLimb(h, limb); return; }
        if (h.Thrown == null && h.Carry == null && h.Reel == null && Catch(h, near + .35) is { } flying)
        {
            if (flying.Spike != null) { CatchSpike(h, flying); return; }
            // snatched a thrown crate out of the air
            var c = Crates.Spawn(flying.Kind == "barrel", flying.X, flying.Z, flying.Y); c.Caught = true;
            Shots.List.Remove(flying); Bus.Emit("projectile:remove", flying);
            Grab(h, c, flying.X, flying.Y, flying.Z);
            return;
        }
        if (Crates.Raycast(h.X, h.Y, h.Z, h.Dx, h.Dy, h.Dz, near, .18, out var ch))
        {
            if (h.Thrown != null) Crates.Break(ch.C, new V3(h.Dx, h.Dy, h.Dz), true);
            else if (h.Carry == null && h.Reel == null)
            {
                Grab(h, ch.C, ch.Px, ch.Py, ch.Pz);
                return;
            }
        }
        if (e != null)
        {
            h.X = hit.Px; h.Y = hit.Py; h.Z = hit.Pz;
            var body = e[Part.Torso];
            if (h.Thrown == null && hit.Part == Part.Head && e.Def.Giant && body.Hp > body.Max * HarpoonCfg.GiantHeadAt) hit.Part = Part.Torso; // giants keep their head until they are badly hurt
            if (h.Thrown != null) { ThrowHit(e, hit); return; }
            if (hit.Part != Part.Torso) { TearOff(h, e, hit.Part); return; }
            if (e.Def.Giant)
            {
                // too heavy to reel in: the hook tears into it and comes straight back
                body.Hp -= HarpoonCfg.Dmg * 2; e.Flinch = .25; e.HurtFlash = .2;
                Particles.Blood(h.X, h.Y, h.Z, -h.Dx * .5, .45, -h.Dz * .5, 14, 4.2, 1.6);
                Bus.Emit("player:hitconfirm", true);
                if (body.Hp <= 0) KillEnemy(e, "harpoon", new V3(h.Dx, 0, h.Dz));
                h.Phase = Harpoon.Phases.Retracting;
                return;
            }
            h.Phase = Harpoon.Phases.Pulling; h.TetherFor = null; h.Target = e; h.TargetPart = hit.Part;
            e.Harpooned = e.Stunned = true; e.HarpoonedT = e.Stagger = e.ParriedT = HarpoonCfg.StunDur;
            e.AttackKind = null; e.Flinch = .25; e.HurtFlash = .18;
            e[Part.Torso].Hp = Math.Max(10, e[Part.Torso].Hp - HarpoonCfg.Dmg);
            Particles.Blood(h.X, h.Y, h.Z, -h.Dx * .5, .45, -h.Dz * .5, 10, 4.2, 1.6);
            Particles.Sparks(h.X, h.Y, h.Z, -h.Dx, .35, -h.Dz, 6);
            Bus.Emit("player:hitconfirm", true); Bus.Emit("harpoon:hook", h);
            return;
        }
        if (blocked)
        {
            h.X = wall.X; h.Y = wall.Y; h.Z = wall.Z;
            Particles.Sparks(wall.X, wall.Y, wall.Z, wall.Nx, wall.Ny, wall.Nz, 10);
            Particles.Dust(wall.X, wall.Y, wall.Z, wall.Nx, wall.Ny, wall.Nz, 3);
            DropThrown(wall.X, wall.Y, wall.Z, wall.Nx, wall.Ny, wall.Nz);
            Bus.Emit("harpoon:wall", h);
            h.Phase = Harpoon.Phases.Retracting;
            return;
        }
        h.X += h.Dx * step; h.Y += h.Dy * step; h.Z += h.Dz * step; h.Traveled += step;
        if (h.Traveled >= HarpoonCfg.MaxRange) { DropThrown(h.X, h.Y, h.Z, -h.Dx, 0, -h.Dz); h.Phase = Harpoon.Phases.Retracting; }
    }
    void Grab(Harpoon h, Crate c, double x, double y, double z)
    {
        Bloodkeep.Crates.Free(c);
        h.X = c.X = x; h.Y = y; c.Y = y - c.Mid; h.Z = c.Z = z; c.Harpooned = true; c.Tilt = 0; h.Reel = c;
        Particles.Dust(x, y, z, -h.Dx, .4, -h.Dz, 5); Particles.Sparks(x, y, z, -h.Dx, .35, -h.Dz, 4);
        Bus.Emit("prop:grab", h); Bus.Emit("player:hitconfirm", false);
        h.Phase = Harpoon.Phases.Retracting;
    }
    /// <summary>A crate or rock spike flying past close to the hook (slow motion makes it easier to catch).</summary>
    Projectile? Catch(Harpoon h, double maxT) => Passing(h.X, h.Y, h.Z, h.Dx, h.Dy, h.Dz, maxT, TimeScale < .85 || SlowMo > .15 ? 1.7 : 1.25);
    Projectile? Passing(double ox, double oy, double oz, double dx, double dy, double dz, double maxT, double reach)
    {
        Projectile? best = null;
        foreach (var p in Shots.List)
        {
            double x = p.X - ox, y = p.Y - oy, z = p.Z - oz, along = x * dx + y * dy + z * dz;
            if (!p.Box && p.Spike == null || along < -.35 || along > maxT + reach) continue;
            double t = Math.Max(0, Math.Min(maxT, along));
            if (M.Hypot(x - dx * t, y - dy * t, z - dz * t) <= reach && t < maxT) { maxT = t; best = p; }
        }
        return best;
    }
    Gib? GroundHead(Harpoon h, double maxT)
    {
        Gib? best = null;
        foreach (var g in Gibs.Bodies)
        {
            if (g.Part != Part.Head || g.Armor || g.Type == "player" || !EnemyDef.All[g.Type].Giant) continue;
            double x = g.X - h.X, y = g.Y - h.Y, z = g.Z - h.Z, t = x * h.Dx + y * h.Dy + z * h.Dz, r = g.Radius + .3;
            if (t < 0 || t > maxT) continue;
            x -= h.Dx * t; y -= h.Dy * t; z -= h.Dz * t;
            if (x * x + y * y + z * z > r * r) continue;
            best = g; maxT = t;
        }
        return best;
    }
    /// <summary>A hooked arm, leg or head comes straight off and is reeled back on the spear.</summary>
    void TearOff(Harpoon h, Enemy e, Part part)
    {
        var dir = new V3(-h.Dx, .2, -h.Dz); var ps = e[part];
        double worn = M.Clamp(1 - ps.Hp / ps.Max, 0, 1);
        Wear(e, part, 99999, out _, out bool broke); if (broke) BreakArmor(e, part, dir);
        ps.Severed = true;
        SeverPart(e, part, dir, true);
        if (part is Part.ArmL or Part.ArmR) { Player.Shells = PlayerCfg.MaxShells; Bus.Emit("hud:message", "Arm torn off! Shotgun fully loaded."); }
        if (part == Part.Head) KillEnemy(e, "decapitated", dir);
        h.Carry = new Carried { Part = part, Type = e.Def.Type, Seed = e.Id * .137 + (int)part * .31, Dmg = worn };
        e.Flinch = .25; e.HurtFlash = .2;
        Bus.Emit("player:hitconfirm", true);
        h.Phase = Harpoon.Phases.Retracting;
    }

    /// <summary>Highest floor under a body (its middle and four points around it).</summary>
    double SupportUnder(double x, double z, double y, double r, double step)
    {
        double best = Level.FloorAtForY(x, z, y, step);
        for (int i = 0; i < 4; i++)
        {
            double a = i * Math.PI / 2 + Math.PI / 4, sx = x + Math.Cos(a) * r, sz = z + Math.Sin(a) * r;
            if (!Level.IsSolidAt(sx, sz)) best = Math.Max(best, Level.FloorAtForY(sx, sz, y, step));
        }
        return best;
    }
    Enemy? Blocker(Enemy self, double x, double z)
    {
        foreach (var o in Enemies)
        {
            if (o == self || !o.Alive || Math.Abs(o.Y - self.Y) > 2.2) continue;
            double min = (self.Radius + o.Radius) * .96, dx = x - o.X, dz = z - o.Z;
            if (dx * dx + dz * dz < min * min) return o;
        }
        return null;
    }

    void Pull(Harpoon h, double dt)
    {
        var p = Player; var t = h.Target;
        if (t == null || !t.Alive || t.Gibbed) { h.Target = null; h.Phase = Harpoon.Phases.Retracting; return; }
        h.ReelSpin += dt * 26; h.ReelTick -= dt;
        if (h.ReelTick <= 0) { h.ReelTick = .085; Bus.Emit("harpoon:reel", h); }
        double handY = p.Y + 1.2;
        if (h.TetherFor != t)
        {
            h.TetherFor = t; h.Angle = Math.Atan2(t.Z - p.Z, t.X - p.X); h.Omega = h.Time = h.Vx = h.Vz = h.BodyVy = 0;
            h.Len = M.Hypot(t.X - p.X, t.Z - p.Z); h.BodyY = t.Y + t.LeapY; h.Rope = Math.Max(h.Len, M.Hypot(h.Len, h.BodyY + 1 - handY));
        }
        h.Time += dt;
        double hold = t.Radius + HarpoonCfg.StopDist + .45, sr = t.Radius * .8;
        if (h.Reeling) h.Rope = Math.Max(hold, h.Rope - HarpoonCfg.PullSpeed * dt);
        // on a floor the rope holds the body out at rope length; off a ledge it hangs like a pendulum
        double under = SupportUnder(t.X, t.Z, h.BodyY + .3, sr, 1.4);
        h.Len = h.BodyY > under + .05 ? Math.Min(h.Rope, M.Hypot(t.X - p.X, t.Z - p.Z)) : h.Rope;
        double dAng = Math.Atan2(-Math.Cos(p.Yaw), -Math.Sin(p.Yaw)) - h.Angle; dAng = Math.Atan2(Math.Sin(dAng), Math.Cos(dAng));
        h.Omega = M.Clamp(h.Omega + (HarpoonCfg.TetherSpring * dAng - HarpoonCfg.TetherDamp * h.Omega) * dt, -16, 16);
        h.Angle += h.Omega * dt;
        double mx = p.X + Math.Cos(h.Angle) * h.Len - t.X, mz = p.Z + Math.Sin(h.Angle) * h.Len - t.Z, len = M.Hypot(mx, mz), max = HarpoonCfg.TetherMaxSpeed * dt, step = Math.Min(len, max);
        if (len > max) { mx *= max / len; mz *= max / len; }
        double speed = dt > 0 ? step / dt : 0, px = t.X, pz = t.Z;
        if (step > 1e-4)
        {
            bool wallHit = Physics.Raycast(t.X, h.BodyY + 1, t.Z, mx / step, 0, mz / step, step + t.Radius + .12, out var ray);
            bool armed = h.Time > .12 && speed >= (h.BodyY > under + .3 ? 7 : 2.5), slam = false; double nx = 0, nz = 0, sx = t.X, sz = t.Z; Enemy? other = null;
            if (armed && wallHit && ray.Kind == Surface.Wall) { slam = true; nx = ray.Nx; nz = ray.Nz; sx = ray.X; sz = ray.Z; }
            else if (armed && Blocker(t, t.X + mx, t.Z + mz) is { } o)
            {
                double bx = t.X - o.X, bz = t.Z - o.Z, bl = M.Hypot(bx, bz); if (bl == 0) bl = 1;
                slam = true; other = o; nx = bx / bl; nz = bz / bl;
            }
            var next = Physics.MoveCircle(t.X, t.Z, mx, mz, t.Radius, h.BodyY, 1.4, false);
            if (!slam && armed && M.Hypot(next.X - t.X, next.Z - t.Z) < step * .45) { double bl = M.Hypot(mx, mz); if (bl == 0) bl = 1; slam = true; nx = -mx / bl; nz = -mz / bl; }
            if (slam)
            {
                if (other == null) { t.X = sx + nx * (t.Radius + .05); t.Z = sz + nz * (t.Radius + .05); }
                t.Harpooned = false; h.Target = h.TetherFor = null; h.Phase = Harpoon.Phases.Retracting;
                if (other != null) Collide(t, other, speed);
                Splat(t, true, nx, 0, nz, speed);
                return;
            }
            (t.X, t.Z) = next;
        }
        h.Vx = dt > 0 ? (t.X - px) / dt : 0; h.Vz = dt > 0 ? (t.Z - pz) / dt : 0;
        double support = SupportUnder(t.X, t.Z, h.BodyY + .3, sr, 1.4), y = h.BodyY;
        if (y <= support + .02) { y = support - y > .12 ? y + Math.Min(support - y, 7 * dt) : support; h.BodyVy = 0; }
        else { h.BodyVy -= 24 * dt; y = Math.Max(support, y + h.BodyVy * dt); if (y <= support) h.BodyVy = 0; }
        // rope pulled tight: the body is held on the rope's reach, so falling becomes swinging
        double rx = t.X - p.X, rz = t.Z - p.Z, rl = M.Hypot(rx, y + 1 - handY, rz);
        if (rl > h.Rope && rl > 1e-4)
        {
            double k = h.Rope / rl;
            (t.X, t.Z) = Physics.MoveCircle(t.X, t.Z, p.X + rx * k - t.X, p.Z + rz * k - t.Z, t.Radius, y, .3, false);
            double hor = M.Hypot(t.X - p.X, t.Z - p.Z), low = handY - Math.Sqrt(Math.Max(0, h.Rope * h.Rope - hor * hor)) - 1;
            if (y < low) { y = Math.Min(low, y + Math.Max(.06, HarpoonCfg.PullSpeed * dt * 1.15)); if (h.BodyVy < 0) h.BodyVy *= .3; }
            double sup2 = SupportUnder(t.X, t.Z, y + .3, sr, .4);
            if (y < sup2) y = Math.Min(sup2, y + 7 * dt);
        }
        double ceil = Level.CeilAtForY(t.X, t.Z, support), tall = 1.75 * t.Def.Scale;
        if (y + tall > ceil) y = Math.Max(support, ceil - tall);
        h.BodyY = y; t.Y = Math.Min(support, y); t.LeapY = Math.Max(0, y - t.Y);
        t.Vx = h.Vx * .3; t.Vz = h.Vz * .3; t.HarpoonedT = t.Stagger = t.ParriedT = HarpoonCfg.StunDur; t.Stunned = true;
        var c = t.PartCenter(h.TargetPart); h.X = c.X; h.Y = c.Y; h.Z = c.Z;
        h.Dx = -Math.Cos(h.Angle); h.Dy = 0; h.Dz = -Math.Sin(h.Angle);
    }
    public bool ReeledIn() { var h = Hook; return h.Phase == Harpoon.Phases.Pulling && h.Target is { } t && h.TetherFor == t && h.Rope <= t.Radius + HarpoonCfg.StopDist + .45 + .2; }

    void Loosen(Enemy e) { e.FlungBy = Me; e.FlungT = e.FlungVy = e.FlungRoll = 0; e.Stunned = true; e.AttackKind = null; }
    /// <summary>Throws a fully reeled-in enemy the way you are looking.</summary>
    void FlingReeled()
    {
        var h = Hook; var e = h.Target!; var p = Player; var a = p.Forward(); var c = e.PartCenter(h.TargetPart);
        h.Dx = a.X; h.Dy = a.Y; h.Dz = a.Z; h.Target = h.TetherFor = null; h.Reeling = false; h.Phase = Harpoon.Phases.Retracting;
        const double sp = HarpoonCfg.FlingSpeed;
        double fx = a.X + p.Vx * .045 / sp * 22, fz = a.Z + p.Vz * .045 / sp * 22;
        Loosen(e); e.Flung = true; e.Harpooned = false;
        e.FlungVy = a.Y * sp + HarpoonCfg.FlingUpVy * .4 * (1 - Math.Abs(a.Y)) + Math.Max(0, p.Vy * .35);
        e.FlungSpin = 9.5 + Rng.Range(-2.2, 2.8);
        e.Vx = fx * sp; e.Vz = fz * sp; e.LeapY = Math.Max(e.LeapY, .35);
        e.Alert = true; e.Stagger = e.ParriedT = 2.6; e.Flinch = .3; e.HurtFlash = .22;
        e[Part.Torso].Hp = Math.Max(1, e[Part.Torso].Hp - HarpoonCfg.Dmg);
        Particles.Blood(c.X, c.Y, c.Z, fx * .5, .85, fz * .5, 18, 6.2, 2.2);
        Particles.Mist(c.X, c.Y, c.Z, fx * .3, .5, fz * .3, 8, 2.8, 1.5);
        Particles.Sparks(c.X, c.Y, c.Z, -a.X, .4, -a.Z, 10);
        Hitstop = Math.Max(Hitstop, .024);
        Bus.Emit("player:hitconfirm", true); Bus.Emit("harpoon:hook", h); Bus.Emit("harpoon:fling", h);
    }
    /// <summary>Lets go: a dangling enemy falls, one on its feet stays dazed for a moment.</summary>
    void ReleaseTether()
    {
        var h = Hook; var e = h.Target;
        h.Target = h.TetherFor = null; h.Phase = Harpoon.Phases.Retracting;
        if (e == null || !e.Alive || e.Gibbed) return;
        double total = e.Y + e.LeapY;
        e.Harpooned = false;
        if (total - Level.FloorAtForY(e.X, e.Z, total, .35) <= .6) { e.Stunned = true; e.AttackKind = null; e.Vx = e.Vz = 0; e.HarpoonedT = e.Stagger = e.ParriedT = HarpoonCfg.StunDur; return; }
        double sp = M.Hypot(h.Vx, h.Vz), k = sp > 30 ? 30 / sp : 1;
        Loosen(e); e.Flung = true; e.FlungSpin = 6 + Rng.Range(-1.5, 2.5);
        e.Vx = h.Vx * k; e.Vz = h.Vz * k; e.Dropped = true; e.DropFrom = total;
        e.Alert = true; e.Stagger = e.ParriedT = 2.6; e.HarpoonedT = 0; e.HurtFlash = .12;
    }
    void StopFlung(Enemy e) { e.Flung = false; e.FlungVy = e.FlungRoll = 0; }

    void UpdateFlung(Enemy e, double dt)
    {
        double prev = e.FlungT; e.FlungT += dt;
        e.Pitch += e.FlungSpin * dt; e.Yaw += 7.2 * dt; e.FlungRoll += 8.8 * dt;
        double vy = e.FlungVy -= 24 * .92 * dt, total = e.Y + e.LeapY, sx = e.Vx * dt, sz = e.Vz * dt, speed = M.Hypot(e.Vx, vy, e.Vz), hs = M.Hypot(sx, sz);
        if (Math.Floor(e.FlungT * 24) != Math.Floor(prev * 24)) Particles.Blood(e.X, total + 1, e.Z, -e.Vx * .08, .3, -e.Vz * .08, 3, 2.8, 1.2);
        if (hs > 1e-4)
        {
            double dx = sx / hs, dz = sz / hs, reach = Math.Max(e.Radius + .22, 1.15 * e.Def.Scale); bool any = false; RayHit best = default;
            foreach (double oy in new[] { .5, 1.3, 1.95 })
                if (Physics.Raycast(e.X, total + oy, e.Z, dx, 0, dz, hs + reach, out var r) && r.Kind == Surface.Wall && (!any || r.T < best.T)) { any = true; best = r; }
            if (any)
            {
                double off = Math.Max(e.Radius + .05, reach - .1); e.X = best.X + best.Nx * off; e.Z = best.Z + best.Nz * off;
                Splat(e, true, best.Nx, 0, best.Nz, speed); return;
            }
            if (Blocker(e, e.X + sx, e.Z + sz) is { } o)
            {
                double bx = e.X - o.X, bz = e.Z - o.Z, bl = M.Hypot(bx, bz); if (bl == 0) bl = 1;
                Collide(e, o, speed); Splat(e, true, bx / bl, 0, bz / bl, speed); return;
            }
            var n = Physics.MoveCircle(e.X, e.Z, sx, sz, e.Radius, total, .35, false); double moved = M.Hypot(n.X - e.X, n.Z - e.Z);
            (e.X, e.Z) = n;
            if (moved < hs * .45 && speed >= HarpoonCfg.SplatMinSpeed) { Splat(e, true, -dx, 0, -dz, speed); return; }
        }
        double next = total + vy * dt, ceil = Level.CeilAtForY(e.X, e.Z, total);
        if (next + 2 >= ceil && vy > 0) { e.LeapY = Math.Max(0, ceil - 2 - e.Y); Splat(e, true, 0, -1, 0, speed); return; }
        double sup = SupportUnder(e.X, e.Z, total, e.Radius * .8, .35);
        if (next <= sup && e.FlungT > .1)
        {
            e.Y = sup; e.LeapY = 0;
            double fall = Math.Max(0, e.DropFrom - sup);
            if (e.Dropped && fall < HarpoonCfg.DropSplatHeight) DropHurt(e, fall);
            else Splat(e, false, 0, 1, 0, Math.Max(speed, Math.Abs(vy) * 1.25));
            return;
        }
        e.Y = sup; e.LeapY = Math.Max(.05, next - sup);
        if (e.FlungT > 3.2) Splat(e, false, 0, 1, 0, Math.Max(speed, 16));
    }
    void DropHurt(Enemy e, double fall)
    {
        ImpactHeal(); StopFlung(e); e.Pitch = 0; e.Dropped = false;
        e[Part.Torso].Hp -= 14 + fall * 18;
        if (e[Part.Torso].Hp <= 0) { Splat(e, false, 0, 1, 0, Math.Max(14, fall * 4)); return; }
        e.Vx = e.Vz = 0; e.Stunned = true; e.Stagger = e.ParriedT = e.HarpoonedT = 2.4; e.HurtFlash = .25; e.Flinch = .35;
        Particles.Blood(e.X, e.Y + .6, e.Z, 0, .6, 0, 14, 3.4, 1.8);
        Particles.Dust(e.X, e.Y + .2, e.Z, 0, 1, 0, 6);
        AddBloodPool(e.X, e.Y, e.Z, .9);
        Hitstop = Math.Max(Hitstop, .03);
        Bus.Emit("enemy:pain", e);
    }
    /// <summary>A body hits a wall or the floor: hard enough and it bursts, otherwise it is hurt and thrown back.</summary>
    void Splat(Enemy e, bool wall, double nx, double ny, double nz, double speed)
    {
        ImpactHeal(); StopFlung(e);
        double dmg = speed >= HarpoonCfg.SplatMinSpeed || !wall ? 72 + speed * 4.2 : 10 + speed * 3.2, s = e.Def.Scale, x = e.X, y = e.Y + e.LeapY, z = e.Z;
        bool deadly = e.ForceSplat || e[Part.Torso].Hp - dmg <= 0, side = wall && (Math.Abs(nx) > .1 || Math.Abs(nz) > .1); e.ForceSplat = false;
        if (!deadly)
        {
            e[Part.Torso].Hp -= dmg;
            if (side) { double at = y + 1 + Rng.Range(-.4, .5); WallDecal(x, at, z, nx, nz, Rng.Range(1.2, 2) * s, 0); }
            Particles.Blood(x, y + 1, z, nx * .7, .6, nz * .7, 26, 6.4, 3.4);
            Particles.Dust(x, y + .8, z, nx, ny, nz, 6);
            Hitstop = Math.Max(Hitstop, .05);
            Bus.Emit("enemy:splat", e);
            e.Vx = nx * 4.5; e.Vz = nz * 4.5; e.LeapVy = 2; e.Stagger = 1.6; e.ParriedT = 2.2; e.Stunned = true; e.HurtFlash = .28;
            Bus.Emit("enemy:pain", e);
            if (wall) { e.Y = Level.FloorAtForY(x, z, y, .35); e.LeapY = Math.Max(0, y - e.Y); } else e.LeapY = 0;
            return;
        }
        if (side) for (int i = 0; i < 4; i++) { double at = y + .9 + Rng.Range(-.55, .65); WallDecal(x, at, z, nx, nz, Rng.Range(1.6, 2.9) * s, .45); }
        double ground = Level.FloorAtForY(x, z, y + .1, .6);
        if (y - ground < 1.2) for (int i = 0; i < 6; i++) { double ax = x + Rng.Range(-1.8, 1.8), az = z + Rng.Range(-1.8, 1.8); FloorDecal(ax, az, ground, Rng.Range(1.3, 2.6) * s); }
        Particles.Blood(x, y + 1, z, nx * .7, .75, nz * .7, 52, 7.6, 4.2);
        Particles.Mist(x, y + 1, z, nx * .4, .45, nz * .4, 22, 3.4, 2.6);
        Particles.Clots(x, y + .95, z, nx * .65, .85, nz * .65, 16, 6.2, 3.2);
        Particles.Dust(x, y + .8, z, nx, ny, nz, 8);
        foreach (var p in Skeleton.Parts) if (e[p].Armor > 0) { e[p].Armor = 0; BreakArmor(e, p, new V3(nx, .45, nz)); }
        Hitstop = Math.Max(Hitstop, .045);
        AddBloodPool(x, ground, z, 2.4 * s);
        Bus.Emit("enemy:splat", e);
        e[Part.Torso].Hp -= dmg;
        GibEnemy(e, new V3(nx * .9, .35, nz * .9));
    }
    /// <summary>A swung or thrown body hits another enemy: both burst. A giant is only hurt.</summary>
    void Collide(Enemy a, Enemy b, double speed)
    {
        if (!b.Alive) return;
        ImpactHeal();
        if (b.Def.Giant)
        {
            b[Part.Torso].Hp -= 6 + speed * 2.2; b.Stagger = Math.Max(b.Stagger, .8); b.HurtFlash = .22;
            Bus.Emit("enemy:pain", b);
            if (b[Part.Torso].Hp <= 0) GibEnemy(b, new V3(b.X - a.X, .35, b.Z - a.Z));
            return;
        }
        b[Part.Torso].Hp = 0;
        AddBloodPool(b.X, Level.FloorAtForY(b.X, b.Z, b.Y + b.LeapY + .1, .6), b.Z, 1.9);
        GibEnemy(b, new V3(b.X - a.X, .35, b.Z - a.Z));
        a[Part.Torso].Hp = 0; a.ForceSplat = true;
    }
    void WallDecal(double x, double y, double z, double nx, double nz, double size, double spread)
    {
        double j = spread > 0 ? Rng.Range(-spread, spread) : 0;
        if (Physics.Raycast(x - nz * j, y, z + nx * j, -nx, 0, -nz, 2.6, out var r) && r.Kind == Surface.Wall) Bus.Emit("blood:wallsplat", new SplatEvent { X = r.X, Y = y, Z = r.Z, Nx = r.Nx, Nz = r.Nz, Size = size });
    }
    double lastHeal = double.NegativeInfinity; // shared by both players
    void ImpactHeal()
    {
        if (!Player.Alive || Math.Abs(Time - lastHeal) < .3) return;
        lastHeal = Time;
        double heal = Math.Min(PlayerCfg.MaxHealth, Player.Health + HarpoonCfg.ImpactHeal) - Player.Health;
        if (heal <= 0) return;
        Player.Health += heal;
        Bus.Emit("hud:message", $"+{M.Round(heal)} health");
    }

    void ThrowHit(Enemy e, PartHit hit)
    {
        var h = Hook; var dir = new V3(h.Dx, .25, h.Dz);
        if (h.Thrown?.Spike is { } spike) { h.Thrown = null; SpikeHit(spike, e, hit); h.Phase = Harpoon.Phases.Retracting; return; }
        DamagePart(e, hit.Part, HarpoonCfg.ThrowDmg, dir);
        if (e.Wounds.Count < 24 && !e[hit.Part].Severed) AddWound(e, hit, .075, WoundKind.Puncture);
        e.Alert = true; e.Flinch = .35; e.HurtFlash = .2; e.Stagger = Math.Max(e.Stagger, .45);
        Particles.Blood(hit.Px, hit.Py, hit.Pz, h.Dx * .4, .6, h.Dz * .4, 16, 5, 2);
        Hitstop = Math.Max(Hitstop, .03);
        Bus.Emit("player:hitconfirm", true);
        DropThrown(hit.Px, hit.Py, hit.Pz, -h.Dx, 0, -h.Dz);
        h.Phase = Harpoon.Phases.Retracting;
    }
    void DropThrown(double x, double y, double z, double nx, double ny, double nz)
    {
        if (Hook.Thrown is not { } t) return;
        Hook.Thrown = null;
        if (t.Spike is { } s) { s.Fall(x + nx * .3, y + s.Len * .5, z + nz * .3); s.Yours = true; return; } // drops and sticks in the floor
        if (t.Type == "player")
        {
            double px = nx * 3.2 + Rng.Range(-1.8, 1.8), py = 2.2 + Rng.Range(0, 2), pz = nz * 3.2 + Rng.Range(-1.8, 1.8);
            Gibs.Spawn(t.Part, "player", x + nx * .15, y + ny * .15, z + nz * .15, px, py, pz, .24, .26); return;
        }
        var def = EnemyDef.All[t.Type];
        double vx = nx * 2 + Rng.Range(-1.5, 1.5), vy = 2 + Rng.Range(0, 2), vz = nz * 2 + Rng.Range(-1.5, 1.5);
        Gibs.Spawn(t.Part, t.Type, x + nx * .15, y + ny * .15, z + nz * .15, vx, vy, vz, Math.Max(.13, Skeleton.Get(def, t.Part).H.X * def.Scale * 1.4));
    }

    /// <summary>The rope you see: 22 points that sag, swing and bend round corners.</summary>
    void UpdateRope(double dt)
    {
        var h = Hook; const int n = Harpoon.RopeN; var x = h.Pts; var prev = h.Prev; var free = h.Free;
        if (h.Phase is Harpoon.Phases.Idle or Harpoon.Phases.Aiming || !Player.Alive) { h.RopeOn = false; return; }
        var m = Muzzle(.56); var end = F(h.X, h.Y, h.Z);
        static V3 F(double x, double y, double z) => new((float)x, (float)y, (float)z); // points are kept in single precision, like the original
        if (!h.RopeOn)
        {
            for (int i = 0; i < n; i++) { double t = i / (n - 1.0); x[i] = prev[i] = free[i] = F(m.X + (h.X - m.X) * t, m.Y + (h.Y - m.Y) * t, m.Z + (h.Z - m.Z) * t); }
            h.RopeOn = true;
        }
        dt = Math.Min(dt, 1.0 / 30);
        if (dt <= 0) return;
        double slack = h.Phase == Harpoon.Phases.Retracting ? 1.18 : h.Phase != Harpoon.Phases.Pulling ? 1.01 : h.Reeling ? 1.005 : 1.03 + .1 * (1 - Math.Min(1, M.Hypot(h.Vx, h.Vz) / 9));
        double rest = M.Hypot(h.X - m.X, h.Y - m.Y, h.Z - m.Z) * slack / (n - 1), drop = 17 * dt * dt;
        for (int i = 1; i < n - 1; i++) { var o = x[i]; var q = prev[i]; prev[i] = o; var v = F(o.X + (o.X - q.X) * .985, o.Y + (o.Y - q.Y) * .985, o.Z + (o.Z - q.Z) * .985); x[i] = F(v.X, v.Y - drop, v.Z); }
        for (int pass = 0; pass < 3; pass++)
        {
            for (int it = 0; it < 6; it++)
            {
                x[0] = F(m.X, m.Y, m.Z); x[n - 1] = end;
                for (int i = 0; i < n - 1; i++)
                {
                    ref var a = ref x[i]; ref var b = ref x[i + 1]; double dx = b.X - a.X, dy = b.Y - a.Y, dz = b.Z - a.Z, d = M.Hypot(dx, dy, dz); if (d == 0) d = 1e-6;
                    double k = (d - rest) / d, fa = i == 0 ? 0 : i == n - 2 ? 1 : .5, fb = 1 - fa;
                    a = F(a.X + dx * k * fa, a.Y + dy * k * fa, a.Z + dz * k * fa); b = F(b.X - dx * k * fb, b.Y - dy * k * fb, b.Z - dz * k * fb);
                }
            }
            for (int i = 1; i < n - 1; i++) { if (Clip(free[i], x[i], .05, 0, out var at)) x[i] = prev[i] = at; free[i] = x[i]; }
        }
        for (int i = 0; i < n - 1; i++) if (Clip(x[i], x[i + 1], 0, .01, out var at)) x[i + 1] = free[i + 1] = prev[i + 1] = at;

        bool Clip(V3 a, V3 b, double extra, double ease, out V3 at)
        {
            at = default; double dx = b.X - a.X, dy = b.Y - a.Y, dz = b.Z - a.Z, len = M.Hypot(dx, dy, dz);
            if (len <= 1e-4 || !Physics.Raycast(a.X, a.Y, a.Z, dx / len, dy / len, dz / len, len + extra, out var r) || ease > 0 && r.T >= len - ease) return false;
            at = F(r.X + r.Nx * .06, r.Y + r.Ny * .06, r.Z + r.Nz * .06);
            return true;
        }
    }
}
