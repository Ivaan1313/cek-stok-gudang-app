import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDateID,
  formatPkgFrc,
  getItemOut,
  parseNonNegInt,
} from '../lib/format';
import {
  findExistingDraftIndex,
  getHeaderWarnings,
  groupTurunBarangNotes,
  matchItemByName,
  validateTurunBarangBatch,
} from '../lib/turunBarang';
import { useSessionCollapseMap } from '../lib/collapseStorage';
import BarcodeScanner from './BarcodeScanner';
import CollapsibleSection from './CollapsibleSection';

const COLLAPSE_STORAGE_KEY = 'cek-stok:collapse:turun-barang';

export default function TurunBarangTab({
  items = [],
  notes = [],
  today,
  loading,
  onAddNotes,
  onDeleteNote,
  onLinkBarcode,
}) {
  // Header form (dipertahankan sesudah simpan berhasil)
  const [lsNumber, setLsNumber] = useState('');
  const [sender, setSender] = useState('');
  const [noteDate, setNoteDate] = useState(today);

  // Input tambah item manual
  const [manualItemName, setManualItemName] = useState('');
  const [manualError, setManualError] = useState('');

  // Daftar item draft dalam form
  const [draftItems, setDraftItems] = useState([]);
  const [rowErrors, setRowErrors] = useState({});

  // Feedback visual & fokus
  const [itemBanner, setItemBanner] = useState(null);
  const [highlightedRow, setHighlightedRow] = useState(null);
  const [pendingFocus, setPendingFocus] = useState(null);

  // State simpan batch
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // State hapus riwayat (inline confirmation)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [listError, setListError] = useState('');

  const collapse = useSessionCollapseMap(COLLAPSE_STORAGE_KEY);

  const formSectionRef = useRef(null);
  const lsInputRef = useRef(null);
  const draftSeqRef = useRef(0);
  const focusSeqRef = useRef(0);
  const rowRefs = useRef(new Map());
  const pkgInputRefs = useRef(new Map());

  // Fokus otomatis & scroll ke baris item (baru ditambah / sudah ada / error)
  useEffect(() => {
    if (!pendingFocus || !pendingFocus.key) return;
    let raf1 = 0;
    let raf2 = 0;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const rowEl = rowRefs.current.get(pendingFocus.key);
        if (rowEl && typeof rowEl.scrollIntoView === 'function') {
          rowEl.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }
        const pkgInput = pkgInputRefs.current.get(pendingFocus.key);
        if (pkgInput) {
          try {
            pkgInput.focus({ preventScroll: true });
          } catch {
            pkgInput.focus();
          }
          if (pendingFocus.select && typeof pkgInput.select === 'function') {
            try {
              pkgInput.select();
            } catch {
              // abaikan bila input tidak mendukung select
            }
          }
        }
        setPendingFocus(null);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [pendingFocus]);

  useEffect(() => {
    if (!highlightedRow) return;
    const timer = setTimeout(() => {
      setHighlightedRow(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [highlightedRow]);

  const datalistOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const it of items) {
      const clean = String(it?.name || '').trim();
      if (!clean) continue;
      const norm = clean.toLowerCase();
      if (seen.has(norm)) continue;
      seen.add(norm);
      list.push({
        id: it.id,
        name: clean,
        code: it.code || '',
      });
    }
    return list;
  }, [items]);

  const draftTotals = useMemo(() => {
    let totalPkg = 0;
    let totalFrc = 0;
    for (const row of draftItems) {
      const p = parseNonNegInt(row.qtyPkg, 0);
      const f = parseNonNegInt(row.qtyFrc, 0);
      if (p.ok) totalPkg += p.value;
      if (f.ok) totalFrc += f.value;
    }
    return {
      itemCount: draftItems.length,
      totalPkg,
      totalFrc,
    };
  }, [draftItems]);

  const headerWarning = useMemo(
    () => getHeaderWarnings(lsNumber, sender),
    [lsNumber, sender]
  );

  const groupedNotes = useMemo(() => groupTurunBarangNotes(notes), [notes]);

  function handleJumpToLsForm() {
    if (formSectionRef.current) {
      formSectionRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
    if (lsInputRef.current && !lsNumber.trim()) {
      try {
        lsInputRef.current.focus({ preventScroll: true });
      } catch {
        lsInputRef.current.focus();
      }
    }
  }

  function addOrFocusDraftItem({
    itemId = null,
    itemName,
    code = null,
    stockMeta = null,
    source = 'manual',
    newlyLinked = false,
  }) {
    const cleanName = String(itemName || '').trim();
    if (!cleanName) return;

    setFormError('');
    setFormSuccess('');
    setManualError('');

    const existingIdx = findExistingDraftIndex(draftItems, {
      itemId,
      itemName: cleanName,
    });

    if (existingIdx !== -1) {
      const existing = draftItems[existingIdx];

      if (!existing.itemId && itemId) {
        setDraftItems((prev) =>
          prev.map((row, idx) =>
            idx === existingIdx
              ? {
                  ...row,
                  itemId,
                  code: code || row.code,
                }
              : row
          )
        );
      }

      const seq = ++focusSeqRef.current;
      setHighlightedRow({ key: existing.key, reason: 'duplicate', seq });
      setPendingFocus({ key: existing.key, select: true, seq });
      setItemBanner({
        type: 'warn',
        title: 'Sudah ada di daftar:',
        name: existing.itemName,
        code: existing.code || code || '',
        note: 'Langsung ubah jumlah PKG di barisnya.',
        stockMeta,
      });
      return;
    }

    const newKey = `draft-${++draftSeqRef.current}`;
    const newRow = {
      key: newKey,
      itemId,
      itemName: cleanName,
      code: code || null,
      qtyPkg: '',
      qtyFrc: '',
    };

    setDraftItems((prev) => [...prev, newRow]);
    const seq = ++focusSeqRef.current;
    setHighlightedRow({ key: newKey, reason: 'added', seq });
    setPendingFocus({ key: newKey, select: false, seq });

    if (source === 'scan') {
      setItemBanner({
        type: 'success',
        title: newlyLinked ? 'Ditautkan & masuk:' : 'Scan masuk daftar:',
        name: cleanName,
        code: code || '',
        note: '',
        stockMeta,
      });
    } else {
      setItemBanner(null);
    }
  }

  function handleFoundScannedItem({ item, newlyLinked }) {
    if (!item) return;

    addOrFocusDraftItem({
      itemId: item.id,
      itemName: item.name,
      code: item.code || null,
      stockMeta: {
        sysPkg: item.sys_pkg,
        sysFrc: item.sys_frc,
        availPkg: item.avail_pkg ?? 0,
        availFrc: item.avail_frc ?? 0,
      },
      source: 'scan',
      newlyLinked: Boolean(newlyLinked),
    });
  }

  function handleAddManualSubmit(e) {
    e.preventDefault();
    const cleanName = manualItemName.trim();
    if (!cleanName) {
      setManualError('Ketik atau pilih nama item dulu ya.');
      return;
    }

    const matched = matchItemByName(items, cleanName);
    if (matched) {
      addOrFocusDraftItem({
        itemId: matched.id,
        itemName: matched.name,
        code: matched.code || null,
        stockMeta: {
          sysPkg: matched.sys_pkg,
          sysFrc: matched.sys_frc,
          availPkg: matched.avail_pkg ?? 0,
          availFrc: matched.avail_frc ?? 0,
        },
        source: 'manual',
      });
    } else {
      addOrFocusDraftItem({
        itemId: null,
        itemName: cleanName,
        code: null,
        stockMeta: null,
        source: 'manual',
      });
    }

    setManualItemName('');
  }

  function handleDraftQtyChange(rowKey, field, value) {
    setDraftItems((prev) =>
      prev.map((row) =>
        row.key === rowKey ? { ...row, [field]: value } : row
      )
    );
    setRowErrors((prev) => {
      if (!prev[rowKey]) return prev;
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setFormError('');
  }

  function handleRemoveDraftRow(rowKey) {
    setDraftItems((prev) => prev.filter((row) => row.key !== rowKey));
    setRowErrors((prev) => {
      if (!prev[rowKey]) return prev;
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    if (highlightedRow?.key === rowKey) {
      setHighlightedRow(null);
    }
    setFormError('');
  }

  async function handleSaveAll() {
    setFormError('');
    setFormSuccess('');

    const validation = validateTurunBarangBatch(
      draftItems,
      {
        lsNumber,
        sender,
        noteDate,
      },
      today
    );

    if (!validation.ok) {
      setRowErrors(validation.rowErrors);
      setFormError(validation.error);

      if (validation.invalidRows.length > 0) {
        const firstBadKey = validation.invalidRows[0].key;
        const seq = ++focusSeqRef.current;
        setPendingFocus({ key: firstBadKey, select: true, seq });
      }
      return;
    }

    if (!onAddNotes) {
      setFormError('Handler simpan batch belum terhubung.');
      return;
    }

    setRowErrors({});
    setSaving(true);
    const result = await onAddNotes(validation.payloads);
    setSaving(false);

    if (result?.error) {
      setFormError(result.error);
      return;
    }

    setDraftItems([]);
    setRowErrors({});
    setManualItemName('');
    setManualError('');
    setItemBanner(null);
    setHighlightedRow(null);

    const cleanLs = lsNumber.trim();
    const lsPart = cleanLs ? ` (${cleanLs})` : '';
    setFormSuccess(
      `${validation.totals.itemCount} item${lsPart} tersimpan · Total ${formatPkgFrc(
        validation.totals.totalPkg,
        validation.totals.totalFrc
      )}.`
    );
  }

  async function handleDelete(noteId) {
    setListError('');
    setDeletingId(noteId);
    const result = await onDeleteNote(noteId);
    setDeletingId(null);

    if (result?.error) {
      setListError(result.error);
      return;
    }

    setConfirmDeleteId(null);
  }

  const stickyLsLabel = lsNumber.trim() || 'Form LS';
  const stickyMeta = [
    sender.trim() || null,
    formatDateID(noteDate || today),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="tab-view">
      {/* Sticky bar: ringkasan form LS + tombol Scan & Simpan cepat */}
      <div className="tab-sticky-bar">
        <div className="sticky-tb-row">
          <button
            type="button"
            className="sticky-ls-pill"
            onClick={handleJumpToLsForm}
            aria-label="Ke form nomor LS dan pengirim"
          >
            <span className="sticky-ls-title">{stickyLsLabel}</span>
            <span className="sticky-ls-sub num">
              {stickyMeta}
              {draftItems.length > 0
                ? ` · ${draftItems.length} item (${formatPkgFrc(
                    draftTotals.totalPkg,
                    draftTotals.totalFrc,
                    true
                  )})`
                : ''}
            </span>
          </button>

          <div className="sticky-tb-actions">
            <BarcodeScanner
              items={items}
              onFoundItem={handleFoundScannedItem}
              onLinkBarcode={onLinkBarcode}
              buttonLabel="Scan"
              compact
              disabled={saving || (loading && items.length === 0)}
            />
            {draftItems.length > 0 && (
              <button
                type="button"
                className="btn btn-primary btn-compact-inline num"
                onClick={handleSaveAll}
                disabled={saving}
              >
                {saving ? '…' : `Simpan (${draftItems.length})`}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Form header LS/pengirim/tanggal ringkas + daftar item terpilih */}
      <section
        ref={formSectionRef}
        className="card tb-form-card stack-sm"
      >
        <div className="grid-2">
          <div className="field">
            <label htmlFor="tb-ls">Nomor LS</label>
            <input
              ref={lsInputRef}
              id="tb-ls"
              type="text"
              placeholder="LS-1234"
              value={lsNumber}
              onChange={(e) => setLsNumber(e.target.value)}
              disabled={saving}
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <div className="field">
            <label htmlFor="tb-date">Tanggal</label>
            <input
              id="tb-date"
              type="date"
              value={noteDate}
              onChange={(e) => setNoteDate(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="tb-sender">Pengirim</label>
          <input
            id="tb-sender"
            type="text"
            placeholder="Supir / pemasok (opsional)"
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            disabled={saving}
            autoComplete="off"
          />
        </div>

        <hr className="tb-divider" />

        <form
          onSubmit={handleAddManualSubmit}
          className="tb-manual-inline"
          noValidate
        >
          <div className="field sticky-search-field">
            <input
              id="tb-manual-item"
              type="text"
              list="tb-items-datalist"
              placeholder="Tambah item manual…"
              value={manualItemName}
              onChange={(e) => {
                setManualItemName(e.target.value);
                if (manualError) setManualError('');
              }}
              disabled={saving}
              aria-label="Tambah item manual"
              autoComplete="off"
            />
            <datalist id="tb-items-datalist">
              {datalistOptions.map((opt) => (
                <option key={opt.id} value={opt.name}>
                  {opt.code ? `${opt.code} - ${opt.name}` : opt.name}
                </option>
              ))}
            </datalist>
          </div>
          <button
            type="submit"
            className="btn btn-secondary btn-compact-inline"
            disabled={saving}
          >
            Tambah
          </button>
        </form>

        {manualError && (
          <p className="tb-draft-row-error-text" role="alert">
            {manualError}
          </p>
        )}

        {itemBanner &&
          (() => {
            const scanOut = itemBanner.stockMeta
              ? getItemOut(
                  itemBanner.stockMeta.sysPkg,
                  itemBanner.stockMeta.sysFrc,
                  itemBanner.stockMeta.availPkg,
                  itemBanner.stockMeta.availFrc
                )
              : null;

            const alertClass =
              itemBanner.type === 'warn'
                ? 'alert alert-warn alert-dismissible'
                : 'alert alert-success alert-dismissible';

            return (
              <div className={alertClass} role="status">
                <div>
                  <div>
                    <strong>{itemBanner.title}</strong> {itemBanner.name}
                    {itemBanner.code ? ` (${itemBanner.code})` : ''}
                  </div>
                  {itemBanner.note && (
                    <div className="small-note">{itemBanner.note}</div>
                  )}
                  {itemBanner.stockMeta && scanOut && (
                    <div className="scan-banner-stock num">
                      Komp:{' '}
                      <strong>
                        {formatPkgFrc(
                          itemBanner.stockMeta.sysPkg,
                          itemBanner.stockMeta.sysFrc,
                          true
                        )}
                      </strong>
                      {' · '}Avail:{' '}
                      <strong>
                        {formatPkgFrc(
                          itemBanner.stockMeta.availPkg,
                          itemBanner.stockMeta.availFrc,
                          true
                        )}
                      </strong>
                      {' · '}Keluar:{' '}
                      <strong>
                        {formatPkgFrc(scanOut.pkg, scanOut.frc, true)}
                      </strong>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-inline-close"
                  onClick={() => setItemBanner(null)}
                >
                  Tutup
                </button>
              </div>
            );
          })()}

        {/* Daftar item terpilih ringkas */}
        <div className="tb-draft-section stack-xs">
          <div className="section-head">
            <h2 className="tb-draft-title">
              Item Dipilih (<span className="num">{draftItems.length}</span>)
            </h2>
            {draftItems.length > 0 && (
              <span className="stock-pill-inline num">
                Total{' '}
                <strong>
                  {formatPkgFrc(draftTotals.totalPkg, draftTotals.totalFrc, true)}
                </strong>
              </span>
            )}
          </div>

          {draftItems.length === 0 ? (
            <p className="muted-text small-note tb-draft-empty-inline">
              Scan barcode atau ketik item di atas.
            </p>
          ) : (
            <div className="compact-list tb-draft-list">
              {draftItems.map((row, idx) => {
                const rowError = rowErrors[row.key];
                const isHighlighted = highlightedRow?.key === row.key;
                const isDuplicateHighlight =
                  isHighlighted && highlightedRow?.reason === 'duplicate';

                const rowClass = [
                  'tb-draft-compact-row',
                  rowError ? 'tb-draft-row-error' : '',
                  isHighlighted && !rowError ? 'tb-draft-row-highlight' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <div
                    key={row.key}
                    ref={(el) => {
                      if (el) {
                        rowRefs.current.set(row.key, el);
                      } else {
                        rowRefs.current.delete(row.key);
                      }
                    }}
                    className={rowClass}
                  >
                    <div className="tb-draft-compact-top">
                      <div className="tb-draft-compact-ident">
                        <span className="tb-draft-index num">{idx + 1}.</span>
                        <span className="tb-draft-compact-name">
                          {row.itemName}
                        </span>
                        {row.code && (
                          <span className="row-meta-code">{row.code}</span>
                        )}
                        {isDuplicateHighlight && (
                          <span className="badge badge-compact badge-selisih">
                            Sudah ada
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        className="btn btn-danger-outline tb-draft-compact-remove"
                        onClick={() => handleRemoveDraftRow(row.key)}
                        disabled={saving}
                        aria-label={`Hapus ${row.itemName} dari daftar`}
                      >
                        Hapus
                      </button>
                    </div>

                    <div className="grid-2 tb-draft-qty-grid">
                      <label
                        className="tb-qty-inline"
                        htmlFor={`tb-pkg-${row.key}`}
                      >
                        <span className="tb-qty-unit">PKG</span>
                        <input
                          ref={(el) => {
                            if (el) {
                              pkgInputRefs.current.set(row.key, el);
                            } else {
                              pkgInputRefs.current.delete(row.key);
                            }
                          }}
                          id={`tb-pkg-${row.key}`}
                          type="number"
                          inputMode="numeric"
                          min="0"
                          step="1"
                          placeholder="0"
                          className="tb-qty-input num"
                          value={row.qtyPkg}
                          onChange={(e) =>
                            handleDraftQtyChange(
                              row.key,
                              'qtyPkg',
                              e.target.value
                            )
                          }
                          disabled={saving}
                        />
                      </label>

                      <label
                        className="tb-qty-inline"
                        htmlFor={`tb-frc-${row.key}`}
                      >
                        <span className="tb-qty-unit">FRC</span>
                        <input
                          id={`tb-frc-${row.key}`}
                          type="number"
                          inputMode="numeric"
                          min="0"
                          step="1"
                          placeholder="0"
                          className="tb-qty-input num"
                          value={row.qtyFrc}
                          onChange={(e) =>
                            handleDraftQtyChange(
                              row.key,
                              'qtyFrc',
                              e.target.value
                            )
                          }
                          disabled={saving}
                        />
                      </label>
                    </div>

                    {rowError && (
                      <p className="tb-draft-row-error-text" role="alert">
                        {rowError}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {draftItems.length > 0 && headerWarning && (
          <div className="alert alert-warn" role="status">
            {headerWarning}
          </div>
        )}

        {formError && (
          <div className="alert alert-error" role="alert">
            {formError}
          </div>
        )}

        {formSuccess && (
          <div className="alert alert-success alert-dismissible" role="status">
            <span>{formSuccess}</span>
            <button
              type="button"
              className="btn-inline-close"
              onClick={() => setFormSuccess('')}
            >
              Tutup
            </button>
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={handleSaveAll}
          disabled={saving}
        >
          {saving
            ? 'Menyimpan…'
            : draftItems.length > 0
              ? `Simpan Semua (${draftItems.length} item)`
              : 'Simpan Semua'}
        </button>
      </section>

      {/* Riwayat per LS terlipat (default hanya LS terbaru terbuka) */}
      <section className="stack-sm">
        <div className="section-head">
          <h2 className="section-title">
            Riwayat per LS (<span className="num">{groupedNotes.length}</span>)
          </h2>
          {notes.length > 0 && (
            <span className="muted-text small-note num">
              {notes.length} baris
            </span>
          )}
        </div>

        {listError && (
          <div className="alert alert-error" role="alert">
            {listError}
          </div>
        )}

        {loading && notes.length === 0 ? (
          <div className="card empty-state">
            <p className="muted-text">Memuat riwayat turun barang…</p>
          </div>
        ) : groupedNotes.length === 0 ? (
          <div className="card empty-state">
            <p className="empty-title">Belum ada catatan</p>
            <p className="muted-text">
              Catat barang turun lewat form di atas.
            </p>
          </div>
        ) : (
          <div className="stack-xs">
            {groupedNotes.map((group, idx) => {
              const defaultOpen = idx === 0;
              const isOpen = collapse.getOpen(group.key, defaultOpen);
              const groupSubtitle = [
                formatDateID(group.noteDate),
                group.sender || null,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <CollapsibleSection
                  key={group.key}
                  title={group.lsLabel}
                  subtitle={groupSubtitle}
                  badge={
                    <span className="stock-pill-inline num">
                      {formatPkgFrc(group.totalPkg, group.totalFrc, true)}
                    </span>
                  }
                  count={group.itemCount}
                  variant="default"
                  open={isOpen}
                  onToggle={() => collapse.toggle(group.key, isOpen)}
                >
                  <div className="compact-list">
                    {group.notes.map((note) => {
                      const isConfirming = confirmDeleteId === note.id;
                      const isDeleting = deletingId === note.id;

                      return (
                        <div key={note.id} className="tb-history-row">
                          <div className="tb-history-row-main">
                            <span className="tb-history-name">
                              {note.item_name}
                            </span>
                            <span className="tb-history-right">
                              <span className="row-stock num">
                                {note.qty_pkg}/{note.qty_frc}
                              </span>
                              {!isConfirming && (
                                <button
                                  type="button"
                                  className="btn btn-danger-outline tb-history-del-btn"
                                  onClick={() => {
                                    setListError('');
                                    setConfirmDeleteId(note.id);
                                  }}
                                  aria-label={`Hapus catatan ${note.item_name}`}
                                >
                                  Hapus
                                </button>
                              )}
                            </span>
                          </div>

                          {isConfirming && (
                            <div className="inline-panel inline-panel-danger stack-sm">
                              <p className="inline-panel-title">
                                Hapus catatan ini?
                              </p>
                              <div className="btn-row">
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => setConfirmDeleteId(null)}
                                  disabled={isDeleting}
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger"
                                  onClick={() => handleDelete(note.id)}
                                  disabled={isDeleting}
                                >
                                  {isDeleting ? 'Menghapus…' : 'Ya, Hapus'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CollapsibleSection>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
