// Loose crates and barrels lying around the levels. Large enemies pick them up and throw them at the player.
var PropSim = class {
	constructor(world) {
		this.world = world;
		this.list = [];
		this.nextId = 1;
	}
	reset() {
		this.list.length = 0;
	}
	spawn(kind, x, z, y) {
		const p = {
			id: this.nextId++,
			kind,
			x,
			y,
			z,
			rot: this.world.rng.range(0, 6.28),
			held: null,
			claimed: null
		};
		this.list.push(p);
		this.world.bus.emit("prop:spawn", p);
		return p;
	}
	remove(p) {
		const i = this.list.indexOf(p);
		if (i >= 0) this.list.splice(i, 1);
		this.world.bus.emit("prop:remove", p.id);
	}
	/** Closest free prop within range on about the same floor, with a clear line to it. */
	nearest(e, range) {
		let best = null;
		let bestD = range;
		for (const p of this.list) {
			if (p.held || p.claimed && p.claimed !== e) continue;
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
	update() {
		const w = this.world;
		const player = w.player;
		for (const p of this.list) {
			if (p.held) continue;
			// solid for the player and for walking enemies
			if (player.alive && Math.abs(player.y - p.y) < 1.1) this._push(player, p, player.radius, true);
			for (const e of w.enemies) {
				if (!e.alive || e.flung || e.exec || e.harpooned || (e.leapY || 0) > .3) continue;
				if (Math.abs(e.y - p.y) > 1.1 || e.thr) continue;
				this._push(e, p, e.radius, false);
			}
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
		const start = level.playerStart;
		const placed = [];
		const kinds = ["crate", "crate", "barrel"];
		const ok = (x, z) => {
			const cx = Math.floor(x / level.cell);
			const cz = Math.floor(z / level.cell);
			if (!level.inBounds(cx, cz) || level.isSolid(cx, cz) || !nav.isWalkable(cx, cz) || level.isPit(cx, cz)) return false;
			if (level.slopeDir[level.idx(cx, cz)] !== 0) return false;
			if (Math.hypot(x - start.x, z - start.z) < 7) return false;
			for (const q of placed) if (Math.hypot(x - q.x, z - q.z) < 2.2) return false;
			return true;
		};
		const add = (x, z, y) => {
			placed.push({ x, z });
			this.spawn(kinds[Math.floor(rng.float() * kinds.length) % kinds.length], x, z, y);
		};
		// a few next to every large enemy, so it always has something to throw
		for (const sp of enemySpecs) {
			if (sp.type !== "juggernaut") continue;
			let n = 0;
			for (let t = 0; t < 40 && n < 3; t++) {
				const a = rng.range(0, 6.28);
				const d = rng.range(2.5, 6.5);
				const x = sp.x + Math.cos(a) * d;
				const z = sp.z + Math.sin(a) * d;
				if (!ok(x, z) || Math.abs(level.floorAt(x, z) - (sp.y ?? level.floorAt(sp.x, sp.z))) > .6) continue;
				add(x, z, level.floorAt(x, z));
				n++;
			}
		}
		// scattered around the level
		let n = 0;
		const levels = level.subs ? level.subs.filter(Boolean).length : 1;
		for (let t = 0; t < 600 * levels * levels && n < 18 * levels; t++) {
			const x = rng.range(2, level.size * level.cell - 2);
			const z = rng.range(2, level.size * level.cell - 2);
			if (!ok(x, z)) continue;
			add(x, z, level.floorAt(x, z));
			n++;
		}
		// and some up on the raised walkways
		let m = 0;
		for (let t = 0; t < 80 * levels && m < 6 * levels && level.catwalks.length; t++) {
			const cw = level.catwalks[Math.floor(rng.float() * level.catwalks.length) % level.catwalks.length];
			if (cw.x1 - cw.x0 < 2 || cw.z1 - cw.z0 < 2) continue;
			const x = rng.range(cw.x0 + .8, cw.x1 - .8);
			const z = rng.range(cw.z0 + .8, cw.z1 - .8);
			const top = level.catwalkTopAt(cw, x, z, .3);
			if (top === null) continue;
			let close = false;
			for (const q of placed) if (Math.hypot(x - q.x, z - q.z) < 2.2) close = true;
			if (close) continue;
			add(x, z, top);
			m++;
		}
	}
};
export { PropSim };
