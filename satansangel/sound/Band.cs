using System;
namespace Bloodkeep;

/// <summary>
/// The hardcore band that plays in about one hunt out of three, made live: two guitars (left and right) through howling amplifiers,
/// a bass and a drum kit. Songs are built from parts of 4 bars. Guitars and bass play while you are stalked, the drums join in the fight.
/// </summary>
public sealed class Band
{
    const int Root = 33;
    // one bar = 16 steps; each hit: step, kind (m = muted chug, c = open chord, d = clashing chord, s = squeal), height above the lowest note, length in steps
    readonly record struct Hit(int Step, char Kind, int Up, int Len);
    static Hit[] Bar(string s) { var l = s.Split(' '); var a = new Hit[l.Length]; for (int i = 0; i < a.Length; i++) { var p = l[i].Split(','); a[i] = new(int.Parse(p[0]), p[1][0], int.Parse(p[2]), int.Parse(p[3])); } return a; }
    static readonly Hit[][] groove = { Bar("0,c,0,2 3,m,0,1 4,m,0,1 6,c,1,2 8,m,0,1 10,m,0,1 11,m,0,1 12,c,6,2 14,c,5,2"), Bar("0,c,0,2 3,m,0,1 4,m,0,1 6,c,3,2 8,m,0,1 9,m,0,1 10,c,1,3 14,m,0,1 15,m,0,1") };
    static readonly Hit[][] gallop = { Bar("0,m,0,1 1,m,0,1 2,m,0,1 4,c,0,2 7,m,0,1 8,m,0,1 9,m,0,1 10,m,0,1 12,c,3,2 14,c,1,2"), Bar("0,m,0,1 1,m,0,1 2,m,0,1 4,c,0,2 7,m,0,1 8,m,0,1 9,m,0,1 10,m,0,1 12,c,6,2 14,c,7,2") };
    static readonly Hit[][] dbeat = { Bar("0,c,0,2 2,m,0,1 4,m,0,1 6,m,0,1 8,c,8,2 10,m,0,1 12,c,7,2 14,m,0,1"), Bar("0,c,0,2 2,m,0,1 4,m,0,1 6,m,0,1 8,c,5,2 10,c,6,2 12,c,1,4") };
    static readonly Hit[][] breakdown = { Bar("0,c,0,3 3,m,0,1 6,d,1,3 10,m,0,1 11,m,0,1 12,c,6,4"), Bar("0,c,0,2 2,m,0,1 4,m,0,1 5,m,0,1 8,d,6,4 12,m,0,1 13,m,0,1 14,m,0,1 15,m,0,1"), Bar("0,d,0,4 0,s,0,4 6,m,0,1 7,m,0,1 8,c,1,2 11,m,0,1 12,c,0,4"), Bar("0,c,0,2 3,m,0,1 4,m,0,1 6,c,1,2 9,m,0,1 10,m,0,1 12,d,6,2 14,d,7,2") };
    static readonly int[] gallopKicks = { 0, 1, 2, 7, 8, 9, 10 }, grooveKicks = { 0, 3, 8, 10, 11 };
    static double Hz(double m) => 440 * Math.Pow(2, (m - 69) / 12);

    readonly Synth s; readonly Clip noise; readonly Gain bus, bass, drumBus; readonly Gain[] amps = new Gain[2]; readonly Press drums; public string Part = "groove"; public int PartBar;
    public Band(Synth s, Clip noise, Link to, Link echo)
    {
        this.s = s; this.noise = noise; bus = new Gain(s, 0, true); bus.To(to); bus.To(new Gain(s, .12, true)).To(echo);
        var amp = new float[2048]; for (int i = 0; i < 2048; i++) { double x = i / 1023.5 - 1; amp[i] = (float)(Math.Tanh(x * 3) * .9 + Math.Sign(x) * Math.Min(1, Math.Abs(x) * 4) * .1); }
        for (int i = 0; i < 2; i++)
        {
            amps[i] = new Gain(s, 1, true);
            // the amplifier, then the loudspeaker box
            amps[i].To(Hold(new Filter(s, Pass.High, 70))).To(new Gain(s, 22, true)).To(Hold(new Shaper(s, amp, 4))).To(Hold(new Filter(s, Pass.High, 90))).To(Hold(new Filter(s, Pass.Peak, 140, 1.1, 2))).To(Hold(new Filter(s, Pass.Peak, 650, .9, -4)))
                .To(Hold(new Filter(s, Pass.Peak, 2400, 1.2, 6))).To(Hold(new Filter(s, Pass.Low, 5200, .8))).To(Hold(new Filter(s, Pass.Low, 7500))).To(new Gain(s, .3, true)).To(new Side(s, i == 0 ? -.75 : .75)).To(bus);
        }
        var grit = new float[1024]; for (int i = 0; i < 1024; i++) grit[i] = (float)Math.Tanh((i / 511.5 - 1) * 1.8);
        bass = new Gain(s, 1, true); bass.To(Hold(new Shaper(s, grit))).To(Hold(new Filter(s, Pass.Low, 900))).To(new Gain(s, .18, true)).To(bus);
        drums = new Press(s, -14, 30, 4, .004, .12); drumBus = new Gain(s, 0, true); drums.To(new Gain(s, .85, true)).To(drumBus).To(bus);
    }
    static T Hold<T>(T n) where T : Link { n.Keep = true; return n; }
    /// <summary>Fades the band in or out.</summary>
    public void Fade(bool on, double t, double ease) { double v = bus.G.Value; bus.G.Clear(); bus.G.Set(v, t); bus.G.Ease(on ? 1 : 0, t, ease); }
    public void Drums(double level, double t) => drumBus.G.Ease(level, t, .05);
    /// <summary>A big moment: cymbal and a clashing chord.</summary>
    public void Accent(double t) { Crash(t, .45, true); Kick(t, .8); Guitar(t, 'd', 0, .3); }

    /// <summary>Called for every step of a bar.</summary>
    public void Step(double t, double len, int step, bool frenzy, Func<double> dice)
    {
        if (step == 0 && PartBar >= 4)
        {
            PartBar = 0; double r = dice(); Part = frenzy ? r < .6 ? "breakdown" : r < .8 ? "gallop" : "groove" : Part == "breakdown" ? "groove" : r < .4 ? "groove" : r < .65 ? "gallop" : r < .85 ? "dbeat" : "breakdown";
            Crash(t, .42, Part == "breakdown");
        }
        var bars = Part switch { "groove" => groove, "gallop" => gallop, "dbeat" => dbeat, _ => breakdown }; bool slow = Part == "breakdown", last = PartBar == 3;
        foreach (var h in bars[PartBar % bars.Length])
        {
            if (h.Step != step) continue; double v = h.Kind == 'm' ? .8 + dice() * .15 : 1; Guitar(t, h.Kind, h.Up, len * h.Len, v); if (h.Kind == 's') continue;
            Bass(t, h.Up, len * h.Len, v); if (slow) Kick(t, .85);
        }
        if (slow) { if (step == 8) Snare(t, 1); if (step % 4 == 0) Hat(t, .5, step is 0 or 8); if (step == 0 && PartBar % 2 == 0) Crash(t, .32, true); }
        else if (Part == "dbeat") { if (step is 0 or 6 or 8 or 10) Kick(t, .9); if (step is 4 or 12) Snare(t, 1); if (step % 2 == 0) Hat(t, step % 4 == 0 ? .55 : .35, false); }
        else { if (Array.IndexOf(Part == "gallop" ? gallopKicks : grooveKicks, step) >= 0) Kick(t, step is 0 or 8 ? 1 : .75); if (step is 4 or 12) Snare(t, 1); if (step % 2 == 0) Hat(t, step % 4 == 0 ? .55 : .3, step == 14 && Part == "groove"); }
        if (last && step >= 12) Snare(t, .55 + (step - 12) * .15); if (step == 15) PartBar++;
    }
    static void Env(Gain g, double t, double peak, double dur, double attack = .003) { g.G.Set(0, t); g.G.Line(peak, t + attack); g.G.Exp(.001, t + dur); g.G.Line(0, t + dur + .02); }
    Tone Ring(Wave w, double f, double t, double end) { var o = new Tone(s, w, f); o.Start(t); o.Stop(end); return o; }
    Tape Hiss(double t, double end, bool loop = false) { var n = new Tape(s, noise, loop); n.Start(t, s.Rand() * 1.5); n.Stop(end); return n; }
    void Guitar(double t, char kind, int up, double dur, double vel = 1)
    {
        bool muted = kind == 'm', squeal = kind == 's'; double f = Hz(Root + up), len = muted ? Math.Min(dur, .13) : Math.Max(dur, .18);
        var notes = squeal ? new[] { Hz(Root + 36 + up + 7) } : kind == 'd' ? new[] { f, f * Math.Pow(2, 1 / 12.0), f * Math.Pow(2, .5) } : muted ? new[] { f, f * 1.4983 } : new[] { f, f * 1.4983, f * 2 };
        for (int i = 0; i < 2; i++)
        {
            double t0 = t + i * .006; var g = new Gain(s); var lp = new Filter(s, Pass.Low, muted ? 900 : squeal ? 6000 : 3800, muted ? 2.2 : .7); Env(g, t0, (muted ? .55 : squeal ? .35 : .5) * vel, len + (muted ? .02 : .12), muted ? .002 : .004);
            foreach (double nf in notes)
            {
                var o = Ring(squeal ? Wave.Square : Wave.Saw, nf, t0, t0 + len + .2); o.Cents.Value = (i > 0 ? 7 : -7) + (s.Rand() - .5) * 6; o.F.Set(nf, t0);
                if (squeal) { o.F.Line(nf * 1.06, t0 + .12); Ring(Wave.Sine, 6.5, t0 + .15, t0 + len + .2).To(new Gain(s, nf * .025)).To(o.F); } else if (!muted && dur > .3) o.F.Line(nf * .996, t0 + len);
                o.To(lp);
            }
            lp.To(g).To(amps[i]);
        }
    }
    void Bass(double t, int up, double dur, double vel) { double f = Hz(Root - 12 + up), len = Math.Max(.1, Math.Min(dur, .6)); var g = new Gain(s); Env(g, t, .55 * vel, len + .05, .004); Ring(Wave.Saw, f, t, t + len + .1).To(g); Ring(Wave.Sine, f, t, t + len + .1).To(g); g.To(bass); }
    void Kick(double t, double vel)
    {
        var o = Ring(Wave.Sine, 165, t, t + .36); o.F.Set(165, t); o.F.Exp(46, t + .07); var g = new Gain(s); Env(g, t, .85 * vel, .3, .002); o.To(g).To(drums);
        var n = new Gain(s); Env(n, t, .35 * vel, .012, .001); Hiss(t, t + .03).To(new Filter(s, Pass.High, 2500)).To(n).To(drums);
    }
    void Snare(double t, double vel)
    {
        var o = Ring(Wave.Triangle, 220, t, t + .14); o.F.Set(220, t); o.F.Exp(170, t + .05); var g = new Gain(s); Env(g, t, .55 * vel, .1, .001); o.To(g).To(drums);
        var n = new Gain(s); Env(n, t, .75 * vel, .2, .001); Hiss(t, t + .24).To(new Filter(s, Pass.High, 1100)).To(new Filter(s, Pass.Peak, 3800, 1, 5)).To(n).To(drums);
    }
    void Hat(double t, double vel, bool open) { double dur = open ? .16 : .035; var g = new Gain(s); Env(g, t, .22 * vel, dur, .001); Hiss(t, t + dur + .03).To(new Filter(s, Pass.High, 7500)).To(g).To(drums); }
    void Crash(double t, double vel, bool china)
    {
        double dur = china ? .9 : 1.6; var g = new Gain(s); Env(g, t, .32 * vel, dur, .002);
        if (china) { var m = new Gain(s); Env(m, t, .07 * vel, dur * .7, .002); var hp = new Filter(s, Pass.High, 1800); foreach (double hz in new[] { 587.0, 845, 1270, 1913 }) Ring(Wave.Square, hz, t, t + dur).To(hp); hp.To(m).To(drums); }
        Hiss(t, t + dur + .05, true).To(new Filter(s, Pass.High, china ? 2600 : 4200)).To(g).To(drums);
    }
}
