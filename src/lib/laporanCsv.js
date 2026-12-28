/**
 * Generator CSV laporan siap buka di Excel Indonesia (UTF-8 BOM + pemisah titik koma).
 * Murni tanpa dependensi browser, bisa diuji langsung di Node.
 */

const CSV_DELIMITER = ';';
const CSV_EOL = '\r\n';
const UTF8_BOM = '\uFEFF';

/**
 * Quote sel CSV secara benar bila mengandung titik koma, koma, kutip ganda,
 * baris baru, atau spasi di awal/akhir.
 */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  const needsQuotes =
    str.includes(CSV_DELIMITER) ||
    str.includes(',') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r') ||
    /^\s|\s$/.test(str);

  if (!needsQuotes) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

function rowToCsv(cells) {
  return cells.map(escapeCsvCell).join(CSV_DELIMITER);
}

/**
 * Bangun isi file CSV lengkap dari model hasil buildLaporanModel().
 */
export function buildLaporanCsv(model) {
  const {
    meta,
    summary,
    selisihRows,
    turunPerPengirim,
    turunPerLs,
    turunTotal,
    tertinggalRows,
  } = model;

  const lines = [];

  // Header dokumen
  lines.push(rowToCsv([meta.title.toUpperCase()]));
  lines.push(
    rowToCsv([
      'Rentang Tanggal',
      `${meta.startDateLabel} s.d. ${meta.endDateLabel}`,
    ])
  );
  if (meta.grupFilter && meta.grupFilter !== 'ALL') {
    lines.push(rowToCsv(['Filter Grup', meta.grupFilterLabel || meta.grupFilter]));
  }
  lines.push(rowToCsv(['Tanggal Dibuat', meta.generatedDateLabel]));
  lines.push('');

  // Bagian Ringkasan
  lines.push(rowToCsv(['RINGKASAN']));
  lines.push(rowToCsv(['Metrik', 'Nilai']));
  lines.push(rowToCsv(['Total Cek', summary.totalCek]));
  lines.push(rowToCsv(['Pas', summary.pasCount]));
  lines.push(rowToCsv(['Minus', summary.minusCount]));
  lines.push(rowToCsv(['Lebih', summary.lebihCount]));
  if (summary.campuranCount > 0) {
    lines.push(rowToCsv(['Selisih Campuran', summary.campuranCount]));
  }
  lines.push(rowToCsv(['Total Selisih', summary.selisihTotal]));
  lines.push(rowToCsv(['Turun Barang (Jumlah LS)', summary.turunLsCount]));
  lines.push(rowToCsv(['Turun Barang (Jumlah Baris)', summary.turunRowCount]));
  lines.push(rowToCsv(['Turun Barang (Total PKG)', summary.turunTotalPkg]));
  lines.push(rowToCsv(['Turun Barang (Total FRC)', summary.turunTotalFrc]));
  lines.push(
    rowToCsv([
      `Item Belum Dicek / Tertinggal (>${meta.batasTertinggal} Hari)`,
      summary.tertinggalCount,
    ])
  );
  lines.push('');

  // Bagian 1: Daftar Selisih Stok
  lines.push(rowToCsv(['DAFTAR SELISIH STOK']));
  lines.push(
    rowToCsv([
      'Tanggal',
      'Kode',
      'Nama Item',
      'Komputer PKG',
      'Komputer FRC',
      'Fisik PKG',
      'Fisik FRC',
      'Selisih',
      'Selisih PKG',
      'Selisih FRC',
    ])
  );

  if (selisihRows.length === 0) {
    lines.push(
      rowToCsv([
        summary.totalCek === 0
          ? 'Belum ada catatan cek stok pada rentang tanggal ini.'
          : 'Tidak ada selisih stok pada rentang tanggal ini.',
      ])
    );
  } else {
    for (const row of selisihRows) {
      lines.push(
        rowToCsv([
          row.dateLabel,
          row.code || '-',
          row.name,
          row.sysPkg,
          row.sysFrc,
          row.physPkg,
          row.physFrc,
          row.statusLabel,
          row.diffPkg,
          row.diffFrc,
        ])
      );
    }
  }
  lines.push('');

  // Bagian 2a: Turun Barang - Ringkasan per Pengirim
  lines.push(rowToCsv(['TURUN BARANG - RINGKASAN PER PENGIRIM']));
  lines.push(
    rowToCsv(['Pengirim', 'Jumlah LS', 'Jumlah Baris', 'Total PKG', 'Total FRC'])
  );

  if (turunPerPengirim.length === 0) {
    lines.push(
      rowToCsv(['Tidak ada catatan turun barang pada rentang tanggal ini.'])
    );
  } else {
    for (const sender of turunPerPengirim) {
      lines.push(
        rowToCsv([
          sender.senderLabel,
          sender.lsCount,
          sender.rowCount,
          sender.totalPkg,
          sender.totalFrc,
        ])
      );
    }
    lines.push(
      rowToCsv([
        'TOTAL KESELURUHAN',
        turunTotal.lsCount,
        turunTotal.rowCount,
        turunTotal.totalPkg,
        turunTotal.totalFrc,
      ])
    );
  }
  lines.push('');

  // Bagian 2b: Turun Barang - Rincian per LS
  lines.push(rowToCsv(['TURUN BARANG - RINCIAN PER LS']));
  lines.push(
    rowToCsv([
      'Tanggal',
      'Nomor LS',
      'Pengirim',
      'Nama Item',
      'Qty PKG',
      'Qty FRC',
      'Catatan',
    ])
  );

  if (turunPerLs.length === 0) {
    lines.push(
      rowToCsv(['Tidak ada catatan turun barang pada rentang tanggal ini.'])
    );
  } else {
    for (const group of turunPerLs) {
      for (const note of group.notes) {
        lines.push(
          rowToCsv([
            group.dateLabel,
            group.lsLabel,
            group.senderLabel,
            note.itemName,
            note.qtyPkg,
            note.qtyFrc,
            note.catatan || '',
          ])
        );
      }
      lines.push(
        rowToCsv([
          '',
          `Subtotal ${group.lsLabel}`,
          group.senderLabel,
          `${group.itemCount} baris`,
          group.totalPkg,
          group.totalFrc,
          group.catatan || '',
        ])
      );
    }
    lines.push(
      rowToCsv([
        '',
        'TOTAL KESELURUHAN',
        `${turunTotal.lsCount} LS`,
        `${turunTotal.rowCount} baris`,
        turunTotal.totalPkg,
        turunTotal.totalFrc,
        '',
      ])
    );
  }
  lines.push('');

  // Bagian 3: Item Belum Dicek / Tertinggal
  lines.push(
    rowToCsv([
      `ITEM BELUM DICEK / TERTINGGAL (>${meta.batasTertinggal} HARI)`,
    ])
  );
  lines.push(rowToCsv(['Kode', 'Nama Item', 'Grup', 'Cek Terakhir', 'Selisih Hari']));

  if (tertinggalRows.length === 0) {
    lines.push(
      rowToCsv([
        'Tidak ada item tertinggal atau belum pernah dicek sampai akhir rentang ini.',
      ])
    );
  } else {
    for (const item of tertinggalRows) {
      lines.push(
        rowToCsv([
          item.code || '-',
          item.name,
          item.grup || '-',
          item.lastCheckLabel,
          item.daysSince === null ? '-' : item.daysSince,
        ])
      );
    }
  }

  return UTF8_BOM + lines.join(CSV_EOL) + CSV_EOL;
}
