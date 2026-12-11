import test from "node:test";
import assert from "node:assert/strict";
import { Player } from "./player.js";
import { PlayerController, HumanInputController, createEmptyPlayerInput } from "./playerInput.js";
import {
	BOT_CFG,
	BOT_DIFFICULTIES,
	BotController,
	getBotDifficultyConfig,
	isWithinVisionCone,
	sanitizeBotDifficulty,
	wrapAngleDiff
} from "./botAI.js";
import { selectDeathmatchRespawn } from "./dmSpawns.js";
import { GameWorld } from "./world.js";

function makeStubBus() {
	return { emit() {} };
}

function makeStubLevel() {
	return {
		cell: 4,
		playerStart: { x: 0, y: 0, z: 0, yaw: 0 },
		floorAt: () => 0,
		floorAtForY: () => 0,
		ceilAt: () => 8,
		ceilAtForY: () => 8,
		wallTopAt: () => 8,
		roofAt: () => -1,
		isPitAt: () => false,
		isAcidAt: () => false,
		isBloodAt: () => false,
		isLavaAt: () => false,
		isOutdoorAt: () => false,
		isSkyOpenAt: () => false,
		isSolid: () => false
	};
}

function makeStubPhysics({ losFn = () => true, raycastFn = () => null } = {}) {
	return {
		moveCircle: (x, z, _r, dx, dz) => ({
			x: x + dx,
			z: z + dz,
			hit: false
		}),
		hasLOS: losFn,
		raycast: raycastFn
	};
}

function makeRng(seed = 1) {
	let s = seed >>> 0;
	const next = () => {
		s = (Math.imul(1664525, s) + 1013904223) >>> 0;
		return s / 4294967296;
	};
	return { float: next, next };
}

function makePlayer(level, physics, id, pos = { x: 0, y: 0, z: 0 }, yaw = 0) {
	const p = new Player(level, physics, makeStubBus(), id);
	p.respawnAt(pos, yaw);
	return p;
}

class ScriptedController extends PlayerController {
	constructor(frames) {
		super("human");
		this.frames = frames;
		this.idx = 0;
	}
	sampleInput() {
		const f = this.frames[Math.min(this.idx, this.frames.length - 1)] || {};
		this.idx++;
		return f;
	}
}

test("Player movement, aiming, and shooting are driven by an abstract PlayerController", () => {
	const level = makeStubLevel();
	const physics = makeStubPhysics();
	const player = makePlayer(level, physics, 0);

	const ctrl = new ScriptedController([
		{ moveX: 0, moveZ: 1, lookYaw: 0.25, lookPitch: -0.1, fire: true, sword: true }
	]);
	player.setController(ctrl);

	const startZ = player.z;
	for (let i = 0; i < 10; i++) {
		player.update(1 / 60, null, false, {});
	}

	assert.equal(player.isBot, false);
	assert.ok(player.z < startZ - 0.1 || Math.hypot(player.x, player.z) > 0.1, "player moved purely via controller input");
	assert.notEqual(player.yaw, 0, "player rotated yaw via controller");
	assert.ok(player.pitch < 0, "player rotated pitch via controller");
	assert.equal(player.wantsFire, true, "player recorded fire intent from controller");
	assert.equal(player.wantsSword, true, "player recorded sword intent from controller");

	// HumanInputController adapts raw per-frame inputs cleanly
	const human = new HumanInputController();
	player.setController(human);
	human.setFrameInput({ moveX: 1, moveZ: 0, lookYaw: 0, lookPitch: 0, fire: false });
	const out = player.readInput(1 / 60, {});
	assert.equal(out.moveX, 1);
	assert.equal(out.fire, false);
});

test("isWithinVisionCone enforces range and vision half-angle accurately", () => {
	const halfCos = Math.cos(1.0);
	assert.equal(isWithinVisionCone(0, 0, 0, 0, -12, 40, halfCos), true, "target straight ahead is visible");
	assert.equal(isWithinVisionCone(0, 0, 0, 8, -12, 40, halfCos), true, "target inside cone is visible");
	assert.equal(isWithinVisionCone(0, 0, 0, 0, 12, 40, halfCos), false, "target directly behind is outside cone");
	assert.equal(isWithinVisionCone(0, 0, 0, 0, -55, 40, halfCos), false, "target beyond range is ignored");
});

test("BotController patrols waypoints and steers around walls via raycast whiskers", () => {
	const level = makeStubLevel();
	const bot = makePlayer(level, makeStubPhysics(), 1, { x: 0, y: 0, z: 0 }, 0);
	const ctrl = new BotController(1);
	bot.setController(ctrl);

	const waypoints = [
		{ x: 0, y: 0, z: -20 },
		{ x: 20, y: 0, z: -20 },
		{ x: 20, y: 0, z: 0 }
	];

	// Clear forward path -> moves forward toward waypoint
	const clearPhys = makeStubPhysics({ raycastFn: () => null });
	const inpClear = ctrl.sampleInput(bot, 1 / 60, {
		level,
		physics: clearPhys,
		players: [bot],
		waypoints,
		rng: makeRng(7)
	});
	assert.ok(inpClear.moveZ > 0.3, `expected forward patrol movement, got moveZ=${inpClear.moveZ}`);
	assert.ok(ctrl.waypoint, "bot selected a patrol waypoint");

	// Wall directly ahead and to the left, right whisker clear -> steers right
	const wallPhys = makeStubPhysics({
		raycastFn: (_x, _y, _z, dx, _dy, _dz) => {
			// Forward is (0, -1), right is (+1, 0)
			if (dx <= 0.15) return { t: 1.4 };
			return null;
		}
	});
	bot.respawnAt({ x: 0, y: 0, z: 0 }, 0);
	ctrl.waypoint = { x: 0, y: 0, z: -20 };
	const inpSteer = ctrl.sampleInput(bot, 1 / 60, {
		level,
		physics: wallPhys,
		players: [bot],
		waypoints,
		rng: makeRng(7)
	});
	assert.ok(inpSteer.moveX > 0.25 || inpSteer.lookYaw < 0, "bot steers right around left/front wall obstacle");
});

test("BotController acquires nearest LOS enemy inside vision cone and ignores occluded/behind enemies", () => {
	const level = makeStubLevel();
	const stubPhys = makeStubPhysics();
	const bot = makePlayer(level, stubPhys, 1, { x: 0, y: 0, z: 0 }, 0);
	const occludedNear = makePlayer(level, stubPhys, 0, { x: 0, y: 0, z: -8 }, 0);
	const behindNear = makePlayer(level, stubPhys, 2, { x: 0, y: 0, z: 10 }, 0);
	const visibleEnemy = makePlayer(level, stubPhys, 3, { x: 2, y: 0, z: -18 }, 0);

	const physics = makeStubPhysics({
		losFn: (_ax, _ay, _az, _bx, _by, bz) => {
			if (Math.abs(bz - (-8)) < 1) return false;
			return true;
		}
	});

	const ctrl = new BotController(1);
	ctrl.sampleInput(bot, 1 / 60, {
		level,
		physics,
		players: [occludedNear, bot, behindNear, visibleEnemy],
		waypoints: [{ x: 10, y: 0, z: 10 }],
		rng: makeRng(11)
	});

	assert.equal(ctrl.targetId, 3, "bot selected the visible enemy inside vision cone, ignoring occluded and rear enemies");
});

test("BotController smoothly rotates, respects reaction delay, strafes, and fires with aim spread", () => {
	const level = makeStubLevel();
	const physics = makeStubPhysics({ losFn: () => true, raycastFn: () => null });
	const bot = makePlayer(level, physics, 1, { x: 0, y: 0, z: 0 }, 0);
	const enemy = makePlayer(level, physics, 0, { x: -10, y: 0, z: -10 }, 0);

	const ctrl = new BotController(1, {
		reactionDelayMin: 0.25,
		reactionDelayMax: 0.30,
		yawTurnSpeed: 5.0
	});
	bot.setController(ctrl);

	const ctx = {
		level,
		physics,
		players: [enemy, bot],
		waypoints: [{ x: 0, y: 0, z: -10 }],
		rng: makeRng(42)
	};

	// First frame: spotted enemy, smoothly turns (does not snap instantaneously) and does NOT fire immediately due to reaction delay
	const first = ctrl.sampleInput(bot, 1 / 60, ctx);
	assert.equal(ctrl.targetId, 0);
	assert.ok(Math.abs(first.lookYaw) > 0 && Math.abs(first.lookYaw) <= 5.0 / 60 + 1e-6, "yaw turn rate is smoothly clamped");
	assert.equal(first.fire, false, "reaction delay prevents instant frame-1 shot");

	// Simulate 4s of combat: bot fires after reaction delay and strafes only occasionally (not constantly)
	let fired = false;
	let strafeFrames = 0;
	let calmFrames = 0;
	const aimErrors = [];
	for (let i = 0; i < 240; i++) {
		const sample = ctrl.sampleInput(bot, 1 / 60, ctx);
		if (Math.abs(sample.moveX) > 0.05) strafeFrames++;
		else calmFrames++;
		bot.update(1 / 60, sample, false, ctx);
		if (bot.wantsFire) {
			fired = true;
			const idealYaw = Math.atan2(-(enemy.x - bot.x), -(enemy.z - bot.z));
			aimErrors.push(Math.abs(wrapAngleDiff(bot.yaw, idealYaw)));
		}
	}
	assert.equal(fired, true, "bot fires after reaction delay once aligned with target");
	assert.ok(aimErrors.some((e) => e > 0.002), "aim spread prevents perfectly robotic 0-error aim");
	assert.ok(strafeFrames > 0, "bot still strafes occasionally during combat");
	assert.ok(calmFrames > strafeFrames, `bot spends majority of combat not strafing (strafe=${strafeFrames}, calm=${calmFrames})`);
});

test("GameWorld 4-player Deathmatch fills empty slots with AI bots on request, tracks K/D, and respawns bots", () => {
	const world = new GameWorld(1337);

	// 1. Default (no bots requested): only human slots are active
	world.setDeathmatch(true, [0, 1], { fillBots: false });
	assert.deepEqual(world.activeSlots, [0, 1]);
	assert.deepEqual(world.botSlots, []);
	assert.equal(world.players.filter((p) => p.isBot).length, 0);

	// 2. Partial humans (2 humans) + fillBots -> 2 humans + 2 bots = 4 combatants
	world.setDeathmatch(true, [0, 2], { fillBots: true });
	assert.deepEqual(world.activeSlots, [0, 1, 2, 3]);
	assert.deepEqual(world.botSlots, [1, 3]);
	assert.equal(world.allPlayers[0].isBot, false);
	assert.equal(world.allPlayers[1].isBot, true);
	assert.equal(world.allPlayers[2].isBot, false);
	assert.equal(world.allPlayers[3].isBot, true);

	// 3. Solo human + fillBots -> 1 human + 3 bots = 4 total combatants
	world.setDeathmatch(true, [0], { fillBots: true, respawnDelay: 1.5, killLimit: 3 });
	world.loadLevel(1, false);
	world.start();
	assert.equal(world.players.length, 4);
	assert.deepEqual(world.botSlots, [1, 2, 3]);
	assert.ok(world.dmWaypoints.length >= 4, "deathmatch cached valid level waypoints for bot patrol");

	// Record initial bot positions and simulate 1.5s so bots patrol/move via their controllers
	const initPos = world.botSlots.map((s) => ({ x: world.allPlayers[s].x, z: world.allPlayers[s].z }));
	const idleHuman = createEmptyPlayerInput();
	for (let i = 0; i < 90; i++) {
		world.update(1 / 60, idleHuman);
	}
	let movedBots = 0;
	for (let i = 0; i < world.botSlots.length; i++) {
		const b = world.allPlayers[world.botSlots[i]];
		assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z), "bot coordinates stay finite");
		if (Math.hypot(b.x - initPos[i].x, b.z - initPos[i].z) > 0.25) movedBots++;
	}
	assert.ok(movedBots >= 1, "at least one bot navigated across the arena via BotController");

	// 4. Bot takes lethal damage from human P1 -> kills & deaths tracked on 4-player scoreboard
	const p0 = world.allPlayers[0];
	const victim = world.allPlayers[1];
	victim.spawnProtectT = 0;
	const killsBefore = p0.kills;
	const deathsBefore = victim.deaths;
	world.hurtPlayer(200, p0.x, p0.z, 0, p0, "shotgun", victim);

	assert.equal(victim.alive, false, "bot dies on lethal damage");
	assert.equal(p0.kills, killsBefore + 1, "killer kills incremented");
	assert.equal(victim.deaths, deathsBefore + 1, "victim bot deaths incremented");
	assert.ok(victim.respawnT > 0, "victim bot queued for respawn after delay");

	const standings = world.getDeathmatchStandings();
	assert.equal(standings.length, 4, "scoreboard tracks all 4 combatants");
	const p1Row = standings.find((r) => r.id === 0);
	const botRow = standings.find((r) => r.id === 1);
	assert.equal(p1Row.isBot, false);
	assert.equal(botRow.isBot, true);
	assert.equal(p1Row.kills, killsBefore + 1);
	assert.equal(botRow.deaths, deathsBefore + 1);

	// 5. Advance past respawn delay -> bot respawns alive with full health at a valid level position
	let respawnEvents = 0;
	const offRespawn = world.bus.on("player:respawn", (ev) => {
		if (ev.playerIndex === 1) respawnEvents++;
	});
	for (let i = 0; i < 120; i++) {
		world.update(1 / 60, idleHuman);
		if (victim.alive) break;
	}
	offRespawn();
	assert.equal(victim.alive, true, "bot respawned alive after delay");
	assert.equal(victim.health, 100, "respawned bot restored to full health");
	assert.ok(respawnEvents >= 1, "player:respawn event emitted for bot");
	assert.equal(world.level.isSolidAt(victim.x, victim.z), false, "bot respawned in non-solid walkable cell");

	// 6. Reaching kill limit finishes the match cleanly
	p0.kills = world.dmKillLimit - 1;
	victim.spawnProtectT = 0;
	world.hurtPlayer(200, p0.x, p0.z, 0, p0, "shotgun", victim);
	assert.equal(world.dmMatchOver, true, "match finishes when kill limit is reached");
	assert.equal(world.dmWinner, 0, "winner matches player who reached kill limit");
	assert.equal(world.state, "won");
});

test("selectDeathmatchRespawn picks the safest spawn point farthest from living enemies", () => {
	const candidates = [
		{ x: 0, y: 0, z: 0 },
		{ x: 10, y: 0, z: 0 },
		{ x: 50, y: 0, z: 50 }
	];
	const enemies = [{ id: 0, alive: true, x: 2, y: 0, z: 1 }];
	const chosen = selectDeathmatchRespawn(candidates, enemies, makeRng(3));
	assert.equal(chosen.x, 50);
	assert.equal(chosen.z, 50);
});

test("BotController aim spread is biased away from dead center and widens against moving targets", () => {
	const bot = new BotController(1);
	const rng = makeRng(42);
	let staticSum = 0;
	let movingSum = 0;
	let minMag = Infinity;
	for (let i = 0; i < 40; i++) {
		bot._rollAimSpread({ rng }, 12, 0);
		const m = Math.abs(bot.spreadYaw);
		staticSum += m;
		if (m < minMag) minMag = m;
	}
	for (let i = 0; i < 40; i++) {
		bot._rollAimSpread({ rng }, 12, 6.0);
		movingSum += Math.abs(bot.spreadYaw);
	}
	assert.ok(minMag >= BOT_CFG.aimSpreadYawMax * 0.25, "bot aim spread stays meaningfully off dead-center");
	assert.ok(movingSum / 40 > staticSum / 40 + 0.02, "bot aim spread widens against strafing/moving targets");
	assert.ok(BOT_CFG.reactionDelayMin >= 0.32 && BOT_CFG.firePauseMin >= 0.45, "bot reaction delay and fire cadence give humans fair counterplay");
});

test("NavGrid multi-slot LRU cache serves 3 distinct bot goals without thrashing", () => {
	const world = new GameWorld(77);
	world.setDeathmatch(true, [0], { fillBots: true });
	world.loadLevel(1, false);
	const nav = world.nav;
	const wps = world.dmWaypoints;
	assert.ok(wps.length >= 3, "level has waypoints for nav cache test");
	const g1 = wps[0];
	const g2 = wps[Math.floor(wps.length / 3)];
	const g3 = wps[Math.floor((wps.length * 2) / 3)];

	nav.ensureField(g1.x, g1.z);
	const buf1 = nav.dist;
	nav.ensureField(g2.x, g2.z);
	const buf2 = nav.dist;
	nav.ensureField(g3.x, g3.z);
	const buf3 = nav.dist;

	assert.equal(nav._fieldCache.length, 3, "cache retains all 3 distinct bot goals simultaneously");
	assert.notEqual(buf1, buf2);
	assert.notEqual(buf2, buf3);
	const builtAt1 = nav._fieldCache[0].builtAt;
	nav.tick(0.2);
	nav.ensureField(g1.x, g1.z);
	assert.equal(nav.dist, buf1, "revisiting goal 1 hits cached field buffer");
	assert.equal(nav._fieldCache[0].builtAt, builtAt1, "cached field was not rebuilt within TTL");
});

test("GameWorld.setDeathmatch respects explicit botCount (0..3) and clamps to open slots", () => {
	const world = new GameWorld(2026);

	world.setDeathmatch(true, [0], { botCount: 0 });
	assert.deepEqual(world.activeSlots, [0]);
	assert.deepEqual(world.botSlots, []);
	assert.equal(world.dmBotCount, 0);

	world.setDeathmatch(true, [0], { botCount: 1 });
	assert.deepEqual(world.activeSlots, [0, 1]);
	assert.deepEqual(world.botSlots, [1]);
	assert.equal(world.dmBotCount, 1);

	world.setDeathmatch(true, [0], { botCount: 2 });
	assert.deepEqual(world.activeSlots, [0, 1, 2]);
	assert.deepEqual(world.botSlots, [1, 2]);
	assert.equal(world.dmBotCount, 2);

	world.setDeathmatch(true, [0], { botCount: 3 });
	assert.deepEqual(world.activeSlots, [0, 1, 2, 3]);
	assert.deepEqual(world.botSlots, [1, 2, 3]);
	assert.equal(world.dmBotCount, 3);

	// With 2 humans ([0, 2]), requesting 1 bot fills only 1 open slot; requesting 3 clamps to the 2 open slots
	world.setDeathmatch(true, [0, 2], { botCount: 1 });
	assert.deepEqual(world.activeSlots, [0, 1, 2]);
	assert.deepEqual(world.botSlots, [1]);

	world.setDeathmatch(true, [0, 2], { botCount: 3 });
	assert.deepEqual(world.activeSlots, [0, 1, 2, 3]);
	assert.deepEqual(world.botSlots, [1, 3]);
});

test("Bot difficulty presets scale cleanly from Easy -> Mild -> Extra Angry and wire through GameWorld", () => {
	assert.deepEqual(BOT_DIFFICULTIES.map((d) => d.id), ["easy", "mild", "extra_angry"]);
	assert.equal(sanitizeBotDifficulty("easy"), "easy");
	assert.equal(sanitizeBotDifficulty("Mild"), "mild");
	assert.equal(sanitizeBotDifficulty("extra angry"), "extra_angry");
	assert.equal(sanitizeBotDifficulty("extra-angry"), "extra_angry");
	assert.equal(sanitizeBotDifficulty("unknown"), "mild");
	assert.equal(sanitizeBotDifficulty(null), "mild");

	const easy = getBotDifficultyConfig("easy");
	const mild = getBotDifficultyConfig("mild");
	const angry = getBotDifficultyConfig("extra_angry");

	// Mild preserves baseline BOT_CFG tuning
	assert.equal(mild.yawTurnSpeed, BOT_CFG.yawTurnSpeed);
	assert.equal(mild.aimSpreadYawMax, BOT_CFG.aimSpreadYawMax);
	assert.equal(mild.reactionDelayMin, BOT_CFG.reactionDelayMin);

	// Monotonic progression: Easy < Mild < Extra Angry in aggressiveness, speed, vision, accuracy, and flight
	assert.ok(easy.visionRange < mild.visionRange && mild.visionRange < angry.visionRange, "vision range scales up with difficulty");
	assert.ok(easy.yawTurnSpeed < mild.yawTurnSpeed && mild.yawTurnSpeed < angry.yawTurnSpeed, "turn speed scales up with difficulty");
	assert.ok(easy.reactionDelayMin > mild.reactionDelayMin && mild.reactionDelayMin > angry.reactionDelayMin, "reaction delay decreases with difficulty");
	assert.ok(easy.aimSpreadYawMax > mild.aimSpreadYawMax && mild.aimSpreadYawMax > angry.aimSpreadYawMax, "aim spread tightens with difficulty");
	assert.ok(easy.firePauseMin > mild.firePauseMin && mild.firePauseMin > angry.firePauseMin, "fire cadence speeds up with difficulty");
	assert.ok(easy.strafeSpeed < mild.strafeSpeed && mild.strafeSpeed < angry.strafeSpeed, "strafe speed scales up with difficulty");
	assert.ok(easy.flyCombatProb < mild.flyCombatProb && mild.flyCombatProb < angry.flyCombatProb, "combat flight frequency scales up with difficulty");
	assert.ok(easy.flyCooldownMin > mild.flyCooldownMin && mild.flyCooldownMin > angry.flyCooldownMin, "flight cooldown shortens with difficulty");
	assert.ok(easy.flyMaxHeight < mild.flyMaxHeight && mild.flyMaxHeight < angry.flyMaxHeight, "flight cruise height scales up with difficulty");

	// GameWorld passes botDifficulty into every BotController instance
	const world = new GameWorld(9001);
	world.setDeathmatch(true, [0], { botCount: 2, botDifficulty: "extra_angry" });
	assert.equal(world.dmBotDifficulty, "extra_angry");
	assert.equal(world.allPlayers[1].controller.difficulty, "extra_angry");
	assert.equal(world.allPlayers[2].controller.difficulty, "extra_angry");
	assert.equal(world.allPlayers[1].controller.cfg.yawTurnSpeed, angry.yawTurnSpeed);

	world.setDeathmatch(true, [0], { botCount: 1, botDifficulty: "easy" });
	assert.equal(world.dmBotDifficulty, "easy");
	assert.equal(world.allPlayers[1].controller.difficulty, "easy");
	assert.equal(world.allPlayers[1].controller.cfg.aimSpreadYawMax, easy.aimSpreadYawMax);
});

test("BotController executes combat flight against airborne targets, respects headroom/crawling, and hovers below ceiling", () => {
	const level = { ...makeStubLevel(), ceilAt: () => 14, ceilAtForY: () => 14, isOutdoorAt: () => true };
	const physics = makeStubPhysics({ losFn: () => true, raycastFn: () => null });
	const bot = makePlayer(level, physics, 1, { x: 0, y: 0, z: 0 }, 0);
	const airborneEnemy = makePlayer(level, physics, 0, { x: 0, y: 4.5, z: -12 }, 0);
	airborneEnemy.onGround = false;
	airborneEnemy.wingFlying = true;

	const ctrl = new BotController(1, { difficulty: "mild" });
	bot.setController(ctrl);
	ctrl.flyCooldownT = 0;

	const ctx = {
		level,
		physics,
		players: [airborneEnemy, bot],
		waypoints: [{ x: 0, y: 0, z: -20 }],
		rng: makeRng(101)
	};

	let flewFrames = 0;
	let peakY = 0;
	for (let i = 0; i < 120; i++) {
		bot.update(1 / 60, null, false, ctx);
		if (bot.wingFlying) flewFrames++;
		if (bot.y > peakY) peakY = bot.y;
	}
	assert.ok(flewFrames > 15, `expected bot to take flight against airborne enemy (flewFrames=${flewFrames})`);
	assert.ok(peakY >= 1.8, `expected bot to ascend into air (peakY=${peakY.toFixed(2)})`);
	assert.ok(peakY < 14 - 1.5, `bot must stay safely below ceiling (peakY=${peakY.toFixed(2)})`);
	assert.ok(bot.wingEnergy > 0, "voluntary flight stops before completely draining wing stamina");

	// Low ceiling suppresses voluntary flight
	const lowLevel = { ...makeStubLevel(), ceilAt: () => 3.2, ceilAtForY: () => 3.2 };
	const lowBot = makePlayer(lowLevel, physics, 2, { x: 0, y: 0, z: 0 }, 0);
	const lowCtrl = new BotController(2, { difficulty: "extra_angry" });
	lowBot.setController(lowCtrl);
	lowCtrl.flyCooldownT = 0;
	const lowSample = lowCtrl.sampleInput(lowBot, 1 / 60, { ...ctx, level: lowLevel, players: [airborneEnemy, lowBot] });
	assert.equal(lowSample.fly, false, "bot must not start voluntary flight under a low ceiling");

	// Crawling bot (both legs severed) never requests flight
	const crawlBot = makePlayer(level, physics, 3, { x: 0, y: 0, z: 0 }, 0);
	crawlBot.limbs.legL.severed = true;
	crawlBot.limbs.legR.severed = true;
	const crawlCtrl = new BotController(3, { difficulty: "extra_angry" });
	crawlBot.setController(crawlCtrl);
	crawlCtrl.flyCooldownT = 0;
	const crawlSample = crawlCtrl.sampleInput(crawlBot, 1 / 60, { ...ctx, players: [airborneEnemy, crawlBot] });
	assert.equal(crawlSample.fly, false, "crawling bot with both legs severed cannot fly");
});

test("BotController flies to climb elevated waypoints, cross pits, and escape liquid/lava hazards", () => {
	const physics = makeStubPhysics({ losFn: () => true, raycastFn: () => null });

	// 1. Climb to elevated waypoint
	const highLevel = { ...makeStubLevel(), ceilAt: () => 16, ceilAtForY: () => 16 };
	const botClimb = makePlayer(highLevel, physics, 1, { x: 0, y: 0, z: 0 }, 0);
	const ctrlClimb = new BotController(1);
	botClimb.setController(ctrlClimb);
	ctrlClimb.waypoint = { x: 0, y: 4.5, z: -15 };
	const climbInp = ctrlClimb.sampleInput(botClimb, 1 / 60, {
		level: highLevel,
		physics,
		players: [botClimb],
		waypoints: [{ x: 0, y: 4.5, z: -15 }],
		rng: makeRng(5)
	});
	assert.equal(climbInp.fly, true, "bot flies up toward elevated waypoint");
	assert.equal(ctrlClimb.flyMode, "climb");

	// 2. Gap crossing over a pit directly ahead
	const pitLevel = {
		...makeStubLevel(),
		ceilAt: () => 16,
		ceilAtForY: () => 16,
		isPitAt: (_x, z) => z < -1.0 && z > -6.0
	};
	const botGap = makePlayer(pitLevel, physics, 2, { x: 0, y: 0, z: 0 }, 0);
	const ctrlGap = new BotController(2);
	botGap.setController(ctrlGap);
	ctrlGap.waypoint = { x: 0, y: 0, z: -18 };
	const gapInp = ctrlGap.sampleInput(botGap, 1 / 60, {
		level: pitLevel,
		physics,
		players: [botGap],
		waypoints: [{ x: 0, y: 0, z: -18 }],
		rng: makeRng(9)
	});
	assert.equal(gapInp.fly, true, "bot engages wings to fly across a pit gap ahead");
	assert.equal(ctrlGap.flyMode, "gap");

	// 3. Emergency escape from lava/blood even with low wing energy below voluntary threshold
	const lavaLevel = {
		...makeStubLevel(),
		ceilAt: () => 16,
		ceilAtForY: () => 16,
		lavaSurfaceAt: () => -0.5
	};
	const botLava = makePlayer(lavaLevel, physics, 3, { x: 0, y: 0.2, z: 0 }, 0);
	botLava.wingEnergy = 20; // below voluntary flyMinStartEnergy, but emergency must still fire
	const ctrlLava = new BotController(3);
	botLava.setController(ctrlLava);
	const lavaInp = ctrlLava.sampleInput(botLava, 1 / 60, {
		level: lavaLevel,
		physics,
		players: [botLava],
		waypoints: [{ x: 0, y: 0, z: -12 }],
		rng: makeRng(12)
	});
	assert.equal(lavaInp.fly, true, "bot fires emergency wings over lava even below voluntary energy threshold");
	assert.equal(ctrlLava.flyMode, "escape");
});

test("Deathmatch bots actively fly during live GameWorld simulation across indoor and outdoor arenas", () => {
	const idleHuman = createEmptyPlayerInput();
	for (const lvl of [1, 2, 4]) {
		const world = new GameWorld(7100 + lvl);
		world.setDeathmatch(true, [0], { botCount: 3, botDifficulty: "mild" });
		world.loadLevel(lvl, false);
		world.state = "playing";
		world.cutscene = null;

		const botFlyFrames = new Map();
		const botPeakLift = new Map();
		for (const slot of world.botSlots) {
			botFlyFrames.set(slot, 0);
			botPeakLift.set(slot, 0);
		}

		// Simulate 10 seconds at 30 Hz
		for (let i = 0; i < 300; i++) {
			world.update(1 / 30, idleHuman);
			for (const slot of world.botSlots) {
				const b = world.allPlayers[slot];
				if (!b || !b.alive) continue;
				assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z), `level ${lvl} bot coords remain finite`);
				if (b.wingFlying) botFlyFrames.set(slot, botFlyFrames.get(slot) + 1);
				const floorY = world.level.floorAt(b.x, b.z);
				const lift = b.y - floorY;
				if (lift > botPeakLift.get(slot)) botPeakLift.set(slot, lift);
			}
		}

		const flyingBots = world.botSlots.filter((s) => botFlyFrames.get(s) >= 10 && botPeakLift.get(s) >= 1.2);
		assert.ok(
			flyingBots.length >= 1,
			`level ${lvl}: expected Deathmatch bots to actively fly above floor (frames=${JSON.stringify(Object.fromEntries(botFlyFrames))}, peakLift=${JSON.stringify(Object.fromEntries(botPeakLift))})`
		);
	}
});


