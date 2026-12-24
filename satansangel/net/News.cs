using System;
using System.Collections.Generic;
using System.Reflection;
namespace Bloodkeep;

/// <summary>Passes on what is announced on the host's message board (a shot, a hit, a scream) to the other PCs, so that they see and hear it too.</summary>
public sealed class News
{
    static readonly Type[] kinds = { typeof(Enemy), typeof(DieEvent), typeof(WoundEvent), typeof(V3), typeof(Harpoon), typeof(Gate), typeof(Projectile), typeof(Gib), typeof(RayHit), typeof(SplatEvent), typeof(HurtEvent), typeof(LandEvent), typeof(FlapEvent),
        typeof(PitfallEvent), typeof(SmashEvent), typeof(ShatterEvent), typeof(LimbEvent), typeof(KillEvent), typeof(ExecHitEvent), typeof(string), typeof(bool), typeof(PoolEvent) };
    /// <summary>These follow from the pictures of the world, or are only meant for the rules.</summary>
    static readonly HashSet<string> never = new() { "projectile:spawn", "projectile:remove", "shockwave:spawn", "shockwave:remove", "enemy:spawn", "enemy:sever", "enemy:armorBreak", "enemy:wingLost", "level:enter", "player:lavaTouch" };
    /// <summary>These a player's own PC has already shown when it happened.</summary>
    static readonly HashSet<string> own = new() { "player:step", "player:land", "player:wingStart", "player:wingFlap", "player:wingStop", "player:wingEmpty", "player:bloodEnter", "player:acidEnter", "player:pitfall", "weapon:fire", "weapon:pump", "weapon:dry", "sword:swing", "world:slowmo" };
    static readonly Dictionary<Type, FieldInfo[]> parts = new();
    static FieldInfo[] Parts(Type t) { if (parts.TryGetValue(t, out var f)) return f; f = t.GetFields(BindingFlags.Public | BindingFlags.Instance); Array.Sort(f, (a, b) => a.MetadataToken - b.MetadataToken); return parts[t] = f; }
    readonly World w; readonly Sync sync; public News(World world, Sync s) { w = world; sync = s; }

    /// <summary>Whether the player in this seat has to be told.</summary>
    public bool For(string name, Seat to) => !(w.Me == to && own.Contains(name)) && (name != "hud:message" || w.ToAll || w.Me == to);
    /// <summary>null = nothing to send.</summary>
    public byte[]? Write(string name, object? data)
    {
        if (w.Bus.Quiet > 0 || never.Contains(name)) return null; int kind = 0; if (data != null && (kind = Array.IndexOf(kinds, data.GetType()) + 1) == 0) return null;
        var p = new Pack().Var((uint)sync.Words.Of(name)).U8(w.Me.Id).U8(kind); if (data != null) Put(p, data, true); return p.Done();
    }
    void Put(Pack p, object? o, bool top)
    {
        switch (o)
        {
            case double d: p.F32(d); break; case int i: p.Int(i); break; case bool b: p.U8(b ? 1 : 0); break; case string s: p.Str(s); break; case V3 v: p.F32(v.X).F32(v.Y).F32(v.Z); break; case Enum e: p.Int(Convert.ToInt32(e)); break;
            case Enemy e: p.Int(e.Id); break; case Seat s: p.Int(s.Id + 1); break; case Gate g: p.U8(g.Level); break; case Stalactite s: p.Int(w.Spikes.IndexOf(s) + 1); break; case Harpoon h: p.F32(h.X).F32(h.Y).F32(h.Z).F32(h.Dx).F32(h.Dy).F32(h.Dz); break;
            case null: if (top) throw new InvalidOperationException(); p.Int(0); break;
            default: foreach (var f in Parts(o.GetType())) { var v = f.GetValue(o); if (Nullable.GetUnderlyingType(f.FieldType) != null) p.Int(v == null ? 0 : Convert.ToInt32(v) + 1); else if (f.FieldType == typeof(string)) { p.U8(v == null ? 0 : 1); if (v != null) p.Str((string)v); } else Put(p, v, false); } break;
        }
    }
    object? Get(ref Unpack r, Type t)
    {
        if (t == typeof(double)) return r.F32(); if (t == typeof(int)) return r.Int(); if (t == typeof(bool)) return r.U8() != 0; if (t == typeof(string)) return r.Str(); if (t == typeof(V3)) return new V3(r.F32(), r.F32(), r.F32()); if (t.IsEnum) return Enum.ToObject(t, r.Int());
        if (Nullable.GetUnderlyingType(t) is { } inner) { int v = r.Int(); return v == 0 ? null : Enum.ToObject(inner, v - 1); }
        if (t == typeof(Enemy)) return sync.Foes.GetValueOrDefault(r.Int()); if (t == typeof(Seat)) { int n = r.Int(); return n > 0 && n <= w.Seats.Length ? w.Seats[n - 1] : null; }
        if (t == typeof(Gate)) { int n = r.U8(); return n is >= 1 and <= 5 ? w.Level.Stages[n].Gate : throw new FormatException(); } if (t == typeof(Stalactite)) { int n = r.Int(); return n > 0 && n <= w.Spikes.Count ? w.Spikes[n - 1] : null; }
        var o = Activator.CreateInstance(t)!; foreach (var f in Parts(t)) { if (f.FieldType == typeof(string)) { f.SetValue(o, r.U8() != 0 ? r.Str() : null); continue; } var v = Get(ref r, f.FieldType); if (v != null || f.FieldType != typeof(Enemy) || t == typeof(Projectile)) f.SetValue(o, v); } return o;
    }
    /// <summary>On a guest: announce it here too.</summary>
    public void Read(ref Unpack r)
    {
        string name = sync.Words.At((int)r.Var()) ?? throw new FormatException("unknown news"); int who = r.U8(), kind = r.U8(); if (who >= w.Seats.Length || kind > kinds.Length) throw new FormatException(); var seat = w.Seats[who]; object? data = null;
        if (kind > 0 && kinds[kind - 1] == typeof(Harpoon)) { var h = seat.Hook; h.X = r.F32(); h.Y = r.F32(); h.Z = r.F32(); h.Dx = r.F32(); h.Dy = r.F32(); h.Dz = r.F32(); data = h; }
        else if (kind > 0) { data = Get(ref r, kinds[kind - 1]); if (data == null || data is DieEvent { E: null } or WoundEvent { E: null } or ExecHitEvent { E: null }) return; } // about somebody we do not know
        if (name == "gib:spawn") { w.Gibs.Put((Gib)data!); return; }
        if (data is PoolEvent pool) { w.AddPool(pool); return; }
        if (name == "gib:remove") { int id = ((Gib)data!).Id; if (w.Gibs.Bodies.Find(g => g.Id == id) is { } mine) w.Gibs.Take(mine); return; }
        if (name == "enemy:wound") { var v = (WoundEvent)data!; v.E.Wounds.Add(v.W); }
        w.As(name == "hud:message" ? w.You : seat, () => w.Bus.Emit(name, data));
    }

    // ---------- blood, dust and sparks ----------
    public static byte[] Puff(int kind, double x, double y, double z, double dx, double dy, double dz, int count, double speed, double spread) =>
        new Pack().U8(kind).Int((int)(x * 32)).Int((int)(y * 32)).Int((int)(z * 32)).Int((int)(dx * 20)).Int((int)(dy * 20)).Int((int)(dz * 20)).U8(Math.Min(count, 255)).U8((int)Math.Clamp(speed * 20, 0, 255)).U8((int)Math.Clamp(spread * 20, 0, 255)).Done();
    public void ReadPuff(ref Unpack r) => w.Particles.Again(r.U8(), r.Int() / 32.0, r.Int() / 32.0, r.Int() / 32.0, r.Int() / 20.0, r.Int() / 20.0, r.Int() / 20.0, r.U8(), r.U8() / 20.0, r.U8() / 20.0);
}
