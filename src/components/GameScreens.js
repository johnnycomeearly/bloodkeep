import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";
import { MOUSE } from "three";
import { ACTION_LABELS, ACTION_ORDER, PAD_ACTIONS, formatBindLabel, isMobileDevice } from "../game/settings.js";
import { SETTINGS_TABS, SETTINGS_INITIAL_FOCUS, getTitleMenuLayout, getMultiplayerMenuLayout, stepMenuIndex, stepTitleMenuIndex, stepSettingsTab, resolveTitleAction, resolveMultiplayerAction } from "../game/menuNav.js";
import { TitleLogo } from "./TitleLogo.js";
import { OnlineCoopModal, copyText } from "./OnlineCoopModal.js";
// src/components/GameScreens.tsx
function formatTime(sec) {
	const total = Math.max(0, Math.floor(sec));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${String(s).padStart(2, "0")}`;
}
var LEVEL_SELECT_LIST = [
	{ id: 1, name: "Castle", sub: "Level 1 · Blood Keep" },
	{ id: 2, name: "Forest", sub: "Level 2 · Cursed Woods" },
	{ id: 3, name: "Tower", sub: "Level 3 · The Spire" },
	{ id: 4, name: "Heaven", sub: "Level 4 · Golden Clouds" },
	{ id: 5, name: "Hell", sub: "Level 5 · River of Fire" }
];
var GameScreens = (0, import_react.forwardRef)(function GameScreens({ mode, showEndModal, audioVolume, musicVolume, invertY, sens, sensX, sensY, padSensMult, bindings, isFullscreen, godMode, infAmmo, infHealth, infFly, infSlowMo, shadowsEnabled, antialias, renderResLabel, brightnessPct, splitLayout = "horizontal", summary, onlineState, onlineModalOpen, onlineInitialTab = "host", onlineInitialMode = "coop", onlineInitialCode = "", onOpenOnlineCoop, onCloseOnlineCoop, onHostCreate, onHostSetLevel, onHostSetMode, onHostSetBots, onHostSetBotDifficulty, onHostLaunch, onStartLocalDeathmatch, onJoinRoom, onLeaveRoom, onStart, onResume, onRestart, onReturnLobby, onReturnTitle, onExit, onSetAudioVolume, onAdjustAudioVolume, onSetMusicVolume, onAdjustMusicVolume, onToggleInvertY, onSetSens, onAdjustSens, onSetSensX, onAdjustSensX, onSetSensY, onAdjustSensY, onSetPadSens, onAdjustPadSens, onSetBinding, onResetBindings, onCapturingChange, onTextInputFocusChange, onToggleFullscreen, onToggleGodMode, onToggleInfAmmo, onToggleInfHealth, onToggleInfFly, onToggleInfSlowMo, onToggleShadows, onToggleAntialias, onCycleRes, onSetBrightness, onAdjustBrightness, onToggleSplitLayout, onUiMove, onUiSelect }, ref) {
	const isPc = !isMobileDevice();
	const showExitBtn = !!(onlineState?.isDesktop || (typeof navigator !== "undefined" && /Electron\//i.test(navigator.userAgent || "")));
	const [exeInfo, setExeInfo] = (0, import_react.useState)(null);
	const [exeDl, setExeDl] = (0, import_react.useState)({ active: false, pct: 0, loadedMb: 0, totalMb: 0, readyUrl: "", error: "" });
	const exeBlobUrlRef = (0, import_react.useRef)("");
	(0, import_react.useEffect)(() => () => {
		if (exeBlobUrlRef.current) {
			URL.revokeObjectURL(exeBlobUrlRef.current);
			exeBlobUrlRef.current = "";
		}
	}, []);
	(0, import_react.useEffect)(() => {
		if (showExitBtn || typeof window === "undefined" || window.location.protocol === "file:") return;
		let alive = true;
		fetch("/api/exe-info", { credentials: "same-origin", cache: "no-store" })
			.then((r) => (r.ok ? r.json() : null))
			.then((info) => {
				if (alive && info && info.available && info.size > 0) setExeInfo(info);
			})
			.catch(() => {});
		return () => { alive = false; };
	}, [showExitBtn]);
	const handleDownloadExe = (0, import_react.useCallback)(async () => {
		if (!exeInfo?.available || exeDl.active) return;
		const total = exeInfo.size;
		const chunkSize = exeInfo.chunkSize || 8 * 1024 * 1024;
		const totalMb = Math.round(total / (1024 * 1024));
		if (exeBlobUrlRef.current) {
			URL.revokeObjectURL(exeBlobUrlRef.current);
			exeBlobUrlRef.current = "";
		}
		setExeDl({ active: true, pct: 0, loadedMb: 0, totalMb, readyUrl: "", error: "" });
		try {
			const parts = [];
			let offset = 0;
			while (offset < total) {
				const len = Math.min(chunkSize, total - offset);
				const res = await fetch(`/api/exe-chunk?offset=${offset}&length=${len}`, {
					credentials: "same-origin",
					cache: "no-store"
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const buf = await res.arrayBuffer();
				if (buf.byteLength !== len) throw new Error("Incomplete chunk received");
				parts.push(buf);
				offset += buf.byteLength;
				setExeDl({
					active: true,
					pct: Math.min(100, Math.round(offset / total * 100)),
					loadedMb: Math.round(offset / (1024 * 1024)),
					totalMb,
					readyUrl: "",
					error: ""
				});
			}
			const blob = new Blob(parts, { type: "application/octet-stream" });
			const url = URL.createObjectURL(blob);
			exeBlobUrlRef.current = url;
			const a = document.createElement("a");
			a.href = url;
			a.download = exeInfo.filename || "Satans-Angel.exe";
			a.style.display = "none";
			document.body.appendChild(a);
			a.click();
			setTimeout(() => a.remove(), 1000);
			setExeDl({ active: false, pct: 100, loadedMb: totalMb, totalMb, readyUrl: url, error: "" });
		} catch (err) {
			setExeDl({ active: false, pct: 0, loadedMb: 0, totalMb, readyUrl: "", error: err?.message || "Download failed" });
		}
	}, [exeInfo, exeDl.active]);
	const [pauseCopied, setPauseCopied] = (0, import_react.useState)(false);
	const settingsScrollRef = (0, import_react.useRef)(null);
	const onlineModalRef = (0, import_react.useRef)(null);
	const [settingsOpen, setSettingsOpen] = (0, import_react.useState)(false);
	const [multiplayerOpen, setMultiplayerOpen] = (0, import_react.useState)(false);
	const [settingsTab, setSettingsTab] = (0, import_react.useState)("general");
	const [capturingAction, setCapturingAction] = (0, import_react.useState)(null);
	const [captureSecsLeft, setCaptureSecsLeft] = (0, import_react.useState)(10);
	const [focusIdx, setFocusIdx] = (0, import_react.useState)(0);
	const settingsOpenRef = (0, import_react.useRef)(settingsOpen);
	settingsOpenRef.current = settingsOpen;
	const multiplayerOpenRef = (0, import_react.useRef)(multiplayerOpen);
	multiplayerOpenRef.current = multiplayerOpen;
	const settingsTabRef = (0, import_react.useRef)(settingsTab);
	settingsTabRef.current = settingsTab;
	const [padCol, setPadColState] = (0, import_react.useState)(0);
	const padColRef = (0, import_react.useRef)(0);
	const setPadCol = (v) => {
		padColRef.current = v;
		setPadColState(v);
	};
	const capturingRef = (0, import_react.useRef)(capturingAction);
	capturingRef.current = capturingAction;
	const focusRef = (0, import_react.useRef)(focusIdx);
	const titleTopFocusRef = (0, import_react.useRef)(0);
	const focusFromNavRef = (0, import_react.useRef)(false);
	const setFocus = (0, import_react.useCallback)((next, playSound = false, fromNav = false) => {
		if (next === focusRef.current) return;
		focusFromNavRef.current = fromNav;
		focusRef.current = next;
		setFocusIdx(next);
		if (playSound) onUiMove?.();
	}, [onUiMove]);
	(0, import_react.useEffect)(() => {
		if (!settingsOpen || !focusFromNavRef.current) return;
		focusFromNavRef.current = false;
		const container = settingsScrollRef.current;
		if (!container) return;
		const row = container.querySelector(`[data-menu-row="${focusIdx}"]`);
		if (row) row.scrollIntoView({
			block: "nearest",
			behavior: "smooth"
		});
		else if (focusIdx === 0) container.scrollTo({
			top: 0,
			behavior: "smooth"
		});
	}, [
		focusIdx,
		settingsOpen,
		settingsTab
	]);
	const closeSettings = (0, import_react.useCallback)(() => {
		setCapturingAction(null);
		capturingRef.current = null;
		onCapturingChange(false);
		padColRef.current = 0;
		setPadColState(0);
		setSettingsOpen(false);
		settingsOpenRef.current = false;
		focusRef.current = 0;
		setFocusIdx(0);
	}, [onCapturingChange]);
	const openSettings = (0, import_react.useCallback)(() => {
		setSettingsTab("general");
		settingsTabRef.current = "general";
		setSettingsOpen(true);
		settingsOpenRef.current = true;
		focusRef.current = SETTINGS_INITIAL_FOCUS;
		setFocusIdx(SETTINGS_INITIAL_FOCUS);
	}, []);
	const openMultiplayer = (0, import_react.useCallback)(() => {
		setMultiplayerOpen(true);
		multiplayerOpenRef.current = true;
		focusRef.current = 0;
		setFocusIdx(0);
	}, []);
	const closeMultiplayer = (0, import_react.useCallback)((restoreFocus = 1) => {
		setMultiplayerOpen(false);
		multiplayerOpenRef.current = false;
		focusRef.current = restoreFocus;
		setFocusIdx(restoreFocus);
	}, []);
	const beginCapture = (0, import_react.useCallback)((action) => {
		setCaptureSecsLeft(10);
		setCapturingAction(action);
		capturingRef.current = action;
		onCapturingChange(true);
	}, [onCapturingChange]);
	const endCapture = (0, import_react.useCallback)(() => {
		setCapturingAction(null);
		capturingRef.current = null;
		setCaptureSecsLeft(10);
		onCapturingChange(false);
	}, [onCapturingChange]);
	(0, import_react.useEffect)(() => {
		if (mode === "playing") {
			if (settingsOpenRef.current) closeSettings();
			if (multiplayerOpenRef.current) closeMultiplayer(0);
			return;
		}
		if ((mode === "dead" || mode === "won") && !showEndModal) return;
		if (settingsOpenRef.current) closeSettings();
		if (multiplayerOpenRef.current) closeMultiplayer(0);
		const isGuestEnd = (mode === "dead" || mode === "won") && onlineState?.role === "guest";
		const initialFocus = isGuestEnd ? 2 : 0;
		focusRef.current = initialFocus;
		setFocusIdx(initialFocus);
		document.activeElement?.blur?.();
	}, [
		mode,
		showEndModal,
		onlineState?.role,
		closeSettings,
		closeMultiplayer
	]);
	(0, import_react.useEffect)(() => {
		if (!capturingAction) return;
		const isPad1 = capturingAction.startsWith("pad_");
		const isPad2 = capturingAction.startsWith("pad2_");
		const isPadCapture = isPad1 || isPad2;
		const CAPTURE_TIMEOUT_MS = 1e4;
		const startedAt = Date.now();
		setCaptureSecsLeft(10);
		let padTimer = 0;
		const cancelTimer = window.setTimeout(() => {
			endCapture();
			onUiMove?.();
		}, CAPTURE_TIMEOUT_MS);
		const countdownTimer = window.setInterval(() => {
			const left = Math.max(1, Math.ceil((CAPTURE_TIMEOUT_MS - (Date.now() - startedAt)) / 1000));
			setCaptureSecsLeft(left);
		}, 250);
		if (isPadCapture) {
			const held0 = /* @__PURE__ */ new Set();
			const readPad = () => {
				const all = navigator.getGamepads
					? Array.from(navigator.getGamepads())
						.filter((p) => p && p.connected && p.buttons.length >= 6)
						.sort((a, b) => (b.mapping === "standard" ? 1 : 0) - (a.mapping === "standard" ? 1 : 0))
					: [];
				return isPad2 ? all[1] || all[0] || null : all[0] || null;
			};
			const p0 = readPad();
			if (p0) p0.buttons.forEach((b, i) => {
				if (b.pressed) held0.add(i);
			});
			padTimer = window.setInterval(() => {
				const p = readPad();
				if (!p) return;
				for (let i = 0; i < p.buttons.length; i++) {
					const down = p.buttons[i].pressed || p.buttons[i].value > .5;
					if (!down) held0.delete(i);
					else if (!held0.has(i)) {
						onSetBinding(capturingAction, "Pad" + i);
						endCapture();
						onUiSelect?.();
						return;
					}
				}
			}, 40);
		}
		const onKey = (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			if (ev.code === "Escape") {
				endCapture();
				onUiMove?.();
				return;
			}
			if (isPadCapture) return;
			onSetBinding(capturingAction, ev.code);
			endCapture();
			onUiSelect?.();
		};
		const onMouse = (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			if (isPadCapture) return;
			if (ev.button >= 0 && ev.button <= 4) {
				onSetBinding(capturingAction, `Mouse${ev.button}`);
				endCapture();
				onUiSelect?.();
			}
		};
		const onCtx = (ev) => {
			ev.preventDefault();
		};
		const timer = window.setTimeout(() => {
			window.addEventListener("mousedown", onMouse, true);
			window.addEventListener("contextmenu", onCtx, true);
		}, 60);
		window.addEventListener("keydown", onKey, true);
		return () => {
			window.clearTimeout(timer);
			window.clearInterval(padTimer);
			window.clearTimeout(cancelTimer);
			window.clearInterval(countdownTimer);
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("mousedown", onMouse, true);
			window.removeEventListener("contextmenu", onCtx, true);
		};
	}, [
		capturingAction,
		endCapture,
		onSetBinding,
		onUiMove,
		onUiSelect
	]);
	const propsRef = (0, import_react.useRef)({
		mode,
		showEndModal,
		onlineModalOpen,
		onOpenOnlineCoop,
		onCloseOnlineCoop,
		onStart,
		onResume,
		onRestart,
		onReturnTitle,
		onExit,
		onSetAudioVolume,
		onAdjustAudioVolume,
		onAdjustMusicVolume,
		onToggleInvertY,
		onAdjustSens,
		onAdjustSensX,
		onAdjustSensY,
		onAdjustPadSens,
		onResetBindings,
		onToggleFullscreen,
		onToggleGodMode,
		onToggleInfAmmo,
		onToggleInfHealth,
		onToggleInfFly,
		onToggleInfSlowMo,
		onToggleShadows,
		onToggleAntialias,
		onCycleRes,
		onAdjustBrightness,
		onToggleSplitLayout,
		onUiMove,
		onUiSelect
	});
	propsRef.current = {
		mode,
		showEndModal,
		onlineState,
		onlineModalOpen,
		onOpenOnlineCoop,
		onCloseOnlineCoop,
		onStart,
		onResume,
		onRestart,
		onReturnLobby,
		onReturnTitle,
		onExit,
		onSetAudioVolume,
		onAdjustAudioVolume,
		onAdjustMusicVolume,
		onToggleInvertY,
		onAdjustSens,
		onAdjustSensX,
		onAdjustSensY,
		onAdjustPadSens,
		onResetBindings,
		onToggleFullscreen,
		onToggleGodMode,
		onToggleInfAmmo,
		onToggleInfHealth,
		onToggleInfFly,
		onToggleInfSlowMo,
		onToggleShadows,
		onToggleAntialias,
		onCycleRes,
		onAdjustBrightness,
		onToggleSplitLayout,
		onUiMove,
		onUiSelect
	};
	const generalBackIdx = isPc ? 4 : 3;
	const videoBackIdx = 6;
	const controlsBindStart = 6;
	const controlsResetIdx = controlsBindStart + ACTION_ORDER.length;
	const controlsBackIdx = controlsResetIdx + 1;
	const levelsBackIdx = LEVEL_SELECT_LIST.length + 1;
	const cheatsBackIdx = 6;
	const titleLayout = getTitleMenuLayout(showExitBtn);
	const mpLayout = getMultiplayerMenuLayout(isPc);
	const multiplayerIdx = titleLayout.multiplayerIdx;
	const settingsIdx = titleLayout.settingsIdx;
	const exitIdx = titleLayout.exitIdx;
	const titleCount = titleLayout.count;
	(0, import_react.useImperativeHandle)(ref, () => ({
		nav(dir) {
			const p = propsRef.current;
			if (p.mode === "playing") return;
			if ((p.mode === "dead" || p.mode === "won") && !p.showEndModal) return;
			if (capturingRef.current) return;
			if (p.onlineModalOpen && p.mode === "title") {
				onlineModalRef.current?.nav(dir);
				return;
			}
			const cur = focusRef.current;
			if (settingsOpenRef.current) {
				const tab = settingsTabRef.current;
				const maxIdx = tab === "general" ? generalBackIdx : tab === "video" ? videoBackIdx : tab === "levels" ? levelsBackIdx : tab === "cheats" ? cheatsBackIdx : controlsBackIdx;
				if (dir === "left" || dir === "right") {
					if (cur === 0) {
						const nextTab = stepSettingsTab(tab, dir === "right" ? 1 : -1);
						setSettingsTab(nextTab);
						settingsTabRef.current = nextTab;
						padColRef.current = 0;
						setPadColState(0);
						settingsScrollRef.current?.scrollTo?.({ top: 0, behavior: "auto" });
						p.onUiMove?.();
						return;
					}
					if (tab === "controls") {
						const stepDir = dir === "right" ? 1 : -1;
						if (cur === 1) {
							p.onAdjustSens(stepDir * 5);
							p.onUiSelect?.();
						} else if (cur === 2) {
							p.onAdjustSensX(stepDir * .05);
							p.onUiSelect?.();
						} else if (cur === 3) {
							p.onAdjustSensY(stepDir * .05);
							p.onUiSelect?.();
						} else if (cur === 4) {
							p.onAdjustPadSens(stepDir * .05);
							p.onUiSelect?.();
						} else if (cur === 5) {
							p.onToggleInvertY();
							p.onUiSelect?.();
						} else if (cur >= controlsBindStart && cur < controlsResetIdx) {
							// controller / keyboard: cycle between Key/Mouse (0), Pad 1 (1), and Pad 2 (2 on PC)
							const canPad = PAD_ACTIONS.includes(ACTION_ORDER[cur - controlsBindStart]);
							const maxCol = canPad ? isPc ? 2 : 1 : 0;
							const want = Math.max(0, Math.min(maxCol, padColRef.current + stepDir));
							if (want !== padColRef.current) {
								setPadCol(want);
								p.onUiMove?.();
							}
						}
					} else if (tab === "general") {
						const stepDir = dir === "right" ? 1 : -1;
						if (cur === 1) {
							p.onAdjustAudioVolume(stepDir * .05);
							p.onUiSelect?.();
						} else if (cur === 2) {
							p.onAdjustMusicVolume(stepDir * .05);
							p.onUiSelect?.();
						} else if (isPc && cur === 3) {
							p.onToggleSplitLayout?.();
							p.onUiSelect?.();
						}
					} else if (tab === "video") {
						const stepDir = dir === "right" ? 1 : -1;
						if (cur === 1) {
							p.onToggleShadows();
							p.onUiSelect?.();
						} else if (cur === 2) {
							p.onToggleAntialias();
							p.onUiSelect?.();
						} else if (cur === 3) {
							p.onCycleRes(stepDir);
							p.onUiSelect?.();
						} else if (cur === 4) {
							p.onAdjustBrightness(stepDir * .05);
							p.onUiSelect?.();
						} else if (cur === 5) {
							p.onToggleFullscreen();
							p.onUiSelect?.();
						}
					} else if (tab === "cheats") {
						if (cur === 1) {
							p.onToggleGodMode();
							p.onUiSelect?.();
						} else if (cur === 2) {
							p.onToggleInfAmmo?.();
							p.onUiSelect?.();
						} else if (cur === 3) {
							p.onToggleInfHealth?.();
							p.onUiSelect?.();
						} else if (cur === 4) {
							p.onToggleInfFly?.();
							p.onUiSelect?.();
						} else if (cur === 5) {
							p.onToggleInfSlowMo?.();
							p.onUiSelect?.();
						}
					}
					return;
				}
				{
					const nf = (cur + (dir === "down" ? 1 : -1) + (maxIdx + 1)) % (maxIdx + 1);
					if (tab === "controls" && padColRef.current > 0 && !(nf >= controlsBindStart && nf < controlsResetIdx && PAD_ACTIONS.includes(ACTION_ORDER[nf - controlsBindStart]))) setPadCol(0);
					setFocus(nf, true, true);
				}
				return;
			}
			if (multiplayerOpenRef.current && p.mode === "title") {
				setFocus(stepMenuIndex(cur, dir, mpLayout.count), true, true);
				return;
			}
			if (p.mode === "title") {
				if (cur >= 0 && cur <= 2) titleTopFocusRef.current = cur;
				const next = stepTitleMenuIndex(cur, dir, showExitBtn, titleTopFocusRef.current);
				if (next >= 0 && next <= 2) titleTopFocusRef.current = next;
				setFocus(next, true, true);
				return;
			}
			if (p.mode === "paused") {
				const isOnlinePause = !!p.onlineState?.role;
				const isGuestPause = p.onlineState?.role === "guest";
				const hasInviteBtn = isOnlinePause && !!p.onlineState?.roomCode;
				const hasLobbyBtn = isOnlinePause && !isGuestPause && !!p.onReturnLobby;
				const bottomRow = isGuestPause ? [4] : hasLobbyBtn ? [2, 3, 4] : [2, 4];
				if (dir === "left" || dir === "right") {
					const bi = bottomRow.indexOf(cur);
					if (bi >= 0 && bottomRow.length > 1) {
						const nextBi = (bi + (dir === "right" ? 1 : -1) + bottomRow.length) % bottomRow.length;
						setFocus(bottomRow[nextBi], true);
					}
					return;
				}
				if (dir === "up") {
					if (cur === 5) setFocus(bottomRow[0], true);
					else if (cur === 0) setFocus(hasInviteBtn ? 5 : bottomRow[0], true);
					else if (bottomRow.includes(cur)) setFocus(1, true);
					else setFocus(cur - 1, true);
					return;
				}
				if (cur === 5) setFocus(0, true);
				else if (bottomRow.includes(cur)) setFocus(hasInviteBtn ? 5 : 0, true);
				else if (cur === 1) setFocus(bottomRow[0], true);
				else setFocus(cur + 1, true);
				return;
			}
			{
				const isOnlineEnd = !!p.onlineState?.role;
				const isGuestEnd = p.onlineState?.role === "guest";
				const endOrder = isGuestEnd ? [2] : (isOnlineEnd && p.onReturnLobby) ? [0, 1, 2] : [0, 2];
				const idx = endOrder.indexOf(cur);
				const step = dir === "up" || dir === "left" ? -1 : 1;
				const next = idx < 0 ? endOrder[0] : endOrder[(idx + step + endOrder.length) % endOrder.length];
				setFocus(next, true);
			}
		},
		confirm() {
			const p = propsRef.current;
			if (p.mode === "playing") return;
			if ((p.mode === "dead" || p.mode === "won") && !p.showEndModal) return;
			if (capturingRef.current) return;
			if (p.onlineModalOpen && p.mode === "title") {
				onlineModalRef.current?.confirm();
				return;
			}
			const cur = focusRef.current;
			p.onUiSelect?.();
			if (settingsOpenRef.current) {
				const tab = settingsTabRef.current;
				if (cur === 0) {
					const nextTab = SETTINGS_TABS[(SETTINGS_TABS.indexOf(tab) + 1) % SETTINGS_TABS.length];
					setSettingsTab(nextTab);
					settingsTabRef.current = nextTab;
					setPadCol(0);
					return;
				}
				if (tab === "general") {
					if (cur === 1) p.onAdjustAudioVolume(.05);
					else if (cur === 2) p.onAdjustMusicVolume(.05);
					else if (isPc && cur === 3) p.onToggleSplitLayout?.();
					else closeSettings();
					return;
				}
				if (tab === "video") {
					if (cur === 1) p.onToggleShadows();
					else if (cur === 2) p.onToggleAntialias();
					else if (cur === 3) p.onCycleRes(1);
					else if (cur === 4) p.onAdjustBrightness(.05);
					else if (cur === 5) p.onToggleFullscreen();
					else closeSettings();
					return;
				}
				if (tab === "levels") {
					if (cur >= 1 && cur <= LEVEL_SELECT_LIST.length) {
						const lvl = LEVEL_SELECT_LIST[cur - 1];
						closeSettings();
						p.onStart(lvl.id, false);
						return;
					}
					closeSettings();
					return;
				}
				if (tab === "cheats") {
					if (cur === 1) p.onToggleGodMode();
					else if (cur === 2) p.onToggleInfAmmo?.();
					else if (cur === 3) p.onToggleInfHealth?.();
					else if (cur === 4) p.onToggleInfFly?.();
					else if (cur === 5) p.onToggleInfSlowMo?.();
					else closeSettings();
					return;
				}
				if (cur === 1) {
					p.onAdjustSens(5);
					return;
				}
				if (cur === 2) {
					p.onAdjustSensX(.05);
					return;
				}
				if (cur === 3) {
					p.onAdjustSensY(.05);
					return;
				}
				if (cur === 4) {
					p.onAdjustPadSens(.05);
					return;
				}
				if (cur === 5) {
					p.onToggleInvertY();
					return;
				}
				if (cur >= controlsBindStart && cur < controlsResetIdx) {
					const act = ACTION_ORDER[cur - controlsBindStart];
					const canPad = PAD_ACTIONS.includes(act);
					const col = padColRef.current;
					beginCapture(col === 2 && isPc && canPad ? "pad2_" + act : col === 1 && canPad ? "pad_" + act : act);
					return;
				}
				if (cur === controlsResetIdx) {
					p.onResetBindings();
					return;
				}
				closeSettings();
				return;
			}
			if (multiplayerOpenRef.current && p.mode === "title") {
				const act = resolveMultiplayerAction(cur, isPc);
				if (act === "online") p.onOpenOnlineCoop?.();
				else if (act === "splitscreen") {
					closeMultiplayer(0);
					p.onStart(undefined, true);
				} else closeMultiplayer(multiplayerIdx);
				return;
			}
			if (p.mode === "title") {
				const act = resolveTitleAction(cur, showExitBtn);
				if (act === "start") p.onStart(undefined, false);
				else if (act === "multiplayer") openMultiplayer();
				else if (act === "settings") openSettings();
				else if (act === "exit") p.onExit();
				return;
			}
			if (p.mode === "paused") {
				const isGuestPause = p.onlineState?.role === "guest";
				const hasLobbyBtn = !!p.onlineState?.role && !isGuestPause && !!p.onReturnLobby;
				if (cur === 5 && p.onlineState?.roomCode) {
					copyText(p.onlineState.inviteUrl || p.onlineState.roomCode).then(() => {
						setPauseCopied(true);
						window.setTimeout(() => setPauseCopied(false), 1600);
					});
					return;
				}
				if (cur === 0) p.onResume();
				else if (cur === 1) openSettings();
				else if (cur === 2 && !isGuestPause) p.onRestart();
				else if (cur === 3 && hasLobbyBtn) p.onReturnLobby();
				else p.onReturnTitle();
				return;
			}
			const isGuestEnd = p.onlineState?.role === "guest";
			const hasLobbyEnd = !!p.onlineState?.role && !isGuestEnd && !!p.onReturnLobby;
			if (cur === 0 && !isGuestEnd) p.onRestart();
			else if (cur === 1 && hasLobbyEnd) p.onReturnLobby();
			else p.onReturnTitle();
		},
		tab(dir) {
			const p = propsRef.current;
			if (p.mode === "playing" || capturingRef.current) return;
			if (p.onlineModalOpen && p.mode === "title") {
				onlineModalRef.current?.tab(dir);
				return;
			}
			if (settingsOpenRef.current) {
				const nextTab = stepSettingsTab(settingsTabRef.current, dir);
				setSettingsTab(nextTab);
				settingsTabRef.current = nextTab;
				padColRef.current = 0;
				setPadColState(0);
				focusFromNavRef.current = true;
				focusRef.current = SETTINGS_INITIAL_FOCUS;
				setFocusIdx(SETTINGS_INITIAL_FOCUS);
				settingsScrollRef.current?.scrollTo?.({ top: 0, behavior: "auto" });
				p.onUiMove?.();
			}
		},
		back() {
			if (capturingRef.current) {
				endCapture();
				return true;
			}
			if (propsRef.current.onlineModalOpen) {
				if (onlineModalRef.current?.back()) return true;
				propsRef.current.onUiSelect?.();
				propsRef.current.onCloseOnlineCoop?.();
				return true;
			}
			if (settingsOpenRef.current) {
				propsRef.current.onUiSelect?.();
				closeSettings();
				return true;
			}
			if (multiplayerOpenRef.current && propsRef.current.mode === "title") {
				propsRef.current.onUiSelect?.();
				closeMultiplayer(multiplayerIdx);
				return true;
			}
			return false;
		}
	}), [
		beginCapture,
		closeMultiplayer,
		closeSettings,
		endCapture,
		isPc,
		mpLayout.count,
		multiplayerIdx,
		openMultiplayer,
		openSettings,
		setFocus,
		showExitBtn,
		titleCount
	]);
	if (mode === "playing") return null;
	const preventNativeFocus = (e) => e.preventDefault();
	if (settingsOpen && (mode === "title" || mode === "paused")) {
		const sensPct = Math.round(sens / .0021 * 100);
		const sensXPct = Math.round(sensX * 100);
		const sensYPct = Math.round(sensY * 100);
		const padPct = Math.round(padSensMult * 100);
		const audioPct = Math.round((audioVolume ?? 1) * 100);
		const musicPct = Math.round(musicVolume * 100);
		const rowCls = (idx, hasBorder = true) => `flex items-center justify-between py-2 px-3 transition-colors border ${focusIdx === idx ? "bg-[#261a14] border-[#e6b368]/80 text-[#f8e1b6]" : hasBorder ? "bg-transparent border-transparent border-b-[#251a14] text-[#cbb08b]" : "bg-transparent border-transparent text-[#cbb08b]"}`;
		const stepBtnCls = (idx) => `cursor-pointer w-7 h-7 border font-bold transition-colors ${focusIdx === idx ? "bg-[#38251c] border-[#e6b368] text-[#f8e1b6]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`;
		const toggleBtnCls = (idx) => `cursor-pointer px-3 py-1 border tracking-[0.14em] transition-colors ${focusIdx === idx ? "bg-[#38251c] border-[#e6b368] text-[#f8e1b6]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`;
		const sliderCls = (idx) => `cursor-pointer w-28 sm:w-32 h-2 appearance-none bg-[#211713] border transition-colors [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-[#130d0b] [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-none [&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-[#130d0b] ${focusIdx === idx ? "border-[#e6b368] [&::-webkit-slider-thumb]:bg-[#f8e1b6] [&::-moz-range-thumb]:bg-[#f8e1b6]" : "border-[#543e2f] [&::-webkit-slider-thumb]:bg-[#e6b368] [&::-moz-range-thumb]:bg-[#e6b368]"}`;
		const renderSlider = (idx, ariaLabel, valuePct, min, max, onChangePct, displayText = `${valuePct}%`) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex items-center gap-2.5",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					type: "range",
					min,
					max,
					step: 1,
					tabIndex: -1,
					"aria-label": ariaLabel,
					value: Math.max(min, Math.min(max, valuePct)),
					onChange: (e) => {
						onChangePct(Number(e.target.value));
					},
					onPointerUp: (e) => {
						e.currentTarget.blur();
						onUiSelect?.();
					},
					className: sliderCls(idx)
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "w-11 text-right tabular-nums",
					children: displayText
				})
			]
		});
		const backIdx = settingsTab === "general" ? generalBackIdx : settingsTab === "video" ? videoBackIdx : settingsTab === "levels" ? levelsBackIdx : settingsTab === "cheats" ? cheatsBackIdx : controlsBackIdx;
		return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "fixed inset-0 z-30 menu-scroll flex items-start sm:items-center justify-center bg-[#060403]/82 px-3 py-4 sm:px-4 sm:py-6 select-none",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: `my-auto w-full ${settingsTab === "controls" && isPc ? "max-w-2xl" : "max-w-xl"} max-h-[calc(100dvh-2rem)] sm:max-h-[90dvh] flex flex-col bg-[#130d0b] border-2 border-[#594232] shadow-[0_20px_54px_rgba(0,0,0,0.95)] p-5 sm:p-6`,
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "shrink-0 flex items-center justify-between border-b border-[#34251c] pb-3 mb-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "font-display text-2xl font-bold tracking-[0.22em] text-[#f2d6a6]",
							children: "SETTINGS"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "font-mono text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
							children: mode === "title" ? "Main Menu" : "Paused"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						role: "tablist",
						"aria-label": "Settings tabs",
						"data-focused": focusIdx === 0 ? "true" : "false",
						className: `shrink-0 flex items-center gap-1.5 mb-4 p-1 border transition-colors ${focusIdx === 0 ? "border-[#e6b368] bg-[#1e1511] ring-1 ring-[#e6b368]/70" : "border-[#33241c] bg-[#0e0908]"}`,
						onMouseEnter: () => setFocus(0, true),
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							"aria-label": "Previous tab (LB)",
							onMouseDown: preventNativeFocus,
							onClick: () => {
								const nextTab = stepSettingsTab(settingsTabRef.current, -1);
								onUiMove?.();
								setPadCol(0);
								setSettingsTab(nextTab);
								settingsTabRef.current = nextTab;
								setFocus(SETTINGS_INITIAL_FOCUS, false);
								settingsScrollRef.current?.scrollTo?.({ top: 0, behavior: "auto" });
							},
							className: `cursor-pointer shrink-0 px-2 py-2 font-mono text-[10px] font-bold tracking-[0.1em] uppercase border transition-colors ${focusIdx === 0 ? "bg-[#2a1d17] text-[#f3cb74] border-[#c68f56]" : "bg-[#160f0c] text-[#9e846b] hover:text-[#e3c89e] border-[#3c2b21]"}`,
							children: "LB"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex-1 grid grid-cols-2 sm:grid-cols-5 gap-1.5",
							children: [
								{ id: "general", label: "General", tracking: "tracking-[0.1em]" },
								{ id: "video", label: "Video", tracking: "tracking-[0.1em]" },
								{ id: "controls", label: "Controls", tracking: "tracking-[0.06em] leading-tight" },
								{ id: "levels", label: "Levels", tracking: "tracking-[0.1em]" },
								{ id: "cheats", label: "Cheats", tracking: "tracking-[0.1em]" }
							].map((t) => {
								const active = settingsTab === t.id;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									role: "tab",
									"aria-selected": active,
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										setPadCol(0);
										setSettingsTab(t.id);
										settingsTabRef.current = t.id;
										setFocus(SETTINGS_INITIAL_FOCUS, false);
										settingsScrollRef.current?.scrollTo?.({ top: 0, behavior: "auto" });
									},
									className: `cursor-pointer py-2 px-1 font-mono text-[10px] sm:text-[11px] font-bold ${t.tracking} uppercase transition-colors flex items-center justify-center gap-1 ${active ? (focusIdx === 0 ? "bg-[#8d1b16] text-[#fff1cf] border border-[#f3cb74]" : "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]") : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
									children: [active && focusIdx === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										"aria-hidden": true,
										className: "text-[#f3cb74]",
										children: "▸"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: t.label })]
								}, t.id);
							})
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							"aria-label": "Next tab (RB)",
							onMouseDown: preventNativeFocus,
							onClick: () => {
								const nextTab = stepSettingsTab(settingsTabRef.current, 1);
								onUiMove?.();
								setPadCol(0);
								setSettingsTab(nextTab);
								settingsTabRef.current = nextTab;
								setFocus(SETTINGS_INITIAL_FOCUS, false);
								settingsScrollRef.current?.scrollTo?.({ top: 0, behavior: "auto" });
							},
							className: `cursor-pointer shrink-0 px-2 py-2 font-mono text-[10px] font-bold tracking-[0.1em] uppercase border transition-colors ${focusIdx === 0 ? "bg-[#2a1d17] text-[#f3cb74] border-[#c68f56]" : "bg-[#160f0c] text-[#9e846b] hover:text-[#e3c89e] border-[#3c2b21]"}`,
							children: "RB"
						})]
					}),
					settingsTab === "general" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						ref: settingsScrollRef,
						className: "min-h-0 flex-1 space-y-1 menu-scroll pr-1.5 font-mono text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 1,
								className: rowCls(1),
								onMouseEnter: () => setFocus(1, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 1 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "MAIN VOLUME"]
								}), renderSlider(1, "Main Volume", audioPct, 0, 100, (pct) => onSetAudioVolume(pct / 100))]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 2,
								className: rowCls(2, isPc),
								onMouseEnter: () => setFocus(2, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 2 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "MUSIC VOLUME"]
								}), renderSlider(2, "Music Volume", musicPct, 0, 100, (pct) => onSetMusicVolume?.(pct / 100), musicPct === 0 ? "OFF" : `${musicPct}%`)]
							}),
							isPc && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 3,
								className: rowCls(3, false),
								onMouseEnter: () => setFocus(3, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 3 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "SPLIT-SCREEN LAYOUT"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleSplitLayout?.();
									},
									className: toggleBtnCls(3),
									children: splitLayout === "vertical" ? "VERTICAL" : "HORIZONTAL"
								})]
							})
						]
					}) : settingsTab === "video" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						ref: settingsScrollRef,
						className: "min-h-0 flex-1 space-y-1 menu-scroll pr-1.5 font-mono text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 1,
								className: rowCls(1),
								onMouseEnter: () => setFocus(1, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 1 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "REAL-TIME SHADOWS"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleShadows();
									},
									className: toggleBtnCls(1),
									children: shadowsEnabled ? "ON" : "OFF"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 2,
								className: rowCls(2),
								onMouseEnter: () => setFocus(2, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 2 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "ANTI-ALIASING"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleAntialias();
									},
									className: toggleBtnCls(2),
									children: antialias ? "ON" : "OFF"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 3,
								className: rowCls(3),
								onMouseEnter: () => setFocus(3, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 3 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "INTERNAL RESOLUTION"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onCycleRes(-1);
											},
											className: stepBtnCls(3),
											children: "-"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "w-16 text-center tabular-nums",
											children: renderResLabel
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onCycleRes(1);
											},
											className: stepBtnCls(3),
											children: "+"
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 4,
								className: rowCls(4),
								onMouseEnter: () => setFocus(4, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 4 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "BRIGHTNESS"]
								}), renderSlider(4, "Brightness", brightnessPct, 50, 200, (pct) => onSetBrightness?.(pct / 100))]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 5,
								className: rowCls(5, false),
								onMouseEnter: () => setFocus(5, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 5 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "FULLSCREEN"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleFullscreen();
									},
									className: toggleBtnCls(5),
									children: isFullscreen ? "ON" : "OFF"
								})]
							})
						]
					}) : settingsTab === "controls" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						ref: settingsScrollRef,
						className: "min-h-0 flex-1 space-y-1 menu-scroll pr-1.5 font-mono text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 1,
								className: rowCls(1),
								onMouseEnter: () => setFocus(1, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 1 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "MOUSE SENSITIVITY"]
								}), renderSlider(1, "Mouse Sensitivity", sensPct, 25, 380, (pct) => onSetSens?.(pct / 100 * .0021))]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 2,
								className: rowCls(2),
								onMouseEnter: () => setFocus(2, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 2 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "HORIZONTAL X SENS"]
								}), renderSlider(2, "Horizontal X Sensitivity", sensXPct, 40, 200, (pct) => onSetSensX?.(pct / 100))]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 3,
								className: rowCls(3),
								onMouseEnter: () => setFocus(3, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 3 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "VERTICAL Y SENS"]
								}), renderSlider(3, "Vertical Y Sensitivity", sensYPct, 40, 200, (pct) => onSetSensY?.(pct / 100))]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 4,
								className: rowCls(4),
								onMouseEnter: () => setFocus(4, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 4 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "GAMEPAD SENSITIVITY"]
								}), renderSlider(4, "Gamepad Sensitivity", padPct, 40, 220, (pct) => onSetPadSens?.(pct / 100))]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 5,
								className: rowCls(5, false),
								onMouseEnter: () => setFocus(5, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 5 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "INVERT Y AXIS"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleInvertY();
									},
									className: toggleBtnCls(5),
									children: invertY ? "ON" : "OFF"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between px-3 pt-2.5 pb-1.5 border-t border-b border-[#34251c] text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Action" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "flex gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "min-w-[96px] text-center",
										children: "Key / Mouse"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "min-w-[96px] text-center",
										children: isPc ? "Pad 1" : "Pad"
									}), isPc && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "min-w-[96px] text-center text-[#d6a96a]",
										children: "Pad 2"
									})]
								})]
							}), ACTION_ORDER.map((action, idx) => {
								const rowIndex = controlsBindStart + idx;
							const isCapturing = capturingAction === action;
							const isCapPad1 = capturingAction === "pad_" + action;
							const isCapPad2 = capturingAction === "pad2_" + action;
							const hasPad = PAD_ACTIONS.includes(action);
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": rowIndex,
								className: rowCls(rowIndex, idx < ACTION_ORDER.length - 1),
								onMouseEnter: () => setFocus(rowIndex, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.1em] uppercase flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === rowIndex ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), ACTION_LABELS[action]]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "flex gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										tabIndex: -1,
										onMouseDown: preventNativeFocus,
										onClick: () => {
											onUiSelect?.();
											setPadCol(0);
											beginCapture(action);
										},
										className: `cursor-pointer min-w-[96px] px-2.5 py-1 border tracking-[0.12em] text-center transition-colors ${isCapturing ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : focusIdx === rowIndex && padCol === 0 ? "bg-[#38251c] border-[#e6b368] text-[#f8e1b6]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`,
										children: isCapturing ? `KEY (${captureSecsLeft}s)` : formatBindLabel(bindings[action])
									}), hasPad ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										tabIndex: -1,
										onMouseDown: preventNativeFocus,
										onClick: () => {
											onUiSelect?.();
											setPadCol(1);
											beginCapture("pad_" + action);
										},
										className: `cursor-pointer min-w-[96px] px-2.5 py-1 border tracking-[0.12em] text-center transition-colors ${isCapPad1 ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : focusIdx === rowIndex && padCol === 1 ? "bg-[#38251c] border-[#e6b368] text-[#f8e1b6]" : "bg-[#1b1613] hover:bg-[#32231c] border-[#543e2f] text-[#c9b08a]"}`,
										children: isCapPad1 ? `P1 (${captureSecsLeft}s)` : formatBindLabel(bindings["pad_" + action] || "")
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "min-w-[96px]" }), isPc && (hasPad ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										tabIndex: -1,
										onMouseDown: preventNativeFocus,
										onClick: () => {
											onUiSelect?.();
											setPadCol(2);
											beginCapture("pad2_" + action);
										},
										className: `cursor-pointer min-w-[96px] px-2.5 py-1 border tracking-[0.12em] text-center transition-colors ${isCapPad2 ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : focusIdx === rowIndex && padCol === 2 ? "bg-[#38251c] border-[#e6b368] text-[#f8e1b6]" : "bg-[#18171c] hover:bg-[#2b2732] border-[#4b4252] text-[#d6c29d]"}`,
										children: isCapPad2 ? `P2 (${captureSecsLeft}s)` : formatBindLabel(bindings["pad2_" + action] || "")
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "min-w-[96px]" }))]
								})]
							}, action);
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							"data-menu-row": controlsResetIdx,
							className: "pt-2",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								tabIndex: -1,
								onMouseDown: preventNativeFocus,
								onMouseEnter: () => setFocus(controlsResetIdx, true),
								onClick: () => {
									onUiSelect?.();
									onResetBindings();
								},
								className: `cursor-pointer w-full py-2 font-mono text-xs uppercase tracking-[0.18em] border transition-colors ${focusIdx === controlsResetIdx ? "bg-[#33221a] border-[#e6b368] text-[#f8e1b6]" : "bg-[#1c1410] hover:bg-[#2a1e18] border-[#4e3a2c] text-[#cbb08b]"}`,
								children: [focusIdx === controlsResetIdx ? "▸ " : "", "Reset Default Bindings"]
							})
						})]
					}) : settingsTab === "levels" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						ref: settingsScrollRef,
						className: "min-h-0 flex-1 space-y-1.5 menu-scroll pr-1.5 font-mono text-xs",
						children: [LEVEL_SELECT_LIST.map((lvl, idx) => {
							const rowIndex = idx + 1;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": rowIndex,
								className: rowCls(rowIndex, idx < LEVEL_SELECT_LIST.length - 1),
								onMouseEnter: () => setFocus(rowIndex, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === rowIndex ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-display font-bold tracking-[0.16em] uppercase text-sm text-[#f2d6a6]",
											children: lvl.name
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-[10px] tracking-[0.12em] text-[#9b8068] uppercase",
											children: lvl.sub
										})]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "flex items-center gap-2",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										tabIndex: -1,
										onMouseDown: preventNativeFocus,
										onClick: () => {
											onUiSelect?.();
											closeSettings();
											onStart(lvl.id, false);
										},
										className: `cursor-pointer px-3.5 py-1.5 border font-bold tracking-[0.14em] uppercase transition-colors ${focusIdx === rowIndex ? "bg-[#8d1b16] border-[#f3cb74] text-[#fff1cf]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`,
										children: "Play"
									})
								})]
							}, lvl.id);
						})]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						ref: settingsScrollRef,
						className: "min-h-0 flex-1 space-y-1 menu-scroll pr-1.5 font-mono text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 1,
								className: rowCls(1),
								onMouseEnter: () => setFocus(1, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 1 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "tracking-[0.12em]",
											children: "GOD MODE"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-[10px] tracking-[0.1em] text-[#9b8068] uppercase",
											children: "Health, Ammo, Flying & Slo-Mo"
										})]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleGodMode();
									},
									className: toggleBtnCls(1),
									children: godMode ? "ON" : "OFF"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 2,
								className: rowCls(2),
								onMouseEnter: () => setFocus(2, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 2 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "INFINITE AMMO"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleInfAmmo?.();
									},
									className: toggleBtnCls(2),
									children: infAmmo ? "ON" : "OFF"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 3,
								className: rowCls(3),
								onMouseEnter: () => setFocus(3, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 3 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "INFINITE HEALTH"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleInfHealth?.();
									},
									className: toggleBtnCls(3),
									children: infHealth ? "ON" : "OFF"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 4,
								className: rowCls(4),
								onMouseEnter: () => setFocus(4, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 4 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "INFINITE FLYING"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleInfFly?.();
									},
									className: toggleBtnCls(4),
									children: infFly ? "ON" : "OFF"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 5,
								className: rowCls(5, false),
								onMouseEnter: () => setFocus(5, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 5 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "INFINITE SLO-MO"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onClick: () => {
										onUiSelect?.();
										onToggleInfSlowMo?.();
									},
									className: toggleBtnCls(5),
									children: infSlowMo ? "ON" : "OFF"
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "shrink-0 mt-4 pt-3 border-t border-[#34251c]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(backIdx, true),
							onClick: () => {
								onUiSelect?.();
								closeSettings();
							},
							className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.22em] uppercase border transition-all flex items-center justify-center gap-2 ${focusIdx === backIdx ? "bg-[#991d17] text-[#f8e1b6] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#7a1612] hover:bg-[#991d17] text-[#f8e1b6] border-[#c68f56]"}`,
							children: [focusIdx === backIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#f3cb74]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Back" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-3 font-mono text-[10px] tracking-[0.12em] text-[#8d745d] text-center uppercase",
							children: capturingAction ? capturingAction.startsWith("pad2_") ? `Press a button on Controller 2 · Esc or wait ${captureSecsLeft}s to cancel` : capturingAction.startsWith("pad_") ? `Press a gamepad button · Esc or wait ${captureSecsLeft}s to cancel` : `Press any key or mouse button · Esc or wait ${captureSecsLeft}s to cancel` : "Arrows / D-Pad Navigate · Left/Right Adjust · LB/RB Tabs · Enter / A Select · Esc / B Back"
						})]
					})
				]
			})
		});
	}
	if (onlineModalOpen && mode === "title") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(OnlineCoopModal, {
		ref: onlineModalRef,
		onlineState: onlineState || {},
		initialTab: onlineInitialTab,
		initialMode: onlineInitialMode,
		initialCode: onlineInitialCode,
		onHostCreate,
		onHostSetLevel,
		onHostSetMode,
		onHostSetBots,
		onHostSetBotDifficulty,
		onHostLaunch,
		onStartLocalDeathmatch,
		onJoinRoom,
		onLeaveRoom,
		onClose: onCloseOnlineCoop,
		onInputFocusChange: onTextInputFocusChange || onCapturingChange,
		onUiMove,
		onUiSelect
	});
	if (multiplayerOpen && mode === "title") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-30 menu-scroll flex items-start sm:items-center justify-center bg-[#060403]/82 px-3 py-4 sm:px-4 sm:py-6 select-none",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full max-w-lg bg-[#130d0b] border-2 border-[#594232] shadow-[0_20px_54px_rgba(0,0,0,0.92)] p-6 sm:p-7",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between border-b border-[#34251c] pb-3.5 mb-5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "font-display text-2xl font-bold tracking-[0.22em] text-[#f2d6a6]",
						children: "MULTIPLAYER"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-mono text-[11px] tracking-[0.14em] text-[#9b8068] uppercase",
						children: "Main Menu"
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(mpLayout.onlineIdx, true),
							onClick: () => {
								onUiSelect?.();
								onOpenOnlineCoop?.();
							},
							className: `cursor-pointer w-full text-left px-5 py-4 border-2 transition-all flex items-center justify-between gap-3 ${focusIdx === mpLayout.onlineIdx ? "bg-[#224c68] border-[#96d8ff] text-[#fff1cf] ring-2 ring-[#96d8ff]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#153145]/95 hover:bg-[#1e435d] border-[#5f9ec4] text-[#f8e1b6]"}`,
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-col",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "font-display font-bold tracking-[0.2em] uppercase text-sm sm:text-base flex items-center gap-2",
											children: [
												focusIdx === mpLayout.onlineIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													"aria-hidden": true,
													className: "text-[#96d8ff] text-xs",
													children: "▸"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Online" })
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "mt-1 font-mono text-[11px] tracking-[0.1em] text-[#b9d9ee] uppercase",
											children: "Co-op (2P) · Deathmatch (4P)"
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									"aria-hidden": true,
									className: "font-mono text-xs tracking-[0.16em] text-[#96d8ff] uppercase",
									children: "→"
								})
							]
						}),
						isPc && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(mpLayout.splitScreenIdx, true),
							onClick: () => {
								onUiSelect?.();
								closeMultiplayer(0);
								onStart(undefined, true);
							},
							className: `cursor-pointer w-full text-left px-5 py-4 border-2 transition-all flex items-center justify-between gap-3 ${focusIdx === mpLayout.splitScreenIdx ? "bg-[#8a2e14] border-[#f3cb74] text-[#fff1cf] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#5a1e10]/95 hover:bg-[#7b2914] border-[#c68f56] text-[#f8e1b6]"}`,
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-col",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "font-display font-bold tracking-[0.2em] uppercase text-sm sm:text-base flex items-center gap-2",
											children: [
												focusIdx === mpLayout.splitScreenIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													"aria-hidden": true,
													className: "text-[#f3cb74] text-xs",
													children: "▸"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Split-Screen Co-op" })
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "mt-1 font-mono text-[11px] tracking-[0.1em] text-[#e6c59c] uppercase",
											children: "Local 2-Player · Shared Screen"
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									"aria-hidden": true,
									className: "font-mono text-xs tracking-[0.16em] text-[#f3cb74] uppercase",
									children: "→"
								})
							]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-5 pt-4 border-t border-[#2d2018]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(mpLayout.backIdx, true),
							onClick: () => {
								onUiSelect?.();
								closeMultiplayer(multiplayerIdx);
							},
							className: `cursor-pointer w-full py-2.5 font-display font-bold tracking-[0.22em] uppercase text-xs border-2 transition-all flex items-center justify-center gap-2 ${focusIdx === mpLayout.backIdx ? "bg-[#991d17] text-[#fff1cf] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1d1410] hover:bg-[#2a1d17] text-[#cbb08b] border-[#4e3a2c]"}`,
							children: [
								focusIdx === mpLayout.backIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									"aria-hidden": true,
									className: "text-[#f3cb74]",
									children: "▸"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Back" })
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-3 font-mono text-[10px] tracking-[0.08em] text-[#8d745d] text-center uppercase",
							children: "Arrows / D-Pad Navigate · Enter / A Select · Esc / B Back"
						})
					]
				})
			]
		})
	});
	if (mode === "title") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-20 menu-scroll flex flex-col items-center px-2 sm:px-4 py-4 select-none",
		style: { background: "radial-gradient(ellipse at 50% 46%, rgba(8, 5, 4, 0.06) 0%, rgba(7, 4, 3, 0.44) 68%, rgba(4, 2, 2, 0.78) 100%)" },
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full flex flex-col items-center",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TitleLogo, {}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-4 sm:mt-6 flex flex-wrap items-center justify-center gap-3.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					"data-start": "true",
					"data-focused": focusIdx === 0 ? "true" : "false",
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => {
						titleTopFocusRef.current = 0;
						setFocus(0, true);
					},
					onClick: () => {
						onUiSelect?.();
						onStart(undefined, false);
					},
					className: `cursor-pointer font-display font-bold tracking-[0.24em] uppercase text-sm sm:text-base px-10 py-3.5 active:translate-y-px text-[#f8e1b6] border-2 shadow-[0_6px_22px_rgba(0,0,0,0.85)] transition-all flex items-center gap-2 ${focusIdx === 0 ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#0a0605]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
					children: [focusIdx === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#f3cb74] text-xs",
						children: "▸"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Enter Keep" })]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					"data-focused": focusIdx === multiplayerIdx ? "true" : "false",
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => {
						titleTopFocusRef.current = multiplayerIdx;
						setFocus(multiplayerIdx, true);
					},
					onClick: () => {
						onUiSelect?.();
						openMultiplayer();
					},
					className: `cursor-pointer font-display font-bold tracking-[0.2em] uppercase text-sm sm:text-base px-8 py-3.5 active:translate-y-px text-[#f8e1b6] border-2 shadow-[0_6px_22px_rgba(0,0,0,0.85)] transition-all flex items-center gap-2 ${focusIdx === multiplayerIdx ? "bg-[#224c68] border-[#96d8ff] ring-2 ring-[#96d8ff]/80 ring-offset-2 ring-offset-[#0a0605]" : "bg-[#153145]/95 hover:bg-[#1e435d] border-[#5f9ec4]"}`,
					children: [focusIdx === multiplayerIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#96d8ff] text-xs",
						children: "▸"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Multiplayer" })]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					"data-focused": focusIdx === settingsIdx ? "true" : "false",
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => {
						titleTopFocusRef.current = settingsIdx;
						setFocus(settingsIdx, true);
					},
					onClick: () => {
						onUiSelect?.();
						openSettings();
					},
					className: `cursor-pointer font-display font-bold tracking-[0.22em] uppercase text-sm sm:text-base px-8 py-3.5 active:translate-y-px border-2 shadow-[0_6px_22px_rgba(0,0,0,0.85)] transition-all flex items-center gap-2 ${focusIdx === settingsIdx ? "bg-[#2a1d17] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/80 ring-offset-2 ring-offset-[#0a0605]" : "bg-[#150f0d]/92 hover:bg-[#241915] text-[#d6ba91] border-[#594232]"}`,
					children: [focusIdx === settingsIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#e6b368] text-xs",
						children: "▸"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Settings" })]
				})]
			}), showExitBtn && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-4",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					"data-focused": focusIdx === exitIdx ? "true" : "false",
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => setFocus(exitIdx, true),
					onClick: () => {
						onUiSelect?.();
						onExit();
					},
					className: `cursor-pointer font-display font-bold tracking-[0.18em] uppercase text-xs px-5 py-2.5 border-2 flex items-center gap-2 ${focusIdx === exitIdx ? "bg-[#2a1d17] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/80 ring-offset-2 ring-offset-[#0a0605]" : "bg-[#150f0d]/92 hover:bg-[#241915] text-[#d6ba91] border-[#594232]"}`,
					children: [focusIdx === exitIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#e6b368] text-xs",
						children: "▸"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Exit to Desktop" })]
				})
			}), !showExitBtn && exeInfo?.available && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-4 flex flex-col items-center gap-1.5",
				children: [exeDl.readyUrl ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
					href: exeDl.readyUrl,
					download: exeInfo.filename || "Satans-Angel.exe",
					onMouseDown: preventNativeFocus,
					className: "cursor-pointer font-display font-bold tracking-[0.18em] uppercase text-xs px-6 py-2.5 border-2 shadow-[0_6px_18px_rgba(0,0,0,0.8)] transition-all bg-[#2d4a22] hover:bg-[#3a612c] text-[#f5f0d6] border-[#9fd478]",
					children: `Save ${exeInfo.filename || "Satans-Angel.exe"} (${exeDl.totalMb} MB Ready)`
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					tabIndex: -1,
					disabled: exeDl.active,
					onMouseDown: preventNativeFocus,
					onClick: () => {
						onUiSelect?.();
						handleDownloadExe();
					},
					className: `cursor-pointer font-display font-bold tracking-[0.18em] uppercase text-xs px-6 py-2.5 border-2 shadow-[0_6px_18px_rgba(0,0,0,0.8)] transition-all ${exeDl.active ? "bg-[#221a14] text-[#f3cb74] border-[#c68f56] cursor-wait" : "bg-[#150f0d]/92 hover:bg-[#241915] text-[#e6c99b] border-[#7a5a3a] hover:border-[#e6b368]"}`,
					children: exeDl.active
						? `Downloading .EXE... ${exeDl.pct}% (${exeDl.loadedMb}/${exeDl.totalMb} MB)`
						: `Download Windows .EXE (${Math.round(exeInfo.size / (1024 * 1024))} MB)`
				}), exeDl.error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "font-mono text-[11px] text-[#f0766c]",
					children: `Download error: ${exeDl.error}`
				})]
			})]
		})
	});
	if (mode === "paused") {
		const isOnline = !!(onlineState && onlineState.role);
		const isGuest = onlineState?.role === "guest";
		const isDmPause = onlineState?.mode === "deathmatch" || !!summary?.deathmatch;
		const showPauseLobby = isOnline && !isGuest && !!onReturnLobby;
		return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-20 menu-scroll flex justify-center bg-[#060403]/72 px-4 py-6 select-none",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full max-w-sm bg-[#130d0b] border-2 border-[#594232] shadow-[0_18px_48px_rgba(0,0,0,0.92)] p-7",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between border-b border-[#34251c] pb-3.5 mb-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "font-display text-2xl font-bold tracking-[0.22em] text-[#f2d6a6]",
					children: "PAUSED"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "font-mono text-[11px] tracking-[0.14em] text-[#9b8068] uppercase",
					children: summary.chamber
				})]
			}), isOnline && onlineState.roomCode && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mb-4 px-3 py-2 bg-[#0d0807] border border-[#4e3a2c] flex items-center justify-between gap-2 font-mono text-[11px]",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "text-[#cbb08b]",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#9b8068] text-[9px] block uppercase tracking-[0.14em]", children: isGuest ? "Online Guest" : "Online Host Room" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f6d99c] font-bold tracking-[0.2em]", children: onlineState.roomCode })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(5, true),
						onClick: () => {
							onUiSelect?.();
							copyText(onlineState.inviteUrl || onlineState.roomCode).then(() => {
								setPauseCopied(true);
								window.setTimeout(() => setPauseCopied(false), 1600);
							});
						},
						className: `cursor-pointer px-2.5 py-1 border text-[10px] font-bold tracking-[0.12em] uppercase transition-all flex items-center gap-1 ${focusIdx === 5 ? "bg-[#38251c] border-[#f3cb74] text-[#fff1cf] ring-2 ring-[#f3cb74]/80 ring-offset-1 ring-offset-[#0d0807]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`,
						children: [
							focusIdx === 5 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74]", children: "▸" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: pauseCopied ? "Copied!" : "Copy Invite" })
						]
					})
				]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-2.5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(0, true),
						onClick: () => {
							onUiSelect?.();
							onResume();
						},
						className: `cursor-pointer w-full py-3 text-[#f8e1b6] font-display font-bold text-sm tracking-[0.22em] uppercase border transition-all flex items-center justify-center gap-2 ${focusIdx === 0 ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
						children: [focusIdx === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#f3cb74] text-xs",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Resume" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(1, true),
						onClick: () => {
							onUiSelect?.();
							openSettings();
						},
						className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.22em] uppercase border transition-all flex items-center justify-center gap-2 ${focusIdx === 1 ? "bg-[#31221a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1f1612] hover:bg-[#2d201a] text-[#d9bc8c] border-[#4e3a2c]"}`,
						children: [focusIdx === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#e6b368]",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Settings" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: isGuest ? "grid grid-cols-1 gap-2.5" : showPauseLobby ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2.5",
						children: [!isGuest && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(2, true),
							onClick: () => {
								onUiSelect?.();
								onRestart();
							},
							className: `cursor-pointer py-2.5 font-display font-bold text-xs tracking-[0.16em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 2 ? "bg-[#31221a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1f1612] hover:bg-[#2d201a] text-[#d9bc8c] border-[#4e3a2c]"}`,
							children: [focusIdx === 2 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#e6b368]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Restart" })]
						}), showPauseLobby && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(3, true),
							onClick: () => {
								onUiSelect?.();
								onReturnLobby();
							},
							className: `cursor-pointer py-2.5 font-display font-bold text-xs tracking-[0.16em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 3 ? "bg-[#224c68] text-[#f8e1b6] border-[#96d8ff] ring-2 ring-[#96d8ff]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#152836] hover:bg-[#1d394c] text-[#9ed5f5] border-[#446f8c]"}`,
							children: [focusIdx === 3 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#96d8ff]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Lobby" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(4, true),
							onClick: () => {
								onUiSelect?.();
								onReturnTitle();
							},
							className: `cursor-pointer py-2.5 font-display font-bold text-xs tracking-[0.16em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 4 ? "bg-[#31221a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1f1612] hover:bg-[#2d201a] text-[#b89b74] border-[#4e3a2c]"}`,
							children: [focusIdx === 4 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#e6b368]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: isOnline ? "Leave" : "Title" })]
						})]
					})
				]
			})]
		})
	});
	}
	if (!showEndModal) return null;
	const isOnlineGuestEnd = onlineState?.role === "guest";
	const isOnlineActiveEnd = !!onlineState?.role;
	const isDmEnd = onlineState?.mode === "deathmatch" || !!summary?.deathmatch;
	const showEndLobby = isOnlineActiveEnd && !isOnlineGuestEnd && !!onReturnLobby;
	if (mode === "dead") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-20 menu-scroll flex justify-center bg-[#180404]/78 px-4 py-6 select-none",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full max-w-md bg-[#120909] border-2 border-[#781b16] shadow-[0_18px_50px_rgba(0,0,0,0.94)] p-8 text-center",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "font-display text-3xl sm:text-4xl font-black tracking-[0.22em] text-[#df362b]",
					style: { textShadow: "0 3px 0 #260706" },
					children: "YOU DIED"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mt-2 font-mono text-xs tracking-[0.14em] text-[#9b786c] uppercase",
					children: ["Fallen in ", summary.chamber]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-2 gap-3 my-6 py-4 border-y border-[#361715]",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-mono text-[10px] tracking-[0.18em] text-[#8d6d62]",
						children: "SLAIN"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "font-display text-2xl font-bold tabular-nums text-[#f1d4a4] mt-0.5",
						children: [
							summary.kills,
							" / ",
							summary.total
						]
					})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-mono text-[10px] tracking-[0.18em] text-[#8d6d62]",
						children: "TIME"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-display text-2xl font-bold tabular-nums text-[#f1d4a4] mt-0.5",
						children: formatTime(summary.time)
					})] })]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col gap-2.5",
					children: [isOnlineGuestEnd ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "w-full py-3 px-4 text-[#d3b68d] font-mono text-[11px] tracking-[0.18em] uppercase border border-[#4a3228] bg-[#1a110e]",
						children: "Waiting for Host to Restart..."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						"data-start": "true",
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(0, true),
						onClick: () => {
							onUiSelect?.();
							onRestart();
						},
						className: `cursor-pointer w-full py-3 text-[#f8e1b6] font-display font-bold text-sm tracking-[0.22em] uppercase border transition-all flex items-center justify-center gap-2 ${focusIdx === 0 ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#120909]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
						children: [focusIdx === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#f3cb74] text-xs",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Rise Again" })]
					}), showEndLobby && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(1, true),
						onClick: () => {
							onUiSelect?.();
							onReturnLobby();
						},
						className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 1 ? "bg-[#224c68] text-[#f8e1b6] border-[#96d8ff] ring-2 ring-[#96d8ff]/75 ring-offset-2 ring-offset-[#120909]" : "bg-[#152836] hover:bg-[#1d394c] text-[#9ed5f5] border-[#446f8c]"}`,
						children: [focusIdx === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#96d8ff]",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Return to Lobby" })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(2, true),
						onClick: () => {
							onUiSelect?.();
							onReturnTitle();
						},
						className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 2 ? "bg-[#2e1e1a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#120909]" : "bg-[#1b1210] hover:bg-[#2a1c19] text-[#b89b74] border-[#4a3428]"}`,
						children: [focusIdx === 2 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#e6b368]",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: isOnlineActiveEnd ? "Leave Match" : "Title" })]
					})]
				})
			]
		})
	});
	if (summary.deathmatch) {
		const won = summary.dmWinner === summary.localSlot;
		const draw = summary.dmWinner < 0;
		const winnerRow = (summary.dmStandings || []).find((r) => r.id === summary.dmWinner);
		const winnerLabel = winnerRow ? (winnerRow.isBot ? `BOT ${winnerRow.id + 1}` : `P${winnerRow.id + 1}`) : "";
		return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "fixed inset-0 z-20 menu-scroll flex justify-center bg-[#090705]/80 px-4 py-6 select-none",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "my-auto w-full max-w-md bg-[#140f0b] border-2 border-[#b48948] shadow-[0_18px_50px_rgba(0,0,0,0.94)] p-7 text-center",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: `font-display text-3xl sm:text-4xl font-black tracking-[0.2em] ${draw ? "text-[#d9bc8c]" : won ? "text-[#f3cb74]" : "text-[#df362b]"}`,
						style: { textShadow: "0 3px 0 #260706" },
						children: draw ? "DRAW" : won ? "VICTORY" : "DEFEATED"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 font-mono text-xs tracking-[0.14em] text-[#b89c74] uppercase",
						children: draw ? "Match ended in a draw" : won ? "You ruled the Bloodkeep" : `${winnerLabel || "A rival"} claimed the arena`
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "my-5 border-y border-[#3b2c1d] py-3 space-y-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex justify-between px-1 font-mono text-[10px] tracking-[0.16em] text-[#9b8062] uppercase",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Standings" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["K / D · ", formatTime(summary.time)] })
								]
							}),
							(summary.dmStandings || []).map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: `flex items-center justify-between px-2 py-1 border ${row.id === summary.localSlot ? "bg-[#2a1710] border-[#b48948]" : "bg-[#0d0807] border-[#2c211a]"}`,
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "flex items-center gap-2 uppercase tracking-[0.1em]",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "text-[#9b8062] tabular-nums",
												children: ["#", row.rank]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: row.id === summary.localSlot ? "text-[#f6d99c] font-bold" : row.isBot ? "text-[#d9b27c]" : "text-[#f2d6a6]",
												children: [row.isBot ? `BOT ${row.id + 1}` : `P${row.id + 1}`, row.id === summary.localSlot ? " (YOU)" : ""]
											})
										]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "flex items-center gap-3 text-[10px] tabular-nums font-mono",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "text-[#f2d6a6] font-bold",
												children: [row.kills || 0, " K"]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "text-[#e08a7e]",
												children: [row.deaths || 0, " D"]
											})
										]
									})
								]
							}, `${row.id}-${row.rank}`))
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col gap-2.5",
						children: [isOnlineGuestEnd ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "w-full py-3 px-4 text-[#d3b68d] font-mono text-[11px] tracking-[0.18em] uppercase border border-[#4a3228] bg-[#1a110e]",
							children: "Waiting for Host to Rematch..."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							"data-start": "true",
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(0, true),
							onClick: () => {
								onUiSelect?.();
								onRestart();
							},
							className: `cursor-pointer w-full py-3 text-[#f8e1b6] font-display font-bold text-sm tracking-[0.22em] uppercase border transition-all flex items-center justify-center gap-2 ${focusIdx === 0 ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#140f0b]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
							children: [focusIdx === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#f3cb74] text-xs",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Rematch" })]
						}), showEndLobby && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(1, true),
							onClick: () => {
								onUiSelect?.();
								onReturnLobby();
							},
							className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 1 ? "bg-[#224c68] text-[#f8e1b6] border-[#96d8ff] ring-2 ring-[#96d8ff]/75 ring-offset-2 ring-offset-[#140f0b]" : "bg-[#152836] hover:bg-[#1d394c] text-[#9ed5f5] border-[#446f8c]"}`,
							children: [focusIdx === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#96d8ff]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Return to Lobby" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(2, true),
							onClick: () => {
								onUiSelect?.();
								onReturnTitle();
							},
							className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 2 ? "bg-[#312319] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#140f0b]" : "bg-[#1c140f] hover:bg-[#2c2017] text-[#c2a47a] border-[#543f2d]"}`,
							children: [focusIdx === 2 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#e6b368]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: isOnlineActiveEnd ? "Leave Deathmatch" : "Title" })]
						})]
					})
				]
			})
		});
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-20 menu-scroll flex justify-center bg-[#090705]/76 px-4 py-6 select-none",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full max-w-md bg-[#140f0b] border-2 border-[#b48948] shadow-[0_18px_50px_rgba(0,0,0,0.94)] p-8 text-center",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "font-display text-3xl sm:text-4xl font-black tracking-[0.2em] text-[#f3cb74]",
					style: { textShadow: "0 3px 0 #33210b" },
					children: "THE GATE OPENS"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 font-mono text-xs tracking-[0.14em] text-[#b89c74] uppercase",
					children: "You escaped the Bloodkeep"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-3 gap-2 my-6 py-4 border-y border-[#3b2c1d]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-mono text-[10px] tracking-[0.16em] text-[#9b8062]",
							children: "TIME"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-display text-xl font-bold tabular-nums text-[#f5ddb1] mt-0.5",
							children: formatTime(summary.time)
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-mono text-[10px] tracking-[0.16em] text-[#9b8062]",
							children: "SLAIN"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-display text-xl font-bold tabular-nums text-[#f5ddb1] mt-0.5",
							children: [
								summary.kills,
								"/",
								summary.total
							]
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-mono text-[10px] tracking-[0.16em] text-[#9b8062]",
							children: "HEALTH"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-display text-xl font-bold tabular-nums text-[#f5ddb1] mt-0.5",
							children: [Math.ceil(summary.health), "%"]
						})] })
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col gap-2.5",
					children: [isOnlineGuestEnd ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "w-full py-3 px-4 text-[#d3b68d] font-mono text-[11px] tracking-[0.18em] uppercase border border-[#4a3228] bg-[#1a110e]",
						children: "Waiting for Host to Restart..."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						"data-start": "true",
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(0, true),
						onClick: () => {
							onUiSelect?.();
							onRestart();
						},
						className: `cursor-pointer w-full py-3 text-[#f8e1b6] font-display font-bold text-sm tracking-[0.22em] uppercase border transition-all flex items-center justify-center gap-2 ${focusIdx === 0 ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#140f0b]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
						children: [focusIdx === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#f3cb74] text-xs",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Play Again" })]
					}), showEndLobby && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(1, true),
						onClick: () => {
							onUiSelect?.();
							onReturnLobby();
						},
						className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 1 ? "bg-[#224c68] text-[#f8e1b6] border-[#96d8ff] ring-2 ring-[#96d8ff]/75 ring-offset-2 ring-offset-[#140f0b]" : "bg-[#152836] hover:bg-[#1d394c] text-[#9ed5f5] border-[#446f8c]"}`,
						children: [focusIdx === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#96d8ff]",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Return to Lobby" })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(2, true),
						onClick: () => {
							onUiSelect?.();
							onReturnTitle();
						},
						className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 2 ? "bg-[#312319] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#140f0b]" : "bg-[#1c140f] hover:bg-[#2c2017] text-[#c2a47a] border-[#543f2d]"}`,
						children: [focusIdx === 2 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#e6b368]",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: isOnlineActiveEnd ? "Leave Match" : "Title" })]
					})]
				})
			]
		})
	});
});

export { formatTime, GameScreens };
