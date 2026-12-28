import { getCheckStatus } from './format.js';
import {
  DEFAULT_BATAS_TERTINGGAL,
  GRUP_RBT,
  isAkhirPekan,
  isMingguKerjaSama,
  isRbtGrup,
  isSenin,
  isTertinggal,
  normalizeGrupCode,
  selisihHariKalender,
} from './grup.js';

export const WAJIB_ALASAN_ALLOWED = new Set([
  'selisih',
  'sisa',
  'grup',
  'rbt',
  'tertinggal',
]);

// Urutan tie-break bila ada lebih dari satu baris cek_wajib pada tanggal yang sama:
// alasan non-rbt diprioritaskan agar kewajiban lintas minggu tidak tertimpa baris rbt.
const ALASAN_TIE_RANK = {
  selisih: 5,
  sisa: 4,
  grup: 3,
  tertinggal: 2,
  rbt: 1,
};

function normalizeDateStr(value) {
  if (!value) return '';
  return String(value).trim().slice(0, 10);
}

function normalizeAlasan(value) {
  if (!value) return '';
  const cleaned = String(value).trim().toLowerCase();
  return WAJIB_ALASAN_ALLOWED.has(cleaned) ? cleaned : '';
}

/**
 * Buat signature stabil untuk daftar baris wajib hari ini
 * agar pemanggilan upsert ke cek_wajib tidak berulang tanpa perubahan.
 */
export function buildWajibSignature(today, rowsToRecord = []) {
  const todayStr = normalizeDateStr(today);
  if (!Array.isArray(rowsToRecord) || rowsToRecord.length === 0) {
    return `${todayStr}|`;
  }
  const parts = rowsToRecord
    .map((row) => `${row.item_id}:${row.alasan}`)
    .sort();
  return `${todayStr}|${parts.join(',')}`;
}

/**
 * Hitung daftar cek stok wajib hari ini beserta kategori tanpa dobel, progres,
 * dan daftar baris yang perlu dicatat ke tabel cek_wajib.
 *
 * Urutan prioritas (tanpa duplikat):
 *   (a) Prioritas cek ulang selisih (cek terakhir sebelum hari ini selisih)
 *   (b) Sisa belum kecek (termasuk sisa RBT minggu ini)
 *   (c) Grup hari ini + RBT Senin
 *   (d) Tertinggal > 7 hari
 *   + Sudah dicek hari ini
 *   + Di luar daftar
 */
export function hitungDaftarWajib({
  scopeItems,
  items,
  nonScopeItems = [],
  checks = [],
  wajibRows = [],
  today,
  grupHariIni = null,
  batasTertinggal = DEFAULT_BATAS_TERTINGGAL,
} = {}) {
  const effectiveScope = Array.isArray(scopeItems)
    ? scopeItems
    : Array.isArray(items)
      ? items
      : [];
  const effectiveNonScope = Array.isArray(nonScopeItems) ? nonScopeItems : [];
  const effectiveChecks = Array.isArray(checks) ? checks : [];
  const effectiveWajibRows = Array.isArray(wajibRows) ? wajibRows : [];

  const todayStr = normalizeDateStr(today);
  const akhirPekan = isAkhirPekan(todayStr);
  const senin = !akhirPekan && isSenin(todayStr);

  const normalizedGrupHariIni = normalizeGrupCode(grupHariIni);
  const activeGrupHariIni =
    !akhirPekan && normalizedGrupHariIni && normalizedGrupHariIni !== GRUP_RBT
      ? normalizedGrupHariIni
      : null;

  const todayChecksByItem = new Map();
  const latestPriorCheckByItem = new Map();

  for (const chk of effectiveChecks) {
    if (!chk || chk.item_id === null || chk.item_id === undefined) continue;
    const dateStr = normalizeDateStr(chk.check_date);
    if (!dateStr) continue;
    if (dateStr === todayStr) {
      if (!todayChecksByItem.has(chk.item_id)) {
        todayChecksByItem.set(chk.item_id, chk);
      }
    } else if (dateStr < todayStr) {
      const existing = latestPriorCheckByItem.get(chk.item_id);
      if (!existing || dateStr > normalizeDateStr(existing.check_date)) {
        latestPriorCheckByItem.set(chk.item_id, chk);
      }
    }
  }

  // Ambil baris cek_wajib terakhir sebelum hari ini per item
  const latestPriorWajibByItem = new Map();
  for (const row of effectiveWajibRows) {
    if (!row || row.item_id === null || row.item_id === undefined) continue;
    const tanggal = normalizeDateStr(row.tanggal);
    if (!tanggal || tanggal >= todayStr) continue;
    const alasan = normalizeAlasan(row.alasan);
    if (!alasan) continue;

    const existing = latestPriorWajibByItem.get(row.item_id);
    if (!existing || tanggal > existing.tanggal) {
      latestPriorWajibByItem.set(row.item_id, {
        ...row,
        tanggal,
        alasan,
      });
    } else if (tanggal === existing.tanggal) {
      const newRank = ALASAN_TIE_RANK[alasan] || 0;
      const oldRank = ALASAN_TIE_RANK[existing.alasan] || 0;
      if (newRank > oldRank) {
        latestPriorWajibByItem.set(row.item_id, {
          ...row,
          tanggal,
          alasan,
        });
      }
    }
  }

  const hasGroupedItems = effectiveScope.some((it) =>
    Boolean(normalizeGrupCode(it?.grup))
  );
  const hasRbtInScope = effectiveScope.some((it) => isRbtGrup(it?.grup));

  // Mode tanpa grup sama sekali (tidak ada item bergrup termasuk RBT):
  // pertahankan perilaku lama (semua scope wajib), prioritas selisih tetap duluan.
  if (!hasGroupedItems) {
    const priorityList = [];
    const regularList = [];
    const outsideList = [];
    const rowsToRecord = [];
    let wajibCheckedCount = 0;
    let extraCheckedCount = 0;

    for (const item of effectiveScope) {
      const todayChk = todayChecksByItem.get(item.id) || null;
      const priorChk = latestPriorCheckByItem.get(item.id) || null;
      const priorStatus = priorChk
        ? getCheckStatus(
            priorChk.phys_pkg,
            priorChk.phys_frc,
            priorChk.sys_pkg,
            priorChk.sys_frc
          )
        : null;
      const isPriority = Boolean(priorStatus?.hasDiff);

      if (isPriority && todayStr) {
        rowsToRecord.push({
          item_id: item.id,
          tanggal: todayStr,
          alasan: 'selisih',
        });
      }

      if (todayChk) {
        wajibCheckedCount += 1;
        regularList.push({ item, todayCheck: todayChk });
        continue;
      }

      if (isPriority) {
        priorityList.push({
          item,
          priorInfo: { check: priorChk, status: priorStatus },
        });
        continue;
      }

      regularList.push({ item, todayCheck: null });
    }

    for (const item of effectiveNonScope) {
      const todayChk = todayChecksByItem.get(item.id) || null;
      if (todayChk) {
        extraCheckedCount += 1;
      }
      outsideList.push({ item, todayCheck: todayChk });
    }

    return {
      hasGroupedItems: false,
      hasRbtInScope: false,
      isMonday: senin,
      isWeekend: akhirPekan,
      grupHariIni: activeGrupHariIni,
      todayChecksByItem,
      priorityList,
      sisaList: [],
      sisaRbtCount: 0,
      todayGroupList: [],
      todayGroupHasRbt: false,
      tertinggalList: [],
      checkedTodayList: [],
      regularList,
      outsideList,
      wajibTotal: effectiveScope.length,
      wajibCheckedCount,
      extraCheckedCount,
      badgePriorityCount: priorityList.length,
      rowsToRecord,
    };
  }

  // Mode grup aktif (termasuk RBT)
  const priorityList = [];
  const sisaList = [];
  const todayGroupNonRbt = [];
  const todayGroupRbt = [];
  const tertinggalList = [];
  const checkedTodayList = [];
  const outsideList = [];
  const rowsToRecord = [];

  let wajibTotal = 0;
  let wajibCheckedCount = 0;
  let extraCheckedCount = 0;
  let sisaRbtCount = 0;

  for (const item of effectiveScope) {
    const itemGrup = normalizeGrupCode(item?.grup);
    const todayChk = todayChecksByItem.get(item.id) || null;
    const priorChk = latestPriorCheckByItem.get(item.id) || null;
    const priorCheckDate = priorChk ? normalizeDateStr(priorChk.check_date) : '';
    const priorStatus = priorChk
      ? getCheckStatus(
          priorChk.phys_pkg,
          priorChk.phys_frc,
          priorChk.sys_pkg,
          priorChk.sys_frc
        )
      : null;

    // (a) Prioritas cek ulang selisih
    const isPriority = Boolean(priorStatus?.hasDiff);

    // (b) Sisa belum kecek (dari cek_wajib bertanggal < today yang belum ada check >= tanggal itu & < today)
    let sisaInfo = null;
    if (!isPriority) {
      const latestWajib = latestPriorWajibByItem.get(item.id);
      if (latestWajib) {
        const isEligibleRbt =
          latestWajib.alasan !== 'rbt' ||
          isMingguKerjaSama(latestWajib.tanggal, todayStr);
        const alreadyCheckedSinceWajib =
          Boolean(priorCheckDate) && priorCheckDate >= latestWajib.tanggal;

        if (isEligibleRbt && !alreadyCheckedSinceWajib) {
          sisaInfo = {
            tanggal: latestWajib.tanggal,
            alasan: latestWajib.alasan,
            isRbt: latestWajib.alasan === 'rbt' || itemGrup === GRUP_RBT,
          };
        }
      }
    }

    // (c) Grup hari ini + RBT Senin (tidak berlaku pada akhir pekan)
    const isTodayGrupG =
      !akhirPekan && Boolean(activeGrupHariIni) && itemGrup === activeGrupHariIni;
    const isTodayRbt = !akhirPekan && senin && itemGrup === GRUP_RBT;
    const isTodayGroup = !isPriority && !sisaInfo && (isTodayGrupG || isTodayRbt);

    // (d) Tertinggal > 7 hari (hanya bila tidak masuk a/b/c)
    let tertinggalInfo = null;
    if (!isPriority && !sisaInfo && !isTodayGroup) {
      if (priorChk && priorCheckDate) {
        if (isTertinggal(priorCheckDate, todayStr, batasTertinggal)) {
          tertinggalInfo = {
            neverChecked: false,
            lastDate: priorCheckDate,
            daysAgo: selisihHariKalender(priorCheckDate, todayStr),
          };
        }
      } else if (item.created_at) {
        const createdDate = normalizeDateStr(item.created_at);
        if (createdDate && isTertinggal(createdDate, todayStr, batasTertinggal)) {
          tertinggalInfo = {
            neverChecked: true,
            lastDate: null,
            createdDate,
            daysAgo: selisihHariKalender(createdDate, todayStr),
          };
        }
      }
    }

    const isMandatory =
      isPriority || Boolean(sisaInfo) || isTodayGroup || Boolean(tertinggalInfo);

    // Catat kewajiban baru hari ini ke cek_wajib (item sisa sudah tercatat pada tanggal aslinya
    // sehingga tidak menimpa tanggal asal atau memperpanjang masa berlaku baris 'rbt' lintas minggu)
    if (todayStr) {
      if (isPriority) {
        rowsToRecord.push({
          item_id: item.id,
          tanggal: todayStr,
          alasan: 'selisih',
        });
      } else if (!sisaInfo) {
        if (isTodayRbt) {
          rowsToRecord.push({
            item_id: item.id,
            tanggal: todayStr,
            alasan: 'rbt',
          });
        } else if (isTodayGrupG) {
          rowsToRecord.push({
            item_id: item.id,
            tanggal: todayStr,
            alasan: 'grup',
          });
        } else if (tertinggalInfo) {
          rowsToRecord.push({
            item_id: item.id,
            tanggal: todayStr,
            alasan: 'tertinggal',
          });
        }
      }
    }

    if (isMandatory) {
      wajibTotal += 1;
      if (todayChk) wajibCheckedCount += 1;
    } else if (todayChk) {
      extraCheckedCount += 1;
    }

    if (todayChk) {
      checkedTodayList.push({
        item,
        todayCheck: todayChk,
        isOutside: !isMandatory,
      });
      continue;
    }

    if (isPriority) {
      priorityList.push({
        item,
        priorInfo: { check: priorChk, status: priorStatus },
      });
    } else if (sisaInfo) {
      sisaList.push({ item, sisaInfo });
      if (sisaInfo.isRbt) {
        sisaRbtCount += 1;
      }
    } else if (isTodayGroup) {
      if (isTodayRbt) {
        todayGroupRbt.push({ item, isRbt: true });
      } else {
        todayGroupNonRbt.push({ item, isRbt: false });
      }
    } else if (tertinggalInfo) {
      tertinggalList.push({ item, tertinggalInfo });
    } else {
      outsideList.push({ item, todayCheck: null });
    }
  }

  // Item bukan pegangan saat mode pegangan aktif -> selalu di luar daftar, tidak masuk wajib/progres
  for (const item of effectiveNonScope) {
    const todayChk = todayChecksByItem.get(item.id) || null;
    if (todayChk) {
      extraCheckedCount += 1;
    }
    outsideList.push({ item, todayCheck: todayChk });
  }

  const todayGroupList = [...todayGroupNonRbt, ...todayGroupRbt];

  return {
    hasGroupedItems: true,
    hasRbtInScope,
    isMonday: senin,
    isWeekend: akhirPekan,
    grupHariIni: activeGrupHariIni,
    todayChecksByItem,
    priorityList,
    sisaList,
    sisaRbtCount,
    todayGroupList,
    todayGroupHasRbt: todayGroupRbt.length > 0,
    tertinggalList,
    checkedTodayList,
    regularList: [],
    outsideList,
    wajibTotal,
    wajibCheckedCount,
    extraCheckedCount,
    badgePriorityCount: priorityList.length + sisaList.length,
    rowsToRecord,
  };
}
