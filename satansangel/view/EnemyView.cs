using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>Draws one enemy: body parts on joints, walking and attack poses, wounds, torn-off limbs and the falling body.</summary>
public sealed partial class EnemyView : Node3D
{
    const double Hang = 1.07 - .74; // head and arms hang from the chest, this much higher than their hit boxes
    static readonly Vector3 Hip = new(0, .74f, 0);
    sealed class Hole { public Part Part; public bool Lower; public Vector3 At; public Node3D Node = null!, Torn = null!; public float S; public int Depth = 1; public WoundKind Kind; }
    public readonly Enemy E; readonly World w;
    readonly Node3D root = new(), pivot = new(), inner = new(); readonly Node3D[] g = new Node3D[6]; readonly Node3D?[] hinge = new Node3D?[6];
    readonly List<MeshInstance3D>[] skins = new List<MeshInstance3D>[6]; readonly float[] shown = new float[6]; float shownHurt;
    readonly List<MeshInstance3D>[] plates = new List<MeshInstance3D>[6]; readonly double[] shownArmor = new double[6]; readonly Vector3 ribSize;
    readonly Node3D[] wings = new Node3D[2]; readonly MeshInstance3D spot; static PlaneMesh? spotMesh; readonly MeshInstance3D ribs; readonly List<Hole> holes = new(); double headTurn, now;

    public static string PartName(Part p) => p switch { Part.Head => "head", Part.Torso => "torso", Part.ArmL => "armL", Part.ArmR => "armR", Part.LegL => "legL", _ => "legR" };
    /// <summary>Middle and half size of the drawn body part, and its joint.</summary>
    public static (V3 Rc, V3 Rh, V3 J) Draw(EnemyDef d, Part p)
    {
        double k = d.Bulk, side = p is Part.ArmL or Part.LegL ? -1 : 1; var j = Skeleton.Get(d, p).J;
        return p switch
        {
            Part.Head => (new(0, 1.55, 0), new(.16 * k, .17, .16 * k), j),
            Part.Torso => (new(0, 1.07, 0), new(.22 * k, .31, .14 * k), j),
            Part.ArmL or Part.ArmR => (new(side * .33 * k, 1.02, 0), new(.1 * k, .32, .1 * k), j),
            _ => (new(side * .12 * k, .38, 0), new(.11 * k, .38, .11 * k), j),
        };
    }
    /// <summary>Some heads sit a little higher and further forward than their hit box.</summary>
    Vector3 HeadShift => new(0, (float)E.Def.HeadUp, (float)-E.Def.HeadForward);
    static Vector3 V(V3 a) => new((float)a.X, (float)a.Y, (float)a.Z);
    static Vector3 HingeAt(Part p, double bulk) => p switch { Part.Head => new(0, -.08f, (float)(-.02 * bulk)), Part.ArmL or Part.ArmR => new(0, -.02f, (float)(-.01 * bulk)), _ => new(0, 0, (float)(-.05 * bulk)) };

    public EnemyView(Enemy e, World world)
    {
        E = e; w = world; double scale = e.Def.Scale;
        AddChild(root); root.Scale = Vector3.One * (float)scale; root.AddChild(pivot); pivot.AddChild(inner);
        root.AddChild(spot = Assets.Node(spotMesh ??= new PlaneMesh { Size = new(1.1f, 1.1f), Material = Assets.Make("foot_shadow") }, false));
        foreach (var p in Skeleton.Parts)
        {
            int i = (int)p; var d = Draw(e.Def, p); var off = V(d.Rc) - V(d.J); g[i] = new Node3D(); skins[i] = new(); plates[i] = new(); shown[i] = -1; shownArmor[i] = -1;
            MeshInstance3D? Seg(string seg, bool armor = false)
            {
                var mesh = Assets.BodyMesh(e.Def.Type, p, seg, armor); if (mesh.GetSurfaceCount() == 0) return null;
                var n = Assets.Node(mesh); n.CastShadow = GeometryInstance3D.ShadowCastingSetting.DoubleSided;
                n.SetInstanceShaderParameter("seed", (float)(e.Id * .137 + i * .31)); (armor ? plates : skins)[i].Add(n); return n;
            }
            for (int layer = 0; layer < (e[p].ArmorMax > 0 ? 2 : 1); layer++)
            {
                var main = Seg("main", layer == 1); if (main != null) { main.Position = off; g[i].AddChild(main); }
                if (Seg("lower", layer == 1) is not { } low) continue;
                var h = HingeAt(p, e.Def.Bulk); low.Position = -h;
                if (hinge[i] == null) g[i].AddChild(hinge[i] = new Node3D { Position = off + h });
                hinge[i]!.AddChild(low);
            }
        }
        foreach (var p in Skeleton.Parts)
        {
            var j = V(Draw(e.Def, p).J); int i = (int)p;
            if (p is Part.Torso or Part.LegL or Part.LegR) { g[i].Position = j; inner.AddChild(g[i]); } else { g[i].Position = j - Hip + (p == Part.Head ? HeadShift : Vector3.Zero); g[(int)Part.Torso].AddChild(g[i]); }
        }
        for (int i = 0; e.Fly != null && i < 2; i++)
        {
            // each wing beats on its own hinge behind the shoulder
            float k = (float)e.Def.Bulk; var at = new Vector3((i * 2 - 1) * .45f * k, .42f, .22f * k);
            var wing = Assets.Node(Assets.ModelMesh($"{e.Def.Type}|{(i == 0 ? "wingL" : "wingR")}|main", slot => Assets.BodyMat(e.Def.Type, slot)));
            wing.CastShadow = GeometryInstance3D.ShadowCastingSetting.DoubleSided; wing.Position = -at; wing.SetInstanceShaderParameter("seed", (float)(e.Id * .137 + .5)); skins[1].Add(wing);
            wings[i] = new Node3D { Position = Shoulder + at }; wings[i].AddChild(wing); g[1].AddChild(wings[i]);
        }
        ribs = Gore.Model("ribcage"); (ribSize, var ribAt) = Assets.Rib(e.Def.Type); ribs.Position = V(Draw(e.Def, Part.Torso).Rc) - Hip + ribAt; ribs.Visible = false; g[1].AddChild(ribs);
    }

    static double Smooth(double t) { t = M.Clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    static double Lerp(double a, double b, double t) => a + (b - a) * M.Clamp(t, 0, 1);

    public void AddWound(Wound wd)
    {
        if (E[wd.Part].Severed) return;
        int pi = (int)wd.Part; var d = Draw(E.Def, wd.Part); bool upper = wd.Part is Part.Head or Part.ArmL or Part.ArmR;
        var target = new Vector3((float)wd.Lx, (float)(wd.Ly - (upper ? Hang : 0)), (float)wd.Lz) - V(d.Rc) - (wd.Part == Part.Head ? HeadShift : Vector3.Zero);
        // find the closest spot on the real skin, so a wound never floats in the air
        Vector3 at = target, n = target; bool lower = false; float best = float.MaxValue;
        for (int s = 0; s < 2; s++) foreach (var pc in Assets.Model($"{E.Def.Type}|{PartName(wd.Part)}|{(s == 0 ? "main" : "lower")}"))
            {
                if (pc.Mat != "skin" && (pc.Mat != "cloth" || wd.Part == Part.Head && !E.Def.Masked) && (pc.Mat != "bone" || wd.Part != Part.Head || !E.Def.Masked)) continue;
                for (int i = 0; i < pc.Pos.Length; i++) { float q = pc.Pos[i].DistanceSquaredTo(target); if (q < best) { best = q; at = pc.Pos[i]; n = pc.Nrm[i]; lower = s == 1; } }
            }
        if (n.LengthSquared() < 1e-6f) n = Vector3.Forward;
        n = n.Normalized(); at -= n * .007f;
        float size = (float)Math.Min(wd.Size, wd.Part == Part.Torso ? .13 : wd.Part == Part.Head ? .085 : .095) * 1.75f, merge = wd.Part == Part.Torso ? .105f : .075f;
        foreach (var h in holes)
        {
            if (h.Part != wd.Part || h.Lower != lower || h.At.DistanceTo(at) >= merge) continue;
            // hit in the same place again: the hole grows deeper
            h.Depth = Math.Min(4, h.Depth + 1); h.Torn.Scale = (h.Kind == WoundKind.Slash ? new Vector3(2.35f, .68f, 1.2f) : new Vector3(1.5f, 1.5f, 1.25f)) * h.S * (1 + (h.Depth - 1) * .22f);
            if (h.Depth == 2) { var core = Gore.Lump("organ"); core.Scale = new Vector3(.52f, .45f, .28f) * h.S; core.Position = new(0, 0, .003f); h.Node.AddChild(core); }
            if (h.Depth == 3) { var shard = Gore.Rod(.005, .013, h.S * .95, 5, "bone"); shard.Transform = new Transform3D(Assets.Rot(.95, 0, (at.X * 11 + at.Y * 7) % 3), new(0, 0, h.S * .14f)); h.Node.AddChild(shard); }
            return;
        }
        var node = new Node3D(); var torn = Gore.Model("wound");
        // a sword leaves a long gash, a thrown limb a round hole, shot a ragged crater
        var turn = new Basis(Vector3.Back, wd.Kind == WoundKind.Slash ? .55f : (at.X * 19 + at.Y * 13 + at.Z * 11) % MathF.Tau);
        torn.Transform = new Transform3D(turn * Basis.FromScale((wd.Kind switch { WoundKind.Slash => new Vector3(2.35f, .62f, 1.12f), WoundKind.Puncture => new(1.35f, 1.35f, 1.45f), _ => new(1.5f, 1.5f, 1.2f) }) * size), Vector3.Zero); node.AddChild(torn);
        if (wd.Kind == WoundKind.Slash) { var cut = Assets.Node(new BoxMesh { Size = new Vector3(1.55f, .14f, .18f) * size, Material = Assets.GoreMat("wound") }); cut.Transform = new Transform3D(turn, new(0, 0, .004f)); node.AddChild(cut); }
        else if (wd.Kind == WoundKind.Puncture) { var hole = Gore.Rod(size * .28, size * .18, size * .25, 6, "wound"); hole.Transform = new Transform3D(Assets.Rot(Math.PI / 2, 0, 0), new(0, 0, .003f)); node.AddChild(hole); }
        node.Quaternion = n.Z < -.9999f ? new Quaternion(Vector3.Up, MathF.PI) : new Quaternion(Vector3.Back, n);
        if (lower && hinge[pi] != null) { node.Position = at - HingeAt(wd.Part, E.Def.Bulk); hinge[pi]!.AddChild(node); } else { node.Position = at + V(d.Rc) - V(d.J); g[pi].AddChild(node); }
        holes.Add(new Hole { Part = wd.Part, Lower = lower, At = at, Node = node, Torn = torn, S = size, Kind = wd.Kind });
    }

    /// <summary>Middle of the chest, seen from the hips.</summary>
    Vector3 Shoulder { get { var d = Draw(E.Def, Part.Torso); return V(d.Rc) - V(d.J); } }
    public void SeverWing(int side)
    {
        if (!wings[side].Visible) return;
        wings[side].Visible = false;
        float s = side * 2 - 1, k = (float)E.Def.Bulk; var torn = Gore.Model("stump"); torn.Transform = new Transform3D(Assets.Rot(Math.PI / 2, 0, -s * .45) * Basis.FromScale(Vector3.One * .28f * k), Vector3.Zero);
        var bone = Gore.Rod(.016 * k, .03 * k, .24 * k, 6, "bone"); bone.Transform = new Transform3D(Assets.Rot(.35, 0, -s * 1.05), new(s * .09f * k, .04f, .06f * k));
        var stump = new Node3D { Position = Shoulder + new Vector3(s * .42f * k, .4f, .22f * k) }; stump.AddChild(torn); stump.AddChild(bone); g[1].AddChild(stump);
    }
    public void Sever(Part p)
    {
        if (!g[(int)p].Visible) return;
        g[(int)p].Visible = false;
        double k = E.Def.Bulk; var j = V(Draw(E.Def, p).J); var stump = new Node3D(); var torn = Gore.Model("stump");
        void Bone(double top, double bot, double len, Vector3 at, Basis turn)
        {
            var b = Gore.Rod(top * k, bot * k, len * k, 6, "bone"); b.Transform = new Transform3D(turn, at); stump.AddChild(b);
            var tip = Gore.Rod(top * k * .62, top * k * .62, .012, 6, "wound"); tip.Position = new(0, (float)(len * k * .5), 0); b.AddChild(tip);
        }
        float f = (float)k;
        if (p is Part.ArmL or Part.ArmR)
        {
            float s = Math.Sign(j.X); torn.Transform = new Transform3D(Assets.Rot(0, 0, -s * Math.PI / 2) * Basis.FromScale(Vector3.One * .3f * f), new(s * .33f * f, 0, 0));
            Bone(.026, .036, .15, new(s * .37f * f, -.01f, 0), Assets.Rot(0, 0, -s * (Math.PI / 2 + .18))); stump.Position = new(0, j.Y - Hip.Y - .1f, 0); g[1].AddChild(stump);
        }
        else if (p == Part.Head)
        {
            torn.Scale = Vector3.One * .3f * f; torn.Position = new(0, .1f, 0); Bone(.032, .042, .13, new(0, .15f, .02f * f), Assets.Rot(-.12, 0, 0));
            var pipe = Gore.Rod(.024 * k, .024 * k, .05, 7, "wound"); pipe.Position = new(0, .12f, -.035f * f); stump.AddChild(pipe); stump.Position = new(0, j.Y - Hip.Y + .02f, 0); g[1].AddChild(stump);
        }
        else
        {
            torn.Transform = new Transform3D(Assets.Rot(Math.PI, 0, 0) * Basis.FromScale(Vector3.One * .42f * f), new(0, -.24f, 0)); Bone(.038, .048, .18, new(0, -.3f, 0), Assets.Rot(Math.PI + .1, 0, j.X < 0 ? -.12 : .12));
            stump.Position = j; if (rag != null) { stump.Position = new(0, 0, 0); g[(int)p].GetParent().AddChild(stump); stump.Transform = g[(int)p].Transform; } else inner.AddChild(stump);
        }
        stump.AddChild(torn);
    }

    void Refresh()
    {
        bool burning = !double.IsNaN(E.LavaT); // charred black, with a flickering hot glow
        float hurt = burning ? (float)Math.Max(0, .45 + .35 * Math.Sin(now * 23 + E.Id) * Math.Sin(now * 7.3)) : E.HurtFlash > 0 ? (float)Math.Min(1, E.HurtFlash / .15) : 0;
        for (int i = 0; i < 6; i++)
        {
            float dmg = burning ? 1 : (float)M.Clamp(1 - E.Parts[i].Hp / E.Parts[i].Max, 0, 1);
            if (dmg != shown[i]) { shown[i] = dmg; foreach (var m in skins[i]) m.SetInstanceShaderParameter("dmg", dmg); }
            if (hurt != shownHurt) { foreach (var m in skins[i]) m.SetInstanceShaderParameter("hurt", hurt); foreach (var m in plates[i]) m.SetInstanceShaderParameter("hurt", hurt * .6f); }
            // armour gets scarred, then it is gone
            double armor = E.Parts[i].Armor;
            if (plates[i].Count > 0 && armor != shownArmor[i]) { shownArmor[i] = armor; foreach (var m in plates[i]) { m.Visible = armor > 0; m.SetInstanceShaderParameter("dmg", (float)M.Clamp((1 - armor / E.Parts[i].ArmorMax) * .72, 0, 1)); } }
        }
        shownHurt = hurt;
        double ratio = E[Part.Torso].Hp / Math.Max(1, E[Part.Torso].Max); ribs.Visible = ratio < .6;
        if (!ribs.Visible) return;
        double open = Smooth((.6 - ratio) / .45), sc = .58 + .48 * open, z = .7 + .35 * open;
        if (E.Alive && ratio < .48) z *= 1 + .045 * Math.Sin(w.Time * 8.5 + E.Id);
        ribs.Scale = ribSize * new Vector3((float)sc, (float)(.65 + .38 * open), (float)z);
    }

    readonly List<GeometryInstance3D> dark = new(); bool far;
    /// <summary>Far away an enemy throws no shadow: you could not see it, and each shadow means drawing every body part again.</summary>
    public void Shadow(bool on)
    {
        if (on != far) return; far = !on;
        if (on) { foreach (var g in dark) if (IsInstanceValid(g)) g.CastShadow = GeometryInstance3D.ShadowCastingSetting.DoubleSided; dark.Clear(); return; }
        void Walk(Node n) { foreach (var c in n.GetChildren()) { if (c is GeometryInstance3D { CastShadow: not GeometryInstance3D.ShadowCastingSetting.Off } g) { g.CastShadow = GeometryInstance3D.ShadowCastingSetting.Off; dark.Add(g); } Walk(c); } }
        Walk(this);
    }
    public void Update(double time, double dt)
    {
        var e = E; Visible = !e.Removed; if (e.Removed) return; now = time;
        Refresh();
        if (!e.Alive && !e.Gibbed && rag != null) { RagUpdate(dt); return; }
        root.Position = new((float)e.X, (float)(e.Y + e.LeapY), (float)e.Z); root.Rotation = new(0, (float)e.Yaw, 0);
        spot.Visible = e.Alive && Math.Abs(e.Pitch) < .85; spot.Position = new(0, (float)(-e.LeapY / e.Def.Scale + .012), 0); spot.Scale = Vector3.One * (float)(e.Def.Bulk * 1.15 * Math.Max(.35, 1 - e.LeapY * .12));
        pivot.Position = new(0, (float)Enemy.GroundedPivotY(e.Pitch), 0); pivot.Rotation = new((float)e.Pitch, 0, 0);
        bool legL = !e[Part.LegL].Severed, legR = !e[Part.LegR].Severed, armL = !e[Part.ArmL].Severed, armR = !e[Part.ArmR].Severed; int legs = e.Legs;
        double lLX = 0, lRX = 0, aLX = 0, aRX = 0, aLZ = 0, aRZ = 0, tX = 0, tY = 0, tZ = 0, hX = 0, hY = 0, hZ = 0, bob = 0, roll = 0, shift = 0, squash = 0;
        double phase = e.WalkPhase, walk = Math.Min(1, e.SpeedNow / (e.Def.Type == "fiend" ? 2.4 : 2.8)); double pT = e.Def.LeanBody, pH = e.Def.LeanHead, pA = e.Def.ArmsOut; bool ghoul = e.Def.Type == "ghoul", knight = e.Def.Type == "knight";
        if (!e.Alive)
        {
            aLX = .25; aRX = -.1; aLZ = -.25; aRZ = .25;
            if (e.State == "headless" && e.DeathT < e.HeadlessT) { aLX = .7 + Math.Sin(time * 13) * .9; aRX = .7 + Math.Sin(time * 11 + 1) * .9; lLX = Math.Sin(phase) * .6; lRX = -lLX; tZ = Math.Sin(time * 9) * .2; }
        }
        else if (e.Exec is { } ex)
        {
            // being finished off: each blow gives a sharp jolt that rings out like a spring, plus a slower ache
            double since = ex.HitSec >= 0 ? ex.Sec - ex.HitSec : 9, jolt = Math.Exp(-since * 8) * Math.Cos(since * 24), ache = Math.Exp(-since * 4);
            if (e.Slumped) Kneel();
            switch (ex.Kind)
            {
                case "g_heart":
                {
                    // jolted upright by each thrust, claws come up to the chest, then folds over dead as the heart comes out
                    double clutch = Smooth(ex.Hits / 1.2);
                    tX += .32 * jolt + .12 * clutch;
                    hX += .4 * jolt + .25 * ache;
                    aLX += .95 * clutch + Math.Sin(time * 14) * .12 * clutch;
                    aRX += .9 * clutch + Math.Sin(time * 12 + 1) * .12 * clutch;
                    aLZ = -.4 * clutch;
                    aRZ = .4 * clutch;
                    if (ex.Hits >= 3) {
                    double fall = Smooth(since / .3);
                    tX = tX * (1 - fall) - .95 * fall;
                    hX = hX * (1 - fall) - .85 * fall;
                    aLX = aLX * (1 - fall) + .2 * fall;
                    aRX = aRX * (1 - fall) + .2 * fall;
                    }
                    break;
                }
                case "g_helm":
                {
                    // the helm is hammered down twice, the body reels; the last blow goes straight down through it
                    hX -= .4 * jolt + .2 * ache;
                    tX -= .18 * jolt;
                    tZ += .16 * jolt * (ex.Hits % 2 == 1 ? 1 : -1);
                    aLX += .25 * ache;
                    aRX += .2 * ache;
                    if (ex.Hits >= 3) {
                    tZ = Math.Sin(time * 38) * .06 * ache;
                    aLX = .3 + Math.Sin(time * 30) * .2 * ache;
                    aRX = .25 - Math.Sin(time * 27) * .2 * ache;
                    }
                    break;
                }
                case "g_jaw":
                {
                    // the head is hauled up and back by the jaw, arms clawing at the air
                    double up = Smooth(ex.T / .22);
                    hX += 1.05 * up + .3 * jolt; tX += .4 * up + .15 * jolt;
                    aLX += .8 * up + Math.Sin(time * 16) * .15 * up; aRX += .75 * up + Math.Sin(time * 15 + 1) * .15 * up;
                    aLZ = -.35 * up; aRZ = .35 * up;
                    break;
                }
                case "g_devil":
                {
                    // ridden on the shoulders and slashed, then the head is driven down for the last plunge
                    double wrench = Smooth((ex.T - .58) / .14), haul = Smooth(ex.T / .16) * (1 - wrench);
                    hX += .16 * haul - .44 * wrench + .24 * jolt; tX -= .14 * wrench; tZ += .16 * jolt * (ex.Hits % 2 == 1 ? 1 : -1);
                    aLX += Math.Sin(time * 12) * .15 * ache; aRX -= Math.Sin(time * 11) * .15 * ache;
                    if (ex.Hits >= 4) { double sag = Smooth(since / .32); tX -= .34 * sag; bob -= .14 * sag; }
                    break;
                }
                case "curbstomp":
                {
                    double flail = Math.Sin(time * 24) * (1 - .3 * ex.Hits);
                    aLX = Math.PI * .8 + flail * .55;
                    aRX = Math.PI * .8 - flail * .55;
                    aLZ = -.9;
                    aRZ = .9;
                    hX = .6 - .5 * jolt;
                    tY = flail * .08;
                    tZ = Math.Sin(time * 17) * .06;
                    squash = Math.Min(.6, .2 * ex.Hits + .3 * ache);
                    break;
                }
                case "stab":
                {
                    // 3 beats: (1) blade driven straight through back out chest, (2) twisted inside, (3) yanked free & collapse
                    double impaled = ex.Hits >= 1 ? 1 : 0;
                    double twisted = ex.Hits >= 2 ? 1 : 0;
                    double yanked = ex.Hits >= 3 ? Smooth(since / .22) : 0;
                    tX = (.22 * impaled + .28 * jolt) * (1 - yanked) - .52 * yanked;
                    hX = (.45 * impaled + .3 * jolt) * (1 - yanked) - .42 * yanked;
                    tY = twisted * (1 - yanked) * (.22 * Math.Sin(time * 26) + .18 * ache);
                    tZ = .14 * jolt + twisted * (1 - yanked) * .08 * Math.Sin(time * 34);
                    aLX = (.6 + .55 * impaled + Math.Sin(time * 16) * .18) * (1 - yanked) + .25 * yanked;
                    aRX = (.6 + .55 * impaled + Math.Sin(time * 14 + 1) * .18) * (1 - yanked) + .25 * yanked;
                    aLZ = -.55 * impaled;
                    aRZ = .55 * impaled;
                    lLX = .28 * yanked;
                    lRX = .22 * yanked;
                    bob = -.06 * impaled - .22 * yanked;
                    break;
                }
                case "gut_impale":
                {
                    // 3 beats: (1) sword driven straight through gut out back, (2) wrenched steeply upward, (3) boot kick blasts chest back
                    double impaled = ex.Hits >= 1 ? 1 : 0;
                    double wrench = ex.Hits >= 2 && ex.Hits < 3 ? Smooth(since / .14) : 0;
                    double kicked = ex.Hits >= 3 ? Smooth(since / .14) : 0;
                    tX = (-.42 * impaled + .32 * wrench - .22 * jolt) * (1 - kicked) + (.68 + .35 * jolt) * kicked;
                    hX = (-.38 * impaled + .42 * wrench - .2 * jolt) * (1 - kicked) + (.58 + .3 * jolt) * kicked;
                    tZ = .12 * jolt * (ex.Hits % 2 == 1 ? 1 : -1);
                    aLX = (1.35 * impaled + Math.Sin(time * 15) * .16) * (1 - kicked) + (.65 + .45 * ache) * kicked;
                    aRX = (1.35 * impaled + Math.Sin(time * 13 + 1) * .16) * (1 - kicked) + (.65 + .45 * ache) * kicked;
                    aLZ = -.45 * (1 - kicked) - .85 * kicked;
                    aRZ = .45 * (1 - kicked) + .85 * kicked;
                    lLX = .22 * impaled * (1 - kicked) - .28 * kicked;
                    lRX = -.12 * impaled * (1 - kicked) + .2 * kicked;
                    bob = -.1 * impaled * (1 - kicked) - .14 * kicked;
                    break;
                }
                case "decap":
                {
                    // grabbed by shoulder & neck exposed; after the 0.52 horizontal cleave, body reels sideways and folds
                    double pulled = Smooth(ex.T / .36);
                    double after = ex.Hits >= 1 ? Smooth(since / .28) : 0;
                    tX = .18 * pulled * (1 - after) - .58 * after;
                    hX = .62 * pulled;
                    tY = ex.Hits >= 1 ? -.55 * jolt : 0;
                    aLX = (1.15 + Math.Sin(time * 16) * .2) * (1 - after) + .2 * after;
                    aRX = (1.05 + Math.Sin(time * 14 + 1) * .2) * (1 - after) + .2 * after;
                    aLZ = -.5;
                    aRZ = .5;
                    lLX = .32 * after;
                    lRX = .36 * after;
                    bob = -.26 * after;
                    tZ = .18 * jolt;
                    break;
                }
                case "throat_cleave":
                {
                    // beat 1 (0.26): palm strike snaps head back; beat 2 (0.58): low horizontal cleave spins torso
                    double bashed = ex.Hits >= 1 ? 1 : 0;
                    double cleaved = ex.Hits >= 2 ? Smooth(since / .24) : 0;
                    hX = .68 * ache * bashed + .22 * bashed * (1 - cleaved);
                    tX = .3 * ache * bashed + .12 * bashed * (1 - cleaved) - .42 * cleaved;
                    aLX = bashed == 1 ? (1.95 + Math.Sin(time * 19) * .15) * (1 - cleaved) + .45 * cleaved : pA;
                    aRX = bashed == 1 ? (1.85 + Math.Sin(time * 17) * .15) * (1 - cleaved) + .45 * cleaved : pA;
                    aLZ = -.28 - .35 * cleaved;
                    aRZ = .28 + .35 * cleaved;
                    tY = ex.Hits >= 2 ? .62 * jolt : 0;
                    tZ = ex.Hits >= 2 ? .18 * jolt : 0;
                    bob = -.06 * bashed - .2 * cleaved;
                    break;
                }
                case "point_blank":
                {
                    // beat 1 (0.26): shoulder gripped & shotgun barrel jammed in chest; beat 2 (0.62): blasted violently back
                    double jammed = ex.Hits >= 1 ? 1 : 0;
                    double blasted = ex.Hits >= 2 ? Smooth(since / .15) : 0;
                    tX = (.22 * jammed + .2 * ache) * (1 - blasted) + (.82 + .42 * jolt) * blasted;
                    hX = (.32 * jammed + .24 * ache) * (1 - blasted) + (.75 + .35 * jolt) * blasted;
                    tZ = .16 * jolt;
                    aLX = (.65 * jammed + .35 * ache) * (1 - blasted) + (1.15 + .5 * ache) * blasted;
                    aRX = (.65 * jammed + .35 * ache) * (1 - blasted) + (1.15 + .5 * ache) * blasted;
                    aLZ = -.55 - .45 * blasted;
                    aRZ = .55 + .45 * blasted;
                    bob = -.04 * jammed - .16 * blasted;
                    break;
                }
                case "spine_rip":
                {
                    // beat 1 (0.34): plunged through lower back -> arches hard; beat 2 (0.68): ripped vertically up spine -> collapses
                    double impaled = ex.Hits >= 1 ? Smooth(since / .18) : Smooth(ex.T / .34) * .25;
                    double torn = ex.Hits >= 2 ? Smooth(since / .2) : 0;
                    tX = (.65 * impaled + .22 * jolt) * (1 - torn) - .56 * torn;
                    hX = .88 * impaled * (1 - torn) - .45 * torn;
                    tZ = Math.Sin(time * 42) * .08 * impaled * (1 - torn);
                    aLX = -.45 * impaled * (1 - torn) + .3 * torn;
                    aRX = -.45 * impaled * (1 - torn) + .3 * torn;
                    aLZ = -.9;
                    aRZ = .9;
                    lLX = .32 * torn;
                    lRX = .32 * torn;
                    bob = -.22 * torn;
                    break;
                }
            }
        }
        else if (e.Slumped) Kneel();
        void Kneel()
        {
            // on its knees, bent over, head hanging, heaving for breath
            double k = SlumpK, heave = Math.Sin(time * 2.6 + e.Id), sway = Math.Sin(time * 1.3 + e.Id) * .05; bool fours = e.Def.Boss; // Satan goes down on all fours
            tX = (fours ? -1.25 : -.55) * k - .05 * heave * k; hX = (fours ? .05 : -.55) * k + .06 * heave * k; hZ = sway * 1.5 * k; tZ = sway * .6; bob = -e.SlumpDrop;
            aLX = (fours ? 1.3 : .55) * k + sway; aRX = (fours ? 1.25 : .5) * k - sway; aLZ = -.12 * k; aRZ = .12 * k;
        }
        if (!e.Alive || e.Exec != null || e.Slumped) { }
        else if (legs == 0)
        {
            double crawl = Math.Min(1, e.SpeedNow / .9), cp = phase * 1.6 + e.Id, b = Math.PI * .8, asym = e.Arms == 1 ? 1.7 : 1;
            double Stroke(double t) => b + .72 * Math.Sin(t + .55 * Math.Sin(t));
            aLX = b + (Stroke(cp) - b) * crawl; aRX = b + (Stroke(cp + Math.PI) - b) * crawl; aLZ = -.35; aRZ = .35;
            tY = Math.Sin(cp) * .2 * asym * crawl; tZ = Math.Sin(cp) * .12 * asym * crawl; tX = .1 + Math.Sin(cp * 2) * .1 * crawl; hX = .95 + Math.Sin(cp * 2 + 1) * .12 * crawl; hY = -Math.Sin(cp) * .15 * crawl;
            if (e.Arms == 0) { tY = Math.Sin(cp * .8) * .25 * crawl; tZ = Math.Sin(cp * 1.3) * .28 * crawl; hX = .7; }
        }
        else
        {
            if (legs == 2)
            {
                double s = Math.Sin(phase) * (knight ? .55 : .8) * walk; lLX = s; lRX = -s; aLX = pA - s * .7; aRX = pA + s * .7; bob = Math.Abs(Math.Sin(phase)) * .04 * walk; tX = pT * (.6 + .4 * walk); hX = pH;
                if (walk < .08) { double idle = Math.Sin(time * 1.3 + e.Id); tY = idle * .05; aLX = pA + idle * .06; aRX = pA - idle * .06; if (ghoul) { hY = Math.Sin(time * 2.3 + e.Id * 2) * .35; hX += Math.Sin(time * 5 + e.Id) * .06; } else if (knight) hY = Math.Sin(time * .7 + e.Id) * .5; }
            }
            else
            {
                double side = legL ? 1 : -1, hop1 = Math.Min(1, e.SpeedNow / 1.3), hp = phase * 2.3 + e.Id, hop = Math.Pow(.5 * (1 - Math.Cos(hp)), 1.6), swing = Math.Cos(hp + .4 * Math.Sin(hp)), leg = .62 * swing * hop1;
                if (legL) lLX = leg; else lRX = leg;
                roll = -side * (.14 + .16 * (1 - hop) * hop1); shift = Draw(e.Def, legL ? Part.LegL : Part.LegR).J.X; bob = hop * .16 * hop1;
                tX = pT * .7 - .12 * (1 - hop) * hop1; tY = Math.Sin(hp) * .18 * hop1; tZ = -roll * .5; hX = pH + Math.Sin(hp) * .14 * hop1; hZ = -roll * .6;
                double bal = .55 + .35 * hop;
                if (side > 0) { aRZ = bal; aRX = pA + .7 + .4 * hop; aLX = pA + .25 * swing; } else { aLZ = -bal; aLX = pA + .7 + .4 * hop; aRX = pA + .25 * swing; }
            }
            double at = e.AttackT, prim = double.NaN, sec = double.NaN, arc = Math.Sin(Math.Min(1, at) * Math.PI);
            switch (e.AttackKind)
            {
                case "claw" or "rake":
                    static double Swing(double t) => t < .5 ? Lerp(.55, 2.5, t / .5) : Lerp(2.5, 0, (t - .5) / .25);
                    prim = Swing(at); sec = Swing(at - .12); tX = -.45 * arc; break;
                case "bite" or "snap" or "peck": tX = -.65 * arc; hX = .5; prim = sec = 1.1; break;
                case "shoot": { double sp = Smooth(at / .35); prim = Lerp(.05, 1.5, sp); sec = Lerp(.05, 1.28, sp); aLZ = Lerp(0, .25, sp); tX = -.05 * sp; hX = Lerp(0, -.05, sp); break; }
                case "sword": prim = at < .55 ? Lerp(0, 2.9, at / .55) : Lerp(2.9, .2, (at - .55) / .25); sec = .2; tX = at >= .55 ? -.35 : .15; break;
                case "roar" or "howl" or "screech": { double rp = Smooth(at * 3); hX = .75 * rp; tX = .25 * rp; tY = Math.Sin(time * 45) * .05 * rp; aLZ = -1.15 * rp; aRZ = 1.15 * rp; aLX = aRX = .2 * rp; break; }
                case "charge": tX = -.65; hX = .45; lLX = Math.Sin(phase); lRX = -lLX; aLX = -.95 + lLX * .3; aRX = -.95 - lLX * .3; bob = Math.Abs(lLX) * .08; break;
                case "swipe": prim = at < .5 ? Lerp(0, 2.6, at / .5) : Lerp(2.6, -.2, (at - .5) / .2); sec = Lerp(0, 1, at / .5); aRZ = at < .5 ? Lerp(0, .4, at / .5) : Lerp(.4, -.5, (at - .5) / .2); tX = -.4 * arc; break;
                case "grab": prim = sec = 1; aLZ = .38; aRZ = -.38; tX = -.42; hX = .25; break; // leaning in, both hands clamped round you
                case "slam":
                    // both fists high over the head, then down into the ground
                    if (at < .62) { double up = Smooth(at / .62); prim = Lerp(.2, 3.05, up); sec = Lerp(.2, 2.6, up); tX = .22 * up; }
                    else { double dn = Smooth((at - .62) / .16); prim = Lerp(3.05, -.35, dn); sec = Lerp(2.6, -.1, dn); tX = Lerp(.22, -.62, dn); }
                    break;
                case "haymaker":
                    // one huge swing from high behind the shoulder
                    if (at < .5) { double up = Smooth(at / .5); prim = Lerp(.2, 2.9, up); sec = Lerp(.2, 1.6, up); aRZ = 1.1 * up; tY = .7 * up; }
                    else { double dn = Smooth((at - .5) / .22); prim = Lerp(2.9, .3, dn); sec = 1.6; aRZ = Lerp(1.1, -.6, dn); tY = Lerp(.7, -.8, dn); tX = -.3 * dn; }
                    break;
                case "pound": { double beat = Math.Abs(Math.Sin(time * 7)); aLX = aRX = 1.4 + .5 * beat; aLZ = -.5 + .3 * beat; aRZ = .5 - .3 * beat; tX = .25 + .1 * beat; hX = -.3; bob = -.05 * beat; break; }
                case "buffet": aLZ = -1.2 * arc; aRZ = 1.2 * arc; aLX = aRX = .3; tX = -.25 * arc; break;
                case "dive" or "swoop":
                    if (e.LeapY > .4) { tX = -.85; hX = .55; prim = sec = 2.25; aLZ = -.75; aRZ = .75; lLX = lRX = -.65; } else { tX = -.5; prim = sec = 1.6; }
                    break;
                case "combo":
                    prim = at < .38 ? Lerp(.4, 2.7, at / .38) : Lerp(2.7, -.3, (at - .38) / .2); sec = at < .4 ? .5 : at < .72 ? Lerp(.5, 2.8, (at - .4) / .32) : Lerp(2.8, -.2, (at - .72) / .2);
                    tY = Math.Sin(at * Math.PI * 2) * .55; tX = -.48; break;
                case "blink": tX = -.7; aLX = aRX = -.8; aLZ = -.5; aRZ = .5; break;
                case "cast": { double cp = Smooth(at / .45); prim = Lerp(.2, 2.25, cp); sec = Lerp(.2, 1.45, cp); aLZ = -.45 * cp; tX = .18 * cp; bob = .12 * Math.Sin(time * 5); break; }
                case "wavecast":
                    {
                        double wp = at < .65 ? Smooth(at / .65) : 1 - Smooth((at - .65) / .25); prim = Lerp(.3, 2.85, wp); sec = Lerp(.3, 2.65, wp); aLZ = -.85 * wp; aRZ = .85 * wp;
                        tX = at < .65 ? .25 * wp : -.55; bob = at < .65 ? .22 * wp : -.1; break;
                    }
                case "headbutt" or "bodycheck": tX = -.55 * arc; hX = .35 * arc; break;
                case "spit": { double sp = Smooth(at / .4); hX = .45 * arc; tX = -.25 * sp; prim = sec = .9 * sp; aLZ = -.6 * sp; aRZ = .6 * sp; break; }
                case "stun": hX = .3 + Math.Sin(time * 14) * .35; hZ = Math.Sin(time * 11) * .3; tX = .3 + Math.Sin(time * 5) * .1; aLX = aRX = .2; lLX = lRX = 0; break;
                case "lunge" or "pounce":
                    if (at < .4) { tX = -.55 * at / .4; prim = sec = -.9 * at / .4; }
                    else if (at < .8) { tX = -1.15; prim = sec = 2.3; lLX = lRX = -.8; bob = 0; }
                    else { tX = Lerp(-1.15, -.2, (at - .8) / .2); prim = sec = Lerp(2.3, .5, (at - .8) / .2); }
                    break;
            }
            if (!double.IsNaN(prim)) { if (armR) { aRX = prim; if (armL) aLX = sec; } else if (armL) aLX = prim; }
        }
        if (e.Alive && e.Exec == null && e.Def.Floats) bob += .16 + Math.Sin(time * 3.4 + e.Id) * .08;
        if (e.Alive && e.Exec == null && e.Fly != null && e.LeapY > .2) bob += Math.Sin(time * 16) * .06;
        if (e.Alive && e.Exec == null && e.Boss != null && e.LeapY > .3) { double beat = Math.Sin(e.Boss.Flap); bob += beat * .14; tX += .16 + beat * .07; lLX = .36 + beat * .12; lRX = .26 - beat * .12; }
        if (e.Alive)
        {
            double flinch = Math.Min(1, e.Flinch / .2); tX += .35 * flinch; hX += .45 * flinch;
            double Ratio(Part p) => e[p].Hp / Math.Max(1, e[p].Max);
            double tr = Ratio(Part.Torso); if (tr < .48 && e.Exec == null) tX += .18 * (.48 - tr) / .48;
            if (e.AttackKind == null && !e.Flung)
            {
                double l = Ratio(Part.ArmL), r = Ratio(Part.ArmR);
                if (armL && l < .55) { double k = (.55 - l) / .55; aLX *= 1 - .45 * k; aLZ -= .14 * k; }
                if (armR && r < .55) { double k = (.55 - r) / .55; aRX *= 1 - .45 * k; aRZ += .14 * k; }
            }
            if (legs == 2 && walk > .15 && !e.Flung)
            {
                double l = Ratio(Part.LegL), r = Ratio(Part.LegR), low = Math.Min(l, r), s = l < r ? 1 : -1;
                if (low < .55 && l != r) { double k = (.55 - low) / .55 * walk * Math.Max(0, s * Math.Sin(phase)); bob -= .085 * k; tZ -= s * .14 * k; }
            }
            if (e.Flung)
            {
                // thrown through the air: tumbling, arms and legs thrashing
                double f = Math.Sin(time * 28 + e.Id); roll += e.FlungRoll; aLX = -2.2 + f * .85; aRX = -2.2 - f * .85; aLZ = -.75; aRZ = .75; lLX = f * .9; lRX = -f * .9;
            }
            else if (Math.Max(e.Stagger, e.ParriedT) is > 0 and var wob) { tZ += Math.Sin(time * 22) * .18 * Math.Min(1, wob * 2.5); tX += .22 * Math.Min(1, wob); }
            // the head follows you
            if (!e.Flung && !e.Slumped && e.Exec == null)
            {
            var near = w.Nearest(e.X, e.Z).P; double d = Math.Atan2(-(near.X - e.X), -(near.Z - e.Z)) - e.Yaw; d = Math.Atan2(Math.Sin(d), Math.Cos(d));
            headTurn += ((e.Alert || !e.Actor && e.DistP < 14 ? M.Clamp(d, -1, 1) : Math.Sin(time * .6 + e.Id) * .45) - headTurn) * Math.Min(1, 6 * dt); hY += headTurn;
            }
        }
        if (!double.IsNaN(e.ThrowArm)) { if (armL) { aLX = e.ThrowArm; aLZ = -.25; } if (armR) { aRX = e.ThrowArm; aRZ = .25; } tX = -.25 * Math.Min(1, e.ThrowArm / 2.6); }
        g[4].Rotation = new((float)lLX, 0, 0); g[5].Rotation = new((float)lRX, 0, 0);
        g[2].Basis = Assets.Rot(aLX, 0, aLZ); g[3].Basis = Assets.Rot(aRX, 0, aRZ); g[1].Basis = Assets.Rot(tX, tY, tZ); g[0].Basis = Assets.Rot(hX, hY, hZ);
        if (e.Fly != null)
        {
            // big beats in the air, small breathing ones on the ground, hanging when dead
            double flap = !e.Alive || e.Exec != null ? -.3 : e.LeapY > .3 ? .15 + .75 * Math.Sin(e.Fly.FlapPhase) : -.05 + .1 * Math.Sin(time * 2.2 + e.Id);
            wings[0].Rotation = new(0, 0, (float)-flap); wings[1].Rotation = new(0, 0, (float)flap);
        }
        root.Scale = new Vector3(1, (float)(1 - squash), 1) * (float)e.Def.Scale;
        PoseHinges(aLX, aRX, pA, phase, walk, time);
        inner.Rotation = new(0, 0, (float)roll); inner.Position = new((float)(shift * (1 - Math.Cos(roll))), (float)(-Skeleton.PivotY + bob - shift * Math.Sin(roll)), 0);
        if (!e.Alive && !e.Gibbed) { RagStart(); RagUpdate(dt); }
    }

    double SlumpK => E.Def.Giant ? Math.Min(1, E.SlumpDrop / E.Def.Slump) : 0;
    /// <summary>Elbows, knees and jaw.</summary>
    void PoseHinges(double aLX, double aRX, double pA, double phase, double walk, double time)
    {
        var e = E; double at = e.AttackT;
        double Elbow(double x, double s) => Math.Min(1.7, .38 + .7 * Math.Max(0, x - pA) + walk * .45 * (.5 + .5 * s));
        double eL = Elbow(aLX, Math.Sin(phase)), eR = Elbow(aRX, -Math.Sin(phase)), kL = -.14 - walk * 1.15 * Math.Max(0, Math.Cos(phase)), kR = -.14 - walk * 1.15 * Math.Max(0, -Math.Cos(phase));
        double jaw = .06 + .07 * (.5 + .5 * Math.Sin(time * 1.7 + e.Id));
        if (!e.Alive) { eL = eR = .35; kL = kR = -.25; jaw = .38; }
        else if (e.Exec != null && !e.Slumped) { eL = eR = .6; jaw = .5 + .2 * Math.Sin(time * 9); }
        else if (e.Slumped) { kL = kR = -.14 - 1.42 * SlumpK; eL = eR = e.Exec != null ? .7 : .3; jaw = e.Exec != null ? .6 + .2 * Math.Sin(time * 9) : .3 + .2 * Math.Max(0, Math.Sin(time * 2.6 + e.Id)); }
        else
        {
            if (e.Alert && e.AttackKind == null) jaw = Math.Max(jaw, .16 + .14 * Math.Max(0, Math.Sin(time * 7 + e.Id)));
            if (e.AttackKind is "roar" or "howl" or "screech") jaw = Math.Max(jaw, .75 * Smooth(at * 4)); else if (e.AttackKind is "bite" or "snap" or "peck") jaw = Math.Max(jaw, at < .45 ? .8 * Smooth(at / .3) : .8 * (1 - Smooth((at - .45) / .12))); else if (e.AttackKind != null) jaw = Math.Max(jaw, .7 * Math.Sin(Math.Min(1, at) * Math.PI));
            if (e.AttackKind == "grab") { eL = eR = .45; jaw = .55 + .15 * Math.Sin(time * 6); }
            if (e.AttackKind is "lunge" or "pounce") kL = kR = at > .4 && at < .8 ? -.15 : -.7 * Math.Sin(Math.Min(1, at) * Math.PI); else if (e.AttackKind == "slam") kL = kR = -.35 * Math.Sin(Math.Min(1, at) * Math.PI);
            jaw = Math.Max(jaw, Math.Max(.55 * Math.Min(1, e.Flinch / .2), e.HurtFlash > .05 ? .45 : 0));
        }
        if (e.Alive && e.Flung) { eL = .8 + Math.Sin(time * 25 + e.Id) * .6; eR = .8 - Math.Sin(time * 23 + e.Id) * .6; kL = -.6 - Math.Sin(time * 21) * .4; kR = -.6 + Math.Sin(time * 21) * .4; jaw = .65; }
        void Set(Part p, double x) { if (hinge[(int)p] is Node3D h) h.Rotation = new((float)x, 0, 0); }
        Set(Part.ArmL, eL); Set(Part.ArmR, eR); Set(Part.LegL, kL); Set(Part.LegR, kR); Set(Part.Head, -jaw);
    }
}
