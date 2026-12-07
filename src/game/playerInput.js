// src/game/playerInput.js
// Abstract player input contract and controllers driving movement, aiming, and combat actions.

const EMPTY_PLAYER_INPUT = Object.freeze({
	moveX: 0,
	moveZ: 0,
	lookYaw: 0,
	lookPitch: 0,
	fire: false,
	fly: false,
	disengage: false,
	harpoon: false,
	harpoonPad: false,
	slowMo: false,
	execute: false,
	sword: false
});

function createEmptyPlayerInput() {
	return {
		moveX: 0,
		moveZ: 0,
		lookYaw: 0,
		lookPitch: 0,
		fire: false,
		fly: false,
		disengage: false,
		harpoon: false,
		harpoonPad: false,
		slowMo: false,
		execute: false,
		sword: false
	};
}

function clampAxis(v) {
	if (!Number.isFinite(v)) return 0;
	return v < -1 ? -1 : v > 1 ? 1 : v;
}

function finiteOrZero(v) {
	return Number.isFinite(v) ? v : 0;
}

function normalizePlayerInput(raw) {
	if (!raw || typeof raw !== "object") return createEmptyPlayerInput();
	return {
		moveX: clampAxis(raw.moveX),
		moveZ: clampAxis(raw.moveZ),
		lookYaw: finiteOrZero(raw.lookYaw),
		lookPitch: finiteOrZero(raw.lookPitch),
		fire: !!raw.fire,
		fly: !!raw.fly,
		disengage: !!raw.disengage,
		harpoon: !!raw.harpoon,
		harpoonPad: !!raw.harpoonPad,
		slowMo: !!raw.slowMo,
		execute: !!raw.execute,
		sword: !!raw.sword
	};
}

/**
 * Abstract input provider for any Player combatant (human keyboard/mouse/gamepad,
 * remote network player, or AI bot).
 */
class PlayerController {
	constructor(kind = "abstract") {
		this.kind = kind;
	}
	reset() {}
	sampleInput(_player, _dt, _context) {
		return createEmptyPlayerInput();
	}
}

/**
 * Human controller backed by per-frame input snapshots (from InputManager or remote guest packets).
 */
class HumanInputController extends PlayerController {
	constructor() {
		super("human");
		this._current = createEmptyPlayerInput();
	}
	reset() {
		this._current = createEmptyPlayerInput();
	}
	setFrameInput(raw) {
		this._current = normalizePlayerInput(raw);
	}
	sampleInput() {
		return this._current;
	}
}

export {
	EMPTY_PLAYER_INPUT,
	createEmptyPlayerInput,
	normalizePlayerInput,
	PlayerController,
	HumanInputController
};
