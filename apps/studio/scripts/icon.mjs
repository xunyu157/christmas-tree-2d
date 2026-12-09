/*
 * Draws the site's icon — the tree of the default look, simplified — and
 * writes it as public/favicon.svg and public/icon-512.png. Run it again
 * after changing the shapes below: `node apps/studio/scripts/icon.mjs`.
 * It needs nothing installed: the PNG is put together by hand.
 */
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SIZE = 512;
const NIGHT = '#16141f';

/** Shapes on a 100 × 100 sheet, back to front. */
const star = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 === 0 ? 11 : 4.8;
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  return [50 + Math.cos(a) * r, 17 + Math.sin(a) * r];
});
const shapes = [
  { fill: '#8a6a55', points: [[45, 80], [55, 80], [56, 90], [44, 90]] },
  { fill: '#b9a6e0', points: [[50, 46], [80, 82], [20, 82]] },
  { fill: '#cdbde8', points: [[50, 32], [72, 64], [28, 64]] },
  { fill: '#e6dcf7', points: [[50, 20], [65, 46], [35, 46]] },
  { fill: '#f5dfae', points: star },
];
const lights = [
  [43, 40, '#fff4dc'], [58, 55, '#ffb3d1'], [38, 58, '#a8d4ff'], [62, 74, '#fff4dc'], [47, 72, '#ffe08a'], [33, 76, '#ffb3d1'],
];

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="20" fill="${NIGHT}"/>
${shapes.map((s) => `  <polygon fill="${s.fill}" points="${s.points.map((p) => p.map((n) => +n.toFixed(2)).join(',')).join(' ')}"/>`).join('\n')}
${lights.map(([x, y, c]) => `  <circle cx="${x}" cy="${y}" r="3" fill="${c}"/>`).join('\n')}
</svg>
`;

const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const inside = (points, x, y) => {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
/** Colour of one point of the sheet. The PNG has square corners: phones round an icon themselves. */
const colourAt = (x, y) => {
  let colour = rgb(NIGHT);
  for (const shape of shapes) if (inside(shape.points, x, y)) colour = rgb(shape.fill);
  for (const [cx, cy, c] of lights) if (Math.hypot(x - cx, y - cy) < 3) colour = rgb(c);
  return colour;
};

// Each pixel is the average of a 3 × 3 grid of points, which smooths the edges.
const rows = Buffer.alloc(SIZE * (1 + SIZE * 3));
for (let py = 0; py < SIZE; py++) {
  const at = py * (1 + SIZE * 3);
  rows[at] = 0;
  for (let px = 0; px < SIZE; px++) {
    const sum = [0, 0, 0];
    for (let sy = 0; sy < 3; sy++) {
      for (let sx = 0; sx < 3; sx++) {
        const c = colourAt(((px + (sx + 0.5) / 3) / SIZE) * 100, ((py + (sy + 0.5) / 3) / SIZE) * 100);
        sum[0] += c[0];
        sum[1] += c[1];
        sum[2] += c[2];
      }
    }
    rows.set(sum.map((v) => Math.round(v / 9)), at + 1 + px * 3);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), 8 + data.length);
  return out;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header.set([8, 2, 0, 0, 0], 8); // 8 bits a channel, RGB
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(rows, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
writeFileSync(join(out, 'favicon.svg'), svg);
writeFileSync(join(out, 'icon-512.png'), png);
stdout.write(`favicon.svg ${svg.length} bytes, icon-512.png ${png.length} bytes
`);
