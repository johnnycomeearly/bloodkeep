// Bloodkeep desktop wrapper.
// One player's PC runs the small game server in the background, so their
// machine is the host. Friends join with the address shown in the lobby.
import { app, BrowserWindow, shell } from "electron";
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

function createWindow(url) {
	const win = new BrowserWindow({
		width: 1280,
		height: 800,
		minWidth: 800,
		minHeight: 600,
		backgroundColor: "#000000",
		autoHideMenuBar: true,
		show: false,
		title: "Satan's Angel",
		icon: path.join(here, "icon.png"),
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
			backgroundThrottling: false,
		},
	});

	win.once("ready-to-show", () => win.show());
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
		app.setAppUserModelId("com.bloodkeep.game");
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
