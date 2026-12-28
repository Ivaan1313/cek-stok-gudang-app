import React, { useEffect, useMemo, useState } from 'react';
import {
  formatDateID,
  formatTodayLongID,
  getCheckStatus,
  parseNonNegInt,
} from '../lib/format';

function CheckItemCard({ item, todayCheck, priorInfo, onSave }) {
  const [physPkg, setPhysPkg] = useState(
    todayCheck ? String(todayCheck.phys_pkg) : ''
  );
  const [physFrc, setPhysFrc] = useState(
    todayCheck ? String(todayCheck.phys_frc) : ''
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [justSaved, setJustSaved] = useState(false);

  // Sinkronkan input saat todayCheck berubah (misal setelah muat ulang / simpan)
  useEffect(() => {
    if (todayCheck) {
      setPhysPkg(String(todayCheck.phys_pkg));
      setPhysFrc(String(todayCheck.phys_frc));
    }
  }, [todayCheck?.id, todayCheck?.phys_pkg, todayCheck?.phys_frc]);

  const savedStatus = todayCheck
    ? getCheckStatus(
        todayCheck.phys_pkg,
        todayCheck.phys_frc,
        todayCheck.sys_pkg,
        todayCheck.sys_frc
      )
    : null;

  const snapshotDiffersFromCurrent =
    todayCheck &&
    (todayCheck.sys_pkg !== item.sys_pkg || todayCheck.sys_frc !== item.sys_frc);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setJustSaved(false);

    if (String(physPkg).trim() === '' && String(physFrc).trim() === '') {
      setErrorMsg('Isi angka fisik PKG atau FRC dulu ya (isi 0 kalau kosong).');
      return;
    }

    const pkgParsed = parseNonNegInt(physPkg, 0);
    if (!pkgParsed.ok) {
      setErrorMsg(`Fisik PKG: ${pkgParsed.error}`);
      return;
    }

    const frcParsed = parseNonNegInt(physFrc, 0);
    if (!frcParsed.ok) {
      setErrorMsg(`Fisik FRC: ${frcParsed.error}`);
      return;
    }

    setSaving(true);
    const result = await onSave(item, pkgParsed.value, frcParsed.value);
    setSaving(false);

    if (result.error) {
      setErrorMsg(result.error);
      return;
    }

    setPhysPkg(String(pkgParsed.value));
    setPhysFrc(String(frcParsed.value));
    setJustSaved(true);
  }

  return (
    <article
      className={`card check-card ${
        priorInfo
          ? 'check-card-priority'
          : todayCheck
            ? 'check-card-done'
            : ''
      }`}
    >
      <div className="item-card-top">
        <div className="item-identity">
          <h3 className="item-name">{item.name}</h3>
          {item.code && <span className="code-pill">{item.code}</span>}
        </div>
        {todayCheck && savedStatus && (
          <div className="badge-group">
            <span className="badge badge-done">Sudah dicek</span>
            <span className={`badge badge-${savedStatus.type}`}>
              {savedStatus.label}
            </span>
          </div>
        )}
      </div>

      {priorInfo && (
        <div className="priority-callout">
          <strong>Selisih cek terakhir ({formatDateID(priorInfo.check.check_date)}):</strong>{' '}
          <span className={`text-status-${priorInfo.status.type}`}>
            {priorInfo.status.label}
          </span>
          <div className="priority-callout-sub">
            Kemarin: Komputer {priorInfo.check.sys_pkg}/{priorInfo.check.sys_frc}{' '}
            vs Fisik {priorInfo.check.phys_pkg}/{priorInfo.check.phys_frc} (PKG/FRC)
          </div>
        </div>
      )}

      <div className="sys-stock-row">
        <span>Stok komputer sekarang:</span>
        <strong className="num">
          {item.sys_pkg} PKG / {item.sys_frc} FRC
        </strong>
      </div>

      {snapshotDiffersFromCurrent && (
        <p className="muted-text small-note">
          Catatan cek tadi pakai stok komputer {todayCheck.sys_pkg} PKG /{' '}
          {todayCheck.sys_frc} FRC. Klik Simpan Koreksi kalau mau pakai stok
          komputer terbaru.
        </p>
      )}

      {errorMsg && (
        <div className="alert alert-error" role="alert">
          {errorMsg}
        </div>
      )}

      {justSaved && savedStatus && (
        <div className="alert alert-success" role="status">
          Tersimpan! Hasil cek: <strong>{savedStatus.label}</strong> (PKG/FRC)
        </div>
      )}

      <form onSubmit={handleSubmit} className="stack-sm" noValidate>
        <div className="grid-2">
          <div className="field">
            <label htmlFor={`phys-pkg-${item.id}`}>Fisik PKG</label>
            <input
              id={`phys-pkg-${item.id}`}
              className="input-big-num"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              placeholder="0"
              value={physPkg}
              onChange={(e) => {
                setPhysPkg(e.target.value);
                setJustSaved(false);
              }}
              disabled={saving}
            />
          </div>

          <div className="field">
            <label htmlFor={`phys-frc-${item.id}`}>Fisik FRC</label>
            <input
              id={`phys-frc-${item.id}`}
              className="input-big-num"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              placeholder="0"
              value={physFrc}
              onChange={(e) => {
                setPhysFrc(e.target.value);
                setJustSaved(false);
              }}
              disabled={saving}
            />
          </div>
        </div>

        <button
          type="submit"
          className={`btn btn-block ${
            todayCheck ? 'btn-secondary' : 'btn-primary'
          }`}
          disabled={saving}
        >
          {saving
            ? 'Menyimpan...'
            : todayCheck
              ? 'Simpan Koreksi'
              : 'Simpan'}
        </button>
      </form>
    </article>
  );
}

export default function HariIniTab({
  items,
  checks,
  today,
  loading,
  onUpsertCheck,
  onGoToItems,
}) {
  const [search, setSearch] = useState('');
  const [lastFeedback, setLastFeedback] = useState(null);

  const { todayChecksByItem, priorityList, regularList, checkedCount } =
    useMemo(() => {
      const todayMap = new Map();
      const latestPriorMap = new Map();

      for (const chk of checks) {
        const dateStr = String(chk.check_date || '').slice(0, 10);
        if (dateStr === today) {
          todayMap.set(chk.item_id, chk);
        } else if (dateStr < today) {
          const existing = latestPriorMap.get(chk.item_id);
          if (!existing || dateStr > String(existing.check_date).slice(0, 10)) {
            latestPriorMap.set(chk.item_id, chk);
          }
        }
      }

      const priorities = [];
      const regulars = [];
      let doneCount = 0;

      for (const item of items) {
        const todayChk = todayMap.get(item.id) || null;
        if (todayChk) {
          doneCount += 1;
          regulars.push({ item, todayCheck: todayChk });
          continue;
        }

        const priorChk = latestPriorMap.get(item.id) || null;
        if (priorChk) {
          const priorStatus = getCheckStatus(
            priorChk.phys_pkg,
            priorChk.phys_frc,
            priorChk.sys_pkg,
            priorChk.sys_frc
          );
          if (priorStatus.hasDiff) {
            priorities.push({
              item,
              priorInfo: { check: priorChk, status: priorStatus },
            });
            continue;
          }
        }

        regulars.push({ item, todayCheck: null });
      }

      return {
        todayChecksByItem: todayMap,
        priorityList: priorities,
        regularList: regulars,
        checkedCount: doneCount,
      };
    }, [items, checks, today]);

  async function handleSaveCheck(item, physPkg, physFrc) {
    const res = await onUpsertCheck(item, today, physPkg, physFrc);
    if (!res.error && res.data) {
      const status = getCheckStatus(
        res.data.phys_pkg,
        res.data.phys_frc,
        res.data.sys_pkg,
        res.data.sys_frc
      );
      setLastFeedback({
        itemName: item.name,
        status,
      });
    }
    return res;
  }

  const query = search.trim().toLowerCase();
  const matchesQuery = (item) =>
    !query ||
    item.name.toLowerCase().includes(query) ||
    (item.code && item.code.toLowerCase().includes(query));

  const visiblePriorities = priorityList.filter((entry) =>
    matchesQuery(entry.item)
  );
  const visibleRegulars = regularList.filter((entry) =>
    matchesQuery(entry.item)
  );

  const progressPct =
    items.length > 0 ? Math.round((checkedCount / items.length) * 100) : 0;

  return (
    <div className="stack-lg">
      <section className="card summary-card">
        <div className="summary-top">
          <div>
            <p className="summary-date">{formatTodayLongID(today)}</p>
            <h2 className="section-title">Cek Stok Hari Ini</h2>
          </div>
          <div className="summary-counter num">
            <strong>{checkedCount}</strong>/{items.length}
          </div>
        </div>
        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="muted-text">
          {items.length === 0
            ? 'Belum ada item yang terdaftar.'
            : checkedCount === items.length
              ? 'Mantap! Semua item hari ini sudah dicek. Masih bisa dikoreksi kalau ada perubahan.'
              : `${items.length - checkedCount} item lagi belum dicek hari ini.`}
        </p>
      </section>

      {lastFeedback && (
        <div className="alert alert-success" role="status">
          Cek <strong>{lastFeedback.itemName}</strong> tersimpan:{' '}
          <strong>{lastFeedback.status.label}</strong> (PKG/FRC)
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="card empty-state">
          <p className="muted-text">Lagi muat data stok hari ini...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="card empty-state stack-md">
          <div>
            <p className="empty-title">Belum ada item buat dicek</p>
            <p className="muted-text">
              Tambah dulu barang-barang gudangmu di tab Item, nanti otomatis
              muncul di sini setiap hari.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={onGoToItems}
          >
            Buka Tab Item
          </button>
        </div>
      ) : (
        <>
          {items.length > 4 && (
            <div className="field">
              <input
                type="search"
                placeholder="Cari item buat dicek..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari item hari ini"
              />
            </div>
          )}

          {visiblePriorities.length > 0 && (
            <section className="priority-section stack-sm">
              <div className="section-head">
                <h3 className="section-title priority-heading">
                  Prioritas cek ulang ({visiblePriorities.length})
                </h3>
              </div>
              <p className="muted-text">
                Item ini cek terakhirnya sebelum hari ini masih selisih dan hari
                ini belum dicek lagi.
              </p>
              <div className="stack-sm">
                {visiblePriorities.map(({ item, priorInfo }) => (
                  <CheckItemCard
                    key={item.id}
                    item={item}
                    todayCheck={todayChecksByItem.get(item.id) || null}
                    priorInfo={priorInfo}
                    onSave={handleSaveCheck}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="stack-sm">
            <div className="section-head">
              <h3 className="section-title">
                {visiblePriorities.length > 0
                  ? `Item Lainnya (${visibleRegulars.length})`
                  : `Daftar Item (${visibleRegulars.length})`}
              </h3>
            </div>

            {visibleRegulars.length === 0 && visiblePriorities.length === 0 ? (
              <div className="card empty-state">
                <p className="empty-title">Item nggak ketemu</p>
                <p className="muted-text">
                  Coba hapus atau ganti kata pencarianmu.
                </p>
              </div>
            ) : visibleRegulars.length === 0 ? (
              <div className="card empty-state">
                <p className="muted-text">
                  Semua item yang cocok sedang ada di daftar Prioritas cek ulang di atas.
                </p>
              </div>
            ) : (
              <div className="stack-sm">
                {visibleRegulars.map(({ item, todayCheck }) => (
                  <CheckItemCard
                    key={item.id}
                    item={item}
                    todayCheck={todayCheck}
                    priorInfo={null}
                    onSave={handleSaveCheck}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
