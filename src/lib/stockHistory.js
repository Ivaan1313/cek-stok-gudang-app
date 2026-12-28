/**
 * Riwayat perubahan stok per item (siapa mengubah, kapan, dari berapa jadi berapa).
 * Menggabungkan log audit lokal (edit stok, import, cek fisik, tambah item)
 * dengan riwayat cek Supabase agar tidak mengubah struktur tabel database.
 */

const HISTORY_PREFIX = 'cek_stok_history_v1:';
const MAX_HISTORY_ENTRIES = 1500;

function safeStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStockHistory(userId) {
  if (!userId) return [];
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(`${HISTORY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendStockHistory(userId, entries = []) {
  if (!userId || !Array.isArray(entries) || entries.length === 0) {
    return readStockHistory(userId);
  }
  const current = readStockHistory(userId);
  const nowIso = new Date().toISOString();
  const normalized = entries.map((e, idx) => ({
    id:
      e.id ||
      `hist-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: e.itemId,
    itemName: e.itemName || '',
    itemCode: e.itemCode || '',
    action: e.action || 'edit_stok', // 'edit_stok' | 'cek_fisik' | 'import_stok' | 'tambah_item'
    actor: e.actor || 'Pengguna',
    timestamp: e.timestamp || nowIso,
    checkDate: e.checkDate || null,
    fromPkg:
      e.fromPkg === null || e.fromPkg === undefined ? null : Number(e.fromPkg),
    fromFrc:
      e.fromFrc === null || e.fromFrc === undefined ? null : Number(e.fromFrc),
    toPkg: Number(e.toPkg) || 0,
    toFrc: Number(e.toFrc) || 0,
    note: e.note || '',
  }));

  const next = [...normalized, ...current].slice(0, MAX_HISTORY_ENTRIES);
  const storage = safeStorage();
  if (storage) {
    try {
      storage.setItem(`${HISTORY_PREFIX}${userId}`, JSON.stringify(next));
    } catch {
      // Abaikan bila kuota storage penuh
    }
  }
  return next;
}

export const ACTION_LABELS = {
  edit_stok: 'Ubah Stok Komputer',
  cek_fisik: 'Cek Stok Fisik',
  import_stok: 'Import Data Stok',
  tambah_item: 'Tambah Item Baru',
};

/**
 * Gabungkan riwayat lokal item + riwayat cek Supabase untuk satu item,
 * urut dari yang paling baru.
 */
export function buildItemChangeHistory({
  itemId,
  localHistory = [],
  checks = [],
  actorFallback = 'Pengguna',
}) {
  const targetId = String(itemId);
  const localForItem = (Array.isArray(localHistory) ? localHistory : []).filter(
    (entry) => String(entry.itemId) === targetId
  );

  const loggedCheckDates = new Set();
  for (const entry of localForItem) {
    if (entry.action === 'cek_fisik' && entry.checkDate) {
      loggedCheckDates.add(String(entry.checkDate).slice(0, 10));
    }
  }

  const fromChecks = [];
  for (const chk of Array.isArray(checks) ? checks : []) {
    if (String(chk.item_id) !== targetId) continue;
    const dateKey = String(chk.check_date || '').slice(0, 10);
    if (loggedCheckDates.has(dateKey)) continue;
    fromChecks.push({
      id: `chk-${chk.id || dateKey}`,
      itemId: chk.item_id,
      action: 'cek_fisik',
      actor: actorFallback || 'Pengguna',
      timestamp: `${dateKey}T12:00:00.000Z`,
      dateOnly: dateKey,
      checkDate: dateKey,
      fromPkg: Number(chk.sys_pkg) || 0,
      fromFrc: Number(chk.sys_frc) || 0,
      toPkg: Number(chk.phys_pkg) || 0,
      toFrc: Number(chk.phys_frc) || 0,
      note: chk._offlinePending
        ? 'Cek fisik (menunggu sinkronisasi offline)'
        : 'Cek fisik harian (Komputer → Fisik)',
      source: 'server_check',
    });
  }

  const combined = [...localForItem, ...fromChecks];
  combined.sort((a, b) => {
    const ta = String(a.timestamp || '');
    const tb = String(b.timestamp || '');
    if (ta !== tb) return ta < tb ? 1 : -1;
    return 0;
  });

  return combined;
}
