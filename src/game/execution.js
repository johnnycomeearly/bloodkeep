import { angleDiff, forwardXZ, yawToward } from "./enemies.js";
import { countLegs, partWorldCenter } from "./damage.js";
import { ENEMY_SCALE, EXEC_CFG, PLAYER_CFG, SLUMP_CFG } from "./constants.js";
// src/game/execution.ts
var CRAWLER_FINISHERS = ["curbstomp"];
var BACKSTAB_FINISHERS = [
	"stab",
	"decap",
	"spine_rip"
];
// giant finishers (large enemies + the boss, only once they are slumped): one of its own per type
var GIANT_FINISHERS = ["g_heart", "g_helm", "g_jaw", "g_devil"];
var isGiantKind = (kind) => GIANT_FINISHERS.includes(kind);
// where a slumped giant's head really is (it leans forward over its knees; Satan is down on all fours):
// how far in front of its centre, and how high, in metres
function slumpedHead(enemy) {
	const sc = ENEMY_SCALE[enemy.type].scale;
	const fours = enemy.type === "satan";
	return { fwd: sc * (fours ? .95 : .62), up: sc * (fours ? .8 : 1.36) };
}
var FRONT_FINISHERS = [
	"throat_cleave",
	"gut_impale",
	"point_blank"
];
// Camera choreography per finisher: [progress, pitch offset, roll, push forward (m)], spline-blended.
function camKeys(base, hits, dip, roll, push) {
	const k = [[0, 0, 0, 0], ...base];
	hits.forEach((h, i) => {
		const s = i % 2 ? -1 : 1;
		k.push([h - .06, dip * -.25, s * roll * .4, 0], [h + .02, dip, -s * roll, push]);
	});
	return k.sort((a, b) => a[0] - b[0]).concat([[1, 0, 0, 0]]);
}
var EXEC_CAM = {
	stab: camKeys([[.12, .02, 0, .02]], [.36, .62, .8], -.045, .03, .06),
	gut_impale: camKeys([[.12, .02, 0, .02], [.92, .03, 0, -.02]], [.28, .54, .78], -.04, .025, .07),
	decap: [[0, 0, 0, 0], [.36, .04, -.06, -.02], [.46, .05, -.08, -.03], [.52, -.02, .13, .06], [.7, -.04, .08, .03], [1, 0, 0, 0]],
	spine_rip: [[0, 0, 0, 0], [.22, .02, 0, .02], [.34, -.08, .02, .1], [.58, -.06, -.02, .08], [.68, .1, .04, -.04], [.8, .12, .02, -.06], [1, 0, 0, 0]],
	throat_cleave: [[0, 0, 0, 0], [.26, -.02, -.05, .06], [.4, .02, 0, 0], [.5, .04, -.04, -.02], [.58, -.03, .1, .05], [.75, -.02, .06, .02], [1, 0, 0, 0]],
	point_blank: [[0, 0, 0, 0], [.26, -.01, 0, .07], [.6, 0, 0, .02], [.62, 0, 0, .02], [.67, .1, -.04, -.08], [.85, .02, 0, 0], [1, 0, 0, 0]],
	stomp: [[0, 0, 0, 0], [.25, .07, 0, 0], [.34, -.08, .03, .05], [.6, .07, -.02, 0], [.72, -.1, -.04, .06], [.85, -.05, .02, .03], [1, 0, 0, 0]],
	curbstomp: [[0, 0, 0, 0], [.35, .08, 0, -.02], [.46, -.12, .04, .07], [.6, -.06, -.03, .04], [.75, -.06, .03, .04], [1, 0, 0, 0]],
	g_heart: camKeys([[.6, .02, 0, .03], [.9, .07, 0, -.06]], [.26, .52, .78], -.05, .03, .07),
	g_helm: camKeys([[.62, .08, 0, -.03]], [.22, .42, .78], -.08, .045, .06),
	g_jaw: camKeys([[.15, .05, 0, .02], [.85, .1, 0, -.03]], [.3, .54, .78], .05, .03, .06),
	g_devil: camKeys([[.66, .05, 0, -.03]], [.24, .38, .52, .82], -.06, .04, .08)
};
function camSpline(keys, p) {
	const n = keys.length;
	if (p <= keys[0][0]) return keys[0].slice(1);
	if (p >= keys[n - 1][0]) return keys[n - 1].slice(1);
	let i = 0;
	while (i < n - 2 && p >= keys[i + 1][0]) i++;
	const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
	const u = (p - k1[0]) / Math.max(1e-6, k2[0] - k1[0]), u2 = u * u, u3 = u2 * u;
	const out = [];
	for (let c = 1; c < 4; c++) out.push(.5 * (2 * k1[c] + (-k0[c] + k2[c]) * u + (2 * k0[c] - 5 * k1[c] + 4 * k2[c] - k3[c]) * u2 + (-k0[c] + 3 * k1[c] - 3 * k2[c] + k3[c]) * u3));
	return out;
}
var ExecutionSystem = class {
	constructor(world, playerIndex = 0) {
		this.active = null;
		this.prompt = null;
		this.cycleIdx = 0;
		this.world = world;
		this.playerIndex = playerIndex;
	}
	getPlayer() {
		return this.world.allPlayers?.[this.playerIndex] || (this.playerIndex === 1 ? this.world.player2 : this.world.player);
	}
	reset() {
		this.active = null;
		this.prompt = null;
		const player = this.getPlayer();
		if (player) {
			player.execRoll = 0;
			player.execPush = 0;
		}
	}
	_pickVariation(enemy, context) {
		if (context === "stomp") return CRAWLER_FINISHERS[(enemy.id + this.cycleIdx) % CRAWLER_FINISHERS.length];
		if (context === "backstab") return BACKSTAB_FINISHERS[(enemy.id + this.cycleIdx) % BACKSTAB_FINISHERS.length];
		return FRONT_FINISHERS[(enemy.id + this.cycleIdx) % FRONT_FINISHERS.length];
	}
	findTarget() {
		const world = this.world;
		const player = this.getPlayer();
		if (!player || !player.alive || this.active) return null;
		const pf = forwardXZ(player.yaw);
		let best = null;
		let bestD = Infinity;
		for (const enemy of world.enemies) {
			if (!enemy.alive || enemy.gibbed || enemy.exec || (enemy.leapY || 0) > 1.2) continue;
			if (Math.abs(enemy.y - player.y) > 1.65) continue;
			const dx = enemy.x - player.x;
			const dz = enemy.z - player.z;
			const dist = Math.hypot(dx, dz);
			// large enemies and the boss can only be finished off once they have slumped, with their own finisher
			const giantKind = SLUMP_CFG.finisher[enemy.type];
			if (giantKind && !enemy.cutscene) {
				if (!enemy.slumped || enemy.parts.head.severed) continue;
				if (dist > enemy.radius + 2.6 || dist < .25) continue;
				if ((dx * pf[0] + dz * pf[1]) / dist < .35) continue;
				if (!world.physics.hasLOS(player.x, player.eyeY, player.z, enemy.x, enemy.y + 1, enemy.z)) continue;
				if (dist < bestD) {
					bestD = dist;
					best = { enemy, kind: giantKind, context: "giant", label: EXEC_CFG[giantKind].label };
				}
				continue;
			}
			if (enemy.type === "satan") continue;
			const isHarpooned = !!enemy.harpooned || (enemy.harpoonedT ?? 0) > 0;
			if (dist > enemy.radius + (isHarpooned ? 2.55 : 2.15) || dist < .25) continue;
			if ((dx * pf[0] + dz * pf[1]) / dist < (isHarpooned ? .35 : .45)) continue;
			if (!world.physics.hasLOS(player.x, player.eyeY, player.z, enemy.x, enemy.y + 1, enemy.z)) continue;
			const legless = countLegs(enemy) === 0;
			let context = null;
			if (legless) context = "stomp";
			else {
				const ef = forwardXZ(enemy.yaw);
				const facingPlayer = (-dx * ef[0] - dz * ef[1]) / dist;
				if (isHarpooned) {
					// Harpooned enemies stay in whatever orientation they were standing: facing away -> backstab, facing player -> front
					context = facingPlayer < 0 ? "backstab" : "front";
				} else if (facingPlayer < -.18) {
					context = "backstab";
				} else {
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
		const player = this.getPlayer();
		if (!player) return;
		this.cycleIdx++;
		const cfg = EXEC_CFG[kind];
		const isCrawler = kind === "stomp" || kind === "curbstomp";
		const isBackstab = kind === "stab" || kind === "decap" || kind === "spine_rip";
		const giant = isGiantKind(kind);
		// Close-quarters stand distance so hands grip the enemy and sword blades visibly penetrate straight through the torso
		const standD = giant ? slumpedHead(enemy).fwd + .95 : enemy.radius + (isCrawler ? .92 : kind === "point_blank" ? .78 : .68);
		const wasHarpooned = !!enemy.harpooned || (enemy.harpoonedT ?? 0) > 0;
		if (wasHarpooned) {
			enemy.harpooned = false;
			enemy.harpoonedT = 0;
			if (world.allHarpoons && world.allPlayers && world._withPlayer) {
				for (let i = 0; i < world.allHarpoons.length; i++) {
					if (world.allHarpoons[i]?.target === enemy) {
						world._withPlayer(world.allPlayers[i], () => world.releaseHarpoon());
					}
				}
			} else {
				world.releaseHarpoon();
			}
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
		let targetPitch = isCrawler ? -.78 : kind === "point_blank" ? -.08 : -.14;
		if (giant) {
			// look at the slumped head (giants kneel, but are still big)
			const sh = slumpedHead(enemy);
			const eye = player.eyeY - player.y;
			const flat = Math.max(.6, Math.hypot(enemy.x - tx, enemy.z - tz) - sh.fwd);
			targetPitch = Math.max(-.55, Math.min(.55, Math.atan2(enemy.y + sh.up - (player.y + eye), flat))) - .04;
		}
		enemy.exec = {
			kind,
			t: 0,
			sec: 0,
			lastHit: -1,
			hitSec: -1,
			hits: 0
		};
		enemy.vx = 0;
		enemy.vz = 0;
		enemy.attackKind = null;
		enemy.charging = false;
		this.active = {
			enemy,
			kind,
			isThirdPerson: !isCrawler,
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
			eStartYaw: enemy.yaw,
			standD: Math.hypot(enemy.x - tx, enemy.z - tz),
			enemyScale: ENEMY_SCALE[enemy.type]?.scale || 1
		};
		player.vx = 0;
		player.vz = 0;
		player.vy = 0;
		// stay on whatever the player stands on (ramp, catwalk, platform) instead of dropping to the ground below
		this.active.startY = player.y;
		player.y = world.level.floorAtForY(tx, tz, player.y + .1, .5);
		world.bus.emit("exec:start", {
			enemy,
			kind,
			playerIndex: this.playerIndex
		});
	}
	update(dt, pressed) {
		const world = this.world;
		const player = this.getPlayer();
		if (!player) return;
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
		if (enemy.exec) {
			enemy.exec.t = p;
			enemy.exec.sec = ex.t;
		}
		// glide into place (ease in and out), then the camera follows the finisher's own moves
		const a = Math.min(1, ex.t / .3);
		const s = a < .5 ? 4 * a * a * a : 1 - Math.pow(-2 * a + 2, 3) / 2;
		const cam = camSpline(EXEC_CAM[ex.kind] || [[0, 0, 0, 0], [1, 0, 0, 0]], p);
		player.x = ex.startX + (ex.targetX - ex.startX) * s;
		player.z = ex.startZ + (ex.targetZ - ex.startZ) * s;
		player.y = world.level.floorAtForY(player.x, player.z, ex.startY + .1, .5);
		player.yaw = ex.startYaw + angleDiff(ex.startYaw, ex.targetYaw) * s;
		player.pitch = ex.startPitch + (ex.targetPitch - ex.startPitch) * s + cam[0] * s;
		player.execRoll = cam[1] * s;
		player.execPush = cam[2] * s;
		while (ex.hitIdx < ex.hits.length && p >= ex.hits[ex.hitIdx]) {
			this._strike(ex, ex.hitIdx);
			ex.hitIdx++;
		}
		if (ex.t >= ex.dur) this._finish(ex);
	}
	_strike(ex, idx) {
		const world = this.world;
		const player = this.getPlayer();
		if (!player) return;
		const enemy = ex.enemy;
		const kind = ex.kind;
		const last = idx === ex.hits.length - 1;
		const pf = forwardXZ(player.yaw);
		if (enemy.exec) {
			enemy.exec.lastHit = idx;
			enemy.exec.hitSec = ex.t;
			enemy.exec.hits++;
		}
		const targetPart = kind === "decap" || kind === "throat_cleave" || kind === "curbstomp" || kind === "g_helm" || kind === "g_jaw" || kind === "g_devil" ? "head" : "torso";
		const hitPos = partWorldCenter(enemy, enemy.parts[targetPart].severed ? "torso" : targetPart);
		world.particles.blood(hitPos.x, hitPos.y, hitPos.z, -pf[0] * .4, .7, -pf[1] * .4, last ? 32 : 16, last ? 6.4 : 4.2, 2.6);
		world.particles.bloodMist(hitPos.x, hitPos.y, hitPos.z, -pf[0] * .2, .35, -pf[1] * .2, last ? 12 : 5, 2.5, 1.5);
		// Exit-wound spray on the far side of the body when the sword penetrates straight through
		if ((kind === "stab" && idx === 0) || (kind === "gut_impale" && idx === 0) || (kind === "spine_rip" && idx === 0)) {
			world.particles.blood(hitPos.x + pf[0] * .38, hitPos.y, hitPos.z + pf[1] * .38, pf[0] * 1.4, .55, pf[1] * 1.4, 24, 6.2, 2.4);
			world.particles.bloodMist(hitPos.x + pf[0] * .42, hitPos.y, hitPos.z + pf[1] * .42, pf[0] * .9, .3, pf[1] * .9, 9, 2.6, 1.6);
		} else if (kind === "g_jaw" && idx <= 1) {
			world.particles.blood(hitPos.x, hitPos.y + .45 * (ex.enemyScale || 1), hitPos.z, 0, 1.8, 0, 22, 6.0, 2.6);
		}
		if (kind === "point_blank") world.particles.sparks(hitPos.x, hitPos.y, hitPos.z, -pf[0], .5, -pf[1], 14);
		// the juggernaut's helm rings and sparks under the first blows, then cracks open
		if (kind === "g_helm" && !last) {
			world.particles.sparks(hitPos.x, hitPos.y + .15, hitPos.z, -pf[0], .8, -pf[1], 18);
			const helm = enemy.parts.head;
			if (idx === 1 && helm.armor > 0 && !helm.armorBroken) {
				helm.armor = 0;
				helm.armorBroken = true;
				world.breakArmor(enemy, "head", { x: -pf[0], y: .6, z: -pf[1] });
			}
		}
		world.bus.emit("blood:splat", {
			y: enemy.y,
			x: enemy.x + world.rng.range(-.6, .6),
			z: enemy.z + world.rng.range(-.6, .6),
			size: last ? 2.1 : 1.1
		});
		// giants are huge: a softer hurt flash so the white glow doesn't fill the screen
		enemy.hurtFlash = isGiantKind(kind) ? .06 : .2;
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
		} else if (isGiantKind(kind)) {
			// giant blows land heavier
			player.kickPitch += kind === "g_jaw" ? last ? -.12 : -.05 : last ? .14 : .07;
			player.kickRoll += (idx % 2 ? 1 : -1) * (last ? .1 : .06);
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
			z: hitPos.z,
			playerIndex: this.playerIndex
		});
		if (last && isGiantKind(kind)) this._giantFinish(enemy, kind, pf, hitPos);
		else if (last) {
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
				time: 1.2,
				playerIndex: this.playerIndex
			});
			world.addHitstop(.045);
		}
		if (last && isGiantKind(kind)) {
			const healed = Math.min(PLAYER_CFG.maxHealth, player.health + PLAYER_CFG.executionHeal * 1.5) - player.health;
			player.health += healed;
			if (healed > 0) world.bus.emit("hud:message", {
				text: "+" + Math.round(healed) + " health",
				time: 1.2,
				playerIndex: this.playerIndex
			});
			world.addHitstop(.08);
		}
	}
	/** The killing blow of a giant finisher. */
	_giantFinish(enemy, kind, pf, hitPos) {
		const world = this.world;
		const sever = (dir) => {
			if (enemy.parts.head.severed) return;
			enemy.parts.head.hp = 0;
			enemy.parts.head.severed = true;
			world.severPart(enemy, "head", dir);
		};
		if (kind === "g_heart") {
			// the heart comes out in your hand: a burst of blood and gore from the open chest
			world.particles.bloodClots(hitPos.x, hitPos.y, hitPos.z, pf[0] * -.6, .7, pf[1] * -.6, 18, 6, 2.6);
			world.particles.blood(hitPos.x, hitPos.y, hitPos.z, -pf[0] * .8, .5, -pf[1] * .8, 40, 7, 3);
			enemy.parts.torso.hp = 0;
			world.killEnemy(enemy, "torso", { x: pf[0], y: 0, z: pf[1] });
		} else if (kind === "g_helm") {
			world.particles.bloodClots(hitPos.x, hitPos.y, hitPos.z, 0, 1, 0, 12, 5, 2.2);
			enemy.parts.torso.hp = 0;
			world.killEnemy(enemy, "torso", { x: pf[0], y: 0, z: pf[1] });
		} else {
			// jaw / devil: the head is torn off (upward for the sasquatch, flung aside for Satan)
			sever(kind === "g_jaw" ? { x: pf[0] * .2, y: 1.6, z: pf[1] * .2 } : { x: pf[0] * .4 + pf[1] * .8, y: .9, z: pf[1] * .4 - pf[0] * .8 });
			world.particles.bloodClots(hitPos.x, hitPos.y, hitPos.z, 0, 1.1, 0, 20, 6.5, 3);
			world.killEnemy(enemy, "decapitated", { x: pf[0], y: 0, z: pf[1] });
		}
	}
	_finish(ex) {
		const enemy = ex.enemy;
		enemy.exec = null;
		const player = this.getPlayer();
		if (player) {
			player.execRoll = 0;
			player.execPush = 0;
		}
		this.active = null;
		this.world.bus.emit("exec:end", {
			enemy,
			kind: ex.kind,
			playerIndex: this.playerIndex
		});
	}
};

export { CRAWLER_FINISHERS, BACKSTAB_FINISHERS, FRONT_FINISHERS, GIANT_FINISHERS, ExecutionSystem };
