import { CELL_SIZE, LEVEL_INFO } from "./constants.js";
import { generateLevel } from "./generator.js";
// src/game/rng.ts
/** Smooth value noise 0..1 (for lava shores and the lumpy hell ceiling), the same in game and drawing code. */
function hashNoise2(ix, iz) {
	let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smoothNoise2(x, z) {
	const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
	const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
	const a = hashNoise2(ix, iz), b = hashNoise2(ix + 1, iz), c = hashNoise2(ix, iz + 1), d = hashNoise2(ix + 1, iz + 1);
	return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
var Rng = class {
	constructor(seed = 1) {
		this.s = seed >>> 0;
	}
	next() {
		let t = this.s += 1831565813;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	}
	float() {
		return this.next();
	}
	range(min, max) {
		return min + (max - min) * this.next();
	}
	int(min, max) {
		return Math.floor(this.range(min, max + 1));
	}
	sign() {
		return this.next() < .5 ? -1 : 1;
	}
	pick(items) {
		return items[Math.floor(this.next() * items.length)];
	}
};
/** height of the iron-bar cage roof above a tower bridge / walkway floor */
var CAGE_H = 3.6;
function slopeCode(dir) {
	if (dir === "N") return 1;
	if (dir === "S") return 2;
	if (dir === "E") return 3;
	if (dir === "W") return 4;
	return 0;
}
var Level = class {
	constructor(index = 1, seed = 1) {
		this.index = index;
		this.seed = seed;
		this.info = LEVEL_INFO[index] || LEVEL_INFO[1];
		this.size = 82;
		this.cell = CELL_SIZE;
		this.grid = /* @__PURE__ */ new Uint8Array(6724);
		this.floorY = /* @__PURE__ */ new Float32Array(6724);
		this.floorStartY = /* @__PURE__ */ new Float32Array(6724);
		this.floorEndY = /* @__PURE__ */ new Float32Array(6724);
		this.slopeDir = /* @__PURE__ */ new Uint8Array(6724);
		this.isStairsCell = /* @__PURE__ */ new Uint8Array(6724);
		this.ceil = /* @__PURE__ */ new Float32Array(6724);
		this.outdoor = /* @__PURE__ */ new Uint8Array(6724);
		this.pit = /* @__PURE__ */ new Uint8Array(6724);
		this.theme = new Array(6724).fill("stone");
		this.regionOf = new Array(6724).fill(null);
		this.regions = [];
		this.boneSpots = [];
		this.forest = index === 2;
		this.towers = [];
		this.towerBridges = [];
		this.temples = [];
		this.catwalks = [];
		this.obstacles = [];
		this.torches = [];
		this.props = [];
		this.enemySpawns = [];
		this.pickupSpawns = [];
		this.bloodPits = [];
		this.pitSpikes = [];
		this.impaled = [];
		this.playerStart = {
			x: 0,
			y: 0,
			z: 0,
			yaw: 0
		};
		this.exit = {
			x: 0,
			y: 0,
			z: 0,
			cx: 0,
			cz: 0,
			nx: 0,
			nz: 1
		};
		this.grid.fill(1);
		this.ceil.fill(6);
		this.floorY.fill(0);
		this.floorStartY.fill(0);
		this.floorEndY.fill(0);
		this._build();
	}
	idx(cx, cz) {
		return cz * this.size + cx;
	}
	inBounds(cx, cz) {
		return cx >= 0 && cz >= 0 && cx < this.size && cz < this.size;
	}
	isSolid(cx, cz) {
		if (!this.inBounds(cx, cz)) return true;
		return this.grid[this.idx(cx, cz)] === 1;
	}
	isPit(cx, cz) {
		if (!this.inBounds(cx, cz)) return false;
		return this.pit[this.idx(cx, cz)] === 1;
	}
	isOutdoor(cx, cz) {
		if (!this.inBounds(cx, cz)) return false;
		return this.outdoor[this.idx(cx, cz)] === 1;
	}
	isOutdoorAt(x, z) {
		const cx = Math.floor(x / this.cell);
		const cz = Math.floor(z / this.cell);
		return this.isOutdoor(cx, cz);
	}
	isPitAt(x, z) {
		const cx = Math.floor(x / this.cell);
		const cz = Math.floor(z / this.cell);
		if (!this.isPit(cx, cz)) return false;
		// hell: lava pools have round, wobbly shores inside their cells; the rock shore is solid ground
		if (this.isLavaCell(cx, cz)) return this.lavaAt(x, z);
		return true;
	}
	// ---------------- hell: lumpy rock ceiling + stalactites ----------------
	/** The region object a cell belongs to (cached id -> region map). */
	regionObjAt(cx, cz) {
		if (!this.inBounds(cx, cz)) return null;
		const id = this.regionOf[this.idx(cx, cz)];
		if (!id) return null;
		if (!this._regionById || this._regionById.size !== this.regions.length) this._regionById = new Map(this.regions.map((r) => [r.id, r]));
		return this._regionById.get(id) || null;
	}
	/** Does this hell cell get a lumpy ceiling? Returns its room height (ceiling - region floor) or 0. */
	hellCeilRoom(cx, cz) {
		if (!this.inBounds(cx, cz) || this.isSolid(cx, cz)) return 0;
		const i = this.idx(cx, cz);
		if (this.outdoor[i] === 1 || this.theme[i] !== "hell") return 0;
		const r = this.regionObjAt(cx, cz);
		const h = this.ceil[i] - (r ? r.floor ?? 0 : this.floorY[i]);
		return h >= 4.5 ? h : 0;
	}
	/** How far the rock ceiling bulges down at (x, z) (0 outside hell). Bigger lumps under higher ceilings. */
	hellCeilDrop(x, z) {
		const room = this.hellCeilRoom(Math.floor(x / this.cell), Math.floor(z / this.cell));
		if (!room) return 0;
		const amp = Math.min(3.2, (room - 3.5) * .3);
		const n = smoothNoise2(x * .17 + 31, z * .17 - 7) * .55 + smoothNoise2(x * .47 - 3, z * .47 + 11) * .3 + smoothNoise2(x * 1.25, z * 1.25) * .15;
		return amp * Math.max(0, n * 1.35 - .2);
	}
	/** Hanging rock spikes on hell ceilings: {id, x, z, top, len, r, drops}. Their tips always stay well above head
	* height of someone walking; some break off and fall when you walk underneath (`drops`). Same every time per seed. */
	hellStalactites() {
		if (this._stalactites) return this._stalactites;
		const out = [];
		const rng = new Rng(((this.seed || 1) ^ 0x2c1b3c6d) >>> 0 || 5);
		for (let cz = 0; cz < this.size; cz++) for (let cx = 0; cx < this.size; cx++) {
			const room = this.hellCeilRoom(cx, cz);
			if (!room) continue;
			if (rng.next() > Math.min(.3, .08 + room * .008)) continue;
			const n = 1 + Math.floor(rng.next() * 2);
			const r0 = this.regionObjAt(cx, cz), floor = r0 ? r0.floor ?? 0 : this.floorY[this.idx(cx, cz)];
			for (let k = 0; k < n; k++) {
				const x = (cx + .15 + rng.next() * .7) * this.cell, z = (cz + .15 + rng.next() * .7) * this.cell;
				const top = this.ceil[this.idx(cx, cz)] - this.hellCeilDrop(x, z);
				const maxLen = Math.min(5, top - floor - 2.7);
				if (maxLen < .7) continue;
				const len = .7 + rng.next() * (maxLen - .7) * (rng.next() < .3 ? 1 : .55);
				out.push({ id: out.length, x, z, top: top + .25, len: len + .25, r: .14 + len * .13 + rng.next() * .12, drops: rng.next() < .18 });
			}
		}
		return (this._stalactites = out);
	}
	// ---------------- hell: irregular, round-edged lava pools ----------------
	/** Cells of lava pits (lazy, built from the lava `bloodPits`), plus each cell's shore height. */
	_lavaCells() {
		if (this._lavaM !== undefined) return this._lavaM;
		const rects = (this.bloodPits || []).filter((b) => b.lava);
		if (!rects.length) return (this._lavaM = null);
		const m = new Uint8Array(this.size * this.size), shore = new Float32Array(this.size * this.size);
		for (const b of rects) {
			for (let cz = Math.round(b.z0 / this.cell); cz < Math.round(b.z1 / this.cell); cz++) for (let cx = Math.round(b.x0 / this.cell); cx < Math.round(b.x1 / this.cell); cx++) {
				if (!this.inBounds(cx, cz)) continue;
				m[this.idx(cx, cz)] = 1;
				shore[this.idx(cx, cz)] = b.y + 1.6;
			}
		}
		this._lavaShoreY = shore;
		return (this._lavaM = m);
	}
	isLavaCell(cx, cz) {
		const m = this._lavaCells();
		return !!m && this.inBounds(cx, cz) && m[this.idx(cx, cz)] === 1;
	}
	/** 0..1: how much of the 4.2 m square around (x, z) is lava cells (smooth, rounds off every corner). */
	lavaField(x, z) {
		const m = this._lavaCells();
		if (!m) return 0;
		const cs = this.cell, r = 2.1, x0 = x - r, x1 = x + r, z0 = z - r, z1 = z + r;
		let area = 0;
		for (let cz = Math.floor(z0 / cs); cz <= Math.floor(z1 / cs); cz++) for (let cx = Math.floor(x0 / cs); cx <= Math.floor(x1 / cs); cx++) {
			if (!this.inBounds(cx, cz) || m[this.idx(cx, cz)] !== 1) continue;
			const ox = Math.min(x1, (cx + 1) * cs) - Math.max(x0, cx * cs), oz = Math.min(z1, (cz + 1) * cs) - Math.max(z0, cz * cs);
			if (ox > 0 && oz > 0) area += ox * oz;
		}
		return area / (4 * r * r);
	}
	/** Where the lava's edge sits: the field level that counts as lava, wobbling along the shore (per run). */
	lavaEdge(x, z) {
		const sd = (this.seed || 1) % 997;
		const n = smoothNoise2(x * .23 + sd, z * .23 - sd) * .7 + smoothNoise2(x * .61 - sd, z * .61 + sd * .5) * .3;
		// never below .54: the lava stays inside its own cells (a rock lip is left along their edges)
		return Math.max(.54, .52 + (n - .5) * .5);
	}
	/** Height of the molten surface at (x, z) (0.3 m under the shore), or null where there is no lava. */
	lavaSurfaceAt(x, z) {
		if (!this.lavaAt(x, z)) return null;
		return this._lavaShoreY[this.idx(Math.floor(x / this.cell), Math.floor(z / this.cell))] - .3;
	}
	/** Is (x, z) molten lava (inside a lava cell AND inside the pool's round wobbly shore)? */
	lavaAt(x, z) {
		const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
		if (!this.isLavaCell(cx, cz)) return false;
		return this.lavaField(x, z) > this.lavaEdge(x, z);
	}
	/** The first tower (or null): kept for code that only asks "is this the tower level?". */
	get tower() {
		return this.towers.length ? this.towers[0] : null;
	}
	isSolidAt(x, z) {
		if (this.towers.length && this.inTowerShell(x, z)) return true;
		return this.isSolid(Math.floor(x / this.cell), Math.floor(z / this.cell));
	}
	/** Is this spot part of the Moon Tower level (tower, its side rooms and bridges)? */
	inTowerArea(x, z) {
		if (!this.towers.length) return false;
		if (!this.subs) return true;
		const r = this.regionAt(x, z);
		if (r) return r.level === this.towerLevel;
		return this.towers.some((T) => Math.hypot(x - T.cx, z - T.cz) < T.ROUT + 2);
	}
	// ---------------- level 3: the round tower wall (not grid cells) ----------------
	/** Is (x, z[, feet y]) inside one of the doorway tunnels through the tower wall? */
	towerOpenAt(x, z, y, only = null) {
		for (const T of only ? [only] : this.towers) for (const d of T.doors) {
			const rel = d.ax === "x" ? z - T.cz : x - T.cx;
			if (Math.abs(rel - d.t) > d.half) continue;
			const out = d.ax === "x" ? (x - T.cx) * d.sgn : (z - T.cz) * d.sgn;
			if (out < 0) continue;
			if (y !== undefined && (y < d.y0 - .25 || y > d.y1 - 1)) continue;
			return true;
		}
		return false;
	}
	/** Solid tower masonry: the wall ring itself, plus the open grid cells left between the wall and the side rooms. */
	inTowerShell(x, z, y, pad = 0) {
		// inside any tower's room: open; inside any tower's wall ring: solid unless a doorway
		let ring = null;
		for (const T of this.towers) {
			const d = Math.hypot(x - T.cx, z - T.cz);
			if (d <= T.R - pad) return false;
			if (d < T.ROUT + pad) ring = T;
		}
		if (!ring) {
			// grid cells of a tower that lie outside its wall ring are solid masonry too
			const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
			const r = this.inBounds(cx, cz) ? this.regionOf[this.idx(cx, cz)] : null;
			if (!r || !this._towerCellIds.has(r)) return false;
		}
		return !this.towerOpenAt(x, z, y);
	}
	/** First hit of a horizontal ray with the round wall (null if none before maxT). dx/dz must be normalised. */
	towerRayHit(ox, oz, dx, dz, maxT, oy, dyh) {
		let best = null;
		for (const T of this.towers) {
		const px = ox - T.cx, pz = oz - T.cz;
		for (const R of [T.R, T.ROUT]) {
			const b = px * dx + pz * dz;
			const c = px * px + pz * pz - R * R;
			const disc = b * b - c;
			if (disc < 0) continue;
			const sq = Math.sqrt(disc);
			for (const t of [-b - sq, -b + sq]) {
				if (t <= 1e-4 || t > maxT || best && t >= best.t) continue;
				const hx = px + dx * t, hz = pz + dz * t;
				const y = oy === undefined ? undefined : oy + dyh * t;
				if (this.towerOpenAt(hx + T.cx, hz + T.cz, y, T)) continue;
				let nx = hx / R, nz = hz / R;
				if (dx * nx + dz * nz > 0) {
					nx = -nx;
					nz = -nz;
				}
				best = { t, x: hx + T.cx, z: hz + T.cz, nx, nz, cx: Math.floor((hx + T.cx) / this.cell), cz: Math.floor((hz + T.cz) / this.cell), tower: true };
			}
		}
		}
		return best;
	}
	cellCenter(cx, cz) {
		return {
			x: (cx + .5) * this.cell,
			z: (cz + .5) * this.cell
		};
	}
	floorAtCell(cx, cz) {
		if (!this.inBounds(cx, cz)) return 0;
		return this.floorY[this.idx(cx, cz)];
	}
	floorAt(x, z) {
		const cx = Math.floor(x / this.cell);
		const cz = Math.floor(z / this.cell);
		if (!this.inBounds(cx, cz)) return 0;
		const i = this.idx(cx, cz);
		// hell: the rock shore of a lava pool (inside a lava cell, outside the lava itself) is solid ground
		if (this.pit[i] === 1 && this.isLavaCell(cx, cz) && !this.lavaAt(x, z)) return this._lavaShoreY[i];
		const s = this.slopeDir[i];
		if (s === 0) return this.floorY[i];
		const y0 = this.floorStartY[i];
		const y1 = this.floorEndY[i];
		const fx = Math.max(0, Math.min(1, (x - cx * this.cell) / this.cell));
		const fz = Math.max(0, Math.min(1, (z - cz * this.cell) / this.cell));
		if (s === 1) return y0 + (y1 - y0) * (1 - fz);
		if (s === 2) return y0 + (y1 - y0) * fz;
		if (s === 3) return y0 + (y1 - y0) * fx;
		if (s === 4) return y0 + (y1 - y0) * (1 - fx);
		return this.floorY[i];
	}
	/**
	* Top surface Y of a specific overhead catwalk / ramp at (x, z), or null if outside its footprint.
	*/
	catwalkTopAt(cw, x, z, pad = 0) {
		if (x < cw.x0 - pad || x > cw.x1 + pad || z < cw.z0 - pad || z > cw.z1 + pad) return null;
		if (cw.slope === 0) return cw.y0;
		const fx = Math.max(0, Math.min(1, (x - cw.x0) / Math.max(.01, cw.x1 - cw.x0)));
		const fz = Math.max(0, Math.min(1, (z - cw.z0) / Math.max(.01, cw.z1 - cw.z0)));
		if (cw.slope === 1) return cw.y0 + (cw.y1 - cw.y0) * (1 - fz);
		if (cw.slope === 2) return cw.y0 + (cw.y1 - cw.y0) * fz;
		if (cw.slope === 3) return cw.y0 + (cw.y1 - cw.y0) * fx;
		if (cw.slope === 4) return cw.y0 + (cw.y1 - cw.y0) * (1 - fx);
		return cw.y0;
	}
	/** Height of the solid decorative temple roof (dome or pediment) at (x, z), or null outside it. */
	templeSurfaceAt(t, x, z) {
		if (!t || !t.roofType) return null;
		if (t.roofType === "dome") {
			const dx = x - t.cx, dz = z - t.cz, R2 = t.domeR * t.domeR, d2 = dx * dx + dz * dz;
			if (d2 > R2) return null;
			return t.domeBase + Math.sqrt(Math.max(0, R2 - d2));
		}
		const u = t.alongX ? z - t.cz : x - t.cx;
		const v = t.alongX ? x - t.cx : z - t.cz;
		const hu = Math.abs(u), hv = Math.abs(v), hs = t.span * .5;
		if (hu > hs || hv > t.len * .5) return null;
		return t.roofBase + t.hh * (1 - hu / hs);
	}
	/**
	* Compute and cache walkable rooftop surfaces + SOLID MASS wall-top heights (shared by physics & visuals).
	* Includes Castle/stone indoor roofs, SOLID MASS exterior wall tops, and Level 3's Moon Throne pitched wooden roof.
	* Excludes Hell caverns, Forest canopies, Heaven clouds, round towers, and outer solid void cells.
	*/
	ensureRoofGrid() {
		if (this._roofTop) return this._roofTop;
		const N = this.size;
		const cs = this.cell;
		const total = N * N;
		const H = new Float32Array(total).fill(NaN);
		const base = new Float32Array(total).fill(NaN);
		const keyOf = new Array(total);
		const skip = new Uint8Array(total);
		const roofTop = new Float32Array(total).fill(NaN);
		const roofTheme = new Array(total);
		const cloudyIds = new Set(this.regions.filter((r) => r.cloudy).map((r) => r.id));
		this._bridgeIds ||= new Set(this.regions.filter((r) => r.bridge).map((r) => r.id));
		this._towerCellIds ||= new Set(this.regions.filter((r) => r.noWalls).map((r) => r.id));
		const towerOpen = (j, x, z) => {
			if (!this.towers || !this.towers.length) return false;
			const id = this.regionOf[j];
			if (this._towerCellIds.has(id) || this._bridgeIds.has(id)) return true;
			return this.towers.some((T) => Math.hypot(x - T.cx, z - T.cz) < T.ROUT + 3);
		};
		const ownScenery = (j, x, z) => {
			const id = this.regionOf[j];
			return this.theme[j] === "forest" || cloudyIds.has(id) || id === "L3:exit_room" || id === "L3:tw_exit_corr" || id === "tw_exit_corr" || towerOpen(j, x, z);
		};
		const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
		for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
			const i = this.idx(cx, cz);
			if (!this.isSolid(cx, cz)) continue;
			if (towerOpen(i, (cx + .5) * cs, (cz + .5) * cs)) { skip[i] = 1; continue; }
			let top = -1e9, lo = 1e9, th = null;
			for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
				const nx = cx + a, nz = cz + b;
				if (!this.inBounds(nx, nz) || this.isSolid(nx, nz)) continue;
				const j = this.idx(nx, nz);
				if (ownScenery(j, (nx + .5) * cs, (nz + .5) * cs)) { skip[i] = 1; break; }
				const t = this.wallTopAt(nx, nz);
				if (t > top) { top = t; th = this.theme[j]; }
				lo = Math.min(lo, this.floorY[j]);
			}
			if (skip[i] || th === null) continue;
			H[i] = top;
			base[i] = lo;
			keyOf[i] = "wall_" + th;
		}
		for (let pass = 0; pass < 2; pass++) {
			const add = [];
			for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
				const i = this.idx(cx, cz);
				if (!this.isSolid(cx, cz) || skip[i] || !Number.isNaN(H[i])) continue;
				let n = 0, top = -1e9, lo = 1e9, key = null;
				for (const [a, b] of dirs) {
					const nx = cx + a, nz = cz + b;
					if (!this.inBounds(nx, nz)) continue;
					const j = this.idx(nx, nz);
					if (Number.isNaN(H[j])) continue;
					n++;
					if (H[j] > top) { top = H[j]; key = keyOf[j]; }
					lo = Math.min(lo, base[j]);
				}
				if (n >= 2) add.push([i, top, lo, key]);
			}
			for (const [i, top, lo, key] of add) { H[i] = top; base[i] = lo; keyOf[i] = key; }
		}
		for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
			const i = this.idx(cx, cz);
			if (this.isSolid(cx, cz)) {
				if (Number.isNaN(H[i])) continue;
				const th = keyOf[i] ? keyOf[i].slice(5) : "stone";
				if (th === "hell" || th === "rock" || th === "forest") continue;
				roofTop[i] = H[i] + .03;
				roofTheme[i] = th === "courtyard" ? "stone" : th;
			} else {
				if (this.outdoor[i] === 1) continue;
				const th = this.theme[i];
				const id = this.regionOf[i];
				if (th === "forest" || th === "hell" || th === "rock") continue;
				if (cloudyIds.has(id) || this._towerCellIds.has(id) || this._bridgeIds.has(id)) continue;
				if (id === "L3:exit_room") continue;
				const reg = this.regionObjAt(cx, cz);
				if (reg && reg.level === 5) continue;
				const midX = (cx + .5) * cs, midZ = (cz + .5) * cs;
				if (this.towers && this.towers.length && this.towers.some((T) => Math.hypot(midX - T.cx, midZ - T.cz) < T.ROUT + 1)) continue;
				roofTop[i] = this.wallTopAt(cx, cz) + .03;
				roofTheme[i] = th === "courtyard" ? "stone" : th;
			}
		}
		const exitRoom = this.regions.find((r) => r.level === 3 && (r.id === "L3:exit_room" || r.id === "exit_room"));
		if (exitRoom) {
			const xW = exitRoom.x * cs - .5, xE = (exitRoom.x + exitRoom.w) * cs + .5;
			const zN = exitRoom.z * cs - .05, zS = (exitRoom.z + exitRoom.h) * cs + .5;
			const yT = exitRoom.ceil + .3;
			const o = .9, xM = (xW + xE) * .5, rH = Math.min(9, (xE - xW) * .22);
			const run = xM - xW, eave = yT - o * rH / run, ridge = yT + rH;
			this._exitHouse = { xW, xE, zN, zS, yT, rx0: xW - o, rx1: xE + o, rN: zN - o, rS: zS + o, xM, H: rH, run, eave, ridge };
		} else this._exitHouse = null;
		this._roofMassH = H;
		this._roofMassBase = base;
		this._roofMassKey = keyOf;
		this._roofMassSkip = skip;
		this._roofTop = roofTop;
		this._roofTheme = roofTheme;
		return roofTop;
	}
	/** Walkable grid roof Y at cell (cx, cz), or null if no walkable grid roof exists there. */
	roofTopAt(cx, cz) {
		if (!this.inBounds(cx, cz)) return null;
		const rt = this._roofTop || this.ensureRoofGrid();
		const v = rt[this.idx(cx, cz)];
		return Number.isNaN(v) ? null : v;
	}
	/** Pitched wooden roof height on Level 3's Moon Throne exit house at (x, z), or null outside it. */
	exitHouseRoofAt(x, z) {
		if (this._roofTop === undefined) this.ensureRoofGrid();
		const eh = this._exitHouse;
		if (!eh) return null;
		if (x < eh.rx0 || x > eh.rx1 || z < eh.rN || z > eh.rS) return null;
		return eh.ridge - Math.abs(x - eh.xM) * (eh.H / eh.run);
	}
	/** Walkable roof height at world (x, z), or null if no walkable roof exists there. */
	roofAt(x, z) {
		const ehY = this.exitHouseRoofAt(x, z);
		if (ehY !== null) return ehY;
		return this.roofTopAt(Math.floor(x / this.cell), Math.floor(z / this.cell));
	}
	/** True when feetY is on top of (or flying above) a walkable roof at (x, z). */
	isOnRoofAt(x, z, feetY) {
		const ry = this.roofAt(x, z);
		return ry !== null && feetY >= ry - .45;
	}
	/** True when (x, z, feetY) is open to the sky (either an outdoor cell or atop a walkable roof). */
	isSkyOpenAt(x, z, feetY) {
		return this.isOutdoorAt(x, z) || this.isOnRoofAt(x, z, feetY);
	}
	/**
	* Height-aware walkable floor query supporting multi-story overhead catwalks, ramps, stairs, obstacle tops, and rooftops.
	*/
	floorAtForY(x, z, feetY, stepHeight = .95) {
		let best = this.floorAt(x, z);
		const ry = this.roofAt(x, z);
		if (ry !== null && ry <= feetY + stepHeight && ry > best) best = ry;
		for (let i = 0; i < this.catwalks.length; i++) {
			const cw = this.catwalks[i];
			const topY = this.catwalkTopAt(cw, x, z, .16);
			if (topY !== null && topY <= feetY + stepHeight && topY > best) best = topY;
		}
		for (let i = 0; i < this.obstacles.length; i++) {
			const ob = this.obstacles[i];
			if (x >= ob.x0 - .15 && x <= ob.x1 + .15 && z >= ob.z0 - .15 && z <= ob.z1 + .15) {
				if (ob.maxY <= feetY + stepHeight && ob.maxY > best) best = ob.maxY;
			}
		}
		for (let i = 0; i < this.temples.length; i++) {
			const surf = this.templeSurfaceAt(this.temples[i], x, z);
			if (surf !== null && surf <= feetY + stepHeight && surf > best) best = surf;
		}
		return best;
	}
	/**
	* What the player's feet are on, for footstep sounds: "stone", "wood", "forest", "cloud", "hell",
	* "carpet", "blood", "bloodStone", "gravel", "crypt", "gold", or "metal".
	* Walkways and solid props right under the feet count before the floor below.
	*/
	footSurface(x, z, feetY) {
		const near = (top) => top !== null && top <= feetY + .35 && top >= feetY - .45;
		let best = -Infinity, theme = null;
		for (const cw of this.catwalks) {
			const top = this.catwalkTopAt(cw, x, z, .16);
			if (near(top) && top > best) {
				best = top;
				theme = cw.theme;
			}
		}
		for (const ob of this.obstacles) {
			if (x < ob.x0 - .1 || x > ob.x1 + .1 || z < ob.z0 - .1 || z > ob.z1 + .1 || !near(ob.maxY) || ob.maxY <= best) continue;
			best = ob.maxY;
			theme = ob.kind === "crate" || ob.kind === "rack" ? "wood" : ob.kind === "barrel" ? "metal" : ob.theme;
		}
		for (const t of this.temples) {
			const surf = this.templeSurfaceAt(t, x, z);
			if (near(surf) && surf > best) {
				best = surf;
				theme = "gold";
			}
		}
		const ehY = this.exitHouseRoofAt(x, z);
		if (near(ehY) && ehY > best) {
			best = ehY;
			theme = "wood";
		} else {
			const rcx = Math.floor(x / this.cell);
			const rcz = Math.floor(z / this.cell);
			const ry = this.roofTopAt(rcx, rcz);
			if (near(ry) && ry > best) {
				best = ry;
				theme = (this._roofTheme && this._roofTheme[this.idx(rcx, rcz)]) || "stone";
			}
		}
		const r = this.regionAt(x, z);
		if (theme === null) {
			const pool = this.bloodPoolAt(x, z);
			if (pool && feetY <= pool.y + .5) return "blood";
			const floorY = this.floorAt(x, z);
			if (r && r.id.endsWith("drawbridge") && near(floorY)) return "wood";
			if (r && r.carpet && near(r.floor ?? 0)) {
				const cx = (r.x + r.w * .5) * this.cell;
				const z0 = (r.z + .5) * this.cell;
				const z1 = (r.z + r.h - .5) * this.cell;
				if (Math.abs(x - cx) <= r.carpet * .5 && z >= z0 && z <= z1) return "carpet";
			}
			theme = this.themeAt(Math.floor(x / this.cell), Math.floor(z / this.cell));
		}
		if (theme === "wood") return "wood";
		if (theme === "metal" || theme === "iron") return "metal";
		if (theme === "cloud") return "cloud";
		if (theme === "gold") return "gold";
		if (theme === "hell" || theme === "rock" || r && r.level === 5) return "hell";
		if (theme === "forest") return "forest";
		if (theme === "courtyard") return "gravel";
		if (theme === "crypt") return "crypt";
		if (theme === "blood") return "bloodStone";
		return "stone";
	}
	/** God's throne room and the porch leading into it (Heaven): no enemy may go in (Johnny). */
	enemyForbiddenAt(x, z) {
		const r = this.regionAt(x, z);
		return !!r && r.level === 4 && (r.id.endsWith("gate_porch") || r.id.endsWith("throne_room"));
	}
	ceilAt(x, z) {
		const cx = Math.floor(x / this.cell);
		const cz = Math.floor(z / this.cell);
		if (!this.inBounds(cx, cz)) return 6;
		const i = this.idx(cx, cz);
		// open sky: 80 m above the ground (the cloud level is high in the sky itself)
		if (this.outdoor[i] === 1) return this.floorY[i] + 80;
		// hell: the rock ceiling bulges down in lumps
		if (this.theme[i] === "hell") return this.ceil[i] - this.hellCeilDrop(x, z);
		return this.ceil[i];
	}
	/**
	* Height-aware ceiling query that also checks undersides of overhead catwalks and aerial arch beams above feetY.
	*/
	ceilAtForY(x, z, feetY) {
		const ry = this.roofAt(x, z);
		let best = ry !== null && feetY >= ry - .45 ? ry + 80 : this.ceilAt(x, z);
		for (let i = 0; i < this.catwalks.length; i++) {
			const cw = this.catwalks[i];
			const topY = this.catwalkTopAt(cw, x, z, .05);
			if (topY === null) continue;
			const botY = topY - cw.thickness;
			if (botY >= feetY + .5 && botY < best) best = botY;
		}
		for (let i = 0; i < this.obstacles.length; i++) {
			const ob = this.obstacles[i];
			if (x >= ob.x0 - .05 && x <= ob.x1 + .05 && z >= ob.z0 - .05 && z <= ob.z1 + .05) {
				if (ob.minY >= feetY + .5 && ob.minY < best) best = ob.minY;
			}
		}
		// barred cage roofs over the tower bridges / walkways
		if (this.towerBridges.length) for (const c of this.cageBoxes()) {
			if (c.roof && x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ && c.minY >= feetY + .5 && c.minY < best) best = c.minY;
		}
		return best;
	}
	wallTopAt(cx, cz) {
		if (!this.inBounds(cx, cz)) return 6;
		return this.ceil[this.idx(cx, cz)];
	}
	themeAt(cx, cz) {
		if (!this.inBounds(cx, cz)) return "stone";
		return this.theme[this.idx(cx, cz)];
	}
	regionAt(x, z) {
		const cx = Math.floor(x / this.cell);
		const cz = Math.floor(z / this.cell);
		if (!this.inBounds(cx, cz)) return null;
		const id = this.regionOf[this.idx(cx, cz)];
		if (this._regionById) return this._regionById.get(id) || null;
		return this.regions.find((r) => r.id === id) || null;
	}
	getRegion(id) {
		const found = this._regionById ? this._regionById.get(id) : this.regions.find((r) => r.id === id);
		if (!found) throw new Error(`Unknown region: ${id}`);
		return found;
	}
	_carveRegion(r) {
		const baseFloor = r.floor ?? 0;
		const endFloor = r.floorEnd ?? baseFloor;
		const sCode = slopeCode(r.slope);
		const isPitRegion = !!r.pit;
		const pitY = r.pitFloor ?? -6;
		for (let cz = r.z; cz < r.z + r.h; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
			if (!this.inBounds(cx, cz)) continue;
			const i = this.idx(cx, cz);
			this.grid[i] = 0;
			this.ceil[i] = r.ceil;
			this.theme[i] = r.theme;
			this.regionOf[i] = r.id;
			this.outdoor[i] = r.outdoor ? 1 : 0;
			this.pit[i] = isPitRegion ? 1 : 0;
			this.slopeDir[i] = sCode;
			this.isStairsCell[i] = r.stairs ? 1 : 0;
			if (isPitRegion) {
				this.floorY[i] = pitY;
				this.floorStartY[i] = pitY;
				this.floorEndY[i] = pitY;
			} else if (sCode === 1) {
				const t0 = (r.z + r.h - (cz + 1)) / r.h;
				const t1 = (r.z + r.h - cz) / r.h;
				const y0 = baseFloor + (endFloor - baseFloor) * t0;
				const y1 = baseFloor + (endFloor - baseFloor) * t1;
				this.floorStartY[i] = y0;
				this.floorEndY[i] = y1;
				this.floorY[i] = (y0 + y1) * .5;
			} else if (sCode === 2) {
				const t0 = (cz - r.z) / r.h;
				const t1 = (cz + 1 - r.z) / r.h;
				const y0 = baseFloor + (endFloor - baseFloor) * t0;
				const y1 = baseFloor + (endFloor - baseFloor) * t1;
				this.floorStartY[i] = y0;
				this.floorEndY[i] = y1;
				this.floorY[i] = (y0 + y1) * .5;
			} else if (sCode === 3) {
				const t0 = (cx - r.x) / r.w;
				const t1 = (cx + 1 - r.x) / r.w;
				const y0 = baseFloor + (endFloor - baseFloor) * t0;
				const y1 = baseFloor + (endFloor - baseFloor) * t1;
				this.floorStartY[i] = y0;
				this.floorEndY[i] = y1;
				this.floorY[i] = (y0 + y1) * .5;
			} else if (sCode === 4) {
				const t0 = (r.x + r.w - (cx + 1)) / r.w;
				const t1 = (r.x + r.w - cx) / r.w;
				const y0 = baseFloor + (endFloor - baseFloor) * t0;
				const y1 = baseFloor + (endFloor - baseFloor) * t1;
				this.floorStartY[i] = y0;
				this.floorEndY[i] = y1;
				this.floorY[i] = (y0 + y1) * .5;
			} else {
				this.floorY[i] = baseFloor;
				this.floorStartY[i] = baseFloor;
				this.floorEndY[i] = baseFloor;
			}
		}
		if (r.platforms) for (const plat of r.platforms) for (let cz = plat.z; cz < plat.z + plat.h; cz++) for (let cx = plat.x; cx < plat.x + plat.w; cx++) {
			if (!this.inBounds(cx, cz)) continue;
			const i = this.idx(cx, cz);
			this.grid[i] = 0;
			this.pit[i] = 0;
			this.slopeDir[i] = 0;
			this.isStairsCell[i] = 0;
			this.floorY[i] = plat.y;
			this.floorStartY[i] = plat.y;
			this.floorEndY[i] = plat.y;
			if (plat.theme) this.theme[i] = plat.theme;
		}
	}
	/** Iron-bar cages over the tower sky-bridges and the walkways out of the towers: solid side walls of bars
	* (from the floor up on bridges and walkways) and a barred roof, so nobody flies off.
	* Each box: {minX, maxX, minZ, maxZ, minY, maxY, cage: true, roof?: true}. */
	/** The short stretch of every tower doorway that lies OUTSIDE the round wall, up to the next room / bridge
	* (grid cells of the tower region). {T, d, ax, sgn, line, half, a0, a1, floor, top, kind}: a0/a1 = along-axis
	* coordinates of the outer wall face and of the next region's edge; kind "bridge" (sky-bridge beyond: open air,
	* caged), "tunnel" (indoor room beyond: stone passage) or "none". */
	towerStubs() {
		if (this._stubs) return this._stubs;
		const out = [];
		for (const T of this.towers) for (const d of T.doors) {
			const C = d.ax === "x" ? T.cx : T.cz, line = (d.ax === "x" ? T.cz : T.cx) + d.t;
			const at = (a) => (d.ax === "x" ? [a, line] : [line, a]);
			const a0 = C + d.sgn * T.ROUT;
			let a = a0, n = 0;
			const isTowerCell = (aa) => {
				const [x, z] = at(aa);
				const r = this.regionAt(x, z);
				return !!r && this._towerCellIds.has(r.id);
			};
			while (n++ < 60 && isTowerCell(a + d.sgn * .05)) a += d.sgn * .25;
			// snap to the cell edge
			const cs = this.cell;
			const a1 = d.sgn > 0 ? Math.ceil((a - .01) / cs) * cs : Math.floor((a + .01) / cs) * cs;
			const [nx, nz] = at(a1 + d.sgn * .3);
			const next = this.regionAt(nx, nz);
			const kind = next && next.bridge ? "bridge" : next && !next.outdoor && !this._towerCellIds.has(next.id) ? "tunnel" : "none";
			// the passage's real width: the doorway strip, trimmed to the open (non-solid) grid cells it crosses
			const am = (a0 + a1) / 2;
			const span = (dir) => {
				let w = 0;
				while (w < d.half) {
					const c = line + dir * (w + .05);
					const [x, z] = d.ax === "x" ? [am, c] : [c, am];
					if (this.isSolid(Math.floor(x / cs), Math.floor(z / cs))) break;
					w += .05;
				}
				return Math.min(d.half, w);
			};
			out.push({ T, d, ax: d.ax, sgn: d.sgn, line, half: d.half, w0: line - span(-1), w1: line + span(1), a0, a1: Math.abs(a1 - a0) < .2 ? a0 : a1, floor: d.y0 + .35, top: d.y1, kind, next });
		}
		return (this._stubs = out);
	}
	/** How far a row of bars ending at `end` (along x if alongX, else z; `dir` = +1 going out of the high end) must
	* run on to meet a curved tower wall right there: 0 when no tower wall is within reach of that end. */
	_wallInset(alongX, end, dir, cross) {
		for (const T of this.towers) {
			const C = alongX ? T.cx : T.cz, Cc = alongX ? T.cz : T.cx;
			const off = Math.abs(cross - Cc);
			if (off >= T.ROUT - .5) continue;
			const face = Math.sqrt(T.ROUT * T.ROUT - off * off);
			// the tower must lie beyond this end, its outer wall surface within 3 m of it
			const wallAt = dir > 0 ? C - face : C + face;
			const gap = (wallAt - end) * dir;
			if (gap >= -.05 && gap < 3) return gap + .3;
		}
		return 0;
	}
	cageBoxes() {
		if (this._cages) return this._cages;
		const H = CAGE_H, out = [];
		const add = (x0, z0, x1, z1, y0, y1, roof = false) => out.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: y0, maxY: y1, cage: true, roof });
		for (const b of this.towerBridges) {
			// bars stand right on the bridge floor (no stone parapet under them any more)
			const alongX = b.x1 - b.x0 > b.z1 - b.z0, t = .45, top = b.y;
			// exactly over the bridge itself (the stretches out of the towers are caged below, never inside a room);
			// where a bridge end meets a curved tower wall, each row of bars runs on into the stone (no slot)
			const A0 = alongX ? b.x0 : b.z0, A1 = alongX ? b.x1 : b.z1;
			const row = (cross) => [A0 - this._wallInset(alongX, A0, -1, cross), A1 + this._wallInset(alongX, A1, 1, cross)];
			if (alongX) {
				const [l0, h0] = row(b.z0 - t / 2), [l1, h1] = row(b.z1 + t / 2);
				add(l0, b.z0 - t, h0, b.z0, top - .1, b.y + H);
				add(l1, b.z1, h1, b.z1 + t, top - .1, b.y + H);
				add(Math.min(l0, l1), b.z0 - t, Math.max(h0, h1), b.z1 + t, b.y + H, b.y + H + .2, true);
			} else {
				const [l0, h0] = row(b.x0 - t / 2), [l1, h1] = row(b.x1 + t / 2);
				add(b.x0 - t, l0, b.x0, h0, top - .1, b.y + H);
				add(b.x1, l1, b.x1 + t, h1, top - .1, b.y + H);
				add(b.x0 - t, Math.min(l0, l1), b.x1 + t, Math.max(h0, h1), b.y + H, b.y + H + .2, true);
			}
		}
		// the open-air walk from a tower's outer wall to its sky-bridge: caged from the wall face to the bridge
		for (const st of this.towerStubs()) {
			if (st.kind !== "bridge" || st.a1 === st.a0) continue;
			const y = st.floor, t = .45;
			const half = this.cell / 2;
			const w0 = st.line - half, w1 = st.line + half;
			const C = st.ax === "x" ? st.T.cz : st.T.cx;
			// each row starts inside the curved wall (deeper for the row further from the tower's middle)
			const span = (cross) => {
				const off = Math.abs(cross - C), inset = st.T.ROUT - Math.sqrt(Math.max(0, st.T.ROUT * st.T.ROUT - off * off)) + .3;
				const s0 = st.a0 - st.sgn * inset;
				return [Math.min(s0, st.a1), Math.max(s0, st.a1)];
			};
			const [la, ha] = span(w0 - t / 2), [lb, hb] = span(w1 + t / 2);
			if (st.ax === "x") {
				add(la, w0 - t, ha, w0, y - .1, y + H);
				add(lb, w1, hb, w1 + t, y - .1, y + H);
				add(Math.min(la, lb), w0 - t, Math.max(ha, hb), w1 + t, y + H, y + H + .2, true);
			} else {
				add(w0 - t, la, w0, ha, y - .1, y + H);
				add(w1, lb, w1 + t, hb, y - .1, y + H);
				add(w0 - t, Math.min(la, lb), w1 + t, Math.max(ha, hb), y + H, y + H + .2, true);
			}
		}
		return (this._cages = out);
	}
	/** Solid boxes for the support columns drawn under catwalks / ramps with `pillars` (same spots as the drawing in
	* visuals.js buildLevelMesh). Each: {minX, maxX, minZ, maxZ, minY, maxY}. */
	supportPillars() {
		if (this._supports) return this._supports;
		const out = [];
		const box = (x, z, half, y0, y1) => out.push({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, minY: y0, maxY: y1, support: true });
		for (const cw of this.catwalks) {
			if (!cw.pillars) continue;
			const w = cw.x1 - cw.x0, d = cw.z1 - cw.z0, midX = (cw.x0 + cw.x1) / 2, midZ = (cw.z0 + cw.z1) / 2;
			const top = (x, z) => this.catwalkTopAt(cw, x, z, 0) ?? cw.y0;
			if (!cw.slope) {
				const yBot = cw.y0 - cw.thickness;
				const ew = w >= d, len = ew ? w : d, count = Math.max(2, Math.round(len / 24) + 1);
				for (let k = 0; k < count; k++) {
					const t = 1.1 + (len - 2.2) * k / Math.max(1, count - 1);
					const px = ew ? cw.x0 + t : midX, pz = ew ? midZ : cw.z0 + t;
					const g = this.floorAt(px, pz);
					if (yBot - g > .4) box(px, pz, .5, g - .1, yBot);
				}
			} else {
				const highZ = cw.slope === 1 ? cw.z0 + 1 : cw.z1 - 1;
				const hy = top(midX, highZ) - cw.thickness, g1 = this.floorAt(midX, highZ);
				if (hy - g1 > .5) box(midX, highZ, .55, g1 - .1, hy);
				const my = top(midX, midZ) - cw.thickness, g2 = this.floorAt(midX, midZ);
				if (my - g2 > 1.2) box(midX, midZ, .45, g2 - .1, my);
			}
		}
		return (this._supports = out);
	}
	_pillar(cx, cz) {
		if (this.inBounds(cx, cz)) this.grid[this.idx(cx, cz)] = 1;
	}
	_build() {
		const g = generateLevel(this.index, new Rng(this.seed));
		this.gen = g;
		this.regions = g.regions;
		this.forest = g.forest;
		this.towers = g.towers || (g.tower ? [g.tower] : []);
		this.towerBridges = g.bridges || [];
		this.temples = g.temples || [];
		this._towerCellIds = new Set(g.regions.filter((r) => r.noWalls).map((r) => r.id));
		for (const r of this.regions) this._carveRegion(r);
		const cs = this.cell;
		for (const spec of g.catwalks) this.catwalks.push({
			id: spec.id,
			x0: spec.cx0 * cs,
			z0: spec.cz0 * cs,
			x1: spec.cx1 * cs,
			z1: spec.cz1 * cs,
			y0: spec.y0,
			y1: spec.y1 ?? spec.y0,
			slope: slopeCode(spec.slope),
			stairs: !!spec.stairs,
			thickness: spec.thickness ?? .6,
			railings: spec.railings !== false,
			pillars: !!spec.pillars,
			cage: !!spec.cage,
			canopy: !!spec.canopy,
			theme: spec.theme ?? "stone"
		});
		for (const ob of g.obstacles) this.obstacles.push({
			id: ob.id,
			kind: ob.kind,
			cover: !!ob.cover,
			x0: ob.cx0 * cs,
			z0: ob.cz0 * cs,
			x1: ob.cx1 * cs,
			z1: ob.cz1 * cs,
			minY: ob.minY,
			maxY: ob.maxY,
			theme: ob.theme ?? "stone"
		});
		for (const [px, pz] of g.pillars) this._pillar(px, pz);
		const db = this.getRegion(g.startId);
		const sx = (db.x + db.w * .5) * this.cell;
		const sz = (db.z + db.h - .65) * this.cell;
		this.playerStart = {
			x: sx,
			y: this.floorAt(sx, sz),
			z: sz,
			yaw: 0
		};
		const tr = this.getRegion(g.exitId);
		const ex = (tr.x + tr.w * .5) * this.cell;
		const ez = (tr.z + .15) * this.cell;
		this.exit = {
			x: ex,
			y: this.floorAt(ex, ez),
			z: ez,
			cx: Math.floor(tr.x + tr.w * .5),
			cz: tr.z,
			nx: 0,
			nz: 1
		};
		this.boneSpots = g.bones.map((b) => ({ x: b.cx * cs, z: b.cz * cs }));
		this._placeTorches();
		for (const b of g.braziers) {
			const wx = b.cx * cs;
			const wz = b.cz * cs;
			const fy = b.y ?? this.floorAt(wx, wz);
			this.torches.push({ x: wx, y: fy + 1.35, z: wz, nx: 0, nz: 0, color: g.forest ? [.8, .95, .55] : [1, .62, .25], intensity: 1.3, brazier: true, baseY: fy });
		}
		// hanging lanterns (tower landings): a light with no stand, nothing to bump into
		for (const ln of g.lanterns || []) this.torches.push({ x: ln.x, y: ln.y, z: ln.z, nx: 0, nz: 0, color: [1, .7, .38], intensity: 1, lantern: true, baseY: ln.y - 3.1 });
		// hell: the orange glow rising off the lava (a light with nothing drawn)
		for (const gl of g.glows || []) this.torches.push({ x: gl.x, y: gl.y, z: gl.z, nx: 0, nz: 0, color: [1, .36, .06], intensity: 3.2, lantern: true, glow: true, baseY: gl.y - 3.1 });
		for (const p of g.props) this.props.push({ kind: p.kind, x: p.cx * cs, z: p.cz * cs, y: this.floorAt(p.cx * cs, p.cz * cs), rot: p.rot, solid: p.solid, w: p.w, d: p.d });
		for (const e of g.spawns) this.enemySpawns.push({ type: e.type, x: e.cx * cs, y: e.y, z: e.cz * cs, yaw: e.yaw, perch: !!e.perch });
		for (const k of g.pickups) this.pickupSpawns.push({ kind: k.kind, x: k.cx * cs, y: k.y, z: k.cz * cs });
		if (this.index === 1) this._bloodPits(new Rng((this.seed ^ 0x5bd1e995) >>> 0 || 7));
		// hell: lava pits (no spikes or skeletons; burns like the blood pits drown)
		if (this.index === 5) for (const r of this.regions) if (r.lava) this.bloodPits.push({ x0: r.x * this.cell, z0: r.z * this.cell, x1: (r.x + r.w) * this.cell, z1: (r.z + r.h) * this.cell, y: (r.floor ?? 0) - 1.6, region: r.id, lava: true });
		// forest: the Black Ravine is filled with bubbling green acid (melts enemies/parts to bones, hurts player)
		if (this.index === 2) {
			const cs = this.cell;
			for (const r of this.regions) {
				if (!r.pit) continue;
				const y = (r.floor ?? 0) - 1.6;
				this.bloodPits.push({ x0: r.x * cs, z0: r.z * cs, x1: (r.x + r.w) * cs, z1: (r.z + r.h) * cs, y, region: r.id, acid: true });
				for (let gz = r.z + 1.5; gz < r.z + r.h - .5; gz += 3.5) {
					for (let gx = r.x + 1.5; gx < r.x + r.w - .5; gx += 3.5) {
						this.torches.push({ x: gx * cs, y: y + 2.2, z: gz * cs, nx: 0, nz: 0, color: [.22, 1, .16], intensity: 2.6, lantern: true, glow: true, baseY: y + .2 });
					}
				}
			}
		}
	}
	/**
	* Castle only: every pit is filled with blood (1.6 m below the rim) with iron spikes poking out of it,
	* and one or two skeletons impaled on the taller spikes (different every generated layout).
	*/
	_bloodPits(rng) {
		const cs = this.cell;
		for (const r of this.regions) {
			if (!r.pit) continue;
			const y = (r.floor ?? 0) - 1.6;
			this.bloodPits.push({ x0: r.x * cs, z0: r.z * cs, x1: (r.x + r.w) * cs, z1: (r.z + r.h) * cs, y, region: r.id });
			for (let cz = r.z; cz < r.z + r.h; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
				if (!this.isPit(cx, cz)) continue;
				const n = rng.int(2, 4);
				for (let k = 0; k < n; k++) {
					const x = (cx + rng.range(.12, .88)) * cs, z = (cz + rng.range(.12, .88)) * cs;
					// keep a hand's width off the pit walls and the stepping stones
					let nearEdge = false;
					for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
						const ex = x + dx * .45, ez = z + dz * .45;
						if (!this.isPitAt(ex, ez) || this.isSolidAt(ex, ez)) nearEdge = true;
					}
					if (nearEdge) continue;
					// tips stay below the rim (never in the way of anyone walking or flying past)
					this.pitSpikes.push({ x, z, y0: y - .6, h: rng.range(.95, 1.9), r: rng.range(.13, .22), tx: rng.range(-.16, .16), tz: rng.range(-.16, .16), level: y });
				}
			}
		}
		// one or two skeletons on the tallest spikes
		const tall = this.pitSpikes.filter((sp) => sp.h > 1.45);
		const count = Math.min(tall.length, rng.int(1, 2));
		for (let i = 0; i < count; i++) {
			const sp = tall.splice(Math.floor(rng.next() * tall.length), 1)[0];
			sp.tx = sp.tz = 0;
			sp.h = 1.85;
			this.impaled.push({ x: sp.x, z: sp.z, y: sp.y0 + sp.h - .35, yaw: rng.range(0, Math.PI * 2), slump: rng.range(-.3, .3), seed: rng.int(1, 9999) });
		}
	}
	/** The castle blood pool (not lava or acid) at (x, z), or null. */
	bloodPoolAt(x, z) {
		for (const b of this.bloodPits) if (!b.lava && !b.acid && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b;
		return null;
	}
	/** The forest acid pool at (x, z), or null. */
	acidPoolAt(x, z) {
		for (const b of this.bloodPits) if (b.acid && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b;
		return null;
	}
	/** Height where falling into a blood/lava/acid pit counts as falling in (null if none). */
	pitKillY(x, z) {
		for (const b of this.bloodPits) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.y;
		return null;
	}
	_placeTorches() {
		const dirs = [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		];
		for (const r of this.regions) {
			if (r.pit || r.noTorches) continue;
			const step = r.outdoor ? 6 : 4;
			const color = r.theme === "forest" ? [.8, .95, .55] : r.theme === "crypt" ? [
				.7,
				.95,
				.72
			] : r.theme === "blood" ? [
				1,
				.52,
				.24
			] : [
				1,
				.65,
				.3
			];
			for (let cz = r.z; cz < r.z + r.h; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
				if (this.isSolid(cx, cz) || this.isPit(cx, cz)) continue;
				if ((cx + cz) % step !== 0) continue;
				const floor = this.floorAtCell(cx, cz);
				for (const [dx, dz] of dirs) {
					if (!this.isSolid(cx + dx, cz + dz)) continue;
					const tx = (cx + .5 + dx * .44) * this.cell;
					const tz = (cz + .5 + dz * .44) * this.cell;
					const ty = floor + (r.outdoor ? 2.9 : 2.45);
					if (!this.torches.some((t) => Math.hypot(t.x - tx, t.z - tz) < 11.5)) this.torches.push({
						x: tx,
						y: ty,
						z: tz,
						nx: -dx,
						nz: -dz,
						color,
						intensity: r.outdoor ? 1.2 : 1
					});
					break;
				}
			}
		}
	}
	/**
	* 2D DDA raycast against solid walls (grid === 1).
	*/
	castGrid(ox, oz, dx, dz, maxDist, oy, dyh = 0) {
		const len = Math.hypot(dx, dz);
		if (len < 1e-8) return null;
		dx /= len;
		dz /= len;
		if (this.towers.length) {
			const tw = this.towerRayHit(ox, oz, dx, dz, maxDist, oy, dyh);
			const gr = this._castGridCells(ox, oz, dx, dz, tw ? tw.t : maxDist, oy, dyh);
			return gr || tw;
		}
		return this._castGridCells(ox, oz, dx, dz, maxDist, oy, dyh);
	}
	_castGridCells(ox, oz, dx, dz, maxDist, oy, dyh = 0) {
		const cs = this.cell;
		let cx = Math.floor(ox / cs);
		let cz = Math.floor(oz / cs);
		const stepX = dx > 0 ? 1 : -1;
		const stepZ = dz > 0 ? 1 : -1;
		const tDeltaX = dx !== 0 ? Math.abs(cs / dx) : 1e9;
		const tDeltaZ = dz !== 0 ? Math.abs(cs / dz) : 1e9;
		let tMaxX = dx !== 0 ? ((cx + (dx > 0 ? 1 : 0)) * cs - ox) / dx : 1e9;
		let tMaxZ = dz !== 0 ? ((cz + (dz > 0 ? 1 : 0)) * cs - oz) / dz : 1e9;
		let t = 0;
		let nx = 0;
		let nz = 0;
		const hasY = oy !== undefined;
		for (let i = 0; i < 160; i++) {
			const prevCx = cx;
			const prevCz = cz;
			if (tMaxX < tMaxZ) {
				t = tMaxX;
				tMaxX += tDeltaX;
				cx += stepX;
				nx = -stepX;
				nz = 0;
			} else {
				t = tMaxZ;
				tMaxZ += tDeltaZ;
				cz += stepZ;
				nx = 0;
				nz = -stepZ;
			}
			if (t > maxDist) return null;
			if (this.isSolid(cx, cz)) {
				if (hasY) {
					const hy = oy + dyh * t;
					const ry = this.roofTopAt(cx, cz);
					if (ry !== null && hy > ry + .05) continue;
				}
				return {
					t,
					x: ox + dx * t,
					z: oz + dz * t,
					nx,
					nz,
					cx,
					cz
				};
			}
			if (hasY && this.inBounds(prevCx, prevCz) && this.inBounds(cx, cz)) {
				const hy = oy + dyh * t;
				const pi = this.idx(prevCx, prevCz);
				const ni = this.idx(cx, cz);
				const prevSolid = this.isSolid(prevCx, prevCz);
				// Upper facade wall between a taller open cell and an adjacent lower indoor room (nbrTop .. wallTop)
				if (!prevSolid) {
					const pTop = this.wallTopAt(prevCx, prevCz);
					const nTop = this.wallTopAt(cx, cz);
					if (this.outdoor[ni] === 0 && nTop < pTop - .05 && hy >= nTop && hy <= pTop + .05) {
						return { t, x: ox + dx * t, z: oz + dz * t, nx, nz, cx, cz };
					}
					if (this.outdoor[pi] === 0 && pTop < nTop - .05 && hy >= pTop && hy <= nTop + .05) {
						return { t, x: ox + dx * t, z: oz + dz * t, nx, nz, cx, cz };
					}
				}
			}
		}
		return null;
	}
	lineClear(x1, z1, x2, z2) {
		const dx = x2 - x1;
		const dz = z2 - z1;
		const d = Math.hypot(dx, dz);
		if (d < .05) return true;
		return !this.castGrid(x1, z1, dx, dz, d - .15);
	}
};

var LEVEL_COUNT = 5;
function openBounds(L) {
	let minX = 1e9, maxX = -1, minZ = 1e9, maxZ = -1;
	for (let cz = 0; cz < L.size; cz++) for (let cx = 0; cx < L.size; cx++) {
		if (L.grid[cz * L.size + cx]) continue;
		if (cx < minX) minX = cx;
		if (cx > maxX) maxX = cx;
		if (cz < minZ) minZ = cz;
		if (cz > maxZ) maxZ = cz;
	}
	return { minX, maxX, minZ, maxZ };
}
function startColOf(L) {
	const sr = L.getRegion(L.gen.startId);
	return sr.x + (sr.w >> 1);
}
function tryStitch(seed) {
	const subsL = [];
	for (let i = 1; i <= LEVEL_COUNT; i++) subsL.push(new Level(i, (Math.imul(seed, 2654435761) + i * 40503) >>> 0 || 1));
	const B = subsL.map(openBounds);
	// relative placement (cells): each next level sits entirely north of the previous one,
	// shifted sideways so the previous exit door lines up with its entrance
	const off = [{ dx: 0, dz: 0 }];
	const passages = [];
	for (let n = 1; n < LEVEL_COUNT; n++) {
		const prev = subsL[n - 1], next = subsL[n];
		const er = prev.getRegion(prev.gen.exitId);
		const exitCol = Math.floor(er.x + er.w / 2);
		const sr = next.getRegion(next.gen.startId);
		const startCol = startColOf(next);
		const dx = off[n - 1].dx + exitCol - startCol;
		const dz = off[n - 1].dz + B[n - 1].minZ - 3 - B[n].maxZ;
		off.push({ dx, dz });
		// level 5 (hell) has no passage: the player is dragged down into it
		if (n !== 4) passages.push({ from: n, col: off[n - 1].dx + exitCol, z0: dz + sr.z + sr.h, z1: off[n - 1].dz + er.z - 1, floor: prev.floorAtCell(exitCol, er.z), floorEnd: next.floorAtCell(startCol, sr.z + sr.h - 1) });
	}
	// normalise so everything sits inside the grid with a margin
	let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
	B.forEach((b, i) => {
		minX = Math.min(minX, b.minX + off[i].dx);
		maxX = Math.max(maxX, b.maxX + off[i].dx);
		minZ = Math.min(minZ, b.minZ + off[i].dz);
		maxZ = Math.max(maxZ, b.maxZ + off[i].dz);
	});
	const sx = 3 - minX, sz = 3 - minZ;
	for (const o of off) {
		o.dx += sx;
		o.dz += sz;
	}
	for (const p of passages) {
		p.col += sx;
		p.z0 += sz;
		p.z1 += sz;
	}
	const S = Math.max(maxX - minX, maxZ - minZ) + 7;
	const W = Object.create(Level.prototype);
	W.index = 1;
	W.seed = seed;
	W.size = S;
	W.cell = CELL_SIZE;
	const N = S * S;
	W.grid = new Uint8Array(N).fill(1);
	W.floorY = new Float32Array(N);
	W.floorStartY = new Float32Array(N);
	W.floorEndY = new Float32Array(N);
	W.slopeDir = new Uint8Array(N);
	W.isStairsCell = new Uint8Array(N);
	W.ceil = new Float32Array(N).fill(6);
	W.outdoor = new Uint8Array(N);
	W.pit = new Uint8Array(N);
	W.theme = new Array(N).fill("stone");
	W.regionOf = new Array(N).fill(null);
	W.regions = [];
	W.boneSpots = [];
	W.bloodPits = [];
	W.pitSpikes = [];
	W.impaled = [];
	W.catwalks = [];
	W.obstacles = [];
	W.torches = [];
	W.props = [];
	W.enemySpawns = [];
	W.pickupSpawns = [];
	W.forest = false;
	W.towers = [];
	W.towerBridges = [];
	W.temples = [];
	W.subs = [];
	const cs = CELL_SIZE;
	for (let i = 0; i < subsL.length; i++) {
		const L = subsL[i];
		const n = i + 1, { dx, dz } = off[i], mx = dx * cs, mz = dz * cs;
		const pre = n === 1 ? "" : "L" + n + ":";
		for (let cz = 0; cz < L.size; cz++) for (let cx = 0; cx < L.size; cx++) {
			const s = cz * L.size + cx;
			if (L.grid[s]) continue;
			const d = (cz + dz) * S + cx + dx;
			if (!W.grid[d]) return null;
			W.grid[d] = 0;
			W.floorY[d] = L.floorY[s];
			W.floorStartY[d] = L.floorStartY[s];
			W.floorEndY[d] = L.floorEndY[s];
			W.slopeDir[d] = L.slopeDir[s];
			W.isStairsCell[d] = L.isStairsCell[s];
			W.ceil[d] = L.ceil[s];
			W.outdoor[d] = L.outdoor[s];
			W.pit[d] = L.pit[s];
			W.theme[d] = L.theme[s];
			W.regionOf[d] = L.regionOf[s] ? pre + L.regionOf[s] : null;
		}
		for (const r of L.regions) W.regions.push({ ...r, id: pre + r.id, x: r.x + dx, z: r.z + dz, level: n, platforms: r.platforms ? r.platforms.map((p) => ({ ...p, x: p.x + dx, z: p.z + dz })) : r.platforms });
		const mv = (o) => ({ ...o, x: o.x + mx, z: o.z + mz });
		for (const c of L.catwalks) W.catwalks.push({ ...c, id: pre + c.id, x0: c.x0 + mx, x1: c.x1 + mx, z0: c.z0 + mz, z1: c.z1 + mz });
		for (const o of L.obstacles) W.obstacles.push({ ...o, id: pre + o.id, x0: o.x0 + mx, x1: o.x1 + mx, z0: o.z0 + mz, z1: o.z1 + mz });
		for (const t of L.torches) W.torches.push(mv(t));
		for (const p of L.props) W.props.push(mv(p));
		for (const e of L.enemySpawns) W.enemySpawns.push({ ...mv(e), level: n });
		for (const k of L.pickupSpawns) W.pickupSpawns.push({ ...mv(k), level: n });
		for (const b of L.boneSpots) W.boneSpots.push(mv(b));
		for (const b of L.bloodPits) W.bloodPits.push({ ...b, x0: b.x0 + mx, x1: b.x1 + mx, z0: b.z0 + mz, z1: b.z1 + mz });
		for (const sp of L.pitSpikes) W.pitSpikes.push(mv(sp));
		for (const k of L.impaled) W.impaled.push(mv(k));
		for (const t of L.temples || []) W.temples.push({ ...t, x0: t.x0 + mx, x1: t.x1 + mx, z0: t.z0 + mz, z1: t.z1 + mz, cx: t.cx + mx, cz: t.cz + mz });
		if (L.towers.length) {
			for (const T of L.towers) W.towers.push({ ...T, cx: T.cx + mx, cz: T.cz + mz, hangers: T.hangers.map((h) => ({ ...h, x: h.x + mx, z: h.z + mz })) });
			for (const b of L.towerBridges) W.towerBridges.push({ ...b, x0: b.x0 + mx, x1: b.x1 + mx, z0: b.z0 + mz, z1: b.z1 + mz });
			W.towerLevel = n;
		}
		const er = L.getRegion(L.gen.exitId);
		const exitCol = Math.floor(er.x + er.w / 2);
		// exit door on the middle of a cell so the 1-cell passage behind it fits the door exactly
		const ex = (exitCol + .5) * cs + mx, ez = L.exit.z + mz;
		W.subs[n] = {
			index: n,
			info: L.info,
			forest: n === 2,
			tower: n === 3,
			heaven: n === 4,
			hell: n === 5,
			throne: L.gen.throne ? { x: L.gen.throne.x + mx, z: L.gen.throne.z + mz, y: L.gen.throne.y } : null,
			arena: L.gen.arena ? { x: L.gen.arena.x + mx, z: L.gen.arena.z + mz, y: L.gen.arena.y } : null,
			offset: { dx, dz },
			// later levels: start in line with the passage that leads in, so walking straight back finds it
			start: { ...L.playerStart, x: n === 1 ? L.playerStart.x + mx : (startColOf(L) + .5) * cs + mx, z: L.playerStart.z + mz },
			exit: { ...L.exit, x: ex, z: ez, cx: exitCol + dx, cz: L.exit.cz + dz }
		};
	}
	if (W.grid.length !== N) return null;
	// the passages: carved after the levels, checked so they never cut through an existing room
	W._towerCellIds = new Set(W.regions.filter((r) => r.noWalls).map((r) => r.id));
	for (const p of passages) {
		if (p.z1 < p.z0) return null;
		for (let z = p.z0; z <= p.z1; z++) if (!W.grid[z * S + p.col]) return null;
		const sloped = Math.abs(p.floorEnd - p.floor) > .01;
		const r = { id: "passage_" + p.from, x: p.col, z: p.z0, w: 1, h: p.z1 - p.z0 + 1, floor: p.floor, floorEnd: p.floorEnd, slope: sloped ? "N" : undefined, ceil: Math.max(p.floor, p.floorEnd) + 5, theme: "stone", corridor: true, name: "Passage", level: p.from + 1 };
		// out of the tower's golden gate straight onto a path of cloud
		if (p.from === 3) Object.assign(r, { theme: "cloud", outdoor: true, cloudy: true, ceil: p.floor + 30, name: "The Golden Clouds" });
		W.regions.push(r);
		W._carveRegion(r);
	}
	// exit gates: closed and locked until that level's key is found
	// gate styles: 1-2 iron, 3 = ornate golden gate out of the tower (always open), 4 = huge golden gate (golden key), 5 = door of sewn flesh (skull key)
	W.gates = W.subs.filter(Boolean).map((s) => ({ level: s.index, x: s.exit.x, z: s.exit.z, y: s.exit.y, nx: s.exit.nx, nz: s.exit.nz, unlocked: s.index === 3, open: 0, final: false, style: s.index === 3 ? "gold" : s.index === 4 ? "goldHuge" : s.index === 5 ? "flesh" : "iron" }));
	// FOG VEILS (Johnny): dense glowing white fog just beyond the tower's gold gate (the way into Heaven) and Heaven's
	// huge golden gate (the way into God's throne room). It hides everything behind it until you walk through.
	// Each is a box on the far side of its gate; a bright white light inside shines back toward the gate once it opens.
	W.fogVeils = [];
	for (const g of W.gates) {
		if (g.level !== 3 && g.level !== 4) continue;
		const depth = 8.4, height = g.level === 4 ? 14 : 9.5, half = W.cell / 2;
		const v = { gate: g.level, x0: g.x - half - .35, x1: g.x + half + .35, z0: g.z - 1.1 - depth, z1: g.z - 1.1, y0: g.y - .3, y1: g.y + height, gx: g.x, gz: g.z, gy: g.y, openX0: g.x - half, openX1: g.x + half, openY1: g.y + height };
		W.fogVeils.push(v);
		W.torches.push({ x: g.x, y: g.y + 2.6, z: g.z - 2.4, nx: 0, nz: 0, color: [.94, 1, 1], intensity: 0, veilGate: g.level, veilMax: 2.6, lantern: true, glow: true, baseY: g.y - .5 });
	}
	W._regionById = new Map(W.regions.map((r) => [r.id, r]));
	W.ensureRoofGrid();
	W.info = W.subs[1].info;
	W.playerStart = W.subs[1].start;
	W.exit = W.subs[1].exit;
	return W;
}
/** Build the whole connected world for a run (retries with a nudged seed if a passage would cut through a room). */
export function buildWorld(seed) {
	for (let k = 0; k < 30; k++) {
		const W = tryStitch((seed + k * 7919) >>> 0 || 1);
		if (W) return W;
	}
	throw new Error("World stitching failed");
}

export { Rng, slopeCode, Level, LEVEL_COUNT, smoothNoise2 };
