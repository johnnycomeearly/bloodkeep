// Builds the game into ONE double-clickable HTML file.
//   node build.mjs            -> bloodkeep.html + bloodkeep-textured.html (the full-looking game)
//                                + bloodkeep-shadows.html (TEST: the same game with real-time shadows)
//                                + bloodkeep-shadows-more.html (TEST: shadows from many more objects + the player)
//   node build.mjs --greybox  -> also bloodkeep-greybox.html (test-only: enemies as plain hitbox boxes)
import { build } from "esbuild";
import { execSync } from "node:child_process";
import fs from "node:fs";

const greybox = process.argv.includes("--greybox");
// the loading screen's HTML (same as src/components/LoadingScreen.js uses), shown before the game's code has even started
const { LOADING_HTML } = await import("data:text/javascript," + encodeURIComponent(fs.readFileSync("src/components/LoadingScreen.js", "utf8")));
// The game's code goes in a plain-text block and is started a moment later, so the browser draws the loading
// screen first instead of showing a blank page while it reads 12 MB of code.
const BOOT = `(function(){var d=0;function go(){if(d)return;d=1;var c=document.getElementById("bk-code");var s=document.createElement("script");s.src=URL.createObjectURL(new Blob([c.textContent],{type:"text/javascript"}));c.remove();document.body.appendChild(s);}requestAnimationFrame(function(){setTimeout(go,30)});setTimeout(go,400);})();`;
execSync("npx tailwindcss -i src/styles.css -o .tmp-app.css --minify", { stdio: "ignore" });
const css = fs.readFileSync(".tmp-app.css", "utf8");

async function make(outName, greyboxOverride, shadows = false, extra = false) {
  const plugins = [];
  plugins.push({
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
  });
  const r = await build({
    entryPoints: ["src/main.js"],
    bundle: true,
    write: false,
    format: "iife",
    minify: true,
    plugins,
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "error",
  });
  const js = r.outputFiles[0].text.replace(/<\/script/g, "<\\/script");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Bloodkeep</title><style>${css}</style><style>html,body,#root{margin:0;height:100%;background:#000;overflow:hidden}</style></head><body>${LOADING_HTML}<div id="root"></div><script id="bk-code" type="text/plain">${js}</script><script>${BOOT}</script></body></html>`;
  fs.writeFileSync(outName, html);
  console.log("wrote", outName, (html.length / 1048576).toFixed(2) + " MB");
}

await make("bloodkeep.html", false);
await make("bloodkeep-textured.html", false);
await make("bloodkeep-shadows.html", false, true); // TEST: same game with real-time shadows
await make("bloodkeep-shadows-more.html", false, true, true); // TEST: real-time shadows + many more things casting them
if (greybox) await make("bloodkeep-greybox.html", true);
fs.rmSync(".tmp-app.css", { force: true });
