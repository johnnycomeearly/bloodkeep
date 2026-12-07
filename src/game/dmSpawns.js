// src/game/dmSpawns.js
// Randomized, well-separated anti-spawn-camp spawn selection for Deathmatch.

function isExcludedRegion(r, levelIndex) {
	if (!r || r.level !== levelIndex) return true;
	if (r.pit || r.lava || r.throne) return true;
	const id = String(r.id || "");
	if (id.startsWith("passage_")) return true;
	if (id.endsWith("gate_porch") || id.endsWith("throne_room")) return true;
	return false;
}

function overlapsBoxXZ(x, z, pad, x0, z0, x1, z1) {
	return x + pad > x0 && x - pad < x1 && z + pad > z0 && z - pad < z1;
}

/**
 * Collect safe, unobstructed spawn candidates distributed across the entire active level.
 */
function collectDeathmatchCandidates(level, nav, sub, playerRadius = .42) {
	const levelIndex = sub.index;
	const cell = level.cell;
	const pad = Math.max(playerRadius * 1.65, .85);
	const closedGates = (level.gates || []).filter((g) => !g.unlocked || (g.open || 0) < .85);
	const obstacles = level.obstacles || [];
	const props = level.props || [];
	const candidates = [];
	const seenBucket = new Set();

	const addIfSafe = (x, z, hintY = undefined, checkNav = true) => {
		const gx = Math.floor(x / cell);
		const gz = Math.floor(z / cell);
		if (!level.inBounds(gx, gz) || level.isSolid(gx, gz) || level.isPitAt(x, z)) return false;
		const reg = level.regionAt(x, z);
		if (isExcludedRegion(reg, levelIndex)) return false;
		if (checkNav && nav && !nav.isWalkable(gx, gz)) return false;

		const y = hintY !== undefined
			? level.floorAtForY(x, z, hintY + .5, 1.2)
			: level.floorAt(x, z);
		if (!Number.isFinite(y)) return false;
		if (hintY !== undefined && Math.abs(y - hintY) > 1.8) return false;

		if (level.towers && level.towers.length && level.inTowerShell(x, z, y + 1.0, pad)) return false;

		const ceilY = level.ceil ? level.ceil[gz * level.size + gx] : y + 6;
		if (ceilY - y < 2.2) return false;

		// Keep clear of closed exit gates so nobody spawns wedged against a locked door
		for (let i = 0; i < closedGates.length; i++) {
			const g = closedGates[i];
			if (Math.hypot(x - g.x, z - g.z) < 4.2 && Math.abs(y - (g.y || 0)) < 5) return false;
		}

		// Keep clear of cover/solid obstacles overlapping player body height
		for (let i = 0; i < obstacles.length; i++) {
			const ob = obstacles[i];
			if (!ob.cover && !ob.solid) continue;
			const obY0 = ob.y0 ?? -100;
			const obY1 = ob.y1 ?? 100;
			if (y + 1.8 <= obY0 || y >= obY1) continue;
			if (overlapsBoxXZ(x, z, pad, ob.x0, ob.z0, ob.x1, ob.z1)) return false;
		}

		// Keep clear of solid architectural props
		for (let i = 0; i < props.length; i++) {
			const p = props[i];
			if (!p.solid) continue;
			if (Math.abs((p.y ?? y) - y) > 2.2) continue;
			const hw = (p.w || 1.2) * .5 + pad;
			const hd = (p.d || 1.2) * .5 + pad;
			if (Math.abs(x - p.x) < hw && Math.abs(z - p.z) < hd) return false;
		}

		// 8-direction clearance check around spawn position
		const diag = pad * .75;
		const dirs = [
			[pad, 0], [-pad, 0], [0, pad], [0, -pad],
			[diag, diag], [diag, -diag], [-diag, diag], [-diag, -diag]
		];
		for (let i = 0; i < dirs.length; i++) {
			const nx = x + dirs[i][0];
			const nz = z + dirs[i][1];
			const cgx = Math.floor(nx / cell);
			const cgz = Math.floor(nz / cell);
			if (!level.inBounds(cgx, cgz) || level.isSolid(cgx, cgz) || level.isPitAt(nx, nz)) return false;
			const nReg = level.regionAt(nx, nz);
			if (isExcludedRegion(nReg, levelIndex)) return false;
			if (level.towers && level.towers.length && level.inTowerShell(nx, nz, y + 1.0, .15)) return false;
			const ny = level.floorAtForY(nx, nz, y + .5, 1.2);
			if (Math.abs(ny - y) > 1.05) return false;
		}

		// Coarse spatial bucket (~3.2m x 3.2m x 2m) keeps density balanced across small rooms and huge plains
		const bk = `${Math.round(x / 3.2)}:${Math.round(z / 3.2)}:${Math.round(y / 2)}`;
		if (seenBucket.has(bk)) return false;
		seenBucket.add(bk);
		candidates.push({ x, y, z, regionId: reg.id, corridor: !!reg.corridor });
		return true;
	};

	// 1) Sample walkable floor cells across every valid region in this level
	const regions = level.regions || [];
	for (let i = 0; i < regions.length; i++) {
		const r = regions[i];
		if (isExcludedRegion(r, levelIndex)) continue;
		const area = r.w * r.h;
		const step = area > 350 ? 2 : 1;
		for (let cz = r.z; cz < r.z + r.h; cz += step) {
			for (let cx = r.x; cx < r.x + r.w; cx += step) {
				const wx = (cx + .5) * cell;
				const wz = (cz + .5) * cell;
				addIfSafe(wx, wz, undefined, true);
			}
		}
	}

	// 2) Also include non-perched enemy/pickup spawn spots (covers elevated Tower decks & catwalks)
	for (const sp of level.enemySpawns || []) {
		if (sp.level !== levelIndex || sp.perch) continue;
		addIfSafe(sp.x, sp.z, sp.y, false);
	}
	for (const pk of level.pickupSpawns || []) {
		if (pk.level !== levelIndex) continue;
		addIfSafe(pk.x, pk.z, pk.y, false);
	}

	// Prefer full rooms over narrow corridors whenever we have ample room candidates
	const roomCandidates = candidates.filter((c) => !c.corridor);
	const pool = roomCandidates.length >= 16 ? roomCandidates : candidates;

	if (pool.length === 0 && sub && sub.start) {
		pool.push({
			x: sub.start.x,
			y: sub.start.y,
			z: sub.start.z,
			regionId: "start",
			corridor: false
		});
	}
	return pool;
}

/**
 * Randomly select well-separated anti-spawn-camp spawn points for `playerCount` players.
 * Guarantees strong pairwise distance, prefers broken line-of-sight and distinct rooms,
 * and randomizes across the entire map so players cannot predict or camp spawns.
 */
function selectDeathmatchSpawns(candidates, playerCount, rng, options = {}) {
	if (!Array.isArray(candidates) || candidates.length === 0 || playerCount <= 0) return [];
	const rand = () => (rng && typeof rng.next === "function" ? rng.next() : Math.random());
	const pickRandom = (arr) => arr[Math.floor(rand() * arr.length)];
	const lineClear = typeof options.lineClear === "function" ? options.lineClear : null;

	// Compute usable map span
	let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
	for (let i = 0; i < candidates.length; i++) {
		const c = candidates[i];
		if (c.x < minX) minX = c.x;
		if (c.x > maxX) maxX = c.x;
		if (c.z < minZ) minZ = c.z;
		if (c.z > maxZ) maxZ = c.z;
	}
	const mapSpan = Math.hypot(maxX - minX, maxZ - minZ);
	// Strong anti-camp distance floor scaled to map size (typically 48m..95m)
	const targetMinSep = options.minSeparation ?? Math.max(45, Math.min(95, mapSpan * .30));

	// Start from a uniformly random region (if multi-room) or random candidate across the entire map
	const byRegion = new Map();
	for (let i = 0; i < candidates.length; i++) {
		const key = candidates[i].regionId || "_";
		if (!byRegion.has(key)) byRegion.set(key, []);
		byRegion.get(key).push(candidates[i]);
	}
	const regionLists = Array.from(byRegion.values());
	const firstRegion = pickRandom(regionLists);
	const chosen = [pickRandom(firstRegion)];

	const distBetween = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.35, a.z - b.z);
	const hasDirectLos = (cand, prevList) => {
		if (!lineClear) return false;
		for (let i = 0; i < prevList.length; i++) {
			const p = prevList[i];
			if (Math.abs((cand.y || 0) - (p.y || 0)) > 4.2) continue;
			if (Math.hypot(cand.x - p.x, cand.z - p.z) > 140) continue;
			if (lineClear(cand.x, cand.z, p.x, p.z)) return true;
		}
		return false;
	};

	const thresholds = [
		targetMinSep,
		targetMinSep * .78,
		targetMinSep * .58,
		targetMinSep * .40,
		22,
		10,
		0
	];

	for (let slot = 1; slot < playerCount; slot++) {
		const scored = [];
		for (let i = 0; i < candidates.length; i++) {
			const c = candidates[i];
			let minD = Infinity;
			let sameRegion = false;
			for (let j = 0; j < chosen.length; j++) {
				const prev = chosen[j];
				const d = distBetween(c, prev);
				if (d < minD) minD = d;
				if (c.regionId && prev.regionId && c.regionId === prev.regionId) sameRegion = true;
			}
			if (minD < 1.5) continue;
			scored.push({ c, minD, sameRegion });
		}
		if (scored.length === 0) {
			chosen.push(pickRandom(candidates));
			continue;
		}

		let selected = null;
		for (let t = 0; t < thresholds.length && !selected; t++) {
			const thresh = thresholds[t];
			const farEnough = scored.filter((s) => s.minD >= thresh);
			if (farEnough.length === 0) continue;

			// Annotate LOS lazily only for candidates that passed the distance threshold
			const tier1 = []; // far + no LOS + different region
			const tier2 = []; // far + no LOS
			const tier3 = []; // far + different region
			for (let i = 0; i < farEnough.length; i++) {
				const item = farEnough[i];
				const los = hasDirectLos(item.c, chosen);
				if (!los && !item.sameRegion) tier1.push(item);
				if (!los) tier2.push(item);
				if (!item.sameRegion) tier3.push(item);
			}
			const pool = tier1.length ? tier1 : tier2.length ? tier2 : tier3.length ? tier3 : farEnough;

			// Pick randomly from well-spaced upper band of the chosen tier so spawns stay unpredictable yet never close
			let maxInPool = 0;
			for (let i = 0; i < pool.length; i++) {
				if (pool[i].minD > maxInPool) maxInPool = pool[i].minD;
			}
			const floorD = Math.max(thresh, maxInPool * .62);
			const topBand = pool.filter((s) => s.minD >= floorD);
			selected = pickRandom(topBand.length ? topBand : pool).c;
		}
		chosen.push(selected || pickRandom(candidates));
	}

	// Fisher-Yates shuffle so slot 0 (host) vs guests have zero positional bias
	for (let i = chosen.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		const tmp = chosen[i];
		chosen[i] = chosen[j];
		chosen[j] = tmp;
	}
	return chosen;
}

/**
 * Pick an open spawn facing angle (yaw) so the player never spawns staring into a wall.
 */
function chooseClearSpawnYaw(level, pt, rng, fallbackYaw = 0) {
	const rand = () => (rng && typeof rng.next === "function" ? rng.next() : Math.random());
	if (!level || typeof level.castGrid !== "function") return fallbackYaw;
	const maxDist = 24;
	const dirs = [];
	const count = 12;
	const offset = rand() * (Math.PI * 2 / count);
	let bestClear = 0;
	for (let i = 0; i < count; i++) {
		const yaw = offset + (i / count) * Math.PI * 2;
		const fx = -Math.sin(yaw);
		const fz = -Math.cos(yaw);
		const hit = level.castGrid(pt.x, pt.z, fx, fz, maxDist, (pt.y || 0) + 1.4, 0);
		const clear = hit ? hit.t : maxDist;
		if (clear > bestClear) bestClear = clear;
		dirs.push({ yaw, clear });
	}
	const good = dirs.filter((d) => d.clear >= Math.max(8, bestClear * .72));
	if (good.length > 0) return good[Math.floor(rand() * good.length)].yaw;
	dirs.sort((a, b) => b.clear - a.clear);
	return dirs[0]?.yaw ?? fallbackYaw;
}

/**
 * Pick a safe, anti-spawn-camp respawn point far from all currently living combatants.
 */
function selectDeathmatchRespawn(candidates, livingPlayers = [], rng = null, options = {}) {
	if (!Array.isArray(candidates) || candidates.length === 0) return null;
	const rand = () => (rng && typeof rng.next === "function" ? rng.next() : Math.random());
	const pickRandom = (arr) => arr[Math.floor(rand() * arr.length)];
	const alive = Array.isArray(livingPlayers) ? livingPlayers.filter((p) => p && p.alive !== false) : [];
	if (alive.length === 0) return pickRandom(candidates);
	const lineClear = typeof options.lineClear === "function" ? options.lineClear : null;

	const scored = [];
	for (let i = 0; i < candidates.length; i++) {
		const c = candidates[i];
		let minD = Infinity;
		let visible = false;
		for (let j = 0; j < alive.length; j++) {
			const p = alive[j];
			const d = Math.hypot(c.x - p.x, ((c.y || 0) - (p.y || 0)) * 1.35, c.z - p.z);
			if (d < minD) minD = d;
			if (!visible && lineClear && Math.abs((c.y || 0) - (p.y || 0)) <= 4.2 && d < 120) {
				if (lineClear(c.x, c.z, p.x, p.z)) visible = true;
			}
		}
		scored.push({ c, minD, visible });
	}

	const hidden = scored.filter((s) => !s.visible && s.minD >= 16);
	const farPool = hidden.length > 0 ? hidden : scored.filter((s) => s.minD >= 12);
	const pool = farPool.length > 0 ? farPool : scored;
	let maxD = 0;
	for (let i = 0; i < pool.length; i++) {
		if (pool[i].minD > maxD) maxD = pool[i].minD;
	}
	const topBand = pool.filter((s) => s.minD >= maxD * 0.65);
	return pickRandom(topBand.length > 0 ? topBand : pool).c;
}

export { collectDeathmatchCandidates, selectDeathmatchSpawns, selectDeathmatchRespawn, chooseClearSpawnYaw };
