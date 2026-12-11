import { Peer } from "peerjs";
import { isMobileDevice } from "../game/settings.js";
import { sanitizeBotDifficulty } from "../game/botAI.js";
import { hostAddressToWsUrl, normalizeHostAddress } from "./hostAddress.js";

var ROOM_CODE_CLEAN_RE = /[^A-Z2-9]/g;
var ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var HOST_ADDRESS_KEY = "bloodkeep.hostAddress";
var PEER_PREFIX = "bloodkeep-v1-";
var PEER_OPTIONS = {
	debug: 0,
	config: {
		iceServers: [
			{ urls: "stun:stun.l.google.com:19302" },
			{ urls: "stun:stun1.l.google.com:19302" },
			{ urls: "stun:stun2.l.google.com:19302" },
			{ urls: "stun:stun.cloudflare.com:3478" }
		]
	}
};

var preferHttpRelay = false;
var preferPeerRelay = false;

function isFileOrigin() {
	try {
		return typeof window !== "undefined" && window.location.protocol === "file:";
	} catch {
		return false;
	}
}

function isDesktopApp() {
	try {
		return /Electron|BloodkeepDesktop/i.test(navigator.userAgent || "");
	} catch {
		return false;
	}
}

function generateLocalRoomCode() {
	const bytes = new Uint8Array(6);
	try {
		crypto.getRandomValues(bytes);
	} catch {
		for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
	}
	let code = "";
	for (let i = 0; i < 6; i++) {
		code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
	}
	return code;
}

function readStoredHostAddress() {
	try {
		return normalizeHostAddress(window.localStorage.getItem(HOST_ADDRESS_KEY) || "");
	} catch {
		return "";
	}
}

function storeHostAddress(address) {
	try {
		if (address) window.localStorage.setItem(HOST_ADDRESS_KEY, address);
		else window.localStorage.removeItem(HOST_ADDRESS_KEY);
	} catch {
		// ignore storage errors
	}
}

function getWsUrl(address = "") {
	if (address) return hostAddressToWsUrl(address);
	const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
	return `${proto}//${window.location.host}/ws`;
}

function getHttpBase(address = "") {
	if (address) {
		const wsUrl = hostAddressToWsUrl(address);
		return wsUrl.replace(/^ws/i, "http").replace(/\/ws$/i, "");
	}
	return "";
}

function buildInviteUrl(code) {
	if (isFileOrigin()) return "";
	try {
		const url = new URL(window.location.href);
		url.searchParams.set("join", code);
		return url.toString();
	} catch {
		return `${window.location.origin}/?join=${encodeURIComponent(code)}`;
	}
}

function readJoinCodeFromUrl() {
	try {
		const params = new URLSearchParams(window.location.search);
		const raw = (params.get("join") || "").toUpperCase().replace(ROOM_CODE_CLEAN_RE, "");
		return raw.length >= 4 && raw.length <= 8 ? raw : "";
	} catch {
		return "";
	}
}

function clearJoinCodeFromUrl() {
	try {
		const url = new URL(window.location.href);
		if (url.searchParams.has("join")) {
			url.searchParams.delete("join");
			window.history.replaceState({}, "", url.toString());
		}
	} catch {
		// ignore history error in restricted contexts
	}
}

function sanitizeInputPayload(inp) {
	const clamp = (v, min, max) => {
		const n = Number(v);
		return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
	};
	return {
		moveX: clamp(inp.moveX, -1, 1),
		moveZ: clamp(inp.moveZ, -1, 1),
		yaw: clamp(inp.yaw, -1e5, 1e5),
		pitch: clamp(inp.pitch, -1.5, 1.5),
		fly: !!inp.fly,
		fire: !!inp.fire,
		harpoon: !!inp.harpoon,
		harpoonPad: !!inp.harpoonPad,
		slowMo: !!inp.slowMo,
		sword: !!inp.sword,
		execute: !!inp.execute,
		disengage: !!inp.disengage
	};
}

var OnlineCoop = class {
	constructor() {
		this.ws = null;
		this._sse = null;
		this._sseClientId = "";
		this._sseOpen = false;
		this._sseStateInFlight = false;
		this._wsConnectTimer = 0;

		// PeerJS P2P transport state (used automatically on file:// standalone HTML & static web hosts)
		this._peer = null;
		this._p2pMode = false;
		this._p2pConn = null;
		this._p2pGuests = new Map(); // slot -> { conn, device }
		this._p2pConnectTimer = 0;
		this._p2pSeed = null;
		this._p2pStarted = false;
		this._pendingFallback = null; // () => void if server fails and P2P fallback is allowed
		this._pendingJoinCode = ""; // tracks server join code so NOT_FOUND can seamlessly retry P2P

		this.role = null; // null | "host" | "guest"
		this.slot = 0; // 0 = host, 1..3 = guests
		this.mode = "coop"; // "coop" | "deathmatch"
		this.maxPlayers = 2;
		this.fillBots = false;
		this.botCount = 0;
		this.botDifficulty = "mild";
		this.players = []; // [{ slot, device, isHost }]
		this.status = "idle"; // idle | connecting | waiting | ready | playing | error
		this.roomCode = "";
		this.levelIndex = 1;
		this.device = isMobileDevice() ? "Mobile" : "PC";
		this.isDesktop = isDesktopApp();
		this.hostAddress = readStoredHostAddress();
		this.hostInfo = null;
		this.partnerConnected = false;
		this.partnerDevice = "";
		this.error = "";
		this.rttMs = 0;
		this._pingTimer = 0;
		this._seqOut = 0;
		this._lastStateSeq = -1;
		this._pendingAction = null;
		this._closedManually = false;

		this.onStatusChange = null;
		this.onGameStart = null;
		this.onHostState = null;
		this.onHostEvent = null;
		this.onGuestInput = null;
		this.onPartnerJoined = null;
		this.onPartnerLeft = null;
		this.onPlayerLeft = null;
		this.onReturnLobby = null;
		this.onRoomClosed = null;
	}

	_syncPartnerFromRoster() {
		const others = this.players.filter((p) => p.slot !== this.slot);
		this.partnerConnected = others.length > 0;
		this.partnerDevice = others[0]?.device || "";
	}

	getSnapshot() {
		const inviteUrl = this.roomCode
			? (this.hostInfo?.urls?.[0] && !this._p2pMode
				? `${this.hostInfo.urls[0]}/?join=${encodeURIComponent(this.roomCode)}`
				: buildInviteUrl(this.roomCode))
			: "";
		return {
			role: this.role,
			slot: this.slot,
			mode: this.mode,
			maxPlayers: this.maxPlayers,
			fillBots: !!this.fillBots,
			botCount: this.botCount || 0,
			botDifficulty: this.botDifficulty || "mild",
			players: this.players.map((p) => ({ ...p })),
			status: this.status,
			roomCode: this.roomCode,
			levelIndex: this.levelIndex,
			device: this.device,
			partnerConnected: this.partnerConnected,
			partnerDevice: this.partnerDevice,
			error: this.error,
			rttMs: this.rttMs,
			inviteUrl,
			isDesktop: this.isDesktop,
			hostAddress: this.hostAddress,
			hostInfo: this.hostInfo,
			isP2p: this._p2pMode
		};
	}

	_emitStatus() {
		this.onStatusChange?.(this.getSnapshot());
	}

	_isConnected() {
		if (this._p2pMode) {
			if (this.role === "host") return !!(this._peer && !this._peer.destroyed);
			return !!(this._p2pConn && this._p2pConn.open);
		}
		return (this.ws && this.ws.readyState === WebSocket.OPEN) || (this._sse && this._sseOpen && !!this._sseClientId);
	}

	_teardownTransport(notifyServer = false) {
		if (this._wsConnectTimer) {
			window.clearTimeout(this._wsConnectTimer);
			this._wsConnectTimer = 0;
		}
		if (this._p2pConnectTimer) {
			window.clearTimeout(this._p2pConnectTimer);
			this._p2pConnectTimer = 0;
		}
		this._stopPing();
		if (this.ws) {
			try {
				this.ws.onopen = null;
				this.ws.onclose = null;
				this.ws.onerror = null;
				this.ws.onmessage = null;
				this.ws.close();
			} catch {}
			this.ws = null;
		}
		const prevClientId = this._sseClientId;
		this._sseClientId = "";
		this._sseOpen = false;
		this._sseStateInFlight = false;
		if (this._sse) {
			try {
				this._sse.onopen = null;
				this._sse.onerror = null;
				this._sse.onmessage = null;
				this._sse.close();
			} catch {}
			this._sse = null;
		}
		if (notifyServer && prevClientId) {
			try {
				const base = getHttpBase(this.hostAddress);
				fetch(`${base}/api/relay/close`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ clientId: prevClientId }),
					keepalive: true
				}).catch(() => {});
			} catch {}
		}
		if (this._p2pGuests.size > 0) {
			for (const g of this._p2pGuests.values()) {
				try {
					if (notifyServer && g?.conn?.open) g.conn.send({ type: "room:closed", reason: "host_disconnected" });
					g?.conn?.close();
				} catch {}
			}
			this._p2pGuests.clear();
		}
		if (this._p2pConn) {
			try {
				if (notifyServer && this._p2pConn.open) this._p2pConn.send({ type: "room:leave" });
				this._p2pConn.close();
			} catch {}
			this._p2pConn = null;
		}
		if (this._peer) {
			try {
				this._peer.removeAllListeners?.();
				this._peer.destroy();
			} catch {}
			this._peer = null;
		}
		this._p2pMode = false;
		this._p2pSeed = null;
		this._p2pStarted = false;
	}

	_handleDisconnect(message = "Connection to online server lost.") {
		this._teardownTransport(false);
		this._pendingFallback = null;
		this._pendingJoinCode = "";
		if (this._closedManually) return;
		const wasInRoom = !!this.roomCode;
		const prevRole = this.role;
		this.role = null;
		this.slot = 0;
		this.roomCode = "";
		this.players = [];
		this.partnerConnected = false;
		this.partnerDevice = "";
		this.status = "error";
		this.error = message;
		this._emitStatus();
		if (wasInRoom) this.onRoomClosed?.("connection_lost", prevRole);
	}

	// =========================================================================
	// PeerJS WebRTC P2P Transport (works directly from bloodkeep.html file://
	// and static web hosts without requiring any Bloodkeep Node server)
	// =========================================================================

	_p2pBuildRoster() {
		const list = [{ slot: 0, device: this.device, isHost: true }];
		const slots = Array.from(this._p2pGuests.keys()).sort((a, b) => a - b);
		for (const slot of slots) {
			const g = this._p2pGuests.get(slot);
			if (g && g.conn && g.conn.open) {
				list.push({ slot, device: g.device, isHost: false });
			}
		}
		return list;
	}

	_p2pFindOpenSlot() {
		for (let slot = 1; slot < this.maxPlayers; slot++) {
			const existing = this._p2pGuests.get(slot);
			if (!existing || !existing.conn || !existing.conn.open) return slot;
		}
		return -1;
	}

	_p2pSendConn(conn, payload, volatile = false) {
		if (!conn || !conn.open) return;
		if (volatile) {
			const dc = conn.dataChannel;
			if (dc && dc.bufferedAmount > 131072) return;
		}
		try {
			conn.send(payload);
		} catch {
			// ignore send error on closing channel
		}
	}

	_p2pBroadcastGuests(payload, volatile = false) {
		for (const g of this._p2pGuests.values()) {
			if (g && g.conn && g.conn.open) {
				this._p2pSendConn(g.conn, payload, volatile);
			}
		}
	}

	_startPeerHost(attempt = 0) {
		this._closedManually = false;
		this._pendingFallback = null;
		this._pendingJoinCode = "";
		this.error = "";
		this._teardownTransport(false);
		this.status = "connecting";
		this._emitStatus();

		if (typeof RTCPeerConnection === "undefined") {
			this._handleDisconnect("WebRTC is unavailable in this browser. Open via a Satan's Angel server to play Online.");
			return;
		}

		const code = generateLocalRoomCode();
		const peerId = PEER_PREFIX + code;
		let peer;
		try {
			peer = new Peer(peerId, PEER_OPTIONS);
		} catch {
			this._handleDisconnect("Could not initialize online connection.");
			return;
		}
		this._peer = peer;
		let opened = false;

		this._p2pConnectTimer = window.setTimeout(() => {
			if (this._peer === peer && !opened) {
				this._handleDisconnect("Could not reach the online matchmaking server. Check your internet connection.");
			}
		}, 12000);

		peer.on("open", () => {
			if (this._peer !== peer || this._closedManually) return;
			opened = true;
			if (this._p2pConnectTimer) {
				window.clearTimeout(this._p2pConnectTimer);
				this._p2pConnectTimer = 0;
			}
			this._p2pMode = true;
			this._p2pGuests.clear();
			this._p2pSeed = null;
			this._p2pStarted = false;
			this._handleMessage({
				type: "room:created",
				code,
				slot: 0,
				mode: this.mode,
				maxPlayers: this.maxPlayers,
				fillBots: !!this.fillBots,
				botCount: this.botCount || 0,
				botDifficulty: this.botDifficulty || "mild",
				levelIndex: this.levelIndex,
				device: this.device,
				players: [{ slot: 0, device: this.device, isHost: true }]
			});
		});

		peer.on("connection", (conn) => {
			if (this._peer !== peer || this._closedManually) {
				try { conn.close(); } catch {}
				return;
			}
			let assignedSlot = -1;
			let detached = false;

			const detachGuest = () => {
				if (detached) return;
				detached = true;
				if (assignedSlot > 0 && this._p2pGuests.get(assignedSlot)?.conn === conn) {
					this._p2pGuests.delete(assignedSlot);
					const players = this._p2pBuildRoster();
					const leftMsg = { type: "room:player_left", slot: assignedSlot, players };
					this._p2pBroadcastGuests(leftMsg);
					this._handleMessage(leftMsg);
					if (this._p2pGuests.size === 0) {
						this._handleMessage({ type: "room:partner_left" });
					}
				}
			};

			conn.on("data", (raw) => {
				if (this._peer !== peer || this._closedManually) return;
				let msg = raw;
				if (typeof raw === "string") {
					try { msg = JSON.parse(raw); } catch { return; }
				}
				if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

				if (msg.type === "ping") {
					this._p2pSendConn(conn, { type: "pong", t: Number(msg.t) || 0 });
					return;
				}
				if (msg.type === "room:join") {
					if (assignedSlot > 0) return;
					if (this.mode === "deathmatch" && this._p2pStarted) {
						this._p2pSendConn(conn, { type: "error", code: "IN_PROGRESS", message: "Deathmatch round already in progress." });
						setTimeout(() => { try { conn.close(); } catch {} }, 150);
						return;
					}
					for (const [s, g] of this._p2pGuests) {
						if (!g || !g.conn || !g.conn.open) this._p2pGuests.delete(s);
					}
					const slot = this._p2pFindOpenSlot();
					if (slot < 1) {
						this._p2pSendConn(conn, { type: "error", code: "ROOM_FULL", message: `This room already has ${this.maxPlayers} players.` });
						setTimeout(() => { try { conn.close(); } catch {} }, 150);
						return;
					}
					assignedSlot = slot;
					const dev = msg.device === "Mobile" ? "Mobile" : "PC";
					this._p2pGuests.set(slot, { conn, device: dev });
					const players = this._p2pBuildRoster();
					this._p2pSendConn(conn, {
						type: "room:joined",
						code: this.roomCode,
						slot,
						mode: this.mode,
						maxPlayers: this.maxPlayers,
						fillBots: !!this.fillBots,
						botCount: this.botCount || 0,
						botDifficulty: this.botDifficulty || "mild",
						levelIndex: this.levelIndex,
						hostDevice: this.device,
						started: this._p2pStarted,
						players
					});
					const rosterMsg = {
						type: "room:roster",
						code: this.roomCode,
						mode: this.mode,
						maxPlayers: this.maxPlayers,
						fillBots: !!this.fillBots,
						botCount: this.botCount || 0,
						botDifficulty: this.botDifficulty || "mild",
						levelIndex: this.levelIndex,
						players
					};
					this._p2pBroadcastGuests(rosterMsg);
					this._handleMessage(rosterMsg);
					this._handleMessage({
						type: "room:partner_joined",
						slot,
						device: dev,
						players
					});
					if (this.mode === "coop" && this._p2pStarted && this._p2pSeed) {
						this._p2pSendConn(conn, {
							type: "game:start",
							seed: this._p2pSeed,
							levelIndex: this.levelIndex,
							mode: this.mode,
							playerCount: Math.max(2, players.length),
							activeSlots: players.map((p) => p.slot),
							players,
							inProgress: true
						});
					}
					return;
				}
				if (msg.type === "room:leave") {
					detachGuest();
					try { conn.close(); } catch {}
					return;
				}
				if (msg.type === "guest:input") {
					if (assignedSlot < 1 || !msg.input || typeof msg.input !== "object") return;
					this._handleMessage({
						type: "guest:input",
						slot: assignedSlot,
						seq: Number(msg.seq) || 0,
						input: sanitizeInputPayload(msg.input)
					});
				}
			});

			conn.on("close", detachGuest);
			conn.on("error", detachGuest);
		});

		peer.on("error", (err) => {
			if (this._peer !== peer || this._closedManually) return;
			if (!opened && err?.type === "unavailable-id" && attempt < 5) {
				this._startPeerHost(attempt + 1);
				return;
			}
			if (!opened) {
				this._handleDisconnect("Could not connect to the online matchmaking server. Check your internet connection.");
			}
		});

		peer.on("disconnected", () => {
			if (this._peer !== peer || this._closedManually || peer.destroyed) return;
			try {
				peer.reconnect();
			} catch {}
		});
	}

	_joinPeerRoom(code) {
		this._closedManually = false;
		this._pendingFallback = null;
		this._pendingJoinCode = "";
		this.error = "";
		this._teardownTransport(false);
		this.status = "connecting";
		this._emitStatus();

		if (typeof RTCPeerConnection === "undefined") {
			this._handleDisconnect("WebRTC is unavailable in this browser. Enter a Host Address to join via server.");
			return;
		}

		let peer;
		try {
			peer = new Peer(undefined, PEER_OPTIONS);
		} catch {
			this._handleDisconnect("Could not initialize online connection.");
			return;
		}
		this._peer = peer;
		let joined = false;
		let closedCleanly = false;

		this._p2pConnectTimer = window.setTimeout(() => {
			if (this._peer === peer && !joined) {
				this._handleDisconnect("Room not found or host is unreachable. Check the room code and try again.");
			}
		}, 12000);

		peer.on("open", () => {
			if (this._peer !== peer || this._closedManually) return;
			let conn;
			try {
				conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: "json" });
			} catch {
				this._handleDisconnect("Could not connect to room.");
				return;
			}
			this._p2pConn = conn;

			conn.on("open", () => {
				if (this._peer !== peer || this._p2pConn !== conn || this._closedManually) return;
				this._p2pMode = true;
				this._startPing();
				this._p2pSendConn(conn, {
					type: "room:join",
					code,
					device: this.device
				});
			});

			conn.on("data", (raw) => {
				if (this._peer !== peer || this._p2pConn !== conn || this._closedManually) return;
				let msg = raw;
				if (typeof raw === "string") {
					try { msg = JSON.parse(raw); } catch { return; }
				}
				if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;
				if (msg.type === "room:joined") {
					joined = true;
					if (this._p2pConnectTimer) {
						window.clearTimeout(this._p2pConnectTimer);
						this._p2pConnectTimer = 0;
					}
				}
				if (msg.type === "room:closed") {
					closedCleanly = true;
				}
				if (msg.type === "error" && !joined) {
					closedCleanly = true;
					if (this._p2pConnectTimer) {
						window.clearTimeout(this._p2pConnectTimer);
						this._p2pConnectTimer = 0;
					}
				}
				this._handleMessage(msg);
			});

			conn.on("close", () => {
				if (this._peer !== peer || this._closedManually || closedCleanly) return;
				this._handleDisconnect(joined ? "Host disconnected from the session." : "Room not found or host left.");
			});

			conn.on("error", () => {
				if (this._peer !== peer || this._closedManually || closedCleanly) return;
				this._handleDisconnect(joined ? "Connection to host lost." : "Could not reach room host.");
			});
		});

		peer.on("error", (err) => {
			if (this._peer !== peer || this._closedManually || closedCleanly) return;
			if (err?.type === "peer-unavailable") {
				this._handleDisconnect("Room not found or host left.");
				return;
			}
			if (!joined) {
				this._handleDisconnect("Could not connect to room. Check the room code and your internet connection.");
			}
		});
	}

	// =========================================================================
	// Bloodkeep Server Transport (WebSocket /ws + HTTP SSE/POST relay)
	// =========================================================================

	_connect(onOpen, fallbackToPeer = null) {
		this._closedManually = false;
		this.error = "";
		this._pendingFallback = fallbackToPeer;
		if (this._isConnected() && !this._p2pMode) {
			onOpen();
			return;
		}
		this._teardownTransport(false);
		this.status = "connecting";
		this._pendingAction = onOpen;
		this._emitStatus();

		if (preferHttpRelay || typeof WebSocket === "undefined") {
			this._connectHttp();
			return;
		}
		this._connectWebSocket();
	}

	_failServerConnect(message) {
		const fallback = this._pendingFallback;
		this._pendingFallback = null;
		this._pendingAction = null;
		if (fallback && !this._closedManually && !this.hostAddress) {
			preferPeerRelay = true;
			fallback();
			return;
		}
		this._handleDisconnect(message);
	}

	_connectWebSocket() {
		let ws;
		try {
			ws = new WebSocket(getWsUrl(this.hostAddress));
		} catch {
			preferHttpRelay = true;
			this._connectHttp();
			return;
		}
		this.ws = ws;
		let opened = false;
		let fellBack = false;

		const fallbackToHttp = () => {
			if (fellBack || opened || this._closedManually || this.ws !== ws) return;
			fellBack = true;
			if (this._wsConnectTimer) {
				window.clearTimeout(this._wsConnectTimer);
				this._wsConnectTimer = 0;
			}
			try {
				ws.onopen = null;
				ws.onclose = null;
				ws.onerror = null;
				ws.onmessage = null;
				ws.close();
			} catch {}
			this.ws = null;
			preferHttpRelay = true;
			this._connectHttp();
		};

		this._wsConnectTimer = window.setTimeout(fallbackToHttp, 2000);

		ws.onopen = () => {
			if (this.ws !== ws) return;
			opened = true;
			if (this._wsConnectTimer) {
				window.clearTimeout(this._wsConnectTimer);
				this._wsConnectTimer = 0;
			}
			this._startPing();
			const act = this._pendingAction;
			this._pendingAction = null;
			if (act) act();
		};

		ws.onmessage = (ev) => {
			if (this.ws !== ws) return;
			let msg;
			try {
				msg = JSON.parse(ev.data);
			} catch {
				return;
			}
			if (!msg || typeof msg.type !== "string") return;
			this._handleMessage(msg);
		};

		ws.onerror = () => {
			if (this.ws !== ws) return;
			if (!opened) fallbackToHttp();
		};

		ws.onclose = () => {
			if (this.ws !== ws) return;
			if (!opened) {
				fallbackToHttp();
				return;
			}
			this._handleDisconnect("Connection to online server lost.");
		};
	}

	_connectHttp() {
		if (typeof EventSource === "undefined") {
			this._failServerConnect("Could not reach the online server.");
			return;
		}
		const base = getHttpBase(this.hostAddress);
		let es;
		try {
			es = new EventSource(`${base}/api/relay/stream`);
		} catch {
			this._failServerConnect("Could not reach the online server.");
			return;
		}
		this._sse = es;
		this._sseOpen = false;
		this._sseClientId = "";

		const connectTimeout = window.setTimeout(() => {
			if (this._sse === es && !this._sseOpen) {
				this._failServerConnect("Could not reach the online server.");
			}
		}, 3500);

		es.onmessage = (ev) => {
			if (this._sse !== es) return;
			let msg;
			try {
				msg = JSON.parse(ev.data);
			} catch {
				return;
			}
			if (!msg || typeof msg.type !== "string") return;
			if (msg.type === "keepalive") return;
			if (msg.type === "relay:ready" && msg.clientId) {
				window.clearTimeout(connectTimeout);
				this._sseClientId = msg.clientId;
				this._sseOpen = true;
				this._startPing();
				const act = this._pendingAction;
				this._pendingAction = null;
				if (act) act();
				return;
			}
			this._handleMessage(msg);
		};

		es.onerror = () => {
			if (this._sse !== es) return;
			window.clearTimeout(connectTimeout);
			if (!this._sseOpen) {
				this._failServerConnect("Could not reach the online server.");
			} else {
				this._handleDisconnect("Connection to online server lost.");
			}
		};
	}

	_startPing() {
		this._stopPing();
		this._pingTimer = window.setInterval(() => {
			this._send({ type: "ping", t: performance.now() });
		}, 4000);
	}

	_stopPing() {
		if (this._pingTimer) {
			window.clearInterval(this._pingTimer);
			this._pingTimer = 0;
		}
	}

	_send(obj) {
		if (this._p2pMode) {
			if (this.role === "host") {
				switch (obj.type) {
					case "ping":
						return true;
					case "room:mode": {
						const nextMode = obj.mode === "deathmatch" ? "deathmatch" : "coop";
						const nextMax = nextMode === "deathmatch" ? 4 : 2;
						if (this._p2pStarted) {
							this._handleMessage({ type: "error", code: "IN_PROGRESS", message: "Return to lobby before changing mode." });
							return false;
						}
						if (this._p2pGuests.size >= nextMax) {
							this._handleMessage({ type: "error", code: "TOO_MANY_PLAYERS", message: "Too many players in lobby for 2P Co-op." });
							return false;
						}
						this.mode = nextMode;
						this.maxPlayers = nextMax;
						if (nextMode !== "deathmatch") {
							this.fillBots = false;
							this.botCount = 0;
						}
						const rosterMsg = {
							type: "room:roster",
							code: this.roomCode,
							mode: this.mode,
							maxPlayers: this.maxPlayers,
							fillBots: !!this.fillBots,
							botCount: this.botCount || 0,
							botDifficulty: this.botDifficulty || "mild",
							levelIndex: this.levelIndex,
							players: this._p2pBuildRoster()
						};
						this._p2pBroadcastGuests(rosterMsg);
						this._handleMessage(rosterMsg);
						return true;
					}
					case "room:bots": {
						if (this._p2pStarted) return false;
						if (typeof obj.botCount === "number" || typeof obj.fillBots === "boolean") {
							const nextCnt = this.mode === "deathmatch"
								? (typeof obj.botCount === "number" ? Math.max(0, Math.min(3, Math.floor(obj.botCount))) : (obj.fillBots ? 3 : 0))
								: 0;
							this.botCount = nextCnt;
							this.fillBots = nextCnt > 0;
						}
						if (typeof obj.botDifficulty === "string") {
							this.botDifficulty = sanitizeBotDifficulty(obj.botDifficulty);
						}
						const rosterMsg = {
							type: "room:roster",
							code: this.roomCode,
							mode: this.mode,
							maxPlayers: this.maxPlayers,
							fillBots: !!this.fillBots,
							botCount: this.botCount,
							botDifficulty: this.botDifficulty || "mild",
							levelIndex: this.levelIndex,
							players: this._p2pBuildRoster()
						};
						this._p2pBroadcastGuests(rosterMsg);
						this._handleMessage(rosterMsg);
						return true;
					}
					case "room:level": {
						const lvl = Number(obj.levelIndex);
						if (Number.isInteger(lvl) && lvl >= 1 && lvl <= 5) this.levelIndex = lvl;
						this._p2pBroadcastGuests({ type: "room:level", levelIndex: this.levelIndex });
						const rosterMsg = {
							type: "room:roster",
							code: this.roomCode,
							mode: this.mode,
							maxPlayers: this.maxPlayers,
							fillBots: !!this.fillBots,
							botCount: this.botCount || 0,
							botDifficulty: this.botDifficulty || "mild",
							levelIndex: this.levelIndex,
							players: this._p2pBuildRoster()
						};
						this._p2pBroadcastGuests(rosterMsg);
						this._handleMessage(rosterMsg);
						return true;
					}
					case "room:lobby": {
						this._p2pStarted = false;
						const lobbyMsg = {
							type: "room:lobby",
							code: this.roomCode,
							mode: this.mode,
							maxPlayers: this.maxPlayers,
							fillBots: !!this.fillBots,
							botCount: this.botCount || 0,
							botDifficulty: this.botDifficulty || "mild",
							levelIndex: this.levelIndex,
							players: this._p2pBuildRoster()
						};
						this._p2pBroadcastGuests(lobbyMsg);
						this._handleMessage(lobbyMsg);
						return true;
					}
					case "game:start": {
						this._p2pSeed = obj.seed || (1 + Math.floor(Math.random() * 2147483645));
						this._p2pStarted = true;
						if (typeof obj.botCount === "number") {
							this.botCount = this.mode === "deathmatch" ? Math.max(0, Math.min(3, Math.floor(obj.botCount))) : 0;
							this.fillBots = this.botCount > 0;
						} else if (typeof obj.fillBots === "boolean") {
							this.fillBots = this.mode === "deathmatch" && obj.fillBots;
							this.botCount = this.fillBots ? 3 : 0;
						}
						if (typeof obj.botDifficulty === "string") {
							this.botDifficulty = sanitizeBotDifficulty(obj.botDifficulty);
						}
						const players = this._p2pBuildRoster();
						const humanSlots = players.map((p) => p.slot);
						const botSlots = [];
						if (this.mode === "deathmatch" && this.botCount > 0) {
							const humanSet = new Set(humanSlots);
							for (let s = 0; s < 4 && botSlots.length < this.botCount; s++) {
								if (!humanSet.has(s)) botSlots.push(s);
							}
						}
						const activeSlots = Array.from(new Set([...humanSlots, ...botSlots])).sort((a, b) => a - b);
						this._p2pBroadcastGuests({
							type: "game:start",
							seed: this._p2pSeed,
							levelIndex: this.levelIndex,
							mode: this.mode,
							fillBots: botSlots.length > 0,
							botCount: this.botCount,
							botDifficulty: this.botDifficulty || "mild",
							botSlots,
							playerCount: Math.max(2, activeSlots.length),
							activeSlots,
							players,
							inProgress: false
						});
						return true;
					}
					case "game:state":
						this._p2pBroadcastGuests(obj, true);
						return true;
					case "game:event":
						this._p2pBroadcastGuests(obj, false);
						return true;
					case "room:leave":
						this._p2pBroadcastGuests({ type: "room:closed", reason: "host_disconnected" });
						return true;
					default:
						return false;
				}
			}
			if (this._p2pConn && this._p2pConn.open) {
				const isVolatile = obj.type === "guest:input";
				this._p2pSendConn(this._p2pConn, obj, isVolatile);
				return true;
			}
			return false;
		}
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			try {
				this.ws.send(JSON.stringify(obj));
				return true;
			} catch {
				return false;
			}
		}
		if (this._sse && this._sseOpen && this._sseClientId) {
			const isVolatile = obj.type === "game:state" || obj.type === "guest:input";
			if (isVolatile && this._sseStateInFlight) return true;
			if (isVolatile) this._sseStateInFlight = true;
			const base = getHttpBase(this.hostAddress);
			const cid = this._sseClientId;
			fetch(`${base}/api/relay/send`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ clientId: cid, msg: obj })
			}).then((res) => {
				if (res.status === 410 && this._sseClientId === cid && !this._closedManually) {
					this._handleDisconnect("Connection to online server lost.");
				}
			}).catch(() => {
				// transient network drop handled by SSE onerror if fatal
			}).finally(() => {
				if (isVolatile) this._sseStateInFlight = false;
			});
			return true;
		}
		return false;
	}

	_handleMessage(msg) {
		switch (msg.type) {
			case "pong": {
				if (typeof msg.t === "number") {
					this.rttMs = Math.max(1, Math.round(performance.now() - msg.t));
					this._emitStatus();
				}
				return;
			}
			case "error": {
				// If a server join returned NOT_FOUND (e.g., host is on standalone bloodkeep.html P2P), retry via P2P automatically!
				if (msg.code === "NOT_FOUND" && !this._p2pMode && !this.hostAddress && this._pendingJoinCode) {
					const retryCode = this._pendingJoinCode;
					this._pendingJoinCode = "";
					this._joinPeerRoom(retryCode);
					return;
				}
				this._pendingJoinCode = "";
				this.error = msg.message || "Online error";
				if (!this.roomCode) this.status = "error";
				this._emitStatus();
				return;
			}
			case "room:created": {
				this._pendingFallback = null;
				this.role = "host";
				this.slot = 0;
				this.mode = msg.mode === "deathmatch" ? "deathmatch" : "coop";
				this.maxPlayers = msg.maxPlayers || (this.mode === "deathmatch" ? 4 : 2);
				this.botCount = this.mode === "deathmatch"
					? (typeof msg.botCount === "number" ? Math.max(0, Math.min(3, Math.floor(msg.botCount))) : (msg.fillBots ? 3 : 0))
					: 0;
				this.fillBots = this.botCount > 0;
				if (typeof msg.botDifficulty === "string") this.botDifficulty = sanitizeBotDifficulty(msg.botDifficulty);
				this.roomCode = msg.code || "";
				this.levelIndex = msg.levelIndex || 1;
				this.players = Array.isArray(msg.players) ? msg.players : [{ slot: 0, device: this.device, isHost: true }];
				this._syncPartnerFromRoster();
				this.status = "waiting";
				this.error = "";
				this._emitStatus();
				return;
			}
			case "room:joined": {
				this._pendingFallback = null;
				this._pendingJoinCode = "";
				this.role = "guest";
				this.slot = typeof msg.slot === "number" ? msg.slot : 1;
				this.mode = msg.mode === "deathmatch" ? "deathmatch" : "coop";
				this.maxPlayers = msg.maxPlayers || (this.mode === "deathmatch" ? 4 : 2);
				this.botCount = this.mode === "deathmatch"
					? (typeof msg.botCount === "number" ? Math.max(0, Math.min(3, Math.floor(msg.botCount))) : (msg.fillBots ? 3 : 0))
					: 0;
				this.fillBots = this.botCount > 0;
				if (typeof msg.botDifficulty === "string") this.botDifficulty = sanitizeBotDifficulty(msg.botDifficulty);
				this.roomCode = msg.code || "";
				this.levelIndex = msg.levelIndex || 1;
				this.players = Array.isArray(msg.players) ? msg.players : [
					{ slot: 0, device: msg.hostDevice || "PC", isHost: true },
					{ slot: this.slot, device: this.device, isHost: false }
				];
				this._syncPartnerFromRoster();
				this.status = msg.started ? "playing" : "ready";
				this.error = "";
				this._lastStateSeq = -1;
				this._emitStatus();
				return;
			}
			case "room:roster": {
				if (msg.mode === "coop" || msg.mode === "deathmatch") this.mode = msg.mode;
				if (typeof msg.maxPlayers === "number") this.maxPlayers = msg.maxPlayers;
				if (typeof msg.botCount === "number") {
					this.botCount = this.mode === "deathmatch" ? Math.max(0, Math.min(3, Math.floor(msg.botCount))) : 0;
					this.fillBots = this.botCount > 0;
				} else if (typeof msg.fillBots === "boolean") {
					this.fillBots = this.mode === "deathmatch" && msg.fillBots;
					this.botCount = this.fillBots ? 3 : 0;
				}
				if (typeof msg.botDifficulty === "string") this.botDifficulty = sanitizeBotDifficulty(msg.botDifficulty);
				if (typeof msg.levelIndex === "number") this.levelIndex = msg.levelIndex;
				if (Array.isArray(msg.players)) this.players = msg.players;
				this._syncPartnerFromRoster();
				if (this.status === "waiting" && this.players.length > 1) this.status = "ready";
				else if (this.status === "ready" && this.players.length <= 1 && this.role === "host") this.status = "waiting";
				this.error = "";
				this._emitStatus();
				return;
			}
			case "room:partner_joined": {
				if (Array.isArray(msg.players)) this.players = msg.players;
				this._syncPartnerFromRoster();
				if (this.status === "waiting") this.status = "ready";
				this.error = "";
				this._emitStatus();
				this.onPartnerJoined?.(msg.device || "PC", msg.slot ?? 1);
				return;
			}
			case "room:player_left": {
				if (Array.isArray(msg.players)) this.players = msg.players;
				this._syncPartnerFromRoster();
				if (this.status === "ready" && this.players.length <= 1 && this.role === "host") this.status = "waiting";
				this._emitStatus();
				this.onPlayerLeft?.(msg.slot, this.players);
				if (this.players.length <= 1) this.onPartnerLeft?.();
				return;
			}
			case "room:partner_left": {
				this.players = this.players.filter((p) => p.isHost);
				this._syncPartnerFromRoster();
				if (this.status === "ready") this.status = "waiting";
				this._emitStatus();
				this.onPartnerLeft?.();
				return;
			}
			case "room:level": {
				if (typeof msg.levelIndex === "number") {
					this.levelIndex = msg.levelIndex;
					this._emitStatus();
				}
				return;
			}
			case "room:lobby": {
				if (msg.mode === "coop" || msg.mode === "deathmatch") this.mode = msg.mode;
				if (typeof msg.maxPlayers === "number") this.maxPlayers = msg.maxPlayers;
				if (typeof msg.levelIndex === "number") this.levelIndex = msg.levelIndex;
				if (Array.isArray(msg.players)) this.players = msg.players;
				this._syncPartnerFromRoster();
				this.status = this.players.length > 1 ? "ready" : "waiting";
				this._emitStatus();
				this.onReturnLobby?.({
					mode: this.mode,
					levelIndex: this.levelIndex,
					players: this.players
				});
				return;
			}
			case "room:closed": {
				const prevRole = this.role;
				this._teardownTransport(false);
				this.role = null;
				this.slot = 0;
				this.roomCode = "";
				this.players = [];
				this.partnerConnected = false;
				this.partnerDevice = "";
				this.status = "idle";
				this.error = msg.reason === "host_disconnected" ? "Host disconnected from the session." : "Online session ended.";
				this._emitStatus();
				this.onRoomClosed?.(msg.reason || "closed", prevRole);
				return;
			}
			case "game:start": {
				if (msg.mode === "coop" || msg.mode === "deathmatch") this.mode = msg.mode;
				if (typeof msg.botCount === "number") {
					this.botCount = this.mode === "deathmatch" ? Math.max(0, Math.min(3, Math.floor(msg.botCount))) : 0;
					this.fillBots = this.botCount > 0;
				} else if (typeof msg.fillBots === "boolean") {
					this.fillBots = this.mode === "deathmatch" && msg.fillBots;
					this.botCount = this.fillBots ? 3 : 0;
				}
				if (typeof msg.botDifficulty === "string") this.botDifficulty = sanitizeBotDifficulty(msg.botDifficulty);
				this.levelIndex = msg.levelIndex || this.levelIndex;
				if (Array.isArray(msg.players)) {
					this.players = msg.players;
					this._syncPartnerFromRoster();
				}
				this.status = "playing";
				this._lastStateSeq = -1;
				this._emitStatus();
				this.onGameStart?.({
					seed: msg.seed,
					levelIndex: this.levelIndex,
					mode: this.mode,
					fillBots: !!this.fillBots,
					botCount: this.botCount || 0,
					botDifficulty: this.botDifficulty || "mild",
					botSlots: Array.isArray(msg.botSlots) ? msg.botSlots : [],
					slot: this.slot,
					playerCount: msg.playerCount || Math.max(2, this.players.length),
					activeSlots: Array.isArray(msg.activeSlots) ? msg.activeSlots : this.players.map((p) => p.slot),
					players: this.players,
					inProgress: !!msg.inProgress
				});
				return;
			}
			case "guest:input": {
				if (this.role === "host" && msg.input) {
					const slot = typeof msg.slot === "number" ? msg.slot : 1;
					this.onGuestInput?.(slot, msg.input, msg.seq || 0);
				}
				return;
			}
			case "game:state": {
				if (this.role === "guest" && msg.state) {
					const seq = Number(msg.seq) || 0;
					if (seq >= this._lastStateSeq || this._lastStateSeq - seq > 1000) {
						this._lastStateSeq = seq;
						this.onHostState?.(msg.state);
					}
				}
				return;
			}
			case "game:event": {
				if (this.role === "guest" && msg.kind) {
					this.onHostEvent?.(msg.kind, msg.data);
				}
				return;
			}
			default:
				return;
		}
	}

	hostRoom(levelIndex = 1, mode = "coop", botCountOrFill = 0, botDifficulty = this.botDifficulty) {
		this.levelIndex = levelIndex;
		this.mode = mode === "deathmatch" ? "deathmatch" : "coop";
		this.maxPlayers = this.mode === "deathmatch" ? 4 : 2;
		const cnt = this.mode === "deathmatch"
			? (typeof botCountOrFill === "number" ? Math.max(0, Math.min(3, Math.floor(botCountOrFill))) : (botCountOrFill ? 3 : 0))
			: 0;
		this.botCount = cnt;
		this.fillBots = cnt > 0;
		this.botDifficulty = sanitizeBotDifficulty(botDifficulty);
		this.hostAddress = "";
		if (isFileOrigin() || preferPeerRelay) {
			this._startPeerHost();
			return;
		}
		this.loadHostInfo();
		this._connect(
			() => {
				this._send({
					type: "room:create",
					device: this.device,
					levelIndex: this.levelIndex,
					mode: this.mode,
					fillBots: this.fillBots,
					botCount: this.botCount,
					botDifficulty: this.botDifficulty
				});
			},
			() => this._startPeerHost()
		);
	}

	async loadHostInfo() {
		if (isFileOrigin()) return null;
		try {
			const res = await fetch("/api/host-info", { cache: "no-store" });
			if (!res.ok) return null;
			const data = await res.json();
			this.hostInfo = data;
			this._emitStatus();
			return data;
		} catch {
			return null;
		}
	}

	joinRoom(rawCode, rawAddress = undefined) {
		const code = String(rawCode || "").toUpperCase().replace(ROOM_CODE_CLEAN_RE, "");
		if (code.length < 4 || code.length > 8) {
			this.error = "Enter a valid 6-character room code.";
			this.status = "error";
			this._emitStatus();
			return;
		}
		const wanted = rawAddress === undefined ? "" : String(rawAddress || "");
		const address = normalizeHostAddress(wanted);
		if (wanted.trim() && !address) {
			this.error = "Enter the host address like 192.168.1.5:3000.";
			this.status = "error";
			this._emitStatus();
			return;
		}
		this.hostAddress = address;
		if (address) storeHostAddress(address);

		// When opened as standalone bloodkeep.html (file://) or on a static host without a custom LAN address, join directly via PeerJS P2P
		if (!address && (isFileOrigin() || preferPeerRelay)) {
			this._joinPeerRoom(code);
			return;
		}

		this._pendingJoinCode = address ? "" : code;
		this._connect(
			() => {
				this._send({
					type: "room:join",
					code,
					device: this.device
				});
			},
			address ? null : () => this._joinPeerRoom(code)
		);
	}

	setMode(mode) {
		const next = mode === "deathmatch" ? "deathmatch" : "coop";
		if (this.role === "host") {
			this._send({ type: "room:mode", mode: next });
		} else {
			this.mode = next;
			this.maxPlayers = next === "deathmatch" ? 4 : 2;
			this._emitStatus();
		}
	}

	setFillBots(botCountOrEnabled, botDifficulty = undefined) {
		const cnt = this.mode === "deathmatch"
			? (typeof botCountOrEnabled === "number" ? Math.max(0, Math.min(3, Math.floor(botCountOrEnabled))) : (botCountOrEnabled ? 3 : 0))
			: 0;
		this.botCount = cnt;
		this.fillBots = cnt > 0;
		if (typeof botDifficulty === "string") {
			this.botDifficulty = sanitizeBotDifficulty(botDifficulty);
		}
		if (this.role === "host") {
			this._send({
				type: "room:bots",
				fillBots: this.fillBots,
				botCount: this.botCount,
				botDifficulty: this.botDifficulty
			});
		}
		this._emitStatus();
	}

	setBotDifficulty(difficulty) {
		this.botDifficulty = sanitizeBotDifficulty(difficulty);
		if (this.role === "host") {
			this._send({
				type: "room:bots",
				fillBots: this.fillBots,
				botCount: this.botCount,
				botDifficulty: this.botDifficulty
			});
		}
		this._emitStatus();
	}

	setLevel(levelIndex) {
		this.levelIndex = levelIndex;
		if (this.role === "host") {
			this._send({ type: "room:level", levelIndex });
		}
		this._emitStatus();
	}

	returnToLobby() {
		if (this.role !== "host") return;
		this.status = this.players.length > 1 ? "ready" : "waiting";
		this._send({ type: "room:lobby" });
		this._emitStatus();
	}

	startMatch(seed, levelIndex, mode = this.mode, botCountOrFill = this.botCount, botDifficulty = this.botDifficulty) {
		if (this.role !== "host") return;
		this.mode = mode === "deathmatch" ? "deathmatch" : "coop";
		const cnt = this.mode === "deathmatch"
			? (typeof botCountOrFill === "number" ? Math.max(0, Math.min(3, Math.floor(botCountOrFill))) : (botCountOrFill ? 3 : 0))
			: 0;
		this.botCount = cnt;
		this.fillBots = cnt > 0;
		this.botDifficulty = sanitizeBotDifficulty(botDifficulty);
		this.levelIndex = levelIndex;
		this.status = "playing";
		this._seqOut = 0;
		this._send({
			type: "game:start",
			seed,
			levelIndex,
			mode: this.mode,
			fillBots: this.fillBots,
			botCount: this.botCount,
			botDifficulty: this.botDifficulty
		});
		this._emitStatus();
	}

	sendGuestInput(input) {
		if (this.role !== "guest") return;
		this._send({
			type: "guest:input",
			seq: ++this._seqOut,
			input
		});
	}

	sendHostState(state) {
		if (this.role !== "host" || !this.partnerConnected) return;
		this._send({
			type: "game:state",
			seq: ++this._seqOut,
			state
		});
	}

	sendHostEvent(kind, data = null) {
		if (this.role !== "host" || !this.partnerConnected) return;
		this._send({
			type: "game:event",
			kind,
			data
		});
	}

	leaveRoom() {
		this._closedManually = true;
		this._pendingFallback = null;
		this._pendingJoinCode = "";
		if (this._isConnected()) {
			this._send({ type: "room:leave" });
		}
		this._teardownTransport(true);
		this.role = null;
		this.slot = 0;
		this.roomCode = "";
		this.players = [];
		this.partnerConnected = false;
		this.partnerDevice = "";
		this.status = "idle";
		this.error = "";
		this.rttMs = 0;
		this._emitStatus();
	}

	dispose() {
		this.leaveRoom();
	}
};

export { OnlineCoop, buildInviteUrl, readJoinCodeFromUrl, clearJoinCodeFromUrl };
