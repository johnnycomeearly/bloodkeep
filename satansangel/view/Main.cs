using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Runs the game: reads mouse and keyboard, moves the world forward and draws it at the chunky low resolution.</summary>
public partial class Main : Node
{
    const double Step = 1.0 / 120, Sens = .0021; const int Rows = 270;
    readonly SubViewport view = new() { UseHdr2D = true, OwnWorld3D = true, RenderTargetUpdateMode = SubViewport.UpdateMode.Always, PositionalShadowAtlasSize = 4096, HandleInputLocally = false };
    readonly SubViewport[] glow = { new(), new() }; readonly TextureRect[] glowRect = { new(), new() }; readonly TextureRect screen = new(); readonly Hud hud = new();
    readonly ShaderMaterial final = Assets.Make("final");
    readonly Camera3D cam = new() { Fov = 68, Near = .12f, Far = 860 };
    Node3D? stage; Scenery scenery = null!; Lights lights = null!; GunView gun = null!; ParticleView particles = null!; Decals decals = null!; GibView gibs = null!; HarpoonView hook = null!; CrateView crates = null!; ShotView shots = null!; readonly ShaderMaterial post = Assets.Make("post"); readonly List<EnemyView> enemies = new();
    public World World = null!; public PlayerInput? Script; public Camera3D Cam => cam; public SubViewport View => view;
    double acc, lookX, lookY, shake, flashT, lightT, time; Vector3 pLight = Vector3.One * .5f;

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
        stage?.QueueFree(); enemies.Clear(); acc = shake = flashT = time = lightT = 0;
        World = new World(seed); hud.W = World; stage = new Node3D(); view.AddChild(stage);
        var props = new CastleProps(World.Level);
        stage.AddChild(lights = new Lights(World.Level, props.Grates)); stage.AddChild(scenery = new Scenery(World, props));
        stage.AddChild(decals = new Decals(World.Level)); stage.AddChild(gibs = new GibView()); stage.AddChild(hook = new HarpoonView()); stage.AddChild(crates = new CrateView(World)); stage.AddChild(shots = new ShotView()); stage.AddChild(particles = new ParticleView(World.Particles));
        foreach (var e in World.Enemies) { var v = new EnemyView(e, World); enemies.Add(v); stage.AddChild(v); }
        gun?.QueueFree(); cam.AddChild(gun = new GunView());
        Listen(World.Bus);
    }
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
        bus.On("projectile:remove", d => shots.Remove((Projectile)d!));
        bus.On("enemy:die", d =>
        {
            var e = ((DieEvent)d!).E; if (e.Gibbed) return;
            decals.Puddle(e.X, e.Z, e.Def.BloodPool, e.Y); for (int i = 0; i < 3; i++) decals.Floor(e.X + (Rnd() - .5) * 1.1, e.Z + (Rnd() - .5) * 1.1, .9 + Rnd() * .7, e.Y);
        });
        bus.On("enemy:gib", d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, .5); decals.Puddle(e.X, e.Z, 2.75, e.Y); });
        bus.On("gib:spawn", d => gibs.Add((Gib)d!)); bus.On("gib:remove", d => gibs.Remove((Gib)d!));
        bus.On("blood:splat", d => { var s = (SplatEvent)d!; decals.Floor(s.X, s.Z, s.Size, s.Y); });
        bus.On("blood:wallsplat", d => { var s = (SplatEvent)d!; decals.Wall(s.X, s.Y, s.Z, s.Nx, s.Nz, s.Size); });
        bus.On("blood:footprint", d => decals.Footprint((FootprintEvent)d!));
        bus.On("pellet:wall", d => { var h = (RayHit)d!; decals.Hole(h.X, h.Y, h.Z, h.Nx, h.Ny, h.Nz); });
        bus.On("weapon:fire", _ => { var p = World.Player; var f = p.Forward(); lights.Burst(p.X + f.X * .9, p.EyeY + f.Y * .9, p.Z + f.Z * .9, new(1, .78f, .45f), 40, 11, .09f); shake += .035; flashT = .14; });
        bus.On("harpoon:fire", _ => shake += .022);
        foreach (var (name, amp) in new[] { ("harpoon:hook", .16), ("harpoon:fling", .24), ("harpoon:wall", .08) }) bus.On(name, d => { var h = (Harpoon)d!; ShakeFrom(h.X, h.Z, amp); });
        foreach (var (name, amp) in new[] { ("enemy:crash", .35), ("enemy:charge", .08) }) bus.On(name, d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, amp); });
        bus.On("shockwave:spawn", d => { var s = (Shockwave)d!; lights.Burst(s.X, s.Y + 1, s.Z, new(.25f, 1, .15f), 90, 16, .7f); ShakeFrom(s.X, s.Z, .28); });
        bus.On("enemy:splat", d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, .52); });
        bus.On("crate:smash", d => crates.Smash((SmashEvent)d!)); bus.On("hud:message", d => hud.Say((string)d!));
        bus.On("player:hitconfirm", d => hud.Hit((bool)d!));
        bus.On("player:hurt", d => { double v = ((HurtEvent)d!).Dmg; shake += Math.Min(.5, v * .012); hud.Hurt(v); });
        bus.On("player:pitfall", _ => shake += .35);
        bus.On("player:land", d => { var l = (LandEvent)d!; shake += l.Heavy ? Math.Min(.28, .12 + l.Intensity * .16) : Math.Min(.12, l.Speed * .008); });
    }

    public override void _Input(InputEvent ev)
    {
        if (Script != null) return;
        if (ev is InputEventMouseMotion m && Held) { lookX -= m.ScreenRelative.X * Sens; lookY -= m.ScreenRelative.Y * Sens; }
        else if (ev is InputEventMouseButton { Pressed: true })
        {
            if (!Held) { Input.MouseMode = Input.MouseModeEnum.Captured; ignoreFire = true; }
            else if (!World.Player.Alive && World.Player.DeathT > 1.2) { NewRun((uint)Random.Shared.Next(1, int.MaxValue)); ignoreFire = true; }
        }
        else if (ev is InputEventKey { Pressed: true, Echo: false } k)
        {
            if (k.PhysicalKeycode == Key.Escape) { if (Held) Input.MouseMode = Input.MouseModeEnum.Visible; else GetTree().Quit(); }
            if (k.PhysicalKeycode == Key.E) sword = true;
            if (k.PhysicalKeycode == Key.B) letGo = true;
            if (k.PhysicalKeycode == Key.F11) DisplayServer.WindowSetMode(DisplayServer.WindowGetMode() == DisplayServer.WindowMode.Fullscreen ? DisplayServer.WindowMode.Windowed : DisplayServer.WindowMode.Fullscreen);
        }
    }
    public bool TestMouse; // only for the key test, which has no window
    bool Held => TestMouse || Input.MouseMode == Input.MouseModeEnum.Captured;
    bool ignoreFire, sword, letGo;
    PlayerInput Read()
    {
        static double K(Key a, Key b) => Input.IsPhysicalKeyPressed(a) || Input.IsPhysicalKeyPressed(b) ? 1 : 0;
        bool fire = Input.IsMouseButtonPressed(MouseButton.Left), pull = Input.IsMouseButtonPressed(MouseButton.Right); if (!fire && !pull) ignoreFire = false;
        if (!Held) { sword = letGo = false; return default; }
        return new PlayerInput { MoveX = K(Key.D, Key.Right) - K(Key.A, Key.Left), MoveZ = K(Key.W, Key.Up) - K(Key.S, Key.Down), Fire = fire && !ignoreFire, Fly = Input.IsPhysicalKeyPressed(Key.Shift), Harpoon = pull && !ignoreFire, SlowMo = Input.IsPhysicalKeyPressed(Key.Ctrl), Sword = sword, LetGo = letGo };
    }

    public override void _Process(double dt)
    {
        dt = Math.Min(dt, .1); var input = Script ?? Read(); if (Script == null) { input.LookYaw = lookX; input.LookPitch = lookY; }
        double yaw = input.LookYaw, pitch = input.LookPitch; lookX = lookY = 0;
        acc += dt; int n = 0;
        while (acc >= Step && n < 6) { bool frozen = World.Hitstop > 0; World.Update(Step, input); input.LookYaw = input.LookPitch = 0; if (!frozen) input.Sword = input.LetGo = sword = letGo = false; acc -= Step; n++; }
        if (n >= 6) acc = 0;
        if (n == 0) { lookX = yaw; lookY = pitch; } // nothing moved yet: keep the mouse movement for the next frame
        Draw(dt, yaw, pitch);
    }
    public void Draw(double dt, double yaw, double pitch)
    {
        double real = dt, slow = World.SlowMo; dt *= World.TimeScale; time += dt; var p = World.Player;
        cam.Fov += (float)((68 - slow * 6.5 - cam.Fov) * Math.Min(1, real * 16)); post.SetShaderParameter("lift", (float)(1 + slow * .068)); static double Rnd() => Random.Shared.NextDouble() - .5;
        shake = Math.Max(0, shake - real * 1.6); double s = Math.Min(.6, shake), dead = p.Alive ? 0 : Math.Min(1, p.DeathT * 1.5);
        cam.Transform = new Transform3D(Basis.FromEuler(new Vector3((float)(p.Pitch + p.KickPitch - dead * .25 + Rnd() * s * .02), (float)p.Yaw, (float)(p.KickRoll + Math.Sin(p.BobPhase) * .004 * p.BobAmp + dead * .55 + Rnd() * s * .02))),
            new((float)(p.X + Rnd() * s * .05), (float)(p.EyeY + Math.Abs(Math.Sin(p.BobPhase)) * .05 * p.BobAmp + Rnd() * s * .05), (float)p.Z));
        lights.Update(time, dt, p, World.Shots.List);
        if ((lightT -= dt) <= 0) { lightT = .12; pLight = lights.Sample(p.X, p.Y + 1.4, p.Z); }
        flashT = Math.Max(0, flashT - dt); float f = (float)(flashT / .14 * 3.4); particles.SetLight(pLight + new Vector3(.38f, .26f, .14f) * f); particles.Update();
        decals.Update(dt); double range = World.Level.IsOutdoorAt(p.X, p.Z) ? 130 : 72; scenery.Update(time, range);
        foreach (var v in enemies) if (M.Hypot(v.E.X - p.X, v.E.Z - p.Z) < range) v.Update(time, dt); else v.Visible = false;
        gibs.Update(World.Gibs.Bodies); hook.Update(World.Hook); crates.Update(dt, range); shots.Update(World.Shots, time); gun.Update(real, World, time, yaw, pitch); hud.Tick(real);
    }
}
