// Writes every enemy's skeleton (where the game DRAWS each part) for the from-scratch Blender models.
// Usage: node tools/blender/export_skeletons.mjs tools/blender/models/skeletons.json
import fs from "node:fs";
const { getSkeleton } = await import(new URL("../../src/game/damage.js", import.meta.url).href);
const { ENEMY_SCALE, HIP_JOINT, ENEMY_DEFS } = await import(new URL("../../src/game/constants.js", import.meta.url).href);
const out = {};
for (const type of Object.keys(ENEMY_SCALE)) {
	const sk = getSkeleton(type);
	const hang = sk.torso.j.map((v, i) => v - HIP_JOINT[i]);  // head + arms hang off the torso group
	const parts = {};
	for (const [p, v] of Object.entries(sk)) {
		const lift = p === "head" || p.startsWith("arm") ? hang : [0, 0, 0];
		parts[p] = { rc: v.rc.map((x, i) => x + lift[i]), j: v.j.map((x, i) => x + lift[i]), rh: v.rh, c: v.c.map((x, i) => x + lift[i]) };
	}
	out[type] = { scale: ENEMY_SCALE[type].scale, bulk: ENEMY_SCALE[type].bulk, hang, parts };
}
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log("wrote", Object.keys(out).length, "skeletons");
