import React, { useMemo, useState } from 'react';
import {
  formatDateID,
  formatGrupShort,
  getCheckStatus,
  getStatusShortLabel,
} from '../lib/format';
import { useSessionCollapseMap } from '../lib/collapseStorage';
import CollapsibleSection, {
  ChevronIcon,
  SmoothCollapse,
} from './CollapsibleSection';
import LaporanSection from './LaporanSection';
import ItemHistoryModal from './ItemHistoryModal';
import { ClockHistoryIcon } from './NavIcons';

const COLLAPSE_STORAGE_KEY = 'cek-stok:collapse:riwayat';

export default function RiwayatTab({
  checks,
  items = [],
  itemsById,
  turunBarang = [],
  stockHistory = [],
  userEmail = 'Pengguna',
  today,
  loading,
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'diff' | 'pas'
  const [openCheckId, setOpenCheckId] = useState(null);
  const [historyItem, setHistoryItem] = useState(null);

  const collapse = useSessionCollapseMap(COLLAPSE_STORAGE_KEY);
  const isLaporanOpen = collapse.getOpen('__laporan__', false);

  const filterCounts = useMemo(() => {
    let diff = 0;
    let pas = 0;
    for (const chk of checks) {
      const status = getCheckStatus(
        chk.phys_pkg,
        chk.phys_frc,
        chk.sys_pkg,
        chk.sys_frc
      );
      if (status.hasDiff) diff += 1;
      else pas += 1;
    }
    return { all: checks.length, diff, pas };
  }, [checks]);

  const groupedByDate = useMemo(() => {
    const groups = [];
    const map = new Map();

    for (const chk of checks) {
      const status = getCheckStatus(
        chk.phys_pkg,
        chk.phys_frc,
        chk.sys_pkg,
        chk.sys_frc
      );
      if (filter === 'diff' && !status.hasDiff) continue;
      if (filter === 'pas' && status.hasDiff) continue;

      const dateKey = String(chk.check_date || '').slice(0, 10);
      if (!map.has(dateKey)) {
        const group = { date: dateKey, rows: [], diffCount: 0, pasCount: 0 };
        map.set(dateKey, group);
        groups.push(group);
      }
      const grp = map.get(dateKey);
      grp.rows.push({ chk, status });
      if (status.hasDiff) grp.diffCount += 1;
      else grp.pasCount += 1;
    }

    groups.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return groups;
  }, [checks, filter]);

  return (
    <div className="tab-view">
      {/* Sticky bar: filter Semua / Selisih / Pas */}
      {checks.length > 0 && (
        <div className="tab-sticky-bar">
          <div
            className="segmented"
            role="tablist"
            aria-label="Filter riwayat"
            style={{ '--segment-count': 3 }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`segmented-btn ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              Semua (<span className="num">{filterCounts.all}</span>)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'diff'}
              className={`segmented-btn ${filter === 'diff' ? 'active' : ''}`}
              onClick={() => setFilter('diff')}
            >
              Selisih (<span className="num">{filterCounts.diff}</span>)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'pas'}
              className={`segmented-btn ${filter === 'pas' ? 'active' : ''}`}
              onClick={() => setFilter('pas')}
            >
              Pas (<span className="num">{filterCounts.pas}</span>)
            </button>
          </div>
        </div>
      )}

      {/* Bagian lipat Export Laporan per tanggal & per grup */}
      <LaporanSection
        checks={checks}
        items={items}
        turunBarang={turunBarang}
        today={today}
        open={isLaporanOpen}
        onToggle={() => collapse.toggle('__laporan__', isLaporanOpen)}
      />

      {loading && checks.length === 0 ? (
        <div className="card empty-state">
          <p className="muted-text">Memuat riwayat cek stok…</p>
        </div>
      ) : checks.length === 0 ? (
        <div className="card empty-state">
          <p className="empty-title">Belum ada riwayat cek</p>
          <p className="muted-text">
            Hasil cek dari halaman Hari Ini otomatis tersimpan ke sini.
          </p>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="card empty-state">
          <p className="empty-title">
            {filter === 'diff' ? 'Tidak ada selisih' : 'Belum ada catatan pas'}
          </p>
          <p className="muted-text">
            {filter === 'diff'
              ? 'Semua hasil cek yang tersimpan berstatus Pas.'
              : 'Ganti filter ke Semua untuk melihat seluruh riwayat.'}
          </p>
        </div>
      ) : (
        <div className="stack-xs">
          {groupedByDate.map((group, idx) => {
            const defaultOpen = idx === 0;
            const isOpen = collapse.getOpen(group.date, defaultOpen);
            const subtitle =
              filter === 'all'
                ? group.diffCount > 0
                  ? `${group.pasCount} Pas · ${group.diffCount} Selisih`
                  : 'Semua Pas'
                : null;

            return (
              <CollapsibleSection
                key={group.date}
                title={formatDateID(group.date)}
                subtitle={subtitle}
                badge={
                  group.diffCount > 0 && filter !== 'pas' ? (
                    <span className="badge badge-compact badge-selisih num">
                      {group.diffCount} selisih
                    </span>
                  ) : (
                    <span className="badge badge-compact badge-pas">Pas</span>
                  )
                }
                count={group.rows.length}
                variant={group.diffCount > 0 ? 'default' : 'done'}
                open={isOpen}
                onToggle={() => collapse.toggle(group.date, isOpen)}
              >
                {/* Mobile compact list */}
                <div className="mobile-list-wrap">
                  <div className="compact-list">
                    {group.rows.map(({ chk, status }) => {
                      const item = itemsById.get(chk.item_id);
                      const isRowOpen = openCheckId === chk.id;
                      const rowTone = status.hasDiff
                        ? 'row-tone-diff'
                        : 'row-tone-done';

                      return (
                        <article
                          key={chk.id}
                          className={`compact-row ${rowTone} ${
                            isRowOpen ? 'is-open' : ''
                          }`}
                        >
                          <button
                            type="button"
                            className="row-trigger"
                            aria-expanded={isRowOpen}
                            aria-controls={`history-detail-${chk.id}`}
                            onClick={() =>
                              setOpenCheckId((prev) =>
                                prev === chk.id ? null : chk.id
                              )
                            }
                          >
                            <span className="row-main">
                              <span className="row-name">
                                {item ? item.name : 'Barang sudah dihapus'}
                              </span>
                              {item?.code && (
                                <span className="row-inline-code">
                                  {item.code}
                                </span>
                              )}
                            </span>

                            <span className="row-right">
                              <span className="row-stock-pair num">
                                <span className="stock-unit-box">
                                  <span className="stock-unit-num">
                                    {chk.phys_pkg}
                                  </span>
                                  <span className="stock-unit-lbl">PKG</span>
                                </span>
                                <span className="stock-unit-box">
                                  <span className="stock-unit-num">
                                    {chk.phys_frc}
                                  </span>
                                  <span className="stock-unit-lbl">FRC</span>
                                </span>
                              </span>
                              <span
                                className={`badge badge-compact badge-${status.type}`}
                                title={status.label}
                              >
                                {getStatusShortLabel(status)}
                              </span>
                              <ChevronIcon open={isRowOpen} size={15} />
                            </span>
                          </button>

                          <SmoothCollapse
                            open={isRowOpen}
                            id={`history-detail-${chk.id}`}
                          >
                            <div className="row-detail stack-sm">
                              <div className="compare-grid num">
                                <div className="compare-box">
                                  <span className="compare-label">
                                    Stok Komputer
                                  </span>
                                  <strong>
                                    {chk.sys_pkg} PKG · {chk.sys_frc} FRC
                                  </strong>
                                </div>
                                <div className="compare-box">
                                  <span className="compare-label">
                                    Hasil Fisik
                                  </span>
                                  <strong>
                                    {chk.phys_pkg} PKG · {chk.phys_frc} FRC
                                  </strong>
                                </div>
                              </div>

                              <div
                                className="section-head"
                                style={{ fontSize: 13.5 }}
                              >
                                <span className={`badge badge-${status.type}`}>
                                  {status.label}
                                </span>
                                {item && (
                                  <button
                                    type="button"
                                    className="btn btn-soft btn-xs"
                                    onClick={() => setHistoryItem(item)}
                                  >
                                    <ClockHistoryIcon size={14} />
                                    <span>Riwayat Item</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </SmoothCollapse>
                        </article>
                      );
                    })}
                  </div>
                </div>

                {/* Desktop Table */}
                <div className="desktop-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: '110px' }}>Kode</th>
                        <th>Nama Barang</th>
                        <th style={{ width: '120px' }}>Grup</th>
                        <th className="col-num" style={{ width: '150px' }}>
                          Komputer
                        </th>
                        <th className="col-num" style={{ width: '150px' }}>
                          Fisik
                        </th>
                        <th className="col-status" style={{ width: '130px' }}>
                          Status
                        </th>
                        <th className="col-actions" style={{ width: '105px' }}>
                          Riwayat
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.rows.map(({ chk, status }) => {
                        const item = itemsById.get(chk.item_id);
                        return (
                          <tr key={chk.id}>
                            <td>
                              {item?.code ? (
                                <span className="code-pill">{item.code}</span>
                              ) : (
                                <span className="muted-text">-</span>
                              )}
                            </td>
                            <td>
                              <strong>
                                {item ? item.name : 'Barang sudah dihapus'}
                              </strong>
                            </td>
                            <td>
                              <span className="grup-pill">
                                {formatGrupShort(item?.grup)}
                              </span>
                            </td>
                            <td className="col-num">
                              <strong>{chk.sys_pkg}</strong>{' '}
                              <span className="table-stock-unit">PKG</span> ·{' '}
                              <strong>{chk.sys_frc}</strong>{' '}
                              <span className="table-stock-unit">FRC</span>
                            </td>
                            <td className="col-num">
                              <strong>{chk.phys_pkg}</strong>{' '}
                              <span className="table-stock-unit">PKG</span> ·{' '}
                              <strong>{chk.phys_frc}</strong>{' '}
                              <span className="table-stock-unit">FRC</span>
                            </td>
                            <td className="col-status">
                              <span className={`badge badge-${status.type}`}>
                                {status.label}
                              </span>
                            </td>
                            <td className="col-actions">
                              {item && (
                                <button
                                  type="button"
                                  className="btn btn-soft btn-xs"
                                  onClick={() => setHistoryItem(item)}
                                >
                                  Riwayat
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CollapsibleSection>
            );
          })}
        </div>
      )}

      <ItemHistoryModal
        item={historyItem}
        localHistory={stockHistory}
        checks={checks}
        userEmail={userEmail}
        onClose={() => setHistoryItem(null)}
      />
    </div>
  );
}
