import test from "node:test";
import assert from "node:assert/strict";
import { GameWorld } from "./world.js";
import { createEnemy } from "./damage.js";
import { ENEMY_AIS } from "./enemies.js";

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

function spawnAirborneFlyer(world, type, leapY = 4.8) {
	const pl = world.player;
	const enemy = createEnemy(type, pl.x + 8, pl.z, 0);
	enemy.homeLevel = 1;
	enemy.y = world.level.floorAt(enemy.x, enemy.z);
	enemy.ai = ENEMY_AIS[type];
	enemy.ai.init(enemy, world.ctx);
	enemy.alert = true;
	enemy.state = "fly";
	enemy.leapY = leapY;
	enemy.leapVy = -9; // simulate mid-dive downward velocity before being shot
	world.enemies.push(enemy);
	return enemy;
}

function shootPart(world, enemy, part, dmg) {
	return world._hitEnemy(enemy, {
		part,
		px: enemy.x,
		py: enemy.y + (enemy.leapY || 0) + 1.0,
		pz: enemy.z,
		nx: -1,
		ny: 0,
		nz: 0,
		lx: 0,
		ly: 0,
		lz: 0,
		kind: "blast",
		angle: 0
	}, { x: 1, y: 0, z: 0 }, dmg);
}

test("shooting off an arm or one leg of an airborne flying enemy does not teleport it to the ground", () => {
	for (const type of ["gargoyle", "owl", "angel", "cherub"]) {
		const w = new GameWorld();
		w.start(12345, 1);
		const enemy = spawnAirborneFlyer(w, type, 5.2);
		enemy.parts.torso.hp = 500; // keep alive so we test limb-sever survivability

		// Shoot off one arm while flying
		shootPart(w, enemy, "armL", enemy.parts.armL.hp + 50);
		assert.equal(enemy.parts.armL.severed, true, `${type} armL should sever`);
		assert.equal(enemy.alive, true, `${type} should remain alive after losing one arm`);
		assert.ok(enemy.leapY >= 5.0, `${type} must stay airborne after arm sever, got leapY=${enemy.leapY}`);

		// Shoot off one leg while flying (still has 1 leg + wings -> still airborne)
		shootPart(w, enemy, "legL", enemy.parts.legL.hp + 50);
		assert.equal(enemy.parts.legL.severed, true, `${type} legL should sever`);
		assert.equal(enemy.alive, true, `${type} should remain alive after losing one leg`);
		assert.ok(enemy.leapY >= 5.0, `${type} must stay airborne after losing 1 leg, got leapY=${enemy.leapY}`);
		assert.equal(enemy.leapVy, 0, `${type} leapVy should be reset cleanly on limb sever`);

		// Step a few frames to verify it does not snap to y=0 on AI update
		for (let i = 0; i < 6; i++) w.update(1 / 60, IDLE);
		assert.ok(enemy.leapY >= 3.5, `${type} should stay flying over subsequent frames, got leapY=${enemy.leapY}`);
	}
});

test("severing both legs or a wing of an airborne flyer falls smoothly under gravity instead of snapping to the ground", () => {
	// Case A: losing both legs while high in the air
	{
		const w = new GameWorld();
		w.start(12345, 1);
		const enemy = spawnAirborneFlyer(w, "gargoyle", 5.0);
		enemy.parts.torso.hp = 500;
		shootPart(w, enemy, "legL", enemy.parts.legL.hp + 50);
		shootPart(w, enemy, "legR", enemy.parts.legR.hp + 50);
		assert.equal(enemy.parts.legL.severed, true);
		assert.equal(enemy.parts.legR.severed, true);
		assert.ok(enemy.leapY >= 4.9, `gargoyle must not teleport to ground immediately when both legs severed, got leapY=${enemy.leapY}`);

		// After 5 frames (~0.083s), gravity should only have pulled it down ~0.08-0.12m, NOT to 0
		for (let i = 0; i < 5; i++) w.update(1 / 60, IDLE);
		assert.ok(enemy.leapY > 4.0 && enemy.leapY < 5.0, `gargoyle should fall gradually under gravity, got leapY=${enemy.leapY}`);

		// After 60 frames (~1s), it should reach the ground smoothly
		for (let i = 0; i < 60; i++) w.update(1 / 60, IDLE);
		assert.equal(enemy.leapY, 0, "grounded legless gargoyle should eventually land on the floor");
	}

	// Case B: shooting off a wing mid-dive
	{
		const w = new GameWorld();
		w.start(12345, 1);
		const enemy = spawnAirborneFlyer(w, "owl", 4.6);
		enemy.wingHp.L = 5;
		shootPart(w, enemy, "wingL", 20);
		assert.equal(enemy.wingLost.L, true);
		assert.ok(enemy.leapY >= 4.5, `owl must not teleport to ground when wing is torn off, got leapY=${enemy.leapY}`);
		assert.equal(enemy.leapVy, 0, "wing sever should zero any stale downward dive velocity");

		for (let i = 0; i < 5; i++) w.update(1 / 60, IDLE);
		assert.ok(enemy.leapY > 3.5 && enemy.leapY < 4.6, `owl should descend smoothly after losing a wing, got leapY=${enemy.leapY}`);
	}
});

test("slumping an airborne enemy preserves its height and descends smoothly under gravity", () => {
	const w = new GameWorld();
	w.start(12345, 1);
	const enemy = spawnAirborneFlyer(w, "gargoyle", 4.4);
	enemy.leapVy = 0;
	w._slumpEnemy(enemy);
	assert.equal(enemy.slumped, true);
	assert.ok(enemy.leapY >= 4.3, `slumping must not instantly snap enemy to ground, got leapY=${enemy.leapY}`);

	for (let i = 0; i < 5; i++) w.update(1 / 60, IDLE);
	assert.ok(enemy.leapY > 3.5 && enemy.leapY < 4.4, `slumped airborne enemy should fall smoothly, got leapY=${enemy.leapY}`);

	for (let i = 0; i < 60; i++) w.update(1 / 60, IDLE);
	assert.equal(enemy.leapY, 0, "slumped airborne enemy should settle smoothly onto the floor");
});
