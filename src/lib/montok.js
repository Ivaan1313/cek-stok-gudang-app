export const VALID_UOMS = new Set([
  'RCG',
  'CAR',
  'BOX',
  'BAL',
  'BAG',
  'ZAK',
  'JAR',
]);

const ITEM_CODE_RE = /^\d{5,6}$/;
const UNSIGNED_INT_RE = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)$/;
const NUMERIC_COLUMN_COUNT = 8;

/**
 * Parse satu token angka MONTOK:
 * - "-" tunggal -> 0
 * - "(1)" / "(1,234)" -> -1 / -1234
 * - pemisah ribuan koma atau titik (1,234 / 1.234) dibuang
 * Mengembalikan null bila bukan token angka yang valid.
 */
export function parseMontokNumber(rawToken) {
  if (typeof rawToken !== 'string') return null;
  const trimmed = rawToken.trim();
  if (!trimmed) return null;

  if (trimmed === '-') {
    return 0;
  }

  let isNegative = false;
  let numStr = trimmed;

  const parenMatch = /^\(([^()]+)\)$/.exec(trimmed);
  if (parenMatch) {
    isNegative = true;
    numStr = parenMatch[1].trim();
  } else if (trimmed.startsWith('-') && trimmed.length > 1) {
    isNegative = true;
    numStr = trimmed.slice(1).trim();
  }

  if (!UNSIGNED_INT_RE.test(numStr)) {
    return null;
  }

  const digitsOnly = numStr.replace(/[.,]/g, '');
  const value = Number.parseInt(digitsOnly, 10);
  if (!Number.isSafeInteger(value)) {
    return null;
  }

  if (value === 0) {
    return 0;
  }

  return isNegative ? -value : value;
}

/**
 * Kolom angka ke-8 (Max FRC) kadang menempel langsung dengan tanda hubung remarks (mis. "0-").
 */
function parseLastNumericToken(rawToken) {
  const direct = parseMontokNumber(rawToken);
  if (direct !== null) return direct;

  if (typeof rawToken === 'string' && rawToken.length > 1 && rawToken.endsWith('-')) {
    return parseMontokNumber(rawToken.slice(0, -1));
  }

  return null;
}

/**
 * Gabungkan text items hasil pdf.js menjadi baris teks berdasarkan koordinat y
 * (toleransi kecil), lalu urutkan tiap baris dari kiri ke kanan (x ascending).
 */
export function groupPdfTextItemsToLines(textItems, yTolerance = 2.5) {
  if (!Array.isArray(textItems) || textItems.length === 0) {
    return [];
  }

  const normalized = [];
  for (const item of textItems) {
    if (!item || typeof item.str !== 'string') continue;
    const str = item.str.trim();
    if (!str) continue;
    const transform = Array.isArray(item.transform) ? item.transform : null;
    if (!transform || transform.length < 6) continue;
    const x = Number(transform[4]);
    const y = Number(transform[5]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    normalized.push({ str, x, y });
  }

  if (normalized.length === 0) {
    return [];
  }

  // Koordinat y PDF naik ke atas: urutkan dari atas ke bawah (y descending)
  normalized.sort((a, b) => {
    if (b.y !== a.y) return b.y - a.y;
    return a.x - b.x;
  });

  const rows = [];
  for (const item of normalized) {
    let targetRow = null;
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      if (Math.abs(item.y - rows[i].y) <= yTolerance) {
        targetRow = rows[i];
        break;
      }
      if (rows[i].y - item.y > yTolerance) {
        break;
      }
    }

    if (targetRow) {
      targetRow.items.push(item);
    } else {
      rows.push({ y: item.y, items: [item] });
    }
  }

  return rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    return row.items.map((entry) => entry.str).join(' ');
  });
}

function parseMontokLine(rawLine) {
  if (typeof rawLine !== 'string') return null;

  // Rapatkan angka berkurung yang mungkin terpisah spasi dari ekstraksi PDF, mis. "( 1 )" -> "(1)"
  const normalizedLine = rawLine
    .trim()
    .replace(/\(\s*(\d+(?:[.,]\d{3})*)\s*\)/g, '($1)');

  if (!normalizedLine) return null;

  const tokens = normalizedLine.split(/\s+/);
  // Minimal: 1 code + 1 name + 1 UOM + 8 kolom angka = 11 token
  if (tokens.length < 3 + NUMERIC_COLUMN_COUNT) {
    return null;
  }

  const code = tokens[0];
  if (!ITEM_CODE_RE.test(code)) {
    return null;
  }

  const maxUomIdx = tokens.length - 1 - NUMERIC_COLUMN_COUNT;
  for (let uomIdx = 2; uomIdx <= maxUomIdx; uomIdx += 1) {
    const candidateUom = tokens[uomIdx].toUpperCase();
    if (!VALID_UOMS.has(candidateUom)) {
      continue;
    }

    const nums = [];
    let allValid = true;
    for (let offset = 1; offset <= NUMERIC_COLUMN_COUNT; offset += 1) {
      const token = tokens[uomIdx + offset];
      const parsed =
        offset === NUMERIC_COLUMN_COUNT
          ? parseLastNumericToken(token)
          : parseMontokNumber(token);
      if (parsed === null) {
        allValid = false;
        break;
      }
      nums.push(parsed);
    }

    if (!allValid) {
      continue;
    }

    const name = tokens.slice(1, uomIdx).join(' ').trim();
    if (!name) {
      continue;
    }

    const [onhandPkg, onhandFrc, availPkg, availFrc] = nums;

    return {
      code,
      name,
      uom: candidateUom,
      onhandPkg,
      onhandFrc,
      availPkg,
      availFrc,
      negativePkg: onhandPkg < 0,
    };
  }

  return null;
}

/**
 * Parse teks laporan MONITORING STOCK (MONTOK).
 * Baris header/supplier/halaman diabaikan. Kode duplikat mengambil kemunculan terakhir.
 */
export function parseMontokText(text) {
  if (!text || typeof text !== 'string') {
    return [];
  }

  const byCode = new Map();
  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    const item = parseMontokLine(line);
    if (item) {
      byCode.set(item.code, item);
    }
  }

  return Array.from(byCode.values());
}
