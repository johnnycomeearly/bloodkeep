using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>
/// The music. Calm: a gothic organ, choir, harp, cello and bells, made live and different every time. When you are hunted, the fight music
/// slides in over it: guitars alone while you are stalked, drums as well once the fight starts. Heaven never has fight music.
/// </summary>
public sealed class Music
{
    sealed record Theme(int Root, int[] Scale, int[][] Chords, double Calm, double Fight, double Low, double High);
    static readonly Theme cathedral = new(38, new[] { 0, 1, 3, 5, 7, 8, 10, 12, 13, 15, 17, 19 }, new[] { new[] { 0, 7, 12, 15 }, new[] { 1, 8, 13, 17 }, new[] { 10, 5, 12, 15 }, new[] { 8, 3, 12, 15 } }, 66, 106, 320, 790);
    static readonly Theme moonlit = new(37, new[] { 0, 2, 3, 5, 7, 8, 11, 12, 14, 15, 17, 19 }, new[] { new[] { 0, 7, 12, 15 }, new[] { 8, 3, 12, 15 }, new[] { 5, 0, 8, 12 }, new[] { 7, 11, 14, 19 } }, 70, 110, 360, 920);
    static readonly Theme abyssal = new(35, new[] { 0, 1, 3, 5, 6, 8, 10, 12, 13, 15, 18, 19 }, new[] { new[] { 0, 7, 12, 15 }, new[] { 6, 12, 15, 18 }, new[] { 8, 3, 12, 15 }, new[] { 1, 7, 13, 15 } }, 64, 114, 290, 720);
    static Theme For(Region? r) => r?.Theme switch { "blood" => abyssal, "courtyard" or "stone" or "forest" => moonlit, _ => cathedral };
    static double Hz(double m) => 440 * Math.Pow(2, (m - 69) / 12);
    /// <summary>How hard things are pushing you, and what the music makes of it.</summary>
    public enum Mood { Title, Exploration, Stalking, Combat, Frenzy, Defeat, Victory }
    // how often a hunt gets the band instead of Johnny's own track; how long the slides between calm and fight take
    const double BandChance = .35, BandBpm = 128, FadeIn = 1, FadeOut = 1.6, DrumsIn = .7, DrumsOut = 1.4, LoopFrom = .5, LoopTo = 42.5; const int MostVoices = 14;

    readonly Synth s; readonly Clip noise; readonly Gain output, duck, echo, drone, choir, fight, guitarBus, drumBus, stepDry, stepWet; readonly Filter all, droneCut, choirLow, choirHigh; readonly Tone[] droneTones = new Tone[4], choirTones = new Tone[3]; readonly Band band;
    /// <summary>Johnny's fight track in two layers that run exactly together.</summary>
    public (Clip Guitars, Clip Drums)? Track; Tape[]? layers; double layersStop;
    public double Volume = .75, Intensity; public Mood State = Mood.Title; Theme theme = cathedral; Mode mode; World w = null!;
    double bpm = 66, heat, tail, nextStep, bed = 1, bedT = double.NaN, drumMix, bandUntil, duckUntil, duckLevel = 1; int step, bar, chord; uint dice = 5351363; readonly List<double> voices = new(); bool hunted; char kind, lastKind; Mood cue = Mood.Title;
    public string Now => $"{State} {Intensity:F2} bed {bed:F2} drums {drumMix:F2} {(kind == 'b' ? "band" : kind == 't' ? "track" : "calm")}";

    double Dice() { dice = unchecked(dice * 1664525u + 1013904223u); return dice / 4294967296.0; }
    public Music(Synth s, Clip noise, Link to)
    {
        this.s = s; this.noise = noise; static T Hold<T>(T n) where T : Link { n.Keep = true; return n; }
        output = new Gain(s, 1e-4, true); all = Hold(new Filter(s, Pass.Low, 2600, .65)); all.To(output); duck = new Gain(s, 1, true); output.To(duck).To(to);
        echo = new Gain(s, .62, true); echo.To(Hall(2.35)).To(Hold(new Filter(s, Pass.Low, 2400))).To(new Gain(s, .56, true)).To(all);
        droneCut = Hold(new Filter(s, Pass.Low, 220, .9)); drone = new Gain(s, .24, true); droneCut.To(drone).To(all); drone.To(echo); double root = Hz(theme.Root); int n = 0;
        foreach (var (mult, wave, cents, vol, slow) in new[] { (.5, Wave.Sine, 0.0, .34, .055), (1, Wave.Saw, -6, .16, .082), (1, Wave.Saw, 7, .15, .068), (1.498, Wave.Triangle, 3, .14, .095) })
        {
            var o = droneTones[n++] = On(new Tone(s, wave, root * mult, cents)); var g = new Gain(s, vol, true); On(new Tone(s, Wave.Sine, slow)).To(new Gain(s, vol * .32, true)).To(g.G); o.To(g).To(droneCut);
        }
        choir = new Gain(s, .16, true); choirLow = Hold(new Filter(s, Pass.Band, theme.Low, 3.2)); choirHigh = Hold(new Filter(s, Pass.Band, theme.High, 3.8)); var pre = new Gain(s, .45, true); pre.To(choirLow).To(choir); pre.To(choirHigh).To(choir); choir.To(all); choir.To(echo); On(new Tone(s, Wave.Sine, .075)).To(new Gain(s, 45, true)).To(choirLow.F);
        for (int i = 0; i < 3; i++) { var o = choirTones[i] = On(new Tone(s, i == 0 ? Wave.Saw : Wave.Triangle, Hz(theme.Root + 12 + theme.Chords[0][i + 1]), (i - 1) * 8)); On(new Tone(s, Wave.Sine, 4.6 + i * .35)).To(new Gain(s, 5.5, true)).To(o.Cents); o.To(new Gain(s, i == 0 ? .34 : .28, true)).To(pre); }
        fight = new Gain(s, 0, true); fight.To(all); guitarBus = new Gain(s, 1, true); guitarBus.To(fight); drumBus = new Gain(s, 0, true); drumBus.To(fight);
        stepDry = new Gain(s, 1, true); stepDry.To(all); stepWet = new Gain(s, 1, true); stepWet.To(echo); band = new Band(s, noise, all, echo); nextStep = s.Time + .1;
    }
    Tone On(Tone t) { t.Start(s.Time); return t; }
    Echo Hall(double sec)
    {
        int len = (int)(s.Rate * sec); var c = new[] { new float[len], new float[len] };
        foreach (var d in c) { double a = 0, b = 0; for (int i = 0; i < len; i++) { double q = Math.Min(1, i / (s.Rate * .035)), fall = Math.Pow(1 - i / (double)len, 2.75), white = s.Rand() * 2 - 1; a += (white - a) * .24; b += (a - b) * .22; d[i] = (float)(b * q * fall * .65); } }
        return new Echo(s, c[0], c[1]);
    }

    /// <summary>In a deathmatch things happen all over the level; only what is about you, or near enough, counts.</summary>
    public bool Hears(string name, object? d, double far, bool others = false)
    {
        if (w.Match == null) return true; var p = w.Lead.P; V3 at;
        if (d is KillEvent k) return k.Victim == w.Lead || k.By == w.Lead; if (d is LimbEvent l && (l.Victim == w.Lead || l.By == w.Lead)) return true;
        if (name.StartsWith("player:") || name.StartsWith("weapon:") || name.StartsWith("harpoon:") || name.StartsWith("sword:") || name.StartsWith("exec:")) { if (w.Me == w.Lead) return true; if (!others) return false; at = new V3(w.Player.X, w.Player.Y, w.Player.Z); }
        else if ((d as Enemy ?? (d as DieEvent)?.E ?? (d as SeverEvent)?.E) is { } e) at = new V3(e.X, e.Y, e.Z); else return true;
        double dist = M.Hypot(at.X - p.X, at.Z - p.Z); return dist <= far && (dist <= 14 || w.Physics.HasLOS(p.X, p.EyeY, p.Z, at.X, at.Y + 1.4, at.Z));
    }
    /// <summary>A new run: the music calms down and listens to that world.</summary>
    public void Listen(World world)
    {
        w = world; heat = tail = 0; Intensity = .05; cue = Mood.Title; chord = bar = step = 0; var bus = w.Bus;
        void Spike(double v) { heat = Math.Min(.65, heat + v); tail = Math.Max(tail, 4.8); }
        foreach (var (name, v, far) in new[] { ("enemy:alert", .18, 28), ("enemy:roar", .24, 32), ("enemy:charge", .22, 24), ("weapon:fire", .11, 20), ("harpoon:hook", .16, 0), ("enemy:gib", .18, 22), ("enemy:die", .14, 22) }) bus.On(name, d => { if (Hears(name, d, far, name == "weapon:fire")) Spike(v); });
        bus.On("player:sever", d => { if (!Hears("player:sever", d, 0)) return; Spike(.28); Accent(true); }); bus.On("player:eliminated", d => { if (!Hears("player:eliminated", d, 0)) return; Spike(.24); Accent(false); }); bus.On("harpoon:draw", _ => { if (w.Me == w.Lead) heat = Math.Max(heat, .14); });
        bus.On("player:hurt", d => { if (Hears("player:hurt", d, 0)) Spike(Math.Min(.32, .14 + ((HurtEvent)d!).Dmg * .008)); });
        bus.On("harpoon:fling", _ => { Spike(.24); Accent(true); }); bus.On("enemy:splat", d => { if (!Hears("enemy:splat", d, 22)) return; Spike(.22); Accent(true); }); bus.On("exec:start", _ => { Spike(.3); Accent(false); });
        bus.On("pickup:take", _ => { if (Volume <= .01) return; lock (s) { double t = s.Time + .04; int i = 0; foreach (int up in new[] { 0, 7, 12, 15, 19 }) Bell(t + i++ * .14, theme.Root + 12 + up, .16, 3.8); } });
    }
    bool flying;
    /// <summary>Looks at who is hunting you, how close they are and how you are doing.</summary>
    (double Want, bool Combat) Look()
    {
        var p = w.Lead.P; int alert = 0; bool elite = false; double threat = 0, stealth = 0;
        if (w.Match != null && p.Alive && !w.Won) foreach (var s in w.Seats)
        {
            // in a deathmatch the others are what hunts you
            if (s.P == p || !s.P.Alive) continue; double d = M.Hypot(s.P.X - p.X, s.P.Z - p.Z); if (d > 34 || d > 18 && !w.Physics.HasLOS(p.X, p.EyeY, p.Z, s.P.X, s.P.EyeY, s.P.Z)) continue;
            alert++; threat += .36 * (.5 + .9 * Math.Max(.22, 1 - d / 34)); if (d < 18) elite = true;
        }
        else if (p.Alive && !w.Won) foreach (var e in w.Enemies)
        {
            if (!e.Alive || e.Removed) continue; double d = M.Hypot(e.X - p.X, e.Z - p.Z); if (d > 34) continue; bool big = e.Def.Type is "fiend" or "juggernaut" or "warlock" or "knight";
            if (e.Alert || e.Flung || e.Harpooned) { alert++; threat += (big ? .34 : .22) * (.45 + .85 * Math.Max(.18, 1 - d / 30)); if (d < 15 && big) elite = true; } else if (d < 18) stealth += (1 - d / 18) * .22;
        }
        flying = p.Alive && p.WingFlying; double t = Math.Min(.82, threat + Math.Min(.38, stealth)); if (w.Match != null && alert > 0) t = Math.Max(t, .5); if (elite) t += .16; if (p.Alive && p.Health <= 35) t += .14; bool exec = Array.Exists(w.Seats, q => q.Exec != null); if (exec) t += .22; if (Array.Exists(w.Seats, q => q.Hook.Phase is Harpoon.Phases.Pulling or Harpoon.Phases.Aiming)) t = Math.Max(t, .32); if (flying) t += .06; t += heat;
        return (M.Clamp(t, 0, 1), alert > 0 || heat >= .32 || exec);
    }
    static Mood Judge(Mode m, double i, double tail) => m switch { Mode.Title => Mood.Title, Mode.Dead => Mood.Defeat, Mode.Won => Mood.Victory, _ => i >= .78 ? Mood.Frenzy : i >= .48 || tail > 0 && i >= .34 ? Mood.Combat : i >= .2 ? Mood.Stalking : Mood.Exploration };

    /// <summary>Every frame (with the workshop locked). slow = how far time is slowed (0 to 1), scale = how fast time runs.</summary>
    public void Update(double dt, Mode m)
    {
        dt = M.Clamp(dt, 0, .1); mode = m; heat = Math.Max(0, heat - dt * .18); tail = Math.Max(0, tail - dt); double want; flying = false; double now = s.Time; voices.RemoveAll(e => e <= now);
        if (m == Mode.Playing) { (want, bool combat) = Look(); if (combat) tail = Math.Max(tail, 4.2); var t = For(w.Level.RegionAt(w.Lead.P.X, w.Lead.P.Z)); if (t != theme) { theme = t; Harmony(1.4); if (Volume > .02) Bell(now + .08, theme.Root + 24, .16, 4.4); } }
        else want = m == Mode.Paused ? Intensity * .92 : m == Mode.Title ? .1 : .05;
        Intensity = M.Clamp(Intensity + (want - Intensity) * Math.Min(1, dt * (want > Intensity ? 1.85 : .22)), 0, 1); State = Judge(m, Intensity, tail);
        bool noFight = w.Level.IsHeaven, fighting = State is Mood.Combat or Mood.Frenzy && !noFight, paused = m == Mode.Paused;
        double beat = (kind == 'b' || now < bandUntil - 2.5) && hunted ? BandBpm : State == Mood.Title ? theme.Calm - 4 : State is Mood.Victory or Mood.Defeat ? theme.Calm - 8 : theme.Calm + (theme.Fight - theme.Calm) * Intensity; bpm += (beat - bpm) * Math.Min(1, dt * 1.4);
        if (State is Mood.Victory or Mood.Defeat) { if (cue != State) { cue = State; if (Volume > .01) { if (State == Mood.Victory) Cadence(); else Knell(); } } } else cue = Mood.Title;
        // bed: 1 = calm music, 0 = fight music; slides slowly so that the two blend
        double bedWant = kind != 0 ? 0 : 1, gone = double.IsNaN(bedT) ? 0 : M.Clamp(now - bedT, 0, .5); bedT = now; bed += (bedWant - bed) * (1 - Math.Exp(-gone / (bedWant < bed ? FadeIn : FadeOut))); double mix = 1 - bed; stepDry.G.Ease(bed, now, .05); stepWet.G.Ease(bed, now, .05);
        double slow = m == Mode.Playing ? w.Hush.Slow : 0, scale = m == Mode.Playing ? w.Hush.Scale : 1; output.G.Ease(Math.Max(1e-4, Volume * (State switch { Mood.Title => .26, Mood.Defeat => .2, Mood.Victory => .34, _ => .26 + Intensity * .22 }) * (paused ? .42 : 1)), now, .18);
        // the fight track: guitars alone sound muffled, the drums open it right up
        double hunt = 650 + Intensity * 1900, cut = (1150 + Intensity * 4200) * (1 - mix) + (hunt + (9000 - hunt) * drumMix) * mix; if (State == Mood.Title) cut = 1450; if (paused) cut = 540; if (slow > .01) cut *= Math.Pow(640 / Math.Max(640, cut), slow); all.F.Ease(M.Clamp(cut, 240, 8500), now, .14);
        droneCut.F.Ease(155 + Intensity * 260 + (flying ? 70 : 0), now, .35); drone.G.Ease((State == Mood.Defeat ? .18 : .2 + Intensity * .14) * bed + .03 * mix, now, .3);
        choir.G.Ease((State switch { Mood.Title => .18, Mood.Defeat => .14, Mood.Victory => .28, _ => .13 + Intensity * .19 + (flying ? .1 : 0) }) * bed + .02 * mix, now, .45); double vowel = Intensity * 115 + (flying ? 90 : 0); choirLow.F.Ease(theme.Low + vowel * .65, now, .4); choirHigh.F.Ease(theme.High + vowel * 1.4, now, .4);
        bool chased = (State == Mood.Stalking || fighting) && !noFight;
        if (chased && !hunted && !paused)
        {
            hunted = true; bool bandFading = now < bandUntil, trackFading = layersStop > 0; // still fading out from the last hunt: keep the same music
            if (bandFading || !trackFading && (Track == null || Dice() < BandChance)) { kind = lastKind = 'b'; band.Part = State == Mood.Frenzy ? "breakdown" : "groove"; band.PartBar = 0; band.Fade(true, now, FadeIn); bandUntil = double.MaxValue; } else Layers(now);
        }
        else if (!chased && hunted)
        {
            hunted = false; const double fade = FadeOut * 3; if (kind == 'b') { band.Fade(false, now, fade / 3); bandUntil = now + fade; }
            kind = '\0'; if (layers != null && layersStop == 0) { layersStop = now + fade + .05; fight.G.Fade(0, fade); }
        }
        double drumWant = kind != 0 && fighting ? 1 : 0; drumMix += (drumWant - drumMix) * (1 - Math.Exp(-gone / (drumWant > drumMix ? DrumsIn : DrumsOut))); drumBus.G.Ease(drumMix, now, .05); if (lastKind == 'b') band.Drums(drumMix, now);
        if (layersStop > 0 && now >= layersStop) Kill(); if (layers != null) foreach (var l in layers) l.Speed.Ease(m == Mode.Playing ? .75 + .25 * scale : 1, now, .08);
        if (paused || Volume <= .001) { nextStep = now + .08; return; }
        if (nextStep < now - .35) nextStep = now + .05; double len = 60 / Math.Max(36, bpm * (.52 + .48 * scale)) / 4;
        while (nextStep < now + .14) { Step(nextStep, len); nextStep += len; if (++step == 16) { step = 0; bar++; if (bar % (State is Mood.Combat or Mood.Frenzy ? 1 : 2) == 0) { chord = (chord + 1) % theme.Chords.Length; Harmony(.95); } } }
    }
    /// <summary>Johnny's track begins, both layers at exactly the same moment.</summary>
    void Layers(double now)
    {
        if (now < bandUntil) band.Fade(false, now, .05); bandUntil = 0;
        if (layers != null && layersStop > 0) layersStop = 0; else { Kill(); layers = new[] { (Track!.Value.Guitars, guitarBus), (Track.Value.Drums, drumBus) }.Select(q => { var t = new Tape(s, q.Item1, true) { LoopFrom = LoopFrom, LoopTo = LoopTo }; t.To(q.Item2); t.Start(now + .05, LoopFrom); return t; }).ToArray(); }
        fight.G.Fade(1, FadeIn * 3); kind = lastKind = 't';
    }
    void Kill() { if (layers != null) foreach (var l in layers) l.Stop(s.Time); layers = null; layersStop = 0; }
    void Harmony(double glide)
    {
        double now = s.Time; var c = theme.Chords[chord]; double low = Hz(theme.Root + c[0]); droneTones[0].F.Ease(low * .5, now, glide); droneTones[1].F.Ease(low, now, glide); droneTones[2].F.Ease(low, now, glide); droneTones[3].F.Ease(Hz(theme.Root + c[1]), now, glide);
        for (int i = 0; i < 3; i++) choirTones[i].F.Ease(Hz(theme.Root + (State == Mood.Frenzy ? 24 : 12) + c[i + 1]), now, glide);
    }

    static readonly int[] picks = { 0, 1, 3, 4, 5, 7 }, riff = { 0, 0, 1, 0, 3, 0, 4, 1 };
    /// <summary>What the instruments play in one step of a bar.</summary>
    void Step(double t, double len)
    {
        var c = theme.Chords[chord]; int root = theme.Root; var st = State; if (kind == 'b' || t < bandUntil) band.Step(t, len, step, st == Mood.Frenzy, Dice);
        if (kind != 0) { if (bed < .03) return; if (st is Mood.Combat or Mood.Frenzy) st = Mood.Stalking; }
        if (st is Mood.Defeat or Mood.Victory) { if (step == 0 && bar % 4 == 0) Bell(t, root + (st == Mood.Victory ? 28 : 24), .12, 4.6); return; }
        if (st is Mood.Title or Mood.Exploration)
        {
            if (step == 0 && bar % 2 == 0 && Dice() < .72) Bell(t, root + 24 + c[(int)(Dice() * c.Length)] % 12, st == Mood.Title ? .14 : .16, 4.2);
            if (step is 0 or 4 or 6 or 10 or 14 && Dice() < .56) { int deg = theme.Scale[(int)(Dice() * 8)], oct = Dice() < .35 ? 24 : 12; Harp(t, root + oct + deg, .14 + Dice() * .08, len * 7.5); }
            if (step == 0 && bar % 3 == 1) Cello(t, root + c[0], .18, len * 13); return;
        }
        if (st == Mood.Stalking)
        {
            if (step is 0 or 10) Drum(t, step == 0 ? .34 : .22, step == 0 ? 96 : 82); if (step is 6 or 14) Chain(t, .08); if (step is 0 or 8) Cello(t, root + (step == 0 ? c[0] : c[1] - 12), .24, len * 6.5);
            if (step % 2 == 0 && Dice() < .58) Harp(t, root + 24 + theme.Scale[picks[(int)(Dice() * 6)]], .14, len * 4.5); if (step == 0 && bar % 4 == 0) Bell(t, root + 24 + c[0], .14, 3.8); return;
        }
        bool wild = st == Mood.Frenzy; if (step is 0 or 8 || wild && step is 3 or 11 or 14) Drum(t, (step == 0 ? .62 : step == 8 ? .5 : .36) * (wild ? 1.12 : .95), step == 0 ? 112 : step == 8 ? 98 : 88);
        if (step is 4 or 12 || step == 6 && Dice() < .65 || wild && step == 15) Drum(t, step is 4 or 12 ? .44 : .3, 148 + step % 3 * 14); if (step % 2 == 0 || wild && Dice() < .55) Chain(t, step is 4 or 12 ? .2 : .1);
        if (step % 2 == 0 || wild && step is 3 or 7 or 11 or 15) { int d = riff[step / 2]; Cello(t, root + c[0] + (d == 0 ? 0 : theme.Scale[d]), step is 0 or 8 ? .34 : .24, len * (wild ? 1.7 : 2.1)); }
        if (step == 0 || wild && step == 8 && bar % 2 == 1) Brass(t, root + 12 + c[0], wild ? .26 : .2, len * (wild ? 7.5 : 10));
        if ((wild || flying) && step is 0 or 3 or 6 or 10 or 12 && Dice() < .7) Harp(t, root + 24 + theme.Scale[4 + (int)(Dice() * 6)], .16, len * 3.8); if (wild && step == 0 && bar % 2 == 0) Bell(t, root + 24 + c[0], .19, 3.6);
    }

    // ---- the instruments
    bool Voice(double end) { if (voices.Count >= MostVoices) return false; voices.Add(end + .08); return true; }
    void Send(Link n) { n.To(stepDry); n.To(stepWet); }
    Tone Ring(Wave w, double f, double t, double end, double cents = 0) { var o = new Tone(s, w, f, cents); o.Start(t); o.Stop(end); return o; }
    void Harp(double t, double note, double vol, double dur)
    {
        if (!Voice(t + dur)) return; double f = Hz(note); var lp = new Filter(s, Pass.Low, Math.Min(5200, f * 6.5)); lp.F.Set(Math.Min(5200, f * 6.5), t); lp.F.Exp(Math.Max(260, f * 1.4), t + dur * .7);
        var a = new Gain(s); a.G.Set(0, t); a.G.Line(vol, t + .008); a.G.Exp(8e-4, t + dur); a.G.Line(0, t + dur + .02); var b = new Gain(s); b.G.Set(0, t); b.G.Line(vol * .28, t + .004); b.G.Exp(5e-4, t + Math.Min(.45, dur * .35));
        Ring(Wave.Triangle, f, t, t + dur + .03).To(a).To(lp); Ring(Wave.Sine, f * 2, t, t + dur + .03).To(b).To(lp); Send(lp);
    }
    void Bell(double t, double note, double vol, double dur)
    {
        if (!Voice(t + dur)) return; double f = Hz(note); var lp = new Filter(s, Pass.Low, 3400); lp.F.Set(3400, t); lp.F.Exp(680, t + dur);
        foreach (var (ratio, amp, fall) in new[] { (1.0, 1.0, 1.0), (2, .48, .72), (2.756, .3, .5), (4.07, .16, .32) }) { double d = dur * fall; var g = new Gain(s); g.G.Set(0, t); g.G.Line(vol * amp, t + .008); g.G.Exp(5e-4, t + d); g.G.Line(0, t + d + .02); Ring(Wave.Sine, f * ratio, t, t + d + .03).To(g).To(lp); }
        Send(lp);
    }
    void Cello(double t, double note, double vol, double dur)
    {
        if (!Voice(t + dur)) return; double f = Hz(note), end = t + dur + .03; var lp = new Filter(s, Pass.Low, 350, 2.1); lp.F.Set(Math.Max(180, f * 2.1), t); lp.F.Line(Math.Min(1850, f * 5.2), t + Math.Min(.12, dur * .3)); lp.F.Exp(Math.Max(150, f * 1.8), t + dur);
        var g = new Gain(s); g.G.Set(0, t); g.G.Line(vol, t + Math.Min(.075, dur * .25)); g.G.Exp(.001, t + dur); g.G.Line(0, t + dur + .02); Ring(Wave.Saw, f, t, end).To(lp); Ring(Wave.Triangle, f * .5, t, end).To(new Gain(s, .45)).To(lp); Send(lp.To(g));
    }
    void Brass(double t, double note, double vol, double dur)
    {
        if (!Voice(t + dur)) return; double end = t + dur + .035; var lp = new Filter(s, Pass.Low, 240, 1.4); lp.F.Set(240, t); lp.F.Exp(1680, t + Math.Min(.28, dur * .25)); lp.F.Exp(380, t + dur);
        var g = new Gain(s); g.G.Set(0, t); g.G.Line(vol, t + Math.Min(.22, dur * .22)); g.G.Set(vol * .82, t + dur * .65); g.G.Exp(8e-4, t + dur); g.G.Line(0, t + dur + .025);
        Ring(Wave.Saw, Hz(note), t, end).To(lp); Ring(Wave.Saw, Hz(note), t, end, 9).To(lp); Ring(Wave.Saw, Hz(note + 7), t, end, -6).To(lp); Send(lp.To(g));
    }
    void Drum(double t, double vol, double hz)
    {
        const double dur = .42; if (!Voice(t + dur)) return; var o = Ring(Wave.Sine, hz, t, t + dur + .025); o.F.Set(hz, t); o.F.Exp(Math.Max(32, hz * .36), t + .24); var g = new Gain(s); g.G.Set(0, t); g.G.Line(vol, t + .006); g.G.Exp(.001, t + dur); g.G.Line(0, t + dur + .015); Send(o.To(g));
        var n = new Tape(s, noise); n.Start(t, Dice() * 1.2); n.Stop(t + .14); var ng = new Gain(s); ng.G.Set(0, t); ng.G.Line(vol * .34, t + .004); ng.G.Exp(8e-4, t + .11); ng.G.Line(0, t + .125); Send(n.To(new Filter(s, Pass.Band, hz * 4.5, 1.4)).To(ng));
    }
    void Chain(double t, double vol)
    {
        const double dur = .095; if (!Voice(t + dur)) return; var bp = new Filter(s, Pass.Band, 2800 + Dice() * 1400, 4.2); var g = new Gain(s); g.G.Set(0, t); g.G.Line(vol, t + .003); g.G.Exp(8e-4, t + dur); g.G.Line(0, t + dur + .01);
        var n = new Tape(s, noise); n.Start(t, Dice() * 1.4); n.Stop(t + dur + .02); Send(n.To(bp).To(g));
    }
    /// <summary>A short burst for a big moment.</summary>
    void Accent(bool brass)
    {
        if (Volume <= .01 || mode != Mode.Playing) return;
        lock (s)
        {
            double t = s.Time + .02; int low = theme.Chords[chord][0]; if (kind == 'b' && State is Mood.Combat or Mood.Frenzy) { band.Accent(t); return; } if (kind != 0) return;
            if (brass) { Brass(t, theme.Root + 12 + low, .24, 1.35); Drum(t, .55, 108); } else { Bell(t, theme.Root + 24 + low, .22, 3.2); Cello(t, theme.Root + low, .34, 1.6); }
        }
    }
    void Cadence() { double t = s.Time + .06; Brass(t, theme.Root + 12, .28, 3.2); Brass(t + .08, theme.Root + 16, .2, 3.4); int i = 0; foreach (int up in new[] { 0, 7, 12, 16, 19 }) Bell(t + .18 + i++ * .22, theme.Root + 12 + up, .17, 4.6); }
    void Knell() { double t = s.Time + .05; Bell(t, theme.Root + 15, .24, 4.4); Bell(t + 1.15, theme.Root + 13, .22, 4.4); Bell(t + 2.35, theme.Root + 12, .26, 5.5); Cello(t + .1, theme.Root, .26, 3.8); }

    /// <summary>How much fight music plays right now, 0 to 1. The guitars alone do not count.</summary>
    public double FightAmount => M.Clamp(1 - bed, 0, 1) * drumMix;
    /// <summary>The music dips for a moment, so that a hit or a scream is heard: deep under fight music, a little under calm music.</summary>
    public void Duck(double hold = .35)
    {
        double now = s.Time, level = 1 - (.18 + .37 * FightAmount), until = now + hold; if (now >= duckUntil) duckLevel = 1; if (duckUntil > until && duckLevel <= level) return;
        duckLevel = Math.Min(level, duckUntil > now ? duckLevel : 1); duckUntil = Math.Max(duckUntil, until); double v = duck.G.Value; duck.G.Clear(); duck.G.Set(v, now); duck.G.Ease(duckLevel, now, .015); duck.G.Ease(1, duckUntil, .22);
    }
}
