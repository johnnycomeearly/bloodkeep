// Fight music: an instrumental hardcore / metalcore band, synthesized live (no recordings).
// Beatdown-hardcore style: drop-A guitars recorded twice (left + right) through a high-gain amp,
// palm-muted chugs, open power chords, clashing chords and the odd pinch-harmonic squeal, a bass that
// follows the guitars, punchy kick/snare, hats, crash and china. Songs are built from 4-bar sections:
// two-step grooves, gallop chugs, d-beat parts and slow half-time breakdowns (kick hits with every chug).
// MusicDirector calls step() for every 16th note while you are hunted: guitars + bass while stalked, drums join in the fight.

var ROOT = 33; // low A (drop-A tuning), 55 Hz

// One bar of guitar = 16 sixteenth-notes. Each hit: [step, kind, interval above root, length in steps].
// kinds: "m" palm-muted chug, "c" open power chord, "d" clashing chord (root + minor 2nd + tritone), "s" squeal
var RIFFS = {
	// mid-tempo two-step groove
	groove: [
		[[0, "c", 0, 2], [3, "m", 0, 1], [4, "m", 0, 1], [6, "c", 1, 2], [8, "m", 0, 1], [10, "m", 0, 1], [11, "m", 0, 1], [12, "c", 6, 2], [14, "c", 5, 2]],
		[[0, "c", 0, 2], [3, "m", 0, 1], [4, "m", 0, 1], [6, "c", 3, 2], [8, "m", 0, 1], [9, "m", 0, 1], [10, "c", 1, 3], [14, "m", 0, 1], [15, "m", 0, 1]]
	],
	// galloping chugs
	gallop: [
		[[0, "m", 0, 1], [1, "m", 0, 1], [2, "m", 0, 1], [4, "c", 0, 2], [7, "m", 0, 1], [8, "m", 0, 1], [9, "m", 0, 1], [10, "m", 0, 1], [12, "c", 3, 2], [14, "c", 1, 2]],
		[[0, "m", 0, 1], [1, "m", 0, 1], [2, "m", 0, 1], [4, "c", 0, 2], [7, "m", 0, 1], [8, "m", 0, 1], [9, "m", 0, 1], [10, "m", 0, 1], [12, "c", 6, 2], [14, "c", 7, 2]]
	],
	// fast d-beat: driving 8th-note chugs with chord changes
	dbeat: [
		[[0, "c", 0, 2], [2, "m", 0, 1], [4, "m", 0, 1], [6, "m", 0, 1], [8, "c", 8, 2], [10, "m", 0, 1], [12, "c", 7, 2], [14, "m", 0, 1]],
		[[0, "c", 0, 2], [2, "m", 0, 1], [4, "m", 0, 1], [6, "m", 0, 1], [8, "c", 5, 2], [10, "c", 6, 2], [12, "c", 1, 4]]
	],
	// slow half-time breakdown: big hits, room to breathe, clashing chords
	breakdown: [
		[[0, "c", 0, 3], [3, "m", 0, 1], [6, "d", 1, 3], [10, "m", 0, 1], [11, "m", 0, 1], [12, "c", 6, 4]],
		[[0, "c", 0, 2], [2, "m", 0, 1], [4, "m", 0, 1], [5, "m", 0, 1], [8, "d", 6, 4], [12, "m", 0, 1], [13, "m", 0, 1], [14, "m", 0, 1], [15, "m", 0, 1]],
		[[0, "d", 0, 4], [0, "s", 0, 4], [6, "m", 0, 1], [7, "m", 0, 1], [8, "c", 1, 2], [11, "m", 0, 1], [12, "c", 0, 4]],
		[[0, "c", 0, 2], [3, "m", 0, 1], [4, "m", 0, 1], [6, "c", 1, 2], [9, "m", 0, 1], [10, "m", 0, 1], [12, "d", 6, 2], [14, "d", 7, 2]]
	]
};

function midiHz(m) {
	return 440 * Math.pow(2, (m - 69) / 12);
}

var HardcoreBand = class {
	constructor(ctx, out, reverbSend, noiseBuf) {
		this.ctx = ctx;
		this.noiseBuf = noiseBuf;
		this.nodes = [];
		const keep = (n) => (this.nodes.push(n), n);
		// the band's own bus (so it can fade in/out as a whole)
		this.bus = keep(ctx.createGain());
		this.bus.gain.value = 0;
		this.bus.connect(out);
		const send = keep(ctx.createGain());
		send.gain.value = .12; // fairly dry, like a real hardcore record
		this.bus.connect(send);
		send.connect(reverbSend);
		// high-gain amp curve (hard clipping with a soft knee)
		const curve = new Float32Array(2048);
		for (let i = 0; i < 2048; i++) {
			const x = i / 1023.5 - 1;
			curve[i] = Math.tanh(x * 3) * .9 + Math.sign(x) * Math.min(1, Math.abs(x) * 4) * .1;
		}
		// two guitar tracks (left / right), each through its own amp + speaker cabinet
		this.amps = [-.75, .75].map((pan) => {
			const input = keep(ctx.createGain());
			const hp = keep(ctx.createBiquadFilter());
			hp.type = "highpass";
			hp.frequency.value = 70;
			const drive = keep(ctx.createGain());
			drive.gain.value = 22;
			const ws = keep(ctx.createWaveShaper());
			ws.curve = curve;
			ws.oversample = "4x";
			const tight = keep(ctx.createBiquadFilter()); // tight low end after the distortion
			tight.type = "highpass";
			tight.frequency.value = 90;
			const scoop = keep(ctx.createBiquadFilter());
			scoop.type = "peaking";
			scoop.frequency.value = 650;
			scoop.Q.value = .9;
			scoop.gain.value = -4;
			const chunk = keep(ctx.createBiquadFilter());
			chunk.type = "peaking";
			chunk.frequency.value = 140;
			chunk.Q.value = 1.1;
			chunk.gain.value = 2;
			const presence = keep(ctx.createBiquadFilter());
			presence.type = "peaking";
			presence.frequency.value = 2400;
			presence.Q.value = 1.2;
			presence.gain.value = 6;
			const cab1 = keep(ctx.createBiquadFilter()); // speaker cabinet roll-off
			cab1.type = "lowpass";
			cab1.frequency.value = 5200;
			cab1.Q.value = .8;
			const cab2 = keep(ctx.createBiquadFilter());
			cab2.type = "lowpass";
			cab2.frequency.value = 7500;
			const level = keep(ctx.createGain());
			level.gain.value = .3;
			const panner = keep(ctx.createStereoPanner());
			panner.pan.value = pan;
			input.connect(hp);
			hp.connect(drive);
			drive.connect(ws);
			ws.connect(tight);
			tight.connect(chunk);
			chunk.connect(scoop);
			scoop.connect(presence);
			presence.connect(cab1);
			cab1.connect(cab2);
			cab2.connect(level);
			level.connect(panner);
			panner.connect(this.bus);
			return input;
		});
		// bass: a little grit, centred
		this.bassIn = keep(ctx.createGain());
		const bassDrive = keep(ctx.createWaveShaper());
		const bc = new Float32Array(1024);
		for (let i = 0; i < 1024; i++) bc[i] = Math.tanh((i / 511.5 - 1) * 1.8);
		bassDrive.curve = bc;
		const bassLp = keep(ctx.createBiquadFilter());
		bassLp.type = "lowpass";
		bassLp.frequency.value = 900;
		const bassLevel = keep(ctx.createGain());
		bassLevel.gain.value = .18;
		this.bassIn.connect(bassDrive);
		bassDrive.connect(bassLp);
		bassLp.connect(bassLevel);
		bassLevel.connect(this.bus);
		// drums: a bus with a touch of compression for punch
		this.drums = keep(ctx.createDynamicsCompressor());
		this.drums.threshold.value = -14;
		this.drums.ratio.value = 4;
		this.drums.attack.value = .004;
		this.drums.release.value = .12;
		const drumLevel = keep(ctx.createGain());
		drumLevel.gain.value = .85;
		this.drums.connect(drumLevel);
		// drum layer: silent while you are only being stalked (guitars + bass alone), in when the fight starts
		this.drumBus = keep(ctx.createGain());
		this.drumBus.gain.value = 0;
		drumLevel.connect(this.drumBus);
		this.drumBus.connect(this.bus);
		this.section = "groove";
		this.sectionBar = 0;
		this.sectionCount = 0;
		this.active = false;
	}
	/** Fade the band in or out (fights start / end). */
	setActive(on, t, ease = on ? 1 : 1.6) {
		this.active = on;
		const v = this.bus.gain.value;
		if (this.bus.gain.cancelAndHoldAtTime) this.bus.gain.cancelAndHoldAtTime(t);
		else this.bus.gain.cancelScheduledValues(t);
		this.bus.gain.setValueAtTime(v, t);
		this.bus.gain.setTargetAtTime(on ? 1 : 0, t, ease);
	}
	/** How loud the drums are (0 = guitars and bass only, 1 = full band). */
	setDrums(level, t) {
		this.drumBus.gain.setTargetAtTime(level, t, .05);
	}
	/** The moment a fight kicks in: crash + a big open chord, and a fresh song section. */
	kickIn(t, frenzy) {
		this.section = frenzy ? "breakdown" : "groove";
		this.sectionBar = 0;
		this._crash(t, .5, false);
		this._kick(t, .9);
		this._guitar(t, "c", 0, .55);
		this._bass(t, 0, .55);
	}
	/** A big moment during a fight (enemy splatted, finisher...): china hit + clashing chord. */
	accent(t) {
		this._crash(t, .45, true);
		this._kick(t, .8);
		this._guitar(t, "d", 0, .3);
	}
	/** Pick the next 4-bar section: breakdowns take over when the fight is at its most intense. */
	_nextSection(frenzy, rand) {
		const r = rand();
		if (frenzy) this.section = r < .6 ? "breakdown" : r < .8 ? "gallop" : "groove";
		else this.section = this.section === "breakdown" ? "groove" : r < .4 ? "groove" : r < .65 ? "gallop" : r < .85 ? "dbeat" : "breakdown";
		this.sectionCount++;
	}
	/** Called for every 16th note while fighting. */
	step(t, stepDur, step, frenzy, rand) {
		if (step === 0) {
			if (this.sectionBar >= 4) {
				this.sectionBar = 0;
				this._nextSection(frenzy, rand);
				this._crash(t, .42, this.section === "breakdown");
			}
		}
		const sec = this.section;
		const bars = RIFFS[sec];
		const bar = bars[this.sectionBar % bars.length];
		const lastBar = this.sectionBar === 3;
		// guitars + bass
		for (const [s, kind, iv, len] of bar) {
			if (s !== step) continue;
			const vel = kind === "m" ? .8 + rand() * .15 : 1;
			this._guitar(t, kind, iv, stepDur * len, vel);
			if (kind !== "s") this._bass(t, iv, stepDur * len, vel);
			if (sec === "breakdown" && kind !== "s") this._kick(t, .85); // kick in unison with every breakdown hit
		}
		// drums
		if (sec === "breakdown") {
			if (step === 8) this._snare(t, 1);
			if (step % 4 === 0) this._hat(t, .5, step === 0 || step === 8);
			if (step === 0 && this.sectionBar % 2 === 0) this._crash(t, .32, true);
		} else if (sec === "dbeat") {
			if (step === 0 || step === 6 || step === 8 || step === 10) this._kick(t, .9);
			if (step === 4 || step === 12) this._snare(t, 1);
			if (step % 2 === 0) this._hat(t, step % 4 === 0 ? .55 : .35, false);
		} else {
			// two-step / gallop beat
			const kicks = sec === "gallop" ? [0, 1, 2, 7, 8, 9, 10] : [0, 3, 8, 10, 11];
			if (kicks.includes(step)) this._kick(t, step === 0 || step === 8 ? 1 : .75);
			if (step === 4 || step === 12) this._snare(t, 1);
			if (step % 2 === 0) this._hat(t, step % 4 === 0 ? .55 : .3, step === 14 && sec === "groove");
		}
		// drum fill into the next section
		if (lastBar && step >= 12) this._snare(t, .55 + (step - 12) * .15);
		if (step === 15) this.sectionBar++;
	}
	_env(g, t, peak, dur, attack = .003) {
		g.gain.setValueAtTime(0, t);
		g.gain.linearRampToValueAtTime(peak, t + attack);
		g.gain.exponentialRampToValueAtTime(.001, t + dur);
		g.gain.linearRampToValueAtTime(0, t + dur + .02);
	}
	_done(src, list) {
		src.onended = () => {
			for (const n of list) try {
				n.disconnect();
			} catch {}
		};
	}
	_guitar(t, kind, iv, dur, vel = 1) {
		const ctx = this.ctx;
		const muted = kind === "m";
		const f = midiHz(ROOT + iv);
		// note pitches: root + fifth + octave for chords; root + minor 2nd + tritone for clashing chords
		const notes = kind === "s" ? [midiHz(ROOT + 36 + iv + 7)] : kind === "d" ? [f, f * Math.pow(2, 1 / 12), f * Math.pow(2, 6 / 12)] : muted ? [f, f * 1.4983] : [f, f * 1.4983, f * 2];
		const len = muted ? Math.min(dur, .13) : Math.max(dur, .18);
		this.amps.forEach((amp, side) => {
			const t0 = t + side * .006; // the two takes are never perfectly together
			const g = ctx.createGain();
			const lp = ctx.createBiquadFilter();
			lp.type = "lowpass";
			lp.frequency.value = muted ? 900 : kind === "s" ? 6000 : 3800;
			lp.Q.value = muted ? 2.2 : .7;
			const peak = (muted ? .55 : kind === "s" ? .35 : .5) * vel;
			this._env(g, t0, peak, len + (muted ? .02 : .12), muted ? .002 : .004);
			const list = [g, lp];
			let first = null;
			for (const nf of notes) {
				const o = ctx.createOscillator();
				o.type = kind === "s" ? "square" : "sawtooth";
				o.frequency.setValueAtTime(nf, t0);
				o.detune.value = (side ? 7 : -7) + (Math.random() - .5) * 6;
				if (kind === "s") {
					// pinch-harmonic squeal: bend up, then wide vibrato
					o.frequency.linearRampToValueAtTime(nf * 1.06, t0 + .12);
					const vib = ctx.createOscillator();
					vib.frequency.value = 6.5;
					const vg = ctx.createGain();
					vg.gain.value = nf * .025;
					vib.connect(vg);
					vg.connect(o.frequency);
					vib.start(t0 + .15);
					vib.stop(t0 + len + .2);
					list.push(vib, vg);
				} else if (!muted && dur > .3) {
					// open chords sag a hair in pitch as they ring, like heavy strings
					o.frequency.linearRampToValueAtTime(nf * .996, t0 + len);
				}
				o.connect(lp);
				o.start(t0);
				o.stop(t0 + len + .2);
				list.push(o);
				first ||= o;
			}
			lp.connect(g);
			g.connect(amp);
			this._done(first, list);
		});
	}
	_bass(t, iv, dur, vel = 1) {
		const ctx = this.ctx;
		const f = midiHz(ROOT - 12 + iv);
		const len = Math.max(.1, Math.min(dur, .6));
		const o = ctx.createOscillator();
		o.type = "sawtooth";
		o.frequency.value = f;
		const s = ctx.createOscillator();
		s.type = "sine";
		s.frequency.value = f;
		const g = ctx.createGain();
		this._env(g, t, .55 * vel, len + .05, .004);
		o.connect(g);
		s.connect(g);
		g.connect(this.bassIn);
		o.start(t);
		s.start(t);
		o.stop(t + len + .1);
		s.stop(t + len + .1);
		this._done(o, [o, s, g]);
	}
	_kick(t, vel) {
		const ctx = this.ctx;
		const o = ctx.createOscillator();
		o.type = "sine";
		o.frequency.setValueAtTime(165, t);
		o.frequency.exponentialRampToValueAtTime(46, t + .07);
		const g = ctx.createGain();
		this._env(g, t, .85 * vel, .3, .002);
		// beater click
		const n = ctx.createBufferSource();
		n.buffer = this.noiseBuf;
		const hp = ctx.createBiquadFilter();
		hp.type = "highpass";
		hp.frequency.value = 2500;
		const ng = ctx.createGain();
		this._env(ng, t, .35 * vel, .012, .001);
		o.connect(g);
		g.connect(this.drums);
		n.connect(hp);
		hp.connect(ng);
		ng.connect(this.drums);
		o.start(t);
		o.stop(t + .36);
		n.start(t, Math.random() * 1.5);
		n.stop(t + .03);
		this._done(o, [o, g, n, hp, ng]);
	}
	_snare(t, vel) {
		const ctx = this.ctx;
		const o = ctx.createOscillator();
		o.type = "triangle";
		o.frequency.setValueAtTime(220, t);
		o.frequency.exponentialRampToValueAtTime(170, t + .05);
		const og = ctx.createGain();
		this._env(og, t, .55 * vel, .1, .001);
		const n = ctx.createBufferSource();
		n.buffer = this.noiseBuf;
		const bp = ctx.createBiquadFilter();
		bp.type = "highpass";
		bp.frequency.value = 1100;
		const pk = ctx.createBiquadFilter();
		pk.type = "peaking";
		pk.frequency.value = 3800;
		pk.gain.value = 5;
		const ng = ctx.createGain();
		this._env(ng, t, .75 * vel, .2, .001);
		o.connect(og);
		og.connect(this.drums);
		n.connect(bp);
		bp.connect(pk);
		pk.connect(ng);
		ng.connect(this.drums);
		o.start(t);
		o.stop(t + .14);
		n.start(t, Math.random() * 1.5);
		n.stop(t + .24);
		this._done(n, [o, og, n, bp, pk, ng]);
	}
	_hat(t, vel, open) {
		const ctx = this.ctx;
		const n = ctx.createBufferSource();
		n.buffer = this.noiseBuf;
		const hp = ctx.createBiquadFilter();
		hp.type = "highpass";
		hp.frequency.value = 7500;
		const g = ctx.createGain();
		const dur = open ? .16 : .035;
		this._env(g, t, .22 * vel, dur, .001);
		n.connect(hp);
		hp.connect(g);
		g.connect(this.drums);
		n.start(t, Math.random() * 1.5);
		n.stop(t + dur + .03);
		this._done(n, [n, hp, g]);
	}
	/** Crash cymbal, or a trashy china (extra clangy metal tones) when china = true. */
	_crash(t, vel, china) {
		const ctx = this.ctx;
		const dur = china ? .9 : 1.6;
		const n = ctx.createBufferSource();
		n.buffer = this.noiseBuf;
		n.loop = true;
		const hp = ctx.createBiquadFilter();
		hp.type = "highpass";
		hp.frequency.value = china ? 2600 : 4200;
		const g = ctx.createGain();
		this._env(g, t, .32 * vel, dur, .002);
		n.connect(hp);
		hp.connect(g);
		g.connect(this.drums);
		const list = [n, hp, g];
		if (china) {
			const mg = ctx.createGain();
			this._env(mg, t, .07 * vel, dur * .7, .002);
			const mhp = ctx.createBiquadFilter();
			mhp.type = "highpass";
			mhp.frequency.value = 1800;
			for (const hz of [587, 845, 1270, 1913]) {
				const o = ctx.createOscillator();
				o.type = "square";
				o.frequency.value = hz;
				o.connect(mhp);
				o.start(t);
				o.stop(t + dur);
				list.push(o);
			}
			mhp.connect(mg);
			mg.connect(this.drums);
			list.push(mhp, mg);
		}
		n.start(t, Math.random() * 1.5);
		n.stop(t + dur + .05);
		this._done(n, list);
	}
	dispose() {
		for (const n of this.nodes) try {
			n.disconnect();
		} catch {}
		this.nodes.length = 0;
	}
};

export { HardcoreBand };
