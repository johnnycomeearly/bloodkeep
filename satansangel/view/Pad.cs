using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>The game controller: sticks, buttons and vibration, with the same buttons and feel as the browser game.</summary>
public sealed class Pad
{
    const double YawSpeed = 3.1, PitchSpeed = 2.2;
    /// <summary>The controller in use, -1 = none. Used = it was the last thing touched, not the mouse or keyboard.</summary>
    public int Id = -1; public bool Used;
    public int Test = -1; // only for the controller test, which has no real one
    /// <summary>The two triggers count as buttons with these numbers.</summary>
    public const int LT = 100, RT = 101; const int Last = (int)JoyButton.DpadRight;
    /// <summary>With two players: 0 = the first player's controller, 1 = the second's. With only one controller the second player gets it and the first plays with mouse and keyboard. -1 = whichever is being touched.</summary>
    public int Slot = -1; int[] Map => Slot == 1 ? Settings.Pads2 : Settings.Pads;
    readonly HashSet<(int Id, int B)> now = new(), was = new(); int navX, navY, tabTo; double navT, tabT;

    static (double x, double y) Stick(int id, JoyAxis h, JoyAxis v)
    {
        double x = Input.GetJoyAxis(id, h), y = Input.GetJoyAxis(id, v), len = M.Hypot(x, y); if (len < .17) return (0, 0);
        double s = (Math.Min(1, len) - .17) / .83 / len; return (x * s, y * s);
    }
    static bool Busy(int id)
    {
        if (Stick(id, JoyAxis.LeftX, JoyAxis.LeftY) != (0, 0) || Stick(id, JoyAxis.RightX, JoyAxis.RightY) != (0, 0) || Input.GetJoyAxis(id, JoyAxis.TriggerLeft) > .3 || Input.GetJoyAxis(id, JoyAxis.TriggerRight) > .3) return true;
        for (var b = JoyButton.A; b <= JoyButton.DpadRight; b++) if (Input.IsJoyButtonPressed(id, b)) return true;
        return false;
    }
    /// <summary>The controller being touched wins. Things that only pretend to be a controller (some keyboards, headsets) are ignored.</summary>
    void Choose()
    {
        if (Test >= 0) { Id = Test; return; }
        int keep = -1, first = -1, second = -1;
        foreach (int id in Input.GetConnectedJoypads())
        {
            if (!Input.IsJoyKnown(id)) continue;
            if (Slot >= 0) { if (first < 0) first = id; else if (second < 0) second = id; continue; }
            if (Busy(id)) { Id = id; return; }
            if (first < 0) first = id; if (id == Id) keep = id;
        }
        Id = Slot == 0 ? second < 0 ? -1 : first : Slot == 1 ? second < 0 ? first : second : keep >= 0 ? keep : first;
    }
    /// <summary>Once per frame, before anything asks: which buttons are down now, and which were a moment ago.</summary>
    public void Poll()
    {
        Choose(); was.Clear(); was.UnionWith(now); now.Clear(); // of all controllers, so that a button held down on another one is not new
        void Look(int id)
        {
            for (int b = 0; b <= Last; b++) if (Input.IsJoyButtonPressed(id, (JoyButton)b)) now.Add((id, b));
            if (Input.GetJoyAxis(id, JoyAxis.TriggerLeft) > .3) now.Add((id, LT)); if (Input.GetJoyAxis(id, JoyAxis.TriggerRight) > .3) now.Add((id, RT));
        }
        if (Test >= 0) Look(Test); else foreach (int id in Input.GetConnectedJoypads()) Look(id);
        if (Id < 0) Used = false; else if (Busy(Id)) Used = true;
    }
    bool Down(Act a) => now.Contains((Id, Map[(int)a]));
    public bool Hit(Act a) => Hit((JoyButton)Map[(int)a]);
    public bool Hit(JoyButton b) => now.Contains((Id, (int)b)) && !was.Contains((Id, (int)b));
    /// <summary>Any button that was just pressed, -1 = none (the big logo button does not count).</summary>
    public int AnyHit() { foreach (var (id, b) in now) if (!was.Contains((id, b)) && b != (int)JoyButton.Guide) return b; return -1; }
    /// <summary>Moving through a menu: stick or cross, and LB / RB for the tabs. Repeats while you hold it.</summary>
    public (int X, int Y, int Tab) Nav(double dt)
    {
        if (Id < 0) return default;
        var (sx, sy) = Stick(Id, JoyAxis.LeftX, JoyAxis.LeftY); int Way(JoyButton less, JoyButton more, double v) => (now.Contains((Id, (int)more)) || v > .45 ? 1 : 0) - (now.Contains((Id, (int)less)) || v < -.45 ? 1 : 0);
        int x = Way(JoyButton.DpadLeft, JoyButton.DpadRight, sx), y = Way(JoyButton.DpadUp, JoyButton.DpadDown, sy), t = Way(JoyButton.LeftShoulder, JoyButton.RightShoulder, 0); bool go = false, turn = false;
        if (x == 0 && y == 0) navT = 0; else if (x != navX || y != navY) { navT = .32; go = true; } else if ((navT -= dt) <= 0) { navT = .14; go = true; }
        if (t != 0 && t != tabTo) { tabT = .34; turn = true; } else if (t != 0 && (tabT -= dt) <= 0) { tabT = .18; turn = true; }
        navX = x; navY = y; tabTo = t; return (go ? x : 0, go ? y : 0, turn ? t : 0);
    }

    /// <summary>Adds the controller to what the keyboard and mouse ask for.</summary>
    public void Read(double dt, World w, ref PlayerInput input, ref bool sword, ref bool letGo, ref bool finish)
    {
        if (Id < 0) return;
        var (lx, ly) = Stick(Id, JoyAxis.LeftX, JoyAxis.LeftY); var (rx, ry) = Stick(Id, JoyAxis.RightX, JoyAxis.RightY);
        double mx = input.MoveX + lx, mz = input.MoveZ - ly, len = M.Hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
        input.MoveX = mx; input.MoveZ = mz;
        if (rx != 0 || ry != 0)
        {
            static double Curve(double v) => Math.Sign(v) * Math.Pow(Math.Abs(v), 1.7);
            double f = w.AimFriction() * dt * Settings.Stick; input.LookYaw -= Curve(rx) * YawSpeed * f * Settings.SideWays; input.LookPitch -= Curve(ry) * PitchSpeed * f * Settings.UpDown * (Settings.InvertY ? -1 : 1);
        }
        bool pull = Down(Act.Harpoon); input.Fire |= Down(Act.Fire); input.Harpoon |= pull; input.HarpoonPad = pull; input.Fly |= Down(Act.Fly); input.SlowMo |= Down(Act.SlowMo);
        input.Sword = sword |= Hit(Act.Sword); input.LetGo = letGo |= Hit(Act.LetGo); input.Execute = finish |= Hit(Act.Execute);
    }

    /// <summary>Vibration: strong = the slow heavy motor, weak = the fast light one.</summary>
    void Rumble(double strong, double weak, double ms)
    {
        if (Id < 0 || strong <= .01 && weak <= .01) return;
        Shaken?.Invoke(strong, weak, ms); Input.StartJoyVibration(Id, (float)M.Clamp(weak, 0, 1), (float)M.Clamp(strong, 0, 1), (float)(Math.Min(1200, ms) / 1000));
    }
    public Action<double, double, double>? Shaken; // only for the controller test
    public void Stop() { if (Id >= 0) Input.StopJoyVibration(Id); }
    public void Listen(World w, Seat me)
    {
        void On(string name, Action<object?> act) => w.Bus.On(name, d => { if (!w.Dead && w.Me == me) act(d); }); void Any(string name, Action<object?> act) => w.Bus.On(name, d => { if (!w.Dead && me.P.Alive) act(d); });
        void Near(double x, double z, double far, double strong, double weak, double ms) { double k = 1 - M.Hypot(me.P.X - x, me.P.Z - z) / far; if (k > .02) Rumble(strong * k, weak * k, ms); }
        On("weapon:fire", _ => Rumble(.9, .7, 140)); On("harpoon:fire", _ => Rumble(.32, .55, 85)); On("harpoon:hook", _ => Rumble(.65, .8, 140));
        On("player:wingStart", _ => Rumble(.22, .36, 150)); On("player:wingFlap", _ => Rumble(.18, .28, 170));
        On("player:hurt", d => { double v = ((HurtEvent)d!).Dmg; if (v > 0) Rumble(Math.Min(1, .3 + v * .03), Math.Min(1, .4 + v * .03), 160 + v * 6); });
        w.Bus.On("player:die", _ => { if (w.Match == null || w.Me == me) Rumble(1, 1, 900); });
        Any("enemy:armorBreak", d => { var v = (SeverEvent)d!; Near(v.At.X, v.At.Z, 12, .45, .65, 110); }); Any("enemy:sever", d => { var v = (SeverEvent)d!; Near(v.At.X, v.At.Z, 8, .35, .5, 110); });
        Any("enemy:gib", d => { var e = (Enemy)d!; Near(e.X, e.Z, 14, .8, .5, 260); }); Any("enemy:crash", d => { var e = (Enemy)d!; Near(e.X, e.Z, 16, .9, .3, 320); }); Any("enemy:charge", d => { var e = (Enemy)d!; Near(e.X, e.Z, 12, .4, .2, 500); });
        On("exec:hit", d => { var h = (ExecHitEvent)d!; bool stomp = h.Kind == "stomp"; Rumble(stomp ? h.Last ? 1 : .8 : .55, stomp ? .6 : .8, stomp ? 260 : 120); });
        On("player:land", d => { var l = (LandEvent)d!; if (l.Heavy) Rumble(Math.Min(.9, .48 + l.Intensity * .4), .24, 170); else if (l.Speed > 4.5) Rumble(Math.Min(.6, l.Speed * .04), Math.Min(.25, l.Speed * .018), 90); });
    }
}
