import { PLAYER_CFG, WING_CFG } from "./constants.js";
// src/game/player.ts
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
		this.deathT = 0;
		this.respawnT = 0;
		this.kills = 0;
		this.wingEnergy = WING_CFG.maxEnergy;
		this.wingFlying = false;
		this.wingUnfurl = 0;
		this.wingFlapPhase = 0;
		this.wingExhausted = false;
		this.bloodyBoots = 0;
		this.bloodyFootSide = -1;
		this.stepPhase = 0;
		this.wingRechargeWait = 0;
		this.wingBeatTimer = 0;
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
		this.deathT = 0;
		this.respawnT = 0;
		this.kills = 0;
		this.stepPhase = 0;
		this.wingEnergy = WING_CFG.maxEnergy;
		this.wingFlying = false;
		this.wingUnfurl = 0;
		this.wingFlapPhase = 0;
		this.wingExhausted = false;
		this.bloodyBoots = 0;
		this.bloodyFootSide = -1;
		this.wingRechargeWait = 0;
		this.wingBeatTimer = 0;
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
		this.safeX = start.x;
		this.safeY = start.y;
		this.safeZ = start.z;
	}
	get eyeY() {
		return this.y + PLAYER_CFG.eye - (this.alive ? 0 : Math.min(1.2, this.deathT * 2));
	}
	get wingPct() {
		return Math.max(0, Math.min(1, this.wingEnergy / WING_CFG.maxEnergy));
	}
	update(dt, input, infiniteFly = false) {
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
		const flyMult = this.wingFlying ? WING_CFG.airSpeedMult : 1;
		const accel = this.onGround ? PLAYER_CFG.accel : this.wingFlying ? WING_CFG.airAccel : PLAYER_CFG.airAccel;
		const targetVx = wishX * PLAYER_CFG.speed * flyMult;
		const targetVz = wishZ * PLAYER_CFG.speed * flyMult;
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
		const canStartFlight = infiniteFly || !this.wingExhausted && this.wingEnergy >= WING_CFG.minActivate;
		const canSustainFlight = wasFlying && (infiniteFly || this.wingEnergy > 0);
		if (input.fly && (canSustainFlight || canStartFlight)) {
			this.wingFlying = true;
			if (infiniteFly) {
				this.wingEnergy = WING_CFG.maxEnergy;
				this.wingExhausted = false;
			} else {
				this.wingEnergy = Math.max(0, this.wingEnergy - WING_CFG.drainRate * dt);
			}
			this.wingRechargeWait = WING_CFG.rechargeDelay;
			if (!wasFlying) {
				this.wingBeatTimer = WING_CFG.flapPeriod * .85;
				this.wingFlapPhase = .25;
				this.bus.emit("player:wingStart", { player: this, playerIndex: this.id });
			} else {
				this.wingBeatTimer -= dt;
				if (this.wingBeatTimer <= 0) {
					this.wingBeatTimer += WING_CFG.flapPeriod;
					this.bus.emit("player:wingFlap", { player: this, playerIndex: this.id });
				}
			}
			this.wingFlapPhase += dt * Math.PI * 2 / WING_CFG.flapPeriod;
			if (this.vy < WING_CFG.maxAscentVy) this.vy = Math.min(WING_CFG.maxAscentVy, this.vy + WING_CFG.liftAccel * dt);
			if (!infiniteFly && this.wingEnergy <= 0) {
				this.wingEnergy = 0;
				this.wingFlying = false;
				this.wingExhausted = true;
				this.bus.emit("player:wingEmpty", { player: this, playerIndex: this.id });
				this.bus.emit("player:wingStop", { player: this, playerIndex: this.id });
			}
		} else {
			this.wingFlying = false;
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
		const inPitNow = this.level.isPitAt(this.x, this.z);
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
		this._move(dt);
		const floorHere = this.level.floorAtForY(this.x, this.z, this.y, PLAYER_CFG.stepHeight);
		const ceilHere = this.level.ceilAtForY(this.x, this.z, this.y);
		const gravScale = this.wingFlying ? 0 : 1;
		if (this.onGround && !this.wingFlying && floorHere <= this.y + PLAYER_CFG.stepHeight && floorHere >= this.y - .65) {
			this.y = floorHere;
			this.vy = 0;
		} else {
			this.onGround = false;
			this.vy -= 24 * gravScale * dt;
			// sinking through blood/acid: slow, heavy
			if (inLiquid && !this.wingFlying) this.vy = Math.max(this.vy, -.55);
			this.y += this.vy * dt;
			if (this.y <= floorHere) {
				if (this.vy < -4.5) this.bus.emit("player:land", { player: this, playerIndex: this.id, speed: -this.vy });
				this.y = floorHere;
				this.vy = 0;
				this.onGround = true;
			}
		}
		// outdoors the wings' height limit counts from the ground below (high sky-bridges are not "too high")
		const outdoorCap = this.level.isOutdoorAt(this.x, this.z) ? this.level.floorAt(this.x, this.z) + WING_CFG.maxFlightHeight : ceilHere;
		const headMax = Math.min(ceilHere, outdoorCap) - (PLAYER_CFG.eye + .18);
		if (this.y > headMax) {
			this.y = headMax;
			if (this.vy > 0) this.vy = 0;
		}
		if (this.onGround && !this.level.isPitAt(this.x, this.z)) {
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
		this.bloodDrown = inBlood && this.y + PLAYER_CFG.eye < bloodPool.y - .05;
		this.acidSubmerged = inAcid && this.y + PLAYER_CFG.eye < acidPool.y - .05;
		if (!wadePool && this.level.isPitAt(this.x, this.z) && (bloodY !== null ? this.y <= bloodY - .3 : this.y <= floorHere + .45)) {
			const fromX = this.x, fromZ = this.z;
			this.x = this.safeX;
			this.y = this.safeY + .1;
			this.z = this.safeZ;
			this.vx = 0;
			this.vy = 0;
			this.vz = 0;
			this.onGround = true;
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
		const bobTarget = this.onGround ? Math.min(1, speed / PLAYER_CFG.speed) : 0;
		this.bobAmp += (bobTarget - this.bobAmp) * Math.min(1, 10 * dt);
		this.bobPhase += speed * dt * 1.55;
		const prevStep = this.stepPhase;
		this.stepPhase = this.bobPhase;
		if (this.onGround && speed > 1 && Math.floor(this.bobPhase / Math.PI) !== Math.floor(prevStep / Math.PI)) this.bus.emit("player:step", { player: this, playerIndex: this.id });
		this.kickPitch *= Math.max(0, 1 - 9 * dt);
		this.kickRoll *= Math.max(0, 1 - 8 * dt);
	}
	_move(dt) {
		const next = this.physics.moveCircle(this.x, this.z, this.vx * dt, this.vz * dt, this.radius, this.y, PLAYER_CFG.stepHeight, false);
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

export { Player };
