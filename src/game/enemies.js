import { countArms, countLegs, enemySpeed } from "./damage.js";
import { ENEMY_SCALE, FLYERS } from "./constants.js";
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
	const senseRange = e.type === "ghoul" && !e.alert ? 6.5 : 54;
	// archers watch up and down the tower
	if (p.alive && dist < senseRange && Math.abs(dy) < (e.type === "archer" ? 30 : 16)) {
		const fwd = forwardXZ(e.yaw);
		if (((dx * fwd[0] + dz * fwd[1]) / (dist || 1) > (e.alert ? -.35 : .15) || dist < 5.5) && ctx.physics.hasLOS(e.x, e.y + 1.45, e.z, p.x, p.eyeY, p.z)) sees = true;
	}
	e.seesPlayer = sees;
	if (sees) {
		if (!e.alert) {
			e.alert = true;
			ctx.bus.emit("enemy:alert", e);
		}
		e.lastKnown = {
			x: p.x,
			z: p.z
		};
		e.lostT = 0;
	} else if (e.alert) e.lostT = (e.lostT || 0) + dt;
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
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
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
	sasquatch: { lurk: 3, flank: 2 },
	husk: { flank: 3, lurk: 2, cover: 1 },
	brute: { lurk: 3, flank: 2 },
	crawler: { flank: 4, lurk: 2 }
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
/** The one entry point the world calls each frame for every living, free enemy. */
function runEnemyAI(e, ctx, dt) {
	if (e.slumped) {
		e.slumpT = (e.slumpT || 0) + dt;
		const k = Math.min(1, e.slumpT / .7);
		e.slumpDrop = (e.slumpMax || .34) * k * k * (3 - 2 * k);
		e.attackKind = null;
		e.charging = false;
		e.windup = 0;
		e.throwArm = null;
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
	if (runThrow(e, ctx, dt)) return;
	if (!runTactics(e, ctx, dt)) e.ai.update(e, ctx, dt);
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
			const flyingState = !legless && (e.state === "fly" || e.state === "dive");
			if (legless && e.state === "dive") setState(e, "fly");
			// Not flying (idle, clawing, staggered): gravity pulls it down.
			if (!flyingState && (e.leapY ?? 0) > 0) {
				e.leapVy = (e.leapVy ?? 0) - 24 * dt;
				e.leapY = Math.max(0, (e.leapY ?? 0) + e.leapVy * dt);
			}
			if (e.state !== "dive" && handleStagger(e, ctx, dt)) return;
			switch (e.state) {
				case "idle":
					e.attackKind = null;
					if (e.alert) return setState(e, "fly");
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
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
		const flyingState = !legless && (e.state === "fly" || e.state === "swoop" || e.state === "screech");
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
				if (e.alert) return setState(e, "fly");
				dampVelocity(e, dt);
				stepEnemyBody(e, ctx, dt);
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

// ===== hell =====
// Flesh husk + three-armed brute: shamble, lunge and claw like the ghoul. Crawler: runs on all fours, pounces and bites like the wolf.
ENEMY_AIS.husk = ENEMY_AIS.ghoul;
ENEMY_AIS.brute = ENEMY_AIS.ghoul;
ENEMY_AIS.crawler = ENEMY_AIS.wolf;
// ===== the Golden Clouds =====
// Angel: flies, circles and swoops down on the player like the gargoyle (its sword strike is the swoop).
ENEMY_AIS.angel = ENEMY_AIS.gargoyle;
// Cherub: flits about like the owl, and shoots arrows from its little bow when it has a clear shot.
var CHERUB_ARROW_SPEED = 26;
ENEMY_AIS.cherub = {
	base: ENEMY_AIS.owl.base,
	init(e, ctx) {
		ENEMY_AIS.owl.init(e, ctx);
		e.shootCool = ctx.rng.range(1.5, 3);
	},
	update(e, ctx, dt) {
		ENEMY_AIS.owl.update(e, ctx, dt);
		if (!e.alive || e.flung || e.harpooned || e.stunned) return;
		e.shootCool = (e.shootCool ?? 2) - dt;
		const p = ctx.player;
		if (!p.alive || !e.seesPlayer || e.shootCool > 0 || countArms(e) === 0) return;
		const by = e.y + (e.leapY || 0) + 1.05 * ENEMY_SCALE.cherub.scale;
		const dx = p.x - e.x, dy = p.eyeY - .35 - by, dz = p.z - e.z;
		const d = Math.hypot(dx, dy, dz);
		if (d < 5 || d > 26 || !ctx.physics.hasLOS(e.x, by, e.z, p.x, p.eyeY - .2, p.z)) return;
		e.shootCool = ctx.rng.range(2.4, 3.8);
		e.yaw = Math.atan2(-dx, -dz);
		ctx.bus.emit("enemy:attack", { enemy: e, kind: "shoot" });
		ctx.world.spawnProjectile("arrow", e.x, by, e.z, dx / d * CHERUB_ARROW_SPEED, dy / d * CHERUB_ARROW_SPEED, dz / d * CHERUB_ARROW_SPEED, 7, e);
	}
};
// ===== SATAN: the final boss in his pit =====
// Waits on his side of the pit until the player comes in, then roars and stalks them. Three attacks, picked by distance:
// claw swipe (close), stomp (ground shockwave), and a fan of homing fireballs (far). Under half health he gets angrier:
// shorter waits, more fireballs, and a ring of fire after each stomp. He is never stunned or pulled by the harpoon.
var SATAN_REACH = 7;
ENEMY_AIS.satan = {
	base: "dormant",
	init(e, ctx) {
		e.cool = 1.5;
		e.fireCool = 3;
		e.stagger = 0;
		setState(e, "dormant");
	},
	update(e, ctx, dt) {
		updateSenses(e, ctx, dt);
		e.stateT += dt;
		e.cool = (e.cool ?? 0) - dt;
		e.fireCool = (e.fireCool ?? 0) - dt;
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
				if (!player.alive) {
					dampVelocity(e, dt);
					stepEnemyBody(e, ctx, dt);
					return;
				}
				const reachable = Math.abs(player.y - e.y) < 4.5;
				if (e.cool <= 0) {
					if (dist < SATAN_REACH && reachable && countArms(e) > 0) return begin("swipe", "swipe");
					if (dist < 12 && reachable && countLegs(e) > 0) return begin("slam", "stomp");
					if (e.fireCool <= 0 && dist > 9 && e.seesPlayer) return begin("cast", "fire");
				}
				if (e.fireCool <= 0 && e.cool <= 0 && e.seesPlayer && !reachable) return begin("cast", "fire");
				moveToward(e, ctx, player.x, player.z, enemySpeed(e) * (rage ? 1.25 : 1), dt, { stopDist: 4.2, turnRate: 2.4 });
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
					const sc = ENEMY_SCALE.satan.scale;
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
