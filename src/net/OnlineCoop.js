import { isMobileDevice } from "../game/settings.js";

var ROOM_CODE_CLEAN_RE = /[^A-Z2-9]/g;

function getWsUrl() {
	const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
	return `${proto}//${window.location.host}/ws`;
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
		this.role = null; // null | "host" | "guest"
		this.status = "idle"; // idle | connecting | waiting | ready | playing | error
		this.roomCode = "";
		this.levelIndex = 1;
		this.device = isMobileDevice() ? "Mobile" : "PC";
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
		this.onRoomClosed = null;
	}

	getSnapshot() {
		return {
			role: this.role,
			status: this.status,
			roomCode: this.roomCode,
			levelIndex: this.levelIndex,
			device: this.device,
			partnerConnected: this.partnerConnected,
			partnerDevice: this.partnerDevice,
			error: this.error,
			rttMs: this.rttMs,
			inviteUrl: this.roomCode ? buildInviteUrl(this.roomCode) : ""
		};
	}

	_emitStatus() {
		this.onStatusChange?.(this.getSnapshot());
	}

	_connect(onOpen) {
		this._closedManually = false;
		this.error = "";
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			onOpen();
			return;
		}
		if (this.ws) {
			try {
				this.ws.onclose = null;
				this.ws.onerror = null;
				this.ws.onmessage = null;
				this.ws.close();
			} catch {}
			this.ws = null;
		}
		this.status = "connecting";
		this._pendingAction = onOpen;
		this._emitStatus();

		let ws;
		try {
			ws = new WebSocket(getWsUrl());
		} catch {
			this.status = "error";
			this.error = "Unable to connect to co-op server.";
			this._emitStatus();
			return;
		}
		this.ws = ws;

		ws.onopen = () => {
			if (this.ws !== ws) return;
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
			if (this.status === "connecting") {
				this.status = "error";
				this.error = "Could not reach the co-op server.";
				this._emitStatus();
			}
		};

		ws.onclose = () => {
			if (this.ws !== ws) return;
			this._stopPing();
			this.ws = null;
			if (this._closedManually) return;
			const wasInRoom = !!this.roomCode;
			const prevRole = this.role;
			this.role = null;
			this.roomCode = "";
			this.partnerConnected = false;
			this.partnerDevice = "";
			this.status = "error";
			this.error = "Connection to co-op server lost.";
			this._emitStatus();
			if (wasInRoom) this.onRoomClosed?.("connection_lost", prevRole);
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
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
		try {
			this.ws.send(JSON.stringify(obj));
			return true;
		} catch {
			return false;
		}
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
				this.error = msg.message || "Co-op error";
				if (!this.roomCode) this.status = "error";
				this._emitStatus();
				return;
			}
			case "room:created": {
				this.role = "host";
				this.roomCode = msg.code || "";
				this.levelIndex = msg.levelIndex || 1;
				this.partnerConnected = false;
				this.partnerDevice = "";
				this.status = "waiting";
				this.error = "";
				this._emitStatus();
				return;
			}
			case "room:joined": {
				this.role = "guest";
				this.roomCode = msg.code || "";
				this.levelIndex = msg.levelIndex || 1;
				this.partnerConnected = true;
				this.partnerDevice = msg.hostDevice || "PC";
				this.status = msg.started ? "playing" : "ready";
				this.error = "";
				this._lastStateSeq = -1;
				this._emitStatus();
				return;
			}
			case "room:partner_joined": {
				this.partnerConnected = true;
				this.partnerDevice = msg.device || "PC";
				if (this.status === "waiting") this.status = "ready";
				this.error = "";
				this._emitStatus();
				this.onPartnerJoined?.(this.partnerDevice);
				return;
			}
			case "room:partner_left": {
				this.partnerConnected = false;
				this.partnerDevice = "";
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
			case "room:closed": {
				const prevRole = this.role;
				this.role = null;
				this.roomCode = "";
				this.partnerConnected = false;
				this.partnerDevice = "";
				this.status = "idle";
				this.error = msg.reason === "host_disconnected" ? "Host disconnected from the session." : "Co-op session ended.";
				this._emitStatus();
				this.onRoomClosed?.(msg.reason || "closed", prevRole);
				return;
			}
			case "game:start": {
				this.levelIndex = msg.levelIndex || this.levelIndex;
				this.status = "playing";
				this._lastStateSeq = -1;
				this._emitStatus();
				this.onGameStart?.({
					seed: msg.seed,
					levelIndex: this.levelIndex,
					inProgress: !!msg.inProgress
				});
				return;
			}
			case "guest:input": {
				if (this.role === "host" && msg.input) {
					this.onGuestInput?.(msg.input, msg.seq || 0);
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

	hostRoom(levelIndex = 1) {
		this.levelIndex = levelIndex;
		this._connect(() => {
			this._send({
				type: "room:create",
				device: this.device,
				levelIndex: this.levelIndex
			});
		});
	}

	joinRoom(rawCode) {
		const code = String(rawCode || "").toUpperCase().replace(ROOM_CODE_CLEAN_RE, "");
		if (code.length < 4 || code.length > 8) {
			this.error = "Enter a valid 6-character room code.";
			this.status = "error";
			this._emitStatus();
			return;
		}
		this._connect(() => {
			this._send({
				type: "room:join",
				code,
				device: this.device
			});
		});
	}

	setLevel(levelIndex) {
		this.levelIndex = levelIndex;
		if (this.role === "host") {
			this._send({ type: "room:level", levelIndex });
		}
		this._emitStatus();
	}

	startMatch(seed, levelIndex) {
		if (this.role !== "host") return;
		this.levelIndex = levelIndex;
		this.status = "playing";
		this._seqOut = 0;
		this._send({
			type: "game:start",
			seed,
			levelIndex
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
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			this._send({ type: "room:leave" });
		}
		this._stopPing();
		if (this.ws) {
			try {
				this.ws.onclose = null;
				this.ws.close();
			} catch {}
			this.ws = null;
		}
		this.role = null;
		this.roomCode = "";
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
