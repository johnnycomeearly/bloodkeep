import test from "node:test";
import assert from "node:assert/strict";
import { EventBus } from "../game/events.js";
import { MusicDirector, evaluateWorldIntensity, getMusicFocusPlayer, themeForRegion } from "./MusicDirector.js";
import { SoundEngine, MAX_HEARING_DIST, computeDistanceGain, planPlayerLandAudio } from "./SoundEngine.js";
import { GameWorld } from "../game/world.js";
import { WING_CFG } from "../game/constants.js";

function makeOnlineMockWorld({ onlineRole = "host", localSlot = 0, deathmatch = false, players, enemies = [], regionAt = () => "courtyard", hasLOS = () => true } = {}) {
	const bus = new EventBus();
	const allPlayers = players || [
		{ id: 0, x: 0, y: 0, z: 0, eyeY: 1.5, alive: true, health: 100, wingFlying: false },
		{ id: 1, x: 60, y: 0, z: 0, eyeY: 1.5, alive: true, health: 100, wingFlying: false }
	];
	const allExecs = allPlayers.map(() => ({ active: null }));
	const allHarpoons = allPlayers.map(() => ({ phase: "idle" }));
	const world = {
		bus,
		onlineRole,
		localSlot,
		deathmatch,
		coop: !deathmatch,
		state: "playing",
		levelIndex: 1,
		dmSuddenDeath: false,
		spectateSlot: -1,
		allPlayers,
		players: allPlayers,
		player: allPlayers[0],
		player2: allPlayers[1] || allPlayers[0],
		get localPlayer() {
			return allPlayers[this.localSlot] || allPlayers[0];
		},
		enemies,
		exec: allExecs[0],
		exec2: allExecs[1] || allExecs[0],
		allExecs,
		harpoon: allHarpoons[0],
		harpoon2: allHarpoons[1] || allHarpoons[0],
		allHarpoons,
		level: { regionAt },
		physics: { hasLOS }
	};
	return world;
}

test("Online Co-op: only the player in a fight gets fight music and combat event heat", () => {
	const enemies = [
		{ id: 10, type: "knight", x: 62, y: 0, z: 2, alive: true, removed: false, alert: true, targetPlayerId: 1 }
	];
	const hostWorld = makeOnlineMockWorld({ onlineRole: "host", localSlot: 0, enemies });
	const guestWorld = makeOnlineMockWorld({ onlineRole: "guest", localSlot: 1, enemies });
	const hostMusic = new MusicDirector(hostWorld);
	const guestMusic = new MusicDirector(guestWorld);

	// Guest's fight fires events on both buses (as synced over P2P)
	const emitBoth = (evt, payload) => {
		hostWorld.bus.emit(evt, payload);
		guestWorld.bus.emit(evt, payload);
	};
	emitBoth("enemy:alert", enemies[0]);
	emitBoth("weapon:fire", { x: 60, y: 1.5, z: 0, playerIndex: 1 });
	emitBoth("player:hurt", { dmg: 18, playerIndex: 1 });
	emitBoth("exec:start", { kind: "stab", playerIndex: 1 });
	emitBoth("enemy:die", { enemy: enemies[0] });

	assert.equal(hostMusic.eventHeat, 0, "Host 60m away must NOT receive eventHeat from Guest's fight");
	assert.equal(hostMusic.combatTail, 0, "Host 60m away must NOT receive combatTail from Guest's fight");
	assert.ok(guestMusic.eventHeat >= 0.4, `Guest in the fight should gain high eventHeat, got ${guestMusic.eventHeat}`);
	assert.ok(guestMusic.combatTail > 0, "Guest in the fight should hold combatTail");

	const hostReadout = evaluateWorldIntensity(hostWorld, hostMusic.eventHeat);
	const guestReadout = evaluateWorldIntensity(guestWorld, guestMusic.eventHeat);
	assert.equal(hostReadout.inCombat, false, "Host exploring calmly must not be inCombat");
	assert.equal(guestReadout.inCombat, true, "Guest fighting alerted knight must be inCombat");

	// Guest executing an enemy should not pull Host into combat
	hostWorld.allExecs[1].active = { enemy: enemies[0] };
	guestWorld.allExecs[1].active = { enemy: enemies[0] };
	assert.equal(evaluateWorldIntensity(hostWorld, 0).inCombat, false, "Guest's execution must not trigger Host's fight music");
	assert.equal(evaluateWorldIntensity(guestWorld, 0).inCombat, true, "Guest's own execution must keep Guest in combat");

	hostMusic.dispose();
	guestMusic.dispose();
});

test("Online Co-op: each player resolves their own regional gothic music theme", () => {
	const regionAt = (x) => (x < 30 ? { theme: "courtyard" } : { theme: "blood" });
	const hostWorld = makeOnlineMockWorld({ onlineRole: "host", localSlot: 0, regionAt });
	const guestWorld = makeOnlineMockWorld({ onlineRole: "guest", localSlot: 1, regionAt });
	const hostMusic = new MusicDirector(hostWorld);
	const guestMusic = new MusicDirector(guestWorld);

	hostMusic.update(0.05, "playing");
	guestMusic.update(0.05, "playing");

	assert.equal(getMusicFocusPlayer(hostWorld).id, 0);
	assert.equal(getMusicFocusPlayer(guestWorld).id, 1);
	assert.equal(hostMusic.themeId, themeForRegion({ theme: "courtyard" }));
	assert.equal(guestMusic.themeId, themeForRegion({ theme: "blood" }));
	assert.notEqual(hostMusic.themeId, guestMusic.themeId, "Host and Guest in different regions should hear their own region's theme");

	hostMusic.dispose();
	guestMusic.dispose();
});

test("Online Deathmatch (4P): distant skirmish does not trigger another player's fight music, while close/LOS opponent does", () => {
	const players = [
		{ id: 0, x: 0, y: 0, z: 0, eyeY: 1.5, alive: true, health: 100, wingFlying: false },
		{ id: 1, x: 26, y: 0, z: 0, eyeY: 1.5, alive: true, health: 100, wingFlying: false },
		{ id: 2, x: 70, y: 0, z: 0, eyeY: 1.5, alive: true, health: 100, wingFlying: false },
		{ id: 3, x: 74, y: 0, z: 2, eyeY: 1.5, alive: true, health: 100, wingFlying: false }
	];
	// Wall between P0 and P1 initially (hasLOS = false)
	let losClear = false;
	const p0World = makeOnlineMockWorld({
		onlineRole: "host",
		localSlot: 0,
		deathmatch: true,
		players,
		hasLOS: () => losClear
	});
	const p2World = makeOnlineMockWorld({
		onlineRole: "guest",
		localSlot: 2,
		deathmatch: true,
		players,
		hasLOS: () => true
	});
	const p0Music = new MusicDirector(p0World);
	const p2Music = new MusicDirector(p2World);

	// P2 and P3 trade shots and P2 eliminates P3 70m away from P0
	const emitBoth = (evt, payload) => {
		p0World.bus.emit(evt, payload);
		p2World.bus.emit(evt, payload);
	};
	emitBoth("weapon:fire", { x: 70, y: 1.5, z: 0, playerIndex: 2 });
	emitBoth("player:hurt", { dmg: 30, playerIndex: 3 });
	emitBoth("player:sever", { playerIndex: 3, attackerIndex: 2, x: 74, y: 1, z: 2 });
	emitBoth("player:eliminated", { playerIndex: 3, killerIndex: 2 });

	assert.equal(p0Music.eventHeat, 0, "P0 70m away must not gain eventHeat from P2 vs P3 skirmish");
	assert.equal(evaluateWorldIntensity(p0World, p0Music.eventHeat).inCombat, false, "P0 behind a wall from P1 and 70m from P2/P3 must not be in combat");
	assert.ok(p2Music.eventHeat >= 0.4, "P2 who fought and eliminated P3 should have high eventHeat");

	// Now P1 rounds the corner into P0's line of sight at 26m
	losClear = true;
	assert.equal(evaluateWorldIntensity(p0World, p0Music.eventHeat).inCombat, true, "Once P1 enters P0's LOS at 26m, P0 enters combat");

	p0Music.dispose();
	p2Music.dispose();
});

test("SoundEngine distance attenuation cuts off beyond MAX_HEARING_DIST and filters remote personal SFX / ducking", () => {
	assert.ok(computeDistanceGain(0) > 1.0);
	assert.ok(computeDistanceGain(12) > 0.4);
	assert.ok(computeDistanceGain(32) > 0 && computeDistanceGain(32) < computeDistanceGain(24));
	assert.equal(computeDistanceGain(MAX_HEARING_DIST), 0, "Sounds at MAX_HEARING_DIST must attenuate completely to 0");
	assert.equal(computeDistanceGain(MAX_HEARING_DIST + 30), 0, "Sounds beyond MAX_HEARING_DIST must be silent");

	const guestWorld = makeOnlineMockWorld({ onlineRole: "guest", localSlot: 1 });
	const sfx = new SoundEngine(guestWorld);

	assert.equal(sfx._isPersonalEventLocal({ playerIndex: 1 }), true, "Guest's own personal sound should play");
	assert.equal(sfx._isPersonalEventLocal({ playerIndex: 0 }), false, "Host's personal sound must NOT play on Guest");
	assert.equal(sfx._isPersonalEventLocal({ playerIndex: 0, killerIndex: 1 }, { allowKiller: true }), true, "Guest killer should hear elimination sting");
	assert.equal(sfx._isPersonalEventLocal({ playerIndex: 0, killerIndex: 2 }, { allowKiller: true }), false, "Uninvolved Guest must NOT hear remote elimination sting");

	assert.equal(sfx._shouldDuckForEvent({ playerIndex: 1 }), true, "Local player combat SFX should duck Guest's music");
	assert.equal(sfx._shouldDuckForEvent({ playerIndex: 0, x: 0, z: 0 }), false, "Host fighting 60m away must NOT duck Guest's music");
	assert.equal(sfx._shouldDuckForEvent({ x: 52, z: 0 }), true, "Nearby explosion within 26m should duck Guest's music");

	// Local couch split-screen (no onlineRole, not deathmatch) still shares speakers
	const localCoopWorld = makeOnlineMockWorld({ onlineRole: null, localSlot: 0, deathmatch: false });
	const localSfx = new SoundEngine(localCoopWorld);
	assert.equal(localSfx._isPersonalEventLocal({ playerIndex: 1 }), true, "Local couch split-screen keeps both players audible");
	localSfx.dispose();
	sfx.dispose();
});

test("GameWorld net sync preserves enemy alert/targetPlayerId and does not misattribute Host pickups to Guest", () => {
	const host = new GameWorld();
	host.setCoop(true);
	host.onlineRole = "host";
	host.localSlot = 0;
	host.start(12345, 1);

	const guest = new GameWorld();
	guest.setCoop(true);
	guest.onlineRole = "guest";
	guest.localSlot = 1;
	guest.start(12345, 1);

	// Alert an enemy targeting Guest (slot 1) on Host
	const hostEnemy = host.enemies.find((e) => e.alive && e.netId);
	assert.ok(hostEnemy, "Expected at least one living enemy");
	hostEnemy.alert = true;
	hostEnemy.targetPlayerId = 1;

	// Move Guest far away from first pickup, put Host right on it and mark it taken
	const p0Item = host.pickups[0];
	assert.ok(p0Item, "Expected at least one pickup in level");
	host.allPlayers[0].x = p0Item.x;
	host.allPlayers[0].z = p0Item.z;
	host.allPlayers[1].x = p0Item.x + 65;
	host.allPlayers[1].z = p0Item.z + 65;
	p0Item.taken = true;

	const guestPickups = [];
	guest.bus.on("pickup:take", (ev) => guestPickups.push(ev));

	const snap = host.serializeNetState();
	guest.applyNetState(snap);

	const guestEnemy = guest._enemyByNetId.get(hostEnemy.netId);
	assert.equal(guestEnemy.alert, true, "Guest enemy must receive synced alert state");
	assert.equal(guestEnemy.targetPlayerId, 1, "Guest enemy must receive synced targetPlayerId");

	assert.equal(guestPickups.length, 1, "Guest should observe pickup becoming taken");
	assert.notEqual(guestPickups[0].playerIndex, guest.localSlot, "Host's faraway pickup must NOT be attributed to Guest's localSlot");
	assert.equal(guestPickups[0].playerIndex, 0, "Fallback pickup attribution should match Host standing on the pickup");
});

test("Landing from flying plays ONLY a loud, deep thud (no scatter noise, no knock, no bloody-boot squelch)", () => {
	for (const surface of ["stone", "wood", "metal", "carpet", "grass", "cloud", "blood"]) {
		for (const flags of [{ heavyFlight: true, fromFlight: true }, { heavyFlight: false, fromFlight: true }]) {
			const plan = planPlayerLandAudio({ speed: 12, ...flags, intensity: 0.85, surface, rand: () => 0.5 });
			assert.equal(plan.noises.length, 0, `Flight land on ${surface} must have zero scatter/dust noises`);
			assert.equal(plan.tones.length, 1, `Flight land on ${surface} must play only a single deep sine thud tone (no knock/triangle)`);
			assert.equal(plan.tones[0].type, "sine", `Flight land tone on ${surface} must be a pure deep sine wave`);
			assert.ok(plan.tones[0].f0 <= 92 && plan.tones[0].f1 <= 26, `Flight land tone must stay deep (got ${plan.tones[0].f0} -> ${plan.tones[0].f1})`);
			assert.ok(plan.stomp.lowpass <= 200, `Flight land stomp must be deeply lowpassed (<= 200Hz), got ${plan.stomp.lowpass}`);
			assert.ok(plan.gain >= 1.0, `Flight land must be loud, got gain=${plan.gain}`);
		}
	}

	// Verify bloody boots landing from flight marks footprint silent so no wet splat plays over the thud
	const w = new GameWorld();
	w.start(12345, 1);
	w.player.bloodyBoots = 0.9;
	const footprints = [];
	w.bus.on("blood:footprint", (ev) => footprints.push(ev));
	w.bus.emit("player:land", { player: w.player, playerIndex: 0, x: w.player.x, y: w.player.y, z: w.player.z, speed: 12, fromFlight: true, heavyFlightLand: true, intensity: 0.8 });
	assert.ok(footprints.length > 0, "Bloody boots should still leave visual footprints on flight landing");
	for (const fp of footprints) {
		assert.equal(fp.silent, true, "Flight landing footprints must be silent so only the deep thud is heard");
	}
});

test("Player wing flapping is immediately faster on takeoff and while holding the fly button", () => {
	const w = new GameWorld();
	w.start(12345, 1);
	w.infFly = true;
	const flaps = [];
	let t = 0;
	w.bus.on("player:wingFlap", (ev) => flaps.push({ t, ...ev }));

	const IDLE = {
		moveX: 0, moveZ: 0, lookYaw: 0, lookPitch: 0,
		fire: false, fly: false, disengage: false, harpoon: false,
		harpoonPad: false, slowMo: false, execute: false, sword: false
	};

	// Hold fly for 1.5 seconds (90 frames at 60Hz)
	for (let i = 0; i < 90; i++) {
		t = i / 60;
		w.update(1 / 60, { ...IDLE, fly: true });
	}

	assert.ok(flaps.length >= 5, `Expected rapid wing flaps while taking off and holding fly (got ${flaps.length} in 1.5s)`);
	assert.equal(flaps[0].t, 0, "Takeoff should immediately trigger a crisp first wing flap");
	assert.equal(flaps[0].takeoff, true, "First flap should be flagged as takeoff");
	assert.ok(flaps[0].speedMult > 1.3, `Takeoff flap should have elevated speedMult, got ${flaps[0].speedMult}`);

	// Measure takeoff interval vs sustained hold-fly interval — both must be much faster than baseline WING_CFG.flapPeriod (0.68s)
	const takeoffGap = flaps[1].t - flaps[0].t;
	const holdGap = flaps[flaps.length - 1].t - flaps[flaps.length - 2].t;
	assert.ok(takeoffGap <= WING_CFG.takeoffFlapPeriod + 0.04, `Takeoff flap gap should be ~${WING_CFG.takeoffFlapPeriod}s, got ${takeoffGap.toFixed(3)}s`);
	assert.ok(holdGap <= WING_CFG.holdFlapPeriod + 0.04, `Hold-fly flap gap should be ~${WING_CFG.holdFlapPeriod}s, got ${holdGap.toFixed(3)}s`);
	assert.ok(takeoffGap < holdGap, `Takeoff flapping (${takeoffGap.toFixed(3)}s) should be even faster than steady hold-fly flapping (${holdGap.toFixed(3)}s)`);
	assert.ok(holdGap < WING_CFG.flapPeriod * 0.55, `Hold-fly flapping (${holdGap.toFixed(3)}s) should be much faster than baseline (${WING_CFG.flapPeriod}s)`);
});
