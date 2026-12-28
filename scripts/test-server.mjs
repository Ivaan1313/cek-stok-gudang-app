import assert from 'node:assert/strict';
import { createAppServer } from '../server/index.mjs';

const server = createAppServer({ port: 0 });

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
}

try {
  await test('GET /api/health mengembalikan status server Node.js', async () => {
    const res = await fetch(`${BASE}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.service, 'cek-stok-gudang-server');
    assert.ok(data.nodeVersion.startsWith('v'));
    assert.ok(Array.isArray(data.lanUrls));
  });

  await test('POST /api/import/validate-csv mendeteksi baris valid & error', async () => {
    const csvText = [
      'Kode;Nama Barang;Grup;Stok PKG;Stok FRC',
      '1001;Minyak Goreng;G1;10;2',
      '1002;;G1;-3;0',
    ].join('\n');

    const res = await fetch(`${BASE}/api/import/validate-csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText, existingItems: [] }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.validRows.length, 1);
    assert.equal(data.errorRows.length, 1);
    assert.equal(data.errorRows[0].rowNumber, 3);
  });

  await test('POST /api/reports/csv dan /api/reports/pdf menghasilkan file laporan', async () => {
    const payload = {
      items: [{ id: '1', code: 'A1', name: 'Beras 5Kg', grup: 'G1', pegangan: true }],
      checks: [
        {
          id: 'c1',
          item_id: '1',
          check_date: '2026-12-28',
          sys_pkg: 10,
          sys_frc: 0,
          phys_pkg: 8,
          phys_frc: 0,
        },
      ],
      turunBarang: [],
      startDate: '2026-12-28',
      endDate: '2026-12-28',
      today: '2026-12-28',
      grupFilter: 'G1',
    };

    const csvRes = await fetch(`${BASE}/api/reports/csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Beras 5Kg'));
    assert.ok(csvText.includes('Filter Grup;Grup 1'));

    const pdfRes = await fetch(`${BASE}/api/reports/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBuf = new Uint8Array(await pdfRes.arrayBuffer());
    assert.ok(pdfBuf.length > 500);
    assert.equal(String.fromCharCode(...pdfBuf.slice(0, 4)), '%PDF');
  });

  await test('POST /api/stock/alerts mengembalikan daftar minus & stok rendah', async () => {
    const res = await fetch(`${BASE}/api/stock/alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ id: '1', name: 'Gula', sys_pkg: 1, sys_frc: 0, avail_pkg: 1, avail_frc: 0 }],
        checks: [],
        today: '2026-12-28',
        lowStockPkgThreshold: 2,
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.lowStockItems.length, 1);
  });

  console.log(`Semua ${passed} uji server Node.js & API lolos!`);
} finally {
  server.close();
}
