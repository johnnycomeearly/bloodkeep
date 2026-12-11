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
	alertDuration: 2.4,
	moveSpeedScale: 1.0,
	advanceSpeed: 0.85,
	// Throttled sensory/navigation intervals (staggered per bot slot for smooth 60 FPS)
	acquireInterval: 0.1,
	whiskerInterval: 0.085,
	navSteerInterval: 0.28,
	combatProbeInterval: 0.12,
	pickupScanInterval: 0.45,
	// Autonomous wing flight routines
	flyMinStartEnergy: 48,
	flyReserveEnergy: 18,
	flyMinHeadroom: 4.2,
	flyMaxHeight: 6.2,
	flyCooldownMin: 2.4,
	flyCooldownMax: 4.8,
	flyDurationMin: 1.8,
	flyDurationMax: 3.4,
	flyDecisionInterval: 0.55,
	flyCombatProb: 0.48,
	flyPatrolProb: 0.38,
	flyEvadeProb: 0.55
});

const BOT_DIFFICULTIES = Object.freeze([
	Object.freeze({
		id: "easy",
		label: "Easy",
		shortLabel: "EASY",
		desc: "Relaxed aim, slower reactions, and generous pauses between shots"
	}),
	Object.freeze({
		id: "mild",
		label: "Mild",
		shortLabel: "MILD",
		desc: "Balanced skirmishers with fair reaction speed and moderate spread"
	}),
	Object.freeze({
		id: "extra_angry",
		label: "Extra Angry",
		shortLabel: "EXTRA ANGRY",
		desc: "Relentless hunters with fast snaps, tight aim, and aggressive pressure"
	})
]);

const BOT_DIFFICULTY_PRESETS = Object.freeze({
	easy: Object.freeze({
		visionRange: 30,
		visionHalfAngleRad: 0.92,
		visionHalfAngleCos: Math.cos(0.92),
		closeAwarenessDist: 3.5,
		fireRange: 19,
		preferredMinDist: 7.5,
		preferredMaxDist: 16.5,
		yawTurnSpeed: 2.0,
		pitchTurnSpeed: 1.6,
		patrolTurnSpeed: 2.8,
		reactionDelayMin: 0.68,
		reactionDelayMax: 1.1,
		aimSpreadYawMax: 0.28,
		aimSpreadPitchMax: 0.17,
		aimMoveSpreadBonus: 0.1,
		fireAlignTol: 0.34,
		firePauseMin: 1.05,
		firePauseMax: 1.65,
		strafeBurstMin: 0.25,
		strafeBurstMax: 0.48,
		strafeRestMin: 2.6,
		strafeRestMax: 4.5,
		strafeSpeed: 0.32,
		targetMemorySec: 1.1,
		alertDuration: 1.5,
		moveSpeedScale: 0.84,
		advanceSpeed: 0.72,
		acquireInterval: 0.14,
		flyMinStartEnergy: 62,
		flyReserveEnergy: 24,
		flyMaxHeight: 4.2,
		flyCooldownMin: 4.8,
		flyCooldownMax: 8.2,
		flyDurationMin: 1.2,
		flyDurationMax: 2.3,
		flyCombatProb: 0.24,
		flyPatrolProb: 0.2,
		flyEvadeProb: 0.25
	}),
	mild: Object.freeze({}),
	extra_angry: Object.freeze({
		visionRange: 56,
		visionHalfAngleRad: 1.38,
		visionHalfAngleCos: Math.cos(1.38),
		closeAwarenessDist: 9.0,
		fireRange: 31,
		preferredMinDist: 4.2,
		preferredMaxDist: 10.5,
		yawTurnSpeed: 5.8,
		pitchTurnSpeed: 4.2,
		patrolTurnSpeed: 4.9,
		reactionDelayMin: 0.12,
		reactionDelayMax: 0.24,
		aimSpreadYawMax: 0.068,
		aimSpreadPitchMax: 0.045,
		aimMoveSpreadBonus: 0.028,
		fireAlignTol: 0.2,
		firePauseMin: 0.18,
		firePauseMax: 0.36,
		strafeBurstMin: 0.55,
		strafeBurstMax: 1.0,
		strafeRestMin: 0.9,
		strafeRestMax: 1.8,
		strafeSpeed: 0.72,
		targetMemorySec: 3.4,
		alertDuration: 4.2,
		moveSpeedScale: 1.0,
		advanceSpeed: 1.0,
		acquireInterval: 0.06,
		flyMinStartEnergy: 34,
		flyReserveEnergy: 14,
		flyMaxHeight: 8.2,
		flyCooldownMin: 1.2,
		flyCooldownMax: 2.6,
		flyDurationMin: 2.2,
		flyDurationMax: 4.2,
		flyCombatProb: 0.78,
		flyPatrolProb: 0.58,
		flyEvadeProb: 0.85
	})
});

function sanitizeBotDifficulty(val) {
	if (typeof val !== "string") return "mild";
	const norm = val.trim().toLowerCase().replace(/[\s-]+/g, "_");
	if (norm === "easy" || norm === "mild" || norm === "extra_angry") return norm;
	return "mild";
}

function getBotDifficultyConfig(difficulty = "mild") {
	const id = sanitizeBotDifficulty(difficulty);
	return { ...BOT_CFG, ...(BOT_DIFFICULTY_PRESETS[id] || {}) };
}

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
		this.difficulty = sanitizeBotDifficulty(options?.difficulty);
		this.cfg = { ...getBotDifficultyConfig(this.difficulty), ...options };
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
		// Autonomous wing flight state
		this.flyMode = "none";
		this.flyTimer = 0;
		this.flyCooldownT = 0.5 + (this.slot % 4) * 0.35;
		this.flyTargetY = 0;
		this._flyDecisionT = 0.25 + (this.slot % 4) * 0.12;
		this._flyPulseOn = false;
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

	_getFlightSpace(player, level) {
		const cfg = this.cfg;
		const floorY = level && typeof level.floorAtForY === "function"
			? level.floorAtForY(player.x, player.z, player.y, 1.0)
			: level && typeof level.floorAt === "function"
				? level.floorAt(player.x, player.z)
				: 0;
		const ceilRaw = level && typeof level.ceilAtForY === "function"
			? level.ceilAtForY(player.x, player.z, player.y)
			: level && typeof level.ceilAt === "function"
				? level.ceilAt(player.x, player.z)
				: 8;
		const outdoor = !!(level && (
			(typeof level.isOutdoorAt === "function" && level.isOutdoorAt(player.x, player.z)) ||
			(typeof level.isSkyOpenAt === "function" && level.isSkyOpenAt(player.x, player.z))
		));
		const ceilY = Number.isFinite(ceilRaw) ? ceilRaw : floorY + 26;
		const headroom = ceilY - floorY;
		const maxRelH = outdoor ? cfg.flyMaxHeight + 2.4 : cfg.flyMaxHeight;
		const safeMaxY = Math.min(ceilY - 2.25, floorY + maxRelH);
		const inPit = !!(level && typeof level.isPitAt === "function" && level.isPitAt(player.x, player.z));
		const lavaY = level && typeof level.lavaSurfaceAt === "function" ? level.lavaSurfaceAt(player.x, player.z) : null;
		return { floorY, ceilY, headroom, outdoor, safeMaxY, inPit, lavaY };
	}

	_canFly(player, emergency = false) {
		if (!player || !player.alive || player.isCrawling || player.wingExhausted) return false;
		const energy = typeof player.wingEnergy === "number" ? player.wingEnergy : 100;
		if (emergency) return energy > 0;
		const active = this.flyMode !== "none" || !!player.wingFlying;
		if (active) return energy > this.cfg.flyReserveEnergy;
		return energy >= this.cfg.flyMinStartEnergy;
	}

	_startFlight(mode, duration, targetY, space) {
		this.flyMode = mode;
		this.flyTimer = Math.max(0.4, duration);
		const minY = space.floorY + 1.4;
		this.flyTargetY = Math.max(minY, Math.min(space.safeMaxY, targetY));
		this._flyPulseOn = true;
	}

	_updateFlightRoutine(player, dt, ctx, opts = {}) {
		const cfg = this.cfg;
		const space = this._getFlightSpace(player, ctx?.level);
		if (this.flyCooldownT > 0) this.flyCooldownT = Math.max(0, this.flyCooldownT - dt);
		this._flyDecisionT -= dt;

		// 1. Emergency hazard escape (blood, acid, lava, or falling into a pit)
		const nearLava = space.lavaY !== null && player.y <= space.lavaY + 2.4;
		const overPit = space.inPit && !player.onGround && player.y < space.floorY + 3.5;
		if (player.inBlood || player.inAcid || nearLava || overPit) {
			if (this._canFly(player, true)) {
				const escapeY = Math.max(space.floorY + 3.2, (space.lavaY ?? space.floorY) + 3.6);
				this._startFlight("escape", 0.9, escapeY, space);
				return true;
			}
			this.flyMode = "none";
			this._flyPulseOn = false;
			return false;
		}

		// 2. Maintain or finish active flight routine
		if (this.flyMode !== "none") {
			this.flyTimer -= dt;
			const lowSpace = this.flyMode !== "escape" && space.headroom < cfg.flyMinHeadroom - 0.5;
			if (!this._canFly(player, this.flyMode === "escape") || lowSpace || this.flyTimer <= 0) {
				const wasEscape = this.flyMode === "escape";
				this.flyMode = "none";
				this._flyPulseOn = false;
				this.flyCooldownT = wasEscape
					? Math.min(1.0, cfg.flyCooldownMin * 0.4)
					: this._range(ctx, cfg.flyCooldownMin, cfg.flyCooldownMax);
			} else if (this.flyMode === "combat" && opts.target) {
				const desiredH = Math.max(space.floorY + 2.2, opts.target.y + 1.4);
				this.flyTargetY = Math.max(space.floorY + 1.4, Math.min(space.safeMaxY, desiredH));
			} else if (this.flyMode === "climb" && opts.goal && typeof opts.goal.y === "number") {
				const desiredH = Math.max(space.floorY + 1.6, opts.goal.y + 1.2);
				this.flyTargetY = Math.max(space.floorY + 1.4, Math.min(space.safeMaxY, desiredH));
				if (player.y >= opts.goal.y + 0.45 && this.flyTimer < 0.6) {
					this.flyTimer = Math.min(this.flyTimer, 0.25);
				}
			}
		}

		// 3. Trigger new voluntary flight routines when headroom & wing energy allow
		const canVoluntary = this.flyMode === "none" && space.headroom >= cfg.flyMinHeadroom && this._canFly(player, false);
		if (canVoluntary) {
			const maxHoverY = Math.max(space.floorY + 1.8, Math.min(space.safeMaxY, space.floorY + cfg.flyMaxHeight));
			const minHoverY = Math.min(maxHoverY, space.floorY + 2.2);

			if (opts.target) {
				const tgt = opts.target;
				const tgtAirborne = (!tgt.onGround && tgt.y > space.floorY + 1.3) || !!tgt.wingFlying || tgt.y > player.y + 1.5;
				if (tgtAirborne && this.flyCooldownT <= 0.6) {
					const dur = this._range(ctx, cfg.flyDurationMin, cfg.flyDurationMax);
					const tgtY = Math.max(minHoverY, tgt.y + this._range(ctx, 0.8, 2.0));
					this._startFlight("combat", dur, tgtY, space);
				} else if (opts.hurtNow && this.flyCooldownT <= 0.4 && this._rand(ctx) < cfg.flyEvadeProb) {
					const dur = this._range(ctx, cfg.flyDurationMin * 0.85, cfg.flyDurationMax * 0.9);
					const tgtY = this._range(ctx, minHoverY, maxHoverY);
					this._startFlight("combat", dur, tgtY, space);
				} else if (this._flyDecisionT <= 0 && this.flyCooldownT <= 0) {
					this._flyDecisionT = cfg.flyDecisionInterval;
					const prob = Math.min(0.92, cfg.flyCombatProb + (space.outdoor ? 0.14 : 0));
					if (this._rand(ctx) < prob) {
						const dur = this._range(ctx, cfg.flyDurationMin, cfg.flyDurationMax);
						const tgtY = this._range(ctx, minHoverY, maxHoverY);
						this._startFlight("combat", dur, tgtY, space);
					}
				}
			} else {
				if (opts.hazardAhead) {
					const dur = this._range(ctx, 1.3, 2.2);
					this._startFlight("gap", dur, Math.min(maxHoverY, space.floorY + 3.2), space);
				} else if (opts.stuckHop) {
					const dur = this._range(ctx, 1.1, 1.8);
					this._startFlight("patrol", dur, Math.min(maxHoverY, space.floorY + 2.8), space);
				} else if (opts.goal && typeof opts.goal.y === "number" && opts.goal.y > player.y + 1.35) {
					const dur = this._range(ctx, 1.6, 3.0);
					this._startFlight("climb", dur, opts.goal.y + 1.25, space);
				} else if (this._flyDecisionT <= 0 && this.flyCooldownT <= 0 && opts.goal) {
					this._flyDecisionT = cfg.flyDecisionInterval;
					const goalDist = Math.hypot(opts.goal.x - player.x, opts.goal.z - player.z);
					const prob = Math.min(0.88, cfg.flyPatrolProb + (space.outdoor ? 0.2 : 0));
					if (goalDist > 7 && this._rand(ctx) < prob) {
						const dur = this._range(ctx, cfg.flyDurationMin, cfg.flyDurationMax);
						const tgtY = this._range(ctx, minHoverY, maxHoverY);
						this._startFlight("patrol", dur, tgtY, space);
					}
				}
			}
		} else if (this._flyDecisionT <= 0) {
			this._flyDecisionT = cfg.flyDecisionInterval;
		}

		// 4. Smooth altitude hysteresis controller so bots hover/swoop without scraping ceilings
		if (this.flyMode === "none") {
			this._flyPulseOn = false;
			return false;
		}
		const clampedTargetY = Math.max(space.floorY + 1.35, Math.min(space.safeMaxY, this.flyTargetY));
		if (player.y >= space.safeMaxY - 0.15) {
			this._flyPulseOn = false;
			return false;
		}
		if (this.flyMode === "escape" && player.y < clampedTargetY) {
			this._flyPulseOn = true;
			return true;
		}
		const predY = player.y + (player.vy || 0) * 0.15;
		if (predY < clampedTargetY - 0.35 || ((player.vy || 0) < -3.4 && player.y < clampedTargetY + 0.5)) {
			this._flyPulseOn = true;
		} else if (predY > clampedTargetY + 0.45) {
			this._flyPulseOn = false;
		}
		return this._flyPulseOn;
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

	_steerAroundObstacles(player, desiredDirX, desiredDirZ, ctx, ignoreFloorHazards = false) {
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
		const centerHazard = !ignoreFloorHazards && this._isHazardAhead(level, player.x, player.z, fwdX, fwdZ, 1.8);
		const leftHazard = !ignoreFloorHazards && this._isHazardAhead(level, player.x, player.z, lx, lz, 1.8);
		const rightHazard = !ignoreFloorHazards && this._isHazardAhead(level, player.x, player.z, rx, rz, 1.8);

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
		const hurtNow = player.health < this.lastKnownHealth - 0.5 || (player.hurtFlash || 0) > 0.12;
		if (hurtNow) {
			this.alertT = cfg.alertDuration ?? 2.4;
			this._acquireT = 0; // re-check threats immediately when hit
		}
		this.lastKnownHealth = player.health;
		if (this.alertT > 0) this.alertT = Math.max(0, this.alertT - dt);
		if (this.avoidTurnT > 0) this.avoidTurnT = Math.max(0, this.avoidTurnT - dt);
		if (this.firePauseT > 0) this.firePauseT = Math.max(0, this.firePauseT - dt);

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

		// --- 2. Combat Behavior (Smooth Rotate + Strafe Dodge + Aerial Swoops + Spread/Delay Fire) ---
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
			const desiredPitch = Math.max(-1.15, Math.min(1.15, Math.atan2(dy, flatDist) + this.spreadPitch));
			const yawErr = wrapAngleDiff(player.yaw, desiredYaw);
			const pitchErr = desiredPitch - player.pitch;
			const maxYawStep = cfg.yawTurnSpeed * dt;
			const maxPitchStep = cfg.pitchTurnSpeed * dt;
			out.lookYaw = Math.max(-maxYawStep, Math.min(maxYawStep, yawErr));
			out.lookPitch = Math.max(-maxPitchStep, Math.min(maxPitchStep, pitchErr));

			// Run autonomous combat flight routine (aerial swoops, evasive liftoffs, matching airborne targets, hazard escape)
			out.fly = this._updateFlightRoutine(player, dt, ctx, { target, flatDist, hurtNow });
			const airborneNow = this.flyMode !== "none" || !!player.wingFlying || !player.onGround;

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
					this._cachedSideHazard = !airborneNow && this._isHazardAhead(level, player.x, player.z, sx, sz, 1.5);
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
			const moveScale = cfg.moveSpeedScale ?? 1.0;
			if (this.flyMode === "escape") {
				out.moveZ = 1;
			} else if (!canShoot && player.canUseSword) {
				out.moveZ = moveScale;
			} else if (flatDist > cfg.preferredMaxDist) {
				out.moveZ = (cfg.advanceSpeed ?? 0.85) * moveScale;
			} else if (flatDist < cfg.preferredMinDist) {
				out.moveZ = this._cachedBackClear > 1.4 ? -0.6 * moveScale : 0;
			} else {
				out.moveZ = 0.2 * moveScale;
			}

			// Fire after reaction delay once reasonably aligned, then re-jitter aim spread
			const rawYawErr = Math.abs(wrapAngleDiff(player.yaw, Math.atan2(-dx, -dz)));
			if (this.reactionT <= 0) {
				if (flatDist <= cfg.meleeRange && Math.abs(dy) < 2.2 && player.canUseSword && rawYawErr < 0.55) {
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

		// --- 3. Navigation (Patrol Waypoints / Pickups + Aerial Traversal + Throttled Obstacle Avoidance) ---
		if (!this.stuckInit) {
			this.stuckAnchorX = player.x;
			this.stuckAnchorZ = player.z;
			this.stuckInit = true;
		}
		let stuckHop = false;
		this.stuckTimer += dt;
		if (this.stuckTimer >= cfg.stuckCheckInterval) {
			const moved = Math.hypot(player.x - this.stuckAnchorX, player.z - this.stuckAnchorZ);
			this.stuckAnchorX = player.x;
			this.stuckAnchorZ = player.z;
			this.stuckTimer = 0;
			if (moved < cfg.stuckMinMove) {
				stuckHop = true;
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

		const fwdX = -Math.sin(player.yaw);
		const fwdZ = -Math.cos(player.yaw);
		const hazardAhead = this._isHazardAhead(level, player.x, player.z, fwdX, fwdZ, 2.2);

		// Run autonomous patrol/traversal flight routine (escape, gap crossing, ledge climb, aerial patrol, stuck hop)
		out.fly = this._updateFlightRoutine(player, dt, ctx, { goal, hurtNow, hazardAhead, stuckHop });
		const flyingOverGround = this.flyMode === "gap" || this.flyMode === "escape" || this.flyMode === "patrol" || this.flyMode === "climb" || !!player.wingFlying;

		let steerYaw = player.yaw;
		if (this.avoidTurnT > 0 && this.flyMode === "none") {
			steerYaw = player.yaw + this.avoidTurnDir * 1.4;
		} else if (goal) {
			this._navSteerT -= dt;
			if (forceNow || this._navSteerT <= 0 || !this._cachedNavDir) {
				this._navSteerT = cfg.navSteerInterval;
				let dirX = goal.x - player.x;
				let dirZ = goal.z - player.z;
				if (!flyingOverGround && nav && typeof nav.steer === "function") {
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
					this._cachedSteerYaw = this._steerAroundObstacles(player, this._cachedNavDir.x, this._cachedNavDir.z, ctx, flyingOverGround);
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
		// Gently re-center pitch to horizon while patrolling (slight downward scan when flying high)
		const targetPitch = this.flyMode !== "none" ? -0.14 : 0;
		const pitchStep = cfg.pitchTurnSpeed * 0.6 * dt;
		out.lookPitch = Math.max(-pitchStep, Math.min(pitchStep, targetPitch - player.pitch));

		// Move forward while turning smoothly; slow slightly on sharp corners
		const patrolScale = cfg.moveSpeedScale ?? 1.0;
		out.moveZ = this.flyMode === "escape" ? 1 : (Math.abs(yawErr) > 1.25 ? 0.35 : 0.95) * patrolScale;
		if (this.avoidTurnT > 0 && this.flyMode === "none") {
			out.moveX = this.avoidTurnDir * 0.55;
		}

		return out;
	}
}

export {
	BOT_CFG,
	BOT_DIFFICULTIES,
	BOT_DIFFICULTY_PRESETS,
	sanitizeBotDifficulty,
	getBotDifficultyConfig,
	BotController,
	wrapAngleDiff,
	isWithinVisionCone,
	choosePatrolWaypoint
};
