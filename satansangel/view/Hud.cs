using System;
using Godot;
namespace Bloodkeep;

/// <summary>The few things on screen: aim cross, health, shells, wings, and the red flash when you are hurt.</summary>
public sealed partial class Hud : Control
{
    public World? W; public bool Pad; double hitT, msgT; bool crit; float hurt, gap = 5; string msg = "";
    static readonly Color Cross = new("f1d6a7"), Number = new("f1d4a4"), Label = new("b49678"), Low = new("e2573d"), Bar = new("d8b473"), Lock = new("f6c343"), Note = new("f3d9a8");
    public Hud() { MouseFilter = MouseFilterEnum.Ignore; SetAnchorsPreset(LayoutPreset.FullRect); }
    public void Hit(bool c) { crit = c; hitT = c ? .22 : .14; }
    public void Say(string text) { msg = text; msgT = 1.6; }
    public void Hurt(double dmg) => hurt = Math.Max(hurt, (float)Math.Min(1, .35 + dmg * .02));
    public void Tick(double dt) { hitT = Math.Max(0, hitT - dt); msgT = Math.Max(0, msgT - dt); hurt = Math.Max(0, hurt - (float)dt * 1.6f); QueueRedraw(); }
    void Text(string s, Vector2 at, int size, Color c, HorizontalAlignment a = HorizontalAlignment.Left)
    {
        var f = ThemeDB.FallbackFont; float w = f.GetStringSize(s, HorizontalAlignment.Left, -1, size).X; at.X -= a == HorizontalAlignment.Right ? w : a == HorizontalAlignment.Center ? w / 2 : 0;
        DrawString(f, at + new Vector2(0, 2), s, HorizontalAlignment.Left, -1, size, new Color(0, 0, 0, .9f * c.A)); DrawString(f, at, s, HorizontalAlignment.Left, -1, size, c);
    }
    public override void _Draw()
    {
        if (W == null) return;
        var p = W.Player; var z = Size; var m = (z / 2).Floor();
        if (p.BloodDrown) DrawRect(new Rect2(Vector2.Zero, z), new Color(.35f, 0, 0, .72f));
        if (p.AcidSubmerged) DrawRect(new Rect2(Vector2.Zero, z), new Color(.247f, .636f, .22f, .84f));
        if (hurt > 0) for (int i = 0; i < 12; i++) DrawRect(new Rect2(Vector2.One * i * 9, z - Vector2.One * i * 18), new Color(.6f, .02f, .02f, hurt * .5f * (1 - i / 12f)), false, 9);
        if (p.Alive && W.Exec == null)
        {
            gap += ((W.Hook.AimLock ? 3 : 5) - gap) * .3f; var cross = W.Hook.AimLock ? Lock : Cross; float g = gap + (float)Math.Min(14, p.KickPitch * 70);
            foreach (var d in new[] { Vector2.Up, Vector2.Down, Vector2.Left, Vector2.Right })
            {
                Vector2 a = m + d * g, b = m + d * (g + 7); DrawLine(a, b, new Color(0, 0, 0, .6f), 4); DrawLine(a, b, cross, 2);
                if (hitT > 0) { var o = new Vector2(d.X + d.Y, d.Y - d.X); DrawLine(m + o * 6, m + o * 11, crit ? Low : Colors.White, 2); }
            }
            DrawRect(new Rect2(m - Vector2.One, Vector2.One * 2), Low);
        }
        if (msgT > 0) Text(msg, new(m.X, z.Y * .12f + 18), 20, Note with { A = (float)Math.Min(1, msgT * 1.4) }, HorizontalAlignment.Center);
        float by = z.Y - 28; int hp = (int)Math.Ceiling(p.Health);
        Text("HEALTH", new(28, by - 44), 12, Label); Text(hp.ToString(), new(28, by), 44, hp <= 30 ? Low : Number);
        Text("AMMO", new(z.X - 28, by - 44), 12, Label, HorizontalAlignment.Right); Text(p.Shells.ToString(), new(z.X - 28, by), 44, p.Shells <= 3 ? Low : Number, HorizontalAlignment.Right);
        Text("WINGS", new(m.X, by - 12), 12, Label, HorizontalAlignment.Center); DrawRect(new Rect2(m.X - 88, by - 6, 176, 6), new Color(.055f, .035f, .03f, .85f)); DrawRect(new Rect2(m.X - 88, by - 6, 176 * (float)(p.WingEnergy / WingCfg.MaxEnergy), 6), Bar);
        if (!p.Alive) { DrawRect(new Rect2(Vector2.Zero, z), new Color(.12f, 0, 0, (float)Math.Min(.6, p.DeathT * .4))); if (p.DeathT > 1.2) { Text("YOU DIED", new(m.X, m.Y - 10), 64, Low, HorizontalAlignment.Center); Text(Pad ? "Press A to try again" : "Click to try again", new(m.X, m.Y + 34), 20, Label, HorizontalAlignment.Center); } }
    }
}
