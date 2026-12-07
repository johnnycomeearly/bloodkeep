// Builds the game into ONE double-clickable HTML file, or into dist/ for web serving.
//   node build.mjs            -> bloodkeep.html (the full-looking game)
//   node build.mjs --greybox  -> also bloodkeep-greybox.html (test-only: enemies as plain hitbox boxes)
//   node build.mjs --dist     -> dist/index.html + dist/app.js + dist/styles.css
import { build } from "esbuild";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function loadLoadingHtml() {
  const { LOADING_HTML } = await import(
    "data:text/javascript," + encodeURIComponent(fs.readFileSync("src/components/LoadingScreen.js", "utf8"))
  );
  return LOADING_HTML;
}

function buildCss(outFile) {
  execSync(`npx tailwindcss -i src/styles.css -o ${outFile} --minify`, { stdio: "ignore" });
  return fs.readFileSync(outFile, "utf8");
}

function createConfigPlugin(greyboxOverride, shadows = true, extra = false) {
  return {
    name: "config-override",
    setup(b) {
      b.onLoad({ filter: /src[\\/]config\.js$/ }, () => ({
        contents: fs.readFileSync("src/config.js", "utf8")
          .replace(/export const GREYBOX_MODE = (true|false);/, `export const GREYBOX_MODE = ${greyboxOverride};`)
          .replace(/export const REALTIME_SHADOWS = (true|false);/, `export const REALTIME_SHADOWS = ${shadows};`)
          .replace(/export const SHADOW_EXTRA = (true|false);/, `export const SHADOW_EXTRA = ${extra};`),
        loader: "js",
      }));
    },
  };
}

export async function buildDist(outDir = "dist") {
  fs.mkdirSync(outDir, { recursive: true });
  const cssPath = path.join(outDir, "styles.css");
  buildCss(cssPath);
  const LOADING_HTML = await loadLoadingHtml();

  await build({
    entryPoints: ["src/main.js"],
    bundle: true,
    outfile: path.join(outDir, "app.js"),
    format: "iife",
    minify: true,
    plugins: [createConfigPlugin(false, true, false)],
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "error",
  });

  const iconPngSrc = path.join("electron", "icon.png");
  const iconIcoSrc = path.join("electron", "icon.ico");
  if (fs.existsSync(iconPngSrc)) fs.copyFileSync(iconPngSrc, path.join(outDir, "icon.png"));
  if (fs.existsSync(iconIcoSrc)) fs.copyFileSync(iconIcoSrc, path.join(outDir, "favicon.ico"));

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Satan's Angel</title><meta name="description" content="Satan's Angel — a dark gothic first-person shooter built with Three.js."><meta property="og:title" content="Satan's Angel"><meta property="og:description" content="Satan's Angel — a dark gothic first-person shooter built with Three.js."><link rel="icon" type="image/png" href="/icon.png"><link rel="icon" type="image/x-icon" href="/favicon.ico"><link rel="stylesheet" href="/styles.css"><style>html,body,#root{margin:0;height:100%;background:#000;overflow:hidden}</style></head><body>${LOADING_HTML}<div id="root"></div><script src="/app.js" defer></script></body></html>`;
  fs.writeFileSync(path.join(outDir, "index.html"), html);
  console.log("built dist/ successfully");
}

export async function buildStandaloneHtml(outName = "bloodkeep.html", greyboxOverride = false, shadows = true, extra = false) {
  const LOADING_HTML = await loadLoadingHtml();
  const BOOT = `(function(){var d=0;function go(){if(d)return;d=1;var c=document.getElementById("bk-code");var s=document.createElement("script");s.src=URL.createObjectURL(new Blob([c.textContent],{type:"text/javascript"}));c.remove();document.body.appendChild(s);}requestAnimationFrame(function(){setTimeout(go,30)});setTimeout(go,400);})();`;
  const tmpCss = `.tmp-app-${process.pid}-${Date.now()}.css`;
  try {
    const css = buildCss(tmpCss);
    const r = await build({
      entryPoints: ["src/main.js"],
      bundle: true,
      write: false,
      format: "iife",
      minify: true,
      plugins: [createConfigPlugin(greyboxOverride, shadows, extra)],
      define: { "process.env.NODE_ENV": '"production"' },
      logLevel: "error",
    });
    const js = r.outputFiles[0].text.replace(/<\/script/g, "<\\/script");
    const iconPngSrc = path.join("electron", "icon.png");
    const faviconTag = fs.existsSync(iconPngSrc)
      ? `<link rel="icon" type="image/png" href="data:image/png;base64,${fs.readFileSync(iconPngSrc).toString("base64")}">`
      : "";
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Satan's Angel</title><meta name="description" content="Satan's Angel — a dark gothic first-person shooter built with Three.js."><meta property="og:title" content="Satan's Angel"><meta property="og:description" content="Satan's Angel — a dark gothic first-person shooter built with Three.js.">${faviconTag}<style>${css}</style><style>html,body,#root{margin:0;height:100%;background:#000;overflow:hidden}</style></head><body>${LOADING_HTML}<div id="root"></div><script id="bk-code" type="text/plain">${js}</script><script>${BOOT}</script></body></html>`;
    fs.writeFileSync(outName, html);
    console.log("wrote", outName, (html.length / 1048576).toFixed(2) + " MB");
    return outName;
  } finally {
    fs.rmSync(tmpCss, { force: true });
  }
}

async function runCli() {
  if (process.argv.includes("--dist")) {
    await buildDist("dist");
    return;
  }

  const greybox = process.argv.includes("--greybox");
  await buildDist("dist");
  await buildStandaloneHtml("bloodkeep.html", false);
  if (greybox) await buildStandaloneHtml("bloodkeep-greybox.html", true);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await runCli();
}
