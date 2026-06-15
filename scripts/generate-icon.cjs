const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const zlib = require("node:zlib");

const sizes = [16, 24, 32, 48, 64, 128, 256];
const root = process.cwd();
const output = join(root, "assets", "app-icon.ico");

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let index = 0; index < 8; index += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makePng(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const radius = size * 0.18;
  const inset = size * 0.23;
  const gridSize = size * 0.54;
  const gridRadius = size * 0.04;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const inside = roundedRect(x + 0.5, y + 0.5, 0, 0, size, size, radius);
      if (!inside) continue;
      const t = (x + y) / (2 * size);
      pixels[offset] = Math.round(15 * (1 - t) + 6 * t);
      pixels[offset + 1] = Math.round(141 * (1 - t) + 107 * t);
      pixels[offset + 2] = Math.round(153 * (1 - t) + 116 * t);
      pixels[offset + 3] = 255;
    }
  }

  drawRoundedRect(pixels, size, inset, inset, gridSize, gridSize, gridRadius, [255, 255, 255, 34], [255, 255, 255, 215], Math.max(1, size * 0.045));
  drawLine(pixels, size, inset + gridSize / 3, inset, inset + gridSize / 3, inset + gridSize, [255, 255, 255, 90], Math.max(1, size * 0.025));
  drawLine(pixels, size, inset + (gridSize * 2) / 3, inset, inset + (gridSize * 2) / 3, inset + gridSize, [255, 255, 255, 90], Math.max(1, size * 0.025));
  drawLine(pixels, size, inset, inset + gridSize / 3, inset + gridSize, inset + gridSize / 3, [255, 255, 255, 90], Math.max(1, size * 0.025));
  drawLine(pixels, size, inset, inset + (gridSize * 2) / 3, inset + gridSize, inset + (gridSize * 2) / 3, [255, 255, 255, 90], Math.max(1, size * 0.025));
  drawCurve(pixels, size, [inset + gridSize * 0.18, inset + gridSize * 0.8], [inset + gridSize * 0.46, inset + gridSize * 0.32], [inset + gridSize * 0.78, inset + gridSize * 0.15], [255, 255, 255, 255], Math.max(2, size * 0.065));
  drawCircle(pixels, size, inset + gridSize * 0.18, inset + gridSize * 0.8, Math.max(2, size * 0.066), [255, 247, 214, 255], [255, 255, 255, 255], Math.max(1, size * 0.025));
  drawCircle(pixels, size, inset + gridSize * 0.78, inset + gridSize * 0.15, Math.max(2, size * 0.066), [255, 247, 214, 255], [255, 255, 255, 255], Math.max(1, size * 0.025));

  const raw = [];
  for (let y = 0; y < size; y += 1) {
    raw.push(Buffer.from([0]));
    raw.push(pixels.subarray(y * size * 4, (y + 1) * size * 4));
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(raw))),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

function roundedRect(px, py, x, y, width, height, radius) {
  const cx = Math.max(x + radius, Math.min(px, x + width - radius));
  const cy = Math.max(y + radius, Math.min(py, y + height - radius));
  return (px - cx) ** 2 + (py - cy) ** 2 <= radius ** 2;
}

function blendPixel(pixels, size, x, y, color) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= size || iy >= size) return;
  const offset = (iy * size + ix) * 4;
  const alpha = color[3] / 255;
  pixels[offset] = Math.round(color[0] * alpha + pixels[offset] * (1 - alpha));
  pixels[offset + 1] = Math.round(color[1] * alpha + pixels[offset + 1] * (1 - alpha));
  pixels[offset + 2] = Math.round(color[2] * alpha + pixels[offset + 2] * (1 - alpha));
  pixels[offset + 3] = Math.max(pixels[offset + 3], color[3]);
}

function drawRoundedRect(pixels, size, x, y, width, height, radius, fill, stroke, strokeWidth) {
  for (let py = Math.floor(y); py <= Math.ceil(y + height); py += 1) {
    for (let px = Math.floor(x); px <= Math.ceil(x + width); px += 1) {
      if (roundedRect(px + 0.5, py + 0.5, x, y, width, height, radius)) blendPixel(pixels, size, px, py, fill);
    }
  }
  drawLine(pixels, size, x + radius, y, x + width - radius, y, stroke, strokeWidth);
  drawLine(pixels, size, x + radius, y + height, x + width - radius, y + height, stroke, strokeWidth);
  drawLine(pixels, size, x, y + radius, x, y + height - radius, stroke, strokeWidth);
  drawLine(pixels, size, x + width, y + radius, x + width, y + height - radius, stroke, strokeWidth);
}

function drawLine(pixels, size, x1, y1, x2, y2, color, width) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 2;
  for (let index = 0; index <= steps; index += 1) {
    const t = steps === 0 ? 0 : index / steps;
    drawCircle(pixels, size, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, width / 2, color);
  }
}

function drawCurve(pixels, size, p0, p1, p2, color, width) {
  for (let index = 0; index <= 80; index += 1) {
    const t = index / 80;
    const x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0];
    const y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1];
    drawCircle(pixels, size, x, y, width / 2, color);
  }
}

function drawCircle(pixels, size, cx, cy, radius, fill, stroke, strokeWidth = 0) {
  const minX = Math.floor(cx - radius - strokeWidth);
  const maxX = Math.ceil(cx + radius + strokeWidth);
  const minY = Math.floor(cy - radius - strokeWidth);
  const maxY = Math.ceil(cy + radius + strokeWidth);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (stroke && distance <= radius + strokeWidth && distance >= radius) blendPixel(pixels, size, x, y, stroke);
      if (distance <= radius) blendPixel(pixels, size, x, y, fill);
    }
  }
}

const pngs = sizes.map((size) => makePng(size));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);
let offset = 6 + pngs.length * 16;
const entries = pngs.map((png, index) => {
  const size = sizes[index];
  const entry = Buffer.alloc(16);
  entry[0] = size === 256 ? 0 : size;
  entry[1] = size === 256 ? 0 : size;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += png.length;
  return entry;
});

writeFileSync(output, Buffer.concat([header, ...entries, ...pngs]));
console.log(`Wrote ${output}`);
