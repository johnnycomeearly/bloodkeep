import test from "node:test";
import assert from "node:assert/strict";
import { MAX_LEVEL } from "./constants.js";
import { EMPTY_INPUT, GameWorld } from "./world.js";

test("Deathmatch spawns randomly roaming ghouls on every level (1..MAX_LEVEL) with totalEnemies = 0", () => {
	for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
		const world = new GameWorld(2026 + lvl);
		world.setDeathmatch(true, [0], { botCount: 1 });
		world.loadLevel(lvl, false);
		world.state = "playing";

		assert.equal(world.levelIndex, lvl, `expected levelIndex=${lvl}`);
		assert.equal(world.totalEnemies, 0, `level ${lvl} should keep totalEnemies = 0 in Deathmatch`);

		const activeGhouls = world.enemies.filter((e) => e.homeLevel === lvl);
		assert.ok(activeGhouls.length >= 4, `level ${lvl} should spawn roaming ghouls (got ${activeGhouls.length})`);
		for (const g of activeGhouls) {
			assert.equal(g.type, "ghoul", `level ${lvl} Deathmatch roamers must be ghouls`);
			assert.equal(g.dmRoam, true, `level ${lvl} Deathmatch ghoul must have dmRoam enabled`);
			assert.ok(Array.isArray(g.dmRoamPool) && g.dmRoamPool.length > 0, `level ${lvl} ghoul should have roam pool`);
			assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z));
			for (const pl of world.players) {
				const d = Math.hypot(g.x - pl.x, g.z - pl.z);
				assert.ok(d >= 4.5, `level ${lvl} ghoul spawned too close to player (${d.toFixed(2)}m)`);
			}
		}
	}
});

test("Deathmatch ghouls actively roam across every level (1..MAX_LEVEL) even with zero player input", () => {
	for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
		const world = new GameWorld(9000 + lvl);
		world.setDeathmatch(true, [0], { botCount: 0 });
		world.loadLevel(lvl, false);
		world.state = "playing";
		world.cutscene = null;

		const activeGhouls = world.enemies.filter((e) => e.homeLevel === lvl && e.dmRoam);
		const startPos = activeGhouls.map((g) => ({ id: g.netId, x: g.x, z: g.z }));

		// Advance 6 seconds with zero player movement
		for (let i = 0; i < 180; i++) {
			world.update(1 / 30, EMPTY_INPUT);
		}

		let movedCount = 0;
		for (let i = 0; i < activeGhouls.length; i++) {
			const g = activeGhouls[i];
			const s = startPos[i];
			assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z), `level ${lvl} ghoul pos must stay finite`);
			const dist = Math.hypot(g.x - s.x, g.z - s.z);
			if (dist > 1.0) movedCount++;
		}
		assert.ok(
			movedCount >= Math.max(2, Math.floor(activeGhouls.length * 0.5)),
			`level ${lvl}: expected most roaming ghouls to travel > 1m over 6s (moved=${movedCount}/${activeGhouls.length})`
		);
	}
});

test("Killing or gibbing Deathmatch roaming ghouls does not credit PvP kills or end the match", () => {
	const world = new GameWorld(555);
	world.setDeathmatch(true, [0], { botCount: 1, killLimit: 2 });
	world.loadLevel(1, false);
	world.state = "playing";
	world.cutscene = null;

	const activeGhouls = world.enemies.filter((e) => e.homeLevel === 1 && e.dmRoam);
	assert.ok(activeGhouls.length >= 2);

	const p0 = world.allPlayers[0];
	const killsBefore = p0.kills;
	const standingBefore = world.getDeathmatchStandings().find((s) => s.slot === 0)?.kills || 0;

	activeGhouls[1].slumped = true;
	world._withPlayer(p0, () => {
		world.killEnemy(activeGhouls[0], 1, 0);
		world.gibEnemy(activeGhouls[1], { x: 1, y: 0.2, z: 0 });
	});

	assert.equal(activeGhouls[0].alive, false);
	assert.equal(activeGhouls[0].state, "dead");
	assert.equal(activeGhouls[1].alive, false);
	assert.equal(activeGhouls[1].gibbed, true);
	assert.equal(p0.kills, killsBefore, "killing/gibbing DM ghouls must not increment player.kills");
	const standingAfter = world.getDeathmatchStandings().find((s) => s.slot === 0)?.kills || 0;
	assert.equal(standingAfter, standingBefore, "killing/gibbing DM ghouls must not award DM PvP frags");
	assert.equal(world.dmMatchOver, false, "killing DM ghouls must not trigger dmMatchOver");
	assert.equal(world.state, "playing");
});

test("Online Deathmatch snapshots sync active-level roaming ghoul movement and death to Guest", () => {
	const host = new GameWorld(31415);
	host.onlineRole = "host";
	host.localSlot = 0;
	host.setDeathmatch(true, [0, 1], { botCount: 1 });
	host.loadLevel(3, false); // Tower
	host.state = "playing";

	const guest = new GameWorld(31415);
	guest.onlineRole = "guest";
	guest.localSlot = 1;
	guest.setDeathmatch(true, [0, 1], { botCount: 1 });
	guest.loadLevel(3, false);
	guest.state = "playing";

	const hostGhouls = host.enemies.filter((e) => e.homeLevel === 3 && e.dmRoam);
	const guestGhouls = guest.enemies.filter((e) => e.homeLevel === 3 && e.dmRoam);
	assert.equal(hostGhouls.length, guestGhouls.length, "Host and Guest should spawn deterministic identical ghoul count");

	// Step Host so ghouls roam, then kill one ghoul
	for (let i = 0; i < 60; i++) {
		host.update(1 / 30, EMPTY_INPUT);
	}
	const target = hostGhouls[0];
	host._withPlayer(host.allPlayers[0], () => host.killEnemy(target, 1, 0));

	const snap = host.serializeNetState();
	assert.ok(Array.isArray(snap.e) && snap.e.length > 0, "Online DM snapshot must serialize active-level roaming ghouls");

	guest.applyNetState(snap);

	const guestKilled = guest.enemies.find((e) => e.netId === target.netId);
	assert.equal(guestKilled?.state, "dead", "Guest receives ghoul death state from Host snapshot");

	const hostLive = hostGhouls.find((e) => e.state !== "dead");
	const guestLive = guest.enemies.find((e) => e.netId === hostLive.netId);
	assert.ok(guestLive, "Guest has matching live roaming ghoul");
	assert.ok(Math.hypot(guestLive.x - hostLive.x, guestLive.z - hostLive.z) < 0.05, "Guest ghoul position syncs to Host");
});
