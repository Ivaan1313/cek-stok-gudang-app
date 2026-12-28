import React, { useEffect, useMemo, useRef } from 'react';
import {
  formatDateID,
  formatGrupLabel,
  formatTimestampID,
} from '../lib/format';
import { animateModalEnter, animateStaggerList } from '../lib/gsapMotion';
import {
  ACTION_LABELS,
  buildItemChangeHistory,
} from '../lib/stockHistory';

export default function ItemHistoryModal({
  item,
  localHistory = [],
  checks = [],
  userEmail = 'Pengguna',
  onClose,
}) {
  const backdropRef = useRef(null);
  const cardRef = useRef(null);

  useEffect(() => {
    if (!item) return undefined;
    const cleanupModal = animateModalEnter(backdropRef.current, cardRef.current);
    const cleanupList = animateStaggerList(cardRef.current, '.history-entry', {
      y: 8,
      stagger: 0.03,
    });
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cleanupModal();
      cleanupList();
      window.removeEventListener('keydown', onKey);
    };
  }, [item, onClose]);

  const entries = useMemo(() => {
    if (!item) return [];
    return buildItemChangeHistory({
      itemId: item.id,
      localHistory,
      checks,
      actorFallback: userEmail,
    });
  }, [item, localHistory, checks, userEmail]);

  if (!item) return null;

  return (
    <div
      ref={backdropRef}
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-history-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={cardRef} className="modal-card stack-md">
        <div className="modal-header">
          <div className="stack-xs" style={{ gap: 4 }}>
            <h2 id="item-history-modal-title" className="section-title">
              Riwayat Perubahan Stok
            </h2>
            <div style={{ fontWeight: 700, color: 'var(--text-strong)' }}>
              {item.name}
            </div>
            <div className="row-detail-meta">
              {item.code && <span className="code-pill">Kode: {item.code}</span>}
              <span className="grup-pill">{formatGrupLabel(item.grup)}</span>
              <span className="stock-pill-inline num">
                Saat ini: {item.sys_pkg ?? 0} PKG · {item.sys_frc ?? 0} FRC
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
          >
            Tutup
          </button>
        </div>

        {entries.length === 0 ? (
          <div className="empty-state">
            <p className="empty-title">Belum ada riwayat perubahan</p>
            <p className="muted-text small-note">
              Setiap cek stok fisik, edit stok, atau import data untuk barang
              ini akan otomatis tercatat di sini lengkap dengan waktu, pelaku,
              dan perubahan angka PKG/FRC.
            </p>
          </div>
        ) : (
          <div className="history-timeline">
            {entries.map((entry) => {
              const hasFrom =
                entry.fromPkg !== null &&
                entry.fromPkg !== undefined &&
                entry.fromFrc !== null &&
                entry.fromFrc !== undefined;

              const timeLabel = entry.dateOnly
                ? formatDateID(entry.dateOnly)
                : formatTimestampID(entry.timestamp);

              return (
                <div key={entry.id} className="history-entry">
                  <div className="history-entry-head">
                    <span className="history-entry-action">
                      {ACTION_LABELS[entry.action] || 'Perubahan Stok'}
                    </span>
                    <span className="history-entry-time num">{timeLabel}</span>
                  </div>

                  <div className="history-entry-change num">
                    {hasFrom ? (
                      <>
                        <span>
                          {entry.fromPkg} PKG · {entry.fromFrc} FRC
                        </span>
                        <span className="history-arrow" aria-hidden="true">
                          →
                        </span>
                        <span>
                          {entry.toPkg} PKG · {entry.toFrc} FRC
                        </span>
                      </>
                    ) : (
                      <span>
                        Stok awal: {entry.toPkg} PKG · {entry.toFrc} FRC
                      </span>
                    )}
                  </div>

                  <div className="history-entry-actor">
                    Oleh: <strong>{entry.actor || userEmail}</strong>
                    {entry.note ? ` · ${entry.note}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
