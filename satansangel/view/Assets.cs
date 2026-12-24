using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using Godot;
namespace Bloodkeep;

/// <summary>Loads pictures, 3D models and surface materials, each only once.</summary>
public static class Assets
{
    /// <summary>One piece of a model that uses one material. Corners are kept for finding where wounds go.</summary>
    public sealed class Piece { public string Mat = ""; public Vector3[] Pos = null!, Nrm = null!; public Vector2[] Uv = null!; public int[] Idx = null!; public Color[]? Col; }
    static readonly Dictionary<string, Texture2D> texs = new();
    static readonly Dictionary<string, ShaderMaterial> mats = new();
    static readonly Dictionary<string, Piece[]> models = new();
    static readonly Dictionary<string, ArrayMesh> meshes = new();
    static JsonElement info; static byte[] bin = Array.Empty<byte>();

    static void Open()
    {
        if (bin.Length > 0) return;
        info = JsonDocument.Parse(FileAccess.GetFileAsString("res://assets/models.json")).RootElement;
        bin = FileAccess.GetFileAsBytes("res://assets/models.bin");
    }
    public static Texture2D Tex(string name) { if (!texs.TryGetValue(name, out var t)) texs[name] = t = GD.Load<Texture2D>($"res://assets/tex/{name}.png"); return t; }
    public static Shader Shader(string name) => GD.Load<Shader>($"res://view/shaders/{name}.gdshader");
    public static ShaderMaterial Make(string shader, params (string, Variant)[] values)
    {
        var m = new ShaderMaterial { Shader = Shader(shader) };
        foreach (var (k, v) in values) m.SetShaderParameter(k, v);
        return m;
    }

    /// <summary>Surface by name: picture[*r,g,b][|flags]. Flags: a = see-through holes, g = glows a little (gore), n = throws no shadow.</summary>
    public static ShaderMaterial Surface(string name)
    {
        if (mats.TryGetValue(name, out var m)) return m;
        var bar = name.Split('|'); var star = bar[0].Split('*'); string tex = star[0];
        if (tex is "jewel" or "ruby") return mats[name] = Make("lit", ("tint", Vector3.Zero), ("glow", tex == "ruby" ? new Vector3(1.8f, .45f, .35f) : new Vector3(.75f, .95f, 1.9f)), ("shine", 0f));
        if (tex == "lava") { m = Make("lava", ("wave_amp", .045f), ("wave_speed", .55f)); m.RenderPriority = -100; return mats[name] = m; }
        m = Make(tex is "wall_blood" or "floor_blood" or "ceil_blood" ? "bloody" : "lit");
        if (tex[0] == '#') { var c = new Color(tex).SrgbToLinear(); m.SetShaderParameter("tint", new Vector3(c.R, c.G, c.B)); }
        else m.SetShaderParameter("tex", Tex(tex));
        if (tex is "floor_hell" or "floor_rock") m.SetShaderParameter("ember", .45f); // glowing cracks
        if (star.Length > 1) { var p = star[1].Split(','); m.SetShaderParameter("tint", new Vector3(F(p[0]), F(p[1]), F(p[2]))); }
        if (Array.IndexOf(bar, "a") > 0) m.SetShaderParameter("cut", .5f);
        if (Array.IndexOf(bar, "g") > 0) m.SetShaderParameter("full", .14f);
        return mats[name] = m;
        static float F(string s) => float.Parse(s, CultureInfo.InvariantCulture);
    }
    static Vector3 V(JsonElement e) => new(e[0].GetSingle(), e[1].GetSingle(), e[2].GetSingle());
    public static ShaderMaterial GunMat(string name)
    {
        if (mats.TryGetValue("gun:" + name, out var m)) return m;
        Open(); var i = info.GetProperty("mats").GetProperty(name);
        m = Make(i.GetProperty("side").GetInt32() == 2 ? "gun_two_sided" : "gun", ("tint", V(i.GetProperty("tint"))), ("rim", i.GetProperty("rim").GetSingle()), ("rough", i.GetProperty("rough").GetSingle()));
        if (i.GetProperty("tex").GetString() is { } tex) m.SetShaderParameter("tex", Tex(tex)); // the blade is plain metal
        return mats["gun:" + name] = m;
    }
    /// <summary>The player's own body.</summary>
    public static ShaderMaterial CloakMat(string name)
    {
        if (mats.TryGetValue("cloak:" + name, out var m)) return m;
        Open(); var i = info.GetProperty("avatar").GetProperty(name); float N(string k) => i.GetProperty(k).GetSingle();
        m = Make(N("side") == 2 ? "cloak_two_sided" : "cloak", ("tint", V(i.GetProperty("tint"))), ("glow", V(i.GetProperty("glow"))), ("rough", N("rough")), ("metal", N("metal")), ("shine", i.GetProperty("flat").GetBoolean() ? 0f : .5f));
        if (i.GetProperty("tex").GetString() is { } tex) m.SetShaderParameter("tex", Tex(tex));
        return mats["cloak:" + name] = m;
    }
    public static ShaderMaterial GoreMat(string name)
    {
        if (mats.TryGetValue("gore:" + name, out var m)) return m;
        // bones cleaned by the acid
        if (name == "acid_bone") return mats["gore:" + name] = Make("lit", ("tex", Tex("bone")), ("tint", new Vector3(1.05f, 1.12f, .96f)), ("full", .3f), ("rough", .42f));
        if (name == "hollow") return mats["gore:" + name] = Make("lit", ("tex", Tex("iron")), ("tint", new Vector3(.08f, .14f, .06f)));
        Open(); var i = info.GetProperty("gore").GetProperty(name);
        return mats["gore:" + name] = Make("lit", ("tex", Tex(i.GetProperty("tex").GetString()!)), ("tint", V(i.GetProperty("tint"))), ("full", i.GetProperty("full").GetSingle()));
    }
    public static ShaderMaterial BodyMat(string type, string slot)
    {
        Open(); var name = info.GetProperty("slots").GetProperty(type).GetProperty(slot).GetString()!;
        if (mats.TryGetValue("body:" + name, out var m)) return m;
        var tex = Tex(name);
        return mats["body:" + name] = slot is "eye" or "glow" ? Make("lit", ("tex", tex), ("full", 1f)) : Make("body", ("tex", tex), ("gore", Tex("gore")), ("ember", name == "foe_ember" ? 1f : 0f));
    }

    /// <summary>One half (main or lower) of an enemy's body part, or of the armour over it.</summary>
    public static ArrayMesh BodyMesh(string type, Part part, string seg, bool armor = false) => ModelMesh($"{type}{(armor ? "_armor" : "")}|{EnemyView.PartName(part)}|{seg}", slot => BodyMat(type, slot));
    /// <summary>Size and place of the torn-open chest for this enemy.</summary>
    public static (Vector3 Size, Vector3 At) Rib(string type) { Open(); var r = info.GetProperty("rib").GetProperty(type); return (V(r.GetProperty("scale")), V(r.GetProperty("pos"))); }

    static readonly Dictionary<ShaderMaterial, ShaderMaterial> inHand = new();
    /// <summary>The same surface, but drawn with the weapon in your hands instead of in the world.</summary>
    public static ShaderMaterial InHand(ShaderMaterial m)
    {
        if (inHand.TryGetValue(m, out var g)) return g;
        g = (ShaderMaterial)m.Duplicate(); g.Shader = Shader(m.Shader == Shader("body") ? "gun_body" : "gun");
        return inHand[m] = g;
    }

    public static Piece[] Model(string name)
    {
        if (models.TryGetValue(name, out var list)) return list;
        Open();
        if (!info.GetProperty("index").TryGetProperty(name, out var ix)) return models[name] = Array.Empty<Piece>();
        list = new Piece[ix.GetArrayLength()]; int k = 0;
        foreach (var e in ix.EnumerateArray())
        {
            int nv = e.GetProperty("nv").GetInt32(), ni = e.GetProperty("ni").GetInt32(), p = e.GetProperty("pos").GetInt32(), n = e.GetProperty("nrm").GetInt32(), u = e.GetProperty("uv").GetInt32(), x = e.GetProperty("idx").GetInt32();
            var pc = new Piece { Mat = e.GetProperty("mat").GetString()!, Pos = new Vector3[nv], Nrm = new Vector3[nv], Uv = new Vector2[nv], Idx = new int[ni] };
            float R(int at) => BitConverter.ToSingle(bin, at);
            if (e.TryGetProperty("col", out var cx)) { int c = cx.GetInt32(); pc.Col = new Color[nv]; for (int i = 0; i < nv; i++) pc.Col[i] = new(bin[c + i * 4] / 255f, bin[c + i * 4 + 1] / 255f, bin[c + i * 4 + 2] / 255f); } // soft shadows, blood and dirt
            for (int i = 0; i < nv; i++)
            {
                pc.Pos[i] = new(R(p + i * 12), R(p + i * 12 + 4), R(p + i * 12 + 8)); pc.Nrm[i] = new(R(n + i * 12), R(n + i * 12 + 4), R(n + i * 12 + 8));
                pc.Uv[i] = new(R(u + i * 8), 1 - R(u + i * 8 + 4));
            }
            for (int i = 0; i < ni; i += 3) { pc.Idx[i] = BitConverter.ToInt32(bin, x + i * 4); pc.Idx[i + 1] = BitConverter.ToInt32(bin, x + i * 4 + 8); pc.Idx[i + 2] = BitConverter.ToInt32(bin, x + i * 4 + 4); }
            list[k++] = pc;
        }
        return models[name] = list;
    }
    static readonly Godot.Collections.Array<Godot.Collections.Array> noBlend = new(); static readonly Godot.Collections.Dictionary noLods = new();
    /// <summary>Hands a shape over to Godot. The caller must write "using var" for the shape: otherwise C# may throw it away halfway, and now and then a piece of the level is missing.</summary>
    public static void Give(ArrayMesh mesh, Godot.Collections.Array shape) => mesh.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, shape, noBlend, noLods);
    static void Add(ArrayMesh mesh, Vector3[] pos, Vector3[] nrm, Vector2[] uv, int[] idx, Color[]? col, Material mat)
    {
        using var a = new Godot.Collections.Array(); a.Resize((int)Mesh.ArrayType.Max);
        a[(int)Mesh.ArrayType.Vertex] = pos; a[(int)Mesh.ArrayType.Normal] = nrm; a[(int)Mesh.ArrayType.TexUV] = uv; a[(int)Mesh.ArrayType.Index] = idx;
        if (col != null) a[(int)Mesh.ArrayType.Color] = col;
        Give(mesh, a);
        mesh.SurfaceSetMaterial(mesh.GetSurfaceCount() - 1, mat);
    }
    /// <summary>A ready model; look = which set of materials it uses (gun, gore or body).</summary>
    public static ArrayMesh ModelMesh(string name, Func<string, ShaderMaterial> look)
    {
        if (meshes.TryGetValue(name, out var m)) return m;
        m = new ArrayMesh();
        foreach (var p in Model(name)) Add(m, p.Pos, p.Nrm, p.Uv, p.Idx, p.Col, look(p.Mat));
        return meshes[name] = m;
    }
    public static ArrayMesh FromGeo(GeoBuf b, Material mat) { var m = new ArrayMesh(); Append(m, b, mat); return m; }
    /// <summary>Adds one more piece to a model.</summary>
    public static void Append(ArrayMesh m, GeoBuf b, Material mat)
    {
        if (b.Pos.Count == 0) return;
        int n = b.Pos.Count; var pos = new Vector3[n]; var nrm = new Vector3[n]; var uv = new Vector2[n]; var idx = new int[b.Idx.Count]; var col = b.Col.Count == n && n > 0 ? new Color[n] : null;
        for (int i = 0; i < n; i++)
        {
            pos[i] = new(b.Pos[i].X, b.Pos[i].Y, b.Pos[i].Z); nrm[i] = new(b.Nrm[i].X, b.Nrm[i].Y, b.Nrm[i].Z); uv[i] = new(b.Uv[i].X, 1 - b.Uv[i].Y);
            if (col != null) col[i] = new(b.Col[i].X, b.Col[i].Y, b.Col[i].Z);
        }
        for (int i = 0; i < idx.Length; i += 3) { idx[i] = b.Idx[i]; idx[i + 1] = b.Idx[i + 2]; idx[i + 2] = b.Idx[i + 1]; }
        Add(m, pos, nrm, uv, idx, col, mat);
    }
    public static MeshInstance3D Node(Mesh m, bool shadow = true) => new() { Mesh = m, CastShadow = shadow ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off };
    /// <summary>Who may see this thing and everything in it (see Eye).</summary>
    public static void Layers(Node n, uint mask) { if (n is VisualInstance3D v) v.Layers = mask; foreach (var c in n.GetChildren()) Layers(c, mask); }
    /// <summary>Turn made in x, y, z order, like the browser game.</summary>
    public static Basis Rot(double x, double y, double z) => Basis.FromEuler(new Vector3((float)x, (float)y, (float)z), EulerOrder.Xyz);
}

/// <summary>Many small pictures drawn in one go; each has a place and four free numbers.</summary>
public sealed class Cards
{
    public readonly MultiMeshInstance3D Node; readonly MultiMesh mm; readonly float[] buf; public int Count;
    public Cards(Mesh mesh, Material mat, int max)
    {
        mm = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseCustomData = true, Mesh = mesh, InstanceCount = max, VisibleInstanceCount = 0 };
        mm.CustomAabb = new Aabb(new Vector3(-2000, -2000, -2000), new Vector3(4000, 4000, 4000));
        buf = new float[max * 16];
        Node = new MultiMeshInstance3D { Multimesh = mm, MaterialOverride = mat, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
    }
    public void Set(int i, in Transform3D t, float a, float b, float c, float d)
    {
        int o = i * 16; var s = buf.AsSpan(o, 16);
        s[0] = t.Basis.X.X; s[1] = t.Basis.Y.X; s[2] = t.Basis.Z.X; s[3] = t.Origin.X;
        s[4] = t.Basis.X.Y; s[5] = t.Basis.Y.Y; s[6] = t.Basis.Z.Y; s[7] = t.Origin.Y;
        s[8] = t.Basis.X.Z; s[9] = t.Basis.Y.Z; s[10] = t.Basis.Z.Z; s[11] = t.Origin.Z;
        s[12] = a; s[13] = b; s[14] = c; s[15] = d;
    }
    public void Add(in Transform3D t, float a, float b, float c, float d) { if (Count < mm.InstanceCount) Set(Count++, t, a, b, c, d); }
    public void Send() { mm.VisibleInstanceCount = Count; if (Count > 0) mm.Buffer = buf; }
}
