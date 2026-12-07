// src/game/botAI.js
// Autonomous Deathmatch AI Bot controller driving a Player via the abstract PlayerController interface.

import { PlayerController, createEmptyPlayerInput } from "./playerInput.js";

const BOT_CFG = Object.freeze({
	visionRange: 44,
	visionHalfAngleRad: 1.15, // ~66 degrees half-cone (~132 deg total FOV)
	visionHalfAngleCos: Math.cos(1.15),
	closeAwarenessDist: 5.0,
	fireRange: 30,
	meleeRange: 2.8,
	preferredMinDist: 5.5,
	preferredMaxDist: 13.5,
	yawTurnSpeed: 4.8,
	pitchTurnSpeed: 3.4,
	patrolTurnSpeed: 3.8,
	reactionDelayMin: 0.22,
	reactionDelayMax: 0.38,
	aimSpreadYawMax: 0.068,
	aimSpreadPitchMax: 0.048,
	fireAlignTol: 0.24,
	strafeSwitchMin: 0.75,
	strafeSwitchMax: 1.55,
	waypointReachDist: 2.8,
	whiskerDist: 3.6,
	sideFeelDist: 2.2,
	stuckCheckInterval: 0.75,
	stuckMinMove: 0.55,
	targetMemorySec: 1.8
});

function wrapAngleDiff(from, to) {
	let d = (to - from) % (Math.PI * 2);
	if (d > Math.PI) d -= Math.PI * 2;
	if (d < -Math.PI) d += Math.PI * 2;
	return d;
}

/**
 * Returns true if (targetX, targetZ) falls within the bot's forward vision cone and range.
 * In Satan's Angel, Player forward XZ is (-sin(yaw), -cos(yaw)).
 */
function isWithinVisionCone(botX, botZ, botYaw, targetX, targetZ, maxRange = BOT_CFG.visionRange, halfAngleCos = BOT_CFG.visionHalfAngleCos) {
	const dx = targetX - botX;
	const dz = targetZ - botZ;
	const dist = Math.hypot(dx, dz);
	if (dist > maxRange) return false;
	if (dist < 1e-4) return true;
	const fx = -Math.sin(botYaw);
	const fz = -Math.cos(botYaw);
	const dot = (dx * fx + dz * fz) / dist;
	return dot >= halfAngleCos;
}

function choosePatrolWaypoint(waypoints, pos, lastWaypoint, rng) {
	if (!Array.isArray(waypoints) || waypoints.length === 0) return null;
	const rand = () => (rng && typeof rng.float === "function" ? rng.float() : rng && typeof rng.next === "function" ? rng.next() : Math.random());
	if (waypoints.length === 1) return waypoints[0];
	const candidates = [];
	for (let i = 0; i < waypoints.length; i++) {
		const w = waypoints[i];
		if (w === lastWaypoint) continue;
		const d = Math.hypot(w.x - pos.x, w.z - pos.z);
		if (d >= 8) candidates.push(w);
	}
	const pool = candidates.length > 0 ? candidates : waypoints;
	return pool[Math.floor(rand() * pool.length)];
}

class BotController extends PlayerController {
	constructor(slot = 1, options = {}) {
		super("bot");
		this.slot = slot;
		this.cfg = { ...BOT_CFG, ...options };
		this.reset();
	}

	reset() {
		this.waypoint = null;
		this.waypointTimer = 0;
		this.targetId = -1;
		this.lastSeenPos = null;
		this.lostTargetT = 0;
		this.reactionT = 0;
		this.fireHoldT = 0;
		this.firePauseT = 0;
		this.strafeDir = (this.slot % 2 === 0) ? 1 : -1;
		this.strafeT = 0.9;
		this.spreadYaw = 0;
		this.spreadPitch = 0;
		this.spreadTimer = 0;
		this.alertT = 0;
		this.lastKnownHealth = 100;
		this.stuckTimer = 0;
		this.stuckAnchorX = 0;
		this.stuckAnchorZ = 0;
		this.stuckInit = false;
		this.avoidTurnDir = 0;
		this.avoidTurnT = 0;
	}

	_rand(ctx) {
		const rng = ctx?.rng;
		if (rng && typeof rng.float === "function") return rng.float();
		if (rng && typeof rng.next === "function") return rng.next();
		return Math.random();
	}

	_range(ctx, a, b) {
		return a + (b - a) * this._rand(ctx);
	}

	_acquireTarget(player, ctx) {
		const combatants = ctx?.players || [];
		const physics = ctx?.physics;
		const cfg = this.cfg;
		let best = null;
		let bestDist = Infinity;

		for (let i = 0; i < combatants.length; i++) {
			const other = combatants[i];
			if (!other || other === player || !other.alive) continue;
			const dx = other.x - player.x;
			const dz = other.z - player.z;
			const dy = (other.y + (other.isCrawling ? 0.55 : 1.15)) - player.eyeY;
			const dist = Math.hypot(dx, dy, dz);
			if (dist > cfg.visionRange) continue;

			const flatDist = Math.hypot(dx, dz);
			const inCone = isWithinVisionCone(
				player.x,
				player.z,
				player.yaw,
				other.x,
				other.z,
				cfg.visionRange,
				cfg.visionHalfAngleCos
			);
			const closeSense = flatDist <= cfg.closeAwarenessDist;
			const alerted = this.alertT > 0 || other.id === this.targetId;
			if (!inCone && !closeSense && !alerted) continue;

			const aimY = other.y + (other.isCrawling ? 0.55 : 1.15);
			const hasLos = physics && typeof physics.hasLOS === "function"
				? physics.hasLOS(player.x, player.eyeY, player.z, other.x, aimY, other.z)
				: true;
			if (!hasLos) continue;

			if (dist < bestDist) {
				bestDist = dist;
				best = other;
			}
		}
		return best;
	}

	_pickNeededPickup(player, ctx) {
		const pickups = ctx?.pickups;
		if (!Array.isArray(pickups) || pickups.length === 0) return null;
		const needShells = (player.shells || 0) <= 3;
		const needHealth = (player.health || 0) <= 55;
		if (!needShells && !needHealth) return null;
		const levelIndex = ctx?.levelIndex;
		let best = null;
		let bestD = 22;
		for (let i = 0; i < pickups.length; i++) {
			const pk = pickups[i];
			if (!pk || pk.taken) continue;
			if (levelIndex && pk.level && pk.level !== levelIndex) continue;
			if (pk.kind === "shells" && !needShells) continue;
			if (pk.kind === "health" && !needHealth) continue;
			if (pk.kind !== "shells" && pk.kind !== "health") continue;
			const d = Math.hypot(pk.x - player.x, pk.z - player.z);
			if (d < bestD && Math.abs((pk.y ?? player.y) - player.y) < 3.0) {
				bestD = d;
				best = pk;
			}
		}
		return best;
	}

	_rayDist(physics, ox, oy, oz, dx, dz, maxD) {
		if (!physics || typeof physics.raycast !== "function") return maxD;
		const hit = physics.raycast(ox, oy, oz, dx, 0, dz, maxD);
		return hit ? hit.t : maxD;
	}

	_isHazardAhead(level, x, z, dx, dz, dist = 1.6) {
		if (!level) return false;
		const px = x + dx * dist;
		const pz = z + dz * dist;
		if (typeof level.isPitAt === "function" && level.isPitAt(px, pz)) return true;
		if (typeof level.lavaSurfaceAt === "function" && level.lavaSurfaceAt(px, pz) !== null) return true;
		return false;
	}

	_steerAroundObstacles(player, desiredDirX, desiredDirZ, ctx) {
		const physics = ctx?.physics;
		const level = ctx?.level;
		const cfg = this.cfg;
		const oy = player.y + 0.9;
		const baseYaw = Math.atan2(-desiredDirX, -desiredDirZ);

		const fwdX = -Math.sin(baseYaw);
		const fwdZ = -Math.cos(baseYaw);
		const leftYaw = baseYaw + 0.56;
		const rightYaw = baseYaw - 0.56;
		const lx = -Math.sin(leftYaw), lz = -Math.cos(leftYaw);
		const rx = -Math.sin(rightYaw), rz = -Math.cos(rightYaw);

		const dCenter = this._rayDist(physics, player.x, oy, player.z, fwdX, fwdZ, cfg.whiskerDist);
		const dLeft = this._rayDist(physics, player.x, oy, player.z, lx, lz, cfg.whiskerDist);
		const dRight = this._rayDist(physics, player.x, oy, player.z, rx, rz, cfg.whiskerDist);
		const centerHazard = this._isHazardAhead(level, player.x, player.z, fwdX, fwdZ, 1.8);
		const leftHazard = this._isHazardAhead(level, player.x, player.z, lx, lz, 1.8);
		const rightHazard = this._isHazardAhead(level, player.x, player.z, rx, rz, 1.8);

		let steerYaw = baseYaw;
		if (centerHazard || dCenter < 2.2) {
			const leftScore = (leftHazard ? 0 : dLeft);
			const rightScore = (rightHazard ? 0 : dRight);
			const turnSign = leftScore >= rightScore ? 1 : -1;
			steerYaw = baseYaw + turnSign * 1.05;
		} else if (dLeft < 1.9 || leftHazard) {
			steerYaw = baseYaw - 0.52;
		} else if (dRight < 1.9 || rightHazard) {
			steerYaw = baseYaw + 0.52;
		}
		return steerYaw;
	}

	sampleInput(player, dt, ctx = {}) {
		const out = createEmptyPlayerInput();
		if (!player || !player.alive || dt <= 0) return out;
		if (ctx.state && ctx.state !== "playing") return out;

		const cfg = this.cfg;
		const physics = ctx.physics;
		const level = ctx.level;
		const nav = ctx.nav;

		// Detect recent damage so the bot reacts and looks around for its attacker
		if (player.health < this.lastKnownHealth - 0.5 || (player.hurtFlash || 0) > 0.12) {
			this.alertT = 2.4;
		}
		this.lastKnownHealth = player.health;
		if (this.alertT > 0) this.alertT = Math.max(0, this.alertT - dt);
		if (this.avoidTurnT > 0) this.avoidTurnT = Math.max(0, this.avoidTurnT - dt);
		if (this.firePauseT > 0) this.firePauseT = Math.max(0, this.firePauseT - dt);

		// Escape blood/acid pits using wings
		if (player.inBlood || player.inAcid) {
			out.fly = true;
			out.moveZ = 1;
		}

		// --- 1. Target Acquisition (Vision Cone + Range + LOS Raycast) ---
		const target = this._acquireTarget(player, ctx);
		if (target) {
			if (this.targetId !== target.id) {
				this.targetId = target.id;
				this.reactionT = this._range(ctx, cfg.reactionDelayMin, cfg.reactionDelayMax);
				this.strafeDir = this._rand(ctx) < 0.5 ? -1 : 1;
				this.strafeT = this._range(ctx, cfg.strafeSwitchMin, cfg.strafeSwitchMax);
			}
			this.lastSeenPos = { x: target.x, y: target.y, z: target.z };
			this.lostTargetT = cfg.targetMemorySec;
		} else {
			if (this.lostTargetT > 0) {
				this.lostTargetT = Math.max(0, this.lostTargetT - dt);
				if (this.lostTargetT <= 0) {
					this.targetId = -1;
					this.lastSeenPos = null;
				}
			} else {
				this.targetId = -1;
			}
		}

		// --- 2. Combat Behavior (Smooth Rotate + Strafe Dodge + Spread/Delay Fire) ---
		if (target) {
			if (this.reactionT > 0) this.reactionT = Math.max(0, this.reactionT - dt);

			// Refresh gentle aim-spread jitter periodically so bots aren't overly accurate
			this.spreadTimer -= dt;
			if (this.spreadTimer <= 0) {
				this.spreadTimer = this._range(ctx, 0.28, 0.55);
				this.spreadYaw = this._range(ctx, -cfg.aimSpreadYawMax, cfg.aimSpreadYawMax);
				this.spreadPitch = this._range(ctx, -cfg.aimSpreadPitchMax, cfg.aimSpreadPitchMax);
			}

			const dx = target.x - player.x;
			const dz = target.z - player.z;
			const flatDist = Math.hypot(dx, dz) || 1e-4;
			const targetAimY = target.y + (target.isCrawling ? 0.5 : 1.15);
			const dy = targetAimY - player.eyeY;

			const desiredYaw = Math.atan2(-dx, -dz) + this.spreadYaw;
			const desiredPitch = Math.max(-0.9, Math.min(0.9, Math.atan2(dy, flatDist) + this.spreadPitch));
			const yawErr = wrapAngleDiff(player.yaw, desiredYaw);
			const pitchErr = desiredPitch - player.pitch;
			const maxYawStep = cfg.yawTurnSpeed * dt;
			const maxPitchStep = cfg.pitchTurnSpeed * dt;
			out.lookYaw = Math.max(-maxYawStep, Math.min(maxYawStep, yawErr));
			out.lookPitch = Math.max(-maxPitchStep, Math.min(maxPitchStep, pitchErr));

			// Strafe dodging with side-wall & pit checks
			this.strafeT -= dt;
			const rightX = Math.cos(player.yaw);
			const rightZ = -Math.sin(player.yaw);
			const sx = rightX * this.strafeDir;
			const sz = rightZ * this.strafeDir;
			const sideClear = this._rayDist(physics, player.x, player.y + 0.9, player.z, sx, sz, cfg.sideFeelDist);
			const sideHazard = this._isHazardAhead(level, player.x, player.z, sx, sz, 1.5);
			if (this.strafeT <= 0 || sideClear < 1.35 || sideHazard) {
				this.strafeDir = -this.strafeDir;
				this.strafeT = this._range(ctx, cfg.strafeSwitchMin, cfg.strafeSwitchMax);
			}
			out.moveX = this.strafeDir * 0.88;

			// Forward/back spacing around ideal shotgun range (or close in if using sword)
			const canShoot = player.canUseShotgun && (player.shells || 0) > 0;
			if (!canShoot && player.canUseSword) {
				out.moveZ = 1;
			} else if (flatDist > cfg.preferredMaxDist) {
				out.moveZ = 0.85;
			} else if (flatDist < cfg.preferredMinDist) {
				const backClear = this._rayDist(physics, player.x, player.y + 0.9, player.z, Math.sin(player.yaw), Math.cos(player.yaw), 2.0);
				out.moveZ = backClear > 1.4 ? -0.6 : 0;
			} else {
				out.moveZ = 0.2;
			}

			// Fire after reaction delay once reasonably aligned
			const rawYawErr = Math.abs(wrapAngleDiff(player.yaw, Math.atan2(-dx, -dz)));
			if (this.reactionT <= 0) {
				if (flatDist <= cfg.meleeRange && player.canUseSword && rawYawErr < 0.55) {
					out.sword = true;
				}
				if (canShoot && flatDist <= cfg.fireRange && rawYawErr <= cfg.fireAlignTol && this.firePauseT <= 0) {
					out.fire = true;
					this.firePauseT = this._range(ctx, 0.16, 0.34);
				}
			}
			return out;
		}

		// --- 3. Navigation (Patrol Waypoints / Pickups + Obstacle Avoidance) ---
		if (!this.stuckInit) {
			this.stuckAnchorX = player.x;
			this.stuckAnchorZ = player.z;
			this.stuckInit = true;
		}
		this.stuckTimer += dt;
		if (this.stuckTimer >= cfg.stuckCheckInterval) {
			const moved = Math.hypot(player.x - this.stuckAnchorX, player.z - this.stuckAnchorZ);
			this.stuckAnchorX = player.x;
			this.stuckAnchorZ = player.z;
			this.stuckTimer = 0;
			if (moved < cfg.stuckMinMove) {
				this.avoidTurnDir = this._rand(ctx) < 0.5 ? 1 : -1;
				this.avoidTurnT = 0.55;
				this.waypoint = choosePatrolWaypoint(ctx.waypoints, player, this.waypoint, ctx.rng);
				this.waypointTimer = 0;
			}
		}

		// Choose goal: pursue recently lost enemy, grab nearby ammo/health, or patrol waypoints
		let goal = null;
		if (this.lastSeenPos && this.lostTargetT > 0) {
			if (Math.hypot(this.lastSeenPos.x - player.x, this.lastSeenPos.z - player.z) < 2.2) {
				this.lastSeenPos = null;
				this.lostTargetT = 0;
			} else {
				goal = this.lastSeenPos;
			}
		}
		if (!goal) {
			goal = this._pickNeededPickup(player, ctx);
		}
		if (!goal) {
			this.waypointTimer += dt;
			const wpDist = this.waypoint ? Math.hypot(this.waypoint.x - player.x, this.waypoint.z - player.z) : 0;
			if (!this.waypoint || wpDist <= cfg.waypointReachDist || this.waypointTimer > 14) {
				this.waypoint = choosePatrolWaypoint(ctx.waypoints, player, this.waypoint, ctx.rng);
				this.waypointTimer = 0;
			}
			goal = this.waypoint;
		}

		let steerYaw = player.yaw;
		if (this.avoidTurnT > 0) {
			steerYaw = player.yaw + this.avoidTurnDir * 1.4;
		} else if (goal) {
			let dirX = goal.x - player.x;
			let dirZ = goal.z - player.z;
			if (nav && typeof nav.steer === "function") {
				const s = nav.steer(player.x, player.z, goal.x, goal.z, player.radius, player.y);
				if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) {
					dirX = s.x;
					dirZ = s.z;
				}
			}
			const len = Math.hypot(dirX, dirZ);
			if (len > 1e-4) {
				steerYaw = this._steerAroundObstacles(player, dirX / len, dirZ / len, ctx);
			}
		} else if (this.alertT > 0) {
			// Spin to scan when alerted without a waypoint
			steerYaw = player.yaw + 2.2;
		}

		const yawErr = wrapAngleDiff(player.yaw, steerYaw);
		const maxTurn = cfg.patrolTurnSpeed * dt;
		out.lookYaw = Math.max(-maxTurn, Math.min(maxTurn, yawErr));
		// Gently re-center pitch to horizon while patrolling
		const pitchStep = cfg.pitchTurnSpeed * 0.6 * dt;
		out.lookPitch = Math.max(-pitchStep, Math.min(pitchStep, -player.pitch));

		// Move forward while turning smoothly; slow slightly on sharp corners
		out.moveZ = Math.abs(yawErr) > 1.25 ? 0.35 : 0.95;
		if (this.avoidTurnT > 0) {
			out.moveX = this.avoidTurnDir * 0.55;
		}

		return out;
	}
}

export { BOT_CFG, BotController, wrapAngleDiff, isWithinVisionCone, choosePatrolWaypoint };
