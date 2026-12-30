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
 * Hitung Item Keluar = OnHand - Available per komponen PKG dan FRC.
 * Jika isiPerPkg (> 0) diberikan dan FRC mentah < 0 dengan PKG mentah >= 0,
 * lakukan normalisasi pinjam PKG secukupnya (Math.ceil(|frc| / isiPerPkg))
 * HANYA bila hasil PKG setelah pinjam tetap >= 0.
 * Jika isiPerPkg tidak diberikan/invalid, PKG mentah < 0, atau pinjaman
 * membuat PKG negatif, hasil mentah ditampilkan apa adanya.
 */
export function getItemOut(sysPkg, sysFrc, availPkg, availFrc, isiPerPkg) {
  const onhandPkg = Number(sysPkg) || 0;
  const onhandFrc = Number(sysFrc) || 0;
  const availablePkg = Number(availPkg) || 0;
  const availableFrc = Number(availFrc) || 0;

  let rawPkg = onhandPkg - availablePkg;
  let rawFrc = onhandFrc - availableFrc;

  const isi =
    isiPerPkg === null ||
    isiPerPkg === undefined ||
    isiPerPkg === '' ||
    typeof isiPerPkg === 'boolean'
      ? NaN
      : Number(isiPerPkg);

  if (rawFrc < 0 && rawPkg >= 0 && Number.isFinite(isi) && isi > 0) {
    const borrowPkg = Math.ceil(Math.abs(rawFrc) / isi);
    if (rawPkg - borrowPkg >= 0) {
      rawPkg -= borrowPkg;
      rawFrc += borrowPkg * isi;
    }
  }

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

/**
 * Ubah kode grup internal ('G1'..'G7', 'RBT', null) menjadi label jelas di UI.
 */
export function formatGrupLabel(grupCode) {
  if (!grupCode) return 'Tanpa Grup';
  const clean = String(grupCode).trim().toUpperCase();
  if (!clean) return 'Tanpa Grup';
  if (clean === 'RBT') return 'Grup RBT (Cek Senin)';
  const match = /^G([1-7])$/.exec(clean);
  if (match) return `Grup ${match[1]}`;
  return clean;
}

/**
 * Label grup ringkas namun tetap jelas (tanpa singkatan kriptik 'G1').
 */
export function formatGrupShort(grupCode) {
  if (!grupCode) return 'Tanpa Grup';
  const clean = String(grupCode).trim().toUpperCase();
  if (!clean) return 'Tanpa Grup';
  if (clean === 'RBT') return 'RBT (Senin)';
  const match = /^G([1-7])$/.exec(clean);
  if (match) return `Grup ${match[1]}`;
  return clean;
}

/**
 * Label status 1 kata untuk badge baris ringkas: Pas / Minus / Lebih / Selisih.
 */
export function getStatusShortLabel(status) {
  if (!status) return 'Belum';
  if (status.type === 'pas') return 'Pas';
  if (status.type === 'minus') return 'Minus';
  if (status.type === 'lebih') return 'Lebih';
  return 'Selisih';
}

/**
 * Format stempel waktu ISO menjadi tanggal + jam Indonesia, mis. "28 Des 2026, 14:05".
 */
export function formatTimestampID(isoString) {
  if (!isoString) return '-';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  const hours = String(dt.getHours()).padStart(2, '0');
  const minutes = String(dt.getMinutes()).padStart(2, '0');
  return `${formatDateID(`${year}-${month}-${day}`)}, ${hours}:${minutes}`;
}
