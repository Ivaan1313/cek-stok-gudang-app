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
  isTertinggal,
  normalizeJumlahGrup,
  parseGrupNomor,
  selisihHariKalender,
} from '../lib/grup';
import {
  getItemCekScope,
  isModePegangan,
  isPegangan,
} from '../lib/pegangan';
import BarcodeScanner from './BarcodeScanner';

function CheckItemCard({
  item,
  todayCheck,
  priorInfo,
  tertinggalInfo,
  isOutside,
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
  const [justSaved, setJustSaved] = useState(false);

  // Sinkronkan input saat todayCheck berubah (misal setelah muat ulang / simpan)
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
    setJustSaved(false);

    if (String(physPkg).trim() === '' && String(physFrc).trim() === '') {
      setErrorMsg('Isi angka fisik PKG atau FRC dulu ya (isi 0 kalau kosong).');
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
    setJustSaved(true);
  }

  const itemIsPegangan = isPegangan(item);

  return (
    <article
      id={`check-item-${item.id}`}
      className={`card check-card ${
        priorInfo
          ? 'check-card-priority'
          : todayCheck
            ? 'check-card-done'
            : tertinggalInfo
              ? 'check-card-tertinggal'
              : ''
      } ${isScanHighlighted ? 'check-card-scan-highlight' : ''}`}
    >
      {isScanHighlighted && scanHighlightMeta && (
        <div className="scan-card-banner" role="status">
          <div>
            <strong>
              {scanHighlightMeta.newlyLinked
                ? 'Barcode berhasil ditautkan!'
                : 'Hasil scan ketemu!'}
            </strong>{' '}
            <span>
              {item.name}
              {item.code ? ` (${item.code})` : ''}
            </span>
          </div>
          <div className="scan-banner-stock num">
            OnHand/Komp:{' '}
            <strong>{formatPkgFrc(item.sys_pkg, item.sys_frc, true)}</strong>
            {' · '}Avail:{' '}
            <strong>
              {formatPkgFrc(item.avail_pkg, item.avail_frc, true)}
            </strong>
            {' · '}Keluar:{' '}
            <strong>{formatPkgFrc(itemOut.pkg, itemOut.frc, true)}</strong>{' '}
            <span className="scan-banner-unit">(PKG/FRC)</span>
          </div>
        </div>
      )}

      <div className="item-card-top">
        <div className="item-identity">
          <h3 className="item-name">{item.name}</h3>
          {(itemIsPegangan || item.grup || item.code || item.barcode) && (
            <div className="item-meta-pills">
              {itemIsPegangan && (
                <span className="pegangan-pill">Pegangan</span>
              )}
              {item.grup && <span className="grup-pill">{item.grup}</span>}
              {item.code && <span className="code-pill">{item.code}</span>}
              {item.barcode && (
                <span className="barcode-pill num">BC: {item.barcode}</span>
              )}
            </div>
          )}
        </div>
        <div className="badge-group">
          {todayCheck && savedStatus ? (
            <>
              <span className="badge badge-done">Sudah dicek</span>
              <span className={`badge badge-${savedStatus.type}`}>
                {savedStatus.label}
              </span>
              {isOutside && (
                <span className="badge badge-outside">Di luar daftar</span>
              )}
            </>
          ) : (
            <>
              {tertinggalInfo && (
                <span className="badge badge-tertinggal">Tertinggal</span>
              )}
              {isOutside && (
                <span className="badge badge-outside">Di luar daftar</span>
              )}
            </>
          )}
        </div>
      </div>

      {priorInfo && (
        <div className="priority-callout">
          <strong>
            Selisih cek terakhir ({formatDateID(priorInfo.check.check_date)}):
          </strong>{' '}
          <span className={`text-status-${priorInfo.status.type}`}>
            {priorInfo.status.label}
          </span>
          <div className="priority-callout-sub">
            Kemarin: Komputer {priorInfo.check.sys_pkg}/{priorInfo.check.sys_frc}{' '}
            vs Fisik {priorInfo.check.phys_pkg}/{priorInfo.check.phys_frc}{' '}
            (PKG/FRC)
          </div>
        </div>
      )}

      {tertinggalInfo && !todayCheck && (
        <div className="tertinggal-callout">
          {tertinggalInfo.neverChecked ? (
            <>
              <strong>Belum pernah dicek</strong> (ditambah{' '}
              <span className="num">{tertinggalInfo.daysAgo}</span> hari lalu).
            </>
          ) : (
            <>
              <strong>Terakhir dicek {formatDateID(tertinggalInfo.lastDate)}</strong>{' '}
              (<span className="num">{tertinggalInfo.daysAgo}</span> hari lalu,
              lebih dari {DEFAULT_BATAS_TERTINGGAL} hari).
            </>
          )}
        </div>
      )}

      <div className="stock-summary-box">
        <div className="stock-summary-row">
          <span className="stock-summary-label">OnHand/Komputer</span>
          <strong className="stock-summary-val num">
            {formatPkgFrc(item.sys_pkg, item.sys_frc)}
          </strong>
        </div>
        <div className="stock-summary-row">
          <span className="stock-summary-label">Available</span>
          <strong className="stock-summary-val num">
            {formatPkgFrc(item.avail_pkg, item.avail_frc)}
          </strong>
        </div>
        <div className="stock-summary-row stock-summary-row-out">
          <span className="stock-summary-label">Item Keluar</span>
          <strong
            className={`stock-summary-val num ${
              itemOut.isNegative
                ? 'stock-out-neg'
                : itemOut.hasOutgoing
                  ? 'stock-out-pos'
                  : 'stock-out-zero'
            }`}
          >
            {formatPkgFrc(itemOut.pkg, itemOut.frc)}
          </strong>
        </div>
      </div>

      {snapshotDiffersFromCurrent && (
        <p className="muted-text small-note">
          Catatan cek tadi pakai stok komputer {todayCheck.sys_pkg} PKG /{' '}
          {todayCheck.sys_frc} FRC. Klik Simpan Koreksi kalau mau pakai stok
          komputer terbaru.
        </p>
      )}

      {errorMsg && (
        <div className="alert alert-error" role="alert">
          {errorMsg}
        </div>
      )}

      {justSaved && savedStatus && (
        <div className="alert alert-success" role="status">
          Tersimpan! Hasil cek: <strong>{savedStatus.label}</strong> (PKG/FRC)
        </div>
      )}

      <form onSubmit={handleSubmit} className="stack-sm" noValidate>
        <div className="grid-2">
          <div className="field">
            <label htmlFor={`phys-pkg-${item.id}`}>Fisik PKG</label>
            <input
              id={`phys-pkg-${item.id}`}
              className="input-big-num"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              placeholder="0"
              value={physPkg}
              onChange={(e) => {
                setPhysPkg(e.target.value);
                setJustSaved(false);
              }}
              disabled={saving}
            />
          </div>

          <div className="field">
            <label htmlFor={`phys-frc-${item.id}`}>Fisik FRC</label>
            <input
              id={`phys-frc-${item.id}`}
              className="input-big-num"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              placeholder="0"
              value={physFrc}
              onChange={(e) => {
                setPhysFrc(e.target.value);
                setJustSaved(false);
              }}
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
            ? 'Menyimpan...'
            : todayCheck
              ? 'Simpan Koreksi'
              : 'Simpan'}
        </button>
      </form>
    </article>
  );
}

export default function HariIniTab({
  items,
  checks,
  today,
  settings,
  loading,
  onUpsertCheck,
  onLinkBarcode,
  onGoToItems,
}) {
  const [search, setSearch] = useState('');
  const [showAllOutside, setShowAllOutside] = useState(false);
  const [lastFeedback, setLastFeedback] = useState(null);
  const [scanFeedback, setScanFeedback] = useState(null);
  const [activeScannedItemId, setActiveScannedItemId] = useState(null);
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  const [pendingJump, setPendingJump] = useState(null);
  const highlightTimerRef = useRef(null);

  const modePegangan = useMemo(() => isModePegangan(items), [items]);
  const scopeItems = useMemo(() => getItemCekScope(items), [items]);
  const nonScopeItems = useMemo(
    () => (modePegangan ? items.filter((it) => !isPegangan(it)) : []),
    [items, modePegangan]
  );

  const hasGroupedItems = useMemo(
    () => scopeItems.some((it) => Boolean(it.grup)),
    [scopeItems]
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

  function handleFoundScannedItem({ item, scannedValue, newlyLinked }) {
    if (!item) return;

    // Pastikan item tidak tersembunyi oleh filter pencarian
    if (search.trim() !== '') {
      setSearch('');
    }

    setActiveScannedItemId(item.id);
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

  const categorized = useMemo(() => {
    const todayMap = new Map();
    const latestPriorMap = new Map();

    for (const chk of checks) {
      const dateStr = String(chk.check_date || '').slice(0, 10);
      if (dateStr === today) {
        todayMap.set(chk.item_id, chk);
      } else if (dateStr < today) {
        const existing = latestPriorMap.get(chk.item_id);
        if (!existing || dateStr > String(existing.check_date).slice(0, 10)) {
          latestPriorMap.set(chk.item_id, chk);
        }
      }
    }

    // Mode tanpa grup: tampilkan semua item dalam cakupan cek (pegangan atau semua item mode lama)
    if (!hasGroupedItems) {
      const priorities = [];
      const regulars = [];
      const outsides = [];
      let doneCount = 0;
      let extraCheckedCount = 0;

      for (const item of scopeItems) {
        const todayChk = todayMap.get(item.id) || null;
        if (todayChk) {
          doneCount += 1;
          regulars.push({ item, todayCheck: todayChk });
          continue;
        }

        const priorChk = latestPriorMap.get(item.id) || null;
        if (priorChk) {
          const priorStatus = getCheckStatus(
            priorChk.phys_pkg,
            priorChk.phys_frc,
            priorChk.sys_pkg,
            priorChk.sys_frc
          );
          if (priorStatus.hasDiff) {
            priorities.push({
              item,
              priorInfo: { check: priorChk, status: priorStatus },
            });
            continue;
          }
        }

        regulars.push({ item, todayCheck: null });
      }

      // Item bukan pegangan saat mode pegangan aktif -> di luar daftar, tidak masuk progres/wajib
      for (const item of nonScopeItems) {
        const todayChk = todayMap.get(item.id) || null;
        if (todayChk) {
          extraCheckedCount += 1;
        }
        outsides.push({ item, todayCheck: todayChk });
      }

      return {
        todayChecksByItem: todayMap,
        priorityList: priorities,
        regularList: regulars,
        todayGroupList: [],
        tertinggalList: [],
        checkedTodayList: [],
        outsideList: outsides,
        wajibTotal: scopeItems.length,
        wajibCheckedCount: doneCount,
        extraCheckedCount,
      };
    }

    // Mode grup cek bergilir aktif (hanya cakupan cek: item pegangan atau semua item mode lama)
    const priorities = [];
    const todayGroups = [];
    const tertinggals = [];
    const checkedToday = [];
    const outsides = [];
    let wajibTotal = 0;
    let wajibCheckedCount = 0;
    let extraCheckedCount = 0;

    for (const item of scopeItems) {
      const todayChk = todayMap.get(item.id) || null;
      const priorChk = latestPriorMap.get(item.id) || null;
      const priorStatus = priorChk
        ? getCheckStatus(
            priorChk.phys_pkg,
            priorChk.phys_frc,
            priorChk.sys_pkg,
            priorChk.sys_frc
          )
        : null;

      const isPriority = Boolean(priorStatus?.hasDiff);
      const isTodayGroup = Boolean(grupHariIni) && item.grup === grupHariIni;

      let tertinggalInfo = null;
      if (!isPriority && !isTodayGroup) {
        if (priorChk) {
          const lastDate = String(priorChk.check_date || '').slice(0, 10);
          if (isTertinggal(lastDate, today, DEFAULT_BATAS_TERTINGGAL)) {
            tertinggalInfo = {
              neverChecked: false,
              lastDate,
              daysAgo: selisihHariKalender(lastDate, today),
            };
          }
        } else if (item.created_at) {
          const createdDate = String(item.created_at).slice(0, 10);
          if (isTertinggal(createdDate, today, DEFAULT_BATAS_TERTINGGAL)) {
            tertinggalInfo = {
              neverChecked: true,
              lastDate: null,
              createdDate,
              daysAgo: selisihHariKalender(createdDate, today),
            };
          }
        }
      }

      const isMandatory = isPriority || isTodayGroup || Boolean(tertinggalInfo);

      if (isMandatory) {
        wajibTotal += 1;
        if (todayChk) wajibCheckedCount += 1;
      } else if (todayChk) {
        extraCheckedCount += 1;
      }

      if (todayChk) {
        checkedToday.push({
          item,
          todayCheck: todayChk,
          isOutside: !isMandatory,
        });
        continue;
      }

      if (isPriority) {
        priorities.push({
          item,
          priorInfo: { check: priorChk, status: priorStatus },
        });
      } else if (isTodayGroup) {
        todayGroups.push({ item });
      } else if (tertinggalInfo) {
        tertinggals.push({ item, tertinggalInfo });
      } else {
        outsides.push({ item, todayCheck: null });
      }
    }

    // Item bukan pegangan saat mode pegangan aktif -> selalu di luar daftar, tidak masuk wajib/progres
    for (const item of nonScopeItems) {
      const todayChk = todayMap.get(item.id) || null;
      if (todayChk) {
        extraCheckedCount += 1;
      }
      outsides.push({ item, todayCheck: todayChk });
    }

    return {
      todayChecksByItem: todayMap,
      priorityList: priorities,
      regularList: [],
      todayGroupList: todayGroups,
      tertinggalList: tertinggals,
      checkedTodayList: checkedToday,
      outsideList: outsides,
      wajibTotal,
      wajibCheckedCount,
      extraCheckedCount,
    };
  }, [scopeItems, nonScopeItems, checks, today, hasGroupedItems, grupHariIni]);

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
    }
    return res;
  }

  const query = search.trim().toLowerCase();
  const matchesQuery = (item) =>
    !query ||
    item.name.toLowerCase().includes(query) ||
    (item.code && item.code.toLowerCase().includes(query)) ||
    (item.grup && item.grup.toLowerCase().includes(query)) ||
    (item.barcode && item.barcode.toLowerCase().includes(query));

  // Jika item hasil scan berasal dari luar daftar (baik mode grup maupun mode pegangan), tampilkan langsung di atas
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

  const visiblePriorities = categorized.priorityList.filter((entry) =>
    matchesQuery(entry.item)
  );
  const visibleRegulars = categorized.regularList.filter((entry) =>
    matchesQuery(entry.item)
  );
  const visibleTodayGroup = categorized.todayGroupList.filter((entry) =>
    matchesQuery(entry.item)
  );
  const visibleTertinggal = categorized.tertinggalList.filter((entry) =>
    matchesQuery(entry.item)
  );
  const visibleCheckedToday = categorized.checkedTodayList.filter(
    (entry) => entry.item.id !== pinnedId && matchesQuery(entry.item)
  );

  // Item di luar daftar hari ini hanya dirender saat dicari atau user memilih tampilkan semua
  const shouldRenderOutside = query.length > 0 || showAllOutside;
  const remainingOutsideList = categorized.outsideList.filter(
    (entry) => entry.item.id !== pinnedId
  );
  const visibleOutside = shouldRenderOutside
    ? remainingOutsideList.filter((entry) => matchesQuery(entry.item))
    : [];

  const showPinnedScanned =
    pinnedScannedOutsideEntry && matchesQuery(pinnedScannedOutsideEntry.item);

  const progressPct =
    categorized.wajibTotal > 0
      ? Math.round(
          (categorized.wajibCheckedCount / categorized.wajibTotal) * 100
        )
      : 0;

  const totalVisibleInGroupedMode =
    (showPinnedScanned ? 1 : 0) +
    visiblePriorities.length +
    visibleTodayGroup.length +
    visibleTertinggal.length +
    visibleCheckedToday.length +
    visibleOutside.length;

  return (
    <div className="stack-lg">
      <section className="card summary-card">
        <div className="summary-top">
          <div>
            <p className="summary-date">{formatTodayLongID(today)}</p>
            <h2 className="section-title">Cek Stok Hari Ini</h2>
          </div>
          <div className="summary-counter num">
            <strong>{categorized.wajibCheckedCount}</strong>/
            {categorized.wajibTotal}
          </div>
        </div>

        {modePegangan && (
          <div className="pegangan-mode-banner">
            <span className="pegangan-pill">Mode Pegangan</span>
            <span>
              Fokus <strong className="num">{scopeItems.length}</strong>{' '}
              pegangan dari <strong className="num">{items.length}</strong>{' '}
              total item
            </span>
          </div>
        )}

        {hasGroupedItems && (
          <div
            className={`grup-today-banner ${
              akhirPekan ? 'grup-today-banner-weekend' : ''
            }`}
          >
            {akhirPekan ? (
              <span>
                Hari ini libur (akhir pekan) — grup hari kerja berikutnya{' '}
                <strong>{nextWorkday?.grup || 'G1'}</strong>
                {nextWorkday?.tanggal && (
                  <> ({formatDateID(nextWorkday.tanggal)})</>
                )}
              </span>
            ) : (
              <span className="grup-today-banner-row">
                <span>Grup hari ini:</span>
                <span className="grup-pill grup-pill-lg">
                  {grupHariIni || 'G1'}
                </span>
              </span>
            )}
          </div>
        )}

        {(!hasGroupedItems || categorized.wajibTotal > 0) && (
          <div className="progress-track" aria-hidden="true">
            <div
              className="progress-fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {!hasGroupedItems ? (
          <p className="muted-text">
            {items.length === 0
              ? 'Belum ada item yang terdaftar.'
              : modePegangan
                ? categorized.wajibCheckedCount === categorized.wajibTotal
                  ? `Mantap! Semua ${categorized.wajibTotal} item pegangan hari ini sudah dicek (dari total ${items.length} item). Masih bisa dikoreksi kalau ada perubahan.`
                  : `${categorized.wajibTotal - categorized.wajibCheckedCount} item pegangan lagi belum dicek hari ini (${scopeItems.length} pegangan dari ${items.length} total item).`
                : categorized.wajibCheckedCount === items.length
                  ? 'Mantap! Semua item hari ini sudah dicek. Masih bisa dikoreksi kalau ada perubahan.'
                  : `${items.length - categorized.wajibCheckedCount} item lagi belum dicek hari ini.`}
            {categorized.extraCheckedCount > 0 && (
              <>
                {' '}
                +{categorized.extraCheckedCount} item di luar daftar juga sudah
                dicek hari ini.
              </>
            )}
          </p>
        ) : (
          <p className="muted-text">
            {categorized.wajibTotal === 0
              ? modePegangan
                ? `Tidak ada item pegangan wajib dicek hari ini (${scopeItems.length} pegangan dari ${items.length} total item).`
                : `Tidak ada item wajib dicek hari ini. Total seluruh item: ${items.length}.`
              : categorized.wajibCheckedCount === categorized.wajibTotal
                ? modePegangan
                  ? `Mantap! Semua ${categorized.wajibTotal} item pegangan di daftar hari ini sudah dicek (${scopeItems.length} pegangan dari ${items.length} total item).`
                  : `Mantap! Semua ${categorized.wajibTotal} item daftar hari ini sudah dicek (total ${items.length} item).`
                : modePegangan
                  ? `${categorized.wajibTotal - categorized.wajibCheckedCount} item pegangan lagi dari daftar hari ini (${scopeItems.length} pegangan dari ${items.length} total item).`
                  : `${categorized.wajibTotal - categorized.wajibCheckedCount} item lagi dari daftar hari ini (total ${items.length} item).`}
            {categorized.extraCheckedCount > 0 && (
              <>
                {' '}
                +{categorized.extraCheckedCount} item di luar daftar juga sudah
                dicek hari ini.
              </>
            )}
          </p>
        )}

        {!hasGroupedItems && scopeItems.length > 0 && (
          <div className="grup-invite-box">
            <p className="small-note">
              <strong>Mau cek stok lebih ringan?</strong> Bagi{' '}
              {modePegangan ? (
                <>
                  <strong className="num">{scopeItems.length}</strong> item
                  pegangan
                </>
              ) : (
                'item'
              )}{' '}
              ke beberapa grup di tab Item supaya tiap hari kerja cukup cek 1
              grup secara bergilir.
            </p>
            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={onGoToItems}
            >
              Buka Tab Item
            </button>
          </div>
        )}
      </section>

      <BarcodeScanner
        items={items}
        onFoundItem={handleFoundScannedItem}
        onLinkBarcode={onLinkBarcode}
        disabled={loading && items.length === 0}
      />

      {scanFeedback && (() => {
        const scanOut = getItemOut(
          scanFeedback.sysPkg,
          scanFeedback.sysFrc,
          scanFeedback.availPkg,
          scanFeedback.availFrc
        );
        return (
          <div className="alert alert-success alert-dismissible" role="status">
            <div>
              <div>
                <strong>
                  {scanFeedback.newlyLinked
                    ? 'Barcode ditautkan & ketemu:'
                    : 'Hasil scan ketemu:'}
                </strong>{' '}
                {scanFeedback.name}
                {scanFeedback.code ? ` (${scanFeedback.code})` : ''}
              </div>
              <div className="scan-banner-stock num">
                OnHand/Komp:{' '}
                <strong>
                  {formatPkgFrc(scanFeedback.sysPkg, scanFeedback.sysFrc, true)}
                </strong>
                {' · '}Avail:{' '}
                <strong>
                  {formatPkgFrc(
                    scanFeedback.availPkg,
                    scanFeedback.availFrc,
                    true
                  )}
                </strong>
                {' · '}Keluar:{' '}
                <strong>{formatPkgFrc(scanOut.pkg, scanOut.frc, true)}</strong>{' '}
                <span className="scan-banner-unit">(PKG/FRC)</span>
              </div>
            </div>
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
        );
      })()}

      {lastFeedback && (
        <div className="alert alert-success" role="status">
          Cek <strong>{lastFeedback.itemName}</strong> tersimpan:{' '}
          <strong>{lastFeedback.status.label}</strong> (PKG/FRC)
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="card empty-state">
          <p className="muted-text">Lagi muat data stok hari ini...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="card empty-state stack-md">
          <div>
            <p className="empty-title">Belum ada item buat dicek</p>
            <p className="muted-text">
              Tambah dulu barang-barang gudangmu di tab Item, nanti otomatis
              muncul di sini setiap hari.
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
          {(items.length > 4 || modePegangan || hasGroupedItems) && (
            <div className="field">
              <input
                type="search"
                placeholder={
                  hasGroupedItems || modePegangan
                    ? 'Cari item apa saja (nama, kode, grup, barcode)...'
                    : 'Cari item buat dicek...'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari item hari ini"
              />
            </div>
          )}

          {showPinnedScanned && (
            <section className="stack-sm">
              <div className="section-head">
                <h3 className="section-title">
                  Hasil Scan (Di Luar Daftar Hari Ini)
                </h3>
              </div>
              <CheckItemCard
                key={pinnedScannedOutsideEntry.item.id}
                item={pinnedScannedOutsideEntry.item}
                todayCheck={pinnedScannedOutsideEntry.todayCheck}
                priorInfo={null}
                tertinggalInfo={null}
                isOutside
                onSave={handleSaveCheck}
                isScanHighlighted={
                  highlightedItemId === pinnedScannedOutsideEntry.item.id
                }
                scanHighlightMeta={
                  scanFeedback?.itemId === pinnedScannedOutsideEntry.item.id
                    ? scanFeedback
                    : null
                }
              />
            </section>
          )}

          {visiblePriorities.length > 0 && (
            <section className="priority-section stack-sm">
              <div className="section-head">
                <h3 className="section-title priority-heading">
                  Prioritas cek ulang ({visiblePriorities.length})
                </h3>
              </div>
              <p className="muted-text">
                Item ini cek terakhirnya sebelum hari ini masih selisih dan hari
                ini belum dicek lagi.
              </p>
              <div className="stack-sm">
                {visiblePriorities.map(({ item, priorInfo }) => (
                  <CheckItemCard
                    key={item.id}
                    item={item}
                    todayCheck={
                      categorized.todayChecksByItem.get(item.id) || null
                    }
                    priorInfo={priorInfo}
                    tertinggalInfo={null}
                    isOutside={false}
                    onSave={handleSaveCheck}
                    isScanHighlighted={highlightedItemId === item.id}
                    scanHighlightMeta={
                      scanFeedback?.itemId === item.id ? scanFeedback : null
                    }
                  />
                ))}
              </div>
            </section>
          )}

          {!hasGroupedItems ? (
            <>
              {(visibleRegulars.length > 0 ||
                visiblePriorities.length > 0 ||
                (visibleOutside.length === 0 && !showPinnedScanned)) && (
                <section className="stack-sm">
                  <div className="section-head">
                    <h3 className="section-title">
                      {modePegangan
                        ? visiblePriorities.length > 0
                          ? `Item Pegangan Lainnya (${visibleRegulars.length})`
                          : `Daftar Item Pegangan (${visibleRegulars.length})`
                        : visiblePriorities.length > 0
                          ? `Item Lainnya (${visibleRegulars.length})`
                          : `Daftar Item (${visibleRegulars.length})`}
                    </h3>
                  </div>

                  {visibleRegulars.length === 0 &&
                  visiblePriorities.length === 0 ? (
                    <div className="card empty-state">
                      <p className="empty-title">Item nggak ketemu</p>
                      <p className="muted-text">
                        Coba hapus atau ganti kata pencarianmu.
                      </p>
                    </div>
                  ) : visibleRegulars.length === 0 ? (
                    <div className="card empty-state">
                      <p className="muted-text">
                        Semua item yang cocok sedang ada di daftar Prioritas cek
                        ulang di atas.
                      </p>
                    </div>
                  ) : (
                    <div className="stack-sm">
                      {visibleRegulars.map(({ item, todayCheck }) => (
                        <CheckItemCard
                          key={item.id}
                          item={item}
                          todayCheck={todayCheck}
                          priorInfo={null}
                          tertinggalInfo={null}
                          isOutside={false}
                          onSave={handleSaveCheck}
                          isScanHighlighted={highlightedItemId === item.id}
                          scanHighlightMeta={
                            scanFeedback?.itemId === item.id
                              ? scanFeedback
                              : null
                          }
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          ) : (
            <>
              {visibleTodayGroup.length > 0 && (
                <section className="stack-sm">
                  <div className="section-head">
                    <h3 className="section-title">
                      Grup Hari Ini: {grupHariIni} ({visibleTodayGroup.length})
                    </h3>
                  </div>
                  <div className="stack-sm">
                    {visibleTodayGroup.map(({ item }) => (
                      <CheckItemCard
                        key={item.id}
                        item={item}
                        todayCheck={null}
                        priorInfo={null}
                        tertinggalInfo={null}
                        isOutside={false}
                        onSave={handleSaveCheck}
                        isScanHighlighted={highlightedItemId === item.id}
                        scanHighlightMeta={
                          scanFeedback?.itemId === item.id ? scanFeedback : null
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {visibleTertinggal.length > 0 && (
                <section className="tertinggal-section stack-sm">
                  <div className="section-head">
                    <h3 className="section-title tertinggal-heading">
                      Tertinggal &gt; {DEFAULT_BATAS_TERTINGGAL} hari (
                      {visibleTertinggal.length})
                    </h3>
                  </div>
                  <p className="muted-text">
                    Item di luar grup hari ini yang belum dicek lebih dari{' '}
                    {DEFAULT_BATAS_TERTINGGAL} hari.
                  </p>
                  <div className="stack-sm">
                    {visibleTertinggal.map(({ item, tertinggalInfo }) => (
                      <CheckItemCard
                        key={item.id}
                        item={item}
                        todayCheck={null}
                        priorInfo={null}
                        tertinggalInfo={tertinggalInfo}
                        isOutside={false}
                        onSave={handleSaveCheck}
                        isScanHighlighted={highlightedItemId === item.id}
                        scanHighlightMeta={
                          scanFeedback?.itemId === item.id ? scanFeedback : null
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {visibleCheckedToday.length > 0 && (
                <section className="stack-sm">
                  <div className="section-head">
                    <h3 className="section-title">
                      Sudah dicek hari ini ({visibleCheckedToday.length})
                    </h3>
                  </div>
                  <div className="stack-sm">
                    {visibleCheckedToday.map(
                      ({ item, todayCheck, isOutside }) => (
                        <CheckItemCard
                          key={item.id}
                          item={item}
                          todayCheck={todayCheck}
                          priorInfo={null}
                          tertinggalInfo={null}
                          isOutside={isOutside}
                          onSave={handleSaveCheck}
                          isScanHighlighted={highlightedItemId === item.id}
                          scanHighlightMeta={
                            scanFeedback?.itemId === item.id
                              ? scanFeedback
                              : null
                          }
                        />
                      )
                    )}
                  </div>
                </section>
              )}

              {query.length > 0 && totalVisibleInGroupedMode === 0 && (
                <div className="card empty-state">
                  <p className="empty-title">Item nggak ketemu</p>
                  <p className="muted-text">
                    Coba hapus atau ganti kata pencarianmu.
                  </p>
                </div>
              )}

              {query.length === 0 &&
                !showPinnedScanned &&
                visiblePriorities.length === 0 &&
                visibleTodayGroup.length === 0 &&
                visibleTertinggal.length === 0 &&
                visibleCheckedToday.length === 0 && (
                  <div className="card empty-state">
                    <p className="empty-title">
                      {akhirPekan
                        ? 'Hari ini akhir pekan (libur)'
                        : modePegangan
                          ? 'Tidak ada item pegangan wajib di daftar hari ini'
                          : 'Tidak ada item wajib di daftar hari ini'}
                    </p>
                    <p className="muted-text">
                      {akhirPekan
                        ? `Daftar grup tidak wajib di akhir pekan. Kamu tetap bisa scan barcode, cari item, atau buka semua item di bawah.`
                        : `Belum ada item di grup ${grupHariIni} dan tidak ada item prioritas atau tertinggal.`}
                    </p>
                  </div>
                )}
            </>
          )}

          {shouldRenderOutside && visibleOutside.length > 0 && (
            <section className="stack-sm">
              <div className="section-head">
                <h3 className="section-title">
                  {!hasGroupedItems && modePegangan
                    ? `Item bukan pegangan — di luar daftar (${visibleOutside.length})`
                    : `Item di luar daftar hari ini (${visibleOutside.length})`}
                </h3>
              </div>
              <div className="stack-sm">
                {visibleOutside.map(({ item, todayCheck }) => (
                  <CheckItemCard
                    key={item.id}
                    item={item}
                    todayCheck={todayCheck || null}
                    priorInfo={null}
                    tertinggalInfo={null}
                    isOutside
                    onSave={handleSaveCheck}
                    isScanHighlighted={highlightedItemId === item.id}
                    scanHighlightMeta={
                      scanFeedback?.itemId === item.id ? scanFeedback : null
                    }
                  />
                ))}
              </div>
            </section>
          )}

          {query.length === 0 && remainingOutsideList.length > 0 && (
            <div className="card outside-toggle-card stack-sm">
              <p className="muted-text small-note">
                {!hasGroupedItems && modePegangan
                  ? showAllOutside
                    ? `Sedang menampilkan ${remainingOutsideList.length} item bukan pegangan di luar daftar wajib.`
                    : `Ada ${remainingOutsideList.length} item bukan pegangan yang tidak masuk daftar wajib hari ini. Pakai pencarian, scan barcode, atau buka daftar di bawah.`
                  : showAllOutside
                    ? `Sedang menampilkan ${remainingOutsideList.length} item di luar daftar hari ini.`
                    : `Ada ${remainingOutsideList.length} item lain di luar daftar hari ini yang disembunyikan biar halaman tetap ringan. Pakai pencarian, scan barcode, atau buka semua di bawah.`}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => setShowAllOutside((v) => !v)}
              >
                {showAllOutside
                  ? 'Sembunyikan item di luar daftar'
                  : !hasGroupedItems && modePegangan
                    ? `Tampilkan item bukan pegangan (+${remainingOutsideList.length})`
                    : `Tampilkan semua item (+${remainingOutsideList.length})`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
