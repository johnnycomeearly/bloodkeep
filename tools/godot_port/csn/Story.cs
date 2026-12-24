using System; using System.Collections.Generic; using System.Linq; using System.Net; using System.Net.Sockets; using System.Threading; using Bloodkeep;
static class Story
{
    sealed class P { public Online O = null!; public World? W; public double Acc; public Bot? B; public string Over = ""; public int Begun, Halted; public string Said = ""; }
    static readonly System.Diagnostics.Stopwatch c = System.Diagnostics.Stopwatch.StartNew(); static double was;
    static P Make(bool host, string where)
    {
        var p = new P { O = new Online(host, where, true) }; p.O.Wire.Lag = .03; p.O.Wire.LoseShare = .02; p.O.Over = m => { p.Over = m; p.W = null; }; p.O.Halt = () => { p.Halted++; p.W = null; };
        p.O.Begin = u => { p.Begun++; p.W = new World(u.Seed, null, u.Level, u.Match == null, u.Match, u.Local); p.B = u.Match != null ? new Bot(p.W, u.Local, 2) : null; p.W.Bus.On("hud:message", d => { if (p.W!.ToAll || p.W.Me == p.W.You) p.Said += (string)d! + "; "; }); p.O.Enter(p.W); }; return p;
    }
    static void Go(double secs, params P[] all)
    {
        double end = c.Elapsed.TotalSeconds + secs;
        while (c.Elapsed.TotalSeconds < end) { double now = c.Elapsed.TotalSeconds, dt = Math.Min(.05, now - was); was = now; foreach (var p in all) { if (p.Over != "") continue; p.O.Receive(dt); if (p.W is { } w) for (p.Acc += dt; p.Acc >= 1 / 120.0; p.Acc -= 1 / 120.0) { var i = p.B?.Sample(w.You.P, 1 / 120.0) ?? new PlayerInput { MoveZ = 1, LookYaw = .01, Fire = w.Time % 3 < 1 }; if (w.Guest) w.StepGuest(1 / 120.0, i); else w.Update(1 / 120.0, i); } if (p.Over == "") p.O.Send(); } Thread.Sleep(4); }
    }
    static void Say(string what, params P[] all) { Console.WriteLine($"{what}: " + string.Join(" | ", all.Select(p => $"{(p.O.Host ? "host" : "guest")} in {p.O.In} players {p.O.Players} playing {p.O.Playing} begun {p.Begun} halted {p.Halted} over '{p.Over}' {(p.W == null ? "-" : string.Join(" ", p.W.Seats.Select(s => $"{World.Label(s)}{(s.Away ? "(away)" : s.P.Alive ? "" : "(dead)")} {s.P.X:0},{s.P.Z:0} {s.P.Kills}/{s.P.Deaths}")) + (p.W.Won ? " WON " + p.W.MatchEnd : ""))} said [{p.Said}]"))); foreach (var p in all) p.Said = ""; }
    static string At(P h) => "127.0.0.1:" + h.O.Wire.LocalPort;
    public static void Run(string what)
    {
        Online.Odd = e => Console.WriteLine("ODD " + e); Online.NoMeeting = true;
        if (what == "coop")
        {
            var h = Make(true, "ABCDEF"); h.O.Start(1); Go(2, h); Say("alone", h); var a = Make(false, At(h)); Go(4, h, a); Say("joined later", h, a); var b = Make(false, At(h)); Go(2, h, a, b); Say("third is refused", h, a, b);
            a.O.Dispose(); Go(1.5, h); Say("left", h); a = Make(false, At(h)); Go(4, h, a); Say("came back", h, a); a.O.Wire.LoseShare = h.O.Wire.LoseShare = 1; Go(12, h, a); Say("cable pulled", h, a);
            h.O.Wire.LoseShare = 0; a = Make(false, At(h)); Go(3, h, a); h.O.Start(2); Go(3, h, a); Say("restart in the forest", h, a); h.W = null; h.O.Stop(); Go(1, h, a); Say("back in the room", h, a); h.O.Dispose(); Go(1, a); Say("host gone", a);
        }
        else if (what == "hell")
        {
            var h = Make(true, "ABCDEF"); h.O.Level = 4; var a = Make(false, At(h)); Go(1.5, h, a); h.O.Start(4); Go(1.5, h, a); var t = h.W!.Level.Stages[4].Throne; h.W.Seats[1].P.PutAt(t.X, t.Y, t.Z + 6, 0); var log = "";
            for (int i = 0; i < 26; i++) { Go(.3, h, a); if (a.W!.Scene is { } q) log += $"{q.Red:0.0}/{q.Fade:0.0}/{q.Shake:0.0} "; } Console.WriteLine("scene on the guest (red/dark/shake): " + log); Say("after the scene", h, a); Console.WriteLine($"level {h.W.Level.Index}/{a.W!.Level.Index}, Satan {h.W.Boss!.X:0.0},{h.W.Boss.Z:0.0} / {a.W.Boss?.X:0.0},{a.W.Boss?.Z:0.0}, actors {a.W.Enemies.Count(e => e.Actor)}");
            typeof(World).GetMethod("KillEnemy", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.Invoke(h.W, new object[] { h.W.Boss, "impaled", new V3(0, 0, 1) }); Go(6, h, a); Say("Satan dead", h, a); Console.WriteLine($"won {h.W.Won}/{a.W.Won}");
        }
        else if (what == "match")
        {
            var h = Make(true, "ABCDEF"); h.O.Versus = true; h.O.Bots = 1; var a = Make(false, At(h)); var b = Make(false, At(h)); Go(2, h, a, b); Say("room", h, a, b); h.O.Start(1); Go(14, h, a, b); Say("three and a bot", h, a, b); var d = Make(false, At(h)); Go(1.5, h, a, b, d); Say("too late", d);
            b.O.Dispose(); Go(2, h, a); Say("one left", h, a); h.O.Bots = 0; h.O.Start(3); Go(6, h, a); Say("rematch of two", h, a); a.O.Dispose(); Go(1.5, h); Say("alone: over", h);
        }
        else
        {
            Online.NoMeeting = false; Finder.OnlyThisPc = true; using var plug = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp); plug.Bind(new IPEndPoint(IPAddress.Loopback, Line.Port));
            string code = Finder.NewCode(); var h = Make(true, code); Go(2, h); var a = Make(false, code); double t = c.Elapsed.TotalSeconds; while (!a.O.In && a.Over == "" && c.Elapsed.TotalSeconds < t + 18) Go(.1, h, a); Console.WriteLine($"port {h.O.Wire.LocalPort}, found with the code after {c.Elapsed.TotalSeconds - t:0.0}s"); var x = Make(false, Finder.NewCode()); Go(17, h, a, x); Say("room; and a wrong code", h, a, x);
        }
    }
}
