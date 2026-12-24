using System; using System.Collections.Generic; using System.Net; using System.Net.Sockets; using System.Reflection; using System.Threading; using Bloodkeep;
static class Outside
{
    // asks how we look from outside; prints no address
    public static void Run()
    {
        const BindingFlags F = BindingFlags.NonPublic | BindingFlags.Instance; using var l = new Line(false, true); var sock = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp) { Blocking = false }; sock.SendTo(new byte[1], new IPEndPoint(IPAddress.Loopback, 9)); typeof(Line).GetField("socket", F)!.SetValue(l, sock);
        using var f = new Finder(l, Finder.NewCode(), true); var own = (List<IPEndPoint>)typeof(Finder).GetField("own", F)!.GetValue(f)!; double at = -1; while (l.Now < 4) { f.Update(); l.Poll(); if (at < 0 && own.Count > 0) at = l.Now; Thread.Sleep(10); }
        foreach (var o in own) Console.WriteLine($"  kind {(o.Address.GetAddressBytes() is [192, 168, ..] or [10, ..] ? "home network" : "public")}, same address as last {o.Address.Equals(own[^1].Address)}, same port {o.Port == own[^1].Port}, own port {o.Port == ((IPEndPoint)sock.LocalEndPoint!).Port}");
        Console.WriteLine($"outside addresses {own.Count}, first after {at:0.00}s, public {own.TrueForAll(o => o.Address.GetAddressBytes() is not ([192, 168, ..] or [10, ..] or [127, ..]))}, times asked {typeof(Finder).GetField("asks", F)!.GetValue(f)}");
    }
}
