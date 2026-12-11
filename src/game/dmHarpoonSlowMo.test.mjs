import test from "node:test";
import assert from "node:assert/strict";
import { HARPOON_CFG, PLAYER_CFG } from "./constants.js";
import { EMPTY_INPUT, GameWorld, findDmHarpoonAssistTarget, raycastPlayerParts } from "./world.js";

function makeDmWorld(opts = {}) {
	const world = new GameWorld(1337);
	world.setDeathmatch(true, [0], { botCount: opts.dmBotCount ?? 2 });
	world.start(1);
	world.state = "playing";
	world.cutscene = null;
	const p0 = world.allPlayers[0];
	const base = { x: p0.x, y: p0.y, z: p0.z };
	for (const pl of world.players) {
		pl.alive = true;
		pl.health = 100;
		pl.spawnProtectT = 0;
		pl.dmSlowMoCharge = HARPOON_CFG.dmSlowMoMaxSeconds;
		pl.slowMoScale = 1;
		pl.slowMoStrength = 0;
		pl.slowMoBubble = 0;
		pl.slowMoHeld = false;
	}
	return { world, base };
}

test("Deathmatch harpoon hold-to-aim activates localized slow-mo bubble, slows nearby opponent only, drains/recharges, and fires on release", () => {
	const { world } = makeDmWorld({ dmBotCount: 2, playerCount: 3 });
	const hunter = world.allPlayers[0];
	const nearBot = world.allPlayers[1];
	const farBot = world.allPlayers[2];
	// Put nearBot 8m away (inside 18m bubble) and farBot 40m away (outside 18+6m bubble)
	nearBot.x = hunter.x;
	nearBot.y = hunter.y;
	nearBot.z = hunter.z - 8;
	farBot.x = hunter.x + 40;
	farBot.y = hunter.y;
	farBot.z = hunter.z;

	let drawCount = 0;
	let slowMoEvents = 0;
	let fireCount = 0;
	world.bus.on("harpoon:draw", () => { drawCount++; });
	world.bus.on("world:slowmo", () => { slowMoEvents++; });
	world.bus.on("harpoon:fire", () => { fireCount++; });

	const holdInp = { ...EMPTY_INPUT, harpoon: true };
	for (let i = 0; i < 15; i++) {
		world.update(1 / 30, holdInp);
	}

	assert.equal(drawCount, 1, "harpoon:draw emitted once on hold");
	assert.equal(slowMoEvents, 1, "world:slowmo emitted once on rising edge");
	assert.equal(world.harpoon.phase, "aiming", "harpoon stays in aiming phase while held");
	assert.equal(fireCount, 0, "harpoon does not fire until release");
	assert.ok(hunter.slowMoBubble > 0.85, `hunter bubble should ramp up (got ${hunter.slowMoBubble})`);
	assert.ok(hunter.dmSlowMoCharge < HARPOON_CFG.dmSlowMoMaxSeconds - 0.35, "dmSlowMoCharge drains while aiming");

	// Spatial bubble affects nearBot but NOT farBot
	const nearScale = world.getLocalTimeScale(nearBot.x, nearBot.z, nearBot.id);
	const farScale = world.getLocalTimeScale(farBot.x, farBot.z, farBot.id);
	assert.ok(nearScale < 0.5, `nearby opponent should be slowed (got ${nearScale})`);
	assert.equal(farScale, 1, `distant opponent must stay at 1.0x (got ${farScale})`);

	// Audio slow-mo applies to hunter & victim inside bubble, NOT distant 3rd player
	world.localSlot = 0;
	assert.ok(world.getAudioSlowMo().strength > 0.5, "hunter hears slow-mo");
	world.localSlot = 1;
	assert.ok(world.getAudioSlowMo().strength > 0.5, "nearby opponent inside bubble hears slow-mo");
	world.localSlot = 2;
	assert.equal(world.getAudioSlowMo().strength, 0, "distant player outside bubble hears zero slow-mo");
	world.localSlot = 0;

	// Release fires the harpoon and begins recharging slow-mo charge
	const chargeBeforeRelease = hunter.dmSlowMoCharge;
	world.update(1 / 30, EMPTY_INPUT);
	assert.equal(fireCount, 1, "releasing harpoon fires immediately");
	assert.equal(world.harpoon.phase, "flying", "harpoon transitions to flying on release");

	for (let i = 0; i < 30; i++) {
		world.update(1 / 30, EMPTY_INPUT);
	}
	assert.ok(hunter.dmSlowMoCharge > chargeBeforeRelease + 0.25, "dmSlowMoCharge recharges after release");
});

test("Deathmatch disengage cancels harpoon aiming without firing", () => {
	const { world } = makeDmWorld({ dmBotCount: 1, playerCount: 2 });
	let fireCount = 0;
	world.bus.on("harpoon:fire", () => { fireCount++; });

	world.update(1 / 30, { ...EMPTY_INPUT, harpoon: true });
	assert.equal(world.harpoon.phase, "aiming");

	world.update(1 / 30, { ...EMPTY_INPUT, harpoon: true, disengage: true });
	assert.equal(world.harpoon.phase, "idle", "disengage cancels aiming back to idle");
	assert.equal(fireCount, 0, "canceled aim does not fire");
});

test("raycastPlayerParts prioritizes exact limb hits over padded torso and pads near-misses when pad > 0", () => {
	const target = {
		alive: true,
		x: 0,
		y: 0,
		z: -10,
		yaw: 0,
		crawlBlend: 0,
		limbs: {
			armL: { hp: 36, maxHp: 36, severed: false },
			armR: { hp: 36, maxHp: 36, severed: false },
			legL: { hp: 40, maxHp: 40, severed: false },
			legR: { hp: 40, maxHp: 40, severed: false }
		}
	};

	// Exact aim at left arm (cx = -0.42, cy = 1.28)
	const exactArm = raycastPlayerParts(target, -0.42, 1.28, 0, 0, 0, -1, 30, HARPOON_CFG.dmHarpoonHitPad);
	assert.equal(exactArm?.part, "armL", "exact arm shot hits armL even with harpoon pad enabled");

	// Near-miss just outside left arm edge (cx = -0.42, hx = 0.18 -> outer edge -0.60; aim at -0.68)
	const noPadMiss = raycastPlayerParts(target, -0.68, 1.28, 0, 0, 0, -1, 30, 0);
	const paddedHit = raycastPlayerParts(target, -0.68, 1.28, 0, 0, 0, -1, 30, HARPOON_CFG.dmHarpoonHitPad);
	assert.equal(noPadMiss, null, "unpadded shotgun ray misses at -0.68");
	assert.equal(paddedHit?.part, "armL", "padded harpoon ray catches armL at -0.68");
});

test("findDmHarpoonAssistTarget locks inside cone with LOS and rejects blocked or out-of-cone targets", () => {
	const shooter = { id: 0, alive: true, x: 0, y: 0, z: 0 };
	const victim = { id: 1, alive: true, x: 0.7, y: 0, z: -12, crawlBlend: 0 }; // ~3.3 deg off -Z
	const fwd = { x: 0, y: 0, z: -1 };
	const clearPhys = { hasLOS: () => true };
	const blockedPhys = { hasLOS: () => false };

	const locked = findDmHarpoonAssistTarget([shooter, victim], shooter, clearPhys, 0, 1.24, 0, fwd, 40);
	assert.equal(locked?.player, victim, "target ~3.3 deg off-axis locks with clear LOS");

	const blocked = findDmHarpoonAssistTarget([shooter, victim], shooter, blockedPhys, 0, 1.24, 0, fwd, 40);
	assert.equal(blocked, null, "target behind wall is rejected");

	victim.x = 4.0; // ~18 deg off -Z (outside cone)
	const wide = findDmHarpoonAssistTarget([shooter, victim], shooter, clearPhys, 0, 1.24, 0, fwd, 40);
	assert.equal(wide, null, "target outside assist cone is rejected");
});

test("Deathmatch harpoon rips bot arm onto harpoon, reloads shotgun, then launches it into another player and drops a valid gib", () => {
	const { world } = makeDmWorld({ dmBotCount: 2, playerCount: 3 });
	const hunter = world.allPlayers[0];
	const bot1 = world.allPlayers[1];
	const bot2 = world.allPlayers[2];

	// Place bot1 straight ahead in open space facing +Z (yaw = 0 -> armL is at local x = -0.42, world x = bot1.x - 0.42)
	hunter.yaw = 0;
	hunter.pitch = 0;
	hunter.shells = 2;
	bot1.x = hunter.x + 0.42; // so hunter's straight -Z ray at hunter.x hits bot1's armL at bot1.x - 0.42!
	bot1.y = hunter.y;
	bot1.z = hunter.z - 6;
	bot1.yaw = 0;
	bot1.vx = 0;
	bot1.vz = 0;
	// Put bot2 off to the side for now
	bot2.x = hunter.x + 25;
	bot2.y = hunter.y;
	bot2.z = hunter.z;

	// Mock clear physics raycast so level walls don't interfere with synthetic placement
	const origRay = world.physics.raycast.bind(world.physics);
	const origLos = world.physics.hasLOS.bind(world.physics);
	world.physics.raycast = () => null;
	world.physics.hasLOS = () => true;

	try {
		// Aim slightly down from eyeY (~1.62) to arm height (~1.28)
		const dy = (bot1.y + 1.28) - hunter.eyeY;
		hunter.pitch = Math.atan2(dy, 6);

		// Fire harpoon directly at bot1's left arm
		world._withPlayer(hunter, () => world.fireHarpoon());
		assert.equal(world.harpoon.phase, "flying");

		const gibsBefore = world.gibs.bodies.length;
		// Step harpoon flight until it hits bot1's arm and starts retracting
		for (let i = 0; i < 15 && world.harpoon.phase === "flying"; i++) {
			world._withPlayer(hunter, () => world._updateHarpoon(1 / 30, 1 / 30));
		}

		assert.equal(bot1.limbs.armL.severed, true, "bot1 left arm should be severed");
		assert.equal(world.harpoon.phase, "retracting", "harpoon retracts after ripping limb");
		assert.ok(world.harpoon.carry, "ripped limb should be attached to harpoon.carry");
		assert.equal(world.harpoon.carry.type, "player");
		assert.equal(world.harpoon.carry.part, "armL");
		assert.equal(world.gibs.bodies.length, gibsBefore, "caught limb does not spawn a duplicate floor gib");
		assert.equal(hunter.shells, PLAYER_CFG.maxShells, "ripping an arm reloads shotgun to max shells");

		// Retract harpoon back to idle with limb still loaded
		for (let i = 0; i < 40 && world.harpoon.phase !== "idle"; i++) {
			world._withPlayer(hunter, () => world._updateHarpoon(1 / 30, 1 / 30));
		}
		assert.equal(world.harpoon.phase, "idle");
		assert.equal(world.harpoon.carry?.part, "armL", "limb remains loaded on harpoon when idle");

		// Verify online snapshot serializes & deserializes hp.carry cleanly
		const snap = world.serializeNetState();
		const guest = new GameWorld(1337);
		guest.onlineRole = "guest";
		guest.localSlot = 1;
		guest.setDeathmatch(true, [0], { botCount: 2 });
		guest.start(1);
		guest.applyNetState(snap);
		assert.equal(guest.allHarpoons[0].carry?.type, "player", "guest receives carried player limb type");
		assert.equal(guest.allHarpoons[0].carry?.part, "armL", "guest receives carried player limb part");

		// Now launch the carried limb at bot2!
		bot1.x = hunter.x + 30;
		bot2.x = hunter.x;
		bot2.y = hunter.y;
		bot2.z = hunter.z - 7;
		bot2.yaw = 0;
		bot2.health = 100;
		const hpBefore = bot2.health;
		hunter.pitch = Math.atan2((bot2.y + 1.24) - hunter.eyeY, 7);
		world.harpoon.cooldown = 0;

		world._withPlayer(hunter, () => world.fireHarpoon());
		assert.equal(world.harpoon.carry, null, "firing moves limb from carry to thrown");
		assert.equal(world.harpoon.thrown?.type, "player");
		assert.equal(world.harpoon.thrown?.part, "armL");

		for (let i = 0; i < 20 && world.harpoon.phase === "flying"; i++) {
			world._withPlayer(hunter, () => world._updateHarpoon(1 / 30, 1 / 30));
		}

		assert.ok(bot2.health < hpBefore - 30, `launched limb should deal heavy damage to bot2 (hp=${bot2.health})`);
		assert.equal(world.harpoon.thrown, null, "thrown limb is spent after hitting bot2");
		assert.equal(world.harpoon.phase, "retracting");

		// Dropped gib should have valid finite coordinates & radius so it can be scooped up again!
		const dropped = world.gibs.bodies.find((g) => g.type === "player" && g.part === "armL");
		assert.ok(dropped, "launched limb drops as a player limb gib on impact");
		assert.ok(Number.isFinite(dropped.y), `dropped limb gib y must be finite (got ${dropped.y})`);
		assert.ok(dropped.radius > 0, "dropped limb gib has positive radius");

		// Retract to idle, then harpoon the dropped limb off the floor to snag it back!
		for (let i = 0; i < 40 && world.harpoon.phase !== "idle"; i++) {
			world._withPlayer(hunter, () => world._updateHarpoon(1 / 30, 1 / 30));
		}
		world.harpoon.cooldown = 0;
		bot2.x = hunter.x + 35;
		dropped.x = hunter.x;
		dropped.y = hunter.y + 0.3;
		dropped.z = hunter.z - 5;
		hunter.pitch = Math.atan2(dropped.y - hunter.eyeY, 5);

		world._withPlayer(hunter, () => world.fireHarpoon());
		for (let i = 0; i < 15 && world.harpoon.phase === "flying"; i++) {
			world._withPlayer(hunter, () => world._updateHarpoon(1 / 30, 1 / 30));
		}
		assert.equal(world.harpoon.carry?.type, "player", "ground player limb can be snagged back onto harpoon");
		assert.equal(world.harpoon.carry?.part, "armL");
	} finally {
		world.physics.raycast = origRay;
		world.physics.hasLOS = origLos;
	}
});
