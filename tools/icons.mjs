// Original Dark Chess emblem icon: half-revealed warm wood disc over hidden cedar disc.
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

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n / 2, cy = n / 2;
  const rOuter = n * 0.39;
  const rRing = n * 0.31;
  const rInner = n * 0.285;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      let color = 0x38574a; // deep pine backdrop
      if (dist <= rOuter) {
        // Left half hidden (dark walnut), right half revealed (warm maple)
        if (dx < 0) {
          color = 0x6f5335;
          if (dist <= rRing && dist >= rInner) color = 0x9b794e;
          else if (dist < rInner) {
            const adx = Math.abs(dx), ady = Math.abs(dy);
            if (Math.abs(adx - ady) < n * 0.02 && adx < n * 0.16) color = 0x8a6840;
          }
        } else {
          color = 0xf4ebd6;
          if (dist <= rRing && dist >= rInner) color = 0xb52b27;
          else if (dist < rInner) {
            const adx = Math.abs(dx), ady = Math.abs(dy);
            if ((adx < n * 0.13 && Math.abs(ady) < n * 0.025) || (Math.abs(adx - n * 0.06) < n * 0.025 && ady < n * 0.14)) {
              color = 0xb52b27;
            }
          }
        }
        if (Math.abs(dx) < n * 0.012 && dist <= rOuter) color = 0x4b3825;
      } else if (dist <= rOuter + n * 0.022) {
        color = 0xc3a168;
      }
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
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
