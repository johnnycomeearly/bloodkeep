// src/game/botAI.js
// Autonomous Deathmatch AI Bot controller driving a Player via the abstract PlayerController interface.

import { PlayerController, createEmptyPlayerInput } from "./playerInput.js";

const BOT_CFG = Object.freeze({
	visionRange: 42,
	visionHalfAngleRad: 1.12, // ~64 degrees half-cone (~128 deg total FOV)
	visionHalfAngleCos: Math.cos(1.12),
	closeAwarenessDist: 5.0,
	fireRange: 24,
	meleeRange: 2.8,
	preferredMinDist: 6.0,
	preferredMaxDist: 14.0,
	yawTurnSpeed: 3.1,
	pitchTurnSpeed: 2.2,
	patrolTurnSpeed: 3.6,
	reactionDelayMin: 0.36,
	reactionDelayMax: 0.62,
	aimSpreadYawMax: 0.165,
	aimSpreadPitchMax: 0.105,
	aimMoveSpreadBonus: 0.065,
	fireAlignTol: 0.28,
	firePauseMin: 0.52,
	firePauseMax: 0.92,
	strafeBurstMin: 0.45,
	strafeBurstMax: 0.85,
	strafeRestMin: 1.4,
	strafeRestMax: 2.8,
	strafeSpeed: 0.55,
	waypointReachDist: 2.8,
	whiskerDist: 3.6,
	sideFeelDist: 2.2,
	stuckCheckInterval: 0.85,
	stuckMinMove: 0.55,
	targetMemorySec: 1.8,
	// Throttled sensory/navigation intervals (staggered per bot slot for smooth 60 FPS)
	acquireInterval: 0.1,
	whiskerInterval: 0.085,
	navSteerInterval: 0.28,
	combatProbeInterval: 0.12,
	pickupScanInterval: 0.45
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
	// Sample a small random subset instead of allocating an array over all 1,400+ waypoints
	const maxSamples = Math.min(24, waypoints.length);
	let fallback = null;
	for (let s = 0; s < maxSamples; s++) {
		const w = waypoints[Math.floor(rand() * waypoints.length)];
		if (!w || w === lastWaypoint) continue;
		const d = Math.hypot(w.x - pos.x, w.z - pos.z);
		if (d >= 10 && d <= 85) return w;
		if (!fallback && d >= 8) fallback = w;
	}
	if (fallback) return fallback;
	for (let i = 0; i < waypoints.length; i++) {
		const w = waypoints[i];
		if (w && w !== lastWaypoint) return w;
	}
	return waypoints[0];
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
		this.cachedTarget = null;
		this.lastSeenPos = null;
		this.lostTargetT = 0;
		this.reactionT = 0;
		this.fireHoldT = 0;
		this.firePauseT = 0;
		this.strafeDir = 0;
		this.strafeT = 1.0;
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
		// Staggered sensory/navigation timers (always ready on very first sample for crisp unit tests)
		this._firstSample = true;
		const stagger = (this.slot % 4) * 0.025;
		this._acquireT = stagger;
		this._whiskerT = stagger;
		this._navSteerT = stagger;
		this._combatProbeT = stagger;
		this._pickupScanT = stagger;
		this._cachedSteerYaw = null;
		this._cachedNavDir = null;
		this._cachedPickup = null;
		this._cachedSideClear = 99;
		this._cachedSideHazard = false;
		this._cachedBackClear = 99;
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

	_rollAimSpread(ctx, flatDist, targetSpeed = 0) {
		const cfg = this.cfg;
		const distFactor = Math.min(1.35, 0.9 + flatDist / 38);
		const moveFactor = targetSpeed > 1.2 ? cfg.aimMoveSpreadBonus : 0;
		const maxYaw = cfg.aimSpreadYawMax * distFactor + moveFactor;
		const maxPitch = cfg.aimSpreadPitchMax * distFactor + moveFactor * 0.5;
		// Bias slightly away from dead-center zero so bots don't lock onto exact center mass
		const signY = this._rand(ctx) < 0.5 ? -1 : 1;
		const magY = (0.3 + 0.7 * this._rand(ctx)) * maxYaw;
		this.spreadYaw = signY * magY;
		this.spreadPitch = this._range(ctx, -maxPitch, maxPitch);
		this.spreadTimer = this._range(ctx, 0.24, 0.48);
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
		const forceNow = this._firstSample;
		this._firstSample = false;

		// Detect recent damage so the bot reacts and looks around for its attacker
		if (player.health < this.lastKnownHealth - 0.5 || (player.hurtFlash || 0) > 0.12) {
			this.alertT = 2.4;
			this._acquireT = 0; // re-check threats immediately when hit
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

		// --- 1. Target Acquisition (Throttled Vision Cone + Range + LOS Raycast) ---
		this._acquireT -= dt;
		if (forceNow || this._acquireT <= 0 || (this.cachedTarget && !this.cachedTarget.alive)) {
			this._acquireT = cfg.acquireInterval;
			this.cachedTarget = this._acquireTarget(player, ctx);
		}
		const target = this.cachedTarget && this.cachedTarget.alive ? this.cachedTarget : null;
		if (target) {
			if (this.targetId !== target.id) {
				this.targetId = target.id;
				this.reactionT = this._range(ctx, cfg.reactionDelayMin, cfg.reactionDelayMax);
				this.strafeDir = 0;
				this.strafeT = this._range(ctx, 0.7, 1.5);
				this.spreadTimer = 0;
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

			const dx = target.x - player.x;
			const dz = target.z - player.z;
			const flatDist = Math.hypot(dx, dz) || 1e-4;
			const targetSpeed = Math.hypot(target.vx || 0, target.vz || 0);
			const targetAimY = target.y + (target.isCrawling ? 0.5 : 1.15);
			const dy = targetAimY - player.eyeY;

			// Refresh aim-spread jitter periodically (and after shots) so bots feel human, not aimbots
			this.spreadTimer -= dt;
			if (this.spreadTimer <= 0) {
				this._rollAimSpread(ctx, flatDist, targetSpeed);
			}

			const desiredYaw = Math.atan2(-dx, -dz) + this.spreadYaw;
			const desiredPitch = Math.max(-0.9, Math.min(0.9, Math.atan2(dy, flatDist) + this.spreadPitch));
			const yawErr = wrapAngleDiff(player.yaw, desiredYaw);
			const pitchErr = desiredPitch - player.pitch;
			const maxYawStep = cfg.yawTurnSpeed * dt;
			const maxPitchStep = cfg.pitchTurnSpeed * dt;
			out.lookYaw = Math.max(-maxYawStep, Math.min(maxYawStep, yawErr));
			out.lookPitch = Math.max(-maxPitchStep, Math.min(maxPitchStep, pitchErr));

			// Occasional brief strafe bursts with longer calm windows (avoid constant crab-walking)
			this.strafeT -= dt;
			this._combatProbeT -= dt;
			if (forceNow || this._combatProbeT <= 0) {
				this._combatProbeT = cfg.combatProbeInterval;
				if (this.strafeDir !== 0) {
					const rightX = Math.cos(player.yaw);
					const rightZ = -Math.sin(player.yaw);
					const sx = rightX * this.strafeDir;
					const sz = rightZ * this.strafeDir;
					this._cachedSideClear = this._rayDist(physics, player.x, player.y + 0.9, player.z, sx, sz, cfg.sideFeelDist);
					this._cachedSideHazard = this._isHazardAhead(level, player.x, player.z, sx, sz, 1.5);
				} else {
					this._cachedSideClear = 99;
					this._cachedSideHazard = false;
				}
				if (flatDist < cfg.preferredMinDist) {
					this._cachedBackClear = this._rayDist(physics, player.x, player.y + 0.9, player.z, Math.sin(player.yaw), Math.cos(player.yaw), 2.0);
				} else {
					this._cachedBackClear = 99;
				}
			}
			if (this.strafeDir !== 0 && (this._cachedSideClear < 1.35 || this._cachedSideHazard)) {
				this.strafeDir = 0;
				this.strafeT = this._range(ctx, cfg.strafeRestMin, cfg.strafeRestMax);
				this._combatProbeT = 0;
			} else if (this.strafeT <= 0) {
				if (this.strafeDir !== 0) {
					this.strafeDir = 0;
					this.strafeT = this._range(ctx, cfg.strafeRestMin, cfg.strafeRestMax);
				} else {
					this.strafeDir = this._rand(ctx) < 0.5 ? -1 : 1;
					this.strafeT = this._range(ctx, cfg.strafeBurstMin, cfg.strafeBurstMax);
					this._combatProbeT = 0;
				}
			}
			out.moveX = this.strafeDir * cfg.strafeSpeed;

			// Forward/back spacing around ideal shotgun range (or close in if using sword)
			const canShoot = player.canUseShotgun && (player.shells || 0) > 0;
			if (!canShoot && player.canUseSword) {
				out.moveZ = 1;
			} else if (flatDist > cfg.preferredMaxDist) {
				out.moveZ = 0.85;
			} else if (flatDist < cfg.preferredMinDist) {
				out.moveZ = this._cachedBackClear > 1.4 ? -0.6 : 0;
			} else {
				out.moveZ = 0.2;
			}

			// Fire after reaction delay once reasonably aligned, then re-jitter aim spread
			const rawYawErr = Math.abs(wrapAngleDiff(player.yaw, Math.atan2(-dx, -dz)));
			if (this.reactionT <= 0) {
				if (flatDist <= cfg.meleeRange && player.canUseSword && rawYawErr < 0.55) {
					out.sword = true;
				}
				if (canShoot && flatDist <= cfg.fireRange && rawYawErr <= cfg.fireAlignTol && this.firePauseT <= 0) {
					out.fire = true;
					this.firePauseT = this._range(ctx, cfg.firePauseMin, cfg.firePauseMax);
					this._rollAimSpread(ctx, flatDist, targetSpeed);
				}
			}
			return out;
		}

		// --- 3. Navigation (Patrol Waypoints / Pickups + Throttled Obstacle Avoidance) ---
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
				this._navSteerT = 0;
				this._whiskerT = 0;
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
			this._pickupScanT -= dt;
			if (forceNow || this._pickupScanT <= 0 || (this._cachedPickup && this._cachedPickup.taken)) {
				this._pickupScanT = cfg.pickupScanInterval;
				this._cachedPickup = this._pickNeededPickup(player, ctx);
			}
			goal = this._cachedPickup;
		}
		if (!goal) {
			this.waypointTimer += dt;
			const wpDist = this.waypoint ? Math.hypot(this.waypoint.x - player.x, this.waypoint.z - player.z) : 0;
			if (!this.waypoint || wpDist <= cfg.waypointReachDist || this.waypointTimer > 14) {
				this.waypoint = choosePatrolWaypoint(ctx.waypoints, player, this.waypoint, ctx.rng);
				this.waypointTimer = 0;
				this._navSteerT = 0;
				this._whiskerT = 0;
			}
			goal = this.waypoint;
		}

		let steerYaw = player.yaw;
		if (this.avoidTurnT > 0) {
			steerYaw = player.yaw + this.avoidTurnDir * 1.4;
		} else if (goal) {
			this._navSteerT -= dt;
			if (forceNow || this._navSteerT <= 0 || !this._cachedNavDir) {
				this._navSteerT = cfg.navSteerInterval;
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
				this._cachedNavDir = len > 1e-4 ? { x: dirX / len, z: dirZ / len } : null;
			}
			this._whiskerT -= dt;
			if (this._cachedNavDir) {
				if (forceNow || this._whiskerT <= 0 || this._cachedSteerYaw === null) {
					this._whiskerT = cfg.whiskerInterval;
					this._cachedSteerYaw = this._steerAroundObstacles(player, this._cachedNavDir.x, this._cachedNavDir.z, ctx);
				}
				steerYaw = this._cachedSteerYaw;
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
