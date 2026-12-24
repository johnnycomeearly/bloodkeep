using System;
using System.Collections.Generic;
using System.Numerics;
namespace Bloodkeep;

// A small sound workshop that works like the one built into web browsers ("Web Audio"), so the browser game's sounds can be made
// here in the same way: sources (recordings, tones, hiss) run through filters and volume knobs into the loudspeakers.
// Everything is worked out in blocks of 128 samples; times are rounded to 8 samples (0.2 ms).

/// <summary>A recording (or made-up noise) held in memory.</summary>
public sealed class Clip { public float[] L = Array.Empty<float>(), R = Array.Empty<float>(); public int Rate = 44100; public double Length => L.Length / (double)Rate; public bool Stereo => !ReferenceEquals(L, R); }

/// <summary>A knob that can be turned over time: jumps, straight or curved slides, and easing towards a value.</summary>
public sealed class Knob
{
    enum Kind { Set, Line, Exp, Ease, Fade }
    struct Move { public Kind K; public double T, V, Tau; }
    readonly Synth s; readonly List<Move> next = new(); public readonly List<Link> In = new();
    double v; Kind now = Kind.Set; double t0, v0, t1, v1, tau; public bool Moving => now != Kind.Set || next.Count > 0 || In.Count > 0;
    public readonly float[] Buf = new float[Synth.Block];
    public Knob(Synth s, double v) { this.s = s; this.v = v; }
    /// <summary>The value right now; setting it jumps there at once.</summary>
    public double Value { get => v; set { next.Clear(); now = Kind.Set; v = value; } }
    static double Snap(double t) => Math.Round(t * Synth.Grid) / Synth.Grid;
    void Add(Kind k, double val, double t, double tau = 0) { t = Snap(t); int i = next.Count; while (i > 0 && next[i - 1].T > t) i--; next.Insert(i, new Move { K = k, T = t, V = val, Tau = tau }); }
    public void Set(double val, double t) => Add(Kind.Set, val, t);
    public void Line(double val, double t) => Add(Kind.Line, val, t);
    public void Exp(double val, double t) => Add(Kind.Exp, val, t);
    public void Ease(double val, double t, double tau) => Add(Kind.Ease, val, t, tau);
    /// <summary>Glides with a smooth, natural sounding fade, starting from wherever it is right now.</summary>
    public void Fade(double val, double sec) { next.Clear(); now = Kind.Set; Add(Kind.Fade, val, s.Time, sec); }
    /// <summary>Forgets everything that was still to come.</summary>
    public void Clear() { next.Clear(); if (now is Kind.Line or Kind.Exp or Kind.Fade) now = Kind.Set; }
    double At(double t)
    {
        switch (now)
        {
            case Kind.Line: return t >= t1 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
            case Kind.Exp: return t >= t1 ? v1 : v0 * v1 <= 0 ? v0 : v0 * Math.Pow(v1 / v0, (t - t0) / (t1 - t0));
            case Kind.Ease: return v1 + (v0 - v1) * Math.Exp(-(t - t0) / tau);
            case Kind.Fade: { double x = Math.Min(1, (t - t0) / tau); return v1 > v0 ? v0 + (v1 - v0) * Math.Sin(x * Math.PI / 2) : v1 + (v0 - v1) * Math.Cos(x * Math.PI / 2); }
            default: return v;
        }
    }
    void Reach(double t)
    {
        const double eps = 1e-7;
        while (true)
        {
            if (now is Kind.Line or Kind.Exp) { if (t < t1 - eps) return; v = v1; now = Kind.Set; t0 = t1; }
            else if (now == Kind.Fade && t >= t0 + tau - eps) { v = v1; now = Kind.Set; }
            if (next.Count == 0) return; var m = next[0];
            if (m.K is Kind.Line or Kind.Exp)
            {
                // a slide starts as soon as the step before it is done
                if (now == Kind.Ease) v = At(t); v0 = v; if (t0 < t - 8.0 / s.Rate) t0 = t; v1 = m.V; t1 = m.T; now = m.K; next.RemoveAt(0); if (t1 <= t0 + eps) { v = v1; now = Kind.Set; }
                continue;
            }
            if (m.T > t + eps) return; next.RemoveAt(0); v = At(m.T); t0 = m.T; if (m.K == Kind.Set) { now = Kind.Set; v = m.V; } else { v0 = v; v1 = m.V; tau = Math.Max(1e-6, m.Tau); now = m.K; if (m.K == Kind.Ease && Math.Abs(v1 - v0) < 1e-7) { v = v1; now = Kind.Set; } }
        }
    }
    /// <summary>Fills Buf for the block that starts at t. False = it stands still at Value.</summary>
    public bool Run(double t)
    {
        bool moved = now != Kind.Set || next.Count > 0;
        if (moved)
        {
            double step = 8.0 / s.Rate;
            for (int i = 0; i < Synth.Block; i += 8)
            {
                double a0 = t + i * step / 8; Reach(a0); if (now != Kind.Set) v = At(a0); double a = v, b = now == Kind.Set ? v : At(a0 + step), d = (b - a) / 8;
                for (int k = 0; k < 8; k++) Buf[i + k] = (float)(a + d * k); v = b;
            }
            if (now == Kind.Ease && Math.Abs(v - v1) < 1e-6 * Math.Max(1, Math.Abs(v1))) { v = v1; now = Kind.Set; }
        }
        if (In.Count == 0) return moved;
        if (!moved) Array.Fill(Buf, (float)v);
        for (int n = In.Count - 1; n >= 0; n--) { var m = In[n]; m.Pull(); if (m.Dead) { In.RemoveAt(n); continue; } if (!m.Quiet) for (int i = 0; i < Synth.Block; i++) Buf[i] += m.L[i]; }
        return true;
    }
}

/// <summary>One part of the workshop. Its sound of the current block is in L and R (the same list when it is mono).</summary>
public abstract class Link
{
    protected readonly Synth S; protected Link(Synth s) { S = s; }
    readonly float[] l = new float[Synth.Block]; float[]? r; public float[] L => l; public float[] R => Stereo ? r! : l;
    public bool Stereo, Quiet = true, Dead; long done = -1;
    /// <summary>Stays when nothing plays through it.</summary>
    public bool Keep; public readonly List<Link> In = new();
    protected void Wide(bool on) { Stereo = on; if (on) r ??= new float[Synth.Block]; }
    public T To<T>(T n) where T : Link { n.In.Add(this); return n; }
    public void To(Knob k) => k.In.Add(this);
    public void Pull() { if (done == S.Count || Dead) return; done = S.Count; Run(); }
    protected abstract void Run();
    /// <summary>Adds up everything that comes in.</summary>
    protected bool Gather()
    {
        bool any = false; Wide(false);
        for (int n = In.Count - 1; n >= 0; n--)
        {
            var m = In[n]; m.Pull(); if (m.Dead) { In.RemoveAt(n); continue; } if (m.Quiet) continue;
            if (!any) { Wide(m.Stereo); Array.Copy(m.L, L, Synth.Block); if (Stereo) Array.Copy(m.R, R, Synth.Block); any = true; continue; }
            if (m.Stereo && !Stereo) { Wide(true); Array.Copy(L, R, Synth.Block); }
            Mix(L, m.L); if (Stereo) Mix(R, m.R);
        }
        if (In.Count == 0 && !Keep) Dead = true; Quiet = !any; return any;
    }
    static void Mix(float[] a, float[] b) { for (int i = 0; i < a.Length; i++) a[i] += b[i]; }
}

/// <summary>A volume knob.</summary>
public sealed class Gain : Link
{
    public readonly Knob G; public Gain(Synth s, double g = 1, bool keep = false) : base(s) { G = new Knob(s, g); Keep = keep; }
    protected override void Run()
    {
        bool any = Gather(), moves = G.Run(S.Time); if (!any) return;
        for (int c = 0; c < (Stereo ? 2 : 1); c++) { var a = c == 0 ? L : R; if (moves) for (int i = 0; i < a.Length; i++) a[i] *= G.Buf[i]; else { float g = (float)G.Value; for (int i = 0; i < a.Length; i++) a[i] *= g; } }
    }
}

public enum Pass { Low, High, Band, Peak }
/// <summary>Lets low, high or middle tones through, or lifts some of them.</summary>
public sealed class Filter : Link
{
    public Pass Type; public readonly Knob F; public double Q, Lift; double b0, b1, b2, a1, a2; readonly double[] z = new double[4]; double madeF = -1; int rest;
    public Filter(Synth s, Pass type, double f, double q = 1, double lift = 0) : base(s) { Type = type; F = new Knob(s, f); Q = q; Lift = lift; }
    void Make(double f)
    {
        if (f == madeF) return; madeF = f; double w = 2 * Math.PI * Math.Clamp(f / S.Rate, 1e-5, .4999), cos = Math.Cos(w), sin = Math.Sin(w), al = Type is Pass.Low or Pass.High ? sin / (2 * Math.Pow(10, Q / 20)) : sin / (2 * Q), A = Math.Pow(10, Lift / 40), a0 = 1 + al;
        (b0, b1, b2, a1, a2) = Type switch
        {
            Pass.Low => ((1 - cos) / 2, 1 - cos, (1 - cos) / 2, -2 * cos, 1 - al),
            Pass.High => ((1 + cos) / 2, -1 - cos, (1 + cos) / 2, -2 * cos, 1 - al),
            Pass.Band => (al, 0, -al, -2 * cos, 1 - al),
            _ => (1 + al * A, -2 * cos, 1 - al * A, -2 * cos, 1 - al / A),
        };
        if (Type == Pass.Peak) a0 = 1 + al / A; b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
    }
    protected override void Run()
    {
        bool any = Gather(), moves = F.Run(S.Time);
        if (any) rest = 40; else if (Dead || rest-- <= 0) { Array.Clear(z); return; } else { Array.Clear(L); Quiet = false; }
        for (int i = 0; i < Synth.Block; i += 8)
        {
            Make(moves ? F.Buf[i] : F.Value);
            for (int c = 0; c < (Stereo ? 2 : 1); c++)
            {
                var a = c == 0 ? L : R; double z1 = z[c * 2], z2 = z[c * 2 + 1];
                for (int k = i; k < i + 8; k++) { double x = a[k], y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; a[k] = (float)y; }
                z[c * 2] = Math.Abs(z1) < 1e-15 ? 0 : z1; z[c * 2 + 1] = Math.Abs(z2) < 1e-15 ? 0 : z2;
            }
        }
        if (!Stereo) { z[2] = z[0]; z[3] = z[1]; }
    }
}

public enum Wave { Sine, Triangle, Saw, Square }
/// <summary>Something that starts and stops by itself.</summary>
public abstract class Source : Link
{
    protected double start = double.MaxValue, stop = double.MaxValue; protected Source(Synth s) : base(s) { }
    static double Snap(double t) => Math.Round(t * Synth.Grid) / Synth.Grid;
    public void Start(double t = 0) => start = Snap(Math.Max(t, S.Time)); public void Stop(double t) => stop = Snap(Math.Max(t, S.Time));
    /// <summary>The part of this block in which it sounds.</summary>
    protected bool Part(out int from, out int to)
    {
        from = to = 0; Quiet = true; if (S.Time >= stop - 1e-7) { Dead = true; return false; }
        double a = (start - S.Time) * S.Rate, b = (stop - S.Time) * S.Rate; if (a >= Synth.Block - .5) return false; from = Math.Max(0, (int)Math.Round(a)); to = b >= Synth.Block ? Synth.Block : (int)Math.Round(b); if (from >= to) return false;
        Quiet = false; if (from > 0 || to < Synth.Block) { Array.Clear(L); if (Stereo) Array.Clear(R); } return true;
    }
}
/// <summary>A steady tone.</summary>
public sealed class Tone : Source
{
    public readonly Knob F, Cents; readonly Wave wave; double p;
    public Tone(Synth s, Wave w, double f, double cents = 0) : base(s) { wave = w; F = new Knob(s, f); Cents = new Knob(s, cents); }
    // rounds off the sharp corners of a wave, which would whistle otherwise
    static double Blep(double t, double d) { if (t < d) { t /= d; return t + t - t * t - 1; } if (t > 1 - d) { t = (t - 1) / d; return t * t + t + t + 1; } return 0; }
    protected override void Run()
    {
        bool on = Part(out int a, out int b), mf = F.Run(S.Time), mc = Cents.Run(S.Time); if (!on) return; double bend = mc ? 1 : Cents.Value == 0 ? 1 : Math.Pow(2, Cents.Value / 1200), k = 1.0 / S.Rate;
        for (int i = a; i < b; i++)
        {
            if (mc && ((i & 7) == 0 || i == a)) bend = Math.Pow(2, Cents.Buf[i] / 1200); double d = Math.Clamp((mf ? F.Buf[i] : F.Value) * bend * k, -.49, .49), v;
            switch (wave)
            {
                case Wave.Sine: v = Math.Sin(p * Math.Tau); break;
                case Wave.Triangle: v = p < .25 ? p * 4 : p < .75 ? 2 - p * 4 : p * 4 - 4; break;
                case Wave.Saw: { double q = p + .5; if (q >= 1) q -= 1; v = (2 * q - 1 - Blep(q, d)) * .848; break; }
                default: { double q = p + .5; if (q >= 1) q -= 1; v = ((p < .5 ? 1 : -1) + Blep(p, d) - Blep(q, d)) * .848; break; }
            }
            L[i] = (float)v; p += d; if (p >= 1) p -= 1; else if (p < 0) p += 1;
        }
    }
}
/// <summary>Plays a recording, at any speed, once or round and round.</summary>
public sealed class Tape : Source
{
    readonly Clip clip; public readonly Knob Speed; public bool Loop; double pos, left = double.MaxValue; public double LoopFrom, LoopTo;
    public Tape(Synth s, Clip c, bool loop = false) : base(s) { clip = c; Loop = loop; Speed = new Knob(s, 1); LoopTo = c.Length; Wide(c.Stereo); }
    /// <summary>offset = where in the recording to begin, length = how much of it to play.</summary>
    public void Start(double t, double offset, double length = double.MaxValue) { Start(t); pos = offset * clip.Rate; left = length == double.MaxValue ? length : length * clip.Rate; }
    protected override void Run()
    {
        bool on = Part(out int a, out int b), m = Speed.Run(S.Time); if (!on) return; double k = clip.Rate / (double)S.Rate, lo = LoopFrom * clip.Rate, hi = Math.Min(clip.L.Length, LoopTo * clip.Rate); int n = clip.L.Length; var cl = clip.L; var cr = clip.R; bool st = Stereo;
        for (int i = a; i < b; i++)
        {
            if (Loop) { while (pos >= hi) pos -= hi - lo; } else if (pos >= n || left <= 0) { Array.Clear(L, i, Synth.Block - i); if (st) Array.Clear(R, i, Synth.Block - i); stop = S.Time; return; }
            int j = (int)pos; double f = pos - j; int j1 = j + 1; if (Loop && j1 >= hi) j1 = (int)lo; if (j1 >= n) j1 = n - 1;
            L[i] = (float)(cl[j] + (cl[j1] - cl[j]) * f); if (st) R[i] = (float)(cr[j] + (cr[j1] - cr[j]) * f); double d = (m ? Speed.Buf[i] : Speed.Value) * k; pos += d; left -= d;
        }
    }
}

/// <summary>Bends a sound: gentle overdrive, or a howling guitar amplifier. More = how many times finer it is worked out.</summary>
public sealed class Shaper : Link
{
    readonly float[] curve; readonly int more; readonly double[][] up = { new double[Taps], new double[Taps] }, down; readonly float[] coef; readonly double[] hist = new double[Taps + Synth.Block], fine; const int Taps = 24; int rest;
    public Shaper(Synth s, float[] curve, int more = 1) : base(s)
    {
        this.curve = curve; this.more = more; int n = Taps * more; coef = new float[n]; fine = new double[n + Synth.Block * more]; double sum = 0; down = new[] { new double[n], new double[n] };
        for (int i = 0; i < n; i++) { double x = (i - (n - 1) / 2.0) / more, w = .42 - .5 * Math.Cos(Math.Tau * (i + .5) / n) + .08 * Math.Cos(2 * Math.Tau * (i + .5) / n), v = (Math.Abs(x) < 1e-9 ? 1 : Math.Sin(Math.PI * x * .92) / (Math.PI * x * .92)) * w; coef[i] = (float)v; sum += v; }
        for (int i = 0; i < n; i++) coef[i] /= (float)sum;
    }
    float Bend(double x) { double p = Math.Clamp((x + 1) * .5, 0, 1) * (curve.Length - 1); int i = (int)p; return i >= curve.Length - 1 ? curve[^1] : (float)(curve[i] + (curve[i + 1] - curve[i]) * (p - i)); }
    protected override void Run()
    {
        if (Gather()) rest = 4; else if (Dead || rest-- <= 0) return; else { Array.Clear(L); Quiet = false; }
        for (int c = 0; c < (Stereo ? 2 : 1); c++)
        {
            var a = c == 0 ? L : R; if (more == 1) { for (int i = 0; i < a.Length; i++) a[i] = Bend(a[i]); continue; }
            var u = up[c]; var d = down[c]; int n = d.Length; u.CopyTo(hist, 0); for (int i = 0; i < Synth.Block; i++) hist[Taps + i] = a[i];
            d.CopyTo(fine, 0);
            for (int i = 0; i < Synth.Block; i++) for (int q = 0; q < more; q++) { double v = 0; for (int t = 0, h = Taps + i; t < Taps; t++) v += coef[t * more + q] * hist[h - t]; fine[n + i * more + q] = Bend(v * more); }
            for (int i = 0; i < Synth.Block; i++) { double v = 0; int h = n + i * more + more - 1; for (int t = 0; t < n; t++) v += coef[t] * fine[h - t]; a[i] = (float)v; }
            Array.Copy(hist, Synth.Block, u, 0, Taps); Array.Copy(fine, Synth.Block * more, d, 0, n);
        }
    }
}

/// <summary>Places a sound to the left or right.</summary>
public sealed class Side : Link
{
    readonly double l, r; public Side(Synth s, double pan) : base(s) { double x = (pan + 1) / 2 * Math.PI / 2; l = Math.Cos(x); r = Math.Sin(x); Keep = true; }
    protected override void Run() { if (!Gather()) return; Wide(true); for (int i = 0; i < Synth.Block; i++) { float v = L[i]; L[i] = (float)(v * l); R[i] = (float)(v * r); } }
}
/// <summary>Places a sound somewhere in the world, as heard from where you stand.</summary>
public sealed class Place : Link
{
    public readonly Knob X, Y, Z; readonly double near, fall; double wasL = double.NaN, wasR, wasX;
    public Place(Synth s, double x, double y, double z, double near, double fall) : base(s) { X = new Knob(s, x); Y = new Knob(s, y); Z = new Knob(s, z); this.near = near; this.fall = fall; }
    protected override void Run()
    {
        bool any = Gather(); X.Run(S.Time); Y.Run(S.Time); Z.Run(S.Time); if (!any) return;
        double dx = X.Value - S.EarX, dy = Y.Value - S.EarY, dz = Z.Value - S.EarZ, dist = Math.Sqrt(dx * dx + dy * dy + dz * dz), g = near / (near + fall * (Math.Max(dist, near) - near)), az = dx * dx + dz * dz < 1e-12 ? 0 : Math.Atan2(-dx * S.LookZ + dz * S.LookX, dx * S.LookX + dz * S.LookZ) * 180 / Math.PI;
        if (az < -90) az = -180 - az; else if (az > 90) az = 180 - az; bool st = Stereo; double x = (st ? az <= 0 ? (az + 90) / 90 : az / 90 : (az + 90) / 180) * Math.PI / 2, cl = Math.Cos(x) * g, cr = Math.Sin(x) * g; bool leftSide = az <= 0; Wide(true);
        if (double.IsNaN(wasL)) { wasL = cl; wasR = cr; wasX = g; } double sl = (cl - wasL) / Synth.Block, sr = (cr - wasR) / Synth.Block, sg = (g - wasX) / Synth.Block;
        for (int i = 0; i < Synth.Block; i++)
        {
            wasL += sl; wasR += sr; wasX += sg; float a = L[i]; if (!st) { L[i] = (float)(a * wasL); R[i] = (float)(a * wasR); continue; }
            float b = R[i]; if (leftSide) { L[i] = (float)(a * wasX + b * wasL); R[i] = (float)(b * wasR); } else { L[i] = (float)(a * wasL); R[i] = (float)(b * wasX + a * wasR); }
        }
        wasL = cl; wasR = cr; wasX = g;
    }
}

/// <summary>The echo of a hall: every sound is followed by the hall's own tail of sound.</summary>
public sealed class Echo : Link
{
    // short pieces for the start of the tail (no delay), long ones for the rest (cheap)
    const int Big = 2048; readonly Tail[] first, rest; readonly float[][] wait = { new float[Big], new float[Big] }, late = { new float[Big], new float[Big] }; int at, still = int.MaxValue; readonly int length; readonly float[] o = new float[Synth.Block];
    public Echo(Synth s, float[] l, float[] r) : base(s)
    {
        Keep = true; double p = 0; foreach (var v in l) p += v * (double)v; foreach (var v in r) p += v * (double)v; double k = .00125 / Math.Max(.000125, Math.Sqrt(p / (2.0 * l.Length))) * 44100 / s.Rate; length = l.Length + Big;
        // "rest" is one long block late by nature, so it holds the tail from there on
        first = new[] { new Tail(l, 0, Big, Synth.Block, k), new Tail(r, 0, Big, Synth.Block, k) }; rest = new[] { new Tail(l, Big, l.Length - Big, Big, k), new Tail(r, Big, r.Length - Big, Big, k) };
    }
    protected override void Run()
    {
        if (Gather()) still = 0; else { if (still > length) return; still += Synth.Block; Array.Clear(L); }
        Quiet = false; if (!Stereo) { Wide(true); Array.Copy(L, R, Synth.Block); }
        for (int c = 0; c < 2; c++)
        {
            var a = c == 0 ? L : R; Array.Copy(a, 0, wait[c], at, Synth.Block); first[c].Run(a, 0, o, 0); for (int i = 0; i < Synth.Block; i++) a[i] = o[i] + late[c][at + i];
            if (at + Synth.Block == Big) rest[c].Run(wait[c], 0, late[c], 0);
        }
        at = (at + Synth.Block) % Big;
    }
    sealed class Tail
    {
        readonly int n, parts; readonly float[][] hr, hi, xr, xi; readonly double[] re, im, keep; readonly float[] sr, si; readonly Fft f; int now;
        public Tail(float[] h, int from, int count, int n, double k)
        {
            this.n = n; parts = Math.Max(1, (count + n - 1) / n); f = new Fft(n * 2); hr = new float[parts][]; hi = new float[parts][]; xr = new float[parts][]; xi = new float[parts][]; sr = new float[n + 1]; si = new float[n + 1]; re = new double[n * 2]; im = new double[n * 2]; keep = new double[n];
            for (int p = 0; p < parts; p++) { var a = new double[n * 2]; var b = new double[n * 2]; for (int i = 0; i < n && p * n + i < count; i++) a[i] = h[from + p * n + i] * k; f.Run(a, b); hr[p] = Half(a); hi[p] = Half(b); xr[p] = new float[n + 1]; xi[p] = new float[n + 1]; }
        }
        float[] Half(double[] a) { var h = new float[n + 1]; for (int i = 0; i <= n; i++) h[i] = (float)a[i]; return h; }
        static void Add(float[] a, float[] b, float[] c, float[] d, float[] re, float[] im)
        {
            int i = 0, w = Vector<float>.Count; for (; i + w <= a.Length; i += w) { var va = new Vector<float>(a, i); var vb = new Vector<float>(b, i); var vc = new Vector<float>(c, i); var vd = new Vector<float>(d, i); (new Vector<float>(re, i) + va * vc - vb * vd).CopyTo(re, i); (new Vector<float>(im, i) + va * vd + vb * vc).CopyTo(im, i); }
            for (; i < a.Length; i++) { re[i] += a[i] * c[i] - b[i] * d[i]; im[i] += a[i] * d[i] + b[i] * c[i]; }
        }
        public void Run(float[] x, int xo, float[] y, int yo)
        {
            for (int i = 0; i < n; i++) { re[i] = keep[i]; keep[i] = re[n + i] = x[xo + i]; } Array.Clear(im); f.Run(re, im); now = (now + parts - 1) % parts; for (int i = 0; i <= n; i++) { xr[now][i] = (float)re[i]; xi[now][i] = (float)im[i]; } Array.Clear(sr); Array.Clear(si);
            for (int p = 0; p < parts; p++) { int q = now + p; if (q >= parts) q -= parts; Add(xr[q], xi[q], hr[p], hi[p], sr, si); } for (int i = 0; i <= n; i++) { re[i] = sr[i]; im[i] = si[i]; }
            // the other half mirrors this one; turned round once more it becomes sound again
            for (int i = 1; i < n; i++) { re[2 * n - i] = re[i]; im[2 * n - i] = -im[i]; } for (int i = 0; i < 2 * n; i++) im[i] = -im[i]; f.Run(re, im); double k = 1.0 / (2 * n); for (int i = 0; i < n; i++) y[yo + i] = (float)(re[n + i] * k);
        }
    }
    /// <summary>Splits sound into its tones.</summary>
    sealed class Fft
    {
        readonly int n; readonly int[] rev; readonly double[] c, s;
        public Fft(int n) { this.n = n; rev = new int[n]; c = new double[n / 2]; s = new double[n / 2]; int bits = (int)Math.Round(Math.Log2(n)); for (int i = 0; i < n; i++) { int r = 0; for (int b = 0; b < bits; b++) if ((i >> b & 1) != 0) r |= 1 << bits - 1 - b; rev[i] = r; } for (int i = 0; i < n / 2; i++) { c[i] = Math.Cos(Math.Tau * i / n); s[i] = -Math.Sin(Math.Tau * i / n); } }
        public void Run(double[] re, double[] im)
        {
            for (int i = 0; i < n; i++) if (rev[i] > i) { int j = rev[i]; (re[i], re[j]) = (re[j], re[i]); (im[i], im[j]) = (im[j], im[i]); }
            for (int h = 1; h < n; h *= 2) { int st = n / (2 * h); for (int i = 0; i < n; i += 2 * h) for (int k = 0; k < h; k++) { double wr = c[k * st], wi = s[k * st]; int a = i + k, b = a + h; double x = re[b] * wr - im[b] * wi, y = re[b] * wi + im[b] * wr; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
        }
    }
}

/// <summary>Evens out loud and soft, the way browsers do it: turns loud moments down and lifts the whole a little.</summary>
public sealed class Press : Link
{
    readonly double threshold, knee, ratio, attack, release, k, linThr, kneeThr, yKneeDb, lift, kA, kB, kC, kD, kE; double detect = 0, gain = 1, maxDiff = -1, rate, want; readonly float[] pl, pr; int at, rest;
    static double Db(double x) => x <= 0 ? -1000 : 20 * Math.Log10(x); static double Lin(double d) => Math.Pow(10, .05 * d);
    double Knee(double x, double k) => x < linThr ? x : linThr + (1 - Math.Exp(-k * (x - linThr))) / k;
    double Curve(double x) => x < kneeThr ? Knee(x, k) : Lin(yKneeDb + (Db(x) - threshold - knee) / ratio);
    public Press(Synth s, double threshold, double knee, double ratio, double attack, double release) : base(s)
    {
        Keep = true; this.threshold = threshold; this.knee = knee; this.ratio = ratio; this.attack = Math.Max(.001, attack) * s.Rate; this.release = release * s.Rate; linThr = Lin(threshold); kneeThr = Lin(threshold + knee); double lo = .1, hi = 1e4, q = 5, x = kneeThr;
        for (int i = 0; i < 15; i++) { double slope = x < linThr ? 1 : (Db(Knee(x * 1.001, q)) - Db(Knee(x, q))) / (Db(x * 1.001) - Db(x)); if (slope < 1 / ratio) hi = q; else lo = q; q = Math.Sqrt(lo * hi); }
        k = q; yKneeDb = Db(Knee(kneeThr, k)); lift = Math.Pow(1 / Curve(1), .6); double y1 = this.release * .09, y2 = this.release * .16, y3 = this.release * .42, y4 = this.release * .98;
        kA = y1; kB = -1.5788320352845888 * y1 + 2.3305837032074286 * y2 - .9141194204840429 * y3 + .1623677525612032 * y4; kC = .5334142869106424 * y1 - 1.272736789213631 * y2 + .9258856042207512 * y3 - .18656310191776226 * y4;
        kD = .08783463138207234 * y1 - .1694162967925622 * y2 + .08588057951595272 * y3 - .00429891410546283 * y4; kE = -.042416883008123074 * y1 + .1115693827987602 * y2 - .09764676325265872 * y3 + .028494263462021576 * y4; int d = Math.Max(1, (int)(.006 * s.Rate)); pl = new float[d]; pr = new float[d];
    }
    protected override void Run()
    {
        if (Gather()) rest = 8; else if (rest-- <= 0) return; else { Array.Clear(L); Quiet = false; }
        if (!Stereo) { Wide(true); Array.Copy(L, R, Synth.Block); } double satRel = .0025 * S.Rate;
        for (int i = 0; i < Synth.Block; i++)
        {
            if ((i & 31) == 0)
            {
                want = Math.Asin(Math.Clamp(detect, 0, 1)) / (Math.PI / 2); double diff = want <= 0 ? 100 : Db(gain / want);
                if (want > gain) { maxDiff = -1; double x = .25 * (Math.Clamp(diff, -12, 0) + 12), x2 = x * x, f = kA + kB * x + kC * x2 + kD * x2 * x + kE * x2 * x2; rate = Lin(5 / f); }
                else { if (maxDiff == -1 || maxDiff < diff) maxDiff = diff; rate = 1 - Math.Pow(.25 / Math.Max(.5, maxDiff), 1 / attack); }
            }
            double input = Math.Max(Math.Abs(L[i]), Math.Abs(R[i])), att = input <= .0001 ? 1 : Curve(input) / input, r = att > detect ? Lin(Math.Max(2, -Db(att)) / satRel) - 1 : 1; detect = Math.Min(1, detect + (att - detect) * r);
            if (rate < 1) gain += (want - gain) * rate; else gain = Math.Min(1, gain * rate);
            float g = (float)(lift * Math.Sin(Math.PI / 2 * gain)); (pl[at], L[i]) = (L[i], pl[at] * g); (pr[at], R[i]) = (R[i], pr[at] * g); if (++at == pl.Length) at = 0;
        }
    }
}

/// <summary>The workshop as a whole: the clock, your ears, and the way out. Lock it before touching anything in it.</summary>
public sealed class Synth
{
    public const int Block = 128; public static double Grid { get; private set; } = 44100 / 8.0;
    /// <summary>The dice for everything that should never sound exactly the same twice.</summary>
    public Func<double> Rand = Random.Shared.NextDouble;
    public readonly int Rate; public long Count { get; private set; } public double Time { get; private set; } public Link? Out;
    /// <summary>Where your ears are and which way you look; they glide there.</summary>
    public double EarX, EarY, EarZ, LookX, LookZ = -1; double toX = double.NaN, toY, toZ, toLx, toLz = -1;
    public Synth(int rate) { Rate = rate; Grid = rate / 8.0; }
    public void Hear(double x, double y, double z, double lx, double lz) { if (double.IsNaN(toX) || Math.Abs(x - EarX) + Math.Abs(z - EarZ) > 30) { EarX = x; EarY = y; EarZ = z; LookX = lx; LookZ = lz; } toX = x; toY = y; toZ = z; toLx = lx; toLz = lz; }
    /// <summary>Works out the next block (left and right by turns).</summary>
    public void Render(float[] to, int at)
    {
        if (!double.IsNaN(toX)) { double k = 1 - Math.Exp(-Block / (.022 * Rate)); EarX += (toX - EarX) * k; EarY += (toY - EarY) * k; EarZ += (toZ - EarZ) * k; LookX += (toLx - LookX) * k; LookZ += (toLz - LookZ) * k; }
        var o = Out!; o.Pull(); if (o.Quiet) Array.Clear(to, at, Block * 2); else for (int i = 0; i < Block; i++) { to[at + i * 2] = o.L[i]; to[at + i * 2 + 1] = o.R[i]; } Count++; Time = Count * (double)Block / Rate;
    }
}
