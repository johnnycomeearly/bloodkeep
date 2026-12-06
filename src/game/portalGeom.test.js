import test from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "./rng.js";
import { findForestPassageMouths, computeTowerDoorwayCasing, chordAlongAxis } from "./portalGeom.js";

test("findForestPassageMouths detects both Forest entrance (passage_1) and Forest exit (passage_2)", () => {
	const L = buildWorld(12345);
	const mouths = findForestPassageMouths(L);
	assert.equal(mouths.length, 2, "Expected exactly 2 forest passage mouths (entrance and exit)");

	const ids = mouths.map((m) => L.regionOf[L.idx(m.cx, m.cz)]).sort();
	assert.deepEqual(ids, ["passage_1", "passage_2"]);

	const entrance = mouths.find((m) => L.regionOf[L.idx(m.cx, m.cz)] === "passage_1");
	const exit = mouths.find((m) => L.regionOf[L.idx(m.cx, m.cz)] === "passage_2");
	assert.equal(entrance.dz, -1, "Forest entrance passage_1 opens north into Forest");
	assert.equal(exit.dz, 1, "Forest exit passage_2 opens south into Forest");
	assert.ok(entrance.portalTop >= entrance.wallTop + 4.2, "Entrance portal header rises well above passage ceiling");
	assert.ok(exit.portalTop >= exit.wallTop + 4.2, "Exit portal header hides raised iron door cleanly");
});

test("computeTowerDoorwayCasing embeds deeper than curved wall chord for all 8 tower doorways including Bridge 2 (t=-6.75)", () => {
	const L = buildWorld(12345);
	const stubs = L.towerStubs();
	assert.equal(stubs.length, 8, "Expected 8 tower doorways across the 4 towers");

	for (const st of stubs) {
		const T = st.T;
		const d = st.d;
		const c = computeTowerDoorwayCasing(T, d, st, L.cell);

		// Verify inner casing anchor sits strictly inside the inner cylinder cut (no gap on inner wall)
		const distIn = (c.sIn - c.C) * c.sgn;
		assert.ok(distIn < c.rInMin - 0.1, `Tower ${T.n} inner anchor must embed inside inner cylinder cut`);

		// Verify outer casing face extends beyond outer cylinder edge
		const distOut = (c.sOutFace - c.C) * c.sgn;
		assert.ok(distOut > c.rOutMin + 0.3, `Tower ${T.n} outer frame must reach outside outer cylinder chord`);

		// Verify jamb thickness comfortably covers the cylinder cut margin + SEG=128 angular step (~0.44m)
		assert.ok(c.jambThick >= c.cylCutMargin + 0.5, `Tower ${T.n} jamb wall must fully cover cylinder cut margin`);

		// Verify bridge curb anchor embeds inside the outer curved wall even at Bridge 2 (t = -6.75)
		if (st.kind === "bridge") {
			const embedDist = (c.bridgeAnchor - c.C) * c.sgn;
			const farOff = Math.max(Math.abs(c.bW0 - c.curbT - c.Cc), Math.abs(c.bW1 + c.curbT - c.Cc));
			const wallChordAtCurb = chordAlongAxis(T.ROUT, farOff);
			assert.ok(
				embedDist < wallChordAtCurb - 0.3,
				`Tower ${T.n} (t=${d.t}) bridge deck/curb anchor (${embedDist.toFixed(2)}) must embed inside curved wall (${wallChordAtCurb.toFixed(2)})`
			);
		}
	}
});
