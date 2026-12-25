using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Which screen is up: the title, the game itself, the pause menu, or one of the two end screens.</summary>
public enum Mode { Title, Playing, Paused, Dead, Won }

/// <summary>Runs the game: reads mouse, keyboard and controller, moves the world forward and draws it at the chunky low resolution.</summary>
public partial class Main : Node
{
    const double Step = 1.0 / 120, Sens = .0021;
    readonly Eye[] eyes = new Eye[2]; readonly ColorRect split = new() { Color = new Color("3a261d"), MouseFilter = Control.MouseFilterEnum.Ignore, Visible = false }; public readonly Menu Menu; public readonly Speaker Speaker = new(); public Sounds Sounds => Speaker.Sounds; public Main() => Menu = new(this);
    /// <summary>The screens in use: one, or two with two players.</summary>
    public List<Eye> Eyes { get; } = new(); /// <summary>The screen of the player something is happening to.</summary>
    void Mine(Action<Eye> act) { if (World.Online) { if (World.Me == World.You) act(eyes[0]); } else if (World.Me.Id < 2 && eyes[World.Me.Id] is { } e) act(e); }
    Node3D? stage; Scenery scenery = null!; ParticleView particles = null!; Decals decals = null!; GibView gibs = null!; CrateView crates = null!; ShotView shots = null!; BubbleView? bubbles; readonly List<PlayerView> fighters = new(); readonly List<(Seat Of, HarpoonView View)> hooks = new(); readonly List<EnemyView> enemies = new();
    /// <summary>Where a new run starts: 1 = the castle, 2 = the demon forest, 3 = the moon towers, 4 = the golden clouds, 5 = hell.</summary>
    public int Place = 1; public Mode Now { get; private set; } = Mode.Title; public int Foes { get; private set; } double endT, tour, tourY = double.NaN; bool testing; /// <summary>Two players, each with half the screen.</summary>
    public bool Coop { get; private set; } /// <summary>A deathmatch is on: this many players and computer opponents of this strength. (The choice itself is made in the menu.)</summary>
    public MatchSetup? Match { get; private set; }
    /// <summary>The online room you are in, and what is being played there.</summary>
    public Online? Net { get; private set; } Setup? net;
    public World World = null!; public PlayerInput? Script; public PlayerInput Script2; public Camera3D Cam => eyes[0].Cam; public SubViewport View => eyes[0].View; public Hud Hud => eyes[0].Hud;
    /// <summary>The controllers of the first and the second player.</summary>
    public readonly Pad Pad = new(), Pad2 = new() { Slot = 1 };
    double acc, lookX, lookY, lookX2, lookY2, lightT, time, day; float light, shownDay; Vector3 pLight = Vector3.One * .5f;

    public override void _Ready()
    {
        AddChild(eyes[0] = new Eye(0, null)); eyes[0].SetAnchorsPreset(Control.LayoutPreset.FullRect); Eyes.Add(eyes[0]); AddChild(split); AddChild(Menu); AddChild(Speaker);
        uint seed = (uint)Random.Shared.Next(1, int.MaxValue); TestRig? rig = null;
        foreach (var a in OS.GetCmdlineUserArgs())
        {
            if (a.StartsWith("--seed=")) seed = uint.Parse(a[7..]);
            if (a.StartsWith("--level=")) Place = int.Parse(a[8..]);
            if (a == "--coop") Coop = true;
            if (a.StartsWith("--match=")) { var n = a[8..].Split(','); Match = new MatchSetup { Bots = int.Parse(n[0]), Hard = int.Parse(n[1]) }; }
            if (a.StartsWith("--test=")) rig = new TestRig(this, a[7..]);
        }
        if (Coop && Match != null) Match.Humans = 2; if (testing = rig != null) Settings.File = ""; Settings.Load(); GetWindow().SizeChanged += Resize; Apply();
        NewRun(seed); if (rig != null) AddChild(rig); else Now = Mode.Title;
    }
    void Resize()
    {
        var s = GetWindow().Size; int tall = Settings.RowsOn(s.Y), wide = Math.Max(16, (int)Math.Round((double)tall * s.X / Math.Max(1, s.Y))); bool beside = Settings.Beside;
        if (Eyes.Count < 2) eyes[0].Place(new(0, 0, 1, 1), new(wide, tall));
        else for (int i = 0; i < 2; i++) eyes[i].Place(beside ? new(i * .5f, 0, .5f, 1) : new(0, i * .5f, 1, .5f), beside ? new(wide / 2, tall) : new(wide, tall / 2));
        // the line between the two halves
        split.Visible = Coop && Now != Mode.Title; split.AnchorLeft = split.AnchorRight = beside ? .5f : 0; split.AnchorTop = split.AnchorBottom = beside ? 0 : .5f; if (beside) split.AnchorBottom = 1; else split.AnchorRight = 1;
        split.OffsetLeft = beside ? -1 : 0; split.OffsetRight = beside ? 1 : 0; split.OffsetTop = beside ? 0 : -1; split.OffsetBottom = beside ? 0 : 1;
    }

    /// <summary>Makes what the settings say come true.</summary>
    public void Apply()
    {
        Resize(); Sounds.SetVolume(Settings.Volume, Settings.Music);
        if (testing || Engine.IsEmbeddedInEditor()) return; bool full = DisplayServer.WindowGetMode() is DisplayServer.WindowMode.Fullscreen or DisplayServer.WindowMode.ExclusiveFullscreen;
        if (full != Settings.Fullscreen) DisplayServer.WindowSetMode(Settings.Fullscreen ? DisplayServer.WindowMode.Fullscreen : DisplayServer.WindowMode.Windowed);
    }

    // ---- what the menus ask for
    static uint Any => (uint)Random.Shared.Next(1, int.MaxValue);
    /// <summary>A menu is up and wants the mouse, the keys and the controller. The end screens wait a moment first.</summary>
    public bool MenuUp => Now is Mode.Title or Mode.Paused || Now == Mode.Dead && endT > .65 || Now == Mode.Won && endT > .9;
    public string Room => World.Level.RegionAt(World.Player.X, World.Player.Z)?.Name is { Length: > 0 } n ? n : "Castle Drawbridge";
    /// <summary>From the title straight into the castle that is already there.</summary>
    public void Start() { Now = Mode.Playing; ignoreFire = ignoreFire2 = true; Eyes.ForEach(e => e.Hud.Banner()); }
    /// <summary>From the title into a new castle with two players.</summary>
    public void StartCoop() { Coop = true; Match = null; Play(1); } /// <summary>From the title into a deathmatch; with two humans each gets half the screen.</summary>
    public void StartMatch(int level, MatchSetup setup) { Match = setup; Coop = setup.Humans == 2; Play(level); }
    public void Play(int level) { if (Net is { Host: true }) { Net.Start(level); return; } Place = level; NewRun(Any); ignoreFire = ignoreFire2 = true; }
    /// <summary>After dying (or with Restart) you start again in the level you were in; after winning, in the castle.</summary>
    public void Again() => Play(World.Won && Match == null ? 1 : World.Level.Index);
    public void Title(uint seed = 0) { Hang(); Place = 1; Coop = false; Match = null; net = null; NewRun(seed > 0 ? seed : Any); Now = Mode.Title; }
    /// <summary>Opens an online room (where = ""), or knocks on the door of one: a code or an address.</summary>
    public void Connect(string where)
    {
        Hang(); try { Net = new Online(where == "", where == "" ? Finder.NewCode() : where, Finder.OnlyThisPc); } catch (System.Net.Sockets.SocketException) { Menu.Room("THIS PC HAS NO NETWORK."); return; }
        Net.Begin = s => { net = s; Match = s.Match; Coop = false; Place = s.Level; NewRun(s.Seed); ignoreFire = true; }; Net.Halt = Lobby;
        Net.Over = why => { Net = null; if (net != null) Title(); Menu.Room(why); };
    }
    /// <summary>Everybody back to the room; the castle drifts by behind it again.</summary>
    void Lobby() { var keep = Net; Net = null; Title(); Net = keep; Menu.Room(""); }
    public void BackToRoom() { Net!.Stop(); Lobby(); }
    /// <summary>Leaves the room.</summary>
    public void Hang() { Net?.Dispose(); Net = null; }
    public override void _ExitTree() => Hang();
    public void Pause() { if (Now != Mode.Playing) return; Now = Mode.Paused; Quiet(); Menu.Reset(); }
    void Quiet() { Pad.Stop(); Pad2.Stop(); }
    public void Resume() { Now = Mode.Playing; ignoreFire = ignoreFire2 = true; sword = letGo = finish = sword2 = letGo2 = finish2 = false; lookX = lookY = lookX2 = lookY2 = 0; }

    public void NewRun(uint seed)
    {
        Now = Mode.Playing; endT = 0; tourY = double.NaN; sword = letGo = finish = sword2 = letGo2 = finish2 = false; lookX = lookY = lookX2 = lookY2 = 0;
        stage?.Free(); enemies.Clear(); fighters.Clear(); hooks.Clear(); bubbles = null; acc = time = lightT = 0;
        // the second screen comes and goes with the second player
        if (Coop && eyes[1] == null) { AddChild(eyes[1] = new Eye(1, eyes[0])); MoveChild(eyes[1], 1); Eyes.Add(eyes[1]); } else if (!Coop && eyes[1] != null) { Eyes.Remove(eyes[1]); eyes[1].Free(); eyes[1] = null!; } Resize();
        World = new World(seed, null, Place, Match == null && (Coop || net != null), Match, net?.Local ?? -1); day = Place == 4 ? 1 : 0; light = shownDay = -1; Daylight(); Menu.Reset(); Foes = World.Enemies.Count; stage = new Node3D(); View.AddChild(stage);
        var props = new CastleProps(World.Level); stage.AddChild(scenery = new Scenery(World, props));
        foreach (var e in Eyes) { e.Enter(World, stage, scenery, props.Grates); e.Hud.Banner(); }
        stage.AddChild(decals = new Decals(World.Level)); stage.AddChild(gibs = new GibView()); stage.AddChild(crates = new CrateView(World)); stage.AddChild(shots = new ShotView()); stage.AddChild(particles = new ParticleView(World.Particles)); if (World.Bubbles) stage.AddChild(bubbles = new BubbleView(World));
        if (Match != null || World.Online) foreach (var s in World.Seats) { var v = new PlayerView(); fighters.Add(v); stage.AddChild(v); if (World.Split && s.Bot == null) Assets.Layers(v, eyes[1 - s.Id].Own); } // your own body is only for the other one to see
        if (World.Online) foreach (var s in World.Seats) if (s != World.You && s.Bot == null) { var v = new HarpoonView(); hooks.Add((s, v)); stage.AddChild(v); }
        foreach (var e in World.Enemies) { var v = new EnemyView(e, World); enemies.Add(v); stage.AddChild(v); }
        Listen(World.Bus); Sounds.Listen(World); Quiet(); Pad.Slot = Coop ? 0 : -1; Pad.Listen(World, World.You); if (Coop) Pad2.Listen(World, World.Seats[1]); if (net != null) Net?.Enter(World);
    }
    /// <summary>Each level has its own brightness, and in Heaven it is day; changes only when you get there.</summary>
    void Daylight()
    {
        int n = World.Level.Index; double lift = Now == Mode.Title ? 1.45 : n == 2 ? 1.75 : n is 1 or 3 ? 1.3 : 1.45; float now = (float)(lift * 1.3 * (n == 5 ? 1.55 : 1) * (1 - .5 * day) * Settings.Brightness);
        if (now != light) RenderingServer.GlobalShaderParameterSet("lightness", light = now);
        if ((float)day != shownDay) RenderingServer.GlobalShaderParameterSet("day", shownDay = (float)day);
    }
    EnemyView? Of(Enemy e) => enemies.Find(v => v.E == e);
    void ShakeFrom(double x, double z, double amp) { foreach (var e in Eyes) e.Shake += amp * Math.Max(0, 1 - M.Hypot(x - e.Seat.P.X, z - e.Seat.P.Z) / 22); }
    void Burst(double x, double y, double z, Vector3 rgb, float intensity, float range, float dur) { foreach (var e in Eyes) e.Lights.Burst(x, y, z, rgb, intensity, range, dur); }
    void Listen(Bus bus)
    {
        static double Rnd() => Random.Shared.NextDouble();
        bus.On("enemy:wound", d => { var v = (WoundEvent)d!; Of(v.E)?.AddWound(v.W); });
        bus.On("enemy:sever", d => { var v = (SeverEvent)d!; Of(v.E)?.Sever(v.Part); });
        bus.On("enemy:armorBreak", d => { var v = (SeverEvent)d!; ShakeFrom(v.At.X, v.At.Z, .14); });
        bus.On("enemy:wingLost", d => { var v = (WingEvent)d!; Of(v.E)?.SeverWing(v.Side); });
        bus.On("projectile:impact", d => { var s = (Projectile)d!; if (s.Kind == "fireorb") Burst(s.X, s.Y, s.Z, Lights.Fire, 30, 9, .35f); });
        bus.On("acid:sizzle", d => { var v = (V3)d!; Burst(v.X, v.Y + .9, v.Z, new(.22f, 1, .16f), 42, 13, .4f); });
        bus.On("lava:burn", d => { var v = (V3)d!; Burst(v.X, v.Y + 1, v.Z, new(1, .45f, .08f), 50, 14, .5f); });
        bus.On("cutscene:fire", d => { var v = (V3)d!; Burst(v.X + (Rnd() - .5) * 6, v.Y + 1.5, v.Z + (Rnd() - .5) * 6, new(1, .25f, .05f), 60, 18, .35f); });
        bus.On("player:ignite", _ => { var p = World.Player; Burst(p.X, p.Y + 1, p.Z, new(1, .45f, .08f), 48, 13, .45f); Mine(e => e.Shake += .22); });
        bus.On("enemy:spawn", d => { var v = new EnemyView((Enemy)d!, World); enemies.Add(v); stage!.AddChild(v); });
        bus.On("level:enter", _ => Eyes.ForEach(e => e.Hud.Banner()));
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
        bus.On("blood:winggust", d => { var v = (GustEvent)d!; decals.Push(v); Mine(e => e.Shake += .035 * v.Strength); });
        bus.On("blood:footprint", d => decals.Footprint((FootprintEvent)d!));
        bus.On("pellet:wall", d => { var h = (RayHit)d!; decals.Hole(h.X, h.Y, h.Z, h.Nx, h.Ny, h.Nz); });
        bus.On("weapon:fire", _ => { var p = World.Player; var f = p.Forward(); Burst(p.X + f.X * .9, p.EyeY + f.Y * .9, p.Z + f.Z * .9, new(1, .78f, .45f), 40, 11, .09f); Mine(e => e.Shake += .035); Mine(e => e.FlashT = .14); });
        bus.On("harpoon:fire", _ => Mine(e => e.Shake += .022));
        foreach (var (name, amp) in new[] { ("harpoon:hook", .16), ("harpoon:fling", .24), ("harpoon:wall", .08) }) bus.On(name, d => { var h = (Harpoon)d!; ShakeFrom(h.X, h.Z, amp); });
        foreach (var (name, amp) in new[] { ("enemy:crash", .35), ("enemy:charge", .08) }) bus.On(name, d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, amp); });
        bus.On("shockwave:spawn", d => { var s = (Shockwave)d!; if (!s.Crimson) Burst(s.X, s.Y + 1, s.Z, new(.25f, 1, .15f), 90, 16, .7f); ShakeFrom(s.X, s.Z, .28); });
        bus.On("enemy:splat", d => { var e = (Enemy)d!; ShakeFrom(e.X, e.Z, .52); });
        bus.On("crate:smash", d => crates.Smash((SmashEvent)d!)); bus.On("hud:message", d => { if (World.Online ? World.ToAll || World.Me == World.You : World.Match == null || World.Me.Bot == null) { if (World.Split && !World.ToAll) Mine(e => e.Hud.Say((string)d!)); else Eyes.ForEach(e => e.Hud.Say((string)d!)); } });
        bus.On("exec:hit", d =>
        {
            var h = (ExecHitEvent)d!; bool heavy = h.Kind is "curbstomp" or "point_blank"; Mine(e => e.Dip += heavy ? .1 : .04);
            Mine(e => e.Shake += heavy ? h.Last ? .9 : .5 : h.Last || h.Kind is "decap" or "throat_cleave" ? .45 : .2); if (h.Kind == "point_blank" && h.Last) Mine(e => e.FlashT = Math.Max(e.FlashT, .16));
        });
        bus.On("player:hitconfirm", d => Mine(e => e.Hud.Hit((bool)d!)));
        bus.On("player:hurt", d => { double v = ((HurtEvent)d!).Dmg; Mine(e => e.Shake += Math.Min(.5, v * .012)); Mine(e => e.Hud.Hurt(v)); });
        bus.On("player:pitfall", _ => Mine(e => e.Shake += .35));
        bus.On("player:land", d => { var l = (LandEvent)d!; Mine(e => e.Shake += l.Heavy ? Math.Min(.28, .12 + l.Intensity * .16) : Math.Min(.12, l.Speed * .008)); });
    }

    public override void _Input(InputEvent ev)
    {
        if (Script != null) return;
        if (ev is InputEventMouseMotion { Relative: var by } ? by != Vector2.Zero : ev is InputEventMouse or InputEventKey) Pad.Used = false;
        if (ev is InputEventKey { Pressed: true, Echo: false, PhysicalKeycode: Key.F11 }) { Settings.Fullscreen = !Settings.Fullscreen; Settings.Save(); Apply(); return; }
        if (MenuUp) { Menu.Take(ev); return; }
        if (Now != Mode.Playing) return;
        // dead in a deathmatch: look through somebody else's eyes until you are back
        if (Match != null && !Coop && !World.You.P.Alive && (ev is InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Left } or InputEventKey { Pressed: true, Echo: false, PhysicalKeycode: Key.Right } ? 1 : ev is InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Right } or InputEventKey { Pressed: true, Echo: false, PhysicalKeycode: Key.Left } ? -1 : 0) is var dir and not 0) { World.WatchNext(dir); return; }
        if (ev is InputEventMouseMotion m) { lookX -= m.ScreenRelative.X * Sens * Settings.Mouse * Settings.SideWays; lookY -= m.ScreenRelative.Y * Sens * Settings.Mouse * Settings.UpDown * (Settings.InvertY ? -1 : 1); }
        else if (Settings.CodeOf(ev) is var k && k != 0)
        {
            bool Is(Act a) => Settings.Keys[(int)a] == k;
            if (k == (int)Key.Escape || Is(Act.Pause)) { Pause(); return; }
            sword |= Is(Act.Sword); finish |= Is(Act.Execute); letGo |= Is(Act.LetGo); if (Is(Act.Map)) Hud.Map.Big = !Hud.Map.Big;
            if (k == (int)Key.I && Array.IndexOf(Settings.Keys, k) < 0) { Settings.InvertY = !Settings.InvertY; if (!testing) Settings.Save(); Hud.Say(Settings.InvertY ? "Y axis inverted" : "Y axis normal"); }
        }
    }
    /// <summary>Switching to another window pauses the game.</summary>
    public override void _Notification(int what) { if (what == NotificationWMWindowFocusOut && !testing) Pause(); }
    bool ignoreFire, ignoreFire2, sword, letGo, finish, sword2, letGo2, finish2;
    PlayerInput Read(double dt)
    {
        var input = Hands(); input.LookYaw = lookX; input.LookPitch = lookY; Pad.Read(dt, World, ref input, ref sword, ref letGo, ref finish);
        if (!input.Fire && !input.Harpoon) ignoreFire = false; else if (ignoreFire) input.Fire = input.Harpoon = false;
        return input;
    }
    /// <summary>The second player only has a controller.</summary>
    PlayerInput Read2(double dt)
    {
        var input = new PlayerInput { LookYaw = lookX2, LookPitch = lookY2, Sword = sword2, LetGo = letGo2, Execute = finish2 }; World.As(World.Seats[1], () => Pad2.Read(dt, World, ref input, ref sword2, ref letGo2, ref finish2));
        if (!input.Fire && !input.Harpoon) ignoreFire2 = false; else if (ignoreFire2) input.Fire = input.Harpoon = false;
        return input;
    }
    PlayerInput Hands()
    {
        static double K(Act a, Key b) => Settings.Held(a) || Input.IsPhysicalKeyPressed(b) ? 1 : 0;
        return new PlayerInput { MoveX = K(Act.Right, Key.Right) - K(Act.Left, Key.Left), MoveZ = K(Act.Forward, Key.Up) - K(Act.Backward, Key.Down), Fire = Settings.Held(Act.Fire), Fly = Settings.Held(Act.Fly), Harpoon = Settings.Held(Act.Harpoon), SlowMo = Settings.Held(Act.SlowMo), Sword = sword, LetGo = letGo, Execute = finish };
    }

    public override void _Process(double dt) { dt = Math.Min(dt, .1); Net?.Receive(dt); Frame(dt); Net?.Send(); Sounds.Update(dt, Now == Mode.Paused && World.Online ? Mode.Playing : Now); }
    void Frame(double dt)
    {
        bool playing = Now == Mode.Playing && Script == null; Pad.Slot = Coop && Now == Mode.Playing ? 0 : -1; Pad.Poll(); if (Coop) { Pad2.Poll(); eyes[1].Hud.NoPad = Pad2.Id < 0; } bool Two(Act a) => Coop && Pad2.Hit(a); if (Now is Mode.Dead or Mode.Won) endT += dt;
        if (MenuUp) Menu.Drive(dt); else if (playing && (Pad.Hit(Act.Pause) || Two(Act.Pause))) { Pause(); Menu.QueueRedraw(); } else Menu.QueueRedraw();
        if (!testing) { var mouse = Now == Mode.Playing ? Input.MouseModeEnum.Captured : Pad.Used ? Input.MouseModeEnum.Hidden : Input.MouseModeEnum.Visible; if (Input.MouseMode != mouse) Input.MouseMode = mouse; }
        if (playing && Now == Mode.Playing) { if (Pad.Hit(Act.Map)) Hud.Map.Big = !Hud.Map.Big; if (Two(Act.Map)) eyes[1].Hud.Map.Big = !eyes[1].Hud.Map.Big; if (Match != null && !Coop) { if (Pad.Hit(JoyButton.DpadRight) || Pad.Hit(Act.Fire)) World.WatchNext(1); else if (Pad.Hit(JoyButton.DpadLeft) || Pad.Hit(Act.Harpoon)) World.WatchNext(-1); } }
        Hud.Visible = Now != Mode.Title; if (Now == Mode.Title) { Tour(dt); return; }
        if (Now == Mode.Paused && !World.Online) { Draw(0, 0, 0); return; } // online the others play on
        if (!World.Guest) { World.InfHealth = Settings.God || Settings.Health; World.InfAmmo = Settings.God || Settings.Ammo; foreach (var q in World.Seats) q.P.InfFly = Match == null && (Settings.God || Settings.Wings); World.InfSlow = Settings.God || Settings.Slow; }
        var input = Script ?? (Now == Mode.Playing ? Read(dt) : default);
        var second = !Coop ? default : Script != null ? Script2 : Now == Mode.Playing ? Read2(dt) : default;
        double yaw = input.LookYaw, pitch = input.LookPitch, yaw2 = second.LookYaw, pitch2 = second.LookPitch; lookX = lookY = lookX2 = lookY2 = 0;
        acc += dt; int n = 0;
        while (acc >= Step && n < 6) { bool frozen = World.Hitstop > 0; if (World.Guest) World.StepGuest(Step, input); else World.Update(Step, input, second); input.LookYaw = input.LookPitch = second.LookYaw = second.LookPitch = 0; if (!frozen) { input.Sword = input.LetGo = input.Execute = sword = letGo = finish = false; second.Sword = second.LetGo = second.Execute = sword2 = letGo2 = finish2 = false; } acc -= Step; n++; }
        if (n >= 6) acc = 0;
        if (n == 0) { lookX = yaw; lookY = pitch; lookX2 = yaw2; lookY2 = pitch2; } // nothing moved yet: keep the mouse movement for the next frame
        if ((Now == Mode.Playing || Now == Mode.Paused && World.Online) && (World.Won || World.Dead)) { Now = World.Won ? Mode.Won : Mode.Dead; endT = 0; Menu.Reset(); Quiet(); }
        Draw(dt, yaw, pitch, yaw2, pitch2);
    }
    /// <summary>Behind the title the view drifts slowly over the castle, always just under the ceiling.</summary>
    void Tour(double dt)
    {
        tour += dt; var l = World.Level; var o = l.Stages[1]; double sway = Math.Sin(tour * .19), c = Level.Cell, x = (38 + o.Dx) * c + sway * 14, z = (59 + o.Dz) * c + Math.Sin(tour * .13) * 7.5, free = 11.2 + Math.Sin(tour * .28) * 1.4, roof = l.CeilAt(x, z) - 1.4, want = Math.Min(free, roof);
        tourY = double.IsNaN(tourY) || Math.Abs(tourY - want) > 6 ? want : tourY + (want - tourY) * Math.Min(1, dt * 2.5); double y = Math.Min(tourY, roof), lx = (36 + o.Dx) * c - sway * 6, lz = (22 + o.Dz) * c;
        eyes[0].Drift(new((float)x, (float)y, (float)z), new((float)lx, (float)(9.8 - (free - y) * .9), (float)lz)); var lights = eyes[0].Lights;
        Daylight(); lights.Update(tour, dt, x, y, z, Math.Atan2(x - lx, z - lz), World.Shots.List, day); scenery.Update(tour, 95, lights.Veil, Eyes);
        foreach (var v in enemies) if (M.Hypot(v.E.X - x, v.E.Z - z) is var d && d < 95) { v.Shadow(d < 40); v.Update(tour, dt); } else v.Visible = false;
    }
    /// <summary>For the tests: joints of your own body and of an enemy.</summary>
    public System.Collections.Generic.IEnumerable<Vector3> Bodies(Enemy e) { foreach (var j in eyes[0].Joints) yield return j; if (EnemyView.Of.TryGetValue(e, out var v)) foreach (var (p, y) in new[] { (Part.Head, .1), (Part.ArmL, -.2), (Part.ArmR, -.2), (Part.Torso, .2) }) yield return v.Spot(p, 0, y, 0); }
    public void Draw(double dt, double yaw, double pitch, double yaw2 = 0, double pitch2 = 0)
    {
        double real = dt; dt *= World.TimeScale; time += dt; var level = World.Level;
        for (int i = 0; i < Eyes.Count; i++) eyes[i].Refresh(real, dt, time, i == 0 ? yaw : yaw2, i == 0 ? pitch : pitch2);
        double target = level.IsHeaven ? 1 : 0; day += (target - day) * Math.Min(1, dt * 1.5); if (Math.Abs(target - day) < .002) day = target;
        double fire = 0, flash = 0;
        foreach (var e in Eyes)
        {
            var p = e.Seen.P; flash = Math.Max(flash, e.FlashT); if (!p.Alive || p.BurnT <= 0) continue;
            fire = Math.Max(fire, (.65 + .35 * Math.Sin(time * 28)) * Math.Min(1, p.BurnT / 1.2)); if (Random.Shared.NextDouble() < dt * 14) Burst(p.X, p.Y + 1.15, p.Z, new(1, .42f, .06f), 26, 9, .14f); // you are on fire
        }
        Daylight(); foreach (var e in Eyes) { var p = e.Seen.P; e.Lights.Update(time, dt, p.X, p.EyeY, p.Z, p.Yaw, World.Shots.List, day); }
        var me = World.Lead.P; if ((lightT -= dt) <= 0) { lightT = .12; pLight = eyes[0].Lights.Sample(me.X, me.Y + 1.4, me.Z); }
        particles.SetLight(pLight + new Vector3(.38f, .26f, .14f) * (float)(flash / .14 * 3.4) + new Vector3(.85f, .32f, .05f) * (float)fire); particles.Update();
        double range = 72; foreach (var q in Eyes.ConvertAll(e => e.Seen)) if (level.IsOutdoorAt(q.P.X, q.P.Z) || level.InTowerArea(q.P.X, q.P.Z)) range = 130;
        decals.Update(dt); scenery.Update(time, range, eyes[0].Lights.Veil, Eyes);
        // those in Heaven stay out of sight until you are there, just as the clouds do
        bool sky = Eyes.Exists(e => HeavenView.Shown(level, e.Cam.Position)); double skyZ = level.Stages[3].Gate.Z;
        foreach (var v in enemies) if (World.Far(v.E.X, v.E.Z) is var d && d < range && (sky || v.E.Z >= skyZ || v.E.Y < 48)) { v.Shadow(d < 40); v.Update(time, dt); } else v.Visible = false;
        gibs.Update(World.Gibs.Bodies); crates.Update(dt, range); shots.Update(World.Shots, time); bubbles?.Update(World, time);
        for (int i = 0; i < fighters.Count; i++)
        {
            var q = World.Seats[i]; if (!(fighters[i].Visible = !q.Away && (World.Split || (Match != null ? q != World.Lead || !q.P.Alive : q != World.You && q.P.Alive)) && World.Far(q.P.X, q.P.Z) < range)) continue;
            if (q.Exec is { FirstPerson: false } x && q.P.Alive) fighters[i].Update(q.P, x, time); else fighters[i].Walk(q, time);
        }
        foreach (var (of, v) in hooks) v.Update(of.Hook);
    }
}
