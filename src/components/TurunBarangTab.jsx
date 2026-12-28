import React, { useEffect, useRef, useState } from 'react';
import {
  formatDateID,
  formatPkgFrc,
  getItemOut,
  parseNonNegInt,
} from '../lib/format';
import BarcodeScanner from './BarcodeScanner';

export default function TurunBarangTab({
  items = [],
  notes,
  today,
  loading,
  onAddNote,
  onDeleteNote,
  onLinkBarcode,
}) {
  const [itemName, setItemName] = useState('');
  const [qtyPkg, setQtyPkg] = useState('');
  const [qtyFrc, setQtyFrc] = useState('');
  const [sender, setSender] = useState('');
  const [lsNumber, setLsNumber] = useState('');
  const [noteDate, setNoteDate] = useState(today);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [scanFeedback, setScanFeedback] = useState(null);
  const [pendingFocusSeq, setPendingFocusSeq] = useState(0);

  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [listError, setListError] = useState('');

  const formCardRef = useRef(null);
  const pkgInputRef = useRef(null);

  useEffect(() => {
    if (!pendingFocusSeq) return;
    let raf1 = 0;
    let raf2 = 0;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (formCardRef.current) {
          formCardRef.current.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }
        const pkgInput =
          pkgInputRef.current || document.getElementById('tb-pkg');
        if (pkgInput) {
          try {
            pkgInput.focus({ preventScroll: true });
          } catch {
            pkgInput.focus();
          }
        }
        setPendingFocusSeq(0);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [pendingFocusSeq]);

  function handleFoundScannedItem({ item, scannedValue, newlyLinked }) {
    if (!item) return;

    setItemName(item.name || '');
    setFormError('');
    setFormSuccess('');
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
    setPendingFocusSeq((n) => n + 1);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const cleanName = itemName.trim();
    if (!cleanName) {
      setFormError('Nama item wajib diisi ya.');
      return;
    }

    const pkgParsed = parseNonNegInt(qtyPkg, 0);
    if (!pkgParsed.ok) {
      setFormError(`Jumlah PKG: ${pkgParsed.error}`);
      return;
    }

    const frcParsed = parseNonNegInt(qtyFrc, 0);
    if (!frcParsed.ok) {
      setFormError(`Jumlah FRC: ${frcParsed.error}`);
      return;
    }

    if (pkgParsed.value === 0 && frcParsed.value === 0) {
      setFormError('Isi jumlah PKG atau FRC minimal 1 ya.');
      return;
    }

    setSaving(true);
    const result = await onAddNote({
      item_name: cleanName,
      qty_pkg: pkgParsed.value,
      qty_frc: frcParsed.value,
      sender: sender.trim() || null,
      ls_number: lsNumber.trim() || null,
      note_date: noteDate || today,
    });
    setSaving(false);

    if (result.error) {
      setFormError(result.error);
      return;
    }

    setItemName('');
    setQtyPkg('');
    setQtyFrc('');
    setSender('');
    setLsNumber('');
    setNoteDate(today);
    setScanFeedback(null);
    setFormSuccess(`Catatan turun barang "${cleanName}" berhasil disimpan.`);
  }

  async function handleDelete(noteId) {
    setListError('');
    setDeletingId(noteId);
    const result = await onDeleteNote(noteId);
    setDeletingId(null);

    if (result.error) {
      setListError(result.error);
      return;
    }

    setConfirmDeleteId(null);
  }

  return (
    <div className="stack-lg">
      <section ref={formCardRef} className="card stack-md">
        <div>
          <h2 className="section-title">Catat Turun Barang</h2>
          <p className="muted-text">
            Catat barang yang baru datang ke gudang biar gampang dicocokkan
            nanti.
          </p>
        </div>

        <BarcodeScanner
          items={items}
          onFoundItem={handleFoundScannedItem}
          onLinkBarcode={onLinkBarcode}
          buttonLabel="Scan Barcode"
          disabled={saving || (loading && items.length === 0)}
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
                      ? 'Barcode ditautkan & dipilih:'
                      : 'Item dari scan terpilih:'}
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
                onClick={() => setScanFeedback(null)}
              >
                Tutup
              </button>
            </div>
          );
        })()}

        {formError && (
          <div className="alert alert-error" role="alert">
            {formError}
          </div>
        )}
        {formSuccess && (
          <div className="alert alert-success" role="status">
            {formSuccess}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-md" noValidate>
          <div className="field">
            <label htmlFor="tb-name">Nama Item *</label>
            <input
              id="tb-name"
              type="text"
              placeholder="Nama barang yang turun"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              disabled={saving}
              required
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="tb-pkg">Jumlah PKG</label>
              <input
                ref={pkgInputRef}
                id="tb-pkg"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="0"
                value={qtyPkg}
                onChange={(e) => setQtyPkg(e.target.value)}
                disabled={saving}
              />
            </div>

            <div className="field">
              <label htmlFor="tb-frc">Jumlah FRC</label>
              <input
                id="tb-frc"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="0"
                value={qtyFrc}
                onChange={(e) => setQtyFrc(e.target.value)}
                disabled={saving}
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="tb-sender">Pengirim</label>
              <input
                id="tb-sender"
                type="text"
                placeholder="Nama supir / pemasok"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                disabled={saving}
              />
            </div>

            <div className="field">
              <label htmlFor="tb-ls">Nomor LS</label>
              <input
                id="tb-ls"
                type="text"
                placeholder="Contoh: LS-1234"
                value={lsNumber}
                onChange={(e) => setLsNumber(e.target.value)}
                disabled={saving}
              />
            </div>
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

          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={saving}
          >
            {saving ? 'Menyimpan...' : 'Simpan Catatan'}
          </button>
        </form>
      </section>

      <section className="stack-sm">
        <div className="section-head">
          <h2 className="section-title">Catatan Terbaru ({notes.length})</h2>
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
        ) : notes.length === 0 ? (
          <div className="card empty-state">
            <p className="empty-title">Belum ada catatan turun barang</p>
            <p className="muted-text">
              Kalau ada barang masuk atau turun dari mobil, langsung catat di
              form atas biar nggak kelupaan.
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            {notes.map((note) => {
              const isConfirming = confirmDeleteId === note.id;
              const isDeleting = deletingId === note.id;

              return (
                <article key={note.id} className="card note-card">
                  <div className="item-card-top">
                    <div className="item-identity">
                      <h3 className="item-name">{note.item_name}</h3>
                      <span className="date-pill">
                        {formatDateID(note.note_date)}
                      </span>
                    </div>
                    <span className="stock-pill num">
                      <strong>
                        {note.qty_pkg} PKG / {note.qty_frc} FRC
                      </strong>
                    </span>
                  </div>

                  <dl className="meta-grid">
                    <div>
                      <dt>Pengirim</dt>
                      <dd>{note.sender || '-'}</dd>
                    </div>
                    <div>
                      <dt>Nomor LS</dt>
                      <dd>{note.ls_number || '-'}</dd>
                    </div>
                  </dl>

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
                        className="btn btn-danger-outline"
                        onClick={() => {
                          setListError('');
                          setConfirmDeleteId(note.id);
                        }}
                      >
                        Hapus Catatan
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
