// Geometric Galton bell-curve histogram bars + theoretical arc icon for Probability Lab.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundedRect(px, py, x0, y0, x1, y1, r) {
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x1 - r, px));
  const cy = Math.max(y0 + r, Math.min(y1 - r, py));
  return Math.hypot(px - cx, py - cy) <= r;
}

const BG = 0x2f4d43;
const CARD = 0xfaf6eb;
const BAR = 0x2f4d43;
const GOLD = 0xc58b2a;

const heights = [0.10, 0.24, 0.44, 0.24, 0.10];

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = (x + 0.5) / n;
      const py = (y + 0.5) / n;
      let col = BG;

      if (inRoundedRect(px, py, 0.15, 0.15, 0.85, 0.85, 0.08)) {
        col = CARD;
        const baseBottom = 0.77;
        for (let b = 0; b < 5; b++) {
          const bx0 = 0.23 + b * 0.112;
          const bx1 = bx0 + 0.084;
          const by0 = baseBottom - heights[b];
          if (inRoundedRect(px, py, bx0, by0, bx1, baseBottom, 0.015)) {
            col = BAR;
          }
          const cx = (bx0 + bx1) / 2;
          const cy = by0 - 0.035;
          if (Math.hypot(px - cx, py - cy) <= 0.028) {
            col = GOLD;
          }
        }
      }

      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
