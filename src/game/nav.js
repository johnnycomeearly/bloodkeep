
// src/game/nav.ts
var DIRS8 = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1]
];
var MAX_STEP_DELTA = 1.25;
var NavGrid = class {
	constructor(level, physics) {
		this.lastCell = -1;
		this.age = 99;
		this.level = level;
		this.physics = physics;
		this.size = level.size;
		this.cell = level.cell;
		this.blocked = new Uint8Array(this.size * this.size);
		this.dist = new Int16Array(this.size * this.size);
		this.queue = new Int32Array(this.size * this.size);
		for (let z = 0; z < this.size; z++) for (let x = 0; x < this.size; x++) this.blocked[z * this.size + x] = level.isSolid(x, z) || level.isPit(x, z) ? 1 : 0;
		// level 3: the round tower wall is not grid cells; keep paths out of it (doorway tunnels stay open)
		if (level.towers.length) for (let z = 0; z < this.size; z++) for (let x = 0; x < this.size; x++) {
			const wx = (x + .5) * this.cell, wz = (z + .5) * this.cell;
			if (level.inTowerShell(wx, wz)) this.blocked[z * this.size + x] = 1;
		}
		for (const ob of level.obstacles) {
			if (!ob.cover) continue;
			for (let cz = Math.floor(ob.z0 / this.cell); cz <= Math.floor((ob.z1 - .01) / this.cell); cz++) for (let cx = Math.floor(ob.x0 / this.cell); cx <= Math.floor((ob.x1 - .01) / this.cell); cx++) if (level.inBounds(cx, cz)) this.blocked[cz * this.size + cx] = 1;
		}
		for (const p of level.props) {
			if (!p.solid) continue;
			const hw = (p.w || 1.2) * .5;
			const hd = (p.d || 1.2) * .5;
			if (hw > 1 || hd > 1) {
				const cx = Math.floor(p.x / this.cell);
				const cz = Math.floor(p.z / this.cell);
				if (level.inBounds(cx, cz)) this.blocked[cz * this.size + cx] = 1;
			}
		}
	}
	_canStep(ax, az, bx, bz) {
		const fA = this.level.floorAtCell(ax, az);
		const fB = this.level.floorAtCell(bx, bz);
		return Math.abs(fB - fA) <= MAX_STEP_DELTA;
	}
	isWalkable(cx, cz) {
		if (!this.level.inBounds(cx, cz)) return false;
		return this.blocked[cz * this.size + cx] === 0;
	}
	tick(dt) {
		this.age += dt;
	}
	ensureField(tx, tz) {
		const gx = Math.floor(tx / this.cell);
		const gz = Math.floor(tz / this.cell);
		if (!this.level.inBounds(gx, gz)) return;
		const key = gz * this.size + gx;
		if (key === this.lastCell && this.age < .25) return;
		this.lastCell = key;
		this.age = 0;
		const S = this.size;
		const dist = this.dist;
		const blocked = this.blocked;
		const q = this.queue;
		dist.fill(-1);
		let sx = gx;
		let sz = gz;
		if (blocked[key]) outer: for (let r = 1; r <= 3; r++) for (const [dx, dz] of DIRS8) {
			const nx = gx + dx * r;
			const nz = gz + dz * r;
			if (this.level.inBounds(nx, nz) && !blocked[nz * S + nx]) {
				sx = nx;
				sz = nz;
				break outer;
			}
		}
		const start = sz * S + sx;
		if (blocked[start]) return;
		dist[start] = 0;
		let head = 0;
		let tail = 0;
		q[tail++] = start;
		while (head < tail) {
			const cur = q[head++];
			const cx = cur % S;
			const cz = (cur - cx) / S;
			const nd = dist[cur] + 1;
			for (const [dx, dz] of DIRS8) {
				const nx = cx + dx;
				const nz = cz + dz;
				if (nx < 0 || nz < 0 || nx >= S || nz >= S) continue;
				const ni = nz * S + nx;
				if (blocked[ni] || dist[ni] >= 0) continue;
				if (!this._canStep(cx, cz, nx, nz)) continue;
				if (dx && dz) {
					if (blocked[cz * S + nx] || blocked[nz * S + cx]) continue;
					if (!this._canStep(cx, cz, nx, cz) || !this._canStep(cx, cz, cx, nz)) continue;
				}
				dist[ni] = nd;
				q[tail++] = ni;
			}
		}
	}
	steer(x, z, tx, tz, radius, feetY = 0) {
		const dx = tx - x;
		const dz = tz - z;
		const d = Math.hypot(dx, dz);
		if (d < .05) return null;
		if (this.physics.sweepClear(x, z, dx, dz, Math.min(d, 16), radius, feetY, true)) return {
			x: dx / d,
			z: dz / d
		};
		this.ensureField(tx, tz);
		const S = this.size;
		const cs = this.cell;
		let cx = Math.floor(x / cs);
		let cz = Math.floor(z / cs);
		if (!this.level.inBounds(cx, cz)) return null;
		let bestD = this.dist[cz * S + cx];
		if (bestD < 0) bestD = 9999;
		let bestX = cx;
		let bestZ = cz;
		for (const [ox, oz] of DIRS8) {
			const nx = cx + ox;
			const nz = cz + oz;
			if (nx < 0 || nz < 0 || nx >= S || nz >= S) continue;
			if (!this._canStep(cx, cz, nx, nz)) continue;
			if (ox && oz && (this.blocked[cz * S + nx] || this.blocked[nz * S + cx])) continue;
			const nd = this.dist[nz * S + nx];
			if (nd >= 0 && nd < bestD) {
				bestD = nd;
				bestX = nx;
				bestZ = nz;
			}
		}
		if (bestX === cx && bestZ === cz) return null;
		let wx = (bestX + .5) * cs;
		let wz = (bestZ + .5) * cs;
		for (const [ox, oz] of DIRS8) {
			const nx = bestX + ox;
			const nz = bestZ + oz;
			if (nx < 0 || nz < 0 || nx >= S || nz >= S) continue;
			if (this.dist[nz * S + nx] === bestD - 1 && this._canStep(bestX, bestZ, nx, nz)) {
				const lx = (nx + .5) * cs;
				const lz = (nz + .5) * cs;
				if (this.physics.sweepClear(x, z, lx - x, lz - z, Math.hypot(lx - x, lz - z), radius, feetY, true)) {
					wx = lx;
					wz = lz;
				}
				break;
			}
		}
		const sx = wx - x;
		const sz = wz - z;
		const sl = Math.hypot(sx, sz) || 1;
		return {
			x: sx / sl,
			z: sz / sl
		};
	}
	pathDistance(x0, z0, x1, z1) {
		this.ensureField(x1, z1);
		const cx = Math.floor(x0 / this.cell);
		const cz = Math.floor(z0 / this.cell);
		if (!this.level.inBounds(cx, cz)) return Infinity;
		const steps = this.dist[cz * this.size + cx];
		return steps >= 0 ? steps * this.cell : Infinity;
	}
};

export { DIRS8, MAX_STEP_DELTA, NavGrid };
