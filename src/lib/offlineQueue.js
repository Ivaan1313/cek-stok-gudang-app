/**
 * Utilitas mode offline dasar:
 * - Cache snapshot data lokal agar aplikasi tetap terbuka saat sinyal gudang hilang.
 * - Antrean hasil cek stok offline yang tersimpan di HP dan disinkronkan otomatis saat online lagi.
 */

const CACHE_PREFIX = 'cek_stok_cache_v1:';
const QUEUE_PREFIX = 'cek_stok_offline_queue_v1:';

function safeStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isBrowserOnline() {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function isLikelyNetworkError(err) {
  if (!isBrowserOnline()) return true;
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('err_internet_disconnected')
  );
}

export function saveOfflineSnapshot(userId, snapshot) {
  if (!userId) return;
  const storage = safeStorage();
  if (!storage) return;
  try {
    const payload = {
      savedAt: new Date().toISOString(),
      items: Array.isArray(snapshot.items) ? snapshot.items : [],
      checks: Array.isArray(snapshot.checks) ? snapshot.checks : [],
      turunBarang: Array.isArray(snapshot.turunBarang) ? snapshot.turunBarang : [],
      wajibRows: Array.isArray(snapshot.wajibRows) ? snapshot.wajibRows : [],
      settings: snapshot.settings || null,
    };
    storage.setItem(`${CACHE_PREFIX}${userId}`, JSON.stringify(payload));
  } catch {
    // Abaikan bila kuota storage penuh
  }
}

export function loadOfflineSnapshot(userId) {
  if (!userId) return null;
  const storage = safeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readOfflineCheckQueue(userId) {
  if (!userId) return [];
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(`${QUEUE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeOfflineCheckQueue(userId, queue) {
  if (!userId) return;
  const storage = safeStorage();
  if (!storage) return;
  try {
    if (!Array.isArray(queue) || queue.length === 0) {
      storage.removeItem(`${QUEUE_PREFIX}${userId}`);
    } else {
      storage.setItem(`${QUEUE_PREFIX}${userId}`, JSON.stringify(queue));
    }
  } catch {
    // Abaikan bila storage diblokir
  }
}

/**
 * Gabungkan entri cek baru ke dalam antrean (deduplikasi per item_id + check_date).
 */
export function upsertQueueEntry(queue, entry) {
  const list = Array.isArray(queue) ? queue.slice() : [];
  const dateKey = String(entry.check_date || '').slice(0, 10);
  const idx = list.findIndex(
    (q) =>
      String(q.item_id) === String(entry.item_id) &&
      String(q.check_date || '').slice(0, 10) === dateKey
  );
  const normalized = {
    queueId:
      entry.queueId ||
      `offline-${entry.item_id}-${dateKey}-${Date.now()}`,
    item_id: entry.item_id,
    item_name: entry.item_name || '',
    check_date: dateKey,
    phys_pkg: Number(entry.phys_pkg) || 0,
    phys_frc: Number(entry.phys_frc) || 0,
    sys_pkg: Number(entry.sys_pkg) || 0,
    sys_frc: Number(entry.sys_frc) || 0,
    queuedAt: entry.queuedAt || new Date().toISOString(),
  };

  if (idx >= 0) {
    list[idx] = normalized;
  } else {
    list.push(normalized);
  }
  return list;
}

export function enqueueOfflineCheck(userId, entry) {
  const current = readOfflineCheckQueue(userId);
  const next = upsertQueueEntry(current, entry);
  writeOfflineCheckQueue(userId, next);
  return next;
}

export function removeOfflineCheckFromQueue(userId, itemId, checkDate) {
  const current = readOfflineCheckQueue(userId);
  const dateKey = String(checkDate || '').slice(0, 10);
  const next = current.filter(
    (q) =>
      !(
        String(q.item_id) === String(itemId) &&
        String(q.check_date || '').slice(0, 10) === dateKey
      )
  );
  writeOfflineCheckQueue(userId, next);
  return next;
}

/**
 * Overlay hasil cek yang masih menunggu sinkronisasi ke atas daftar checks dari server.
 */
export function mergeOfflineChecksIntoList(serverChecks = [], queue = []) {
  const base = Array.isArray(serverChecks) ? serverChecks.slice() : [];
  if (!Array.isArray(queue) || queue.length === 0) return base;

  const byKey = new Map();
  for (const chk of base) {
    const key = `${chk.item_id}|${String(chk.check_date || '').slice(0, 10)}`;
    byKey.set(key, chk);
  }

  for (const q of queue) {
    const dateKey = String(q.check_date || '').slice(0, 10);
    const key = `${q.item_id}|${dateKey}`;
    byKey.set(key, {
      id: q.queueId,
      item_id: q.item_id,
      check_date: dateKey,
      phys_pkg: q.phys_pkg,
      phys_frc: q.phys_frc,
      sys_pkg: q.sys_pkg,
      sys_frc: q.sys_frc,
      _offlinePending: true,
      _queuedAt: q.queuedAt,
    });
  }

  const merged = Array.from(byKey.values());
  merged.sort((a, b) => {
    const da = String(a.check_date || '').slice(0, 10);
    const db = String(b.check_date || '').slice(0, 10);
    if (da !== db) return da < db ? 1 : -1;
    return 0;
  });
  return merged;
}
