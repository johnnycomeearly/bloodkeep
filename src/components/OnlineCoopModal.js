import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";
import { sanitizeBotCount, stepOnlineModalNav } from "../game/menuNav.js";
import { BOT_DIFFICULTIES, sanitizeBotDifficulty } from "../game/botAI.js";

var BOT_COUNTS = [0, 1, 2, 3];

var LEVELS = [
	{ id: 1, name: "Castle" },
	{ id: 2, name: "Forest" },
	{ id: 3, name: "Tower" },
	{ id: 4, name: "Heaven" },
	{ id: 5, name: "Hell" }
];

var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".split("");
var ADDR_CHARS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ".", ":"];
var KEYPAD_ACTIONS = ["DEL", "CLEAR", "DONE"];

function copyText(text) {
	if (!text) return Promise.resolve(false);
	if (navigator.clipboard && navigator.clipboard.writeText) {
		return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
	}
	return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
	try {
		const ta = document.createElement("textarea");
		ta.value = text;
		ta.setAttribute("readonly", "");
		ta.style.cssText = "position:fixed;opacity:0;pointer-events:none;left:-9999px";
		document.body.appendChild(ta);
		ta.select();
		const ok = document.execCommand("copy");
		ta.remove();
		return ok;
	} catch {
		return false;
	}
}

var OnlineCoopModal = (0, import_react.forwardRef)(function OnlineCoopModal({
	onlineState,
	initialTab = "host",
	initialMode = "coop",
	initialCode = "",
	onHostCreate,
	onHostSetLevel,
	onHostSetMode,
	onHostSetBots,
	onHostSetBotDifficulty,
	onHostLaunch,
	onStartLocalDeathmatch,
	onJoinRoom,
	onLeaveRoom,
	onClose,
	onInputFocusChange,
	onUiMove,
	onUiSelect
}, ref) {
	const [tab, setTab] = (0, import_react.useState)(onlineState.role === "guest" ? "join" : initialTab);
	const [joinCode, setJoinCode] = (0, import_react.useState)(initialCode || "");
	const [joinAddress, setJoinAddress] = (0, import_react.useState)(onlineState.hostAddress || "");
	const [hostLevel, setHostLevel] = (0, import_react.useState)(onlineState.levelIndex || 1);
	const [hostMode, setHostMode] = (0, import_react.useState)(initialMode === "deathmatch" ? "deathmatch" : "coop");
	const [hostBotCount, setHostBotCount] = (0, import_react.useState)(() =>
		typeof onlineState.botCount === "number"
			? sanitizeBotCount(onlineState.botCount)
			: (onlineState.fillBots ? 3 : 0)
	);
	const [hostBotDifficulty, setHostBotDifficulty] = (0, import_react.useState)(() =>
		sanitizeBotDifficulty(onlineState.botDifficulty)
	);
	const [copiedTag, setCopiedTag] = (0, import_react.useState)("");
	const copyTimerRef = (0, import_react.useRef)(0);
	const scrollRef = (0, import_react.useRef)(null);

	const inRoom = !!onlineState.roomCode;
	const isHost = onlineState.role === "host";
	const isGuest = onlineState.role === "guest";
	const isConnecting = onlineState.status === "connecting";
	const isDesktop = !!onlineState.isDesktop;
	const showHostAddressInput = isDesktop || (typeof window !== "undefined" && window.location.protocol === "file:");
	const activeModeNow = inRoom && (onlineState.mode === "coop" || onlineState.mode === "deathmatch") ? onlineState.mode : hostMode;
	const isDmNow = activeModeNow === "deathmatch";
	const roomBotCountNow = typeof onlineState.botCount === "number"
		? sanitizeBotCount(onlineState.botCount)
		: (onlineState.fillBots ? 3 : 0);
	const hasBotsNow = isDmNow && (inRoom ? roomBotCountNow : hostBotCount) > 0;

	const getRows = () => {
		if (inRoom && isHost) {
			if (!isDmNow) return ["copy", "mode", "level", "launch", "leave", "close"];
			return hasBotsNow
				? ["copy", "mode", "bots", "bot_diff", "level", "launch", "leave", "close"]
				: ["copy", "mode", "bots", "level", "launch", "leave", "close"];
		}
		if (inRoom && isGuest) return ["leave", "close"];
		if (tab === "host") {
			if (isDmNow) {
				return hostBotCount > 0
					? ["tabs", "mode", "bots", "bot_diff", "level", "solo_bots", "create", "close"]
					: ["tabs", "mode", "bots", "level", "create", "close"];
			}
			return ["tabs", "mode", "level", "create", "close"];
		}
		return showHostAddressInput ? ["tabs", "code", "address", "join", "close"] : ["tabs", "code", "join", "close"];
	};

	const [focusRow, setFocusRowState] = (0, import_react.useState)(() => {
		if (inRoom && isHost) return "launch";
		if (inRoom && isGuest) return "leave";
		return tab === "join" ? "code" : "mode";
	});
	const [copyCol, setCopyCol] = (0, import_react.useState)(0);
	const [keypad, setKeypad] = (0, import_react.useState)(null);
	const [keyIdx, setKeyIdx] = (0, import_react.useState)(0);

	const focusRowRef = (0, import_react.useRef)(focusRow);
	focusRowRef.current = focusRow;
	const lastActionColRef = (0, import_react.useRef)("solo_bots");
	const copyColRef = (0, import_react.useRef)(copyCol);
	copyColRef.current = copyCol;
	const keypadRef = (0, import_react.useRef)(keypad);
	keypadRef.current = keypad;
	const keyIdxRef = (0, import_react.useRef)(keyIdx);
	keyIdxRef.current = keyIdx;

	const setFocusRow = (0, import_react.useCallback)((next, playSound = false) => {
		if (next === focusRowRef.current) return;
		focusRowRef.current = next;
		setFocusRowState(next);
		if (playSound) onUiMove?.();
	}, [onUiMove]);

	(0, import_react.useEffect)(() => {
		if (initialCode) {
			setJoinCode(initialCode);
			setTab("join");
		}
	}, [initialCode]);

	(0, import_react.useEffect)(() => {
		if (onlineState.role === "host") setTab("host");
		else if (onlineState.role === "guest") setTab("join");
	}, [onlineState.role]);

	(0, import_react.useEffect)(() => {
		if (onlineState.levelIndex) setHostLevel(onlineState.levelIndex);
	}, [onlineState.levelIndex]);

	(0, import_react.useEffect)(() => {
		if (!onlineState.roomCode) return;
		if (onlineState.mode === "coop" || onlineState.mode === "deathmatch") setHostMode(onlineState.mode);
		if (typeof onlineState.botCount === "number") setHostBotCount(sanitizeBotCount(onlineState.botCount));
		else if (typeof onlineState.fillBots === "boolean") setHostBotCount(onlineState.fillBots ? 3 : 0);
		if (typeof onlineState.botDifficulty === "string") setHostBotDifficulty(sanitizeBotDifficulty(onlineState.botDifficulty));
	}, [onlineState.mode, onlineState.botCount, onlineState.fillBots, onlineState.botDifficulty, onlineState.roomCode]);

	(0, import_react.useEffect)(() => {
		if (onlineState.hostAddress) setJoinAddress(onlineState.hostAddress);
	}, [onlineState.hostAddress]);

	(0, import_react.useEffect)(() => {
		return () => {
			if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
			onInputFocusChange?.(false);
		};
	}, [onInputFocusChange]);

	(0, import_react.useEffect)(() => {
		if (inRoom) setKeypad(null);
		const rows = getRows();
		if (!rows.includes(focusRowRef.current)) {
			const fallback = inRoom && isHost ? "launch" : inRoom && isGuest ? "leave" : rows[0];
			focusRowRef.current = fallback;
			setFocusRowState(fallback);
		}
	}, [inRoom, isHost, isGuest, tab, showHostAddressInput, isDmNow, hostBotCount, roomBotCountNow]);

	(0, import_react.useEffect)(() => {
		const container = scrollRef.current;
		if (!container) return;
		const el = container.querySelector(`[data-online-row="${keypad || focusRow}"]`);
		if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
	}, [focusRow, keypad, tab, inRoom]);

	const flashCopied = (tag) => {
		setCopiedTag(tag);
		if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
		copyTimerRef.current = window.setTimeout(() => setCopiedTag(""), 1800);
	};

	const selectedLevelName = LEVELS.find((l) => l.id === (onlineState.levelIndex || hostLevel))?.name || "Castle";
	const activeMode = activeModeNow;
	const deathmatch = isDmNow;
	const roster = Array.isArray(onlineState.players) ? onlineState.players : [];
	const slotCount = deathmatch ? 4 : 2;
	const filledCount = Math.max(roster.length, inRoom && isHost ? 1 : 0);
	const roomBotSetting = roomBotCountNow;
	const effectiveBotCount = deathmatch ? (inRoom ? roomBotSetting : hostBotCount) : 0;
	const effectiveFillBots = effectiveBotCount > 0;
	const effectiveBotDifficulty = sanitizeBotDifficulty(inRoom ? onlineState.botDifficulty : hostBotDifficulty);
	const activeDiffMeta = BOT_DIFFICULTIES.find((d) => d.id === effectiveBotDifficulty) || BOT_DIFFICULTIES[1];
	const openSlots = Math.max(0, slotCount - filledCount);
	const botCount = effectiveFillBots ? Math.min(effectiveBotCount, openSlots) : 0;
	const canLaunch = !deathmatch || filledCount > 1 || botCount > 0;

	const chooseMode = (next) => {
		onUiSelect?.();
		setHostMode(next);
		if (isHost) onHostSetMode?.(next);
	};

	const chooseBotCount = (nextCount) => {
		const val = sanitizeBotCount(nextCount, 3);
		onUiSelect?.();
		setHostBotCount(val);
		if (isHost) onHostSetBots?.(val);
	};

	const chooseBotDifficulty = (nextDifficulty) => {
		const val = sanitizeBotDifficulty(nextDifficulty);
		onUiSelect?.();
		setHostBotDifficulty(val);
		if (isHost) onHostSetBotDifficulty?.(val);
	};

	const chooseLevel = (id) => {
		onUiSelect?.();
		setHostLevel(id);
		if (isHost) onHostSetLevel?.(id);
	};

	const openKeypad = (kind) => {
		document.activeElement?.blur?.();
		onInputFocusChange?.(false);
		setKeypad(kind);
		keypadRef.current = kind;
		setKeyIdx(0);
		keyIdxRef.current = 0;
		onUiSelect?.();
	};

	const closeKeypad = (advanceToJoin = false) => {
		setKeypad(null);
		keypadRef.current = null;
		if (advanceToJoin) {
			focusRowRef.current = "join";
			setFocusRowState("join");
		}
	};

	const applyKeypadKey = (kind, key) => {
		if (key === "DEL") {
			onUiMove?.();
			if (kind === "code") setJoinCode((prev) => prev.slice(0, -1));
			else setJoinAddress((prev) => prev.slice(0, -1));
			return;
		}
		if (key === "CLEAR") {
			onUiMove?.();
			if (kind === "code") setJoinCode("");
			else setJoinAddress("");
			return;
		}
		if (key === "DONE") {
			onUiSelect?.();
			closeKeypad(kind === "code" && stateRef.current.joinCode.length >= 4);
			return;
		}
		onUiSelect?.();
		if (kind === "code") {
			setJoinCode((prev) => {
				if (prev.length >= 8) return prev;
				const next = prev + key;
				if (next.length === 6) {
					const doneIdx = CODE_CHARS.length + 2;
					keyIdxRef.current = doneIdx;
					setKeyIdx(doneIdx);
				}
				return next;
			});
		} else {
			setJoinAddress((prev) => prev.length >= 48 ? prev : prev + key);
		}
	};

	const handleJoinSubmit = (e) => {
		e?.preventDefault?.();
		if (isConnecting || joinCode.length < 4) return;
		onUiSelect?.();
		onJoinRoom(joinCode, showHostAddressInput ? joinAddress : undefined);
	};

	const stateRef = (0, import_react.useRef)(null);
	stateRef.current = {
		tab,
		joinCode,
		joinAddress,
		hostLevel,
		hostMode,
		hostBotCount,
		hostBotDifficulty,
		deathmatch,
		effectiveBotCount,
		effectiveFillBots,
		effectiveBotDifficulty,
		inRoom,
		isHost,
		isGuest,
		isConnecting,
		isDesktop,
		showHostAddressInput,
		canLaunch,
		onlineState,
		getRows,
		chooseMode,
		chooseBotCount,
		chooseBotDifficulty,
		chooseLevel,
		openKeypad,
		closeKeypad,
		applyKeypadKey,
		flashCopied,
		onHostCreate,
		onHostLaunch,
		onStartLocalDeathmatch,
		onJoinRoom,
		onLeaveRoom,
		onClose,
		onUiMove,
		onUiSelect,
		onInputFocusChange
	};

	const blurIfInput = () => {
		const ae = document.activeElement;
		if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) {
			ae.blur();
			stateRef.current.onInputFocusChange?.(false);
		}
	};

	(0, import_react.useImperativeHandle)(ref, () => ({
		nav(dir) {
			blurIfInput();
			const s = stateRef.current;
			const kp = keypadRef.current;
			if (kp) {
				const chars = kp === "code" ? CODE_CHARS : ADDR_CHARS;
				const cols = kp === "code" ? 8 : 6;
				const charCount = chars.length;
				const charRows = Math.ceil(charCount / cols);
				const cur = keyIdxRef.current;
				let next = cur;
				if (cur < charCount) {
					const r = Math.floor(cur / cols);
					const c = cur % cols;
					if (dir === "left") next = r * cols + (c - 1 + cols) % cols;
					else if (dir === "right") next = r * cols + (c + 1) % cols;
					else if (dir === "up") next = r === 0 ? charCount + Math.min(2, Math.floor(c * 3 / cols)) : (r - 1) * cols + c;
					else if (dir === "down") next = r === charRows - 1 ? charCount + Math.min(2, Math.floor(c * 3 / cols)) : (r + 1) * cols + c;
				} else {
					const ac = cur - charCount;
					if (dir === "left") next = charCount + (ac + 2) % 3;
					else if (dir === "right") next = charCount + (ac + 1) % 3;
					else if (dir === "up") next = (charRows - 1) * cols + Math.min(cols - 1, Math.round((ac + .5) * cols / 3 - .5));
					else if (dir === "down") next = Math.min(cols - 1, Math.round((ac + .5) * cols / 3 - .5));
				}
				keyIdxRef.current = next;
				setKeyIdx(next);
				s.onUiMove?.();
				return;
			}
			const rows = s.getRows();
			const cur = focusRowRef.current;
			const res = stepOnlineModalNav(cur, dir, rows, {
				inRoom: s.inRoom,
				hasCopyCols: !!(s.isHost && s.onlineState.inviteUrl),
				lastActionCol: lastActionColRef.current
			});
			if (res.kind === "adjust") {
				if (res.row === "tabs" && !s.inRoom) {
					const nextTab = s.tab === "host" ? "join" : "host";
					setTab(nextTab);
					s.onUiMove?.();
					return;
				}
				if (res.row === "copy" && s.isHost && s.onlineState.inviteUrl) {
					const nc = copyColRef.current === 0 ? 1 : 0;
					copyColRef.current = nc;
					setCopyCol(nc);
					s.onUiMove?.();
					return;
				}
				if (res.row === "mode") {
					s.chooseMode(s.hostMode === "coop" ? "deathmatch" : "coop");
					return;
				}
				if (res.row === "bots" && s.deathmatch) {
					const nextCount = (s.effectiveBotCount + res.step + BOT_COUNTS.length) % BOT_COUNTS.length;
					s.chooseBotCount(nextCount);
					return;
				}
				if (res.row === "bot_diff" && s.deathmatch && s.effectiveBotCount > 0) {
					const idx = Math.max(0, BOT_DIFFICULTIES.findIndex((d) => d.id === s.effectiveBotDifficulty));
					const nextDiff = BOT_DIFFICULTIES[(idx + res.step + BOT_DIFFICULTIES.length) % BOT_DIFFICULTIES.length];
					s.chooseBotDifficulty(nextDiff.id);
					return;
				}
				if (res.row === "level") {
					const idx = Math.max(0, LEVELS.findIndex((l) => l.id === s.hostLevel));
					const nextLvl = LEVELS[(idx + res.step + LEVELS.length) % LEVELS.length];
					s.chooseLevel(nextLvl.id);
					return;
				}
				return;
			}
			if (res.row === "solo_bots" || res.row === "create") {
				lastActionColRef.current = res.row;
			}
			setFocusRow(res.row, true);
		},
		confirm() {
			blurIfInput();
			const s = stateRef.current;
			const kp = keypadRef.current;
			if (kp) {
				const chars = kp === "code" ? CODE_CHARS : ADDR_CHARS;
				const items = [...chars, ...KEYPAD_ACTIONS];
				const key = items[keyIdxRef.current] || "DONE";
				s.applyKeypadKey(kp, key);
				return;
			}
			const cur = focusRowRef.current;
			if (cur === "tabs" && !s.inRoom) {
				s.onUiSelect?.();
				setTab(s.tab === "host" ? "join" : "host");
				return;
			}
			if (cur === "mode") {
				s.onUiSelect?.();
				setFocusRow(s.deathmatch ? "bots" : "level", false);
				return;
			}
			if (cur === "bots" && s.deathmatch) {
				s.chooseBotCount((s.effectiveBotCount + 1) % BOT_COUNTS.length);
				return;
			}
			if (cur === "bot_diff" && s.deathmatch && s.effectiveBotCount > 0) {
				const idx = Math.max(0, BOT_DIFFICULTIES.findIndex((d) => d.id === s.effectiveBotDifficulty));
				const nextDiff = BOT_DIFFICULTIES[(idx + 1) % BOT_DIFFICULTIES.length];
				s.chooseBotDifficulty(nextDiff.id);
				return;
			}
			if (cur === "level") {
				s.onUiSelect?.();
				setFocusRow(s.inRoom && s.isHost ? "launch" : (s.deathmatch && s.hostBotCount > 0 ? "solo_bots" : "create"), false);
				return;
			}
			if (cur === "solo_bots" && !s.inRoom && s.deathmatch) {
				s.onUiSelect?.();
				s.onStartLocalDeathmatch?.(s.hostLevel, Math.max(1, s.hostBotCount), s.hostBotDifficulty);
				return;
			}
			if (cur === "create") {
				if (!s.isConnecting) {
					s.onUiSelect?.();
					s.onHostCreate(s.hostLevel, s.hostMode, s.deathmatch ? s.hostBotCount : 0, s.hostBotDifficulty);
				}
				return;
			}
			if (cur === "copy" && s.isHost) {
				s.onUiSelect?.();
				if (copyColRef.current === 0 || !s.onlineState.inviteUrl) copyText(s.onlineState.roomCode).then(() => s.flashCopied("code"));
				else copyText(s.onlineState.inviteUrl).then(() => s.flashCopied("link"));
				return;
			}
			if (cur === "launch" && s.isHost) {
				if (s.canLaunch) {
					s.onUiSelect?.();
					s.onHostLaunch(s.hostLevel, s.hostMode, s.effectiveBotCount, s.effectiveBotDifficulty);
				} else s.onUiMove?.();
				return;
			}
			if (cur === "leave") {
				s.onUiSelect?.();
				s.onLeaveRoom();
				return;
			}
			if (cur === "code" && !s.inRoom) {
				s.openKeypad("code");
				return;
			}
			if (cur === "address" && !s.inRoom && s.showHostAddressInput) {
				s.openKeypad("address");
				return;
			}
			if (cur === "join" && !s.inRoom) {
				if (!s.isConnecting && s.joinCode.length >= 4) {
					s.onUiSelect?.();
					s.onJoinRoom(s.joinCode, s.showHostAddressInput ? s.joinAddress : undefined);
				} else if (!s.isConnecting) {
					s.openKeypad("code");
				}
				return;
			}
			if (cur === "close") {
				s.onUiSelect?.();
				s.onClose();
			}
		},
		tab(dir) {
			blurIfInput();
			const s = stateRef.current;
			const kp = keypadRef.current;
			if (kp) {
				if (dir < 0) s.applyKeypadKey(kp, "DEL");
				else s.applyKeypadKey(kp, "DONE");
				return;
			}
			if (!s.inRoom) {
				setTab((prev) => prev === "host" ? "join" : "host");
				s.onUiMove?.();
			}
		},
		back() {
			blurIfInput();
			if (keypadRef.current) {
				stateRef.current.onUiSelect?.();
				stateRef.current.closeKeypad(false);
				return true;
			}
			return false;
		}
	}), [setFocusRow]);

	const preventNativeFocus = (e) => e.preventDefault();
	const sectionRing = (row) => focusRow === row && !keypad ? "border-[#f3cb74] bg-[#241813] ring-1 ring-[#f3cb74]/60" : "border-transparent bg-transparent";

	const renderKeypad = (kind) => {
		const chars = kind === "code" ? CODE_CHARS : ADDR_CHARS;
		const cols = kind === "code" ? 8 : 6;
		return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			"data-online-row": kind,
			className: "mt-2 p-2.5 bg-[#0b0706] border-2 border-[#e6b368] space-y-2 shadow-[0_10px_28px_rgba(0,0,0,0.85)]",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between text-[10px] tracking-[0.14em] uppercase text-[#e6b368]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							children: kind === "code" ? "Controller Code Pad" : "Controller Address Pad"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[#9b8068]",
							children: "LB Del · RB / B Done"
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: cols === 8 ? "grid grid-cols-8 gap-1" : "grid grid-cols-6 gap-1",
					children: chars.map((ch, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onMouseEnter: () => {
							keyIdxRef.current = idx;
							setKeyIdx(idx);
						},
						onClick: () => applyKeypadKey(kind, ch),
						className: `cursor-pointer py-1.5 font-mono text-xs font-bold border transition-colors ${keyIdx === idx ? "bg-[#991d17] border-[#f3cb74] text-[#fff1cf] ring-1 ring-[#f3cb74]" : "bg-[#1c1410] hover:bg-[#2a1e18] border-[#4a3629] text-[#e7cda0]"}`,
						children: ch
					}, ch))
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid grid-cols-3 gap-1.5 pt-0.5",
					children: KEYPAD_ACTIONS.map((act, i) => {
						const idx = chars.length + i;
						const label = act === "DEL" ? "⌫ Del" : act === "CLEAR" ? "Clear" : "✓ Done";
						return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => {
								keyIdxRef.current = idx;
								setKeyIdx(idx);
							},
							onClick: () => applyKeypadKey(kind, act),
							className: `cursor-pointer py-1.5 font-mono text-[11px] font-bold tracking-[0.12em] uppercase border transition-colors ${keyIdx === idx ? (act === "DONE" ? "bg-[#991d17] border-[#f3cb74] text-[#fff1cf] ring-1 ring-[#f3cb74]" : "bg-[#35241b] border-[#f3cb74] text-[#fff1cf] ring-1 ring-[#f3cb74]") : (act === "DONE" ? "bg-[#7a1612] border-[#c68f56] text-[#f8e1b6]" : "bg-[#1c1410] hover:bg-[#2a1e18] border-[#4a3629] text-[#cbb08b]")}`,
							children: label
						}, act);
					})
				})
			]
		});
	};

	const modeSelector = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		"data-online-row": "mode",
		onMouseEnter: () => !keypad && setFocusRow("mode", true),
		className: `p-2 -mx-2 border transition-colors ${sectionRing("mode")}`,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase mb-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "flex items-center gap-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: focusRow === "mode" && !keypad ? "text-[#e6b368]" : "opacity-0",
								children: "▸"
							}),
							"Game Mode"
						]
					}),
					focusRow === "mode" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#e6b368]",
						children: "◀ ▶ Switch"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-2 gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onClick: () => chooseMode("coop"),
						className: `cursor-pointer py-2.5 px-2 text-xs font-display font-bold tracking-[0.14em] uppercase border-2 transition-all flex items-center justify-center gap-1.5 ${hostMode === "coop" ? (focusRow === "mode" && !keypad ? "bg-[#991d17] border-[#f3cb74] text-[#fff1cf] ring-2 ring-[#f3cb74]/80" : "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]") : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
						children: [
							hostMode === "coop" && focusRow === "mode" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74]", children: "▸" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Co-op · 2P" })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						tabIndex: -1,
						onMouseDown: preventNativeFocus,
						onClick: () => chooseMode("deathmatch"),
						className: `cursor-pointer py-2.5 px-2 text-xs font-display font-bold tracking-[0.14em] uppercase border-2 transition-all flex items-center justify-center gap-1.5 ${hostMode === "deathmatch" ? (focusRow === "mode" && !keypad ? "bg-[#991d17] border-[#f3cb74] text-[#fff1cf] ring-2 ring-[#f3cb74]/80" : "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]") : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
						children: [
							hostMode === "deathmatch" && focusRow === "mode" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74]", children: "▸" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Deathmatch · 4P" })
						]
					})
				]
			})
		]
	});

	const renderLevelSelector = (title) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		"data-online-row": "level",
		onMouseEnter: () => !keypad && setFocusRow("level", true),
		className: `p-2 -mx-2 border transition-colors ${sectionRing("level")}`,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase mb-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "flex items-center gap-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: focusRow === "level" && !keypad ? "text-[#e6b368]" : "opacity-0",
								children: "▸"
							}),
							title
						]
					}),
					focusRow === "level" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#e6b368]",
						children: "◀ ▶ Cycle"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid grid-cols-5 gap-1.5",
				children: LEVELS.map((lvl) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					tabIndex: -1,
					onMouseDown: preventNativeFocus,
					onClick: () => chooseLevel(lvl.id),
					className: `cursor-pointer py-2 px-1 text-[10px] sm:text-[11px] font-bold tracking-[0.08em] uppercase border transition-colors ${hostLevel === lvl.id ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
					children: lvl.name
				}, lvl.id))
			})
		]
	});

	const botSelector = deathmatch ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		"data-online-row": "bots",
		onMouseEnter: () => !keypad && setFocusRow("bots", true),
		className: `p-2 -mx-2 border transition-colors ${sectionRing("bots")}`,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase mb-1.5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "flex items-center gap-1.5 text-[#cbb08b] font-bold",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: focusRow === "bots" && !keypad ? "text-[#e6b368]" : "opacity-0",
								children: "▸"
							}),
							"AI Bots"
						]
					}),
					focusRow === "bots" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#e6b368]",
						children: "◀ ▶ Select"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid grid-cols-4 gap-1.5",
				children: BOT_COUNTS.map((cnt) => {
					const active = effectiveBotCount === cnt;
					const label = cnt === 0 ? "0 · Off" : cnt === 1 ? "1 Bot" : `${cnt} Bots`;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						tabIndex: -1,
						"data-testid": `dm-bots-${cnt}`,
						"aria-pressed": active ? "true" : "false",
						onMouseDown: preventNativeFocus,
						onClick: () => chooseBotCount(cnt),
						className: `cursor-pointer py-1.5 px-1 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase border transition-all ${active ? (focusRow === "bots" && !keypad ? "bg-[#991d17] border-[#f3cb74] text-[#fff1cf] ring-1 ring-[#f3cb74]" : "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]") : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
						children: label
					}, cnt);
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-1.5 text-[10px] text-[#8f7760]",
				children: effectiveBotCount === 0
					? "Humans only — choose 1 to 3 AI bots to fill empty slots"
					: inRoom
						? `Adds up to ${effectiveBotCount} AI bot${effectiveBotCount > 1 ? "s" : ""} to empty slots (${filledCount}P + ${botCount} AI = ${filledCount + botCount} combatants)`
						: `Adds ${effectiveBotCount} AI bot${effectiveBotCount > 1 ? "s" : ""} (Solo: 1P + ${effectiveBotCount} AI = ${1 + effectiveBotCount} combatants)`
			})
		]
	}) : null;

	const botDifficultySelector = deathmatch && effectiveBotCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		"data-online-row": "bot_diff",
		onMouseEnter: () => !keypad && setFocusRow("bot_diff", true),
		className: `p-2 -mx-2 border transition-colors ${sectionRing("bot_diff")}`,
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase mb-1.5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "flex items-center gap-1.5 text-[#cbb08b] font-bold",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: focusRow === "bot_diff" && !keypad ? "text-[#e6b368]" : "opacity-0",
								children: "▸"
							}),
							"Bot Difficulty"
						]
					}),
					focusRow === "bot_diff" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[#e6b368]",
						children: "◀ ▶ Select"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid grid-cols-3 gap-1.5",
				children: BOT_DIFFICULTIES.map((diff) => {
					const active = effectiveBotDifficulty === diff.id;
					const focused = focusRow === "bot_diff" && !keypad;
					const activeTone = diff.id === "extra_angry"
						? (focused ? "bg-[#b01b10] border-[#ff9d5c] text-[#fff4de] ring-1 ring-[#ff9d5c]" : "bg-[#8f160e] border-[#ff8947] text-[#fff1d6]")
						: diff.id === "easy"
							? (focused ? "bg-[#3d5633] border-[#c4e39b] text-[#f3ffe2] ring-1 ring-[#c4e39b]" : "bg-[#2e4327] border-[#8eb56c] text-[#e4f5d0]")
							: (focused ? "bg-[#991d17] border-[#f3cb74] text-[#fff1cf] ring-1 ring-[#f3cb74]" : "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]");
					return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						tabIndex: -1,
						"data-testid": `dm-bot-diff-${diff.id}`,
						"aria-pressed": active ? "true" : "false",
						onMouseDown: preventNativeFocus,
						onClick: () => chooseBotDifficulty(diff.id),
						className: `cursor-pointer py-1.5 px-1 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.08em] uppercase border transition-all ${active ? activeTone : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
						children: diff.label
					}, diff.id);
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-1.5 text-[10px] text-[#8f7760]",
				children: activeDiffMeta.desc
			})
		]
	}) : null;

	let assignedBotsSoFar = 0;
	const rosterPanel = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "p-3 bg-[#18110e] border border-[#3d2d23] space-y-1.5",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Combatants" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						children: botCount > 0
							? `${filledCount}P + ${botCount} AI (${filledCount + botCount} / ${slotCount})`
							: `${filledCount} / ${slotCount}`
					})
				]
			}),
			Array.from({ length: slotCount }).map((_, i) => {
				const p = roster.find((r) => r.slot === i);
				const isBotSlot = !p && assignedBotsSoFar < botCount;
				if (isBotSlot) assignedBotsSoFar++;
				return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between px-2 py-1 bg-[#0d0807] border border-[#2c211a]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "flex items-center gap-2 uppercase tracking-[0.12em]",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: `w-2 h-2 ${p ? "bg-[#55d976]" : isBotSlot ? (effectiveBotDifficulty === "extra_angry" ? "bg-[#ff6d3b]" : effectiveBotDifficulty === "easy" ? "bg-[#97c972]" : "bg-[#f3cb74]") : "bg-[#5c4839]"}`
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: p ? "text-[#f2d6a6]" : isBotSlot ? "text-[#e6b368]" : "text-[#6b5746]",
									children: p
										? ["P", i + 1, p.isHost ? " · HOST" : " · PLAYER"]
										: isBotSlot
											? ["BOT ", i + 1, " · AI"]
											: ["P", i + 1, " · OPEN"]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: `text-[10px] uppercase ${isBotSlot ? (effectiveBotDifficulty === "extra_angry" ? "text-[#ff895c]" : effectiveBotDifficulty === "easy" ? "text-[#9ec77f]" : "text-[#c99b52]") : "text-[#9b8068]"}`,
							children: p ? (p.device || "PC") : isBotSlot ? `${activeDiffMeta.shortLabel} BOT` : "—"
						})
					]
				}, i);
			})
		]
	});

	const hostAddressPanel = isDesktop && onlineState.hostInfo?.urls?.length > 0
		? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "p-3 bg-[#101a12] border border-[#3f5a3d] text-center space-y-1",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "text-[10px] tracking-[0.18em] text-[#9dbb96] uppercase",
					children: "Friends On Your Network Join At"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "font-mono text-sm font-bold text-[#d7f0cf] select-text break-all",
					children: onlineState.hostInfo.urls[0]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "text-[10px] text-[#8fa889]",
					children: "They also need the room code below."
				})
			]
		})
		: null;

	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-30 menu-scroll flex items-start sm:items-center justify-center bg-[#060403]/84 px-3 py-3 sm:px-4 sm:py-4 select-none",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[94dvh] flex flex-col bg-[#130d0b] border-2 border-[#594232] shadow-[0_20px_54px_rgba(0,0,0,0.95)] p-4 sm:p-5",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "shrink-0 flex items-center justify-between border-b border-[#34251c] pb-2.5 mb-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "font-display text-xl sm:text-2xl font-bold tracking-[0.2em] text-[#f2d6a6]",
							children: "ONLINE"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "px-2 py-0.5 bg-[#1d1410] border border-[#4e3a2c] font-mono text-[10px] tracking-[0.16em] text-[#cbb08b] uppercase",
							children: ["THIS DEVICE: ", onlineState.device || "PC"]
						})
					]
				}),
				!inRoom && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					"data-online-row": "tabs",
					onMouseEnter: () => !keypad && setFocusRow("tabs", true),
					className: `shrink-0 grid grid-cols-2 gap-1.5 mb-3 p-1 border transition-colors ${focusRow === "tabs" && !keypad ? "border-[#e6b368] bg-[#1e1511]" : "border-[#33241c] bg-[#0e0908]"}`,
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onClick: () => {
								onUiSelect?.();
								setKeypad(null);
								setTab("host");
							},
							className: `cursor-pointer py-1.5 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors ${tab === "host" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Host Match"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onClick: () => {
								onUiSelect?.();
								setKeypad(null);
								setTab("join");
							},
							className: `cursor-pointer py-1.5 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors ${tab === "join" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Join Match"
						})
					]
				}),
				onlineState.error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mb-3 px-3 py-2 bg-[#2b0c0b] border border-[#962922] font-mono text-xs text-[#f3b5ab] tracking-[0.06em]",
					children: onlineState.error
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					ref: scrollRef,
					className: "min-h-0 flex-1 overflow-y-auto px-2 -mx-2 space-y-2.5 font-mono text-xs text-[#cbb08b]",
					children: tab === "host" ? (
						!isHost ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2.5",
							children: [
								modeSelector,
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[11px] leading-snug text-[#a88e74]",
									children: deathmatch
										? "4-player deathmatch with respawns — first to 10 kills or top score in 3:00 wins. Choose 0–3 AI Bots to fill empty slots."
										: "Host a 2-player online co-op run. Your partner joins full-screen from any PC or Mobile browser using the room code or invite link."
								}),
								botSelector,
								botDifficultySelector,
								renderLevelSelector("Starting Level"),
								hostAddressPanel,
								deathmatch && hostBotCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid grid-cols-1 sm:grid-cols-2 gap-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
											"data-online-row": "solo_bots",
											"data-testid": "dm-solo-bots-btn",
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onMouseEnter: () => {
												lastActionColRef.current = "solo_bots";
												setFocusRow("solo_bots", true);
											},
											onClick: () => {
												onUiSelect?.();
												onStartLocalDeathmatch?.(hostLevel, hostBotCount, hostBotDifficulty);
											},
											className: `cursor-pointer w-full py-2.5 px-2 font-display font-bold text-xs tracking-[0.16em] uppercase text-[#fff1cf] border-2 transition-all flex items-center justify-center gap-1.5 ${focusRow === "solo_bots" ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#f3cb74]"}`,
											children: [
												focusRow === "solo_bots" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74] text-xs", children: "▸" }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: `Solo vs ${hostBotCount} Bot${hostBotCount > 1 ? "s" : ""} (${1 + hostBotCount}P)` })
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
											"data-online-row": "create",
											type: "button",
											tabIndex: -1,
											disabled: isConnecting,
											onMouseDown: preventNativeFocus,
											onMouseEnter: () => {
												lastActionColRef.current = "create";
												setFocusRow("create", true);
											},
											onClick: () => {
												onUiSelect?.();
												onHostCreate(hostLevel, hostMode, hostBotCount, hostBotDifficulty);
											},
											className: `cursor-pointer w-full py-2.5 px-2 font-display font-bold text-xs tracking-[0.16em] uppercase disabled:opacity-60 text-[#f8e1b6] border-2 transition-all flex items-center justify-center gap-1.5 ${focusRow === "create" ? "bg-[#2a5d7f] border-[#96d8ff] ring-2 ring-[#96d8ff]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1a3e57] hover:bg-[#224c68] border-[#5f9ec4]"}`,
											children: [
												focusRow === "create" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#96d8ff] text-xs", children: "▸" }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													children: isConnecting ? "Creating..." : "Host Online Room"
												})
											]
										})
									]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									"data-online-row": "create",
									type: "button",
									tabIndex: -1,
									disabled: isConnecting,
									onMouseDown: preventNativeFocus,
									onMouseEnter: () => setFocusRow("create", true),
									onClick: () => {
										onUiSelect?.();
										onHostCreate(hostLevel, hostMode, 0, hostBotDifficulty);
									},
									className: `cursor-pointer w-full py-3 font-display font-bold text-sm tracking-[0.22em] uppercase disabled:opacity-60 text-[#f8e1b6] border-2 transition-all flex items-center justify-center gap-2 ${focusRow === "create" ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
									children: [
										focusRow === "create" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74] text-xs", children: "▸" }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											children: isConnecting ? "Creating Room..." : deathmatch ? "Create Deathmatch Room" : "Create Co-op Room"
										})
									]
								})
							]
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									"data-online-row": "copy",
									onMouseEnter: () => setFocusRow("copy", true),
									className: `p-4 bg-[#0d0807] border text-center space-y-2.5 transition-colors ${focusRow === "copy" ? "border-[#e6b368]" : "border-[#5c4331]"}`,
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-[10px] tracking-[0.22em] text-[#9b8068] uppercase",
											children: "Room Code"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-display text-3xl sm:text-4xl font-black tracking-[0.32em] text-[#f6d99c] select-text",
											children: onlineState.roomCode
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex flex-wrap justify-center gap-2 pt-1",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
													type: "button",
													tabIndex: -1,
													onMouseDown: preventNativeFocus,
													onMouseEnter: () => {
														setFocusRow("copy", true);
														copyColRef.current = 0;
														setCopyCol(0);
													},
													onClick: () => {
														onUiSelect?.();
														copyText(onlineState.roomCode).then(() => flashCopied("code"));
													},
													className: `cursor-pointer px-3 py-1.5 border text-[11px] font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-1 ${focusRow === "copy" && copyCol === 0 ? "bg-[#38251c] border-[#f3cb74] text-[#fff1cf] ring-1 ring-[#f3cb74]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`,
													children: [
														focusRow === "copy" && copyCol === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74]", children: "▸" }),
														copiedTag === "code" ? "Code Copied" : "Copy Code"
													]
												}),
												onlineState.inviteUrl && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
													type: "button",
													tabIndex: -1,
													onMouseDown: preventNativeFocus,
													onMouseEnter: () => {
														setFocusRow("copy", true);
														copyColRef.current = 1;
														setCopyCol(1);
													},
													onClick: () => {
														onUiSelect?.();
														copyText(onlineState.inviteUrl).then(() => flashCopied("link"));
													},
													className: `cursor-pointer px-3 py-1.5 border text-[11px] font-bold tracking-[0.14em] uppercase transition-colors flex items-center gap-1 ${focusRow === "copy" && copyCol === 1 ? "bg-[#38251c] border-[#f3cb74] text-[#fff1cf] ring-1 ring-[#f3cb74]" : "bg-[#211713] hover:bg-[#32231c] border-[#543e2f] text-[#f2d6a6]"}`,
													children: [
														focusRow === "copy" && copyCol === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74]", children: "▸" }),
														copiedTag === "link" ? "Invite Link Copied" : "Copy Invite Link"
													]
												})
											]
										})
									]
								}),
								hostAddressPanel,
								modeSelector,
								botSelector,
								botDifficultySelector,
								rosterPanel,
								renderLevelSelector("Select Level"),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-col gap-2 pt-1",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
											"data-online-row": "launch",
											type: "button",
											tabIndex: -1,
											disabled: !canLaunch,
											onMouseDown: preventNativeFocus,
											onMouseEnter: () => setFocusRow("launch", true),
											onClick: () => {
												onUiSelect?.();
												onHostLaunch(hostLevel, hostMode, effectiveBotCount, effectiveBotDifficulty);
											},
											className: `cursor-pointer w-full py-3 font-display font-bold text-sm tracking-[0.22em] uppercase disabled:opacity-50 disabled:cursor-not-allowed text-[#f8e1b6] border-2 transition-all flex items-center justify-center gap-2 ${focusRow === "launch" ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#f3cb74]"}`,
											children: [
												focusRow === "launch" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74] text-xs", children: "▸" }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													children: deathmatch
														? (canLaunch
															? (botCount > 0 ? `Launch Deathmatch (${filledCount}P + ${botCount} AI)` : "Launch Deathmatch")
															: "Waiting for Players (or Select AI Bots)")
														: (onlineState.partnerConnected ? "Launch Co-op Match" : "Start Now (Partner Can Join Mid-Game)")
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
											"data-online-row": "leave",
											type: "button",
											tabIndex: -1,
											onMouseDown: preventNativeFocus,
											onMouseEnter: () => setFocusRow("leave", true),
											onClick: () => {
												onUiSelect?.();
												onLeaveRoom();
											},
											className: `cursor-pointer w-full py-2 font-mono text-[11px] font-bold tracking-[0.16em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusRow === "leave" ? "bg-[#31221a] border-[#e6b368] text-[#f8e1b6] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1c1410] hover:bg-[#2a1e18] border-[#4e3a2c] text-[#cbb08b]"}`,
											children: [
												focusRow === "leave" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#e6b368]", children: "▸" }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Close Room" })
											]
										})
									]
								})
							]
						})
					) : (
						!isGuest ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
							onSubmit: handleJoinSubmit,
							className: "space-y-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[11px] leading-relaxed text-[#a88e74]",
									children: "Enter the 6-character room code shown on the host PC or Mobile device to join their run full-screen."
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									"data-online-row": "code",
									onMouseEnter: () => !keypad && setFocusRow("code", true),
									className: `space-y-2 p-2 -mx-2 border transition-colors ${sectionRing("code")}`,
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
													htmlFor: "coop-room-code",
													className: "flex items-center gap-1.5",
													children: [
														/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
															className: focusRow === "code" && !keypad ? "text-[#e6b368]" : "opacity-0",
															children: "▸"
														}),
														"Room Code"
													]
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													tabIndex: -1,
													onMouseDown: preventNativeFocus,
													onClick: () => keypad === "code" ? closeKeypad(false) : openKeypad("code"),
													className: "cursor-pointer text-[10px] tracking-[0.12em] uppercase text-[#e6b368] hover:text-[#fff1cf]",
													children: keypad === "code" ? "Hide Pad" : "A · Pad Entry"
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											id: "coop-room-code",
											type: "text",
											value: joinCode,
											maxLength: 8,
											autoComplete: "off",
											autoCapitalize: "characters",
											spellCheck: false,
											placeholder: "E.G. A7K9P2",
											onFocus: () => {
												setFocusRow("code", false);
												setKeypad(null);
												onInputFocusChange?.(true);
											},
											onBlur: () => onInputFocusChange?.(false),
											onKeyDown: (e) => {
												if (e.code === "Escape") {
													e.preventDefault();
													e.currentTarget.blur();
												}
											},
											onChange: (e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "")),
											className: `w-full px-4 py-3 bg-[#0d0807] border-2 outline-none font-display text-2xl font-bold tracking-[0.3em] text-center text-[#f6d99c] uppercase placeholder:text-[#5c4839] transition-colors ${focusRow === "code" ? "border-[#f3cb74]" : "border-[#594232] focus:border-[#f3cb74]"}`
										}),
										keypad === "code" && renderKeypad("code")
									]
								}),
								showHostAddressInput && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									"data-online-row": "address",
									onMouseEnter: () => !keypad && setFocusRow("address", true),
									className: `space-y-2 p-2 -mx-2 border transition-colors ${sectionRing("address")}`,
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
													htmlFor: "coop-host-address",
													className: "flex items-center gap-1.5",
													children: [
														/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
															className: focusRow === "address" && !keypad ? "text-[#e6b368]" : "opacity-0",
															children: "▸"
														}),
														"Host Address (Optional · LAN)"
													]
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													tabIndex: -1,
													onMouseDown: preventNativeFocus,
													onClick: () => keypad === "address" ? closeKeypad(false) : openKeypad("address"),
													className: "cursor-pointer text-[10px] tracking-[0.12em] uppercase text-[#e6b368] hover:text-[#fff1cf]",
													children: keypad === "address" ? "Hide Pad" : "A · Pad Entry"
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											id: "coop-host-address",
											type: "text",
											value: joinAddress,
											autoComplete: "off",
											spellCheck: false,
											placeholder: "Leave blank for online room code",
											onFocus: () => {
												setFocusRow("address", false);
												setKeypad(null);
												onInputFocusChange?.(true);
											},
											onBlur: () => onInputFocusChange?.(false),
											onKeyDown: (e) => {
												if (e.code === "Escape") {
													e.preventDefault();
													e.currentTarget.blur();
												}
											},
											onChange: (e) => setJoinAddress(e.target.value),
											className: `w-full px-3 py-2.5 bg-[#0d0807] border-2 outline-none font-mono text-sm text-center text-[#f6d99c] placeholder:text-[#5c4839] transition-colors ${focusRow === "address" ? "border-[#f3cb74]" : "border-[#594232] focus:border-[#f3cb74]"}`
										}),
										keypad === "address" && renderKeypad("address"),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
											className: "text-[10px] leading-relaxed text-[#8f7760] text-center",
											children: "Leave blank to join any room code online. Only fill this in for a local LAN server."
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									"data-online-row": "join",
									type: "submit",
									tabIndex: -1,
									disabled: isConnecting || joinCode.length < 4,
									onMouseDown: preventNativeFocus,
									onMouseEnter: () => !keypad && setFocusRow("join", true),
									className: `cursor-pointer w-full py-3 font-display font-bold text-sm tracking-[0.22em] uppercase disabled:opacity-50 text-[#f8e1b6] border-2 transition-all flex items-center justify-center gap-2 ${focusRow === "join" && !keypad ? "bg-[#991d17] border-[#f3cb74] ring-2 ring-[#f3cb74]/80 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#7a1612] hover:bg-[#991d17] border-[#c68f56]"}`,
									children: [
										focusRow === "join" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#f3cb74] text-xs", children: "▸" }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											children: isConnecting ? "Connecting..." : "Join Room"
										})
									]
								})
							]
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "p-4 bg-[#0d0807] border border-[#5c4331] space-y-2 text-center",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-[10px] tracking-[0.2em] text-[#9b8068] uppercase",
											children: "Connected to Room"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-display text-3xl font-black tracking-[0.3em] text-[#f6d99c]",
											children: onlineState.roomCode
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-[11px] text-[#cbb08b] uppercase tracking-[0.12em]",
											children: [
												deathmatch ? (effectiveFillBots ? "Deathmatch · 4P + AI Bots" : "Deathmatch · 4P") : "Co-op · 2P",
												" · Level: ", selectedLevelName,
												onlineState.rttMs > 0 ? ` · ${onlineState.rttMs}ms` : ""
											]
										})
									]
								}),
								rosterPanel,
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-center gap-2.5 py-3 px-3 bg-[#18110e] border border-[#3d2d23]",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "w-2.5 h-2.5 bg-[#55d976] animate-pulse" }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "uppercase tracking-[0.14em] text-[#f2d6a6]",
											children: "Waiting for host to launch match..."
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									"data-online-row": "leave",
									type: "button",
									tabIndex: -1,
									onMouseDown: preventNativeFocus,
									onMouseEnter: () => setFocusRow("leave", true),
									onClick: () => {
										onUiSelect?.();
										onLeaveRoom();
									},
									className: `cursor-pointer w-full py-2.5 font-mono text-xs font-bold tracking-[0.16em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusRow === "leave" ? "bg-[#31221a] border-[#e6b368] text-[#f8e1b6] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1c1410] hover:bg-[#2a1e18] border-[#4e3a2c] text-[#cbb08b]"}`,
									children: [
										focusRow === "leave" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#e6b368]", children: "▸" }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Leave Room" })
									]
								})
							]
						})
					)
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "shrink-0 mt-3 pt-2.5 border-t border-[#34251c]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							"data-online-row": "close",
							type: "button",
							tabIndex: -1,
							onMouseDown: preventNativeFocus,
							onMouseEnter: () => !keypad && setFocusRow("close", true),
							onClick: () => {
								onUiSelect?.();
								onClose();
							},
							className: `cursor-pointer w-full py-2 font-display font-bold text-xs tracking-[0.22em] uppercase border transition-all flex items-center justify-center gap-1.5 ${focusRow === "close" && !keypad ? "bg-[#31221a] text-[#f8e1b6] border-[#e6b368] ring-2 ring-[#e6b368]/75 ring-offset-2 ring-offset-[#130d0b]" : "bg-[#1f1612] hover:bg-[#2d201a] text-[#d9bc8c] border-[#4e3a2c]"}`,
							children: [
								focusRow === "close" && !keypad && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "text-[#e6b368]", children: "▸" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: inRoom ? "Back to Title" : "Close" })
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-2 font-mono text-[10px] tracking-[0.11em] text-[#8d745d] text-center uppercase",
							children: keypad
								? "D-Pad / Stick Pick · A Enter Key · LB Del · RB / B Done"
								: inRoom
									? "D-Pad / Stick Navigate · Left/Right Change · A Select · B Back"
									: "D-Pad / Stick Navigate · Left/Right Change · LB/RB Tab · A Select · B Back"
						})
					]
				})
			]
		})
	});
});

export { OnlineCoopModal, copyText };
