// Preload bridge for Satan's Angel desktop window (sandbox-safe CommonJS).
const { contextBridge, ipcRenderer } = require("electron");

let currentFullscreen = true;
const listeners = new Set();

function notify(val) {
	const next = Boolean(val);
	if (next === currentFullscreen) return;
	currentFullscreen = next;
	for (const fn of listeners) {
		try {
			fn(currentFullscreen);
		} catch {}
	}
}

ipcRenderer.on("desktop:fullscreen-changed", (_event, val) => {
	notify(val);
});

ipcRenderer.invoke("desktop:get-fullscreen").then(notify).catch(() => {});

contextBridge.exposeInMainWorld("bloodkeepDesktop", {
	isFullscreen: () => currentFullscreen,
	setFullscreen: (on) => ipcRenderer.invoke("desktop:set-fullscreen", Boolean(on)),
	toggleFullscreen: () => ipcRenderer.invoke("desktop:toggle-fullscreen"),
	onFullscreenChange: (fn) => {
		if (typeof fn !== "function") return () => {};
		listeners.add(fn);
		return () => listeners.delete(fn);
	},
});
