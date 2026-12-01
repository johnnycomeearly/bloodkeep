// Exports every enemy body piece (as triangles, in model space) so Blender can fuse them into one smooth skin.
// Usage: node tools/blender/export_specs.mjs <out.json> [type,type,...]
// Pieces that are thin or pointy (claws, teeth, spikes, flaps, wing skin, eyes, rings) are NOT sent: they stay as crisp shapes in the game.
import fs from "node:fs";
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, style: {} }) };
const src = fs.readFileSync(new URL("../../src/visuals.js", import.meta.url), "utf8");
const probe = new URL("../../src/_export_probe.js", import.meta.url);
fs.writeFileSync(probe, src + "\nexport { PART_BLUEPRINTS, KNIGHT_ARMOR_BLUEPRINTS, createPrimitiveGeometry, hingeRule, splitByHinge, jointCapSpecs, isFusable };\n");
try {
	const V = await import(probe.href);
	const { ENEMY_SCALE } = await import(new URL("../../src/game/constants.js", import.meta.url).href);
	const { Matrix4, Quaternion, Euler, Vector3 } = await import("three");
	const out = process.argv[2], only = process.argv[3] ? process.argv[3].split(",") : null;
	const res = [], crisp = [], meta = {};
	const { getSkeleton } = await import(new URL("../../src/game/damage.js", import.meta.url).href);
	const emit = (key, specs, bulk) => {
		const bySlot = {}, crispBySlot = {};
		const bm = new Matrix4().makeScale(bulk, 1, bulk), m = new Matrix4(), q = new Quaternion(), e = new Euler();
		for (const sp of specs) {
			const fuse = V.isFusable(sp);
			const g = V.createPrimitiveGeometry(sp);
			q.setFromEuler(e.set(sp.rx ?? 0, sp.ry ?? 0, sp.rz ?? 0));
			m.compose(new Vector3(sp.x, sp.y, sp.z), q, new Vector3(1, 1, 1)).premultiply(bm);
			g.applyMatrix4(m);
			const tris = Array.from(g.getAttribute("position").array, (v) => Math.round(v * 1e5) / 1e5);
			((fuse ? bySlot : crispBySlot)[sp.slot] ||= []).push(tris);
		}
		for (const [slot, pieces] of Object.entries(bySlot)) res.push({ key, slot, pieces });
		for (const [slot, pieces] of Object.entries(crispBySlot)) crisp.push({ key, slot, tris: pieces.flat() });
	};
	for (const [type, parts] of Object.entries(V.PART_BLUEPRINTS)) {
		if (only && !only.includes(type)) continue;
		const bulk = ENEMY_SCALE[type].bulk;
		const sk = getSkeleton(type);
		meta[type] = {};
		for (const part of Object.keys(parts)) meta[type][part] = (sk[part] || sk.torso).rc;
		for (const [part, specs] of Object.entries(parts)) {
			if (part.startsWith("wing")) { emit(`${type}|${part}|W`, [...specs, ...V.jointCapSpecs(type, part, specs)], bulk); continue; }
			const rule = V.hingeRule(type, part);
			const { main, lower } = V.splitByHinge(rule, specs);
			emit(`${type}|${part}|segM`, [...main, ...V.jointCapSpecs(type, part, specs)], bulk);
			if (rule && lower.length) emit(`${type}|${part}|segL`, lower, bulk);
		}
		if (type === "knight") for (const [part, specs] of Object.entries(V.KNIGHT_ARMOR_BLUEPRINTS)) {
			const rule = V.hingeRule(type, part);
			const { main, lower } = V.splitByHinge(rule, specs);
			emit(`knight_armor|${part}|segM`, main, bulk);
			if (rule && lower.length) emit(`knight_armor|${part}|segL`, lower, bulk);
		}
	}
	fs.writeFileSync(out, JSON.stringify(res));
	fs.writeFileSync(out.replace(/\.json$/, "_preview.json"), JSON.stringify({ crisp, meta }));
	console.log("exported", res.length, "slot groups,", res.reduce((a, r) => a + r.pieces.length, 0), "pieces");
} finally {
	fs.unlinkSync(probe);
}
