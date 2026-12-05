import { isMobileDevice } from "../game/settings.js";
import { hostAddressToWsUrl, normalizeHostAddress } from "./hostAddress.js";

var ROOM_CODE_CLEAN_RE = /[^A-Z2-9]/g;
var HOST_ADDRESS_KEY = "bloodkeep.hostAddress";
var preferHttpRelay = false;

function isDesktopApp() {
	try {
		return /Electron|BloodkeepDesktop/i.test(navigator.userAgent || "");
	} catch {
		return false;
	}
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

var OnlineCoop = class {
	constructor() {
		this.ws = null;
		this._sse = null;
		this._sseClientId = "";
		this._sseOpen = false;
		this._sseStateInFlight = false;
		this._wsConnectTimer = 0;
		this.role = null; // null | "host" | "guest"
		this.slot = 0; // 0 = host, 1..3 = guests
		this.mode = "coop"; // "coop" | "deathmatch"
		this.maxPlayers = 2;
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
		return {
			role: this.role,
			slot: this.slot,
			mode: this.mode,
			maxPlayers: this.maxPlayers,
			players: this.players.map((p) => ({ ...p })),
			status: this.status,
			roomCode: this.roomCode,
			levelIndex: this.levelIndex,
			device: this.device,
			partnerConnected: this.partnerConnected,
			partnerDevice: this.partnerDevice,
			error: this.error,
			rttMs: this.rttMs,
			inviteUrl: this.roomCode
				? (this.hostInfo?.urls?.[0]
					? `${this.hostInfo.urls[0]}/?join=${encodeURIComponent(this.roomCode)}`
					: buildInviteUrl(this.roomCode))
				: "",
			isDesktop: this.isDesktop,
			hostAddress: this.hostAddress,
			hostInfo: this.hostInfo
		};
	}

	_emitStatus() {
		this.onStatusChange?.(this.getSnapshot());
	}

	_isConnected() {
		return (this.ws && this.ws.readyState === WebSocket.OPEN) || (this._sse && this._sseOpen && !!this._sseClientId);
	}

	_teardownTransport(notifyServer = false) {
		if (this._wsConnectTimer) {
			window.clearTimeout(this._wsConnectTimer);
			this._wsConnectTimer = 0;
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
	}

	_handleDisconnect(message = "Connection to online server lost.") {
		this._teardownTransport(false);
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

	_connect(onOpen) {
		this._closedManually = false;
		this.error = "";
		if (window.location.protocol === "file:" && !this.hostAddress) {
			this.status = "error";
			this.error = "Open the game via the Bloodkeep server (or enter a Host Address) to play Online.";
			this._emitStatus();
			return;
		}
		if (this._isConnected()) {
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

		this._wsConnectTimer = window.setTimeout(fallbackToHttp, 2500);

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
			this._handleDisconnect("Could not reach the online server.");
			return;
		}
		const base = getHttpBase(this.hostAddress);
		let es;
		try {
			es = new EventSource(`${base}/api/relay/stream`);
		} catch {
			this._handleDisconnect("Could not reach the online server.");
			return;
		}
		this._sse = es;
		this._sseOpen = false;
		this._sseClientId = "";

		const connectTimeout = window.setTimeout(() => {
			if (this._sse === es && !this._sseOpen) {
				this._handleDisconnect("Could not reach the online server.");
			}
		}, 6000);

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
			this._handleDisconnect(this._sseOpen ? "Connection to online server lost." : "Could not reach the online server.");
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
				this.error = msg.message || "Online error";
				if (!this.roomCode) this.status = "error";
				this._emitStatus();
				return;
			}
			case "room:created": {
				this.role = "host";
				this.slot = 0;
				this.mode = msg.mode === "deathmatch" ? "deathmatch" : "coop";
				this.maxPlayers = msg.maxPlayers || (this.mode === "deathmatch" ? 4 : 2);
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
				this.role = "guest";
				this.slot = typeof msg.slot === "number" ? msg.slot : 1;
				this.mode = msg.mode === "deathmatch" ? "deathmatch" : "coop";
				this.maxPlayers = msg.maxPlayers || (this.mode === "deathmatch" ? 4 : 2);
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

	hostRoom(levelIndex = 1, mode = "coop") {
		this.levelIndex = levelIndex;
		this.mode = mode === "deathmatch" ? "deathmatch" : "coop";
		this.maxPlayers = this.mode === "deathmatch" ? 4 : 2;
		this.hostAddress = "";
		this.loadHostInfo();
		this._connect(() => {
			this._send({
				type: "room:create",
				device: this.device,
				levelIndex: this.levelIndex,
				mode: this.mode
			});
		});
	}

	async loadHostInfo() {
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
		const isFile = typeof window !== "undefined" && window.location.protocol === "file:";
		const wanted = rawAddress === undefined ? ((this.isDesktop || isFile) ? this.hostAddress : "") : String(rawAddress || "");
		const address = normalizeHostAddress(wanted);
		if (wanted.trim() && !address) {
			this.error = "Enter the host address like 192.168.1.5:3000.";
			this.status = "error";
			this._emitStatus();
			return;
		}
		if ((this.isDesktop || isFile) && !address) {
			this.error = "Enter the host's address shown in their game, like 192.168.1.5:3000.";
			this.status = "error";
			this._emitStatus();
			return;
		}
		this.hostAddress = address;
		if (address) storeHostAddress(address);
		this._connect(() => {
			this._send({
				type: "room:join",
				code,
				device: this.device
			});
		});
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

	startMatch(seed, levelIndex, mode = this.mode) {
		if (this.role !== "host") return;
		this.mode = mode === "deathmatch" ? "deathmatch" : "coop";
		this.levelIndex = levelIndex;
		this.status = "playing";
		this._seqOut = 0;
		this._send({
			type: "game:start",
			seed,
			levelIndex,
			mode: this.mode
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
