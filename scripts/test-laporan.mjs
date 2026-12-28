import assert from 'node:assert/strict';
import {
  NEVER_CHECKED_LABEL,
  NO_SENDER_LABEL,
  buildLaporanFilename,
  buildLaporanModel,
  getDefaultLaporanRange,
  validateLaporanRange,
} from '../src/lib/laporan.js';
import { buildLaporanCsv, escapeCsvCell } from '../src/lib/laporanCsv.js';
import { buildLaporanPdfBytes } from '../src/lib/laporanPdf.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. Default range (Senin minggu ini sampai hari ini) & validasi rentang tanggal
test('default range Senin-hari ini, validasi tanggal mulai > selesai, dan pola nama file', () => {
  // Kamis 2026-05-14 -> Senin 2026-05-11
  assert.deepEqual(getDefaultLaporanRange('2026-05-14'), {
    startDate: '2026-05-11',
    endDate: '2026-05-14',
  });
  // Senin 2026-05-11 -> Senin 2026-05-11
  assert.deepEqual(getDefaultLaporanRange('2026-05-11'), {
    startDate: '2026-05-11',
    endDate: '2026-05-11',
  });
  // Minggu 2026-05-17 -> Senin 2026-05-11
  assert.deepEqual(getDefaultLaporanRange('2026-05-17'), {
    startDate: '2026-05-11',
    endDate: '2026-05-17',
  });

  // Validasi
  assert.equal(validateLaporanRange('2026-05-11', '2026-05-15').valid, true);
  assert.equal(validateLaporanRange('2026-05-15', '2026-05-15').valid, true);

  const reversed = validateLaporanRange('2026-05-16', '2026-05-15');
  assert.equal(reversed.valid, false);
  assert.ok(reversed.error.length > 0);

  const emptyDate = validateLaporanRange('', '2026-05-15');
  assert.equal(emptyDate.valid, false);

  const invalidCalendar = validateLaporanRange('2026-02-30', '2026-05-15');
  assert.equal(invalidCalendar.valid, false);

  // buildLaporanModel melempar error bila tanggal mulai > selesai
  assert.throws(() =>
    buildLaporanModel({
      checks: [],
      items: [],
      turunBarang: [],
      startDate: '2026-05-20',
      endDate: '2026-05-10',
      today: '2026-05-20',
    })
  );

  // Pola nama file
  assert.equal(
    buildLaporanFilename('2026-05-11', '2026-05-15', 'pdf'),
    'laporan-cek-stok_2026-05-11_sampai_2026-05-15.pdf'
  );
  assert.equal(
    buildLaporanFilename('2026-05-11', '2026-05-15', 'csv'),
    'laporan-cek-stok_2026-05-11_sampai_2026-05-15.csv'
  );
});

// 2. Ringkasan pas/minus/lebih/campuran, filter rentang tanggal, dan urutan tabel selisih
test('ringkasan klasifikasi pas/minus/lebih/campuran dan urutan selisih per tanggal lalu nama', () => {
  const items = [
    { id: 'i1', code: 'A01', name: 'Biskuit Sintetis Alpha', grup: 'G1', pegangan: true },
    { id: 'i2', code: 'A02', name: 'Cokelat Sintetis Beta', grup: 'G1', pegangan: true },
    { id: 'i3', code: 'A03', name: 'Deterjen Sintetis Gamma', grup: 'G2', pegangan: true },
    { id: 'i4', code: 'A04', name: 'Air Mineral Sintetis Delta', grup: 'G2', pegangan: true },
  ];

  const checks = [
    // Di luar rentang (sebelum startDate) -> tidak boleh masuk ringkasan/selisih
    { id: 'c0', item_id: 'i1', check_date: '2026-05-10', sys_pkg: 10, sys_frc: 0, phys_pkg: 5, phys_frc: 0 },
    // Dalam rentang: Pas
    { id: 'c1', item_id: 'i1', check_date: '2026-05-11', sys_pkg: 10, sys_frc: 2, phys_pkg: 10, phys_frc: 2 },
    // Dalam rentang: Minus (fisik < sistem) pada 2026-05-12
    { id: 'c2', item_id: 'i3', check_date: '2026-05-12', sys_pkg: 8, sys_frc: 5, phys_pkg: 6, phys_frc: 3 },
    // Dalam rentang: Lebih (fisik > sistem) pada 2026-05-12, nama 'Air Mineral' harus sebelum 'Deterjen'
    { id: 'c3', item_id: 'i4', check_date: '2026-05-12', sys_pkg: 4, sys_frc: 1, phys_pkg: 5, phys_frc: 4 },
    // Dalam rentang: Campuran (+2 PKG, -3 FRC) pada 2026-05-11 -> harus paling awal (tanggal 11)
    { id: 'c4', item_id: 'i2', check_date: '2026-05-11', sys_pkg: 5, sys_frc: 5, phys_pkg: 7, phys_frc: 2 },
    // Di luar rentang (setelah endDate) -> tidak boleh masuk ringkasan/selisih
    { id: 'c5', item_id: 'i2', check_date: '2026-05-16', sys_pkg: 5, sys_frc: 0, phys_pkg: 1, phys_frc: 0 },
  ];

  const model = buildLaporanModel({
    checks,
    items,
    turunBarang: [],
    startDate: '2026-05-11',
    endDate: '2026-05-15',
    today: '2026-05-15',
  });

  assert.equal(model.summary.totalCek, 4);
  assert.equal(model.summary.pasCount, 1);
  assert.equal(model.summary.minusCount, 1);
  assert.equal(model.summary.lebihCount, 1);
  assert.equal(model.summary.campuranCount, 1);
  assert.equal(model.summary.selisihTotal, 3);

  // Urutan tabel selisih: tanggal naik lalu nama naik
  assert.deepEqual(
    model.selisihRows.map((r) => ({
      date: r.date,
      code: r.code,
      name: r.name,
      statusType: r.statusType,
      statusLabel: r.statusLabel,
      diffPkg: r.diffPkg,
      diffFrc: r.diffFrc,
    })),
    [
      {
        date: '2026-05-11',
        code: 'A02',
        name: 'Cokelat Sintetis Beta',
        statusType: 'selisih',
        statusLabel: 'Selisih +2/-3',
        diffPkg: 2,
        diffFrc: -3,
      },
      {
        date: '2026-05-12',
        code: 'A04',
        name: 'Air Mineral Sintetis Delta',
        statusType: 'lebih',
        statusLabel: 'Lebih 1/3',
        diffPkg: 1,
        diffFrc: 3,
      },
      {
        date: '2026-05-12',
        code: 'A03',
        name: 'Deterjen Sintetis Gamma',
        statusType: 'minus',
        statusLabel: 'Minus 2/2',
        diffPkg: -2,
        diffFrc: -2,
      },
    ]
  );
});

// 3. Turun barang: filter tanggal, ringkasan per pengirim, rincian per LS dengan subtotal & total
test('turun barang menghitung subtotal per pengirim, subtotal per LS, dan total keseluruhan tanpa konversi', () => {
  const turunBarang = [
    // Di luar rentang -> harus terfilter keluar
    { id: 't0', item_name: 'Luar Rentang Awal', qty_pkg: 99, qty_frc: 99, sender: 'Supir Lama', ls_number: 'LS-OLD', note_date: '2026-05-10' },
    { id: 't9', item_name: 'Luar Rentang Akhir', qty_pkg: 88, qty_frc: 88, sender: 'Supir Baru', ls_number: 'LS-NEW', note_date: '2026-05-16' },
    // Dalam rentang: LS-002 (2026-05-13, Ekspedisi Bravo)
    { id: 't1', item_name: 'Produk Z', qty_pkg: 4, qty_frc: 7, sender: 'Ekspedisi Bravo', ls_number: 'LS-002', note_date: '2026-05-13' },
    // Dalam rentang: LS-001 (2026-05-11, Ekspedisi Alpha) - 2 baris beda huruf besar/spasi
    { id: 't2', item_name: 'Produk B', qty_pkg: 10, qty_frc: 2, sender: 'Ekspedisi Alpha', ls_number: 'LS-001', note_date: '2026-05-11' },
    { id: 't3', item_name: 'Produk A', qty_pkg: 3, qty_frc: 9, sender: '  ekspedisi alpha ', ls_number: 'ls-001', note_date: '2026-05-11' },
    // Dalam rentang: LS-003 (2026-05-14, Ekspedisi Alpha) - LS kedua dari pengirim sama
    { id: 't4', item_name: 'Produk C', qty_pkg: 2, qty_frc: 11, sender: 'Ekspedisi Alpha', ls_number: 'LS-003', note_date: '2026-05-14' },
    // Dalam rentang: Tanpa nomor LS & tanpa pengirim (2026-05-12)
    { id: 't5', item_name: 'Produk Parsial', qty_pkg: 1, qty_frc: 5, sender: null, ls_number: '  ', note_date: '2026-05-12' },
  ];

  const model = buildLaporanModel({
    checks: [],
    items: [],
    turunBarang,
    startDate: '2026-05-11',
    endDate: '2026-05-15',
    today: '2026-05-15',
  });

  // 4 kelompok LS dalam rentang, urut tanggal naik
  assert.equal(model.turunPerLs.length, 4);
  assert.deepEqual(
    model.turunPerLs.map((g) => ({
      date: g.noteDate,
      lsLabel: g.lsLabel,
      senderLabel: g.senderLabel,
      itemCount: g.itemCount,
      totalPkg: g.totalPkg,
      totalFrc: g.totalFrc,
    })),
    [
      { date: '2026-05-11', lsLabel: 'LS-001', senderLabel: 'Ekspedisi Alpha', itemCount: 2, totalPkg: 13, totalFrc: 11 },
      { date: '2026-05-12', lsLabel: 'Tanpa nomor LS', senderLabel: NO_SENDER_LABEL, itemCount: 1, totalPkg: 1, totalFrc: 5 },
      { date: '2026-05-13', lsLabel: 'LS-002', senderLabel: 'Ekspedisi Bravo', itemCount: 1, totalPkg: 4, totalFrc: 7 },
      { date: '2026-05-14', lsLabel: 'LS-003', senderLabel: 'Ekspedisi Alpha', itemCount: 1, totalPkg: 2, totalFrc: 11 },
    ]
  );

  // Ringkasan per pengirim (Tanpa pengirim di paling belakang)
  assert.deepEqual(
    model.turunPerPengirim.map((s) => ({
      senderLabel: s.senderLabel,
      lsCount: s.lsCount,
      rowCount: s.rowCount,
      totalPkg: s.totalPkg,
      totalFrc: s.totalFrc,
    })),
    [
      { senderLabel: 'Ekspedisi Alpha', lsCount: 2, rowCount: 3, totalPkg: 15, totalFrc: 22 },
      { senderLabel: 'Ekspedisi Bravo', lsCount: 1, rowCount: 1, totalPkg: 4, totalFrc: 7 },
      { senderLabel: NO_SENDER_LABEL, lsCount: 1, rowCount: 1, totalPkg: 1, totalFrc: 5 },
    ]
  );

  // Total keseluruhan harus persis sama dengan jumlah subtotal LS & per pengirim (tanpa konversi FRC ke PKG!)
  assert.deepEqual(model.turunTotal, {
    lsCount: 4,
    rowCount: 5,
    itemCount: 5,
    totalPkg: 20,
    totalFrc: 34,
  });

  const sumLsPkg = model.turunPerLs.reduce((acc, g) => acc + g.totalPkg, 0);
  const sumLsFrc = model.turunPerLs.reduce((acc, g) => acc + g.totalFrc, 0);
  assert.equal(sumLsPkg, model.turunTotal.totalPkg);
  assert.equal(sumLsFrc, model.turunTotal.totalFrc);
});

// 4. Item belum dicek / tertinggal berdasarkan getItemCekScope dan batas >7 hari dari endDate
test('tertinggal mengikuti scope pegangan, batas >7 hari dari akhir rentang, dan belum pernah dicek', () => {
  const items = [
    // Mode pegangan aktif karena ada item dengan pegangan: true
    { id: 'p-fresh', code: 'P01', name: 'Pegangan Baru Dicek 7 Hari', grup: 'G1', pegangan: true },
    { id: 'p-stale', code: 'P02', name: 'Pegangan Tertinggal 8 Hari', grup: 'G2', pegangan: true },
    { id: 'p-never', code: 'P03', name: 'Pegangan Belum Pernah', grup: 'RBT', pegangan: true },
    { id: 'p-after', code: 'P04', name: 'Pegangan Hanya Dicek Setelah Rentang', grup: null, pegangan: true },
    // Bukan pegangan -> tidak masuk scope saat mode pegangan aktif
    { id: 'non-p', code: 'N01', name: 'Bukan Pegangan Belum Dicek', grup: 'G3', pegangan: false },
  ];

  const checks = [
    // Tepat 7 hari sebelum endDate (2026-05-15 - 2026-05-08 = 7) -> TIDAK tertinggal
    { id: 'k1', item_id: 'p-fresh', check_date: '2026-05-08', sys_pkg: 5, sys_frc: 0, phys_pkg: 5, phys_frc: 0 },
    // 8 hari sebelum endDate (2026-05-15 - 2026-05-07 = 8 > 7) -> TERTINGGAL
    { id: 'k2', item_id: 'p-stale', check_date: '2026-05-07', sys_pkg: 5, sys_frc: 0, phys_pkg: 5, phys_frc: 0 },
    // Cek SESUDAH endDate (2026-05-18) tidak boleh dihitung sebagai cek sampai akhir rentang
    { id: 'k3', item_id: 'p-after', check_date: '2026-05-18', sys_pkg: 5, sys_frc: 0, phys_pkg: 5, phys_frc: 0 },
  ];

  const model = buildLaporanModel({
    checks,
    items,
    turunBarang: [],
    startDate: '2026-05-11',
    endDate: '2026-05-15',
    today: '2026-05-19',
  });

  assert.equal(model.meta.scopeCount, 4);
  assert.deepEqual(
    model.tertinggalRows.map((r) => ({
      id: r.id,
      code: r.code,
      grup: r.grup,
      lastCheckDate: r.lastCheckDate,
      lastCheckLabel: r.lastCheckLabel,
      daysSince: r.daysSince,
    })),
    [
      {
        id: 'p-never',
        code: 'P03',
        grup: 'RBT',
        lastCheckDate: null,
        lastCheckLabel: NEVER_CHECKED_LABEL,
        daysSince: null,
      },
      {
        id: 'p-after',
        code: 'P04',
        grup: '-',
        lastCheckDate: null,
        lastCheckLabel: NEVER_CHECKED_LABEL,
        daysSince: null,
      },
      {
        id: 'p-stale',
        code: 'P02',
        grup: 'G2',
        lastCheckDate: '2026-05-07',
        lastCheckLabel: '7 Mei 2026',
        daysSince: 8,
      },
    ]
  );
});

// 5. CSV quoting (koma, titik koma, kutip ganda, newline) + BOM UTF-8 + pemisah ';'
test('CSV memakai BOM UTF-8, pemisah titik koma, dan quoting benar untuk karakter khusus', () => {
  assert.equal(escapeCsvCell('Polos'), 'Polos');
  assert.equal(escapeCsvCell('Ada, koma'), '"Ada, koma"');
  assert.equal(escapeCsvCell('Ada; titik koma'), '"Ada; titik koma"');
  assert.equal(escapeCsvCell('Kutip "Ganda" 500g'), '"Kutip ""Ganda"" 500g"');
  assert.equal(escapeCsvCell('Baris1\nBaris2'), '"Baris1\nBaris2"');

  const items = [
    {
      id: 'q1',
      code: 'Q;01',
      name: 'Kopi "Spesial", 250g; Pack',
      grup: 'G1',
      pegangan: false,
    },
  ];
  const checks = [
    {
      id: 'qc1',
      item_id: 'q1',
      check_date: '2026-05-12',
      sys_pkg: 10,
      sys_frc: 0,
      phys_pkg: 9,
      phys_frc: 0,
    },
  ];
  const turunBarang = [
    {
      id: 'qt1',
      item_name: 'Kopi "Spesial", 250g; Pack',
      qty_pkg: 5,
      qty_frc: 2,
      sender: 'PT "Maju"; Jaya, Tbk',
      ls_number: 'LS;01',
      note_date: '2026-05-12',
    },
  ];

  const model = buildLaporanModel({
    checks,
    items,
    turunBarang,
    startDate: '2026-05-11',
    endDate: '2026-05-15',
    today: '2026-05-15',
  });

  const csv = buildLaporanCsv(model);
  assert.equal(csv.startsWith('\uFEFF'), true, 'CSV harus diawali UTF-8 BOM');
  assert.ok(csv.includes('"Q;01"'));
  assert.ok(csv.includes('"Kopi ""Spesial"", 250g; Pack"'));
  assert.ok(csv.includes('"PT ""Maju""; Jaya, Tbk"'));
  assert.ok(csv.includes('"LS;01"'));
  assert.ok(csv.includes('RINGKASAN'));
  assert.ok(csv.includes('DAFTAR SELISIH STOK'));
  assert.ok(csv.includes('TURUN BARANG - RINGKASAN PER PENGIRIM'));
  assert.ok(csv.includes('TURUN BARANG - RINCIAN PER LS'));
  assert.ok(csv.includes('ITEM BELUM DICEK / TERTINGGAL'));
});

// 6. Rentang kosong & PDF multi-halaman valid (%PDF-1.4, %%EOF, header tabel berulang, ellipsis)
test('rentang kosong & generator PDF multi-halaman menghasilkan binary PDF 1.4 valid', () => {
  // Rentang kosong
  const emptyModel = buildLaporanModel({
    checks: [],
    items: [],
    turunBarang: [],
    startDate: '2026-05-11',
    endDate: '2026-05-15',
    today: '2026-05-15',
  });
  assert.equal(emptyModel.summary.hasAnyData, false);
  const emptyPdf = buildLaporanPdfBytes(emptyModel);
  const emptyPdfStr = Buffer.from(emptyPdf).toString('latin1');
  assert.ok(emptyPdfStr.startsWith('%PDF-1.4'));
  assert.ok(emptyPdfStr.trimEnd().endsWith('%%EOF'));
  assert.ok(emptyPdfStr.includes('Halaman 1 dari 1'));
  assert.ok(emptyPdfStr.includes('Belum ada catatan cek stok'));

  // Data banyak agar memicu multi-halaman + nama item sangat panjang + karakter ()\
  const manyItems = [];
  const manyChecks = [];
  const manyTurun = [];
  for (let i = 1; i <= 45; i += 1) {
    const id = `m-${i}`;
    manyItems.push({
      id,
      code: `KD-${String(i).padStart(3, '0')}`,
      name: `Produk Sintetis Super Panjang Sekali (${i}) Kemasan Karton Jumbo Edisi Khusus Gudang Utama #${i}`,
      grup: `G${((i - 1) % 3) + 1}`,
      pegangan: true,
    });
    manyChecks.push({
      id: `mc-${i}`,
      item_id: id,
      check_date: i % 2 === 0 ? '2026-05-12' : '2026-05-13',
      sys_pkg: 10 + i,
      sys_frc: 2,
      phys_pkg: 10 + i - (i % 3 === 0 ? 0 : 1),
      phys_frc: i % 3 === 0 ? 5 : 1,
    });
    if (i <= 20) {
      manyTurun.push({
        id: `mt-${i}`,
        item_name: `Barang Turun Sintetis (${i}) Dengan Nama Sangat Panjang Sekali Untuk Uji Pembungkusan Kolom`,
        qty_pkg: 3,
        qty_frc: i,
        sender: i <= 10 ? 'Ekspedisi Utara' : 'Ekspedisi Selatan',
        ls_number: `LS-SYN-${String(Math.ceil(i / 5)).padStart(2, '0')}`,
        note_date: '2026-05-13',
      });
    }
  }

  const bigModel = buildLaporanModel({
    checks: manyChecks,
    items: manyItems,
    turunBarang: manyTurun,
    startDate: '2026-05-11',
    endDate: '2026-05-15',
    today: '2026-05-15',
  });

  const bigPdf = buildLaporanPdfBytes(bigModel);
  assert.ok(bigPdf instanceof Uint8Array);
  assert.ok(bigPdf.length > 5000);

  const pdfText = Buffer.from(bigPdf).toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.trimEnd().endsWith('%%EOF'));

  // Pastikan lebih dari 1 halaman & header tabel berulang + penomoran halaman benar
  const countMatch = /\/Type \/Pages \/Kids \[[^\]]+\] \/Count (\d+)/.exec(pdfText);
  assert.ok(countMatch, 'Harus memiliki objek /Pages dengan /Count');
  const pageCount = Number(countMatch[1]);
  assert.ok(pageCount >= 2, `PDF data banyak harus multi-halaman (terbentuk ${pageCount} halaman)`);
  assert.ok(pdfText.includes(`Halaman 1 dari ${pageCount}`));
  assert.ok(pdfText.includes(`Halaman ${pageCount} dari ${pageCount}`));
  // Tanda kurung pada PDF literal di-escape sebagai \( dan \)
  assert.ok(
    pdfText.includes('\\(lanjutan\\)'),
    'Header lanjutan tabel harus muncul di halaman baru dengan tanda kurung ter-escape'
  );
  assert.ok(pdfText.includes('...'), 'Nama item sangat panjang harus terpotong rapi dengan ellipsis');
});

// 7. Catatan turun barang ikut di model laporan, CSV, dan PDF tanpa merusak subtotal; foto tidak masuk PDF
test('catatan turun barang per LS muncul di model, CSV, dan PDF tanpa merusak subtotal dan tanpa foto di PDF', () => {
  const turunBarang = [
    {
      id: 'cn1',
      item_name: 'Biskuit Contoh 1',
      qty_pkg: 6,
      qty_frc: 2,
      sender: 'Ekspedisi Contoh',
      ls_number: 'LS-NOTE-01',
      note_date: '2026-05-12',
      catatan: 'Toko tutup; barang dititip "gudang" belakang',
      foto_path: 'uid-syn/1715000000-bukti.jpg',
    },
    {
      id: 'cn2',
      item_name: 'Biskuit Contoh 2',
      qty_pkg: 4,
      qty_frc: 3,
      sender: 'Ekspedisi Contoh',
      ls_number: 'LS-NOTE-01',
      note_date: '2026-05-12',
      catatan: 'Toko tutup; barang dititip "gudang" belakang',
      foto_path: 'uid-syn/1715000000-bukti.jpg',
    },
    {
      id: 'cn3',
      item_name: 'Minuman Contoh 3',
      qty_pkg: 2,
      qty_frc: 1,
      sender: 'Ekspedisi Contoh',
      ls_number: 'LS-NOTE-02',
      note_date: '2026-05-13',
      catatan: null,
      foto_path: null,
    },
  ];

  const model = buildLaporanModel({
    checks: [],
    items: [],
    turunBarang,
    startDate: '2026-05-11',
    endDate: '2026-05-15',
    today: '2026-05-15',
  });

  // Model membawa catatan per LS dan subtotal tetap akurat
  assert.equal(model.turunPerLs.length, 2);
  assert.equal(
    model.turunPerLs[0].catatan,
    'Toko tutup; barang dititip "gudang" belakang'
  );
  assert.equal(model.turunPerLs[0].totalPkg, 10);
  assert.equal(model.turunPerLs[0].totalFrc, 5);
  assert.equal(model.turunPerLs[1].catatan, '');
  assert.equal(model.turunPerLs[1].totalPkg, 2);
  assert.equal(model.turunPerLs[1].totalFrc, 1);
  assert.deepEqual(model.turunTotal, {
    lsCount: 2,
    rowCount: 3,
    itemCount: 3,
    totalPkg: 12,
    totalFrc: 6,
  });

  // CSV menampilkan kolom Catatan dengan quoting aman dan tidak merusak subtotal
  const csv = buildLaporanCsv(model);
  assert.ok(
    csv.includes('Tanggal;Nomor LS;Pengirim;Nama Item;Qty PKG;Qty FRC;Catatan'),
    'Header CSV rincian per LS harus menyertakan kolom Catatan'
  );
  assert.ok(
    csv.includes('"Toko tutup; barang dititip ""gudang"" belakang"'),
    'Catatan di CSV harus di-escape dengan benar'
  );
  assert.ok(
    csv.includes(
      ';Subtotal LS-NOTE-01;Ekspedisi Contoh;2 baris;10;5;"Toko tutup; barang dititip ""gudang"" belakang"'
    ),
    'Subtotal LS di CSV harus tetap utuh dan menyertakan catatan grup'
  );
  assert.ok(
    csv.includes(';TOTAL KESELURUHAN;2 LS;3 baris;12;6;'),
    'Total keseluruhan CSV harus tetap utuh'
  );

  // PDF menampilkan catatan per LS, valid PDF 1.4, dan tidak menyertakan foto_path
  const pdfBytes = buildLaporanPdfBytes(model);
  const pdfStr = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfStr.startsWith('%PDF-1.4'));
  assert.ok(pdfStr.trimEnd().endsWith('%%EOF'));
  assert.ok(
    pdfStr.includes('Catatan \\(LS-NOTE-01\\): Toko tutup; barang dititip "gudang" belakang'),
    'Catatan LS harus tampil di bagian Rincian per LS pada PDF'
  );
  assert.equal(
    pdfStr.includes('uid-syn/1715000000-bukti.jpg'),
    false,
    'Foto path tidak boleh masuk ke PDF'
  );
});

console.log(`Semua ${passed} uji laporan (model, CSV, PDF) lolos!`);
