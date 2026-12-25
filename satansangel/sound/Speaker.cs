using System;
using System.Threading;
using Godot;
namespace Bloodkeep;

/// <summary>Sends the sound workshop's output to the real loudspeakers, from its own thread so that a slow frame never makes it stutter.</summary>
public sealed partial class Speaker : Node
{
    public readonly Sounds Sounds; readonly Synth synth; volatile bool stop; Thread? thread, loader; AudioStreamPlayer? player;
    /// <summary>How long the sound runs ahead of what you hear, in seconds: short = quick, long = safe.</summary>
    const double Lead = .05;
    public Speaker() { synth = new Synth((int)AudioServer.GetMixRate()); Sounds = new Sounds(synth); }
    public override void _Ready()
    {
        loader = new Thread(() => { try { Load(Sounds, () => stop); } catch (Exception e) { if (!stop) GD.PushError("Sounds could not be read: " + e); } }) { IsBackground = true, Priority = ThreadPriority.BelowNormal }; loader.Start();
        if (AudioServer.GetDriverName() == "Dummy") return; // no loudspeakers (tests)
        player = new AudioStreamPlayer { Stream = new AudioStreamGenerator { MixRateMode = AudioStreamGenerator.AudioStreamGeneratorMixRate.Output, BufferLength = .1f }, ProcessMode = ProcessModeEnum.Always }; AddChild(player); player.Play();
        var to = (AudioStreamGeneratorPlayback)player.GetStreamPlayback(); int room = to.GetFramesAvailable(), full = (int)(Math.Max(.02, Lead) * synth.Rate); thread = new Thread(() => Run(to, room, Math.Min(full, room - 2 * Synth.Block))) { IsBackground = true, Priority = ThreadPriority.AboveNormal }; thread.Start();
    }
    public override string ToString() => player == null ? "no loudspeakers" : $"at {synth.Rate} Hz, made {synth.Time:F2} s, ran dry {((AudioStreamGeneratorPlayback)player.GetStreamPlayback()).GetSkips()} times; {Sounds.State}";
    void Run(AudioStreamGeneratorPlayback to, int room, int full)
    {
        var made = new float[Synth.Block * 2]; var push = new Vector2[Synth.Block];
        while (!stop)
        {
            while (!stop && room - to.GetFramesAvailable() < full) { lock (synth) synth.Render(made, 0); for (int i = 0; i < push.Length; i++) push[i] = new Vector2(made[i * 2], made[i * 2 + 1]); to.PushBuffer(push); }
            Thread.Sleep(3);
        }
    }
    /// <summary>Closing the game: both threads must be done before Godot takes itself apart, or it crashes.</summary>
    public override void _ExitTree() { stop = true; thread?.Join(500); loader?.Join(3000); }

    /// <summary>Unpacks all recordings (the small ones first; a sound that is not ready yet just stays silent).</summary>
    public static void Load(Sounds to, Func<bool> stop)
    {
        const string dir = "res://assets/sound/"; var names = ResourceLoader.ListDirectory(dir); Array.Sort(names, (a, b) => a.StartsWith("fight").CompareTo(b.StartsWith("fight"))); int rate = to.S.Rate;
        foreach (var file in names)
        {
            if (stop()) return; if (!file.EndsWith(".mp3")) continue; var c = Unpack(GD.Load<AudioStreamMP3>(dir + file), rate, stop); if (stop()) return; string key = file[..^4]; lock (to.S) to.Clips[key] = c;
        }
        lock (to.S) to.Music.Track = (to.Clips["fight_guitars"], to.Clips["fight_drums"]);
    }
    static Clip Unpack(AudioStreamMP3 mp3, int rate, Func<bool> stop)
    {
        int n = (int)(mp3.GetLength() * rate); var l = new float[n]; var r = new float[n]; var play = mp3.InstantiatePlayback(); play.Start(); bool same = true;
        for (int at = 0; at < n && !stop();) { var part = play.MixAudio(1, Math.Min(4096, n - at)); if (part.Length == 0) break; foreach (var v in part) { l[at] = v.X; r[at++] = v.Y; if (v.X != v.Y) same = false; } }
        return new Clip { L = l, R = same ? l : r, Rate = rate };
    }
}
