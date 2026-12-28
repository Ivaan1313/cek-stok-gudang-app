#!/usr/bin/env node
/**
 * Generator ikon PWA monokrom liquid glass untuk Cek Stok Gudang.
 * Murni Node.js stdlib (node:fs, node:path, node:url, node:zlib) tanpa dependensi eksternal.
 *
 * Menghasilkan PNG anti-aliased (4x supersampling + SDF) ke public/icons/:
 * - icon-192.png (192x192, any)
 * - icon-512.png (512x512, any)
 * - icon-192-maskable.png (192x192, maskable safe-zone)
 * - icon-512-maskable.png (512x512, maskable safe-zone)
 * - apple-touch-icon.png (180x180, iOS full-bleed)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'icons');

const BG = [5, 5, 6]; // #050506
const SUPERSAMPLE = 4;

// --- CRC32 & PNG Encoder (Node stdlib zlib) ---

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Encode RGBA Uint8Array (width * height * 4) ke Buffer PNG valid dengan filter adaptif + zlib.
 */
function encodePNG(width, height, rgba) {
  const bpp = 4;
  const stride = width * bpp;
  const filtered = Buffer.allocUnsafe((stride + 1) * height);

  const candidates = [
    Buffer.allocUnsafe(stride), // 0: None
    Buffer.allocUnsafe(stride), // 1: Sub
    Buffer.allocUnsafe(stride), // 2: Up
    Buffer.allocUnsafe(stride), // 3: Average
    Buffer.allocUnsafe(stride), // 4: Paeth
  ];

  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    const prevOff = (y - 1) * stride;

    let bestType = 0;
    let bestScore = Infinity;

    for (let type = 0; type < 5; type++) {
      const dst = candidates[type];
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const x = rgba[rowOff + i];
        const a = i >= bpp ? rgba[rowOff + i - bpp] : 0;
        const b = y > 0 ? rgba[prevOff + i] : 0;
        const c = y > 0 && i >= bpp ? rgba[prevOff + i - bpp] : 0;

        let val;
        if (type === 0) val = x;
        else if (type === 1) val = (x - a) & 0xff;
        else if (type === 2) val = (x - b) & 0xff;
        else if (type === 3) val = (x - ((a + b) >>> 1)) & 0xff;
        else val = (x - paethPredictor(a, b, c)) & 0xff;

        dst[i] = val;
        score += val < 128 ? val : 256 - val;
      }
      if (score < bestScore) {
        bestScore = score;
        bestType = type;
      }
    }

    const outOff = y * (stride + 1);
    filtered[outOff] = bestType;
    candidates[bestType].copy(filtered, outOff + 1);
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter: adaptive
  ihdr[12] = 0; // interlace: none

  const idat = zlib.deflateSync(filtered, { level: 9 });

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- SDF Geometry & Raster Helpers ---

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const r = Math.min(radius, halfW, halfH);
  const qx = Math.abs(px - cx) - (halfW - r);
  const qy = Math.abs(py - cy) - (halfH - r);
  const ox = qx > 0 ? qx : 0;
  const oy = qy > 0 ? qy : 0;
  const outside = Math.hypot(ox, oy);
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const lenSq = bax * bax + bay * bay;
  const h = lenSq > 0 ? clamp01((pax * bax + pay * bay) / lenSq) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Blend warna RGB dengan alpha [0..1] ke kanvas RGB float opaque.
 */
function blendPixel(buf, idx, sr, sg, sb, sa) {
  if (sa <= 0) return;
  if (sa >= 1) {
    buf[idx] = sr;
    buf[idx + 1] = sg;
    buf[idx + 2] = sb;
    return;
  }
  const inv = 1 - sa;
  buf[idx] = buf[idx] * inv + sr * sa;
  buf[idx + 1] = buf[idx + 1] * inv + sg * sa;
  buf[idx + 2] = buf[idx + 2] * inv + sb * sa;
}

function drawRoundedRectFill(buf, size, x0, y0, x1, y1, radius, r, g, b, alpha255) {
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const halfW = (x1 - x0) * 0.5;
  const halfH = (y1 - y0) * 0.5;
  const baseA = alpha255 / 255;

  const minX = Math.max(0, Math.floor(x0) - 2);
  const maxX = Math.min(size - 1, Math.ceil(x1) + 2);
  const minY = Math.max(0, Math.floor(y0) - 2);
  const maxY = Math.min(size - 1, Math.ceil(y1) + 2);

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    let idx = (y * size + minX) * 3;
    for (let x = minX; x <= maxX; x++, idx += 3) {
      const d = sdRoundedBox(x + 0.5, py, cx, cy, halfW, halfH, radius);
      const cov = clamp01(0.5 - d);
      if (cov > 0) {
        blendPixel(buf, idx, r, g, b, baseA * cov);
      }
    }
  }
}

function drawRoundedRectStrokeInward(buf, size, x0, y0, x1, y1, radius, strokeW, r, g, b, alpha255) {
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const halfW = (x1 - x0) * 0.5;
  const halfH = (y1 - y0) * 0.5;
  const baseA = alpha255 / 255;

  const minX = Math.max(0, Math.floor(x0) - 2);
  const maxX = Math.min(size - 1, Math.ceil(x1) + 2);
  const minY = Math.max(0, Math.floor(y0) - 2);
  const maxY = Math.min(size - 1, Math.ceil(y1) + 2);

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    let idx = (y * size + minX) * 3;
    for (let x = minX; x <= maxX; x++, idx += 3) {
      const d = sdRoundedBox(x + 0.5, py, cx, cy, halfW, halfH, radius);
      const sdRing = Math.max(d, -(d + strokeW));
      const cov = clamp01(0.5 - sdRing);
      if (cov > 0) {
        blendPixel(buf, idx, r, g, b, baseA * cov);
      }
    }
  }
}

function drawCircle(buf, size, cx, cy, radius, r, g, b, alpha255) {
  const baseA = alpha255 / 255;
  const minX = Math.max(0, Math.floor(cx - radius) - 2);
  const maxX = Math.min(size - 1, Math.ceil(cx + radius) + 2);
  const minY = Math.max(0, Math.floor(cy - radius) - 2);
  const maxY = Math.min(size - 1, Math.ceil(cy + radius) + 2);

  for (let y = minY; y <= maxY; y++) {
    const dy = y + 0.5 - cy;
    let idx = (y * size + minX) * 3;
    for (let x = minX; x <= maxX; x++, idx += 3) {
      const dx = x + 0.5 - cx;
      const d = Math.hypot(dx, dy) - radius;
      const cov = clamp01(0.5 - d);
      if (cov > 0) {
        blendPixel(buf, idx, r, g, b, baseA * cov);
      }
    }
  }
}

function drawCheckmark(buf, size, p1, p2, p3, width, r, g, b, alpha255) {
  const capR = width * 0.5;
  const baseA = alpha255 / 255;
  const minX = Math.max(0, Math.floor(Math.min(p1[0], p2[0], p3[0]) - capR) - 2);
  const maxX = Math.min(size - 1, Math.ceil(Math.max(p1[0], p2[0], p3[0]) + capR) + 2);
  const minY = Math.max(0, Math.floor(Math.min(p1[1], p2[1], p3[1]) - capR) - 2);
  const maxY = Math.min(size - 1, Math.ceil(Math.max(p1[1], p2[1], p3[1]) + capR) + 2);

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    let idx = (y * size + minX) * 3;
    for (let x = minX; x <= maxX; x++, idx += 3) {
      const px = x + 0.5;
      const d1 = sdSegment(px, py, p1[0], p1[1], p2[0], p2[1]);
      const d2 = sdSegment(px, py, p2[0], p2[1], p3[0], p3[1]);
      const d = Math.min(d1, d2) - capR;
      const cov = clamp01(0.5 - d);
      if (cov > 0) {
        blendPixel(buf, idx, r, g, b, baseA * cov);
      }
    }
  }
}

// --- Icon Renderer ---

/**
 * Render satu ikon PWA ke buffer RGBA berukuran targetSize x targetSize.
 * variant:
 *  - 'any': pelat liquid glass dengan bingkai halus di atas #050506
 *  - 'maskable': full-bleed #050506, seluruh motif di dalam safe zone (<80% diameter)
 *  - 'apple': full-bleed #050506 untuk iOS home screen
 */
function renderIcon(targetSize, variant = 'any') {
  const s = targetSize * SUPERSAMPLE;
  const buf = new Float32Array(s * s * 3);

  // 1. Latar #050506 + ambient radial glow halus + pelat liquid glass / sheen
  const glowCx = s * 0.5;
  const glowCy = s * 0.14;
  const glowRad = s * 0.82;
  const glowMaxA = 24 / 255;

  const isAny = variant === 'any';
  const pad = isAny ? Math.round(s * 0.055) : 0;
  const tileR = isAny ? Math.round(s * 0.21) : 0;
  const tileH = s - pad * 2;
  const tileHalf = tileH * 0.5;
  const tileCenter = s * 0.5;
  const borderW = isAny ? Math.max(2, Math.round(s * 0.008)) : 0;
  const innerHalf = tileHalf - borderW;
  const innerR = Math.max(1, tileR - borderW);
  const innerW = Math.max(1, Math.floor(borderW / 2));

  const sheenTopA = isAny ? 36 / 255 : 34 / 255;

  for (let y = 0; y < s; y++) {
    const py = y + 0.5;
    const dy = py - glowCy;
    const dySq = dy * dy;

    // Precompute vertical sheen alpha untuk baris y
    let sheenA = 0;
    if (isAny) {
      const t = (y - pad) / Math.max(1, tileH - 1);
      if (t >= 0 && t < 0.52) {
        sheenA = sheenTopA * Math.pow(1 - t / 0.52, 1.65);
      }
    } else {
      const t = y / Math.max(1, s - 1);
      if (t < 0.52) {
        sheenA = sheenTopA * Math.pow(1 - t / 0.52, 1.65);
      }
    }

    let idx = y * s * 3;
    for (let x = 0; x < s; x++, idx += 3) {
      const px = x + 0.5;
      const dx = px - glowCx;

      // Base #050506
      let r = BG[0];
      let g = BG[1];
      let b = BG[2];

      // Ambient radial glow putih
      const dist = Math.sqrt(dx * dx + dySq) / glowRad;
      if (dist < 1.0) {
        const ga = glowMaxA * Math.pow(1.0 - dist, 2.2);
        const inv = 1 - ga;
        r = r * inv + 255 * ga;
        g = g * inv + 255 * ga;
        b = b * inv + 255 * ga;
      }

      if (isAny) {
        const dTile = sdRoundedBox(px, py, tileCenter, tileCenter, tileHalf, tileHalf, tileR);
        const covTile = clamp01(0.5 - dTile);
        if (covTile > 0) {
          // Isi kaca gelap (18, 18, 23, 240)
          const fillA = (240 / 255) * covTile;
          const invFill = 1 - fillA;
          r = r * invFill + 18 * fillA;
          g = g * invFill + 18 * fillA;
          b = b * invFill + 23 * fillA;

          // Specular vertical sheen di dalam pelat
          if (sheenA > 0) {
            const sa = sheenA * covTile;
            const invS = 1 - sa;
            r = r * invS + 255 * sa;
            g = g * invS + 255 * sa;
            b = b * invS + 255 * sa;
          }

          // Hairline border kaca luar (255, 255, 255, 58)
          const sdOuter = Math.max(dTile, -(dTile + borderW));
          const covOuter = clamp01(0.5 - sdOuter);
          if (covOuter > 0) {
            const ba = (58 / 255) * covOuter;
            const invB = 1 - ba;
            r = r * invB + 255 * ba;
            g = g * invB + 255 * ba;
            b = b * invB + 255 * ba;
          }

          // Highlight tipis dalam (255, 255, 255, 22)
          const dInner = sdRoundedBox(px, py, tileCenter, tileCenter, innerHalf, innerHalf, innerR);
          const sdInner = Math.max(dInner, -(dInner + innerW));
          const covInner = clamp01(0.5 - sdInner);
          if (covInner > 0) {
            const ia = (22 / 255) * covInner;
            const invI = 1 - ia;
            r = r * invI + 255 * ia;
            g = g * invI + 255 * ia;
            b = b * invI + 255 * ia;
          }
        }
      } else if (sheenA > 0) {
        // Full-bleed sheen untuk maskable & apple
        const invS = 1 - sheenA;
        r = r * invS + 255 * sheenA;
        g = g * invS + 255 * sheenA;
        b = b * invS + 255 * sheenA;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
    }
  }

  // 2. Motif utama: Kotak stok + garis barcode + lencana centang putih bersih
  let motifScale = 0.58;
  if (variant === 'maskable') motifScale = 0.46;
  else if (variant === 'apple') motifScale = 0.55;

  const cx = s * 0.5;
  const cy = s * 0.5;
  const boxW = s * motifScale;
  const boxH = boxW * 0.92;

  const offsetX = -boxW * 0.035;
  const offsetY = -boxH * 0.025;
  const bx0 = cx - boxW * 0.5 + offsetX;
  const by0 = cy - boxH * 0.5 + offsetY;
  const bx1 = bx0 + boxW;
  const by1 = by0 + boxH;

  const stroke = Math.max(4, Math.round(boxW * 0.068));
  const boxRadius = Math.round(boxW * 0.16);

  // Latar kaca halus di dalam kotak stok
  drawRoundedRectFill(
    buf,
    s,
    bx0 + stroke * 0.5,
    by0 + stroke * 0.5,
    bx1 - stroke * 0.5,
    by1 - stroke * 0.5,
    Math.max(1, boxRadius - stroke * 0.5),
    255,
    255,
    255,
    16
  );

  // Bingkai putih kotak stok
  drawRoundedRectStrokeInward(buf, s, bx0, by0, bx1, by1, boxRadius, stroke, 245, 245, 247, 255);

  // Strip tutup kotak
  const lidY = by0 + boxH * 0.25;
  const lidW = Math.max(2, Math.round(stroke * 0.55));
  drawRoundedRectFill(
    buf,
    s,
    bx0 + stroke,
    lidY - lidW * 0.5,
    bx1 - stroke,
    lidY + lidW * 0.5,
    0,
    245,
    245,
    247,
    195
  );

  // Tab pegangan tutup kotak
  const tabW = boxW * 0.22;
  const tabH = Math.max(3, Math.round(stroke * 0.72));
  drawRoundedRectFill(
    buf,
    s,
    cx + offsetX - tabW * 0.5,
    by0 + boxH * 0.10,
    cx + offsetX + tabW * 0.5,
    by0 + boxH * 0.10 + tabH,
    tabH * 0.5,
    245,
    245,
    247,
    210
  );

  // Garis-garis barcode vertikal di dalam kotak
  const bcTop = lidY + boxH * 0.13;
  const bcBot = by1 - boxH * 0.16;
  const bcLeft = bx0 + boxW * 0.17;
  const bcRight = bx1 - boxW * 0.27;
  const bcSpan = bcRight - bcLeft;

  const bars = [
    [0.00, 0.14, 1.00],
    [0.22, 0.08, 0.90],
    [0.38, 0.18, 1.00],
    [0.64, 0.09, 0.86],
    [0.81, 0.14, 0.72],
  ];

  for (const [xRel, wRel, hRel] of bars) {
    const x0 = bcLeft + bcSpan * xRel;
    const bw = Math.max(3, bcSpan * wRel);
    const y1 = bcTop + (bcBot - bcTop) * hRel;
    drawRoundedRectFill(
      buf,
      s,
      x0,
      bcTop,
      x0 + bw,
      y1,
      Math.round(bw * 0.28),
      245,
      245,
      247,
      245
    );
  }

  // Lencana centang di sudut kanan bawah kotak
  const badgeR = boxW * 0.235;
  const badgeCx = bx1 - boxW * 0.05;
  const badgeCy = by1 - boxH * 0.06;

  // Cincin cutout gelap agar lencana putih terpisah tegas dari bingkai kotak
  const cutoutR = badgeR + stroke * 0.82;
  drawCircle(buf, s, badgeCx, badgeCy, cutoutR, 14, 14, 18, 255);

  // Lingkaran putih bersih (#FFFFFF)
  drawCircle(buf, s, badgeCx, badgeCy, badgeR, 255, 255, 255, 255);

  // Tanda centang (checkmark) hitam obsidian (#050506) di tengah lencana
  const p1 = [badgeCx - badgeR * 0.40, badgeCy + badgeR * 0.02];
  const p2 = [badgeCx - badgeR * 0.10, badgeCy + badgeR * 0.34];
  const p3 = [badgeCx + badgeR * 0.44, badgeCy - badgeR * 0.30];
  const chkW = Math.max(4, Math.round(badgeR * 0.30));
  drawCheckmark(buf, s, p1, p2, p3, chkW, BG[0], BG[1], BG[2], 255);

  // 3. Downsample 4x4 box average -> targetSize x targetSize RGBA
  const out = new Uint8Array(targetSize * targetSize * 4);
  const invSamples = 1 / (SUPERSAMPLE * SUPERSAMPLE);

  for (let ty = 0; ty < targetSize; ty++) {
    const sy0 = ty * SUPERSAMPLE;
    for (let tx = 0; tx < targetSize; tx++) {
      const sx0 = tx * SUPERSAMPLE;
      let sr = 0;
      let sg = 0;
      let sb = 0;

      for (let dy = 0; dy < SUPERSAMPLE; dy++) {
        let rowIdx = ((sy0 + dy) * s + sx0) * 3;
        for (let dx = 0; dx < SUPERSAMPLE; dx++, rowIdx += 3) {
          sr += buf[rowIdx];
          sg += buf[rowIdx + 1];
          sb += buf[rowIdx + 2];
        }
      }

      const oIdx = (ty * targetSize + tx) * 4;
      out[oIdx] = Math.min(255, Math.max(0, Math.round(sr * invSamples)));
      out[oIdx + 1] = Math.min(255, Math.max(0, Math.round(sg * invSamples)));
      out[oIdx + 2] = Math.min(255, Math.max(0, Math.round(sb * invSamples)));
      out[oIdx + 3] = 255;
    }
  }

  return out;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const specs = [
    ['icon-192.png', 192, 'any'],
    ['icon-512.png', 512, 'any'],
    ['icon-192-maskable.png', 192, 'maskable'],
    ['icon-512-maskable.png', 512, 'maskable'],
    ['apple-touch-icon.png', 180, 'apple'],
  ];

  const t0 = Date.now();
  for (const [filename, size, variant] of specs) {
    const rgba = renderIcon(size, variant);
    const png = encodePNG(size, size, rgba);
    const outPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(outPath, png);
    const rel = path.relative(ROOT, outPath);
    console.log(`Generated ${rel} (${size}x${size}, ${variant}, ${png.length} bytes)`);
  }
  console.log(`Done generating ${specs.length} PWA icons in ${Date.now() - t0}ms`);
}

main();
