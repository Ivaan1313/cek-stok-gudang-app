import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDateID,
  formatGrupLabel,
  formatTodayLongID,
  getTodayDateStr,
} from '../lib/format';
import {
  DEFAULT_JUMLAH_GRUP,
  GRUP_RBT,
  MAX_JUMLAH_GRUP,
  MIN_JUMLAH_GRUP,
  bagiGrup,
  daftarGrup,
  grupHariKerjaBerikutnya,
  hitungGrupHariIni,
  isAkhirPekan,
  isRbtGrup,
  isSenin,
  normalizeGrupCode,
  normalizeJumlahGrup,
  parseGrupNomor,
} from '../lib/grup';
import {
  analisisTandaiKode,
  getItemCekScope,
  getPeganganItems,
  isModePegangan,
  parseDaftarKode,
} from '../lib/pegangan';
import {
  buildImportTemplateCsv,
  parseAndValidateCsvImport,
} from '../lib/importCsv';
import { triggerFileDownload } from '../lib/laporanDownload';
import LaporanSection from './LaporanSection';

const PREVIEW_LIMIT = 15;
const MISSING_CODES_LIMIT = 15;
const JUMLAH_GRUP_CHOICES = Array.from(
  { length: MAX_JUMLAH_GRUP - MIN_JUMLAH_GRUP + 1 },
  (_, idx) => MIN_JUMLAH_GRUP + idx
);

export default function PengaturanTab({
  items = [],
  checks = [],
  turunBarang = [],
  today,
  settings,
  focusSection = null,
  lowStockThreshold = 2,
  onUpdateLowStockThreshold,
  isOnline = true,
  offlineQueue = [],
  syncingOffline = false,
  onSyncOfflineQueue,
  onImportMontok,
  onSaveSettings,
  onBagiGrup,
  onBulkSetPegangan,
}) {
  const effectiveToday = today || getTodayDateStr();
  const safeJumlahGrupSetting = normalizeJumlahGrup(
    settings?.jumlah_grup ?? DEFAULT_JUMLAH_GRUP
  );
  const safeAnchorGrupSetting = Math.min(
    safeJumlahGrupSetting,
    Math.max(1, parseGrupNomor(settings?.anchor_grup, 1))
  );
  const safeAnchorDateSetting = settings?.anchor_date || null;

  const importSectionRef = useRef(null);
  const grupSectionRef = useRef(null);
  const peganganSectionRef = useRef(null);
  const laporanSectionRef = useRef(null);

  useEffect(() => {
    const refMap = {
      import: importSectionRef,
      grup: grupSectionRef,
      pegangan: peganganSectionRef,
      laporan: laporanSectionRef,
    };
    const target = focusSection ? refMap[focusSection]?.current : null;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [focusSection]);

  // === IMPORT MODE ('montok' | 'csv') ===
  const [importMode, setImportMode] = useState('csv');

  // Import MONTOK PDF state
  const pdfInputRef = useRef(null);
  const [parsingPdf, setParsingPdf] = useState(false);
  const [importingMontok, setImportingMontok] = useState(false);
  const [montokError, setMontokError] = useState('');
  const [montokResult, setMontokResult] = useState(null);
  const [montokPreview, setMontokPreview] = useState(null);
  const [includeNewItems, setIncludeNewItems] = useState(false);
  const [showAllPreview, setShowAllPreview] = useState(false);

  // Import CSV with row-by-row validation & error display
  const csvInputRef = useRef(null);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvValidation, setCsvValidation] = useState(null);
  const [csvIncludeNew, setCsvIncludeNew] = useState(true);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvImportResult, setCsvImportResult] = useState(null);
  const [csvError, setCsvError] = useState('');

  // === GRUP CEK BERGILIR ===
  const [selectedJumlahGrup, setSelectedJumlahGrup] = useState(
    safeJumlahGrupSetting
  );
  const [grupPreview, setGrupPreview] = useState(null);
  const [savingBagiGrup, setSavingBagiGrup] = useState(false);
  const [bagiGrupError, setBagiGrupError] = useState('');
  const [bagiGrupResult, setBagiGrupResult] = useState(null);

  const [anchorDateInput, setAnchorDateInput] = useState(
    safeAnchorDateSetting || effectiveToday
  );
  const [anchorGrupInput, setAnchorGrupInput] = useState(
    String(safeAnchorGrupSetting)
  );
  const [savingRotation, setSavingRotation] = useState(false);
  const [rotationError, setRotationError] = useState('');
  const [rotationSuccess, setRotationSuccess] = useState('');

  useEffect(() => {
    setSelectedJumlahGrup(safeJumlahGrupSetting);
  }, [safeJumlahGrupSetting]);

  useEffect(() => {
    setAnchorDateInput(safeAnchorDateSetting || effectiveToday);
    setAnchorGrupInput(String(safeAnchorGrupSetting));
  }, [safeAnchorDateSetting, safeAnchorGrupSetting, effectiveToday]);

  // === ITEM PEGANGAN ===
  const [bulkKodeText, setBulkKodeText] = useState('');
  const [bulkPreviewCodes, setBulkPreviewCodes] = useState(null);
  const [showAllMissingCodes, setShowAllMissingCodes] = useState(false);
  const [savingBulkPegangan, setSavingBulkPegangan] = useState(false);
  const [bulkPeganganError, setBulkPeganganError] = useState('');
  const [bulkPeganganResult, setBulkPeganganResult] = useState(null);

  // === AMBANG STOK RENDAH ===
  const [thresholdInput, setThresholdInput] = useState(String(lowStockThreshold));
  const [thresholdSavedMsg, setThresholdSavedMsg] = useState('');

  // === STATUS SERVER NODE.JS (/api/health) ===
  const [serverHealth, setServerHealth] = useState({ status: 'checking', data: null });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data && data.ok) {
          setServerHealth({ status: 'active', data });
        } else {
          setServerHealth({ status: 'static', data: null });
        }
      })
      .catch(() => {
        if (!cancelled) setServerHealth({ status: 'static', data: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const peganganItems = useMemo(() => getPeganganItems(items), [items]);
  const modePegangan = useMemo(() => isModePegangan(items), [items]);
  const cekScopeItems = useMemo(() => getItemCekScope(items), [items]);
  const rbtScopeCount = useMemo(
    () => cekScopeItems.filter((it) => isRbtGrup(it.grup)).length,
    [cekScopeItems]
  );
  const nonRbtScopeCount = cekScopeItems.length - rbtScopeCount;

  const bulkAnalysis = useMemo(() => {
    if (!bulkPreviewCodes) return null;
    return analisisTandaiKode(items, bulkPreviewCodes);
  }, [items, bulkPreviewCodes]);

  const grupDistribution = useMemo(() => {
    const counts = new Map();
    for (const g of daftarGrup(safeJumlahGrupSetting)) {
      counts.set(g, 0);
    }
    let rbtCount = 0;
    let unassignedCount = 0;

    for (const item of cekScopeItems) {
      const gCode = normalizeGrupCode(item.grup);
      if (gCode === GRUP_RBT) rbtCount += 1;
      else if (gCode) counts.set(gCode, (counts.get(gCode) || 0) + 1);
      else unassignedCount += 1;
    }

    const entries = Array.from(counts.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'id', { numeric: true })
    );
    return { entries, rbtCount, unassignedCount };
  }, [cekScopeItems, safeJumlahGrupSetting]);

  const todayIsWeekend = isAkhirPekan(effectiveToday);
  const todayIsMonday = !todayIsWeekend && isSenin(effectiveToday);
  const todayGrupCurrent = useMemo(
    () =>
      hitungGrupHariIni(
        effectiveToday,
        safeAnchorDateSetting,
        safeAnchorGrupSetting,
        safeJumlahGrupSetting
      ),
    [
      effectiveToday,
      safeAnchorDateSetting,
      safeAnchorGrupSetting,
      safeJumlahGrupSetting,
    ]
  );
  const nextWorkdayCurrent = useMemo(
    () =>
      grupHariKerjaBerikutnya(
        effectiveToday,
        safeAnchorDateSetting,
        safeAnchorGrupSetting,
        safeJumlahGrupSetting
      ),
    [
      effectiveToday,
      safeAnchorDateSetting,
      safeAnchorGrupSetting,
      safeJumlahGrupSetting,
    ]
  );

  const grupPreviewSummary = useMemo(() => {
    if (!grupPreview) return null;
    const grouped = new Map();
    for (const g of daftarGrup(grupPreview.jumlahGrup)) {
      grouped.set(g, []);
    }
    for (const entry of grupPreview.assignments) {
      const list = grouped.get(entry.grup);
      if (list) list.push(entry.item);
    }
    return Array.from(grouped.entries()).map(([grup, list]) => ({
      grup,
      count: list.length,
      samples: list.slice(0, 4),
    }));
  }, [grupPreview]);

  // === MONTOK PDF HANDLERS ===
  const previewAnalysis = useMemo(() => {
    if (!montokPreview) return null;
    const existingByCode = new Map();
    for (const item of items) {
      if (!item.code) continue;
      const list = existingByCode.get(item.code);
      if (list) list.push(item);
      else existingByCode.set(item.code, [item]);
    }

    const rows = [];
    const matchedRows = [];
    const newRows = [];
    let negativeCount = 0;

    for (const parsed of montokPreview.items) {
      const existingMatches = existingByCode.get(parsed.code) || [];
      const isMatched = existingMatches.length > 0;
      const safePkg = Math.max(0, parsed.onhandPkg);
      const safeFrc = Math.max(0, parsed.onhandFrc);
      const rawAvailPkg = parsed.availPkg ?? 0;
      const rawAvailFrc = parsed.availFrc ?? 0;
      const safeAvailPkg = Math.max(0, rawAvailPkg);
      const safeAvailFrc = Math.max(0, rawAvailFrc);
      const negativeOnHand =
        parsed.negativePkg || parsed.onhandPkg < 0 || parsed.onhandFrc < 0;
      const negativeAvail = rawAvailPkg < 0 || rawAvailFrc < 0;

      if (negativeOnHand || negativeAvail) negativeCount += 1;

      const row = {
        ...parsed,
        availPkg: rawAvailPkg,
        availFrc: rawAvailFrc,
        isMatched,
        existingMatches,
        safePkg,
        safeFrc,
        safeAvailPkg,
        safeAvailFrc,
        negativeOnHand,
        negativeAvail,
      };
      rows.push(row);
      if (isMatched) matchedRows.push(row);
      else newRows.push(row);
    }

    return {
      rows,
      matchedRows,
      newRows,
      totalCount: rows.length,
      matchedCount: matchedRows.length,
      newCount: newRows.length,
      negativeCount,
    };
  }, [montokPreview, items]);

  async function handlePdfFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMontokError('');
    setMontokResult(null);

    const lowerName = (file.name || '').toLowerCase();
    if (file.type !== 'application/pdf' && !lowerName.endsWith('.pdf')) {
      setMontokPreview(null);
      setMontokError('File bukan PDF. Pilih laporan MONTOK berformat .pdf.');
      return;
    }

    setParsingPdf(true);
    try {
      const { parseMontokPdfFile } = await import('../lib/montokPdf');
      const { items: parsedItems } = await parseMontokPdfFile(file);
      if (!parsedItems || parsedItems.length === 0) {
        setMontokPreview(null);
        setMontokError(
          'Tidak ada item MONTOK yang terbaca. Pastikan file adalah laporan MONITORING STOCK.'
        );
        return;
      }
      setMontokPreview({ fileName: file.name, items: parsedItems });
      setIncludeNewItems(false);
      setShowAllPreview(false);
    } catch (err) {
      setMontokPreview(null);
      setMontokError(
        `Gagal membaca PDF (${err?.message || 'file rusak atau terkunci'}).`
      );
    } finally {
      setParsingPdf(false);
    }
  }

  async function handleConfirmMontokImport() {
    if (!previewAnalysis || !onImportMontok || importingMontok) return;
    const updates = [];
    for (const row of previewAnalysis.matchedRows) {
      for (const existing of row.existingMatches) {
        updates.push({
          id: existing.id,
          code: row.code,
          name: existing.name,
          sys_pkg: row.safePkg,
          sys_frc: row.safeFrc,
          avail_pkg: row.safeAvailPkg,
          avail_frc: row.safeAvailFrc,
        });
      }
    }
    const inserts = includeNewItems
      ? previewAnalysis.newRows.map((row) => ({
          code: row.code,
          name: row.name,
          sys_pkg: row.safePkg,
          sys_frc: row.safeFrc,
          avail_pkg: row.safeAvailPkg,
          avail_frc: row.safeAvailFrc,
        }))
      : [];

    if (updates.length === 0 && inserts.length === 0) {
      setMontokError(
        'Belum ada item yang akan disimpan. Centang "Tambahkan item baru juga" bila ingin memasukkan item baru.'
      );
      return;
    }

    setMontokError('');
    setMontokResult(null);
    setImportingMontok(true);
    try {
      const res = await onImportMontok({ updates, inserts });
      setMontokResult(res);
      if (res.updatedCount > 0 || res.insertedCount > 0) {
        setMontokPreview(null);
      }
    } catch (err) {
      setMontokError(`Gagal import MONTOK: ${err?.message || 'terjadi kesalahan'}`);
    } finally {
      setImportingMontok(false);
    }
  }

  // === CSV VALIDATED IMPORT HANDLERS ===
  async function handleCsvFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCsvError('');
    setCsvImportResult(null);
    setCsvFileName(file.name);

    try {
      const text = await file.text();
      const parsed = parseAndValidateCsvImport(text, items);
      if (parsed.error) {
        setCsvValidation(null);
        setCsvError(parsed.error);
        return;
      }
      setCsvValidation(parsed);
      setCsvIncludeNew(true);
    } catch (err) {
      setCsvValidation(null);
      setCsvError(`Gagal membaca file CSV: ${err?.message || 'terjadi kesalahan'}`);
    }
  }

  function handleDownloadTemplate() {
    const csv = buildImportTemplateCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    triggerFileDownload(blob, 'template-import-stok-gudang.csv');
  }

  async function handleConfirmCsvImport() {
    if (!csvValidation || !onImportMontok || importingCsv) return;

    const updates = [];
    for (const row of csvValidation.matchedRows) {
      for (const existing of row.existingMatches) {
        updates.push({
          id: existing.id,
          code: row.code,
          name: existing.name,
          grup: row.grup || undefined,
          sys_pkg: row.sys_pkg,
          sys_frc: row.sys_frc,
          avail_pkg: row.avail_pkg,
          avail_frc: row.avail_frc,
        });
      }
    }

    const inserts = csvIncludeNew
      ? csvValidation.newRows.map((row) => ({
          code: row.code,
          name: row.name,
          grup: row.grup,
          sys_pkg: row.sys_pkg,
          sys_frc: row.sys_frc,
          avail_pkg: row.avail_pkg,
          avail_frc: row.avail_frc,
        }))
      : [];

    if (updates.length === 0 && inserts.length === 0) {
      setCsvError('Tidak ada baris valid yang dipilih untuk disimpan.');
      return;
    }

    setCsvError('');
    setCsvImportResult(null);
    setImportingCsv(true);
    try {
      const res = await onImportMontok({ updates, inserts });
      setCsvImportResult(res);
      if (res.updatedCount > 0 || res.insertedCount > 0) {
        setCsvValidation(null);
        setCsvFileName('');
      }
    } catch (err) {
      setCsvError(`Gagal menyimpan import CSV: ${err?.message || 'terjadi kesalahan'}`);
    } finally {
      setImportingCsv(false);
    }
  }

  // === GRUP & ROTASI HANDLERS ===
  function handlePreviewBagiGrup() {
    if (nonRbtScopeCount === 0 || savingBagiGrup) return;
    setBagiGrupError('');
    setBagiGrupResult(null);
    const assignments = bagiGrup(cekScopeItems, selectedJumlahGrup);
    setGrupPreview({
      jumlahGrup: selectedJumlahGrup,
      assignments,
      rbtExcludedCount: rbtScopeCount,
    });
  }

  async function handleConfirmBagiGrup() {
    if (!grupPreview || !onBagiGrup || savingBagiGrup) return;
    setBagiGrupError('');
    setBagiGrupResult(null);
    setSavingBagiGrup(true);
    try {
      const res = await onBagiGrup(
        grupPreview.assignments,
        grupPreview.jumlahGrup
      );
      setBagiGrupResult({
        ...res,
        jumlahGrup: grupPreview.jumlahGrup,
        anchorDate: effectiveToday,
      });
      if (res.updatedCount > 0 || res.failedCount === 0) {
        setGrupPreview(null);
      }
    } catch (err) {
      setBagiGrupError(
        `Gagal menyimpan pembagian grup: ${err?.message || 'terjadi kesalahan'}`
      );
    } finally {
      setSavingBagiGrup(false);
    }
  }

  async function handleSaveRotationSubmit(e) {
    e.preventDefault();
    if (!onSaveSettings || savingRotation) return;
    setRotationError('');
    setRotationSuccess('');

    if (!anchorDateInput) {
      setRotationError('Pilih tanggal patokan (anchor) dulu.');
      return;
    }
    const parsedAnchorGrup = parseGrupNomor(anchorGrupInput, 1);
    setSavingRotation(true);
    const res = await onSaveSettings({
      anchor_date: anchorDateInput,
      anchor_grup: parsedAnchorGrup,
    });
    setSavingRotation(false);

    if (res?.error) {
      setRotationError(res.error);
      return;
    }

    const updatedTodayGrup = hitungGrupHariIni(
      effectiveToday,
      anchorDateInput,
      parsedAnchorGrup,
      safeJumlahGrupSetting
    );
    setRotationSuccess(
      updatedTodayGrup
        ? `Jadwal rotasi tersimpan. Jadwal hari ini: ${formatGrupLabel(updatedTodayGrup)}.`
        : 'Jadwal rotasi tersimpan.'
    );
  }

  // === PEGANGAN MASSAL HANDLERS ===
  function handlePreviewBulkPegangan() {
    if (savingBulkPegangan) return;
    setBulkPeganganError('');
    setBulkPeganganResult(null);
    const parsedCodes = parseDaftarKode(bulkKodeText);
    if (parsedCodes.length === 0) {
      setBulkPreviewCodes(null);
      setBulkPeganganError('Masukkan minimal satu kode barang.');
      return;
    }
    setBulkPreviewCodes(parsedCodes);
    setShowAllMissingCodes(false);
  }

  async function handleConfirmBulkPegangan() {
    if (!bulkAnalysis || !onBulkSetPegangan || savingBulkPegangan) return;
    const idsToMark = bulkAnalysis.toMarkItems.map((it) => it.id);
    if (idsToMark.length === 0) return;

    setBulkPeganganError('');
    setBulkPeganganResult(null);
    setSavingBulkPegangan(true);
    try {
      const res = await onBulkSetPegangan(idsToMark, true);
      setBulkPeganganResult({
        ...res,
        alreadyPeganganCount: bulkAnalysis.alreadyPeganganItems.length,
        missingCount: bulkAnalysis.missingCodes.length,
      });
      if (res.failedCount === 0) {
        setBulkPreviewCodes(null);
        setBulkKodeText('');
      }
    } catch (err) {
      setBulkPeganganError(
        `Gagal menandai item pegangan: ${err?.message || 'terjadi kesalahan'}`
      );
    } finally {
      setSavingBulkPegangan(false);
    }
  }

  function handleSaveThreshold(e) {
    e.preventDefault();
    const num = Math.max(0, Math.min(9999, Math.trunc(Number(thresholdInput) || 0)));
    if (onUpdateLowStockThreshold) {
      const saved = onUpdateLowStockThreshold(num);
      setThresholdInput(String(saved));
      setThresholdSavedMsg(
        `Ambang peringatan stok rendah disimpan: <= ${saved} PKG.`
      );
    }
  }

  const visiblePreviewRows = previewAnalysis
    ? showAllPreview
      ? previewAnalysis.rows
      : previewAnalysis.rows.slice(0, PREVIEW_LIMIT)
    : [];

  const visibleMissingCodes = bulkAnalysis
    ? showAllMissingCodes
      ? bulkAnalysis.missingCodes
      : bulkAnalysis.missingCodes.slice(0, MISSING_CODES_LIMIT)
    : [];

  return (
    <div className="tab-view">
      {/* Quick jump pills */}
      <div className="settings-nav-pills">
        <button
          type="button"
          className="quick-chip"
          onClick={() =>
            importSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
          }
        >
          Import Data (CSV / PDF)
        </button>
        <button
          type="button"
          className="quick-chip"
          onClick={() =>
            laporanSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
          }
        >
          Export Laporan PDF/CSV
        </button>
        <button
          type="button"
          className="quick-chip"
          onClick={() =>
            grupSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
          }
        >
          Grup Cek Bergilir
        </button>
        <button
          type="button"
          className="quick-chip"
          onClick={() =>
            peganganSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
          }
        >
          Item Pegangan
        </button>
      </div>

      <div className="settings-grid">
        {/* 1. IMPORT DATA (CSV DENGAN VALIDASI + MONTOK PDF) */}
        <section
          ref={importSectionRef}
          className="card stack-md settings-grid-full"
        >
          <div className="section-head">
            <div>
              <h2 className="section-title">Import Data Barang</h2>
              <p className="muted-text small-note">
                Pratinjau dan validasi setiap baris sebelum data disimpan ke
                server.
              </p>
            </div>
          </div>

          <div
            className="segmented"
            role="tablist"
            aria-label="Pilih format import"
            style={{ '--segment-count': 2 }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={importMode === 'csv'}
              className={`segmented-btn ${importMode === 'csv' ? 'active' : ''}`}
              onClick={() => setImportMode('csv')}
            >
              Import CSV / Excel (Validasi Baris)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={importMode === 'montok'}
              className={`segmented-btn ${importMode === 'montok' ? 'active' : ''}`}
              onClick={() => setImportMode('montok')}
            >
              Import PDF MONTOK
            </button>
          </div>

          {importMode === 'csv' ? (
            <div className="stack-md">
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="sr-only-input"
                onChange={handleCsvFileChange}
                disabled={importingCsv}
                aria-label="Pilih file CSV data barang"
              />

              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => csvInputRef.current?.click()}
                  disabled={importingCsv}
                >
                  {csvValidation ? 'Pilih File CSV Lain' : 'Pilih File CSV / Excel'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleDownloadTemplate}
                >
                  Unduh Template CSV
                </button>
              </div>

              <p className="muted-text small-note">
                Format kolom: <code>Kode;Nama Barang;Grup;Stok PKG;Stok FRC;Available PKG;Available FRC</code>
                . Pemisah koma, titik koma, atau tab dikenali otomatis.
              </p>

              {csvError && (
                <div className="alert alert-error" role="alert">
                  {csvError}
                </div>
              )}

              {csvImportResult && (
                <div
                  className={`alert ${
                    csvImportResult.errors?.length > 0
                      ? 'alert-warn'
                      : 'alert-success'
                  }`}
                  role="status"
                >
                  <strong>Import CSV selesai:</strong> Update{' '}
                  <strong>{csvImportResult.updatedCount}</strong> barang · Tambah
                  baru <strong>{csvImportResult.insertedCount}</strong> barang.
                </div>
              )}

              {csvValidation && (
                <div className="inline-panel stack-md">
                  <p className="inline-panel-title">
                    Pratinjau &amp; Validasi: {csvFileName}
                  </p>

                  <div className="montok-stats-grid num">
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Total Baris</span>
                      <strong className="montok-stat-val">
                        {csvValidation.totalDataRows}
                      </strong>
                    </div>
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Valid (Update)</span>
                      <strong className="montok-stat-val laporan-stat-ok">
                        {csvValidation.matchedRows.length}
                      </strong>
                    </div>
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Valid (Baru)</span>
                      <strong className="montok-stat-val">
                        {csvValidation.newRows.length}
                      </strong>
                    </div>
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Baris Error</span>
                      <strong
                        className={`montok-stat-val ${
                          csvValidation.errorRows.length > 0
                            ? 'laporan-stat-minus'
                            : 'laporan-stat-ok'
                        }`}
                      >
                        {csvValidation.errorRows.length}
                      </strong>
                    </div>
                  </div>

                  {/* Tampilkan baris yang error secara jelas */}
                  {csvValidation.errorRows.length > 0 && (
                    <div className="stack-xs">
                      <div className="alert alert-error">
                        Ditemukan{' '}
                        <strong>{csvValidation.errorRows.length} baris error</strong>.
                        Baris error tidak akan disimpan (perbaiki file atau
                        lanjutkan simpan baris yang valid saja).
                      </div>
                      <div className="csv-error-list">
                        {csvValidation.errorRows.map((errRow) => (
                          <div key={errRow.rowNumber} className="csv-error-row">
                            <div className="csv-error-row-head">
                              <span>Baris #{errRow.rowNumber}</span>
                              <span>{errRow.errors.join(' · ')}</span>
                            </div>
                            <div className="csv-error-row-raw">
                              {errRow.rawLine}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Pratinjau baris valid */}
                  {csvValidation.validRows.length > 0 && (
                    <div className="stack-xs">
                      <span className="grup-sublabel">
                        Pratinjau Baris Valid ({csvValidation.validRows.length})
                      </span>
                      <div className="montok-preview-list">
                        {csvValidation.validRows.slice(0, 12).map((row) => (
                          <div
                            key={`${row.rowNumber}-${row.name}`}
                            className="montok-preview-row"
                          >
                            <div className="montok-preview-head">
                              <div className="montok-preview-ident">
                                <span className="muted-text small-note num">
                                  #{row.rowNumber}
                                </span>
                                {row.code && (
                                  <span className="code-pill">{row.code}</span>
                                )}
                                <span className="montok-preview-name">
                                  {row.name}
                                </span>
                              </div>
                              <span
                                className={`badge badge-compact ${
                                  row.isMatched ? 'badge-pas' : 'badge-primary'
                                }`}
                              >
                                {row.isMatched ? 'Update' : 'Baru'}
                              </span>
                            </div>
                            <div className="montok-preview-stocks num">
                              Komputer:{' '}
                              <strong>
                                {row.sys_pkg} PKG · {row.sys_frc} FRC
                              </strong>
                              {' · '}Available:{' '}
                              <strong>
                                {row.avail_pkg} PKG · {row.avail_frc} FRC
                              </strong>
                              {row.grup ? ` · ${formatGrupLabel(row.grup)}` : ''}
                            </div>
                          </div>
                        ))}
                      </div>

                      {csvValidation.newRows.length > 0 && (
                        <label
                          className="checkbox-row"
                          htmlFor="csv-include-new"
                        >
                          <input
                            id="csv-include-new"
                            type="checkbox"
                            checked={csvIncludeNew}
                            onChange={(e) => setCsvIncludeNew(e.target.checked)}
                            disabled={importingCsv}
                          />
                          <span>
                            Tambahkan juga {csvValidation.newRows.length} barang
                            baru
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setCsvValidation(null);
                        setCsvFileName('');
                        setCsvError('');
                      }}
                      disabled={importingCsv}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleConfirmCsvImport}
                      disabled={
                        importingCsv ||
                        (csvValidation.matchedRows.length === 0 &&
                          (!csvIncludeNew || csvValidation.newRows.length === 0))
                      }
                    >
                      {importingCsv
                        ? 'Menyimpan Data…'
                        : `Simpan ${
                            csvValidation.matchedRows.length +
                            (csvIncludeNew ? csvValidation.newRows.length : 0)
                          } Baris Valid`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="stack-md">
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only-input"
                onChange={handlePdfFileChange}
                disabled={parsingPdf || importingMontok}
                aria-label="Pilih file PDF MONTOK"
              />

              <button
                type="button"
                className={`btn btn-block ${
                  previewAnalysis ? 'btn-secondary' : 'btn-primary'
                }`}
                onClick={() => pdfInputRef.current?.click()}
                disabled={parsingPdf || importingMontok}
              >
                {parsingPdf
                  ? 'Membaca PDF MONTOK…'
                  : previewAnalysis
                    ? 'Pilih File PDF MONTOK Lain'
                    : 'Pilih File PDF MONTOK'}
              </button>

              {montokError && (
                <div className="alert alert-error" role="alert">
                  {montokError}
                </div>
              )}

              {montokResult && (
                <div className="alert alert-success" role="status">
                  <strong>Import MONTOK selesai:</strong> Update{' '}
                  <strong>{montokResult.updatedCount}</strong> barang · Tambah
                  baru <strong>{montokResult.insertedCount}</strong> barang.
                </div>
              )}

              {previewAnalysis && (
                <div className="inline-panel stack-md">
                  <p className="inline-panel-title">
                    Pratinjau PDF: {montokPreview.fileName}
                  </p>

                  <div className="montok-stats-grid num">
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Terbaca</span>
                      <strong className="montok-stat-val">
                        {previewAnalysis.totalCount}
                      </strong>
                    </div>
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Kode Cocok</span>
                      <strong className="montok-stat-val laporan-stat-ok">
                        {previewAnalysis.matchedCount}
                      </strong>
                    </div>
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Barang Baru</span>
                      <strong className="montok-stat-val">
                        {previewAnalysis.newCount}
                      </strong>
                    </div>
                    <div className="montok-stat-box">
                      <span className="montok-stat-label">Negatif (jadi 0)</span>
                      <strong className="montok-stat-val laporan-stat-minus">
                        {previewAnalysis.negativeCount}
                      </strong>
                    </div>
                  </div>

                  {previewAnalysis.negativeCount > 0 && (
                    <div className="alert alert-warn" role="note">
                      Ada <strong>{previewAnalysis.negativeCount}</strong> angka
                      negatif di PDF, otomatis diubah menjadi <strong>0</strong>{' '}
                      saat disimpan.
                    </div>
                  )}

                  <div className="montok-preview-list">
                    {visiblePreviewRows.map((row) => (
                      <div key={row.code} className="montok-preview-row">
                        <div className="montok-preview-head">
                          <div className="montok-preview-ident">
                            <span className="code-pill">{row.code}</span>
                            <span className="montok-preview-name">
                              {row.name}
                            </span>
                          </div>
                          <span
                            className={`badge badge-compact ${
                              row.isMatched ? 'badge-pas' : 'badge-primary'
                            }`}
                          >
                            {row.isMatched ? 'Cocok' : 'Baru'}
                          </span>
                        </div>
                        <div className="montok-preview-stocks num">
                          Komputer:{' '}
                          <strong>
                            {row.onhandPkg} PKG · {row.onhandFrc} FRC
                          </strong>
                          {' · '}Available:{' '}
                          <strong>
                            {row.availPkg} PKG · {row.availFrc} FRC
                          </strong>
                        </div>
                      </div>
                    ))}
                  </div>

                  {previewAnalysis.rows.length > PREVIEW_LIMIT && (
                    <button
                      type="button"
                      className="btn-text-link"
                      onClick={() => setShowAllPreview((v) => !v)}
                    >
                      {showAllPreview
                        ? 'Ringkas daftar'
                        : `Lihat semua (${previewAnalysis.totalCount} barang)`}
                    </button>
                  )}

                  <label className="checkbox-row" htmlFor="montok-include-new">
                    <input
                      id="montok-include-new"
                      type="checkbox"
                      checked={includeNewItems}
                      onChange={(e) => setIncludeNewItems(e.target.checked)}
                      disabled={importingMontok || previewAnalysis.newCount === 0}
                    />
                    <span>
                      Tambahkan barang baru juga ({previewAnalysis.newCount})
                    </span>
                  </label>

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setMontokPreview(null)}
                      disabled={importingMontok}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleConfirmMontokImport}
                      disabled={importingMontok}
                    >
                      {importingMontok ? 'Menyimpan…' : 'Simpan Update Stok'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2. EXPORT LAPORAN PDF & CSV (PER TANGGAL & PER GRUP) */}
        <section ref={laporanSectionRef} className="settings-grid-full">
          <LaporanSection
            checks={checks}
            items={items}
            turunBarang={turunBarang}
            today={effectiveToday}
            open
            alwaysOpen
          />
        </section>

        {/* 3. GRUP CEK BERGILIR */}
        <section ref={grupSectionRef} className="card stack-md">
          <div>
            <h2 className="section-title">Grup Cek Bergilir</h2>
            <p className="muted-text small-note">
              Bagi barang ke 2–7 grup agar cek fisik bergilir otomatis setiap
              hari kerja (Senin–Jumat).
            </p>
          </div>

          <div className="grup-status-box">
            <div className="grup-status-label">
              {formatTodayLongID(effectiveToday)}
            </div>
            {todayIsWeekend ? (
              <div className="grup-status-value">
                Akhir Pekan (Libur)
                {nextWorkdayCurrent && (
                  <span className="grup-status-sub">
                    · Lanjut {formatDateID(nextWorkdayCurrent.tanggal)}:{' '}
                    <strong>{formatGrupLabel(nextWorkdayCurrent.grup)}</strong>
                  </span>
                )}
              </div>
            ) : (
              <div className="grup-status-value">
                <span className="grup-pill grup-pill-lg">
                  {formatGrupLabel(todayGrupCurrent || 'G1')}
                </span>
                {todayIsMonday && rbtScopeCount > 0 && (
                  <span className="grup-pill grup-pill-rbt">
                    + Grup RBT (Senin)
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="stack-xs">
            <span className="grup-sublabel">
              Distribusi Saat Ini ({cekScopeItems.length} barang cakupan)
            </span>
            <div className="grup-summary-chips">
              {grupDistribution.entries.map(([grupLabel, count]) => (
                <div key={grupLabel} className="grup-summary-chip">
                  <span className="grup-pill">{formatGrupLabel(grupLabel)}</span>
                  <strong className="num">{count}</strong>
                </div>
              ))}
              <div className="grup-summary-chip">
                <span className="grup-pill grup-pill-rbt">RBT (Senin)</span>
                <strong className="num">{grupDistribution.rbtCount}</strong>
              </div>
              <div className="grup-summary-chip">
                <span>Tanpa Grup</span>
                <strong className="num">
                  {grupDistribution.unassignedCount}
                </strong>
              </div>
            </div>
          </div>

          <div className="stack-xs">
            <span className="grup-sublabel">Jumlah Grup (2 sampai 7)</span>
            <div className="grup-count-selector">
              {JUMLAH_GRUP_CHOICES.map((num) => (
                <button
                  key={num}
                  type="button"
                  className={`grup-count-btn num ${
                    selectedJumlahGrup === num ? 'active' : ''
                  }`}
                  onClick={() => {
                    setSelectedJumlahGrup(num);
                    setGrupPreview(null);
                  }}
                  disabled={savingBagiGrup}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={handlePreviewBagiGrup}
            disabled={nonRbtScopeCount === 0 || savingBagiGrup}
          >
            {nonRbtScopeCount === 0
              ? 'Belum Ada Barang Non-RBT'
              : `Pratinjau Bagi Otomatis (${selectedJumlahGrup} Grup)`}
          </button>

          {bagiGrupError && (
            <div className="alert alert-error" role="alert">
              {bagiGrupError}
            </div>
          )}

          {bagiGrupResult && (
            <div className="alert alert-success" role="status">
              Pembagian tersimpan: <strong>{bagiGrupResult.updatedCount}</strong>{' '}
              barang dibagi ke <strong>{bagiGrupResult.jumlahGrup} grup</strong>.
            </div>
          )}

          {grupPreview && grupPreviewSummary && (
            <div className="inline-panel stack-sm">
              <p className="inline-panel-title">
                Pratinjau ({grupPreview.jumlahGrup} Grup ·{' '}
                {grupPreview.assignments.length} Barang)
              </p>
              <div className="grup-preview-list">
                {grupPreviewSummary.map((group) => (
                  <div key={group.grup} className="grup-preview-card">
                    <div className="grup-preview-head">
                      <span className="grup-pill">
                        {formatGrupLabel(group.grup)}
                      </span>
                      <strong className="num">{group.count} item</strong>
                    </div>
                    <ul className="grup-preview-samples">
                      {group.samples.map((s) => (
                        <li key={s.id}>{s.name}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setGrupPreview(null)}
                  disabled={savingBagiGrup}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmBagiGrup}
                  disabled={savingBagiGrup}
                >
                  {savingBagiGrup ? 'Menyimpan…' : 'Simpan Pembagian'}
                </button>
              </div>
            </div>
          )}

          <hr className="grup-divider" />

          <form
            onSubmit={handleSaveRotationSubmit}
            className="stack-sm"
            noValidate
          >
            <h3 className="grup-section-subtitle">
              Geser Jadwal Patokan (Anchor)
            </h3>
            {rotationError && (
              <div className="alert alert-error">{rotationError}</div>
            )}
            {rotationSuccess && (
              <div className="alert alert-success">{rotationSuccess}</div>
            )}
            <div className="grid-2">
              <div className="field">
                <label htmlFor="anchor-date-input">Tanggal Patokan</label>
                <input
                  id="anchor-date-input"
                  type="date"
                  value={anchorDateInput}
                  onChange={(e) => setAnchorDateInput(e.target.value)}
                  disabled={savingRotation}
                />
              </div>
              <div className="field">
                <label htmlFor="anchor-grup-select">Grup pada Tanggal Itu</label>
                <select
                  id="anchor-grup-select"
                  value={anchorGrupInput}
                  onChange={(e) => setAnchorGrupInput(e.target.value)}
                  disabled={savingRotation}
                >
                  {daftarGrup(safeJumlahGrupSetting).map((gLabel, idx) => (
                    <option key={gLabel} value={String(idx + 1)}>
                      {formatGrupLabel(gLabel)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="btn btn-secondary btn-block"
              disabled={savingRotation}
            >
              {savingRotation ? 'Menyimpan…' : 'Simpan Jadwal Rotasi'}
            </button>
          </form>
        </section>

        {/* 4. ITEM PEGANGAN + STOK RENDAH + OFFLINE SYNC */}
        <div className="stack-md">
          <section ref={peganganSectionRef} className="card stack-md">
            <div>
              <h2 className="section-title">Item Pegangan</h2>
              <p className="muted-text small-note">
                Status:{' '}
                <strong>
                  {modePegangan
                    ? `${peganganItems.length} dari ${items.length} barang ditandai Pegangan`
                    : `Semua ${items.length} barang aktif`}
                </strong>
                . Tandai barang tanggung jawabmu agar hanya barang itu yang masuk
                jadwal cek harian.
              </p>
            </div>

            <div className="field">
              <label htmlFor="bulk-pegangan-codes">
                Tandai Massal dari Daftar Kode Barang
              </label>
              <textarea
                id="bulk-pegangan-codes"
                rows={3}
                placeholder={'Tempel kode barang (pisah baris, koma, atau spasi):\n100201\n100202'}
                value={bulkKodeText}
                onChange={(e) => setBulkKodeText(e.target.value)}
                disabled={savingBulkPegangan}
                spellCheck={false}
              />
            </div>

            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={handlePreviewBulkPegangan}
              disabled={savingBulkPegangan || bulkKodeText.trim().length === 0}
            >
              Lihat Pratinjau Kode
            </button>

            {bulkPeganganError && (
              <div className="alert alert-error">{bulkPeganganError}</div>
            )}

            {bulkPeganganResult && (
              <div className="alert alert-success">
                Berhasil menandai{' '}
                <strong>{bulkPeganganResult.updatedCount}</strong> barang sebagai
                Item Pegangan.
              </div>
            )}

            {bulkAnalysis && (
              <div className="inline-panel stack-sm">
                <p className="inline-panel-title">Pratinjau Item Pegangan</p>
                <div className="montok-stats-grid num">
                  <div className="montok-stat-box">
                    <span className="montok-stat-label">Kode Unik</span>
                    <strong className="montok-stat-val">
                      {bulkAnalysis.codes.length}
                    </strong>
                  </div>
                  <div className="montok-stat-box">
                    <span className="montok-stat-label">Cocok</span>
                    <strong className="montok-stat-val">
                      {bulkAnalysis.matchedItems.length}
                    </strong>
                  </div>
                  <div className="montok-stat-box">
                    <span className="montok-stat-label">Sudah Pegangan</span>
                    <strong className="montok-stat-val">
                      {bulkAnalysis.alreadyPeganganItems.length}
                    </strong>
                  </div>
                  <div className="montok-stat-box pegangan-stat-highlight">
                    <span className="montok-stat-label">Akan Ditandai</span>
                    <strong className="montok-stat-val">
                      {bulkAnalysis.toMarkItems.length}
                    </strong>
                  </div>
                </div>

                {bulkAnalysis.missingCodes.length > 0 && (
                  <div className="pegangan-missing-box stack-xs">
                    <strong>
                      Tidak ditemukan ({bulkAnalysis.missingCodes.length}):
                    </strong>
                    <div className="pegangan-missing-chips">
                      {visibleMissingCodes.map((c) => (
                        <span key={c} className="code-pill">
                          {c}
                        </span>
                      ))}
                    </div>
                    {bulkAnalysis.missingCodes.length > MISSING_CODES_LIMIT && (
                      <button
                        type="button"
                        className="btn-text-link"
                        onClick={() => setShowAllMissingCodes((v) => !v)}
                      >
                        {showAllMissingCodes ? 'Ringkas' : 'Lihat semua'}
                      </button>
                    )}
                  </div>
                )}

                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setBulkPreviewCodes(null)}
                    disabled={savingBulkPegangan}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleConfirmBulkPegangan}
                    disabled={
                      savingBulkPegangan || bulkAnalysis.toMarkItems.length === 0
                    }
                  >
                    {savingBulkPegangan
                      ? 'Menandai…'
                      : `Tandai ${bulkAnalysis.toMarkItems.length} Barang`}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Ambang Stok Rendah */}
          <section className="card stack-sm">
            <div>
              <h2 className="section-title">Peringatan Stok Rendah</h2>
              <p className="muted-text small-note">
                Barang dengan Stok Komputer PKG di bawah atau sama dengan angka
                ini akan muncul di peringatan halaman Hari Ini.
              </p>
            </div>
            <form onSubmit={handleSaveThreshold} className="tb-manual-inline">
              <div className="field" style={{ flex: 1 }}>
                <label htmlFor="low-stock-threshold">Ambang Batas (PKG)</label>
                <input
                  id="low-stock-threshold"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="9999"
                  value={thresholdInput}
                  onChange={(e) => {
                    setThresholdInput(e.target.value);
                    setThresholdSavedMsg('');
                  }}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ alignSelf: 'flex-end' }}
              >
                Simpan
              </button>
            </form>
            {thresholdSavedMsg && (
              <div className="alert alert-success small-note">
                {thresholdSavedMsg}
              </div>
            )}
          </section>

          {/* Status Offline & Sinkronisasi */}
          <section className="card stack-sm">
            <div className="section-head">
              <div>
                <h2 className="section-title">Mode Offline &amp; Sinkronisasi</h2>
                <p className="muted-text small-note">
                  Hasil cek saat sinyal hilang tersimpan lokal di perangkat dan
                  sinkron otomatis ketika koneksi kembali online.
                </p>
              </div>
              <span
                className={`badge ${isOnline ? 'badge-pas' : 'badge-offline'}`}
              >
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="small-note num">
              Antrean belum tersinkron:{' '}
              <strong>{offlineQueue.length} hasil cek</strong>
            </div>

            {offlineQueue.length > 0 && (
              <div className="stack-xs">
                {offlineQueue.slice(0, 6).map((q) => (
                  <div
                    key={q.queueId}
                    className="montok-preview-row small-note num"
                  >
                    <strong>{q.item_name || `Item #${q.item_id}`}</strong>
                    <span className="muted-text">
                      {formatDateID(q.check_date)} · Fisik {q.phys_pkg} PKG ·{' '}
                      {q.phys_frc} FRC
                    </span>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={onSyncOfflineQueue}
                  disabled={!isOnline || syncingOffline}
                >
                  {syncingOffline
                    ? 'Menyinkronkan…'
                    : isOnline
                      ? `Sinkronkan Sekarang (${offlineQueue.length})`
                      : 'Menunggu Koneksi Internet…'}
                </button>
              </div>
            )}
          </section>
          {/* Status Server Node.js */}
          <section className="card stack-sm">
            <div className="section-head">
              <div>
                <h2 className="section-title">Server Node.js</h2>
                <p className="muted-text small-note">
                  Server bawaan untuk hosting lokal/LAN gudang &amp; API utilitas.
                </p>
              </div>
              <span
                className={`badge ${
                  serverHealth.status === 'active' ? 'badge-pas' : 'badge-neutral'
                }`}
              >
                {serverHealth.status === 'active'
                  ? 'Aktif'
                  : serverHealth.status === 'checking'
                    ? 'Memeriksa…'
                    : 'Mode Statis'}
              </span>
            </div>

            {serverHealth.status === 'active' && serverHealth.data ? (
              <div className="stack-xs small-note num">
                <div>
                  Runtime: <strong>Node.js {serverHealth.data.nodeVersion}</strong>{' '}
                  · Uptime: <strong>{serverHealth.data.uptimeSec} dtk</strong>
                </div>
                {Array.isArray(serverHealth.data.lanUrls) &&
                  serverHealth.data.lanUrls.length > 0 && (
                    <div>
                      Akses HP di WiFi sama:{' '}
                      <code>{serverHealth.data.lanUrls[0]}</code>
                    </div>
                  )}
              </div>
            ) : (
              <p className="muted-text small-note">
                Untuk menjalankan server Node.js produksi + API di jaringan
                gudang, jalankan <code>npm run build &amp;&amp; npm start</code>.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
