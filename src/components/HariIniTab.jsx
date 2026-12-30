import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDateID,
  formatGrupLabel,
  formatGrupShort,
  formatPkgFrc,
  getCheckStatus,
  getItemOut,
  getStatusShortLabel,
  parseNonNegInt,
} from '../lib/format';
import { getIsiPerPkg } from '../lib/isiPerPkg';
import {
  DEFAULT_BATAS_TERTINGGAL,
  DEFAULT_JUMLAH_GRUP,
  grupHariKerjaBerikutnya,
  hitungGrupHariIni,
  isAkhirPekan,
  normalizeGrupCode,
  normalizeJumlahGrup,
  parseGrupNomor,
} from '../lib/grup';
import {
  getItemCekScope,
  isModePegangan,
  isPegangan,
} from '../lib/pegangan';
import { buildWajibSignature, hitungDaftarWajib } from '../lib/wajib';
import { analyzeStockAlerts } from '../lib/lowStock';
import {
  animateCounter,
  animateModalEnter,
  animateQuickCheckSwap,
  animateScanPulse,
  animateStaggerList,
} from '../lib/gsapMotion';
import { useSessionCollapseMap } from '../lib/collapseStorage';
import { scrollToItemVerified } from '../lib/scrollToItem';
import BarcodeScanner from './BarcodeScanner';
import InstallAppBanner from './InstallAppBanner';
import CollapsibleSection, {
  ChevronIcon,
  SmoothCollapse,
} from './CollapsibleSection';
import { BoltIcon, SearchIcon } from './NavIcons';

const COLLAPSE_STORAGE_KEY = 'cek-stok:collapse:hari-ini';

function StockPair({ pkg, frc }) {
  return (
    <span className="row-stock-pair num">
      <span className="stock-unit-box">
        <span className="stock-unit-num">{Number(pkg) || 0}</span>
        <span className="stock-unit-lbl">PKG</span>
      </span>
      <span className="stock-unit-box">
        <span className="stock-unit-num">{Number(frc) || 0}</span>
        <span className="stock-unit-lbl">FRC</span>
      </span>
    </span>
  );
}

function getBadgeInfo({ todayCheck, savedStatus, priorInfo, sisaInfo, tertinggalInfo }) {
  if (todayCheck && savedStatus) {
    return {
      cls: `badge-${savedStatus.type}`,
      short: getStatusShortLabel(savedStatus),
      full: savedStatus.label,
      offline: Boolean(todayCheck._offlinePending),
    };
  }
  if (priorInfo) {
    return {
      cls: `badge-${priorInfo.status.type}`,
      short: getStatusShortLabel(priorInfo.status),
      full: `Cek sebelumnya: ${priorInfo.status.label}`,
      offline: false,
    };
  }
  if (sisaInfo) {
    return {
      cls: 'badge-sisa',
      short: 'Sisa',
      full: 'Sisa wajib belum dicek',
      offline: false,
    };
  }
  if (tertinggalInfo) {
    return {
      cls: 'badge-tertinggal',
      short: `>${DEFAULT_BATAS_TERTINGGAL} hr`,
      full: `Belum dicek lebih dari ${DEFAULT_BATAS_TERTINGGAL} hari`,
      offline: false,
    };
  }
  return {
    cls: 'badge-belum',
    short: 'Belum',
    full: 'Belum dicek hari ini',
    offline: false,
  };
}

function CheckFormDetail({
  item,
  todayCheck,
  priorInfo,
  sisaInfo,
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
    item.avail_frc,
    getIsiPerPkg(item.code, item)
  );

  const itemIsPegangan = isPegangan(item);

  async function submitValues(pkgVal, frcVal) {
    setErrorMsg('');
    setSaving(true);
    const result = await onSave(item, pkgVal, frcVal);
    setSaving(false);

    if (result?.error) {
      setErrorMsg(result.error);
      return;
    }

    setPhysPkg(String(pkgVal));
    setPhysFrc(String(frcVal));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');

    if (String(physPkg).trim() === '' && String(physFrc).trim() === '') {
      setErrorMsg('Isi angka Fisik PKG atau FRC dulu (isi 0 bila kosong).');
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

    await submitValues(pkgParsed.value, frcParsed.value);
  }

  return (
    <div className="row-detail stack-sm">
      {isScanHighlighted && scanHighlightMeta && (
        <div className="scan-card-banner" role="status">
          <strong>
            {scanHighlightMeta.newlyLinked
              ? 'Barcode baru berhasil ditautkan'
              : 'Hasil scan barcode ketemu'}
          </strong>
          {item.barcode && <span className="num"> · Barcode: {item.barcode}</span>}
        </div>
      )}

      <div className="row-detail-meta">
        {item.code && <span className="code-pill">Kode: {item.code}</span>}
        <span className="grup-pill">{formatGrupLabel(item.grup)}</span>
        {itemIsPegangan && (
          <span className="badge badge-primary">Item Pegangan</span>
        )}
        {item.barcode && (
          <span className="barcode-pill num">Barcode: {item.barcode}</span>
        )}
        {isOutside && (
          <span className="badge badge-outside">Di luar jadwal hari ini</span>
        )}
        {todayCheck?._offlinePending && (
          <span className="badge badge-offline">Tersimpan Offline (Antre)</span>
        )}
      </div>

      {priorInfo && (
        <div className="priority-callout">
          <strong>
            Selisih terakhir ({formatDateID(priorInfo.check.check_date)}):
          </strong>{' '}
          <span>{priorInfo.status.label}</span>
          <span className="num">
            {' '}
            (Komputer {priorInfo.check.sys_pkg} PKG · {priorInfo.check.sys_frc}{' '}
            FRC, Fisik {priorInfo.check.phys_pkg} PKG ·{' '}
            {priorInfo.check.phys_frc} FRC)
          </span>
        </div>
      )}

      {sisaInfo && !todayCheck && (
        <div className="sisa-callout">
          <strong>
            {sisaInfo.isRbt ? 'Sisa Grup RBT (Senin)' : 'Sisa wajib belum dicek'}
          </strong>
          {sisaInfo.tanggal && (
            <>
              {' '}
              sejak <span className="num">{formatDateID(sisaInfo.tanggal)}</span>
            </>
          )}
        </div>
      )}

      {tertinggalInfo && !todayCheck && (
        <div className="tertinggal-callout">
          {tertinggalInfo.neverChecked ? (
            <>
              Belum pernah dicek (
              <span className="num">{tertinggalInfo.daysAgo}</span> hari sejak
              dibuat)
            </>
          ) : (
            <>
              Terakhir dicek {formatDateID(tertinggalInfo.lastDate)} (
              <span className="num">{tertinggalInfo.daysAgo}</span> hari lalu)
            </>
          )}
        </div>
      )}

      <div className="stock-strip num">
        <div className="stock-strip-cell">
          <span className="stock-strip-label">Stok Komputer</span>
          <strong className="stock-strip-val">
            {item.sys_pkg} PKG · {item.sys_frc} FRC
          </strong>
        </div>
        <div className="stock-strip-cell">
          <span className="stock-strip-label">Stok Available</span>
          <strong className="stock-strip-val">
            {item.avail_pkg ?? 0} PKG · {item.avail_frc ?? 0} FRC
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
            {itemOut.pkg} PKG · {itemOut.frc} FRC
          </strong>
        </div>
      </div>

      {todayCheck && savedStatus && (
        <div className="small-note num">
          Hasil cek hari ini:{' '}
          <strong>
            {todayCheck.phys_pkg} PKG · {todayCheck.phys_frc} FRC
          </strong>{' '}
          — <span className={`badge badge-${savedStatus.type}`}>{savedStatus.label}</span>
        </div>
      )}

      {snapshotDiffersFromCurrent && (
        <p className="muted-text small-note">
          Cek tadi memakai stok komputer {todayCheck.sys_pkg} PKG /{' '}
          {todayCheck.sys_frc} FRC. Simpan koreksi untuk memakai stok terbaru.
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
            <label htmlFor={`phys-pkg-${item.id}`}>Fisik PKG (Kemasan)</label>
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
            <label htmlFor={`phys-frc-${item.id}`}>Fisik FRC (Pecahan)</label>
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

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-soft"
            onClick={() =>
              submitValues(Number(item.sys_pkg) || 0, Number(item.sys_frc) || 0)
            }
            disabled={saving}
          >
            Sama Komputer (Pas)
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving}
          >
            {saving
              ? 'Menyimpan…'
              : todayCheck
                ? 'Simpan Koreksi'
                : 'Simpan Cek'}
          </button>
        </div>
      </form>
    </div>
  );
}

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
  const savedStatus = todayCheck
    ? getCheckStatus(
        todayCheck.phys_pkg,
        todayCheck.phys_frc,
        todayCheck.sys_pkg,
        todayCheck.sys_frc
      )
    : null;

  const badgeInfo = getBadgeInfo({
    todayCheck,
    savedStatus,
    priorInfo,
    sisaInfo,
    tertinggalInfo,
  });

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
          {item.code && <span className="row-inline-code">{item.code}</span>}
        </span>

        <span className="row-right">
          <StockPair pkg={item.sys_pkg} frc={item.sys_frc} />
          <span
            className={`badge badge-compact ${badgeInfo.cls}`}
            title={badgeInfo.full}
          >
            {badgeInfo.short}
          </span>
          <ChevronIcon open={isOpen} size={15} />
        </span>
      </button>

      <SmoothCollapse open={isOpen} id={`check-detail-${item.id}`}>
        <CheckFormDetail
          item={item}
          todayCheck={todayCheck}
          priorInfo={priorInfo}
          sisaInfo={sisaInfo}
          tertinggalInfo={tertinggalInfo}
          isOutside={isOutside}
          onSave={onSave}
          isScanHighlighted={isScanHighlighted}
          scanHighlightMeta={scanHighlightMeta}
        />
      </SmoothCollapse>
    </article>
  );
}

function DesktopCheckTable({
  entries,
  todayChecksByItem,
  openItemId,
  onToggleOpen,
  onSave,
  highlightedItemId,
  scanFeedback,
}) {
  return (
    <div className="desktop-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th style={{ width: '110px' }}>Kode</th>
            <th>Nama Barang</th>
            <th style={{ width: '125px' }}>Grup</th>
            <th className="col-num" style={{ width: '105px' }}>
              Stok PKG
            </th>
            <th className="col-num" style={{ width: '105px' }}>
              Stok FRC
            </th>
            <th className="col-status" style={{ width: '130px' }}>
              Status
            </th>
            <th className="col-actions" style={{ width: '96px' }}>
              Aksi
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const {
              item,
              todayCheck: explicitCheck,
              priorInfo = null,
              sisaInfo = null,
              tertinggalInfo = null,
              isOutside = false,
            } = entry;
            const todayCheck =
              explicitCheck !== undefined
                ? explicitCheck
                : todayChecksByItem.get(item.id) || null;
            const savedStatus = todayCheck
              ? getCheckStatus(
                  todayCheck.phys_pkg,
                  todayCheck.phys_frc,
                  todayCheck.sys_pkg,
                  todayCheck.sys_frc
                )
              : null;
            const badgeInfo = getBadgeInfo({
              todayCheck,
              savedStatus,
              priorInfo,
              sisaInfo,
              tertinggalInfo,
            });
            const isOpen = openItemId === item.id;
            const isHighlighted = highlightedItemId === item.id;

            return (
              <React.Fragment key={item.id}>
                <tr
                  id={`check-table-item-${item.id}`}
                  className={`${isOpen ? 'is-row-open' : ''} ${
                    isHighlighted ? 'is-row-highlight' : ''
                  }`}
                >
                  <td>
                    {item.code ? (
                      <span className="code-pill">{item.code}</span>
                    ) : (
                      <span className="muted-text">-</span>
                    )}
                  </td>
                  <td>
                    <strong>{item.name}</strong>
                    {item.barcode && (
                      <div className="small-note muted-text num">
                        Barcode: {item.barcode}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className="grup-pill">{formatGrupShort(item.grup)}</span>
                  </td>
                  <td className="col-num">
                    <span className="table-stock-num">{item.sys_pkg ?? 0}</span>
                    <span className="table-stock-unit">PKG</span>
                  </td>
                  <td className="col-num">
                    <span className="table-stock-num">{item.sys_frc ?? 0}</span>
                    <span className="table-stock-unit">FRC</span>
                  </td>
                  <td className="col-status">
                    <span
                      className={`badge ${badgeInfo.cls}`}
                      title={badgeInfo.full}
                    >
                      {savedStatus ? savedStatus.label : badgeInfo.short}
                    </span>
                  </td>
                  <td className="col-actions">
                    <button
                      type="button"
                      className={`btn btn-xs ${
                        isOpen
                          ? 'btn-secondary'
                          : todayCheck
                            ? 'btn-soft'
                            : 'btn-primary'
                      }`}
                      onClick={() => onToggleOpen(item.id)}
                    >
                      {isOpen ? 'Tutup' : todayCheck ? 'Ubah' : 'Cek'}
                    </button>
                  </td>
                </tr>

                {isOpen && (
                  <tr className="table-detail-row">
                    <td colSpan={7}>
                      <CheckFormDetail
                        item={item}
                        todayCheck={todayCheck}
                        priorInfo={priorInfo}
                        sisaInfo={sisaInfo}
                        tertinggalInfo={tertinggalInfo}
                        isOutside={isOutside}
                        onSave={onSave}
                        isScanHighlighted={isHighlighted}
                        scanHighlightMeta={
                          scanFeedback?.itemId === item.id ? scanFeedback : null
                        }
                      />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function QuickCheckModal({
  queue,
  initialItemId,
  allItems,
  onSave,
  onLinkBarcode,
  onClose,
}) {
  const [currentIdx, setCurrentIdx] = useState(() => {
    if (!initialItemId) return 0;
    const found = queue.findIndex((e) => e.item.id === initialItemId);
    return found >= 0 ? found : 0;
  });
  const [overrideEntry, setOverrideEntry] = useState(null);
  const [physPkg, setPhysPkg] = useState('');
  const [physFrc, setPhysFrc] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [checkedCount, setCheckedCount] = useState(0);
  const [lastSavedText, setLastSavedText] = useState('');
  const pkgRef = useRef(null);
  const backdropRef = useRef(null);
  const modalCardRef = useRef(null);
  const itemBodyRef = useRef(null);

  const safeIdx = queue.length > 0 ? Math.min(currentIdx, queue.length - 1) : 0;
  const activeEntry = overrideEntry || queue[safeIdx] || null;
  const activeItem = activeEntry?.item || null;

  useEffect(() => {
    return animateModalEnter(backdropRef.current, modalCardRef.current);
  }, []);

  useEffect(() => {
    setPhysPkg('');
    setPhysFrc('');
    setErrorMsg('');
    const cleanupSwap = animateQuickCheckSwap(itemBodyRef.current);
    if (pkgRef.current) {
      setTimeout(() => {
        try {
          pkgRef.current?.focus();
        } catch {
          // ignore
        }
      }, 40);
    }
    return cleanupSwap;
  }, [activeItem?.id]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const livePreview = useMemo(() => {
    if (!activeItem) return null;
    if (physPkg === '' && physFrc === '') return null;
    const p = parseNonNegInt(physPkg, 0);
    const f = parseNonNegInt(physFrc, 0);
    if (!p.ok || !f.ok) return null;
    return getCheckStatus(p.value, f.value, activeItem.sys_pkg, activeItem.sys_frc);
  }, [activeItem, physPkg, physFrc]);

  async function saveAndAdvance(pkgVal, frcVal) {
    if (!activeItem || saving) return;
    setErrorMsg('');
    setSaving(true);
    const res = await onSave(activeItem, pkgVal, frcVal);
    setSaving(false);

    if (res?.error) {
      setErrorMsg(res.error);
      return;
    }

    const st = getCheckStatus(pkgVal, frcVal, activeItem.sys_pkg, activeItem.sys_frc);
    setCheckedCount((c) => c + 1);
    setLastSavedText(
      `${activeItem.name}: ${pkgVal} PKG · ${frcVal} FRC (${st.label})${
        res?.offlineQueued ? ' [Offline]' : ''
      }`
    );

    if (overrideEntry) {
      setOverrideEntry(null);
    }
    // Queue automatically shrinks when checked item leaves unchecked list,
    // so keeping safeIdx moves right to the next unchecked item!
    setPhysPkg('');
    setPhysFrc('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!activeItem) return;
    if (String(physPkg).trim() === '' && String(physFrc).trim() === '') {
      setErrorMsg('Isi angka Fisik PKG atau FRC dulu (atau klik Sama Komputer).');
      return;
    }
    const p = parseNonNegInt(physPkg, 0);
    if (!p.ok) {
      setErrorMsg(`Fisik PKG: ${p.error}`);
      return;
    }
    const f = parseNonNegInt(physFrc, 0);
    if (!f.ok) {
      setErrorMsg(`Fisik FRC: ${f.error}`);
      return;
    }
    await saveAndAdvance(p.value, f.value);
  }

  function handleQuickScan({ item }) {
    if (!item) return;
    const inQueueIdx = queue.findIndex((e) => e.item.id === item.id);
    if (inQueueIdx >= 0) {
      setOverrideEntry(null);
      setCurrentIdx(inQueueIdx);
    } else {
      setOverrideEntry({ item, priorInfo: null, sisaInfo: null });
    }
  }

  return (
    <div
      ref={backdropRef}
      className="quickcheck-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quickcheck-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div ref={modalCardRef} className="quickcheck-modal stack-md">
        <div className="quickcheck-header">
          <div>
            <h2 id="quickcheck-title" className="section-title">
              Mode Cek Cepat
            </h2>
            <p className="muted-text small-note num">
              {queue.length > 0
                ? `Sisa ${queue.length} item belum dicek · ${checkedCount} tersimpan sesi ini`
                : `Semua item selesai dicek (${checkedCount} tersimpan sesi ini)`}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            disabled={saving}
          >
            Selesai
          </button>
        </div>

        {lastSavedText && (
          <div className="alert alert-success small-note" role="status">
            Tersimpan: <strong>{lastSavedText}</strong>
          </div>
        )}

        {!activeItem ? (
          <div className="empty-state stack-sm">
            <p className="empty-title">Semua item wajib sudah dicek!</p>
            <p className="muted-text">
              Tidak ada lagi item yang belum dicek pada daftar hari ini.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onClose}
            >
              Kembali ke Daftar Hari Ini
            </button>
          </div>
        ) : (
          <div ref={itemBodyRef} className="stack-sm">
            <div className="stack-xs">
              <div className="row-detail-meta">
                {!overrideEntry && (
                  <span className="badge badge-primary num">
                    Item {safeIdx + 1} dari {queue.length}
                  </span>
                )}
                {activeItem.code && (
                  <span className="code-pill">Kode: {activeItem.code}</span>
                )}
                <span className="grup-pill">
                  {formatGrupLabel(activeItem.grup)}
                </span>
                {activeItem.barcode && (
                  <span className="barcode-pill num">
                    Barcode: {activeItem.barcode}
                  </span>
                )}
              </div>
              <h3 className="quickcheck-item-title">{activeItem.name}</h3>
            </div>

            {activeEntry?.priorInfo && (
              <div className="priority-callout">
                <strong>Prioritas selisih sebelumnya:</strong>{' '}
                {activeEntry.priorInfo.status.label} (
                {formatDateID(activeEntry.priorInfo.check.check_date)})
              </div>
            )}

            <div className="quickcheck-sys-box num">
              <div className="quickcheck-sys-cell">
                <span className="stock-strip-label">Komputer PKG</span>
                <strong className="quickcheck-sys-val">
                  {activeItem.sys_pkg ?? 0}{' '}
                  <small className="stock-unit-lbl">PKG</small>
                </strong>
              </div>
              <div className="quickcheck-sys-cell">
                <span className="stock-strip-label">Komputer FRC</span>
                <strong className="quickcheck-sys-val">
                  {activeItem.sys_frc ?? 0}{' '}
                  <small className="stock-unit-lbl">FRC</small>
                </strong>
              </div>
            </div>

            {errorMsg && (
              <div className="alert alert-error" role="alert">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="stack-sm" noValidate>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="qc-phys-pkg">Fisik PKG</label>
                  <input
                    ref={pkgRef}
                    id="qc-phys-pkg"
                    className="input-big-num"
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
                  <label htmlFor="qc-phys-frc">Fisik FRC</label>
                  <input
                    id="qc-phys-frc"
                    className="input-big-num"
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

              {livePreview && (
                <div className="quickcheck-live-preview">
                  <span>Status hasil input:</span>
                  <span className={`badge badge-${livePreview.type}`}>
                    {livePreview.label}
                  </span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={saving}
              >
                {saving ? 'Menyimpan…' : 'Simpan & Lanjut Item Berikutnya'}
              </button>

              <button
                type="button"
                className="btn btn-soft btn-block"
                onClick={() =>
                  saveAndAdvance(
                    Number(activeItem.sys_pkg) || 0,
                    Number(activeItem.sys_frc) || 0
                  )
                }
                disabled={saving}
              >
                Sama Komputer ({activeItem.sys_pkg ?? 0} PKG ·{' '}
                {activeItem.sys_frc ?? 0} FRC) · Pas
              </button>
            </form>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setOverrideEntry(null);
                  setCurrentIdx((idx) =>
                    queue.length > 0 ? (idx - 1 + queue.length) % queue.length : 0
                  );
                }}
                disabled={saving || queue.length <= 1}
              >
                Sebelumnya
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setOverrideEntry(null);
                  setCurrentIdx((idx) =>
                    queue.length > 0 ? (idx + 1) % queue.length : 0
                  );
                }}
                disabled={saving || queue.length <= 1}
              >
                Lewati
              </button>
              <BarcodeScanner
                items={allItems}
                onFoundItem={handleQuickScan}
                onLinkBarcode={onLinkBarcode}
                buttonLabel="Scan"
                compact
                disabled={saving}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function HariIniTab({
  items,
  checks,
  wajibRows = [],
  today,
  settings,
  loading,
  lowStockThreshold = 2,
  pendingExternalJumpId = null,
  onClearExternalJump,
  onRecordWajibHariIni,
  onUpsertCheck,
  onLinkBarcode,
  onGoToItems,
  onGoToPengaturan,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua'); // 'semua' | 'belum' | 'selisih' | 'pas'
  const [hidePas, setHidePas] = useState(false);
  const [openItemId, setOpenItemId] = useState(null);
  const [quickCheckOpen, setQuickCheckOpen] = useState(false);
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [lastFeedback, setLastFeedback] = useState(null);
  const [scanFeedback, setScanFeedback] = useState(null);
  const [activeScannedItemId, setActiveScannedItemId] = useState(null);
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  const [pendingJump, setPendingJump] = useState(null);

  const highlightTimerRef = useRef(null);
  const lastRecordedSigRef = useRef('');
  const progressCardRef = useRef(null);
  const progressCountRef = useRef(null);
  const prevCheckedCountRef = useRef(0);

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

  const stockAlerts = useMemo(
    () =>
      analyzeStockAlerts({
        items: scopeItems,
        checks,
        today,
        lowStockPkgThreshold: lowStockThreshold,
      }),
    [scopeItems, checks, today, lowStockThreshold]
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
    if (!pendingJump) return undefined;
    const itemId = pendingJump.itemId;
    const getCardEl = () => {
      const isDesktop =
        typeof window !== 'undefined' && window.innerWidth >= 960;
      return (
        (isDesktop
          ? document.getElementById(`check-table-item-${itemId}`)
          : null) || document.getElementById(`check-item-${itemId}`)
      );
    };
    // Scroll sesudah animasi lipatan selesai + verifikasi ulang, supaya
    // item hasil scan benar-benar terlihat tanpa scroll manual.
    const cancelScroll = scrollToItemVerified(getCardEl, () =>
      document.getElementById(`phys-pkg-${itemId}`)
    );
    const pulseTimer = setTimeout(() => {
      const cardEl = getCardEl();
      if (cardEl) animateScanPulse(cardEl);
    }, 260);
    // pendingJump tidak dikosongkan di sini: mengosongkannya akan
    // menjalankan cleanup effect dan membatalkan timer scroll di atas.
    // Scan berikutnya selalu membuat objek pendingJump baru (seq beda).
    return () => {
      cancelScroll();
      clearTimeout(pulseTimer);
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

  function jumpToItem(item, { fromScan = false, scannedValue = '', newlyLinked = false } = {}) {
    if (!item) return;

    if (search.trim() !== '') setSearch('');
    if (statusFilter !== 'semua') setStatusFilter('semua');
    if (hidePas) setHidePas(false);

    const sectionId = findSectionIdForItem(item.id);
    if (sectionId) {
      collapse.setOpen(sectionId, true);
    }

    if (fromScan) {
      setActiveScannedItemId(item.id);
      setScanFeedback({
        itemId: item.id,
        name: item.name,
        code: item.code,
        scannedValue,
        newlyLinked: Boolean(newlyLinked),
      });
    }

    setOpenItemId(item.id);
    setHighlightedItemId(item.id);
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedItemId(null);
    }, 4500);

    setPendingJump({ itemId: item.id, seq: Date.now() });
  }

  // Handle jump requests coming from ItemTab
  useEffect(() => {
    if (!pendingExternalJumpId || items.length === 0) return;
    const found = items.find((it) => it.id === pendingExternalJumpId);
    if (found) {
      jumpToItem(found);
    }
    if (onClearExternalJump) onClearExternalJump();
  }, [pendingExternalJumpId, items]);

  function handleFoundScannedItem({ item, scannedValue, newlyLinked }) {
    jumpToItem(item, { fromScan: true, scannedValue, newlyLinked });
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
        offlineQueued: Boolean(res.offlineQueued),
      });
      setOpenItemId(null);
    }
    return res;
  }

  // Unchecked queue for Quick Check mode (priority order)
  const quickCheckQueue = useMemo(() => {
    const list = [];
    for (const e of categorized.priorityList) {
      if (!categorized.todayChecksByItem.get(e.item.id)) {
        list.push(e);
      }
    }
    if (hasGroupedItems) {
      list.push(...categorized.sisaList);
      list.push(...categorized.todayGroupList);
      list.push(...categorized.tertinggalList);
    } else {
      for (const e of categorized.regularList) {
        if (!e.todayCheck) list.push(e);
      }
    }
    return list;
  }, [categorized, hasGroupedItems]);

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
    return fromCheckedOutside || null;
  }, [
    activeScannedItemId,
    categorized.outsideList,
    categorized.checkedTodayList,
  ]);

  const pinnedId = pinnedScannedOutsideEntry?.item.id || null;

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
  const matchesQuery = (item) => {
    if (!query) return true;
    const grupLbl = formatGrupLabel(item.grup).toLowerCase();
    return (
      item.name.toLowerCase().includes(query) ||
      (item.code && item.code.toLowerCase().includes(query)) ||
      (item.grup && item.grup.toLowerCase().includes(query)) ||
      grupLbl.includes(query) ||
      (item.barcode && item.barcode.toLowerCase().includes(query))
    );
  };

  const isCheckPas = (todayCheck) => {
    if (!todayCheck) return false;
    const st = getCheckStatus(
      todayCheck.phys_pkg,
      todayCheck.phys_frc,
      todayCheck.sys_pkg,
      todayCheck.sys_frc
    );
    return !st.hasDiff;
  };

  const matchesStatusFilter = (todayCheck, priorInfo = null) => {
    if (hidePas && statusFilter !== 'pas' && isCheckPas(todayCheck)) {
      return false;
    }
    if (statusFilter === 'semua') return true;
    if (statusFilter === 'belum') return !todayCheck;
    if (statusFilter === 'pas') return isCheckPas(todayCheck);
    if (statusFilter === 'selisih') {
      if (todayCheck) return !isCheckPas(todayCheck);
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

  // Group outside items by group code for easier navigation
  const outsideByGrup = useMemo(() => {
    const map = new Map();
    for (const entry of visibleOutside) {
      const code = normalizeGrupCode(entry.item.grup) || '__NONE__';
      if (!map.has(code)) map.set(code, []);
      map.get(code).push(entry);
    }
    return Array.from(map.entries()).sort((a, b) => {
      if (a[0] === '__NONE__') return 1;
      if (b[0] === '__NONE__') return -1;
      if (a[0] === 'RBT') return 1;
      if (b[0] === 'RBT') return -1;
      return a[0].localeCompare(b[0], 'id', { numeric: true });
    });
  }, [visibleOutside]);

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

  useEffect(() => {
    const prev = prevCheckedCountRef.current;
    prevCheckedCountRef.current = categorized.wajibCheckedCount;
    return animateCounter(
      progressCountRef.current,
      prev,
      categorized.wajibCheckedCount
    );
  }, [categorized.wajibCheckedCount]);

  useEffect(() => {
    if (items.length === 0) return undefined;
    return animateStaggerList(progressCardRef.current, '.progress-metric', {
      y: 8,
      stagger: 0.04,
    });
  }, [items.length > 0]);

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

  const renderSectionEntries = (entries) => (
    <>
      <div className="mobile-list-wrap">
        <div className="compact-list">
          {entries.map((entry) => (
            <CheckItemRow
              key={entry.item.id}
              item={entry.item}
              todayCheck={
                entry.todayCheck !== undefined
                  ? entry.todayCheck
                  : categorized.todayChecksByItem.get(entry.item.id) || null
              }
              priorInfo={entry.priorInfo || null}
              sisaInfo={entry.sisaInfo || null}
              tertinggalInfo={entry.tertinggalInfo || null}
              isOutside={Boolean(entry.isOutside)}
              isOpen={openItemId === entry.item.id}
              onToggleOpen={() =>
                setOpenItemId((prev) =>
                  prev === entry.item.id ? null : entry.item.id
                )
              }
              onSave={handleSaveCheck}
              isScanHighlighted={highlightedItemId === entry.item.id}
              scanHighlightMeta={
                scanFeedback?.itemId === entry.item.id ? scanFeedback : null
              }
            />
          ))}
        </div>
      </div>

      <DesktopCheckTable
        entries={entries}
        todayChecksByItem={categorized.todayChecksByItem}
        openItemId={openItemId}
        onToggleOpen={(id) =>
          setOpenItemId((prev) => (prev === id ? null : id))
        }
        onSave={handleSaveCheck}
        highlightedItemId={highlightedItemId}
        scanFeedback={scanFeedback}
      />
    </>
  );

  return (
    <div className="tab-view">
      {/* Banner Install: tampil sekali saja di Hari Ini, ramping, bisa ditutup permanen */}
      <InstallAppBanner />

      {/* Ringkasan Progres Besar & Peringatan Stok Minus/Rendah */}
      {items.length > 0 && (
        <div
          className={
            stockAlerts.totalAlerts > 0 ? 'hari-ini-top-grid' : undefined
          }
        >
          <section
            ref={progressCardRef}
            className="progress-hero-card"
            aria-label="Progres cek hari ini"
          >
            <div className="progress-hero-top">
              <div className="progress-hero-numbers">
                <span className="progress-hero-label">Progres Cek Hari Ini</span>
                <div className="progress-hero-big num">
                  <span ref={progressCountRef}>
                    {categorized.wajibCheckedCount}
                  </span>{' '}
                  <small>dari {categorized.wajibTotal} item</small>{' '}
                  <small>({progressPct}%)</small>
                </div>
              </div>

              <div className="progress-hero-tags">
                {hasGroupedItems &&
                  (akhirPekan ? (
                    <span className="badge badge-neutral">
                      Akhir Pekan · Lanjut{' '}
                      {formatGrupShort(nextWorkday?.grup || 'G1')}
                    </span>
                  ) : (
                    <>
                      <span className="grup-pill grup-pill-lg">
                        {formatGrupLabel(grupHariIni || 'G1')}
                      </span>
                      {showMondayRbtLabel && (
                        <span className="grup-pill grup-pill-rbt">
                          + Grup RBT (Senin)
                        </span>
                      )}
                    </>
                  ))}
                {modePegangan && (
                  <span className="badge badge-primary">Item Pegangan</span>
                )}
              </div>
            </div>

            <div className="progress-track" aria-hidden="true">
              <div
                className={`progress-fill ${
                  progressPct >= 100 && categorized.wajibTotal > 0
                    ? 'progress-fill-complete'
                    : ''
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="progress-metrics-row num">
              <div className="progress-metric">
                <span className="progress-metric-label">Belum Dicek</span>
                <strong className="progress-metric-val">
                  {filterCounts.belum}
                </strong>
              </div>
              <div className="progress-metric">
                <span className="progress-metric-label">Selisih</span>
                <strong
                  className={`progress-metric-val ${
                    filterCounts.selisih > 0 ? 'is-minus' : ''
                  }`}
                >
                  {filterCounts.selisih}
                </strong>
              </div>
              <div className="progress-metric">
                <span className="progress-metric-label">Sudah Pas</span>
                <strong
                  className={`progress-metric-val ${
                    filterCounts.pas > 0 ? 'is-ok' : ''
                  }`}
                >
                  {filterCounts.pas}
                </strong>
              </div>
              <div className="progress-metric">
                <span className="progress-metric-label">Prioritas / Sisa</span>
                <strong
                  className={`progress-metric-val ${
                    categorized.badgePriorityCount > 0 ? 'is-warn' : ''
                  }`}
                >
                  {categorized.badgePriorityCount}
                </strong>
              </div>
            </div>

            <div className="quick-check-launch-bar">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setQuickCheckOpen(true)}
                disabled={quickCheckQueue.length === 0}
              >
                <BoltIcon size={16} />
                <span>
                  {quickCheckQueue.length > 0
                    ? `Mode Cek Cepat (${quickCheckQueue.length} sisa)`
                    : 'Semua Sudah Dicek'}
                </span>
              </button>
              {!hasGroupedItems && scopeItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onGoToPengaturan ? onGoToPengaturan('grup') : onGoToItems()
                  }
                >
                  Atur Grup Cek Bergilir
                </button>
              )}
            </div>
          </section>

          {/* Peringatan Stok Minus & Stok Rendah */}
          {stockAlerts.totalAlerts > 0 && (
            <section
              className={`stock-alert-card ${
                stockAlerts.minusItems.length === 0 ? 'only-low' : ''
              }`}
              aria-label="Peringatan stok minus dan stok rendah"
            >
              <button
                type="button"
                className="stock-alert-head"
                aria-expanded={alertsExpanded}
                onClick={() => setAlertsExpanded((v) => !v)}
              >
                <div className="stack-xs" style={{ gap: 4 }}>
                  <strong style={{ fontSize: 14.5, color: 'var(--text-strong)' }}>
                    Peringatan Stok Gudang
                  </strong>
                  <div className="stock-alert-pills">
                    {stockAlerts.minusItems.length > 0 && (
                      <span className="badge badge-minus num">
                        {stockAlerts.minusItems.length} Stok Minus
                      </span>
                    )}
                    {stockAlerts.lowStockItems.length > 0 && (
                      <span className="badge badge-lebih num">
                        {stockAlerts.lowStockItems.length} Stok Rendah (&le;
                        {lowStockThreshold} PKG)
                      </span>
                    )}
                  </div>
                </div>
                <ChevronIcon open={alertsExpanded} size={18} />
              </button>

              {alertsExpanded && (
                <div className="stock-alert-body">
                  {stockAlerts.minusItems.length > 0 && (
                    <div>
                      <div className="stock-alert-group-title">
                        Stok / Selisih Minus ({stockAlerts.minusItems.length})
                      </div>
                      <div className="stock-alert-list">
                        {stockAlerts.minusItems.slice(0, 8).map((entry) => (
                          <button
                            key={`minus-${entry.item.id}`}
                            type="button"
                            className="stock-alert-item"
                            onClick={() => jumpToItem(entry.item)}
                          >
                            <span className="stock-alert-item-name">
                              {entry.item.name}
                            </span>
                            <span className="stock-alert-item-reason is-minus num">
                              {entry.reason}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {stockAlerts.lowStockItems.length > 0 && (
                    <div>
                      <div className="stock-alert-group-title">
                        Stok Rendah &le; {lowStockThreshold} PKG (
                        {stockAlerts.lowStockItems.length})
                      </div>
                      <div className="stock-alert-list">
                        {stockAlerts.lowStockItems.slice(0, 8).map((entry) => (
                          <button
                            key={`low-${entry.item.id}`}
                            type="button"
                            className="stock-alert-item"
                            onClick={() => jumpToItem(entry.item)}
                          >
                            <span className="stock-alert-item-name">
                              {entry.item.name}
                            </span>
                            <span className="stock-alert-item-reason is-low num">
                              {entry.item.sys_pkg ?? 0} PKG ·{' '}
                              {entry.item.sys_frc ?? 0} FRC
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Sticky Search + Barcode Scan + Filter Semua/Belum/Selisih/Pas + Sembunyikan Pas */}
      <div className="tab-sticky-bar">
        <div className="sticky-action-row">
          <div className="sticky-search-field">
            <div className="search-input-wrap">
              <span className="search-input-icon">
                <SearchIcon size={16} />
              </span>
              <input
                type="search"
                placeholder="Cari nama barang, kode, barcode, grup…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari barang cepat"
                autoComplete="off"
              />
              {search && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearch('')}
                  aria-label="Hapus pencarian"
                >
                  ×
                </button>
              )}
            </div>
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
          <div className="filter-controls-row">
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
                      if (chip.id === 'pas') setHidePas(false);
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

            <label className={`hide-pas-toggle ${hidePas ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={hidePas}
                onChange={(e) => {
                  const next = e.target.checked;
                  setHidePas(next);
                  if (next && statusFilter === 'pas') {
                    setStatusFilter('semua');
                  }
                }}
              />
              <span>Sembunyikan Pas</span>
            </label>
          </div>
        )}
      </div>

      {/* Feedback Banners */}
      {scanFeedback && (
        <div className="alert alert-info alert-dismissible" role="status">
          <span>
            <strong>
              {scanFeedback.newlyLinked ? 'Barcode ditautkan:' : 'Hasil scan:'}
            </strong>{' '}
            {scanFeedback.name}
            {scanFeedback.code ? ` (Kode: ${scanFeedback.code})` : ''}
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
            {lastFeedback.offlineQueued
              ? ' — disimpan offline di HP, otomatis sinkron saat online.'
              : ''}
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

      {/* Daftar Item Cek Hari Ini */}
      <div className="stack-xs">
        {loading && items.length === 0 ? (
          <div className="card empty-state">
            <p className="muted-text">Memuat data stok…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="card empty-state stack-md">
            <div>
              <p className="empty-title">Belum ada data barang</p>
              <p className="muted-text">
                Tambah barang baru atau import data di menu Daftar Item / Pengaturan.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onGoToItems}
            >
              Buka Daftar Item
            </button>
          </div>
        ) : (
          <>
            {showPinnedScanned && (
              <section className="fold-section is-open">
                <div className="fold-static-head">
                  <span className="fold-title">
                    Hasil Scan Barcode (Di Luar Jadwal Hari Ini)
                  </span>
                </div>
                {renderSectionEntries([
                  {
                    item: pinnedScannedOutsideEntry.item,
                    todayCheck: pinnedScannedOutsideEntry.todayCheck,
                    isOutside: true,
                  },
                ])}
              </section>
            )}

            {visiblePriorities.length > 0 && (
              <CollapsibleSection
                title="Prioritas Cek Ulang"
                subtitle="Cek sebelumnya selisih"
                count={visiblePriorities.length}
                variant="priority"
                open={isSectionOpen('prioritas', true)}
                onToggle={() => toggleSection('prioritas', true)}
              >
                {renderSectionEntries(visiblePriorities)}
              </CollapsibleSection>
            )}

            {hasGroupedItems ? (
              <>
                {visibleSisa.length > 0 && (
                  <CollapsibleSection
                    title="Sisa Belum Dicek"
                    subtitle="Tanggungan hari sebelumnya"
                    count={visibleSisa.length}
                    variant="sisa"
                    open={isSectionOpen('sisa', true)}
                    onToggle={() => toggleSection('sisa', true)}
                  >
                    {renderSectionEntries(visibleSisa)}
                  </CollapsibleSection>
                )}

                {visibleTodayGroup.length > 0 && (
                  <CollapsibleSection
                    title={`Jadwal Hari Ini: ${formatGrupLabel(grupHariIni)}${
                      showMondayRbtLabel ? ' + Grup RBT (Senin)' : ''
                    }`}
                    count={visibleTodayGroup.length}
                    variant="default"
                    open={isSectionOpen('grup_hari_ini', true)}
                    onToggle={() => toggleSection('grup_hari_ini', true)}
                  >
                    {renderSectionEntries(visibleTodayGroup)}
                  </CollapsibleSection>
                )}

                {visibleTertinggal.length > 0 && (
                  <CollapsibleSection
                    title={`Tertinggal Lebih Dari ${DEFAULT_BATAS_TERTINGGAL} Hari`}
                    count={visibleTertinggal.length}
                    variant="tertinggal"
                    open={isSectionOpen('tertinggal', true)}
                    onToggle={() => toggleSection('tertinggal', true)}
                  >
                    {renderSectionEntries(visibleTertinggal)}
                  </CollapsibleSection>
                )}
              </>
            ) : (
              visibleRegularUnchecked.length > 0 && (
                <CollapsibleSection
                  title={
                    modePegangan ? 'Item Pegangan Belum Dicek' : 'Belum Dicek'
                  }
                  count={visibleRegularUnchecked.length}
                  variant="default"
                  open={isSectionOpen('daftar_belum', true)}
                  onToggle={() => toggleSection('daftar_belum', true)}
                >
                  {renderSectionEntries(visibleRegularUnchecked)}
                </CollapsibleSection>
              )
            )}

            {visibleCheckedToday.length > 0 && (
              <CollapsibleSection
                title="Sudah Dicek Hari Ini"
                badge={<span className="badge badge-pas">Selesai</span>}
                count={visibleCheckedToday.length}
                variant="done"
                open={isSectionOpen('sudah_dicek', false)}
                onToggle={() => toggleSection('sudah_dicek', false)}
              >
                {renderSectionEntries(visibleCheckedToday)}
              </CollapsibleSection>
            )}

            {visibleOutside.length > 0 && (
              <CollapsibleSection
                title={
                  !hasGroupedItems && modePegangan
                    ? 'Bukan Item Pegangan (Di Luar Jadwal)'
                    : 'Grup Lain (Di Luar Jadwal Hari Ini)'
                }
                count={visibleOutside.length}
                variant="default"
                open={isSectionOpen('di_luar', false)}
                onToggle={() => toggleSection('di_luar', false)}
              >
                {outsideByGrup.length > 1 ? (
                  <div className="stack-xs" style={{ padding: 8 }}>
                    {outsideByGrup.map(([grupKey, groupEntries]) => {
                      const secKey = `outside_${grupKey}`;
                      const label =
                        grupKey === '__NONE__'
                          ? 'Tanpa Grup'
                          : formatGrupLabel(grupKey);
                      return (
                        <CollapsibleSection
                          key={secKey}
                          title={label}
                          count={groupEntries.length}
                          open={isSectionOpen(secKey, query.length > 0)}
                          onToggle={() =>
                            toggleSection(secKey, query.length > 0)
                          }
                        >
                          {renderSectionEntries(
                            groupEntries.map((e) => ({ ...e, isOutside: true }))
                          )}
                        </CollapsibleSection>
                      );
                    })}
                  </div>
                ) : (
                  renderSectionEntries(
                    visibleOutside.map((e) => ({ ...e, isOutside: true }))
                  )
                )}
              </CollapsibleSection>
            )}

            {totalVisibleAny === 0 && (
              <div className="card empty-state">
                <p className="empty-title">
                  {query.length > 0
                    ? 'Barang tidak ditemukan'
                    : hidePas
                      ? 'Semua item yang cocok sudah berstatus Pas'
                      : statusFilter !== 'semua'
                        ? 'Tidak ada barang pada filter ini'
                        : akhirPekan
                          ? 'Akhir Pekan (Libur)'
                          : 'Daftar hari ini kosong'}
                </p>
                <p className="muted-text">
                  {query.length > 0 || statusFilter !== 'semua' || hidePas
                    ? 'Coba ubah kata kunci pencarian, ganti filter, atau matikan "Sembunyikan Pas".'
                    : akhirPekan
                      ? 'Tetap bisa scan barcode atau cari barang di kolom pencarian atas.'
                      : 'Semua barang sudah selesai dicek.'}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal Mode Cek Cepat */}
      {quickCheckOpen && (
        <QuickCheckModal
          queue={quickCheckQueue}
          initialItemId={openItemId}
          allItems={items}
          onSave={handleSaveCheck}
          onLinkBarcode={onLinkBarcode}
          onClose={() => setQuickCheckOpen(false)}
        />
      )}
    </div>
  );
}
