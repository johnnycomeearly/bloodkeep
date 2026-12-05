import test from "node:test";
import assert from "node:assert/strict";
import { Rng, buildWorld } from "./rng.js";
import { Physics } from "./physics.js";
import { NavGrid } from "./nav.js";
import { PLAYER_CFG } from "./constants.js";
import { collectDeathmatchCandidates, selectDeathmatchSpawns, chooseClearSpawnYaw } from "./dmSpawns.js";

function minPairwiseDist(spawns) {
	let minD = Infinity;
	for (let i = 0; i < spawns.length; i++) {
		for (let j = i + 1; j < spawns.length; j++) {
			const d = Math.hypot(
				spawns[i].x - spawns[j].x,
				(spawns[i].y - spawns[j].y) * 1.35,
				spawns[i].z - spawns[j].z
			);
			if (d < minD) minD = d;
		}
	}
	return minD;
}

test("all 5 maps generate ample safe candidates and spread 2-4 players far apart", () => {
	const level = buildWorld(20261205);
	for (const g of level.gates) {
		g.unlocked = false;
		g.open = 0;
	}
	const physics = new Physics(level);
	const nav = new NavGrid(level, physics);

	for (let lvl = 1; lvl <= 5; lvl++) {
		const sub = level.subs[lvl];
		const cands = collectDeathmatchCandidates(level, nav, sub, PLAYER_CFG.radius);
		assert.ok(cands.length >= 25, `Level ${lvl} should have >=25 candidates, got ${cands.length}`);

		for (const count of [2, 4]) {
			const rng = new Rng(lvl * 1000 + count * 77);
			const chosen = selectDeathmatchSpawns(cands, count, rng, {
				lineClear: (ax, az, bx, bz) => level.lineClear(ax, az, bx, bz)
			});
			assert.equal(chosen.length, count);

			const minD = minPairwiseDist(chosen);
			// Level 3 (Tower) is the most compact footprint (~104m x 171m), still expect strong separation
			const minExpected = lvl === 3 ? (count === 2 ? 40 : 28) : (count === 2 ? 60 : 42);
			assert.ok(
				minD >= minExpected,
				`Level ${lvl} (${count}p): min pairwise distance ${minD.toFixed(1)}m < ${minExpected}m`
			);

			for (const pt of chosen) {
				const gx = Math.floor(pt.x / level.cell);
				const gz = Math.floor(pt.z / level.cell);
				assert.equal(level.isSolid(gx, gz), false, `Level ${lvl}: spawn inside solid wall`);
				assert.equal(level.isPitAt(pt.x, pt.z), false, `Level ${lvl}: spawn inside pit/lava`);
				const reg = level.regionAt(pt.x, pt.z);
				assert.ok(reg && reg.level === lvl, `Level ${lvl}: spawn outside active level`);
				assert.ok(!reg.throne && !String(reg.id).endsWith("throne_room") && !String(reg.id).endsWith("gate_porch"),
					`Level ${lvl}: spawn inside locked throne room (${reg?.id})`);
				assert.ok(!String(reg.id).startsWith("passage_"), `Level ${lvl}: spawn inside passage`);

				const yaw = chooseClearSpawnYaw(level, pt, rng, 0);
				assert.ok(Number.isFinite(yaw));
			}
		}
	}
});

test("spawns vary randomly across the map across different seeds (no fixed start-room camping)", () => {
	const level = buildWorld(998877);
	for (const g of level.gates) {
		g.unlocked = false;
		g.open = 0;
	}
	const physics = new Physics(level);
	const nav = new NavGrid(level, physics);
	const sub = level.subs[1];
	const cands = collectDeathmatchCandidates(level, nav, sub, PLAYER_CFG.radius);

	const p0Regions = new Set();
	const p0Buckets = new Set();
	let startRoomCount = 0;
	for (let trial = 0; trial < 20; trial++) {
		const rng = new Rng(5000 + trial * 9973);
		const chosen = selectDeathmatchSpawns(cands, 2, rng, {
			lineClear: (ax, az, bx, bz) => level.lineClear(ax, az, bx, bz)
		});
		p0Regions.add(chosen[0].regionId);
		p0Buckets.add(`${Math.round(chosen[0].x / 25)},${Math.round(chosen[0].z / 25)}`);
		if (Math.hypot(chosen[0].x - sub.start.x, chosen[0].z - sub.start.z) < 16) startRoomCount++;
	}

	assert.ok(p0Regions.size >= 4, `Expected spawns spread across >=4 distinct regions, got ${p0Regions.size}`);
	assert.ok(p0Buckets.size >= 8, `Expected >=8 distinct map zones across 20 runs, got ${p0Buckets.size}`);
	assert.ok(startRoomCount < 10, `Player 0 should not always spawn near start (${startRoomCount}/20)`);
});

test("prefers broken line-of-sight and distinct rooms when available", () => {
	const candidates = [
		{ x: 0, y: 0, z: 0, regionId: "roomA" },
		{ x: 90, y: 0, z: 0, regionId: "roomB" }, // visible LOS
		{ x: 85, y: 0, z: 10, regionId: "roomC" } // blocked LOS
	];
	// Force deterministic choice where roomA is picked first, then verify roomC (no LOS) beats roomB (LOS)
	let blockedChosen = 0;
	for (let s = 1; s <= 40; s++) {
		const rng = new Rng(s * 131);
		const res = selectDeathmatchSpawns(candidates, 2, rng, {
			minSeparation: 60,
			lineClear: (ax, az, bx, bz) => {
				// roomA (0,0) and roomB (90,0) have direct LOS; roomC (85,10) is walled off
				const isC = (x) => Math.abs(x - 85) < 1;
				return !(isC(ax) || isC(bx));
			}
		});
		const hasA = res.some((p) => p.regionId === "roomA");
		const hasC = res.some((p) => p.regionId === "roomC");
		if (hasA && hasC) blockedChosen++;
	}
	assert.ok(blockedChosen > 0, "Expected non-LOS pair to be preferred over direct-LOS pair");
});
