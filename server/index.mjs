import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import { parseAndValidateCsvImport } from '../src/lib/importCsv.js';
import {
  buildLaporanFilename,
  buildLaporanModel,
} from '../src/lib/laporan.js';
import { buildLaporanCsv } from '../src/lib/laporanCsv.js';
import { buildLaporanPdfBytes } from '../src/lib/laporanPdf.js';
import { analyzeStockAlerts } from '../src/lib/lowStock.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_DIST_DIR = path.join(ROOT_DIR, 'dist');

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
};

const COMPRESSIBLE_EXT = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.webmanifest',
  '.csv',
  '.txt',
]);

export function getLanUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!Array.isArray(entries)) continue;
    for (const net of entries) {
      if (net && net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Ukuran permintaan terlalu besar (maks 10 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveStaticFile(req, res, filePath, urlPath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  let cacheControl = 'public, max-age=300';
  if (urlPath.startsWith('/assets/')) {
    cacheControl = 'public, max-age=31536000, immutable';
  } else if (urlPath === '/sw.js' || ext === '.html') {
    cacheControl = 'no-cache';
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const canGzip = COMPRESSIBLE_EXT.has(ext) && acceptEncoding.includes('gzip');

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('File tidak ditemukan.');
      return;
    }

    if (canGzip && data.length > 1024) {
      zlib.gzip(data, (zErr, compressed) => {
        if (zErr) {
          res.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': cacheControl,
          });
          res.end(data);
          return;
        }
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Encoding': 'gzip',
          'Cache-Control': cacheControl,
          Vary: 'Accept-Encoding',
        });
        res.end(compressed);
      });
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
    });
    res.end(data);
  });
}

/**
 * Membuat instance HTTP server Node.js untuk Cek Stok Gudang:
 * - API utilitas di /api/* (health, validasi CSV, generate PDF/CSV, analisis stok)
 * - Static file server + SPA fallback dari folder dist/
 */
export function createAppServer({ distDir = DEFAULT_DIST_DIR, port = 3000 } = {}) {
  const startedAt = Date.now();
  const resolvedDist = path.resolve(distDir);

  const server = http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname;

    // Security headers dasar
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    // === API ROUTES ===
    if (pathname === '/api/health' && method === 'GET') {
      const actualPort = server.address()?.port || port;
      const hasBuild = fs.existsSync(path.join(resolvedDist, 'index.html'));
      return sendJson(res, 200, {
        ok: true,
        service: 'cek-stok-gudang-server',
        nodeVersion: process.version,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        timestamp: new Date().toISOString(),
        hasBuild,
        port: actualPort,
        lanUrls: getLanUrls(actualPort),
      });
    }

    if (pathname === '/api/import/validate-csv' && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const csvText = typeof body.csvText === 'string' ? body.csvText : '';
        const existingItems = Array.isArray(body.existingItems)
          ? body.existingItems
          : [];
        const result = parseAndValidateCsvImport(csvText, existingItems);
        return sendJson(res, result.error ? 400 : 200, {
          ok: !result.error,
          ...result,
        });
      } catch (err) {
        return sendJson(res, 400, {
          ok: false,
          error: err?.message || 'Gagal memvalidasi CSV.',
        });
      }
    }

    if (pathname === '/api/reports/csv' && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const model = buildLaporanModel(body);
        const csv = buildLaporanCsv(model);
        const filename = buildLaporanFilename(
          model.meta.startDate,
          model.meta.endDate,
          'csv',
          model.meta.grupFilter
        );
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        });
        res.end(csv);
        return;
      } catch (err) {
        return sendJson(res, 400, {
          ok: false,
          error: err?.message || 'Gagal membuat laporan CSV.',
        });
      }
    }

    if (pathname === '/api/reports/pdf' && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const model = buildLaporanModel(body);
        const pdfBytes = buildLaporanPdfBytes(model);
        const filename = buildLaporanFilename(
          model.meta.startDate,
          model.meta.endDate,
          'pdf',
          model.meta.grupFilter
        );
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        });
        res.end(Buffer.from(pdfBytes));
        return;
      } catch (err) {
        return sendJson(res, 400, {
          ok: false,
          error: err?.message || 'Gagal membuat laporan PDF.',
        });
      }
    }

    if (pathname === '/api/stock/alerts' && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const alerts = analyzeStockAlerts(body);
        return sendJson(res, 200, { ok: true, ...alerts });
      } catch (err) {
        return sendJson(res, 400, {
          ok: false,
          error: err?.message || 'Gagal menganalisis peringatan stok.',
        });
      }
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, {
        ok: false,
        error: `Endpoint API tidak ditemukan: ${method} ${pathname}`,
      });
    }

    // === STATIC FRONTEND SERVING (dist/) ===
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const indexPath = path.join(resolvedDist, 'index.html');
    if (!fs.existsSync(indexPath)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(
        'Folder build dist/ belum tersedia. Jalankan "npm run build" terlebih dahulu sebelum "npm start".'
      );
      return;
    }

    const safeRelPath = path
      .normalize(decodeURIComponent(pathname))
      .replace(/^(\.\.[/\\])+/, '')
      .replace(/^[/\\]+/, '');
    const candidatePath = path.join(resolvedDist, safeRelPath);

    if (
      safeRelPath &&
      candidatePath.startsWith(resolvedDist) &&
      fs.existsSync(candidatePath) &&
      fs.statSync(candidatePath).isFile()
    ) {
      serveStaticFile(req, res, candidatePath, pathname);
      return;
    }

    // SPA fallback ke index.html
    serveStaticFile(req, res, indexPath, '/index.html');
  });

  return server;
}

// Jalankan langsung bila dipanggil lewat `node server/index.mjs`
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const server = createAppServer({ port: PORT });

  server.listen(PORT, HOST, () => {
    const lanUrls = getLanUrls(PORT);
    console.log('');
    console.log('  Cek Stok Gudang — Node.js Server Aktif');
    console.log(`  • Lokal : http://localhost:${PORT}`);
    for (const u of lanUrls) {
      console.log(`  • LAN   : ${u}  (buka di HP satu WiFi)`);
    }
    console.log(`  • API   : http://localhost:${PORT}/api/health`);
    console.log(`  • Node  : ${process.version}`);
    console.log('');
  });
}
