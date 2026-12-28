import React, { useMemo, useState } from 'react';
import { formatGrupLabel } from '../lib/format';
import { GRUP_RBT, MAX_JUMLAH_GRUP, daftarGrup } from '../lib/grup';
import {
  buildLaporanFilename,
  buildLaporanModel,
  getDefaultLaporanRange,
  validateLaporanRange,
} from '../lib/laporan';
import CollapsibleSection from './CollapsibleSection';

const GRUP_FILTER_OPTIONS = [
  { value: 'ALL', label: 'Semua Grup' },
  ...daftarGrup(MAX_JUMLAH_GRUP).map((g) => ({
    value: g,
    label: formatGrupLabel(g),
  })),
  { value: GRUP_RBT, label: formatGrupLabel(GRUP_RBT) },
  { value: 'TANPA_GRUP', label: 'Tanpa Grup' },
];

function PdfIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <path d="M12 18v-6" />
      <polyline points="9 15 12 18 15 15" />
    </svg>
  );
}

function CsvIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <line x1="9" y1="4" x2="9" y2="20" />
    </svg>
  );
}

function LaporanBody({
  checks,
  items,
  turunBarang,
  today,
  startDate,
  endDate,
  grupFilter,
  onStartDateChange,
  onEndDateChange,
  onGrupFilterChange,
}) {
  const [exporting, setExporting] = useState(null); // null | 'pdf' | 'csv'
  const [feedback, setFeedback] = useState(null);

  const validation = useMemo(
    () => validateLaporanRange(startDate, endDate),
    [startDate, endDate]
  );

  const reportModel = useMemo(() => {
    if (!validation.valid) return null;
    try {
      return buildLaporanModel({
        checks,
        items,
        turunBarang,
        startDate,
        endDate,
        today,
        grupFilter,
      });
    } catch {
      return null;
    }
  }, [
    validation.valid,
    checks,
    items,
    turunBarang,
    startDate,
    endDate,
    today,
    grupFilter,
  ]);

  function handleFieldChange(setter) {
    return (e) => {
      setter(e.target.value);
      setFeedback(null);
    };
  }

  async function handleDownloadPdf() {
    if (!validation.valid || !reportModel) {
      setFeedback({
        type: 'error',
        text: validation.error || 'Rentang tanggal belum valid.',
      });
      return;
    }

    setExporting('pdf');
    setFeedback(null);

    try {
      const [{ buildLaporanPdfBytes }, { triggerFileDownload }] =
        await Promise.all([
          import('../lib/laporanPdf'),
          import('../lib/laporanDownload'),
        ]);

      const pdfBytes = buildLaporanPdfBytes(reportModel);
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const filename = buildLaporanFilename(
        reportModel.meta.startDate,
        reportModel.meta.endDate,
        'pdf',
        grupFilter
      );
      triggerFileDownload(blob, filename);
      setFeedback({
        type: 'success',
        text: `Laporan PDF siap (${filename}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `Gagal membuat PDF: ${err?.message || 'Terjadi kesalahan.'}`,
      });
    } finally {
      setExporting(null);
    }
  }

  async function handleDownloadCsv() {
    if (!validation.valid || !reportModel) {
      setFeedback({
        type: 'error',
        text: validation.error || 'Rentang tanggal belum valid.',
      });
      return;
    }

    setExporting('csv');
    setFeedback(null);

    try {
      const [{ buildLaporanCsv }, { triggerFileDownload }] = await Promise.all([
        import('../lib/laporanCsv'),
        import('../lib/laporanDownload'),
      ]);

      const csvText = buildLaporanCsv(reportModel);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const filename = buildLaporanFilename(
        reportModel.meta.startDate,
        reportModel.meta.endDate,
        'csv',
        grupFilter
      );
      triggerFileDownload(blob, filename);
      setFeedback({
        type: 'success',
        text: `Laporan CSV siap (${filename}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `Gagal membuat CSV: ${err?.message || 'Terjadi kesalahan.'}`,
      });
    } finally {
      setExporting(null);
    }
  }

  const summary = reportModel?.summary || null;
  const isBusy = exporting !== null;

  return (
    <div className="stack-md">
      <div className="grid-3">
        <div className="field">
          <label htmlFor="laporan-start-date">Tanggal Mulai</label>
          <input
            id="laporan-start-date"
            name="startDate"
            type="date"
            className="laporan-date-input num"
            value={startDate}
            onChange={handleFieldChange(onStartDateChange)}
            disabled={isBusy}
          />
        </div>
        <div className="field">
          <label htmlFor="laporan-end-date">Tanggal Selesai</label>
          <input
            id="laporan-end-date"
            name="endDate"
            type="date"
            className="laporan-date-input num"
            value={endDate}
            onChange={handleFieldChange(onEndDateChange)}
            disabled={isBusy}
          />
        </div>
        <div className="field">
          <label htmlFor="laporan-grup-filter">Filter Grup</label>
          <select
            id="laporan-grup-filter"
            name="grupFilter"
            value={grupFilter}
            onChange={handleFieldChange(onGrupFilterChange)}
            disabled={isBusy}
          >
            {GRUP_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!validation.valid ? (
        <div className="alert alert-error" role="alert">
          {validation.error}
        </div>
      ) : summary ? (
        <div className="laporan-preview stack-xs" aria-live="polite">
          <div className="laporan-preview-head">
            <span className="laporan-preview-title">
              Ringkasan ({reportModel.meta.grupFilterLabel})
            </span>
            <span className="laporan-preview-range num">
              {reportModel.meta.startDateLabel} s.d.{' '}
              {reportModel.meta.endDateLabel}
            </span>
          </div>

          <div className="laporan-stat-grid num">
            <div className="laporan-stat-cell">
              <span className="laporan-stat-label">Total Cek</span>
              <strong className="laporan-stat-val">{summary.totalCek}</strong>
            </div>
            <div className="laporan-stat-cell">
              <span className="laporan-stat-label">Pas</span>
              <strong
                className={`laporan-stat-val ${
                  summary.pasCount > 0 ? 'laporan-stat-ok' : ''
                }`}
              >
                {summary.pasCount}
              </strong>
            </div>
            <div className="laporan-stat-cell">
              <span className="laporan-stat-label">Minus</span>
              <strong
                className={`laporan-stat-val ${
                  summary.minusCount > 0 ? 'laporan-stat-minus' : ''
                }`}
              >
                {summary.minusCount}
              </strong>
            </div>
            <div className="laporan-stat-cell">
              <span className="laporan-stat-label">Lebih</span>
              <strong
                className={`laporan-stat-val ${
                  summary.lebihCount > 0 ? 'laporan-stat-lebih' : ''
                }`}
              >
                {summary.lebihCount}
              </strong>
            </div>
          </div>

          {summary.campuranCount > 0 && (
            <p className="laporan-campuran-note num">
              Termasuk {summary.campuranCount} selisih campuran (PKG dan FRC
              beda arah).
            </p>
          )}

          <p className="laporan-meta-line num">
            Turun Barang: {summary.turunLsCount} LS ({summary.turunTotalPkg} PKG
            · {summary.turunTotalFrc} FRC) · Tertinggal:{' '}
            {summary.tertinggalCount} barang
          </p>

          {!summary.hasRangeActivity && (
            <p className="laporan-empty-hint">
              Belum ada catatan cek atau turun barang pada rentang &amp; grup
              ini. Laporan tetap bisa diunduh.
            </p>
          )}
        </div>
      ) : null}

      <div className="laporan-actions">
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={handleDownloadPdf}
          disabled={!validation.valid || isBusy}
        >
          <PdfIcon />
          <span>
            {exporting === 'pdf' ? 'Menyiapkan PDF…' : 'Unduh Laporan PDF'}
          </span>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={handleDownloadCsv}
          disabled={!validation.valid || isBusy}
        >
          <CsvIcon />
          <span>
            {exporting === 'csv' ? 'Menyiapkan CSV…' : 'Unduh Excel (CSV)'}
          </span>
        </button>
      </div>

      {feedback && (
        <div
          className={`alert ${
            feedback.type === 'error' ? 'alert-error' : 'alert-success'
          }`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}

export default function LaporanSection({
  checks,
  items,
  turunBarang,
  today,
  open = true,
  onToggle,
  alwaysOpen = false,
}) {
  const defaultRange = useMemo(() => getDefaultLaporanRange(today), [today]);
  const [startDate, setStartDate] = useState(defaultRange.startDate);
  const [endDate, setEndDate] = useState(defaultRange.endDate);
  const [grupFilter, setGrupFilter] = useState('ALL');

  const body = (
    <LaporanBody
      checks={checks}
      items={items}
      turunBarang={turunBarang}
      today={today}
      startDate={startDate}
      endDate={endDate}
      grupFilter={grupFilter}
      onStartDateChange={setStartDate}
      onEndDateChange={setEndDate}
      onGrupFilterChange={setGrupFilter}
    />
  );

  if (alwaysOpen) {
    return (
      <div className="card stack-md">
        <div>
          <h2 className="section-title">Export Laporan PDF &amp; CSV</h2>
          <p className="muted-text small-note">
            Unduh rekap selisih stok, turun barang, dan item tertinggal per
            tanggal dan per grup.
          </p>
        </div>
        {body}
      </div>
    );
  }

  return (
    <CollapsibleSection
      title="Export Laporan PDF & CSV"
      subtitle="Filter per tanggal & per grup"
      variant="tool"
      open={open}
      onToggle={onToggle}
    >
      <div className="tool-panel-body">{body}</div>
    </CollapsibleSection>
  );
}
