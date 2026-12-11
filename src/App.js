import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";
import { Audio, error } from "three";
import { RES_OPTIONS, hydrateSettingsFromIndexedDb, loadSettingsSync, saveSettings } from "./game/settings.js";
import { GameWorld } from "./game/world.js";
import { createVisuals } from "./visuals.js";
import { PS1_TOGGLE_KEY } from "./config.js";
import { SoundEngine } from "./audio/SoundEngine.js";
import { InputManager, bindRumble } from "./input/InputManager.js";
import { Level } from "./game/rng.js";
import { LEVEL_INFO } from "./game/constants.js";
import { Hud } from "./components/Hud.js";
import { GameScreens } from "./components/GameScreens.js";
import { LoadingScreen, nextFrame } from "./components/LoadingScreen.js";
import { OnlineCoop, readJoinCodeFromUrl, clearJoinCodeFromUrl } from "./net/OnlineCoop.js";
import { sanitizeBotDifficulty } from "./game/botAI.js";
// src/App.tsx
/**
* @license
* SPDX-License-Identifier: Apache-2.0
*/
var FIXED_DT = 1 / 120;
function wrapAngleDiff(from, to) {
	let d = (to - from) % (Math.PI * 2);
	if (d > Math.PI) d -= Math.PI * 2;
	if (d < -Math.PI) d += Math.PI * 2;
	return d;
}
function datasetStateFor(mode) {
	if (mode === "dead" || mode === "won") return "gameover";
	return mode;
}
function makeRemoteGuestInput() {
	return {
		moveX: 0,
		moveZ: 0,
		yaw: 0,
		pitch: 0,
		hasYaw: false,
		fly: false,
		fire: false,
		harpoon: false,
		harpoonPad: false,
		slowMo: false,
		sword: false,
		execute: false,
		disengage: false
	};
}
function App() {
	const canvasWrapRef = (0, import_react.useRef)(null);
	const canvasRef = (0, import_react.useRef)(null);
	const hudRef = (0, import_react.useRef)(null);
	const screensRef = (0, import_react.useRef)(null);
	const initialSettings = (0, import_react.useRef)(loadSettingsSync()).current;
	const [mode, setMode] = (0, import_react.useState)("title");
	const [showEndModal, setShowEndModal] = (0, import_react.useState)(false);
	const [muted, setMuted] = (0, import_react.useState)(initialSettings.muted);
	const [audioVolume, setAudioVolume] = (0, import_react.useState)(initialSettings.muted ? 0 : initialSettings.audioVolume ?? 1);
	const [musicVolume, setMusicVolume] = (0, import_react.useState)(initialSettings.musicVolume);
	const [invertY, setInvertY] = (0, import_react.useState)(initialSettings.invertY);
	const [sens, setSens] = (0, import_react.useState)(initialSettings.sens);
	const [sensX, setSensX] = (0, import_react.useState)(initialSettings.sensX);
	const [sensY, setSensY] = (0, import_react.useState)(initialSettings.sensY);
	const [padSensMult, setPadSensMult] = (0, import_react.useState)(initialSettings.padSensMult);
	const [bindings, setBindings] = (0, import_react.useState)({ ...initialSettings.bindings });
	const [isFullscreen, setIsFullscreen] = (0, import_react.useState)(false);
	const [shadowsEnabled, setShadowsEnabled] = (0, import_react.useState)(initialSettings.shadowsEnabled);
	const [godMode, setGodMode] = (0, import_react.useState)(!!initialSettings.godMode);
	const [infAmmo, setInfAmmo] = (0, import_react.useState)(!!initialSettings.infAmmo);
	const [infHealth, setInfHealth] = (0, import_react.useState)(!!initialSettings.infHealth);
	const [infFly, setInfFly] = (0, import_react.useState)(!!initialSettings.infFly);
	const [infSlowMo, setInfSlowMo] = (0, import_react.useState)(!!initialSettings.infSlowMo);
	const [renderRes, setRenderRes] = (0, import_react.useState)(initialSettings.renderRes || "auto");
	const [brightness, setBrightness] = (0, import_react.useState)(initialSettings.brightness ?? .7);
	const [antialias, setAntialias] = (0, import_react.useState)(!!initialSettings.antialias);
	const [coop, setCoop] = (0, import_react.useState)(false);
	const [deathmatch, setDeathmatch] = (0, import_react.useState)(false);
	const [splitLayout, setSplitLayout] = (0, import_react.useState)(initialSettings.splitLayout === "vertical" ? "vertical" : "horizontal");
	const [onlineState, setOnlineState] = (0, import_react.useState)({
		role: null,
		status: "idle",
		roomCode: "",
		levelIndex: 1,
		fillBots: false,
		botCount: 0,
		device: "PC",
		partnerConnected: false,
		partnerDevice: "",
		error: "",
		rttMs: 0,
		inviteUrl: ""
	});
	const [onlineModalOpen, setOnlineModalOpen] = (0, import_react.useState)(false);
	const [onlineInitialTab, setOnlineInitialTab] = (0, import_react.useState)("host");
	const [onlineInitialMode, setOnlineInitialMode] = (0, import_react.useState)("coop");
	const [onlineInitialCode, setOnlineInitialCode] = (0, import_react.useState)("");
	const [summary, setSummary] = (0, import_react.useState)({
		kills: 0,
		total: 29,
		time: 0,
		health: 100,
		chamber: "Castle Drawbridge"
	});
	const modeRef = (0, import_react.useRef)("title");
	const coopRef = (0, import_react.useRef)(false);
	const deathmatchRef = (0, import_react.useRef)(false);
	const localDmBotCountRef = (0, import_react.useRef)(3);
	const localDmBotDifficultyRef = (0, import_react.useRef)("mild");
	const onlineRoleRef = (0, import_react.useRef)(null);
	const onlineCoopRef = (0, import_react.useRef)(null);
	const netUnbindEventsRef = (0, import_react.useRef)(null);
	const remoteGuestInputsRef = (0, import_react.useRef)([
		makeRemoteGuestInput(),
		makeRemoteGuestInput(),
		makeRemoteGuestInput(),
		makeRemoteGuestInput()
	]);
	const splitLayoutRef = (0, import_react.useRef)(initialSettings.splitLayout === "vertical" ? "vertical" : "horizontal");
	const engineRef = (0, import_react.useRef)(null);
	const endTimerRef = (0, import_react.useRef)(null);
	const autoFsDoneRef = (0, import_react.useRef)(false);
	// loading screen (bar) shown at launch and whenever a new run builds a fresh world
	const loaderRef = (0, import_react.useRef)(null);
	if (!loaderRef.current) loaderRef.current = new LoadingScreen();
	/**
	 * Build a brand-new world behind the loading screen, then get every shader and texture of it ready
	 * on the graphics card BEFORE play starts (no stutter the first time something new comes into view).
	 */
	const loadWorld = (0, import_react.useCallback)(async (eng, build) => {
		const loader = loaderRef.current;
		loader.show(0);
		await nextFrame();
		loader.set(.08);
		await nextFrame();
		build();
		loader.set(.45);
		await nextFrame();
		await eng.renderer.prewarm((p) => loader.set(.45 + .53 * p));
		loader.hide();
	}, []);
	const applyMode = (0, import_react.useCallback)((next) => {
		modeRef.current = next;
		document.body.dataset.state = datasetStateFor(next);
		setMode(next);
	}, []);
	const captureSummary = (0, import_react.useCallback)((world) => {
		const local = world.localPlayer || world.player;
		const region = world.level.regionAt(local.x, local.z);
		const standings = world.deathmatch && world.getDeathmatchStandings
			? world.getDeathmatchStandings()
			: (world.dmStandings || []);
		setSummary({
			kills: world.deathmatch
				? (local.kills || 0)
				: world.player.kills + (world.coop ? world.player2.kills : 0),
			deaths: world.deathmatch ? (local.deaths || 0) : 0,
			total: world.deathmatch ? Math.max(1, world.players.length) : world.totalEnemies,
			time: world.deathmatch ? world.dmTimer : world.time,
			health: world.deathmatch
				? local.health
				: world.coop ? Math.max(world.player.health, world.player2.health) : world.player.health,
			chamber: region?.name || "Castle Drawbridge",
			deathmatch: !!world.deathmatch,
			dmWinner: world.dmWinner,
			dmKillLimit: world.dmKillLimit || 10,
			dmStandings: standings.map((row) => ({ ...row })),
			localSlot: world.localSlot || 0
		});
	}, []);
	const resetRemoteGuestInput = (0, import_react.useCallback)((slot = null) => {
		if (typeof slot === "number" && slot >= 0 && slot < 4) {
			remoteGuestInputsRef.current[slot] = makeRemoteGuestInput();
			return;
		}
		remoteGuestInputsRef.current = [
			makeRemoteGuestInput(),
			makeRemoteGuestInput(),
			makeRemoteGuestInput(),
			makeRemoteGuestInput()
		];
	}, []);
	const startLocalDeathmatch = (0, import_react.useCallback)((levelIndex = 1, botCountOrFill = 3, botDifficulty = undefined) => {
		const eng = engineRef.current;
		if (!eng || modeRef.current === "loading") return;
		if (endTimerRef.current !== null) {
			window.clearTimeout(endTimerRef.current);
			endTimerRef.current = null;
		}
		if (netUnbindEventsRef.current) {
			netUnbindEventsRef.current();
			netUnbindEventsRef.current = null;
		}
		resetRemoteGuestInput();
		onlineRoleRef.current = null;
		setOnlineModalOpen(false);
		setShowEndModal(false);
		coopRef.current = false;
		setCoop(false);
		deathmatchRef.current = true;
		setDeathmatch(true);
		const cnt = typeof botCountOrFill === "number"
			? Math.max(0, Math.min(3, Math.floor(botCountOrFill)))
			: (botCountOrFill ? 3 : 0);
		const diff = typeof botDifficulty === "string"
			? sanitizeBotDifficulty(botDifficulty)
			: sanitizeBotDifficulty(localDmBotDifficultyRef.current);
		localDmBotCountRef.current = cnt;
		localDmBotDifficultyRef.current = diff;
		eng.input.coopMode = false;
		eng.world.setCoop(false);
		eng.world.setDeathmatch(true, [0], { fillBots: cnt > 0, botCount: cnt, botDifficulty: diff });
		eng.world.setOnlineRole(null, 0);
		eng.renderer.setCoop(false, splitLayoutRef.current, {
			splitScreen: false,
			deathmatch: true,
			viewPlayerIdx: 0
		});
		eng.audio.resume();
		eng.input.capturingBinding = false;
		eng.input.clearInputs();
		const inIframe = window.self !== window.top;
		if (!inIframe && !autoFsDoneRef.current && !eng.input.isFullscreen) eng.input.enterFullscreen().then((entered) => {
			if (entered) autoFsDoneRef.current = true;
		});
		if (eng.input.lastDevice !== "pad") eng.input.requestLock();
		applyMode("loading");
		loadWorld(eng, () => {
			eng.world.newRun(levelIndex || 1);
			hudRef.current?.reset(eng.world);
		}).then(() => {
			if (engineRef.current !== eng) return;
			eng.input.clearInputs();
			applyMode("playing");
			try {
				window.focus();
				canvasRef.current?.focus({ preventScroll: true });
			} catch {}
			eng.showLevelBanner?.(eng.world.levelIndex);
			if (eng.input.lastDevice !== "pad" && !eng.input.locked) eng.input.requestLock();
		});
	}, [applyMode, loadWorld, resetRemoteGuestInput]);
	const startOnlineMatch = (0, import_react.useCallback)((role, seed, levelIndex, mode = "coop", activeSlots = null, localSlot = null, botCountOrFill = 0, botSlots = null, botDifficulty = "mild") => {
		const eng = engineRef.current;
		if (!eng || modeRef.current === "loading") return;
		if (endTimerRef.current !== null) {
			window.clearTimeout(endTimerRef.current);
			endTimerRef.current = null;
		}
		const dm = mode === "deathmatch";
		const slots = Array.isArray(activeSlots) && activeSlots.length > 0 ? activeSlots : [0, 1];
		const mySlot = role === "guest"
			? (typeof localSlot === "number" ? localSlot : 1)
			: 0;
		const dmBotCount = dm
			? (typeof botCountOrFill === "number" ? Math.max(0, Math.min(3, Math.floor(botCountOrFill))) : (botCountOrFill ? 3 : 0))
			: 0;
		const dmFillBots = dmBotCount > 0;
		const dmBotSlots = dm && Array.isArray(botSlots) && botSlots.length > 0 ? botSlots : undefined;
		const dmBotDiff = sanitizeBotDifficulty(botDifficulty);
		setOnlineModalOpen(false);
		setShowEndModal(false);
		coopRef.current = !dm;
		setCoop(!dm);
		deathmatchRef.current = dm;
		setDeathmatch(dm);
		onlineRoleRef.current = role;
		resetRemoteGuestInput();
		if (netUnbindEventsRef.current) {
			netUnbindEventsRef.current();
			netUnbindEventsRef.current = null;
		}
		// Online matches have one local player per device; never route a single controller to local split-screen pad2.
		eng.input.coopMode = false;
		eng.world.setCoop(!dm);
		eng.world.setDeathmatch(dm, slots, dm ? { fillBots: dmFillBots, botCount: dmBotCount, botSlots: dmBotSlots, botDifficulty: dmBotDiff } : {});
		eng.world.setOnlineRole(role, mySlot);
		eng.renderer.setCoop(!dm, splitLayoutRef.current, {
			splitScreen: false,
			deathmatch: dm,
			viewPlayerIdx: mySlot
		});
		if (role === "host" && onlineCoopRef.current) {
			netUnbindEventsRef.current = eng.world.bindNetEvents((kind, data) => {
				onlineCoopRef.current?.sendHostEvent(kind, data);
			});
		}
		eng.audio.resume();
		eng.input.capturingBinding = false;
		eng.input.clearInputs();
		const inIframe = window.self !== window.top;
		if (!inIframe && !autoFsDoneRef.current && !eng.input.isFullscreen) eng.input.enterFullscreen().then((entered) => {
			if (entered) autoFsDoneRef.current = true;
		});
		if (eng.input.lastDevice !== "pad") eng.input.requestLock();
		applyMode("loading");
		const prevFixed = eng.world.fixedSeed;
		eng.world.seed = seed;
		eng.world.fixedSeed = true;
		loadWorld(eng, () => {
			eng.world.loadLevel(levelIndex || 1, false);
			hudRef.current?.reset(eng.world);
		}).then(() => {
			eng.world.fixedSeed = prevFixed;
			if (engineRef.current !== eng) return;
			eng.input.clearInputs();
			applyMode("playing");
			if (role === "host" && onlineCoopRef.current) {
				onlineCoopRef.current.startMatch(seed, levelIndex || 1, mode, dmBotCount, dmBotDiff);
				if (onlineCoopRef.current.partnerConnected) {
					onlineCoopRef.current.sendHostState(eng.world.serializeNetState());
				}
			}
			try {
				window.focus();
				canvasRef.current?.focus({ preventScroll: true });
			} catch {}
			eng.showLevelBanner?.(eng.world.levelIndex);
			if (eng.input.lastDevice !== "pad" && !eng.input.locked) eng.input.requestLock();
		});
	}, [applyMode, loadWorld, resetRemoteGuestInput]);
	const currentOnlineSlots = (0, import_react.useCallback)(() => {
		const list = onlineCoopRef.current?.players;
		if (Array.isArray(list) && list.length > 0) {
			const slots = Array.from(new Set(list
				.map((p) => p?.slot)
				.filter((s) => Number.isInteger(s) && s >= 0 && s < 4))).sort((a, b) => a - b);
			if (slots.length > 0) return slots;
		}
		return [0, 1];
	}, []);
	const beginGame = (0, import_react.useCallback)((lvl, wantCoop) => {
		const eng = engineRef.current;
		if (!eng || modeRef.current === "loading") return;
		if (onlineRoleRef.current === "host" && onlineCoopRef.current?.roomCode) {
			const isDmRoom = (onlineCoopRef.current.mode || "coop") === "deathmatch" || eng.world.deathmatch;
			const nextLvl = typeof lvl === "number" ? lvl : (eng.world.state === "won" && !isDmRoom) ? 1 : eng.world.levelIndex;
			const nextSeed = 1 + Math.floor(Math.random() * 2147483646);
			startOnlineMatch(
				"host",
				nextSeed,
				nextLvl,
				onlineCoopRef.current.mode || "coop",
				currentOnlineSlots(),
				0,
				onlineCoopRef.current.botCount || (onlineCoopRef.current.fillBots ? 3 : 0),
				null,
				onlineCoopRef.current.botDifficulty || "mild"
			);
			return;
		}
		if (onlineRoleRef.current === "guest") return;
		if (deathmatchRef.current && typeof wantCoop !== "boolean") {
			startLocalDeathmatch(
				typeof lvl === "number" ? lvl : eng.world.levelIndex,
				localDmBotCountRef.current,
				localDmBotDifficultyRef.current
			);
			return;
		}
		if (endTimerRef.current !== null) {
			window.clearTimeout(endTimerRef.current);
			endTimerRef.current = null;
		}
		const nextCoop = typeof wantCoop === "boolean" ? wantCoop : coopRef.current;
		coopRef.current = nextCoop;
		setCoop(nextCoop);
		deathmatchRef.current = false;
		setDeathmatch(false);
		onlineRoleRef.current = null;
		eng.input.coopMode = nextCoop;
		eng.world.setCoop(nextCoop);
		eng.world.setDeathmatch(false);
		eng.world.setOnlineRole(null);
		eng.renderer.setCoop(nextCoop, splitLayoutRef.current, { splitScreen: true, viewPlayerIdx: 0 });
		setShowEndModal(false);
		eng.audio.resume();
		eng.input.capturingBinding = false;
		eng.input.clearInputs();
		// fullscreen + mouse capture are asked for right away, while the click/press still counts as one
		const inIframe = window.self !== window.top;
		if (!inIframe && !autoFsDoneRef.current && !eng.input.isFullscreen) eng.input.enterFullscreen().then((entered) => {
			if (entered) autoFsDoneRef.current = true;
		});
		if (eng.input.lastDevice !== "pad") eng.input.requestLock();
		applyMode("loading");
		// every new game or retry builds brand-new levels and enemies (behind the loading screen)
		loadWorld(eng, () => {
			if (typeof lvl === "number") eng.world.newRun(lvl);
			else if (eng.world.state === "won") eng.world.newRun(1);
			else eng.world.newRun(eng.world.levelIndex);
			hudRef.current?.reset(eng.world);
		}).then(() => {
			if (engineRef.current !== eng) return;
			eng.input.clearInputs();
			applyMode("playing");
			try {
				window.focus();
				canvasRef.current?.focus({ preventScroll: true });
			} catch {}
			eng.showLevelBanner?.(eng.world.levelIndex);
			if (eng.input.lastDevice !== "pad" && !eng.input.locked) eng.input.requestLock();
		});
	}, [applyMode, currentOnlineSlots, loadWorld, startLocalDeathmatch, startOnlineMatch]);
	const pauseGame = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng || modeRef.current !== "playing") return;
		captureSummary(eng.world);
		setSens(eng.input.sens);
		setSensX(eng.input.sensX);
		setSensY(eng.input.sensY);
		setPadSensMult(eng.input.padSensMult);
		eng.input.stopRumble();
		eng.input.clearInputs();
		eng.input.releaseLock();
		applyMode("paused");
	}, [applyMode, captureSummary]);
	const resumeGame = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng || modeRef.current !== "paused") return;
		eng.audio.resume();
		eng.input.capturingBinding = false;
		eng.input.clearInputs();
		applyMode("playing");
		try {
			window.focus();
			canvasRef.current?.focus({ preventScroll: true });
		} catch {}
		if (eng.input.lastDevice !== "pad") eng.input.requestLock();
	}, [applyMode]);
	const returnToTitle = (0, import_react.useCallback)((keepOnlineModal = false) => {
		const eng = engineRef.current;
		if (!eng || modeRef.current === "loading") return;
		if (endTimerRef.current !== null) {
			window.clearTimeout(endTimerRef.current);
			endTimerRef.current = null;
		}
		if (netUnbindEventsRef.current) {
			netUnbindEventsRef.current();
			netUnbindEventsRef.current = null;
		}
		if (onlineCoopRef.current && onlineCoopRef.current.roomCode) {
			onlineCoopRef.current.leaveRoom();
		}
		resetRemoteGuestInput();
		onlineRoleRef.current = null;
		if (!keepOnlineModal) setOnlineModalOpen(false);
		setShowEndModal(false);
		coopRef.current = false;
		setCoop(false);
		deathmatchRef.current = false;
		setDeathmatch(false);
		eng.input.coopMode = false;
		eng.world.setCoop(false);
		eng.world.setDeathmatch(false);
		eng.world.setOnlineRole(null);
		eng.renderer.setCoop(false, splitLayoutRef.current, { splitScreen: true, viewPlayerIdx: 0 });
		eng.input.stopRumble();
		eng.input.clearInputs();
		eng.input.releaseLock();
		applyMode("loading");
		loadWorld(eng, () => {
			eng.world.newRun(1);
			hudRef.current?.reset(eng.world);
		}).then(() => {
			if (engineRef.current !== eng) return;
			eng.input.clearInputs();
			applyMode("title");
		});
	}, [applyMode, loadWorld, resetRemoteGuestInput]);
	const enterOnlineLobby = (0, import_react.useCallback)((role, roomMode) => {
		const eng = engineRef.current;
		if (!eng || modeRef.current === "loading") return;
		if (endTimerRef.current !== null) {
			window.clearTimeout(endTimerRef.current);
			endTimerRef.current = null;
		}
		if (netUnbindEventsRef.current) {
			netUnbindEventsRef.current();
			netUnbindEventsRef.current = null;
		}
		resetRemoteGuestInput();
		onlineRoleRef.current = null;
		setShowEndModal(false);
		coopRef.current = false;
		setCoop(false);
		deathmatchRef.current = false;
		setDeathmatch(false);
		eng.input.coopMode = false;
		eng.world.setCoop(false);
		eng.world.setDeathmatch(false);
		eng.world.setOnlineRole(null);
		eng.world.spectateSlot = -1;
		eng.renderer.setCoop(false, splitLayoutRef.current, { splitScreen: true, viewPlayerIdx: 0 });
		eng.input.stopRumble();
		eng.input.clearInputs();
		eng.input.releaseLock();
		setOnlineInitialTab(role === "guest" ? "join" : "host");
		setOnlineInitialMode(roomMode === "deathmatch" ? "deathmatch" : "coop");
		setOnlineModalOpen(true);
		applyMode("loading");
		loadWorld(eng, () => {
			eng.world.newRun(1);
			hudRef.current?.reset(eng.world);
		}).then(() => {
			if (engineRef.current !== eng) return;
			eng.input.clearInputs();
			applyMode("title");
		});
	}, [applyMode, loadWorld, resetRemoteGuestInput]);
	const handleReturnToLobby = (0, import_react.useCallback)(() => {
		const online = onlineCoopRef.current;
		if (!online || online.role !== "host" || !online.roomCode) {
			returnToTitle(false);
			return;
		}
		online.returnToLobby();
		enterOnlineLobby("host", online.mode);
	}, [enterOnlineLobby, returnToTitle]);
	const handleOpenOnlineCoop = (0, import_react.useCallback)((mode) => {
		setOnlineInitialMode(mode === "deathmatch" ? "deathmatch" : "coop");
		setOnlineModalOpen(true);
		if (engineRef.current) {
			engineRef.current.input.capturingBinding = false;
			engineRef.current.input.typingText = false;
		}
		onlineCoopRef.current?.loadHostInfo?.();
	}, []);
	const handleCloseOnlineCoop = (0, import_react.useCallback)(() => {
		setOnlineModalOpen(false);
		if (engineRef.current) {
			engineRef.current.input.capturingBinding = false;
			engineRef.current.input.typingText = false;
		}
	}, []);
	const handleHostCreate = (0, import_react.useCallback)((levelIndex, mode, botCount = 0, botDifficulty = "mild") => {
		onlineCoopRef.current?.hostRoom(levelIndex, mode || "coop", botCount, botDifficulty);
	}, []);
	const handleHostSetLevel = (0, import_react.useCallback)((levelIndex) => {
		onlineCoopRef.current?.setLevel(levelIndex);
	}, []);
	const handleHostSetMode = (0, import_react.useCallback)((mode) => {
		onlineCoopRef.current?.setMode(mode);
	}, []);
	const handleHostSetBots = (0, import_react.useCallback)((botCount) => {
		onlineCoopRef.current?.setFillBots(botCount);
	}, []);
	const handleHostSetBotDifficulty = (0, import_react.useCallback)((difficulty) => {
		onlineCoopRef.current?.setBotDifficulty(difficulty);
	}, []);
	const handleHostLaunch = (0, import_react.useCallback)((levelIndex, mode, botCount, botDifficulty) => {
		const seed = 1 + Math.floor(Math.random() * 2147483646);
		const nextMode = mode === "deathmatch" || mode === "coop"
			? mode
			: onlineCoopRef.current?.mode || "coop";
		const wantBots = typeof botCount === "number"
			? botCount
			: typeof botCount === "boolean"
				? (botCount ? 3 : 0)
				: (onlineCoopRef.current?.botCount || (onlineCoopRef.current?.fillBots ? 3 : 0));
		const wantDiff = typeof botDifficulty === "string"
			? sanitizeBotDifficulty(botDifficulty)
			: sanitizeBotDifficulty(onlineCoopRef.current?.botDifficulty);
		startOnlineMatch("host", seed, levelIndex || 1, nextMode, currentOnlineSlots(), 0, wantBots, null, wantDiff);
	}, [currentOnlineSlots, startOnlineMatch]);
	const handleJoinRoom = (0, import_react.useCallback)((code, address) => {
		onlineCoopRef.current?.joinRoom(code, address);
	}, []);
	const handleLeaveRoom = (0, import_react.useCallback)(() => {
		onlineCoopRef.current?.leaveRoom();
		onlineRoleRef.current = null;
	}, []);
	const exitToDesktop = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (eng) {
			eng.input.clearInputs();
			eng.input.releaseLock();
		}
		window.close();
		if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
	}, []);
	const handleToggleMute = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const nextMuted = eng.audio.toggleMute();
		setMuted(nextMuted);
		setAudioVolume(nextMuted ? 0 : eng.audio.audioVolume);
		if (modeRef.current === "playing") hudRef.current?.flashMessage(nextMuted ? "Audio muted" : "Audio restored", 1.8);
	}, []);
	const handleSetAudioVolume = (0, import_react.useCallback)((vol) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.audio.resume();
		const nextVol = eng.audio.setAudioVolume(vol);
		setAudioVolume(nextVol);
		setMuted(eng.audio.muted);
	}, []);
	const handleAdjustAudioVolume = (0, import_react.useCallback)((delta) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.audio.resume();
		const base = eng.audio.muted ? 0 : eng.audio.audioVolume;
		const nextVol = eng.audio.setAudioVolume(base + delta);
		setAudioVolume(nextVol);
		setMuted(eng.audio.muted);
	}, []);
	const handleSetMusicVolume = (0, import_react.useCallback)((vol) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.audio.resume();
		const nextVol = eng.audio.setMusicVolume(vol);
		setMusicVolume(nextVol);
	}, []);
	const handleAdjustMusicVolume = (0, import_react.useCallback)((delta) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.audio.resume();
		const nextVol = eng.audio.setMusicVolume(eng.audio.musicVolume + delta);
		setMusicVolume(nextVol);
	}, []);
	const handleToggleInvertY = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = !eng.input.invertY;
		eng.input.setInvertY(next);
		setInvertY(next);
		if (modeRef.current === "playing") hudRef.current?.flashMessage(next ? "Y axis inverted" : "Y axis normal", 1.8);
	}, []);
	const handleSetSens = (0, import_react.useCallback)((val) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.setSensitivity(val);
		setSens(eng.input.sens);
	}, []);
	const handleAdjustSens = (0, import_react.useCallback)((deltaPct) => {
		const eng = engineRef.current;
		if (!eng) return;
		const curPct = Math.round(eng.input.sens / .0021 * 100);
		const nextPct = Math.max(25, Math.min(380, curPct + deltaPct));
		eng.input.setSensitivity(nextPct / 100 * .0021);
		setSens(eng.input.sens);
	}, []);
	const handleSetSensX = (0, import_react.useCallback)((val) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.setSensX(val);
		setSensX(eng.input.sensX);
	}, []);
	const handleAdjustSensX = (0, import_react.useCallback)((delta) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.setSensX(eng.input.sensX + delta);
		setSensX(eng.input.sensX);
	}, []);
	const handleSetSensY = (0, import_react.useCallback)((val) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.setSensY(val);
		setSensY(eng.input.sensY);
	}, []);
	const handleAdjustSensY = (0, import_react.useCallback)((delta) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.setSensY(eng.input.sensY + delta);
		setSensY(eng.input.sensY);
	}, []);
	const handleSetPadSens = (0, import_react.useCallback)((val) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.setPadSensMult(val);
		setPadSensMult(eng.input.padSensMult);
	}, []);
	const handleAdjustPadSens = (0, import_react.useCallback)((delta) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.setPadSensMult(eng.input.padSensMult + delta);
		setPadSensMult(eng.input.padSensMult);
	}, []);
	const handleSetBinding = (0, import_react.useCallback)((action, code) => {
		const eng = engineRef.current;
		if (!eng) return;
		const updated = eng.input.setBinding(action, code);
		setBindings(updated);
	}, []);
	const handleResetBindings = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const updated = eng.input.resetBindings();
		setBindings(updated);
	}, []);
	const handleCapturingChange = (0, import_react.useCallback)((capturing) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.capturingBinding = capturing;
		if (!capturing) eng.input.clearInputs();
	}, []);
	const handleTextInputFocusChange = (0, import_react.useCallback)((typing) => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.input.typingText = typing;
	}, []);
	const handleToggleFullscreen = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		autoFsDoneRef.current = true;
		eng.input.toggleFullscreen();
		setIsFullscreen(eng.input.isFullscreen);
	}, []);
	// Cheats (settings): remembered between visits
	const handleToggleGodMode = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = !eng.world.godMode;
		eng.world.godMode = next;
		saveSettings({ godMode: next });
		setGodMode(next);
	}, []);
	const handleToggleInfAmmo = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = !eng.world.infAmmo;
		eng.world.infAmmo = next;
		saveSettings({ infAmmo: next });
		setInfAmmo(next);
	}, []);
	const handleToggleInfHealth = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = !eng.world.infHealth;
		eng.world.infHealth = next;
		saveSettings({ infHealth: next });
		setInfHealth(next);
	}, []);
	const handleToggleInfFly = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = !eng.world.infFly;
		eng.world.infFly = next;
		saveSettings({ infFly: next });
		setInfFly(next);
	}, []);
	const handleToggleInfSlowMo = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = !eng.world.infSlowMo;
		eng.world.infSlowMo = next;
		saveSettings({ infSlowMo: next });
		setInfSlowMo(next);
	}, []);
	// Brightness (settings): 50% - 200%, default 70%; remembered between visits
	const handleSetBrightness = (0, import_react.useCallback)((val) => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = Math.max(.5, Math.min(2, Math.round(val * 100) / 100));
		eng.renderer.setBrightness(next);
		saveSettings({ brightness: next });
		setBrightness(next);
	}, []);
	const handleAdjustBrightness = (0, import_react.useCallback)((delta) => {
		const eng = engineRef.current;
		if (!eng) return;
		const next = Math.max(.5, Math.min(2, Math.round(((eng.renderer.brightness ?? .7) + delta) * 100) / 100));
		eng.renderer.setBrightness(next);
		saveSettings({ brightness: next });
		setBrightness(next);
	}, []);
	// Real-time shadows (settings): off by default unless a discrete GPU is detected; explicit user toggles are remembered
	const handleToggleShadows = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.renderer.setShadowsEnabled(!eng.renderer.shadowsEnabled);
		saveSettings({ shadowsEnabled: eng.renderer.shadowsEnabled, shadowsUserSet: true });
		setShadowsEnabled(eng.renderer.shadowsEnabled);
	}, []);
	// Anti-aliasing (settings): FXAA on/off, default off; remembered between visits
	const handleToggleAntialias = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.renderer.setAntialias(!eng.renderer.antialias);
		saveSettings({ antialias: eng.renderer.antialias });
		setAntialias(eng.renderer.antialias);
	}, []);
	// Internal resolution (settings): step through RES_OPTIONS; remembered between visits
	const handleCycleRes = (0, import_react.useCallback)((dir) => {
		const eng = engineRef.current;
		if (!eng) return;
		const cur = RES_OPTIONS.findIndex((o) => o.id === (eng.renderer.resChoice || "auto"));
		const next = RES_OPTIONS[(Math.max(0, cur) + (dir < 0 ? -1 : 1) + RES_OPTIONS.length) % RES_OPTIONS.length];
		eng.renderer.setRenderRes(next.id, next.h);
		saveSettings({ renderRes: next.id });
		setRenderRes(next.id);
	}, []);
	const handleToggleSplitLayout = (0, import_react.useCallback)(() => {
		const next = splitLayoutRef.current === "vertical" ? "horizontal" : "vertical";
		splitLayoutRef.current = next;
		saveSettings({ splitLayout: next });
		setSplitLayout(next);
		if (!onlineRoleRef.current) engineRef.current?.renderer.setCoop(coopRef.current, next, { splitScreen: true, viewPlayerIdx: 0 });
	}, []);
	const handleUiMove = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.audio.resume();
		eng.audio.uiMove();
	}, []);
	const handleUiSelect = (0, import_react.useCallback)(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.audio.resume();
		eng.audio.uiSelect();
	}, []);
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		let cleanup = null;
		// started in steps so the loading bar can move between them
		(async () => {
		const canvas = canvasRef.current;
		const wrap = canvasWrapRef.current;
		if (!canvas || !wrap) return;
		const loader = loaderRef.current;
		// FULLSCREEN BY DEFAULT: only outside embedded iframes so preview keystrokes aren't hijacked
		const inIframe = window.self !== window.top;
		const fsEl = document.documentElement;
		const isFs = () => Boolean(window.bloodkeepDesktop?.isFullscreen?.() || document.fullscreenElement || document.webkitFullscreenElement);
		const tryFs = () => {
			if (inIframe || isFs()) return;
			try {
				const res = fsEl.requestFullscreen ? fsEl.requestFullscreen({ navigationUI: "hide" }) : fsEl.webkitRequestFullscreen?.();
				res?.then?.(() => {
					autoFsDoneRef.current = true;
				}).catch(() => {});
			} catch (e) {}
		};
		const earlyFs = (ev) => {
			if (inIframe || autoFsDoneRef.current || isFs()) {
				window.removeEventListener("pointerdown", earlyFs, true);
				window.removeEventListener("keydown", earlyFs, true);
				return;
			}
			if (ev instanceof KeyboardEvent && (ev.code === "Escape" || ev.code === "KeyF")) return;
			tryFs();
			window.removeEventListener("pointerdown", earlyFs, true);
			window.removeEventListener("keydown", earlyFs, true);
		};
		if (!inIframe) {
			window.addEventListener("pointerdown", earlyFs, true);
			window.addEventListener("keydown", earlyFs, true);
			tryFs();
		}
		modeRef.current = "loading";
		document.body.dataset.state = "loading";
		await nextFrame();
		if (cancelled) return;
		const params = new URLSearchParams(window.location.search);
		const seedParam = Number(params.get("seed"));
		// a ?seed=123 in the address keeps the same layout every run (for testing); otherwise every run is random
		const fixedSeed = Number.isFinite(seedParam) && seedParam > 0;
		const seed = fixedSeed ? Math.floor(seedParam) : 1 + Math.floor(Math.random() * 2147483646);
		const resParam = Number(params.get("res"));
		const renderHeight = Number.isFinite(resParam) && resParam >= 180 && resParam <= 900 ? Math.floor(resParam) : void 0;
		const autostart = params.get("autostart") === "1";
		const world = new GameWorld(seed);
		world.fixedSeed = fixedSeed;
		world.godMode = !!initialSettings.godMode;
		world.infAmmo = !!initialSettings.infAmmo;
		world.infHealth = !!initialSettings.infHealth;
		world.infFly = !!initialSettings.infFly;
		world.infSlowMo = !!initialSettings.infSlowMo;
		loader.set(.42);
		await nextFrame();
		if (cancelled) return;
		const renderer = createVisuals(canvas, world, { renderHeight });
		loader.set(.6);
		await nextFrame();
		if (cancelled) {
			renderer.dispose();
			return;
		}
		const applyRes = (id) => {
			const o = RES_OPTIONS.find((r) => r.id === id) || RES_OPTIONS[0];
			renderer.setRenderRes(o.id, o.h);
			setRenderRes(o.id);
		};
		applyRes(initialSettings.renderRes);
		renderer.setBrightness(initialSettings.brightness ?? .7);
		renderer.setAntialias(initialSettings.antialias);
		renderer.setShadowsEnabled(initialSettings.shadowsEnabled, false);
		renderer.setCoop(false, splitLayoutRef.current);
		const audio = new SoundEngine(world);
		const input = new InputManager(canvas);
		const unbindRumble = bindRumble(world, input);
		const unbindHud = hudRef.current?.bindWorld(world);
		const online = new OnlineCoop();
		onlineCoopRef.current = online;
		setOnlineState(online.getSnapshot());
		online.onStatusChange = (snap) => {
			setOnlineState(snap);
		};
		online.onGameStart = ({ seed: matchSeed, levelIndex, mode, slot, activeSlots, fillBots, botCount, botDifficulty, botSlots }) => {
			const cnt = typeof botCount === "number" ? botCount : (fillBots ? 3 : 0);
			startOnlineMatch("guest", matchSeed, levelIndex, mode || "coop", activeSlots, slot, cnt, botSlots, botDifficulty || "mild");
		};
		online.onGuestInput = (slot, inp) => {
			if (!inp || slot < 1 || slot > 3) return;
			const cur = remoteGuestInputsRef.current[slot];
			if (!cur) return;
			cur.moveX = inp.moveX || 0;
			cur.moveZ = inp.moveZ || 0;
			cur.yaw = inp.yaw || 0;
			cur.pitch = inp.pitch || 0;
			cur.hasYaw = true;
			cur.fly = !!inp.fly;
			cur.fire = !!inp.fire;
			cur.harpoon = !!inp.harpoon;
			cur.harpoonPad = !!inp.harpoonPad;
			cur.slowMo = !!inp.slowMo;
			if (inp.sword) cur.sword = true;
			if (inp.execute) cur.execute = true;
			if (inp.disengage) cur.disengage = true;
		};
		online.onHostState = (snap) => {
			if (world.onlineRole === "guest") world.applyNetState(snap);
		};
		online.onHostEvent = (kind, data) => {
			if (world.onlineRole === "guest") world.applyNetEvent(kind, data);
		};
		online.onPartnerJoined = (dev) => {
			if (modeRef.current === "playing" && world.onlineRole === "host") {
				hudRef.current?.flashMessage(`Partner joined (${dev})!`, 3, 0);
				online.sendHostState(world.serializeNetState());
			}
		};
		online.onPlayerLeft = (slot) => {
			resetRemoteGuestInput(slot);
			if (world.onlineRole === "host" && world.deathmatch) world.handlePlayerDisconnect(slot);
		};
		online.onPartnerLeft = () => {
			resetRemoteGuestInput();
			if (modeRef.current === "playing" && world.onlineRole === "host") {
				hudRef.current?.flashMessage("Partner disconnected — room still open", 3.5, 0);
			}
		};
		online.onRoomClosed = (_reason, prevRole) => {
			resetRemoteGuestInput();
			if (prevRole === "guest" && modeRef.current !== "title") {
				setOnlineModalOpen(true);
				setOnlineInitialTab("join");
				returnToTitle(true);
			}
		};
		online.onReturnLobby = ({ mode: lobbyMode }) => {
			if (online.roomCode && modeRef.current !== "title") {
				enterOnlineLobby(online.role, lobbyMode || online.mode);
			}
		};
		engineRef.current = {
			world,
			renderer,
			audio,
			input,
			online
		};
		const syncReactFromEngine = () => {
			setMuted(audio.muted);
			setAudioVolume(audio.muted ? 0 : audio.audioVolume);
			setMusicVolume(audio.musicVolume);
			setInvertY(input.invertY);
			setSens(input.sens);
			setSensX(input.sensX);
			setSensY(input.sensY);
			setPadSensMult(input.padSensMult);
			setBindings({ ...input.bindings });
			setShadowsEnabled(renderer.shadowsEnabled);
			setAntialias(renderer.antialias);
		};
		syncReactFromEngine();
		input.onSettingsChange = syncReactFromEngine;
		hydrateSettingsFromIndexedDb().then((restored) => {
			if (!restored || disposed) return;
			input.applySavedSettings(restored);
			audio.setAudioVolume(restored.muted ? 0 : restored.audioVolume ?? 1, false);
			audio.setMusicVolume(restored.musicVolume, false);
			renderer.setShadowsEnabled(restored.shadowsEnabled, false);
			world.godMode = !!restored.godMode;
			world.infAmmo = !!restored.infAmmo;
			world.infHealth = !!restored.infHealth;
			world.infFly = !!restored.infFly;
			world.infSlowMo = !!restored.infSlowMo;
			setGodMode(world.godMode);
			setInfAmmo(world.infAmmo);
			setInfHealth(world.infHealth);
			setInfFly(world.infFly);
			setInfSlowMo(world.infSlowMo);
			applyRes(restored.renderRes);
			renderer.setBrightness(restored.brightness ?? .7);
			renderer.setAntialias(restored.antialias);
			setBrightness(renderer.brightness);
			if (restored.splitLayout === "vertical" || restored.splitLayout === "horizontal") {
				splitLayoutRef.current = restored.splitLayout;
				setSplitLayout(restored.splitLayout);
				renderer.setCoop(coopRef.current, restored.splitLayout);
			}
			syncReactFromEngine();
		});
		const onEnd = (next) => {
			captureSummary(world);
			input.releaseLock();
			applyMode(next);
			if (endTimerRef.current !== null) window.clearTimeout(endTimerRef.current);
			const delayMs = next === "dead" ? 650 : 900;
			endTimerRef.current = window.setTimeout(() => {
				endTimerRef.current = null;
				setShowEndModal(true);
			}, delayMs);
		};
		const offDie = world.bus.on("player:die", () => onEnd("dead"));
		const offWon = world.bus.on("game:won", () => onEnd("won"));
		const fade = document.createElement("div");
		fade.style.cssText = "position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity 1.2s ease;z-index:60;display:flex;align-items:center;justify-content:center;color:#d8b473;font:600 clamp(18px,4vw,34px) Georgia,serif;letter-spacing:.32em;text-transform:uppercase;text-align:center;padding:0 16px";
		document.body.appendChild(fade);
		let fadeTimer = 0;
		const offClear = world.bus.on("level:complete", ({ level }) => {
			fade.textContent = `Level ${level} cleared`;
			fade.style.opacity = "1";
		});
		// big message near the top of the screen at the start of the tower level
		const towerBanner = document.createElement("div");
		towerBanner.textContent = "Forget about a key! Just get to the top!";
		towerBanner.style.cssText = "position:fixed;top:9%;left:50%;transform:translateX(-50%);width:min(92vw,1100px);opacity:0;pointer-events:none;transition:opacity 1s ease;z-index:55;color:#f4c855;font:700 clamp(26px,5.2vw,64px) Georgia,serif;text-align:center;line-height:1.15;text-shadow:0 0 18px rgba(0,0,0,.95),0 3px 0 #000,0 0 30px rgba(180,30,20,.6)";
		document.body.appendChild(towerBanner);
		let towerBannerTimer = 0;
		const showTowerBanner = () => {
			window.clearTimeout(towerBannerTimer);
			towerBanner.style.opacity = "1";
			towerBannerTimer = window.setTimeout(() => {
				towerBanner.style.opacity = "0";
			}, 6000);
		};
		const hideTowerBanner = () => {
			window.clearTimeout(towerBannerTimer);
			towerBanner.style.opacity = "0";
		};
		// big words at the top when a level starts: the tower has its own line, levels with a key to find get theirs
		const showLevelBanner = (index) => {
			if (world.deathmatch) return hideTowerBanner();
			const hasKey = world.pickups.some((pk) => pk.kind === "key" && pk.level === index && !pk.taken);
			if (index === 3) towerBanner.textContent = "Forget about a key! Just get to the top!";
			else if (hasKey) towerBanner.textContent = "Get the key and get out alive!";
			else return hideTowerBanner();
			showTowerBanner();
		};
		engineRef.current.showLevelBanner = showLevelBanner;
		const offEnter = world.bus.on("level:enter", ({ index }) => {
			showLevelBanner(index);
		});
		const offLoaded = world.bus.on("level:loaded", ({ index }) => {
			// a new run: the words show once loading is done and play starts (beginGame)
			hideTowerBanner();
			fade.textContent = LEVEL_INFO[index]?.title ?? `Level ${index}`;
			window.clearTimeout(fadeTimer);
			fadeTimer = window.setTimeout(() => {
				fade.style.opacity = "0";
			}, 1400);
		});
		world.start();
		hudRef.current?.reset(world);
		const firstMode = autostart ? "playing" : "title";
		input.onLockChange = (locked) => {
			if (!locked && input.everLocked && modeRef.current === "playing" && world.state === "playing" && input.lastDevice !== "pad") pauseGame();
		};
		const onCanvasClick = () => {
			try {
				window.focus();
				canvas.focus({ preventScroll: true });
			} catch {}
			if (modeRef.current === "playing") {
				audio.resume();
				if (!input.locked && input.lastDevice !== "pad") input.requestLock();
			}
		};
		canvas.addEventListener("click", onCanvasClick);
		const onFsChange = () => {
			const fs = input.isFullscreen;
			if (fs) autoFsDoneRef.current = true;
			setIsFullscreen(fs);
			renderer.resize();
		};
		document.addEventListener("fullscreenchange", onFsChange);
		document.addEventListener("webkitfullscreenchange", onFsChange);
		const offDesktopFs = window.bloodkeepDesktop?.onFullscreenChange?.(onFsChange) || null;
		setIsFullscreen(input.isFullscreen);
		const detachAutoFs = () => {
			window.removeEventListener("click", onFirstGesture, true);
			window.removeEventListener("keydown", onFirstGesture, true);
			window.removeEventListener("touchend", onFirstGesture, true);
		};
		const onUnlockAudio = () => {
			audio.resume();
			window.removeEventListener("pointerdown", onUnlockAudio, true);
			window.removeEventListener("keydown", onUnlockAudio, true);
		};
		window.addEventListener("pointerdown", onUnlockAudio, true);
		window.addEventListener("keydown", onUnlockAudio, true);
		const onFirstGesture = (ev) => {
			audio.resume();
			if (inIframe || autoFsDoneRef.current || input.isFullscreen) {
				detachAutoFs();
				return;
			}
			if (ev.target instanceof Element && ev.target.closest("a[download]")) return;
			if (ev instanceof KeyboardEvent && (ev.code === "Escape" || ev.code === "KeyF")) return;
			detachAutoFs();
			input.enterFullscreen().then((entered) => {
				if (entered) autoFsDoneRef.current = true;
			});
		};
		if (!inIframe) {
			input.enterFullscreen().then((entered) => {
				if (entered) autoFsDoneRef.current = true;
				else if (!disposed) {
					window.addEventListener("click", onFirstGesture, true);
					window.addEventListener("keydown", onFirstGesture, true);
					window.addEventListener("touchend", onFirstGesture, true);
				}
			});
		}
		const onContextLost = (ev) => {
			ev.preventDefault();
		};
		const onContextRestored = () => {
			renderer.resize();
		};
		canvas.addEventListener("webglcontextlost", onContextLost);
		canvas.addEventListener("webglcontextrestored", onContextRestored);
		const ro = new ResizeObserver(() => renderer.resize());
		ro.observe(wrap);
		let lastTime = performance.now();
		let acc = 0;
		let elapsed = 0;
		let disposed = false;
		let rafId = 0;
		let timerId = 0;
		const stepManual = (ms) => {
			let rem = Math.max(0, ms / 1e3);
			while (rem > 0) {
				const dt = Math.min(FIXED_DT, rem);
				rem -= dt;
				input.padFriction = world.aimFriction ?? 1;
				input.pad2Friction = world.player2?.aimFriction ?? 1;
				const polled = input.poll(dt);
				if (modeRef.current === "playing") {
					const p2In = world.coop && polled.p2 ? {
						moveX: polled.p2.moveX,
						moveZ: polled.p2.moveZ,
						lookYaw: polled.p2.lookYaw,
						lookPitch: polled.p2.lookPitch,
						fly: polled.p2.fly,
						disengage: polled.p2.edges.disengage,
						fire: polled.p2.fire,
						harpoon: polled.p2.harpoon,
						harpoonPad: polled.p2.harpoonPad,
						slowMo: polled.p2.slowMo,
						execute: polled.p2.edges.execute,
						sword: polled.p2.edges.sword
					} : null;
					world.update(dt, {
						moveX: polled.moveX,
						moveZ: polled.moveZ,
						lookYaw: polled.lookYaw,
						lookPitch: polled.lookPitch,
						fly: polled.fly,
						disengage: polled.edges.disengage,
						fire: polled.fire,
						harpoon: polled.harpoon,
						harpoonPad: polled.harpoonPad,
						slowMo: polled.slowMo,
						execute: polled.edges.execute,
						sword: polled.edges.sword
					}, p2In);
					hudRef.current?.updateFrame(world, dt, input.lastDevice, input.hasPad(), !!polled.p2?.pad);
				}
				elapsed += dt;
			}
			renderer.render(FIXED_DT, elapsed, 0, 0, modeRef.current === "title", 0, 0);
		};
		const onPs1Key = (ev) => {
			if (ev.code !== PS1_TOGGLE_KEY || ev.repeat || input.capturingBinding) return;
			renderer.setPs1(!renderer.ps1On);
			world.bus.emit("hud:message", { text: renderer.ps1On ? "PS1 look: ON" : "PS1 look: OFF", time: 1.2 });
		};
		window.addEventListener("keydown", onPs1Key);
		window.__bloodkeep = {
			world,
			renderer,
			audio,
			input,
			begin: beginGame,
			startLocalDeathmatch,
			pause: pauseGame,
			resume: resumeGame,
			restart: beginGame,
			returnTitle: returnToTitle,
			step: stepManual,
			get mode() {
				return modeRef.current;
			}
		};
		const afterDraw = (cb) => {
			const gl = renderer.renderer.getContext();
			if (typeof gl.fenceSync === "function") {
				const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
				gl.flush();
				const poll = () => {
					if (disposed) {
						if (sync) gl.deleteSync(sync);
						return;
					}
					if ((sync && gl.getSyncParameter(sync, gl.SYNC_STATUS)) === gl.UNSIGNALED) timerId = window.setTimeout(poll, 6);
					else {
						if (sync) gl.deleteSync(sync);
						timerId = window.setTimeout(cb, 32);
					}
				};
				timerId = window.setTimeout(poll, 6);
			} else timerId = window.setTimeout(cb, 40);
		};
		const scheduleNext = () => {
			if (disposed) return;
			if (renderer.isSoftwareGl) afterDraw(tick);
			else rafId = window.requestAnimationFrame(tick);
		};
		const tick = () => {
			if (disposed) return;
			try {
				tickBody();
			} catch (err) {
				console.error("[bloodkeep] frame error:", err);
				scheduleNext();
			}
		};
		let hostStateAcc = 0;
		let guestInputAcc = 0;
		let prevGuestButtons = "";
		let prevSpecFire = false;
		let prevSpecAlt = false;
		const tickBody = () => {
			const now = performance.now();
			const rawDt = Math.min(.05, Math.max(.001, (now - lastTime) / 1e3));
			lastTime = now;
			elapsed += rawDt;
			const netRole = onlineRoleRef.current;
			input.padFriction = netRole === "guest" ? (world.localPlayer?.aimFriction ?? 1) : (world.aimFriction ?? 1);
			input.pad2Friction = world.player2?.aimFriction ?? 1;
			const polled = input.poll(rawDt);
			if (!input.capturingBinding) {
				if (polled.edges.invert) handleToggleInvertY();
				if (polled.edges.map && modeRef.current === "playing") hudRef.current?.toggleBigMap(undefined, netRole === "guest" ? 1 : 0);
				if (world.coop && !netRole && polled.p2?.edges?.map && modeRef.current === "playing") hudRef.current?.toggleBigMap(undefined, 1);
			}
			const curMode = modeRef.current;
			if (curMode === "loading") {
				// a new world is being built and its shaders made ready: draw nothing meanwhile
				audio.update(rawDt, "paused");
				if (renderer.isSoftwareGl) timerId = window.setTimeout(tick, 60);
				else rafId = window.requestAnimationFrame(tick);
				return;
			}
			const p2e = polled.p2?.edges;
			const menuBack = polled.edges.back || !!p2e?.back;
			const menuPause = polled.edges.pause || !!p2e?.pause;
			const menuUp = polled.edges.navUp || !!p2e?.navUp;
			const menuDown = polled.edges.navDown || !!p2e?.navDown;
			const menuLeft = polled.edges.navLeft || !!p2e?.navLeft;
			const menuRight = polled.edges.navRight || !!p2e?.navRight;
			const menuConfirm = polled.edges.confirm || !!p2e?.confirm;
			const menuTabPrev = polled.edges.tabPrev || !!p2e?.tabPrev;
			const menuTabNext = polled.edges.tabNext || !!p2e?.tabNext;
			if (curMode === "title") {
				if (menuBack) screensRef.current?.back();
				else {
					if (menuTabPrev) screensRef.current?.tab?.(-1);
					if (menuTabNext) screensRef.current?.tab?.(1);
					if (menuUp) screensRef.current?.nav("up");
					if (menuDown) screensRef.current?.nav("down");
					if (menuLeft) screensRef.current?.nav("left");
					if (menuRight) screensRef.current?.nav("right");
					if (menuConfirm) {
						audio.resume();
						screensRef.current?.confirm();
					}
				}
				audio.update(rawDt, "title");
				renderer.render(rawDt, elapsed, 0, 0, true);
				scheduleNext();
				return;
			}
			if (curMode === "paused") {
				if (menuPause || menuBack) {
					if (!screensRef.current?.back()) {
						audio.uiSelect();
						resumeGame();
					}
				} else {
					if (menuTabPrev) screensRef.current?.tab?.(-1);
					if (menuTabNext) screensRef.current?.tab?.(1);
					if (menuUp) screensRef.current?.nav("up");
					if (menuDown) screensRef.current?.nav("down");
					if (menuLeft) screensRef.current?.nav("left");
					if (menuRight) screensRef.current?.nav("right");
					if (menuConfirm) screensRef.current?.confirm();
				}
				audio.update(rawDt, "paused");
				renderer.render(0, elapsed, 0, 0, false);
				scheduleNext();
				return;
			}
			if (curMode === "playing" && (polled.edges.pause || world.coop && !netRole && polled.p2?.edges?.pause)) {
				pauseGame();
				renderer.render(0, elapsed, 0, 0, false, 0, 0);
				scheduleNext();
				return;
			}
			if ((curMode === "dead" || curMode === "won") && endTimerRef.current === null) {
				if (menuBack) {
					audio.uiSelect();
					returnToTitle();
					scheduleNext();
					return;
				}
				if (menuUp) screensRef.current?.nav("up");
				if (menuDown) screensRef.current?.nav("down");
				if (menuLeft) screensRef.current?.nav("left");
				if (menuRight) screensRef.current?.nav("right");
				if (menuConfirm) {
					screensRef.current?.confirm();
					scheduleNext();
					return;
				}
			}
			if (curMode === "playing" && world.deathmatch && world.state === "playing" && !world.localPlayer?.alive) {
				const fireEdge = polled.fire && !prevSpecFire;
				const altEdge = (polled.harpoon || polled.harpoonPad) && !prevSpecAlt;
				let specDir = 0;
				if (polled.edges.navRight || polled.edges.tabNext || fireEdge) specDir = 1;
				else if (polled.edges.navLeft || polled.edges.tabPrev || altEdge || polled.edges.sword) specDir = -1;
				if (specDir !== 0) {
					const before = renderer.spectateSlot;
					const after = renderer.cycleSpectate(specDir);
					if (after >= 0 && after !== before) audio.uiMove();
				}
			}
			prevSpecFire = !!polled.fire;
			prevSpecAlt = !!(polled.harpoon || polled.harpoonPad);
			acc += rawDt;
			let steps = 0;
			let lookYaw = polled.lookYaw;
			let lookPitch = polled.lookPitch;
			let execEdge = polled.edges.execute;
			let swordEdge = polled.edges.sword;
			let disengageEdge = polled.edges.disengage;
			let lookYaw2 = polled.p2?.lookYaw || 0;
			let lookPitch2 = polled.p2?.lookPitch || 0;
			let execEdge2 = !!polled.p2?.edges?.execute;
			let swordEdge2 = !!polled.p2?.edges?.sword;
			let disengageEdge2 = !!polled.p2?.edges?.disengage;
			if (netRole === "guest") {
				const wantEdgeSend = execEdge || swordEdge || disengageEdge;
				while (acc >= FIXED_DT && steps < 6) {
					world.stepGuest(FIXED_DT, {
						moveX: polled.moveX,
						moveZ: polled.moveZ,
						lookYaw,
						lookPitch,
						fly: polled.fly,
						disengage: disengageEdge,
						fire: polled.fire,
						harpoon: polled.harpoon,
						harpoonPad: polled.harpoonPad,
						slowMo: polled.slowMo,
						execute: execEdge,
						sword: swordEdge
					});
					lookYaw = 0;
					lookPitch = 0;
					execEdge = false;
					swordEdge = false;
					disengageEdge = false;
					acc -= FIXED_DT;
					steps++;
				}
				if (steps === 6) acc = 0;
				guestInputAcc += rawDt;
				const btnSig = `${polled.fire?1:0}${polled.harpoon?1:0}${polled.fly?1:0}${polled.slowMo?1:0}`;
				if (wantEdgeSend || btnSig !== prevGuestButtons || guestInputAcc >= .033) {
					guestInputAcc = 0;
					prevGuestButtons = btnSig;
					const localPl = world.localPlayer || world.player2;
					online.sendGuestInput({
						moveX: polled.moveX,
						moveZ: polled.moveZ,
						yaw: localPl.yaw,
						pitch: localPl.pitch,
						fly: polled.fly,
						fire: polled.fire,
						harpoon: polled.harpoon,
						harpoonPad: polled.harpoonPad,
						slowMo: polled.slowMo,
						sword: polled.edges.sword,
						execute: polled.edges.execute,
						disengage: polled.edges.disengage
					});
				}
			} else {
				const remoteInputFor = (slot) => {
					const rem = remoteGuestInputsRef.current[slot];
					const pl = world.allPlayers[slot];
					if (!rem || !pl || pl.isBot) return null;
					const inp = {
						moveX: rem.moveX,
						moveZ: rem.moveZ,
						lookYaw: rem.hasYaw ? wrapAngleDiff(pl.yaw, rem.yaw) : 0,
						lookPitch: rem.hasYaw ? rem.pitch - pl.pitch : 0,
						fly: rem.fly,
						disengage: rem.disengage,
						fire: rem.fire,
						harpoon: rem.harpoon,
						harpoonPad: rem.harpoonPad,
						slowMo: rem.slowMo,
						execute: rem.execute,
						sword: rem.sword
					};
					rem.sword = false;
					rem.execute = false;
					rem.disengage = false;
					return inp;
				};
				while (acc >= FIXED_DT && steps < 6) {
					let p2In = null;
					let extraInputs = null;
					if (netRole === "host") {
						p2In = remoteInputFor(1);
						extraInputs = {
							2: remoteInputFor(2),
							3: remoteInputFor(3)
						};
					} else if (world.coop && polled.p2) {
						p2In = {
							moveX: polled.p2.moveX,
							moveZ: polled.p2.moveZ,
							lookYaw: lookYaw2,
							lookPitch: lookPitch2,
							fly: polled.p2.fly,
							disengage: disengageEdge2,
							fire: polled.p2.fire,
							harpoon: polled.p2.harpoon,
							harpoonPad: polled.p2.harpoonPad,
							slowMo: polled.p2.slowMo,
							execute: execEdge2,
							sword: swordEdge2
						};
					}
					world.update(FIXED_DT, {
						moveX: polled.moveX,
						moveZ: polled.moveZ,
						lookYaw,
						lookPitch,
						fly: polled.fly,
						disengage: disengageEdge,
						fire: polled.fire,
						harpoon: polled.harpoon,
						harpoonPad: polled.harpoonPad,
						slowMo: polled.slowMo,
						execute: execEdge,
						sword: swordEdge
					}, p2In, extraInputs);
					lookYaw = 0;
					lookPitch = 0;
					execEdge = false;
					swordEdge = false;
					disengageEdge = false;
					lookYaw2 = 0;
					lookPitch2 = 0;
					execEdge2 = false;
					swordEdge2 = false;
					disengageEdge2 = false;
					acc -= FIXED_DT;
					steps++;
				}
				if (steps === 6) acc = 0;
				if (netRole === "host" && online.partnerConnected) {
					hostStateAcc += rawDt;
					if (hostStateAcc >= .04) {
						hostStateAcc = 0;
						online.sendHostState(world.serializeNetState());
					}
				}
			}
			audio.update(rawDt, curMode);
			const padNow = input.hasPad();
			hudRef.current?.updateFrame(world, rawDt, input.lastDevice, padNow, !!polled.p2?.pad);
			// no mouse pointer over the game while a controller is plugged in
			const cur = padNow ? "none" : "";
			if (canvas.style.cursor !== cur) canvas.style.cursor = cur;
			const rYaw1 = netRole === "guest" ? 0 : polled.lookYaw;
			const rPitch1 = netRole === "guest" ? 0 : polled.lookPitch;
			const rYaw2 = netRole === "guest" ? polled.lookYaw : (polled.p2?.lookYaw || 0);
			const rPitch2 = netRole === "guest" ? polled.lookPitch : (polled.p2?.lookPitch || 0);
			renderer.render(rawDt, elapsed, rYaw1, rPitch1, false, rYaw2, rPitch2);
			scheduleNext();
		};
		// get every shader + texture of the first world ready before showing anything
		await renderer.prewarm((p) => loader.set(.62 + .36 * p));
		renderer.render(0, elapsed, 0, 0, firstMode === "title");
		loader.hide();
		applyMode(firstMode);
		if (firstMode === "playing") showLevelBanner(world.levelIndex);
		const urlJoinCode = readJoinCodeFromUrl();
		if (urlJoinCode && firstMode === "title") {
			clearJoinCodeFromUrl();
			setOnlineInitialTab("join");
			setOnlineInitialCode(urlJoinCode);
			setOnlineModalOpen(true);
			online.joinRoom(urlJoinCode);
		}
		lastTime = performance.now();
		scheduleNext();
		cleanup = () => {
			disposed = true;
			if (rafId) window.cancelAnimationFrame(rafId);
			if (timerId) window.clearTimeout(timerId);
			if (endTimerRef.current !== null) window.clearTimeout(endTimerRef.current);
			if (netUnbindEventsRef.current) {
				netUnbindEventsRef.current();
				netUnbindEventsRef.current = null;
			}
			online.dispose();
			onlineCoopRef.current = null;
			ro.disconnect();
			detachAutoFs();
			window.removeEventListener("pointerdown", earlyFs, true);
			window.removeEventListener("keydown", earlyFs, true);
			window.removeEventListener("pointerdown", onUnlockAudio, true);
			window.removeEventListener("keydown", onUnlockAudio, true);
			canvas.removeEventListener("click", onCanvasClick);
			canvas.removeEventListener("webglcontextlost", onContextLost);
			canvas.removeEventListener("webglcontextrestored", onContextRestored);
			document.removeEventListener("fullscreenchange", onFsChange);
			document.removeEventListener("webkitfullscreenchange", onFsChange);
			offDesktopFs?.();
			offDie();
			offWon();
			offClear();
			offLoaded();
			offEnter();
			window.clearTimeout(fadeTimer);
			fade.remove();
			window.clearTimeout(towerBannerTimer);
			towerBanner.remove();
			unbindRumble();
			unbindHud?.();
			input.releaseLock();
			input.dispose();
			audio.dispose();
			renderer.dispose();
			window.removeEventListener("keydown", onPs1Key);
			delete window.__bloodkeep;
			engineRef.current = null;
		};
		if (cancelled) cleanup();
		})();
		return () => {
			cancelled = true;
			if (cleanup) cleanup();
		};
	}, [
		applyMode,
		beginGame,
		captureSummary,
		enterOnlineLobby,
		handleToggleInvertY,
		handleToggleMute,
		pauseGame,
		resetRemoteGuestInput,
		resumeGame,
		returnToTitle,
		startLocalDeathmatch,
		startOnlineMatch
	]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
		className: "relative w-screen h-screen overflow-hidden bg-[#050403]",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: canvasWrapRef,
				className: "fixed inset-0 z-0",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("canvas", {
					ref: canvasRef,
					tabIndex: 0,
					className: "w-full h-full block pixel-canvas cursor-crosshair outline-none"
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Hud, {
				ref: hudRef,
				visible: mode !== "title",
				muted,
				coop,
				deathmatch,
				splitLayout,
				onlineRole: onlineState.role,
				onlineInfo: onlineState,
				onToggleMute: handleToggleMute,
				onTogglePause: () => mode === "paused" ? resumeGame() : pauseGame()
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(GameScreens, {
				ref: screensRef,
				mode,
				showEndModal,
				audioVolume,
				musicVolume,
				invertY,
				sens,
				sensX,
				sensY,
				padSensMult,
				bindings,
				isFullscreen,
				godMode,
				infAmmo,
				infHealth,
				infFly,
				infSlowMo,
				shadowsEnabled,
				antialias,
				brightnessPct: Math.round(brightness * 100),
				renderResLabel: (RES_OPTIONS.find((o) => o.id === renderRes) || RES_OPTIONS[0]).label,
				splitLayout,
				summary,
				onlineState,
				onlineModalOpen,
				onlineInitialTab,
				onlineInitialMode,
				onlineInitialCode,
				onOpenOnlineCoop: handleOpenOnlineCoop,
				onCloseOnlineCoop: handleCloseOnlineCoop,
				onHostCreate: handleHostCreate,
				onHostSetLevel: handleHostSetLevel,
				onHostSetMode: handleHostSetMode,
				onHostSetBots: handleHostSetBots,
				onHostSetBotDifficulty: handleHostSetBotDifficulty,
				onHostLaunch: handleHostLaunch,
				onStartLocalDeathmatch: startLocalDeathmatch,
				onJoinRoom: handleJoinRoom,
				onLeaveRoom: handleLeaveRoom,
				onStart: beginGame,
				onResume: resumeGame,
				onRestart: () => deathmatchRef.current && !onlineRoleRef.current
					? startLocalDeathmatch(engineRef.current?.world?.levelIndex || 1, localDmBotCountRef.current, localDmBotDifficultyRef.current)
					: beginGame(undefined, coopRef.current),
				onReturnLobby: handleReturnToLobby,
				onReturnTitle: () => returnToTitle(false),
				onExit: exitToDesktop,
				onSetAudioVolume: handleSetAudioVolume,
				onAdjustAudioVolume: handleAdjustAudioVolume,
				onSetMusicVolume: handleSetMusicVolume,
				onAdjustMusicVolume: handleAdjustMusicVolume,
				onToggleInvertY: handleToggleInvertY,
				onSetSens: handleSetSens,
				onAdjustSens: handleAdjustSens,
				onSetSensX: handleSetSensX,
				onAdjustSensX: handleAdjustSensX,
				onSetSensY: handleSetSensY,
				onAdjustSensY: handleAdjustSensY,
				onSetPadSens: handleSetPadSens,
				onAdjustPadSens: handleAdjustPadSens,
				onSetBinding: handleSetBinding,
				onResetBindings: handleResetBindings,
				onCapturingChange: handleCapturingChange,
				onTextInputFocusChange: handleTextInputFocusChange,
				onToggleFullscreen: handleToggleFullscreen,
				onToggleGodMode: handleToggleGodMode,
				onToggleInfAmmo: handleToggleInfAmmo,
				onToggleInfHealth: handleToggleInfHealth,
				onToggleInfFly: handleToggleInfFly,
				onToggleInfSlowMo: handleToggleInfSlowMo,
				onToggleShadows: handleToggleShadows,
				onToggleAntialias: handleToggleAntialias,
				onCycleRes: handleCycleRes,
				onSetBrightness: handleSetBrightness,
				onAdjustBrightness: handleAdjustBrightness,
				onToggleSplitLayout: handleToggleSplitLayout,
				onUiMove: handleUiMove,
				onUiSelect: handleUiSelect
			})
		]
	});
}

export { FIXED_DT, datasetStateFor, App };
