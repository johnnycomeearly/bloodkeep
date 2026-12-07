// Assembles electron/icon.ico from Chromium-rendered transparent icon frames
// (.playwright-cli/icon-frames.json + .playwright-cli/icon-256.png) and validates with resedit.
import fs from "node:fs";
import { createRequire } from "node:module";
import { encodeIco } from "./icoEncoder.mjs";

const require = createRequire(import.meta.url);
const ResEdit = require("resedit");

const framesJson = JSON.parse(fs.readFileSync(".playwright-cli/icon-frames.json", "utf8"));
const png256 = new Uint8Array(fs.readFileSync(".playwright-cli/icon-256.png"));

const icoEntries = [
	...[...framesJson]
		.sort((a, b) => a.size - b.size)
		.map((f) => ({
			width: f.size,
			height: f.size,
			rgba: new Uint8Array(Buffer.from(f.rgbaBase64, "base64")),
		})),
	{ width: 256, height: 256, png: png256 },
];

const icoBuf = encodeIco(icoEntries);
fs.writeFileSync("electron/icon.ico", icoBuf);

const parsed = ResEdit.Data.IconFile.from(icoBuf);
console.log(
	"Wrote electron/icon.ico:",
	icoBuf.length,
	"bytes,",
	parsed.icons.length,
	"icons:",
	parsed.icons.map((ic) => `${ic.width}x${ic.height} (${ic.bitCount}bpp)`).join(", ")
);
