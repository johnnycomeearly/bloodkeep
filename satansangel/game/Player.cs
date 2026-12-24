using System;
namespace Bloodkeep;

public struct PlayerInput { public double MoveX, MoveZ, LookYaw, LookPitch; public bool Fire, Fly, Sword, Harpoon, HarpoonPad, LetGo, SlowMo, Execute; }
public sealed class LandEvent { public double X, Y, Z, Speed, Drop, Intensity; public bool FromFlight, Heavy; }
public sealed class PitfallEvent { public double FromX, FromZ; /* height of the lava you fell into, NaN = none */ public double LavaY = double.NaN; }
public sealed class FlapEvent { public bool Takeoff; public double SpeedMult; }

/// <summary>Walking, falling and flying, with the same formulas and numbers as the browser game.</summary>
public sealed class Player
{
    public const double FlightLandMinHeight = 3.5;
    public double X, Y, Z, Vx, Vy, Vz, Yaw, Pitch, Health, DeathT, HurtFlash;
    public readonly double Radius = PlayerCfg.Radius;
    public int Shells, Kills;
    public bool Alive, OnGround, InBlood, BloodDrown, InAcid, AcidSubmerged;
    public double BobPhase, BobAmp, KickPitch, KickRoll;
    /// <summary>Head tilt and lean forward during a finisher.</summary>
    public double ExecRoll, ExecPush;
    /// <summary>On fire: seconds left, and how long it was set for.</summary>
    public double BurnT, BurnMax;
    public bool InfFly; // a cheat
    // only in a deathmatch: arms and legs can come off. How far you are down on the floor (0 to 1), the sway of the head on one leg, and seconds of safety after coming back
    public readonly double[] Limbs = new double[6]; public readonly bool[] Gone = new bool[6]; public int Deaths, LimbsTaken;
    public double Crawl, Limp, Protect;
    public bool Lost(Part p) => Gone[(int)p]; public bool HasArmL => !Lost(Part.ArmL); public bool HasArmR => !Lost(Part.ArmR); public bool Crawling => Lost(Part.LegL) && Lost(Part.LegR);
    double Step => Crawling ? .22 : PlayerCfg.StepHeight;
    public double WingEnergy, WingUnfurl, WingFlapPhase;
    public bool WingFlying, WingExhausted;
    double airPeakY, wingRechargeWait, wingBeatTimer, wingTakeoffT, safeX, safeY, safeZ; public double SafeX => safeX;
    bool flewWhileAirborne;
    readonly Level level; readonly Physics physics; readonly Bus bus;

    public Player(Level l, Physics p, Bus b) { level = l; physics = p; bus = b; Reset(); }
    public void Reset()
    {
        var s = level.PlayerStart;
        X = safeX = s.X; Y = safeY = airPeakY = s.Y; Z = safeZ = s.Z;
        Vx = Vy = Vz = Yaw = Pitch = DeathT = HurtFlash = 0;
        Health = PlayerCfg.MaxHealth; Shells = PlayerCfg.MaxShells; Kills = Deaths = LimbsTaken = 0; Protect = Limp = 0; Whole();
        Alive = OnGround = true; InBlood = BloodDrown = InAcid = AcidSubmerged = false;
        BobPhase = BobAmp = KickPitch = KickRoll = ExecRoll = ExecPush = BurnT = BurnMax = 0;
        WingEnergy = WingCfg.MaxEnergy; WingUnfurl = WingFlapPhase = 0; WingFlying = WingExhausted = flewWhileAirborne = false;
        wingRechargeWait = wingBeatTimer = wingTakeoffT = 0;
    }
    void Whole() { Array.Clear(Gone); Limbs[(int)Part.ArmL] = Limbs[(int)Part.ArmR] = 36; Limbs[(int)Part.LegL] = Limbs[(int)Part.LegR] = 40; Crawl = 0; }
    /// <summary>Back in the match: new body, full gun, and safe for a moment.</summary>
    public void ComeBack(Spot s, double yaw)
    {
        PutAt(s.X, s.Y, s.Z, yaw); airPeakY = s.Y; Whole(); Health = PlayerCfg.MaxHealth; Shells = PlayerCfg.MaxShells; Protect = 1.5; DeathT = HurtFlash = 0;
        Alive = OnGround = true; InBlood = BloodDrown = InAcid = AcidSubmerged = false; BurnT = BurnMax = 0;
        WingEnergy = WingCfg.MaxEnergy; WingUnfurl = 0; WingFlying = WingExhausted = flewWhileAirborne = false;
    }
    /// <summary>Puts you down somewhere, standing still; also the spot you return to after a fall.</summary>
    public void PutAt(double x, double y, double z, double yaw) { X = safeX = x; Y = safeY = y; Z = safeZ = z; Yaw = yaw; Pitch = Vx = Vy = Vz = 0; }
    /// <summary>Put somewhere else by another PC: whatever fall was going on is forgotten.</summary>
    public void Moved() { airPeakY = Y; flewWhileAirborne = false; }
    public double EyeY => Alive ? Y + PlayerCfg.Eye - 1.24 * Crawl : Y + Math.Max(.26, PlayerCfg.Eye - 1.24 * Crawl - Math.Min(1.2, DeathT * 2));
    public V3 Forward() { double cp = Math.Cos(Pitch); return new V3(-Math.Sin(Yaw) * cp, Math.Sin(Pitch), -Math.Cos(Yaw) * cp); }

    public void Update(double dt, PlayerInput input)
    {
        HurtFlash = Math.Max(0, HurtFlash - dt * 3.5); Protect = Math.Max(0, Protect - dt); Crawl += ((Crawling ? 1 : 0) - Crawl) * Math.Min(1, dt * 8);
        if (!Alive)
        {
            WingFlying = false;
            WingUnfurl = Math.Max(0, WingUnfurl - dt * 4); BurnT = Math.Max(0, BurnT - dt * 2.5);
            DeathT += dt; Vx *= .9; Vz *= .9;
            Move(dt, PlayerCfg.StepHeight);
            double fl = level.FloorAtForY(X, Z, Y + .05, .3);
            if (Y > fl) { Vy -= 24 * dt; Y = Math.Max(fl, Y + Vy * dt); }
            return;
        }
        Yaw += input.LookYaw;
        Pitch = M.Clamp(Pitch + input.LookPitch, -1.45, 1.45);
        double mx = M.Clamp(input.MoveX, -1, 1), mz = M.Clamp(input.MoveZ, -1, 1), sy = Math.Sin(Yaw), cy = Math.Cos(Yaw);
        double wishX = -sy * mz + cy * mx, wishZ = -cy * mz + -sy * mx, wishLen = M.Hypot(wishX, wishZ);
        if (wishLen > 1) { wishX /= wishLen; wishZ /= wishLen; }
        bool one = Lost(Part.LegL) != Lost(Part.LegR); double legs = Crawling ? .28 : one ? .5 : 1, flyMult = legs * (WingFlying ? WingCfg.AirSpeedMult : 1), accel = OnGround ? PlayerCfg.Accel * (Crawling ? .65 : 1) : WingFlying ? WingCfg.AirAccel : PlayerCfg.AirAccel;
        double dvx = wishX * PlayerCfg.Speed * flyMult - Vx, dvz = wishZ * PlayerCfg.Speed * flyMult - Vz, dv = M.Hypot(dvx, dvz);
        if (dv > 1e-6) { double add = Math.Min(dv, accel * dt); Vx += dvx / dv * add; Vz += dvz / dv * add; }
        if (OnGround && wishLen < .01) { double damp = Math.Max(0, 1 - 12 * dt); Vx *= damp; Vz *= damp; }
        Wings(dt, input.Fly);

        // blood and acid are thick: you wade, sink, and must fly out
        var pool = level.BloodPoolAt(X, Z) ?? level.AcidPoolAt(X, Z);
        bool inPool = pool != null && !level.IsOnRoofAt(X, Z, Y) && level.IsPitAt(X, Z) && Y < pool.Y + .05, inBlood = inPool && !pool!.Acid, inAcid = inPool && pool!.Acid;
        if (inPool)
        {
            double drag = Math.Max(0, 1 - 5.5 * dt);
            Vx *= drag; Vz *= drag;
            if (WingFlying) Vy = Math.Min(Vy, inAcid ? 3.8 : 3.2);
            if (inBlood && !InBlood) bus.Emit("player:bloodEnter", new V3(-Vy, pool!.Y, 0));
            if (inAcid && !InAcid) bus.Emit("player:acidEnter", new V3(-Vy, pool!.Y, 0));
        }
        InBlood = inBlood; InAcid = inAcid;
        Move(dt, Step);
        double floor = level.FloorAtForY(X, Z, Y, Step), ceil = level.CeilAtForY(X, Z, Y);
        if (OnGround && !WingFlying && floor <= Y + Step && floor >= Y - .65)
        {
            Y = airPeakY = floor; Vy = 0; flewWhileAirborne = false;
        }
        else
        {
            OnGround = false;
            if (WingFlying) flewWhileAirborne = true; else Vy -= 24 * dt;
            airPeakY = Math.Max(airPeakY, Y);
            if (inPool && !WingFlying) Vy = Math.Max(Vy, -.55);
            Y += Vy * dt;
            airPeakY = Math.Max(airPeakY, Y);
            if (Y <= floor) Land(floor, inPool);
        }
        // the wings' height limit counts from the roof or ground below
        bool onRoof = level.IsOnRoofAt(X, Z, Y), isOut = level.IsOutdoorAt(X, Z);
        double ground = level.FloorAt(X, Z);
        double cap = ceil;
        if (onRoof) cap = level.RoofAt(X, Z) + WingCfg.MaxFlightHeight;
        else if (isOut) cap = Math.Max(ground, level.WallTopAt(M.Fl(X / Level.Cell), M.Fl(Z / Level.Cell)) - 8) + WingCfg.MaxFlightHeight;
        double headMax = Math.Min(ceil, cap) - (PlayerCfg.Eye - 1.24 * Crawl + .18);
        if (Y > headMax) { Y = headMax; if (Vy > 0) Vy = 0; }
        bool pit = level.IsPitAt(X, Z);
        if (OnGround && (!pit || onRoof)) { safeX = X; safeY = Y; safeZ = Z; }
        bool under = inPool && EyeY < pool!.Y - .05; BloodDrown = under && inBlood; AcidSubmerged = under && inAcid;
        double lava = level.LavaSurfaceAt(X, Z);
        if (Y <= lava + .08) bus.Emit("player:lavaTouch", new V3(X, lava, Z));
        // blood and acid hold you until you fly out; lava swallows you
        if (!onRoof && pool == null && pit && Y <= (double.IsNaN(lava) ? floor + .45 : lava - 1.6))
        {
            var ev = new PitfallEvent { FromX = X, FromZ = Z, LavaY = lava - 1.3 };
            X = safeX; Y = airPeakY = safeY + .1; Z = safeZ; Vx = Vy = Vz = 0; OnGround = true; flewWhileAirborne = false;
            bus.Emit("player:pitfall", ev);
        }
        double speed = M.Hypot(Vx, Vz), bobTarget = OnGround ? Math.Min(1, speed / Math.Max(1.2, PlayerCfg.Speed * legs)) : 0, prev = BobPhase;
        BobAmp += (bobTarget - BobAmp) * Math.Min(1, 10 * dt);
        BobPhase += speed * dt * (Crawling ? 2.6 : 1.55);
        if (OnGround && speed > .6 && Math.Floor(BobPhase / Math.PI) != Math.Floor(prev / Math.PI)) bus.Emit("player:step");
        double limp = one ? (Lost(Part.LegL) ? 1 : -1) * (.045 + .032 * Math.Max(0, Math.Sin(BobPhase)) * BobAmp) : Crawling ? Math.Sin(BobPhase) * .055 * BobAmp : 0; Limp += (limp - Limp) * Math.Min(1, 9 * dt);
        KickPitch *= Math.Max(0, 1 - 9 * dt);
        KickRoll *= Math.Max(0, 1 - 8 * dt);
    }

    void Land(double floor, bool inPool)
    {
        double drop = Math.Max(0, airPeakY - floor);
        bool fly = flewWhileAirborne, heavy = !inPool && fly && drop >= FlightLandMinHeight && (-Vy >= 3 || drop >= FlightLandMinHeight + .4);
        double k = heavy ? Math.Min(1, (drop - FlightLandMinHeight) / 7.5 + .38) : fly && !inPool ? Math.Min(.55, Math.Max(.24, drop / 4)) : 0;
        if (Vy < -4.5 || heavy || fly && !inPool && (Vy < -2.2 || drop >= .5))
            bus.Emit("player:land", new LandEvent { X = X, Y = floor, Z = Z, Speed = -Vy, Drop = drop, FromFlight = fly, Heavy = heavy, Intensity = k });
        Y = airPeakY = floor; Vy = 0; OnGround = true; flewWhileAirborne = false;
    }

    void Wings(double dt, bool fly)
    {
        bool was = WingFlying; if (InfFly) { WingEnergy = WingCfg.MaxEnergy; WingExhausted = false; }
        if (fly && !Crawling && (was && WingEnergy > 0 || !WingExhausted && WingEnergy >= WingCfg.MinActivate))
        {
            WingFlying = flewWhileAirborne = true;
            airPeakY = Math.Max(airPeakY, Y);
            WingEnergy = Math.Max(0, WingEnergy - WingCfg.DrainRate * dt);
            wingRechargeWait = WingCfg.RechargeDelay;
            if (!was)
            {
                wingTakeoffT = WingCfg.TakeoffBurstDur; wingBeatTimer = WingCfg.TakeoffFlapPeriod; WingFlapPhase = .25;
                bus.Emit("player:wingStart");
                bus.Emit("player:wingFlap", new FlapEvent { Takeoff = true, SpeedMult = 1.45 });
            }
            else
            {
                wingTakeoffT = Math.Max(0, wingTakeoffT - dt);
                double frac = wingTakeoffT / WingCfg.TakeoffBurstDur;
                wingBeatTimer -= dt;
                if (wingBeatTimer <= 0)
                {
                    wingBeatTimer += WingCfg.HoldFlapPeriod - (WingCfg.HoldFlapPeriod - WingCfg.TakeoffFlapPeriod) * frac;
                    bus.Emit("player:wingFlap", new FlapEvent { Takeoff = frac > 0, SpeedMult = frac > 0 ? 1.4 : 1.24 });
                }
            }
            WingFlapPhase += dt * Math.PI * 2 / (wingTakeoffT > 0 ? WingCfg.TakeoffFlapPeriod : WingCfg.HoldFlapPeriod);
            if (Vy < WingCfg.MaxAscentVy) Vy = Math.Min(WingCfg.MaxAscentVy, Vy + WingCfg.LiftAccel * dt);
            if (WingEnergy <= 0)
            {
                WingFlying = false; wingTakeoffT = 0; WingExhausted = true;
                bus.Emit("player:wingEmpty");
                bus.Emit("player:wingStop");
            }
        }
        else
        {
            WingFlying = false; wingTakeoffT = 0;
            if (was) bus.Emit("player:wingStop");
            if (wingRechargeWait > 0) wingRechargeWait = Math.Max(0, wingRechargeWait - dt);
            else if (WingEnergy < WingCfg.MaxEnergy)
            {
                WingEnergy = Math.Min(WingCfg.MaxEnergy, WingEnergy + (OnGround ? WingCfg.RechargeGround : WingCfg.RechargeAir) * dt);
                if (WingExhausted && WingEnergy >= WingCfg.MinActivate) WingExhausted = false;
            }
        }
        WingUnfurl += ((WingFlying ? 1 : 0) - WingUnfurl) * Math.Min(1, (WingFlying ? 7.5 : 5.5) * dt);
        if (WingUnfurl < .002 && !WingFlying) WingUnfurl = 0;
    }

    void Move(double dt, double step)
    {
        var n = physics.MoveCircle(X, Z, Vx * dt, Vz * dt, Radius, Y, step, false);
        if (Math.Abs(n.X - (X + Vx * dt)) > 1e-4) Vx *= .2;
        if (Math.Abs(n.Z - (Z + Vz * dt)) > 1e-4) Vz *= .2;
        X = n.X; Z = n.Z;
    }
}

/// <summary>Fire, then pump, then ready again.</summary>
public sealed class Shotgun
{
    public enum Phases { Ready, Fire, Pump }
    public Phases Phase; public double T; double dry; readonly Bus bus;
    public Shotgun(Bus b) { bus = b; }
    public double Progress => Phase == Phases.Fire ? T / ShotgunCfg.FireTime : Phase == Phases.Pump ? T / ShotgunCfg.PumpTime : 0;
    public bool Update(double dt, bool held, Player p)
    {
        dry = Math.Max(0, dry - dt);
        if (Phase == Phases.Ready)
        {
            if (!held || !p.Alive) return false;
            if (p.Shells > 0) { p.Shells--; Phase = Phases.Fire; T = 0; return true; }
            if (dry <= 0) { dry = .4; bus.Emit("weapon:dry"); }
            return false;
        }
        T += dt;
        if (Phase == Phases.Fire) { if (T >= ShotgunCfg.FireTime) { Phase = Phases.Pump; T = 0; bus.Emit("weapon:pump"); } }
        else if (T >= ShotgunCfg.PumpTime) { Phase = Phases.Ready; T = 0; }
        return false;
    }
}
