/* 生成 256×256 PNG-compressed ICO：墨绿圆角底 + 坐标轴 + 橙色正弦波。无第三方依赖。 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SIZE = 256;
const SS = 3; // 每像素 3×3 超采样抗锯齿
function insideRoundRect(x, y, l, t, r, b, rad) {
  const cx = Math.max(l + rad, Math.min(x, r - rad));
  const cy = Math.max(t + rad, Math.min(y, b - rad));
  const dx = x - cx, dy = y - cy;
  return dx * dx + dy * dy <= rad * rad;
}
function wave(x) {
  // 1.25 个周期，振幅 56，中轴 y=152；两端都落在画面内
  return 152 - 56 * Math.sin(((x - 34) / 188) * Math.PI * 2 * 1.25);
}
function sample(x, y) {
  // 背景：圆角方形，竖向渐变
  if (!insideRoundRect(x, y, 8, 8, 248, 248, 56)) return [0, 0, 0, 0];
  const t = y / SIZE;
  let r = Math.round(28 * (1 - t) + 15 * t);
  let g = Math.round(78 * (1 - t) + 45 * t);
  let b = Math.round(65 * (1 - t) + 39 * t);
  // 轻微内描边
  if (!insideRoundRect(x, y, 13, 13, 243, 243, 52)) return [72, 116, 98, 255];
  // 坐标轴（奶油白）
  const onAxis = (Math.abs(x - 62) <= 2.4 && y >= 40 && y <= 220) || (Math.abs(y - 154) <= 2.4 && x >= 38 && x <= 222);
  if (onAxis) return [247, 240, 224, 255];
  // 正弦曲线（橙红）
  if (x >= 32 && x <= 224) {
    const wy = wave(x);
    if (Math.abs(y - wy) <= 3.7) return [246, 103, 66, 255];
    if (Math.abs(y - wy) <= 5.2) {
      const a = (5.2 - Math.abs(y - wy)) / 1.5;
      return [Math.round(247 * (1 - a) + 246 * a), Math.round(240 * (1 - a) + 103 * a), Math.round(224 * (1 - a) + 66 * a), 255];
    }
  }
  // 原点强调圆点
  const d = Math.hypot(x - 62, y - 154);
  if (d <= 8.5) return d <= 6.5 ? [246, 103, 66, 255] : [247, 240, 224, 255];
  return [r, g, b, 255];
}

const rgba = Buffer.alloc(SIZE * SIZE * 4);
for (let py = 0; py < SIZE; py++) {
  for (let px = 0; px < SIZE; px++) {
    let rr = 0, gg = 0, bb = 0, aa = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = sample(px + (sx + 0.5) / SS, py + (sy + 0.5) / SS);
      const a = c[3] / 255;
      rr += c[0] * a; gg += c[1] * a; bb += c[2] * a; aa += a;
    }
    const n = SS * SS;
    const idx = (py * SIZE + px) * 4;
    if (aa > 0) { rgba[idx] = Math.round(rr / aa); rgba[idx + 1] = Math.round(gg / aa); rgba[idx + 2] = Math.round(bb / aa); }
    rgba[idx + 3] = Math.round((aa / n) * 255);
  }
}

// PNG 编码
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); crcTable[n] = c >>> 0; }
function crc32(buf) { let c = 0xffffffff; for (const v of buf) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  raw[y * (1 + SIZE * 4)] = 0;
  rgba.copy(raw, y * (1 + SIZE * 4) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
]);
const icoHeader = Buffer.alloc(22);
icoHeader.writeUInt16LE(0, 0); icoHeader.writeUInt16LE(1, 2); icoHeader.writeUInt16LE(1, 4);
icoHeader[6] = 0; icoHeader[7] = 0; icoHeader[8] = 0; icoHeader[9] = 0;
icoHeader.writeUInt16LE(1, 10); icoHeader.writeUInt16LE(32, 12);
icoHeader.writeUInt32LE(png.length, 14); icoHeader.writeUInt32LE(22, 18);
const out = path.join(__dirname, 'app.ico');
fs.writeFileSync(out, Buffer.concat([icoHeader, png]));
fs.writeFileSync(path.join(__dirname, 'app-icon.png'), png);
console.log('icon', out, png.length + 22, 'bytes');
