using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>Words that are sent as a number. The host adds to the list as new ones turn up.</summary>
public sealed class Words
{
    public readonly List<string> List = new(); readonly Dictionary<string, int> index = new(); public Action<int, string>? Added;
    public int Of(string? s) { if (s == null) return 0; if (index.TryGetValue(s, out int i)) return i; List.Add(s); index[s] = List.Count; Added?.Invoke(List.Count, s); return List.Count; }
    public string? At(int i) => i > 0 && i <= List.Count ? List[i - 1] : null;
    public void Learn(int i, string s) { while (List.Count < i) List.Add(""); List[i - 1] = s; index[s] = i; }
}

/// <summary>Goes through the numbers of one thing in the game, always in the same order. The same list is used to look them up on the host (Take), to write them into a guest's game (Put),
/// and there to slide smoothly towards the newest ones in between (Glide).</summary>
public sealed class Talk
{
    public enum Does { Take, Put, Glide }
    const int None = int.MinValue; Does mode; int[] v = new int[128]; double[] goal = null!; int i; double dt; readonly Words words; public Talk(Words w) => words = w;
    public bool Put => mode == Does.Put; public bool Taking => mode == Does.Take; /// <summary>Go there at once instead of sliding.</summary>
    public bool Jump;
    public void StartTake() { mode = Does.Take; i = 0; }
    public int[] Taken(int[]? was) { var now = v.AsSpan(0, i); return was != null && now.SequenceEqual(was) ? was : now.ToArray(); }
    public void StartPut(int[] from, double[] g, bool first) { mode = Does.Put; from.CopyTo(v, 0); Array.Clear(v, from.Length, v.Length - from.Length); goal = g; i = 0; Jump = first; }
    public void StartGlide(double[] g, double d) { mode = Does.Glide; goal = g; dt = d; i = 0; }

    static int Q(double x, double per) => double.IsFinite(x) ? (int)Math.Clamp(Math.Round(x * per), -2e9, 2e9) : None; static double D(int q, double per) => q == None ? double.NaN : q / per;
    /// <summary>A number that simply takes its new value. per = steps in 1.</summary>
    public void Num(ref double x, double per) { if (mode == Does.Take) v[i++] = Q(x, per); else if (Put) x = D(v[i++], per); else i++; }
    /// <summary>A number that slides, k = how fast. Bigger jumps than far are made at once.</summary>
    public void Soft(ref double x, double per, double k = 14, double far = 6)
    {
        if (mode == Does.Take) { v[i++] = Q(x, per); return; }
        if (Put) { double to = goal[i] = D(v[i++], per); if (Jump || !(Math.Abs(to - x) <= far)) x = to; return; }
        double g = goal[i++]; x += (g - x) * Math.Min(1, dt * k);
    }
    /// <summary>A clock: slides forward, but starts again at once.</summary>
    public void Clock(ref double x, double per) { if (Put && D(v[i], per) < x - .02) x = D(v[i], per); Soft(ref x, per, 22, .6); }
    /// <summary>An angle: slides the short way round.</summary>
    public void Turn(ref double x, double k = 16)
    {
        if (mode == Does.Take) { double a = x % (Math.PI * 2); v[i++] = Q(a, 1000); return; }
        if (Put) { double to = goal[i] = D(v[i++], 1000); if (Jump) x = to; return; }
        double g = goal[i++]; x += M.AngleDiff(x, g) * Math.Min(1, dt * k);
    }
    /// <summary>Something that flies on by itself: only nudged.</summary>
    public void Nudge(ref double x, double per) { if (mode == Does.Take) v[i++] = Q(x, per); else if (Put) { double to = D(v[i++], per); x = Jump || Math.Abs(to - x) > 3 ? to : x + (to - x) * .35; } else i++; }
    public void Int(ref int x) { if (mode == Does.Take) v[i++] = x; else if (Put) x = v[i++]; else i++; }
    public void Bit(ref bool x) { if (mode == Does.Take) v[i++] = x ? 1 : 0; else if (Put) x = v[i++] != 0; else i++; }
    public void Word(ref string? x) { if (mode == Does.Take) v[i++] = words.Of(x); else if (Put) x = words.At(v[i++]); else i++; }
}

/// <summary>How everything in the world stands at one moment: for each thing its row of numbers.</summary>
public sealed class Picture { public readonly Dictionary<int, int[]> Rows = new(); public uint N; public int Words; public static readonly Picture Empty = new(); }

/// <summary>Takes pictures of the host's world, packs only what changed since a picture the guest already has, and brings a guest's world in line with them.</summary>
public sealed class Sync
{
    enum Of { World, Stage, Seat, Foe, Shot, Wave, Crate, Spike }
    readonly World w; readonly Talk t; public readonly Words Words = new(); public readonly Dictionary<int, Enemy> Foes = new(); /// <summary>Before anything happened: both sides know this one, because the same number builds the same world.</summary>
    public readonly Picture First; readonly Dictionary<int, int[]> shown = new(); readonly Dictionary<int, double[]> goals = new();
    static int Key(Of k, int id) => (int)k << 24 | id;

    public Sync(World world) { w = world; t = new Talk(Words); foreach (var e in w.Enemies) Foes[e.Id] = e; First = Take(null); foreach (var (k, row) in First.Rows) shown[k] = row; }
    /// <summary>To check that both PCs really built the same world.</summary>
    public uint Sum() { uint h = 2166136261; foreach (var (k, row) in First.Rows) { h = (h ^ (uint)k) * 16777619; foreach (int n in row) h = (h ^ (uint)n) * 16777619; } return h; }

    // ---------- what belongs to each thing ----------
    void Say(Of kind, int id)
    {
        switch (kind)
        {
            case Of.World: SayWorld(); break; case Of.Stage: SayStage(w.Level.Stages[id]); break; case Of.Seat: SaySeat(w.Seats[id]); break; case Of.Foe: SayFoe(Foes[id]); break;
            case Of.Shot: SayShot(w.Shots.List.Find(p => p.Id == id)!); break; case Of.Wave: SayWave(w.Shots.Waves.Find(s => s.Id == id)!); break; case Of.Crate: SayCrate(w.Crates.List.Find(c => c.Id == id)!); break; case Of.Spike: SaySpike(w.Spikes[id]); break;
        }
    }
    void SayWorld()
    {
        int lv = w.Level.Index; t.Int(ref lv); if (t.Put && lv != w.Level.Index && lv is >= 1 and <= 5) { w.Level.Index = lv; w.Bus.Emit("level:enter"); }
        t.Num(ref w.Clock, 10); t.Bit(ref w.MatchOver); string? end = w.MatchEnd; t.Word(ref end); w.MatchEnd = end ?? ""; t.Bit(ref w.Won); t.Bit(ref w.Dead); t.Bit(ref w.InfSlow);
        bool scene = w.Scene != null; t.Bit(ref scene); if (t.Put) { if (!scene) w.Scene = null; else w.Scene ??= new HellDrag { Who = w.You }; }
        var c = w.Scene ?? new HellDrag(); t.Soft(ref c.Red, 100, 25); t.Soft(ref c.Fade, 100, 25); t.Num(ref c.Shake, 100); t.Bit(ref c.Landed);
    }
    void SayStage(Stage s) { t.Bit(ref s.KeyTaken); t.Bit(ref s.Gate.Unlocked); t.Soft(ref s.Gate.Open, 200, 18); }
    void Who(ref Enemy? e) { int id = e?.Id ?? 0; t.Int(ref id); if (t.Put) e = Foes.GetValueOrDefault(id); }
    void Rock(ref Stalactite? s) { int n = s == null ? 0 : w.Spikes.IndexOf(s) + 1; t.Int(ref n); if (t.Put) s = n > 0 && n <= w.Spikes.Count ? w.Spikes[n - 1] : null; }
    void Held(ref Carried? c)
    {
        int part = c == null ? 0 : 1 + (int)c.Part; string? type = c?.Type; double seed = c?.Seed ?? 0, dmg = c?.Dmg ?? 0; var rock = c?.Spike; t.Int(ref part); t.Word(ref type); t.Num(ref seed, 1000); t.Num(ref dmg, 100); Rock(ref rock); if (!t.Put) return;
        if (part == 0) c = null; else if (c == null || c.Part != (Part)(part - 1) || c.Seed != seed || c.Spike != rock) c = new Carried { Part = (Part)(part - 1), Type = type ?? "", Seed = seed, Dmg = dmg, Spike = rock }; // another one: drawn anew
    }
    void SaySeat(Seat s)
    {
        var p = s.P; var h = s.Hook; bool mine = w.Guest && s == w.You && !t.Taking; var n = w.Twin; bool jump = t.Jump; double none = 0; bool no = false; int nil = 0;
        // your own body is only compared with what the host says
        int done = (int)(s.Hands?.Done ?? 0), epoch = s.Hands?.Epoch ?? 0; t.Int(ref done); t.Int(ref epoch);
        if (mine)
        {
            t.Jump = true; t.Soft(ref n.X, 1000); t.Soft(ref n.Y, 1000); t.Soft(ref n.Z, 1000); t.Num(ref n.Vx, 100); t.Num(ref n.Vy, 100); t.Num(ref n.Vz, 100); t.Turn(ref n.Yaw); t.Num(ref n.Pitch, 10000); t.Jump = jump;
            t.Int(ref n.Shells); t.Num(ref n.WingEnergy, 10); t.Bit(ref no); t.Num(ref none, 100); t.Num(ref none, 100); t.Num(ref none, 100); t.Bit(ref no); t.Num(ref none, 100); t.Num(ref none, 100); t.Num(ref none, 100); t.Int(ref nil); t.Num(ref none, 100); t.Num(ref none, 100);
            if (t.Put) { n.Done = (uint)done; n.Epoch = epoch; n.Fresh = true; }
        }
        else
        {
            t.Soft(ref p.X, 1000, 16, 2.8); t.Soft(ref p.Y, 1000, 16, 2.8); t.Soft(ref p.Z, 1000, 16, 2.8); t.Num(ref p.Vx, 100); t.Num(ref p.Vy, 100); t.Num(ref p.Vz, 100); t.Turn(ref p.Yaw, 18); t.Soft(ref p.Pitch, 10000, 20);
            t.Int(ref p.Shells); t.Num(ref p.WingEnergy, 10); t.Bit(ref p.WingFlying); t.Clock(ref p.WingFlapPhase, 100); t.Soft(ref p.WingUnfurl, 100); t.Clock(ref p.BobPhase, 100); t.Bit(ref p.OnGround); t.Num(ref s.Scale, 100); t.Num(ref s.Slow, 100); t.Soft(ref s.Bubble, 100, 18);
            int gun = (int)s.Gun.Phase; t.Int(ref gun); if (t.Put) s.Gun.Phase = (Shotgun.Phases)gun; t.Clock(ref s.Gun.T, 100); t.Clock(ref s.Blade.T, 100);
        }
        t.Bit(ref s.Away); bool lives = p.Alive; t.Bit(ref lives); if (t.Put && lives != p.Alive) { p.Alive = lives; if (lives) { p.DeathT = 0; p.Moved(); if (mine) { s.Gun.Phase = Shotgun.Phases.Ready; s.Gun.T = 0; s.Blade.T = -1; } } }
        t.Num(ref p.Health, 10); t.Num(ref p.BurnT, 20); t.Num(ref p.BurnMax, 20); t.Num(ref p.Protect, 20); t.Bit(ref p.InfFly); t.Int(ref p.Kills); t.Int(ref p.Deaths); t.Int(ref p.LimbsTaken); t.Num(ref s.RespawnT, 20); t.Num(ref s.Focus, 50); if (mine) t.Num(ref none, 50); else t.Clock(ref p.DeathT, 50);
        t.Bit(ref p.Gone[2]); t.Bit(ref p.Gone[3]); t.Bit(ref p.Gone[4]); t.Bit(ref p.Gone[5]); if (mine) t.Num(ref none, 50); else t.Soft(ref p.Crawl, 50);
        // the finisher going on
        var foe = s.Exec?.E; string? kind = s.Exec?.Kind; double at = s.Exec?.T ?? 0; Who(ref foe); t.Word(ref kind); t.Clock(ref at, 200); t.Soft(ref p.ExecRoll, 500, 20); t.Soft(ref p.ExecPush, 500, 20);
        if (t.Put && (foe == null || kind == null)) { s.Exec = null; p.ExecRoll = p.ExecPush = 0; }
        else if (t.Put && (s.Exec == null || s.Exec.E != foe)) { var (dur, hits) = Finisher.Timing(kind!); s.Exec = new Finisher { E = foe!, Kind = kind!, Dur = dur, Hits = hits }; }
        if (s.Exec != null) s.Exec.T = at;
        // the harpoon
        int phase = (int)h.Phase; t.Int(ref phase); if (t.Put) { t.Jump = jump || h.Phase is Harpoon.Phases.Idle or Harpoon.Phases.Aiming; h.Phase = (Harpoon.Phases)phase; }
        t.Soft(ref h.X, 100, 30, 9); t.Soft(ref h.Y, 100, 30, 9); t.Soft(ref h.Z, 100, 30, 9); t.Soft(ref h.Dx, 500, 30); t.Soft(ref h.Dy, 500, 30); t.Soft(ref h.Dz, 500, 30); t.Jump = jump;
        t.Num(ref h.Cooldown, 50); t.Num(ref h.CooldownMax, 50); t.Num(ref h.Recoil, 50); t.Soft(ref h.ReelSpin, 20, 25, 20); t.Bit(ref h.FlingHold); t.Bit(ref h.Reeling); t.Num(ref h.Vx, 5); t.Num(ref h.Vz, 5); Held(ref h.Carry); Held(ref h.Thrown); Who(ref h.Target);
    }
    void SayFoe(Enemy e)
    {
        t.Soft(ref e.X, 100); t.Soft(ref e.Y, 100); t.Soft(ref e.Z, 100); t.Soft(ref e.LeapY, 100, 18); t.Turn(ref e.Yaw); t.Turn(ref e.Pitch, 20); t.Turn(ref e.FlungRoll, 20); t.Num(ref e.Vx, 20); t.Num(ref e.Vz, 20); t.Num(ref e.LeapVy, 10); t.Soft(ref e.SpeedNow, 50); t.Clock(ref e.WalkPhase, 100);
        t.Bit(ref e.Alive); t.Bit(ref e.Alert); t.Bit(ref e.SeesPlayer); t.Bit(ref e.Harpooned); t.Bit(ref e.Flung); t.Bit(ref e.Stunned); t.Bit(ref e.Slumped); t.Bit(ref e.Charging); t.Int(ref e.DeathDir);
        string? state = e.State, act = e.AttackKind; t.Word(ref state); e.State = state ?? "idle"; bool jump = t.Jump; t.Word(ref act); if (t.Put && act != e.AttackKind) { e.AttackKind = act; t.Jump = true; } t.Clock(ref e.AttackT, 200); t.Jump = jump; t.Soft(ref e.ThrowArm, 100, 20);
        t.Num(ref e.Flinch, 50); t.Num(ref e.HurtFlash, 50); t.Num(ref e.Stagger, 10); t.Num(ref e.ParriedT, 10); t.Num(ref e.HarpoonedT, 10); t.Num(ref e.HeadlessT, 50); t.Clock(ref e.DeathT, 50); t.Soft(ref e.SlumpDrop, 100); t.Clock(ref e.LavaT, 50); t.Num(ref e.LavaY, 100); t.Clock(ref e.AcidT, 50); t.Num(ref e.AcidY, 100);
        foreach (var q in Skeleton.Parts)
        {
            var part = e[q]; bool off = part.Severed; double armor = part.Armor; t.Num(ref part.Hp, 1); t.Num(ref armor, 1); t.Bit(ref off); if (!t.Put) continue;
            if (part.Armor > 0 && armor <= 0) { part.Armor = 0; w.Bus.Emit("enemy:armorBreak", new SeverEvent { E = e, Part = q, At = e.PartCenter(q) }); } part.Armor = armor;
            if (off && !part.Severed) { part.Severed = true; w.Bus.Emit("enemy:sever", new SeverEvent { E = e, Part = q, At = e.JointPos(q) }); }
        }
        if (e.Fly is { } f) { t.Clock(ref f.FlapPhase, 100); for (int k = 0; k < 2; k++) { bool lost = f.Lost[k]; t.Bit(ref lost); if (t.Put && lost && !f.Lost[k]) { f.Lost[k] = true; w.Bus.Emit("enemy:wingLost", new WingEvent { E = e, Side = k }); } } }
        if (e.Boss is { } b) t.Clock(ref b.Flap, 100);
        var x = e.Exec; string? kind = x?.Kind; t.Word(ref kind); if (t.Put) { if (kind == null) e.Exec = x = null; else if (x == null || x.Kind != kind) e.Exec = x = new ExecState { Kind = kind }; }
        x ??= new ExecState(); t.Clock(ref x.T, 200); t.Clock(ref x.Sec, 200); t.Num(ref x.HitSec, 200); t.Int(ref x.LastHit); t.Int(ref x.Hits); Rock(ref e.Pinned);
        var on = e.ImpaledOn ?? (0, 0, 0, 0); bool staked = e.ImpaledOn != null; t.Bit(ref staked); t.Num(ref on.X, 100); t.Num(ref on.Y, 100); t.Num(ref on.Z, 100); t.Num(ref on.Drop, 100); if (t.Put) e.ImpaledOn = staked ? on : null;
    }
    void SayShot(Projectile p) { t.Nudge(ref p.X, 100); t.Nudge(ref p.Y, 100); t.Nudge(ref p.Z, 100); t.Num(ref p.Vx, 50); t.Num(ref p.Vy, 50); t.Num(ref p.Vz, 50); t.Num(ref p.Gravity, 10); t.Num(ref p.Life, 20); string? kind = p.Kind; t.Word(ref kind); p.Kind = kind ?? ""; Rock(ref p.Spike); }
    void SayWave(Shockwave s) { t.Num(ref s.X, 100); t.Num(ref s.Y, 100); t.Num(ref s.Z, 100); t.Nudge(ref s.Radius, 50); t.Num(ref s.Max, 50); t.Num(ref s.Speed, 50); t.Bit(ref s.Crimson); }
    void SayCrate(Crate c) { t.Bit(ref c.Barrel); t.Bit(ref c.Harpooned); Who(ref c.Held); t.Soft(ref c.X, 100, 20); t.Soft(ref c.Y, 100, 20); t.Soft(ref c.Z, 100, 20); t.Soft(ref c.Rot, 100, 20, 20); t.Soft(ref c.Tilt, 100, 20, 20); t.Num(ref c.HitFlash, 50); }
    void SaySpike(Stalactite s)
    {
        int state = (int)s.State; t.Int(ref state); bool jump = t.Jump; if (t.Put && state != (int)s.State) { s.State = (Stalactite.Is)state; t.Jump = true; }
        t.Num(ref s.X, 100); t.Num(ref s.Z, 100); t.Num(ref s.Top, 100); t.Soft(ref s.Dy, 100, 25, 60); t.Num(ref s.Fy, 100); t.Soft(ref s.Tip.X, 100, 25, 9); t.Soft(ref s.Tip.Y, 100, 25, 9); t.Soft(ref s.Tip.Z, 100, 25, 9); t.Num(ref s.Dir.X, 500); t.Num(ref s.Dir.Y, 500); t.Num(ref s.Dir.Z, 500); t.Bit(ref s.InGround); Who(ref s.Body); Who(ref s.Holder); t.Jump = jump;
    }

    // ---------- on the host ----------
    public Picture Take(Picture? last)
    {
        var now = new Picture { N = (last?.N ?? 0) + 1 };
        void Row(Of k, int id) { int key = Key(k, id); t.StartTake(); Say(k, id); now.Rows[key] = t.Taken(last?.Rows.GetValueOrDefault(key)); }
        Row(Of.World, 0); for (int n = 1; n <= 5; n++) Row(Of.Stage, n); foreach (var s in w.Seats) Row(Of.Seat, s.Id);
        foreach (var e in w.Enemies) { Foes.TryAdd(e.Id, e); int head = Key(Of.Foe, e.Id); t.StartTake(); string? type = e.Def.Type; t.Word(ref type); t.Bit(ref e.Actor); SayFoe(e); now.Rows[head] = t.Taken(last?.Rows.GetValueOrDefault(head)); }
        foreach (var p in w.Shots.List) Row(Of.Shot, p.Id); foreach (var s in w.Shots.Waves) Row(Of.Wave, s.Id); foreach (var c in w.Crates.List) Row(Of.Crate, c.Id); for (int n = 0; n < w.Spikes.Count; n++) Row(Of.Spike, n);
        now.Words = Words.List.Count; return now;
    }
    /// <summary>Where the enemies and the other players stood in an older picture: moves them there for the length of a shot, and back.</summary>
    public void Rewind(Picture then, Seat shooter, Action act)
    {
        var moved = new List<(Enemy E, double X, double Y, double Z, double Yaw, double Leap)>(); var others = new List<(Player P, double X, double Y, double Z)>();
        foreach (var e in w.Enemies) if (e.Alive && then.Rows.TryGetValue(Key(Of.Foe, e.Id), out var r)) { double x = r[2] / 100.0, y = r[3] / 100.0, z = r[4] / 100.0; if (M.Hypot(x - e.X, z - e.Z) > 4) continue; moved.Add((e, x - e.X, y - e.Y, z - e.Z, M.AngleDiff(e.Yaw, r[6] / 1000.0), r[5] / 100.0 - e.LeapY)); }
        foreach (var s in w.Seats) if (s != shooter && s.P.Alive && then.Rows.TryGetValue(Key(Of.Seat, s.Id), out var r)) { double x = r[2] / 1000.0, y = r[3] / 1000.0, z = r[4] / 1000.0; if (M.Hypot(x - s.P.X, z - s.P.Z) <= 4) others.Add((s.P, x - s.P.X, y - s.P.Y, z - s.P.Z)); }
        foreach (var m in moved) { m.E.X += m.X; m.E.Y += m.Y; m.E.Z += m.Z; m.E.Yaw += m.Yaw; m.E.LeapY += m.Leap; } foreach (var o in others) { o.P.X += o.X; o.P.Y += o.Y; o.P.Z += o.Z; }
        act();
        foreach (var m in moved) { m.E.X -= m.X; m.E.Y -= m.Y; m.E.Z -= m.Z; m.E.Yaw -= m.Yaw; m.E.LeapY = m.E.LeapY == 0 ? 0 : m.E.LeapY - m.Leap; } foreach (var o in others) { o.P.X -= o.X; o.P.Y -= o.Y; o.P.Z -= o.Z; }
    }

    // ---------- packing ----------
    public static void Write(Pack p, Picture had, Picture now)
    {
        var changed = new List<int>(); var gone = new List<int>(); foreach (var (k, row) in now.Rows) if (had.Rows.GetValueOrDefault(k) != row) changed.Add(k); foreach (var k in had.Rows.Keys) if (!now.Rows.ContainsKey(k)) gone.Add(k);
        int prev = 0; p.Var((uint)gone.Count); foreach (int k in gone) { p.Int(k - prev); prev = k; }
        prev = 0; p.Var((uint)changed.Count); Span<byte> bits = stackalloc byte[32];
        foreach (int k in changed)
        {
            var row = now.Rows[k]; var old = had.Rows.GetValueOrDefault(k); bool from = old != null && old.Length == row.Length; p.Int(k - prev); prev = k; p.Var((uint)(from ? 0 : row.Length));
            // which numbers changed: one bit each, bytes without any are left out
            uint some = 0; bits.Clear(); for (int i = 0; i < row.Length; i++) if (row[i] != (from ? old![i] : 0)) { bits[i >> 3] |= (byte)(1 << (i & 7)); some |= 1u << (i >> 3); }
            p.Var(some); for (int b = 0; b < 32; b++) if (bits[b] != 0) p.U8(bits[b]);
            for (int i = 0; i < row.Length; i++) if ((bits[i >> 3] >> (i & 7) & 1) != 0) p.Int(unchecked(row[i] - (from ? old![i] : 0)));
        }
    }
    public static Picture Read(ref Unpack r, Picture had)
    {
        var now = new Picture(); foreach (var (k, row) in had.Rows) now.Rows[k] = row; int n = (int)r.Var(), key = 0; if (n > 10000) throw new FormatException(); for (int i = 0; i < n; i++) now.Rows.Remove(key += r.Int());
        n = (int)r.Var(); key = 0; if (n > 10000) throw new FormatException(); Span<byte> bits = stackalloc byte[32];
        for (int i = 0; i < n; i++)
        {
            key += r.Int(); int len = (int)r.Var(); if (len > 120) throw new FormatException(); int[] row; if (len > 0) row = new int[len]; else row = had.Rows.TryGetValue(key, out var old) ? (int[])old.Clone() : throw new FormatException("unknown row");
            uint some = r.Var(); for (int b = 0; b < 32; b++) bits[b] = (some >> b & 1) != 0 ? r.U8() : (byte)0;
            for (int j = 0; j < 256; j++) if ((bits[j >> 3] >> (j & 7) & 1) != 0) { int d = r.Int(); if (j >= row.Length) throw new FormatException(); row[j] = unchecked(row[j] + d); }
            now.Rows[key] = row;
        }
        return now;
    }

    // ---------- on a guest ----------
    /// <summary>Makes this world look like the picture.</summary>
    public void Show(Picture now)
    {
        foreach (var k in shown.Keys) if (!now.Rows.ContainsKey(k)) Drop((Of)(k >> 24), k & 0xffffff);
        // new things first: others may point at them
        foreach (var (k, row) in now.Rows) if (!shown.ContainsKey(k)) Make((Of)(k >> 24), k & 0xffffff, row);
        foreach (var (k, row) in now.Rows)
        {
            var kind = (Of)(k >> 24); shown.TryGetValue(k, out var was); if (was == row && kind != Of.Seat) continue;
            bool first = !goals.TryGetValue(k, out var g) || g.Length != row.Length; if (first) goals[k] = g = new double[row.Length]; t.StartPut(row, g!, first); shown[k] = row; Head(kind); Say(kind, k & 0xffffff);
        }
        foreach (var k in new List<int>(shown.Keys)) if (!now.Rows.ContainsKey(k)) { shown.Remove(k); goals.Remove(k); }
    }
    void Head(Of kind) { if (kind != Of.Foe) return; string? type = null; bool actor = false; t.Word(ref type); t.Bit(ref actor); }
    void Make(Of kind, int id, int[] row)
    {
        switch (kind)
        {
            case Of.Foe: if (Foes.TryGetValue(id, out var old)) { if (!w.Enemies.Contains(old)) w.Enemies.Add(old); return; } if (!EnemyDef.All.TryGetValue(Words.At(row[0]) ?? "", out var def)) throw new FormatException(); var e = new Enemy(id, def, row[2] / 100.0, row[4] / 100.0, row[6] / 1000.0) { Y = row[3] / 100.0, Actor = row[1] != 0 }; w.AI.Init(e); Foes[id] = e; w.Enemies.Add(e); w.Bus.Emit("enemy:spawn", e); break;
            case Of.Shot: { var p = new Projectile { Id = id }; w.Shots.List.Add(p); Fill(); w.Bus.Emit("projectile:spawn", p); break; }
            case Of.Wave: { var s = new Shockwave { Id = id }; w.Shots.Waves.Add(s); Fill(); w.Bus.Emit("shockwave:spawn", s); break; }
            case Of.Crate: w.Crates.List.Add(new Crate { Id = id }); break;
        }
        void Fill() { t.StartPut(row, new double[row.Length], true); Say(kind, id); }
    }
    void Drop(Of kind, int id)
    {
        switch (kind)
        {
            case Of.Foe: if (Foes.TryGetValue(id, out var e)) { e.Removed = true; e.Alive = false; w.Enemies.Remove(e); } break;
            case Of.Shot: { int i = w.Shots.List.FindIndex(p => p.Id == id); if (i >= 0) w.Shots.Remove(i); break; }
            case Of.Wave: { int i = w.Shots.Waves.FindIndex(s => s.Id == id); if (i >= 0) { var s = w.Shots.Waves[i]; w.Shots.Waves.RemoveAt(i); w.Bus.Emit("shockwave:remove", s); } break; }
            case Of.Crate: { var c = w.Crates.List.Find(q => q.Id == id); if (c != null) w.Crates.Remove(c); break; }
        }
    }
    /// <summary>Between two pictures everything slides on.</summary>
    public void Glide(double dt) { foreach (var (k, g) in goals) { var kind = (Of)(k >> 24); if (kind is Of.Shot or Of.Wave) continue; t.StartGlide(g, dt); Head(kind); Say(kind, k & 0xffffff); } }
}
