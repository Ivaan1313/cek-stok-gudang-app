import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function pwaPrecachePlugin() {
  let outDir = 'dist';
  let rootDir = process.cwd();

  return {
    name: 'cek-stok-pwa-precache',
    apply: 'build',
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir || 'dist';
    },
    closeBundle() {
      const distPath = path.resolve(rootDir, outDir);
      const swPath = path.join(distPath, 'sw.js');
      const indexPath = path.join(distPath, 'index.html');
      const manifestPath = path.join(distPath, 'manifest.webmanifest');

      if (!fs.existsSync(swPath) || !fs.existsSync(indexPath)) {
        return;
      }

      const indexHtml = fs.readFileSync(indexPath, 'utf8');
      const entryAssets = new Set();
      const assetAttrRe = /(?:src|href)=["'](\/assets\/[^"']+)["']/g;
      let match;
      while ((match = assetAttrRe.exec(indexHtml)) !== null) {
        entryAssets.add(match[1]);
      }

      const assetsDirEarly = path.join(distPath, 'assets');
      const allBuildAssets = fs.existsSync(assetsDirEarly)
        ? fs
            .readdirSync(assetsDirEarly)
            .filter((name) => fs.statSync(path.join(assetsDirEarly, name)).isFile())
            .map((name) => `/assets/${name}`)
        : [];
      const precacheUrls = [
        '/',
        '/index.html',
        '/manifest.webmanifest',
        '/icons/icon-192.png',
        '/icons/icon-512.png',
        '/icons/icon-192-maskable.png',
        '/icons/icon-512-maskable.png',
        '/icons/apple-touch-icon.png',
        ...Array.from(new Set([...entryAssets, ...allBuildAssets])).sort(),
      ];

      const hash = crypto.createHash('sha256');
      hash.update(indexHtml);
      if (fs.existsSync(manifestPath)) {
        hash.update(fs.readFileSync(manifestPath));
      }
      const assetsDir = path.join(distPath, 'assets');
      if (fs.existsSync(assetsDir)) {
        const assetFiles = fs.readdirSync(assetsDir).sort();
        hash.update(assetFiles.join('\n'));
      }
      const version = `v1-${hash.digest('hex').slice(0, 10)}`;

      let swSource = fs.readFileSync(swPath, 'utf8');
      swSource = swSource.replace(
        /const CACHE_VERSION = '[^']+';/,
        `const CACHE_VERSION = '${version}';`
      );
      swSource = swSource.replace(
        /const PRECACHE_URLS = \[[\s\S]*?\];/,
        `const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};`
      );

      fs.writeFileSync(swPath, swSource, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), pwaPrecachePlugin()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
});
