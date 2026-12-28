import assert from 'node:assert/strict';
import {
  NO_LS_LABEL,
  calculateGroupTotals,
  findExistingDraftIndex,
  getHeaderWarnings,
  groupTurunBarangNotes,
  matchItemByName,
  normalizeItemName,
  validateTurunBarangBatch,
  validateTurunBarangRow,
} from '../src/lib/turunBarang.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. 3 item dalam satu LS tersimpan sebagai 3 baris payload dengan LS/pengirim/tanggal sama
test('3 item satu LS menghasilkan 3 baris payload dengan ls_number, sender, note_date sama', () => {
  const draftRows = [
    { key: 'd1', itemId: 'itm-1', itemName: 'Produk Sintetis A', qtyPkg: '10', qtyFrc: '2' },
    { key: 'd2', itemId: 'itm-2', itemName: 'Produk Sintetis B', qtyPkg: '5', qtyFrc: '' },
    { key: 'd3', itemId: null, itemName: '  Produk Sintetis C  ', qtyPkg: '0', qtyFrc: '7' },
  ];

  const res = validateTurunBarangBatch(
    draftRows,
    {
      lsNumber: '  LS-SYN-001  ',
      sender: '  Ekspedisi Contoh  ',
      noteDate: '2026-05-12',
    },
    '2026-05-15'
  );

  assert.equal(res.ok, true);
  assert.equal(res.error, '');
  assert.deepEqual(res.rowErrors, {});
  assert.equal(res.payloads.length, 3);
  assert.deepEqual(res.totals, { itemCount: 3, totalPkg: 15, totalFrc: 9 });

  assert.deepEqual(res.payloads, [
    {
      item_name: 'Produk Sintetis A',
      qty_pkg: 10,
      qty_frc: 2,
      sender: 'Ekspedisi Contoh',
      ls_number: 'LS-SYN-001',
      note_date: '2026-05-12',
    },
    {
      item_name: 'Produk Sintetis B',
      qty_pkg: 5,
      qty_frc: 0,
      sender: 'Ekspedisi Contoh',
      ls_number: 'LS-SYN-001',
      note_date: '2026-05-12',
    },
    {
      item_name: 'Produk Sintetis C',
      qty_pkg: 0,
      qty_frc: 7,
      sender: 'Ekspedisi Contoh',
      ls_number: 'LS-SYN-001',
      note_date: '2026-05-12',
    },
  ]);
});

// 2. Nomor LS, pengirim, dan tanggal kosong tetap boleh simpan (tanggal pakai today) + warning muncul
test('LS dan pengirim kosong tetap lolos validasi, tanggal kosong pakai today', () => {
  const draftRows = [
    { key: 'd1', itemName: 'Item Parsial 1', qtyPkg: '3', qtyFrc: '1' },
  ];

  const res = validateTurunBarangBatch(
    draftRows,
    { lsNumber: '   ', sender: '', noteDate: '' },
    '2026-05-20'
  );

  assert.equal(res.ok, true);
  assert.equal(res.payloads.length, 1);
  assert.deepEqual(res.payloads[0], {
    item_name: 'Item Parsial 1',
    qty_pkg: 3,
    qty_frc: 1,
    sender: null,
    ls_number: null,
    note_date: '2026-05-20',
  });

  assert.ok(getHeaderWarnings('', '').includes('Nomor LS'));
  assert.ok(getHeaderWarnings('', 'Supir A').includes('Nomor LS'));
  assert.ok(getHeaderWarnings('LS-1', '').includes('pengirim'));
  assert.equal(getHeaderWarnings('LS-1', 'Supir A'), '');
});

// 3. Validasi baris 0/0 gagal dan menandai baris serta menyebut nama item
test('validasi baris 0/0 dan input tidak valid gagal dengan pesan menyebut nama item', () => {
  const zeroRow = validateTurunBarangRow({
    itemName: 'Item Nol',
    qtyPkg: '0',
    qtyFrc: '0',
  });
  assert.equal(zeroRow.ok, false);

  const emptyQtyRow = validateTurunBarangRow({
    itemName: 'Item Kosong',
    qtyPkg: '',
    qtyFrc: '',
  });
  assert.equal(emptyQtyRow.ok, false);

  const negRow = validateTurunBarangRow({
    itemName: 'Item Negatif',
    qtyPkg: '-2',
    qtyFrc: '1',
  });
  assert.equal(negRow.ok, false);

  const fracRow = validateTurunBarangRow({
    itemName: 'Item Pecahan',
    qtyPkg: '1.5',
    qtyFrc: '0',
  });
  assert.equal(fracRow.ok, false);

  const batchRes = validateTurunBarangBatch(
    [
      { key: 'r1', itemName: 'Item Bagus', qtyPkg: '4', qtyFrc: '0' },
      { key: 'r2', itemName: 'Item Nol Semua', qtyPkg: '0', qtyFrc: '' },
      { key: 'r3', itemName: 'Item Huruf', qtyPkg: 'abc', qtyFrc: '2' },
    ],
    { lsNumber: 'LS-SYN-002', sender: 'Pengirim X', noteDate: '2026-05-15' },
    '2026-05-15'
  );

  assert.equal(batchRes.ok, false);
  assert.deepEqual(batchRes.payloads, []);
  assert.equal(batchRes.rowErrors.r1, undefined);
  assert.ok(batchRes.rowErrors.r2);
  assert.ok(batchRes.rowErrors.r3);
  assert.equal(batchRes.invalidRows.length, 2);
  assert.ok(batchRes.error.includes('Item Nol Semua'));
  assert.ok(batchRes.error.includes('Item Huruf'));

  // Daftar kosong juga gagal
  const emptyBatch = validateTurunBarangBatch([], {}, '2026-05-15');
  assert.equal(emptyBatch.ok, false);
  assert.ok(emptyBatch.error.length > 0);
});

// 4. Pengelompokan riwayat per (ls_number + note_date + sender), termasuk tanpa LS, urutan terjaga, total grup benar
test('groupTurunBarangNotes mengelompokkan per LS+tanggal+pengirim, termasuk tanpa LS, dan hitung total grup', () => {
  const syntheticNotes = [
    // Terbaru: 2026-05-15, LS-SYN-010, Pengirim Satu (3 item)
    { id: 'n6', item_name: 'Item A', qty_pkg: 10, qty_frc: 2, sender: 'Pengirim Satu', ls_number: 'LS-SYN-010', note_date: '2026-05-15' },
    { id: 'n5', item_name: 'Item B', qty_pkg: 4, qty_frc: 5, sender: '  pengirim satu ', ls_number: 'ls-syn-010', note_date: '2026-05-15' },
    { id: 'n4', item_name: 'Item C', qty_pkg: 0, qty_frc: 3, sender: 'Pengirim Satu', ls_number: 'LS-SYN-010', note_date: '2026-05-15' },
    // 2026-05-15, Tanpa nomor LS, Pengirim Dua (2 item)
    { id: 'n3', item_name: 'Item D', qty_pkg: 2, qty_frc: 1, sender: 'Pengirim Dua', ls_number: null, note_date: '2026-05-15' },
    { id: 'n2', item_name: 'Item E', qty_pkg: 3, qty_frc: 4, sender: 'Pengirim Dua', ls_number: '   ', note_date: '2026-05-15' },
    // 2026-05-14, Tanpa nomor LS, tanpa pengirim (1 item)
    { id: 'n1', item_name: 'Item F', qty_pkg: 6, qty_frc: 0, sender: null, ls_number: null, note_date: '2026-05-14' },
  ];

  const groups = groupTurunBarangNotes(syntheticNotes);

  assert.equal(groups.length, 3);

  // Grup 1: LS-SYN-010 (tanggal terbaru dulu)
  assert.equal(groups[0].lsNumber, 'LS-SYN-010');
  assert.equal(groups[0].lsLabel, 'LS-SYN-010');
  assert.equal(groups[0].hasLsNumber, true);
  assert.equal(groups[0].sender, 'Pengirim Satu');
  assert.equal(groups[0].noteDate, '2026-05-15');
  assert.equal(groups[0].itemCount, 3);
  assert.equal(groups[0].totalPkg, 14);
  assert.equal(groups[0].totalFrc, 10);
  assert.deepEqual(
    groups[0].notes.map((n) => n.id),
    ['n6', 'n5', 'n4']
  );

  // Grup 2: Tanpa nomor LS + Pengirim Dua
  assert.equal(groups[1].lsNumber, '');
  assert.equal(groups[1].lsLabel, NO_LS_LABEL);
  assert.equal(groups[1].hasLsNumber, false);
  assert.equal(groups[1].sender, 'Pengirim Dua');
  assert.equal(groups[1].noteDate, '2026-05-15');
  assert.equal(groups[1].itemCount, 2);
  assert.equal(groups[1].totalPkg, 5);
  assert.equal(groups[1].totalFrc, 5);

  // Grup 3: Tanpa nomor LS + tanpa pengirim di tanggal lebih lama
  assert.equal(groups[2].lsLabel, NO_LS_LABEL);
  assert.equal(groups[2].sender, '');
  assert.equal(groups[2].noteDate, '2026-05-14');
  assert.equal(groups[2].itemCount, 1);
  assert.equal(groups[2].totalPkg, 6);
  assert.equal(groups[2].totalFrc, 0);

  // calculateGroupTotals langsung
  assert.deepEqual(calculateGroupTotals(groups[0].notes), {
    itemCount: 3,
    totalPkg: 14,
    totalFrc: 10,
  });
  assert.deepEqual(calculateGroupTotals([]), {
    itemCount: 0,
    totalPkg: 0,
    totalFrc: 0,
  });
});

// 5. Pencocokan item sama (itemId & nama ternormalisasi) agar tidak dobel baris
test('findExistingDraftIndex dan matchItemByName mencegah baris dobel', () => {
  const catalog = [
    { id: 'id-1', code: 'K01', name: 'Biskuit Contoh 100g' },
    { id: 'id-2', code: 'K02', name: 'Minuman Contoh 250ml' },
  ];

  assert.equal(normalizeItemName('  Biskuit Contoh 100g  '), 'biskuit contoh 100g');
  assert.equal(matchItemByName(catalog, '  biskuit contoh 100g ')?.id, 'id-1');
  assert.equal(matchItemByName(catalog, 'Item Lain'), null);

  const draft = [
    { key: 'd1', itemId: 'id-1', itemName: 'Biskuit Contoh 100g', qtyPkg: '2', qtyFrc: '0' },
    { key: 'd2', itemId: null, itemName: 'Barang Manual Bebas', qtyPkg: '1', qtyFrc: '3' },
  ];

  // Scan item yang sama lewat itemId
  assert.equal(
    findExistingDraftIndex(draft, { itemId: 'id-1', itemName: 'Biskuit Contoh 100g' }),
    0
  );
  // Manual ketik item manual yang sama dengan beda spasi & huruf besar/kecil
  assert.equal(
    findExistingDraftIndex(draft, { itemId: null, itemName: '  BARANG MANUAL BEBAS  ' }),
    1
  );
  // Item berbeda tidak dianggap dobel
  assert.equal(
    findExistingDraftIndex(draft, { itemId: 'id-2', itemName: 'Minuman Contoh 250ml' }),
    -1
  );
  assert.equal(
    findExistingDraftIndex(draft, { itemId: null, itemName: 'Barang Baru Lain' }),
    -1
  );
});

console.log(`Semua ${passed} uji turun barang lolos!`);
