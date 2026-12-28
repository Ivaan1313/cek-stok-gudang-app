import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { matchScannedBarcode } from '../lib/barcodeMatch';
import { formatPkgFrc, getItemOut } from '../lib/format';

function BarcodeIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <line x1="7" y1="8" x2="7" y2="16" />
      <line x1="10" y1="8" x2="10" y2="16" />
      <line x1="14" y1="8" x2="14" y2="16" />
      <line x1="17" y1="8" x2="17" y2="16" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

export default function BarcodeScanner({
  items,
  onFoundItem,
  onLinkBarcode,
  buttonLabel = 'Scan Barcode',
  compact = false,
  className = '',
  disabled = false,
}) {
  const [open, setOpen] = useState(false);

  // Mode di dalam modal: 'scan' | 'unmatched'
  const [mode, setMode] = useState('scan');

  // State kamera langsung
  const [cameraStatus, setCameraStatus] = useState('idle'); // 'idle' | 'loading' | 'active' | 'error'
  const [cameraError, setCameraError] = useState('');

  // State foto barcode
  const [decodingPhoto, setDecodingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');

  // State input manual
  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState('');

  // State barcode belum terdaftar (tautkan ke item)
  const [unmatchedCode, setUnmatchedCode] = useState('');
  const [linkSearch, setLinkSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState('');

  // Refs untuk stream & pencegahan scan dobel
  const videoRef = useRef(null);
  const photoInputRef = useRef(null);
  const streamRef = useRef(null);
  const controlsRef = useRef(null);
  const decodeModRef = useRef(null);
  const cameraSessionRef = useRef(0);
  const scanLockedRef = useRef(false);
  const lastScanRef = useRef({ value: '', at: 0 });
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const loadDecodeModule = useCallback(async () => {
    if (!decodeModRef.current) {
      decodeModRef.current = await import('../lib/barcodeDecode');
    }
    return decodeModRef.current;
  }, []);

  const stopCamera = useCallback(() => {
    // Naikkan session id agar startCamera yang masih pending langsung batal
    cameraSessionRef.current += 1;

    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // abaikan
      }
      controlsRef.current = null;
    }

    const stream = streamRef.current;
    streamRef.current = null;

    if (decodeModRef.current) {
      decodeModRef.current.stopStreamTracks(stream, videoRef.current);
    } else {
      if (stream && typeof stream.getTracks === 'function') {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // abaikan
          }
        }
      }
      if (videoRef.current) {
        const src = videoRef.current.srcObject;
        if (src && typeof src.getTracks === 'function') {
          for (const track of src.getTracks()) {
            try {
              track.stop();
            } catch {
              // abaikan
            }
          }
        }
        videoRef.current.srcObject = null;
      }
    }

    setCameraStatus((prev) => (prev === 'error' ? prev : 'idle'));
  }, []);

  const closeModal = useCallback(() => {
    if (linking) return;
    stopCamera();
    scanLockedRef.current = false;
    setOpen(false);
    setMode('scan');
    setCameraError('');
    setCameraStatus('idle');
    setPhotoError('');
    setDecodingPhoto(false);
    setManualCode('');
    setManualError('');
    setUnmatchedCode('');
    setLinkSearch('');
    setSelectedItemId(null);
    setConfirmReplace(false);
    setLinkError('');
  }, [linking, stopCamera]);

  const handleDecodedValue = useCallback(
    (rawValue) => {
      const value = String(rawValue ?? '').trim();
      if (!value) return;

      const now = Date.now();
      if (scanLockedRef.current) return;
      if (
        lastScanRef.current.value === value &&
        now - lastScanRef.current.at < 1500
      ) {
        return;
      }

      scanLockedRef.current = true;
      lastScanRef.current = { value, at: now };

      // Selalu hentikan kamera saat hasil scan didapat
      stopCamera();

      const match = matchScannedBarcode(itemsRef.current, value);
      if (match) {
        setOpen(false);
        setMode('scan');
        setCameraError('');
        setPhotoError('');
        setManualCode('');
        setManualError('');
        scanLockedRef.current = false;

        if (onFoundItem) {
          onFoundItem({
            item: match.item,
            scannedValue: value,
            matchedBy: match.matchedBy,
            newlyLinked: false,
          });
        }
        return;
      }

      // Belum terdaftar -> tawarkan tautkan ke item
      setUnmatchedCode(value);
      setLinkSearch('');
      setSelectedItemId(null);
      setConfirmReplace(false);
      setLinkError('');
      setPhotoError('');
      setManualError('');
      setMode('unmatched');
    },
    [onFoundItem, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    const mySession = ++cameraSessionRef.current;
    scanLockedRef.current = false;
    setCameraError('');
    setCameraStatus('loading');

    try {
      const mod = await loadDecodeModule();
      if (cameraSessionRef.current !== mySession) return;

      const stream = await mod.requestRearCameraStream();
      if (cameraSessionRef.current !== mySession) {
        mod.stopStreamTracks(stream, null);
        return;
      }

      streamRef.current = stream;

      const videoEl = videoRef.current;
      if (!videoEl) {
        mod.stopStreamTracks(stream, null);
        streamRef.current = null;
        setCameraStatus('idle');
        return;
      }

      const reader = mod.createLiveReader();
      const controls = await reader.decodeFromStream(
        stream,
        videoEl,
        (result) => {
          if (cameraSessionRef.current !== mySession) return;
          if (scanLockedRef.current) return;
          if (result) {
            const text = result.getText ? String(result.getText()).trim() : '';
            if (text) {
              handleDecodedValue(text);
            }
          }
        }
      );

      if (cameraSessionRef.current !== mySession) {
        try {
          controls.stop();
        } catch {
          // abaikan
        }
        mod.stopStreamTracks(stream, videoEl);
        streamRef.current = null;
        return;
      }

      controlsRef.current = controls;
      setCameraStatus('active');
    } catch (err) {
      if (cameraSessionRef.current !== mySession) return;
      const mod = decodeModRef.current;
      if (mod) {
        mod.stopStreamTracks(streamRef.current, videoRef.current);
      }
      streamRef.current = null;
      setCameraStatus('error');
      setCameraError(
        mod
          ? mod.formatCameraErrorID(err)
          : 'Kamera nggak bisa dibuka (izin ditolak/diblokir browser). Pakai Foto Barcode di bawah aja, itu pakai kamera bawaan HP.'
      );
    }
  }, [handleDecodedValue, loadDecodeModule, stopCamera]);

  // Mulai kamera saat modal dibuka di mode 'scan', hentikan saat tutup/unmount
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, closeModal]);

  useEffect(() => {
    if (open && mode === 'scan') {
      startCamera();
    } else {
      stopCamera();
    }
  }, [open, mode, startCamera, stopCamera]);

  // Pastikan stream kamera selalu mati saat komponen unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  function handleOpenScanner() {
    if (disabled) return;
    scanLockedRef.current = false;
    lastScanRef.current = { value: '', at: 0 };
    setMode('scan');
    setCameraError('');
    setPhotoError('');
    setManualError('');
    setManualCode('');
    setLinkError('');
    setOpen(true);
  }

  function handlePickPhotoClick() {
    if (decodingPhoto) return;
    setPhotoError('');
    // Matikan stream kamera langsung dulu biar nggak bentrok dengan kamera bawaan HP
    stopCamera();
    photoInputRef.current?.click();
  }

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError('');
    setDecodingPhoto(true);
    scanLockedRef.current = false;

    try {
      const mod = await loadDecodeModule();
      const decodedText = await mod.decodeBarcodeFromPhotoFile(file);
      handleDecodedValue(decodedText);
    } catch (err) {
      const techDetail =
        err?.name && err.name !== 'Error'
          ? err.name
          : err?.message
            ? err.message
            : '';
      const suffix = techDetail ? ` (${techDetail})` : '';
      setPhotoError(
        `Barcode di foto nggak kebaca, coba foto lebih dekat dan terang.${suffix}`
      );
    } finally {
      setDecodingPhoto(false);
    }
  }

  function handleManualSubmit(e) {
    e.preventDefault();
    setManualError('');
    const cleaned = manualCode.trim();
    if (!cleaned) {
      setManualError('Ketik dulu kode barcode atau kode itemnya ya.');
      return;
    }
    scanLockedRef.current = false;
    handleDecodedValue(cleaned);
  }

  function handleRescan() {
    scanLockedRef.current = false;
    lastScanRef.current = { value: '', at: 0 };
    setUnmatchedCode('');
    setSelectedItemId(null);
    setConfirmReplace(false);
    setLinkError('');
    setPhotoError('');
    setManualError('');
    setMode('scan');
  }

  const filteredLinkItems = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        (it.code && it.code.toLowerCase().includes(q)) ||
        (it.barcode && it.barcode.toLowerCase().includes(q))
    );
  }, [items, linkSearch]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  const selectedHasDifferentBarcode = Boolean(
    selectedItem &&
      selectedItem.barcode &&
      String(selectedItem.barcode).trim() !== '' &&
      String(selectedItem.barcode).trim() !== unmatchedCode
  );

  async function executeLinkBarcode(item) {
    if (!onLinkBarcode || !item || linking) return;
    setLinkError('');
    setLinking(true);

    const res = await onLinkBarcode(item.id, unmatchedCode);
    setLinking(false);

    if (res?.error) {
      setLinkError(res.error);
      setConfirmReplace(false);
      return;
    }

    const updatedItem = res?.data || { ...item, barcode: unmatchedCode };
    stopCamera();
    scanLockedRef.current = false;
    setOpen(false);
    setMode('scan');
    setUnmatchedCode('');
    setSelectedItemId(null);
    setConfirmReplace(false);
    setLinkError('');

    if (onFoundItem) {
      onFoundItem({
        item: updatedItem,
        scannedValue: unmatchedCode,
        matchedBy: 'linked',
        newlyLinked: true,
      });
    }
  }

  function handleLinkClick() {
    if (!selectedItem || linking) return;
    setLinkError('');

    if (selectedHasDifferentBarcode && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    executeLinkBarcode(selectedItem);
  }

  return (
    <>
      <button
        type="button"
        className={`btn btn-scan ${compact ? 'btn-scan-compact' : 'btn-block'} ${className}`.trim()}
        onClick={handleOpenScanner}
        disabled={disabled}
        aria-label={buttonLabel}
      >
        <BarcodeIcon />
        <span>{buttonLabel}</span>
      </button>

      {open && (
        <div
          className="scanner-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scanner-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeModal();
            }
          }}
        >
          <div className="scanner-modal stack-md">
            <div className="scanner-header">
              <div>
                <h2 id="scanner-modal-title" className="section-title">
                  {mode === 'scan' ? 'Scan Barcode' : 'Barcode Belum Terdaftar'}
                </h2>
                <p className="muted-text small-note">
                  {mode === 'scan'
                    ? 'Bisa pakai kamera langsung atau foto barcode.'
                    : 'Tautkan barcode ini ke item yang sudah ada.'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary scanner-close-btn"
                onClick={closeModal}
                disabled={linking}
              >
                Tutup
              </button>
            </div>

            {mode === 'scan' ? (
              <div className="stack-md">
                {/* Jalur 1: Kamera Langsung */}
                <section className="scanner-section stack-sm">
                  <div className="section-head">
                    <h3 className="scanner-subtitle">1. Kamera Langsung</h3>
                    {cameraStatus === 'active' && (
                      <span className="badge badge-pas">Aktif</span>
                    )}
                  </div>

                  {cameraStatus === 'error' ? (
                    <div className="stack-sm">
                      <div className="alert alert-warn" role="alert">
                        {cameraError}
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-block"
                        onClick={startCamera}
                        disabled={decodingPhoto}
                      >
                        Coba Buka Kamera Lagi
                      </button>
                    </div>
                  ) : (
                    <div className="stack-sm">
                      <div className="scanner-video-wrap">
                        <video
                          ref={videoRef}
                          className="scanner-video"
                          playsInline
                          muted
                          autoPlay
                        />
                        {cameraStatus === 'active' && (
                          <div
                            className="scanner-aim-frame"
                            aria-hidden="true"
                          />
                        )}
                        {cameraStatus === 'loading' && (
                          <div className="scanner-video-overlay">
                            Lagi nyalakan kamera belakang...
                          </div>
                        )}
                        {cameraStatus === 'idle' && (
                          <div className="scanner-video-overlay">
                            Kamera sedang dimatikan.
                          </div>
                        )}
                      </div>

                      {cameraStatus === 'idle' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-block"
                          onClick={startCamera}
                          disabled={decodingPhoto}
                        >
                          Nyalakan Kamera Langsung
                        </button>
                      ) : (
                        <p className="muted-text small-note">
                          Arahkan kamera ke barcode (EAN-13, Code128, atau QR).
                        </p>
                      )}
                    </div>
                  )}
                </section>

                {/* Jalur 2: Foto Barcode */}
                <section className="scanner-section scanner-photo-section stack-sm">
                  <h3 className="scanner-subtitle">2. Foto Barcode</h3>
                  <p className="muted-text small-note">
                    Pakai kamera bawaan HP buat jepret barcode (atau pilih dari
                    galeri). Aman dipakai walau izin kamera browser diblokir.
                  </p>

                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only-input"
                    onChange={handlePhotoChange}
                    disabled={decodingPhoto}
                    aria-label="Foto Barcode"
                  />

                  <button
                    type="button"
                    className="btn btn-scan btn-block"
                    onClick={handlePickPhotoClick}
                    disabled={decodingPhoto}
                  >
                    <CameraIcon />
                    <span>
                      {decodingPhoto
                        ? 'Lagi baca barcode dari foto...'
                        : 'Foto Barcode'}
                    </span>
                  </button>

                  {photoError && (
                    <div className="alert alert-error" role="alert">
                      {photoError}
                    </div>
                  )}
                </section>

                {/* Cadangan terakhir: Input Manual */}
                <form
                  onSubmit={handleManualSubmit}
                  className="scanner-manual-box stack-sm"
                  noValidate
                >
                  <label
                    htmlFor="scanner-manual-input"
                    className="scanner-manual-label"
                  >
                    Atau ketik kode barcode manual:
                  </label>
                  <div className="scanner-manual-row">
                    <input
                      id="scanner-manual-input"
                      type="text"
                      placeholder="Contoh: 8991234567890"
                      value={manualCode}
                      onChange={(e) => {
                        setManualCode(e.target.value);
                        setManualError('');
                      }}
                      disabled={decodingPhoto}
                    />
                    <button
                      type="submit"
                      className="btn btn-secondary scanner-manual-btn"
                      disabled={decodingPhoto}
                    >
                      Cari
                    </button>
                  </div>
                  {manualError && (
                    <p className="scanner-manual-error" role="alert">
                      {manualError}
                    </p>
                  )}
                </form>

                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={closeModal}
                >
                  Batal
                </button>
              </div>
            ) : (
              /* Mode: Barcode belum terdaftar -> tautkan ke item */
              <div className="stack-md">
                <div className="scanner-code-box">
                  <span className="scanner-code-label">Barcode terbaca:</span>
                  <code className="scanner-code-value num">{unmatchedCode}</code>
                </div>

                {items.length === 0 ? (
                  <div className="alert alert-info">
                    Belum ada item terdaftar. Tutup dulu lalu tambah item di tab
                    Item ya.
                  </div>
                ) : (
                  <>
                    <p className="muted-text">
                      Barcode ini belum nyambung ke item mana pun. Pilih item
                      yang sesuai biar besok tinggal scan langsung ketemu.
                    </p>

                    <div className="field">
                      <label htmlFor="scanner-link-search">Cari Item</label>
                      <input
                        id="scanner-link-search"
                        type="search"
                        placeholder="Ketik nama atau kode item..."
                        value={linkSearch}
                        onChange={(e) => setLinkSearch(e.target.value)}
                        disabled={linking}
                      />
                    </div>

                    <div
                      className="scanner-item-list"
                      role="listbox"
                      aria-label="Pilih item untuk ditautkan"
                    >
                      {filteredLinkItems.length === 0 ? (
                        <div className="scanner-item-empty muted-text">
                          Item nggak ketemu. Coba kata kunci lain.
                        </div>
                      ) : (
                        filteredLinkItems.map((it) => {
                          const isSelected = it.id === selectedItemId;
                          const itemOut = getItemOut(
                            it.sys_pkg,
                            it.sys_frc,
                            it.avail_pkg,
                            it.avail_frc
                          );
                          return (
                            <button
                              key={it.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              className={`scanner-item-option ${
                                isSelected ? 'selected' : ''
                              }`}
                              onClick={() => {
                                setSelectedItemId(it.id);
                                setConfirmReplace(false);
                                setLinkError('');
                              }}
                              disabled={linking}
                            >
                              <div className="scanner-item-option-head">
                                <span className="scanner-item-option-name">
                                  {it.name}
                                </span>
                                {isSelected && (
                                  <span className="badge badge-pas">
                                    Dipilih
                                  </span>
                                )}
                              </div>
                              <div className="scanner-item-option-meta">
                                {it.code && (
                                  <span className="code-pill">{it.code}</span>
                                )}
                                <span className="muted-text small-note num">
                                  OnHand:{' '}
                                  {formatPkgFrc(it.sys_pkg, it.sys_frc, true)} ·
                                  Avail:{' '}
                                  {formatPkgFrc(
                                    it.avail_pkg,
                                    it.avail_frc,
                                    true
                                  )}{' '}
                                  · Keluar:{' '}
                                  {formatPkgFrc(itemOut.pkg, itemOut.frc, true)}{' '}
                                  (PKG/FRC)
                                </span>
                              </div>
                              {it.barcode && (
                                <div className="scanner-item-existing-bc">
                                  Sudah ada barcode:{' '}
                                  <strong className="num">{it.barcode}</strong>
                                </div>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>

                    {linkError && (
                      <div className="alert alert-error" role="alert">
                        {linkError}
                      </div>
                    )}

                    {confirmReplace && selectedItem && (
                      <div
                        className="alert alert-warn stack-sm"
                        role="alert"
                      >
                        <div>
                          <strong>Konfirmasi ganti barcode</strong>
                          <div>
                            Item <strong>{selectedItem.name}</strong> sudah
                            punya barcode{' '}
                            <strong className="num">
                              {selectedItem.barcode}
                            </strong>
                            . Yakin mau diganti jadi{' '}
                            <strong className="num">{unmatchedCode}</strong>?
                          </div>
                        </div>
                        <div className="btn-row">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setConfirmReplace(false)}
                            disabled={linking}
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            className="btn btn-scan"
                            onClick={() => executeLinkBarcode(selectedItem)}
                            disabled={linking}
                          >
                            {linking ? 'Menyimpan...' : 'Ya, Ganti'}
                          </button>
                        </div>
                      </div>
                    )}

                    {!confirmReplace && (
                      <button
                        type="button"
                        className="btn btn-scan btn-block"
                        onClick={handleLinkClick}
                        disabled={!selectedItem || linking}
                      >
                        {linking
                          ? 'Menautkan barcode...'
                          : 'Tautkan Barcode ke Item Ini'}
                      </button>
                    )}
                  </>
                )}

                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleRescan}
                    disabled={linking}
                  >
                    Scan Ulang
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeModal}
                    disabled={linking}
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
