using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>
/// Every sound in the game except the music: listens to what happens in the world and plays the recordings, tones and hisses that go with it,
/// from the right place and at the right loudness.
/// </summary>
public sealed class Sounds
{
    const int Most = 28, Extra = 12; const double Ahead = .005, Reach = 44, FadeFrom = 24;
    public readonly Synth S; public readonly Music Music; public readonly Dictionary<string, Clip> Clips = new(); readonly Clip hiss; Clip? fireClip; readonly Gain master, dry, verb; readonly Filter slowCut; readonly float[] grit = new float[1024];
    World w = null!; readonly List<Voice> voices = new(); readonly Dictionary<string, double> last = new(); int loops; bool combat, muted; double volume = 1, drip = 2, heart, pick; double Rnd() => S.Rand(); double Now => S.Time;
    /// <summary>One sound with all its layers; it knows until when it is busy.</summary>
    sealed class Voice { public Gain In = null!; public double End; }

    public Sounds(Synth s)
    {
        S = s; static T Hold<T>(T n) where T : Link { n.Keep = true; return n; }
        // way out: total volume, then loud moments pressed down and rounded off, so nothing ever crackles
        master = new Gain(s, .78, true); var soft = new float[2048]; for (int i = 0; i < 2048; i++) soft[i] = (float)(Math.Tanh((i / 1023.5 - 1) * 1.15) * .94); s.Out = master.To(new Press(s, -16, 18, 10, .002, .14)).To(Hold(new Shaper(s, soft, 2)));
        dry = new Gain(s, 1, true); slowCut = Hold(new Filter(s, Pass.Low, 2e4, .7)); dry.To(slowCut).To(master);
        int len = (int)(s.Rate * 1.15); var hall = new[] { new float[len], new float[len] };
        foreach (var d in hall) { double lp = 0; for (int i = 0; i < len; i++) { double env = Math.Min(1, i / (s.Rate * .012)) * Math.Pow(1 - i / (double)len, 3.6), white = Rnd() * 2 - 1; lp += (white - lp) * .34; d[i] = (float)(lp * env * .55); } }
        verb = new Gain(s, 1, true); verb.To(new Echo(s, hall[0], hall[1])).To(Hold(new Filter(s, Pass.Low, 3400))).To(new Gain(s, .38, true)).To(master);
        int n = s.Rate * 2, x = (int)(s.Rate * .02); var h = new float[n]; for (int i = 0; i < n; i++) h[i] = (float)(Rnd() * 2 - 1); for (int i = 0; i < x; i++) { float a = i / (float)x; h[i] = h[i] * a + h[n - x + i] * (1 - a); } hiss = new Clip { L = h, R = h, Rate = s.Rate };
        for (int i = 0; i < 1024; i++) grit[i] = (float)Math.Tanh((i / 511.5 - 1) * 2.4);
        // a soft wind that never stops
        var air = new Gain(s, .22, true); air.To(master); air.To(new Gain(s, .22, true)).To(verb); var band = Hold(new Filter(s, Pass.Band, 340, 1.6)); var wind = new Gain(s, .05, true); Tone Slow(double f) { var t = new Tone(s, Wave.Sine, f); t.Start(); return t; }
        Slow(.06).To(new Gain(s, 150, true)).To(band.F); Slow(.11).To(new Gain(s, .024, true)).To(wind.G); var blow = new Tape(s, hiss, true); blow.Start(); blow.To(band).To(wind).To(air); Music = new Music(s, hiss, master);
    }
    public void SetVolume(double all, double music) { lock (S) { volume = all; muted = all <= 0; master.G.Clear(); master.G.Ease(muted ? 0 : .78 * all, Now, .025); Music.Volume = music; } }

    // ---- building stones
    bool Ok(string key, double gap) { if (w is { Me.Id: > 0 }) key += w.Me.Id + 1; if (last.TryGetValue(key, out double t) && Now - t < gap) return false; last[key] = Now; return true; }
    static double Loud(double d) { if (d >= Reach) return 0; double g = Math.Min(1.58, 1.52 / (1 + d * .15)); if (d <= FadeFrom) return g; double f = Math.Cos((d - FadeFrom) / (Reach - FadeFrom) * Math.PI * .5); return g * f * f; }
    /// <summary>Starts a sound. at = where it is (null = at your own ears), wet = how much it echoes.</summary>
    Voice? Out(V3? at, double wet, double gain)
    {
        double dist = 0, far = 1; var p = Ear; if (at == null && w.Player != p) at = new V3(w.Player.X, w.Player.Y + 1.2, w.Player.Z); if (at is { } a) { double dx = a.X - p.X, dy = a.Y - p.EyeY, dz = a.Z - p.Z; dist = Math.Sqrt(dx * dx + dy * dy + dz * dz); far = Loud(dist); if (far <= .002) return null; }
        voices.RemoveAll(v => v.End + .14 <= Now); if (voices.Count + loops >= Most + (combat ? Extra : 0)) return null; Link tail; double g = at != null ? gain * far : gain * (combat ? 1 + .3 * Music.FightAmount : 1);
        var o = new Voice { In = new Gain(S, Math.Min(1.65, g)), End = Now + .8 }; tail = o.In; if (at is { } q) { wet *= .42 + .85 * Math.Min(1, dist / 14); tail = o.In.To(new Place(S, q.X, q.Y, q.Z, 1.4, 1.6)); }
        tail.To(dry); if (wet > 0) tail.To(new Gain(S, Math.Min(.7, wet))).To(verb); voices.Add(o); return o;
    }
    double Slowed => .68 + .32 * w.Hush.Scale;
    /// <summary>With two players you hear it all from where the first one is; what the second does sounds from there.</summary>
    Player Ear => w.Lead.P;
    bool Play(Voice? o, string key, double vol = .8, double rate = 1, double jitter = .06, double dur = 0, double delay = 0, double low = 0, double high = 0)
    {
        if (o == null || !Clips.TryGetValue(key, out var clip)) return false; double r = M.Clamp(rate * Slowed * (1 + (Rnd() * 2 - 1) * jitter), .38, 2.2), raw = dur > 0 ? Math.Min(dur, clip.Length) : clip.Length, len = Math.Max(.03, raw / r), t = Now + Ahead + delay; vol = M.Clamp(vol, .01, 1.15);
        var tape = new Tape(S, clip); tape.Speed.Value = r; tape.Start(t, 0, raw); Link n = tape; if (high > 0) n = n.To(new Filter(S, Pass.High, high)); if (low > 0) n = n.To(new Filter(S, Pass.Low, low));
        var g = new Gain(S); g.G.Set(0, t); g.G.Line(vol, t + .003); g.G.Set(vol, Math.Max(t + .005, t + len - .02)); g.G.Line(0, t + len); n.To(g).To(o.In); o.End = Math.Max(o.End, t + len + .03); return true;
    }
    void Envelope(Gain g, double t, double vol, double attack, double dur) { g.G.Set(0, t); g.G.Line(vol, t + attack); g.G.Exp(8e-4, t + dur); g.G.Line(0, t + dur + .014); }
    void Beep(Voice? o, double f0, double f1, double dur, double vol, Wave wave = Wave.Sine, double attack = .008, double delay = 0, bool shape = false)
    {
        if (o == null) return; double t = Now + Ahead + delay, stop = t + Math.Max(.025, dur) + .029; dur = Math.Max(.025, dur); f0 = Math.Max(20, f0); f1 = Math.Max(20, f1); var q = new Tone(S, wave, f0); q.F.Set(f0, t); if (f1 != f0) q.F.Exp(f1, t + dur); q.Start(t); q.Stop(stop);
        var g = new Gain(S); Envelope(g, t, M.Clamp(vol, .002, .85), Math.Min(dur * .42, Math.Max(.006, attack)), dur); Link n = q; if (shape) n = n.To(new Shaper(S, grit, 2)); n.To(g).To(o.In); o.End = Math.Max(o.End, stop);
    }
    void Hiss(Voice? o, double dur, Pass type, double f0, double f1 = 0, double q = .7, double vol = .35, double attack = .006, double delay = 0)
    {
        if (o == null) return; double t = Now + Ahead + delay; dur = Math.Max(.025, dur); double stop = t + dur + .029; f0 = M.Clamp(f0, 40, 18e3); f1 = f1 == 0 ? f0 : M.Clamp(f1, 40, 18e3);
        var n = new Tape(S, hiss, true); n.Start(t, Rnd() * 1.5); n.Stop(stop); var f = new Filter(S, type, f0, M.Clamp(q, .5, 8)); f.F.Set(f0, t); if (f1 != f0) f.F.Exp(f1, t + dur); var g = new Gain(S); Envelope(g, t, M.Clamp(vol, .002, .82), Math.Min(dur * .42, Math.Max(.005, attack)), dur); n.To(f).To(g).To(o.In); o.End = Math.Max(o.End, stop);
    }
    void Flap(Voice? o, double v, double speed = 1)
    {
        if (o == null) return; double k = M.Clamp(speed, .75, 1.6), pv = (.94 + Rnd() * .12) * (1 + (k - 1) * .28), dur = .09 / Math.Min(1.45, k); Hiss(o, dur, Pass.Band, 620 * pv, 380 * (1 + (k - 1) * .18), .9, .5 * v, .004); Beep(o, 95 * pv, 55, dur, .4 * v, Wave.Sine, .003);
    }

    // ---- fire
    /// <summary>A few seconds of crackling fire, made once.</summary>
    Clip Fire()
    {
        if (fireClip != null) return fireClip; int sr = S.Rate, n = (int)(sr * 2.5); var d = new float[n]; double a = 0, b = 0; for (int i = 0; i < n; i++) { double v = Rnd() * 2 - 1; a += (v - a) * .06; b += (a - b) * .2; d[i] = (float)(b * 1.4 + (v - a) * .05); }
        for (int t = 0; t < n;) { t += (int)(sr * (.004 + Rnd() * .045)); bool big = Rnd() < .07; double amp = big ? .9 + Rnd() * .5 : .15 + Rnd() * Rnd() * .6; int len = (int)(sr * (big ? .012 + Rnd() * .01 : .002 + Rnd() * .005)); for (int k = 0; k < len; k++) d[(t + k) % n] += (float)((Rnd() * 2 - 1) * amp * Math.Exp(-k / (len * .25))); }
        float peak = d.Max(Math.Abs); for (int i = 0; i < n; i++) d[i] /= peak; return fireClip = new Clip { L = d, R = d, Rate = sr };
    }
    void Crackle(Voice? o, double vol, double dur)
    {
        if (o == null) return; double t = Now + Ahead; var n = new Tape(S, Fire()); n.Speed.Value = Slowed * (1.05 + Rnd() * .15); n.Start(t, Rnd() * 1.8, dur + .05); var g = new Gain(S); g.G.Set(0, t); g.G.Line(vol, t + .015); g.G.Exp(.001, t + dur); n.To(new Filter(S, Pass.High, 260)).To(g).To(o.In); n.Stop(t + dur + .06); o.End = Math.Max(o.End, t + dur + .08);
    }
    /// <summary>A fire that keeps crackling somewhere.</summary>
    sealed class Flame { public Tape Src = null!; public Filter Cut = null!; public Gain G = null!, Send = null!; public Place At = null!; }
    readonly Dictionary<Projectile, Flame> balls = new(); readonly Dictionary<Torch, Flame> torches = new(); (Tape Src, Gain G)? burning;
    Flame? Light(double x, double y, double z)
    {
        if (voices.Count + loops >= Most) return null; var f = new Flame { Src = new Tape(S, Fire(), true), Cut = new Filter(S, Pass.Low, 3000), G = new Gain(S, 0), At = new Place(S, x, y, z, 1.6, 1.5), Send = new Gain(S, .16) };
        f.Src.To(f.Cut).To(f.G).To(f.At).To(dry); f.At.To(f.Send).To(verb); f.Src.Start(Now, Rnd() * 2); loops++; return f;
    }
    void Quench(Flame f) { f.G.G.Clear(); f.G.G.Ease(0, Now, .05); f.Src.Stop(Now + .3); loops--; }
    void QuenchAll() { foreach (var f in balls.Values) Quench(f); foreach (var f in torches.Values) Quench(f); balls.Clear(); torches.Clear(); Unburn(); }
    void Unburn() { if (burning is not { } b) return; b.G.G.Clear(); b.G.G.Ease(0, Now, .06); b.Src.Stop(Now + .32); burning = null; }
    void Fires(double dt)
    {
        var p = Ear; double Far(double x, double y, double z) => Math.Sqrt((x - p.X) * (x - p.X) + (y - p.EyeY) * (y - p.EyeY) + (z - p.Z) * (z - p.Z));
        // the 3 nearest fireballs: higher as they come at you, lower as they fly off
        var near = w.Shots.List.Where(b => b.Kind == "fireorb").Select(b => (B: b, D: Far(b.X, b.Y, b.Z))).Where(q => q.D < 24).OrderBy(q => q.D).Take(3).ToList();
        foreach (var gone in balls.Keys.Where(b => !near.Any(q => q.B == b)).ToList()) { Quench(balls[gone]); balls.Remove(gone); }
        foreach (var (b, d) in near)
        {
            if (!balls.TryGetValue(b, out var f)) { f = Light(b.X, b.Y, b.Z); if (f == null) continue; balls[b] = f; } f.At.X.Ease(b.X, Now, .02); f.At.Y.Ease(b.Y, Now, .02); f.At.Z.Ease(b.Z, Now, .02);
            double coming = -((b.X - p.X) * b.Vx + (b.Y - p.EyeY) * b.Vy + (b.Z - p.Z) * b.Vz) / Math.Max(.5, d); f.Src.Speed.Ease(M.Clamp(1 + coming / 38, .78, 1.32) * Slowed, Now, .04); f.G.G.Ease(Math.Min(1, .55 + 3 / (1 + d)), Now, .05); f.Cut.F.Ease(Math.Min(9e3, 1800 + 14e3 / (1 + d)), Now, .05);
        }
        // the 2 nearest torches, chosen again a few times a second
        if ((pick -= dt) <= 0)
        {
            pick = .25; var keep = w.Level.Torches.Where(t => !t.Lantern).Select(t => (T: t, D: Far(t.X, t.Y, t.Z))).Where(q => q.D < 9).OrderBy(q => q.D).Take(2).Select(q => q.T).ToList();
            foreach (var gone in torches.Keys.Where(t => !keep.Contains(t)).ToList()) { Quench(torches[gone]); torches.Remove(gone); }
            foreach (var t in keep) if (!torches.ContainsKey(t) && Light(t.X, t.Y, t.Z) is { } f) { f.Src.Speed.Value = .72 + Rnd() * .18; f.Cut.F.Value = t.Brazier ? 2600 : 2000; f.Send.G.Value = .22; torches[t] = f; }
        }
        foreach (var (t, f) in torches) f.G.G.Ease((t.Brazier ? .3 : .22) * Math.Max(0, 1 - Far(t.X, t.Y, t.Z) / 9), Now, .15);
        // you are on fire yourself
        double burn = 0; foreach (var q in w.Seats) if (q.P.Alive && (w.Match == null || q == w.Lead)) burn = Math.Max(burn, q.P.BurnT); if (burn <= .05) { Unburn(); return; }
        if (burning == null) { var src = new Tape(S, Fire(), true); src.Speed.Value = 1.12; var g = new Gain(S, 0); src.To(new Filter(S, Pass.Band, 1150, .65)).To(g).To(dry); src.Start(Now, Rnd() * 1.8); burning = (src, g); }
        burning.Value.G.G.Ease(.46 * Math.Min(1, burn / 1.3), Now, .08);
    }

    /// <summary>Every frame, whatever screen is up.</summary>
    public void Update(double dt, Mode mode)
    {
        lock (S)
        {
            Music.Update(dt, mode); if (muted || mode is Mode.Title or Mode.Paused) { QuenchAll(); return; }
            Fires(dt); var p = Ear; slowCut.F.Ease(2e4 * Math.Pow(1750 / 2e4, w.Hush.Slow), Now, .045); S.Hear(p.X, p.EyeY, p.Z, -Math.Sin(p.Yaw), -Math.Cos(p.Yaw));
            if ((drip -= dt) <= 0) { drip = 2.2 + Rnd() * 5; double a = Rnd() * 6.28, d = 4 + Rnd() * 14; var o = Out(new V3(p.X + Math.Cos(a) * d, p.Y + .2, p.Z + Math.Sin(a) * d), .65, .45); double f = 950 + Rnd() * 850; Beep(o, f * 1.35, f * .65, .08, .09); }
            if (p.Alive && p.Health < 30 && (heart -= dt) <= 0) { heart = .45 + p.Health / 80; var o = Out(null, .05, .72); Beep(o, 62, 38, .16, .44); Beep(o, 58, 36, .14, .34, delay: .17); }
        }
    }

    // ---- what happens in the world
    /// <summary>A new run: listen to that world from now on.</summary>
    public void Listen(World world)
    {
        lock (S) { QuenchAll(); w = world; heart = 0; } var bus = w.Bus;
        void On(string name, Action<object?> fn) => bus.On(name, d => { if (!muted) lock (S) fn(d); });
        // blows, shots and screams: the music dips, and they may use a few more voices
        void Hit(string name, Action<object?> fn) => On(name, d => { bool near = Music.Hears(name, d, 26, true); if (near) Music.Duck(); combat = near; try { fn(d); } finally { combat = false; } });
        static V3 Up(double x, double y, double z) => new(x, y + 1.2, z); static V3 Of(Enemy e) => new(e.X, e.Y + 1.2, e.Z); static V3 At(object? d) => d switch { V3 v => v, Harpoon h => new(h.X, h.Y, h.Z), Enemy e => new(e.X, e.Y + e.LeapY + 1.1, e.Z), Gib g => new(g.X, g.Y, g.Z), Projectile p => new(p.X, p.Y, p.Z), ShatterEvent s => new(s.X, s.Y, s.Z), SmashEvent c => new(c.X, c.Y, c.Z), SeverEvent v => v.At, ExecHitEvent x => x.At, _ => default };

        Hit("weapon:fire", _ => Shotgun());
        On("weapon:pump", _ => { var o = Out(null, .24, .82); Play(o, pump++ % 2 == 0 ? "shotgun_pump" : "shotgun_pump2", .84, .98 + Rnd() * .1, .035, delay: .08); Play(o, "shotgun_cock", .46, 1.02 + Rnd() * .1, .04, .22, .25); });
        On("weapon:dry", _ => Play(Out(null, .12, .75), "shotgun_dry", .82, 1.05));
        Hit("harpoon:fire", _ => { var o = Out(null, .24, .92); Play(o, "bolt_fire", .98, .95, .05); Play(o, "dash_whoosh", .44, 1.68, .06, .18, .012, high: 1150); Beep(o, 255, 148, .13, .2, Wave.Triangle, .005); Beep(o, 510, 310, .09, .1, Wave.Sine, .005); });
        Hit("harpoon:hook", d => { var o = Out(At(d), .28, 1.05); Play(o, "gore_stab", .98, 1.04); Play(o, "flesh_hit1", .82, 1.12, .08, delay: .01); Play(o, "gore_slice", .64, 1.14, .06, .24, .022); });
        On("world:slowmo", _ => { var o = Out(null, .34, .78); Beep(o, 96, 30, .42, .48, Wave.Sine, .012); Beep(o, 192, 58, .34, .18, Wave.Triangle, .015); Hiss(o, .38, Pass.Band, 680, 110, 1.6, .28, .04); });
        On("harpoon:wall", d => { var o = Out(At(d), .34, .92); Play(o, "armor_clatter", .92, 1.62, .1, .28, high: 1350); Play(o, "bolt_hit", .58, 1.52, .1, .16, high: 1100); Play(o, "shield_parry", .48, 1.94, .08, .18, .008, high: 1750); Beep(o, 2980, 2740, .09, .11, Wave.Sine, .003); Beep(o, 4460, 4210, .065, .07, Wave.Sine, .003); });
        On("harpoon:reel", d => { if (Ok("hreel", .075)) { var h = (Harpoon)d!; var v = h.Target is { } e ? new V3(e.X, e.Y + e.LeapY + 1.1, e.Z) : At(h); Play(Out(v, .18, .48), "shotgun_dry", .56, 1.55, .12, .075, high: 900); } });
        On("harpoon:draw", _ => { if (w.Me == w.Lead) Play(Out(null, .16, .52), "shotgun_cock", .44, .78, dur: .24, low: 1950); });
        On("harpoon:ready", _ => Play(Out(null, .14, .52), "shotgun_cock", .58, 1.38, .06, .16));
        Hit("harpoon:fling", d => { var o = Out(At(d), .36, 1.05); Play(o, "dash_whoosh", .94, .78, .08); Play(o, "sword_swing", .62, .86, delay: .015); Hiss(o, .28, Pass.Band, 980, 240, 1.2, .36); });
        Hit("enemy:splat", d => { var o = Out(At(d), .44, 1.18); Play(o, "blunt_smash", 1, .76); Play(o, "bone_break", .96, .88, .08, delay: .008); Play(o, "gore_squish", 1, .82, .08, delay: .016); Play(o, "flesh_hit1", .85, .72, delay: .025); Beep(o, 92, 28, .22, .48, Wave.Sine, .005); });
        On("player:step", _ => { if (Ok("step", .15)) Step(); });
        On("player:land", d => { if (Ok("land", .09)) Land((LandEvent)d!); });
        On("player:pitfall", _ => { var o = Out(null, .45, .85); Play(o, "dash_whoosh", .75, .62); Play(o, "heavy_stomp", .68, .78, delay: .12); });
        On("player:acidEnter", d => { var v = (V3)d!; var o = Out(new V3(w.Player.X, v.Y, w.Player.Z), .22, .92); double k = Math.Min(1.25, .6 + v.X * .06); Hiss(o, .34, Pass.Band, 950, 320, 1.1, .42 * k, .006); Hiss(o, .52, Pass.Band, 3600, 1500, 1.8, .36 * k, .015); Beep(o, 190, 85, .18, .18 * k); });
        On("acid:sizzle", d => { if (!Ok("acidSizzle", .16)) return; var o = Out(At(d), .18, .76); Hiss(o, .32, Pass.Band, 3400, 1450, 2.1, .32, .01); Hiss(o, .2, Pass.Band, 1200, 580, 3.2, .16, .015, .04); });
        On("player:wingFlap", d => { if (Ok("wingFlap", .1)) Flap(Out(null, .12, 1), 1.6, ((FlapEvent)d!).SpeedMult); });
        Hit("player:ignite", _ => { if (!Ok("ignite", .25)) return; var o = Out(null, .26, .96); Play(o, "fire_cast", .95, .82); Crackle(o, .95, 1.15); Hiss(o, .65, Pass.Band, 2600, 700, 1.4, .44, .01); Beep(o, 135, 48, .35, .2, Wave.Saw, .01, shape: true); });
        Hit("player:scream", _ => { if (!Ok("scream", 1.4)) return; var o = Out(null, .32, 1); int a = 1 + (int)(Rnd() * 4), b = 1 + (int)(Rnd() * 3); if (b >= a) b++; Play(o, "pgrunt_hard" + a, 1, 1.16 + Rnd() * .08); Play(o, "pgrunt_hard" + b, .82, 1.02 + Rnd() * .08, delay: .26); });
        Hit("player:hurt", d =>
        {
            if (!Ok("hurt", .08)) return; var h = (HurtEvent)d!; if (h.Kind == "fire") { var f = Out(null, .16, .74); Crackle(f, .55, .32); Hiss(f, .24, Pass.Band, 2200, 950, 1.8, .24, .01); return; }
            var o = Out(null, .18, .86); double k = Math.Min(1, .55 + h.Dmg * .02); Play(o, "flesh_hit1", .82 * k, .85); Play(o, "blunt_smash", .55 * k, .9, delay: .01); Grunt(h.Dmg);
        });
        Hit("player:sever", d => { if (!Ok("psever", .06)) return; var o = Out(((LimbEvent)d!).At, .36, .98); Play(o, "bone_break", .92, 1.04, .1); Play(o, "gore_rip", .88, 1.02, .1, delay: .015); Play(o, "gore_splat", .78, 1.08, .12, delay: .03); });
        On("player:eliminated", d => { var v = (KillEvent)d!; if (v.Victim != w.Lead && v.By != w.Lead) return; var o = Out(Up(w.Lead.P.X, w.Lead.P.Y, w.Lead.P.Z), .45, .75); Beep(o, 130, 42, .65, .22, Wave.Saw, shape: true); Beep(o, 260, 110, .5, .16, Wave.Triangle, delay: .04); });
        Hit("player:die", _ => { var o = Out(null, .48, .92); Play(o, "bone_break", .85, .78); Play(o, "gore_squish", .75, .72, delay: .05); Beep(o, 150, 36, 1.25, .26, Wave.Saw, shape: true); });
        On("enemy:alert", d => { var e = (Enemy)d!; if (Ok("alert" + e.Def.Type, .28)) Alert(e); });
        Hit("enemy:pain", d => { var e = (Enemy)d!; if (!Ok("pain" + e.Id, .26)) return; Vocal(e, false); if (e.Def.Type is "knight" or "juggernaut") Play(Out(new V3(e.X, e.Y + 1.4, e.Z), .32, .84), "shield_parry", .45, .9, .06, .22); });
        Hit("enemy:attack", d => Attack((Enemy)d!)); Hit("enemy:lunge", d => Vocal((Enemy)d!, true, "lunge")); Hit("enemy:roar", d => { if (Ok("roar", .28)) Roar((Enemy)d!); });
        Hit("enemy:charge", d => { var e = (Enemy)d!; Vocal(e, true, "charge"); var o = Out(Of(e), .35, .92); Play(o, "heavy_stomp", .65, 1.05, delay: .18); Play(o, "heavy_stomp", .65, .98, delay: .46); });
        Hit("enemy:crash", d => { var o = Out(Of((Enemy)d!), .52, 1.05); Play(o, "shockwave", .85, .85, .06, .95); Play(o, "heavy_stomp", .8, .75); });
        Hit("enemy:whiff", d => Play(Out(Of((Enemy)d!), .2, .68), "sword_swing", .7, .95));
        Hit("enemy:die", d => { var v = (DieEvent)d!; if (v.Cause != "gib") Die(v.E, v.Cause); });
        Hit("enemy:sever", d => { if (!Ok("sever", .06)) return; var o = Out(At(d), .36, .98); Play(o, "bone_break", .92, 1.04, .1); Play(o, "gore_rip", .88, 1.02, .1, delay: .015); Play(o, "gore_splat", .78, 1.08, .12, delay: .03); });
        Hit("enemy:cast", d => { if (!Ok("cast", .12)) return; var e = (Enemy)d!; Vocal(e, true, "cast"); Play(Out(Of(e), .45, .9), "fire_cast", .85, 1.05); });
        On("enemy:blink", d => { var e = (Enemy)d!; Vocal(e, true, "blink"); Play(Out(Of(e), .32, .82), "dash_whoosh", .78, 1.48); });
        Hit("enemy:howl", d => { var o = Out(Of((Enemy)d!), .6, 1.1); Play(o, "monster_screech", .9, .55, .06, 1.4); Play(o, "monster_roar", .5, 1.4, .06, 1.2, .1); });
        Hit("enemy:spit", d => { var e = (Enemy)d!; Play(Out(Of(e), .4, .9), "gore_rip", .85, .7, .06, .5, .35); Vocal(e, true, "spit"); });
        Hit("enemy:pound", d => { var e = (Enemy)d!; Vocal(e, true, "pound"); var o = Out(Of(e), .5, 1); Play(o, "heavy_stomp", .95, .62); Play(o, "blunt_smash", .55, .6, delay: .02); });
        Hit("enemy:screech", d => { if (Ok("screech", .22)) Play(Out(Of((Enemy)d!), .45, .92), "monster_screech", .84, 1.12); });
        Hit("shockwave:spawn", d => { if (!Ok("shockwave", .12)) return; var v = (Shockwave)d!; var o = Out(new V3(v.X, v.Y + .5, v.Z), .55, 1.05); Play(o, "shockwave", .92, .92); Play(o, "heavy_stomp", .65, .72); });
        Hit("exec:start", _ => { var o = Out(null, .14, .7); if (w.Exec?.Kind == "curbstomp") Play(o, "dash_whoosh", .58, .82); else Play(o, "sword_swing", .72, 1.18); });
        Hit("exec:hit", d => Finish((ExecHitEvent)d!));
        Hit("enemy:gib", d =>
        {
            if (!Ok("gib", .07)) return; var v = At(d); v.Y += 1; var o = Out(v, .52, 1.08); Play(o, "gore_squish", .96, .9, .08); Play(o, "gore_splat", .92, .88, .1, delay: .02); Play(o, "bone_break", .86, .92, .1, delay: .03); Play(o, "gore_rip", .76, .86, delay: .08); Beep(o, 95, 28, .34, .45);
        });
        Hit("projectile:spawn", d => { if (!Ok("projspawn", .07)) return; var p = (Projectile)d!; var o = Out(Up(p.X, p.Y, p.Z), .28, .82); if (p.Kind == "fireorb") { Play(o, "fire_cast", .72, 1.25, .06, .45); Crackle(o, .75, .6); } else Play(o, "bolt_fire", .82); });
        Hit("projectile:impact", d => { if (!Ok("projimp", .06)) return; var p = (Projectile)d!; Play(Out(Up(p.X, p.Y, p.Z), .3, .74), "bolt_hit", .78, 1.02); });
        Hit("pellet:flesh", d => { if (!Ok("flesh", .055)) return; var e = (Enemy)d!; var o = Out(new V3(e.X, e.Y + e.LeapY + 2.4, e.Z), .18, .84); Play(o, Rnd() < .5 ? "flesh_hit1" : "flesh_hit2", .86, .98, .11); Play(o, "gore_splat", .45, 1.15, .14, .28); });
        On("pellet:wall", d => { if (!Ok("wall", .075)) return; var h = (RayHit)d!; Play(Out(Up(h.X, h.Y, h.Z), .26, .58), "bolt_hit", .52, 1.35, .18, .18); });
        Hit("enemy:armorBreak", d => { if (!Ok("armorbreak", .045)) return; var o = Out(At(d), .42, 1.04); Play(o, "armor_break", .96, 1.02, .1); Play(o, "shield_parry", .78, 1.18, .12, delay: .012); Play(o, "armor_clatter", .62, 1.08, .14, delay: .045); });
        On("armor:impact", d => { if (!Ok("armorimp", .06)) return; Play(Out(At(d), .3, .84), "armor_clatter", M.Clamp(((Gib)d!).Knock * .095, .26, .86), 1.05, .18); });
        On("gib:impact", d => { if (!Ok("gibimp", .08)) return; Play(Out(At(d), .24, .82), "gore_splat", M.Clamp(((Gib)d!).Knock * .085, .28, .88), .88, .16, .32); });
        On("blood:footprint", d => { var f = (FootprintEvent)d!; if (!f.Silent && Ok("footprint", .14)) Play(Out(null, .08, .24), "gore_splat", .12 + .16 * M.Clamp(f.Alpha, 0, 1), 1.55, .14, .11, low: 1450); });
        Hit("sword:swing", _ => { if (!Ok("swordSwing", .18)) return; var o = Out(null, .12, .9); Hiss(o, .24, Pass.Band, 500, 2600, 1.1, .32, .03); Beep(o, 150, 300, .26, .1, Wave.Saw, .02); });
        Hit("sword:hit", d => { if (!Ok("swordHit", .08)) return; var o = Out(At(d), .1, 1); Hiss(o, .12, Pass.Low, 1400, 300, .8, .55, .002); Beep(o, 160, 70, .14, .5, Wave.Sine, .002); });
        Hit("sword:block", d => { if (!Ok("swordBlock", .08)) return; var o = Out(At(d), .1, 1); Beep(o, 1900, 950, .32, .38, Wave.Triangle, .002); Hiss(o, .08, Pass.High, 4000, 3000, .7, .3, .001); });
        On("stalactite:crack", d => { if (Ok("crack", .15)) Hiss(Out(At(d), .14, 1), .45, Pass.Band, 2400, 700, 1.4, .5, .002); });
        On("stalactite:shatter", d => { if (!Ok("shatter", .08)) return; var o = Out(At(d), .14, 1); Hiss(o, .5, Pass.Low, 1600, 160, .9, .85, .002); Beep(o, 95, 38, .3, .6, Wave.Sine, .002); });
        On("crate:smash", d => { if (!Ok("crate", .1)) return; var o = Out(At(d), .12, 1); Hiss(o, .3, Pass.Low, 1100, 200, .9, .7, .002); Beep(o, 120, 45, .22, .55, Wave.Sine, .002); });
        On("prop:throw", d => { if (!Ok("throw", .15)) return; var o = Out(At(d), .12, 1); Beep(o, 110, 55, .18, .5, Wave.Sine, .003); Hiss(o, .16, Pass.Band, 500, 250, .8, .3, .01); });
        On("prop:grab", d => { if (!Ok("grab", .2)) return; var o = Out(At(d), .12, 1); Beep(o, 90, 60, .15, .4, Wave.Sine, .003); Hiss(o, .12, Pass.Low, 700, 300, .7, .3, .004); });
        On("enemy:wingFlap", d => { var e = (Enemy)d!; if (Ok("gflap" + e.Id, .25)) Flap(Out(new V3(e.X, e.Y + 1.6, e.Z), .2, 1.1), 1.6); });
        On("pickup:take", _ => { var o = Out(null, .36, .78); Play(o, "shield_parry", .52, 1.48, .06, .3); int i = 0; foreach (int f in new[] { 523, 659, 784, 1047 }) Beep(o, f, f, .7, .18, Wave.Triangle, delay: i++ * .09); });
        On("ammo:gain", _ => Play(Out(null, .36, .78), "shotgun_cock", .76, 1.22, .06, .26));
        On("game:won", _ => { var o = Out(null, .55, .72); int i = 0; foreach (int f in new[] { 261, 329, 392, 523, 659 }) Beep(o, f, f, 1.5, .18, Wave.Triangle, .05, i++ * .16); });
        Music.Listen(w);
    }
    int pump; string shot = ""; readonly List<string> bag = new();
    void Shotgun()
    {
        var o = Out(null, .52, 1.08); if (bag.Count == 0) { for (int i = 1; i <= 6; i++) bag.Add("shotgun_fire" + (i == 1 ? "" : i)); for (int i = 5; i > 0; i--) { int j = (int)(Rnd() * (i + 1)); (bag[i], bag[j]) = (bag[j], bag[i]); } if (bag[^1] == shot) (bag[0], bag[^1]) = (bag[^1], bag[0]); }
        shot = bag[^1]; bag.RemoveAt(bag.Count - 1); string under = new[] { "shotgun_fire", "shotgun_fire2", "shotgun_fire3", "shotgun_fire5" }[(int)(Rnd() * 4)]; if (under == shot) under = shot == "shotgun_fire" ? "shotgun_fire2" : "shotgun_fire";
        Play(o, shot, .98, .94 + Rnd() * .12, .03); Play(o, under, .34 + Rnd() * .14, .86 + Rnd() * .12, .03, low: 1100 + Rnd() * 650, delay: .006 + Rnd() * .008); Beep(o, 92 + Rnd() * 24, 30 + Rnd() * 6, .22, .36, Wave.Sine, .006);
    }
    string grunted = "";
    void Grunt(double dmg) { if (!Ok("grunt", .22)) return; bool hard = dmg >= 15; var pool = Enumerable.Range(1, hard ? 4 : 10).Select(i => (hard ? "pgrunt_hard" : "pgrunt") + i).Where(k => k != grunted).ToArray(); grunted = pool[(int)(Rnd() * pool.Length)]; Play(Out(null, .12, .95), grunted, hard ? .95 : .85, w.Me.Id % 2 > 0 ? 1.07 : 1, .04); }
    void Finish(ExecHitEvent h)
    {
        bool last = h.Last; if (h.Kind == "point_blank" && last) { Shotgun(); var g = Out(h.At, .3, .95); Play(g, "gore_squish", .92, .88, delay: .02); Play(g, "gore_splat", .82, .95, delay: .04); return; }
        var o = Out(h.At, .34, 1.02);
        switch (h.Kind)
        {
            case "curbstomp": Play(o, "blunt_smash", last ? .92 : .72, last ? .82 : .96); Play(o, "bone_break", last ? .95 : .65, last ? .88 : 1.06, delay: .015); Play(o, "gore_squish", last ? .95 : .68, last ? .85 : 1, delay: .02); if (last) Play(o, "gore_splat", .82, .92, delay: .05); break;
            case "stab" or "gut_impale": Play(o, "gore_stab", .9, last ? .85 : 1.04); Play(o, "gore_rip", last ? .9 : .58, last ? .88 : 1.1, delay: .025); if (last) Play(o, "gore_splat", .8, .94, delay: .06); break;
            case "spine_rip": Play(o, "gore_rip", .96, last ? .82 : 1); Play(o, "bone_break", .92, last ? .84 : 1.12, delay: .02); Play(o, "gore_splat", last ? .9 : .55, .9, delay: .05); break;
            default: Play(o, "gore_slash", .9, last ? .88 : 1.05); Play(o, "gore_slice", .82, .98, delay: .015); if (last) { Play(o, "bone_break", .88, 1.04, delay: .02); Play(o, "gore_splat", .84, .94, delay: .05); } break;
        }
    }

    // ---- the voices of the enemies: speed (below 1 = deeper), loudness, muffling, echo, longest
    static (double Rate, double Vol, double Low, double Wet, double Dur) Throat(string type) => type switch
    {
        "ghoul" => (1, .8, 0, .3, 0), "knight" => (.92, .8, 2200, .3, 0), "archer" => (1.08, .75, 0, .3, 0), "fiend" => (.85, .9, 0, .3, 0), "stalker" => (1, .75, 0, .3, 0), "warlock" => (.95, .8, 0, .3, 0), "juggernaut" => (.78, .95, 0, .3, 0), "gargoyle" => (.95, .8, 0, .3, 0), "wolf" => (1, .85, 0, .3, 0), "owl" => (1.05, .7, 0, .3, 0),
        "sasquatch" => (.9, .9, 0, .3, 0), "angel" => (1, .9, 0, .7, 3.2), "cherub" => (1, .8, 0, .3, 1.6), "satan" => (.72, 1, 2600, .3, 0), "husk" => (.96, .8, 0, .3, 0), "brute" => (.8, .9, 0, .3, 0), "crawler" => (1.08, .8, 0, .3, 0), _ => (1, .8, 0, .3, 0),
    };
    readonly Dictionary<string, string> said = new();
    void Vocal(Enemy e, bool attack, string kind = "")
    {
        if (e.Parts[(int)Part.Head].Severed) return; string type = e.Def.Type, pre = $"v_{type}_{(attack ? 'a' : 'p')}"; if (!Clips.ContainsKey(pre + 1)) pre = "v_ghoul_" + (attack ? 'a' : 'p'); var pool = new List<string>(); for (int i = 1; Clips.ContainsKey(pre + i); i++) pool.Add(pre + i);
        if (pool.Count == 0 || !Ok("vox" + e.Id, attack ? .32 : .2)) return; if (pool.Count > 1 && said.TryGetValue(pre, out var was)) pool.Remove(was); string key = said[pre] = pool[(int)(Rnd() * pool.Count)]; var t = Throat(type);
        // quick strikes get a short bark, big swings a longer and deeper growl
        bool heavy = attack && kind is not ("claw" or "bite" or "peck" or "snap" or "rake" or "sword" or "combo" or "shoot" or "buffet" or "blink" or "cast" or "spit"); var o = Out(new V3(e.X, e.Y + (type is "fiend" or "juggernaut" or "sasquatch" ? 2 : 1.5) + e.LeapY, e.Z), t.Wet, .95);
        Play(o, key, t.Vol * (heavy ? 1.08 : 1), t.Rate * (heavy && t.Dur == 0 ? .93 : 1), .06, t.Dur > 0 ? t.Dur : !attack ? .7 : heavy ? 1.1 : .75, low: t.Low);
    }
    void Alert(Enemy e)
    {
        string t = e.Def.Type; if (t is not ("ghoul" or "stalker" or "knight" or "gargoyle" or "owl" or "wolf" or "warlock")) { Roar(e); return; } var o = Out(new V3(e.X, e.Y + 1.4, e.Z), .42, .88);
        if (t is "ghoul" or "stalker") Play(o, "monster_growl", .82, t == "stalker" ? 1.25 : 1.05); else if (t == "knight") { Play(o, "shield_parry", .72, 1.1); Play(o, "monster_growl", .48, .82, .06, .6); }
        else if (t is "gargoyle" or "owl") Play(o, "monster_screech", .85, t == "owl" ? 1.45 : 1.08); else if (t == "wolf") Play(o, "monster_growl", .9, .72); else { Play(o, "fire_cast", .72, .82); Play(o, "monster_growl", .55, .78); }
    }
    void Attack(Enemy e)
    {
        if (!Ok("atk" + e.Id, .14)) return; string k = e.AttackKind ?? ""; Vocal(e, true, k); var o = Out(new V3(e.X, e.Y + 1.3, e.Z), .28, .86);
        if (k is "claw" or "combo" or "sword" or "rake" or "snap") Play(o, "sword_swing", .8, k == "combo" ? 1.2 : 1, delay: .18); else if (k is "bite" or "peck") Play(o, "gore_rip", .72, 1.18, .06, .32, .24); else if (k == "shoot") Play(o, "shotgun_cock", .55, 1.28, .06, .24);
        else if (k == "buffet") Play(o, "dash_whoosh", .85, 1.1, delay: .3); else if (k is "swipe" or "headbutt" or "slam" or "haymaker" or "bodycheck") { Play(o, "dash_whoosh", .76, .75, delay: .22); Play(o, "heavy_stomp", .72, .85, delay: .34); }
    }
    void Roar(Enemy e)
    {
        string t = e.Def.Type;
        if (t == "satan" && w.Scene?.Satan == e && !w.Scene.Landed) { var o = Out(null, .55, 2.25); Play(o, "monster_roar", 2, .56, .02); Play(o, "monster_roar", 1.5, .42, .02, delay: .04); Beep(o, 70, 34, 1.55, .55, Wave.Saw, .06, shape: true); }
        else if (t == "satan") { var o = Out(new V3(e.X, e.Y + 4.5, e.Z), .55, 1.45); Play(o, "monster_roar", 1.4, .62, .04); Play(o, "monster_roar", .95, .48, .03, delay: .05); }
        else Play(Out(new V3(e.X, e.Y + 1.6, e.Z), .48, .96), "monster_roar", .9, t == "juggernaut" ? .78 : t == "fiend" ? .92 : 1.06);
    }
    void Die(Enemy e, string cause)
    {
        string t = e.Def.Type; var o = Out(new V3(e.X, e.Y + 1, e.Z), .42, .9); if (cause == "decapitated") { Play(o, "gore_splat", .9, .9); Play(o, "gore_rip", .78, .85, delay: .04); return; }
        Play(o, "monster_die", .86, t is "fiend" or "juggernaut" or "sasquatch" ? .72 : t == "knight" ? .88 : t == "gargoyle" ? 1.22 : 1.04, .08); Play(o, "blunt_smash", .62, .78, delay: .38); if (t is "knight" or "juggernaut") Play(o, "shield_parry", .56, .76, delay: .4);
    }

    // ---- your boots on every kind of ground
    sealed record Layer(double Dur, Pass Type, double F0, double F1, double Q, double Vol, double Delay = 0, double Attack = .006, double Chance = 1);
    sealed record Ground(double Rate, double Vol, double Low, double Wet, double Thump, double ThumpVol, Layer[] Layers, double Heavy = 0, double Knock = 0, double KnockVol = 0, double Ring = 0, double RingVol = 0);
    static readonly Dictionary<string, Ground> grounds = new()
    {
        ["stone"] = new(.52, .54, 1350, .16, 58, .19, new Layer[] { new(.055, Pass.Band, 1150, 720, 1.5, .06, .022), new(.03, Pass.Band, 2100, 0, 2.2, .04, .038, Chance: .55) }, .14),
        ["gravel"] = new(.5, .5, 1550, .08, 54, .16, new Layer[] { new(.095, Pass.Band, 1650, 950, 1.1, .14), new(.048, Pass.Band, 2750, 1850, 2.1, .09, .03), new(.032, Pass.High, 3200, 0, 1.2, .055, .062, Chance: .6) }, .12),
        ["crypt"] = new(.47, .52, 1200, .32, 50, .22, new Layer[] { new(.065, Pass.Band, 980, 540, 1.8, .075, .018), new(.026, Pass.Band, 2400, 1700, 3.4, .05, .046, Chance: .45) }, .16, 94, .11),
        ["bloodStone"] = new(.5, .5, 1250, .2, 55, .18, new Layer[] { new(.075, Pass.Band, 880, 420, 2.4, .11, .014, .008), new(.048, Pass.Band, 1850, 2600, 3, .06, .044, Chance: .65) }),
        ["blood"] = new(.45, .42, 860, .24, 48, .16, new Layer[] { new(.14, Pass.Band, 760, 310, 1.5, .22, 0, .01), new(.11, Pass.Band, 1650, 920, 2.4, .13, .028), new(.055, Pass.Band, 2500, 3400, 3.5, .07, .065, Chance: .7) }),
        ["carpet"] = new(.46, .34, 620, .08, 48, .15, new Layer[] { new(.085, Pass.Low, 540, 0, .7, .09, 0, .014), new(.06, Pass.Band, 1100, 720, 1, .035, .022, Chance: .6) }),
        ["wood"] = new(.49, .52, 1120, .12, 62, .18, new Layer[] { new(.085, Pass.Band, 360, 210, 2.4, .17), new(.045, Pass.Band, 840, 520, 1.8, .07, .026), new(.09, Pass.Band, 620, 440, 5.2, .055, .045, .018, .35) }, .1, 98, .16),
        ["forest"] = new(.55, .38, 920, .05, 52, .13, new Layer[] { new(.14, Pass.Band, 2100, 1200, .85, .13, 0, .012), new(.09, Pass.High, 2600, 0, .7, .08, .028), new(.022, Pass.Band, 3100, 1900, 3.4, .085, .048, Chance: .42) }),
        ["cloud"] = new(.44, .2, 380, .28, 42, .09, new Layer[] { new(.24, Pass.Low, 560, 280, .55, .11, 0, .045), new(.16, Pass.Band, 880, 460, .9, .045, .035, .03, .6) }),
        ["gold"] = new(.53, .5, 1950, .34, 60, .18, new Layer[] { new(.045, Pass.Band, 1900, 1350, 2.2, .085, .012), new(.075, Pass.Band, 3200, 2400, 3.8, .04, .026, Chance: .6) }, .1, Ring: 520, RingVol: .055),
        ["metal"] = new(.51, .5, 1800, .18, 64, .18, new Layer[] { new(.065, Pass.Band, 1550, 980, 3.2, .11, .01), new(.08, Pass.Band, 2700, 1900, 4.5, .065, .024) }, 0, 165, .12, 420, .085),
        ["hell"] = new(.47, .52, 1350, .18, 50, .21, new Layer[] { new(.12, Pass.Band, 1180, 640, 1, .16), new(.05, Pass.Band, 2350, 1450, 2.2, .085, .034), new(.03, Pass.High, 3400, 0, 1.5, .06, .058, Chance: .55) }, .15),
    };
    bool left; int stepped = -1; string Under => w.Level.FootSurface(w.Player.X, w.Player.Z, w.Player.Y);
    void Step()
    {
        var g = grounds[Under]; var o = Out(null, g.Wet, .18); left = !left; double pitch = left ? 1.045 : .955, bright = left ? 1.08 : .92; int k = (int)(Rnd() * 3); if (k == stepped) k = (k + 1 + (int)(Rnd() * 2)) % 3; stepped = k;
        double rate = g.Rate * pitch * (.88 + Rnd() * .24), vol = g.Vol * (.86 + Rnd() * .28), low = g.Low * bright * (.8 + Rnd() * .4); Play(o, "step" + (k + 1), vol, rate, .04, low: low);
        if (g.Heavy > 0 && Rnd() < .42) Play(o, "heavy_stomp", g.Heavy * (.75 + Rnd() * .5), .52 + Rnd() * .16, .06, .16, low: Math.Min(680, low)); double f = g.Thump * pitch * (.88 + Rnd() * .24); Beep(o, f, f * .52, .075 + Rnd() * .035, g.ThumpVol * (.85 + Rnd() * .3));
        foreach (var n in g.Layers)
        {
            if (n.Chance < 1 && Rnd() > n.Chance) continue; double f0 = n.F0 * bright * (.82 + Rnd() * .36), f1 = n.F1 > 0 ? n.F1 * (.82 + Rnd() * .36) : 0, late = n.Delay * (.75 + Rnd() * .55) + (left ? .005 : 0);
            Hiss(o, n.Dur * (.8 + Rnd() * .42), n.Type, f0, f1, n.Q * (.85 + Rnd() * .3), n.Vol * (.8 + Rnd() * .4), n.Attack, late);
        }
        if (g.Knock > 0) { double h = g.Knock * pitch * (.88 + Rnd() * .24); Beep(o, h, h * .58, .085 + Rnd() * .03, g.KnockVol * (.85 + Rnd() * .3), Wave.Triangle); }
        if (g.Ring > 0) { double h = g.Ring * (.9 + Rnd() * .2); Beep(o, h, h * .94, .11 + Rnd() * .04, g.RingVol * (.8 + Rnd() * .4), delay: .006); }
    }
    void Land(LandEvent l)
    {
        string under = Under; var g = grounds[under]; bool air = l.Heavy || l.FromFlight; var o = Out(null, air ? .18 : Math.Max(.14, g.Wet), l.Heavy ? 1.32 : air ? 1.08 : .42);
        if (air) { double k = (.95 + .45 * (l.Heavy ? l.Intensity : Math.Max(.35, l.Intensity))) * (under == "cloud" ? .78 : under == "carpet" ? .92 : 1); Play(o, "heavy_stomp", 1.5 * k, M.Clamp(g.Rate * (.52 + Rnd() * .05), .38, .52), .06, .42, low: 185); Beep(o, 88, 24, .34, .95 * k, Wave.Sine, .004); return; }
        double v = M.Clamp(l.Speed * .058, .22, .68); Play(o, "heavy_stomp", v * .74 * (under == "cloud" ? .45 : under == "carpet" ? .68 : 1), g.Rate * (1.35 + Rnd() * .2), .06, .32, low: g.Low * 1.15);
        if (g.Knock > 0) Beep(o, g.Knock * (.9 + Rnd() * .16), g.Knock * .52, .13, g.KnockVol * 1.4, Wave.Triangle); foreach (var n in g.Layers.Take(2)) Hiss(o, n.Dur * 1.35, n.Type, n.F0 * (.9 + Rnd() * .2), n.F1, n.Q, n.Vol * (1.1 + v * .8), n.Attack, n.Delay * .7);
    }

    // ---- the menus
    public void Moved() { lock (S) if (!muted && Ok("uimove", .04)) Play(Out(null, .08, .36), "shotgun_dry", .5, 1.45, .04, .08); }
    public void Chosen() { lock (S) if (!muted && Ok("uiselect", .05)) Play(Out(null, .14, .52), "shotgun_cock", .55, 1.35, .03, .14); }
    public string State => $"{voices.Count(v => v.End > Now)} voices, {balls.Count} fireballs, {torches.Count} torches{(burning != null ? ", burning" : "")}; {Music.Now}";
}
