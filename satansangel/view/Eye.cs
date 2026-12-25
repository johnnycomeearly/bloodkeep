using System;
using Godot;
namespace Bloodkeep;

/// <summary>What one player sees: a camera with the weapon in front of it, the lights around that player, the shaking and flashing, and the numbers on top.
/// Alone it fills the whole screen; with two players each has half.</summary>
public sealed partial class Eye : Control
{
    /// <summary>Things that only one of the two may see have their own mark; everything else has mark 1.</summary>
    const uint Both = 1; public readonly uint Own; uint Other => 6 & ~Own;
    public readonly int Id; public readonly Hud Hud; public readonly Camera3D Cam = new() { Fov = 68, Near = .12f, Far = 860 };
    public readonly SubViewport View = new() { UseHdr2D = true, RenderTargetUpdateMode = SubViewport.UpdateMode.Always, PositionalShadowAtlasSize = 4096, UseOcclusionCulling = true, HandleInputLocally = false };
    readonly SubViewport[] glow = { new(), new() }; readonly TextureRect[] glowRect = { new(), new() }; readonly TextureRect screen = new(); readonly ShaderMaterial final = Assets.Make("final"), post = Assets.Make("post");
    World world = null!; public Seat Seat = null!; /// <summary>Whose eyes these are: your own, or in a deathmatch somebody else's while you are dead.</summary>
    public Seat Seen => world.Match != null && !world.Split ? world.Lead : Seat; public Lights Lights = null!; GunView? gun; PlayerView body = null!; HarpoonView hook = null!;
    public double Shake, Dip, FlashT; Finisher? filmed; int side = 1; bool shown;

    /// <summary>first = the eye that owns the world; a second one looks into the same world.</summary>
    public Eye(int id, Eye? first)
    {
        Id = id; Own = 2u << id; Hud = new Hud(id); MouseFilter = MouseFilterEnum.Ignore; View.Name = "World" + id; AddChild(View); if (first == null) View.OwnWorld3D = true; else View.World3D = first.View.FindWorld3D();
        View.AddChild(Cam); Cam.CullMask = Both | Own;
        Cam.Environment = new Godot.Environment { BackgroundMode = Godot.Environment.BGMode.Color, BackgroundColor = Colors.Black, AmbientLightSource = Godot.Environment.AmbientSource.Disabled, ReflectedLightSource = Godot.Environment.ReflectionSource.Disabled, TonemapMode = Godot.Environment.ToneMapper.Linear };
        post.RenderPriority = -128;
        Cam.AddChild(new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One * 2, Material = post }, CustomAabb = new Aabb(Vector3.One * -5000, Vector3.One * 10000), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, Layers = Own });
        // glow: half size, then quarter size
        for (int i = 0; i < 2; i++)
        {
            glow[i].UseHdr2D = true; glow[i].Disable3D = true; glow[i].RenderTargetUpdateMode = SubViewport.UpdateMode.Always; AddChild(glow[i]);
            var m = Assets.Make("bright", ("src", (i == 0 ? View : glow[0]).GetTexture()), ("keep", i == 0 ? 1f : 0f));
            glowRect[i].Texture = Assets.Tex("wood"); glowRect[i].ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize; glowRect[i].Material = m; glow[i].AddChild(glowRect[i]);
        }
        final.SetShaderParameter("near_glow", glow[0].GetTexture()); final.SetShaderParameter("wide_glow", glow[1].GetTexture());
        screen.Texture = View.GetTexture(); screen.Material = final; screen.TextureFilter = TextureFilterEnum.Nearest; screen.ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize; screen.MouseFilter = MouseFilterEnum.Ignore; screen.SetAnchorsPreset(LayoutPreset.FullRect);
        AddChild(screen); AddChild(Hud);
    }
    /// <summary>Which part of the screen this is (0 to 1), and how many pixels it is drawn with.</summary>
    public void Place(Rect2 part, Vector2I pixels)
    {
        AnchorLeft = part.Position.X; AnchorTop = part.Position.Y; AnchorRight = part.End.X; AnchorBottom = part.End.Y; OffsetLeft = OffsetTop = OffsetRight = OffsetBottom = 0; View.Size = pixels;
        for (int i = 0; i < 2; i++) { glow[i].Size = new(Math.Max(1, pixels.X >> i + 1), Math.Max(1, pixels.Y >> i + 1)); glowRect[i].Size = glow[i].Size; ((ShaderMaterial)glowRect[i].Material).SetShaderParameter("px", new Vector2(1f / glow[i].Size.X, 1f / glow[i].Size.Y)); }
        View.ScreenSpaceAA = Settings.Smooth ? Viewport.ScreenSpaceAAEnum.Fxaa : Viewport.ScreenSpaceAAEnum.Disabled;
    }
    /// <summary>A new run: put everything of this player into the world.</summary>
    public void Enter(World w, Node3D stage, Scenery scenery, System.Collections.Generic.List<Grate> grates)
    {
        world = w; Seat = w.Online ? w.You : w.Seats[Id]; Shake = Dip = FlashT = 0; filmed = null; shown = false; gun?.Free(); Hud.W = w; Hud.Seat = Seat; Hud.Map.Big = false; post.SetShaderParameter("land", scenery.Land);
        stage.AddChild(Lights = new Lights(w.Level, grates, Own, ~Other)); stage.AddChild(hook = new HarpoonView()); stage.AddChild(body = new PlayerView()); Assets.Layers(body, Other); Cam.AddChild(gun = new GunView()); Assets.Layers(gun, Own);
    }
    /// <summary>The slow drift behind the title.</summary>
    public void Drift(Vector3 at, Vector3 to) { Cam.Fov = 68; Cam.LookAtFromPosition(at, to); post.SetShaderParameter("lift", 1f); gun!.Visible = body.Visible = false; Hud.White = 0; }
    static double Rnd() => Random.Shared.NextDouble() - .5;

    /// <summary>During a finisher the view swings out to your side and back, never through a wall. True while your body should be seen.</summary>
    public Vector3[] Joints => body.Joints();
    bool Film(Finisher? x, double s)
    {
        if (x == null || x.FirstPerson) { filmed = null; return false; }
        static double Sm(double a, double b, double v) { double u = M.Clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }
        var pl = Seat.P; var e = x.E; double p = x.P, blend = Sm(0, .13, p) * (1 - Sm(.88, 1, p)), fx = -Math.Sin(pl.Yaw), fz = -Math.Cos(pl.Yaw), rx = -fz, rz = fx, mx = pl.X * .46 + e.X * .54, mz = pl.Z * .46 + e.Z * .54, low = Math.Min(pl.Y, e.Y);
        double Clear(double dx, double dy, double dz, double y, double max) => world.Physics.Raycast(mx, y, mz, dx, dy, dz, max, out var h) ? h.T : max;
        // the roomier side, once for each finisher
        if (filmed != x) { filmed = x; side = Clear(rx, 0, rz, low + 1.25, 3.4) >= Clear(-rx, 0, -rz, low + 1.25, 3.4) - .35 ? 1 : -1; }
        double leap = Sm(.44, .64, p) * (1 - Sm(.68, .82, p));
        // angle around the two of you, distance, height of what it looks at, height above that
        var (ang, dist, focus, up) = x.Kind switch
        {
            "stab" => (1.46 - .48 * Sm(.2, .65, p), 2.58 - .36 * Sm(.22, .62, p), 1.12, .16),
            "decap" => (1.22 + .46 * Sm(.25, .75, p), 2.48 - .22 * Sm(.35, .6, p), 1.38, .2),
            "spine_rip" => (1.88 - .46 * Sm(.2, .75, p), 2.68 - .28 * Sm(.25, .72, p), 1.15, -.1 + .38 * Sm(.3, .72, p)),
            "throat_cleave" => (1.34 + .44 * Sm(.2, .7, p), 2.45 - .28 * Sm(.3, .62, p), 1.3, .12),
            "gut_impale" => (1.54 - .24 * Sm(.2, .82, p), 2.66 - .18 * Sm(.2, .65, p), 1.06, .08),
            "point_blank" => (1.32 + .34 * Sm(.55, .8, p), 2.38 + .32 * Sm(.58, .78, p), 1.18, .06),
            "g_heart" => (1.44 + .40 * Sm(.25, .88, p), 3.0 + .5 * Sm(.68, .92, p), 1.52 + .3 * Sm(.68, .86, p), -.08 + .4 * Sm(.65, .9, p)),
            "g_jaw" => (1.50 + .34 * p, 3.05 - .25 * Sm(.25, .78, p), 1.5, -.2 + .35 * Sm(.55, .82, p)),
            "g_devil" => (1.92 + .3 * p, 4.3 - .3 * Sm(.55, .85, p), 2.3 + .4 * Sm(.6, .76, p), 1.45 + .3 * Sm(.6, .76, p)),
            _ => (1.42 + .34 * p, 3.3 - .3 * Sm(.55, .8, p), 1.55 + leap * .72, .25 + leap * .48),
        };
        double fy = low + focus, vx = (Math.Sin(ang) * side * rx + Math.Cos(ang) * fx) * dist, vz = (Math.Sin(ang) * side * rz + Math.Cos(ang) * fz) * dist, len = Math.Sqrt(vx * vx + up * up + vz * vz), t = Clear(vx / len, up / len, vz / len, fy, len + .38), k = t < len + .34 ? Math.Max(1.05, t - .36) / len : 1;
        double cx = mx + vx * k, cz = mz + vz * k, cy = Math.Max(low + .35, Math.Min(world.Level.CeilAtForY(cx, cz, low) - .28, fy + up * k));
        var at = new Vector3((float)(cx + Rnd() * s * .08), (float)(cy + Rnd() * s * .08), (float)(cz + Rnd() * s * .08)); var look = Basis.LookingAt(new Vector3((float)mx, (float)fy, (float)mz) - at);
        Cam.Transform = new Transform3D(new Basis(Cam.Quaternion.Slerp(look.GetRotationQuaternion(), (float)blend)), Cam.Position.Lerp(at, (float)blend));
        return blend > .16;
    }
    public void Refresh(double real, double dt, double time, double yaw, double pitch)
    {
        var seen = Seen; double slow = seen.Slow; var p = seen.P; var level = world.Level;
        gun!.Visible = true; Cam.Fov += (float)((68 - slow * 6.5 - Cam.Fov) * Math.Min(1, real * 16)); post.SetShaderParameter("lift", (float)(1 + slow * .068));
        Shake = Math.Max(Math.Max(0, Shake - real * 1.6), world.Scene?.Shake ?? 0); Dip *= Math.Max(0, 1 - 7 * dt); double s = Math.Min(.6, Shake), dead = p.Alive ? 0 : Math.Min(1, p.DeathT * 1.5);
        Cam.Transform = new Transform3D(Basis.FromEuler(new Vector3((float)(p.Pitch + p.KickPitch - Dip - dead * .25 + Rnd() * s * .02), (float)p.Yaw, (float)(p.KickRoll + p.ExecRoll + p.Limp + Math.Sin(p.BobPhase) * .004 * p.BobAmp + dead * .55 + Rnd() * s * .02))),
            new((float)(p.X - Math.Sin(p.Yaw) * Math.Cos(p.Pitch) * p.ExecPush + Rnd() * s * .05), (float)(p.EyeY + Math.Sin(p.Pitch) * p.ExecPush + Math.Abs(Math.Sin(p.BobPhase)) * .05 * p.BobAmp + Rnd() * s * .05), (float)(p.Z - Math.Cos(p.Yaw) * Math.Cos(p.Pitch) * p.ExecPush)));
        // your own body is only for the other player to see, except from the side during a finisher
        bool film = Film(Seat.Exec, s); if (film != shown) { shown = film; Assets.Layers(body, film ? Both : Other); }
        if (body.Visible = film || world.Coop && !world.Online && p.Alive) { if (Seat.Exec is { FirstPerson: false } x) body.Update(p, x, time); else body.Walk(Seat, time); }
        FlashT = Math.Max(0, FlashT - dt); hook.Update(Seat.Hook); if (world.Match != null) gun.Visible = p.Alive; world.As(seen, () => gun.Update(real, dt, world, time, seen == Seat ? yaw : 0, seen == Seat ? pitch : 0)); Hud.White = HeavenView.White(level, Cam.Position); Hud.Tick(real);
    }
}
