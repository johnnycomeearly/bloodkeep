import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { buildDist } from "./build.mjs";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const DIST_DIR = path.resolve("dist");
const SRC_DIR = path.resolve("src");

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
    const candidate = path.join(DIST_DIR, safePath);
    if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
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

server.listen(PORT, HOST, () => {
  console.log(`Bloodkeep server running at http://${HOST}:${PORT}`);
});
