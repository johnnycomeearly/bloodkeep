import { Audio } from "three";
import { Shotgun } from "./weapon.js";
// src/game/settings.ts
var ACTION_ORDER = [
	"forward",
	"backward",
	"left",
	"right",
	"fire",
	"harpoon",
	"fly",
	"execute",
	"sword",
	"disengage",
	"map",
	"pause",
	"slowMo"
];
var PAD_ACTIONS = [
	"fire",
	"harpoon",
	"fly",
	"execute",
	"sword",
	"disengage",
	"map",
	"pause",
	"slowMo"
];
var PAD_KEYS = PAD_ACTIONS.map((a) => "pad_" + a);
var PAD2_KEYS = PAD_ACTIONS.map((a) => "pad2_" + a);
var ALL_BIND_KEYS = [...ACTION_ORDER, ...PAD_KEYS, ...PAD2_KEYS];
var ACTION_LABELS = {
	forward: "Move Forward",
	backward: "Move Backward",
	left: "Strafe Left",
	right: "Strafe Right",
	fire: "Fire Shotgun",
	harpoon: "Fire Harpoon",
	fly: "Fly (Hold)",
	execute: "Execute / Assassinate",
	sword: "Sword Swing / Block",
	disengage: "Release Harpoon",
	map: "Open Map",
	pause: "Pause",
	slowMo: "Slow Motion"
};
var DEFAULT_BINDINGS = {
	forward: "KeyW",
	backward: "KeyS",
	left: "KeyA",
	right: "KeyD",
	fire: "Mouse0",
	harpoon: "Mouse2",
	fly: "ShiftLeft",
	execute: "KeyQ",
	sword: "KeyE",
	disengage: "KeyB",
	map: "KeyN",
	pause: "KeyP",
	slowMo: "ControlLeft",
	pad_fire: "Pad7",
	pad_harpoon: "Pad5",
	pad_fly: "Pad4",
	pad_execute: "Pad11",
	pad_sword: "Pad2",
	pad_disengage: "Pad1",
	pad_map: "Pad8",
	pad_pause: "Pad9",
	pad_slowMo: "Pad6",
	pad2_fire: "Pad7",
	pad2_harpoon: "Pad5",
	pad2_fly: "Pad4",
	pad2_execute: "Pad11",
	pad2_sword: "Pad2",
	pad2_disengage: "Pad1",
	pad2_map: "Pad8",
	pad2_pause: "Pad9",
	pad2_slowMo: "Pad6"
};
function padIndexOf(code) {
	const n = typeof code === "string" && code.startsWith("Pad") ? Number(code.slice(3)) : -1;
	return Number.isInteger(n) ? n : -1;
}
var PAD_NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "BACK", "START", "L3", "R3", "D-UP", "D-DOWN", "D-LEFT", "D-RIGHT", "HOME"];
function formatBindLabel(code) {
	if (code.startsWith("Pad")) return "PAD " + (PAD_NAMES[padIndexOf(code)] ?? code.slice(3));
	if (code === "Mouse0") return "LMB";
	if (code === "Mouse1") return "MMB";
	if (code === "Mouse2") return "RMB";
	if (code === "Mouse3") return "MB4";
	if (code === "Mouse4") return "MB5";
	if (code === "Space") return "SPACE";
	if (code === "ShiftLeft" || code === "ShiftRight") return "SHIFT";
	if (code === "ControlLeft" || code === "ControlRight") return "CTRL";
	if (code === "AltLeft" || code === "AltRight") return "ALT";
	if (code === "Escape") return "ESC";
	if (code === "Tab") return "TAB";
	if (code === "Enter") return "ENTER";
	if (code === "Backspace") return "BKSP";
	if (code.startsWith("Key")) return code.slice(3).toUpperCase();
	if (code.startsWith("Digit")) return code.slice(5);
	if (code.startsWith("Arrow")) return code.slice(5).toUpperCase();
	return code.toUpperCase();
}
var STORAGE_KEY = "bloodkeep.settings.v1";
var WINDOW_NAME_PREFIX = "__bloodkeep_settings__:";
var COOKIE_NAME = "bloodkeep_settings";
var IDB_NAME = "bloodkeep-settings-db";
var IDB_STORE = "settings";
var IDB_KEY = "player";
/**
 * Internal resolution choices (how many pixel rows the 3D view is drawn with, then stretched to the screen).
 * "auto" = the old behaviour: 240 rows with the PS1 look on, 400 with it off. "native" = the screen's own pixels.
 */
var RES_OPTIONS = [
	{ id: "auto", label: "AUTO" },
	{ id: "240", label: "240P", h: 240 },
	{ id: "360", label: "360P", h: 360 },
	{ id: "480", label: "480P", h: 480 },
	{ id: "720", label: "720P", h: 720 },
	{ id: "1080", label: "1080P", h: 1080 },
	{ id: "native", label: "NATIVE" }
];
function isMobileDevice() {
	if (typeof navigator === "undefined") return false;
	if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Windows Phone/i.test(navigator.userAgent || "")) return true;
	if (navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1) return true;
	return false;
}
var _cachedDiscreteGpu = null;
function classifyDiscreteGpu(rendererStr) {
	if (typeof rendererStr !== "string") return false;
	const s = rendererStr.trim();
	if (!s) return false;
	// Reject software / virtual / masked / mobile / integrated SoC GPUs
	if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic|Mesa OffScreen|WARP|GDI Generic|WebKit WebGL|Mozilla/i.test(s)) return false;
	if (/Apple\s*(M\d|A\d|GPU)|Adreno|Mali|Immortalis|PowerVR|Tegra|VideoCore|Vivante|Qualcomm/i.test(s)) return false;
	// Reject integrated AMD APUs (e.g., "AMD Radeon(TM) Graphics", Vega 3-11, 610M/660M/680M/740M/760M/780M/880M/890M, codenames)
	if (/Radeon(?:\s*\(TM\)|\s*™)?\s*Graphics\b|Vega\s*(?:[3-9]|1[01])\b|Radeon(?:\s*\(TM\)|\s*™)?\s*(?:610|660|680|740|760|780|880|890)M\b|Radeon(?:\s*\(TM\)|\s*™)?\s*R[2-7]\s*Graphics|Renoir|Cezanne|Barcelo|Rembrandt|Phoenix|Hawk Point|Strix|Picasso|Raven|Lucienne|Mendocino|Van Gogh|Kaveri|Carrizo|Bristol Ridge|Kabini|Mullins|Beema|Raphael|Granite Ridge/i.test(s)) return false;
	// Positively match discrete GPUs only (NVIDIA, discrete AMD Radeon/FirePro, discrete Intel Arc A/B-series)
	if (/\b(?:NVIDIA|GeForce|RTX|GTX|Quadro|TITAN|Tesla)\b/i.test(s)) return true;
	if (/\b(?:Radeon(?:\s*\(TM\)|\s*™)?\s*(?:RX|PRO|VII|R9|Fury|HD\s*\d{4}|Vega\s*(?:56|64))|FirePro)\b/i.test(s)) return true;
	if (/\bIntel\b.*\bArc(?:\s*\(TM\)|\s*™)?\s*(?:Pro\s*)?[AB]\d{2,3}M?\b/i.test(s)) return true;
	return false;
}
function hasDiscreteGpu() {
	if (_cachedDiscreteGpu !== null) return _cachedDiscreteGpu;
	if (typeof document === "undefined" || isMobileDevice()) {
		_cachedDiscreteGpu = false;
		return false;
	}
	let result = false;
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl2", { powerPreference: "high-performance", failIfMajorPerformanceCaveat: true })
			|| canvas.getContext("webgl", { powerPreference: "high-performance", failIfMajorPerformanceCaveat: true })
			|| canvas.getContext("webgl2", { powerPreference: "high-performance" })
			|| canvas.getContext("webgl", { powerPreference: "high-performance" });
		if (gl) {
			const dbg = gl.getExtension("WEBGL_debug_renderer_info");
			const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : String(gl.getParameter(gl.RENDERER) || "");
			result = classifyDiscreteGpu(renderer);
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		}
	} catch {
		result = false;
	}
	_cachedDiscreteGpu = result;
	return result;
}
function defaultSettings() {
	return {
		sens: .0021,
		sensX: 1,
		sensY: 1,
		padSensMult: 1,
		invertY: false,
		muted: false,
		audioVolume: 1,
		musicVolume: .75,
		shadowsEnabled: hasDiscreteGpu(),
		shadowsUserSet: false,
		godMode: false,
		infAmmo: false,
		infHealth: false,
		infFly: false,
		infSlowMo: false,
		renderRes: "auto",
		brightness: .7,
		antialias: false,
		splitLayout: "horizontal",
		bindings: { ...DEFAULT_BINDINGS },
		bindingsVersion: 2
	};
}
function clamp$1(v, lo, hi) {
	return Math.max(lo, Math.min(hi, v));
}
function sanitize(raw, base = defaultSettings()) {
	if (!raw || typeof raw !== "object") return base;
	const obj = raw;
	const savedBindingsVersion = typeof obj.bindingsVersion === "number" && Number.isFinite(obj.bindingsVersion) ? obj.bindingsVersion : 1;
	const out = {
		...base,
		bindings: { ...base.bindings }
	};
	if (typeof obj.sens === "number" && Number.isFinite(obj.sens)) out.sens = clamp$1(obj.sens, 5e-4, .008);
	if (typeof obj.sensX === "number" && Number.isFinite(obj.sensX)) out.sensX = clamp$1(Math.round(obj.sensX * 100) / 100, .4, 2);
	if (typeof obj.sensY === "number" && Number.isFinite(obj.sensY)) out.sensY = clamp$1(Math.round(obj.sensY * 100) / 100, .4, 2);
	if (typeof obj.padSensMult === "number" && Number.isFinite(obj.padSensMult)) out.padSensMult = clamp$1(Math.round(obj.padSensMult * 100) / 100, .4, 2.2);
	if (typeof obj.invertY === "boolean") out.invertY = obj.invertY;
	if (typeof obj.muted === "boolean") out.muted = obj.muted;
	if (typeof obj.audioVolume === "number" && Number.isFinite(obj.audioVolume)) out.audioVolume = clamp$1(Math.round(obj.audioVolume * 100) / 100, 0, 1);
	else if (obj.muted === true) out.audioVolume = 0;
	if (typeof obj.musicVolume === "number" && Number.isFinite(obj.musicVolume)) out.musicVolume = clamp$1(Math.round(obj.musicVolume * 100) / 100, 0, 1);
	if (obj.shadowsUserSet === true && typeof obj.shadowsEnabled === "boolean") {
		out.shadowsEnabled = obj.shadowsEnabled;
		out.shadowsUserSet = true;
	}
	if (typeof obj.godMode === "boolean") out.godMode = obj.godMode;
	if (typeof obj.infAmmo === "boolean") out.infAmmo = obj.infAmmo;
	if (typeof obj.infHealth === "boolean") out.infHealth = obj.infHealth;
	if (typeof obj.infFly === "boolean") out.infFly = obj.infFly;
	if (typeof obj.infSlowMo === "boolean") out.infSlowMo = obj.infSlowMo;
	if (RES_OPTIONS.some((o) => o.id === obj.renderRes)) out.renderRes = obj.renderRes;
	if (typeof obj.brightness === "number" && Number.isFinite(obj.brightness)) out.brightness = clamp$1(Math.round(obj.brightness * 100) / 100, .5, 2);
	if (typeof obj.antialias === "boolean") out.antialias = obj.antialias;
	if (obj.splitLayout === "horizontal" || obj.splitLayout === "vertical") out.splitLayout = obj.splitLayout;
	if (obj.bindings && typeof obj.bindings === "object") {
		const rawB = obj.bindings;
		for (const action of ALL_BIND_KEYS) {
			const val = rawB[action] ?? (action === "harpoon" ? rawB.shield : void 0);
			if (typeof val === "string" && val.length > 0 && val.length <= 24) out.bindings[action] = val;
		}
	}
	// old controller defaults: sword was LB and fly was LT; move them to X and LB once
	if (savedBindingsVersion < 2) {
		if (out.bindings.pad_sword === "Pad4") out.bindings.pad_sword = "Pad2";
		if (out.bindings.pad_fly === "Pad6") out.bindings.pad_fly = "Pad4";
	}
	out.bindingsVersion = 2;
	return out;
}
function readLegacyLocalStorage(base) {
	if (typeof localStorage === "undefined") return {
		found: false,
		settings: base
	};
	try {
		let found = false;
		const out = {
			...base,
			bindings: { ...base.bindings }
		};
		const inv = localStorage.getItem("bloodkeep.invertY");
		if (inv === "0" || inv === "1") {
			out.invertY = inv === "1";
			found = true;
		}
		const sens = Number(localStorage.getItem("bloodkeep.sens"));
		if (Number.isFinite(sens) && sens >= 5e-4 && sens <= .008) {
			out.sens = sens;
			found = true;
		}
		const sensX = Number(localStorage.getItem("bloodkeep.sensX"));
		if (Number.isFinite(sensX) && sensX >= .4 && sensX <= 2) {
			out.sensX = sensX;
			found = true;
		}
		const sensY = Number(localStorage.getItem("bloodkeep.sensY"));
		if (Number.isFinite(sensY) && sensY >= .4 && sensY <= 2) {
			out.sensY = sensY;
			found = true;
		}
		const padSens = Number(localStorage.getItem("bloodkeep.padSensMult"));
		if (Number.isFinite(padSens) && padSens >= .4 && padSens <= 2.2) {
			out.padSensMult = padSens;
			found = true;
		}
		const muted = localStorage.getItem("bloodkeep.muted");
		if (muted === "0" || muted === "1") {
			out.muted = muted === "1";
			if (out.muted) out.audioVolume = 0;
			found = true;
		}
		const audioVol = Number(localStorage.getItem("bloodkeep.audioVolume"));
		if (Number.isFinite(audioVol) && audioVol >= 0 && audioVol <= 1) {
			out.audioVolume = clamp$1(Math.round(audioVol * 100) / 100, 0, 1);
			out.muted = out.audioVolume <= 0;
			found = true;
		}
		const rawBinds = localStorage.getItem("bloodkeep.bindings");
		if (rawBinds) {
			const parsed = JSON.parse(rawBinds);
			for (const action of ALL_BIND_KEYS) {
				const val = parsed[action];
				if (typeof val === "string" && val.length > 0 && val.length <= 24) {
					out.bindings[action] = val;
					found = true;
				}
			}
		}
		return {
			found,
			settings: out
		};
	} catch {
		return {
			found: false,
			settings: base
		};
	}
}
function readCookie() {
	if (typeof document === "undefined" || !document.cookie) return null;
	try {
		const parts = document.cookie.split(";");
		for (const part of parts) {
			const idx = part.indexOf("=");
			if (idx === -1) continue;
			if (part.slice(0, idx).trim() === COOKIE_NAME) return JSON.parse(decodeURIComponent(part.slice(idx + 1).trim()));
		}
	} catch {}
	return null;
}
function writeCookie(settings) {
	if (typeof document === "undefined" || typeof window === "undefined") return;
	if (window.location.protocol === "file:") return;
	try {
		const encoded = encodeURIComponent(JSON.stringify(settings));
		document.cookie = `${COOKIE_NAME}=${encoded}; max-age=31536000; path=/; SameSite=Lax`;
	} catch {}
}
function readWindowName() {
	if (typeof window === "undefined") return null;
	try {
		if (typeof window.name === "string" && window.name.startsWith(WINDOW_NAME_PREFIX)) return JSON.parse(window.name.slice(23));
	} catch {}
	return null;
}
function writeWindowName(settings) {
	if (typeof window === "undefined") return;
	try {
		window.name = WINDOW_NAME_PREFIX + JSON.stringify(settings);
	} catch {}
}
function openSettingsDb() {
	if (typeof indexedDB === "undefined") return Promise.resolve(null);
	return new Promise((resolve) => {
		try {
			const req = indexedDB.open(IDB_NAME, 1);
			req.onupgradeneeded = () => {
				const db = req.result;
				if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
			};
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
}
async function readIndexedDb() {
	const db = await openSettingsDb();
	if (!db) return null;
	return new Promise((resolve) => {
		try {
			const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(IDB_KEY);
			req.onsuccess = () => {
				db.close();
				resolve(req.result ?? null);
			};
			req.onerror = () => {
				db.close();
				resolve(null);
			};
		} catch {
			db.close();
			resolve(null);
		}
	});
}
async function writeIndexedDb(settings) {
	const db = await openSettingsDb();
	if (!db) return;
	return new Promise((resolve) => {
		try {
			const tx = db.transaction(IDB_STORE, "readwrite");
			tx.objectStore(IDB_STORE).put(settings, IDB_KEY);
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => {
				db.close();
				resolve();
			};
		} catch {
			db.close();
			resolve();
		}
	});
}
var cachedSettings = null;
var loadedFromSyncStore = false;
function loadSettingsSync() {
	if (cachedSettings) return {
		...cachedSettings,
		bindings: { ...cachedSettings.bindings }
	};
	let settings = defaultSettings();
	let found = false;
	if (typeof localStorage !== "undefined") try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) {
			settings = sanitize(JSON.parse(raw), settings);
			found = true;
		}
	} catch {}
	if (!found) {
		const legacy = readLegacyLocalStorage(settings);
		if (legacy.found) {
			settings = legacy.settings;
			found = true;
		}
	}
	if (!found) {
		const ck = readCookie();
		if (ck) {
			settings = sanitize(ck, settings);
			found = true;
		}
	}
	if (!found) {
		const wn = readWindowName();
		if (wn) {
			settings = sanitize(wn, settings);
			found = true;
		}
	}
	loadedFromSyncStore = found;
	cachedSettings = settings;
	return {
		...settings,
		bindings: { ...settings.bindings }
	};
}
async function hydrateSettingsFromIndexedDb() {
	if (loadedFromSyncStore) return null;
	const raw = await readIndexedDb();
	if (!raw) return null;
	const restored = sanitize(raw, defaultSettings());
	cachedSettings = restored;
	loadedFromSyncStore = true;
	saveSettings(restored);
	return {
		...restored,
		bindings: { ...restored.bindings }
	};
}
function saveSettings(partial) {
	const current = loadSettingsSync();
	const next = sanitize({
		...current,
		...partial,
		bindings: partial.bindings ? {
			...current.bindings,
			...partial.bindings
		} : current.bindings
	}, current);
	cachedSettings = next;
	loadedFromSyncStore = true;
	if (typeof localStorage !== "undefined") try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		localStorage.setItem("bloodkeep.sens", String(next.sens));
		localStorage.setItem("bloodkeep.sensX", String(next.sensX));
		localStorage.setItem("bloodkeep.sensY", String(next.sensY));
		localStorage.setItem("bloodkeep.padSensMult", String(next.padSensMult));
		localStorage.setItem("bloodkeep.invertY", next.invertY ? "1" : "0");
		localStorage.setItem("bloodkeep.muted", next.muted ? "1" : "0");
		localStorage.setItem("bloodkeep.audioVolume", String(next.audioVolume));
		localStorage.setItem("bloodkeep.musicVolume", String(next.musicVolume));
		localStorage.setItem("bloodkeep.shadows", next.shadowsEnabled ? "1" : "0");
		localStorage.setItem("bloodkeep.bindings", JSON.stringify(next.bindings));
	} catch {}
	writeCookie(next);
	writeWindowName(next);
	writeIndexedDb(next);
	return {
		...next,
		bindings: { ...next.bindings }
	};
}

export { ACTION_ORDER, PAD_ACTIONS, PAD_KEYS, PAD2_KEYS, ALL_BIND_KEYS, ACTION_LABELS, DEFAULT_BINDINGS, padIndexOf, PAD_NAMES, formatBindLabel, STORAGE_KEY, WINDOW_NAME_PREFIX, COOKIE_NAME, IDB_NAME, IDB_STORE, IDB_KEY, isMobileDevice, classifyDiscreteGpu, hasDiscreteGpu, defaultSettings, clamp$1, sanitize, readLegacyLocalStorage, readCookie, writeCookie, readWindowName, writeWindowName, openSettingsDb, readIndexedDb, writeIndexedDb, cachedSettings, loadedFromSyncStore, loadSettingsSync, hydrateSettingsFromIndexedDb, saveSettings, RES_OPTIONS };
