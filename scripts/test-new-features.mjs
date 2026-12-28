import assert from 'node:assert/strict';
import {
  formatGrupLabel,
  formatGrupShort,
  getStatusShortLabel,
  formatTimestampID,
} from '../src/lib/format.js';
import {
  buildImportTemplateCsv,
  parseAndValidateCsvImport,
} from '../src/lib/importCsv.js';
import {
  mergeOfflineChecksIntoList,
  upsertQueueEntry,
} from '../src/lib/offlineQueue.js';
import { buildItemChangeHistory } from '../src/lib/stockHistory.js';
import { analyzeStockAlerts } from '../src/lib/lowStock.js';
import {
  buildLaporanFilename,
  buildLaporanModel,
} from '../src/lib/laporan.js';
import { buildLaporanCsv } from '../src/lib/laporanCsv.js';
import { buildLaporanPdfBytes } from '../src/lib/laporanPdf.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

test('format display labels tidak kriptik', () => {
  assert.equal(formatGrupLabel('G1'), 'Grup 1');
  assert.equal(formatGrupLabel('RBT'), 'Grup RBT (Cek Senin)');
  assert.equal(formatGrupLabel(null), 'Tanpa Grup');
  assert.equal(formatGrupShort('G3'), 'Grup 3');
  assert.equal(getStatusShortLabel({ type: 'pas' }), 'Pas');
  assert.equal(getStatusShortLabel({ type: 'minus' }), 'Minus');
  assert.equal(getStatusShortLabel({ type: 'lebih' }), 'Lebih');
  assert.ok(formatTimestampID('2026-12-28T07:30:00.000Z').includes('2026'));
});

test('validasi import CSV mendeteksi baris valid, update, baru, dan baris error', () => {
  const existing = [
    { id: '1', code: '100201', name: 'Minyak Goreng 1L' },
  ];
  const csv = [
    'Kode;Nama Barang;Grup;Stok PKG;Stok FRC;Available PKG;Available FRC',
    '100201;Minyak Goreng 1L;G1;12;3;10;3',
    '100202;Gula Pasir 1Kg;G2;8;0;8;0',
    ';;G1;5;0;5;0',
    '100203;Beras 5Kg;G1;-4;abc;5;0',
    '100204;Teh Celup;G99;3;1;3;1',
    '100202;Duplikat Gula;G2;1;0;1;0',
  ].join('\n');

  const res = parseAndValidateCsvImport(csv, existing);
  assert.equal(res.error, '');
  assert.equal(res.totalDataRows, 6);
  assert.equal(res.validRows.length, 2);
  assert.equal(res.matchedRows.length, 1);
  assert.equal(res.newRows.length, 1);
  assert.equal(res.errorRows.length, 4);
  assert.equal(res.errorRows[0].rowNumber, 4);
  assert.equal(res.errorRows[1].rowNumber, 5);
  assert.equal(res.errorRows[2].rowNumber, 6);
  assert.equal(res.errorRows[3].rowNumber, 7);

  const tpl = buildImportTemplateCsv();
  assert.ok(tpl.includes('Nama Barang'));
});

test('offline queue deduplikasi per item+tanggal dan overlay ke daftar checks', () => {
  let q = [];
  q = upsertQueueEntry(q, {
    item_id: 'i1',
    item_name: 'Kopi',
    check_date: '2026-12-28',
    phys_pkg: 5,
    phys_frc: 1,
    sys_pkg: 5,
    sys_frc: 2,
  });
  q = upsertQueueEntry(q, {
    item_id: 'i1',
    item_name: 'Kopi',
    check_date: '2026-12-28',
    phys_pkg: 5,
    phys_frc: 2,
    sys_pkg: 5,
    sys_frc: 2,
  });
  assert.equal(q.length, 1);
  assert.equal(q[0].phys_frc, 2);

  const serverChecks = [
    { id: 'c1', item_id: 'i1', check_date: '2026-12-28', phys_pkg: 4, phys_frc: 0, sys_pkg: 5, sys_frc: 2 },
    { id: 'c2', item_id: 'i2', check_date: '2026-12-27', phys_pkg: 3, phys_frc: 0, sys_pkg: 3, sys_frc: 0 },
  ];
  const merged = mergeOfflineChecksIntoList(serverChecks, q);
  assert.equal(merged.length, 2);
  const todayItem1 = merged.find((c) => c.item_id === 'i1');
  assert.equal(todayItem1.phys_pkg, 5);
  assert.equal(todayItem1.phys_frc, 2);
  assert.equal(todayItem1._offlinePending, true);
});

test('riwayat perubahan stok menggabungkan log lokal dan checks server', () => {
  const local = [
    {
      id: 'h1',
      itemId: 'i1',
      action: 'edit_stok',
      actor: 'admin@gudang.id',
      timestamp: '2026-12-28T09:15:00.000Z',
      fromPkg: 10,
      fromFrc: 2,
      toPkg: 12,
      toFrc: 0,
    },
  ];
  const checks = [
    {
      id: 'c1',
      item_id: 'i1',
      check_date: '2026-12-27',
      sys_pkg: 10,
      sys_frc: 2,
      phys_pkg: 9,
      phys_frc: 2,
    },
  ];
  const hist = buildItemChangeHistory({
    itemId: 'i1',
    localHistory: local,
    checks,
    actorFallback: 'admin@gudang.id',
  });
  assert.equal(hist.length, 2);
  assert.equal(hist[0].action, 'edit_stok');
  assert.equal(hist[0].actor, 'admin@gudang.id');
  assert.equal(hist[0].fromPkg, 10);
  assert.equal(hist[0].toPkg, 12);
  assert.equal(hist[1].action, 'cek_fisik');
});

test('peringatan stok minus dan stok rendah bekerja akurat', () => {
  const items = [
    { id: 'a', name: 'Item Aman', sys_pkg: 10, sys_frc: 0, avail_pkg: 10, avail_frc: 0 },
    { id: 'b', name: 'Item Minus', sys_pkg: 5, sys_frc: 0, avail_pkg: 5, avail_frc: 0 },
    { id: 'c', name: 'Item Rendah', sys_pkg: 1, sys_frc: 2, avail_pkg: 1, avail_frc: 2 },
    { id: 'd', name: 'Item Habis', sys_pkg: 0, sys_frc: 0, avail_pkg: 0, avail_frc: 0 },
  ];
  const checks = [
    { id: 'c1', item_id: 'b', check_date: '2026-12-28', sys_pkg: 5, sys_frc: 0, phys_pkg: 3, phys_frc: 0 },
  ];
  const alerts = analyzeStockAlerts({
    items,
    checks,
    today: '2026-12-28',
    lowStockPkgThreshold: 2,
  });
  assert.equal(alerts.minusItems.length, 1);
  assert.equal(alerts.minusItems[0].item.id, 'b');
  assert.equal(alerts.lowStockItems.length, 2);
  assert.equal(alerts.lowStockItems[0].item.id, 'd'); // habis duluan
  assert.equal(alerts.lowStockItems[1].item.id, 'c');
});

test('export laporan PDF dan CSV mendukung filter per grup tanpa merusak mode semua grup', () => {
  const items = [
    { id: 'i1', code: 'A01', name: 'Barang Grup 1', grup: 'G1', pegangan: true },
    { id: 'i2', code: 'A02', name: 'Barang Grup 2', grup: 'G2', pegangan: true },
  ];
  const checks = [
    { id: 'c1', item_id: 'i1', check_date: '2026-12-28', sys_pkg: 5, sys_frc: 0, phys_pkg: 4, phys_frc: 0 },
    { id: 'c2', item_id: 'i2', check_date: '2026-12-28', sys_pkg: 5, sys_frc: 0, phys_pkg: 6, phys_frc: 0 },
  ];

  const modelG1 = buildLaporanModel({
    checks,
    items,
    turunBarang: [],
    startDate: '2026-12-28',
    endDate: '2026-12-28',
    today: '2026-12-28',
    grupFilter: 'G1',
  });
  assert.equal(modelG1.summary.totalCek, 1);
  assert.equal(modelG1.selisihRows.length, 1);
  assert.equal(modelG1.selisihRows[0].name, 'Barang Grup 1');
  assert.equal(modelG1.meta.grupFilterLabel, 'Grup 1');

  assert.equal(
    buildLaporanFilename('2026-12-28', '2026-12-28', 'pdf', 'G1'),
    'laporan-cek-stok_2026-12-28_sampai_2026-12-28_g1.pdf'
  );
  assert.equal(
    buildLaporanFilename('2026-12-28', '2026-12-28', 'pdf', 'ALL'),
    'laporan-cek-stok_2026-12-28_sampai_2026-12-28.pdf'
  );

  const csv = buildLaporanCsv(modelG1);
  assert.ok(csv.includes('Filter Grup;Grup 1'));
  assert.ok(csv.includes('Barang Grup 1'));
  assert.ok(!csv.includes('Barang Grup 2'));

  const pdfBytes = buildLaporanPdfBytes(modelG1);
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 500);
});

console.log(`Semua ${passed} uji fitur baru lolos!`);
