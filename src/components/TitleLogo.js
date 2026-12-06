import * as import_jsx_runtime from "react/jsx-runtime";
import { SATANS_ANGEL_GLYPHS } from "./titleGlyphs.js";

// Maximized two-line gothic blackletter crest ("SATAN'S" over "ANGEL") with authentic uploaded
// glyph proportions, scaled to fill the viewport cleanly while leaving room for menu controls.
var VIEW_W = 1220;
var VIEW_H = 340;
var GLYPH_SCALE = 1.32;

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
		items.push({ key: `${text}-${ch}-${i}`, ch, x, y: yOff, d: g.d });
		x += g.w + 4;
	}
	return { items, width: x };
}

var LINE_TOP = layoutLine("SATAN'S");
var LINE_BOT = layoutLine("ANGEL");
var TOP_X = Math.round((VIEW_W - LINE_TOP.width * GLYPH_SCALE) / 2);
var TOP_Y = 16;
var BOT_X = Math.round((VIEW_W - LINE_BOT.width * GLYPH_SCALE) / 2);
var BOT_Y = 176;

/**
 * Renders the player's sculpted obsidian bat wing (matching buildDemonicPlayerWing in visuals.js):
 * curved dark wing-arm + elbow + raised wrist knuckle, hooked obsidian thumb claw,
 * 5 radiating arched finger spars, and deeply scalloped matte-black leathery membrane panels.
 */
function renderPlayerBatWing(side) {
	const isRight = side > 0;
	// Left wing coordinates in 1220x340 SVG space (shoulder at 260,206; wrist at 142,92).
	// Right wing mirrors cleanly across x=610: x' = 1220 - x.
	const wingInner = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
		children: [
			// Inner flank membrane panel (wrist -> inner finger -> flank -> shoulder)
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: "M260,206 Q244,254 222,286 Q208,266 200,276 Q172,222 142,92 Q204,132 260,206 Z",
				fill: "url(#sa-wing-mem)",
				stroke: "#261214",
				strokeWidth: "1.7"
			}),
			// Outer articulated finger membrane + 5 radiating bat finger spars (pivoted at wrist 142,92).
			// Right wing sits inside translate(1220,0) scale(-1,1), which automatically mirrors .sa-wing-tip.
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
				className: "sa-wing-tip",
				children: [
					// Scalloped matte-black leathery membrane spanning all 5 arched bat fingers
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: [
							"M142,92",
							"Q78,28 12,16",
							"Q46,78 28,136",
							"Q66,144 56,204",
							"Q92,196 96,254",
							"Q130,232 144,284",
							"Q174,254 200,276",
							"Q178,196 142,92 Z"
						].join(" "),
						fill: "url(#sa-wing-mem)",
						stroke: "#2c1316",
						strokeWidth: "1.9",
						strokeLinejoin: "round"
					}),
					// Subtle translucent crimson-charcoal interior vein sheen
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: "M142,92 Q86,62 40,104 M142,92 Q98,118 68,176 M142,92 Q118,158 106,232 M142,92 Q140,184 146,260",
						stroke: "rgba(130,22,22,0.3)",
						strokeWidth: "3.2",
						strokeLinecap: "round",
						fill: "none"
					}),
					// 5 gracefully arched obsidian bat finger spars radiating from the wrist
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: "M142,92 Q78,28 12,16",
						stroke: "url(#sa-wing-bone)",
						strokeWidth: "8.8",
						strokeLinecap: "round",
						fill: "none"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: "M142,92 Q76,72 28,136",
						stroke: "url(#sa-wing-bone)",
						strokeWidth: "6.4",
						strokeLinecap: "round",
						fill: "none"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: "M142,92 Q90,130 56,204",
						stroke: "url(#sa-wing-bone)",
						strokeWidth: "5.5",
						strokeLinecap: "round",
						fill: "none"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: "M142,92 Q114,168 96,254",
						stroke: "url(#sa-wing-bone)",
						strokeWidth: "4.8",
						strokeLinecap: "round",
						fill: "none"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: "M142,92 Q142,190 144,284",
						stroke: "url(#sa-wing-bone)",
						strokeWidth: "4.2",
						strokeLinecap: "round",
						fill: "none"
					}),
					// Crisp subtle rim highlight along leading wing spar
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: "M139,88 Q78,25 18,15",
						stroke: "rgba(255,235,230,0.35)",
						strokeWidth: "1.6",
						strokeLinecap: "round",
						fill: "none"
					})
				]
			}),
			// Muscular curved wing humerus + forearm (shoulder 260,206 -> elbow 204,188 -> wrist 142,92)
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: "M260,206 Q226,206 204,188 Q174,152 142,92",
				stroke: "url(#sa-wing-bone)",
				strokeWidth: "13.5",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				fill: "none"
			}),
			// Subtle crimson-bone edge glint along the upper wing arm
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: "M257,201 Q226,200 206,184 Q177,148 145,89",
				stroke: "rgba(220,40,36,0.48)",
				strokeWidth: "2.0",
				strokeLinecap: "round",
				fill: "none"
			}),
			// Wing elbow & wrist bone knuckles
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "204", cy: "188", r: "7.5", fill: "#18151b", stroke: "#5a1c1c", strokeWidth: "1.4" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "142", cy: "92", r: "9.2", fill: "#161319", stroke: "#7a2020", strokeWidth: "1.6" }),
			// Sharp curved obsidian bat thumb claw at the wing wrist
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: "M148,84 Q142,46 122,26 Q138,54 135,88 Z",
				fill: "#0b090d",
				stroke: "#b8201c",
				strokeWidth: "1.5",
				strokeLinejoin: "round"
			})
		]
	});

	if (!isRight) {
		return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", {
			className: "sa-wing-l",
			filter: "url(#sa-wing-shadow)",
			children: wingInner
		});
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", {
		className: "sa-wing-r",
		filter: "url(#sa-wing-shadow)",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", {
			transform: `translate(${VIEW_W},0) scale(-1,1)`,
			children: wingInner
		})
	});
}

function renderWordmarkPaths(props) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", {
				transform: `translate(${TOP_X}, ${TOP_Y}) scale(${GLYPH_SCALE})`,
				children: LINE_TOP.items.map((it) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
					d: it.d,
					transform: `translate(${it.x}, ${it.y})`,
					fillRule: "evenodd",
					...props
				}, it.key))
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", {
				transform: `translate(${BOT_X}, ${BOT_Y}) scale(${GLYPH_SCALE})`,
				children: LINE_BOT.items.map((it) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
					d: it.d,
					transform: `translate(${it.x}, ${it.y})`,
					fillRule: "evenodd",
					...props
				}, it.key))
			})
		]
	});
}

var TitleLogo = () => {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex flex-col items-center select-none pointer-events-none w-full",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "sr-only",
				children: "Satan's Angel"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", {
				viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
				fill: "none",
				xmlns: "http://www.w3.org/2000/svg",
				role: "img",
				"aria-label": "Satan's Angel",
				className: "sa-title-svg",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("defs", {
						children: [
							// Slight glowing white halo outside the thin red outline
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("filter", {
								id: "sa-white-glow",
								x: "-10%",
								y: "-16%",
								width: "120%",
								height: "132%",
								colorInterpolationFilters: "sRGB",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feMorphology", {
										in: "SourceAlpha",
										operator: "dilate",
										radius: "2.8",
										result: "dilated"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feGaussianBlur", {
										in: "dilated",
										stdDeviation: "4.4",
										result: "softBlur"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feFlood", {
										floodColor: "#ffffff",
										floodOpacity: "0.78",
										result: "whiteSoft"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feComposite", {
										in: "whiteSoft",
										in2: "softBlur",
										operator: "in",
										result: "outerHalo"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feGaussianBlur", {
										in: "dilated",
										stdDeviation: "1.6",
										result: "tightBlur"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feFlood", {
										floodColor: "#ffffff",
										floodOpacity: "0.56",
										result: "whiteTight"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feComposite", {
										in: "whiteTight",
										in2: "tightBlur",
										operator: "in",
										result: "innerHalo"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("feMerge", {
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feMergeNode", { in: "outerHalo" }),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feMergeNode", { in: "innerHalo" })
										]
									})
								]
							}),
							// Subtle drop-shadow + faint white backlit edge for the animated black bat wings
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("filter", {
								id: "sa-wing-shadow",
								x: "-20%",
								y: "-20%",
								width: "140%",
								height: "145%",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feDropShadow", {
										dx: "0",
										dy: "6",
										stdDeviation: "7",
										floodColor: "#000000",
										floodOpacity: "0.92"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feDropShadow", {
										dx: "0",
										dy: "0",
										stdDeviation: "3.5",
										floodColor: "#ffffff",
										floodOpacity: "0.24"
									})
								]
							}),
							// Matte-black leathery membrane gradient matching the player's demonic wings
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("linearGradient", {
								id: "sa-wing-mem",
								x1: "0%",
								y1: "0%",
								x2: "100%",
								y2: "100%",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "0%", stopColor: "#141218" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "55%", stopColor: "#09080c" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "100%", stopColor: "#1a0b0d" })
								]
							}),
							// Obsidian bone spar gradient
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("linearGradient", {
								id: "sa-wing-bone",
								x1: "0%",
								y1: "0%",
								x2: "100%",
								y2: "100%",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "0%", stopColor: "#26232c" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "50%", stopColor: "#110f14" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "100%", stopColor: "#060507" })
								]
							})
						]
					}),
					// Left & Right animated player bat wings flanking "SATAN'S ANGEL"
					renderPlayerBatWing(-1),
					renderPlayerBatWing(1),
					// Layer 1: Slight glowing white halo outside the thin red outline
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", {
						className: "sa-title-glow",
						filter: "url(#sa-white-glow)",
						children: renderWordmarkPaths({ fill: "#000000", stroke: "none" })
					}),
					// Layer 2: Thin crisp red outline hugging every blackletter stroke and filigree
					renderWordmarkPaths({
						fill: "#000000",
						stroke: "#e01b17",
						strokeWidth: "2.4",
						strokeLinejoin: "round",
						strokeLinecap: "round",
						paintOrder: "stroke fill"
					}),
					// Layer 3: Pure solid black fill on top so the inner letterforms remain solid black
					renderWordmarkPaths({
						fill: "#000000",
						stroke: "none"
					})
				]
			})
		]
	});
};

export { TitleLogo };
