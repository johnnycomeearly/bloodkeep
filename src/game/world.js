import { SLUMP_CFG, ENEMY_SCALE, FLYERS, HARPOON_CFG, MAX_LEVEL, PAIN_THRESHOLD, PART_NAMES, PLAYER_CFG, SHOTGUN_CFG } from "./constants.js";
import { EventBus } from "./events.js";
import { Rng, buildWorld } from "./rng.js";
import { collectDeathmatchCandidates, selectDeathmatchSpawns, selectDeathmatchRespawn, chooseClearSpawnYaw } from "./dmSpawns.js";
import { findCatchableProjectile } from "./satanBoss.js";
import { Physics } from "./physics.js";
import { NavGrid } from "./nav.js";
import { ParticleSim } from "./particles.js";
import { GibSim } from "./gibs.js";
import { Player } from "./player.js";
import { HumanInputController } from "./playerInput.js";
import { BotController, sanitizeBotDifficulty } from "./botAI.js";
import { Shotgun } from "./weapon.js";
import { ProjectileSim } from "./projectiles.js";
import { PropSim } from "./props.js";
import { ExecutionSystem } from "./execution.js";
import { applyPartDamage, countLegs, createEnemy, getSkeleton, jointWorldPos, partWorldCenter, raycastEnemyParts } from "./damage.js";
import { ENEMY_AIS, runEnemyAI, angleDiff, dampVelocity, enemyBlockerAt, stepEnemyBody, yawToward } from "./enemies.js";
// src/game/world.ts
var EMPTY_INPUT = {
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
/** Large enemies: fiend, juggernaut, sasquatch. */
/** Drag to hell: Satan holds the player this far in front of his centre, with the player's feet this high above his. */
var GRAB_REACH = 3.1;
var GRAB_HEIGHT = 3.0;
var isBigEnemy = (type) => type === "fiend" || type === "juggernaut" || type === "sasquatch" || type === "satan";
// large enemies and the boss collapse when almost dead instead of dying (not Satan's drag-to-hell puppet)
var canSlump = (e) => isBigEnemy(e.type) && !e.cutscene && !!SLUMP_CFG.finisher[e.type];
/** A fresh random number for a new run, so every playthrough gets new levels and enemies. */
var randomSeed = () => 1 + Math.floor(Math.random() * 2147483646);
var createHarpoonState = () => ({
	phase: "idle",
	x: 0,
	y: 0,
	z: 0,
	vx: 0,
	vy: 0,
	vz: 0,
	dx: 0,
	dy: 0,
	dz: -1,
	traveled: 0,
	cooldown: 0,
	cooldownMax: HARPOON_CFG.cooldown,
	recoil: 0,
	reelSpin: 0,
	reelTick: 0,
	target: null,
	targetPart: "torso",
	aimedUnaware: false,
	firedAirborne: false,
	carry: null,
	thrown: null,
	reelProp: null
});
var PLAYER_LIMB_NAMES = ["armL", "armR", "legL", "legR"];
var PLAYER_PART_NAMES = ["head", "torso", "armL", "armR", "legL", "legR"];
/**
 * Raycast against a living player's localized damage boxes (standing or crawling).
 * Head is hittable for critical damage, but NEVER severed; all 4 limbs can be severed.
 */
function raycastPlayerParts(target, ox, oy, oz, dx, dy, dz, maxT, pad = 0) {
	if (!target || !target.alive) return null;
	const c = target.crawlBlend || 0;
	const cy = Math.cos(target.yaw);
	const sy = Math.sin(target.yaw);
	const relX = ox - target.x;
	const relY = oy - target.y;
	const relZ = oz - target.z;
	// Transform ray into target local space (inverse of Three.js rotation.y = yaw)
	const lox = relX * cy - relZ * sy;
	const loy = relY;
	const loz = relX * sy + relZ * cy;
	const ldx = dx * cy - dz * sy;
	const ldy = dy;
	const ldz = dx * sy + dz * cy;
	const lerp = (a, b) => a + (b - a) * c;
	const boxes = [
		{ part: "head", cx: 0, cy: lerp(1.84, .6), cz: lerp(0, -.18), hx: .22, hy: lerp(.22, .2), hz: .22 },
		{ part: "torso", cx: 0, cy: lerp(1.24, .42), cz: lerp(0, .08), hx: lerp(.27, .3), hy: lerp(.36, .24), hz: lerp(.22, .34) }
	];
	if (!target.limbs?.armL?.severed) {
		boxes.push({ part: "armL", cx: -.42, cy: lerp(1.28, .42), cz: lerp(-.08, -.16), hx: .18, hy: lerp(.35, .2), hz: lerp(.24, .26) });
	}
	if (!target.limbs?.armR?.severed) {
		boxes.push({ part: "armR", cx: .42, cy: lerp(1.28, .42), cz: lerp(-.08, -.16), hx: .18, hy: lerp(.35, .2), hz: lerp(.24, .26) });
	}
	if (!target.limbs?.legL?.severed) {
		boxes.push({ part: "legL", cx: -.17, cy: .46, cz: 0, hx: .16, hy: .46, hz: .18 });
	}
	if (!target.limbs?.legR?.severed) {
		boxes.push({ part: "legR", cx: .17, cy: .46, cz: 0, hx: .16, hy: .46, hz: .18 });
	}
	const testBoxes = (p) => {
		const py = p * .8;
		let best = null;
		for (let i = 0; i < boxes.length; i++) {
			const b = boxes[i];
			let tmin = 0;
			let tmax = maxT;
			let hitAxis = -1;
			let hitSign = 0;
			const axes = [
				[lox - b.cx, ldx, b.hx + p],
				[loy - b.cy, ldy, b.hy + py],
				[loz - b.cz, ldz, b.hz + p]
			];
			let miss = false;
			for (let a = 0; a < 3; a++) {
				const [o, d, h] = axes[a];
				if (Math.abs(d) < 1e-7) {
					if (o < -h || o > h) {
						miss = true;
						break;
					}
				} else {
					const inv = 1 / d;
					let t1 = (-h - o) * inv;
					let t2 = (h - o) * inv;
					let s = -1;
					if (t1 > t2) {
						const tmp = t1;
						t1 = t2;
						t2 = tmp;
						s = 1;
					}
					if (t1 > tmin) {
						tmin = t1;
						hitAxis = a;
						hitSign = s;
					}
					if (t2 < tmax) tmax = t2;
					if (tmin > tmax) {
						miss = true;
						break;
					}
				}
			}
			if (miss || tmin <= 0 || tmin > maxT) continue;
			if (!best || tmin < best.t) {
				const lnx = hitAxis === 0 ? hitSign : 0;
				const lny = hitAxis === 1 ? hitSign : 0;
				const lnz = hitAxis === 2 ? hitSign : 0;
				const wnx = lnx * cy + lnz * sy;
				const wnz = -lnx * sy + lnz * cy;
				best = {
					part: b.part,
					t: tmin,
					px: ox + dx * tmin,
					py: oy + dy * tmin,
					pz: oz + dz * tmin,
					nx: wnx,
					ny: lny,
					nz: wnz
				};
			}
		}
		return best;
	};
	// Check exact unpadded boxes first so limb shots never get stolen by an expanded torso box
	const exact = testBoxes(0);
	if (exact || !(pad > 0)) return exact;
	return testBoxes(pad);
}
function playerPartWorldCenter(target, part) {
	const c = target.crawlBlend || 0;
	const lerp = (a, b) => a + (b - a) * c;
	let lx = 0, ly = lerp(1.24, .42), lz = 0;
	if (part === "head") { ly = lerp(1.84, .6); lz = lerp(0, -.18); }
	else if (part === "armL") { lx = -.42; ly = lerp(1.28, .42); lz = lerp(-.08, -.16); }
	else if (part === "armR") { lx = .42; ly = lerp(1.28, .42); lz = lerp(-.08, -.16); }
	else if (part === "legL") { lx = -.17; ly = .46; }
	else if (part === "legR") { lx = .17; ly = .46; }
	const cy = Math.cos(target.yaw);
	const sy = Math.sin(target.yaw);
	return {
		x: target.x + lx * cy + lz * sy,
		y: target.y + ly,
		z: target.z - lx * sy + lz * cy
	};
}
/**
 * Subtle aim-assist lock for Deathmatch harpoon throws: picks the nearest angular living
 * opponent within maxAngle rad (~4.9 deg) that has unobstructed line of sight.
 */
function findDmHarpoonAssistTarget(players, shooter, physics, ox, oy, oz, fwd, maxRange = HARPOON_CFG.maxRange, maxAngle = HARPOON_CFG.dmHarpoonAssistCone || .085) {
	if (!Array.isArray(players) || !fwd) return null;
	const cosMin = Math.cos(maxAngle);
	let best = null;
	for (let i = 0; i < players.length; i++) {
		const other = players[i];
		if (!other || other === shooter || !other.alive) continue;
		const c = other.crawlBlend || 0;
		const tx = other.x;
		const ty = other.y + (1.24 + (.42 - 1.24) * c);
		const tz = other.z;
		const vx = tx - ox;
		const vy = ty - oy;
		const vz = tz - oz;
		const dist = Math.hypot(vx, vy, vz);
		if (dist < 1.2 || dist > maxRange) continue;
		const dot = (vx * fwd.x + vy * fwd.y + vz * fwd.z) / dist;
		if (dot < cosMin) continue;
		const angle = Math.acos(Math.min(1, dot));
		if (angle > maxAngle) continue;
		if (physics && typeof physics.hasLOS === "function" && !physics.hasLOS(ox, oy, oz, tx, ty, tz)) continue;
		if (!best || angle < best.angle - .004 || (Math.abs(angle - best.angle) <= .004 && dist < best.dist)) {
			best = { player: other, x: tx, y: ty, z: tz, dist, angle };
		}
	}
	return best;
}
var GameWorld = class {
	constructor(seed = 1337) {
		this.coop = false;
		this.deathmatch = false;
		this.activeSlots = [0];
		this.botSlots = [];
		this.dmFillBots = false;
		this.dmWaypoints = [];
		this.dmKillLimit = 10;
		this.dmMatchDuration = 180;
		this.dmRespawnDelay = 3.5;
		this.playerCount = 1;
		this.localSlot = 0;
		this.dmWinner = -1;
		this.dmMatchOver = false;
		this.dmTimer = 0;
		this.dmSuddenDeath = false;
		this.dmSuddenTick = 0;
		this.dmStandings = [];
		this.onlineRole = null; // null | "host" | "guest"
		this._enemyByNetId = /* @__PURE__ */ new Map();
		this._netTgts = [null, null, null, null];
		this._netInits = [false, false, false, false];
		this._netP1Tgt = null;
		this._netP2Tgt = null;
		this.enemies = [];
		this.pickups = [];
		this.bloodPools = [];
		this.bloodPoolCursor = 0;
		this.state = "playing";
		this.time = 0;
		this.msgCool = 0;
		this.totalEnemies = 0;
		this.hitstop = 0;
		this.timeScale = 1;
		this.slowMoStrength = 0;
		this.slowMoEnemy = null;
		this.slowMoHeld = false;
		this.slowMoT = 0;
		this.godMode = false;
		this.infAmmo = false;
		this.infHealth = false;
		this.infFly = false;
		this.infSlowMo = false;
		this.seed = seed;
		this.bus = new EventBus();
		this.rng = new Rng(seed);
		this.levelIndex = 1;
		this.transitionT = 0;
		this.level = buildWorld(this.seed);
		this.physics = new Physics(this.level);
		this.nav = new NavGrid(this.level, this.physics);
		this.particles = new ParticleSim(this.level, this.bus, this.rng);
		this.gibs = new GibSim(this.level, this.particles, this.bus, this.rng);
		this.gibs.physics = this.physics;
		this.allPlayers = [0, 1, 2, 3].map((id) => {
			const p = new Player(this.level, this.physics, this.bus, id);
			p.setController(new HumanInputController());
			return p;
		});
		this.allWeapons = [0, 1, 2, 3].map((id) => new Shotgun(this.bus, id));
		this.allSwords = [0, 1, 2, 3].map(() => ({ t: -1, dur: .54, cool: 0, hit: new Set() }));
		this.allHarpoons = [0, 1, 2, 3].map(() => createHarpoonState());
		this._hpPrevHelds = [false, false, false, false];
		this.player = this.allPlayers[0];
		this.player2 = this.allPlayers[1];
		this.weapon = this.allWeapons[0];
		this.weapon2 = this.allWeapons[1];
		this.sword = this.allSwords[0];
		this.sword2 = this.allSwords[1];
		this.harpoon = this.allHarpoons[0];
		this.harpoon2 = this.allHarpoons[1];
		this.projectiles = new ProjectileSim(this);
		this.props = new PropSim(this);
		this.explored = new Uint8Array(this.level.size * this.level.size);
		this.aimFriction = 1;
		this._hpPrevHeld = false;
		this._hpPrevHeld2 = false;
		this._p1 = this.player;
		this._w1 = this.weapon;
		this._s1 = this.sword;
		this._h1 = this.harpoon;
		this.allExecs = [new ExecutionSystem(this, 0), new ExecutionSystem(this, 1)];
		this.exec = this.allExecs[0];
		this.exec2 = this.allExecs[1];
		this.ctx = {
			level: this.level,
			physics: this.physics,
			nav: this.nav,
			player: this.player,
			rng: this.rng,
			bus: this.bus,
			enemies: this.enemies,
			world: this
		};
		this.bus.on("projectile:impact", (p) => {
			if (p.kind === "crate" || p.kind === "barrel") {
				this.particles.sparks(p.x, p.y, p.z, p.nx * .6, .5, p.nz * .6, 12);
				this.bus.emit("crate:smash", { x: p.x, y: p.y, z: p.z });
			}
		});
		this.bus.on("player:bloodEnter", (ev) => {
			// a splash where you fall into a castle blood pool
			this.particles.blood(ev.x, ev.y + .1, ev.z, 0, 2 + Math.min(4, ev.speed * .4), 0, 18, 3, 1.4);
		});
		this.bus.on("player:acidEnter", (ev) => {
			// a caustic green splash where you fall into the Black Ravine acid
			const pl = ev?.player || this.player;
			this.particles.acid(ev.x, ev.y + .12, ev.z, 0, 2.1 + Math.min(4, (ev.speed || 0) * .35), 0, 22, 3.2, 1.5);
			this.particles.acidMist(ev.x, ev.y + .2, ev.z, 0, 1.3, 0, 10, 1.2, 1.1);
			this.bus.emit("acid:sizzle", { x: ev.x, y: ev.y, z: ev.z });
			pl._acidDmgT = .3;
		});
		this.bus.on("player:lavaTouch", (ev) => {
			const pl = ev?.player || this.player;
			if (!pl || !pl.alive || this.state !== "playing") return;
			this.ignitePlayer(pl, 4.4, { x: ev.x, y: ev.y + .2, z: ev.z });
			if ((pl._lavaContactCd || 0) <= 0) {
				pl._lavaContactCd = .48;
				this.hurtPlayer(10, ev.x, ev.z, 0, null, "fire", pl);
			}
		});
		this.bus.on("player:pitfall", (ev) => {
			const pl = ev?.player || this.player;
			if (!pl || !pl.alive || this.state !== "playing") return;
			// a splash where you went into the blood or lava
			const lavaPit = ev && this.level.bloodPits.find((b) => b.lava && ev.fromX >= b.x0 && ev.fromX <= b.x1 && ev.fromZ >= b.z0 && ev.fromZ <= b.z1);
			const isLava = !!lavaPit || (this.level.lavaSurfaceAt && this.level.lavaSurfaceAt(ev.fromX, ev.fromZ) !== null);
			if (isLava) {
				const ly = lavaPit ? lavaPit.y : (this.level.lavaSurfaceAt(ev.fromX, ev.fromZ) ?? 0);
				this.particles.sparks(ev.fromX, ly + .6, ev.fromZ, 0, 1, 0, 40);
				this.particles.fire(ev.fromX, ly + .5, ev.fromZ, 0, 2.2, 0, 24, 2.5, 1.4);
				this.bus.emit("lava:burn", { x: ev.fromX, y: ly, z: ev.fromZ });
				this.ignitePlayer(pl, 4.5, { x: pl.x, y: pl.y + .7, z: pl.z });
			} else if (ev && ev.bloodY !== null && ev.bloodY !== undefined) this.particles.blood(ev.fromX, ev.bloodY + .1, ev.fromZ, 0, 3.2, 0, 26, 3.6, 1.6);
			if (!(this.godMode || this.infHealth)) pl.health = Math.max(1, pl.health - 12);
			this.bus.emit("player:hurt", {
				dmg: 12,
				rel: 0,
				health: pl.health,
				src: null,
				kind: isLava ? "fire" : "pitfall",
				playerIndex: pl.id,
				player: pl
			});
		});
		this.bus.on("player:step", (ev) => {
			const pl = ev?.player || this.player;
			this._withPlayer(pl, () => this._emitFootprint(false));
		});
		this.bus.on("player:land", (ev) => {
			const pl = ev?.player || this.player;
			if (pl.bloodyBoots > .14) this._withPlayer(pl, () => this._emitFootprint(true, !!(ev?.fromFlight || ev?.heavyFlightLand)));
			if (ev?.heavyFlightLand) {
				const lx = typeof ev.x === "number" ? ev.x : pl.x;
				const ly = typeof ev.y === "number" ? ev.y : pl.y;
				const lz = typeof ev.z === "number" ? ev.z : pl.z;
				this.particles.dustRing(lx, ly, lz, ev.intensity ?? .7);
			}
		});
		this.bus.on("player:wingStart", (ev) => {
			const pl = ev?.player || this.player;
			this._withPlayer(pl, () => this._blowBloodPoolsFromWings(true));
		});
		this.bus.on("player:wingFlap", (ev) => {
			const pl = ev?.player || this.player;
			this._withPlayer(pl, () => this._blowBloodPoolsFromWings(false));
		});
	}
	get players() {
		if (this.deathmatch) {
			return this.activeSlots.map((s) => this.allPlayers[s]).filter(Boolean);
		}
		return this.coop ? [this._p1, this.player2] : [this._p1];
	}
	get localPlayer() {
		return this.allPlayers[this.localSlot] || this._p1;
	}
	setCoop(enabled) {
		this.coop = !!enabled;
		if (this.coop) {
			this.deathmatch = false;
			this.botSlots = [];
			this.dmFillBots = false;
			this.activeSlots = [0, 1];
			this.playerCount = 2;
			for (let i = 0; i < this.allPlayers.length; i++) {
				const pl = this.allPlayers[i];
				if (pl.isBot || !pl.controller || pl.controller.kind !== "human") {
					pl.setController(new HumanInputController());
				}
			}
		} else if (!this.deathmatch) {
			this.botSlots = [];
			this.dmFillBots = false;
			this.activeSlots = [0];
			this.playerCount = 1;
			for (let i = 0; i < this.allPlayers.length; i++) {
				const pl = this.allPlayers[i];
				if (pl.isBot || !pl.controller || pl.controller.kind !== "human") {
					pl.setController(new HumanInputController());
				}
			}
		}
	}
	setDeathmatch(enabled, activeSlots = [0, 1], opts = {}) {
		this.deathmatch = !!enabled;
		if (this.deathmatch) {
			this.coop = false;
			const cleanHumans = Array.isArray(activeSlots) && activeSlots.length > 0
				? Array.from(new Set(activeSlots.filter((s) => Number.isInteger(s) && s >= 0 && s < 4))).sort((a, b) => a - b)
				: [0];
			const hasExplicitCount = typeof opts.botCount === "number" && Number.isFinite(opts.botCount);
			const requestedBots = hasExplicitCount
				? Math.max(0, Math.min(3, Math.floor(opts.botCount)))
				: (opts.fillBots ? 3 : 0);
			const fillBots = requestedBots > 0;
			let botList = [];
			if (Array.isArray(opts.botSlots)) {
				const humanSet = new Set(cleanHumans);
				botList = Array.from(new Set(opts.botSlots.filter((s) => Number.isInteger(s) && s >= 0 && s < 4 && !humanSet.has(s)))).sort((a, b) => a - b);
			} else if (requestedBots > 0) {
				const humanSet = new Set(cleanHumans);
				for (let s = 0; s < 4 && botList.length < requestedBots; s++) {
					if (!humanSet.has(s)) botList.push(s);
				}
			}
			const combined = Array.from(new Set([...cleanHumans, ...botList])).sort((a, b) => a - b);
			this.activeSlots = combined.length > 0 ? combined : [0, 1];
			this.botSlots = botList.filter((s) => this.activeSlots.includes(s));
			this.dmBotCount = this.botSlots.length;
			this.dmFillBots = fillBots || this.botSlots.length > 0;
			this.dmBotDifficulty = typeof opts.botDifficulty === "string"
				? sanitizeBotDifficulty(opts.botDifficulty)
				: sanitizeBotDifficulty(this.dmBotDifficulty);
			if (typeof opts.killLimit === "number" && opts.killLimit > 0) this.dmKillLimit = Math.floor(opts.killLimit);
			if (typeof opts.matchDuration === "number" && opts.matchDuration > 0) this.dmMatchDuration = opts.matchDuration;
			if (typeof opts.respawnDelay === "number" && opts.respawnDelay >= 0) this.dmRespawnDelay = opts.respawnDelay;
			this.playerCount = this.activeSlots.length;
			const botSet = new Set(this.botSlots);
			for (let s = 0; s < this.allPlayers.length; s++) {
				const pl = this.allPlayers[s];
				pl.disconnected = false;
				if (botSet.has(s)) {
					pl.setController(new BotController(s, { difficulty: this.dmBotDifficulty, ...(opts.botOptions || {}) }));
				} else {
					pl.setController(new HumanInputController());
				}
			}
		} else {
			this.botSlots = [];
			this.dmBotCount = 0;
			this.dmFillBots = false;
			this.activeSlots = this.coop ? [0, 1] : [0];
			this.playerCount = this.activeSlots.length;
			for (let s = 0; s < this.allPlayers.length; s++) {
				const pl = this.allPlayers[s];
				pl.disconnected = false;
				if (pl.isBot || !pl.controller || pl.controller.kind !== "human") {
					pl.setController(new HumanInputController());
				}
			}
		}
	}
	_playerLabel(plOrId) {
		const id = typeof plOrId === "number" ? plOrId : (plOrId?.id ?? 0);
		const pl = typeof plOrId === "object" && plOrId ? plOrId : this.allPlayers[id];
		return (pl?.isBot ? "BOT " : "P") + (id + 1);
	}
	getDeathmatchStandings() {
		const active = this.players;
		return active.slice().sort((a, b) => {
			if ((b.kills || 0) !== (a.kills || 0)) return (b.kills || 0) - (a.kills || 0);
			if ((a.deaths || 0) !== (b.deaths || 0)) return (a.deaths || 0) - (b.deaths || 0);
			if ((b.limbsSevered || 0) !== (a.limbsSevered || 0)) return (b.limbsSevered || 0) - (a.limbsSevered || 0);
			if (a.alive !== b.alive) return a.alive ? -1 : 1;
			return a.id - b.id;
		}).map((p, rank) => ({
			rank: rank + 1,
			id: p.id,
			isBot: !!p.isBot,
			alive: !!p.alive,
			kills: p.kills || 0,
			deaths: p.deaths || 0,
			limbsSevered: p.limbsSevered || 0,
			limbMask: p.limbMask,
			respawnT: Math.round((p.respawnT || 0) * 10) / 10,
			eliminatedAt: Math.round((p.eliminatedAt || 0) * 10) / 10
		}));
	}
	setOnlineRole(role, localSlot = null) {
		this.onlineRole = role === "host" || role === "guest" ? role : null;
		this.localSlot = typeof localSlot === "number" && localSlot >= 0 && localSlot < 4
			? localSlot
			: role === "guest" ? 1 : 0;
		this._netTgts = [null, null, null, null];
		this._netInits = [false, false, false, false];
		this._netP1Tgt = null;
		this._netP2Tgt = null;
		this._netP1Init = false;
		this._netP2Init = false;
	}
	_withPlayer(pl, fn) {
		const idx = pl && typeof pl.id === "number" && pl.id >= 0 && pl.id < 4 ? pl.id : 0;
		if (idx === 0) {
			const prevCtx = this.ctx.player;
			this.ctx.player = this._p1;
			try {
				return fn();
			} finally {
				this.ctx.player = prevCtx;
			}
		}
		const prevP = this.player;
		const prevW = this.weapon;
		const prevS = this.sword;
		const prevH = this.harpoon;
		const prevCtx = this.ctx.player;
		this.player = this.allPlayers[idx];
		this.weapon = this.allWeapons[idx];
		this.sword = this.allSwords[idx];
		this.harpoon = this.allHarpoons[idx];
		this.ctx.player = this.allPlayers[idx];
		try {
			return fn();
		} finally {
			this.player = prevP;
			this.weapon = prevW;
			this.sword = prevS;
			this.harpoon = prevH;
			this.ctx.player = prevCtx;
		}
	}
	_nearestLivingPlayer(x, z) {
		const list = this.players;
		let best = list[0] || this._p1;
		let bestD = Infinity;
		for (let i = 0; i < list.length; i++) {
			const p = list[i];
			if (!p.alive) continue;
			const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
			if (d < bestD) {
				bestD = d;
				best = p;
			}
		}
		return best;
	}
	/** Localized time scale at world position (x, z): global in solo, spatial slow-mo bubble in co-op & Deathmatch harpoon aim. */
	getLocalTimeScale(x, z, excludePlayerId = -1) {
		if (!this.coop && !this.deathmatch) return this.timeScale;
		let best = 1;
		const isDm = this.deathmatch;
		const r = (isDm ? HARPOON_CFG.dmSlowMoBubbleRadius : HARPOON_CFG.slowMoBubbleRadius) || 15;
		const f = (isDm ? HARPOON_CFG.dmSlowMoBubbleFalloff : HARPOON_CFG.slowMoBubbleFalloff) || 5;
		const aimScale = (isDm ? HARPOON_CFG.dmSlowMoScale : HARPOON_CFG.slowMoAimScale) || .35;
		const maxR = r + f;
		const players = this.players;
		for (let i = 0; i < players.length; i++) {
			const pl = players[i];
			if (!pl || !pl.alive || pl.id === excludePlayerId || !(pl.slowMoBubble > .01)) continue;
			const d = Math.hypot(x - pl.x, z - pl.z);
			if (d >= maxR) continue;
			let falloff = 1;
			if (d > r && f > 1e-4) {
				const u = (d - r) / f;
				falloff = 1 - u * u * (3 - 2 * u);
			}
			const sc = 1 - (1 - aimScale) * pl.slowMoBubble * falloff;
			if (sc < best) best = sc;
		}
		return best;
	}
	/** Audio slow-motion intensity/scale: global in solo, local/bubble-scoped in online co-op & Deathmatch, gentle cue in split-screen. */
	getAudioSlowMo() {
		if (this.deathmatch) {
			const viewIdx = typeof this.spectateSlot === "number" && this.spectateSlot >= 0
				? this.spectateSlot
				: (typeof this.localSlot === "number" ? this.localSlot : 0);
			const pl = this.allPlayers[viewIdx] || this.player;
			if (!pl || !pl.alive) return { strength: 0, scale: 1 };
			const extScale = this.getLocalTimeScale(pl.x, pl.z, pl.id);
			const extStrength = Math.max(0, Math.min(1, (1 - extScale) / .72));
			return {
				strength: Math.max(pl.slowMoStrength || 0, extStrength),
				scale: Math.min(pl.slowMoScale || 1, extScale)
			};
		}
		if (!this.coop) return { strength: this.slowMoStrength || 0, scale: this.timeScale || 1 };
		if (this.onlineRole) {
			const pl = this.allPlayers[this.localSlot] || this.player;
			return { strength: pl?.slowMoStrength || 0, scale: pl?.slowMoScale || 1 };
		}
		let maxS = 0;
		let minSc = 1;
		for (let i = 0; i < this.players.length; i++) {
			const pl = this.players[i];
			if (!pl) continue;
			if ((pl.slowMoStrength || 0) > maxS) maxS = pl.slowMoStrength || 0;
			if ((pl.slowMoScale || 1) < minSc) minSc = pl.slowMoScale || 1;
		}
		return { strength: maxS * .45, scale: 1 - (1 - minSc) * .45 };
	}
	_placeDeathmatchSpawns(sub) {
		const st = sub.start;
		const active = this.players;
		const candidates = collectDeathmatchCandidates(this.level, this.nav, sub, PLAYER_CFG.radius);
		this.dmWaypoints = candidates;
		const chosen = selectDeathmatchSpawns(candidates, active.length, this.rng, {
			lineClear: (ax, az, bx, bz) => this.level.lineClear(ax, az, bx, bz)
		});
		for (let i = 0; i < active.length; i++) {
			const pl = active[i];
			const pt = chosen[i] || st;
			pl.x = pt.x;
			pl.y = pt.y;
			pl.z = pt.z;
			pl.yaw = chooseClearSpawnYaw(this.level, pt, this.rng, st.yaw + i * (Math.PI * .5));
			pl.pitch = 0;
			pl.vx = 0;
			pl.vy = 0;
			pl.vz = 0;
			pl.spawnProtectT = 0;
			pl.disconnected = false;
			pl.safeX = pl.x;
			pl.safeY = pl.y;
			pl.safeZ = pl.z;
		}
		this.dmStandings = this.getDeathmatchStandings();
	}
	_respawnDeathmatchPlayer(pl) {
		if (!pl || !this.deathmatch || this.dmMatchOver) return;
		const sub = this.level.subs?.[this.levelIndex];
		const st = sub?.start || this.level.playerStart;
		let pool = this.dmWaypoints;
		if (!Array.isArray(pool) || pool.length === 0) {
			pool = sub ? collectDeathmatchCandidates(this.level, this.nav, sub, PLAYER_CFG.radius) : [st];
			this.dmWaypoints = pool;
		}
		const livingOthers = this.players.filter((other) => other !== pl && other.alive);
		const pt = selectDeathmatchRespawn(pool, livingOthers, this.rng, {
			lineClear: (ax, az, bx, bz) => this.level.lineClear(ax, az, bx, bz)
		}) || st;
		const yaw = chooseClearSpawnYaw(this.level, pt, this.rng, (st?.yaw || 0) + pl.id * (Math.PI * .5));
		pl.respawnAt(pt, yaw, PLAYER_CFG.maxShells);
		const wp = this.allWeapons[pl.id];
		if (wp) {
			wp.phase = "ready";
			wp.t = 0;
		}
		const sw = this.allSwords[pl.id];
		if (sw) {
			sw.t = -1;
			sw.cool = 0;
			sw.hit.clear();
		}
		this._hpPrevHelds[pl.id] = false;
		this._withPlayer(pl, () => {
			this.harpoon.carry = null;
			this.harpoon.thrown = null;
			this.releaseHarpoon();
			this.harpoon.cooldown = 0;
			this.harpoon.recoil = 0;
			this.harpoon.flingHold = false;
		});
		this.bus.emit("player:respawn", {
			playerIndex: pl.id,
			isBot: !!pl.isBot,
			x: pl.x,
			y: pl.y,
			z: pl.z
		});
		this.bus.emit("hud:message", {
			text: pl.id === this.localSlot ? "Back in the fight!" : this._playerLabel(pl) + " respawned",
			time: 1.8,
			playerIndex: pl.id
		});
		this.dmStandings = this.getDeathmatchStandings();
	}
	_placeNear(target, anchor) {
		const rightX = Math.cos(anchor.yaw);
		const rightZ = -Math.sin(anchor.yaw);
		const fwdX = -Math.sin(anchor.yaw);
		const fwdZ = -Math.cos(anchor.yaw);
		const offsets = [
			[rightX * 1.35, rightZ * 1.35],
			[-rightX * 1.35, -rightZ * 1.35],
			[-fwdX * 1.35, -fwdZ * 1.35],
			[fwdX * 1.2, fwdZ * 1.2]
		];
		let sx = anchor.x;
		let sz = anchor.z;
		let sy = anchor.y;
		for (const [ox, oz] of offsets) {
			const tx = anchor.x + ox;
			const tz = anchor.z + oz;
			const onRoof = this.level.isOnRoofAt && this.level.isOnRoofAt(tx, tz, anchor.y + .4);
			if ((!this.level.isSolidAt(tx, tz) && !this.level.isPitAt(tx, tz)) || onRoof) {
				const moved = this.physics.moveCircle(anchor.x, anchor.z, ox, oz, target.radius, anchor.y, PLAYER_CFG.stepHeight, true);
				if (Math.hypot(moved.x - anchor.x, moved.z - anchor.z) > .55) {
					sx = moved.x;
					sz = moved.z;
					sy = this.level.floorAtForY(sx, sz, anchor.y + .4, PLAYER_CFG.stepHeight);
					break;
				}
			}
		}
		target.x = sx;
		target.z = sz;
		target.y = sy;
		target.yaw = anchor.yaw;
		target.pitch = 0;
		target.vx = 0;
		target.vy = 0;
		target.vz = 0;
		target.safeX = sx;
		target.safeY = sy;
		target.safeZ = sz;
	}
	ignitePlayer(pl, duration = 4.4, lavaPos = null) {
		if (!pl || !pl.alive || this.state !== "playing" || this.cutscene) return;
		const wasBurning = pl.burnT > .15;
		pl.burnT = Math.max(pl.burnT, duration);
		pl.burnMax = Math.max(pl.burnMax || duration, pl.burnT);
		const fx = lavaPos ? lavaPos.x : pl.x;
		const fy = lavaPos ? lavaPos.y : pl.y + .85;
		const fz = lavaPos ? lavaPos.z : pl.z;
		this.particles.fire(fx, fy, fz, 0, 1.8, 0, wasBurning ? 6 : 20, 2.1, 1.1);
		this.particles.sparks(fx, fy, fz, 0, 1.4, 0, wasBurning ? 5 : 18);
		if (lavaPos) this.bus.emit("lava:burn", { x: fx, y: fy, z: fz });
		if (!wasBurning) {
			this.bus.emit("player:ignite", {
				player: pl,
				playerIndex: pl.id,
				x: pl.x,
				y: pl.y + 1,
				z: pl.z
			});
		}
		if ((pl.screamCd || 0) <= 0) {
			pl.screamCd = 2.15;
			this.bus.emit("player:scream", {
				player: pl,
				playerIndex: pl.id,
				x: pl.x,
				y: pl.eyeY,
				z: pl.z
			});
		}
	}
	_updatePlayerHazards(pl, simDt) {
		pl._lavaContactCd = Math.max(0, (pl._lavaContactCd || 0) - simDt);
		// drowning in a castle blood pool: a hit every 0.6 s while your head is under
		if (pl.bloodDrown && pl.alive) {
			pl._drownT = (pl._drownT || 0) + simDt;
			if (pl._drownT >= .6) {
				pl._drownT = 0;
				this.hurtPlayer(6, pl.x, pl.z, 0, null, "drown", pl);
				this.particles.blood(pl.x, pl.y + PLAYER_CFG.eye + .3, pl.z, 0, 1.5, 0, 4, 1.5, .8);
			}
		} else pl._drownT = 0;
		// forest Black Ravine acid: burns continuously while inside (harder when submerged) until you fly out
		if (pl.inAcid && pl.alive) {
			pl._acidDmgT = (pl._acidDmgT || 0) + simDt;
			if (pl._acidDmgT >= .45) {
				pl._acidDmgT = 0;
				const dmg = pl.acidSubmerged ? 12 : 8;
				this.hurtPlayer(dmg, pl.x, pl.z, 0, null, "acid", pl);
				const ap = this.level.acidPoolAt ? this.level.acidPoolAt(pl.x, pl.z) : null;
				const sy = ap ? ap.y : pl.y + .6;
				this.particles.acid(pl.x, sy + .12, pl.z, 0, 1.8, 0, 8, 2.2, 1.1);
				this.particles.acidMist(pl.x, sy + .22, pl.z, 0, 1.2, 0, 4, 1, .8);
				this.bus.emit("acid:sizzle", { x: pl.x, y: sy, z: pl.z });
			}
		} else pl._acidDmgT = 0;
		// caught on fire from lava: flames rise around the player, dealing burn ticks & screaming
		if (pl.burnT > 0 && pl.alive) {
			pl.burnT = Math.max(0, pl.burnT - simDt);
			pl.screamCd = Math.max(0, (pl.screamCd || 0) - simDt);
			pl.burnFxT = (pl.burnFxT || 0) - simDt;
			if (pl.burnFxT <= 0) {
				pl.burnFxT = .055;
				const rx = (this.rng.float() - .5) * .65;
				const rz = (this.rng.float() - .5) * .65;
				this.particles.fire(pl.x + rx, pl.y + .35 + this.rng.float() * 1.1, pl.z + rz, pl.vx * .15, 1.7, pl.vz * .15, 3, 1.45, .65);
				if (this.rng.float() < .45) this.particles.sparks(pl.x + rx, pl.y + .5 + this.rng.float() * .9, pl.z + rz, pl.vx * .12, 1.4, pl.vz * .12, 2);
			}
			pl.burnDmgT = (pl.burnDmgT || 0) + simDt;
			if (pl.burnDmgT >= .55) {
				pl.burnDmgT = 0;
				this.hurtPlayer(5, pl.x, pl.z, 0, null, "fire", pl);
				if (pl.alive && pl.burnT > 1.35 && pl.screamCd <= 0) {
					pl.screamCd = 2.4;
					this.bus.emit("player:scream", {
						player: pl,
						playerIndex: pl.id,
						x: pl.x,
						y: pl.eyeY,
						z: pl.z
					});
				}
			}
		} else {
			pl.burnDmgT = 0;
			pl.burnFxT = 0;
			pl.screamCd = Math.max(0, (pl.screamCd || 0) - simDt);
		}
	}
	/** Highest walkable surface under a body (centre + 4 points around it) so slopes/platform edges never swallow it. */
	_supportUnder(x, z, refY, r, step) {
		let best = this.level.floorAtForY(x, z, refY, step);
		for (let i = 0; i < 4; i++) {
			const a = i * Math.PI / 2 + Math.PI / 4;
			const sx = x + Math.cos(a) * r;
			const sz = z + Math.sin(a) * r;
			if (this.level.isSolidAt(sx, sz)) continue;
			const f = this.level.floorAtForY(sx, sz, refY, step);
			if (f > best) best = f;
		}
		return best;
	}
	addHitstop(duration) {
		this.hitstop = Math.max(this.hitstop, duration);
	}
	addBloodPool(x, y, z, diameter = 1.9) {
		if (this.level.isPitAt(x, z)) return null;
		const pool = {
			x,
			y: this.level.floorAtForY(x, z, y, .5),
			z,
			radius: Math.max(.28, diameter * .16),
			targetRadius: Math.max(.55, diameter * .46),
			age: 0,
			dur: 2
		};
		const MAX_POOLS = 80;
		if (this.bloodPools.length < MAX_POOLS) this.bloodPools.push(pool);
		else {
			this.bloodPools[this.bloodPoolCursor] = pool;
			this.bloodPoolCursor = (this.bloodPoolCursor + 1) % MAX_POOLS;
		}
		return pool;
	}
	isPlayerInBloodPool() {
		const p = this.player;
		if (!p.alive || !p.onGround) return false;
		for (let i = 0; i < this.bloodPools.length; i++) {
			const pool = this.bloodPools[i];
			if (Math.abs(p.y - pool.y) > .75) continue;
			if (Math.hypot(p.x - pool.x, p.z - pool.z) <= pool.radius + p.radius * .5) return true;
		}
		return false;
	}
	_emitFootprint(bothFeet, silent = false) {
		const p = this.player;
		const onRoof = this.level.isOnRoofAt && this.level.isOnRoofAt(p.x, p.z, p.y);
		if (!p.alive || p.bloodyBoots <= .08 || (!onRoof && this.level.isPitAt(p.x, p.z))) return;
		const inPool = this.isPlayerInBloodPool();
		const footYaw = Math.hypot(p.vx, p.vz) > .75 ? Math.atan2(-p.vx, -p.vz) : p.yaw;
		const rightX = Math.cos(footYaw);
		const rightZ = -Math.sin(footYaw);
		const fy = this.level.floorAtForY(p.x, p.z, p.y, PLAYER_CFG.stepHeight);
		const stamp = (side, alpha) => {
			const fx = p.x + rightX * (side * .155);
			const fz = p.z + rightZ * (side * .155);
			const footOnRoof = this.level.isOnRoofAt && this.level.isOnRoofAt(fx, fz, fy);
			if (!footOnRoof && (this.level.isSolidAt(fx, fz) || this.level.isPitAt(fx, fz))) return;
			this.bus.emit("blood:footprint", {
				x: fx,
				y: fy,
				z: fz,
				yaw: footYaw,
				side,
				alpha,
				playerIndex: p.id,
				silent
			});
		};
		if (bothFeet) {
			const alpha = Math.min(1, p.bloodyBoots);
			stamp(-1, alpha);
			stamp(1, alpha);
			if (!inPool) p.bloodyBoots = Math.max(0, p.bloodyBoots - .14);
		} else {
			const side = p.bloodyFootSide;
			p.bloodyFootSide = side === -1 ? 1 : -1;
			stamp(side, Math.min(1, p.bloodyBoots));
			if (!inPool) p.bloodyBoots = Math.max(0, p.bloodyBoots - .102);
		}
	}
	_blowBloodPoolsFromWings(isStart) {
		const p = this.player;
		if (!p.alive || this.state !== "playing") return;
		const rng = this.rng;
		for (let i = 0; i < this.bloodPools.length; i++) {
			const pool = this.bloodPools[i];
			const heightAbove = p.y - pool.y;
			if (heightAbove < -.8 || heightAbove > 11.5) continue;
			const dx = pool.x - p.x;
			const dz = pool.z - p.z;
			const horizDist = Math.hypot(dx, dz);
			const maxReach = 8.5 + pool.radius;
			if (horizDist > maxReach) continue;
			const gust = Math.max(.22, 1 - horizDist / maxReach) * Math.max(.22, 1 - Math.max(0, heightAbove) / 11.5) * (isStart ? 1.25 : 1);
			const overhead = horizDist < .45;
			const dirX = overhead ? 0 : dx / horizDist;
			const dirZ = overhead ? 0 : dz / horizDist;
			const droplets = Math.max(8, Math.round((isStart ? 24 : 16) * gust));
			for (let k = 0; k < droplets; k++) {
				const ang = overhead ? rng.float() * Math.PI * 2 : Math.atan2(dirZ, dirX) + rng.range(-.95, .95);
				const rOff = rng.float() * Math.max(.35, pool.radius * .92);
				const sx = pool.x + Math.cos(ang) * rOff;
				const sz = pool.z + Math.sin(ang) * rOff;
				const outSpd = rng.range(4.2, 9.4) * gust;
				const upSpd = rng.range(1.6, 4.4) * gust;
				this.particles.spawn(0, sx, pool.y + .06, sz, Math.cos(ang) * outSpd + rng.range(-1, 1), upSpd, Math.sin(ang) * outSpd + rng.range(-1, 1), rng.range(.65, 1.45), rng.range(.075, .165));
			}
			const mistCount = Math.max(4, Math.round((isStart ? 12 : 8) * gust));
			for (let k = 0; k < mistCount; k++) {
				const ang = overhead ? rng.float() * Math.PI * 2 : Math.atan2(dirZ, dirX) + rng.range(-1.1, 1.1);
				const outSpd = rng.range(2.6, 6.2) * gust;
				this.particles.spawn(3, pool.x + rng.range(-pool.radius * .7, pool.radius * .7), pool.y + rng.range(.08, .35), pool.z + rng.range(-pool.radius * .7, pool.radius * .7), Math.cos(ang) * outSpd, rng.range(.8, 2.2) * gust, Math.sin(ang) * outSpd, rng.range(.42, .85), rng.range(.22, .4));
			}
			const clotCount = Math.max(2, Math.round((isStart ? 7 : 4) * gust));
			for (let k = 0; k < clotCount; k++) {
				const ang = overhead ? rng.float() * Math.PI * 2 : Math.atan2(dirZ, dirX) + rng.range(-.85, .85);
				const outSpd = rng.range(3.8, 7.8) * gust;
				this.particles.spawn(4, pool.x + Math.cos(ang) * pool.radius * .55, pool.y + .08, pool.z + Math.sin(ang) * pool.radius * .55, Math.cos(ang) * outSpd, rng.range(1.4, 3.4) * gust, Math.sin(ang) * outSpd, rng.range(.75, 1.5), rng.range(.11, .19));
			}
			const smears = isStart ? 3 : 2;
			for (let k = 0; k < smears; k++) {
				const ang = overhead ? rng.float() * Math.PI * 2 : Math.atan2(dirZ, dirX) + rng.range(-.75, .75);
				const push = pool.radius * rng.range(.85, 1.55) + gust * rng.range(.4, 1.35);
				const bx = pool.x + Math.cos(ang) * push;
				const bz = pool.z + Math.sin(ang) * push;
				if (!this.level.isSolidAt(bx, bz) && !this.level.isPitAt(bx, bz)) this.bus.emit("blood:splat", {
					y: pool.y,
					x: bx,
					z: bz,
					size: rng.range(.45, .95) * Math.min(1.25, gust + .3)
				});
			}
			pool.targetRadius = Math.min(2.35, pool.targetRadius + .08 * gust);
			pool.radius = Math.min(pool.targetRadius, pool.radius + .05 * gust);
			this.bus.emit("blood:winggust", {
				x: pool.x,
				y: pool.y,
				z: pool.z,
				dirX,
				dirZ,
				strength: gust,
				isStart
			});
		}
		const ps = this.particles;
		for (let i = 0; i < ps.count; i++) {
			const k = ps.kind[i];
			if (k !== 0 && k !== 3 && k !== 4) continue;
			const dx = ps.x[i] - p.x;
			const dy = ps.y[i] - p.y;
			const dz = ps.z[i] - p.z;
			const hDist = Math.hypot(dx, dz);
			if (hDist > 8.5 || Math.abs(dy) > 9) continue;
			const falloff = Math.max(.25, 1 - hDist / 8.5);
			const nx = hDist > .15 ? dx / hDist : rng.range(-1, 1);
			const nz = hDist > .15 ? dz / hDist : rng.range(-1, 1);
			const push = (isStart ? 6.2 : 4.4) * falloff;
			ps.vx[i] += nx * push;
			ps.vy[i] += rng.range(.8, 2.6) * falloff;
			ps.vz[i] += nz * push;
		}
	}
	start() {
		this._netTgts = [null, null, null, null];
		this._netInits = [false, false, false, false];
		this._netP1Init = false;
		this._netP2Init = false;
		this._netP1Tgt = null;
		this._netP2Tgt = null;
		this.dmWinner = -1;
		this.dmMatchOver = false;
		this.dmTimer = 0;
		this.dmSuddenDeath = false;
		this.dmSuddenTick = 0;
		this.dmStandings = [];
		this.bus.emit("world:reset");
		this.enemies.length = 0;
		this.pickups.length = 0;
		this.bloodPools.length = 0;
		this.bloodPoolCursor = 0;
		this.projectiles.list.length = 0;
		this.projectiles.shockwaves.length = 0;
		this.gibs.bodies.length = 0;
		this.particles.count = 0;
		this.rng = new Rng(this.seed);
		// hell: rock spikes hanging from the ceiling (state 0 hanging, 1 cracking, 2 falling, 3 broken)
		this.stalactites = (this.level.hellStalactites ? this.level.hellStalactites() : []).map((st) => ({ ...st, state: 0, t: 0, dy: 0, vy: 0 }));
		this._stalHitCd = 0;
		this.particles.rng = this.rng;
		this.gibs.rng = this.rng;
		this.ctx.rng = this.rng;
		for (let i = 0; i < this.allPlayers.length; i++) {
			this.allPlayers[i].reset();
			if (this.deathmatch) this.allPlayers[i].shells = PLAYER_CFG.maxShells;
			this.allWeapons[i].phase = "ready";
			this.allWeapons[i].t = 0;
			this.allSwords[i].t = -1;
			this.allSwords[i].cool = 0;
			this.allSwords[i].hit.clear();
			this._hpPrevHelds[i] = false;
		}
		this._enterLevel(this.startIndex || 1, true);
		this.exec.reset();
		this.exec2.reset();
		for (let i = 0; i < this.allPlayers.length; i++) {
			this._withPlayer(this.allPlayers[i], () => {
				this.releaseHarpoon();
				this.harpoon.carry = null;
				this.harpoon.thrown = null;
				this.harpoon.reelProp = null;
				this.harpoon.cooldown = 0;
				this.harpoon.cooldownMax = HARPOON_CFG.cooldown;
				this.harpoon.recoil = 0;
				this.harpoon.aimedUnaware = false;
				this.harpoon.flingHold = false;
			});
		}
		this._hpPrevHeld = false;
		this._hpPrevHeld2 = false;
		this.state = "playing";
		this.time = 0;
		this.msgCool = 0;
		this.hitstop = 0;
		this.timeScale = 1;
		this.slowMoStrength = 0;
		this.slowMoEnemy = null;
		this.slowMoHeld = false;
		this.slowMoT = 0;
		// running tally per level: how many enemies each level has, and how many of them are dead
		this.levelTotals = {};
		this.levelKills = {};
		this._enemyByNetId.clear();
		let dmGhoulSpawns = [];
		if (!this.deathmatch) {
			let netEnemyId = 1;
			for (const spec of this.level.enemySpawns) {
				this.levelTotals[spec.level] = (this.levelTotals[spec.level] || 0) + 1;
				const enemy = createEnemy(spec.type, spec.x, spec.z, spec.yaw);
				enemy.netId = netEnemyId++;
				enemy.homeLevel = spec.level;
				// perched on a forest canopy walkway: never walks off it on its own
				enemy.perch = !!spec.perch;
				enemy.y = spec.y ?? this.level.floorAt(spec.x, spec.z);
				enemy.leapY = 0;
				enemy.ai = ENEMY_AIS[spec.type];
				enemy.ai.init(enemy, this.ctx);
				this.enemies.push(enemy);
				this._enemyByNetId.set(enemy.netId, enemy);
				this.bus.emit("enemy:spawn", enemy);
			}
		} else {
			dmGhoulSpawns = this._spawnDeathmatchGhouls();
		}
		this.totalEnemies = this.deathmatch ? 0 : this.enemies.length;
		this.boss = this.enemies.find((e) => e.type === "satan") || null;
		this.winT = null;
		this.explored.fill(0);
		this.props.reset();
		this.props.scatter(this.level, this.nav, this.deathmatch ? dmGhoulSpawns : this.level.enemySpawns);
		let pickupId = 1;
		for (const spec of this.level.pickupSpawns) {
			if (this.deathmatch && spec.kind === "key") continue;
			const item = {
				id: pickupId++,
				kind: spec.kind,
				x: spec.x,
				y: spec.y ?? this.level.floorAt(spec.x, spec.z),
				z: spec.z,
				level: spec.level,
				taken: false
			};
			this.pickups.push(item);
			this.bus.emit("pickup:spawn", item);
		}
	}
	/**
	* Populate every level in Deathmatch with randomly roaming ghouls using deterministic seeded selection
	* so Host and Online Guests share identical initial ghoul IDs and positions.
	*/
	_spawnDeathmatchGhouls() {
		const spawned = [];
		let netEnemyId = 1;
		const activePlayers = this.players;
		for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
			const sub = this.level.subs?.[lvl];
			if (!sub) continue;
			const pool = lvl === this.levelIndex && Array.isArray(this.dmWaypoints) && this.dmWaypoints.length > 0
				? this.dmWaypoints
				: collectDeathmatchCandidates(this.level, this.nav, sub, .42);
			if (!pool || pool.length === 0) continue;
			const shuffled = pool.slice();
			for (let i = shuffled.length - 1; i > 0; i--) {
				const j = Math.floor(this.rng.next() * (i + 1));
				const tmp = shuffled[i];
				shuffled[i] = shuffled[j];
				shuffled[j] = tmp;
			}
			const targetCount = Math.min(8, Math.max(1, Math.min(shuffled.length, Math.max(6, Math.floor(shuffled.length / 8)))));
			const chosen = [];
			const tryPick = (minPlayerD, minGhoulD) => {
				for (let i = 0; i < shuffled.length && chosen.length < targetCount; i++) {
					const pt = shuffled[i];
					if (chosen.includes(pt)) continue;
					let ok = true;
					if (lvl === this.levelIndex && minPlayerD > 0) {
						for (let k = 0; k < activePlayers.length; k++) {
							const pl = activePlayers[k];
							if (!pl) continue;
							if (Math.hypot(pt.x - pl.x, pt.z - pl.z) < minPlayerD) {
								ok = false;
								break;
							}
						}
					}
					if (!ok) continue;
					for (let k = 0; k < chosen.length; k++) {
						const c = chosen[k];
						if (Math.hypot(pt.x - c.x, pt.z - c.z) < minGhoulD) {
							ok = false;
							break;
						}
					}
					if (ok) chosen.push(pt);
				}
			};
			tryPick(10, 9);
			if (chosen.length < targetCount) tryPick(6, 5);
			if (chosen.length < targetCount) tryPick(0, 2);
			for (let i = 0; i < chosen.length; i++) {
				const pt = chosen[i];
				const yaw = this.rng.range(0, Math.PI * 2);
				const enemy = createEnemy("ghoul", pt.x, pt.z, yaw);
				enemy.netId = netEnemyId++;
				enemy.homeLevel = lvl;
				enemy.dmRoam = true;
				enemy.dmRoamPool = pool;
				enemy.y = pt.y ?? this.level.floorAt(pt.x, pt.z);
				enemy.leapY = 0;
				enemy.ai = ENEMY_AIS.ghoul;
				enemy.ai.init(enemy, this.ctx);
				this.enemies.push(enemy);
				this._enemyByNetId.set(enemy.netId, enemy);
				this.bus.emit("enemy:spawn", enemy);
				spawned.push({ x: enemy.x, y: enemy.y, z: enemy.z, level: lvl });
			}
		}
		return spawned;
	}
	/**
	* All levels of a run are one connected world. Which level the player is in comes from the room
	* they stand in; this switches the level name, intro text, key state and exit marker over.
	*/
	_enterLevel(n, spawn = false) {
		const W = this.level, sub = W.subs[n];
		if (!sub) return;
		this.levelIndex = n;
		W.index = n;
		W.info = sub.info;
		W.exit = sub.exit;
		W.playerStart = sub.start;
		const gate = W.gates[n - 1];
		const hasKey = !!(gate && gate.unlocked);
		for (const pl of this.allPlayers) pl.hasKey = this.deathmatch ? false : hasKey;
		if (spawn) {
			// starting part-way through (level select / retry): the earlier doors are already open
			for (const g of W.gates) {
				// the tower's golden gate never needs a key
				g.unlocked = this.deathmatch ? false : (g.level < n || g.level === 3);
				g.open = this.deathmatch ? 0 : (g.level < n ? 1 : 0);
			}
			for (const pl of this.allPlayers) pl.hasKey = false;
			if (this.deathmatch) {
				this._placeDeathmatchSpawns(sub);
				return;
			}
			const st = sub.start;
			this.player.x = st.x;
			this.player.z = st.z;
			this.player.y = st.y;
			this.player.yaw = st.yaw;
			this._placeNear(this.player2, this.player);
			return;
		}
		this.bus.emit("level:enter", { index: n });
	}
	/** Each frame: has a player walked into another level? */
	_trackLevel() {
		if (this.deathmatch) return;
		const pl = this.player.alive ? this.player : (this.coop && this.player2.alive ? this.player2 : this.player);
		const r = this.level.regionAt(pl.x, pl.z);
		if (r && r.level && r.level !== this.levelIndex) this._enterLevel(r.level);
	}
	/** Each level in a run gets its own layout, worked out from the run's random number. */
	_levelSeed(index) {
		return (Math.imul(this.seed, 2654435761) + index * 40503) >>> 0 || 1;
	}
	/** Start a brand-new run: new random number, so levels, rooms and enemies are all regenerated. */
	newRun(index = 1) {
		if (!this.fixedSeed) this.seed = randomSeed();
		this.loadLevel(index, false);
	}
	/** Build the connected world for this run's seed and start the player at level `index`. */
	/** Swap to another level in place, carrying health and ammo over. */
	loadLevel(index, carryOver = true) {
		const prev = this.player;
		const prev2 = this.player2;
		const carry = {
			health: prev.health,
			shells: prev.shells
		};
		const carry2 = {
			health: prev2.health,
			shells: prev2.shells
		};
		this.levelIndex = index;
		this.startIndex = index;
		this.level = buildWorld(this.seed);
		this.explored = new Uint8Array(this.level.size * this.level.size);
		this.physics = new Physics(this.level);
		this.nav = new NavGrid(this.level, this.physics);
		this.particles.level = this.level;
		this.gibs.level = this.level;
		for (const pl of this.allPlayers) {
			pl.level = this.level;
			pl.physics = this.physics;
		}
		this.ctx.level = this.level;
		this.ctx.physics = this.physics;
		this.ctx.nav = this.nav;
		this.bus.emit("level:loaded", { index });
		this.start();
		if (carryOver && !this.deathmatch) {
			this.player.health = Math.max(carry.health, 40);
			this.player.shells = PLAYER_CFG.maxShells;
			this.player2.health = Math.max(carry2.health, 40);
			this.player2.shells = PLAYER_CFG.maxShells;
		}
	}
	_stepHarpoonInput(inp, prevHeldSlot = 0) {
		const idx = typeof prevHeldSlot === "number" ? prevHeldSlot : prevHeldSlot === "_hpPrevHeld2" ? 1 : 0;
		const canAimHarpoon = this.state === "playing" && !this.allExecs[idx]?.active && this.player.alive && this.player.canUseShotgun;
		const rawHeld = !!inp.harpoon;
		const harpoonHeld = canAimHarpoon && rawHeld;
		const harpoonPressed = harpoonHeld && !this._hpPrevHelds[idx];
		this._hpPrevHelds[idx] = harpoonHeld;
		const hp = this.harpoon;
		if (!harpoonHeld) hp.reeling = false;
		hp.aimHold = false;
		if (canAimHarpoon) {
			if (this.deathmatch) {
				if (inp.disengage) {
					if (hp.phase === "aiming") {
						hp.phase = "idle";
						hp.aimHold = false;
					} else if (hp.phase === "pulling") this._releaseTether();
					else if (hp.phase === "flying") hp.phase = "retracting";
				} else if (harpoonPressed && hp.phase === "idle" && (hp.cooldown || 0) <= 0) {
					hp.phase = "aiming";
					hp.aimHold = true;
					this.bus.emit("harpoon:draw", { playerIndex: this.player.id });
				} else if (hp.phase === "aiming") {
					if (harpoonHeld) hp.aimHold = true;
					else {
						hp.aimHold = false;
						this.fireHarpoon();
					}
				} else if (harpoonPressed && hp.phase === "pulling") {
					if (this._reeledIn()) hp.flingHold = true;
					else hp.reeling = true;
				}
				if (hp.flingHold) {
					if (!this._reeledIn()) hp.flingHold = false;
					else if (!harpoonHeld) {
						hp.flingHold = false;
						this._flingReeled();
					}
				}
				return;
			}
			if (harpoonPressed) {
				if (hp.phase === "idle") {
					this.fireHarpoon();
				} else if (hp.phase === "pulling") {
					if (this._reeledIn()) hp.flingHold = true;
					else hp.reeling = true;
				}
			}
			if (hp.flingHold) {
				if (!this._reeledIn()) hp.flingHold = false;
				else if (!harpoonHeld) {
					hp.flingHold = false;
					this._flingReeled();
				}
			}
			if (inp.disengage) {
				if (hp.phase === "pulling") this._releaseTether();
				else if (hp.phase === "flying") hp.phase = "retracting";
			}
		} else {
			hp.flingHold = false;
			if (hp.phase === "aiming") hp.phase = "idle";
		}
	}
	update(dt, input, input2 = null, extraInputs = null) {
		if (this.hitstop > 0) {
			this.hitstop = Math.max(0, this.hitstop - dt);
			for (const enemy of this.enemies) enemy.hurtFlash = Math.max(0, enemy.hurtFlash - dt);
			return;
		}
		const activePlayers = this.players;
		const getInputFor = (pl) => {
			if (pl.id === 0) return input || EMPTY_INPUT;
			if (extraInputs && extraInputs[pl.id]) return extraInputs[pl.id];
			if (pl.id === 1 && input2) return input2;
			return EMPTY_INPUT;
		};
		// Feed external human input snapshots into each human player's abstract PlayerController
		for (let i = 0; i < activePlayers.length; i++) {
			const pl = activePlayers[i];
			if (!pl.isBot && pl.controller && typeof pl.controller.setFrameInput === "function") {
				pl.controller.setFrameInput(getInputFor(pl));
			}
		}
		const botCtx = {
			world: this,
			level: this.level,
			physics: this.physics,
			nav: this.nav,
			players: activePlayers,
			waypoints: this.dmWaypoints,
			pickups: this.pickups,
			levelIndex: this.levelIndex,
			rng: this.rng,
			state: this.state
		};
		this.slowMoEnemy = null;
		const hasInfSlowMo = !this.deathmatch && (this.godMode || this.infSlowMo);
		if (this.deathmatch) {
			// Deathmatch: Harpoon-only localized slow-mo bubble on hold-to-aim with recharging focus meter
			this.timeScale = 1;
			this.slowMoStrength = 0;
			this.slowMoHeld = false;
			this.slowMoT = 0;
			const maxSec = HARPOON_CFG.dmSlowMoMaxSeconds || 2.2;
			const minCharge = HARPOON_CFG.dmSlowMoMinCharge || .25;
			const rechargeRate = HARPOON_CFG.dmSlowMoRechargeRate || .42;
			const targetScale = HARPOON_CFG.dmSlowMoScale || .38;
			for (let i = 0; i < activePlayers.length; i++) {
				const pl = activePlayers[i];
				if (typeof pl.dmSlowMoCharge !== "number") pl.dmSlowMoCharge = maxSec;
				const plHp = this.allHarpoons[pl.id];
				const inp = getInputFor(pl);
				const canAim = !pl.isBot && pl.alive && this.state === "playing" && !this.allExecs[pl.id]?.active && pl.canUseShotgun && !inp.disengage;
				const aimingNow = canAim && !!inp.harpoon && (
					plHp?.phase === "aiming" ||
					(plHp?.phase === "idle" && (plHp.cooldown || 0) <= 0 && !this._hpPrevHelds[pl.id])
				);
				const hasCharge = pl.slowMoHeld ? pl.dmSlowMoCharge > 0 : pl.dmSlowMoCharge >= minCharge;
				const wantBubble = aimingNow && hasCharge;
				if (wantBubble) {
					pl.dmSlowMoCharge = Math.max(0, pl.dmSlowMoCharge - dt);
				} else if (!aimingNow) {
					pl.dmSlowMoCharge = Math.min(maxSec, pl.dmSlowMoCharge + dt * rechargeRate);
				}
				if (wantBubble && !pl.slowMoHeld) {
					this.bus.emit("world:slowmo", {
						active: true,
						scale: targetScale,
						playerIndex: pl.id
					});
				}
				pl.slowMoHeld = wantBubble;
				if (wantBubble) pl.slowMoScale += (targetScale - pl.slowMoScale) * Math.min(1, dt * HARPOON_CFG.slowMoEaseIn);
				else {
					pl.slowMoScale += (1 - pl.slowMoScale) * Math.min(1, dt * HARPOON_CFG.slowMoEaseOut);
					if (pl.slowMoScale >= .995) pl.slowMoScale = 1;
				}
				pl.slowMoStrength = Math.max(0, Math.min(1, (1 - pl.slowMoScale) / .72));
				const targetBubble = wantBubble ? 1 : 0;
				pl.slowMoBubble += (targetBubble - (pl.slowMoBubble || 0)) * Math.min(1, dt * (wantBubble ? HARPOON_CFG.slowMoEaseIn : HARPOON_CFG.slowMoEaseOut));
				if (pl.slowMoBubble < .005) pl.slowMoBubble = 0;
				pl.slowMoT = 0;
			}
		} else if (this.coop) {
			// Co-op / Online Co-op: global clock stays at 1.0x; LT projects a localized slow-mo bubble and assassinations stay local to the executing player
			this.timeScale = 1;
			this.slowMoStrength = 0;
			this.slowMoHeld = false;
			this.slowMoT = 0;
			for (let i = 0; i < activePlayers.length; i++) {
				const pl = activePlayers[i];
				const inp = getInputFor(pl);
				const plExecActive = !!this.allExecs[pl.id]?.active;
				const plHarpoon = this.allHarpoons[pl.id];
				if (inp.slowMo && !hasInfSlowMo) pl.slowMoT = (pl.slowMoT || 0) + dt;
				else pl.slowMoT = 0;
				const buttonSlow = !!inp.slowMo && (hasInfSlowMo || pl.slowMoT < HARPOON_CFG.slowMoMaxSeconds);
				const aimSlow = !!(plHarpoon?.flingHold && !inp.harpoonPad);
				const wantBubble = pl.alive && this.state === "playing" && (buttonSlow || aimSlow);
				const wantSlow = pl.alive && this.state === "playing" && (plExecActive || wantBubble);
				const targetScale = plExecActive ? HARPOON_CFG.slowMoExecScale : HARPOON_CFG.slowMoAimScale;
				if (wantSlow && !pl.slowMoHeld) {
					this.bus.emit("world:slowmo", {
						active: true,
						scale: targetScale,
						playerIndex: pl.id
					});
				}
				pl.slowMoHeld = wantSlow;
				if (wantSlow) pl.slowMoScale += (targetScale - pl.slowMoScale) * Math.min(1, dt * HARPOON_CFG.slowMoEaseIn);
				else {
					pl.slowMoScale += (1 - pl.slowMoScale) * Math.min(1, dt * HARPOON_CFG.slowMoEaseOut);
					if (pl.slowMoScale >= .995) pl.slowMoScale = 1;
				}
				pl.slowMoStrength = Math.max(0, Math.min(1, (1 - pl.slowMoScale) / .72));
				const targetBubble = wantBubble ? 1 : 0;
				pl.slowMoBubble += (targetBubble - (pl.slowMoBubble || 0)) * Math.min(1, dt * (wantBubble ? HARPOON_CFG.slowMoEaseIn : HARPOON_CFG.slowMoEaseOut));
				if (pl.slowMoBubble < .005) pl.slowMoBubble = 0;
			}
		} else {
			// Solo campaign: classic global slow motion
			const execSlow = !!this.exec.active;
			const anySlowMo = !!input.slowMo;
			if (anySlowMo && !hasInfSlowMo) this.slowMoT = (this.slowMoT || 0) + dt;
			else this.slowMoT = 0;
			const buttonSlow = anySlowMo && (hasInfSlowMo || this.slowMoT < HARPOON_CFG.slowMoMaxSeconds);
			const aimSlow = !!this.harpoon.flingHold && !input.harpoonPad;
			const anyAlive = activePlayers.some((p) => p.alive);
			const wantSlowMo = anyAlive && this.state === "playing" && (execSlow || buttonSlow || aimSlow);
			const targetScale = execSlow ? HARPOON_CFG.slowMoExecScale : HARPOON_CFG.slowMoAimScale;
			if (wantSlowMo && !this.slowMoHeld) this.bus.emit("world:slowmo", {
				active: true,
				scale: targetScale,
				playerIndex: 0
			});
			this.slowMoHeld = wantSlowMo;
			if (wantSlowMo) this.timeScale += (targetScale - this.timeScale) * Math.min(1, dt * HARPOON_CFG.slowMoEaseIn);
			else {
				this.timeScale += (1 - this.timeScale) * Math.min(1, dt * HARPOON_CFG.slowMoEaseOut);
				if (this.timeScale >= .995) this.timeScale = 1;
			}
			this.slowMoStrength = Math.max(0, Math.min(1, (1 - this.timeScale) / .72));
			this.player.slowMoScale = this.timeScale;
			this.player.slowMoStrength = this.slowMoStrength;
			this.player.slowMoBubble = 0;
		}
		const simDt = dt * this.timeScale;
		const playerDtFor = (pl) => {
			if (this.deathmatch) {
				const extScale = this.getLocalTimeScale(pl.x, pl.z, pl.id);
				const selfScale = (pl.slowMoBubble || 0) > .01 ? (1 - (1 - (pl.slowMoScale || 1)) * .45) : 1;
				return dt * Math.min(extScale, selfScale);
			}
			if (!this.coop) return simDt;
			// Inside their own LT slow-mo bubble, the triggering player moves with snappy bullet-time reflexes while nearby enemies crawl; partner stays at 100% normal speed
			if ((pl.slowMoBubble || 0) > .01) return dt * (1 - (1 - (pl.slowMoScale || 1)) * .45);
			return dt;
		};
		this.time += simDt;
		// Cheats are disabled in competitive Deathmatch
		const hasInfHealth = !this.deathmatch && (this.godMode || this.infHealth);
		const hasInfAmmo = !this.deathmatch && (this.godMode || this.infAmmo);
		const hasInfFly = !this.deathmatch && (this.godMode || this.infFly);
		if (hasInfHealth || hasInfAmmo) {
			for (const pl of activePlayers) {
				if (!pl.alive) continue;
				if (hasInfHealth) pl.health = PLAYER_CFG.maxHealth;
				if (hasInfAmmo) pl.shells = PLAYER_CFG.maxShells;
			}
		}
		// during a story scene the scene moves the player itself
		if (!this.cutscene) {
			for (let i = 0; i < activePlayers.length; i++) {
				const pl = activePlayers[i];
				const canControl = this.state === "playing" && !this.allExecs[pl.id]?.active && !this.cutscene;
				if (canControl && pl.controller) {
					pl.update(playerDtFor(pl), null, hasInfFly, botCtx);
				} else {
					const rawInp = getInputFor(pl);
					const eff = canControl ? rawInp : EMPTY_INPUT;
					pl.update(playerDtFor(pl), eff, hasInfFly, botCtx);
				}
			}
			// Pairwise soft body separation so players never clip inside each other
			for (let i = 0; i < activePlayers.length; i++) {
				const a = activePlayers[i];
				if (!a.alive) continue;
				for (let j = i + 1; j < activePlayers.length; j++) {
					const b = activePlayers[j];
					if (!b.alive) continue;
					if (Math.abs(a.y - b.y) >= 1.95) continue;
					const dx = b.x - a.x;
					const dz = b.z - a.z;
					const d = Math.hypot(dx, dz);
					const minD = .76;
					if (d > 1e-4 && d < minD) {
						const push = (minD - d) * .5;
						const nx = dx / d;
						const nz = dz / d;
						const m1 = this.physics.moveCircle(a.x, a.z, -nx * push, -nz * push, a.radius, a.y, a.isCrawling ? .22 : PLAYER_CFG.stepHeight, true);
						const m2 = this.physics.moveCircle(b.x, b.z, nx * push, nz * push, b.radius, b.y, b.isCrawling ? .22 : PLAYER_CFG.stepHeight, true);
						a.x = m1.x;
						a.z = m1.z;
						b.x = m2.x;
						b.z = m2.z;
					}
				}
			}
		}
		for (const pl of activePlayers) this._updatePlayerHazards(pl, playerDtFor(pl));
		// Deathmatch match clock, combatant respawns, and pickup respawns
		if (this.deathmatch && this.state === "playing" && !this.dmMatchOver) {
			this.dmTimer += simDt;
			for (let i = 0; i < activePlayers.length; i++) {
				const pl = activePlayers[i];
				if (!pl.alive && !pl.disconnected) {
					if (pl.respawnT <= 0) pl.respawnT = this.dmRespawnDelay;
					pl.respawnT = Math.max(0, pl.respawnT - simDt);
					if (pl.respawnT <= 0) {
						this._respawnDeathmatchPlayer(pl);
					}
				}
			}
			for (let i = 0; i < this.pickups.length; i++) {
				const item = this.pickups[i];
				if (item.taken && (item.respawnT || 0) > 0) {
					item.respawnT = Math.max(0, item.respawnT - simDt);
					if (item.respawnT <= 0) {
						item.taken = false;
						this.bus.emit("pickup:spawn", item);
					}
				}
			}
			let stSig = `${activePlayers.length}`;
			for (let i = 0; i < activePlayers.length; i++) {
				const pl = activePlayers[i];
				stSig += `|${pl.id}:${pl.kills || 0}:${pl.deaths || 0}:${pl.disconnected ? 1 : 0}:${pl.isBot ? 1 : 0}`;
			}
			if (stSig !== this._dmStandingsSig || this.dmStandings.length !== activePlayers.length) {
				this._dmStandingsSig = stSig;
				this.dmStandings = this.getDeathmatchStandings();
			}
			if (this.dmTimer >= this.dmMatchDuration) {
				this._finishDeathmatch("time");
			}
		}
		// Co-op teammate respawn ONLY (Deathmatch uses its own respawn timer above)
		if (this.coop && !this.deathmatch && this.state === "playing" && !this.cutscene) {
			const pairs = [[this.player, this.player2], [this.player2, this.player]];
			for (const [fallen, partner] of pairs) {
				if (!fallen.alive && partner.alive) {
					if (fallen.respawnT <= 0) fallen.respawnT = 5;
					fallen.respawnT = Math.max(0, fallen.respawnT - dt);
					if (fallen.respawnT <= 0) {
						fallen.alive = true;
						fallen.health = 75;
						fallen.shells = Math.max(fallen.shells, 6);
						fallen.burnT = 0;
						fallen.inBlood = false;
						fallen.inAcid = false;
						fallen.bloodDrown = false;
						this._placeNear(fallen, partner);
						this.bus.emit("hud:message", {
							text: (fallen.id === 0 ? "Player 1" : "Player 2") + " rejoined the fight!",
							time: 2.2,
							playerIndex: fallen.id
						});
					}
				} else {
					fallen.respawnT = 0;
				}
			}
		}
		for (let i = 0; i < this.bloodPools.length; i++) {
			const pool = this.bloodPools[i];
			if (pool.age < pool.dur) {
				pool.age = Math.min(pool.dur, pool.age + simDt);
				const p = pool.age / pool.dur;
				const eased = 1 - Math.pow(1 - p, 3);
				pool.radius = Math.max(pool.radius, .24 + (pool.targetRadius - .24) * eased);
			}
		}
		for (const pl of activePlayers) {
			this._withPlayer(pl, () => {
				if (this.isPlayerInBloodPool()) pl.bloodyBoots = 1;
				else if (pl.bloodyBoots > 0) pl.bloodyBoots = Math.max(0, pl.bloodyBoots - simDt * .032);
			});
		}
		if (!this.deathmatch && this.state === "playing") {
			const execDt1 = this.coop ? dt * (this.exec.active ? (this.player.slowMoScale || HARPOON_CFG.slowMoExecScale) : 1) : simDt;
			this.exec.update(execDt1, !!input.execute);
			if (this.coop) {
				const inp2 = getInputFor(this.player2);
				const execDt2 = dt * (this.exec2.active ? (this.player2.slowMoScale || HARPOON_CFG.slowMoExecScale) : 1);
				this._withPlayer(this.player2, () => this.exec2.update(execDt2, !!inp2.execute));
			}
		}
		this._trackLevel();
		// the Throne of Heaven: come close to God and Satan drags you down to hell (campaign/co-op only)
		const th = this.level.subs && this.level.subs[4] && this.level.subs[4].throne;
		if (!this.deathmatch && !this.cutscene && !this.draggedToHell && this.state === "playing" && this.levelIndex === 4 && th) {
			let triggerPl = null;
			let bestD = 11;
			for (let i = 0; i < activePlayers.length; i++) {
				const pl = activePlayers[i];
				if (!pl.alive) continue;
				const d = Math.hypot(pl.x - th.x, pl.z - th.z);
				if (d < bestD) {
					bestD = d;
					triggerPl = pl;
				}
			}
			if (triggerPl) this._startHellDrag(th, triggerPl);
		}
		if (this.cutscene) this._updateCutscene(simDt);
		if (!this.deathmatch) this._updateWin(simDt);
		for (const pl of activePlayers) {
			if (!pl.isBot) this._withPlayer(pl, () => this._markExplored());
		}
		if (!this.deathmatch) this._markSeen(dt);
		this.props.update(simDt);
		for (let i = 0; i < activePlayers.length; i++) {
			const pl = activePlayers[i];
			const plDt = playerDtFor(pl);
			const plExecActive = !!this.allExecs[pl.id]?.active;
			const resolvedInp = this.state === "playing" && !plExecActive && !this.cutscene
				? (pl.lastInput || getInputFor(pl))
				: EMPTY_INPUT;
			this._withPlayer(pl, () => {
				if (!pl.isBot) {
					this._stepHarpoonInput(resolvedInp, pl.id);
					pl.aimFriction = this._calcAimFriction();
					if (pl.id === 0) this.aimFriction = pl.aimFriction;
				} else {
					pl.aimFriction = 1;
				}
				if (resolvedInp.sword && pl.spawnProtectT > 0) pl.spawnProtectT = 0;
				this._updateSword(plDt, !!resolvedInp.sword);
				// Right arm removed disables shotgun firing completely
				const wantFire = !!resolvedInp.fire && pl.canUseShotgun;
				if (this.state === "playing" && !plExecActive && this.weapon.update(plDt, wantFire, this.player, hasInfAmmo)) {
					if (pl.canUseShotgun) {
						if (pl.spawnProtectT > 0) pl.spawnProtectT = 0;
						this.fireShotgun();
					}
				}
				if (!pl.isBot) {
					const hpDt = this.deathmatch && this.harpoon.phase === "flying" ? Math.max(plDt, dt * .85) : plDt;
					this._updateHarpoon(hpDt, dt);
					this._updateRope(plDt);
					this._updateHarpoonAim();
				}
			});
		}
		this.nav.tick(simDt);
		this.msgCool -= dt;
		const soloExecFreeze = !this.coop && !!this.exec.active;
		for (const enemy of this.enemies) {
			if (this.deathmatch && enemy.homeLevel !== this.levelIndex) continue;
			const nearP = this._nearestLivingPlayer(enemy.x, enemy.z);
			this.ctx.player = nearP;
			const enemyDt = (this.coop || this.deathmatch) ? dt * this.getLocalTimeScale(enemy.x, enemy.z) : simDt;
			if (enemy.alive && soloExecFreeze && this.exec.active?.enemy !== enemy) {
				// solo assassination in progress: everyone else is frozen
			} else if (enemy.alive) {
				if (enemy.flung) this._updateFlungEnemy(enemy, enemyDt);
				else {
					if ((enemy.harpoonedT ?? 0) > 0 && !enemy.harpooned) {
						enemy.harpoonedT = Math.max(0, (enemy.harpoonedT ?? 0) - enemyDt);
						if (enemy.harpoonedT <= 0 && !enemy.exec) {
							enemy.alert = true;
							enemy.targetPlayerId = typeof nearP?.id === "number" ? nearP.id : 0;
							enemy.stunned = false;
							enemy.lastKnown = {
								x: nearP.x,
								z: nearP.z
							};
						}
					}
					// enemies far away in other parts of the world sleep until any player comes near (Deathmatch ghouls roam the active level continuously)
					const far = !this.deathmatch && this.players.every((pl) => Math.abs(enemy.x - pl.x) + Math.abs(enemy.z - pl.z) > 110);
					if (!enemy.slumped && canSlump(enemy) && enemy.parts.torso.hp <= enemy.parts.torso.max * SLUMP_CFG.at) this._slumpEnemy(enemy);
					if (!enemy.exec && !enemy.harpooned && enemy.ai && !far) runEnemyAI(enemy, this.ctx, enemyDt);
					if (enemy.alert && nearP?.alive && typeof nearP.id === "number") enemy.targetPlayerId = nearP.id;
					if (FLYERS[enemy.type]) {
						// Wing beat: faster when taking off / landing (low or moving vertically), slower when cruising.
						const ly = enemy.leapY || 0;
						const vy = Math.abs(ly - (enemy.prevLeapY ?? ly)) / Math.max(enemyDt, 1e-4);
						enemy.prevLeapY = ly;
						if (ly > .3) {
							const busy = ly < 1.6 || vy > .8;
							const target = busy ? 27 : 14;
							enemy.flapRate = (enemy.flapRate || 14) + (target - (enemy.flapRate || 14)) * Math.min(1, 6 * enemyDt);
							const before = enemy.flapPhase || 0;
							enemy.flapPhase = before + enemy.flapRate * enemyDt;
							if (Math.floor(enemy.flapPhase / (Math.PI * 2)) > Math.floor(before / (Math.PI * 2))) {
								this.bus.emit("enemy:wingFlap", { id: enemy.id, x: enemy.x, y: enemy.y + ly, z: enemy.z });
							}
						} else enemy.flapRate = 14;
					}
				}
			} else {
				if (enemy.flung) enemy.flung = false;
				if (enemy.harpooned) {
					enemy.harpooned = false;
					for (let s = 0; s < this.allHarpoons.length; s++) {
						if (this.allHarpoons[s].target === enemy) this._withPlayer(this.allPlayers[s], () => this.releaseHarpoon());
					}
				}
				this._updateCorpse(enemy, enemyDt);
			}
			enemy.hurtFlash = Math.max(0, enemy.hurtFlash - enemyDt);
			enemy.flinch = Math.max(0, enemy.flinch - enemyDt);
			this._updateStumps(enemy, enemyDt);
		}
		this.ctx.player = this._p1;
		for (let i = this.enemies.length - 1; i >= 0; i--) if (this.enemies[i].removed) this.enemies.splice(i, 1);
		if (this.slowMoEnemy && (!this.slowMoEnemy.alive || this.slowMoEnemy.removed)) this.slowMoEnemy = null;
		if (this.coop || this.deathmatch) {
			this.projectiles.update(simDt, (x, z) => this.getLocalTimeScale(x, z));
		} else if (!this.exec.active) {
			this.projectiles.update(simDt);
		}
		this.particles.update(simDt);
		this.gibs.update(simDt);
		this._updateStalactites(simDt);
		this._updateLavaBurns(simDt);
		this._updateAcidMelts(simDt);
		this._updateSpikeImpales(simDt);
		this._updateSkewers(simDt);
		this._bleedStaked(simDt);
		for (const pl of this.players) this._withPlayer(pl, () => this._pickups());
		this._exit(simDt);
	}
	/** Neon broadsword (left hand): one swing per press. It cuts enemies in front of you and shatters / blocks projectiles. */
	/** Remember every cell the player has been close to (the minimap only draws these). */
	/** 1 = normal look speed. Less than 1 when the crosshair is on / near a living enemy (used only for controller look). */
	_calcAimFriction() {
		const pl = this.player;
		if (!pl.alive || this.state !== "playing") return 1;
		const cp = Math.cos(pl.pitch);
		const fx = -Math.sin(pl.yaw) * cp;
		const fy = Math.sin(pl.pitch);
		const fz = -Math.cos(pl.yaw) * cp;
		const ey = pl.eyeY;
		let best = 1;
		for (const e of this.enemies) {
			if (!e.alive || e.removed) continue;
			const sc = ENEMY_SCALE[e.type].scale;
			const tx = e.x - pl.x;
			const ty = e.y + (e.leapY || 0) + 1.05 * sc - ey;
			const tz = e.z - pl.z;
			const d = Math.hypot(tx, ty, tz);
			if (d < 1.5 || d > 38) continue;
			const dot = (tx * fx + ty * fy + tz * fz) / d;
			if (dot < .9) continue;
			const ang = Math.acos(Math.min(1, dot));
			// wider "sticky" cone for bigger / closer targets, never below ~3 degrees
			const cone = Math.max(.052, Math.atan2(e.radius + .35, d));
			if (ang > cone) continue;
			if (!this.physics.hasLOS(pl.x, ey, pl.z, e.x, e.y + (e.leapY || 0) + 1.05 * sc, e.z)) continue;
			const f = .5 + .5 * (ang / cone);
			if (f < best) best = f;
		}
		if (this.deathmatch) {
			const aimingHp = this.harpoon?.phase === "aiming";
			const floorF = aimingHp ? .42 : .55;
			for (const other of this.players) {
				if (!other || other === pl || !other.alive) continue;
				const c = other.crawlBlend || 0;
				const targetY = other.y + (1.24 + (.42 - 1.24) * c);
				const tx = other.x - pl.x;
				const ty = targetY - ey;
				const tz = other.z - pl.z;
				const d = Math.hypot(tx, ty, tz);
				if (d < 1.5 || d > 38) continue;
				const dot = (tx * fx + ty * fy + tz * fz) / d;
				if (dot < .9) continue;
				const ang = Math.acos(Math.min(1, dot));
				const cone = Math.max(aimingHp ? .07 : .052, Math.atan2(.52, d));
				if (ang > cone) continue;
				if (!this.physics.hasLOS(pl.x, ey, pl.z, other.x, targetY, other.z)) continue;
				const f = floorF + (1 - floorF) * (ang / cone);
				if (f < best) best = f;
			}
		}
		return best;
	}
	/** Exit doors and keys get marked on the map once the player has had a clear look at them. */
	_markSeen(dt) {
		this._seenT = (this._seenT || 0) - dt;
		if (this._seenT > 0) return;
		this._seenT = .2;
		const look = (x, y, z) => {
			for (const pl of this.players) {
				if (!pl.alive) continue;
				const eyeY = pl.eyeY;
				const d = Math.hypot(x - pl.x, z - pl.z);
				if (d < 3) return true;
				if (d < 40 && Math.abs(y - pl.y) < 30 && this.physics.hasLOS(pl.x, eyeY, pl.z, x, y, z)) return true;
			}
			return false;
		};
		for (const g of this.level.gates || []) {
			// look at the middle of the doorway, a little in front of it on the player's side
			if (!g.seen && look(g.x + (g.nx || 0) * .6, (g.y || 0) + 1.5, g.z + (g.nz || 0) * .6) || !g.seen && look(g.x - (g.nx || 0) * .6, (g.y || 0) + 1.5, g.z - (g.nz || 0) * .6)) g.seen = true;
		}
		for (const it of this.pickups) if (it.kind === "key" && !it.taken && !it.seen && look(it.x, it.y + .6, it.z)) it.seen = true;
	}
	_markExplored() {
		const lvl = this.level;
		const cx = Math.floor(this.player.x / lvl.cell);
		const cz = Math.floor(this.player.z / lvl.cell);
		const r = 4;
		for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
			if (!lvl.inBounds(x, z) || (x - cx) * (x - cx) + (z - cz) * (z - cz) > r * r + 1) continue;
			this.explored[lvl.idx(x, z)] = 1;
		}
	}
	_updateSword(dt, pressed) {
		const s = this.sword;
		const player = this.player;
		if (s.cool > 0) s.cool -= dt;
		// Left arm removed disables sword use completely
		if (this.state !== "playing" || this.allExecs[player.id]?.active || !player.alive || !player.canUseSword) {
			s.t = -1;
			return;
		}
		if (pressed && s.t < 0 && s.cool <= 0) {
			s.t = 0;
			s.hit.clear();
			this.bus.emit("sword:swing", { playerIndex: player.id });
		}
		if (s.t < 0) return;
		s.t += dt;
		const p = s.t / s.dur;
		if (p >= .22 && p <= .62) this._swordStrike();
		if (p >= .12 && p <= .78) this._swordBlock();
		if (s.t >= s.dur) {
			s.t = -1;
			s.cool = .1;
		}
	}
	_swordStrike() {
		const player = this.player;
		const s = this.sword;
		const fwd = player.forward();
		const fl = Math.hypot(fwd.x, fwd.z) || 1;
		const fx = fwd.x / fl;
		const fz = fwd.z / fl;
		const tip = { x: player.x + fwd.x * 1.7, y: player.eyeY - .35 + fwd.y * 1.2, z: player.z + fwd.z * 1.7 };
		if (this.deathmatch) {
			for (const other of this.players) {
				if (other === player || !other.alive || s.hit.has(other)) continue;
				const dx = other.x - player.x;
				const dz = other.z - player.z;
				const dist = Math.hypot(dx, dz);
				const reach = 2.95 + other.radius;
				if (dist > reach || dist < 1e-3) continue;
				if ((dx * fx + dz * fz) / dist < .32) continue;
				const otherTop = other.y + (other.isCrawling ? .95 : 2.15);
				if (other.y > player.y + 2.3 || otherTop < player.y - .3) continue;
				if (!this.physics.hasLOS(player.x, player.eyeY, player.z, other.x, other.y + (other.isCrawling ? .45 : 1.1), other.z)) continue;
				// Choose closest intact part to the sword blade tip (arms/legs easily severed by aimed slashes; head never severed)
				let bestPart = "torso";
				let bestD = Infinity;
				for (const part of PLAYER_PART_NAMES) {
					if (part !== "head" && part !== "torso" && other.limbs?.[part]?.severed) continue;
					const c = playerPartWorldCenter(other, part);
					const d = Math.hypot(c.x - tip.x, c.y - tip.y, c.z - tip.z) - (part !== "torso" && part !== "head" ? .14 : 0);
					if (d < bestD) {
						bestD = d;
						bestPart = part;
					}
				}
				const c = playerPartWorldCenter(other, bestPart);
				s.hit.add(other);
				this.bus.emit("sword:hit", { x: c.x, y: c.y, z: c.z });
				const crit = this._hitPlayerPvp(player, other, {
					part: bestPart,
					px: c.x,
					py: c.y,
					pz: c.z,
					nx: -fx,
					ny: .1,
					nz: -fz
				}, { x: fx, y: .08, z: fz }, 44, "sword");
				this.bus.emit("player:hitconfirm", { critical: crit, playerIndex: player.id });
			}
		}
		for (const enemy of this.enemies) {
			if (!enemy.alive || enemy.gibbed || s.hit.has(enemy) || enemy.exec) continue;
			const dx = enemy.x - player.x;
			const dz = enemy.z - player.z;
			const dist = Math.hypot(dx, dz);
			const reach = 2.9 + enemy.radius;
			if (dist > reach || dist < 1e-3) continue;
			if ((dx * fx + dz * fz) / dist < .35) continue;
			const by = enemy.y + (enemy.leapY || 0);
			if (by > player.y + 2.4 || by + 2.2 * ENEMY_SCALE[enemy.type].scale < player.y - .2) continue;
			if (!this.physics.hasLOS(player.x, player.eyeY, player.z, enemy.x, by + 1, enemy.z)) continue;
			// the part of the body closest to the blade
			let bestPart = "torso";
			let bestD = Infinity;
			for (const part of PART_NAMES) {
				if (enemy.parts[part].severed) continue;
				const c = partWorldCenter(enemy, part);
				const d = Math.hypot(c.x - tip.x, c.y - tip.y, c.z - tip.z);
				if (d < bestD) {
					bestD = d;
					bestPart = part;
				}
			}
			const c = partWorldCenter(enemy, bestPart);
			const sk = getSkeleton(enemy.type)[bestPart];
			const cy = Math.cos(enemy.yaw), sy = Math.sin(enemy.yaw);
			const nlx = -fx * cy + fz * sy, nlz = -fx * sy - fz * cy;
			s.hit.add(enemy);
			const hit = {
				part: bestPart,
				px: c.x, py: c.y, pz: c.z,
				nx: -fx, ny: 0, nz: -fz,
				lx: sk.c[0] + nlx * sk.h[0],
				ly: sk.c[1],
				lz: sk.c[2] + nlz * sk.h[2],
				t: dist,
				kind: "slash",
				angle: (s.side || 1) * .55
			};
			this.bus.emit("sword:hit", { x: c.x, y: c.y, z: c.z });
			this._hitEnemy(enemy, hit, { x: fx, y: 0, z: fz }, 48);
			if (enemy.alive) {
				enemy.stagger = Math.max(enemy.stagger || 0, .45);
				enemy.vx += fx * 4;
				enemy.vz += fz * 4;
			}
			this.addHitstop(.04);
		}
		for (let i = this.props.list.length - 1; i >= 0; i--) {
			const pr = this.props.list[i];
			if (pr.removed || pr.harpooned || s.hit.has(pr)) continue;
			const b = this.props.boundsOf(pr);
			const dx = b.cx - player.x;
			const dz = b.cz - player.z;
			const dist = Math.hypot(dx, dz);
			if (dist > 3.1 || dist < 1e-3) continue;
			if ((dx * fx + dz * fz) / dist < .3) continue;
			if (b.cy + b.hy < player.y - .2 || b.cy - b.hy > player.y + 2.4) continue;
			if (!this.physics.hasLOS(player.x, player.eyeY, player.z, b.cx, b.cy, b.cz)) continue;
			s.hit.add(pr);
			this.bus.emit("sword:hit", { x: b.cx, y: b.cy, z: b.cz });
			this.props.breakProp(pr, { x: fx, y: .25, z: fz }, true);
		}
	}
	_swordBlock() {
		const player = this.player;
		const fwd = player.forward();
		const list = this.projectiles.list;
		for (let i = list.length - 1; i >= 0; i--) {
			const p = list[i];
			const dx = p.x - player.x;
			const dy = p.y - (player.eyeY - .3);
			const dz = p.z - player.z;
			const d = Math.hypot(dx, dy, dz);
			if (d > 3.1 || d < 1e-3) continue;
			if ((dx * fwd.x + dy * fwd.y + dz * fwd.z) / d < .2) continue;
			this.particles.sparks(p.x, p.y, p.z, -fwd.x, .4, -fwd.z, 14);
			this.bus.emit("sword:block", { x: p.x, y: p.y, z: p.z });
			this.bus.emit("projectile:remove", p.id);
			list.splice(i, 1);
		}
	}
	/** Harpoon muzzle, under the shotgun barrel. Pulled back if a wall / platform is in the way so the rope never starts inside geometry. */
	_muzzle(player, fwd, reach) {
		const rightX = Math.cos(player.yaw);
		const rightZ = -Math.sin(player.yaw);
		const out = this._muzzleOut || (this._muzzleOut = { x: 0, y: 0, z: 0 });
		let x = player.x + fwd.x * reach + rightX * .2;
		let y = player.eyeY - .21 + fwd.y * reach;
		let z = player.z + fwd.z * reach + rightZ * .2;
		const ox = player.x;
		const oy = player.eyeY - .1;
		const oz = player.z;
		const dx = x - ox;
		const dy = y - oy;
		const dz = z - oz;
		const len = Math.hypot(dx, dy, dz) || 1;
		const hit = this.physics.raycast(ox, oy, oz, dx / len, dy / len, dz / len, len + .1);
		if (hit && hit.t < len + .08) {
			const t = Math.max(0, hit.t - .1);
			x = ox + dx / len * t;
			y = oy + dy / len * t;
			z = oz + dz / len * t;
		}
		out.x = x; out.y = y; out.z = z;
		return out;
	}
	_updateRope(dt) {
		const h = this.harpoon;
		const player = this.player;
		const N = 22;
		let R = h.rope;
		if (!R) R = h.rope = {
			n: N,
			x: new Float32Array(N * 3),
			p: new Float32Array(N * 3),
			v: new Float32Array(N * 3),
			active: false
		};
		if (h.phase === "idle" || h.phase === "aiming" || !player.alive) {
			R.active = false;
			return;
		}
		const fwd = player.forward();
		const rightX = Math.cos(player.yaw);
		const rightZ = -Math.sin(player.yaw);
		const mu = this._muzzle(player, fwd, .56);
		const mx = mu.x;
		const my = mu.y;
		const mz = mu.z;
		const X = R.x;
		const P = R.p;
		if (!R.active) {
			for (let i = 0; i < N; i++) {
				const t = i / (N - 1);
				X[i * 3] = P[i * 3] = mx + (h.x - mx) * t;
				X[i * 3 + 1] = P[i * 3 + 1] = my + (h.y - my) * t;
				X[i * 3 + 2] = P[i * 3 + 2] = mz + (h.z - mz) * t;
			}
			R.v.set(X);
			R.active = true;
		}
		dt = Math.min(dt, 1 / 30);
		if (dt <= 0) return;
		const dist = Math.hypot(h.x - mx, h.y - my, h.z - mz);
		let slack = 1.01;
		if (h.phase === "pulling") {
			const spd = Math.hypot(h.tVx || 0, h.tVz || 0);
			slack = h.reeling ? 1.005 : 1.03 + .1 * (1 - Math.min(1, spd / 9));
		} else if (h.phase === "retracting") slack = 1.18;
		const rest = dist * slack / (N - 1);
		const damp = .985;
		const grav = 17 * dt * dt;
		X[0] = mx; X[1] = my; X[2] = mz;
		X[(N - 1) * 3] = h.x; X[(N - 1) * 3 + 1] = h.y; X[(N - 1) * 3 + 2] = h.z;
		for (let i = 1; i < N - 1; i++) {
			const k = i * 3;
			for (let a = 0; a < 3; a++) {
				const v = (X[k + a] - P[k + a]) * damp;
				P[k + a] = X[k + a];
				X[k + a] += v;
			}
			X[k + 1] -= grav;
		}
		const phys = this.physics;
		const solve = () => {
			for (let it = 0; it < 6; it++) {
				X[0] = mx; X[1] = my; X[2] = mz;
				X[(N - 1) * 3] = h.x; X[(N - 1) * 3 + 1] = h.y; X[(N - 1) * 3 + 2] = h.z;
				for (let i = 0; i < N - 1; i++) {
					const a = i * 3;
					const b = a + 3;
					let dx = X[b] - X[a];
					let dy = X[b + 1] - X[a + 1];
					let dz = X[b + 2] - X[a + 2];
					const d = Math.hypot(dx, dy, dz) || 1e-6;
					const diff = (d - rest) / d;
					const wa = i === 0 ? 0 : .5;
					const wb = i === N - 2 ? 0 : .5;
					const tw = wa + wb;
					if (tw === 0) continue;
					const fa = wa / tw;
					const fb = wb / tw;
					X[a] += dx * diff * fa; X[a + 1] += dy * diff * fa; X[a + 2] += dz * diff * fa;
					X[b] -= dx * diff * fb; X[b + 1] -= dy * diff * fb; X[b + 2] -= dz * diff * fb;
				}
			}
		};
		const V = R.v;
		const collide = () => {
			for (let i = 1; i < N - 1; i++) {
				const k = i * 3;
				let dx = X[k] - V[k];
				let dy = X[k + 1] - V[k + 1];
				let dz = X[k + 2] - V[k + 2];
				const len = Math.hypot(dx, dy, dz);
				if (len > 1e-4) {
					dx /= len; dy /= len; dz /= len;
					const hit = phys.raycast(V[k], V[k + 1], V[k + 2], dx, dy, dz, len + .05);
					if (hit) {
						X[k] = hit.x + hit.nx * .06;
						X[k + 1] = hit.y + hit.ny * .06;
						X[k + 2] = hit.z + hit.nz * .06;
						P[k] = X[k]; P[k + 1] = X[k + 1]; P[k + 2] = X[k + 2];
					}
				}
				V[k] = X[k]; V[k + 1] = X[k + 1]; V[k + 2] = X[k + 2];
			}
		};
		for (let pass = 0; pass < 3; pass++) {
			solve();
			collide();
		}
		// final clip: no span may cross geometry; the far particle is pinned to the surface that blocks it
		for (let i = 0; i < N - 1; i++) {
			const a = i * 3;
			const b = a + 3;
			let dx = X[b] - X[a];
			let dy = X[b + 1] - X[a + 1];
			let dz = X[b + 2] - X[a + 2];
			const len = Math.hypot(dx, dy, dz);
			if (len < 1e-4) continue;
			dx /= len; dy /= len; dz /= len;
			const hit = phys.raycast(X[a], X[a + 1], X[a + 2], dx, dy, dz, len);
			if (hit && hit.t < len - .01) {
				X[b] = hit.x + hit.nx * .06;
				X[b + 1] = hit.y + hit.ny * .06;
				X[b + 2] = hit.z + hit.nz * .06;
				V[b] = X[b]; V[b + 1] = X[b + 1]; V[b + 2] = X[b + 2];
				P[b] = X[b]; P[b + 1] = X[b + 1]; P[b + 2] = X[b + 2];
			}
		}
	}
	releaseHarpoon() {
		this.harpoon.thrown = null;
		this.harpoon.tetherFor = null;
		this.harpoon.reeling = false;
		if (this.harpoon.target) {
			this.harpoon.target.harpooned = false;
			this.harpoon.target = null;
		}
		if (this.harpoon.reelProp) {
			const rp = this.harpoon.reelProp;
			this.harpoon.reelProp = null;
			rp.harpooned = false;
			rp.tilt = 0;
			if (!rp.removed) rp.y = this.level.floorAtForY(rp.x, rp.z, rp.y + .5, 1.5);
		}
		this.harpoon.phase = "idle";
		this.harpoon.traveled = 0;
	}
	fireHarpoon() {
		const player = this.player;
		if (!player.canUseShotgun) return;
		const h = this.harpoon;
		const fwd = player.forward();
		const rightX = Math.cos(player.yaw);
		const rightZ = -Math.sin(player.yaw);
		const ox = player.x;
		const oy = player.eyeY;
		const oz = player.z;
		if (this.deathmatch && player.spawnProtectT > 0) player.spawnProtectT = 0;
		const wallHit = this.physics.raycast(ox, oy, oz, fwd.x, fwd.y, fwd.z, HARPOON_CFG.maxRange);
		let aimDist = wallHit ? wallHit.t : HARPOON_CFG.maxRange;
		let directPlayerHit = false;
		if (this.deathmatch) {
			const dmPad = HARPOON_CFG.dmHarpoonHitPad || .14;
			for (const other of this.players) {
				if (other === player || !other.alive) continue;
				if (Math.hypot(other.x - ox, other.z - oz) > aimDist + 2.5) continue;
				const pHit = raycastPlayerParts(other, ox, oy, oz, fwd.x, fwd.y, fwd.z, aimDist, dmPad);
				if (pHit && pHit.t < aimDist) {
					aimDist = pHit.t;
					directPlayerHit = true;
				}
			}
		}
		for (const enemy of this.enemies) {
			if (!enemy.alive || enemy.gibbed) continue;
			if (Math.hypot(enemy.x - ox, enemy.z - oz) > aimDist + 2.5) continue;
			const eHit = raycastEnemyParts(enemy, ox, oy, oz, fwd.x, fwd.y, fwd.z, aimDist);
			if (eHit && eHit.t < aimDist) aimDist = eHit.t;
		}
		const propAim = this.props.raycast(ox, oy, oz, fwd.x, fwd.y, fwd.z, aimDist, .14);
		if (propAim && propAim.t < aimDist) aimDist = propAim.t;
		const targetDist = Math.max(1.8, aimDist);
		let aimX = ox + fwd.x * targetDist;
		let aimY = oy + fwd.y * targetDist;
		let aimZ = oz + fwd.z * targetDist;
		if (this.deathmatch && !directPlayerHit) {
			const assist = findDmHarpoonAssistTarget(this.players, player, this.physics, ox, oy, oz, fwd, Math.min(aimDist, HARPOON_CFG.maxRange));
			if (assist) {
				const ad = Math.max(1.8, assist.dist);
				const rawX = ox + fwd.x * ad;
				const rawY = oy + fwd.y * ad;
				const rawZ = oz + fwd.z * ad;
				const blend = .78;
				aimX = rawX + (assist.x - rawX) * blend;
				aimY = rawY + (assist.y - rawY) * blend;
				aimZ = rawZ + (assist.z - rawZ) * blend;
			}
		}
		h.phase = "flying";
		const mu0 = this._muzzle(player, fwd, .68);
		h.x = mu0.x;
		h.y = mu0.y;
		h.z = mu0.z;
		const adx = aimX - h.x;
		const ady = aimY - h.y;
		const adz = aimZ - h.z;
		const alen = Math.hypot(adx, ady, adz) || 1;
		h.dx = adx / alen;
		h.dy = ady / alen;
		h.dz = adz / alen;
		h.vx = h.dx * HARPOON_CFG.speed;
		h.vy = h.dy * HARPOON_CFG.speed;
		h.vz = h.dz * HARPOON_CFG.speed;
		h.traveled = 0;
		h.cooldown = 0;
		h.target = null;
		h.targetPart = "torso";
		h.recoil = 1;
		h.reelTick = 0;
		if (h.carry) {
			// A caught limb/head is loaded: this shot hurls it instead of hooking.
			h.thrown = h.carry;
			h.carry = null;
			this.bus.emit("harpoon:throw", {
				part: h.thrown.part,
				x: h.x,
				y: h.y,
				z: h.z,
				playerIndex: player.id
			});
		} else h.thrown = null;
		const floorUnder = this.level.floorAtForY(player.x, player.z, player.y, PLAYER_CFG.stepHeight);
		h.firedAirborne = player.wingFlying || !player.onGround && player.y - floorUnder > .35;
		player.kickPitch += HARPOON_CFG.kick;
		this.bus.emit("harpoon:fire", {
			x: h.x,
			y: h.y,
			z: h.z,
			playerIndex: player.id
		});
	}
	_updateHarpoonAim() {
		const h = this.harpoon;
		const player = this.player;
		const canLock = h.phase === "idle" || h.phase === "aiming";
		if (this.state !== "playing" || !player.alive || !canLock) {
			h.aimedUnaware = false;
			return;
		}
		const fwd = player.forward();
		const ox = player.x;
		const oy = player.eyeY;
		const oz = player.z;
		const wall = this.physics.raycast(ox, oy, oz, fwd.x, fwd.y, fwd.z, HARPOON_CFG.maxRange);
		const maxT = wall ? wall.t : HARPOON_CFG.maxRange;
		let bestHit = null;
		let bestEnemy = null;
		for (const enemy of this.enemies) {
			if (!enemy.alive || enemy.gibbed || Math.hypot(enemy.x - ox, enemy.z - oz) > maxT + 2.5) continue;
			const hit = raycastEnemyParts(enemy, ox, oy, oz, fwd.x, fwd.y, fwd.z, maxT);
			if (hit && (!bestHit || hit.t < bestHit.t)) {
				bestHit = hit;
				bestEnemy = enemy;
			}
		}
		let bestDmPl = null;
		if (this.deathmatch) {
			const dmPad = HARPOON_CFG.dmHarpoonHitPad || .14;
			let bestDmT = maxT;
			for (const other of this.players) {
				if (other === player || !other.alive || Math.hypot(other.x - ox, other.z - oz) > bestDmT + 2.5) continue;
				const hit = raycastPlayerParts(other, ox, oy, oz, fwd.x, fwd.y, fwd.z, bestDmT, dmPad);
				if (hit && hit.t < bestDmT) {
					bestDmT = hit.t;
					bestDmPl = other;
				}
			}
			if (!bestDmPl) {
				const assist = findDmHarpoonAssistTarget(this.players, player, this.physics, ox, oy, oz, fwd, maxT);
				if (assist) bestDmPl = assist.player;
			}
		}
		const propAim = !h.carry ? this.props.raycast(ox, oy, oz, fwd.x, fwd.y, fwd.z, bestHit ? bestHit.t : maxT, .14) : null;
		const projAim = !h.carry ? findCatchableProjectile(this.projectiles.list, ox, oy, oz, fwd.x, fwd.y, fwd.z, bestHit ? bestHit.t : maxT, 1.55) : null;
		const limbGroundAim = this.deathmatch && !h.carry ? this._findGroundPlayerLimb(ox, oy, oz, fwd.x, fwd.y, fwd.z, maxT) : null;
		const floorUnder = this.level.floorAtForY(player.x, player.z, player.y, PLAYER_CFG.stepHeight);
		const airborne = player.wingFlying || !player.onGround && player.y - floorUnder > .35;
		h.aimedUnaware = !!bestEnemy || !!bestDmPl || !!propAim || !!projAim || !!limbGroundAim;
	}
	_updateHarpoon(dt, realDt = dt) {
		const h = this.harpoon;
		const player = this.player;
		const prevCd = h.cooldown;
		h.cooldown = Math.max(0, h.cooldown - realDt);
		h.recoil = Math.max(0, h.recoil - dt * 5.2);
		if (h.phase === "idle" || h.phase === "aiming") {
			if (prevCd > 0 && h.cooldown <= 0) this.bus.emit("harpoon:ready", { playerIndex: player.id });
			return;
		}
		if (!player.alive || !player.canUseShotgun) {
			this.releaseHarpoon();
			return;
		}
		const fwd = player.forward();
		const rightX = Math.cos(player.yaw);
		const rightZ = -Math.sin(player.yaw);
		const mu1 = this._muzzle(player, fwd, .56);
		const muzzleX = mu1.x;
		const muzzleY = mu1.y;
		const muzzleZ = mu1.z;
		if (h.phase === "flying") {
			const stepDist = HARPOON_CFG.speed * dt;
			const wall = this.physics.raycast(h.x, h.y, h.z, h.dx, h.dy, h.dz, stepDist);
			const maxT = wall ? wall.t : stepDist;
			let bestHit = null;
			let bestEnemy = null;
			let bestPlHit = null;
			let bestPl = null;
			if (this.deathmatch) {
				const dmPad = HARPOON_CFG.dmHarpoonHitPad || .14;
				for (const other of this.players) {
					if (other === player || !other.alive) continue;
					if (Math.hypot(other.x - h.x, other.z - h.z) > maxT + 2.5) continue;
					const pHit = raycastPlayerParts(other, h.x, h.y, h.z, h.dx, h.dy, h.dz, maxT, dmPad);
					if (pHit && (!bestPlHit || pHit.t < bestPlHit.t)) {
						bestPlHit = pHit;
						bestPl = other;
					}
				}
			}
			for (const enemy of this.enemies) {
				if (!enemy.alive || enemy.gibbed) continue;
				if (Math.hypot(enemy.x - h.x, enemy.z - h.z) > maxT + 2.5) continue;
				const hit = raycastEnemyParts(enemy, h.x, h.y, h.z, h.dx, h.dy, h.dz, maxT);
				if (hit && (!bestHit || hit.t < bestHit.t)) {
					bestHit = hit;
					bestEnemy = enemy;
				}
			}
			if (bestPlHit && bestPl && (!bestHit || bestPlHit.t < bestHit.t)) {
				h.x = bestPlHit.px;
				h.y = bestPlHit.py;
				h.z = bestPlHit.pz;
				if (h.thrown) {
					this._throwHitPlayer(bestPl, bestPlHit);
					return;
				}
				const isLimbHit = PLAYER_LIMB_NAMES.includes(bestPlHit.part) && bestPl.limbs?.[bestPlHit.part] && !bestPl.limbs[bestPlHit.part].severed;
				const canCatchLimb = isLimbHit && !h.carry && !h.reelProp;
				const crit = this._hitPlayerPvp(player, bestPl, bestPlHit, { x: h.dx, y: h.dy, z: h.dz }, 36, "harpoon", { skipGib: canCatchLimb });
				let caughtLimb = false;
				if (canCatchLimb && bestPl.limbs?.[bestPlHit.part]?.severed) {
					caughtLimb = true;
					h.carry = {
						part: bestPlHit.part,
						type: "player",
						seed: bestPl.id * .137 + PLAYER_LIMB_NAMES.indexOf(bestPlHit.part) * .31,
						victimId: bestPl.id,
						dmg: .6
					};
					if (bestPlHit.part === "armL" || bestPlHit.part === "armR") {
						player.shells = PLAYER_CFG.maxShells;
						this.bus.emit("hud:message", {
							text: "Ripped " + this._playerLabel(bestPl) + "'s arm! Shotgun loaded — fire harpoon to launch!",
							time: 2.6,
							playerIndex: player.id
						});
					} else {
						this.bus.emit("hud:message", {
							text: "Ripped " + this._playerLabel(bestPl) + "'s leg! Fire harpoon to launch!",
							time: 2.6,
							playerIndex: player.id
						});
					}
				}
				const tug = caughtLimb ? 4.5 : 7.5;
				bestPl.vx -= h.dx * tug;
				bestPl.vz -= h.dz * tug;
				bestPl.vy = Math.max(bestPl.vy, 2.2);
				this.bus.emit("harpoon:hook", { x: h.x, y: h.y, z: h.z, playerIndex: player.id });
				this.bus.emit("player:hitconfirm", { critical: crit || caughtLimb, playerIndex: player.id });
				h.phase = "retracting";
				const cd = HARPOON_CFG.dmHarpoonCooldown || .55;
				h.cooldown = cd;
				h.cooldownMax = cd;
				return;
			}
			// a stalactite (hanging from the ceiling or stuck in the floor): the hook breaks it off and reels it in
			if (!h.thrown && !h.carry) {
				const st = this._findStalactite(h.x, h.y, h.z, h.dx, h.dy, h.dz, Math.min(bestHit ? bestHit.t : maxT, maxT) + .3);
				if (st) {
					this._grabStalactite(st);
					return;
				}
			}
			// A large enemy's head lying on the ground: the harpoon grabs it so it can be hurled.
			if (!h.thrown && !h.carry) {
				const headGib = this._findGroundHead(h.x, h.y, h.z, h.dx, h.dy, h.dz, bestHit ? bestHit.t : maxT);
				if (headGib) {
					this._grabGroundHead(headGib);
					return;
				}
				if (this.deathmatch) {
					const limbGib = this._findGroundPlayerLimb(h.x, h.y, h.z, h.dx, h.dy, h.dz, bestHit ? bestHit.t : maxT);
					if (limbGib) {
						this._grabGroundPlayerLimb(limbGib);
						return;
					}
				}
			}
			// Mid-air catch: thrown crate, barrel, or stalactite flying through the air (especially easy to snag in slow motion!).
			if (!h.thrown && !h.carry && !h.reelProp && this.projectiles.list.length) {
				const slowActive = this.timeScale < .85 || (player.slowMoStrength || 0) > .15;
				const catchR = slowActive ? 1.7 : 1.25;
				const projCatch = findCatchableProjectile(this.projectiles.list, h.x, h.y, h.z, h.dx, h.dy, h.dz, (bestHit ? bestHit.t : maxT) + .35, catchR);
				if (projCatch) {
					const pr = projCatch.projectile;
					const idx = this.projectiles.list.indexOf(pr);
					if (idx >= 0) {
						this.projectiles.list.splice(idx, 1);
						this.bus.emit("projectile:remove", pr.id);
					}
					if (pr.kind === "crate" || pr.kind === "barrel") {
						const caughtProp = this.props.spawn(pr.kind, pr.x, pr.z, pr.y - (pr.kind === "barrel" ? .425 : .3), this.levelIndex);
						caughtProp._midAirCatch = true;
						this._grabProp(caughtProp, projCatch);
						return;
					}
					if (pr.kind === "stalactite") {
						const st = this.stalactites?.find((q) => q.id === pr.stalId) || null;
						if (st) {
							st.state = 5;
							st.holder = null;
							st._shown = -1;
						}
						h.x = pr.x;
						h.y = pr.y;
						h.z = pr.z;
						h.carry = {
							part: "stalactite",
							type: "stalactite",
							stal: pr.stalId ?? -1,
							len: pr.stalLen || 2.5,
							r: pr.stalR || .45,
							seed: pr.id
						};
						this.particles.dust(pr.x, pr.y, pr.z, -h.dx, .4, -h.dz, 7);
						this.particles.sparks(pr.x, pr.y, pr.z, -h.dx, .35, -h.dz, 5);
						this.bus.emit("stalactite:crack", { x: pr.x, y: pr.y, z: pr.z });
						this.bus.emit("player:hitconfirm", { critical: true, playerIndex: player.id });
						this.slowMoEnemy = null;
						h.phase = "retracting";
						return;
					}
				}
			}
			// Loose crate or barrel: harpooning it reels it back to the player for shotgun ammo.
			{
				const propHit = this.props.raycast(h.x, h.y, h.z, h.dx, h.dy, h.dz, bestHit ? bestHit.t : maxT, .18);
				if (propHit) {
					if (h.thrown) {
						this.props.breakProp(propHit.prop, { x: h.dx, y: h.dy, z: h.dz }, true);
					} else if (!h.carry && !h.reelProp) {
						this._grabProp(propHit.prop, propHit);
						return;
					}
				}
			}
			if (bestHit && bestEnemy) {
				h.x = bestHit.px;
				h.y = bestHit.py;
				h.z = bestHit.pz;
				const floorUnder = this.level.floorAtForY(player.x, player.z, player.y, PLAYER_CFG.stepHeight);
				if (!h.thrown && bestHit.part === "head" && isBigEnemy(bestEnemy.type)) {
					// Large enemies keep their head until they are badly hurt; until then the hook just grabs them.
					const torso = bestEnemy.parts.torso;
					if (torso.hp > torso.max * HARPOON_CFG.bigHeadPullHealth) {
						bestHit.part = "torso";
					}
				}
				if (h.thrown) {
					this._throwHit(bestEnemy, bestHit);
					return;
				}
				if (bestHit.part !== "torso") {
					const dir = {
						x: -h.dx,
						y: .2,
						z: -h.dz
					};
					let caught = null;
					// remember how the part looked before it was torn off, so the harpoon shows that exact piece
					const hitPart = bestEnemy.parts[bestHit.part];
					const lookDmg = Math.max(0, Math.min(1, 1 - hitPart.hp / hitPart.max));
					for (const out of applyPartDamage(bestEnemy, bestHit.part, 99999)) {
						if (out.kind === "armorBreak") this.breakArmor(bestEnemy, out.part, dir);
						else if (out.kind === "sever") {
							// The severed part stays on the harpoon and is reeled back to the player.
							caught = out.part;
							this.severPart(bestEnemy, out.part, dir, true);
							if (out.part === "armL" || out.part === "armR") {
								// Ripping an arm off with the harpoon reloads the shotgun completely.
								this.player.shells = PLAYER_CFG.maxShells;
								this.bus.emit("hud:message", { text: "Arm torn off! Shotgun fully loaded.", time: 2.2, playerIndex: player.id });
							}
						} else if (out.kind === "die") this.killEnemy(bestEnemy, out.cause, dir);
					}
					if (caught) {
						h.carry = {
							part: caught,
							type: bestEnemy.type,
							// same texture seed + wear the enemy's own model used for this part
							seed: bestEnemy.id * .137 + PART_NAMES.indexOf(caught) * .31,
							dmg: lookDmg
						};
					}
					bestEnemy.flinch = .25;
					bestEnemy.hurtFlash = .2;
					this.bus.emit("player:hitconfirm", { critical: true, playerIndex: player.id });
					this.slowMoEnemy = null;
					h.phase = "retracting";
					return;
				}
				if (isBigEnemy(bestEnemy.type)) {
					// large enemies and the boss are too heavy to reel in: the hook tears into them and comes straight back
					bestEnemy.parts.torso.hp -= HARPOON_CFG.unawareDmg * 2;
					bestEnemy.flinch = .25;
					bestEnemy.hurtFlash = .2;
					this.particles.blood(bestHit.px, bestHit.py, bestHit.pz, -h.dx * .5, .45, -h.dz * .5, 14, 4.2, 1.6);
					this.bus.emit("player:hitconfirm", { critical: true, playerIndex: player.id });
					if (bestEnemy.parts.torso.hp <= 0) this.killEnemy(bestEnemy, "harpoon", { x: h.dx, y: 0, z: h.dz });
					h.phase = "retracting";
					return;
				}
				{
					h.phase = "pulling";
					h.tetherFor = null;
					h.target = bestEnemy;
					h.targetPart = bestHit.part;
					bestEnemy.harpooned = true;
					bestEnemy.harpoonedT = HARPOON_CFG.stunDur;
					bestEnemy.stunned = true;
					bestEnemy.stagger = HARPOON_CFG.stunDur;
					bestEnemy.parriedT = HARPOON_CFG.stunDur;
					bestEnemy.attackKind = null;
					bestEnemy.charging = false;
					bestEnemy.flinch = .25;
					bestEnemy.hurtFlash = .18;
					bestEnemy.parts.torso.hp = Math.max(10, bestEnemy.parts.torso.hp - HARPOON_CFG.unawareDmg);
					this.particles.blood(bestHit.px, bestHit.py, bestHit.pz, -h.dx * .5, .45, -h.dz * .5, 10, 4.2, 1.6);
					this.particles.sparks(bestHit.px, bestHit.py, bestHit.pz, -h.dx, .35, -h.dz, 6);
					this.bus.emit("player:hitconfirm", { critical: true, playerIndex: player.id });
					this.bus.emit("harpoon:hook", {
						enemy: bestEnemy,
						x: bestHit.px,
						y: bestHit.py,
						z: bestHit.pz,
						playerIndex: player.id
					});
					return;
				}
			}
			if (wall) {
				h.x = wall.x;
				h.y = wall.y;
				h.z = wall.z;
				this.particles.sparks(wall.x, wall.y, wall.z, wall.nx, wall.ny, wall.nz, 10);
				this.particles.dust(wall.x, wall.y, wall.z, wall.nx, wall.ny, wall.nz, 3);
				this._dropThrown(wall.x, wall.y, wall.z, wall.nx, wall.ny, wall.nz);
				this.bus.emit("harpoon:wall", {
					x: wall.x,
					y: wall.y,
					z: wall.z,
					kind: wall.kind
				});
				this.slowMoEnemy = null;
				h.phase = "retracting";
				return;
			}
			h.x += h.dx * stepDist;
			h.y += h.dy * stepDist;
			h.z += h.dz * stepDist;
			h.traveled += stepDist;
			if (h.traveled >= HARPOON_CFG.maxRange) {
				this.slowMoEnemy = null;
				this._dropThrown(h.x, h.y, h.z, -h.dx, 0, -h.dz);
				h.phase = "retracting";
			}
			return;
		}
		if (h.phase === "pulling") {
			const target = h.target;
			if (!target || !target.alive || target.gibbed) {
				h.target = null;
				h.phase = "retracting";
				return;
			}
			h.reelSpin += dt * 26;
			h.reelTick -= dt;
			if (h.reelTick <= 0) {
				h.reelTick = .085;
				this.bus.emit("harpoon:reel", {
					x: target.x,
					y: target.y + 1.1,
					z: target.z
				});
			}
			const handY = player.y + 1.2;
			if (h.tetherFor !== target) {
				h.tetherFor = target;
				h.tAngle = Math.atan2(target.z - player.z, target.x - player.x);
				h.tOmega = 0;
				h.tLen = Math.hypot(target.x - player.x, target.z - player.z);
				h.tTime = 0;
				h.slowT = 0;
				h.tVx = 0;
				h.tVz = 0;
				h.tLeap = target.leapY || 0;
				// rope physics: the enemy's real body height, its vertical speed, and the rope's full (3D) length
				h.tY = target.y + (target.leapY || 0);
				h.tVy = 0;
				h.tRope = Math.max(h.tLen, Math.hypot(h.tLen, h.tY + 1 - handY));
			}
			h.tTime += dt;
			const holdLen = target.radius + HARPOON_CFG.stopDist + .45;
			if (h.reeling) h.tRope = Math.max(holdLen, h.tRope - HARPOON_CFG.pullSpeed * dt);
			// on a surface the rope holds the enemy out at rope length; off a ledge it only steers it around
			// (gravity + the rope below decide how far out it hangs, like a real pendulum)
			const curD = Math.hypot(target.x - player.x, target.z - player.z);
			const offLedge = h.tY > this._supportUnder(target.x, target.z, h.tY + .3, target.radius * .8, 1.4) + .05;
			h.tLen = offLedge ? Math.min(h.tRope, curD) : h.tRope;
			const wantAng = Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw));
			let dAng = wantAng - h.tAngle;
			dAng = Math.atan2(Math.sin(dAng), Math.cos(dAng));
			h.tOmega += (HARPOON_CFG.tetherSpring * dAng - HARPOON_CFG.tetherDamp * h.tOmega) * dt;
			h.tOmega = Math.max(-16, Math.min(16, h.tOmega));
			h.tAngle += h.tOmega * dt;
			const wantX = player.x + Math.cos(h.tAngle) * h.tLen;
			const wantZ = player.z + Math.sin(h.tAngle) * h.tLen;
			let mvx = wantX - target.x;
			let mvz = wantZ - target.z;
			const mvLen = Math.hypot(mvx, mvz);
			const maxStep = HARPOON_CFG.tetherMaxSpeed * dt;
			const stepLen = Math.min(mvLen, maxStep);
			if (mvLen > maxStep) {
				mvx *= maxStep / mvLen;
				mvz *= maxStep / mvLen;
			}
			const tSpeed = dt > 0 ? stepLen / dt : 0;
			const prevX = target.x;
			const prevZ = target.z;
			if (stepLen > 1e-4) {
				const chestY = h.tY + 1;
				const rayHit = this.physics.raycast(target.x, chestY, target.z, mvx / stepLen, 0, mvz / stepLen, stepLen + target.radius + .12);
				// dangling off a ledge on the rope: bumping the ledge is not a slam unless swung hard
				const dangling = h.tY > this._supportUnder(target.x, target.z, h.tY + .3, target.radius * .8, 1.4) + .3;
				const armed = h.tTime > .12 && tSpeed >= (dangling ? 7 : 2.5);
				let slam = null;
				if (armed && rayHit && (rayHit.kind === "wall" || rayHit.kind === "obstacle" || rayHit.kind === "prop")) slam = {
					nx: rayHit.nx,
					nz: rayHit.nz,
					x: rayHit.x,
					z: rayHit.z
				};
				const blocker = armed ? enemyBlockerAt(this.enemies, target, target.x + mvx, target.z + mvz, target.y, target.radius) : null;
				if (!slam && blocker) {
					const bx = target.x - blocker.x;
					const bz = target.z - blocker.z;
					const bl = Math.hypot(bx, bz) || 1;
					slam = {
						nx: bx / bl,
						nz: bz / bl,
						x: target.x,
						z: target.z,
						other: blocker
					};
				}
				const next = this.physics.moveCircle(target.x, target.z, mvx, mvz, target.radius, h.tY, 1.4, false);
				if (!slam && armed && Math.hypot(next.x - target.x, next.z - target.z) < stepLen * .45) {
					const bl = Math.hypot(mvx, mvz) || 1;
					slam = {
						nx: -mvx / bl,
						nz: -mvz / bl,
						x: target.x,
						z: target.z
					};
				}
				if (slam) {
					if (!slam.other) {
						target.x = (slam.x ?? target.x) + slam.nx * (target.radius + .05);
						target.z = (slam.z ?? target.z) + slam.nz * (target.radius + .05);
					}
					target.harpooned = false;
					h.target = null;
					h.tetherFor = null;
					h.phase = "retracting";
					this.slowMoEnemy = null;
					if (slam.other) this._enemyCollide(target, slam.other, tSpeed);
					this._splatEnemy(target, "wall", slam.nx, 0, slam.nz, tSpeed);
					return;
				}
				target.x = next.x;
				target.z = next.z;
			}
			h.tVx = dt > 0 ? (target.x - prevX) / dt : 0;
			h.tVz = dt > 0 ? (target.z - prevZ) / dt : 0;
			// vertical: walk on whatever is under the body; off a ledge it falls, but never further than the rope allows
			const supportY = this._supportUnder(target.x, target.z, h.tY + .3, target.radius * .8, 1.4);
			let bodyY = h.tY;
			if (bodyY <= supportY + .02) {
				// stepping up onto a ledge or step: climb onto it quickly but smoothly (no pop)
				bodyY = supportY - bodyY > .12 ? bodyY + Math.min(supportY - bodyY, 7 * dt) : supportY;
				h.tVy = 0;
			} else {
				h.tVy -= 24 * dt;
				bodyY = Math.max(supportY, bodyY + h.tVy * dt);
				if (bodyY <= supportY) h.tVy = 0;
			}
			// the rope goes taut: pull the body back onto the rope's reach around the hand (falling becomes swinging under)
			{
				const rx = target.x - player.x, rz = target.z - player.z, ry = bodyY + 1 - handY;
				const len = Math.hypot(rx, ry, rz);
				if (len > h.tRope && len > 1e-4) {
					const k = h.tRope / len;
					const nx = player.x + rx * k, nz = player.z + rz * k;
					const moved = this.physics.moveCircle(target.x, target.z, nx - target.x, nz - target.z, target.radius, bodyY, .3, false);
					target.x = moved.x;
					target.z = moved.z;
					const hor = Math.hypot(target.x - player.x, target.z - player.z);
					const lowest = handY - Math.sqrt(Math.max(0, h.tRope * h.tRope - hor * hor)) - 1;
					if (bodyY < lowest) {
						// lifted by the rope no faster than it is reeled in (no sudden yank to the hand)
						bodyY = Math.min(lowest, bodyY + Math.max(.06, HARPOON_CFG.pullSpeed * dt * 1.15));
						if (h.tVy < 0) h.tVy *= .3;
					}
					// the new horizontal spot may have a floor under it again
					const sup2 = this._supportUnder(target.x, target.z, bodyY + .3, target.radius * .8, .4);
					if (bodyY < sup2) bodyY = Math.min(sup2, bodyY + 7 * dt);
				}
			}
			// never pulled up through the underside of a ramp or platform
			const ceilY = this.level.ceilAtForY(target.x, target.z, supportY);
			const bodyH = 1.75 * ENEMY_SCALE[target.type].scale;
			if (bodyY + bodyH > ceilY) bodyY = Math.max(supportY, ceilY - bodyH);
			h.tY = bodyY;
			// while climbing back onto a ledge the body is briefly below it: draw it where it really is
			target.y = Math.min(supportY, bodyY);
			h.tLeap = bodyY - target.y;
			target.leapY = Math.max(0, h.tLeap);
			target.vx = h.tVx * .3;
			target.vz = h.tVz * .3;
			target.harpoonedT = HARPOON_CFG.stunDur;
			target.stagger = HARPOON_CFG.stunDur;
			target.parriedT = HARPOON_CFG.stunDur;
			target.stunned = true;
			const center = partWorldCenter(target, target.parts[h.targetPart].severed ? "torso" : h.targetPart);
			h.x = center.x;
			h.y = center.y;
			h.z = center.z;
			h.dx = -Math.cos(h.tAngle);
			h.dy = 0;
			h.dz = -Math.sin(h.tAngle);
			return;
		}
		h.reelSpin += dt * 32;
		if (h.thrown) this._dropThrown(h.x, h.y, h.z, -h.dx, 0, -h.dz);
		const rx = muzzleX - h.x;
		const ry = muzzleY - h.y;
		const rz = muzzleZ - h.z;
		const dist = Math.hypot(rx, ry, rz);
		const retractSpd = h.reelProp ? HARPOON_CFG.retractSpeed * .65 : HARPOON_CFG.retractSpeed;
		const step = retractSpd * dt;
		if (dist <= step + .35) {
			if (h.reelProp) this._collectReeledProp();
			h.phase = "idle";
			if (h.cooldown <= 0) this.bus.emit("harpoon:ready", { playerIndex: player.id });
		} else {
			h.x += rx / dist * step;
			h.y += ry / dist * step;
			h.z += rz / dist * step;
			if (h.reelProp) {
				const rp = h.reelProp;
				if (rp.removed) h.reelProp = null;
				else {
					rp.x = h.x;
					rp.y = h.y - (rp.kind === "barrel" ? .425 : .3);
					rp.z = h.z;
					rp.rot += dt * 9;
					rp.tilt = (rp.tilt || 0) + dt * 7;
				}
			}
		}
	}
	/** True when the harpooned enemy has been reeled all the way in. */
	_reeledIn() {
		const h = this.harpoon;
		const t = h.target;
		if (h.phase !== "pulling" || !t || h.tetherFor !== t) return false;
		return (h.tRope ?? h.tLen) <= t.radius + HARPOON_CFG.stopDist + .45 + .2;
	}
	/** Shoot a fully reeled-in enemy back out the way the player is looking. */
	_flingReeled() {
		const h = this.harpoon;
		const e = h.target;
		const f = this.player.forward();
		h.dx = f.x;
		h.dy = f.y;
		h.dz = f.z;
		const c = partWorldCenter(e, e.parts[h.targetPart].severed ? "torso" : h.targetPart);
		e.harpooned = false;
		h.target = null;
		h.tetherFor = null;
		h.reeling = false;
		h.phase = "retracting";
		this.slowMoEnemy = null;
		this._flingEnemy(e, {
			px: c.x,
			py: c.y,
			pz: c.z
		});
	}
	/** Nearest large-enemy head lying loose on the ground along the harpoon's path (or null). */
	_findGroundHead(ox, oy, oz, dx, dy, dz, maxT) {
		let best = null;
		let bestT = maxT;
		for (const g of this.gibs.bodies) {
			if (g.part !== "head" || g.kind !== "flesh" || !isBigEnemy(g.type)) continue;
			const px = g.x - ox;
			const py = g.y - oy;
			const pz = g.z - oz;
			const t = px * dx + py * dy + pz * dz;
			if (t < 0 || t > bestT) continue;
			const r = g.radius + .3;
			const cx = px - dx * t;
			const cy = py - dy * t;
			const cz = pz - dz * t;
			if (cx * cx + cy * cy + cz * cz > r * r) continue;
			best = g;
			bestT = t;
		}
		return best;
	}
	/** Nearest severed player/bot limb lying loose on the ground along the harpoon's path in Deathmatch. */
	_findGroundPlayerLimb(ox, oy, oz, dx, dy, dz, maxT) {
		let best = null;
		let bestT = maxT;
		for (const g of this.gibs.bodies) {
			if (g.type !== "player" || g.kind !== "flesh" || !PLAYER_LIMB_NAMES.includes(g.part)) continue;
			const px = g.x - ox;
			const py = g.y - oy;
			const pz = g.z - oz;
			const t = px * dx + py * dy + pz * dz;
			if (t < 0 || t > bestT) continue;
			const r = (g.radius || .24) + .36;
			const cx = px - dx * t;
			const cy = py - dy * t;
			const cz = pz - dz * t;
			if (cx * cx + cy * cy + cz * cz > r * r) continue;
			best = g;
			bestT = t;
		}
		return best;
	}
	/** Hook a loose severed player/bot limb off the ground and reel it onto the harpoon to launch again. */
	_grabGroundPlayerLimb(g) {
		const h = this.harpoon;
		const idx = this.gibs.bodies.indexOf(g);
		if (idx >= 0) this.gibs.bodies.splice(idx, 1);
		this.bus.emit("gib:remove", g.id);
		h.x = g.x;
		h.y = g.y;
		h.z = g.z;
		h.carry = {
			part: g.part,
			type: "player",
			seed: g.id * .31,
			dmg: .6
		};
		this.particles.blood(g.x, g.y, g.z, -h.dx * .4, .6, -h.dz * .4, 10, 3.4, 1.4);
		this.bus.emit("harpoon:hook", { x: h.x, y: h.y, z: h.z, playerIndex: this.player.id });
		this.bus.emit("hud:message", {
			text: "Limb snagged! Fire harpoon to launch!",
			time: 2.0,
			playerIndex: this.player.id
		});
		this.slowMoEnemy = null;
		h.phase = "retracting";
	}
	/** Where a stalactite is right now: its base (top) point and tip. */
	_stalEnds(st) {
		if (st.state === 4) return { bx: st.x, by: st.fy + st.len - .3, bz: st.z, tx: st.x, ty: st.fy - .3, tz: st.z };
		const top = st.top + (st.dy || 0);
		return { bx: st.x, by: top, bz: st.z, tx: st.x, ty: top - st.len, tz: st.z };
	}
	/** First stalactite (hanging or stuck in the floor) the harpoon's path touches within maxT. */
	_findStalactite(ox, oy, oz, dx, dy, dz, maxT) {
		const list = this.stalactites;
		if (!list || !list.length) return null;
		let best = null, bestT = maxT;
		for (const st of list) {
			if (st.state !== 0 && st.state !== 4) continue;
			if (Math.abs(st.x - ox) > maxT + 6 || Math.abs(st.z - oz) > maxT + 6) continue;
			const e = this._stalEnds(st);
			// closest approach between the shot and the spike's (vertical) axis
			const px = st.x - ox, pz = st.z - oz;
			const hl = Math.hypot(dx, dz);
			if (hl < 1e-4) continue;
			const t = (px * dx + pz * dz) / (hl * hl);
			if (t < 0 || t > bestT) continue;
			const cx = ox + dx * t - st.x, cz = oz + dz * t - st.z;
			const y = oy + dy * t;
			if (y < e.ty - .1 || y > e.by + .1) continue;
			// the spike gets thinner toward its tip
			const r = st.r * Math.max(.25, (y - e.ty) / st.len) + .22;
			if (cx * cx + cz * cz > r * r) continue;
			best = st;
			bestT = t;
		}
		return best;
	}
	/** Hook a stalactite: it breaks off (from the ceiling or out of the floor) and rides the harpoon back, ready to throw. */
	_grabStalactite(st) {
		const h = this.harpoon;
		const e = this._stalEnds(st);
		h.x = st.x;
		h.y = (e.by + e.ty) / 2;
		h.z = st.z;
		st.state = 5;
		h.carry = { part: "stalactite", type: "stalactite", stal: st.id, len: st.len, r: st.r, seed: st.id };
		this.particles.dust(st.x, e.by - .1, st.z, 0, -1, 0, 10);
		this.particles.dust(st.x, h.y, st.z, -h.dx, .3, -h.dz, 6);
		this.bus.emit("stalactite:crack", { x: st.x, y: e.by, z: st.z });
		this.slowMoEnemy = null;
		h.phase = "retracting";
	}
	/** A stalactite (falling, or thrown with the harpoon) runs an enemy through: dead, with the spike left in them. */
	_stalactiteImpale(st, e, hx, hy, hz, dx = 0, dz = 0, playerIndex = this.player?.id) {
		if (e.type === "satan") {
			e.parts.torso.hp -= HARPOON_CFG.throwDmg * 2;
			e.hurtFlash = .2;
			if (e.parts.torso.hp <= 0) this.killEnemy(e, "impaled", { x: dx, y: 0, z: dz });
			st.state = 3;
		} else {
			if (e.alive) this.killEnemy(e, "impaled", { x: dx, y: 0, z: dz });
			e.vx += dx * 6;
			e.vz += dz * 6;
			st.state = 6;
			st.attach = e;
			st.attachYaw = Math.atan2(dx, dz);
		}
		this.particles.blood(hx, hy, hz, dx * .5, .8, dz * .5, 26, 5, 2.2);
		this.particles.bloodMist(hx, hy, hz, 0, .8, 0, 5, 2, 1.4);
		this.bus.emit("enemy:splat", { x: hx, y: hy, z: hz, enemy: e });
		if (typeof playerIndex === "number") this.bus.emit("player:hitconfirm", { critical: true, playerIndex });
		this.addHitstop(.05);
	}
	/** Pick a loose head up off the ground with the harpoon: it is reeled back, ready to hurl. */
	_grabGroundHead(g) {
		const h = this.harpoon;
		const idx = this.gibs.bodies.indexOf(g);
		if (idx >= 0) this.gibs.bodies.splice(idx, 1);
		this.bus.emit("gib:remove", g.id);
		h.x = g.x;
		h.y = g.y;
		h.z = g.z;
		h.carry = {
			part: "head",
			type: g.type,
			// same texture seed + wear the head had while lying on the ground
			seed: g.id * .31,
			dmg: .55
		};
		this.particles.blood(g.x, g.y, g.z, -h.dx * .4, .6, -h.dz * .4, 8, 3.4, 1.4);
		this.slowMoEnemy = null;
		h.phase = "retracting";
	}
	/** Hook a crate or barrel with the harpoon and reel it back to the player for shotgun ammo. */
	_grabProp(prop, hit) {
		const h = this.harpoon;
		if (prop.held) {
			const e = prop.held;
			prop.held = null;
			if (e.thr && e.thr.prop === prop) {
				e.thr = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
			if (e.satanTask && e.satanTask.prop === prop) {
				e.satanTask.prop = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
		}
		if (prop.claimed) {
			const e = prop.claimed;
			prop.claimed = null;
			if (e.thr && e.thr.prop === prop) {
				e.thr = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
			if (e.satanTask && e.satanTask.prop === prop) {
				e.satanTask.prop = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
		}
		const b = this.props.boundsOf(prop);
		h.x = hit ? hit.px : b.cx;
		h.y = hit ? hit.py : b.cy;
		h.z = hit ? hit.pz : b.cz;
		prop.x = h.x;
		prop.y = h.y - (prop.kind === "barrel" ? .425 : .3);
		prop.z = h.z;
		prop.harpooned = true;
		prop.tilt = 0;
		h.reelProp = prop;
		this.particles.dust(h.x, h.y, h.z, -h.dx, .4, -h.dz, 5);
		this.particles.sparks(h.x, h.y, h.z, -h.dx, .35, -h.dz, 4);
		this.bus.emit("prop:grab", { x: h.x, y: h.y, z: h.z });
		this.bus.emit("player:hitconfirm", { critical: false, playerIndex: this.player.id });
		this.slowMoEnemy = null;
		h.phase = "retracting";
	}
	/** Award shotgun shells when the player breaks a crate or barrel by any method. */
	awardPropAmmo(midAir = false) {
		if (!this.player || !this.player.alive) return;
		const bonus = midAir ? 4 : 3;
		const gain = Math.min(PLAYER_CFG.maxShells - this.player.shells, bonus);
		if (gain > 0) {
			this.player.shells += gain;
			this.bus.emit("ammo:gain", { amount: gain, playerIndex: this.player.id });
			this.bus.emit("hud:message", { text: midAir ? `Mid-air catch! Shotgun shells +${gain}` : `Shotgun shells +${gain}`, time: 2.4, playerIndex: this.player.id });
		} else {
			this.bus.emit("hud:message", { text: midAir ? "Mid-air catch! Shells full" : "Shotgun shells full", time: 1.6, playerIndex: this.player.id });
		}
	}
	/** A harpooned crate or barrel reached the player: smash it open and award shotgun shells. */
	_collectReeledProp() {
		const h = this.harpoon;
		const prop = h.reelProp;
		h.reelProp = null;
		if (!prop || prop.removed) return;
		prop.harpooned = false;
		const fwd = this.player.forward();
		prop.x = this.player.x + fwd.x * .9;
		prop.y = this.player.eyeY - .45;
		prop.z = this.player.z + fwd.z * .9;
		this.props.breakProp(prop, { x: -fwd.x * .4, y: .45, z: -fwd.z * .4 }, true);
	}
	/** Slamming / dropping an enemy with the harpoon heals the player a little (less than an assassination). */
	_harpoonImpactHeal() {
		const player = this.player;
		if (!player.alive) return;
		// one heal per impact, even if a single slam hits several things at once
		if (this._lastImpactHealAt !== undefined && Math.abs(this.time - this._lastImpactHealAt) < .3) return;
		this._lastImpactHealAt = this.time;
		const healed = Math.min(PLAYER_CFG.maxHealth, player.health + PLAYER_CFG.harpoonImpactHeal) - player.health;
		if (healed <= 0) return;
		player.health += healed;
		this.bus.emit("hud:message", {
			text: "+" + Math.round(healed) + " health",
			time: 1.2,
			playerIndex: player.id
		});
	}
	/** A thrown limb/head struck an enemy: injure them, then the harpoon returns empty. */
	_throwHit(enemy, hit) {
		const h = this.harpoon;
		const thrown = h.thrown;
		if (thrown && thrown.part === "stalactite") {
			// a hurled stalactite runs the enemy through point first and carries them across the room
			// until it buries itself in the first wall / ceiling / floor, leaving them pinned there
			const st = this.stalactites.find((q) => q.id === thrown.stal);
			h.thrown = null;
			if (st) {
				if (enemy.type === "satan") this._stalactiteImpale(st, enemy, hit.px, hit.py, hit.pz, h.dx, h.dz, this.player.id);
				else {
					// near-level throws carry the body straight across the room; steep ones (up at the ceiling) keep their angle
					const ddy = Math.abs(h.dy) < .35 ? 0 : h.dy;
					const L = Math.hypot(h.dx, ddy, h.dz) || 1;
					Object.assign(st, { state: 7, px: hit.px, py: hit.py, pz: hit.pz, dx: h.dx / L, dy: ddy / L, dz: h.dz / L, flown: 0, attach: enemy });
					if (enemy.alive) this.killEnemy(enemy, "impaled", { x: h.dx, y: 0, z: h.dz });
					enemy.pinned = st;
					enemy.harpooned = false;
					enemy.flung = false;
					this.particles.blood(hit.px, hit.py, hit.pz, h.dx * .6, .6, h.dz * .6, 26, 5, 2.2);
					this.bus.emit("enemy:splat", { x: hit.px, y: hit.py, z: hit.pz, enemy });
					this.bus.emit("player:hitconfirm", { critical: true, playerIndex: this.player.id });
					this.addHitstop(.05);
				}
			}
			this.slowMoEnemy = null;
			h.phase = "retracting";
			return;
		}
		const dir = {
			x: h.dx,
			y: .25,
			z: h.dz
		};
		for (const out of applyPartDamage(enemy, hit.part, HARPOON_CFG.throwDmg)) {
			if (out.kind === "armorBreak") this.breakArmor(enemy, out.part, dir);
			else if (out.kind === "sever") this.severPart(enemy, out.part, dir);
			else if (out.kind === "die") this.killEnemy(enemy, out.cause, dir);
			else if (out.kind === "gib") this.gibEnemy(enemy, dir);
		}
		if (enemy.wounds.length < 24 && !enemy.parts[hit.part].severed) {
			const wound = { part: hit.part, lx: hit.lx, ly: hit.ly, lz: hit.lz, size: .075, kind: "puncture" };
			enemy.wounds.push(wound);
			this.bus.emit("enemy:wound", { enemy, wound });
		}
		enemy.alert = true;
		enemy.targetPlayerId = typeof this.player?.id === "number" ? this.player.id : 0;
		enemy.flinch = .35;
		enemy.hurtFlash = .2;
		enemy.stagger = Math.max(enemy.stagger || 0, .45);
		this.particles.blood(hit.px, hit.py, hit.pz, h.dx * .4, .6, h.dz * .4, 16, 5, 2);
		this.addHitstop(.03);
		this.bus.emit("player:hitconfirm", { critical: true, playerIndex: this.player.id });
		this._dropThrown(hit.px, hit.py, hit.pz, -h.dx, 0, -h.dz, thrown);
		this.slowMoEnemy = null;
		h.phase = "retracting";
	}
	/** A harpoon-launched limb (or stalactite) struck a player/bot in Deathmatch. */
	_throwHitPlayer(victim, hit) {
		const h = this.harpoon;
		const player = this.player;
		const thrown = h.thrown;
		const isStal = thrown && thrown.part === "stalactite";
		const dmg = isStal ? 60 : (HARPOON_CFG.dmThrowDmg || HARPOON_CFG.throwDmg || 42);
		const dir = { x: h.dx, y: h.dy, z: h.dz };
		this._hitPlayerPvp(player, victim, hit, dir, dmg, "harpoon_throw");
		victim.vx += h.dx * 8.5;
		victim.vz += h.dz * 8.5;
		victim.vy = Math.max(victim.vy, 3.0);
		this.particles.blood(hit.px, hit.py, hit.pz, h.dx * .45, .7, h.dz * .45, 18, 5.2, 2.1);
		this.particles.bloodMist(hit.px, hit.py, hit.pz, h.dx * .3, .5, h.dz * .3, 4, 2.4, 1.3);
		this.addHitstop(.035);
		this.bus.emit("harpoon:hook", { x: hit.px, y: hit.py, z: hit.pz, playerIndex: player.id });
		this.bus.emit("player:hitconfirm", { critical: true, playerIndex: player.id });
		this._dropThrown(hit.px, hit.py, hit.pz, -h.dx, .25, -h.dz, thrown);
		this.slowMoEnemy = null;
		h.phase = "retracting";
		const cd = HARPOON_CFG.dmHarpoonCooldown || .55;
		h.cooldown = cd;
		h.cooldownMax = cd;
	}
	/** The thrown part is spent: let it fall as an ordinary gib at this spot. */
	_dropThrown(x, y, z, nx, ny, nz, thrown = this.harpoon.thrown) {
		const h = this.harpoon;
		if (!thrown) return;
		h.thrown = null;
		if (thrown.part === "stalactite") {
			// a thrown stalactite that hit a wall (or flew its full range) drops and sticks in the floor below
			const st = this.stalactites.find((q) => q.id === thrown.stal);
			if (st) {
				st.x = x + nx * .3;
				st.z = z + nz * .3;
				st.top = y + st.len * .5;
				st.dy = 0;
				st.vy = 0;
				st.triggeredBy = this.player ? this.player.id : null;
				st.state = 2;
			}
			return;
		}
		if (thrown.type === "player") {
			this.gibs.spawn({
				kind: "flesh",
				part: thrown.part,
				type: "player",
				x: x + nx * .15,
				y: y + ny * .15,
				z: z + nz * .15,
				vx: nx * 3.2 + this.rng.range(-1.8, 1.8),
				vy: 2.2 + this.rng.range(0, 2),
				vz: nz * 3.2 + this.rng.range(-1.8, 1.8),
				size: .26,
				radius: .24
			});
			return;
		}
		const box = getSkeleton(thrown.type)[thrown.part];
		const scale = ENEMY_SCALE[thrown.type].scale;
		this.gibs.spawn({
			part: thrown.part,
			type: thrown.type,
			x: x + nx * .15,
			y: y + ny * .15,
			z: z + nz * .15,
			vx: nx * 2 + this.rng.range(-1.5, 1.5),
			vy: 2 + this.rng.range(0, 2),
			vz: nz * 2 + this.rng.range(-1.5, 1.5),
			radius: Math.max(.13, box.h[0] * scale * 1.4)
		});
	}
	_releaseTether() {
		const h = this.harpoon;
		const e = h.target;
		h.target = null;
		h.tetherFor = null;
		h.phase = "retracting";
		this.slowMoEnemy = null;
		if (!e || !e.alive || e.gibbed) return;
		const total = e.y + (e.leapY || 0);
		const support = this.level.floorAtForY(e.x, e.z, total, .35);
		e.harpooned = false;
		e.stunned = true;
		e.attackKind = null;
		e.charging = false;
		if (total - support > .6) {
			const sp = Math.hypot(h.tVx || 0, h.tVz || 0);
			const k = sp > 30 ? 30 / sp : 1;
			e.flung = true;
			e.flungT = 0;
			e.flungVy = 0;
			e.flungRoll = 0;
			e.flungPitchRate = 6 + this.rng.range(-1.5, 2.5);
			e.vx = (h.tVx || 0) * k;
			e.vz = (h.tVz || 0) * k;
			e.dropRelease = true;
			e.dropFrom = total;
			e.alert = true;
			e.targetPlayerId = typeof this.player?.id === "number" ? this.player.id : 0;
			e.stagger = 2.6;
			e.parriedT = 2.6;
			e.harpoonedT = 0;
			e.hurtFlash = .12;
		} else {
			e.vx = 0;
			e.vz = 0;
			e.harpoonedT = HARPOON_CFG.stunDur;
			e.stagger = HARPOON_CFG.stunDur;
			e.parriedT = HARPOON_CFG.stunDur;
		}
	}
	_dropDamage(enemy, fallH) {
		this._harpoonImpactHeal();
		enemy.flung = false;
		enemy.flungVy = 0;
		enemy.flungRoll = 0;
		enemy.pitch = 0;
		enemy.dropRelease = false;
		const dmg = 14 + fallH * 18;
		enemy.parts.torso.hp -= dmg;
		if (enemy.parts.torso.hp <= 0) {
			this._splatEnemy(enemy, "floor", 0, 1, 0, Math.max(14, fallH * 4));
			return;
		}
		enemy.vx = 0;
		enemy.vz = 0;
		enemy.stunned = true;
		enemy.stagger = 2.4;
		enemy.parriedT = 2.4;
		enemy.harpoonedT = 2.4;
		enemy.hurtFlash = .25;
		enemy.flinch = .35;
		this.particles.blood(enemy.x, enemy.y + .6, enemy.z, 0, .6, 0, 14, 3.4, 1.8);
		this.particles.dust(enemy.x, enemy.y + .2, enemy.z, 0, 1, 0, 6);
		this.addBloodPool(enemy.x, enemy.y, enemy.z, .9);
		this.addHitstop(.03);
		this.bus.emit("enemy:pain", enemy);
	}
	_flingEnemy(enemy, hit) {
		const h = this.harpoon;
		const player = this.player;
		// launch along the full aim direction: straight up, straight down, or anything in between
		const aim = Math.hypot(h.dx, h.dy, h.dz) || 1;
		const ax = h.dx / aim, ay = h.dy / aim, az = h.dz / aim;
		const massScale = enemy.type === "fiend" || enemy.type === "juggernaut" ? .76 : 1;
		const speed = HARPOON_CFG.flingHorizSpeed * massScale;
		const fx = ax + player.vx * .045 / speed * 22, fz = az + player.vz * .045 / speed * 22;
		const horizSpeed = speed;
		// a little natural arc when thrown level; none when thrown straight up or down
		const upVy = ay * speed + HARPOON_CFG.flingUpVy * .4 * (1 - Math.abs(ay)) * massScale + Math.max(0, player.vy * .35);
		enemy.flung = true;
		enemy.flungT = 0;
		enemy.flungVy = upVy;
		enemy.flungRoll = 0;
		enemy.flungPitchRate = 9.5 + this.rng.range(-2.2, 2.8);
		enemy.vx = fx * horizSpeed;
		enemy.vz = fz * horizSpeed;
		enemy.leapY = Math.max(enemy.leapY || 0, .35);
		enemy.alert = true;
		enemy.harpooned = false;
		enemy.stunned = true;
		enemy.stagger = 2.6;
		enemy.parriedT = 2.6;
		enemy.attackKind = null;
		enemy.charging = false;
		enemy.flinch = .3;
		enemy.hurtFlash = .22;
		enemy.parts.torso.hp = Math.max(1, enemy.parts.torso.hp - HARPOON_CFG.unawareDmg);
		this.particles.blood(hit.px, hit.py, hit.pz, fx * .5, .85, fz * .5, 18, 6.2, 2.2);
		this.particles.bloodMist(hit.px, hit.py, hit.pz, fx * .3, .5, fz * .3, 8, 2.8, 1.5);
		this.particles.sparks(hit.px, hit.py, hit.pz, -h.dx, .4, -h.dz, 10);
		this.addHitstop(.024);
		this.bus.emit("player:hitconfirm", { critical: true, playerIndex: player.id });
		this.bus.emit("harpoon:hook", {
			enemy,
			x: hit.px,
			y: hit.py,
			z: hit.pz,
			playerIndex: player.id
		});
		this.bus.emit("harpoon:fling", {
			enemy,
			x: hit.px,
			y: hit.py,
			z: hit.pz,
			vx: enemy.vx,
			vy: upVy,
			vz: enemy.vz,
			playerIndex: player.id
		});
	}
	_updateFlungEnemy(enemy, dt) {
		const prevT = enemy.flungT ?? 0;
		enemy.flungT = prevT + dt;
		enemy.pitch += (enemy.flungPitchRate ?? 10) * dt;
		enemy.yaw += 7.2 * dt;
		enemy.flungRoll = (enemy.flungRoll ?? 0) + 8.8 * dt;
		const vy = (enemy.flungVy ?? 0) - 24 * .92 * dt;
		enemy.flungVy = vy;
		const totalY = enemy.y + (enemy.leapY || 0);
		const stepX = enemy.vx * dt;
		const stepZ = enemy.vz * dt;
		const stepY = vy * dt;
		const speed3d = Math.hypot(enemy.vx, vy, enemy.vz);
		if (Math.floor(enemy.flungT * 24) !== Math.floor(prevT * 24)) this.particles.blood(enemy.x, totalY + 1, enemy.z, -enemy.vx * .08, .3, -enemy.vz * .08, 3, 2.8, 1.2);
		const horizStep = Math.hypot(stepX, stepZ);
		if (horizStep > 1e-4) {
			const hdx = stepX / horizStep;
			const hdz = stepZ / horizStep;
			// test at knee, chest and head height so platform sides / overhangs stop the body too
			let rayHit = null;
			const reach = Math.max(enemy.radius + .22, 1.15 * ENEMY_SCALE[enemy.type].scale);
			for (const oy of [.5, 1.3, 1.95]) {
				const r = this.physics.raycast(enemy.x, totalY + oy, enemy.z, hdx, 0, hdz, horizStep + reach);
				if (r && r.kind === "wall" && (!rayHit || r.t < rayHit.t)) rayHit = r;
			}
			if (rayHit) {
				enemy.x = rayHit.x + rayHit.nx * Math.max(enemy.radius + .05, reach - .1);
				enemy.z = rayHit.z + rayHit.nz * Math.max(enemy.radius + .05, reach - .1);
				this._splatEnemy(enemy, "wall", rayHit.nx, 0, rayHit.nz, speed3d);
				return;
			}
			const blocker = enemyBlockerAt(this.enemies, enemy, enemy.x + stepX, enemy.z + stepZ, enemy.y, enemy.radius);
			if (blocker) {
				const bx = enemy.x - blocker.x;
				const bz = enemy.z - blocker.z;
				const bl = Math.hypot(bx, bz) || 1;
				this._enemyCollide(enemy, blocker, speed3d);
				this._splatEnemy(enemy, "wall", bx / bl, 0, bz / bl, speed3d);
				return;
			}
			const next = this.physics.moveCircle(enemy.x, enemy.z, stepX, stepZ, enemy.radius, totalY, .35, false);
			const moved = Math.hypot(next.x - enemy.x, next.z - enemy.z);
			enemy.x = next.x;
			enemy.z = next.z;
			if (moved < horizStep * .45 && speed3d >= HARPOON_CFG.splatMinSpeed) {
				this._splatEnemy(enemy, "wall", -hdx, 0, -hdz, speed3d);
				return;
			}
		}
		const nextTotalY = totalY + stepY;
		const ceilY = this.level.ceilAtForY(enemy.x, enemy.z, totalY);
		if (nextTotalY + 2 >= ceilY && vy > 0) {
			enemy.leapY = Math.max(0, ceilY - 2 - enemy.y);
			this._splatEnemy(enemy, "wall", 0, -1, 0, speed3d);
			return;
		}
		const supportY = this._supportUnder(enemy.x, enemy.z, totalY, enemy.radius * .8, .35);
		if (nextTotalY <= supportY && enemy.flungT > .1) {
			enemy.y = supportY;
			enemy.leapY = 0;
			if (enemy.dropRelease) {
				const fallH = Math.max(0, (enemy.dropFrom ?? supportY) - supportY);
				if (fallH < HARPOON_CFG.dropSplatHeight) {
					this._dropDamage(enemy, fallH);
					return;
				}
			}
			this._splatEnemy(enemy, "floor", 0, 1, 0, Math.max(speed3d, Math.abs(vy) * 1.25));
			return;
		}
		enemy.y = supportY;
		enemy.leapY = Math.max(.05, nextTotalY - supportY);
		if (enemy.flungT > 3.2) this._splatEnemy(enemy, "floor", 0, 1, 0, Math.max(speed3d, 16));
	}
	_splatEnemy(enemy, surface, nx, ny, nz, speed) {
		this._harpoonImpactHeal();
		enemy.flung = false;
		enemy.flungVy = 0;
		enemy.flungRoll = 0;
		const splatDmg = speed >= HARPOON_CFG.splatMinSpeed || surface === "floor" ? 72 + speed * 4.2 : 10 + speed * 3.2;
		const lethal = enemy._forceSplat || enemy.parts.torso.hp - splatDmg <= 0;
		enemy._forceSplat = false;
		if (!lethal) return this._bumpEnemy(enemy, surface, nx, ny, nz, splatDmg);
		const ex = enemy.x;
		const ey = enemy.y + (enemy.leapY || 0);
		const ez = enemy.z;
		const scale = ENEMY_SCALE[enemy.type].scale;
		if (surface === "wall" && (Math.abs(nx) > .1 || Math.abs(nz) > .1)) for (let i = 0; i < 4; i++) this._wallDecal(ex, ey + .9 + this.rng.range(-.55, .65), ez, nx, nz, this.rng.range(1.6, 2.9) * scale, .45);
		const groundY = this.level.floorAtForY(ex, ez, ey + .1, .6);
		if (ey - groundY < 1.2) for (let i = 0; i < 6; i++) this._floorDecal(ex + this.rng.range(-1.8, 1.8), ez + this.rng.range(-1.8, 1.8), groundY, this.rng.range(1.3, 2.6) * scale);
		this.particles.blood(ex, ey + 1, ez, nx * .7, .75, nz * .7, 52, 7.6, 4.2);
		this.particles.bloodMist(ex, ey + 1, ez, nx * .4, .45, nz * .4, 22, 3.4, 2.6);
		this.particles.bloodClots(ex, ey + .95, ez, nx * .65, .85, nz * .65, 16, 6.2, 3.2);
		this.particles.dust(ex, ey + .8, ez, nx, ny, nz, 8);
		if (enemy.type === "knight") {
			for (const part of PART_NAMES) if (!enemy.parts[part].armorBroken && enemy.parts[part].armor > 0) {
				enemy.parts[part].armor = 0;
				enemy.parts[part].armorBroken = true;
				this.breakArmor(enemy, part, {
					x: nx,
					y: .45,
					z: nz
				});
			}
		}
		this.addHitstop(.045);
		this.addBloodPool(ex, groundY, ez, 2.4 * scale);
		this.bus.emit("enemy:splat", {
			enemy,
			surface,
			x: ex,
			y: ey + 1,
			z: ez,
			nx,
			ny,
			nz,
			speed
		});
		enemy.parts.torso.hp -= splatDmg;
		this.gibEnemy(enemy, {
			x: nx * .9,
			y: .35,
			z: nz * .9
		});
	}
	/** Blood on a wall: only if a real wall is right behind the impact (never in mid-air). */
	_wallDecal(ex, ey, ez, nx, nz, size, spread) {
		const j = spread ? this.rng.range(-spread, spread) : 0;
		const ox = ex - nz * j;
		const oz = ez + nx * j;
		const r = this.physics.raycast(ox, ey, oz, -nx, 0, -nz, 2.6);
		if (!r || r.kind !== "wall") return;
		this.bus.emit("blood:wallsplat", { x: r.x, y: ey, z: r.z, nx: r.nx, nz: r.nz, size });
	}
	/** Blood on a floor: only where there is solid floor at about the enemy's own level. */
	_floorDecal(x, z, refY, size) {
		const onRoof = this.level.isOnRoofAt && this.level.isOnRoofAt(x, z, refY + .1);
		if (!onRoof && (this.level.isSolidAt(x, z) || this.level.isPitAt(x, z))) return;
		const fy = this.level.floorAtForY(x, z, refY + .1, .6);
		if (Math.abs(fy - refY) > .9) return;
		this.bus.emit("blood:splat", { x, y: fy, z, size });
	}
	_bumpEnemy(enemy, surface, nx, ny, nz, dmg) {
		const ex = enemy.x;
		const ey = enemy.y + (enemy.leapY || 0);
		const ez = enemy.z;
		const scale = ENEMY_SCALE[enemy.type].scale;
		enemy.parts.torso.hp -= dmg;
		if (surface === "wall" && (Math.abs(nx) > .1 || Math.abs(nz) > .1)) this._wallDecal(ex, ey + 1 + this.rng.range(-.4, .5), ez, nx, nz, this.rng.range(1.2, 2) * scale, 0);
		this.particles.blood(ex, ey + 1, ez, nx * .7, .6, nz * .7, 26, 6.4, 3.4);
		this.particles.dust(ex, ey + .8, ez, nx, ny, nz, 6);
		this.addHitstop(.05);
		this.bus.emit("enemy:splat", {
			enemy,
			surface,
			x: ex,
			y: ey + 1,
			z: ez,
			nx,
			ny,
			nz,
			speed: 8
		});
		enemy.vx = nx * 4.5;
		enemy.vz = nz * 4.5;
		enemy.leapVy = 2;
		enemy.stagger = 1.6;
		enemy.parriedT = 2.2;
		enemy.stunned = true;
		enemy.hurtFlash = .28;
		this.bus.emit("enemy:pain", enemy);
		if (surface === "wall") {
			enemy.y = this.level.floorAtForY(enemy.x, enemy.z, ey, .35);
			enemy.leapY = Math.max(0, ey - enemy.y);
		} else if (surface === "floor") enemy.leapY = 0;
	}
	/** A swung/flung enemy hits another one: both die, unless either is a large enemy (then the big one is only hurt). */
	_enemyCollide(a, b, speed) {
		if (!b.alive) return;
		this._harpoonImpactHeal();
		const big = (e) => isBigEnemy(e.type);
		const dir = { x: b.x - a.x, y: .35, z: b.z - a.z };
		if (!big(a) && !big(b)) {
			b.parts.torso.hp = 0;
			this.addBloodPool(b.x, this.level.floorAtForY(b.x, b.z, b.y + (b.leapY || 0) + .1, .6), b.z, 1.9);
			this.gibEnemy(b, dir);
			a.parts.torso.hp = 0;
			a._forceSplat = true;
			return;
		}
		b.parts.torso.hp -= 6 + speed * 2.2;
		b.stagger = Math.max(b.stagger || 0, .8);
		b.hurtFlash = .22;
		this.bus.emit("enemy:pain", b);
		if (b.parts.torso.hp <= 0) this.gibEnemy(b, dir);
	}
	fireShotgun() {
		const player = this.player;
		if (!player.canUseShotgun) return;
		const cfg = SHOTGUN_CFG;
		const fwd = player.forward();
		const rightX = Math.cos(player.yaw);
		const rightZ = -Math.sin(player.yaw);
		const upX = -rightZ * fwd.y;
		const upY = rightZ * fwd.x - rightX * fwd.z;
		const upZ = rightX * fwd.y;
		const ox = player.x;
		const oy = player.eyeY;
		const oz = player.z;
		const rng = this.rng;
		this.bus.emit("weapon:fire", {
			x: ox + fwd.x * .8,
			y: oy - .15 + fwd.y * .8,
			z: oz + fwd.z * .8,
			dx: fwd.x,
			dy: fwd.y,
			dz: fwd.z,
			playerIndex: player.id
		});
		this.bus.emit("player:shot", {
			x: player.x,
			z: player.z,
			playerIndex: player.id
		});
		player.kickPitch += cfg.kick;
		player.vx -= fwd.x * 1.2;
		player.vz -= fwd.z * 1.2;
		let hitAnyFlesh = false;
		let criticalHit = false;
		const botSpreadMul = player.isBot ? 1.52 : 1;
		for (let p = 0; p < cfg.pellets; p++) {
			const sx = (rng.float() + rng.float() - 1) * cfg.spreadX * 1.6 * botSpreadMul;
			const sy = (rng.float() + rng.float() - 1) * cfg.spreadY * 1.6 * botSpreadMul;
			let dx = fwd.x + rightX * sx + upX * sy;
			let dy = fwd.y + upY * sy;
			let dz = fwd.z + rightZ * sx + upZ * sy;
			const len = Math.hypot(dx, dy, dz);
			dx /= len;
			dy /= len;
			dz /= len;
			const worldHit = this.physics.raycast(ox, oy, oz, dx, dy, dz, cfg.range);
			const maxT = worldHit ? worldHit.t : cfg.range;
			let bestHit = null;
			let bestEnemy = null;
			let bestPlHit = null;
			let bestPl = null;
			if (this.deathmatch) {
				for (const other of this.players) {
					if (other === player || !other.alive) continue;
					if (Math.hypot(other.x - ox, other.z - oz) > maxT + 2.8) continue;
					const pHit = raycastPlayerParts(other, ox, oy, oz, dx, dy, dz, maxT);
					if (pHit && (!bestPlHit || pHit.t < bestPlHit.t)) {
						bestPlHit = pHit;
						bestPl = other;
					}
				}
			}
			for (const enemy of this.enemies) {
				if (enemy.gibbed || Math.hypot(enemy.x - ox, enemy.z - oz) > maxT + 3.5) continue;
				const hit = raycastEnemyParts(enemy, ox, oy, oz, dx, dy, dz, maxT, true);
				if (hit && (!bestHit || hit.t < bestHit.t)) {
					bestHit = hit;
					bestEnemy = enemy;
				}
			}
			const nearestFleshT = Math.min(bestHit ? bestHit.t : maxT, bestPlHit ? bestPlHit.t : maxT);
			const propHit = this.props.raycast(ox, oy, oz, dx, dy, dz, nearestFleshT, .04);
			if (propHit && propHit.t < nearestFleshT) {
				const dist = propHit.t;
				const falloff = dist <= cfg.nearDist ? 0 : dist >= cfg.farDist ? 1 : (dist - cfg.nearDist) / (cfg.farDist - cfg.nearDist);
				const dmg = cfg.dmgNear + (cfg.dmgFar - cfg.dmgNear) * falloff;
				const broke = this.props.damage(propHit.prop, dmg, { x: dx, y: dy, z: dz }, propHit, true);
				if (!broke && rng.float() < .5) this.particles.sparks(propHit.px, propHit.py, propHit.pz, propHit.nx, propHit.ny, propHit.nz, 2);
			} else if (bestPlHit && bestPl && (!bestHit || bestPlHit.t <= bestHit.t)) {
				hitAnyFlesh = true;
				const dist = bestPlHit.t;
				const falloff = dist <= cfg.nearDist ? 0 : dist >= cfg.farDist ? 1 : (dist - cfg.nearDist) / (cfg.farDist - cfg.nearDist);
				const dmg = (cfg.dmgNear + (cfg.dmgFar - cfg.dmgNear) * falloff) * .66;
				if (this._hitPlayerPvp(player, bestPl, bestPlHit, { x: dx, y: dy, z: dz }, dmg, "shotgun")) criticalHit = true;
			} else if (bestHit && bestEnemy) {
				hitAnyFlesh = true;
				const dist = bestHit.t;
				const falloff = dist <= cfg.nearDist ? 0 : dist >= cfg.farDist ? 1 : (dist - cfg.nearDist) / (cfg.farDist - cfg.nearDist);
				const dmg = cfg.dmgNear + (cfg.dmgFar - cfg.dmgNear) * falloff;
				if (this._hitEnemy(bestEnemy, bestHit, {
					x: dx,
					y: dy,
					z: dz
				}, dmg)) criticalHit = true;
			} else if (worldHit) {
				this.bus.emit("pellet:wall", {
					x: worldHit.x,
					y: worldHit.y,
					z: worldHit.z,
					nx: worldHit.nx,
					ny: worldHit.ny,
					nz: worldHit.nz,
					kind: worldHit.kind
				});
				this.particles.dust(worldHit.x, worldHit.y, worldHit.z, worldHit.nx, worldHit.ny, worldHit.nz, 1);
				if (rng.float() < .5) this.particles.sparks(worldHit.x, worldHit.y, worldHit.z, worldHit.nx, worldHit.ny, worldHit.nz, 2);
			}
		}
		if (hitAnyFlesh) this.bus.emit("player:hitconfirm", { critical: criticalHit, playerIndex: player.id });
	}
	_hitPlayerPvp(attacker, victim, hit, dir, dmg, weaponKind = "shotgun", opts = null) {
		if (!victim || !victim.alive || this.state !== "playing") return false;
		const part = hit.part || "torso";
		let isCrit = false;
		let bodyDmg = dmg;
		this.particles.blood(hit.px, hit.py, hit.pz, (hit.nx || 0) * .6 - dir.x * .25, (hit.ny || 0) * .5 + .35, (hit.nz || 0) * .6 - dir.z * .25, 3 + Math.floor(dmg / 3), 4.6, 1.8);
		this.particles.bloodMist(hit.px, hit.py, hit.pz, -dir.x * .35, .28, -dir.z * .35, 2, 2.2, 1.1);
		if (dmg >= 6) this.particles.bloodClots(hit.px, hit.py, hit.pz, dir.x * .5, .6, dir.z * .5, 2, 4.0, 1.6);
		if (part === "head") {
			// Headshots deal critical damage, but head is NEVER severed in Deathmatch.
			bodyDmg = dmg * 1.45;
			isCrit = true;
		} else if (victim.limbs && victim.limbs[part] && !victim.limbs[part].severed) {
			const limbMult = weaponKind === "sword" ? 1.45 : weaponKind === "harpoon" || weaponKind === "harpoon_throw" ? 1.4 : 1.35;
			victim.limbs[part].hp = Math.max(0, victim.limbs[part].hp - dmg * limbMult);
			bodyDmg = dmg * .85;
			if (victim.limbs[part].hp <= 0) {
				this._severPlayerLimb(victim, part, attacker, hit, dir, opts);
				isCrit = true;
				bodyDmg += 8;
			}
		}
		const knock = weaponKind === "sword" ? 5.5 : weaponKind === "harpoon_throw" ? 4.5 : weaponKind === "harpoon" ? 2.5 : .42;
		this.hurtPlayer(bodyDmg, attacker ? attacker.x : hit.px, attacker ? attacker.z : hit.pz, knock, attacker, weaponKind, victim);
		return isCrit;
	}
	_severPlayerLimb(victim, part, attacker, hit, dir, opts = null) {
		if (!PLAYER_LIMB_NAMES.includes(part)) return;
		const limb = victim.limbs?.[part];
		if (!limb || limb.severed) return;
		limb.severed = true;
		limb.hp = 0;
		if (attacker && attacker !== victim) attacker.limbsSevered = (attacker.limbsSevered || 0) + 1;
		// Disable weapons or flight tied to the severed limb immediately
		if (part === "armR") {
			this._withPlayer(victim, () => {
				this.harpoon.carry = null;
				this.releaseHarpoon();
			});
			const wp = this.allWeapons[victim.id];
			if (wp) {
				wp.phase = "ready";
				wp.t = 0;
			}
		} else if (part === "armL") {
			const sw = this.allSwords[victim.id];
			if (sw) sw.t = -1;
		}
		if (victim.isCrawling) victim.wingFlying = false;
		const px = hit?.px ?? victim.x;
		const py = hit?.py ?? (victim.y + 1);
		const pz = hit?.pz ?? victim.z;
		const dx = dir?.x ?? 0;
		const dz = dir?.z ?? 0;
		const skipGib = !!opts?.skipGib;
		this.particles.blood(px, py, pz, -dx * .4, .8, -dz * .4, 24, 5.6, 2.3);
		this.particles.bloodClots(px, py, pz, dx * .5, .9, dz * .5, 6, 4.8, 1.9);
		const floorY = this.level.floorAtForY(px, pz, victim.y + .4, PLAYER_CFG.stepHeight);
		this.bus.emit("blood:splat", { x: px, y: floorY, z: pz, size: .95 });
		if (!skipGib) {
			this.gibs.spawn({
				kind: "flesh",
				part,
				type: "player",
				x: px,
				y: py,
				z: pz,
				vx: dx * 4.5 + (this.rng.float() - .5) * 3.4,
				vy: 2.8 + this.rng.float() * 2.2,
				vz: dz * 4.5 + (this.rng.float() - .5) * 3.4,
				size: .26,
				radius: .24
			});
		}
		this.bus.emit("player:sever", {
			playerIndex: victim.id,
			attackerIndex: attacker ? attacker.id : -1,
			part,
			x: px,
			y: py,
			z: pz,
			caught: skipGib
		});
		let victimMsg = "";
		if (part === "armL") victimMsg = "LEFT ARM SEVERED! Sword lost!";
		else if (part === "armR") victimMsg = "RIGHT ARM SEVERED! Shotgun lost!";
		else if (victim.isCrawling) victimMsg = "BOTH LEGS SEVERED! Crawling!";
		else victimMsg = "LEG SEVERED! Movement slowed!";
		this.bus.emit("hud:message", { text: victimMsg, time: 3.2, playerIndex: victim.id });
		if (attacker && attacker !== victim && !skipGib) {
			const label = part === "armL" ? "left arm" : part === "armR" ? "right arm" : "leg";
			this.bus.emit("hud:message", {
				text: "Severed " + this._playerLabel(victim) + "'s " + label + "!",
				time: 2.4,
				playerIndex: attacker.id
			});
		}
	}
	_finishDeathmatch(reason = "kills") {
		if (!this.deathmatch || this.dmMatchOver) return;
		this.dmMatchOver = true;
		this.dmStandings = this.getDeathmatchStandings();
		const leader = this.dmStandings[0] || null;
		const runnerUp = this.dmStandings[1] || null;
		const tied = leader && runnerUp && leader.kills === runnerUp.kills && leader.deaths === runnerUp.deaths;
		this.dmWinner = leader && !tied ? leader.id : (leader ? leader.id : -1);
		this.state = "won";
		this.bus.emit("dm:gameover", {
			winner: this.dmWinner,
			standings: this.dmStandings,
			duration: Math.round(this.dmTimer * 10) / 10,
			reason,
			killLimit: this.dmKillLimit
		});
		this.bus.emit("game:won");
	}
	_checkDeathmatchWin() {
		if (!this.deathmatch || this.state !== "playing" || this.dmMatchOver) return;
		const active = this.players;
		const remaining = active.filter((p) => !p.disconnected);
		if (active.length <= 1) {
			if (active.every((p) => !p.alive)) {
				const pl = active[0] || this.player;
				this.state = "dead";
				this.bus.emit("player:die", { playerIndex: pl?.id ?? 0, x: pl?.x ?? 0, y: pl?.y ?? 0, z: pl?.z ?? 0 });
			}
			return;
		}
		if (remaining.length <= 1) {
			this._finishDeathmatch("forfeit");
			return;
		}
		for (let i = 0; i < active.length; i++) {
			if ((active[i].kills || 0) >= this.dmKillLimit) {
				this._finishDeathmatch("kills");
				return;
			}
		}
		if (this.dmTimer >= this.dmMatchDuration) {
			this._finishDeathmatch("time");
		}
	}
	handlePlayerDisconnect(slot) {
		if (!this.deathmatch || this.state !== "playing") return;
		if (!this.activeSlots.includes(slot)) return;
		const pl = this.allPlayers[slot];
		if (pl) {
			pl.disconnected = true;
			pl.health = 0;
			pl.alive = false;
			pl.respawnT = 0;
			pl.burnT = 0;
			pl.wingFlying = false;
			pl.eliminatedAt = this.dmTimer;
			this.bus.emit("player:eliminated", {
				playerIndex: slot,
				killerIndex: -1,
				disconnected: true,
				aliveCount: this.players.filter((p) => p.alive).length
			});
			this.bus.emit("hud:message", { text: this._playerLabel(pl) + " left the match!", time: 3 });
			this.dmStandings = this.getDeathmatchStandings();
			this._checkDeathmatchWin();
		}
	}
	_hitWing(enemy, hit, dir, dmg) {
		const side = hit.part === "wingL" ? "L" : "R";
		enemy.wingHp[side] -= dmg;
		enemy.hurtFlash = .15;
		if (!enemy.alert) {
			enemy.alert = true;
			enemy.targetPlayerId = typeof this.player?.id === "number" ? this.player.id : 0;
			enemy.lastKnown = { x: this.player.x, z: this.player.z };
		}
		this.bus.emit("pellet:flesh", { enemy, part: "torso", x: hit.px, y: hit.py, z: hit.pz, nx: hit.nx, ny: hit.ny, nz: hit.nz });
		this.particles.blood(hit.px, hit.py, hit.pz, hit.nx * .65 - dir.x * .25, hit.ny * .6 + .32, hit.nz * .65 - dir.z * .25, 3 + Math.floor(dmg / 2.5), 4.5, 1.8);
		if (enemy.wingHp[side] <= 0 && !enemy.wingLost[side]) {
			enemy.wingLost[side] = true;
			this.particles.blood(hit.px, hit.py, hit.pz, -dir.x * .3, .6, -dir.z * .3, 22, 5.5, 2.2);
			this.particles.bloodClots(hit.px, hit.py, hit.pz, hit.nx * .4, .7, hit.nz * .4, 4, 4.5, 1.8);
			this.bus.emit("enemy:wingLost", { enemy, side, x: hit.px, y: hit.py, z: hit.pz });
			enemy.stagger = Math.max(enemy.stagger || 0, .6);
			if ((enemy.leapY || 0) > 0) enemy.leapVy = 0;
		}
		return false;
	}
	_hitEnemy(enemy, hit, dir, dmg) {
		if (hit.part === "wingL" || hit.part === "wingR") return this._hitWing(enemy, hit, dir, dmg);
		const wasAlive = enemy.alive;
		if (enemy.stunned || (enemy.parriedT ?? 0) > 0) dmg *= 1.5;
		const outcomes = applyPartDamage(enemy, hit.part, dmg);
		const hitOut = outcomes.find((o) => o.kind === "hit");
		const struckArmor = hitOut && hitOut.kind === "hit" && !!hitOut.armored;
		const brokeArmor = outcomes.some((o) => o.kind === "armorBreak");
		if (wasAlive && !enemy.alert) {
			enemy.alert = true;
			enemy.targetPlayerId = typeof this.player?.id === "number" ? this.player.id : 0;
			enemy.lastKnown = {
				x: this.player.x,
				z: this.player.z
			};
		}
		if (struckArmor) this.particles.sparks(hit.px, hit.py, hit.pz, hit.nx * .7 - dir.x * .3, hit.ny * .6 + .45, hit.nz * .7 - dir.z * .3, brokeArmor ? 16 : 8);
		if (!struckArmor || brokeArmor) {
			this.bus.emit("pellet:flesh", {
				enemy,
				part: hit.part,
				x: hit.px,
				y: hit.py,
				z: hit.pz,
				nx: hit.nx,
				ny: hit.ny,
				nz: hit.nz
			});
			this.particles.blood(hit.px, hit.py, hit.pz, hit.nx * .65 - dir.x * .25, hit.ny * .6 + .32, hit.nz * .65 - dir.z * .25, 3 + Math.floor(dmg / 2.5), 4.5, 1.8);
			this.particles.bloodMist(hit.px, hit.py, hit.pz, hit.nx * .4 - dir.x * .35, .28, hit.nz * .4 - dir.z * .35, 2, 2.2, 1.2);
			if (dmg >= 6) this.particles.bloodClots(hit.px, hit.py, hit.pz, dir.x * .6 + hit.nx * .3, .55, dir.z * .6 + hit.nz * .3, 2, 4.2, 1.7);
			if (enemy.wounds.length < 24) {
				const wound = {
					part: hit.part,
					lx: hit.lx,
					ly: hit.ly,
					lz: hit.lz,
					size: .035 + dmg * .004,
					kind: hit.kind || "blast",
					angle: hit.angle
				};
				enemy.wounds.push(wound);
				this.bus.emit("enemy:wound", {
					enemy,
					wound
				});
			}
		}
		if (wasAlive) {
			const scale = ENEMY_SCALE[enemy.type].scale;
			enemy.vx += dir.x * dmg * .04 / (enemy.radius * 2 * scale);
			enemy.vz += dir.z * dmg * .04 / (enemy.radius * 2 * scale);
			enemy.flinch = .2;
			enemy.painAcc = (enemy.painAcc || 0) + dmg;
			if (enemy.painAcc >= PAIN_THRESHOLD[enemy.type] && enemy.painCool <= 0) {
				enemy.painAcc = 0;
				enemy.painCool = .7;
				enemy.stagger = enemy.type === "fiend" || enemy.type === "juggernaut" ? .18 : .35;
				if (FLYERS[enemy.type] && (enemy.state === "dive" || enemy.state === "swoop") && (enemy.leapY ?? 0) > .5) {
					enemy.state = "fly";
					enemy.attackKind = null;
					enemy.stagger = .9;
					enemy.stunned = true;
					enemy.leapVy = 0;
				}
				this.bus.emit("enemy:pain", enemy);
			}
		}
		let critical = hit.part === "head" || brokeArmor;
		for (const out of outcomes) if (out.kind === "armorBreak") {
			critical = true;
			this.breakArmor(enemy, out.part, dir);
		} else if (out.kind === "sever") {
			critical = true;
			this.severPart(enemy, out.part, dir);
		} else if (out.kind === "die") {
			critical = true;
			this.killEnemy(enemy, out.cause, dir);
		} else if (out.kind === "gib") {
			critical = true;
			this.gibEnemy(enemy, dir);
		}
		return critical;
	}
	breakArmor(enemy, part, dir) {
		const center = partWorldCenter(enemy, part);
		const rng = this.rng;
		const box = getSkeleton(enemy.type)[part];
		const scale = ENEMY_SCALE[enemy.type].scale;
		const radius = Math.max(.14, box.h[0] * scale * 1.35);
		const speed = 4.8 + rng.range(0, 3.6);
		this.gibs.spawn({
			kind: "armor",
			part,
			armorPart: part,
			type: enemy.type,
			x: center.x,
			y: Math.max(center.y, enemy.y + .25),
			z: center.z,
			vx: dir.x * speed + rng.range(-2.6, 2.6),
			vy: 3.4 + rng.range(0, 3.2) + Math.max(0, dir.y) * 2.5,
			vz: dir.z * speed + rng.range(-2.6, 2.6),
			radius
		});
		const shards = part === "torso" ? 3 : 2;
		for (let i = 0; i < shards; i++) this.gibs.spawn({
			kind: "armor",
			part: "chunk",
			armorPart: part,
			type: enemy.type,
			x: center.x + rng.range(-.15, .15),
			y: Math.max(center.y + rng.range(-.1, .15), enemy.y + .2),
			z: center.z + rng.range(-.15, .15),
			vx: dir.x * (speed * .85) + rng.range(-4.5, 4.5),
			vy: 2.8 + rng.range(0, 4.2),
			vz: dir.z * (speed * .85) + rng.range(-4.5, 4.5),
			radius: rng.range(.08, .13) * scale,
			size: .85
		});
		this.particles.sparks(center.x, center.y, center.z, -dir.x * .6, .65, -dir.z * .6, 20);
		this.addHitstop(.024);
		this.bus.emit("enemy:armorBreak", {
			enemy,
			part,
			x: center.x,
			y: center.y,
			z: center.z
		});
	}
	severPart(enemy, part, dir, noGib = false) {
		const center = partWorldCenter(enemy, part);
		const joint = jointWorldPos(enemy, part);
		const rng = this.rng;
		const box = getSkeleton(enemy.type)[part];
		const scale = ENEMY_SCALE[enemy.type].scale;
		const radius = Math.max(.13, box.h[0] * scale * 1.4);
		const speed = 4 + rng.range(0, 4);
		if (!noGib) this.gibs.spawn({
			part,
			type: enemy.type,
			x: center.x,
			y: Math.max(center.y, enemy.y + .2),
			z: center.z,
			vx: dir.x * speed + rng.range(-2, 2),
			vy: 3 + rng.range(0, 3.5) + Math.max(0, dir.y) * 3,
			vz: dir.z * speed + rng.range(-2, 2),
			radius
		});
		this.particles.blood(joint.x, joint.y, joint.z, dir.x * .45, .9, dir.z * .45, 28, 6.2, 2.8);
		this.particles.bloodMist(joint.x, joint.y, joint.z, dir.x * .3, .5, dir.z * .3, 12, 2.8, 1.9);
		this.particles.bloodClots(joint.x, joint.y, joint.z, dir.x * .5, 1, dir.z * .5, 9, 5.2, 2.4);
		enemy.stumps.push({
			part,
			t: part === "head" ? 5.2 : 4,
			next: 0
		});
		this.addHitstop(.032);
		this.bus.emit("enemy:sever", {
			enemy,
			part,
			x: joint.x,
			y: joint.y,
			z: joint.z
		});
		if (enemy.alive) {
			const legs = countLegs(enemy);
			if (part.startsWith("leg")) {
				enemy.stagger = legs === 0 ? .7 : .5;
				enemy.painCool = .3;
			} else if (part.startsWith("arm")) enemy.stagger = Math.max(enemy.stagger, .25);
			enemy.attackKind = null;
			enemy.charging = false;
			enemy.windup = 0;
			if (enemy.state !== "idle" && enemy.state !== "flee" && enemy.state !== "stunned" && enemy.ai) {
				enemy.state = enemy.ai.base;
				enemy.stateT = 0;
			}
			if (FLYERS[enemy.type] && (enemy.leapY || 0) > 0) {
				// Keep airborne flyers at their current altitude; if grounded (0 legs), let gravity pull them down smoothly.
				enemy.leapVy = 0;
			} else {
				enemy.leapY = 0;
			}
		}
	}
	/** Slide a body away from nearby walls / platform sides so it can fall and lie flat without clipping into them. */
	_clearFromWalls(enemy) {
		const L = 1.35 * ENEMY_SCALE[enemy.type].scale;
		for (let pass = 0; pass < 2; pass++) {
			for (let k = 0; k < 8; k++) {
				const a = k * Math.PI / 4;
				const dx = Math.cos(a);
				const dz = Math.sin(a);
				const y = enemy.y + (enemy.leapY || 0) + .6;
				const r = this.physics.raycast(enemy.x, y, enemy.z, dx, 0, dz, L);
				if (r && r.kind === "wall" && r.t < L) {
					const push = L - r.t;
					const next = this.physics.moveCircle(enemy.x, enemy.z, -dx * push, -dz * push, enemy.radius, enemy.y + (enemy.leapY || 0), .35, false);
					enemy.x = next.x;
					enemy.z = next.z;
				}
			}
		}
	}
	/** A large enemy or the boss is almost dead: it drops to its knees, slumped over, waiting to be finished off. */
	_slumpEnemy(enemy) {
		if (enemy.slumped || !enemy.alive) return;
		enemy.slumped = true;
		enemy.slumpT = 0;
		enemy.slumpDrop = 0;
		enemy.slumpMax = SLUMP_CFG.drop[enemy.type] ?? .34;
		const torso = enemy.parts.torso;
		torso.hp = Math.max(1, Math.min(torso.hp, torso.max * SLUMP_CFG.at));
		enemy.attackKind = null;
		enemy.charging = false;
		enemy.windup = 0;
		enemy.stunned = false;
		enemy.stagger = 0;
		enemy.leapY = Math.max(0, enemy.leapY || 0);
		enemy.leapVy = Math.min(0, enemy.leapVy || 0);
		enemy.thr = null;
		enemy.satanTask = null;
		enemy.throwArm = null;
		this.props.dropHeld(enemy);
		for (const st of this.stalactites || []) {
			if (st.state === 9 && st.holder === enemy) {
				st.state = 2;
				st.holder = null;
				st.x = enemy.x;
				st.z = enemy.z;
				st.top = enemy.y + 4 + st.len;
				st.dy = 0;
				st.vy = 0;
				st._shown = -1;
			}
		}
		if (this.harpoon.target === enemy) this.releaseHarpoon();
		if (this.harpoon2.target === enemy) this._withPlayer(this.player2, () => this.releaseHarpoon());
		enemy.flinch = .3;
		enemy.hurtFlash = .2;
		this.bus.emit("enemy:pain", enemy);
		this.bus.emit("enemy:slump", { enemy });
	}
	/** True when this death should become a slump instead (big enemy, not yet slumped, still has its head). */
	_slumpInstead(enemy, cause) {
		if (!enemy.alive || enemy.slumped || !canSlump(enemy) || enemy.exec) return false;
		if (cause === "burned" || cause === "impaled" || enemy.parts.head.severed) return false;
		this._slumpEnemy(enemy);
		return true;
	}
	killEnemy(enemy, cause, dir) {
		if (!enemy.alive) return;
		if (this._slumpInstead(enemy, cause)) return;
		this.props.dropHeld(enemy);
		if (enemy.satanTask) {
			enemy.satanTask = null;
			enemy.throwArm = null;
		}
		for (const st of this.stalactites || []) {
			if (st.state === 9 && st.holder === enemy) {
				st.state = 2;
				st.holder = null;
				st.x = enemy.x;
				st.z = enemy.z;
				st.top = enemy.y + (enemy.leapY || 0) + 4 + st.len;
				st.dy = 0;
				st.vy = 0;
				st._shown = -1;
			}
		}
		enemy.alive = false;
		if ((enemy.leapY || 0) < .3) this._clearFromWalls(enemy);
		enemy.deathT = 0;
		enemy.attackKind = null;
		enemy.charging = false;
		enemy.windup = 0;
		enemy.leapVy = Math.min(0, enemy.leapVy ?? 0);
		const fx = -Math.sin(enemy.yaw);
		const fz = -Math.cos(enemy.yaw);
		enemy.deathDir = dir.x * fx + dir.z * fz < 0 ? 1 : -1;
		enemy.state = cause === "decapitated" ? "headless" : "dead";
		enemy.headlessT = cause === "decapitated" ? .7 + this.rng.range(0, .7) : 0;
		enemy.stumbleYaw = enemy.yaw + this.rng.range(-1.2, 1.2);
		if (!this.deathmatch) {
			this.player.kills++;
			this._countLevelKill(enemy);
		}
		if (!enemy.gibbed) this.addBloodPool(enemy.x, enemy.y, enemy.z, enemy.type === "fiend" || enemy.type === "juggernaut" ? 2.5 : 1.9);
		this.bus.emit("enemy:die", {
			enemy,
			cause
		});
		if (enemy.type === "satan" && !enemy.cutscene) this._bossDefeated(enemy);
	}
	/** Add one to the kill count of the level this enemy belongs to (story-scene Satan doesn't count). */
	_countLevelKill(enemy) {
		if (enemy.cutscene || !this.levelTotals || !this.levelTotals[enemy.homeLevel]) return;
		this.levelKills[enemy.homeLevel] = (this.levelKills[enemy.homeLevel] || 0) + 1;
	}
	gibEnemy(enemy, dir) {
		if (enemy.gibbed) return;
		if (this._slumpInstead(enemy, "gib")) return;
		this.props.dropHeld(enemy);
		if (enemy.satanTask) {
			enemy.satanTask = null;
			enemy.throwArm = null;
		}
		for (const st of this.stalactites || []) {
			if (st.state === 9 && st.holder === enemy) {
				st.state = 2;
				st.holder = null;
				st.x = enemy.x;
				st.z = enemy.z;
				st.top = enemy.y + (enemy.leapY || 0) + 4 + st.len;
				st.dy = 0;
				st.vy = 0;
				st._shown = -1;
			}
		}
		const wasAlive = enemy.alive;
		if (wasAlive) {
			enemy.alive = false;
			if (!this.deathmatch) {
				this.player.kills++;
				this._countLevelKill(enemy);
			}
		}
		enemy.gibbed = true;
		enemy.removed = true;
		enemy.attackKind = null;
		const rng = this.rng;
		const scale = ENEMY_SCALE[enemy.type].scale;
		const ex = enemy.x;
		const ey = enemy.y + (enemy.leapY || 0);
		const ez = enemy.z;
		for (const part of PART_NAMES) {
			const pState = enemy.parts[part];
			if (pState.severed || part === "torso") continue;
			pState.severed = true;
			const center = partWorldCenter(enemy, part);
			const box = getSkeleton(enemy.type)[part];
			this.gibs.spawn({
				part,
				type: enemy.type,
				x: center.x,
				y: Math.max(center.y, ey + .25),
				z: center.z,
				vx: dir.x * 3 + (center.x - ex) * 6 + rng.range(-3, 3),
				vy: 4 + rng.range(0, 5),
				vz: dir.z * 3 + (center.z - ez) * 6 + rng.range(-3, 3),
				radius: Math.max(.13, box.h[0] * scale * 1.4)
			});
		}
		const chunkCount = 13 + Math.floor(scale * 5);
		for (let i = 0; i < chunkCount; i++) this.gibs.spawn({
			part: "chunk",
			type: enemy.type,
			x: ex + rng.range(-.35, .35),
			y: ey + .55 + rng.range(0, 1.15),
			z: ez + rng.range(-.35, .35),
			vx: dir.x * 3.2 + rng.range(-7.5, 7.5),
			vy: 3.2 + rng.range(0, 8.5),
			vz: dir.z * 3.2 + rng.range(-7.5, 7.5),
			radius: rng.range(.09, .19) * scale,
			size: .9
		});
		this.particles.blood(ex, ey + 1.1, ez, 0, .7, 0, 75, 8.6, 5);
		this.particles.bloodMist(ex, ey + 1.15, ez, 0, .4, 0, 28, 3.6, 2.9);
		this.particles.bloodClots(ex, ey + 1.05, ez, dir.x * .35, .85, dir.z * .35, 22, 6.8, 3.8);
		// splats only where there is real floor at that spot (never hanging in the air off a ledge, a catwalk or
		// mid-swing when two enemies are smashed together); the ground under the body is found first
		const groundY = this.level.floorAtForY(ex, ez, ey + .1, .6);
		for (let i = 0; i < 9; i++) this._floorDecal(ex + rng.range(-1.9, 1.9), ez + rng.range(-1.9, 1.9), groundY, rng.range(1.3, 2.8) * scale);
		this.addHitstop(.052);
		this.addBloodPool(ex, groundY, ez, 2.75);
		this.bus.emit("enemy:gib", {
			enemy,
			x: ex,
			y: ey + 1.1,
			z: ez
		});
		if (wasAlive) this.bus.emit("enemy:die", {
			enemy,
			cause: "gib"
		});
		if (wasAlive && enemy.type === "satan" && !enemy.cutscene) this._bossDefeated(enemy);
	}
	_updateCorpse(enemy, dt) {
		enemy.deathT += dt;
		if ((enemy.leapY || 0) > 0) {
			enemy.leapVy = (enemy.leapVy ?? 0) - 24 * dt;
			enemy.leapY = (enemy.leapY || 0) + enemy.leapVy * dt;
			if (enemy.leapY <= 0) {
				enemy.leapY = 0;
				enemy.leapVy = 0;
				this.bus.emit("blood:splat", {
					x: enemy.x,
					y: enemy.y,
					z: enemy.z,
					size: 1.4
				});
			}
		}
		if (enemy.state === "headless" && enemy.deathT < (enemy.headlessT || 0)) {
			const yaw = enemy.stumbleYaw ?? enemy.yaw;
			enemy.vx += (-Math.sin(yaw) * 1.6 - enemy.vx) * Math.min(1, 6 * dt);
			enemy.vz += (-Math.cos(yaw) * 1.6 - enemy.vz) * Math.min(1, 6 * dt);
			stepEnemyBody(enemy, this.ctx, dt);
			enemy.yaw += Math.sin(enemy.deathT * 9) * dt * 2.5;
			return;
		}
		dampVelocity(enemy, dt);
		stepEnemyBody(enemy, this.ctx, dt);
		enemy.speedNow *= .5;
		const targetPitch = countLegs(enemy) === 0 ? -1.56 : enemy.deathDir * 1.56;
		enemy.pitch += (targetPitch - enemy.pitch) * Math.min(1, 7.5 * dt);
	}
	_updateStumps(enemy, dt) {
		if (enemy.gibbed || enemy.removed) return;
		// Heavily wounded living enemies continuously drip blood trails onto the floor as they move
		if (enemy.alive) {
			const torsoRatio = enemy.parts.torso.hp / Math.max(1, enemy.parts.torso.max);
			const hurtWing = enemy.wingLost && (enemy.wingLost.L || enemy.wingLost.R);
			if (torsoRatio < .55 || hurtWing) {
				enemy._bleedT = (enemy._bleedT ?? .25) - dt;
				if (enemy._bleedT <= 0) {
					const sev = Math.max(hurtWing ? .5 : 0, (.55 - torsoRatio) / .55);
					enemy._bleedT = .42 - .22 * sev + this.rng.range(0, .2);
					const c = partWorldCenter(enemy, "torso");
					this.particles.blood(c.x + (this.rng.float() - .5) * .28, c.y - .15, c.z + (this.rng.float() - .5) * .28, 0, -.3, 0, 1, 1.3, 1.1);
					if (enemy.speedNow > .4 && (enemy.leapY || 0) < .4 && this.rng.float() < .45) {
						this.bus.emit("blood:splat", { x: enemy.x + (this.rng.float() - .5) * .35, y: enemy.y, z: enemy.z + (this.rng.float() - .5) * .35, size: .32 + sev * .24 });
					}
				}
			}
		}
		if (!enemy.stumps.length) return;
		for (let i = enemy.stumps.length - 1; i >= 0; i--) {
			const stump = enemy.stumps[i];
			stump.t -= dt;
			stump.next -= dt;
			if (stump.next <= 0) {
				stump.next = .05;
				const pos = jointWorldPos(enemy, stump.part);
				const pulse = Math.pow(Math.max(0, Math.sin(stump.t * 14)), 2);
				const pressure = Math.min(1, stump.t / 3.5) * (.45 + .95 * pulse);
				const vy = (stump.part === "head" ? 1.25 : .65) * (.7 + .7 * pulse);
				this.particles.blood(pos.x, pos.y, pos.z, 0, vy, 0, pulse > .65 ? 3 : 1, (stump.part === "head" ? 4.4 : 2.8) * pressure, 1.4);
				if (pulse > .75) this.particles.bloodMist(pos.x, pos.y, pos.z, 0, .45, 0, 1, 1.4, .85);
			}
			if (stump.t <= 0) enemy.stumps.splice(i, 1);
		}
	}
	spawnProjectile(kind, x, y, z, vx, vy, vz, dmg, owner, gravity = 0, extra = null) {
		return this.projectiles.spawn(kind, x, y, z, vx, vy, vz, dmg, owner, gravity, extra);
	}
	spawnShockwave(x, y, z, maxRadius, speed, dmg, owner, color = "crimson") {
		return this.projectiles.spawnShockwave(x, y, z, maxRadius, speed, dmg, owner, color);
	}
	/** Satan is dead: let him fall, then the game is won. */
	_bossDefeated(enemy) {
		if (this.winT != null) return;
		this.winT = 3.2;
		this.bus.emit("enemy:roar", enemy);
		this.bus.emit("boss:dead", enemy);
		this.addHitstop(.12);
	}
	_updateWin(dt) {
		if (this.winT == null || this.state !== "playing") return;
		const b = this.boss;
		if (b && Math.random() < dt * 9) this.particles.sparks(b.x + (Math.random() - .5) * 5, b.y + Math.random() * 3, b.z + (Math.random() - .5) * 5, 0, 1, 0, 10);
		this.winT -= dt;
		if (this.winT > 0 || !this.players.some((pl) => pl.alive)) return;
		this.winT = null;
		this.state = "won";
		this.bus.emit("game:won", {
			kills: this.player.kills + (this.coop ? this.player2.kills : 0),
			total: this.totalEnemies,
			time: this.time
		});
	}
	/** Story scene: a huge Satan rises out of the throne room floor, seizes the player and drags them down to hell. */
	_startHellDrag(th, victim = this.player) {
		const p = victim || this.player;
		const dx = th.x - p.x, dz = th.z - p.z, d = Math.hypot(dx, dz) || 1;
		const sx = p.x + dx / d * 6.5, sz = p.z + dz / d * 6.5;
		const s = createEnemy("satan", sx, sz, yawToward(p.x - sx, p.z - sz));
		s.homeLevel = 4;
		s.ai = null;
		s.cutscene = true;
		s.leapY = 0;
		s.y = p.y - 12;
		this.enemies.push(s);
		this.bus.emit("enemy:spawn", s);
		this.cutscene = { kind: "hell", t: 0, satan: s, victim: p, victimIndex: p.id, floorY: p.y, fade: 0, red: 0, shake: 0, roared: false, grabbed: false, landed: false };
		this.bus.emit("cutscene:start", { kind: "hell", playerIndex: p.id });
	}
	_updateCutscene(dt) {
		const c = this.cutscene, p = c.victim || this.player, s = c.satan;
		c.t += dt;
		const t = c.t;
		const smooth = (a, b, x) => {
			const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
			return k * k * (3 - 2 * k);
		};
		const lookAt = (x, y, z) => {
			const dx = x - p.x, dz = z - p.z;
			p.yaw = Math.atan2(-dx, -dz);
			p.pitch = Math.atan2(y - p.eyeY, Math.hypot(dx, dz) || .01);
		};
		if (!c.landed) {
			// 1) the floor shakes, everything turns red, fire bursts up and Satan rises out of the ground
			c.red = smooth(0, 1.2, t) * .6;
			c.shake = .55;
			s.y = c.floorY - 12 * (1 - smooth(.2, 2, t));
			if (t > .2 && Math.floor(t * 8) !== Math.floor((t - dt) * 8)) {
				for (let k = 0; k < 3; k++) {
					const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 4;
					this.particles.sparks(s.x + Math.cos(a) * r, c.floorY + .2, s.z + Math.sin(a) * r, 0, 1, 0, 12);
				}
				this.bus.emit("cutscene:fire", { x: s.x, y: c.floorY, z: s.z });
			}
			if (!c.roared && t > 1.2) {
				c.roared = true;
				this.bus.emit("enemy:roar", s);
				this.bus.emit("enemy:attack", { enemy: s, kind: "slam" });
			}
			const headY = s.y + 7.6;
			// 2) he leans in, reaches out and seizes the player in both hands (he does NOT walk onto the player)...
			s.yaw = Math.atan2(-(p.x - s.x), -(p.z - s.z));
			if (t > 1.8) {
				s.attackKind = "grab";
				s.attackT = .5;
			}
			if (t > 2.1 && !c.grabbed) {
				c.grabbed = true;
				c.p0 = { x: p.x, y: p.y, z: p.z };
				this.bus.emit("player:hurt", { dmg: 40, rel: 0, health: p.health, x: s.x, z: s.z, scene: true, playerIndex: p.id, player: p });
			}
			// where his hands are: in front of him at chest height (his scale is 3.1)
			const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
			const hold = { x: s.x + fx * GRAB_REACH, z: s.z + fz * GRAB_REACH, y: s.y + GRAB_HEIGHT };
			// 3) ...lifts them into his grip, then drags them down through the floor with him while all goes black
			const sink = smooth(2.6, 4.2, t);
			s.y = Math.min(s.y, c.floorY - sink * 13);
			if (c.grabbed) {
				const k = smooth(2.1, 2.55, t);
				const held = { x: hold.x, y: s.y + GRAB_HEIGHT, z: hold.z };
				p.x = c.p0.x + (held.x - c.p0.x) * k;
				p.z = c.p0.z + (held.z - c.p0.z) * k;
				p.y = c.p0.y + (held.y - c.p0.y) * k;
				// struggling in his grip
				p.y += Math.sin(t * 17) * .05 * k;
			}
			c.fade = smooth(2.9, 4.1, t);
			c.red = Math.max(c.red, .6 + sink * .3);
			// look up into his face, with his hands gripping you in the bottom of the view
			if (c.grabbed) lookAt(s.x - Math.sin(s.yaw) * 1.2, s.y + 5.0, s.z - Math.cos(s.yaw) * 1.2);
			else lookAt(s.x, Math.max(headY, p.eyeY + .5), s.z);
			if (this.coop) {
				const other = p === this._p1 ? this.player2 : this._p1;
				if (other && other.alive) {
					const odx = s.x - other.x, odz = s.z - other.z;
					const targetYaw = Math.atan2(-odx, -odz);
					const targetPitch = Math.atan2(Math.max(s.y + 4.5, other.eyeY) - other.eyeY, Math.hypot(odx, odz) || .01);
					const lk = Math.min(1, dt * 6);
					other.yaw += angleDiff(other.yaw, targetYaw) * lk;
					other.pitch += (targetPitch - other.pitch) * lk;
				}
			}
			if (t > 4.3) {
				// 4) wake up in hell
				const st = this.level.subs[5].start;
				p.x = st.x;
				p.z = st.z;
				p.y = this.level.floorAt(st.x, st.z) + 4;
				p.vy = -6;
				p.onGround = false;
				if (this.coop) {
					const other = p === this._p1 ? this.player2 : this._p1;
					this._placeNear(other, p);
					other.y = p.y;
					other.vy = -6;
					other.onGround = false;
				}
				s.alive = false;
				s.removed = true;
				c.landed = true;
				c.landT = t;
				this.draggedToHell = true;
			}
		} else {
			// falling into hell; the darkness and red lift
			const lt = t - c.landT;
			c.shake = Math.max(0, .5 - lt * .4);
			c.fade = 1 - smooth(.3, 2.2, lt);
			c.red = .9 * (1 - smooth(.5, 3, lt));
			for (const pl of this.players) pl.update(dt, EMPTY_INPUT);
			if (lt > 2.4) {
				this.cutscene = null;
				this.bus.emit("cutscene:end", { kind: "hell" });
			}
		}
	}
	/** An impaled body keeps bleeding for good: a gush at first, then a steady run of drips (only drawn near the player). */
	_impaleBleed(e, x, y, z, dt) {
		const p = this.player;
		if (Math.abs(p.x - x) + Math.abs(p.z - z) > 60) return;
		const t = e.impaleT || 0;
		const rate = 3 + 12 * Math.exp(-t * .5);
		if (Math.random() < dt * rate) this.particles.blood(x + (Math.random() - .5) * .2, y, z + (Math.random() - .5) * .2, 0, -.2, 0, 2 + (t < 2 ? 2 : 0), 1 + Math.exp(-t * .5) * 1.5, .5);
	}
	/** Stalactites thrown with the harpoon: fly point first carrying the impaled body (state 7), then bury their tip in
	* the first hard surface (state 8) and the body hangs limp on the stump. */
	_updateSkewers(dt) {
		const list = this.stalactites;
		if (!list || !list.length) return;
		for (const st of list) {
			if (st.state !== 7 && st.state !== 8) continue;
			const e = st.attach;
			if (st.state === 7) {
				const step = 34 * dt;
				const r = this.physics.raycast(st.px, st.py, st.pz, st.dx, st.dy, st.dz, step + .15);
				if (r) {
					st.state = 8;
					st.px = r.x + st.dx * .3;
					st.py = r.y + st.dy * .3;
					st.pz = r.z + st.dz * .3;
					st.hitKind = r.kind;
					this.particles.dust(r.x, r.y, r.z, r.nx, r.ny, r.nz, 14);
					this.particles.sparks(r.x, r.y, r.z, r.nx, r.ny, r.nz, 8);
					this.particles.blood(r.x - st.dx * .5, r.y - st.dy * .5, r.z - st.dz * .5, r.nx, .4, r.nz, 20, 3, 1.6);
					if (r.kind === "wall") this.bus.emit("blood:wallsplat", { x: r.x, y: r.y, z: r.z, nx: r.nx, nz: r.nz, size: 1.6 });
					this.bus.emit("stalactite:shatter", { x: r.x, y: r.y, z: r.z, r: st.r });
					this.addHitstop(.04);
				} else {
					st.px += st.dx * step;
					st.py += st.dy * step;
					st.pz += st.dz * step;
					st.flown += step;
					if (st.flown > 150) {
						// flew off into nothing: drop it (and the body)
						st.state = 2;
						st.x = st.px; st.z = st.pz; st.top = st.py + st.len; st.dy = 0; st.vy = 0;
						if (e) e.pinned = null;
						continue;
					}
				}
			}
			if (!e || e.removed) continue;
			if (st.state === 8) {
				e.impaleT = (e.impaleT || 0) + dt;
				this._impaleBleed(e, st.px - st.dx * ((e.radius || .4) + .35), st.py - st.dy * ((e.radius || .4) + .35) - .1, st.pz - st.dz * ((e.radius || .4) + .35), dt);
			}
			// the body sits on the spike just behind its point; hanging straight down from there, limp
			const sc = ENEMY_SCALE[e.type]?.scale || 1;
			const back = (e.radius || .4) + .35;
			const cx = st.px - st.dx * back, cy = st.py - st.dy * back, cz = st.pz - st.dz * back;
			e.x = cx;
			e.z = cz;
			e.vx = e.vz = 0;
			e.leapY = 0;
			e.leapVy = 0;
			if (st.state === 8 && st.hitKind === "floor") {
				// nailed to the floor: lying flat
				e.y = this.level.floorAtForY(cx, cz, cy + .5, .6);
				e.pitch = -1.5;
			} else {
				// hanging from the spike, but never sunk into the floor (pinned low it slumps against the wall)
				e.y = Math.max(cy - 1.05 * sc, this.level.floorAtForY(cx, cz, cy, .6));
				e.pitch = 0;
			}
			e.yaw = Math.atan2(st.dx, st.dz);
		}
	}
	/** Castle blood pits: an enemy pulled, swung or flung down into a pit lands on the nearest spike and is impaled
	* (dies there, pinned through the chest, bleeding into the pool). */
	_updateSpikeImpales(dt) {
		const L = this.level;
		if (!L.pitSpikes || !L.pitSpikes.length) return;
		for (const e of this.enemies) {
			if (e.removed) continue;
			if (e.impaledOn) {
				// stay pinned on the spike, twitching less and less
				const k = e.impaledOn;
				e.x = k.tx;
				e.z = k.tz;
				e.y = k.ty - k.drop;
				e.vx = e.vz = 0;
				e.leapY = 0;
				e.leapVy = 0;
				e.pitch = -1.45;
				e.impaleT += dt;
				this._impaleBleed(e, e.x, k.ty, e.z, dt);
				continue;
			}
			if (e.pinned) continue;
			const pool = L.bloodPoolAt(e.x, e.z);
			if (!pool || !L.isPitAt(e.x, e.z)) continue;
			const feet = e.y + (e.leapY || 0);
			if (feet > pool.y + 1.1) continue;
			// nearest spike tip under the body
			let best = null, bd = 1.6;
			for (const sp of L.pitSpikes) {
				const d = Math.hypot(sp.x - e.x, sp.z - e.z);
				if (d < bd) { bd = d; best = sp; }
			}
			if (!best) continue;
			const L2 = Math.hypot(best.tx, 1, best.tz);
			const tip = { tx: best.x + best.tx / L2 * best.h, ty: best.y0 + best.h / L2, tz: best.z + best.tz / L2 * best.h };
			const scale = ENEMY_SCALE[e.type]?.scale || 1;
			e.impaledOn = { ...tip, drop: .55 * scale };
			e.impaleT = 0;
			e.flung = false;
			if (e.harpooned) {
				e.harpooned = false;
				if (this.harpoon.target === e) this.releaseHarpoon();
				if (this.harpoon2.target === e) this._withPlayer(this.player2, () => this.releaseHarpoon());
			}
			if (e.alive) this.killEnemy(e, "impaled", { x: 0, y: 0, z: 0 });
			this.particles.blood(tip.tx, tip.ty + .3, tip.tz, 0, 3, 0, 30, 4, 2);
			this.particles.bloodMist(tip.tx, tip.ty + .4, tip.tz, 0, 1, 0, 6, 2, 1.4);
			this.bus.emit("enemy:splat", { x: tip.tx, y: tip.ty, z: tip.tz, enemy: e });
			this.hitstop = Math.max(this.hitstop || 0, .06);
		}
	}
	/** Lava: any enemy (alive or dead) whose body touches the molten surface catches fire, dies, and slowly sinks
	* out of sight, smoking and throwing sparks. (Severed parts and gibs do the same in GibSim.) */
	_updateLavaBurns(dt) {
		const L = this.level;
		if (!L.lavaSurfaceAt || !L._lavaCells()) return;
		for (const e of this.enemies) {
			if (e.removed || e.pinned) continue;
			const surf = e.lavaSurf ?? L.lavaSurfaceAt(e.x, e.z);
			if (surf === null) continue;
			const feet = e.y + (e.leapY || 0);
			if (e.lavaT === undefined) {
				if (feet > surf + .15) continue;
				// touched the lava: flames, a flash, and death
				e.lavaT = 0;
				e.lavaSurf = surf;
				e.harpooned = false;
				if (this.harpoon.target === e) this.releaseHarpoon();
				if (this.harpoon2.target === e) this._withPlayer(this.player2, () => this.releaseHarpoon());
				if (e.alive) this.killEnemy(e, "burned", { x: 0, y: 0, z: 0 });
				this.particles.sparks(e.x, surf + .3, e.z, 0, 1, 0, 30);
				this.bus.emit("lava:burn", { x: e.x, y: surf, z: e.z });
				this.bus.emit("enemy:pain", { enemy: e, x: e.x, y: surf + 1, z: e.z });
			}
			e.lavaT += dt;
			// sink slowly, burning
			const scale = ENEMY_SCALE[e.type]?.scale || 1;
			e.leapY = 0;
			e.leapVy = 0;
			e.vx *= Math.max(0, 1 - 3 * dt);
			e.vz *= Math.max(0, 1 - 3 * dt);
			e.y = surf - e.lavaT * .55 * Math.max(1, scale * .6);
			e.burnFx = (e.burnFx || 0) - dt;
			if (e.burnFx <= 0) {
				e.burnFx = .06;
				const h = Math.max(.2, 2 * scale + (e.y - surf));
				const rx = (this.rng.float() - .5) * e.radius * 2, rz = (this.rng.float() - .5) * e.radius * 2;
				this.particles.sparks(e.x + rx, surf + .2 + this.rng.float() * h * .8, e.z + rz, 0, 1.2, 0, 3);
				this.particles.dust(e.x + rx, surf + .4 + this.rng.float() * h, e.z + rz, 0, 1.6, 0, 1);
			}
			if (e.lavaT > .5 && Math.floor((e.lavaT - dt) / .45) !== Math.floor(e.lavaT / .45)) this.bus.emit("lava:burn", { x: e.x, y: surf, z: e.z });
			if (e.y < surf - 2.4 * scale - .4) e.removed = true;
		}
	}
	/** Forest Black Ravine acid: any enemy (alive or dead) that falls into the green acid sizzles, dies, and melts
	* down into floating bones (skull, ribcage, and limb bones) bobbing on the acid surface. */
	_updateAcidMelts(dt) {
		const L = this.level;
		if (!L.acidPoolAt) return;
		for (const e of this.enemies) {
			if (e.removed || e.pinned) continue;
			const pool = e.acidSurf !== undefined ? { y: e.acidSurf } : L.isPitAt(e.x, e.z) ? L.acidPoolAt(e.x, e.z) : null;
			if (!pool) continue;
			const surf = pool.y;
			const feet = e.y + (e.leapY || 0);
			if (e.acidT === undefined) {
				if (feet > surf + .15) continue;
				e.acidT = 0;
				e.acidSurf = surf;
				e.flung = false;
				e.harpooned = false;
				if (this.harpoon.target === e) this.releaseHarpoon();
				if (this.harpoon2.target === e) this._withPlayer(this.player2, () => this.releaseHarpoon());
				if (e.alive) this.killEnemy(e, "acid", { x: 0, y: 0, z: 0 });
				this.particles.acid(e.x, surf + .22, e.z, 0, 2.2, 0, 24, 3.2, 1.6);
				this.particles.acidMist(e.x, surf + .3, e.z, 0, 1.4, 0, 10, 1.2, 1.1);
				this.bus.emit("acid:sizzle", { x: e.x, y: surf, z: e.z });
				this.bus.emit("enemy:pain", { enemy: e, x: e.x, y: surf + 1, z: e.z });
			}
			e.acidT += dt;
			const scale = ENEMY_SCALE[e.type]?.scale || 1;
			e.leapY = 0;
			e.leapVy = 0;
			e.vx *= Math.max(0, 1 - 4 * dt);
			e.vz *= Math.max(0, 1 - 4 * dt);
			e.y = surf - e.acidT * .72 * Math.max(.8, scale * .65);
			e.acidFx = (e.acidFx || 0) - dt;
			if (e.acidFx <= 0) {
				e.acidFx = .07;
				const h = Math.max(.18, 1.6 * scale * Math.max(0, 1 - e.acidT / 1.35));
				const rx = (this.rng.float() - .5) * e.radius * 2, rz = (this.rng.float() - .5) * e.radius * 2;
				this.particles.acid(e.x + rx, surf + .14 + this.rng.float() * h * .6, e.z + rz, 0, 1.3, 0, 3, 1.9, .9);
				this.particles.acidMist(e.x + rx, surf + .2 + this.rng.float() * h * .7, e.z + rz, 0, 1.2, 0, 2, .9, .65);
			}
			if (e.acidT > .45 && Math.floor((e.acidT - dt) / .45) !== Math.floor(e.acidT / .45)) this.bus.emit("acid:sizzle", { x: e.x, y: surf, z: e.z });
			if (e.acidT >= 1.35) {
				// flesh has completely dissolved: leave a cluster of floating bleached bones on the acid surface
				const boneParts = [];
				if (!e.parts.head?.severed) boneParts.push({ part: "skull", r: .16 });
				if (!e.parts.torso?.severed) boneParts.push({ part: "ribcage", r: .24 });
				for (const limb of ["armL", "armR", "legL", "legR"]) {
					if (e.parts[limb] && !e.parts[limb].severed) boneParts.push({ part: "bone", r: .14 });
				}
				while (boneParts.length < 2) boneParts.push({ part: "bone", r: .14 });
				const boneSize = Math.max(.75, Math.min(1.45, scale));
				for (let bi = 0; bi < boneParts.length; bi++) {
					const bp = boneParts[bi];
					const ang = bi / boneParts.length * Math.PI * 2 + this.rng.range(-.35, .35);
					const dist = bp.part === "ribcage" ? this.rng.range(0, .18) : this.rng.range(.22, .65) * boneSize;
					let bx = e.x + Math.cos(ang) * dist;
					let bz = e.z + Math.sin(ang) * dist;
					if (!L.isPitAt(bx, bz) || !L.acidPoolAt(bx, bz)) {
						bx = e.x;
						bz = e.z;
					}
					this.gibs.spawn({
						kind: "bone",
						part: bp.part,
						type: e.type,
						size: boneSize,
						x: bx,
						y: surf + .02,
						z: bz,
						vx: 0,
						vy: 0,
						vz: 0,
						radius: bp.r * boneSize,
						floating: true,
						floatY: surf + .02
					});
				}
				this.particles.acidMist(e.x, surf + .22, e.z, 0, 1.3, 0, 8, 1.1, .9);
				this.bus.emit("acid:sizzle", { x: e.x, y: surf, z: e.z });
				e.removed = true;
			}
		}
	}
	/** Bodies with a fallen stalactite through them keep bleeding. */
	_bleedStaked(dt) {
		for (const st of this.stalactites || []) {
			if (st.state !== 6 || !st.attach || st.attach.removed) continue;
			const e = st.attach;
			e.impaleT = (e.impaleT || 0) + dt;
			this._impaleBleed(e, e.x, e.y + .5 * (ENEMY_SCALE[e.type]?.scale || 1), e.z, dt);
		}
	}
	/** Hell's stalactites: touching a hanging tip (jumping / flying into it) hurts and knocks you down; loose ones
	* crack when you walk underneath, shake for a moment, then drop and hurt you if they land on you. */
	_updateStalactites(dt) {
		const list = this.stalactites;
		if (!list || !list.length) return;
		const players = this.players;
		this._stalHitCd = Math.max(0, this._stalHitCd - dt);
		for (const st of list) {
			// 3 broken, 4 stuck in the floor, 5 on the harpoon, 6 left in a body
			if (st.state >= 3) continue;
			if (st.state === 0) {
				const tipY = st.top - st.len;
				for (const p of players) {
					if (!p.alive) continue;
					const d = Math.hypot(p.x - st.x, p.z - st.z);
					if (d > 6) continue;
					const head = p.y + 1.85;
					if (head > tipY && this._stalHitCd <= 0) {
						const up = Math.min(1, (head - tipY) / st.len);
						if (d < st.r * up + .4) {
							this.hurtPlayer(10, st.x, st.z, 3, null, "stalactite", p);
							p.vy = Math.min(p.vy, -4);
							this._stalHitCd = .8;
							this.particles.dust(p.x, head, p.z, 0, -1, 0, 8);
						}
					}
					if (st.drops && d < 2.4 && head < tipY) {
						st.state = 1;
						st.t = 0;
						st.triggeredBy = p.id;
						this.particles.dust(st.x, st.top - .2, st.z, 0, -1, 0, 6);
						this.bus.emit("stalactite:crack", { x: st.x, y: st.top, z: st.z });
						break;
					}
				}
			} else if (st.state === 1) {
				st.t += dt;
				if (st.t > .6) st.state = 2;
			} else {
				st.vy -= 24 * dt;
				st.dy += st.vy * dt;
				const tipY = st.top + st.dy - st.len;
				const lava = this.level.lavaAt && this.level.lavaAt(st.x, st.z);
				const floor = lava ? -.3 : this.level.floorAtForY(st.x, st.z, tipY + .6, .6);
				let hitPlayer = false;
				for (const p of players) {
					if (!p.alive) continue;
					const d = Math.hypot(p.x - st.x, p.z - st.z);
					const head = p.y + 1.85;
					if (d < st.r + .45 && tipY < head && tipY > p.y - .3) {
						hitPlayer = true;
						this.hurtPlayer(20, st.x, st.z, 2.5, null, "stalactite", p);
					}
				}
				// it runs through any enemy it lands on
				let victim = null;
				for (const e of this.enemies) {
					if (!e.alive || e.removed) continue;
					const sc = ENEMY_SCALE[e.type]?.scale || 1;
					if (Math.hypot(e.x - st.x, e.z - st.z) < e.radius + st.r * .6 && tipY < e.y + (e.leapY || 0) + 1.9 * sc && tipY > e.y - .2) { victim = e; break; }
				}
				if (victim && !hitPlayer) {
					this._stalactiteImpale(st, victim, st.x, tipY, st.z, 0, 0, typeof st.triggeredBy === "number" ? st.triggeredBy : null);
					continue;
				}
				if (!hitPlayer && !lava && tipY <= floor) {
					// big ones bury their tip in the floor and stay there (they can be harpooned back out)
					st.state = 4;
					st.fy = floor;
					this.particles.dust(st.x, floor + .2, st.z, 0, 1, 0, 14);
					this.bus.emit("stalactite:shatter", { x: st.x, y: floor, z: st.z, r: st.r });
					continue;
				}
				if (hitPlayer || tipY <= floor) {
					st.state = 3;
					const y = Math.max(floor, tipY);
					this.particles.dust(st.x, y + .2, st.z, 0, 1, 0, 16);
					if (lava) {
						this.particles.sparks(st.x, y + .3, st.z, 0, 1, 0, 24);
						this.bus.emit("lava:burn", { x: st.x, y, z: st.z });
					}
					this.bus.emit("stalactite:shatter", { x: st.x, y, z: st.z, r: st.r });
				}
			}
		}
	}
	hurtPlayer(dmg, sx, sz, knock = 0, src = null, kind = "melee", targetPlayer = null) {
		const player = targetPlayer || this.ctx.player || this.player;
		if (!player || !player.alive || this.state !== "playing" || this.cutscene) return;
		if (this.allExecs[player.id]?.active) return;
		if (this.deathmatch && (player.spawnProtectT || 0) > 0 && kind !== "fire" && kind !== "acid" && kind !== "drown" && kind !== "pitfall") {
			return;
		}
		const dx = player.x - sx;
		const dz = player.z - sz;
		const dist = Math.hypot(dx, dz) || 1;
		const rel = angleDiff(player.yaw, yawToward(sx - player.x, sz - player.z));
		// god mode / infinite health: hits still shove and flash, but never cost health (disabled in deathmatch)
		if (this.deathmatch || !(this.godMode || this.infHealth)) player.health -= dmg;
		player.hurtFlash = .24;
		player.vx += dx / dist * knock;
		player.vz += dz / dist * knock;
		player.kickPitch += .04 + dmg * .002;
		player.kickRoll += (this.rng.float() - .5) * .12;
		this.bus.emit("player:hurt", {
			dmg,
			rel,
			health: Math.max(0, player.health),
			src,
			kind,
			playerIndex: player.id,
			player
		});
		if (player.health <= 0) {
			player.health = 0;
			player.alive = false;
			player.burnT = 0;
			player.wingFlying = false;
			if (this.deathmatch) {
				player.deaths = (player.deaths || 0) + 1;
				player.eliminatedAt = this.dmTimer;
				player.respawnT = this.dmRespawnDelay;
				const killerIsPlayer = src && typeof src.id === "number" && src !== player && this.allPlayers[src.id] === src;
				if (killerIsPlayer) src.kills = (src.kills || 0) + 1;
				const aliveCount = this.players.filter((pl) => pl.alive).length;
				this.dmStandings = this.getDeathmatchStandings();
				this.bus.emit("player:eliminated", {
					playerIndex: player.id,
					killerIndex: killerIsPlayer ? src.id : -1,
					aliveCount,
					respawnT: player.respawnT
				});
				this.bus.emit("hud:message", {
					text: killerIsPlayer
						? this._playerLabel(src) + " eliminated " + this._playerLabel(player) + "!"
						: this._playerLabel(player) + " fell!",
					time: 2.6
				});
				this._checkDeathmatchWin();
				return;
			}
			const anyLiving = this.players.some((pl) => pl.alive);
			if (this.coop && anyLiving) {
				player.respawnT = 5;
				this.bus.emit("hud:message", {
					text: (player.id === 0 ? "Player 1" : "Player 2") + " down! Respawning in 5s...",
					time: 3,
					playerIndex: player.id
				});
			} else {
				this.state = "dead";
				this.bus.emit("player:die", { playerIndex: player.id, x: player.x, y: player.y, z: player.z });
			}
		}
	}
	_pickups() {
		const player = this.player;
		if (!player.alive) return;
		for (const item of this.pickups) {
			// the big golden key of Heaven can be picked up from further away (it is drawn much larger)
			const reach = item.kind === "key" && item.level === 4 ? 2.4 : 1.3;
			if (item.taken || Math.hypot(item.x - player.x, item.z - player.z) > reach || Math.abs(item.y - player.y) > 1.6) continue;
			let took = false;
			let text = "";
			if (item.kind === "health") {
				if (player.health < PLAYER_CFG.maxHealth) {
					player.health = Math.min(PLAYER_CFG.maxHealth, player.health + 25);
					took = true;
					text = "Healing salve +25";
				}
			} else if (item.kind === "shells") {
				if (player.shells < PLAYER_CFG.maxShells) {
					player.shells = Math.min(PLAYER_CFG.maxShells, player.shells + 8);
					took = true;
					text = "Shotgun shells +8";
				}
			} else if (item.kind === "key") {
				const lv = item.level || this.levelIndex;
				const gate = this.level.gates[lv - 1];
				if (gate) gate.unlocked = true;
				if (lv === this.levelIndex) {
					for (const pl of this.players) pl.hasKey = true;
				}
				took = true;
			}
			if (took) {
				item.taken = true;
				if (this.deathmatch && (item.kind === "health" || item.kind === "shells")) {
					item.respawnT = 18;
				}
				this.bus.emit("pickup:take", { ...item, playerIndex: player.id });
				if (text && !player.isBot) this.bus.emit("hud:message", {
					text,
					time: 3.5,
					playerIndex: player.id
				});
			}
		}
	}
	_exit(dt = 1 / 60) {
		const players = this.players;
		for (const g of this.level.gates) {
			// an unlocked door slides open once either player comes close, and then stays open
			const near = players.some((pl) => Math.hypot(pl.x - g.x, pl.z - g.z) < 7 && Math.abs(pl.y - g.y) < 3);
			if (g.unlocked && g.open < 1 && (g.open > 0 || near)) {
				if (g.open === 0) this.bus.emit("gate:open", g);
				g.open = Math.min(1, g.open + dt * .55);
			}
		}
	}
	// ============================================================================
	// Online Co-op & 4P Deathmatch Host Serialization & Guest Sync
	// ============================================================================
	serializeNetState() {
		const r2 = (n) => Math.round((n || 0) * 100) / 100;
		const r3 = (n) => Math.round((n || 0) * 1000) / 1000;
		const packPlayer = (pl, wp, sw, hp) => [
			r3(pl.x),
			r3(pl.y),
			r3(pl.z),
			r2(pl.vx),
			r2(pl.vy),
			r2(pl.vz),
			r3(pl.yaw),
			r3(pl.pitch),
			Math.round(pl.health),
			Math.round(pl.shells),
			pl.alive ? 1 : 0,
			pl.hasKey ? 1 : 0,
			r2(pl.wingEnergy),
			pl.wingFlying ? 1 : 0,
			r2(pl.burnT),
			pl.kills || 0,
			r2(pl.respawnT),
			wp.phase || "ready",
			r2(wp.t),
			r2(sw.t),
			hp.phase || "idle",
			r2(hp.x),
			r2(hp.y),
			r2(hp.z),
			hp.target?.netId || 0,
			r2(hp.cooldown),
			pl.bloodyBoots > .05 ? r2(pl.bloodyBoots) : 0,
			pl.limbMask || 0,
			r2(pl.crawlBlend || 0),
			r2(pl.hurtFlash || 0),
			pl.limbsSevered || 0,
			r2(pl.slowMoStrength || 0),
			r2(pl.slowMoBubble || 0),
			pl.deaths || 0,
			pl.isBot ? 1 : 0,
			hp.carry ? [hp.carry.type, hp.carry.part, r2(hp.carry.seed || 0)] : 0,
			hp.thrown ? [hp.thrown.type, hp.thrown.part, r2(hp.thrown.seed || 0)] : 0
		];
		const p1 = this.player;
		const p2 = this.player2;
		const packedPlayers = this.activeSlots.map((slot) => [
			slot,
			...packPlayer(this.allPlayers[slot], this.allWeapons[slot], this.allSwords[slot], this.allHarpoons[slot])
		]);
		const enemies = [];
		for (let i = 0; i < this.enemies.length; i++) {
			const e = this.enemies[i];
			if (!e.netId) continue;
			if (this.deathmatch) {
				if (e.homeLevel !== this.levelIndex) continue;
			} else {
				const d1 = Math.abs(e.x - p1.x) + Math.abs(e.z - p1.z);
				const d2 = Math.abs(e.x - p2.x) + Math.abs(e.z - p2.z);
				const isBoss = e.type === "satan";
				if (!isBoss && e.alive && !e.slumped && !e.alert && e.state === "idle" && Math.min(d1, d2) > 95) continue;
			}
			let severMask = 0;
			let armorMask = 0;
			for (let k = 0; k < PART_NAMES.length; k++) {
				const pt = e.parts[PART_NAMES[k]];
				if (pt?.severed) severMask |= 1 << k;
				if (pt?.armorBroken) armorMask |= 1 << k;
			}
			const wingMask = (e.wingLost?.L ? 1 : 0) | (e.wingLost?.R ? 2 : 0);
			enemies.push([
				e.netId,
				r2(e.x),
				r2(e.y),
				r2(e.z),
				r2(e.yaw),
				r2(e.pitch),
				r2(e.leapY || 0),
				e.alive ? 1 : 0,
				e.gibbed ? 1 : 0,
				e.slumped ? 1 : 0,
				e.state || "idle",
				r2(e.walkPhase || 0),
				r2(e.speedNow || 0),
				r2(e.hurtFlash || 0),
				r2(e.attackT || 0),
				Math.round(e.parts?.torso?.hp || 0),
				severMask,
				armorMask,
				wingMask,
				r2(e.deathT || 0),
				r2(e.flapPhase || 0),
				e.alert ? 1 : 0,
				e.alert && typeof e.targetPlayerId === "number" ? e.targetPlayerId : -1
			]);
		}
		const removedIds = [];
		for (const [netId, e] of this._enemyByNetId) {
			if (e.removed && (!this.deathmatch || e.homeLevel === this.levelIndex)) removedIds.push(netId);
		}
		const projectiles = [];
		for (let i = 0; i < this.projectiles.list.length; i++) {
			const pr = this.projectiles.list[i];
			projectiles.push([
				pr.id,
				pr.kind,
				r2(pr.x),
				r2(pr.y),
				r2(pr.z),
				r2(pr.vx),
				r2(pr.vy),
				r2(pr.vz),
				r2(pr.life),
				r2(pr.stalLen || 0),
				r2(pr.stalR || 0)
			]);
		}
		const shockwaves = [];
		for (let i = 0; i < this.projectiles.shockwaves.length; i++) {
			const sw = this.projectiles.shockwaves[i];
			shockwaves.push([sw.id, r2(sw.x), r2(sw.y), r2(sw.z), r2(sw.radius), r2(sw.maxRadius), sw.color || "crimson"]);
		}
		const takenPickups = [];
		for (let i = 0; i < this.pickups.length; i++) {
			if (this.pickups[i].taken) takenPickups.push(this.pickups[i].id);
		}
		const gates = (this.level.gates || []).map((g) => [g.unlocked ? 1 : 0, Math.round((g.open || 0) * 100)]);
		return {
			t: r2(this.time),
			lv: this.levelIndex,
			st: this.state,
			sm: this.deathmatch ? 0 : r2(this.slowMoStrength),
			ts: this.deathmatch ? 1 : r2(this.timeScale),
			lk: this.levelKills,
			p1: packPlayer(p1, this.weapon, this.sword, this.harpoon),
			p2: packPlayer(p2, this.weapon2, this.sword2, this.harpoon2),
			pl: packedPlayers,
			dm: this.deathmatch ? {
				t: r2(this.dmTimer),
				sd: this.dmSuddenDeath ? 1 : 0,
				w: this.dmWinner,
				mo: this.dmMatchOver ? 1 : 0,
				st: this.dmStandings.length ? this.dmStandings : this.getDeathmatchStandings(),
				bs: this.botSlots,
				kl: this.dmKillLimit,
				md: this.dmMatchDuration
			} : null,
			e: enemies,
			rm: removedIds,
			pr: projectiles,
			sw: shockwaves,
			pk: takenPickups,
			g: gates,
			ch: [this.godMode ? 1 : 0, this.infAmmo ? 1 : 0, this.infHealth ? 1 : 0, this.infFly ? 1 : 0, this.infSlowMo ? 1 : 0],
			cs: this.cutscene ? {
				k: this.cutscene.kind,
				r: r2(this.cutscene.red),
				f: r2(this.cutscene.fade),
				sh: r2(this.cutscene.shake),
				v: this.cutscene.victimIndex ?? 0,
				l: this.cutscene.landed ? 1 : 0,
				s: this.cutscene.satan && !this.cutscene.satan.removed ? [
					r2(this.cutscene.satan.x),
					r2(this.cutscene.satan.y),
					r2(this.cutscene.satan.z),
					r2(this.cutscene.satan.yaw),
					this.cutscene.satan.attackKind || "",
					r2(this.cutscene.satan.attackT || 0)
				] : null
			} : null,
			ex: this.deathmatch ? null : this.allExecs.map((sys) => {
				const a = sys.active;
				if (!a || !a.enemy?.netId) return null;
				return [
					a.enemy.netId,
					a.kind,
					r2(a.t),
					r2(a.dur),
					a.isThirdPerson ? 1 : 0,
					r2(a.standD || 1),
					r2(a.enemyScale || 1),
					a.enemy.exec?.lastHit ?? -1,
					r2(a.enemy.exec?.hitSec ?? -1),
					a.enemy.exec?.hits ?? 0
				];
			})
		};
	}
	bindNetEvents(sendEvent) {
		const bus = this.bus;
		const r2 = (n) => Math.round((n || 0) * 100) / 100;
		const unsubs = [
			bus.on("weapon:fire", (ev) => sendEvent("weapon:fire", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("weapon:pump", (ev) => sendEvent("weapon:pump", { playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("sword:swing", (ev) => sendEvent("sword:swing", { playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("sword:hit", (ev) => sendEvent("sword:hit", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("sword:block", (ev) => sendEvent("sword:block", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("harpoon:fire", (ev) => sendEvent("harpoon:fire", { playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("harpoon:hook", (ev) => sendEvent("harpoon:hook", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("harpoon:wall", (ev) => sendEvent("harpoon:wall", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("harpoon:deflect", (ev) => sendEvent("harpoon:deflect", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("harpoon:fling", (ev) => sendEvent("harpoon:fling", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("exec:start", (ev) => sendEvent("exec:start", { kind: ev?.kind || "stab", playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("exec:hit", (ev) => sendEvent("exec:hit", { kind: ev?.kind || "stab", idx: ev?.idx ?? 0, last: !!ev?.last, x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("exec:end", (ev) => sendEvent("exec:end", { kind: ev?.kind || "stab", playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("world:slowmo", (ev) => sendEvent("world:slowmo", { active: !!ev?.active, scale: r2(ev?.scale || 1), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("pellet:wall", (ev) => sendEvent("pellet:wall", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), nx: r2(ev?.nx), ny: r2(ev?.ny), nz: r2(ev?.nz) })),
			bus.on("enemy:alert", (ev) => sendEvent("enemy:alert", { netId: ev?.netId || 0, type: ev?.type || "ghoul", x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), targetPlayerId: typeof ev?.targetPlayerId === "number" ? ev.targetPlayerId : -1 })),
			bus.on("enemy:attack", (ev) => {
				const e = ev?.enemy || ev;
				sendEvent("enemy:attack", { netId: e?.netId || 0, type: e?.type || "ghoul", kind: ev?.kind || "claw", x: r2(e?.x), y: r2(e?.y), z: r2(e?.z) });
			}),
			bus.on("enemy:pain", (ev) => {
				const e = ev?.enemy || ev;
				sendEvent("enemy:pain", { netId: e?.netId || 0, type: e?.type || "ghoul", x: r2(ev?.x ?? e?.x), y: r2(ev?.y ?? e?.y), z: r2(ev?.z ?? e?.z) });
			}),
			bus.on("enemy:die", (ev) => sendEvent("enemy:die", { netId: ev?.enemy?.netId || 0, x: r2(ev?.enemy?.x), y: r2(ev?.enemy?.y), z: r2(ev?.enemy?.z), gibbed: !!ev?.enemy?.gibbed })),
			bus.on("enemy:gib", (ev) => sendEvent("enemy:gib", { netId: ev?.enemy?.netId || 0, x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("enemy:splat", (ev) => sendEvent("enemy:splat", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("enemy:crash", (ev) => sendEvent("enemy:crash", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("enemy:charge", (ev) => sendEvent("enemy:charge", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("enemy:roar", (ev) => sendEvent("enemy:roar", { type: ev?.type || "satan", x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), cutscene: !!ev?.cutscene })),
			bus.on("stalactite:crack", (ev) => sendEvent("stalactite:crack", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("stalactite:shatter", (ev) => sendEvent("stalactite:shatter", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("prop:grab", (ev) => sendEvent("prop:grab", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("prop:throw", (ev) => sendEvent("prop:throw", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("pickup:take", (ev) => sendEvent("pickup:take", { id: ev?.id, kind: ev?.kind || "shells", x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("player:hurt", (ev) => sendEvent("player:hurt", { dmg: r2(ev?.dmg), rel: r2(ev?.rel), health: r2(ev?.health), kind: ev?.kind || "melee", playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("player:hitconfirm", (ev) => {
				if (typeof ev?.playerIndex === "number") sendEvent("player:hitconfirm", { critical: !!ev?.critical, playerIndex: ev.playerIndex });
			}),
			bus.on("player:sever", (ev) => sendEvent("player:sever", { playerIndex: ev?.playerIndex ?? 0, attackerIndex: ev?.attackerIndex ?? -1, part: ev?.part || "armL", x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), caught: !!ev?.caught })),
			bus.on("player:eliminated", (ev) => sendEvent("player:eliminated", { playerIndex: ev?.playerIndex ?? 0, killerIndex: ev?.killerIndex ?? -1, aliveCount: ev?.aliveCount ?? 0, disconnected: !!ev?.disconnected, respawnT: r2(ev?.respawnT || 0) })),
			bus.on("player:respawn", (ev) => sendEvent("player:respawn", { playerIndex: ev?.playerIndex ?? 0, isBot: !!ev?.isBot, x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("dm:gameover", (ev) => sendEvent("dm:gameover", { winner: ev?.winner ?? -1, standings: ev?.standings || [], duration: r2(ev?.duration || 0), reason: ev?.reason || "kills", killLimit: ev?.killLimit || this.dmKillLimit })),
			bus.on("player:ignite", (ev) => sendEvent("player:ignite", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("player:scream", (ev) => sendEvent("player:scream", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("player:wingFlap", (ev) => sendEvent("player:wingFlap", { playerIndex: ev?.playerIndex ?? 0, takeoff: !!ev?.takeoff, holdingFly: !!ev?.holdingFly, speedMult: r2(ev?.speedMult || 1) })),
			bus.on("player:land", (ev) => {
				if (ev?.heavyFlightLand || ev?.fromFlight) sendEvent("player:land", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), speed: r2(ev?.speed || 10), dropHeight: r2(ev?.dropHeight || 3), fromFlight: !!ev?.fromFlight, heavyFlightLand: !!ev?.heavyFlightLand, intensity: r2(ev?.intensity || .7), playerIndex: ev?.playerIndex ?? 0 });
			}),
			bus.on("player:die", (ev) => sendEvent("player:die", { playerIndex: ev?.playerIndex ?? 0, x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("blood:splat", (ev) => sendEvent("blood:splat", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), size: r2(ev?.size || .7) })),
			bus.on("blood:wallsplat", (ev) => sendEvent("blood:wallsplat", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), nx: r2(ev?.nx), nz: r2(ev?.nz), size: r2(ev?.size || .7) })),
			bus.on("crate:smash", (ev) => sendEvent("crate:smash", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("lava:burn", (ev) => sendEvent("lava:burn", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("acid:sizzle", (ev) => sendEvent("acid:sizzle", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("projectile:impact", (ev) => sendEvent("projectile:impact", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z), nx: r2(ev?.nx), ny: r2(ev?.ny), nz: r2(ev?.nz), kind: ev?.kind || "arrow" })),
			bus.on("cutscene:start", (ev) => sendEvent("cutscene:start", { kind: ev?.kind || "hell", playerIndex: ev?.playerIndex ?? 0 })),
			bus.on("cutscene:fire", (ev) => sendEvent("cutscene:fire", { x: r2(ev?.x), y: r2(ev?.y), z: r2(ev?.z) })),
			bus.on("cutscene:end", (ev) => sendEvent("cutscene:end", { kind: ev?.kind || "hell" })),
			bus.on("hud:message", (ev) => {
				if (ev?.text && (ev.playerIndex == null || ev.playerIndex >= 1)) {
					sendEvent("hud:message", { text: String(ev.text).slice(0, 120), time: r2(ev.time || 2.5), playerIndex: ev.playerIndex ?? null });
				}
			}),
			bus.on("level:complete", (ev) => sendEvent("level:complete", { level: ev?.level || this.levelIndex })),
			bus.on("game:won", () => sendEvent("game:won", {}))
		];
		return () => {
			for (const off of unsubs) off();
		};
	}
	applyNetState(snap) {
		if (!snap || this.onlineRole !== "guest") return;
		if (typeof snap.t === "number") this.time = snap.t;
		if (typeof snap.lv === "number" && snap.lv !== this.levelIndex) {
			this._enterLevel(snap.lv, false);
		}
		if (snap.dm && typeof snap.dm === "object") {
			this.dmTimer = typeof snap.dm.t === "number" ? snap.dm.t : this.dmTimer;
			this.dmSuddenDeath = !!snap.dm.sd;
			this.dmWinner = typeof snap.dm.w === "number" ? snap.dm.w : -1;
			this.dmMatchOver = !!snap.dm.mo;
			if (Array.isArray(snap.dm.st)) this.dmStandings = snap.dm.st;
			if (Array.isArray(snap.dm.bs)) this.botSlots = snap.dm.bs;
			if (typeof snap.dm.kl === "number") this.dmKillLimit = snap.dm.kl;
			if (typeof snap.dm.md === "number") this.dmMatchDuration = snap.dm.md;
		}
		if (typeof snap.st === "string") {
			const prevState = this.state;
			this.state = snap.st;
			if (prevState === "playing" && snap.st === "dead") {
				const me = this.localPlayer || this.allPlayers?.[this.localSlot] || this.player;
				this.bus.emit("player:die", { playerIndex: this.localSlot, x: me?.x ?? 0, y: me?.y ?? 0, z: me?.z ?? 0 });
			} else if (prevState === "playing" && snap.st === "won") this.bus.emit("game:won");
		}
		if (this.deathmatch) {
			this.slowMoStrength = 0;
			this.timeScale = 1;
		} else {
			if (typeof snap.sm === "number") this.slowMoStrength = snap.sm;
			if (typeof snap.ts === "number") this.timeScale = Math.max(.1, Math.min(1, snap.ts));
		}
		if (snap.lk && typeof snap.lk === "object") this.levelKills = { ...snap.lk };
		if (Array.isArray(snap.ch) && snap.ch.length >= 5) {
			this.godMode = !this.deathmatch && !!snap.ch[0];
			this.infAmmo = !this.deathmatch && !!snap.ch[1];
			this.infHealth = !this.deathmatch && !!snap.ch[2];
			this.infFly = !this.deathmatch && !!snap.ch[3];
			this.infSlowMo = !this.deathmatch && !!snap.ch[4];
		}

		const applyPlayerMeta = (slot, arr) => {
			if (!Array.isArray(arr) || arr.length < 25) return null;
			const pl = this.allPlayers[slot];
			const wp = this.allWeapons[slot];
			const sw = this.allSwords[slot];
			const hp = this.allHarpoons[slot];
			if (!pl || !wp || !sw || !hp) return null;
			const isLocal = slot === this.localSlot;
			const [x, y, z, vx, vy, vz, yaw, pitch, health, shells, alive, hasKey, wingEnergy, wingFlying, burnT, kills, respawnT, wpPhase, wpT, swT, hpPhase, hpX, hpY, hpZ, hpTargetId, hpCd, bloodyBoots, limbMask, crawlBlend, hurtFlash, limbsSevered, slowMoStrength, slowMoBubble, deaths, isBot, hpCarryRaw, hpThrownRaw] = arr;
			const wasAlive = pl.alive;
			pl.health = health;
			pl.shells = shells;
			pl.alive = !!alive;
			pl.hasKey = !!hasKey;
			if (typeof limbMask === "number") pl.setLimbMask(limbMask);
			if (typeof hurtFlash === "number") pl.hurtFlash = Math.max(pl.hurtFlash || 0, hurtFlash);
			if (typeof limbsSevered === "number") pl.limbsSevered = limbsSevered;
			if (typeof deaths === "number") pl.deaths = deaths;
			if (typeof isBot === "number") pl.isBot = !!isBot;
			if (!isLocal) {
				pl.wingEnergy = wingEnergy;
				pl.wingFlying = !!wingFlying;
				pl.vx = vx;
				pl.vy = vy;
				pl.vz = vz;
				if (typeof crawlBlend === "number") pl.crawlBlend = crawlBlend;
				if (typeof slowMoStrength === "number") {
					pl.slowMoStrength = slowMoStrength;
					pl.slowMoScale = Math.max(.2, 1 - slowMoStrength * .72);
				}
				if (typeof slowMoBubble === "number") pl.slowMoBubble = slowMoBubble;
			} else {
				pl.wingEnergy += (wingEnergy - pl.wingEnergy) * .35;
				if (pl.isCrawling) pl.wingFlying = false;
				if (!wasAlive && pl.alive) {
					pl.x = x;
					pl.y = y;
					pl.z = z;
					pl.vx = 0;
					pl.vy = 0;
					pl.vz = 0;
					pl.deathT = 0;
				}
			}
			pl.burnT = burnT;
			pl.kills = kills;
			pl.respawnT = respawnT;
			pl.bloodyBoots = bloodyBoots || 0;
			wp.phase = wpPhase || "ready";
			wp.t = wpT || 0;
			sw.t = typeof swT === "number" ? swT : -1;
			hp.phase = hpPhase || "idle";
			hp.x = hpX || 0;
			hp.y = hpY || 0;
			hp.z = hpZ || 0;
			hp.cooldown = hpCd || 0;
			hp.target = hpTargetId ? this._enemyByNetId.get(hpTargetId) || null : null;
			const syncCarrySlot = (cur, raw) => {
				if (!Array.isArray(raw) || raw.length < 2) return null;
				const [cType, cPart, cSeed = 0] = raw;
				if (cur && cur.type === cType && cur.part === cPart && (cur.seed || 0) === cSeed) return cur;
				return { type: cType, part: cPart, seed: cSeed, dmg: .6 };
			};
			if (hpCarryRaw !== undefined) hp.carry = syncCarrySlot(hp.carry, hpCarryRaw);
			if (hpThrownRaw !== undefined) hp.thrown = syncCarrySlot(hp.thrown, hpThrownRaw);
			const tgt = { x, y, z, vx, vy, vz, yaw, pitch };
			this._netTgts[slot] = tgt;
			if (!this._netInits[slot]) {
				this._netInits[slot] = true;
				pl.x = x;
				pl.y = y;
				pl.z = z;
				pl.yaw = yaw;
				pl.pitch = pitch;
			}
			return tgt;
		};

		if (Array.isArray(snap.pl) && snap.pl.length > 0) {
			const slots = [];
			for (let i = 0; i < snap.pl.length; i++) {
				const row = snap.pl[i];
				if (!Array.isArray(row) || row.length < 26) continue;
				const slot = row[0];
				if (slot >= 0 && slot < 4) {
					slots.push(slot);
					applyPlayerMeta(slot, row.slice(1));
				}
			}
			if (slots.length > 0) {
				this.activeSlots = slots;
				this.playerCount = slots.length;
			}
		} else {
			applyPlayerMeta(0, snap.p1);
			applyPlayerMeta(1, snap.p2);
		}
		this._netP1Tgt = this._netTgts[0];
		this._netP2Tgt = this._netTgts[1];

		// Sync gates
		if (Array.isArray(snap.g) && this.level.gates) {
			for (let i = 0; i < Math.min(snap.g.length, this.level.gates.length); i++) {
				const g = this.level.gates[i];
				const sg = snap.g[i];
				if (!Array.isArray(sg)) continue;
				g.unlocked = !!sg[0];
				g.open = Math.max(0, Math.min(1, (sg[1] || 0) / 100));
			}
		}

		// Sync pickups (supports respawning pickups in Deathmatch)
		if (Array.isArray(snap.pk)) {
			const takenSet = new Set(snap.pk);
			for (let i = 0; i < this.pickups.length; i++) {
				const it = this.pickups[i];
				if (!it.taken && takenSet.has(it.id)) {
					it.taken = true;
					// Attribute fallback snapshot pickup to whichever player is actually next to it (never blindly localSlot)
					let takerIdx = -1;
					let bestD = 4.5;
					const pls = this.players || [];
					for (let j = 0; j < pls.length; j++) {
						const pl = pls[j];
						if (!pl || !pl.alive) continue;
						const d = Math.hypot((pl.x ?? 0) - it.x, (pl.z ?? 0) - it.z);
						if (d < bestD) {
							bestD = d;
							takerIdx = pl.id;
						}
					}
					this.bus.emit("pickup:take", { ...it, playerIndex: takerIdx });
				} else if (it.taken && !takenSet.has(it.id)) {
					it.taken = false;
					this.bus.emit("pickup:spawn", it);
				}
			}
		}

		// Sync removed enemies
		if (Array.isArray(snap.rm)) {
			for (let i = 0; i < snap.rm.length; i++) {
				const e = this._enemyByNetId.get(snap.rm[i]);
				if (e && !e.removed) {
					e.removed = true;
					e.alive = false;
				}
			}
		}

		// Sync active enemies
		if (Array.isArray(snap.e)) {
			for (let i = 0; i < snap.e.length; i++) {
				const row = snap.e[i];
				if (!Array.isArray(row) || row.length < 20) continue;
				const [netId, x, y, z, yaw, pitch, leapY, alive, gibbed, slumped, state, walkPhase, speedNow, hurtFlash, attackT, torsoHp, severMask, armorMask, wingMask, deathT, flapPhase, alertFlag, targetPlayerId] = row;
				const e = this._enemyByNetId.get(netId);
				if (!e) continue;
				const wasAlive = e.alive;
				if (!e._netInit) {
					e._netInit = true;
					e.x = x;
					e.y = y;
					e.z = z;
					e.yaw = yaw;
					e.pitch = pitch;
					e.leapY = leapY;
				}
				e._netTgt = { x, y, z, yaw, pitch, leapY };
				e.alive = !!alive;
				e.gibbed = !!gibbed;
				e.slumped = !!slumped;
				if (e.slumped && !e.slumpDrop) e.slumpDrop = .42;
				e.state = state;
				e.walkPhase = walkPhase;
				e.speedNow = speedNow;
				e.hurtFlash = Math.max(e.hurtFlash || 0, hurtFlash);
				e.attackT = attackT;
				e.deathT = deathT;
				if (typeof flapPhase === "number") e.flapPhase = flapPhase;
				if (typeof alertFlag === "number") e.alert = !!alertFlag;
				if (typeof targetPlayerId === "number") e.targetPlayerId = targetPlayerId;
				if (e.parts?.torso) e.parts.torso.hp = torsoHp;
				for (let k = 0; k < PART_NAMES.length; k++) {
					const name = PART_NAMES[k];
					const pt = e.parts[name];
					if (!pt) continue;
					const wantSev = !!(severMask & (1 << k));
					if (wantSev && !pt.severed) {
						pt.severed = true;
						pt.hp = 0;
						this.bus.emit("enemy:sever", { enemy: e, part: name });
					}
					const wantArm = !!(armorMask & (1 << k));
					if (wantArm && !pt.armorBroken) {
						pt.armorBroken = true;
						pt.armor = 0;
						this.bus.emit("enemy:armorBreak", { enemy: e, part: name, x: e.x, z: e.z });
					}
				}
				if (e.wingLost) {
					const wantL = !!(wingMask & 1);
					const wantR = !!(wingMask & 2);
					if (wantL && !e.wingLost.L) {
						e.wingLost.L = true;
						this.bus.emit("enemy:wingLost", { enemy: e, side: "L" });
					}
					if (wantR && !e.wingLost.R) {
						e.wingLost.R = true;
						this.bus.emit("enemy:wingLost", { enemy: e, side: "R" });
					}
				}
				if (wasAlive && !e.alive && !e._netDeathEmitted) {
					e._netDeathEmitted = true;
					this.bus.emit("enemy:die", { enemy: e });
				}
			}
		}

		// Sync projectiles by id
		if (Array.isArray(snap.pr)) {
			const seenIds = new Set();
			for (let i = 0; i < snap.pr.length; i++) {
				const row = snap.pr[i];
				if (!Array.isArray(row) || row.length < 9) continue;
				const [id, kind, x, y, z, vx, vy, vz, life, stalLen, stalR] = row;
				seenIds.add(id);
				let pr = this.projectiles.list.find((p) => p.id === id);
				if (!pr) {
					pr = { id, kind, shape: kind, x, y, z, vx, vy, vz, life, dmg: 0, owner: null, gravity: 0 };
					if (kind === "stalactite") {
						pr.stalLen = stalLen || 2.8;
						pr.stalR = stalR || .48;
					}
					this.projectiles.list.push(pr);
					this.bus.emit("projectile:spawn", pr);
				} else {
					pr.x = x;
					pr.y = y;
					pr.z = z;
					pr.vx = vx;
					pr.vy = vy;
					pr.vz = vz;
					pr.life = life;
				}
			}
			for (let i = this.projectiles.list.length - 1; i >= 0; i--) {
				const pr = this.projectiles.list[i];
				if (!seenIds.has(pr.id)) {
					this.bus.emit("projectile:remove", pr.id);
					this.projectiles.list.splice(i, 1);
				}
			}
		}

		// Sync shockwaves by id
		if (Array.isArray(snap.sw)) {
			const seenSw = new Set();
			for (let i = 0; i < snap.sw.length; i++) {
				const row = snap.sw[i];
				if (!Array.isArray(row) || row.length < 7) continue;
				const [id, x, y, z, radius, maxRadius, color] = row;
				seenSw.add(id);
				let sw = this.projectiles.shockwaves.find((s) => s.id === id);
				if (!sw) {
					sw = { id, x, y, z, radius, maxRadius, speed: 12, dmg: 0, color, hitPlayer: false, hitPlayers: new Set(), owner: null };
					this.projectiles.shockwaves.push(sw);
					this.bus.emit("shockwave:spawn", sw);
				} else {
					sw.radius = radius;
				}
			}
			for (let i = this.projectiles.shockwaves.length - 1; i >= 0; i--) {
				const sw = this.projectiles.shockwaves[i];
				if (!seenSw.has(sw.id)) {
					this.bus.emit("shockwave:remove", sw.id);
					this.projectiles.shockwaves.splice(i, 1);
				}
			}
		}

		// Sync active assassinations for both players in online co-op
		if (!this.deathmatch && Array.isArray(snap.ex)) {
			for (let i = 0; i < this.enemies.length; i++) {
				if (this.enemies[i].exec) this.enemies[i].exec = null;
			}
			for (let s = 0; s < this.allExecs.length; s++) {
				const row = snap.ex[s];
				const sys = this.allExecs[s];
				if (!Array.isArray(row) || row.length < 5) {
					sys.active = null;
					continue;
				}
				const [eNetId, kind, t, dur, isTp, standD, enemyScale, lastHit, hitSec, hits] = row;
				const enemy = this._enemyByNetId.get(eNetId) || null;
				if (!enemy) {
					sys.active = null;
					continue;
				}
				const prev = sys.active;
				if (prev && prev.enemy === enemy && prev.kind === kind) {
					prev.t = t;
					prev.dur = dur || prev.dur;
					prev.isThirdPerson = !!isTp;
					prev.standD = standD || prev.standD;
					prev.enemyScale = enemyScale || prev.enemyScale;
				} else {
					sys.active = {
						enemy,
						kind,
						isThirdPerson: !!isTp,
						t,
						dur: dur || 1.2,
						standD: standD || 1,
						enemyScale: enemyScale || 1
					};
				}
				const p = Math.min(1, t / Math.max(.01, dur || 1.2));
				enemy.exec = {
					kind,
					t: p,
					sec: t,
					lastHit: lastHit ?? -1,
					hitSec: hitSec ?? -1,
					hits: hits ?? 0
				};
			}
		}

		// Sync Heaven->Hell cutscene state for online co-op guests
		if (snap.cs && typeof snap.cs === "object") {
			if (!this.cutscene) {
				this.cutscene = { kind: snap.cs.k || "hell", t: 0, satan: null, victimIndex: snap.cs.v ?? 0, red: 0, fade: 0, shake: 0, landed: false };
			}
			this.cutscene.red = snap.cs.r || 0;
			this.cutscene.fade = snap.cs.f || 0;
			this.cutscene.shake = snap.cs.sh || 0;
			this.cutscene.victimIndex = snap.cs.v ?? 0;
			this.cutscene.landed = !!snap.cs.l;
			if (Array.isArray(snap.cs.s) && snap.cs.s.length >= 6) {
				const [sx, sy, sz, syaw, ak, at] = snap.cs.s;
				let s = this.cutscene.satan;
				if (!s || s.removed) {
					s = createEnemy("satan", sx, sz, syaw);
					s.homeLevel = 4;
					s.ai = null;
					s.cutscene = true;
					s.leapY = 0;
					s.y = sy;
					this.enemies.push(s);
					this.bus.emit("enemy:spawn", s);
					this.cutscene.satan = s;
				}
				s._netTgt = { x: sx, y: sy, z: sz, yaw: syaw, pitch: 0, leapY: 0 };
				s.attackKind = ak || null;
				s.attackT = at || 0;
			} else if (this.cutscene.satan && !this.cutscene.satan.removed) {
				this.cutscene.satan.alive = false;
				this.cutscene.satan.removed = true;
			}
		} else if (this.cutscene) {
			if (this.cutscene.satan && !this.cutscene.satan.removed) {
				this.cutscene.satan.alive = false;
				this.cutscene.satan.removed = true;
			}
			this.cutscene = null;
		}
	}
	applyNetEvent(kind, data) {
		if (this.onlineRole !== "guest" || !kind) return;
		const d = data || {};
		if (kind === "enemy:alert") {
			const e = d.netId ? this._enemyByNetId.get(d.netId) : null;
			if (e) {
				e.alert = true;
				if (typeof d.targetPlayerId === "number") e.targetPlayerId = d.targetPlayerId;
				this.bus.emit("enemy:alert", e);
			} else {
				this.bus.emit("enemy:alert", { id: d.netId || 0, type: d.type || "ghoul", x: d.x || 0, y: d.y || 0, z: d.z || 0, targetPlayerId: typeof d.targetPlayerId === "number" ? d.targetPlayerId : -1 });
			}
			return;
		}
		if (kind === "enemy:attack") {
			const e = d.netId ? this._enemyByNetId.get(d.netId) : null;
			this.bus.emit("enemy:attack", {
				enemy: e || { id: d.netId || 0, type: d.type || "ghoul", x: d.x || 0, y: d.y || 0, z: d.z || 0 },
				kind: d.kind || "claw"
			});
			return;
		}
		if (kind === "enemy:pain") {
			const e = d.netId ? this._enemyByNetId.get(d.netId) : null;
			this.bus.emit("enemy:pain", e || { id: d.netId || 0, type: d.type || "ghoul", x: d.x || 0, y: d.y || 0, z: d.z || 0 });
			return;
		}
		if (kind === "pickup:take") {
			const it = d.id != null ? this.pickups.find((p) => p.id === d.id) : null;
			if (it) {
				if (it.taken) return;
				it.taken = true;
				this.bus.emit("pickup:take", { ...it, playerIndex: typeof d.playerIndex === "number" ? d.playerIndex : -1 });
			} else {
				this.bus.emit("pickup:take", { kind: d.kind || "shells", x: d.x || 0, y: d.y || 0, z: d.z || 0, playerIndex: typeof d.playerIndex === "number" ? d.playerIndex : -1 });
			}
			return;
		}
		if (kind === "enemy:die") {
			const e = d.netId ? this._enemyByNetId.get(d.netId) : null;
			if (e && !e._netDeathEmitted) {
				e._netDeathEmitted = true;
				e.alive = false;
				e.gibbed = !!d.gibbed;
				this.bus.emit("enemy:die", { enemy: e });
			}
			if (typeof d.x === "number") this.particles.blood(d.x, (d.y || 0) + 1, d.z, 0, 2.4, 0, 18, 3.2, 1.3);
			return;
		}
		if (kind === "enemy:gib") {
			const e = d.netId ? this._enemyByNetId.get(d.netId) : null;
			this.bus.emit("enemy:gib", { x: d.x || 0, y: d.y || 0, z: d.z || 0, enemy: e });
			this.particles.blood(d.x || 0, (d.y || 0) + 1, d.z || 0, 0, 3.6, 0, 30, 4.2, 1.6);
			return;
		}
		if (kind === "pellet:wall") {
			this.particles.sparks(d.x || 0, d.y || 0, d.z || 0, (d.nx || 0) * .8, (d.ny || 0) * .8 + .3, (d.nz || 0) * .8, 5);
			this.bus.emit("pellet:wall", d);
			return;
		}
		if (kind === "player:sever") {
			const pl = this.allPlayers[d.playerIndex ?? 0];
			if (pl && pl.limbs?.[d.part]) {
				pl.limbs[d.part].severed = true;
				pl.limbs[d.part].hp = 0;
			}
			if (typeof d.x === "number") {
				this.particles.blood(d.x, d.y || 1, d.z || 0, 0, 1.2, 0, 22, 5.2, 2.1);
				this.particles.bloodClots(d.x, d.y || 1, d.z || 0, 0, 1.4, 0, 5, 4.4, 1.8);
				if (!d.caught) {
					this.gibs.spawn({
						kind: "flesh",
						part: d.part || "armL",
						type: "player",
						x: d.x,
						y: d.y || 1,
						z: d.z || 0,
						vx: (Math.random() - .5) * 4,
						vy: 3 + Math.random() * 2,
						vz: (Math.random() - .5) * 4,
						size: .26,
						radius: .24
					});
				}
			}
			this.bus.emit("player:sever", d);
			return;
		}
		if (kind === "dm:gameover") {
			this.dmWinner = d.winner ?? -1;
			this.dmStandings = Array.isArray(d.standings) ? d.standings : [];
			this.dmMatchOver = true;
			this.state = "won";
			this.bus.emit("dm:gameover", d);
			return;
		}
		if (kind === "player:land") {
			const idx = typeof d.playerIndex === "number" ? d.playerIndex : -1;
			// Guest already predicted & emitted its own landing locally in stepGuest
			if (idx === this.localSlot) return;
			const pl = this.allPlayers[idx] || this.player;
			this.bus.emit("player:land", { ...d, playerIndex: idx, player: pl });
			return;
		}
		if (kind === "player:wingFlap") {
			const idx = typeof d.playerIndex === "number" ? d.playerIndex : -1;
			// Guest already predicted & emitted its own wing flaps locally in stepGuest
			if (idx === this.localSlot) return;
			const pl = this.allPlayers[idx] || this.player;
			this.bus.emit("player:wingFlap", { ...d, playerIndex: idx, player: pl });
			return;
		}
		if (kind === "player:hurt") {
			const idx = d.playerIndex ?? 0;
			const target = this.allPlayers[idx] || this.player;
			target.hurtFlash = .24;
			if (idx === this.localSlot) {
				target.kickPitch += .04 + (d.dmg || 0) * .002;
				target.kickRoll += (Math.random() - .5) * .12;
			}
			this.bus.emit("player:hurt", {
				dmg: d.dmg || 0,
				rel: d.rel || 0,
				health: d.health ?? target.health,
				src: null,
				kind: d.kind || "melee",
				playerIndex: idx,
				player: target
			});
			return;
		}
		this.bus.emit(kind, d);
	}
	stepGuest(dt, localInput) {
		const simDt = dt * (this.deathmatch || this.coop ? 1 : this.timeScale);
		this.time += simDt;
		const hasInfFly = !this.deathmatch && (this.godMode || this.infFly);
		const hasInfSlowMo = !this.deathmatch && (this.godMode || this.infSlowMo);
		const localSlot = this.localSlot;
		const me = this.allPlayers[localSlot] || this.player2;
		const myExec = this.allExecs[localSlot]?.active;
		if (this.deathmatch && me) {
			const maxSec = HARPOON_CFG.dmSlowMoMaxSeconds || 2.2;
			const minCharge = HARPOON_CFG.dmSlowMoMinCharge || .25;
			const rechargeRate = HARPOON_CFG.dmSlowMoRechargeRate || .42;
			const targetScale = HARPOON_CFG.dmSlowMoScale || .38;
			if (typeof me.dmSlowMoCharge !== "number") me.dmSlowMoCharge = maxSec;
			const myHp = this.allHarpoons[localSlot];
			const canAim = me.alive && this.state === "playing" && !myExec && me.canUseShotgun && !localInput?.disengage;
			const aimingNow = canAim && !!localInput?.harpoon && (
				myHp?.phase === "aiming" ||
				(myHp?.phase === "idle" && (myHp.cooldown || 0) <= 0)
			);
			const hasCharge = me.slowMoHeld ? me.dmSlowMoCharge > 0 : me.dmSlowMoCharge >= minCharge;
			const wantBubble = aimingNow && hasCharge;
			if (wantBubble) me.dmSlowMoCharge = Math.max(0, me.dmSlowMoCharge - dt);
			else if (!aimingNow) me.dmSlowMoCharge = Math.min(maxSec, me.dmSlowMoCharge + dt * rechargeRate);
			me.slowMoHeld = wantBubble;
			if (wantBubble) me.slowMoScale += (targetScale - (me.slowMoScale || 1)) * Math.min(1, dt * HARPOON_CFG.slowMoEaseIn);
			else {
				me.slowMoScale += (1 - (me.slowMoScale || 1)) * Math.min(1, dt * HARPOON_CFG.slowMoEaseOut);
				if (me.slowMoScale >= .995) me.slowMoScale = 1;
			}
			me.slowMoStrength = Math.max(0, Math.min(1, (1 - (me.slowMoScale || 1)) / .72));
			const targetBubble = wantBubble ? 1 : 0;
			me.slowMoBubble += (targetBubble - (me.slowMoBubble || 0)) * Math.min(1, dt * (wantBubble ? HARPOON_CFG.slowMoEaseIn : HARPOON_CFG.slowMoEaseOut));
			if (me.slowMoBubble < .005) me.slowMoBubble = 0;
		} else if (!this.deathmatch && this.coop && me) {
			if (localInput?.slowMo && !hasInfSlowMo) me.slowMoT = (me.slowMoT || 0) + dt;
			else me.slowMoT = 0;
			const buttonSlow = !!localInput?.slowMo && (hasInfSlowMo || me.slowMoT < HARPOON_CFG.slowMoMaxSeconds);
			const myHp = this.allHarpoons[localSlot];
			const aimSlow = !!(myHp?.flingHold && !localInput?.harpoonPad);
			const wantBubble = me.alive && this.state === "playing" && (buttonSlow || aimSlow);
			const wantSlow = me.alive && this.state === "playing" && (!!myExec || wantBubble);
			const targetScale = myExec ? HARPOON_CFG.slowMoExecScale : HARPOON_CFG.slowMoAimScale;
			if (wantSlow) me.slowMoScale += (targetScale - (me.slowMoScale || 1)) * Math.min(1, dt * HARPOON_CFG.slowMoEaseIn);
			else {
				me.slowMoScale += (1 - (me.slowMoScale || 1)) * Math.min(1, dt * HARPOON_CFG.slowMoEaseOut);
				if (me.slowMoScale >= .995) me.slowMoScale = 1;
			}
			me.slowMoStrength = Math.max(0, Math.min(1, (1 - (me.slowMoScale || 1)) / .72));
			const targetBubble = wantBubble ? 1 : 0;
			me.slowMoBubble += (targetBubble - (me.slowMoBubble || 0)) * Math.min(1, dt * (wantBubble ? HARPOON_CFG.slowMoEaseIn : HARPOON_CFG.slowMoEaseOut));
			if (me.slowMoBubble < .005) me.slowMoBubble = 0;
		}
		const myDt = this.deathmatch && me
			? dt * Math.min(
				this.getLocalTimeScale(me.x, me.z, me.id),
				(me.slowMoBubble || 0) > .01 ? (1 - (1 - (me.slowMoScale || 1)) * .45) : 1
			)
			: (!this.deathmatch && this.coop && (me?.slowMoBubble || 0) > .01
				? dt * (1 - (1 - (me.slowMoScale || 1)) * .45)
				: simDt);
		const inCutscene = !!this.cutscene;
		const effective = this.state === "playing" && me.alive && !myExec && !inCutscene ? localInput : EMPTY_INPUT;
		// Instant local look + movement prediction for the local guest slot
		if (!inCutscene) me.update(myDt, effective, hasInfFly);
		for (let s = 0; s < this.allExecs.length; s++) {
			const ex = this.allExecs[s].active;
			if (ex) {
				const pl = this.allPlayers[s];
				const exDt = this.coop ? dt * (pl?.slowMoScale || HARPOON_CFG.slowMoExecScale) : simDt;
				ex.t = Math.min(ex.dur, ex.t + exDt);
				if (ex.enemy?.exec) {
					ex.enemy.exec.sec = ex.t;
					ex.enemy.exec.t = Math.min(1, ex.t / Math.max(.01, ex.dur));
				}
			}
		}
		const myTgt = this._netTgts[localSlot];
		if (myTgt) {
			const dx = myTgt.x - me.x;
			const dy = myTgt.y - me.y;
			const dz = myTgt.z - me.z;
			const err = Math.hypot(dx, dy, dz);
			if (myExec || inCutscene) {
				if (err > 12) {
					me.x = myTgt.x;
					me.y = myTgt.y;
					me.z = myTgt.z;
					me.yaw = myTgt.yaw;
					me.pitch = myTgt.pitch;
				} else {
					const ek = Math.min(1, dt * 18);
					me.x += dx * ek;
					me.y += dy * ek;
					me.z += dz * ek;
					me.yaw += angleDiff(me.yaw, myTgt.yaw) * ek;
					me.pitch += (myTgt.pitch - me.pitch) * ek;
				}
			} else if (err > 2.8) {
				me.x = myTgt.x;
				me.y = myTgt.y;
				me.z = myTgt.z;
			} else if (err > .06) {
				const k = Math.min(1, dt * 11);
				me.x += dx * k;
				me.y += dy * k;
				me.z += dz * k;
			}
		}
		// Smoothly interpolate all remote players (Host + any other guests)
		const k = Math.min(1, dt * 16);
		for (let i = 0; i < this.activeSlots.length; i++) {
			const slot = this.activeSlots[i];
			if (slot === localSlot) continue;
			const pl = this.allPlayers[slot];
			const tgt = this._netTgts[slot];
			if (!pl || !tgt) continue;
			const dPos = Math.hypot(tgt.x - pl.x, tgt.y - pl.y, tgt.z - pl.z);
			if (dPos > 6) {
				pl.x = tgt.x;
				pl.y = tgt.y;
				pl.z = tgt.z;
			} else {
				pl.x += (tgt.x - pl.x) * k;
				pl.y += (tgt.y - pl.y) * k;
				pl.z += (tgt.z - pl.z) * k;
			}
			pl.yaw += angleDiff(pl.yaw, tgt.yaw) * k;
			pl.pitch += (tgt.pitch - pl.pitch) * k;
			const spd = Math.hypot(pl.vx, pl.vz);
			pl.bobAmp = Math.min(1, spd / 5);
			pl.bobPhase += simDt * (2 + spd * 1.4);
			pl.wingUnfurl += ((pl.wingFlying ? 1 : 0) - pl.wingUnfurl) * Math.min(1, simDt * 8);
			if (pl.wingFlying) pl.wingFlapPhase += simDt * 12;
			pl.hurtFlash = Math.max(0, (pl.hurtFlash || 0) - simDt);
			const targetCrawl = pl.isCrawling ? 1 : 0;
			pl.crawlBlend += (targetCrawl - (pl.crawlBlend || 0)) * Math.min(1, simDt * 8);
			if (!pl.alive) pl.deathT = Math.min(2, (pl.deathT || 0) + simDt);
			else pl.deathT = 0;
		}
		// Smoothly interpolate enemies
		const ek = Math.min(1, dt * 14);
		for (let i = 0; i < this.enemies.length; i++) {
			const e = this.enemies[i];
			if (e.removed) continue;
			if (e._netTgt) {
				const t = e._netTgt;
				const jump = Math.hypot(t.x - e.x, t.z - e.z);
				if (jump > 6) {
					e.x = t.x;
					e.y = t.y;
					e.z = t.z;
				} else {
					e.x += (t.x - e.x) * ek;
					e.y += (t.y - e.y) * ek;
					e.z += (t.z - e.z) * ek;
				}
				e.yaw += angleDiff(e.yaw, t.yaw) * ek;
				e.pitch += (t.pitch - e.pitch) * ek;
				e.leapY = (e.leapY || 0) + (t.leapY - (e.leapY || 0)) * ek;
			}
			e.hurtFlash = Math.max(0, (e.hurtFlash || 0) - simDt);
		}
		// Extrapolate projectiles between snapshots (honoring localized slow-mo bubbles in co-op & Deathmatch)
		for (let i = 0; i < this.projectiles.list.length; i++) {
			const pr = this.projectiles.list[i];
			const pDt = (this.coop || this.deathmatch) ? dt * this.getLocalTimeScale(pr.x, pr.z) : simDt;
			pr.x += pr.vx * pDt;
			pr.y += pr.vy * pDt;
			pr.z += pr.vz * pDt;
		}
		this.particles.update(simDt);
		this.gibs.update(simDt);
		this.props.update(simDt);
		this._withPlayer(me, () => this._markExplored());
		this._markSeen(dt);
		me.aimFriction = this._withPlayer(me, () => this._calcAimFriction());
		if (this.deathmatch) this._withPlayer(me, () => this._updateHarpoonAim());
	}
};

export { EMPTY_INPUT, GameWorld, findDmHarpoonAssistTarget, raycastPlayerParts };
