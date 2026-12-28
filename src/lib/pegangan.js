/**
 * Utilitas murni untuk fitur Item Pegangan dan cakupan cek stok.
 */

/**
 * Cek apakah sebuah item ditandai sebagai item pegangan.
 */
export function isPegangan(item) {
  return Boolean(item && item.pegangan === true);
}

/**
 * Ambil hanya item yang berstatus pegangan.
 */
export function getPeganganItems(items) {
  if (!Array.isArray(items)) return [];
  return items.filter(isPegangan);
}

/**
 * True bila minimal 1 item berstatus pegangan (Mode Pegangan aktif).
 */
export function isModePegangan(items) {
  if (!Array.isArray(items)) return false;
  return items.some(isPegangan);
}

/**
 * Cakupan item untuk grup cek bergilir dan tab Hari Ini:
 * hanya item pegangan bila mode pegangan aktif, selain itu semua item (mode lama).
 */
export function getItemCekScope(items) {
  if (!Array.isArray(items)) return [];
  if (isModePegangan(items)) {
    return getPeganganItems(items);
  }
  return items.slice();
}

/**
 * Pecah teks daftar kode (baris baru, koma, titik koma, tab, spasi),
 * trim, buang entri kosong, dan deduplikasi case-insensitive
 * sambil mempertahankan urutan serta teks pertama.
 */
export function parseDaftarKode(text) {
  if (text === null || text === undefined) return [];
  const tokens = String(text).split(/[\s,;]+/);
  const seen = new Set();
  const result = [];

  for (const raw of tokens) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

/**
 * Analisis kecocokan daftar kode terhadap daftar item (case-insensitive setelah trim).
 * Bila ada beberapa item dengan kode duplikat yang sama, semua item cocok masuk
 * matchedItems (serta alreadyPeganganItems / toMarkItems), sementara matchedCodes unik.
 */
export function analisisTandaiKode(items, codes) {
  const normalizedCodes = [];
  const seenCodes = new Set();

  const rawList =
    typeof codes === 'string'
      ? parseDaftarKode(codes)
      : Array.isArray(codes)
        ? codes
        : [];

  for (const entry of rawList) {
    const cleaned = String(entry ?? '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seenCodes.has(key)) continue;
    seenCodes.add(key);
    normalizedCodes.push(cleaned);
  }

  const itemsByCode = new Map();
  if (Array.isArray(items)) {
    for (const item of items) {
      const codeKey = String(item?.code ?? '').trim().toLowerCase();
      if (!codeKey) continue;
      const bucket = itemsByCode.get(codeKey);
      if (bucket) {
        bucket.push(item);
      } else {
        itemsByCode.set(codeKey, [item]);
      }
    }
  }

  const matchedItems = [];
  const matchedCodes = [];
  const missingCodes = [];
  const alreadyPeganganItems = [];
  const toMarkItems = [];

  for (const code of normalizedCodes) {
    const key = code.toLowerCase();
    const matches = itemsByCode.get(key);
    if (matches && matches.length > 0) {
      matchedCodes.push(code);
      for (const item of matches) {
        matchedItems.push(item);
        if (isPegangan(item)) {
          alreadyPeganganItems.push(item);
        } else {
          toMarkItems.push(item);
        }
      }
    } else {
      missingCodes.push(code);
    }
  }

  return {
    codes: normalizedCodes,
    matchedItems,
    matchedCodes,
    missingCodes,
    alreadyPeganganItems,
    toMarkItems,
  };
}

/**
 * Filter daftar item berdasarkan status pegangan: 'semua' | 'pegangan' | 'bukan'.
 */
export function filterPegangan(items, filter = 'semua') {
  if (!Array.isArray(items)) return [];
  const mode = String(filter || 'semua').trim().toLowerCase();
  if (mode === 'pegangan') {
    return items.filter(isPegangan);
  }
  if (mode === 'bukan') {
    return items.filter((item) => !isPegangan(item));
  }
  return items.slice();
}
