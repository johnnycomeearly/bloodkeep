import { AudioContext } from "three";
import { loadSettingsSync, saveSettings } from "../game/settings.js";
import { MusicDirector } from "./MusicDirector.js";
import { SFX_URLS, decodeSfxAsset } from "./sfxAssets.js";
import { VOICE_URLS } from "./voiceAssets.js";
// src/audio/SoundEngine.ts
var MAX_ACTIVE_VOICES = 28;
// player footsteps per surface (Level.footSurface): deep heavy Doc Martens boot thud + distinct surface textures
var FOOTSTEP_SURFACES = {
	// castle / tower stone flagstones: heavy deep heel thud + dry gritty sole scuff
	stone: {
		rate: .52, vol: .54, lowpass: 1350, wet: .16, thump: 58, thumpVol: .19, heavyMix: .14,
		layers: [
			{ dur: .055, ftype: "bandpass", f0: 1150, f1: 720, q: 1.5, vol: .06, delay: .022 },
			{ dur: .03, ftype: "bandpass", f0: 2100, q: 2.2, vol: .04, delay: .038, chance: .55 }
		]
	},
	// outdoor courtyard cobbles & loose gravel: deep stomp + crunchy stone grit scatter
	gravel: {
		rate: .5, vol: .5, lowpass: 1550, wet: .08, thump: 54, thumpVol: .16, heavyMix: .12,
		layers: [
			{ dur: .095, ftype: "bandpass", f0: 1650, f1: 950, q: 1.1, vol: .14, attack: .006 },
			{ dur: .048, ftype: "bandpass", f0: 2750, f1: 1850, q: 2.1, vol: .09, delay: .03 },
			{ dur: .032, ftype: "highpass", f0: 3200, q: 1.2, vol: .055, delay: .062, chance: .6 }
		]
	},
	// bone crypt & catacombs: low cavernous hollow stone thud + dark reverb + occasional dry pebble/bone rattle
	crypt: {
		rate: .47, vol: .52, lowpass: 1200, wet: .32, thump: 50, thumpVol: .22, knock: 94, knockVol: .11, heavyMix: .16,
		layers: [
			{ dur: .065, ftype: "bandpass", f0: 980, f1: 540, q: 1.8, vol: .075, delay: .018 },
			{ dur: .026, ftype: "bandpass", f0: 2400, f1: 1700, q: 3.4, vol: .05, delay: .046, chance: .45 }
		]
	},
	// blood-slicked chapel / slaughter stone: heavy damp thump + subtle sticky wet sole peel
	bloodStone: {
		rate: .5, vol: .5, lowpass: 1250, wet: .2, thump: 55, thumpVol: .18,
		layers: [
			{ dur: .075, ftype: "bandpass", f0: 880, f1: 420, q: 2.4, vol: .11, attack: .008, delay: .014 },
			{ dur: .048, ftype: "bandpass", f0: 1850, f1: 2600, q: 3.0, vol: .06, delay: .044, chance: .65 }
		]
	},
	// wading through deep blood pools: muffled submerged stomp + wet squelch & splash
	blood: {
		rate: .45, vol: .42, lowpass: 860, wet: .24, thump: 48, thumpVol: .16,
		layers: [
			{ dur: .14, ftype: "bandpass", f0: 760, f1: 310, q: 1.5, vol: .22, attack: .01 },
			{ dur: .11, ftype: "bandpass", f0: 1650, f1: 920, q: 2.4, vol: .13, delay: .028 },
			{ dur: .055, ftype: "bandpass", f0: 2500, f1: 3400, q: 3.5, vol: .07, delay: .065, chance: .7 }
		]
	},
	// thick velvet castle carpets: deep soft muffled thud + gentle fabric brush
	carpet: {
		rate: .46, vol: .34, lowpass: 620, wet: .08, thump: 48, thumpVol: .15,
		layers: [
			{ dur: .085, ftype: "lowpass", f0: 540, q: .7, vol: .09, attack: .014 },
			{ dur: .06, ftype: "bandpass", f0: 1100, f1: 720, q: 1.0, vol: .035, delay: .022, chance: .6 }
		]
	},
	// wooden walkways, ramps, drawbridge, crates: deep hollow timber boom + plank knock & occasional creak
	wood: {
		rate: .49, vol: .52, lowpass: 1120, wet: .12, thump: 62, thumpVol: .18, knock: 98, knockVol: .16, heavyMix: .1,
		layers: [
			{ dur: .085, ftype: "bandpass", f0: 360, f1: 210, q: 2.4, vol: .17 },
			{ dur: .045, ftype: "bandpass", f0: 840, f1: 520, q: 1.8, vol: .07, delay: .026 },
			{ dur: .09, ftype: "bandpass", f0: 620, f1: 440, q: 5.2, vol: .055, attack: .018, delay: .045, chance: .35 }
		]
	},
	// forest dirt, pine needles & fallen leaves: soft earthy thump + crisp leaf rustle & occasional twig snap
	forest: {
		rate: .55, vol: .38, lowpass: 920, wet: .05, thump: 52, thumpVol: .13,
		layers: [
			{ dur: .14, ftype: "bandpass", f0: 2100, f1: 1200, q: .85, vol: .13, attack: .012 },
			{ dur: .09, ftype: "highpass", f0: 2600, q: .7, vol: .08, delay: .028 },
			{ dur: .022, ftype: "bandpass", f0: 3100, f1: 1900, q: 3.4, vol: .085, delay: .048, chance: .42 }
		]
	},
	// heaven clouds: ultra-deep pillowy air puff + warm airy sweep
	cloud: {
		rate: .44, vol: .2, lowpass: 380, wet: .28, thump: 42, thumpVol: .09,
		layers: [
			{ dur: .24, ftype: "lowpass", f0: 560, f1: 280, q: .55, vol: .11, attack: .045 },
			{ dur: .16, ftype: "bandpass", f0: 880, f1: 460, q: .9, vol: .045, attack: .03, delay: .035, chance: .6 }
		]
	},
	// heaven golden marble & throne floor: deep solid heel strike + crisp shimmering marble/gold resonance
	gold: {
		rate: .53, vol: .5, lowpass: 1950, wet: .34, thump: 60, thumpVol: .18, ring: 520, ringVol: .055, heavyMix: .1,
		layers: [
			{ dur: .045, ftype: "bandpass", f0: 1900, f1: 1350, q: 2.2, vol: .085, delay: .012 },
			{ dur: .075, ftype: "bandpass", f0: 3200, f1: 2400, q: 3.8, vol: .04, delay: .026, chance: .6 }
		]
	},
	// metal grates / iron props: heavy clunk + low resonant iron ring
	metal: {
		rate: .51, vol: .5, lowpass: 1800, wet: .18, thump: 64, thumpVol: .18, knock: 165, knockVol: .12, ring: 420, ringVol: .085,
		layers: [
			{ dur: .065, ftype: "bandpass", f0: 1550, f1: 980, q: 3.2, vol: .11, delay: .01 },
			{ dur: .08, ftype: "bandpass", f0: 2700, f1: 1900, q: 4.5, vol: .065, delay: .024 }
		]
	},
	// hell volcanic rock & charred ash: deep crunchy basalt stomp + brittle cinder crackle
	hell: {
		rate: .47, vol: .52, lowpass: 1350, wet: .18, thump: 50, thumpVol: .21, heavyMix: .15,
		layers: [
			{ dur: .12, ftype: "bandpass", f0: 1180, f1: 640, q: 1.0, vol: .16, attack: .006 },
			{ dur: .05, ftype: "bandpass", f0: 2350, f1: 1450, q: 2.2, vol: .085, delay: .034 },
			{ dur: .03, ftype: "highpass", f0: 3400, q: 1.5, vol: .06, delay: .058, chance: .55 }
		]
	}
};
// injury and attack sounds (player and enemies): heard over the fight music
var COMBAT_SFX_EVENTS = new Set([
	"player:hurt", "player:die", "player:sever", "player:eliminated", "player:ignite", "player:scream", "weapon:fire", "sword:swing", "sword:hit", "sword:block", "harpoon:fire", "harpoon:hook", "harpoon:fling",
	"enemy:pain", "enemy:attack", "enemy:lunge", "enemy:roar", "enemy:charge", "enemy:crash", "enemy:whiff", "enemy:die", "enemy:sever",
	"enemy:cast", "enemy:howl", "enemy:spit", "enemy:pound", "enemy:screech", "enemy:splat", "enemy:gib", "enemy:armorBreak",
	"exec:start", "exec:hit", "pellet:flesh", "projectile:spawn", "projectile:impact", "shockwave:spawn"
]);
// extra voices only combat sounds may use when the mix is full, and how much louder they get under full fight music
var COMBAT_EXTRA_VOICES = 12;
var COMBAT_FIGHT_BOOST = .3;
var SCHEDULE_LOOKAHEAD = .005;
var MAX_HEARING_DIST = 44;
var HEARING_FADEOUT_START = 24;
function computeDistanceGain(dist) {
	if (!Number.isFinite(dist) || dist < 0) return 1;
	if (dist >= MAX_HEARING_DIST) return 0;
	const base = Math.min(1.58, 1.52 / (1 + dist * .15));
	if (dist <= HEARING_FADEOUT_START) return base;
	const t = (dist - HEARING_FADEOUT_START) / (MAX_HEARING_DIST - HEARING_FADEOUT_START);
	const fade = Math.cos(t * Math.PI * .5);
	return base * fade * fade;
}
/**
 * Each enemy's own voice: real creature recordings (CC0, see CREDITS.md) for the growl/grunt when it
 * ATTACKS and the cry when HURT. The clips are in voiceAssets.js as v_<type>_a<n> (attack) / v_<type>_p<n> (hurt).
 * rate = playback speed (below 1 = deeper/bigger), lowpass = muffling (knight's helmet), vol = loudness.
 */
var ENEMY_VOICE_TUNING = {
	ghoul: { rate: 1, vol: .8 },
	knight: { rate: .92, vol: .8, lowpass: 2200 },
	archer: { rate: 1.08, vol: .75 },
	fiend: { rate: .85, vol: .9 },
	stalker: { rate: 1, vol: .75 },
	warlock: { rate: .95, vol: .8 },
	juggernaut: { rate: .78, vol: .95 },
	gargoyle: { rate: .95, vol: .8 },
	wolf: { rate: 1, vol: .85 },
	owl: { rate: 1.05, vol: .7 },
	sasquatch: { rate: .9, vol: .9 },
	// angels: sung notes (attacks) and female cries (hurt) with a long cathedral reverb built into the clips; never cut short
	angel: { rate: 1, vol: .9, wet: .7, dur: 3.2 },
	// cherubs: real babies, laughing as they attack and crying when hurt (played whole, at their own pitch)
	cherub: { rate: 1, vol: .8, dur: 1.6 },
	satan: { rate: .72, vol: 1, lowpass: 2600 },
	husk: { rate: .96, vol: .8 },
	brute: { rate: .8, vol: .9 },
	crawler: { rate: 1.08, vol: .8 }
};
var ENEMY_VOICES = {};
for (const key of Object.keys(VOICE_URLS)) {
	const m = /^v_([a-z]+)_(a|p)\d+$/.exec(key);
	if (!m) continue;
	const v = ENEMY_VOICES[m[1]] ||= { attack: [], pain: [] };
	v[m[2] === "a" ? "attack" : "pain"].push(key);
}
// The player's pain grunts: real recordings of male voice actors (CC0, see CREDITS.md), keys in voiceAssets.js.
// "hard" ones are longer and only used for hits of 15+ damage.
var PLAYER_GRUNTS = Object.keys(VOICE_URLS).filter((k) => k.startsWith("pgrunt")).map((key) => ({ key, big: key.includes("hard") }));
// quick strikes get a short bark; big swings / charges get a longer, deeper effort growl
var QUICK_ATTACKS = new Set(["claw", "bite", "peck", "snap", "rake", "sword", "combo", "shoot", "buffet", "blink", "cast", "spit"]);
var SoundEngine = class {
	constructor(world) {
		this.ctx = null;
		this.enabled = true;
		this.muted = false;
		this.audioVolume = 1;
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
		this.audioVolume = saved.audioVolume ?? 1;
		this.musicVolume = saved.musicVolume;
		this.music = new MusicDirector(world, this.musicVolume);
		this._bind();
	}
	setMuted(muted, persist = true) {
		this.muted = muted;
		if (!muted && this.audioVolume <= 0) this.audioVolume = 1;
		if (persist) saveSettings({ muted, audioVolume: this.audioVolume });
		if (this.master && this.ctx) {
			const now = this.ctx.currentTime;
			this.master.gain.cancelScheduledValues(now);
			this.master.gain.setTargetAtTime(muted ? 0 : .78 * this.audioVolume, now, .025);
		}
	}
	setAudioVolume(vol, persist = true) {
		const clamped = Math.max(0, Math.min(1, Math.round(vol * 100) / 100));
		this.audioVolume = clamped;
		this.muted = clamped <= 0;
		if (persist) saveSettings({ audioVolume: clamped, muted: this.muted });
		if (this.master && this.ctx) {
			const now = this.ctx.currentTime;
			this.master.gain.cancelScheduledValues(now);
			this.master.gain.setTargetAtTime(this.muted ? 0 : .78 * clamped, now, .025);
		}
		return clamped;
	}
	setMusicVolume(vol, persist = true) {
		const clamped = Math.max(0, Math.min(1, Math.round(vol * 100) / 100));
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
		master.gain.value = this.muted ? 0 : .78 * this.audioVolume;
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
		const entries = Object.entries({ ...SFX_URLS, ...VOICE_URLS });
		for (const [key, url] of entries) decodeSfxAsset(ctx, url).then((buf) => {
			if (this.ctx === ctx) this.samples.set(key, buf);
		}).catch(() => {});
	}
	_listenerPlayer() {
		const w = this.world;
		const perPlayer = !!(w.onlineRole || w.deathmatch);
		const slot = typeof w.localSlot === "number" ? w.localSlot : 0;
		const local = perPlayer
			? (w.localPlayer || w.allPlayers?.[slot] || w.player)
			: w.player;
		if (w.deathmatch && local && !local.alive && typeof w.spectateSlot === "number" && w.spectateSlot >= 0) {
			return w.allPlayers?.[w.spectateSlot] || local;
		}
		return local || w.player;
	}
	_isPersonalEventLocal(ev, { allowKiller = false } = {}) {
		if (!(this.world.onlineRole || this.world.deathmatch)) return true;
		const listener = this._listenerPlayer();
		const lid = typeof listener?.id === "number" ? listener.id : (this.world.localSlot ?? 0);
		const pid = typeof ev?.playerIndex === "number"
			? ev.playerIndex
			: (typeof ev?.player?.id === "number" ? ev.player.id : null);
		if (pid === lid) return true;
		if (allowKiller && typeof ev?.killerIndex === "number" && ev.killerIndex === lid) return true;
		if (allowKiller && typeof ev?.attackerIndex === "number" && ev.attackerIndex === lid) return true;
		return false;
	}
	_shouldDuckForEvent(payload) {
		if (!(this.world.onlineRole || this.world.deathmatch)) return true;
		const listener = this._listenerPlayer();
		if (!listener) return false;
		const lid = typeof listener.id === "number" ? listener.id : (this.world.localSlot ?? 0);
		if (typeof payload?.playerIndex === "number" && payload.playerIndex === lid) return true;
		if (typeof payload?.killerIndex === "number" && payload.killerIndex === lid) return true;
		if (typeof payload?.attackerIndex === "number" && payload.attackerIndex === lid) return true;
		const src = payload?.enemy || payload?.player || (typeof payload?.playerIndex === "number" ? this.world.allPlayers?.[payload.playerIndex] : null) || payload;
		const sx = typeof payload?.x === "number" ? payload.x : src?.x;
		const sz = typeof payload?.z === "number" ? payload.z : src?.z;
		if (!Number.isFinite(sx) || !Number.isFinite(sz)) return false;
		return Math.hypot(sx - listener.x, sz - listener.z) <= 26;
	}
	_sourcePosForPlayer(ev) {
		if (!ev || typeof ev !== "object") return null;
		const idx = typeof ev.playerIndex === "number" ? ev.playerIndex : (typeof ev.player?.id === "number" ? ev.player.id : null);
		if (idx === null) return null;
		const listener = this._listenerPlayer();
		if (listener && idx === listener.id) return null;
		const pl = ev.player || this.world.allPlayers?.[idx];
		const px = pl && Number.isFinite(pl.x) ? pl.x : ev.x;
		const py = pl && Number.isFinite(pl.y) ? pl.y : (ev.y ?? 0);
		const pz = pl && Number.isFinite(pl.z) ? pl.z : ev.z;
		if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
		return { x: px, y: py + 1.2, z: pz };
	}
	_out(pos, wet = .25, gain = 1, holdSec = .8) {
		const ctx = this.ctx;
		if (!ctx || !this.dry || !this.verb) return null;
		let dist = 0;
		let distGain = 1;
		if (pos) {
			const pl = this._listenerPlayer();
			dist = Math.hypot(pos.x - pl.x, (pos.y ?? 1.2) - (pl.eyeY ?? ((pl.y ?? 0) + 1.5)), pos.z - pl.z);
			distGain = computeDistanceGain(dist);
			if (distGain <= .002) return null;
		}
		if (this.activeVoices >= MAX_ACTIVE_VOICES + (this._combatSfx ? COMBAT_EXTRA_VOICES : 0)) return null;
		this.activeVoices++;
		const nodes = [];
		const g = ctx.createGain();
		let scaledGain = gain * (this._combatSfx ? 1 + COMBAT_FIGHT_BOOST * this.music.fightAmount() : 1);
		let scaledWet = wet;
		let tail = g;
		if (pos) {
			scaledGain = gain * distGain;
			scaledWet = wet * (.42 + .85 * Math.min(1, dist / 14));
			const p = ctx.createPanner();
			p.panningModel = "equalpower";
			p.distanceModel = "inverse";
			p.refDistance = 1.4;
			p.rolloffFactor = 1.6;
			p.maxDistance = MAX_HEARING_DIST;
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
		const audioScale = this.world.getAudioSlowMo ? this.world.getAudioSlowMo().scale : this.world.timeScale;
		const slowPitch = .68 + .32 * audioScale;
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
	// One dry wing "flap": a short cloth-like thump. Faster & snappier on takeoff / while holding fly.
	_flap(o, v = 1, speedMult = 1) {
		if (!o) return;
		const spd = Math.max(.75, Math.min(1.6, speedMult || 1));
		const pv = (.94 + Math.random() * .12) * (1 + (spd - 1) * .28);
		const dur = .09 / Math.min(1.45, spd);
		this._noise(o, {
			dur,
			ftype: "bandpass",
			f0: 620 * pv,
			f1: 380 * (1 + (spd - 1) * .18),
			q: .9,
			vol: .5 * v,
			attack: .004
		});
		this._tone(o, {
			type: "sine",
			f0: 95 * pv,
			f1: 55,
			dur,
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
		const audioScale = this.world.getAudioSlowMo ? this.world.getAudioSlowMo().scale : this.world.timeScale;
		src.playbackRate.value = (.68 + .32 * audioScale) * (1.05 + Math.random() * .15);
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
		const ctx = this.ctx, pl = this._listenerPlayer();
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
		const audioScale = this.world.getAudioSlowMo ? this.world.getAudioSlowMo().scale : this.world.timeScale;
		const slowPitch = .68 + .32 * audioScale;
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
		this._endPlayerBurnLoop();
	}
	/** Continuous crackling fire sound around the player while burning from lava. */
	_playerBurnLoop() {
		const ctx = this.ctx;
		if (!ctx || !this.dry) return;
		const players = this.world.players || [this.world.player];
		let maxBurn = 0;
		for (const pl of players) if (pl && pl.alive && pl.burnT > maxBurn) maxBurn = pl.burnT;
		if (maxBurn > .05) {
			if (!this.playerBurnVoice) {
				const src = ctx.createBufferSource();
				src.buffer = this._crackleBuffer();
				src.loop = true;
				src.playbackRate.value = 1.12;
				const bp = ctx.createBiquadFilter();
				bp.type = "bandpass";
				bp.frequency.value = 1150;
				bp.Q.value = .65;
				const gain = ctx.createGain();
				gain.gain.value = 0;
				src.connect(bp);
				bp.connect(gain);
				gain.connect(this.dry);
				src.start(ctx.currentTime, Math.random() * 1.8);
				this.playerBurnVoice = { src, bp, gain };
			}
			const intensity = Math.min(1, maxBurn / 1.3);
			this.playerBurnVoice.gain.gain.setTargetAtTime(.46 * intensity, ctx.currentTime, .08);
		} else if (this.playerBurnVoice) {
			this._endPlayerBurnLoop();
		}
	}
	_endPlayerBurnLoop() {
		const v = this.playerBurnVoice;
		if (!v) return;
		this.playerBurnVoice = null;
		const t = this.ctx ? this.ctx.currentTime : 0;
		try {
			v.gain.gain.cancelScheduledValues(t);
			v.gain.gain.setTargetAtTime(0, t, .06);
			v.src.stop(t + .32);
		} catch {}
		v.src.onended = () => {
			for (const n of [v.src, v.bp, v.gain]) try {
				n.disconnect();
			} catch {}
		};
	}
	/** Faint crackle from the two nearest torches / braziers within a few metres. */
	_torchLoops(dt) {
		const ctx = this.ctx, pl = this._listenerPlayer(), now = ctx.currentTime;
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
		this._playerBurnLoop();
		const p = this._listenerPlayer();
		const ctx = this.ctx;
		const listener = ctx.listener;
		if (this.slowMoFilter) {
			const s = this.world.getAudioSlowMo ? this.world.getAudioSlowMo().strength : this.world.slowMoStrength;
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
			const combat = COMBAT_SFX_EVENTS.has(evt);
			this.unsubs.push(bus.on(evt, (payload) => {
				if (!this._ready()) return;
				if (!combat) return fn(payload);
				// injury / attack sounds: dip the music only when relevant to this listener
				const nearOrLocal = this._shouldDuckForEvent(payload);
				if (nearOrLocal) {
					this.music._duckClear?.();
					this.music.duck();
				}
				this._combatSfx = nearOrLocal;
				try {
					fn(payload);
				} finally {
					this._combatSfx = false;
				}
			}));
		};
		on("weapon:fire", (ev) => this.shotgun(this._sourcePosForPlayer(ev)));
		on("weapon:pump", (ev) => this.pump(this._sourcePosForPlayer(ev)));
		on("harpoon:draw", (ev) => {
			if (!this._isPersonalEventLocal(ev)) return;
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
		on("harpoon:fire", (ev) => {
			const o = this._out(this._sourcePosForPlayer(ev), .24, .92);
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
		on("world:slowmo", (ev) => {
			if (!this._isPersonalEventLocal(ev)) return;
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
		on("harpoon:ready", (ev) => {
			if (!this._isPersonalEventLocal(ev)) return;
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
		on("weapon:dry", (ev) => {
			if (!this._isPersonalEventLocal(ev)) return;
			const o = this._out(this._sourcePosForPlayer(ev), .12, .75);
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
		on("player:step", (ev) => {
			const pid = ev?.playerIndex || 0;
			if (!this._ok("step_" + pid, .15)) return;
			const pl = ev?.player || this.world.allPlayers?.[pid] || this.world.player, lvl = this.world.level;
			const surface = lvl && lvl.footSurface ? lvl.footSurface(pl.x, pl.z, pl.y) : "stone";
			const S = FOOTSTEP_SURFACES[surface] || FOOTSTEP_SURFACES.stone;
			const o = this._out(this._sourcePosForPlayer(ev), S.wet, .18);
			// Left/right foot gait alternation + non-repeating sample choice + organic per-step variation
			this.stepFoot = (this.stepFoot || 0) ^ 1;
			const footPitch = this.stepFoot ? 1.045 : .955;
			const footBright = this.stepFoot ? 1.08 : .92;
			const stepKeys = ["step1", "step2", "step3"];
			const prevIdx = this.lastStepSample ?? -1;
			let pick = Math.floor(Math.random() * stepKeys.length);
			if (pick === prevIdx) pick = (pick + 1 + Math.floor(Math.random() * (stepKeys.length - 1))) % stepKeys.length;
			this.lastStepSample = pick;
			const key = stepKeys[pick];
			const rateVar = S.rate * footPitch * (.88 + Math.random() * .24);
			const volVar = S.vol * (.86 + Math.random() * .28);
			const lpVar = S.lowpass * footBright * (.8 + Math.random() * .4);
			// Heavy lower-pitched Doc Martens boot strike colored by the surface
			if (!this._play(o, key, {
				vol: volVar,
				rate: rateVar,
				jitter: .04,
				lowpass: lpVar
			})) this._noise(o, {
				dur: .09,
				ftype: "lowpass",
				f0: 210 + Math.random() * 90,
				vol: .16
			});
			// Occasional subtle low-end stomp transient on hard surfaces for richer step-to-step variety
			if (S.heavyMix && Math.random() < .42) {
				this._play(o, "heavy_stomp", {
					vol: S.heavyMix * (.75 + Math.random() * .5),
					rate: .52 + Math.random() * .16,
					dur: .16,
					lowpass: Math.min(680, lpVar)
				});
			}
			// Weighty low-frequency boot heel thump
			if (S.thump) {
				const f0 = S.thump * footPitch * (.88 + Math.random() * .24);
				this._tone(o, {
					type: "sine",
					f0,
					f1: f0 * .52,
					dur: .075 + Math.random() * .035,
					vol: (S.thumpVol || .15) * (.85 + Math.random() * .3)
				});
			}
			// Distinct per-surface texture layers (scuff, gravel grit, leaf crunch, twig snap, blood squelch, carpet brush, wood creak, cinder crackle)
			for (const n of S.layers) {
				if (n.chance !== undefined && Math.random() > n.chance) continue;
				const f0 = n.f0 * footBright * (.82 + Math.random() * .36);
				const f1 = n.f1 ? n.f1 * (.82 + Math.random() * .36) : undefined;
				const delay = (n.delay || 0) * (.75 + Math.random() * .55) + (this.stepFoot ? .005 : 0);
				this._noise(o, {
					dur: n.dur * (.8 + Math.random() * .42),
					ftype: n.ftype,
					f0,
					f1,
					q: (n.q || 1) * (.85 + Math.random() * .3),
					vol: n.vol * (.8 + Math.random() * .4),
					attack: n.attack,
					delay
				});
			}
			// Hollow wood/crypt/metal knock resonance
			if (S.knock) {
				const k0 = S.knock * footPitch * (.88 + Math.random() * .24);
				this._tone(o, {
					type: "triangle",
					f0: k0,
					f1: k0 * .58,
					dur: .085 + Math.random() * .03,
					vol: (S.knockVol || .11) * (.85 + Math.random() * .3)
				});
			}
			// Metallic / golden marble subtle harmonic ring
			if (S.ring) {
				const r0 = S.ring * (.9 + Math.random() * .2);
				this._tone(o, {
					type: "sine",
					f0: r0,
					f1: r0 * .94,
					dur: .11 + Math.random() * .04,
					vol: (S.ringVol || .06) * (.8 + Math.random() * .4),
					delay: .006
				});
			}
		});
		on("player:pitfall", (ev) => {
			const o = this._out(this._sourcePosForPlayer(ev), .45, .85);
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
		on("player:acidEnter", ({ x, y, z, speed }) => {
			const o = this._out({ x, y, z }, .22, .92);
			const s = Math.min(1.25, .6 + (speed || 0) * .06);
			this._noise(o, { dur: .34, ftype: "bandpass", f0: 950, f1: 320, q: 1.1, vol: .42 * s, attack: .006 });
			this._noise(o, { dur: .52, ftype: "bandpass", f0: 3600, f1: 1500, q: 1.8, vol: .36 * s, attack: .015 });
			this._tone(o, { type: "sine", f0: 190, f1: 85, dur: .18, vol: .18 * s });
		});
		on("acid:sizzle", ({ x, y, z }) => {
			if (!this._ok("acidSizzle", .16)) return;
			const o = this._out({ x, y, z }, .18, .76);
			this._noise(o, { dur: .32, ftype: "bandpass", f0: 3400, f1: 1450, q: 2.1, vol: .32, attack: .01 });
			this._noise(o, { dur: .2, ftype: "bandpass", f0: 1200, f1: 580, q: 3.2, vol: .16, attack: .015, delay: .04 });
		});
		on("player:land", (ev) => {
			const pid = ev?.playerIndex || 0;
			if (!this._ok("land_" + pid, .09)) return;
			const speed = ev?.speed || 6;
			const heavyFlight = !!ev?.heavyFlightLand;
			const fromFlight = !!ev?.fromFlight;
			const intensity = ev?.intensity ?? .7;
			const pl = ev?.player || this.world.allPlayers?.[pid] || this.world.player, lvl = this.world.level;
			const surface = lvl && lvl.footSurface ? lvl.footSurface(pl.x, pl.z, pl.y) : "stone";
			const plan = planPlayerLandAudio({ speed, heavyFlight, fromFlight, intensity, surface });
			const o = this._out(this._sourcePosForPlayer(ev), plan.wet, plan.gain);
			const playedStomp = this._play(o, "heavy_stomp", plan.stomp);
			if (!playedStomp && plan.fallbackTone) this._tone(o, plan.fallbackTone);
			for (const tone of plan.tones) this._tone(o, tone);
			for (const noise of plan.noises) this._noise(o, noise);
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
		on("player:wingFlap", (ev) => {
			const pid = ev?.playerIndex || 0;
			if (!this._ok("wingFlap_" + pid, .1)) return;
			this._flap(this._out(this._sourcePosForPlayer(ev), .12, 1), 1.6, ev?.speedMult || 1);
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
		on("player:ignite", (ev) => {
			const pid = ev?.playerIndex || 0;
			if (!this._ok("playerIgnite_" + pid, .25)) return;
			const o = this._out(this._sourcePosForPlayer(ev), .26, .96);
			this._play(o, "fire_cast", { vol: .95, rate: .82 });
			this._crackleBurst(o, .95, 1.15);
			this._noise(o, { dur: .65, ftype: "bandpass", f0: 2600, f1: 700, q: 1.4, vol: .44, attack: .01 });
			this._tone(o, { type: "sawtooth", f0: 135, f1: 48, dur: .35, vol: .2, attack: .01, shape: true });
		});
		on("player:scream", (ev) => {
			this.playerScream(ev?.playerIndex ?? 0, this._sourcePosForPlayer(ev));
		});
		on("player:hurt", (ev) => {
			const { dmg = 0, kind, playerIndex = 0 } = ev || {};
			if (!this._ok("hurt_" + playerIndex, .08)) return;
			const srcPos = this._sourcePosForPlayer(ev);
			if (kind === "fire") {
				const o = this._out(srcPos, .16, .74);
				this._crackleBurst(o, .55, .32);
				this._noise(o, { dur: .24, ftype: "bandpass", f0: 2200, f1: 950, q: 1.8, vol: .24, attack: .01 });
				return;
			}
			const o = this._out(srcPos, .18, .86);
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
			this.playerGrunt(dmg, srcPos, playerIndex);
		});
		on("player:sever", ({ x, y, z }) => {
			if (this._ok("psever", .06)) this.sever({ x, y, z });
		});
		on("player:eliminated", (ev) => {
			if (!this._isPersonalEventLocal(ev, { allowKiller: true })) return;
			const o = this._out(null, .45, .75);
			this._tone(o, { type: "sawtooth", f0: 130, f1: 42, dur: .65, vol: .22, shape: true });
			this._tone(o, { type: "triangle", f0: 260, f1: 110, dur: .5, vol: .16, delay: .04 });
		});
		on("player:die", (ev) => {
			const o = this._out(this._sourcePosForPlayer(ev), .48, .92);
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
		on("exec:start", (ev) => {
			const kind = ev?.kind;
			const o = this._out(this._sourcePosForPlayer(ev), .14, .7);
			if (kind === "stomp" || kind === "curbstomp") this._play(o, "dash_whoosh", {
				vol: .58,
				rate: .82
			});
			else this._play(o, "sword_swing", {
				vol: .72,
				rate: 1.18
			});
		});
		on("exec:hit", (ev) => {
			const { kind, last, x, y, z } = ev || {};
			if (kind === "point_blank" && last) {
				this.shotgun(this._sourcePosForPlayer(ev));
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
		on("blood:footprint", (ev) => {
			if (ev?.silent) return;
			const pid = ev?.playerIndex || 0;
			if (!this._ok("bfp_" + pid, .14)) return;
			const pos = this._sourcePosForPlayer(ev);
			if (pos) {
				const pl = this._listenerPlayer();
				if (Math.hypot(pos.x - pl.x, pos.z - pl.z) > 12) return;
			}
			const o = this._out(pos, .08, .24);
			const vol = .12 + .16 * Math.min(1, Math.max(0, ev?.alpha ?? .6));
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
		on("sword:swing", (ev) => {
			const pid = ev?.playerIndex || 0;
			if (!this._ok("swordSwing_" + pid, .18)) return;
			const o = this._out(this._sourcePosForPlayer(ev), .12, .9);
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
		// hell stalactites: a rocky crack when one breaks loose, a heavy crash when it lands
		on("stalactite:crack", ({ x, y, z }) => {
			if (!this._ok("stalCrack", .15)) return;
			const o = this._out({ x, y, z }, .14, 1);
			this._noise(o, { dur: .45, ftype: "bandpass", f0: 2400, f1: 700, q: 1.4, vol: .5, attack: .002 });
		});
		on("stalactite:shatter", ({ x, y, z }) => {
			if (!this._ok("stalShatter", .08)) return;
			const o = this._out({ x, y, z }, .14, 1);
			this._noise(o, { dur: .5, ftype: "lowpass", f0: 1600, f1: 160, q: .9, vol: .85, attack: .002 });
			this._tone(o, { type: "sine", f0: 95, f1: 38, dur: .3, vol: .6, attack: .002 });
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
		on("pickup:take", (item) => {
			if (!this._isPersonalEventLocal(item)) return;
			this.pickup(item?.kind);
		});
		on("ammo:gain", (ev) => {
			if (!this._isPersonalEventLocal(ev)) return;
			this.pickup("shells");
		});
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
	shotgun(pos = null) {
		const o = this._out(pos, .52, 1.08);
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
	pump(pos = null) {
		const o = this._out(pos, .24, .82);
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
	/** The player's own grunt when hit: a random real recording (harder ones for hits of 15+), never the same twice in a row. */
	playerGrunt(dmg = 0, pos = null, playerIndex = 0) {
		if (!this._ok("pgrunt_" + (playerIndex || 0), .22)) return;
		const pool = dmg >= 15 ? ["pgrunt_hard1", "pgrunt_hard2", "pgrunt_hard3", "pgrunt_hard4"] : ["pgrunt1", "pgrunt2", "pgrunt3", "pgrunt4", "pgrunt5", "pgrunt6", "pgrunt7", "pgrunt8", "pgrunt9", "pgrunt10"];
		const choices = pool.filter((k) => k !== this._lastGrunt && this.samples.has(k));
		if (!choices.length) return;
		const key = choices[Math.floor(Math.random() * choices.length)];
		this._lastGrunt = key;
		const o = this._out(pos, .12, .95);
		this._play(o, key, {
			vol: dmg >= 15 ? .95 : .85,
			jitter: .04
		});
	}
	/** Agonized burning scream when falling into lava: layers real male yell recordings with a strained formant-filtered vocal cry. */
	playerScream(playerIndex = 0, pos = null) {
		if (!this._ok("pscream_" + (playerIndex || 0), 1.4)) return;
		const ctx = this.ctx;
		if (!ctx) return;
		const o = this._out(pos, .32, 1.0);
		if (!o) return;
		const hardPool = ["pgrunt_hard1", "pgrunt_hard2", "pgrunt_hard3", "pgrunt_hard4"].filter((k) => this.samples.has(k));
		const pitchShift = playerIndex === 1 ? 1.07 : 1;
		if (hardPool.length) {
			const k1 = hardPool[Math.floor(Math.random() * hardPool.length)];
			const rest = hardPool.filter((k) => k !== k1);
			const k2 = rest.length ? rest[Math.floor(Math.random() * rest.length)] : k1;
			this._play(o, k1, { vol: 1.0, rate: (1.16 + Math.random() * .08) * pitchShift });
			this._play(o, k2, { vol: .82, rate: (1.02 + Math.random() * .08) * pitchShift, delay: .26 });
		}
		// Formant-filtered strained vocal scream (glottal sawtooth + throat rasp through "AH" vowel formants)
		const t0 = ctx.currentTime + SCHEDULE_LOOKAHEAD;
		const dur = 1.25;
		const osc = ctx.createOscillator();
		osc.type = "sawtooth";
		const fBase = (340 + Math.random() * 45) * pitchShift;
		osc.frequency.setValueAtTime(fBase * .88, t0);
		osc.frequency.exponentialRampToValueAtTime(fBase * 1.38, t0 + .14);
		osc.frequency.exponentialRampToValueAtTime(fBase * 1.18, t0 + .68);
		osc.frequency.exponentialRampToValueAtTime(fBase * .68, t0 + dur);
		const vib = ctx.createOscillator();
		vib.frequency.value = 15 + Math.random() * 4;
		const vibG = ctx.createGain();
		vibG.gain.value = 18;
		vib.connect(vibG);
		vibG.connect(osc.frequency);
		const env = ctx.createGain();
		env.gain.setValueAtTime(.0001, t0);
		env.gain.linearRampToValueAtTime(.34, t0 + .055);
		env.gain.setValueAtTime(.3, t0 + .45);
		env.gain.exponentialRampToValueAtTime(.0008, t0 + dur);
		const formants = [
			{ f: 780 * pitchShift, q: 4.5, g: 1.0 },
			{ f: 1380 * pitchShift, q: 5.5, g: .72 },
			{ f: 2650 * pitchShift, q: 6.5, g: .42 }
		];
		const nodes = [osc, vib, vibG, env];
		for (const fm of formants) {
			const bp = ctx.createBiquadFilter();
			bp.type = "bandpass";
			bp.frequency.setValueAtTime(fm.f * 1.08, t0);
			bp.frequency.exponentialRampToValueAtTime(fm.f * .9, t0 + dur);
			bp.Q.value = fm.q;
			const fg = ctx.createGain();
			fg.gain.value = fm.g;
			osc.connect(bp);
			bp.connect(fg);
			fg.connect(env);
			nodes.push(bp, fg);
		}
		if (this.shaper) {
			env.connect(this.shaper);
			const sg = ctx.createGain();
			sg.gain.value = .62;
			this.shaper.connect(sg);
			sg.connect(o.input);
			nodes.push(sg);
		} else {
			env.connect(o.input);
		}
		// Breathy vocal scream rasp
		this._noise(o, { dur: .95, ftype: "bandpass", f0: 2100 * pitchShift, f1: 1200 * pitchShift, q: 2.2, vol: .16, attack: .04 });
		osc.start(t0);
		vib.start(t0);
		osc.stop(t0 + dur + .04);
		vib.stop(t0 + dur + .04);
		osc.onended = () => {
			for (const n of nodes) try {
				n.disconnect();
			} catch {}
		};
		this._extendBus(o, t0 + dur + .08);
	}
	/** An enemy's own growl/grunt as it attacks (mood "attack") or its cry when hurt (mood "pain"): a random real recording. */
	vocal(enemy, mood, kind = "") {
		if (!enemy || enemy.parts?.head?.severed) return;
		const v = ENEMY_VOICES[enemy.type] || ENEMY_VOICES.ghoul;
		const pool = v && (mood === "pain" ? v.pain : v.attack);
		if (!pool || !pool.length) return;
		if (!this._ok("vox" + enemy.id, mood === "pain" ? .2 : .32)) return;
		// random clip, but not the one this type just used
		const last = (this._lastVox ||= {})[enemy.type + mood];
		const choices = pool.length > 1 ? pool.filter((k) => k !== last) : pool;
		const key = choices[Math.floor(Math.random() * choices.length)];
		this._lastVox[enemy.type + mood] = key;
		const t = ENEMY_VOICE_TUNING[enemy.type] || {};
		const big = enemy.type === "fiend" || enemy.type === "juggernaut" || enemy.type === "sasquatch";
		const heavy = mood === "attack" && !QUICK_ATTACKS.has(kind);
		const o = this._out({
			x: enemy.x,
			y: enemy.y + (big ? 2 : 1.5) + (enemy.leapY || 0),
			z: enemy.z
		}, t.wet ?? .3, .95);
		this._play(o, key, {
			vol: (t.vol ?? .8) * (heavy ? 1.08 : 1),
			// heavy swings / charges sound a bit deeper and longer; quick strikes are cut short
			rate: (t.rate ?? 1) * (heavy && !t.dur ? .93 : 1),
			dur: t.dur ?? (mood === "pain" ? .7 : heavy ? 1.1 : .75),
			lowpass: t.lowpass,
			jitter: .06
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
		if (enemy && enemy.type === "satan" && enemy.cutscene) {
			// Heaven throne-room grab: unattenuated, thunderous double-layered demonic roar
			const o = this._out(null, .55, 2.25, 2.6);
			const played = this._play(o, "monster_roar", {
				vol: 2.0,
				rate: .56,
				jitter: .02
			});
			this._play(o, "monster_roar", {
				vol: 1.5,
				rate: .42,
				jitter: .02,
				delay: .04
			});
			// Deep resonant sub-growl layer for extra chest-rattling punch
			this._tone(o, {
				type: "sawtooth",
				f0: 70,
				f1: 34,
				dur: 1.55,
				vol: played ? .55 : .95,
				shape: true,
				attack: .06
			});
			return;
		}
		if (enemy && enemy.type === "satan") {
			const o = this._out({
				x: enemy.x,
				y: enemy.y + 4.5,
				z: enemy.z
			}, .55, 1.45, 2.0);
			const played = this._play(o, "monster_roar", {
				vol: 1.4,
				rate: .62,
				jitter: .04
			});
			this._play(o, "monster_roar", {
				vol: .95,
				rate: .48,
				jitter: .03,
				delay: .05
			});
			if (!played) this._tone(o, {
				type: "sawtooth",
				f0: 68,
				f1: 38,
				dur: 1.3,
				vol: .65,
				shape: true,
				attack: .07
			});
			return;
		}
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

function planPlayerLandAudio({ speed = 6, heavyFlight = false, fromFlight = false, intensity = .7, surface = "stone", rand = Math.random } = {}) {
	const S = FOOTSTEP_SURFACES[surface] || FOOTSTEP_SURFACES.stone;
	const r = typeof rand === "function" ? rand : () => .5;
	const isFlightLand = !!(heavyFlight || fromFlight);
	const wet = isFlightLand ? .18 : Math.max(.14, S.wet);
	const gain = heavyFlight ? 1.32 : isFlightLand ? 1.08 : .42;
	const v = Math.max(.22, Math.min(.68, speed * .058));
	const tones = [];
	const noises = [];
	let stomp;
	let fallbackTone = null;
	if (isFlightLand) {
		// Landing from flying plays ONLY a loud, deep impact thud (no dust/scatter noise, no surface knock, no bright harmonic)
		const effIntensity = heavyFlight ? intensity : Math.max(.35, intensity || .4);
		const thudScale = .95 + .45 * effIntensity;
		const surfMult = surface === "cloud" ? .78 : surface === "carpet" ? .92 : 1;
		stomp = {
			vol: 1.5 * thudScale * surfMult,
			rate: Math.max(.38, Math.min(.52, S.rate * (.52 + r() * .05))),
			lowpass: 185,
			dur: .42
		};
		fallbackTone = {
			type: "sine",
			f0: 76,
			f1: 22,
			dur: .36,
			vol: .95 * thudScale * surfMult,
			attack: .004
		};
		tones.push({
			type: "sine",
			f0: 88,
			f1: 24,
			dur: .34,
			vol: .95 * thudScale * surfMult,
			attack: .004
		});
	} else {
		stomp = {
			vol: v * .74 * (surface === "cloud" ? .45 : surface === "carpet" ? .68 : 1),
			rate: S.rate * (1.35 + r() * .2),
			lowpass: S.lowpass * 1.15,
			dur: .32
		};
		fallbackTone = {
			f0: (S.thump || 56) * 1.25,
			f1: (S.thump || 56) * .55,
			dur: .16,
			vol: v * .45
		};
		// Surface scatter burst on normal (non-flight) landing
		for (const n of S.layers.slice(0, 2)) {
			noises.push({
				dur: n.dur * 1.35,
				ftype: n.ftype,
				f0: n.f0 * (.9 + r() * .2),
				f1: n.f1,
				q: n.q,
				vol: n.vol * (1.1 + v * .8),
				attack: n.attack,
				delay: (n.delay || 0) * .7
			});
		}
		if (S.knock) {
			tones.push({
				type: "triangle",
				f0: S.knock * (.9 + r() * .16),
				f1: S.knock * .52,
				dur: .13,
				vol: (S.knockVol || .12) * 1.4
			});
		}
	}
	return { wet, gain, stomp, fallbackTone, tones, noises };
}

export { MAX_ACTIVE_VOICES, SCHEDULE_LOOKAHEAD, MAX_HEARING_DIST, computeDistanceGain, SoundEngine, planPlayerLandAudio };
