import { parseNonNegInt } from './format.js';

export const NO_LS_LABEL = 'Tanpa nomor LS';

/**
 * Normalisasi teks nama item untuk pencocokan duplikat (trim, case-insensitive).
 */
export function normalizeItemName(name) {
  return String(name ?? '').trim().toLowerCase();
}

/**
 * Cari item di master `items` yang namanya persis cocok (trim, case-insensitive).
 */
export function matchItemByName(items, rawName) {
  const target = normalizeItemName(rawName);
  if (!target || !Array.isArray(items)) return null;
  for (const item of items) {
    if (normalizeItemName(item?.name) === target) {
      return item;
    }
  }
  return null;
}

/**
 * Cari apakah item sudah ada di daftar draft form.
 * Pencocokan:
 * - itemId bila dari scan / datalist cocok
 * - nama ternormalisasi (trim, case-insensitive) untuk item manual
 */
export function findExistingDraftIndex(draftItems, candidate) {
  if (!Array.isArray(draftItems) || draftItems.length === 0 || !candidate) {
    return -1;
  }

  const candId = candidate.itemId ?? candidate.item_id ?? null;
  const hasCandId = candId !== null && candId !== undefined && candId !== '';
  const candNormName = normalizeItemName(
    candidate.itemName ?? candidate.item_name ?? ''
  );

  if (hasCandId) {
    const byId = draftItems.findIndex((row) => {
      const rowId = row?.itemId ?? row?.item_id ?? null;
      return rowId !== null && rowId !== undefined && rowId === candId;
    });
    if (byId !== -1) return byId;
  }

  if (candNormName) {
    return draftItems.findIndex((row) => {
      const rowId = row?.itemId ?? row?.item_id ?? null;
      const hasRowId = rowId !== null && rowId !== undefined && rowId !== '';
      if (hasCandId && hasRowId && rowId !== candId) {
        return false;
      }
      const rowNormName = normalizeItemName(
        row?.itemName ?? row?.item_name ?? ''
      );
      return rowNormName === candNormName;
    });
  }

  return -1;
}

/**
 * Pengingat non-blocking bila Nomor LS atau Pengirim masih kosong.
 */
export function getHeaderWarnings(lsNumber, sender) {
  const hasLs = String(lsNumber ?? '').trim() !== '';
  const hasSender = String(sender ?? '').trim() !== '';

  if (!hasLs && !hasSender) {
    return 'Nomor LS dan nama pengirim belum diisi. Tetap bisa disimpan kok kalau memang laporan sebagian.';
  }
  if (!hasLs) {
    return 'Nomor LS belum diisi. Tetap bisa disimpan kok kalau memang tanpa nomor LS.';
  }
  if (!hasSender) {
    return 'Nama pengirim belum diisi. Tetap bisa disimpan kok.';
  }
  return '';
}

/**
 * Validasi satu baris item turun barang.
 * PKG & FRC harus bilangan bulat >= 0 dan total per baris > 0.
 */
export function validateTurunBarangRow(row) {
  const itemName = String(row?.itemName ?? row?.item_name ?? '').trim();
  if (!itemName) {
    return {
      ok: false,
      itemName: '',
      pkg: 0,
      frc: 0,
      error: 'Nama item tidak boleh kosong.',
    };
  }

  const rawPkg = row?.qtyPkg ?? row?.qty_pkg ?? '';
  const rawFrc = row?.qtyFrc ?? row?.qty_frc ?? '';

  const pkgParsed = parseNonNegInt(rawPkg, 0);
  if (!pkgParsed.ok) {
    return {
      ok: false,
      itemName,
      pkg: 0,
      frc: 0,
      error: `Jumlah PKG tidak valid (${pkgParsed.error})`,
    };
  }

  const frcParsed = parseNonNegInt(rawFrc, 0);
  if (!frcParsed.ok) {
    return {
      ok: false,
      itemName,
      pkg: pkgParsed.value,
      frc: 0,
      error: `Jumlah FRC tidak valid (${frcParsed.error})`,
    };
  }

  if (pkgParsed.value === 0 && frcParsed.value === 0) {
    return {
      ok: false,
      itemName,
      pkg: 0,
      frc: 0,
      error: 'Jumlah PKG atau FRC minimal 1 ya (nggak boleh 0/0).',
    };
  }

  return {
    ok: true,
    itemName,
    pkg: pkgParsed.value,
    frc: frcParsed.value,
    error: '',
  };
}

/**
 * Validasi seluruh daftar item & bangun array payload untuk insert batch ke tabel `turun_barang`.
 */
export function validateTurunBarangBatch(rows, header = {}, today = '') {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length === 0) {
    return {
      ok: false,
      error: 'Daftar item masih kosong. Scan barcode atau tambah minimal 1 item dulu ya.',
      rowErrors: {},
      invalidRows: [],
      payloads: [],
      totals: { itemCount: 0, totalPkg: 0, totalFrc: 0 },
    };
  }

  const cleanLs = String(header?.lsNumber ?? header?.ls_number ?? '').trim() || null;
  const cleanSender = String(header?.sender ?? '').trim() || null;
  const cleanDate =
    String(header?.noteDate ?? header?.note_date ?? '').trim() ||
    String(today ?? '').trim();
  const cleanCatatan = String(header?.catatan ?? '').trim() || null;
  const cleanFotoPath =
    String(header?.fotoPath ?? header?.foto_path ?? '').trim() || null;

  const rowErrors = {};
  const invalidRows = [];
  const payloads = [];
  let totalPkg = 0;
  let totalFrc = 0;

  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    const rowKey =
      row?.key !== undefined && row?.key !== null
        ? String(row.key)
        : row?.id !== undefined && row?.id !== null
          ? String(row.id)
          : String(i);

    const res = validateTurunBarangRow(row);
    if (!res.ok) {
      const displayName = res.itemName || `Baris #${i + 1}`;
      rowErrors[rowKey] = res.error;
      invalidRows.push({
        key: rowKey,
        index: i,
        itemName: displayName,
        error: res.error,
      });
    } else {
      payloads.push({
        item_name: res.itemName,
        qty_pkg: res.pkg,
        qty_frc: res.frc,
        sender: cleanSender,
        ls_number: cleanLs,
        note_date: cleanDate,
        catatan: cleanCatatan,
        foto_path: cleanFotoPath,
      });
      totalPkg += res.pkg;
      totalFrc += res.frc;
    }
  }

  if (invalidRows.length > 0) {
    const error =
      invalidRows.length === 1
        ? `Jumlah item "${invalidRows[0].itemName}" belum valid: ${invalidRows[0].error}`
        : `Ada ${invalidRows.length} item yang jumlahnya belum valid (${invalidRows
            .map((r) => `"${r.itemName}"`)
            .join(', ')}). Perbaiki dulu yang ditandai merah ya.`;

    return {
      ok: false,
      error,
      rowErrors,
      invalidRows,
      payloads: [],
      totals: { itemCount: 0, totalPkg: 0, totalFrc: 0 },
    };
  }

  return {
    ok: true,
    error: '',
    rowErrors: {},
    invalidRows: [],
    payloads,
    totals: {
      itemCount: payloads.length,
      totalPkg,
      totalFrc,
    },
  };
}

/**
 * Hitung total jumlah item, PKG, dan FRC untuk sekelompok catatan turun barang.
 */
export function calculateGroupTotals(notes) {
  const list = Array.isArray(notes) ? notes : [];
  let totalPkg = 0;
  let totalFrc = 0;

  for (const note of list) {
    const pkg = Number(note?.qty_pkg ?? note?.qtyPkg);
    const frc = Number(note?.qty_frc ?? note?.qtyFrc);
    if (Number.isFinite(pkg)) totalPkg += pkg;
    if (Number.isFinite(frc)) totalFrc += frc;
  }

  return {
    itemCount: list.length,
    totalPkg,
    totalFrc,
  };
}

/**
 * Kelompokkan riwayat catatan turun barang per (ls_number + note_date + sender).
 * Urutan grup dan item di dalamnya mengikuti urutan `notes` yang masuk (tanggal terbaru dulu).
 */
export function groupTurunBarangNotes(notes) {
  const list = Array.isArray(notes) ? notes : [];
  const groupMap = new Map();

  for (const note of list) {
    if (!note) continue;

    const lsTrim = String(note.ls_number ?? '').trim();
    const senderTrim = String(note.sender ?? '').trim();
    const dateStr = String(note.note_date ?? '').trim().slice(0, 10);

    const key = `${lsTrim.toLowerCase()}||${dateStr}||${senderTrim.toLowerCase()}`;

    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        lsNumber: lsTrim,
        lsLabel: lsTrim || NO_LS_LABEL,
        hasLsNumber: Boolean(lsTrim),
        sender: senderTrim,
        noteDate: dateStr,
        notes: [],
        itemCount: 0,
        totalPkg: 0,
        totalFrc: 0,
        catatan: '',
        catatanList: [],
        fotoPath: null,
      };
      groupMap.set(key, group);
    }

    group.notes.push(note);
  }

  const groups = [];
  for (const group of groupMap.values()) {
    const totals = calculateGroupTotals(group.notes);
    group.itemCount = totals.itemCount;
    group.totalPkg = totals.totalPkg;
    group.totalFrc = totals.totalFrc;

    const seenCatatan = new Set();
    const catatanList = [];
    let firstFotoPath = null;

    for (const note of group.notes) {
      const noteCatatan = String(note?.catatan ?? '').trim();
      if (noteCatatan && !seenCatatan.has(noteCatatan)) {
        seenCatatan.add(noteCatatan);
        catatanList.push(noteCatatan);
      }

      if (!firstFotoPath) {
        const rawFoto = String(note?.foto_path ?? note?.fotoPath ?? '').trim();
        if (rawFoto) {
          firstFotoPath = rawFoto;
        }
      }
    }

    group.catatanList = catatanList;
    group.catatan = catatanList.join('; ');
    group.fotoPath = firstFotoPath;

    groups.push(group);
  }

  return groups;
}
