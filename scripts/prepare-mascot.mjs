/**
 * Processes the uploaded mascot PNG:
 * 1. Flood-fills the outer white background into clean alpha transparency (preserving
 *    white eye highlights, hoodie drawstrings, and cream skin tones!).
 * 2. Trims excess empty margin cleanly and writes public/mascot.png.
 * 3. Generates crisp 192x192 and 512x512 PWA app icons on a Blueprint royal blue gradient badge.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const SRC = 'C:/Users/kaixe/.gemini/antigravity/brain/d58eda89-2276-4993-85a0-42b4475f69b7/.user_uploaded/media_1796367377335_814e6654.png';
const PUBLIC_DIR = path.resolve('public');

fs.mkdirSync(PUBLIC_DIR, { recursive: true });

const rawBuf = fs.readFileSync(SRC);
const png = PNG.sync.read(rawBuf);
const { width, height, data } = png;

const idxOf = (x, y) => (y * width + x) * 4;
const isNearWhite = (x, y, thresh = 242) => {
  const i = idxOf(x, y);
  return data[i] >= thresh && data[i + 1] >= thresh && data[i + 2] >= thresh;
};

// BFS flood-fill from image border to identify exterior background pixels only
const visited = new Uint8Array(width * height);
const isBg = new Uint8Array(width * height);
const queue = new Int32Array(width * height);
let head = 0;
let tail = 0;

function tryPush(x, y) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const pos = y * width + x;
  if (visited[pos]) return;
  if (isNearWhite(x, y, 236)) {
    visited[pos] = 1;
    isBg[pos] = 1;
    queue[tail++] = pos;
  }
}

for (let x = 0; x < width; x++) {
  tryPush(x, 0);
  tryPush(x, height - 1);
}
for (let y = 0; y < height; y++) {
  tryPush(0, y);
  tryPush(width - 1, y);
}

while (head < tail) {
  const pos = queue[head++];
  const x = pos % width;
  const y = (pos - x) / width;
  tryPush(x + 1, y);
  tryPush(x - 1, y);
  tryPush(x, y + 1);
  tryPush(x, y - 1);
}

// Clear background pixels and apply soft anti-alias feathering on 1px border neighbors
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const pos = y * width + x;
    const i = pos * 4;
    if (isBg[pos]) {
      data[i + 3] = 0;
    } else {
      // Check if touching background and very bright -> feather alpha smoothly
      const touchesBg =
        (x > 0 && isBg[pos - 1]) ||
        (x < width - 1 && isBg[pos + 1]) ||
        (y > 0 && isBg[pos - width]) ||
        (y < height - 1 && isBg[pos + width]);
      if (touchesBg) {
        const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
        if (lum > 210) {
          const factor = Math.max(0, Math.min(1, (245 - lum) / 35));
          data[i + 3] = Math.round(data[i + 3] * factor);
        }
      }
    }
  }
}

// Find tight bounding box
let minX = width, minY = height, maxX = 0, maxY = 0;
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    if (data[idxOf(x, y) + 3] > 20) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
}

const pad = 16;
minX = Math.max(0, minX - pad);
minY = Math.max(0, minY - pad);
maxX = Math.min(width - 1, maxX + pad);
maxY = Math.min(height - 1, maxY + pad);

const cropW = maxX - minX + 1;
const cropH = maxY - minY + 1;
const cropped = new PNG({ width: cropW, height: cropH });

for (let y = 0; y < cropH; y++) {
  for (let x = 0; x < cropW; x++) {
    const srcI = idxOf(minX + x, minY + y);
    const dstI = (y * cropW + x) * 4;
    cropped.data[dstI] = data[srcI];
    cropped.data[dstI + 1] = data[srcI + 1];
    cropped.data[dstI + 2] = data[srcI + 2];
    cropped.data[dstI + 3] = data[srcI + 3];
  }
}

fs.writeFileSync(path.join(PUBLIC_DIR, 'mascot.png'), PNG.sync.write(cropped));
console.log(`[mascot] Saved transparent mascot.png (${cropW}x${cropH})`);

// Generate PWA icons (192x192 & 512x512) with Blueprint soft sky-to-royal-blue background
function renderIcon(size, filename) {
  const icon = new PNG({ width: size, height: size });
  const radius = size * 0.22;

  // Draw bright ice-blue to soft-periwinkle rounded badge background
  for (let y = 0; y < size; y++) {
    const t = y / size;
    const r = Math.round(235 - t * 28);
    const g = Math.round(244 - t * 22);
    const b = Math.round(255 - t * 2);
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      icon.data[i] = r;
      icon.data[i + 1] = g;
      icon.data[i + 2] = b;
      icon.data[i + 3] = 255;
    }
  }

  // Composite cropped mascot centered at 82% of icon height
  const targetH = Math.round(size * 0.82);
  const scale = targetH / cropH;
  const targetW = Math.round(cropW * scale);
  const offsetX = Math.round((size - targetW) / 2);
  const offsetY = Math.round((size - targetH) / 2);

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const dx = offsetX + x;
      const dy = offsetY + y;
      if (dx < 0 || dy < 0 || dx >= size || dy >= size) continue;

      const sx = Math.min(cropW - 1, Math.floor(x / scale));
      const sy = Math.min(cropH - 1, Math.floor(y / scale));
      const si = (sy * cropW + sx) * 4;
      const alpha = cropped.data[si + 3] / 255;
      if (alpha <= 0) continue;

      const di = (dy * size + dx) * 4;
      icon.data[di] = Math.round(cropped.data[si] * alpha + icon.data[di] * (1 - alpha));
      icon.data[di + 1] = Math.round(cropped.data[si + 1] * alpha + icon.data[di + 1] * (1 - alpha));
      icon.data[di + 2] = Math.round(cropped.data[si + 2] * alpha + icon.data[di + 2] * (1 - alpha));
      icon.data[di + 3] = 255;
    }
  }

  // Softly round outer corners only for standard favicon look? Keep full-bleed maskable for Android PWA!
  void radius;
  fs.writeFileSync(path.join(PUBLIC_DIR, filename), PNG.sync.write(icon));
  console.log(`[mascot] Saved ${filename} (${size}x${size})`);
}

renderIcon(192, 'icon-192.png');
renderIcon(512, 'icon-512.png');
