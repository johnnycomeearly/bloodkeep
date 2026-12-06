import test from "node:test";
import assert from "node:assert/strict";
import {
	getTitleMenuLayout,
	getMultiplayerMenuLayout,
	stepMenuIndex,
	resolveTitleAction,
	resolveMultiplayerAction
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
