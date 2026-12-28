import assert from 'node:assert/strict';
import {
  GRUP_RBT,
  awalMingguSenin,
  bagiGrup,
  grupHariKerjaBerikutnya,
  hitungGrupHariIni,
  isAkhirPekan,
  isMingguKerjaSama,
  isRbtGrup,
  isSenin,
  isTertinggal,
  normalizeGrupCode,
  selisihHariKalender,
  selisihHariKerja,
} from '../src/lib/grup.js';

function countByGrup(assignments) {
  const counts = {};
  for (const { grup } of assignments) {
    counts[grup] = (counts[grup] || 0) + 1;
  }
  return counts;
}

// 1. Uji bagiGrup: 338 item dibagi 3 grup -> 113 / 113 / 112
{
  const items338 = Array.from({ length: 338 }, (_, i) => ({
    id: `id-${i + 1}`,
    code: `SKU-${String(338 - i).padStart(4, '0')}`,
    name: `Contoh Barang ${i + 1}`,
  }));
  const res = bagiGrup(items338, 3);
  assert.equal(res.length, 338);
  assert.deepEqual(countByGrup(res), { G1: 113, G2: 113, G3: 112 });
  // Pastikan urutan berdasarkan code menaik
  assert.equal(res[0].item.code, 'SKU-0001');
  assert.equal(res[0].grup, 'G1');
  assert.equal(res[112].grup, 'G1');
  assert.equal(res[113].grup, 'G2');
  assert.equal(res[225].grup, 'G2');
  assert.equal(res[226].grup, 'G3');
  assert.equal(res[337].item.code, 'SKU-0338');
  assert.equal(res[337].grup, 'G3');
}

// 2. Uji bagiGrup: 10 item dibagi 3 grup -> 4 / 3 / 3
{
  const items10 = Array.from({ length: 10 }, (_, i) => ({
    id: `it-${i + 1}`,
    code: `A-${String(i + 1).padStart(2, '0')}`,
    name: `Item ${i + 1}`,
  }));
  const res = bagiGrup(items10, 3);
  assert.equal(res.length, 10);
  assert.deepEqual(countByGrup(res), { G1: 4, G2: 3, G3: 3 });
}

// 3. Uji bagiGrup: urutan code dulu (tanpa code di belakang) lalu name
{
  const mixed = [
    { id: '1', code: null, name: 'Zebra' },
    { id: '2', code: 'B-02', name: 'Beta' },
    { id: '3', code: '', name: 'Alpha Tanpa Kode' },
    { id: '4', code: 'A-01', name: 'Satu' },
    { id: '5', code: 'A-01', name: 'Dua' },
    { id: '6', code: '   ', name: 'Mid Tanpa Kode' },
  ];
  const res = bagiGrup(mixed, 2);
  assert.deepEqual(
    res.map((r) => r.item.id),
    ['5', '4', '2', '3', '6', '1']
  );
  assert.deepEqual(
    res.map((r) => r.grup),
    ['G1', 'G1', 'G1', 'G2', 'G2', 'G2']
  );
}

// 4. Uji bagiGrup: array kosong & jumlah item lebih sedikit dari jumlah grup
{
  assert.deepEqual(bagiGrup([], 3), []);
  const twoItems = [
    { id: '1', code: 'C1', name: 'Satu' },
    { id: '2', code: 'C2', name: 'Dua' },
  ];
  const res = bagiGrup(twoItems, 5);
  assert.deepEqual(countByGrup(res), { G1: 1, G2: 1 });
}

// 5. Uji rotasi hari kerja maju: anchor Senin 2026-12-28 G1 jumlah 3
{
  const anchor = '2026-12-28'; // Senin
  assert.equal(isAkhirPekan('2026-12-28'), false);
  assert.equal(isAkhirPekan('2027-01-02'), true); // Sabtu
  assert.equal(isAkhirPekan('2027-01-03'), true); // Minggu

  assert.equal(selisihHariKerja(anchor, '2026-12-28'), 0);
  assert.equal(selisihHariKerja(anchor, '2026-12-29'), 1);
  assert.equal(selisihHariKerja(anchor, '2026-12-30'), 2);
  assert.equal(selisihHariKerja(anchor, '2026-12-31'), 3);
  assert.equal(selisihHariKerja(anchor, '2027-01-01'), 4);
  assert.equal(selisihHariKerja(anchor, '2027-01-04'), 5);

  assert.equal(hitungGrupHariIni('2026-12-28', anchor, 1, 3), 'G1'); // Senin
  assert.equal(hitungGrupHariIni('2026-12-29', anchor, 1, 3), 'G2'); // Selasa
  assert.equal(hitungGrupHariIni('2026-12-30', anchor, 1, 3), 'G3'); // Rabu
  assert.equal(hitungGrupHariIni('2026-12-31', anchor, 1, 3), 'G1'); // Kamis
  assert.equal(hitungGrupHariIni('2027-01-01', anchor, 1, 3), 'G2'); // Jumat
  assert.equal(hitungGrupHariIni('2027-01-02', anchor, 1, 3), null); // Sabtu
  assert.equal(hitungGrupHariIni('2027-01-03', anchor, 1, 3), null); // Minggu
  assert.equal(hitungGrupHariIni('2027-01-04', anchor, 1, 3), 'G3'); // Senin

  // Hari kerja berikutnya dari Sabtu & Minggu
  assert.deepEqual(grupHariKerjaBerikutnya('2027-01-02', anchor, 1, 3), {
    tanggal: '2027-01-04',
    grup: 'G3',
  });
  assert.deepEqual(grupHariKerjaBerikutnya('2027-01-03', anchor, 1, 3), {
    tanggal: '2027-01-04',
    grup: 'G3',
  });
}

// 6. Uji rotasi mundur sebelum anchor: Senin 2026-12-28 G1 jumlah 3
{
  const anchor = '2026-12-28';
  assert.equal(selisihHariKerja(anchor, '2026-12-25'), -1); // Jumat
  assert.equal(selisihHariKerja(anchor, '2026-12-24'), -2); // Kamis
  assert.equal(selisihHariKerja(anchor, '2026-12-23'), -3); // Rabu
  assert.equal(selisihHariKerja(anchor, '2026-12-22'), -4); // Selasa
  assert.equal(selisihHariKerja(anchor, '2026-12-21'), -5); // Senin

  assert.equal(hitungGrupHariIni('2026-12-27', anchor, 1, 3), null); // Minggu
  assert.equal(hitungGrupHariIni('2026-12-26', anchor, 1, 3), null); // Sabtu
  assert.equal(hitungGrupHariIni('2026-12-25', anchor, 1, 3), 'G3'); // Jumat
  assert.equal(hitungGrupHariIni('2026-12-24', anchor, 1, 3), 'G2'); // Kamis
  assert.equal(hitungGrupHariIni('2026-12-23', anchor, 1, 3), 'G1'); // Rabu
  assert.equal(hitungGrupHariIni('2026-12-22', anchor, 1, 3), 'G3'); // Selasa
  assert.equal(hitungGrupHariIni('2026-12-21', anchor, 1, 3), 'G2'); // Senin
}

// 7. Uji anchor kosong & anchor grup bukan 1
{
  assert.equal(hitungGrupHariIni('2026-12-28', null, 1, 3), 'G1');
  assert.equal(hitungGrupHariIni('2027-01-02', null, 1, 3), null);
  assert.equal(hitungGrupHariIni('2026-12-28', '2026-12-28', 2, 5), 'G2');
  assert.equal(hitungGrupHariIni('2026-12-29', '2026-12-28', 'G2', 5), 'G3');
  assert.equal(hitungGrupHariIni('2026-12-25', '2026-12-28', 2, 5), 'G1');
  assert.equal(hitungGrupHariIni('2026-12-24', '2026-12-28', 2, 5), 'G5');
}

// 8. Uji isTertinggal (batas default 7 hari kalender)
{
  const today = '2026-12-28';
  assert.equal(isTertinggal(null, today), true);
  assert.equal(isTertinggal('', today), true);
  assert.equal(isTertinggal('2026-12-28', today), false); // 0 hari
  assert.equal(isTertinggal('2026-12-22', today), false); // 6 hari
  assert.equal(isTertinggal('2026-12-21', today), false); // tepat 7 hari
  assert.equal(isTertinggal('2026-12-20', today), true); // 8 hari (> 7)
  assert.equal(selisihHariKalender('2026-12-25', '2027-01-01'), 7);
  assert.equal(isTertinggal('2026-12-25', '2027-01-01'), false);
  assert.equal(isTertinggal('2026-12-24', '2027-01-01'), true);
  assert.equal(isTertinggal('2026-12-14', today, 14), false); // tepat 14 hari
  assert.equal(isTertinggal('2026-12-13', today, 14), true); // 15 hari
}

// 9. Uji grup khusus RBT: normalizeGrupCode, isRbtGrup, kalender Senin/minggu, bagiGrup tidak mengubah RBT
{
  assert.equal(normalizeGrupCode('RBT'), GRUP_RBT);
  assert.equal(normalizeGrupCode('rbt'), 'RBT');
  assert.equal(normalizeGrupCode('  rbt  '), 'RBT');
  assert.equal(normalizeGrupCode('g1'), 'G1');
  assert.equal(normalizeGrupCode('7'), 'G7');
  assert.equal(normalizeGrupCode('G8'), null);
  assert.equal(normalizeGrupCode(''), null);
  assert.equal(normalizeGrupCode(null), null);

  assert.equal(isRbtGrup('RBT'), true);
  assert.equal(isRbtGrup('rbt'), true);
  assert.equal(isRbtGrup('G1'), false);
  assert.equal(isRbtGrup(null), false);

  assert.equal(isSenin('2026-12-28'), true);
  assert.equal(isSenin('2026-12-29'), false);
  assert.equal(isSenin('2027-01-04'), true);
  assert.equal(awalMingguSenin('2026-12-28'), '2026-12-28');
  assert.equal(awalMingguSenin('2027-01-01'), '2026-12-28');
  assert.equal(awalMingguSenin('2027-01-04'), '2027-01-04');
  assert.equal(isMingguKerjaSama('2026-12-28', '2026-12-29'), true);
  assert.equal(isMingguKerjaSama('2026-12-28', '2027-01-01'), true);
  assert.equal(isMingguKerjaSama('2026-12-28', '2027-01-04'), false);
  assert.equal(isMingguKerjaSama('2026-12-28', '2027-01-05'), false);

  const mixedWithRbt = [
    { id: 'r1', code: 'SKU-001', name: 'Barang RBT A', grup: 'RBT' },
    { id: 'a1', code: 'SKU-002', name: 'Barang Biasa 1', grup: 'G3' },
    { id: 'r2', code: 'SKU-003', name: 'Barang RBT B', grup: 'rbt' },
    { id: 'a2', code: 'SKU-004', name: 'Barang Biasa 2', grup: null },
    { id: 'a3', code: 'SKU-005', name: 'Barang Biasa 3', grup: 'G1' },
    { id: 'a4', code: 'SKU-006', name: 'Barang Biasa 4', grup: 'G2' },
  ];
  const res = bagiGrup(mixedWithRbt, 2);
  assert.equal(res.length, 4);
  assert.deepEqual(
    res.map((r) => r.item.id),
    ['a1', 'a2', 'a3', 'a4']
  );
  assert.deepEqual(countByGrup(res), { G1: 2, G2: 2 });
  // Pastikan item RBT asli tetap tidak diubah
  assert.equal(mixedWithRbt[0].grup, 'RBT');
  assert.equal(mixedWithRbt[2].grup, 'rbt');

  // Jika semua item RBT -> tidak ada assignment
  assert.deepEqual(
    bagiGrup([{ id: 'r1', code: 'SKU-001', name: 'RBT Saja', grup: 'RBT' }], 3),
    []
  );
}

console.log('Semua uji grup cek bergilir lolos!');
