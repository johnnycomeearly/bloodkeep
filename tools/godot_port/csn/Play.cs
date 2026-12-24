using System; using System.Collections.Generic; using System.Linq; using System.Net; using System.Threading; using Bloodkeep;
/// play <level> <versus 0/1> <seconds> <lag> <loss> [bots] : a host and a guest in one program, over a bad line; both play by themselves.
static class Play
{
    const double Step = 1 / 120.0; static readonly bool NoSlow = Environment.GetEnvironmentVariable("NOSLOW") != null, NoMove = Environment.GetEnvironmentVariable("NOMOVE") != null, Apart = Environment.GetEnvironmentVariable("APART") != null;
    sealed class Side { public Online O = null!; public World? W; public double Acc; public Dictionary<string, int> Heard = new(); public Bot? Brain; public double Jerk; public int Jerks, Steps; public double Slow; public Random R = new(3); public bool Quiet; public double Px, Py, Pz; }
    static PlayerInput Auto(Side s, double dt)
    {
        var w = s.W!; var p = w.You.P; if (s.Quiet) return default; if (w.Match != null) return s.Brain!.Sample(p, dt);
        var i = new PlayerInput(); Enemy? best = null; double near = 30; foreach (var e in w.Enemies) if (e.Alive && Math.Abs(e.Y - p.Y) < 6) { double d = M.Hypot(e.X - p.X, e.Z - p.Z); if (d < near) { near = d; best = e; } }
        double k = w.Time % 9; if (best == null) { i.MoveZ = 1; i.LookYaw = dt * .6; return i; }
        double yaw = Math.Atan2(-(best.X - p.X), -(best.Z - p.Z)), pitch = Math.Atan2(best.Y + best.LeapY + 1 - p.EyeY, near);
        i.LookYaw = Math.Clamp(M.AngleDiff(p.Yaw, yaw), -5 * dt, 5 * dt); i.LookPitch = Math.Clamp(pitch - p.Pitch, -4 * dt, 4 * dt); i.MoveZ = near > 3 ? 1 : 0; i.MoveX = Math.Sin(w.Time * 2);
        i.Fire = k < 4 && near < 16; i.Harpoon = k is > 4.5 and < 6.5; i.Sword = near < 3 && (int)(w.Time * 120) % 60 == 0; i.Fly = k is > 7 and < 8; i.SlowMo = w.Time % 20 > 18; i.Execute = (int)(w.Time * 120) % 50 == 0; return i;
    }
    public static void Run(string[] a)
    {
        int level = int.Parse(a[1]); bool versus = a[2] == "1"; double secs = double.Parse(a[3]), lag = double.Parse(a[4]), loss = double.Parse(a[5]); int bots = a.Length > 6 ? int.Parse(a[6]) : 0; Online.NoMeeting = true; int odd = 0; Online.Odd = e => { if (odd++ < 5) Console.WriteLine("ODD " + e); };
        var h = new Side { O = new Online(true, "ABCDEF", true) { Versus = versus, Bots = bots, Hard = 2 } }; var g = new Side { O = new Online(false, "127.0.0.1:" + h.O.Wire.LocalPort, true) };
        foreach (var s in new[] { h, g }) { var me = s; s.O.Wire.Lag = lag; s.O.Wire.LoseShare = loss; s.O.Over = m => Console.WriteLine("OVER " + m); s.O.Begin = u => { me.W = new World(u.Seed, null, u.Level, u.Match == null, u.Match, u.Local); if (u.Match != null) me.Brain = new Bot(me.W, u.Local, 2); foreach (var n in names) me.W.Bus.On(n, _ => me.Heard[n] = me.Heard.GetValueOrDefault(n) + 1); me.O.Enter(me.W); }; }
        var clock = System.Diagnostics.Stopwatch.StartNew(); double was = 0, next = 0, start = -1, hop = 6; long bytes = 0; double glide = 0, take = 0; int frames = 0; double whyT = 0; var far = new List<double>(); var off = new List<double>(); var restF = typeof(World).GetField("rest", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!; int alloc = GC.CollectionCount(0);
        while (true)
        {
            double now = clock.Elapsed.TotalSeconds, dt = Math.Min(.05, now - was); was = now; frames++;
            foreach (var s in new[] { h, g })
            {
                double t0 = clock.Elapsed.TotalMilliseconds; s.O.Receive(dt); double t1 = clock.Elapsed.TotalMilliseconds; if (s == g) glide += t1 - t0;
                if (s.W is { } w)
                {
                    s.Acc += dt; while (s.Acc >= Step) { s.Acc -= Step; s.Steps++; var i = Auto(s, Step); if (NoSlow) i.SlowMo = false; if (NoMove) i.MoveX = i.MoveZ = 0; if (Apart && s == h) i.MoveX = i.MoveZ = 0; var p = w.You.P; double x = p.X, y = p.Y, z = p.Z; if (w.Guest) w.StepGuest(Step, i); else w.Update(Step, i); if (s == g) { double j = M.Hypot(p.X - x, p.Y - y, p.Z - z); if (j > .3) { s.Jerks++; s.Jerk = Math.Max(s.Jerk, j); } } }
                }
                double t2 = clock.Elapsed.TotalMilliseconds; s.O.Send(); if (s == h) take += clock.Elapsed.TotalMilliseconds - t2;
            }
            if (g.W is { } gw && gw.You.P.Alive) { var q = (V3)restF.GetValue(gw)!; var f = M.Hypot(q.X, q.Y, q.Z); off.Add(f); if (f > .3 && Environment.GetEnvironmentVariable("WHY") != null && now > whyT) { whyT = now + .15; Console.WriteLine($"  {now - start:0.0}s off {f:0.00} ({q.X:0.00} {q.Y:0.00} {q.Z:0.00}) between {M.Hypot(gw.Seats[0].P.X - gw.You.P.X, gw.Seats[0].P.Z - gw.You.P.Z):0.0} scale {gw.You.Scale:0.00} other {gw.Seats[0].Scale:0.00} v {gw.You.P.Vx:0.0} {gw.You.P.Vy:0.0} {gw.You.P.Vz:0.0} hook {gw.You.Hook.Phase}"); } }
            if (h.O.Players == 2 && h.W == null) { h.O.Start(level); start = now; bytes = h.O.Wire.BytesOut; }
            if (start > 0 && g.W != null && h.W != null)
            {
                double t = now - start; if (!versus && t > hop && t < secs - 3) { hop = t + 6; var foes = h.W.Enemies.Where(e => e.Alive && !e.Slumped).ToList(); if (foes.Count > 0) { var e = foes[h.R.Next(foes.Count)]; foreach (var s in h.W.Seats) if (s.P.Alive) s.P.PutAt(e.X + s.Id, e.Y + .2, e.Z + 1, 0); } }
                if (t < secs - 2 && g.O.Playing) foreach (var e in h.W.Enemies) if (e.Alive && g.W.Enemies.Find(q => q.Id == e.Id) is { } q && M.Hypot(e.X - h.W.You.P.X, e.Z - h.W.You.P.Z) < 40) far.Add(M.Hypot(e.X - q.X, e.Y - q.Y, e.Z - q.Z));
                if (t > secs - 2) h.Quiet = g.Quiet = true; if (t > secs) break;
            }
            else if (now > 15) { Console.WriteLine("never began"); return; }
            Thread.Sleep(4);
        }
        far.Sort(); double run = clock.Elapsed.TotalSeconds - start; Console.WriteLine($"level {level} versus {versus}: {run:0}s, frames {frames}, steps {h.Steps}/{g.Steps}, host sends {(h.O.Wire.BytesOut - bytes) / run / 1024:0.0} KB/s, guest {g.O.Wire.BytesOut / run / 1024:0.0} KB/s, rtt {g.O.Wire.Peers.FirstOrDefault()?.Rtt * 1000:0} ms; odd {odd}; same {h.W!.Seed == g.W!.Seed}; receive {glide / frames:0.00} ms, send {take / frames:0.00} ms; enemies off by {(far.Count > 0 ? far[far.Count / 2] : 0):0.00} (half) {(far.Count > 0 ? far[far.Count * 98 / 100] : 0):0.00} (98%) m; own jumps {g.Jerks} up to {g.Jerk:0.0}");
        off.Sort(); Console.WriteLine($"  own place corrected by {off[off.Count / 2]:0.000} (half) {off[off.Count * 9 / 10]:0.000} (90%) {off[off.Count * 98 / 100]:0.000} (98%) m"); Compare(h.W, g.W); var all = h.Heard.Keys.Union(g.Heard.Keys).OrderBy(k => k); Console.WriteLine("news same: " + string.Join(" ", all.Where(k => h.Heard.GetValueOrDefault(k) == g.Heard.GetValueOrDefault(k)).Select(k => $"{k}={h.Heard[k]}"))); Console.WriteLine("news differ: " + string.Join(" ", all.Where(k => h.Heard.GetValueOrDefault(k) != g.Heard.GetValueOrDefault(k)).Select(k => $"{k}={h.Heard.GetValueOrDefault(k)}/{g.Heard.GetValueOrDefault(k)}")));
    }
    static void Compare(World h, World g)
    {
        int bad = 0; void Say(string s) { if (bad++ < 14) Console.WriteLine("  DIFF " + s); }
        foreach (var a in h.Seats) { var b = g.Seats[a.Id]; double d = M.Hypot(a.P.X - b.P.X, a.P.Y - b.P.Y, a.P.Z - b.P.Z); if (d > .05 || a.P.Alive != b.P.Alive || Math.Abs(a.P.Health - b.P.Health) > .2 || a.P.Shells != b.P.Shells || a.P.Kills != b.P.Kills || a.P.Deaths != b.P.Deaths || !a.P.Gone.SequenceEqual(b.P.Gone) || a.Hook.Phase != b.Hook.Phase || a.Away != b.Away || a.Gun.Phase != b.Gun.Phase || Math.Abs(M.AngleDiff(a.P.Yaw, b.P.Yaw)) > .01) Say($"seat {a.Id}: off {d:0.000}, alive {a.P.Alive}/{b.P.Alive}, health {a.P.Health:0.0}/{b.P.Health:0.0}, shells {a.P.Shells}/{b.P.Shells}, kills {a.P.Kills}/{b.P.Kills}, hook {a.Hook.Phase}/{b.Hook.Phase}, gun {a.Gun.Phase}/{b.Gun.Phase}, wings {a.P.WingEnergy:0}/{b.P.WingEnergy:0}, yaw {a.P.Yaw:0.00}/{b.P.Yaw:0.00}"); }
        if (h.Enemies.Count != g.Enemies.Count) Say($"enemies {h.Enemies.Count}/{g.Enemies.Count}");
        foreach (var e in h.Enemies) { var q = g.Enemies.Find(x => x.Id == e.Id); if (q == null) { Say("missing " + e.Def.Type); continue; } double d = M.Hypot(e.X - q.X, e.Y - q.Y, e.Z - q.Z); if (d > .7 || e.Alive != q.Alive || e.Gibbed != q.Gibbed || Skeleton.Parts.Any(p => e[p].Severed != q[p].Severed) || e.Wounds.Count != q.Wounds.Count || e.State != q.State && e.Alive && h.Time < 0) Say($"{e.Def.Type} {e.Id}: off {d:0.00}, alive {e.Alive}/{q.Alive}, gibbed {e.Gibbed}/{q.Gibbed}, wounds {e.Wounds.Count}/{q.Wounds.Count}, {e.State}/{q.State}"); }
        if (h.Crates.List.Count != g.Crates.List.Count) Say($"crates {h.Crates.List.Count}/{g.Crates.List.Count}"); if (h.Shots.List.Count != g.Shots.List.Count) Say($"shots {h.Shots.List.Count}/{g.Shots.List.Count}"); if (h.Gibs.Bodies.Count != g.Gibs.Bodies.Count) Say($"gibs {h.Gibs.Bodies.Count}/{g.Gibs.Bodies.Count}"); if (h.BloodPools.Count != g.BloodPools.Count) Say($"pools {h.BloodPools.Count}/{g.BloodPools.Count}");
        for (int i = 0; i < h.Spikes.Count; i++) if (h.Spikes[i].State != g.Spikes[i].State) Say($"spike {i} {h.Spikes[i].State}/{g.Spikes[i].State}"); if (h.Level.Index != g.Level.Index || h.Dead != g.Dead || h.Won != g.Won) Say($"level {h.Level.Index}/{g.Level.Index} dead {h.Dead}/{g.Dead}"); Console.WriteLine($"  differences at the end: {bad}; alive enemies {h.Enemies.Count(e => e.Alive)} of {h.Enemies.Count}; kills {h.Kills}");
    }
    static readonly string[] names = System.IO.Directory.GetFiles("@GAME@/game", "*.cs").SelectMany(f => System.Text.RegularExpressions.Regex.Matches(System.IO.File.ReadAllText(f), "Emit\\(\"([^\"]+)\"").Select(m => m.Groups[1].Value)).Distinct().ToArray();
}
/// solo host <level> <versus> <bots> <seconds> | solo join <seconds> : one side played by itself, to test the real game against.
static class Solo
{
    public static void Run(string[] a)
    {
        bool host = a[1] == "host"; Online.NoMeeting = true; Online.Odd = e => Console.WriteLine("ODD " + e); double secs = double.Parse(a[^1]); World? w = null; Bot? brain = null; string over = "";
        using var o = new Online(host, host ? "ABCDEF" : "127.0.0.1", true); if (host) { o.Level = int.Parse(a[2]); o.Versus = a[3] == "1"; o.Bots = int.Parse(a[4]); }
        o.Over = m => over = m; o.Halt = () => { w = null; Console.WriteLine("back in the room"); };
        o.Begin = u => { Console.WriteLine($"begins: level {u.Level} seat {u.Local}"); w = new World(u.Seed, null, u.Level, u.Match == null, u.Match, u.Local); brain = u.Match != null ? new Bot(w, u.Local, 2) : null; o.Enter(w); };
        double was = 0, acc = 0, say = 0, since = 0; var c = System.Diagnostics.Stopwatch.StartNew();
        while (c.Elapsed.TotalSeconds < secs && over == "")
        {
            double now = c.Elapsed.TotalSeconds, dt = Math.Min(.05, now - was); was = now; o.Receive(dt); if (host && !o.Playing && o.CanStart && o.Players > 1) { if (since == 0) since = now; else if (now > since + 1.5) o.Start(o.Level); }
            if (w != null) for (acc += dt; acc >= 1 / 120.0; acc -= 1 / 120.0)
            {
                var p = w.You.P; var i = new PlayerInput(); var q = w.Seats[1 - Math.Min(1, w.You.Id)].P;
                if (brain != null) i = brain.Sample(p, 1 / 120.0); else { double k = w.Time * .5, tx = q.X - Math.Sin(q.Yaw) * 4 + Math.Cos(k) * .8, tz = q.Z - Math.Cos(q.Yaw) * 4, dx = tx - p.X, dz = tz - p.Z, d = M.Hypot(dx, dz); double yaw = q.Yaw + 1.2; i.LookYaw = M.AngleDiff(p.Yaw, yaw) * .1; double s = Math.Sin(p.Yaw), co = Math.Cos(p.Yaw); if (d > .25) { i.MoveZ = Math.Clamp((-dx * s - dz * co) * 1.5, -1, 1); i.MoveX = Math.Clamp((dx * co - dz * s) * 1.5, -1, 1); } if (d > 15 && w.Time > 2 && !w.Guest) p.PutAt(q.X + .5, q.Y, q.Z + .5, q.Yaw); double m = w.Time % 8; i.Fire = m is > 2 and < 3; i.Harpoon = m is > 4 and < 4.8; i.SlowMo = m is > 6 and < 7.5; }
                if (w.Guest) w.StepGuest(1 / 120.0, i); else w.Update(1 / 120.0, i);
            }
            o.Send(); if (now > say) { say = now + 4; Console.WriteLine($"{now:0}s players {o.Players} {(w == null ? "room" : string.Join(" ", w.Seats.Select(s => $"P{s.Id + 1}{(s.Away ? " away" : s.P.Alive ? "" : " dead")} {s.P.X:0.0},{s.P.Y:0.0},{s.P.Z:0.0} hp {s.P.Health:0} {s.P.Kills}/{s.P.Deaths}")) + " foes " + w.Enemies.Count(e => e.Alive))}"); }
            Thread.Sleep(5);
        }
        Console.WriteLine("end: " + over);
    }
}
