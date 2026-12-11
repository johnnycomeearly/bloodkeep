import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";
// src/components/Hud.tsx

var drawFireOverlay = (cv, intensity, time) => {
	if (!cv) return;
	if (intensity <= 0.01) {
		if (cv.style.opacity !== "0") {
			cv.style.opacity = "0";
			const ctx = cv.getContext("2d");
			if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
		}
		return;
	}
	const W = 256;
	const H = 144;
	if (cv.width !== W || cv.height !== H) {
		cv.width = W;
		cv.height = H;
	}
	cv.style.opacity = Math.min(1, 0.45 + intensity * 0.55).toFixed(3);
	const ctx = cv.getContext("2d");
	if (!ctx) return;
	ctx.clearRect(0, 0, W, H);

	// Glowing fiery edge vignette
	const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, H * 0.24, W * 0.5, H * 0.52, W * 0.65);
	vig.addColorStop(0, "rgba(255, 110, 15, 0)");
	vig.addColorStop(0.58, `rgba(255, 82, 12, ${(0.18 * intensity).toFixed(3)})`);
	vig.addColorStop(1, `rgba(185, 22, 4, ${(0.62 * intensity).toFixed(3)})`);
	ctx.fillStyle = vig;
	ctx.fillRect(0, 0, W, H);

	// Flickering tongues of flame rising from the bottom & lower side edges
	ctx.save();
	ctx.globalCompositeOperation = "lighter";
	const tongues = 18;
	for (let i = 0; i < tongues; i++) {
		const u = (i + 0.5) / tongues;
		const edgeBoost = 1 + 0.85 * Math.pow(Math.abs(u * 2 - 1), 1.8);
		const phase = time * (9.5 + (i % 5) * 1.7) + i * 2.13;
		const sway = Math.sin(phase * 0.85) * 8;
		const h = (26 + 24 * (0.5 + 0.5 * Math.sin(phase))) * intensity * edgeBoost;
		const baseX = u * W;
		const w = (W / tongues) * (1.55 + 0.3 * Math.cos(phase * 1.2));
		const g = ctx.createLinearGradient(baseX, H, baseX + sway, H - h);
		g.addColorStop(0, `rgba(255, 225, 110, ${(0.72 * intensity).toFixed(3)})`);
		g.addColorStop(0.35, `rgba(255, 115, 18, ${(0.55 * intensity).toFixed(3)})`);
		g.addColorStop(0.75, `rgba(215, 32, 6, ${(0.28 * intensity).toFixed(3)})`);
		g.addColorStop(1, "rgba(180, 12, 0, 0)");
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.moveTo(baseX - w * 0.55, H + 4);
		ctx.quadraticCurveTo(baseX - w * 0.25 + sway * 0.5, H - h * 0.55, baseX + sway, H - h);
		ctx.quadraticCurveTo(baseX + w * 0.25 + sway * 0.5, H - h * 0.55, baseX + w * 0.55, H + 4);
		ctx.closePath();
		ctx.fill();
	}
	// Rising bright embers
	for (let i = 0; i < 14; i++) {
		const t = (time * (0.7 + (i % 4) * 0.22) + i * 0.37) % 1;
		const ex = ((i * 53.7 + Math.sin(time * 5 + i) * 14) % W + W) % W;
		const ey = H - t * H * 0.85;
		const alpha = Math.sin(t * Math.PI) * intensity * 0.85;
		ctx.fillStyle = `rgba(255, 215, 110, ${alpha.toFixed(3)})`;
		ctx.fillRect(ex, ey, 2.2, 2.2);
	}
	ctx.restore();
};

var PlayerHudPane = (0, import_react.forwardRef)(({ playerIndex, coop, compact, containerStyle, isOnline = false, onlineInfo = null, deathmatch = false }, ref) => {
	const damageRef = (0, import_react.useRef)(null);
	const fireRef = (0, import_react.useRef)(null);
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
	const killsLabelRef = (0, import_react.useRef)(null);
	const levelKillsLabelRef = (0, import_react.useRef)(null);
	const spectateRef = (0, import_react.useRef)(null);
	const spectateTextRef = (0, import_react.useRef)(null);
	const limbsWrapRef = (0, import_react.useRef)(null);
	const limbArmLRef = (0, import_react.useRef)(null);
	const limbArmRRef = (0, import_react.useRef)(null);
	const limbLegLRef = (0, import_react.useRef)(null);
	const limbLegRRef = (0, import_react.useRef)(null);
	const respawnRef = (0, import_react.useRef)(null);
	const respawnTextRef = (0, import_react.useRef)(null);
	const padHintRef = (0, import_react.useRef)(null);
	const partnerHpRef = (0, import_react.useRef)(null);
	const dmRef = (0, import_react.useRef)(null);
	const dmTextRef = (0, import_react.useRef)(null);
	const dmBoardRef = (0, import_react.useRef)(null);
	const dmRowRefs = (0, import_react.useRef)([
		{ wrap: null, name: null, kd: null },
		{ wrap: null, name: null, kd: null },
		{ wrap: null, name: null, kd: null },
		{ wrap: null, name: null, kd: null }
	]);
	const paneRef = (0, import_react.useRef)(null);

	const stateRef = (0, import_react.useRef)({
		hurtT: 0,
		hurtRel: 0,
		pickT: 0,
		msgT: 0,
		hitT: 0,
		hitCrit: false,
		bigMap: false,
		lastMapMs: 0,
		lastHp: -1,
		lastShells: "",
		lastHarpoonKey: "",
		lastKills: "",
		lastTotal: -1,
		lastLevelKills: "",
		lastChamber: "",
		lastHarpoonLock: false,
		lastWingPct: -1,
		lastWingState: "",
		lastLimbMask: -1,
		lastDmBoardSig: "",
		keyShown: null
	});

	const isDmMode = !!(deathmatch || onlineInfo?.mode === "deathmatch");

	const getPlayer = (world) => {
		if (isOnline) return world.localPlayer || world.player;
		return playerIndex === 1 ? world.player2 : world.player;
	};
	const getViewPlayer = (world) => {
		const p = getPlayer(world);
		if (world.deathmatch && p && !p.alive && typeof world.spectateSlot === "number" && world.spectateSlot >= 0) {
			return world.allPlayers?.[world.spectateSlot] || p;
		}
		return p;
	};
	const getHarpoon = (world) => {
		if (isOnline) return world.allHarpoons?.[world.localSlot || 0] || world.harpoon;
		return playerIndex === 1 ? world.harpoon2 : world.harpoon;
	};

	const flashMessage = (text, duration = 3.5) => {
		const st = stateRef.current;
		st.msgT = duration;
		if (msgRef.current) {
			msgRef.current.textContent = text;
			msgRef.current.style.opacity = "1";
		}
	};

	const drawMinimap = (world, force = false) => {
		const cv = mapRef.current;
		if (!cv) return;
		const st = stateRef.current;
		const big = st.bigMap;
		const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
		const minInterval = big ? 33 : 65;
		if (!force && st.lastMapMs > 0 && nowMs - st.lastMapMs < minInterval) return;
		st.lastMapMs = nowMs;
		const ctx = cv.getContext("2d");
		const miniSize = compact ? 128 : 176;
		if (big) {
			const rect = paneRef.current ? paneRef.current.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
			const bw = Math.max(120, Math.round(rect.width)), bh = Math.max(120, Math.round(rect.height));
			if (cv.width !== bw || cv.height !== bh) {
				cv.width = bw;
				cv.height = bh;
			}
		} else if (cv.width !== miniSize || cv.height !== miniSize) {
			cv.width = miniSize;
			cv.height = miniSize;
		}
		const W = cv.width, H = cv.height;
		const lvl = world.level;
		const ex = world.explored;
		const cell = lvl.cell;
		const span = big ? 60 : 34;
		const px = Math.min(W, H) / span;
		const p = getViewPlayer(world);
		if (!p) return;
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
		// exit doors: red while locked, green when key is held or unlocked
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
		// keys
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
		// co-op partner dot on minimap
		if (coop && world.coop && !world.deathmatch) {
			const other = playerIndex === 0 ? world.player2 : world.player;
			if (other && other.alive) {
				const ox = (other.x / cell - pcx) * px;
				const oz = (other.z / cell - pcz) * px;
				ctx.fillStyle = playerIndex === 0 ? "#5ad4ff" : "#ff6a4a";
				ctx.beginPath();
				ctx.arc(ox, oz, big ? 5.5 : 3.6, 0, Math.PI * 2);
				ctx.fill();
			}
		}
		ctx.restore();
		const slotColors = ["#ff6a4a", "#5ad4ff", "#6be888", "#d48aff"];
		const arrowIdx = typeof p.id === "number" ? p.id : playerIndex;
		ctx.fillStyle = slotColors[arrowIdx] || "#ff6a4a";
		const ms = big ? 1.8 : 1;
		ctx.beginPath();
		ctx.moveTo(W / 2, H / 2 - 7 * ms);
		ctx.lineTo(W / 2 + 5 * ms, H / 2 + 5 * ms);
		ctx.lineTo(W / 2, H / 2 + 2 * ms);
		ctx.lineTo(W / 2 - 5 * ms, H / 2 + 5 * ms);
		ctx.closePath();
		ctx.fill();
	};

	const syncStaticStats = (world, forceMap = false) => {
		drawMinimap(world, forceMap);
		const st = stateRef.current;
		const p = getPlayer(world);
		const h = getHarpoon(world);
		if (!p || !h) return;
		const viewP = getViewPlayer(world) || p;
		const hp = Math.max(0, Math.ceil(p.health));
		if (hp !== st.lastHp) {
			st.lastHp = hp;
			if (hpValRef.current) {
				hpValRef.current.textContent = `${hp}`;
				hpValRef.current.classList.toggle("animate-low-blink", hp <= 30 && p.alive);
				hpValRef.current.style.color = hp <= 30 ? "#e3483b" : "#f1d4a4";
			}
		}
		const armRLost = !!p.armRSevered;
		const shellsKey = armRLost ? "LOST" : `${p.shells}`;
		if (shellsKey !== st.lastShells) {
			st.lastShells = shellsKey;
			if (ammoValRef.current) {
				ammoValRef.current.textContent = shellsKey;
				ammoValRef.current.classList.toggle("animate-low-blink", !armRLost && p.shells <= 3);
				ammoValRef.current.style.color = armRLost ? "#a8332b" : p.shells <= 3 ? "#e3483b" : "#f1d4a4";
			}
		}
		const cdMax = Math.max(.01, h.cooldownMax);
		const dmFocusPct = world.deathmatch && typeof p.dmSlowMoPct === "number" ? p.dmSlowMoPct : 1;
		const cdRatio = armRLost ? 0 : (h.cooldown > 0 ? Math.max(0, Math.min(1, 1 - h.cooldown / cdMax)) : (world.deathmatch && (h.phase === "aiming" || h.phase === "idle") ? dmFocusPct : 1));
		const harpoonStatus = armRLost ? "ARM LOST" : h.phase === "aiming" ? (h.carry ? "LAUNCH LIMB" : "AIMING") : h.phase !== "idle" ? "ACTIVE" : h.carry ? "LIMB LOADED" : h.cooldown > 0 ? `${h.cooldown.toFixed(1)}s` : "READY";
		const harpoonKey = `${harpoonStatus}:${Math.round(cdRatio * 100)}`;
		if (harpoonKey !== st.lastHarpoonKey) {
			st.lastHarpoonKey = harpoonKey;
			const hCol = armRLost ? "#a8332b" : h.phase === "aiming" ? "#f6c343" : h.phase !== "idle" ? "#e6a84c" : h.cooldown > 0 ? "#c97848" : "#d8b473";
			if (harpoonValRef.current) {
				harpoonValRef.current.textContent = harpoonStatus;
				harpoonValRef.current.style.color = hCol;
			}
			if (harpoonFillRef.current) {
				harpoonFillRef.current.style.width = `${(cdRatio * 100).toFixed(1)}%`;
				harpoonFillRef.current.style.backgroundColor = hCol;
				harpoonFillRef.current.style.boxShadow = !armRLost && h.phase === "aiming" ? "0 0 8px rgba(246, 195, 67, 0.7)" : "none";
			}
		}
		const totalKills = world.deathmatch
			? (p.kills || 0)
			: world.coop ? world.player.kills + world.player2.kills : world.player.kills;
		const killsText = world.deathmatch ? `${totalKills}` : `${totalKills} / ${world.totalEnemies}`;
		const killsKey = `${world.deathmatch ? "dm" : "pve"}:${killsText}`;
		if (killsKey !== st.lastKills) {
			st.lastKills = killsKey;
			st.lastTotal = world.totalEnemies;
			if (killsLabelRef.current) killsLabelRef.current.textContent = world.deathmatch ? "KILLS" : "SLAIN";
			if (killsRef.current) killsRef.current.textContent = killsText;
		}
		const lvl = world.levelIndex;
		const lvlTotal = world.levelTotals?.[lvl] || 0;
		const lvlKills = Math.min(lvlTotal, world.levelKills?.[lvl] || 0);
		const dmDeaths = world.deathmatch ? (p.deaths || 0) : 0;
		const lvlKey = world.deathmatch ? `dm-d:${dmDeaths}` : `${lvl}:${lvlKills}:${lvlTotal}`;
		if (lvlKey !== st.lastLevelKills) {
			st.lastLevelKills = lvlKey;
			if (levelKillsLabelRef.current) levelKillsLabelRef.current.textContent = world.deathmatch ? "DEATHS" : "THIS LEVEL";
			if (levelKillsRef.current) {
				levelKillsRef.current.textContent = world.deathmatch
					? `${dmDeaths}`
					: `${lvlKills} / ${lvlTotal}`;
			}
		}
		if (dmBoardRef.current) {
			if (!world.deathmatch) {
				if (st.lastDmBoardSig !== "off") {
					st.lastDmBoardSig = "off";
					dmBoardRef.current.style.opacity = "0";
				}
			} else {
				const rows = world.getDeathmatchStandings ? world.getDeathmatchStandings() : (world.dmStandings || []);
				const localSlot = typeof world.localSlot === "number" ? world.localSlot : 0;
				const sig = rows.map((r) => `${r.id}:${r.isBot ? 1 : 0}:${r.kills || 0}:${r.deaths || 0}:${r.alive ? 1 : 0}`).join("|");
				if (sig !== st.lastDmBoardSig) {
					st.lastDmBoardSig = sig;
					dmBoardRef.current.style.opacity = rows.length > 0 ? "1" : "0";
					for (let i = 0; i < 4; i++) {
						const slotRefs = dmRowRefs.current[i];
						if (!slotRefs?.wrap) continue;
						const r = rows[i];
						if (!r) {
							slotRefs.wrap.style.display = "none";
							continue;
						}
						slotRefs.wrap.style.display = "flex";
						const isMe = r.id === localSlot;
						slotRefs.wrap.style.borderColor = isMe ? "#b48948" : "#2c211a";
						slotRefs.wrap.style.background = isMe ? "rgba(48, 24, 14, 0.9)" : "rgba(13, 8, 7, 0.82)";
						slotRefs.wrap.style.opacity = r.alive ? "1" : "0.62";
						if (slotRefs.name) {
							const base = r.isBot ? `BOT ${r.id + 1}` : `P${r.id + 1}`;
							slotRefs.name.textContent = `#${r.rank} ${base}${isMe ? " (YOU)" : ""}`;
							slotRefs.name.style.color = isMe ? "#f6d99c" : r.isBot ? "#d6b078" : "#e5cda5";
						}
						if (slotRefs.kd) {
							slotRefs.kd.textContent = `${r.kills || 0}K / ${r.deaths || 0}D`;
						}
					}
				}
			}
		}
		const limbMask = p.limbMask || 0;
		const showLimbs = !!(world.deathmatch || limbMask > 0);
		const limbStateKey = showLimbs ? limbMask : -2;
		if (limbStateKey !== st.lastLimbMask) {
			st.lastLimbMask = limbStateKey;
			if (limbsWrapRef.current) limbsWrapRef.current.style.opacity = showLimbs ? "1" : "0";
			const styleBadge = (el, lost) => {
				if (!el) return;
				el.style.borderColor = lost ? "#7e1d18" : "#4f3b2d";
				el.style.background = lost ? "rgba(56, 12, 10, 0.9)" : "rgba(18, 12, 10, 0.82)";
				el.style.color = lost ? "#e3483b" : "#cbb08b";
				el.style.textDecoration = lost ? "line-through" : "none";
			};
			styleBadge(limbArmLRef.current, !!(limbMask & 1));
			styleBadge(limbArmRRef.current, !!(limbMask & 2));
			styleBadge(limbLegLRef.current, !!(limbMask & 4));
			styleBadge(limbLegRRef.current, !!(limbMask & 8));
		}
		const boss = world.boss;
		const bossOn = !!(boss && boss.alive && boss.state !== "dormant");
		if (bossRef.current) bossRef.current.style.opacity = bossOn ? "1" : "0";
		if (bossOn && bossFillRef.current) bossFillRef.current.style.width = `${(Math.max(0, boss.parts.torso.hp / boss.parts.torso.max) * 100).toFixed(1)}%`;
		const region = world.level.regionAt(viewP.x, viewP.z);
		const onRoof = world.level.isOnRoofAt && world.level.isOnRoofAt(viewP.x, viewP.z, viewP.y);
		const chamberName = onRoof
			? (region?.name ? region.name.toUpperCase() + " ROOF" : "CASTLE ROOFTOPS")
			: (region?.name ? region.name.toUpperCase() : st.lastChamber || "CASTLE DRAWBRIDGE");
		if (chamberName !== st.lastChamber) {
			st.lastChamber = chamberName;
			if (chamberRef.current) chamberRef.current.textContent = chamberName;
		}
	};

	const toggleBigMap = (force) => {
		const st = stateRef.current;
		st.bigMap = typeof force === "boolean" ? force : !st.bigMap;
		st.lastMapMs = 0;
		const cv = mapRef.current;
		if (!cv) return;
		if (st.bigMap) Object.assign(cv.style, { top: "0", left: "0", right: "auto", width: "100%", height: "100%", background: "transparent", border: "none", filter: "drop-shadow(0 0 2px #000) drop-shadow(0 0 1px #000)", zIndex: "30" });
		else Object.assign(cv.style, { top: "", left: "", right: "", width: "", height: "", background: "rgba(10,8,6,0.5)", border: "1px solid #49372a", filter: "", zIndex: "" });
	};

	(0, import_react.useImperativeHandle)(ref, () => ({
		onWorldReset() {
			const st = stateRef.current;
			st.lastMapMs = 0;
			st.hurtT = 0;
			st.pickT = 0;
			st.msgT = 0;
			st.hitT = 0;
			st.lastHp = -1;
			st.lastShells = "";
			st.lastHarpoonKey = "";
			st.lastKills = "";
			st.lastLevelKills = "";
			st.lastChamber = "";
			st.lastHarpoonLock = false;
			st.lastWingPct = -1;
			st.lastWingState = "";
			st.lastLimbMask = -1;
			st.lastDmBoardSig = "";
			if (damageRef.current) damageRef.current.style.opacity = "0";
			if (fireRef.current) fireRef.current.style.opacity = "0";
			if (hurtDirRef.current) hurtDirRef.current.style.opacity = "0";
			if (pickupRef.current) pickupRef.current.style.opacity = "0";
			if (slowMoRef.current) slowMoRef.current.style.opacity = "0";
			if (hitmarkerRef.current) hitmarkerRef.current.style.opacity = "0";
		},
		onMessage(text, time) {
			flashMessage(text, time);
		},
		onHurt(dmg, rel) {
			const st = stateRef.current;
			st.hurtT = Math.min(1, st.hurtT + .35 + dmg * .025);
			st.hurtRel = rel;
		},
		onHitConfirm(critical) {
			const st = stateRef.current;
			st.hitT = critical ? .22 : .14;
			st.hitCrit = !!critical;
			if (hitmarkerRef.current) {
				hitmarkerRef.current.style.color = critical ? "#ff3c28" : "#f2d6a6";
				hitmarkerRef.current.style.opacity = "1";
				hitmarkerRef.current.style.transform = critical ? "translate(-50%, -50%) scale(1.18)" : "translate(-50%, -50%) scale(1)";
			}
		},
		onPickup(item) {
			const st = stateRef.current;
			st.pickT = .45;
			if (pickupRef.current) {
				const color = item.kind === "key" ? "rgba(244, 200, 85, 0.34)" : item.kind === "health" ? "rgba(185, 42, 34, 0.28)" : "rgba(218, 152, 72, 0.24)";
				pickupRef.current.style.background = `radial-gradient(ellipse at center, transparent 52%, ${color} 100%)`;
			}
		},
		toggleBigMap,
		reset(world) {
			const st = stateRef.current;
			st.lastHp = -1;
			st.lastShells = "";
			st.lastHarpoonKey = "";
			st.lastKills = "";
			st.lastLevelKills = "";
			st.lastLimbMask = -1;
			st.lastDmBoardSig = "";
			st.lastMapMs = 0;
			st.keyShown = null;
			toggleBigMap(false);
			syncStaticStats(world, true);
		},
		updateFrame(world, dt, hasPad2 = false) {
			const st = stateRef.current;
			const p = getPlayer(world);
			const h = getHarpoon(world);
			if (!p || !h) return;
			syncStaticStats(world);
			if (keyIconRef.current) {
				const has = !!p.hasKey && world.levelIndex !== 3;
				if (has !== st.keyShown) {
					st.keyShown = has;
					const k = keyIconRef.current;
					k.style.color = world.levelIndex === 5 ? "#e6dcc4" : world.levelIndex === 4 ? "#ffe38a" : "#e8b84e";
					k.style.opacity = has ? "1" : "0";
					k.style.transform = has ? "scale(1)" : "scale(.4)";
				}
			}
			// Procedural burning fire HUD overlay when caught on fire from lava
			const burnNorm = p.alive && p.burnT > 0 ? Math.min(1, p.burnT / 1.4) : 0;
			drawFireOverlay(fireRef.current, burnNorm, world.time);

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
			const smStrength = world.deathmatch
				? Math.max(p.slowMoStrength || 0, world.getAudioSlowMo ? world.getAudioSlowMo().strength : 0)
				: (world.coop ? (p.slowMoStrength || 0) : world.slowMoStrength);
			if (slowMoRef.current) slowMoRef.current.style.opacity = (smStrength * .78).toFixed(3);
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
				const execSys = playerIndex === 1 ? world.exec2 : world.exec;
				const execBlock = !!execSys?.active;
				const op = p.alive && !execBlock ? 1 : 0;
				crosshairRef.current.style.opacity = op.toFixed(3);
				const harpoonLock = (h.phase === "aiming" || h.phase === "idle" && h.cooldown <= 0) && h.aimedUnaware;
				const aimTighten = h.phase === "aiming" ? 3 : harpoonLock ? 3 : 5;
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
			const crawling = !!p.isCrawling;
			const wingPct = crawling ? 0 : Math.round(p.wingPct * 100);
			const wingState = crawling ? "crawling" : p.wingFlying ? "flying" : p.wingExhausted ? "exhausted" : wingPct < 100 ? "recharging" : "ready";
			if (wingPct !== st.lastWingPct || wingState !== st.lastWingState) {
				st.lastWingPct = wingPct;
				st.lastWingState = wingState;
				const color = wingState === "crawling" ? "#a8332b" : wingState === "flying" ? "#f8dfa6" : wingState === "exhausted" ? "#e3483b" : wingState === "recharging" ? "#cf9246" : "#d8b473";
				if (wingFillRef.current) {
					wingFillRef.current.style.width = crawling ? "0%" : `${(p.wingPct * 100).toFixed(1)}%`;
					wingFillRef.current.style.backgroundColor = color;
					wingFillRef.current.style.boxShadow = wingState === "flying" ? "0 0 10px rgba(248, 223, 166, 0.72)" : wingState === "exhausted" ? "0 0 8px rgba(227, 72, 59, 0.65)" : "none";
				}
				if (wingValRef.current) {
					wingValRef.current.textContent = crawling ? "DISABLED" : `${wingPct}%`;
					wingValRef.current.style.color = color;
					wingValRef.current.classList.toggle("animate-low-blink", wingState === "exhausted");
				}
				if (wingLabelRef.current) wingLabelRef.current.textContent = crawling ? "CRAWLING" : wingState === "flying" ? "FLYING" : wingState === "exhausted" ? "RECHARGING" : "WINGS";
				if (wingIconRef.current) wingIconRef.current.style.color = color;
			}
			if (respawnRef.current) {
				const showRespawn = coop && !world.deathmatch && !p.alive && world.state === "playing";
				respawnRef.current.style.opacity = showRespawn ? "1" : "0";
				if (showRespawn && respawnTextRef.current) {
					respawnTextRef.current.textContent = `FALLEN · RESPAWNING IN ${Math.max(1, Math.ceil(p.respawnT || 0))}S`;
				}
			}
			if (spectateRef.current) {
				const showSpectate = !!(world.deathmatch && !p.alive && world.state === "playing" && !world.dmMatchOver);
				spectateRef.current.style.opacity = showSpectate ? "1" : "0";
				if (showSpectate && spectateTextRef.current) {
					const specSlot = typeof world.spectateSlot === "number" && world.spectateSlot >= 0 ? world.spectateSlot : -1;
					const specP = specSlot >= 0 ? world.allPlayers?.[specSlot] : null;
					const specName = specP ? (specP.isBot ? `BOT ${specSlot + 1}` : `P${specSlot + 1}`) : "";
					const secs = Math.max(1, Math.ceil(p.respawnT || 0));
					spectateTextRef.current.textContent = specName
						? `RESPAWNING IN ${secs}S · SPECTATING ${specName}`
						: `FALLEN · RESPAWNING IN ${secs}S`;
				}
			}
			if (padHintRef.current) {
				padHintRef.current.style.opacity = coop && !isOnline && playerIndex === 1 && !hasPad2 ? "1" : "0";
			}
			if (isOnline && partnerHpRef.current) {
				if (world.deathmatch) {
					const alive = world.players.filter((pl) => pl.alive).length;
					partnerHpRef.current.textContent = `${alive}/${world.players.length} ACTIVE`;
					partnerHpRef.current.style.color = "#9fe6a0";
				} else {
					const other = playerIndex === 0 ? world.player2 : world.player;
					if (other) {
						const oHp = Math.max(0, Math.ceil(other.health));
						partnerHpRef.current.textContent = other.alive ? `${oHp} HP` : `DOWN (${Math.max(1, Math.ceil(other.respawnT || 0))}s)`;
						partnerHpRef.current.style.color = !other.alive || oHp <= 30 ? "#e3483b" : "#9fe6a0";
					}
				}
			}
			if (dmRef.current) {
				const showDm = world.deathmatch && world.state === "playing" && !world.dmMatchOver;
				dmRef.current.style.opacity = showDm ? "1" : "0";
				if (showDm && dmTextRef.current) {
					const dur = world.dmMatchDuration || 180;
					const left = Math.max(0, Math.ceil(dur - (world.dmTimer || 0)));
					const mm = Math.floor(left / 60);
					const ss = String(left % 60).padStart(2, "0");
					const limit = world.dmKillLimit || 10;
					dmTextRef.current.textContent = `${mm}:${ss} · FIRST TO ${limit}`;
					dmTextRef.current.style.color = left <= 30 ? "#e3483b" : "#f2d6a6";
				}
			}
		}
	}));

	const numSizeClass = compact ? "text-2xl sm:text-3xl" : "text-4xl sm:text-5xl";
	const padCorner = compact ? "bottom-3 left-4" : "bottom-5 left-6 sm:bottom-6 sm:left-8";
	const padRightCorner = compact ? "bottom-3 right-4" : "bottom-5 right-6 sm:bottom-6 sm:right-8";
	const topLeftCorner = compact ? "top-2.5 left-3" : "top-4 left-4 sm:top-5 sm:left-6";
	const topRightCorner = compact ? "top-2.5 right-3" : "top-4 right-4 sm:top-5 sm:right-6";

	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		ref: paneRef,
		className: "absolute overflow-hidden pointer-events-none select-none",
		style: containerStyle,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: damageRef,
				className: "absolute inset-0 opacity-0",
				style: { background: "radial-gradient(ellipse at center, transparent 42%, rgba(165, 16, 12, 0.85) 100%)" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("canvas", {
				ref: fireRef,
				width: 256,
				height: 144,
				className: "absolute inset-0 w-full h-full opacity-0",
				style: { imageRendering: "auto" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: lowHpRef,
				className: "absolute inset-0 opacity-0",
				style: { background: "radial-gradient(ellipse at center, transparent 58%, rgba(128, 10, 8, 0.72) 100%)" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: hurtDirRef,
				className: "absolute left-1/2 top-1/2 opacity-0",
				style: {
					width: compact ? "38vmin" : "56vmin",
					height: compact ? "38vmin" : "56vmin",
					transform: "translate(-50%, -50%)",
					background: "conic-gradient(from -26deg, rgba(215, 32, 22, 0.78) 0deg, rgba(215, 32, 22, 0.78) 52deg, transparent 74deg, transparent 360deg)",
					WebkitMaskImage: "radial-gradient(circle, transparent 62%, #000 72%, transparent 82%)",
					maskImage: "radial-gradient(circle, transparent 62%, #000 72%, transparent 82%)"
				}
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: pickupRef,
				className: "absolute inset-0 opacity-0"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: slowMoRef,
				className: "absolute inset-0 opacity-0",
				style: { background: "radial-gradient(ellipse at center, transparent 44%, rgba(12, 16, 28, 0.56) 76%, rgba(88, 16, 20, 0.72) 100%)" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				ref: crosshairRef,
				className: "absolute left-1/2 top-1/2 w-0 h-0",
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
				className: "absolute left-1/2 top-1/2 opacity-0 transition-transform duration-75",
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
			(playerIndex === 0 || isOnline) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				ref: bossRef,
				className: "absolute pointer-events-none",
				style: { top: compact ? "26px" : "44px", left: "50%", transform: "translateX(-50%)", width: compact ? "min(360px, 60%)" : "min(520px, 70vw)", opacity: 0, transition: "opacity .8s ease", textAlign: "center" },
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
				className: `absolute ${topLeftCorner} flex flex-col items-start gap-1.5`,
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [
							coop && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.16em] border",
								style: playerIndex === 1
									? { background: "rgba(14,24,38,0.88)", borderColor: "#488ab8", color: "#8ad9ff" }
									: playerIndex === 2
										? { background: "rgba(14,34,20,0.88)", borderColor: "#3f9c58", color: "#9fe6a0" }
										: playerIndex === 3
											? { background: "rgba(30,16,38,0.88)", borderColor: "#8c4bb8", color: "#e0b3ff" }
											: { background: "rgba(38,14,12,0.88)", borderColor: "#9e2b22", color: "#f6c78d" },
								children: isOnline
									? (onlineInfo?.role === "guest" ? `P${(onlineInfo?.slot ?? 1) + 1} · GUEST` : "P1 · HOST")
									: (playerIndex === 1 ? "P2" : "P1")
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "w-1.5 h-3.5 bg-[#9e1e18]" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								ref: chamberRef,
								className: `font-display ${compact ? "text-[11px]" : "text-xs sm:text-sm"} font-bold tracking-[0.2em] text-[#d9bc8c]`,
								style: { textShadow: "0 2px 4px rgba(0,0,0,0.95)" },
								children: "CASTLE DRAWBRIDGE"
							})
						]
					}),
					isOnline && onlineInfo?.roomCode && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 px-2 py-0.5 bg-[#120d0b]/85 border border-[#49372a] font-mono text-[10px] tracking-[0.14em] text-[#cbb08b] uppercase",
						style: { textShadow: "0 1px 2px #000" },
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "text-[#f2d6a6] font-bold",
								children: ["ROOM ", onlineInfo.roomCode]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#5c4636]", children: "·" }),
							onlineInfo.mode === "deathmatch" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "flex items-center gap-1.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "DEATHMATCH" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { ref: partnerHpRef, className: "tabular-nums font-bold text-[#9fe6a0]", children: "2 ALIVE" })
								]
							}) : onlineInfo.partnerConnected ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "flex items-center gap-1.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["ALLY (", onlineInfo.partnerDevice || "PC", ")"] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { ref: partnerHpRef, className: "tabular-nums font-bold text-[#9fe6a0]", children: "100 HP" })
								]
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#d9a45b]",
								children: "WAITING FOR PARTNER"
							})
						]
					}),
					isDmMode && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						ref: dmBoardRef,
						"data-testid": "dm-live-scoreboard",
						className: "mt-1 w-48 sm:w-56 p-1.5 bg-[#120d0b]/84 border border-[#49372a] font-mono text-[10px] tracking-[0.1em] uppercase space-y-1 opacity-0 transition-opacity duration-200",
						style: { textShadow: "0 1px 2px #000" },
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between px-1 text-[9px] text-[#9b8068] border-b border-[#34251c] pb-0.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "DEATHMATCH" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "K / D" })
								]
							}),
							[0, 1, 2, 3].map((idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								ref: (el) => { dmRowRefs.current[idx].wrap = el; },
								"data-dm-row": idx,
								className: "flex items-center justify-between px-1.5 py-0.5 border border-[#2c211a] bg-[#0d0807]/82",
								style: { display: "none" },
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										ref: (el) => { dmRowRefs.current[idx].name = el; },
										className: "font-bold text-[#e5cda5] truncate",
										children: `#${idx + 1} P${idx + 1}`
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										ref: (el) => { dmRowRefs.current[idx].kd = el; },
										className: "tabular-nums text-[#f2d6a6] shrink-0",
										children: "0K / 0D"
									})
								]
							}, idx))
						]
					})
				]
			}),
			isDmMode && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: dmRef,
				className: "absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-[#120d0b]/88 border border-[#6a2a20] font-display text-xs sm:text-sm font-bold tracking-[0.18em] text-[#f2d6a6] uppercase opacity-0 transition-opacity duration-200",
				style: { textShadow: "0 2px 6px rgba(0,0,0,0.98)" },
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					ref: dmTextRef,
					className: "tabular-nums",
					children: "3:00 · FIRST TO 10"
				})
			}),
			(!coop || playerIndex === 0 || isOnline) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: `absolute ${topRightCorner} flex items-center gap-2`,
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-2 py-0.5 bg-[#120d0b]/85 border border-[#49372a] text-[11px] font-mono tracking-[0.12em] text-[#d9bc8c] flex items-center gap-1.5",
						style: { textShadow: "0 1px 2px #000" },
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: killsLabelRef,
							className: "text-[#8e735c] text-[9px]",
							children: isDmMode ? "KILLS" : "SLAIN"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: killsRef,
							className: "tabular-nums font-bold text-[#f2d6a6]",
							children: isDmMode ? "0" : "0 / 29"
						})]
					}),
					!compact && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-2.5 py-1 bg-[#120d0b]/85 border border-[#49372a] text-xs font-mono tracking-[0.12em] text-[#d9bc8c] flex items-center gap-2",
						style: { textShadow: "0 1px 2px #000" },
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: levelKillsLabelRef,
							className: "text-[#8e735c] text-[10px]",
							children: isDmMode ? "DEATHS" : "THIS LEVEL"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							ref: levelKillsRef,
							className: "tabular-nums font-bold text-[#f2d6a6]",
							children: isDmMode ? "0" : "0 / 0"
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("canvas", {
				ref: mapRef,
				width: compact ? 128 : 176,
				height: compact ? 128 : 176,
				className: `absolute ${compact ? "top-10 right-3" : "top-14 right-4 sm:right-6"} pointer-events-none`,
				style: { background: "rgba(10,8,6,0.5)", border: "1px solid #49372a" }
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: msgRef,
				className: `absolute left-1/2 top-[12%] -translate-x-1/2 max-w-[90%] px-3 py-1 text-center font-display ${compact ? "text-xs" : "text-sm sm:text-base"} font-bold tracking-[0.12em] text-[#f3d9a8] opacity-0 transition-opacity duration-200`,
				style: { textShadow: "0 2px 6px rgba(0,0,0,0.98), 0 0 14px rgba(0,0,0,0.9)" }
			}),
			coop && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: respawnRef,
				className: "absolute inset-0 flex items-center justify-center bg-[#0d0404]/60 opacity-0 transition-opacity duration-200",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					ref: respawnTextRef,
					className: "px-5 py-2.5 bg-[#140908]/92 border border-[#7c2a22] font-display text-sm sm:text-base font-bold tracking-[0.2em] text-[#f2c98a] uppercase",
					children: "FALLEN · RESPAWNING IN 5S"
				})
			}),
			isDmMode && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				ref: spectateRef,
				className: "absolute bottom-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 px-4 py-2 bg-[#140908]/90 border border-[#7c2a22] opacity-0 transition-opacity duration-200",
				style: { textShadow: "0 2px 6px rgba(0,0,0,0.98)" },
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						ref: spectateTextRef,
						className: "font-display text-xs sm:text-sm font-bold tracking-[0.2em] text-[#f2c98a] uppercase",
						children: "FALLEN · RESPAWNING IN 3S"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-mono text-[9px] tracking-[0.16em] text-[#b49678] uppercase",
						children: "Click or ◀ ▶ to switch camera"
					})
				]
			}),
			coop && playerIndex === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: padHintRef,
				className: "absolute top-2.5 right-3 px-2 py-1 bg-[#140d0b]/90 border border-[#6e4b30] font-mono text-[10px] tracking-[0.14em] text-[#e8c68e] uppercase opacity-0 transition-opacity duration-200",
				children: "CONNECT GAMEPAD FOR P2"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: `absolute ${padCorner} flex flex-col items-start gap-2`,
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
						className: `${compact ? "w-24" : "w-28 sm:w-32"} h-[5px] bg-[#0e0908]/85 border border-[#4f3b2d] overflow-hidden shadow-[0_2px_6px_rgba(0,0,0,0.85)]`,
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							ref: harpoonFillRef,
							className: "h-full bg-[#d8b473]",
							style: { width: "100%" }
						})
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					ref: limbsWrapRef,
					className: "flex items-center gap-1 font-mono text-[9px] font-bold tracking-[0.12em] uppercase opacity-0 transition-opacity duration-200",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { ref: limbArmLRef, className: "px-1.5 py-0.5 border border-[#4f3b2d] bg-[#120c0a]/82 text-[#cbb08b]", children: "L-ARM" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { ref: limbArmRRef, className: "px-1.5 py-0.5 border border-[#4f3b2d] bg-[#120c0a]/82 text-[#cbb08b]", children: "R-ARM" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { ref: limbLegLRef, className: "px-1.5 py-0.5 border border-[#4f3b2d] bg-[#120c0a]/82 text-[#cbb08b]", children: "L-LEG" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { ref: limbLegRRef, className: "px-1.5 py-0.5 border border-[#4f3b2d] bg-[#120c0a]/82 text-[#cbb08b]", children: "R-LEG" })
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col items-start",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-mono text-[10px] tracking-[0.24em] text-[#b49678] uppercase",
						children: "HEALTH"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						ref: hpValRef,
						className: `font-display ${numSizeClass} font-black tabular-nums leading-none text-[#f1d4a4]`,
						children: "100"
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: `absolute ${compact ? "bottom-3" : "bottom-6"} left-1/2 -translate-x-1/2 flex flex-col items-center gap-1`,
				style: { textShadow: "0 2px 6px rgba(0,0,0,0.98)" },
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", {
					ref: keyIconRef,
					width: compact ? "40" : "52",
					height: compact ? "18" : "22",
					viewBox: "0 0 52 22",
					fill: "none",
					stroke: "currentColor",
					"aria-hidden": "true",
					style: { opacity: 0, transform: "scale(.4)", transition: "opacity .35s ease, transform .35s cubic-bezier(.3,1.6,.5,1)", filter: "drop-shadow(0 0 5px rgba(255,190,80,.55)) drop-shadow(0 2px 2px #000)", marginBottom: "2px" },
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "10", cy: "11", r: "6.5", strokeWidth: "3.2" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "10", cy: "11", r: "2", fill: "currentColor", stroke: "none" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M16.5 11H48", strokeWidth: "3.4", strokeLinecap: "round" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M38 11V18M44.5 11V17", strokeWidth: "3.2", strokeLinecap: "square" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M22 9V13", strokeWidth: "2", opacity: ".6" })
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-1.5 font-mono text-[10px] tracking-[0.2em] uppercase",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", {
							ref: wingIconRef,
							width: "14",
							height: "10",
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
					className: `${compact ? "w-28" : "w-36 sm:w-44"} h-[6px] bg-[#0e0908]/85 border border-[#4f3b2d] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.85)]`,
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						ref: wingFillRef,
						className: "h-full bg-[#d8b473]",
						style: { width: "100%" }
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: `absolute ${padRightCorner} flex flex-col items-end`,
				style: { textShadow: "0 3px 10px rgba(0,0,0,0.98), 0 1px 0 #1b0907" },
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "font-mono text-[10px] tracking-[0.24em] text-[#b49678] uppercase",
					children: "AMMO"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					ref: ammoValRef,
					className: `font-display ${numSizeClass} font-black tabular-nums leading-none text-[#f1d4a4]`,
					children: "16"
				})]
			})
		]
	});
});
PlayerHudPane.displayName = "PlayerHudPane";

var Hud = (0, import_react.forwardRef)(({ visible, coop = false, deathmatch = false, splitLayout = "horizontal", onlineRole = null, onlineInfo = null }, ref) => {
	const p1Ref = (0, import_react.useRef)(null);
	const p2Ref = (0, import_react.useRef)(null);
	const onlineRoleRef = (0, import_react.useRef)(onlineRole);
	onlineRoleRef.current = onlineRole;
	const onlineInfoRef = (0, import_react.useRef)(onlineInfo);
	onlineInfoRef.current = onlineInfo;

	const getLocalRef = (playerIndex) => {
		const role = onlineRoleRef.current;
		if (role) {
			const info = onlineInfoRef.current;
			const localSlot = typeof info?.slot === "number" ? info.slot : role === "guest" ? 1 : 0;
			return playerIndex === localSlot ? p1Ref.current : null;
		}
		if (playerIndex === 0) return p1Ref.current;
		if (playerIndex === 1) return p2Ref.current;
		return null;
	};

	(0, import_react.useImperativeHandle)(ref, () => ({
		bindWorld(world) {
			const bus = world.bus;
			const unsubs = [
				bus.on("world:reset", () => {
					p1Ref.current?.onWorldReset();
					p2Ref.current?.onWorldReset();
				}),
				bus.on("hud:message", ({ text, time, playerIndex }) => {
					if (typeof playerIndex === "number") getLocalRef(playerIndex)?.onMessage(text, time);
					else {
						p1Ref.current?.onMessage(text, time);
						p2Ref.current?.onMessage(text, time);
					}
				}),
				bus.on("player:hurt", ({ dmg, rel, playerIndex }) => {
					getLocalRef(typeof playerIndex === "number" ? playerIndex : 0)?.onHurt(dmg, rel);
				}),
				bus.on("player:hitconfirm", ({ critical, playerIndex }) => {
					if (typeof playerIndex !== "number") return;
					getLocalRef(playerIndex)?.onHitConfirm(critical);
				}),
				bus.on("pickup:take", (item) => {
					if (item.kind === "key") {
						p1Ref.current?.onPickup(item);
						p2Ref.current?.onPickup(item);
					} else {
						getLocalRef(typeof item.playerIndex === "number" ? item.playerIndex : 0)?.onPickup(item);
					}
				})
			];
			return () => {
				for (const off of unsubs) off();
			};
		},
		toggleBigMap(force, playerIndex = 0) {
			if (onlineRoleRef.current) p1Ref.current?.toggleBigMap(force);
			else if (playerIndex === 1) p2Ref.current?.toggleBigMap(force);
			else p1Ref.current?.toggleBigMap(force);
		},
		reset(world) {
			p1Ref.current?.reset(world);
			p2Ref.current?.reset(world);
		},
		flashMessage(text, duration = 3.5, playerIndex = null) {
			if (typeof playerIndex === "number") getLocalRef(playerIndex)?.onMessage(text, duration);
			else {
				p1Ref.current?.onMessage(text, duration);
				p2Ref.current?.onMessage(text, duration);
			}
		},
		updateFrame(world, dt, _lastDevice, _padConnected = false, pad2Connected = false) {
			p1Ref.current?.updateFrame(world, dt, pad2Connected);
			if (world.coop && !onlineRoleRef.current) p2Ref.current?.updateFrame(world, dt, pad2Connected);
		}
	}));

	const isOnline = onlineRole === "host" || onlineRole === "guest";
	const isSplit = coop && !isOnline;
	const isVert = splitLayout === "vertical";
	const p1Style = !isSplit
		? { inset: 0 }
		: isVert
			? { top: 0, left: 0, width: "50%", height: "100%" }
			: { top: 0, left: 0, width: "100%", height: "50%" };
	const p2Style = isVert
		? { top: 0, left: "50%", width: "50%", height: "100%" }
		: { top: "50%", left: 0, width: "100%", height: "50%" };

	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: `fixed inset-0 pointer-events-none select-none z-10 transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`,
		"aria-hidden": !visible,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PlayerHudPane, {
				ref: p1Ref,
				playerIndex: isOnline ? (typeof onlineInfo?.slot === "number" ? onlineInfo.slot : onlineRole === "guest" ? 1 : 0) : 0,
				coop: coop || isOnline,
				compact: isSplit,
				isOnline,
				onlineInfo,
				deathmatch,
				containerStyle: p1Style
			}),
			isSplit && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PlayerHudPane, {
				ref: p2Ref,
				playerIndex: 1,
				coop: true,
				compact: true,
				containerStyle: p2Style
			}),
			isSplit && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "fixed pointer-events-none z-20",
				style: isVert
					? { top: 0, bottom: 0, left: "50%", width: "2px", transform: "translateX(-1px)", background: "#3a261d", boxShadow: "0 0 6px rgba(0,0,0,0.9)" }
					: { left: 0, right: 0, top: "50%", height: "2px", transform: "translateY(-1px)", background: "#3a261d", boxShadow: "0 0 6px rgba(0,0,0,0.9)" }
			})
		]
	});
});
Hud.displayName = "Hud";

export { Hud };
