import { Audio } from "three";
import { FIGHT_MUSIC } from "./fightMusic.js";
import { decodeSfxAsset } from "./sfxAssets.js";
import { HardcoreBand } from "./HardcoreBand.js";
// src/audio/MusicDirector.ts
var MUSIC_THEMES = {
	cathedral_elegy: {
		id: "cathedral_elegy",
		name: "Cathedral Elegy",
		rootMidi: 38,
		scale: [
			0,
			1,
			3,
			5,
			7,
			8,
			10,
			12,
			13,
			15,
			17,
			19
		],
		chords: [
			[
				0,
				7,
				12,
				15
			],
			[
				1,
				8,
				13,
				17
			],
			[
				10,
				5,
				12,
				15
			],
			[
				8,
				3,
				12,
				15
			]
		],
		baseBpm: 66,
		combatBpm: 106,
		choirFormants: [320, 790]
	},
	moonlit_ruins: {
		id: "moonlit_ruins",
		name: "Moonlit Ruins",
		rootMidi: 37,
		scale: [
			0,
			2,
			3,
			5,
			7,
			8,
			11,
			12,
			14,
			15,
			17,
			19
		],
		chords: [
			[
				0,
				7,
				12,
				15
			],
			[
				8,
				3,
				12,
				15
			],
			[
				5,
				0,
				8,
				12
			],
			[
				7,
				11,
				14,
				19
			]
		],
		baseBpm: 70,
		combatBpm: 110,
		choirFormants: [360, 920]
	},
	abyssal_sanctum: {
		id: "abyssal_sanctum",
		name: "Abyssal Sanctum",
		rootMidi: 35,
		scale: [
			0,
			1,
			3,
			5,
			6,
			8,
			10,
			12,
			13,
			15,
			18,
			19
		],
		chords: [
			[
				0,
				7,
				12,
				15
			],
			[
				6,
				12,
				15,
				18
			],
			[
				8,
				3,
				12,
				15
			],
			[
				1,
				7,
				13,
				15
			]
		],
		baseBpm: 64,
		combatBpm: 114,
		choirFormants: [290, 720]
	}
};
function themeForRegion(region) {
	const th = region && region.theme;
	if (th === "blood") return "abyssal_sanctum";
	if (th === "courtyard" || th === "stone" || th === "forest") return "moonlit_ruins";
	return "cathedral_elegy";
}
function midiToFreq(midi) {
	return 440 * Math.pow(2, (midi - 69) / 12);
}
function isPerPlayerAudioMode(world) {
	return !!(world && (world.onlineRole || world.deathmatch));
}
function getMusicFocusPlayer(world) {
	if (!world) return null;
	if (!isPerPlayerAudioMode(world)) return world.player;
	const slot = typeof world.localSlot === "number" ? world.localSlot : 0;
	const local = world.localPlayer || world.allPlayers?.[slot] || world.player;
	if (world.deathmatch && local && !local.alive && typeof world.spectateSlot === "number" && world.spectateSlot >= 0) {
		return world.allPlayers?.[world.spectateSlot] || local;
	}
	return local || world.player;
}
function isEventRelevantToPlayer(world, ev, opts = {}) {
	if (!isPerPlayerAudioMode(world)) return true;
	const focus = getMusicFocusPlayer(world);
	if (!focus) return false;
	const focusId = typeof focus.id === "number" ? focus.id : (world.localSlot ?? 0);
	const {
		playerOnly = false,
		maxDist = 26,
		checkKiller = false,
		checkTargetPlayer = false,
		allowNearbyOtherPlayer = false
	} = opts;
	const playerIndex = typeof ev?.playerIndex === "number"
		? ev.playerIndex
		: (typeof ev?.player?.id === "number" ? ev.player.id : null);
	if (playerOnly) {
		if (playerIndex === focusId) return true;
		if (checkKiller && typeof ev?.killerIndex === "number" && ev.killerIndex === focusId) return true;
		if (checkKiller && typeof ev?.attackerIndex === "number" && ev.attackerIndex === focusId) return true;
		return false;
	}
	if (playerIndex !== null && playerIndex >= 0) {
		if (playerIndex === focusId) return true;
		if (checkKiller && typeof ev?.killerIndex === "number" && ev.killerIndex === focusId) return true;
		if (checkKiller && typeof ev?.attackerIndex === "number" && ev.attackerIndex === focusId) return true;
		if (!allowNearbyOtherPlayer) return false;
		const pl = ev?.player || world.allPlayers?.[playerIndex];
		const px = typeof ev?.x === "number" ? ev.x : pl?.x;
		const pz = typeof ev?.z === "number" ? ev.z : pl?.z;
		const py = typeof ev?.y === "number" ? ev.y : (pl?.y ?? 0);
		if (!Number.isFinite(px) || !Number.isFinite(pz)) return false;
		const dist = Math.hypot(px - focus.x, pz - focus.z);
		if (dist > maxDist) return false;
		if (dist <= 12) return true;
		if (world.physics?.hasLOS) {
			return world.physics.hasLOS(focus.x, focus.eyeY ?? ((focus.y ?? 0) + 1.5), focus.z, px, py + 1.4, pz);
		}
		return true;
	}
	const src = ev?.enemy || ev;
	const sx = typeof ev?.x === "number" ? ev.x : src?.x;
	const sz = typeof ev?.z === "number" ? ev.z : src?.z;
	const sy = typeof ev?.y === "number" ? ev.y : (src?.y ?? 0);
	const hasCoords = Number.isFinite(sx) && Number.isFinite(sz);
	const dist = hasCoords ? Math.hypot(sx - focus.x, sz - focus.z) : Infinity;
	if (checkTargetPlayer && typeof src?.targetPlayerId === "number" && src.targetPlayerId >= 0) {
		if (src.targetPlayerId === focusId) return dist <= Math.max(maxDist, 36);
		return dist <= 12;
	}
	if (!hasCoords || dist > maxDist) return false;
	if (dist <= 14) return true;
	if (world.physics?.hasLOS) {
		return world.physics.hasLOS(focus.x, focus.eyeY ?? ((focus.y ?? 0) + 1.5), focus.z, sx, sy + 1.4, sz);
	}
	return true;
}
/**
* Pure world-state intensity evaluator used by MusicDirector (and unit tests).
* Weighs nearby alerted foes, elite threats, stealth proximity, player health,
* airborne wing flight, and recent combat event spikes.
*/
function evaluateWorldIntensity(world, eventHeat) {
	const perPlayer = isPerPlayerAudioMode(world);
	const p = getMusicFocusPlayer(world) || world.player;
	const focusId = typeof p?.id === "number" ? p.id : (world.localSlot ?? 0);
	let alertCount = 0;
	let nearAlertCount = 0;
	let unawareNearCount = 0;
	let eliteEngaged = false;
	let alertThreat = 0;
	let stealthThreat = 0;
	if (p && p.alive && world.state === "playing") {
		const eyeY = p.eyeY ?? ((p.y ?? 0) + 1.5);
		if (world.deathmatch) {
			const players = world.players || [];
			for (let i = 0; i < players.length; i++) {
				const other = players[i];
				if (!other || !other.alive || other.id === p.id) continue;
				const dist = Math.hypot(other.x - p.x, other.z - p.z);
				if (dist > 34) continue;
				if (dist > 18 && world.physics?.hasLOS && !world.physics.hasLOS(p.x, eyeY, p.z, other.x, other.eyeY ?? ((other.y ?? 0) + 1.5), other.z)) continue;
				alertCount++;
				const prox = Math.max(.22, 1 - dist / 34);
				alertThreat += .36 * (.5 + .9 * prox);
				if (dist < 18) {
					nearAlertCount++;
					eliteEngaged = true;
				}
			}
		} else {
			for (let i = 0; i < world.enemies.length; i++) {
				const e = world.enemies[i];
				if (!e.alive || e.removed) continue;
				const dist = Math.hypot(e.x - p.x, e.z - p.z);
				if (dist > 34) continue;
				const isElite = e.type === "fiend" || e.type === "juggernaut" || e.type === "warlock" || e.type === "knight";
				if (e.alert || e.flung || e.harpooned) {
					if (perPlayer) {
						if (typeof e.targetPlayerId === "number" && e.targetPlayerId >= 0 && e.targetPlayerId !== focusId && dist > 14) continue;
						if (dist > 14 && world.physics?.hasLOS && !world.physics.hasLOS(p.x, eyeY, p.z, e.x, (e.y ?? 0) + 1.4, e.z)) continue;
					}
					alertCount++;
					const prox = Math.max(.18, 1 - dist / 30);
					alertThreat += (isElite ? .34 : .22) * (.45 + .85 * prox);
					if (dist < 15) {
						nearAlertCount++;
						if (isElite) eliteEngaged = true;
					}
				} else if (dist < 18) {
					unawareNearCount++;
					stealthThreat += (1 - dist / 18) * .22;
				}
			}
		}
	}
	const lowHealth = !!(p && p.alive && p.health <= 35);
	const flying = !!(p && p.alive && p.wingFlying);
	const execActive = perPlayer
		? !!(world.allExecs?.[focusId]?.active ?? (focusId === 0 ? world.exec?.active : world.exec2?.active))
		: (world.exec?.active !== null && world.exec?.active !== undefined) || !!world.exec2?.active;
	const myHarpoon = perPlayer ? (world.allHarpoons?.[focusId] || (focusId === 0 ? world.harpoon : world.harpoon2)) : world.harpoon;
	const aimingHarpoon = myHarpoon?.phase === "aiming" || myHarpoon?.phase === "pulling";
	let target = Math.min(.82, alertThreat + Math.min(.38, stealthThreat));
	if (world.deathmatch && world.state === "playing") {
		if (world.dmSuddenDeath) target = Math.max(target, .84);
		else if (alertCount > 0) target = Math.max(target, .5);
	}
	if (eliteEngaged) target += .16;
	if (lowHealth) target += .14;
	if (execActive) target += .22;
	if (aimingHarpoon) target = Math.max(target, .32);
	if (flying) target += .06;
	target += eventHeat;
	return {
		targetIntensity: Math.max(0, Math.min(1, target)),
		alertCount,
		nearAlertCount,
		unawareNearCount,
		eliteEngaged,
		lowHealth,
		flying,
		inCombat: alertCount > 0 || eventHeat >= .32 || execActive || !!(world.deathmatch && world.dmSuddenDeath)
	};
}
function classifyMusicState(mode, worldState, intensity, combatTail) {
	if (mode === "title") return "title";
	if (mode === "dead" || worldState === "dead") return "defeat";
	if (mode === "won" || worldState === "won") return "victory";
	if (intensity >= .78) return "frenzy";
	if (intensity >= .48 || combatTail > 0 && intensity >= .34) return "combat";
	if (intensity >= .2) return "stalking";
	return "exploration";
}
// glide an AudioParam along a fade curve, starting from wherever it is right now (safe even mid-fade)
function fadeParam(param, to, now, sec) {
	const from = param.value;
	if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
	else param.cancelScheduledValues(now);
	try {
		param.setValueCurveAtTime(fadeCurve(from, to), now, sec);
	} catch {
		param.cancelScheduledValues(now);
		param.setValueAtTime(from, now);
		param.setTargetAtTime(to, now, sec / 3);
	}
}
var MAX_MUSIC_VOICES = 14;
var LOOKAHEAD_SEC = .14;
// loudness of the fight track inside the music mix (the music volume setting still applies)
var FIGHT_MUSIC_LEVEL = 1;
// how often a fight uses the old synthesized hardcore band instead of Johnny's track (0.35 = about 1 fight in 3)
var BAND_CHANCE = .35;
// tempo of the hardcore band (breakdowns play half-time on top of it)
var METAL_BPM = 128;
// crossfades between the gothic music and the fight music, in seconds (time constants: ~3x this to fully fade)
var FIGHT_FADE_IN = 1, FIGHT_FADE_OUT = 1.6;
// Johnny's track is split in two layers: the drums fade in over ~2 s when a fight starts, out over ~4 s when it calms down
var DRUMS_IN = .7, DRUMS_OUT = 1.4;
// smooth equal-power fade curves (sound natural, no sudden jump at the start or end)
function fadeCurve(from, to, n = 64) {
	const c = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const x = i / (n - 1);
		c[i] = to > from ? from + (to - from) * Math.sin(x * Math.PI / 2) : to + (from - to) * Math.cos(x * Math.PI / 2);
	}
	return c;
}
/**
* Procedural Dark-Fantasy Adaptive Music Engine.
* Synthesizes gothic pipe-organ drones, cathedral choir formant pads, bowed dark cello
* ostinatos, modal harp/lute arpeggios, cathedral iron bells, dark brass fifths, and
* war-drum percussion using pure Web Audio nodes driven by live gameplay intensity.
*/
var MusicDirector = class {
	constructor(world, initialVolume = .75) {
		this.ctx = null;
		this.noiseBuf = null;
		this.musicOut = null;
		this.musicFilter = null;
		this.reverbSend = null;
		this.reverbNode = null;
		this.reverbWet = null;
		this.droneGain = null;
		this.droneFilter = null;
		this.droneOscs = [];
		this.choirGain = null;
		this.choirF1 = null;
		this.choirF2 = null;
		this.choirOscs = [];
		this.persistentLFOs = [];
		this.volume = .75;
		this.intensity = 0;
		this.state = "title";
		this.themeId = "cathedral_elegy";
		this.bpm = 66;
		this.eventHeat = 0;
		this.combatTail = 0;
		this.stepIndex = 0;
		this.barIndex = 0;
		this.chordIndex = 0;
		this.nextStepTime = 0;
		this.activeMusicVoices = 0;
		this.lastMode = "title";
		this.endCuePlayed = "none";
		this.rngState = 5351363;
		this.unsubs = [];
		this.world = world;
		this.volume = Math.max(0, Math.min(1, initialVolume));
		this._bindWorldEvents();
	}
	_rand() {
		this.rngState = this.rngState * 1664525 + 1013904223 >>> 0;
		return this.rngState / 4294967296;
	}
	_bindWorldEvents() {
		const bus = this.world.bus;
		const spike = (amount, holdCombat = true) => {
			this.eventHeat = Math.min(.65, this.eventHeat + amount);
			if (holdCombat) this.combatTail = Math.max(this.combatTail, 4.8);
		};
		const rel = (ev, opts) => isEventRelevantToPlayer(this.world, ev, opts);
		this.unsubs.push(bus.on("world:reset", () => {
			this.eventHeat = 0;
			this.combatTail = 0;
			this.intensity = .05;
			this.endCuePlayed = "none";
			this.chordIndex = 0;
			this.barIndex = 0;
			this.stepIndex = 0;
		}), bus.on("enemy:alert", (ev) => {
			if (rel(ev, { checkTargetPlayer: true, maxDist: 28 })) spike(.18, true);
		}), bus.on("enemy:roar", (ev) => {
			if (ev?.cutscene || rel(ev, { maxDist: 32 })) spike(.24, true);
		}), bus.on("enemy:charge", (ev) => {
			if (rel(ev, { checkTargetPlayer: true, maxDist: 24 })) spike(.22, true);
		}), bus.on("weapon:fire", (ev) => {
			if (rel(ev, { allowNearbyOtherPlayer: !!this.world.deathmatch, maxDist: 20 })) spike(.11, true);
		}), bus.on("player:hurt", (ev) => {
			if (rel(ev, { playerOnly: true })) spike(Math.min(.32, .14 + (ev?.dmg ?? 10) * .008), true);
		}), bus.on("harpoon:draw", (ev) => {
			if (rel(ev, { playerOnly: true })) this.eventHeat = Math.max(this.eventHeat, .14);
		}), bus.on("harpoon:hook", (ev) => {
			if (rel(ev, { playerOnly: true })) spike(.16, true);
		}), bus.on("harpoon:fling", (ev) => {
			if (!rel(ev, { playerOnly: true })) return;
			spike(.24, true);
			this._triggerAccentStinger("brass");
		}), bus.on("exec:start", (ev) => {
			if (!rel(ev, { playerOnly: true })) return;
			spike(.3, true);
			this._triggerAccentStinger("choir");
		}), bus.on("enemy:gib", (ev) => {
			if (rel(ev, { maxDist: 22 })) spike(.18, true);
		}), bus.on("enemy:splat", (ev) => {
			if (!rel(ev, { maxDist: 22 })) return;
			spike(.22, true);
			this._triggerAccentStinger("brass");
		}), bus.on("enemy:die", (ev) => {
			if (rel(ev, { checkTargetPlayer: true, maxDist: 22 })) spike(.14, true);
		}), bus.on("player:sever", (ev) => {
			if (!rel(ev, { playerOnly: true, checkKiller: true })) return;
			spike(.28, true);
			this._triggerAccentStinger("brass");
		}), bus.on("player:eliminated", (ev) => {
			if (!rel(ev, { playerOnly: true, checkKiller: true })) return;
			spike(.24, true);
			this._triggerAccentStinger("choir");
		}), bus.on("pickup:take", (item) => {
			if (item?.kind === "key" && rel(item, { playerOnly: true })) this._triggerKeyDiscoveryChord();
		}));
	}
	attach(ctx, destination, noiseBuf) {
		if (this.ctx === ctx) return;
		this._teardownAudio();
		this.ctx = ctx;
		this.noiseBuf = noiseBuf;
		const musicOut = this.musicOut = ctx.createGain();
		musicOut.gain.value = 1e-4;
		const musicFilter = this.musicFilter = ctx.createBiquadFilter();
		musicFilter.type = "lowpass";
		musicFilter.frequency.value = 2600;
		musicFilter.Q.value = .65;
		musicFilter.connect(musicOut);
		// combat ducking: the music dips for a moment under every hit, scream and attack so they always cut through
		const musicDuck = this.musicDuck = ctx.createGain();
		musicDuck.gain.value = 1;
		musicOut.connect(musicDuck);
		musicDuck.connect(destination);
		const reverbSend = this.reverbSend = ctx.createGain();
		reverbSend.gain.value = .62;
		const conv = this.reverbNode = ctx.createConvolver();
		conv.normalize = true;
		conv.buffer = this._buildCathedralIR(ctx, 2.35);
		const revLP = ctx.createBiquadFilter();
		revLP.type = "lowpass";
		revLP.frequency.value = 2400;
		const reverbWet = this.reverbWet = ctx.createGain();
		reverbWet.gain.value = .56;
		reverbSend.connect(conv);
		conv.connect(revLP);
		revLP.connect(reverbWet);
		reverbWet.connect(musicFilter);
		const droneFilter = this.droneFilter = ctx.createBiquadFilter();
		droneFilter.type = "lowpass";
		droneFilter.frequency.value = 220;
		droneFilter.Q.value = .9;
		const droneGain = this.droneGain = ctx.createGain();
		droneGain.gain.value = .24;
		droneFilter.connect(droneGain);
		droneGain.connect(musicFilter);
		droneGain.connect(reverbSend);
		const theme = MUSIC_THEMES[this.themeId];
		const rootHz = midiToFreq(theme.rootMidi);
		for (const sp of [
			{
				mult: .5,
				type: "sine",
				detune: 0,
				vol: .34,
				lfoHz: .055
			},
			{
				mult: 1,
				type: "sawtooth",
				detune: -6,
				vol: .16,
				lfoHz: .082
			},
			{
				mult: 1,
				type: "sawtooth",
				detune: 7,
				vol: .15,
				lfoHz: .068
			},
			{
				mult: 1.498,
				type: "triangle",
				detune: 3,
				vol: .14,
				lfoHz: .095
			}
		]) {
			const osc = ctx.createOscillator();
			osc.type = sp.type;
			osc.frequency.value = rootHz * sp.mult;
			osc.detune.value = sp.detune;
			const g = ctx.createGain();
			g.gain.value = sp.vol;
			const lfo = ctx.createOscillator();
			lfo.type = "sine";
			lfo.frequency.value = sp.lfoHz;
			const lfoG = ctx.createGain();
			lfoG.gain.value = sp.vol * .32;
			lfo.connect(lfoG);
			lfoG.connect(g.gain);
			osc.connect(g);
			g.connect(droneFilter);
			osc.start();
			lfo.start();
			this.droneOscs.push(osc);
			this.persistentLFOs.push(lfo);
		}
		const choirGain = this.choirGain = ctx.createGain();
		choirGain.gain.value = .16;
		const f1 = this.choirF1 = ctx.createBiquadFilter();
		f1.type = "bandpass";
		f1.frequency.value = theme.choirFormants[0];
		f1.Q.value = 3.2;
		const f2 = this.choirF2 = ctx.createBiquadFilter();
		f2.type = "bandpass";
		f2.frequency.value = theme.choirFormants[1];
		f2.Q.value = 3.8;
		const choirPre = ctx.createGain();
		choirPre.gain.value = .45;
		choirPre.connect(f1);
		choirPre.connect(f2);
		f1.connect(choirGain);
		f2.connect(choirGain);
		choirGain.connect(musicFilter);
		choirGain.connect(reverbSend);
		const choirLfo = ctx.createOscillator();
		choirLfo.type = "sine";
		choirLfo.frequency.value = .075;
		const choirLfoG = ctx.createGain();
		choirLfoG.gain.value = 45;
		choirLfo.connect(choirLfoG);
		choirLfoG.connect(f1.frequency);
		choirLfo.start();
		this.persistentLFOs.push(choirLfo);
		const initChord = theme.chords[0];
		for (let i = 0; i < 3; i++) {
			const osc = ctx.createOscillator();
			osc.type = i === 0 ? "sawtooth" : "triangle";
			const midi = theme.rootMidi + 12 + initChord[i + 1];
			osc.frequency.value = midiToFreq(midi);
			osc.detune.value = (i - 1) * 8;
			const vib = ctx.createOscillator();
			vib.type = "sine";
			vib.frequency.value = 4.6 + i * .35;
			const vibG = ctx.createGain();
			vibG.gain.value = 5.5;
			vib.connect(vibG);
			vibG.connect(osc.detune);
			const vg = ctx.createGain();
			vg.gain.value = i === 0 ? .34 : .28;
			osc.connect(vg);
			vg.connect(choirPre);
			osc.start();
			vib.start();
			this.choirOscs.push(osc);
			this.persistentLFOs.push(vib);
		}
		// fight music: Johnny's track in two layers (guitars, drums), decoded once, played as sample-locked seamless loops.
		// fightGain fades the whole track in/out; drumGain brings the drums in when the fight starts.
		this.fightGain = ctx.createGain();
		this.fightGain.gain.value = 0;
		this.fightGain.connect(musicFilter);
		this.guitarGain = ctx.createGain();
		this.guitarGain.connect(this.fightGain);
		this.drumGain = ctx.createGain();
		this.drumGain.gain.value = 0;
		this.drumGain.connect(this.fightGain);
		this.drumMix = 0;
		this.fightBufs = null;
		this.fightSrcs = null;
		this.layersStopAt = 0;
		this.hunted = false;
		this.fightKind = null;
		this.bandUntil = 0;
		this.bedLevel = 1;
		// the gothic step instruments (harp, cello, bells, drums...) share one bus so they can fade under the fight music
		this.stepDry = ctx.createGain();
		this.stepDry.connect(musicFilter);
		this.stepWet = ctx.createGain();
		this.stepWet.connect(reverbSend);
		// the old fight music: an instrumental hardcore band, synthesized live, used for some fights
		this.band = new HardcoreBand(ctx, musicFilter, reverbSend, noiseBuf);
		Promise.all([decodeSfxAsset(ctx, FIGHT_MUSIC.guitars), decodeSfxAsset(ctx, FIGHT_MUSIC.drums)]).then(([guitars, drums]) => {
			if (this.ctx === ctx && guitars && drums) this.fightBufs = { guitars, drums };
		}).catch(() => {});
		this.nextStepTime = ctx.currentTime + .1;
	}
	setVolume(vol) {
		this.volume = Math.max(0, Math.min(1, vol));
	}
	_buildCathedralIR(ctx, seconds) {
		const len = Math.floor(ctx.sampleRate * seconds);
		const buf = ctx.createBuffer(2, len, ctx.sampleRate);
		for (let ch = 0; ch < 2; ch++) {
			const data = buf.getChannelData(ch);
			let lp = 0;
			let lp2 = 0;
			for (let i = 0; i < len; i++) {
				const t = i / len;
				const attack = Math.min(1, i / (ctx.sampleRate * .035));
				const decay = Math.pow(1 - t, 2.75);
				const white = Math.random() * 2 - 1;
				lp += (white - lp) * .24;
				lp2 += (lp - lp2) * .22;
				data[i] = lp2 * attack * decay * .65;
			}
		}
		return buf;
	}
	update(dt, mode = "playing") {
		const clampedDt = Math.max(0, Math.min(.1, dt));
		this.lastMode = mode;
		this.eventHeat = Math.max(0, this.eventHeat - clampedDt * .18);
		if (this.combatTail > 0) this.combatTail = Math.max(0, this.combatTail - clampedDt);
		let readout;
		if (mode === "playing") {
			readout = evaluateWorldIntensity(this.world, this.eventHeat);
			if (readout.inCombat) this.combatTail = Math.max(this.combatTail, 4.2);
			const focusP = getMusicFocusPlayer(this.world) || this.world.player;
			const desiredTheme = themeForRegion(this.world.level.regionAt(focusP.x, focusP.z));
			if (desiredTheme !== this.themeId) {
				this.themeId = desiredTheme;
				this._onThemeChanged();
			}
		} else if (mode === "paused") readout = {
			targetIntensity: this.intensity * .92,
			alertCount: 0,
			nearAlertCount: 0,
			unawareNearCount: 0,
			eliteEngaged: false,
			lowHealth: false,
			flying: false,
			inCombat: false
		};
		else readout = {
			targetIntensity: mode === "title" ? .1 : .05,
			alertCount: 0,
			nearAlertCount: 0,
			unawareNearCount: 0,
			eliteEngaged: false,
			lowHealth: false,
			flying: false,
			inCombat: false
		};
		const targetI = readout.targetIntensity;
		const rate = targetI > this.intensity ? 1.85 : .22;
		this.intensity += (targetI - this.intensity) * Math.min(1, clampedDt * rate);
		this.intensity = Math.max(0, Math.min(1, this.intensity));
		const prevState = this.state;
		this.state = classifyMusicState(mode, this.world.state, this.intensity, this.combatTail);
		const theme = MUSIC_THEMES[this.themeId];
		// Heaven (level 4) never plays fight music: the calm heavenly music carries on through its fights
		const noFightMusic = this.world.levelIndex === 4;
		const fighting = (this.state === "combat" || this.state === "frenzy") && !noFightMusic;
		const bandTempo = this.fightKind === "band" || (this.ctx && this.ctx.currentTime < this.bandUntil - 2.5);
		const targetBpm = bandTempo && this.hunted ? METAL_BPM : this.state === "title" ? theme.baseBpm - 4 : this.state === "victory" || this.state === "defeat" ? theme.baseBpm - 8 : theme.baseBpm + (theme.combatBpm - theme.baseBpm) * this.intensity;
		this.bpm += (targetBpm - this.bpm) * Math.min(1, clampedDt * 1.4);
		if (this.state === "victory" && this.endCuePlayed !== "victory") {
			this.endCuePlayed = "victory";
			this._triggerVictoryCadence();
		} else if (this.state === "defeat" && this.endCuePlayed !== "defeat") {
			this.endCuePlayed = "defeat";
			this._triggerDefeatKnell();
		} else if (this.state !== "victory" && this.state !== "defeat") this.endCuePlayed = "none";
		const ctx = this.ctx;
		if (!ctx || ctx.state !== "running" || !this.musicOut || !this.musicFilter) return;
		const now = ctx.currentTime;
		const isPaused = mode === "paused";
		// bedLevel: 1 = gothic music, 0 = fight music; glides slowly so the two blend into each other
		const bedTarget = this.fightKind ? 0 : 1;
		// timed by the audio clock, so the fade takes the same time at any frame rate
		const bedDt = Math.min(.5, Math.max(0, now - (this.lastBedT ?? now)));
		this.lastBedT = now;
		this.bedLevel += (bedTarget - this.bedLevel) * (1 - Math.exp(-bedDt / (bedTarget < this.bedLevel ? FIGHT_FADE_IN : FIGHT_FADE_OUT)));
		const fightMix = 1 - this.bedLevel;
		this.stepDry.gain.setTargetAtTime(this.bedLevel, now, .05);
		this.stepWet.gain.setTargetAtTime(this.bedLevel, now, .05);
		const audioSm = this.world.getAudioSlowMo ? this.world.getAudioSlowMo() : { strength: this.world.slowMoStrength, scale: this.world.timeScale };
		const slowMo = mode === "playing" ? audioSm.strength : 0;
		const baseStateVol = this.state === "title" ? .26 : this.state === "defeat" ? .2 : this.state === "victory" ? .34 : .26 + this.intensity * .22;
		const pauseMult = isPaused ? .42 : 1;
		const targetGain = this.volume * baseStateVol * pauseMult;
		this.musicOut.gain.setTargetAtTime(Math.max(1e-4, targetGain), now, .18);
		// the layered track: guitars alone are muffled (opening a little as it gets tense), the drums open it right up
		const huntCut = 650 + this.intensity * 1900;
		const fightCut = huntCut + (9000 - huntCut) * this.drumMix;
		let targetCutoff = (1150 + this.intensity * 4200) * (1 - fightMix) + fightCut * fightMix;
		if (this.state === "title") targetCutoff = 1450;
		if (isPaused) targetCutoff = 540;
		if (slowMo > .01) targetCutoff = targetCutoff * Math.pow(640 / Math.max(640, targetCutoff), slowMo);
		this.musicFilter.frequency.setTargetAtTime(Math.max(240, Math.min(8500, targetCutoff)), now, .14);
		if (this.droneFilter && this.droneGain) {
			const droneCut = 155 + this.intensity * 260 + (readout.flying ? 70 : 0);
			this.droneFilter.frequency.setTargetAtTime(droneCut, now, .35);
			const dGain = (this.state === "defeat" ? .18 : .2 + this.intensity * .14) * (1 - fightMix) + .03 * fightMix;
			this.droneGain.gain.setTargetAtTime(dGain, now, .3);
		}
		if (this.choirGain && this.choirF1 && this.choirF2) {
			const flightBoost = readout.flying ? .1 : 0;
			const cGain = (this.state === "title" ? .18 : this.state === "defeat" ? .14 : this.state === "victory" ? .28 : .13 + this.intensity * .19 + flightBoost) * (1 - fightMix) + .02 * fightMix;
			this.choirGain.gain.setTargetAtTime(cGain, now, .45);
			const vowelOpen = this.intensity * 115 + (readout.flying ? 90 : 0);
			this.choirF1.frequency.setTargetAtTime(theme.choirFormants[0] + vowelOpen * .65, now, .4);
			this.choirF2.frequency.setTargetAtTime(theme.choirFormants[1] + vowelOpen * 1.4, now, .4);
		}
		// HUNTED = stalking or fighting. The guitars come in (muffled) while you are stalked, the drums join when the fight
		// starts. Johnny's track, or in about 1 hunt in 3 the hardcore band (same layering: guitars + bass, then drums).
		const hunted = (this.state === "stalking" || fighting) && !noFightMusic;
		if (hunted && !this.hunted && !isPaused) {
			this.hunted = true;
			// still fading out from the last hunt: keep the same music (no sudden switch)
			const bandFading = this.band && now < this.bandUntil, trackFading = !!this.layersStopAt;
			this.huntBand = !!this.band && (bandFading || !trackFading && (!this.fightBufs || this._rand() < BAND_CHANCE));
			if (this.huntBand) this._startBand(now);
			else this._startLayers(now);
		} else if (!hunted && this.hunted) {
			this.hunted = false;
			this._stopFightMusic(now);
		}
		// drums: in while fighting, out again when it calms back down to stalking (audio-clock timed)
		const drumTarget = this.fightKind && fighting ? 1 : 0;
		this.drumMix += (drumTarget - this.drumMix) * (1 - Math.exp(-bedDt / (drumTarget > this.drumMix ? DRUMS_IN : DRUMS_OUT)));
		if (this.drumGain) this.drumGain.gain.setTargetAtTime(this.drumMix, now, .05);
		if (this.band && this.lastFightKind === "band") this.band.setDrums(this.drumMix, now);
		// a faded-out track is stopped for good
		if (this.layersStopAt && now >= this.layersStopAt) this._killLayers();
		// slow motion slows the track down a little too (both layers together, so they stay in sync)
		if (this.fightSrcs) for (const src of this.fightSrcs) src.playbackRate.setTargetAtTime(mode === "playing" ? .75 + .25 * audioSm.scale : 1, now, .08);
		if (isPaused || this.volume <= .001) {
			this.nextStepTime = now + .08;
			return;
		}
		if (this.nextStepTime < now - .35) this.nextStepTime = now + .05;
		const timeWarp = mode === "playing" ? .52 + .48 * audioSm.scale : 1;
		const stepDur = 60 / Math.max(36, this.bpm * timeWarp) / 4;
		while (this.nextStepTime < now + LOOKAHEAD_SEC) {
			this._scheduleStep(this.nextStepTime, stepDur, readout);
			this.nextStepTime += stepDur;
			this.stepIndex = (this.stepIndex + 1) % 16;
			if (this.stepIndex === 0) {
				this.barIndex++;
				this._advanceChord();
			}
		}
	}
	/** Hunted: Johnny's track starts, both layers at the exact same moment so they stay sample-locked; only the guitars are heard at first. */
	_startLayers(now) {
		if (!this.fightGain || !this.fightBufs) return;
		// a band tail still fading out is cut short
		if (this.band && now < this.bandUntil) this.band.setActive(false, now, .05);
		this.bandUntil = 0;
		if (this.fightSrcs && this.layersStopAt) this.layersStopAt = 0; // still fading out: bring the same loop back up
		else {
			this._killLayers();
			const at = now + .05;
			this.fightSrcs = [[this.fightBufs.guitars, this.guitarGain], [this.fightBufs.drums, this.drumGain]].map(([buf, gain]) => {
				const src = this.ctx.createBufferSource();
				src.buffer = buf;
				src.loop = true;
				src.loopStart = FIGHT_MUSIC.loopStart;
				src.loopEnd = FIGHT_MUSIC.loopEnd;
				src.connect(gain);
				src.start(at, FIGHT_MUSIC.loopStart);
				return src;
			});
		}
		fadeParam(this.fightGain.gain, FIGHT_MUSIC_LEVEL, now, FIGHT_FADE_IN * 3);
		this.fightKind = this.lastFightKind = "track";
	}
	/** Hunted (band hunt): the hardcore band fades in over the gothic music, guitars + bass only until the fight starts. */
	_startBand(now) {
		this.fightKind = this.lastFightKind = "band";
		this.band.section = this.state === "frenzy" ? "breakdown" : "groove";
		this.band.sectionBar = 0;
		this.band.setActive(true, now, FIGHT_FADE_IN);
		this.bandUntil = Infinity;
	}
	/** The hunt is over: the fight music slowly fades out while the gothic music fades back in. */
	_stopFightMusic(now, fade = FIGHT_FADE_OUT * 3) {
		if (this.fightKind === "band") {
			this.band.setActive(false, now, fade / 3);
			this.bandUntil = now + fade;
		}
		this.fightKind = null;
		if (!this.fightSrcs || this.layersStopAt) return;
		this.layersStopAt = now + fade + .05;
		fadeParam(this.fightGain.gain, 0, now, fade);
	}
	_killLayers() {
		for (const src of this.fightSrcs || []) {
			try {
				src.stop();
			} catch {}
			try {
				src.disconnect();
			} catch {}
		}
		this.fightSrcs = null;
		this.layersStopAt = 0;
	}
	_onThemeChanged() {
		this._updateBedHarmony(1.4);
		if (this.ctx && this.ctx.state === "running" && this.volume > .02) {
			const theme = MUSIC_THEMES[this.themeId];
			this._playCathedralBell(this.ctx.currentTime + .08, theme.rootMidi + 24, .16, 4.4);
		}
	}
	_advanceChord() {
		const theme = MUSIC_THEMES[this.themeId];
		const barsPerChord = this.state === "combat" || this.state === "frenzy" ? 1 : 2;
		if (this.barIndex % barsPerChord === 0) {
			this.chordIndex = (this.chordIndex + 1) % theme.chords.length;
			this._updateBedHarmony(.95);
		}
	}
	_updateBedHarmony(glideSec) {
		const ctx = this.ctx;
		if (!ctx) return;
		const now = ctx.currentTime;
		const theme = MUSIC_THEMES[this.themeId];
		const chord = theme.chords[this.chordIndex % theme.chords.length];
		const bassHz = midiToFreq(theme.rootMidi + chord[0]);
		if (this.droneOscs.length >= 4) {
			this.droneOscs[0].frequency.setTargetAtTime(bassHz * .5, now, glideSec);
			this.droneOscs[1].frequency.setTargetAtTime(bassHz, now, glideSec);
			this.droneOscs[2].frequency.setTargetAtTime(bassHz, now, glideSec);
			this.droneOscs[3].frequency.setTargetAtTime(midiToFreq(theme.rootMidi + chord[1]), now, glideSec);
		}
		for (let i = 0; i < this.choirOscs.length; i++) {
			const deg = chord[Math.min(chord.length - 1, i + 1)];
			const octave = this.state === "frenzy" ? 24 : 12;
			this.choirOscs[i].frequency.setTargetAtTime(midiToFreq(theme.rootMidi + octave + deg), now, glideSec);
		}
	}
	_scheduleStep(t, stepDur, readout) {
		const step = this.stepIndex;
		const theme = MUSIC_THEMES[this.themeId];
		const chord = theme.chords[this.chordIndex % theme.chords.length];
		let state = this.state;
		// the hardcore band plays during its fights and keeps playing while it fades out afterwards
		if (this.band && (this.fightKind === "band" || t < this.bandUntil)) this.band.step(t, stepDur, step, state === "frenzy", () => this._rand());
		// under the fight music / guitars the gothic instruments carry on with their tense pattern, fading away under it
		if (this.fightKind) {
			if (this.bedLevel < .03) return;
			if (state === "combat" || state === "frenzy") state = "stalking";
		}
		if (state === "defeat" || state === "victory") {
			if (step === 0 && this.barIndex % 4 === 0) {
				const note = theme.rootMidi + (state === "victory" ? 28 : 24);
				this._playCathedralBell(t, note, .12, 4.6);
			}
			return;
		}
		if (state === "title" || state === "exploration") {
			if (step === 0 && this.barIndex % 2 === 0 && this._rand() < .72) {
				const bellMidi = theme.rootMidi + 24 + chord[Math.floor(this._rand() * chord.length)] % 12;
				this._playCathedralBell(t, bellMidi, state === "title" ? .14 : .16, 4.2);
			}
			if ((step === 0 || step === 4 || step === 6 || step === 10 || step === 14) && this._rand() < .56) {
				const deg = theme.scale[Math.floor(this._rand() * 8)];
				const oct = this._rand() < .35 ? 24 : 12;
				const vel = .14 + this._rand() * .08;
				this._playGothicHarp(t, theme.rootMidi + oct + deg, vel, stepDur * 7.5);
			}
			if (step === 0 && this.barIndex % 3 === 1) this._playBowedCello(t, theme.rootMidi + chord[0], .18, stepDur * 13);
			return;
		}
		if (state === "stalking") {
			if (step === 0 || step === 10) this._playWarDrum(t, step === 0 ? .34 : .22, step === 0 ? 96 : 82);
			if (step === 6 || step === 14) this._playChainPerc(t, .08);
			if (step === 0 || step === 8) {
				const deg = step === 0 ? chord[0] : chord[1] - 12;
				this._playBowedCello(t, theme.rootMidi + deg, .24, stepDur * 6.5);
			}
			if (step % 2 === 0 && this._rand() < .58) {
				const pick = [
					0,
					1,
					3,
					4,
					5,
					7
				][Math.floor(this._rand() * 6)];
				const deg = theme.scale[pick];
				this._playGothicHarp(t, theme.rootMidi + 24 + deg, .14, stepDur * 4.5);
			}
			if (step === 0 && this.barIndex % 4 === 0) this._playCathedralBell(t, theme.rootMidi + 24 + chord[0], .14, 3.8);
			return;
		}
		const isFrenzy = state === "frenzy";
		if (step === 0 || step === 8 || isFrenzy && (step === 3 || step === 11 || step === 14)) {
			const accent = step === 0 ? .62 : step === 8 ? .5 : .36;
			const pitch = step === 0 ? 112 : step === 8 ? 98 : 88;
			this._playWarDrum(t, accent * (isFrenzy ? 1.12 : .95), pitch);
		}
		if (step === 4 || step === 12 || step === 6 && this._rand() < .65 || isFrenzy && step === 15) this._playWarDrum(t, step === 4 || step === 12 ? .44 : .3, 148 + step % 3 * 14);
		if (step % 2 === 0 || isFrenzy && step % 2 === 1 && this._rand() < .55) {
			const v = step === 4 || step === 12 ? .2 : .1;
			this._playChainPerc(t, v);
		}
		if (step % 2 === 0 || isFrenzy && (step === 3 || step === 7 || step === 11 || step === 15)) {
			const riffPattern = [
				0,
				0,
				1,
				0,
				3,
				0,
				4,
				1
			];
			const degIdx = riffPattern[Math.floor(step / 2) % riffPattern.length];
			const noteMidi = theme.rootMidi + chord[0] + (degIdx === 0 ? 0 : theme.scale[degIdx]);
			const vel = step === 0 || step === 8 ? .34 : .24;
			this._playBowedCello(t, noteMidi, vel, stepDur * (isFrenzy ? 1.7 : 2.1));
		}
		if (step === 0 || isFrenzy && step === 8 && this.barIndex % 2 === 1) {
			const brassVel = isFrenzy ? .26 : .2;
			this._playDarkBrass(t, theme.rootMidi + 12 + chord[0], brassVel, stepDur * (isFrenzy ? 7.5 : 10));
		}
		if ((isFrenzy || readout.flying) && (step === 0 || step === 3 || step === 6 || step === 10 || step === 12)) {
			if (this._rand() < .7) {
				const hiDeg = theme.scale[4 + Math.floor(this._rand() * 6)];
				this._playGothicHarp(t, theme.rootMidi + 24 + hiDeg, .16, stepDur * 3.8);
			}
		}
		if (isFrenzy && step === 0 && this.barIndex % 2 === 0) this._playCathedralBell(t, theme.rootMidi + 24 + chord[0], .19, 3.6);
	}
	_acquireVoice(releaseTime) {
		if (!this.ctx || this.activeMusicVoices >= MAX_MUSIC_VOICES) return false;
		this.activeMusicVoices++;
		const ms = Math.max(80, Math.ceil((releaseTime - this.ctx.currentTime + .08) * 1e3));
		window.setTimeout(() => {
			this.activeMusicVoices = Math.max(0, this.activeMusicVoices - 1);
		}, ms);
		return true;
	}
	_playGothicHarp(t, midi, vol, dur) {
		const ctx = this.ctx;
		if (!ctx || !this.musicFilter || !this.reverbSend) return;
		if (!this._acquireVoice(t + dur)) return;
		const freq = midiToFreq(midi);
		const osc1 = ctx.createOscillator();
		const osc2 = ctx.createOscillator();
		osc1.type = "triangle";
		osc2.type = "sine";
		osc1.frequency.setValueAtTime(freq, t);
		osc2.frequency.setValueAtTime(freq * 2, t);
		const filt = ctx.createBiquadFilter();
		filt.type = "lowpass";
		filt.frequency.setValueAtTime(Math.min(5200, freq * 6.5), t);
		filt.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.4), t + dur * .7);
		const g1 = ctx.createGain();
		g1.gain.setValueAtTime(0, t);
		g1.gain.linearRampToValueAtTime(vol, t + .008);
		g1.gain.exponentialRampToValueAtTime(8e-4, t + dur);
		g1.gain.linearRampToValueAtTime(0, t + dur + .02);
		const g2 = ctx.createGain();
		g2.gain.setValueAtTime(0, t);
		g2.gain.linearRampToValueAtTime(vol * .28, t + .004);
		g2.gain.exponentialRampToValueAtTime(5e-4, t + Math.min(.45, dur * .35));
		osc1.connect(g1);
		osc2.connect(g2);
		g1.connect(filt);
		g2.connect(filt);
		filt.connect(this.stepDry);
		filt.connect(this.stepWet);
		const stopAt = t + dur + .03;
		osc1.onended = () => {
			try {
				osc1.disconnect();
				osc2.disconnect();
				g1.disconnect();
				g2.disconnect();
				filt.disconnect();
			} catch {}
		};
		osc1.start(t);
		osc2.start(t);
		osc1.stop(stopAt);
		osc2.stop(stopAt);
	}
	_playCathedralBell(t, midi, vol, dur) {
		const ctx = this.ctx;
		if (!ctx || !this.musicFilter || !this.reverbSend) return;
		if (!this._acquireVoice(t + dur)) return;
		const base = midiToFreq(midi);
		const partials = [
			[
				1,
				1,
				1
			],
			[
				2,
				.48,
				.72
			],
			[
				2.756,
				.3,
				.5
			],
			[
				4.07,
				.16,
				.32
			]
		];
		const bus = ctx.createGain();
		bus.gain.value = 1;
		const lp = ctx.createBiquadFilter();
		lp.type = "lowpass";
		lp.frequency.setValueAtTime(3400, t);
		lp.frequency.exponentialRampToValueAtTime(680, t + dur);
		bus.connect(lp);
		lp.connect(this.stepDry);
		lp.connect(this.stepWet);
		const oscs = [];
		const gains = [];
		for (const [ratio, amp, decayScale] of partials) {
			const osc = ctx.createOscillator();
			osc.type = "sine";
			osc.frequency.setValueAtTime(base * ratio, t);
			const pDur = dur * decayScale;
			const g = ctx.createGain();
			g.gain.setValueAtTime(0, t);
			g.gain.linearRampToValueAtTime(vol * amp, t + .008);
			g.gain.exponentialRampToValueAtTime(5e-4, t + pDur);
			g.gain.linearRampToValueAtTime(0, t + pDur + .02);
			osc.connect(g);
			g.connect(bus);
			osc.start(t);
			osc.stop(t + pDur + .03);
			oscs.push(osc);
			gains.push(g);
		}
		oscs[0].onended = () => {
			try {
				for (const o of oscs) o.disconnect();
				for (const g of gains) g.disconnect();
				bus.disconnect();
				lp.disconnect();
			} catch {}
		};
	}
	_playBowedCello(t, midi, vol, dur) {
		const ctx = this.ctx;
		if (!ctx || !this.musicFilter || !this.reverbSend) return;
		if (!this._acquireVoice(t + dur)) return;
		const freq = midiToFreq(midi);
		const saw = ctx.createOscillator();
		saw.type = "sawtooth";
		saw.frequency.setValueAtTime(freq, t);
		const sub = ctx.createOscillator();
		sub.type = "triangle";
		sub.frequency.setValueAtTime(freq * .5, t);
		const filt = ctx.createBiquadFilter();
		filt.type = "lowpass";
		filt.Q.value = 2.1;
		filt.frequency.setValueAtTime(Math.max(180, freq * 2.1), t);
		filt.frequency.linearRampToValueAtTime(Math.min(1850, freq * 5.2), t + Math.min(.12, dur * .3));
		filt.frequency.exponentialRampToValueAtTime(Math.max(150, freq * 1.8), t + dur);
		const g = ctx.createGain();
		const atk = Math.min(.075, dur * .25);
		g.gain.setValueAtTime(0, t);
		g.gain.linearRampToValueAtTime(vol, t + atk);
		g.gain.exponentialRampToValueAtTime(.001, t + dur);
		g.gain.linearRampToValueAtTime(0, t + dur + .02);
		const subG = ctx.createGain();
		subG.gain.value = .45;
		saw.connect(filt);
		sub.connect(subG);
		subG.connect(filt);
		filt.connect(g);
		g.connect(this.stepDry);
		g.connect(this.stepWet);
		const stopAt = t + dur + .03;
		saw.onended = () => {
			try {
				saw.disconnect();
				sub.disconnect();
				subG.disconnect();
				filt.disconnect();
				g.disconnect();
			} catch {}
		};
		saw.start(t);
		sub.start(t);
		saw.stop(stopAt);
		sub.stop(stopAt);
	}
	_playDarkBrass(t, midi, vol, dur) {
		const ctx = this.ctx;
		if (!ctx || !this.musicFilter || !this.reverbSend) return;
		if (!this._acquireVoice(t + dur)) return;
		const rootHz = midiToFreq(midi);
		const fifthHz = midiToFreq(midi + 7);
		const o1 = ctx.createOscillator();
		const o2 = ctx.createOscillator();
		const o3 = ctx.createOscillator();
		o1.type = "sawtooth";
		o2.type = "sawtooth";
		o3.type = "sawtooth";
		o1.frequency.setValueAtTime(rootHz, t);
		o2.frequency.setValueAtTime(rootHz, t);
		o2.detune.setValueAtTime(9, t);
		o3.frequency.setValueAtTime(fifthHz, t);
		o3.detune.setValueAtTime(-6, t);
		const filt = ctx.createBiquadFilter();
		filt.type = "lowpass";
		filt.Q.value = 1.4;
		filt.frequency.setValueAtTime(240, t);
		filt.frequency.exponentialRampToValueAtTime(1680, t + Math.min(.28, dur * .25));
		filt.frequency.exponentialRampToValueAtTime(380, t + dur);
		const g = ctx.createGain();
		const atk = Math.min(.22, dur * .22);
		g.gain.setValueAtTime(0, t);
		g.gain.linearRampToValueAtTime(vol, t + atk);
		g.gain.setValueAtTime(vol * .82, t + dur * .65);
		g.gain.exponentialRampToValueAtTime(8e-4, t + dur);
		g.gain.linearRampToValueAtTime(0, t + dur + .025);
		o1.connect(filt);
		o2.connect(filt);
		o3.connect(filt);
		filt.connect(g);
		g.connect(this.stepDry);
		g.connect(this.stepWet);
		const stopAt = t + dur + .035;
		o1.onended = () => {
			try {
				o1.disconnect();
				o2.disconnect();
				o3.disconnect();
				filt.disconnect();
				g.disconnect();
			} catch {}
		};
		o1.start(t);
		o2.start(t);
		o3.start(t);
		o1.stop(stopAt);
		o2.stop(stopAt);
		o3.stop(stopAt);
	}
	_playWarDrum(t, vol, startHz) {
		const ctx = this.ctx;
		if (!ctx || !this.musicFilter || !this.reverbSend || !this.noiseBuf) return;
		const dur = .42;
		if (!this._acquireVoice(t + dur)) return;
		const osc = ctx.createOscillator();
		osc.type = "sine";
		osc.frequency.setValueAtTime(startHz, t);
		osc.frequency.exponentialRampToValueAtTime(Math.max(32, startHz * .36), t + .24);
		const g = ctx.createGain();
		g.gain.setValueAtTime(0, t);
		g.gain.linearRampToValueAtTime(vol, t + .006);
		g.gain.exponentialRampToValueAtTime(.001, t + dur);
		g.gain.linearRampToValueAtTime(0, t + dur + .015);
		const nSrc = ctx.createBufferSource();
		nSrc.buffer = this.noiseBuf;
		const nFilt = ctx.createBiquadFilter();
		nFilt.type = "bandpass";
		nFilt.frequency.setValueAtTime(startHz * 4.5, t);
		nFilt.Q.value = 1.4;
		const nG = ctx.createGain();
		nG.gain.setValueAtTime(0, t);
		nG.gain.linearRampToValueAtTime(vol * .34, t + .004);
		nG.gain.exponentialRampToValueAtTime(8e-4, t + .11);
		nG.gain.linearRampToValueAtTime(0, t + .125);
		osc.connect(g);
		g.connect(this.stepDry);
		g.connect(this.stepWet);
		nSrc.connect(nFilt);
		nFilt.connect(nG);
		nG.connect(this.stepDry);
		nG.connect(this.stepWet);
		const stopAt = t + dur + .025;
		osc.onended = () => {
			try {
				osc.disconnect();
				g.disconnect();
				nSrc.disconnect();
				nFilt.disconnect();
				nG.disconnect();
			} catch {}
		};
		osc.start(t);
		osc.stop(stopAt);
		nSrc.start(t, this._rand() * 1.2);
		nSrc.stop(t + .14);
	}
	_playChainPerc(t, vol) {
		const ctx = this.ctx;
		if (!ctx || !this.musicFilter || !this.reverbSend || !this.noiseBuf) return;
		const dur = .095;
		if (!this._acquireVoice(t + dur)) return;
		const src = ctx.createBufferSource();
		src.buffer = this.noiseBuf;
		const bp = ctx.createBiquadFilter();
		bp.type = "bandpass";
		bp.frequency.setValueAtTime(2800 + this._rand() * 1400, t);
		bp.Q.value = 4.2;
		const g = ctx.createGain();
		g.gain.setValueAtTime(0, t);
		g.gain.linearRampToValueAtTime(vol, t + .003);
		g.gain.exponentialRampToValueAtTime(8e-4, t + dur);
		g.gain.linearRampToValueAtTime(0, t + dur + .01);
		src.connect(bp);
		bp.connect(g);
		g.connect(this.stepDry);
		g.connect(this.stepWet);
		src.onended = () => {
			try {
				src.disconnect();
				bp.disconnect();
				g.disconnect();
			} catch {}
		};
		src.start(t, this._rand() * 1.4);
		src.stop(t + dur + .02);
	}
	_triggerAccentStinger(kind) {
		const ctx = this.ctx;
		if (!ctx || ctx.state !== "running" || this.volume <= .01 || this.lastMode !== "playing") return;
		const now = ctx.currentTime + .02;
		if (this.fightKind === "band" && (this.state === "combat" || this.state === "frenzy")) {
			this.band.accent(now);
			return;
		}
		if (this.fightKind) return;
		const theme = MUSIC_THEMES[this.themeId];
		const chord = theme.chords[this.chordIndex % theme.chords.length];
		if (kind === "brass") {
			this._playDarkBrass(now, theme.rootMidi + 12 + chord[0], .24, 1.35);
			this._playWarDrum(now, .55, 108);
		} else {
			this._playCathedralBell(now, theme.rootMidi + 24 + chord[0], .22, 3.2);
			this._playBowedCello(now, theme.rootMidi + chord[0], .34, 1.6);
		}
	}
	_triggerKeyDiscoveryChord() {
		const ctx = this.ctx;
		if (!ctx || ctx.state !== "running" || this.volume <= .01) return;
		const now = ctx.currentTime + .04;
		const theme = MUSIC_THEMES[this.themeId];
		[
			0,
			7,
			12,
			15,
			19
		].forEach((semi, idx) => {
			this._playCathedralBell(now + idx * .14, theme.rootMidi + 12 + semi, .16, 3.8);
		});
	}
	_triggerVictoryCadence() {
		const ctx = this.ctx;
		if (!ctx || ctx.state !== "running" || this.volume <= .01) return;
		const now = ctx.currentTime + .06;
		const theme = MUSIC_THEMES[this.themeId];
		this._playDarkBrass(now, theme.rootMidi + 12, .28, 3.2);
		this._playDarkBrass(now + .08, theme.rootMidi + 16, .2, 3.4);
		[
			0,
			7,
			12,
			16,
			19
		].forEach((semi, idx) => {
			this._playCathedralBell(now + .18 + idx * .22, theme.rootMidi + 12 + semi, .17, 4.6);
		});
	}
	_triggerDefeatKnell() {
		const ctx = this.ctx;
		if (!ctx || ctx.state !== "running" || this.volume <= .01) return;
		const now = ctx.currentTime + .05;
		const theme = MUSIC_THEMES[this.themeId];
		this._playCathedralBell(now, theme.rootMidi + 15, .24, 4.4);
		this._playCathedralBell(now + 1.15, theme.rootMidi + 13, .22, 4.4);
		this._playCathedralBell(now + 2.35, theme.rootMidi + 12, .26, 5.5);
		this._playBowedCello(now + .1, theme.rootMidi, .26, 3.8);
	}
	_teardownAudio() {
		this._killLayers();
		this.fightBufs = null;
		try {
			this.fightGain?.disconnect();
			this.guitarGain?.disconnect();
			this.drumGain?.disconnect();
		} catch {}
		this.fightGain = this.guitarGain = this.drumGain = null;
		this.drumMix = 0;
		this.hunted = false;
		this.fightKind = null;
		this.bandUntil = 0;
		this.band?.dispose();
		this.band = null;
		try {
			this.stepDry?.disconnect();
			this.stepWet?.disconnect();
		} catch {}
		for (const osc of this.droneOscs) try {
			osc.stop();
			osc.disconnect();
		} catch {}
		this.droneOscs.length = 0;
		for (const osc of this.choirOscs) try {
			osc.stop();
			osc.disconnect();
		} catch {}
		this.choirOscs.length = 0;
		for (const lfo of this.persistentLFOs) try {
			lfo.stop();
			lfo.disconnect();
		} catch {}
		this.persistentLFOs.length = 0;
		for (const node of [
			this.droneFilter,
			this.droneGain,
			this.choirF1,
			this.choirF2,
			this.choirGain,
			this.reverbSend,
			this.reverbNode,
			this.reverbWet,
			this.musicFilter,
			this.musicOut
		]) try {
			node?.disconnect();
		} catch {}
		this.droneFilter = null;
		this.droneGain = null;
		this.choirF1 = null;
		this.choirF2 = null;
		this.choirGain = null;
		this.reverbSend = null;
		this.reverbNode = null;
		this.reverbWet = null;
		this.musicFilter = null;
		this.musicOut = null;
		this.musicDuck = null;
		this.ctx = null;
		this.noiseBuf = null;
	}
	/** How much of the fight music is playing right now (0 = none, 1 = full fight music). */
	fightAmount() {
		const mix = Math.max(0, Math.min(1, 1 - (this.bedLevel ?? 1)));
		// the guitars alone (being stalked) don't count as fight music; the drums do
		return mix * (this.drumMix ?? 0);
	}
	/** Dip the music for a moment so a combat sound is heard: deep under the fight music, light under the calm music. */
	duck(holdSec = .35) {
		const ctx = this.ctx, d = this.musicDuck;
		if (!ctx || !d) return;
		const fight = this.fightAmount();
		const level = 1 - (.18 + .37 * fight);
		const now = ctx.currentTime;
		const until = now + holdSec;
		if (this.duckUntil && this.duckUntil > until && this.duckLevel <= level) return;
		this.duckUntil = Math.max(this.duckUntil || 0, until);
		this.duckLevel = Math.min(level, this.duckUntil > now && this.duckLevel ? this.duckLevel : 1);
		d.gain.cancelScheduledValues(now);
		d.gain.setValueAtTime(d.gain.value, now);
		d.gain.setTargetAtTime(this.duckLevel, now, .015);
		d.gain.setTargetAtTime(1, this.duckUntil, .22);
		const myUntil = this.duckUntil;
		this.duckResetT = myUntil;
		// once the dip ends, forget its level so the next one starts fresh
		this._duckClear = () => {
			if (this.duckResetT === myUntil && ctx.currentTime >= myUntil) this.duckLevel = 1;
		};
	}
	dispose() {
		for (const off of this.unsubs) off();
		this.unsubs.length = 0;
		this._teardownAudio();
	}
};

export { MUSIC_THEMES, themeForRegion, midiToFreq, getMusicFocusPlayer, isEventRelevantToPlayer, evaluateWorldIntensity, classifyMusicState, MAX_MUSIC_VOICES, LOOKAHEAD_SEC, MusicDirector };
