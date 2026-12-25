using System;
using Godot;
namespace Bloodkeep;

/// <summary>The few things on screen: aim cross, health, shells, wings, and the red flash when you are hurt.</summary>
public sealed partial class Hud : Control
{
    public World? W; public Seat? Seat; readonly int id; public float White; double hitT, msgT, bannerT, keyT; bool crit; float hurt, gap = 5; string msg = "", banner = "";
    static readonly Color Cross = new("f1d6a7"), Number = new("f1d4a4"), Label = new("b49678"), Low = new("e2573d"), Bar = new("d8b473"), Lock = new("f6c343"), Note = new("f3d9a8");
    public readonly MapView Map = new();
    public Hud(int id) { this.id = id; AddChild(Map); MouseFilter = MouseFilterEnum.Ignore; SetAnchorsPreset(LayoutPreset.FullRect); }
    /// <summary>The second player has no controller yet.</summary>
    public bool NoPad;
    public void Hit(bool c) { crit = c; hitT = c ? .22 : .14; }
    public void Say(string text) { msg = text; msgT = 1.6; }
    public static readonly Font Bold = new SystemFont { FontNames = new[] { "Georgia", "Times New Roman", "DejaVu Serif", "Liberation Serif", "serif" }, FontWeight = 700 };
    /// <summary>The line at the top when you come into a level.</summary>
    public void Banner()
    {
        var l = W!.Level; bannerT = 0; if (W.Match != null || l.Index != 3 && l.Now.KeyTaken) return;
        banner = l.Index == 3 ? "Forget about a key! Just get to the top!" : "Get the key and get out alive!"; bannerT = 7;
    }
    public void Hurt(double dmg) => hurt = Math.Max(hurt, (float)Math.Min(1, .35 + dmg * .02));
    public void Tick(double dt) { hitT = Math.Max(0, hitT - dt); msgT = Math.Max(0, msgT - dt); bannerT = Math.Max(0, bannerT - dt); keyT = W is { HasKey: true } ? keyT + dt : 0; hurt = Math.Max(0, hurt - (float)dt * 1.6f); QueueRedraw(); Map.W = W; Map.Seat = Seat; Map.Tick(Size); }
    void Text(string s, Vector2 at, int size, Color c, HorizontalAlignment a = HorizontalAlignment.Left)
    {
        var f = ThemeDB.FallbackFont; float w = f.GetStringSize(s, HorizontalAlignment.Left, -1, size).X; at.X -= a == HorizontalAlignment.Right ? w : a == HorizontalAlignment.Center ? w / 2 : 0;
        DrawString(f, at + new Vector2(0, 2), s, HorizontalAlignment.Left, -1, size, new Color(0, 0, 0, .9f * c.A)); DrawString(f, at, s, HorizontalAlignment.Left, -1, size, c);
    }
    /// <summary>You are burning: flames lick up from the bottom of the screen, the edges glow.</summary>
    static readonly Gradient flame = new() { Offsets = new[] { 0, .35f, .75f, 1 }, Colors = new[] { new Color(1, .88f, .43f, .72f), new Color(1, .45f, .07f, .55f), new Color(.84f, .13f, .02f, .28f), new Color(.7f, .05f, 0, 0) } };
    GradientTexture2D? edge;
    void Fire(Vector2 z, double k, double time)
    {
        float a = (float)(Math.Min(1, .45 + k * .55) * k);
        edge ??= new GradientTexture2D { Width = 256, Height = 256, Fill = GradientTexture2D.FillEnum.Radial, FillFrom = new(.5f, .5f), FillTo = new(1, .5f), Gradient = new Gradient { Offsets = new[] { .21f, .67f, 1 }, Colors = new[] { new Color(1, .43f, .06f, 0), new Color(1, .32f, .05f, .18f), new Color(.73f, .09f, .02f, .62f) } } };
        DrawTextureRect(edge, new Rect2(z / 2 - Vector2.One * z.X * .65f, Vector2.One * z.X * 1.3f), false, new Color(1, 1, 1, a));
        float ux = z.X / 256, uy = z.Y / 144;
        for (int i = 0; i < 18; i++)
        {
            double u = (i + .5) / 18, phase = time * (9.5 + i % 5 * 1.7) + i * 2.13; float sway = (float)Math.Sin(phase * .85) * 8 * ux, h = (float)((26 + 24 * (.5 + .5 * Math.Sin(phase))) * k * (1 + .85 * Math.Pow(Math.Abs(u * 2 - 1), 1.8))) * uy, x = (float)u * z.X, w = z.X / 18 * (float)(1.55 + .3 * Math.Cos(phase * 1.2));
            // both sides curve in to the tip; yellow at the foot, then orange, red and nothing
            Vector2 tip = new(x + sway, z.Y - h), last0 = default, last1 = default; Color was = default;
            for (int j = 0; j <= 8; j++)
            {
                float q = j / 8f; Vector2 Side(int s) => new Vector2(x + s * w * .55f, z.Y + 4 * uy).Lerp(new(x + s * w * .25f + sway * .5f, z.Y - h * .55f), q).Lerp(new Vector2(x + s * w * .25f + sway * .5f, z.Y - h * .55f).Lerp(tip, q), q);
                Vector2 l = Side(-1), r = Side(1); var now = flame.Sample(Math.Clamp((z.Y - l.Y) / h, 0, 1)); now.A *= a;
                if (j == 8) DrawPolygon(new[] { last0, last1, tip }, new[] { was, was, now }); else if (j > 0) DrawPolygon(new[] { last0, last1, r, l }, new[] { was, was, now, now });
                (last0, last1, was) = (l, r, now);
            }
        }
        for (int i = 0; i < 14; i++)
        {
            double t = (time * (.7 + i % 4 * .22) + i * .37) % 1; double ex = ((i * 53.7 + Math.Sin(time * 5 + i) * 14) % 256 + 256) % 256;
            DrawRect(new Rect2((float)ex * ux, z.Y - (float)(t * .85) * z.Y, 1.6f * ux, 1.6f * uy), new Color(1, .84f, .43f, (float)(Math.Sin(t * Math.PI) * k * .85)));
        }
    }
    static string Clock(double s) { int n = (int)Math.Ceiling(Math.Max(0, s)); return $"{n / 60}:{n % 60:00}"; }
    /// <summary>A deathmatch: the clock, who leads, the arms and legs you still have, the harpoon, and whose eyes you look through while you are dead.</summary>
    void Match(Player p, Vector2 z, Vector2 m, float by)
    {
        const HorizontalAlignment mid = HorizontalAlignment.Center, right = HorizontalAlignment.Right; var w = W!; double left = World.MatchTime - w.Clock; bool two = w.Shared; float half = two ? 88 : 104, mark = two ? 50 : 62, x0 = two ? 10 : 18, wide = two ? 156 : 226, rim = two ? 18 : 28; // narrower when the screen is shared
        var top = new Rect2(m.X - half, 10, half * 2, 30); DrawRect(top, new Color("0d0807") with { A = .82f }); DrawRect(top, new Color(left <= 30 ? "7c2a22" : "4a3526"), false, 1); Text(Clock(left), new(m.X - mark, 31), 18, left <= 30 ? Low : Number, mid); Text($"FIRST TO {World.KillLimit}", new(m.X + 34, 30), 13, Label, mid);
        float y = 24; Text("DEATHMATCH", new(x0 + 8, y), 13, Label); Text("K / D", new(x0 + wide - 8, y), 13, Label, right); int rank = 0;
        foreach (var s in w.Standings)
        {
            bool me = s == Seat; float a = s.P.Alive ? 1 : .62f; var r = new Rect2(x0, y + 8, wide, 24); DrawRect(r, new Color(me ? "30180e" : "0d0807") with { A = .85f * a }); DrawRect(r, new Color(me ? "b48948" : "2c211a") with { A = a }, false, 1);
            Text($"#{++rank} {World.Label(s)}{(me ? " (YOU)" : "")}", new(x0 + 8, y + 25), 14, new Color(me ? "f6d99c" : "d6b078") with { A = a }); Text($"{s.P.Kills} / {s.P.Deaths}", new(x0 + wide - 8, y + 25), 14, new Color("f1d4a4") with { A = a }, right); y += 27;
        }
        // arms and legs, struck through when they are gone
        float x = rim; foreach (var (part, name) in new[] { (Part.ArmL, "L ARM"), (Part.ArmR, "R ARM"), (Part.LegL, "L LEG"), (Part.LegR, "R LEG") })
        {
            bool gone = p.Lost(part); var r = new Rect2(x, by - 90, 54, 20); DrawRect(r, new Color(gone ? "2a0b09" : "0d0807") with { A = .85f }); DrawRect(r, new Color(gone ? "a8332b" : "4a3526"), false, 1); Text(name, new(x + 27, by - 75), 12, gone ? Low : Label, mid); if (gone) DrawLine(new(x + 4, by - 80), new(x + 50, by - 80), Low, 2); x += 58;
        }
        var h = Seat!.Hook; bool aim = h.Phase == Harpoon.Phases.Aiming, idle = h.Phase == Harpoon.Phases.Idle; var col = !p.HasArmR ? Low : aim ? Lock : idle && h.Cooldown > 0 ? new Color("c97848") : Bar;
        double full = !p.HasArmR ? 0 : h.Cooldown > 0 ? 1 - h.Cooldown / h.CooldownMax : aim || idle ? Seat.Focus / World.FocusMax : 1; float bx = z.X - rim - 130;
        Text("HARPOON", new(bx, by - 78), 12, Label); Text(!p.HasArmR ? "ARM LOST" : aim ? h.Carry != null ? "LAUNCH LIMB" : "AIMING" : !idle ? "ACTIVE" : h.Carry != null ? "LIMB LOADED" : "READY", new(z.X - rim, by - 94), 12, col, right); DrawRect(new Rect2(bx, by - 72, 130, 6), new Color(.055f, .035f, .03f, .85f)); DrawRect(new Rect2(bx, by - 72, 130 * (float)Math.Clamp(full, 0, 1), 6), col);
        if (p.Alive || w.Won || two) return;
        string back = $"RESPAWNING IN {Math.Max(1, Math.Ceiling(Seat.RespawnT))}S", who = w.Lead == Seat ? "" : " · SPECTATING " + World.Label(w.Lead); var box = new Rect2(m.X - 210, z.Y * .7f - 26, 420, 56);
        DrawRect(box, new Color("140908") with { A = .92f }); DrawRect(box, new Color("7c2a22"), false, 1); Text(back + who, new(m.X, box.Position.Y + 24), 17, new Color("f2c98a"), mid); if (who != "") Text("Click or \u25C0 \u25B6 to switch camera", new(m.X, box.Position.Y + 45), 13, Label, mid);
    }
    public override void _Draw() { if (W != null && Seat != null) W.As(Seat, Paint); }
    void Paint()
    {
        bool two = W!.Shared, split = W.Split;
        var p = W.Player; var z = Size; var m = (z / 2).Floor();
        if (p.BloodDrown) DrawRect(new Rect2(Vector2.Zero, z), new Color(.35f, 0, 0, .72f));
        if (p.AcidSubmerged) DrawRect(new Rect2(Vector2.Zero, z), new Color(.247f, .636f, .22f, .84f));
        if (White > 0) DrawRect(new Rect2(Vector2.Zero, z), new Color(.97f, .98f, 1, White));
        if (W.Scene is { } scene) { float f = (float)scene.Fade; var c = new Color(.55f * (1 - f), .02f * (1 - f), 0).LinearToSrgb(); c.A = (float)Math.Min(1, Math.Max(f, scene.Red * .55)); DrawRect(new Rect2(Vector2.Zero, z), c); }
        if (p.Alive && p.BurnT > 0) Fire(z, Math.Min(1, p.BurnT / 1.4), W.Time);
        if (hurt > 0) for (int i = 0; i < 12; i++) DrawRect(new Rect2(Vector2.One * i * 9, z - Vector2.One * i * 18), new Color(.6f, .02f, .02f, hurt * .5f * (1 - i / 12f)), false, 9);
        if (p.Alive && W.Exec == null)
        {
            bool aim = W.Hook.Phase == Harpoon.Phases.Aiming; gap += ((W.Hook.AimLock || aim ? 3 : 5) - gap) * .3f; var cross = W.Hook.AimLock || aim ? Lock : Cross; float g = gap + (float)Math.Min(14, p.KickPitch * 70);
            foreach (var d in new[] { Vector2.Up, Vector2.Down, Vector2.Left, Vector2.Right })
            {
                Vector2 a = m + d * g, b = m + d * (g + 7); DrawLine(a, b, new Color(0, 0, 0, .6f), 4); DrawLine(a, b, cross, 2);
                if (hitT > 0) { var o = new Vector2(d.X + d.Y, d.Y - d.X); DrawLine(m + o * 6, m + o * 11, crit ? Low : Colors.White, 2); }
            }
            DrawRect(new Rect2(m - Vector2.One, Vector2.One * 2), Low);
        }
        if (W.Boss is { Alive: true } boss && boss.State != "dormant")
        {
            // Satan's health
            float bw = two ? Math.Min(360, z.X * .6f) : Math.Min(520, z.X * .7f), x0 = m.X - bw / 2; Text("S A T A N", new(m.X, 56), 13, new Color("e0482e"), HorizontalAlignment.Center);
            DrawRect(new Rect2(x0, 62, bw, 9), new Color(.07f, .03f, .024f, .85f)); DrawRect(new Rect2(x0, 62, bw * (float)Math.Clamp(boss[Part.Torso].Hp / boss[Part.Torso].Max, 0, 1), 9), new Color("bb3818")); DrawRect(new Rect2(x0, 62, bw, 9), new Color("5a1d14"), false, 1);
        }
        if (msgT > 0) Text(msg, new(m.X, z.Y * (split ? .3f : .12f) + 18), split ? 16 : 20, Note with { A = (float)Math.Min(1, msgT * 1.4) }, HorizontalAlignment.Center);
        // everything a bit smaller when the screen is shared
        float rim = two ? 18 : 28, by = z.Y - (two ? 16 : 28), wing = two ? 112 : 176; int hp = (int)Math.Ceiling(p.Health), big = two ? 32 : 44;
        Text("HEALTH", new(rim, by - big), 12, Label); Text(hp.ToString(), new(rim, by), big, hp <= 30 ? Low : Number);
        Text("AMMO", new(z.X - rim, by - big), 12, Label, HorizontalAlignment.Right); Text(p.HasArmR ? p.Shells.ToString() : "LOST", new(z.X - rim, by), p.HasArmR ? big : 32, p.Shells <= 3 || !p.HasArmR ? Low : Number, HorizontalAlignment.Right);
        Text(p.Crawling ? "CRAWLING" : "WINGS", new(m.X, by - 12), 12, Label, HorizontalAlignment.Center); DrawRect(new Rect2(m.X - wing / 2, by - 6, wing, 6), new Color(.055f, .035f, .03f, .85f)); DrawRect(new Rect2(m.X - wing / 2, by - 6, wing * (float)(p.WingEnergy / WingCfg.MaxEnergy), 6), Bar);
        if (two)
        {
            var tag = split ? new Rect2(z.X - 46, 10, 34, 20) : new Rect2(12, 10, 34, 20); DrawRect(tag, new Color(id == 0 ? "260e0c" : "0e1826") with { A = .88f }); DrawRect(tag, new Color(id == 0 ? "9e2b22" : "488ab8"), false, 1); Text(id == 0 ? "P1" : "P2", new(tag.Position.X + 17, 25), 13, new Color(id == 0 ? "f6c78d" : "8ad9ff"), HorizontalAlignment.Center);
            if (NoPad) Text("CONNECT GAMEPAD FOR P2", split ? new(m.X, 58) : new(z.X - 12, 25), 13, new Color("e8c68e"), split ? HorizontalAlignment.Center : HorizontalAlignment.Right);
            if (!p.Alive && !W.Dead && !W.Won)
            {
                string back = $"FALLEN · RESPAWNING IN {Math.Max(1, Math.Ceiling(Seat!.RespawnT))}S"; DrawRect(new Rect2(Vector2.Zero, z), new Color(.05f, .016f, .016f, .6f)); float bw = ThemeDB.FallbackFont.GetStringSize(back, HorizontalAlignment.Left, -1, 17).X + 40; var box = new Rect2(m.X - bw / 2, m.Y - 20, bw, 40);
                DrawRect(box, new Color("140908") with { A = .92f }); DrawRect(box, new Color("7c2a22"), false, 1); Text(back, new(m.X, m.Y + 6), 17, new Color("f2c98a"), HorizontalAlignment.Center);
            }
        }
        if (W.Online && W.Coop && !p.Alive && !W.Dead && !W.Won) { DrawRect(new Rect2(Vector2.Zero, z), new Color(.05f, .016f, .016f, .6f)); Text($"FALLEN · RESPAWNING IN {Math.Max(1, Math.Ceiling(Seat!.RespawnT))}S", new(m.X, m.Y + 6), 20, new Color("f2c98a"), HorizontalAlignment.Center); }
        if (W.Match != null) Match(p, z, m, by);
        if (W.HasKey)
        {
            // the key you carry: gold, brighter in Heaven, bone in hell; it pops in when you take it
            double u = Math.Min(1, keyT / .35), pop = u < 1 ? 1 + 2.7 * Math.Pow(u - 1, 3) + 1.7 * Math.Pow(u - 1, 2) : 1; float q = (float)((two ? .85 : 1.15) * Math.Max(0, pop)); var gold = new Color(W.Level.IsHeaven ? "ffe38a" : W.Level.IsHell ? "e6dcc4" : "e8b84e"); Vector2 mid = new(m.X, by - 50);
            Vector2 At(float x, float y) => mid + new Vector2(x - 27, y - 11) * q;
            foreach (var (o, c) in new[] { (new Vector2(0, 2), new Color(0, 0, 0, .8f)), (Vector2.Zero, gold) })
            {
                DrawArc(At(10, 11) + o, 6.5f * q, 0, MathF.Tau, 24, c, 3.2f * q); DrawCircle(At(10, 11) + o, 2 * q, c); DrawLine(At(16.5f, 11) + o, At(48, 11) + o, c, 3.4f * q);
                DrawLine(At(38, 11) + o, At(38, 18) + o, c, 3.2f * q); DrawLine(At(44.5f, 11) + o, At(44.5f, 17) + o, c, 3.2f * q); DrawLine(At(22, 9) + o, At(22, 13) + o, c with { A = c.A * .6f }, 2 * q);
            }
        }
        if (bannerT > 0 && p.Alive && !W.Won && W.Scene == null)
        {
            float fade = (float)Math.Min(1, Math.Min(bannerT, 7 - bannerT)); int size = (int)Math.Clamp(z.X * .052, 26, 64); float wide = Bold.GetStringSize(banner, HorizontalAlignment.Left, -1, size).X; float room = two ? z.X - 304 : z.X * .92f; if (wide > room) { size = (int)(size * room / wide); wide = room; } // clear of the map
            var at = new Vector2(m.X - wide / 2, z.Y * .09f + size); DrawStringOutline(Bold, at, banner, HorizontalAlignment.Left, -1, size, size / 5, new Color(0, 0, 0, .55f * fade)); DrawString(Bold, at + new Vector2(0, 3), banner, HorizontalAlignment.Left, -1, size, new Color(0, 0, 0, .95f * fade)); DrawString(Bold, at, banner, HorizontalAlignment.Left, -1, size, new Color("f4c855") with { A = fade });
        }
    }
}
