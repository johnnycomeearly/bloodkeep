import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { encodeBmpDib, encodeIco } from "./icoEncoder.mjs";
import { buildIconSvg } from "./buildIconSvg.mjs";

const require = createRequire(import.meta.url);
const ResEdit = require("resedit");

test("encodeBmpDib writes valid 32-bit BGRA BITMAPINFOHEADER and AND mask", () => {
	const rgba = new Uint8Array([
		255, 0, 0, 255,   0, 255, 0, 0,
		0, 0, 255, 128,   10, 20, 30, 255,
	]);
	const dib = encodeBmpDib(2, 2, rgba);
	assert.equal(dib.readUInt32LE(0), 40);  // header size
	assert.equal(dib.readInt32LE(4), 2);    // width
	assert.equal(dib.readInt32LE(8), 4);    // 2 * height
	assert.equal(dib.readUInt16LE(14), 32); // 32 bpp
	// Bottom row in DIB corresponds to srcY=1 (pixels [0,0,255,128] and [10,20,30,255]) in BGRA order
	assert.deepEqual([...dib.subarray(40, 44)], [255, 0, 0, 128]);
	assert.deepEqual([...dib.subarray(44, 48)], [30, 20, 10, 255]);
	// Top row in DIB (row 1) corresponds to srcY=0 (second pixel alpha=0 -> AND mask bit 1 set)
	const andBase = 40 + 16;
	assert.equal(dib[andBase], 0);        // srcY=1 both opaque
	assert.equal(dib[andBase + 4], 0x40); // srcY=0 x=1 transparent -> bit 6 (0x80 >> 1)
});

test("encodeIco output parses cleanly in resedit Data.IconFile", () => {
	const makeSolid = (s) => {
		const rgba = new Uint8Array(s * s * 4);
		for (let i = 0; i < rgba.length; i += 4) {
			rgba[i] = 224; rgba[i + 1] = 27; rgba[i + 2] = 23; rgba[i + 3] = 255;
		}
		return { width: s, height: s, rgba };
	};
	// Minimal valid 1x1 PNG header signature just to test PNG entry slot alongside DIBs
	const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
	const ico = encodeIco([makeSolid(16), makeSolid(32), makeSolid(48), { width: 256, height: 256, png: fakePng }]);
	assert.equal(ico.readUInt16LE(0), 0);
	assert.equal(ico.readUInt16LE(2), 1);
	assert.equal(ico.readUInt16LE(4), 4);

	const parsed = ResEdit.Data.IconFile.from(ico);
	assert.equal(parsed.icons.length, 4);
	assert.deepEqual(
		parsed.icons.map((i) => i.width),
		[16, 32, 48, 0] // 0 denotes 256 in ICO spec
	);
});

test("buildIconSvg renders only the transparent Name and Wings inside 1024x1024 bounds", () => {
	const svg = buildIconSvg(512);
	assert.ok(svg.includes('viewBox="0 0 1024 1024"'));
	assert.ok(svg.includes('stroke="#e01b17"'));
	assert.equal(svg.includes("<rect"), false, "Icon SVG must have a transparent background with no box/rect");
	// Check all wing path d="..." coordinates fit cleanly inside 0..1024
	const wingSection = svg.split('filter="url(#ic-wing-rim)"')[1].split('filter="url(#ic-white-glow)"')[0];
	const dAttrs = [...wingSection.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]).join(" ");
	const pts = [...dAttrs.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) => [+m[1], +m[2]]);
	assert.ok(pts.length > 50);
	const xs = pts.map((p) => p[0]);
	const ys = pts.map((p) => p[1]);
	assert.ok(Math.min(...xs) >= 10 && Math.max(...xs) <= 1014, `Wing X bounds out of canvas: ${Math.min(...xs)}..${Math.max(...xs)}`);
	assert.ok(Math.min(...ys) >= 40 && Math.max(...ys) <= 984, `Wing Y bounds out of canvas: ${Math.min(...ys)}..${Math.max(...ys)}`);
});
