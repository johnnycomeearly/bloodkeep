using System;
using System.Collections.Generic;
namespace Bloodkeep;

public sealed class HurtEvent { public double Dmg, Rel; public string Kind = ""; }
public sealed class SeverEvent { public Enemy E = null!; public Part Part; public V3 At; }
public sealed class WoundEvent { public Enemy E = null!; public Wound W = null!; }
public sealed class WingEvent { public Enemy E = null!; public int Side; }
public sealed class DieEvent { public Enemy E = null!; public string Cause = ""; }
public struct FootprintEvent { public double X, Y, Z, Yaw, Alpha; public int Side; public bool Silent; }
public sealed class GustEvent { public double X, Z, DirX, DirZ, Strength; }
public sealed class BloodPool { public double X, Y, Z, Radius, Target, Age; }

/// <summary>One run through the five levels: the player, the enemies, shooting, dismemberment and blood.</summary>
public sealed partial class World
{
    public readonly uint Seed; public readonly Level Level; public readonly Physics Physics; public readonly NavGrid Nav; public readonly Rng Rng;
    public readonly Bus Bus; public readonly Particles Particles; public readonly Gibs Gibs; public readonly EnemyAI AI; public readonly Crates Crates; public readonly Projectiles Shots;
    public readonly List<Enemy> Enemies = new(); public readonly List<BloodPool> BloodPools = new();
    public double Time, Hitstop; public bool Dead;
    /// <summary>You carry the key of the level you are in (the towers have none).</summary>
    public bool HasKey => Level.Index != 3 && Level.Now.Gate.Unlocked;
    /// <summary>Satan, in hell.</summary>
    public Enemy? Boss;
    /// <summary>Loose randomness for looks only (never changes the game's own dice).</summary>
    public static Func<double> Loose = new Random().NextDouble;
    int poolCursor;

    /// <summary>local: online, which player sits at this PC (0 = the host); -1 = not online.</summary>
    public World(uint seed, Bus? bus = null, int level = 1, bool coop = false, MatchSetup? match = null, int local = -1)
    {
        Seed = seed; Local = local; Bus = bus ?? new Bus();
        Level = Level.Build(seed); Level.StartAt(level); Physics = new Physics(Level); Nav = new NavGrid(Level, Physics); Rng = new Rng(seed);
        Match = match;
        Seats = match != null ? new Seat[match.Humans + match.Bots] : coop ? new[] { new Seat(0, this), new Seat(1, this) } : new[] { new Seat(0, this) }; for (int i = 0; i < Seats.Length; i++) Seats[i] ??= new Seat(i, this) { Bot = i >= match!.Humans ? new Bot(this, i, match.Hard) : null };
        Me = prey = You; if (coop) PlaceNear(Seats[1].P, Seats[0].P);
        Particles = new Particles(Level, Bus, Rng); Gibs = new Gibs(Level, Physics, Particles, Bus, Rng); AI = new EnemyAI(this); Crates = new Crates(this); Shots = new Projectiles(this);
        void On(string name, Action<object?> act) => Bus.On(name, d => { Bus.Quiet++; act(d); Bus.Quiet--; });
        On("player:bloodEnter", d => { var v = (V3)d!; Particles.Blood(Player.X, v.Y + .1, Player.Z, 0, 2 + Math.Min(4, v.X * .4), 0, 18, 3, 1.4); });
        On("player:acidEnter", d => EnterAcid((V3)d!));
        On("player:step", _ => Footprint(false, false));
        On("player:land", d =>
        {
            var l = (LandEvent)d!;
            if (BloodyBoots > .14) Footprint(true, l.FromFlight || l.Heavy);
            if (l.Heavy) Particles.DustRing(l.X, l.Y, l.Z, l.Intensity);
        });
        On("player:wingStart", _ => WingGust(true));
        On("player:wingFlap", _ => WingGust(false));
        if (Guest) ListenAsGuest();
        else { Bus.On("player:pitfall", d => Pitfall((PitfallEvent)d!)); Bus.On("player:lavaTouch", d => TouchLava((V3)d!)); }
        Spikes = Level.MakeStalactites();
        if (match != null) { StartMatch(); SpawnGhouls(); }
        int id = 1;
        if (match == null) foreach (var s in Level.EnemySpawns)
        {
            var def = EnemyDef.All[s.Type];
            var e = new Enemy(id++, def, s.X, s.Z, s.Yaw) { Y = s.Y ?? Level.FloorAt(s.X, s.Z), Perch = s.Perch };
            AI.Init(e);
            Enemies.Add(e); if (def.Boss) Boss = e;
        }
        Crates.Scatter(Level, match != null);
    }

    /// <summary>The cheats: never lose health, never run out of shells (and InfSlow, Player.InfFly).</summary>
    public bool InfHealth, InfAmmo;
    public void Update(double dt, PlayerInput input, PlayerInput second = default)
    {
        if (Online) Hitstop = 0; // two games must keep the same pace
        if (Hitstop > 0)
        {
            Hitstop = Math.Max(0, Hitstop - dt);
            foreach (var e in Enemies) e.HurtFlash = Math.Max(0, e.HurtFlash - dt);
            return;
        }
        // no control while the game is over, in the middle of a finisher or during a scene
        bool held = Dead || Won || Scene != null; Seats[0].In = held ? default : input; if (Online) TakeHands(dt, held); else if (Coop || Split) Seats[1].In = held ? default : second;
        if (Match != null) { foreach (var s in Seats) SlowAim(dt, s); input = Seats[0].In; } else if (Coop) foreach (var s in Seats) SlowBubble(dt, s); else UpdateSlowMo(dt, input = Seats[0].In);
        double real = dt; dt *= TimeScale;
        Time += dt;
        if (Match == null) foreach (var s in Seats) if (s.P.Alive) { if (InfHealth) s.P.Health = PlayerCfg.MaxHealth; if (InfAmmo) s.P.Shells = PlayerCfg.MaxShells; }
        if (Scene == null) { foreach (var s in Seats) As(s, () => { double own = TimeOf(s, real); if (s.Bot != null) s.In = Won ? default : s.Bot.Sample(s.P, own); if (s.Hands != null) WalkHands(s, own); else Player.Update(own, s.Exec != null ? default : s.In); }); KeepApart(); } // a scene moves you itself
        foreach (var s in Seats) As(s, () => { double own = TimeOf(s, real); Drown(own); AcidBurn(own); Burn(own); });
        if (Match != null) UpdateMatch(dt); else Respawn(real);
        foreach (var p in BloodPools)
        {
            if (p.Age >= 2) continue;
            p.Age = Math.Min(2, p.Age + dt);
            p.Radius = Math.Max(p.Radius, .24 + (p.Target - .24) * (1 - Math.Pow(1 - p.Age / 2, 3)));
        }
        Each(() => { if (InBloodPool()) BloodyBoots = 1; else if (BloodyBoots > 0) BloodyBoots = Math.Max(0, BloodyBoots - dt * .032); });
        if (Match != null) { As(You, MarkExplored); if (Split) As(Seats[1], MarkExplored); }
        else
        {
            foreach (var s in Seats) As(s, () => UpdateFinisher(!Coop ? dt : s.Exec != null ? dt * s.Scale : dt, s.In.Execute));
            TrackLevel(); CheckThrone(); UpdateScene(dt); UpdateWin(dt); Each(MarkExplored); MarkSeen(real);
        }
        Crates.Update(dt);
        foreach (var s in Seats) As(s, () =>
        {
            double own = TimeOf(s, real); var inp = s.Exec != null || Scene != null || Dead || Won ? default : s.In;
            if (s.Bot == null) HarpoonInput(inp);
            if (inp.Sword) Player.Protect = 0;
            UpdateSword(own, inp.Sword);
            if (!Dead && !Won && Exec == null && Gun.Update(own, inp.Fire && Player.HasArmR, Player)) { Player.Protect = 0; Aimed(FireShotgun); }
            if (s.Bot != null) return; // they never use the harpoon
            UpdateHarpoon(Match != null && Hook.Phase == Harpoon.Phases.Flying ? Math.Max(own, real * .85) : own, real);
            UpdateRope(own);
            UpdateAimLock();
        });
        Nav.Tick(dt);
        foreach (var e in Enemies)
        {
            if (Match != null && e.Home != Level.Index) continue;
            prey = Nearest(e.X, e.Z); if (Bubbles) dt = real * ScaleAt(e.X, e.Z);
            if (e.Alive && !Coop && Exec != null && Exec.E != e) { } // alone, the others stand frozen while you finish one off
            else if (!e.Alive)
            {
                e.Flung = false;
                if (e.Harpooned) { e.Harpooned = false; LetGoOf(e); }
                UpdateCorpse(e, dt);
            }
            else if (e.Flung) As(e.FlungBy ?? Me, () => UpdateFlung(e, dt));
            else
            {
                if (e.HarpoonedT > 0 && !e.Harpooned)
                {
                    e.HarpoonedT = Math.Max(0, e.HarpoonedT - dt);
                    if (e.HarpoonedT <= 0 && e.Exec == null) { e.Alert = true; e.Stunned = false; e.LastKnown = (Prey.X, Prey.Z); }
                }
                if (e.Def.Giant && !e.Slumped && !e.Actor && e[Part.Torso].Hp <= e[Part.Torso].Max * SlumpAt) Slump(e);
                bool near = Match != null; foreach (var s in Seats) near |= Math.Abs(e.X - s.P.X) + Math.Abs(e.Z - s.P.Z) <= 110;
                if (!e.Harpooned && !e.Actor && e.Exec == null && near) AI.Run(e, dt);
                if (e.Fly != null) AI.Flap(e, dt);
            }
            e.HurtFlash = Math.Max(0, e.HurtFlash - dt);
            e.Flinch = Math.Max(0, e.Flinch - dt);
            UpdateStumps(e, dt);
        }
        prey = Me; dt = real * TimeScale;
        Enemies.RemoveAll(e => e.Removed);
        if (Bubbles || Exec == null) Shots.Update(real);
        Bus.Quiet++; Particles.Update(dt); Gibs.Update(dt); Bus.Quiet--;
        UpdateSpikes(dt);
        LavaBurns(dt);
        AcidMelts(dt);
        SpikeImpales(dt);
        UpdateSkewers(dt);
        BleedStaked(dt);
        if (Match == null) { Each(TakeKeys); OpenGates(dt); }
    }

    /// <summary>Walking through a passage brings you into the next level (or back).</summary>
    void TrackLevel()
    {
        var p = First.P;
        if (Level.RegionAt(p.X, p.Z) is not { } r || r.Level == Level.Index) return;
        Level.Index = r.Level; Bus.Emit("level:enter");
    }
    /// <summary>A key unlocks its gate; an unlocked gate opens when you come near, and stays open.</summary>
    void TakeKeys()
    {
        var p = Player;
        for (int n = 1; n <= 5; n++)
        {
            var s = Level.Stages[n]; var k = s.Key;
            if (n == 3 || s.KeyTaken || !p.Alive || M.Hypot(k.X - p.X, k.Z - p.Z) > (n == 4 ? 2.4 : 1.3) || Math.Abs(k.Y - p.Y) > 1.6) continue; // the golden key is much bigger
            s.KeyTaken = s.Gate.Unlocked = true; Bus.Emit("pickup:take", k);
        }
    }
    void OpenGates(double dt)
    {
        for (int n = 1; n <= 5; n++)
        {
            var g = Level.Stages[n].Gate;
            if (!g.Unlocked || g.Open >= 1 || g.Open == 0 && !Array.Exists(Seats, s => M.Hypot(s.P.X - g.X, s.P.Z - g.Z) < 7 && Math.Abs(s.P.Y - g.Y) < 3)) continue;
            if (g.Open == 0) Bus.Emit("gate:open", g);
            g.Open = Math.Min(1, g.Open + dt * .55);
        }
    }

    void Drown(double dt)
    {
        if (!Player.BloodDrown || !Player.Alive) { Me.DrownT = 0; return; }
        Me.DrownT += dt;
        if (Me.DrownT < .6) return;
        Me.DrownT = 0;
        HurtPlayer(6, Player.X, Player.Z, 0, "drown");
        Particles.Blood(Player.X, Player.Y + PlayerCfg.Eye + .3, Player.Z, 0, 1.5, 0, 4, 1.5, .8);
    }
    bool InBloodPool()
    {
        if (!Player.Alive || !Player.OnGround) return false;
        foreach (var b in BloodPools) if (Math.Abs(Player.Y - b.Y) <= .75 && M.Hypot(Player.X - b.X, Player.Z - b.Z) <= b.Radius + Player.Radius * .5) return true;
        return false;
    }

    void Footprint(bool both, bool silent)
    {
        var p = Player;
        if (!p.Alive || BloodyBoots <= .08 || !Level.IsOnRoofAt(p.X, p.Z, p.Y) && Level.IsPitAt(p.X, p.Z)) return;
        bool inPool = InBloodPool();
        double yaw = M.Hypot(p.Vx, p.Vz) > .75 ? Math.Atan2(-p.Vx, -p.Vz) : p.Yaw, fy = Level.FloorAtForY(p.X, p.Z, p.Y, PlayerCfg.StepHeight);
        void Stamp(int side)
        {
            double x = p.X + Math.Cos(yaw) * side * .155, z = p.Z - Math.Sin(yaw) * side * .155;
            if (!Level.IsOnRoofAt(x, z, fy) && (Level.IsSolidAt(x, z) || Level.IsPitAt(x, z))) return;
            Bus.Emit("blood:footprint", new FootprintEvent { X = x, Y = fy, Z = z, Yaw = yaw, Side = side, Alpha = Math.Min(1, BloodyBoots), Silent = silent });
        }
        if (both) { Stamp(-1); Stamp(1); } else { Stamp(Me.FootSide); Me.FootSide = -Me.FootSide; }
        if (!inPool) BloodyBoots = Math.Max(0, BloodyBoots - (both ? .14 : .102));
    }

    /// <summary>Beating wings blow nearby blood pools apart.</summary>
    void WingGust(bool start)
    {
        var p = Player;
        if (!p.Alive || Dead) return;
        foreach (var pool in BloodPools)
        {
            double up = p.Y - pool.Y;
            if (up < -.8 || up > 11.5) continue;
            double dx = pool.X - p.X, dz = pool.Z - p.Z, hd = M.Hypot(dx, dz), reach = 8.5 + pool.Radius;
            if (hd > reach) continue;
            double gust = Math.Max(.22, 1 - hd / reach) * Math.Max(.22, 1 - Math.Max(0, up) / 11.5) * (start ? 1.25 : 1);
            bool over = hd < .45;
            double dirX = over ? 0 : dx / hd, dirZ = over ? 0 : dz / hd;
            double Ang(double r) => over ? Rng.Next() * Math.PI * 2 : Math.Atan2(dirZ, dirX) + Rng.Range(-r, r);
            int n = Math.Max(8, (int)M.Round((start ? 24 : 16) * gust));
            for (int k = 0; k < n; k++)
            {
                double a = Ang(.95), r = Rng.Next() * Math.Max(.35, pool.Radius * .92), o = Rng.Range(4.2, 9.4) * gust, u = Rng.Range(1.6, 4.4) * gust;
                Particles.Spawn(0, pool.X + Math.Cos(a) * r, pool.Y + .06, pool.Z + Math.Sin(a) * r, Math.Cos(a) * o + Rng.Range(-1, 1), u, Math.Sin(a) * o + Rng.Range(-1, 1), Rng.Range(.65, 1.45), Rng.Range(.075, .165));
            }
            n = Math.Max(4, (int)M.Round((start ? 12 : 8) * gust));
            for (int k = 0; k < n; k++)
            {
                double a = Ang(1.1), o = Rng.Range(2.6, 6.2) * gust, w = pool.Radius * .7;
                Particles.Spawn(3, pool.X + Rng.Range(-w, w), pool.Y + Rng.Range(.08, .35), pool.Z + Rng.Range(-w, w), Math.Cos(a) * o, Rng.Range(.8, 2.2) * gust, Math.Sin(a) * o, Rng.Range(.42, .85), Rng.Range(.22, .4));
            }
            n = Math.Max(2, (int)M.Round((start ? 7 : 4) * gust));
            for (int k = 0; k < n; k++)
            {
                double a = Ang(.85), o = Rng.Range(3.8, 7.8) * gust;
                Particles.Spawn(4, pool.X + Math.Cos(a) * pool.Radius * .55, pool.Y + .08, pool.Z + Math.Sin(a) * pool.Radius * .55, Math.Cos(a) * o, Rng.Range(1.4, 3.4) * gust, Math.Sin(a) * o, Rng.Range(.75, 1.5), Rng.Range(.11, .19));
            }
            for (int k = 0; k < (start ? 3 : 2); k++)
            {
                double a = Ang(.75), push = pool.Radius * Rng.Range(.85, 1.55) + gust * Rng.Range(.4, 1.35), x = pool.X + Math.Cos(a) * push, z = pool.Z + Math.Sin(a) * push;
                if (!Level.IsSolidAt(x, z) && !Level.IsPitAt(x, z)) Bus.Emit("blood:splat", new SplatEvent { X = x, Y = pool.Y, Z = z, Size = Rng.Range(.45, .95) * Math.Min(1.25, gust + .3) });
            }
            pool.Target = Math.Min(2.35, pool.Target + .08 * gust);
            pool.Radius = Math.Min(pool.Target, pool.Radius + .05 * gust);
            Bus.Emit("blood:winggust", new GustEvent { X = pool.X, Z = pool.Z, DirX = dirX, DirZ = dirZ, Strength = gust });
        }
        Particles.BlowAway(p, start);
    }

    // ---------- shooting ----------
    void FireShotgun()
    {
        var f = Player.Forward();
        double rx = Math.Cos(Player.Yaw), rz = -Math.Sin(Player.Yaw), ux = -rz * f.Y, uy = rz * f.X - rx * f.Z, uz = rx * f.Y;
        double ox = Player.X, oy = Player.EyeY, oz = Player.Z;
        Bus.Emit("weapon:fire", f);
        Player.KickPitch += ShotgunCfg.Kick;
        Player.Vx -= f.X * 1.2; Player.Vz -= f.Z * 1.2; if (Guest) return; // the host decides what it hits
        bool flesh = false, critical = false; double wide = Me.Bot != null ? 1.52 : 1; if (Match != null && !Player.HasArmR) return;
        for (int p = 0; p < ShotgunCfg.Pellets; p++)
        {
            double sx = (Rng.Next() + Rng.Next() - 1) * ShotgunCfg.SpreadX * 1.6 * wide, sy = (Rng.Next() + Rng.Next() - 1) * ShotgunCfg.SpreadY * 1.6 * wide;
            double dx = f.X + rx * sx + ux * sy, dy = f.Y + uy * sy, dz = f.Z + rz * sx + uz * sy, len = M.Hypot(dx, dy, dz);
            dx /= len; dy /= len; dz /= len;
            bool hitWall = Physics.Raycast(ox, oy, oz, dx, dy, dz, ShotgunCfg.Range, out var wall);
            double maxT = hitWall ? wall.T : ShotgunCfg.Range;
            Enemy? target = null; PartHit best = default; RivalOnRay(ox, oy, oz, dx, dy, dz, maxT, 0, out var rival, out var body); double Fall(double t) => ShotgunCfg.DmgNear + (ShotgunCfg.DmgFar - ShotgunCfg.DmgNear) * M.Clamp((t - ShotgunCfg.NearDist) / (ShotgunCfg.FarDist - ShotgunCfg.NearDist), 0, 1);
            foreach (var e in Enemies)
            {
                if (e.Gibbed || M.Hypot(e.X - ox, e.Z - oz) > maxT + 3.5) continue;
                if (e.Raycast(ox, oy, oz, dx, dy, dz, maxT, out var h, true) && (target == null || h.T < best.T)) { best = h; target = e; }
            }
            if (Crates.Raycast(ox, oy, oz, dx, dy, dz, Math.Min(target != null ? best.T : maxT, rival != null ? body.T : maxT), .04, out var crate))
            {
                double fall = M.Clamp((crate.T - ShotgunCfg.NearDist) / (ShotgunCfg.FarDist - ShotgunCfg.NearDist), 0, 1);
                if (!Crates.Damage(crate, ShotgunCfg.DmgNear + (ShotgunCfg.DmgFar - ShotgunCfg.DmgNear) * fall, new V3(dx, dy, dz)) && Rng.Next() < .5) Particles.Sparks(crate.Px, crate.Py, crate.Pz, crate.Nx, crate.Ny, crate.Nz, 2);
            }
            else if (rival != null && (target == null || body.T <= best.T))
            {
                flesh = true; if (HitRival(rival, body, new V3(dx, dy, dz), Fall(body.T) * .66, "shotgun")) critical = true;
            }
            else if (target != null)
            {
                flesh = true;
                double fall = M.Clamp((best.T - ShotgunCfg.NearDist) / (ShotgunCfg.FarDist - ShotgunCfg.NearDist), 0, 1);
                if (HitEnemy(target, best, new V3(dx, dy, dz), ShotgunCfg.DmgNear + (ShotgunCfg.DmgFar - ShotgunCfg.DmgNear) * fall)) critical = true;
            }
            else if (hitWall)
            {
                Bus.Emit("pellet:wall", wall);
                Particles.Dust(wall.X, wall.Y, wall.Z, wall.Nx, wall.Ny, wall.Nz, 1);
                if (Rng.Next() < .5) Particles.Sparks(wall.X, wall.Y, wall.Z, wall.Nx, wall.Ny, wall.Nz, 2);
            }
        }
        if (flesh) Bus.Emit("player:hitconfirm", critical);
    }

    bool HitEnemy(Enemy e, PartHit h, V3 d, double dmg, WoundKind kind = WoundKind.Blast)
    {
        if (h.Wing > 0) { HitWing(e, h, d, dmg); return false; }
        if (e.Stunned || e.ParriedT > 0) dmg *= 1.5;
        bool wasAlive = e.Alive;
        double hurt = Wear(e, h.Part, dmg, out bool struck, out bool broke);
        if (wasAlive && !e.Alert) { e.Alert = true; e.LastKnown = (Player.X, Player.Z); }
        if (struck) Particles.Sparks(h.Px, h.Py, h.Pz, h.Nx * .7 - d.X * .3, h.Ny * .6 + .45, h.Nz * .7 - d.Z * .3, broke ? 16 : 8);
        if (!struck || broke)
        {
        Bus.Emit("pellet:flesh", e);
        Particles.Blood(h.Px, h.Py, h.Pz, h.Nx * .65 - d.X * .25, h.Ny * .6 + .32, h.Nz * .65 - d.Z * .25, 3 + (int)Math.Floor(dmg / 2.5), 4.5, 1.8);
        Particles.Mist(h.Px, h.Py, h.Pz, h.Nx * .4 - d.X * .35, .28, h.Nz * .4 - d.Z * .35, 2, 2.2, 1.2);
        if (dmg >= 6) Particles.Clots(h.Px, h.Py, h.Pz, d.X * .6 + h.Nx * .3, .55, d.Z * .6 + h.Nz * .3, 2, 4.2, 1.7);
        if (e.Wounds.Count < 24) AddWound(e, h, .035 + dmg * .004, kind);
        }
        if (wasAlive)
        {
            e.Vx += d.X * dmg * .04 / (e.Radius * 2 * e.Def.Scale);
            e.Vz += d.Z * dmg * .04 / (e.Radius * 2 * e.Def.Scale);
            e.Flinch = .2; e.PainAcc += dmg;
            if (e.PainAcc >= e.Def.Pain && e.PainCool <= 0)
            {
                e.PainAcc = 0; e.PainCool = .7; e.Stagger = e.Def.PainStagger;
                // shot out of its dive: it hangs in the air, dazed
                if (e.State is "dive" or "swoop" && e.LeapY > .5) { e.State = "fly"; e.AttackKind = null; e.Stagger = .9; e.Stunned = true; e.LeapVy = 0; }
                Bus.Emit("enemy:pain", e);
            }
        }
        if (broke) BreakArmor(e, h.Part, d);
        return PartHurt(e, h.Part, hurt, d) || broke;
    }
    /// <summary>A shot in the wing. Losing one brings the enemy down.</summary>
    void HitWing(Enemy e, PartHit h, V3 d, double dmg)
    {
        var f = e.Fly!; int side = h.Wing - 1;
        f.WingHp[side] -= dmg; e.HurtFlash = .15;
        if (!e.Alert) { e.Alert = true; e.LastKnown = (Player.X, Player.Z); }
        Bus.Emit("pellet:flesh", e);
        Particles.Blood(h.Px, h.Py, h.Pz, h.Nx * .65 - d.X * .25, h.Ny * .6 + .32, h.Nz * .65 - d.Z * .25, 3 + (int)Math.Floor(dmg / 2.5), 4.5, 1.8);
        if (f.WingHp[side] > 0 || f.Lost[side]) return;
        f.Lost[side] = true;
        Particles.Blood(h.Px, h.Py, h.Pz, -d.X * .3, .6, -d.Z * .3, 22, 5.5, 2.2);
        Particles.Clots(h.Px, h.Py, h.Pz, h.Nx * .4, .7, h.Nz * .4, 4, 4.5, 1.8);
        Bus.Emit("enemy:wingLost", new WingEvent { E = e, Side = side });
        e.Stagger = Math.Max(e.Stagger, .6);
        if (e.LeapY > 0) e.LeapVy = 0;
    }
    void AddWound(Enemy e, PartHit h, double size, WoundKind kind)
    {
        var wound = new Wound { Part = h.Part, Lx = h.Lx, Ly = h.Ly, Lz = h.Lz, Size = size, Kind = kind };
        e.Wounds.Add(wound);
        Bus.Emit("enemy:wound", new WoundEvent { E = e, W = wound });
    }
    void DamagePart(Enemy e, Part p, double dmg, V3 d) { dmg = Wear(e, p, dmg, out _, out bool broke); if (broke) BreakArmor(e, p, d); PartHurt(e, p, dmg, d); }
    /// <summary>Takes a hit off a body part. Armour lets only a quarter through until it breaks. Returns the damage that reached the body.</summary>
    static double Wear(Enemy e, Part which, double dmg, out bool struck, out bool broke)
    {
        var p = e[which]; struck = p.Armor > 0; broke = false; e.HurtFlash = .15;
        if (struck)
        {
            double had = p.Armor; p.Armor -= dmg; broke = p.Armor <= 0;
            dmg = broke ? had * .35 - p.Armor : dmg * .25;
            if (broke) p.Armor = 0;
        }
        p.Hp -= dmg;
        return dmg;
    }
    /// <summary>A broken plate flies off with a few shards and a shower of sparks.</summary>
    void BreakArmor(Enemy e, Part part, V3 d)
    {
        var c = e.PartCenter(part); double s = e.Def.Scale, speed = 4.8 + Rng.Range(0, 3.6), y = Math.Max(c.Y, e.Y + .25);
        double vx = d.X * speed + Rng.Range(-2.6, 2.6), vy = 3.4 + Rng.Range(0, 3.2) + Math.Max(0, d.Y) * 2.5, vz = d.Z * speed + Rng.Range(-2.6, 2.6);
        Gibs.Spawn(part, e.Def.Type, c.X, y, c.Z, vx, vy, vz, Math.Max(.14, Skeleton.Get(e.Def, part).H.X * s * 1.35), 1, true);
        for (int i = 0; i < (part == Part.Torso ? 3 : 2); i++)
        {
            double x = c.X + Rng.Range(-.15, .15); y = Math.Max(c.Y + Rng.Range(-.1, .15), e.Y + .2); double z = c.Z + Rng.Range(-.15, .15);
            vx = d.X * (speed * .85) + Rng.Range(-4.5, 4.5); vy = 2.8 + Rng.Range(0, 4.2); vz = d.Z * (speed * .85) + Rng.Range(-4.5, 4.5);
            Gibs.Spawn(null, e.Def.Type, x, y, z, vx, vy, vz, Rng.Range(.08, .13) * s, .85, true);
        }
        Particles.Sparks(c.X, c.Y, c.Z, -d.X * .6, .65, -d.Z * .6, 20);
        Hitstop = Math.Max(Hitstop, .024);
        Bus.Emit("enemy:armorBreak", new SeverEvent { E = e, Part = part, At = c });
    }
    /// <summary>What a hit leads to: a torn-off limb, death, or a burst body. True for a telling hit.</summary>
    bool PartHurt(Enemy e, Part which, double dmg, V3 d)
    {
        var part = e[which];
        if (which == Part.Torso)
        {
            if (part.Hp <= -e.Def.GibAt || part.Hp <= 0 && dmg > e.Def.GibAt * 1.5) { GibEnemy(e, d); return true; }
            if (part.Hp <= 0 && e.Alive) { KillEnemy(e, "torso", d); return true; }
            return false;
        }
        if (part.Hp <= 0)
        {
            part.Severed = true;
            SeverPart(e, which, d);
            if (which == Part.Head && e.Alive) KillEnemy(e, "decapitated", d);
            return true;
        }
        return which == Part.Head;
    }

    public void SeverPart(Enemy e, Part part, V3 d, bool keep = false)
    {
        V3 c = e.PartCenter(part), j = e.JointPos(part);
        double speed = 4 + Rng.Range(0, 4);
        if (!keep)
        {
            double vx = d.X * speed + Rng.Range(-2, 2), vy = 3 + Rng.Range(0, 3.5) + Math.Max(0, d.Y) * 3, vz = d.Z * speed + Rng.Range(-2, 2);
            Gibs.Spawn(part, e.Def.Type, c.X, Math.Max(c.Y, e.Y + .2), c.Z, vx, vy, vz, Math.Max(.13, Skeleton.Get(e.Def, part).H.X * e.Def.Scale * 1.4));
        }
        Particles.Blood(j.X, j.Y, j.Z, d.X * .45, .9, d.Z * .45, 28, 6.2, 2.8);
        Particles.Mist(j.X, j.Y, j.Z, d.X * .3, .5, d.Z * .3, 12, 2.8, 1.9);
        Particles.Clots(j.X, j.Y, j.Z, d.X * .5, 1, d.Z * .5, 9, 5.2, 2.4);
        e.Stumps.Add(new Stump { Part = part, T = part == Part.Head ? 5.2 : 4 });
        Hitstop = Math.Max(Hitstop, .032);
        Bus.Emit("enemy:sever", new SeverEvent { E = e, Part = part, At = j });
        if (!e.Alive) return;
        if (part >= Part.LegL) { e.Stagger = e.Legs == 0 ? .7 : .5; e.PainCool = .3; }
        else if (part != Part.Head) e.Stagger = Math.Max(e.Stagger, .25);
        e.AttackKind = null; e.Charging = false;
        if (e.State is not ("idle" or "flee" or "stunned")) e.Set(e.Def.Base);
        if (e.Fly != null && e.LeapY > 0) e.LeapVy = 0; else e.LeapY = 0; // a flyer stays up, or falls by itself
    }

    const double SlumpAt = .15; // share of its body health at which a giant goes down on its knees
    /// <summary>A giant that is almost dead drops to its knees instead of dying, once. Not when its head is gone.</summary>
    bool SlumpInstead(Enemy e)
    {
        if (!e.Alive || e.Slumped || !e.Def.Giant || e.Exec != null || e[Part.Head].Severed) return false;
        Slump(e);
        return true;
    }
    void Slump(Enemy e)
    {
        Crates.DropHeld(e); DropSpike(e, e.Y); if (e.Boss != null) e.Boss.Task = null; e.Slumped = true; e.SlumpT = e.SlumpDrop = 0;
        var t = e[Part.Torso]; t.Hp = Math.Max(1, Math.Min(t.Hp, t.Max * SlumpAt));
        e.AttackKind = null; e.Charging = e.Stunned = false; e.Stagger = 0; e.LeapY = Math.Max(0, e.LeapY); e.LeapVy = Math.Min(0, e.LeapVy);
        LetGoOf(e);
        e.Flinch = .3; e.HurtFlash = .2;
        Bus.Emit("enemy:pain", e); Bus.Emit("enemy:slump", e);
    }

    void KillEnemy(Enemy e, string cause, V3 d)
    {
        if (!e.Alive || cause is not ("impaled" or "burned") && SlumpInstead(e)) return;
        Crates.DropHeld(e); DropSpike(e, e.Y + e.LeapY); if (e.Boss != null) e.Boss.Task = null; e.Alive = e.Charging = false;
        if (e.LeapY < .3) ClearFromWalls(e);
        e.LeapVy = Math.Min(0, e.LeapVy); e.DeathT = 0; e.AttackKind = null;
        e.DeathDir = d.X * -Math.Sin(e.Yaw) + d.Z * -Math.Cos(e.Yaw) < 0 ? 1 : -1;
        bool headless = cause == "decapitated";
        e.State = headless ? "headless" : "dead";
        e.HeadlessT = headless ? .7 + Rng.Range(0, .7) : 0;
        e.StumbleYaw = e.Yaw + Rng.Range(-1.2, 1.2);
        if (Match == null) Player.Kills++;
        AddBloodPool(e.X, e.Y, e.Z, e.Def.BloodPool);
        Bus.Emit("enemy:die", new DieEvent { E = e, Cause = cause });
        if (e.Def.Boss) BossDefeated(e);
    }

    void GibEnemy(Enemy e, V3 d)
    {
        if (e.Gibbed || SlumpInstead(e)) return;
        Crates.DropHeld(e); DropSpike(e, e.Y + e.LeapY); if (e.Boss != null) e.Boss.Task = null; bool wasAlive = e.Alive;
        if (wasAlive) { e.Alive = false; if (Match == null) Player.Kills++; }
        e.Gibbed = e.Removed = true; e.AttackKind = null;
        double s = e.Def.Scale, ex = e.X, ey = e.Y + e.LeapY, ez = e.Z;
        foreach (var part in Skeleton.Parts)
        {
            if (e[part].Severed || part == Part.Torso) continue;
            e[part].Severed = true;
            var c = e.PartCenter(part);
            double vx = d.X * 3 + (c.X - ex) * 6 + Rng.Range(-3, 3), vy = 4 + Rng.Range(0, 5), vz = d.Z * 3 + (c.Z - ez) * 6 + Rng.Range(-3, 3);
            Gibs.Spawn(part, e.Def.Type, c.X, Math.Max(c.Y, ey + .25), c.Z, vx, vy, vz, Math.Max(.13, Skeleton.Get(e.Def, part).H.X * s * 1.4));
        }
        int n = 13 + (int)Math.Floor(s * 5);
        for (int i = 0; i < n; i++)
        {
            double x = ex + Rng.Range(-.35, .35), y = ey + .55 + Rng.Range(0, 1.15), z = ez + Rng.Range(-.35, .35);
            double vx = d.X * 3.2 + Rng.Range(-7.5, 7.5), vy = 3.2 + Rng.Range(0, 8.5), vz = d.Z * 3.2 + Rng.Range(-7.5, 7.5);
            Gibs.Spawn(null, e.Def.Type, x, y, z, vx, vy, vz, Rng.Range(.09, .19) * s, .9);
        }
        Particles.Blood(ex, ey + 1.1, ez, 0, .7, 0, 75, 8.6, 5);
        Particles.Mist(ex, ey + 1.15, ez, 0, .4, 0, 28, 3.6, 2.9);
        Particles.Clots(ex, ey + 1.05, ez, d.X * .35, .85, d.Z * .35, 22, 6.8, 3.8);
        double ground = Level.FloorAtForY(ex, ez, ey + .1, .6);
        for (int i = 0; i < 9; i++) { double x = ex + Rng.Range(-1.9, 1.9), z = ez + Rng.Range(-1.9, 1.9); FloorDecal(x, z, ground, Rng.Range(1.3, 2.8) * s); }
        Hitstop = Math.Max(Hitstop, .052);
        AddBloodPool(ex, ground, ez, 2.75);
        Bus.Emit("enemy:gib", e);
        if (wasAlive) Bus.Emit("enemy:die", new DieEvent { E = e, Cause = "gib" });
        if (wasAlive && e.Def.Boss) BossDefeated(e);
    }

    /// <summary>Blood on the floor, only where there really is floor at that height.</summary>
    void FloorDecal(double x, double z, double refY, double size)
    {
        if (!Level.IsOnRoofAt(x, z, refY + .1) && (Level.IsSolidAt(x, z) || Level.IsPitAt(x, z))) return;
        double fy = Level.FloorAtForY(x, z, refY + .1, .6);
        if (Math.Abs(fy - refY) <= .9) Bus.Emit("blood:splat", new SplatEvent { X = x, Y = fy, Z = z, Size = size });
    }
    /// <summary>On a guest only pools the host has told about appear.</summary>
    public Action<PoolEvent>? Pooled; public void AddPool(PoolEvent v) => AddBloodPool(v.X, v.Y, v.Z, v.Dia);
    void AddBloodPool(double x, double y, double z, double dia)
    {
        Pooled?.Invoke(new PoolEvent { X = x, Y = y, Z = z, Dia = dia });
        if (Level.IsPitAt(x, z)) return;
        var p = new BloodPool { X = x, Y = Level.FloorAtForY(x, z, y, .5), Z = z, Radius = Math.Max(.28, dia * .16), Target = Math.Max(.55, dia * .46) };
        if (BloodPools.Count < 80) BloodPools.Add(p); else { BloodPools[poolCursor] = p; poolCursor = (poolCursor + 1) % 80; }
    }
    void ClearFromWalls(Enemy e)
    {
        double len = 1.35 * e.Def.Scale;
        for (int k = 0; k < 16; k++)
        {
            double a = k % 8 * Math.PI / 4, dx = Math.Cos(a), dz = Math.Sin(a);
            if (Physics.Raycast(e.X, e.Y + e.LeapY + .6, e.Z, dx, 0, dz, len, out var r) && r.Kind == Surface.Wall && r.T < len)
                (e.X, e.Z) = Physics.MoveCircle(e.X, e.Z, -dx * (len - r.T), -dz * (len - r.T), e.Radius, e.Y + e.LeapY, .35, false);
        }
    }

    // ---------- bodies ----------
    void UpdateCorpse(Enemy e, double dt)
    {
        e.DeathT += dt;
        if (e.LeapY > 0)
        {
            e.LeapVy -= 24 * dt; e.LeapY += e.LeapVy * dt;
            if (e.LeapY <= 0) { e.LeapY = e.LeapVy = 0; Bus.Emit("blood:splat", new SplatEvent { X = e.X, Y = e.Y, Z = e.Z, Size = 1.4 }); }
        }
        if (e.State == "headless" && e.DeathT < e.HeadlessT)
        {
            e.Vx += (-Math.Sin(e.StumbleYaw) * 1.6 - e.Vx) * Math.Min(1, 6 * dt);
            e.Vz += (-Math.Cos(e.StumbleYaw) * 1.6 - e.Vz) * Math.Min(1, 6 * dt);
            AI.StepBody(e, dt);
            e.Yaw += Math.Sin(e.DeathT * 9) * dt * 2.5;
            return;
        }
        EnemyAI.Damp(e, dt);
        AI.StepBody(e, dt);
        e.SpeedNow *= .5;
        e.Pitch += ((e.Legs == 0 ? -1.56 : e.DeathDir * 1.56) - e.Pitch) * Math.Min(1, 7.5 * dt);
    }
    void UpdateStumps(Enemy e, double dt)
    {
        if (e.Gibbed || e.Removed) return;
        double ratio = e[Part.Torso].Hp / e[Part.Torso].Max;
        bool clipped = e.Fly is { Clipped: true };
        if (e.Alive && (ratio < .55 || clipped) && (e.BleedT -= dt) <= 0)
        {
            double sev = Math.Max(clipped ? .5 : 0, (.55 - ratio) / .55);
            e.BleedT = .42 - .22 * sev + Rng.Range(0, .2);
            var c = e.PartCenter(Part.Torso);
            double bx = c.X + (Rng.Next() - .5) * .28, bz = c.Z + (Rng.Next() - .5) * .28;
            Particles.Blood(bx, c.Y - .15, bz, 0, -.3, 0, 1, 1.3, 1.1);
            if (e.SpeedNow > .4 && e.LeapY < .4 && Rng.Next() < .45)
            {
                double x = e.X + (Rng.Next() - .5) * .35, z = e.Z + (Rng.Next() - .5) * .35;
                Bus.Emit("blood:splat", new SplatEvent { X = x, Y = e.Y, Z = z, Size = .32 + sev * .24 });
            }
        }
        for (int i = e.Stumps.Count - 1; i >= 0; i--)
        {
            var s = e.Stumps[i]; bool head = s.Part == Part.Head;
            s.T -= dt; s.Next -= dt;
            if (s.Next <= 0)
            {
                s.Next = .05;
                var p = e.JointPos(s.Part);
                double pulse = Math.Pow(Math.Max(0, Math.Sin(s.T * 14)), 2), press = Math.Min(1, s.T / 3.5) * (.45 + .95 * pulse);
                Particles.Blood(p.X, p.Y, p.Z, 0, (head ? 1.25 : .65) * (.7 + .7 * pulse), 0, pulse > .65 ? 3 : 1, (head ? 4.4 : 2.8) * press, 1.4);
                if (pulse > .75) Particles.Mist(p.X, p.Y, p.Z, 0, .45, 0, 1, 1.4, .85);
            }
            if (s.T <= 0) e.Stumps.RemoveAt(i);
        }
    }
    /// <summary>Bodies that end up in a blood pit are run through by the nearest spike and stay there, bleeding.</summary>
    void SpikeImpales(double dt)
    {
        foreach (var e in Enemies)
        {
            if (e.ImpaledOn is { } on)
            {
                e.X = on.X; e.Z = on.Z; e.Y = on.Y - on.Drop; e.Vx = e.Vz = e.LeapY = e.LeapVy = 0; e.Pitch = -1.45; e.ImpaleT += dt;
                ImpaleBleed(e, e.X, on.Y, e.Z, dt);
                continue;
            }
            var pool = Level.BloodPoolAt(e.X, e.Z);
            if (pool == null || !Level.IsPitAt(e.X, e.Z) || e.Y + e.LeapY > pool.Y + 1.1) continue;
            PitSpike? best = null; double bd = 1.6;
            foreach (var s in Level.PitSpikes) { double dd = M.Hypot(s.X - e.X, s.Z - e.Z); if (dd < bd) { bd = dd; best = s; } }
            if (best == null) continue;
            double l = M.Hypot(best.Tx, 1, best.Tz), tx = best.X + best.Tx / l * best.H, ty = best.Y0 + best.H / l, tz = best.Z + best.Tz / l * best.H;
            e.ImpaledOn = (tx, ty, tz, .55 * e.Def.Scale); e.ImpaleT = 0; e.Flung = false;
            if (e.Harpooned) { e.Harpooned = false; LetGoOf(e); }
            KillEnemy(e, "impaled", default);
            Particles.Blood(tx, ty + .3, tz, 0, 3, 0, 30, 4, 2);
            Particles.Mist(tx, ty + .4, tz, 0, 1, 0, 6, 2, 1.4);
            Bus.Emit("enemy:splat", e);
            Hitstop = Math.Max(Hitstop, .06);
        }
    }

    /// <summary>1 = normal look speed, down to half when the cross is on or near a living enemy you can see (controller only).</summary>
    public double AimFriction()
    {
        var p = Player; if (!p.Alive || Dead) return 1;
        double cp = Math.Cos(p.Pitch), fx = -Math.Sin(p.Yaw) * cp, fy = Math.Sin(p.Pitch), fz = -Math.Cos(p.Yaw) * cp, ey = p.EyeY, best = 1;
        foreach (var e in Enemies)
        {
            if (!e.Alive || e.Removed) continue;
            double my = e.Y + e.LeapY + 1.05 * e.Def.Scale, tx = e.X - p.X, ty = my - ey, tz = e.Z - p.Z, d = Math.Sqrt(tx * tx + ty * ty + tz * tz);
            if (d < 1.5 || d > 38) continue;
            double dot = (tx * fx + ty * fy + tz * fz) / d; if (dot < .9) continue;
            double ang = Math.Acos(Math.Min(1, dot)), cone = Math.Max(.052, Math.Atan2(e.Radius + .35, d));
            if (ang > cone || !Physics.HasLOS(p.X, ey, p.Z, e.X, my, e.Z)) continue;
            best = Math.Min(best, .5 + .5 * (ang / cone));
        }
        if (Match != null) foreach (var s in Seats)
        {
            var o = s.P; if (s == Me || !o.Alive) continue; double my = o.Y + L(1.24, .42, o.Crawl), tx = o.X - p.X, ty = my - ey, tz = o.Z - p.Z, d = M.Hypot(tx, ty, tz); if (d < 1.5 || d > 38) continue;
            bool aiming = Hook.Phase == Harpoon.Phases.Aiming; double dot = (tx * fx + ty * fy + tz * fz) / d, ang = Math.Acos(Math.Min(1, dot)), cone = Math.Max(aiming ? .07 : .052, Math.Atan2(.52, d)), least = aiming ? .42 : .55;
            if (dot >= .9 && ang <= cone && Physics.HasLOS(p.X, ey, p.Z, o.X, my, o.Z)) best = Math.Min(best, least + (1 - least) * ang / cone);
        }
        return best;
    }
    /// <summary>Hurts the player the enemies are after, or whoever's turn it is.</summary>
    public void HurtPlayer(double dmg, double sx, double sz, double knock, string kind = "melee") => As(prey, () => Hurt(dmg, sx, sz, knock, kind));
    void Hurt(double dmg, double sx, double sz, double knock, string kind, Seat? by = null)
    {
        if (!Player.Alive || Dead || Won || Scene != null || Exec != null) return;
        if (Player.Protect > 0 && kind is not ("fire" or "acid" or "drown" or "pitfall")) return;
        double dx = Player.X - sx, dz = Player.Z - sz, dist = M.Hypot(dx, dz);
        if (dist == 0) dist = 1;
        double rel = M.AngleDiff(Player.Yaw, M.YawToward(sx - Player.X, sz - Player.Z));
        if (!InfHealth || Match != null) Player.Health -= dmg; Player.HurtFlash = .24;
        Player.Vx += dx / dist * knock; Player.Vz += dz / dist * knock;
        Player.KickPitch += .04 + dmg * .002; Player.KickRoll += (Rng.Next() - .5) * .12;
        Bus.Emit("player:hurt", new HurtEvent { Dmg = dmg, Rel = rel, Kind = kind });
        if (Player.Health > 0) return;
        Player.Health = 0; Player.BurnT = 0; Player.Alive = false; Player.WingFlying = false;
        if (Match != null) { Eliminated(Me, by); return; }
        if (AnyAlive) { Me.RespawnT = RespawnTime; Tell($"Player {Me.Id + 1} down! Respawning in 5s..."); return; }
        Dead = true; Bus.Emit("player:die");
    }
}
