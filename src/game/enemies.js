import { countArms, countLegs, enemySpeed } from "./damage.js";
import { ENEMY_SCALE, FLYERS } from "./constants.js";
import {
	getArenaBounds,
	pickSatanStalactite,
	computeSatanFlightTarget,
	pickSatanCrateOrBarrel,
	computeThrowVelocity
} from "./satanBoss.js";
// src/game/enemies.ts
function angleDiff(a, b) {
	let d = (b - a) % (Math.PI * 2);
	if (d > Math.PI) d -= Math.PI * 2;
	if (d < -Math.PI) d += Math.PI * 2;
	return d;
}
function yawToward(dx, dz) {
	return Math.atan2(-dx, -dz);
}
function forwardXZ(yaw) {
	return [-Math.sin(yaw), -Math.cos(yaw)];
}
function turnToward(e, targetYaw, rate, dt) {
	const diff = angleDiff(e.yaw, targetYaw);
	const step = rate * dt;
	e.yaw += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;
}
function setState(e, name) {
	e.state = name;
	e.stateT = 0;
}
function updateSenses(e, ctx, dt) {
	const p = ctx.player;
	const dx = p.x - e.x;
	const dy = p.y - e.y;
	const dz = p.z - e.z;
	const dist = Math.hypot(dx, dz);
	e.distP = dist;
	e.painCool = Math.max(0, e.painCool - dt);
	if (e.parriedT && e.parriedT > 0) e.parriedT = Math.max(0, e.parriedT - dt);
	if (e.blinkT && e.blinkT > 0) e.blinkT = Math.max(0, e.blinkT - dt);
	if (e.buffT > 0) e.buffT = Math.max(0, e.buffT - dt);
	if (e.parts.head.severed) {
		e.seesPlayer = false;
		return;
	}
	let sees = false;
	// Crypt ghouls are dim: they only notice you when you come very close (until something hurts them).
	// Flesh husks see with their third eye: all the way round, but only fairly close.
	const senseRange = !e.alert && e.type === "ghoul" ? 6.5 : !e.alert && e.type === "husk" ? 11 : 54;
	const omni = e.type === "husk" && !e.alert;
	// archers watch up and down the tower
	if (p.alive && dist < senseRange && Math.abs(dy) < (e.type === "archer" ? 30 : 16)) {
		const fwd = forwardXZ(e.yaw);
		if ((omni || (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > (e.alert ? -.35 : .15) || dist < 5.5) && ctx.physics.hasLOS(e.x, e.y + 1.45, e.z, p.x, p.eyeY, p.z)) sees = true;
	}
	// Territory: a calm enemy ignores a player it can see far outside its own patch (unless it was just hurt).
	if (sees && !e.alert && outsideTerritory(e, p) && dist > 7) sees = false;
	e.seesPlayer = sees;
	if (sees) {
		e.targetPlayerId = typeof p?.id === "number" ? p.id : 0;
		if (!e.alert) {
			e.alert = true;
			ctx.bus.emit("enemy:alert", e);
		}
		e.lastKnown = {
			x: p.x,
			z: p.z
		};
		e.lostT = 0;
	} else if (e.alert) {
		e.lostT = (e.lostT || 0) + dt;
		if (p?.alive && typeof p.id === "number" && (e.targetPlayerId == null || e.targetPlayerId < 0)) {
			e.targetPlayerId = p.id;
		}
	}
}
function enemyBlockerAt(enemies, self, x, z, y, radius) {
	for (let i = 0; i < enemies.length; i++) {
		const o = enemies[i];
		if (o === self || !o.alive) continue;
		if (Math.abs(o.y - y) > 2.2) continue;
		const min = (radius + o.radius) * .96;
		const dx = x - o.x;
		const dz = z - o.z;
		if (dx * dx + dz * dz < min * min) return o;
	}
	return null;
}
function resolveEnemyOverlap(e, ctx) {
	const enemies = ctx.enemies;
	for (let pass = 0; pass < 2; pass++) {
		const o = enemyBlockerAt(enemies, e, e.x, e.z, e.y, e.radius);
		if (!o) return;
		let dx = e.x - o.x;
		let dz = e.z - o.z;
		let d = Math.hypot(dx, dz);
		if (d < 1e-4) {
			const a = (e.id ?? 1) * 2.399;
			dx = Math.cos(a);
			dz = Math.sin(a);
			d = 1;
		}
		const need = (e.radius + o.radius) * .98 - d + .01;
		const r = ctx.physics.moveCircle(e.x, e.z, dx / d * need, dz / d * need, e.radius, e.y, 1.15, false);
		e.x = r.x;
		e.z = r.z;
	}
}
function stepEnemyBody(e, ctx, dt, allowAir = false) {
	const enemies = ctx.enemies;
	let sx = 0;
	let sz = 0;
	for (let i = 0; i < enemies.length; i++) {
		const o = enemies[i];
		if (o === e || !o.alive) continue;
		if (Math.abs(o.y - e.y) > 2.2) continue;
		const dx = e.x - o.x;
		const dz = e.z - o.z;
		const d = Math.hypot(dx, dz);
		const min = e.radius + o.radius + .15;
		if (d < min && d > 1e-4) {
			const f = (min - d) / min;
			sx += dx / d * f * 4;
			sz += dz / d * f * 4;
		}
	}
	const p = ctx.player;
	if (e.alive && p.alive && Math.abs(p.y - e.y) < 1.8 && (e.leapY || 0) < 1.2) {
		const dx = e.x - p.x;
		const dz = e.z - p.z;
		const d = Math.hypot(dx, dz);
		const min = e.radius + p.radius + .1;
		if (d < min && d > 1e-4) {
			const f = (min - d) / min;
			sx += dx / d * f * 6;
			sz += dz / d * f * 6;
		}
	}
	if (FLYERS[e.type] && (e.leapY || 0) > .25) {
		// Flying: collide at the body's REAL height, so raised ramps, catwalks and platforms are solid too.
		const total = e.y + e.leapY;
		const nf = ctx.physics.moveCircle(e.x, e.z, (e.vx + sx) * dt, (e.vz + sz) * dt, e.radius, total, .3, false);
		const movedF = Math.hypot(nf.x - e.x, nf.z - e.z);
		e.x = nf.x;
		e.z = nf.z;
		resolveEnemyOverlap(e, ctx);
		// what is directly under the body (ground, or the top of a ramp/platform it is flying over)
		const sup = ctx.level.floorAtForY(e.x, e.z, total, .05);
		let tot = Math.max(total, sup);
		// never rise up through the underside of a ramp/platform above
		const ceil = ctx.level.ceilAtForY(e.x, e.z, sup);
		const bodyH = 1.75 * ENEMY_SCALE[e.type].scale;
		if (tot + bodyH > ceil) tot = Math.max(sup, ceil - bodyH);
		e.y = sup;
		e.leapY = tot - sup;
		e.speedNow = movedF / Math.max(dt, 1e-4);
		if (e.alive) e.walkPhase += movedF * 2.6;
		return;
	}
	const avoidPits = !allowAir;
	const next = ctx.physics.moveCircle(e.x, e.z, (e.vx + sx) * dt, (e.vz + sz) * dt, e.radius, e.y, allowAir ? 2.5 : 1.15, avoidPits);
	const moved = Math.hypot(next.x - e.x, next.z - e.z);
	e.x = next.x;
	e.z = next.z;
	resolveEnemyOverlap(e, ctx);
	const targetY = ctx.level.floorAtForY(e.x, e.z, e.y, allowAir ? 2.5 : 1.15);
	e.y += (targetY - e.y) * Math.min(1, 14 * dt);
	e.speedNow = moved / Math.max(dt, 1e-4);
	if (e.alive) e.walkPhase += moved * (countLegs(e) === 0 ? 4.5 : 2.6);
}
function dampVelocity(e, dt) {
	const k = Math.max(0, 1 - 10 * dt);
	e.vx *= k;
	e.vz *= k;
}
function moveInDir(e, ctx, dx, dz, speed, dt, turnRate = 7, faceMove = true, allowAir = false) {
	const k = Math.min(1, 8 * dt);
	e.vx += (dx * speed - e.vx) * k;
	e.vz += (dz * speed - e.vz) * k;
	if (faceMove && dx * dx + dz * dz > 1e-4) turnToward(e, yawToward(dx, dz), turnRate, dt);
	stepEnemyBody(e, ctx, dt, allowAir);
}
function moveToward(e, ctx, tx, tz, speed, dt, opts = {}) {
	const stopDist = opts.stopDist ?? 1;
	if (Math.hypot(tx - e.x, tz - e.z) <= stopDist) return true;
	const dir = ctx.nav.steer(e.x, e.z, tx, tz, e.radius, e.y);
	if (!dir) {
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt);
		return false;
	}
	moveInDir(e, ctx, dir.x, dir.z, speed, dt, opts.turnRate ?? 7, opts.faceMove ?? true);
	return false;
}
function pickPatrolPoint(e, ctx) {
	const rng = ctx.rng;
	const level = ctx.level;
	const hx = e.homeX ?? e.x;
	const hz = e.homeZ ?? e.z;
	const baseFloor = level.floorAt(hx, hz);
	for (let i = 0; i < 12; i++) {
		const a = rng.range(0, Math.PI * 2);
		const r = rng.range(3, 8);
		const px = hx + Math.cos(a) * r;
		const pz = hz + Math.sin(a) * r;
		const cx = Math.floor(px / level.cell);
		const cz = Math.floor(pz / level.cell);
		if (ctx.nav.isWalkable(cx, cz) && Math.abs(level.floorAt(px, pz) - baseFloor) <= 1.2 && ctx.physics.hasLOS(e.x, e.y + 1, e.z, px, level.floorAt(px, pz) + 1, pz)) return {
			x: px,
			z: pz
		};
	}
	return {
		x: hx,
		z: hz
	};
}
function pickDmRoamPoint(e, ctx) {
	const rng = ctx.rng;
	const level = ctx.level;
	const pool = Array.isArray(e.dmRoamPool) && e.dmRoamPool.length > 0 ? e.dmRoamPool : null;
	if (pool) {
		let fallback = null;
		for (let i = 0; i < 16; i++) {
			const cand = pool[Math.floor(rng.next() * pool.length)];
			if (!cand) continue;
			const d = Math.hypot(cand.x - e.x, cand.z - e.z);
			if (d < 5 || d > 44) continue;
			if (Math.abs((cand.y ?? level.floorAt(cand.x, cand.z)) - e.y) > 4.5) continue;
			if (!fallback) fallback = { x: cand.x, z: cand.z };
			if (d >= 9 && d <= 34) return { x: cand.x, z: cand.z };
		}
		if (fallback) return fallback;
	}
	const baseFloor = level.floorAt(e.x, e.z);
	for (let i = 0; i < 16; i++) {
		const a = rng.range(0, Math.PI * 2);
		const r = rng.range(5, 14);
		const px = e.x + Math.cos(a) * r;
		const pz = e.z + Math.sin(a) * r;
		const cx = Math.floor(px / level.cell);
		const cz = Math.floor(pz / level.cell);
		if (!level.inBounds(cx, cz) || level.isSolid(cx, cz) || level.isPitAt(px, pz)) continue;
		if (ctx.nav.isWalkable(cx, cz) && Math.abs(level.floorAt(px, pz) - baseFloor) <= 1.8) {
			return { x: px, z: pz };
		}
	}
	return pickPatrolPoint(e, ctx);
}
function scanLook(e, dt) {
	e.yaw += Math.sin(e.stateT * 2.1) * dt * 1.4;
}
function updateCrawlPitch(e, dt) {
	const target = countLegs(e) === 0 ? -1.42 : 0;
	e.pitch += (target - e.pitch) * Math.min(1, 8 * dt);
}
function handleStagger(e, ctx, dt) {
	if (e.stagger <= 0) return false;
	e.stagger = Math.max(0, e.stagger - dt);
	dampVelocity(e, dt);
	stepEnemyBody(e, ctx, dt);
	return true;
}
function heightClose(e, p, tol = 2.1) {
	return Math.abs(p.y - (e.y + (e.leapY || 0))) < tol;
}
var GhoulAI = {
	base: "chase",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.cool = ctx.rng.range(0, .5);
		e.hit = false;
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		if (handleStagger(e, ctx, dt)) return;
		const player = ctx.player;
		const legless = countLegs(e) === 0;
		const hasArms = countArms(e) > 0;
		const reach = legless ? 1.55 : hasArms ? 1.95 : 1.45;
		const startAttack = (kind) => {
			e.attackKind = kind;
			e.attackT = 0;
			e.hit = false;
			setState(e, kind === "lunge" ? "lunge" : "attack");
			ctx.bus.emit("enemy:attack", {
				enemy: e,
				kind
			});
		};
		switch (e.state) {
			case "idle":
				e.attackKind = null;
				if (e.alert) return setState(e, "chase");
				if (e.dmRoam) {
					if ((e.roamPauseT || 0) > 0) {
						e.roamPauseT -= dt;
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						e.headSway = true;
						return;
					}
					e.roamStuckT = (e.roamStuckT || 0) + dt;
					if (e.roamLastX === void 0) {
						e.roamLastX = e.x;
						e.roamLastZ = e.z;
					}
					let stuck = false;
					if (e.roamStuckT >= 1.6) {
						const progressed = Math.hypot(e.x - e.roamLastX, e.z - e.roamLastZ);
						e.roamLastX = e.x;
						e.roamLastZ = e.z;
						e.roamStuckT = 0;
						if (progressed < .35) stuck = true;
					}
					if (!e.patrolPt || stuck || e.stateT > 11) {
						e.homeX = e.x;
						e.homeZ = e.z;
						e.patrolPt = pickDmRoamPoint(e, ctx);
						e.stateT = 0;
						e.roamStuckT = 0;
						e.roamLastX = e.x;
						e.roamLastZ = e.z;
					}
					e.headSway = false;
					if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, enemySpeed(e) * .54, dt, {
						stopDist: 1.1,
						turnRate: 2.6
					})) {
						e.patrolPt = null;
						e.roamPauseT = ctx.rng.range(.35, 1.35);
						e.stateT = 0;
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						e.headSway = true;
					}
					return;
				}
				// Aimless wandering: each new target is picked from where it currently stands, so it drifts around.
				if (!e.patrolPt || e.stateT > 6) {
					e.homeX = e.x;
					e.homeZ = e.z;
					e.patrolPt = pickPatrolPoint(e, ctx);
					e.stateT = 0;
				}
				if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, enemySpeed(e) * .3, dt, {
					stopDist: .8,
					turnRate: 1.6
				})) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.headSway = true;
					if (e.stateT > 2) e.stateT = 6;
				}
				return;
			case "chase": {
				e.attackKind = null;
				if (!player.alive) {
					if (e.dmRoam) {
						e.alert = false;
						e.lastKnown = null;
						e.patrolPt = null;
						return setState(e, "idle");
					}
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				if (e.dmRoam && !e.seesPlayer && ((e.lostT || 0) > 4.5 || e.distP > 20)) {
					e.alert = false;
					e.lastKnown = null;
					e.patrolPt = null;
					return setState(e, "idle");
				}
				let tx = player.x;
				let tz = player.z;
				const speed = enemySpeed(e);
				if (!e.seesPlayer) {
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					if (Math.hypot(lk.x - e.x, lk.z - e.z) <= 1.4) {
						if (e.dmRoam && (e.lostT || 0) > 1.8) {
							e.alert = false;
							e.lastKnown = null;
							e.patrolPt = null;
							return setState(e, "idle");
						}
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						scanLook(e, dt);
						return;
					}
					tx = lk.x;
					tz = lk.z;
				}
				if (e.seesPlayer && heightClose(e, player) && e.distP < reach + .35 && e.cool <= 0 && (hasArms || !e.parts.head.severed)) return startAttack(hasArms ? "claw" : "bite");
				if (e.seesPlayer && heightClose(e, player, 1.5) && !legless && countLegs(e) === 2 && e.distP > 3.5 && e.distP < 8.5 && e.cool <= 0 && ctx.rng.float() < dt * .9 && ctx.physics.sweepClear(e.x, e.z, player.x - e.x, player.z - e.z, e.distP, e.radius, e.y)) return startAttack("lunge");
				if (moveToward(e, ctx, tx, tz, speed, dt, { stopDist: reach * .7 }) && !e.seesPlayer) setState(e, "chase");
				return;
			}
			case "attack": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				const dur = e.attackKind === "bite" ? 1 : .82;
				e.attackT = Math.min(1, e.stateT / dur);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 5, dt);
				if (!e.hit && e.attackT >= .5) {
					e.hit = true;
					const dx = player.x - e.x;
					const dz = player.z - e.z;
					const dist = Math.hypot(dx, dz);
					const fwd = forwardXZ(e.yaw);
					const facing = (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > .4;
					if (player.alive && heightClose(e, player) && dist < reach + .5 && facing) ctx.world.hurtPlayer(e.attackKind === "bite" ? 5 : 9, e.x, e.z, 2, e);
					else ctx.bus.emit("enemy:whiff", e);
				}
				if (e.attackT >= 1) {
					e.cool = ctx.rng.range(.25, .7);
					e.attackKind = null;
					setState(e, "chase");
				}
				return;
			}
			case "lunge": {
				const t = e.stateT;
				if (t < .35) {
					e.attackT = t / .35 * .4;
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 9, dt);
					if (t + dt >= .35) {
						const fwd = forwardXZ(e.yaw);
						e.vx = fwd[0] * 12.5;
						e.vz = fwd[1] * 12.5;
						ctx.bus.emit("enemy:lunge", e);
					}
				} else if (t < .77) {
					e.attackT = .4 + (t - .35) / .42 * .4;
					stepEnemyBody(e, ctx, dt);
					const dist = Math.hypot(player.x - e.x, player.z - e.z);
					if (!e.hit && player.alive && heightClose(e, player) && dist < e.radius + .75) {
						e.hit = true;
						ctx.world.hurtPlayer(11, e.x, e.z, 2, e);
					}
				} else {
					e.attackT = .8 + Math.min(.2, (t - .77) / .5 * .2);
					dampVelocity(e, dt * 2);
					stepEnemyBody(e, ctx, dt);
					if (t > 1.27) {
						e.cool = ctx.rng.range(1.2, 2.2);
						e.attackKind = null;
						setState(e, "chase");
					}
				}
				return;
			}
		}
	}
};
var KNIGHT_MIN_RANGE = 7;
var KNIGHT_MAX_RANGE = 18;
var KNIGHT_AIM_TIME = .7;
var KNIGHT_RELOAD = 2;
var KNIGHT_SWORD_REACH = 2.15;
function canShootCrossbow(e) {
	return countArms(e) === 2 && !e.parts.head.severed;
}
var KnightAI = {
	base: "engage",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.reload = ctx.rng.range(.5, 1.5);
		e.strafe = ctx.rng.sign();
		e.strafeT = 0;
		e.fired = false;
		e.burstLeft = 0;
		e.burstCool = 0;
		e.cool = 0;
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.reload = (e.reload ?? 0) - dt;
		e.cool = (e.cool ?? 0) - dt;
		if (handleStagger(e, ctx, dt)) return;
		const player = ctx.player;
		const speed = enemySpeed(e);
		if (countArms(e) === 0 && e.alert && e.state !== "flee") {
			e.attackKind = null;
			setState(e, "flee");
		}
		switch (e.state) {
			case "idle":
				e.attackKind = null;
				if (e.alert) return setState(e, "engage");
				if (!e.patrolPt) e.patrolPt = pickPatrolPoint(e, ctx);
				if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .4, dt, {
					stopDist: .7,
					turnRate: 2.5
				})) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.pauseT = (e.pauseT || 0) + dt;
					if (e.pauseT > 2) {
						e.pauseT = 0;
						e.patrolPt = pickPatrolPoint(e, ctx);
					}
				}
				return;
			case "engage": {
				e.attackKind = null;
				if (!player.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				const dist = e.distP;
				if (e.seesPlayer && heightClose(e, player) && countArms(e) > 0 && dist < 2 && e.cool <= 0) {
					e.attackKind = "sword";
					e.hit = false;
					ctx.bus.emit("enemy:attack", {
						enemy: e,
						kind: "sword"
					});
					return setState(e, "sword");
				}
				if (!canShootCrossbow(e)) {
					if (e.seesPlayer && countArms(e) > 0) moveToward(e, ctx, player.x, player.z, speed * 1.1, dt, { stopDist: KNIGHT_SWORD_REACH * .7 });
					else if (e.lastKnown) moveToward(e, ctx, e.lastKnown.x, e.lastKnown.z, speed, dt);
					return;
				}
				if (!e.seesPlayer) {
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					if (moveToward(e, ctx, lk.x, lk.z, speed * 1.1, dt, { stopDist: 1.5 })) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						scanLook(e, dt);
					}
					return;
				}
				const aimYaw = yawToward(player.x - e.x, player.z - e.z);
				turnToward(e, aimYaw, 5, dt);
				if (dist < KNIGHT_MIN_RANGE) {
					const bx = (e.x - player.x) / (dist || 1);
					const bz = (e.z - player.z) / (dist || 1);
					if (ctx.physics.sweepClear(e.x, e.z, bx, bz, 2.5, e.radius, e.y)) moveInDir(e, ctx, bx, bz, speed * .9, dt, 5, false);
					else if (e.cool <= 0 && dist < 4 && heightClose(e, player)) {
						e.attackKind = "sword";
						e.hit = false;
						ctx.bus.emit("enemy:attack", {
							enemy: e,
							kind: "sword"
						});
						return setState(e, "sword");
					} else {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
				} else if (dist > KNIGHT_MAX_RANGE) moveToward(e, ctx, player.x, player.z, speed, dt, { stopDist: 16 });
				else {
					e.strafeT = (e.strafeT ?? 0) - dt;
					if (e.strafeT <= 0) {
						e.strafe = ctx.rng.sign();
						e.strafeT = ctx.rng.range(1.2, 2.8);
					}
					const fwd = forwardXZ(e.yaw);
					const sx = -fwd[1] * (e.strafe ?? 1);
					const sz = fwd[0] * (e.strafe ?? 1);
					if (ctx.physics.sweepClear(e.x, e.z, sx, sz, 1.8, e.radius, e.y)) moveInDir(e, ctx, sx, sz, speed * .75, dt, 5, false);
					else {
						e.strafe = -(e.strafe ?? 1);
						e.strafeT = 1.5;
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
				}
				if (e.reload <= 0 && dist > 4 && Math.abs(angleDiff(e.yaw, aimYaw)) < .35) {
					e.attackKind = "shoot";
					e.fired = false;
					e.burstLeft = 2;
					e.burstCool = 0;
					ctx.bus.emit("enemy:attack", {
						enemy: e,
						kind: "shoot"
					});
					setState(e, "aim");
				}
				return;
			}
			case "aim": {
				dampVelocity(e, dt * .6);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / KNIGHT_AIM_TIME);
				const lead = .22;
				const tx = player.x + (player.vx || 0) * lead;
				const tz = player.z + (player.vz || 0) * lead;
				turnToward(e, yawToward(tx - e.x, tz - e.z), 6, dt);
				if (!canShootCrossbow(e)) {
					e.attackKind = null;
					return setState(e, "engage");
				}
				if (e.stateT >= KNIGHT_AIM_TIME && (e.burstLeft ?? 0) > 0) {
					e.burstCool = (e.burstCool ?? 0) - dt;
					if (e.burstCool <= 0) {
						e.burstLeft = (e.burstLeft ?? 1) - 1;
						e.burstCool = .24;
						const fwd = forwardXZ(e.yaw);
						const muzzleY = e.y + 1.52;
						const targetY = player.y + 1.15;
						const dx = tx - e.x;
						const dy = targetY - muzzleY;
						const dz = tz - e.z;
						const dist3 = Math.hypot(dx, dy, dz) || 1;
						const boltSpeed = 30;
						ctx.world.spawnProjectile("bolt", e.x + fwd[0] * .6, muzzleY, e.z + fwd[1] * .6, dx / dist3 * boltSpeed, dy / dist3 * boltSpeed, dz / dist3 * boltSpeed, 11, e);
						if (e.burstLeft <= 0) {
							e.fired = true;
							e.reload = KNIGHT_RELOAD + ctx.rng.range(0, .8);
						}
					}
				}
				if (e.fired && e.stateT > 1.25) {
					e.attackKind = null;
					setState(e, "engage");
				}
				return;
			}
			case "sword":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / .88);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 4.5, dt);
				if (!e.hit && e.attackT >= .52) {
					e.hit = true;
					const dx = player.x - e.x;
					const dz = player.z - e.z;
					const dist = Math.hypot(dx, dz);
					const fwd = forwardXZ(e.yaw);
					if (player.alive && heightClose(e, player) && dist < 2.65 && (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > .3) ctx.world.hurtPlayer(16, e.x, e.z, 3, e);
				}
				if (e.attackT >= 1) {
					e.cool = 1.3;
					e.attackKind = null;
					setState(e, "engage");
				}
				return;
			case "flee": {
				e.attackKind = null;
				const ref = e.lastKnown || player;
				const dist = Math.hypot(e.x - ref.x, e.z - ref.z) || 1;
				const fx = (e.x - ref.x) / dist;
				const fz = (e.z - ref.z) / dist;
				if (ctx.physics.sweepClear(e.x, e.z, fx, fz, 3, e.radius, e.y)) moveInDir(e, ctx, fx, fz, speed * 1.2, dt, 6);
				else moveInDir(e, ctx, -fz, fx, speed, dt, 6);
				return;
			}
		}
	}
};
var FIEND_CHARGE_SPEED = 14;
var FIEND_CHARGE_DUR = 1.85;
var FIEND_ROAR_DUR = .9;
var FIEND_STUN_DUR = 2.1;
var FIEND_SWIPE_REACH = 2.9;
// Winged movement: ignores pits, steers around walls.
function gargoyleFly(e, ctx, dx, dz, speed, dt, faceMove = true) {
	const len = Math.hypot(dx, dz);
	if (len < 1e-4) {
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt, true);
		return;
	}
	dx /= len;
	dz /= len;
	if (!ctx.physics.sweepClear(e.x, e.z, dx, dz, 2.4, e.radius, e.y, false)) {
		// blocked: slide sideways, or turn the circling direction around
		e.strafe = -(e.strafe ?? 1);
		const sx = -dz;
		const sz = dx;
		if (ctx.physics.sweepClear(e.x, e.z, sx, sz, 2.4, e.radius, e.y, false)) {
			dx = sx;
			dz = sz;
		} else if (ctx.physics.sweepClear(e.x, e.z, -sx, -sz, 2.4, e.radius, e.y, false)) {
			dx = -sx;
			dz = -sz;
		} else {
			dampVelocity(e, dt);
			stepEnemyBody(e, ctx, dt, true);
			return;
		}
	}
	moveInDir(e, ctx, dx, dz, speed, dt, 8, faceMove, true);
}
// Checks only solid walls along a flight path (ignoring floor drops and pits so flyers soar freely across ledges/pits).
function airClear(level, x, z, dx, dz, dist, radius) {
	const len = Math.hypot(dx, dz);
	if (len < 1e-6) return true;
	const nx = dx / len;
	const nz = dz / len;
	const px = -nz * radius;
	const pz = nx * radius;
	if (level.castGrid(x + px, z + pz, nx, nz, dist)) return false;
	if (level.castGrid(x - px, z - pz, nx, nz, dist)) return false;
	if (level.castGrid(x, z, nx, nz, dist)) return false;
	return true;
}
// Cross-room airborne patrol route planner for flying enemies (gargoyle, owl, angel, cherub).
// Uses a bounded grid BFS over open cells in the same level (avoiding locked gates and inter-level passages)
// so flyers naturally soar through archways and corridors into neighboring rooms.
function pickFlyerPatrolRoute(e, ctx) {
	const level = ctx.level;
	const rng = ctx.rng;
	const cs = level.cell;
	const S = level.size;
	const startCx = Math.floor(e.x / cs);
	const startCz = Math.floor(e.z / cs);
	if (!level.inBounds(startCx, startCz)) return null;
	const startIdx = startCz * S + startCx;
	const curRegId = level.regionOf ? level.regionOf[startIdx] : null;
	if (e._homeLevel === void 0) {
		const r = curRegId && level.getRegion ? level.getRegion(curRegId) : null;
		e._homeLevel = r && r.level !== void 0 ? r.level : null;
	}
	const homeLevel = e._homeLevel;
	const bodyH = 1.75 * ENEMY_SCALE[e.type].scale;
	const closedGates = (ctx.physics.obstacleBoxes || []).filter((ob) => ob.gate && ob.gate.open <= .8);
	const hitsClosedGate = (x, z) => {
		for (let i = 0; i < closedGates.length; i++) {
			const g = closedGates[i];
			if (x >= g.x0 - .8 && x <= g.x1 + .8 && z >= g.z0 - .8 && z <= g.z1 + .8) return true;
		}
		return false;
	};
	const cellOk = (cx, cz) => {
		if (!level.inBounds(cx, cz) || level.isSolid(cx, cz)) return false;
		const idx = cz * S + cx;
		const rid = level.regionOf ? level.regionOf[idx] : null;
		if (rid && rid.startsWith("passage_")) return false;
		if (homeLevel !== null && rid && level.getRegion) {
			const r = level.getRegion(rid);
			if (r && r.level !== void 0 && r.level !== homeLevel) return false;
		}
		const wx = (cx + .5) * cs;
		const wz = (cz + .5) * cs;
		if (level.towers && level.towers.length && level.inTowerShell(wx, wz)) return false;
		if (hitsClosedGate(wx, wz)) return false;
		return true;
	};
	const parent = new Map();
	const depth = new Map();
	const queue = [startIdx];
	parent.set(startIdx, -1);
	depth.set(startIdx, 0);
	const otherRoom = [];
	const sameRoom = [];
	const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
	const maxNodes = 240;
	const maxDepth = 16;
	let head = 0;
	while (head < queue.length && parent.size < maxNodes) {
		const cur = queue[head++];
		const d = depth.get(cur);
		const cx = cur % S;
		const cz = (cur - cx) / S;
		const curWx = (cx + .5) * cs;
		const curWz = (cz + .5) * cs;
		const fA = level.floorAtCell(cx, cz);
		const cA = level.ceilAt(curWx, curWz);
		if (d >= 2) {
			const distHome = Math.hypot(curWx - (e.homeX ?? e.x), curWz - (e.homeZ ?? e.z));
			if (distHome <= 56) {
				const rid = level.regionOf ? level.regionOf[cur] : null;
				if (rid && curRegId && rid !== curRegId) otherRoom.push(cur);
				else sameRoom.push(cur);
			}
		}
		if (d >= maxDepth) continue;
		// Shuffle neighbor scan order slightly using deterministic step offset so flyers explore all directions
		const off = (cur + Math.floor((e.hoverT || 0) * 7) + e.id) & 3;
		for (let k = 0; k < 4; k++) {
			const [ox, oz] = DIRS4[(k + off) & 3];
			const nx = cx + ox;
			const nz = cz + oz;
			if (!cellOk(nx, nz)) continue;
			const ni = nz * S + nx;
			if (parent.has(ni)) continue;
			const wx = (nx + .5) * cs;
			const wz = (nz + .5) * cs;
			const fB = level.floorAtCell(nx, nz);
			const cB = level.ceilAt(wx, wz);
			if (Math.min(cA, cB) - Math.max(fA, fB) < bodyH + .75) continue;
			parent.set(ni, cur);
			depth.set(ni, d + 1);
			queue.push(ni);
		}
	}
	const pool = otherRoom.length && (sameRoom.length === 0 || rng.float() < .72) ? otherRoom : sameRoom;
	if (!pool.length) return null;
	const targetIdx = pool[Math.floor(rng.float() * pool.length)];
	const chain = [];
	let cur = targetIdx;
	while (cur !== -1 && cur !== startIdx) {
		const cx = cur % S;
		const cz = (cur - cx) / S;
		chain.push({ x: (cx + .5) * cs, z: (cz + .5) * cs });
		cur = parent.get(cur);
	}
	chain.reverse();
	return chain.length ? chain : null;
}
/** Airborne idle patrol shared by all flying enemies: stays aloft, glides smoothly through doorways and into neighboring rooms. */
function flyerIdlePatrol(e, ctx, dt, opts = {}) {
	const speed = enemySpeed(e) * (opts.speedMult ?? .55);
	const patrolH = opts.patrolH ?? Math.max(2.2, (e.cruiseH ?? 3.4) * .85);
	const bobFreq = opts.bobFreq ?? 1.5;
	const bobAmp = opts.bobAmp ?? .4;
	const bodyH = 1.75 * ENEMY_SCALE[e.type].scale;
	// Keep territory post moving with the patrolling flyer so it reacts to the player in any room it enters
	e.postX = e.x;
	e.postZ = e.z;
	// Brief hover-scan pause between room patrol legs
	if ((e.flyWait || 0) > 0) {
		e.flyWait -= dt;
		const curCeil = ctx.level.ceilAtForY(e.x, e.z, e.y);
		const maxH = Math.max(.4, curCeil - e.y - bodyH - .35);
		const wantH = Math.min(maxH, patrolH + Math.sin((e.hoverT || 0) * bobFreq) * bobAmp);
		e.leapY = (e.leapY || 0) + (wantH - (e.leapY || 0)) * Math.min(1, 2.5 * dt);
		e.leapVy = 0;
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt, true);
		e.yaw += Math.sin((e.hoverT || 0) * 1.1 + e.id) * dt * .65;
		return;
	}
	e.flyRouteT = (e.flyRouteT || 0) + dt;
	if (!e.flyRoute || !e.flyRoute.length || e.flyRouteT > 18 || (e.flyStuckT || 0) > 1.4) {
		e.flyRoute = pickFlyerPatrolRoute(e, ctx);
		e.flyRouteT = 0;
		e.flyStuckT = 0;
		if (!e.flyRoute) {
			e.flyWait = ctx.rng.range(.8, 1.6);
			return;
		}
	}
	// Smoothly advance / corner-cut waypoints along the route
	while (e.flyRoute.length > 0) {
		const wp = e.flyRoute[0];
		if (Math.hypot(wp.x - e.x, wp.z - e.z) < 1.8) {
			e.flyRoute.shift();
			e.flyStuckT = 0;
			continue;
		}
		if (e.flyRoute.length > 1) {
			const nxt = e.flyRoute[1];
			const ndx = nxt.x - e.x;
			const ndz = nxt.z - e.z;
			const nd = Math.hypot(ndx, ndz);
			if (nd < 10 && airClear(ctx.level, e.x, e.z, ndx, ndz, nd, e.radius + .25)) {
				const midCeil = ctx.level.ceilAt((e.x + nxt.x) * .5, (e.z + nxt.z) * .5);
				const midFloor = ctx.level.floorAt((e.x + nxt.x) * .5, (e.z + nxt.z) * .5);
				if (midCeil - midFloor >= bodyH + .85) {
					e.flyRoute.shift();
					continue;
				}
			}
		}
		break;
	}
	if (!e.flyRoute.length) {
		e.flyWait = ctx.rng.range(.8, 2.2);
		return;
	}
	const wp = e.flyRoute[0];
	const dx = wp.x - e.x;
	const dz = wp.z - e.z;
	const d = Math.hypot(dx, dz) || 1;
	const nx = dx / d;
	const nz = dz / d;
	// Look ahead toward upcoming doorways/archways and dip altitude early so the flyer glides cleanly under low headers
	const lookD = Math.min(d, 3);
	const ax = e.x + nx * lookD;
	const az = e.z + nz * lookD;
	const curFloor = e.y;
	const aheadFloor = ctx.level.floorAt(ax, az);
	const curCeil = ctx.level.ceilAtForY(e.x, e.z, curFloor);
	const aheadCeil = ctx.level.ceilAtForY(ax, az, aheadFloor);
	const safeCeil = Math.min(curCeil, aheadCeil);
	const maxTotalY = safeCeil - bodyH - .35;
	const minTotalY = Math.max(curFloor, aheadFloor) + .85;
	const desiredTotalY = Math.max(minTotalY, curFloor + patrolH + Math.sin((e.hoverT || 0) * bobFreq) * bobAmp);
	const targetTotalY = Math.min(maxTotalY, Math.max(curFloor + .4, desiredTotalY));
	const wantLeapY = Math.max(.4, targetTotalY - e.y);
	e.leapY = (e.leapY || 0) + (wantLeapY - (e.leapY || 0)) * Math.min(1, 3.2 * dt);
	e.leapVy = 0;
	moveInDir(e, ctx, nx, nz, speed, dt, 6, true, true);
	if (e.speedNow < .45) e.flyStuckT = (e.flyStuckT || 0) + dt;
	else e.flyStuckT = Math.max(0, (e.flyStuckT || 0) - dt * 2);
}
// ---------------------------------------------------------------------------------------
// TACTICS: short movement routines so enemies don't always run straight at the player.
// They only run while the enemy is alert, sees the player and is in its normal base state.
// Any attack range, damage or stun cancels the routine and hands control back to the AI.
// ---------------------------------------------------------------------------------------
var TACTIC_WEIGHTS = {
	ghoul: { flank: 3, lurk: 2, cover: 2 },
	knight: { flank: 2, fallback: 3, cover: 2 },
	fiend: { lurk: 3, flank: 3, cover: 1 },
	stalker: { flank: 4, cover: 2 },
	juggernaut: { lurk: 4, flank: 2 },
	wolf: { flank: 4, lurk: 2, cover: 1 },
	sasquatch: { lurk: 3, flank: 2 }
	// husk, brute and crawler have their own routines (lurching, guarding, hit-and-hide)
};
var TACTIC_MIN_DIST = { husk: 3.5, brute: 4.5, crawler: 4, ghoul: 3.5, knight: 4, fiend: 5, stalker: 4, warlock: 4, juggernaut: 5, wolf: 4, sasquatch: 5 };
/** A spot near the player that the player cannot currently see (behind a pillar or wall) and that is closer than we are. */
function findHidePoint(e, ctx) {
	const p = ctx.player;
	const level = ctx.level;
	let best = null;
	let bestD = 1e9;
	for (let i = 0; i < 26; i++) {
		const a = ctx.rng.range(0, Math.PI * 2);
		const r = ctx.rng.range(3, 8);
		const x = e.x + Math.cos(a) * r;
		const z = e.z + Math.sin(a) * r;
		if (!ctx.nav.isWalkable(Math.floor(x / level.cell), Math.floor(z / level.cell))) continue;
		const fy = level.floorAt(x, z);
		if (Math.abs(fy - e.y) > 1.2) continue;
		if (ctx.physics.hasLOS(x, fy + 1.3, z, p.x, p.eyeY, p.z)) continue;
		const d = Math.hypot(x - p.x, z - p.z);
		if (d < 2.5 || d >= e.distP - 1.5) continue;
		if (d < bestD) {
			bestD = d;
			best = { x, z };
		}
	}
	return best;
}
function pickTactic(e, ctx) {
	const w = TACTIC_WEIGHTS[e.type];
	let total = 0;
	for (const k in w) total += w[k];
	let r = ctx.rng.next() * total;
	for (const k in w) {
		r -= w[k];
		if (r <= 0) return k;
	}
	return "flank";
}
function findCoverPoint(e, ctx) {
	const p = ctx.player;
	const level = ctx.level;
	let best = null;
	let bestD = 1e9;
	for (let i = 0; i < 14; i++) {
		const a = ctx.rng.range(0, Math.PI * 2);
		const r = ctx.rng.range(4, 9);
		const x = e.x + Math.cos(a) * r;
		const z = e.z + Math.sin(a) * r;
		if (!ctx.nav.isWalkable(Math.floor(x / level.cell), Math.floor(z / level.cell))) continue;
		const fy = level.floorAt(x, z);
		if (Math.abs(fy - e.y) > 1.2) continue;
		if (ctx.physics.hasLOS(x, fy + 1.45, z, p.x, p.eyeY, p.z)) continue;
		const d = Math.hypot(x - e.x, z - e.z);
		if (d < bestD) {
			bestD = d;
			best = { x, z };
		}
	}
	return best;
}
function endTactic(e, ctx, cool = null) {
	e.tac = null;
	e.tacCool = cool ?? ctx.rng.range(3.5, 7.5);
}
/** Returns true when a routine handled this enemy for this frame (so its normal AI is skipped). */
function runTactics(e, ctx, dt) {
	const ai = e.ai;
	if (!TACTIC_WEIGHTS[e.type]) return false;
	if (e.tacCool === void 0) e.tacCool = ctx.rng.range(1, 4);
	const p = ctx.player;
	if (!e.tac) {
		e.tacCool -= dt;
		if (e.tacCool > 0 || !e.alert || !e.seesPlayer || !p.alive) return false;
		if (e.state !== ai.base || e.attackKind || e.stunned || e.stagger > 0 || (e.leapY || 0) > .2) return false;
		if (e.distP < 6 || e.distP > 28) return false;
		const kind = pickTactic(e, ctx);
		const tac = {
			kind,
			t: 0,
			dur: ctx.rng.range(2.2, 4.2),
			dir: ctx.rng.sign(),
			phase: "move",
			wait: 0
		};
		if (kind === "cover") {
			tac.pt = findCoverPoint(e, ctx);
			tac.dur = 6;
			if (!tac.pt) {
				e.tacCool = ctx.rng.range(1, 2);
				return false;
			}
		}
		e.tac = tac;
	}
	const tac = e.tac;
	updateSenses(e, ctx, dt);
	tac.t += dt;
	const minD = TACTIC_MIN_DIST[e.type] ?? 4;
	if (!p.alive || e.hurtFlash > .1 || e.stunned || e.stagger > 0 || e.attackKind || e.state !== ai.base || tac.t > tac.dur + (tac.kind === "cover" ? 2 : 0) || tac.phase === "move" && e.distP < minD) {
		if (e.hurtFlash > .1 || e.distP < minD) e.alert = true;
		endTactic(e, ctx, e.hurtFlash > .1 ? 1.5 : null);
		return false;
	}
	const speed = enemySpeed(e);
	const toP = yawToward(p.x - e.x, p.z - e.z);
	const level = ctx.level;
	if (tac.kind === "lurk") {
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt);
		turnToward(e, toP, 5, dt);
		return true;
	}
	if (tac.kind === "flank") {
		const a0 = Math.atan2(e.z - p.z, e.x - p.x);
		const R = Math.max(6, Math.min(e.distP, 13));
		const a = a0 + tac.dir * .7;
		let px = p.x + Math.cos(a) * R;
		let pz = p.z + Math.sin(a) * R;
		const ok = (x, z) => ctx.nav.isWalkable(Math.floor(x / level.cell), Math.floor(z / level.cell)) && Math.abs(level.floorAt(x, z) - e.y) <= 1.2;
		if (!ok(px, pz)) {
			tac.dir = -tac.dir;
			px = p.x + Math.cos(a0 + tac.dir * .7) * R;
			pz = p.z + Math.sin(a0 + tac.dir * .7) * R;
			if (!ok(px, pz)) {
				endTactic(e, ctx, ctx.rng.range(1.5, 3));
				return false;
			}
		}
		moveToward(e, ctx, px, pz, speed * .9, dt, { stopDist: .8, faceMove: false });
		turnToward(e, toP, 6, dt);
		return true;
	}
	if (tac.kind === "fallback") {
		const dx = e.x - p.x;
		const dz = e.z - p.z;
		const d = Math.hypot(dx, dz) || 1;
		if (d > 15 || !ctx.physics.sweepClear(e.x, e.z, dx / d, dz / d, 2.2, e.radius, e.y)) {
			endTactic(e, ctx, ctx.rng.range(1.5, 3));
			return false;
		}
		moveInDir(e, ctx, dx / d, dz / d, speed * .85, dt, 7, false);
		turnToward(e, toP, 6, dt);
		return true;
	}
	// cover: slip behind something, wait out of sight, then resume the hunt
	if (tac.phase === "move") {
		if (moveToward(e, ctx, tac.pt.x, tac.pt.z, speed, dt, { stopDist: 1 })) {
			tac.phase = "wait";
			tac.wait = ctx.rng.range(1, 2.2);
		}
		return true;
	}
	dampVelocity(e, dt);
	stepEnemyBody(e, ctx, dt);
	scanLook(e, dt);
	tac.wait -= dt;
	if (tac.wait <= 0) {
		e.alert = true;
		e.lastKnown = { x: p.x, z: p.z };
		endTactic(e, ctx);
		return true;
	}
	return true;
}
/** The Iron Executioner (juggernaut) picks up a loose crate / barrel lying nearby and hurl it at the player. */
var THROWERS = { juggernaut: 1 };
function endThrow(e, ctx, cool) {
	const th = e.thr;
	if (th && th.prop) {
		if (th.prop.held === e) {
			th.prop.held = null;
			th.prop.x = e.x;
			th.prop.z = e.z;
			th.prop.y = e.y;
		}
		if (th.prop.claimed === e) th.prop.claimed = null;
	}
	e.thr = null;
	e.throwArm = null;
	if (e.attackKind === "throw") e.attackKind = null;
	e.throwCool = cool ?? ctx.rng.range(4, 8);
}
function runThrow(e, ctx, dt) {
	if (!THROWERS[e.type] || !ctx.world.props) return false;
	const p = ctx.player;
	if (e.throwCool === void 0) e.throwCool = ctx.rng.range(1.5, 5);
	if (!e.thr) {
		e.throwCool -= dt;
		if (e.throwCool > 0 || !e.alert || !e.seesPlayer || !p.alive) return false;
		if (e.state !== e.ai.base || e.attackKind || e.stunned || e.stagger > 0 || (e.leapY || 0) > .2) return false;
		if (countArms(e) === 0 || countLegs(e) < 2 || e.distP < 6 || e.distP > 24) return false;
		const prop = ctx.world.props.nearest(e, 8);
		if (!prop) {
			e.throwCool = ctx.rng.range(1.5, 3);
			return false;
		}
		prop.claimed = e;
		e.thr = { prop, phase: "go", t: 0 };
	}
	const th = e.thr;
	th.t += dt;
	updateSenses(e, ctx, dt);
	const lost = countArms(e) === 0 || countLegs(e) < 2 || e.stunned || e.stagger > 0 || e.hurtFlash > .25 || !p.alive || th.prop.removed;
	if (lost || th.phase === "go" && th.t > 6) {
		endThrow(e, ctx, lost ? ctx.rng.range(2, 4) : void 0);
		return false;
	}
	const speed = enemySpeed(e);
	const sc = ENEMY_SCALE[e.type].scale;
	if (th.phase === "go") {
		e.attackKind = null;
		if (moveToward(e, ctx, th.prop.x, th.prop.z, speed, dt, { stopDist: e.radius + .85 })) {
			th.phase = "grab";
			th.t = 0;
			th.prop.held = e;
			ctx.bus.emit("prop:grab", { x: e.x, y: e.y, z: e.z });
		}
		return true;
	}
	dampVelocity(e, dt);
	stepEnemyBody(e, ctx, dt);
	if (th.phase === "grab") {
		turnToward(e, yawToward(p.x - e.x, p.z - e.z), 5, dt);
		e.throwArm = Math.min(2.6, th.t / .5 * 2.6);
		if (th.t >= .5) {
			th.phase = "wind";
			th.t = 0;
			e.attackKind = "throw";
		}
		return true;
	}
	if (th.phase === "wind") {
		turnToward(e, yawToward(p.x - e.x, p.z - e.z), 7, dt);
		e.throwArm = 2.6;
		if (th.t >= .55) {
			th.phase = "release";
			th.t = 0;
			const fx = -Math.sin(e.yaw);
			const fz = -Math.cos(e.yaw);
			const ox = e.x + fx * (e.radius + .1);
			const oz = e.z + fz * (e.radius + .1);
			const oy = e.y + 1.9 * sc + .3;
			const tx = p.x + (p.vx || 0) * .25;
			const tz = p.z + (p.vz || 0) * .25;
			const ty = p.y + 1.1;
			const dist = Math.hypot(tx - ox, tz - oz) || 1;
			const spd = 17;
			const T = dist / spd;
			const g = 14;
			const vy = (ty - oy) / T + .5 * g * T;
			const kind = th.prop.kind;
			ctx.world.props.remove(th.prop);
			ctx.world.spawnProjectile(kind, ox, oy, oz, (tx - ox) / T, vy, (tz - oz) / T, 18, e, g);
			ctx.bus.emit("prop:throw", { x: ox, y: oy, z: oz });
		}
		return true;
	}
	// release: arms swing down, then back to normal
	e.throwArm = Math.max(-.4, 2.6 - th.t / .22 * 3);
	if (th.t >= .35) {
		th.prop.removed = true;
		endThrow(e, ctx);
	}
	return true;
}
// ---------------------------------------------------------------------------------------
// PACK DISCIPLINE: enemies take turns instead of all piling in at once.
//  - Only MELEE_SLOTS enemies at a time hold an "attack turn". The others can't start a close attack; once they are
//    near they circle at their own distance (HOLD_RING), waiting, and step in when a turn frees up.
//  - Two close attacks never start within MELEE_GAP seconds of each other, and two shots / spells / throws never
//    start within RANGED_GAP seconds, so hits and projectiles come one after another, not all together.
// TERRITORY: every enemy (except the ones that already hold a post: archer, warlock, Satan, perched foes) has a
// patch of ground. If the player leaves it, or stays out of sight long enough, it gives up and walks / flies back.
// Being hurt makes it angry for a while and it follows further.
// ---------------------------------------------------------------------------------------
var MELEE_SLOTS = 2;
var MELEE_GAP = .4;
var RANGED_GAP = .8;
var TURN_MAX = 7;
var HOLD_RING = { ghoul: 4.5, husk: 4.8, brute: 5.6, crawler: 6.5, fiend: 7, stalker: 6, juggernaut: 7, wolf: 6.5, sasquatch: 6.5 };
var RANGED_KINDS = { shoot: 1, spit: 1, cast: 1, wavecast: 1, throw: 1, screech: 1 };
var RANGED_TIMERS = { knight: ["reload"], archer: ["reload"], warlock: ["reload", "cool"], fiend: ["spitCool"], juggernaut: ["throwCool"], owl: ["screechCool"] };
var NOT_ATTACKS = { howl: 1, pound: 1, roar: 1, stun: 1 };
var RANGED_TYPES = { knight: 1, archer: 1, warlock: 1, cherub: 1 };
// how far from its own spot an enemy will follow you, and how many seconds out of sight before it gives up
var LEASH = { ghoul: 20, husk: 17, brute: 14, crawler: 28, knight: 24, fiend: 28, stalker: 34, juggernaut: 20, wolf: 30, sasquatch: 24, gargoyle: 26, owl: 28, angel: 22, cherub: 24 };
var GIVE_UP = { ghoul: 4, husk: 6, brute: 5, crawler: 9, knight: 8, fiend: 8, stalker: 14, juggernaut: 6, wolf: 10, sasquatch: 7, gargoyle: 7, owl: 7, angel: 6, cherub: 6 };
// wanderers have no fixed spot: when they give up they just carry on drifting/patrolling from wherever they are
var WANDERERS = { ghoul: 1, gargoyle: 1, owl: 1, angel: 1, cherub: 1 };
function outsideTerritory(e, p) {
	if (!LEASH[e.type] || e.perch || e.postX === void 0 || (e.provokedT || 0) > 0) return false;
	return Math.hypot(p.x - e.postX, p.z - e.postZ) > LEASH[e.type] + 3;
}
function aiDirector(ctx) {
	const w = ctx.world;
	if (!w._aiDirector) w._aiDirector = { frame: -1, holders: new Set(), lastMelee: -9, lastShot: -9 };
	return w._aiDirector;
}
function releaseTurn(d, e, rest) {
	d.holders.delete(e);
	e.hasTurn = false;
	e.turnT = 0;
	e.turnRest = rest;
}
/** Once per frame: drop finished turns and hand free ones to the enemies that have waited longest / are closest. */
function refreshTurns(d, ctx) {
	const now = ctx.world.time;
	if (d.frame === now) return;
	// new run / level (the clock starts again from 0): forget everything from before
	if (now < d.frame) {
		for (const e of d.holders) e.hasTurn = false;
		d.holders.clear();
		d.lastMelee = -9;
		d.lastShot = -9;
	}
	d.frame = now;
	const p = ctx.player;
	for (const e of d.holders) {
		if (!ctx.enemies.includes(e) || !e.alive || e.removed || e.flung || e.harpooned || e.slumped || !e.alert || e.returning || (e.turnT > TURN_MAX && !e.attackKind)) releaseTurn(d, e, ctx.rng.range(1, 2.2));
	}
	const livingPlayers = ctx.world?.deathmatch
		? (ctx.world.players || []).filter((pl) => pl && pl.alive)
		: (p && p.alive ? [p] : []);
	if (d.holders.size >= MELEE_SLOTS || livingPlayers.length === 0) return;
	const cands = [];
	for (const e of ctx.enemies) {
		if (!e.alive || !e.ai || e.hasTurn || !e.alert || e.returning || e.flung || e.harpooned || e.slumped || e.type === "satan") continue;
		if ((e.turnRest || 0) > 0) continue;
		let dist = Infinity;
		let dy = Infinity;
		for (let i = 0; i < livingPlayers.length; i++) {
			const lp = livingPlayers[i];
			const dd = Math.hypot(e.x - lp.x, e.z - lp.z);
			if (dd < dist) {
				dist = dd;
				dy = Math.abs(e.y - lp.y);
			}
		}
		if (dist > 32 || dy > 8) continue;
		cands.push({ e, score: dist - (e.seesPlayer ? 3 : 0) - Math.min(6, (e.waitT || 0) * 1.2) + (RANGED_TYPES[e.type] ? 6 : 0) });
	}
	cands.sort((a, b) => a.score - b.score);
	for (const c of cands) {
		if (d.holders.size >= MELEE_SLOTS) break;
		d.holders.add(c.e);
		c.e.hasTurn = true;
		c.e.turnT = 0;
		c.e.waitT = 0;
	}
}
/** No turn yet: circle at this enemy's own distance, facing the player, drifting side to side. */
function waitYourTurn(e, ctx, dt) {
	updateSenses(e, ctx, dt);
	updateCrawlPitch(e, dt);
	e.stateT += dt;
	if (handleStagger(e, ctx, dt)) return;
	const p = ctx.player;
	const R = HOLD_RING[e.type] ?? 6;
	const dist = e.distP;
	turnToward(e, yawToward(p.x - e.x, p.z - e.z), 6, dt);
	e.waitStrafeT = (e.waitStrafeT ?? 0) - dt;
	if (e.waitStrafeT <= 0) {
		e.waitStrafe = ctx.rng.next() < .25 ? 0 : ctx.rng.sign();
		e.waitStrafeT = ctx.rng.range(1.1, 2.6);
	}
	const ax = (e.x - p.x) / (dist || 1);
	const az = (e.z - p.z) / (dist || 1);
	const s = e.waitStrafe ?? 1;
	const radial = Math.max(-1, Math.min(1, (dist - R) / 2.5));
	let mx = -az * s * .6 - ax * radial;
	let mz = ax * s * .6 - az * radial;
	const ml = Math.hypot(mx, mz);
	if (ml < .08) {
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt);
		return;
	}
	mx /= ml;
	mz /= ml;
	if (ctx.physics.sweepClear(e.x, e.z, mx, mz, 1.6, e.radius, e.y)) moveInDir(e, ctx, mx, mz, enemySpeed(e) * .45, dt, 6, false);
	else {
		e.waitStrafe = -s;
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt);
	}
}
function startReturn(e, ctx) {
	e.alert = false;
	e.lastKnown = null;
	e.lostT = 0;
	e.attackKind = null;
	e.charging = false;
	if (e.tac) endTactic(e, ctx);
	if (e.thr) endThrow(e, ctx);
	if (e.hasTurn) releaseTurn(aiDirector(ctx), e, 1);
	e.patrolPt = null;
	e.returnT = 0;
	if (WANDERERS[e.type]) {
		e.returning = false;
		e.postX = e.x;
		e.postZ = e.z;
	} else e.returning = true;
	setState(e, "idle");
}
/** Walk (or fly) back to its own spot. Returns true while still on the way. */
function returnHome(e, ctx, dt) {
	updateSenses(e, ctx, dt);
	updateCrawlPitch(e, dt);
	e.returnT = (e.returnT || 0) + dt;
	if (e.alert) {
		// saw the player inside its patch again: back to the fight
		e.returning = false;
		return false;
	}
	if (handleStagger(e, ctx, dt)) return true;
	const dx = e.postX - e.x;
	const dz = e.postZ - e.z;
	const d = Math.hypot(dx, dz);
	const speed = enemySpeed(e);
	if (FLYERS[e.type] && countLegs(e) > 0 && !(e.wingLost && (e.wingLost.L || e.wingLost.R))) {
		const ceil = ctx.level.ceilAt(e.x, e.z);
		const maxH = Math.max(0, ceil - e.y - 2.4);
		e.leapY = (e.leapY || 0) + (Math.min(maxH, e.cruiseH ?? 3.5) - (e.leapY || 0)) * Math.min(1, 2 * dt);
		e.leapVy = 0;
		if (d > 1.5) gargoyleFly(e, ctx, dx / d, dz / d, speed * .7, dt);
		else {
			dampVelocity(e, dt);
			stepEnemyBody(e, ctx, dt, true);
		}
	} else if (d > 1.2) moveToward(e, ctx, e.postX, e.postZ, speed * .55, dt, { stopDist: 1.2, turnRate: 3 });
	if (d <= 1.5 || e.returnT > 25) {
		e.returning = false;
		e.homeX = e.postX;
		e.homeZ = e.postZ;
		e.patrolPt = null;
		setState(e, "idle");
		return false;
	}
	return true;
}
/** Territory check for an alert enemy in its normal state: give up when the player is lost or far outside its patch. */
function checkGiveUp(e, ctx) {
	if (!LEASH[e.type] || e.perch || !e.alert || e.attackKind || e.state !== e.ai.base || e.flung || e.harpooned) return false;
	const p = ctx.player;
	const lost = (e.lostT || 0) > GIVE_UP[e.type];
	const tooFar = (e.provokedT || 0) <= 0 && Math.hypot(e.x - e.postX, e.z - e.postZ) > LEASH[e.type] && Math.hypot(p.x - e.postX, p.z - e.postZ) > LEASH[e.type] + 4 && e.distP > 6;
	if (!p.alive || lost || tooFar) {
		startReturn(e, ctx);
		return true;
	}
	return false;
}
/** Hold back attacks that would pile on (no turn, or another enemy just started one). */
function gateAttacks(e, ctx, d) {
	const now = ctx.world.time;
	if (e.type === "satan") return;
	// point-blank and nobody else swung a moment ago: it may hit back even without a turn
	const pointBlank = e.distP < 2.1 && now - d.lastMelee > 1.1;
	if ((!e.hasTurn && !pointBlank) || now - d.lastMelee < MELEE_GAP) e.cool = Math.max(e.cool ?? 0, .2);
	if (now - d.lastShot < RANGED_GAP) {
		const ts = RANGED_TIMERS[e.type];
		if (ts) for (const f of ts) if ((e[f] ?? 0) < .15) e[f] = ctx.rng.range(.2, .7);
		if ((e.shootCool ?? 1) < .15) e.shootCool = ctx.rng.range(.2, .7);
	}
}
/** Should this enemy hang back and circle instead of closing in? */
function shouldWait(e, ctx) {
	const p = ctx.player;
	if (e.hasTurn || !HOLD_RING[e.type] || !e.alert || !e.seesPlayer || !p.alive) return false;
	if (e.state !== e.ai.base || e.attackKind || e.tac || e.thr || e.stunned || e.stagger > 0 || (e.leapY || 0) > .2) return false;
	if (countLegs(e) === 0 || !heightClose(e, p, 2.5) || e.distP < 2.1) return false;
	return e.distP < HOLD_RING[e.type] + 1.5;
}
function rangedSlotFree(ctx) {
	return ctx.world.time - aiDirector(ctx).lastShot >= RANGED_GAP;
}
function claimRangedSlot(ctx) {
	aiDirector(ctx).lastShot = ctx.world.time;
}
/** The one entry point the world calls each frame for every living, free enemy. */
function runEnemyAI(e, ctx, dt) {
	const d = aiDirector(ctx);
	refreshTurns(d, ctx);
	if (e.postX === void 0) {
		e.postX = e.x;
		e.postZ = e.z;
	}
	if (WANDERERS[e.type] && !e.alert) {
		e.postX = e.x;
		e.postZ = e.z;
	}
	if (e.turnRest > 0) e.turnRest -= dt;
	if (e.hasTurn) e.turnT = (e.turnT || 0) + dt;
	e.provokedT = Math.max(0, (e.provokedT || 0) - dt);
	if ((e.hurtFlash || 0) > .1 || e.harpooned) {
		e.provokedT = 7;
		if (e.returning) {
			e.returning = false;
			e.alert = true;
			e.lastKnown = { x: ctx.player.x, z: ctx.player.z };
		}
	}
	const wasKind = e.attackKind;
	runEnemyBrain(e, ctx, dt, d);
	// note when a new attack starts, so the next one waits its turn
	if (e.attackKind && e.attackKind !== wasKind) {
		if (RANGED_KINDS[e.attackKind]) d.lastShot = ctx.world.time;
		else if (!NOT_ATTACKS[e.attackKind]) d.lastMelee = ctx.world.time;
	}
	// a finished attack hands the turn on to someone else
	if (wasKind && !e.attackKind && e.hasTurn && !RANGED_KINDS[wasKind] && wasKind !== "howl" && wasKind !== "pound" && wasKind !== "roar") releaseTurn(d, e, ctx.rng.range(1.2, 2.6));
}
function runEnemyBrain(e, ctx, dt, d) {
	if (e.slumped) {
		e.slumpT = (e.slumpT || 0) + dt;
		const k = Math.min(1, e.slumpT / .7);
		e.slumpDrop = (e.slumpMax || .34) * k * k * (3 - 2 * k);
		e.attackKind = null;
		e.charging = false;
		e.windup = 0;
		e.throwArm = null;
		if ((e.leapY || 0) > 0) {
			e.leapVy = (e.leapVy ?? 0) - 24 * dt;
			e.leapY = Math.max(0, (e.leapY || 0) + e.leapVy * dt);
		}
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt);
		return;
	}
	// in the tower, walking enemies never step off the platform they stand on (archers do this themselves)
	const guard = ctx.level.tower && !FLYERS[e.type] && ctx.level.inTowerArea(e.x, e.z) && e.type !== "archer";
	const px = e.x, pz = e.z, py = e.y;
	const L = ctx.level;
	// God's throne room is off limits to every enemy, walking or flying (Johnny). One knocked in by a hit is put back
	// out in front of the golden gate.
	if (L.enemyForbiddenAt && e.alive && !e.flung && !e.harpooned && !e.cutscene && L.enemyForbiddenAt(e.x, e.z)) {
		const g = L.gates && L.gates.find((gg) => gg.level === 4);
		if (g) {
			e.x = g.x + (Math.random() - .5) * 3;
			e.z = g.z + 4;
			e.vx = e.vz = 0;
			return;
		}
	}
	let handled = false;
	if (e.returning) handled = returnHome(e, ctx, dt);
	else if (checkGiveUp(e, ctx) && e.returning) handled = returnHome(e, ctx, dt) || true;
	if (!handled) {
		if (e.alert && !e.hasTurn) e.waitT = (e.waitT || 0) + dt;
		gateAttacks(e, ctx, d);
		if (runThrow(e, ctx, dt)) handled = true;
		else if (shouldWait(e, ctx)) waitYourTurn(e, ctx, dt);
		else if (!runTactics(e, ctx, dt)) e.ai.update(e, ctx, dt);
	}
	if (guard) ledgeGuard(e, ctx, px, pz, py);
	// perched enemies (forest canopy walkways) never leave their walkway on their own: no step, lunge or pounce off it
	if (e.perch) perchGuard(e, ctx, px, pz, py);
	// a step that would take it into the throne room is undone
	if (L.enemyForbiddenAt && !e.flung && !e.harpooned && !e.cutscene && L.enemyForbiddenAt(e.x, e.z)) {
		e.x = px;
		e.z = pz;
		e.vx = 0;
		e.vz = 0;
		e.strafe = -(e.strafe ?? 1);
	}
}

// ---------------------------------------------------------------------------------------
// DEMON ARCHER: holds its perch, strafes along it and looses single aimed arrows from range.
// It never steps off the edge of the platform it stands on. Claws at anyone who gets close.
var ARCHER_MIN_RANGE = 6;
var ARCHER_AIM_TIME = .85;
var ARCHER_ARROW_SPEED = 28;
function canDrawBow(e) {
	return countArms(e) === 2 && !e.parts.head.severed;
}
/** Can an arrow loosed from the bow reach the player at this height (no platform edge or wall in the way)? */
function archerShotClear(e, ctx, ty) {
	const p = ctx.player;
	const mx = e.x, my = e.y + 1.5, mz = e.z;
	const dx = p.x - mx, dy = p.y + ty - my, dz = p.z - mz;
	const d = Math.hypot(dx, dy, dz) || 1;
	const hit = ctx.physics.raycast(mx, my, mz, dx / d, dy / d, dz / d, d - .4);
	return !hit;
}
/** Undo a step that would take an enemy off the edge of the surface it stands on. */
function ledgeGuard(e, ctx, px, pz, py) {
	if (!e.alive || e.flung || e.harpooned || (e.leapY || 0) > .3) return;
	const sup = ctx.level.floorAtForY(e.x, e.z, py, 1.15);
	if (sup < py - .7) {
		e.x = px;
		e.z = pz;
		e.y = py;
		e.vx = 0;
		e.vz = 0;
		e.strafe = -(e.strafe ?? 1);
	}
}
/** Keep a perched enemy on the walkway it stands on (only a harpoon pull or a fling takes it off). */
function perchGuard(e, ctx, px, pz, py) {
	// pulled or flung off by the player: from then on it is an ordinary enemy
	if (e.flung || e.harpooned) { e.perch = false; return; }
	if (!e.alive) return;
	const sup = ctx.level.floorAtForY(e.x, e.z, py, .6);
	if (sup < py - .5) {
		e.x = px;
		e.z = pz;
		e.y = py;
		e.vx = 0;
		e.vz = 0;
		e.leapY = 0;
		e.leapVy = 0;
		e.strafe = -(e.strafe ?? 1);
	} else if (e.y < py - .5) {
		// never sink off it either
		e.y = py;
	}
}
var ArcherAI = {
	base: "engage",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.reload = ctx.rng.range(.8, 2);
		e.strafe = ctx.rng.sign();
		e.strafeT = 0;
		e.cool = 0;
	},
	update(e, ctx, dt) {
		const px = e.x, pz = e.z, py = e.y;
		ArcherAI.think(e, ctx, dt);
		ledgeGuard(e, ctx, px, pz, py);
	},
	think(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.reload = (e.reload ?? 0) - dt;
		e.cool = (e.cool ?? 0) - dt;
		if (handleStagger(e, ctx, dt)) return;
		const player = ctx.player;
		const speed = enemySpeed(e);
		if (countArms(e) === 0 && e.alert && e.state !== "flee") {
			e.attackKind = null;
			setState(e, "flee");
		}
		switch (e.state) {
			case "idle":
				e.attackKind = null;
				if (e.alert) return setState(e, "engage");
				if (!e.patrolPt || Math.hypot(e.patrolPt.x - e.homeX, e.patrolPt.z - e.homeZ) > 5) e.patrolPt = { x: e.homeX + ctx.rng.range(-3, 3), z: e.homeZ + ctx.rng.range(-3, 3) };
				if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .35, dt, { stopDist: .7, turnRate: 2.2 })) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.pauseT = (e.pauseT || 0) + dt;
					if (e.pauseT > 2.5) {
						e.pauseT = 0;
						e.patrolPt = null;
					}
				}
				return;
			case "engage": {
				e.attackKind = null;
				if (!player.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				const dist = e.distP;
				if (e.seesPlayer && heightClose(e, player) && dist < 1.9 && e.cool <= 0 && countArms(e) > 0) {
					e.attackKind = "claw";
					e.hit = false;
					ctx.bus.emit("enemy:attack", { enemy: e, kind: "claw" });
					return setState(e, "claw");
				}
				if (!e.seesPlayer) {
					// archers keep their post: look toward where the player was, give up after a while
					if (e.lastKnown) turnToward(e, yawToward(e.lastKnown.x - e.x, e.lastKnown.z - e.z), 3, dt);
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					scanLook(e, dt);
					if ((e.lostT || 0) > 7) {
						e.alert = false;
						return setState(e, "idle");
					}
					return;
				}
				const aimYaw = yawToward(player.x - e.x, player.z - e.z);
				turnToward(e, aimYaw, 5, dt);
				// pick a clear shot: chest, else head; if neither, step toward the player (the ledge guard stops us at the edge)
				e.aimH = archerShotClear(e, ctx, 1.2) ? 1.2 : archerShotClear(e, ctx, 1.6) ? 1.6 : 0;
				if (!e.aimH && dist >= ARCHER_MIN_RANGE) {
					moveToward(e, ctx, player.x, player.z, speed * .7, dt, { stopDist: 2 });
				} else if (dist < ARCHER_MIN_RANGE && heightClose(e, player, 3)) {
					const bx = (e.x - player.x) / (dist || 1);
					const bz = (e.z - player.z) / (dist || 1);
					if (ctx.physics.sweepClear(e.x, e.z, bx, bz, 2.2, e.radius, e.y)) moveInDir(e, ctx, bx, bz, speed * .85, dt, 5, false);
					else {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
				} else {
					e.strafeT = (e.strafeT ?? 0) - dt;
					if (e.strafeT <= 0) {
						e.strafe = ctx.rng.sign();
						e.strafeT = ctx.rng.range(1.4, 3);
					}
					const fwd = forwardXZ(e.yaw);
					const sx = -fwd[1] * (e.strafe ?? 1);
					const sz = fwd[0] * (e.strafe ?? 1);
					if (ctx.physics.sweepClear(e.x, e.z, sx, sz, 1.6, e.radius, e.y)) moveInDir(e, ctx, sx, sz, speed * .45, dt, 5, false);
					else {
						e.strafe = -(e.strafe ?? 1);
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
				}
				if (e.reload <= 0 && e.aimH && canDrawBow(e) && Math.abs(angleDiff(e.yaw, aimYaw)) < .3) {
					e.attackKind = "shoot";
					e.fired = false;
					ctx.bus.emit("enemy:attack", { enemy: e, kind: "shoot" });
					setState(e, "aim");
				}
				return;
			}
			case "aim": {
				dampVelocity(e, dt * .6);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / ARCHER_AIM_TIME);
				const muzzleY = e.y + 1.5;
				const targetY = player.y + (e.aimH || 1.2);
				const d3 = Math.hypot(player.x - e.x, targetY - muzzleY, player.z - e.z) || 1;
				const lead = d3 / ARCHER_ARROW_SPEED;
				const tx = player.x + (player.vx || 0) * lead;
				const tz = player.z + (player.vz || 0) * lead;
				turnToward(e, yawToward(tx - e.x, tz - e.z), 6, dt);
				if (!canDrawBow(e)) {
					e.attackKind = null;
					return setState(e, "engage");
				}
				if (!e.fired && e.stateT >= ARCHER_AIM_TIME) {
					e.fired = true;
					const fwd = forwardXZ(e.yaw);
					const dx = tx - e.x, dy = targetY - muzzleY, dz = tz - e.z;
					const dd = Math.hypot(dx, dy, dz) || 1;
					ctx.world.spawnProjectile("arrow", e.x + fwd[0] * .55, muzzleY, e.z + fwd[1] * .55, dx / dd * ARCHER_ARROW_SPEED, dy / dd * ARCHER_ARROW_SPEED, dz / dd * ARCHER_ARROW_SPEED, 10, e);
					e.reload = ctx.rng.range(2.1, 3.2);
				}
				if (e.fired && e.stateT > ARCHER_AIM_TIME + .4) {
					e.attackKind = null;
					setState(e, "engage");
				}
				return;
			}
			case "claw":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / .7);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 4.5, dt);
				if (!e.hit && e.attackT >= .5) {
					e.hit = true;
					const dx = player.x - e.x;
					const dz = player.z - e.z;
					const dist = Math.hypot(dx, dz);
					const fwd = forwardXZ(e.yaw);
					if (player.alive && heightClose(e, player) && dist < 2.3 && (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > .3) ctx.world.hurtPlayer(12, e.x, e.z, 2.5, e);
				}
				if (e.attackT >= 1) {
					e.cool = 1.2;
					e.attackKind = null;
					setState(e, "engage");
				}
				return;
			case "flee": {
				e.attackKind = null;
				const ref = e.lastKnown || player;
				const dist = Math.hypot(e.x - ref.x, e.z - ref.z) || 1;
				const fx = (e.x - ref.x) / dist;
				const fz = (e.z - ref.z) / dist;
				if (ctx.physics.sweepClear(e.x, e.z, fx, fz, 3, e.radius, e.y)) moveInDir(e, ctx, fx, fz, speed * 1.1, dt, 6);
				else moveInDir(e, ctx, -fz, fx, speed, dt, 6);
				return;
			}
		}
	}
};
var ENEMY_AIS = {
	ghoul: GhoulAI,
	knight: KnightAI,
	archer: ArcherAI,
	fiend: {
		base: "stalk",
		init(e, ctx) {
			e.homeX = e.x;
			e.homeZ = e.z;
			e.patrolPt = null;
			e.cool = ctx.rng.range(1, 2.5);
			e.hit = false;
			e.cdir = [0, -1];
			e.stunned = false;
			e.spitCool = ctx.rng.range(1, 2.5);
		},
		update(e, ctx, dt) {
			updateSenses(e, ctx, dt);
			updateCrawlPitch(e, dt);
			e.stateT += dt;
			e.cool = (e.cool ?? 0) - dt;
			e.spitCool = (e.spitCool ?? 0) - dt;
			if (e.state !== "charge" && e.state !== "roar" && handleStagger(e, ctx, dt)) return;
			const player = ctx.player;
			const speed = enemySpeed(e);
			switch (e.state) {
				case "idle":
					e.attackKind = null;
					if (e.alert) return setState(e, "stalk");
					if (!e.patrolPt || e.stateT > 7) {
						e.patrolPt = pickPatrolPoint(e, ctx);
						e.stateT = 0;
					}
					if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .3, dt, {
						stopDist: 1,
						turnRate: 1.5
					})) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
					return;
				case "stalk": {
					e.attackKind = null;
					if (!player.alive) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						return;
					}
					const dist = e.distP;
					if (e.seesPlayer && heightClose(e, player) && dist < 2.5 && e.cool <= 0) {
						e.attackKind = countArms(e) > 0 ? "swipe" : "headbutt";
						e.hit = false;
						ctx.bus.emit("enemy:attack", {
							enemy: e,
							kind: e.attackKind
						});
						return setState(e, "swipe");
					}
					if (e.seesPlayer && e.spitCool <= 0 && dist > 3.2 && dist < 19 && countArms(e) > 0 && !e.parts.head.severed && heightClose(e, player, 3)) {
						e.attackKind = "spit";
						e.attackT = 0;
						e.fired = false;
						ctx.bus.emit("enemy:spit", e);
						return setState(e, "spit");
					}
					if (countLegs(e) === 2 && e.seesPlayer && heightClose(e, player, 1.5) && dist > 6.5 && dist < 24 && e.cool <= 0 && ctx.physics.sweepClear(e.x, e.z, player.x - e.x, player.z - e.z, Math.min(dist, 24), e.radius, e.y)) {
						e.attackKind = "roar";
						e.attackT = 0;
						return setState(e, "roar");
					}
					if (e.seesPlayer) moveToward(e, ctx, player.x, player.z, speed, dt, { stopDist: 2 });
					else {
						const lk = e.lastKnown;
						if (!lk) {
							e.alert = false;
							return setState(e, "idle");
						}
						if (moveToward(e, ctx, lk.x, lk.z, speed, dt, { stopDist: 1 })) {
							dampVelocity(e, dt);
							stepEnemyBody(e, ctx, dt);
							scanLook(e, dt);
						}
					}
					return;
				}
				case "spit":
					// Blood Fiend: hawks up three arcing gobs of boiling blood.
					dampVelocity(e, dt * 1.5);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / 1.05);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 5, dt);
					if (!e.fired && e.attackT >= .5) {
						e.fired = true;
						const sc = ENEMY_SCALE.fiend.scale;
						const oy = e.y + 1.7 * sc;
						const baseYaw = yawToward(player.x - e.x, player.z - e.z);
						const horiz = Math.max(3, Math.hypot(player.x - e.x, player.z - e.z));
						for (let k = -1; k <= 1; k++) {
							const yaw = baseYaw + k * .17;
							const fx = -Math.sin(yaw);
							const fz = -Math.cos(yaw);
							const spd = 17;
							const T = horiz / spd;
							const g = 13;
							const ty = player.y + 1.0;
							const vy = (ty - oy) / T + .5 * g * T;
							ctx.world.spawnProjectile("gob", e.x + fx * .9, oy, e.z + fz * .9, fx * spd, vy, fz * spd, 9, e, g);
						}
					}
					if (e.attackT >= 1) {
						e.spitCool = ctx.rng.range(5.5, 8.5);
						e.cool = Math.max(e.cool, .8);
						e.attackKind = null;
						setState(e, "stalk");
					}
					return;
				case "roar":
					dampVelocity(e, dt * 1.5);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / FIEND_ROAR_DUR);
					if (e.stateT < FIEND_ROAR_DUR * .7) turnToward(e, yawToward(player.x - e.x, player.z - e.z), 5, dt);
					if (e.stateT === dt) ctx.bus.emit("enemy:roar", e);
					if (e.stateT >= FIEND_ROAR_DUR) {
						e.cdir = forwardXZ(e.yaw);
						e.hit = false;
						e.attackKind = "charge";
						e.charging = true;
						ctx.bus.emit("enemy:charge", e);
						setState(e, "charge");
					}
					return;
				case "charge": {
					e.attackT = Math.min(1, e.stateT / FIEND_CHARGE_DUR);
					const [cx, cz] = e.cdir || [0, -1];
					const k = Math.min(1, 6 * dt);
					e.vx += (cx * FIEND_CHARGE_SPEED - e.vx) * k;
					e.vz += (cz * FIEND_CHARGE_SPEED - e.vz) * k;
					const ox = e.x;
					const oz = e.z;
					stepEnemyBody(e, ctx, dt);
					const distP = Math.hypot(player.x - e.x, player.z - e.z);
					if (!e.hit && player.alive && heightClose(e, player) && distP < e.radius + .8) {
						e.hit = true;
						ctx.world.hurtPlayer(26, e.x, e.z, 11, e);
					}
					const hitWall = ctx.level.castGrid(e.x, e.z, cx, cz, e.radius + .7);
					const moved = Math.hypot(e.x - ox, e.z - oz);
					if (hitWall || moved < FIEND_CHARGE_SPEED * dt * .25) {
						e.charging = false;
						e.attackKind = "stun";
						e.stunned = true;
						e.vx = -cx * 2;
						e.vz = -cz * 2;
						ctx.bus.emit("enemy:crash", e);
						setState(e, "stunned");
					} else if (e.stateT > FIEND_CHARGE_DUR) {
						e.charging = false;
						e.attackKind = null;
						e.cool = 2.5;
						setState(e, "stalk");
					}
					return;
				}
				case "stunned":
					e.attackT = Math.min(1, e.stateT / FIEND_STUN_DUR);
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					if (e.stateT > FIEND_STUN_DUR) {
						e.stunned = false;
						e.attackKind = null;
						e.cool = ctx.rng.range(1, 2);
						setState(e, "stalk");
					}
					return;
				case "swipe":
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / 1);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 3.5, dt);
					if (!e.hit && e.attackT >= .5) {
						e.hit = true;
						const dx = player.x - e.x;
						const dz = player.z - e.z;
						const dist = Math.hypot(dx, dz);
						const fwd = forwardXZ(e.yaw);
						const reach = e.attackKind === "headbutt" ? 2 : FIEND_SWIPE_REACH;
						if (player.alive && heightClose(e, player) && dist < reach + .4 && (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > .3) ctx.world.hurtPlayer(e.attackKind === "headbutt" ? 12 : 22, e.x, e.z, 4, e);
					}
					if (e.attackT >= 1) {
						e.cool = ctx.rng.range(.7, 1.4);
						e.attackKind = null;
						setState(e, "stalk");
					}
					return;
			}
		}
	},
	stalker: {
		base: "weave",
		init(e, ctx) {
			e.homeX = e.x;
			e.homeZ = e.z;
			e.patrolPt = null;
			e.cool = ctx.rng.range(.3, .8);
			e.strafe = ctx.rng.sign();
			e.zigPhase = ctx.rng.range(0, 6.28);
			e.burstCool = ctx.rng.range(1.5, 3);
		},
		update(e, ctx, dt) {
			updateSenses(e, ctx, dt);
			updateCrawlPitch(e, dt);
			e.stateT += dt;
			e.cool = (e.cool ?? 0) - dt;
			e.burstCool = (e.burstCool ?? 0) - dt;
			e.sneakCool = (e.sneakCool ?? 0) - dt;
			if (e.ambushT > 0) e.ambushT -= dt;
			if (handleStagger(e, ctx, dt)) return;
			const player = ctx.player;
			const speed = enemySpeed(e);
			const legless = countLegs(e) === 0;
			switch (e.state) {
				case "idle":
					e.attackKind = null;
					if (e.alert) return setState(e, "weave");
					if (!e.patrolPt || e.stateT > 4.5) {
						e.patrolPt = pickPatrolPoint(e, ctx);
						e.stateT = 0;
					}
					if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .3, dt, { stopDist: .7 })) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
					return;
				case "weave": {
					e.attackKind = null;
					if (!player.alive) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						return;
					}
					if (!e.seesPlayer) {
						const lk = e.lastKnown;
						if (!lk) {
							e.alert = false;
							return setState(e, "idle");
						}
						if (moveToward(e, ctx, lk.x, lk.z, speed, dt, { stopDist: 1.4 })) {
							dampVelocity(e, dt);
							stepEnemyBody(e, ctx, dt);
							scanLook(e, dt);
						}
						return;
					}
					const dist = e.distP;
					if (heightClose(e, player) && dist < 2.25 && e.cool <= 0 && countArms(e) > 0) {
						e.attackKind = "combo";
						e.attackT = 0;
						e.hit = false;
						e.fired = false;
						ctx.bus.emit("enemy:attack", {
							enemy: e,
							kind: "combo"
						});
						return setState(e, "combo");
					}
					// SNEAK: slip from cover to cover (pillars, walls) and strike from behind.
					if (!legless && countLegs(e) === 2 && dist > 6 && !(e.ambushT > 0) && e.sneakCool <= 0) {
						const h = findHidePoint(e, ctx);
						if (h) {
							e.hide = h;
							e.sneakT = 0;
							e.frozenT = 0;
							return setState(e, "sneak");
						}
						e.sneakCool = ctx.rng.range(1.5, 3);
					}
					if (!legless && countLegs(e) === 2 && dist > 3.5 && dist < 12 && (e.burstCool ?? 0) <= 0) {
						const toE = yawToward(e.x - player.x, e.z - player.z);
						if (Math.abs(angleDiff(player.yaw, toE)) < .35) {
							const side = ctx.rng.sign();
							const dirX = (player.x - e.x) / (dist || 1);
							const dirZ = (player.z - e.z) / (dist || 1);
							const sx = -dirZ * side * .85 + dirX * .5;
							const sz = dirX * side * .85 + dirZ * .5;
							if (ctx.physics.sweepClear(e.x, e.z, sx, sz, 3.6, e.radius, e.y)) {
								e.cdir = [sx, sz];
								e.blinkT = .24;
								e.burstCool = ctx.rng.range(2.6, 4.2);
								e.attackKind = "blink";
								ctx.bus.emit("enemy:blink", e);
								return setState(e, "blink");
							}
						}
					}
					e.zigPhase = (e.zigPhase ?? 0) + dt * 4.4;
					const toPx = (player.x - e.x) / (dist || 1);
					const toPz = (player.z - e.z) / (dist || 1);
					const zig = Math.sin(e.zigPhase) * (dist > 3.5 ? .72 : .25);
					const mx = toPx - toPz * zig;
					const mz = toPz + toPx * zig;
					const ml = Math.hypot(mx, mz) || 1;
					const chaseSpeed = speed * (e.ambushT > 0 ? 1.5 : 1);
					if (ctx.physics.sweepClear(e.x, e.z, mx / ml, mz / ml, 2.2, e.radius, e.y)) moveInDir(e, ctx, mx / ml, mz / ml, chaseSpeed, dt, 10, true);
					else moveToward(e, ctx, player.x, player.z, chaseSpeed, dt, { stopDist: 1.5 });
					return;
				}
				case "sneak": {
					e.attackKind = null;
					if (!player.alive || !e.hide || legless) return setState(e, "weave");
					e.sneakT = (e.sneakT ?? 0) + dt;
					const dist = e.distP;
					if (dist < 4 || e.sneakT > 14) {
						e.ambushT = 2.2;
						e.sneakCool = 5;
						return setState(e, "weave");
					}
					// Freeze like a statue while the player is looking right at us.
					const watched = ctx.physics.hasLOS(player.x, player.eyeY, player.z, e.x, e.y + 1.2, e.z) && Math.abs(angleDiff(player.yaw, yawToward(e.x - player.x, e.z - player.z))) < .85;
					if (watched) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						turnToward(e, yawToward(player.x - e.x, player.z - e.z), 4, dt);
						e.frozenT = (e.frozenT ?? 0) + dt;
						if (e.frozenT > 2.5) {
							e.frozenT = 0;
							e.hide = findHidePoint(e, ctx) || e.hide;
						}
						return;
					}
					e.frozenT = 0;
					if (moveToward(e, ctx, e.hide.x, e.hide.z, speed * .85, dt, { stopDist: .9 })) {
						if (dist < 9) {
							// close enough and still unseen: ambush!
							e.ambushT = 2.4;
							e.sneakCool = 5;
							return setState(e, "weave");
						}
						const h = findHidePoint(e, ctx);
						if (!h) {
							e.ambushT = 2;
							e.sneakCool = 4;
							return setState(e, "weave");
						}
						e.hide = h;
					}
					return;
				}
				case "blink": {
					const [bx, bz] = e.cdir || [1, 0];
					e.vx = bx * 19;
					e.vz = bz * 19;
					stepEnemyBody(e, ctx, dt);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 14, dt);
					if (e.stateT > .2) {
						e.vx *= .3;
						e.vz *= .3;
						e.attackKind = null;
						setState(e, "weave");
					}
					return;
				}
				case "combo": {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / .92);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 8, dt);
					const trySlash = (dmg) => {
						const dx = player.x - e.x;
						const dz = player.z - e.z;
						const dist = Math.hypot(dx, dz);
						const fwd = forwardXZ(e.yaw);
						if (player.alive && heightClose(e, player) && dist < 2.55 && (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > .25) ctx.world.hurtPlayer(dmg, e.x, e.z, 2.4, e);
						else ctx.bus.emit("enemy:whiff", e);
					};
					if (!e.hit && e.attackT >= .32) {
						e.hit = true;
						trySlash(8);
					}
					if (!e.fired && e.attackT >= .68) {
						e.fired = true;
						trySlash(10);
					}
					if (e.attackT >= 1) {
						e.cool = ctx.rng.range(.6, 1.1);
						e.attackKind = null;
						setState(e, "weave");
					}
					return;
				}
			}
		}
	},
	warlock: {
		base: "hover",
		init(e, ctx) {
			e.homeX = e.x;
			e.homeZ = e.z;
			e.patrolPt = null;
			e.reload = ctx.rng.range(.8, 1.6);
			e.cool = ctx.rng.range(2.2, 3.8);
			e.strafe = ctx.rng.sign();
			e.strafeT = 1.5;
		},
		update(e, ctx, dt) {
			updateSenses(e, ctx, dt);
			updateCrawlPitch(e, dt);
			e.stateT += dt;
			e.reload = (e.reload ?? 0) - dt;
			e.cool = (e.cool ?? 0) - dt;
			if (handleStagger(e, ctx, dt)) return;
			const player = ctx.player;
			const speed = enemySpeed(e);
			switch (e.state) {
				case "idle":
					e.attackKind = null;
					if (e.alert) return setState(e, "hover");
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					scanLook(e, dt);
					return;
				case "hover": {
					e.attackKind = null;
					if (!player.alive) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						return;
					}
					// The warlock holds its ground: it never goes looking for you.
					const homeD = Math.hypot((e.homeX ?? e.x) - e.x, (e.homeZ ?? e.z) - e.z);
					if (!e.seesPlayer) {
						if (homeD > 1.5) moveToward(e, ctx, e.homeX, e.homeZ, speed * .6, dt, { stopDist: 1 });
						else {
							dampVelocity(e, dt);
							stepEnemyBody(e, ctx, dt);
							scanLook(e, dt);
						}
						return;
					}
					const dist = e.distP;
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 6, dt);
					e.strafeT = (e.strafeT ?? 0) - dt;
					if (e.strafeT <= 0) {
						e.strafe = ctx.rng.sign();
						e.strafeT = ctx.rng.range(1.4, 2.8);
					}
					const fwd = forwardXZ(e.yaw);
					const sx = -fwd[1] * (e.strafe ?? 1);
					const sz = fwd[0] * (e.strafe ?? 1);
					let mx = sx * .85;
					let mz = sz * .85;
					if (dist < 7.5) {
						mx -= fwd[0] * .8;
						mz -= fwd[1] * .8;
					}
					if (homeD > 5) {
						mx = ((e.homeX ?? e.x) - e.x) / homeD;
						mz = ((e.homeZ ?? e.z) - e.z) / homeD;
					}
					const ml = Math.hypot(mx, mz) || 1;
					if (ctx.physics.sweepClear(e.x, e.z, mx / ml, mz / ml, 1.8, e.radius, e.y)) moveInDir(e, ctx, mx / ml, mz / ml, speed, dt, 6, false);
					else {
						e.strafe = -(e.strafe ?? 1);
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
					if (e.cool <= 0 && dist < 13.5 && heightClose(e, player, 2.4) && countArms(e) > 0) {
						e.attackKind = "wavecast";
						e.attackT = 0;
						e.fired = false;
						ctx.bus.emit("enemy:cast", {
							enemy: e,
							kind: "nova"
						});
						return setState(e, "wavecast");
					}
					if (e.reload <= 0 && dist > 3.5 && countArms(e) > 0) {
						e.attackKind = "cast";
						e.attackT = 0;
						e.fired = false;
						ctx.bus.emit("enemy:cast", {
							enemy: e,
							kind: "fireorb"
						});
						return setState(e, "cast");
					}
					return;
				}
				case "cast":
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / .95);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 7, dt);
					if (!e.fired && e.attackT >= .58) {
						e.fired = true;
						const muzzleY = e.y + 1.55;
						const targetY = player.y + 1.15;
						const baseYaw = yawToward(player.x - e.x, player.z - e.z);
						const horiz = Math.hypot(player.x - e.x, player.z - e.z) || 1;
						const dySlope = (targetY - muzzleY) / horiz;
						const orbSpeed = 16.5;
						for (const spread of [
							-.2,
							0,
							.2
						]) {
							const ay = baseYaw + spread;
							const fx = -Math.sin(ay);
							const fz = -Math.cos(ay);
							const norm = Math.hypot(1, dySlope);
							ctx.world.spawnProjectile("fireorb", e.x + fx * .7, muzzleY, e.z + fz * .7, fx / norm * orbSpeed, dySlope / norm * orbSpeed, fz / norm * orbSpeed, 12, e);
						}
						e.reload = ctx.rng.range(2.2, 3.2);
					}
					if (e.attackT >= 1) {
						e.attackKind = null;
						setState(e, "hover");
					}
					return;
				case "wavecast":
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / 1.05);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 5, dt);
					if (!e.fired && e.attackT >= .62) {
						e.fired = true;
						// FIRE NOVA: a ring of embers flies outward. Stand in a gap between them.
						const n = 9;
						const off = ctx.rng.range(0, Math.PI * 2);
						for (let k = 0; k < n; k++) {
							const a = off + k / n * Math.PI * 2;
							const orb = ctx.world.spawnProjectile("fireorb", e.x + Math.cos(a) * .8, e.y + 1.05, e.z + Math.sin(a) * .8, Math.cos(a) * 9.5, 0, Math.sin(a) * 9.5, 9, e, 0);
							if (orb) orb.life = 2.3;
						}
						e.cool = ctx.rng.range(4.2, 5.8);
					}
					if (e.attackT >= 1) {
						e.attackKind = null;
						setState(e, "hover");
					}
					return;
			}
		}
	},
	juggernaut: {
		base: "march",
		init(e, ctx) {
			e.homeX = e.x;
			e.homeZ = e.z;
			e.patrolPt = null;
			e.cool = ctx.rng.range(.8, 1.8);
			e.stunned = false;
		},
		update(e, ctx, dt) {
			updateSenses(e, ctx, dt);
			updateCrawlPitch(e, dt);
			e.stateT += dt;
			e.cool = (e.cool ?? 0) - dt;
			if (e.state !== "slam" && handleStagger(e, ctx, dt)) return;
			const player = ctx.player;
			const speed = enemySpeed(e);
			switch (e.state) {
				case "idle":
					e.attackKind = null;
					if (e.alert) return setState(e, "march");
					if (!e.patrolPt || e.stateT > 8) {
						e.patrolPt = pickPatrolPoint(e, ctx);
						e.stateT = 0;
					}
					if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .35, dt, {
						stopDist: 1,
						turnRate: 1.5
					})) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
					}
					return;
				case "march": {
					e.attackKind = null;
					if (!player.alive) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						return;
					}
					const dist = e.distP;
					if (e.seesPlayer && heightClose(e, player, 2.2) && dist < 5.5 && e.cool <= 0 && countArms(e) > 0) {
						e.attackKind = "slam";
						e.attackT = 0;
						e.hit = false;
						ctx.bus.emit("enemy:roar", e);
						return setState(e, "slam");
					}
					if (e.seesPlayer) moveToward(e, ctx, player.x, player.z, speed, dt, {
						stopDist: 2.3,
						turnRate: 3.2
					});
					else {
						const lk = e.lastKnown;
						if (!lk) {
							e.alert = false;
							return setState(e, "idle");
						}
						if (moveToward(e, ctx, lk.x, lk.z, speed, dt, { stopDist: 1.4 })) {
							dampVelocity(e, dt);
							stepEnemyBody(e, ctx, dt);
							scanLook(e, dt);
						}
					}
					return;
				}
				case "slam":
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / 1.55);
					if (e.attackT < .38) turnToward(e, yawToward(player.x - e.x, player.z - e.z), 3.4, dt);
					if (!e.hit && e.attackT >= .54) {
						e.hit = true;
						const fwd = forwardXZ(e.yaw);
						const impactX = e.x + fwd[0] * 1.45;
						const impactZ = e.z + fwd[1] * 1.45;
						const dImpact = Math.hypot(player.x - impactX, player.z - impactZ);
						if (player.alive && heightClose(e, player) && dImpact < 2.25) ctx.world.hurtPlayer(28, impactX, impactZ, 8, e, "heavy");
						ctx.world.spawnShockwave(impactX, e.y + .08, impactZ, 12.5, 10.5, 18, e, "green");
						ctx.bus.emit("enemy:crash", e);
						e.stunned = true;
					}
					if (e.attackT >= 1) {
						e.stunned = false;
						// the ground slam is rarer now (was 1.6-2.4 s between slams)
						e.cool = ctx.rng.range(5.5, 8);
						e.attackKind = null;
						setState(e, "march");
					}
					return;
			}
		}
	},
	gargoyle: {
		// Winged: flies, circles and swoops, and STOMPS from above. It never shoots.
		base: "fly",
		init(e, ctx) {
			e.homeX = e.x;
			e.homeZ = e.z;
			e.patrolPt = null;
			e.cool = ctx.rng.range(1.5, 3);
			e.leapY = 0;
			e.leapVy = 0;
			e.strafe = ctx.rng.sign();
			e.cruiseH = ctx.rng.range(3, 4.6);
			e.orbitR = ctx.rng.range(7, 11);
			e.routine = "orbit";
			e.routineT = ctx.rng.range(2, 4);
			e.hoverT = ctx.rng.range(0, 6);
			const initMaxH = Math.max(.4, ctx.level.ceilAt(e.x, e.z) - e.y - 2.4);
			e.leapY = Math.min(initMaxH, e.cruiseH * .85);
			e.flyRoute = null;
			e.flyWait = 0;
		},
		update(e, ctx, dt) {
			updateSenses(e, ctx, dt);
			updateCrawlPitch(e, dt);
			e.stateT += dt;
			e.cool = (e.cool ?? 0) - dt;
			e.hoverT = (e.hoverT ?? 0) + dt;
			const player = ctx.player;
			const speed = enemySpeed(e);
			// Without legs, or with a wing torn off, it can't fly: it walks / crawls and claws instead.
			const legless = countLegs(e) === 0 || e.wingLost.L || e.wingLost.R;
			const flyingState = !legless && (e.state === "idle" || e.state === "fly" || e.state === "dive");
			if (legless && e.state === "dive") setState(e, "fly");
			// Not flying (clawing, staggered, or grounded): gravity pulls it down.
			if (!flyingState && (e.leapY ?? 0) > 0) {
				e.leapVy = (e.leapVy ?? 0) - 24 * dt;
				e.leapY = Math.max(0, (e.leapY ?? 0) + e.leapVy * dt);
			}
			if (e.state !== "dive" && handleStagger(e, ctx, dt)) return;
			switch (e.state) {
				case "idle":
					e.attackKind = null;
					if (e.alert) {
						e.flyRoute = null;
						return setState(e, "fly");
					}
					if (legless) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						return;
					}
					flyerIdlePatrol(e, ctx, dt, { speedMult: .55, patrolH: e.cruiseH * .85, bobFreq: 1.6, bobAmp: .4 });
					return;
				case "fly": {
					e.attackKind = null;
					const dist = e.distP;
					if (legless) {
						// Can't fly without legs to launch from: crawl and claw.
						if (!player.alive || !e.seesPlayer) {
							dampVelocity(e, dt);
							stepEnemyBody(e, ctx, dt);
							return;
						}
						turnToward(e, yawToward(player.x - e.x, player.z - e.z), 7, dt);
						if (dist < 2.2 && e.cool <= 0 && heightClose(e, player) && countArms(e) > 0) {
							e.attackKind = "buffet";
							e.attackT = 0;
							e.hit = false;
							ctx.bus.emit("enemy:attack", {
								enemy: e,
								kind: "buffet"
							});
							return setState(e, "claw");
						}
						moveToward(e, ctx, player.x, player.z, speed, dt, { stopDist: 1.5 });
						return;
					}
					const ceil = ctx.level.ceilAt(e.x, e.z);
					const maxH = Math.max(0, ceil - e.y - 2.4);
					const lift = player.alive ? Math.max(0, player.y - e.y) : 0;
					const wantH = Math.min(maxH, e.cruiseH + lift + Math.sin(e.hoverT * 1.9) * .45);
					e.leapY += (wantH - (e.leapY ?? 0)) * Math.min(1, 3 * dt);
					e.leapVy = 0;
					if (!player.alive) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt, true);
						return;
					}
					if (!e.seesPlayer) {
						const lk = e.lastKnown;
						if (!lk) {
							e.alert = false;
							return setState(e, "idle");
						}
						const d = Math.hypot(lk.x - e.x, lk.z - e.z);
						if (d > 2) gargoyleFly(e, ctx, (lk.x - e.x) / d, (lk.z - e.z) / d, speed, dt);
						else {
							dampVelocity(e, dt);
							stepEnemyBody(e, ctx, dt, true);
							scanLook(e, dt);
						}
						return;
					}
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 6, dt);
					// STOMP: rise, then plunge onto where the player was standing.
					if (e.cool <= 0 && dist > 3 && dist < 20 && maxH > 2.2) {
						e.attackKind = "dive";
						e.attackT = 0;
						e.hit = false;
						e.leapVy = 0;
						e.cdir = null;
						ctx.bus.emit("enemy:screech", e);
						return setState(e, "dive");
					}
					e.routineT = (e.routineT ?? 0) - dt;
					if (e.routineT <= 0) {
						const r = ctx.rng.next();
						e.routine = r < .4 ? "orbit" : r < .6 ? "drift" : r < .85 ? "flyby" : "retreat";
						e.routineT = ctx.rng.range(1.6, 3.6);
						if (ctx.rng.next() < .5) e.strafe = -(e.strafe ?? 1);
						if (e.routine === "flyby") {
							const away = Math.hypot(e.x - player.x, e.z - player.z) || 1;
							e.flybyX = player.x - (e.x - player.x) / away * 8;
							e.flybyZ = player.z - (e.z - player.z) / away * 8;
						}
					}
					const ax = (e.x - player.x) / (dist || 1);
					const az = (e.z - player.z) / (dist || 1);
					const tx = -az * (e.strafe ?? 1);
					const tz = ax * (e.strafe ?? 1);
					let dx = 0;
					let dz = 0;
					let spd = speed;
					if (e.routine === "orbit") {
						const radial = Math.max(-1, Math.min(1, (dist - e.orbitR) / 4));
						dx = tx * .85 - ax * radial * .8;
						dz = tz * .85 - az * radial * .8;
					} else if (e.routine === "drift") {
						dx = tx * .25;
						dz = tz * .25;
						spd = speed * .6;
					} else if (e.routine === "flyby") {
						const fx = e.flybyX - e.x;
						const fz = e.flybyZ - e.z;
						const fd = Math.hypot(fx, fz) || 1;
						dx = fx / fd;
						dz = fz / fd;
						spd = speed * 1.35;
						if (fd < 2) e.routineT = 0;
					} else {
						dx = ax * .9 + tx * .3;
						dz = az * .9 + tz * .3;
					}
					gargoyleFly(e, ctx, dx, dz, spd, dt, false);
					return;
				}
				case "dive": {
					const t = e.stateT;
					e.attackT = Math.min(1, t / 1.0);
					const ceil = ctx.level.ceilAt(e.x, e.z);
					if (t < .55) {
						// windup: climb and track the player
						const apex = Math.max((e.leapY ?? 0) + .4, Math.min(ceil - e.y - 2.4, 5));
						e.leapY += (apex - e.leapY) * Math.min(1, 6 * dt);
						turnToward(e, yawToward(player.x - e.x, player.z - e.z), 10, dt);
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt, true);
					} else {
						if (!e.cdir) {
							// lock the landing spot (the player can dodge it)
							const dx = player.x - e.x;
							const dz = player.z - e.z;
							const d = Math.hypot(dx, dz) || 1;
							const h = Math.max(.5, e.leapY ?? 0);
							const g = 24 * 1.4;
							const fall = (-6 + Math.sqrt(36 + 2 * g * h)) / g;
							const lat = Math.min(24, d / Math.max(.15, fall));
							e.cdir = [dx / d, dz / d];
							e.vx = dx / d * lat;
							e.vz = dz / d * lat;
							e.leapVy = -6;
						}
						e.leapVy = (e.leapVy ?? 0) - 24 * 1.4 * dt;
						e.leapY = Math.max(0, (e.leapY ?? 0) + e.leapVy * dt);
						stepEnemyBody(e, ctx, dt, true);
						if (e.leapY <= .05) {
							e.leapY = 0;
							e.leapVy = 0;
							e.vx *= .2;
							e.vz *= .2;
							if (!e.hit) {
								e.hit = true;
								const distP = Math.hypot(player.x - e.x, player.z - e.z);
								if (player.alive && heightClose(e, player) && distP < 2.6) ctx.world.hurtPlayer(20, e.x, e.z, 7, e);
								ctx.bus.emit("enemy:crash", e);
							}
							e.cool = ctx.rng.range(3, 4.8);
							e.attackKind = null;
							setState(e, "fly");
						}
					}
					return;
				}
				case "claw":
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					e.attackT = Math.min(1, e.stateT / .78);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 6, dt);
					if (!e.hit && e.attackT >= .48) {
						e.hit = true;
						const dist = Math.hypot(player.x - e.x, player.z - e.z);
						// WING BUFFET: a wide beat that shoves the player away.
						if (player.alive && heightClose(e, player) && dist < 3.4) ctx.world.hurtPlayer(7, e.x, e.z, 11, e);
						else ctx.bus.emit("enemy:whiff", e);
					}
					if (e.attackT >= 1) {
						e.cool = ctx.rng.range(.8, 1.4);
						e.attackKind = null;
						setState(e, "fly");
					}
					return;
			}
		}
	}
};

// ---------------------------------------------------------------------------------------
// FOREST ANIMALS. Each has attacks no other enemy has.
//   wolf      : POUNCE (real leap), RAKE then hit-and-run, PACK HOWL (speeds up everything nearby)
//   owl       : SWOOP-SLASH (low strafing run), SCREECH (sonic blast that shoves you), peck when grounded
//   sasquatch : HAYMAKER (huge arc sweep), CHEST POUND (enrages itself), BODY CHECK when armless
// ---------------------------------------------------------------------------------------
ENEMY_AIS.wolf = {
	base: "prowl",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.cool = ctx.rng.range(.8, 2);
		e.howlCool = ctx.rng.range(3, 8);
		e.strafe = ctx.rng.sign();
		e.orbitR = ctx.rng.range(5, 8);
		e.hit = false;
		e.leapY = 0;
		e.leapVy = 0;
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		e.howlCool = (e.howlCool ?? 0) - dt;
		const player = ctx.player;
		const speed = enemySpeed(e);
		const legs = countLegs(e);
		const arms = countArms(e);
		if (e.state !== "pounce" && (e.leapY ?? 0) > 0) {
			e.leapVy = (e.leapVy ?? 0) - 24 * dt;
			e.leapY = Math.max(0, e.leapY + e.leapVy * dt);
		}
		if (e.state !== "pounce" && handleStagger(e, ctx, dt)) return;
		switch (e.state) {
			case "idle":
				e.attackKind = null;
				if (e.alert) return setState(e, "prowl");
				if (!e.patrolPt || e.stateT > 5) {
					e.patrolPt = pickPatrolPoint(e, ctx);
					e.stateT = 0;
				}
				if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .3, dt, { stopDist: .8, turnRate: 2 })) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
				}
				return;
			case "prowl": {
				e.attackKind = null;
				if (!player.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				if (!e.seesPlayer) {
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					if (moveToward(e, ctx, lk.x, lk.z, speed, dt, { stopDist: 1.4 })) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						scanLook(e, dt);
					}
					return;
				}
				const dist = e.distP;
				const level = heightClose(e, player);
				// PACK HOWL
				if (e.howlCool <= 0 && dist > 6 && !e.parts.head.severed && legs === 2) {
					e.attackKind = "howl";
					e.attackT = 0;
					e.fired = false;
					return setState(e, "howl");
				}
				// RAKE (then hit-and-run)
				if (level && dist < 2.3 && e.cool <= 0) {
					e.attackKind = arms > 0 ? "rake" : "snap";
					e.attackT = 0;
					e.hit = false;
					e.fired = false;
					ctx.bus.emit("enemy:attack", { enemy: e, kind: e.attackKind });
					return setState(e, "rake");
				}
				// POUNCE
				if (legs === 2 && level && dist > 4 && dist < 10.5 && e.cool <= 0 && ctx.physics.sweepClear(e.x, e.z, player.x - e.x, player.z - e.z, dist, e.radius, e.y)) {
					e.attackKind = "pounce";
					e.attackT = 0;
					e.hit = false;
					return setState(e, "pounce");
				}
				// stalk: circle at pouncing range, then close in
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 7, dt);
				const ax = (e.x - player.x) / (dist || 1);
				const az = (e.z - player.z) / (dist || 1);
				const tx = -az * (e.strafe ?? 1);
				const tz = ax * (e.strafe ?? 1);
				const radial = Math.max(-1, Math.min(1, (dist - e.orbitR) / 3));
				let mx = tx * .8 - ax * radial;
				let mz = tz * .8 - az * radial;
				if (legs < 2 || arms === 0 && e.cool <= 0) {
					moveToward(e, ctx, player.x, player.z, speed, dt, { stopDist: 1.2 });
					return;
				}
				const ml = Math.hypot(mx, mz) || 1;
				if (ctx.physics.sweepClear(e.x, e.z, mx / ml, mz / ml, 1.6, e.radius, e.y)) moveInDir(e, ctx, mx / ml, mz / ml, speed, dt, 7, false);
				else {
					e.strafe = -(e.strafe ?? 1);
					moveToward(e, ctx, player.x, player.z, speed, dt, { stopDist: 1.5 });
				}
				if (ctx.rng.float() < dt * .25) e.strafe = -(e.strafe ?? 1);
				return;
			}
			case "howl": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / 1.2);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 3, dt);
				if (!e.fired && e.attackT >= .35) {
					e.fired = true;
					ctx.bus.emit("enemy:howl", e);
					for (const o of ctx.enemies) {
						if (!o.alive || Math.hypot(o.x - e.x, o.z - e.z) > 26) continue;
						o.buffT = 7;
						if (o !== e && !o.alert) {
							o.alert = true;
							o.lastKnown = { x: player.x, z: player.z };
						}
					}
				}
				if (e.attackT >= 1) {
					e.howlCool = ctx.rng.range(16, 24);
					e.cool = Math.min(e.cool, .3);
					e.attackKind = null;
					setState(e, "prowl");
				}
				return;
			}
			case "rake": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / .62);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 7, dt);
				const slash = (dmg) => {
					const dx = player.x - e.x;
					const dz = player.z - e.z;
					const dist = Math.hypot(dx, dz);
					const fwd = forwardXZ(e.yaw);
					if (player.alive && heightClose(e, player) && dist < 2.35 && (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > .3) ctx.world.hurtPlayer(dmg, e.x, e.z, 2.2, e);
					else ctx.bus.emit("enemy:whiff", e);
				};
				if (!e.hit && e.attackT >= .35) {
					e.hit = true;
					slash(e.attackKind === "snap" ? 6 : 7);
				}
				if (!e.fired && e.attackT >= .65 && e.attackKind === "rake") e.fired = true;
				if (e.attackT >= 1) {
					e.attackKind = null;
					e.cool = ctx.rng.range(1.2, 2);
					if (legs === 2) return setState(e, "retreat");
					setState(e, "prowl");
				}
				return;
			}
			case "retreat": {
				// hit and run: dart backwards, still facing the player
				const dx = e.x - player.x;
				const dz = e.z - player.z;
				const d = Math.hypot(dx, dz) || 1;
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 8, dt);
				if (e.stateT < .85 && ctx.physics.sweepClear(e.x, e.z, dx / d, dz / d, 2, e.radius, e.y)) moveInDir(e, ctx, dx / d, dz / d, speed * 1.5, dt, 8, false);
				else {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
				}
				if (e.stateT >= .85) {
					e.strafe = ctx.rng.sign();
					setState(e, "prowl");
				}
				return;
			}
			case "pounce": {
				const t = e.stateT;
				if (t < .45) {
					// crouch and track
					e.attackT = t / .45 * .4;
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 10, dt);
					if (t + dt >= .45) {
						const dx = player.x + (player.vx || 0) * .25 - e.x;
						const dz = player.z + (player.vz || 0) * .25 - e.z;
						const d = Math.hypot(dx, dz) || 1;
						const sp = Math.min(15, Math.max(8, d / .62));
						e.vx = dx / d * sp;
						e.vz = dz / d * sp;
						e.leapVy = 7.6;
						ctx.bus.emit("enemy:lunge", e);
					}
				} else {
					e.attackT = Math.min(.95, .4 + (t - .45) / .7 * .55);
					e.leapVy -= 24 * dt;
					e.leapY = Math.max(0, (e.leapY ?? 0) + e.leapVy * dt);
					stepEnemyBody(e, ctx, dt);
					const dist = Math.hypot(player.x - e.x, player.z - e.z);
					if (!e.hit && player.alive && heightClose(e, player, 2.4) && dist < e.radius + .85) {
						e.hit = true;
						ctx.world.hurtPlayer(14, e.x, e.z, 9, e, "heavy");
						e.vx *= .25;
						e.vz *= .25;
					}
					if (e.leapY <= .02 && t > .6) {
						e.leapY = 0;
						e.leapVy = 0;
						e.vx *= .2;
						e.vz *= .2;
						e.attackKind = null;
						e.cool = ctx.rng.range(.7, 1);
						setState(e, "recover");
					}
				}
				return;
			}
			case "recover":
				// landed: a short moment of exposure
				dampVelocity(e, dt * 1.5);
				stepEnemyBody(e, ctx, dt);
				if (e.stateT > .7) setState(e, "prowl");
				return;
		}
	}
};

ENEMY_AIS.owl = {
	// Winged: never shoots. SWOOP-SLASH: a low strafing run through the player. SCREECH: sonic shove.
	base: "fly",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.cool = ctx.rng.range(1.5, 3);
		e.screechCool = ctx.rng.range(3, 7);
		e.leapY = 0;
		e.leapVy = 0;
		e.strafe = ctx.rng.sign();
		e.cruiseH = ctx.rng.range(4, 6.5);
		e.orbitR = ctx.rng.range(9, 13);
		e.hoverT = ctx.rng.range(0, 6);
		e.hit = false;
		const initMaxH = Math.max(.4, ctx.level.ceilAt(e.x, e.z) - e.y - 2.4);
		e.leapY = Math.min(initMaxH, e.cruiseH * .8);
		e.flyRoute = null;
		e.flyWait = 0;
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		e.screechCool = (e.screechCool ?? 0) - dt;
		e.hoverT = (e.hoverT ?? 0) + dt;
		const player = ctx.player;
		const speed = enemySpeed(e);
		const legless = countLegs(e) === 0 || e.wingLost.L || e.wingLost.R;
		const flyingState = !legless && (e.state === "idle" || e.state === "fly" || e.state === "swoop" || e.state === "screech");
		if (legless && (e.state === "swoop" || e.state === "screech")) setState(e, "fly");
		if (!flyingState && (e.leapY ?? 0) > 0) {
			e.leapVy = (e.leapVy ?? 0) - 24 * dt;
			e.leapY = Math.max(0, (e.leapY ?? 0) + e.leapVy * dt);
		}
		if (e.state !== "swoop" && handleStagger(e, ctx, dt)) return;
		const climbTo = (h, k = 3) => {
			e.leapY += (h - (e.leapY ?? 0)) * Math.min(1, k * dt);
			e.leapVy = 0;
		};
		switch (e.state) {
			case "idle":
				e.attackKind = null;
				if (e.alert) {
					e.flyRoute = null;
					return setState(e, "fly");
				}
				if (legless) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				flyerIdlePatrol(e, ctx, dt, { speedMult: .58, patrolH: e.cruiseH * .8, bobFreq: 1.4, bobAmp: .45 });
				return;
			case "fly": {
				e.attackKind = null;
				const dist = e.distP;
				if (legless) {
					// grounded: hop after the player and peck
					if (!player.alive || !e.seesPlayer) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						return;
					}
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 7, dt);
					if (dist < 2 && e.cool <= 0 && heightClose(e, player) && !e.parts.head.severed) {
						e.attackKind = "peck";
						e.attackT = 0;
						e.hit = false;
						ctx.bus.emit("enemy:attack", { enemy: e, kind: "peck" });
						return setState(e, "peck");
					}
					moveToward(e, ctx, player.x, player.z, speed, dt, { stopDist: 1.3 });
					return;
				}
				const ceil = ctx.level.ceilAt(e.x, e.z);
				const maxH = Math.max(0, ceil - e.y - 2.4);
				const lift = player.alive ? Math.max(0, player.y - e.y) : 0;
				climbTo(Math.min(maxH, e.cruiseH + lift + Math.sin(e.hoverT * 1.7) * .5));
				if (!player.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt, true);
					return;
				}
				if (!e.seesPlayer) {
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					const d = Math.hypot(lk.x - e.x, lk.z - e.z);
					if (d > 2) gargoyleFly(e, ctx, (lk.x - e.x) / d, (lk.z - e.z) / d, speed, dt);
					else {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt, true);
						scanLook(e, dt);
					}
					return;
				}
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 6, dt);
				// SCREECH when the player is in blast range
				if (e.screechCool <= 0 && dist > 3 && dist < 10 && !e.parts.head.severed) {
					e.attackKind = "screech";
					e.attackT = 0;
					e.fired = false;
					return setState(e, "screech");
				}
				// SWOOP: needs room to see a clean run at the player
				if (e.cool <= 0 && dist > 7 && dist < 22 && maxH > 2.2 && ctx.physics.hasLOS(e.x, e.y + e.leapY, e.z, player.x, player.eyeY, player.z)) {
					e.attackKind = "swoop";
					e.attackT = 0;
					e.hit = false;
					e.cdir = null;
					ctx.bus.emit("enemy:screech", e);
					return setState(e, "swoop");
				}
				// circle at range
				const ax = (e.x - player.x) / (dist || 1);
				const az = (e.z - player.z) / (dist || 1);
				const tx = -az * (e.strafe ?? 1);
				const tz = ax * (e.strafe ?? 1);
				const radial = Math.max(-1, Math.min(1, (dist - e.orbitR) / 4));
				gargoyleFly(e, ctx, tx * .85 - ax * radial * .8, tz * .85 - az * radial * .8, speed, dt, false);
				if (ctx.rng.float() < dt * .2) e.strafe = -(e.strafe ?? 1);
				return;
			}
			case "screech": {
				dampVelocity(e, dt * 1.5);
				stepEnemyBody(e, ctx, dt, true);
				climbTo(Math.max(e.leapY, e.cruiseH * .8), 4);
				e.attackT = Math.min(1, e.stateT / .95);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 8, dt);
				if (!e.fired && e.attackT >= .5) {
					e.fired = true;
					ctx.bus.emit("enemy:screech", e);
					ctx.bus.emit("enemy:crash", e);
					const d = Math.hypot(player.x - e.x, player.z - e.z);
					if (player.alive && d < 12 && heightClose(e, player, 8)) ctx.world.hurtPlayer(5, e.x, e.z, 13, e);
				}
				if (e.attackT >= 1) {
					e.screechCool = ctx.rng.range(7, 11);
					e.cool = Math.min(e.cool, 1);
					e.attackKind = null;
					setState(e, "fly");
				}
				return;
			}
			case "swoop": {
				const t = e.stateT;
				const eyeH = 1.1;
				if (t < .6) {
					// rear up and line up the run
					e.attackT = t / .6 * .3;
					climbTo(Math.max(e.leapY, e.cruiseH + 1), 5);
					turnToward(e, yawToward(player.x - e.x, player.z - e.z), 10, dt);
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt, true);
				} else {
					if (!e.cdir) {
						const dx = player.x - e.x;
						const dz = player.z - e.z;
						const d = Math.hypot(dx, dz) || 1;
						e.cdir = [dx / d, dz / d];
						e.swoopFrom = { x: e.x, z: e.z, h: e.leapY, d };
					}
					const [cx, cz] = e.cdir;
					const k = Math.min(1, 7 * dt);
					e.vx += (cx * 17 - e.vx) * k;
					e.vz += (cz * 17 - e.vz) * k;
					e.yaw = yawToward(cx, cz);
					const sf = e.swoopFrom;
					const run = Math.hypot(e.x - sf.x, e.z - sf.z);
					const prog = Math.min(1, run / Math.max(3, sf.d));
					// glide down to claw height at the player, then pull up on the far side
					const want = prog < 1 ? sf.h + (Math.max(0, player.y - e.y) + eyeH - sf.h) * prog : e.leapY + (e.cruiseH - e.leapY) * Math.min(1, 3 * dt);
					e.leapY += (want - e.leapY) * Math.min(1, 10 * dt);
					const ox = e.x;
					const oz = e.z;
					stepEnemyBody(e, ctx, dt, true);
					e.attackT = Math.min(.95, .35 + prog * .5);
					const dist = Math.hypot(player.x - e.x, player.z - e.z);
					if (!e.hit && player.alive && dist < e.radius + .95 && Math.abs(player.y + 1 - (e.y + e.leapY)) < 1.6) {
						e.hit = true;
						ctx.world.hurtPlayer(13, e.x, e.z, 5, e);
					}
					const blocked = e.stateT > 1 && Math.hypot(e.x - ox, e.z - oz) < 17 * dt * .25;
					if (run > sf.d + 7 || blocked || e.stateT > 2.4) {
						e.cool = ctx.rng.range(3, 5);
						e.attackKind = null;
						e.cdir = null;
						e.vx *= .4;
						e.vz *= .4;
						setState(e, "fly");
					}
				}
				return;
			}
			case "peck":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / .7);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 6, dt);
				if (!e.hit && e.attackT >= .5) {
					e.hit = true;
					const dist = Math.hypot(player.x - e.x, player.z - e.z);
					if (player.alive && heightClose(e, player) && dist < 2.1) ctx.world.hurtPlayer(6, e.x, e.z, 1.5, e);
					else ctx.bus.emit("enemy:whiff", e);
				}
				if (e.attackT >= 1) {
					e.cool = ctx.rng.range(.8, 1.4);
					e.attackKind = null;
					setState(e, "fly");
				}
				return;
		}
	}
};

ENEMY_AIS.sasquatch = {
	base: "roam",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.cool = ctx.rng.range(.8, 1.8);
		e.poundCool = ctx.rng.range(4, 9);
		e.hit = false;
		e.stunned = false;
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		const enraged = e.buffT > 0;
		e.cool = (e.cool ?? 0) - dt * (enraged ? 1.6 : 1);
		e.poundCool = (e.poundCool ?? 0) - dt;
		if (e.state !== "haymaker" && e.state !== "pound" && handleStagger(e, ctx, dt)) return;
		const player = ctx.player;
		const speed = enemySpeed(e);
		switch (e.state) {
			case "idle":
				e.attackKind = null;
				if (e.alert) return setState(e, "roam");
				if (!e.patrolPt || e.stateT > 8) {
					e.patrolPt = pickPatrolPoint(e, ctx);
					e.stateT = 0;
				}
				if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .35, dt, { stopDist: 1, turnRate: 1.5 })) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
				}
				return;
			case "roam": {
				e.attackKind = null;
				if (!player.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				const dist = e.distP;
				const arms = countArms(e);
				if (e.seesPlayer && e.poundCool <= 0 && dist > 1.5 && dist < 22 && arms > 0 && countLegs(e) === 2 && !enraged) {
					e.attackKind = "pound";
					e.attackT = 0;
					e.fired = false;
					e.beats = 0;
					return setState(e, "pound");
				}
				if (e.seesPlayer && heightClose(e, player, 2.2) && e.cool <= 0) {
					if (arms > 0 && dist < 3.6) {
						e.attackKind = "haymaker";
						e.attackT = 0;
						e.hit = false;
						ctx.bus.emit("enemy:attack", { enemy: e, kind: "haymaker" });
						return setState(e, "haymaker");
					}
					if (arms === 0 && dist < 2.8) {
						e.attackKind = "bodycheck";
						e.attackT = 0;
						e.hit = false;
						ctx.bus.emit("enemy:attack", { enemy: e, kind: "bodycheck" });
						return setState(e, "haymaker");
					}
				}
				if (e.seesPlayer) moveToward(e, ctx, player.x, player.z, speed, dt, { stopDist: 2.2, turnRate: 3.4 });
				else {
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					if (moveToward(e, ctx, lk.x, lk.z, speed, dt, { stopDist: 1.4 })) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						scanLook(e, dt);
					}
				}
				return;
			}
			case "pound": {
				// CHEST POUND: three thunderous beats, then it goes into a frenzy (faster move + attacks).
				dampVelocity(e, dt * 2);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / 1.7);
				turnToward(e, yawToward(player.x - e.x, player.z - e.z), 2.5, dt);
				const beat = Math.floor(e.stateT / .45);
				if (beat > e.beats && beat <= 3) {
					e.beats = beat;
					ctx.bus.emit("enemy:pound", e);
				}
				if (e.attackT >= 1) {
					e.buffT = 8;
					e.poundCool = ctx.rng.range(16, 24);
					e.cool = .3;
					e.attackKind = null;
					setState(e, "roam");
				}
				return;
			}
			case "haymaker": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				const body = e.attackKind === "bodycheck";
				e.attackT = Math.min(1, e.stateT / (body ? .9 : 1.15));
				if (e.attackT < .45) turnToward(e, yawToward(player.x - e.x, player.z - e.z), 3.2, dt);
				if (!e.hit && e.attackT >= .55) {
					e.hit = true;
					const dx = player.x - e.x;
					const dz = player.z - e.z;
					const dist = Math.hypot(dx, dz);
					const fwd = forwardXZ(e.yaw);
					const dot = (dx * fwd[0] + dz * fwd[1]) / (dist || 1);
					// very wide arc (almost a half circle) and long reach
					if (player.alive && heightClose(e, player, 2.2) && dist < (body ? 3.1 : 4) && dot > (body ? .2 : -.15)) ctx.world.hurtPlayer(body ? 12 : 24, e.x, e.z, body ? 14 : 13, e, "heavy");
					else ctx.bus.emit("enemy:whiff", e);
				}
				if (e.attackT >= 1) {
					e.cool = ctx.rng.range(1.2, 2);
					e.attackKind = null;
					setState(e, "roam");
				}
				return;
			}
		}
	}
};

// ===== shared helper for the new routines =====
/** One melee blow: lands if the player is in reach, at the right height and in front. */
function meleeHit(e, ctx, reach, dmg, knock, dot = .3, kind) {
	const p = ctx.player;
	const dx = p.x - e.x;
	const dz = p.z - e.z;
	const dist = Math.hypot(dx, dz);
	const fwd = forwardXZ(e.yaw);
	if (p.alive && heightClose(e, p) && dist < reach && (dx * fwd[0] + dz * fwd[1]) / (dist || 1) > dot) {
		ctx.world.hurtPlayer(dmg, e.x, e.z, knock, e, kind);
		return true;
	}
	ctx.bus.emit("enemy:whiff", e);
	return false;
}
/** Shared "lost sight of the player" walk: head to the last place it saw them and look around there. */
function huntLastKnown(e, ctx, dt, speed) {
	const lk = e.lastKnown;
	if (!lk) {
		e.alert = false;
		setState(e, "idle");
		return;
	}
	if (moveToward(e, ctx, lk.x, lk.z, speed, dt, { stopDist: 1.4 })) {
		dampVelocity(e, dt);
		stepEnemyBody(e, ctx, dt);
		scanLook(e, dt);
	}
}
function openSpot(ctx, e, x, z) {
	const L = ctx.level;
	return ctx.nav.isWalkable(Math.floor(x / L.cell), Math.floor(z / L.cell)) && Math.abs(L.floorAt(x, z) - e.y) <= 1.2;
}

// ===== hell =====
// FLESH HUSK: stands mourning on its spot, swaying, now and then shuffling a step or two and staring somewhere else.
// Its third eye notices you all the way round, but only close by. On noticing you it SHRIEKS, which wakes the other
// husks nearby, then comes at you in jerky lurches with twitching pauses, rakes twice or springs at you, and recoils
// after every attack before lurching in again.
var HuskAI = {
	base: "lurch",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.cool = ctx.rng.range(.4, 1);
		e.hit = false;
		e.lurchT = ctx.rng.range(0, .6);
		e.mournT = ctx.rng.range(3, 9);
		e.shrieked = false;
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		if (handleStagger(e, ctx, dt)) return;
		const p = ctx.player;
		const speed = enemySpeed(e);
		const legless = countLegs(e) === 0;
		const arms = countArms(e);
		const start = (kind, state) => {
			e.attackKind = kind;
			e.attackT = 0;
			e.hit = false;
			e.fired = false;
			ctx.bus.emit("enemy:attack", { enemy: e, kind });
			setState(e, state);
		};
		switch (e.state) {
			case "idle": {
				e.attackKind = null;
				if (e.alert) {
					if (!e.shrieked && !e.parts.head.severed && p.alive) {
						e.shrieked = true;
						e.fired = false;
						return setState(e, "shriek");
					}
					return setState(e, "lurch");
				}
				// mourning: stand and sway; every so often shuffle a couple of steps and turn to stare elsewhere
				if (e.patrolPt) {
					if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .16, dt, { stopDist: .6, turnRate: 1.2 }) || e.stateT > 6) e.patrolPt = null;
					return;
				}
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.yaw += Math.sin(e.stateT * .9 + e.id) * dt * .35;
				e.mournT -= dt;
				if (e.mournT <= 0) {
					e.mournT = ctx.rng.range(6, 13);
					e.stateT = 0;
					const a = ctx.rng.range(0, Math.PI * 2);
					const r = ctx.rng.range(1.5, 3.5);
					const tx = e.homeX + Math.cos(a) * r;
					const tz = e.homeZ + Math.sin(a) * r;
					if (openSpot(ctx, e, tx, tz)) e.patrolPt = { x: tx, z: tz };
				}
				return;
			}
			case "shriek":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackKind = "roar";
				e.attackT = Math.min(1, e.stateT / .95);
				turnToward(e, yawToward(p.x - e.x, p.z - e.z), 6, dt);
				if (!e.fired && e.attackT >= .3) {
					e.fired = true;
					ctx.bus.emit("enemy:roar", e);
					// the other husks close by hear it and come too
					for (const o of ctx.enemies) {
						if (o === e || !o.alive || o.type !== "husk" || o.alert || o.returning) continue;
						if (Math.hypot(o.x - e.x, o.z - e.z) > 18) continue;
						o.alert = true;
						o.shrieked = true;
						o.lastKnown = { x: p.x, z: p.z };
					}
				}
				if (e.attackT >= 1) {
					e.attackKind = null;
					setState(e, "lurch");
				}
				return;
			case "lurch": {
				e.attackKind = null;
				if (!p.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				let tx = p.x;
				let tz = p.z;
				if (!e.seesPlayer) {
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					if (Math.hypot(lk.x - e.x, lk.z - e.z) <= 1.4) {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt);
						scanLook(e, dt);
						return;
					}
					tx = lk.x;
					tz = lk.z;
				}
				const reach = legless ? 1.5 : 1.9;
				if (e.seesPlayer && heightClose(e, p) && e.distP < reach + .3 && e.cool <= 0) {
					if (arms > 0) return start("combo", "rake");
					if (!e.parts.head.severed) return start("bite", "rake");
				}
				if (e.seesPlayer && countLegs(e) === 2 && heightClose(e, p, 1.5) && e.distP > 3 && e.distP < 6.5 && e.cool <= 0 && ctx.rng.float() < dt * 1.2 && ctx.physics.sweepClear(e.x, e.z, p.x - e.x, p.z - e.z, e.distP, e.radius, e.y)) return start("lunge", "spring");
				// jerky lurches: a burst forward, then a twitching pause
				e.lurchT -= dt;
				if (e.lurchT <= -.4 - (e.id % 3) * .08) e.lurchT = ctx.rng.range(.55, .85);
				if (e.lurchT > 0 || legless) moveToward(e, ctx, tx, tz, speed * (legless ? 1 : 1.2), dt, { stopDist: reach * .7, turnRate: 9 });
				else {
					dampVelocity(e, dt * 2);
					stepEnemyBody(e, ctx, dt);
					turnToward(e, yawToward(tx - e.x, tz - e.z), 3, dt);
					e.yaw += Math.sin(e.stateT * 23 + e.id) * dt * .8;
				}
				return;
			}
			case "rake": {
				// two quick rakes (or one bite without arms)
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				const bite = e.attackKind === "bite";
				e.attackT = Math.min(1, e.stateT / (bite ? .9 : 1));
				turnToward(e, yawToward(p.x - e.x, p.z - e.z), 7, dt);
				if (!e.hit && e.attackT >= (bite ? .45 : .32)) {
					e.hit = true;
					meleeHit(e, ctx, 2.3, bite ? 6 : 5, 1.8, .25);
				}
				if (!bite && !e.fired && e.attackT >= .68) {
					e.fired = true;
					meleeHit(e, ctx, 2.3, 7, 2.4, .25);
				}
				if (e.attackT >= 1) {
					e.cool = ctx.rng.range(.9, 1.5);
					e.attackKind = null;
					setState(e, legless ? "lurch" : "recoil");
				}
				return;
			}
			case "spring": {
				const t = e.stateT;
				if (t < .4) {
					e.attackT = t / .4 * .4;
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					turnToward(e, yawToward(p.x - e.x, p.z - e.z), 9, dt);
					if (t + dt >= .4) {
						const fwd = forwardXZ(e.yaw);
						e.vx = fwd[0] * 11;
						e.vz = fwd[1] * 11;
						ctx.bus.emit("enemy:lunge", e);
					}
				} else if (t < .8) {
					e.attackT = .4 + (t - .4) / .4 * .4;
					stepEnemyBody(e, ctx, dt);
					if (!e.hit && p.alive && heightClose(e, p) && Math.hypot(p.x - e.x, p.z - e.z) < e.radius + .75) {
						e.hit = true;
						ctx.world.hurtPlayer(9, e.x, e.z, 2.5, e);
					}
				} else {
					e.attackT = .8 + Math.min(.2, (t - .8) / .4 * .2);
					dampVelocity(e, dt * 2);
					stepEnemyBody(e, ctx, dt);
					if (t > 1.2) {
						e.cool = ctx.rng.range(1.4, 2.2);
						e.attackKind = null;
						setState(e, "recoil");
					}
				}
				return;
			}
			case "recoil": {
				// stumbles back a few steps, twitching, still facing the player
				const dx = e.x - p.x;
				const dz = e.z - p.z;
				const d = Math.hypot(dx, dz) || 1;
				turnToward(e, yawToward(p.x - e.x, p.z - e.z), 6, dt);
				e.yaw += Math.sin(e.stateT * 19) * dt * .6;
				if (ctx.physics.sweepClear(e.x, e.z, dx / d, dz / d, 1.6, e.radius, e.y)) moveInDir(e, ctx, dx / d, dz / d, speed * .5, dt, 6, false);
				else {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
				}
				if (e.stateT > .75) setState(e, "lurch");
				return;
			}
		}
	}
};

// THREE-ARMED BRUTE: a heavy guard. Calm, it paces a fixed beat back and forth near its spot, stopping at each end
// to look around. Alerted, it walks (never runs) straight at you: an overhead CLEAVER CHOP up close, a wide SWEEP of
// its arms if you are beside it, and if you keep backing away out of reach it lowers its shoulder and RUSHES you
// (and is left dazed if it rams a wall). It guards a small patch and soon goes back to its beat.
var BruteAI = {
	base: "advance",
	init(e, ctx) {
		e.homeX = e.x;
		e.homeZ = e.z;
		e.patrolPt = null;
		e.cool = ctx.rng.range(.8, 1.6);
		e.rushCool = ctx.rng.range(3, 6);
		e.kiteT = 0;
		e.beat = null;
		e.beatDir = 1;
		e.pauseT = 0;
		e.hit = false;
		e.stunned = false;
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		e.rushCool = (e.rushCool ?? 0) - dt;
		if (e.state !== "chop" && e.state !== "rush" && handleStagger(e, ctx, dt)) return;
		const p = ctx.player;
		const speed = enemySpeed(e);
		const arms = countArms(e);
		const start = (kind, state) => {
			e.attackKind = kind;
			e.attackT = 0;
			e.hit = false;
			ctx.bus.emit("enemy:attack", { enemy: e, kind });
			setState(e, state);
		};
		switch (e.state) {
			case "idle": {
				e.attackKind = null;
				if (e.alert) {
					e.kiteT = 0;
					return setState(e, "advance");
				}
				// guard beat: walk to one end, stop and look around, walk back
				if (!e.beat || Math.hypot(e.beat.a.x - e.homeX, e.beat.a.z - e.homeZ) > .5) e.beat = { a: { x: e.homeX, z: e.homeZ }, b: pickPatrolPoint(e, ctx) };
				const end = e.beatDir > 0 ? e.beat.b : e.beat.a;
				if (e.pauseT > 0) {
					e.pauseT -= dt;
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					scanLook(e, dt);
					if (e.pauseT <= 0) e.beatDir = -e.beatDir;
					return;
				}
				if (moveToward(e, ctx, end.x, end.z, speed * .32, dt, { stopDist: .9, turnRate: 2 })) e.pauseT = ctx.rng.range(2, 3.5);
				return;
			}
			case "advance": {
				e.attackKind = null;
				if (!p.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				if (!e.seesPlayer) return huntLastKnown(e, ctx, dt, speed * .8);
				const dist = e.distP;
				if (heightClose(e, p, 2.2) && e.cool <= 0) {
					if (arms > 0 && dist < 2.7) return start("slam", "chop");
					if (dist < 3.3) return start(arms > 0 ? "haymaker" : "bodycheck", "sweep");
				}
				// keeps backing off out of reach? lower the shoulder and rush
				if (dist > 4.5 && dist < 11) e.kiteT += dt;
				else e.kiteT = Math.max(0, e.kiteT - dt * 2);
				if (e.kiteT > 2.5 && e.rushCool <= 0 && e.cool <= 0 && countLegs(e) === 2 && heightClose(e, p, 1.5) && ctx.physics.sweepClear(e.x, e.z, p.x - e.x, p.z - e.z, dist, e.radius, e.y)) {
					e.cdir = [(p.x - e.x) / dist, (p.z - e.z) / dist];
					e.yaw = yawToward(e.cdir[0], e.cdir[1]);
					e.charging = true;
					ctx.bus.emit("enemy:charge", e);
					return start("charge", "rush");
				}
				moveToward(e, ctx, p.x, p.z, speed * .8, dt, { stopDist: 2.2, turnRate: 2.6 });
				return;
			}
			case "chop":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / 1.3);
				if (e.attackT < .45) turnToward(e, yawToward(p.x - e.x, p.z - e.z), 2.6, dt);
				if (!e.hit && e.attackT >= .6) {
					e.hit = true;
					meleeHit(e, ctx, 2.9, 20, 6, .3, "heavy");
				}
				if (e.attackT >= 1) {
					e.cool = ctx.rng.range(1.6, 2.4);
					e.attackKind = null;
					setState(e, "advance");
				}
				return;
			case "sweep": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				const body = e.attackKind === "bodycheck";
				e.attackT = Math.min(1, e.stateT / (body ? .9 : 1.1));
				if (e.attackT < .45) turnToward(e, yawToward(p.x - e.x, p.z - e.z), 3, dt);
				if (!e.hit && e.attackT >= .55) {
					e.hit = true;
					meleeHit(e, ctx, body ? 2.8 : 3.4, body ? 11 : 15, 9, body ? .2 : -.2, "heavy");
				}
				if (e.attackT >= 1) {
					e.cool = ctx.rng.range(1.4, 2);
					e.attackKind = null;
					setState(e, "advance");
				}
				return;
			}
			case "rush": {
				e.attackT = Math.min(1, e.stateT / .9);
				const [cx, cz] = e.cdir || [0, -1];
				const k = Math.min(1, 6 * dt);
				e.vx += (cx * 10.5 - e.vx) * k;
				e.vz += (cz * 10.5 - e.vz) * k;
				const ox = e.x;
				const oz = e.z;
				stepEnemyBody(e, ctx, dt);
				if (!e.hit && p.alive && heightClose(e, p) && Math.hypot(p.x - e.x, p.z - e.z) < e.radius + .8) {
					e.hit = true;
					ctx.world.hurtPlayer(16, e.x, e.z, 10, e, "heavy");
				}
				const wall = ctx.level.castGrid(e.x, e.z, cx, cz, e.radius + .6);
				const moved = Math.hypot(e.x - ox, e.z - oz);
				if (e.stateT > .2 && (wall || moved < 10.5 * dt * .25)) {
					e.charging = false;
					e.stunned = true;
					e.attackKind = "stun";
					e.vx = -cx * 2;
					e.vz = -cz * 2;
					ctx.bus.emit("enemy:crash", e);
					setState(e, "dazed");
				} else if (e.stateT > .9) {
					e.charging = false;
					e.attackKind = null;
					e.cool = 1.5;
					e.rushCool = ctx.rng.range(7, 10);
					e.kiteT = 0;
					setState(e, "advance");
				}
				return;
			}
			case "dazed":
				e.attackT = Math.min(1, e.stateT / 1.3);
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				if (e.stateT > 1.3) {
					e.stunned = false;
					e.attackKind = null;
					e.cool = ctx.rng.range(.8, 1.4);
					e.rushCool = ctx.rng.range(7, 10);
					e.kiteT = 0;
					setState(e, "advance");
				}
				return;
		}
	}
};

// CRAWLER: a skittering ambusher. Calm, it darts a short way on all fours, then freezes dead still for a few
// seconds, like a spider. Hunting, it comes in zig-zag dashes with sudden freezes, POUNCES from mid range or
// SNAPS up close (the wolf's leap and bite), then scuttles off out of your sight, waits, and comes again.
var WOLF_MOVES = { pounce: 1, rake: 1, retreat: 1, recover: 1 };
var CrawlerAI = {
	base: "creep",
	init(e, ctx) {
		ENEMY_AIS.wolf.init(e, ctx);
		e.howlCool = 1e9;
		e.dartT = 0;
		e.freezeLen = ctx.rng.range(1.5, 3.5);
		e.zig = ctx.rng.sign();
		e.hidePt = null;
		e.hideWait = 0;
	},
	update(e, ctx, dt) {
		// its attacks are the wolf's moves; when they end the wolf hands back "prowl" and the crawler goes to hide
		if (WOLF_MOVES[e.state]) {
			ENEMY_AIS.wolf.update(e, ctx, dt);
			if (e.state === "prowl") setState(e, "hide");
			return;
		}
		if (e.state === "prowl" || e.state === "howl") setState(e, "hide");
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		if ((e.leapY ?? 0) > 0) {
			e.leapVy = (e.leapVy ?? 0) - 24 * dt;
			e.leapY = Math.max(0, e.leapY + e.leapVy * dt);
		}
		if (handleStagger(e, ctx, dt)) return;
		const p = ctx.player;
		const speed = enemySpeed(e);
		const legs = countLegs(e);
		switch (e.state) {
			case "idle": {
				e.attackKind = null;
				if (e.alert) return setState(e, "creep");
				// dart, then freeze
				e.dartT -= dt;
				if (e.dartT > 0 && e.patrolPt) {
					if (moveToward(e, ctx, e.patrolPt.x, e.patrolPt.z, speed * .9, dt, { stopDist: .6, turnRate: 12 })) e.dartT = 0;
					return;
				}
				dampVelocity(e, dt * 2);
				stepEnemyBody(e, ctx, dt);
				if (e.dartT <= -e.freezeLen) {
					e.patrolPt = pickPatrolPoint(e, ctx);
					e.dartT = ctx.rng.range(.35, .7);
					e.freezeLen = ctx.rng.range(1.5, 4);
				}
				return;
			}
			case "creep": {
				e.attackKind = null;
				if (!p.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				if (!e.seesPlayer) return huntLastKnown(e, ctx, dt, speed);
				const dist = e.distP;
				const level = heightClose(e, p);
				if (level && dist < 2.2 && e.cool <= 0) {
					e.attackKind = countArms(e) > 0 ? "rake" : "snap";
					e.attackT = 0;
					e.hit = false;
					e.fired = false;
					ctx.bus.emit("enemy:attack", { enemy: e, kind: e.attackKind });
					return setState(e, "rake");
				}
				if (legs === 2 && level && dist > 4 && dist < 9 && e.cool <= 0 && ctx.physics.sweepClear(e.x, e.z, p.x - e.x, p.z - e.z, dist, e.radius, e.y)) {
					e.attackKind = "pounce";
					e.attackT = 0;
					e.hit = false;
					return setState(e, "pounce");
				}
				// zig-zag dashes with sudden freezes
				e.dartT -= dt;
				if (e.dartT <= -.3) {
					e.dartT = ctx.rng.range(.45, .75);
					e.zig = -e.zig;
				}
				if (e.dartT > 0 || legs < 2) {
					const base = Math.atan2(p.z - e.z, p.x - e.x) + (legs < 2 || dist < 3 ? 0 : e.zig * .6);
					const mx = Math.cos(base);
					const mz = Math.sin(base);
					if (ctx.physics.sweepClear(e.x, e.z, mx, mz, 1.8, e.radius, e.y)) moveInDir(e, ctx, mx, mz, speed * 1.15, dt, 12, true);
					else moveToward(e, ctx, p.x, p.z, speed, dt, { stopDist: 1.4, turnRate: 12 });
				} else {
					dampVelocity(e, dt * 2);
					stepEnemyBody(e, ctx, dt);
					turnToward(e, yawToward(p.x - e.x, p.z - e.z), 8, dt);
				}
				return;
			}
			case "hide": {
				// scuttle off out of sight, wait a moment, then creep in again
				e.attackKind = null;
				if (!p.alive || e.distP < 2.5 || e.stateT > 6 || legs < 2) {
					e.hidePt = null;
					return setState(e, "creep");
				}
				if (!e.hidePt) {
					e.hidePt = findCoverPoint(e, ctx);
					if (!e.hidePt) {
						const dx = e.x - p.x;
						const dz = e.z - p.z;
						const d = Math.hypot(dx, dz) || 1;
						const tx = e.x + dx / d * 6;
						const tz = e.z + dz / d * 6;
						e.hidePt = openSpot(ctx, e, tx, tz) ? { x: tx, z: tz } : { x: e.x, z: e.z };
					}
					e.hideWait = ctx.rng.range(1.2, 2.6);
				}
				if (moveToward(e, ctx, e.hidePt.x, e.hidePt.z, speed * 1.2, dt, { stopDist: 1, turnRate: 12 })) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					turnToward(e, yawToward(p.x - e.x, p.z - e.z), 5, dt);
					e.hideWait -= dt;
					if (e.hideWait <= 0) {
						e.hidePt = null;
						if (p.alive) e.lastKnown = { x: p.x, z: p.z };
						setState(e, "creep");
					}
				}
				return;
			}
		}
	}
};
ENEMY_AIS.husk = HuskAI;
ENEMY_AIS.brute = BruteAI;
ENEMY_AIS.crawler = CrawlerAI;

// ===== the Golden Clouds =====
// ANGEL: a sentinel. Calm, it keeps VIGIL hovering over its spot, slowly rising and falling and turning to keep
// watch. Alerted, it rises high and holds a station a good distance from you (on the side of its own post), drifting
// slowly, then delivers JUDGEMENT: a plunging strike down onto you (rarer than the gargoyle's). Fly up close and it
// cuts at you with its sword. Grounded (wing or legs gone) it fights on foot like the gargoyle.
var AngelAI = {
	base: "fly",
	init(e, ctx) {
		ENEMY_AIS.gargoyle.init(e, ctx);
		e.cruiseH = ctx.rng.range(5, 7);
		e.vigilH = ctx.rng.range(2.2, 3.4);
		e.stationR = ctx.rng.range(9, 12);
		e.cool = ctx.rng.range(2.5, 4);
		e.side = ctx.rng.sign();
		e.dived = false;
		const initMaxH = Math.max(.4, ctx.level.ceilAt(e.x, e.z) - e.y - 2.4);
		e.leapY = Math.min(initMaxH, e.vigilH);
	},
	update(e, ctx, dt) {
		const grounded = countLegs(e) === 0 || e.wingLost.L || e.wingLost.R;
		if (grounded || e.state === "dive" || e.state === "claw") {
			if (e.state === "dive") e.dived = true;
			return ENEMY_AIS.gargoyle.update(e, ctx, dt);
		}
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		e.hoverT = (e.hoverT ?? 0) + dt;
		if (e.dived) {
			// after a plunge it takes its time before the next one
			e.dived = false;
			e.cool = Math.max(e.cool, ctx.rng.range(4.5, 6.5));
		}
		if (handleStagger(e, ctx, dt)) return;
		const p = ctx.player;
		const speed = enemySpeed(e);
		const maxH = Math.max(0, ctx.level.ceilAt(e.x, e.z) - e.y - 2.4);
		const hold = (h, k = 2) => {
			e.leapY = (e.leapY || 0) + (Math.min(maxH, h) - (e.leapY || 0)) * Math.min(1, k * dt);
			e.leapVy = 0;
		};
		switch (e.state) {
			case "idle":
				e.attackKind = null;
				if (e.alert) {
					e.flyRoute = null;
					return setState(e, "fly");
				}
				flyerIdlePatrol(e, ctx, dt, { speedMult: .45, patrolH: e.vigilH + .6, bobFreq: .9, bobAmp: .35 });
				return;
			case "fly": {
				e.attackKind = null;
				const lift = p.alive ? Math.max(0, p.y - e.y) : 0;
				hold(e.cruiseH + lift + Math.sin(e.hoverT * 1.1) * .3);
				if (!p.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt, true);
					return;
				}
				if (!e.seesPlayer) {
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					const d = Math.hypot(lk.x - e.x, lk.z - e.z);
					if (d > 2) gargoyleFly(e, ctx, (lk.x - e.x) / d, (lk.z - e.z) / d, speed * .8, dt);
					else {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt, true);
						scanLook(e, dt);
					}
					return;
				}
				const dist = e.distP;
				turnToward(e, yawToward(p.x - e.x, p.z - e.z), 5, dt);
				// SWORD CUT when the player is right up at it
				if (e.cool <= 0 && dist < 2.8 && heightClose(e, p, 2.2) && countArms(e) > 0) {
					e.attackKind = "sword";
					e.attackT = 0;
					e.hit = false;
					ctx.bus.emit("enemy:attack", { enemy: e, kind: "sword" });
					return setState(e, "smite");
				}
				// JUDGEMENT: the plunging strike
				if (e.cool <= 0 && dist > 4 && dist < 18 && maxH > 2.2) {
					e.attackKind = "dive";
					e.attackT = 0;
					e.hit = false;
					e.leapVy = 0;
					e.cdir = null;
					ctx.bus.emit("enemy:attack", { enemy: e, kind: "dive" });
					return setState(e, "dive");
				}
				// hold station: a point well away from the player, toward its own post, drifting slowly from side to side
				let bx = (e.postX ?? e.homeX) - p.x;
				let bz = (e.postZ ?? e.homeZ) - p.z;
				if (Math.hypot(bx, bz) < 2) {
					bx = e.x - p.x;
					bz = e.z - p.z;
				}
				const a = Math.atan2(bz, bx) + e.side * Math.sin(e.hoverT * .25) * .9;
				const tx = p.x + Math.cos(a) * e.stationR;
				const tz = p.z + Math.sin(a) * e.stationR;
				const d = Math.hypot(tx - e.x, tz - e.z);
				if (d > 1) gargoyleFly(e, ctx, (tx - e.x) / d, (tz - e.z) / d, speed * Math.min(1, d / 4 + .25), dt, false);
				else {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt, true);
				}
				return;
			}
			case "smite":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt, true);
				e.attackT = Math.min(1, e.stateT / .9);
				turnToward(e, yawToward(p.x - e.x, p.z - e.z), 6, dt);
				if (!e.hit && e.attackT >= .55) {
					e.hit = true;
					meleeHit(e, ctx, 3.2, 15, 5, .2);
				}
				if (e.attackT >= 1) {
					e.cool = ctx.rng.range(1.5, 2.5);
					e.attackKind = null;
					setState(e, "fly");
				}
				return;
		}
	}
};
ENEMY_AIS.angel = AngelAI;
// CHERUB: a giggling little sniper. Calm, it flits in playful loops round its spot. Alerted, it darts to a spot in the
// air 10-16 m from you, hovers there and looses an arrow (sometimes a spread of three), then darts to another spot.
// Get close and it scatters up and away. It never swoops or screeches like the owl; grounded, it hops and pecks.
var CHERUB_ARROW_SPEED = 26;
var CherubAI = {
	base: "fly",
	init(e, ctx) {
		ENEMY_AIS.owl.init(e, ctx);
		e.shootCool = ctx.rng.range(1.2, 2.5);
		e.cruiseH = ctx.rng.range(3, 5);
		e.perchPt = null;
		e.perchT = 0;
		e.volley = 1;
		const initMaxH = Math.max(.4, ctx.level.ceilAt(e.x, e.z) - e.y - 2.4);
		e.leapY = Math.min(initMaxH, 2.8);
	},
	update(e, ctx, dt) {
		const grounded = countLegs(e) === 0 || e.wingLost.L || e.wingLost.R;
		if (grounded) {
			if (e.state !== "fly" && e.state !== "peck") setState(e, "fly");
			return ENEMY_AIS.owl.update(e, ctx, dt);
		}
		updateSenses(e, ctx, dt);
		updateCrawlPitch(e, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		e.shootCool = (e.shootCool ?? 0) - dt;
		e.hoverT = (e.hoverT ?? 0) + dt;
		if (handleStagger(e, ctx, dt)) return;
		const p = ctx.player;
		const speed = enemySpeed(e);
		const maxH = Math.max(0, ctx.level.ceilAt(e.x, e.z) - e.y - 2.4);
		const hold = (h, k = 3) => {
			e.leapY = (e.leapY || 0) + (Math.min(maxH, h) - (e.leapY || 0)) * Math.min(1, k * dt);
			e.leapVy = 0;
		};
		const bowY = () => e.y + (e.leapY || 0) + 1.05 * ENEMY_SCALE.cherub.scale;
		switch (e.state) {
			case "idle": {
				e.attackKind = null;
				if (e.alert) {
					e.flyRoute = null;
					return setState(e, "fly");
				}
				flyerIdlePatrol(e, ctx, dt, { speedMult: .55, patrolH: 2.8, bobFreq: 1.5, bobAmp: .55 });
				return;
			}
			case "fly": {
				e.attackKind = null;
				const lift = p.alive ? Math.max(0, p.y - e.y) : 0;
				if (!p.alive) {
					hold(e.cruiseH);
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt, true);
					return;
				}
				if (!e.seesPlayer) {
					hold(e.cruiseH + lift);
					const lk = e.lastKnown;
					if (!lk) {
						e.alert = false;
						return setState(e, "idle");
					}
					const d = Math.hypot(lk.x - e.x, lk.z - e.z);
					if (d > 2) gargoyleFly(e, ctx, (lk.x - e.x) / d, (lk.z - e.z) / d, speed, dt);
					else {
						dampVelocity(e, dt);
						stepEnemyBody(e, ctx, dt, true);
						scanLook(e, dt);
					}
					return;
				}
				const dist = e.distP;
				// too close: scatter up and away
				if (dist < 6) {
					hold(e.cruiseH + lift + 2.5, 4);
					const ax = (e.x - p.x) / (dist || 1);
					const az = (e.z - p.z) / (dist || 1);
					gargoyleFly(e, ctx, ax - az * .4 * e.strafe, az + ax * .4 * e.strafe, speed * 1.4, dt);
					e.perchPt = null;
					return;
				}
				hold(e.cruiseH + lift + Math.sin(e.hoverT * 2.3) * .5);
				turnToward(e, yawToward(p.x - e.x, p.z - e.z), 7, dt);
				// pick a new spot in the air off to one side, dart there, hover and shoot
				e.perchT -= dt;
				if (!e.perchPt || e.perchT <= 0) {
					for (let i = 0; i < 6; i++) {
						const a = Math.atan2(e.z - p.z, e.x - p.x) + ctx.rng.range(-1.3, 1.3);
						const r = ctx.rng.range(10, 16);
						const tx = p.x + Math.cos(a) * r;
						const tz = p.z + Math.sin(a) * r;
						if (ctx.level.castGrid(e.x, e.z, tx - e.x, tz - e.z, Math.hypot(tx - e.x, tz - e.z))) continue;
						e.perchPt = { x: tx, z: tz };
						break;
					}
					if (!e.perchPt) e.perchPt = { x: e.x, z: e.z };
					e.perchT = ctx.rng.range(2.2, 3.6);
					if (ctx.rng.next() < .5) e.strafe = -(e.strafe ?? 1);
				}
				const dd = Math.hypot(e.perchPt.x - e.x, e.perchPt.z - e.z);
				if (dd > 1.2) gargoyleFly(e, ctx, (e.perchPt.x - e.x) / dd, (e.perchPt.z - e.z) / dd, speed * 1.3, dt, false);
				else {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt, true);
				}
				if (dd < 3 && e.shootCool <= 0 && countArms(e) > 0 && dist <= 26 && rangedSlotFree(ctx) && ctx.physics.hasLOS(e.x, bowY(), e.z, p.x, p.eyeY - .2, p.z)) {
					claimRangedSlot(ctx);
					e.volley = ctx.rng.next() < .3 ? 3 : 1;
					e.attackKind = "shoot";
					e.attackT = 0;
					e.fired = false;
					ctx.bus.emit("enemy:attack", { enemy: e, kind: "shoot" });
					return setState(e, "aim");
				}
				return;
			}
			case "aim": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt, true);
				e.attackT = Math.min(1, e.stateT / .5);
				const by = bowY();
				const dx = p.x - e.x;
				const dy = p.eyeY - .35 - by;
				const dz = p.z - e.z;
				turnToward(e, yawToward(dx, dz), 10, dt);
				if (!e.fired && e.stateT >= .45) {
					e.fired = true;
					const d = Math.hypot(dx, dy, dz) || 1;
					const n = e.volley || 1;
					for (let k = 0; k < n; k++) {
						const s = (k - (n - 1) / 2) * .12;
						const c = Math.cos(s);
						const sn = Math.sin(s);
						const vx = (dx * c - dz * sn) / d;
						const vz = (dx * sn + dz * c) / d;
						ctx.world.spawnProjectile("arrow", e.x, by, e.z, vx * CHERUB_ARROW_SPEED, dy / d * CHERUB_ARROW_SPEED, vz * CHERUB_ARROW_SPEED, 7, e);
					}
					e.shootCool = ctx.rng.range(2.4, 3.8) + (n > 1 ? 1 : 0);
				}
				if (e.stateT > .7) {
					e.attackKind = null;
					e.perchT = Math.min(e.perchT, .4);
					setState(e, "fly");
				}
				return;
			}
		}
	}
};
ENEMY_AIS.cherub = CherubAI;
// ===== SATAN: the final boss in his pit =====
// Waits on his side of the pit until the player comes in, then roars and stalks them. Attacks:
// claw swipe (close), stomp (ground shockwave), fan of homing fireballs, flying up to rip stalactites off the
// ceiling or swooping to yank floor stalactites and hurling them, and throwing crates/barrels so the player can
// slow-motion harpoon them mid-air for shotgun ammo. Under half health he gets angrier. Never stunned or pulled.
var SATAN_REACH = 7;
function releaseSatanTask(e) {
	const task = e.satanTask;
	if (!task) return;
	if (task.st && task.st.state === 9 && task.st.holder === e) {
		const sc = ENEMY_SCALE.satan.scale;
		task.st.state = 2;
		task.st.holder = null;
		task.st.x = e.x;
		task.st.z = e.z;
		task.st.top = e.y + (e.leapY || 0) + 1.8 * sc + task.st.len;
		task.st.dy = 0;
		task.st.vy = 0;
	}
	if (task.prop) {
		if (task.prop.held === e) {
			task.prop.held = null;
			task.prop.x = e.x;
			task.prop.z = e.z;
			task.prop.y = e.y;
		}
		if (task.prop.claimed === e) task.prop.claimed = null;
	}
	e.satanTask = null;
	e.throwArm = null;
	if (e.attackKind === "throw") e.attackKind = null;
}
function satanFlyStep(e, ctx, dt, tx, tz, targetLeapY, speed) {
	const bounds = getArenaBounds(ctx.level);
	const dx = tx - e.x;
	const dz = tz - e.z;
	const dHoriz = Math.hypot(dx, dz);
	const curLeap = e.leapY || 0;
	const dY = targetLeapY - curLeap;
	const stepH = Math.min(dHoriz, speed * dt);
	if (dHoriz > .05) {
		e.x += (dx / dHoriz) * stepH;
		e.z += (dz / dHoriz) * stepH;
	}
	if (bounds) {
		e.x = Math.max(bounds.x0, Math.min(bounds.x1, e.x));
		e.z = Math.max(bounds.z0, Math.min(bounds.z1, e.z));
	}
	const fy = ctx.level.floorAt(e.x, e.z);
	if (Number.isFinite(fy)) e.y = fy;
	const climbRate = dY > 0 ? speed * .9 : speed * 1.1;
	const stepY = Math.min(Math.abs(dY), climbRate * dt);
	e.leapY = Math.max(0, curLeap + Math.sign(dY) * stepY);
	e.leapVy = 0;
	e.vx = 0;
	e.vz = 0;
	e.speedNow = dHoriz > .2 ? speed : 0;
	// Powerful wing beats while airborne
	const prevFlap = e.flapPhase || 0;
	e.flapPhase = prevFlap + dt * 7.8;
	if (e.leapY > .8 && Math.floor(prevFlap / (Math.PI * 2)) !== Math.floor(e.flapPhase / (Math.PI * 2))) {
		ctx.bus.emit("enemy:wingFlap", { x: e.x, y: e.y + e.leapY + 4, z: e.z });
	}
	return dHoriz < 1.35 && Math.abs(targetLeapY - e.leapY) < .85;
}
ENEMY_AIS.satan = {
	base: "dormant",
	init(e, ctx) {
		e.cool = 1.5;
		e.fireCool = 3;
		e.stalCool = 4.2;
		e.crateCool = 5.5;
		e.flapPhase = 0;
		e.satanTask = null;
		e.stagger = 0;
		setState(e, "dormant");
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		e.fireCool = (e.fireCool ?? 0) - dt;
		e.stalCool = (e.stalCool ?? 0) - dt;
		e.crateCool = (e.crateCool ?? 0) - dt;
		// bullets and hooks make him flinch, never stop him
		e.stagger = 0;
		e.stunned = false;
		e.harpooned = false;
		const player = ctx.player;
		const torso = e.parts.torso;
		const rage = torso.hp < torso.max * .5;
		const dx = player.x - e.x, dz = player.z - e.z;
		const dist = Math.hypot(dx, dz);
		const toward = yawToward(dx, dz);
		const sc = ENEMY_SCALE.satan.scale;
		const begin = (kind, state) => {
			e.attackKind = kind;
			e.attackT = 0;
			e.hit = false;
			ctx.bus.emit("enemy:attack", { enemy: e, kind });
			setState(e, state);
		};
		switch (e.state) {
			case "dormant":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				const inPit = !!ctx.level.regionAt(player.x, player.z)?.arena;
				if (player.alive && (inPit || dist < 34) && Math.abs(player.y - e.y) < 8 && ctx.physics.hasLOS(e.x, e.y + 6, e.z, player.x, player.eyeY, player.z)) {
					e.alert = true;
					e.attackKind = "roar";
					e.attackT = 0;
					ctx.bus.emit("enemy:roar", e);
					ctx.bus.emit("boss:awake", e);
					setState(e, "roar");
				}
				return;
			case "roar":
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				turnToward(e, toward, 2, dt);
				e.attackT = Math.min(1, e.stateT / 2.2);
				if (e.attackT >= 1) {
					e.attackKind = null;
					e.cool = .6;
					setState(e, "stalk");
				}
				return;
			case "stalk": {
				e.attackKind = null;
				e.throwArm = null;
				if ((e.leapY || 0) > .05) {
					satanFlyStep(e, ctx, dt, e.x, e.z, 0, 14);
					return;
				}
				e.leapY = 0;
				if (!player.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				const reachable = Math.abs(player.y - e.y) < 4.5;
				const lowAmmo = (player.shells ?? 9) <= 3;
				if (e.cool <= 0) {
					if (dist < SATAN_REACH && reachable && countArms(e) > 0) return begin("swipe", "swipe");
					// Prioritize throwing a crate/barrel when player is low on shells (or on cooldown) so they can slow-mo grab it for ammo
					if (countArms(e) > 0 && (e.crateCool <= 0 || (lowAmmo && e.crateCool <= 2.5)) && dist >= 7.5 && dist <= 58) {
						let prop = pickSatanCrateOrBarrel(ctx.world.props?.list, ctx.level, e);
						let spawnedFresh = false;
						if (!prop && ctx.world.props) {
							const f = forwardXZ(e.yaw);
							const kind = ctx.rng.next() < .5 ? "crate" : "barrel";
							const px = e.x + f[0] * (e.radius + 1.1);
							const pz = e.z + f[1] * (e.radius + 1.1);
							prop = ctx.world.props.spawn(kind, px, pz, e.y, e.homeLevel || 5);
							spawnedFresh = true;
							ctx.world.particles.sparks(px, e.y + .4, pz, 0, 1, 0, 14);
						}
						if (prop) {
							prop.claimed = e;
							e.satanTask = {
								kind: "crate",
								prop,
								phase: spawnedFresh ? "grab" : "approach",
								t: 0
							};
							if (spawnedFresh) {
								prop.held = e;
								ctx.bus.emit("prop:grab", { x: e.x, y: e.y + 2, z: e.z });
							}
							setState(e, "throw_crate");
							return;
						}
					}
					// Take flight to rip a stalactite off the ceiling or yank one off the floor and hurl it
					if (e.stalCool <= 0 && countArms(e) > 0) {
						const pick = pickSatanStalactite(ctx.world.stalactites, ctx.level, e, player, ctx.rng);
						if (pick) {
							const target = computeSatanFlightTarget(pick.st, pick.source, ctx.level, e);
							e.satanTask = {
								kind: "stalactite",
								st: pick.st,
								source: pick.source,
								target,
								phase: "fly",
								t: 0
							};
							ctx.bus.emit("enemy:wingFlap", { x: e.x, y: e.y + 4, z: e.z });
							setState(e, "fly_stalactite");
							return;
						}
						e.stalCool = 3;
					}
					if (dist < 12 && reachable && countLegs(e) > 0) return begin("slam", "stomp");
					if (e.fireCool <= 0 && dist > 9 && e.seesPlayer) return begin("cast", "fire");
				}
				if (e.fireCool <= 0 && e.cool <= 0 && e.seesPlayer && !reachable) return begin("cast", "fire");
				moveToward(e, ctx, player.x, player.z, enemySpeed(e) * (rage ? 1.25 : 1), dt, { stopDist: 4.2, turnRate: 2.4 });
				return;
			}
			case "fly_stalactite": {
				const task = e.satanTask;
				if (!task || task.kind !== "stalactite" || !player.alive || countArms(e) === 0) {
					releaseSatanTask(e);
					setState(e, "stalk");
					return;
				}
				task.t += dt;
				const st = task.st;
				const flySpd = rage ? 17.5 : 14.5;
				if (task.phase === "fly") {
					// If someone else grabbed or broke the stalactite before Satan reached it, abort and land
					if (!st || (st.state !== 0 && st.state !== 4) || task.t > 6.5) {
						task.phase = "land";
						task.t = 0;
						return;
					}
					turnToward(e, yawToward(st.x - e.x, st.z - e.z), 4.5, dt);
					const arrived = satanFlyStep(e, ctx, dt, task.target.x, task.target.z, task.target.leapY, flySpd);
					if (arrived) {
						task.phase = "grab";
						task.t = 0;
						st.state = 9;
						st.holder = e;
						st._shown = -1;
						const dustY = task.source === "ceiling" ? st.top - .3 : (st.fy ?? e.y) + .4;
						ctx.world.particles.dust(st.x, dustY, st.z, 0, task.source === "ceiling" ? -1 : 1, 0, 14);
						ctx.bus.emit("stalactite:crack", { x: st.x, y: dustY, z: st.z });
						ctx.bus.emit("prop:grab", { x: st.x, y: dustY, z: st.z });
					}
					return;
				}
				if (task.phase === "grab") {
					// Lift slightly into an aerial throwing vantage while hoisting the stalactite overhead
					const vantageLeap = task.source === "floor" ? Math.max(task.target.leapY, 6.2) : task.target.leapY;
					satanFlyStep(e, ctx, dt, e.x, e.z, vantageLeap, flySpd * .75);
					turnToward(e, toward, 5, dt);
					e.throwArm = Math.min(2.6, (task.t / .55) * 2.6);
					if (task.t >= .55) {
						task.phase = "aim";
						task.t = 0;
						e.attackKind = "throw";
						ctx.bus.emit("enemy:attack", { enemy: e, kind: "throw" });
					}
					return;
				}
				if (task.phase === "aim") {
					const hoverLeap = Math.max(4.5, e.leapY || 5);
					satanFlyStep(e, ctx, dt, e.x, e.z, hoverLeap, flySpd * .5);
					turnToward(e, toward, 6.5, dt);
					e.throwArm = 2.6;
					e.attackT = Math.min(1, task.t / .7);
					if (task.t >= .7) {
						task.phase = "release";
						task.t = 0;
						const f = forwardXZ(e.yaw);
						const ox = e.x + f[0] * (e.radius + .8);
						const oz = e.z + f[1] * (e.radius + .8);
						const oy = e.y + (e.leapY || 0) + 1.85 * sc;
						const tx = player.x + (player.vx || 0) * .28;
						const tz = player.z + (player.vz || 0) * .28;
						const ty = player.y + 1.15;
						const spd = rage ? 25 : 21;
						const grav = 8.5;
						const vel = computeThrowVelocity(ox, oy, oz, tx, ty, tz, spd, grav);
						// Consume the held instance and launch the stalactite projectile (floor hit will re-embed st in state 4!)
						st.state = 5;
						st.holder = null;
						st._shown = -1;
						ctx.world.spawnProjectile("stalactite", ox, oy, oz, vel.vx, vel.vy, vel.vz, rage ? 28 : 24, e, grav, {
							stalId: st.id,
							stalLen: st.len,
							stalR: st.r
						});
						ctx.bus.emit("prop:throw", { x: ox, y: oy, z: oz });
						task.st = null;
					}
					return;
				}
				if (task.phase === "release") {
					satanFlyStep(e, ctx, dt, e.x, e.z, e.leapY || 0, flySpd * .4);
					e.throwArm = Math.max(-.4, 2.6 - (task.t / .24) * 3);
					if (task.t >= .38) {
						e.throwArm = null;
						e.attackKind = null;
						task.phase = "land";
						task.t = 0;
					}
					return;
				}
				// "land": swoop back down onto the arena floor
				const landed = satanFlyStep(e, ctx, dt, e.x, e.z, 0, flySpd * 1.15);
				if (landed || e.leapY <= .15 || task.t > 3.5) {
					e.leapY = 0;
					e.satanTask = null;
					e.throwArm = null;
					e.attackKind = null;
					e.cool = rage ? ctx.rng.range(.7, 1.2) : ctx.rng.range(1.1, 1.8);
					e.stalCool = rage ? ctx.rng.range(5.5, 8.5) : ctx.rng.range(8, 12);
					ctx.world.particles.dust(e.x, e.y + .2, e.z, 0, 1, 0, 14);
					ctx.bus.emit("enemy:crash", e);
					setState(e, "stalk");
				}
				return;
			}
			case "throw_crate": {
				const task = e.satanTask;
				if (!task || task.kind !== "crate" || !task.prop || task.prop.removed || task.prop.harpooned || !player.alive || countArms(e) === 0) {
					releaseSatanTask(e);
					e.crateCool = ctx.rng.range(3, 5);
					setState(e, "stalk");
					return;
				}
				task.t += dt;
				const prop = task.prop;
				if (task.phase === "approach") {
					const dProp = Math.hypot(prop.x - e.x, prop.z - e.z);
					if (task.t > 5.5) {
						releaseSatanTask(e);
						e.crateCool = ctx.rng.range(3, 5);
						setState(e, "stalk");
						return;
					}
					if (dProp > 11) {
						// Short wing-assisted swoop to distant crates/barrels in his pit
						turnToward(e, yawToward(prop.x - e.x, prop.z - e.z), 5, dt);
						satanFlyStep(e, ctx, dt, prop.x, prop.z, Math.min(3.2, (dProp - 4) * .25), rage ? 15 : 12.5);
					} else {
						if ((e.leapY || 0) > .1) satanFlyStep(e, ctx, dt, prop.x, prop.z, 0, 13);
						else moveToward(e, ctx, prop.x, prop.z, enemySpeed(e) * (rage ? 1.4 : 1.2), dt, { stopDist: e.radius + 1.15, turnRate: 4.5 });
					}
					if (Math.hypot(prop.x - e.x, prop.z - e.z) <= e.radius + 1.65 && (e.leapY || 0) < 1.2) {
						e.leapY = 0;
						task.phase = "grab";
						task.t = 0;
						prop.held = e;
						ctx.bus.emit("prop:grab", { x: e.x, y: e.y + 1.5, z: e.z });
					}
					return;
				}
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				if (task.phase === "grab") {
					turnToward(e, toward, 5, dt);
					e.throwArm = Math.min(2.6, (task.t / .48) * 2.6);
					if (task.t >= .48) {
						task.phase = "wind";
						task.t = 0;
						e.attackKind = "throw";
						ctx.bus.emit("enemy:attack", { enemy: e, kind: "throw" });
					}
					return;
				}
				if (task.phase === "wind") {
					turnToward(e, toward, 6.5, dt);
					e.throwArm = 2.6;
					e.attackT = Math.min(1, task.t / .65);
					if (task.t >= .65) {
						task.phase = "release";
						task.t = 0;
						const f = forwardXZ(e.yaw);
						const ox = e.x + f[0] * (e.radius + .5);
						const oz = e.z + f[1] * (e.radius + .5);
						const oy = e.y + (e.leapY || 0) + 1.9 * sc + .3;
						const tx = player.x + (player.vx || 0) * .22;
						const tz = player.z + (player.vz || 0) * .22;
						const ty = player.y + 1.2;
						// Readable arc speed (14.5 m/s) so the player can activate slow-mo and snag it mid-air with the harpoon!
						const spd = 14.5;
						const grav = 11;
						const vel = computeThrowVelocity(ox, oy, oz, tx, ty, tz, spd, grav);
						const kind = prop.kind;
						ctx.world.props.remove(prop);
						ctx.world.spawnProjectile(kind, ox, oy, oz, vel.vx, vel.vy, vel.vz, 18, e, grav);
						ctx.bus.emit("prop:throw", { x: ox, y: oy, z: oz });
						task.prop = null;
					}
					return;
				}
				// release
				e.throwArm = Math.max(-.4, 2.6 - (task.t / .22) * 3);
				if (task.t >= .36) {
					e.satanTask = null;
					e.throwArm = null;
					e.attackKind = null;
					const lowAmmo = (player.shells ?? 9) <= 3;
					e.cool = rage ? ctx.rng.range(.7, 1.2) : ctx.rng.range(1.1, 1.8);
					e.crateCool = lowAmmo ? ctx.rng.range(4.2, 6.2) : ctx.rng.range(7.5, 11);
					setState(e, "stalk");
				}
				return;
			}
			case "swipe": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / (rage ? .95 : 1.15));
				if (e.attackT < .4) turnToward(e, toward, 3, dt);
				if (!e.hit && e.attackT >= .5) {
					e.hit = true;
					const f = forwardXZ(e.yaw);
					const facing = dist > .01 ? (dx * f[0] + dz * f[1]) / dist : 1;
					if (player.alive && dist < SATAN_REACH + .6 && facing > .2 && Math.abs(player.y - e.y) < 4.5) ctx.world.hurtPlayer(rage ? 30 : 24, e.x, e.z, 12, e, "heavy");
					ctx.bus.emit("enemy:crash", e);
				}
				if (e.attackT >= 1) {
					e.attackKind = null;
					e.cool = rage ? ctx.rng.range(.5, 1.1) : ctx.rng.range(1, 1.8);
					setState(e, "stalk");
				}
				return;
			}
			case "stomp": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / 1.6);
				if (e.attackT < .45) turnToward(e, toward, 2.6, dt);
				if (!e.hit && e.attackT >= .68) {
					e.hit = true;
					const f = forwardXZ(e.yaw);
					const ix = e.x + f[0] * 3, iz = e.z + f[1] * 3;
					if (player.alive && Math.hypot(player.x - ix, player.z - iz) < 4 && Math.abs(player.y - e.y) < 3) ctx.world.hurtPlayer(34, ix, iz, 14, e, "heavy");
					ctx.world.spawnShockwave(ix, e.y + .08, iz, 18, 12, 20, e, "crimson");
					ctx.bus.emit("enemy:crash", e);
					ctx.bus.emit("cutscene:fire", { x: ix, y: e.y, z: iz });
					if (rage) for (let k = 0; k < 10; k++) {
						const a = k / 10 * Math.PI * 2;
						ctx.world.spawnProjectile("fireorb", ix + Math.cos(a) * 1.2, e.y + 1.1, iz + Math.sin(a) * 1.2, Math.cos(a) * 10, 0, Math.sin(a) * 10, 10, e, 0);
					}
				}
				if (e.attackT >= 1) {
					e.attackKind = null;
					e.cool = rage ? ctx.rng.range(.7, 1.3) : ctx.rng.range(1.4, 2.4);
					setState(e, "stalk");
				}
				return;
			}
			case "fire": {
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
				e.attackT = Math.min(1, e.stateT / 1.4);
				turnToward(e, toward, 3, dt);
				if (!e.hit && e.attackT >= .48) {
					e.hit = true;
					const f = forwardXZ(e.yaw);
					const hx = e.x + f[0] * 1.6, hz = e.z + f[1] * 1.6, hy = e.y + 1.75 * sc;
					const n = rage ? 5 : 3;
					for (let k = 0; k < n; k++) {
						const yaw = e.yaw + (k - (n - 1) / 2) * .2;
						const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
						const flat = Math.hypot(player.x - hx, player.z - hz) || 1;
						const vy = (player.eyeY - .4 - hy) / flat;
						const sp = 14, norm = Math.hypot(1, vy);
						ctx.world.spawnProjectile("fireorb", hx, hy, hz, fx / norm * sp, vy / norm * sp, fz / norm * sp, 14, e);
					}
				}
				if (e.attackT >= 1) {
					e.attackKind = null;
					e.cool = rage ? .6 : 1.2;
					e.fireCool = rage ? ctx.rng.range(2.5, 4) : ctx.rng.range(4.5, 6.5);
					setState(e, "stalk");
				}
				return;
			}
			default:
				setState(e, "dormant");
		}
	}
};
export { ledgeGuard, runEnemyAI, gargoyleFly, angleDiff, yawToward, forwardXZ, turnToward, setState, updateSenses, enemyBlockerAt, resolveEnemyOverlap, stepEnemyBody, dampVelocity, moveInDir, moveToward, pickPatrolPoint, scanLook, updateCrawlPitch, handleStagger, heightClose, GhoulAI, KNIGHT_MIN_RANGE, KNIGHT_MAX_RANGE, KNIGHT_AIM_TIME, KNIGHT_RELOAD, KNIGHT_SWORD_REACH, canShootCrossbow, KnightAI, FIEND_CHARGE_SPEED, FIEND_CHARGE_DUR, FIEND_ROAR_DUR, FIEND_STUN_DUR, FIEND_SWIPE_REACH, ENEMY_AIS };
