import { AudioContext } from "three";
import { loadSettingsSync, saveSettings } from "../game/settings.js";
import { MusicDirector } from "./MusicDirector.js";
import { SFX_URLS, decodeSfxAsset } from "./sfxAssets.js";
// src/audio/SoundEngine.ts
var MAX_ACTIVE_VOICES = 28;
var SCHEDULE_LOOKAHEAD = .005;
/**
 * Each enemy's own voice for the growl/grunt it makes when it ATTACKS and the cry it makes when HURT.
 * Built live (no recordings), so every type sounds different:
 *   f      = throat pitch (Hz)            form = mouth shape (3 resonances, Hz)   q = how sharp the mouth shape is
 *   grit   = throat distortion            rasp / raspDepth = growl flutter speed (Hz) / strength (0..1)
 *   sub    = extra low rumble (0..1)      noise = breath/hiss (0..1)               lp = muffling (Hz)
 *   dur    = growl length (s)             painPitch / painDur = how much higher / long the hurt cry is
 *   gain / painGain = loudness trim so every voice sits at the same level
 *   layer / painLayer = a recorded monster sound mixed quietly underneath, per type
 */
var ENEMY_VOICES = {
	// crypt ghoul: wet, gurgling hiss
	ghoul: { f: 150, form: [520, 1150, 2600], q: 6, grit: 2.2, rasp: 38, raspDepth: .75, sub: 0, noise: .45, lp: 4200, dur: .42, painPitch: 1.5, painDur: .26,
		layer: { key: "monster_growl", rate: 1.12, vol: .32 }, painLayer: { key: "monster_pain", rate: 1.1, vol: .3 } },
	// knight: rotting soldier grunting inside a helmet (muffled, human-like "HUH!")
	knight: { f: 98, form: [420, 820, 2300], q: 4, grit: 1.4, rasp: 22, raspDepth: .3, sub: .25, noise: .18, lp: 1900, dur: .3, painPitch: 1.35, painDur: .24,
		painLayer: { key: "monster_pain", rate: .9, vol: .22, lowpass: 1600 } },
	// demon archer: thin, hissing snarl
	archer: { f: 185, form: [720, 1750, 3100], q: 7, grit: 2, rasp: 52, raspDepth: .55, sub: 0, noise: .6, lp: 6000, dur: .34, painPitch: 1.55, painDur: .22,
		layer: { key: "monster_screech", rate: 1.3, vol: .18 } },
	// fiend: big deep bellow
	fiend: { f: 60, form: [360, 720, 1800], q: 5, grit: 3, rasp: 26, raspDepth: .8, sub: .8, noise: .25, lp: 3000, dur: .6, painPitch: 1.4, painDur: .34,
		layer: { key: "monster_roar", rate: .72, vol: .3, dur: .7 }, painLayer: { key: "monster_pain", rate: .7, vol: .3 } },
	// bone stalker: dry clicking rattle-hiss
	stalker: { f: 270, form: [950, 2400, 3900], q: 8, grit: 2.6, rasp: 72, raspDepth: .95, sub: 0, noise: .7, lp: 7000, dur: .36, painPitch: 1.3, painDur: .22 },
	// pyre warlock: low guttural chant-grunt
	warlock: { f: 84, form: [460, 880, 2500], q: 9, grit: 1.6, rasp: 30, raspDepth: .35, sub: .4, noise: .15, lp: 3200, dur: .5, painPitch: 1.45, painDur: .3,
		layer: { key: "monster_growl", rate: .62, vol: .22 }, painLayer: { key: "monster_pain", rate: .82, vol: .22 } },
	// juggernaut: huge, slow rumbling growl
	juggernaut: { f: 44, form: [300, 620, 1500], q: 5, grit: 3.2, rasp: 18, raspDepth: .9, sub: 1, noise: .2, lp: 2200, dur: .7, painPitch: 1.5, painDur: .38,
		layer: { key: "monster_roar", rate: .56, vol: .32, dur: .8 }, painLayer: { key: "monster_pain", rate: .58, vol: .3 } },
	// gargoyle: stony shriek-growl
	gargoyle: { f: 215, form: [820, 1550, 2900], q: 6, grit: 2.4, rasp: 44, raspDepth: .6, sub: 0, noise: .4, lp: 5200, dur: .4, painPitch: 1.45, painDur: .26,
		layer: { key: "monster_screech", rate: .92, vol: .24 }, painLayer: { key: "monster_screech", rate: 1.3, vol: .2, dur: .3 } },
	// wolf: snarl when biting, high yelp when hurt
	wolf: { f: 125, form: [620, 1350, 2700], q: 6, grit: 2.4, rasp: 58, raspDepth: .85, sub: .1, noise: .55, lp: 5200, dur: .38, painPitch: 3.6, painDur: .3, painRasp: .15, painGain: .42,
		layer: { key: "monster_growl", rate: .82, vol: .3 } },
	// owl: harsh screech when striking, squawk when hurt
	owl: { f: 460, form: [1250, 2700, 4100], q: 7, grit: 1.8, rasp: 0, raspDepth: 0, sub: 0, noise: .65, lp: 8000, dur: .34, painPitch: 1.35, painDur: .2, gain: .6,
		layer: { key: "monster_screech", rate: 1.6, vol: .22 } },
	// sasquatch: big ape "HUH!" grunt
	sasquatch: { f: 76, form: [390, 960, 2300], q: 5, grit: 2.2, rasp: 24, raspDepth: .5, sub: .6, noise: .3, lp: 3000, dur: .44, painPitch: 1.55, painDur: .3,
		layer: { key: "monster_growl", rate: .6, vol: .26 }, painLayer: { key: "monster_pain", rate: .66, vol: .26 } }
};
/**
 * The player's own pain grunts (a man's voice), one picked at random each time he is hit, never the same twice in a row.
 * Same voice builder as the enemies: f = voice pitch, form = mouth shape (the vowel), o = length / pitch movement / loudness.
 * big = only for hard hits (15+ damage); breath = a short exhale after the grunt.
 */
var PLAYER_GRUNTS = [
	// "UGH!" short and punchy
	{ v: { f: 118, form: [640, 1190, 2390], q: 5, grit: 1.3, rasp: 32, raspDepth: .18, sub: .15, noise: .12, lp: 3400 }, o: { dur: .2, contour: [1.1, 1.25, .78], peakAt: .18, attack: .006, hold: .3 } },
	// "OOF" winded, breathy drop
	{ v: { f: 108, form: [450, 800, 2830], q: 4, grit: 1.1, rasp: 0, raspDepth: 0, sub: .1, noise: .35, lp: 2800 }, o: { dur: .24, contour: [1.2, 1.15, .7], peakAt: .08, attack: .005, hold: .2 }, breath: .3 },
	// "HNNGH" teeth-gritted, through the nose
	{ v: { f: 128, form: [280, 2100, 2700], q: 6, grit: 1.5, rasp: 28, raspDepth: .3, sub: .1, noise: .1, lp: 2200 }, o: { dur: .3, contour: [.95, 1.1, .9], peakAt: .5, attack: .03, hold: .6 } },
	// "GAH!" sharp, open mouth
	{ v: { f: 132, form: [760, 1150, 2500], q: 5, grit: 1.4, rasp: 36, raspDepth: .2, sub: .1, noise: .15, lp: 4000 }, o: { dur: .2, contour: [1.15, 1.35, .85], peakAt: .2, attack: .006, hold: .3 } },
	// "UNH" low, chesty
	{ v: { f: 96, form: [560, 1000, 2300], q: 5, grit: 1.3, rasp: 24, raspDepth: .22, sub: .3, noise: .12, lp: 2600 }, o: { dur: .18, contour: [1.05, 1.1, .75], peakAt: .2, attack: .006, hold: .3 } },
	// "EHH!" tight, higher
	{ v: { f: 145, form: [530, 1840, 2480], q: 6, grit: 1.3, rasp: 34, raspDepth: .15, sub: 0, noise: .12, lp: 4200 }, o: { dur: .19, contour: [1.1, 1.3, .8], peakAt: .22, attack: .006, hold: .3 } },
	// "AARGH" hard hit, longer and raspy
	{ big: true, v: { f: 112, form: [700, 1100, 2450], q: 5, grit: 1.8, rasp: 30, raspDepth: .45, sub: .2, noise: .2, lp: 3600 }, o: { dur: .5, contour: [1, 1.3, .7], peakAt: .3, attack: .015, hold: .55 }, breath: .25 },
	// "URRGH" hard hit, through gritted teeth
	{ big: true, v: { f: 104, form: [500, 1350, 2400], q: 5, grit: 1.7, rasp: 26, raspDepth: .5, sub: .25, noise: .18, lp: 3000 }, o: { dur: .45, contour: [.95, 1.2, .72], peakAt: .4, attack: .02, hold: .6 } }
];
// quick strikes get a short bark; big swings / charges get a longer, deeper effort growl
var QUICK_ATTACKS = new Set(["claw", "bite", "peck", "snap", "rake", "sword", "combo", "shoot", "buffet", "blink", "cast", "spit"]);
var SoundEngine = class {
	constructor(world) {
		this.ctx = null;
		this.enabled = true;
		this.muted = false;
		this.musicVolume = .75;
		this.master = null;
		this.dry = null;
		this.slowMoFilter = null;
		this.verb = null;
		this.noiseBuf = null;
		this.shaper = null;
		this.samples = /* @__PURE__ */ new Map();
		this.loadingSamples = false;
		this.limits = /* @__PURE__ */ new Map();
		this.activeVoices = 0;
		this.cleanupTimers = /* @__PURE__ */ new Set();
		this.listenerAcc = 0;
		this.lastLx = NaN;
		this.lastLy = NaN;
		this.lastLz = NaN;
		this.lastFx = NaN;
		this.lastFz = NaN;
		this.stepIdx = 0;
		this.shotBag = [];
		this.lastShotKey = null;
		this.pumpFlip = 0;
		this.drip = 2;
		this.heart = 0;
		this.unsubs = [];
		this.world = world;
		const saved = loadSettingsSync();
		this.muted = saved.muted;
		this.musicVolume = saved.musicVolume;
		this.music = new MusicDirector(world, this.musicVolume);
		this._bind();
	}
	setMuted(muted, persist = true) {
		this.muted = muted;
		if (persist) saveSettings({ muted });
		if (this.master && this.ctx) {
			const now = this.ctx.currentTime;
			this.master.gain.cancelScheduledValues(now);
			this.master.gain.setTargetAtTime(muted ? 0 : .78, now, .025);
		}
	}
	setMusicVolume(vol, persist = true) {
		const clamped = Math.max(0, Math.min(1, Math.round(vol * 20) / 20));
		this.musicVolume = clamped;
		this.music.setVolume(clamped);
		if (persist) saveSettings({ musicVolume: clamped });
		return clamped;
	}
	toggleMute() {
		this.setMuted(!this.muted);
		return this.muted;
	}
	resume() {
		if (!this.ctx) this._init();
		if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
	}
	suspend() {
		this.ctx?.suspend().catch(() => {});
	}
	dispose() {
		for (const off of this.unsubs) off();
		this.unsubs.length = 0;
		this.music.dispose();
		for (const id of this.cleanupTimers) window.clearTimeout(id);
		this.cleanupTimers.clear();
		this.samples.clear();
		this.fireVoices?.clear();
		this.torchVoices?.clear();
		this.crackleBuf = null;
		this.activeVoices = 0;
		if (this.ctx && this.ctx.state !== "closed") this.ctx.close().catch(() => {});
		this.ctx = null;
	}
	_init() {
		const AudioCtx = window.AudioContext || window.webkitAudioContext;
		if (!AudioCtx) {
			this.enabled = false;
			return;
		}
		const ctx = this.ctx = new AudioCtx({ latencyHint: "playback" });
		if (ctx.listener.upX) {
			ctx.listener.upX.setValueAtTime(0, ctx.currentTime);
			ctx.listener.upY.setValueAtTime(1, ctx.currentTime);
			ctx.listener.upZ.setValueAtTime(0, ctx.currentTime);
		}
		const master = this.master = ctx.createGain();
		master.gain.value = this.muted ? 0 : .78;
		const comp = ctx.createDynamicsCompressor();
		comp.threshold.value = -16;
		comp.knee.value = 18;
		comp.ratio.value = 10;
		comp.attack.value = .002;
		comp.release.value = .14;
		const limCurve = new Float32Array(/* @__PURE__ */ new ArrayBuffer(8192));
		for (let i = 0; i < 2048; i++) {
			const x = i / 1023.5 - 1;
			limCurve[i] = Math.tanh(x * 1.15) * .94;
		}
		const limiter = ctx.createWaveShaper();
		limiter.curve = limCurve;
		limiter.oversample = "2x";
		master.connect(comp);
		comp.connect(limiter);
		limiter.connect(ctx.destination);
		this.dry = ctx.createGain();
		this.slowMoFilter = ctx.createBiquadFilter();
		this.slowMoFilter.type = "lowpass";
		this.slowMoFilter.frequency.value = 2e4;
		this.slowMoFilter.Q.value = .7;
		this.dry.connect(this.slowMoFilter);
		this.slowMoFilter.connect(master);
		const irLen = Math.floor(ctx.sampleRate * 1.15);
		const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
		for (let ch = 0; ch < 2; ch++) {
			const data = ir.getChannelData(ch);
			let lp = 0;
			for (let i = 0; i < irLen; i++) {
				const t = i / irLen;
				const env = Math.min(1, i / (ctx.sampleRate * .012)) * Math.pow(1 - t, 3.6);
				const white = Math.random() * 2 - 1;
				lp += (white - lp) * .34;
				data[i] = lp * env * .55;
			}
		}
		this.verb = ctx.createGain();
		const conv = ctx.createConvolver();
		conv.normalize = true;
		conv.buffer = ir;
		const verbLP = ctx.createBiquadFilter();
		verbLP.type = "lowpass";
		verbLP.frequency.value = 3400;
		const verbOut = ctx.createGain();
		verbOut.gain.value = .38;
		this.verb.connect(conv);
		conv.connect(verbLP);
		verbLP.connect(verbOut);
		verbOut.connect(master);
		const nLen = Math.floor(ctx.sampleRate * 2);
		const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
		const nData = nBuf.getChannelData(0);
		for (let i = 0; i < nLen; i++) nData[i] = Math.random() * 2 - 1;
		const xfade = Math.floor(ctx.sampleRate * .02);
		for (let i = 0; i < xfade; i++) {
			const a = i / xfade;
			nData[i] = nData[i] * a + nData[nLen - xfade + i] * (1 - a);
		}
		this.noiseBuf = nBuf;
		const curve = new Float32Array(/* @__PURE__ */ new ArrayBuffer(4096));
		for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 511.5 - 1) * 2.4);
		this.shaper = curve;
		this._ambient();
		this.music.attach(ctx, master, nBuf);
		this._loadSamples(ctx);
	}
	_loadSamples(ctx) {
		if (this.loadingSamples) return;
		this.loadingSamples = true;
		const entries = Object.entries(SFX_URLS);
		for (const [key, url] of entries) decodeSfxAsset(ctx, url).then((buf) => {
			if (this.ctx === ctx) this.samples.set(key, buf);
		}).catch(() => {});
	}
	_out(pos, wet = .25, gain = 1, holdSec = .8) {
		const ctx = this.ctx;
		if (!ctx || !this.dry || !this.verb) return null;
		if (this.activeVoices >= MAX_ACTIVE_VOICES) return null;
		this.activeVoices++;
		const nodes = [];
		const g = ctx.createGain();
		let scaledGain = gain;
		let scaledWet = wet;
		let tail = g;
		if (pos) {
			const pl = this.world.player;
			const dist = Math.hypot(pos.x - pl.x, (pos.y ?? 1.2) - pl.eyeY, pos.z - pl.z);
			scaledGain = gain * Math.max(.14, Math.min(1.58, 1.52 / (1 + dist * .15)));
			scaledWet = wet * (.42 + .85 * Math.min(1, dist / 14));
			const p = ctx.createPanner();
			p.panningModel = "equalpower";
			p.distanceModel = "inverse";
			p.refDistance = 1.4;
			p.rolloffFactor = 1.6;
			p.maxDistance = 42;
			const now = ctx.currentTime;
			p.positionX.setValueAtTime(pos.x, now);
			p.positionY.setValueAtTime(pos.y ?? 1.2, now);
			p.positionZ.setValueAtTime(pos.z, now);
			g.connect(p);
			nodes.push(p);
			tail = p;
		}
		g.gain.value = Math.min(1.65, scaledGain);
		nodes.push(g);
		tail.connect(this.dry);
		if (scaledWet > 0) {
			const wg = ctx.createGain();
			wg.gain.value = Math.min(.7, scaledWet);
			tail.connect(wg);
			wg.connect(this.verb);
			nodes.push(wg);
		}
		const bus = {
			input: g,
			nodes,
			endTime: ctx.currentTime + holdSec,
			timer: null
		};
		this._scheduleBusCleanup(bus);
		return bus;
	}
	_extendBus(bus, endTime) {
		if (endTime > bus.endTime) {
			bus.endTime = endTime;
			this._scheduleBusCleanup(bus);
		}
	}
	_scheduleBusCleanup(bus) {
		if (!this.ctx) return;
		if (bus.timer !== null) {
			window.clearTimeout(bus.timer);
			this.cleanupTimers.delete(bus.timer);
		}
		const ms = Math.max(100, Math.ceil((bus.endTime - this.ctx.currentTime + .14) * 1e3));
		const timerId = window.setTimeout(() => {
			this.cleanupTimers.delete(timerId);
			bus.timer = null;
			for (const n of bus.nodes) try {
				n.disconnect();
			} catch {}
			bus.nodes.length = 0;
			this.activeVoices = Math.max(0, this.activeVoices - 1);
		}, ms);
		bus.timer = timerId;
		this.cleanupTimers.add(timerId);
	}
	_play(bus, key, opts = {}) {
		if (!bus || !this.ctx) return false;
		const buf = this.samples.get(key);
		if (!buf) return false;
		const ctx = this.ctx;
		const slowPitch = .68 + .32 * this.world.timeScale;
		const rateBase = (opts.rate ?? 1) * slowPitch;
		const jitter = opts.jitter ?? .06;
		const rate = Math.max(.38, Math.min(2.2, rateBase * (1 + (Math.random() * 2 - 1) * jitter)));
		const offset = Math.max(0, Math.min(buf.duration - .02, opts.offset ?? 0));
		const rawDur = opts.dur ? Math.min(opts.dur, buf.duration - offset) : buf.duration - offset;
		const playDur = Math.max(.03, rawDur / rate);
		const t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD + Math.max(0, opts.delay ?? 0);
		const vol = Math.max(.01, Math.min(1.15, opts.vol ?? .8));
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.playbackRate.setValueAtTime(rate, t0);
		let chain = src;
		const extraNodes = [];
		if (opts.highpass) {
			const hp = ctx.createBiquadFilter();
			hp.type = "highpass";
			hp.frequency.setValueAtTime(opts.highpass, t0);
			chain.connect(hp);
			chain = hp;
			extraNodes.push(hp);
		}
		if (opts.lowpass) {
			const lp = ctx.createBiquadFilter();
			lp.type = "lowpass";
			lp.frequency.setValueAtTime(opts.lowpass, t0);
			chain.connect(lp);
			chain = lp;
			extraNodes.push(lp);
		}
		const g = ctx.createGain();
		g.gain.setValueAtTime(0, t0);
		g.gain.linearRampToValueAtTime(vol, t0 + .003);
		const fadeOutStart = Math.max(t0 + .005, t0 + playDur - .02);
		g.gain.setValueAtTime(vol, fadeOutStart);
		g.gain.linearRampToValueAtTime(0, t0 + playDur);
		chain.connect(g);
		g.connect(bus.input);
		src.onended = () => {
			try {
				src.disconnect();
				for (const n of extraNodes) n.disconnect();
				g.disconnect();
			} catch {}
		};
		src.start(t0, offset, rawDur);
		this._extendBus(bus, t0 + playDur + .03);
		return true;
	}
	_tone(bus, opts) {
		if (!bus || !this.ctx) return null;
		const ctx = this.ctx;
		const t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD + Math.max(0, opts.delay ?? 0);
		const dur = Math.max(.025, opts.dur ?? .2);
		const f0 = Math.max(20, opts.f0);
		const f1 = Math.max(20, opts.f1 ?? f0);
		const vol = Math.max(.002, Math.min(.85, opts.vol ?? .3));
		const attack = Math.min(dur * .42, Math.max(.006, opts.attack ?? .008));
		const releaseEnd = t0 + dur + .014;
		const stopTime = releaseEnd + .015;
		const osc = ctx.createOscillator();
		const g = ctx.createGain();
		osc.type = opts.type ?? "sine";
		osc.frequency.setValueAtTime(f0, t0);
		if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
		g.gain.setValueAtTime(0, t0);
		g.gain.linearRampToValueAtTime(vol, t0 + attack);
		g.gain.exponentialRampToValueAtTime(8e-4, t0 + dur);
		g.gain.linearRampToValueAtTime(0, releaseEnd);
		let ws = null;
		let src = osc;
		if (opts.shape && this.shaper) {
			ws = ctx.createWaveShaper();
			ws.curve = this.shaper;
			ws.oversample = "2x";
			osc.connect(ws);
			src = ws;
		}
		src.connect(g);
		g.connect(bus.input);
		osc.onended = () => {
			try {
				osc.disconnect();
				ws?.disconnect();
				g.disconnect();
			} catch {}
		};
		osc.start(t0);
		osc.stop(stopTime);
		this._extendBus(bus, stopTime);
		return osc;
	}
	// One dry wing "flap": a short cloth-like thump. No whoosh, no sweep.
	_flap(o, v = 1) {
		if (!o) return;
		const pv = .94 + Math.random() * .12;
		this._noise(o, {
			dur: .09,
			ftype: "bandpass",
			f0: 620 * pv,
			f1: 380,
			q: .9,
			vol: .5 * v,
			attack: .004
		});
		this._tone(o, {
			type: "sine",
			f0: 95 * pv,
			f1: 55,
			dur: .09,
			vol: .4 * v,
			attack: .003
		});
	}
	_noise(bus, opts) {
		if (!bus || !this.ctx || !this.noiseBuf) return;
		const ctx = this.ctx;
		const t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD + Math.max(0, opts.delay ?? 0);
		const dur = Math.max(.025, opts.dur ?? .2);
		const f0 = Math.max(40, Math.min(18e3, opts.f0 ?? 2e3));
		const f1 = Math.max(40, Math.min(18e3, opts.f1 ?? f0));
		const vol = Math.max(.002, Math.min(.82, opts.vol ?? .35));
		const attack = Math.min(dur * .42, Math.max(.005, opts.attack ?? .006));
		const releaseEnd = t0 + dur + .014;
		const stopTime = releaseEnd + .015;
		const src = ctx.createBufferSource();
		src.buffer = this.noiseBuf;
		src.loop = true;
		const filt = ctx.createBiquadFilter();
		filt.type = opts.ftype ?? "lowpass";
		filt.Q.setValueAtTime(Math.min(8, Math.max(.5, opts.q ?? .7)), t0);
		filt.frequency.setValueAtTime(f0, t0);
		if (f1 !== f0) filt.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
		const g = ctx.createGain();
		g.gain.setValueAtTime(0, t0);
		g.gain.linearRampToValueAtTime(vol, t0 + attack);
		g.gain.exponentialRampToValueAtTime(8e-4, t0 + dur);
		g.gain.linearRampToValueAtTime(0, releaseEnd);
		src.connect(filt);
		filt.connect(g);
		g.connect(bus.input);
		src.onended = () => {
			try {
				src.disconnect();
				filt.disconnect();
				g.disconnect();
			} catch {}
		};
		src.start(t0, Math.random() * 1.5);
		src.stop(stopTime);
		this._extendBus(bus, stopTime);
	}
	// ---------------- fireballs: crackling flame that rides along with each fireball ----------------
	/** A loopable 2.5 s of fire: low roar plus random crackles and the odd bigger pop. Made once. */
	_crackleBuffer() {
		if (this.crackleBuf) return this.crackleBuf;
		const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * 2.5);
		const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
		let lp = 0, lp2 = 0;
		for (let i = 0; i < n; i++) {
			const w = Math.random() * 2 - 1;
			lp += (w - lp) * .06;
			lp2 += (lp - lp2) * .2;
			d[i] = lp2 * 1.4 + (w - lp) * .05;
		}
		const crack = (at, amp, len) => {
			const L = Math.floor(sr * len);
			for (let k = 0; k < L; k++) {
				const idx = (at + k) % n;
				d[idx] += (Math.random() * 2 - 1) * amp * Math.exp(-k / (L * .25));
			}
		};
		for (let t = 0; t < n; ) {
			t += Math.floor(sr * (.004 + Math.random() * .045));
			const big = Math.random() < .07;
			crack(t, big ? .9 + Math.random() * .5 : .15 + Math.random() * Math.random() * .6, big ? .012 + Math.random() * .01 : .002 + Math.random() * .005);
		}
		let peak = 0;
		for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
		for (let i = 0; i < n; i++) d[i] /= peak || 1;
		return this.crackleBuf = buf;
	}
	/** Short flare of crackling when a fireball is thrown. */
	_crackleBurst(bus, vol = .7, dur = .55) {
		if (!bus || !this.ctx) return;
		const ctx = this.ctx, t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD;
		const src = ctx.createBufferSource();
		src.buffer = this._crackleBuffer();
		src.playbackRate.value = (.68 + .32 * this.world.timeScale) * (1.05 + Math.random() * .15);
		const hp = ctx.createBiquadFilter();
		hp.type = "highpass";
		hp.frequency.value = 260;
		const g = ctx.createGain();
		g.gain.setValueAtTime(0, t0);
		g.gain.linearRampToValueAtTime(vol, t0 + .015);
		g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
		src.connect(hp);
		hp.connect(g);
		g.connect(bus.input);
		src.onended = () => {
			try {
				src.disconnect();
				hp.disconnect();
				g.disconnect();
			} catch {}
		};
		src.start(t0, Math.random() * 1.8, dur + .05);
		this._extendBus(bus, t0 + dur + .08);
	}
	/** Each frame: the 3 nearest fireballs each carry a looping crackle, placed in 3D, pitched by how fast it closes in. */
	_fireLoops() {
		const ctx = this.ctx, pl = this.world.player;
		if (!this.fireVoices) this.fireVoices = new Map();
		const near = [];
		for (const p of this.world.projectiles.list) {
			if (p.kind !== "fireorb") continue;
			const d = Math.hypot(p.x - pl.x, p.y - pl.eyeY, p.z - pl.z);
			if (d < 24) near.push({ p, d });
		}
		near.sort((a, b) => a.d - b.d);
		const live = new Set();
		const now = ctx.currentTime;
		const slowPitch = .68 + .32 * this.world.timeScale;
		for (const { p, d } of near.slice(0, 3)) {
			let v = this.fireVoices.get(p.id);
			if (!v) {
				v = this._startFireLoop(p);
				if (!v) continue;
				this.fireVoices.set(p.id, v);
			}
			live.add(p.id);
			v.pan.positionX.setTargetAtTime(p.x, now, .02);
			v.pan.positionY.setTargetAtTime(p.y, now, .02);
			v.pan.positionZ.setTargetAtTime(p.z, now, .02);
			// coming at you = higher, flying away = lower (the pass-by "fwoosh")
			const closing = -((p.x - pl.x) * p.vx + (p.y - pl.eyeY) * p.vy + (p.z - pl.z) * p.vz) / Math.max(.5, d);
			const rate = Math.max(.78, Math.min(1.32, 1 + closing / 38)) * slowPitch;
			v.src.playbackRate.setTargetAtTime(rate, now, .04);
			// louder and brighter right up close
			v.gain.gain.setTargetAtTime(Math.min(1, .55 + 3 / (1 + d)), now, .05);
			v.lp.frequency.setTargetAtTime(Math.min(9e3, 1800 + 14e3 / (1 + d)), now, .05);
		}
		for (const [id, v] of this.fireVoices) if (!live.has(id)) this._endFireLoop(id, v);
	}
	_startFireLoop(p) {
		const ctx = this.ctx;
		if (!this.dry || this.activeVoices >= MAX_ACTIVE_VOICES) return null;
		const src = ctx.createBufferSource();
		src.buffer = this._crackleBuffer();
		src.loop = true;
		const lp = ctx.createBiquadFilter();
		lp.type = "lowpass";
		lp.frequency.value = 3e3;
		const gain = ctx.createGain();
		gain.gain.value = 0;
		const pan = ctx.createPanner();
		pan.panningModel = "equalpower";
		pan.distanceModel = "inverse";
		pan.refDistance = 1.6;
		pan.rolloffFactor = 1.5;
		pan.maxDistance = 30;
		pan.positionX.value = p.x;
		pan.positionY.value = p.y;
		pan.positionZ.value = p.z;
		const send = ctx.createGain();
		send.gain.value = .16;
		src.connect(lp);
		lp.connect(gain);
		gain.connect(pan);
		pan.connect(this.dry);
		pan.connect(send);
		send.connect(this.verb);
		src.start(ctx.currentTime, Math.random() * 2);
		this.activeVoices++;
		return { src, lp, gain, pan, send };
	}
	_endFireLoop(id, v) {
		const ctx = this.ctx;
		if (id !== null && this.fireVoices) this.fireVoices.delete(id);
		const t = ctx ? ctx.currentTime : 0;
		try {
			v.gain.gain.cancelScheduledValues(t);
			v.gain.gain.setTargetAtTime(0, t, .05);
			v.src.stop(t + .3);
		} catch {}
		v.src.onended = () => {
			for (const n of [v.src, v.lp, v.gain, v.pan, v.send]) try {
				n.disconnect();
			} catch {}
		};
		this.activeVoices = Math.max(0, this.activeVoices - 1);
	}
	_stopFireLoops() {
		if (this.fireVoices) for (const [id, v] of this.fireVoices) this._endFireLoop(id, v);
		if (this.torchVoices) for (const [t, v] of this.torchVoices) this._endTorchLoop(t, v);
	}
	/** Faint crackle from the two nearest torches / braziers within a few metres. */
	_torchLoops(dt) {
		const ctx = this.ctx, pl = this.world.player, now = ctx.currentTime;
		if (!this.torchVoices) this.torchVoices = new Map();
		this.torchPick = (this.torchPick || 0) - dt;
		if (this.torchPick <= 0 || this.torchLevel !== this.world.level) {
			// re-pick the nearest flames a few times a second (there are hundreds of torches in the world)
			this.torchPick = .25;
			this.torchLevel = this.world.level;
			const near = [];
			for (const t of this.world.level.torches) {
				if (t.lantern) continue;
				const d = Math.hypot(t.x - pl.x, t.y - pl.eyeY, t.z - pl.z);
				if (d < 9) near.push({ t, d });
			}
			near.sort((a, b) => a.d - b.d);
			const keep = new Set(near.slice(0, 2).map((o) => o.t));
			for (const [t, v] of this.torchVoices) if (!keep.has(t)) this._endTorchLoop(t, v);
			for (const t of keep) if (!this.torchVoices.has(t)) {
				const v = this._startFireLoop(t);
				if (!v) continue;
				// torches: softer, lower and duller than a fireball rushing past
				v.src.playbackRate.value = .72 + Math.random() * .18;
				v.lp.frequency.value = t.brazier ? 2600 : 2000;
				v.send.gain.value = .22;
				this.torchVoices.set(t, v);
			}
		}
		for (const [t, v] of this.torchVoices) {
			const d = Math.hypot(t.x - pl.x, t.y - pl.eyeY, t.z - pl.z);
			const near = Math.max(0, 1 - d / 9);
			v.gain.gain.setTargetAtTime((t.brazier ? .3 : .22) * near, now, .15);
		}
	}
	_endTorchLoop(t, v) {
		this.torchVoices.delete(t);
		this._endFireLoop(null, v);
	}
	_ok(key, cooldown) {
		if (!this.ctx) return false;
		const now = this.ctx.currentTime;
		if (now - (this.limits.get(key) || 0) < cooldown) return false;
		this.limits.set(key, now);
		return true;
	}
	_ready() {
		return this.enabled && !this.muted && !!this.ctx && this.ctx.state === "running";
	}
	_ambient() {
		const ctx = this.ctx;
		const bus = ctx.createGain();
		bus.gain.value = .22;
		bus.connect(this.master);
		const verbSend = ctx.createGain();
		verbSend.gain.value = .22;
		bus.connect(verbSend);
		verbSend.connect(this.verb);
		const wind = ctx.createBufferSource();
		wind.buffer = this.noiseBuf;
		wind.loop = true;
		const bp = ctx.createBiquadFilter();
		bp.type = "bandpass";
		bp.Q.value = 1.6;
		bp.frequency.value = 340;
		const wg = ctx.createGain();
		wg.gain.value = .05;
		const lfo1 = ctx.createOscillator();
		const lfo1G = ctx.createGain();
		lfo1.frequency.value = .06;
		lfo1G.gain.value = 150;
		const lfo2 = ctx.createOscillator();
		const lfo2G = ctx.createGain();
		lfo2.frequency.value = .11;
		lfo2G.gain.value = .024;
		lfo1.connect(lfo1G);
		lfo1G.connect(bp.frequency);
		lfo2.connect(lfo2G);
		lfo2G.connect(wg.gain);
		wind.connect(bp);
		bp.connect(wg);
		wg.connect(bus);
		wind.start();
		lfo1.start();
		lfo2.start();
	}
	update(dt, mode = "playing") {
		this.music.update(dt, mode);
		if (!this._ready() || mode === "title" || mode === "paused") {
			this._stopFireLoops();
			return;
		}
		this._fireLoops();
		this._torchLoops(dt);
		const p = this.world.player;
		const ctx = this.ctx;
		const listener = ctx.listener;
		if (this.slowMoFilter) {
			const s = this.world.slowMoStrength;
			const targetFreq = 2e4 * Math.pow(1750 / 2e4, s);
			this.slowMoFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, .045);
		}
		this.listenerAcc += dt;
		if (this.listenerAcc >= .02 && listener.positionX) {
			this.listenerAcc = 0;
			const fx = -Math.sin(p.yaw);
			const fz = -Math.cos(p.yaw);
			if (Number.isNaN(this.lastLx) || Math.abs(p.x - this.lastLx) > .008 || Math.abs(p.eyeY - this.lastLy) > .008 || Math.abs(p.z - this.lastLz) > .008 || Math.abs(fx - this.lastFx) > .004 || Math.abs(fz - this.lastFz) > .004) {
				const now = ctx.currentTime;
				listener.positionX.setTargetAtTime(p.x, now, .022);
				listener.positionY.setTargetAtTime(p.eyeY, now, .022);
				listener.positionZ.setTargetAtTime(p.z, now, .022);
				listener.forwardX.setTargetAtTime(fx, now, .022);
				listener.forwardY.setTargetAtTime(0, now, .022);
				listener.forwardZ.setTargetAtTime(fz, now, .022);
				this.lastLx = p.x;
				this.lastLy = p.eyeY;
				this.lastLz = p.z;
				this.lastFx = fx;
				this.lastFz = fz;
			}
		}
		this.drip -= dt;
		if (this.drip <= 0) {
			this.drip = 2.2 + Math.random() * 5;
			const ang = Math.random() * 6.28;
			const dist = 4 + Math.random() * 14;
			const out = this._out({
				x: p.x + Math.cos(ang) * dist,
				y: p.y + .2,
				z: p.z + Math.sin(ang) * dist
			}, .65, .45);
			const f = 950 + Math.random() * 850;
			this._tone(out, {
				f0: f * 1.35,
				f1: f * .65,
				dur: .08,
				vol: .09
			});
		}
		if (p.alive && p.health < 30) {
			this.heart -= dt;
			if (this.heart <= 0) {
				this.heart = .45 + p.health / 80;
				const out = this._out(null, .05, .72);
				this._tone(out, {
					f0: 62,
					f1: 38,
					dur: .16,
					vol: .44
				});
				this._tone(out, {
					f0: 58,
					f1: 36,
					dur: .14,
					vol: .34,
					delay: .17
				});
			}
		}
	}
	_bind() {
		const bus = this.world.bus;
		const posOf = (o) => ({
			x: o.x,
			y: (o.y ?? 0) + 1.2,
			z: o.z
		});
		const on = (evt, fn) => {
			this.unsubs.push(bus.on(evt, (payload) => {
				if (this._ready()) fn(payload);
			}));
		};
		on("weapon:fire", () => this.shotgun());
		on("weapon:pump", () => this.pump());
		on("harpoon:draw", () => {
			const o = this._out(null, .16, .52);
			this._play(o, "shotgun_cock", {
				vol: .44,
				rate: .78,
				dur: .24,
				lowpass: 1950
			});
			this._tone(o, {
				type: "triangle",
				f0: 135,
				f1: 215,
				dur: .22,
				vol: .12,
				attack: .04
			});
		});
		on("harpoon:fire", () => {
			const o = this._out(null, .24, .92);
			const played = this._play(o, "bolt_fire", {
				vol: .98,
				rate: .95,
				jitter: .05
			});
			this._play(o, "dash_whoosh", {
				vol: .44,
				rate: 1.68,
				highpass: 1150,
				dur: .18,
				delay: .012
			});
			this._tone(o, {
				type: "triangle",
				f0: 255,
				f1: 148,
				dur: .13,
				vol: .2,
				attack: .005
			});
			this._tone(o, {
				type: "sine",
				f0: 510,
				f1: 310,
				dur: .09,
				vol: .1,
				attack: .005
			});
			if (!played) this._noise(o, {
				dur: .16,
				ftype: "bandpass",
				f0: 1900,
				f1: 540,
				q: 1.6,
				vol: .48
			});
		});
		on("harpoon:hook", ({ x, y, z }) => {
			const o = this._out({
				x,
				y,
				z
			}, .28, 1.05);
			const played = this._play(o, "gore_stab", {
				vol: .98,
				rate: 1.04,
				jitter: .06
			});
			this._play(o, "flesh_hit1", {
				vol: .82,
				rate: 1.12,
				jitter: .08,
				delay: .01
			});
			this._play(o, "gore_slice", {
				vol: .64,
				rate: 1.14,
				dur: .24,
				delay: .022
			});
			if (!played) this._noise(o, {
				dur: .18,
				ftype: "bandpass",
				f0: 820,
				f1: 240,
				q: 1.8,
				vol: .56
			});
		});
		on("world:slowmo", () => {
			const o = this._out(null, .34, .78);
			this._tone(o, {
				type: "sine",
				f0: 96,
				f1: 30,
				dur: .42,
				vol: .48,
				attack: .012
			});
			this._tone(o, {
				type: "triangle",
				f0: 192,
				f1: 58,
				dur: .34,
				vol: .18,
				attack: .015
			});
			this._noise(o, {
				dur: .38,
				ftype: "bandpass",
				f0: 680,
				f1: 110,
				q: 1.6,
				vol: .28,
				attack: .04
			});
		});
		on("harpoon:deflect", ({ x, y, z }) => {
			const o = this._out({
				x,
				y,
				z
			}, .3, .92);
			this._play(o, "gore_stab", {
				vol: .65,
				rate: 1.18,
				dur: .2
			});
			this._play(o, "shield_parry", {
				vol: .78,
				rate: 1.38,
				jitter: .08,
				delay: .012,
				dur: .26
			});
		});
		on("harpoon:wall", ({ x, y, z }) => {
			const o = this._out({
				x,
				y,
				z
			}, .34, .92);
			const played = this._play(o, "armor_clatter", {
				vol: .92,
				rate: 1.62,
				jitter: .1,
				highpass: 1350,
				dur: .28
			});
			this._play(o, "bolt_hit", {
				vol: .58,
				rate: 1.52,
				jitter: .1,
				highpass: 1100,
				dur: .16
			});
			this._play(o, "shield_parry", {
				vol: .48,
				rate: 1.94,
				jitter: .08,
				highpass: 1750,
				dur: .18,
				delay: .008
			});
			this._tone(o, {
				type: "sine",
				f0: 2980,
				f1: 2740,
				dur: .09,
				vol: .11,
				attack: .003
			});
			this._tone(o, {
				type: "sine",
				f0: 4460,
				f1: 4210,
				dur: .065,
				vol: .07,
				attack: .003
			});
			if (!played) this._noise(o, {
				dur: .07,
				ftype: "highpass",
				f0: 2800,
				vol: .42
			});
		});
		on("harpoon:reel", ({ x, y, z }) => {
			if (!this._ok("hreel", .075)) return;
			const o = this._out({
				x,
				y,
				z
			}, .18, .48);
			if (!this._play(o, "shotgun_dry", {
				vol: .56,
				rate: 1.55,
				jitter: .12,
				dur: .075,
				highpass: 900
			})) this._tone(o, {
				type: "triangle",
				f0: 1100,
				f1: 820,
				dur: .04,
				vol: .14
			});
		});
		on("harpoon:ready", () => {
			const o = this._out(null, .14, .52);
			this._play(o, "shotgun_cock", {
				vol: .58,
				rate: 1.38,
				dur: .16
			});
		});
		on("harpoon:fling", ({ x, y, z }) => {
			const o = this._out({
				x,
				y,
				z
			}, .36, 1.05);
			this._play(o, "dash_whoosh", {
				vol: .94,
				rate: .78,
				jitter: .08
			});
			this._play(o, "sword_swing", {
				vol: .62,
				rate: .86,
				delay: .015
			});
			this._noise(o, {
				dur: .28,
				ftype: "bandpass",
				f0: 980,
				f1: 240,
				q: 1.2,
				vol: .36
			});
		});
		on("enemy:splat", ({ x, y, z }) => {
			const o = this._out({
				x,
				y,
				z
			}, .44, 1.18);
			this._play(o, "blunt_smash", {
				vol: 1,
				rate: .76,
				jitter: .06
			});
			this._play(o, "bone_break", {
				vol: .96,
				rate: .88,
				jitter: .08,
				delay: .008
			});
			this._play(o, "gore_squish", {
				vol: 1,
				rate: .82,
				jitter: .08,
				delay: .016
			});
			this._play(o, "flesh_hit1", {
				vol: .85,
				rate: .72,
				delay: .025
			});
			this._tone(o, {
				type: "sine",
				f0: 92,
				f1: 28,
				dur: .22,
				vol: .48,
				attack: .005
			});
		});
		on("weapon:dry", () => {
			const o = this._out(null, .12, .75);
			if (!this._play(o, "shotgun_dry", {
				vol: .82,
				rate: 1.05
			})) this._noise(o, {
				dur: .035,
				ftype: "bandpass",
				f0: 2500,
				vol: .4
			});
		});
		on("player:step", () => {
			if (!this._ok("step", .16)) return;
			const o = this._out(null, .08, .16);
			const stepKeys = [
				"step1",
				"step2",
				"step3"
			];
			const key = stepKeys[this.stepIdx++ % stepKeys.length];
			if (!this._play(o, key, {
				vol: .42,
				rate: .94,
				jitter: .1,
				lowpass: 2600
			})) this._noise(o, {
				dur: .08,
				f0: 360 + Math.random() * 140,
				vol: .14
			});
		});
		on("player:pitfall", () => {
			const o = this._out(null, .45, .85);
			this._play(o, "dash_whoosh", {
				vol: .75,
				rate: .62
			});
			this._play(o, "heavy_stomp", {
				vol: .68,
				rate: .78,
				delay: .12
			});
		});
		on("player:land", ({ speed }) => {
			if (!this._ok("land", .09)) return;
			const o = this._out(null, .14, .42);
			const v = Math.max(.2, Math.min(.62, speed * .055));
			if (!this._play(o, "heavy_stomp", {
				vol: v * .72,
				rate: 1.18,
				dur: .3
			})) this._tone(o, {
				f0: 90,
				f1: 45,
				dur: .14,
				vol: v * .42
			});
		});
		on("player:wingStart", () => {
			return;
			const o = this._out(null, .38, .88);
			this._play(o, "dash_whoosh", {
				vol: .85,
				rate: .47,
				jitter: .05,
				lowpass: 760
			});
			this._play(o, "sword_swing", {
				vol: .34,
				rate: .46,
				jitter: .05,
				lowpass: 620,
				delay: .04
			});
			this._noise(o, {
				dur: .48,
				ftype: "bandpass",
				f0: 270,
				f1: 92,
				q: 1.15,
				vol: .44,
				attack: .09
			});
			this._tone(o, {
				type: "sine",
				f0: 66,
				f1: 30,
				dur: .3,
				vol: .36,
				attack: .05
			});
		});
		on("player:wingFlap", () => {
			if (!this._ok("wingFlap", .15)) return;
			this._flap(this._out(null, .12, 1), 1.6);
		});
		on("player:wingStop", () => {
			return;
			if (!this._ok("wingStop", .18)) return;
			const o = this._out(null, .22, .48);
			this._noise(o, {
				dur: .22,
				ftype: "bandpass",
				f0: 320,
				f1: 140,
				q: 1.3,
				vol: .22,
				attack: .03
			});
		});
		on("player:wingEmpty", () => {
			return;
			const o = this._out(null, .2, .56);
			this._tone(o, {
				type: "triangle",
				f0: 140,
				f1: 72,
				dur: .22,
				vol: .24,
				attack: .02
			});
			this._noise(o, {
				dur: .24,
				ftype: "bandpass",
				f0: 420,
				f1: 160,
				q: 1.6,
				vol: .18,
				attack: .02
			});
		});
		on("player:hurt", ({ dmg }) => {
			if (!this._ok("hurt", .08)) return;
			const o = this._out(null, .18, .86);
			const intensity = Math.min(1, .55 + dmg * .02);
			this._play(o, "flesh_hit1", {
				vol: .82 * intensity,
				rate: .85
			});
			this._play(o, "blunt_smash", {
				vol: .55 * intensity,
				rate: .9,
				delay: .01
			});
			this.playerGrunt(dmg);
		});
		on("player:die", () => {
			const o = this._out(null, .48, .92);
			this._play(o, "bone_break", {
				vol: .85,
				rate: .78
			});
			this._play(o, "gore_squish", {
				vol: .75,
				rate: .72,
				delay: .05
			});
			this._tone(o, {
				type: "sawtooth",
				f0: 150,
				f1: 36,
				dur: 1.25,
				vol: .26,
				shape: true
			});
		});
		on("enemy:alert", (e) => {
			if (this._ok("alert" + e.type, .28)) this.alert(e);
		});
		on("enemy:pain", (e) => this.pain(e));
		on("enemy:attack", ({ enemy, kind }) => this.attack(enemy, kind));
		on("enemy:lunge", (e) => this.vocal(e, "attack", "lunge"));
		on("enemy:roar", (e) => {
			if (this._ok("roar", .28)) this.roar(e);
		});
		on("enemy:charge", (e) => {
			this.vocal(e, "attack", "charge");
			const o = this._out(posOf(e), .35, .92);
			this._play(o, "heavy_stomp", {
				vol: .65,
				rate: 1.05,
				delay: .18
			});
			this._play(o, "heavy_stomp", {
				vol: .65,
				rate: .98,
				delay: .46
			});
		});
		on("enemy:crash", (e) => {
			const o = this._out(posOf(e), .52, 1.05);
			this._play(o, "shockwave", {
				vol: .85,
				rate: .85,
				dur: .95
			});
			this._play(o, "heavy_stomp", {
				vol: .8,
				rate: .75
			});
		});
		on("enemy:whiff", (e) => {
			const o = this._out(posOf(e), .2, .68);
			if (!this._play(o, "sword_swing", {
				vol: .7,
				rate: .95
			})) this._noise(o, {
				dur: .18,
				ftype: "bandpass",
				f0: 700,
				f1: 1800,
				q: 1.2,
				vol: .25
			});
		});
		on("enemy:die", ({ enemy, cause }) => {
			if (cause !== "gib") this.die(enemy, cause);
		});
		on("enemy:sever", ({ x, y, z }) => {
			if (this._ok("sever", .06)) this.sever({
				x,
				y,
				z
			});
		});
		on("enemy:cast", (e) => {
			if (!this._ok("cast", .12)) return;
			const src = e && e.enemy ? e.enemy : e;
			if (!src || !Number.isFinite(src.x) || !Number.isFinite(src.z)) return;
			this.vocal(src, "attack", "cast");
			const o = this._out(posOf(src), .45, .9);
			if (!this._play(o, "fire_cast", {
				vol: .85,
				rate: 1.05
			})) this._tone(o, {
				type: "sawtooth",
				f0: 160,
				f1: 520,
				dur: .4,
				vol: .22,
				shape: true
			});
		});
		on("enemy:blink", (e) => {
			this.vocal(e, "attack", "blink");
			const o = this._out(posOf(e), .32, .82);
			if (!this._play(o, "dash_whoosh", {
				vol: .78,
				rate: 1.48
			})) this._noise(o, {
				dur: .18,
				ftype: "highpass",
				f0: 1800,
				f1: 420,
				vol: .4
			});
		});
		on("enemy:howl", (e) => {
			const o = this._out(posOf(e), .6, 1.1);
			this._play(o, "monster_screech", { vol: .9, rate: .55, dur: 1.4 });
			this._play(o, "monster_roar", { vol: .5, rate: 1.4, dur: 1.2, delay: .1 });
		});
		on("enemy:spit", (e) => {
			const o = this._out(posOf(e), .4, .9);
			this._play(o, "gore_rip", { vol: .85, rate: .7, dur: .5, delay: .35 });
			this.vocal(e, "attack", "spit");
		});
		on("enemy:pound", (e) => {
			this.vocal(e, "attack", "pound");
			const o = this._out(posOf(e), .5, 1);
			this._play(o, "heavy_stomp", { vol: .95, rate: .62 });
			this._play(o, "blunt_smash", { vol: .55, rate: .6, delay: .02 });
		});
		on("enemy:screech", (e) => {
			if (!this._ok("screech", .22)) return;
			const o = this._out(posOf(e), .45, .92);
			if (!this._play(o, "monster_screech", {
				vol: .84,
				rate: 1.12
			})) this._tone(o, {
				type: "sawtooth",
				f0: 660,
				f1: 1280,
				dur: .32,
				vol: .22,
				shape: true
			});
		});
		on("shockwave:spawn", (sw) => {
			if (!this._ok("shockwave", .12)) return;
			const o = this._out({
				x: sw.x,
				y: sw.y + .5,
				z: sw.z
			}, .55, 1.05);
			if (!this._play(o, "shockwave", {
				vol: .92,
				rate: .92
			})) this._tone(o, {
				f0: 105,
				f1: 28,
				dur: .62,
				vol: .68
			});
			this._play(o, "heavy_stomp", {
				vol: .65,
				rate: .72
			});
		});
		on("exec:start", ({ kind }) => {
			const o = this._out(null, .14, .7);
			if (kind === "stomp" || kind === "curbstomp") this._play(o, "dash_whoosh", {
				vol: .58,
				rate: .82
			});
			else this._play(o, "sword_swing", {
				vol: .72,
				rate: 1.18
			});
		});
		on("exec:hit", ({ kind, last, x, y, z }) => {
			if (kind === "point_blank" && last) {
				this.shotgun();
				const go = this._out({
					x,
					y,
					z
				}, .3, .95);
				this._play(go, "gore_squish", {
					vol: .92,
					rate: .88,
					delay: .02
				});
				this._play(go, "gore_splat", {
					vol: .82,
					rate: .95,
					delay: .04
				});
				return;
			}
			const o = this._out({
				x,
				y,
				z
			}, .34, 1.02);
			if (kind === "stomp" || kind === "curbstomp") {
				this._play(o, "blunt_smash", {
					vol: last ? .92 : .72,
					rate: last ? .82 : .96
				});
				this._play(o, "bone_break", {
					vol: last ? .95 : .65,
					rate: last ? .88 : 1.06,
					delay: .015
				});
				this._play(o, "gore_squish", {
					vol: last ? .95 : .68,
					rate: last ? .85 : 1,
					delay: .02
				});
				if (last) this._play(o, "gore_splat", {
					vol: .82,
					rate: .92,
					delay: .05
				});
			} else if (kind === "stab" || kind === "gut_impale") {
				this._play(o, "gore_stab", {
					vol: .9,
					rate: last ? .85 : 1.04
				});
				this._play(o, "gore_rip", {
					vol: last ? .9 : .58,
					rate: last ? .88 : 1.1,
					delay: .025
				});
				if (last) this._play(o, "gore_splat", {
					vol: .8,
					rate: .94,
					delay: .06
				});
			} else if (kind === "spine_rip") {
				this._play(o, "gore_rip", {
					vol: .96,
					rate: last ? .82 : 1
				});
				this._play(o, "bone_break", {
					vol: .92,
					rate: last ? .84 : 1.12,
					delay: .02
				});
				this._play(o, "gore_splat", {
					vol: last ? .9 : .55,
					rate: .9,
					delay: .05
				});
			} else {
				this._play(o, "gore_slash", {
					vol: .9,
					rate: last ? .88 : 1.05
				});
				this._play(o, "gore_slice", {
					vol: .82,
					rate: .98,
					delay: .015
				});
				if (last) {
					this._play(o, "bone_break", {
						vol: .88,
						rate: 1.04,
						delay: .02
					});
					this._play(o, "gore_splat", {
						vol: .84,
						rate: .94,
						delay: .05
					});
				}
			}
		});
		on("enemy:gib", ({ x, y, z }) => {
			if (this._ok("gib", .07)) this.gib({
				x,
				y,
				z
			});
		});
		on("projectile:spawn", (p) => {
			if (!this._ok("projspawn", .07)) return;
			const o = this._out(posOf(p), .28, .82);
			if (p.kind === "fireorb") {
				this._play(o, "fire_cast", {
					vol: .72,
					rate: 1.25,
					dur: .45
				});
				this._crackleBurst(o, .75, .6);
			}
			else if (!this._play(o, "bolt_fire", {
				vol: .82,
				rate: p.kind === "shard" ? 1.25 : 1
			})) this._tone(o, {
				type: "triangle",
				f0: 900,
				f1: 220,
				dur: .14,
				vol: .32
			});
		});
		on("projectile:impact", (p) => {
			if (!this._ok("projimp", .06)) return;
			const o = this._out(posOf(p), .3, .74);
			if (!this._play(o, "bolt_hit", {
				vol: .78,
				rate: 1.02
			})) this._noise(o, {
				dur: .08,
				ftype: "bandpass",
				f0: 2400,
				vol: .32
			});
		});
		on("pellet:flesh", (p) => {
			if (!this._ok("flesh", .055)) return;
			const o = this._out(posOf(p), .18, .84);
			const hitKey = Math.random() < .5 ? "flesh_hit1" : "flesh_hit2";
			const ok = this._play(o, hitKey, {
				vol: .86,
				rate: .98,
				jitter: .11
			});
			this._play(o, "gore_splat", {
				vol: .45,
				rate: 1.15,
				jitter: .14,
				dur: .28
			});
			if (!ok) this._noise(o, {
				dur: .09,
				f0: 650,
				f1: 220,
				vol: .4
			});
		});
		on("pellet:wall", (p) => {
			if (!this._ok("wall", .075)) return;
			const o = this._out(posOf(p), .26, .58);
			if (!this._play(o, "bolt_hit", {
				vol: .52,
				rate: 1.35,
				jitter: .18,
				dur: .18
			})) this._noise(o, {
				dur: .06,
				ftype: "bandpass",
				f0: 2600 + Math.random() * 1e3,
				q: 2,
				vol: .32
			});
		});
		on("enemy:armorBreak", ({ x, y, z }) => {
			if (!this._ok("armorbreak", .045)) return;
			const o = this._out({
				x,
				y,
				z
			}, .42, 1.04);
			const ok = this._play(o, "armor_break", {
				vol: .96,
				rate: 1.02,
				jitter: .1
			});
			this._play(o, "shield_parry", {
				vol: .78,
				rate: 1.18,
				jitter: .12,
				delay: .012
			});
			this._play(o, "armor_clatter", {
				vol: .62,
				rate: 1.08,
				jitter: .14,
				delay: .045
			});
			if (!ok) this._noise(o, {
				dur: .24,
				ftype: "bandpass",
				f0: 2800,
				f1: 900,
				q: 2.2,
				vol: .58
			});
		});
		on("armor:impact", ({ x, y, z, power }) => {
			if (!this._ok("armorimp", .06)) return;
			const o = this._out({
				x,
				y,
				z
			}, .3, .84);
			const v = Math.max(.26, Math.min(.86, power * .095));
			if (!this._play(o, "armor_clatter", {
				vol: v,
				rate: 1.05,
				jitter: .18
			})) this._play(o, "shield_parry", {
				vol: v * .7,
				rate: 1.35,
				jitter: .16,
				dur: .22
			});
		});
		on("gib:impact", ({ x, y, z, power }) => {
			if (!this._ok("gibimp", .08)) return;
			const o = this._out({
				x,
				y,
				z
			}, .24, .82);
			const v = Math.max(.28, Math.min(.88, power * .085));
			if (!this._play(o, "gore_splat", {
				vol: v,
				rate: .88,
				jitter: .16,
				dur: .32
			})) this._tone(o, {
				f0: 90,
				f1: 40,
				dur: .14,
				vol: v * .5
			});
		});
		on("blood:footprint", ({ alpha }) => {
			if (!this._ok("bfp", .14)) return;
			const o = this._out(null, .08, .24);
			const vol = .12 + .16 * Math.min(1, Math.max(0, alpha ?? .6));
			if (!this._play(o, "gore_splat", {
				vol,
				rate: 1.55,
				jitter: .14,
				dur: .11,
				lowpass: 1450
			})) this._noise(o, {
				dur: .07,
				ftype: "bandpass",
				f0: 920,
				f1: 360,
				q: 1.8,
				vol: vol * .7
			});
		});
		on("blood:winggust", ({ x, y, z, strength }) => {
			return; // flying sound removed
			if (!this._ok("bwing", .22)) return;
			const s = Math.min(1.2, Math.max(.25, strength ?? .65));
			const o = this._out({
				x,
				y,
				z
			}, .28, .68 * s);
			this._play(o, "gore_splat", {
				vol: .56 * s,
				rate: 1.08,
				jitter: .12,
				dur: .28,
				lowpass: 2100
			});
			this._noise(o, {
				dur: .26,
				ftype: "bandpass",
				f0: 1450,
				f1: 420,
				q: 1.4,
				vol: .24 * s,
				attack: .02
			});
		});
		on("sword:swing", () => {
			if (!this._ok("swordSwing", .2)) return;
			const o = this._out(null, .12, .9);
			this._noise(o, { dur: .24, ftype: "bandpass", f0: 500, f1: 2600, q: 1.1, vol: .32, attack: .03 });
			this._tone(o, { type: "sawtooth", f0: 150, f1: 300, dur: .26, vol: .1, attack: .02 });
		});
		on("sword:hit", ({ x, y, z }) => {
			if (!this._ok("swordHit", .08)) return;
			const o = this._out({ x, y, z }, .1, 1);
			this._noise(o, { dur: .12, ftype: "lowpass", f0: 1400, f1: 300, q: .8, vol: .55, attack: .002 });
			this._tone(o, { type: "sine", f0: 160, f1: 70, dur: .14, vol: .5, attack: .002 });
		});
		on("sword:block", ({ x, y, z }) => {
			if (!this._ok("swordBlock", .08)) return;
			const o = this._out({ x, y, z }, .1, 1);
			this._tone(o, { type: "triangle", f0: 1900, f1: 950, dur: .32, vol: .38, attack: .002 });
			this._noise(o, { dur: .08, ftype: "highpass", f0: 4000, f1: 3000, q: .7, vol: .3, attack: .001 });
		});
		on("crate:smash", ({ x, y, z }) => {
			if (!this._ok("crateSmash", .1)) return;
			const o = this._out({ x, y, z }, .12, 1);
			this._noise(o, { dur: .3, ftype: "lowpass", f0: 1100, f1: 200, q: .9, vol: .7, attack: .002 });
			this._tone(o, { type: "sine", f0: 120, f1: 45, dur: .22, vol: .55, attack: .002 });
		});
		on("prop:throw", ({ x, y, z }) => {
			if (!this._ok("propThrow", .15)) return;
			const o = this._out({ x, y, z }, .12, 1);
			this._tone(o, { type: "sine", f0: 110, f1: 55, dur: .18, vol: .5, attack: .003 });
			this._noise(o, { dur: .16, ftype: "bandpass", f0: 500, f1: 250, q: .8, vol: .3, attack: .01 });
		});
		on("prop:grab", ({ x, y, z }) => {
			if (!this._ok("propGrab", .2)) return;
			const o = this._out({ x, y, z }, .12, 1);
			this._tone(o, { type: "sine", f0: 90, f1: 60, dur: .15, vol: .4, attack: .003 });
			this._noise(o, { dur: .12, ftype: "lowpass", f0: 700, f1: 300, q: .7, vol: .3, attack: .004 });
		});
		on("enemy:wingFlap", (p) => {
			if (!this._ok("gflap" + (p.id ?? 0), .25)) return;
			this._flap(this._out({ x: p.x, y: (p.y ?? 0) + 1.6, z: p.z }, .2, 1.1), 1.6);
		});
		on("pickup:take", (item) => this.pickup(item.kind));
		on("game:won", () => {
			const o = this._out(null, .55, .72);
			[
				261,
				329,
				392,
				523,
				659
			].forEach((f, idx) => this._tone(o, {
				type: "triangle",
				f0: f,
				dur: 1.5,
				vol: .18,
				delay: idx * .16,
				attack: .05
			}));
		});
	}
	_nextShotgunKey() {
		const pool = [
			"shotgun_fire",
			"shotgun_fire2",
			"shotgun_fire3",
			"shotgun_fire4",
			"shotgun_fire5",
			"shotgun_fire6"
		];
		if (this.shotBag.length === 0) {
			this.shotBag = [...pool];
			for (let i = this.shotBag.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				const tmp = this.shotBag[i];
				this.shotBag[i] = this.shotBag[j];
				this.shotBag[j] = tmp;
			}
			if (this.lastShotKey && this.shotBag[this.shotBag.length - 1] === this.lastShotKey) {
				const first = this.shotBag[0];
				this.shotBag[0] = this.shotBag[this.shotBag.length - 1];
				this.shotBag[this.shotBag.length - 1] = first;
			}
		}
		const next = this.shotBag.pop();
		this.lastShotKey = next;
		return next;
	}
	shotgun() {
		const o = this._out(null, .52, 1.08);
		const primary = this._nextShotgunKey();
		const bodyPool = [
			"shotgun_fire",
			"shotgun_fire2",
			"shotgun_fire3",
			"shotgun_fire5"
		];
		let layer = bodyPool[Math.floor(Math.random() * bodyPool.length)];
		if (layer === primary) layer = primary === "shotgun_fire" ? "shotgun_fire2" : "shotgun_fire";
		const baseRate = .94 + Math.random() * .12;
		const played = this._play(o, primary, {
			vol: .98,
			rate: baseRate,
			jitter: .03
		});
		this._play(o, layer, {
			vol: .34 + Math.random() * .14,
			rate: .86 + Math.random() * .12,
			jitter: .03,
			lowpass: 1100 + Math.random() * 650,
			delay: .006 + Math.random() * .008
		});
		const subF0 = 92 + Math.random() * 24;
		this._tone(o, {
			type: "sine",
			f0: subF0,
			f1: 30 + Math.random() * 6,
			dur: .22,
			vol: .36,
			attack: .006
		});
		if (!played) {
			this._noise(o, {
				dur: .42,
				f0: 5600,
				f1: 210,
				q: .8,
				vol: .62
			});
			this._noise(o, {
				dur: .05,
				ftype: "highpass",
				f0: 2400,
				vol: .48
			});
			this._tone(o, {
				f0: 140,
				f1: 34,
				dur: .36,
				vol: .68
			});
		}
	}
	pump() {
		const o = this._out(null, .24, .82);
		const pumpKey = this.pumpFlip++ % 2 === 0 ? "shotgun_pump" : "shotgun_pump2";
		const played = this._play(o, pumpKey, {
			vol: .84,
			rate: .98 + Math.random() * .1,
			jitter: .035,
			delay: .08
		});
		this._play(o, "shotgun_cock", {
			vol: .46,
			rate: 1.02 + Math.random() * .1,
			jitter: .04,
			delay: .25,
			dur: .22
		});
		if (!played) {
			this._noise(o, {
				dur: .05,
				ftype: "bandpass",
				f0: 1500,
				q: 2.6,
				vol: .38,
				delay: .12
			});
			this._noise(o, {
				dur: .08,
				ftype: "bandpass",
				f0: 2200,
				q: 2.6,
				vol: .45,
				delay: .3
			});
		}
	}
	/** One synthesized creature vocal (growl / grunt / cry) using a voice profile from ENEMY_VOICES. */
	_voice(bus, p, o = {}) {
		if (!bus || !this.ctx) return;
		const ctx = this.ctx;
		const t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD + Math.max(0, o.delay ?? 0);
		const slow = .68 + .32 * (this.world?.timeScale ?? 1);
		const dur = Math.max(.08, (o.dur ?? p.dur) * (.9 + Math.random() * .2)) / slow;
		const f = p.f * (o.pitch ?? 1) * slow * (.93 + Math.random() * .14);
		const [c0, c1, c2] = o.contour ?? [.9, 1.12, .72];
		const peakT = t0 + dur * (o.peakAt ?? .25);
		const end = t0 + dur;
		const stop = end + .06;
		const nodes = [];
		const mk = (n) => (nodes.push(n), n);
		const pitchTo = (param, mul) => {
			param.setValueAtTime(f * c0 * mul, t0);
			param.linearRampToValueAtTime(f * c1 * mul, peakT);
			param.exponentialRampToValueAtTime(Math.max(20, f * c2 * mul), end);
		};
		// throat: buzzing vocal folds + low rumble + breath, driven into distortion for grit
		const throat = mk(ctx.createGain());
		throat.gain.value = p.grit ?? 1.5;
		const osc = mk(ctx.createOscillator());
		osc.type = "sawtooth";
		pitchTo(osc.frequency, 1);
		osc.connect(throat);
		let sub = null;
		if (p.sub) {
			sub = mk(ctx.createOscillator());
			sub.type = "square";
			pitchTo(sub.frequency, .5);
			const sg = mk(ctx.createGain());
			sg.gain.value = p.sub * .5;
			sub.connect(sg);
			sg.connect(throat);
		}
		let breath = null;
		if (p.noise && this.noiseBuf) {
			breath = mk(ctx.createBufferSource());
			breath.buffer = this.noiseBuf;
			breath.loop = true;
			const ng = mk(ctx.createGain());
			ng.gain.value = p.noise * 1.4;
			breath.connect(ng);
			ng.connect(throat);
		}
		let chain = throat;
		if (this.shaper) {
			const ws = mk(ctx.createWaveShaper());
			ws.curve = this.shaper;
			throat.connect(ws);
			chain = ws;
		}
		// mouth: three resonances give each creature its own vowel / character
		const mouth = mk(ctx.createGain());
		const q = p.q ?? 5;
		const shift = o.formShift ?? 1;
		p.form.forEach((ff, i) => {
			const bp = mk(ctx.createBiquadFilter());
			bp.type = "bandpass";
			bp.frequency.value = ff * shift;
			bp.Q.value = q;
			const g = mk(ctx.createGain());
			g.gain.value = [1, .7, .4][i] * Math.sqrt(q) * 1.6;
			chain.connect(bp);
			bp.connect(g);
			g.connect(mouth);
		});
		// growl: fast flutter in loudness
		const depth = (p.raspDepth ?? 0) * (o.raspMul ?? 1);
		const rasp = mk(ctx.createGain());
		rasp.gain.value = 1 - depth * .5;
		mouth.connect(rasp);
		let lfo = null;
		if (p.rasp && depth > 0) {
			lfo = mk(ctx.createOscillator());
			lfo.type = "triangle";
			lfo.frequency.value = p.rasp * (.9 + Math.random() * .2);
			const lg = mk(ctx.createGain());
			lg.gain.value = depth * .5;
			lfo.connect(lg);
			lg.connect(rasp.gain);
		}
		const lp = mk(ctx.createBiquadFilter());
		lp.type = "lowpass";
		lp.frequency.value = p.lp ?? 5000;
		rasp.connect(lp);
		const env = mk(ctx.createGain());
		// the synth runs hot, so it is scaled down to sit level with the recorded sounds
		const vol = Math.min(1, o.vol ?? .8) * .5 * (o.gain ?? 1);
		const atk = Math.min(dur * .4, o.attack ?? .025);
		env.gain.setValueAtTime(0, t0);
		env.gain.linearRampToValueAtTime(vol, t0 + atk);
		env.gain.setValueAtTime(vol, t0 + Math.max(atk + .005, dur * (o.hold ?? .45)));
		env.gain.exponentialRampToValueAtTime(.001, end);
		env.gain.linearRampToValueAtTime(0, end + .02);
		lp.connect(env);
		env.connect(bus.input);
		for (const src of [osc, sub, lfo]) if (src) {
			src.start(t0);
			src.stop(stop);
		}
		if (breath) {
			breath.start(t0, Math.random() * 1.5);
			breath.stop(stop);
		}
		osc.onended = () => {
			for (const n of nodes) try {
				n.disconnect();
			} catch {}
		};
		this._extendBus(bus, stop);
	}
	/** The player's pain grunt: a random one of PLAYER_GRUNTS (hard hits can use the long ones), never the same twice in a row. */
	playerGrunt(dmg = 10) {
		if (!this._ok("grunt", .35)) return;
		const pool = PLAYER_GRUNTS.map((g, i) => i).filter((i) => i !== this._lastGrunt && (!PLAYER_GRUNTS[i].big || dmg >= 15));
		const i = pool[Math.floor(Math.random() * pool.length)];
		this._lastGrunt = i;
		const g = PLAYER_GRUNTS[i];
		const o = this._out(null, .12, 1);
		if (!o) return;
		this._voice(o, g.v, {
			...g.o,
			pitch: .96 + Math.random() * .08,
			vol: Math.min(1, .62 + dmg * .012),
			delay: .02
		});
		if (g.breath) this._noise(o, {
			dur: .28,
			ftype: "bandpass",
			f0: 1400,
			f1: 700,
			q: .8,
			vol: g.breath * .5,
			attack: .04,
			delay: .02 + g.o.dur * .85
		});
	}
	/** An enemy's own growl/grunt as it attacks (mood "attack") or its cry when hurt (mood "pain"). */
	vocal(enemy, mood, kind = "") {
		if (!enemy || enemy.parts?.head?.severed) return;
		const p = ENEMY_VOICES[enemy.type] || ENEMY_VOICES.ghoul;
		if (!this._ok("vox" + enemy.id, mood === "pain" ? .2 : .32)) return;
		const big = enemy.type === "fiend" || enemy.type === "juggernaut" || enemy.type === "sasquatch";
		const o = this._out({
			x: enemy.x,
			y: enemy.y + (big ? 2 : 1.5) + (enemy.leapY || 0),
			z: enemy.z
		}, .3, .95);
		if (!o) return;
		let layer;
		if (mood === "pain") {
			this._voice(o, p, {
				dur: p.painDur ?? .26,
				pitch: p.painPitch ?? 1.45,
				contour: [1.2, 1.4, .78],
				peakAt: .12,
				attack: .008,
				hold: .22,
				raspMul: p.painRasp ?? .6,
				formShift: 1.08,
				vol: .78,
				gain: (p.gain ?? 1) * (p.painGain ?? 1)
			});
			layer = p.painLayer;
		} else if (QUICK_ATTACKS.has(kind)) {
			this._voice(o, p, {
				dur: p.dur * .75,
				contour: [.92, 1.16, .8],
				peakAt: .3,
				attack: .02,
				vol: .72,
				gain: p.gain
			});
			layer = p.layer;
		} else {
			this._voice(o, p, {
				dur: p.dur * 1.35,
				pitch: .92,
				contour: [.8, 1.08, .62],
				peakAt: .35,
				attack: .05,
				hold: .55,
				formShift: .96,
				vol: .86,
				gain: p.gain
			});
			layer = p.layer;
		}
		if (layer) this._play(o, layer.key, {
			vol: layer.vol,
			rate: layer.rate,
			dur: layer.dur ?? (mood === "pain" ? .4 : .6),
			lowpass: layer.lowpass,
			jitter: .07
		});
	}
	alert(enemy) {
		const o = this._out({
			x: enemy.x,
			y: enemy.y + 1.4,
			z: enemy.z
		}, .42, .88);
		if (enemy.type === "ghoul" || enemy.type === "stalker") {
			if (!this._play(o, "monster_growl", {
				vol: .82,
				rate: enemy.type === "stalker" ? 1.25 : 1.05
			})) this._tone(o, {
				type: "sawtooth",
				f0: 210,
				f1: 110,
				dur: .75,
				vol: .22,
				shape: true
			});
		} else if (enemy.type === "knight") {
			this._play(o, "shield_parry", {
				vol: .72,
				rate: 1.1
			});
			this._play(o, "monster_growl", {
				vol: .48,
				rate: .82,
				dur: .6
			});
		} else if (enemy.type === "gargoyle" || enemy.type === "owl") this._play(o, "monster_screech", {
			vol: .85,
			rate: enemy.type === "owl" ? 1.45 : 1.08
		});
		else if (enemy.type === "wolf") this._play(o, "monster_growl", {
			vol: .9,
			rate: .72
		});
		else if (enemy.type === "warlock") {
			this._play(o, "fire_cast", {
				vol: .72,
				rate: .82
			});
			this._play(o, "monster_growl", {
				vol: .55,
				rate: .78
			});
		} else this.roar(enemy);
	}
	pain(enemy) {
		if (!this._ok("pain" + enemy.id, .26)) return;
		this.vocal(enemy, "pain");
		if (enemy.type === "knight" || enemy.type === "juggernaut") {
			const o = this._out({
				x: enemy.x,
				y: enemy.y + 1.4,
				z: enemy.z
			}, .32, .84);
			this._play(o, "shield_parry", {
				vol: .45,
				rate: .9,
				dur: .22
			});
		}
	}
	attack(enemy, kind) {
		if (!this._ok("atk" + enemy.id, .14)) return;
		this.vocal(enemy, "attack", kind);
		const o = this._out({
			x: enemy.x,
			y: enemy.y + 1.3,
			z: enemy.z
		}, .28, .86);
		if (kind === "claw" || kind === "combo" || kind === "sword" || kind === "rake" || kind === "snap") this._play(o, "sword_swing", {
			vol: .8,
			rate: kind === "combo" ? 1.2 : 1,
			delay: .18
		});
		else if (kind === "bite" || kind === "peck") this._play(o, "gore_rip", {
			vol: .72,
			rate: 1.18,
			dur: .32,
			delay: .24
		});
		else if (kind === "shoot") this._play(o, "shotgun_cock", {
			vol: .55,
			rate: 1.28,
			dur: .24
		});
		else if (kind === "buffet") this._play(o, "dash_whoosh", {
			vol: .85,
			rate: 1.1,
			delay: .3
		});
		else if (kind === "swipe" || kind === "headbutt" || kind === "slam" || kind === "haymaker" || kind === "bodycheck") {
			this._play(o, "dash_whoosh", {
				vol: .76,
				rate: .75,
				delay: .22
			});
			this._play(o, "heavy_stomp", {
				vol: .72,
				rate: .85,
				delay: .34
			});
		}
	}
	roar(enemy) {
		const o = this._out({
			x: enemy.x,
			y: enemy.y + 1.6,
			z: enemy.z
		}, .48, .96);
		const rate = enemy.type === "juggernaut" ? .78 : enemy.type === "fiend" ? .92 : 1.06;
		if (!this._play(o, "monster_roar", {
			vol: .9,
			rate,
			jitter: .06
		})) this._tone(o, {
			type: "sawtooth",
			f0: 75,
			f1: 52,
			dur: 1.05,
			vol: .4,
			shape: true,
			attack: .08
		});
	}
	die(enemy, cause) {
		const o = this._out({
			x: enemy.x,
			y: enemy.y + 1,
			z: enemy.z
		}, .42, .9);
		if (cause === "decapitated") {
			this._play(o, "gore_splat", {
				vol: .9,
				rate: .9
			});
			this._play(o, "gore_rip", {
				vol: .78,
				rate: .85,
				delay: .04
			});
			return;
		}
		const rate = enemy.type === "fiend" || enemy.type === "juggernaut" || enemy.type === "sasquatch" ? .72 : enemy.type === "knight" ? .88 : enemy.type === "gargoyle" ? 1.22 : 1.04;
		if (!this._play(o, "monster_die", {
			vol: .86,
			rate,
			jitter: .08
		})) this._tone(o, {
			type: "sawtooth",
			f0: 180,
			f1: 50,
			dur: .8,
			vol: .25,
			shape: true
		});
		this._play(o, "blunt_smash", {
			vol: .62,
			rate: .78,
			delay: .38
		});
		if (enemy.type === "knight" || enemy.type === "juggernaut") this._play(o, "shield_parry", {
			vol: .56,
			rate: .76,
			delay: .4
		});
	}
	sever(pos) {
		const o = this._out(pos, .36, .98);
		const ok = this._play(o, "bone_break", {
			vol: .92,
			rate: 1.04,
			jitter: .1
		});
		this._play(o, "gore_rip", {
			vol: .88,
			rate: 1.02,
			jitter: .1,
			delay: .015
		});
		this._play(o, "gore_splat", {
			vol: .78,
			rate: 1.08,
			jitter: .12,
			delay: .03
		});
		if (!ok) this._noise(o, {
			dur: .28,
			ftype: "bandpass",
			f0: 500,
			f1: 180,
			q: 2,
			vol: .58
		});
	}
	gib(pos) {
		const o = this._out({
			...pos,
			y: (pos.y ?? 0) + 1
		}, .52, 1.08);
		const ok = this._play(o, "gore_squish", {
			vol: .96,
			rate: .9,
			jitter: .08
		});
		this._play(o, "gore_splat", {
			vol: .92,
			rate: .88,
			jitter: .1,
			delay: .02
		});
		this._play(o, "bone_break", {
			vol: .86,
			rate: .92,
			jitter: .1,
			delay: .03
		});
		this._play(o, "gore_rip", {
			vol: .76,
			rate: .86,
			delay: .08
		});
		this._tone(o, {
			type: "sine",
			f0: 95,
			f1: 28,
			dur: .34,
			vol: .45
		});
		if (!ok) this._noise(o, {
			dur: .65,
			f0: 2600,
			f1: 100,
			vol: .6
		});
	}
	pickup(kind) {
		const o = this._out(null, .36, .78);
		if (kind === "key") {
			this._play(o, "shield_parry", {
				vol: .52,
				rate: 1.48,
				dur: .3
			});
			[
				523,
				659,
				784,
				1047
			].forEach((f, idx) => this._tone(o, {
				type: "triangle",
				f0: f,
				dur: .7,
				vol: .18,
				delay: idx * .09
			}));
		} else if (kind === "health") {
			this._tone(o, {
				type: "sine",
				f0: 440,
				f1: 660,
				dur: .3,
				vol: .22
			});
			this._tone(o, {
				type: "sine",
				f0: 660,
				f1: 880,
				dur: .4,
				vol: .18,
				delay: .1
			});
		} else if (!this._play(o, "shotgun_cock", {
			vol: .76,
			rate: 1.22,
			dur: .26
		})) this._noise(o, {
			dur: .05,
			ftype: "bandpass",
			f0: 2200,
			q: 2.5,
			vol: .38
		});
	}
	uiMove() {
		if (!this._ready() || !this._ok("uimove", .04)) return;
		const o = this._out(null, .08, .36);
		if (!this._play(o, "shotgun_dry", {
			vol: .5,
			rate: 1.45,
			jitter: .04,
			dur: .08
		})) this._tone(o, {
			type: "triangle",
			f0: 420,
			f1: 310,
			dur: .04,
			vol: .14
		});
	}
	uiSelect() {
		if (!this._ready() || !this._ok("uiselect", .05)) return;
		const o = this._out(null, .14, .52);
		if (!this._play(o, "shotgun_cock", {
			vol: .55,
			rate: 1.35,
			jitter: .03,
			dur: .14
		})) this._tone(o, {
			type: "triangle",
			f0: 540,
			f1: 680,
			dur: .07,
			vol: .18
		});
	}
};

export { MAX_ACTIVE_VOICES, SCHEDULE_LOOKAHEAD, SoundEngine };
