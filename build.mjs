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

// Logo: escudo verde con F7. Glifos vectoriales y supermuestreo x4 para que
// el F7 salga suave, igual que el SVG de la cabecera, no pixelado.
const GLYPHS = {
  F: [[0,0],[5,0],[5,1.15],[1.15,1.15],[1.15,2.95],[4.4,2.95],[4.4,4.05],[1.15,4.05],[1.15,7],[0,7]],
  7: [[0,0],[5,0],[2.3,7],[1.05,7],[3.65,1.15],[0,1.15]],
};
function inPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function iconPng(size, { maskable = false } = {}) {
  const green = [20, 83, 46], white = [255, 255, 255], bg = [246, 248, 244];
  const w = size * (maskable ? 0.60 : 0.72);
  const h = w * 1.1;
  const x0 = (size - w) / 2, y0 = (size - h) / 2;
  const inShield = (x, y) => {
    const u = (x - x0) / w, v = (y - y0) / h;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    if (v < 0.12 * Math.abs(2 * u - 1)) return false;
    if (v < 0.55) return true;
    const t = (v - 0.55) / 0.45;
    return Math.abs(u - 0.5) < 0.5 * Math.cos(t * Math.PI / 2) ** 0.7;
  };
  const textW = w * 0.52, cell = textW / 11;
  const tx = (size - textW) / 2, ty = size * 0.40;
  const polys = [GLYPHS.F, GLYPHS[7]].map((g, k) =>
    g.map(([gx, gy]) => [tx + (gx + k * 6) * cell, ty + gy * cell]));
  const SS = 4;
  return encodePng(size, (x, y) => {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
      if (!inShield(px, py)) {
        if (maskable) { r += bg[0]; g += bg[1]; b += bg[2]; a += 255; }
        continue;
      }
      const c = polys.some((poly) => inPolygon(px, py, poly)) ? white : green;
      r += c[0]; g += c[1]; b += c[2]; a += 255;
    }
    const n = SS * SS;
    if (a === 0) return [0, 0, 0, 0];
    const cov = a / 255; // muestras cubiertas: des-premultiplicar el color
    return [Math.round(r / cov), Math.round(g / cov), Math.round(b / cov), Math.round(a / n)];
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
