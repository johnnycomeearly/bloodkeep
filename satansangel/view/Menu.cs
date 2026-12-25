using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>The title screen, the pause menu, the settings and the two end screens. Works with mouse, keyboard and controller.</summary>
public sealed partial class Menu : Control
{
    /// <summary>One line in the settings.</summary>
    sealed class Row
    {
        public string Name = "", Sub = ""; public Func<string>? Text; public Action<int>? Step; public Action? Press; public bool Wide, Head;
        public Func<double>? Get; public Action<double>? Set; public double Min, Max; public int Bind = -1; public float Span = 142; public float H => (Head ? 28 : 0) + (Sub != "" ? 42 : 34);
    }
    static readonly string[] tabs = { "GENERAL", "VIDEO", "CONTROLS", "LEVELS", "CHEATS" };
    static readonly (string, string)[] levels = { ("CASTLE", "LEVEL 1 · BLOOD KEEP"), ("FOREST", "LEVEL 2 · CURSED WOODS"), ("TOWER", "LEVEL 3 · THE SPIRE"), ("HEAVEN", "LEVEL 4 · GOLDEN CLOUDS"), ("HELL", "LEVEL 5 · RIVER OF FIRE") };
    static readonly Color Gold = new("e6b368"), Bright = new("f3cb74"), Cream = new("f8e1b6"), Sand = new("cbb08b"), Dim = new("9b8068"), Panel = new("130d0b"), Edge = new("594232"), Line = new("34251c"), Red = new("7a1612"), RedOn = new("991d17"), RedEdge = new("c68f56");
    static readonly Font mono = new SystemFont { FontNames = new[] { "Consolas", "Cascadia Mono", "DejaVu Sans Mono", "Liberation Mono", "monospace" }, FontWeight = 500 };
    static readonly Dictionary<(Font, int), Font> spaced = new();
    readonly Main main; readonly List<(Rect2 Box, int Focus, Action? Press)> spots = new(); readonly List<Row> rows = new();
    int focus, lastTop, tab, col, top, catching = -1; int catchCol; bool catchPad => catchCol > 0; bool settings, arena, duel, follow, dirty; string page = "", typed = "", note = ""; double copied; static readonly MatchSetup alone = new(), pair = new() { Humans = 2, Bots = 0 }; MatchSetup setup => duel ? pair : alone; static int ground = 1; double catchT, time; Row? drag; Rect2 dragBox; GradientTexture2D? shade;
    public Menu(Main m) { main = m; SetAnchorsPreset(LayoutPreset.FullRect); MouseFilter = MouseFilterEnum.Ignore; TextureFilter = TextureFilterEnum.LinearWithMipmaps; }
    public string State => $"{main.Now}{(settings ? " settings " + tabs[tab] : "")}{(arena ? duel ? " deathmatch for two" : " deathmatch" : "")}{(page == "two" ? " two players" : page != "" ? $" online {page} [{typed}] {note}" : "")}{(main.Net is { } n ? $" room {(n.In ? n.Players + " in" : "knocking")}{(n.Playing ? " playing" : "")}" : "")} at {focus}{(catching >= 0 ? " waiting for a " + (catchPad ? "button" : "key") : "")}";

    /// <summary>A different screen comes up: start at its first button.</summary>
    public void Reset() { arena = false; page = ""; if (settings) Close(); focus = lastTop = 0; catching = -1; drag = null; }
    void Close() { settings = false; catching = -1; drag = null; col = 0; focus = main.Now == Mode.Title ? lastTop : 1; }
    void Open(int t) { settings = true; tab = t; focus = col = top = 0; catching = -1; Fill(); }

    /// <summary>The choices for a deathmatch: you against the computer, or two players with half the screen each.</summary>
    void OpenArena(bool two)
    {
        arena = true; duel = two; page = ""; int least = two ? 0 : 1; focus = 3; rows.Clear(); void Pick(string name, Func<string> text, Action<int> step) => rows.Add(new Row { Name = name, Text = text, Step = step, Wide = true, Span = 210 });
        Pick("COMPUTER OPPONENTS", () => setup.Bots.ToString(), d => setup.Bots = Turn(setup.Bots - least, d, 3) + least); Pick("DIFFICULTY", () => new[] { "EASY", "MILD", "EXTRA ANGRY" }[setup.Hard], d => setup.Hard = Turn(setup.Hard, d, 3)); Pick("LEVEL", () => levels[ground - 1].Item1, d => ground = Turn(ground - 1, d, 5) + 1);
    }
    void CloseArena() { arena = false; if (duel) { Show("two"); focus = 1; } else focus = lastTop = 2; }

    // ---- "two" = two players at this PC: together or against each other. Online: "start" = open or join a room, "join" = type the code, "room" = who is there and what will be played
    const string letters = Finder.Letters + "01.:"; Online? Net => main.Net;
    /// <summary>What went wrong is shown above the buttons; without that, the room.</summary>
    public void Room(string wrong) { note = wrong; Show(main.Net != null ? "room" : "start"); }
    void Show(string p) { page = p; focus = 0; rows.Clear(); if (p == "room") FillRoom(); }
    void FillRoom()
    {
        rows.Clear(); if (Net is not { } n) return; void Pick(string name, Func<string> text, Action<int> step) => rows.Add(new Row { Name = name, Text = text, Step = d => { step(d); FillRoom(); n.Changed(); }, Wide = true, Span = 210 });
        Pick("GAME", () => n.Versus ? "DEATHMATCH" : "CO-OP", _ => n.Versus = !n.Versus); Pick("LEVEL", () => levels[n.Level - 1].Item1, d => n.Level = Turn(n.Level - 1, d, 5) + 1);
        if (n.Versus) { Pick("COMPUTER OPPONENTS", () => n.Bots.ToString(), d => n.Bots = Turn(n.Bots, d, 4)); Pick("DIFFICULTY", () => new[] { "EASY", "MILD", "EXTRA ANGRY" }[Math.Clamp(n.Hard, 0, 2)], d => n.Hard = Turn(n.Hard, d, 3)); }
    }
    void Leave() { main.Hang(); note = ""; Show("start"); }
    void Type(string s) { foreach (char q in s.ToUpperInvariant()) if (letters.Contains(q) && typed.Length < 21) typed += q; note = ""; }
    void Erase() { if (typed != "") typed = typed[..^1]; note = ""; }
    void Knock() { if (Online.Fits(typed)) { note = ""; main.Connect(typed); if (main.Net != null) Show("room"); } else note = "A CODE HAS 6 CHARACTERS."; }
    /// <summary>How many things there are to choose on this page.</summary>
    int Count => page is "start" or "two" ? 3 : page == "join" ? letters.Length + 4 : Net is { Host: true } ? rows.Count + 3 : 1;
    void PressNet(int i)
    {
        if (page == "two") { if (i == 0) main.StartCoop(); else if (i == 1) OpenArena(true); else { page = ""; focus = lastTop = 1; } }
        else if (page == "start") { if (i == 0) { note = ""; main.Connect(""); if (main.Net != null) Show("room"); } else if (i == 1) { typed = note = ""; Show("join"); } else { page = ""; focus = lastTop = 3; } }
        else if (page == "join") { int k = i - letters.Length; if (k < 0) Type(letters[i].ToString()); else if (k == 0) Erase(); else if (k == 1) typed = ""; else if (k == 2) Knock(); else Show("start"); }
        else if (Net is not { Host: true } n) Leave(); else if (i < rows.Count) rows[i].Step!(1); else if (i == rows.Count) { DisplayServer.ClipboardSet(n.Code); copied = 1.8; } else if (i == rows.Count + 1) { if (n.CanStart) n.Start(n.Level); } else Leave();
    }
    void WalkNet(int dx, int dy)
    {
        if (page != "join") { if (dy != 0) focus = Turn(focus, dy, Count); else if (page == "room" && Net is { Host: true } && focus < rows.Count) { rows[focus].Step!(dx); Chosen(); } return; }
        int grid = letters.Length; if (focus < grid) { if (dx != 0) focus = focus / 9 * 9 + Turn(focus % 9, dx, 9); else focus = dy > 0 ? focus + 9 < grid ? focus + 9 : grid + focus % 9 * 4 / 9 : focus >= 9 ? focus - 9 : grid + focus % 9 * 4 / 9; }
        else if (dx != 0) focus = grid + Turn(focus - grid, dx, 4); else { int c = (focus - grid) * 9 / 4 + 1; focus = dy > 0 ? c : grid - 9 + c; }
    }
    void Fill()
    {
        rows.Clear(); void Touch() { dirty = true; main.Apply(); }
        void Switch(string name, Func<bool> get, Action<bool> set, string sub = "") => rows.Add(new Row { Name = name, Sub = sub, Text = () => get() ? "ON" : "OFF", Step = _ => { set(!get()); Touch(); } });
        void Slide(string name, double min, double max, Func<double> get, Action<double> set) => rows.Add(new Row { Name = name, Min = min, Max = max, Get = get, Set = v => { set(Math.Round(Math.Clamp(v, min, max) * 100) / 100); Touch(); }, Step = d => { set(Math.Round(Math.Clamp(get() + d * .05, min, max) * 100) / 100); Touch(); }, Text = () => Math.Round(get() * 100) + "%" });
        if (tab == 0) { Slide("MAIN VOLUME", 0, 1, () => Settings.Volume, v => Settings.Volume = v); Slide("MUSIC VOLUME", 0, 1, () => Settings.Music, v => Settings.Music = v); rows[1].Text = () => Settings.Music > 0 ? Math.Round(Settings.Music * 100) + "%" : "OFF"; rows.Add(new Row { Name = "SPLIT-SCREEN LAYOUT", Text = () => Settings.Beside ? "VERTICAL" : "HORIZONTAL", Step = _ => { Settings.Beside = !Settings.Beside; Touch(); } }); }
        else if (tab == 1)
        {
            Switch("REAL-TIME SHADOWS", () => Settings.Shadows, v => Settings.Shadows = v); Switch("ANTI-ALIASING", () => Settings.Smooth, v => Settings.Smooth = v);
            rows.Add(new Row { Name = "INTERNAL RESOLUTION", Text = () => Settings.RowsName, Step = d => { Settings.NextRows(d); Touch(); }, Wide = true });
            Slide("BRIGHTNESS", .5, 2, () => Settings.Brightness, v => Settings.Brightness = v); Switch("FULLSCREEN", () => Settings.Fullscreen, v => Settings.Fullscreen = v);
        }
        else if (tab == 2)
        {
            Slide("MOUSE SENSITIVITY", .25, 3.8, () => Settings.Mouse, v => Settings.Mouse = v); Slide("HORIZONTAL X SENS", .4, 2, () => Settings.SideWays, v => Settings.SideWays = v); Slide("VERTICAL Y SENS", .4, 2, () => Settings.UpDown, v => Settings.UpDown = v); Slide("GAMEPAD SENSITIVITY", .4, 2.2, () => Settings.Stick, v => Settings.Stick = v);
            Switch("INVERT Y AXIS", () => Settings.InvertY, v => Settings.InvertY = v);
            for (int i = 0; i < Settings.Actions; i++) { int a = i; rows.Add(new Row { Name = Settings.Names[i].ToUpperInvariant(), Bind = i, Head = i == 0, Press = () => Catch(a, col) }); }
            rows.Add(new Row { Name = "RESET DEFAULT BINDINGS", Press = () => { Settings.ResetKeys(); dirty = true; } });
        }
        else if (tab == 3) for (int i = 0; i < 5; i++) { int n = i + 1; rows.Add(new Row { Name = levels[i].Item1, Sub = levels[i].Item2, Text = () => "PLAY", Press = () => main.Play(n) }); }
        else
        {
            Switch("GOD MODE", () => Settings.God, v => Settings.God = v, "HEALTH, AMMO, FLYING & SLO-MO"); Switch("INFINITE AMMO", () => Settings.Ammo, v => Settings.Ammo = v); Switch("INFINITE HEALTH", () => Settings.Health, v => Settings.Health = v);
            Switch("INFINITE FLYING", () => Settings.Wings, v => Settings.Wings = v); Switch("INFINITE SLO-MO", () => Settings.Slow, v => Settings.Slow = v);
        }
    }
    void Catch(int action, int column) { catching = action; catchCol = action >= Settings.FirstPad ? column : 0; catchT = 10; }
    void Caught(int code) { (catchCol == 2 ? Settings.Pads2 : catchPad ? Settings.Pads : Settings.Keys)[catching] = code; catching = -1; dirty = true; Chosen(); }
    void Moved() => main.Sounds.Moved(); void Chosen() => main.Sounds.Chosen();
    void Tab(int step) { if (!settings) return; Moved(); Open((tab + step + tabs.Length) % tabs.Length); }

    // ---- moving about, with the arrow keys or the controller
    static int Turn(int i, int step, int n) => (i + step + n) % n;
    void Go(int dx, int dy) { int f = focus, c = col; Walk(dx, dy); if (focus != f || col != c) Moved(); }
    void Walk(int dx, int dy)
    {
        if (catching >= 0) return;
        if (settings)
        {
            int back = rows.Count + 1; var r = focus > 0 && focus < back ? rows[focus - 1] : null;
            if (dy != 0) { focus = Turn(focus, dy, back + 1); follow = true; if (focus == 0 || focus == back || rows[focus - 1].Bind < Settings.FirstPad) col = 0; }
            else if (focus == 0) Tab(dx); else if (r is { Bind: >= Settings.FirstPad }) col = Math.Clamp(col + dx, 0, 2); else if (r?.Step != null) { r.Step(dx); Chosen(); }
        }
        else if (arena) { if (dy != 0) focus = Turn(focus, dy, 5); else if (focus < 3) { rows[focus].Step!(dx); Chosen(); } }
        else if (page != "") WalkNet(dx, dy);
        else if (main.Now == Mode.Title)
        {
            if (dy > 0) focus = 5; else if (dy < 0) focus = focus == 5 ? lastTop : focus; else if (focus < 5) focus = Turn(focus, dx, 5);
            if (focus < 5) lastTop = focus;
        }
        else if (main.Now == Mode.Paused)
        {
            if (Net is { Host: false }) focus = Turn(focus, dy + dx, 3); else if (dx != 0) { if (focus >= 2) focus = 5 - focus; } else focus = dy < 0 ? focus == 0 ? 2 : focus >= 2 ? 1 : 0 : focus >= 2 ? 0 : focus + 1;
        }
        else if (Net is { Host: false }) focus = 1; else focus = 1 - focus;
    }
    void Confirm()
    {
        if (catching >= 0) return; Chosen();
        if (settings) { if (focus == 0) Tab(1); else if (focus == rows.Count + 1) Close(); else { var r = rows[focus - 1]; if (r.Press != null) r.Press(); else r.Step?.Invoke(1); } return; }
        Press(focus);
    }
    void Press(int i)
    {
        if (arena) { if (i < 3) rows[i].Step!(1); else if (i == 3) main.StartMatch(ground, new MatchSetup { Bots = setup.Bots, Hard = setup.Hard, Humans = setup.Humans }); else CloseArena(); }
        else if (page != "") PressNet(i);
        else if (main.Now == Mode.Title) { if (i == 0) main.Start(); else if (i == 1) Show("two"); else if (i == 2) OpenArena(false); else if (i == 3) { note = ""; Show("start"); } else if (i == 4) { lastTop = 4; Open(0); } else GetTree().Quit(); }
        else if (main.Now == Mode.Paused) { if (i == 0) main.Resume(); else if (i == 1) Open(0); else if (Net is { Host: false }) main.Title(); else if (i == 2) main.Again(); else Out(); }
        else if (Net is { Host: false }) main.Title(); else if (i == 0) main.Again(); else Out();
    }
    /// <summary>Out of the game: to the title, or with the others to the room.</summary>
    void Out() { if (Net != null) main.BackToRoom(); else main.Title(); }
    void Back()
    {
        if (catching >= 0) { catching = -1; return; } Chosen(); if (settings) Close(); else if (arena) CloseArena(); else if (page != "") { if (page is "start" or "two") PressNet(2); else if (page == "join") Show("start"); else Leave(); } else if (main.Now == Mode.Paused) main.Resume(); else if (main.Now is Mode.Dead or Mode.Won) Out();
    }

    /// <summary>Once per frame while a menu is up: the controller, and the clock for choosing a new button.</summary>
    public void Drive(double dt)
    {
        time += dt; copied -= dt; var p = main.Pad; focus = page == "" ? main.Now is Mode.Dead or Mode.Won && Net is { Host: false } ? 1 : focus : Math.Min(focus, Count - 1);
        if (catching >= 0)
        {
            if ((catchT -= dt) <= 0) { catching = -1; Moved(); }
            else if (catchPad) { int b = p.AnyHit(); if (b >= 0) Caught(b); }
            else if (p.Hit(JoyButton.B)) catching = -1;
        }
        else
        {
            int pause = Settings.Pads[(int)Act.Pause];
            if (p.Hit(JoyButton.B) || main.Now == Mode.Paused && pause != (int)JoyButton.A && p.Hit((JoyButton)pause)) Back();
            else
            {
                var (dx, dy, t) = p.Nav(dt); if (t < 0 && page == "join") Erase(); else if (t != 0) Tab(t); if (dy != 0) Go(0, dy); else if (dx != 0) Go(dx, 0);
                if (p.Hit(JoyButton.A) || main.Now != Mode.Paused && p.Hit(JoyButton.Start)) Confirm();
            }
        }
        if (dirty && drag == null) { dirty = false; Settings.Save(); }
        QueueRedraw();
    }
    /// <summary>Mouse and keyboard while a menu is up.</summary>
    public void Take(InputEvent ev)
    {
        if (catching >= 0)
        {
            int code = Settings.CodeOf(ev); if (code == (int)Key.Escape) { catching = -1; Moved(); } else if (code != 0 && !catchPad) Caught(code);
            return;
        }
        if (ev is InputEventMouse mouse)
        {
            var at = GetGlobalTransformWithCanvas().AffineInverse() * mouse.Position;
            if (ev is InputEventMouseMotion { Relative: var rel })
            {
                if (drag != null) { Drag(at); return; }
                if (rel != Vector2.Zero) foreach (var s in spots) if (s.Focus >= 0 && s.Box.HasPoint(at)) { if (focus != s.Focus) { focus = s.Focus; Moved(); if (!settings && !arena && page == "" && main.Now == Mode.Title && focus < 5) lastTop = focus; col = 0; } break; }
            }
            else if (ev is InputEventMouseButton b)
            {
                if (b.ButtonIndex == MouseButton.Left && !b.Pressed) drag = null;
                else if (b.ButtonIndex == MouseButton.Left) for (int i = spots.Count - 1; i >= 0; i--) if (spots[i].Press != null && spots[i].Box.HasPoint(at)) { if (spots[i].Focus >= 0) focus = spots[i].Focus; spots[i].Press!(); if (drag != null) Drag(at); else Chosen(); break; }
                if (settings && b.Pressed && b.ButtonIndex is MouseButton.WheelDown or MouseButton.WheelUp) top = Math.Max(0, top + (b.ButtonIndex == MouseButton.WheelDown ? 1 : -1));
            }
        }
        else if (ev is InputEventKey { Pressed: true } k)
        {
            if (page == "join" && !settings)
            {
                // typing
                if (k.CtrlPressed || k.MetaPressed) { if (k.PhysicalKeycode == Key.V) { typed = ""; Type(DisplayServer.ClipboardGet()); } return; } if (k.PhysicalKeycode is Key.Backspace or Key.Delete) { Erase(); return; } if (k.PhysicalKeycode is Key.Enter or Key.KpEnter && !k.Echo && focus < letters.Length && Online.Fits(typed)) { Chosen(); Knock(); return; }
                char q = k.Unicode is > 32 and < 127 ? char.ToUpperInvariant((char)k.Unicode) : k.Unicode == 0 && k.PhysicalKeycode is >= Key.Period and <= Key.Z ? (char)k.PhysicalKeycode : ' '; if (letters.Contains(q)) { Type(q.ToString()); return; }
            }
            switch (k.PhysicalKeycode)
            {
                case Key.Up or Key.W: Go(0, -1); break; case Key.Down or Key.S: Go(0, 1); break; case Key.Left or Key.A: Go(-1, 0); break; case Key.Right or Key.D: Go(1, 0); break;
                case Key.Enter or Key.KpEnter or Key.Space when !k.Echo: Confirm(); break;
                case Key.Escape when !k.Echo: Back(); break;
                default: if (!k.Echo && main.Now == Mode.Paused && (int)k.PhysicalKeycode == Settings.Keys[(int)Act.Pause]) Back(); break;
            }
        }
    }
    void Drag(Vector2 at) => drag!.Set!(drag.Min + (drag.Max - drag.Min) * Math.Clamp((at.X - dragBox.Position.X) / dragBox.Size.X, 0, 1));

    // ---- drawing
    /// <summary>Letters centred on a height; gap = space between them, as a part of their size.</summary>
    float Text(string s, float x, float y, int size, Color c, float gap = 0, HorizontalAlignment a = HorizontalAlignment.Left, Font? font = null, Color? under = null)
    {
        font ??= mono; int px = (int)Math.Round(size * gap); if (!spaced.TryGetValue((font, px), out var f)) spaced[(font, px)] = f = new FontVariation { BaseFont = font, SpacingGlyph = px };
        float w = f.GetStringSize(s, HorizontalAlignment.Left, -1, size).X - px; if (a != HorizontalAlignment.Left) x -= a == HorizontalAlignment.Center ? w / 2 : w;
        var at = new Vector2(x, y + size * .35f).Round(); if (under is { } u) DrawString(f, at + new Vector2(0, 3), s, HorizontalAlignment.Left, -1, size, u); DrawString(f, at, s, HorizontalAlignment.Left, -1, size, c); return w;
    }
    void Box(Rect2 r, Color fill, Color edge, float w = 1) { DrawRect(r, fill); DrawRect(r.Grow(-w / 2), edge, false, w); }
    void Arrow(float x, float y, Color c, float s = 5) => DrawColoredPolygon(new[] { new Vector2(x, y - s), new Vector2(x + s * 1.3f, y), new Vector2(x, y + s) }, c);
    void Button(Rect2 r, string text, int size, int i, bool red, Action press, float gap = .2f)
    {
        bool on = focus == i; if (on) DrawRect(r.Grow(3), (red ? Bright : Gold) with { A = .8f }, false, 2);
        Box(r, red ? on ? RedOn : Red : new Color(on ? "2f2019" : "1b1310"), red ? on ? Bright : RedEdge : on ? Gold : Edge, 2);
        var c = r.GetCenter(); float w = Text(text, c.X, c.Y, size, red || on ? Cream : new("d6ba91"), gap, HorizontalAlignment.Center, Hud.Bold); if (on) Arrow(c.X - w / 2 - 16, c.Y, red ? Bright : Gold);
        spots.Add((r, i, press));
    }
    /// <summary>The dark board in the middle, with its heading.</summary>
    Rect2 Board(float w, float h, string head, string side)
    {
        var r = new Rect2(((Size - new Vector2(w, h)) / 2).Floor(), w, h); DrawRect(r.Grow(8), new Color(0, 0, 0, .35f)); Box(r, Panel, Edge, 2);
        Text(head, r.Position.X + 24, r.Position.Y + 34, 24, new("f2d6a6"), .2f, HorizontalAlignment.Left, Hud.Bold); Text(side.ToUpperInvariant(), r.End.X - 24, r.Position.Y + 35, 12, Dim, .1f, HorizontalAlignment.Right);
        DrawRect(new Rect2(r.Position.X + 24, r.Position.Y + 58, w - 48, 1), Line); return r;
    }
    void Shade(Color c) => DrawRect(new Rect2(Vector2.Zero, Size), c);

    public override void _Draw()
    {
        spots.Clear(); if (!main.MenuUp) return;
        if (settings) DrawSettings(); else if (arena) DrawArena(); else if (page != "") DrawNet(); else if (main.Now == Mode.Title) DrawTitle(); else if (main.Now == Mode.Paused) DrawPause(); else if (main.World.Match != null) DrawMatchEnd(); else DrawEnd(main.Now == Mode.Won);
    }
    void DrawTitle()
    {
        shade ??= new GradientTexture2D { Width = 256, Height = 256, Fill = GradientTexture2D.FillEnum.Radial, FillFrom = new(.5f, .46f), FillTo = new(1.2f, .46f), Gradient = new Gradient { Offsets = new[] { 0, .68f, 1 }, Colors = new[] { new Color(.03f, .02f, .016f, .06f), new Color(.027f, .016f, .012f, .44f), new Color(.016f, .008f, .008f, .78f) } } };
        DrawTextureRect(shade, new Rect2(Vector2.Zero, Size), false);
        float w = Math.Min(Size.X * .96f, Size.Y * .68f * 3.965f), h = w / 3.965f, x = Size.X / 2, y = (Size.Y - h - 124) / 2; Logo(new((Size.X - w) / 2, y), w / 1348); y += h + 24;
        float bx = x - 505; void Top(string s, float wide, int i) { Button(new Rect2(bx, y, wide, 48), s, 17, i, i == 0, () => Press(i), i == 0 ? .22f : .2f); bx += wide + 12; }
        Top("ENTER KEEP", 236, 0); Top("2 PLAYERS", 184, 1); Top("DEATHMATCH", 212, 2); Top("ONLINE", 150, 3); Top("SETTINGS", 180, 4); Button(new Rect2(x - 112, y + 64, 224, 36), "EXIT TO DESKTOP", 13, 5, false, () => Press(5), .16f);
    }
    /// <summary>The name of the game between two beating bat wings.</summary>
    void Logo(Vector2 at, float k)
    {
        static double Key(double t, double[] when, double[] v) { int i = 1; while (i < when.Length - 1 && t > when[i]) i++; double u = (t - when[i - 1]) / (when[i] - when[i - 1]); return v[i - 1] + (v[i] - v[i - 1]) * (.5 - .5 * Math.Cos(Math.PI * u)); }
        static Transform2D About(Vector2 o, Transform2D m) => new Transform2D(0, o) * m * new Transform2D(0, -o);
        double t = time / 2.55 % 1; double[] when = { 0, .28, .56, .78, 1 }; var place = new Transform2D(new(k, 0), new(0, k), at);
        var beat = About(new(386.7f, 212.7f), new Transform2D((float)(Key(t, when, new double[] { -4, 15, -16, -8, -4 }) * Math.PI / 180), Vector2.Zero) * new Transform2D(0, new((float)Key(t, when, new[] { 1, .91, 1.03, .98, 1 }), (float)Key(t, when, new[] { 1, 1.04, .95, .99, 1 })), 0, Vector2.Zero) * new Transform2D(0, new Vector2(0, (float)Key(t, when, new double[] { 0, -4, 5, 2, 0 }))));
        var tip = About(new(223.1f, 88.1f), new Transform2D((float)(Key(t, new[] { 0, .36, .66, 1 }, new double[] { 0, -11, 9, 0 }) * Math.PI / 180), Vector2.Zero)); var wing = new Rect2(-40, -40, 500, 420); var name = new Rect2(0, -40, 1348, 420);
        foreach (var side in new[] { Transform2D.Identity, new Transform2D(new(-1, 0), new(0, 1), new(1348, 0)) })
        {
            DrawSetTransformMatrix(place * side * beat); DrawTextureRect(Assets.Tex("title_wing_skin"), wing, false);
            DrawSetTransformMatrix(place * side * beat * tip); DrawTextureRect(Assets.Tex("title_wing_tip"), wing, false);
            DrawSetTransformMatrix(place * side * beat); DrawTextureRect(Assets.Tex("title_wing_arm"), wing, false);
        }
        DrawSetTransformMatrix(place); DrawTextureRect(Assets.Tex("title_glow"), name, false, new Color(1, 1, 1, (float)(.87 - .09 * Math.Cos(time / 3.4 * Math.Tau)))); DrawTextureRect(Assets.Tex("title_name"), name, false);
        DrawSetTransformMatrix(Transform2D.Identity);
    }
    void DrawPause()
    {
        Shade(new Color(.024f, .016f, .012f, .72f)); var r = Board(400, 254, "PAUSED", main.Room); float x = r.Position.X + 24, y = r.Position.Y + 76, w = r.Size.X - 48;
        Button(new Rect2(x, y, w, 44), "RESUME", 16, 0, true, () => Press(0)); Button(new Rect2(x, y + 56, w, 40), "SETTINGS", 14, 1, false, () => Press(1));
        if (Net is { Host: false }) { Button(new Rect2(x, y + 108, w, 40), "LEAVE GAME", 14, 2, false, () => Press(2)); return; }
        Button(new Rect2(x, y + 108, w / 2 - 6, 40), "RESTART", 14, 2, false, () => Press(2)); Button(new Rect2(x + w / 2 + 6, y + 108, w / 2 - 6, 40), Net != null ? "ROOM" : "TITLE", 14, 3, false, () => Press(3));
    }
    void DrawArena()
    {
        Shade(new Color(.024f, .016f, .012f, .72f)); var r = Board(520, 288, "DEATHMATCH", duel ? "2 players" : ""); float x = r.Position.X + 24, y = r.Position.Y + 74, w = r.Size.X - 48;
        Text($"FIRST TO {World.KillLimit} KILLS OR TOP SCORE IN 3:00 WINS", r.GetCenter().X, y + 4, 13, new("b89c74"), .04f, HorizontalAlignment.Center); y += 24;
        for (int i = 0; i < 3; i++, y += 38) Line_(rows[i], i, new Rect2(x, y, w, 34));
        Button(new Rect2(x, y + 12, w * .62f - 6, 44), "START", 16, 3, true, () => Press(3)); Button(new Rect2(x + w * .62f + 6, y + 12, w * .38f - 6, 44), "BACK", 14, 4, false, () => Press(4));
    }
    void DrawNet()
    {
        Shade(new Color(.024f, .016f, .012f, .72f)); const HorizontalAlignment mid = HorizontalAlignment.Center; var ink = new Color("b89c74"); var n = Net;
        if (page == "two")
        {
            var r = Board(440, 266, "2 PLAYERS", "Split screen"); float x = r.Position.X + 24, y = r.Position.Y + 78, w = r.Size.X - 48;
            Button(new Rect2(x, y, w, 48), "CO-OP", 16, 0, true, () => Press(0)); Button(new Rect2(x, y + 60, w, 48), "DEATHMATCH", 16, 1, true, () => Press(1)); Button(new Rect2(x, y + 124, w, 40), "BACK", 14, 2, false, () => Press(2));
        }
        else if (page == "start")
        {
            var r = Board(440, 292, "ONLINE", ""); float x = r.Position.X + 24, y = r.Position.Y + 78, w = r.Size.X - 48;
            Button(new Rect2(x, y, w, 48), "OPEN A ROOM", 16, 0, true, () => Press(0)); Button(new Rect2(x, y + 60, w, 44), "JOIN A ROOM", 15, 1, false, () => Press(1)); Button(new Rect2(x, y + 116, w, 40), "BACK", 14, 2, false, () => Press(2)); Note(r, note);
        }
        else if (page == "join")
        {
            var r = Board(560, 424, "JOIN A ROOM", "ROOM CODE"); float x = r.Position.X + 24, y = r.Position.Y + 72, w = r.Size.X - 48; Box(new Rect2(x, y, w, 50), new Color("0d0807"), Edge, 2); int k = letters.Length;
            Text(typed + (time % 1 < .5 ? "_" : " "), r.GetCenter().X, y + 25, typed.Length > 12 ? 20 : 28, Bright, typed.Length > 12 ? .05f : .3f, mid); y += 64; float c = w / 9;
            for (int i = 0; i < k; i++) { int q = i; var b = new Rect2(x + i % 9 * c + 2, y + i / 9 * 44, c - 4, 40); Box(b, new Color(focus == i ? "38251c" : "1b1310"), focus == i ? Gold : Edge, focus == i ? 2 : 1); Text(letters[i].ToString(), b.GetCenter().X, b.GetCenter().Y, 17, focus == i ? Cream : new("d6ba91"), 0, mid); spots.Add((b, i, () => PressNet(q))); }
            y += 186; float bw = w / 4; int j = 0; foreach (var (s, red) in new[] { ("DELETE", false), ("CLEAR", false), ("JOIN", true), ("BACK", false) }) { int q = k + j; Button(new Rect2(x + bw * j + 2, y, bw - 4, 42), s, 13, q, red, () => PressNet(q), .1f); j++; } Note(r, note);
        }
        else if (n is { Host: true })
        {
            float list = Math.Max(2, n.Most) * 28; var r = Board(560, 324 + rows.Count * 38 + 6, "YOUR ROOM", $"{n.Players} OF {n.Most} PLAYERS"); float x = r.Position.X + 24, y = r.Position.Y + 72, w = r.Size.X - 48;
            Box(new Rect2(x, y, w, 58), new Color("0d0807"), Edge, 2); Text("CODE", x + 16, y + 29, 12, Dim, .14f); Text(n.Code, r.GetCenter().X, y + 29, 34, Bright, .3f, mid);
            string home = n.HomeAddress; Text(n.Trouble != "" ? n.Trouble : "GIVE THIS CODE TO YOUR FRIENDS" + (home != "" ? "  ·  ON YOUR WI-FI ALSO " + home : ""), r.GetCenter().X, y + 76, 12, n.Trouble != "" ? new Color("e0603e") : ink, .02f, mid); y += 96;
            for (int i = 0; i < rows.Count; i++, y += 38) Line_(rows[i], i, new Rect2(x, y, w, 34)); int k = rows.Count; y += 10;
            string why = n.CanStart ? n.Players > 1 ? $"{n.Players} PLAYERS ARE HERE" : n.Versus ? "FRIENDS CAN ONLY JOIN BEFORE THE START" : "YOU CAN START ALONE: YOUR FRIEND CAN JOIN LATER" : n.Versus ? n.Players + n.Bots > 4 ? "AT MOST 4 FIGHTERS: CHOOSE FEWER COMPUTER OPPONENTS" : "WAITING FOR PLAYERS, OR ADD COMPUTER OPPONENTS" : "CO-OP IS FOR 2 PLAYERS";
            Text(why, r.GetCenter().X, y + 6, 12, ink, .02f, mid); y += 24;
            Button(new Rect2(x, y, w, 38), copied > 0 ? "COPIED" : "COPY CODE", 13, k, false, () => Press(k)); Button(new Rect2(x, y + 48, w * .62f - 6, 46), "START", 16, k + 1, n.CanStart, () => Press(k + 1)); Button(new Rect2(x + w * .62f + 6, y + 48, w * .38f - 6, 46), "LEAVE", 14, k + 2, false, () => Press(k + 2));
        }
        else
        {
            bool inside = n is { In: true }; var r = Board(520, inside ? 300 : 236, inside ? "IN THE ROOM" : "JOINING", inside ? $"{n!.Players} PLAYERS" : ""); float x = r.Position.X + 24, y = r.Position.Y + 84, w = r.Size.X - 48;
            if (inside)
            {
                foreach (var (a, b) in new[] { ("GAME", n!.Versus ? "DEATHMATCH" : "CO-OP"), ("LEVEL", levels[n.Level - 1].Item1), ("YOU ARE", "P" + (n.Me + 1)) }) { Text(a, x + 6, y + 6, 13, Dim, .1f); Text(b, r.End.X - 30, y + 6, 15, Cream, .06f, HorizontalAlignment.Right); y += 30; }
                Text("THE HOST STARTS THE GAME" + new string('.', (int)(time * 2) % 4), r.GetCenter().X, y + 14, 13, ink, .06f, mid);
            }
            else Text("LOOKING FOR THE ROOM" + new string('.', (int)(time * 2) % 4), r.GetCenter().X, y + 20, 15, ink, .06f, mid);
            Button(new Rect2(x, r.End.Y - 64, w, 42), inside ? "LEAVE" : "CANCEL", 14, 0, false, () => Press(0));
        }
        void Note(Rect2 r, string s) { if (s == "") return; int cut = s.Length > 56 ? s.LastIndexOf(' ', 56) : -1; Text(cut > 0 ? s[..cut] : s, r.GetCenter().X, r.End.Y - (cut > 0 ? 36 : 28), 12, new Color("e0603e"), .02f, mid); if (cut > 0) Text(s[(cut + 1)..], r.GetCenter().X, r.End.Y - 18, 12, new Color("e0603e"), .02f, mid); }
    }
    /// <summary>The end of a deathmatch: who won and how everybody did.</summary>
    void DrawMatchEnd()
    {
        var w = main.World; var list = w.Standings; var first = list[0]; bool two = w.Split, draw = list.Count > 1 && list[1].P.Kills == first.P.Kills && list[1].P.Deaths == first.P.Deaths, won = !draw && (first == w.You || two && first.Bot == null); var f = Hud.Bold; const HorizontalAlignment mid = HorizontalAlignment.Center;
        Shade(won || draw ? new Color(.035f, .027f, .02f, .76f) : new Color(.094f, .016f, .016f, .78f)); float h = 268 + list.Count * 30; var r = new Rect2(((Size - new Vector2(460, h)) / 2).Floor(), 460, h); float x = r.GetCenter().X, y = r.Position.Y, x0 = r.Position.X + 28;
        DrawRect(r.Grow(8), new Color(0, 0, 0, .35f)); Box(r, new Color(won || draw ? "140f0b" : "120909"), new Color(won || draw ? "b48948" : "781b16"), 2);
        Text(draw ? "DRAW" : won ? two ? $"PLAYER {first.Id + 1} WINS" : "VICTORY" : "DEFEATED", x, y + 48, 36, new Color(won || draw ? "f3cb74" : "df362b"), .18f, mid, f, new Color(won || draw ? "33210b" : "260706"));
        Text(draw ? "MATCH ENDED IN A DRAW" : won && !two ? "YOU RULED THE BLOODKEEP" : World.Label(first) + " CLAIMED THE ARENA", x, y + 86, 13, new Color("b89c74"), .12f, mid); y += 108;
        for (int i = 0; i < list.Count; i++, y += 30)
        {
            bool me = two ? list[i].Bot == null : list[i] == w.You; Box(new Rect2(x0, y, 404, 26), new Color(me ? "30180e" : "0d0807"), new Color(me ? "b48948" : "2c211a")); Text($"#{i + 1} {World.Label(list[i])}{(me && !two ? " (YOU)" : "")}", x0 + 14, y + 13, 14, new Color(me ? "f6d99c" : "d6b078"), .06f); Text($"{list[i].P.Kills}K / {list[i].P.Deaths}D", x0 + 390, y + 13, 14, new Color("f1d4a4"), .04f, HorizontalAlignment.Right);
        }
        int s = (int)Math.Min(w.Clock, World.MatchTime); Text($"TIME {s / 60}:{s % 60:00}", x, y + 14, 13, new Color("9b8062"), .14f, mid); Ends(x0, y + 36, 404, "REMATCH");
    }
    void DrawEnd(bool won)
    {
        Shade(won ? new Color(.035f, .027f, .02f, .76f) : new Color(.094f, .016f, .016f, .78f)); var r = new Rect2(((Size - new Vector2(448, 330)) / 2).Floor(), 448, 330); float x = r.GetCenter().X, y = r.Position.Y; var f = Hud.Bold;
        DrawRect(r.Grow(8), new Color(0, 0, 0, .35f)); Box(r, new Color(won ? "140f0b" : "120909"), new Color(won ? "b48948" : "781b16"), 2); const HorizontalAlignment mid = HorizontalAlignment.Center;
        Text(won ? "THE GATE OPENS" : "YOU DIED", x, y + 50, won ? 32 : 38, new Color(won ? "f3cb74" : "df362b"), .18f, mid, f, new Color(won ? "33210b" : "260706")); var small = new Color(won ? "9b8062" : "8d6d62"); var big = new Color(won ? "f5ddb1" : "f1d4a4"); var line = new Color(won ? "3b2c1d" : "361715");
        Text(won ? "YOU ESCAPED THE BLOODKEEP" : "FALLEN IN " + main.Room.ToUpperInvariant(), x, y + 90, 13, new Color(won ? "b89c74" : "9b786c"), .12f, mid);
        DrawRect(new Rect2(r.Position.X + 28, y + 114, 392, 1), line); DrawRect(new Rect2(r.Position.X + 28, y + 186, 392, 1), line);
        int s = (int)main.World.Time; (string, string) time = ("TIME", $"{s / 60}:{s % 60:00}"), slain = ("SLAIN", $"{main.World.Kills} / {main.Foes}"); var facts = won ? new[] { time, slain, ("HEALTH", Math.Ceiling(Math.Max(main.World.You.P.Health, main.World.Coop && !main.World.Seats[1].Away ? main.World.Seats[1].P.Health : 0)) + "%") } : new[] { slain, time };
        for (int i = 0; i < facts.Length; i++) { float cx = r.Position.X + 28 + 392f * (i + .5f) / facts.Length; Text(facts[i].Item1, cx, y + 134, 12, small, .16f, mid); Text(facts[i].Item2, cx, y + 162, 23, big, 0, mid, f); }
        Ends(r.Position.X + 28, y + 206, 392, won ? "PLAY AGAIN" : "RISE AGAIN");
    }
    /// <summary>The two buttons under an end screen. Online only the host goes on.</summary>
    void Ends(float x, float y, float w, string again)
    {
        if (Net is { Host: false }) Text("WAITING FOR THE HOST" + new string('.', (int)(time * 2) % 4), x + w / 2, y + 22, 14, new Color("b89c74"), .08f, HorizontalAlignment.Center); else Button(new Rect2(x, y, w, 44), again, 16, 0, true, () => Press(0));
        Button(new Rect2(x, y + (w > 400 ? 56 : 58), w, 40), Net == null ? "TITLE" : Net.Host ? "BACK TO THE ROOM" : "LEAVE GAME", 14, 1, false, () => Press(1));
    }
    void DrawSettings()
    {
        Shade(new Color(.024f, .016f, .012f, .82f)); float all = 0; foreach (var q in rows) all += q.H + 3;
        const float over = 126, under = 92; float h = Math.Min(Size.Y * .94f, all + over + under); bool onTabs = focus == 0; var r = Board(Math.Min(640, Size.X * .96f), h, "SETTINGS", main.Now == Mode.Title ? "Main Menu" : "Paused"); float x = r.Position.X + 24, w = r.Size.X - 48, y = r.Position.Y + 70;
        // the tabs, with LB and RB beside them
        var bar = new Rect2(x, y, w, 44); Box(bar, new Color(onTabs ? "1e1511" : "0e0908"), onTabs ? Gold : new("33241c"), onTabs ? 2 : 1); spots.Add((bar, 0, null));
        for (int i = 0; i < 2; i++) { int step = i * 2 - 1; var b = new Rect2(i == 0 ? x + 6 : x + w - 44, y + 7, 38, 30); Box(b, new Color(onTabs ? "2a1d17" : "160f0c"), onTabs ? RedEdge : new("3c2b21")); Text(i == 0 ? "LB" : "RB", b.GetCenter().X, b.GetCenter().Y, 12, onTabs ? Bright : new("9e846b"), .1f, HorizontalAlignment.Center); spots.Add((b, 0, () => Tab(step))); }
        float tw = (w - 100) / tabs.Length;
        for (int i = 0; i < tabs.Length; i++) { int n = i; var b = new Rect2(x + 50 + tw * i, y + 7, tw - 4, 30); if (i == tab) Box(b, onTabs ? new Color("8d1b16") : Red, onTabs ? Bright : RedEdge); Text(tabs[i], b.GetCenter().X, b.GetCenter().Y, 13, i == tab ? Cream : new("9e846b"), .1f, HorizontalAlignment.Center); spots.Add((b, 0, () => Open(n))); }
        // the lines that fit; the rest by scrolling
        float y0 = r.Position.Y + over, room = r.End.Y - under - y0 + 3; int most = rows.Count - 1; for (float s = 0; most >= 0 && (s += rows[most].H + 3) <= room; most--) { }
        if (follow && focus > 0 && focus <= rows.Count) { int f = focus - 1; if (f < top) top = f; for (; top < f; top++) { float s = 0; for (int i = top; i <= f; i++) s += rows[i].H + 3; if (s <= room) break; } } else if (follow && focus == 0) top = 0;
        follow = false; most++; top = Math.Clamp(top, 0, Math.Max(0, most)); float list = w - (most > 0 ? 12 : 0); y = y0;
        for (int i = top; i < rows.Count && y + rows[i].H <= y0 + room; i++) { Line_(rows[i], i + 1, new Rect2(x, y, list, rows[i].H)); y += rows[i].H + 3; }
        if (most > 0) { float seen = Math.Min(1, (float)room / all); DrawRect(new Rect2(x + w - 5, y0, 5, room - 3), new Color("0e0908")); DrawRect(new Rect2(x + w - 5, y0 + (room - 3) * (1 - seen) * top / most, 5, (room - 3) * seen), Edge); }
        DrawRect(new Rect2(x, r.End.Y - 84, w, 1), Line); Button(new Rect2(x, r.End.Y - 74, w, 36), "BACK", 14, rows.Count + 1, true, Close);
        string cancel = $"ESC OR WAIT {Math.Ceiling(catchT)}S TO CANCEL"; Text(catching >= 0 ? (catchPad ? "PRESS A GAMEPAD BUTTON · " : "PRESS ANY KEY OR MOUSE BUTTON · ") + cancel : "ARROWS / D-PAD NAVIGATE · LEFT/RIGHT ADJUST · LB/RB TABS · ENTER / A SELECT · ESC / B BACK", r.GetCenter().X, r.End.Y - 18, 11, new Color("8d745d"), 0, HorizontalAlignment.Center);
    }
    void Line_(Row q, int i, Rect2 r)
    {
        if (q.Head)
        {
            float hy = r.Position.Y + 13; DrawRect(new Rect2(r.Position, r.Size.X, 1), Line); DrawRect(new Rect2(r.Position.X, r.Position.Y + 25, r.Size.X, 1), Line);
            Text("ACTION", r.Position.X + 12, hy, 11, Dim, .14f); Text("KEY / MOUSE", r.End.X - 296, hy, 11, Dim, .1f, HorizontalAlignment.Center); Text("PAD", r.End.X - 178, hy, 11, Dim, .1f, HorizontalAlignment.Center); Text("PAD PLAYER 2", r.End.X - 60, hy, 11, Dim, .1f, HorizontalAlignment.Center); r = new Rect2(r.Position.X, r.Position.Y + 28, r.Size.X, r.Size.Y - 28);
        }
        bool on = focus == i; float cy = r.GetCenter().Y, end = r.End.X - 10; if (on) Box(r, new Color("261a14"), Gold with { A = .8f }); else DrawRect(new Rect2(r.Position.X, r.End.Y, r.Size.X, 1), new Color("251a14"));
        spots.Add((r, i, null)); if (on) Arrow(r.Position.X + 9, cy, Gold); var ink = on ? Cream : Sand; Color back = new(on ? "38251c" : "211713"), rim = on ? Gold : new("543e2f"), word = on ? Cream : new("f2d6a6");
        if (q.Sub != "") { Text(q.Name, r.Position.X + 22, cy - 8, 14, ink, .1f); Text(q.Sub, r.Position.X + 22, cy + 10, 11, Dim, .08f); } else Text(q.Name, r.Position.X + 22, cy, 13, ink, .08f);
        void Key(float bx, float w, string text, bool lit, bool hot, Action press) { var b = new Rect2(bx, cy - 13, w, 26); Box(b, hot ? Red : lit ? new("38251c") : new("211713"), hot ? Bright : lit ? Gold : new("543e2f")); Text(text, b.GetCenter().X, cy, 13, lit || hot ? Cream : new("f2d6a6"), .06f, HorizontalAlignment.Center); spots.Add((b, i, press)); }
        if (q.Bind >= 0)
        {
            int a = q.Bind; bool here = catching == a; string wait = $"PRESS ({Math.Ceiling(catchT)})";
            for (int c = 0; c < (a >= Settings.FirstPad ? 3 : 1); c++) { int n = c; bool hot = here && catchCol == n; Key(end - 340 + 118 * n, 108, hot ? wait : n == 0 ? Settings.KeyName(Settings.Keys[a]) : Settings.PadName((n == 1 ? Settings.Pads : Settings.Pads2)[a]), on && col == n, hot, () => { col = n; Catch(a, n); }); }
        }
        else if (q.Get != null)
        {
            Text(q.Text!(), end, cy, 13, ink, 0, HorizontalAlignment.Right); var s = new Rect2(end - 190, cy - 4, 138, 8); float k = (float)((q.Get() - q.Min) / (q.Max - q.Min)); Box(s, new Color("211713"), rim); DrawRect(new Rect2(s.Position, s.Size.X * k, 8), new Color("7a5230"));
            Box(new Rect2(s.Position.X + s.Size.X * k - 7, cy - 9, 14, 18), on ? Bright : RedEdge, Panel); spots.Add((s.GrowIndividual(8, 12, 8, 12), i, () => { drag = q; dragBox = s; }));
        }
        else if (q.Wide) { Key(end - q.Span, 30, "-", on, false, () => q.Step!(-1)); Text(q.Text!(), end - q.Span / 2, cy, 13, ink, 0, HorizontalAlignment.Center); Key(end - 30, 30, "+", on, false, () => q.Step!(1)); }
        else if (q.Text != null) Key(end - (q.Text().Length > 5 ? 112 : 64), q.Text().Length > 5 ? 112 : 64, q.Text(), on, false, q.Press ?? (() => q.Step!(1)));
        else spots.Add((r, i, q.Press));
    }
}
