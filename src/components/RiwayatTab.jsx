import React, { useMemo, useState } from 'react';
import { formatDateID, getCheckStatus } from '../lib/format';

export default function RiwayatTab({ checks, itemsById, loading }) {
  const [filter, setFilter] = useState('all'); // 'all' | 'diff' | 'pas'

  const groupedByDate = useMemo(() => {
    const filtered = checks.filter((chk) => {
      if (filter === 'all') return true;
      const status = getCheckStatus(
        chk.phys_pkg,
        chk.phys_frc,
        chk.sys_pkg,
        chk.sys_frc
      );
      return filter === 'diff' ? status.hasDiff : !status.hasDiff;
    });

    const groups = [];
    const map = new Map();

    for (const chk of filtered) {
      const dateKey = String(chk.check_date || '').slice(0, 10);
      if (!map.has(dateKey)) {
        const group = { date: dateKey, rows: [] };
        map.set(dateKey, group);
        groups.push(group);
      }
      map.get(dateKey).rows.push(chk);
    }

    groups.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return groups;
  }, [checks, filter]);

  return (
    <div className="stack-lg">
      <section className="card stack-sm">
        <h2 className="section-title">Riwayat Cek Stok</h2>
        <p className="muted-text">
          Rekap hasil cek dari tanggal paling baru. Angka pakai format PKG/FRC.
        </p>

        {checks.length > 0 && (
          <div
            className="segmented"
            role="tablist"
            aria-label="Filter riwayat"
            style={{
              '--active-index': filter === 'all' ? 0 : filter === 'diff' ? 1 : 2,
              '--segment-count': 3,
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`segmented-btn ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              Semua ({checks.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'diff'}
              className={`segmented-btn ${filter === 'diff' ? 'active' : ''}`}
              onClick={() => setFilter('diff')}
            >
              Selisih
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'pas'}
              className={`segmented-btn ${filter === 'pas' ? 'active' : ''}`}
              onClick={() => setFilter('pas')}
            >
              Pas
            </button>
          </div>
        )}
      </section>

      {loading && checks.length === 0 ? (
        <div className="card empty-state">
          <p className="muted-text">Lagi ambil riwayat cek stok...</p>
        </div>
      ) : checks.length === 0 ? (
        <div className="card empty-state">
          <p className="empty-title">Belum ada riwayat cek</p>
          <p className="muted-text">
            Setiap stok yang kamu simpan di tab Hari Ini bakal tercatat rapi di
            sini.
          </p>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="card empty-state">
          <p className="empty-title">
            {filter === 'diff'
              ? 'Tidak ada catatan selisih'
              : 'Belum ada catatan yang pas'}
          </p>
          <p className="muted-text">
            {filter === 'diff'
              ? 'Semua cek stok yang tersimpan hasilnya pas.'
              : 'Coba ganti filter ke Semua buat lihat semua riwayat.'}
          </p>
        </div>
      ) : (
        <div className="stack-lg">
          {groupedByDate.map((group) => (
            <section key={group.date} className="stack-sm">
              <div className="history-date-head">
                <h3 className="history-date-title">
                  {formatDateID(group.date)}
                </h3>
                <span className="muted-text">{group.rows.length} cek</span>
              </div>

              <div className="stack-sm">
                {group.rows.map((chk) => {
                  const item = itemsById.get(chk.item_id);
                  const status = getCheckStatus(
                    chk.phys_pkg,
                    chk.phys_frc,
                    chk.sys_pkg,
                    chk.sys_frc
                  );

                  return (
                    <article key={chk.id} className="card history-card">
                      <div className="history-top">
                        <div>
                          <div className="history-date-sub">
                            {formatDateID(chk.check_date)}
                          </div>
                          <h4 className="item-name">
                            {item ? item.name : 'Item sudah dihapus'}
                          </h4>
                          {item?.code && (
                            <span className="code-pill">{item.code}</span>
                          )}
                        </div>
                        <span className={`badge badge-${status.type}`}>
                          {status.label}
                        </span>
                      </div>

                      <div className="compare-grid num">
                        <div className="compare-box">
                          <span className="compare-label">Komputer</span>
                          <strong>
                            {chk.sys_pkg} PKG / {chk.sys_frc} FRC
                          </strong>
                        </div>
                        <div className="compare-box">
                          <span className="compare-label">Fisik</span>
                          <strong>
                            {chk.phys_pkg} PKG / {chk.phys_frc} FRC
                          </strong>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
