import assert from 'node:assert/strict';
import { getItemOut } from '../src/lib/format.js';
import {
  ISI_PER_PKG_BAWAAN,
  ISI_PER_PKG_STORAGE_KEY,
  getIsiPerPkg,
  readIsiPerPkgOverrides,
  setIsiPerPkgOverride,
} from '../src/lib/isiPerPkg.js';
import { analyzeStockAlerts } from '../src/lib/lowStock.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. Skenario normalisasi getItemOut
test('SMN200: 1/-30 isi 60 -> 0/30 lewat getItemOut(12, 0, 11, 30, 60)', () => {
  assert.deepEqual(getItemOut(12, 0, 11, 30, 60), {
    pkg: 0,
    frc: 30,
    hasOutgoing: true,
    isNegative: false,
  });
});

test('22/0 tetap 22/0 walau isiPerPkg diberikan', () => {
  assert.deepEqual(getItemOut(30, 0, 8, 0, 60), {
    pkg: 22,
    frc: 0,
    hasOutgoing: true,
    isNegative: false,
  });
});

test('5/-2 isi 10 -> 4/8', () => {
  assert.deepEqual(getItemOut(10, 0, 5, 2, 10), {
    pkg: 4,
    frc: 8,
    hasOutgoing: true,
    isNegative: false,
  });
});

test('pinjam lebih dari 1 PKG saat hasil tetap >= 0', () => {
  // 3/-70 dengan isi 60 -> pinjam 2 PKG -> 1/50
  assert.deepEqual(getItemOut(12, 0, 9, 70, 60), {
    pkg: 1,
    frc: 50,
    hasOutgoing: true,
    isNegative: false,
  });
  // 2/-120 dengan isi 60 -> pinjam 2 PKG -> 0/0
  assert.deepEqual(getItemOut(12, 0, 10, 120, 60), {
    pkg: 0,
    frc: 0,
    hasOutgoing: false,
    isNegative: false,
  });
});

test('isi tidak diketahui (null/undefined/invalid): 1/-30 tetap 1/-30', () => {
  const expected = {
    pkg: 1,
    frc: -30,
    hasOutgoing: true,
    isNegative: true,
  };
  assert.deepEqual(getItemOut(12, 0, 11, 30, null), expected);
  assert.deepEqual(getItemOut(12, 0, 11, 30, undefined), expected);
  assert.deepEqual(getItemOut(12, 0, 11, 30), expected);
  assert.deepEqual(getItemOut(12, 0, 11, 30, 0), expected);
  assert.deepEqual(getItemOut(12, 0, 11, 30, -60), expected);
  assert.deepEqual(getItemOut(12, 0, 11, 30, 'abc'), expected);
  assert.deepEqual(getItemOut(12, 0, 11, 30, NaN), expected);
});

test('0/0 tetap 0/0', () => {
  assert.deepEqual(getItemOut(10, 5, 10, 5, 60), {
    pkg: 0,
    frc: 0,
    hasOutgoing: false,
    isNegative: false,
  });
});

test('pkg mentah negatif ditampilkan apa adanya', () => {
  assert.deepEqual(getItemOut(5, 0, 7, 30, 60), {
    pkg: -2,
    frc: -30,
    hasOutgoing: true,
    isNegative: true,
  });
  assert.deepEqual(getItemOut(5, 10, 7, 5, 60), {
    pkg: -2,
    frc: 5,
    hasOutgoing: true,
    isNegative: true,
  });
});

test('pinjaman yang membuat pkg negatif ditampilkan apa adanya', () => {
  // 0/-30 isi 60 -> pinjam 1 bikin pkg = -1 -> tampilkan 0/-30 apa adanya
  assert.deepEqual(getItemOut(12, 0, 12, 30, 60), {
    pkg: 0,
    frc: -30,
    hasOutgoing: true,
    isNegative: true,
  });
  // 1/-70 isi 60 -> pinjam 2 bikin pkg = -1 -> tampilkan 1/-70 apa adanya
  assert.deepEqual(getItemOut(12, 0, 11, 70, 60), {
    pkg: 1,
    frc: -70,
    hasOutgoing: true,
    isNegative: true,
  });
});

// 2. Uji tabel bawaan & helper isiPerPkg.js
test('tabel bawaan berisi 119 entri dan SMN200 kode 109299 = 60', () => {
  assert.equal(Object.keys(ISI_PER_PKG_BAWAAN).length, 119);
  assert.equal(ISI_PER_PKG_BAWAAN['109299'], 60);
  assert.equal(getIsiPerPkg('109299'), 60);
  assert.equal(getIsiPerPkg(109299), 60);
  assert.equal(getIsiPerPkg('999999'), null);
  assert.equal(getIsiPerPkg(null), null);
});

test('prioritas item.isi_per_pkg dan keamanan tanpa localStorage di Node', () => {
  assert.equal(getIsiPerPkg('109299', { code: '109299', isi_per_pkg: 24 }), 24);
  assert.equal(getIsiPerPkg('109299', { code: '109299', isi_per_pkg: 0 }), 60);
  assert.equal(getIsiPerPkg('109299', { code: '109299', isi_per_pkg: -5 }), 60);
  assert.equal(getIsiPerPkg('109299', { code: '109299', isi_per_pkg: null }), 60);

  // Pastikan fungsi baca/tulis override tidak melempar error di lingkungan Node tanpa localStorage
  assert.deepEqual(readIsiPerPkgOverrides(), {});
  assert.deepEqual(setIsiPerPkgOverride('109299', 48), { '109299': 48 });
  assert.equal(getIsiPerPkg('109299'), 60);
});

test('override localStorage bekerja sesuai prioritas dan bisa dihapus', () => {
  const store = new Map();
  const prevDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'localStorage'
  );

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  });

  try {
    setIsiPerPkgOverride('109299', 48);
    assert.equal(
      store.get(ISI_PER_PKG_STORAGE_KEY),
      JSON.stringify({ '109299': 48 })
    );
    assert.equal(getIsiPerPkg('109299'), 48);
    // item.isi_per_pkg tetap prioritas tertinggi di atas override localStorage
    assert.equal(getIsiPerPkg('109299', { isi_per_pkg: 12 }), 12);

    // Tambah override untuk kode yang belum ada di tabel bawaan
    setIsiPerPkgOverride('999999', 36);
    assert.equal(getIsiPerPkg('999999'), 36);

    // Hapus override dengan null / string kosong -> kembali ke bawaan / null
    setIsiPerPkgOverride('109299', null);
    assert.equal(getIsiPerPkg('109299'), 60);

    setIsiPerPkgOverride('999999', '');
    assert.equal(getIsiPerPkg('999999'), null);
  } finally {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  }
});

test('lowStock analyzeStockAlerts memakai isiPerPkg agar SMN200 keluar 0/30 tidak dianggap minus', () => {
  const alerts = analyzeStockAlerts({
    items: [
      {
        id: 'smn',
        code: '109299',
        name: 'SMN200',
        sys_pkg: 12,
        sys_frc: 0,
        avail_pkg: 11,
        avail_frc: 30,
      },
      {
        id: 'unknown',
        code: '999999',
        name: 'Tanpa Isi',
        sys_pkg: 12,
        sys_frc: 0,
        avail_pkg: 11,
        avail_frc: 30,
      },
    ],
    checks: [],
    today: '2026-12-30',
    lowStockPkgThreshold: 2,
  });

  assert.equal(alerts.minusItems.length, 1);
  assert.equal(alerts.minusItems[0].item.id, 'unknown');
});

console.log(`Semua ${passed} uji normalisasi Item Keluar & isiPerPkg lolos!`);
