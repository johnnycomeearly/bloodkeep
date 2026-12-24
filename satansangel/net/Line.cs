using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
namespace Bloodkeep;

/// <summary>Another PC we are connected to.</summary>
public sealed class Peer
{
    internal IPEndPoint At = null!; internal uint Token; internal ulong Nonce; public int Slot; public bool Gone;
    /// <summary>Seconds a message takes there and back.</summary>
    public double Rtt = .1;
    internal sealed class Chunk { public uint Seq; public byte[] Data = null!; public bool More; public double Sent = -1; }
    internal readonly List<Chunk> Waiting = new(); internal uint NextOut = 1, NextIn = 1; internal readonly Dictionary<uint, (byte[] Data, bool More)> Early = new(); internal readonly Pack Half = new();
    internal readonly List<(int Id, int Part, int Parts, byte[] Data)> Loose = new(); internal int LooseId; internal readonly Dictionary<int, byte[]?[]> Pieces = new(); internal readonly Queue<int> Order = new();
    internal uint PacketOut, PacketIn; internal readonly double[] SentAt = new double[256]; internal double HeardAt, LastIn, LastOut = -1; internal bool Owe;
}

/// <summary>The line between the PCs: one UDP socket. Important messages arrive complete and in order (they are sent again until the other side has them);
/// loose ones, like where everybody stands, may get lost because a newer one is on its way anyway.</summary>
public sealed class Line : IDisposable
{
    public const int Version = 1, Port = 24642; const int Mtu = 1150, Piece = 1080, Window = 48; const double Silence = 10;
    static readonly byte[] Magic = { (byte)'B', (byte)'K', (byte)'N', (byte)'G' };
    enum Kind : byte { Hello = 0x81, Welcome, Refuse, Punch, Data, Bye }
    readonly Socket socket; readonly Stopwatch clock = Stopwatch.StartNew(); readonly byte[] box = new byte[2048]; readonly Pack pack = new(); EndPoint any = new IPEndPoint(IPAddress.Any, 0);
    public readonly List<Peer> Peers = new(); public double Now => clock.Elapsed.TotalSeconds; public int LocalPort => ((IPEndPoint)socket.LocalEndPoint!).Port;
    /// <summary>Somebody knocks with this code: "" = come in, otherwise why not.</summary>
    public Func<string, string>? Knock; public Action<Peer>? Joined, Lost; public Action<string>? Refused; public Action<Peer, byte[]>? Got;
    /// <summary>Packets that are not from the game (the answer about our own address).</summary>
    public Action<byte[]>? Other;
    /// <summary>Only for tests: part of the packets that get lost, and how late the others arrive (seconds, varying).</summary>
    public double LoseShare, Lag; readonly List<(double T, byte[] B, IPEndPoint To)> late = new(); public long BytesOut;

    /// <summary>fixedPort: rooms use the same door number when it is free, so that players on the same Wi-Fi find them.</summary>
    public Line(bool fixedPort, bool onlyThisPc = false)
    {
        socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp) { Blocking = false, ReceiveBufferSize = 1 << 19, SendBufferSize = 1 << 19 };
        if (OperatingSystem.IsWindows()) socket.IOControl(unchecked((int)0x9800000C), new byte[4], null); // a closed door elsewhere must not break ours
        var on = onlyThisPc ? IPAddress.Loopback : IPAddress.Any; if (!onlyThisPc) socket.EnableBroadcast = true;
        try { socket.Bind(new IPEndPoint(on, fixedPort ? Port : 0)); } catch (SocketException) when (fixedPort) { socket.Bind(new IPEndPoint(on, 0)); }
    }
    public void Raw(byte[] b, IPEndPoint to)
    {
        if (LoseShare > 0 && Random.Shared.NextDouble() < LoseShare) return;
        if (Lag > 0) { late.Add((Now + Lag * (.75 + Random.Shared.NextDouble() * .5), b, to)); return; }
        Put(b, to);
    }
    void Put(byte[] b, IPEndPoint to) { BytesOut += b.Length; try { socket.SendTo(b, to); } catch (SocketException) { } catch (ObjectDisposedException) { } }
    byte[] Head(Kind k, Action<Pack>? more = null) { var p = new Pack(); p.U8((int)k).Raw(Magic); more?.Invoke(p); return p.Done(); }
    /// <summary>Knock on a door. nonce = who we are, so that knocking ten times still makes one guest.</summary>
    public void Hello(IPEndPoint to, ulong nonce, string code) => Raw(Head(Kind.Hello, p => p.U8(Version).U64(nonce).Str(code)), to);
    /// <summary>Opens our own router for packets from there.</summary>
    public void Punch(IPEndPoint to) => Raw(Head(Kind.Punch), to);

    public void Send(Peer to, byte[] data, bool sure)
    {
        if (to.Gone) return; int parts = Math.Max(1, (data.Length + Piece - 1) / Piece); int id = sure ? 0 : to.LooseId = to.LooseId + 1 & 0xffff; if (parts > 255) throw new InvalidOperationException("message too big");
        for (int i = 0; i < parts; i++)
        {
            var part = data.AsSpan(i * Piece, Math.Min(Piece, data.Length - i * Piece)).ToArray();
            if (sure) to.Waiting.Add(new Peer.Chunk { Seq = to.NextOut++, Data = part, More = i < parts - 1 }); else to.Loose.Add((id, i, parts, part));
        }
    }

    // ---- receiving
    public void Poll()
    {
        for (int i = 0; i < 2000; i++)
        {
            int n; try { if (socket.Available == 0) break; n = socket.ReceiveFrom(box, ref any); } catch (SocketException) { continue; } catch (ObjectDisposedException) { return; }
            var from = new IPEndPoint(((IPEndPoint)any).Address, ((IPEndPoint)any).Port); var b = box.AsSpan(0, n);
            try { Take(b, from); } catch (FormatException) { } // rubbish: ignore it
        }
        double now = Now; foreach (var p in Peers.ToArray()) if (now - p.HeardAt > Silence) Drop(p);
    }
    void Drop(Peer p) { if (p.Gone) return; p.Gone = true; Peers.Remove(p); Lost?.Invoke(p); }
    void Take(ReadOnlySpan<byte> b, IPEndPoint from)
    {
        if (b.Length < 5) return; if (b[0] < 0x80) { Other?.Invoke(b.ToArray()); return; }
        var r = new Unpack(b); var kind = (Kind)r.U8();
        if (kind is Kind.Data or Kind.Bye)
        {
            uint token = r.U32(); var p = Peers.Find(q => q.Token == token); if (p == null) return;
            if (kind == Kind.Bye) { Drop(p); return; }
            p.At = from; p.HeardAt = Now; Read(p, ref r); return;
        }
        if (!r.Raw(4).SequenceEqual(Magic)) return;
        if (kind == Kind.Hello)
        {
            int version = r.U8(); ulong nonce = r.U64(); string code = r.Str(); if (Knock == null) return;
            var known = Peers.Find(q => q.Nonce == nonce);
            if (known == null)
            {
                string no = version != Version ? "THE OTHER PLAYER HAS A DIFFERENT VERSION OF THE GAME" : Knock(code);
                if (no == "?") return; // not our code: say nothing
                if (no != "") { Raw(Head(Kind.Refuse, p => p.U64(nonce).Str(no)), from); return; }
                Peers.Add(known = new Peer { At = from, Nonce = nonce, Token = (uint)RandomNumberGenerator.GetInt32(1, int.MaxValue), HeardAt = Now }); Joined?.Invoke(known);
            }
            Raw(Head(Kind.Welcome, p => p.U64(nonce).U32(known.Token)), from);
        }
        else if (kind == Kind.Welcome) { ulong nonce = r.U64(); uint token = r.U32(); if (nonce != Nonce || Peers.Count > 0) return; var p = new Peer { At = from, Token = token, Nonce = nonce, HeardAt = Now }; Peers.Add(p); Joined?.Invoke(p); }
        else if (kind == Kind.Refuse && r.U64() == Nonce && Peers.Count == 0) Refused?.Invoke(r.Str());
    }
    /// <summary>Who we are when we knock.</summary>
    public readonly ulong Nonce = BitConverter.ToUInt64(RandomNumberGenerator.GetBytes(8));

    void Read(Peer p, ref Unpack r)
    {
        uint packet = r.U32(), heard = r.U32(); int held = r.U16(); uint want = r.U32(); double now = Now;
        if (packet > p.PacketIn) { p.PacketIn = packet; p.LastIn = now; }
        if (heard > 0 && heard <= p.PacketOut && p.PacketOut - heard < 256 && p.SentAt[heard & 255] is var at && at >= 0) { double rtt = Math.Clamp(now - at - held / 1000.0, .0005, 2); p.Rtt += (rtt - p.Rtt) * .1; p.SentAt[heard & 255] = -1; }
        p.Waiting.RemoveAll(c => c.Seq < want);
        while (r.Left > 0)
        {
            int what = r.U8();
            if (what == 1)
            {
                uint seq = r.U32(); bool more = r.U8() != 0; var data = r.Raw(r.U16()).ToArray(); p.Owe = true; if (seq < p.NextIn || seq > p.NextIn + 4096) continue; p.Early[seq] = (data, more);
                while (p.Early.Remove(p.NextIn, out var next)) { p.NextIn++; p.Half.Raw(next.Data); if (p.Half.Length > 1 << 20) throw new FormatException("message too big"); if (next.More) continue; var whole = p.Half.Done(); p.Half.Clear(); Got?.Invoke(p, whole); if (p.Gone) return; }
            }
            else if (what == 2)
            {
                int id = r.U16(), part = r.U8(), parts = r.U8(); var data = r.Raw(r.U16()).ToArray(); if (parts == 0 || part >= parts) return; if (parts == 1) { Got?.Invoke(p, data); if (p.Gone) return; continue; }
                if (!p.Pieces.TryGetValue(id, out var have) || have.Length != parts) { p.Pieces[id] = have = new byte[parts][]; p.Order.Enqueue(id); while (p.Order.Count > 16) p.Pieces.Remove(p.Order.Dequeue()); }
                have[part] = data; if (Array.Exists(have, h => h == null)) continue; p.Pieces.Remove(id); var all = new Pack(); foreach (var h in have) all.Raw(h!); Got?.Invoke(p, all.Done()); if (p.Gone) return;
            }
            else return;
        }
    }

    // ---- sending
    /// <summary>Sends what is waiting. Call it once per picture.</summary>
    public void Flush()
    {
        double now = Now; for (int i = late.Count - 1; i >= 0; i--) if (late[i].T <= now) { Put(late[i].B, late[i].To); late.RemoveAt(i); }
        foreach (var p in Peers)
        {
            double again = Math.Max(.05, p.Rtt * 1.4 + .03); bool open = false; int n = Math.Min(Window, p.Waiting.Count);
            for (int i = 0; i < n; i++)
            {
                var c = p.Waiting[i]; if (c.Sent >= 0 && now - c.Sent < again) continue; Fit(c.Data.Length + 8);
                pack.U8(1).U32(c.Seq).U8(c.More ? 1 : 0).U16(c.Data.Length).Raw(c.Data); c.Sent = now;
            }
            foreach (var (id, part, parts, data) in p.Loose) { Fit(data.Length + 7); pack.U8(2).U16(id).U8(part).U8(parts).U16(data.Length).Raw(data); }
            p.Loose.Clear(); if (!open && (p.Owe || now - p.LastOut > .25)) Open(); if (open) Close();

            void Fit(int size) { if (open && pack.Length + size > Mtu) Close(); if (!open) Open(); }
            void Open()
            {
                open = true; pack.Clear(); uint id = ++p.PacketOut; p.SentAt[id & 255] = now; p.LastOut = now; p.Owe = false;
                pack.U8((int)Kind.Data).U32(p.Token).U32(id).U32(p.PacketIn).U16((int)Math.Min(65535, (now - p.LastIn) * 1000)).U32(p.NextIn);
            }
            void Close() { open = false; Raw(pack.Done(), p.At); }
        }
    }
    /// <summary>Says goodbye (a few times, one may get lost) and closes the line.</summary>
    public void Leave(Peer p) { for (int i = 0; i < 4; i++) { var b = new Pack().U8((int)Kind.Bye).U32(p.Token).Done(); Put(b, p.At); } p.Gone = true; Peers.Remove(p); }
    public void Dispose() { foreach (var p in Peers.ToArray()) Leave(p); socket.Dispose(); }
}
