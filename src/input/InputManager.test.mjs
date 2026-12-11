import test from "node:test";
import assert from "node:assert/strict";

function makeTarget() {
	const listeners = new Map();
	return {
		addEventListener(type, fn) {
			if (!listeners.has(type)) listeners.set(type, new Set());
			listeners.get(type).add(fn);
		},
		removeEventListener(type, fn) {
			listeners.get(type)?.delete(fn);
		},
		focus() {}
	};
}

function makePad({ index = 0, id = "Xbox 360 Controller (XInput STANDARD GAMEPAD)", mapping = "standard", axes = [0, 0, 0, 0], pressed = [] } = {}) {
	const buttons = Array.from({ length: 17 }, (_, i) => ({
		pressed: pressed.includes(i),
		value: pressed.includes(i) ? 1 : 0
	}));
	const rumbleCalls = [];
	let resetCount = 0;
	return {
		index,
		id,
		connected: true,
		mapping,
		axes,
		buttons,
		vibrationActuator: {
			playEffect(type, params) {
				rumbleCalls.push({ type, params });
			},
			reset() {
				resetCount++;
			}
		},
		_rumbleCalls: rumbleCalls,
		get _resetCount() {
			return resetCount;
		}
	};
}

let mockPads = [];

function setupGlobals() {
	const win = makeTarget();
	const doc = makeTarget();
	doc.hidden = false;
	doc.pointerLockElement = null;
	doc.documentElement = {};
	globalThis.window = win;
	globalThis.document = doc;
	globalThis.localStorage = {
		getItem: () => null,
		setItem: () => {}
	};
	Object.defineProperty(globalThis, "navigator", {
		configurable: true,
		value: {
			getGamepads: () => mockPads
		}
	});
}

setupGlobals();
const { InputManager, bindRumble } = await import("./InputManager.js");
const { EMPTY_INPUT, GameWorld } = await import("../game/world.js");

test("single controller binds to pad1 and polls movement/fire when coopMode is false (Online mode)", () => {
	const allyPad = makePad({
		index: 0,
		id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)",
		axes: [0.8, -0.9, 0.5, 0],
		pressed: [7] // RT = fire
	});
	mockPads = [allyPad];
	const input = new InputManager(makeTarget());
	input.coopMode = false;

	const assigned = input.getAssignedPads();
	assert.equal(assigned.pad1, allyPad);
	assert.equal(assigned.pad2, null);

	const polled = input.poll(0.016);
	assert.ok(polled.moveX > 0.5, `expected moveX > 0.5, got ${polled.moveX}`);
	assert.ok(polled.moveZ > 0.5, `expected moveZ > 0.5, got ${polled.moveZ}`);
	assert.ok(polled.lookYaw < 0, `expected lookYaw < 0, got ${polled.lookYaw}`);
	assert.equal(polled.fire, true);
	assert.equal(input.lastDevice, "pad");
	input.dispose();
});

test("single controller still routes to pad2 in local split-screen (coopMode = true)", () => {
	const pad = makePad({ index: 0, axes: [0, -1, 0, 0] });
	mockPads = [pad];
	const input = new InputManager(makeTarget());
	input.coopMode = true;

	const assigned = input.getAssignedPads();
	assert.equal(assigned.pad1, null);
	assert.equal(assigned.pad2, pad);
	input.dispose();
});

test("standard Xbox controller is prioritized ahead of non-standard virtual HID device", () => {
	const virtualHid = makePad({
		index: 0,
		id: "ASUS ROG Armoury Crate Virtual HID",
		mapping: "",
		axes: [0, 0, 0, 0]
	});
	const xboxPad = makePad({
		index: 1,
		id: "Xbox 360 Controller (XInput STANDARD GAMEPAD)",
		mapping: "standard",
		axes: [0, -1, 0, 0]
	});
	mockPads = [virtualHid, xboxPad];
	const input = new InputManager(makeTarget());
	input.coopMode = false;

	const polled = input.poll(0.016);
	assert.equal(polled.pad, xboxPad);
	assert.ok(polled.moveZ > 0.8);
	input.dispose();
});

test("secondary standard controller claims pad1 immediately when active in non-split-screen mode", () => {
	const idlePad = makePad({ index: 0, id: "Idle Controller 1", axes: [0, 0, 0, 0] });
	const activeAlly = makePad({ index: 1, id: "ROG Ally X Embedded", axes: [0, -0.95, 0, 0], pressed: [7] });
	mockPads = [idlePad, activeAlly];
	const input = new InputManager(makeTarget());
	input.coopMode = false;

	const polled = input.poll(0.016);
	assert.equal(polled.pad, activeAlly);
	assert.ok(polled.moveZ > 0.8);
	assert.equal(polled.fire, true);
	input.dispose();
});

test("InputManager.rumble rejects out-of-range playerIndex slots, tiny magnitudes, and stopRumble resets actuator", () => {
	const pad = makePad({ index: 0 });
	mockPads = [pad];
	const input = new InputManager(makeTarget());
	input.coopMode = false;

	// Bot slots 1, 2, 3 and invalid slots must NEVER fall through to pad1
	input.rumble(0.8, 0.8, 120, 1);
	input.rumble(0.8, 0.8, 120, 2);
	input.rumble(0.8, 0.8, 120, 3);
	input.rumble(0.8, 0.8, 120, -1);
	// Zero/tiny magnitudes or non-positive durations should not fire
	input.rumble(0, 0, 120, 0);
	input.rumble(0.005, 0.005, 120, 0);
	input.rumble(0.5, 0.5, 0, 0);
	assert.equal(pad._rumbleCalls.length, 0);

	// Valid slot 0 rumbles pad1
	input.rumble(0.5, 0.3, 100, 0);
	assert.equal(pad._rumbleCalls.length, 1);

	input.stopRumble();
	assert.equal(pad._resetCount, 1);
	input.dispose();
});

test("bindRumble routes online guest events to local pad1 and ignores host, bot, missing-slot, and non-playing events", () => {
	const guestPad = makePad({ index: 0 });
	mockPads = [guestPad];
	const input = new InputManager(makeTarget());
	input.coopMode = false;

	const handlers = new Map();
	const bus = {
		on(evt, fn) {
			handlers.set(evt, fn);
			return () => handlers.delete(evt);
		},
		emit(evt, payload) {
			handlers.get(evt)?.(payload);
		}
	};
	const world = {
		bus,
		state: "playing",
		coop: true,
		deathmatch: true,
		onlineRole: "guest",
		localSlot: 1,
		player: { id: 0, x: 0, z: 0, alive: true, isBot: false },
		localPlayer: { id: 1, x: 10, z: 10, alive: true, isBot: false },
		players: [
			{ id: 0, x: 0, z: 0, alive: true, isBot: false },
			{ id: 1, x: 10, z: 10, alive: true, isBot: false },
			{ id: 2, x: 50, z: 50, alive: true, isBot: true },
			{ id: 3, x: 60, z: 60, alive: true, isBot: true }
		]
	};

	const unbind = bindRumble(world, input);
	bus.emit("weapon:fire", { playerIndex: 0 }); // host fires -> ignore
	bus.emit("weapon:fire", { playerIndex: 2 }); // bot fires -> ignore
	bus.emit("weapon:fire", {}); // missing playerIndex -> ignore in online/dm
	bus.emit("player:wingFlap", { playerIndex: 3 }); // bot wing flap -> ignore
	bus.emit("player:hurt", { playerIndex: 1, dmg: 0 }); // zero damage -> ignore
	bus.emit("player:land", { playerIndex: 1, speed: 2.0 }); // gentle step -> ignore
	bus.emit("prop:explode", { x: 50, z: 50 }); // far explosion near bot only -> ignore
	assert.equal(guestPad._rumbleCalls.length, 0);

	// Pause/menu state suppresses rumble even for localSlot
	world.state = "paused";
	bus.emit("weapon:fire", { playerIndex: 1 });
	assert.equal(guestPad._rumbleCalls.length, 0);

	// Dead/spectating Deathmatch player suppresses non-death rumble
	world.state = "playing";
	world.players[1].alive = false;
	bus.emit("weapon:fire", { playerIndex: 1 });
	assert.equal(guestPad._rumbleCalls.length, 0);

	// Alive & playing local guest event rumbles guest pad1
	world.players[1].alive = true;
	bus.emit("weapon:fire", { playerIndex: 1 });
	assert.equal(guestPad._rumbleCalls.length, 1);

	unbind();
	input.dispose();
});

test("Local Deathmatch vs 3 bots with zero human input produces zero spurious controller rumbles", () => {
	const p1Pad = makePad({ index: 0 });
	mockPads = [p1Pad];
	const input = new InputManager(makeTarget());
	input.coopMode = false;

	const world = new GameWorld(4242);
	world.setDeathmatch(true, [0], { botCount: 3 });
	world.loadLevel(4, false); // Heaven (lots of bot flying/landing/wingFlap activity!)
	world.state = "playing";
	world.cutscene = null;

	// Place human player safely out of combat line while bots battle & fly around
	const human = world.allPlayers[0];
	human.spawnProtectT = 30;
	human.god = true;

	const unbind = bindRumble(world, input);
	try {
		for (let i = 0; i < 300; i++) {
			world.update(1 / 30, EMPTY_INPUT);
		}
		assert.equal(
			p1Pad._rumbleCalls.length,
			0,
			`expected 0 controller rumbles with zero human input in 4-player Deathmatch vs bots, got ${p1Pad._rumbleCalls.length}`
		);
	} finally {
		unbind();
		input.dispose();
	}
});

test("Online Guest applyNetEvent does not double-emit player:wingFlap or player:land for localSlot", () => {
	const guestPad = makePad({ index: 0 });
	mockPads = [guestPad];
	const input = new InputManager(makeTarget());
	input.coopMode = false;

	const guest = new GameWorld(777);
	guest.onlineRole = "guest";
	guest.localSlot = 1;
	guest.setDeathmatch(true, [0, 1], { botCount: 2 });
	guest.start(1);
	guest.state = "playing";

	const unbind = bindRumble(guest, input);
	try {
		// Host echoes back guest's own wingFlap & land events -> must be suppressed because guest already emitted them locally
		guest.applyNetEvent("player:wingFlap", { playerIndex: 1, x: 0, z: 0 });
		guest.applyNetEvent("player:land", { playerIndex: 1, speed: 12, heavyFlightLand: true, x: 0, z: 0 });
		// Remote host / bot events -> also must NOT rumble guest pad
		guest.applyNetEvent("player:wingFlap", { playerIndex: 0, x: 0, z: 0 });
		guest.applyNetEvent("player:land", { playerIndex: 2, speed: 14, heavyFlightLand: true, x: 0, z: 0 });
		assert.equal(guestPad._rumbleCalls.length, 0);
	} finally {
		unbind();
		input.dispose();
	}
});

