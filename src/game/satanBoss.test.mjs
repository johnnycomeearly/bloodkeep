import test from "node:test";
import assert from "node:assert/strict";
import { buildWorld, Rng } from "./rng.js";
import {
	getArenaBounds,
	isInArena,
	pickSatanStalactite,
	computeSatanFlightTarget,
	pickSatanCrateOrBarrel,
	computeThrowVelocity,
	findCatchableProjectile
} from "./satanBoss.js";

function buildHellPit() {
	const level = buildWorld(12345);
	assert.ok(level, "World level should build");
	const satanSpawn = level.enemySpawns.find((s) => s.type === "satan");
	assert.ok(satanSpawn, "Satan spawn should exist in Hell");
	const bounds = getArenaBounds(level);
	assert.ok(bounds, "Satan's Pit arena bounds should exist");
	return { level, satanSpawn, bounds };
}

test("pickSatanStalactite picks both hanging ceiling and floor-stuck stalactites inside Satan's Pit", () => {
	const { level, satanSpawn, bounds } = buildHellPit();
	const satan = { x: satanSpawn.x, y: 0, z: satanSpawn.z, leapY: 0 };
	const player = { x: satanSpawn.x + 12, y: 0, z: satanSpawn.z + 8 };

	const hanging = level.hellStalactites().map((s) => ({
		...s,
		state: 0,
		t: 0,
		dy: 0,
		vy: 0
	}));

	const pickedCeil = pickSatanStalactite(hanging, level, satan, player, new Rng(77));
	assert.ok(pickedCeil, "Should pick a hanging ceiling stalactite in Satan's Pit");
	assert.equal(pickedCeil.source, "ceiling");
	assert.equal(pickedCeil.st.state, 0);
	assert.equal(isInArena(pickedCeil.st.x, pickedCeil.st.z, bounds, .5), true);

	// Now simulate only floor-stuck stalactites (state === 4) remaining in Satan's Pit
	const floorOnly = [
		{ id: 101, x: satanSpawn.x + 6, z: satanSpawn.z - 5, top: 34, len: 2.6, r: 0.48, fy: 0, state: 4, holder: null },
		{ id: 102, x: bounds.x0 - 20, z: bounds.z0 - 20, top: 34, len: 2.6, r: 0.48, fy: 0, state: 4, holder: null }
	];
	const pickedFloor = pickSatanStalactite(floorOnly, level, satan, player, new Rng(88));
	assert.ok(pickedFloor, "Should pick a floor-stuck stalactite inside Satan's Pit");
	assert.equal(pickedFloor.source, "floor");
	assert.equal(pickedFloor.st.id, 101);
});

test("computeSatanFlightTarget stays inside arena bounds and safely below the ceiling", () => {
	const { level, satanSpawn, bounds } = buildHellPit();
	const satan = { x: satanSpawn.x, y: 0, z: satanSpawn.z };
	const ceilSt = { x: satanSpawn.x + 8, z: satanSpawn.z + 4, top: 34, len: 2.8, r: 0.5, fy: 0, state: 0 };
	const floorSt = { x: satanSpawn.x - 6, z: satanSpawn.z + 5, top: 34, len: 2.6, r: 0.48, fy: 0, state: 4 };

	const tCeil = computeSatanFlightTarget(ceilSt, "ceiling", level, satan);
	assert.ok(tCeil.leapY >= 10, `Satan should fly high to reach ceiling stalactite, got leapY=${tCeil.leapY}`);
	assert.ok(tCeil.leapY <= 34 - 6.8, "Satan should stay safely below the 34m ceiling");
	assert.equal(isInArena(tCeil.x, tCeil.z, bounds, 0), true);

	const tFloor = computeSatanFlightTarget(floorSt, "floor", level, satan);
	assert.ok(tFloor.leapY >= 0 && tFloor.leapY <= 3, `Floor grab should swoop low, got leapY=${tFloor.leapY}`);
	assert.equal(isInArena(tFloor.x, tFloor.z, bounds, 0), true);
});

test("pickSatanCrateOrBarrel selects nearest free crate or barrel inside Satan's Pit", () => {
	const { level, satanSpawn, bounds } = buildHellPit();
	const satan = { x: satanSpawn.x, y: 0, z: satanSpawn.z };
	const propsList = [
		{ id: 1, kind: "crate", x: bounds.x0 - 15, y: 0, z: bounds.z0 - 15, removed: false, held: null, harpooned: false, claimed: null },
		{ id: 2, kind: "barrel", x: satanSpawn.x + 14, y: 0, z: satanSpawn.z, removed: false, held: null, harpooned: false, claimed: null },
		{ id: 3, kind: "crate", x: satanSpawn.x + 6, y: 0, z: satanSpawn.z + 2, removed: false, held: null, harpooned: false, claimed: null },
		{ id: 4, kind: "barrel", x: satanSpawn.x + 2, y: 0, z: satanSpawn.z, removed: false, held: { id: 99 }, harpooned: false, claimed: null }
	];
	const chosen = pickSatanCrateOrBarrel(propsList, level, satan);
	assert.ok(chosen, "Should find an available crate/barrel in Satan's Pit");
	assert.equal(chosen.id, 3, "Should pick the closest unclaimed free crate inside the arena");
});

test("computeThrowVelocity produces an accurate ballistic arc to the target", () => {
	const ox = 0, oy = 6, oz = 0;
	const tx = 18, ty = 1.2, tz = 0;
	const grav = 11;
	const vel = computeThrowVelocity(ox, oy, oz, tx, ty, tz, 14.5, grav);
	const xAtT = ox + vel.vx * vel.flightT;
	const yAtT = oy + vel.vy * vel.flightT - 0.5 * grav * vel.flightT * vel.flightT;
	const zAtT = oz + vel.vz * vel.flightT;
	assert.ok(Math.abs(xAtT - tx) < 0.05, `Expected x=${tx}, got ${xAtT}`);
	assert.ok(Math.abs(yAtT - ty) < 0.05, `Expected y=${ty}, got ${yAtT}`);
	assert.ok(Math.abs(zAtT - tz) < 0.05, `Expected z=${tz}, got ${zAtT}`);
});

test("findCatchableProjectile catches airborne crates, barrels, and stalactites while ignoring fireorbs", () => {
	const projectiles = [
		{ id: 1, kind: "fireorb", x: 0, y: 1.5, z: -5 },
		{ id: 2, kind: "crate", x: 0.4, y: 1.6, z: -8 },
		{ id: 3, kind: "stalactite", x: 0, y: 1.5, z: -14 },
		{ id: 4, kind: "barrel", x: 10, y: 1.5, z: -6 }
	];
	const hit = findCatchableProjectile(projectiles, 0, 1.5, 0, 0, 0, -1, 20, 1.7);
	assert.ok(hit, "Should catch the incoming crate along the harpoon ray");
	assert.equal(hit.projectile.id, 2, "Should ignore closer fireorb and catch nearest crate");

	const hitStal = findCatchableProjectile([projectiles[0], projectiles[2]], 0, 1.5, 0, 0, 0, -1, 20, 1.7);
	assert.ok(hitStal, "Should also catch an incoming flying stalactite");
	assert.equal(hitStal.projectile.id, 3);
});
