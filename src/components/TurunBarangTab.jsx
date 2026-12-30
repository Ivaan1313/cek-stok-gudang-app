import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDateID,
  formatPkgFrc,
  getItemOut,
  parseNonNegInt,
} from '../lib/format';
import { getIsiPerPkg } from '../lib/isiPerPkg';
import { compressImageToJpeg, formatFileSizeID } from '../lib/imageCompress';
import {
  findExistingDraftIndex,
  getHeaderWarnings,
  groupTurunBarangNotes,
  matchItemByName,
  validateTurunBarangBatch,
} from '../lib/turunBarang';
import { useSessionCollapseMap } from '../lib/collapseStorage';
import { scrollToItemVerified } from '../lib/scrollToItem';
import BarcodeScanner from './BarcodeScanner';
import CollapsibleSection from './CollapsibleSection';

const COLLAPSE_STORAGE_KEY = 'cek-stok:collapse:turun-barang';

function CameraIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function GroupFotoPreview({
  fotoPath,
  lsLabel,
  entry,
  onEnsureLoad,
  onRetry,
  onImgError,
  onOpen,
}) {
  useEffect(() => {
    if (fotoPath) {
      onEnsureLoad(fotoPath);
    }
  }, [fotoPath, onEnsureLoad]);

  if (!entry || entry.status === 'loading') {
    return (
      <div className="tb-foto-placeholder" role="status">
        <span className="muted-text small-note">Memuat foto bukti…</span>
      </div>
    );
  }

  if (entry.status === 'error' || !entry.url) {
    return (
      <div className="tb-foto-placeholder tb-foto-placeholder-error">
        <span className="small-note">Foto bukti tidak dapat dimuat.</span>
        <button
          type="button"
          className="btn btn-secondary tb-foto-retry-btn"
          onClick={() => onRetry(fotoPath)}
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="tb-group-foto-btn"
      onClick={() => onOpen(entry.url)}
      aria-label={`Buka foto bukti ${lsLabel}`}
    >
      <img
        src={entry.url}
        alt={`Foto bukti ${lsLabel}`}
        width={60}
        height={60}
        loading="lazy"
        className="tb-photo-thumb-img"
        onError={() => onImgError(fotoPath)}
      />
      <span className="tb-group-foto-caption">
        <span className="tb-group-foto-title">Foto Bukti</span>
        <span className="muted-text small-note">Ketuk untuk perbesar</span>
      </span>
    </button>
  );
}

function FotoLightboxModal({ photo, onClose }) {
  const closeBtnRef = useRef(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photo?.url]);

  useEffect(() => {
    if (!photo) return undefined;

    const prevOverflow = document.body.style.overflow;
    const prevFocused = document.activeElement;
    document.body.style.overflow = 'hidden';

    if (closeBtnRef.current) {
      try {
        closeBtnRef.current.focus({ preventScroll: true });
      } catch {
        closeBtnRef.current.focus();
      }
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (prevFocused && typeof prevFocused.focus === 'function') {
        try {
          prevFocused.focus({ preventScroll: true });
        } catch {
          // abaikan bila elemen fokus sebelumnya sudah hilang
        }
      }
    };
  }, [photo, onClose]);

  if (!photo) return null;

  return (
    <div
      className="tb-photo-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tb-photo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="tb-photo-modal stack-sm">
        <div className="tb-photo-modal-head">
          <div className="tb-photo-modal-ident">
            <h3 id="tb-photo-modal-title" className="tb-photo-modal-title">
              {photo.title || 'Foto Bukti'}
            </h3>
            {photo.subtitle && (
              <p className="muted-text small-note">{photo.subtitle}</p>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-primary tb-photo-modal-close"
            onClick={onClose}
          >
            Tutup
          </button>
        </div>

        <div className="tb-photo-modal-stage">
          {imgFailed ? (
            <div className="tb-photo-modal-fallback">
              <p className="muted-text">
                Foto tidak dapat ditampilkan. Tutup lalu coba muat ulang.
              </p>
            </div>
          ) : (
            <img
              src={photo.url}
              alt={`Foto bukti ${photo.title || 'turun barang'}`}
              className="tb-photo-modal-img"
              onError={() => setImgFailed(true)}
            />
          )}
        </div>

        {photo.catatan && (
          <div className="tb-group-note">
            <span className="tb-group-note-label">Catatan</span>
            <p className="tb-group-note-text">{photo.catatan}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TurunBarangTab({
  items = [],
  notes = [],
  today,
  loading,
  onAddNotes,
  onDeleteNote,
  onLinkBarcode,
  onUploadFoto,
  onGetFotoUrl,
}) {
  // Header form (Nomor LS, pengirim, tanggal dipertahankan sesudah simpan berhasil)
  const [lsNumber, setLsNumber] = useState('');
  const [sender, setSender] = useState('');
  const [noteDate, setNoteDate] = useState(today);
  const [catatan, setCatatan] = useState('');

  // State foto bukti draft (opsional)
  const [photoDraft, setPhotoDraft] = useState(null);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [photoError, setPhotoError] = useState('');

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

  // State simpan batch ('uploading' | 'saving' | null)
  const [savingStage, setSavingStage] = useState(null);
  const [formError, setFormError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // State hapus riwayat (inline confirmation)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [listError, setListError] = useState('');

  // Cache signed URL foto riwayat (dimuat malas per grup) & modal foto besar
  const [signedUrlMap, setSignedUrlMap] = useState({});
  const [activePhotoModal, setActivePhotoModal] = useState(null);

  const saving = savingStage !== null;
  const collapse = useSessionCollapseMap(COLLAPSE_STORAGE_KEY);

  const formSectionRef = useRef(null);
  const lsInputRef = useRef(null);
  const photoInputRef = useRef(null);
  const photoPreviewUrlRef = useRef(null);
  const mountedRef = useRef(true);
  const inFlightFotoRef = useRef(new Set());
  const signedUrlMapRef = useRef(signedUrlMap);
  const draftSeqRef = useRef(0);
  const focusSeqRef = useRef(0);
  const rowRefs = useRef(new Map());
  const pkgInputRefs = useRef(new Map());

  useEffect(() => {
    signedUrlMapRef.current = signedUrlMap;
  }, [signedUrlMap]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (photoPreviewUrlRef.current) {
        URL.revokeObjectURL(photoPreviewUrlRef.current);
        photoPreviewUrlRef.current = null;
      }
    };
  }, []);

  // Fokus otomatis & scroll ke baris item (baru ditambah / sudah ada / error)
  useEffect(() => {
    if (!pendingFocus || !pendingFocus.key) return undefined;
    const { key, select } = pendingFocus;
    // Scroll terverifikasi: tunggu layout menetap, lalu pastikan baris
    // dan input jumlah benar-benar terlihat (lihat lib/scrollToItem).
    const cancelScroll = scrollToItemVerified(
      () => rowRefs.current.get(key),
      () => pkgInputRefs.current.get(key)
    );
    const selectTimer = setTimeout(() => {
      const pkgInput = pkgInputRefs.current.get(key);
      if (select && pkgInput && typeof pkgInput.select === 'function') {
        try {
          pkgInput.select();
        } catch {
          // abaikan bila input tidak mendukung select
        }
      }
    }, 720);
    // pendingFocus tidak dikosongkan di sini agar cleanup tidak
    // membatalkan timer scroll; permintaan berikutnya objek baru.
    return () => {
      cancelScroll();
      clearTimeout(selectTimer);
    };
  }, [pendingFocus]);

  useEffect(() => {
    if (!highlightedRow) return;
    const timer = setTimeout(() => {
      setHighlightedRow(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [highlightedRow]);

  const loadSignedUrl = useCallback(
    async (fotoPath, { force = false } = {}) => {
      const cleanPath = String(fotoPath ?? '').trim();
      if (!cleanPath || !onGetFotoUrl) return;

      const existing = signedUrlMapRef.current[cleanPath];
      if (
        !force &&
        existing &&
        (existing.status === 'ready' || existing.status === 'loading')
      ) {
        return;
      }
      if (inFlightFotoRef.current.has(cleanPath)) return;

      inFlightFotoRef.current.add(cleanPath);
      setSignedUrlMap((prev) => ({
        ...prev,
        [cleanPath]: { status: 'loading' },
      }));

      try {
        const res = await onGetFotoUrl(cleanPath);
        if (!mountedRef.current) return;

        if (res?.signedUrl) {
          setSignedUrlMap((prev) => ({
            ...prev,
            [cleanPath]: { status: 'ready', url: res.signedUrl },
          }));
        } else {
          setSignedUrlMap((prev) => ({
            ...prev,
            [cleanPath]: {
              status: 'error',
              error: res?.error || 'Gagal memuat foto bukti.',
            },
          }));
        }
      } catch {
        if (!mountedRef.current) return;
        setSignedUrlMap((prev) => ({
          ...prev,
          [cleanPath]: {
            status: 'error',
            error: 'Gagal memuat foto bukti.',
          },
        }));
      } finally {
        inFlightFotoRef.current.delete(cleanPath);
      }
    },
    [onGetFotoUrl]
  );

  const handleEnsureSignedUrl = useCallback(
    (fotoPath) => {
      loadSignedUrl(fotoPath, { force: false });
    },
    [loadSignedUrl]
  );

  const handleRetrySignedUrl = useCallback(
    (fotoPath) => {
      loadSignedUrl(fotoPath, { force: true });
    },
    [loadSignedUrl]
  );

  const handleSignedImageError = useCallback((fotoPath) => {
    const cleanPath = String(fotoPath ?? '').trim();
    if (!cleanPath) return;
    setSignedUrlMap((prev) => ({
      ...prev,
      [cleanPath]: {
        status: 'error',
        error: 'Foto tidak dapat ditampilkan.',
      },
    }));
  }, []);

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

  function replacePhotoDraft(nextDraft) {
    if (photoPreviewUrlRef.current) {
      URL.revokeObjectURL(photoPreviewUrlRef.current);
      photoPreviewUrlRef.current = null;
    }
    if (nextDraft?.previewUrl) {
      photoPreviewUrlRef.current = nextDraft.previewUrl;
    }
    setPhotoDraft(nextDraft);
  }

  function handleTriggerPhotoPicker() {
    if (saving || photoProcessing) return;
    setPhotoError('');
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
      photoInputRef.current.click();
    }
  }

  async function handlePhotoFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError('');
    setUploadError('');
    setFormError('');
    setFormSuccess('');
    setPhotoProcessing(true);

    try {
      const compressed = await compressImageToJpeg(file);
      if (!mountedRef.current) {
        URL.revokeObjectURL(compressed.previewUrl);
        return;
      }
      replacePhotoDraft({
        ...compressed,
        uploadedPath: null,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      setPhotoError(
        err?.message || 'Gagal memproses foto. Coba pilih foto lain.'
      );
    } finally {
      if (mountedRef.current) {
        setPhotoProcessing(false);
      }
    }
  }

  function handleRemovePhotoDraft() {
    if (saving || photoProcessing) return;
    replacePhotoDraft(null);
    setPhotoError('');
    setUploadError('');
  }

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
    setUploadError('');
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

  async function handleSaveAll(options = {}) {
    const skipPhoto = Boolean(options?.skipPhoto);
    setFormError('');
    setUploadError('');
    setFormSuccess('');

    // Validasi item & header dulu sebelum upload foto agar tidak ada upload sia-sia
    const preValidation = validateTurunBarangBatch(
      draftItems,
      {
        lsNumber,
        sender,
        noteDate,
        catatan,
        fotoPath: null,
      },
      today
    );

    if (!preValidation.ok) {
      setRowErrors(preValidation.rowErrors);
      setFormError(preValidation.error);

      if (preValidation.invalidRows.length > 0) {
        const firstBadKey = preValidation.invalidRows[0].key;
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

    let resolvedFotoPath = null;
    const hadPendingPhoto = Boolean(photoDraft?.blob);

    if (!skipPhoto && hadPendingPhoto) {
      if (photoDraft.uploadedPath) {
        resolvedFotoPath = photoDraft.uploadedPath;
      } else {
        if (!onUploadFoto) {
          setUploadError('Handler upload foto belum terhubung.');
          return;
        }

        setSavingStage('uploading');
        const uploadRes = await onUploadFoto(photoDraft.blob);

        if (!mountedRef.current) return;

        if (uploadRes?.error || !uploadRes?.path) {
          setSavingStage(null);
          setUploadError(
            uploadRes?.error || 'Upload foto bukti gagal karena gangguan jaringan.'
          );
          return;
        }

        resolvedFotoPath = uploadRes.path;
        setPhotoDraft((prev) =>
          prev ? { ...prev, uploadedPath: resolvedFotoPath } : prev
        );
      }
    }

    const finalValidation = validateTurunBarangBatch(
      draftItems,
      {
        lsNumber,
        sender,
        noteDate,
        catatan,
        fotoPath: resolvedFotoPath,
      },
      today
    );

    if (!finalValidation.ok) {
      setSavingStage(null);
      setFormError(finalValidation.error);
      return;
    }

    setSavingStage('saving');
    const result = await onAddNotes(finalValidation.payloads);
    if (!mountedRef.current) return;
    setSavingStage(null);

    if (result?.error) {
      setFormError(result.error);
      return;
    }

    setDraftItems([]);
    setRowErrors({});
    setManualItemName('');
    setManualError('');
    setCatatan('');
    setPhotoError('');
    setUploadError('');
    replacePhotoDraft(null);
    setItemBanner(null);
    setHighlightedRow(null);

    const cleanLs = lsNumber.trim();
    const lsPart = cleanLs ? ` (${cleanLs})` : '';
    const photoNote =
      skipPhoto && hadPendingPhoto
        ? ' (tanpa foto)'
        : resolvedFotoPath
          ? ' + foto bukti'
          : '';
    setFormSuccess(
      `${finalValidation.totals.itemCount} item${lsPart} tersimpan${photoNote} · Total ${formatPkgFrc(
        finalValidation.totals.totalPkg,
        finalValidation.totals.totalFrc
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

  const saveButtonText =
    savingStage === 'uploading'
      ? 'Mengupload foto…'
      : savingStage === 'saving'
        ? 'Menyimpan…'
        : draftItems.length > 0
          ? `Simpan Semua (${draftItems.length} item)`
          : 'Simpan Semua';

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
                ? ` · ${draftItems.length} item (${draftTotals.totalPkg} PKG · ${draftTotals.totalFrc} FRC)`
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
                onClick={() => handleSaveAll({ skipPhoto: false })}
                disabled={saving || photoProcessing}
              >
                {saving ? '…' : `Simpan (${draftItems.length})`}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Layout responsif: 1 kolom di mobile, 2 kolom penuh di desktop */}
      <div className="turun-desktop-grid">
      {/* Form header LS/pengirim/tanggal ringkas + catatan & foto opsional + daftar item terpilih */}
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

        <div className="field">
          <label htmlFor="tb-catatan">
            Catatan <span className="field-optional">(opsional)</span>
          </label>
          <textarea
            id="tb-catatan"
            rows={2}
            className="tb-note-textarea"
            placeholder="toko tutup / barang rusak / kurang naik"
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            disabled={saving}
          />
        </div>

        <div className="field tb-photo-field">
          <label htmlFor="tb-foto-input">
            Foto Bukti <span className="field-optional">(opsional)</span>
          </label>
          <input
            ref={photoInputRef}
            id="tb-foto-input"
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only-input"
            onChange={handlePhotoFileChange}
            disabled={saving || photoProcessing}
          />

          {!photoDraft ? (
            <button
              type="button"
              className="btn btn-secondary btn-block tb-photo-pick-btn"
              onClick={handleTriggerPhotoPicker}
              disabled={saving || photoProcessing}
            >
              <CameraIcon />
              <span>
                {photoProcessing
                  ? 'Memproses foto…'
                  : 'Pilih / Ambil Foto Bukti'}
              </span>
            </button>
          ) : (
            <div className="tb-photo-preview-card">
              <button
                type="button"
                className="tb-photo-thumb-trigger"
                onClick={() =>
                  setActivePhotoModal({
                    url: photoDraft.previewUrl,
                    title: lsNumber.trim() || 'Pratinjau Foto Bukti',
                    subtitle: `${formatFileSizeID(photoDraft.sizeBytes)} · ${photoDraft.width}×${photoDraft.height} px`,
                    catatan: catatan.trim(),
                  })
                }
                aria-label="Perbesar pratinjau foto bukti"
                disabled={saving}
              >
                <img
                  src={photoDraft.previewUrl}
                  alt="Pratinjau foto bukti turun barang"
                  width={68}
                  height={68}
                  className="tb-photo-thumb-img"
                />
              </button>

              <div className="tb-photo-meta">
                <span className="tb-photo-status">
                  Foto dikompres otomatis &amp; siap diupload
                </span>
                <span className="muted-text small-note num">
                  {photoDraft.savedPercent > 0 && photoDraft.originalSizeBytes
                    ? `${formatFileSizeID(photoDraft.originalSizeBytes)} → ${formatFileSizeID(photoDraft.sizeBytes)} (hemat ${photoDraft.savedPercent}%)`
                    : formatFileSizeID(photoDraft.sizeBytes)}{' '}
                  · {photoDraft.width}×{photoDraft.height} px
                </span>
                <div className="tb-photo-actions">
                  <button
                    type="button"
                    className="btn btn-secondary tb-photo-action-btn"
                    onClick={handleTriggerPhotoPicker}
                    disabled={saving || photoProcessing}
                  >
                    {photoProcessing ? 'Memproses…' : 'Ganti'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline tb-photo-action-btn"
                    onClick={handleRemovePhotoDraft}
                    disabled={saving || photoProcessing}
                  >
                    Hapus
                  </button>
                </div>
              </div>
            </div>
          )}

          {photoError && (
            <div className="alert alert-error" role="alert">
              {photoError}
            </div>
          )}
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
                  itemBanner.stockMeta.availFrc,
                  getIsiPerPkg(itemBanner.code)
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
                      Komputer:{' '}
                      <strong>
                        {itemBanner.stockMeta.sysPkg} PKG ·{' '}
                        {itemBanner.stockMeta.sysFrc} FRC
                      </strong>
                      {' · '}Available:{' '}
                      <strong>
                        {itemBanner.stockMeta.availPkg} PKG ·{' '}
                        {itemBanner.stockMeta.availFrc} FRC
                      </strong>
                      {' · '}Keluar:{' '}
                      <strong>
                        {scanOut.pkg} PKG · {scanOut.frc} FRC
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
                  {draftTotals.totalPkg} PKG · {draftTotals.totalFrc} FRC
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

        {uploadError && (
          <div
            className="alert alert-error tb-upload-error-panel stack-xs"
            role="alert"
          >
            <div className="stack-xs">
              <strong>Foto bukti gagal diupload. Item belum tersimpan.</strong>
              <p className="small-note">
                Daftar item dan catatan kamu masih aman di form. Kamu bisa coba
                upload lagi atau langsung simpan tanpa foto.
              </p>
              <p className="small-note tb-upload-error-detail">{uploadError}</p>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleSaveAll({ skipPhoto: false })}
                disabled={saving || photoProcessing}
              >
                Coba Lagi
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleSaveAll({ skipPhoto: true })}
                disabled={saving || photoProcessing}
              >
                Simpan Tanpa Foto
              </button>
            </div>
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
          onClick={() => handleSaveAll({ skipPhoto: false })}
          disabled={saving || photoProcessing}
        >
          {saveButtonText}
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
              const groupBaseSubtitle = [
                formatDateID(group.noteDate),
                group.sender || null,
              ]
                .filter(Boolean)
                .join(' · ');
              const groupSubtitle = [
                groupBaseSubtitle,
                group.fotoPath ? 'Foto' : null,
                group.catatan ? 'Catatan' : null,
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
                      {group.totalPkg} PKG · {group.totalFrc} FRC
                    </span>
                  }
                  count={group.itemCount}
                  variant="default"
                  open={isOpen}
                  onToggle={() => collapse.toggle(group.key, isOpen)}
                >
                  {(group.catatan || group.fotoPath) && (
                    <div className="tb-group-meta stack-xs">
                      {group.catatan && (
                        <div className="tb-group-note">
                          <span className="tb-group-note-label">Catatan</span>
                          <p className="tb-group-note-text">{group.catatan}</p>
                        </div>
                      )}

                      {group.fotoPath && (
                        <GroupFotoPreview
                          fotoPath={group.fotoPath}
                          lsLabel={group.lsLabel}
                          entry={signedUrlMap[group.fotoPath]}
                          onEnsureLoad={handleEnsureSignedUrl}
                          onRetry={handleRetrySignedUrl}
                          onImgError={handleSignedImageError}
                          onOpen={(url) =>
                            setActivePhotoModal({
                              url,
                              title: group.lsLabel,
                              subtitle: groupBaseSubtitle,
                              catatan: group.catatan,
                            })
                          }
                        />
                      )}
                    </div>
                  )}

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
                              <span className="row-stock-pair num">
                                <span className="stock-unit-box">
                                  <span className="stock-unit-num">
                                    {note.qty_pkg}
                                  </span>
                                  <span className="stock-unit-lbl">PKG</span>
                                </span>
                                <span className="stock-unit-box">
                                  <span className="stock-unit-num">
                                    {note.qty_frc}
                                  </span>
                                  <span className="stock-unit-lbl">FRC</span>
                                </span>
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

      <FotoLightboxModal
        photo={activePhotoModal}
        onClose={() => setActivePhotoModal(null)}
      />
    </div>
  );
}
