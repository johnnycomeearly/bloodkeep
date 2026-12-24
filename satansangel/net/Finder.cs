using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
namespace Bloodkeep;

/// <summary>Brings two players together who only share a room code. A public message service (ntfy.sh, no account needed, nothing is kept) passes on where each PC can be reached;
/// a public address service (STUN) tells us how our own PC looks from outside. After that the two PCs talk to each other directly.</summary>
public sealed class Finder : IDisposable
{
    public const string Letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; const string Place = "https://ntfy.sh/";
    static readonly (string Host, int Port)[] mirrors = { ("stun.l.google.com", 19302), ("stun.cloudflare.com", 3478) };
    public static string NewCode() => RandomNumberGenerator.GetString(Letters, 6);
    /// <summary>Only for tests: stay on this PC, so nothing about the network is told to anybody.</summary>
    public static bool OnlyThisPc;

    readonly Line link; readonly string id, topic; readonly bool host; readonly byte[] key; static readonly HttpClient web = new(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(10) }) { Timeout = Timeout.InfiniteTimeSpan }; readonly CancellationTokenSource stop = new(); readonly ConcurrentQueue<Action> inbox = new();
    readonly List<IPEndPoint> own = new(); readonly byte[] ticket = RandomNumberGenerator.GetBytes(12); readonly List<IPEndPoint> asked = new(); double askT, offerT; int asks, offers;
    /// <summary>We are listening at the meeting place; it cannot be reached.</summary>
    public bool Ready { get; private set; } public Action? Offline; /// <summary>The other PC can be reached at one of these.</summary>
    public Action<List<IPEndPoint>>? Found;

    /// <summary>host: we open the room with this code. Otherwise we look for it.</summary>
    public Finder(Line l, string code, bool opens)
    {
        link = l; host = opens; id = host ? "host" : RandomNumberGenerator.GetHexString(12, true); var made = Rfc2898DeriveBytes.Pbkdf2(code, "room"u8, 60000, HashAlgorithmName.SHA256, 48); key = made[..32]; topic = "r" + Convert.ToHexString(made.AsSpan(32, 14)).ToLowerInvariant(); if (OnlyThisPc) own.Add(new IPEndPoint(IPAddress.Loopback, l.LocalPort)); else own.AddRange(Near(l.LocalPort));
        l.Other = Mirror; if (!OnlyThisPc) foreach (var (h, port) in mirrors) _ = Task.Run(async () => { try { foreach (var a in await Dns.GetHostAddressesAsync(h, AddressFamily.InterNetwork, stop.Token)) { inbox.Enqueue(() => asked.Add(new IPEndPoint(a, port))); break; } } catch (Exception) { } });
        _ = Task.Run(Listen);
    }
    /// <summary>The addresses of this PC on its own network.</summary>
    public static List<IPEndPoint> Near(int port)
    {
        var all = new List<IPEndPoint>();
        try
        {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue; var ip = n.GetIPProperties(); if (ip.GatewayAddresses.Count == 0) continue;
                foreach (var a in ip.UnicastAddresses) if (a.Address.AddressFamily == AddressFamily.InterNetwork && a.Address.GetAddressBytes() is not [169, 254, ..]) all.Add(new IPEndPoint(a.Address, port));
            }
        }
        catch (NetworkInformationException) { }
        return all;
    }

    /// <summary>Once per picture, on the game's own thread.</summary>
    public void Update()
    {
        while (inbox.TryDequeue(out var a)) a(); double now = link.Now;
        // how do we look from outside? Whoever waits in a room keeps asking, or the router forgets us and shuts the door
        if ((asks < 6 || host) && asked.Count > 0 && now > askT) { askT = now + (asks < 6 ? .5 : 15); asks++; var q = new byte[20]; q[1] = 1; q[4] = 0x21; q[5] = 0x12; q[6] = 0xA4; q[7] = 0x42; ticket.CopyTo(q, 8); foreach (var m in asked) link.Raw(q, m); }
        // looking for a room: tell it where we are, again when we have learned more
        if (!host && Ready && now > offerT && offers < 5) { offerT = now + 3; offers++; Tell("host"); }
    }
    void Mirror(byte[] b)
    {
        if (b.Length < 20 || b[0] != 1 || b[1] != 1 || b[4] != 0x21 || b[5] != 0x12 || b[6] != 0xA4 || b[7] != 0x42 || !b.AsSpan(8, 12).SequenceEqual(ticket)) return;
        for (int i = 20; i + 4 <= b.Length;)
        {
            int type = b[i] << 8 | b[i + 1], len = b[i + 2] << 8 | b[i + 3]; if (i + 4 + len > b.Length) return;
            if (type == 0x20 && len >= 8 && b[i + 5] == 1)
            {
                int port = (b[i + 6] << 8 | b[i + 7]) ^ 0x2112; var a = new[] { (byte)(b[i + 8] ^ 0x21), (byte)(b[i + 9] ^ 0x12), (byte)(b[i + 10] ^ 0xA4), (byte)(b[i + 11] ^ 0x42) }; var me = new IPEndPoint(new IPAddress(a), port);
                if (!own.Contains(me)) { if (own.Count > 5) own.RemoveAt(0); own.Add(me); if (offers > 0) offerT = Math.Min(offerT, link.Now + .1); }
                return;
            }
            i += 4 + len + 3 & ~3;
        }
    }
    /// <summary>Scrambled with the room code, so only somebody who has the code can read where we are.</summary>
    void Tell(string to)
    {
        var plain = JsonSerializer.SerializeToUtf8Bytes(new { from = id, to, at = own.ConvertAll(a => a.ToString()) }); var all = new byte[28 + plain.Length]; RandomNumberGenerator.Fill(all.AsSpan(0, 12));
        using (var aes = new AesGcm(key, 16)) aes.Encrypt(all.AsSpan(0, 12), plain, all.AsSpan(28), all.AsSpan(12, 16)); string text = Convert.ToBase64String(all);
        _ = Task.Run(async () =>
        {
            try { using var m = new HttpRequestMessage(HttpMethod.Post, Place + topic) { Content = new StringContent(text) }; m.Headers.Add("Cache", "no"); m.Headers.Add("Firebase", "no"); using var r = await web.SendAsync(m, stop.Token); }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException) { }
        });
    }
    void Heard(string text)
    {
        try
        {
            var all = Convert.FromBase64String(text); if (all.Length < 30) return; var plain = new byte[all.Length - 28]; using (var aes = new AesGcm(key, 16)) aes.Decrypt(all.AsSpan(0, 12), all.AsSpan(28), all.AsSpan(12, 16), plain);
            using var doc = JsonDocument.Parse(plain); var o = doc.RootElement; string from = o.GetProperty("from").GetString()!, to = o.GetProperty("to").GetString()!; if (from == id || to != (host ? "host" : id)) return; var list = new List<IPEndPoint>();
            foreach (var a in o.GetProperty("at").EnumerateArray()) if (list.Count < 8 && IPEndPoint.TryParse(a.GetString()!, out var ep) && ep.AddressFamily == AddressFamily.InterNetwork && ep.Port > 0) list.Add(ep);
            if (host) Tell(from); Found?.Invoke(list);
        }
        catch (Exception e) when (e is FormatException or CryptographicException or JsonException or InvalidOperationException or KeyNotFoundException or ArgumentNullException) { } // not from us
    }

    /// <summary>Listens at the meeting place, and keeps trying when the connection drops.</summary>
    async Task Listen()
    {
        for (int tries = 0; !stop.IsCancellationRequested; tries++)
        {
            try
            {
                using var limit = CancellationTokenSource.CreateLinkedTokenSource(stop.Token); limit.CancelAfter(9000);
                using var r = await web.GetAsync(Place + topic + "/json", HttpCompletionOption.ResponseHeadersRead, limit.Token); r.EnsureSuccessStatusCode(); using var lines = new StreamReader(await r.Content.ReadAsStreamAsync(limit.Token));
                while (true)
                {
                    limit.CancelAfter(100000); if (await lines.ReadLineAsync(limit.Token) is not { } line) break; // it says something every 45 seconds, even if there is nothing to say
                    using var doc = JsonDocument.Parse(line); string what = doc.RootElement.GetProperty("event").GetString()!;
                    if (what == "open") inbox.Enqueue(() => Ready = true); else if (what == "message" && doc.RootElement.GetProperty("message").GetString() is { } text) inbox.Enqueue(() => Heard(text));
                }
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or IOException or JsonException or InvalidOperationException or KeyNotFoundException) { }
            if (stop.IsCancellationRequested) return; inbox.Enqueue(() => { bool was = Ready; Ready = false; if (!was) Offline?.Invoke(); });
            try { await Task.Delay(Math.Min(15000, 2000 * (tries + 1)), stop.Token); } catch (OperationCanceledException) { return; }
        }
    }
    public void Dispose() { stop.Cancel(); link.Other = null; }
}
