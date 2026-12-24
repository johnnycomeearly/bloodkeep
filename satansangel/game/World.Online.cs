using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>What a player on another PC did in one step of 1/120 second. Buttons: see Hands. Epoch = how often the host had turned that player's head by then. Seen = the newest picture of the world on that screen.</summary>
public struct Command { public uint N, Seen; public double MoveX, MoveZ, Yaw, Pitch; public int Buttons, Epoch; }

/// <summary>The moves of a player on another PC, waiting for their turn on the host.</summary>
public sealed class Hands
{
    public const int Fire = 1, Fly = 2, Sword = 4, Harpoon = 8, HarpoonPad = 16, LetGo = 32, SlowMo = 64, Execute = 128;
    public readonly Queue<Command> Waiting = new(); public readonly List<Command> Now = new(); /// <summary>The newest move that arrived, and the newest that was carried out.</summary>
    public uint Last, Done, Seen; public int Epoch; public double Yaw = double.NaN, Pitch, Idle;
    public void Add(in Command c) { if (c.N <= Last || Waiting.Count > 240) return; Last = c.N; Waiting.Enqueue(c); }
    public static int Pack(PlayerInput i) => (i.Fire ? Fire : 0) | (i.Fly ? Fly : 0) | (i.Sword ? Sword : 0) | (i.Harpoon ? Harpoon : 0) | (i.HarpoonPad ? HarpoonPad : 0) | (i.LetGo ? LetGo : 0) | (i.SlowMo ? SlowMo : 0) | (i.Execute ? Execute : 0);
    public static PlayerInput Open(int b) => new() { Fire = (b & Fire) != 0, Fly = (b & Fly) != 0, Sword = (b & Sword) != 0, Harpoon = (b & Harpoon) != 0, HarpoonPad = (b & HarpoonPad) != 0, LetGo = (b & LetGo) != 0, SlowMo = (b & SlowMo) != 0, Execute = (b & Execute) != 0 };
}

/// <summary>What the host last said about your own player. Your PC moves you at once and compares later.</summary>
public sealed class Twin { public double X, Y, Z, Vx, Vy, Vz, Yaw, Pitch, WingEnergy; public int Epoch, Shells; public uint Done; public bool Fresh; }

/// <summary>Playing over the internet. The host's PC runs the whole game. The others (guests) send what they do, get back how everything stands,
/// and only work out by themselves what must feel immediate: walking, flying, shooting, the blade, and blood flying about.</summary>
public sealed partial class World
{
    /// <summary>Which player sits at this PC; -1 = not online.</summary>
    public readonly int Local; public bool Online => Local >= 0; public bool Guest => Local > 0; public Seat You => Seats[Math.Max(0, Local)];
    /// <summary>The message going out right now is for every player, not only for the one it happens to.</summary>
    public bool ToAll { get; private set; }
    public void Tell(string text) { ToAll = true; Bus.Emit("hud:message", text); ToAll = false; }

    // ---------- on the host ----------
    /// <summary>One step's worth of moves from every other PC; more when they pile up. Too few: that player waits, so both sides keep counting the same steps.</summary>
    void TakeHands(double dt, bool held)
    {
        foreach (var s in Seats)
        {
            if (s.Hands is not { } h) continue; h.Now.Clear(); int n = h.Waiting.Count, take = n > 40 ? 6 : n > 20 ? 3 : n > 6 ? 2 : Math.Min(n, 1), edges = 0;
            for (int i = 0; i < take; i++) { var c = h.Waiting.Dequeue(); h.Now.Add(c); edges |= c.Buttons & (Hands.Sword | Hands.LetGo | Hands.Execute | Hands.Fire); h.Done = c.N; h.Seen = c.Seen; }
            if (take > 0) { h.Idle = 0; var c = h.Now[^1]; s.In = Hands.Open(c.Buttons | edges); s.In.MoveX = c.MoveX; s.In.MoveZ = c.MoveZ; }
            else { h.Idle += dt; s.In.Sword = s.In.LetGo = s.In.Execute = false; if (h.Idle > .5) { s.In = default; h.Now.Add(new Command { Epoch = -1 }); } } // the line is broken: stand still
            if (held) s.In = default;
        }
    }
    void WalkHands(Seat s, double own)
    {
        var h = s.Hands!; var p = s.P; if (s.Away) return;
        if (p.Yaw != h.Yaw || p.Pitch != h.Pitch) h.Epoch++; // the game itself turned this player's head
        if (!p.Alive || s.Exec != null || Dead || Won) Player.Update(own, default);
        else foreach (var c in h.Now)
        {
            var i = new PlayerInput { MoveX = c.MoveX, MoveZ = c.MoveZ, Fly = (c.Buttons & Hands.Fly) != 0 }; if (c.Epoch == h.Epoch) { i.LookYaw = M.AngleDiff(p.Yaw, c.Yaw); i.LookPitch = c.Pitch - p.Pitch; }
            Player.Update(own, i);
        }
        h.Yaw = p.Yaw; h.Pitch = p.Pitch;
    }
    /// <summary>Somebody far away sees the enemies a moment late; their shots count for what they saw.</summary>
    void Aimed(Action act) { if (Me.Back is { } back) back(act); else act(); }

    /// <summary>A player leaves, or (only with two players together) comes back.</summary>
    public void SetAway(Seat s, bool away)
    {
        if (s.Away == away) return; s.Away = away; var p = s.P;
        if (!away) { s.RespawnT = .1; return; }
        As(s, () => { Hook.Carry = null; ReleaseHarpoon(); if (Exec is { } x) { x.E.Exec = null; Exec = null; } });
        s.In = default; s.Bubble = s.Slow = 0; s.Scale = 1; p.Alive = p.WingFlying = false; p.BurnT = 0; p.PutAt(1e6, 0, 1e6, 0); // far from everything
        if (Won || Dead) return;
        if (Match != null) { if (Array.FindAll(Seats, q => !q.Away).Length < 2) Finish("forfeit"); }
        else if (!AnyAlive) { Dead = true; Bus.Emit("player:die"); }
    }

    // ---------- on a guest ----------
    public readonly Twin Twin = new(); public uint Steps { get; private set; } public int Epoch { get; private set; } /// <summary>The moves the host may not have yet.</summary>
    public readonly List<Command> Sent = new(); readonly (V3 At, V3 V)[] past = new (V3, V3)[256]; readonly List<uint> shots = new(); V3 rest;

    void ListenAsGuest()
    {
        Bus.On("enemy:gib", d => ((Enemy)d!).Gibbed = true);
        Bus.On("harpoon:fire", _ => Player.KickPitch += HarpoonCfg.Kick);
        Bus.On("player:hurt", d => { var v = (HurtEvent)d!; if (v.Kind is "pitfall" or "scene") return; Player.KickPitch += .04 + v.Dmg * .002; Player.KickRoll += (Loose() - .5) * .12; Player.HurtFlash = .24; });
        Bus.On("exec:hit", d => { var v = (ExecHitEvent)d!; var (pitch, roll) = Jolt(v.Kind, v.Idx, v.Last); Player.KickPitch += pitch; Player.KickRoll += roll; });
    }

    /// <summary>A step of 1/120 second on a guest's PC.</summary>
    public void StepGuest(double real, PlayerInput input)
    {
        var s = You; var p = s.P; bool led = Exec != null || Scene != null; double Grid(double v) => M.Round(v * 100) / 100;
        s.In = Dead || Won || led ? default : input; s.In.MoveX = Grid(s.In.MoveX); s.In.MoveZ = Grid(s.In.MoveZ); Time += real;
        if (Match != null) SlowAim(real, s); else SlowBubble(real, s);
        double own = TimeOf(s, real);
        if (Twin.Epoch != Epoch) { Epoch = Twin.Epoch; if (!led) { p.Yaw = Twin.Yaw; p.Pitch = Twin.Pitch; } s.In.LookYaw = s.In.LookPitch = 0; }
        if (led)
        {
            // the host moves you: follow
            double k = Math.Min(1, real * 25); if (M.Hypot(Twin.X - p.X, Twin.Y - p.Y, Twin.Z - p.Z) > 5) k = 1;
            p.X += (Twin.X - p.X) * k; p.Y += (Twin.Y - p.Y) * k; p.Z += (Twin.Z - p.Z) * k; p.Yaw += M.AngleDiff(p.Yaw, Twin.Yaw) * k; p.Pitch += (Twin.Pitch - p.Pitch) * k; p.Vx = p.Vy = p.Vz = 0; p.Moved(); rest = default;
            p.KickPitch *= Math.Max(0, 1 - 9 * own); p.KickRoll *= Math.Max(0, 1 - 8 * own); p.HurtFlash = Math.Max(0, p.HurtFlash - own * 3.5);
        }
        else { if (!s.Away) Player.Update(own, s.In); KeepApart(); foreach (var c in Crates.List) if (!c.Harpooned && c.Held == null) Crates.Stop(c, p); Correct(real); }
        Steps++; past[Steps & 255] = (new V3(p.X, p.Y, p.Z), new V3(p.Vx, p.Vy, p.Vz));
        Sent.Add(new Command { N = Steps, MoveX = s.In.MoveX, MoveZ = s.In.MoveZ, Yaw = p.Yaw, Pitch = p.Pitch, Buttons = Hands.Pack(s.In), Epoch = Epoch }); if (Sent.Count > 60) Sent.RemoveAt(0);

        foreach (var b in BloodPools) if (b.Age < 2) { b.Age = Math.Min(2, b.Age + real); b.Radius = Math.Max(b.Radius, .24 + (b.Target - .24) * (1 - Math.Pow(1 - b.Age / 2, 3))); }
        Each(() => { if (InBloodPool()) BloodyBoots = 1; else if (BloodyBoots > 0) BloodyBoots = Math.Max(0, BloodyBoots - real * .032); });
        UpdateSword(own, s.In.Sword);
        if (!Dead && !Won && Exec == null && Gun.Update(own, s.In.Fire && p.HasArmR, p)) { FireShotgun(); shots.Add(Steps); }
        foreach (var q in Seats) if (q.Bot == null && !q.Away) As(q, () => UpdateRope(TimeOf(q, real)));
        UpdateAimLock(); if (!s.Away) MarkExplored(); if (Match == null) MarkSeen(real); else if (!Won) Clock += real;
        foreach (var e in Enemies) { var near = Nearest(e.X, e.Z).P; e.DistP = M.Hypot(e.X - near.X, e.Z - near.Z); e.HurtFlash = Math.Max(0, e.HurtFlash - real); e.Flinch = Math.Max(0, e.Flinch - real); }
        foreach (var c in Crates.List) c.HitFlash = Math.Max(0, c.HitFlash - real);
        foreach (var b in Shots.List) { double t = real * ScaleAt(b.X, b.Z); b.Vy -= b.Gravity * t; b.X += b.Vx * t; b.Y += b.Vy * t; b.Z += b.Vz * t; }
        foreach (var w in Shots.Waves) w.Radius = Math.Min(w.Max, w.Radius + w.Speed * real * ScaleAt(w.X, w.Z));
        Particles.Update(real); Gibs.Update(real);
    }
    /// <summary>Slides you to where the host has you, unless the difference is only the time the news needed.</summary>
    void Correct(double real)
    {
        var p = Player; var t = Twin;
        if (t.Fresh)
        {
            t.Fresh = false; Sent.RemoveAll(c => c.N <= t.Done); shots.RemoveAll(n => n <= t.Done); p.Shells = Math.Max(0, t.Shells - shots.Count); if (Math.Abs(p.WingEnergy - t.WingEnergy) > 8) p.WingEnergy = t.WingEnergy;
            if (Steps - t.Done > 250 || t.Done == 0) { Shift(new V3(t.X - p.X, t.Y - p.Y, t.Z - p.Z)); p.Vx = t.Vx; p.Vy = t.Vy; p.Vz = t.Vz; p.Moved(); }
            else
            {
                var (at, v) = past[t.Done & 255]; var off = new V3(t.X - at.X, t.Y - at.Y, t.Z - at.Z); double far = M.Hypot(off.X, off.Y, off.Z), dx = t.Vx - v.X, dy = t.Vy - v.Y, dz = t.Vz - v.Z;
                if (far > 2.8) { Shift(off); rest = default; p.Moved(); } else rest = far > .004 ? off : default;
                // knocked aside, or thrown up
                if (M.Hypot(dx, dy, dz) > 1) { p.Vx += dx; p.Vy += dy; p.Vz += dz; for (int i = 0; i < 256; i++) past[i].V = new V3(past[i].V.X + dx, past[i].V.Y + dy, past[i].V.Z + dz); }
            }
        }
        double k = Math.Min(1, real * 11); if (rest.X == 0 && rest.Y == 0 && rest.Z == 0) return;
        var d = new V3(rest.X * k, rest.Y * k, rest.Z * k); Shift(d); rest = new V3(rest.X - d.X, rest.Y - d.Y, rest.Z - d.Z);
        void Shift(V3 by) { p.X += by.X; p.Y += by.Y; p.Z += by.Z; for (int i = 0; i < 256; i++) past[i].At = new V3(past[i].At.X + by.X, past[i].At.Y + by.Y, past[i].At.Z + by.Z); }
    }
}
