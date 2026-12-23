using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Runs the game: reads mouse, keyboard and controller, moves the world forward and draws it at the chunky low resolution.</summary>
public partial class Main : Node
{
    const double Step = 1.0 / 120, Sens = .0021; const int Rows = 270;
    readonly SubViewport view = new() { UseHdr2D = true, OwnWorld3D = true, RenderTargetUpdateMode = SubViewport.UpdateMode.Always, PositionalShadowAtlasSize = 4096, HandleInputLocally = false };
    readonly SubViewport[] glow = { new(), new() }; readonly TextureRect[] glowRect = { new(), new() }; readonly TextureRect screen = new(); readonly Hud hud = new();
    readonly ShaderMaterial final = Assets.Make("final");
    readonly Camera3D cam = new() { Fov = 68, Near = .12f, Far = 860 };
    Node3D? stage; Scenery scenery = null!; Lights lights = null!; GunView gun = null!; ParticleView particles = null!; Decals decals = null!; GibView gibs = null!; HarpoonView hook = null!; CrateView crates = null!; ShotView shots = null!; PlayerView body = null!; readonly ShaderMaterial post = Assets.Make("post"); readonly List<EnemyView> enemies = new();
    /// <summary>1 = the castle, 2 = the demon forest.</summary>
    public int Place = 1;
    public World World = null!; public PlayerInput? Script; public Camera3D Cam => cam; public SubViewport View => view;
    public readonly Pad Pad = new();
    double acc, lookX, lookY, shake, dip, flashT, lightT, time; Finisher? filmed; int side = 1; Vector3 pLight = Vector3.One * .5f;

    public override void _Ready()
    {
        view.Name = "World"; AddChild(view); view.AddChild(cam);
        cam.Environment = new Godot.Environment { BackgroundMode = Godot.Environment.BGMode.Color, BackgroundColor = Colors.Black, AmbientLightSource = Godot.Environment.AmbientSource.Disabled, ReflectedLightSource = Godot.Environment.ReflectionSource.Disabled, TonemapMode = Godot.Environment.ToneMapper.Linear };
        post.RenderPriority = -128;
        cam.AddChild(new MeshInstance3D { Mesh = new QuadMesh { Size = Vector2.One * 2, Material = post }, CustomAabb = new Aabb(Vector3.One * -5000, Vector3.One * 10000), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        // glow: half size, then quarter size
        for (int i = 0; i < 2; i++)
        {
            glow[i].UseHdr2D = true; glow[i].Disable3D = true; glow[i].RenderTargetUpdateMode = SubViewport.UpdateMode.Always; AddChild(glow[i]);
            var m = Assets.Make("bright", ("src", (i == 0 ? view : glow[0]).GetTexture()), ("keep", i == 0 ? 1f : 0f));
            glowRect[i].Texture = Assets.Tex("wood"); glowRect[i].ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize; glowRect[i].Material = m; glow[i].AddChild(glowRect[i]);
        }
        final.SetShaderParameter("near_glow", glow[0].GetTexture()); final.SetShaderParameter("wide_glow", glow[1].GetTexture());
        screen.Texture = view.GetTexture(); screen.Material = final; screen.TextureFilter = CanvasItem.TextureFilterEnum.Nearest; screen.ExpandMode = TextureRect.ExpandModeEnum.IgnoreSize; screen.MouseFilter = Control.MouseFilterEnum.Ignore; screen.SetAnchorsPreset(Control.LayoutPreset.FullRect);
        AddChild(screen); AddChild(hud);
        GetWindow().SizeChanged += Resize; Resize();
        uint seed = (uint)Random.Shared.Next(1, int.MaxValue); TestRig? rig = null;
        foreach (var a in OS.GetCmdlineUserArgs())
        {
            if (a.StartsWith("--seed=")) seed = uint.Parse(a[7..]);
            if (a.StartsWith("--level=")) Place = int.Parse(a[8..]);
            if (a.StartsWith("--test=")) rig = new TestRig(this, a[7..]);
        }
        NewRun(seed);
        if (rig != null) AddChild(rig); else Input.MouseMode = Input.MouseModeEnum.Captured;
    }
    void Resize()
    {
        var s = GetWindow().Size; int wide = Math.Max(16, (int)Math.Round((double)Rows * s.X / Math.Max(1, s.Y)));
        view.Size = new(wide, Rows);
        for (int i = 0; i < 2; i++) { glow[i].Size = new(wide >> i + 1, Rows >> i + 1); glowRect[i].Size = glow[i].Size; ((ShaderMaterial)glowRect[i].Material).SetShaderParameter("px", new Vector2(1f / glow[i].Size.X, 1f / glow[i].Size.Y)); }
    }

    public void NewRun(uint seed)
    {
        stage?.QueueFree(); enemies.Clear(); acc = shake = dip = flashT = time = lightT = 0;
        World = new World(seed, null, Place); RenderingServer.GlobalShaderParameterSet("lightness", Place == 2 ? 1.5925f : 1.183f); hud.W = World; stage = new Node3D(); view.AddChild(stage);
        var props = new CastleProps(World.Level);
        stage.AddChild(lights = new Lights(World.Level, props.Grates)); stage.AddChild(scenery = new Scenery(World, props));
        stage.AddChild(decals = new Decals(World.Level)); stage.AddChild(gibs = new GibView()); stage.AddChild(hook = new HarpoonView()); stage.AddChild(crates = new CrateView(World)); stage.AddChild(shots = new ShotView()); stage.AddChild(body = new PlayerView()); stage.AddChild(particles = new ParticleView(World.Particles));
        foreach (var e in World.Enemies) { var v = new EnemyView(e, World); enemies.Add(v); stage.AddChild(v); }
        gun?.QueueFree(); cam.AddChild(gun = new GunView());
        Listen(World.Bus); Pad.Stop(); Pad.Listen(World);
    }
    void Again() { NewRun((uint)Random.Shared.Next(1, int.MaxValue)); ignoreFire = true; }
    EnemyView? Of(Enemy e) => enemies.Find(v => v.E == e);
    void ShakeFrom(double x, double z, double amp) => shake += amp * Math.Max(0, 1 - M.Hypot(x - World.Player.X, z - World.Player.Z) / 22);
    void Listen(Bus bus)
    {
        static double Rnd() => Random.Shared.NextDouble();
        bus.On("enemy:wound", d => { var v = (WoundEvent)d!; Of(v.E)?.AddWound(v.W); });
        bus.On("enemy:sever", d => { var v = (SeverEvent)d!; Of(v.E)?.Sever(v.Part); });
        bus.On("enemy:armorBreak", d => { var v = (SeverEvent)d!; ShakeFrom(v.At.X, v.At.Z, .14); });
        bus.On("enemy:wingLost", d => { var v = (WingEvent)d!; Of(v.E)?.SeverWing(v.Side); });
        bus.On("projectile:impact", d => { var s = (Projectile)d!; if (s.Kind == "fireorb") lights.Burst(s.X, s.Y, s.Z, Lights.Fire, 30, 9, .35f); });
        bus.On("acid:sizzle", d => { var v = (V3)d!; lights.Burst(v.X, v.Y + .9, v.Z, new(.22f, 1, .16f), 42, 13, .4f); });
        bus.On("projectile:remove", d => shots.Remove((Projectile)d!));
        bus.On("enemy:die", d =>
        {
            var e = ((DieEvent)d!).E; if (e.Gibbed || !double.IsNaN(e.AcidT)) return;
            decals.Puddle(e.X, e.Z, e.Def.BloodPool, e.Y); for (int i = 0; i < 3; i++) decals.Floor(e.X + (Rnd() - .5) * 1.1, e.Z + (Rnd() - .5) * 1.1, .9 + Rnd() * .7, e.Y);
        });
        bus.On("enemy:gib", d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, .5); decals.Puddle(e.X, e.Z, 2.75, e.Y); });
        bus.On("gib:spawn", d => gibs.Add((Gib)d!)); bus.On("gib:remove", d => gibs.Remove((Gib)d!));
        bus.On("blood:splat", d => { var s = (SplatEvent)d!; decals.Floor(s.X, s.Z, s.Size, s.Y); });
        bus.On("blood:wallsplat", d => { var s = (SplatEvent)d!; decals.Wall(s.X, s.Y, s.Z, s.Nx, s.Nz, s.Size); });
        bus.On("blood:winggust", d => { var v = (GustEvent)d!; decals.Push(v); shake += .035 * v.Strength; });
        bus.On("blood:footprint", d => decals.Footprint((FootprintEvent)d!));
        bus.On("pellet:wall", d => { var h = (RayHit)d!; decals.Hole(h.X, h.Y, h.Z, h.Nx, h.Ny, h.Nz); });
        bus.On("weapon:fire", _ => { var p = World.Player; var f = p.Forward(); lights.Burst(p.X + f.X * .9, p.EyeY + f.Y * .9, p.Z + f.Z * .9, new(1, .78f, .45f), 40, 11, .09f); shake += .035; flashT = .14; });
        bus.On("harpoon:fire", _ => shake += .022);
        foreach (var (name, amp) in new[] { ("harpoon:hook", .16), ("harpoon:fling", .24), ("harpoon:wall", .08) }) bus.On(name, d => { var h = (Harpoon)d!; ShakeFrom(h.X, h.Z, amp); });
        foreach (var (name, amp) in new[] { ("enemy:crash", .35), ("enemy:charge", .08) }) bus.On(name, d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, amp); });
        bus.On("shockwave:spawn", d => { var s = (Shockwave)d!; lights.Burst(s.X, s.Y + 1, s.Z, new(.25f, 1, .15f), 90, 16, .7f); ShakeFrom(s.X, s.Z, .28); });
        bus.On("enemy:splat", d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, .52); });
        bus.On("crate:smash", d => crates.Smash((SmashEvent)d!)); bus.On("hud:message", d => hud.Say((string)d!));
        bus.On("exec:hit", d =>
        {
            var h = (ExecHitEvent)d!; bool heavy = h.Kind is "curbstomp" or "point_blank"; dip += heavy ? .1 : .04;
            shake += heavy ? h.Last ? .9 : .5 : h.Last || h.Kind is "decap" or "throat_cleave" ? .45 : .2; if (h.Kind == "point_blank" && h.Last) flashT = Math.Max(flashT, .16);
        });
        bus.On("player:hitconfirm", d => hud.Hit((bool)d!));
        bus.On("player:hurt", d => { double v = ((HurtEvent)d!).Dmg; shake += Math.Min(.5, v * .012); hud.Hurt(v); });
        bus.On("player:pitfall", _ => shake += .35);
        bus.On("player:land", d => { var l = (LandEvent)d!; shake += l.Heavy ? Math.Min(.28, .12 + l.Intensity * .16) : Math.Min(.12, l.Speed * .008); });
    }

    public override void _Input(InputEvent ev)
    {
        if (Script != null) return;
        if (ev is InputEventMouse or InputEventKey) Pad.Used = false;
        if (ev is InputEventMouseMotion m && Held) { lookX -= m.ScreenRelative.X * Sens; lookY -= m.ScreenRelative.Y * Sens; }
        else if (ev is InputEventMouseButton { Pressed: true })
        {
            if (!Held) { Input.MouseMode = Input.MouseModeEnum.Captured; ignoreFire = true; }
            else if (!World.Player.Alive && World.Player.DeathT > 1.2) Again();
        }
        else if (ev is InputEventKey { Pressed: true, Echo: false } k)
        {
            if (k.PhysicalKeycode == Key.Escape) { if (Held) Input.MouseMode = Input.MouseModeEnum.Visible; else GetTree().Quit(); }
            if (k.PhysicalKeycode == Key.E && Held) sword = true;
            if (k.PhysicalKeycode == Key.Q && Held) finish = true;
            if (k.PhysicalKeycode == Key.B && Held) letGo = true;
            if (k.PhysicalKeycode is Key.Key1 or Key.Key2) { Place = k.PhysicalKeycode == Key.Key1 ? 1 : 2; NewRun((uint)Random.Shared.Next(1, int.MaxValue)); } // castle or forest
            if (k.PhysicalKeycode == Key.F11) DisplayServer.WindowSetMode(DisplayServer.WindowGetMode() == DisplayServer.WindowMode.Fullscreen ? DisplayServer.WindowMode.Windowed : DisplayServer.WindowMode.Fullscreen);
        }
    }
    public bool TestMouse; // only for the key test, which has no window
    bool Held => TestMouse || Input.MouseMode == Input.MouseModeEnum.Captured;
    bool ignoreFire, sword, letGo, finish;
    PlayerInput Read(double dt)
    {
        var input = Hands(); input.LookYaw = lookX; input.LookPitch = lookY;
        bool go = Pad.Read(dt, World, ref input, ref sword, ref letGo, ref finish);
        if (go && !World.Player.Alive && World.Player.DeathT > 1.2) Again();
        if (!input.Fire && !input.Harpoon) ignoreFire = false; else if (ignoreFire) input.Fire = input.Harpoon = false;
        hud.Pad = Pad.Used; return input;
    }
    PlayerInput Hands()
    {
        static double K(Key a, Key b) => Input.IsPhysicalKeyPressed(a) || Input.IsPhysicalKeyPressed(b) ? 1 : 0;
        bool fire = Input.IsMouseButtonPressed(MouseButton.Left), pull = Input.IsMouseButtonPressed(MouseButton.Right);
        if (!Held) return new PlayerInput { Sword = sword, LetGo = letGo, Execute = finish };
        return new PlayerInput { MoveX = K(Key.D, Key.Right) - K(Key.A, Key.Left), MoveZ = K(Key.W, Key.Up) - K(Key.S, Key.Down), Fire = fire, Fly = Input.IsPhysicalKeyPressed(Key.Shift), Harpoon = pull, SlowMo = Input.IsPhysicalKeyPressed(Key.Ctrl), Sword = sword, LetGo = letGo, Execute = finish };
    }

    public override void _Process(double dt)
    {
        dt = Math.Min(dt, .1); var input = Script ?? Read(dt);
        double yaw = input.LookYaw, pitch = input.LookPitch; lookX = lookY = 0;
        acc += dt; int n = 0;
        while (acc >= Step && n < 6) { bool frozen = World.Hitstop > 0; World.Update(Step, input); input.LookYaw = input.LookPitch = 0; if (!frozen) input.Sword = input.LetGo = input.Execute = sword = letGo = finish = false; acc -= Step; n++; }
        if (n >= 6) acc = 0;
        if (n == 0) { lookX = yaw; lookY = pitch; } // nothing moved yet: keep the mouse movement for the next frame
        Draw(dt, yaw, pitch);
    }
    /// <summary>During a finisher the view swings out to your side and back, never through a wall. True while your body should be seen.</summary>
    bool Film(Finisher? x, double s)
    {
        if (x == null || x.FirstPerson) { filmed = null; return false; }
        static double Sm(double a, double b, double v) { double u = M.Clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }
        var pl = World.Player; var e = x.E; double p = x.P, blend = Sm(0, .13, p) * (1 - Sm(.88, 1, p)), fx = -Math.Sin(pl.Yaw), fz = -Math.Cos(pl.Yaw), rx = -fz, rz = fx, mx = pl.X * .46 + e.X * .54, mz = pl.Z * .46 + e.Z * .54, low = Math.Min(pl.Y, e.Y);
        double Clear(double dx, double dy, double dz, double y, double max) => World.Physics.Raycast(mx, y, mz, dx, dy, dz, max, out var h) ? h.T : max;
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
            "g_heart" => (1.36 + .52 * Sm(.25, .88, p), 3.55 + .55 * Sm(.68, .92, p), 1.52 + .3 * Sm(.68, .86, p), -.08 + .4 * Sm(.65, .9, p)),
            "g_jaw" => (1.32 + .42 * p, 3.38 - .25 * Sm(.25, .78, p), 1.5, -.2 + .35 * Sm(.55, .82, p)),
            _ => (1.3 + .38 * p, 3.75 - .3 * Sm(.55, .8, p), 1.55 + leap * .72, .25 + leap * .48),
        };
        double fy = low + focus, vx = (Math.Sin(ang) * side * rx + Math.Cos(ang) * fx) * dist, vz = (Math.Sin(ang) * side * rz + Math.Cos(ang) * fz) * dist, len = Math.Sqrt(vx * vx + up * up + vz * vz), t = Clear(vx / len, up / len, vz / len, fy, len + .38), k = t < len + .34 ? Math.Max(1.05, t - .36) / len : 1;
        double cx = mx + vx * k, cz = mz + vz * k, cy = Math.Max(low + .35, Math.Min(World.Level.CeilAtForY(cx, cz, low) - .28, fy + up * k)); static double Rnd() => Random.Shared.NextDouble() - .5;
        var at = new Vector3((float)(cx + Rnd() * s * .08), (float)(cy + Rnd() * s * .08), (float)(cz + Rnd() * s * .08)); var look = Basis.LookingAt(new Vector3((float)mx, (float)fy, (float)mz) - at);
        cam.Transform = new Transform3D(new Basis(cam.Quaternion.Slerp(look.GetRotationQuaternion(), (float)blend)), cam.Position.Lerp(at, (float)blend));
        return blend > .16;
    }
    public void Draw(double dt, double yaw, double pitch)
    {
        double real = dt, slow = World.SlowMo; dt *= World.TimeScale; time += dt; var p = World.Player;
        cam.Fov += (float)((68 - slow * 6.5 - cam.Fov) * Math.Min(1, real * 16)); post.SetShaderParameter("lift", (float)(1 + slow * .068)); static double Rnd() => Random.Shared.NextDouble() - .5;
        shake = Math.Max(0, shake - real * 1.6); dip *= Math.Max(0, 1 - 7 * dt); double s = Math.Min(.6, shake), dead = p.Alive ? 0 : Math.Min(1, p.DeathT * 1.5);
        cam.Transform = new Transform3D(Basis.FromEuler(new Vector3((float)(p.Pitch + p.KickPitch - dip - dead * .25 + Rnd() * s * .02), (float)p.Yaw, (float)(p.KickRoll + p.ExecRoll + Math.Sin(p.BobPhase) * .004 * p.BobAmp + dead * .55 + Rnd() * s * .02))),
            new((float)(p.X - Math.Sin(p.Yaw) * Math.Cos(p.Pitch) * p.ExecPush + Rnd() * s * .05), (float)(p.EyeY + Math.Sin(p.Pitch) * p.ExecPush + Math.Abs(Math.Sin(p.BobPhase)) * .05 * p.BobAmp + Rnd() * s * .05), (float)(p.Z - Math.Cos(p.Yaw) * Math.Cos(p.Pitch) * p.ExecPush)));
        if (body.Visible = Film(World.Exec, s)) body.Update(p, World.Exec!, time);
        lights.Update(time, dt, p, World.Shots.List);
        if ((lightT -= dt) <= 0) { lightT = .12; pLight = lights.Sample(p.X, p.Y + 1.4, p.Z); }
        flashT = Math.Max(0, flashT - dt); float f = (float)(flashT / .14 * 3.4); particles.SetLight(pLight + new Vector3(.38f, .26f, .14f) * f); particles.Update();
        decals.Update(dt); double range = World.Level.IsOutdoorAt(p.X, p.Z) ? 130 : 72; scenery.Update(time, range);
        foreach (var v in enemies) if (M.Hypot(v.E.X - p.X, v.E.Z - p.Z) < range) v.Update(time, dt); else v.Visible = false;
        gibs.Update(World.Gibs.Bodies); hook.Update(World.Hook); crates.Update(dt, range); shots.Update(World.Shots, time); gun.Update(real, dt, World, time, yaw, pitch); hud.Tick(real);
    }
}
