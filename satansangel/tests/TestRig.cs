using System;
using System.Globalization;
using System.Collections.Generic;
using System.IO;
using Godot;
namespace Bloodkeep;

/// <summary>Only for checking the game: takes pictures from fixed spots or measures speed. Never runs in normal play.</summary>
public partial class TestRig : Node
{
    readonly Main main; Carried? carried; Enemy? aim; readonly string[] arg; int frame, shot, pause; double t, flash, tilt; V3 from; int buzz; readonly System.Collections.Generic.List<double> ms = new();
    public TestRig(Main m, string a) { main = m; arg = a.Split('@'); ProcessPriority = -10; main.Script = default(PlayerInput); }
    readonly int wait = int.TryParse(OS.GetEnvironment("WAIT"), out int n) ? n : 10; // frames before each picture
    static double[] Nums(string s) => Array.ConvertAll(s.Split(','), x => double.Parse(x, CultureInfo.InvariantCulture));
    /// <summary>The enemy type to test, from the FOE setting (normally the first one there is).</summary>
    Enemy Foe() { var type = OS.GetEnvironment("FOE"); return main.World.Enemies.Find(e => e.Def.Type == type) ?? main.World.Enemies[0]; }
    int hurt;
    void Pose(string s) { var n = Nums(s); var p = main.World.Player; p.X = n[0]; p.Y = n[1]; p.Z = n[2]; p.Yaw = n[3]; p.Pitch = n[4]; p.Vx = p.Vz = p.Vy = 0; if (n.Length > 5) { main.World.Hitstop = 1; main.World.Blade.T = n[5] > 0 ? n[5] : -1; main.World.Hook.Carry = n[6] > 0 ? carried ??= new Carried { Part = n[6] == 1 ? Part.Head : n[6] == 2 ? Part.ArmR : Part.LegL, Type = OS.GetEnvironment("FOE") is not ("" or "ghoul") ? OS.GetEnvironment("FOE") : "ghoul", Seed = .3, Dmg = .5 } : null; }
        if (n.Length > 7 && n[7] > 0)
        {
            // a knight right in front of you: 1 standing, 2 aiming, 3 sword, 4 armour gone, 5 closer, 6 turned, 7 bolt; a fiend: 10 spit, 11 swipe, 12 headbutt, 13 roar, 14 charge, 15 dazed, 16 on its knees, 17 blood gob; a juggernaut: 18 slam, 19 holding a crate, 20 its spikes (n[8] = how wide), 21 flying crate; a gargoyle: 22 in the air (n[8] = wing beat), 23 dive, 24 wing buffet, 25 left wing gone; a stalker: 26 double slash, 27 sidestep; a warlock: 28 throwing, 29 ring of fire, 30 a fireball; the forest: 31 howl, 32 rake, 33 snap, 34 pounce, 35 swoop, 36 screech, 37 peck, 38 haymaker, 39 bodycheck, 40 chest pound
            var e = Foe(); double d = e.Def.Boss ? 9 : n[7] >= 43 ? 1.5 * e.Def.Scale : n[7] == 5 ? 1.7 : n[7] >= 10 ? 3.4 : 2.6; e.X = p.X - Math.Sin(p.Yaw) * d; e.Z = p.Z - Math.Cos(p.Yaw) * d; e.Y = p.Y; e.Yaw = p.Yaw + Math.PI + (n[7] == 6 ? 1.1 : 0); e.Alert = true;
            var sh = main.World.Shots; sh.Waves.Clear(); foreach (var c in main.World.Crates.List) c.Held = null; e.ThrowArm = double.NaN;
            e.LeapY = n[7] is 22 or 23 or 34 or 35 ? 1.2 : 0; if (e.Fly != null) e.Fly.FlapPhase = n[7] == 22 ? n[8] : 0; if (n[7] == 25) main.World.Bus.Emit("enemy:wingLost", new WingEvent { E = e });
            if (n[7] == 19) { main.World.Crates.List[0].Held = e; e.ThrowArm = 2.6; }
            if (n[7] == 20) sh.Waves.Add(new Shockwave { Id = 1, X = e.X, Y = e.Y + .08, Z = e.Z, Max = 12.5, Radius = n[8] });
            if (n[7] == 42)
            {
                // hell's rock spikes: one stuck in the floor, one in a wall, one in Satan's hand and one on your harpoon, with his red wave
                var l = main.World.Spikes; double fx = -Math.Sin(p.Yaw), fz = -Math.Cos(p.Yaw); e.LeapY = n[8]; l[0].Holder = e; l[0].State = Stalactite.Is.HeldBySatan; l[1].State = Stalactite.Is.InFloor; l[1].X = p.X + fx * 5 + fz * 2.5; l[1].Z = p.Z + fz * 5 - fx * 2.5; l[1].Fy = p.Y;
                l[2].State = Stalactite.Is.Buried; l[2].Dir = new V3(fx, 0, fz); l[2].Tip = new V3(p.X + fx * 6 - fz * 2.5, p.Y + 2, p.Z + fz * 6 + fx * 2.5); carried = new Carried { Spike = l[3], Part = Part.Head }; sh.Waves.Add(new Shockwave { Id = 1, X = e.X, Y = e.Y + .08, Z = e.Z, Max = 12.5, Radius = 5, Crimson = true });
            }
            if (n[7] == 21) { e.X += 50; sh.Spawn("crate", p.X - Math.Sin(p.Yaw) * 2, p.Y + 1.6, p.Z - Math.Cos(p.Yaw) * 2, 0, 0, 0, 1, null, 14); }
            if (n[7] is 7 or 17 or 30 or 41) { e.X += 50; bool gob = n[7] == 17; if (main.World.Shots.List.Count == 0) main.World.Shots.Spawn(n[7] == 30 ? "fireorb" : gob ? "gob" : n[7] == 41 ? "arrow" : "bolt", p.X - Math.Sin(p.Yaw) * 1.2, p.Y + 1.55, p.Z - Math.Cos(p.Yaw) * 1.2, -Math.Cos(p.Yaw) * 20, 3, Math.Sin(p.Yaw) * 20, 1, null); }
            e.AttackKind = n[7] == 2 ? "shoot" : n[7] == 3 ? "sword" : n[7] == 18 ? "slam" : n[7] == 19 ? "throw" : n[7] == 23 ? "dive" : n[7] == 24 ? "buffet" : n[7] == 26 ? "combo" : n[7] == 27 ? "blink" : n[7] == 28 ? "cast" : n[7] == 29 ? "wavecast" : n[7] is >= 31 and <= 40 ? new[] { "howl", "rake", "snap", "pounce", "swoop", "screech", "peck", "haymaker", "bodycheck", "pound" }[(int)n[7] - 31] : n[7] is >= 10 and < 16 ? new[] { "spit", "swipe", "headbutt", "roar", "charge", "stun" }[(int)n[7] - 10] : null;
            e.Slumped = n[7] == 16; e.SlumpDrop = e.Slumped ? e.Def.Slump * n[8] : 0; e[Part.Torso].Hp = e[Part.Torso].Max * (e.Slumped ? .15 : 1); e.AttackT = n[8]; foreach (var q in e.Parts) q.Armor = n[7] is 4 or >= 43 ? 0 : q.ArmorMax;
            if (n[7] >= 43)
            {
                // damage: 43 fresh wounds, 44 chest open (n[8] = what is left of it) and an arm off, 45 a leg and the head off as well, 46 the same from behind
                var w = main.World; e.Yaw = p.Yaw + Math.PI + (n[7] == 46 ? Math.PI : .35); e[Part.Torso].Hp = e[Part.Torso].Max * n[8]; e.AttackT = 0;
                void Hit(Part q, double x, double y, WoundKind k, double size) { var c = Skeleton.Get(e.Def, q).C; w.Bus.Emit("enemy:wound", new WoundEvent { E = e, W = new Wound { Part = q, Lx = c.X + x, Ly = c.Y + y, Lz = c.Z - .3, Size = size, Kind = k } }); }
                if (hurt == 0) { Hit(Part.Torso, -.07, .32, WoundKind.Slash, .07); Hit(Part.Torso, .07, .12, WoundKind.Blast, .08); Hit(Part.Torso, -.05, -.02, WoundKind.Puncture, .07); Hit(Part.ArmL, 0, .1, WoundKind.Blast, .06); Hit(Part.LegR, 0, .15, WoundKind.Slash, .06); Hit(Part.Head, .03, .04, WoundKind.Blast, .05); for (int i = 0; i < 2; i++) Hit(Part.LegL, 0, .15, WoundKind.Blast, .07); }
                void Off(Part q) { if (!e[q].Severed) { e[q].Hp = 0; e[q].Severed = true; w.SeverPart(e, q, new V3(0, 1, 0)); } }
                if (n[7] >= 44) Off(Part.ArmR); if (n[7] >= 45) { Off(Part.LegL); Off(Part.Head); }
                hurt++;
            }
        }
    }
    void Save(string name, bool whole = false) { GD.Print($"picture {name} frame {frame} ghouls near {main.World.Particles.Count} drops, {main.World.Gibs.Bodies.Count} pieces"); if (DisplayServer.GetName() == "headless") return; (whole ? GetViewport() : main.View).GetTexture().GetImage().SavePng(Path.Combine(arg[1], name + ".png")); }
    int Drawn(RenderingServer.ViewportRenderInfoType what) => RenderingServer.ViewportGetRenderInfo(main.View.GetViewportRid(), what, RenderingServer.ViewportRenderInfo.DrawCallsInFrame);
    /// <summary>How many drawn things each part of the scene has, and how many of them are switched on.</summary>
    void What()
    {
        var n = new System.Collections.Generic.Dictionary<string, (int All, int On)>();
        void Walk(Node q, string from) { if (q is GeometryInstance3D g) { var c = n.GetValueOrDefault(from); n[from] = (c.All + 1, c.On + (g.IsVisibleInTree() ? 1 : 0)); } foreach (var k in q.GetChildren()) Walk(k, from == "" ? q.GetType().Name : from); }
        foreach (var top in main.View.GetChildren()) foreach (var k in top.GetChildren()) Walk(k, k.GetType().Name); foreach (var (k, (a, on)) in n) GD.Print($"frames   {k}: {on} of {a} on");
    }
    void After() => GetTree().CreateTimer(.2).Timeout += () => GD.Print($"frames drag after the click: level {main.World.Level.Index}, won {main.World.Won}");
    /// <summary>Plays a list of moments (events.txt and so on) as sound data without loudspeakers and saves it, to compare with the browser game (js/sound.js does the same there).</summary>
    void Listen()
    {
        if (!main.Sounds.Clips.ContainsKey("fight_guitars")) return; main.SetProcess(false); var w = main.World; var snd = main.Sounds; var s = snd.S; var p = w.Player; var bus = w.Bus; string Env(string k, string was) => OS.GetEnvironment(k) is { Length: > 0 } v ? v : was;
        string name = arg[2]; var list = Array.ConvertAll(File.ReadAllText(Path.Combine(arg[1], "../snd", name + ".txt")).Trim().Split('\n'), l => l.Trim().Split(' ')); double D(string v) => double.Parse(v, CultureInfo.InvariantCulture); double end = D(list[^1][0]), hz = D(Env("HZ", "30"));
        ((System.Collections.IDictionary)bus.GetType().GetField("map", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(bus)!).Clear(); snd.Listen(w); // only the sounds may react
        snd.SetVolume(1, D(Env("MUSIC", "0"))); snd.GetType().GetField("drip", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.SetValue(snd, 1e9); if (Env("QUIET", "") != "") w.Level.Torches.Clear(); p.Yaw = 0;
        // the same dice as in the browser test
        uint dice = 1; s.Rand = () => { dice += 0x6D2B79F5; uint t = dice; t = (t ^ t >> 15) * (t | 1); t ^= t + (t ^ t >> 7) * (t | 61); return ((t ^ t >> 14) >> 0) / 4294967296.0; };
        var at = new V3(p.X + 3, p.Y + 1.1, p.Z - 3); var foes = new Dictionary<string, Enemy>(); int id = 100; w.Enemies.Clear(); var mode = Mode.Playing; Enemy New(string type) => new(id++, EnemyDef.All[type], p.X + 3, p.Z - 3, 0) { Y = p.Y }; Enemy One(string t) => foes.TryGetValue(t, out var e) ? e : foes[t] = New(t);
        Projectile Ball(string kind) => new() { Id = id++, Kind = kind, X = at.X, Y = at.Y, Z = at.Z }; Harpoon Rope() => new() { X = at.X, Y = at.Y, Z = at.Z };
        void Run(string n, string[] a)
        {
            switch (n)
            {
                case "mark": break; case "mode": mode = Enum.Parse<Mode>(a[0], true); break; case "gone": w.Enemies.Clear(); break; case "slow": w.Me.Slow = D(a[0]); w.TimeScale = 1 - .72 * w.SlowMo; break; case "health": p.Health = D(a[0]); break; case "fly": p.WingFlying = a[0] == "1"; break; case "burn": p.BurnT = D(a[0]); break;
                case "foe": { var e = New(a[0]); e.X = p.X + D(a[1]); e.Z = p.Z; e.Alert = a[2] == "1"; foes[a.Length > 3 ? a[3] : a[0]] = e; w.Enemies.Add(e); break; } case "alertness": foes[a[0]].Alert = a[1] == "1"; break;
                case "orb": w.Shots.List.Add(new Projectile { Id = id++, Kind = "fireorb", X = p.X + D(a[0]), Y = p.Y + 1.5, Z = p.Z + D(a[1]), Vx = D(a[2]), Vz = D(a[3]) }); break;
                case "player:hurt": bus.Emit(n, new HurtEvent { Dmg = D(a[0]), Kind = a[1] }); break; case "player:land": bus.Emit(n, new LandEvent { Speed = D(a[0]), Heavy = a[1] == "1", FromFlight = a[2] == "1", Intensity = D(a[3]) }); break;
                case "player:acidEnter": bus.Emit(n, new V3(D(a[0]), p.Y, 0)); break; case "player:wingFlap": bus.Emit(n, new FlapEvent { SpeedMult = D(a[0]) }); break; case "blood:footprint": bus.Emit(n, new FootprintEvent { Alpha = (float)D(a[0]) }); break;
                case "gib:impact" or "armor:impact": bus.Emit(n, new Gib { X = at.X, Y = at.Y, Z = at.Z, Knock = D(a[0]) }); break; case "projectile:spawn" or "projectile:impact": bus.Emit(n, Ball(a[0])); break;
                case "exec:start": w.Exec = new Finisher { E = One("ghoul"), Kind = a[0] }; bus.Emit(n, One("ghoul")); w.Exec = null; break; case "exec:hit": bus.Emit(n, new ExecHitEvent { E = One("ghoul"), Kind = a[0], Idx = int.Parse(a[1]), Last = a[1] == "1", At = at }); break;
                case "enemy:attack": One(a[0]).AttackKind = a[1]; bus.Emit(n, One(a[0])); break; case "enemy:die": bus.Emit(n, new DieEvent { E = One(a[0]), Cause = a[1] }); break; case "enemy:sever" or "enemy:armorBreak": bus.Emit(n, new SeverEvent { E = One("ghoul"), At = at }); break;
                case "harpoon:hook" or "harpoon:wall" or "harpoon:reel" or "harpoon:fling" or "harpoon:fire": bus.Emit(n, Rope()); break; case "shockwave:spawn": bus.Emit(n, new Shockwave { X = at.X, Y = p.Y, Z = at.Z }); break; case "sword:block": bus.Emit(n, Ball("bolt")); break;
                case "pellet:wall": bus.Emit(n, new RayHit { X = at.X, Y = at.Y, Z = at.Z }); break; case "stalactite:shatter": bus.Emit(n, new ShatterEvent { X = at.X, Y = at.Y, Z = at.Z }); break; case "crate:smash": bus.Emit(n, new SmashEvent { X = at.X, Y = at.Y, Z = at.Z }); break;
                default: bus.Emit(n, a.Length > 0 ? One(a[0]) : n is "stalactite:crack" or "prop:throw" or "prop:grab" or "sword:hit" or "acid:sizzle" ? at : null); break;
            }
        }
        var made = new float[Synth.Block * 2]; using var f = new BinaryWriter(new BufferedStream(File.Create(Path.Combine(arg[1], $"../exp/gd_{Env("OUT", name)}.f32")), 1 << 20)); var clock = new System.Diagnostics.Stopwatch(); int next = 0; long step = 0; double worst = 0; int bad = 0;
        while (s.Time < end)
        {
            if (s.Time >= step / hz - 1e-7)
            {
                while (next < list.Length && D(list[next][0]) <= s.Time + 1e-6) { dice = (uint)(1000 + next); var l = list[next++]; if (l[1] != "end") Run(l[1], l[2..]); }
                foreach (var o in w.Shots.List) { o.X += o.Vx / hz; o.Z += o.Vz / hz; } w.Shots.List.RemoveAll(o => M.Hypot(o.X - p.X, o.Z - p.Z) >= 30); snd.Update(1 / hz, mode); if (Env("SAY", "") != "" && step % (int)hz == 0) GD.Print($"frames sound {s.Time:F1} {snd.State}"); step++;
            }
            double t0 = clock.Elapsed.TotalMilliseconds; clock.Start(); s.Render(made, 0); clock.Stop(); worst = Math.Max(worst, clock.Elapsed.TotalMilliseconds - t0); foreach (float v in made) { f.Write(v); if (!float.IsFinite(v)) bad++; }
        }
        GD.Print(FormattableString.Invariant($"frames sound {name}: {bad} bad numbers, took {clock.Elapsed.TotalSeconds * 100 / end:F1}% of one processor core, slowest block {worst:F2} ms (one lasts {Synth.Block * 1000.0 / s.Rate:F2})")); f.Dispose(); GetTree().Quit();
    }
    public override void _Process(double dt)
    {
        frame++;
        if (arg[0] is "shots" or "ghoul") File.AppendAllText(Path.Combine(arg[1], "trace.txt"), FormattableString.Invariant($"{frame} t={Time.GetTicksMsec()} dt={dt * 1000:F1} cpu={RenderingServer.GetFrameSetupTimeCpu():F2} drops={main.World.Particles.Count} pieces={main.World.Gibs.Bodies.Count} draws={RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.TotalDrawCallsInFrame)} vram={RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.VideoMemUsed) >> 20}\n"));
        if (arg[0] == "sound") { Listen(); return; }
        if (arg[0] == "speaker")
        {
            // the real way out to the loudspeakers, muted: does it ever run dry? (start with SPEAK=1 bash head.sh speaker x 1)
            AudioServer.SetBusMute(0, true); if (frame == 1) main.Start(); if (frame % 20 == 0) main.World.Bus.Emit("weapon:fire"); if (frame % 60 == 0) GD.Print($"frames speaker {AudioServer.GetDriverName()} {main.Speaker}"); if (frame == 300) main.NewRun(2); if (frame > 900) GetTree().Quit(); return;
        }
        if (arg[0] == "shots")
        {
            var list = arg[2].Split(';'); if (shot >= list.Length) { GetTree().Quit(); return; }
            if (OS.GetEnvironment("OPEN") != "") foreach (var q in main.World.Level.Stages) if (q != null) { q.Gate.Unlocked = true; q.Gate.Open = 1; }
            Pose(list[shot]); if (frame % wait != 0) return; carried = null;
            Save("gd" + shot, OS.GetEnvironment("WHOLE") != ""); if (shot == 0) Save("screen", true); shot++;
        }
        else if (arg[0] == "finish")
        {
            // finishers frozen at chosen moments: spot (x,y,z,yaw, or "start"), then kind,moment[,enemy] for each picture
            var list = arg[2].Split(';'); var w = main.World; if (shot >= list.Length - 1) { GetTree().Quit(); return; }
            var v = list[shot + 1].Split(','); double when = Nums(v[1])[0];
            if (frame % 6 == 1)
            {
                if (aim == null || w.Exec?.Kind != v[0] || w.Exec.P >= when)
                {
                    if (shot > 0) main.NewRun(uint.Parse(Array.Find(OS.GetCmdlineUserArgs(), a => a.StartsWith("--seed="))![7..])); w = main.World; var p = w.Player;
                    if (list[0] != "start") { var n = Nums(list[0]); (p.X, p.Y, p.Z, p.Yaw) = (n[0], n[1], n[2], n[3]); }
                    p.Pitch = 0; var type = v[0] == "g_heart" ? "fiend" : v[0] == "g_helm" ? "juggernaut" : v[0] == "g_jaw" ? "sasquatch" : v[0] == "g_devil" ? "satan" : v.Length > 2 ? v[2] : "ghoul"; var e = aim = w.Enemies.Find(q => q.Def.Type == type)!;
                    e.X = p.X - Math.Sin(p.Yaw) * 2; e.Z = p.Z - Math.Cos(p.Yaw) * 2; e.Y = p.Y; e.Yaw = p.Yaw + (v[0] is "stab" or "decap" or "spine_rip" ? 0 : Math.PI); e.Alert = true;
                    if (v[0] == "curbstomp") foreach (var q in new[] { Part.LegL, Part.LegR }) { e[q].Hp = 0; e[q].Severed = true; w.SeverPart(e, q, default); }
                    if (e.Def.Giant) { e.Slumped = true; e.SlumpDrop = e.Def.Slump; e[Part.Torso].Hp = e[Part.Torso].Max * .15; }
                    w.StartFinisher(e, v[0]);
                }
                w.Hitstop = 0; for (int i = 0; i < 2000 && w.Exec != null && w.Exec.P < when; i++) w.Update(1 / 120.0, default); flash = aim.HurtFlash;
            }
            w.Hitstop = 1; aim!.HurtFlash = flash; if (frame % 6 == 2) t = Time.GetTicksUsec(); if (frame % 6 != 0) return;
            GD.Print($"frames {list[shot + 1]}: {(Time.GetTicksUsec() - t) / 4000:F0} ms each, draws {RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.TotalDrawCallsInFrame)}"); Save("fin" + shot++);
        }
        else if (arg[0] == "smooth")
        {
            // every finisher on every enemy, 120 steps a second: where does a hand, foot, hip or the head of either body jump? (no pictures: head.sh)
            var w = main.World; var p = w.Player; Vector3[] was = [], speed = []; double worst = 0; string what = "";
            foreach (var type in new[] { "ghoul", "knight", "stalker", "warlock", "gargoyle", "fiend", "juggernaut", "sasquatch", "satan", "wolf", "owl", "archer", "angel", "cherub", "husk", "brute", "crawler" })
            {
                var e = w.Enemies.Find(q => q.Def.Type == type && q.Alive); if (e == null) { GD.Print("smooth: no " + type); continue; }
                foreach (var kind in e.Def.Giant ? new[] { e.Def.Finisher! } : ["stab", "decap", "spine_rip", "throat_cleave", "gut_impale", "point_blank"])
                {
                    if (!e.Alive || e.Gibbed) { e = w.Enemies.Find(q => q.Def.Type == type && q.Alive); if (e == null) break; }
                    e.X = p.X - Math.Sin(p.Yaw) * 2; e.Z = p.Z - Math.Cos(p.Yaw) * 2; e.Y = p.Y; e.LeapY = 0; e.Yaw = p.Yaw + (kind is "stab" or "decap" or "spine_rip" ? 0 : Math.PI); if (e.Def.Giant) { e.Slumped = true; e.SlumpDrop = e.Def.Slump; }
                    main.Draw(1 / 120.0, 0, 0); w.StartFinisher(e, kind); was = speed = []; worst = 0; int step = 0; double sink = 9;
                    while (w.Exec is { } x && step < 600)
                    {
                        w.Hitstop = 0; w.Update(1 / 120.0, default); if (w.Exec == null) break; main.Draw(1 / 120.0, 0, 0); step++;
                        var all = new List<Vector3>(main.Bodies(e)); var now = all.ToArray(); if (!e.Alive) Array.Resize(ref now, 7); sink = Math.Min(sink, Math.Min(now[4].Y, now[5].Y) - p.Y);
                        if (was.Length == now.Length)
                        {
                            var v = new Vector3[now.Length]; for (int i = 0; i < v.Length; i++) { v[i] = (now[i] - was[i]) * 120; if (speed.Length == v.Length && x.P > .07 && x.P < .95 && (v[i] - speed[i]).Length() is var jump && jump > (i == 3 ? 2.5 : 1) * worst) { worst = jump / (i == 3 ? 2.5 : 1); what = $"{new[] { "hips", "left hand", "right hand", "blade", "left foot", "right foot", "head", "its head", "its left arm", "its right arm", "its chest" }[i]} at {x.P:F3}, {v[i].Length():F1} m/s"; } }
                            speed = v;
                        }
                        else speed = []; was = now;
                    }
                    GD.Print($"smooth {type,-10} {kind,-13} worst kick {worst,5:F2} m/s: {what}; lowest foot {sink:F2}");
                }
            }
            GetTree().Quit(); return;
        }
        else if (arg[0] == "coop")
        {
            // two players facing each other, held in a moment (start with COOP=1): "stand;walk;fly;up;pump;sword,.4;burn;down;slow;exec,.5", or "x,z,yaw" first to choose the place
            var list = arg[2].Split(';'); var w = main.World; var a = w.Seats[0]; var b = w.Seats[1]; if (frame == 1) { from = new(a.P.X, a.P.Yaw, a.P.Z); foreach (var e in w.Enemies) { e.X += 500; e.Alert = false; } if (list[0].Split(',') is { Length: 3 }) { var n = Nums(list[0]); from = new(n[0], n[2], n[1]); shot = 1; } }
            if (shot >= list.Length) { GetTree().Quit(); return; }
            var v = list[shot].Split(','); double k = v.Length > 1 ? Nums(v[1])[0] : 0; w.Hitstop = 1;
            foreach (var s in w.Seats)
            {
                var p = s.P; double side = s.Id == 0 ? 0 : 1; p.X = from.X - Math.Sin(from.Y) * 2.6 * side; p.Z = from.Z - Math.Cos(from.Y) * 2.6 * side; p.Yaw = from.Y + (Math.PI + .35) * side - .1; p.Y = w.Level.FloorAt(p.X, p.Z) + (v[0] == "fly" ? .8 : 0); p.Pitch = v[0] == "up" ? .5 : 0; p.Health = 100; p.Alive = true; p.DeathT = 0;
                p.Vx = p.Vy = p.Vz = 0; p.BobPhase = v[0] == "walk" ? 1.2 : 0; p.WingFlying = v[0] == "fly"; p.WingFlapPhase = 1; if (v[0] == "walk") p.Vx = 5; p.BurnT = v[0] == "burn" ? 1.5 : 0; s.Gun.Phase = v[0] == "pump" ? Shotgun.Phases.Pump : Shotgun.Phases.Ready; s.Gun.T = .45 * ShotgunCfg.PumpTime; s.Blade.T = v[0] == "sword" ? k * Sword.Dur : -1; s.Bubble = v[0] == "slow" ? 1 : 0;
            }
            if (v[0] == "down") { a.P.Alive = false; a.P.Health = 0; a.RespawnT = 3.2; }
            if (v[0] == "exec" && frame % wait == 1) { var e = aim = w.Enemies.Find(q => q.Def.Type == "ghoul")!; e.X = a.P.X - Math.Sin(a.P.Yaw) * 1.5 + 1; e.Z = a.P.Z - Math.Cos(a.P.Yaw) * 1.5; e.Y = a.P.Y; e.Yaw = a.P.Yaw; w.As(a, () => w.StartFinisher(e, "stab")); for (int i = 0; i < 2000 && a.Exec != null && a.Exec.P < k; i++) { w.Hitstop = 0; w.Update(1 / 120.0, default); } }
            if (frame % wait != 0) return; if (shot < 2) GD.Print(FormattableString.Invariant($"frames coop start {from.X:F2},{from.Z:F2},{from.Y:F2} screens {main.Eyes[0].View.Size} {main.Eyes[1].View.Size}")); Save("coop" + shot++, true);
        }
        else if (arg[0] == "match")
        {
            // a deathmatch (start with MATCH=3,1): the second player held in a moment in front of you: "stand;walk;fly;noarml;noarmr;noarms;noleg;nolegs;dead;limbs;aim;carry", or "play,20" = after 20 seconds, "watch" = through somebody else's eyes, "end" = the last screen
            var list = arg[2].Split(';'); var w = main.World; var a = w.Seats[0]; var b = w.Seats[1]; if (frame == 1) from = new(a.P.X, a.P.Yaw, a.P.Z); if (shot >= list.Length) { GetTree().Quit(); return; } var v = list[shot].Split(','); string k = v[0]; w.Hitstop = 1;
            void Gone(Player p, Part q, bool on) { p.Gone[(int)q] = on; }
            if (frame % wait == 1) switch (k)
                {
                    case "play": w.Hitstop = 0; for (double q = Nums(v[1])[0]; q > 0; q -= 1 / 120.0) w.Update(1 / 120.0, default); from = new(a.P.X, a.P.Yaw, a.P.Z); break;
                    case "watch": a.P.Alive = false; a.P.Health = 0; a.RespawnT = 3; if (v.Length > 1) w.WatchNext(1); break;
                    case "limbs": Part[] all = { Part.ArmL, Part.ArmR, Part.LegL, Part.LegR }; for (int i = 0; i < 4; i++) w.Gibs.Spawn(all[i], "player", from.X - Math.Sin(from.Y) * 2 + Math.Cos(from.Y) * (i - 1.5) * .7, a.P.Y + .8, from.Z - Math.Cos(from.Y) * 2 - Math.Sin(from.Y) * (i - 1.5) * .7, 0, 0, 0, .24, .26); w.Hitstop = 0; w.Enemies.Clear(); for (int i = 0; i < 120; i++) { a.P.Health = 100; w.Gibs.Update(1 / 60.0); } break;
                    case "end": w.Seats[0].P.Kills = v.Length > 1 ? 10 : 4; w.Seats[1].P.Kills = 7; w.Seats[1].P.Deaths = 5; w.Clock = 200; w.Hitstop = 0; w.Update(1 / 120.0, default); break;
                }
            if (k is not ("play" or "watch" or "end")) foreach (var s in w.Seats)
            {
                var p = s.P; bool me = s.Id == 0, far = s.Id > 1 || k is "limbs" or "aim" or "carry" && !me; double side = me ? 0 : far ? 60 : 2.4; p.X = from.X - Math.Sin(from.Y) * side; p.Z = from.Z - Math.Cos(from.Y) * side; p.Yaw = from.Y + (me ? 0 : Math.PI + .45); p.Y = w.Level.FloorAt(p.X, p.Z) + (k == "fly" && !me ? .8 : 0); p.Pitch = k == "limbs" ? -.6 : me && k is "nolegs" or "dead" ? -.35 : 0;
                p.Vx = p.Vy = p.Vz = 0; p.Health = 100; p.Alive = me || k != "dead"; p.DeathT = 1; p.BobPhase = 1.2; if (k is "walk" or "noleg" or "nolegs" && !me) p.Vx = k == "nolegs" ? 1.5 : 4; p.WingFlying = k == "fly" && !me; if (me && v.Length < 2) continue; // "noarmr,1" = you as well
                Gone(p, Part.ArmL, k is "noarml" or "noarms"); Gone(p, Part.ArmR, k is "noarmr" or "noarms"); Gone(p, Part.LegL, k is "noleg" or "nolegs"); Gone(p, Part.LegR, k == "nolegs"); p.Crawl = k == "nolegs" ? 1 : 0; s.Blade.T = -1;
            }
            a.Hook.Phase = k is "aim" ? Harpoon.Phases.Aiming : Harpoon.Phases.Idle; a.Hook.Carry = k == "carry" ? carried ??= new Carried { Part = v.Length > 1 ? Part.LegL : Part.ArmL, Type = "player", Dmg = .6 } : null; if (k == "aim") a.Bubble = 1;
            if (frame % wait == 0) { GD.Print($"frames match {list[shot]}: {main.Now} at {from.X:F2},{from.Z:F2},{from.Y:F3} clock {w.Clock:F1} score {string.Join(" ", w.Standings.ConvertAll(s => World.Label(s) + "=" + s.P.Kills + "/" + s.P.Deaths))} pieces {w.Gibs.Bodies.Count}"); Save("ma" + shot++, true); }
        }
        else if (arg[0] == "acid")
        {
            // an enemy dropped in the acid in front of you, at chosen moments; -1 = you are under the surface: x,y,z,yaw,pitch,enemy x,enemy z;moments
            var part = arg[2].Split(';'); var n = Nums(part[0]); var at = Nums(part[1]); var w = main.World; var p = w.Player; var e = aim ??= Foe(); if (shot >= at.Length) { GetTree().Quit(); return; }
            if (frame == 1) { w.Enemies.ForEach(q => { if (q != e) q.Removed = true; }); (p.X, p.Y, p.Z, p.Yaw, p.Pitch) = (n[0], n[1], n[2], n[3], n[4]); (e.X, e.Y, e.Z) = (n[5], 0, n[6]); e.LeapY = 0; }
            if (at[shot] < 0) { p.X = n[5]; p.Z = n[6]; p.Y = -5; }
            w.Hitstop = 0; for (; t < at[shot]; t += 1 / 120.0) { p.Health = 100; w.Update(1 / 120.0, default); }
            if (at[shot] < 0) w.Update(1 / 120.0, default);
            w.Hitstop = 1; if (frame % wait == 0) { GD.Print($"frames acid {at[shot]}: melting {e.AcidT:F2} gone {e.Removed} pieces {w.Gibs.Bodies.Count} under {p.AcidSubmerged}"); Save("ac" + shot++, true); }
        }
        else if (arg[0] == "ghoul")
        {
            // stand in front of the nearest ghoul, look at it, then shoot; a picture every few frames
            var p = main.World.Player; Enemy? e = null; foreach (var q in main.World.Enemies) if (q.Alive && (e == null || M.Hypot(q.X - p.X, q.Z - p.Z) < M.Hypot(e.X - p.X, e.Z - p.Z))) e = q;
            if (frame == 1) { e = Foe(); p.X = e.X - Math.Sin(e.Yaw) * 4; p.Z = e.Z - Math.Cos(e.Yaw) * 4; p.Y = e.Y; }
            p.Health = 100; var inp = new PlayerInput();
            if (e != null && frame < 260) { p.Yaw = Math.Atan2(-(e.X - p.X), -(e.Z - p.Z)); p.Pitch = -.25; }
            if (frame > 60) { inp.Fire = frame % 60 < 5; p.Shells = 8; }
            main.Script = inp; if (frame % 20 == 0) Save($"g{frame / 20:00}"); if (frame > (arg[2] == "" ? 400 : Nums(arg[2])[0])) GetTree().Quit();
        }
        else if (arg[0] == "bolts")
        {
            // stand in front of a knight and let it shoot; pictures while bolts are in the air
            var w = main.World; var p = w.Player; var e = aim ??= Foe(); double d = Nums(arg[2])[0]; bool fly = e.Fly != null || e.Sneak != null || e.Def.Floats, big = fly || e.Def.Type == "juggernaut", far = d > 6;
            bool Look() => fly ? e.State is "dive" or "combo" || e.State is "cast" or "wavecast" && e.AttackT > .4 || w.Shots.List.Exists(s => s.Kind == "fireorb") : big ? far ? e.Throw is { Phase: 2 } || w.Shots.List.Exists(s => s.Box) : e.State == "slam" && e.AttackT >= .5 || w.Shots.Waves.Count > 0 : w.Shots.List.Count > 0;
            if (frame == 1) { (p.X, p.Z) = w.Physics.MoveCircle(e.X, e.Z, -Math.Sin(e.Yaw) * d, -Math.Cos(e.Yaw) * d, p.Radius, e.Y); p.Y = e.Y; if (big && far) e.Reload = .01; }
            p.Health = 100; p.Yaw = Math.Atan2(-(e.X - p.X), -(e.Z - p.Z)); p.Pitch = -.05; main.Script = new PlayerInput { Sword = frame > 60 && !big && w.Shots.List.Count > 0 };
            for (int i = 0; i < (big ? 6000 : 900) && !Look() && !((e.State == "aim" && e.AttackT >= .9 || e.State == "spit" && e.AttackT >= .42)); i++) { p.Health = 100; w.Update(1 / 120.0, default); }
            if (frame > 1 && Look() && (!big || frame % 3 == 0)) { GD.Print($"enemy alive {e.Alive} state {e.State} bolts {w.Shots.List.Count} distance {e.DistP:F1}"); Save($"b{shot++:00}"); }
            if (shot >= 12 || frame > 90) GetTree().Quit();
        }
        else if (arg[0] == "kill")
        {
            // shoot one ghoul from further away until it falls, always looking at it
            var p = main.World.Player; var e = Foe(); var n = Nums(arg[2]); int every = (int)n[1];
            if (frame == 1) { p.X = e.X - Math.Sin(e.Yaw) * n[0]; p.Z = e.Z - Math.Cos(e.Yaw) * n[0]; p.Y = e.Y; }
            p.Health = 100; p.Shells = 8; p.Yaw = Math.Atan2(-(e.X - p.X), -(e.Z - p.Z)); double d = M.Hypot(e.X - p.X, e.Z - p.Z); p.Pitch = Math.Atan2(e.Y + e.LeapY + (e.Alive ? 1.1 : .4) - p.EyeY, d);
            // same for a flyer or the warlock, until it has lost a wing or is nearly dead
            for (int i = 0; (e.Fly != null || e.Def.Floats) && frame == 4 && i < 6000 && e.Alive && e.Fly is not { Clipped: true } && e[Part.Torso].Hp > 25; i++) { p.Health = 100; p.Shells = 8; p.Yaw = Math.Atan2(-(e.X - p.X), -(e.Z - p.Z)); p.Pitch = Math.Atan2(e.Y + e.LeapY + 1.5 - p.EyeY, M.Hypot(e.X - p.X, e.Z - p.Z)); main.World.Update(1 / 120.0, new PlayerInput { Fire = i % 60 < 4 }); }
            // a giant takes many shots: hurry through the fight until it drops to its knees
            for (int i = 0; e.Def.Giant && frame == 4 && i < 6000 && e.Alive && !e.Slumped; i++) { p.Health = 100; p.Shells = 8; p.Yaw = Math.Atan2(-(e.X - p.X), -(e.Z - p.Z)); p.Pitch = Math.Atan2(e.Y + 1.6 - p.EyeY, M.Hypot(e.X - p.X, e.Z - p.Z)); main.World.Update(1 / 120.0, new PlayerInput { Fire = i % 60 < 4 }); }
            main.Script = new PlayerInput { Fire = e.Alive && (e.Slumped ? frame % 10 < 2 && frame > 28 : frame % 30 < 3 && frame > 5), MoveZ = e.Alive ? d < n[0] - 2 ? -1 : 0 : d > 3 ? 1 : 0 };
            if (frame % every == 0) { GD.Print($"alive {e.Alive} gibbed {e.Gibbed} state {e.State} slumped {e.Slumped} wing off {e.Fly is { Clipped: true }} height {e.LeapY:F1} body {e[Part.Torso].Hp:F0} distance {d:F1}"); Save($"k{frame / every:00}"); } if (frame >= every * 12) GetTree().Quit();
        }
        else if (arg[0] == "weapon")
        {
            // sword | hook (reel in, then throw) | swing | limb (tear the head off, then throw it) | crate | cratecut, with a picture every few frames
            var a = arg[2].Split(','); string kind = a[0]; int now = (int)Math.Round(t * 60) + 1; t += dt; double far = Nums(a[1])[0]; int every = (int)Nums(a[2])[0]; var w = main.World; var p = w.Player; var h = w.Hook;
            var e = aim ??= Foe(); var c = w.Crates.List.Count > 0 ? w.Crates.List[0] : null; bool box = kind.StartsWith("crate"), pull = h.Phase == Harpoon.Phases.Pulling;
            if (frame == 1)
            {
                double x = box ? c!.X : e.X, z = box ? c!.Z : e.Z, y = box ? c!.Y : e.Y, best = -1, turn = 0;
                for (int i = 0; i < 16; i++) { var q = w.Physics.MoveCircle(x, z, Math.Cos(i * .3927) * far, Math.Sin(i * .3927) * far, p.Radius, y); double r = M.Hypot(q.X - x, q.Z - z); if (r > best + .01 && w.Physics.HasLOS(x, y + 1, z, q.X, y + 1.8, q.Z)) { best = r; turn = i * .3927; } }
                (p.X, p.Z) = w.Physics.MoveCircle(x, z, Math.Cos(turn) * far, Math.Sin(turn) * far, p.Radius, y); p.Y = y;
            }
            p.Health = 100; var inp = new PlayerInput(); double tx = box && c != null ? c.X : e.X, tz = box && c != null ? c.Z : e.Z, ty = box && c != null ? c.Y + .3 : e.Y + (kind == "limb" ? 1.8 : 1.1);
            if (!pull && (now < 40 || now > 70 && kind is "limb" or "sword")) { p.Yaw = Math.Atan2(-(tx - p.X), -(tz - p.Z)); p.Pitch = Math.Atan2(ty - p.EyeY, M.Hypot(tx - p.X, tz - p.Z)); }
            if (kind is "sword" or "cratecut") inp.Sword = now % 44 is 10 or 11;
            else inp.Harpoon = now is >= 10 and < 12 || kind == "hook" && pull && (now is > 30 and < 80 or > 90 and < 110) || kind == "limb" && now is >= 80 and < 82;
            if (kind == "swing" && pull) inp.LookYaw = .09 * Math.Sin(now * .06);
            main.Script = inp; if (now / every > shot) { shot = now / every; GD.Print($"{kind} {now}: {h.Phase} distance {M.Hypot(e.X - p.X, e.Z - p.Z):F1} hp {e[Part.Torso].Hp:F0} enemy alive {e.Alive} up {e.LeapY:F2} flung {e.Flung} carry {h.Carry?.Part} crates {w.Crates.List.Count} rope {h.Rope:F1}"); Save($"{kind}{now / every:00}"); }
            if (now >= every * 12) GetTree().Quit();
        }
        else if (arg[0] == "keys")
        {
            // press the real keys and buttons (run without a window), including a restart after dying
            var w = main.World; main.Script = null;
            void Key_(Key k, bool on) => Input.ParseInputEvent(new InputEventKey { PhysicalKeycode = k, Pressed = on });
            void Btn(MouseButton b, bool on) => Input.ParseInputEvent(new InputEventMouseButton { ButtonIndex = b, Pressed = on });
            void Tell(string what) => GD.Print($"frames keys {what}: mouse {Input.MouseMode} sword {w.Blade.T >= 0} harpoon {w.Hook.Phase} slow {w.SlowMo:F2} shells {w.Player.Shells} alive {w.Player.Alive} time {w.Time:F1}");
            if (w.Player.Alive && frame < 470) w.Player.Health = 100;
            switch (frame)
            {
                case 1: main.Title(); break;
                case 5: Btn(MouseButton.Right, true); Key_(Key.Enter, true); break;
                case 6: Key_(Key.Enter, false); break;
                case 12: Tell("Enter on the title with the right button held (harpoon must stay Idle)"); Btn(MouseButton.Right, false); break;
                case 20: Key_(Key.E, true); break;
                case 24: Tell("E"); Key_(Key.E, false); break;
                case 80: Btn(MouseButton.Right, true); break;
                case 84: Tell("right button"); Btn(MouseButton.Right, false); break;
                case 200: Key_(Key.Ctrl, true); break;
                case 225: Tell("Ctrl"); Key_(Key.Ctrl, false); break;
                case 230: { var e = aim = w.Enemies.Find(q => q.Def.Type == "ghoul")!; var p = w.Player; e.X = p.X - Math.Sin(p.Yaw) * 1.8; e.Z = p.Z - Math.Cos(p.Yaw) * 1.8; e.Y = p.Y; e[Part.Torso].Hp = e[Part.Torso].Max * .3; Key_(Key.Q, true); break; }
                case 235: GD.Print($"frames keys Q: finisher {w.Exec?.Kind}"); Key_(Key.Q, false); break;
                case 255: GD.Print($"frames keys finisher view: camera {main.Cam.Position.DistanceTo(new((float)w.Player.X, (float)w.Player.EyeY, (float)w.Player.Z)):F1} m from your eyes"); break;
                case 450: GD.Print($"frames keys finisher over: {w.Exec == null}, enemy alive {aim!.Alive}"); Btn(MouseButton.Left, true); break;
                case 454: Tell("left button"); Btn(MouseButton.Left, false); break;
                case 470: w.HurtPlayer(500, w.Player.X + 1, w.Player.Z, 1); break;
                case 650: Tell("dead"); Key_(Key.Enter, true); break;
                case 654: Key_(Key.Enter, false); { ulong was = Time.GetTicksMsec(); main.NewRun(3); GD.Print($"frames keys a new run takes {Time.GetTicksMsec() - was} ms"); w = main.World; } break;
                case 690: Tell("after restart"); main.Play(2); w = main.World; break;
                case 694: GD.Print($"frames keys 2: forest {w.Level.Forest}, enemies {w.Enemies.Count}"); w.HurtPlayer(500, w.Player.X + 1, w.Player.Z, 1); break;
                case 874: Key_(Key.Enter, true); break;
                case 878: Key_(Key.Enter, false); GD.Print($"frames keys restart in the forest: forest {w.Level.Forest}, alive {w.Player.Alive}"); main.Play(1); w = main.World; break;
                case 882: GD.Print($"frames keys 1: forest {w.Level.Forest}"); main.Play(3); w = main.World; break;
                case 890: GD.Print($"frames keys 3: towers {w.Level.IsTower}, enemies {w.Enemies.Count}"); w.HurtPlayer(500, w.Player.X + 1, w.Player.Z, 1); break;
                case 1070: Key_(Key.Enter, true); break;
                case 1074: Key_(Key.Enter, false); GD.Print($"frames keys restart in the towers: towers {w.Level.IsTower}, alive {w.Player.Alive}"); main.Play(4); w = main.World; break;
                case 1080: GD.Print($"frames keys 4: heaven {w.Level.IsHeaven}, enemies {w.Enemies.Count}"); main.Play(5); w = main.World; break;
                case 1084: GD.Print($"frames keys 5: hell {w.Level.IsHell}, enemies {w.Enemies.Count}, boss {w.Boss?.Def.Type}"); w.HurtPlayer(500, w.Player.X + 1, w.Player.Z, 1); break;
                case 1264: Key_(Key.Enter, true); break;
                case 1268: Key_(Key.Enter, false); GD.Print($"frames keys restart in hell: hell {w.Level.IsHell}, alive {w.Player.Alive}"); GetTree().Quit(); break;
            }
        }
        else if (arg[0] == "journey")
        {
            // the whole way from the castle to Satan's fall: in each level take the key, go to the gate and walk through it into the next
            var w = main.World; var p = w.Player; int n = w.Level.Index; var s = w.Level.Now; p.Health = 100; frame--; t += dt;
            if (shot == 0) { shot = 1; foreach (var q in w.Enemies) if (q != w.Boss) q.Removed = true; t = 0; Next(); }
            if (n != shot && w.Scene == null) { GD.Print($"frames journey: walked into {n}, in {w.Level.RegionAt(p.X, p.Z)?.Id}, height {p.Y:F1}, key {w.HasKey}"); Save("j" + n + "a", true); shot = n; t = 0; Next(); }
            void Next() { var k = w.Level.Now; if (n != 3) (p.X, p.Y, p.Z) = (k.Key.X, k.Key.Y, k.Key.Z); p.Vx = p.Vy = p.Vz = 0; }
            if (t < 1) { main.Script = default(PlayerInput); buzz = 0; return; }
            if (buzz == 0) { buzz = 1; GD.Print($"frames journey: level {n} key taken {s.KeyTaken}, on screen {w.HasKey}, gate unlocked {s.Gate.Unlocked}"); Save("j" + n + "k", true); (p.X, p.Y, p.Z, p.Yaw, p.Pitch) = (s.Gate.X, s.Gate.Y, s.Gate.Z + 6, 0, 0); p.Vx = p.Vy = p.Vz = 0; }
            if (t > 2.2 && buzz == 1) { buzz = 2; Save("j" + n + "g", true); }
            if (t > 3.4 && buzz == 2) { buzz = 3; Save("j" + n + "h", true); }
            p.Yaw = 0; main.Script = new PlayerInput { MoveZ = t > 2.2 && w.Scene == null ? 1 : 0 };
            if (shot == 5 && w.Boss is { Alive: true } b && t > 9 && buzz < 9) { GD.Print($"frames journey: Satan {b.State}, {b.Z - p.Z:F0} m away"); Save("j5s", true); (p.X, p.Y, p.Z) = (b.X, b.Y, b.Z + 4); b.Yaw = Math.PI; b.Alert = b.Slumped = true; b.SlumpDrop = b.Def.Slump; b[Part.Torso].Hp = b[Part.Torso].Max * .1; w.StartFinisher(b, "g_devil"); t = 5; buzz = 9; }
            if (w.Won || t > 60) { GD.Print($"frames journey: end in level {n}, won {w.Won}, in {w.Level.RegionAt(p.X, p.Z)?.Id}"); Save("j9", true); GetTree().Quit(); }
        }
        else if (arg[0] == "heaven")
        {
            // take the golden key, open the huge gate and walk through the fog to the throne
            var w = main.World; var p = w.Player; var g = w.Level.Stages[4].Gate; p.Health = 100; w.Enemies.ForEach(q => q.Removed = true);
            if (frame == 1) { var k = w.Level.KeyPos; (p.X, p.Y, p.Z, p.Yaw, p.Pitch) = (k.X, k.Y, k.Z + 1, 0, .1); }
            if (frame == 10) { GD.Print($"frames heaven: key {w.HasKey} unlocked {g.Unlocked}"); Save("h0", true); }
            if (frame == 11) (p.X, p.Y, p.Z, p.Yaw) = (g.X, g.Y, g.Z + 6, 0);
            if (frame is 60 or 160) { GD.Print($"frames heaven: gate open {g.Open:F2}"); Save("h" + frame / 60, true); }
            main.Script = new PlayerInput { MoveZ = frame > 160 ? 1 : 0 };
            if (frame > 160 && shot < 6 && frame % 20 == 0) { GD.Print($"frames heaven: {g.Z - p.Z:F1} m past the gate"); Save("h" + (3 + shot++), true); }
            if (frame > 160 && p.Z < g.Z - 28 || frame > 700) { GD.Print($"frames heaven: end {g.Z - p.Z:F1} m past the gate, in {w.Level.RegionAt(p.X, p.Z)?.Id}"); Save("h9", true); GetTree().Quit(); }
        }
        else if (arg[0] == "spike")
        {
            // a rock spike torn off the ceiling and hurled at an enemy in front of you, at chosen moments; then you burn and Satan wakes: x,y,z,yaw,pitch,distance;moments
            var part = arg[2].Split(';'); var n = Nums(part[0]); var at = Nums(part[1]); var w = main.World; var p = w.Player; var e = aim ??= Foe(); if (shot >= at.Length + 1) { GetTree().Quit(); return; }
            if (frame == 1) { w.Enemies.ForEach(q => { if (q != e && q != w.Boss) q.Removed = true; }); (p.X, p.Y, p.Z, p.Yaw, p.Pitch) = (n[0], n[1], n[2], n[3], n[4]); e.X = p.X - Math.Sin(p.Yaw) * n[5]; e.Z = p.Z - Math.Cos(p.Yaw) * n[5]; e.Y = p.Y; e.LeapY = 0; w.Hook.Carry = new Carried { Spike = w.Spikes[0], Part = Part.Head }; w.Spikes[0].State = Stalactite.Is.OnHarpoon; }
            p.Health = 100; if (shot == at.Length) { w.Boss!.State = "stalk"; p.BurnT = 1.6; main.Script = default(PlayerInput); if (frame % 12 != 0) return; Save("sp" + shot++, true); return; }
            main.Script = new PlayerInput { Harpoon = frame is > 20 and < 24 }; if (frame < 24) return; t += dt; if (t < at[shot]) return;
            GD.Print($"frames spike {at[shot]}: state {w.Spikes[0].State} enemy alive {e.Alive} pinned {e.Pinned != null} at {e.X:F1} {e.Y:F1} {e.Z:F1}"); Save("sp" + shot++, true);
        }
        else if (arg[0] == "drag")
        {
            // Satan drags you from God's throne to hell, at chosen seconds (after landing: 10 + seconds); then he is beaten: 20 + seconds
            var at = Nums(arg[2]); if (shot >= at.Length) { GetTree().Quit(); return; }
            double want = at[shot]; bool landed = want >= 10; var w = main.World;
            if (frame == 1) { var c = w.Level.Throne; w.Enemies.ForEach(q => { if (q.Z > w.Level.Stages[5].Start.Z + 60) q.Removed = true; }); var p = w.Player; (p.X, p.Y, p.Z, p.Yaw) = (c.X, c.Y, c.Z + 10.5, 0); p.Health = 63; p.Shells = 5; }
            if (want < 20 && (landed ? w.Level.IsHeaven : w.Scene == null) || w.Scene != null && w.Scene.T < want + (landed ? w.Scene.LandT - 10 : 0)) return; // the game itself plays the scene
            if (want >= 20)
            {
                if (w.Exec == null && !w.Won && w.Boss is { Alive: true } b)
                {
                    var p = w.Player; for (int i = 0; i < 600 && w.Scene != null; i++) w.Update(1 / 120.0, default);
                    (p.X, p.Y, p.Z) = (b.X, b.Y, b.Z + 4); p.Yaw = 0; b.Yaw = Math.PI; b.Alert = true; b.Slumped = true; b.SlumpDrop = b.Def.Slump; b[Part.Torso].Hp = b[Part.Torso].Max * .1; w.StartFinisher(b, "g_devil"); t = -1;
                }
                for (int i = 0; i < 3000 && (t < want - 20 || w.Exec != null); i++) { w.Hitstop = 0; if (w.Exec == null) t = t < 0 ? 0 : t + 1 / 120.0; w.Player.Health = 100; w.Update(1 / 120.0, default); }
            }
            if (want >= 20) w.Hitstop = 1; if (want >= 20 && frame % wait != 0) return;
            GD.Print($"frames drag {want}: hell {w.Level.IsHell} scene {w.Scene?.T:F2} health {w.Player.Health:F0} shells {w.Player.Shells} height {w.Player.Y:F1} boss alive {w.Boss?.Alive} won {w.Won}"); Save("d" + shot++, true);
            if (w.Won) { main.Script = null; GetTree().CreateTimer(1.2).Timeout += () => { Input.ParseInputEvent(new InputEventKey { PhysicalKeycode = Key.Enter, Pressed = true }); After(); }; }
        }
        else if (arg[0] == "pad")
        {
            // press every controller button and push both sticks (run without a window)
            var w = main.World; var p = w.Player; main.Script = null; main.Pad.Test = 0;
            void B(JoyButton b, bool on) => Input.ParseInputEvent(new InputEventJoypadButton { Device = 0, ButtonIndex = b, Pressed = on });
            void A(JoyAxis a, double v) => Input.ParseInputEvent(new InputEventJoypadMotion { Device = 0, Axis = a, AxisValue = (float)v });
            void Tell(string what) => GD.Print($"frames pad {what}: moved {M.Hypot(p.X - from.X, p.Z - from.Z):F2} turned {p.Yaw - from.Y:F3} up {p.Pitch - tilt:F3} sword {w.Blade.T >= 0} harpoon {w.Hook.Phase} wings {p.WingFlying} slow {w.SlowMo:F2} shells {p.Shells} alive {p.Alive} used {main.Pad.Used} buzz {buzz}");
            void Mark() { from = new(p.X, p.Yaw, p.Z); tilt = p.Pitch; buzz = 0; }
            if (frame == 1) main.Pad.Shaken = (_, _, _) => buzz++;
            if (p.Alive && frame < 990) p.Health = 100;
            switch (frame)
            {
                case 5: Mark(); A(JoyAxis.LeftY, -.12); A(JoyAxis.RightX, .12); break;
                case 35: Tell("sticks barely touched (nothing may move)"); Mark(); A(JoyAxis.RightX, 0); A(JoyAxis.LeftY, -1); break;
                case 65: Tell("left stick forward half a second"); A(JoyAxis.LeftY, 0); break;
                case 95: Mark(); A(JoyAxis.RightX, 1); break;
                case 125: Tell("right stick right half a second"); Mark(); A(JoyAxis.RightX, 0); A(JoyAxis.RightY, -1); break;
                case 140: Tell("right stick up a quarter second"); A(JoyAxis.RightY, 0); p.Pitch = 0; break;
                case 150: B(JoyButton.X, true); break;
                case 154: Tell("X"); break;
                case 210: Tell("X still held (one swing only)"); B(JoyButton.X, false); Mark(); A(JoyAxis.TriggerRight, 1); break;
                case 214: Tell("right trigger"); A(JoyAxis.TriggerRight, 0); break;
                case 280: Mark(); B(JoyButton.RightShoulder, true); break;
                case 284: Tell("RB"); B(JoyButton.RightShoulder, false); break;
                case 870: { var e = w.Enemies.FindLast(q => q.Def.Type == "ghoul")!; Mark(); e.X = p.X - Math.Sin(p.Yaw) * 7; e.Z = p.Z - Math.Cos(p.Yaw) * 7; e.Y = p.Y; p.Pitch = 0; B(JoyButton.RightShoulder, true); break; }
                case 879: B(JoyButton.RightShoulder, false); break;
                case 888: Tell("RB again"); B(JoyButton.B, true); break;
                case 892: Tell("B pulls the harpoon back"); B(JoyButton.B, false); break;
                case 398: { var e = w.Enemies.Find(q => q.Def.Type == "knight" && q.Alive)!; double yaw = p.Yaw, tilted = p.Pitch, d = 8; e.X = p.X - Math.Sin(yaw) * d; e.Z = p.Z - Math.Cos(yaw) * d; e.Y = p.Y; double drop = p.EyeY - e.Y - e.LeapY - 1.05 * e.Def.Scale; p.Pitch = -Math.Atan2(drop, d); double on = w.AimFriction(); p.Yaw += .05; double near = w.AimFriction(); p.Yaw = yaw + .4; double off = w.AimFriction(); GD.Print($"frames pad aim speed on an enemy {on:F2}, at its edge {near:F2}, beside it {off:F2}"); p.Yaw = yaw; p.Pitch = tilted; break; }
                case 400: A(JoyAxis.TriggerLeft, 1); break;
                case 425: Tell("left trigger"); A(JoyAxis.TriggerLeft, 0); break;
                case 470: Mark(); B(JoyButton.LeftShoulder, true); break;
                case 480: Tell("LB"); B(JoyButton.LeftShoulder, false); break;
                case 560: { var e = aim = w.Enemies.Find(q => q.Def.Type == "ghoul")!; e.X = p.X - Math.Sin(p.Yaw) * 1.8; e.Z = p.Z - Math.Cos(p.Yaw) * 1.8; e.Y = p.Y; e[Part.Torso].Hp = e[Part.Torso].Max * .3; B(JoyButton.RightStick, true); break; }
                case 565: GD.Print($"frames pad R3: finisher {w.Exec?.Kind}"); B(JoyButton.RightStick, false); break;
                case 1000: Mark(); w.HurtPlayer(500, p.X + 1, p.Z, 1); break;
                case 1010: Tell("dead"); B(JoyButton.A, true); break;
                case 1015: B(JoyButton.A, false); GD.Print($"frames pad A too early: still dead {!main.World.Player.Alive}"); break;
                case 1148: A(JoyAxis.TriggerRight, 1); break;
                case 1150: B(JoyButton.A, true); break;
                case 1154: B(JoyButton.A, false); break;
                case 1180: Tell("restarted with the trigger held (no shot: 8 shells)"); A(JoyAxis.TriggerRight, 0); break;
                case 1190: Input.ParseInputEvent(new InputEventKey { PhysicalKeycode = Key.W, Pressed = true }); break;
                case 1194: Tell("keyboard takes over"); GetTree().Quit(); break;
            }
        }
        else if (arg[0] == "pads")
        {
            // two controllers, one each: everything on one of them may only move its own player (run without a window, with COOP=1)
            var w = main.World; var a = w.Seats[0]; var b = w.Seats[1]; if (frame == 1) { main.Script = null; main.Start(); main.Pad.Test = 0; main.Pad2.Test = 1; w.InfHealth = true; foreach (var e in w.Enemies) e.Removed = true; }
            void Btn(int d, JoyButton k, bool on) => Input.ParseInputEvent(new InputEventJoypadButton { Device = d, ButtonIndex = k, Pressed = on });
            void Axis(int d, JoyAxis k, double v) => Input.ParseInputEvent(new InputEventJoypadMotion { Device = d, Axis = k, AxisValue = (float)v });
            string One(Seat s) => FormattableString.Invariant($"[x {s.P.X:F1} z {s.P.Z:F1} yaw {s.P.Yaw:F2} shells {s.P.Shells} sword {s.Blade.T >= 0} hook {s.Hook.Phase} wings {s.P.WingFlying} bubble {s.Bubble:F1} alive {s.P.Alive} health {s.P.Health:F0} map {main.Eyes[s.Id].Hud.Map.Big}]");
            int part = frame / 60, d = part % 2; if (frame % 60 == 5) buzz = part;
            switch (part / 2, frame % 60)
            {
                case (0, 5): Axis(d, JoyAxis.LeftY, -1); Axis(d, JoyAxis.RightX, .6); break; case (0, 40): Axis(d, JoyAxis.LeftY, 0); Axis(d, JoyAxis.RightX, 0); break;
                case (1, 5): Axis(d, JoyAxis.TriggerRight, 1); break; case (1, 12): Axis(d, JoyAxis.TriggerRight, 0); break; case (2, 5): Btn(d, JoyButton.X, true); break; case (2, 8): Btn(d, JoyButton.X, false); break;
                case (3, 5): Btn(d, JoyButton.RightShoulder, true); break; case (3, 25): Btn(d, JoyButton.RightShoulder, false); break; case (4, 5): Axis(d, JoyAxis.TriggerLeft, 1); break; case (4, 50): Axis(d, JoyAxis.TriggerLeft, 0); break;
                case (5, 5): Btn(d, JoyButton.LeftShoulder, true); break; case (5, 50): Btn(d, JoyButton.LeftShoulder, false); break; case (6, 5): Btn(d, JoyButton.Back, true); break; case (6, 8): Btn(d, JoyButton.Back, false); break;
                case (7, 5): Btn(d, JoyButton.Start, true); break; case (7, 8): Btn(d, JoyButton.Start, false); break; case (7, 30): GD.Print($"frames pads {d}: start -> {main.Now}"); main.Resume(); break;
                // one falls and comes back; then both
                case (8, 5): if (d == 0) { w.InfHealth = false; w.As(b, () => w.HurtPlayer(500, b.P.X + 1, b.P.Z, 1)); GD.Print($"frames pads player 2 down: {main.Now}, over {w.Dead}"); } break;
                case (12, 5): if (d == 0) { GD.Print($"frames pads after 8 s: {One(b)}"); foreach (var s in w.Seats) w.As(s, () => w.HurtPlayer(500, s.P.X + 1, s.P.Z, 1)); } break;
                case (12, 40): GD.Print($"frames pads both down: {main.Now}, over {w.Dead}"); if (d == 1) { main.Again(); GD.Print($"frames pads again: {main.Now}, players {main.World.Seats.Length}"); main.Title(1); GD.Print($"frames pads title: {main.Now}, players {main.World.Seats.Length}, screens {main.Eyes.Count}"); GetTree().Quit(); } break;
            }
            if (part < 14 && frame % 60 == (part / 2 is 1 or 4 or 5 ? 45 : part / 2 is 2 or 3 ? 15 : 55)) GD.Print($"frames pads {d} step {part / 2}: 1 {One(a)}  2 {One(b)}");
        }
        else if (arg[0] == "map")
        {
            // stand in the middle of the first so many rooms of the level, then look at the map: "rooms,yaw;rooms,yaw" (each one adds to what you know)
            var list = arg[2].Split(';'); var w = main.World; var p = w.Player; if (frame == 1) { w.InfHealth = true; foreach (var e in w.Enemies) e.Removed = true; }
            if (frame < pause) return; if (frame == pause && frame > 1) { Save((w.Level.Index > 1 ? "l" + w.Level.Index : "") + "map" + shot, true); GD.Print($"frames map explored {w.ExploredCount} gates {string.Join("", Array.ConvertAll(w.Level.Stages, s => s?.Gate.Seen == true ? 1 : 0))} keys {string.Join("", Array.ConvertAll(w.Level.Stages, s => s?.KeySeen == true ? 1 : 0))}"); shot++; }
            if (shot >= list.Length) { GetTree().Quit(); return; }
            var n = Nums(list[shot]); int k = 0;
            foreach (var r in w.Level.Regions) if (r.Level == w.Level.Index && k++ < n[0]) for (int i = 0; i < 13; i++) { p.X = (r.X + r.W / 2.0) * Level.Cell; p.Z = (r.Z + r.H / 2.0) * Level.Cell; p.Y = w.Level.FloorAt(p.X, p.Z); p.Vx = p.Vy = p.Vz = 0; w.Update(1 / 60.0, default); }
            p.Yaw = n[1]; main.Hud.Map.Big = shot % 2 == 1; pause = frame + 6;
        }
        else if (arg[0] == "menu")
        {
            // walk through the menus: one step every 8 frames (or WAIT), "title;Down;Enter;pic:name;pad:A;click:.5,.5;move:.5,.5;die;win;play:3;wait:60;hold:Escape"
            var list = arg[2].Split(';'); if (frame == 1) { Finder.OnlyThisPc = true; Online.NoMeeting = OS.GetEnvironment("MEET") == ""; Online.Odd = e => GD.Print("frames ERROR odd " + e); main.Script = null; main.Title(1); }
            if (frame < pause || frame % (wait == 10 ? 8 : wait) != 0) return; if (shot >= list.Length) { GetTree().Quit(); return; }
            var step = list[shot++]; var (what, v) = step.Split(':') is { Length: 2 } two ? (two[0], two[1]) : (step, ""); var w = main.World;
            void Mouse(string at, InputEventMouse ev) { var n = Nums(at); ev.Position = new Vector2((float)n[0], (float)n[1]) * GetWindow().Size; ev.GlobalPosition = ev.Position; Input.ParseInputEvent(ev); }
            if (what == "pic") { Save(v, true); GD.Print(FormattableString.Invariant($"frames menu view {main.Cam.Position} turned {main.Cam.Rotation}")); } else if (what == "wait") pause = frame + int.Parse(v); else if (what == "title") main.Title(1); else if (what == "play") main.Play(int.Parse(v)); else if (what == "die") w.HurtPlayer(500, w.Player.X + 1, w.Player.Z, 1); else if (what == "win") w.Won = true;
            else if (what == "move") Mouse(v, new InputEventMouseMotion { Relative = Vector2.One }); else if (what == "click") foreach (bool on in new[] { true, false }) Mouse(v, new InputEventMouseButton { ButtonIndex = MouseButton.Left, Pressed = on });
            else if (what == "hit") w.HurtPlayer(30, w.Player.X + 1, w.Player.Z, 1); else if (what is "hold" or "let") Input.ParseInputEvent(new InputEventKey { PhysicalKeycode = Enum.Parse<Key>(v), Pressed = what == "hold" });
            else if (what == "keep")
            {
                // save, spoil everything, load again: must be the same
                static string All() => string.Join(" ", Settings.Mouse, Settings.Brightness, Settings.Rows, Settings.InvertY, Settings.Smooth, Settings.God, string.Join(",", Settings.Keys), string.Join(",", Settings.Pads), Settings.Beside, string.Join(",", Settings.Pads2));
                Settings.File = "user://settings_test.cfg"; Settings.Beside = true; Settings.Pads2[(int)Act.Fire] = 3; Settings.Save(); string a = All(); Settings.Mouse = Settings.Brightness = 9; Settings.Rows = 0; Settings.ResetKeys(); Settings.Beside = Settings.Smooth = Settings.InvertY = Settings.God = false; Settings.Load(); GD.Print($"frames menu settings kept: {a == All()} {a}"); DirAccess.RemoveAbsolute(Settings.File); Settings.File = "";
            }
            else if (what == "auto") { int n = int.Parse(v); main.Script = n > 0 ? new PlayerInput { MoveZ = 1, LookYaw = .01, Fire = true } : null; }
            else if (what == "wheel") Mouse("0.5,0.5", new InputEventMouseButton { ButtonIndex = MouseButton.WheelDown, Pressed = true });
            else if (what == "pad") { main.Pad.Test = 0; bool rt = v == "RT"; void Set(bool on) => Input.ParseInputEvent(rt ? new InputEventJoypadMotion { Device = 0, Axis = JoyAxis.TriggerRight, AxisValue = on ? 1 : 0 } : new InputEventJoypadButton { Device = 0, ButtonIndex = Enum.Parse<JoyButton>(v), Pressed = on }); Set(true); GetTree().CreateTimer(.06).Timeout += () => Set(false); }
            else foreach (bool on in new[] { true, false }) Input.ParseInputEvent(new InputEventKey { PhysicalKeycode = Enum.Parse<Key>(step), Pressed = on });
            GetTree().CreateTimer(.05).Timeout += () => GD.Print(FormattableString.Invariant($"frames menu {step} -> {main.Menu.State} | {(w.Online ? string.Join(" ", Array.ConvertAll(main.World.Seats, s => FormattableString.Invariant($"P{s.Id + 1}{(s.Away ? " away" : s.P.Alive ? "" : " dead")} {s.P.X:F1},{s.P.Y:F1},{s.P.Z:F1} hp {s.P.Health:F0} {s.P.Kills}/{s.P.Deaths}"))) + " foes " + main.World.Enemies.FindAll(e => e.Alive).Count : "")} level {main.World.Level.Index} time {main.World.Time:F1} health {main.World.Player.Health} shells {main.World.Player.Shells} wings {main.World.Player.WingEnergy:F1} slow {main.World.SlowMo:F1} map {(main.Hud.Map.Big ? "big" : "small")} rows {main.View.Size.Y} smooth {main.View.ScreenSpaceAA} light {Settings.Brightness:F2} invert {Settings.InvertY} shadows {Settings.Shadows} volume {Settings.Volume:F2} music {Settings.Music:F2} mouse {Settings.Mouse:F2} sword {Settings.KeyName(Settings.Keys[(int)Act.Sword])}/{Settings.PadName(Settings.Pads[(int)Act.Sword])}"));
        }
        else if (arg[0] == "bench")
        {
            // stand still at each spot for 1.4 s, measure the last second
            var list = arg[2].Split(';'); t += dt; if (t > .4) ms.Add(dt);
            if (t > 1.4)
            {
                double sum = 0; foreach (var v in ms) sum += v; ms.Sort(); GD.Print(FormattableString.Invariant($"frames spot {shot}: {ms.Count / sum:F0} fps, worst 5% {1 / ms[(int)(ms.Count * .95)]:F0} fps, draws {RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.TotalDrawCallsInFrame)}, seen {Drawn(RenderingServer.ViewportRenderInfoType.Visible)}, shadows {Drawn(RenderingServer.ViewportRenderInfoType.Shadow)}"));
                if (OS.GetEnvironment("WHAT") != "") What();
                ms.Clear(); t = 0; if (++shot >= list.Length) { GetTree().Quit(); return; }
            }
            Pose(list[shot]); main.World.Player.Health = 100;
        }
    }
}
