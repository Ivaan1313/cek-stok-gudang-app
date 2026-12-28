import assert from 'node:assert/strict';
import { hitungGrupHariIni } from '../src/lib/grup.js';
import { buildWajibSignature, hitungDaftarWajib } from '../src/lib/wajib.js';

function idsOf(list) {
  return list.map((entry) => entry.item.id);
}

function makeItem(id, { grup = null, createdAt = '2026-12-27T08:00:00Z', pegangan = true } = {}) {
  return {
    id,
    code: `KODE-${id.toUpperCase()}`,
    name: `Produk Sintetis ${id.toUpperCase()}`,
    grup,
    pegangan,
    sys_pkg: 10,
    sys_frc: 0,
    avail_pkg: 10,
    avail_frc: 0,
    created_at: createdAt,
  };
}

function makeCheck(itemId, checkDate, { physPkg = 10, physFrc = 0, sysPkg = 10, sysFrc = 0 } = {}) {
  return {
    id: `chk-${itemId}-${checkDate}`,
    item_id: itemId,
    check_date: checkDate,
    phys_pkg: physPkg,
    phys_frc: physFrc,
    sys_pkg: sysPkg,
    sys_frc: sysFrc,
  };
}

const ANCHOR = '2026-12-28'; // Senin

// 1. Anchor Senin 2026-12-28 G1 jumlah 3 -> Selasa 2026-12-29 G2 (rotasi tidak geser karena sisa)
{
  const items = [
    makeItem('g1a', { grup: 'G1' }),
    makeItem('g2a', { grup: 'G2' }),
    makeItem('rbt1', { grup: 'RBT' }),
  ];

  const grupSenin = hitungGrupHariIni('2026-12-28', ANCHOR, 1, 3);
  const grupSelasa = hitungGrupHariIni('2026-12-29', ANCHOR, 1, 3);
  assert.equal(grupSenin, 'G1');
  assert.equal(grupSelasa, 'G2');

  const resSenin = hitungDaftarWajib({
    scopeItems: items,
    checks: [],
    wajibRows: [],
    today: '2026-12-28',
    grupHariIni: grupSenin,
  });
  assert.deepEqual(idsOf(resSenin.todayGroupList), ['g1a', 'rbt1']);

  // Tidak ada yang dicek Senin -> Selasa tetap G2, g1a & rbt1 masuk sisa
  const resSelasa = hitungDaftarWajib({
    scopeItems: items,
    checks: [],
    wajibRows: resSenin.rowsToRecord,
    today: '2026-12-29',
    grupHariIni: grupSelasa,
  });
  assert.equal(resSelasa.grupHariIni, 'G2');
  assert.deepEqual(idsOf(resSelasa.sisaList), ['g1a', 'rbt1']);
  assert.equal(resSelasa.sisaRbtCount, 1);
  assert.deepEqual(idsOf(resSelasa.todayGroupList), ['g2a']);
  assert.equal(resSelasa.badgePriorityCount, 2);
}

// 2. Siklus RBT mingguan:
//    - Senin: semua RBT scope masuk daftar
//    - Selasa: RBT yang belum kecek Senin jadi sisa, yang sudah kecek Senin tidak
//    - Senin berikutnya: semua RBT wajib lagi (tidak jadi sisa dari minggu lalu)
{
  const items = [
    makeItem('g1', { grup: 'G1' }),
    makeItem('g2', { grup: 'G2' }),
    makeItem('g3', { grup: 'G3' }),
    makeItem('rbt-done', { grup: 'RBT' }),
    makeItem('rbt-miss', { grup: 'RBT' }),
  ];

  // Senin 2026-12-28 (G1 + RBT)
  const mon = hitungDaftarWajib({
    scopeItems: items,
    checks: [],
    wajibRows: [],
    today: '2026-12-28',
    grupHariIni: hitungGrupHariIni('2026-12-28', ANCHOR, 1, 3),
  });
  assert.equal(mon.isMonday, true);
  assert.equal(mon.todayGroupHasRbt, true);
  assert.deepEqual(idsOf(mon.todayGroupList), ['g1', 'rbt-done', 'rbt-miss']);
  assert.deepEqual(
    mon.rowsToRecord.map((r) => `${r.item_id}:${r.alasan}`),
    ['g1:grup', 'rbt-done:rbt', 'rbt-miss:rbt']
  );

  // User cek g1 & rbt-done pada Senin (Pas); rbt-miss belum dicek
  const checksAfterMon = [
    makeCheck('g1', '2026-12-28'),
    makeCheck('rbt-done', '2026-12-28'),
  ];

  // Selasa 2026-12-29 (G2): hanya rbt-miss yang jadi sisa RBT
  const tue = hitungDaftarWajib({
    scopeItems: items,
    checks: checksAfterMon,
    wajibRows: mon.rowsToRecord,
    today: '2026-12-29',
    grupHariIni: hitungGrupHariIni('2026-12-29', ANCHOR, 1, 3),
  });
  assert.deepEqual(idsOf(tue.sisaList), ['rbt-miss']);
  assert.equal(tue.sisaList[0].sisaInfo.isRbt, true);
  assert.equal(tue.sisaList[0].sisaInfo.tanggal, '2026-12-28');
  assert.equal(tue.sisaRbtCount, 1);
  assert.deepEqual(idsOf(tue.todayGroupList), ['g2']);
  assert.equal(tue.wajibTotal, 2); // rbt-miss (sisa) + g2

  // Rabu 2026-12-30: rbt-miss masih belum dicek -> tetap sisa RBT
  const wedWajib = [...mon.rowsToRecord, ...tue.rowsToRecord];
  const checksAfterTue = [...checksAfterMon, makeCheck('g2', '2026-12-29')];
  const wed = hitungDaftarWajib({
    scopeItems: items,
    checks: checksAfterTue,
    wajibRows: wedWajib,
    today: '2026-12-30',
    grupHariIni: hitungGrupHariIni('2026-12-30', ANCHOR, 1, 3),
  });
  assert.deepEqual(idsOf(wed.sisaList), ['rbt-miss']);
  assert.equal(wed.sisaList[0].sisaInfo.tanggal, '2026-12-28');
  assert.deepEqual(idsOf(wed.todayGroupList), ['g3']);

  // Senin berikutnya 2027-01-04 (G3 + RBT): semua RBT wajib lagi, rbt-miss TIDAK masuk sisa
  const nextMon = hitungDaftarWajib({
    scopeItems: items,
    checks: [...checksAfterTue, makeCheck('g3', '2026-12-30')],
    wajibRows: [...wedWajib, ...wed.rowsToRecord],
    today: '2027-01-04',
    grupHariIni: hitungGrupHariIni('2027-01-04', ANCHOR, 1, 3),
  });
  assert.equal(nextMon.isMonday, true);
  assert.deepEqual(idsOf(nextMon.sisaList), []);
  assert.deepEqual(idsOf(nextMon.todayGroupList), ['g3', 'rbt-done', 'rbt-miss']);

  // User baru mulai Selasa tanpa baris cek_wajib Senin -> RBT tidak banjir jadi sisa
  const freshTue = hitungDaftarWajib({
    scopeItems: items,
    checks: [],
    wajibRows: [],
    today: '2026-12-29',
    grupHariIni: 'G2',
  });
  assert.deepEqual(idsOf(freshTue.sisaList), []);
  assert.deepEqual(idsOf(freshTue.todayGroupList), ['g2']);

  // Baris rbt minggu lalu tidak jadi sisa pada Selasa minggu berikutnya jika Senin terlewat
  const nextTueSkippedMon = hitungDaftarWajib({
    scopeItems: items,
    checks: [...checksAfterTue, makeCheck('g3', '2026-12-30')],
    wajibRows: [...wedWajib, ...wed.rowsToRecord],
    today: '2027-01-05',
    grupHariIni: hitungGrupHariIni('2027-01-05', ANCHOR, 1, 3),
  });
  assert.deepEqual(idsOf(nextTueSkippedMon.sisaList), []);
}

// 3. Item grup Senin belum kecek -> Selasa sisa; sudah kecek Selasa -> Rabu tidak sisa lagi
//    + Baris grup lintas minggu tetap jadi sisa sampai kecek
{
  const items = [
    makeItem('g1-miss', { grup: 'G1' }),
    makeItem('g2-item', { grup: 'G2' }),
    makeItem('g3-item', { grup: 'G3' }),
  ];

  const wajibMon = [{ item_id: 'g1-miss', tanggal: '2026-12-28', alasan: 'grup' }];

  // Selasa: g1-miss belum kecek -> masuk sisa
  const tue = hitungDaftarWajib({
    scopeItems: items,
    checks: [],
    wajibRows: wajibMon,
    today: '2026-12-29',
    grupHariIni: 'G2',
  });
  assert.deepEqual(idsOf(tue.sisaList), ['g1-miss']);
  assert.equal(tue.sisaList[0].sisaInfo.tanggal, '2026-12-28');
  assert.equal(tue.sisaList[0].sisaInfo.isRbt, false);

  // User cek g1-miss pada Selasa (Pas) -> pindah ke checkedToday dan tetap dihitung progres wajib
  const checksTue = [makeCheck('g1-miss', '2026-12-29')];
  const tueAfterCheck = hitungDaftarWajib({
    scopeItems: items,
    checks: checksTue,
    wajibRows: wajibMon,
    today: '2026-12-29',
    grupHariIni: 'G2',
  });
  assert.deepEqual(idsOf(tueAfterCheck.sisaList), []);
  assert.deepEqual(idsOf(tueAfterCheck.checkedTodayList), ['g1-miss']);
  assert.equal(tueAfterCheck.checkedTodayList[0].isOutside, false);
  assert.equal(tueAfterCheck.wajibTotal, 2); // g1-miss + g2-item
  assert.equal(tueAfterCheck.wajibCheckedCount, 1);
  assert.equal(tueAfterCheck.badgePriorityCount, 0);

  // Rabu: g1-miss sudah kecek Selasa -> tidak sisa lagi
  const wed = hitungDaftarWajib({
    scopeItems: items,
    checks: checksTue,
    wajibRows: wajibMon,
    today: '2026-12-30',
    grupHariIni: 'G3',
  });
  assert.deepEqual(idsOf(wed.sisaList), []);
  assert.deepEqual(idsOf(wed.todayGroupList), ['g3-item']);

  // Lintas minggu: jika g1-miss TIDAK dicek sama sekali, Senin berikutnya tetap sisa!
  const nextMonUnchecked = hitungDaftarWajib({
    scopeItems: items,
    checks: [],
    wajibRows: wajibMon,
    today: '2027-01-04',
    grupHariIni: 'G3',
  });
  assert.deepEqual(idsOf(nextMonUnchecked.sisaList), ['g1-miss']);
}

// 4. Selisih cek Senin -> Selasa prioritas paling duluan; belum kecek Selasa -> Rabu tetap prioritas
{
  const items = [
    makeItem('diff-item', { grup: 'G1' }),
    makeItem('g2-item', { grup: 'G2' }),
    makeItem('g3-item', { grup: 'G3' }),
  ];

  // Cek Senin selisih (fisik 8 vs sistem 10)
  const checksMonDiff = [
    makeCheck('diff-item', '2026-12-28', { physPkg: 8, sysPkg: 10 }),
  ];

  const tue = hitungDaftarWajib({
    scopeItems: items,
    checks: checksMonDiff,
    wajibRows: [],
    today: '2026-12-29',
    grupHariIni: 'G2',
  });
  assert.deepEqual(idsOf(tue.priorityList), ['diff-item']);
  assert.deepEqual(idsOf(tue.sisaList), []);
  assert.deepEqual(idsOf(tue.todayGroupList), ['g2-item']);
  assert.equal(tue.badgePriorityCount, 1);

  // Belum dicek Selasa (g2-item sudah dicek Selasa) -> Rabu diff-item tetap prioritas paling duluan (tidak duplikat ke sisa)
  const checksAfterTue = [...checksMonDiff, makeCheck('g2-item', '2026-12-29')];
  const wed = hitungDaftarWajib({
    scopeItems: items,
    checks: checksAfterTue,
    wajibRows: tue.rowsToRecord,
    today: '2026-12-30',
    grupHariIni: 'G3',
  });
  assert.deepEqual(idsOf(wed.priorityList), ['diff-item']);
  assert.deepEqual(idsOf(wed.sisaList), []);
  assert.deepEqual(idsOf(wed.todayGroupList), ['g3-item']);

  // Setelah diff-item & g3-item dicek Rabu dan Pas -> Kamis bersih dari prioritas & sisa
  const thu = hitungDaftarWajib({
    scopeItems: items,
    checks: [
      ...checksAfterTue,
      makeCheck('diff-item', '2026-12-30'),
      makeCheck('g3-item', '2026-12-30'),
    ],
    wajibRows: [...tue.rowsToRecord, ...wed.rowsToRecord],
    today: '2026-12-31',
    grupHariIni: 'G1',
  });
  assert.deepEqual(idsOf(thu.priorityList), []);
  assert.deepEqual(idsOf(thu.sisaList), []);
}

// 5. Urutan a < b < c < d dan tidak ada dobel; progres menghitung unik
{
  const items = [
    // Item A: selisih DAN masuk grup hari ini G2 DAN punya baris sisa -> hanya muncul sekali di (a) Prioritas
    makeItem('item-a', { grup: 'G2', createdAt: '2026-12-01T00:00:00Z' }),
    // Item B: sisa dari kemarin DAN masuk grup hari ini G2 DAN lama tidak dicek -> hanya muncul sekali di (b) Sisa
    makeItem('item-b', { grup: 'G2', createdAt: '2026-12-01T00:00:00Z' }),
    // Item C: grup hari ini G2 -> muncul di (c) Grup Hari Ini
    makeItem('item-c', { grup: 'G2', createdAt: '2026-12-01T00:00:00Z' }),
    // Item D: grup lain G3, cek terakhir >7 hari lalu -> muncul di (d) Tertinggal
    makeItem('item-d', { grup: 'G3', createdAt: '2026-12-01T00:00:00Z' }),
    // Item E: grup lain G3, baru dicek kemarin (Pas) -> di luar daftar
    makeItem('item-e', { grup: 'G3', createdAt: '2026-12-01T00:00:00Z' }),
    // Item F: selisih kemarin TAPI sudah dicek hari ini -> pindah ke Sudah dicek & masuk progres
    makeItem('item-f', { grup: 'G2', createdAt: '2026-12-01T00:00:00Z' }),
  ];

  const checks = [
    makeCheck('item-a', '2026-12-28', { physPkg: 9, sysPkg: 10 }), // selisih
    makeCheck('item-d', '2026-12-18'), // 11 hari lalu (>7)
    makeCheck('item-e', '2026-12-28'), // pas kemarin
    makeCheck('item-f', '2026-12-28', { physPkg: 7, sysPkg: 10 }), // selisih kemarin
    makeCheck('item-f', '2026-12-29'), // sudah dicek hari ini
  ];

  const wajibRows = [
    { item_id: 'item-a', tanggal: '2026-12-25', alasan: 'grup' },
    { item_id: 'item-b', tanggal: '2026-12-28', alasan: 'grup' },
  ];

  const res = hitungDaftarWajib({
    scopeItems: items,
    checks,
    wajibRows,
    today: '2026-12-29',
    grupHariIni: 'G2',
  });

  assert.deepEqual(idsOf(res.priorityList), ['item-a']);
  assert.deepEqual(idsOf(res.sisaList), ['item-b']);
  assert.deepEqual(idsOf(res.todayGroupList), ['item-c']);
  assert.deepEqual(idsOf(res.tertinggalList), ['item-d']);
  assert.deepEqual(idsOf(res.checkedTodayList), ['item-f']);
  assert.deepEqual(idsOf(res.outsideList), ['item-e']);

  // Tidak ada item yang dobel antar kategori
  const allDisplayed = [
    ...idsOf(res.priorityList),
    ...idsOf(res.sisaList),
    ...idsOf(res.todayGroupList),
    ...idsOf(res.tertinggalList),
    ...idsOf(res.checkedTodayList),
    ...idsOf(res.outsideList),
  ];
  assert.equal(new Set(allDisplayed).size, items.length);
  assert.equal(allDisplayed.length, items.length);

  // Total wajib unik: a + b + c + d + f = 5; sudah dicek wajib: f = 1
  assert.equal(res.wajibTotal, 5);
  assert.equal(res.wajibCheckedCount, 1);
  assert.equal(res.extraCheckedCount, 0);
  // Badge prioritas = prioritas selisih (1) + sisa (1) = 2
  assert.equal(res.badgePriorityCount, 2);
}

// 6. Akhir pekan: tidak ada grup hari ini dan tidak ada RBT baru, tetapi prioritas + sisa + tertinggal tetap tampil
{
  const items = [
    makeItem('selisih', { grup: 'G1' }),
    makeItem('sisa-g1', { grup: 'G1' }),
    makeItem('rbt-sisa', { grup: 'RBT' }),
    makeItem('tertinggal', { grup: 'G2', createdAt: '2026-12-01T00:00:00Z' }),
    makeItem('biasa', { grup: 'G3' }),
  ];

  const resSabtu = hitungDaftarWajib({
    scopeItems: items,
    checks: [
      makeCheck('selisih', '2027-01-01', { physPkg: 5, sysPkg: 10 }),
      makeCheck('biasa', '2027-01-01'),
    ],
    wajibRows: [
      { item_id: 'sisa-g1', tanggal: '2026-12-28', alasan: 'grup' },
      { item_id: 'rbt-sisa', tanggal: '2026-12-28', alasan: 'rbt' },
    ],
    today: '2027-01-02', // Sabtu
    grupHariIni: hitungGrupHariIni('2027-01-02', ANCHOR, 1, 3),
  });

  assert.equal(resSabtu.isWeekend, true);
  assert.equal(resSabtu.grupHariIni, null);
  assert.deepEqual(idsOf(resSabtu.todayGroupList), []);
  assert.deepEqual(idsOf(resSabtu.priorityList), ['selisih']);
  assert.deepEqual(idsOf(resSabtu.sisaList), ['sisa-g1', 'rbt-sisa']);
  assert.deepEqual(idsOf(resSabtu.tertinggalList), ['tertinggal']);
  assert.deepEqual(idsOf(resSabtu.outsideList), ['biasa']);
  assert.equal(resSabtu.wajibTotal, 4);
}

// 7. Mode tanpa grup sama sekali & nonScopeItems (pegangan) & signature stabil
{
  const scopeItems = [
    makeItem('u1', { grup: null }),
    makeItem('u2', { grup: null }),
    makeItem('u3', { grup: null }),
  ];
  const nonScopeItems = [
    makeItem('non1', { grup: null, pegangan: false }),
  ];

  const res = hitungDaftarWajib({
    scopeItems,
    nonScopeItems,
    checks: [
      makeCheck('u2', '2026-12-28', { physPkg: 4, sysPkg: 10 }), // selisih
      makeCheck('u3', '2026-12-29'), // dicek hari ini
      makeCheck('non1', '2026-12-29'), // di luar scope dicek hari ini
    ],
    wajibRows: null,
    today: '2026-12-29',
    grupHariIni: 'G2',
  });

  assert.equal(res.hasGroupedItems, false);
  assert.deepEqual(idsOf(res.priorityList), ['u2']);
  assert.deepEqual(idsOf(res.regularList), ['u1', 'u3']);
  assert.deepEqual(idsOf(res.outsideList), ['non1']);
  assert.equal(res.wajibTotal, 3);
  assert.equal(res.wajibCheckedCount, 1);
  assert.equal(res.extraCheckedCount, 1);
  assert.equal(res.badgePriorityCount, 1);

  // Signature tidak bergantung urutan array
  const sig1 = buildWajibSignature('2026-12-29', [
    { item_id: 'b', alasan: 'rbt' },
    { item_id: 'a', alasan: 'grup' },
  ]);
  const sig2 = buildWajibSignature('2026-12-29', [
    { item_id: 'a', alasan: 'grup' },
    { item_id: 'b', alasan: 'rbt' },
  ]);
  assert.equal(sig1, sig2);
}

console.log('Semua uji daftar wajib & RBT lolos!');
