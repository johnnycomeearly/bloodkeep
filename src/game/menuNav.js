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
