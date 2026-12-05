import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";

var LEVELS = [
	{ id: 1, name: "Castle" },
	{ id: 2, name: "Forest" },
	{ id: 3, name: "Tower" },
	{ id: 4, name: "Heaven" },
	{ id: 5, name: "Hell" }
];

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

function OnlineCoopModal({
	onlineState,
	initialTab = "host",
	initialMode = "coop",
	initialCode = "",
	onHostCreate,
	onHostSetLevel,
	onHostSetMode,
	onHostLaunch,
	onJoinRoom,
	onLeaveRoom,
	onClose,
	onInputFocusChange,
	onUiSelect
}) {
	const [tab, setTab] = (0, import_react.useState)(onlineState.role === "guest" ? "join" : initialTab);
	const [joinCode, setJoinCode] = (0, import_react.useState)(initialCode || "");
	const [joinAddress, setJoinAddress] = (0, import_react.useState)(onlineState.hostAddress || "");
	const [hostLevel, setHostLevel] = (0, import_react.useState)(onlineState.levelIndex || 1);
	const [hostMode, setHostMode] = (0, import_react.useState)(initialMode === "deathmatch" ? "deathmatch" : "coop");
	const [copiedTag, setCopiedTag] = (0, import_react.useState)("");
	const copyTimerRef = (0, import_react.useRef)(0);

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
	}, [onlineState.mode, onlineState.roomCode]);

	(0, import_react.useEffect)(() => {
		if (onlineState.hostAddress) setJoinAddress(onlineState.hostAddress);
	}, [onlineState.hostAddress]);

	(0, import_react.useEffect)(() => {
		return () => {
			if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
			onInputFocusChange?.(false);
		};
	}, [onInputFocusChange]);

	const flashCopied = (tag) => {
		setCopiedTag(tag);
		if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
		copyTimerRef.current = window.setTimeout(() => setCopiedTag(""), 1800);
	};

	const inRoom = !!onlineState.roomCode;
	const isHost = onlineState.role === "host";
	const isGuest = onlineState.role === "guest";
	const isConnecting = onlineState.status === "connecting";
	const selectedLevelName = LEVELS.find((l) => l.id === (onlineState.levelIndex || hostLevel))?.name || "Castle";
	const activeMode = inRoom && (onlineState.mode === "coop" || onlineState.mode === "deathmatch") ? onlineState.mode : hostMode;
	const deathmatch = activeMode === "deathmatch";
	const roster = Array.isArray(onlineState.players) ? onlineState.players : [];
	const slotCount = deathmatch ? 4 : 2;
	const filledCount = Math.max(roster.length, inRoom && isHost ? 1 : 0);
	const canLaunch = !deathmatch || filledCount > 1;

	const chooseMode = (next) => {
		onUiSelect?.();
		setHostMode(next);
		if (isHost) onHostSetMode?.(next);
	};

	const modeSelector = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "text-[10px] tracking-[0.16em] text-[#9b8068] uppercase mb-2",
				children: "Game Mode"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-2 gap-1.5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => chooseMode("coop"),
						className: `cursor-pointer py-2 px-1 text-[10px] sm:text-[11px] font-bold tracking-[0.08em] uppercase border transition-colors ${hostMode === "coop" ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
						children: "Co-op · 2P"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => chooseMode("deathmatch"),
						className: `cursor-pointer py-2 px-1 text-[10px] sm:text-[11px] font-bold tracking-[0.08em] uppercase border transition-colors ${hostMode === "deathmatch" ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
						children: "Deathmatch · 4P"
					})
				]
			})
		]
	});

	const rosterPanel = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "p-3 bg-[#18110e] border border-[#3d2d23] space-y-1.5",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Players" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [filledCount, " / ", slotCount] })
				]
			}),
			Array.from({ length: slotCount }).map((_, i) => {
				const p = roster.find((r) => r.slot === i);
				return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between px-2 py-1 bg-[#0d0807] border border-[#2c211a]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "flex items-center gap-2 uppercase tracking-[0.12em]",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: `w-2 h-2 ${p ? "bg-[#55d976]" : "bg-[#5c4839]"}`
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: p ? "text-[#f2d6a6]" : "text-[#6b5746]",
									children: ["P", i + 1, p?.isHost ? " · HOST" : p ? " · PLAYER" : " · OPEN"]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[10px] text-[#9b8068] uppercase",
							children: p ? (p.device || "PC") : "—"
						})
					]
				}, i);
			})
		]
	});

	const hostAddressPanel = onlineState.isDesktop && onlineState.hostInfo?.urls?.length > 0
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

	const handleJoinSubmit = (e) => {
		e?.preventDefault?.();
		onUiSelect?.();
		onJoinRoom(joinCode, onlineState.isDesktop ? joinAddress : undefined);
	};

	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "fixed inset-0 z-30 menu-scroll flex items-start sm:items-center justify-center bg-[#060403]/84 px-3 py-4 sm:px-4 sm:py-6 select-none",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "my-auto w-full max-w-lg max-h-[calc(100dvh-2rem)] sm:max-h-[90dvh] flex flex-col bg-[#130d0b] border-2 border-[#594232] shadow-[0_20px_54px_rgba(0,0,0,0.95)] p-5 sm:p-6",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "shrink-0 flex items-center justify-between border-b border-[#34251c] pb-3 mb-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "font-display text-xl sm:text-2xl font-bold tracking-[0.2em] text-[#f2d6a6]",
							children: deathmatch ? "ONLINE DEATHMATCH" : "ONLINE CO-OP"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "px-2 py-0.5 bg-[#1d1410] border border-[#4e3a2c] font-mono text-[10px] tracking-[0.16em] text-[#cbb08b] uppercase",
							children: ["THIS DEVICE: ", onlineState.device || "PC"]
						})
					]
				}),
				!inRoom && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "shrink-0 grid grid-cols-2 gap-1.5 mb-4 p-1 border border-[#33241c] bg-[#0e0908]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => {
								onUiSelect?.();
								setTab("host");
							},
							className: `cursor-pointer py-2 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors ${tab === "host" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Host Match"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => {
								onUiSelect?.();
								setTab("join");
							},
							className: `cursor-pointer py-2 font-mono text-xs font-bold tracking-[0.14em] uppercase transition-colors ${tab === "join" ? "bg-[#7a1612] text-[#f8e1b6] border border-[#c68f56]" : "text-[#9e846b] hover:text-[#e3c89e] border border-transparent"}`,
							children: "Join Match"
						})
					]
				}),
				onlineState.error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mb-4 px-3 py-2 bg-[#2b0c0b] border border-[#962922] font-mono text-xs text-[#f3b5ab] tracking-[0.06em]",
					children: onlineState.error
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "min-h-0 flex-1 overflow-y-auto pr-0.5 space-y-4 font-mono text-xs text-[#cbb08b]",
					children: tab === "host" ? (
						!isHost ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[11px] leading-relaxed text-[#a88e74]",
									children: deathmatch
										? "Host a 4-player online deathmatch. Last player standing wins — limbs can be severed, and there are no respawns. Friends join full-screen from any PC or Mobile browser using the room code or invite link."
										: "Host a 2-player online co-op run from this PC or Mobile device. Your partner joins full-screen from any PC or Mobile browser using the room code or invite link."
								}),
								modeSelector,
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-[10px] tracking-[0.16em] text-[#9b8068] uppercase mb-2",
											children: "Starting Level"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "grid grid-cols-5 gap-1.5",
											children: LEVELS.map((lvl) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
												type: "button",
												onClick: () => {
													onUiSelect?.();
													setHostLevel(lvl.id);
												},
												className: `cursor-pointer py-2 px-1 text-[10px] sm:text-[11px] font-bold tracking-[0.08em] uppercase border transition-colors ${hostLevel === lvl.id ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
												children: lvl.name
											}, lvl.id))
										})
									]
								}),
								hostAddressPanel,
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									disabled: isConnecting,
									onClick: () => {
										onUiSelect?.();
										onHostCreate(hostLevel, hostMode);
									},
									className: "cursor-pointer w-full py-3 font-display font-bold text-sm tracking-[0.22em] uppercase bg-[#7a1612] hover:bg-[#991d17] disabled:opacity-60 text-[#f8e1b6] border-2 border-[#c68f56] transition-colors",
									children: isConnecting ? "Creating Room..." : deathmatch ? "Create Deathmatch Room" : "Create Co-op Room"
								})
							]
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "p-4 bg-[#0d0807] border border-[#5c4331] text-center space-y-2.5",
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
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													onClick: () => {
														onUiSelect?.();
														copyText(onlineState.roomCode).then(() => flashCopied("code"));
													},
													className: "cursor-pointer px-3 py-1.5 bg-[#211713] hover:bg-[#32231c] border border-[#543e2f] text-[11px] font-bold tracking-[0.14em] uppercase text-[#f2d6a6]",
													children: copiedTag === "code" ? "Code Copied" : "Copy Code"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
													type: "button",
													onClick: () => {
														onUiSelect?.();
														copyText(onlineState.inviteUrl).then(() => flashCopied("link"));
													},
													className: "cursor-pointer px-3 py-1.5 bg-[#211713] hover:bg-[#32231c] border border-[#543e2f] text-[11px] font-bold tracking-[0.14em] uppercase text-[#f2d6a6]",
													children: copiedTag === "link" ? "Invite Link Copied" : "Copy Invite Link"
												})
											]
										})
									]
								}),
								hostAddressPanel,
								modeSelector,
								rosterPanel,
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-[10px] tracking-[0.16em] text-[#9b8068] uppercase mb-2",
											children: "Select Level"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "grid grid-cols-5 gap-1.5",
											children: LEVELS.map((lvl) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
												type: "button",
												onClick: () => {
													onUiSelect?.();
													setHostLevel(lvl.id);
													onHostSetLevel(lvl.id);
												},
												className: `cursor-pointer py-2 px-1 text-[10px] sm:text-[11px] font-bold tracking-[0.08em] uppercase border transition-colors ${hostLevel === lvl.id ? "bg-[#7a1612] border-[#f3cb74] text-[#fff1cf]" : "bg-[#1d1410] hover:bg-[#2a1d17] border-[#4e3a2c] text-[#cbb08b]"}`,
												children: lvl.name
											}, lvl.id))
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-col gap-2 pt-1",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: !canLaunch,
											onClick: () => {
												onUiSelect?.();
												onHostLaunch(hostLevel, hostMode);
											},
											className: "cursor-pointer w-full py-3 font-display font-bold text-sm tracking-[0.22em] uppercase bg-[#7a1612] hover:bg-[#991d17] disabled:opacity-50 disabled:cursor-not-allowed text-[#f8e1b6] border-2 border-[#f3cb74] transition-colors",
											children: deathmatch
												? (canLaunch ? "Launch Deathmatch" : "Waiting for a Second Player...")
												: (onlineState.partnerConnected ? "Launch Co-op Match" : "Start Now (Partner Can Join Mid-Game)")
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => {
												onUiSelect?.();
												onLeaveRoom();
											},
											className: "cursor-pointer w-full py-2 font-mono text-[11px] font-bold tracking-[0.16em] uppercase bg-[#1c1410] hover:bg-[#2a1e18] border border-[#4e3a2c] text-[#cbb08b]",
											children: "Close Room"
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
									className: "space-y-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											htmlFor: "coop-room-code",
											className: "block text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
											children: "Room Code"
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
											onFocus: () => onInputFocusChange?.(true),
											onBlur: () => onInputFocusChange?.(false),
											onChange: (e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "")),
											className: "w-full px-4 py-3 bg-[#0d0807] border-2 border-[#594232] focus:border-[#f3cb74] outline-none font-display text-2xl font-bold tracking-[0.3em] text-center text-[#f6d99c] uppercase placeholder:text-[#5c4839]"
										})
									]
								}),
								onlineState.isDesktop && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											htmlFor: "coop-host-address",
											className: "block text-[10px] tracking-[0.16em] text-[#9b8068] uppercase",
											children: "Host Address"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											id: "coop-host-address",
											type: "text",
											value: joinAddress,
											autoComplete: "off",
											spellCheck: false,
											placeholder: "192.168.1.5:3000",
											onFocus: () => onInputFocusChange?.(true),
											onBlur: () => onInputFocusChange?.(false),
											onChange: (e) => setJoinAddress(e.target.value),
											className: "w-full px-3 py-2.5 bg-[#0d0807] border-2 border-[#594232] focus:border-[#f3cb74] outline-none font-mono text-sm text-center text-[#f6d99c] placeholder:text-[#5c4839]"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
											className: "text-[10px] leading-relaxed text-[#8f7760] text-center",
											children: "The address shown on the host's screen (same Wi-Fi usually works)."
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "submit",
									disabled: isConnecting || joinCode.length < 4,
									className: "cursor-pointer w-full py-3 font-display font-bold text-sm tracking-[0.22em] uppercase bg-[#7a1612] hover:bg-[#991d17] disabled:opacity-50 text-[#f8e1b6] border-2 border-[#c68f56] transition-colors",
									children: isConnecting ? "Connecting..." : "Join Room"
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
												deathmatch ? "Deathmatch · 4P" : "Co-op · 2P",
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
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => {
										onUiSelect?.();
										onLeaveRoom();
									},
									className: "cursor-pointer w-full py-2.5 font-mono text-xs font-bold tracking-[0.16em] uppercase bg-[#1c1410] hover:bg-[#2a1e18] border border-[#4e3a2c] text-[#cbb08b]",
									children: "Leave Room"
								})
							]
						})
					)
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "shrink-0 mt-4 pt-3 border-t border-[#34251c]",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => {
							onUiSelect?.();
							onClose();
						},
						className: "cursor-pointer w-full py-2.5 font-display font-bold text-xs tracking-[0.22em] uppercase bg-[#1f1612] hover:bg-[#2d201a] text-[#d9bc8c] border border-[#4e3a2c] transition-colors",
						children: inRoom ? "Back to Title" : "Close"
					})
				})
			]
		})
	});
}

export { OnlineCoopModal, copyText };
