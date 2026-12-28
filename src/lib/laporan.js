import {
  formatDateID,
  formatGrupLabel,
  getCheckStatus,
  getTodayDateStr,
} from './format.js';
import {
  DEFAULT_BATAS_TERTINGGAL,
  awalMingguSenin,
  isTertinggal,
  normalizeGrupCode,
  selisihHariKalender,
} from './grup.js';
import { getItemCekScope } from './pegangan.js';
import {
  NO_LS_LABEL,
  calculateGroupTotals,
  groupTurunBarangNotes,
} from './turunBarang.js';

export const NO_SENDER_LABEL = 'Tanpa pengirim';
export const NEVER_CHECKED_LABEL = 'Belum pernah';
export const DELETED_ITEM_LABEL = 'Item sudah dihapus';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toCleanZero(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || Object.is(n, -0)) return 0;
  return n;
}

function compareTextID(a, b) {
  return String(a ?? '').localeCompare(String(b ?? ''), 'id', {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
 * Validasi ketat format tanggal kalender 'YYYY-MM-DD'.
 */
export function isValidIsoDate(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  const match = DATE_RE.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Ambil rentang tanggal default: Senin minggu ini sampai hari ini.
 */
export function getDefaultLaporanRange(todayStr) {
  const safeToday = isValidIsoDate(todayStr)
    ? todayStr.trim()
    : getTodayDateStr();
  const monday = awalMingguSenin(safeToday) || safeToday;
  return {
    startDate: monday,
    endDate: safeToday,
  };
}

/**
 * Validasi rentang tanggal laporan (mulai <= selesai).
 */
export function validateLaporanRange(startDate, endDate) {
  const start = String(startDate ?? '').trim();
  const end = String(endDate ?? '').trim();

  if (!start || !end) {
    return {
      valid: false,
      error: 'Isi tanggal mulai dan tanggal selesai dulu.',
    };
  }

  if (!isValidIsoDate(start) || !isValidIsoDate(end)) {
    return {
      valid: false,
      error: 'Format tanggal tidak valid. Pilih tanggal lewat kolom tanggal.',
    };
  }

  if (start > end) {
    return {
      valid: false,
      error:
        'Tanggal mulai tidak boleh lebih besar dari tanggal selesai. Sesuaikan rentang tanggal dulu.',
    };
  }

  return { valid: true, error: '' };
}

export function normalizeLaporanGrupFilter(grupFilter) {
  if (!grupFilter) return 'ALL';
  const raw = String(grupFilter).trim().toUpperCase();
  if (!raw || raw === 'ALL' || raw === 'SEMUA') return 'ALL';
  if (raw === 'TANPA_GRUP' || raw === 'NONE') return 'TANPA_GRUP';
  const normalized = normalizeGrupCode(raw);
  return normalized || 'ALL';
}

export function formatLaporanGrupFilterLabel(grupFilter) {
  const norm = normalizeLaporanGrupFilter(grupFilter);
  if (norm === 'ALL') return 'Semua Grup';
  if (norm === 'TANPA_GRUP') return 'Tanpa Grup';
  return formatGrupLabel(norm);
}

/**
 * Bangun nama file laporan bertanggal (dan opsional per grup):
 * laporan-cek-stok_YYYY-MM-DD_sampai_YYYY-MM-DD.<ext>
 * atau laporan-cek-stok_YYYY-MM-DD_sampai_YYYY-MM-DD_<GRUP>.<ext>
 */
export function buildLaporanFilename(
  startDate,
  endDate,
  ext = 'pdf',
  grupFilter = 'ALL'
) {
  const safeStart = String(startDate ?? '').trim().slice(0, 10) || 'awal';
  const safeEnd = String(endDate ?? '').trim().slice(0, 10) || 'akhir';
  const cleanExt = String(ext || 'pdf')
    .trim()
    .replace(/^\.+/, '')
    .toLowerCase();
  const normGrup = normalizeLaporanGrupFilter(grupFilter);
  const grupSuffix = normGrup !== 'ALL' ? `_${normGrup.toLowerCase()}` : '';
  return `laporan-cek-stok_${safeStart}_sampai_${safeEnd}${grupSuffix}.${cleanExt}`;
}

/**
 * Bangun model laporan murni dari data user (checks, items, turunBarang)
 * untuk rentang [startDate..endDate] inklusif, dengan filter grup opsional.
 *
 * Semua hitungan PKG & FRC dipertahankan dua komponen apa adanya tanpa konversi.
 */
export function buildLaporanModel({
  checks = [],
  items = [],
  turunBarang = [],
  startDate,
  endDate,
  today,
  grupFilter = 'ALL',
  batasTertinggal = DEFAULT_BATAS_TERTINGGAL,
} = {}) {
  const safeToday = isValidIsoDate(today) ? today.trim() : getTodayDateStr();
  const defaultRange = getDefaultLaporanRange(safeToday);
  const start = String(startDate ?? defaultRange.startDate).trim().slice(0, 10);
  const end = String(endDate ?? defaultRange.endDate).trim().slice(0, 10);
  const activeGrupFilter = normalizeLaporanGrupFilter(grupFilter);
  const grupFilterLabel = formatLaporanGrupFilterLabel(activeGrupFilter);

  const validation = validateLaporanRange(start, end);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const safeChecks = Array.isArray(checks) ? checks : [];
  const safeItems = Array.isArray(items) ? items : [];
  const safeTurun = Array.isArray(turunBarang) ? turunBarang : [];

  const matchesItemGrup = (item) => {
    if (activeGrupFilter === 'ALL') return true;
    const itemGrup = normalizeGrupCode(item?.grup);
    if (activeGrupFilter === 'TANPA_GRUP') return !itemGrup;
    return itemGrup === activeGrupFilter;
  };

  const itemsById = new Map();
  for (const item of safeItems) {
    if (item && item.id !== undefined && item.id !== null) {
      itemsById.set(item.id, item);
    }
  }

  // 1. Filter cek dalam rentang + ringkasan + daftar selisih
  let totalCek = 0;
  let pasCount = 0;
  let minusCount = 0;
  let lebihCount = 0;
  let campuranCount = 0;
  const selisihRows = [];

  // Sekaligus catat tanggal cek terakhir <= endDate untuk evaluasi tertinggal
  const lastCheckUntilEndByItem = new Map();

  for (const chk of safeChecks) {
    if (!chk) continue;
    const dateKey = String(chk.check_date ?? '').trim().slice(0, 10);
    if (!isValidIsoDate(dateKey)) continue;

    if (dateKey <= end && chk.item_id !== undefined && chk.item_id !== null) {
      const prevLatest = lastCheckUntilEndByItem.get(chk.item_id);
      if (!prevLatest || dateKey > prevLatest) {
        lastCheckUntilEndByItem.set(chk.item_id, dateKey);
      }
    }

    if (dateKey < start || dateKey > end) continue;

    const item = itemsById.get(chk.item_id);
    if (activeGrupFilter !== 'ALL') {
      if (!item || !matchesItemGrup(item)) continue;
    }

    totalCek += 1;
    const physPkg = toCleanZero(chk.phys_pkg);
    const physFrc = toCleanZero(chk.phys_frc);
    const sysPkg = toCleanZero(chk.sys_pkg);
    const sysFrc = toCleanZero(chk.sys_frc);

    const status = getCheckStatus(physPkg, physFrc, sysPkg, sysFrc);
    if (status.type === 'pas') {
      pasCount += 1;
    } else if (status.type === 'minus') {
      minusCount += 1;
    } else if (status.type === 'lebih') {
      lebihCount += 1;
    } else {
      campuranCount += 1;
    }

    if (status.hasDiff) {
      const code = String(item?.code ?? '').trim();
      const name = String(item?.name ?? '').trim() || DELETED_ITEM_LABEL;
      const grup = normalizeGrupCode(item?.grup) || '-';

      selisihRows.push({
        id: chk.id ?? `${chk.item_id}-${dateKey}`,
        itemId: chk.item_id,
        date: dateKey,
        dateLabel: formatDateID(dateKey),
        code,
        name,
        grup,
        sysPkg,
        sysFrc,
        physPkg,
        physFrc,
        diffPkg: toCleanZero(status.diffPkg),
        diffFrc: toCleanZero(status.diffFrc),
        statusType: status.type,
        statusLabel: status.label,
      });
    }
  }

  // Urutkan selisih: tanggal naik, lalu nama naik, lalu kode, lalu id
  selisihRows.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const cmpName = compareTextID(a.name, b.name);
    if (cmpName !== 0) return cmpName;
    const cmpCode = compareTextID(a.code, b.code);
    if (cmpCode !== 0) return cmpCode;
    return String(a.id).localeCompare(String(b.id));
  });

  // 2. Filter turun barang dalam rentang
  const filteredTurun = [];
  for (const note of safeTurun) {
    if (!note) continue;
    const dateKey = String(note.note_date ?? '').trim().slice(0, 10);
    if (!isValidIsoDate(dateKey)) continue;
    if (dateKey < start || dateKey > end) continue;
    filteredTurun.push({
      ...note,
      note_date: dateKey,
      qty_pkg: toCleanZero(note.qty_pkg),
      qty_frc: toCleanZero(note.qty_frc),
    });
  }

  // Rincian per LS (pakai groupTurunBarangNotes + calculateGroupTotals yang sudah ada)
  const rawLsGroups = groupTurunBarangNotes(filteredTurun);
  const turunPerLs = rawLsGroups
    .map((group) => {
      const sortedNotes = group.notes
        .map((n, index) => ({
          id: n.id ?? `${group.key}-${index}`,
          itemName: String(n.item_name ?? '').trim() || '-',
          qtyPkg: toCleanZero(n.qty_pkg),
          qtyFrc: toCleanZero(n.qty_frc),
          catatan: String(n.catatan ?? '').trim(),
          _index: index,
        }))
        .sort((a, b) => {
          const cmpName = compareTextID(a.itemName, b.itemName);
          if (cmpName !== 0) return cmpName;
          return a._index - b._index;
        })
        .map(({ _index, ...rest }) => rest);

      const totals = calculateGroupTotals(group.notes);
      const senderLabel = group.sender || NO_SENDER_LABEL;

      return {
        key: group.key,
        noteDate: group.noteDate,
        dateLabel: formatDateID(group.noteDate),
        lsNumber: group.lsNumber,
        lsLabel: group.lsLabel || NO_LS_LABEL,
        hasLsNumber: group.hasLsNumber,
        sender: group.sender,
        senderLabel,
        catatan: group.catatan || '',
        catatanList: Array.isArray(group.catatanList) ? group.catatanList : [],
        notes: sortedNotes,
        itemCount: totals.itemCount,
        totalPkg: toCleanZero(totals.totalPkg),
        totalFrc: toCleanZero(totals.totalFrc),
      };
    })
    .sort((a, b) => {
      if (a.noteDate !== b.noteDate) return a.noteDate < b.noteDate ? -1 : 1;
      if (a.hasLsNumber !== b.hasLsNumber) return a.hasLsNumber ? -1 : 1;
      const cmpLs = compareTextID(a.lsLabel, b.lsLabel);
      if (cmpLs !== 0) return cmpLs;
      return compareTextID(a.senderLabel, b.senderLabel);
    });

  // Ringkasan per pengirim (dihitung dari kelompok LS agar jumlah LS & baris konsisten)
  const senderMap = new Map();
  for (const group of turunPerLs) {
    const senderKey = group.sender ? group.sender.toLowerCase() : '';
    let entry = senderMap.get(senderKey);
    if (!entry) {
      entry = {
        key: senderKey || '__tanpa_pengirim__',
        sender: group.sender,
        senderLabel: group.senderLabel,
        hasSender: Boolean(group.sender),
        lsCount: 0,
        rowCount: 0,
        totalPkg: 0,
        totalFrc: 0,
      };
      senderMap.set(senderKey, entry);
    }
    entry.lsCount += 1;
    entry.rowCount += group.itemCount;
    entry.totalPkg += group.totalPkg;
    entry.totalFrc += group.totalFrc;
  }

  const turunPerPengirim = Array.from(senderMap.values()).sort((a, b) => {
    if (a.hasSender !== b.hasSender) return a.hasSender ? -1 : 1;
    return compareTextID(a.senderLabel, b.senderLabel);
  });

  const overallTurunTotals = calculateGroupTotals(filteredTurun);
  const turunTotal = {
    lsCount: turunPerLs.length,
    rowCount: overallTurunTotals.itemCount,
    itemCount: overallTurunTotals.itemCount,
    totalPkg: toCleanZero(overallTurunTotals.totalPkg),
    totalFrc: toCleanZero(overallTurunTotals.totalFrc),
  };

  // 3. Item belum dicek / tertinggal (> batasTertinggal hari dari endDate, atau belum pernah dicek)
  const scopeItems = getItemCekScope(safeItems).filter(matchesItemGrup);
  const tertinggalRows = [];

  for (const item of scopeItems) {
    if (!item) continue;
    const lastCheckDate = lastCheckUntilEndByItem.get(item.id) || null;
    if (!isTertinggal(lastCheckDate, end, batasTertinggal)) continue;

    const daysSince = lastCheckDate
      ? selisihHariKalender(lastCheckDate, end)
      : null;
    const grupCode = normalizeGrupCode(item.grup);

    tertinggalRows.push({
      id: item.id,
      code: String(item.code ?? '').trim(),
      name: String(item.name ?? '').trim() || '-',
      grup: grupCode || '-',
      lastCheckDate,
      lastCheckLabel: lastCheckDate
        ? formatDateID(lastCheckDate)
        : NEVER_CHECKED_LABEL,
      daysSince,
    });
  }

  tertinggalRows.sort((a, b) => {
    const aNever = a.lastCheckDate === null;
    const bNever = b.lastCheckDate === null;
    if (aNever !== bNever) return aNever ? -1 : 1;
    if (!aNever && !bNever && a.lastCheckDate !== b.lastCheckDate) {
      return a.lastCheckDate < b.lastCheckDate ? -1 : 1;
    }
    const cmpName = compareTextID(a.name, b.name);
    if (cmpName !== 0) return cmpName;
    return compareTextID(a.code, b.code);
  });

  const selisihTotal = minusCount + lebihCount + campuranCount;

  return {
    meta: {
      title: 'Laporan Cek Stok Gudang',
      startDate: start,
      endDate: end,
      startDateLabel: formatDateID(start),
      endDateLabel: formatDateID(end),
      generatedDate: safeToday,
      generatedDateLabel: formatDateID(safeToday),
      grupFilter: activeGrupFilter,
      grupFilterLabel,
      batasTertinggal,
      scopeCount: scopeItems.length,
    },
    summary: {
      totalCek,
      pasCount,
      minusCount,
      lebihCount,
      campuranCount,
      selisihTotal,
      turunLsCount: turunTotal.lsCount,
      turunRowCount: turunTotal.rowCount,
      turunTotalPkg: turunTotal.totalPkg,
      turunTotalFrc: turunTotal.totalFrc,
      tertinggalCount: tertinggalRows.length,
      hasRangeActivity: totalCek > 0 || turunTotal.rowCount > 0,
      hasAnyData:
        totalCek > 0 || turunTotal.rowCount > 0 || tertinggalRows.length > 0,
    },
    selisihRows,
    turunPerPengirim,
    turunPerLs,
    turunTotal,
    tertinggalRows,
  };
}
