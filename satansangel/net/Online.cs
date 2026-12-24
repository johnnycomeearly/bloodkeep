using System;
using System.Collections.Generic;
using System.Net;
namespace Bloodkeep;

/// <summary>What everybody needs to know to build the same world: its number, the level, the kind of game, and which player you are.</summary>
public sealed class Setup { public uint Seed; public int Level = 1, Local; public MatchSetup? Match; }

/// <summary>An online room: who is in it, what will be played, and once it has begun, everything that goes back and forth. The one who opened the room is the host.</summary>
public sealed class Online : IDisposable
{
    sealed class Guest { public Peer Peer = null!; public int Slot; public Seat? Seat; public uint Had; public bool Ready, Same; public Pack News = new(), Puffs = new(); public int NewsN, PuffN; }
    enum Say : byte { Lobby = 1, Start, Word, News, Halt, Picture, Puffs, Ready, Hands }
    const double PictureEvery = 1 / 30.0, PuffRange = 60;
    readonly Line link; Finder? finder; readonly List<Guest> guests = new(); public readonly bool Host; public readonly string Code; readonly List<IPEndPoint> doors = new(); double knockT, giveUp, punchT, punchEnd, pictureT, handsT;
    /// <summary>In the room, or still trying to get in.</summary>
    public bool In { get; private set; } /// <summary>A line for the menu when something is wrong.</summary>
    public string Trouble { get; private set; } = "";
    /// <summary>What the host has chosen.</summary>
    public bool Versus; public int Level = 1, Bots, Hard = 1; public int Players { get; private set; } = 1; public int Me { get; private set; } public bool Playing { get; private set; }
    /// <summary>Build this world and call Enter; back to the lobby; it is over (with the reason).</summary>
    public Action<Setup>? Begin; public Action? Halt; public Action<string>? Over;
    World? w; Sync? sync; News? news; int round; Picture? last; readonly List<Picture> pictures = new(); uint shown; Setup? game;
    public Line Wire => link; public int Most => Versus ? 4 : 2;

    /// <summary>Opens a room (code = a new one), or tries to get into one. where = a room code or an address such as 192.168.1.20.</summary>
    public Online(bool host, string where, bool onlyThisPc = false)
    {
        Host = host; link = new Line(host, onlyThisPc); link.Got = (p, m) => { try { Take(p, m); } catch (Exception e) when (e is FormatException or ArgumentException or InvalidOperationException or KeyNotFoundException or NullReferenceException or IndexOutOfRangeException) { Bad(p, e); } };
        if (host)
        {
            Code = where; In = true; link.Knock = c => c != "" && c != Code ? "?" : Versus && Playing ? "THIS DEATHMATCH HAS ALREADY BEGUN. TRY AGAIN WHEN IT IS OVER." : guests.Count + 1 >= Most ? "THIS ROOM IS FULL." : ""; link.Joined = Welcome; link.Lost = Left;
            if (!NoMeeting) finder = new Finder(link, Code, true) { Offline = () => Trouble = "NO INTERNET: ONLY PLAYERS ON YOUR OWN WI-FI CAN JOIN.", Found = l => { doors.Clear(); doors.AddRange(l); punchEnd = link.Now + 6; } };
        }
        else
        {
            Me = 1; giveUp = 16; link.Joined = _ => { In = true; finder?.Dispose(); finder = null; }; link.Lost = _ => End("THE CONNECTION TO THE HOST IS GONE."); link.Refused = End;
            if (Address(where) is { } at) { Code = ""; doors.Add(at); }
            else { Code = where; doors.Add(new IPEndPoint(onlyThisPc ? IPAddress.Loopback : IPAddress.Broadcast, Line.Port)); if (!NoMeeting) finder = new Finder(link, Code, false) { Found = l => { foreach (var d in l) if (!doors.Contains(d) && doors.Count < 16) doors.Add(d); } }; }
        }
    }
    static IPEndPoint? Address(string s) => s.Contains('.') && IPEndPoint.TryParse(s, out var e) && e.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? new IPEndPoint(e.Address, e.Port == 0 ? Line.Port : e.Port) : null;
    /// <summary>Whether this can be a room code or an address.</summary>
    public static bool Fits(string s) => s.Contains('.') ? Address(s) != null : s.Length == 6;
    public string HomeAddress => Finder.Near(link.LocalPort) is { Count: > 0 } l ? l[0].Address.ToString() + (link.LocalPort == Line.Port ? "" : ":" + link.LocalPort) : "";
    void End(string why) { var over = Over; Dispose(); over?.Invoke(why); }
    /// <summary>Set when something arrived that makes no sense (only looked at by tests).</summary>
    public static Action<Exception>? Odd; /// <summary>For tests on one PC: do not use the meeting place on the internet.</summary>
    public static bool NoMeeting;
    void Bad(Peer p, Exception e) { Odd?.Invoke(e); if (Host) { link.Leave(p); Left(p); } else End("THE CONNECTION WENT WRONG."); }
    public void Dispose() { finder?.Dispose(); finder = null; if (w != null) { w.Bus.Tap = null; w.Particles.Sent = null; w.Pooled = null; } w = null; Over = null; link.Dispose(); }

    // ---------- the room ----------
    void Tell(Guest g, Pack p) => link.Send(g.Peer, p.Done(), true);
    /// <summary>The host changed something: show it to everybody.</summary>
    public void Changed() { Players = guests.Count + 1; foreach (var g in guests) Tell(g, new Pack().U8((int)Say.Lobby).U8(g.Slot).U8(Players).U8(Versus ? 1 : 0).U8(Level).U8(Bots).U8(Hard).U8(Playing ? 1 : 0)); }
    void Welcome(Peer p)
    {
        int slot = 1; while (guests.Exists(g => g.Slot == slot)) slot++; var g = new Guest { Peer = p, Slot = slot }; guests.Add(g); Changed();
        if (Playing && w != null) { Seat(g, w.Seats[1]); w.SetAway(w.Seats[1], false); Invite(g); w.As(w.You, () => w.Tell("Player 2 joined!")); } // walks into the game that is going on
    }
    void Left(Peer p)
    {
        int i = guests.FindIndex(g => g.Peer == p); if (i < 0) return; var g = guests[i]; guests.RemoveAt(i); if (w != null && g.Seat is { } s) { s.Hands = null; s.Back = null; w.As(w.You, () => w.Tell($"Player {s.Id + 1} left the game")); w.SetAway(s, true); } Changed();
    }

    // ---------- a game begins ----------
    public bool CanStart => !Versus ? Players <= 2 : Players + Bots is > 1 and <= 4;
    /// <summary>The host starts (again) in this level.</summary>
    public void Start(int level)
    {
        round++; Playing = true; int humans = Versus ? guests.Count + 1 : 2;
        game = new Setup { Seed = (uint)Random.Shared.Next(1, int.MaxValue), Level = level, Match = Versus ? new MatchSetup { Bots = Math.Min(Bots, 4 - humans), Hard = Hard, Humans = humans } : null }; Changed(); Begin?.Invoke(game);
    }
    /// <summary>Everybody back to the room.</summary>
    public void Stop() { round++; Playing = false; Leave(); foreach (var g in guests) { g.Seat = null; g.Ready = false; Tell(g, new Pack().U8((int)Say.Halt).Var((uint)round)); } Changed(); }
    void Leave() { if (w != null) { w.Bus.Tap = null; w.Particles.Sent = null; w.Pooled = null; } w = null; sync = null; news = null; }
    void Seat(Guest g, Seat s) { g.Seat = s; g.Ready = false; g.Had = 0; g.News.Clear(); g.Puffs.Clear(); g.NewsN = g.PuffN = 0; s.Hands = new Hands(); s.Back = act => { if (pictures.Find(p => p.N + 2 == s.Hands?.Seen) is { } then && sync != null) sync.Rewind(then, s, act); else act(); }; }
    void Invite(Guest g) { var m = game!.Match; Tell(g, new Pack().U8((int)Say.Start).Var((uint)round).U32(game.Seed).U8(game.Level).U8(g.Seat!.Id).U8(m != null ? m.Humans : 0).U8(m?.Bots ?? 0).U8(m?.Hard ?? 0)); }
    /// <summary>The world is built: connect it.</summary>
    public void Enter(World world)
    {
        Leave(); w = world; sync = new Sync(w); news = new News(w, sync); last = null; pictures.Clear(); shown = 0; pictureT = 0;
        if (!Host) { link.Send(link.Peers[0], new Pack().U8((int)Say.Ready).Var((uint)round).U32(sync.Sum()).Done(), true); return; }
        for (int i = 0; i < guests.Count; i++) { Seat(guests[i], w.Seats[i + 1]); Invite(guests[i]); } if (!Versus && guests.Count == 0) w.SetAway(w.Seats[1], true);
        sync.Words.Added = (n, s) => { foreach (var g in guests) if (g.Ready) Tell(g, new Pack().U8((int)Say.Word).Var((uint)round).Var(1).Var((uint)n).Str(s)); };
        w.Pooled = v => w.Bus.Tap!("blood:pool", v);
        w.Bus.Tap = (name, data) => { if (guests.Count == 0 || news!.Write(name, data) is not { } b) return; foreach (var g in guests) if (g.Ready && news.For(name, g.Seat!)) { g.News.Raw(b); g.NewsN++; } };
        w.Particles.Sent = (kind, x, y, z, dx, dy, dz, n, speed, spread) =>
        {
            if (w.Bus.Quiet > 0 || guests.Count == 0) return; byte[]? b = null;
            foreach (var g in guests) if (g.Ready && g.PuffN < 120 && M.Hypot(x - g.Seat!.P.X, z - g.Seat.P.Z) < PuffRange) { g.Puffs.Raw(b ??= News.Puff(kind, x, y, z, dx, dy, dz, n, speed, spread)); g.PuffN++; }
        };
    }

    // ---------- every frame ----------
    /// <summary>First thing in a frame: what has arrived.</summary>
    public void Receive(double dt)
    {
        link.Poll(); finder?.Update(); double now = link.Now;
        if (Host) { if (now < punchEnd && now > punchT) { punchT = now + .2; foreach (var d in doors) link.Punch(d); } }
        else if (!In)
        {
            if (now > knockT) { knockT = now + .25; foreach (var d in doors) link.Hello(d, link.Nonce, Code); }
            if (now > giveUp) { End("ROOM NOT FOUND, OR THE HOST CANNOT BE REACHED. CHECK THE CODE AND TRY AGAIN."); return; }
        }
        if (!Host && w != null) sync!.Glide(dt);
    }
    /// <summary>Last thing in a frame: what has to go out.</summary>
    public void Send()
    {
        double now = link.Now;
        if (Host && w != null)
        {
            foreach (var g in guests)
            {
                if (g.NewsN > 0) { link.Send(g.Peer, new Pack().U8((int)Say.News).Var((uint)round).Var((uint)g.NewsN).Raw(g.News.Done()).Done(), true); g.News.Clear(); g.NewsN = 0; }
                if (g.PuffN > 0) { link.Send(g.Peer, new Pack().U8((int)Say.Puffs).Var((uint)round).Var((uint)g.PuffN).Raw(g.Puffs.Done()).Done(), false); g.Puffs.Clear(); g.PuffN = 0; }
            }
            if (now >= pictureT && guests.Exists(g => g.Ready))
            {
                pictureT = Math.Max(pictureT + PictureEvery, now); last = sync!.Take(last); pictures.Add(last); if (pictures.Count > 40) pictures.RemoveAt(0);
                foreach (var g in guests)
                {
                    if (!g.Ready) continue; var had = pictures.Find(p => p.N == g.Had && p != last); var from = had ?? (g.Same ? sync.First : Picture.Empty);
                    var m = new Pack().U8((int)Say.Picture).Var((uint)round).Var(last.N).U8(had != null ? (int)(last.N - had.N) : 0).U8(g.Same ? 1 : 0).Var((uint)last.Words); Sync.Write(m, from, last); link.Send(g.Peer, m.Done(), false);
                }
            }
        }
        else if (!Host && w != null && link.Peers.Count > 0 && now >= handsT && w.Sent.Count > 0)
        {
            handsT = Math.Max(handsT + 1 / 70.0, now); var list = w.Sent; int from = Math.Max(0, list.Count - 40); var m = new Pack().U8((int)Say.Hands).Var((uint)round).Var(shown).Var((uint)(list.Count - from)).Var(list[from].N); int yaw = 0, pitch = 0;
            for (int i = from; i < list.Count; i++) { var c = list[i]; int y = (int)Math.Round(c.Yaw % (Math.PI * 2) * 20000), p = (int)Math.Round(c.Pitch * 20000); m.U8((sbyte)Math.Round(c.MoveX * 100)).U8((sbyte)Math.Round(c.MoveZ * 100)).Int(y - yaw).Int(p - pitch).U8(c.Buttons).Var((uint)c.Epoch); yaw = y; pitch = p; }
            link.Send(link.Peers[0], m.Done(), false);
        }
        link.Flush();
    }
    void Take(Peer from, byte[] b)
    {
        var r = new Unpack(b); var what = (Say)r.U8();
        if (Host)
        {
            var g = guests.Find(q => q.Peer == from); if (g == null || r.Var() != (uint)round || w == null || g.Seat == null) return;
            if (what == Say.Ready)
            {
                g.Same = r.U32() == sync!.Sum(); g.Ready = true; var all = sync.Words.List; var m = new Pack().U8((int)Say.Word).Var((uint)round).Var((uint)all.Count); for (int i = 0; i < all.Count; i++) m.Var((uint)i + 1).Str(all[i]); Tell(g, m);
            }
            else if (what == Say.Hands)
            {
                uint seen = r.Var(); g.Had = Math.Max(g.Had, seen); int n = (int)r.Var(); uint first = r.Var(); int yaw = 0, pitch = 0; if (n > 60) throw new FormatException(); var h = g.Seat.Hands!;
                for (int i = 0; i < n; i++) { var c = new Command { N = first + (uint)i, Seen = seen, MoveX = (sbyte)r.U8() / 100.0, MoveZ = (sbyte)r.U8() / 100.0, Yaw = (yaw += r.Int()) / 20000.0, Pitch = Math.Clamp((pitch += r.Int()) / 20000.0, -1.45, 1.45), Buttons = r.U8(), Epoch = (int)r.Var() }; h.Add(c); }
            }
            return;
        }
        if (what == Say.Lobby) { Me = r.U8(); Players = r.U8(); Versus = r.U8() != 0; Level = Math.Clamp((int)r.U8(), 1, 5); Bots = r.U8(); Hard = r.U8(); Playing = r.U8() != 0; return; }
        int about = (int)r.Var();
        if (what == Say.Halt) { round = about; Playing = false; Leave(); Halt?.Invoke(); return; }
        if (what == Say.Start)
        {
            round = about; game = new Setup { Seed = r.U32(), Level = Math.Clamp((int)r.U8(), 1, 5), Local = r.U8() }; int humans = r.U8(), bots = r.U8(), hard = r.U8(); if (humans > 0) game.Match = new MatchSetup { Humans = humans, Bots = bots, Hard = hard };
            if (game.Local < 1 || game.Local >= (humans > 0 ? humans : 2) || humans + bots > 4) throw new FormatException(); Playing = true; Begin?.Invoke(game); return;
        }
        if (about != round || w == null) return;
        if (what == Say.Word) { int n = (int)r.Var(); for (int i = 0; i < n; i++) { int at = (int)r.Var(); if (at is < 1 or > 4000) throw new FormatException(); sync!.Words.Learn(at, r.Str()); } }
        else if (what == Say.News) { int n = (int)r.Var(); for (int i = 0; i < n; i++) news!.Read(ref r); }
        else if (what == Say.Puffs) { int n = (int)r.Var(); for (int i = 0; i < n; i++) news!.ReadPuff(ref r); }
        else if (what == Say.Picture)
        {
            uint n = r.Var(); int back = r.U8(); bool same = r.U8() != 0; int words = (int)r.Var(); if (n <= shown || words > sync!.Words.List.Count) return; // old, or it uses a word that is still on its way
            var had = back == 0 ? same ? sync.First : Picture.Empty : pictures.Find(p => p.N == n - (uint)back); if (had == null) return; var now = Sync.Read(ref r, had); now.N = n; shown = n; pictures.Add(now); if (pictures.Count > 60) pictures.RemoveAt(0); sync.Show(now);
        }
    }
}
