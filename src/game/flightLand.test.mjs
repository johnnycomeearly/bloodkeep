import test from "node:test";
import assert from "node:assert/strict";
import { GameWorld } from "./world.js";
import { FLIGHT_LAND_MIN_HEIGHT } from "./player.js";
import { planPlayerLandAudio } from "../audio/SoundEngine.js";

const IDLE = {
	moveX: 0,
	moveZ: 0,
	lookYaw: 0,
	lookPitch: 0,
	fire: false,
	fly: false,
	disengage: false,
	harpoon: false,
	harpoonPad: false,
	slowMo: false,
	execute: false,
	sword: false
};

test("flying above threshold height and hitting the ground emits heavyFlightLand and spawns a 360-degree dust ring", () => {
	const w = new GameWorld();
	w.start(12345, 1);
	w.infFly = true;
	const pl = w.player;
	const startY = pl.y;

	const landEvents = [];
	w.bus.on("player:land", (ev) => landEvents.push(ev));

	// Fly upward well past FLIGHT_LAND_MIN_HEIGHT
	let peakY = startY;
	for (let i = 0; i < 75; i++) {
		w.update(1 / 60, { ...IDLE, fly: true });
		if (pl.y > peakY) peakY = pl.y;
	}
	assert.ok(peakY - startY >= FLIGHT_LAND_MIN_HEIGHT + 1, `Expected player to fly well above threshold, climbed ${(peakY - startY).toFixed(2)}m`);

	// Clear existing particles right before descent so we only inspect landing dust
	w.particles.count = 0;

	// Release fly and drop to the ground
	let landedFrame = -1;
	for (let i = 0; i < 150; i++) {
		w.update(1 / 60, IDLE);
		if (landEvents.length > 0 && landedFrame < 0) {
			landedFrame = i;
			break;
		}
	}

	assert.ok(landEvents.length >= 1, "Expected player:land event after falling from flight");
	const ev = landEvents[landEvents.length - 1];
	assert.equal(ev.fromFlight, true);
	assert.equal(ev.heavyFlightLand, true);
	assert.ok(ev.dropHeight >= FLIGHT_LAND_MIN_HEIGHT);
	assert.ok(ev.intensity >= 0.35 && ev.intensity <= 1);

	// Verify circular 360-degree dust particles around the player
	const dustIdx = [];
	for (let i = 0; i < w.particles.count; i++) {
		if (w.particles.kind[i] === 1) dustIdx.push(i);
	}
	assert.ok(dustIdx.length >= 30, `Expected at least 30 circular dust particles, got ${dustIdx.length}`);

	// Verify all 4 quadrants around the player have outward-moving dust particles
	const quads = [false, false, false, false];
	let outwardCount = 0;
	for (const i of dustIdx) {
		const dx = w.particles.x[i] - pl.x;
		const dz = w.particles.z[i] - pl.z;
		const q = (dx >= 0 ? 1 : 0) + (dz >= 0 ? 2 : 0);
		quads[q] = true;
		if (dx * w.particles.vx[i] + dz * w.particles.vz[i] > 0) outwardCount++;
	}
	assert.deepEqual(quads, [true, true, true, true], "Dust ring should surround all 4 quadrants around the player");
	assert.ok(outwardCount / dustIdx.length > 0.9, "Dust ring particles should expand radially outward");

	// Step several frames and confirm the dust ring persists and expands above the floor
	for (let i = 0; i < 15; i++) w.update(1 / 60, IDLE);
	let remainingDust = 0;
	for (let i = 0; i < w.particles.count; i++) {
		if (w.particles.kind[i] === 1) remainingDust++;
	}
	assert.ok(remainingDust >= 20, `Dust ring should persist while expanding, remaining=${remainingDust}`);
});

test("short low wing hop below threshold height does not trigger heavyFlightLand dust ring", () => {
	const w = new GameWorld();
	w.start(12345, 1);
	const pl = w.player;
	const startY = pl.y;

	const landEvents = [];
	w.bus.on("player:land", (ev) => landEvents.push(ev));

	// Brief tap of fly (~1.5m peak including upward coasting)
	let peakY = startY;
	for (let i = 0; i < 10; i++) {
		w.update(1 / 60, { ...IDLE, fly: true });
		if (pl.y > peakY) peakY = pl.y;
	}

	w.particles.count = 0;
	for (let i = 0; i < 90; i++) {
		w.update(1 / 60, IDLE);
		if (pl.y > peakY) peakY = pl.y;
		if (pl.onGround && i > 5) break;
	}
	assert.ok(peakY - startY < FLIGHT_LAND_MIN_HEIGHT, `Expected low hop < ${FLIGHT_LAND_MIN_HEIGHT}m, got ${(peakY - startY).toFixed(2)}m`);

	for (const ev of landEvents) {
		assert.equal(!!ev.heavyFlightLand, false, "Low wing hop should not trigger heavyFlightLand");
	}
	let dustCount = 0;
	for (let i = 0; i < w.particles.count; i++) {
		if (w.particles.kind[i] === 1) dustCount++;
	}
	assert.equal(dustCount, 0, "Low wing hop should not spawn a heavy dust ring");
});

test("heavy flight landing audio produces only a loud impact thud with zero dust/scatter noise", () => {
	for (const surface of ["stone", "carpet", "grass", "wood", "metal", "cloud", "blood"]) {
		const plan = planPlayerLandAudio({ speed: 14, heavyFlight: true, intensity: 0.9, surface, rand: () => 0.5 });
		assert.equal(plan.noises.length, 0, `heavyFlightLand on ${surface} must not play any dust/scatter noise`);
		assert.ok(plan.gain >= 0.9, `heavyFlightLand should have loud output gain, got ${plan.gain}`);
		assert.ok(plan.stomp.vol >= 1.0, `heavyFlightLand stomp volume on ${surface} should be loud, got ${plan.stomp.vol}`);
		assert.ok(plan.stomp.lowpass <= 420, `heavyFlightLand stomp lowpass should stay deep/thuddy, got ${plan.stomp.lowpass}`);
		const sine = plan.tones.find((t) => t.type === "sine");
		assert.ok(sine && sine.vol >= 0.6 && sine.f1 <= 32, `heavyFlightLand on ${surface} should include a deep loud sub-bass thud`);
	}

	// Normal (non-flight) landing keeps its subtle surface scatter noise
	const normal = planPlayerLandAudio({ speed: 7, heavyFlight: false, intensity: 0.5, surface: "stone", rand: () => 0.5 });
	assert.ok(normal.noises.length > 0, "Normal non-flight landing should still include surface scatter noise");
	assert.ok(normal.gain < 0.6, "Normal landing should remain quieter than heavy flight landing");
});

