using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Draws the ways from level to level: the four keys, the doors that slide up, and the golden gates that swing open.</summary>
public sealed partial class GatesView : Node3D
{
    readonly World world; readonly Cards glows;
    readonly Dictionary<int, MeshInstance3D> doors = new(); readonly Dictionary<int, (Node3D West, Node3D East)> golden = new(); readonly Dictionary<int, Node3D> keys = new();
    static Vector3 V(double x, double y, double z) => new((float)x, (float)y, (float)z);

    /// <summary>heaven = where everything goes that is only drawn inside Heaven.</summary>
    public GatesView(World w, LevelMesh mesh, Node3D heaven)
    {
        world = w; var L = w.Level; const double Cs = Level.Cell;
        foreach (var (n, skin) in new[] { (1, "door"), (2, "door"), (5, "flesh_door") })
        {
            var b = new GeoBuf(); GeoSet.Box(b, System.Numerics.Matrix4x4.Identity, 3, 4.2, .32); AddChild(doors[n] = Assets.Node(Assets.FromGeo(b, Assets.Surface(skin))));
        }
        void Put(Node3D to, GeoSet g) { foreach (var ((mat, _, _), b) in g.Bufs) to.AddChild(Assets.Node(Assets.FromGeo(b, Assets.Surface(mat)), !mat.Contains("|n"))); }
        foreach (var (n, (frame, west, east)) in mesh.Golden)
        {
            var home = n == 4 ? heaven : this; var g = L.Stages[n].Gate; Put(home, frame); double z = LevelMesh.DoorZ(g);
            Node3D Half(GeoSet s, int side) { var h = new Node3D { Position = V(g.X + side * Cs / 2, g.Y, z) }; Put(h, s); home.AddChild(h); return h; }
            golden[n] = (Half(west, -1), Half(east, 1));
        }
        for (int n = 1; n <= 5; n++) if (n != 3) (n == 4 ? heaven : this).AddChild(keys[n] = n == 5 ? SkullKey() : n == 4 ? GoldenKey() : IronKey());
        glows = new Cards(new QuadMesh(), Assets.Make("sprite", ("tex", Assets.Tex("glow"))), 16); AddChild(glows.Node);
    }
    static void Bit(Node3D to, Vector3 c, float glow, Action<GeoBuf> make) { var g = new GeoBuf(); make(g); to.AddChild(Assets.Node(Assets.FromGeo(g, Assets.Make("lit", ("tint", c), ("glow", c * glow))))); }
    static void Boxes(GeoBuf g, double deep, params (double W, double H, double X, double Y)[] all) { foreach (var (w, h, x, y) in all) GeoSet.Box(g, GeoSet.Xf(x, y, 0), w, h, deep); }

    /// <summary>The key of the castle and the forest.</summary>
    static Node3D IronKey()
    {
        var k = new Node3D(); Bit(k, new(.92f, .76f, .32f), .42f, g => GeoSet.Torus(g, GeoSet.Xf(0, .2, 0), .11, .03, 6, 10, Math.PI * 2));
        Bit(k, new(.88f, .72f, .3f), .42f, g => Boxes(g, .045, (.045, .4, 0, -.02), (.12, .05, .06, -.17), (.09, .05, .05, -.08))); return k;
    }
    /// <summary>Heaven's: ornate ring, long shaft, big teeth.</summary>
    static Node3D GoldenKey()
    {
        var k = new Node3D { Scale = Vector3.One * 6 };
        Bit(k, new(.98f, .8f, .32f), .12f, g =>
        {
            GeoSet.Torus(g, GeoSet.Xf(0, .28, 0), .13, .035, 8, 18, Math.PI * 2); foreach (double a in new[] { 0, Math.PI / 2 }) GeoSet.Torus(g, GeoSet.Xf(Math.Cos(a) * .13, .28 + Math.Sin(a) * .13, 0), .06, .02, 6, 12, Math.PI * 2);
            Boxes(g, .05, (.05, .5, 0, -.06), (.16, .06, .08, -.26), (.12, .06, .06, -.15), (.07, .08, .02, -.33));
        });
        return k;
    }
    /// <summary>Hell's: a shaft of bone with a grinning skull.</summary>
    static Node3D SkullKey()
    {
        var k = new Node3D { Scale = Vector3.One * 2.6f };
        Bit(k, new(.86f, .8f, .66f), .2f, g =>
        {
            GeoSet.Ball(g, System.Numerics.Matrix4x4.CreateScale(1, 1.05f, 1.1f) * GeoSet.Xf(0, .3, 0), .2, 12, 10); GeoSet.Box(g, GeoSet.Xf(0, .14, .04), .22, .09, .18);
            Boxes(g, .06, (.06, .55, 0, -.2), (.16, .07, .08, -.42), (.12, .07, .06, -.3));
        });
        Bit(k, new(.12f, .05f, .04f), 0, g => { foreach (int s in new[] { -1, 1 }) GeoSet.Ball(g, GeoSet.Xf(s * .075, .32, .17), .05, 8, 6); });
        Bit(k, new(.95f, .92f, .82f), .2f, g => { for (int i = -2; i <= 2; i++) GeoSet.Box(g, GeoSet.Xf(i * .04, .1, .13), .025, .04, .02); }); return k;
    }

    public void Update(double time, double range)
    {
        var L = world.Level; glows.Count = 0; bool Near(double x, double z) => world.Far(x, z) < range;
        void Glow(Vector3 at, double w, double h, float r, float gr, float b, double a) => glows.Add(new Transform3D(Basis.FromScale(new((float)w, (float)h, 1)), at), r, gr, b, (float)a);
        foreach (var (n, door) in doors)
        {
            var g = L.Stages[n].Gate; double z = LevelMesh.DoorZ(g); door.Position = V(g.X, g.Y + 2.1 + Math.Clamp(g.Open, 0, 1) * 4.2, z + .16);
            // the lamp over the door: red while locked, green once you have the key
            if (Near(g.X, g.Z)) Glow(V(g.X, g.Y + 4.4, z + .55), 2, 2, g.Unlocked ? .2f : 1, g.Unlocked ? 1 : .1f, g.Unlocked ? .3f : .05f, (g.Unlocked ? .9 : .45) + .25 * Math.Sin(time * (g.Unlocked ? 6 : 2)));
        }
        foreach (var (n, (west, east)) in golden) { double e = Math.Clamp(L.Stages[n].Gate.Open, 0, 1); e = e * e * (3 - 2 * e); west.Rotation = new(0, (float)(-e * 1.45), 0); east.Rotation = new(0, (float)(e * 1.45), 0); }
        foreach (var (n, key) in keys)
        {
            var s = L.Stages[n]; key.Visible = !s.KeyTaken && Near(s.Key.X, s.Key.Z); if (!key.IsVisibleInTree()) continue;
            var at = key.Position = V(s.Key.X, s.Key.Y + (n == 4 ? 2.55 : .65) + Math.Sin(time * 2 + 1) * .08, s.Key.Z); key.Rotation = new(0, (float)(time * 1.4 + 1), 0);
            if (n == 4) Glow(at, 4.2, 4.2, 1, .88f, .4f, .35);
            else if (n == 5) { Glow(at, 3.12, 3.12, 1, .25f, .1f, .8); Glow(at + new Vector3(0, 3.12f, 0), .91, 7.8, 1, .2f, .05f, .35); }
            else { Glow(at, 2.4, 2.4, 1, .85f, .3f, .8); Glow(at + new Vector3(0, 3, 0), .9, 7, 1, .8f, .25f, .35); }
        }
        glows.Send();
    }
}
