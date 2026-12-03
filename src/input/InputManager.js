import { ACTION_ORDER, DEFAULT_BINDINGS, PAD_KEYS, loadSettingsSync, padIndexOf, saveSettings } from "../game/settings.js";
// src/input/InputManager.ts
/**
 * Only a real game controller counts. Some USB devices (certain keyboards, headsets, tablets, flight-stick drivers)
 * show up as a "gamepad" with a couple of buttons and drifting axes; they must not switch the game to controller mode.
 */
function isRealPad(p) {
	if (!p || !p.connected) return false;
	return p.mapping === "standard" || p.buttons.length >= 10 && p.axes.length >= 4;
}
function deadzone(x, y) {
	const len = Math.hypot(x, y);
	if (len < .17) return [0, 0];
	const scale = (Math.min(1, len) - .17) / .83 / len;
	return [x * scale, y * scale];
}
var emptyEdges = () => ({
	disengage: false,
	pause: false,
	confirm: false,
	anyPad: false,
	invert: false,
	map: false,
	execute: false,
	sword: false,
	dash: false,
	navUp: false,
	navDown: false,
	navLeft: false,
	navRight: false,
	back: false
});
var InputManager = class {
	constructor(canvas) {
		this.keys = /* @__PURE__ */ new Set();
		this.mouseButtons = /* @__PURE__ */ new Set();
		this.mouseDX = 0;
		this.mouseDY = 0;
		this.locked = false;
		this.everLocked = false;
		this.capturingBinding = false;
		this.sens = .0021;
		this.sensX = 1;
		this.sensY = 1;
		this.padSens = {
			yaw: 3.1,
			pitch: 2.2
		};
		this.padSensMult = 1;
		this.padFriction = 1; // set each frame by the game: <1 slows controller aim over enemies
		this.invertY = false;
		this.bindings = { ...DEFAULT_BINDINGS };
		this.padIndex = -1;
		this.prevPadAct = {};
		this.lastDevice = "kbm";
		this.prevPad = {
			start: false,
			a: false,
			b: false,
			y: false,
			back: false,
			r3: false
		};
		this.padNavDir = {
			x: 0,
			y: 0
		};
		this.padNavTimer = 0;
		this.edges = emptyEdges();
		this.onLockChange = null;
		this.onPadChange = null;
		this.onSettingsChange = null;
		this.cleanups = [];
		this.canvas = canvas;
		this.applySavedSettings(loadSettingsSync());
		this._bind();
	}
	applySavedSettings(saved) {
		this.invertY = saved.invertY;
		this.sens = saved.sens;
		this.sensX = saved.sensX;
		this.sensY = saved.sensY;
		this.padSensMult = saved.padSensMult;
		this.bindings = { ...saved.bindings };
	}
	_isCodeHeld(code) {
		if (code.startsWith("Mouse")) {
			const btn = Number(code.slice(5));
			return this.mouseButtons.has(btn);
		}
		return this.keys.has(code);
	}
	_triggerActionEdge(code) {
		const b = this.bindings;
		if (code === b.pause) this.edges.pause = true;
		if (code === b.execute) this.edges.execute = true;
		if (code === b.sword) this.edges.sword = true;
		if (code === b.disengage) this.edges.disengage = true;
		if (code === b.map) this.edges.map = true;
	}
	_on(target, type, handler) {
		target.addEventListener(type, handler);
		this.cleanups.push(() => target.removeEventListener(type, handler));
	}
	_bind() {
		const normalizeCode = (e) => {
			if (e.code) return e.code;
			const k = e.key;
			if (!k) return "";
			if (k.length === 1) {
				const u = k.toUpperCase();
				if (u >= "A" && u <= "Z") return "Key" + u;
				if (u >= "0" && u <= "9") return "Digit" + u;
				if (u === " ") return "Space";
			}
			return k;
		};
		this._on(window, "keydown", (ev) => {
			const e = ev;
			if (this.capturingBinding) return;
			const code = normalizeCode(e);
			if (!code) return;
			if ([
				"Space",
				"ArrowUp",
				"ArrowDown",
				"ArrowLeft",
				"ArrowRight",
				"Tab"
			].includes(code)) e.preventDefault();
			this.lastDevice = "kbm";
			// Record held state BEFORE repeat early-return so a held movement key recovers immediately after blur/clearInputs.
			this.keys.add(code);
			const b = this.bindings;
			if (code === "ArrowUp" || code === b.forward) this.edges.navUp = true;
			if (code === "ArrowDown" || code === b.backward) this.edges.navDown = true;
			if (code === "ArrowLeft" || code === b.left) this.edges.navLeft = true;
			if (code === "ArrowRight" || code === b.right) this.edges.navRight = true;
			if (e.repeat) return;
			if (code === "Escape") {
				this.edges.pause = true;
				this.edges.back = true;
			}
			if (code === "Backspace") this.edges.back = true;
			if (code === "Enter" || code === "Space") this.edges.confirm = true;
			if (code === "KeyF") this.toggleFullscreen();
			if (code === "KeyI") this.edges.invert = true;
			if (code === "Minus") this.setSensitivity(this.sens * .85);
			if (code === "Equal") this.setSensitivity(this.sens * 1.15);
			this._triggerActionEdge(code);
		});
		this._on(window, "keyup", (ev) => {
			const e = ev;
			const code = normalizeCode(e);
			if (code) this.keys.delete(code);
			if (e.code) this.keys.delete(e.code);
		});
		const clearHeld = () => {
			this.keys.clear();
			this.mouseButtons.clear();
		};
		this._on(window, "blur", clearHeld);
		this._on(document, "visibilitychange", () => {
			if (document.hidden) clearHeld();
		});
		const focusGame = () => {
			try {
				window.focus();
				this.canvas.focus?.({ preventScroll: true });
			} catch {}
		};
		this._on(this.canvas, "pointerdown", focusGame);
		this._on(this.canvas, "mousedown", (ev) => {
			focusGame();
			if (this.capturingBinding) return;
			const e = ev;
			this.mouseButtons.add(e.button);
			this.lastDevice = "kbm";
			this._triggerActionEdge(`Mouse${e.button}`);
		});
		this._on(this.canvas, "contextmenu", (ev) => ev.preventDefault());
		this._on(window, "mouseup", (ev) => {
			const e = ev;
			this.mouseButtons.delete(e.button);
		});
		this._on(window, "mousemove", (ev) => {
			const e = ev;
			if (this.locked && !this.capturingBinding) {
				this.mouseDX += e.movementX;
				this.mouseDY += e.movementY;
				this.lastDevice = "kbm";
			} else if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) this.lastDevice = "kbm"; // moving the mouse = using the mouse
		});
		this._on(document, "pointerlockchange", () => {
			const nowLocked = document.pointerLockElement === this.canvas;
			if (nowLocked) this.everLocked = true;
			this.locked = nowLocked;
			if (!nowLocked) this.mouseButtons.clear();
			this.onLockChange?.(nowLocked);
		});
		this._on(window, "gamepadconnected", (ev) => {
			const e = ev;
			if (!isRealPad(e.gamepad)) return;
			this.padIndex = e.gamepad.index;
			this.lastDevice = "pad";
			this.onPadChange?.(true, e.gamepad.id);
		});
		this._on(window, "gamepaddisconnected", (ev) => {
			const e = ev;
			if (e.gamepad.index === this.padIndex) {
				this.padIndex = -1;
				this.onPadChange?.(false, e.gamepad.id);
			}
		});
	}
	clearInputs() {
		this.keys.clear();
		this.mouseButtons.clear();
		this.mouseDX = 0;
		this.mouseDY = 0;
		this.edges = emptyEdges();
		this.padNavDir = {
			x: 0,
			y: 0
		};
		this.padNavTimer = 0;
	}
	setInvertY(invert) {
		this.invertY = invert;
		saveSettings({ invertY: invert });
		this.onSettingsChange?.();
	}
	setSensitivity(val) {
		this.sens = Math.max(5e-4, Math.min(.008, val));
		saveSettings({ sens: this.sens });
		this.onSettingsChange?.();
	}
	setSensX(val) {
		this.sensX = Math.max(.4, Math.min(2, Math.round(val * 20) / 20));
		saveSettings({ sensX: this.sensX });
		this.onSettingsChange?.();
	}
	setSensY(val) {
		this.sensY = Math.max(.4, Math.min(2, Math.round(val * 20) / 20));
		saveSettings({ sensY: this.sensY });
		this.onSettingsChange?.();
	}
	setPadSensMult(val) {
		this.padSensMult = Math.max(.4, Math.min(2.2, Math.round(val * 20) / 20));
		saveSettings({ padSensMult: this.padSensMult });
		this.onSettingsChange?.();
	}
	setBinding(action, code) {
		const prevCode = this.bindings[action];
		const next = { ...this.bindings };
		const group = action.startsWith("pad_") ? PAD_KEYS : ACTION_ORDER;
		for (const other of group) if (other !== action && next[other] === code) next[other] = prevCode;
		next[action] = code;
		this.bindings = next;
		saveSettings({ bindings: this.bindings });
		this.onSettingsChange?.();
		return { ...this.bindings };
	}
	resetBindings() {
		this.bindings = { ...DEFAULT_BINDINGS };
		saveSettings({ bindings: this.bindings });
		this.onSettingsChange?.();
		return { ...this.bindings };
	}
	get isFullscreen() {
		const doc = document;
		return !!(document.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement);
	}
	/** Is a controller plugged in (and seen by the browser)? */
	hasPad() {
		const pads = navigator.getGamepads ? navigator.getGamepads() : [];
		for (const p of pads) if (isRealPad(p)) return true;
		return false;
	}
	async enterFullscreen() {
		if (this.isFullscreen) return true;
		const el = document.documentElement;
		const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
		if (!fn) return false;
		try {
			const res = fn === el.requestFullscreen ? fn.call(el, { navigationUI: "hide" }) : fn.call(el);
			if (res && typeof res.then === "function") await res;
			return this.isFullscreen;
		} catch {
			if (fn === el.requestFullscreen) try {
				const res = fn.call(el);
				if (res && typeof res.then === "function") await res;
				return this.isFullscreen;
			} catch {
				return false;
			}
			return false;
		}
	}
	toggleFullscreen() {
		const doc = document;
		if (this.isFullscreen) {
			const exitFn = document.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
			try {
				const res = exitFn?.call(document);
				if (res && typeof res.catch === "function") res.catch(() => {});
			} catch {}
		} else this.enterFullscreen();
	}
	requestLock() {
		try {
			(this.canvas.requestPointerLock?.())?.catch?.(() => {});
		} catch {}
	}
	releaseLock() {
		if (document.pointerLockElement) document.exitPointerLock();
	}
	get pad() {
		const pads = navigator.getGamepads ? navigator.getGamepads() : [];
		if (this.padIndex >= 0 && isRealPad(pads[this.padIndex])) return pads[this.padIndex];
		for (const p of pads) if (isRealPad(p)) {
			this.padIndex = p.index;
			return p;
		}
		return null;
	}
	poll(dt) {
		const b = this.bindings;
		const keys = this.keys;
		let moveX = (this._isCodeHeld(b.right) || keys.has("ArrowRight") ? 1 : 0) - (this._isCodeHeld(b.left) || keys.has("ArrowLeft") ? 1 : 0);
		let moveZ = (this._isCodeHeld(b.forward) || keys.has("ArrowUp") ? 1 : 0) - (this._isCodeHeld(b.backward) || keys.has("ArrowDown") ? 1 : 0);
		let lookYaw = -this.mouseDX * this.sens * this.sensX;
		let lookPitch = (this.invertY ? 1 : -1) * this.mouseDY * this.sens * this.sensY;
		this.mouseDX = 0;
		this.mouseDY = 0;
		let harpoon = this._isCodeHeld(b.harpoon);
		let fly = this._isCodeHeld(b.fly);
		let fire = this._isCodeHeld(b.fire);
		let slowMo = this._isCodeHeld(b.slowMo);
		let harpoonPad = false;
		const pad = this.pad;
		// no controller plugged in: always keyboard + mouse
		if (!pad) this.lastDevice = "kbm";
		if (pad && !this.capturingBinding) {
			const btn = (idx) => !!(pad.buttons[idx] && (pad.buttons[idx].pressed || pad.buttons[idx].value > .3));
			const [lx, ly] = deadzone(pad.axes[0] || 0, pad.axes[1] || 0);
			const [rx, ry] = deadzone(pad.axes[2] || 0, pad.axes[3] || 0);
			const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.7);
			if (lx || ly) {
				moveX += lx;
				moveZ += -ly;
				this.lastDevice = "pad";
			}
			if (rx || ry) {
				lookYaw += -curve(rx) * this.padSens.yaw * this.padSensMult * this.padFriction * this.sensX * dt;
				lookPitch += (this.invertY ? 1 : -1) * curve(ry) * this.padSens.pitch * this.padSensMult * this.padFriction * this.sensY * dt;
				this.lastDevice = "pad";
			}
			const rt = btn(7);
			const rb = btn(5);
			const lb = btn(4);
			const pb = (a) => btn(padIndexOf(b["pad_" + a]));
			const slowMoPad = pb("slowMo");
			slowMo = slowMo || slowMoPad;
			const padEdge = (a) => {
				const now = pb(a);
				const was = this.prevPadAct[a];
				this.prevPadAct[a] = now;
				return now && !was;
			};
			fire = fire || pb("fire");
			harpoonPad = pb("harpoon");
			harpoon = harpoon || harpoonPad;
			fly = fly || pb("fly");
			if (padEdge("execute")) this.edges.execute = true;
			if (padEdge("sword")) this.edges.sword = true;
			if (padEdge("disengage")) this.edges.disengage = true;
			if (padEdge("pause")) this.edges.pause = true;
			const start = btn(9);
			const aBtn = btn(0);
			if (start && !this.prevPad.start) this.edges.confirm = true;
			if (aBtn && !this.prevPad.a) this.edges.confirm = true;
			const back = pb("map");
			// map button (default BACK): open / close the fullscreen map
			if (back && !this.prevPad.back) this.edges.map = true;
			this.prevPad.back = back;
			const yBtn = btn(3);
			this.prevPad.y = yBtn;
			const bBtn = btn(1);
			if (bBtn && !this.prevPad.b) this.edges.back = true;
			this.prevPad.b = bBtn;
			const dUp = btn(12) || ly < -.55;
			const dDown = btn(13) || ly > .55;
			const dLeft = btn(14) || lx < -.55;
			const nx = (btn(15) || lx > .55 ? 1 : 0) - (dLeft ? 1 : 0);
			const ny = (dDown ? 1 : 0) - (dUp ? 1 : 0);
			if (nx !== 0 || ny !== 0) {
				this.lastDevice = "pad";
				if (nx !== this.padNavDir.x || ny !== this.padNavDir.y) {
					this.padNavDir.x = nx;
					this.padNavDir.y = ny;
					this.padNavTimer = .34;
					if (ny < 0) this.edges.navUp = true;
					if (ny > 0) this.edges.navDown = true;
					if (nx < 0) this.edges.navLeft = true;
					if (nx > 0) this.edges.navRight = true;
				} else {
					this.padNavTimer -= dt;
					if (this.padNavTimer <= 0) {
						this.padNavTimer = .14;
						if (ny < 0) this.edges.navUp = true;
						if (ny > 0) this.edges.navDown = true;
						if (nx < 0) this.edges.navLeft = true;
						if (nx > 0) this.edges.navRight = true;
					}
				}
			} else {
				this.padNavDir.x = 0;
				this.padNavDir.y = 0;
				this.padNavTimer = 0;
			}
			if (rt || slowMoPad || aBtn || bBtn || yBtn || start || lx || ly || rx || ry) this.lastDevice = "pad";
			if (start && !this.prevPad.start || aBtn && !this.prevPad.a || rt) this.edges.anyPad = true;
			this.prevPad.start = start;
			this.prevPad.a = aBtn;
		}
		const len = Math.hypot(moveX, moveZ);
		if (len > 1) {
			moveX /= len;
			moveZ /= len;
		}
		const edges = this.edges;
		this.edges = emptyEdges();
		return {
			moveX,
			moveZ,
			lookYaw,
			lookPitch,
			fly,
			fire,
			harpoon,
			harpoonPad,
			slowMo,
			edges,
			pad
		};
	}
	rumble(strong, weak, duration) {
		const pad = this.pad;
		const act = pad && (pad.vibrationActuator || pad.hapticActuators && pad.hapticActuators[0]);
		if (!act) return;
		try {
			if ("playEffect" in act && typeof act.playEffect === "function") act.playEffect("dual-rumble", {
				startDelay: 0,
				duration,
				weakMagnitude: Math.min(1, weak),
				strongMagnitude: Math.min(1, strong)
			});
			else if (typeof act.pulse === "function") act.pulse(Math.min(1, strong), duration);
		} catch {}
	}
	dispose() {
		for (const fn of this.cleanups) fn();
		this.cleanups.length = 0;
	}
};
function bindRumble(world, input) {
	const bus = world.bus;
	const falloff = (x, z, maxD) => Math.max(0, 1 - Math.hypot(world.player.x - x, world.player.z - z) / maxD);
	const unsubs = [
		bus.on("weapon:fire", () => input.rumble(.9, .7, 140)),
		bus.on("harpoon:fire", () => input.rumble(.32, .55, 85)),
		bus.on("harpoon:hook", () => input.rumble(.65, .8, 140)),
		bus.on("enemy:armorBreak", ({ x, z }) => {
			const k = falloff(x, z, 12);
			if (k > 0) input.rumble(.45 * k, .65 * k, 110);
		}),
		bus.on("player:hurt", ({ dmg }) => input.rumble(Math.min(1, .3 + dmg * .03), Math.min(1, .4 + dmg * .03), 160 + dmg * 6)),
		bus.on("player:wingStart", () => input.rumble(.22, .36, 150)),
		bus.on("player:wingFlap", () => input.rumble(.18, .28, 170)),
		bus.on("player:die", () => input.rumble(1, 1, 900)),
		bus.on("enemy:gib", ({ x, z }) => {
			const k = falloff(x, z, 14);
			if (k > 0) input.rumble(.8 * k, .5 * k, 260);
		}),
		bus.on("enemy:crash", (e) => {
			const k = falloff(e.x, e.z, 16);
			if (k > 0) input.rumble(.9 * k, .3 * k, 320);
		}),
		bus.on("enemy:charge", (e) => {
			const k = falloff(e.x, e.z, 12);
			if (k > 0) input.rumble(.4 * k, .2 * k, 500);
		}),
		bus.on("enemy:sever", ({ x, z }) => {
			const k = falloff(x, z, 8);
			if (k > 0) input.rumble(.35 * k, .5 * k, 110);
		}),
		bus.on("exec:hit", ({ kind, last }) => input.rumble(kind === "stomp" ? last ? 1 : .8 : .55, kind === "stomp" ? .6 : .8, kind === "stomp" ? 260 : 120)),
		bus.on("player:land", ({ speed }) => input.rumble(Math.min(.6, speed * .04), .1, 90))
	];
	return () => {
		for (const u of unsubs) u();
	};
}

export { deadzone, emptyEdges, InputManager, bindRumble };
