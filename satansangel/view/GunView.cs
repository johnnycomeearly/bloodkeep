using System;
using Godot;
namespace Bloodkeep;

/// <summary>The shotgun in your hands (and your wings when you fly).</summary>
public sealed partial class GunView : Node3D
{
    readonly Node3D gun = new(), pump = new(), carry = new() { Position = new(-.07f, -.13f, -.74f), Scale = Vector3.One * .8f }, wingL, wingR, sword, spear, reel, hand, boot, bootBlood; readonly MeshInstance3D flash; readonly ShaderMaterial flashMat = Assets.Make("muzzle", ("tex", Assets.Tex("flash")));
    double swayX, swayY, inBoot, aside, aimT; Carried? shown;
    static MeshInstance3D Part(string name)
    {
        var n = Assets.Node(Assets.ModelMesh(name, Assets.GunMat), false);
        n.ExtraCullMargin = 50; return n;
    }
    public GunView()
    {
        AddChild(gun); gun.AddChild(Part("gun")); gun.AddChild(spear = Part("spear")); gun.AddChild(carry); AddChild(sword = Part("sword")); sword.Visible = false; gun.AddChild(pump); pump.AddChild(Part("pump"));
        reel = Part("reel"); reel.Position = new(.05f, -.077f, -.2f); gun.AddChild(reel);
        pump.AddChild(hand = Part("pump_hand"));
        flash = Assets.Node(new QuadMesh { Size = Vector2.One, Material = flashMat }, false); flash.Position = new(0, .04f, -.78f); flash.ExtraCullMargin = 50; gun.AddChild(flash);
        AddChild(boot = Part("boot")); boot.AddChild(bootBlood = Part("boot_blood")); bootBlood.Position = new(0, -.1f, -.1f); boot.Visible = false;
        AddChild(wingL = Part("wingL")); AddChild(wingR = Part("wingR"));
    }
    /// <summary>Smooth movement through a list of (moment, value) pairs.</summary>
    public static double Keys(double t, ReadOnlySpan<double> a)
    {
        for (int i = 0; i < a.Length - 2; i += 2) if (t <= a[i + 2]) { double u = (t - a[i]) / (a[i + 2] - a[i]); return a[i + 1] + (a[i + 3] - a[i + 1]) * u * u * (3 - 2 * u); }
        return a[^1];
    }
    // the boot stomp: moment, place (right, up, back) and turn
    static readonly double[][] stomp = { new[] { 0, .08, -.62, -.5, 1.35, .55, 0 }, new[] { .3, .08, -.06, -.52, 1.48, .55, 0 }, new[] { .4, .08, -.05, -.51, 1.48, .55, 0 }, new[] { .46, .08, -.13, -.64, 1.48, .55, .05 },
        new[] { .56, .08, -.13, -.64, 1.48, .55, -.12 }, new[] { .66, .08, -.13, -.64, 1.48, .55, .12 }, new[] { .76, .08, -.13, -.64, 1.48, .55, -.08 }, new[] { 1, .08, -.62, -.5, 1.35, .55, 0 } };
    /// <summary>During a finisher the gun is lowered out of the way; the stomp shows your raised boot.</summary>
    void PoseBoot(double dt, Finisher? x)
    {
        inBoot += ((x is { FirstPerson: true } ? 1 : 0) - inBoot) * Math.Min(1, 14 * dt); aside += ((x is { FirstPerson: false } ? 1 : 0) - aside) * Math.Min(1, 18 * dt);
        if (inBoot < .01) inBoot = 0; if (aside < .01) aside = 0;
        gun.Visible = x is not { FirstPerson: false } && inBoot < .98; boot.Visible = inBoot > .01; if (!boot.Visible) return;
        var v = Finisher.Spline(stomp, x?.P ?? 1); boot.Transform = new Transform3D(Assets.Rot(v[3], v[4], v[5]), new((float)v[0], (float)(v[1] - (1 - inBoot) * .55), (float)v[2])); bootBlood.Visible = x is not { HitIdx: 0 };
    }
    /// <summary>Drawn over the left shoulder, slashed across the view, put back.</summary>
    void PoseSword(double raw, double sx, double sy)
    {
        sword.Visible = raw >= .08 && raw <= .91; if (!sword.Visible) return;
        double t = (raw - .08) / .83; sx *= .6; sy *= .6;
        var at = new Vector3((float)(Keys(t, [0, -.44, .12, -.5, .24, -.46, .4, -.02, .58, .34, .74, -.18, .88, -.46, 1, -.46]) - sx), (float)(Keys(t, [0, .46, .12, .3, .24, .12, .4, -.14, .58, -.34, .74, .08, .88, .32, 1, .48]) + sy), (float)Keys(t, [0, .06, .12, -.22, .24, -.42, .4, -.6, .58, -.48, .74, -.4, .88, -.16, 1, .1]));
        sword.Transform = new Transform3D(Assets.Rot(Keys(t, [0, 1.78, .12, 1.28, .24, .78, .4, .22, .58, -.16, .74, .85, .88, 1.48, 1, 1.88]), Keys(t, [0, .58, .12, .86, .24, 1.08, .4, -.22, .58, -1.28, .74, .48, .88, .64, 1, .54]), Keys(t, [0, .92, .12, 1.05, .24, .88, .4, -.18, .58, -.82, .74, .52, .88, .9, 1, .94])), at);
    }
    void ShowCarried(Carried? c)
    {
        if (c == shown) return; shown = c; foreach (var n in carry.GetChildren()) n.QueueFree(); if (c == null) return;
        var held = Gore.Held(c, 1, c.Part == Bloodkeep.Part.Head ? .4 : c.Part >= Bloodkeep.Part.LegL ? .66 : .55); carry.AddChild(held);
        foreach (var n in held.FindChildren("*", "MeshInstance3D", true, false)) if (n is MeshInstance3D m) { m.CastShadow = GeometryInstance3D.ShadowCastingSetting.Off; m.ExtraCullMargin = 50; for (int i = 0; i < m.Mesh.GetSurfaceCount(); i++) m.SetSurfaceOverrideMaterial(i, Assets.InHand((ShaderMaterial)m.Mesh.SurfaceGetMaterial(i))); }
        Assets.Layers(held, ((VisualInstance3D)spear).Layers);
    }
    public void Update(double dt, double slowDt, World w, double time, double lookYaw, double lookPitch)
    {
        var p = w.Player; double k = Math.Min(1, 9 * dt);
        swayX += (-lookYaw * 1.6 - swayX) * k; swayY += (lookPitch * 1.6 - swayY) * k;
        double sx = M.Clamp(swayX, -.05, .05), sy = M.Clamp(swayY, -.04, .04), drop = p.Alive ? 0 : Math.Min(.6, p.DeathT * .5);
        double gx = .21 + Math.Sin(p.BobPhase) * .012 * p.BobAmp + sx, gy = -.2 - Math.Abs(Math.Cos(p.BobPhase)) * .014 * p.BobAmp + sy + Math.Sin(time * 1.4) * .0015 - drop, gz = -.37, rx = 0, ry = -.04, rz = -.02, pz = 0, g = w.Gun.Progress; var h = w.Hook; bool idle = h.Phase == Harpoon.Phases.Idle;
        bool fire = w.Gun.Phase == Shotgun.Phases.Fire; flash.Visible = fire && g < .55;
        if (fire)
        {
            gz += .13 * (1 - g); gy += .035 * (1 - g); rx += .28 * (1 - g);
            flashMat.SetShaderParameter("turn", (float)(time * 13)); flashMat.SetShaderParameter("size", (float)(.8 + (1 - g) * .7));
        }
        else if (w.Gun.Phase == Shotgun.Phases.Pump)
        {
            double s = Math.Sin(g * Math.PI); gy -= .05 * s; rx += .12 * s; ry -= .1 * s;
            pz = g < .35 ? g / .35 * .15 : g < .6 ? .15 : (1 - (g - .6) / .4) * .15;
        }
        PoseBoot(slowDt, w.Exec); gy -= .55 * Math.Max(inBoot, aside);
        rx += .2 * h.Recoil; gz += .07 * h.Recoil; 
        // aiming the harpoon in a deathmatch, a new spear sliding in, and dragging yourself along the floor
        aimT += ((h.Phase == Harpoon.Phases.Aiming ? 1 : 0) - aimT) * Math.Min(1, 14 * slowDt); double steady = 1 - Math.Pow(1 - aimT, 2.4), left = h.Cooldown / h.CooldownMax; if (h.Phase == Harpoon.Phases.Aiming) idle = true;
        gy += .018 * steady; rx += .06 * steady; gun.Visible = p.HasArmR; spear.Visible = idle && (left < .3 || h.Carry != null); spear.Position = new(0, 0, (float)(h.Phase == Harpoon.Phases.Aiming ? .045 * steady : left < .3 ? left / .3 * .24 : 0));
        if (p.Crawl > .01) { gy -= .025 * p.Crawl; rz += Math.Sin(p.BobPhase * 1.3) * .055 * p.BobAmp * p.Crawl; }
        reel.Rotation = new((float)(-h.ReelSpin % Math.Tau), 0, 0); ShowCarried(idle ? h.Carry : null);
        // the left hand lets go of the pump to swing the sword
        double sp = w.Blade.T >= 0 && p.Alive && p.HasArmL ? Math.Min(1, w.Blade.T / Sword.Dur) : -1, off = 0; hand.Visible = p.HasArmL && (sp < .1 || sp > .89) && w.Exec == null;
        if (sp >= 0)
        {
            double one = Keys(sp, [0, 0, .1, 1, .89, 1, 1, 0]); gx += .024 * one; gy -= .028 * one; rz -= .12 * one;
            double lift = sp < .1 ? sp / .1 : sp > .89 ? 1 - (sp - .89) / .11 : 1; off = lift * lift * (3 - 2 * lift);
        }
        hand.Transform = new Transform3D(Assets.Rot(-.18 + .55 * off, -.42 + .75 * off, 2.72 - .65 * off), new((float)(-.018 - .36 * off), (float)(-.068 + .26 * off), (float)(-.18 + .24 * off)));
        PoseSword(sp, sx, sy);
        gun.Transform = new Transform3D(Assets.Rot(rx + sy * 2, ry - sx * 2, rz), new((float)gx, (float)gy, (float)gz)); pump.Position = new(0, 0, (float)pz);
        double u = p.WingUnfurl; wingL.Visible = wingR.Visible = u > .015 && p.Alive && inBoot < .5 && w.Exec is not { FirstPerson: false };
        if (!wingL.Visible) return;
        double ease = 1 - Math.Pow(1 - u, 2.6), flap = Math.Sin(p.WingFlapPhase), back = Math.Cos(p.WingFlapPhase), fold = 1 - ease, bank = M.Clamp(sx * 2.4, -.18, .18);
        double wx = .56 - .14 * ease, wy = -.04 + .12 * ease + flap * .14 * ease + sy * .6, wz = -.14 - .26 * ease - back * .05 * ease;
        double tx = -.12 + flap * .18 * ease, ty = .85 * fold + .34 * ease - back * .18 * ease, tz = -.58 * fold + flap * .42 * ease;
        wingL.Transform = new Transform3D(Assets.Rot(tx, -ty, -tz + bank), new((float)-wx, (float)wy, (float)wz)); wingR.Transform = new Transform3D(Assets.Rot(tx, ty, tz + bank), new((float)wx, (float)wy, (float)wz));
    }
}
