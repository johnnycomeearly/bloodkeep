import { angleDiff, forwardXZ, yawToward } from "./enemies.js";
import { countLegs, partWorldCenter } from "./damage.js";
import { EXEC_CFG, PLAYER_CFG } from "./constants.js";
// src/game/execution.ts
var CRAWLER_FINISHERS = ["curbstomp"];
var BACKSTAB_FINISHERS = [
	"stab",
	"decap",
	"spine_rip"
];
var FRONT_FINISHERS = [
	"throat_cleave",
	"gut_impale",
	"point_blank"
];
var ExecutionSystem = class {
	constructor(world) {
		this.active = null;
		this.prompt = null;
		this.cycleIdx = 0;
		this.world = world;
	}
	reset() {
		this.active = null;
		this.prompt = null;
	}
	_pickVariation(enemy, context) {
		if (context === "stomp") return CRAWLER_FINISHERS[(enemy.id + this.cycleIdx) % CRAWLER_FINISHERS.length];
		if (context === "backstab") return BACKSTAB_FINISHERS[(enemy.id + this.cycleIdx) % BACKSTAB_FINISHERS.length];
		return FRONT_FINISHERS[(enemy.id + this.cycleIdx) % FRONT_FINISHERS.length];
	}
	findTarget() {
		const world = this.world;
		const player = world.player;
		if (!player.alive || this.active) return null;
		const pf = forwardXZ(player.yaw);
		let best = null;
		let bestD = Infinity;
		for (const enemy of world.enemies) {
			if (!enemy.alive || enemy.gibbed || (enemy.leapY || 0) > 1.2) continue;
			if (Math.abs(enemy.y - player.y) > 1.65) continue;
			const dx = enemy.x - player.x;
			const dz = enemy.z - player.z;
			const dist = Math.hypot(dx, dz);
			const isHarpooned = !!enemy.harpooned || (enemy.harpoonedT ?? 0) > 0;
			if (dist > enemy.radius + (isHarpooned ? 2.55 : 2.15) || dist < .25) continue;
			if ((dx * pf[0] + dz * pf[1]) / dist < (isHarpooned ? .35 : .45)) continue;
			if (!world.physics.hasLOS(player.x, player.eyeY, player.z, enemy.x, enemy.y + 1, enemy.z)) continue;
			const legless = countLegs(enemy) === 0;
			let context = null;
			if (legless) context = "stomp";
			else if (isHarpooned) context = "backstab";
			else {
				const ef = forwardXZ(enemy.yaw);
				if ((-dx * ef[0] - dz * ef[1]) / dist < -.18) context = "backstab";
				else {
					const torso = enemy.parts.torso;
					const lowHp = torso.hp <= torso.max * .42;
					if (!!enemy.stunned || (enemy.parriedT ?? 0) > 0 || enemy.stagger > .1 || lowHp) context = "front";
				}
			}
			if (!context) continue;
			if (dist < bestD) {
				bestD = dist;
				const kind = this._pickVariation(enemy, context);
				best = {
					enemy,
					kind,
					context,
					label: isHarpooned ? `ASSASSINATE · ${EXEC_CFG[kind].label}` : EXEC_CFG[kind].label
				};
			}
		}
		return best;
	}
	start(enemy, kind) {
		const world = this.world;
		const player = world.player;
		this.cycleIdx++;
		const cfg = EXEC_CFG[kind];
		const isCrawler = kind === "stomp" || kind === "curbstomp";
		const isBackstab = kind === "stab" || kind === "decap" || kind === "spine_rip";
		const standD = enemy.radius + (isCrawler ? .92 : .96);
		const wasHarpooned = !!enemy.harpooned || (enemy.harpoonedT ?? 0) > 0;
		if (wasHarpooned) {
			enemy.harpooned = false;
			enemy.harpoonedT = 0;
			world.releaseHarpoon();
		}
		const ef = forwardXZ(enemy.yaw);
		let tx;
		let tz;
		if (isBackstab && !wasHarpooned) {
			tx = enemy.x - ef[0] * standD;
			tz = enemy.z - ef[1] * standD;
		} else if (isBackstab && wasHarpooned) {
			const dx = player.x - enemy.x;
			const dz = player.z - enemy.z;
			const d = Math.hypot(dx, dz) || 1;
			tx = enemy.x + dx / d * standD;
			tz = enemy.z + dz / d * standD;
			enemy.yaw = yawToward(enemy.x - tx, enemy.z - tz);
		} else if (isCrawler) {
			const dx = player.x - enemy.x;
			const dz = player.z - enemy.z;
			const d = Math.hypot(dx, dz) || 1;
			tx = enemy.x + dx / d * standD;
			tz = enemy.z + dz / d * standD;
		} else {
			const dx = player.x - enemy.x;
			const dz = player.z - enemy.z;
			const d = Math.hypot(dx, dz) || 1;
			tx = enemy.x + dx / d * standD;
			tz = enemy.z + dz / d * standD;
			enemy.yaw = yawToward(tx - enemy.x, tz - enemy.z);
		}
		const resolved = world.physics.resolve(tx, tz, player.radius, player.y);
		tx = resolved.x;
		tz = resolved.z;
		const targetYaw = yawToward(enemy.x - tx, enemy.z - tz);
		const targetPitch = isCrawler ? -.78 : kind === "point_blank" ? -.08 : -.14;
		enemy.exec = {
			kind,
			t: 0,
			lastHit: -1,
			hits: 0
		};
		enemy.vx = 0;
		enemy.vz = 0;
		enemy.attackKind = null;
		enemy.charging = false;
		this.active = {
			enemy,
			kind,
			t: 0,
			dur: cfg.dur,
			hits: cfg.hits,
			hitIdx: 0,
			startX: player.x,
			startZ: player.z,
			startYaw: player.yaw,
			startPitch: player.pitch,
			targetX: tx,
			targetZ: tz,
			targetYaw,
			targetPitch,
			eStartX: enemy.x,
			eStartZ: enemy.z,
			eStartYaw: enemy.yaw
		};
		player.vx = 0;
		player.vz = 0;
		player.vy = 0;
		player.y = world.level.floorAt(tx, tz);
		world.bus.emit("exec:start", {
			enemy,
			kind
		});
	}
	update(dt, pressed) {
		const world = this.world;
		const player = world.player;
		if (!this.active) {
			this.prompt = this.findTarget();
			if (pressed && this.prompt) {
				this.start(this.prompt.enemy, this.prompt.kind);
				this.prompt = null;
			}
			return;
		}
		const ex = this.active;
		const enemy = ex.enemy;
		ex.t += dt;
		const p = Math.min(1, ex.t / ex.dur);
		if (enemy.exec) enemy.exec.t = p;
		const ease = Math.min(1, ex.t / .16);
		const s = ease * ease * (3 - 2 * ease);
		player.x = ex.startX + (ex.targetX - ex.startX) * s;
		player.z = ex.startZ + (ex.targetZ - ex.startZ) * s;
		player.y = world.level.floorAt(player.x, player.z);
		player.yaw = ex.startYaw + angleDiff(ex.startYaw, ex.targetYaw) * s;
		player.pitch = ex.startPitch + (ex.targetPitch - ex.startPitch) * s;
		while (ex.hitIdx < ex.hits.length && p >= ex.hits[ex.hitIdx]) {
			this._strike(ex, ex.hitIdx);
			ex.hitIdx++;
		}
		if (ex.t >= ex.dur) this._finish(ex);
	}
	_strike(ex, idx) {
		const world = this.world;
		const player = world.player;
		const enemy = ex.enemy;
		const kind = ex.kind;
		const last = idx === ex.hits.length - 1;
		const pf = forwardXZ(player.yaw);
		if (enemy.exec) {
			enemy.exec.lastHit = idx;
			enemy.exec.hits++;
		}
		const targetPart = kind === "decap" || kind === "throat_cleave" || kind === "curbstomp" ? "head" : "torso";
		const hitPos = partWorldCenter(enemy, enemy.parts[targetPart].severed ? "torso" : targetPart);
		world.particles.blood(hitPos.x, hitPos.y, hitPos.z, -pf[0] * .4, .7, -pf[1] * .4, last ? 32 : 16, last ? 6.4 : 4.2, 2.6);
		world.particles.bloodMist(hitPos.x, hitPos.y, hitPos.z, -pf[0] * .2, .35, -pf[1] * .2, last ? 12 : 5, 2.5, 1.5);
		if (kind === "point_blank") world.particles.sparks(hitPos.x, hitPos.y, hitPos.z, -pf[0], .5, -pf[1], 14);
		world.bus.emit("blood:splat", {
			x: enemy.x + world.rng.range(-.6, .6),
			z: enemy.z + world.rng.range(-.6, .6),
			size: last ? 2.1 : 1.1
		});
		enemy.hurtFlash = .2;
		enemy.flinch = .28;
		if (kind === "stomp" || kind === "curbstomp") {
			player.kickPitch -= last ? .14 : .08;
			player.kickRoll += (idx % 2 ? 1 : -1) * .05;
		} else if (kind === "decap" || kind === "throat_cleave") {
			player.kickRoll += last ? .13 : -.06;
			player.kickPitch += .04;
		} else if (kind === "point_blank") {
			player.kickPitch += last ? .18 : .03;
			player.kickRoll += last ? -.05 : .03;
		} else if (kind === "spine_rip") {
			player.kickPitch += last ? -.11 : .07;
			player.kickRoll += last ? .08 : -.04;
		} else {
			player.kickPitch += .05;
			player.kickRoll += (idx % 2 ? 1 : -1) * .07;
		}
		world.bus.emit("exec:hit", {
			enemy,
			kind,
			idx,
			last,
			x: hitPos.x,
			y: hitPos.y,
			z: hitPos.z
		});
		if (last) {
			if (kind === "stomp" || kind === "point_blank" || kind === "spine_rip") world.gibEnemy(enemy, {
				x: pf[0],
				y: .45,
				z: pf[1]
			});
			else if (kind === "decap" || kind === "throat_cleave" || kind === "curbstomp") {
				if (!enemy.parts.head.severed) {
					enemy.parts.head.hp = 0;
					enemy.parts.head.severed = true;
					world.severPart(enemy, "head", {
						x: pf[0] * .5 + pf[1] * .9,
						y: .95,
						z: pf[1] * .5 - pf[0] * .9
					});
				}
				world.killEnemy(enemy, "decapitated", {
					x: pf[0],
					y: 0,
					z: pf[1]
				});
				if (kind === "curbstomp") world.particles.bloodClots(hitPos.x, hitPos.y, hitPos.z, pf[0], .9, pf[1], 14, 6, 2.8);
			} else {
				enemy.parts.torso.hp = 0;
				world.killEnemy(enemy, "torso", {
					x: pf[0],
					y: 0,
					z: pf[1]
				});
				enemy.vx = pf[0] * (kind === "gut_impale" ? 7.5 : 3.5);
				enemy.vz = pf[1] * (kind === "gut_impale" ? 7.5 : 3.5);
			}
			const healed = Math.min(PLAYER_CFG.maxHealth, player.health + PLAYER_CFG.executionHeal) - player.health;
			player.health += healed;
			if (healed > 0) world.bus.emit("hud:message", {
				text: "+" + Math.round(healed) + " health",
				time: 1.2
			});
			world.addHitstop(.045);
		}
	}
	_finish(ex) {
		const enemy = ex.enemy;
		enemy.exec = null;
		this.active = null;
		this.world.bus.emit("exec:end", {
			enemy,
			kind: ex.kind
		});
	}
};

export { CRAWLER_FINISHERS, BACKSTAB_FINISHERS, FRONT_FINISHERS, ExecutionSystem };
