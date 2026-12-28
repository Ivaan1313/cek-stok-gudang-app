const MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const DAYS_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export function getTodayDateStr() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateID(dateStr) {
  if (!dateStr) return '-';
  const parts = String(dateStr).slice(0, 10).split('-');
  if (parts.length !== 3) return dateStr;
  const year = Number(parts[0]);
  const monthIndex = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (Number.isNaN(year) || Number.isNaN(monthIndex) || Number.isNaN(day)) {
    return dateStr;
  }
  const monthName = MONTHS_ID[monthIndex] || parts[1];
  return `${day} ${monthName} ${year}`;
}

export function formatTodayLongID(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).slice(0, 10).split('-');
  if (parts.length !== 3) return dateStr;
  const dateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dateObj.getTime())) return dateStr;
  const dayName = DAYS_ID[dateObj.getDay()];
  return `${dayName}, ${formatDateID(dateStr)}`;
}

/**
 * Hitung selisih fisik dikurangi komputer per PKG dan FRC apa adanya.
 */
export function getCheckStatus(physPkg, physFrc, sysPkg, sysFrc) {
  const diffPkg = Number(physPkg) - Number(sysPkg);
  const diffFrc = Number(physFrc) - Number(sysFrc);

  if (diffPkg === 0 && diffFrc === 0) {
    return {
      type: 'pas',
      label: 'Pas',
      diffPkg,
      diffFrc,
      hasDiff: false,
    };
  }

  if (diffPkg <= 0 && diffFrc <= 0) {
    return {
      type: 'minus',
      label: `Minus ${Math.abs(diffPkg)}/${Math.abs(diffFrc)}`,
      diffPkg,
      diffFrc,
      hasDiff: true,
    };
  }

  if (diffPkg >= 0 && diffFrc >= 0) {
    return {
      type: 'lebih',
      label: `Lebih ${diffPkg}/${diffFrc}`,
      diffPkg,
      diffFrc,
      hasDiff: true,
    };
  }

  const pkgText = diffPkg > 0 ? `+${diffPkg}` : `${diffPkg}`;
  const frcText = diffFrc > 0 ? `+${diffFrc}` : `${diffFrc}`;
  return {
    type: 'selisih',
    label: `Selisih ${pkgText}/${frcText}`,
    diffPkg,
    diffFrc,
    hasDiff: true,
  };
}

/**
 * Hitung Item Keluar = OnHand - Available per komponen PKG dan FRC apa adanya.
 * Tidak melakukan konversi/pinjam PKG (boleh negatif).
 */
export function getItemOut(sysPkg, sysFrc, availPkg, availFrc) {
  const onhandPkg = Number(sysPkg) || 0;
  const onhandFrc = Number(sysFrc) || 0;
  const availablePkg = Number(availPkg) || 0;
  const availableFrc = Number(availFrc) || 0;

  const rawPkg = onhandPkg - availablePkg;
  const rawFrc = onhandFrc - availableFrc;
  const pkg = Object.is(rawPkg, -0) ? 0 : rawPkg;
  const frc = Object.is(rawFrc, -0) ? 0 : rawFrc;

  return {
    pkg,
    frc,
    hasOutgoing: pkg !== 0 || frc !== 0,
    isNegative: pkg < 0 || frc < 0,
  };
}

/**
 * Format ringkas pasangan PKG dan FRC.
 * compact = false -> "12 PKG / 5 FRC"
 * compact = true  -> "12/5"
 */
export function formatPkgFrc(pkg, frc, compact = false) {
  const pRaw = Number(pkg) || 0;
  const fRaw = Number(frc) || 0;
  const p = Object.is(pRaw, -0) ? 0 : pRaw;
  const f = Object.is(fRaw, -0) ? 0 : fRaw;
  return compact ? `${p}/${f}` : `${p} PKG / ${f} FRC`;
}

export function parseNonNegInt(rawValue, defaultValue = 0) {
  const trimmed = String(rawValue ?? '').trim();
  if (trimmed === '') {
    return { ok: true, value: defaultValue };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, value: 0, error: 'Masukkan angka bulat 0 atau lebih.' };
  }
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(num) || num < 0) {
    return { ok: false, value: 0, error: 'Angka tidak boleh negatif.' };
  }
  return { ok: true, value: num };
}

export function formatErrorID(action, err) {
  const raw = err?.message || String(err || 'Terjadi kesalahan tidak dikenal');
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return `Email atau password salah. (${raw})`;
  }
  if (lower.includes('email not confirmed')) {
    return `Email belum dikonfirmasi. Cek inbox atau folder spam email kamu dulu, lalu masuk lagi. (${raw})`;
  }
  if (lower.includes('user already registered')) {
    return `Email ini sudah terdaftar. Coba langsung masuk ya. (${raw})`;
  }
  if (lower.includes('password should be at least')) {
    return `Password terlalu pendek, minimal 6 karakter ya. (${raw})`;
  }
  if (lower.includes('foreign key')) {
    return `Gagal ${action} karena data masih dipakai di riwayat cek. (${raw})`;
  }
  return `Gagal ${action}: ${raw}`;
}
