using System;
using Godot;
namespace Bloodkeep;

/// <summary>Draws the flying drops, dust, sparks and mist.</summary>
public sealed partial class ParticleView : Node3D
{
    readonly Particles sim; readonly Cards[] cards = new Cards[8]; readonly ShaderMaterial[] mats = new ShaderMaterial[8];
    public ParticleView(Particles p)
    {
        sim = p; var quad = new QuadMesh { Size = Vector2.One };
        mats[0] = Assets.Make("streak", ("tex", Assets.Tex("blood_drop")), ("blur", .045f)); mats[4] = Assets.Make("streak", ("tex", Assets.Tex("blood_clot")), ("blur", .03f));
        mats[1] = Assets.Make("dot", ("color", new Vector3(.56f, .52f, .47f)), ("soft", .85f), ("light", Vector3.One * .5f));
        mats[2] = Assets.Make("spark", ("color", new Vector3(1, .72f, .28f)), ("soft", .35f), ("light", Vector3.One * 1.2f));
        mats[3] = Assets.Make("dot", ("color", new Vector3(.46f, .025f, .025f)), ("soft", 1f), ("light", Vector3.One * .55f));
        mats[5] = Assets.Make("dot", ("color", new Vector3(.38f, 1.15f, .16f)), ("soft", .12f), ("light", Vector3.One * 1.1f), ("glint", .35f)); mats[6] = Assets.Make("dot", ("color", new Vector3(.28f, .92f, .16f)));
        mats[7] = Assets.Make("spark", ("color", new Vector3(1, .48f, .1f)), ("soft", .65f), ("light", Vector3.One * 1.4f));
        for (int i = 0; i < 8; i++) AddChild((cards[i] = new Cards(quad, mats[i], Particles.Max)).Node);
    }
    public void SetLight(Vector3 l)
    {
        float r = Math.Max(.52f, l.X * 1.15f), g = Math.Max(.38f, l.Y * 1.05f), b = Math.Max(.35f, l.Z);
        mats[0].SetShaderParameter("light", new Vector3(r * 1.12f, g * .96f, b * .94f)); mats[4].SetShaderParameter("light", new Vector3(r * 1.15f, g * .95f, b * .95f));
        mats[1].SetShaderParameter("light", new Vector3(Math.Max(.28f, l.X * .72f), Math.Max(.26f, l.Y * .7f), Math.Max(.24f, l.Z * .68f))); mats[3].SetShaderParameter("light", new Vector3(r * .95f, g * .82f, b * .82f));
    }
    public void Update()
    {
        foreach (var c in cards) c.Count = 0;
        for (int i = 0; i < sim.Count; i++)
        {
            int k = sim.Kind[i]; float q = sim.Life[i] / sim.MaxLife[i], size = sim.Size[i], a = Math.Min(1, q * 3); var at = new Vector3(sim.X[i], sim.Y[i], sim.Z[i]);
            if (k is 0 or 4)
            {
                // the first column of the "turn" carries the speed
                var v = new Basis(new Vector3(sim.Vx[i], sim.Vy[i], sim.Vz[i]), Vector3.Up, Vector3.Back);
                cards[k].Add(new Transform3D(v, at), size * (k == 4 ? .85f + .25f * q : .85f), 0, 0, Math.Min(.98f, q * (k == 4 ? 3.5f : 3)));
                continue;
            }
            if (k == 1) { size *= 1 + (1 - q) * 2.2f; a = .52f * q; }
            else if (k == 2) a = q;
            else if (k == 5) { size *= .9f + .25f * q; a = Math.Min(.96f, q * 3); }
            else if (k == 6) { size *= 1 + (1 - q) * 2.5f; a = .48f * MathF.Sin(Math.Min(1, q) * MathF.PI); }
            else if (k == 7) { size *= .65f + 1.05f * (1 - q); a = .84f * MathF.Sin(Math.Min(1, q) * MathF.PI); }
            else { size *= 1 + (1 - q) * 2.6f; a = .62f * MathF.Sin(Math.Min(1, q) * MathF.PI * .5f); }
            cards[k].Add(new Transform3D(Basis.Identity, at), size, 0, 0, a);
        }
        foreach (var c in cards) c.Send();
    }
}

/// <summary>Blood on floors and walls, growing pools, bullet holes and bloody footprints. Oldest marks make room for new ones.</summary>
public sealed partial class Decals : Node3D
{
    sealed class MarkSet
    {
        readonly MultiMesh mm; readonly int max; public int Next, Filled;
        public MarkSet(Node parent, string tex, int max, Vector3 tint, float hard = .35f, float spread = .3f)
        {
            this.max = max;
            mm = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseCustomData = true, Mesh = new QuadMesh { Size = Vector2.One }, InstanceCount = max, VisibleInstanceCount = 0, CustomAabb = new Aabb(Vector3.One * -2000, Vector3.One * 4000) };
            parent.AddChild(new MultiMeshInstance3D { Multimesh = mm, MaterialOverride = Assets.Make("decal", ("tex", Assets.Tex(tex)), ("tint", tint), ("hard", hard), ("spread", spread)), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        }
        public int Put(Transform3D t, float alpha = 1)
        {
            int i = Next; Place(i, t); mm.SetInstanceCustomData(i, new Color(alpha, 0, 0, 0));
            Next = (Next + 1) % max; Filled = Math.Min(max, Filled + 1); mm.VisibleInstanceCount = Filled; return i;
        }
        public void Place(int i, Transform3D t) => mm.SetInstanceTransform(i, t);
    }
    struct Pool { public bool Active; public Vector3 At; public Quaternion Tilt; public float Rot, T, Dur, Target; }
    const int MaxPools = 80;
    readonly Level L; readonly MarkSet[] floors = new MarkSet[5], walls = new MarkSet[3]; readonly MarkSet pools, holes, prints; readonly Pool[] slots = new Pool[MaxPools];
    int nextFloor, nextWall;
    static double Rnd => Random.Shared.NextDouble();

    public Decals(Level l)
    {
        L = l; var red = new Vector3(1, .95f, .95f);
        for (int i = 0; i < 5; i++) floors[i] = new MarkSet(this, "splat" + i, 180, red);
        for (int i = 0; i < 3; i++) walls[i] = new MarkSet(this, "wallSplat" + i, 150, red);
        pools = new MarkSet(this, "bloodPool", MaxPools, new(.98f, .92f, .92f)); holes = new MarkSet(this, "hole", 220, Vector3.One); prints = new MarkSet(this, "footprint", 280, new(1, .94f, .94f), .04f, .96f);
    }
    static Transform3D T(double x, double y, double z, double rx, double ry, double rz, double sx, double sy, Quaternion? tilt = null)
    {
        var b = Basis.FromEuler(new Vector3((float)rx, (float)ry, (float)rz)); if (tilt is Quaternion q) b = new Basis(q) * b;
        return new Transform3D(b * Basis.FromScale(new((float)sx, (float)sy, 1)), new((float)x, (float)y, (float)z));
    }
    double SurfaceY(double x, double z, double y) => L.FloorAtForY(x, z, y + .2, .6);
    (Quaternion? Q, double Gx, double Gz) Slope(double x, double z, double fy)
    {
        const double d = .35;
        double gx = (SurfaceY(x + d, z, fy) - SurfaceY(x - d, z, fy)) / (2 * d), gz = (SurfaceY(x, z + d, fy) - SurfaceY(x, z - d, fy)) / (2 * d), g = M.Hypot(gx, gz);
        return g < .02 || g > 1.6 ? (null, 0, 0) : (new Quaternion(Vector3.Up, new Vector3((float)-gx, 1, (float)-gz).Normalized()), gx, gz);
    }
    /// <summary>The biggest size that lies completely on the surface, so blood never hangs over an edge (0 = nothing fits).</summary>
    double Fit(double x, double z, double fy, double size, double gx = 0, double gz = 0)
    {
        foreach (double k in new[] { 1, .72, .5, .34 })
        {
            double r = size * k * 1.65 * .5 * .82; bool ok = true;
            for (int a = 0; a < 8 && ok; a++)
            {
                double dx = Math.Cos(a * Math.PI / 4) * r, dz = Math.Sin(a * Math.PI / 4) * r, px = x + dx, pz = z + dz;
                ok = !L.IsSolidAt(px, pz) && !L.IsPitAt(px, pz) && Math.Abs(SurfaceY(px, pz, fy) - (fy + gx * dx + gz * dz)) <= .14;
            }
            if (ok) return size * k;
        }
        return 0;
    }
    public void Floor(double x, double z, double size, double y)
    {
        if (L.IsPitAt(x, z)) return;
        double fy = SurfaceY(x, z, y); if (Math.Abs(fy - y) > 1.6) return;
        var (q, gx, gz) = Slope(x, z, fy); size = Fit(x, z, fy, size, gx, gz); if (size == 0) return;
        var set = floors[nextFloor++ % floors.Length];
        set.Put(T(x, fy + .016 + nextFloor % 9 * 5e-4, z, -Math.PI / 2, 0, Rnd * 6.28, size * 1.65, size * 1.65, q));
    }
    /// <summary>Slides a wall splat back onto the real wall or block behind it; none within reach = no splat.</summary>
    bool Snap(ref double x, ref double z, double nx, double nz)
    {
        const double reach = 1.1; double ox = x + nx * .45, oz = z + nz * .45, best = L.CastGrid(ox, oz, -nx, -nz, reach, out var hit) ? hit.T : double.PositiveInfinity;
        foreach (var o in L.Obstacles)
        {
            double t0 = 0, t1 = reach;
            if (Clip(ox, -nx, o.X0, o.X1, ref t0, ref t1) && Clip(oz, -nz, o.Z0, o.Z1, ref t0, ref t1) && t0 < best) best = t0;
        }
        if (best > reach) return false;
        x = ox - nx * best; z = oz - nz * best; return true;
        static bool Clip(double o, double d, double lo, double hi, ref double t0, ref double t1)
        {
            if (Math.Abs(d) < 1e-6) return o >= lo && o <= hi;
            double a = (lo - o) / d, b = (hi - o) / d; if (a > b) (a, b) = (b, a);
            t0 = Math.Max(t0, a); t1 = Math.Min(t1, b); return t0 <= t1;
        }
    }
    /// <summary>In the forest trees stand where a wall would be, so nothing sticks there.</summary>
    bool TreeLine(double x, double z, double nx, double nz)
    {
        int cx = M.Fl((x + nx * .3) / Level.Cell), cz = M.Fl((z + nz * .3) / Level.Cell);
        return L.InBounds(cx, cz) && !L.IsSolid(cx, cz) && L.Theme[L.Idx(cx, cz)] == "forest" && L.IsSolidAt(x - nx * .3, z - nz * .3);
    }
    (double Lo, double Hi) WallSpan(double x, double z, double nx, double nz)
    {
        double bx = x - nx * .12, bz = z - nz * .12, ox = x + nx * .3, oz = z + nz * .3;
        foreach (var o in L.Obstacles) if (bx >= o.X0 - .05 && bx <= o.X1 + .05 && bz >= o.Z0 - .05 && bz <= o.Z1 + .05) return (o.MinY, o.MaxY);
        foreach (var c in L.Catwalks) { double top = Level.CatwalkTop(c, bx, bz, .05); if (!double.IsNaN(top)) return (top - c.Thickness, top); }
        return (L.FloorAt(ox, oz), L.InTowerArea(ox, oz) ? 200 : L.WallTopAt(M.Fl(ox / Level.Cell), M.Fl(oz / Level.Cell)));
    }
    public void Wall(double x, double y, double z, double nx, double nz, double size)
    {
        double nl = M.Hypot(nx, nz); if (nl < 1e-3) return;
        nx /= nl; nz /= nl; if (TreeLine(x, z, nx, nz) || !Snap(ref x, ref z, nx, nz)) return;
        var (lo, hi) = WallSpan(x, z, nx, nz); if (hi - lo < .25) return;
        size = Math.Min(size, (hi - lo) / (1.65 * .82)); double h = size * 1.65 * .5 * .82; y = Math.Max(lo + h, Math.Min(hi - h, y));
        walls[nextWall++ % walls.Length].Put(T(x + nx * .018, y, z + nz * .018, 0, Math.Atan2(nx, nz), (Rnd - .5) * .24, size * 1.65, size * 1.65));
    }
    public void Puddle(double x, double z, double target, double y)
    {
        if (L.IsPitAt(x, z)) return;
        double fy = SurfaceY(x, z, y); target = Fit(x, z, fy, target); if (target == 0) return;
        var s = new Pool { Active = true, At = new((float)x, (float)(fy + .013 + pools.Next % 7 * 4e-4), (float)z), Tilt = Slope(x, z, fy).Q ?? Quaternion.Identity, Rot = (float)(Rnd * 6.28), Dur = (float)(1.9 + Rnd * .9), Target = (float)target };
        slots[pools.Put(T(s, .24f))] = s;
    }
    static Transform3D T(in Pool s, float size) => T(s.At.X, s.At.Y, s.At.Z, -Math.PI / 2, 0, s.Rot, size, size, s.Tilt);
    public void Update(double dt)
    {
        for (int i = 0; i < pools.Filled; i++)
        {
            ref var s = ref slots[i]; if (!s.Active) continue;
            s.T += (float)dt; float p = Math.Min(1, s.T / s.Dur);
            pools.Place(i, T(s, .24f + (s.Target - .24f) * (1 - MathF.Pow(1 - p, 3)))); s.Active = p < 1;
        }
    }
    /// <summary>A beat of your wings pushes nearby pools along and spreads them.</summary>
    public void Push(GustEvent g)
    {
        for (int i = 0; i < pools.Filled; i++)
        {
            ref var s = ref slots[i]; if (M.Hypot(s.At.X - g.X, s.At.Z - g.Z) > 2.2) continue;
            s.At += new Vector3((float)g.DirX, 0, (float)g.DirZ) * (float)(.08 * g.Strength); s.Target = Math.Min(3.5f, s.Target + (float)(.16 * g.Strength)); s.Active = true; s.T = Math.Min(s.T, s.Dur * .72f);
        }
    }
    public void Footprint(FootprintEvent f)
    {
        if (L.IsPitAt(f.X, f.Z)) return;
        prints.Put(T(f.X, L.FloorAtForY(f.X, f.Z, f.Y, .6) + .019 + prints.Next % 11 * 35e-5, f.Z, -Math.PI / 2, f.Yaw, 0, f.Side * .26, .48), (float)M.Clamp(f.Alpha, .14, .96));
    }
    public void Hole(double x, double y, double z, double nx, double ny, double nz)
    {
        const double e = .014, s = .16;
        if (Math.Abs(ny) > .5) holes.Put(T(x, y + Math.Sign(ny) * e, z, -Math.Sign(ny) * Math.PI / 2, 0, Rnd * 6, s, s));
        else holes.Put(T(x + nx * e, y, z + nz * e, 0, Math.Atan2(nx, nz), 0, s, s));
    }
}
