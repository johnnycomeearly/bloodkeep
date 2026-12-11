// Pure menu index & navigation helpers for Title, Multiplayer, and Settings menus

export const SETTINGS_TABS = ["general", "video", "controls", "levels", "cheats"];
export const SETTINGS_INITIAL_FOCUS = 0;

export function getTitleMenuLayout(showExitBtn) {
	const multiplayerIdx = 1;
	const settingsIdx = 2;
	const exitIdx = showExitBtn ? 3 : -1;
	const count = showExitBtn ? 4 : 3;
	return {
		startIdx: 0,
		multiplayerIdx,
		settingsIdx,
		exitIdx,
		count
	};
}

export function getMultiplayerMenuLayout(isPc) {
	const onlineIdx = 0;
	const splitScreenIdx = isPc ? 1 : -1;
	const backIdx = isPc ? 2 : 1;
	const count = backIdx + 1;
	return {
		onlineIdx,
		splitScreenIdx,
		backIdx,
		count
	};
}

export function stepMenuIndex(current, dir, count) {
	if (count <= 0) return 0;
	const step = dir === "left" || dir === "up" ? -1 : 1;
	return (current + step + count) % count;
}

/**
 * Spatial 2-row navigation for the Main Menu:
 *   Row 0: [0: Enter Keep] [1: Multiplayer] [2: Settings]
 *   Row 1 (desktop):       [3: Exit to Desktop]
 * Hitting "down" at any time immediately selects Exit to Desktop; hitting "up" from Exit
 * returns to the previously focused top-row item; "left"/"right" cycle the top row cleanly.
 */
export function stepTitleMenuIndex(current, dir, showExitBtn, lastTopIdx = 0) {
	const topCount = 3;
	if (!showExitBtn) {
		return stepMenuIndex(current, dir, topCount);
	}
	const exitIdx = 3;
	const safeTop = lastTopIdx >= 0 && lastTopIdx < topCount ? lastTopIdx : 0;
	if (dir === "down") {
		return exitIdx;
	}
	if (dir === "up") {
		return current === exitIdx ? safeTop : current;
	}
	if (current === exitIdx) {
		return exitIdx;
	}
	return stepMenuIndex(current, dir, topCount);
}

export function stepSettingsTab(currentTab, dir) {
	const idx = SETTINGS_TABS.indexOf(currentTab);
	const base = idx >= 0 ? idx : 0;
	const step = dir < 0 ? -1 : 1;
	return SETTINGS_TABS[(base + step + SETTINGS_TABS.length) % SETTINGS_TABS.length];
}

export function resolveTitleAction(focusIdx, showExitBtn) {
	const layout = getTitleMenuLayout(showExitBtn);
	if (focusIdx === layout.startIdx) return "start";
	if (focusIdx === layout.multiplayerIdx) return "multiplayer";
	if (focusIdx === layout.settingsIdx) return "settings";
	if (showExitBtn && focusIdx === layout.exitIdx) return "exit";
	return null;
}

export function resolveMultiplayerAction(focusIdx, isPc) {
	const layout = getMultiplayerMenuLayout(isPc);
	if (focusIdx === layout.onlineIdx) return "online";
	if (isPc && focusIdx === layout.splitScreenIdx) return "splitscreen";
	if (focusIdx === layout.backIdx) return "back";
	return null;
}

export const BOT_DIFFICULTY_IDS = ["easy", "mild", "extra_angry"];

export function sanitizeBotDifficulty(val) {
	if (typeof val !== "string") return "mild";
	const norm = val.trim().toLowerCase().replace(/[\s-]+/g, "_");
	if (norm === "easy" || norm === "mild" || norm === "extra_angry") return norm;
	return "mild";
}

export function sanitizeBotCount(val, maxBots = 3) {
	const cap = Math.max(0, Math.min(3, Math.floor(Number.isFinite(maxBots) ? maxBots : 3)));
	if (typeof val === "boolean") return val ? cap : 0;
	const n = Number(val);
	if (!Number.isFinite(n)) return 0;
	return Math.max(0, Math.min(cap, Math.floor(n)));
}

/**
 * Pure 4-way (up/down/left/right) navigation resolver for the Online / Deathmatch modal.
 * Treats side-by-side action buttons (`solo_bots` + `create`) as a horizontal pair on the same row,
 * delegates horizontal value adjustments (`tabs`, `mode`, `bots`, `bot_diff`, `level`, `copy`) to the caller,
 * and allows left/right on single-button rows to step cleanly through rows instead of dead-ending.
 */
export function stepOnlineModalNav(curRow, dir, rows, opts = {}) {
	if (!Array.isArray(rows) || rows.length === 0) return { kind: "row", row: curRow };
	const hasSideBySide = rows.includes("solo_bots") && rows.includes("create");
	const horizontalRows = new Set(["tabs", "mode", "bots", "bot_diff", "level"]);
	if (opts.hasCopyCols) horizontalRows.add("copy");

	if (dir === "left" || dir === "right") {
		if (curRow === "tabs" && !opts.inRoom) return { kind: "adjust", row: "tabs", step: dir === "right" ? 1 : -1 };
		if (curRow === "copy" && opts.hasCopyCols) return { kind: "adjust", row: "copy", step: dir === "right" ? 1 : -1 };
		if (curRow === "mode" || curRow === "bots" || curRow === "bot_diff" || curRow === "level") {
			return { kind: "adjust", row: curRow, step: dir === "right" ? 1 : -1 };
		}
		if (hasSideBySide && (curRow === "solo_bots" || curRow === "create")) {
			return { kind: "row", row: curRow === "solo_bots" ? "create" : "solo_bots" };
		}
		// Single-item row: allow left/right to move cleanly through the menu
		const idx = rows.indexOf(curRow);
		const step = dir === "right" ? 1 : -1;
		const nextRow = idx < 0 ? rows[0] : rows[(idx + step + rows.length) % rows.length];
		return { kind: "row", row: nextRow };
	}

	// Up / Down vertical navigation: treat [solo_bots, create] as one visual row
	const visualRows = [];
	for (let i = 0; i < rows.length; i++) {
		const r = rows[i];
		if (hasSideBySide && r === "create") continue;
		visualRows.push(r);
	}
	const curVisual = hasSideBySide && curRow === "create" ? "solo_bots" : curRow;
	const vIdx = visualRows.indexOf(curVisual);
	const step = dir === "down" ? 1 : -1;
	const nextVisual = vIdx < 0 ? visualRows[0] : visualRows[(vIdx + step + visualRows.length) % visualRows.length];
	if (hasSideBySide && nextVisual === "solo_bots" && opts.lastActionCol === "create") {
		return { kind: "row", row: "create" };
	}
	return { kind: "row", row: nextVisual };
}

