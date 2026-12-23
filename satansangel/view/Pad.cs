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
    readonly HashSet<JoyButton> was = new();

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
        int keep = -1, first = -1;
        foreach (int id in Input.GetConnectedJoypads())
        {
            if (!Input.IsJoyKnown(id)) continue;
            if (Busy(id)) { Id = id; return; }
            if (first < 0) first = id; if (id == Id) keep = id;
        }
        Id = keep >= 0 ? keep : first;
    }
    bool Tap(JoyButton b) { bool now = Input.IsJoyButtonPressed(Id, b); return now ? was.Add(b) : was.Remove(b) && false; }

    /// <summary>Adds the controller to what the keyboard and mouse ask for. True when A, Start or the right trigger is newly pressed.</summary>
    public bool Read(double dt, World w, ref PlayerInput input, ref bool sword, ref bool letGo, ref bool finish)
    {
        Choose(); if (Id < 0) { Used = false; was.Clear(); return false; }
        if (Busy(Id)) Used = true;
        var (lx, ly) = Stick(Id, JoyAxis.LeftX, JoyAxis.LeftY); var (rx, ry) = Stick(Id, JoyAxis.RightX, JoyAxis.RightY);
        double mx = input.MoveX + lx, mz = input.MoveZ - ly, len = M.Hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
        input.MoveX = mx; input.MoveZ = mz;
        if (rx != 0 || ry != 0)
        {
            static double Curve(double v) => Math.Sign(v) * Math.Pow(Math.Abs(v), 1.7);
            double f = w.AimFriction() * dt; input.LookYaw -= Curve(rx) * YawSpeed * f; input.LookPitch -= Curve(ry) * PitchSpeed * f;
        }
        bool fire = Input.GetJoyAxis(Id, JoyAxis.TriggerRight) > .3, pull = Input.IsJoyButtonPressed(Id, JoyButton.RightShoulder);
        input.Fire |= fire; input.Harpoon |= pull; input.HarpoonPad = pull;
        input.Fly |= Input.IsJoyButtonPressed(Id, JoyButton.LeftShoulder); input.SlowMo |= Input.GetJoyAxis(Id, JoyAxis.TriggerLeft) > .3;
        input.Sword = sword |= Tap(JoyButton.X); input.LetGo = letGo |= Tap(JoyButton.B); input.Execute = finish |= Tap(JoyButton.RightStick);
        bool trigger = fire && !fired; fired = fire;
        return Tap(JoyButton.A) | Tap(JoyButton.Start) | trigger;
    }
    bool fired;

    /// <summary>Vibration: strong = the slow heavy motor, weak = the fast light one.</summary>
    void Rumble(double strong, double weak, double ms)
    {
        if (Id < 0 || strong <= .01 && weak <= .01) return;
        Shaken?.Invoke(strong, weak, ms); Input.StartJoyVibration(Id, (float)M.Clamp(weak, 0, 1), (float)M.Clamp(strong, 0, 1), (float)(Math.Min(1200, ms) / 1000));
    }
    public Action<double, double, double>? Shaken; // only for the controller test
    public void Stop() { if (Id >= 0) Input.StopJoyVibration(Id); }
    public void Listen(World w)
    {
        void On(string name, Action<object?> act) => w.Bus.On(name, d => { if (!w.Dead) act(d); });
        void Near(double x, double z, double far, double strong, double weak, double ms) { double k = 1 - M.Hypot(w.Player.X - x, w.Player.Z - z) / far; if (k > .02) Rumble(strong * k, weak * k, ms); }
        On("weapon:fire", _ => Rumble(.9, .7, 140)); On("harpoon:fire", _ => Rumble(.32, .55, 85)); On("harpoon:hook", _ => Rumble(.65, .8, 140));
        On("player:wingStart", _ => Rumble(.22, .36, 150)); On("player:wingFlap", _ => Rumble(.18, .28, 170));
        On("player:hurt", d => { double v = ((HurtEvent)d!).Dmg; if (v > 0) Rumble(Math.Min(1, .3 + v * .03), Math.Min(1, .4 + v * .03), 160 + v * 6); });
        w.Bus.On("player:die", _ => Rumble(1, 1, 900));
        On("enemy:armorBreak", d => { var v = (SeverEvent)d!; Near(v.At.X, v.At.Z, 12, .45, .65, 110); }); On("enemy:sever", d => { var v = (SeverEvent)d!; Near(v.At.X, v.At.Z, 8, .35, .5, 110); });
        On("enemy:gib", d => { var e = (Enemy)d!; Near(e.X, e.Z, 14, .8, .5, 260); }); On("enemy:crash", d => { var e = (Enemy)d!; Near(e.X, e.Z, 16, .9, .3, 320); }); On("enemy:charge", d => { var e = (Enemy)d!; Near(e.X, e.Z, 12, .4, .2, 500); });
        On("exec:hit", d => { var h = (ExecHitEvent)d!; bool stomp = h.Kind == "stomp"; Rumble(stomp ? h.Last ? 1 : .8 : .55, stomp ? .6 : .8, stomp ? 260 : 120); });
        On("player:land", d => { var l = (LandEvent)d!; if (l.Heavy) Rumble(Math.Min(.9, .48 + l.Intensity * .4), .24, 170); else if (l.Speed > 4.5) Rumble(Math.Min(.6, l.Speed * .04), Math.Min(.25, l.Speed * .018), 90); });
    }
}
