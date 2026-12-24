using System;
using System.Text;
namespace Bloodkeep;

/// <summary>Packs numbers and words into as few bytes as possible, to send them to another PC.</summary>
public sealed class Pack
{
    byte[] buf = new byte[256]; public int Length { get; private set; }
    public byte[] Done() => buf.AsSpan(0, Length).ToArray(); public void Clear() => Length = 0;
    Span<byte> Room(int n) { if (Length + n > buf.Length) Array.Resize(ref buf, Math.Max(buf.Length * 2, Length + n)); var s = buf.AsSpan(Length, n); Length += n; return s; }
    public Pack U8(int v) { Room(1)[0] = (byte)v; return this; }
    public Pack U16(int v) { BitConverter.TryWriteBytes(Room(2), (ushort)v); return this; }
    public Pack U32(uint v) { BitConverter.TryWriteBytes(Room(4), v); return this; }
    public Pack U64(ulong v) { BitConverter.TryWriteBytes(Room(8), v); return this; }
    public Pack F32(double v) { BitConverter.TryWriteBytes(Room(4), (float)v); return this; }
    /// <summary>A whole number; small ones take one byte.</summary>
    public Pack Var(uint v) { while (v > 127) { U8((int)(v & 127 | 128)); v >>= 7; } return U8((int)v); }
    public Pack Int(int v) => Var((uint)(v << 1 ^ v >> 31));
    public Pack Str(string s) { var b = Encoding.UTF8.GetBytes(s); Var((uint)b.Length); return Raw(b); }
    public Pack Raw(ReadOnlySpan<byte> b) { b.CopyTo(Room(b.Length)); return this; }
}

/// <summary>Reads what Pack wrote. Throws when there is less than promised: whoever reads must be ready for that, a packet can be anything.</summary>
public ref struct Unpack
{
    ReadOnlySpan<byte> rest; public Unpack(ReadOnlySpan<byte> b) => rest = b;
    public int Left => rest.Length;
    public ReadOnlySpan<byte> Raw(int n) { if (n < 0 || n > rest.Length) throw new FormatException("packet too short"); var s = rest[..n]; rest = rest[n..]; return s; }
    public byte U8() => Raw(1)[0]; public ushort U16() => BitConverter.ToUInt16(Raw(2)); public uint U32() => BitConverter.ToUInt32(Raw(4)); public ulong U64() => BitConverter.ToUInt64(Raw(8));
    public double F32() => BitConverter.ToSingle(Raw(4));
    public uint Var() { uint v = 0; for (int i = 0; i < 35; i += 7) { byte b = U8(); v |= (uint)(b & 127) << i; if (b < 128) return v; } throw new FormatException("number too long"); }
    public int Int() { uint v = Var(); return (int)(v >> 1) ^ -(int)(v & 1); }
    public string Str() { int n = (int)Var(); if (n > 400) throw new FormatException("word too long"); return Encoding.UTF8.GetString(Raw(n)); }
}
