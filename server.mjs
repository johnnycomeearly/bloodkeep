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
  "player:die",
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
  "exec:hit",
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
})();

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

const server = http.createServer(async (req, res) => {
  try {
    await buildPromise;
  } catch (err) {
    console.error("Build failed:", err);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Build failed: " + (err?.message || String(err)));
    return;
  }

  const reqPath = (req.url || "/").split("?")[0];

  if (reqPath === "/api/host-info") {
    const addr = server.address();
    const port = addr && typeof addr === "object" ? addr.port : PORT;
    res.writeHead(200, {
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

  const lookupPath = reqPath === "/" ? "/index.html" : reqPath;
  let asset = cache.get(lookupPath);

  if (!asset) {
    // Serve other static files from dist/ if present, otherwise fallback to index.html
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
      "Cache-Control": "no-cache",
    });
    res.end(asset.gzip);
  } else {
    res.writeHead(200, {
      "Content-Type": asset.contentType,
      "Content-Length": asset.raw.length,
      "Cache-Control": "no-cache",
    });
    res.end(asset.raw);
  }
});

// ============================================================================
// Online Co-op & 4-Player Deathmatch WebSocket Room Relay Server (/ws)
// ============================================================================

const rooms = new Map(); // code -> { code, mode, maxPlayers, host, hostDevice, guests: Map<slot, {ws, device}>, levelIndex, seed, started, lastActivity }

function sendJson(ws, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore send error on closing socket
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
    if (g && g.ws && g.ws.readyState === WebSocket.OPEN) {
      list.push({ slot, device: g.device, isHost: false });
    }
  }
  return list;
}

function broadcastGuests(room, payload) {
  for (const g of room.guests.values()) {
    if (g && g.ws && g.ws.readyState === WebSocket.OPEN) {
      sendJson(g.ws, payload);
    }
  }
}

function broadcastRoom(room, payload) {
  if (room.host && room.host.readyState === WebSocket.OPEN) {
    sendJson(room.host, payload);
  }
  broadcastGuests(room, payload);
}

function findOpenSlot(room) {
  for (let slot = 1; slot < room.maxPlayers; slot++) {
    const existing = room.guests.get(slot);
    if (!existing || !existing.ws || existing.ws.readyState !== WebSocket.OPEN) {
      return slot;
    }
  }
  return -1;
}

function detachClient(ws, notify = true) {
  const meta = ws._coop;
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  const oldSlot = meta.slot;
  meta.roomCode = null;
  meta.role = null;
  meta.slot = 0;
  if (!room) return;
  if (room.host === ws) {
    if (notify) {
      for (const g of room.guests.values()) {
        if (g && g.ws) {
          sendJson(g.ws, { type: "room:closed", reason: "host_disconnected" });
          if (g.ws._coop) {
            g.ws._coop.roomCode = null;
            g.ws._coop.role = null;
            g.ws._coop.slot = 0;
          }
        }
      }
    }
    room.guests.clear();
    rooms.delete(room.code);
  } else if (oldSlot > 0 && room.guests.get(oldSlot)?.ws === ws) {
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

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_WS_PAYLOAD,
});

server.on("upgrade", (req, socket, head) => {
  const pathname = (req.url || "/").split("?")[0];
  if (pathname !== "/ws") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws._coop = {
    roomCode: null,
    role: null,
    slot: 0,
    device: "PC",
    msgCount: 0,
    windowStart: Date.now(),
  };

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    const now = Date.now();
    const meta = ws._coop;
    if (now - meta.windowStart >= 1000) {
      meta.windowStart = now;
      meta.msgCount = 0;
    }
    meta.msgCount++;
    const msgLimit = meta.role === "host" ? MAX_HOST_MSGS_PER_SEC : MAX_MSGS_PER_SEC;
    if (meta.msgCount > msgLimit) {
      sendJson(ws, { type: "error", code: "RATE_LIMIT", message: "Too many messages" });
      ws.close(1008, "Rate limit exceeded");
      return;
    }

    let msg;
    try {
      const str = typeof raw === "string" ? raw : raw.toString("utf8");
      if (str.length > MAX_WS_PAYLOAD) return;
      msg = JSON.parse(str);
    } catch {
      sendJson(ws, { type: "error", code: "BAD_JSON", message: "Invalid message format" });
      return;
    }

    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

    switch (msg.type) {
      case "ping": {
        sendJson(ws, {
          type: "pong",
          t: clampFinite(msg.t, 0, 1e15, now),
        });
        return;
      }

      case "room:create": {
        detachClient(ws, true);
        if (rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: "error", code: "SERVER_FULL", message: "Maximum rooms reached. Try again soon." });
          return;
        }
        const code = generateRoomCode();
        if (!code) {
          sendJson(ws, { type: "error", code: "CODE_ERR", message: "Could not allocate room code." });
          return;
        }
        const device = sanitizeDevice(msg.device);
        const levelIndex = sanitizeLevel(msg.levelIndex);
        const mode = sanitizeMode(msg.mode);
        const maxPlayers = mode === "deathmatch" ? 4 : 2;
        const room = {
          code,
          mode,
          maxPlayers,
          host: ws,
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
        sendJson(ws, {
          type: "room:created",
          code,
          slot: 0,
          mode,
          maxPlayers,
          levelIndex,
          device,
          players: buildRoster(room),
        });
        return;
      }

      case "room:mode": {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.host !== ws) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the host can change game mode." });
          return;
        }
        if (room.started) {
          sendJson(ws, { type: "error", code: "IN_PROGRESS", message: "Return to lobby before changing mode." });
          return;
        }
        const nextMode = sanitizeMode(msg.mode);
        const nextMax = nextMode === "deathmatch" ? 4 : 2;
        if (room.guests.size >= nextMax) {
          sendJson(ws, { type: "error", code: "TOO_MANY_PLAYERS", message: "Too many players in lobby for 2P Co-op." });
          return;
        }
        room.mode = nextMode;
        room.maxPlayers = nextMax;
        room.lastActivity = now;
        broadcastRoom(room, {
          type: "room:roster",
          code: room.code,
          mode: room.mode,
          maxPlayers: room.maxPlayers,
          levelIndex: room.levelIndex,
          players: buildRoster(room),
        });
        return;
      }

      case "room:join": {
        const rawCode = typeof msg.code === "string" ? msg.code.trim().toUpperCase() : "";
        if (!ROOM_CODE_RE.test(rawCode)) {
          sendJson(ws, { type: "error", code: "INVALID_CODE", message: "Enter a valid 6-character room code." });
          return;
        }
        const room = rooms.get(rawCode);
        if (!room || !room.host || room.host.readyState !== WebSocket.OPEN) {
          sendJson(ws, { type: "error", code: "NOT_FOUND", message: "Room not found or host left." });
          return;
        }
        if (room.host === ws) {
          sendJson(ws, { type: "error", code: "SELF_JOIN", message: "You are already hosting this room." });
          return;
        }
        if (room.mode === "deathmatch" && room.started) {
          sendJson(ws, { type: "error", code: "IN_PROGRESS", message: "Deathmatch round already in progress." });
          return;
        }
        // Clean any closed guest sockets before slot lookup
        for (const [s, g] of room.guests) {
          if (!g || !g.ws || g.ws.readyState !== WebSocket.OPEN) room.guests.delete(s);
        }
        const slot = findOpenSlot(room);
        if (slot < 1) {
          sendJson(ws, { type: "error", code: "ROOM_FULL", message: `This room already has ${room.maxPlayers} players.` });
          return;
        }
        detachClient(ws, true);
        const device = sanitizeDevice(msg.device);
        room.guests.set(slot, { ws, device });
        room.lastActivity = now;
        meta.roomCode = rawCode;
        meta.role = "guest";
        meta.slot = slot;
        meta.device = device;
        const players = buildRoster(room);
        sendJson(ws, {
          type: "room:joined",
          code: rawCode,
          slot,
          mode: room.mode,
          maxPlayers: room.maxPlayers,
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
          sendJson(ws, {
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
        detachClient(ws, true);
        return;
      }

      case "room:level": {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.host !== ws) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the host can select the level." });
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
          levelIndex: room.levelIndex,
          players: buildRoster(room),
        });
        return;
      }

      case "room:lobby": {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.host !== ws) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the host can return to the lobby." });
          return;
        }
        room.started = false;
        room.lastActivity = now;
        broadcastRoom(room, {
          type: "room:lobby",
          code: room.code,
          mode: room.mode,
          maxPlayers: room.maxPlayers,
          levelIndex: room.levelIndex,
          players: buildRoster(room),
        });
        return;
      }

      case "game:start": {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.host !== ws) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the host can start the match." });
          return;
        }
        if (msg.mode) {
          const m = sanitizeMode(msg.mode);
          if (m === "deathmatch" || room.guests.size <= 1) {
            room.mode = m;
            room.maxPlayers = m === "deathmatch" ? 4 : 2;
          }
        }
        room.seed = sanitizeSeed(msg.seed);
        room.levelIndex = sanitizeLevel(msg.levelIndex ?? room.levelIndex);
        room.started = true;
        room.lastActivity = now;
        const players = buildRoster(room);
        const activeSlots = players.map((p) => p.slot);
        broadcastGuests(room, {
          type: "game:start",
          seed: room.seed,
          levelIndex: room.levelIndex,
          mode: room.mode,
          playerCount: Math.max(2, players.length),
          activeSlots,
          players,
          inProgress: false,
        });
        return;
      }

      case "guest:input": {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || meta.slot < 1 || room.guests.get(meta.slot)?.ws !== ws || !room.host) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only a joined player can send guest input." });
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
        if (!room || room.host !== ws) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the host can broadcast game state." });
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
        if (!room || room.host !== ws) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the host can broadcast game events." });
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
  });

  ws.on("close", () => {
    detachClient(ws, true);
  });

  ws.on("error", () => {
    detachClient(ws, true);
  });
});

// Heartbeat & idle room cleanup
const heartbeatTimer = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      detachClient(ws, true);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch {
      // ignore
    }
  }
  for (const [code, room] of rooms) {
    if (
      !room.host ||
      room.host.readyState !== WebSocket.OPEN ||
      now - room.lastActivity > ROOM_IDLE_TTL_MS
    ) {
      broadcastGuests(room, { type: "room:closed", reason: "room_expired" });
      room.guests.clear();
      rooms.delete(code);
    }
  }
}, 25000);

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
