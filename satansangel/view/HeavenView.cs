using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Draws the Golden Clouds: puffs and mist, the sea of clouds below, God on the throne, and the bright fog behind the two golden gates. From outside Heaven only the fog is there.</summary>
public sealed partial class HeavenView : Node3D
{
    uint seen = 1; readonly World world; readonly Cards glows, blaze; readonly MeshInstance3D halo, sea; readonly Vector3 god;
    /// <summary>Everything in Heaven itself.</summary>
    public readonly Node3D Realm = new();
    readonly Dictionary<int, (Node3D Node, ShaderMaterial Fog, ShaderMaterial Beam)> veils = new();
    static Vector3 V(double x, double y, double z) => new((float)x, (float)y, (float)z);
    static ShaderMaterial Shine(float r, float g, float b) => Assets.Make("lit", ("tint", Vector3.Zero), ("glow", new Vector3(r, g, b)), ("shine", 0f));

    public HeavenView(World w, LevelMesh mesh)
    {
        world = w; var L = w.Level; var g = L.Stages[4].Gate; double cs = Level.Cell; AddChild(Realm);
        ForestView.Put(Realm, mesh.Clouds, LevelMesh.PuffShape(), Assets.Make("puff", ("tex", Assets.Tex("floor_cloud")), ("tint", new Vector3(.92f, .93f, .97f))), false);
        var mist = new Cards(new QuadMesh { Size = Vector2.One }, Assets.Make("cloud_puff", ("tex", Puff())), Math.Max(1, mesh.Mist.Count));
        foreach (var p in mesh.Mist) mist.Add(new Transform3D(Basis.Identity, new(p.At.X, p.At.Y, p.At.Z)), p.Seed, p.Size, 0, 0);
        mist.Send(); Realm.AddChild(mist.Node);
        double mx = 0, mz = 0; int n = 0; foreach (var r in L.Regions) if (r.Theme == "cloud") { mx += (r.X + r.W / 2.0) * cs; mz += (r.Z + r.H / 2.0) * cs; n++; }
        sea = Assets.Node(new PlaneMesh { Size = Vector2.One * 5200, Material = Assets.Make("cloud_sea", ("tex", Assets.Tex("floor_cloud"))) }, false); sea.Position = V(mx / n, g.Y - 3, mz / n); Realm.AddChild(sea);
        // God, 3.6 times as tall as you, inside a thin shell of light
        var hall = L.Regions.Find(r => r.Level == 4 && r.Id == "throne_room")!; god = V((hall.X + hall.W / 2.0) * cs, hall.Floor, (hall.Z + 1.7) * cs);
        var body = Assets.ModelMesh("god", s => s == "eye" ? Shine(.25f, .38f, .6f) : Assets.Make("lit", ("tex", Assets.Tex("floor_cloud")), ("tint", s switch { "robe" => new Vector3(1.12f, 1.1f, 1.05f), "skin" => new(1, .78f, .62f), "hair" => new(.82f, .62f, .38f), "sash" => new(.85f, .08f, .06f), _ => new(.3f, .2f, .14f) })));
        ShaderMaterial aura = Assets.Make("aura"), none = Assets.Make("aura", ("strength", 0f));
        for (int k = 0; k < 2; k++)
        {
            var m = Assets.Node(body, k == 0); m.Transform = new Transform3D(new Basis(Vector3.Up, MathF.PI).Scaled(Vector3.One * 3.6f), god + V(0, 2, -.53)); Realm.AddChild(m);
            for (int s = 0; k == 1 && s < body.GetSurfaceCount(); s++) m.SetSurfaceOverrideMaterial(s, Assets.Model("god")[s].Mat is "eye" or "dark" ? none : aura);
        }
        var ring = new GeoBuf(); GeoSet.Torus(ring, System.Numerics.Matrix4x4.Identity, 1.3, .12, 8, 32, Math.PI * 2);
        halo = Assets.Node(Assets.FromGeo(ring, Shine(1.5f, 1.29f, .675f)), false); halo.Position = god + V(0, 8.3, -1.3); Realm.AddChild(halo);

        // twelve sheets of fog behind each golden gate
        foreach (int level in new[] { 3, 4 })
        {
            g = L.Stages[level].Gate; var at = new Node3D(); (level == 4 ? Realm : this).AddChild(at);
            var v = LevelMesh.Veil(g); double fw = v.X1 - v.X0 + 6, fh = v.Y1 - v.Y0 + 3, my = (v.Y0 + v.Y1) / 2;
            var fog = Assets.Make("veil", ("half_size", new Vector2((float)fw / 2, (float)fh / 2)), ("open_half", new Vector2((float)cs / 2 + .6f, (float)(v.Y1 - v.Y0) / 2 + .6f)), ("open_mid", new Vector2(0, -1)));
            fog.RenderPriority = 1; // hides every glow behind it
            var sheet = new QuadMesh { Size = new((float)fw, (float)fh), Material = fog };
            for (int k = 0; k < 12; k++)
            {
                double t = k / 11.0; var m = Assets.Node(sheet, false); m.Position = V(g.X, my + 1, v.Z1 - .2 - t * (v.Z1 - v.Z0 - .4)); at.AddChild(m);
                m.SetInstanceShaderParameter("seed", (float)(k * 7.31 + level * 3.1)); m.SetInstanceShaderParameter("deep", (float)Math.Sin(t * Math.PI)); m.SetInstanceShaderParameter("solid", t is > .25 and < .75 ? 1f : 0f);
            }
            var beam = Assets.Make("veil_beam"); beam.RenderPriority = 2; var cone = new GeoBuf(); GeoSet.Cylinder(cone, System.Numerics.Matrix4x4.Identity, 2.2, 5.5, 12, 16, true); var light = Assets.FromGeo(cone, beam);
            foreach (var (x, y) in new[] { (0, 0), (-1.2, -.8), (1.2, -.6) }) { var m = Assets.Node(light, false); m.Transform = new Transform3D(Assets.Rot(-Math.PI / 2 + .12, 0, 0), V(g.X + x, my - 1 + y, v.Z1 + 5.5)); at.AddChild(m); }
            veils[level] = (at, fog, beam);
        }
        Cards Glows(int order, Node3D to) { var m = Assets.Make("sprite", ("tex", Assets.Tex("glow"))); m.RenderPriority = order; var c = new Cards(new QuadMesh { Size = Vector2.One }, m, 16); to.AddChild(c.Node); return c; }
        glows = Glows(0, Realm); blaze = Glows(2, this);
    }
    /// <summary>A small soft cloud picture: nine round blots on top of each other.</summary>
    static ImageTexture Puff()
    {
        var img = Image.CreateEmpty(64, 64, false, Image.Format.Rgba8); var r = new Random(5); var blots = new (double X, double Y, double R)[9]; for (int i = 0; i < 9; i++) blots[i] = (18 + r.NextDouble() * 28, 18 + r.NextDouble() * 28, 10 + r.NextDouble() * 14);
        for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) { double clear = 1; foreach (var b in blots) clear *= 1 - .55 * Math.Max(0, 1 - M.Hypot(x + .5 - b.X, y + .5 - b.Y) / b.R); img.SetPixel(x, y, new Color(1, 1, 1, (float)(1 - clear))); }
        return ImageTexture.CreateFromImage(img);
    }

    /// <summary>Is Heaven drawn? Only from behind the fog of the towers' gate on; it never hangs in the night sky.</summary>
    public static bool Shown(Level l, Vector3 cam) => cam.Z <= l.House!.Zn + .65 && cam.Y >= l.Stages[4].Gate.Y - 14;

    /// <summary>light = how far the light in the fog behind each gate has come on (0 to 1).</summary>
    public void Update(double time, double[] light, List<Eye> eyes, double range)
    {
        // each player sees it only from the right side of the fog
        var L = world.Level; uint all = 0, below = 0, open = 0; foreach (var e in eyes) { var c = e.Cam.Position; open |= e.Own; if (Shown(L, c)) all |= e.Own; if (!L.InTowerArea(c.X, c.Z)) below |= e.Own; }
        below &= all; if (all == open) all = 1; if (below == open) below = 1; Realm.Visible = all != 0; sea.Visible = below != 0;
        if (all != 0 && all != seen) { seen = all; Assets.Layers(Realm, all); } if (below != 0) sea.Layers = below;
        blaze.Count = 0;
        foreach (var (level, (node, fog, beam)) in veils)
        {
            var g = L.Stages[level].Gate; double on = light[level]; node.Visible = eyes.Exists(e => M.Hypot(g.X - e.Cam.Position.X, g.Z - e.Cam.Position.Z) < Math.Max(range, 130)); fog.SetShaderParameter("glow", (float)on); beam.SetShaderParameter("glow", (float)on);
            var v = LevelMesh.Veil(g); if (on > .001 && node.IsVisibleInTree()) blaze.Add(new Transform3D(Basis.FromScale(new((float)((v.X1 - v.X0) * 1.6), (float)((v.Y1 - v.Y0) * 1.1), 1)), V(g.X, (v.Y0 + v.Y1) / 2, v.Z1 - .6)), 1, 1.02f, 1.05f, (float)(.2 * on));
        }
        blaze.Send(); if (!Realm.Visible) return;
        halo.Rotation = new(0, 0, (float)Math.Sin(time * .5) * .05f); glows.Count = 0;
        void Glow(Vector3 at, double w, double h, float r, float gr, float b, double a) => glows.Add(new Transform3D(Basis.FromScale(new((float)w, (float)h, 1)), at), r, gr, b, (float)a);
        foreach (var t in L.Temples) if (t.HasKey) Glow(V(t.X, t.FloorY + 2, t.Z), 6, 6, 1, .85f, .4f, .14);
        var huge = L.Stages[4].Gate; Glow(V(huge.X, huge.Y + 15, huge.Z - .535), 10, 10, 1, .85f, .4f, .3);
        Glow(god + V(0, 5.2, -.13), 9, 11, 1, .88f, .55f, .3); Glow(god + V(0, 7.2, -1.2), 11, 11, 1, .9f, .6f, .35); glows.Send();
    }
    /// <summary>Inside the fog everything turns white (0 to 1).</summary>
    public static float White(Level l, Vector3 c)
    {
        double white = 0;
        foreach (int n in new[] { 3, 4 })
        {
            var v = LevelMesh.Veil(l.Stages[n].Gate); if (c.X < v.X0 - .3 || c.X > v.X1 + .3 || c.Y < v.Y0 - .5 || c.Y > v.Y1 + .5) continue;
            white = Math.Max(white, Math.Clamp(Math.Min(c.Z - (v.Z0 - .4), v.Z1 + .6 - c.Z) / 1.6, 0, 1));
        }
        return (float)white;
    }
}
