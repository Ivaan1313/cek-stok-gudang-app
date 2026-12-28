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
import BarcodeScanner from './BarcodeScanner';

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

  // Hilangkan efek highlight baris setelah beberapa detik
  useEffect(() => {
    if (!highlightedRow) return;
    const timer = setTimeout(() => {
      setHighlightedRow(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [highlightedRow]);

  // Opsi unik untuk datalist input manual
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

  // Total sementara dari daftar item yang sedang diisi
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

  // Pengingat kuning non-blocking bila Nomor LS / Pengirim kosong
  const headerWarning = useMemo(
    () => getHeaderWarnings(lsNumber, sender),
    [lsNumber, sender]
  );

  // Riwayat dikelompokkan per (ls_number + note_date + sender)
  const groupedNotes = useMemo(() => groupTurunBarangNotes(notes), [notes]);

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

      // Lengkapi metadata item bila sebelumnya manual dan sekarang cocok dengan scan/master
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
        title: 'Item sudah ada di daftar:',
        name: existing.itemName,
        code: existing.code || code || '',
        note: 'Nggak dibuat baris dobel ya. Jumlah PKG barisnya sudah difokuskan biar langsung diubah.',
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
        title: newlyLinked
          ? 'Barcode ditautkan & masuk daftar:'
          : 'Item dari scan masuk daftar:',
        name: cleanName,
        code: code || '',
        note: 'Langsung isi jumlah PKG / FRC di barisnya ya.',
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
      setManualError('Ketik atau pilih dulu nama item yang mau ditambah ya.');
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

    // Kosongkan daftar item, tapi Nomor LS / pengirim / tanggal TETAP tampil
    setDraftItems([]);
    setRowErrors({});
    setManualItemName('');
    setManualError('');
    setItemBanner(null);
    setHighlightedRow(null);

    const cleanLs = lsNumber.trim();
    const lsPart = cleanLs ? ` (${cleanLs})` : '';
    setFormSuccess(
      `${validation.totals.itemCount} item turun barang${lsPart} berhasil disimpan — Total ${formatPkgFrc(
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

  return (
    <div className="stack-lg">
      <section className="card stack-md">
        <div>
          <h2 className="section-title">Catat Turun Barang</h2>
          <p className="muted-text">
            Isi Nomor LS, pengirim, dan tanggal sekali di atas, lalu tambah
            semua item yang turun sekaligus.
          </p>
        </div>

        {/* 1. Nomor LS, 2. Nama pengirim, 3. Tanggal */}
        <div className="stack-sm">
          <div className="field">
            <label htmlFor="tb-ls">Nomor LS</label>
            <input
              id="tb-ls"
              type="text"
              placeholder="Contoh: LS-1234 (opsional)"
              value={lsNumber}
              onChange={(e) => setLsNumber(e.target.value)}
              disabled={saving}
            />
          </div>

          <div className="field">
            <label htmlFor="tb-sender">Nama Pengirim</label>
            <input
              id="tb-sender"
              type="text"
              placeholder="Nama supir / pemasok (opsional)"
              value={sender}
              onChange={(e) => setSender(e.target.value)}
              disabled={saving}
            />
          </div>

          <div className="field">
            <label htmlFor="tb-date">Tanggal Turun</label>
            <input
              id="tb-date"
              type="date"
              value={noteDate}
              onChange={(e) => setNoteDate(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <hr className="tb-divider" />

        {/* 4. Scan Barcode & Tambah Item Manual */}
        <div className="stack-md">
          <BarcodeScanner
            items={items}
            onFoundItem={handleFoundScannedItem}
            onLinkBarcode={onLinkBarcode}
            buttonLabel="Scan Barcode"
            disabled={saving || (loading && items.length === 0)}
          />

          <form
            onSubmit={handleAddManualSubmit}
            className="tb-manual-box stack-sm"
            noValidate
          >
            <div className="field">
              <label htmlFor="tb-manual-item">Tambah Item Manual</label>
              <input
                id="tb-manual-item"
                type="text"
                list="tb-items-datalist"
                placeholder="Ketik atau pilih nama item..."
                value={manualItemName}
                onChange={(e) => {
                  setManualItemName(e.target.value);
                  if (manualError) setManualError('');
                }}
                disabled={saving}
              />
              <datalist id="tb-items-datalist">
                {datalistOptions.map((opt) => (
                  <option key={opt.id} value={opt.name}>
                    {opt.code ? `${opt.code} - ${opt.name}` : opt.name}
                  </option>
                ))}
              </datalist>
            </div>

            {manualError && (
              <p className="tb-draft-row-error-text" role="alert">
                {manualError}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-secondary btn-block"
              disabled={saving}
            >
              Tambah Item
            </button>
          </form>

          {itemBanner && (() => {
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
                      OnHand/Komp:{' '}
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
                      </strong>{' '}
                      <span className="scan-banner-unit">(PKG/FRC)</span>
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

          {/* DAFTAR ITEM di form */}
          <div className="tb-draft-section stack-sm">
            <div className="section-head">
              <h3 className="tb-draft-title">
                Daftar Item ({draftItems.length})
              </h3>
              {draftItems.length > 0 && (
                <span className="stock-pill num">
                  Total:{' '}
                  <strong>
                    {formatPkgFrc(draftTotals.totalPkg, draftTotals.totalFrc)}
                  </strong>
                </span>
              )}
            </div>

            {draftItems.length === 0 ? (
              <div className="tb-draft-empty muted-text">
                Belum ada item di daftar. Scan barcode atau ketik manual di atas
                untuk mulai menambah item ya.
              </div>
            ) : (
              <div className="stack-sm">
                {draftItems.map((row, idx) => {
                  const rowError = rowErrors[row.key];
                  const isHighlighted = highlightedRow?.key === row.key;
                  const isDuplicateHighlight =
                    isHighlighted && highlightedRow?.reason === 'duplicate';

                  const rowClass = [
                    'tb-draft-row',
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
                      <div className="tb-draft-row-head">
                        <div className="item-identity">
                          <div className="tb-draft-row-name-wrap">
                            <span className="tb-draft-index num">
                              {idx + 1}.
                            </span>
                            <span className="tb-draft-name">
                              {row.itemName}
                            </span>
                          </div>
                          <div className="item-meta-pills">
                            {row.code && (
                              <span className="code-pill">{row.code}</span>
                            )}
                            {isDuplicateHighlight && (
                              <span className="badge badge-selisih">
                                Sudah ada di daftar
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="btn btn-danger-outline tb-draft-row-remove"
                          onClick={() => handleRemoveDraftRow(row.key)}
                          disabled={saving}
                          aria-label={`Hapus ${row.itemName} dari daftar`}
                        >
                          Hapus
                        </button>
                      </div>

                      <div className="grid-2">
                        <div className="field">
                          <label htmlFor={`tb-pkg-${row.key}`}>
                            Jumlah PKG
                          </label>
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
                            className="input-big-num"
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
                        </div>

                        <div className="field">
                          <label htmlFor={`tb-frc-${row.key}`}>
                            Jumlah FRC
                          </label>
                          <input
                            id={`tb-frc-${row.key}`}
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            placeholder="0"
                            className="input-big-num"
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
                        </div>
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
        </div>

        {/* Pengingat visual (kuning) bila Nomor LS atau Pengirim kosong */}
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

        {/* 5. Tombol besar Simpan Semua */}
        <button
          type="button"
          className="btn btn-primary btn-block tb-save-btn"
          onClick={handleSaveAll}
          disabled={saving}
        >
          {saving
            ? 'Menyimpan...'
            : draftItems.length > 0
              ? `Simpan Semua (${draftItems.length} item)`
              : 'Simpan Semua'}
        </button>
      </section>

      {/* RIWAYAT DI BAWAH FORM (dikelompokkan per LS + tanggal + pengirim) */}
      <section className="stack-sm">
        <div className="section-head">
          <h2 className="section-title">
            Riwayat Turun Barang ({notes.length})
          </h2>
          {groupedNotes.length > 0 && (
            <span className="muted-text small-note num">
              {groupedNotes.length} grup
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
            <p className="muted-text">Lagi ambil catatan turun barang...</p>
          </div>
        ) : groupedNotes.length === 0 ? (
          <div className="card empty-state">
            <p className="empty-title">Belum ada catatan turun barang</p>
            <p className="muted-text">
              Kalau ada barang masuk atau turun dari mobil, langsung catat di
              form atas biar nggak kelupaan.
            </p>
          </div>
        ) : (
          <div className="stack-md">
            {groupedNotes.map((group) => (
              <article key={group.key} className="card tb-group-card">
                <header className="tb-group-header">
                  <div className="tb-group-title-row">
                    <div className="item-identity">
                      <h3
                        className={`tb-group-ls ${
                          group.hasLsNumber ? '' : 'tb-group-ls-empty'
                        }`}
                      >
                        {group.lsLabel}
                      </h3>
                      <span className="date-pill">
                        {formatDateID(group.noteDate)}
                      </span>
                    </div>

                    <div className="tb-group-summary-pills">
                      <span className="badge badge-done num">
                        {group.itemCount} item
                      </span>
                      <span className="stock-pill num">
                        <strong>
                          {formatPkgFrc(group.totalPkg, group.totalFrc)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="tb-group-sender">
                    <span className="muted-text">Pengirim:</span>{' '}
                    <strong>{group.sender || '-'}</strong>
                  </div>
                </header>

                <div className="tb-group-items">
                  {group.notes.map((note) => {
                    const isConfirming = confirmDeleteId === note.id;
                    const isDeleting = deletingId === note.id;

                    return (
                      <div key={note.id} className="tb-group-item">
                        <div className="tb-group-item-top">
                          <span className="tb-group-item-name">
                            {note.item_name}
                          </span>
                          <span className="stock-pill num">
                            <strong>
                              {note.qty_pkg} PKG / {note.qty_frc} FRC
                            </strong>
                          </span>
                        </div>

                        {isConfirming ? (
                          <div className="inline-panel inline-panel-danger stack-sm">
                            <p className="inline-panel-title">
                              Hapus catatan turun barang ini?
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
                                {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="btn-row-end">
                            <button
                              type="button"
                              className="btn btn-danger-outline tb-group-delete-btn"
                              onClick={() => {
                                setListError('');
                                setConfirmDeleteId(note.id);
                              }}
                            >
                              Hapus Catatan
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
