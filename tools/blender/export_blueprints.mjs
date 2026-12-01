// Dumps the old blueprint shapes (positions of weapons, horns etc.) for the from-scratch models to reuse.
// Usage: node tools/blender/export_blueprints.mjs tools/blender/models/blueprints.json
import fs from "node:fs";
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, style: {} }) };
const src = fs.readFileSync(new URL("../../src/visuals.js", import.meta.url), "utf8");
const probe = new URL("../../src/_bp_probe.js", import.meta.url);
fs.writeFileSync(probe, src + "\nexport { PART_BLUEPRINTS, KNIGHT_ARMOR_BLUEPRINTS, KNIGHT_SWORD, KNIGHT_CROSSBOW };\n");
try {
	const V = await import(probe.href);
	const pick = (sp) => ({ slot: sp.slot, kind: sp.kind, sx: sp.sx, sy: sp.sy, sz: sp.sz, x: sp.x, y: sp.y, z: sp.z, rx: sp.rx ?? 0, ry: sp.ry ?? 0, rz: sp.rz ?? 0, topScale: sp.topScale ?? 1, tube: sp.tube, pts: sp.pts, t: sp.t });
	const out = {};
	for (const [t, parts] of Object.entries(V.PART_BLUEPRINTS)) out[t] = Object.fromEntries(Object.entries(parts).map(([p, l]) => [p, l.map(pick)]));
	out.knight_armor = Object.fromEntries(Object.entries(V.KNIGHT_ARMOR_BLUEPRINTS).map(([p, l]) => [p, l.map(pick)]));
	out.weapons = { KNIGHT_SWORD: V.KNIGHT_SWORD.map(pick), KNIGHT_CROSSBOW: V.KNIGHT_CROSSBOW.map(pick) };
	fs.writeFileSync(process.argv[2], JSON.stringify(out));
	console.log("dumped", Object.keys(out).length, "blueprint sets");
} finally { fs.unlinkSync(probe); }
