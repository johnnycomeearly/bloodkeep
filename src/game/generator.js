// Procedural level generator.
// Every level keeps the same basic flow:
//   START -> big hub -> (side rooms, one of them holds the KEY across a chasm/ravine)
//         -> corridor -> big arena -> gate corridor -> EXIT room with the sealed gate.
// Room sizes, positions, kinds, catwalks, trunks/pillars, enemies and items are all random.
// Level 1 is a castle, level 2 is a demon forest.
import { REGIONS, OBSTACLES } from "./constants.js";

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
	const addWalkway = (room, big) => {
		const r = room.region;
		const H = forest ? Math.round(rng.range(4, 6) * 10) / 10 : Math.round(rng.range(5.5, 7) * 10) / 10;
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
		const nCrates = room.role === "key" ? 0 : rint(rng, 0, 2);
		for (let i = 0; i < nCrates; i++) {
			const c = findCell(r, 5, 2);
			if (c) g.props.push({ kind: "crate", cx: c.cx + .5, cz: c.cz + .5, solid: true, w: 1.5, d: 1.5 });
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
	const addSpawn = (type, cx, cz, y) => {
		counts[type] = (counts[type] || 0) + 1;
		g.spawns.push({ type, cx, cz, y, yaw: rng.range(0, Math.PI * 2) });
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
// LEVEL 3: THE MOON TOWER — one huge round stone tower climbed from the bottom entrance
// to the exit at the very top. Wooden ramps spiral up around the inside (four sides per
// lap, small landings at the corners), balconies jut toward the walls, platforms hang on
// chains in the middle, small side rooms sit behind the wall, moonlight pours through
// deep window slots. Enemies: demon archers and knights.
// The round wall itself is NOT grid cells: Level.tower describes it and physics/visuals
// use it directly (grid cells inside the wall ring are open and drawn without walls).
// =====================================================================================
var TOWER = {
	cell: 4.5,
	c: 41,          // centre on the corner of cell (41,41) -> world 184.5
	R: 36,          // inner wall radius (m)
	ROUT: 41,       // outer wall radius (m) -> walls 5 m thick
	RISE: 6,        // height gained per ramp
	RAMPS: 12,      // 3 laps
	BAND: 23,       // distance of the spiral path from the centre
	HW: 1.9,        // half width of the path
	CEIL: 88
};
function generateTower(rng) {
	const T = TOWER;
	const cs = T.cell;
	const C = T.c * cs;
	const TOP = T.RISE * T.RAMPS;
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
		keyRoom: null
	};
	const m2c = (m) => m / cs;
	const occ = new Uint8Array(SIZE * SIZE);
	const cellDist = (cx, cz) => {
		const nx = Math.max(cx * cs, Math.min(C, (cx + 1) * cs));
		const nz = Math.max(cz * cs, Math.min(C, (cz + 1) * cs));
		return Math.hypot(nx - C, nz - C);
	};
	// ---- the tower interior + wall ring: open cells, no grid walls, no auto torches ----
	for (let cz = 0; cz < SIZE; cz++) {
		let x0 = -1;
		for (let cx = 0; cx <= SIZE; cx++) {
			const inside = cx < SIZE && cellDist(cx, cz) < T.ROUT + .01;
			if (inside && x0 < 0) x0 = cx;
			if (!inside && x0 >= 0) {
				g.regions.push({ id: "tower_" + cz + "_" + x0, x: x0, z: cz, w: cx - x0, h: 1, floor: 0, ceil: T.CEIL, theme: "stone", name: "The Moon Tower", noWalls: true, noTorches: true });
				for (let k = x0; k < cx; k++) occ[cz * SIZE + k] = 1;
				x0 = -1;
			}
		}
	}
	const addRegion = (r) => {
		for (let cz = r.z; cz < r.z + r.h; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
			if (occ[cz * SIZE + cx]) throw new Error("tower region overlap " + r.id);
			occ[cz * SIZE + cx] = 1;
		}
		g.regions.push(r);
		return r;
	};
	const tower = { cx: C, cz: C, R: T.R, ROUT: T.ROUT, top: TOP, ceil: T.CEIL, doors: [], windows: [], hangers: [] };
	g.tower = tower;
	const mk = (o) => ({ thickness: .5, railings: true, pillars: false, theme: "wood", ...o });
	const cw = (x0, z0, x1, z1, o) => g.catwalks.push(mk({ id: "tw_" + g.catwalks.length, cx0: m2c(x0), cz0: m2c(z0), cx1: m2c(x1), cz1: m2c(z1), ...o }));
	const B = T.BAND, HW = T.HW, IN = B - HW, OUT = B + HW;
	const L = Math.sqrt(T.R * T.R - OUT * OUT) - .3; // half length of a straight run before the wall
	// ---- spiral: ramp k runs along side k%4 (N, E, S, W), rising RISE; corner landings between ----
	const sides = ["N", "E", "S", "W"];
	const rampHeightAt = (k, t) => {
		// t = position along the side (m from the side's middle, in world axis terms)
		const s = sides[k % 4];
		const f = s === "N" ? (t + IN) / (2 * IN) : s === "E" ? (t + IN) / (2 * IN) : s === "S" ? (IN - t) / (2 * IN) : (IN - t) / (2 * IN);
		return k * T.RISE + T.RISE * Math.max(0, Math.min(1, f));
	};
	for (let k = 0; k < T.RAMPS; k++) {
		const s = sides[k % 4];
		const y0 = k * T.RISE, y1 = y0 + T.RISE;
		const o = { y0, y1, thickness: .55, pillars: k < 4 };
		if (s === "N") cw(C - IN, C - OUT, C + IN, C - IN, { ...o, slope: "E" });
		else if (s === "E") cw(C + IN, C - IN, C + OUT, C + IN, { ...o, slope: "S" });
		else if (s === "S") cw(C - IN, C + IN, C + IN, C + OUT, { ...o, slope: "W" });
		else cw(C - OUT, C - IN, C - IN, C + IN, { ...o, slope: "N" });
		// landing at the corner the ramp ends on (flat, at y1)
		if (s === "N") cw(C + IN, C - OUT, C + OUT, C - IN, { y0: y1, railings: false });
		else if (s === "E") cw(C + IN, C + IN, C + OUT, C + OUT, { y0: y1, railings: false });
		else if (s === "S") cw(C - OUT, C + IN, C - IN, C + OUT, { y0: y1, railings: false });
		else cw(C - OUT, C - OUT, C - IN, C - IN, { y0: y1, railings: false });
		g.lanterns.push({ x: s === "N" ? C + B : s === "E" ? C + B : s === "S" ? C - B : C - B, z: s === "N" ? C - B : s === "E" ? C + B : s === "S" ? C + B : C - B, y: y1 + 3.1 });
		// and one hanging over the middle of every run
		g.lanterns.push({ x: s === "N" || s === "S" ? C : s === "E" ? C + B : C - B, z: s === "E" || s === "W" ? C : s === "N" ? C - B : C + B, y: y0 + T.RISE / 2 + 3.1 });
	}
	// ---- summit deck at the top (leaves the last ramp's band free so it can arrive underneath) ----
	cw(C - IN, C - OUT, C + OUT, C + OUT, { y0: TOP, thickness: .8, railings: false });
	// ---- doorways: an axis-aligned tunnel through the wall at a given height ----
	// dir: "N"/"E"/"S"/"W" side of the tower, t: offset along that side (m), returns corridor info
	const doorway = (dir, t, y, half, tall) => {
		const ax = dir === "E" || dir === "W" ? "x" : "z";
		const sgn = dir === "E" || dir === "S" ? 1 : -1;
		// centre the doorway on a cell row/column so the corridor lines up with the grid
		const lineCell = Math.floor((C + t) / cs);
		const line = (lineCell + .5) * cs;
		const tt = line - C;
		// first cell (along the outward axis) that is fully outside the wall
		let k = 0;
		const cellAt = (n) => (ax === "x" ? [T.c + (sgn > 0 ? n : -n - 1), lineCell] : [lineCell, T.c + (sgn > 0 ? n : -n - 1)]);
		while (k < 30) {
			const [cx, cz] = cellAt(k);
			if (cellDist(cx, cz) >= T.ROUT) break;
			k++;
		}
		const startDist = k * cs; // distance from the centre where the corridor begins
		tower.doors.push({ ax, sgn, t: tt, half, y0: y - .35, y1: y + tall, dEnd: startDist + .2 });
		return { ax, sgn, t: tt, line, lineCell, k, startDist, cellAt };
	};
	// a side room: doorway + 2-cell corridor + room, plus a wooden bridge from the spiral out to it
	const rooms = [];
	const sideRoom = (k, t, name, theme) => {
		const s = sides[k % 4];
		const y = Math.round(rampHeightAt(k, t) * 10) / 10;
		const d = doorway(s, t, y, 1.9, 4.1);
		const corr = [], cells = [];
		for (let n = d.k; n < d.k + 2; n++) corr.push(d.cellAt(n));
		const rw = 5, rh = 5;
		let rx, rz;
		const [ax0, az0] = d.cellAt(d.k + 2);
		const [ax1, az1] = d.cellAt(d.k + 2 + rw - 1);
		if (d.ax === "x") {
			rx = Math.min(ax0, ax1);
			rz = d.lineCell - 2;
		} else {
			rz = Math.min(az0, az1);
			rx = d.lineCell - 2;
		}
		const ccx = Math.min(...corr.map((c) => c[0])), ccz = Math.min(...corr.map((c) => c[1]));
		addRegion({ id: "tw_corr_" + rooms.length, x: ccx, z: ccz, w: d.ax === "x" ? 2 : 1, h: d.ax === "x" ? 1 : 2, floor: y, ceil: y + 4.4, theme: "stone", corridor: true });
		const r = addRegion({ id: "tw_room_" + rooms.length, x: rx, z: rz, w: rw, h: rh, floor: y, ceil: y + 7.5, theme, name, banner: theme !== "crypt", chains: theme === "crypt" });
		// bridge: from the outer edge of the spiral path, through the wall, into the corridor
		const bw = 1.7;
		const reach = d.startDist + 1.2;
		if (d.ax === "x") {
			if (d.sgn > 0) cw(C + OUT - .2, d.line - bw, C + reach, d.line + bw, { y0: y });
			else cw(C - reach, d.line - bw, C - OUT + .2, d.line + bw, { y0: y });
		} else {
			if (d.sgn > 0) cw(d.line - bw, C + OUT - .2, d.line + bw, C + reach, { y0: y });
			else cw(d.line - bw, C - reach, d.line + bw, C - OUT + .2, { y0: y });
		}
		const room = { region: r, y, k };
		rooms.push(room);
		return room;
	};
	// ---- bottom entrance (south) and the start corridor ----
	{
		const d = doorway("S", 0, 0, 4.2, 7);
		addRegion({ id: "tower_gate", x: d.lineCell - 1, z: T.c + d.k, w: 3, h: 4, floor: 0, ceil: 8, theme: "stone", name: "Tower Gate" });
	}
	// ---- side rooms behind the wall, at different heights ----
	const roomE1 = sideRoom(1, -14, "Guard Loft", "stone");
	const roomW1 = sideRoom(3, 14, "Bone Pantry", "crypt");
	const roomW2 = sideRoom(7, -14, "Moon Armory", "blood");
	const roomE2 = sideRoom(9, 14, "Bell Keepers' Hall", "stone");
	const roomS1 = sideRoom(10, -16, "Starlit Chapel", "blood");
	// ---- the exit at the very top (north) ----
	{
		const d = doorway("N", 0, TOP, 2.2, 5);
		const lineCell = d.lineCell;
		const [, cz0] = d.cellAt(d.k);
		addRegion({ id: "tw_exit_corr", x: lineCell - 1, z: cz0 - 1, w: 2, h: 2, floor: TOP, ceil: TOP + 5, theme: "stone", corridor: true });
		addRegion({ id: "exit_room", x: lineCell - 4, z: cz0 - 10, w: 8, h: 9, floor: TOP, ceil: TOP + 9, theme: "blood", name: "Moon Throne", banner: true, carpet: 3 });
		cw(d.line - 1.9, C - d.startDist - 1.6, d.line + 1.9, C - OUT + .2, { y0: TOP });
	}
	// ---- balconies toward the wall (on runs without a side-room door) and hanging centre platforms ----
	const roomRamps = new Set(rooms.map((r) => r.k));
	const balconies = [];
	for (let k = 1; k < T.RAMPS; k++) {
		if (roomRamps.has(k) || k < 2) continue;
		const s = sides[k % 4];
		const y = Math.round(rampHeightAt(k, 0) * 10) / 10;
		const depth = 6.5, half = 2.6;
		let bx, bz;
		if (s === "N") { cw(C - half, C - OUT - depth, C + half, C - OUT + .2, { y0: y }); bx = C; bz = C - OUT - depth + 1.2; }
		else if (s === "E") { cw(C + OUT - .2, C - half, C + OUT + depth, C + half, { y0: y }); bx = C + OUT + depth - 1.2; bz = C; }
		else if (s === "S") { cw(C - half, C + OUT - .2, C + half, C + OUT + depth, { y0: y }); bx = C; bz = C + OUT + depth - 1.2; }
		else { cw(C - OUT - depth, C - half, C - OUT + .2, C + half, { y0: y }); bx = C - OUT - depth + 1.2; bz = C; }
		g.braziers.push({ cx: m2c(bx), cz: m2c(bz), y });
		balconies.push({ x: (bx + (s === "E" ? C + OUT : s === "W" ? C - OUT : bx)) / 2, z: (bz + (s === "S" ? C + OUT : s === "N" ? C - OUT : bz)) / 2, y });
	}
	const hangY = [15, 33, 51];
	for (const y of hangY) {
		const h = 4.6;
		cw(C - h, C - h, C + h, C + h, { y0: y, thickness: .6, railings: false });
		tower.hangers.push({ x: C, z: C, half: h, y });
		g.braziers.push({ cx: m2c(C), cz: m2c(C), y });
	}
	// ---- light: braziers on the ground floor and the summit deck, windows full of moonlight ----
	for (const [dx, dz] of [[20, 20], [20, -20], [-17, 20], [-6, -21], [10, -21]]) g.braziers.push({ cx: m2c(C + dx), cz: m2c(C + dz), y: TOP });
	for (const [dx, dz] of [[-10, 10], [10, 10], [-10, -10], [10, -10]]) g.braziers.push({ cx: m2c(C + dx), cz: m2c(C + dz) });
	const doorAngles = tower.doors.map((d) => (d.ax === "x" ? (d.sgn > 0 ? 0 : Math.PI) : (d.sgn > 0 ? Math.PI / 2 : -Math.PI / 2)));
	for (let i = 0; i < 12; i++) {
		const a = (i + .5) / 12 * Math.PI * 2;
		for (let y = 9; y < T.CEIL - 6; y += 12) {
			const yy = y + (i % 2) * 6;
			if (yy + 4.2 > T.CEIL - 1.5) continue;
			// keep windows clear of doorways
			const nearDoor = tower.doors.some((d, j) => {
				const da = Math.abs(Math.atan2(Math.sin(a - doorAngles[j]), Math.cos(a - doorAngles[j])));
				return da < .3 && yy + 4 > d.y0 - 2 && yy < d.y1 + 2;
			});
			if (!nearDoor) tower.windows.push({ a, y0: yy, y1: yy + 4.2, half: 1.15 });
		}
	}
	// ---- enemies: knights hold the spiral, demon archers the balconies, hanging platforms and rooms ----
	const sp = (type, x, z, y) => g.spawns.push({ type, cx: m2c(x), cz: m2c(z), y, yaw: rng.range(0, Math.PI * 2) });
	const onRamp = (k, t) => {
		const s = sides[k % 4];
		const y = rampHeightAt(k, t);
		if (s === "N") return [C + t, C - B, y];
		if (s === "E") return [C + B, C + t, y];
		if (s === "S") return [C + t, C + B, y];
		return [C - B, C + t, y];
	};
	for (let k = 0; k < T.RAMPS; k++) {
		const t = rng.range(-14, 14);
		const [x, z, y] = onRamp(k, t);
		sp("knight", x, z, y);
		if (k >= 4 && rng.next() < .45) {
			const [x2, z2, y2] = onRamp(k, t > 0 ? t - 12 : t + 12);
			sp(rng.next() < .5 ? "archer" : "knight", x2, z2, y2);
		}
	}
	for (const b of balconies) sp("archer", b.x, b.z, b.y);
	for (const y of hangY) {
		sp("archer", C - 2.2, C + 1.5, y);
		sp("archer", C + 2.2, C - 1.5, y);
	}
	const inRoom = (room, type, fx, fz) => {
		const r = room.region;
		sp(type, (r.x + r.w * fx) * cs, (r.z + r.h * fz) * cs, room.y);
	};
	inRoom(roomE1, "knight", .35, .35); inRoom(roomE1, "knight", .7, .7);
	inRoom(roomW1, "archer", .3, .5); inRoom(roomW1, "archer", .7, .3);
	inRoom(roomW2, "knight", .5, .3); inRoom(roomW2, "archer", .25, .75); inRoom(roomW2, "archer", .75, .75);
	inRoom(roomE2, "knight", .3, .6); inRoom(roomE2, "knight", .7, .4); inRoom(roomE2, "archer", .5, .8);
	inRoom(roomS1, "archer", .3, .3); inRoom(roomS1, "archer", .7, .5); inRoom(roomS1, "archer", .4, .8);
	const ex = g.regions.find((r) => r.id === "exit_room");
	sp("knight", (ex.x + ex.w * .3) * cs, (ex.z + ex.h * .45) * cs, TOP);
	sp("knight", (ex.x + ex.w * .7) * cs, (ex.z + ex.h * .45) * cs, TOP);
	sp("knight", C + 6, C - 14, 0);
	sp("knight", C - 8, C - 6, 0);
	// ---- the key waits in the Moon Armory ----
	{
		const r = roomW2.region;
		g.keyPos = { cx: r.x + r.w / 2, cz: r.z + r.h / 2 };
		g.pickups.push({ kind: "key", cx: g.keyPos.cx, cz: g.keyPos.cz, y: roomW2.y });
	}
	// a few crates and barrels in the rooms and on the ground floor
	for (const room of [roomE1, roomW1, roomE2]) {
		const r = room.region;
		g.props.push({ kind: rng.next() < .5 ? "crate" : "barrel", cx: r.x + .8, cz: r.z + .8, rot: rng.range(0, 6.28), solid: true });
	}
	g.rooms = rooms;
	g.exitRoom = { region: ex };
	return g;
}
