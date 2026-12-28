import assert from 'node:assert/strict';
import {
  analisisTandaiKode,
  filterPegangan,
  getItemCekScope,
  getPeganganItems,
  isModePegangan,
  isPegangan,
  parseDaftarKode,
} from '../src/lib/pegangan.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. isPegangan
test('isPegangan menangani boolean, falsy, dan null/undefined', () => {
  assert.equal(isPegangan({ id: '1', pegangan: true }), true);
  assert.equal(isPegangan({ id: '2', pegangan: false }), false);
  assert.equal(isPegangan({ id: '3' }), false);
  assert.equal(isPegangan({ id: '4', pegangan: null }), false);
  assert.equal(isPegangan(null), false);
  assert.equal(isPegangan(undefined), false);
});

// 2. Mode lama (belum ada item pegangan)
test('mode lama saat tidak ada item pegangan', () => {
  const oldItems = [
    { id: '1', code: 'SKU-001', name: 'Barang A', pegangan: false },
    { id: '2', code: 'SKU-002', name: 'Barang B', pegangan: false },
    { id: '3', code: 'SKU-003', name: 'Barang C' },
  ];

  assert.equal(isModePegangan([]), false);
  assert.equal(isModePegangan(oldItems), false);
  assert.deepEqual(getPeganganItems(oldItems), []);
  assert.deepEqual(
    getItemCekScope(oldItems).map((it) => it.id),
    ['1', '2', '3']
  );
  assert.deepEqual(getItemCekScope([]), []);
});

// 3. Mode pegangan (minimal 1 item pegangan)
test('mode pegangan aktif saat minimal 1 item pegangan', () => {
  const mixedItems = [
    { id: '1', code: 'SKU-001', name: 'Barang A', pegangan: false },
    { id: '2', code: 'SKU-002', name: 'Barang B', pegangan: true },
    { id: '3', code: 'SKU-003', name: 'Barang C', pegangan: false },
    { id: '4', code: 'SKU-004', name: 'Barang D', pegangan: true },
  ];

  assert.equal(isModePegangan(mixedItems), true);
  assert.deepEqual(
    getPeganganItems(mixedItems).map((it) => it.id),
    ['2', '4']
  );
  assert.deepEqual(
    getItemCekScope(mixedItems).map((it) => it.id),
    ['2', '4']
  );
});

// 4. parseDaftarKode: pemisah beragam & deduplikasi case-insensitive urutan pertama
test('parseDaftarKode memisahkan baris/koma/titik koma/tab/spasi dan deduplikasi case-insensitive', () => {
  const raw =
    '  SKU-001, sku-001; Brg-02\n\r\n  BRG-02 \t item_03   ITEM_03, ; \n sku-004  ';
  const parsed = parseDaftarKode(raw);
  assert.deepEqual(parsed, ['SKU-001', 'Brg-02', 'item_03', 'sku-004']);

  assert.deepEqual(parseDaftarKode(''), []);
  assert.deepEqual(parseDaftarKode('   , ; \n\t  '), []);
  assert.deepEqual(parseDaftarKode(null), []);
  assert.deepEqual(parseDaftarKode(undefined), []);
});

// 5. analisisTandaiKode: cocok, hilang, sudah pegangan, duplikat kode, trim & case-insensitive
test('analisisTandaiKode mengelompokkan cocok, hilang, sudah pegangan, dan duplikat kode', () => {
  const items = [
    { id: 'i1', code: '  sku-001  ', name: 'Produk 1', pegangan: false },
    { id: 'i2', code: 'SKU-002', name: 'Produk 2', pegangan: true },
    { id: 'i3', code: 'DUP-10', name: 'Produk Duplikat A', pegangan: false },
    { id: 'i4', code: 'dup-10 ', name: 'Produk Duplikat B', pegangan: true },
    { id: 'i5', code: 'DUP-20', name: 'Produk Duplikat C', pegangan: false },
    { id: 'i6', code: 'DUP-20', name: 'Produk Duplikat D', pegangan: false },
    { id: 'i7', code: null, name: 'Tanpa Kode', pegangan: false },
    { id: 'i8', code: '   ', name: 'Kode Kosong', pegangan: false },
  ];

  const codes = parseDaftarKode(
    'SKU-001, sku-002, HILANG-99; dup-10\nDUP-20\tSKU-001, TIDAK-ADA'
  );
  const res = analisisTandaiKode(items, codes);

  assert.deepEqual(res.codes, [
    'SKU-001',
    'sku-002',
    'HILANG-99',
    'dup-10',
    'DUP-20',
    'TIDAK-ADA',
  ]);
  assert.deepEqual(res.matchedCodes, ['SKU-001', 'sku-002', 'dup-10', 'DUP-20']);
  assert.deepEqual(res.missingCodes, ['HILANG-99', 'TIDAK-ADA']);
  assert.deepEqual(
    res.matchedItems.map((it) => it.id),
    ['i1', 'i2', 'i3', 'i4', 'i5', 'i6']
  );
  assert.deepEqual(
    res.alreadyPeganganItems.map((it) => it.id),
    ['i2', 'i4']
  );
  assert.deepEqual(
    res.toMarkItems.map((it) => it.id),
    ['i1', 'i3', 'i5', 'i6']
  );
});

// 6. filterPegangan
test('filterPegangan mendukung semua, pegangan, dan bukan', () => {
  const items = [
    { id: '1', code: 'A1', name: 'Satu', pegangan: true },
    { id: '2', code: 'A2', name: 'Dua', pegangan: false },
    { id: '3', code: 'A3', name: 'Tiga', pegangan: true },
    { id: '4', code: 'A4', name: 'Empat' },
  ];

  assert.deepEqual(
    filterPegangan(items, 'semua').map((it) => it.id),
    ['1', '2', '3', '4']
  );
  assert.deepEqual(
    filterPegangan(items, 'pegangan').map((it) => it.id),
    ['1', '3']
  );
  assert.deepEqual(
    filterPegangan(items, 'bukan').map((it) => it.id),
    ['2', '4']
  );
  assert.deepEqual(
    filterPegangan(items).map((it) => it.id),
    ['1', '2', '3', '4']
  );
  assert.deepEqual(filterPegangan(null, 'pegangan'), []);
});

console.log(`Semua ${passed} uji item pegangan lolos!`);
