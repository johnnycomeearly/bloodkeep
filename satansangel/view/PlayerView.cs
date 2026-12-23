using System;
using Godot;
namespace Bloodkeep;

/// <summary>Your own body: hooded cloak, wings, boots and sword. Only seen from the side while you finish an enemy off.</summary>
public sealed partial class PlayerView : Node3D
{
    readonly Node3D body = new() { Scale = Vector3.One * 1.18f }, upper = new() { Position = new(0, .84f, 0) }, skirt, legL, legR, head, armL, armR, wingL, wingR, back, gun, sword, blood, heart, flash = new(), slash;
    readonly ShaderMaterial slashMat = Assets.Make("glow", ("tint", Glow("ff1e18")));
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
        armR = Part(upper, "armR", .31, .45, -.02); armL = Part(upper, "armL", -.31, .44, -.02); wingL = Part(upper, "wingL", -.155, .49, .155, true, 1.06f); wingR = Part(upper, "wingR", .155, .49, .155, true, 1.06f);
        gun = Part(armR, "gun", 0, 0, 0, false); sword = Part(armR, "sword", 0, -.22, -.34, false, 1.25f); blood = Part(sword, "blade_blood", 0, 0, -.58, false); heart = Part(armL, "heart", 0, -.43, -.26, false);
        // the blast of the shotgun: a star of flames with a white-hot middle
        GeoBuf outer = new(), core = new();
        for (int i = 0; i < 3; i++) { GeoSet.Cylinder(outer, GeoSet.Xf(0, 0, -.24, -Math.PI / 2, 0, i * Math.PI / 3), 0, .16, .62, 5); GeoSet.Box(outer, GeoSet.Xf(0, 0, 0, 0, 0, i * Math.PI / 3), .54, .18, .002); }
        GeoSet.Ball(core, System.Numerics.Matrix4x4.Identity, .13, 8, 6);
        flash.AddChild(Assets.Node(Assets.FromGeo(outer, Assets.Make("glow", ("tint", Glow("ff8c1a")), ("strength", .9f))), false)); flash.AddChild(Assets.Node(Assets.FromGeo(core, Assets.Make("glow", ("tint", Glow("fff0b8")))), false)); gun.AddChild(flash);
        // the red streak left by a big swing: part of a flat ring
        var ring = new GeoBuf();
        for (int i = 0; i <= 24; i++)
        {
            double a = -1.05 + 2.1 * i / 24; foreach (double r in new[] { .46, .96 }) ring.Vert(new((float)(r * Math.Cos(a)), (float)(r * Math.Sin(a)), 0), System.Numerics.Vector3.UnitZ, default);
            if (i > 0) { int k = i * 2; ring.Tri(k - 2, k - 1, k + 1); ring.Tri(k - 2, k + 1, k); }
        }
        AddChild(slash = Assets.Node(Assets.FromGeo(ring, slashMat), false));
    }
    static double Hump(double u) => Math.Sin(M.Clamp(u, 0, 1) * Math.PI);
    void Slash(double strength, double x, double y, double z, double rx, double ry, double rz, double size)
    {
        if (strength <= .02) return;
        slash.Visible = true; slashMat.SetShaderParameter("strength", (float)Math.Min(.95, strength)); slash.Transform = new Transform3D(Assets.Rot(rx, ry, rz) * Basis.FromScale(Vector3.One * (float)size), new((float)x, (float)y, (float)z));
    }
    /// <summary>Poses the whole body for this moment of the finisher.</summary>
    public void Update(Player pl, Finisher x, double time)
    {
        Position = new((float)pl.X, (float)pl.Y, (float)pl.Z); Rotation = new(0, (float)pl.Yaw, 0);
        double p = x.P, standD = x.StandD, far = Math.Max(0, standD - 1.08) * .72; bool shotgun = x.Kind == "point_blank";
        double K(ReadOnlySpan<double> a) => GunView.Keys(p, a);
        double by = 0, bz = 0, brx = 0, ux = 0, uy = 0, arx = .35, ary = 0, arz = 0, alx = .15, aly = 0, llx = 0, lrx = 0, srx = -.35, srz = 0, wingSpread = .15, wingFlap = 0;
        back.Visible = gun.Visible = shotgun; sword.Visible = !shotgun; blood.Visible = x.HitIdx >= 1; flash.Visible = heart.Visible = slash.Visible = false;
        switch (x.Kind)
        {
            case "stab":
                {
                    double L = .38 + far;
                    bz = K([0, 0, .2, .06, .34, -L, .66, -L - .03, .81, .16, 1, 0]);
                    by = K([0, 0, .2, -.04, .34, -.1, .66, -.1, .81, .02, 1, 0]);
                    ux = K([0, 0, .2, -.12, .34, -.3, .66, -.28, .81, .18, 1, 0]);
                    uy = K([0, 0, .22, -.62, .35, .14, .58, .14, .65, .28, .81, -.45, 1, 0]);
                    arx = K([0, .2, .22, .18, .35, .39, .68, .39, .81, -.12, 1, .15]);
                    ary = K([0, 0, .22, -.48, .35, .16, .68, .18, .81, -.65, 1, 0]);
                    srx = K([0, -.2, .22, -.18, .35, -.39, .68, -.39, .81, -.15, 1, -.25]);
                    double twist = K([0, 0, .54, 0, .62, 1.55, .69, .35, .8, 0, 1, 0]);
                    srz = twist + (p > .35 && p < .78 ? Math.Sin(time * 34) * .04 : 0);
                    alx = K([0, .2, .18, 1.18, .72, 1.15, .84, .18, 1, .1]);
                    aly = K([0, 0, .18, -.26, .72, -.24, .84, .1, 1, 0]);
                    llx = K([0, 0, .22, .36, .35, .58, .68, .54, .82, -.22, 1, 0]);
                    lrx = K([0, 0, .22, -.32, .35, -.52, .68, -.48, .82, .28, 1, 0]);
                    wingSpread = K([0, .15, .22, .45, .36, .95, .66, .72, .81, .85, 1, .18]);
                    break;
                }
            case "decap":
                {
                    bz = K([0, 0, .28, -.24 - far * .5, .52, -.32 - far * .6, .76, -.18, 1, 0]);
                    by = K([0, 0, .32, -.08, .52, -.12, .76, -.04, 1, 0]);
                    ux = K([0, 0, .34, -.16, .52, -.24, .74, -.14, 1, 0]);
                    uy = K([0, 0, .38, -1.02, .53, 1.02, .72, .85, 1, 0]);
                    arx = K([0, .3, .38, .58, .53, .56, .74, .22, 1, .2]);
                    ary = K([0, 0, .38, -1.18, .53, 1.12, .74, .88, 1, 0]);
                    arz = K([0, 0, .38, .35, .53, -.2, 1, 0]);
                    srx = K([0, -.3, .38, -.55, .53, -.52, .74, -.25, 1, -.2]);
                    srz = K([0, 0, .25, Math.PI * .5, .68, Math.PI * .5, 1, 0]);
                    alx = K([0, .2, .22, 1.38, .48, 1.32, .65, .25, 1, .1]);
                    aly = K([0, 0, .22, -.28, .48, -.24, .65, .15, 1, 0]);
                    llx = K([0, 0, .36, .48, .53, .62, .78, .3, 1, 0]);
                    lrx = K([0, 0, .36, -.44, .53, -.56, .78, -.25, 1, 0]);
                    wingSpread = K([0, .18, .38, .85, .53, 1.0, .74, .55, 1, .15]);
                    double arc = Hump((p - .46) / .16);
                    Slash(arc, 0, 1.44, -standD + .16, Math.PI / 2, 0, .2 + (p - .46) * 5.2, 1.08);
                    break;
                }
            case "spine_rip":
                {
                    double L = .34 + far;
                    bz = K([0, 0, .22, -.12, .34, -L, .56, -L, .69, -.18, 1, 0]);
                    by = K([0, 0, .22, .06, .34, -.16, .56, -.16, .69, .1, 1, 0]);
                    ux = K([0, 0, .22, .24, .34, -.42, .56, -.38, .69, .28, 1, 0]);
                    uy = K([0, 0, .22, -.24, .34, .18, .56, .18, .69, -.22, 1, 0]);
                    arx = K([0, .4, .22, 1.72, .34, .12, .56, .08, .69, 1.65, .86, 1.25, 1, .25]);
                    ary = K([0, 0, .22, .12, .34, .16, .56, .16, .69, -.2, 1, 0]);
                    srx = K([0, -.3, .22, -1.95, .34, -.32, .56, -.28, .69, -.55, 1, -.25]);
                    alx = K([0, .2, .22, 1.45, .34, .95, .56, 1.0, .69, 1.55, 1, .15]);
                    aly = K([0, 0, .22, -.25, .34, -.28, .56, -.28, .69, .25, 1, 0]);
                    llx = K([0, 0, .22, .28, .34, .6, .56, .56, .69, .15, 1, 0]);
                    lrx = K([0, 0, .22, -.28, .34, -.56, .56, -.52, .69, -.22, 1, 0]);
                    wingSpread = K([0, .25, .22, 1.0, .34, .88, .69, 1.0, 1, .18]);
                    double arc = Hump((p - .61) / .17);
                    Slash(arc, .04, 1.18, -standD + .22, 0, Math.PI / 2, -.45 + (p - .61) * 4.5, 1.05);
                    break;
                }
            case "throat_cleave":
                {
                    bz = K([0, 0, .25, -.28 - far * .5, .44, -.26, .58, -.34 - far * .6, .8, -.12, 1, 0]);
                    by = K([0, 0, .25, -.05, .44, -.22, .58, -.08, .82, -.02, 1, 0]);
                    ux = K([0, 0, .25, -.18, .44, -.32, .58, -.16, 1, 0]);
                    uy = K([0, 0, .25, .48, .44, -.98, .58, 1.04, .78, .82, 1, 0]);
                    alx = K([0, .2, .16, .6, .26, 1.54, .42, .45, .58, -.18, 1, .1]);
                    aly = K([0, 0, .26, -.22, .44, .35, .58, .52, 1, 0]);
                    arx = K([0, .2, .26, .25, .44, .46, .58, .54, .8, .18, 1, .2]);
                    ary = K([0, 0, .26, -.55, .44, -1.16, .58, 1.1, .8, .8, 1, 0]);
                    srx = K([0, -.2, .44, -.44, .58, -.5, .8, -.2, 1, -.2]);
                    srz = K([0, 0, .32, Math.PI * .5, .74, Math.PI * .5, 1, 0]);
                    llx = K([0, 0, .26, .42, .44, .72, .58, .6, 1, 0]);
                    lrx = K([0, 0, .26, -.38, .44, -.64, .58, -.55, 1, 0]);
                    wingSpread = K([0, .15, .26, .55, .44, .85, .58, 1.0, 1, .18]);
                    double arc = Hump((p - .51) / .16);
                    Slash(arc, 0, 1.36, -standD + .16, Math.PI / 2, 0, .15 + (p - .51) * 5.2, 1.08);
                    break;
                }
            case "gut_impale":
                {
                    double L = .38 + far;
                    bz = K([0, 0, .14, .06, .28, -L, .54, -L, .67, -.12, .78, -.28 - far * .4, .9, -.05, 1, 0]);
                    by = K([0, 0, .28, -.12, .54, -.04, .67, -.02, .78, .02, 1, 0]);
                    ux = K([0, 0, .28, -.32, .54, .1, .67, .12, .78, .36, .92, .05, 1, 0]);
                    uy = K([0, 0, .14, -.52, .28, .18, .54, .12, .67, -.42, .78, -.22, 1, 0]);
                    arx = K([0, .15, .14, .1, .28, .22, .54, .82, .67, .05, .78, .02, 1, .2]);
                    ary = K([0, 0, .14, -.45, .28, .18, .54, .15, .67, -.78, .78, -.82, 1, 0]);
                    srx = K([0, -.2, .28, -.22, .54, -.48, .67, -.25, 1, -.25]);
                    alx = K([0, .15, .28, .92, .54, 1.15, .78, .55, 1, .1]);
                    aly = K([0, 0, .28, -.2, .54, -.2, .78, .48, 1, 0]);
                    llx = K([0, 0, .28, .55, .54, .48, .68, -.12, .78, -.22, 1, 0]);
                    lrx = K([0, 0, .28, -.52, .54, -.44, .68, .62, .78, 1.48, .88, .45, 1, 0]);
                    wingSpread = K([0, .15, .28, .8, .54, .9, .78, 1.0, 1, .18]);
                    break;
                }
            case "point_blank":
                {
                    bz = K([0, 0, .24, -.26 - far * .5, .58, -.28 - far * .5, .65, .12, .84, .06, 1, 0]);
                    by = K([0, 0, .26, -.05, .58, -.06, .66, -.02, 1, 0]);
                    ux = K([0, 0, .26, -.16, .58, -.18, .65, .34, .82, .12, 1, 0]);
                    uy = K([0, 0, .26, -.22, .58, -.22, .66, -.42, 1, 0]);
                    arx = K([0, .25, .26, .38, .58, .38, .65, .98, .82, .45, 1, .25]);
                    ary = K([0, 0, .26, .16, .58, .16, .66, .04, 1, 0]);
                    alx = K([0, .2, .24, 1.32, .58, 1.32, .68, .42, 1, .1]);
                    aly = K([0, 0, .24, -.26, .58, -.26, .68, .35, 1, 0]);
                    llx = K([0, 0, .26, .45, .58, .45, .66, -.18, 1, 0]);
                    lrx = K([0, 0, .26, -.42, .58, -.42, .66, .24, 1, 0]);
                    wingSpread = K([0, .15, .26, .4, .58, .65, .64, 1.0, .82, .55, 1, .15]);
                    if (p is >= .6 and <= .72) { flash.Visible = true; flash.Transform = new Transform3D(Assets.Rot(0, 0, time * 24 % Math.Tau) * Basis.FromScale(Vector3.One * (float)(1.8 - 1.1 * (p - .6) / .12)), new(0, -.13f, -1.04f)); }
                    break;
                }
            case "g_heart":
                {
                    bz = K([0, 0, .18, -.55, .26, -.78, .66, -.74, .78, -.22, .9, .52, 1, 0]);
                    by = K([0, 0, .18, .72, .26, .64, .66, .62, .81, 1.38, .92, 0, 1, 0]);
                    brx = K([0, 0, .72, 0, .92, Math.PI * 2, 1, Math.PI * 2]);
                    ux = K([0, 0, .26, -.34, .54, -.26, .74, .22, .94, -.12, 1, 0]);
                    uy = K([0, 0, .26, .18, .52, -.24, .74, .32, 1, 0]);
                    arx = K([0, .3, .16, 1.25, .26, .32, .54, .36, .76, -.15, .94, .15, 1, .2]);
                    ary = K([0, 0, .26, .15, .54, .22, .76, -.7, 1, 0]);
                    srx = K([0, -.3, .16, -1.1, .26, -.36, .54, -.38, .76, -.2, 1, -.25]);
                    srz = K([0, 0, .44, 0, .52, 1.5, .66, .5, .78, 0, 1, 0]);
                    alx = K([0, .2, .34, .6, .52, 1.38, .68, 1.34, .78, 1.92, .94, 2.08, 1, .3]);
                    aly = K([0, 0, .52, -.28, .78, .18, .94, .22, 1, 0]);
                    llx = K([0, 0, .22, .78, .66, .74, .82, .95, .93, .42, 1, 0]);
                    lrx = K([0, 0, .22, -.48, .66, -.45, .82, .85, .93, -.38, 1, 0]);
                    wingSpread = K([0, .3, .18, .95, .36, .65, .74, 1.0, .92, .9, 1, .2]);
                    wingFlap = (p < .24 || (p > .7 && p < .94)) ? Math.Sin(time * 22) * .45 : 0;
                    if (p is >= .72 and <= .99) { heart.Visible = true; heart.Scale = Vector3.One * (float)(1 + .16 * Math.Sin(time * 20)); }
                    break;
                }
            case "g_jaw":
                {
                    bz = K([0, 0, .2, -.52, .3, -.62, .56, -.66, .78, -.48, 1, 0]);
                    by = K([0, 0, .2, -.28, .3, .16, .56, .28, .78, .36, .92, 0, 1, 0]);
                    ux = K([0, 0, .2, -.28, .3, .14, .56, .24, .78, .32, 1, 0]);
                    uy = K([0, 0, .2, -.35, .3, .18, .56, .16, .78, -.72, 1, 0]);
                    arx = K([0, .1, .2, -.15, .3, 1.18, .56, 1.52, .78, 1.88, 1, .2]);
                    ary = K([0, 0, .2, .12, .3, .22, .56, .22, .78, -.88, 1, 0]);
                    srx = K([0, .4, .2, 1.48, .3, .38, .56, .18, .78, -.35, 1, -.25]);
                    alx = K([0, .3, .18, 1.95, .64, 2.02, .78, .65, 1, .15]);
                    aly = K([0, 0, .18, -.28, .64, -.26, .78, .35, 1, 0]);
                    llx = K([0, 0, .2, .68, .3, .32, .56, .25, .78, .18, 1, 0]);
                    lrx = K([0, 0, .2, -.62, .3, -.38, .56, -.3, .78, -.22, 1, 0]);
                    wingSpread = K([0, .2, .2, .55, .3, .88, .56, .95, .78, 1.0, 1, .18]);
                    double arc = Hump((p - .72) / .14);
                    Slash(arc, .06, 2.05, -standD + .22, 0, Math.PI / 2, -.6 + (p - .72) * 4.2, 1.35);
                    break;
                }
            case "g_helm":
                {
                    bz = K([0, 0, .22, -.38, .42, -.42, .64, -.72, .78, -.78, .92, -.2, 1, 0]);
                    by = K([0, 0, .22, .08, .42, .05, .64, 1.72, .78, .44, .92, 0, 1, 0]);
                    ux = K([0, 0, .14, .22, .22, -.36, .34, .2, .42, -.34, .64, -.22, .78, -.42, 1, 0]);
                    uy = K([0, 0, .14, -.55, .22, .52, .34, .62, .42, -.56, .64, 0, .78, 0, 1, 0]);
                    arx = K([0, .5, .14, 1.65, .22, .18, .34, 1.55, .42, .22, .64, 1.05, .78, .35, 1, .2]);
                    ary = K([0, 0, .14, -.45, .22, .58, .34, .58, .42, -.55, .64, .34, .78, .34, 1, 0]);
                    srx = K([0, -.4, .14, -1.2, .22, -.45, .34, -1.1, .42, -.45, .64, -2.58, .78, -1.92, .9, -.4, 1, -.25]);
                    alx = K([0, .3, .22, .6, .42, .6, .64, 1.68, .78, .98, 1, .15]);
                    aly = K([0, 0, .64, -.34, .78, -.34, 1, 0]);
                    llx = K([0, 0, .22, .42, .64, .72, .78, .58, 1, 0]);
                    lrx = K([0, 0, .22, -.38, .64, .56, .78, -.45, 1, 0]);
                    wingSpread = K([0, .3, .22, .7, .42, .75, .62, 1.0, .78, .95, 1, .2]);
                    wingFlap = p > .45 && p < .72 ? Math.Sin(time * 24) * .5 : 0;
                    double a1 = Hump((p - .18) / .1);
                    double a2 = Hump((p - .38) / .1);
                    double a3 = Hump((p - .74) / .12);
                    if (a1 > .02) Slash(a1, 0, 1.55, -standD + .25, .2, Math.PI / 2, -.5, 1.25);
                    else if (a2 > .02) Slash(a2, 0, 1.52, -standD + .25, -.2, Math.PI / 2, .5, 1.25);
                    else if (a3 > .02) Slash(a3, 0, 1.48, -standD + .18, 0, Math.PI / 2, 0, 1.45);
                    break;
                }
        }
        body.Transform = new Transform3D(Assets.Rot(brx, 0, 0) * Basis.FromScale(Vector3.One * 1.18f), new(0, (float)by, (float)bz));
        upper.Basis = Assets.Rot(ux, uy, 0); head.Basis = Assets.Rot(-ux * .35, -uy * .25, 0); armR.Basis = Assets.Rot(arx, ary, arz); armL.Basis = Assets.Rot(alx, aly, 0); legL.Basis = Assets.Rot(llx, 0, 0); legR.Basis = Assets.Rot(lrx, 0, 0);
        skirt.Basis = Assets.Rot(M.Clamp(-ux * .35 + (by > .15 ? .22 : 0), -.12, .32), uy * .38, 0);
        sword.Basis = Assets.Rot(srx, 0, srz) * Basis.FromScale(Vector3.One * 1.25f);
        double yaw = .88 * (1 - wingSpread) + .12 * wingSpread + wingFlap, pitch = .06 * (1 - wingSpread) - .18 * wingSpread, roll = -.1 * (1 - wingSpread) + .26 * wingSpread + wingFlap * .3; var size = Basis.FromScale(Vector3.One * 1.06f);
        wingL.Basis = Assets.Rot(pitch, yaw, roll) * size; wingR.Basis = Assets.Rot(pitch, -yaw, -roll) * size;
    }
}
