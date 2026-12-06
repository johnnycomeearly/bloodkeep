// Pure menu index & navigation helpers for Title and Multiplayer menus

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
