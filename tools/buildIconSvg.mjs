// Generates the square game/file icon SVG containing ONLY the exact title screen's
// "SATAN'S ANGEL" blackletter Name and player-character obsidian bat Wings on a
// 100% transparent background, sized so it reads crisply in Steam (16px-256px) and Windows Explorer.
import { SATANS_ANGEL_GLYPHS } from "../src/components/titleGlyphs.js";
import { buildPlayerWingSvgGeom } from "../src/components/playerWingGeom.js";

function layoutLine(text) {
	const items = [];
	let x = 0;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (ch === " ") {
			x += 48;
			continue;
		}
		const g = SATANS_ANGEL_GLYPHS[ch];
		if (!g) continue;
		const prev = i > 0 ? text[i - 1] : "";
		let kern = 0;
		if (prev === "T" && ch === "A") kern = -12;
		else if (prev === "A" && ch === "T") kern = -8;
		else if (ch === "'") kern = -4;
		else if (prev === "'") kern = -4;
		else if (prev === "N" && ch === "G") kern = -6;
		else if (prev === "L" || prev === "E") kern = 2;
		x += kern;
		const yOff = ch === "'" ? 6 : 0;
		items.push({ ch, x, y: yOff, d: g.d });
		x += g.w + 4;
	}
	return { items, width: x };
}

function renderWingMarkup(g) {
	return `<g>
		<path d="${g.bays.inner}" fill="url(#ic-mem-in)" stroke="#232532" stroke-width="2.6" stroke-linejoin="round"/>
		<path d="${g.bays.b1}" fill="url(#ic-mem)" stroke="#272938" stroke-width="2.8" stroke-linejoin="round"/>
		<path d="${g.bays.b2}" fill="url(#ic-mem)" stroke="#272938" stroke-width="2.8" stroke-linejoin="round"/>
		<path d="${g.bays.b3}" fill="url(#ic-mem)" stroke="#272938" stroke-width="2.8" stroke-linejoin="round"/>
		<path d="${g.bays.b4}" fill="url(#ic-mem)" stroke="#272938" stroke-width="2.8" stroke-linejoin="round"/>
		<path d="${g.cambers.b1}" stroke="rgba(182,192,220,0.09)" stroke-width="9" stroke-linecap="round" fill="none"/>
		<path d="${g.cambers.b2}" stroke="rgba(182,192,220,0.09)" stroke-width="9" stroke-linecap="round" fill="none"/>
		<path d="${g.cambers.b3}" stroke="rgba(182,192,220,0.09)" stroke-width="9" stroke-linecap="round" fill="none"/>
		<path d="${g.cambers.b4}" stroke="rgba(182,192,220,0.09)" stroke-width="9" stroke-linecap="round" fill="none"/>
		<path d="${g.bones.f5}" fill="url(#ic-bone)" stroke="#313344" stroke-width="1.3" stroke-linejoin="round"/>
		<path d="${g.bones.f4}" fill="url(#ic-bone)" stroke="#313344" stroke-width="1.3" stroke-linejoin="round"/>
		<path d="${g.bones.f3}" fill="url(#ic-bone)" stroke="#313344" stroke-width="1.3" stroke-linejoin="round"/>
		<path d="${g.bones.f2}" fill="url(#ic-bone)" stroke="#313344" stroke-width="1.3" stroke-linejoin="round"/>
		<path d="${g.bones.f1}" fill="url(#ic-bone)" stroke="#313344" stroke-width="1.3" stroke-linejoin="round"/>
		<path d="${g.highlights.f1}" stroke="rgba(216,224,244,0.38)" stroke-width="2.6" stroke-linecap="round" fill="none"/>
		<path d="${g.highlights.f2}" stroke="rgba(200,208,230,0.28)" stroke-width="2.0" stroke-linecap="round" fill="none"/>
		${g.spikes.map((d) => `<path d="${d}" fill="#050507" stroke="#666d85" stroke-width="1.5" stroke-linejoin="round"/>`).join("")}
		<path d="${g.bones.humerus}" fill="url(#ic-bone)" stroke="#323446" stroke-width="1.4" stroke-linejoin="round"/>
		<path d="${g.bones.forearm}" fill="url(#ic-bone)" stroke="#323446" stroke-width="1.4" stroke-linejoin="round"/>
		<path d="${g.highlights.arm}" stroke="rgba(218,226,246,0.34)" stroke-width="3.2" stroke-linecap="round" fill="none"/>
		<circle cx="${g.elbow[0]}" cy="${g.elbow[1]}" r="${g.rElbow}" fill="url(#ic-joint)" stroke="#383b4e" stroke-width="1.8"/>
		<circle cx="${g.wrist[0]}" cy="${g.wrist[1]}" r="${g.rWrist}" fill="url(#ic-joint)" stroke="#40445a" stroke-width="2.0"/>
		<path d="${g.bones.thumb}" fill="#050507" stroke="#6a718a" stroke-width="1.8" stroke-linejoin="round"/>
		<path d="${g.highlights.thumb}" stroke="rgba(228,236,252,0.46)" stroke-width="1.7" stroke-linecap="round" fill="none"/>
	</g>`;
}

/**
 * Build the 1024x1024 transparent SVG icon using ONLY the title screen's exact Name & Wings.
 * Variant "balanced" spreads the exact player wings behind the two-line name so the emblem fills
 * ~96% x 72% of the square canvas for strong readability in Steam's 16px-256px icon slots.
 */
export function buildIconSvg(size = 1024) {
	const W = 1024;
	const H = 1024;
	const lineTop = layoutLine("SATAN'S");
	const lineBot = layoutLine("ANGEL");

	// Bold two-line wordmark centered in the square canvas so both obsidian bat wings
	// arch high and sweep proudly outside "SATAN'S ANGEL", filling ~72% of the square height
	// for unmistakable legibility even at 16px-24px in Steam's library sidebar.
	const glyphScaleX = 1.14;
	const glyphScaleY = 1.28;
	const topX = Math.round((W - lineTop.width * glyphScaleX) / 2);
	const topY = 292;
	const botX = Math.round((W - lineBot.width * glyphScaleX) / 2);
	const botY = 502;

	// Exact player character obsidian bat wings arched proudly upward behind "SATAN'S ANGEL",
	// filling ~94% width x ~72% height of the 1024x1024 square with ZERO clipping and clean center seam.
	const g = buildPlayerWingSvgGeom({
		scale: 405,
		ox: 446,
		oy: 642,
		rx: -0.06,
		ry: 0.14,
		rz: -0.50,
	});

	const wingL = renderWingMarkup(g);
	const wordPaths = (attrs) =>
		`<g transform="translate(${topX},${topY}) scale(${glyphScaleX},${glyphScaleY})">${lineTop.items.map((it) => `<path d="${it.d}" transform="translate(${it.x},${it.y})" fill-rule="evenodd" ${attrs}/>`).join("")}</g>` +
		`<g transform="translate(${botX},${botY}) scale(${glyphScaleX},${glyphScaleY})">${lineBot.items.map((it) => `<path d="${it.d}" transform="translate(${it.x},${it.y})" fill-rule="evenodd" ${attrs}/>`).join("")}</g>`;

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${W} ${H}" fill="none">
	<defs>
		<clipPath id="ic-half"><path d="M0,0 H512 V1024 H0 Z"/></clipPath>
		<filter id="ic-white-glow" x="-14%" y="-20%" width="128%" height="140%" color-interpolation-filters="sRGB">
			<feMorphology in="SourceAlpha" operator="dilate" radius="4.6" result="dilated"/>
			<feGaussianBlur in="dilated" stdDeviation="7.5" result="softBlur"/>
			<feFlood flood-color="#ffffff" flood-opacity="0.90" result="whiteSoft"/>
			<feComposite in="whiteSoft" in2="softBlur" operator="in" result="outerHalo"/>
			<feGaussianBlur in="dilated" stdDeviation="2.6" result="tightBlur"/>
			<feFlood flood-color="#ffffff" flood-opacity="0.76" result="whiteTight"/>
			<feComposite in="whiteTight" in2="tightBlur" operator="in" result="innerHalo"/>
			<feMerge>
				<feMergeNode in="outerHalo"/>
				<feMergeNode in="innerHalo"/>
			</feMerge>
		</filter>
		<filter id="ic-wing-rim" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
			<feDropShadow dx="0" dy="0" stdDeviation="7.5" flood-color="#e4ecff" flood-opacity="0.58"/>
			<feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#000000" flood-opacity="0.86"/>
		</filter>
		<linearGradient id="ic-mem" x1="12%" y1="4%" x2="88%" y2="96%">
			<stop offset="0%" stop-color="#252836"/>
			<stop offset="52%" stop-color="#100f17"/>
			<stop offset="100%" stop-color="#07070c"/>
		</linearGradient>
		<linearGradient id="ic-mem-in" x1="15%" y1="0%" x2="85%" y2="100%">
			<stop offset="0%" stop-color="#1b1d28"/>
			<stop offset="58%" stop-color="#0b0b11"/>
			<stop offset="100%" stop-color="#050508"/>
		</linearGradient>
		<linearGradient id="ic-bone" x1="0%" y1="0%" x2="100%" y2="100%">
			<stop offset="0%" stop-color="#404356"/>
			<stop offset="48%" stop-color="#1b1a24"/>
			<stop offset="100%" stop-color="#09090e"/>
		</linearGradient>
		<radialGradient id="ic-joint" cx="38%" cy="32%" r="65%">
			<stop offset="0%" stop-color="#4a4e62"/>
			<stop offset="55%" stop-color="#191822"/>
			<stop offset="100%" stop-color="#09090d"/>
		</radialGradient>
	</defs>
	<g filter="url(#ic-wing-rim)">
		<g clip-path="url(#ic-half)">${wingL}</g>
		<g transform="translate(${W},0) scale(-1,1)" clip-path="url(#ic-half)">${wingL}</g>
	</g>
	<g filter="url(#ic-white-glow)">${wordPaths('fill="#000000" stroke="none"')}</g>
	<g>${wordPaths('fill="#000000" stroke="#e01b17" stroke-width="5.6" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill"')}</g>
	<g>${wordPaths('fill="#000000" stroke="none"')}</g>
</svg>`;
}
