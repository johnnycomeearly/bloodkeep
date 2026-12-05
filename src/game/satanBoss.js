// src/game/satanBoss.js
// Pure gameplay helpers for the Satan boss fight:
// - Flying to grab ceiling or floor stalactites and throwing them
// - Picking/summoning crates & barrels to throw at the player for slow-mo ammo catches
// - Mid-air harpoon catch intersection for flying crates, barrels, and stalactites

function getArenaRegion(level) {
	if (!level || !Array.isArray(level.regions)) return null;
	return level.regions.find((r) => r && r.arena) || null;
}

function getArenaBounds(level) {
	const r = getArenaRegion(level);
	if (!r) return null;
	const cs = level.cell || 4.5;
	const margin = 3.2;
	return {
		x0: r.x * cs + margin,
		x1: (r.x + r.w) * cs - margin,
		z0: r.z * cs + margin,
		z1: (r.z + r.h) * cs - margin,
		floor: r.floor ?? 0,
		ceil: r.ceil ?? 34
	};
}

function isInArena(x, z, bounds, extraMargin = 0) {
	if (!bounds) return true;
	return x >= bounds.x0 - extraMargin && x <= bounds.x1 + extraMargin && z >= bounds.z0 - extraMargin && z <= bounds.z1 + extraMargin;
}

/**
 * Pick a stalactite inside Satan's arena to grab and throw.
 * Supports BOTH hanging ceiling stalactites (state === 0) and floor-stuck stalactites (state === 4).
 */
function pickSatanStalactite(stalactites, level, satan, player, rng) {
	if (!Array.isArray(stalactites) || stalactites.length === 0) return null;
	const bounds = getArenaBounds(level);
	const rand = () => (rng && typeof rng.next === "function" ? rng.next() : Math.random());
	const ceiling = [];
	const floor = [];
	for (let i = 0; i < stalactites.length; i++) {
		const st = stalactites[i];
		if (!st) continue;
		if (st.state !== 0 && st.state !== 4) continue;
		if (!isInArena(st.x, st.z, bounds, .5)) continue;
		const dSatan = Math.hypot(st.x - satan.x, st.z - satan.z);
		if (dSatan > 75) continue;
		if (st.state === 4) floor.push({ st, dSatan });
		else if ((st.len || 0) >= 1.35) ceiling.push({ st, dSatan });
	}
	// If floor stalactites are lying in the arena, Satan often swoops down to yank one off the floor;
	// otherwise he flies up to rip one straight off the cavern ceiling.
	const wantFloor = floor.length > 0 && (ceiling.length === 0 || rand() < .42);
	const pool = wantFloor ? floor : (ceiling.length > 0 ? ceiling : floor);
	if (!pool.length) return null;
	// Prefer reasonably nearby spikes (not right on top of the player so he has a clean throw arc)
	const ranked = pool
		.map((item) => {
			const dPlayer = player ? Math.hypot(item.st.x - player.x, item.st.z - player.z) : 18;
			const distScore = item.dSatan + (dPlayer < 7 ? 24 : 0);
			return { ...item, score: distScore };
		})
		.sort((a, b) => a.score - b.score);
	const topK = Math.min(ranked.length, 6);
	const chosen = ranked[Math.floor(rand() * topK)].st;
	return {
		st: chosen,
		source: chosen.state === 4 ? "floor" : "ceiling"
	};
}

/**
 * Compute Satan's safe 3D flight target (x, z, leapY) to grab a ceiling or floor stalactite.
 */
function computeSatanFlightTarget(st, source, level, satan) {
	const bounds = getArenaBounds(level);
	let tx = st.x;
	let tz = st.z;
	// Offset slightly back from the stalactite so his hands reach right into it
	const dx = tx - satan.x;
	const dz = tz - satan.z;
	const d = Math.hypot(dx, dz) || 1;
	const standOff = source === "ceiling" ? 1.8 : 2.3;
	if (d > standOff) {
		tx -= (dx / d) * standOff;
		tz -= (dz / d) * standOff;
	}
	if (bounds) {
		tx = Math.max(bounds.x0, Math.min(bounds.x1, tx));
		tz = Math.max(bounds.z0, Math.min(bounds.z1, tz));
	}
	const floorY = level && typeof level.floorAt === "function" ? level.floorAt(tx, tz) : (bounds?.floor ?? 0);
	const ceilY = bounds?.ceil ?? 34;
	const maxLeapY = Math.max(3, ceilY - floorY - 8.2);
	let targetLeapY;
	if (source === "ceiling") {
		// Hover high enough that Satan's raised arms (~6.2m above his feet) reach the hanging stalactite
		const tipY = (st.top || ceilY - 2) - (st.len || 2.5);
		targetLeapY = Math.max(5.5, Math.min(maxLeapY, tipY - floorY - 4.2));
	} else {
		// Low swoop hover just above the floor stalactite so he can yank it up
		targetLeapY = Math.max(.4, Math.min(2.2, (st.fy ?? floorY) - floorY + .6));
	}
	return { x: tx, z: tz, leapY: targetLeapY };
}

/**
 * Pick the nearest loose crate or barrel in Satan's arena (if any exist).
 */
function pickSatanCrateOrBarrel(propsList, level, satan) {
	if (!Array.isArray(propsList) || !propsList.length) return null;
	const bounds = getArenaBounds(level);
	let best = null;
	let bestD = Infinity;
	for (let i = 0; i < propsList.length; i++) {
		const pr = propsList[i];
		if (!pr || pr.removed || pr.held || pr.claimed || pr.harpooned) continue;
		if (pr.kind !== "crate" && pr.kind !== "barrel") continue;
		if (!isInArena(pr.x, pr.z, bounds, 1.5)) continue;
		const d = Math.hypot(pr.x - satan.x, pr.z - satan.z);
		if (d < bestD) {
			bestD = d;
			best = pr;
		}
	}
	return best;
}

/**
 * Compute ballistic throw velocity (vx, vy, vz) from origin to target with gravity.
 */
function computeThrowVelocity(ox, oy, oz, tx, ty, tz, speed = 15, gravity = 11) {
	const dx = tx - ox;
	const dy = ty - oy;
	const dz = tz - oz;
	const horiz = Math.hypot(dx, dz) || 1;
	const flightT = Math.max(.22, Math.min(2.8, horiz / Math.max(4, speed)));
	return {
		vx: dx / flightT,
		vy: dy / flightT + .5 * gravity * flightT,
		vz: dz / flightT,
		flightT
	};
}

/**
 * Ray-sphere test against airborne throwable projectiles (crates, barrels, stalactites)
 * so the player can hook and catch them mid-air with the harpoon (especially in slow motion).
 */
function findCatchableProjectile(projectiles, ox, oy, oz, dx, dy, dz, maxT, radius = 1.25) {
	if (!Array.isArray(projectiles) || !projectiles.length) return null;
	let best = null;
	let bestT = maxT;
	for (let i = 0; i < projectiles.length; i++) {
		const p = projectiles[i];
		if (!p) continue;
		if (p.kind !== "crate" && p.kind !== "barrel" && p.kind !== "stalactite") continue;
		const rx = p.x - ox;
		const ry = p.y - oy;
		const rz = p.z - oz;
		const proj = rx * dx + ry * dy + rz * dz;
		if (proj < -.35 || proj > bestT + radius) continue;
		const clamped = Math.max(0, Math.min(bestT, proj));
		const cx = ox + dx * clamped;
		const cy = oy + dy * clamped;
		const cz = oz + dz * clamped;
		const d = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
		if (d <= radius && clamped < bestT) {
			bestT = clamped;
			best = { projectile: p, index: i, t: clamped, px: p.x, py: p.y, pz: p.z };
		}
	}
	return best;
}

export {
	getArenaRegion,
	getArenaBounds,
	isInArena,
	pickSatanStalactite,
	computeSatanFlightTarget,
	pickSatanCrateOrBarrel,
	computeThrowVelocity,
	findCatchableProjectile
};
