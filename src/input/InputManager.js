import { ACTION_ORDER, DEFAULT_BINDINGS, PAD2_KEYS, PAD_KEYS, loadSettingsSync, padIndexOf, saveSettings } from "../game/settings.js";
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
	back: false,
	tabPrev: false,
	tabNext: false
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
		this.typingText = false;
		this.sens = .0021;
		this.sensX = 1;
		this.sensY = 1;
		this.padSens = {
			yaw: 3.1,
			pitch: 2.2
		};
		this.padSensMult = 1;
		this.padFriction = 1; // set each frame by the game: <1 slows controller aim over enemies
		this.pad2Friction = 1;
		this.coopMode = false;
		this.invertY = false;
		this.bindings = { ...DEFAULT_BINDINGS };
		this.padIndex = -1;
		this.activePadIndex = -1;
		this.prevPadAct = {};
		this.prevPad2Act = {};
		this.lastDevice = "kbm";
		this.prevPad = {
			start: false,
			a: false,
			b: false,
			y: false,
			lb: false,
			rb: false,
			back: false,
			r3: false
		};
		this.prevPad2 = {
			start: false,
			a: false,
			b: false,
			y: false,
			lb: false,
			rb: false,
			back: false,
			r3: false
		};
		this.padNavDir = {
			x: 0,
			y: 0
		};
		this.padNavTimer = 0;
		this.pad2NavDir = {
			x: 0,
			y: 0
		};
		this.pad2NavTimer = 0;
		this.menuPadState = /* @__PURE__ */ new Map();
		this.edges = emptyEdges();
		this.edges2 = emptyEdges();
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
			if (this.capturingBinding || this.typingText) return;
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
			if (code === "KeyQ" || code === "BracketLeft" || code === "PageUp") this.edges.tabPrev = true;
			if (code === "KeyE" || code === "BracketRight" || code === "PageDown") this.edges.tabNext = true;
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
			if (e.gamepad.index === this.activePadIndex) this.activePadIndex = -1;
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
		this.typingText = false;
		this.edges = emptyEdges();
		this.edges2 = emptyEdges();
		this.padNavDir = {
			x: 0,
			y: 0
		};
		this.padNavTimer = 0;
		this.pad2NavDir = {
			x: 0,
			y: 0
		};
		this.pad2NavTimer = 0;
		for (const st of this.menuPadState.values()) {
			st.navDir.x = 0;
			st.navDir.y = 0;
			st.navTimer = 0;
			st.tabDir = 0;
			st.tabTimer = 0;
		}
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
		this.sensX = Math.max(.4, Math.min(2, Math.round(val * 100) / 100));
		saveSettings({ sensX: this.sensX });
		this.onSettingsChange?.();
	}
	setSensY(val) {
		this.sensY = Math.max(.4, Math.min(2, Math.round(val * 100) / 100));
		saveSettings({ sensY: this.sensY });
		this.onSettingsChange?.();
	}
	setPadSensMult(val) {
		this.padSensMult = Math.max(.4, Math.min(2.2, Math.round(val * 100) / 100));
		saveSettings({ padSensMult: this.padSensMult });
		this.onSettingsChange?.();
	}
	setBinding(action, code) {
		const prevCode = this.bindings[action];
		const next = { ...this.bindings };
		const group = action.startsWith("pad2_") ? PAD2_KEYS : action.startsWith("pad_") ? PAD_KEYS : ACTION_ORDER;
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
		if (typeof window !== "undefined" && window.bloodkeepDesktop?.isFullscreen) {
			return Boolean(window.bloodkeepDesktop.isFullscreen());
		}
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
		if (typeof window !== "undefined" && window.bloodkeepDesktop?.setFullscreen) {
			try {
				return Boolean(await window.bloodkeepDesktop.setFullscreen(true));
			} catch {
				return this.isFullscreen;
			}
		}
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
		if (typeof window !== "undefined" && window.bloodkeepDesktop?.toggleFullscreen) {
			try {
				window.bloodkeepDesktop.toggleFullscreen().catch?.(() => {});
			} catch {}
			return;
		}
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
	getRealPads() {
		const raw = navigator.getGamepads ? navigator.getGamepads() : [];
		const standard = [];
		const other = [];
		for (const p of raw) {
			if (!isRealPad(p)) continue;
			if (p.mapping === "standard") standard.push(p);
			else other.push(p);
		}
		return standard.length && other.length ? standard.concat(other) : (standard.length ? standard : other);
	}
	_hasPadActivity(p) {
		if (!p) return false;
		const [lx, ly] = deadzone(p.axes[0] || 0, p.axes[1] || 0);
		const [rx, ry] = deadzone(p.axes[2] || 0, p.axes[3] || 0);
		if (lx || ly || rx || ry) return true;
		if (p.buttons) {
			for (let i = 0; i < p.buttons.length; i++) {
				const b = p.buttons[i];
				if (b && (b.pressed || b.value > .3)) return true;
			}
		}
		return false;
	}
	_detectActivePad(pads) {
		if (!pads.length) {
			this.activePadIndex = -1;
			return;
		}
		for (const p of pads) {
			if (this._hasPadActivity(p)) {
				this.activePadIndex = p.index;
				return;
			}
		}
		if (this.activePadIndex >= 0 && !pads.some((p) => p.index === this.activePadIndex)) {
			this.activePadIndex = -1;
		}
	}
	getAssignedPads() {
		const pads = this.getRealPads();
		if (!this.coopMode) {
			if (this.activePadIndex >= 0) {
				const active = pads.find((p) => p.index === this.activePadIndex);
				if (active) return { pad1: active, pad2: null };
			}
			return { pad1: pads[0] || null, pad2: null };
		}
		if (pads.length >= 2) return { pad1: pads[0], pad2: pads[1] };
		if (pads.length === 1) return { pad1: null, pad2: pads[0] };
		return { pad1: null, pad2: null };
	}
	get pad() {
		const { pad1 } = this.getAssignedPads();
		if (pad1) {
			this.padIndex = pad1.index;
			return pad1;
		}
		const pads = this.getRealPads();
		if (pads.length) {
			this.padIndex = pads[0].index;
			return pads[0];
		}
		return null;
	}
	get pad2() {
		return this.getAssignedPads().pad2;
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
		const realPads = this.getRealPads();
		if (!this.coopMode && !this.capturingBinding) this._detectActivePad(realPads);
		const { pad1, pad2 } = this.getAssignedPads();
		const pad = pad1;
		// no controller assigned to P1: P1 uses keyboard + mouse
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
			const back = pb("map");
			// map button (default BACK): open / close the fullscreen map
			if (back && !this.prevPad.back) this.edges.map = true;
			this.prevPad.back = back;
			const yBtn = btn(3);
			this.prevPad.y = yBtn;
			const bBtn = btn(1);
			this.prevPad.b = bBtn;
			this.prevPad.lb = lb;
			this.prevPad.rb = rb;
			if (rt || slowMoPad || aBtn || bBtn || yBtn || lb || rb || start || lx || ly || rx || ry) this.lastDevice = "pad";
			if (start && !this.prevPad.start || aBtn && !this.prevPad.a || rt) this.edges.anyPad = true;
			this.prevPad.start = start;
			this.prevPad.a = aBtn;
		}
		const len = Math.hypot(moveX, moveZ);
		if (len > 1) {
			moveX /= len;
			moveZ /= len;
		}
		// Player 2 controller polling (using pad2_* bindings)
		let p2MoveX = 0, p2MoveZ = 0, p2LookYaw = 0, p2LookPitch = 0;
		let p2Fire = false, p2Harpoon = false, p2Fly = false, p2SlowMo = false;
		const p2Edges = this.edges2;
		this.edges2 = emptyEdges();
		if (pad2 && !this.capturingBinding) {
			const btn2 = (idx) => !!(pad2.buttons[idx] && (pad2.buttons[idx].pressed || pad2.buttons[idx].value > .3));
			const [lx2, ly2] = deadzone(pad2.axes[0] || 0, pad2.axes[1] || 0);
			const [rx2, ry2] = deadzone(pad2.axes[2] || 0, pad2.axes[3] || 0);
			const curve2 = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.7);
			if (lx2 || ly2) {
				p2MoveX = lx2;
				p2MoveZ = -ly2;
			}
			if (rx2 || ry2) {
				p2LookYaw = -curve2(rx2) * this.padSens.yaw * this.padSensMult * this.pad2Friction * this.sensX * dt;
				p2LookPitch = (this.invertY ? 1 : -1) * curve2(ry2) * this.padSens.pitch * this.padSensMult * this.pad2Friction * this.sensY * dt;
			}
			const pb2 = (a) => btn2(padIndexOf(b["pad2_" + a]));
			const pad2Edge = (a) => {
				const now = pb2(a);
				const was = this.prevPad2Act[a];
				this.prevPad2Act[a] = now;
				return now && !was;
			};
			p2Fire = pb2("fire");
			p2Harpoon = pb2("harpoon");
			p2Fly = pb2("fly");
			p2SlowMo = pb2("slowMo");
			if (pad2Edge("execute")) p2Edges.execute = true;
			if (pad2Edge("sword")) p2Edges.sword = true;
			if (pad2Edge("disengage")) p2Edges.disengage = true;
			if (pad2Edge("pause")) {
				p2Edges.pause = true;
				this.edges.pause = true;
			}
			const back2 = pb2("map");
			if (back2 && !this.prevPad2.back) p2Edges.map = true;
			this.prevPad2.back = back2;
			const start2 = btn2(9);
			const aBtn2 = btn2(0);
			const rt2 = btn2(7);
			if (start2 && !this.prevPad2.start || aBtn2 && !this.prevPad2.a || rt2) p2Edges.anyPad = true;
			this.prevPad2.start = start2;
			this.prevPad2.a = aBtn2;
		}
		// Unified menu navigation across ALL connected real controllers (works in Solo, Split-Screen Co-op Pause, Online, Settings, End Screens)
		const allPads = this.getRealPads();
		const seenPadIds = /* @__PURE__ */ new Set();
		if (!this.capturingBinding) {
			for (const mp of allPads) {
				seenPadIds.add(mp.index);
				let st = this.menuPadState.get(mp.index);
				if (!st) {
					st = { start: false, a: false, b: false, lb: false, rb: false, navDir: { x: 0, y: 0 }, navTimer: 0, tabDir: 0, tabTimer: 0 };
					this.menuPadState.set(mp.index, st);
				}
				const mBtn = (idx) => !!(mp.buttons[idx] && (mp.buttons[idx].pressed || mp.buttons[idx].value > .3));
				const [mlx, mly] = deadzone(mp.axes[0] || 0, mp.axes[1] || 0);
				const mStart = mBtn(9);
				const mA = mBtn(0);
				const mB = mBtn(1);
				const mLb = mBtn(4);
				const mRb = mBtn(5);
				if (mStart && !st.start) {
					this.edges.confirm = true;
					this.edges.anyPad = true;
				}
				if (mA && !st.a) {
					this.edges.confirm = true;
					this.edges.anyPad = true;
				}
				if (mB && !st.b) this.edges.back = true;
				const mTabDir = (mRb ? 1 : 0) - (mLb ? 1 : 0);
				if (mTabDir !== 0) {
					if (mp === pad) this.lastDevice = "pad";
					if (mTabDir !== st.tabDir) {
						st.tabDir = mTabDir;
						st.tabTimer = .34;
						if (mTabDir < 0) this.edges.tabPrev = true;
						else this.edges.tabNext = true;
					} else {
						st.tabTimer -= dt;
						if (st.tabTimer <= 0) {
							st.tabTimer = .18;
							if (mTabDir < 0) this.edges.tabPrev = true;
							else this.edges.tabNext = true;
						}
					}
				} else {
					st.tabDir = 0;
					st.tabTimer = 0;
				}
				st.start = mStart;
				st.a = mA;
				st.b = mB;
				st.lb = mLb;
				st.rb = mRb;
				const mdUp = mBtn(12) || mly < -.45;
				const mdDown = mBtn(13) || mly > .45;
				const mdLeft = mBtn(14) || mlx < -.45;
				const mdRight = mBtn(15) || mlx > .45;
				const mnx = (mdRight ? 1 : 0) - (mdLeft ? 1 : 0);
				const mny = (mdDown ? 1 : 0) - (mdUp ? 1 : 0);
				if (mnx !== 0 || mny !== 0) {
					if (mp === pad) this.lastDevice = "pad";
					if (mnx !== st.navDir.x || mny !== st.navDir.y) {
						st.navDir.x = mnx;
						st.navDir.y = mny;
						st.navTimer = .32;
						if (mny < 0) this.edges.navUp = true;
						if (mny > 0) this.edges.navDown = true;
						if (mnx < 0) this.edges.navLeft = true;
						if (mnx > 0) this.edges.navRight = true;
					} else {
						st.navTimer -= dt;
						if (st.navTimer <= 0) {
							st.navTimer = .14;
							if (mny < 0) this.edges.navUp = true;
							if (mny > 0) this.edges.navDown = true;
							if (mnx < 0) this.edges.navLeft = true;
							if (mnx > 0) this.edges.navRight = true;
						}
					}
				} else {
					st.navDir.x = 0;
					st.navDir.y = 0;
					st.navTimer = 0;
				}
			}
		}
		for (const k of this.menuPadState.keys()) {
			if (!seenPadIds.has(k)) this.menuPadState.delete(k);
		}
		const len2 = Math.hypot(p2MoveX, p2MoveZ);
		if (len2 > 1) {
			p2MoveX /= len2;
			p2MoveZ /= len2;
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
			pad,
			p2: {
				moveX: p2MoveX,
				moveZ: p2MoveZ,
				lookYaw: p2LookYaw,
				lookPitch: p2LookPitch,
				fly: p2Fly,
				fire: p2Fire,
				harpoon: p2Harpoon,
				harpoonPad: p2Harpoon,
				slowMo: p2SlowMo,
				edges: p2Edges,
				pad: pad2
			}
		};
	}
	rumble(strong, weak, duration, playerIndex = 0) {
		if (playerIndex !== 0 && playerIndex !== 1) return;
		if (playerIndex === 1 && !this.coopMode) return;
		const s = Math.max(0, Math.min(1, Number(strong) || 0));
		const w = Math.max(0, Math.min(1, Number(weak) || 0));
		const dur = Math.max(0, Math.min(1200, Number(duration) || 0));
		if (dur <= 0 || (s <= .01 && w <= .01)) return;
		const { pad1, pad2 } = this.getAssignedPads();
		const pad = playerIndex === 1 ? pad2 : pad1;
		const act = pad && (pad.vibrationActuator || pad.hapticActuators && pad.hapticActuators[0]);
		if (!act) return;
		try {
			if ("playEffect" in act && typeof act.playEffect === "function") act.playEffect("dual-rumble", {
				startDelay: 0,
				duration: dur,
				weakMagnitude: w,
				strongMagnitude: s
			});
			else if (typeof act.pulse === "function") act.pulse(s, dur);
		} catch {}
	}
	stopRumble() {
		const { pad1, pad2 } = this.getAssignedPads();
		for (const pad of [pad1, pad2]) {
			const act = pad && (pad.vibrationActuator || pad.hapticActuators && pad.hapticActuators[0]);
			if (!act) continue;
			try {
				if ("reset" in act && typeof act.reset === "function") act.reset();
				else if ("playEffect" in act && typeof act.playEffect === "function") act.playEffect("dual-rumble", {
					startDelay: 0,
					duration: 1,
					weakMagnitude: 0,
					strongMagnitude: 0
				});
			} catch {}
		}
	}
	dispose() {
		this.stopRumble();
		for (const fn of this.cleanups) fn();
		this.cleanups.length = 0;
	}
};
function bindRumble(world, input) {
	const bus = world.bus;
	const isPlaying = () => !world.state || world.state === "playing";
	const getPlayerBySlot = (idx) => {
		if (Array.isArray(world.allPlayers) && world.allPlayers[idx]) return world.allPlayers[idx];
		if (Array.isArray(world.players)) {
			const found = world.players.find((p) => p && p.id === idx);
			if (found) return found;
		}
		if (idx === 0) return world.player || null;
		if (idx === 1) return world.player2 || null;
		return null;
	};
	const eventSlot = (ev, allowDefaultZero = false) => {
		if (typeof ev?.playerIndex === "number" && Number.isFinite(ev.playerIndex)) return ev.playerIndex;
		if (typeof ev?.player?.id === "number" && Number.isFinite(ev.player.id)) return ev.player.id;
		if (allowDefaultZero && !world.onlineRole && !world.deathmatch && !world.coop) return 0;
		return -1;
	};
	const rumbleFor = (strong, weak, dur, playerIndex, opts = null) => {
		if (!opts?.allowNonPlaying && !isPlaying()) return;
		if (typeof playerIndex !== "number" || !Number.isFinite(playerIndex) || playerIndex < 0) return;
		const idx = Math.floor(playerIndex);
		const pl = getPlayerBySlot(idx);
		if (pl?.isBot) return;
		if (world.deathmatch && !opts?.allowDead && pl && pl.alive === false) return;
		if (world.onlineRole) {
			if (idx !== (world.localSlot || 0)) return;
			input.rumble(strong, weak, dur, 0);
			return;
		}
		if (!world.coop) {
			if (idx !== (world.localSlot || 0)) return;
			input.rumble(strong, weak, dur, 0);
			return;
		}
		if (idx !== 0 && idx !== 1) return;
		input.rumble(strong, weak, dur, idx);
	};
	const rumbleNear = (x, z, maxD, strong, weak, dur) => {
		if (!isPlaying()) return;
		if (typeof x !== "number" || typeof z !== "number" || !Number.isFinite(x) || !Number.isFinite(z)) return;
		const localPlayers = world.onlineRole
			? [world.localPlayer || getPlayerBySlot(world.localSlot || 0) || world.player]
			: world.coop
				? [world.player, world.player2]
				: [world.player];
		for (const pl of localPlayers) {
			if (!pl || pl.alive === false || pl.isBot) continue;
			const k = Math.max(0, 1 - Math.hypot(pl.x - x, pl.z - z) / maxD);
			if (k > .02) rumbleFor(strong * k, weak * k, dur, pl.id || 0);
		}
	};
	const unsubs = [
		bus.on("weapon:fire", (ev) => rumbleFor(.9, .7, 140, eventSlot(ev, true))),
		bus.on("harpoon:fire", (ev) => rumbleFor(.32, .55, 85, eventSlot(ev, true))),
		bus.on("harpoon:hook", (ev) => rumbleFor(.65, .8, 140, eventSlot(ev, true))),
		bus.on("enemy:armorBreak", (ev) => rumbleNear(ev?.x, ev?.z, 12, .45, .65, 110)),
		bus.on("player:hurt", (ev) => {
			const dmg = Number(ev?.dmg);
			if (!(dmg > 0)) return;
			rumbleFor(Math.min(1, .3 + dmg * .03), Math.min(1, .4 + dmg * .03), 160 + dmg * 6, eventSlot(ev, true), { allowDead: true });
		}),
		bus.on("player:ignite", (ev) => rumbleFor(.85, .7, 360, eventSlot(ev, true))),
		bus.on("player:wingStart", (ev) => rumbleFor(.22, .36, 150, eventSlot(ev, true))),
		bus.on("player:wingFlap", (ev) => rumbleFor(.18, .28, 170, eventSlot(ev, true))),
		bus.on("player:die", (ev) => {
			const idx = eventSlot(ev, false);
			if (world.onlineRole || world.deathmatch) {
				if (idx >= 0) rumbleFor(1, 1, 900, idx, { allowNonPlaying: true, allowDead: true });
			} else if (idx >= 0) {
				rumbleFor(1, 1, 900, idx, { allowNonPlaying: true, allowDead: true });
			} else {
				input.rumble(1, 1, 900, 0);
				if (world.coop) input.rumble(1, 1, 900, 1);
			}
		}),
		bus.on("enemy:gib", (ev) => rumbleNear(ev?.x, ev?.z, 14, .8, .5, 260)),
		bus.on("enemy:crash", (e) => rumbleNear(e?.x, e?.z, 16, .9, .3, 320)),
		bus.on("enemy:charge", (e) => rumbleNear(e?.x, e?.z, 12, .4, .2, 500)),
		bus.on("enemy:sever", (ev) => rumbleNear(ev?.x, ev?.z, 8, .35, .5, 110)),
		bus.on("exec:hit", (ev) => {
			const kind = ev?.kind;
			const last = ev?.last;
			rumbleFor(kind === "stomp" ? last ? 1 : .8 : .55, kind === "stomp" ? .6 : .8, kind === "stomp" ? 260 : 120, eventSlot(ev, true));
		}),
		bus.on("player:land", (ev) => {
			const idx = eventSlot(ev, true);
			if (ev?.heavyFlightLand) {
				rumbleFor(Math.min(.9, .48 + (ev.intensity || .6) * .4), .24, 170, idx);
			} else {
				const spd = Number(ev?.speed) || 0;
				if (spd > 4.5) rumbleFor(Math.min(.6, spd * .04), Math.min(.25, spd * .018), 90, idx);
			}
		})
	];
	return () => {
		for (const u of unsubs) u();
	};
}

export { deadzone, emptyEdges, InputManager, bindRumble };
