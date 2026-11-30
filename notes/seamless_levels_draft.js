
// =====================================================================================
// ONE CONNECTED WORLD: all levels of a run are generated, then laid out north of each other
// on one big grid. A stone passage runs from each level's exit door to the next level's
// entrance, so the player can walk between levels (both ways) without any loading.
// Gameplay code keeps using a single Level object; per-level info lives in `level.subs`.
// =====================================================================================
var LEVEL_COUNT = 3;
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
		const startCol = sr.x + (sr.w >> 1);
		const dx = off[n - 1].dx + exitCol - startCol;
		const dz = off[n - 1].dz + B[n - 1].minZ - 3 - B[n].maxZ;
		off.push({ dx, dz });
		passages.push({ from: n, col: off[n - 1].dx + exitCol, z0: dz + sr.z + sr.h, z1: off[n - 1].dz + er.z - 1, floor: prev.floorAtCell(exitCol, er.z) });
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
	W.catwalks = [];
	W.obstacles = [];
	W.torches = [];
	W.props = [];
	W.enemySpawns = [];
	W.pickupSpawns = [];
	W.forest = false;
	W.tower = null;
	W.subs = [];
	const cs = CELL_SIZE;
	subsL.forEach((L, i) => {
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
		if (L.tower) W.tower = { ...L.tower, cx: L.tower.cx + mx, cz: L.tower.cz + mz };
		const er = L.getRegion(L.gen.exitId);
		const exitCol = Math.floor(er.x + er.w / 2);
		// exit door on the middle of a cell so the 1-cell passage behind it fits the door exactly
		const ex = (exitCol + .5) * cs + mx, ez = L.exit.z + mz;
		W.subs[n] = {
			index: n,
			info: L.info,
			forest: n === 2,
			tower: n === 3,
			offset: { dx, dz },
			start: { ...L.playerStart, x: L.playerStart.x + mx, z: L.playerStart.z + mz },
			exit: { ...L.exit, x: ex, z: ez, cx: exitCol + dx, cz: L.exit.cz + dz }
		};
	});
	if (W.grid.length !== N) return null;
	// the passages: carved after the levels, checked so they never cut through an existing room
	W._towerCellIds = new Set(W.regions.filter((r) => r.noWalls).map((r) => r.id));
	for (const p of passages) {
		if (p.z1 < p.z0) return null;
		for (let z = p.z0; z <= p.z1; z++) if (!W.grid[z * S + p.col]) return null;
		const r = { id: "passage_" + p.from, x: p.col, z: p.z0, w: 1, h: p.z1 - p.z0 + 1, floor: p.floor, ceil: p.floor + 5, theme: "stone", corridor: true, name: "Passage", level: p.from + 1 };
		W.regions.push(r);
		W._carveRegion(r);
	}
	// exit gates: closed and locked until that level's key is found
	W.gates = W.subs.filter(Boolean).map((s) => ({ level: s.index, x: s.exit.x, z: s.exit.z, y: s.exit.y, nx: s.exit.nx, nz: s.exit.nz, unlocked: false, open: 0, final: s.index === LEVEL_COUNT }));
	W._regionById = new Map(W.regions.map((r) => [r.id, r]));
	W.info = W.subs[1].info;
	W.playerStart = W.subs[1].start;
	W.exit = W.subs[1].exit;
	return W;
}
/** Build the whole connected world for a run (retries with a nudged seed if a passage would cut through a room). */
function buildWorld(seed) {
	for (let k = 0; k < 30; k++) {
		const W = tryStitch((seed + k * 7919) >>> 0 || 1);
		if (W) return W;
	}
	throw new Error("World stitching failed");
}
