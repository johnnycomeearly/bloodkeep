using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>The map: small in the corner, or big and see-through over the whole screen. You are always in the middle, looking up.
/// It only shows the places you have been near.</summary>
public sealed partial class MapView : Control
{
    static readonly Color P2 = new("5ad4ff"), Wall = new("d9bc8c"), Edge = new(.851f, .737f, .549f, .28f), Pit = new("9e3a2c"), Shut = new("ff3b30"), Open = new("3dff5a"), Key = new("ffd23a"), You = new("ff6a4a"), Shadow = new(0, 0, 0, .55f);
    float Small => W is { Coop: true, Online: false } ? 128 : 176;
    public World? W; public Seat? Seat; public bool Big;
    // lines in cells, made again only when you step into another cell
    readonly List<Vector2> walls = new(), edges = new(), pits = new(); (World?, int, int, bool, int) made;
    public MapView() { MouseFilter = MouseFilterEnum.Ignore; ClipContents = true; }
    /// <summary>Puts it in its place on a screen of this size, and draws it again.</summary>
    public void Tick(Vector2 screen)
    {
        Size = Big ? screen : Vector2.One * Small; Position = Big ? Vector2.Zero : W is { Coop: true, Online: false } ? new Vector2(screen.X - 12 - Small, 40) : new Vector2(screen.X - 24 - Small, 56); ShowBehindParent = !Big; QueueRedraw(); // the level banner goes over the small one
    }
    void Make(int cx, int cz, int r)
    {
        var now = (W, cx, cz, Big, W!.ExploredCount); if (now == made) return;
        made = now; walls.Clear(); edges.Clear(); pits.Clear(); var l = W.Level; var ex = W.Explored; if (ex.Length == 0) return;
        bool Seen(int x, int z) => l.InBounds(x, z) && ex[l.Idx(x, z)] == 1;
        for (int z = cz - r; z <= cz + r; z++) for (int x = cx - r; x <= cx + r; x++)
        {
            if (!Seen(x, z) || l.IsSolid(x, z)) continue; bool pit = l.IsPit(x, z);
            void Side(int nx, int nz, Vector2 a, Vector2 b)
            {
                if (l.IsSolid(nx, nz)) { walls.Add(a); walls.Add(b); return; }
                if (!Seen(nx, nz)) { edges.Add(a); edges.Add(b); }
                if (pit && !l.IsPit(nx, nz)) { pits.Add(a); pits.Add(b); }
            }
            Vector2 p00 = new(x, z), p10 = new(x + 1, z), p01 = new(x, z + 1), p11 = new(x + 1, z + 1);
            Side(x, z - 1, p00, p10); Side(x, z + 1, p01, p11); Side(x - 1, z, p00, p01); Side(x + 1, z, p10, p11);
        }
    }
    public override void _Draw()
    {
        if (W == null || Seat == null) return;
        var p = Seat.P; var z = Size; float px = Math.Min(z.X, z.Y) / (Big ? 60 : 34), thin = Big ? 2.2f : 1.4f; var me = new Vector2((float)(p.X / Level.Cell), (float)(p.Z / Level.Cell));
        if (!Big) DrawRect(new Rect2(Vector2.Zero, z), new Color(10 / 255f, 8 / 255f, 6 / 255f, .5f));
        Make((int)MathF.Floor(me.X), (int)MathF.Floor(me.Y), (int)MathF.Ceiling(z.Length() / 2 / px) + 1);
        var turn = new Transform2D((float)(-Math.PI / 2 - Math.Atan2(-Math.Cos(p.Yaw), -Math.Sin(p.Yaw))), z / 2);
        Vector2 At(Vector2 cell) => turn * ((cell - me) * px);
        for (int pass = Big ? 0 : 1; pass < 2; pass++) // the big one has a dark edge round everything, so you can read it on any background
        {
            bool dark = pass == 0; float more = dark ? 3 : 0;
            void Lines(List<Vector2> l, Color c, bool caps)
            {
                if (l.Count == 0) return; var at = new Vector2[l.Count]; float cap = caps ? thin / 2 / px : 0;
                for (int i = 0; i < at.Length; i += 2) { var o = (l[i + 1] - l[i]) * cap; at[i] = At(l[i] - o); at[i + 1] = At(l[i + 1] + o); }
                DrawMultiline(at, dark ? Shadow with { A = Shadow.A * c.A } : c, thin + more, true);
            }
            Lines(walls, Wall, true); Lines(edges, Edge, false); Lines(pits, Pit, true);
            foreach (var s in W.Level.Stages)
            {
                if (s == null) continue; var g = s.Gate;
                if (g.Seen)
                {
                    float wide = Math.Max(4, px * .6f); var c = dark ? Shadow : g.Unlocked ? Open : Shut; var mid = new Vector2((float)(g.X / Level.Cell), (float)(g.Z / Level.Cell)); Vector2 a = At(mid - new Vector2(.75f, 0)), b = At(mid + new Vector2(.75f, 0));
                    DrawLine(a, b, c, wide + more, true); if (!dark) { DrawCircle(a, wide / 2, c, true, -1, true); DrawCircle(b, wide / 2, c, true, -1, true); }
                }
                if (s.Index == 3 || s.KeyTaken || !s.KeySeen) continue;
                float ks = Math.Max(1, px / 5); var key = new Vector2((float)(s.Key.X / Level.Cell), (float)(s.Key.Z / Level.Cell)); var kc = dark ? Shadow : Key;
                Vector2 K(float x, float y) => At(key) + turn.BasisXform(new Vector2(x, y) * ks);
                DrawArc(K(0, -3), 2.6f * ks, 0, MathF.Tau, 24, kc, 2 + more, true); DrawLine(K(0, -.4f), K(0, 5), kc, 2 + more, true); DrawLine(K(0, 2.6f), K(2.2f, 2.6f), kc, 2 + more, true); DrawLine(K(0, 4.6f), K(2.2f, 4.6f), kc, 2 + more, true);
            }
            // the other player is a dot
            if (W.Coop && W.Seats[1 - Seat.Id].P is { Alive: true } q) DrawCircle(At(new((float)(q.X / Level.Cell), (float)(q.Z / Level.Cell))), (Big ? 5.5f : 3.6f) + more / 2, dark ? Shadow : Seat.Id == 0 ? P2 : You, true, -1, true);
            float ms = Big ? 1.8f : 1; var arrow = new[] { new Vector2(0, -7), new(5, 5), new(0, 2), new(-5, 5) }; for (int i = 0; i < 4; i++) arrow[i] = z / 2 + arrow[i] * ms;
            if (dark) DrawPolyline(new[] { arrow[0], arrow[1], arrow[2], arrow[3], arrow[0] }, Shadow, 4, true); else DrawColoredPolygon(arrow, Seat.Id == 0 ? You : P2);
        }
        if (!Big) DrawRect(new Rect2(new Vector2(.5f, .5f), z - Vector2.One), new Color("49372a"), false, 1);
    }
}
