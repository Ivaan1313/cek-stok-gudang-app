/**
 * Analisis peringatan stok minus dan stok rendah untuk halaman Hari Ini.
 */

import { getCheckStatus, getItemOut } from './format.js';
import { getIsiPerPkg } from './isiPerPkg.js';

const THRESHOLD_STORAGE_KEY = 'cek_stok_low_stock_threshold_v1';
export const DEFAULT_LOW_STOCK_PKG = 2;

export function readLowStockThreshold() {
  if (typeof window === 'undefined') return DEFAULT_LOW_STOCK_PKG;
  try {
    const raw = window.localStorage.getItem(THRESHOLD_STORAGE_KEY);
    if (raw === null) return DEFAULT_LOW_STOCK_PKG;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 9999) {
      return DEFAULT_LOW_STOCK_PKG;
    }
    return parsed;
  } catch {
    return DEFAULT_LOW_STOCK_PKG;
  }
}

export function writeLowStockThreshold(val) {
  const safe = Math.max(0, Math.min(9999, Math.trunc(Number(val) || 0)));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THRESHOLD_STORAGE_KEY, String(safe));
    } catch {
      // Abaikan bila storage diblokir
    }
  }
  return safe;
}

/**
 * Hitung daftar peringatan stok minus (selisih minus / stok keluar negatif)
 * dan stok rendah (stok komputer <= ambang PKG).
 */
export function analyzeStockAlerts({
  items = [],
  checks = [],
  today = '',
  lowStockPkgThreshold = DEFAULT_LOW_STOCK_PKG,
} = {}) {
  const safeThreshold = Math.max(0, Math.trunc(Number(lowStockPkgThreshold) || 0));

  // Ambil cek terbaru per item (prioritas cek hari ini, lalu cek terakhir sebelumnya)
  const latestCheckByItem = new Map();
  for (const chk of Array.isArray(checks) ? checks : []) {
    if (!chk || chk.item_id === undefined || chk.item_id === null) continue;
    const dateStr = String(chk.check_date || '').slice(0, 10);
    const prev = latestCheckByItem.get(chk.item_id);
    if (!prev || dateStr > String(prev.check_date || '').slice(0, 10)) {
      latestCheckByItem.set(chk.item_id, chk);
    }
  }

  const minusItems = [];
  const lowStockItems = [];

  for (const item of Array.isArray(items) ? items : []) {
    if (!item) continue;
    const sysPkg = Number(item.sys_pkg) || 0;
    const sysFrc = Number(item.sys_frc) || 0;
    const availPkg = Number(item.avail_pkg) || 0;
    const availFrc = Number(item.avail_frc) || 0;

    const latestCheck = latestCheckByItem.get(item.id) || null;
    const latestStatus = latestCheck
      ? getCheckStatus(
          latestCheck.phys_pkg,
          latestCheck.phys_frc,
          latestCheck.sys_pkg,
          latestCheck.sys_frc
        )
      : null;

    const itemOut = getItemOut(
      sysPkg,
      sysFrc,
      availPkg,
      availFrc,
      getIsiPerPkg(item.code, item)
    );
    const isMinusCheck =
      latestStatus &&
      (latestStatus.type === 'minus' ||
        (latestStatus.type === 'selisih' &&
          (latestStatus.diffPkg < 0 || latestStatus.diffFrc < 0)));
    const isNegativeStock = sysPkg < 0 || sysFrc < 0 || itemOut.isNegative;

    if (isMinusCheck || isNegativeStock) {
      const reason = isMinusCheck
        ? `${latestStatus.label} (cek ${
            String(latestCheck.check_date || '').slice(0, 10) === today
              ? 'hari ini'
              : String(latestCheck.check_date || '').slice(0, 10)
          })`
        : 'Stok keluar minus (OnHand < Available)';
      minusItems.push({
        item,
        reason,
        latestCheck,
        latestStatus,
      });
    }

    if (sysPkg <= safeThreshold) {
      const isEmpty = sysPkg === 0 && sysFrc === 0;
      lowStockItems.push({
        item,
        isEmpty,
        reason: isEmpty
          ? 'Stok komputer kosong (0 PKG · 0 FRC)'
          : `Stok rendah (${sysPkg} PKG · ${sysFrc} FRC)`,
      });
    }
  }

  // Urutkan stok rendah: habis dulu, lalu PKG terkecil
  lowStockItems.sort((a, b) => {
    if (a.isEmpty !== b.isEmpty) return a.isEmpty ? -1 : 1;
    if ((a.item.sys_pkg || 0) !== (b.item.sys_pkg || 0)) {
      return (a.item.sys_pkg || 0) - (b.item.sys_pkg || 0);
    }
    return (a.item.sys_frc || 0) - (b.item.sys_frc || 0);
  });

  return {
    minusItems,
    lowStockItems,
    totalAlerts: minusItems.length + lowStockItems.length,
  };
}
