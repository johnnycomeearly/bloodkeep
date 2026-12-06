// Procedural level generator.
// Every level keeps the same basic flow:
//   START -> big hub -> (side rooms, one of them holds the KEY across a chasm/ravine)
//         -> corridor -> big arena -> gate corridor -> EXIT room with the sealed gate.
// Room sizes, positions, kinds, catwalks, trunks/pillars, enemies and items are all random.
// Level 1 is a castle, level 2 is a demon forest.
import { REGIONS, OBSTACLES, CELL_SIZE } from "./constants.js";

var SIZE = 82;

var CASTLE_KINDS = {
	courtyard: { theme: "courtyard", outdoor: true, ceil: [14, 17], names: ["Moonlit Courtyard", "Broken Parade Ground"], pillars: true },
	yard: { theme: "stone", outdoor: true, ceil: [14, 16], names: ["Garrison Yard", "Siege Yard"], pillars: true },
	hall: { theme: "stone", ceil: [11, 14], names: ["Great Hall", "Hall of Banners", "Feast Hall"], pillars: true, banner: true, carpet: 2.6 },
	chapel: { theme: "blood", ceil: [10, 13], names: ["Ruined Chapel", "Bloody Chapel"], pillars: true, banner: true, carpet: 2.4, altar: true },
	crypt: { theme: "crypt", ceil: [6, 8], names: ["Bone Crypt", "Ossuary", "Catacomb Hall"], pillars: true, chains: true, sarcophagi: true },
	pit: { theme: "blood", outdoor: true, ceil: [15, 17], names: ["Sunken Blood Yard", "Slaughter Yard"], pillars: true, chains: false }
};
var FOREST_KINDS = {
	glade: { names: ["Moonlit Glade", "Pale Glade", "Fallen Glade"], trunks: [2, 4] },
	grove: { names: ["Elder Grove", "Black Grove", "Rotwood Grove"], trunks: [6, 9] },
	hollow: { names: ["Wolf Hollow", "Bone Hollow", "Howling Hollow"], trunks: [3, 5] },
	ridge: { names: ["Canopy Ridge", "Raven Ridge", "Highroot Ridge"], trunks: [3, 5], walkway: true },
	thicket: { names: ["Owl Thicket", "Thorn Thicket", "Gloam Thicket"], trunks: [4, 7] }
};

function rint(rng, a, b) {
	return rng.int(a, b);
}
function pickKey(rng, obj) {
	const keys = Object.keys(obj);
	return keys[Math.floor(rng.next() * keys.length)];
}

export function generateLevel(index, rng) {
	for (let attempt = 0; attempt < 40; attempt++) {
		const g = tryGenerate(index, rng);
		if (g) return g;
	}
	throw new Error("Level generation failed");
}

function tryGenerate(index, rng) {
	if (index === 3) return generateTower(rng);
	if (index === 4) return generateHeaven(rng);
	if (index === 5) return generateHell(rng);
	const forest = index === 2;
	const g = {
		forest,
		regions: [],
		catwalks: [],
		obstacles: [],
		pillars: [],
		braziers: [],
		props: [],
		spawns: [],
		pickups: [],
		bones: [],
		startId: forest ? "forest_start" : "drawbridge",
		exitId: "exit_room",
		keyRoom: null
	};
	const occ = new Uint8Array(SIZE * SIZE);
	const inb = (x, z) => x >= 0 && z >= 0 && x < SIZE && z < SIZE;
	const mark = (x, z, w, h) => {
		for (let cz = z; cz < z + h; cz++) for (let cx = x; cx < x + w; cx++) if (inb(cx, cz)) occ[cz * SIZE + cx] = 1;
	};
	const isFree = (x, z, w, h, pad) => {
		if (x - pad < 1 || z - pad < 1 || x + w + pad > SIZE - 1 || z + h + pad > SIZE - 1) return false;
		for (let cz = z - pad; cz < z + h + pad; cz++) for (let cx = x - pad; cx < x + w + pad; cx++) if (occ[cz * SIZE + cx]) return false;
		return true;
	};
	const rooms = [];
	const addRegion = (r) => {
		g.regions.push(r);
		mark(r.x, r.z, r.w, r.h);
		return r;
	};
	const ceilFor = (kind) => forest ? rint(rng, 30, 36) : rint(rng, kind.ceil[0], kind.ceil[1]);

	// ---------------- start chain (fixed place, so the drawbridge / gate art lines up) ----------------
	if (!forest) {
		for (const id of ["drawbridge_entry", "drawbridge", "gatehouse", "entry_corridor"]) addRegion({ ...REGIONS.find((r) => r.id === id) });
		for (const ob of OBSTACLES) if (ob.id === "db_rail_w" || ob.id === "db_rail_e") g.obstacles.push({ ...ob });
	} else {
		addRegion({ id: "forest_start", x: 33, z: 70, w: 10, h: 8, floor: 0, ceil: 34, theme: "forest", name: "Forest Edge" });
		addRegion({ id: "forest_trail", x: 36, z: 62, w: 4, h: 8, floor: 0, ceil: 34, theme: "forest", corridor: true });
	}
	const startRoom = { role: "start", region: g.regions[forest ? 0 : 1], depth: 0 };

	// ---------------- spine: hub A, corridor, hub B (arena), gate corridor, exit room ----------------
	let hAh = rint(rng, 14, 18), c1h = rint(rng, 4, 6), hBh = rint(rng, 14, 16), c2h = rint(rng, 6, 7), exh = rint(rng, 10, 11);
	const centerShift = () => rint(rng, -3, 3);
	const hubKind = (role) => {
		if (forest) return pickKey(rng, { glade: 1, grove: 1, ridge: 1, hollow: 1 });
		return role === "hubB" ? pickKey(rng, { hall: 1, chapel: 1, pit: 1, crypt: 1 }) : pickKey(rng, { courtyard: 1, yard: 1, hall: 1 });
	};
	const makeRoom = (role, kindName, x, z, w, h, depth) => {
		const kd = forest ? FOREST_KINDS[kindName] : CASTLE_KINDS[kindName];
		const r = {
			id: role + "_" + rooms.length,
			x, z, w, h,
			floor: 0,
			ceil: ceilFor(kd),
			theme: forest ? "forest" : kd.theme,
			outdoor: !!kd.outdoor,
			name: kd.names[Math.floor(rng.next() * kd.names.length)],
			banner: !!kd.banner,
			carpet: kd.carpet || 0,
			chains: !!kd.chains
		};
		addRegion(r);
		const room = { role, kind: kindName, kd, region: r, depth, walk: [], trunks: [] };
		rooms.push(room);
		return room;
	};
	// hub A (sits right on top of the start chain)
	const hAw = rint(rng, 18, 26);
	const hAx = Math.max(3, Math.min(SIZE - 3 - hAw, 38 - (hAw >> 1) + centerShift()));
	const hubA = makeRoom("hubA", hubKind("hubA"), hAx, 62 - hAh, hAw, hAh, 1);
	// corridor north
	const hBw = rint(rng, 20, 28);
	const hBx = Math.max(3, Math.min(SIZE - 3 - hBw, 38 - (hBw >> 1) + centerShift()));
	const c1x = rint(rng, Math.max(hubA.region.x + 2, hBx + 2), Math.min(hubA.region.x + hAw - 6, hBx + hBw - 6));
	const c1z = hubA.region.z - c1h;
	const corr = (id, x, z, w, h, name) => addRegion({
		id, x, z, w, h, floor: 0, theme: forest ? "forest" : "crypt", ceil: forest ? 34 : 7, corridor: true, name
	});
	corr("corr_1", c1x, c1z, 4, c1h);
	const hubB = makeRoom("hubB", hubKind("hubB"), hBx, c1z - hBh, hBw, hBh, 2);
	// gate corridor + exit room
	const exw = rint(rng, 14, 20);
	const c2x = rint(rng, hubB.region.x + 2, hubB.region.x + hBw - 6);
	const c2z = hubB.region.z - c2h;
	corr("corr_2", c2x, c2z, 4, c2h);
	const exx = Math.max(3, Math.min(SIZE - 3 - exw, c2x + 2 - (exw >> 1)));
	const exitRoom = forest
		? makeRoom("exit", "glade", exx, c2z - exh, exw, exh, 3)
		: makeRoom("exit", "hall", exx, c2z - exh, exw, exh, 3);
	exitRoom.region.id = "exit_room";
	exitRoom.region.name = forest ? "Heartwood Hollow" : "Throne Room";
	exitRoom.region.carpet = forest ? 0 : 3;
	exitRoom.region.banner = !forest;
	if (forest) exitRoom.region.ceil = 36;
	if (exitRoom.region.z < 3) return null;
	exitRoom.region.outdoor = false;

	// ---------------- side rooms ----------------
	const sides = [];
	const keySide = rng.sign();
	// the key room (chasm / ravine). Oriented north-south, entered from the hub's side.
	{
		const hub = hubA;
		let placed = false;
		for (let tries = 0; tries < 40 && !placed; tries++) {
			const side = tries < 20 ? keySide : -keySide;
			const flip = rng.next() < .5;
			const kw = rint(rng, 12, 14);
			const kh = 19;
			const clen = rint(rng, 3, 6);
			const corrZ = rint(rng, hub.region.z + 1, hub.region.z + hub.region.h - 4);
			const kz = flip ? corrZ - 1 : corrZ - 14;
			let cx0, kx;
			if (side < 0) {
				cx0 = hub.region.x - clen;
				kx = cx0 - kw;
			} else {
				cx0 = hub.region.x + hub.region.w;
				kx = cx0 + clen;
			}
			if (!isFree(kx, kz, kw, kh, 1) || !isFree(cx0, corrZ, clen, 4, 0)) continue;
			corr("corr_key", cx0, corrZ, clen, 4);
			const kr = {
				id: "key_room", x: kx, z: kz, w: kw, h: kh, floor: 0, ceil: forest ? 34 : 9,
				theme: forest ? "forest" : "blood", name: forest ? "The Hollow Ravine" : "The Crimson Abyss", chains: !forest
			};
			addRegion(kr);
			// pit band: 8 rows, between the entry ledge and the key ledge
			const bandZ = flip ? kz + 5 : kz + 6;
			const pw = Math.max(2, Math.floor(kw / 4));
			const px = kx + ((kw - pw) >> 1);
			g.regions.push({
				id: "key_chasm", x: kx, z: bandZ, w: kw, h: 8, floor: 0, ceil: kr.ceil, theme: forest ? "forest" : "blood", pit: true, pitFloor: -9.5,
				name: forest ? "The Black Ravine" : "The Crimson Abyss",
				platforms: [
					{ x: px, z: bandZ + 1, w: pw, h: 2, y: -.2, theme: forest ? "wood" : "blood" },
					{ x: px, z: bandZ + 4, w: pw, h: 2, y: -.3, theme: forest ? "wood" : "blood" }
				]
			});
			const keyZ = flip ? kz + kh - 2 : kz + 1.5;
			g.keyRoom = { x: kx, z: kz, w: kw, h: kh, flip, bandZ, entryZ: corrZ, side };
			g.keyPos = { cx: kx + kw / 2, cz: keyZ };
			rooms.push({ role: "key", kind: "ravine", kd: {}, region: kr, depth: 2, walk: [], trunks: [], ledgeFar: { z0: flip ? bandZ + 8 : kz, z1: flip ? kz + kh : bandZ }, ledgeNear: { z0: flip ? kz : bandZ + 8, z1: flip ? bandZ : kz + kh } });
			placed = true;
		}
		if (!placed) return null;
	}
	// other side rooms (one on the free side of hub A, up to two on hub B)
	const addSideRoom = (hub, side, depth) => {
		for (let tries = 0; tries < 25; tries++) {
			const clen = rint(rng, 3, 6);
			const rw = rint(rng, 11, 16);
			const rh = rint(rng, 12, 18);
			const corrZ = rint(rng, hub.region.z + 1, hub.region.z + hub.region.h - 4);
			const rz = rint(rng, Math.max(2, corrZ + 4 - rh), Math.min(corrZ, 79 - rh));
			let cx0, rx;
			if (side < 0) {
				cx0 = hub.region.x - clen;
				rx = cx0 - rw;
			} else {
				cx0 = hub.region.x + hub.region.w;
				rx = cx0 + clen;
			}
			if (rx < 2 || rx + rw > SIZE - 2) continue;
			if (!isFree(rx, rz, rw, rh, 1) || !isFree(cx0, corrZ, clen, 4, 0)) continue;
			corr("corr_s" + rooms.length, cx0, corrZ, clen, 4);
			const kindName = forest ? pickKey(rng, { glade: 1, grove: 1, hollow: 1, thicket: 1, ridge: 1 }) : pickKey(rng, { crypt: 2, chapel: 1, yard: 1, hall: 1, pit: 1 });
			const room = makeRoom("side", kindName, rx, rz, rw, rh, depth);
			room.doorSide = -side;
			return room;
		}
		return null;
	};
	addSideRoom(hubA, -keySide, 1);
	if (rng.next() < .85) addSideRoom(hubB, rng.sign(), 2);
	if (rng.next() < .5) addSideRoom(hubB, rng.sign(), 2);

	// ---------------- walkways (catwalk + ramps) ----------------
	const walkMask = new Uint8Array(SIZE * SIZE);
	const markWalk = (x0, z0, x1, z1, pad) => {
		for (let cz = Math.floor(z0) - pad; cz <= Math.ceil(z1) + pad; cz++) for (let cx = Math.floor(x0) - pad; cx <= Math.ceil(x1) + pad; cx++) if (inb(cx, cz)) walkMask[cz * SIZE + cx] = 1;
	};
	let cwId = 0;
	const MIN_CASTLE_WALKWAY_CEIL = 12;
	const MIN_CASTLE_WALKWAY_HEADROOM = 5.5;
	const addWalkway = (room, big) => {
		const r = room.region;
		// Castle indoor rooms with low ceilings (e.g. crypts at 6-8 m, low chapels/halls) never get walkways or sloped ramps.
		if (!forest && !r.outdoor && r.ceil < MIN_CASTLE_WALKWAY_CEIL) return false;
		const maxH = !forest && !r.outdoor ? Math.min(7, r.ceil - MIN_CASTLE_WALKWAY_HEADROOM) : 7;
		if (!forest && maxH < 5.5) return false;
		const H = forest ? Math.round(rng.range(4, 6) * 10) / 10 : Math.round(rng.range(5.5, maxH) * 10) / 10;
		const slope = .8;
		const rampLen = Math.ceil(H / slope);
		const theme = forest ? "wood" : (r.theme === "courtyard" ? "courtyard" : "stone");
		const northSide = rng.next() < .5;
		const wid = 1.7;
		const mk = (o) => ({ thickness: .6, railings: true, pillars: true, theme, ...o });
		const alongZ = r.h >= rampLen + (forest ? 6 : 7) && r.w >= (forest ? 12 : 14) && rng.next() < .6;
		const alongX = !alongZ && r.w >= rampLen + 14 && r.h >= 9;
		if (!alongZ && !alongX) return false;
		const parts = [];
		let spine;
		if (alongZ) {
			const x0 = r.x + 4;
			const x1 = r.x + r.w - 4;
			const z0 = northSide ? r.z + 2 : r.z + r.h - 2 - wid;
			spine = mk({ id: "cw_" + (cwId++), cx0: x0, cz0: z0, cx1: x1, cz1: z0 + wid, y0: H });
			parts.push(spine);
			const nRamps = rng.next() < .65 ? 2 : 1;
			const ends = rng.next() < .5 ? ["w", "e"] : ["e", "w"];
			for (let k = 0; k < nRamps; k++) {
				const rx0 = ends[k] === "w" ? x0 : x1 - wid;
				const o = northSide
					? { cx0: rx0, cz0: spine.cz1, cx1: rx0 + wid, cz1: spine.cz1 + rampLen, slope: "N" }
					: { cx0: rx0, cz0: spine.cz0 - rampLen, cx1: rx0 + wid, cz1: spine.cz0, slope: "S" };
				parts.push(mk({ id: "cw_" + (cwId++), y0: 0, y1: H, thickness: .55, stairs: !forest && rng.next() < .5, ...o }));
			}
			if (forest) for (const ex of [x0 - 3, x1]) {
				if (ex < r.x + 1 || ex + 3 > r.x + r.w - 1) continue;
				room.trunks.push({ x: ex, z: Math.floor(spine.cz0) - 1, s: 3 });
			}
		} else {
			const two = r.w >= 2 * rampLen + 14 && rng.next() < .6;
			const z0 = northSide ? r.z + 2 : r.z + r.h - 2 - wid;
			const wx0 = r.x + 2;
			const ex1 = r.x + r.w - 2;
			const sx0 = wx0 + rampLen;
			const sx1 = two ? ex1 - rampLen : ex1;
			spine = mk({ id: "cw_" + (cwId++), cx0: sx0, cz0: z0, cx1: sx1, cz1: z0 + wid, y0: H });
			parts.push(spine);
			parts.push(mk({ id: "cw_" + (cwId++), cx0: wx0, cz0: z0, cx1: sx0, cz1: z0 + wid, y0: 0, y1: H, slope: "E", thickness: .55, stairs: !forest && rng.next() < .5 }));
			if (two) parts.push(mk({ id: "cw_" + (cwId++), cx0: sx1, cz0: z0, cx1: ex1, cz1: z0 + wid, y0: 0, y1: H, slope: "W", thickness: .55, stairs: !forest && rng.next() < .5 }));
			if (forest) {
				const tz = northSide ? Math.ceil(z0 + wid) : Math.floor(z0) - 3;
				room.trunks.push({ x: sx0 + 1, z: tz, s: 3 });
				if (sx1 - sx0 > 12) room.trunks.push({ x: sx1 - 4, z: tz, s: 3 });
			}
		}
		// forest: huge tree branches grow off the walkway sideways and can be walked on
		if (forest) {
			const goesSouth = spine.cz0 - r.z < r.z + r.h - spine.cz1;
			const nBr = rng.next() < .5 ? 3 : 2;
			const bw = 1.4;
			const spanX0 = spine.cx0 + (alongZ ? 3.5 : 2);
			const spanX1 = spine.cx1 - (alongZ ? 3.5 : 2);
			const placed = [];
			for (let tries = 0; tries < 12 && placed.length < nBr; tries++) {
				if (spanX1 - spanX0 < bw + 1) break;
				const bx0 = Math.round((spanX0 + rng.next() * (spanX1 - spanX0 - bw)) * 2) / 2;
				if (placed.some((q) => Math.abs(q - bx0) < bw + 4)) continue;
				const avail = Math.floor((goesSouth ? r.z + r.h - 2 - spine.cz1 : spine.cz0 - (r.z + 2)) * 2) / 2;
				const len = Math.min(avail, Math.round(rng.range(5, 8) * 2) / 2);
				if (len < 3.5) break;
				const bz0 = goesSouth ? spine.cz1 : spine.cz0 - len;
				const bz1 = goesSouth ? spine.cz1 + len : spine.cz0;
				if (bz0 < r.z + 2 || bz1 > r.z + r.h - 2) continue;
				// stay clear of the ramps
				if (parts.some((c) => c !== spine && bx0 < c.cx1 + 1 && bx0 + bw > c.cx0 - 1 && bz0 < c.cz1 && bz1 > c.cz0)) continue;
				placed.push(bx0);
				parts.push(mk({ id: "cw_" + (cwId++), cx0: bx0, cz0: bz0, cx1: bx0 + bw, cz1: bz1, y0: H, railings: false, pillars: false, thickness: 1.1, branch: true }));
				// a trunk-sized knot at the tip so the branch looks like it grows out of a tree
				const tipZ = goesSouth ? Math.ceil(bz1) : Math.floor(bz0) - 2;
				if (tipZ >= r.z + 1 && tipZ + 2 <= r.z + r.h - 1) room.trunks.push({ x: Math.round(bx0), z: tipZ, s: 2 });
			}
		}
		for (const c of parts) {
			g.catwalks.push(c);
			markWalk(c.cx0, c.cz0, c.cx1, c.cz1, 1);
		}
		room.walk.push({ spine, ramps: parts.slice(1), H });
		return true;
	};
	for (const room of rooms) {
		if (room.role === "key") continue;
		const want = forest ? (room.kind === "ridge" || room.role === "hubA" || room.role === "hubB" || (room.kind === "grove" || room.kind === "thicket") && rng.next() < .5) : (room.role === "hubA" || room.role === "hubB" || room.role === "exit" && rng.next() < .3);
		if (want && rng.next() < .92) addWalkway(room, room.role === "hubA" || room.role === "hubB");
	}

	// ---------------- trunks (forest) / pillars (castle) ----------------
	const solidFor = new Set();
	const addBlock = (x, z, w, h, cutCorners) => {
		for (let cz = z; cz < z + h; cz++) for (let cx = x; cx < x + w; cx++) {
			if (cutCorners && (cx === x || cx === x + w - 1) && (cz === z || cz === z + h - 1)) continue;
			g.pillars.push([cx, cz]);
			solidFor.add(cz * SIZE + cx);
		}
	};
	const nearDoor = (room, x, z, w, h) => {
		const r = room.region;
		// keep a clear lane in front of every door: the room's border cells next to corridors
		for (const c of g.regions) {
			if (!c.corridor) continue;
			if (c.x + c.w < r.x - 1 || c.x > r.x + r.w + 1 || c.z + c.h < r.z - 1 || c.z > r.z + r.h + 1) continue;
			if (x - 3 < c.x + c.w && x + w + 3 > c.x && z - 3 < c.z + c.h && z + h + 3 > c.z) return true;
		}
		return false;
	};
	const blocksOverlap = (room, x, z, s) => {
		for (let cz = z - 1; cz < z + s + 1; cz++) for (let cx = x - 1; cx < x + s + 1; cx++) if (solidFor.has(cz * SIZE + cx) || walkMask[cz * SIZE + cx]) return true;
		return false;
	};
	// ---------------- forest canopy walkways (Johnny): long wooden walkways high up in the trees, hung between two
	// giant trunks, no ramps and no posts to the ground. Enemies placed up there never leave them on their own.
	if (forest) for (const room of rooms) {
		room.canopy = [];
		const r = room.region;
		if (room.role === "key" || room.role === "start" || r.w < 13 || r.h < 13) continue;
		const want = rng.next() < .4 ? 2 : 1;
		for (let tries = 0; tries < 120 && room.canopy.length < want; tries++) {
			const H = Math.round(rng.range(11, 15) * 10) / 10;
			const wid = 2.2, s3 = tries < 60 ? 3 : 2;
			const alongX = rng.next() < .5;
			const span = alongX ? r.w : r.h;
			const len = Math.min(span - 10, rint(rng, 8, 16));
			if (len < 7) continue;
			let x0, z0, x1, z1, tA, tB;
			if (alongX) {
				x0 = rint(rng, r.x + 4, r.x + r.w - 4 - len);
				z0 = rint(rng, r.z + 4, r.z + r.h - 4 - Math.ceil(wid));
				x1 = x0 + len; z1 = z0 + wid;
				tA = { x: x0 - s3, z: Math.round(z0 + wid / 2 - s3 / 2), s: s3 };
				tB = { x: x1, z: tA.z, s: s3 };
			} else {
				z0 = rint(rng, r.z + 4, r.z + r.h - 4 - len);
				x0 = rint(rng, r.x + 4, r.x + r.w - 4 - Math.ceil(wid));
				z1 = z0 + len; x1 = x0 + wid;
				tA = { x: Math.round(x0 + wid / 2 - s3 / 2), z: z0 - s3, s: s3 };
				tB = { x: tA.x, z: z1, s: s3 };
			}
			const cellsFree = (x, z, n) => {
				for (let cz = z; cz < z + n; cz++) for (let cx = x; cx < x + n; cx++) if (walkMask[cz * SIZE + cx] || solidFor.has(cz * SIZE + cx)) return false;
				return true;
			};
			// both trunks inside the room, clear of doors, other walkways and trunks
			const fits = (t) => t.x >= r.x + 1 && t.z >= r.z + 1 && t.x + t.s <= r.x + r.w - 1 && t.z + t.s <= r.z + r.h - 1 && !nearDoor(room, t.x, t.z, t.s, t.s) && cellsFree(t.x, t.z, t.s);
			if (!fits(tA) || !fits(tB)) continue;
			let clash = false;
			for (let cz = Math.floor(z0) - 1; cz <= Math.ceil(z1) + 1 && !clash; cz++) for (let cx = Math.floor(x0) - 1; cx <= Math.ceil(x1) + 1; cx++) if (solidFor.has(cz * SIZE + cx)) { clash = true; break; }
			if (clash) continue;
			const cw = { id: "cw_" + (cwId++), cx0: x0, cz0: z0, cx1: x1, cz1: z1, y0: H, thickness: .5, railings: true, pillars: false, theme: "wood", canopy: true };
			g.catwalks.push(cw);
			markWalk(x0, z0, x1, z1, 1);
			room.trunks.push(tA, tB);
			// reserve the trunks so later trunks / cover keep their distance
			markWalk(tA.x, tA.z, tA.x + s3, tA.z + s3, 0);
			markWalk(tB.x, tB.z, tB.x + s3, tB.z + s3, 0);
			room.canopy.push({ spine: cw, H, alongX });
			// hanging lanterns along it so it can be seen from the forest floor
			g.lanterns ||= [];
			const nL = Math.max(2, Math.round(len / 5));
			for (let k = 0; k < nL; k++) {
				const t = (k + .5) / nL;
				const lx = alongX ? x0 + t * (x1 - x0) : x0 + .15;
				const lz = alongX ? z0 + .15 : z0 + t * (z1 - z0);
				g.lanterns.push({ x: lx * CELL_SIZE, y: H + 2.6, z: lz * CELL_SIZE });
			}
		}
	}
	for (const room of rooms) {
		const r = room.region;
		if (room.role === "key") {
			// two tall trunks / pillars on the ledges give the key room some shape
			continue;
		}
		if (forest) {
			for (const t of room.trunks) {
				const s = t.s;
				addBlock(t.x, t.z, s, s, false);
			}
			const [a, b] = room.kd.trunks || [2, 4];
			let want = rint(rng, a, b);
			if (room.role === "exit") want = Math.max(2, want - 1);
			for (let tries = 0; tries < 60 && want > 0; tries++) {
				const s = rng.next() < .22 ? 3 : 2;
				const tx = rint(rng, r.x + 3, r.x + r.w - 3 - s);
				const tz = rint(rng, r.z + 3, r.z + r.h - 3 - s);
				if (tx < r.x + 3 || tz < r.z + 3) continue;
				if (nearDoor(room, tx, tz, s, s) || blocksOverlap(room, tx, tz, s)) continue;
				// exit room: keep the gate approach clear
				if (room.role === "exit" && tz < r.z + 6) continue;
				addBlock(tx, tz, s, s, false);
				want--;
			}
		} else if (room.kd.pillars) {
			const rowsX = [r.x + 3, r.x + r.w - 4];
			if (r.w < 12) rowsX.length = 1;
			const step = rint(rng, 5, 7);
			for (const px of rowsX) for (let pz = r.z + 3; pz < r.z + r.h - 2; pz += step) {
				if (nearDoor(room, px, pz, 1, 1) || walkMask[pz * SIZE + px] || solidFor.has(pz * SIZE + px)) continue;
				if (room.role === "exit" && pz < r.z + 4) continue;
				addBlock(px, pz, 1, 1, false);
			}
		}
	}

	// ---------------- cover: stumps / logs (forest) and broken walls (castle) to hide behind ----------------
	const coverCells = [];
	for (const room of rooms) {
		const r = room.region;
		if (room.role === "key" || r.w * r.h < (forest ? 120 : 100)) continue;
		let want = Math.min(forest ? 7 : 6, Math.max(2, Math.round(r.w * r.h / (forest ? 60 : 55))));
		for (let tries = 0; tries < 80 && want > 0; tries++) {
			const kind = forest ? (rng.next() < .55 ? "stump" : "log") : "rubble";
			const flip = rng.next() < .5;
			const cw = kind === "stump" ? 1 : 2;
			const ch = 1;
			const w = flip ? ch : cw;
			const h = flip ? cw : ch;
			const x = rint(rng, r.x + 2, r.x + r.w - 2 - w);
			const z = rint(rng, r.z + 2, r.z + r.h - 2 - h);
			if (nearDoor(room, x, z, w, h)) continue;
			if (room.role === "exit" && z < r.z + 7) continue;
			if (Math.hypot(x - (g.startX ?? 0), z - (g.startZ ?? 0)) < 0) continue;
			let bad = false;
			for (let cz = z - 1; cz < z + h + 1 && !bad; cz++) for (let cx = x - 1; cx < x + w + 1; cx++) {
				if (solidFor.has(cz * SIZE + cx) || walkMask[cz * SIZE + cx] || coverCells.some((c) => c[0] === cx && c[1] === cz)) {
					bad = true;
					break;
				}
			}
			if (bad) continue;
			for (let cz = z; cz < z + h; cz++) for (let cx = x; cx < x + w; cx++) coverCells.push([cx, cz]);
			const m = kind === "stump" ? .08 : .05;
			const thick = kind === "log" ? .42 : kind === "rubble" ? .38 : 1;
			const ox0 = flip ? x + (1 - thick) / 2 : x + m;
			const ox1 = flip ? x + (1 + thick) / 2 : x + w - m;
			const oz0 = flip ? z + m : z + (1 - thick) / 2;
			const oz1 = flip ? z + h - m : z + (1 + thick) / 2;
			g.obstacles.push({
				id: "cover_" + g.obstacles.length,
				kind,
				cover: true,
				cx0: kind === "stump" ? x + m : ox0,
				cz0: kind === "stump" ? z + m : oz0,
				cx1: kind === "stump" ? x + 1 - m : ox1,
				cz1: kind === "stump" ? z + 1 - m : oz1,
				minY: 0,
				maxY: kind === "stump" ? Math.round(rng.range(2.6, 3.4) * 10) / 10 : 2.5,
				theme: forest ? "wood" : "stone"
			});
			want--;
		}
	}

	// ---------------- connectivity check ----------------
	const solid = new Uint8Array(SIZE * SIZE).fill(1);
	for (const r of g.regions) {
		for (let cz = r.z; cz < r.z + r.h; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) solid[cz * SIZE + cx] = 0;
		if (r.platforms) for (const p of r.platforms) for (let cz = p.z; cz < p.z + p.h; cz++) for (let cx = p.x; cx < p.x + p.w; cx++) solid[cz * SIZE + cx] = 0;
	}
	for (const [cx, cz] of g.pillars) solid[cz * SIZE + cx] = 1;
	for (const [cx, cz] of coverCells) solid[cz * SIZE + cx] = 1;
	const startR = g.regions.find((r) => r.id === g.startId);
	const sx = startR.x + (startR.w >> 1);
	const sz = startR.z + startR.h - 1;
	const seen = new Uint8Array(SIZE * SIZE);
	const q = [sz * SIZE + sx];
	seen[q[0]] = 1;
	for (let qi = 0; qi < q.length; qi++) {
		const c = q[qi];
		const cx = c % SIZE;
		const cz = (c / SIZE) | 0;
		for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
			const nx = cx + dx;
			const nz = cz + dz;
			if (!inb(nx, nz)) continue;
			const ni = nz * SIZE + nx;
			if (seen[ni] || solid[ni]) continue;
			seen[ni] = 1;
			q.push(ni);
		}
	}
	let totalOpen = 0;
	for (let i = 0; i < solid.length; i++) if (!solid[i]) totalOpen++;
	if (q.length < totalOpen) return null;
	const exr = exitRoom.region;
	const exCell = (exr.z + 1) * SIZE + (exr.x + (exr.w >> 1));
	if (!seen[exCell]) return null;
	g.reach = seen;

	// ---------------- start / exit info ----------------
	g.exitRoom = exitRoom;
	g.rooms = rooms;
	g.keyPos = g.keyPos || { cx: 0, cz: 0 };

	// ---------------- braziers / props / bones ----------------
	const cellOpen = (cx, cz) => inb(cx, cz) && !solid[cz * SIZE + cx] && !walkMask[cz * SIZE + cx] && !pitAt(g, cx, cz);
	const rndCell = (r, margin = 2) => ({ cx: rint(rng, r.x + margin, r.x + r.w - 1 - margin), cz: rint(rng, r.z + margin, r.z + r.h - 1 - margin) });
	const used = [];
	const spaced = (cx, cz, d) => !used.some((u) => Math.hypot(u.cx - cx, u.cz - cz) < d);
	const findCell = (r, d, margin = 2, tries = 40) => {
		for (let i = 0; i < tries; i++) {
			const c = rndCell(r, Math.min(margin, (Math.min(r.w, r.h) >> 1) - 1));
			if (!cellOpen(c.cx, c.cz) || !spaced(c.cx, c.cz, d)) continue;
			used.push(c);
			return c;
		}
		return null;
	};
	for (const room of rooms) {
		const r = room.region;
		const area = r.w * r.h;
		const nB = Math.max(1, Math.round(area / (forest ? 75 : 110)));
		for (let i = 0; i < nB; i++) {
			const c = findCell(r, 7, 2);
			if (c) g.braziers.push({ cx: c.cx + .5, cz: c.cz + .5 });
		}
		for (const w of room.walk) {
			const sp = w.spine;
			g.braziers.push({ cx: sp.cx0 + 1, cz: (sp.cz0 + sp.cz1) / 2, y: w.H });
			g.braziers.push({ cx: sp.cx1 - 1, cz: (sp.cz0 + sp.cz1) / 2, y: w.H });
		}
		// decoration props
		if (!forest) {
			if (room.kd.altar) g.props.push({ kind: "altar", cx: r.x + r.w / 2, cz: r.z + 1.5, solid: true, w: 3.4, d: 1.6 });
			if (room.kd.sarcophagi) for (let i = 0; i < 3; i++) {
				const c = findCell(r, 6, 3);
				if (c) g.props.push({ kind: "sarcophagus", cx: c.cx + .5, cz: c.cz + .5, rot: rng.next() < .5 ? 0 : Math.PI / 2, solid: true, w: 1.6, d: 2.6 });
			}
			if ((room.kind === "courtyard" || room.kind === "yard") && r.w >= 14) {
				const mx = Math.floor(r.x + r.w / 2);
				const mz = Math.floor(r.z + r.h / 2);
				if (cellOpen(mx, mz) && cellOpen(mx + 1, mz) && cellOpen(mx, mz + 1) && cellOpen(mx - 1, mz) && cellOpen(mx, mz - 1)) {
					g.props.push({ kind: room.kind === "courtyard" ? "fountain" : "rack", cx: mx + .5, cz: mz + .5, rot: Math.PI / 4, solid: true, w: room.kind === "courtyard" ? 3.4 : 1.5, d: room.kind === "courtyard" ? 3.4 : 2.4 });
					used.push({ cx: mx, cz: mz });
				}
			}
			if (room.kind === "hall" || room.kind === "yard") for (let i = 0; i < 2; i++) {
				const c = findCell(r, 6, 3);
				if (c) g.props.push({ kind: "rack", cx: c.cx + .5, cz: c.cz + .5, rot: Math.PI / 4, solid: true, w: 1.5, d: 2.4 });
			}
		}
		for (let i = 0; i < 2; i++) {
			const c = findCell(r, 6, 2);
			if (c) g.bones.push({ cx: c.cx + .5, cz: c.cz + .5 });
		}
	}
	if (!forest) g.props.push({ kind: "throne", cx: exr.x + exr.w / 2, cz: exr.z + 4, solid: true, w: 2.5, d: 2.1 });
	else g.props.push({ kind: "altar", cx: exr.x + exr.w / 2, cz: exr.z + 4, solid: true, w: 3.4, d: 1.6 });

	// ---------------- enemies ----------------
	placeEnemies(g, rng, rooms, { cellOpen, rndCell, forest, sx, sz, used });
	// ---------------- items ----------------
	placeItems(g, rng, rooms, { cellOpen, rndCell, forest, findCell });
	return g;
}

function pitAt(g, cx, cz) {
	for (const r of g.regions) {
		if (!r.pit) continue;
		if (cx < r.x || cz < r.z || cx >= r.x + r.w || cz >= r.z + r.h) continue;
		if (r.platforms) for (const p of r.platforms) if (cx >= p.x && cz >= p.z && cx < p.x + p.w && cz < p.z + p.h) return false;
		return true;
	}
	return false;
}

function pickWeighted(rng, table, counts, caps) {
	let total = 0;
	for (const k in table) if (!(caps[k] !== undefined && (counts[k] || 0) >= caps[k])) total += table[k];
	if (total <= 0) return Object.keys(table)[0];
	let r = rng.next() * total;
	for (const k in table) {
		if (caps[k] !== undefined && (counts[k] || 0) >= caps[k]) continue;
		r -= table[k];
		if (r <= 0) return k;
	}
	return Object.keys(table)[0];
}

var CASTLE_TIERS = [
	{ ghoul: 5, knight: 3, stalker: 2, gargoyle: 2, warlock: 1 },
	{ ghoul: 2, knight: 3, stalker: 2, gargoyle: 3, warlock: 3, fiend: 1, juggernaut: 1 },
	{ knight: 2, stalker: 1, gargoyle: 3, warlock: 3, fiend: 2, juggernaut: 2, ghoul: 1 }
];
var FOREST_TIERS = [
	{ wolf: 6, owl: 2, sasquatch: .4 },
	{ wolf: 4, owl: 3, sasquatch: 1.4 },
	{ wolf: 3, owl: 3, sasquatch: 2 }
];

function placeEnemies(g, rng, rooms, h) {
	const { cellOpen, forest, sx, sz } = h;
	const tiers = forest ? FOREST_TIERS : CASTLE_TIERS;
	const counts = {};
	const caps = forest ? { sasquatch: 7 } : { fiend: 5, juggernaut: 3 };
	const heavy = forest ? { sasquatch: 1 } : { fiend: 1, juggernaut: 1 };
	const taken = [];
	const addSpawn = (type, cx, cz, y, perch = false) => {
		counts[type] = (counts[type] || 0) + 1;
		g.spawns.push({ type, cx, cz, y, yaw: rng.range(0, Math.PI * 2), perch });
		taken.push({ cx, cz });
	};
	const farEnough = (cx, cz, d) => !taken.some((t) => Math.hypot(t.cx - cx, t.cz - cz) < d);
	for (const room of rooms) {
		const r = room.region;
		const area = r.w * r.h;
		let n = room.role === "key" ? 0 : Math.max(3, Math.min(12, Math.round(area / 34)));
		if (room.role === "hubB") n += 3;
		if (room.role === "exit") n += 2;
		const tier = tiers[Math.min(2, Math.max(0, room.depth - 1))];
		let roomHeavy = 0;
		for (let i = 0, tries = 0; i < n && tries < 200; tries++) {
			const cx = rint(rng, r.x + 2, r.x + r.w - 3);
			const cz = rint(rng, r.z + 2, r.z + r.h - 3);
			if (!cellOpen(cx, cz) || !farEnough(cx, cz, 2.2)) continue;
			if (Math.hypot(cx - sx, cz - sz) < 17) continue;
			const type = pickWeighted(rng, tier, counts, caps);
			if (heavy[type] && roomHeavy >= 2) continue;
			if (heavy[type]) roomHeavy++;
			addSpawn(type, cx + .5, cz + .5);
			// wolves hunt in packs
			if (forest && type === "wolf" && rng.next() < .55) {
				for (let k = 0; k < 2; k++) {
					const ox = cx + rint(rng, -2, 2);
					const oz = cz + rint(rng, -2, 2);
					if (cellOpen(ox, oz) && farEnough(ox, oz, 1.4)) {
						addSpawn("wolf", ox + .5, oz + .5);
						i++;
					}
				}
			}
			i++;
		}
		// forest canopy walkways: 2-3 random non-flying enemies on each, kept up there (perch)
		for (const c of room.canopy || []) {
			const sp = c.spine;
			const n = rint(rng, 2, 3);
			for (let k = 0; k < n; k++) {
				const t = (k + .5) / n;
				const cx = c.alongX ? sp.cx0 + 1 + t * (sp.cx1 - sp.cx0 - 2) : (sp.cx0 + sp.cx1) / 2;
				const cz = c.alongX ? (sp.cz0 + sp.cz1) / 2 : sp.cz0 + 1 + t * (sp.cz1 - sp.cz0 - 2);
				const type = rng.next() < .2 && (counts.sasquatch || 0) < caps.sasquatch ? "sasquatch" : "wolf";
				addSpawn(type, cx, cz, c.H, true);
			}
		}
		// enemies standing on the raised walkways
		for (const w of room.walk) {
			const sp = w.spine;
			const types = forest ? ["wolf", "wolf", "owl"] : ["ghoul", "stalker", "knight"];
			for (let k = 0; k < 3; k++) {
				const cx = sp.cx0 + 2 + rng.next() * Math.max(1, sp.cx1 - sp.cx0 - 4);
				const cz = (sp.cz0 + sp.cz1) / 2;
				if (Math.hypot(cx - sx, cz - sz) < 17) continue;
				const type = types[k % types.length];
				addSpawn(type, cx, cz, type === "owl" ? undefined : w.H);
			}
		}
		// the key room is guarded on both ledges
		if (room.role === "key") {
			const kr = g.keyRoom;
			const guards = forest ? ["wolf", "wolf", "owl", "sasquatch"] : ["knight", "warlock", "stalker", "ghoul", "gargoyle"];
			let gi = 0;
			for (const led of [room.ledgeFar, room.ledgeNear]) {
				const rows = led.z1 - led.z0;
				const cnt = led === room.ledgeFar ? 3 : 2;
				for (let k = 0; k < cnt; k++) {
					const cx = r.x + 2 + Math.floor(rng.next() * (r.w - 4));
					const cz = led.z0 + 1 + Math.floor(rng.next() * Math.max(1, rows - 2));
					if (!cellOpen(cx, cz) || !farEnough(cx, cz, 2)) continue;
					const type = guards[gi++ % guards.length];
					if (caps[type] !== undefined && (counts[type] || 0) >= caps[type]) continue;
					addSpawn(type, cx + .5, cz + .5);
				}
			}
		}
	}
}

function placeItems(g, rng, rooms, h) {
	const { forest } = h;
	// The key is the only pickup in a level: no ammo or health lying around.
	g.pickups.push({ kind: "key", cx: g.keyPos.cx, cz: g.keyPos.cz });
}

// =====================================================================================
// LEVEL 3: THE MOON TOWERS — four round stone towers, each taller than the last, joined by
// walled stone sky-bridges. Inside each tower a wooden ramp spirals one lap up the wall from the
// tower's floor to its top deck; from the deck a doorway leads out onto the bridge to the next
// tower, arriving on that tower's floor. The last tower's top opens into the Moon Throne exit room.
// There is NO key: reaching the top opens the final door. Bridges have parapets (solid walls) and
// each tower floor sits at the height you enter it, so you can never fall out of the level.
// Round walls are NOT grid cells: Level.towers describes them and physics/visuals use them directly.
// =====================================================================================
var TOWER = {
	cell: 4.5,
	R: 15,          // inner wall radius (m)
	ROUT: 18,       // outer wall radius (m) -> walls 3 m thick
	RISE: 3.5,      // height gained per ramp (4 ramps = one lap = 14 m)
	BAND: 8.5,      // distance of the spiral path from the centre
	HW: 2,          // half width of the path
	ROOF: 7,        // roof height above the top deck
	PARAPET: 1.3    // bridge wall height above the bridge floor
};
// tower centres (on cell corners) and the floor each one is entered at; each is 14 m higher than the last
var TOWER_PLAN = [
	{ c: [20, 60], base: 0, name: "The First Tower" },
	{ c: [33, 60], base: 14, name: "The Second Tower" },
	{ c: [33, 47], base: 28, name: "The Third Tower" },
	{ c: [20, 47], base: 42, name: "The Moon Tower" }
];
function generateTower(rng) {
	const TW = TOWER;
	const cs = TW.cell;
	const LAP = TW.RISE * 4;
	const g = {
		forest: false,
		tower: true,
		regions: [],
		catwalks: [],
		obstacles: [],
		pillars: [],
		braziers: [],
		lanterns: [],
		props: [],
		spawns: [],
		pickups: [],
		bones: [],
		startId: "tower_gate",
		exitId: "exit_room",
		keyRoom: null,
		towers: [],
		bridges: []
	};
	const m2c = (m) => m / cs;
	const occ = new Uint8Array(SIZE * SIZE);
	const addRegion = (r) => {
		for (let cz = r.z; cz < r.z + r.h; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
			if (occ[cz * SIZE + cx]) throw new Error("tower region overlap " + r.id);
			occ[cz * SIZE + cx] = 1;
		}
		g.regions.push(r);
		return r;
	};
	const mk = (o) => ({ thickness: .5, railings: true, pillars: false, theme: "wood", ...o });
	const cw = (x0, z0, x1, z1, o) => g.catwalks.push(mk({ id: "tw_" + g.catwalks.length, cx0: m2c(x0), cz0: m2c(z0), cx1: m2c(x1), cz1: m2c(z1), ...o }));
	const sp = (type, x, z, y) => g.spawns.push({ type, cx: m2c(x), cz: m2c(z), y, yaw: rng.range(0, Math.PI * 2) });
	const B = TW.BAND, HW = TW.HW, IN = B - HW, OUT = B + HW;
	const sides = ["N", "E", "S", "W"];
	const towers = TOWER_PLAN.map((plan, n) => {
		const C = plan.c, CX = C[0] * cs, CZ = C[1] * cs;
		const top = plan.base + LAP;
		const T = { cx: CX, cz: CZ, c: C, R: TW.R, ROUT: TW.ROUT, base: plan.base, top, ceil: top + TW.ROOF, doors: [], windows: [], hangers: [], n };
		const cellDist = (cx, cz) => {
			const nx = Math.max(cx * cs, Math.min(CX, (cx + 1) * cs));
			const nz = Math.max(cz * cs, Math.min(CZ, (cz + 1) * cs));
			return Math.hypot(nx - CX, nz - CZ);
		};
		T.cellDist = cellDist;
		// the tower's floor + wall ring: open cells at the entry height, no grid walls, no auto torches
		for (let cz = C[1] - 5; cz < C[1] + 5; cz++) {
			let x0 = -1;
			for (let cx = C[0] - 5; cx <= C[0] + 5; cx++) {
				const inside = cx < C[0] + 5 && cellDist(cx, cz) < TW.ROUT + .01;
				if (inside && x0 < 0) x0 = cx;
				if (!inside && x0 >= 0) {
					addRegion({ id: "tower" + n + "_" + cz + "_" + x0, x: x0, z: cz, w: cx - x0, h: 1, floor: plan.base, ceil: T.ceil, theme: "stone", name: plan.name, noWalls: true, noTorches: true });
					x0 = -1;
				}
			}
		}
		// spiral: ramp k runs along side k (N, E, S, W), rising RISE each; flat landings in the corners
		for (let k = 0; k < 4; k++) {
			const s = sides[k];
			const y0 = plan.base + k * TW.RISE, y1 = y0 + TW.RISE;
			const o = { y0, y1, thickness: .55, pillars: k < 2 };
			if (s === "N") cw(CX - IN, CZ - OUT, CX + IN, CZ - IN, { ...o, slope: "E" });
			else if (s === "E") cw(CX + IN, CZ - IN, CX + OUT, CZ + IN, { ...o, slope: "S" });
			else if (s === "S") cw(CX - IN, CZ + IN, CX + IN, CZ + OUT, { ...o, slope: "W" });
			else cw(CX - OUT, CZ - IN, CX - IN, CZ + IN, { ...o, slope: "N" });
			if (s === "N") cw(CX + IN, CZ - OUT, CX + OUT, CZ - IN, { y0: y1, railings: false });
			else if (s === "E") cw(CX + IN, CZ + IN, CX + OUT, CZ + OUT, { y0: y1, railings: false });
			else if (s === "S") cw(CX - OUT, CZ + IN, CX - IN, CZ + OUT, { y0: y1, railings: false });
			else cw(CX - OUT, CZ - OUT, CX - IN, CZ - IN, { y0: y1, railings: false });
			// lanterns: one over each corner landing, one over the middle of each run
			g.lanterns.push({ x: s === "N" || s === "E" ? CX + B : CX - B, z: s === "N" || s === "W" ? CZ - B : CZ + B, y: y1 + 3.1 });
			g.lanterns.push({ x: s === "N" || s === "S" ? CX : s === "E" ? CX + B : CX - B, z: s === "E" || s === "W" ? CZ : s === "N" ? CZ - B : CZ + B, y: y0 + TW.RISE / 2 + 3.1 });
		}
		// top deck (the last ramp's strip stays free so it can arrive at the north-west corner)
		cw(CX - IN, CZ - OUT, CX + OUT, CZ + OUT, { y0: top, thickness: .8, railings: false });
		// braziers: two on the floor, two on the top deck
		for (const [dx, dz] of [[-3, 3], [3, -3]]) g.braziers.push({ cx: m2c(CX + dx), cz: m2c(CZ + dz), y: plan.base });
		for (const [dx, dz] of [[4, 4], [8, -6]]) g.braziers.push({ cx: m2c(CX + dx), cz: m2c(CZ + dz), y: top });
		return T;
	});
	// ---- doorway: an axis-aligned tunnel through tower T's wall at height y ----
	const doorway = (T, dir, t, y, half, tall) => {
		const ax = dir === "E" || dir === "W" ? "x" : "z";
		const sgn = dir === "E" || dir === "S" ? 1 : -1;
		const lineCell = Math.floor(((ax === "x" ? T.cz : T.cx) + t) / cs);
		const line = (lineCell + .5) * cs;
		const tt = line - (ax === "x" ? T.cz : T.cx);
		const cc = ax === "x" ? T.c[0] : T.c[1];
		const cellAt = (n) => (ax === "x" ? [cc + (sgn > 0 ? n : -n - 1), lineCell] : [lineCell, cc + (sgn > 0 ? n : -n - 1)]);
		let k = 0;
		while (k < 30) {
			const [cx, cz] = cellAt(k);
			if (T.cellDist(cx, cz) >= TW.ROUT + .01) break;
			k++;
		}
		const startDist = k * cs;
		T.doors.push({ ax, sgn, t: tt, half, y0: y - .35, y1: y + tall, dEnd: startDist + .2 });
		return { ax, sgn, t: tt, line, lineCell, k, startDist, cellAt };
	};
	// the walkway from tower A's top deck out through its wall (a short wooden catwalk)
	const deckExit = (T, d, y, half = 1.9) => {
		const bw = half, reach = d.startDist + 1.2;
		const C = d.ax === "x" ? T.cx : T.cz;
		const from = d.sgn > 0 ? C + OUT - .2 : C - OUT + .2;
		// north-west exits leave from the corner landing, which sits further out
		const to = d.sgn > 0 ? C + reach : C - reach;
		// caged in iron bars (sides + roof) so nobody flies off it
		if (d.ax === "x") cw(Math.min(from, to), d.line - bw, Math.max(from, to), d.line + bw, { y0: y, cage: true });
		else cw(d.line - bw, Math.min(from, to), d.line + bw, Math.max(from, to), { y0: y, cage: true });
	};
	// ---- the sky-bridges: tower n's top deck -> tower n+1's floor (same height) ----
	const links = [["E", 2.25, "W"], ["N", -2.25, "S"], ["W", -6.75, "E"]];
	for (let n = 0; n < 3; n++) {
		const A = towers[n], Bt = towers[n + 1];
		const [dirA, t, dirB] = links[n];
		const y = A.top;
		const dA = doorway(A, dirA, t, y, 1.9, 4.2);
		const dB = doorway(Bt, dirB, t, y, 1.9, 4.2);
		deckExit(A, dA, y);
		const [ax0, az0] = dA.cellAt(dA.k);
		const [bx0, bz0] = dB.cellAt(dB.k);
		const x0 = Math.min(ax0, bx0), x1 = Math.max(ax0, bx0), z0 = Math.min(az0, bz0), z1 = Math.max(az0, bz0);
		const r = addRegion({ id: "tw_bridge_" + n, x: x0, z: z0, w: x1 - x0 + 1, h: z1 - z0 + 1, floor: y, ceil: y + TW.PARAPET, theme: "stone", name: "Sky Bridge", outdoor: true, noTorches: true, corridor: true, bridge: true });
		g.bridges.push({ x0: r.x * cs, z0: r.z * cs, x1: (r.x + r.w) * cs, z1: (r.z + r.h) * cs, y, parapet: TW.PARAPET });
		// a knight guards every bridge, and lanterns hang over both ends
		sp("knight", (r.x + r.w / 2) * cs, (r.z + r.h / 2) * cs, y);
	}
	// ---- bottom entrance (south of the first tower) ----
	{
		const T0 = towers[0];
		const d = doorway(T0, "S", 0, 0, 4.2, 7);
		addRegion({ id: "tower_gate", x: d.lineCell - 1, z: T0.c[1] + d.k, w: 3, h: 4, floor: 0, ceil: 8, theme: "stone", name: "Tower Gate" });
	}
	// ---- the exit at the very top of the last tower (north): no key needed ----
	const T3 = towers[3], TOP = T3.top;
	{
		const d = doorway(T3, "N", -2.25, TOP, 2.2, 5);
		const lineCell = d.lineCell;
		const [, cz0] = d.cellAt(d.k);
		addRegion({ id: "tw_exit_corr", x: lineCell - 1, z: cz0 - 1, w: 2, h: 2, floor: TOP, ceil: TOP + 5, theme: "stone", corridor: true });
		addRegion({ id: "exit_room", x: lineCell - 4, z: cz0 - 10, w: 8, h: 9, floor: TOP, ceil: TOP + 9, theme: "blood", name: "Moon Throne", banner: true, carpet: 3 });
		deckExit(T3, d, TOP, 2.2);
	}
	// ---- windows full of moonlight: two rows per tower, above its floor, clear of doorways ----
	for (const T of towers) {
		const doorAngles = T.doors.map((d) => (d.ax === "x" ? (d.sgn > 0 ? 0 : Math.PI) : (d.sgn > 0 ? Math.PI / 2 : -Math.PI / 2)));
		for (let i = 0; i < 8; i++) {
			const a = (i + .5) / 8 * Math.PI * 2;
			for (const yy of [T.base + 3.5 + (i % 2) * 2, T.base + 10 + (i % 2) * 1.5]) {
				const nearDoor = T.doors.some((d, j) => {
					const da = Math.abs(Math.atan2(Math.sin(a - doorAngles[j]), Math.cos(a - doorAngles[j])));
					return da < .45 && yy + 3.4 > d.y0 - 1.5 && yy < d.y1 + 1.5;
				});
				if (!nearDoor) T.windows.push({ a, y0: yy, y1: yy + 3.4, half: 1 });
			}
		}
	}
	// ---- enemies: knights hold the ramps, demon archers the corner landings and top decks ----
	const onRamp = (T, k, f) => {
		// f = 0..1 along ramp k
		const s = sides[k], y = T.base + (k + f) * TW.RISE, t = -IN + 2 * IN * f;
		if (s === "N") return [T.cx + t, T.cz - B, y];
		if (s === "E") return [T.cx + B, T.cz + t, y];
		if (s === "S") return [T.cx - t, T.cz + B, y];
		return [T.cx - B, T.cz - t, y];
	};
	towers.forEach((T, n) => {
		for (let k = 0; k < 4; k++) {
			if (n === 0 && k === 0) continue; // let the player get going first
			const [x, z, y] = onRamp(T, k, rng.range(.3, .7));
			sp(k >= 2 && rng.next() < .35 ? "archer" : "knight", x, z, y);
		}
		// archers on two corner landings and the top deck
		sp("archer", T.cx + B, T.cz + B, T.base + 2 * TW.RISE);
		sp("archer", T.cx - B, T.cz + B, T.base + 3 * TW.RISE);
		sp("archer", T.cx + 6, T.cz + 5, T.top);
		if (n > 0) sp("knight", T.cx + 2, T.cz - 2, T.base);
	});
	sp("knight", towers[0].cx + 4, towers[0].cz - 3, 0);
	const ex = g.regions.find((r) => r.id === "exit_room");
	sp("knight", (ex.x + ex.w * .3) * cs, (ex.z + ex.h * .45) * cs, TOP);
	sp("knight", (ex.x + ex.w * .7) * cs, (ex.z + ex.h * .45) * cs, TOP);
	for (const T of towers) delete T.cellDist;
	g.towers = towers;
	g.tower = towers[0];
	g.keyPos = { cx: 0, cz: 0 };
	g.rooms = [];
	g.exitRoom = { region: ex };
	return g;
}


// =====================================================================================
// LEVEL 4: THE GOLDEN CLOUDS — out of the last tower's golden gate onto a vast plain of cloud high
// in the sky (floor = the tower top, 56 m), under a blazing overhead sun. Big white clouds float
// above the plain: some are joined by sloping cloud-ramps you can walk up, others you reach with
// your wings. The large golden key rests on the highest cloud. The huge golden gate at the far
// (north) end opens into the Throne of Heaven, where God sits on a throne of gold.
// Cloud regions are "cloudy": no visible walls (the solid cells at the edges are hidden by cloud banks).
// =====================================================================================
var HEAVEN_Y = 56;
// enemy types used in the clouds
var HEAVEN_FOES = { angel: "angel", cherub: "cherub" };
function generateHeaven(rng) {
	const cs = 4.5, H = HEAVEN_Y;
	const g = {
		forest: false, heaven: true, regions: [], catwalks: [], obstacles: [], pillars: [], braziers: [], lanterns: [],
		props: [], spawns: [], pickups: [], bones: [], startId: "heaven_gate", exitId: "gate_court", keyRoom: null, rooms: []
	};
	const cloud = { theme: "cloud", outdoor: true, cloudy: true, noTorches: true };
	g.regions.push({ id: "heaven_gate", x: 37, z: 70, w: 8, h: 6, floor: H, ceil: H + 30, name: "The Golden Clouds", ...cloud });
	g.regions.push({ id: "cloud_plain", x: 20, z: 22, w: 42, h: 48, floor: H, ceil: H + 30, name: "The Golden Clouds", ...cloud });
	g.regions.push({ id: "gate_court", x: 35, z: 14, w: 12, h: 8, floor: H, ceil: H + 30, name: "The Golden Gate", ...cloud });
	// beyond the huge golden gate: a short golden porch, then the throne room (open to the sky)
	g.regions.push({ id: "gate_porch", x: 41, z: 13, w: 1, h: 1, floor: H, ceil: H + 14, theme: "gold", outdoor: true, noTorches: true, corridor: true, name: "Throne of Heaven" });
	g.regions.push({ id: "throne_room", x: 33, z: 2, w: 16, h: 11, floor: H, ceil: H + 22, theme: "gold", outdoor: true, noTorches: true, name: "Throne of Heaven", throne: true });
	const m2c = (m) => m / cs;
	const cw = (x0, z0, x1, z1, o) => g.catwalks.push({ id: "cl_" + g.catwalks.length, cx0: m2c(x0), cz0: m2c(z0), cx1: m2c(x1), cz1: m2c(z1), thickness: 1.4, railings: false, pillars: false, theme: "cloud", cloud: true, ...o });
	const sp = (type, x, z, y) => g.spawns.push({ type, cx: m2c(x), cz: m2c(z), y, yaw: rng.range(0, Math.PI * 2) });
	const j = (v, a) => v + rng.range(-a, a);
	// ---- the walking route up to the key: six clouds going north, each 4 m higher, joined by cloud ramps ----
	// (plain spans x 90..279 m, z 99..315 m)
	const route = [], ramps = [];
	let cx = j(150, 25), cz = 292, y = H;
	for (let k = 0; k < 6; k++) {
		const R = k === 5 ? 9 : 7, y1 = y + 4, L = 12, half = 2.6;
		// ramp from the previous cloud's north edge (or the plain) north to this cloud
		const rz0 = k === 0 ? cz : cz;
		cw(cx - half, rz0 - L, cx + half, rz0, { y0: y, y1, slope: "N" });
		ramps.push({ x0: cx - half, z0: rz0 - L, x1: cx + half, z1: rz0 });
		const ncx = cx + rng.range(-(R - 3.5), R - 3.5), ncz = rz0 - L - R;
		cw(ncx - R, ncz - R, ncx + R, ncz + R, { y0: y1 });
		route.push({ x: ncx, z: ncz, y: y1, R });
		cx = ncx;
		cz = ncz - R;
		y = y1;
	}
	// ---- golden temples of random sizes standing on the cloud plain (one of them may hold the key) ----
	// each: two broad golden steps, a ring of solid columns, a roof slab (drawn with a pediment + dome on top)
	g.temples = [];
	const clearOf = (x0, z0, x1, z1, pad) => !ramps.some((r) => x1 + pad > r.x0 && x0 - pad < r.x1 && z1 + pad > r.z0 && z0 - pad < r.z1)
		&& !route.some((r) => x1 + pad > r.x - r.R && x0 - pad < r.x + r.R && z1 + pad > r.z - r.R && z0 - pad < r.z + r.R)
		&& !g.temples.some((t) => x1 + pad > t.x0 && x0 - pad < t.x1 && z1 + pad > t.z0 && z0 - pad < t.z1);
	const ob = (o) => g.obstacles.push({ id: "tp_" + g.obstacles.length, theme: "gold", ...o, cx0: m2c(o.x0), cz0: m2c(o.z0), cx1: m2c(o.x1), cz1: m2c(o.z1) });
	const want = 3 + Math.floor(rng.next() * 3);
	for (let tries = 0; tries < 60 && g.temples.length < want; tries++) {
		const w = rng.range(9, 18), d = rng.range(9, 15), colH = rng.range(5, 9);
		const x0 = rng.range(98, 270 - w), z0 = rng.range(115, 300 - d), x1 = x0 + w, z1 = z0 + d;
		// stay out from under the high clouds and ramps (roof + dome need about colH + 6 m of sky)
		if (!clearOf(x0, z0, x1, z1, 4)) continue;
		if (x1 > 160 && x0 < 210 && z0 < 112) continue;          // keep the way to the golden gate clear
		const s1 = .4, s2 = .8, inset = 1.2;   // steps under 0.47 m so you can walk straight up them
		ob({ kind: "temple_step", x0, z0, x1, z1, minY: H - .3, maxY: H + s1 });
		ob({ kind: "temple_step", x0: x0 + inset, z0: z0 + inset, x1: x1 - inset, z1: z1 - inset, minY: H - .3, maxY: H + s2 });
		const ix0 = x0 + inset + .6, iz0 = z0 + inset + .6, ix1 = x1 - inset - .6, iz1 = z1 - inset - .6;
		const roofY = H + s2 + colH, cr = .55;
		// columns along all four sides, with a doorway gap in the middle of the south side
		const nx = Math.max(2, Math.round((ix1 - ix0) / 3.2)), nz = Math.max(2, Math.round((iz1 - iz0) / 3.2));
		const col = (x, z) => ob({ kind: "temple_column", x0: x - cr, z0: z - cr, x1: x + cr, z1: z + cr, minY: H + s2, maxY: roofY });
		for (let k = 0; k <= nx; k++) {
			const x = ix0 + (ix1 - ix0) * k / nx;
			col(x, iz0);
			if (Math.abs(x - (ix0 + ix1) / 2) > 1.8) col(x, iz1);
		}
		for (let k = 1; k < nz; k++) { const z = iz0 + (iz1 - iz0) * k / nz; col(ix0, z); col(ix1, z); }
		// the flat cornice top is the walkable roof terrace; the dome/pediment on top is solid too (see Level.templeSurfaceAt)
		const tRoofY = roofY + .8, walkY = tRoofY + .3;
		ob({ kind: "temple_roof", x0: x0 + inset * .5, z0: z0 + inset * .5, x1: x1 - inset * .5, z1: z1 - inset * .5, minY: roofY, maxY: walkY });
		let deco;
		if (Math.min(w, d) > 12) {
			// big temples: a round drum and a golden dome with a spire
			const R = Math.min(w, d) * .3, domeBase = walkY + 1.6;
			deco = { roofType: "dome", roofBase: walkY, domeR: R, domeBase, peakY: domeBase + R, spireTop: domeBase + R + 2.3 };
		} else {
			// smaller temples: a triangular pediment roof along the long side
			const alongX = w >= d, span = (alongX ? d : w) - .4, len = (alongX ? w : d) - .4, hh = span * .28;
			deco = { roofType: "pediment", roofBase: walkY, alongX, span, len, hh, peakY: walkY + hh };
		}
		g.temples.push({ x0, z0, x1, z1, floorY: H + s2, roofY: tRoofY, walkY, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, ...deco });
	}
	// the large golden key: on the highest cloud, or inside one of the temples
	const top = route[route.length - 1];
	let key = { x: top.x, z: top.z, y: top.y };
	if (g.temples.length && rng.next() < .5) {
		const t = g.temples[Math.floor(rng.next() * g.temples.length)];
		key = { x: t.cx, z: t.cz, y: t.floorY };
		t.hasKey = true;
	}
	g.keyPos = { cx: m2c(key.x), cz: m2c(key.z) };
	g.pickups.push({ kind: "key", cx: m2c(key.x), cz: m2c(key.z), y: key.y });
	// ---- more floating clouds to fly to (perches for the angels and cherubs) ----
	const free = [];
	for (let i = 0; i < 14; i++) {
		const fx = rng.range(100, 270), fz = rng.range(110, 300), fy = H + rng.range(5, 20), R = rng.range(4, 9);
		if (route.some((r) => Math.hypot(r.x - fx, r.z - fz) < r.R + R + 6)) continue;
		if (free.some((r) => Math.hypot(r.x - fx, r.z - fz) < r.R + R + 5)) continue;
		cw(fx - R, fz - R, fx + R, fz + R, { y0: fy });
		free.push({ x: fx, z: fz, y: fy, R });
	}
	// ---- enemies: angels sweep over the plain, cherubs shoot from the clouds ----
	for (let i = 0; i < 9; i++) sp(HEAVEN_FOES.angel, rng.range(110, 260), rng.range(120, 290), H);
	for (const r of route) if (rng.next() < .6) sp(HEAVEN_FOES.cherub, r.x + rng.range(-2, 2), r.z + rng.range(-2, 2), r.y);
	for (const r of free) sp(rng.next() < .55 ? HEAVEN_FOES.cherub : HEAVEN_FOES.angel, r.x, r.z, r.y);
	for (let i = 0; i < 3; i++) sp(HEAVEN_FOES.angel, rng.range(170, 200), rng.range(70, 92), H);
	g.exitRoom = { region: g.regions.find((r) => r.id === "gate_court") };
	g.throne = { x: (33 + 8) * cs, z: 3.6 * cs, y: H };
	return g;
}

// =====================================================================================
// LEVEL 5: HELL — the player lands in a cave of black basalt veined with glowing cracks. An ash plain
// leads to a river of lava crossed by one narrow rock bridge; beyond lies the Hall of Fire with lava
// pits, a raised rock terrace up a slope, and rock ledges climbing the west wall to the large skull key.
// The door of sewn human flesh at the north end opens into Satan's pit (his arena).
// Lava = pit regions (`lava` pits: fall in and you burn, like the castle's blood pits).
// =====================================================================================
// enemy types used in hell
var HELL_FOES = { husk: "husk", crawler: "crawler", brute: "brute" };
function generateHell(rng) {
	const cs = 4.5;
	const g = {
		forest: false, hell: true, regions: [], catwalks: [], obstacles: [], pillars: [], braziers: [], lanterns: [], glows: [],
		props: [], spawns: [], pickups: [], bones: [], startId: "hell_start", exitId: "flesh_gate", keyRoom: null, rooms: []
	};
	const rock = { theme: "hell", noTorches: true };
	const R = (o) => (g.regions.push({ ...rock, ...o }), o);
	R({ id: "hell_start", x: 36, z: 66, w: 10, h: 8, floor: 0, ceil: 16, name: "Hell" });
	R({ id: "hell_corr", x: 39, z: 62, w: 4, h: 4, floor: 0, ceil: 10, corridor: true, name: "Hell" });
	R({ id: "ash_plain", x: 24, z: 48, w: 34, h: 14, floor: 0, ceil: 26, name: "The Ash Plain" });
	// ---- the River of Fire: rock banks with a winding river of lava; its middle two rows are always lava (so the
	// only way across is the rock bridge), while its edges wander in and out along its length ----
	const lavaPit = { pit: true, pitFloor: -5, lava: true };
	R({ id: "river_bank", x: 24, z: 44, w: 34, h: 4, floor: 0, ceil: 26, name: "River of Fire" });
	R({ id: "rock_bridge", x: 40, z: 44, w: 3, h: 4, floor: 0, ceil: 26, name: "River of Fire" });
	{
		let top = 1, bot = 1, runX = 24, runKey = null, k = 0;
		const flush = (x1) => {
			if (runKey === null) return;
			const [t, b] = runKey.split(",").map(Number);
			R({ id: "lava_r" + k++, x: runX, z: 44 + (t ? 0 : 1), w: x1 - runX, h: 4 - (t ? 0 : 1) - (b ? 0 : 1), floor: 0, ceil: 26, ...lavaPit, name: "River of Fire" });
		};
		for (let x = 24; x <= 58; x++) {
			const bridge = x >= 40 && x <= 42, end = x === 58;
			if (!bridge && !end) { if (rng.next() < .35) top = 1 - top; if (rng.next() < .35) bot = 1 - bot; }
			const key = bridge || end ? null : top + "," + bot;
			if (key !== runKey) { flush(x); runKey = key; runX = x; }
		}
	}
	R({ id: "fire_hall", x: 24, z: 28, w: 20, h: 16, floor: 0, ceil: 30, name: "The Hall of Fire" });
	// ---- the lava pool: a rocky shore round an irregular blob of lava (not a square) ----
	R({ id: "pool_shore", x: 44, z: 36, w: 6, h: 8, floor: 0, ceil: 30, name: "The Hall of Fire" });
	for (const [i, [x, z, w, h]] of [[45, 37, 4, 6], [44, 38, 1, 3], [49, 40, 1, 2], [46, 36, 2, 1], [45, 43, 2, 1], [48, 42, 1, 1]].entries())
		R({ id: "lava_pool" + i, x, z, w, h, floor: 0, ceil: 30, ...lavaPit, name: "The Hall of Fire" });
	// ---- rocky caves off both sides of the Ash Plain, lit by wall torches ----
	const cave = { theme: "hell", noTorches: false, name: "Burning Caves", cave: true };
	const C = (o) => (g.regions.push({ ...cave, ...o }), o);
	C({ id: "cave_w_mouth", x: 21, z: 54, w: 3, h: 2, floor: 0, ceil: 6, corridor: true });
	for (const [i, [x, z, w, h, c]] of [[13, 50, 8, 6, 7], [15, 56, 6, 4, 6], [11, 52, 2, 4, 5], [16, 47, 4, 3, 5], [19, 53, 2, 4, 6]].entries())
		C({ id: "cave_w" + i, x, z, w, h, floor: 0, ceil: c });
	C({ id: "cave_e_mouth", x: 58, z: 52, w: 3, h: 2, floor: 0, ceil: 6, corridor: true });
	for (const [i, [x, z, w, h, c]] of [[61, 48, 7, 5, 7], [62, 53, 7, 5, 6], [68, 50, 2, 4, 5], [61, 58, 4, 3, 5]].entries())
		C({ id: "cave_e" + i, x, z, w, h, floor: 0, ceil: c });
	R({ id: "terrace_ramp", x: 50, z: 36, w: 8, h: 8, floor: 0, floorEnd: 5, slope: "N", ceil: 30, name: "The Hall of Fire" });
	R({ id: "terrace", x: 44, z: 28, w: 14, h: 8, floor: 5, ceil: 30, name: "The Burning Terrace" });
	R({ id: "flesh_gate", x: 36, z: 20, w: 10, h: 8, floor: 0, ceil: 14, name: "The Flesh Door" });
	R({ id: "flesh_pass", x: 41, z: 19, w: 1, h: 1, floor: 0, ceil: 8, corridor: true, name: "Satan's Pit" });
	R({ id: "satan_arena", x: 28, z: 3, w: 26, h: 16, floor: 0, ceil: 34, name: "Satan's Pit", arena: true });
	const m2c = (m) => m / cs;
	const cw = (x0, z0, x1, z1, o) => g.catwalks.push({ id: "hl_" + g.catwalks.length, cx0: m2c(x0), cz0: m2c(z0), cx1: m2c(x1), cz1: m2c(z1), thickness: 1.2, railings: false, pillars: false, theme: "rock", ...o });
	const sp = (type, x, z, y) => g.spawns.push({ type, cx: m2c(x), cz: m2c(z), y, yaw: rng.range(0, Math.PI * 2) });
	// rock ledges climbing the west wall of the Hall of Fire to the skull key (fire hall spans x 108..198, z 126..198 m)
	const wx = 109.5;
	cw(wx, 186, wx + 4.5, 196, { y0: 0, y1: 3, slope: "N" });
	cw(wx, 176, wx + 6, 186, { y0: 3 });
	cw(wx, 164, wx + 4.5, 176, { y0: 3, y1: 6, slope: "N" });
	cw(wx, 154, wx + 6, 164, { y0: 6 });
	cw(wx, 142, wx + 4.5, 154, { y0: 6, y1: 9, slope: "N" });
	cw(wx, 128, wx + 9, 142, { y0: 9 });
	g.keyPos = { cx: m2c(wx + 4.5), cz: m2c(134) };
	g.pickups.push({ kind: "key", cx: m2c(wx + 4.5), cz: m2c(134), y: 9 });
	// a jutting rock shelf over the lava pool (archers' ... and flesh-things' perch)
	cw(184, 150, 196, 160, { y0: 3 });
	// fire everywhere: braziers of burning pitch, and the lava's own glow
	for (const [cx, cz] of [[38, 70], [44, 70], [28, 52], [54, 52], [34, 58], [48, 58], [28, 32], [40, 40], [34, 30], [48, 30], [55, 30], [38, 24], [44, 24], [31, 8], [51, 8], [31, 16], [51, 16]]) g.braziers.push({ cx: cx + .5, cz: cz + .5, y: cz < 36 && cx >= 44 && cz >= 28 ? 5 : 0 });
	for (const r of g.regions) if (r.lava) for (let x = r.x + 1; x < r.x + r.w; x += 4) g.glows.push({ x: (x + .5) * cs, z: (r.z + r.h / 2) * cs, y: .8 });
	// enemies: deformed flesh-things everywhere
	for (let i = 0; i < 10; i++) sp(rng.next() < .4 ? HELL_FOES.crawler : HELL_FOES.husk, rng.range(112, 255), rng.range(220, 275), 0);
	for (let i = 0; i < 8; i++) sp(rng.next() < .5 ? HELL_FOES.brute : HELL_FOES.husk, rng.range(112, 190), rng.range(130, 195), 0);
	for (let i = 0; i < 4; i++) sp(HELL_FOES.crawler, rng.range(205, 255), rng.range(130, 155), 5);
	sp(HELL_FOES.brute, wx + 4, 182, 3);
	sp(HELL_FOES.husk, wx + 3, 158, 6);
	sp(HELL_FOES.brute, wx + 5, 136, 9);
	for (let i = 0; i < 3; i++) sp(HELL_FOES.husk, rng.range(166, 202), rng.range(94, 118), 0);
	// cave boulders (solid rocks to weave round) and a few flesh-things lurking in the dark
	for (const r of g.regions.filter((r) => r.cave && !r.corridor)) {
		const n = Math.floor(r.w * r.h / 14);
		for (let i = 0; i < n; i++) {
			const bx = r.x + .6 + rng.next() * (r.w - 1.2), bz = r.z + .6 + rng.next() * (r.h - 1.2), bs = .25 + rng.next() * .22;
			g.obstacles.push({ id: "boulder_" + g.obstacles.length, kind: "rubble", theme: "hell", cx0: bx - bs, cz0: bz - bs, cx1: bx + bs, cz1: bz + bs, minY: 0, maxY: .8 + rng.next() * 1.4 });
		}
		if (r.w * r.h >= 24) sp(rng.next() < .5 ? HELL_FOES.crawler : HELL_FOES.husk, (r.x + r.w / 2) * cs, (r.z + r.h / 2) * cs, 0);
	}
	g.exitRoom = { region: g.regions.find((r) => r.id === "flesh_gate") };
	g.arena = { x: 41 * cs, z: 9 * cs, y: 0 };
	// Satan himself waits at the far (north) end of his pit, facing the flesh door
	sp("satan", 41.5 * cs, 7 * cs, 0);
	g.spawns[g.spawns.length - 1].yaw = Math.PI;
	return g;
}
