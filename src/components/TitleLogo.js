import * as import_jsx_runtime from "react/jsx-runtime";
import { SATANS_ANGEL_GLYPHS } from "./titleGlyphs.js";
import { PLAYER_WING_GEOM, WING_VIEW_W, WING_VIEW_H } from "./playerWingGeom.js";

// Maximized two-line gothic blackletter crest ("SATAN'S" over "ANGEL") with authentic uploaded
// glyph proportions, scaled to fill the viewport cleanly while leaving room for menu controls.
var VIEW_W = WING_VIEW_W;
var VIEW_H = WING_VIEW_H;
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
 * Renders the player character's sculpted obsidian-black demonic bat wings
 * (exact 3D-to-2D projection of buildDemonicPlayerWing in src/visuals.js):
 * muscular curved humerus & forearm, 3D obsidian elbow & wrist bone knuckles,
 * hooked glossy jet-black thumb claw, 5 arched tapered bat fingers with 4 sharp
 * obsidian tip spikes, and 5 individually scalloped matte-black cambered membrane bays.
 */
function renderPlayerBatWing(side) {
	const isRight = side > 0;
	const g = PLAYER_WING_GEOM;
	const wingInner = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
		children: [
			// Inner flank membrane bay (humerus/forearm -> inner finger -> concave flank scallop -> shoulder root)
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: g.bays.inner,
				fill: "url(#sa-wing-mem-in)",
				stroke: "#20202a",
				strokeWidth: "1.5",
				strokeLinejoin: "round"
			}),
			// Outer articulated finger bays, tapered finger bones, and 4 sharp obsidian tip spikes
			// (pivoted at wrist knuckle; right wing mirrors cleanly inside translate(VIEW_W,0) scale(-1,1)).
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
				className: "sa-wing-tip",
				children: [
					// 4 individually scalloped matte-black membrane bays spanning F1..F5
					...[g.bays.b1, g.bays.b2, g.bays.b3, g.bays.b4].map((d, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d,
						fill: "url(#sa-wing-mem)",
						stroke: "#232430",
						strokeWidth: "1.6",
						strokeLinejoin: "round"
					}, `bay-${i}`)),
					// Soft cool-slate 3D membrane camber sheen (pure obsidian leather, zero red veins)
					...[g.cambers.b1, g.cambers.b2, g.cambers.b3, g.cambers.b4].map((d, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d,
						stroke: "rgba(168,176,204,0.06)",
						strokeWidth: "5.5",
						strokeLinecap: "round",
						fill: "none"
					}, `camber-${i}`)),
					// 5 tapered sculpted obsidian-charcoal bat finger bones radiating from wrist
					...[g.bones.f5, g.bones.f4, g.bones.f3, g.bones.f2, g.bones.f1].map((d, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d,
						fill: "url(#sa-wing-bone)",
						stroke: "#272834",
						strokeWidth: "0.7",
						strokeLinejoin: "round"
					}, `finger-${i}`)),
					// Crisp cool-graphite ridge highlights along upper leading fingers
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: g.highlights.f1,
						stroke: "rgba(204,212,232,0.30)",
						strokeWidth: "1.4",
						strokeLinecap: "round",
						fill: "none"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d: g.highlights.f2,
						stroke: "rgba(190,198,218,0.22)",
						strokeWidth: "1.1",
						strokeLinecap: "round",
						fill: "none"
					}),
					// 4 glossy jet-black obsidian tip spikes at the ends of fingers F1..F4
					...g.spikes.map((d, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
						d,
						fill: "#050507",
						stroke: "#54596b",
						strokeWidth: "0.85",
						strokeLinejoin: "round"
					}, `spike-${i}`))
				]
			}),
			// Muscular tapered wing humerus + forearm bones (shoulder -> elbow -> wrist)
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: g.bones.humerus,
				fill: "url(#sa-wing-bone)",
				stroke: "#282936",
				strokeWidth: "0.8",
				strokeLinejoin: "round"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: g.bones.forearm,
				fill: "url(#sa-wing-bone)",
				stroke: "#282936",
				strokeWidth: "0.8",
				strokeLinejoin: "round"
			}),
			// Subtle cool-graphite bone highlight along the upper wing arm
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: g.highlights.arm,
				stroke: "rgba(206,214,234,0.28)",
				strokeWidth: "1.8",
				strokeLinecap: "round",
				fill: "none"
			}),
			// 3D radial-shaded obsidian elbow & wrist bone knuckles
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
				cx: g.elbow[0],
				cy: g.elbow[1],
				r: g.rElbow,
				fill: "url(#sa-wing-joint)",
				stroke: "#2c2d3a",
				strokeWidth: "1.1"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
				cx: g.wrist[0],
				cy: g.wrist[1],
				r: g.rWrist,
				fill: "url(#sa-wing-joint)",
				stroke: "#323444",
				strokeWidth: "1.2"
			}),
			// Hooked glossy jet-black obsidian bat thumb claw curving up & inward from wrist
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: g.bones.thumb,
				fill: "#050507",
				stroke: "#565c70",
				strokeWidth: "1.0",
				strokeLinejoin: "round"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
				d: g.highlights.thumb,
				stroke: "rgba(220,228,246,0.38)",
				strokeWidth: "1.0",
				strokeLinecap: "round",
				fill: "none"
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
							// Subtle drop-shadow + cool moonlight rim separation for the pure obsidian-black player wings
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
										floodOpacity: "0.94"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("feDropShadow", {
										dx: "0",
										dy: "0",
										stdDeviation: "3.2",
										floodColor: "#d8e0f0",
										floodOpacity: "0.22"
									})
								]
							}),
							// Cool matte obsidian-black membrane gradient matching player wingMembrane (0x0d0c11 over cool charcoal)
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("linearGradient", {
								id: "sa-wing-mem",
								x1: "12%",
								y1: "4%",
								x2: "88%",
								y2: "96%",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "0%", stopColor: "#1c1d26" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "52%", stopColor: "#0d0c11" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "100%", stopColor: "#060609" })
								]
							}),
							// Slightly deeper inner flank bay gradient behind the muscular forearm
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("linearGradient", {
								id: "sa-wing-mem-in",
								x1: "15%",
								y1: "0%",
								x2: "85%",
								y2: "100%",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "0%", stopColor: "#15151d" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "58%", stopColor: "#0a090e" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "100%", stopColor: "#050508" })
								]
							}),
							// Sculpted obsidian-charcoal bone gradient matching player wingBone (0x16151c)
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("linearGradient", {
								id: "sa-wing-bone",
								x1: "0%",
								y1: "0%",
								x2: "100%",
								y2: "100%",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "0%", stopColor: "#31323e" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "48%", stopColor: "#16151c" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "100%", stopColor: "#08080c" })
								]
							}),
							// 3D radial-shaded obsidian knuckle gradient for elbow & wrist spheres
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("radialGradient", {
								id: "sa-wing-joint",
								cx: "38%",
								cy: "32%",
								r: "65%",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "0%", stopColor: "#3a3c4a" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "55%", stopColor: "#16151c" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "100%", stopColor: "#08080b" })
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
