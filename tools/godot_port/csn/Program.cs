using System; using System.Collections.Generic; using System.Linq; using System.Net; using System.Threading; using Bloodkeep;
if (args[0] == "link") { Lines(); }
else if (args[0] == "meet") Meet();
else if (args[0] == "play") Play.Run(args);
else if (args[0] == "outside") Outside.Run();
else if (args[0] == "story") Story.Run(args[1]);
else if (args[0] == "solo") Solo.Run(args);
static void Lines()
{
    using var a = new Line(false, true) { LoseShare = .2, Lag = .04 }; using var b = new Line(false, true) { LoseShare = .2, Lag = .04 };
    a.Knock = c => c == "ABC" ? "" : "NO"; Peer? pa = null, pb = null; a.Joined = p => pa = p; b.Joined = p => pb = p; string? refused = null; b.Refused = s => refused = s;
    uint outA = 0, outB = 0, inA = 0, inB = 0; int looseSent = 0, looseGot = 0, bad = 0; var rnd = new Random(5);
    void Check(byte[] m, ref uint next) { var r = new Unpack(m); if (r.U8() == 9) { looseGot++; int n = r.Left; for (int i = 0; i < n; i++) if (r.U8() != (n * 7 + i & 255)) { bad++; break; } return; } if (r.U32() != next++) bad++; int k = (int)r.Var(); for (int i = 0; i < k; i++) if (r.U8() != (byte)(i * 3 + k)) { bad++; break; } }
    a.Got = (_, m) => Check(m, ref inA); b.Got = (_, m) => Check(m, ref inB);
    byte[] Sure(ref uint n) { int k = rnd.Next(0, rnd.Next(10) == 0 ? 6000 : 60); var p = new Pack().U8(1).U32(n++).Var((uint)k); for (int i = 0; i < k; i++) p.U8(i * 3 + k); return p.Done(); }
    byte[] Soft() { int k = rnd.Next(0, 3000); var p = new Pack().U8(9); for (int i = 0; i < k; i++) p.U8(k * 7 + i & 255); return p.Done(); }
    b.Hello(new IPEndPoint(IPAddress.Loopback, a.LocalPort), 1, "XYZ"); double end = a.Now + 9, hello = 0; string first = "";
    while (a.Now < end + 3)
    {
        if (pb == null && a.Now > hello) { hello = a.Now + .1; b.Hello(new IPEndPoint(IPAddress.Loopback, a.LocalPort), b.Nonce, a.Now < 1 ? "XYZ" : "ABC"); } if (refused != null) { first = refused; refused = null; }
        if (pa != null && pb != null && a.Now < end) { for (int i = 0; i < 2; i++) { a.Send(pa, Sure(ref outA), true); b.Send(pb, Sure(ref outB), true); } a.Send(pa, Soft(), false); looseSent++; }
        // hostile rubbish must not hurt
        var junk = new byte[rnd.Next(1, 80)]; rnd.NextBytes(junk); if (rnd.Next(3) == 0) { junk[0] = 0x85; } b.Raw(junk, new IPEndPoint(IPAddress.Loopback, a.LocalPort));
        a.Poll(); b.Poll(); a.Flush(); b.Flush(); Thread.Sleep(8);
    }
    Console.WriteLine($"refused with '{first}'; sure a->b {inB}/{outA}, b->a {inA}/{outB}; loose {looseGot}/{looseSent}; wrong {bad}; rtt {pb!.Rtt * 1000:0} ms");
    bool lost = false; a.Lost = _ => lost = true; b.Dispose(); for (int i = 0; i < 20; i++) { a.Poll(); Thread.Sleep(10); } Console.WriteLine($"goodbye heard: {lost}");
}
static void Meet()
{
    Finder.OnlyThisPc = true; using var a = new Line(false, true); using var b = new Line(false, true); string code = Finder.NewCode(); a.Knock = c => c == code ? "" : "?"; bool ja = false, jb = false;
    a.Joined = _ => ja = true; b.Joined = _ => jb = true; using var fa = new Finder(a, code, true); fa.Offline = () => Console.WriteLine("host offline"); fa.Found = l => { foreach (var e in l) a.Punch(e); };
    Finder? fb = null, fc = null; var to = new List<IPEndPoint>(); using var c = new Line(false, true); double t = 0, was = a.Now;
    while (a.Now < 20 && !(jb))
    {
        fa.Update(); fb?.Update(); fc?.Update(); if (fa.Ready && fb == null) { Console.WriteLine($"host known after {a.Now:0.0}s"); fb = new Finder(b, code, false) { Found = l => { Console.WriteLine($"found {string.Join(",", l)} at {a.Now:0.0}s"); to = l; } }; fc = new Finder(c, "QQQQQQ", false) { Found = _ => Console.WriteLine("WRONG ROOM") }; }
        if (a.Now > t && !jb) { t = a.Now + .1; foreach (var e in to) b.Hello(e, b.Nonce, code); }
        a.Poll(); b.Poll(); a.Flush(); b.Flush(); Thread.Sleep(8);
    }
    Console.WriteLine($"joined {ja} {jb} at {a.Now:0.0}s"); fb?.Dispose(); fc?.Dispose();
}
