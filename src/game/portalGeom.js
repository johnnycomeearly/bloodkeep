// Pure geometric layout helpers for 3D texture-wrapped portals at:
// 1. Forest entrance & exit stone passages (where indoor stone tunnels meet open forest clearings)
// 2. Tower doorway archway casings & sky-bridge curb/deck extensions (eliminating radial wall flare & chord gaps)

/**
 * Find every non-forest indoor passage/corridor cell that directly opens into a "forest" open cell.
 * Returns descriptors used to build solid 3D stone portal masonry wraps and overhead canopy patches.
 */
export function findForestPassageMouths(level) {
	const out = [];
	const N = level.size;
	const cs = level.cell;
	const D4 = [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1],
	];
	for (let cz = 0; cz < N; cz++) {
		for (let cx = 0; cx < N; cx++) {
			if (level.isSolid(cx, cz)) continue;
			const i = level.idx(cx, cz);
			const regId = level.regionOf[i] || "";
			if (!regId.startsWith("passage_")) continue;
			const theme = level.theme[i];
			if (theme === "forest" || level.outdoor[i] === 1) continue;
			for (const [dx, dz] of D4) {
				const fx = cx + dx;
				const fz = cz + dz;
				if (!level.inBounds(fx, fz) || level.isSolid(fx, fz)) continue;
				const fi = level.idx(fx, fz);
				if (level.theme[fi] !== "forest") continue;
				const floorY = level.floorY[i];
				const wallTop = level.wallTopAt(cx, cz);
				const forestCeil = level.wallTopAt(fx, fz);
				// Measure height of solid mass behind this passage cell (away from the forest) so the stone
				// gatehouse facade blends naturally into the Castle / Tower Gate masonry behind it.
				let backMassTop = wallTop + 4.2;
				const bx = cx - dx;
				const bz = cz - dz;
				const perpX = dz !== 0 ? 1 : 0;
				const perpZ = dx !== 0 ? 1 : 0;
				for (const s of [-1, 1]) {
					const sx = bx + perpX * s;
					const sz = bz + perpZ * s;
					if (level.inBounds(sx, sz) && level._roofMassH && !Number.isNaN(level._roofMassH[level.idx(sx, sz)])) {
						backMassTop = Math.max(backMassTop, level._roofMassH[level.idx(sx, sz)]);
					}
				}
				const portalTop = Math.max(wallTop + 4.2, Math.min(backMassTop, wallTop + 6.5));
				out.push({
					cx,
					cz,
					dx,
					dz,
					wx: cx * cs,
					wz: cz * cs,
					cs,
					theme,
					floorY,
					wallTop,
					portalTop,
					forestCeil,
				});
			}
		}
	}
	return out;
}

/**
 * Compute exact chord distance from tower center along the doorway axis to a circle of radius `R`
 * at cross-axis offset `off`. Returns 0 if `off >= R`.
 */
export function chordAlongAxis(R, off) {
	const d2 = R * R - off * off;
	return d2 > 0 ? Math.sqrt(d2) : 0;
}

/**
 * Compute the exact axis-aligned 3D stone doorway archway casing and bridge/tunnel tie-in bounds
 * for a round tower doorway `d` (with optional stub `st` from `level.towerStubs()`).
 *
 * Guarantees:
 * - Inner anchor `sIn` sits cleanly inside the inner cylinder (`T.R`) across the entire doorway + jamb width.
 * - Outer anchor `sOutFace` extends past the curved outer cylinder (`T.ROUT`) to form a crisp 3D stone frame.
 * - Bridge deck/curb tie-in `bridgeAnchor` embeds deep enough into the curved tower wall to eliminate chord gaps
 *   even at extreme doorway offsets (e.g. Bridge 2 at t = -6.75 where ROUT chord inset is 2.215 m).
 */
export function computeTowerDoorwayCasing(T, d, st, cellSize) {
	const C = d.ax === "x" ? T.cx : T.cz;
	const Cc = d.ax === "x" ? T.cz : T.cx;
	const line = Cc + d.t;
	const W0 = line - d.half;
	const W1 = line + d.half;
	const w0 = st?.w0 ?? W0;
	const w1 = st?.w1 ?? W1;
	const y = d.y0 + 0.35;
	const top = d.y1;
	const jambThick = 1.25;
	const lintelThick = 0.85;
	const cylCutMargin = 0.46;

	// Cross-axis distances from tower center to the inner doorway edges and outer jamb edges
	const innerEdgeOff = Math.max(Math.abs(W0 - Cc), Math.abs(W1 - Cc));
	const outerJambOff = Math.max(Math.abs(W0 - jambThick - Cc), Math.abs(W1 + jambThick - Cc));
	const cutOff = Math.max(Math.abs(W0 - cylCutMargin - Cc), Math.abs(W1 + cylCutMargin - Cc));

	// Deepest point where the cut cylinder wall meets the doorway opening on the inner cylinder (T.R)
	// and shallowest/deepest chord points on the outer cylinder (T.ROUT)
	const rInMin = chordAlongAxis(T.R, Math.min(T.R - 0.5, cutOff));
	const rOutMin = chordAlongAxis(T.ROUT, Math.min(T.ROUT - 0.5, outerJambOff));
	const rOutMax = chordAlongAxis(T.ROUT, Math.min(T.ROUT - 0.5, Math.min(Math.abs(W0 - Cc), Math.abs(W1 - Cc))));

	// Inner face of the 3D stone doorway casing (sits slightly inside the inner cylinder cut so zero slit)
	const sInDist = Math.max(T.R * 0.55, rInMin - 0.35);
	// Outer face of the 3D stone doorway frame (projects proudly 0.32 m outside the outer cylinder chord)
	const sOutDist = Math.min(T.ROUT + 0.45, Math.max(rOutMax + 0.32, rOutMin + 0.65));

	const sIn = C + d.sgn * sInDist;
	const sOutFace = C + d.sgn * sOutDist;

	// For sky-bridges, deck + stone side curbs run continuously from deep inside the curved outer wall
	// (at least 0.6 m behind rOutMin) out to the exact bridge grid boundary (st.a1).
	const bridgeHalf = cellSize / 2;
	const bW0 = line - bridgeHalf;
	const bW1 = line + bridgeHalf;
	const curbT = 0.45;
	const curbMaxOff = Math.max(Math.abs(bW0 - curbT - Cc), Math.abs(bW1 + curbT - Cc));
	const rOutCurbMin = chordAlongAxis(T.ROUT, Math.min(T.ROUT - 0.5, curbMaxOff));
	const rInCurbMin = chordAlongAxis(T.R, Math.min(T.R - 0.5, curbMaxOff));
	const bridgeEmbedDist = Math.max(rInCurbMin + 0.35, rOutCurbMin - 0.65);
	const bridgeAnchor = C + d.sgn * bridgeEmbedDist;

	return {
		ax: d.ax,
		sgn: d.sgn,
		C,
		Cc,
		line,
		W0,
		W1,
		w0,
		w1,
		bW0,
		bW1,
		curbT,
		y,
		top,
		jambThick,
		lintelThick,
		cylCutMargin,
		sIn,
		sOutFace,
		bridgeAnchor,
		rInMin,
		rOutMin,
		rOutMax,
		rOutCurbMin,
	};
}

/**
 * Compute the Z-plane and floor height where Level 4 (Heaven) begins beyond Level 3's Moon Throne golden gate.
 * Returns null if the level does not contain both the Moon Towers and Heaven (e.g. standalone Heaven).
 */
export function computeHeavenRealmGate(level) {
	if (!level || !level.towers || !level.towers.length) return null;
	const cloudy = (level.regions || []).filter((r) => r.cloudy);
	if (!cloudy.length) return null;
	const exitRoom = (level.regions || []).find((r) => r.level === 3 && (r.id === "L3:exit_room" || r.id === "exit_room"));
	if (!exitRoom) return null;
	const heavenY = Math.min(...cloudy.map((r) => r.floor ?? 0));
	const gateZ = exitRoom.z * level.cell;
	return { gateZ, heavenY };
}

/**
 * Determine whether Level 4 (Heaven) sky-realm geometry (clouds, golden temples, Throne of Heaven)
 * should be rendered for a camera at (camX, camY, camZ).
 * Hidden while viewing from the nighttime Moon Towers, bridges, Forest, Castle, or Hell so Heaven
 * never appears as floating slabs/rooms in the dark night sky; turns on seamlessly inside the
 * opaque white fog veil at the Moon Throne golden gate.
 */
export function shouldShowHeavenRealm(camX, camY, camZ, level) {
	const gate = computeHeavenRealmGate(level);
	if (!gate) return true;
	return camZ <= gate.gateZ + 0.6 && camY >= gate.heavenY - 14;
}

/**
 * Compute grounded exterior stone masonry bounds (extending all the way down to yB = -2)
 * for Level 3's Moon Throne building (exit_room) and its connecting elevated corridor (tw_exit_corr).
 */
export function computeTowerExitGroundBounds(level) {
	const room = (level.regions || []).find((r) => r.level === 3 && (r.id === "L3:exit_room" || r.id === "exit_room"));
	if (!room) return null;
	const cs = level.cell;
	const fy = room.floor;
	const xW = room.x * cs - 0.5;
	const xE = (room.x + room.w) * cs + 0.5;
	const zN = room.z * cs - 0.05;
	const zS = (room.z + room.h) * cs + 0.5;
	const yB = -2;
	const yT = room.ceil + 0.3;
	const corr = (level.regions || []).find((r) => r.level === 3 && (r.id === "L3:tw_exit_corr" || r.id === "tw_exit_corr"));
	let corridor = null;
	if (corr) {
		const cx0 = corr.x * cs;
		const cx1 = (corr.x + corr.w) * cs;
		const cz0 = zS;
		const cz1 = (corr.z + corr.h) * cs;
		corridor = {
			cx0,
			cx1,
			cz0,
			cz1,
			floor: corr.floor,
			ceil: corr.ceil,
			wallThick: 0.65,
			yB,
		};
	}
	return { room, fy, xW, xE, zN, zS, yB, yT, corridor };
}

