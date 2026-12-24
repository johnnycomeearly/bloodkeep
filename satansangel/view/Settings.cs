using System;
using Godot;
namespace Bloodkeep;

/// <summary>What you can do in the game; every one has its own key and (except walking) its own controller button.</summary>
public enum Act { Forward, Backward, Left, Right, Fire, Harpoon, Fly, Execute, Sword, LetGo, Map, Pause, SlowMo }

/// <summary>Everything you can change in the Settings menu. Kept in a small file, so it is still there next time.</summary>
public static class Settings
{
    public const int Actions = 13, FirstPad = (int)Act.Fire;
    public static readonly string[] Names = { "Move Forward", "Move Backward", "Strafe Left", "Strafe Right", "Fire Shotgun", "Fire Harpoon", "Fly (Hold)", "Execute / Assassinate", "Sword Swing / Block", "Release Harpoon", "Open Map", "Pause", "Slow Motion" };
    /// <summary>A key is its number on the keyboard, a mouse button is a number below zero.</summary>
    static readonly int[] keys0 = { (int)Key.W, (int)Key.S, (int)Key.A, (int)Key.D, -(int)MouseButton.Left, -(int)MouseButton.Right, (int)Key.Shift, (int)Key.Q, (int)Key.E, (int)Key.B, (int)Key.N, (int)Key.P, (int)Key.Ctrl };
    static readonly int[] pads0 = { -1, -1, -1, -1, Pad.RT, (int)JoyButton.RightShoulder, (int)JoyButton.LeftShoulder, (int)JoyButton.RightStick, (int)JoyButton.X, (int)JoyButton.B, (int)JoyButton.Back, (int)JoyButton.Start, Pad.LT };
    public static readonly int[] Keys = (int[])keys0.Clone(), Pads = (int[])pads0.Clone(), Pads2 = (int[])pads0.Clone(); // Pads2: the second player's controller
    /// <summary>1 = normal speed.</summary>
    public static double Mouse = 1, SideWays = 1, UpDown = 1, Stick = 1, Brightness = .7, Volume = 1, Music = .75;
    /// <summary>Two players: the halves of the screen beside each other instead of above each other.</summary>
    public static bool Beside;
    public static bool InvertY, Shadows = true, Smooth, Fullscreen = true, God, Ammo, Health, Wings, Slow;
    /// <summary>How many rows of pixels the world is drawn with: 0 = automatic (the chunky 270), -1 = all the screen has.</summary>
    public static int Rows;
    static readonly int[] rowChoices = { 0, 240, 360, 480, 720, 1080, -1 };
    public static string RowsName => Rows switch { 0 => "AUTO", -1 => "NATIVE", _ => Rows + "P" };
    public static void NextRows(int step) => Rows = rowChoices[(Array.IndexOf(rowChoices, Rows) + step + rowChoices.Length) % rowChoices.Length];
    public static int RowsOn(int screen) => Math.Max(1, Math.Min(screen, Rows switch { 0 => 270, -1 => screen, _ => Rows }));
    public static void ResetKeys() { keys0.CopyTo(Keys, 0); pads0.CopyTo(Pads, 0); pads0.CopyTo(Pads2, 0); }

    /// <summary>Where they are kept; empty while testing, so a test never touches your own settings.</summary>
    public static string File = "user://settings.cfg";
    public static void Load()
    {
        if (File == "") return;
        Shadows = RenderingServer.GetVideoAdapterType() == RenderingDevice.DeviceType.DiscreteGpu; // off at first on a PC or handheld without its own graphics card
        var f = new ConfigFile(); if (f.Load(File) != Error.Ok) return;
        double D(string k, double was, double lo, double hi) => f.HasSectionKey("game", k) ? Math.Clamp(f.GetValue("game", k).AsDouble(), lo, hi) : was;
        bool B(string k, bool was) => f.HasSectionKey("game", k) ? f.GetValue("game", k).AsBool() : was;
        Mouse = D("mouse", Mouse, .25, 3.8); SideWays = D("sideways", SideWays, .4, 2); UpDown = D("updown", UpDown, .4, 2); Stick = D("stick", Stick, .4, 2.2); Brightness = D("brightness", Brightness, .5, 2); Volume = D("volume", Volume, 0, 1); Music = D("music", Music, 0, 1);
        InvertY = B("invert_y", InvertY); Beside = B("beside", Beside); Shadows = B("shadows", Shadows); Smooth = B("smooth", Smooth); Fullscreen = B("fullscreen", Fullscreen);
        God = B("god", God); Ammo = B("ammo", Ammo); Health = B("health", Health); Wings = B("wings", Wings); Slow = B("slow", Slow);
        int rows = (int)D("rows", Rows, -1, 1080); if (Array.IndexOf(rowChoices, rows) >= 0) Rows = rows;
        for (int i = 0; i < Actions; i++)
        {
            int k = (int)D("key_" + (Act)i, Keys[i], -20, int.MaxValue); if (k != 0) Keys[i] = k;
            if (i >= FirstPad) { Pads[i] = (int)D("pad_" + (Act)i, Pads[i], 0, Pad.RT); Pads2[i] = (int)D("pad2_" + (Act)i, Pads2[i], 0, Pad.RT); }
        }
    }
    public static void Save()
    {
        if (File == "") return;
        var f = new ConfigFile(); void Set(string k, Variant v) => f.SetValue("game", k, v);
        Set("mouse", Mouse); Set("sideways", SideWays); Set("updown", UpDown); Set("stick", Stick); Set("brightness", Brightness); Set("volume", Volume); Set("music", Music); Set("invert_y", InvertY); Set("beside", Beside); Set("shadows", Shadows); Set("smooth", Smooth); Set("fullscreen", Fullscreen);
        Set("god", God); Set("ammo", Ammo); Set("health", Health); Set("wings", Wings); Set("slow", Slow); Set("rows", Rows);
        for (int i = 0; i < Actions; i++) { Set("key_" + (Act)i, Keys[i]); if (i >= FirstPad) { Set("pad_" + (Act)i, Pads[i]); Set("pad2_" + (Act)i, Pads2[i]); } }
        f.Save(File);
    }

    public static bool Held(Act a) { int k = Keys[(int)a]; return k < 0 ? Input.IsMouseButtonPressed((MouseButton)(-k)) : Input.IsPhysicalKeyPressed((Key)k); }
    /// <summary>The number of a key or mouse button that was just pressed, 0 = nothing that can be used.</summary>
    public static int CodeOf(InputEvent ev) => ev switch
    {
        InputEventKey { Pressed: true, Echo: false } k => (int)k.PhysicalKeycode,
        InputEventMouseButton { Pressed: true, ButtonIndex: MouseButton.Left or MouseButton.Right or MouseButton.Middle or MouseButton.Xbutton1 or MouseButton.Xbutton2 } m => -(int)m.ButtonIndex,
        _ => 0,
    };
    public static string KeyName(int k)
    {
        if (k < 0) return (MouseButton)(-k) switch { MouseButton.Left => "LMB", MouseButton.Right => "RMB", MouseButton.Middle => "MMB", MouseButton.Xbutton1 => "MB4", _ => "MB5" };
        var key = (Key)k; if (key < Key.Special) key = DisplayServer.KeyboardGetKeycodeFromPhysical(key) is var own && own != Key.None ? own : (Key)k;
        return OS.GetKeycodeString(key).ToUpperInvariant();
    }
    static readonly string[] padNames = { "A", "B", "X", "Y", "BACK", "HOME", "START", "L3", "R3", "LB", "RB", "D-UP", "D-DOWN", "D-LEFT", "D-RIGHT" };
    public static string PadName(int b) => "PAD " + (b == Pad.LT ? "LT" : b == Pad.RT ? "RT" : b >= 0 && b < padNames.Length ? padNames[b] : b.ToString());
}
