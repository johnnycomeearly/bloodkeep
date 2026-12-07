import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLAYER_WING_GEOM, WING_VIEW_W, WING_VIEW_H, buildPlayerWingSvgGeom } from "./playerWingGeom.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function extractPoints(pathStr) {
	const pts = [];
	for (const m of pathStr.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)) {
		pts.push([Number(m[1]), Number(m[2])]);
	}
	return pts;
}

test("PLAYER_WING_GEOM generates all 5 scalloped bays, 8 tapered bones, and 4 obsidian tip spikes", () => {
	const g = PLAYER_WING_GEOM;
	assert.deepEqual(Object.keys(g.bays).sort(), ["b1", "b2", "b3", "b4", "inner"]);
	assert.deepEqual(Object.keys(g.cambers).sort(), ["b1", "b2", "b3", "b4", "inner"]);
	assert.deepEqual(Object.keys(g.bones).sort(), ["f1", "f2", "f3", "f4", "f5", "forearm", "humerus", "thumb"]);
	assert.equal(g.spikes.length, 4);

	for (const p of [...Object.values(g.bays), ...Object.values(g.bones), ...g.spikes]) {
		assert.ok(p.startsWith("M") && p.endsWith("Z"), `Expected closed SVG path, got: ${p.slice(0, 32)}`);
		assert.ok(extractPoints(p).length >= 3);
	}
});

test("PLAYER_WING_GEOM stays strictly inside 1348x340 SVG viewBox and frames SATAN'S ANGEL cleanly", () => {
	const g = PLAYER_WING_GEOM;
	const allPaths = [
		...Object.values(g.bays),
		...Object.values(g.cambers),
		...Object.values(g.bones),
		...Object.values(g.highlights),
		...g.spikes,
	];
	let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
	for (const d of allPaths) {
		for (const [x, y] of extractPoints(d)) {
			assert.ok(Number.isFinite(x) && Number.isFinite(y));
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
	}
	assert.ok(minX >= 8, `Leftmost spike x=${minX} should stay inside viewBox padding`);
	assert.ok(maxX <= WING_VIEW_W / 2, `Left wing maxX=${maxX} should stay on left half`);
	assert.ok(minY >= 20, `Top crest minY=${minY} should stay inside viewBox`);
	assert.ok(maxY <= WING_VIEW_H - 2, `Bottom spike maxY=${maxY} should stay inside viewBox`);

	// Shoulder tucks cleanly behind "ANGEL" (BOT_X = 327)
	assert.ok(g.shoulder[0] >= 327, `Shoulder x=${g.shoulder[0]} should anchor behind ANGEL`);
	// Wrist & hooked thumb claw sit clear to the left of "SATAN'S" (TOP_X = 241)
	assert.ok(g.wrist[0] < 241, `Wrist x=${g.wrist[0]} should sit outside SATAN'S`);
	assert.ok(g.thumbTip[0] < 241, `Thumb tip x=${g.thumbTip[0]} should remain visible outside SATAN'S`);
	// Thumb curves UP and INWARD from wrist (matching buildDemonicPlayerWing)
	assert.ok(g.thumbTip[1] < g.wrist[1] - 20, "Thumb claw should rise above wrist");
	assert.ok(g.thumbTip[0] > g.wrist[0], "Thumb claw should hook inward toward wordmark");

	// Leading finger F1 arches UP to a crest higher (smaller Y) than its outer tip (signature player wing curve)
	const f1Pts = extractPoints(g.bones.f1);
	const f1MinY = Math.min(...f1Pts.map((p) => p[1]));
	assert.ok(f1MinY < g.f1Tip[1] - 25, `F1 crest (${f1MinY}) should arch well above outer tip (${g.f1Tip[1]})`);
});

test("buildPlayerWingSvgGeom is pure and deterministic", () => {
	const a = buildPlayerWingSvgGeom({ scale: 220, ox: 300, oy: 190 });
	const b = buildPlayerWingSvgGeom({ scale: 220, ox: 300, oy: 190 });
	assert.deepEqual(a, b);
});

test("LoadingScreen.js stays self-contained and matches player wing coordinates and obsidian palette", () => {
	const src = fs.readFileSync(path.join(__dirname, "LoadingScreen.js"), "utf8");
	assert.equal(/^\s*import\s/m.test(src), false, "LoadingScreen.js must have zero imports for build.mjs data URI loading");
	assert.ok(src.includes(`viewBox="0 0 ${WING_VIEW_W} ${WING_VIEW_H}"`), "LoadingScreen viewBox must match WING_VIEW_W x WING_VIEW_H");
	assert.ok(src.includes(`transform-origin:${PLAYER_WING_GEOM.shoulder[0]}px ${PLAYER_WING_GEOM.shoulder[1]}px`), "Left wing origin must match shoulder");
	assert.ok(src.includes(`transform-origin:${WING_VIEW_W - PLAYER_WING_GEOM.shoulder[0]}px ${PLAYER_WING_GEOM.shoulder[1]}px`), "Right wing origin must mirror shoulder");
	assert.ok(src.includes(`transform-origin:${PLAYER_WING_GEOM.wrist[0]}px ${PLAYER_WING_GEOM.wrist[1]}px`), "Wing tip origin must match wrist");
	assert.ok(src.includes(PLAYER_WING_GEOM.spikes[0]), "LoadingScreen must include player wing obsidian tip spikes");
	assert.equal(src.includes("#b8201c"), false, "Wings must not use red thumb claw strokes");
});
