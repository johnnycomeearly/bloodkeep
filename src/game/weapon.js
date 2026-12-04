import { SHOTGUN_CFG } from "./constants.js";
// src/game/weapon.ts
var Shotgun = class {
	constructor(bus, playerIndex = 0) {
		this.phase = "ready";
		this.t = 0;
		this.dryClick = 0;
		this.bus = bus;
		this.playerIndex = playerIndex;
	}
	update(dt, fireHeld, player, infiniteAmmo = false) {
		this.dryClick = Math.max(0, this.dryClick - dt);
		if (this.phase === "ready") {
			if (fireHeld && player.alive) {
				if (infiniteAmmo || player.shells > 0) {
					if (!infiniteAmmo) player.shells--;
					this.phase = "fire";
					this.t = 0;
					return true;
				}
				if (this.dryClick <= 0) {
					this.dryClick = .4;
					this.bus.emit("weapon:dry", { playerIndex: this.playerIndex });
				}
			}
		} else if (this.phase === "fire") {
			this.t += dt;
			if (this.t >= SHOTGUN_CFG.fireTime) {
				this.phase = "pump";
				this.t = 0;
				this.bus.emit("weapon:pump", { playerIndex: this.playerIndex });
			}
		} else if (this.phase === "pump") {
			this.t += dt;
			if (this.t >= SHOTGUN_CFG.pumpTime) {
				this.phase = "ready";
				this.t = 0;
			}
		}
		return false;
	}
	get progress() {
		if (this.phase === "fire") return this.t / SHOTGUN_CFG.fireTime;
		if (this.phase === "pump") return this.t / SHOTGUN_CFG.pumpTime;
		return 0;
	}
};

export { Shotgun };
