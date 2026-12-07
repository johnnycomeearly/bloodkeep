// Pure zero-dependency Windows ICO encoder producing Steam- and Windows-Explorer-compatible
// multi-resolution .ico files:
// - Sizes <= 128px are encoded as 32-bit BGRA BMP DIBs (BITMAPINFOHEADER + bottom-up BGRA + 1bpp AND mask)
//   so every Win32 ExtractIconEx / Steam Non-Steam Game icon loader renders full alpha cleanly.
// - 256x256 is embedded as a standard 32-bit RGBA PNG (Vista/Win10/Win11/Steam HD icon).

/**
 * Convert top-down RGBA pixel bytes (width * height * 4) into a Windows ICO 32-bit DIB payload:
 * 40-byte BITMAPINFOHEADER (biHeight = 2 * height), bottom-up BGRA XOR bitmap, and bottom-up 1bpp AND mask.
 */
export function encodeBmpDib(width, height, rgba) {
	if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || width > 256 || height > 256) {
		throw new RangeError(`Invalid ICO DIB dimensions: ${width}x${height}`);
	}
	if (!rgba || rgba.length !== width * height * 4) {
		throw new RangeError(`Expected ${width * height * 4} RGBA bytes, got ${rgba?.length ?? 0}`);
	}

	const headerSize = 40;
	const xorSize = width * height * 4;
	const andRowBytes = Math.ceil(width / 32) * 4; // 1bpp rows padded to 4-byte boundary
	const andSize = andRowBytes * height;
	const buf = Buffer.alloc(headerSize + xorSize + andSize);

	// BITMAPINFOHEADER
	buf.writeUInt32LE(headerSize, 0);        // biSize
	buf.writeInt32LE(width, 4);              // biWidth
	buf.writeInt32LE(height * 2, 8);         // biHeight (XOR + AND masks combined)
	buf.writeUInt16LE(1, 12);                // biPlanes
	buf.writeUInt16LE(32, 14);               // biBitCount (32-bit BGRA)
	buf.writeUInt32LE(0, 16);                // biCompression (BI_RGB)
	buf.writeUInt32LE(xorSize + andSize, 20);// biSizeImage
	buf.writeInt32LE(0, 24);                 // biXPelsPerMeter
	buf.writeInt32LE(0, 28);                 // biYPelsPerMeter
	buf.writeUInt32LE(0, 32);                // biClrUsed
	buf.writeUInt32LE(0, 36);                // biClrImportant

	// Bottom-up BGRA pixel rows + bottom-up 1bpp AND mask (1 = transparent pixel)
	const xorBase = headerSize;
	const andBase = headerSize + xorSize;
	for (let y = 0; y < height; y++) {
		const srcY = height - 1 - y;
		const dstRow = xorBase + y * width * 4;
		const andRow = andBase + y * andRowBytes;
		for (let x = 0; x < width; x++) {
			const si = (srcY * width + x) * 4;
			const di = dstRow + x * 4;
			const r = rgba[si];
			const g = rgba[si + 1];
			const b = rgba[si + 2];
			const a = rgba[si + 3];
			buf[di] = b;
			buf[di + 1] = g;
			buf[di + 2] = r;
			buf[di + 3] = a;
			if (a < 16) {
				buf[andRow + (x >> 3)] |= 0x80 >> (x & 7);
			}
		}
	}

	return buf;
}

/**
 * Assemble a multi-size Windows .ico Buffer from ordered icon frames.
 * Each frame is either:
 *   { width, height, rgba: Uint8Array|Buffer }  -> encoded as 32-bit BGRA DIB (for <=128px)
 *   { width, height, png: Buffer }              -> embedded directly as PNG (for 256px)
 */
export function encodeIco(frames) {
	if (!Array.isArray(frames) || frames.length === 0) {
		throw new RangeError("encodeIco requires at least one icon frame");
	}
	const payloads = frames.map((f) => {
		const usePng = Boolean(f.png) && (f.width >= 256 || !f.rgba);
		const data = usePng ? Buffer.from(f.png) : encodeBmpDib(f.width, f.height, f.rgba);
		return {
			width: f.width,
			height: f.height,
			data,
		};
	});

	const count = payloads.length;
	const dirSize = 6 + count * 16;
	let totalSize = dirSize;
	for (const p of payloads) totalSize += p.data.length;

	const out = Buffer.alloc(totalSize);
	// ICONDIR
	out.writeUInt16LE(0, 0);     // reserved
	out.writeUInt16LE(1, 2);     // type = 1 (ICO)
	out.writeUInt16LE(count, 4); // count

	let offset = dirSize;
	for (let i = 0; i < count; i++) {
		const p = payloads[i];
		const entryOff = 6 + i * 16;
		out.writeUInt8(p.width >= 256 ? 0 : p.width, entryOff);      // bWidth (0 = 256)
		out.writeUInt8(p.height >= 256 ? 0 : p.height, entryOff + 1);// bHeight (0 = 256)
		out.writeUInt8(0, entryOff + 2);                             // bColorCount
		out.writeUInt8(0, entryOff + 3);                             // bReserved
		out.writeUInt16LE(1, entryOff + 4);                          // wPlanes
		out.writeUInt16LE(32, entryOff + 6);                         // wBitCount
		out.writeUInt32LE(p.data.length, entryOff + 8);              // dwBytesInRes
		out.writeUInt32LE(offset, entryOff + 12);                    // dwImageOffset
		p.data.copy(out, offset);
		offset += p.data.length;
	}

	return out;
}
