/**
 * Tabel bawaan & override lokal untuk jumlah FRC per 1 PKG per kode barang.
 * Disimpan tanpa migrasi database (kode bawaan + localStorage).
 */

export const ISI_PER_PKG_STORAGE_KEY = 'cek_stok_isi_per_pkg_v1';

/**
 * Tabel bawaan: kode barang (string) -> isi FRC per 1 PKG.
 * Sumber awal: 119 entri dari isi_per_pkg.json.
 */
export const ISI_PER_PKG_BAWAAN = Object.freeze({
  '176612': 120,
  '100493': 40,
  '438793': 12,
  '109115': 10,
  '438791': 6,
  '438792': 24,
  '108161': 480,
  '108162': 60,
  '439969': 480,
  '440329': 60,
  '440557': 60,
  '438849': 12,
  '439693': 12,
  '107011': 1,
  '107039': 12,
  '107383': 6,
  '107043': 4,
  '109299': 60,
  '145708': 60,
  '120605': 60,
  '436706': 24,
  '440128': 54,
  '440129': 54,
  '440130': 54,
  '440074': 12,
  '439982': 24,
  '439981': 10,
  '184556': 48,
  '424928': 24,
  '424931': 24,
  '424932': 24,
  '424930': 24,
  '424933': 24,
  '436584': 24,
  '433634': 12,
  '436989': 48,
  '438270': 48,
  '439034': 10,
  '439036': 10,
  '439978': 10,
  '439979': 24,
  '439560': 1,
  '439719': 10,
  '439720': 10,
  '439722': 24,
  '439723': 24,
  '439721': 24,
  '110037': 10,
  '110039': 10,
  '110040': 10,
  '110041': 10,
  '437824': 24,
  '108198': 480,
  '413247': 10,
  '434487': 10,
  '437320': 24,
  '108959': 24,
  '107437': 40,
  '107394': 20,
  '436889': 40,
  '106998': 40,
  '436891': 20,
  '107042': 24,
  '108187': 480,
  '440427': 480,
  '103069': 48,
  '110038': 10,
  '123036': 10,
  '165758': 10,
  '169615': 288,
  '422511': 24,
  '438197': 200,
  '438198': 200,
  '438790': 12,
  '439151': 60,
  '439152': 60,
  '439153': 60,
  '439154': 60,
  '439155': 60,
  '437738': 30,
  '439694': 30,
  '413554': 48,
  '413557': 48,
  '413559': 48,
  '413562': 48,
  '413587': 24,
  '413595': 24,
  '413597': 24,
  '413598': 24,
  '413599': 24,
  '413679': 48,
  '413684': 48,
  '413709': 144,
  '423830': 12,
  '423831': 12,
  '424596': 144,
  '424598': 144,
  '424600': 144,
  '424603': 144,
  '432428': 24,
  '434276': 144,
  '434277': 144,
  '437606': 36,
  '437633': 72,
  '437634': 72,
  '439028': 72,
  '439642': 48,
  '439643': 48,
  '439644': 48,
  '434278': 144,
  '438523': 12,
  '440412': 96,
  '440413': 96,
  '440414': 96,
  '439118': 10,
  '439573': 1,
  '124971': 40,
  '145210': 40,
  '423065': 200,
});

function normalizeCodeKey(code) {
  if (code === null || code === undefined) return '';
  return String(code).trim();
}

function parsePositiveIsi(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function getSafeStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Baca peta override lokal (kode -> isi FRC per PKG) dari localStorage.
 * Aman dipanggil di lingkungan tanpa localStorage (Node/test).
 */
export function readIsiPerPkgOverrides() {
  const storage = getSafeStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(ISI_PER_PKG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean = {};
    for (const [k, v] of Object.entries(parsed)) {
      const key = normalizeCodeKey(k);
      const val = parsePositiveIsi(v);
      if (key && val !== null) {
        clean[key] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

/**
 * Tulis peta override lokal ke localStorage secara aman.
 */
export function writeIsiPerPkgOverrides(overrides) {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    const clean = {};
    if (overrides && typeof overrides === 'object' && !Array.isArray(overrides)) {
      for (const [k, v] of Object.entries(overrides)) {
        const key = normalizeCodeKey(k);
        const val = parsePositiveIsi(v);
        if (key && val !== null) {
          clean[key] = val;
        }
      }
    }
    storage.setItem(ISI_PER_PKG_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

/**
 * Simpan atau hapus override lokal isi per PKG untuk suatu kode barang.
 * Jika isi kosong/null/tidak valid (<= 0), override untuk kode tersebut dihapus.
 */
export function setIsiPerPkgOverride(code, isi) {
  const key = normalizeCodeKey(code);
  const current = readIsiPerPkgOverrides();
  if (!key) return current;

  const parsed = parsePositiveIsi(isi);
  if (parsed === null) {
    delete current[key];
  } else {
    current[key] = parsed;
  }

  writeIsiPerPkgOverrides(current);
  return current;
}

/**
 * Ambil jumlah isi FRC per 1 PKG dengan urutan prioritas:
 * 1. item.isi_per_pkg bila ada dan valid (> 0)
 * 2. Override localStorage berdasarkan String(code)
 * 3. Tabel bawaan ISI_PER_PKG_BAWAAN berdasarkan String(code)
 * 4. null bila tidak diketahui
 */
export function getIsiPerPkg(code, item = null) {
  const fromItem = parsePositiveIsi(item?.isi_per_pkg);
  if (fromItem !== null) return fromItem;

  const key = normalizeCodeKey(code ?? item?.code);
  if (!key) return null;

  const overrides = readIsiPerPkgOverrides();
  const fromOverride = parsePositiveIsi(overrides[key]);
  if (fromOverride !== null) return fromOverride;

  if (Object.prototype.hasOwnProperty.call(ISI_PER_PKG_BAWAAN, key)) {
    const fromDefault = parsePositiveIsi(ISI_PER_PKG_BAWAAN[key]);
    if (fromDefault !== null) return fromDefault;
  }

  return null;
}
