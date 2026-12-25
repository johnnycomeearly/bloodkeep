using System;
namespace Bloodkeep;

/// <summary>Everything that belongs to one player: the body, the weapons, the finisher going on, and all little clocks (burning, drowning, slow motion).</summary>
public sealed class Seat
{
    public readonly int Id; public readonly Player P; public readonly Shotgun Gun; public readonly Harpoon Hook = new(); public readonly Sword Blade = new(); public Finisher? Exec;
    public double Boots; public int FootSide = -1, ExecCount; public bool HookHeld;
    /// <summary>Own slow motion: how slow you are (1 = normal), how strongly it shows (0 to 1) and, with two players, how far your bubble has grown (0 to 1).</summary>
    public double Scale = 1, Slow, Bubble, SlowT; public bool Slowing;
    public double DrownT, AcidT, LavaCd, BurnFxT, BurnDmgT, ScreamCd;
    /// <summary>Seconds until you are back, with two players.</summary>
    public double RespawnT;
    /// <summary>A computer opponent, and how much slow motion is left for aiming the harpoon (both only in a deathmatch).</summary>
    public Bot? Bot; public double Focus = World.FocusMax;
    public PlayerInput In;
    /// <summary>Online: this player left the game. Hands = the moves that come in from another PC. Back = shows this player's shot the enemies as they stood on that player's screen.</summary>
    public bool Away; public Hands? Hands; public Action<Action>? Back;
    public Seat(int id, World w) { Id = id; P = new Player(w.Level, w.Physics, w.Bus); Gun = new Shotgun(w.Bus); }
}

/// <summary>Two players in one world. All rules are written for "the player"; As() says which of the two that is for the moment.</summary>
public sealed partial class World
{
    public const double BubbleR = 15; const double BubbleEdge = 5, RespawnTime = 5;
    public readonly Seat[] Seats; public bool Coop => Seats.Length > 1 && Match == null; /// <summary>A deathmatch of two people at this PC, each with half the screen.</summary>
    public bool Split => Match is { Humans: 2 } && !Online; /// <summary>Two people share this screen, together or against each other.</summary>
    public bool Shared => !Online && (Coop || Split);
    /// <summary>Whose turn it is. When something is announced on the Bus, this is the player it is about.</summary>
    public Seat Me { get; private set; }
    /// <summary>Who the enemies are after right now: the nearest living player.</summary>
    Seat prey; public Player Prey => prey.P;
    public Player Player => Me.P; public Shotgun Gun => Me.Gun; public Harpoon Hook => Me.Hook; public Sword Blade => Me.Blade; public Finisher? Exec { get => Me.Exec; set => Me.Exec = value; } public double BloodyBoots { get => Me.Boots; set => Me.Boots = value; }

    public void As(Seat s, Action act) { var (me, was) = (Me, prey); Me = prey = s; try { act(); } finally { Me = me; prey = was; } }
    void Each(Action act) { foreach (var s in Seats) As(s, act); }
    /// <summary>Whoever holds this enemy on the harpoon loses it.</summary>
    void LetGoOf(Enemy e) { foreach (var s in Seats) if (s.Hook.Target == e) As(s, ReleaseHarpoon); }
    public bool AnyAlive { get { foreach (var s in Seats) if (s.P.Alive) return true; return false; } }
    /// <summary>How far the nearest player is, alive or not.</summary>
    public double Far(double x, double z) { double d = double.PositiveInfinity; if (Match != null && !Split || Online) return M.Hypot(x - Lead.P.X, z - Lead.P.Z); foreach (var s in Seats) if (s.Bot == null) d = Math.Min(d, M.Hypot(x - s.P.X, z - s.P.Z)); return d; }
    /// <summary>The first player, or the second while the first is down: decides which level you are in.</summary>
    Seat First => Seats[0].P.Alive || !(Coop || Split) || !Seats[1].P.Alive ? Seats[0] : Seats[1];
    /// <summary>Whose ears and eyes count at this PC.</summary>
    public Seat Lead => Split ? First : Match != null ? Watched : Online ? You : First;
    /// <summary>Somebody whose sounds are heard here as their own: the leading player, or both when two share the screen.</summary>
    public bool Heard(Seat? s) => s != null && (s == Lead || Split && s.Bot == null);
    /// <summary>What slow motion does to the sound (0 to 1), and how fast time sounds. With two players about half as strong.</summary>
    public (double Slow, double Scale) Hush => Match != null && !Split || Online ? Bubbles ? HushMatch : (Seats[0].Slow, Seats[0].Scale) : !Coop && !Split ? (SlowMo, TimeScale) : (Math.Max(Seats[0].Slow, Seats[1].Slow) * .45, 1 - (1 - Math.Min(Seats[0].Scale, Seats[1].Scale)) * .45);
    (double, double) HushMatch
    {
        get
        {
            var s = You; if (!s.P.Alive) return (0, 1);
            double around = ScaleAt(s.P.X, s.P.Z, s); return (Math.Max(s.Slow, M.Clamp((1 - around) / .72, 0, 1)), Math.Min(s.Scale, around));
        }
    }
    public int Kills { get { int n = 0; foreach (var s in Seats) n += s.P.Kills; return n; } }
    public Seat Nearest(double x, double z)
    {
        var best = Seats[0]; double d = double.PositiveInfinity;
        foreach (var s in Seats) if (s.P.Alive && (s.P.X - x) * (s.P.X - x) + (s.P.Z - z) * (s.P.Z - z) is var q && q < d) { d = q; best = s; }
        return best;
    }

    /// <summary>How fast time runs at a spot. Alone the whole world slows down; with two players only what is inside a slow-motion bubble.</summary>
    public double ScaleAt(double x, double z, Seat? except = null)
    {
        if (!Bubbles && Match == null) return TimeScale;
        double best = 1, r = Match != null ? 18 : BubbleR, edge = Match != null ? 6 : BubbleEdge, slow = Match != null ? .38 : HarpoonCfg.SlowMoScale;
        foreach (var s in Seats)
        {
            if (s == except || !s.P.Alive || s.Bubble <= .01) continue;
            double d = M.Hypot(x - s.P.X, z - s.P.Z), u = (d - r) / edge; if (u >= 1) continue;
            best = Math.Min(best, 1 - (1 - slow) * s.Bubble * (u > 0 ? 1 - u * u * (3 - 2 * u) : 1));
        }
        return best;
    }
    /// <summary>Inside your own bubble you are slowed less than the others.</summary>
    double TimeOf(Seat s, double dt) => Match != null ? dt * Math.Min(ScaleAt(s.P.X, s.P.Z, s), s.Bubble > .01 ? 1 - (1 - s.Scale) * .45 : 1) : !Coop ? dt * TimeScale : s.Bubble > .01 ? dt * (1 - (1 - s.Scale) * .45) : dt;
    void SlowBubble(double dt, Seat s)
    {
        var inp = s.In; s.SlowT = inp.SlowMo && !InfSlow ? s.SlowT + dt : 0;
        bool can = s.P.Alive && !Dead && !Won, bubble = can && (inp.SlowMo && s.SlowT < HarpoonCfg.SlowMoMax || s.Hook.FlingHold && !inp.HarpoonPad), want = can && s.Exec != null || bubble;
        if (want && !s.Slowing) As(s, () => Bus.Emit("world:slowmo")); s.Slowing = want;
        if (want) s.Scale += ((s.Exec != null ? HarpoonCfg.ExecScale : HarpoonCfg.SlowMoScale) - s.Scale) * Math.Min(1, dt * HarpoonCfg.SlowMoIn);
        else { s.Scale += (1 - s.Scale) * Math.Min(1, dt * HarpoonCfg.SlowMoOut); if (s.Scale >= .995) s.Scale = 1; }
        s.Slow = M.Clamp((1 - s.Scale) / .72, 0, 1);
        s.Bubble += ((bubble ? 1 : 0) - s.Bubble) * Math.Min(1, dt * (bubble ? HarpoonCfg.SlowMoIn : HarpoonCfg.SlowMoOut)); if (s.Bubble < .005) s.Bubble = 0;
    }

    /// <summary>Players cannot stand inside each other.</summary>
    void KeepApart() { for (int i = 0; i < Seats.Length; i++) for (int j = i + 1; j < Seats.Length; j++) KeepApart(Seats[i].P, Seats[j].P); }
    void KeepApart(Player a, Player b)
    {
        if (!a.Alive || !b.Alive || Math.Abs(a.Y - b.Y) >= 1.95) return;
        double dx = b.X - a.X, dz = b.Z - a.Z, d = M.Hypot(dx, dz); if (d <= 1e-4 || d >= .76) return;
        double push = (.76 - d) * .5; if (Online) push = Math.Min(push, .01); /* gently: two PCs never see each other at quite the same moment */ dx *= push / d; dz *= push / d;
        (a.X, a.Z) = Physics.MoveCircle(a.X, a.Z, -dx, -dz, a.Radius, a.Y, a.Crawling ? .22 : PlayerCfg.StepHeight, true); (b.X, b.Z) = Physics.MoveCircle(b.X, b.Z, dx, dz, b.Radius, b.Y, b.Crawling ? .22 : PlayerCfg.StepHeight, true);
    }
    void PlaceNear(Player p, Player at)
    {
        double rx = Math.Cos(at.Yaw), rz = -Math.Sin(at.Yaw), fx = -Math.Sin(at.Yaw), fz = -Math.Cos(at.Yaw); var (x, y, z) = (at.X, at.Y, at.Z);
        foreach (var (ox, oz) in new[] { (rx * 1.35, rz * 1.35), (-rx * 1.35, -rz * 1.35), (-fx * 1.35, -fz * 1.35), (fx * 1.2, fz * 1.2) })
        {
            double tx = at.X + ox, tz = at.Z + oz; if ((Level.IsSolidAt(tx, tz) || Level.IsPitAt(tx, tz)) && !Level.IsOnRoofAt(tx, tz, at.Y + .4)) continue;
            var (mx, mz) = Physics.MoveCircle(at.X, at.Z, ox, oz, p.Radius, at.Y, PlayerCfg.StepHeight, true); if (M.Hypot(mx - at.X, mz - at.Z) <= .55) continue;
            (x, y, z) = (mx, Level.FloorAtForY(mx, mz, at.Y + .4, PlayerCfg.StepHeight), mz); break;
        }
        p.PutAt(x, y, z, at.Yaw);
    }
    /// <summary>A fallen player comes back beside the other one after a while. Only when both are down is it over.</summary>
    void Respawn(double dt)
    {
        if (!Coop || Dead || Won || Scene != null) return;
        for (int i = 0; i < 2; i++)
        {
            var s = Seats[i]; var p = s.P; var other = Seats[1 - i].P; if (p.Alive || !other.Alive || s.Away) { s.RespawnT = 0; continue; }
            if (s.RespawnT <= 0) s.RespawnT = RespawnTime;
            s.RespawnT = Math.Max(0, s.RespawnT - dt); if (s.RespawnT > 0) continue;
            p.Alive = true; p.Health = 75; p.Shells = Math.Max(p.Shells, 6); p.BurnT = p.DeathT = 0; p.InBlood = p.InAcid = p.BloodDrown = false; PlaceNear(p, other);
            As(s, () => Tell($"Player {s.Id + 1} rejoined the fight!"));
        }
    }
}
