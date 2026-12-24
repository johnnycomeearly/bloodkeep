using System;
using Godot;
namespace Bloodkeep;

/// <summary>With more than one player slow motion only works in a bubble around whoever uses it: a ring on the ground (red for player 1, blue for player 2) and a faint dome.</summary>
public sealed partial class BubbleView : Node3D
{
    readonly Node3D[] at; readonly ShaderMaterial[,] mats; readonly float size;
    static readonly string[] tints = { "d96858", "5fa8e8", "e8b048", "a86be8" };
    public BubbleView(World w)
    {
        int n = w.Seats.Length; at = new Node3D[n]; mats = new ShaderMaterial[n, 3]; size = w.Match != null ? 18 / (float)World.BubbleR : 1;
        const float R = (float)World.BubbleR;
        for (int i = 0; i < n; i++)
        {
            AddChild(at[i] = new Node3D { Visible = false }); var tint = Lin(tints[i]);
            Mesh[] parts = { Ring(R - .24, R + .06, 64), Ring(R * .62 - .12, R * .62 + .04, 48), new SphereMesh { Radius = R, Height = R, IsHemisphere = true, RadialSegments = 32, Rings = 18 } };
            for (int k = 0; k < 3; k++) { mats[i, k] = Assets.Make("bubble", ("tint", k == 1 ? Lin("d94848") : tint)); at[i].AddChild(new MeshInstance3D { Mesh = parts[k], MaterialOverride = mats[i, k], CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, Position = new(0, k == 0 ? .14f : k == 1 ? .12f : 0, 0) }); }
        }
    }
    static Vector3 Lin(string hex) { var c = new Color(hex).SrgbToLinear(); return new(c.R, c.G, c.B); }
    static Mesh Ring(double a, double b, int n)
    {
        var g = new GeoBuf();
        for (int i = 0; i <= n; i++) { double t = i * Math.Tau / n; foreach (double r in new[] { a, b }) g.Vert(new((float)(r * Math.Cos(t)), 0, (float)(r * Math.Sin(t))), System.Numerics.Vector3.UnitY, default); if (i > 0) { int k = i * 2; g.Tri(k - 2, k - 1, k + 1); g.Tri(k - 2, k + 1, k); } }
        return Assets.FromGeo(g, null!);
    }
    public void Update(World w, double time)
    {
        for (int i = 0; i < at.Length; i++)
        {
            var s = w.Seats[i]; double k = s.P.Alive ? s.Bubble : 0, pulse = .85 + .15 * Math.Sin(time * 6 + i * 2.1); at[i].Visible = k > .02; if (!at[i].Visible) continue;
            at[i].Position = new((float)s.P.X, (float)s.P.Y, (float)s.P.Z); at[i].Scale = Vector3.One * (float)(.2 + .8 * k) * size;
            mats[i, 0].SetShaderParameter("strength", (float)(.42 * k * pulse)); mats[i, 1].SetShaderParameter("strength", (float)(.22 * k * (1.15 - pulse * .25))); mats[i, 2].SetShaderParameter("strength", (float)(.055 * k * pulse));
        }
    }
}
