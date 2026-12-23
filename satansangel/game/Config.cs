using System.Collections.Generic;
namespace Bloodkeep;

public static class PlayerCfg
{
    public const double Eye = 1.86, Radius = .42, Speed = 9, Accel = 46, AirAccel = 21, StepHeight = .95, MaxHealth = 100;
    public const int MaxShells = 8;
}
public static class WingCfg
{
    public const double MaxEnergy = 100, DrainRate = 21, RechargeGround = 42, RechargeAir = 15, RechargeDelay = .3, MinActivate = 12,
        LiftAccel = 42, MaxAscentVy = 9.6, MaxFlightHeight = 26, AirSpeedMult = 1.26, AirAccel = 32,
        TakeoffFlapPeriod = .21, HoldFlapPeriod = .3, TakeoffBurstDur = .55;
}
public static class ShotgunCfg
{
    public const int Pellets = 9;
    public const double SpreadX = .055, SpreadY = .04, DmgNear = 12, DmgFar = 5, NearDist = 6, FarDist = 22, Range = 46,
        FireTime = .16, PumpTime = .42, Kick = .075;
}

public enum Part { Head, Torso, ArmL, ArmR, LegL, LegR }

public sealed class EnemyDef
{
    public string Type = "", Name = "";
    public double Speed, CrawlSpeed, Radius, Head, Torso, Arm, Leg, GibAt, Scale, Bulk, Pain;
    /// <summary>Behaviour numbers: circling distance, territory size, seconds before giving up, closest range for a tactic.</summary>
    public double HoldRing, Leash, GiveUp, TacticMinDist, Notice = 54;
    /// <summary>Base = its normal fighting state. A wanderer has no post to go back to. Ranged ones let close fighters go first.</summary>
    public string Base = "chase"; public bool Wanderer, Ranged;
    /// <summary>Giants (Slump above 0) are too heavy to reel in; almost dead, they sink this far down onto their knees.</summary>
    public double Slump, PainStagger = .35, BloodPool = 1.9; public bool Giant => Slump > 0;
    /// <summary>The killing move that only works on this giant, once it is on its knees.</summary>
    public string? Finisher;
    /// <summary>How it stands: body bent, head tilted, arms held forward. Masked = its head shows more bone and cloth than skin. Floats = hovers just above the ground.</summary>
    public double HeadUp, HeadForward, LeanBody, LeanHead, ArmsOut = .08; public bool Masked, Floats;
    /// <summary>Metal plates that soak up hits until they break off (knight).</summary>
    public double ArmorHead, ArmorTorso, ArmorArm, ArmorLeg;
    public double Armor(Part p) => p switch { Part.Head => ArmorHead, Part.Torso => ArmorTorso, Part.ArmL or Part.ArmR => ArmorArm, _ => ArmorLeg };
    public (string Kind, double Weight)[] Tactics = System.Array.Empty<(string, double)>();
    public double Hp(Part p) => p switch { Part.Head => Head, Part.Torso => Torso, Part.ArmL or Part.ArmR => Arm, _ => Leg };

    public static readonly Dictionary<string, EnemyDef> All = new()
    {
        ["ghoul"] = new() { Type = "ghoul", Name = "Crypt Ghoul", Speed = 5.5, CrawlSpeed = 2.3, Radius = .45, Head = 22, Torso = 45, Arm = 18, Leg = 20, GibAt = 34, Scale = .94, Bulk = .9, Pain = 14,
            HoldRing = 4.5, Leash = 20, GiveUp = 4, TacticMinDist = 3.5, Notice = 6.5, Wanderer = true, LeanBody = -.28, LeanHead = .25, ArmsOut = .55, Tactics = new[] { ("flank", 3.0), ("lurk", 2), ("cover", 2) } },
        ["knight"] = new() { Type = "knight", Name = "Hollow Knight", Speed = 3.7, CrawlSpeed = 1.4, Radius = .5, Head = 34, Torso = 85, Arm = 28, Leg = 34, GibAt = 55, Scale = 1.06, Bulk = 1.04, Pain = 24,
            ArmorHead = 12, ArmorTorso = 18, ArmorArm = 10, ArmorLeg = 12, Base = "engage", Ranged = true, Masked = true,
            Leash = 24, GiveUp = 8, TacticMinDist = 4, Tactics = new[] { ("flank", 2.0), ("fallback", 3), ("cover", 2) } },
        ["fiend"] = new() { Type = "fiend", Name = "Blood Fiend", Speed = 4.5, CrawlSpeed = 1.7, Radius = .7, Head = 156, Torso = 494, Arm = 135, Leg = 156, GibAt = 247, Scale = 1.48, Bulk = 1.3, Pain = 45,
            Base = "stalk", Finisher = "g_heart", Slump = .34, PainStagger = .18, BloodPool = 2.5, HeadUp = .1, HeadForward = .06, LeanBody = -.14, LeanHead = .12, ArmsOut = .25,
            HoldRing = 7, Leash = 28, GiveUp = 8, TacticMinDist = 5, Tactics = new[] { ("lurk", 3.0), ("flank", 3), ("cover", 1) } },
        ["juggernaut"] = new() { Type = "juggernaut", Name = "Iron Executioner", Speed = 3.1, CrawlSpeed = 1.2, Radius = .72, Head = 230, Torso = 736, Arm = 208, Leg = 224, GibAt = 368, Scale = 1.44, Bulk = 1.42, Pain = 55,
            Base = "march", Finisher = "g_helm", Slump = .34, PainStagger = .18, BloodPool = 2.5, LeanBody = -.14, LeanHead = .12, ArmsOut = .25,
            HoldRing = 7, Leash = 20, GiveUp = 6, TacticMinDist = 5, Tactics = new[] { ("lurk", 4.0), ("flank", 2) } },
        ["gargoyle"] = new() { Type = "gargoyle", Name = "Stone Gargoyle", Speed = 6.2, CrawlSpeed = 2, Radius = .52, Head = 32, Torso = 76, Arm = 26, Leg = 30, GibAt = 52, Scale = 1.12, Bulk = 1.05, Pain = 22,
            Base = "fly", Wanderer = true, LeanBody = -.24, LeanHead = .22, ArmsOut = .45, Leash = 26, GiveUp = 7 },
        ["stalker"] = new() { Type = "stalker", Name = "Bone Stalker", Speed = 7.4, CrawlSpeed = 2.5, Radius = .42, Head = 26, Torso = 62, Arm = 22, Leg = 24, GibAt = 42, Scale = 1.02, Bulk = .78, Pain = 16,
            Base = "weave", Masked = true, LeanBody = -.34, LeanHead = .3, ArmsOut = .72, HoldRing = 6, Leash = 34, GiveUp = 14, TacticMinDist = 4, Tactics = new[] { ("flank", 4.0), ("cover", 2) } },
        ["warlock"] = new() { Type = "warlock", Name = "Pyre Warlock", Speed = 4.2, CrawlSpeed = 1.5, Radius = .48, Head = 30, Torso = 78, Arm = 25, Leg = 28, GibAt = 48, Scale = 1.1, Bulk = .96, Pain = 20,
            Base = "hover", Ranged = true, Masked = true, Floats = true, Leash = double.PositiveInfinity, GiveUp = double.PositiveInfinity }, // guards its post: no territory to leave
        ["wolf"] = new() { Type = "wolf", Name = "Demon Wolf", Speed = 7.6, CrawlSpeed = 2.6, Radius = .46, Head = 24, Torso = 52, Arm = 20, Leg = 22, GibAt = 38, Scale = .95, Bulk = .86, Pain = 15,
            Base = "prowl", LeanBody = -.62, LeanHead = .5, ArmsOut = .95, HoldRing = 6.5, Leash = 30, GiveUp = 10, TacticMinDist = 4, Tactics = new[] { ("flank", 4.0), ("lurk", 2), ("cover", 1) } },
        ["owl"] = new() { Type = "owl", Name = "Demon Owl", Speed = 6.6, CrawlSpeed = 2, Radius = .5, Head = 28, Torso = 60, Arm = 22, Leg = 24, GibAt = 44, Scale = 1.02, Bulk = .9, Pain = 18,
            Base = "fly", Wanderer = true, LeanBody = -.24, LeanHead = .22, ArmsOut = .45, Leash = 28, GiveUp = 7 },
        ["sasquatch"] = new() { Type = "sasquatch", Name = "Demon Sasquatch", Speed = 4.3, CrawlSpeed = 1.6, Radius = .72, Head = 170, Torso = 520, Arm = 140, Leg = 165, GibAt = 260, Scale = 1.52, Bulk = 1.34, Pain = 48,
            Base = "roam", Finisher = "g_jaw", Slump = .34, LeanBody = -.2, LeanHead = .16, ArmsOut = .3,
            HoldRing = 6.5, Leash = 24, GiveUp = 7, TacticMinDist = 5, Tactics = new[] { ("lurk", 3.0), ("flank", 2) } },
    };
}

public struct V3 { public double X, Y, Z; public V3(double x, double y, double z) { X = x; Y = y; Z = z; } }
public struct BodyBox { public V3 C, H, J; }

public static class Skeleton
{
    public const double PivotY = .92;
    public static readonly Part[] Parts = { Part.Head, Part.Torso, Part.ArmL, Part.ArmR, Part.LegL, Part.LegR };
    static readonly BodyBox[] Base =
    {
        new() { C = new(0, 1.91, 0), H = new(.19, .29, .19), J = new(0, 1.38, 0) },
        new() { C = new(0, 1.19, 0), H = new(.22, .43, .14), J = new(0, 1.07, 0) },
        new() { C = new(-.33, 1.22, 0), H = new(.1, .52, .1), J = new(-.25, 1.3, 0) },
        new() { C = new(.33, 1.22, 0), H = new(.1, .52, .1), J = new(.25, 1.3, 0) },
        new() { C = new(-.12, .38, 0), H = new(.11, .38, .11), J = new(-.12, .74, 0) },
        new() { C = new(.12, .38, 0), H = new(.11, .38, .11), J = new(.12, .74, 0) },
    };
    /// <summary>Hit box (centre, half size) and joint of a body part, widened by the enemy's bulk.</summary>
    public static BodyBox Get(EnemyDef d, Part p)
    {
        var b = Base[(int)p]; double k = d.Bulk;
        return new() { C = new(b.C.X * k, b.C.Y, b.C.Z * k), H = new(b.H.X * k, b.H.Y, b.H.Z * k), J = new(b.J.X * k, b.J.Y, b.J.Z * k) };
    }
}
