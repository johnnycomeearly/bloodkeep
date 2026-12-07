// Bloodkeep desktop wrapper.
// One player's PC runs the small game server in the background, so their
// machine is the host. Friends join with the address shown in the lobby.
import { app, BrowserWindow, ipcMain, shell } from "electron";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");

process.env.BLOODKEEP_DESKTOP = "1";
process.env.BLOODKEEP_DIST = path.join(appRoot, "dist");
process.env.BLOODKEEP_SRC = path.join(appRoot, "src");
if (!process.env.PORT) process.env.PORT = "3000";

let mainWindow = null;
let serverReady = null;

function notifyFullscreen(win) {
	if (!win || win.isDestroyed()) return;
	win.webContents.send("desktop:fullscreen-changed", win.isFullScreen());
}

function createWindow(url) {
	const win = new BrowserWindow({
		width: 1280,
		height: 800,
		minWidth: 800,
		minHeight: 600,
		fullscreen: true,
		fullscreenable: true,
		backgroundColor: "#000000",
		autoHideMenuBar: true,
		show: false,
		title: "Satan's Angel",
		icon: path.join(here, process.platform === "win32" ? "icon.ico" : "icon.png"),
		webPreferences: {
			preload: path.join(here, "preload.cjs"),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
			backgroundThrottling: false,
		},
	});

	win.setMenuBarVisibility(false);
	win.once("ready-to-show", () => {
		if (!win.isFullScreen()) win.setFullScreen(true);
		win.show();
		notifyFullscreen(win);
	});
	win.on("enter-full-screen", () => notifyFullscreen(win));
	win.on("leave-full-screen", () => notifyFullscreen(win));
	win.webContents.on("before-input-event", (event, input) => {
		if (input.type !== "keyDown") return;
		if (input.key === "F11" || (input.alt && input.key === "Enter")) {
			event.preventDefault();
			win.setFullScreen(!win.isFullScreen());
		}
	});
	win.webContents.setWindowOpenHandler(({ url: target }) => {
		if (/^https?:/i.test(target)) shell.openExternal(target);
		return { action: "deny" };
	});
	win.webContents.on("will-navigate", (event, target) => {
		if (target.startsWith(url)) return;
		event.preventDefault();
		if (/^https?:/i.test(target)) shell.openExternal(target);
	});
	win.on("closed", () => {
		if (mainWindow === win) mainWindow = null;
	});
	win.loadURL(url);
	return win;
}

ipcMain.handle("desktop:get-fullscreen", (event) => {
	const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
	return win && !win.isDestroyed() ? win.isFullScreen() : false;
});

ipcMain.handle("desktop:set-fullscreen", (event, on) => {
	const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
	if (!win || win.isDestroyed()) return false;
	win.setFullScreen(Boolean(on));
	return win.isFullScreen();
});

ipcMain.handle("desktop:toggle-fullscreen", (event) => {
	const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
	if (!win || win.isDestroyed()) return false;
	win.setFullScreen(!win.isFullScreen());
	return win.isFullScreen();
});

async function start() {
	serverReady = import(pathToFileURL(path.join(appRoot, "server.mjs")).href);
	const { ready, getServerPort } = await serverReady;
	const port = await ready;
	const url = `http://127.0.0.1:${getServerPort() || port}/`;
	mainWindow = createWindow(url);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
	app.quit();
} else {
	app.on("second-instance", () => {
		if (!mainWindow) return;
		if (mainWindow.isMinimized()) mainWindow.restore();
		mainWindow.focus();
	});

	app.whenReady().then(async () => {
		app.setAppUserModelId("com.satansangel.game");
		try {
			await start();
		} catch (err) {
			const { dialog } = await import("electron");
			dialog.showErrorBox(
				"Satan's Angel could not start",
				"The local game server failed to start.\n\n" + (err?.message || String(err))
			);
			app.quit();
		}
	});

	app.on("window-all-closed", () => {
		app.quit();
	});

	app.on("before-quit", () => {
		if (!serverReady) return;
		serverReady
			.then((mod) => mod.stopServer?.())
			.catch(() => {});
	});
}
