using System;
using System.Globalization;
using System.IO;
using Godot;
namespace Bloodkeep;

/// <summary>Only for checking the game: takes pictures from fixed spots or measures speed. Never runs in normal play.</summary>
public partial class TestRig : Node
{
    readonly Main main; Carried? carried; Enemy? aim; readonly string[] arg; int frame, shot; double t, flash, tilt; V3 from; int buzz; readonly System.Collections.Generic.List<double> ms = new();
    public TestRig(Main m, string a) { main = m; arg = a.Split('@'); ProcessPriority = -10; main.Script = default(PlayerInput); }
    readonly int wait = int.TryParse(OS.GetEnvironment("WAIT"), out int n) ? n : 10; // frames before each picture
    static double[] Nums(string s) => Array.ConvertAll(s.Split(','), x => double.Parse(x, CultureInfo.InvariantCulture));
    /// <summary>The enemy type to test, from the FOE setting (normally the first one there is).</summary>
    Enemy Foe() { var type = OS.GetEnvironment("FOE"); return main.World.Enemies.Find(e => e.Def.Type == type) ?? main.World.Enemies[0]; }
    void Pose(string s) { var n = Nums(s); var p = main.World.Player; p.X = n[0]; p.Y = n[1]; p.Z = n[2]; p.Yaw = n[3]; p.Pitch = n[4]; p.Vx = p.Vz = p.Vy = 0; if (n.Length > 5) { main.World.Hitstop = 1; main.World.Blade.T = n[5] > 0 ? n[5] : -1; main.World.Hook.Carry = n[6] > 0 ? carried ??= new Carried { Part = n[6] == 1 ? Part.Head : n[6] == 2 ? Part.ArmR : Part.LegL, Type = OS.GetEnvironment("FOE") is not ("" or "ghoul") ? OS.GetEnvironment("FOE") : "ghoul", Seed = .3, Dmg = .5 } : null; }
        if (n.Length > 7 && n[7] > 0)
        {
            // a knight right in front of you: 1 standing, 2 aiming, 3 sword, 4 armour gone, 5 closer, 6 turned, 7 bolt; a fiend: 10 spit, 11 swipe, 12 headbutt, 13 roar, 14 charge, 15 dazed, 16 on its knees, 17 blood gob; a juggernaut: 18 slam, 19 holding a crate, 20 its spikes (n[8] = how wide), 21 flying crate; a gargoyle: 22 in the air (n[8] = wing beat), 23 dive, 24 wing buffet, 25 left wing gone; a stalker: 26 double slash, 27 sidestep; a warlock: 28 throwing, 29 ring of fire, 30 a fireball; the forest: 31 howl, 32 rake, 33 snap, 34 pounce, 35 swoop, 36 screech, 37 peck, 38 haymaker, 39 bodycheck, 40 chest pound
            var e = Foe(); double d = n[7] == 5 ? 1.7 : n[7] >= 10 ? 3.4 : 2.6; e.X = p.X - Math.Sin(p.Yaw) * d; e.Z = p.Z - Math.Cos(p.Yaw) * d; e.Y = p.Y; e.Yaw = p.Yaw + Math.PI + (n[7] == 6 ? 1.1 : 0); e.Alert = true;
            var sh = main.World.Shots; sh.Waves.Clear(); foreach (var c in main.World.Crates.List) c.Held = null; e.ThrowArm = double.NaN;
            e.LeapY = n[7] is 22 or 23 or 34 or 35 ? 1.2 : 0; if (e.Fly != null) e.Fly.FlapPhase = n[7] == 22 ? n[8] : 0; if (n[7] == 25) main.World.Bus.Emit("enemy:wingLost", new WingEvent { E = e });
            if (n[7] == 19) { main.World.Crates.List[0].Held = e; e.ThrowArm = 2.6; }
            if (n[7] == 20) sh.Waves.Add(new Shockwave { Id = 1, X = e.X, Y = e.Y + .08, Z = e.Z, Max = 12.5, Radius = n[8] });
            if (n[7] == 21) { e.X += 50; sh.Spawn("crate", p.X - Math.Sin(p.Yaw) * 2, p.Y + 1.6, p.Z - Math.Cos(p.Yaw) * 2, 0, 0, 0, 1, null, 14); }
            if (n[7] is 7 or 17 or 30) { e.X += 50; bool gob = n[7] == 17; if (main.World.Shots.List.Count == 0) main.World.Shots.Spawn(n[7] == 30 ? "fireorb" : gob ? "gob" : "bolt", p.X - Math.Sin(p.Yaw) * 1.2, p.Y + 1.55, p.Z - Math.Cos(p.Yaw) * 1.2, -Math.Cos(p.Yaw) * 20, 3, Math.Sin(p.Yaw) * 20, 1, null); }
            e.AttackKind = n[7] == 2 ? "shoot" : n[7] == 3 ? "sword" : n[7] == 18 ? "slam" : n[7] == 19 ? "throw" : n[7] == 23 ? "dive" : n[7] == 24 ? "buffet" : n[7] == 26 ? "combo" : n[7] == 27 ? "blink" : n[7] == 28 ? "cast" : n[7] == 29 ? "wavecast" : n[7] is >= 31 and <= 40 ? new[] { "howl", "rake", "snap", "pounce", "swoop", "screech", "peck", "haymaker", "bodycheck", "pound" }[(int)n[7] - 31] : n[7] is >= 10 and < 16 ? new[] { "spit", "swipe", "headbutt", "roar", "charge", "stun" }[(int)n[7] - 10] : null;
            e.Slumped = n[7] == 16; e.SlumpDrop = e.Slumped ? e.Def.Slump * n[8] : 0; e[Part.Torso].Hp = e[Part.Torso].Max * (e.Slumped ? .15 : 1); e.AttackT = n[8]; foreach (var q in e.Parts) q.Armor = n[7] == 4 ? 0 : q.ArmorMax;
        }
    }
    void Save(string name, bool whole = false) { GD.Print($"picture {name} frame {frame} ghouls near {main.World.Particles.Count} drops, {main.World.Gibs.Bodies.Count} pieces"); if (DisplayServer.GetName() == "headless") return; (whole ? GetViewport() : main.View).GetTexture().GetImage().SavePng(Path.Combine(arg[1], name + ".png")); }
    public override void _Process(double dt)
    {
        frame++;
        if (arg[0] is "shots" or "ghoul") File.AppendAllText(Path.Combine(arg[1], "trace.txt"), FormattableString.Invariant($"{frame} t={Time.GetTicksMsec()} dt={dt * 1000:F1} cpu={RenderingServer.GetFrameSetupTimeCpu():F2} drops={main.World.Particles.Count} pieces={main.World.Gibs.Bodies.Count} draws={RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.TotalDrawCallsInFrame)} vram={RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.VideoMemUsed) >> 20}\n"));
        if (arg[0] == "shots")
        {
            var list = arg[2].Split(';'); if (shot >= list.Length) { GetTree().Quit(); return; }
            Pose(list[shot]); if (frame % wait != 0) return; carried = null;
            Save("gd" + shot); if (shot == 0) Save("screen", true); shot++;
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
                    p.Pitch = 0; var type = v[0] == "g_heart" ? "fiend" : v[0] == "g_helm" ? "juggernaut" : v[0] == "g_jaw" ? "sasquatch" : v.Length > 2 ? v[2] : "ghoul"; var e = aim = w.Enemies.Find(q => q.Def.Type == type)!;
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
                case 5: Btn(MouseButton.Right, true); break;
                case 6: main.TestMouse = true; break;
                case 12: Tell("right click to start (harpoon must stay Idle)"); Btn(MouseButton.Right, false); break;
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
                case 650: Tell("dead"); Btn(MouseButton.Left, true); break;
                case 654: Btn(MouseButton.Left, false); break;
                case 690: Tell("after restart"); Key_(Key.Key2, true); break;
                case 694: Key_(Key.Key2, false); GD.Print($"frames keys 2: forest {w.Level.Forest}, enemies {w.Enemies.Count}"); w.HurtPlayer(500, w.Player.X + 1, w.Player.Z, 1); break;
                case 874: Btn(MouseButton.Left, true); break;
                case 878: Btn(MouseButton.Left, false); GD.Print($"frames keys restart in the forest: forest {w.Level.Forest}, alive {w.Player.Alive}"); Key_(Key.Key1, true); break;
                case 882: GD.Print($"frames keys 1: forest {w.Level.Forest}"); GetTree().Quit(); break;
            }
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
                case 1150: A(JoyAxis.TriggerRight, 1); break;
                case 1180: Tell("restarted with the trigger held (no shot: 8 shells)"); A(JoyAxis.TriggerRight, 0); break;
                case 1190: Input.ParseInputEvent(new InputEventKey { PhysicalKeycode = Key.W, Pressed = true }); break;
                case 1194: Tell("keyboard takes over"); GetTree().Quit(); break;
            }
        }
        else if (arg[0] == "bench")
        {
            // stand still at each spot for 1.4 s, measure the last second
            var list = arg[2].Split(';'); t += dt; if (t > .4) ms.Add(dt);
            if (t > 1.4)
            {
                double sum = 0; foreach (var v in ms) sum += v; ms.Sort(); GD.Print(FormattableString.Invariant($"frames spot {shot}: {ms.Count / sum:F0} fps, worst 5% {1 / ms[(int)(ms.Count * .95)]:F0} fps, draws {RenderingServer.GetRenderingInfo(RenderingServer.RenderingInfo.TotalDrawCallsInFrame)}"));
                ms.Clear(); t = 0; if (++shot >= list.Length) { GetTree().Quit(); return; }
            }
            Pose(list[shot]); main.World.Player.Health = 100;
        }
    }
}
