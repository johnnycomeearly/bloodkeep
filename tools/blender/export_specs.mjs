// Exports every enemy's body recipe for the Blender sculpt (tools/blender/sculpt.py).
// Usage: node tools/blender/export_specs.mjs <out.json> [type,type,...]
// For each body part segment (main / below the hinge) and material slot it writes the THICK shape specs
// (`isFusable`), the eye positions (for eye sockets), the limb proportions (from hArm/hLeg) and part placement.
// Thin or pointy pieces (claws, teeth, spikes, flaps, wing skin, eyes, rings) are sent only as preview triangles:
// they stay as crisp shapes in the game.
import fs from "node:fs";
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, style: {} }) };
let src = fs.readFileSync(new URL("../../src/visuals.js", import.meta.url), "utf8");
// record which enemy each hArm/hLeg call belongs to, and with what proportions
src = src.replace(/^PART_BLUEPRINTS\.(\w+) = \{/gm, (m, t) => `globalThis.__curType = "${t}";\n${m}`);
src = src.replace("function hArm(s, c) {", "function hArm(s, c) {\n\t(globalThis.__limbs ||= []).push([globalThis.__curType, \"arm\", c]);");
src = src.replace("function hLeg(s, c) {", "function hLeg(s, c) {\n\t(globalThis.__limbs ||= []).push([globalThis.__curType, \"leg\", c]);");
// DEMON part builders run before the PART_BLUEPRINTS line; tag them by evaluating each blueprint lazily is not possible,
// so the marker is moved in front of the DEMON functions' FIRST CALL: the object literal itself calls them, after the marker.
const probe = new URL("../../src/_export_probe.js", import.meta.url);
fs.writeFileSync(probe, src + "\nexport { PART_BLUEPRINTS, KNIGHT_ARMOR_BLUEPRINTS, createPrimitiveGeometry, hingeRule, splitByHinge, jointCapSpecs, isFusable };\n");
try {
	const V = await import(probe.href);
	const { ENEMY_SCALE } = await import(new URL("../../src/game/constants.js", import.meta.url).href);
	const { getSkeleton } = await import(new URL("../../src/game/damage.js", import.meta.url).href);
	const { HIP_JOINT } = await import(new URL("../../src/game/constants.js", import.meta.url).href);
	const { Matrix4, Quaternion, Euler, Vector3 } = await import("three");
	const out = process.argv[2], only = process.argv[3] ? process.argv[3].split(",") : null;
	const groups = [], crisp = [], types = {};
	for (const [t, kind, c] of globalThis.__limbs || []) {
		if (!t) continue;
		types[t] ||= {};
		if (!types[t][kind]) types[t][kind] = c;
	}
	const pick = (sp) => ({ kind: sp.kind, sx: sp.sx, sy: sp.sy, sz: sp.sz, x: sp.x, y: sp.y, z: sp.z, rx: sp.rx ?? 0, ry: sp.ry ?? 0, rz: sp.rz ?? 0, topScale: sp.topScale ?? 1 });
	const emit = (type, part, seg, specs, bulk, eyes) => {
		const bySlot = {}, crispBySlot = {};
		const bm = new Matrix4().makeScale(bulk, 1, bulk), m = new Matrix4(), q = new Quaternion(), e = new Euler();
		for (const sp of specs) {
			if (V.isFusable(sp)) { (bySlot[sp.slot] ||= []).push(pick(sp)); continue; }
			const g = V.createPrimitiveGeometry(sp);
			q.setFromEuler(e.set(sp.rx ?? 0, sp.ry ?? 0, sp.rz ?? 0));
			m.compose(new Vector3(sp.x, sp.y, sp.z), q, new Vector3(1, 1, 1)).premultiply(bm);
			g.applyMatrix4(m);
			(crispBySlot[sp.slot] ||= []).push(...Array.from(g.getAttribute("position").array, (v) => Math.round(v * 1e5) / 1e5));
		}
		const key = `${type}|${part}|${seg}`;
		for (const [slot, list] of Object.entries(bySlot)) groups.push({ key, type, part, seg, slot, bulk, specs: list, eyes });
		for (const [slot, tris] of Object.entries(crispBySlot)) crisp.push({ key, slot, tris });
	};
	for (const [type, parts] of Object.entries(V.PART_BLUEPRINTS)) {
		if (only && !only.includes(type)) continue;
		const bulk = ENEMY_SCALE[type].bulk;
		const sk = getSkeleton(type);
		types[type] = { ...(types[type] || {}), bulk, rc: {} };
		// where each part's model sits on the body (head + arms hang off the torso group at joint - HIP_JOINT)
		for (const part of Object.keys(parts)) {
			const rc = (sk[part] || sk.torso).rc;
			const hang = part === "head" || part === "armL" || part === "armR";
			types[type].rc[part] = hang ? rc.map((v, i) => v + sk.torso.j[i] - HIP_JOINT[i]) : rc;
		}
		for (const [part, specs] of Object.entries(parts)) {
			if (part.startsWith("wing")) { emit(type, part, "W", [...specs, ...V.jointCapSpecs(type, part, specs)], bulk, []); continue; }
			const rule = V.hingeRule(type, part);
			const { main, lower } = V.splitByHinge(rule, specs);
			const eyes = part === "head" ? specs.filter((s) => s.slot === "eye").map((s) => [s.x, s.y, s.z, Math.max(s.sx, s.sy) / 2]) : [];
			emit(type, part, "segM", [...main, ...V.jointCapSpecs(type, part, specs)], bulk, eyes);
			if (rule && lower.length) emit(type, part, "segL", lower, bulk, eyes);
		}
		if (type === "knight") for (const [part, specs] of Object.entries(V.KNIGHT_ARMOR_BLUEPRINTS)) {
			const rule = V.hingeRule(type, part);
			const { main, lower } = V.splitByHinge(rule, specs);
			emit("knight_armor", part, "segM", main, bulk, []);
			if (rule && lower.length) emit("knight_armor", part, "segL", lower, bulk, []);
		}
	}
	types.knight_armor = { bulk: ENEMY_SCALE.knight.bulk, rc: types.knight ? types.knight.rc : {} };
	fs.writeFileSync(out, JSON.stringify({ types, groups }));
	fs.writeFileSync(out.replace(/\.json$/, "_preview.json"), JSON.stringify({ crisp, meta: Object.fromEntries(Object.entries(types).map(([t, v]) => [t, v.rc])) }));
	console.log("exported", groups.length, "slot groups for", Object.keys(types).length, "types");
} finally {
	fs.unlinkSync(probe);
}
