// Génère les icônes PNG de la PWA « Aujourd'hui » (aucune dépendance). Usage : node apps/desktop-widgets/scripts/generate-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../public/widget");
mkdirSync(outDir, { recursive: true });

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pixel(x, y, size, maskable) {
  const u = x / size;
  const v = y / size;
  const inset = maskable ? 0 : 0.0;
  const radius = maskable ? 0 : 0.2;
  const cx = Math.min(Math.max(u, radius + inset), 1 - radius - inset);
  const cy = Math.min(Math.max(v, radius + inset), 1 - radius - inset);
  const insideTile = maskable || Math.hypot(u - cx, v - cy) <= radius;
  if (!insideTile) return [0, 0, 0, 0];

  const mix = (u + v) / 2;
  const base = [0 + (90 - 0) * mix, 122 + (200 - 122) * mix, 255 + (250 - 255) * mix];

  const scale = maskable ? 0.7 : 1;
  const m = (value) => 0.5 + (value - 0.5) * scale;
  const stroke = 0.075 * scale;
  const onV =
    distanceToSegment(u, v, m(0.28), m(0.28), m(0.5), m(0.74)) <= stroke ||
    distanceToSegment(u, v, m(0.72), m(0.28), m(0.5), m(0.74)) <= stroke;
  return onV ? [255, 255, 255, 255] : [...base.map(Math.round), 255];
}

function png(size, maskable) {
  const samples = 3;
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    for (let x = 0; x < size; x += 1) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const [r, g, b, a] = pixel(x + (sx + 0.5) / samples, y + (sy + 0.5) / samples, size, maskable);
          acc[0] += r * a;
          acc[1] += g * a;
          acc[2] += b * a;
          acc[3] += a;
        }
      }
      const alpha = acc[3] / (samples * samples);
      const offset = 1 + x * 4;
      row[offset] = acc[3] ? Math.round(acc[0] / acc[3]) : 0;
      row[offset + 1] = acc[3] ? Math.round(acc[1] / acc[3]) : 0;
      row[offset + 2] = acc[3] ? Math.round(acc[2] / acc[3]) : 0;
      row[offset + 3] = Math.round(alpha);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Fond translucide « glass » des Adaptive Cards (option `glassBackground`) : halos doux, alpha faible pour se
// fondre dans le thème clair ou sombre de Windows. Aucune donnée, aucun secret.
const HALOS = [
  { u: 0.1, v: 0.0, rx: 0.7, ry: 0.55, color: [167, 139, 250], alpha: 0.34 },
  { u: 0.96, v: 0.08, rx: 0.62, ry: 0.5, color: [56, 189, 248], alpha: 0.3 },
  { u: 1.0, v: 0.72, rx: 0.56, ry: 0.46, color: [251, 146, 120], alpha: 0.2 },
  { u: 0.0, v: 1.0, rx: 0.62, ry: 0.48, color: [125, 211, 252], alpha: 0.3 },
];

function glassBackground(size) {
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      let r = 0;
      let g = 0;
      let b = 0;
      let alpha = 0;
      for (const halo of HALOS) {
        const d = Math.min(1, Math.hypot((u - halo.u) / halo.rx, (v - halo.v) / halo.ry));
        const weight = halo.alpha * (1 - d) * (1 - d);
        r += halo.color[0] * weight;
        g += halo.color[1] * weight;
        b += halo.color[2] * weight;
        alpha += weight;
      }
      const offset = 1 + x * 4;
      row[offset] = alpha ? Math.round(r / alpha) : 0;
      row[offset + 1] = alpha ? Math.round(g / alpha) : 0;
      row[offset + 2] = alpha ? Math.round(b / alpha) : 0;
      row[offset + 3] = Math.round(Math.min(1, alpha) * 255);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

writeFileSync(path.join(outDir, "glass-bg.png"), glassBackground(512));

for (const [name, size, maskable] of [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
]) {
  writeFileSync(path.join(outDir, name), png(size, maskable));
}
console.log(`Icônes écrites dans ${outDir}`);
