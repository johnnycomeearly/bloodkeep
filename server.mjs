import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { buildDist } from "./build.mjs";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const DIST_DIR = path.resolve("dist");
const SRC_DIR = path.resolve("src");

const MAX_ROOMS = 200;
const ROOM_IDLE_TTL_MS = 10 * 60 * 1000;
const MAX_WS_PAYLOAD = 65536;
const MAX_MSGS_PER_SEC = 140;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_RE = /^[A-Z2-9]{4,8}$/;
const ALLOWED_DEVICES = new Set(["PC", "Mobile"]);
const ALLOWED_EVENT_KINDS = new Set([
  "weapon:fire",
  "weapon:pump",
  "sword:swing",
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
  "player:die",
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
    await buildDist(DIST_DIR);
  }
  loadCache();
})();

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
// Online Co-op WebSocket Room & Host-Authoritative Relay Server (/ws)
// ============================================================================

const rooms = new Map(); // code -> { code, host, hostDevice, guest, guestDevice, levelIndex, seed, started, lastActivity }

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

function detachClient(ws, notify = true) {
  const meta = ws._coop;
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  meta.role = null;
  if (!room) return;
  if (room.host === ws) {
    if (notify && room.guest) {
      sendJson(room.guest, { type: "room:closed", reason: "host_disconnected" });
      if (room.guest._coop) {
        room.guest._coop.roomCode = null;
        room.guest._coop.role = null;
      }
    }
    rooms.delete(room.code);
  } else if (room.guest === ws) {
    room.guest = null;
    room.guestDevice = null;
    room.lastActivity = Date.now();
    if (notify && room.host) {
      sendJson(room.host, { type: "room:partner_left" });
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
    if (meta.msgCount > MAX_MSGS_PER_SEC) {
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
        const room = {
          code,
          host: ws,
          hostDevice: device,
          guest: null,
          guestDevice: null,
          levelIndex,
          seed: null,
          started: false,
          lastActivity: now,
        };
        rooms.set(code, room);
        meta.roomCode = code;
        meta.role = "host";
        meta.device = device;
        sendJson(ws, {
          type: "room:created",
          code,
          levelIndex,
          device,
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
        if (room.guest && room.guest !== ws && room.guest.readyState === WebSocket.OPEN) {
          sendJson(ws, { type: "error", code: "ROOM_FULL", message: "This co-op room already has 2 players." });
          return;
        }
        detachClient(ws, true);
        const device = sanitizeDevice(msg.device);
        room.guest = ws;
        room.guestDevice = device;
        room.lastActivity = now;
        meta.roomCode = rawCode;
        meta.role = "guest";
        meta.device = device;
        sendJson(ws, {
          type: "room:joined",
          code: rawCode,
          levelIndex: room.levelIndex,
          hostDevice: room.hostDevice,
          started: room.started,
        });
        sendJson(room.host, {
          type: "room:partner_joined",
          device,
        });
        if (room.started && room.seed) {
          sendJson(ws, {
            type: "game:start",
            seed: room.seed,
            levelIndex: room.levelIndex,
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
        if (room.guest) {
          sendJson(room.guest, { type: "room:level", levelIndex: room.levelIndex });
        }
        return;
      }

      case "game:start": {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.host !== ws) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the host can start the match." });
          return;
        }
        room.seed = sanitizeSeed(msg.seed);
        room.levelIndex = sanitizeLevel(msg.levelIndex ?? room.levelIndex);
        room.started = true;
        room.lastActivity = now;
        if (room.guest) {
          sendJson(room.guest, {
            type: "game:start",
            seed: room.seed,
            levelIndex: room.levelIndex,
            inProgress: false,
          });
        }
        return;
      }

      case "guest:input": {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.guest !== ws || !room.host) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "Only the joined partner can send guest input." });
          return;
        }
        room.lastActivity = now;
        const inp = msg.input;
        if (!inp || typeof inp !== "object") return;
        sendJson(room.host, {
          type: "guest:input",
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
        if (room.guest && msg.state && typeof msg.state === "object") {
          sendJson(room.guest, {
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
        if (room.guest) {
          sendJson(room.guest, {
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
      if (room.guest && room.guest.readyState === WebSocket.OPEN) {
        sendJson(room.guest, { type: "room:closed", reason: "room_expired" });
      }
      rooms.delete(code);
    }
  }
}, 25000);

server.on("close", () => {
  clearInterval(heartbeatTimer);
});

server.listen(PORT, HOST, () => {
  console.log(`Bloodkeep server running at http://${HOST}:${PORT}`);
});
