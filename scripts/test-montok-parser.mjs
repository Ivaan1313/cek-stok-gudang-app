import assert from 'node:assert/strict';
import {
  groupPdfTextItemsToLines,
  parseMontokNumber,
  parseMontokText,
} from '../src/lib/montok.js';
import { formatPkgFrc, getItemOut } from '../src/lib/format.js';

// Data uji sintetis (buatan sendiri, BUKAN data stok asli)
const SYNTHETIC_MONTOK_TEXT = `
PT CONTOH DISTRIBUSI NUSANTARA
MONITORING STOCK
TANGGAL : 28-12-2026                                                                                   Page 1 of 2
SUPPLIER : 90001 - PT SUPPLIER CONTOH ABADI
====================================================================================================================
Item Code       Short Name          UOM   OnHand PKG  FRC  Avail PKG  FRC   Min PKG  FRC   Max PKG  FRC  Remarks
--------------------------------------------------------------------------------------------------------------------
  100001          SAMPLE01            RCG        151          0        75            5       185         0      465          0   109 -        5                  -
  200002          CONTOH15gr          CAR        (1)        110         0            0            0      0        0          0      -                           -
  300003          AB CD-10 X          CAR         0         97         0           97            0      0        0          0      -                          -         97
  400004          KODE-Z9             CAR         1         48         1           48            0      0        0          0      -                       1 -          48
  500005          MINUMAN 900ML       BOX      1,234         12     1.200            6           -       -    2,500          0-
  06006           ITEM LIMA DIGIT     BAL          -        250         -          250          10       0      100          0      -                           -
  700007          KOPI BOX 200G       BAG         24          0        20            0           5       0       50          0   OVER 5 -
  800008          BERAS PREMIUM       ZAK     (1,050)        15         0            0         100       0      500          0      -                           -
  900009          SELAI COKLAT        JAR        ( 3 )        8         0            8           2       0       20          0      -                           -
TOTAL SUPPLIER : 9 ITEMS
Page 2 of 2
  100001          SAMPLE01 REVISI     RCG        200          4       180            2       185         0      465          0   15 -         2                  -
`;

// 1. Uji parseMontokNumber
assert.equal(parseMontokNumber('0'), 0);
assert.equal(parseMontokNumber('-'), 0);
assert.equal(parseMontokNumber('151'), 151);
assert.equal(parseMontokNumber('1,234'), 1234);
assert.equal(parseMontokNumber('1.234'), 1234);
assert.equal(parseMontokNumber('1,234,567'), 1234567);
assert.equal(parseMontokNumber('(1)'), -1);
assert.equal(parseMontokNumber('(1,234)'), -1234);
assert.equal(parseMontokNumber('(1.234)'), -1234);
assert.equal(parseMontokNumber('(0)'), 0);
assert.equal(parseMontokNumber('1.5'), null);
assert.equal(parseMontokNumber('CAR'), null);
assert.equal(parseMontokNumber('109-'), null);

// 2. Uji parseMontokText pada laporan sintetis
const items = parseMontokText(SYNTHETIC_MONTOK_TEXT);
assert.equal(items.length, 9, 'Harus terbaca 9 kode unik (duplikat 100001 digabung)');

const byCode = new Map(items.map((item) => [item.code, item]));

// Duplikat kode: ambil kemunculan terakhir
assert.deepEqual(byCode.get('100001'), {
  code: '100001',
  name: 'SAMPLE01 REVISI',
  uom: 'RCG',
  onhandPkg: 200,
  onhandFrc: 4,
  availPkg: 180,
  availFrc: 2,
  negativePkg: false,
});

// Kurung negatif
assert.deepEqual(byCode.get('200002'), {
  code: '200002',
  name: 'CONTOH15gr',
  uom: 'CAR',
  onhandPkg: -1,
  onhandFrc: 110,
  availPkg: 0,
  availFrc: 0,
  negativePkg: true,
});

// Nama mengandung spasi dan tanda hubung
assert.deepEqual(byCode.get('300003'), {
  code: '300003',
  name: 'AB CD-10 X',
  uom: 'CAR',
  onhandPkg: 0,
  onhandFrc: 97,
  availPkg: 0,
  availFrc: 97,
  negativePkg: false,
});

// Remarks menempel ("-  1 -  48") tidak ikut ke angka
assert.deepEqual(byCode.get('400004'), {
  code: '400004',
  name: 'KODE-Z9',
  uom: 'CAR',
  onhandPkg: 1,
  onhandFrc: 48,
  availPkg: 1,
  availFrc: 48,
  negativePkg: false,
});

// Pemisah ribuan koma & titik, "-" sebagai 0, dan "0-" menempel di kolom ke-8
assert.deepEqual(byCode.get('500005'), {
  code: '500005',
  name: 'MINUMAN 900ML',
  uom: 'BOX',
  onhandPkg: 1234,
  onhandFrc: 12,
  availPkg: 1200,
  availFrc: 6,
  negativePkg: false,
});

// Kode 5 digit dengan leading zero & "-" pada OnHand PKG
assert.deepEqual(byCode.get('06006'), {
  code: '06006',
  name: 'ITEM LIMA DIGIT',
  uom: 'BAL',
  onhandPkg: 0,
  onhandFrc: 250,
  availPkg: 0,
  availFrc: 250,
  negativePkg: false,
});

// Nama mengandung kata UOM ("BOX") sebelum UOM sebenarnya ("BAG")
assert.deepEqual(byCode.get('700007'), {
  code: '700007',
  name: 'KOPI BOX 200G',
  uom: 'BAG',
  onhandPkg: 24,
  onhandFrc: 0,
  availPkg: 20,
  availFrc: 0,
  negativePkg: false,
});

// Kurung negatif dengan pemisah ribuan
assert.deepEqual(byCode.get('800008'), {
  code: '800008',
  name: 'BERAS PREMIUM',
  uom: 'ZAK',
  onhandPkg: -1050,
  onhandFrc: 15,
  availPkg: 0,
  availFrc: 0,
  negativePkg: true,
});

// Kurung negatif dengan spasi di dalam kurung hasil ekstraksi PDF
assert.deepEqual(byCode.get('900009'), {
  code: '900009',
  name: 'SELAI COKLAT',
  uom: 'JAR',
  onhandPkg: -3,
  onhandFrc: 8,
  availPkg: 0,
  availFrc: 8,
  negativePkg: true,
});

// 3. Uji input kosong / non-MONTOK
assert.deepEqual(parseMontokText(''), []);
assert.deepEqual(parseMontokText('Ini bukan file MONTOK\nHalaman 1'), []);

// 4. Uji groupPdfTextItemsToLines (koordinat y sedikit goyang, urutan x acak)
const syntheticPdfItems = [
  { str: 'CAR', transform: [1, 0, 0, 1, 210, 700.2] },
  { str: '123456', transform: [1, 0, 0, 1, 20, 700.0] },
  { str: 'TEST', transform: [1, 0, 0, 1, 80, 699.6] },
  { str: 'SPASI', transform: [1, 0, 0, 1, 120, 700.4] },
  { str: '12', transform: [1, 0, 0, 1, 260, 700.1] },
  { str: '5', transform: [1, 0, 0, 1, 300, 700.0] },
  { str: '10', transform: [1, 0, 0, 1, 340, 700.0] },
  { str: '5', transform: [1, 0, 0, 1, 380, 699.9] },
  { str: '0', transform: [1, 0, 0, 1, 420, 700.0] },
  { str: '0', transform: [1, 0, 0, 1, 460, 700.0] },
  { str: '0', transform: [1, 0, 0, 1, 500, 700.0] },
  { str: '0', transform: [1, 0, 0, 1, 540, 700.0] },
  { str: 'MONITORING STOCK', transform: [1, 0, 0, 1, 20, 740.0] },
];

const reconstructedLines = groupPdfTextItemsToLines(syntheticPdfItems);
assert.equal(reconstructedLines.length, 2);
assert.equal(reconstructedLines[0], 'MONITORING STOCK');
assert.equal(
  reconstructedLines[1],
  '123456 TEST SPASI CAR 12 5 10 5 0 0 0 0'
);

const parsedFromCoords = parseMontokText(reconstructedLines.join('\n'));
assert.deepEqual(parsedFromCoords, [
  {
    code: '123456',
    name: 'TEST SPASI',
    uom: 'CAR',
    onhandPkg: 12,
    onhandFrc: 5,
    availPkg: 10,
    availFrc: 5,
    negativePkg: false,
  },
]);

// 5. Uji sintetis helper hitung Item Keluar = OnHand - Available per komponen (tanpa konversi PKG)
assert.deepEqual(getItemOut(151, 0, 75, 5), {
  pkg: 76,
  frc: -5,
  hasOutgoing: true,
  isNegative: true,
});

assert.deepEqual(getItemOut(10, 20, 10, 20), {
  pkg: 0,
  frc: 0,
  hasOutgoing: false,
  isNegative: false,
});

assert.deepEqual(getItemOut(25, 12, 20, 4), {
  pkg: 5,
  frc: 8,
  hasOutgoing: true,
  isNegative: false,
});

assert.deepEqual(getItemOut(0, 5, 2, 10), {
  pkg: -2,
  frc: -5,
  hasOutgoing: true,
  isNegative: true,
});

assert.deepEqual(getItemOut(0, 0, undefined, null), {
  pkg: 0,
  frc: 0,
  hasOutgoing: false,
  isNegative: false,
});

assert.equal(formatPkgFrc(76, -5), '76 PKG / -5 FRC');
assert.equal(formatPkgFrc(76, -5, true), '76/-5');
assert.equal(formatPkgFrc(-0, null), '0 PKG / 0 FRC');

console.log('Semua uji parser MONTOK & hitung Item Keluar lolos! (total 16 skenario)');
