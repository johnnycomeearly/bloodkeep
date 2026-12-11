import test from "node:test";
import assert from "node:assert/strict";
import {
	SETTINGS_TABS,
	SETTINGS_INITIAL_FOCUS,
	getTitleMenuLayout,
	getMultiplayerMenuLayout,
	stepMenuIndex,
	stepTitleMenuIndex,
	stepSettingsTab,
	resolveTitleAction,
	resolveMultiplayerAction,
	sanitizeBotCount,
	sanitizeBotDifficulty,
	stepOnlineModalNav
} from "./menuNav.js";

test("title menu exposes Enter Keep, Multiplayer, Settings (and optional Exit)", () => {
	const web = getTitleMenuLayout(false);
	assert.deepEqual(web, { startIdx: 0, multiplayerIdx: 1, settingsIdx: 2, exitIdx: -1, count: 3 });
	assert.equal(resolveTitleAction(0, false), "start");
	assert.equal(resolveTitleAction(1, false), "multiplayer");
	assert.equal(resolveTitleAction(2, false), "settings");
	assert.equal(resolveTitleAction(3, false), null);

	const desktop = getTitleMenuLayout(true);
	assert.deepEqual(desktop, { startIdx: 0, multiplayerIdx: 1, settingsIdx: 2, exitIdx: 3, count: 4 });
	assert.equal(resolveTitleAction(3, true), "exit");
});

test("main menu down immediately selects Exit to Desktop from any item, and up returns to last top item", () => {
	assert.equal(stepTitleMenuIndex(0, "down", true, 0), 3);
	assert.equal(stepTitleMenuIndex(1, "down", true, 1), 3);
	assert.equal(stepTitleMenuIndex(2, "down", true, 2), 3);
	assert.equal(stepTitleMenuIndex(3, "down", true, 1), 3);

	assert.equal(stepTitleMenuIndex(3, "up", true, 0), 0);
	assert.equal(stepTitleMenuIndex(3, "up", true, 1), 1);
	assert.equal(stepTitleMenuIndex(3, "up", true, 2), 2);
	assert.equal(stepTitleMenuIndex(1, "up", true, 1), 1);

	// Left/right cycles the top row without landing on Exit to Desktop
	assert.equal(stepTitleMenuIndex(0, "right", true, 0), 1);
	assert.equal(stepTitleMenuIndex(2, "right", true, 2), 0);
	assert.equal(stepTitleMenuIndex(0, "left", true, 0), 2);
	assert.equal(stepTitleMenuIndex(3, "left", true, 1), 3);
	assert.equal(stepTitleMenuIndex(3, "right", true, 1), 3);

	// Web (no Exit button) cycles across the 3 main buttons
	assert.equal(stepTitleMenuIndex(0, "down", false, 0), 1);
	assert.equal(stepTitleMenuIndex(2, "right", false, 2), 0);
});

test("settings menu always starts on tabs (focus 0) and LB/RB page cleanly across all tabs", () => {
	assert.equal(SETTINGS_INITIAL_FOCUS, 0);
	assert.deepEqual(SETTINGS_TABS, ["general", "video", "controls", "levels", "cheats"]);

	assert.equal(stepSettingsTab("general", 1), "video");
	assert.equal(stepSettingsTab("video", 1), "controls");
	assert.equal(stepSettingsTab("controls", 1), "levels");
	assert.equal(stepSettingsTab("levels", 1), "cheats");
	assert.equal(stepSettingsTab("cheats", 1), "general");

	assert.equal(stepSettingsTab("general", -1), "cheats");
	assert.equal(stepSettingsTab("cheats", -1), "levels");
	assert.equal(stepSettingsTab("video", -1), "general");
});

test("multiplayer menu lists Online, Split-Screen Co-op (PC), and Back", () => {
	const pc = getMultiplayerMenuLayout(true);
	assert.deepEqual(pc, { onlineIdx: 0, splitScreenIdx: 1, backIdx: 2, count: 3 });
	assert.equal(resolveMultiplayerAction(0, true), "online");
	assert.equal(resolveMultiplayerAction(1, true), "splitscreen");
	assert.equal(resolveMultiplayerAction(2, true), "back");

	const mobile = getMultiplayerMenuLayout(false);
	assert.deepEqual(mobile, { onlineIdx: 0, splitScreenIdx: -1, backIdx: 1, count: 2 });
	assert.equal(resolveMultiplayerAction(0, false), "online");
	assert.equal(resolveMultiplayerAction(1, false), "back");
});

test("stepMenuIndex wraps cleanly in both directions", () => {
	assert.equal(stepMenuIndex(0, "up", 3), 2);
	assert.equal(stepMenuIndex(2, "down", 3), 0);
	assert.equal(stepMenuIndex(1, "left", 3), 0);
	assert.equal(stepMenuIndex(1, "right", 3), 2);
});

test("sanitizeBotCount clamps values to 0..maxBots", () => {
	assert.equal(sanitizeBotCount(0), 0);
	assert.equal(sanitizeBotCount(2), 2);
	assert.equal(sanitizeBotCount(3), 3);
	assert.equal(sanitizeBotCount(9), 3);
	assert.equal(sanitizeBotCount(-2), 0);
	assert.equal(sanitizeBotCount(true), 3);
	assert.equal(sanitizeBotCount(false), 0);
	assert.equal(sanitizeBotCount(3, 2), 2);
});

test("stepOnlineModalNav supports full up/down/left/right navigation across Deathmatch rows and side-by-side actions", () => {
	const dmRows = ["tabs", "mode", "bots", "level", "solo_bots", "create", "close"];

	// Horizontal adjustments on selector rows
	assert.deepEqual(stepOnlineModalNav("tabs", "right", dmRows), { kind: "adjust", row: "tabs", step: 1 });
	assert.deepEqual(stepOnlineModalNav("mode", "left", dmRows), { kind: "adjust", row: "mode", step: -1 });
	assert.deepEqual(stepOnlineModalNav("bots", "right", dmRows), { kind: "adjust", row: "bots", step: 1 });
	assert.deepEqual(stepOnlineModalNav("level", "left", dmRows), { kind: "adjust", row: "level", step: -1 });

	// Side-by-side [solo_bots, create]: left/right toggles between the two buttons
	assert.deepEqual(stepOnlineModalNav("solo_bots", "right", dmRows), { kind: "row", row: "create" });
	assert.deepEqual(stepOnlineModalNav("create", "left", dmRows), { kind: "row", row: "solo_bots" });
	assert.deepEqual(stepOnlineModalNav("solo_bots", "left", dmRows), { kind: "row", row: "create" });

	// Vertical up/down treats [solo_bots, create] as a single visual row
	assert.deepEqual(stepOnlineModalNav("level", "down", dmRows, { lastActionCol: "create" }), { kind: "row", row: "create" });
	assert.deepEqual(stepOnlineModalNav("create", "down", dmRows), { kind: "row", row: "close" });
	assert.deepEqual(stepOnlineModalNav("solo_bots", "down", dmRows), { kind: "row", row: "close" });
	assert.deepEqual(stepOnlineModalNav("create", "up", dmRows), { kind: "row", row: "level" });
	assert.deepEqual(stepOnlineModalNav("close", "up", dmRows, { lastActionCol: "solo_bots" }), { kind: "row", row: "solo_bots" });

	// Single-button rows never dead-end on left/right
	assert.deepEqual(stepOnlineModalNav("close", "right", dmRows), { kind: "row", row: "tabs" });
	assert.deepEqual(stepOnlineModalNav("close", "left", dmRows), { kind: "row", row: "create" });

	// Copy row supports left/right only when copy columns exist
	const lobbyRows = ["copy", "mode", "bots", "bot_diff", "level", "launch", "leave"];
	assert.deepEqual(stepOnlineModalNav("copy", "right", lobbyRows, { hasCopyCols: true }), { kind: "adjust", row: "copy", step: 1 });
	assert.deepEqual(stepOnlineModalNav("bots", "down", lobbyRows), { kind: "row", row: "bot_diff" });
	assert.deepEqual(stepOnlineModalNav("bot_diff", "right", lobbyRows), { kind: "adjust", row: "bot_diff", step: 1 });
	assert.deepEqual(stepOnlineModalNav("bot_diff", "left", lobbyRows), { kind: "adjust", row: "bot_diff", step: -1 });
	assert.deepEqual(stepOnlineModalNav("bot_diff", "down", lobbyRows), { kind: "row", row: "level" });
	assert.deepEqual(stepOnlineModalNav("launch", "right", lobbyRows), { kind: "row", row: "leave" });
	assert.deepEqual(stepOnlineModalNav("leave", "left", lobbyRows), { kind: "row", row: "launch" });

	assert.equal(sanitizeBotDifficulty("easy"), "easy");
	assert.equal(sanitizeBotDifficulty("Extra Angry"), "extra_angry");
	assert.equal(sanitizeBotDifficulty("invalid"), "mild");
});
