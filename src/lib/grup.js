export const MIN_JUMLAH_GRUP = 2;
export const MAX_JUMLAH_GRUP = 7;
export const DEFAULT_JUMLAH_GRUP = 3;
export const DEFAULT_BATAS_TERTINGGAL = 7;
export const GRUP_RBT = 'RBT';

const MS_PER_DAY = 86400000;
// 1970-01-05 adalah hari Senin (UTC day number = 4)
const MONDAY_EPOCH_DAY_NUM = 4;

/**
 * Normalisasi jumlah grup ke bilangan bulat 2..7.
 */
export function normalizeJumlahGrup(jumlahGrup) {
  const n = Math.trunc(Number(jumlahGrup));
  if (!Number.isFinite(n)) return DEFAULT_JUMLAH_GRUP;
  return Math.min(MAX_JUMLAH_GRUP, Math.max(MIN_JUMLAH_GRUP, n));
}

/**
 * Parse nomor grup (1..7) dari angka atau string 'G1'..'G7'.
 */
export function parseGrupNomor(value, fallback = 1) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const n = Math.trunc(value);
    if (n >= 1 && n <= MAX_JUMLAH_GRUP) return n;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim().toUpperCase();
    const match = /^G?([1-7])$/.exec(trimmed);
    if (match) return Number(match[1]);
  }
  return fallback;
}

/**
 * Normalisasi nilai kolom items.grup menjadi 'G1'..'G7', 'RBT', atau null.
 */
export function normalizeGrupCode(value) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim().toUpperCase();
  if (!trimmed) return null;
  if (trimmed === GRUP_RBT) return GRUP_RBT;
  const match = /^G?([1-7])$/.exec(trimmed);
  return match ? `G${match[1]}` : null;
}

/**
 * Cek apakah kode grup bernilai khusus 'RBT'.
 */
export function isRbtGrup(value) {
  return normalizeGrupCode(value) === GRUP_RBT;
}

/**
 * Daftar kode grup ['G1', ..., 'GN'].
 */
export function daftarGrup(jumlahGrup = DEFAULT_JUMLAH_GRUP) {
  const count = normalizeJumlahGrup(jumlahGrup);
  const list = [];
  for (let i = 1; i <= count; i += 1) {
    list.push(`G${i}`);
  }
  return list;
}

/**
 * Parse tanggal 'YYYY-MM-DD' menjadi nomor hari UTC (integer) agar bebas geser zona waktu.
 */
function parseUtcDayNum(dateStr) {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr).trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(ms / MS_PER_DAY);
}

/**
 * Format nomor hari UTC kembali ke 'YYYY-MM-DD'.
 */
function formatUtcDayNum(dayNum) {
  const dt = new Date(dayNum * MS_PER_DAY);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Cek apakah tanggal 'YYYY-MM-DD' jatuh pada Sabtu atau Minggu (UTC).
 */
export function isAkhirPekan(tanggalStr) {
  const dayNum = parseUtcDayNum(tanggalStr);
  if (dayNum === null) return false;
  const dow = new Date(dayNum * MS_PER_DAY).getUTCDay();
  return dow === 0 || dow === 6;
}

/**
 * Cek apakah tanggal 'YYYY-MM-DD' jatuh pada hari Senin (UTC).
 */
export function isSenin(tanggalStr) {
  const dayNum = parseUtcDayNum(tanggalStr);
  if (dayNum === null) return false;
  return new Date(dayNum * MS_PER_DAY).getUTCDay() === 1;
}

/**
 * Ambil tanggal hari Senin ('YYYY-MM-DD') dari minggu ISO (Senin..Minggu)
 * yang memuat tanggalStr. Mengembalikan null bila tanggal tidak valid.
 */
export function awalMingguSenin(tanggalStr) {
  const dayNum = parseUtcDayNum(tanggalStr);
  if (dayNum === null) return null;
  const offset = dayNum - MONDAY_EPOCH_DAY_NUM;
  const rem = ((offset % 7) + 7) % 7; // 0=Sen, 1=Sel, ..., 6=Min
  return formatUtcDayNum(dayNum - rem);
}

/**
 * Cek apakah dua tanggal berada dalam minggu Senin-Minggu yang sama.
 */
export function isMingguKerjaSama(tanggalAStr, tanggalBStr) {
  const mondayA = awalMingguSenin(tanggalAStr);
  const mondayB = awalMingguSenin(tanggalBStr);
  if (!mondayA || !mondayB) return false;
  return mondayA === mondayB;
}

/**
 * Jumlah hari kerja (Senin-Jumat) kumulatif sejak Senin 1970-01-05 inklusif.
 */
function cumulativeWeekdays(dayNum) {
  const offset = dayNum - MONDAY_EPOCH_DAY_NUM;
  const weeks = Math.floor(offset / 7);
  const rem = ((offset % 7) + 7) % 7; // 0=Sen, 1=Sel, 2=Rab, 3=Kam, 4=Jum, 5=Sab, 6=Min
  return weeks * 5 + Math.min(rem + 1, 5);
}

/**
 * Hitung selisih hari kerja (Senin-Jumat) dari anchorDateStr ke tanggalStr.
 * Positif bila tanggalStr sesudah anchor, negatif bila sebelum anchor, 0 bila sama.
 */
export function selisihHariKerja(anchorDateStr, tanggalStr) {
  const anchorDay = parseUtcDayNum(anchorDateStr);
  const targetDay = parseUtcDayNum(tanggalStr);
  if (anchorDay === null || targetDay === null) return 0;
  return cumulativeWeekdays(targetDay) - cumulativeWeekdays(anchorDay);
}

export const hariKerjaAntara = selisihHariKerja;

/**
 * Hitung selisih hari kalender (sampaiStr - dariStr) memakai UTC.
 */
export function selisihHariKalender(dariStr, sampaiStr) {
  const startDay = parseUtcDayNum(dariStr);
  const endDay = parseUtcDayNum(sampaiStr);
  if (startDay === null || endDay === null) return null;
  return endDay - startDay;
}

/**
 * Bagi daftar item non-RBT secara rata berurutan ke G1..GN.
 * Item dengan grup 'RBT' tidak ikut dibagi dan tetap dipertahankan terpisah.
 * Urutan: berdasarkan code (item tanpa code di belakang), lalu name.
 * Ukuran grup berbeda maksimal 1, grup awal mendapat sisa.
 * Mengembalikan array { item, grup }.
 */
export function bagiGrup(items, jumlahGrup = DEFAULT_JUMLAH_GRUP) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const eligible = items.filter((item) => !isRbtGrup(item?.grup));
  if (eligible.length === 0) return [];

  const count = normalizeJumlahGrup(jumlahGrup);

  const sorted = eligible
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const codeA = String(a.item?.code ?? '').trim();
      const codeB = String(b.item?.code ?? '').trim();
      const hasCodeA = codeA.length > 0;
      const hasCodeB = codeB.length > 0;

      if (hasCodeA !== hasCodeB) {
        return hasCodeA ? -1 : 1;
      }

      if (hasCodeA && hasCodeB) {
        const cmpCode = codeA.localeCompare(codeB, 'id', {
          numeric: true,
          sensitivity: 'base',
        });
        if (cmpCode !== 0) return cmpCode;
      }

      const nameA = String(a.item?.name ?? '').trim();
      const nameB = String(b.item?.name ?? '').trim();
      const cmpName = nameA.localeCompare(nameB, 'id', {
        numeric: true,
        sensitivity: 'base',
      });
      if (cmpName !== 0) return cmpName;

      return a.index - b.index;
    });

  const total = sorted.length;
  const baseSize = Math.floor(total / count);
  const remainder = total % count;

  const assignments = [];
  let cursor = 0;
  for (let g = 0; g < count; g += 1) {
    const groupSize = baseSize + (g < remainder ? 1 : 0);
    const grupLabel = `G${g + 1}`;
    for (let i = 0; i < groupSize; i += 1) {
      assignments.push({
        item: sorted[cursor].item,
        grup: grupLabel,
      });
      cursor += 1;
    }
  }

  return assignments;
}

/**
 * Hitung grup wajib untuk tanggal tertentu ('YYYY-MM-DD').
 * - Rotasi hanya hari kerja Senin-Jumat.
 * - Sabtu/Minggu -> null (libur, tidak ada grup wajib).
 * - Bila anchor kosong -> anggap tanggal itu sendiri G1 (pada hari kerja).
 */
export function hitungGrupHariIni(
  tanggalStr,
  anchorDateStr,
  anchorGrup = 1,
  jumlahGrup = DEFAULT_JUMLAH_GRUP
) {
  const targetDay = parseUtcDayNum(tanggalStr);
  if (targetDay === null) return null;

  if (isAkhirPekan(tanggalStr)) {
    return null;
  }

  const count = normalizeJumlahGrup(jumlahGrup);
  if (!anchorDateStr || parseUtcDayNum(anchorDateStr) === null) {
    return 'G1';
  }

  const safeAnchorGrup = Math.min(count, Math.max(1, parseGrupNomor(anchorGrup, 1)));
  const selisih = selisihHariKerja(anchorDateStr, tanggalStr);
  const idx = (((safeAnchorGrup - 1 + selisih) % count) + count) % count;
  return `G${idx + 1}`;
}

/**
 * Cari hari kerja berikutnya setelah tanggalStr beserta grupnya.
 * Berguna untuk tampilan akhir pekan atau info rotasi hari kerja berikutnya.
 */
export function grupHariKerjaBerikutnya(
  tanggalStr,
  anchorDateStr,
  anchorGrup = 1,
  jumlahGrup = DEFAULT_JUMLAH_GRUP
) {
  const startDay = parseUtcDayNum(tanggalStr);
  if (startDay === null) return null;

  let nextDay = startDay + 1;
  while (true) {
    const nextStr = formatUtcDayNum(nextDay);
    if (!isAkhirPekan(nextStr)) {
      const grup = hitungGrupHariIni(
        nextStr,
        anchorDateStr,
        anchorGrup,
        jumlahGrup
      );
      return { tanggal: nextStr, grup };
    }
    nextDay += 1;
  }
}

/**
 * Cek apakah tanggal cek terakhir sudah tertinggal (> batasHari hari kalender).
 * - true bila belum pernah dicek (lastCheckDateStr kosong) ATAU selisih hari kalender > batasHari.
 * - Untuk item baru yang belum pernah dicek, pemanggil dapat meneruskan created_at sebagai referensi.
 */
export function isTertinggal(
  lastCheckDateStr,
  todayStr,
  batasHari = DEFAULT_BATAS_TERTINGGAL
) {
  if (!lastCheckDateStr) return true;
  const diff = selisihHariKalender(lastCheckDateStr, todayStr);
  if (diff === null) return true;
  return diff > batasHari;
}
