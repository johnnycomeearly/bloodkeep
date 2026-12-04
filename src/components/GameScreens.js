import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";
import { MOUSE } from "three";
import { ACTION_LABELS, ACTION_ORDER, PAD_ACTIONS, formatBindLabel, isMobileDevice } from "../game/settings.js";
import { TitleLogo } from "./TitleLogo.js";
// src/components/GameScreens.tsx
function formatTime(sec) {
	const total = Math.max(0, Math.floor(sec));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${String(s).padStart(2, "0")}`;
}
var SETTINGS_TABS = ["general", "video", "controls", "levels", "cheats"];
var LEVEL_SELECT_LIST = [
	{ id: 1, name: "Castle", sub: "Level 1 · Blood Keep" },
	{ id: 2, name: "Forest", sub: "Level 2 · Cursed Woods" },
	{ id: 3, name: "Tower", sub: "Level 3 · The Spire" },
	{ id: 4, name: "Heaven", sub: "Level 4 · Golden Clouds" },
	{ id: 5, name: "Hell", sub: "Level 5 · River of Fire" }
];
var GameScreens = (0, import_react.forwardRef)(function GameScreens({ mode, showEndModal, audioVolume, musicVolume, invertY, sens, sensX, sensY, padSensMult, bindings, isFullscreen, godMode, infAmmo, infHealth, infFly, infSlowMo, shadowsEnabled, antialias, renderResLabel, brightnessPct, splitLayout = "horizontal", summary, onStart, onResume, onRestart, onReturnTitle, onExit, onSetAudioVolume, onAdjustAudioVolume, onAdjustMusicVolume, onToggleInvertY, onAdjustSens, onAdjustSensX, onAdjustSensY, onAdjustPadSens, onSetBinding, onResetBindings, onCapturingChange, onToggleFullscreen, onToggleGodMode, onToggleInfAmmo, onToggleInfHealth, onToggleInfFly, onToggleInfSlowMo, onToggleShadows, onToggleAntialias, onCycleRes, onAdjustBrightness, onToggleSplitLayout, onUiMove, onUiSelect }, ref) {
	const isPc = !isMobileDevice();
	const settingsScrollRef = (0, import_react.useRef)(null);
	const [settingsOpen, setSettingsOpen] = (0, import_react.useState)(false);
	const [settingsTab, setSettingsTab] = (0, import_react.useState)("general");
	const [capturingAction, setCapturingAction] = (0, import_react.useState)(null);
	const [focusIdx, setFocusIdx] = (0, import_react.useState)(0);
	const settingsOpenRef = (0, import_react.useRef)(settingsOpen);
	settingsOpenRef.current = settingsOpen;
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
		focusRef.current = 1;
		setFocusIdx(1);
	}, []);
	const beginCapture = (0, import_react.useCallback)((action) => {
		setCapturingAction(action);
		capturingRef.current = action;
		onCapturingChange(true);
	}, [onCapturingChange]);
	const endCapture = (0, import_react.useCallback)(() => {
		setCapturingAction(null);
		capturingRef.current = null;
		onCapturingChange(false);
	}, [onCapturingChange]);
	(0, import_react.useEffect)(() => {
		if (mode === "playing") {
			if (settingsOpenRef.current) closeSettings();
			return;
		}
		if ((mode === "dead" || mode === "won") && !showEndModal) return;
		if (settingsOpenRef.current) closeSettings();
		focusRef.current = 0;
		setFocusIdx(0);
		document.activeElement?.blur?.();
	}, [
		mode,
		showEndModal,
		closeSettings
	]);
	(0, import_react.useEffect)(() => {
		if (!capturingAction) return;
		const isPad1 = capturingAction.startsWith("pad_");
		const isPad2 = capturingAction.startsWith("pad2_");
		const isPadCapture = isPad1 || isPad2;
		let padTimer = 0;
		let padCancel = 0;
		if (isPadCapture) {
			padCancel = window.setTimeout(() => endCapture(), 8000);
			const held0 = /* @__PURE__ */ new Set();
			const readPad = () => {
				const all = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((p) => p && p.connected && p.buttons.length >= 6) : [];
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
			window.clearTimeout(padCancel);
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
	};
	const generalBackIdx = 8;
	const videoBackIdx = isPc ? 7 : 6;
	const controlsResetIdx = ACTION_ORDER.length + 1;
	const controlsBackIdx = ACTION_ORDER.length + 2;
	const levelsBackIdx = LEVEL_SELECT_LIST.length + 1;
	const cheatsBackIdx = 6;
	const coopIdx = isPc ? 1 : -1;
	const splitIdx = isPc ? 2 : -1;
	const settingsIdx = isPc ? 3 : 1;
	const exitIdx = isPc ? 4 : 2;
	const titleCount = isPc ? 5 : 3;
	(0, import_react.useImperativeHandle)(ref, () => ({
		nav(dir) {
			const p = propsRef.current;
			if (p.mode === "playing") return;
			if ((p.mode === "dead" || p.mode === "won") && !p.showEndModal) return;
			if (capturingRef.current) return;
			const cur = focusRef.current;
			if (settingsOpenRef.current) {
				const tab = settingsTabRef.current;
				const maxIdx = tab === "general" ? generalBackIdx : tab === "video" ? videoBackIdx : tab === "levels" ? levelsBackIdx : tab === "cheats" ? cheatsBackIdx : controlsBackIdx;
				if (dir === "left" || dir === "right") {
					if (cur === 0) {
						const nextTab = SETTINGS_TABS[(SETTINGS_TABS.indexOf(tab) + (dir === "right" ? 1 : -1) + SETTINGS_TABS.length) % SETTINGS_TABS.length];
						setSettingsTab(nextTab);
						settingsTabRef.current = nextTab;
						padColRef.current = 0;
						setPadColState(0);
						p.onUiMove?.();
						return;
					}
					if (tab === "controls" && cur >= 1 && cur <= ACTION_ORDER.length) {
						// controller / keyboard: cycle between Key/Mouse (0), Pad 1 (1), and Pad 2 (2 on PC)
						const canPad = PAD_ACTIONS.includes(ACTION_ORDER[cur - 1]);
						const maxCol = canPad ? isPc ? 2 : 1 : 0;
						const want = Math.max(0, Math.min(maxCol, padColRef.current + (dir === "right" ? 1 : -1)));
						if (want !== padColRef.current) {
							setPadCol(want);
							p.onUiMove?.();
						}
					} else if (tab === "levels" && isPc && cur >= 1 && cur <= LEVEL_SELECT_LIST.length) {
						const want = Math.max(0, Math.min(1, padColRef.current + (dir === "right" ? 1 : -1)));
						if (want !== padColRef.current) {
							setPadCol(want);
							p.onUiMove?.();
						}
					}
					if (tab === "general") {
						const stepDir = dir === "right" ? 1 : -1;
						if (cur === 1) {
							p.onAdjustSens(stepDir > 0 ? 1.15 : .85);
							p.onUiSelect?.();
						} else if (cur === 2) {
							p.onAdjustSensX(stepDir * .1);
							p.onUiSelect?.();
						} else if (cur === 3) {
							p.onAdjustSensY(stepDir * .1);
							p.onUiSelect?.();
						} else if (cur === 4) {
							p.onAdjustPadSens(stepDir * .1);
							p.onUiSelect?.();
						} else if (cur === 5) {
							p.onToggleInvertY();
							p.onUiSelect?.();
						} else if (cur === 6) {
							p.onAdjustAudioVolume(stepDir * .05);
							p.onUiSelect?.();
						} else if (cur === 7) {
							p.onAdjustMusicVolume(stepDir * .1);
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
							p.onAdjustBrightness(stepDir * .1);
							p.onUiSelect?.();
						} else if (cur === 5) {
							p.onToggleFullscreen();
							p.onUiSelect?.();
						} else if (isPc && cur === 6) {
							p.onToggleSplitLayout?.();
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
					if (tab === "controls" && padColRef.current > 0 && !(nf >= 1 && nf <= ACTION_ORDER.length && PAD_ACTIONS.includes(ACTION_ORDER[nf - 1]))) setPadCol(0);
					setFocus(nf, true, true);
				}
				return;
			}
			if (p.mode === "title") {
				const step = dir === "left" || dir === "up" ? -1 : 1;
				setFocus((cur + step + titleCount) % titleCount, true, true);
				return;
			}
			if (p.mode === "paused") {
				if (dir === "left" || dir === "right") {
					if (cur === 2) setFocus(3, true);
					else if (cur === 3) setFocus(2, true);
					return;
				}
				if (dir === "up") {
					if (cur === 0) setFocus(2, true);
					else if (cur === 3) setFocus(1, true);
					else setFocus(cur - 1, true);
					return;
				}
				if (cur === 2 || cur === 3) setFocus(0, true);
				else setFocus(cur + 1, true);
				return;
			}
			setFocus(cur === 0 ? 1 : 0, true);
		},
		confirm() {
			const p = propsRef.current;
			if (p.mode === "playing") return;
			if ((p.mode === "dead" || p.mode === "won") && !p.showEndModal) return;
			if (capturingRef.current) return;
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
					if (cur === 1) p.onAdjustSens(1.15);
					else if (cur === 2) p.onAdjustSensX(.1);
					else if (cur === 3) p.onAdjustSensY(.1);
					else if (cur === 4) p.onAdjustPadSens(.1);
					else if (cur === 5) p.onToggleInvertY();
					else if (cur === 6) p.onAdjustAudioVolume(.1);
					else if (cur === 7) p.onAdjustMusicVolume(.1);
					else closeSettings();
					return;
				}
				if (tab === "video") {
					if (cur === 1) p.onToggleShadows();
					else if (cur === 2) p.onToggleAntialias();
					else if (cur === 3) p.onCycleRes(1);
					else if (cur === 4) p.onAdjustBrightness(.1);
					else if (cur === 5) p.onToggleFullscreen();
					else if (isPc && cur === 6) p.onToggleSplitLayout?.();
					else closeSettings();
					return;
				}
				if (tab === "levels") {
					if (cur >= 1 && cur <= LEVEL_SELECT_LIST.length) {
						const lvl = LEVEL_SELECT_LIST[cur - 1];
						const wantCoop = isPc && padColRef.current === 1;
						closeSettings();
						p.onStart(lvl.id, wantCoop);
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
				if (cur >= 1 && cur <= ACTION_ORDER.length) {
					const act = ACTION_ORDER[cur - 1];
					const canPad = PAD_ACTIONS.includes(act);
					const col = padColRef.current;
					beginCapture(col === 2 && isPc && canPad ? "pad2_" + act : col === 1 && canPad ? "pad_" + act : act);
					return;
				}
				if (cur === ACTION_ORDER.length + 1) {
					p.onResetBindings();
					return;
				}
				closeSettings();
				return;
			}
			if (p.mode === "title") {
				if (cur === 0) p.onStart(undefined, false);
				else if (isPc && cur === coopIdx) p.onStart(undefined, true);
				else if (isPc && cur === splitIdx) p.onToggleSplitLayout?.();
				else if (cur === settingsIdx) openSettings();
				else if (cur === exitIdx) p.onExit();
				return;
			}
			if (p.mode === "paused") {
				if (cur === 0) p.onResume();
				else if (cur === 1) openSettings();
				else if (cur === 2) p.onRestart();
				else p.onReturnTitle();
				return;
			}
			if (cur === 0) p.onRestart();
			else p.onReturnTitle();
		},
		back() {
			if (capturingRef.current) {
				endCapture();
				return true;
			}
			if (settingsOpenRef.current) {
				propsRef.current.onUiSelect?.();
				closeSettings();
				return true;
			}
			return false;
		}
	}), [
		beginCapture,
		closeSettings,
		endCapture,
		openSettings,
		setFocus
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
						className: `shrink-0 grid grid-cols-2 sm:grid-cols-5 gap-1.5 mb-4 p-1 border transition-colors ${focusIdx === 0 ? "border-[#e6b368] bg-[#1e1511]" : "border-[#33241c] bg-[#0e0908]"}`,
						onMouseEnter: () => setFocus(0, true),
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onClick: () => {
								onUiSelect?.();
								setPadCol(0);
								setSettingsTab("general");
								settingsTabRef.current = "general";
							},
							className: `cursor-pointer py-2 px-1 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase transition-colors ${settingsTab === "general" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "General"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onClick: () => {
								onUiSelect?.();
								setPadCol(0);
								setSettingsTab("video");
								settingsTabRef.current = "video";
							},
							className: `cursor-pointer py-2 px-1 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase transition-colors ${settingsTab === "video" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Video"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onClick: () => {
								onUiSelect?.();
								setPadCol(0);
								setSettingsTab("controls");
								settingsTabRef.current = "controls";
							},
							className: `cursor-pointer py-2 px-1 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.06em] uppercase transition-colors leading-tight ${settingsTab === "controls" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Controls"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onClick: () => {
								onUiSelect?.();
								setPadCol(0);
								setSettingsTab("levels");
								settingsTabRef.current = "levels";
							},
							className: `cursor-pointer py-2 px-1 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase transition-colors ${settingsTab === "levels" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Levels"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onClick: () => {
								onUiSelect?.();
								setPadCol(0);
								setSettingsTab("cheats");
								settingsTabRef.current = "cheats";
							},
							className: `cursor-pointer py-2 px-1 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase transition-colors ${settingsTab === "cheats" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Cheats"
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
									}), "MOUSE SENSITIVITY"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustSens(.85);
											},
											className: stepBtnCls(1),
											children: "-"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "w-12 text-center tabular-nums",
											children: [sensPct, "%"]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustSens(1.15);
											},
											className: stepBtnCls(1),
											children: "+"
										})
									]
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
									}), "HORIZONTAL X SENS"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustSensX(-.1);
											},
											className: stepBtnCls(2),
											children: "-"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "w-12 text-center tabular-nums",
											children: [sensXPct, "%"]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustSensX(.1);
											},
											className: stepBtnCls(2),
											children: "+"
										})
									]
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
									}), "VERTICAL Y SENS"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustSensY(-.1);
											},
											className: stepBtnCls(3),
											children: "-"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "w-12 text-center tabular-nums",
											children: [sensYPct, "%"]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustSensY(.1);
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
									}), "GAMEPAD SENSITIVITY"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustPadSens(-.1);
											},
											className: stepBtnCls(4),
											children: "-"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "w-12 text-center tabular-nums",
											children: [padPct, "%"]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustPadSens(.1);
											},
											className: stepBtnCls(4),
											children: "+"
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 5,
								className: rowCls(5),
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
								"data-menu-row": 6,
								className: rowCls(6),
								onMouseEnter: () => setFocus(6, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 6 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "AUDIO"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2.5",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											type: "range",
											min: 0,
											max: 100,
											step: 1,
											tabIndex: -1,
											"aria-label": "Audio Volume",
											value: audioPct,
											onChange: (e) => {
												onSetAudioVolume(Number(e.target.value) / 100);
											},
											onPointerUp: (e) => {
												e.currentTarget.blur();
												onUiSelect?.();
											},
											className: `cursor-pointer w-28 sm:w-32 h-2 appearance-none bg-[#211713] border transition-colors [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-[#130d0b] [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-none [&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-[#130d0b] ${focusIdx === 6 ? "border-[#e6b368] [&::-webkit-slider-thumb]:bg-[#f8e1b6] [&::-moz-range-thumb]:bg-[#f8e1b6]" : "border-[#543e2f] [&::-webkit-slider-thumb]:bg-[#e6b368] [&::-moz-range-thumb]:bg-[#e6b368]"}`
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "w-11 text-right tabular-nums",
											children: `${audioPct}%`
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 7,
								className: rowCls(7, false),
								onMouseEnter: () => setFocus(7, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 7 ? "text-[#e6b368]" : "opacity-0",
										children: "▸"
									}), "MUSIC VOLUME"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustMusicVolume(-.1);
											},
											className: stepBtnCls(7),
											children: "-"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "w-12 text-center tabular-nums",
											children: musicPct === 0 ? "OFF" : `${musicPct}%`
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustMusicVolume(.1);
											},
											className: stepBtnCls(7),
											children: "+"
										})
									]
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
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustBrightness(-.1);
											},
											className: stepBtnCls(4),
											children: "-"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "w-12 text-center tabular-nums",
											children: [brightnessPct, "%"]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onClick: () => {
												onUiSelect?.();
												onAdjustBrightness(.1);
											},
											className: stepBtnCls(4),
											children: "+"
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 5,
								className: rowCls(5, isPc),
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
							}),
							isPc && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								"data-menu-row": 6,
								className: rowCls(6, false),
								onMouseEnter: () => setFocus(6, true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "tracking-[0.12em] flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: focusIdx === 6 ? "text-[#e6b368]" : "opacity-0",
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
									className: toggleBtnCls(6),
									children: splitLayout === "vertical" ? "VERTICAL" : "HORIZONTAL"
								})]
							}),
						]
					}) : settingsTab === "controls" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						ref: settingsScrollRef,
						className: "min-h-0 flex-1 space-y-1 menu-scroll pr-1.5 font-mono text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between px-3 pb-1.5 border-b border-[#34251c] text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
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
							const rowIndex = idx + 1;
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
										children: isCapturing ? "PRESS KEY..." : formatBindLabel(bindings[action])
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
										children: isCapPad1 ? "PRESS P1..." : formatBindLabel(bindings["pad_" + action] || "")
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
										children: isCapPad2 ? "PRESS P2..." : formatBindLabel(bindings["pad2_" + action] || "")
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
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										tabIndex: -1,
										onMouseDown: preventNativeFocus,
										onClick: () => {
											onUiSelect?.();
											setPadCol(0);
											closeSettings();
											onStart(lvl.id, false);
										},
										className: `cursor-pointer px-3.5 py-1.5 border font-bold tracking-[0.14em] uppercase transition-colors ${focusIdx === rowIndex && (!isPc || padCol === 0) ? "bg-[#8d1b16] border-[#f3cb74] text-[#fff1cf]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`,
										children: isPc ? "Solo" : "Play"
									}), isPc && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										tabIndex: -1,
										onMouseDown: preventNativeFocus,
										onClick: () => {
											onUiSelect?.();
											setPadCol(1);
											closeSettings();
											onStart(lvl.id, true);
										},
										className: `cursor-pointer px-3.5 py-1.5 border font-bold tracking-[0.14em] uppercase transition-colors ${focusIdx === rowIndex && padCol === 1 ? "bg-[#8a2e14] border-[#f3cb74] text-[#fff1cf]" : "bg-[#1c1410] hover:bg-[#32231c] border-[#543e2f] text-[#d6ba91]"}`,
										children: "Co-op"
									})]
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
							children: capturingAction ? capturingAction.startsWith("pad2_") ? "Press a button on Controller 2 · Esc or wait 8s to cancel" : capturingAction.startsWith("pad_") ? "Press a gamepad button · Esc or wait 8s to cancel" : "Press any key or mouse button · Esc to cancel" : "Arrows / WASD Navigate · Left/Right Adjust · Enter Select · Esc Back"
						})]
					})
				]
			})
		});
	}
	if (mode === "title") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-20 menu-scroll flex flex-col items-center px-6 py-8 select-none",
		style: { background: "radial-gradient(ellipse at 50% 46%, rgba(8, 5, 4, 0.06) 0%, rgba(7, 4, 3, 0.44) 68%, rgba(4, 2, 2, 0.78) 100%)" },
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto flex flex-col items-center",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TitleLogo, {}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-10 flex flex-wrap items-center justify-center gap-3.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					"data-start": "true",
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => setFocus(0, true),
					onClick: () => {
						onUiSelect?.();
						onStart(undefined, false);
					},
					className: `cursor-pointer font-display font-bold tracking-[0.24em] uppercase text-sm sm:text-base px-10 py-3.5 active:translate-y-px text-[#f8e1b6] border-2 shadow-[0_6px_22px_rgba(0,0,0,0.85)] transition-all flex items-center gap-2 ${focusIdx === 0 ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#0a0605]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
					children: [focusIdx === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#f3cb74] text-xs",
						children: "▸"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Enter Keep" })]
				}), isPc && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => setFocus(coopIdx, true),
					onClick: () => {
						onUiSelect?.();
						onStart(undefined, true);
					},
					className: `cursor-pointer font-display font-bold tracking-[0.2em] uppercase text-sm sm:text-base px-8 py-3.5 active:translate-y-px text-[#f8e1b6] border-2 shadow-[0_6px_22px_rgba(0,0,0,0.85)] transition-all flex items-center gap-2 ${focusIdx === coopIdx ? "bg-[#8a2e14] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#0a0605]" : "bg-[#5a1e10]/95 hover:bg-[#7b2914] border-[#c68f56]"}`,
					children: [focusIdx === coopIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#f3cb74] text-xs",
						children: "▸"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Split-Screen Co-op" })]
				}), isPc && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => setFocus(splitIdx, true),
					onClick: () => {
						onUiSelect?.();
						onToggleSplitLayout?.();
					},
					className: `cursor-pointer font-display font-bold tracking-[0.18em] uppercase text-xs sm:text-sm px-6 py-3.5 active:translate-y-px border-2 shadow-[0_6px_22px_rgba(0,0,0,0.85)] transition-all flex items-center gap-2 ${focusIdx === splitIdx ? "bg-[#2a1d17] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/80 ring-offset-2 ring-offset-[#0a0605]" : "bg-[#150f0d]/92 hover:bg-[#241915] text-[#d6ba91] border-[#594232]"}`,
					children: [focusIdx === splitIdx && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#e6b368] text-xs",
						children: "▸"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: `Split: ${splitLayout === "vertical" ? "Vertical" : "Horizontal"}` })]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
					onMouseDown: preventNativeFocus,
					onMouseEnter: () => setFocus(settingsIdx, true),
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
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-4",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					tabIndex: -1,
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
			})]
		})
	});
	if (mode === "paused") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-20 menu-scroll flex justify-center bg-[#060403]/72 px-4 py-6 select-none",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full max-w-sm bg-[#130d0b] border-2 border-[#594232] shadow-[0_18px_48px_rgba(0,0,0,0.92)] p-7",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between border-b border-[#34251c] pb-3.5 mb-5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "font-display text-2xl font-bold tracking-[0.22em] text-[#f2d6a6]",
					children: "PAUSED"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "font-mono text-[11px] tracking-[0.14em] text-[#9b8068] uppercase",
					children: summary.chamber
				})]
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
						className: "grid grid-cols-2 gap-2.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(2, true),
							onClick: () => {
								onUiSelect?.();
								onRestart();
							},
							className: `cursor-pointer py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 2 ? "bg-[#31221a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1f1612] hover:bg-[#2d201a] text-[#d9bc8c] border-[#4e3a2c]"}`,
							children: [focusIdx === 2 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#e6b368]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Restart" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => setFocus(3, true),
							onClick: () => {
								onUiSelect?.();
								onReturnTitle();
							},
							className: `cursor-pointer py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 3 ? "bg-[#31221a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1f1612] hover:bg-[#2d201a] text-[#b89b74] border-[#4e3a2c]"}`,
							children: [focusIdx === 3 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#e6b368]",
								children: "▸"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Title" })]
						})]
					})
				]
			})]
		})
	});
	if (!showEndModal) return null;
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
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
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
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(1, true),
						onClick: () => {
							onUiSelect?.();
							onReturnTitle();
						},
						className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 1 ? "bg-[#2e1e1a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#120909]" : "bg-[#1b1210] hover:bg-[#2a1c19] text-[#b89b74] border-[#4a3428]"}`,
						children: [focusIdx === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#e6b368]",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Title" })]
					})]
				})
			]
		})
	});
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
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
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
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => setFocus(1, true),
						onClick: () => {
							onUiSelect?.();
							onReturnTitle();
						},
						className: `cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.2em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusIdx === 1 ? "bg-[#312319] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#140f0b]" : "bg-[#1c140f] hover:bg-[#2c2017] text-[#c2a47a] border-[#543f2d]"}`,
						children: [focusIdx === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#e6b368]",
							children: "▸"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Title" })]
					})]
				})
			]
		})
	});
});

export { formatTime, GameScreens };
