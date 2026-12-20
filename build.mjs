// Build de despliegue: copia la app estática a dist/ y genera los iconos PNG.
// Así el repo no necesita binarios y Vercel sirve solo dist/.

import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const FILES = ['index.html', 'styles.css', 'app.js', 'data.json', 'sanciones.json', 'manifest.webmanifest', 'sw.js'];

// --- PNG mínimo (RGBA, sin dependencias) ---
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0; // filtro: ninguno
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      raw[o++] = r; raw[o++] = g; raw[o++] = b; raw[o++] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Letras F y 7 en rejilla 5x7
const GLYPHS = {
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
};
function iconPng(size, { maskable = false } = {}) {
  const green = [30, 122, 70, 255];
  const white = [255, 255, 255, 255];
  const clear = [0, 0, 0, 0];
  const radius = maskable ? 0 : size * 0.22;
  // Texto «F7»: dos glifos 5x7 con 1 columna de separación = 11x7
  const textW = maskable ? size * 0.52 : size * 0.62;
  const cell = textW / 11;
  const textH = cell * 7;
  const x0 = (size - textW) / 2;
  const y0 = (size - textH) / 2;
  const inGlyph = (x, y) => {
    const col = Math.floor((x - x0) / cell);
    const row = Math.floor((y - y0) / cell);
    if (row < 0 || row > 6 || col < 0 || col > 10 || col === 5) return false;
    const glyph = col < 5 ? GLYPHS.F : GLYPHS[7];
    return glyph[row][col < 5 ? col : col - 6] === '1';
  };
  const inRounded = (x, y) => {
    if (maskable) return true;
    const cx = Math.min(Math.max(x, radius), size - radius);
    const cy = Math.min(Math.max(y, radius), size - radius);
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
  };
  return encodePng(size, (x, y) => {
    if (!inRounded(x + 0.5, y + 0.5)) return clear;
    return inGlyph(x, y) ? white : green;
  });
}

await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, 'icons'), { recursive: true });
for (const f of FILES) await cp(path.join(ROOT, f), path.join(DIST, f));
await writeFile(path.join(DIST, 'icons/icon-192.png'), iconPng(192));
await writeFile(path.join(DIST, 'icons/icon-512.png'), iconPng(512));
await writeFile(path.join(DIST, 'icons/icon-maskable-512.png'), iconPng(512, { maskable: true }));
await writeFile(path.join(DIST, 'icons/apple-touch-icon.png'), iconPng(180, { maskable: true }));
console.log('dist/ listo:', FILES.join(', '), '+ iconos');
