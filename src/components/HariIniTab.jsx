import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDateID,
  formatPkgFrc,
  formatTodayLongID,
  getCheckStatus,
  getItemOut,
  parseNonNegInt,
} from '../lib/format';
import {
  DEFAULT_BATAS_TERTINGGAL,
  DEFAULT_JUMLAH_GRUP,
  grupHariKerjaBerikutnya,
  hitungGrupHariIni,
  isAkhirPekan,
  isRbtGrup,
  normalizeJumlahGrup,
  parseGrupNomor,
} from '../lib/grup';
import {
  getItemCekScope,
  isModePegangan,
  isPegangan,
} from '../lib/pegangan';
import { buildWajibSignature, hitungDaftarWajib } from '../lib/wajib';
import { useSessionCollapseMap } from '../lib/collapseStorage';
import BarcodeScanner from './BarcodeScanner';
import CollapsibleSection, {
  ChevronIcon,
  SmoothCollapse,
} from './CollapsibleSection';

const COLLAPSE_STORAGE_KEY = 'cek-stok:collapse:hari-ini';

function CheckItemRow({
  item,
  todayCheck,
  priorInfo,
  sisaInfo,
  tertinggalInfo,
  isOutside,
  isOpen,
  onToggleOpen,
  onSave,
  isScanHighlighted,
  scanHighlightMeta,
}) {
  const [physPkg, setPhysPkg] = useState(
    todayCheck ? String(todayCheck.phys_pkg) : ''
  );
  const [physFrc, setPhysFrc] = useState(
    todayCheck ? String(todayCheck.phys_frc) : ''
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (todayCheck) {
      setPhysPkg(String(todayCheck.phys_pkg));
      setPhysFrc(String(todayCheck.phys_frc));
    }
  }, [todayCheck?.id, todayCheck?.phys_pkg, todayCheck?.phys_frc]);

  const savedStatus = todayCheck
    ? getCheckStatus(
        todayCheck.phys_pkg,
        todayCheck.phys_frc,
        todayCheck.sys_pkg,
        todayCheck.sys_frc
      )
    : null;

  const snapshotDiffersFromCurrent =
    todayCheck &&
    (todayCheck.sys_pkg !== item.sys_pkg || todayCheck.sys_frc !== item.sys_frc);

  const itemOut = getItemOut(
    item.sys_pkg,
    item.sys_frc,
    item.avail_pkg,
    item.avail_frc
  );

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');

    if (String(physPkg).trim() === '' && String(physFrc).trim() === '') {
      setErrorMsg('Isi fisik PKG atau FRC dulu (isi 0 kalau kosong).');
      return;
    }

    const pkgParsed = parseNonNegInt(physPkg, 0);
    if (!pkgParsed.ok) {
      setErrorMsg(`Fisik PKG: ${pkgParsed.error}`);
      return;
    }

    const frcParsed = parseNonNegInt(physFrc, 0);
    if (!frcParsed.ok) {
      setErrorMsg(`Fisik FRC: ${frcParsed.error}`);
      return;
    }

    setSaving(true);
    const result = await onSave(item, pkgParsed.value, frcParsed.value);
    setSaving(false);

    if (result.error) {
      setErrorMsg(result.error);
      return;
    }

    setPhysPkg(String(pkgParsed.value));
    setPhysFrc(String(frcParsed.value));
  }

  const itemIsPegangan = isPegangan(item);

  // Status ringkas untuk baris tertutup
  let statusBadge = null;
  if (todayCheck && savedStatus) {
    statusBadge = (
      <span className={`badge badge-compact badge-${savedStatus.type}`}>
        {savedStatus.label}
      </span>
    );
  } else if (priorInfo) {
    statusBadge = (
      <span className={`badge badge-compact badge-${priorInfo.status.type}`}>
        {priorInfo.status.label}
      </span>
    );
  } else if (sisaInfo) {
    statusBadge = (
      <span className="badge badge-compact badge-sisa">Sisa</span>
    );
  } else if (tertinggalInfo) {
    statusBadge = (
      <span className="badge badge-compact badge-tertinggal">
        &gt;{DEFAULT_BATAS_TERTINGGAL}h
      </span>
    );
  } else {
    statusBadge = (
      <span className="badge badge-compact badge-belum">Belum</span>
    );
  }

  const rowToneClass = priorInfo
    ? 'row-tone-priority'
    : todayCheck
      ? savedStatus?.hasDiff
        ? 'row-tone-diff'
        : 'row-tone-done'
      : sisaInfo
        ? 'row-tone-sisa'
        : tertinggalInfo
          ? 'row-tone-tertinggal'
          : '';

  return (
    <article
      id={`check-item-${item.id}`}
      className={`compact-row ${rowToneClass} ${isOpen ? 'is-open' : ''} ${
        isScanHighlighted ? 'compact-row-scan-highlight' : ''
      }`}
    >
      <button
        type="button"
        className="row-trigger"
        aria-expanded={isOpen}
        aria-controls={`check-detail-${item.id}`}
        onClick={onToggleOpen}
      >
        <span className="row-main">
          <span className="row-name">{item.name}</span>
          <span className="row-meta">
            {item.code && <span className="row-meta-code">{item.code}</span>}
            {item.grup && (
              <span
                className={`row-meta-tag ${
                  isRbtGrup(item.grup) ? 'row-meta-rbt' : ''
                }`}
              >
                {item.grup}
              </span>
            )}
            {itemIsPegangan && <span className="row-meta-tag">Pegangan</span>}
            {isOutside && <span className="row-meta-muted">Luar daftar</span>}
          </span>
        </span>

        <span className="row-right">
          <span className="row-stock num" title="Stok komputer (PKG/FRC)">
            {formatPkgFrc(item.sys_pkg, item.sys_frc, true)}
          </span>
          {statusBadge}
          <ChevronIcon open={isOpen} size={16} />
        </span>
      </button>

      <SmoothCollapse open={isOpen} id={`check-detail-${item.id}`}>
        <div className="row-detail stack-sm">
          {isScanHighlighted && scanHighlightMeta && (
            <div className="scan-card-banner" role="status">
              <strong>
                {scanHighlightMeta.newlyLinked
                  ? 'Barcode ditautkan'
                  : 'Hasil scan ketemu'}
              </strong>
              {item.barcode && (
                <span className="num"> · BC: {item.barcode}</span>
              )}
            </div>
          )}

          {item.barcode && !isScanHighlighted && (
            <div className="row-detail-meta">
              <span className="barcode-pill num">BC: {item.barcode}</span>
              {isOutside && (
                <span className="badge badge-compact badge-outside">
                  Di luar daftar
                </span>
              )}
            </div>
          )}

          {priorInfo && (
            <div className="priority-callout">
              <strong>
                Selisih {formatDateID(priorInfo.check.check_date)}:
              </strong>{' '}
              <span className={`text-status-${priorInfo.status.type}`}>
                {priorInfo.status.label}
              </span>
              <span className="priority-callout-inline num">
                {' '}
                (Komp {priorInfo.check.sys_pkg}/{priorInfo.check.sys_frc}, Fisik{' '}
                {priorInfo.check.phys_pkg}/{priorInfo.check.phys_frc})
              </span>
            </div>
          )}

          {sisaInfo && !todayCheck && (
            <div className="sisa-callout">
              <strong>
                {sisaInfo.isRbt ? 'Sisa RBT' : 'Sisa wajib'}
              </strong>
              {sisaInfo.tanggal && (
                <>
                  {' '}
                  sejak{' '}
                  <span className="num">{formatDateID(sisaInfo.tanggal)}</span>
                </>
              )}
            </div>
          )}

          {tertinggalInfo && !todayCheck && (
            <div className="tertinggal-callout">
              {tertinggalInfo.neverChecked ? (
                <>
                  Belum pernah dicek (
                  <span className="num">{tertinggalInfo.daysAgo}</span> hari
                  lalu)
                </>
              ) : (
                <>
                  Terakhir dicek {formatDateID(tertinggalInfo.lastDate)} (
                  <span className="num">{tertinggalInfo.daysAgo}</span> hari
                  lalu)
                </>
              )}
            </div>
          )}

          <div className="stock-strip num">
            <div className="stock-strip-cell">
              <span className="stock-strip-label">Komputer</span>
              <strong className="stock-strip-val">
                {formatPkgFrc(item.sys_pkg, item.sys_frc, true)}
              </strong>
            </div>
            <div className="stock-strip-cell">
              <span className="stock-strip-label">Available</span>
              <strong className="stock-strip-val">
                {formatPkgFrc(item.avail_pkg, item.avail_frc, true)}
              </strong>
            </div>
            <div className="stock-strip-cell">
              <span className="stock-strip-label">Keluar</span>
              <strong
                className={`stock-strip-val ${
                  itemOut.isNegative
                    ? 'stock-out-neg'
                    : itemOut.hasOutgoing
                      ? 'stock-out-pos'
                      : 'stock-out-zero'
                }`}
              >
                {formatPkgFrc(itemOut.pkg, itemOut.frc, true)}
              </strong>
            </div>
          </div>

          {snapshotDiffersFromCurrent && (
            <p className="muted-text small-note">
              Cek tadi pakai stok komputer {todayCheck.sys_pkg}/
              {todayCheck.sys_frc}. Simpan koreksi untuk pakai stok terbaru.
            </p>
          )}

          {errorMsg && (
            <div className="alert alert-error" role="alert">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="stack-sm" noValidate>
            <div className="grid-2">
              <div className="field">
                <label htmlFor={`phys-pkg-${item.id}`}>Fisik PKG</label>
                <input
                  id={`phys-pkg-${item.id}`}
                  className="input-big-num input-compact-num"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={physPkg}
                  onChange={(e) => setPhysPkg(e.target.value)}
                  disabled={saving}
                />
              </div>

              <div className="field">
                <label htmlFor={`phys-frc-${item.id}`}>Fisik FRC</label>
                <input
                  id={`phys-frc-${item.id}`}
                  className="input-big-num input-compact-num"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={physFrc}
                  onChange={(e) => setPhysFrc(e.target.value)}
                  disabled={saving}
                />
              </div>
            </div>

            <button
              type="submit"
              className={`btn btn-block ${
                todayCheck ? 'btn-secondary' : 'btn-primary'
              }`}
              disabled={saving}
            >
              {saving
                ? 'Menyimpan…'
                : todayCheck
                  ? 'Simpan Koreksi'
                  : 'Simpan'}
            </button>
          </form>
        </div>
      </SmoothCollapse>
    </article>
  );
}

export default function HariIniTab({
  items,
  checks,
  wajibRows = [],
  today,
  settings,
  loading,
  onRecordWajibHariIni,
  onUpsertCheck,
  onLinkBarcode,
  onGoToItems,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua'); // 'semua' | 'belum' | 'selisih' | 'pas'
  const [openItemId, setOpenItemId] = useState(null);
  const [lastFeedback, setLastFeedback] = useState(null);
  const [scanFeedback, setScanFeedback] = useState(null);
  const [activeScannedItemId, setActiveScannedItemId] = useState(null);
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  const [pendingJump, setPendingJump] = useState(null);

  const highlightTimerRef = useRef(null);
  const lastRecordedSigRef = useRef('');

  const collapse = useSessionCollapseMap(COLLAPSE_STORAGE_KEY);

  const modePegangan = useMemo(() => isModePegangan(items), [items]);
  const scopeItems = useMemo(() => getItemCekScope(items), [items]);
  const nonScopeItems = useMemo(
    () => (modePegangan ? items.filter((it) => !isPegangan(it)) : []),
    [items, modePegangan]
  );

  const jumlahGrup = normalizeJumlahGrup(
    settings?.jumlah_grup ?? DEFAULT_JUMLAH_GRUP
  );
  const anchorGrup = Math.min(
    jumlahGrup,
    Math.max(1, parseGrupNomor(settings?.anchor_grup, 1))
  );
  const anchorDate = settings?.anchor_date || null;

  const akhirPekan = isAkhirPekan(today);
  const grupHariIni = useMemo(
    () => hitungGrupHariIni(today, anchorDate, anchorGrup, jumlahGrup),
    [today, anchorDate, anchorGrup, jumlahGrup]
  );
  const nextWorkday = useMemo(
    () =>
      akhirPekan
        ? grupHariKerjaBerikutnya(today, anchorDate, anchorGrup, jumlahGrup)
        : null,
    [akhirPekan, today, anchorDate, anchorGrup, jumlahGrup]
  );

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const categorized = useMemo(
    () =>
      hitungDaftarWajib({
        scopeItems,
        nonScopeItems,
        checks,
        wajibRows,
        today,
        grupHariIni,
        batasTertinggal: DEFAULT_BATAS_TERTINGGAL,
      }),
    [scopeItems, nonScopeItems, checks, wajibRows, today, grupHariIni]
  );

  const hasGroupedItems = categorized.hasGroupedItems;

  const wajibSignature = useMemo(
    () => buildWajibSignature(today, categorized.rowsToRecord),
    [today, categorized.rowsToRecord]
  );

  useEffect(() => {
    if (loading || !onRecordWajibHariIni) return;
    if (categorized.rowsToRecord.length === 0) return;
    if (lastRecordedSigRef.current === wajibSignature) return;
    lastRecordedSigRef.current = wajibSignature;
    onRecordWajibHariIni(categorized.rowsToRecord);
  }, [loading, onRecordWajibHariIni, categorized.rowsToRecord, wajibSignature]);

  useEffect(() => {
    if (!pendingJump) return;
    let raf1 = 0;
    let raf2 = 0;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const cardEl = document.getElementById(
          `check-item-${pendingJump.itemId}`
        );
        if (cardEl) {
          cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        const pkgInput = document.getElementById(
          `phys-pkg-${pendingJump.itemId}`
        );
        if (pkgInput) {
          try {
            pkgInput.focus({ preventScroll: true });
          } catch {
            pkgInput.focus();
          }
        }
        setPendingJump(null);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [pendingJump]);

  function findSectionIdForItem(itemId) {
    if (categorized.priorityList.some((e) => e.item.id === itemId)) {
      return 'prioritas';
    }
    if (hasGroupedItems) {
      if (categorized.sisaList.some((e) => e.item.id === itemId)) return 'sisa';
      if (categorized.todayGroupList.some((e) => e.item.id === itemId)) {
        return 'grup_hari_ini';
      }
      if (categorized.tertinggalList.some((e) => e.item.id === itemId)) {
        return 'tertinggal';
      }
      if (categorized.checkedTodayList.some((e) => e.item.id === itemId)) {
        return 'sudah_dicek';
      }
    } else {
      const reg = categorized.regularList.find((e) => e.item.id === itemId);
      if (reg) {
        return reg.todayCheck ? 'sudah_dicek' : 'daftar_belum';
      }
    }
    return 'di_luar';
  }

  function handleFoundScannedItem({ item, scannedValue, newlyLinked }) {
    if (!item) return;

    if (search.trim() !== '') setSearch('');
    if (statusFilter !== 'semua') setStatusFilter('semua');

    const sectionId = findSectionIdForItem(item.id);
    if (sectionId) {
      collapse.setOpen(sectionId, true);
    }

    setActiveScannedItemId(item.id);
    setOpenItemId(item.id);
    setScanFeedback({
      itemId: item.id,
      name: item.name,
      code: item.code,
      sysPkg: item.sys_pkg,
      sysFrc: item.sys_frc,
      availPkg: item.avail_pkg ?? 0,
      availFrc: item.avail_frc ?? 0,
      scannedValue,
      newlyLinked: Boolean(newlyLinked),
    });

    setHighlightedItemId(item.id);
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedItemId(null);
    }, 4500);

    setPendingJump({ itemId: item.id, seq: Date.now() });
  }

  async function handleSaveCheck(item, physPkg, physFrc) {
    const res = await onUpsertCheck(item, today, physPkg, physFrc);
    if (!res.error && res.data) {
      const status = getCheckStatus(
        res.data.phys_pkg,
        res.data.phys_frc,
        res.data.sys_pkg,
        res.data.sys_frc
      );
      setLastFeedback({
        itemName: item.name,
        status,
      });
      setOpenItemId(null);
    }
    return res;
  }

  // Pisahkan daftar regular (mode non-grup) menjadi belum dicek & sudah dicek
  const nonGroupedUnchecked = useMemo(
    () =>
      hasGroupedItems
        ? []
        : categorized.regularList.filter((e) => !e.todayCheck),
    [hasGroupedItems, categorized.regularList]
  );
  const nonGroupedChecked = useMemo(
    () =>
      hasGroupedItems
        ? []
        : categorized.regularList.filter((e) => Boolean(e.todayCheck)),
    [hasGroupedItems, categorized.regularList]
  );

  // Item hasil scan di luar daftar tampil tersemat di atas
  const pinnedScannedOutsideEntry = useMemo(() => {
    if (!activeScannedItemId) return null;

    const fromOutside = categorized.outsideList.find(
      (entry) => entry.item.id === activeScannedItemId
    );
    if (fromOutside) {
      return {
        item: fromOutside.item,
        todayCheck: fromOutside.todayCheck || null,
        isOutside: true,
      };
    }

    const fromCheckedOutside = categorized.checkedTodayList.find(
      (entry) => entry.isOutside && entry.item.id === activeScannedItemId
    );
    if (fromCheckedOutside) {
      return fromCheckedOutside;
    }

    return null;
  }, [
    activeScannedItemId,
    categorized.outsideList,
    categorized.checkedTodayList,
  ]);

  const pinnedId = pinnedScannedOutsideEntry?.item.id || null;

  // Hitung angka chip filter cepat dari daftar aktif hari ini
  const filterCounts = useMemo(() => {
    const activeEntries = [];
    for (const e of categorized.priorityList) {
      activeEntries.push({
        todayCheck: categorized.todayChecksByItem.get(e.item.id) || null,
        priorInfo: e.priorInfo,
      });
    }
    if (hasGroupedItems) {
      for (const e of categorized.sisaList) {
        activeEntries.push({ todayCheck: null, priorInfo: null });
      }
      for (const e of categorized.todayGroupList) {
        activeEntries.push({ todayCheck: null, priorInfo: null });
      }
      for (const e of categorized.tertinggalList) {
        activeEntries.push({ todayCheck: null, priorInfo: null });
      }
      for (const e of categorized.checkedTodayList) {
        activeEntries.push({ todayCheck: e.todayCheck, priorInfo: null });
      }
    } else {
      for (const e of categorized.regularList) {
        activeEntries.push({ todayCheck: e.todayCheck, priorInfo: null });
      }
    }

    let belum = 0;
    let selisih = 0;
    let pas = 0;

    for (const entry of activeEntries) {
      if (entry.todayCheck) {
        const st = getCheckStatus(
          entry.todayCheck.phys_pkg,
          entry.todayCheck.phys_frc,
          entry.todayCheck.sys_pkg,
          entry.todayCheck.sys_frc
        );
        if (st.hasDiff) selisih += 1;
        else pas += 1;
      } else {
        belum += 1;
        if (entry.priorInfo) selisih += 1;
      }
    }

    return {
      semua: activeEntries.length,
      belum,
      selisih,
      pas,
    };
  }, [categorized, hasGroupedItems]);

  const query = search.trim().toLowerCase();
  const matchesQuery = (item) =>
    !query ||
    item.name.toLowerCase().includes(query) ||
    (item.code && item.code.toLowerCase().includes(query)) ||
    (item.grup && item.grup.toLowerCase().includes(query)) ||
    (item.barcode && item.barcode.toLowerCase().includes(query));

  const matchesStatusFilter = (todayCheck, priorInfo = null) => {
    if (statusFilter === 'semua') return true;
    if (statusFilter === 'belum') return !todayCheck;
    if (statusFilter === 'pas') {
      if (!todayCheck) return false;
      const st = getCheckStatus(
        todayCheck.phys_pkg,
        todayCheck.phys_frc,
        todayCheck.sys_pkg,
        todayCheck.sys_frc
      );
      return !st.hasDiff;
    }
    if (statusFilter === 'selisih') {
      if (todayCheck) {
        const st = getCheckStatus(
          todayCheck.phys_pkg,
          todayCheck.phys_frc,
          todayCheck.sys_pkg,
          todayCheck.sys_frc
        );
        return st.hasDiff;
      }
      return Boolean(priorInfo);
    }
    return true;
  };

  const visiblePriorities = categorized.priorityList.filter(
    (entry) =>
      matchesQuery(entry.item) &&
      matchesStatusFilter(
        categorized.todayChecksByItem.get(entry.item.id) || null,
        entry.priorInfo
      )
  );
  const visibleSisa = categorized.sisaList.filter(
    (entry) => matchesQuery(entry.item) && matchesStatusFilter(null, null)
  );
  const visibleTodayGroup = categorized.todayGroupList.filter(
    (entry) => matchesQuery(entry.item) && matchesStatusFilter(null, null)
  );
  const visibleTertinggal = categorized.tertinggalList.filter(
    (entry) => matchesQuery(entry.item) && matchesStatusFilter(null, null)
  );
  const visibleCheckedToday = (
    hasGroupedItems ? categorized.checkedTodayList : nonGroupedChecked
  ).filter(
    (entry) =>
      entry.item.id !== pinnedId &&
      matchesQuery(entry.item) &&
      matchesStatusFilter(entry.todayCheck, null)
  );
  const visibleRegularUnchecked = nonGroupedUnchecked.filter(
    (entry) => matchesQuery(entry.item) && matchesStatusFilter(null, null)
  );

  const remainingOutsideList = categorized.outsideList.filter(
    (entry) => entry.item.id !== pinnedId
  );
  const visibleOutside = remainingOutsideList.filter(
    (entry) =>
      matchesQuery(entry.item) &&
      matchesStatusFilter(entry.todayCheck || null, null)
  );

  const showPinnedScanned =
    pinnedScannedOutsideEntry &&
    matchesQuery(pinnedScannedOutsideEntry.item) &&
    matchesStatusFilter(pinnedScannedOutsideEntry.todayCheck || null, null);

  const progressPct =
    categorized.wajibTotal > 0
      ? Math.round(
          (categorized.wajibCheckedCount / categorized.wajibTotal) * 100
        )
      : 0;

  const showMondayRbtLabel =
    categorized.isMonday &&
    (categorized.todayGroupHasRbt || categorized.hasRbtInScope);

  const isSectionOpen = (sectionId, defaultOpen) => {
    if (query.length > 0) return true;
    const effectiveDefault =
      sectionId === 'sudah_dicek' &&
      (statusFilter === 'pas' || statusFilter === 'selisih')
        ? true
        : defaultOpen;
    return collapse.getOpen(sectionId, effectiveDefault);
  };

  const toggleSection = (sectionId, defaultOpen) => {
    const effectiveDefault =
      sectionId === 'sudah_dicek' &&
      (statusFilter === 'pas' || statusFilter === 'selisih')
        ? true
        : defaultOpen;
    const current = collapse.getOpen(sectionId, effectiveDefault);
    collapse.toggle(sectionId, current);
  };

  const totalVisibleAny =
    (showPinnedScanned ? 1 : 0) +
    visiblePriorities.length +
    visibleSisa.length +
    visibleTodayGroup.length +
    visibleTertinggal.length +
    visibleRegularUnchecked.length +
    visibleCheckedToday.length +
    visibleOutside.length;

  const renderCheckRow = ({
    item,
    todayCheck = null,
    priorInfo = null,
    sisaInfo = null,
    tertinggalInfo = null,
    isOutside = false,
  }) => (
    <CheckItemRow
      key={item.id}
      item={item}
      todayCheck={todayCheck}
      priorInfo={priorInfo}
      sisaInfo={sisaInfo}
      tertinggalInfo={tertinggalInfo}
      isOutside={isOutside}
      isOpen={openItemId === item.id}
      onToggleOpen={() =>
        setOpenItemId((prev) => (prev === item.id ? null : item.id))
      }
      onSave={handleSaveCheck}
      isScanHighlighted={highlightedItemId === item.id}
      scanHighlightMeta={
        scanFeedback?.itemId === item.id ? scanFeedback : null
      }
    />
  );

  const allOutsideChecked =
    visibleOutside.length > 0 &&
    visibleOutside.every((e) => Boolean(e.todayCheck));

  return (
    <div className="tab-view">
      {/* Sticky bar: progres ringkas + pencarian + Scan + filter cepat */}
      <div className="tab-sticky-bar">
        <div className="sticky-progress-row">
          <div className="sticky-progress-info">
            <span className="sticky-date">{formatTodayLongID(today)}</span>
            {hasGroupedItems &&
              (akhirPekan ? (
                <span className="sticky-tag sticky-tag-muted">
                  Libur ({nextWorkday?.grup || 'G1'})
                </span>
              ) : (
                <>
                  <span className="grup-pill">{grupHariIni || 'G1'}</span>
                  {showMondayRbtLabel && (
                    <span className="grup-pill grup-pill-rbt">+RBT</span>
                  )}
                </>
              ))}
            {modePegangan && <span className="sticky-tag">Pegangan</span>}
            {categorized.sisaRbtCount > 0 && (
              <span className="sticky-tag sticky-tag-warn num">
                {categorized.sisaRbtCount} RBT
              </span>
            )}
          </div>
          <div className="sticky-counter num" aria-label="Progres cek hari ini">
            <strong>{categorized.wajibCheckedCount}</strong>/
            {categorized.wajibTotal}
          </div>
        </div>

        {(!hasGroupedItems || categorized.wajibTotal > 0) && (
          <div className="progress-track progress-track-thin" aria-hidden="true">
            <div
              className="progress-fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        <div className="sticky-action-row">
          <div className="field sticky-search-field">
            <input
              type="search"
              placeholder="Cari item, kode, barcode…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Cari item hari ini"
              autoComplete="off"
            />
          </div>
          <BarcodeScanner
            items={items}
            onFoundItem={handleFoundScannedItem}
            onLinkBarcode={onLinkBarcode}
            buttonLabel="Scan"
            compact
            disabled={loading && items.length === 0}
          />
        </div>

        {items.length > 0 && (
          <div
            className="quick-chip-bar"
            role="group"
            aria-label="Filter status cek hari ini"
          >
            {[
              { id: 'semua', label: 'Semua', count: filterCounts.semua },
              { id: 'belum', label: 'Belum', count: filterCounts.belum },
              { id: 'selisih', label: 'Selisih', count: filterCounts.selisih },
              { id: 'pas', label: 'Pas', count: filterCounts.pas },
            ].map((chip) => {
              const active = statusFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  className={`quick-chip ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    setStatusFilter(chip.id);
                    if (chip.id === 'pas' || chip.id === 'selisih') {
                      collapse.clearOverride('sudah_dicek');
                    }
                  }}
                >
                  <span>{chip.label}</span>
                  <span className="quick-chip-count num">{chip.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="stack-sm">
        {!hasGroupedItems && scopeItems.length > 0 && (
          <div className="inline-hint-bar">
            <span className="muted-text small-note">
              Bagi grup biar cek harian lebih ringan.
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-compact-inline"
              onClick={onGoToItems}
            >
              Atur Grup
            </button>
          </div>
        )}

        {scanFeedback && (
          <div className="alert alert-success alert-dismissible" role="status">
            <span>
              <strong>
                {scanFeedback.newlyLinked ? 'Ditautkan:' : 'Hasil scan:'}
              </strong>{' '}
              {scanFeedback.name}
              {scanFeedback.code ? ` (${scanFeedback.code})` : ''}
            </span>
            <button
              type="button"
              className="btn-inline-close"
              onClick={() => {
                setScanFeedback(null);
                setActiveScannedItemId(null);
              }}
            >
              Tutup
            </button>
          </div>
        )}

        {lastFeedback && (
          <div className="alert alert-success alert-dismissible" role="status">
            <span>
              Tersimpan: <strong>{lastFeedback.itemName}</strong> (
              <strong>{lastFeedback.status.label}</strong>)
            </span>
            <button
              type="button"
              className="btn-inline-close"
              onClick={() => setLastFeedback(null)}
            >
              Tutup
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="card empty-state">
            <p className="muted-text">Memuat data stok…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="card empty-state stack-md">
            <div>
              <p className="empty-title">Belum ada item</p>
              <p className="muted-text">
                Tambah barang dulu di tab Item supaya muncul di sini.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onGoToItems}
            >
              Buka Tab Item
            </button>
          </div>
        ) : (
          <>
            {showPinnedScanned && (
              <section className="fold-section fold-section-default is-open">
                <div className="fold-static-head">
                  <span className="fold-title">Hasil Scan (Luar Daftar)</span>
                </div>
                <div className="compact-list">
                  {renderCheckRow({
                    item: pinnedScannedOutsideEntry.item,
                    todayCheck: pinnedScannedOutsideEntry.todayCheck,
                    isOutside: true,
                  })}
                </div>
              </section>
            )}

            {visiblePriorities.length > 0 && (
              <CollapsibleSection
                title="Prioritas cek ulang"
                subtitle="Cek terakhir selisih"
                count={visiblePriorities.length}
                variant="priority"
                open={isSectionOpen('prioritas', true)}
                onToggle={() => toggleSection('prioritas', true)}
              >
                <div className="compact-list">
                  {visiblePriorities.map(({ item, priorInfo }) =>
                    renderCheckRow({
                      item,
                      todayCheck:
                        categorized.todayChecksByItem.get(item.id) || null,
                      priorInfo,
                    })
                  )}
                </div>
              </CollapsibleSection>
            )}

            {hasGroupedItems ? (
              <>
                {visibleSisa.length > 0 && (
                  <CollapsibleSection
                    title="Sisa belum kecek"
                    subtitle="Bawaan hari sebelumnya"
                    count={visibleSisa.length}
                    variant="sisa"
                    open={isSectionOpen('sisa', true)}
                    onToggle={() => toggleSection('sisa', true)}
                  >
                    <div className="compact-list">
                      {visibleSisa.map(({ item, sisaInfo }) =>
                        renderCheckRow({ item, sisaInfo })
                      )}
                    </div>
                  </CollapsibleSection>
                )}

                {visibleTodayGroup.length > 0 && (
                  <CollapsibleSection
                    title={`Grup hari ini: ${grupHariIni}${
                      showMondayRbtLabel ? ' + RBT' : ''
                    }`}
                    count={visibleTodayGroup.length}
                    variant="default"
                    open={isSectionOpen('grup_hari_ini', true)}
                    onToggle={() => toggleSection('grup_hari_ini', true)}
                  >
                    <div className="compact-list">
                      {visibleTodayGroup.map(({ item }) =>
                        renderCheckRow({ item })
                      )}
                    </div>
                  </CollapsibleSection>
                )}

                {visibleTertinggal.length > 0 && (
                  <CollapsibleSection
                    title={`Tertinggal > ${DEFAULT_BATAS_TERTINGGAL} hari`}
                    count={visibleTertinggal.length}
                    variant="tertinggal"
                    open={isSectionOpen('tertinggal', true)}
                    onToggle={() => toggleSection('tertinggal', true)}
                  >
                    <div className="compact-list">
                      {visibleTertinggal.map(({ item, tertinggalInfo }) =>
                        renderCheckRow({ item, tertinggalInfo })
                      )}
                    </div>
                  </CollapsibleSection>
                )}
              </>
            ) : (
              visibleRegularUnchecked.length > 0 && (
                <CollapsibleSection
                  title={
                    modePegangan ? 'Item pegangan belum dicek' : 'Belum dicek'
                  }
                  count={visibleRegularUnchecked.length}
                  variant="default"
                  open={isSectionOpen('daftar_belum', true)}
                  onToggle={() => toggleSection('daftar_belum', true)}
                >
                  <div className="compact-list">
                    {visibleRegularUnchecked.map(({ item, todayCheck }) =>
                      renderCheckRow({ item, todayCheck })
                    )}
                  </div>
                </CollapsibleSection>
              )
            )}

            {visibleCheckedToday.length > 0 && (
              <CollapsibleSection
                title="Sudah dicek"
                badge={
                  <span className="badge badge-compact badge-pas">Selesai</span>
                }
                count={visibleCheckedToday.length}
                variant="done"
                open={isSectionOpen('sudah_dicek', false)}
                onToggle={() => toggleSection('sudah_dicek', false)}
              >
                <div className="compact-list">
                  {visibleCheckedToday.map(
                    ({ item, todayCheck, isOutside }) =>
                      renderCheckRow({
                        item,
                        todayCheck,
                        isOutside: Boolean(isOutside),
                      })
                  )}
                </div>
              </CollapsibleSection>
            )}

            {visibleOutside.length > 0 && (
              <CollapsibleSection
                title={
                  !hasGroupedItems && modePegangan
                    ? 'Bukan pegangan (di luar daftar)'
                    : 'Di luar daftar hari ini'
                }
                count={visibleOutside.length}
                badge={
                  allOutsideChecked ? (
                    <span className="badge badge-compact badge-pas">
                      Selesai
                    </span>
                  ) : null
                }
                variant="default"
                open={isSectionOpen('di_luar', false)}
                onToggle={() => toggleSection('di_luar', false)}
              >
                <div className="compact-list">
                  {visibleOutside.map(({ item, todayCheck }) =>
                    renderCheckRow({
                      item,
                      todayCheck: todayCheck || null,
                      isOutside: true,
                    })
                  )}
                </div>
              </CollapsibleSection>
            )}

            {totalVisibleAny === 0 && (
              <div className="card empty-state">
                <p className="empty-title">
                  {query.length > 0
                    ? 'Item nggak ketemu'
                    : statusFilter !== 'semua'
                      ? 'Nggak ada item di filter ini'
                      : akhirPekan
                        ? 'Akhir pekan (libur)'
                        : 'Daftar hari ini kosong'}
                </p>
                <p className="muted-text">
                  {query.length > 0 || statusFilter !== 'semua'
                    ? 'Coba ubah pencarian atau ganti chip filter.'
                    : akhirPekan
                      ? 'Tetap bisa scan barcode atau cari item di atas.'
                      : 'Semua sudah beres atau belum ada item di grup hari ini.'}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
