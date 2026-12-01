
// src/game/gibs.ts
var MAX_GIBS = 100;
var GibSim = class {
	constructor(level, particles, bus, rng) {
		this.bodies = [];
		this.nextId = 1;
		this.level = level;
		this.particles = particles;
		this.bus = bus;
		this.rng = rng;
	}
	spawn(opts) {
		const rng = this.rng;
		const body = {
			id: this.nextId++,
			kind: opts.kind ?? "flesh",
			part: opts.part,
			armorPart: opts.armorPart,
			type: opts.type,
			size: opts.size ?? 1,
			x: opts.x,
			y: Math.max(opts.y, opts.radius),
			z: opts.z,
			vx: opts.vx,
			vy: opts.vy,
			vz: opts.vz,
			rx: rng.range(0, 6.28),
			ry: rng.range(0, 6.28),
			rz: rng.range(0, 6.28),
			wx: rng.range(-9, 9),
			wy: rng.range(-9, 9),
			wz: rng.range(-9, 9),
			radius: opts.radius,
			rest: false,
			restT: 0,
			trail: 0,
			age: 0
		};
		this.bodies.push(body);
		if (this.bodies.length > MAX_GIBS) {
			let removeIdx = this.bodies.findIndex((b) => b.rest);
			if (removeIdx < 0) removeIdx = 0;
			const [removed] = this.bodies.splice(removeIdx, 1);
			this.bus.emit("gib:remove", removed.id);
		}
		this.bus.emit("gib:spawn", body);
		return body;
	}
	update(dt) {
		const level = this.level;
		const rng = this.rng;
		for (let gi = this.bodies.length - 1; gi >= 0; gi--) {
			const g = this.bodies[gi];
			// hell: a severed part / chunk that touches lava catches fire and sinks
			if (g.lavaT !== undefined || level.lavaSurfaceAt && (g.y < 1.2 || g.rest) && level._lavaCells && level._lavaCells()) {
				const surf = g.lavaSurf ?? level.lavaSurfaceAt(g.x, g.z);
				if (surf !== null && (g.lavaT !== undefined || g.y - g.radius <= surf + .05)) {
					if (g.lavaT === undefined) {
						g.lavaT = 0;
						g.lavaSurf = surf;
						this.particles.sparks(g.x, surf + .2, g.z, 0, 1, 0, 14);
						this.bus.emit("lava:burn", { x: g.x, y: surf, z: g.z });
					}
					g.lavaT += dt;
					g.rest = true;
					g.vx = g.vy = g.vz = 0;
					g.y = surf + g.radius - g.lavaT * .45;
					g.trail -= dt;
					if (g.trail <= 0) {
						g.trail = .08;
						this.particles.sparks(g.x, surf + .15, g.z, 0, 1, 0, 2);
						this.particles.dust(g.x, surf + .3, g.z, 0, 1.5, 0, 1);
					}
					if (g.y < surf - g.radius - .2) {
						this.bodies.splice(gi, 1);
						this.bus.emit("gib:remove", g.id);
					}
					continue;
				}
			}
			if (g.rest) continue;
			g.age += dt;
			g.vy -= 20.4 * dt;
			g.rx += g.wx * dt;
			g.ry += g.wy * dt;
			g.rz += g.wz * dt;
			const ox = g.x;
			const oz = g.z;
			let nx = ox + g.vx * dt;
			let nz = oz + g.vz * dt;
			let ny = g.y + g.vy * dt;
			const moveDist = Math.hypot(nx - ox, nz - oz);
			let wall = level.castGrid(ox, oz, nx - ox, nz - oz, moveDist + g.radius);
			if (this.physics && moveDist > 1e-6) {
				// platform sides and obstacle boxes, not just the grid walls
				const r = this.physics.raycast(ox, g.y, oz, (nx - ox) / moveDist, 0, (nz - oz) / moveDist, moveDist + g.radius);
				if (r && r.kind === "wall" && (!wall || r.t < wall.t)) wall = { t: r.t, x: r.x, z: r.z, nx: r.nx, nz: r.nz };
			}
			if (wall && wall.t < moveDist + g.radius) {
				const vn = g.vx * wall.nx + g.vz * wall.nz;
				g.vx -= 1.45 * vn * wall.nx;
				g.vz -= 1.45 * vn * wall.nz;
				g.wx *= .6;
				g.wy *= .6;
				g.wz *= .6;
				nx = ox + wall.nx * .02;
				nz = oz + wall.nz * .02;
				if (g.kind === "armor") {
					if (Math.abs(vn) > 2) {
						this.bus.emit("armor:impact", {
							x: ox,
							y: g.y,
							z: oz,
							power: Math.abs(vn)
						});
						this.particles.sparks(ox, ny, oz, wall.nx * .7, .4, wall.nz * .7, 6);
					}
				} else {
					if (Math.abs(vn) > 2.5) this.bus.emit("gib:impact", {
						x: ox,
						y: g.y,
						z: oz,
						power: Math.abs(vn)
					});
					if (Math.abs(vn) > 2.2) {
						this.bus.emit("blood:wallsplat", {
							x: ox + (wall.nx ? -wall.nx * .01 : 0),
							y: ny,
							z: oz,
							nx: wall.nx,
							nz: wall.nz,
							size: rng.range(.9, 1.55) * g.size
						});
						this.particles.blood(ox, ny, oz, wall.nx * .6, .3, wall.nz * .6, 5, 2.4, 1.4);
					}
				}
			}
			const ceil = level.ceilAtForY(nx, nz, g.y);
			if (ny > ceil - g.radius) {
				ny = ceil - g.radius;
				g.vy = -Math.abs(g.vy) * .3;
			}
			const floorH = level.floorAtForY(nx, nz, g.y, .5);
			if (ny < floorH + g.radius) {
				ny = floorH + g.radius;
				if (g.vy < -2) {
					if (g.kind === "armor") {
						this.bus.emit("armor:impact", {
							x: nx,
							y: ny,
							z: nz,
							power: -g.vy
						});
						this.particles.sparks(nx, ny + .04, nz, 0, 1, 0, 5);
					} else if (g.vy < -2.2) {
						this.bus.emit("gib:impact", {
							x: nx,
							y: ny,
							z: nz,
							power: -g.vy
						});
						if (!level.isPitAt(nx, nz)) this.bus.emit("blood:splat", {
							x: nx,
							y: floorH,
							z: nz,
							size: rng.range(.85, 1.65) * g.size
						});
						this.particles.blood(nx, ny + .05, nz, 0, 1, 0, 6, 3, 1.8);
						this.particles.bloodMist(nx, ny + .08, nz, 0, .6, 0, 2, 1.4, 1.1);
					}
				}
				g.vy = -g.vy * (g.kind === "armor" ? .38 : .32);
				if (Math.abs(g.vy) < 1) g.vy = 0;
				g.vx *= g.kind === "armor" ? .7 : .62;
				g.vz *= g.kind === "armor" ? .7 : .62;
				g.wx *= .65;
				g.wy *= .65;
				g.wz *= .65;
			}
			g.x = nx;
			g.y = ny;
			g.z = nz;
			const speed = Math.hypot(g.vx, g.vy, g.vz);
			g.trail -= dt;
			if (g.kind === "flesh" && speed > 1.8 && g.trail <= 0 && g.age < 2.8) {
				g.trail = .035;
				this.particles.blood(g.x, g.y, g.z, 0, .3, 0, 2, 1.1, 1);
			}
			if (ny <= floorH + g.radius + .01 && speed < .5) {
				g.restT += dt;
				if (g.restT > .4) {
					g.rest = true;
					g.vx = g.vy = g.vz = 0;
					if (g.part !== "chunk" && g.part !== "head") {
						g.rx = (rng.float() < .5 ? 1 : -1) * (Math.PI / 2);
						g.rz = 0;
						g.ry = rng.range(0, 6.28);
					}
					g.y = floorH + g.radius;
				}
			} else g.restT = 0;
		}
	}
};

export { MAX_GIBS, GibSim };
