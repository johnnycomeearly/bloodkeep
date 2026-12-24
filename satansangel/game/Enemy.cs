using System;
using System.Collections.Generic;
namespace Bloodkeep;

public sealed class PartState { public double Hp, Max, Armor, ArmorMax; public bool Severed; }
public sealed class Wound { public Part Part; public double Lx, Ly, Lz, Size; public WoundKind Kind; }
public enum WoundKind { Blast, Slash, Puncture }
public sealed class Stump { public Part Part; public double T, Next; }
public sealed class Tactic { public string Kind = ""; public double T, Dur, Wait, X, Z; public int Dir; public bool Waiting; }
public struct PartHit { public double T, Nx, Ny, Nz, Lx, Ly, Lz, Px, Py, Pz; public Part Part; /* 1 = left wing, 2 = right wing */ public int Wing; }

public sealed class Enemy
{
    public int Id; public EnemyDef Def = null!;
    public double X, Y, Z, Yaw, Pitch, Vx, Vz, Radius;
    public readonly PartState[] Parts = new PartState[6];
    public bool Alive = true, Gibbed, Removed, Alert, SeesPlayer, HasTurn, Hit;
    public string State = "idle"; public double StateT;
    public string? AttackKind; public double AttackT;
    // hanging on the harpoon rope, thrown through the air, or dazed
    public bool Harpooned, Flung, Stunned, Dropped, ForceSplat; public Seat? FlungBy;
    public double LeapY, LeapVy, ParriedT, HarpoonedT, FlungT, FlungVy, FlungRoll, FlungSpin, DropFrom;
    public double DistP = 99, LostT, Cool, PainAcc, PainCool, Flinch, Stagger, HurtFlash, WalkPhase, SpeedNow;
    public double DeathT, HeadlessT, StumbleYaw, BleedT = .25; public int DeathDir = 1;
    public (double X, double Z)? LastKnown, Patrol;
    public double HomeX, HomeZ, PostX, PostZ, ProvokedT, TurnT, TurnRest, WaitT, WaitStrafeT; public int WaitStrafe = 1;
    // walking back to its post after losing you
    public bool Returning; public double ReturnT;
    // giants: running at you, or on their knees almost dead
    public bool Charging, Slumped; public double ChargeX, ChargeZ = -1, SlumpT, SlumpDrop;
    // being finished off right now
    public ExecState? Exec;
    // fetching a crate to throw; ThrowArm is how far the arms are raised (NaN = not at all)
    public CrateThrow? Throw; public double ThrowArm = double.NaN;
    // crossbow, or the next blood spit, crate throw, howl, screech or chest pounding
    public double Reload, StrafeT, BurstCool, PauseT, AimH; public int Strafe = 1, BurstLeft; public bool Fired;
    // forest: stationed on a high walkway, stirred up by a howl (faster while above 0), chest beats so far, circling distance
    public bool Perch; public double BuffT, Orbit; public int Beats;
    // melting in acid: seconds so far (NaN = not in it) and the height of the surface
    public double AcidT = double.NaN, AcidY, AcidFx;
    // burning in lava: seconds so far (NaN = not in it) and the height of the surface
    public double LavaT = double.NaN, LavaY, BurnFx;
    // carried or nailed down by a thrown rock spike
    public Stalactite? Pinned;
    // a ghoul in a deathmatch: which level it belongs to and the places it walks between
    public int Home; public System.Collections.Generic.List<Spot>? Roam; public double RoamPause, RoamStuck, RoamX = double.NaN, RoamZ;
    // playing a part in a scene: not a foe, does nothing by itself
    public bool Actor;
    // only the creatures of hell, and only Satan
    public HellMind? Hell; public BossMind? Boss;
    // only winged enemies have this
    public Flight? Fly;
    // only the bone stalker has this
    public Sneaking? Sneak;
    public Tactic? Tac; public double TacCool = double.NaN;
    public readonly List<Wound> Wounds = new(); public readonly List<Stump> Stumps = new();
    public (double X, double Y, double Z, double Drop)? ImpaledOn; public double ImpaleT;

    public Enemy(int id, EnemyDef d, double x, double z, double yaw)
    {
        Id = id; Def = d; X = x; Z = z; Yaw = yaw; Radius = d.Radius;
        foreach (var p in Skeleton.Parts) Parts[(int)p] = new PartState { Hp = d.Hp(p), Max = d.Hp(p), Armor = d.Armor(p), ArmorMax = d.Armor(p) };
    }
    public PartState this[Part p] => Parts[(int)p];
    public int Legs => (Parts[4].Severed ? 0 : 1) + (Parts[5].Severed ? 0 : 1);
    public int Arms => (Parts[2].Severed ? 0 : 1) + (Parts[3].Severed ? 0 : 1);
    /// <summary>Losing legs or arms slows an enemy down.</summary>
    public double Speed
    {
        get
        {
            int legs = Legs, arms = Arms; double k = BuffT > 0 ? .85 * 1.38 : .85;
            if (legs == 0) return (arms > 0 ? Def.CrawlSpeed : Def.CrawlSpeed * .3) * k;
            return Def.Speed * (legs == 2 ? 1 : .5) * (arms == 2 ? 1 : arms == 1 ? .85 : .7) * k;
        }
    }
    public void Set(string state) { State = state; StateT = 0; }

    public static double GroundedPivotY(double pitch)
    {
        double tilt = Math.Min(Math.PI * .5, Math.Abs(pitch));
        return Skeleton.PivotY * Math.Cos(tilt) + .15 * Math.Sin(tilt);
    }
    public V3 LocalToWorld(V3 l)
    {
        double s = Def.Scale, cp = Math.Cos(Pitch), sp = Math.Sin(Pitch), dy = l.Y - Skeleton.PivotY, cy = Math.Cos(Yaw), sy = Math.Sin(Yaw);
        double wy = (GroundedPivotY(Pitch) + dy * cp - l.Z * sp) * s, wz = (dy * sp + l.Z * cp) * s, wx = l.X * s;
        return new V3(X + wx * cy + wz * sy, Y + LeapY - SlumpDrop * s + wy, Z - wx * sy + wz * cy);
    }
    public V3 PartCenter(Part p) => LocalToWorld(Skeleton.Get(Def, p).C);
    public V3 JointPos(Part p) => LocalToWorld(Skeleton.Get(Def, p).J);

    static bool Aabb(ReadOnlySpan<double> o, ReadOnlySpan<double> d, V3 c, V3 h, out double t, out int axis, out int sign)
    {
        double t0 = double.NegativeInfinity, t1 = double.PositiveInfinity; axis = -1; sign = 0; t = 0;
        Span<double> cc = stackalloc double[] { c.X, c.Y, c.Z }, hh = stackalloc double[] { h.X, h.Y, h.Z };
        for (int a = 0; a < 3; a++)
        {
            double lo = cc[a] - hh[a], hi = cc[a] + hh[a];
            if (Math.Abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return false; continue; }
            double x0 = (lo - o[a]) / d[a], x1 = (hi - o[a]) / d[a]; int s = -1;
            if (x0 > x1) { (x0, x1) = (x1, x0); s = 1; }
            if (x0 > t0) { t0 = x0; axis = a; sign = s; }
            if (x1 < t1) t1 = x1;
            if (t0 > t1) return false;
        }
        if (t1 < 0) return false;
        if (t0 < 0) { axis = -1; sign = 0; return true; }
        t = t0;
        return true;
    }

    /// <summary>Which body part a shot hits first, if any.</summary>
    public bool Raycast(double ox, double oy, double oz, double dx, double dy, double dz, double maxDist, out PartHit hit, bool wings = false)
    {
        hit = default;
        double s = Def.Scale, pivot = GroundedPivotY(Pitch), cy = Math.Cos(Yaw), sy = Math.Sin(Yaw), cp = Math.Cos(-Pitch), sp = Math.Sin(-Pitch);
        double rx = ox - X, ry = oy - (Y + LeapY - SlumpDrop * s), rz = oz - Z;
        double lx = (rx * cy - rz * sy) / s, lz = (rx * sy + rz * cy) / s, ty = ry / s - pivot;
        Span<double> o = stackalloc double[] { lx, Skeleton.PivotY + ty * cp - lz * sp, ty * sp + lz * cp };
        lx = (dx * cy - dz * sy) / s; lz = (dx * sy + dz * cy) / s; double ly = dy / s;
        Span<double> d = stackalloc double[] { lx, ly * cp - lz * sp, ly * sp + lz * cp };
        bool any = false; double best = 0; int ba = -1, bs = 0, wing = 0; Part bp = 0;
        foreach (var p in Skeleton.Parts)
        {
            if (this[p].Severed) continue;
            var b = Skeleton.Get(Def, p);
            if (!Aabb(o, d, b.C, b.H, out double t, out int a, out int sg) || t > maxDist) continue;
            if (!any || t < best) { any = true; best = t; ba = a; bs = sg; bp = p; }
        }
        // wings: two extra boxes behind the shoulders
        for (int i = 0; wings && Fly != null && i < 2; i++)
        {
            double k = Def.Bulk;
            if (Fly.Lost[i] || !Aabb(o, d, new V3((i * 2 - 1) * .74 * k, 1.55, .28 * k), new V3(.42 * k, .45, .14 * k), out double t, out int a, out int sg) || t > maxDist || any && t >= best) continue;
            any = true; best = t; ba = a; bs = sg; bp = Part.Torso; wing = i + 1;
        }
        if (!any) return false;
        double n0 = ba == 0 ? bs : 0, n1 = ba == 1 ? bs : ba < 0 ? 1 : 0, n2 = ba == 2 ? bs : 0, cf = Math.Cos(Pitch), sf = Math.Sin(Pitch), nzp = n1 * sf + n2 * cf;
        hit = new PartHit { T = best, Part = bp, Wing = wing, Nx = n0 * cy + nzp * sy, Ny = n1 * cf - n2 * sf, Nz = -n0 * sy + nzp * cy, Lx = o[0] + d[0] * best, Ly = o[1] + d[1] * best, Lz = o[2] + d[2] * best, Px = ox + dx * best, Py = oy + dy * best, Pz = oz + dz * best };
        return true;
    }
}
