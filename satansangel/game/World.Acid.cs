using System;
namespace Bloodkeep;

/// <summary>The green acid in the forest's Black Ravine: it burns you until you fly out, and melts everything else down to floating bones.</summary>
public sealed partial class World
{
    public const double AcidMelt = 1.35;
    double acidT;

    void AcidSplash(double x, double y, double z, double up, int drops, double speed, double spread, int mist, double mistSpeed, double mistSpread)
    {
        Particles.Acid(x, y + .22, z, up, drops, speed, spread);
        Particles.AcidMist(x, y + .3, z, 1.4, mist, mistSpeed, mistSpread);
        Bus.Emit("acid:sizzle", new V3(x, y, z));
    }
    void EnterAcid(V3 v)
    {
        Particles.Acid(Player.X, v.Y + .12, Player.Z, 2.1 + Math.Min(4, v.X * .35), 22, 3.2, 1.5);
        Particles.AcidMist(Player.X, v.Y + .2, Player.Z, 1.3, 10, 1.2, 1.1);
        Bus.Emit("acid:sizzle", new V3(Player.X, v.Y, Player.Z));
        acidT = .3;
    }
    void AcidBurn(double dt)
    {
        var p = Player;
        if (!p.InAcid || !p.Alive) { acidT = 0; return; }
        acidT += dt;
        if (acidT < .45) return;
        acidT = 0;
        HurtPlayer(p.AcidSubmerged ? 12 : 8, p.X, p.Z, 0, "acid");
        double y = Level.AcidPoolAt(p.X, p.Z)?.Y ?? p.Y + .6;
        Particles.Acid(p.X, y + .12, p.Z, 1.8, 8, 2.2, 1.1);
        Particles.AcidMist(p.X, y + .22, p.Z, 1.2, 4, 1, .8);
        Bus.Emit("acid:sizzle", new V3(p.X, y, p.Z));
    }
    void AcidMelts(double dt)
    {
        if (!Level.Forest) return;
        foreach (var e in Enemies)
        {
            if (e.Removed) continue;
            if (double.IsNaN(e.AcidT))
            {
                if (!Level.IsPitAt(e.X, e.Z) || Level.AcidPoolAt(e.X, e.Z) is not { } pool || e.Y + e.LeapY > pool.Y + .15) continue;
                e.AcidT = 0; e.AcidY = pool.Y; e.Flung = e.Harpooned = false;
                if (Hook.Target == e) ReleaseHarpoon();
                KillEnemy(e, "acid", default);
                AcidSplash(e.X, pool.Y, e.Z, 2.2, 24, 3.2, 1.6, 10, 1.2, 1.1);
                Bus.Emit("enemy:pain", e);
            }
            double surf = e.AcidY, scale = e.Def.Scale, was = e.AcidT; e.AcidT += dt;
            e.LeapY = e.LeapVy = 0; double drag = Math.Max(0, 1 - 4 * dt); e.Vx *= drag; e.Vz *= drag;
            e.Y = surf - e.AcidT * .72 * Math.Max(.8, scale * .65);
            e.AcidFx -= dt;
            if (e.AcidFx <= 0)
            {
                e.AcidFx = .07;
                double h = Math.Max(.18, 1.6 * scale * Math.Max(0, 1 - e.AcidT / AcidMelt)), rx = (Rng.Next() - .5) * e.Radius * 2, rz = (Rng.Next() - .5) * e.Radius * 2;
                Particles.Acid(e.X + rx, surf + .14 + Rng.Next() * h * .6, e.Z + rz, 1.3, 3, 1.9, .9);
                Particles.AcidMist(e.X + rx, surf + .2 + Rng.Next() * h * .7, e.Z + rz, 1.2, 2, .9, .65);
            }
            if (e.AcidT > .45 && Math.Floor(was / .45) != Math.Floor(e.AcidT / .45)) Bus.Emit("acid:sizzle", new V3(e.X, surf, e.Z));
            if (e.AcidT >= AcidMelt) LeaveBones(e, surf, M.Clamp(scale, .75, 1.45));
        }
    }
    /// <summary>What is left of a body in the acid: skull, ribs and limb bones bobbing on the surface.</summary>
    void LeaveBones(Enemy e, double surf, double size)
    {
        var bones = new System.Collections.Generic.List<string>();
        if (!e[Part.Head].Severed) bones.Add("skull");
        bones.Add("ribcage");
        for (var p = Part.ArmL; p <= Part.LegR; p++) if (!e[p].Severed) bones.Add("bone");
        while (bones.Count < 2) bones.Add("bone");
        for (int i = 0; i < bones.Count; i++)
        {
            double a = (double)i / bones.Count * Math.PI * 2 + Rng.Range(-.35, .35), d = bones[i] == "ribcage" ? Rng.Range(0, .18) : Rng.Range(.22, .65) * size, x = e.X + Math.Cos(a) * d, z = e.Z + Math.Sin(a) * d;
            if (!Level.IsPitAt(x, z) || Level.AcidPoolAt(x, z) == null) { x = e.X; z = e.Z; }
            Gibs.SpawnBone(bones[i], e.Def.Type, x, surf + .02, z, size, (bones[i] == "skull" ? .16 : bones[i] == "ribcage" ? .24 : .14) * size);
        }
        Particles.AcidMist(e.X, surf + .22, e.Z, 1.3, 8, 1.1, .9);
        Bus.Emit("acid:sizzle", new V3(e.X, surf, e.Z));
        e.Removed = true;
    }
}
