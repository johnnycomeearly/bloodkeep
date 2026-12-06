
// src/game/particles.ts
var MAX_PARTICLES = 1500;
var ParticleSim = class {
	constructor(level, bus, rng) {
		this.count = 0;
		this.x = new Float32Array(MAX_PARTICLES);
		this.y = new Float32Array(MAX_PARTICLES);
		this.z = new Float32Array(MAX_PARTICLES);
		this.vx = new Float32Array(MAX_PARTICLES);
		this.vy = new Float32Array(MAX_PARTICLES);
		this.vz = new Float32Array(MAX_PARTICLES);
		this.life = new Float32Array(MAX_PARTICLES);
		this.maxLife = new Float32Array(MAX_PARTICLES);
		this.size = new Float32Array(MAX_PARTICLES);
		this.kind = new Uint8Array(MAX_PARTICLES);
		this.level = level;
		this.bus = bus;
		this.rng = rng;
	}
	spawn(kind, x, y, z, vx, vy, vz, life, size) {
		let idx = this.count;
		if (idx >= 1500) idx = Math.floor(this.rng.float() * MAX_PARTICLES);
		else this.count++;
		this.x[idx] = x;
		this.y[idx] = y;
		this.z[idx] = z;
		this.vx[idx] = vx;
		this.vy[idx] = vy;
		this.vz[idx] = vz;
		this.life[idx] = life;
		this.maxLife[idx] = life;
		this.size[idx] = size;
		this.kind[idx] = kind;
	}
	blood(x, y, z, dx, dy, dz, count, speed, spread) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) {
			const s = speed * rng.range(.42, 1.25);
			this.spawn(0, x + rng.range(-.04, .04), y + rng.range(-.04, .04), z + rng.range(-.04, .04), dx * s + rng.range(-spread, spread), dy * s + rng.range(-spread * .25, spread * 1.25), dz * s + rng.range(-spread, spread), rng.range(.75, 2), rng.range(.065, .165));
		}
	}
	bloodMist(x, y, z, dx, dy, dz, count, speed = 2, spread = 1.4) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) {
			const s = speed * rng.range(.3, 1);
			this.spawn(3, x + rng.range(-.08, .08), y + rng.range(-.08, .08), z + rng.range(-.08, .08), dx * s + rng.range(-spread, spread), dy * s + rng.range(-.2, spread * .8), dz * s + rng.range(-spread, spread), rng.range(.35, .72), rng.range(.18, .34));
		}
	}
	bloodClots(x, y, z, dx, dy, dz, count, speed = 4.6, spread = 2) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) {
			const s = speed * rng.range(.5, 1.2);
			this.spawn(4, x + rng.range(-.05, .05), y + rng.range(-.05, .05), z + rng.range(-.05, .05), dx * s + rng.range(-spread, spread), dy * s + rng.range(.2, spread * 1.15), dz * s + rng.range(-spread, spread), rng.range(.9, 2.2), rng.range(.13, .24));
		}
	}
	dust(x, y, z, nx, ny, nz, count) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) this.spawn(1, x, y, z, nx * 1.2 + rng.range(-.8, .8), ny * 1.2 + rng.range(0, 1.2), nz * 1.2 + rng.range(-.8, .8), rng.range(.4, .9), rng.range(.15, .3));
	}
	dustRing(x, y, z, intensity = .7) {
		const rng = this.rng;
		const power = Math.max(.35, Math.min(1.25, intensity));
		const outerCount = Math.round(24 + 14 * power);
		const innerCount = Math.round(12 + 8 * power);
		const startY = y + .16;
		const speedScale = .75 + .55 * power;
		// Primary 360-degree expanding shock ring around the player
		for (let i = 0; i < outerCount; i++) {
			const angle = (i / outerCount) * Math.PI * 2 + rng.range(-.09, .09);
			const cx = Math.cos(angle);
			const cz = Math.sin(angle);
			const startR = .52 + rng.range(-.08, .12);
			const radialSpd = rng.range(3.3, 5.4) * speedScale;
			this.spawn(
				1,
				x + cx * startR,
				startY + rng.range(0, .14),
				z + cz * startR,
				cx * radialSpd,
				rng.range(.55, 1.45) * speedScale,
				cz * radialSpd,
				rng.range(.62, 1.18),
				rng.range(.28, .52) * (.85 + .25 * power)
			);
		}
		// Secondary inner billowing ring so the cloud circle reads full up close and from afar
		for (let i = 0; i < innerCount; i++) {
			const angle = (i / innerCount) * Math.PI * 2 + rng.range(-.16, .16);
			const cx = Math.cos(angle);
			const cz = Math.sin(angle);
			const startR = .28 + rng.range(-.05, .08);
			const radialSpd = rng.range(1.6, 2.9) * speedScale;
			this.spawn(
				1,
				x + cx * startR,
				startY + rng.range(.04, .22),
				z + cz * startR,
				cx * radialSpd,
				rng.range(.85, 1.75) * speedScale,
				cz * radialSpd,
				rng.range(.75, 1.3),
				rng.range(.34, .6) * (.85 + .25 * power)
			);
		}
	}
	sparks(x, y, z, nx, ny, nz, count) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) this.spawn(2, x, y, z, nx * 3 + rng.range(-2, 2), ny * 3 + rng.range(0, 2), nz * 3 + rng.range(-2, 2), rng.range(.2, .5), .07);
	}
	acid(x, y, z, dx, dy, dz, count, speed = 2.8, spread = 1.4) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) {
			const s = speed * rng.range(.45, 1.25);
			this.spawn(5, x + rng.range(-.06, .06), y + rng.range(-.04, .06), z + rng.range(-.06, .06), dx * s + rng.range(-spread, spread), dy * s + rng.range(.2, spread * 1.15), dz * s + rng.range(-spread, spread), rng.range(.45, 1.1), rng.range(.07, .15));
		}
	}
	acidMist(x, y, z, dx, dy, dz, count, speed = 1.1, spread = .85) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) {
			const s = speed * rng.range(.4, 1.1);
			this.spawn(6, x + rng.range(-.14, .14), y + rng.range(0, .14), z + rng.range(-.14, .14), dx * s + rng.range(-spread, spread), dy * s + rng.range(.35, 1.25), dz * s + rng.range(-spread, spread), rng.range(.55, 1.25), rng.range(.2, .42));
		}
	}
	fire(x, y, z, dx, dy, dz, count, speed = 1.4, spread = .85) {
		const rng = this.rng;
		for (let i = 0; i < count; i++) {
			const s = speed * rng.range(.35, 1.15);
			this.spawn(7, x + rng.range(-.18, .18), y + rng.range(-.08, .18), z + rng.range(-.18, .18), dx * s + rng.range(-spread, spread), dy * s + rng.range(.55, 1.9), dz * s + rng.range(-spread, spread), rng.range(.28, .68), rng.range(.16, .34));
		}
	}
	update(dt) {
		const level = this.level;
		const rng = this.rng;
		for (let i = 0; i < this.count;) {
			let remove = false;
			this.life[i] -= dt;
			if (this.life[i] <= 0) remove = true;
			else {
				const k = this.kind[i];
				if (k === 0) this.vy[i] -= 14.5 * dt;
				else if (k === 4) this.vy[i] -= 18 * dt;
				else if (k === 2) this.vy[i] -= 9 * dt;
				else if (k === 5) this.vy[i] -= 13.5 * dt;
				else if (k === 6) {
					const damp = Math.max(0, 1 - 2.2 * dt);
					this.vx[i] *= damp;
					this.vy[i] = this.vy[i] * damp + 1.15 * dt;
					this.vz[i] *= damp;
				} else if (k === 7) {
					const damp = Math.max(0, 1 - 2.6 * dt);
					this.vx[i] *= damp;
					this.vy[i] = this.vy[i] * damp + 3.4 * dt;
					this.vz[i] *= damp;
				} else if (k === 3) {
					const damp = Math.max(0, 1 - 4.2 * dt);
					this.vx[i] *= damp;
					this.vy[i] = this.vy[i] * damp - 1.2 * dt;
					this.vz[i] *= damp;
				} else {
					const damp = Math.max(0, 1 - 2.5 * dt);
					this.vx[i] *= damp;
					this.vy[i] = this.vy[i] * damp + .4 * dt;
					this.vz[i] *= damp;
				}
				const ox = this.x[i];
				const oz = this.z[i];
				const nx = ox + this.vx[i] * dt;
				const ny = this.y[i] + this.vy[i] * dt;
				const nz = oz + this.vz[i] * dt;
				if (k === 0 || k === 4) {
					const hDist = Math.hypot(nx - ox, nz - oz);
					const wall = hDist > 1e-6 ? level.castGrid(ox, oz, nx - ox, nz - oz, hDist, this.y[i], (ny - this.y[i]) / hDist) : null;
					// land on whatever is below: a catwalk, platform, roof, or ramp as well as the ground
					const floorH = level.floorAtForY(nx, nz, this.y[i], .05);
					if (wall) {
						if (rng.float() < (k === 4 ? .82 : .58)) this.bus.emit("blood:wallsplat", {
							x: ox + (nx - ox) * .98,
							y: ny,
							z: oz + (nz - oz) * .98,
							nx: wall.nx,
							nz: wall.nz,
							size: this.size[i] * (k === 4 ? 6.8 : 5.4)
						});
						remove = true;
					} else if (ny <= floorH) {
						if ((!level.isPitAt(nx, nz) || (level.isOnRoofAt && level.isOnRoofAt(nx, nz, floorH))) && rng.float() < (k === 4 ? .85 : .52)) this.bus.emit("blood:splat", {
							x: nx,
							y: floorH,
							z: nz,
							size: this.size[i] * rng.range(k === 4 ? 5.2 : 3.4, k === 4 ? 9.2 : 7.4)
						});
						remove = true;
					} else if (ny >= level.ceilAtForY(nx, nz, this.y[i])) remove = true;
				} else if (ny <= level.floorAtForY(nx, nz, this.y[i], .05)) remove = true;
				this.x[i] = nx;
				this.y[i] = ny;
				this.z[i] = nz;
			}
			if (remove) this._remove(i);
			else i++;
		}
	}
	_remove(idx) {
		const last = --this.count;
		if (idx === last) return;
		this.x[idx] = this.x[last];
		this.y[idx] = this.y[last];
		this.z[idx] = this.z[last];
		this.vx[idx] = this.vx[last];
		this.vy[idx] = this.vy[last];
		this.vz[idx] = this.vz[last];
		this.life[idx] = this.life[last];
		this.maxLife[idx] = this.maxLife[last];
		this.size[idx] = this.size[last];
		this.kind[idx] = this.kind[last];
	}
};

export { MAX_PARTICLES, ParticleSim };
