import { HARPOON_CFG, PLAYER_CFG, WING_CFG } from "./constants.js";
import { createEmptyPlayerInput, normalizePlayerInput } from "./playerInput.js";
// src/game/player.ts
function createFreshLimbs() {
	return {
		armL: { hp: 36, maxHp: 36, severed: false },
		armR: { hp: 36, maxHp: 36, severed: false },
		legL: { hp: 40, maxHp: 40, severed: false },
		legR: { hp: 40, maxHp: 40, severed: false }
	};
}

var FLIGHT_LAND_MIN_HEIGHT = 3.5;

var Player = class {
	constructor(level, physics, bus, id = 0) {
		this.id = id;
		this.x = 0;
		this.z = 0;
		this.y = 0;
		this.vy = 0;
		this.vx = 0;
		this.vz = 0;
		this.yaw = 0;
		this.pitch = 0;
		this.radius = PLAYER_CFG.radius;
		this.health = PLAYER_CFG.maxHealth;
		this.shells = PLAYER_CFG.startShells;
		this.hasKey = false;
		this.alive = true;
		this.onGround = true;
		this.bobPhase = 0;
		this.bobAmp = 0;
		this.kickPitch = 0;
		this.kickRoll = 0;
		this.limpRoll = 0;
		this.deathT = 0;
		this.respawnT = 0;
		this.spawnProtectT = 0;
		this.kills = 0;
		this.deaths = 0;
		this.isBot = false;
		this.controller = null;
		this.lastInput = createEmptyPlayerInput();
		this.wantsFire = false;
		this.wantsSword = false;
		this.wantsHarpoon = false;
		this.wantsDisengage = false;
		this.wantsExecute = false;
		this.wantsSlowMo = false;
		this.limbsSevered = 0;
		this.eliminatedAt = 0;
		this.hurtFlash = 0;
		this.limbs = createFreshLimbs();
		this.crawlBlend = 0;
		this.wingEnergy = WING_CFG.maxEnergy;
		this.wingFlying = false;
		this.wingUnfurl = 0;
		this.wingFlapPhase = 0;
		this.wingExhausted = false;
		this.airPeakY = 0;
		this.flewWhileAirborne = false;
		this.bloodyBoots = 0;
		this.bloodyFootSide = -1;
		this.stepPhase = 0;
		this.wingRechargeWait = 0;
		this.wingBeatTimer = 0;
		this.wingTakeoffT = 0;
		this.burnT = 0;
		this.burnMax = 0;
		this.burnDmgT = 0;
		this.burnFxT = 0;
		this.screamCd = 0;
		this.inBlood = false;
		this.inAcid = false;
		this.bloodDrown = false;
		this.acidSubmerged = false;
		this.aimFriction = 1;
		this.slowMoScale = 1;
		this.slowMoStrength = 0;
		this.slowMoT = 0;
		this.slowMoHeld = false;
		this.slowMoBubble = 0;
		this.dmSlowMoCharge = HARPOON_CFG.dmSlowMoMaxSeconds;
		this.safeX = 0;
		this.safeY = 0;
		this.safeZ = 0;
		this.level = level;
		this.physics = physics;
		this.bus = bus;
		this.reset();
	}
	reset() {
		const start = this.level.playerStart;
		this.x = start.x;
		this.z = start.z;
		this.y = start.y;
		this.vy = 0;
		this.vx = 0;
		this.vz = 0;
		this.yaw = start.yaw;
		this.pitch = 0;
		this.radius = PLAYER_CFG.radius;
		this.health = PLAYER_CFG.maxHealth;
		this.shells = PLAYER_CFG.startShells;
		this.hasKey = false;
		this.alive = true;
		this.onGround = true;
		this.bobPhase = 0;
		this.bobAmp = 0;
		this.kickPitch = 0;
		this.kickRoll = 0;
		this.limpRoll = 0;
		this.deathT = 0;
		this.respawnT = 0;
		this.spawnProtectT = 0;
		this.kills = 0;
		this.deaths = 0;
		this.limbsSevered = 0;
		this.eliminatedAt = 0;
		this.hurtFlash = 0;
		this.limbs = createFreshLimbs();
		this.lastInput = createEmptyPlayerInput();
		this.wantsFire = false;
		this.wantsSword = false;
		this.wantsHarpoon = false;
		this.wantsDisengage = false;
		this.wantsExecute = false;
		this.wantsSlowMo = false;
		if (this.controller && typeof this.controller.reset === "function") this.controller.reset();
		this.crawlBlend = 0;
		this.stepPhase = 0;
		this.wingEnergy = WING_CFG.maxEnergy;
		this.wingFlying = false;
		this.wingUnfurl = 0;
		this.wingFlapPhase = 0;
		this.wingExhausted = false;
		this.airPeakY = start.y;
		this.flewWhileAirborne = false;
		this.bloodyBoots = 0;
		this.bloodyFootSide = -1;
		this.wingRechargeWait = 0;
		this.wingBeatTimer = 0;
		this.wingTakeoffT = 0;
		this.burnT = 0;
		this.burnMax = 0;
		this.burnDmgT = 0;
		this.burnFxT = 0;
		this.screamCd = 0;
		this.inBlood = false;
		this.inAcid = false;
		this.bloodDrown = false;
		this.acidSubmerged = false;
		this.aimFriction = 1;
		this.slowMoScale = 1;
		this.slowMoStrength = 0;
		this.slowMoT = 0;
		this.slowMoHeld = false;
		this.slowMoBubble = 0;
		this.dmSlowMoCharge = HARPOON_CFG.dmSlowMoMaxSeconds;
		this.safeX = start.x;
		this.safeY = start.y;
		this.safeZ = start.z;
	}
	get hasArmL() {
		return !this.limbs.armL.severed;
	}
	get hasArmR() {
		return !this.limbs.armR.severed;
	}
	get hasLegL() {
		return !this.limbs.legL.severed;
	}
	get hasLegR() {
		return !this.limbs.legR.severed;
	}
	get missingLegs() {
		return (this.limbs.legL.severed ? 1 : 0) + (this.limbs.legR.severed ? 1 : 0);
	}
	get isCrawling() {
		return this.limbs.legL.severed && this.limbs.legR.severed;
	}
	get canUseSword() {
		return this.alive && !this.limbs.armL.severed;
	}
	get canUseShotgun() {
		return this.alive && !this.limbs.armR.severed;
	}
	get limbMask() {
		return (this.limbs.armL.severed ? 1 : 0)
			| (this.limbs.armR.severed ? 2 : 0)
			| (this.limbs.legL.severed ? 4 : 0)
			| (this.limbs.legR.severed ? 8 : 0);
	}
	setLimbMask(mask) {
		const m = mask | 0;
		this.limbs.armL.severed = !!(m & 1);
		this.limbs.armR.severed = !!(m & 2);
		this.limbs.legL.severed = !!(m & 4);
		this.limbs.legR.severed = !!(m & 8);
		if (this.limbs.armL.severed) this.limbs.armL.hp = 0;
		if (this.limbs.armR.severed) this.limbs.armR.hp = 0;
		if (this.limbs.legL.severed) this.limbs.legL.hp = 0;
		if (this.limbs.legR.severed) this.limbs.legR.hp = 0;
	}
	get eyeY() {
		// Smoothly drop eye level from standing (1.86m) down to crawling (~0.62m) when both legs are removed
		const baseEye = PLAYER_CFG.eye - 1.24 * this.crawlBlend;
		if (this.alive) return this.y + baseEye;
		return this.y + Math.max(.26, baseEye - Math.min(1.2, this.deathT * 2));
	}
	get wingPct() {
		return Math.max(0, Math.min(1, this.wingEnergy / WING_CFG.maxEnergy));
	}
	setController(controller) {
		this.controller = controller || null;
		this.isBot = !!(controller && controller.kind === "bot");
		if (this.controller && typeof this.controller.reset === "function") this.controller.reset();
	}
	readInput(dt, context = null, directInput = null) {
		if (directInput) return normalizePlayerInput(directInput);
		if (this.controller && typeof this.controller.sampleInput === "function") {
			return normalizePlayerInput(this.controller.sampleInput(this, dt, context));
		}
		return createEmptyPlayerInput();
	}
	respawnAt(pt, yaw = 0, shells = PLAYER_CFG.maxShells) {
		const x = pt?.x ?? this.safeX;
		const y = pt?.y ?? this.safeY;
		const z = pt?.z ?? this.safeZ;
		this.x = x;
		this.y = y;
		this.z = z;
		this.vx = 0;
		this.vy = 0;
		this.vz = 0;
		this.yaw = yaw;
		this.pitch = 0;
		this.health = PLAYER_CFG.maxHealth;
		this.shells = shells;
		this.alive = true;
		this.onGround = true;
		this.deathT = 0;
		this.respawnT = 0;
		this.spawnProtectT = 1.5;
		this.hurtFlash = 0;
		this.limbs = createFreshLimbs();
		this.crawlBlend = 0;
		this.wingEnergy = WING_CFG.maxEnergy;
		this.wingFlying = false;
		this.wingUnfurl = 0;
		this.wingExhausted = false;
		this.airPeakY = y;
		this.flewWhileAirborne = false;
		this.burnT = 0;
		this.burnMax = 0;
		this.burnDmgT = 0;
		this.inBlood = false;
		this.inAcid = false;
		this.bloodDrown = false;
		this.acidSubmerged = false;
		this.safeX = x;
		this.safeY = y;
		this.safeZ = z;
		this.lastInput = createEmptyPlayerInput();
		this.wantsFire = false;
		this.wantsSword = false;
		this.wantsHarpoon = false;
		this.wantsDisengage = false;
		this.wantsExecute = false;
		this.wantsSlowMo = false;
		this.slowMoScale = 1;
		this.slowMoStrength = 0;
		this.slowMoT = 0;
		this.slowMoHeld = false;
		this.slowMoBubble = 0;
		this.dmSlowMoCharge = HARPOON_CFG.dmSlowMoMaxSeconds;
		if (this.controller && typeof this.controller.reset === "function") this.controller.reset();
	}
	get dmSlowMoPct() {
		const maxSec = Math.max(.01, HARPOON_CFG.dmSlowMoMaxSeconds || 2.2);
		const cur = typeof this.dmSlowMoCharge === "number" ? this.dmSlowMoCharge : maxSec;
		return Math.max(0, Math.min(1, cur / maxSec));
	}
	update(dt, inputOrNull = null, infiniteFly = false, context = null) {
		const input = this.readInput(dt, context, inputOrNull);
		this.lastInput = input;
		this.wantsFire = !!(this.alive && input.fire);
		this.wantsSword = !!(this.alive && input.sword);
		this.wantsHarpoon = !!(this.alive && input.harpoon);
		this.wantsDisengage = !!(this.alive && input.disengage);
		this.wantsExecute = !!(this.alive && input.execute);
		this.wantsSlowMo = !!(this.alive && input.slowMo);
		this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3.5);
		if (this.spawnProtectT > 0) this.spawnProtectT = Math.max(0, this.spawnProtectT - dt);
		this.crawlBlend += ((this.isCrawling ? 1 : 0) - this.crawlBlend) * Math.min(1, dt * 8);
		if (!this.alive) {
			this.wingFlying = false;
			this.wingUnfurl = Math.max(0, this.wingUnfurl - dt * 4);
			this.burnT = Math.max(0, this.burnT - dt * 2.5);
			this.deathT += dt;
			this.vx *= .9;
			this.vz *= .9;
			this._move(dt);
			// a body falls onto whatever is under it (ramp, catwalk, platform), not straight to the ground below
			const fl = this.level.floorAtForY(this.x, this.z, this.y + .05, .3);
			if (this.y > fl) {
				this.vy -= 24 * dt;
				this.y = Math.max(fl, this.y + this.vy * dt);
			}
			return;
		}
		this.yaw += input.lookYaw;
		this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + input.lookPitch));
		const sy = Math.sin(this.yaw);
		const cy = Math.cos(this.yaw);
		const fwdX = -sy;
		const fwdZ = -cy;
		const rightX = cy;
		const rightZ = -sy;
		let wishX = fwdX * input.moveZ + rightX * input.moveX;
		let wishZ = fwdZ * input.moveZ + rightZ * input.moveX;
		const wishLen = Math.hypot(wishX, wishZ);
		if (wishLen > 1) {
			wishX /= wishLen;
			wishZ /= wishLen;
		}
		// Limb mobility penalties: 1 missing leg slows the player to 50%; both legs removed forces slow floor crawl (28%)
		const missing = this.missingLegs;
		const crawling = missing >= 2;
		const legSpeedMult = crawling ? .28 : missing === 1 ? .5 : 1;
		const flyMult = this.wingFlying ? WING_CFG.airSpeedMult : 1;
		const accel = this.onGround ? PLAYER_CFG.accel * (crawling ? .65 : 1) : this.wingFlying ? WING_CFG.airAccel : PLAYER_CFG.airAccel;
		const targetVx = wishX * PLAYER_CFG.speed * legSpeedMult * flyMult;
		const targetVz = wishZ * PLAYER_CFG.speed * legSpeedMult * flyMult;
		const dvx = targetVx - this.vx;
		const dvz = targetVz - this.vz;
		const dvLen = Math.hypot(dvx, dvz);
		if (dvLen > 1e-6) {
			const add = Math.min(dvLen, accel * dt);
			this.vx += dvx / dvLen * add;
			this.vz += dvz / dvLen * add;
		}
		if (this.onGround && wishLen < .01) {
			const damp = Math.max(0, 1 - 12 * dt);
			this.vx *= damp;
			this.vz *= damp;
		}
		if (infiniteFly) {
			this.wingEnergy = WING_CFG.maxEnergy;
			this.wingExhausted = false;
		}
		const wasFlying = this.wingFlying;
		// When both legs are severed the player MUST crawl on the floor (cannot launch into wing flight)
		const canStartFlight = !crawling && (infiniteFly || !this.wingExhausted && this.wingEnergy >= WING_CFG.minActivate);
		const canSustainFlight = !crawling && wasFlying && (infiniteFly || this.wingEnergy > 0);
		if (input.fly && (canSustainFlight || canStartFlight)) {
			this.wingFlying = true;
			this.flewWhileAirborne = true;
			if (this.y > this.airPeakY) this.airPeakY = this.y;
			if (infiniteFly) {
				this.wingEnergy = WING_CFG.maxEnergy;
				this.wingExhausted = false;
			} else {
				this.wingEnergy = Math.max(0, this.wingEnergy - WING_CFG.drainRate * dt);
			}
			this.wingRechargeWait = WING_CFG.rechargeDelay;
			if (!wasFlying) {
				this.wingTakeoffT = WING_CFG.takeoffBurstDur;
				this.wingBeatTimer = WING_CFG.takeoffFlapPeriod;
				this.wingFlapPhase = .25;
				this.bus.emit("player:wingStart", { player: this, playerIndex: this.id });
				this.bus.emit("player:wingFlap", {
					player: this,
					playerIndex: this.id,
					takeoff: true,
					holdingFly: true,
					speedMult: 1.45
				});
			} else {
				this.wingTakeoffT = Math.max(0, (this.wingTakeoffT || 0) - dt);
				const takeoffFrac = WING_CFG.takeoffBurstDur > 0 ? this.wingTakeoffT / WING_CFG.takeoffBurstDur : 0;
				const activePeriod = takeoffFrac > 0
					? WING_CFG.holdFlapPeriod - (WING_CFG.holdFlapPeriod - WING_CFG.takeoffFlapPeriod) * takeoffFrac
					: WING_CFG.holdFlapPeriod;
				this.wingBeatTimer -= dt;
				if (this.wingBeatTimer <= 0) {
					this.wingBeatTimer += activePeriod;
					const isTakeoff = takeoffFrac > 0;
					this.bus.emit("player:wingFlap", {
						player: this,
						playerIndex: this.id,
						takeoff: isTakeoff,
						holdingFly: true,
						speedMult: isTakeoff ? 1.4 : 1.24
					});
				}
			}
			const visPeriod = (this.wingTakeoffT || 0) > 0 ? WING_CFG.takeoffFlapPeriod : WING_CFG.holdFlapPeriod;
			this.wingFlapPhase += dt * Math.PI * 2 / visPeriod;
			if (this.vy < WING_CFG.maxAscentVy) this.vy = Math.min(WING_CFG.maxAscentVy, this.vy + WING_CFG.liftAccel * dt);
			if (!infiniteFly && this.wingEnergy <= 0) {
				this.wingEnergy = 0;
				this.wingFlying = false;
				this.wingTakeoffT = 0;
				this.wingExhausted = true;
				this.bus.emit("player:wingEmpty", { player: this, playerIndex: this.id });
				this.bus.emit("player:wingStop", { player: this, playerIndex: this.id });
			}
		} else {
			this.wingFlying = false;
			this.wingTakeoffT = 0;
			if (wasFlying) this.bus.emit("player:wingStop", { player: this, playerIndex: this.id });
			if (this.wingRechargeWait > 0) this.wingRechargeWait = Math.max(0, this.wingRechargeWait - dt);
			else if (this.wingEnergy < WING_CFG.maxEnergy) {
				const rate = this.onGround ? WING_CFG.rechargeGround : WING_CFG.rechargeAir;
				this.wingEnergy = Math.min(WING_CFG.maxEnergy, this.wingEnergy + rate * dt);
				if (this.wingExhausted && this.wingEnergy >= WING_CFG.minActivate) this.wingExhausted = false;
			}
		}
		const unfurlTarget = this.wingFlying ? 1 : 0;
		const unfurlRate = this.wingFlying ? 7.5 : 5.5;
		this.wingUnfurl += (unfurlTarget - this.wingUnfurl) * Math.min(1, unfurlRate * dt);
		if (this.wingUnfurl < .002 && !this.wingFlying) this.wingUnfurl = 0;
		// castle blood pools & forest acid pools: thick liquid. You wade slowly, sink, and must fly out with wings.
		const bloodPool = this.level.bloodPoolAt ? this.level.bloodPoolAt(this.x, this.z) : null;
		const acidPool = this.level.acidPoolAt ? this.level.acidPoolAt(this.x, this.z) : null;
		const wadePool = bloodPool || acidPool;
		const onRoofPre = this.level.isOnRoofAt ? this.level.isOnRoofAt(this.x, this.z, this.y) : false;
		const inPitNow = !onRoofPre && this.level.isPitAt(this.x, this.z);
		const inBlood = !!bloodPool && inPitNow && this.y < bloodPool.y + .05;
		const inAcid = !!acidPool && inPitNow && this.y < acidPool.y + .05;
		const inLiquid = inBlood || inAcid;
		if (inLiquid) {
			const drag = Math.max(0, 1 - 5.5 * dt);
			this.vx *= drag;
			this.vz *= drag;
			if (this.wingFlying) this.vy = Math.min(this.vy, inAcid ? 3.8 : 3.2); // wings pull you out of thick liquid
		}
		if (inBlood && !this.inBlood) this.bus.emit("player:bloodEnter", { player: this, playerIndex: this.id, x: this.x, y: bloodPool.y, z: this.z, speed: -this.vy });
		if (inAcid && !this.inAcid) this.bus.emit("player:acidEnter", { player: this, playerIndex: this.id, x: this.x, y: acidPool.y, z: this.z, speed: -this.vy });
		if (inBlood && this.burnT > 0) this.burnT = 0;
		this.inBlood = inBlood;
		this.inAcid = inAcid;
		const stepH = crawling ? .22 : PLAYER_CFG.stepHeight;
		this._move(dt, stepH);
		const floorHere = this.level.floorAtForY(this.x, this.z, this.y, stepH);
		const ceilHere = this.level.ceilAtForY(this.x, this.z, this.y);
		const gravScale = this.wingFlying ? 0 : 1;
		if (this.onGround && !this.wingFlying && floorHere <= this.y + stepH && floorHere >= this.y - .65) {
			this.y = floorHere;
			this.vy = 0;
			this.airPeakY = floorHere;
			this.flewWhileAirborne = false;
		} else {
			this.onGround = false;
			if (this.wingFlying) this.flewWhileAirborne = true;
			if (this.y > this.airPeakY) this.airPeakY = this.y;
			this.vy -= 24 * gravScale * dt;
			// sinking through blood/acid: slow, heavy
			if (inLiquid && !this.wingFlying) this.vy = Math.max(this.vy, -.55);
			this.y += this.vy * dt;
			if (this.y > this.airPeakY) this.airPeakY = this.y;
			if (this.y <= floorHere) {
				const dropHeight = Math.max(0, this.airPeakY - floorHere);
				const fromFlight = this.flewWhileAirborne;
				const heavyFlightLand = !inLiquid && fromFlight && dropHeight >= FLIGHT_LAND_MIN_HEIGHT && (-this.vy >= 3 || dropHeight >= FLIGHT_LAND_MIN_HEIGHT + .4);
				const intensity = heavyFlightLand
					? Math.min(1, (dropHeight - FLIGHT_LAND_MIN_HEIGHT) / 7.5 + .38)
					: (fromFlight && !inLiquid ? Math.min(.55, Math.max(.24, dropHeight / 4)) : 0);
				if (this.vy < -4.5 || heavyFlightLand || (fromFlight && !inLiquid && (this.vy < -2.2 || dropHeight >= .5))) {
					this.bus.emit("player:land", {
						player: this,
						playerIndex: this.id,
						x: this.x,
						y: floorHere,
						z: this.z,
						speed: -this.vy,
						dropHeight,
						fromFlight,
						heavyFlightLand,
						intensity
					});
				}
				this.y = floorHere;
				this.vy = 0;
				this.onGround = true;
				this.airPeakY = floorHere;
				this.flewWhileAirborne = false;
			}
		}
		// outdoors and rooftops: wings' height limit counts from the roof or ground below
		const onRoofNow = this.level.isOnRoofAt ? this.level.isOnRoofAt(this.x, this.z, this.y) : false;
		const roofNow = this.level.roofAt ? this.level.roofAt(this.x, this.z) : null;
		const isOutNow = this.level.isOutdoorAt(this.x, this.z);
		const baseFlightY = onRoofNow && roofNow !== null
			? roofNow
			: isOutNow
				? Math.max(this.level.floorAt(this.x, this.z), this.level.wallTopAt(Math.floor(this.x / this.level.cell), Math.floor(this.z / this.level.cell)) - 8)
				: this.level.floorAt(this.x, this.z);
		const outdoorCap = isOutNow || onRoofNow ? baseFlightY + WING_CFG.maxFlightHeight : ceilHere;
		const headClearance = PLAYER_CFG.eye - 1.24 * this.crawlBlend + .18;
		const headMax = Math.min(ceilHere, outdoorCap) - headClearance;
		if (this.y > headMax) {
			this.y = headMax;
			if (this.vy > 0) this.vy = 0;
		}
		if (this.onGround && (!this.level.isPitAt(this.x, this.z) || onRoofNow)) {
			this.safeX = this.x;
			this.safeY = this.y;
			this.safeZ = this.z;
		}
		// dipping feet into molten lava immediately ignites the player (even if they fly back up before hitting pit bottom)
		const lavaSurf = this.level.lavaSurfaceAt ? this.level.lavaSurfaceAt(this.x, this.z) : null;
		if (lavaSurf !== null && this.y <= lavaSurf + .08) {
			this.bus.emit("player:lavaTouch", { player: this, playerIndex: this.id, x: this.x, y: lavaSurf, z: this.z });
		}
		// pits filled with blood or acid keep the player inside until they fly out; other pits (e.g. lava) teleport back
		const bloodY = this.level.pitKillY ? this.level.pitKillY(this.x, this.z) : null;
		// head under the blood or acid surface
		const liveEye = this.eyeY;
		this.bloodDrown = inBlood && liveEye < bloodPool.y - .05;
		this.acidSubmerged = inAcid && liveEye < acidPool.y - .05;
		if (!onRoofNow && !wadePool && this.level.isPitAt(this.x, this.z) && (bloodY !== null ? this.y <= bloodY - .3 : this.y <= floorHere + .45)) {
			const fromX = this.x, fromZ = this.z;
			this.x = this.safeX;
			this.y = this.safeY + .1;
			this.z = this.safeZ;
			this.vx = 0;
			this.vy = 0;
			this.vz = 0;
			this.onGround = true;
			this.airPeakY = this.y;
			this.flewWhileAirborne = false;
			this.bus.emit("player:pitfall", {
				player: this,
				playerIndex: this.id,
				x: this.x,
				y: this.y,
				z: this.z,
				fromX,
				fromZ,
				bloodY
			});
		}
		const speed = Math.hypot(this.vx, this.vz);
		const bobTarget = this.onGround ? Math.min(1, speed / Math.max(1.2, PLAYER_CFG.speed * legSpeedMult)) : 0;
		this.bobAmp += (bobTarget - this.bobAmp) * Math.min(1, 10 * dt);
		this.bobPhase += speed * dt * (crawling ? 2.6 : 1.55);
		const prevStep = this.stepPhase;
		this.stepPhase = this.bobPhase;
		if (this.onGround && speed > .6 && Math.floor(this.bobPhase / Math.PI) !== Math.floor(prevStep / Math.PI)) this.bus.emit("player:step", { player: this, playerIndex: this.id });
		// Subtle camera roll while limping on one leg or hauling forward while crawling
		let targetLimp = 0;
		if (missing === 1) {
			const side = this.limbs.legL.severed ? 1 : -1;
			targetLimp = side * (.045 + .032 * Math.max(0, Math.sin(this.bobPhase)) * this.bobAmp);
		} else if (crawling) {
			targetLimp = Math.sin(this.bobPhase) * .055 * this.bobAmp;
		}
		this.limpRoll += (targetLimp - this.limpRoll) * Math.min(1, 9 * dt);
		this.kickPitch *= Math.max(0, 1 - 9 * dt);
		this.kickRoll *= Math.max(0, 1 - 8 * dt);
	}
	_move(dt, stepH = PLAYER_CFG.stepHeight) {
		const next = this.physics.moveCircle(this.x, this.z, this.vx * dt, this.vz * dt, this.radius, this.y, stepH, false);
		if (Math.abs(next.x - (this.x + this.vx * dt)) > 1e-4) this.vx *= .2;
		if (Math.abs(next.z - (this.z + this.vz * dt)) > 1e-4) this.vz *= .2;
		this.x = next.x;
		this.z = next.z;
	}
	forward(out = {
		x: 0,
		y: 0,
		z: 0
	}) {
		const cp = Math.cos(this.pitch);
		out.x = -Math.sin(this.yaw) * cp;
		out.y = Math.sin(this.pitch);
		out.z = -Math.cos(this.yaw) * cp;
		return out;
	}
};

export { Player, FLIGHT_LAND_MIN_HEIGHT };
