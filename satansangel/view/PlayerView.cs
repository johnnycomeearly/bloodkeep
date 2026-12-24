using System;
using Godot;
namespace Bloodkeep;

/// <summary>A player's body: hooded cloak, wings, boots, shotgun and sword. You see your own only from the side while you finish an enemy off; with more players you see the others walk about.</summary>
public sealed partial class PlayerView : Node3D
{
    readonly Node3D body = new() { Scale = Vector3.One * 1.18f }, upper = new() { Position = new(0, .84f, 0) }, skirt, legL, legR, head, armL, armR, wingL, wingR, back, gun, forend, near, wide, handL, swordL, sword, heart, flash = new();
    readonly ShaderMaterial fireMat = Assets.Make("glow", ("tint", Glow("ff6a18"))); readonly MeshInstance3D fire;
    static readonly ShaderMaterial bloody = Assets.Make("cloak", ("tint", new Vector3(.30f, .012f, .008f)), ("glow", new Vector3(.012f, 0, 0)), ("rough", .16f), ("metal", .45f), ("shine", .5f));
    static Vector3 Glow(string hex) { var c = new Color(hex).SrgbToLinear(); return new(c.R, c.G, c.B); }
    static Node3D Part(Node3D into, string name, double x, double y, double z, bool shadow = true, float size = 1)
    {
        var n = Assets.Node(Assets.ModelMesh("body|" + name, Assets.CloakMat), shadow); n.Position = new((float)x, (float)y, (float)z); n.Scale = Vector3.One * size;
        if (shadow) n.CastShadow = GeometryInstance3D.ShadowCastingSetting.DoubleSided;
        into.AddChild(n); return n;
    }
    public PlayerView()
    {
        Visible = false; AddChild(body); body.AddChild(upper);
        skirt = Part(body, "skirt", 0, .86, 0); legL = Part(body, "legL", -.128, .74, 0, false); legR = Part(body, "legR", .128, .74, 0, false);
        Part(upper, "torso", 0, .24, 0); back = Part(upper, "back", 0, .24, 0, false); head = Part(upper, "head", 0, .71, -.015);
        // nobody inside the hood: only two burning eyes
        foreach (int side in new[] { -1, 1 }) { var eye = new MeshInstance3D { Mesh = new QuadMesh { Size = new(.21f, .27f) }, MaterialOverride = Assets.Make("eye_fire", ("side", (float)side)), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, Position = new(side * .066f, .062f, -.165f), ExtraCullMargin = .3f }; head.AddChild(eye); }
        upper.AddChild(armR = new Node3D { Position = new(.31f, .45f, -.02f) }); wide = Part(armR, "armR", 0, 0, 0); near = Part(armR, "armR_hold", 0, 0, 0); armL = Part(upper, "armL", -.31, .44, -.02); wingL = Part(upper, "wingL", -.155, .49, .155, true, 1.06f); wingR = Part(upper, "wingR", .155, .49, .155, true, 1.06f);
        gun = Part(armR, "gun", 0, 0, 0, false); forend = Part(gun, "forend", 0, -.185, -.52, false); handL = Part(armL, "handL", 0, -.42, -.24); swordL = Part(armL, "sword", .02, -.43, -.3, false, .92f); swordL.Basis = Assets.Rot(-.58, .08, .12) * Basis.FromScale(Vector3.One * .92f);
        AddChild(fire = new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = .38f, BottomRadius = .48f, Height = 1.55f, RadialSegments = 8, CapTop = false, CapBottom = false }, MaterialOverride = fireMat, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, Visible = false }); sword = Part(armR, "sword", 0, -.22, -.34, false, 1.25f); heart = Part(armL, "heart", 0, -.43, -.26, false);
        // the blast of the shotgun: a star of flames with a white-hot middle
        GeoBuf outer = new(), core = new();
        for (int i = 0; i < 3; i++) { GeoSet.Cylinder(outer, GeoSet.Xf(0, 0, -.24, -Math.PI / 2, 0, i * Math.PI / 3), 0, .16, .62, 5); GeoSet.Box(outer, GeoSet.Xf(0, 0, 0, 0, 0, i * Math.PI / 3), .54, .18, .002); }
        GeoSet.Ball(core, System.Numerics.Matrix4x4.Identity, .13, 8, 6);
        flash.AddChild(Assets.Node(Assets.FromGeo(outer, Assets.Make("glow", ("tint", Glow("ff8c1a")), ("strength", .9f))), false)); flash.AddChild(Assets.Node(Assets.FromGeo(core, Assets.Make("glow", ("tint", Glow("fff0b8")))), false)); gun.AddChild(flash);
    }
    public static Transform3D HandL(double x, double y, double z) => new(Assets.Rot(x, y, z) * Basis.FromScale(Vector3.One * 1.16f), new(0, -.42f, -.24f));
    Node3D[]? stumps;
    /// <summary>Torn sleeves with raw flesh, for arms and legs that were lost in a deathmatch.</summary>
    Node3D[] Stumps()
    {
        var g = new GeoBuf(); GeoSet.Cylinder(g, GeoSet.Xf(0, .045, 0), .095, .072, .09, 8); var cuff = Assets.FromGeo(g, Assets.Surface("#08080b")); var all = new Node3D[4];
        for (int i = 0; i < 4; i++)
        {
            all[i] = new Node3D { Visible = false }; all[i].AddChild(Assets.Node(cuff)); all[i].AddChild(Gore.Cap(new V3(.09, 0, .09), true, default, default)); (i < 2 ? upper : body).AddChild(all[i]);
            if (i < 2) { all[i].Position = new(i == 0 ? -.3f : .3f, .445f, -.02f); all[i].Rotation = new(0, 0, i == 0 ? -.55f : .55f); }
        }
        return all;
    }
    /// <summary>Walking, flying, aiming, shooting and swinging the sword, as the other player sees it.</summary>
    public void Walk(Seat s, double time)
    {
        Straight(); trailMesh?.ClearSurfaces(); var p = s.P; Position = new((float)p.X, (float)p.Y, (float)p.Z); Rotation = new(0, (float)p.Yaw, 0); flash.Visible = heart.Visible = sword.Visible = false; gun.Visible = near.Visible = true; wide.Visible = false;
        double g = s.Gun.Progress, kick = s.Gun.Phase == Shotgun.Phases.Fire ? (1 - g) * .22 : 0, slide = s.Gun.Phase == Shotgun.Phases.Pump ? g < .35 ? g / .35 * .09 : g < .6 ? .09 : (1 - (g - .6) / .4) * .09 : 0;
        double aim = M.Clamp(p.Pitch * .75, -.8, .8) + kick, stride = Math.Min(1, M.Hypot(p.Vx, p.Vz) / 5.5), step = Math.Sin(p.BobPhase) * .62 * stride;
        // hurt in a deathmatch: limping on one leg, crawling without legs, lying dead
        bool haveL = p.HasArmL, haveR = p.HasArmR, goneL = p.Lost(Bloodkeep.Part.LegL), goneR = p.Lost(Bloodkeep.Part.LegR); double crawl = p.Crawl, heave = Math.Sin(p.BobPhase * 1.4) * stride * crawl, lean = 0, low = 0, fall = 0; aim += crawl * .45;
        if (goneL != goneR && p.Alive) { double dip = Math.Abs(Math.Sin(p.BobPhase)) * stride; lean = (goneL ? 1 : -1) * (.14 + dip * .12); low = -.07 - dip * .06; }
        if (!p.Alive) { fall = Math.Min(1, p.DeathT * 2.4); low = low * (1 - fall) + .16 * fall; }
        body.Transform = new Transform3D(Assets.Rot(-Math.PI * .47 * fall, 0, lean) * Basis.FromScale(Vector3.One * 1.18f), new(0, (float)low, 0)); upper.Transform = new Transform3D(Assets.Rot(-.76 * crawl, 0, heave * .18), new(0, (float)(.84 * (1 - crawl) + .24 * crawl + Math.Abs(heave) * .04), 0)); head.Basis = Assets.Rot(M.Clamp(p.Pitch * .7, -.65, .65) + crawl * .68, 0, 0);
        armL.Visible = haveL; armR.Visible = haveR; legL.Visible = !goneL; legR.Visible = !goneR;
        if (!haveL || !haveR || goneL || goneR || stumps != null)
        {
            stumps ??= Stumps(); stumps[0].Visible = !haveL; stumps[1].Visible = !haveR; stumps[2].Visible = goneL; stumps[3].Visible = goneR;
            for (int i = 2; i < 4; i++) stumps[i].Transform = new Transform3D(Assets.Rot(1.35 * crawl, 0, 0), new(i == 2 ? -.125f : .125f, (float)(.74 * (1 - crawl) + .18 * crawl), (float)(.22 * crawl)));
        } legL.Basis = Assets.Rot(step, 0, 0); legR.Basis = Assets.Rot(-step, 0, 0);
        double billow = p.WingFlying ? .26 + Math.Sin(time * 10) * .06 : stride * .16 + Math.Sin(p.BobPhase * 2) * .03 * stride;
        if (crawl > .01) skirt.Transform = new Transform3D(Assets.Rot(billow * (1 - crawl) + 1.32 * crawl, 0, heave * .08) * Basis.FromScale(new((float)(1 + crawl * .12), (float)(1 - crawl * .36), 1)), new(0, (float)(.86 * (1 - crawl) + .22 * crawl), 0));
        else skirt.Transform = new Transform3D(Assets.Rot(billow, 0, Math.Sin(p.BobPhase) * .04 * stride), new(0, .86f, 0));
        armR.Transform = new Transform3D(Assets.Rot(aim, .24, 0), new(.27f, .45f, -.02f)); gun.Transform = new Transform3D(Assets.Rot(0, .06, 0), new(0, .01f, .06f)); forend.Position = new(0, -.185f, (float)(-.48 + slide));
        // the left hand holds the front of the gun, wherever that is
        Vector3 shoulder = new(-.24f, .44f, -.06f), grip = armR.Transform * (gun.Transform * new Vector3(0, -.21f, (float)(-.48 + slide))) - shoulder; double reach = Math.Max(1, Math.Min(1.24, grip.Length() / .4837));
        var hold = new Basis(new Quaternion(new Vector3(0, -.42f, -.24f).Normalized(), grip.Normalized())).GetEuler(EulerOrder.Xyz); if (!haveR) { reach = 1; shoulder = new(-.31f, .44f, -.02f); hold = new(.22f, 0, .08f); }
        double t = s.Blade.T >= 0 && haveL ? Math.Min(1, s.Blade.T / Sword.Dur) : -1; swordL.Visible = t is >= .12 and <= .88; back.Visible = haveL && !swordL.Visible && (t >= 0 || s.Exec == null);
        if (t < 0 && !haveR) { armL.Transform = new Transform3D(Assets.Rot(.25 + crawl * .75 + Math.Sin(p.BobPhase * (crawl > .3 ? 1.4 : 1)) * (.28 + crawl * .35) * stride, 0, .08), shoulder); handL.Transform = HandL(.45, -.15, 1.45); }
        else if (t < 0) { armL.Transform = new Transform3D(Assets.Rot(hold.X, hold.Y, hold.Z) * Basis.FromScale(Vector3.One * (float)reach), shoulder); handL.Transform = HandL(-.32, .18, 2.42); }
        else
        {
            double off = GunView.Keys(t, [0, 0, .1, 1, .9, 1, 1, 0]); double K(ReadOnlySpan<double> a) => GunView.Keys(t, a);
            armL.Transform = new Transform3D(Assets.Rot(K([0, hold.X, .14, -2.45, .26, -1.75, .44, .75, .58, .35, .86, -2.4, 1, hold.X]), K([0, hold.Y, .14, -.35, .26, -.55, .44, .65, .58, .85, .86, -.3, 1, hold.Y]), K([0, hold.Z, .14, .45, .26, .65, .44, -.35, .58, -.25, .86, .42, 1, hold.Z])) * Basis.FromScale(Vector3.One * (float)(reach + (1 - reach) * off)), haveR ? new((float)(-.24 - .07 * off), .44f, (float)(-.06 + .04 * off)) : shoulder);
            handL.Transform = HandL(-.32 + .77 * off, .18 - .33 * off, 2.42 - .97 * off);
        }
        bool fly = p.WingFlying && p.Alive && crawl < .4; double flap = Math.Sin(p.WingFlapPhase) * .54, sway = p.Alive ? Math.Sin(time * 1.9 + s.Id) * .045 : 0; var size = Basis.FromScale(Vector3.One * 1.06f);
        wingL.Basis = (fly ? Assets.Rot(-.14, .18 + flap, flap * .26) : Assets.Rot(.06, .88 + sway, -.1)) * size; wingR.Basis = (fly ? Assets.Rot(-.14, -.18 - flap, -flap * .26) : Assets.Rot(.06, -.88 - sway, .1)) * size;
        fire.Visible = p.BurnT > 0 && p.Alive; if (!fire.Visible) return;
        double lick = .65 + .35 * Math.Sin(time * 29 + s.Id * 2.1); fireMat.SetShaderParameter("strength", (float)Math.Min(.7, (.35 + Math.Min(1, p.BurnT / 1.5) * .35) * lick)); fire.Transform = new Transform3D(new Basis(Vector3.Up, (float)(time * 4.5)) * Basis.FromScale(new Vector3((float)(.92 + .12 * lick), (float)(.95 + .15 * Math.Cos(time * 23)), (float)(.92 + .12 * lick)) * 1.18f), new(0, .92f * 1.18f, 0));
    }
}
