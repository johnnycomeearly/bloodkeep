import { ENEMY_SCALE, MAX_LEVEL } from "./constants.js";
// Loose crates and barrels lying around every level.
// Breakable by the shotgun, sword, and enemies; harpooning them back to the player yields shotgun ammo.
var NON_MELEE_ATTACKS = { shoot: 1, cast: 1, wavecast: 1, spit: 1, throw: 1, howl: 1, roar: 1, pound: 1, stun: 1, screech: 1 };
var HEAVY_SMASHERS = { satan: 1, fiend: 1, sasquatch: 1, juggernaut: 1 };
var PropSim = class {
	constructor(world) {
		this.world = world;
		this.list = [];
		this.nextId = 1;
	}
	reset() {
		this.list.length = 0;
	}
	spawn(kind, x, z, y, levelIndex = 1) {
		const maxHp = kind === "barrel" ? 24 : 18;
		const p = {
			id: this.nextId++,
			kind,
			x,
			y,
			z,
			rot: this.world.rng.range(0, 6.28),
			tilt: 0,
			hp: maxHp,
			maxHp,
			hitFlash: 0,
			enemyBump: 0,
			held: null,
			claimed: null,
			harpooned: false,
			removed: false,
			level: levelIndex
		};
		this.list.push(p);
		this.world.bus.emit("prop:spawn", p);
		return p;
	}
	remove(p) {
		p.removed = true;
		const i = this.list.indexOf(p);
		if (i >= 0) this.list.splice(i, 1);
		this.world.bus.emit("prop:remove", p.id);
	}
	/** World center and half-extents of a prop (accounts for props held overhead by a Juggernaut). */
	boundsOf(p) {
		const hh = p.kind === "barrel" ? .44 : .32;
		const hr = .34;
		if (p.held) {
			const e = p.held;
			const sc = ENEMY_SCALE[e.type].scale;
			return {
				cx: e.x - Math.sin(e.yaw) * .15,
				cy: e.y + (e.leapY || 0) + 1.9 * sc + .45,
				cz: e.z - Math.cos(e.yaw) * .15,
				hx: hr,
				hy: hh,
				hz: hr
			};
		}
		return {
			cx: p.x,
			cy: p.y + (p.kind === "barrel" ? .425 : .3),
			cz: p.z,
			hx: hr,
			hy: hh,
			hz: hr
		};
	}
	/** Ray-AABB intersection against active loose (or enemy-held) crates and barrels. */
	raycast(ox, oy, oz, dx, dy, dz, maxT, pad = 0) {
		let best = null;
		let bestT = maxT;
		const invX = Math.abs(dx) > 1e-8 ? 1 / dx : Infinity;
		const invY = Math.abs(dy) > 1e-8 ? 1 / dy : Infinity;
		const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : Infinity;
		for (const p of this.list) {
			if (p.removed || p.harpooned) continue;
			const b = this.boundsOf(p);
			const hx = b.hx + pad;
			const hy = b.hy + pad * .6;
			const hz = b.hz + pad;
			if (Math.abs(b.cx - ox) > bestT + hx + 1 || Math.abs(b.cz - oz) > bestT + hz + 1) continue;
			const minX = b.cx - hx, maxX = b.cx + hx;
			const minY = b.cy - hy, maxY = b.cy + hy;
			const minZ = b.cz - hz, maxZ = b.cz + hz;
			let tmin = 0;
			let tmax = bestT;
			let hitAxis = 0;
			let hitSign = 1;
			if (invX === Infinity) {
				if (ox < minX || ox > maxX) continue;
			} else {
				let t1 = (minX - ox) * invX;
				let t2 = (maxX - ox) * invX;
				let s = -1;
				if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
				if (t1 > tmin) { tmin = t1; hitAxis = 0; hitSign = s; }
				if (t2 < tmax) tmax = t2;
				if (tmin > tmax) continue;
			}
			if (invY === Infinity) {
				if (oy < minY || oy > maxY) continue;
			} else {
				let t1 = (minY - oy) * invY;
				let t2 = (maxY - oy) * invY;
				let s = -1;
				if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
				if (t1 > tmin) { tmin = t1; hitAxis = 1; hitSign = s; }
				if (t2 < tmax) tmax = t2;
				if (tmin > tmax) continue;
			}
			if (invZ === Infinity) {
				if (oz < minZ || oz > maxZ) continue;
			} else {
				let t1 = (minZ - oz) * invZ;
				let t2 = (maxZ - oz) * invZ;
				let s = -1;
				if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
				if (t1 > tmin) { tmin = t1; hitAxis = 2; hitSign = s; }
				if (t2 < tmax) tmax = t2;
				if (tmin > tmax) continue;
			}
			if (tmin <= 0 || tmin >= bestT) continue;
			bestT = tmin;
			best = {
				prop: p,
				t: tmin,
				px: ox + dx * tmin,
				py: oy + dy * tmin,
				pz: oz + dz * tmin,
				nx: hitAxis === 0 ? hitSign : 0,
				ny: hitAxis === 1 ? hitSign : 0,
				nz: hitAxis === 2 ? hitSign : 0
			};
		}
		return best;
	}
	/** Damage a crate or barrel; shatters it when hp hits 0. Returns true if broken. */
	damage(p, dmg, dir = null, hitPos = null, byPlayer = false) {
		if (!p || p.removed) return false;
		p.hp -= dmg;
		p.hitFlash = .14;
		const b = this.boundsOf(p);
		const hx = hitPos ? hitPos.px : b.cx;
		const hy = hitPos ? hitPos.py : b.cy;
		const hz = hitPos ? hitPos.pz : b.cz;
		const nx = hitPos ? hitPos.nx : (dir ? -dir.x : 0);
		const ny = hitPos ? hitPos.ny : .4;
		const nz = hitPos ? hitPos.nz : (dir ? -dir.z : 0);
		this.world.particles.dust(hx, hy, hz, nx, ny, nz, 2);
		if (p.hp <= 0) {
			this.breakProp(p, dir, byPlayer);
			return true;
		}
		return false;
	}
	/** Shatter a crate or barrel immediately with splinter burst & sound. */
	breakProp(p, dir = null, byPlayer = false) {
		if (!p || p.removed) return;
		const b = this.boundsOf(p);
		// release any enemy currently carrying or walking over to grab this prop
		if (p.held) {
			const e = p.held;
			p.held = null;
			if (e.thr && e.thr.prop === p) {
				e.thr = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
			if (e.satanTask && e.satanTask.prop === p) {
				e.satanTask.prop = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
		}
		if (p.claimed) {
			const e = p.claimed;
			p.claimed = null;
			if (e.thr && e.thr.prop === p) {
				e.thr = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
			if (e.satanTask && e.satanTask.prop === p) {
				e.satanTask.prop = null;
				e.throwArm = null;
				if (e.attackKind === "throw") e.attackKind = null;
			}
		}
		if (this.world.harpoon && this.world.harpoon.reelProp === p) {
			this.world.harpoon.reelProp = null;
		}
		p.harpooned = false;
		this.remove(p);
		const d = dir || { x: 0, y: .4, z: 0 };
		this.world.particles.dust(b.cx, b.cy, b.cz, d.x * .3, .6, d.z * .3, 6);
		this.world.particles.sparks(b.cx, b.cy, b.cz, d.x * .4, .6, d.z * .4, 8);
		this.world.bus.emit("crate:smash", {
			x: b.cx,
			y: b.cy,
			z: b.cz,
			kind: p.kind,
			dir: d
		});
		if (byPlayer && this.world.awardPropAmmo) this.world.awardPropAmmo(!!p._midAirCatch);
	}
	/** Closest free prop within range on about the same floor, with a clear line to it. */
	nearest(e, range) {
		let best = null;
		let bestD = range;
		for (const p of this.list) {
			if (p.removed || p.held || p.harpooned || p.claimed && p.claimed !== e) continue;
			if (Math.abs(p.y - e.y) > 1.2) continue;
			const d = Math.hypot(p.x - e.x, p.z - e.z);
			if (d >= bestD) continue;
			if (!this.world.physics.hasLOS(e.x, e.y + .7, e.z, p.x, p.y + .3, p.z)) continue;
			best = p;
			bestD = d;
		}
		return best;
	}
	/** An enemy died / was torn apart: whatever it was carrying falls to the floor. */
	dropHeld(e) {
		for (const p of this.list) {
			if (p.held === e) {
				p.held = null;
				p.x = e.x;
				p.z = e.z;
				p.y = e.y;
			}
			if (p.claimed === e) p.claimed = null;
		}
		e.thr = null;
		e.throwArm = null;
	}
	update(dt = 1 / 60) {
		const w = this.world;
		const player = w.player;
		for (let i = this.list.length - 1; i >= 0; i--) {
			const p = this.list[i];
			if (!p || p.removed) continue;
			if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
			if (p.held || p.harpooned) continue;
			let broken = false;
			let bumped = false;
			for (const e of w.enemies) {
				if (!e.alive || e.exec) continue;
				const ey = e.y + (e.leapY || 0);
				if (Math.abs(ey - p.y) > 1.5) continue;
				// let a Juggernaut or Satan walk up to and grab the prop it claimed without smashing it first
				if ((e.thr && e.thr.prop === p) || (e.satanTask && e.satanTask.prop === p)) continue;
				const dx = p.x - e.x;
				const dz = p.z - e.z;
				const dist = Math.hypot(dx, dz);
				const contactR = e.radius + .52;
				const meleeAtk = !!e.attackKind && !NON_MELEE_ATTACKS[e.attackKind];
				const fastOrAir = !!e.charging || !!e.flung || !!e.harpooned || (e.leapY || 0) > .25 || Math.hypot(e.vx || 0, e.vz || 0) > 5.2;
				// 1. Direct smash: charging, leaping, flung/swung, heavy boss/fiend/brute, or melee-attacking into prop
				if (dist < contactR && (fastOrAir || meleeAtk || (HEAVY_SMASHERS[e.type] && e.alert))) {
					const dl = dist || 1;
					this.breakProp(p, { x: dx / dl, y: .35, z: dz / dl }, !!(e.flung || e.harpooned));
					broken = true;
					break;
				}
				// 2. Melee swing reach in front of an attacking enemy
				if (meleeAtk && dist < e.radius + 1.4) {
					const fx = -Math.sin(e.yaw);
					const fz = -Math.cos(e.yaw);
					const dot = dist > 1e-3 ? (dx * fx + dz * fz) / dist : 1;
					if (dot > .1) {
						const dl = dist || 1;
						this.breakProp(p, { x: dx / dl, y: .35, z: dz / dl });
						broken = true;
						break;
					}
				}
				if (e.flung || e.harpooned || (e.leapY || 0) > .3 || Math.abs(e.y - p.y) > 1.1 || e.thr) continue;
				// 3. Alert enemies pushing against a prop break through it quickly so they never snag
				if (dist < e.radius + .42) {
					if (e.alert) {
						bumped = true;
						p.enemyBump = (p.enemyBump || 0) + dt;
						if (p.enemyBump >= .22) {
							const dl = dist || 1;
							this.breakProp(p, { x: dx / dl, y: .3, z: dz / dl });
							broken = true;
							break;
						}
					}
					this._push(e, p, e.radius, false);
				}
			}
			if (broken) continue;
			if (!bumped && p.enemyBump > 0) p.enemyBump = Math.max(0, p.enemyBump - dt * 2);
			// solid for the player
			if (player.alive && Math.abs(player.y - p.y) < 1.1) this._push(player, p, player.radius, true);
		}
	}
	_push(ent, p, radius, isPlayer) {
		const dx = ent.x - p.x;
		const dz = ent.z - p.z;
		const r = radius + .38;
		const d = Math.hypot(dx, dz);
		if (d >= r) return;
		const nx = d > 1e-4 ? dx / d : 1;
		const nz = d > 1e-4 ? dz / d : 0;
		ent.x = p.x + nx * r;
		ent.z = p.z + nz * r;
		const res = this.world.physics.resolve(ent.x, ent.z, radius, ent.y);
		ent.x = res.x;
		ent.z = res.z;
	}
	scatter(level, nav, enemySpecs) {
		const rng = this.world.rng;
		const cs = level.cell;
		const placed = [];
		const countsByLevel = {};
		const starts = [];
		const exits = [];
		const thrones = [];
		if (level.subs) {
			for (const sub of level.subs) {
				if (!sub) continue;
				if (sub.start) starts.push(sub.start);
				if (sub.exit) exits.push(sub.exit);
				if (sub.throne) thrones.push(sub.throne);
			}
		} else if (level.playerStart) {
			starts.push(level.playerStart);
		}
		const clearOfWorld = (x, z, y) => {
			for (const s of starts) if (Math.hypot(x - s.x, z - s.z) < 6 && Math.abs(y - (s.y ?? y)) < 3) return false;
			for (const ex of exits) if (Math.hypot(x - ex.x, z - ex.z) < 3.5 && Math.abs(y - (ex.y ?? y)) < 3) return false;
			for (const th of thrones) if (Math.hypot(x - th.x, z - th.z) < 10 && Math.abs(y - (th.y ?? y)) < 4) return false;
			for (const sp of level.props || []) {
				const r = Math.max(sp.w || 1.4, sp.d || 1.4) * .6 + .9;
				if (Math.hypot(x - sp.x, z - sp.z) < r && Math.abs(y - (sp.y ?? y)) < 1.5) return false;
			}
			for (const ob of level.obstacles || []) {
				if (y + .85 > ob.minY && y < ob.maxY - .05) {
					if (x > ob.x0 - .6 && x < ob.x1 + .6 && z > ob.z0 - .6 && z < ob.z1 + .6) return false;
				}
			}
			for (const q of placed) {
				if (Math.abs(y - q.y) < 1.8 && Math.hypot(x - q.x, z - q.z) < 2.2) return false;
			}
			return true;
		};
		const okFloor = (x, z) => {
			const cx = Math.floor(x / cs);
			const cz = Math.floor(z / cs);
			if (!level.inBounds(cx, cz) || level.isSolid(cx, cz) || !nav.isWalkable(cx, cz) || level.isPit(cx, cz)) return false;
			if (level.slopeDir[level.idx(cx, cz)] !== 0) return false;
			const y = level.floorAt(x, z);
			return clearOfWorld(x, z, y);
		};
		const pickKind = (lv) => {
			const c = countsByLevel[lv] || (countsByLevel[lv] = { crate: 0, barrel: 0 });
			// guarantee a random mix of both crates and barrels in every single level
			if (c.crate === 0 && c.barrel >= 2) return "crate";
			if (c.barrel === 0 && c.crate >= 2) return "barrel";
			return rng.float() < .52 ? "crate" : "barrel";
		};
		const add = (x, z, y, lv) => {
			const kind = pickKind(lv);
			const c = countsByLevel[lv] || (countsByLevel[lv] = { crate: 0, barrel: 0 });
			c[kind]++;
			placed.push({ x, z, y, level: lv });
			this.spawn(kind, x, z, y, lv);
		};
		// 1. Place a few near every Juggernaut and inside Satan's Pit so bosses always have crates & barrels to throw
		for (const sp of enemySpecs) {
			if (sp.type !== "juggernaut" && sp.type !== "satan") continue;
			const lv = sp.level || 1;
			const wantN = sp.type === "satan" ? 8 : 3;
			const minD = sp.type === "satan" ? 5.5 : 2.5;
			const maxD = sp.type === "satan" ? 30 : 6.5;
			let n = 0;
			for (let t = 0; t < 80 && n < wantN; t++) {
				const a = rng.range(0, 6.28);
				const d = rng.range(minD, maxD);
				const x = sp.x + Math.cos(a) * d;
				const z = sp.z + Math.sin(a) * d;
				if (sp.type === "satan" && !level.regionAt(x, z)?.arena) continue;
				if (!okFloor(x, z) || Math.abs(level.floorAt(x, z) - (sp.y ?? level.floorAt(sp.x, sp.z))) > .6) continue;
				add(x, z, level.floorAt(x, z), lv);
				n++;
			}
		}
		// 2. Scatter randomly inside EVERY level (1..MAX_LEVEL) so all 5 levels have crates and barrels
		const levelIds = level.subs ? level.subs.filter(Boolean).map((s) => s.index) : [1];
		const targets = { 1: 18, 2: 18, 3: 16, 4: 18, 5: 20 };
		for (const lv of levelIds) {
			const want = targets[lv] ?? 16;
			let count = 0;
			// Special handling for Level 3 (Moon Towers): place randomly on every tower floor & top deck + exit room
			if (level.towerLevel === lv && level.towers && level.towers.length) {
				for (const T of level.towers) {
					// Base floor of each tower (inside inner wall ring, away from ramps & braziers)
					let basePlaced = 0;
					for (let t = 0; t < 40 && basePlaced < 2; t++) {
						const a = rng.range(0, 6.28);
						const r = rng.range(1.6, Math.max(2.5, T.R - 3.6));
						const x = T.cx + Math.cos(a) * r;
						const z = T.cz + Math.sin(a) * r;
						if (Math.hypot(x - (T.cx - 3), z - (T.cz + 3)) < 1.8 || Math.hypot(x - (T.cx + 3), z - (T.cz - 3)) < 1.8) continue;
						if (!clearOfWorld(x, z, T.base)) continue;
						add(x, z, T.base, lv);
						basePlaced++;
						count++;
					}
					// Top deck of each tower (solid wooden deck catwalk at T.top)
					let topPlaced = 0;
					for (let t = 0; t < 40 && topPlaced < 2; t++) {
						const x = rng.range(T.cx - 5.5, T.cx + T.R - 3.5);
						const z = rng.range(T.cz - T.R + 3.5, T.cz + T.R - 3.5);
						if (Math.hypot(x - T.cx, z - T.cz) > T.R - 3.2) continue;
						if (Math.hypot(x - (T.cx + 4), z - (T.cz + 4)) < 1.8 || Math.hypot(x - (T.cx + 8), z - (T.cz - 6)) < 1.8) continue;
						// confirm there is a flat deck catwalk directly underneath at T.top
						let onDeck = false;
						for (const cw of level.catwalks) {
							if (cw.slope || Math.abs((cw.y0 ?? 0) - T.top) > .25) continue;
							if (x >= cw.x0 + .7 && x <= cw.x1 - .7 && z >= cw.z0 + .7 && z <= cw.z1 - .7) {
								onDeck = true;
								break;
							}
						}
						if (!onDeck || !clearOfWorld(x, z, T.top)) continue;
						add(x, z, T.top, lv);
						topPlaced++;
						count++;
					}
				}
			}
			// Floor placement across open regions of this level
			const regs = level.regions.filter((r) => (r.level ?? 1) === lv && !r.pit && !r.slope && !r.throne && !r.noWalls && r.w >= 3 && r.h >= 3);
			if (regs.length) {
				const weights = regs.map((r) => Math.max(1, r.w * r.h));
				const totalW = weights.reduce((a, b) => a + b, 0);
				for (let t = 0; t < 400 && count < want; t++) {
					let pick = rng.float() * totalW;
					let reg = regs[0];
					for (let k = 0; k < regs.length; k++) {
						pick -= weights[k];
						if (pick <= 0) { reg = regs[k]; break; }
					}
					const x = rng.range((reg.x + .45) * cs, (reg.x + reg.w - .45) * cs);
					const z = rng.range((reg.z + .45) * cs, (reg.z + reg.h - .45) * cs);
					if (!okFloor(x, z)) continue;
					add(x, z, level.floorAt(x, z), lv);
					count++;
				}
			}
			// Raised flat catwalks, cloud platforms, and Hell ledges belonging to this level
			const lvlCatwalks = level.catwalks.filter((cw) => {
				if (cw.slope || cw.cage) return false;
				if (cw.x1 - cw.x0 < 2.2 || cw.z1 - cw.z0 < 2.2) return false;
				const mx = (cw.x0 + cw.x1) * .5;
				const mz = (cw.z0 + cw.z1) * .5;
				const r = level.regionAt(mx, mz);
				return r && (r.level ?? 1) === lv;
			});
			const wantCw = lv === 4 ? 8 : lv === 3 ? 4 : 5;
			let cwCount = 0;
			for (let t = 0; t < 80 && cwCount < wantCw && lvlCatwalks.length; t++) {
				const cw = lvlCatwalks[Math.floor(rng.float() * lvlCatwalks.length) % lvlCatwalks.length];
				const x = rng.range(cw.x0 + .9, cw.x1 - .9);
				const z = rng.range(cw.z0 + .9, cw.z1 - .9);
				const top = level.catwalkTopAt(cw, x, z, .3);
				if (top === null) continue;
				if (!clearOfWorld(x, z, top)) continue;
				add(x, z, top, lv);
				cwCount++;
			}
		}
	}
};
export { PropSim };
