// Pure 3D-to-2D anatomical projection of the player character's demonic bat wings
// (matching buildDemonicPlayerWing in src/visuals.js: curved muscular humerus & forearm,
// elbow & wrist bone knuckles, hooked glossy black thumb claw, 5 arched tapered bat fingers
// with 4 sharp obsidian tip spikes, and 5 deeply scalloped 3D-cambered matte-black bays).

function vSub(a, b) {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vNorm(v) {
	const l = Math.hypot(v[0], v[1], v[2]) || 1;
	return [v[0] / l, v[1] / l, v[2] / l];
}

// Centripetal/uniform Catmull-Rom spline evaluation matching Three.js CatmullRomCurve3
function catmullRomPoint(pts, t) {
	const l = pts.length;
	const p = (l - 1) * t;
	let intPoint = Math.floor(p);
	let weight = p - intPoint;
	if (weight === 0 && intPoint === l - 1) {
		intPoint = l - 2;
		weight = 1;
	}
	const p0 = pts[intPoint === 0 ? intPoint : intPoint - 1];
	const p1 = pts[intPoint];
	const p2 = pts[intPoint > l - 2 ? l - 1 : intPoint + 1];
	const p3 = pts[intPoint > l - 3 ? l - 1 : intPoint + 2];
	const w = weight;
	const w2 = w * w;
	const w3 = w2 * w;
	const interp = (c0, c1, c2, c3) => {
		const v0 = (c2 - c0) * 0.5;
		const v1 = (c3 - c1) * 0.5;
		return (2 * c1 - 2 * c2 + v0 + v1) * w3 + (-3 * c1 + 3 * c2 - 2 * v0 - v1) * w2 + v0 * w + c1;
	};
	return [
		interp(p0[0], p1[0], p2[0], p3[0]),
		interp(p0[1], p1[1], p2[1], p3[1]),
		interp(p0[2], p1[2], p2[2], p3[2]),
	];
}

function sampleSpline(pts, segs) {
	const out = [];
	for (let i = 0; i <= segs; i++) out.push(catmullRomPoint(pts, i / segs));
	return out;
}

function rotateEulerXYZ(p, rx, ry, rz) {
	const cx = Math.cos(rx), sx = Math.sin(rx);
	const cy = Math.cos(ry), sy = Math.sin(ry);
	const cz = Math.cos(rz), sz = Math.sin(rz);
	// Rotate X
	const y1 = p[1] * cx - p[2] * sx;
	const z1 = p[1] * sx + p[2] * cx;
	const x1 = p[0];
	// Rotate Y
	const x2 = x1 * cy + z1 * sy;
	const z2 = -x1 * sy + z1 * cy;
	const y2 = y1;
	// Rotate Z
	const x3 = x2 * cz - y2 * sz;
	const y3 = x2 * sz + y2 * cz;
	return [x3, y3, z2];
}

const fmt = (p) => `${p[0]},${p[1]}`;

export const WING_VIEW_W = 1348;
export const WING_VIEW_H = 340;

/**
 * Project the exact 3D coordinates of buildDemonicPlayerWing(side = -1) into 1348x340 title-logo SVG space.
 * Shoulder anchors cleanly behind "ANGEL" (x=338) while wrist (x~231) and hooked obsidian thumb claw
 * sit cleanly clear to the left of "SATAN'S" (x=241), with F1 arching up and swooping out inside x>=16.
 */
export function buildPlayerWingSvgGeom(opts = {}) {
	const scale = opts.scale ?? 248;
	const ox = opts.ox ?? 328;
	const oy = opts.oy ?? 202;
	const rx = opts.rx ?? -0.08;
	const ry = opts.ry ?? 0.12;
	const rz = opts.rz ?? -0.10;

	const s = -1;
	// Exact skeletal landmarks from buildDemonicPlayerWing in src/visuals.js,
	// with P0Root extending cleanly behind the torso/wordmark so neither side shows a cutoff stump.
	const P0Root = [-s * 0.24, -0.02, 0.01];
	const P0 = [0, 0, 0];
	const PshMid = [s * 0.11, -0.02, 0.035];
	const Pelb = [s * 0.22, 0.02, 0.055];
	const PfMid = [s * 0.34, 0.24, 0.01];
	const Pwr = [s * 0.46, 0.42, -0.05];
	const F1 = [Pwr, [s * 0.84, 0.52, -0.12], [s * 1.24, 0.34, -0.24]];
	const F2 = [Pwr, [s * 0.78, 0.22, -0.15], [s * 1.08, -0.06, -0.25]];
	const F3 = [Pwr, [s * 0.64, 0.02, -0.12], [s * 0.82, -0.36, -0.20]];
	const F4 = [Pwr, [s * 0.48, -0.10, -0.08], [s * 0.54, -0.52, -0.13]];
	const F5 = [Pwr, [s * 0.34, -0.16, -0.03], [s * 0.28, -0.52, -0.05]];
	const Pflank = [-s * 0.20, -0.34, 0.02];
	const Thumb = [
		Pwr,
		[Pwr[0] + s * 0.02, Pwr[1] + 0.085, Pwr[2] - 0.035],
		[Pwr[0] - s * 0.035, Pwr[1] + 0.145, Pwr[2] - 0.11],
	];

	const proj = (p) => {
		const r = rotateEulerXYZ(p, rx, ry, rz);
		return [+(ox + r[0] * scale).toFixed(1), +(oy - r[1] * scale).toFixed(1)];
	};

	const bonePoly = (pts3, r0, r1, n = 10) => {
		const pts2 = sampleSpline(pts3, n).map(proj);
		const left = [];
		const right = [];
		for (let i = 0; i <= n; i++) {
			const t = i / n;
			const r = (r0 + (r1 - r0) * t) * scale;
			const prev = pts2[Math.max(0, i - 1)];
			const next = pts2[Math.min(n, i + 1)];
			const dx = next[0] - prev[0];
			const dy = next[1] - prev[1];
			const len = Math.hypot(dx, dy) || 1;
			const nx = -dy / len;
			const ny = dx / len;
			left.push([+(pts2[i][0] + nx * r).toFixed(1), +(pts2[i][1] + ny * r).toFixed(1)]);
			right.push([+(pts2[i][0] - nx * r).toFixed(1), +(pts2[i][1] - ny * r).toFixed(1)]);
		}
		return "M" + [...left, ...right.reverse()].map(fmt).join(" L") + " Z";
	};

	const boneRidge = (pts3, r0, r1, sideSign = 1, n = 10) => {
		const pts2 = sampleSpline(pts3, n).map(proj);
		const out = [];
		for (let i = 0; i <= n; i++) {
			const t = i / n;
			const r = (r0 + (r1 - r0) * t) * scale * 0.42 * sideSign;
			const prev = pts2[Math.max(0, i - 1)];
			const next = pts2[Math.min(n, i + 1)];
			const dx = next[0] - prev[0];
			const dy = next[1] - prev[1];
			const len = Math.hypot(dx, dy) || 1;
			const nx = -dy / len;
			const ny = dx / len;
			out.push([+(pts2[i][0] + nx * r).toFixed(1), +(pts2[i][1] + ny * r).toFixed(1)]);
		}
		return "M" + out.map(fmt).join(" L");
	};

	const tipSpike = (pts3) => {
		const s8 = sampleSpline(pts3, 8);
		const prev = s8[s8.length - 2];
		const end = s8[s8.length - 1];
		const d = vNorm(vSub(end, prev));
		const base = proj([end[0] - d[0] * 0.005, end[1] - d[1] * 0.005, end[2] - d[2] * 0.005]);
		const tip = proj([end[0] + d[0] * 0.056, end[1] + d[1] * 0.056, end[2] + d[2] * 0.056]);
		const dx = tip[0] - base[0];
		const dy = tip[1] - base[1];
		const len = Math.hypot(dx, dy) || 1;
		const nx = -dy / len;
		const ny = dx / len;
		const hw = 0.008 * scale;
		const b1 = [+(base[0] + nx * hw).toFixed(1), +(base[1] + ny * hw).toFixed(1)];
		const b2 = [+(base[0] - nx * hw).toFixed(1), +(base[1] - ny * hw).toFixed(1)];
		return `M${fmt(b1)} L${fmt(tip)} L${fmt(b2)} Z`;
	};

	const webBay = (ptsA, ptsB, arch) => {
		const edgeA = sampleSpline(ptsA, 8).map(proj);
		const edgeB = sampleSpline(ptsB, 8).map(proj).reverse();
		const apex = ptsA[0];
		const pA1 = catmullRomPoint(ptsA, 1);
		const pB1 = catmullRomPoint(ptsB, 1);
		const scallop = [];
		for (let iu = 1; iu < 10; iu++) {
			const u = iu / 10;
			const pull = Math.sin(u * Math.PI) * arch;
			const lx = pA1[0] + (pB1[0] - pA1[0]) * u;
			const ly = pA1[1] + (pB1[1] - pA1[1]) * u;
			const lz = pA1[2] + (pB1[2] - pA1[2]) * u;
			scallop.push(proj([
				lx + (apex[0] - lx) * pull,
				ly + (apex[1] - ly) * pull,
				lz + (apex[2] - lz) * pull,
			]));
		}
		return "M" + [...edgeA, ...scallop, ...edgeB].map(fmt).join(" L") + " Z";
	};

	// Inner flank membrane bay: follows forearm -> humerus -> tucked shoulder root -> torso flank,
	// with a graceful concave bat-wing scallop curving from F5 tip back up to the tucked torso flank.
	const innerFlankBay = () => {
		const armTop = sampleSpline([Pwr, PfMid, Pelb, PshMid, P0, P0Root], 10).map(proj);
		const f5Back = sampleSpline(F5, 8).map(proj).reverse();
		const pF5End = F5[2];
		const pullTarget = Pelb;
		const scallop = [];
		for (let iu = 1; iu < 10; iu++) {
			const u = iu / 10;
			const pull = Math.sin(u * Math.PI) * 0.34;
			const lx = Pflank[0] + (pF5End[0] - Pflank[0]) * u;
			const ly = Pflank[1] + (pF5End[1] - Pflank[1]) * u;
			const lz = Pflank[2] + (pF5End[2] - Pflank[2]) * u;
			scallop.push(proj([
				lx + (pullTarget[0] - lx) * pull,
				ly + (pullTarget[1] - ly) * pull,
				lz + (pullTarget[2] - lz) * pull,
			]));
		}
		return "M" + [...armTop, proj(Pflank), ...scallop, ...f5Back].map(fmt).join(" L") + " Z";
	};

	const bayCamber = (ptsA, ptsB, arch) => {
		const apex = ptsA[0];
		const pts = [];
		for (let iv = 2; iv <= 8; iv++) {
			const v = iv / 10;
			const pA = catmullRomPoint(ptsA, v);
			const pB = catmullRomPoint(ptsB, v);
			const pull = Math.pow(v, 1.55) * arch * 0.85;
			const lx = (pA[0] + pB[0]) * 0.5;
			const ly = (pA[1] + pB[1]) * 0.5;
			const lz = (pA[2] + pB[2]) * 0.5;
			pts.push(proj([
				lx + (apex[0] - lx) * pull,
				ly + (apex[1] - ly) * pull,
				lz + (apex[2] - lz) * pull,
			]));
		}
		return "M" + pts.map(fmt).join(" L");
	};

	const shoulder = proj(P0Root);
	const elbow = proj(Pelb);
	const wrist = proj(Pwr);
	const thumbTip = proj(Thumb[2]);
	const f1Tip = proj(F1[2]);

	return {
		shoulder,
		elbow,
		wrist,
		thumbTip,
		f1Tip,
		rElbow: +(0.028 * scale).toFixed(1),
		rWrist: +(0.030 * scale).toFixed(1),
		bays: {
			inner: innerFlankBay(),
			b1: webBay(F1, F2, 0.26),
			b2: webBay(F2, F3, 0.33),
			b3: webBay(F3, F4, 0.35),
			b4: webBay(F4, F5, 0.36),
		},
		cambers: {
			inner: bayCamber([Pelb, P0, P0Root], [Pelb, F5[1], F5[2]], 0.22),
			b1: bayCamber(F1, F2, 0.26),
			b2: bayCamber(F2, F3, 0.33),
			b3: bayCamber(F3, F4, 0.35),
			b4: bayCamber(F4, F5, 0.36),
		},
		bones: {
			humerus: bonePoly([P0Root, P0, PshMid, Pelb], 0.034, 0.025, 10),
			forearm: bonePoly([Pelb, PfMid, Pwr], 0.026, 0.022, 8),
			thumb: bonePoly(Thumb, 0.017, 0.002, 8),
			f1: bonePoly(F1, 0.020, 0.005, 10),
			f2: bonePoly(F2, 0.017, 0.0045, 10),
			f3: bonePoly(F3, 0.015, 0.0042, 10),
			f4: bonePoly(F4, 0.013, 0.004, 8),
			f5: bonePoly(F5, 0.011, 0.0038, 8),
		},
		highlights: {
			arm: boneRidge([P0Root, P0, PshMid, Pelb, PfMid, Pwr], 0.028, 0.022, 1, 12),
			f1: boneRidge(F1, 0.018, 0.005, 1, 10),
			f2: boneRidge(F2, 0.015, 0.004, 1, 8),
			thumb: boneRidge(Thumb, 0.014, 0.002, -1, 6),
		},
		spikes: [tipSpike(F1), tipSpike(F2), tipSpike(F3), tipSpike(F4)],
	};
}

export const PLAYER_WING_GEOM = buildPlayerWingSvgGeom();
