using System;
using System.Linq;
namespace Bloodkeep;

/// <summary>What the victim of a finisher is going through; the drawing side poses its body from this.</summary>
public sealed class ExecState { public string Kind = ""; /* T = 0 to 1, Sec = seconds, HitSec = when the last blow landed */ public double T, Sec, HitSec = -1; public int LastHit = -1, Hits; }
public sealed class ExecHitEvent { public Enemy E = null!; public string Kind = ""; public int Idx; public bool Last; public V3 At; }

/// <summary>One finisher being carried out.</summary>
public sealed class Finisher
{
    public Enemy E = null!; public string Kind = ""; public double T, Dur, StandD; public double[] Hits = null!; public int HitIdx;
    public double StartX, StartY, StartZ, StartYaw, StartPitch, X, Z, Yaw, Pitch, EnemyX, EnemyZ, EnemyYaw;
    public double P => Math.Min(1, T / Dur);
    /// <summary>The boot stomp is seen through your own eyes, all others from the side.</summary>
    public bool FirstPerson => Kind == "curbstomp";
    public bool Giant => Kind[..2] == "g_";

    /// <summary>For each finisher: how long it takes, and when its blows land (0 to 1).</summary>
    public static (double Dur, double[] Hits) Timing(string kind) => kind switch
    {
        "curbstomp" => (.96, new[] { .46 }),
        "stab" => (1.48, new[] { .36, .62, .8 }), "decap" => (1.28, new[] { .52 }), "spine_rip" => (1.42, new[] { .34, .68 }),
        "throat_cleave" => (1.26, new[] { .26, .58 }), "gut_impale" => (1.52, new[] { .28, .54, .78 }), "point_blank" => (1.32, new[] { .26, .62 }),
        "g_heart" => (1.85, new[] { .26, .52, .78 }), "g_helm" => (1.82, new[] { .22, .42, .78 }), "g_jaw" => (1.65, new[] { .3, .54, .78 }),
        "g_devil" => (2.35, new[] { .24, .38, .52, .82 }),
        _ => throw new ArgumentException(kind),
    };
    /// <summary>How far in front of a kneeling giant its head is, and how high.</summary>
    public static (double Fwd, double Up) KneelingHead(Enemy e) => e.Def.Boss ? (e.Def.Scale * .95, e.Def.Scale * .8) : (e.Def.Scale * .62, e.Def.Scale * 1.36);

    // the view during a finisher: moment, look up or down, tilt, lean forward
    static double[][] Blows(double[][] extra, double[] hits, double dip, double roll, double push)
    {
        var k = extra.Prepend(new[] { 0.0, 0, 0, 0 }).ToList();
        for (int i = 0; i < hits.Length; i++) { int s = i % 2 == 1 ? -1 : 1; k.Add(new[] { hits[i] - .06, dip * -.25, s * roll * .4, 0 }); k.Add(new[] { hits[i] + .02, dip, -s * roll, push }); }
        return k.OrderBy(a => a[0]).Append(new[] { 1.0, 0, 0, 0 }).ToArray();
    }
    static double[][] K(params double[] n) => n.Chunk(4).ToArray();
    static readonly System.Collections.Generic.Dictionary<string, double[][]> views = new()
    {
        ["stab"] = Blows(K(.12, .02, 0, .02), new[] { .36, .62, .8 }, -.045, .03, .06),
        ["gut_impale"] = Blows(K(.12, .02, 0, .02, .92, .03, 0, -.02), new[] { .28, .54, .78 }, -.04, .025, .07),
        ["decap"] = K(0, 0, 0, 0, .36, .04, -.06, -.02, .46, .05, -.08, -.03, .52, -.02, .13, .06, .7, -.04, .08, .03, 1, 0, 0, 0),
        ["spine_rip"] = K(0, 0, 0, 0, .22, .02, 0, .02, .34, -.08, .02, .1, .58, -.06, -.02, .08, .68, .1, .04, -.04, .8, .12, .02, -.06, 1, 0, 0, 0),
        ["throat_cleave"] = K(0, 0, 0, 0, .26, -.02, -.05, .06, .4, .02, 0, 0, .5, .04, -.04, -.02, .58, -.03, .1, .05, .75, -.02, .06, .02, 1, 0, 0, 0),
        ["point_blank"] = K(0, 0, 0, 0, .26, -.01, 0, .07, .6, 0, 0, .02, .62, 0, 0, .02, .67, .1, -.04, -.08, .85, .02, 0, 0, 1, 0, 0, 0),
        ["curbstomp"] = K(0, 0, 0, 0, .35, .08, 0, -.02, .46, -.12, .04, .07, .6, -.06, -.03, .04, .75, -.06, .03, .04, 1, 0, 0, 0),
        ["g_heart"] = Blows(K(.6, .02, 0, .03, .9, .07, 0, -.06), new[] { .26, .52, .78 }, -.05, .03, .07),
        ["g_helm"] = Blows(K(.62, .08, 0, -.03), new[] { .22, .42, .78 }, -.08, .045, .06),
        ["g_jaw"] = Blows(K(.15, .05, 0, .02, .85, .1, 0, -.03), new[] { .3, .54, .78 }, .05, .03, .06),
        ["g_devil"] = Blows(K(.66, .05, 0, -.03), new[] { .24, .38, .52, .82 }, -.06, .04, .08),
    };
    public (double Pitch, double Roll, double Push) View() { var v = Spline(views[Kind], P); return (v[0], v[1], v[2]); }

    /// <summary>A smooth line through the given moments; the first number of each is its time.</summary>
    public static double[] Spline(double[][] keys, double p)
    {
        int n = keys.Length;
        if (p <= keys[0][0]) return keys[0][1..];
        if (p >= keys[n - 1][0]) return keys[n - 1][1..];
        int i = 0; while (i < n - 2 && p >= keys[i + 1][0]) i++;
        double[] a = keys[Math.Max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.Min(n - 1, i + 2)], o = new double[b.Length - 1];
        double u = (p - b[0]) / Math.Max(1e-6, c[0] - b[0]), u2 = u * u, u3 = u2 * u;
        for (int k = 1; k < b.Length; k++) o[k - 1] = .5 * (2 * b[k] + (-a[k] + c[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u2 + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * u3);
        return o;
    }
}

/// <summary>Finishers: the killing moves on an enemy that is dazed, almost dead, legless, on the harpoon or looking the other way.</summary>
public sealed partial class World
{
    const double ExecHeal = 30;
    static readonly string[] behind = { "stab", "decap", "spine_rip" }, front = { "throat_cleave", "gut_impale", "point_blank" };

    /// <summary>The closest enemy that can be finished off right now, and how.</summary>
    public (Enemy E, string Kind)? FindFinisher()
    {
        var p = Player; if (!p.Alive || Dead || Exec != null) return null;
        double fx = -Math.Sin(p.Yaw), fz = -Math.Cos(p.Yaw), best = double.PositiveInfinity; (Enemy, string)? pick = null;
        foreach (var e in Enemies)
        {
            if (!e.Alive || e.Gibbed || e.Actor || e.Exec != null || e.LeapY > 1.2 || Math.Abs(e.Y - p.Y) > 1.65) continue;
            double dx = e.X - p.X, dz = e.Z - p.Z, dist = M.Hypot(dx, dz), ahead = (dx * fx + dz * fz) / dist;
            bool hooked = e.Harpooned || e.HarpoonedT > 0;
            // a giant only once it is on its knees, with a finisher of its own
            if (e.Def.Giant && (!e.Slumped || e[Part.Head].Severed)) continue;
            double reach = e.Def.Giant ? 2.6 : hooked ? 2.55 : 2.15, aim = e.Def.Giant || hooked ? .35 : .45;
            if (dist > e.Radius + reach || dist < .25 || ahead < aim || !Physics.HasLOS(p.X, p.EyeY, p.Z, e.X, e.Y + 1, e.Z)) continue;
            string? kind = null;
            if (e.Def.Giant) kind = e.Def.Finisher;
            else if (e.Legs == 0) kind = "curbstomp";
            else
            {
                double sees = (dx * Math.Sin(e.Yaw) + dz * Math.Cos(e.Yaw)) / dist; int turn = (e.Id + Me.ExecCount) % 3; var torso = e[Part.Torso];
                if (sees < (hooked ? 0 : -.18)) kind = behind[turn];
                else if (hooked || e.Stunned || e.ParriedT > 0 || e.Stagger > .1 || torso.Hp <= torso.Max * .42) kind = front[turn];
            }
            if (kind != null && dist < best) { best = dist; pick = (e, kind); }
        }
        return pick;
    }

    public void StartFinisher(Enemy e, string kind)
    {
        var p = Player; Me.ExecCount++;
        bool back = Array.IndexOf(behind, kind) >= 0, hooked = e.Harpooned || e.HarpoonedT > 0; var (dur, hits) = Finisher.Timing(kind);
        var x = Exec = new Finisher { E = e, Kind = kind, Dur = dur, Hits = hits, StartX = p.X, StartY = p.Y, StartZ = p.Z, StartYaw = p.Yaw, StartPitch = p.Pitch };
        double stand = x.Giant ? Finisher.KneelingHead(e).Fwd + .95 : e.Radius + (kind == "curbstomp" ? .92 : kind == "point_blank" ? .78 : .68);
        if (hooked) { e.Harpooned = false; e.HarpoonedT = 0; LetGoOf(e); }
        double tx, tz;
        if (back && !hooked) { tx = e.X + Math.Sin(e.Yaw) * stand; tz = e.Z + Math.Cos(e.Yaw) * stand; }
        else
        {
            double dx = p.X - e.X, dz = p.Z - e.Z, d = M.Hypot(dx, dz); if (d == 0) d = 1;
            tx = e.X + dx / d * stand; tz = e.Z + dz / d * stand;
            if (back) e.Yaw = M.YawToward(e.X - tx, e.Z - tz); else if (kind != "curbstomp") e.Yaw = M.YawToward(tx - e.X, tz - e.Z);
        }
        Physics.Resolve(ref tx, ref tz, p.Radius, p.Y, PlayerCfg.StepHeight, false);
        x.X = tx; x.Z = tz; x.Yaw = M.YawToward(e.X - tx, e.Z - tz); x.StandD = M.Hypot(e.X - tx, e.Z - tz); x.EnemyX = e.X; x.EnemyZ = e.Z; x.EnemyYaw = e.Yaw;
        x.Pitch = kind == "curbstomp" ? -.78 : kind == "point_blank" ? -.08 : -.14;
        if (x.Giant)
        {
            var (fwd, up) = Finisher.KneelingHead(e);
            x.Pitch = M.Clamp(Math.Atan2(e.Y + up - (p.Y + (p.EyeY - p.Y)), Math.Max(.6, x.StandD - fwd)), -.55, .55) - .04;
        }
        e.Exec = new ExecState { Kind = kind }; e.Vx = e.Vz = 0; e.AttackKind = null; e.Charging = false;
        p.Vx = p.Vz = p.Vy = 0; p.Y = Level.FloorAtForY(tx, tz, p.Y + .1, .5);
        Bus.Emit("exec:start", e);
    }

    void UpdateFinisher(double dt, bool pressed)
    {
        if (Dead) return;
        if (Exec is not { } x) { if (pressed && FindFinisher() is { } f) StartFinisher(f.E, f.Kind); return; }
        var p = Player; x.T += dt;
        if (x.E.Exec is { } on) { on.T = x.P; on.Sec = x.T; }
        // glide into place, then the view follows the moves of the finisher
        double a = Math.Min(1, x.T / .3), s = a < .5 ? 4 * a * a * a : 1 - Math.Pow(-2 * a + 2, 3) / 2; var v = x.View();
        p.X = x.StartX + (x.X - x.StartX) * s; p.Z = x.StartZ + (x.Z - x.StartZ) * s; p.Y = Level.FloorAtForY(p.X, p.Z, x.StartY + .1, .5);
        p.Yaw = x.StartYaw + M.AngleDiff(x.StartYaw, x.Yaw) * s; p.Pitch = x.StartPitch + (x.Pitch - x.StartPitch) * s + v.Pitch * s;
        p.ExecRoll = v.Roll * s; p.ExecPush = v.Push * s;
        for (; x.HitIdx < x.Hits.Length && x.P >= x.Hits[x.HitIdx]; x.HitIdx++) Blow(x, x.HitIdx);
        if (x.T < x.Dur) return;
        x.E.Exec = null; Exec = null; p.ExecRoll = p.ExecPush = 0;
        Bus.Emit("exec:end", x.E);
    }

    /// <summary>How a blow jolts your head: up or down, and to the side.</summary>
    static (double Pitch, double Roll) Jolt(string kind, int i, bool last)
    {
        int side = i % 2 == 1 ? 1 : -1;
        return kind switch
        {
            "curbstomp" => (last ? -.14 : -.08, side * .05), "decap" or "throat_cleave" => (.04, last ? .13 : -.06), "point_blank" => last ? (.18, -.05) : (.03, .03),
            "spine_rip" => last ? (-.11, .08) : (.07, -.04), "g_jaw" => (last ? -.12 : -.05, side * (last ? .1 : .06)), _ => kind.StartsWith("g_") ? (last ? .14 : .07, side * (last ? .1 : .06)) : (.05, side * .07),
        };
    }
    void Blow(Finisher x, int i)
    {
        var p = Player; var e = x.E; string kind = x.Kind; bool last = i == x.Hits.Length - 1; double fx = -Math.Sin(p.Yaw), fz = -Math.Cos(p.Yaw);
        if (e.Exec is { } on) { on.LastHit = i; on.HitSec = x.T; on.Hits++; }
        var c = e.PartCenter(kind is "decap" or "throat_cleave" or "curbstomp" or "g_helm" or "g_jaw" or "g_devil" && !e[Part.Head].Severed ? Part.Head : Part.Torso);
        Particles.Blood(c.X, c.Y, c.Z, -fx * .4, .7, -fz * .4, last ? 32 : 16, last ? 6.4 : 4.2, 2.6);
        Particles.Mist(c.X, c.Y, c.Z, -fx * .2, .35, -fz * .2, last ? 12 : 5, 2.5, 1.5);
        if (i == 0 && kind is "stab" or "gut_impale" or "spine_rip")
        {
            // the blade comes out on the far side
            Particles.Blood(c.X + fx * .38, c.Y, c.Z + fz * .38, fx * 1.4, .55, fz * 1.4, 24, 6.2, 2.4);
            Particles.Mist(c.X + fx * .42, c.Y, c.Z + fz * .42, fx * .9, .3, fz * .9, 9, 2.6, 1.6);
        }
        if (kind == "g_jaw" && i <= 1) Particles.Blood(c.X, c.Y + .45 * e.Def.Scale, c.Z, 0, 1.8, 0, 22, 6, 2.6);
        if (kind == "point_blank") Particles.Sparks(c.X, c.Y, c.Z, -fx, .5, -fz, 14);
        if (kind == "g_helm" && !last) Particles.Sparks(c.X, c.Y + .15, c.Z, -fx, .8, -fz, 18);
        Bus.Emit("blood:splat", new SplatEvent { X = e.X + Rng.Range(-.6, .6), Z = e.Z + Rng.Range(-.6, .6), Y = e.Y, Size = last ? 2.1 : 1.1 });
        e.HurtFlash = x.Giant ? .06 : .2; e.Flinch = .28;
        var (pitch, roll) = Jolt(kind, i, last);
        p.KickPitch += pitch; p.KickRoll += roll;
        Bus.Emit("exec:hit", new ExecHitEvent { E = e, Kind = kind, Idx = i, Last = last, At = c });
        if (!last) return;
        var ahead = new V3(fx, 0, fz);
        if (kind is "point_blank" or "spine_rip") GibEnemy(e, new V3(fx, .45, fz));
        else if (kind is "decap" or "throat_cleave" or "curbstomp" or "g_jaw" or "g_devil")
        {
            var head = e[Part.Head];
            if (!head.Severed) { head.Hp = 0; head.Severed = true; SeverPart(e, Part.Head, kind == "g_jaw" ? new V3(fx * .2, 1.6, fz * .2) : kind == "g_devil" ? new V3(fx * .4 + fz * .8, .9, fz * .4 - fx * .8) : new V3(fx * .5 + fz * .9, .95, fz * .5 - fx * .9)); }
            if (x.Giant) Particles.Clots(c.X, c.Y, c.Z, 0, 1.1, 0, 20, 6.5, 3); // torn off
            KillEnemy(e, "decapitated", ahead);
            if (kind == "curbstomp") Particles.Clots(c.X, c.Y, c.Z, fx, .9, fz, 14, 6, 2.8);
        }
        else
        {
            if (kind == "g_heart")
            {
                Particles.Clots(c.X, c.Y, c.Z, fx * -.6, .7, fz * -.6, 18, 6, 2.6);
                Particles.Blood(c.X, c.Y, c.Z, -fx * .8, .5, -fz * .8, 40, 7, 3);
            }
            else if (kind == "g_helm") Particles.Clots(c.X, c.Y, c.Z, 0, 1, 0, 12, 5, 2.2);
            e[Part.Torso].Hp = 0; KillEnemy(e, "torso", ahead);
            if (!x.Giant) { double push = kind == "gut_impale" ? 7.5 : 3.5; e.Vx = fx * push; e.Vz = fz * push; }
        }
        double had = p.Health; p.Health = Math.Min(PlayerCfg.MaxHealth, had + ExecHeal * (x.Giant ? 1.5 : 1));
        if (p.Health > had) Bus.Emit("hud:message", "+" + M.Round(p.Health - had) + " health");
        Hitstop = Math.Max(Hitstop, x.Giant ? .08 : .045);
    }
}
