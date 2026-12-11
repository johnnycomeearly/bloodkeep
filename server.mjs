import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const DIST_DIR = process.env.BLOODKEEP_DIST ? path.resolve(process.env.BLOODKEEP_DIST) : path.resolve("dist");
const SRC_DIR = process.env.BLOODKEEP_SRC ? path.resolve(process.env.BLOODKEEP_SRC) : path.resolve("src");
const DESKTOP = process.env.BLOODKEEP_DESKTOP === "1";

const MAX_ROOMS = 200;
const ROOM_IDLE_TTL_MS = 10 * 60 * 1000;
const MAX_WS_PAYLOAD = 65536;
const MAX_MSGS_PER_SEC = 260;
const MAX_HOST_MSGS_PER_SEC = 1200;
const CLIENT_TIMEOUT_MS = 60 * 1000;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_RE = /^[A-Z2-9]{4,8}$/;
const ALLOWED_DEVICES = new Set(["PC", "Mobile"]);
const ALLOWED_MODES = new Set(["coop", "deathmatch"]);
const ALLOWED_EVENT_KINDS = new Set([
  "weapon:fire",
  "weapon:pump",
  "sword:swing",
  "sword:hit",
  "sword:block",
  "harpoon:fire",
  "harpoon:hook",
  "harpoon:wall",
  "harpoon:deflect",
  "harpoon:fling",
  "pellet:wall",
  "enemy:alert",
  "enemy:attack",
  "enemy:pain",
  "enemy:wound",
  "enemy:sever",
  "enemy:armorBreak",
  "enemy:wingLost",
  "enemy:die",
  "enemy:gib",
  "enemy:splat",
  "enemy:crash",
  "enemy:charge",
  "enemy:wingFlap",
  "player:hurt",
  "player:hitconfirm",
  "player:ignite",
  "player:scream",
  "player:sever",
  "player:eliminated",
  "player:respawn",
  "player:die",
  "player:wingFlap",
  "dm:gameover",
  "pickup:take",
  "blood:splat",
  "blood:wallsplat",
  "blood:footprint",
  "crate:smash",
  "lava:burn",
  "acid:sizzle",
  "projectile:impact",
  "shockwave:spawn",
  "hud:message",
  "level:enter",
  "level:complete",
  "game:won",
  "world:slowmo",
  "exec:start",
  "exec:hit",
  "exec:end",
  "cutscene:start",
  "cutscene:fire",
  "cutscene:end",
  "enemy:roar",
  "stalactite:crack",
  "stalactite:shatter",
  "prop:grab",
  "prop:throw",
  "player:land",
]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

function latestMtimeMs(dir) {
  let max = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      max = Math.max(max, latestMtimeMs(full));
    } else {
      const mtime = fs.statSync(full).mtimeMs;
      if (mtime > max) max = mtime;
    }
  }
  return max;
}

function needsBuild() {
  const indexFile = path.join(DIST_DIR, "index.html");
  const appFile = path.join(DIST_DIR, "app.js");
  const cssFile = path.join(DIST_DIR, "styles.css");
  if (!fs.existsSync(indexFile) || !fs.existsSync(appFile) || !fs.existsSync(cssFile)) {
    return true;
  }
  if (!fs.existsSync(SRC_DIR)) return false;
  const distMtime = Math.min(
    fs.statSync(indexFile).mtimeMs,
    fs.statSync(appFile).mtimeMs,
    fs.statSync(cssFile).mtimeMs
  );
  return latestMtimeMs(SRC_DIR) > distMtime;
}

const cache = new Map();
let lastFreshCheckMs = 0;

function loadCache() {
  cache.clear();
  for (const name of ["index.html", "app.js", "styles.css"]) {
    const filePath = path.join(DIST_DIR, name);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath);
    const gzip = zlib.gzipSync(raw, { level: 6 });
    const ext = path.extname(name);
    cache.set("/" + name, {
      raw,
      gzip,
      contentType: MIME_TYPES[ext] || "application/octet-stream",
    });
  }
}

let buildPromise = (async () => {
  if (needsBuild()) {
    console.log("Building Bloodkeep bundle...");
    const { buildDist } = await import("./build.mjs");
    await buildDist(DIST_DIR);
  }
  loadCache();
  lastFreshCheckMs = Date.now();
})();

function ensureFreshBuild() {
  if (DESKTOP || !fs.existsSync(SRC_DIR)) return buildPromise;
  const now = Date.now();
  if (now - lastFreshCheckMs < 1500) return buildPromise;
  lastFreshCheckMs = now;
  const prev = buildPromise;
  buildPromise = prev.then(async () => {
    if (needsBuild()) {
      console.log("Source changed, rebuilding Bloodkeep bundle...");
      const { buildDist } = await import("./build.mjs");
      await buildDist(DIST_DIR);
      loadCache();
    } else if (cache.size === 0) {
      loadCache();
    }
  });
  return buildPromise;
}

const STANDALONE_HTML = path.resolve("bloodkeep.html");
let standalonePromise = Promise.resolve();
let standaloneBuiltAtMs = 0;

function ensureFreshStandaloneHtml() {
  const prev = standalonePromise;
  standalonePromise = prev.then(async () => {
    const srcMtime = fs.existsSync(SRC_DIR) ? latestMtimeMs(SRC_DIR) : 0;
    const exists = fs.existsSync(STANDALONE_HTML);
    const htmlMtime = exists ? fs.statSync(STANDALONE_HTML).mtimeMs : 0;
    if (!exists || htmlMtime < srcMtime || standaloneBuiltAtMs < srcMtime) {
      const { buildStandaloneHtml } = await import("./build.mjs");
      await buildStandaloneHtml(STANDALONE_HTML, false);
      standaloneBuiltAtMs = Date.now();
    }
  });
  return standalonePromise;
}

function lanUrls(port) {
  const found = [];
  try {
    const ifaces = os.networkInterfaces();
    for (const [name, list] of Object.entries(ifaces)) {
      const lower = name.toLowerCase();
      let score = 0;
      if (/wi-?fi|wlan|ethernet|eth\d|en\d/.test(lower)) score += 2;
      if (/vethernet|virtual|vmware|virtualbox|hyper-v|tailscale|zerotier|docker|wsl|loopback/.test(lower)) score -= 3;
      for (const net of list || []) {
        if (net.family !== "IPv4" || net.internal) continue;
        found.push({
          score: score + (net.address.startsWith("192.168.") ? 1 : 0),
          url: `http://${net.address}:${port}`,
        });
      }
    }
  } catch {
    // ignore
  }
  found.sort((a, b) => b.score - a.score);
  return found.map((entry) => entry.url);
}

function readJsonBody(req, maxBytes = MAX_WS_PAYLOAD + 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("BAD_JSON"));
      }
    });
    req.on("error", reject);
  });
}

// ============================================================================
// Online Co-op & 4-Player Deathmatch Relay Server (WebSocket /ws + HTTP SSE/POST)
// ============================================================================

const rooms = new Map(); // code -> { code, mode, maxPlayers, host, hostDevice, guests: Map<slot, {client, device}>, levelIndex, seed, started, lastActivity }
const sseClients = new Map(); // clientId -> client adapter

function createClientMeta() {
  return {
    roomCode: null,
    role: null,
    slot: 0,
    device: "PC",
    msgCount: 0,
    windowStart: Date.now(),
  };
}

function sendJson(client, payload) {
  if (!client || !client.isOpen()) return;
  try {
    client.sendRaw(JSON.stringify(payload));
  } catch {
    // ignore send error on closing client
  }
}

function generateRoomCode() {
  for (let attempt = 0; attempt < 32; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return null;
}

function sanitizeDevice(val) {
  return typeof val === "string" && ALLOWED_DEVICES.has(val) ? val : "PC";
}

function sanitizeMode(val) {
  return typeof val === "string" && ALLOWED_MODES.has(val) ? val : "coop";
}

function sanitizeBotDifficulty(val) {
  if (typeof val !== "string") return "mild";
  const norm = val.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (norm === "easy" || norm === "mild" || norm === "extra_angry") return norm;
  return "mild";
}

function sanitizeLevel(val) {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1 || n > 5) return 1;
  return n;
}

function sanitizeSeed(val) {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) {
    return 1 + crypto.randomInt(2147483646);
  }
  return n;
}

function clampFinite(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function buildRoster(room) {
  const list = [{ slot: 0, device: room.hostDevice, isHost: true }];
  const slots = Array.from(room.guests.keys()).sort((a, b) => a - b);
  for (const slot of slots) {
    const g = room.guests.get(slot);
    if (g && g.client && g.client.isOpen()) {
      list.push({ slot, device: g.device, isHost: false });
    }
  }
  return list;
}

function broadcastGuests(room, payload) {
  for (const g of room.guests.values()) {
    if (g && g.client && g.client.isOpen()) {
      sendJson(g.client, payload);
    }
  }
}

function broadcastRoom(room, payload) {
  if (room.host && room.host.isOpen()) {
    sendJson(room.host, payload);
  }
  broadcastGuests(room, payload);
}

function findOpenSlot(room) {
  for (let slot = 1; slot < room.maxPlayers; slot++) {
    const existing = room.guests.get(slot);
    if (!existing || !existing.client || !existing.client.isOpen()) {
      return slot;
    }
  }
  return -1;
}

function detachClient(client, notify = true) {
  const meta = client?._coop;
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  const oldSlot = meta.slot;
  meta.roomCode = null;
  meta.role = null;
  meta.slot = 0;
  if (!room) return;
  if (room.host === client) {
    if (notify) {
      for (const g of room.guests.values()) {
        if (g && g.client) {
          sendJson(g.client, { type: "room:closed", reason: "host_disconnected" });
          if (g.client._coop) {
            g.client._coop.roomCode = null;
            g.client._coop.role = null;
            g.client._coop.slot = 0;
          }
        }
      }
    }
    room.guests.clear();
    rooms.delete(room.code);
  } else if (oldSlot > 0 && room.guests.get(oldSlot)?.client === client) {
    room.guests.delete(oldSlot);
    room.lastActivity = Date.now();
    if (notify) {
      const players = buildRoster(room);
      broadcastRoom(room, {
        type: "room:player_left",
        slot: oldSlot,
        players,
      });
      if (room.guests.size === 0 && room.host) {
        sendJson(room.host, { type: "room:partner_left" });
      }
    }
  }
}

function handleClientMessage(client, rawOrObj) {
  const now = Date.now();
  client.isAlive = true;
  client.lastSeen = now;

  const meta = client._coop;
  if (now - meta.windowStart >= 1000) {
    meta.windowStart = now;
    meta.msgCount = 0;
  }
  meta.msgCount++;
  const msgLimit = meta.role === "host" ? MAX_HOST_MSGS_PER_SEC : MAX_MSGS_PER_SEC;
  if (meta.msgCount > msgLimit) {
    sendJson(client, { type: "error", code: "RATE_LIMIT", message: "Too many messages" });
    client.close(1008, "Rate limit exceeded");
    return;
  }

  let msg = rawOrObj;
  if (typeof rawOrObj === "string" || Buffer.isBuffer(rawOrObj) || ArrayBuffer.isView(rawOrObj)) {
    try {
      const str = typeof rawOrObj === "string" ? rawOrObj : Buffer.from(rawOrObj).toString("utf8");
      if (str.length > MAX_WS_PAYLOAD) return;
      msg = JSON.parse(str);
    } catch {
      sendJson(client, { type: "error", code: "BAD_JSON", message: "Invalid message format" });
      return;
    }
  }

  if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

  switch (msg.type) {
    case "ping": {
      sendJson(client, {
        type: "pong",
        t: clampFinite(msg.t, 0, 1e15, now),
      });
      return;
    }

    case "room:create": {
      detachClient(client, true);
      if (rooms.size >= MAX_ROOMS) {
        sendJson(client, { type: "error", code: "SERVER_FULL", message: "Maximum rooms reached. Try again soon." });
        return;
      }
      const code = generateRoomCode();
      if (!code) {
        sendJson(client, { type: "error", code: "CODE_ERR", message: "Could not allocate room code." });
        return;
      }
      const device = sanitizeDevice(msg.device);
      const levelIndex = sanitizeLevel(msg.levelIndex);
      const mode = sanitizeMode(msg.mode);
      const maxPlayers = mode === "deathmatch" ? 4 : 2;
      const botCount = mode === "deathmatch"
        ? (typeof msg.botCount === "number" && Number.isFinite(msg.botCount) ? Math.max(0, Math.min(3, Math.floor(msg.botCount))) : (msg.fillBots ? 3 : 0))
        : 0;
      const fillBots = botCount > 0;
      const botDifficulty = sanitizeBotDifficulty(msg.botDifficulty);
      const room = {
        code,
        mode,
        maxPlayers,
        fillBots,
        botCount,
        botDifficulty,
        host: client,
        hostDevice: device,
        guests: new Map(),
        levelIndex,
        seed: null,
        started: false,
        lastActivity: now,
      };
      rooms.set(code, room);
      meta.roomCode = code;
      meta.role = "host";
      meta.slot = 0;
      meta.device = device;
      sendJson(client, {
        type: "room:created",
        code,
        slot: 0,
        mode,
        maxPlayers,
        fillBots,
        botCount,
        botDifficulty,
        levelIndex,
        device,
        players: buildRoster(room),
      });
      return;
    }

    case "room:mode": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.host !== client) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only the host can change game mode." });
        return;
      }
      if (room.started) {
        sendJson(client, { type: "error", code: "IN_PROGRESS", message: "Return to lobby before changing mode." });
        return;
      }
      const nextMode = sanitizeMode(msg.mode);
      const nextMax = nextMode === "deathmatch" ? 4 : 2;
      if (room.guests.size >= nextMax) {
        sendJson(client, { type: "error", code: "TOO_MANY_PLAYERS", message: "Too many players in lobby for 2P Co-op." });
        return;
      }
      room.mode = nextMode;
      room.maxPlayers = nextMax;
      if (nextMode !== "deathmatch") {
        room.fillBots = false;
        room.botCount = 0;
      }
      room.lastActivity = now;
      broadcastRoom(room, {
        type: "room:roster",
        code: room.code,
        mode: room.mode,
        maxPlayers: room.maxPlayers,
        fillBots: !!room.fillBots,
        botCount: room.botCount || 0,
        botDifficulty: room.botDifficulty || "mild",
        levelIndex: room.levelIndex,
        players: buildRoster(room),
      });
      return;
    }

    case "room:bots": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.host !== client) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only the host can change bot settings." });
        return;
      }
      if (room.started) return;
      if (typeof msg.botCount === "number" || typeof msg.fillBots === "boolean") {
        const nextCnt = room.mode === "deathmatch"
          ? (typeof msg.botCount === "number" && Number.isFinite(msg.botCount) ? Math.max(0, Math.min(3, Math.floor(msg.botCount))) : (msg.fillBots ? 3 : 0))
          : 0;
        room.botCount = nextCnt;
        room.fillBots = nextCnt > 0;
      }
      if (typeof msg.botDifficulty === "string") {
        room.botDifficulty = sanitizeBotDifficulty(msg.botDifficulty);
      }
      room.lastActivity = now;
      broadcastRoom(room, {
        type: "room:roster",
        code: room.code,
        mode: room.mode,
        maxPlayers: room.maxPlayers,
        fillBots: !!room.fillBots,
        botCount: room.botCount,
        botDifficulty: room.botDifficulty || "mild",
        levelIndex: room.levelIndex,
        players: buildRoster(room),
      });
      return;
    }

    case "room:join": {
      const rawCode = typeof msg.code === "string" ? msg.code.trim().toUpperCase() : "";
      if (!ROOM_CODE_RE.test(rawCode)) {
        sendJson(client, { type: "error", code: "INVALID_CODE", message: "Enter a valid 6-character room code." });
        return;
      }
      const room = rooms.get(rawCode);
      if (!room || !room.host || !room.host.isOpen()) {
        sendJson(client, { type: "error", code: "NOT_FOUND", message: "Room not found or host left." });
        return;
      }
      if (room.host === client) {
        sendJson(client, { type: "error", code: "SELF_JOIN", message: "You are already hosting this room." });
        return;
      }
      if (room.mode === "deathmatch" && room.started) {
        sendJson(client, { type: "error", code: "IN_PROGRESS", message: "Deathmatch round already in progress." });
        return;
      }
      for (const [s, g] of room.guests) {
        if (!g || !g.client || !g.client.isOpen()) room.guests.delete(s);
      }
      const slot = findOpenSlot(room);
      if (slot < 1) {
        sendJson(client, { type: "error", code: "ROOM_FULL", message: `This room already has ${room.maxPlayers} players.` });
        return;
      }
      detachClient(client, true);
      const device = sanitizeDevice(msg.device);
      room.guests.set(slot, { client, device });
      room.lastActivity = now;
      meta.roomCode = rawCode;
      meta.role = "guest";
      meta.slot = slot;
      meta.device = device;
      const players = buildRoster(room);
      sendJson(client, {
        type: "room:joined",
        code: rawCode,
        slot,
        mode: room.mode,
        maxPlayers: room.maxPlayers,
        fillBots: !!room.fillBots,
        botCount: room.botCount || 0,
        botDifficulty: room.botDifficulty || "mild",
        levelIndex: room.levelIndex,
        hostDevice: room.hostDevice,
        started: room.started,
        players,
      });
      broadcastRoom(room, {
        type: "room:roster",
        code: rawCode,
        mode: room.mode,
        maxPlayers: room.maxPlayers,
        fillBots: !!room.fillBots,
        botCount: room.botCount || 0,
        botDifficulty: room.botDifficulty || "mild",
        levelIndex: room.levelIndex,
        players,
      });
      sendJson(room.host, {
        type: "room:partner_joined",
        slot,
        device,
        players,
      });
      if (room.mode === "coop" && room.started && room.seed) {
        sendJson(client, {
          type: "game:start",
          seed: room.seed,
          levelIndex: room.levelIndex,
          mode: room.mode,
          playerCount: Math.max(2, players.length),
          activeSlots: players.map((p) => p.slot),
          players,
          inProgress: true,
        });
      }
      return;
    }

    case "room:leave": {
      detachClient(client, true);
      return;
    }

    case "room:level": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.host !== client) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only the host can select the level." });
        return;
      }
      room.levelIndex = sanitizeLevel(msg.levelIndex);
      room.lastActivity = now;
      broadcastGuests(room, { type: "room:level", levelIndex: room.levelIndex });
      broadcastRoom(room, {
        type: "room:roster",
        code: room.code,
        mode: room.mode,
        maxPlayers: room.maxPlayers,
        fillBots: !!room.fillBots,
        botCount: room.botCount || 0,
        botDifficulty: room.botDifficulty || "mild",
        levelIndex: room.levelIndex,
        players: buildRoster(room),
      });
      return;
    }

    case "room:lobby": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.host !== client) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only the host can return to the lobby." });
        return;
      }
      room.started = false;
      room.lastActivity = now;
      broadcastRoom(room, {
        type: "room:lobby",
        code: room.code,
        mode: room.mode,
        maxPlayers: room.maxPlayers,
        fillBots: !!room.fillBots,
        botCount: room.botCount || 0,
        botDifficulty: room.botDifficulty || "mild",
        levelIndex: room.levelIndex,
        players: buildRoster(room),
      });
      return;
    }

    case "game:start": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.host !== client) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only the host can start the match." });
        return;
      }
      if (msg.mode) {
        const m = sanitizeMode(msg.mode);
        if (m === "deathmatch" || room.guests.size <= 1) {
          room.mode = m;
          room.maxPlayers = m === "deathmatch" ? 4 : 2;
        }
      }
      if (typeof msg.botCount === "number" && Number.isFinite(msg.botCount)) {
        room.botCount = room.mode === "deathmatch" ? Math.max(0, Math.min(3, Math.floor(msg.botCount))) : 0;
        room.fillBots = room.botCount > 0;
      } else if (typeof msg.fillBots === "boolean") {
        room.fillBots = room.mode === "deathmatch" && msg.fillBots;
        room.botCount = room.fillBots ? 3 : 0;
      }
      if (typeof msg.botDifficulty === "string") {
        room.botDifficulty = sanitizeBotDifficulty(msg.botDifficulty);
      }
      room.seed = sanitizeSeed(msg.seed);
      room.levelIndex = sanitizeLevel(msg.levelIndex ?? room.levelIndex);
      room.started = true;
      room.lastActivity = now;
      const players = buildRoster(room);
      const humanSlots = players.map((p) => p.slot);
      const botSlots = [];
      const wantedBots = room.mode === "deathmatch" ? (room.botCount || (room.fillBots ? 3 : 0)) : 0;
      if (wantedBots > 0) {
        const humanSet = new Set(humanSlots);
        for (let s = 0; s < 4 && botSlots.length < wantedBots; s++) {
          if (!humanSet.has(s)) botSlots.push(s);
        }
      }
      const activeSlots = Array.from(new Set([...humanSlots, ...botSlots])).sort((a, b) => a - b);
      broadcastGuests(room, {
        type: "game:start",
        seed: room.seed,
        levelIndex: room.levelIndex,
        mode: room.mode,
        fillBots: botSlots.length > 0,
        botCount: wantedBots,
        botDifficulty: room.botDifficulty || "mild",
        botSlots,
        playerCount: Math.max(2, activeSlots.length),
        activeSlots,
        players,
        inProgress: false,
      });
      return;
    }

    case "guest:input": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || meta.slot < 1 || room.guests.get(meta.slot)?.client !== client || !room.host) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only a joined player can send guest input." });
        return;
      }
      room.lastActivity = now;
      const inp = msg.input;
      if (!inp || typeof inp !== "object") return;
      sendJson(room.host, {
        type: "guest:input",
        slot: meta.slot,
        seq: clampFinite(msg.seq, 0, 1e9, 0),
        input: {
          moveX: clampFinite(inp.moveX, -1, 1, 0),
          moveZ: clampFinite(inp.moveZ, -1, 1, 0),
          yaw: clampFinite(inp.yaw, -1e5, 1e5, 0),
          pitch: clampFinite(inp.pitch, -1.5, 1.5, 0),
          fly: !!inp.fly,
          fire: !!inp.fire,
          harpoon: !!inp.harpoon,
          harpoonPad: !!inp.harpoonPad,
          slowMo: !!inp.slowMo,
          sword: !!inp.sword,
          execute: !!inp.execute,
          disengage: !!inp.disengage,
        },
      });
      return;
    }

    case "game:state": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.host !== client) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only the host can broadcast game state." });
        return;
      }
      room.lastActivity = now;
      if (room.guests.size > 0 && msg.state && typeof msg.state === "object") {
        broadcastGuests(room, {
          type: "game:state",
          seq: clampFinite(msg.seq, 0, 1e9, 0),
          state: msg.state,
        });
      }
      return;
    }

    case "game:event": {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.host !== client) {
        sendJson(client, { type: "error", code: "UNAUTHORIZED", message: "Only the host can broadcast game events." });
        return;
      }
      room.lastActivity = now;
      if (typeof msg.kind !== "string" || !ALLOWED_EVENT_KINDS.has(msg.kind)) return;
      if (room.guests.size > 0) {
        broadcastGuests(room, {
          type: "game:event",
          kind: msg.kind,
          data: msg.data && typeof msg.data === "object" ? msg.data : null,
        });
      }
      return;
    }

    default:
      return;
  }
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const server = http.createServer(async (req, res) => {
  const reqPath = (req.url || "/").split("?")[0];

  if (req.method === "OPTIONS" && (reqPath === "/api/host-info" || reqPath.startsWith("/api/relay/"))) {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  if (reqPath === "/api/host-info") {
    const addr = server.address();
    const port = addr && typeof addr === "object" ? addr.port : PORT;
    res.writeHead(200, {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify({
      port,
      desktop: DESKTOP,
      local: `http://127.0.0.1:${port}`,
      urls: lanUrls(port),
    }));
    return;
  }

  // HTTP SSE + POST multiplayer relay fallback (used automatically when proxies block WebSockets)
  if (reqPath === "/api/relay/stream" && req.method === "GET") {
    const clientId = crypto.randomBytes(12).toString("hex");
    let closed = false;
    res.writeHead(200, {
      ...CORS_HEADERS,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders?.();
    const client = {
      id: clientId,
      isAlive: true,
      lastSeen: Date.now(),
      _coop: createClientMeta(),
      isOpen() {
        return !closed && !res.writableEnded && !res.destroyed;
      },
      sendRaw(str) {
        if (!this.isOpen()) return;
        res.write(`data: ${str}\n\n`);
      },
      close() {
        if (closed) return;
        closed = true;
        sseClients.delete(clientId);
        try {
          res.end();
        } catch {
          // ignore
        }
      },
    };
    sseClients.set(clientId, client);
    sendJson(client, { type: "relay:ready", clientId });

    const cleanup = () => {
      if (closed) return;
      closed = true;
      sseClients.delete(clientId);
      detachClient(client, true);
    };
    req.on("close", cleanup);
    res.on("close", cleanup);
    res.on("error", cleanup);
    return;
  }

  if (reqPath === "/api/relay/send" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const clientId = typeof body?.clientId === "string" ? body.clientId : "";
      const client = sseClients.get(clientId);
      if (!client || !client.isOpen()) {
        res.writeHead(410, { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ ok: false, error: "Session closed" }));
        return;
      }
      if (body && body.msg && typeof body.msg === "object") {
        handleClientMessage(client, body.msg);
      }
      res.writeHead(200, { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end('{"ok":true}');
    } catch (err) {
      const status = err?.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
      res.writeHead(status, { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: false, error: err?.message || "Bad request" }));
    }
    return;
  }

  if (reqPath === "/api/relay/close" && req.method === "POST") {
    try {
      const body = await readJsonBody(req, 4096);
      const clientId = typeof body?.clientId === "string" ? body.clientId : "";
      const client = sseClients.get(clientId);
      if (client) {
        detachClient(client, true);
        client.close();
      }
    } catch {
      // ignore
    }
    res.writeHead(200, { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end('{"ok":true}');
    return;
  }

  if (reqPath === "/bloodkeep.html" && req.method === "GET") {
    try {
      await ensureFreshStandaloneHtml();
      const stat = fs.statSync(STANDALONE_HTML);
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": 'attachment; filename="bloodkeep.html"',
        "Content-Length": stat.size,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      });
      fs.createReadStream(STANDALONE_HTML).pipe(res);
    } catch (err) {
      console.error("Standalone HTML build failed:", err);
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Standalone HTML build failed: " + (err?.message || String(err)));
    }
    return;
  }

  if (reqPath === "/api/exe-info" && req.method === "GET") {
    const exePath = path.resolve("release/Satans-Angel.exe");
    const available = fs.existsSync(exePath);
    const size = available ? fs.statSync(exePath).size : 0;
    res.writeHead(200, {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify({
      available,
      filename: "Satans-Angel.exe",
      size,
      chunkSize: 8 * 1024 * 1024,
    }));
    return;
  }

  if (reqPath === "/api/exe-chunk" && req.method === "GET") {
    const exePath = path.resolve("release/Satans-Angel.exe");
    if (!fs.existsSync(exePath)) {
      res.writeHead(404, { ...CORS_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("Windows exe build not found.");
      return;
    }
    const stat = fs.statSync(exePath);
    const urlObj = new URL(req.url || "/api/exe-chunk", "http://localhost");
    const offset = Math.max(0, Math.floor(Number(urlObj.searchParams.get("offset")) || 0));
    const reqLen = Math.floor(Number(urlObj.searchParams.get("length")) || 8 * 1024 * 1024);
    const maxChunk = 16 * 1024 * 1024;
    if (offset >= stat.size) {
      res.writeHead(416, { ...CORS_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("Offset past end of file.");
      return;
    }
    const length = Math.max(1, Math.min(maxChunk, reqLen, stat.size - offset));
    const end = offset + length - 1;
    res.writeHead(200, {
      ...CORS_HEADERS,
      "Content-Type": "application/octet-stream",
      "Content-Length": length,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    });
    fs.createReadStream(exePath, { start: offset, end }).pipe(res);
    return;
  }

  if ((reqPath === "/Satans-Angel.exe" || reqPath === "/download/exe") && (req.method === "GET" || req.method === "HEAD")) {
    const exePath = path.resolve("release/Satans-Angel.exe");
    if (!fs.existsSync(exePath)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Windows exe build not found. Run npm run build:exe first.");
      return;
    }
    const stat = fs.statSync(exePath);
    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [rawStart, rawEnd] = rangeHeader.replace("bytes=", "").split("-");
      const start = rawStart ? parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Math.min(stat.size - 1, parseInt(rawEnd, 10)) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        "Content-Type": "application/vnd.microsoft.portable-executable",
        "Content-Disposition": 'attachment; filename="Satans-Angel.exe"',
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Content-Length": end - start + 1,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      });
      if (req.method === "HEAD") res.end();
      else fs.createReadStream(exePath, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, {
      "Content-Type": "application/vnd.microsoft.portable-executable",
      "Content-Disposition": 'attachment; filename="Satans-Angel.exe"',
      "Accept-Ranges": "bytes",
      "Content-Length": stat.size,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    });
    if (req.method === "HEAD") {
      res.end();
    } else {
      fs.createReadStream(exePath).pipe(res);
    }
    return;
  }

  try {
    if (reqPath === "/" || reqPath === "/index.html" || reqPath === "/app.js" || reqPath === "/styles.css") {
      await ensureFreshBuild();
    } else {
      await buildPromise;
    }
  } catch (err) {
    console.error("Build failed:", err);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Build failed: " + (err?.message || String(err)));
    return;
  }

  const lookupPath = reqPath === "/" ? "/index.html" : reqPath;
  let asset = cache.get(lookupPath);

  if (!asset) {
    const safePath = path.normalize(lookupPath).replace(/^(\.\.[/\\])+/, "");
    const candidate = path.resolve(DIST_DIR, safePath.replace(/^[/\\]+/, ""));
    if (
      candidate.startsWith(DIST_DIR + path.sep) &&
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile()
    ) {
      const ext = path.extname(candidate);
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(candidate).pipe(res);
      return;
    }
    asset = cache.get("/index.html");
  }

  if (!asset) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const acceptEncoding = req.headers["accept-encoding"] || "";
  if (acceptEncoding.includes("gzip")) {
    res.writeHead(200, {
      "Content-Type": asset.contentType,
      "Content-Encoding": "gzip",
      "Content-Length": asset.gzip.length,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    });
    res.end(asset.gzip);
  } else {
    res.writeHead(200, {
      "Content-Type": asset.contentType,
      "Content-Length": asset.raw.length,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    });
    res.end(asset.raw);
  }
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_WS_PAYLOAD,
});

server.on("upgrade", (req, socket, head) => {
  const pathname = (req.url || "/").split("?")[0];
  if (pathname !== "/ws" && pathname !== "/ws/") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws) => {
  const client = {
    isAlive: true,
    lastSeen: Date.now(),
    _coop: createClientMeta(),
    isOpen() {
      return ws.readyState === WebSocket.OPEN;
    },
    sendRaw(str) {
      if (ws.readyState === WebSocket.OPEN) ws.send(str);
    },
    close(code, reason) {
      try {
        ws.close(code, reason);
      } catch {
        // ignore
      }
    },
  };
  ws._client = client;

  ws.on("pong", () => {
    client.isAlive = true;
    client.lastSeen = Date.now();
  });

  ws.on("message", (raw) => {
    handleClientMessage(client, raw);
  });

  ws.on("close", () => {
    detachClient(client, true);
  });

  ws.on("error", () => {
    detachClient(client, true);
  });
});

// Heartbeat, SSE keepalive & idle room cleanup
const heartbeatTimer = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    const client = ws._client;
    if (!client) continue;
    if (!client.isAlive && now - client.lastSeen > CLIENT_TIMEOUT_MS) {
      detachClient(client, true);
      ws.terminate();
      continue;
    }
    client.isAlive = false;
    try {
      ws.ping();
    } catch {
      // ignore
    }
  }
  for (const [clientId, client] of sseClients) {
    if (!client.isOpen() || now - client.lastSeen > CLIENT_TIMEOUT_MS) {
      detachClient(client, true);
      client.close();
      sseClients.delete(clientId);
      continue;
    }
    try {
      client.sendRaw('{"type":"keepalive"}');
    } catch {
      detachClient(client, true);
      client.close();
      sseClients.delete(clientId);
    }
  }
  for (const [code, room] of rooms) {
    if (
      !room.host ||
      !room.host.isOpen() ||
      now - room.lastActivity > ROOM_IDLE_TTL_MS
    ) {
      broadcastGuests(room, { type: "room:closed", reason: "room_expired" });
      room.guests.clear();
      rooms.delete(code);
    }
  }
}, 15000);

server.on("close", () => {
  clearInterval(heartbeatTimer);
});

let boundPort = 0;

function listenOn(port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off("listening", onListening);
      if (err && err.code === "EADDRINUSE" && port < PORT + 20) {
        resolve(listenOn(port + 1));
      } else {
        reject(err);
      }
    };
    const onListening = () => {
      server.off("error", onError);
      const addr = server.address();
      boundPort = addr && typeof addr === "object" ? addr.port : port;
      resolve(boundPort);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    try {
      server.listen(port, HOST);
    } catch (err) {
      onError(err);
    }
  });
}

export const ready = listenOn(PORT).then((port) => {
  console.log(`Bloodkeep server running at http://${HOST}:${port}`);
  for (const url of lanUrls(port)) console.log(`Friends can join at ${url}`);
  return port;
});

export function getServerPort() {
  return boundPort;
}

export function stopServer() {
  return new Promise((resolve) => {
    try {
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      for (const client of sseClients.values()) client.close();
      sseClients.clear();
    } catch {
      // ignore
    }
    server.close(() => resolve());
  });
}

if (!DESKTOP) {
  ready.catch((err) => {
    console.error("Failed to start Bloodkeep server:", err?.message || err);
    process.exit(1);
  });
}
