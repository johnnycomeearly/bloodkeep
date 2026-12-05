import { ENEMY_SCALE } from "./constants.js";
// src/game/projectiles.ts
var ProjectileSim = class {
	constructor(world) {
		this.list = [];
		this.shockwaves = [];
		this.nextId = 1;
		this.nextWaveId = 1;
		this.world = world;
	}
	spawn(kind, x, y, z, vx, vy, vz, dmg, owner, gravity = 0, extra = null) {
		const p = {
			id: this.nextId++,
			kind,
			x,
			y,
			z,
			vx,
			vy,
			vz,
			dmg,
			owner,
			life: kind === "stalactite" ? 5 : kind === "fireorb" || kind === "crate" || kind === "barrel" ? 4.5 : 4,
			shape: kind,
			gravity,
			...(extra || null)
		};
		this.list.push(p);
		this.world.bus.emit("projectile:spawn", p);
		return p;
	}
	spawnShockwave(x, y, z, maxRadius, speed, dmg, owner, color = "crimson") {
		const sw = {
			id: this.nextWaveId++,
			x,
			y,
			z,
			radius: .7,
			maxRadius,
			speed,
			dmg,
			hitPlayer: false,
			hitPlayers: new Set(),
			owner,
			color
		};
		this.shockwaves.push(sw);
		this.world.bus.emit("shockwave:spawn", sw);
		return sw;
	}
	update(dt, getScaleAt = null) {
		const world = this.world;
		const level = world.level;
		const players = world.players || [world.player];
		for (let i = this.list.length - 1; i >= 0; i--) {
			const p = this.list[i];
			const pdt = getScaleAt ? dt * getScaleAt(p.x, p.z) : dt;
			p.life -= pdt;
			if (p.gravity) p.vy -= p.gravity * pdt;
			if (p.kind === "fireorb" && p.life > 2.2) {
				let target = null;
				let bestD = Infinity;
				for (let k = 0; k < players.length; k++) {
					const pl = players[k];
					if (!pl.alive) continue;
					const d = Math.hypot(pl.x - p.x, pl.z - p.z);
					if (d < bestD) { bestD = d; target = pl; }
				}
				if (target) {
					const tx = target.x - p.x;
					const ty = target.y + 1.15 - p.y;
					const tz = target.z - p.z;
					const tLen = Math.hypot(tx, ty, tz) || 1;
					const curSpd = Math.hypot(p.vx, p.vy, p.vz) || 1;
					const pull = 1.65 * pdt;
					p.vx += (tx / tLen * curSpd - p.vx) * pull;
					p.vy += (ty / tLen * curSpd - p.vy) * pull;
					p.vz += (tz / tLen * curSpd - p.vz) * pull;
				}
			}
			const nx = p.x + p.vx * pdt;
			const ny = p.y + p.vy * pdt;
			const nz = p.z + p.vz * pdt;
			let hit = null;
			let hitPlayer = null;
			const hitR = p.kind === "crate" || p.kind === "barrel" ? .82 : p.kind === "stalactite" ? .72 : p.kind === "fireorb" ? .68 : .56;
			for (let k = 0; k < players.length; k++) {
				const pl = players[k];
				if (pl.alive && Math.hypot(nx - pl.x, nz - pl.z) < hitR && ny > pl.y && ny < pl.y + 1.85) {
					hit = "player";
					hitPlayer = pl;
					break;
				}
			}
			if (!hit) {
				const dx = nx - p.x;
				const dz = nz - p.z;
				const dist = Math.hypot(dx, dz);
				const wall = dist > 1e-6 ? level.castGrid(p.x, p.z, dx, dz, dist, p.y, (ny - p.y) / dist) : null;
				const sx = nx - p.x;
				const sy = ny - p.y;
				const sLen = Math.hypot(sx, sy, nz - p.z);
				const wall3 = sLen > 1e-6 ? world.physics.raycast(p.x, p.y, p.z, sx / sLen, sy / sLen, (nz - p.z) / sLen, sLen + .12) : null;
				if (wall) hit = {
					kind: "wall",
					nx: wall.nx,
					nz: wall.nz
				};
				else if (wall3) hit = {
					kind: wall3.kind,
					nx: wall3.nx,
					nz: wall3.nz
				};
				else if (ny <= level.floorAtForY(nx, nz, p.y, .05)) hit = { kind: "floor" };
				else if (ny >= level.ceilAtForY(nx, nz, p.y)) hit = { kind: "ceil" };
				if (!hit) {
					const list = world.enemies;
					for (let k = 0; k < list.length; k++) {
						const o = list[k];
						if (o === p.owner || !o.alive) continue;
						const by = o.y + (o.leapY || 0);
						const top = by + 1.9 * ENEMY_SCALE[o.type].scale;
						if (ny < by - .1 || ny > top) continue;
						const ddx = nx - o.x;
						const ddz = nz - o.z;
						const rr = o.radius + .12;
						if (ddx * ddx + ddz * ddz < rr * rr) {
							const dl = Math.hypot(ddx, ddz) || 1;
							hit = {
								kind: "enemy",
								nx: ddx / dl,
								nz: ddz / dl
							};
							break;
						}
					}
				}
				if (!hit && world.props && sLen > 1e-6) {
					const propHit = world.props.raycast(p.x, p.y, p.z, sx / sLen, sy / sLen, (nz - p.z) / sLen, sLen + .15, .08);
					if (propHit) {
						world.props.breakProp(propHit.prop, { x: sx / sLen, y: sy / sLen, z: (nz - p.z) / sLen }, p.owner === "player");
						hit = { kind: "prop", nx: propHit.nx, nz: propHit.nz };
					}
				}
			}
			if (hit || p.life <= 0) {
				if (hit === "player") {
					const knock = p.kind === "stalactite" ? 9 : p.kind === "crate" || p.kind === "barrel" ? 6 : 3.2;
					const dmgKind = p.kind === "stalactite" ? "stalactite" : "projectile";
					world.hurtPlayer(p.dmg, p.x - p.vx * .1, p.z - p.vz * .1, knock, p.owner, dmgKind, hitPlayer);
					if (p.kind === "crate" || p.kind === "barrel") world.bus.emit("crate:smash", { x: p.x, y: p.y, z: p.z });
					if (p.kind === "stalactite") {
						const st = typeof p.stalId === "number" ? world.stalactites?.find((q) => q.id === p.stalId) : null;
						if (st) { st.state = 3; st._shown = -1; }
						world.particles?.dust(p.x, p.y, p.z, 0, 1, 0, 14);
						world.bus.emit("stalactite:shatter", { x: p.x, y: p.y, z: p.z, r: p.stalR || .48 });
					}
				} else if (hit) {
					if (p.kind === "stalactite") {
						const st = typeof p.stalId === "number" ? world.stalactites?.find((q) => q.id === p.stalId) : null;
						const lava = level.lavaAt && level.lavaAt(nx, nz);
						if (st && hit.kind === "floor" && !lava) {
							// Bury the thrown stalactite tip-down into the floor so both player & Satan can grab it again
							const floor = level.floorAtForY(nx, nz, p.y + .6, .6);
							st.state = 4;
							st.x = nx;
							st.z = nz;
							st.fy = floor;
							st.holder = null;
							st._shown = -1;
							world.particles?.dust(nx, floor + .2, nz, 0, 1, 0, 14);
							world.bus.emit("stalactite:shatter", { x: nx, y: floor, z: nz, r: st.r });
						} else {
							if (st) { st.state = 3; st.holder = null; st._shown = -1; }
							world.particles?.dust(p.x, p.y, p.z, hit.nx || 0, 1, hit.nz || 0, 16);
							world.bus.emit("stalactite:shatter", { x: p.x, y: p.y, z: p.z, r: p.stalR || .48 });
						}
					} else {
						world.bus.emit("projectile:impact", {
							x: p.x,
							y: p.y,
							z: p.z,
							nx: hit.nx || 0,
							ny: hit.kind === "floor" ? 1 : hit.kind === "ceil" ? -1 : 0,
							nz: hit.nz || 0,
							kind: p.kind
						});
					}
				} else if (p.kind === "stalactite") {
					const st = typeof p.stalId === "number" ? world.stalactites?.find((q) => q.id === p.stalId) : null;
					if (st) { st.state = 3; st.holder = null; st._shown = -1; }
				}
				world.bus.emit("projectile:remove", p.id);
				this.list.splice(i, 1);
				continue;
			}
			p.x = nx;
			p.y = ny;
			p.z = nz;
		}
		for (let i = this.shockwaves.length - 1; i >= 0; i--) {
			const sw = this.shockwaves[i];
			const prevR = sw.radius;
			const swDt = getScaleAt ? dt * getScaleAt(sw.x, sw.z) : dt;
			sw.radius += sw.speed * swDt;
			for (let k = 0; k < players.length; k++) {
				const pl = players[k];
				if (!pl.alive || sw.hitPlayers.has(pl)) continue;
				const dist = Math.hypot(pl.x - sw.x, pl.z - sw.z);
				const heightAboveWave = pl.y - sw.y;
				if (dist >= prevR - .55 && dist <= sw.radius + .55 && heightAboveWave > -1.2 && heightAboveWave < .72) {
					sw.hitPlayers.add(pl);
					sw.hitPlayer = true;
					world.hurtPlayer(sw.dmg, sw.x, sw.z, 7.5, sw.owner, "shockwave", pl);
				}
			}
			if (world.props) {
				for (let k = world.props.list.length - 1; k >= 0; k--) {
					const pr = world.props.list[k];
					if (pr.held || pr.harpooned || pr.removed) continue;
					const dx = pr.x - sw.x;
					const dz = pr.z - sw.z;
					const dist = Math.hypot(dx, dz);
					if (dist >= prevR - .65 && dist <= sw.radius + .65 && Math.abs(pr.y - sw.y) < 1.6) {
						const dl = dist || 1;
						world.props.breakProp(pr, { x: dx / dl, y: .5, z: dz / dl });
					}
				}
			}
			if (sw.radius >= sw.maxRadius) {
				world.bus.emit("shockwave:remove", sw.id);
				this.shockwaves.splice(i, 1);
			}
		}
	}
};

export { ProjectileSim };
