import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";
import { Audio } from "three";
// src/components/Hud.tsx
var Hud = (0, import_react.forwardRef)(({ visible, muted, onToggleMute, onTogglePause }, ref) => {
	const damageRef = (0, import_react.useRef)(null);
	const lowHpRef = (0, import_react.useRef)(null);
	const hurtDirRef = (0, import_react.useRef)(null);
	const pickupRef = (0, import_react.useRef)(null);
	const slowMoRef = (0, import_react.useRef)(null);
	const crosshairRef = (0, import_react.useRef)(null);
	const crossTopRef = (0, import_react.useRef)(null);
	const crossBotRef = (0, import_react.useRef)(null);
	const crossLeftRef = (0, import_react.useRef)(null);
	const crossRightRef = (0, import_react.useRef)(null);
	const crossDotRef = (0, import_react.useRef)(null);
	const hitmarkerRef = (0, import_react.useRef)(null);
	const msgRef = (0, import_react.useRef)(null);
	const chamberRef = (0, import_react.useRef)(null);
	const killsRef = (0, import_react.useRef)(null);
	const levelKillsRef = (0, import_react.useRef)(null);
	const bossRef = (0, import_react.useRef)(null);
	const bossFillRef = (0, import_react.useRef)(null);
	const mapRef = (0, import_react.useRef)(null);
	const hpValRef = (0, import_react.useRef)(null);
	const harpoonValRef = (0, import_react.useRef)(null);
	const harpoonFillRef = (0, import_react.useRef)(null);
	const ammoValRef = (0, import_react.useRef)(null);
	const wingFillRef = (0, import_react.useRef)(null);
	const wingValRef = (0, import_react.useRef)(null);
	const wingLabelRef = (0, import_react.useRef)(null);
	const wingIconRef = (0, import_react.useRef)(null);
	const keyIconRef = (0, import_react.useRef)(null);
	const stateRef = (0, import_react.useRef)({
		hurtT: 0,
		hurtRel: 0,
		pickT: 0,
		msgT: 0,
		hitT: 0,
		hitCrit: false,
		lastHp: -1,
		lastShells: -1,
		lastHarpoonKey: "",
		lastKills: -1,
		lastTotal: -1,
		lastChamber: "",
		lastHarpoonLock: false,
		lastWingPct: -1,
		lastWingState: ""
	});
	const flashMessage = (text, duration = 3.5) => {
		const st = stateRef.current;
		st.msgT = duration;
		if (msgRef.current) {
			msgRef.current.textContent = text;
			msgRef.current.style.opacity = "1";
		}
	};
	// Line-drawn minimap: only shows places the player has already been (north up is rotated so "up" is where you look).
	const drawMinimap = (world) => {
		const cv = mapRef.current;
		if (!cv) return;
		const ctx = cv.getContext("2d");
		// fullscreen map (Back button): the canvas fills the window, no background, shows a wider area
		const big = stateRef.current.bigMap;
		if (big) {
			const bw = Math.round(window.innerWidth), bh = Math.round(window.innerHeight);
			if (cv.width !== bw || cv.height !== bh) {
				cv.width = bw;
				cv.height = bh;
			}
		} else if (cv.width !== 176 || cv.height !== 176) {
			cv.width = 176;
			cv.height = 176;
		}
		const W = cv.width, H = cv.height;
		const lvl = world.level;
		const ex = world.explored;
		const cell = lvl.cell;
		const span = big ? 60 : 34;
		const px = Math.min(W, H) / span;
		const p = world.player;
		const pcx = p.x / cell;
		const pcz = p.z / cell;
		ctx.clearRect(0, 0, W, H);
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, W, H);
		ctx.clip();
		ctx.translate(W / 2, H / 2);
		ctx.rotate(-Math.PI / 2 - Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw)));
		ctx.lineWidth = big ? 2.2 : 1.4;
		ctx.lineCap = "round";
		const r0 = Math.ceil(Math.hypot(W, H) / 2 / px) + 1;
		const cx0 = Math.floor(pcx);
		const cz0 = Math.floor(pcz);
		const seg = (x1, z1, x2, z2) => {
			ctx.moveTo((x1 - pcx) * px, (z1 - pcz) * px);
			ctx.lineTo((x2 - pcx) * px, (z2 - pcz) * px);
		};
		const solid = (x, z) => lvl.isSolid(x, z);
		ctx.strokeStyle = "#d9bc8c";
		ctx.beginPath();
		for (let z = cz0 - r0; z <= cz0 + r0; z++) for (let x = cx0 - r0; x <= cx0 + r0; x++) {
			if (!lvl.inBounds(x, z) || !ex[lvl.idx(x, z)] || solid(x, z)) continue;
			if (solid(x, z - 1)) seg(x, z, x + 1, z);
			if (solid(x, z + 1)) seg(x, z + 1, x + 1, z + 1);
			if (solid(x - 1, z)) seg(x, z, x, z + 1);
			if (solid(x + 1, z)) seg(x + 1, z, x + 1, z + 1);
		}
		ctx.stroke();
		// faint outline of the explored area in open spaces
		ctx.strokeStyle = "rgba(217,188,140,0.28)";
		ctx.beginPath();
		const seen = (x, z) => lvl.inBounds(x, z) && ex[lvl.idx(x, z)] === 1;
		for (let z = cz0 - r0; z <= cz0 + r0; z++) for (let x = cx0 - r0; x <= cx0 + r0; x++) {
			if (!seen(x, z) || solid(x, z)) continue;
			if (!seen(x, z - 1) && !solid(x, z - 1)) seg(x, z, x + 1, z);
			if (!seen(x, z + 1) && !solid(x, z + 1)) seg(x, z + 1, x + 1, z + 1);
			if (!seen(x - 1, z) && !solid(x - 1, z)) seg(x, z, x, z + 1);
			if (!seen(x + 1, z) && !solid(x + 1, z)) seg(x + 1, z, x + 1, z + 1);
		}
		ctx.stroke();
		// pits / chasm edges
		ctx.strokeStyle = "#9e3a2c";
		ctx.beginPath();
		for (let z = cz0 - r0; z <= cz0 + r0; z++) for (let x = cx0 - r0; x <= cx0 + r0; x++) {
			if (!lvl.inBounds(x, z) || !ex[lvl.idx(x, z)] || solid(x, z) || !lvl.isPit(x, z)) continue;
			if (!lvl.isPit(x, z - 1) && !solid(x, z - 1)) seg(x, z, x + 1, z);
			if (!lvl.isPit(x, z + 1) && !solid(x, z + 1)) seg(x, z + 1, x + 1, z + 1);
			if (!lvl.isPit(x - 1, z) && !solid(x - 1, z)) seg(x, z, x, z + 1);
			if (!lvl.isPit(x + 1, z) && !solid(x + 1, z)) seg(x + 1, z, x + 1, z + 1);
		}
		ctx.stroke();
		// level exit doors, once seen: red while locked, green once the key is collected (or unlocked)
		ctx.lineWidth = Math.max(4, px * .6);
		for (const g of lvl.gates || []) {
			if (!g.seen) continue;
			const unlocked = !!(g.unlocked || (g.level === world.levelIndex && p.hasKey));
			ctx.strokeStyle = unlocked ? "#3dff5a" : "#ff3b30";
			ctx.beginPath();
			const gx = (g.x / cell - pcx) * px, gz = (g.z / cell - pcz) * px;
			const tx = -(g.nz || 0), tz = g.nx || 0;
			const half = px * .75 / (Math.hypot(tx, tz) || 1);
			ctx.moveTo(gx - tx * half, gz - tz * half);
			ctx.lineTo(gx + tx * half, gz + tz * half);
			ctx.stroke();
		}
		// keys, once seen (until picked up): a small gold key
		ctx.strokeStyle = "#ffd23a";
		ctx.fillStyle = "#ffd23a";
		ctx.lineWidth = 2;
		const ks = Math.max(1, px / 5);
		for (const it of world.pickups || []) {
			if (it.kind !== "key" || it.taken || !it.seen) continue;
			const kx = (it.x / cell - pcx) * px, kz = (it.z / cell - pcz) * px;
			ctx.save();
			ctx.translate(kx, kz);
			ctx.scale(ks, ks);
			ctx.lineWidth = 2 / ks;
			ctx.beginPath();
			ctx.arc(0, -3, 2.6, 0, Math.PI * 2);
			ctx.moveTo(0, -.4);
			ctx.lineTo(0, 5);
			ctx.moveTo(0, 2.6);
			ctx.lineTo(2.2, 2.6);
			ctx.moveTo(0, 4.6);
			ctx.lineTo(2.2, 4.6);
			ctx.stroke();
			ctx.restore();
		}
		ctx.restore();
		// you: always in the middle, pointing up
		ctx.fillStyle = "#ff6a4a";
		const ms = big ? 1.8 : 1;
		ctx.beginPath();
		ctx.moveTo(W / 2, H / 2 - 7 * ms);
		ctx.lineTo(W / 2 + 5 * ms, H / 2 + 5 * ms);
		ctx.lineTo(W / 2, H / 2 + 2 * ms);
		ctx.lineTo(W / 2 - 5 * ms, H / 2 + 5 * ms);
		ctx.closePath();
		ctx.fill();
	};
	const syncStaticStats = (world) => {
		drawMinimap(world);
		const st = stateRef.current;
		const p = world.player;
		const hp = Math.max(0, Math.ceil(p.health));
		if (hp !== st.lastHp) {
			st.lastHp = hp;
			if (hpValRef.current) {
				hpValRef.current.textContent = `${hp}`;
				hpValRef.current.classList.toggle("animate-low-blink", hp <= 30 && p.alive);
				hpValRef.current.style.color = hp <= 30 ? "#e3483b" : "#f1d4a4";
			}
		}
		if (p.shells !== st.lastShells) {
			st.lastShells = p.shells;
			if (ammoValRef.current) {
				ammoValRef.current.textContent = `${p.shells}`;
				ammoValRef.current.classList.toggle("animate-low-blink", p.shells <= 3);
				ammoValRef.current.style.color = p.shells <= 3 ? "#e3483b" : "#f1d4a4";
			}
		}
		const h = world.harpoon;
		const cdMax = Math.max(.01, h.cooldownMax);
		const cdRatio = h.cooldown > 0 ? Math.max(0, Math.min(1, 1 - h.cooldown / cdMax)) : 1;
		const harpoonStatus = h.phase === "aiming" ? "AIMING" : h.phase !== "idle" ? "ACTIVE" : h.carry ? "LIMB LOADED" : h.cooldown > 0 ? `${h.cooldown.toFixed(1)}s` : "READY";
		const harpoonKey = `${harpoonStatus}:${Math.round(cdRatio * 100)}`;
		if (harpoonKey !== st.lastHarpoonKey) {
			st.lastHarpoonKey = harpoonKey;
			const hCol = h.phase === "aiming" ? "#f6c343" : h.phase !== "idle" ? "#e6a84c" : h.cooldown > 0 ? "#c97848" : "#d8b473";
			if (harpoonValRef.current) {
				harpoonValRef.current.textContent = harpoonStatus;
				harpoonValRef.current.style.color = hCol;
			}
			if (harpoonFillRef.current) {
				harpoonFillRef.current.style.width = `${(cdRatio * 100).toFixed(1)}%`;
				harpoonFillRef.current.style.backgroundColor = hCol;
				harpoonFillRef.current.style.boxShadow = h.phase === "aiming" ? "0 0 8px rgba(246, 195, 67, 0.7)" : "none";
			}
		}
		if (p.kills !== st.lastKills || world.totalEnemies !== st.lastTotal) {
			st.lastKills = p.kills;
			st.lastTotal = world.totalEnemies;
			if (killsRef.current) killsRef.current.textContent = `${p.kills} / ${world.totalEnemies}`;
		}
		// this level's running tab: slain and still left
		const lvl = world.levelIndex;
		const lvlTotal = world.levelTotals?.[lvl] || 0;
		const lvlKills = Math.min(lvlTotal, world.levelKills?.[lvl] || 0);
		const lvlKey = `${lvl}:${lvlKills}:${lvlTotal}`;
		if (lvlKey !== st.lastLevelKills) {
			st.lastLevelKills = lvlKey;
			if (levelKillsRef.current) levelKillsRef.current.textContent = `${lvlKills} SLAIN · ${lvlTotal - lvlKills} LEFT`;
		}
		// Satan's health bar, shown only while the boss fight is on
		const boss = world.boss;
		const bossOn = !!(boss && boss.alive && boss.state !== "dormant");
		if (bossRef.current) bossRef.current.style.opacity = bossOn ? "1" : "0";
		if (bossOn && bossFillRef.current) bossFillRef.current.style.width = `${(Math.max(0, boss.parts.torso.hp / boss.parts.torso.max) * 100).toFixed(1)}%`;
		const region = world.level.regionAt(p.x, p.z);
		const chamberName = region?.name ? region.name.toUpperCase() : st.lastChamber || "CASTLE DRAWBRIDGE";
		if (chamberName !== st.lastChamber) {
			st.lastChamber = chamberName;
			if (chamberRef.current) chamberRef.current.textContent = chamberName;
		}
	};
	(0, import_react.useImperativeHandle)(ref, () => ({
		bindWorld(world) {
			const bus = world.bus;
			const st = stateRef.current;
			const unsubs = [
				bus.on("world:reset", () => {
					st.hurtT = 0;
					st.pickT = 0;
					st.msgT = 0;
					st.hitT = 0;
					st.lastHp = -1;
					st.lastShells = -1;
					st.lastHarpoonKey = "";
					st.lastKills = -1;
					st.lastLevelKills = "";
					st.lastChamber = "";
					st.lastHarpoonLock = false;
					st.lastWingPct = -1;
					st.lastWingState = "";
					if (damageRef.current) damageRef.current.style.opacity = "0";
					if (hurtDirRef.current) hurtDirRef.current.style.opacity = "0";
					if (pickupRef.current) pickupRef.current.style.opacity = "0";
					if (slowMoRef.current) slowMoRef.current.style.opacity = "0";
					if (hitmarkerRef.current) hitmarkerRef.current.style.opacity = "0";
				}),
				bus.on("hud:message", ({ text, time }) => {
					flashMessage(text, time);
				}),
				bus.on("player:hurt", ({ dmg, rel }) => {
					st.hurtT = Math.min(1, st.hurtT + .35 + dmg * .025);
					st.hurtRel = rel;
				}),
				bus.on("player:hitconfirm", ({ critical }) => {
					st.hitT = critical ? .22 : .14;
					st.hitCrit = !!critical;
					if (hitmarkerRef.current) {
						hitmarkerRef.current.style.color = critical ? "#ff3c28" : "#f2d6a6";
						hitmarkerRef.current.style.opacity = "1";
						hitmarkerRef.current.style.transform = critical ? "translate(-50%, -50%) scale(1.18)" : "translate(-50%, -50%) scale(1)";
					}
				}),
				bus.on("pickup:take", (item) => {
					st.pickT = .45;
					if (pickupRef.current) {
						const color = item.kind === "key" ? "rgba(244, 200, 85, 0.34)" : item.kind === "health" ? "rgba(185, 42, 34, 0.28)" : "rgba(218, 152, 72, 0.24)";
						pickupRef.current.style.background = `radial-gradient(ellipse at center, transparent 52%, ${color} 100%)`;
					}
				})
			];
			return () => {
				for (const off of unsubs) off();
			};
		},
		/** Back button: switch the minimap between the small corner map and a see-through fullscreen map. */
		toggleBigMap(force) {
			const st = stateRef.current;
			st.bigMap = typeof force === "boolean" ? force : !st.bigMap;
			const cv = mapRef.current;
			if (!cv) return;
			if (st.bigMap) Object.assign(cv.style, { top: "0", left: "0", right: "auto", width: "100vw", height: "100vh", background: "transparent", border: "none", filter: "drop-shadow(0 0 2px #000) drop-shadow(0 0 1px #000)", zIndex: "30" });
			else Object.assign(cv.style, { top: "", left: "", right: "", width: "", height: "", background: "rgba(10,8,6,0.5)", border: "1px solid #49372a", filter: "", zIndex: "" });
		},
		reset(world) {
			const st = stateRef.current;
			st.lastHp = -1;
			st.lastShells = -1;
			st.lastHarpoonKey = "";
			st.lastKills = -1;
			st.lastLevelKills = "";
			st.keyShown = null;
			this.toggleBigMap(false);
			syncStaticStats(world);
		},
		flashMessage,
		updateFrame(world, dt, _lastDevice, padConnected = false) {
			const st = stateRef.current;
			const p = world.player;
			syncStaticStats(world);
			// KEY ICON: shows at the bottom of the screen once this level's key is picked up (gone again in the next level)
			if (keyIconRef.current) {
				const has = !!p.hasKey && world.levelIndex !== 3;
				if (has !== st.keyShown) {
					st.keyShown = has;
					const k = keyIconRef.current;
					// Heaven's key is bright gold, hell's skull key is bone, the rest old gold
					k.style.color = world.levelIndex === 5 ? "#e6dcc4" : world.levelIndex === 4 ? "#ffe38a" : "#e8b84e";
					k.style.opacity = has ? "1" : "0";
					k.style.transform = has ? "scale(1)" : "scale(.4)";
				}
			}
			st.hurtT = Math.max(0, st.hurtT - dt * 1.45);
			if (damageRef.current) damageRef.current.style.opacity = (st.hurtT * .72).toFixed(3);
			if (hurtDirRef.current) {
				hurtDirRef.current.style.opacity = Math.min(1, st.hurtT * 1.15).toFixed(3);
				hurtDirRef.current.style.transform = `translate(-50%, -50%) rotate(${-st.hurtRel}rad)`;
			}
			if (lowHpRef.current) {
				if (p.alive && p.health <= 30) {
					const pulse = .55 + .45 * Math.sin(world.time * (5 + (30 - p.health) * .25));
					lowHpRef.current.style.opacity = (pulse * .82).toFixed(3);
				} else lowHpRef.current.style.opacity = "0";
			}
			st.pickT = Math.max(0, st.pickT - dt);
			if (pickupRef.current) pickupRef.current.style.opacity = (st.pickT * 1.8).toFixed(3);
			if (slowMoRef.current) slowMoRef.current.style.opacity = (world.slowMoStrength * .78).toFixed(3);
			if (st.msgT > 0) {
				st.msgT -= dt;
				if (msgRef.current) msgRef.current.style.opacity = Math.min(1, Math.max(0, st.msgT * 1.4)).toFixed(3);
			}
			if (st.hitT > 0) {
				st.hitT = Math.max(0, st.hitT - dt);
				if (hitmarkerRef.current) {
					const norm = st.hitT / (st.hitCrit ? .22 : .14);
					hitmarkerRef.current.style.opacity = Math.min(1, norm * 1.3).toFixed(3);
				}
			}
			if (crosshairRef.current) {
				// the aiming cross always shows while playing (also with a controller connected)
				const op = p.alive && !world.exec.active ? 1 : 0;
				crosshairRef.current.style.opacity = op.toFixed(3);
				const harpoonLock = (world.harpoon.phase === "aiming" || world.harpoon.phase === "idle" && world.harpoon.cooldown <= 0) && world.harpoon.aimedUnaware;
				const aimTighten = world.harpoon.phase === "aiming" ? 3 : harpoonLock ? 3 : 5;
				const gap = Math.round(aimTighten + Math.min(14, p.kickPitch * 70));
				if (crossTopRef.current) crossTopRef.current.style.transform = `translate(-50%, ${-gap - 7}px)`;
				if (crossBotRef.current) crossBotRef.current.style.transform = `translate(-50%, ${gap}px)`;
				if (crossLeftRef.current) crossLeftRef.current.style.transform = `translate(${-gap - 7}px, -50%)`;
				if (crossRightRef.current) crossRightRef.current.style.transform = `translate(${gap}px, -50%)`;
				if (harpoonLock !== st.lastHarpoonLock) {
					st.lastHarpoonLock = harpoonLock;
					const col = harpoonLock ? "#f6c343" : "#f1d6a7";
					if (crossTopRef.current) crossTopRef.current.style.backgroundColor = col;
					if (crossBotRef.current) crossBotRef.current.style.backgroundColor = col;
					if (crossLeftRef.current) crossLeftRef.current.style.backgroundColor = col;
					if (crossRightRef.current) crossRightRef.current.style.backgroundColor = col;
					if (crossDotRef.current) crossDotRef.current.style.backgroundColor = harpoonLock ? "#ff4030" : "#e2573d";
				}
			}
			const wingPct = Math.round(p.wingPct * 100);
			const wingState = p.wingFlying ? "flying" : p.wingExhausted ? "exhausted" : wingPct < 100 ? "recharging" : "ready";
			if (wingPct !== st.lastWingPct || wingState !== st.lastWingState) {
				st.lastWingPct = wingPct;
				st.lastWingState = wingState;
				const color = wingState === "flying" ? "#f8dfa6" : wingState === "exhausted" ? "#e3483b" : wingState === "recharging" ? "#cf9246" : "#d8b473";
				if (wingFillRef.current) {
					wingFillRef.current.style.width = `${(p.wingPct * 100).toFixed(1)}%`;
					wingFillRef.current.style.backgroundColor = color;
					wingFillRef.current.style.boxShadow = wingState === "flying" ? "0 0 10px rgba(248, 223, 166, 0.72)" : wingState === "exhausted" ? "0 0 8px rgba(227, 72, 59, 0.65)" : "none";
				}
				if (wingValRef.current) {
					wingValRef.current.textContent = `${wingPct}%`;
					wingValRef.current.style.color = color;
					wingValRef.current.classList.toggle("animate-low-blink", wingState === "exhausted");
				}
				if (wingLabelRef.current) wingLabelRef.current.textContent = wingState === "flying" ? "FLYING" : wingState === "exhausted" ? "RECHARGING" : "WINGS";
				if (wingIconRef.current) wingIconRef.current.style.color = color;
			}
		}
	}));
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: `fixed inset-0 pointer-events-none select-none z-10 transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`,
		"aria-hidden": !visible,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: damageRef,
				className: "fixed inset-0 opacity-0",
				style: { background: "radial-gradient(ellipse at center, transparent 42%, rgba(165, 16, 12, 0.85) 100%)" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: lowHpRef,
				className: "fixed inset-0 opacity-0",
				style: { background: "radial-gradient(ellipse at center, transparent 58%, rgba(128, 10, 8, 0.72) 100%)" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: hurtDirRef,
				className: "fixed left-1/2 top-1/2 w-[56vmin] h-[56vmin] opacity-0",
				style: {
					transform: "translate(-50%, -50%)",
					background: "conic-gradient(from -26deg, rgba(215, 32, 22, 0.78) 0deg, rgba(215, 32, 22, 0.78) 52deg, transparent 74deg, transparent 360deg)",
					WebkitMaskImage: "radial-gradient(circle, transparent 62%, #000 72%, transparent 82%)",
					maskImage: "radial-gradient(circle, transparent 62%, #000 72%, transparent 82%)"
				}
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: pickupRef,
				className: "fixed inset-0 opacity-0"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: slowMoRef,
				className: "fixed inset-0 opacity-0",
				style: { background: "radial-gradient(ellipse at center, transparent 44%, rgba(12, 16, 28, 0.56) 76%, rgba(88, 16, 20, 0.72) 100%)" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				ref: crosshairRef,
				className: "fixed left-1/2 top-1/2 w-0 h-0",
				style: { transform: "translate(-50%, -50%)" },
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						ref: crossTopRef,
						className: "absolute left-0 top-0 w-[2px] h-[7px] bg-[#f1d6a7] shadow-[0_0_2px_#000]",
						style: { transform: "translate(-50%, -12px)" }
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						ref: crossBotRef,
						className: "absolute left-0 top-0 w-[2px] h-[7px] bg-[#f1d6a7] shadow-[0_0_2px_#000]",
						style: { transform: "translate(-50%, 5px)" }
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						ref: crossLeftRef,
						className: "absolute left-0 top-0 h-[2px] w-[7px] bg-[#f1d6a7] shadow-[0_0_2px_#000]",
						style: { transform: "translate(-12px, -50%)" }
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						ref: crossRightRef,
						className: "absolute left-0 top-0 h-[2px] w-[7px] bg-[#f1d6a7] shadow-[0_0_2px_#000]",
						style: { transform: "translate(5px, -50%)" }
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						ref: crossDotRef,
						className: "absolute left-0 top-0 w-[2px] h-[2px] -translate-x-1/2 -translate-y-1/2 bg-[#e2573d]"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", {
				ref: hitmarkerRef,
				width: "30",
				height: "30",
				viewBox: "0 0 30 30",
				fill: "none",
				className: "fixed left-1/2 top-1/2 opacity-0 transition-transform duration-75",
				style: {
					transform: "translate(-50%, -50%)",
					color: "#f2d6a6"
				},
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", {
					d: "M4 4L10.5 10.5M26 4L19.5 10.5M4 26L10.5 19.5M26 26L19.5 19.5",
					stroke: "currentColor",
					strokeWidth: "2.2",
					strokeLinecap: "square"
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				ref: bossRef,
				className: "fixed pointer-events-none",
				style: { top: "44px", left: "50%", transform: "translateX(-50%)", width: "min(520px, 70vw)", opacity: 0, transition: "opacity .8s ease", textAlign: "center" },
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "font-display font-bold",
					style: { color: "#e0482e", letterSpacing: ".4em", fontSize: "13px", textShadow: "0 2px 4px #000", marginBottom: "4px" },
					children: "SATAN"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					style: { height: "9px", background: "rgba(18,8,6,.85)", border: "1px solid #5a1d14", boxShadow: "0 2px 6px rgba(0,0,0,.8)" },
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						ref: bossFillRef,
						style: { height: "100%", width: "100%", background: "linear-gradient(#e8562c, #8e1a10)", transition: "width .25s ease" }
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed top-4 left-4 sm:top-5 sm:left-6 flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "w-1.5 h-4 bg-[#9e1e18]" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					ref: chamberRef,
					className: "font-display text-xs sm:text-sm font-bold tracking-[0.2em] text-[#d9bc8c]",
					style: { textShadow: "0 2px 4px rgba(0,0,0,0.95)" },
					children: "CASTLE DRAWBRIDGE"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed top-4 right-4 sm:top-5 sm:right-6 flex items-center gap-2.5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-2.5 py-1 bg-[#120d0b]/85 border border-[#49372a] text-xs font-mono tracking-[0.12em] text-[#d9bc8c] flex items-center gap-2",
						style: { textShadow: "0 1px 2px #000" },
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#8e735c] text-[10px]",
							children: "SLAIN"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: killsRef,
							className: "tabular-nums font-bold text-[#f2d6a6]",
							children: "0 / 29"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-2.5 py-1 bg-[#120d0b]/85 border border-[#49372a] text-xs font-mono tracking-[0.12em] text-[#d9bc8c] flex items-center gap-2",
						style: { textShadow: "0 1px 2px #000" },
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#8e735c] text-[10px]",
							children: "THIS LEVEL"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: levelKillsRef,
							className: "tabular-nums font-bold text-[#f2d6a6]",
							children: "0 SLAIN · 0 LEFT"
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("canvas", {
				ref: mapRef,
				width: 176,
				height: 176,
				className: "fixed top-14 right-4 sm:right-6 pointer-events-none",
				style: { background: "rgba(10,8,6,0.5)", border: "1px solid #49372a" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: msgRef,
				className: "fixed left-1/2 top-[11%] -translate-x-1/2 max-w-[90vw] px-4 py-1.5 text-center font-display text-sm sm:text-base font-bold tracking-[0.12em] text-[#f3d9a8] opacity-0 transition-opacity duration-200",
				style: { textShadow: "0 2px 6px rgba(0,0,0,0.98), 0 0 14px rgba(0,0,0,0.9)" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed bottom-5 left-6 sm:bottom-6 sm:left-8 flex flex-col items-start gap-2.5",
				style: { textShadow: "0 3px 10px rgba(0,0,0,0.98), 0 1px 0 #1b0907" },
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col items-start gap-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 font-mono text-[10px] tracking-[0.22em] uppercase",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#b49678]",
							children: "HARPOON"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: harpoonValRef,
							className: "tabular-nums font-bold text-[#d8b473]",
							children: "READY"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "w-28 sm:w-32 h-[5px] bg-[#0e0908]/85 border border-[#4f3b2d] overflow-hidden shadow-[0_2px_6px_rgba(0,0,0,0.85)]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							ref: harpoonFillRef,
							className: "h-full bg-[#d8b473]",
							style: { width: "100%" }
						})
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col items-start",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-mono text-[10px] tracking-[0.24em] text-[#b49678] uppercase",
						children: "HEALTH"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						ref: hpValRef,
						className: "font-display text-4xl sm:text-5xl font-black tabular-nums leading-none text-[#f1d4a4]",
						children: "100"
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5",
				style: { textShadow: "0 2px 6px rgba(0,0,0,0.98)" },
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", {
					ref: keyIconRef,
					width: "52",
					height: "22",
					viewBox: "0 0 52 22",
					fill: "none",
					stroke: "currentColor",
					"aria-hidden": "true",
					style: { opacity: 0, transform: "scale(.4)", transition: "opacity .35s ease, transform .35s cubic-bezier(.3,1.6,.5,1)", filter: "drop-shadow(0 0 5px rgba(255,190,80,.55)) drop-shadow(0 2px 2px #000)", marginBottom: "4px" },
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "10", cy: "11", r: "6.5", strokeWidth: "3.2" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "10", cy: "11", r: "2", fill: "currentColor", stroke: "none" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M16.5 11H48", strokeWidth: "3.4", strokeLinecap: "round" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M38 11V18M44.5 11V17", strokeWidth: "3.2", strokeLinecap: "square" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M22 9V13", strokeWidth: "2", opacity: ".6" })
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2 font-mono text-[10px] tracking-[0.22em] uppercase",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", {
							ref: wingIconRef,
							width: "16",
							height: "11",
							viewBox: "0 0 24 16",
							fill: "currentColor",
							className: "text-[#d8b473] transition-colors",
							"aria-hidden": "true",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M12 13L9.5 9.5L4 12.5L5.5 8.5L1 8.5L4.5 5.2L2 2L8.5 5L12 7.5L15.5 5L22 2L19.5 5.2L23 8.5L18.5 8.5L20 12.5L14.5 9.5L12 13Z" })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: wingLabelRef,
							className: "text-[#b49678]",
							children: "WINGS"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: wingValRef,
							className: "tabular-nums font-bold text-[#d8b473]",
							children: "100%"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "w-36 sm:w-44 h-[6px] bg-[#0e0908]/85 border border-[#4f3b2d] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.85)]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						ref: wingFillRef,
						className: "h-full bg-[#d8b473]",
						style: { width: "100%" }
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "fixed bottom-5 right-6 sm:bottom-6 sm:right-8 flex flex-col items-end",
				style: { textShadow: "0 3px 10px rgba(0,0,0,0.98), 0 1px 0 #1b0907" },
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "font-mono text-[10px] tracking-[0.24em] text-[#b49678] uppercase",
					children: "AMMO"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					ref: ammoValRef,
					className: "font-display text-4xl sm:text-5xl font-black tabular-nums leading-none text-[#f1d4a4]",
					children: "16"
				})]
			})
		]
	});
});
Hud.displayName = "Hud";

export { Hud };
