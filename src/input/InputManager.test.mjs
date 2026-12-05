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
			}
		},
		_rumbleCalls: rumbleCalls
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

test("bindRumble routes online guest events to local pad1 and ignores host events", () => {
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
		coop: true,
		onlineRole: "guest",
		localSlot: 1,
		player: { id: 0, x: 0, z: 0 },
		localPlayer: { id: 1, x: 10, z: 10 },
		players: [{ id: 0, x: 0, z: 0 }, { id: 1, x: 10, z: 10 }]
	};

	const unbind = bindRumble(world, input);
	bus.emit("weapon:fire", { playerIndex: 0 }); // host fires -> should NOT rumble guest
	assert.equal(guestPad._rumbleCalls.length, 0);

	bus.emit("weapon:fire", { playerIndex: 1 }); // guest fires -> SHOULD rumble guest pad1
	assert.equal(guestPad._rumbleCalls.length, 1);

	unbind();
	input.dispose();
});
