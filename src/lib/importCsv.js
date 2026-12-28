/**
 * Parser & validator import CSV / teks daftar barang dengan pratinjau error per baris.
 * Mendukung pemisah koma (,), titik koma (;), atau tab.
 */

import { normalizeGrupCode } from './grup.js';

const HEADER_ALIASES = {
  code: ['kode', 'code', 'sku', 'kode_barang', 'kode barang', 'item_code'],
  name: ['nama', 'name', 'nama_barang', 'nama barang', 'nama_item', 'nama item', 'item'],
  grup: ['grup', 'group', 'kelompok'],
  sys_pkg: ['onhand_pkg', 'onhand pkg', 'sys_pkg', 'stok_pkg', 'stok pkg', 'pkg', 'komputer_pkg', 'komputer pkg'],
  sys_frc: ['onhand_frc', 'onhand frc', 'sys_frc', 'stok_frc', 'stok frc', 'frc', 'komputer_frc', 'komputer frc'],
  avail_pkg: ['avail_pkg', 'avail pkg', 'available_pkg', 'available pkg'],
  avail_frc: ['avail_frc', 'avail frc', 'available_frc', 'available frc'],
  barcode: ['barcode', 'ean', 'kode_barcode'],
};

function detectDelimiter(headerLine) {
  const semi = (headerLine.match(/;/g) || []).length;
  const comma = (headerLine.match(/,/g) || []).length;
  const tab = (headerLine.match(/\t/g) || []).length;
  if (tab >= semi && tab >= comma && tab > 0) return '\t';
  if (semi >= comma && semi > 0) return ';';
  return ',';
}

function splitCsvRow(line, delimiter) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseStrictNonNegInt(raw, fieldLabel) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '' || trimmed === '-') {
    return { ok: true, value: 0 };
  }
  if (/^-\d+$/.test(trimmed)) {
    return {
      ok: false,
      error: `${fieldLabel} bernilai negatif ("${trimmed}")`,
    };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      error: `${fieldLabel} bukan angka bulat ("${trimmed}")`,
    };
  }
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(num) || num < 0) {
    return { ok: false, error: `${fieldLabel} tidak valid ("${trimmed}")` };
  }
  return { ok: true, value: num };
}

function mapColumns(headerCells) {
  const map = {};
  for (let i = 0; i < headerCells.length; i += 1) {
    const norm = headerCells[i]
      .replace(/^\uFEFF/, '')
      .trim()
      .toLowerCase();
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(norm) && map[field] === undefined) {
        map[field] = i;
      }
    }
  }
  return map;
}

/**
 * Parse dan validasi teks CSV item stok sebelum disimpan.
 * Mengembalikan { validRows, errorRows, matchedRows, newRows, totalDataRows, delimiter }.
 */
export function parseAndValidateCsvImport(rawText, existingItems = []) {
  const cleanText = String(rawText ?? '').replace(/^\uFEFF/, '');
  const rawLines = cleanText.split(/\r?\n/);

  const nonEmptyLines = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    if (rawLines[i].trim() !== '') {
      nonEmptyLines.push({ lineNum: i + 1, text: rawLines[i] });
    }
  }

  if (nonEmptyLines.length === 0) {
    return {
      error: 'File CSV kosong. Pastikan ada baris header dan data barang.',
      validRows: [],
      errorRows: [],
      matchedRows: [],
      newRows: [],
      totalDataRows: 0,
    };
  }

  const delimiter = detectDelimiter(nonEmptyLines[0].text);
  const firstCells = splitCsvRow(nonEmptyLines[0].text, delimiter);
  const colMap = mapColumns(firstCells);

  const hasHeader = colMap.name !== undefined || colMap.code !== undefined;
  let dataStartIdx = 0;
  let effectiveCols = colMap;

  if (hasHeader) {
    dataStartIdx = 1;
  } else {
    // Tanpa header: asumsikan urutan Kode, Nama, OnHand PKG, OnHand FRC, Avail PKG, Avail FRC, Grup
    effectiveCols = {
      code: 0,
      name: 1,
      sys_pkg: 2,
      sys_frc: 3,
      avail_pkg: 4,
      avail_frc: 5,
      grup: 6,
    };
  }

  if (effectiveCols.name === undefined) {
    return {
      error:
        'Kolom "Nama" / "Nama Barang" tidak ditemukan pada baris header CSV.',
      validRows: [],
      errorRows: [],
      matchedRows: [],
      newRows: [],
      totalDataRows: 0,
    };
  }

  const existingByCode = new Map();
  for (const item of existingItems) {
    const c = String(item?.code ?? '').trim().toLowerCase();
    if (!c) continue;
    const list = existingByCode.get(c);
    if (list) list.push(item);
    else existingByCode.set(c, [item]);
  }

  const seenFileCodes = new Map();
  const validRows = [];
  const errorRows = [];
  const matchedRows = [];
  const newRows = [];

  for (let i = dataStartIdx; i < nonEmptyLines.length; i += 1) {
    const { lineNum, text } = nonEmptyLines[i];
    const cells = splitCsvRow(text, delimiter);
    const rowErrors = [];

    const getCell = (field) => {
      const idx = effectiveCols[field];
      return idx !== undefined && idx < cells.length ? cells[idx] : '';
    };

    const code = getCell('code').trim();
    const name = getCell('name').trim();
    const rawGrup = getCell('grup').trim();
    const rawSysPkg = getCell('sys_pkg');
    const rawSysFrc = getCell('sys_frc');
    const rawAvailPkg = getCell('avail_pkg');
    const rawAvailFrc = getCell('avail_frc');

    if (!name) {
      rowErrors.push('Nama barang wajib diisi');
    }

    const pkgRes = parseStrictNonNegInt(rawSysPkg, 'Stok PKG');
    if (!pkgRes.ok) rowErrors.push(pkgRes.error);

    const frcRes = parseStrictNonNegInt(rawSysFrc, 'Stok FRC');
    if (!frcRes.ok) rowErrors.push(frcRes.error);

    const availPkgRes =
      effectiveCols.avail_pkg !== undefined
        ? parseStrictNonNegInt(rawAvailPkg, 'Available PKG')
        : { ok: true, value: pkgRes.ok ? pkgRes.value : 0 };
    if (!availPkgRes.ok) rowErrors.push(availPkgRes.error);

    const availFrcRes =
      effectiveCols.avail_frc !== undefined
        ? parseStrictNonNegInt(rawAvailFrc, 'Available FRC')
        : { ok: true, value: frcRes.ok ? frcRes.value : 0 };
    if (!availFrcRes.ok) rowErrors.push(availFrcRes.error);

    let normalizedGrup = null;
    if (rawGrup) {
      normalizedGrup = normalizeGrupCode(rawGrup);
      if (!normalizedGrup) {
        rowErrors.push(`Kode grup tidak valid ("${rawGrup}", gunakan G1-G7 atau RBT)`);
      }
    }

    if (code) {
      const codeKey = code.toLowerCase();
      if (seenFileCodes.has(codeKey)) {
        rowErrors.push(
          `Kode "${code}" duplikat dengan baris ${seenFileCodes.get(codeKey)}`
        );
      } else {
        seenFileCodes.set(codeKey, lineNum);
      }
    }

    if (rowErrors.length > 0) {
      errorRows.push({
        rowNumber: lineNum,
        rawLine: text,
        code,
        name,
        errors: rowErrors,
      });
      continue;
    }

    const existingMatches = code
      ? existingByCode.get(code.toLowerCase()) || []
      : [];
    const isMatched = existingMatches.length > 0;

    const row = {
      rowNumber: lineNum,
      code: code || null,
      name,
      grup: normalizedGrup,
      sys_pkg: pkgRes.value,
      sys_frc: frcRes.value,
      avail_pkg: availPkgRes.value,
      avail_frc: availFrcRes.value,
      isMatched,
      existingMatches,
    };

    validRows.push(row);
    if (isMatched) matchedRows.push(row);
    else newRows.push(row);
  }

  return {
    error: '',
    delimiter,
    totalDataRows: nonEmptyLines.length - dataStartIdx,
    validRows,
    errorRows,
    matchedRows,
    newRows,
  };
}

export function buildImportTemplateCsv() {
  const bom = '\uFEFF';
  const lines = [
    'Kode;Nama Barang;Grup;Stok PKG;Stok FRC;Available PKG;Available FRC',
    '100201;Minyak Goreng 1L Dus;G1;15;4;15;4',
    '100202;Gula Pasir 1Kg Bal;G2;8;0;6;0',
    '100203;Kopi Sachet Renteng;RBT;20;6;20;6',
  ];
  return bom + lines.join('\r\n') + '\r\n';
}
