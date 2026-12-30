import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatGrupLabel,
  formatGrupShort,
  getCheckStatus,
  getItemOut,
  getStatusShortLabel,
  parseNonNegInt,
} from '../lib/format';
import { getIsiPerPkg, setIsiPerPkgOverride } from '../lib/isiPerPkg';
import { animateModalEnter } from '../lib/gsapMotion';
import {
  GRUP_RBT,
  MAX_JUMLAH_GRUP,
  daftarGrup,
  normalizeGrupCode,
} from '../lib/grup';
import {
  filterPegangan,
  getPeganganItems,
  isPegangan,
} from '../lib/pegangan';
import { useSessionCollapseMap } from '../lib/collapseStorage';
import { scrollToItemVerified } from '../lib/scrollToItem';
import BarcodeScanner from './BarcodeScanner';
import ItemHistoryModal from './ItemHistoryModal';
import CollapsibleSection, {
  ChevronIcon,
  SmoothCollapse,
} from './CollapsibleSection';
import {
  ClockHistoryIcon,
  PengaturanIcon,
  PlusIcon,
  SearchIcon,
} from './NavIcons';

const COLLAPSE_STORAGE_KEY = 'cek-stok:collapse:item-groups';
const ALL_GRUP_OPTIONS = daftarGrup(MAX_JUMLAH_GRUP);

function AddItemModal({ onAddItem, onClose }) {
  const backdropRef = useRef(null);
  const cardRef = useRef(null);
  const [code, setCode] = useState('');

  useEffect(() => {
    return animateModalEnter(backdropRef.current, cardRef.current);
  }, []);
  const [name, setName] = useState('');
  const [newGrup, setNewGrup] = useState('');
  const [newPegangan, setNewPegangan] = useState(false);
  const [sysPkg, setSysPkg] = useState('');
  const [sysFrc, setSysFrc] = useState('');
  const [availPkg, setAvailPkg] = useState('');
  const [availFrc, setAvailFrc] = useState('');
  const [formError, setFormError] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');

    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Nama barang wajib diisi.');
      return;
    }

    const pkgParsed = parseNonNegInt(sysPkg, 0);
    if (!pkgParsed.ok) {
      setFormError(`Stok Komputer PKG: ${pkgParsed.error}`);
      return;
    }
    const frcParsed = parseNonNegInt(sysFrc, 0);
    if (!frcParsed.ok) {
      setFormError(`Stok Komputer FRC: ${frcParsed.error}`);
      return;
    }
    const availPkgParsed = parseNonNegInt(
      availPkg === '' ? sysPkg : availPkg,
      0
    );
    if (!availPkgParsed.ok) {
      setFormError(`Stok Available PKG: ${availPkgParsed.error}`);
      return;
    }
    const availFrcParsed = parseNonNegInt(
      availFrc === '' ? sysFrc : availFrc,
      0
    );
    if (!availFrcParsed.ok) {
      setFormError(`Stok Available FRC: ${availFrcParsed.error}`);
      return;
    }

    setSavingNew(true);
    const result = await onAddItem({
      code: code.trim() || null,
      name: cleanName,
      grup: newGrup || null,
      pegangan: newPegangan,
      sys_pkg: pkgParsed.value,
      sys_frc: frcParsed.value,
      avail_pkg: availPkgParsed.value,
      avail_frc: availFrcParsed.value,
    });
    setSavingNew(false);

    if (result?.error) {
      setFormError(result.error);
      return;
    }

    onClose(`Barang "${cleanName}" berhasil ditambahkan.`);
  }

  return (
    <div
      ref={backdropRef}
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-item-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !savingNew) onClose();
      }}
    >
      <div ref={cardRef} className="modal-card stack-md">
        <div className="modal-header">
          <div>
            <h2 id="add-item-modal-title" className="section-title">
              Tambah Barang Baru
            </h2>
            <p className="muted-text small-note">
              PKG = satuan kemasan/dus, FRC = satuan pecahan/eceran.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onClose()}
            disabled={savingNew}
          >
            Tutup
          </button>
        </div>

        {formError && (
          <div className="alert alert-error" role="alert">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-sm" noValidate>
          <div className="field">
            <label htmlFor="modal-item-name">Nama Barang *</label>
            <input
              id="modal-item-name"
              type="text"
              placeholder="Contoh: Minyak Goreng 1L Dus"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={savingNew}
              required
              autoFocus
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="modal-item-code">Kode Barang (opsional)</label>
              <input
                id="modal-item-code"
                type="text"
                placeholder="BRG-001"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={savingNew}
                spellCheck={false}
              />
            </div>

            <div className="field">
              <label htmlFor="modal-item-grup">Grup Cek</label>
              <select
                id="modal-item-grup"
                value={newGrup}
                onChange={(e) => setNewGrup(e.target.value)}
                disabled={savingNew}
              >
                <option value="">Tanpa Grup</option>
                {ALL_GRUP_OPTIONS.map((gLabel) => (
                  <option key={gLabel} value={gLabel}>
                    {formatGrupLabel(gLabel)}
                  </option>
                ))}
                <option value={GRUP_RBT}>{formatGrupLabel(GRUP_RBT)}</option>
              </select>
            </div>
          </div>

          <label className="checkbox-row" htmlFor="modal-item-pegangan">
            <input
              id="modal-item-pegangan"
              type="checkbox"
              checked={newPegangan}
              onChange={(e) => setNewPegangan(e.target.checked)}
              disabled={savingNew}
            />
            <span>Tandai sebagai Item Pegangan (masuk jadwal cek saya)</span>
          </label>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="modal-sys-pkg">Stok Komputer PKG</label>
              <input
                id="modal-sys-pkg"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="0"
                value={sysPkg}
                onChange={(e) => setSysPkg(e.target.value)}
                disabled={savingNew}
              />
            </div>
            <div className="field">
              <label htmlFor="modal-sys-frc">Stok Komputer FRC</label>
              <input
                id="modal-sys-frc"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="0"
                value={sysFrc}
                onChange={(e) => setSysFrc(e.target.value)}
                disabled={savingNew}
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="modal-avail-pkg">
                Available PKG <span className="field-optional">(opsional)</span>
              </label>
              <input
                id="modal-avail-pkg"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="Sama dgn Komputer"
                value={availPkg}
                onChange={(e) => setAvailPkg(e.target.value)}
                disabled={savingNew}
              />
            </div>
            <div className="field">
              <label htmlFor="modal-avail-frc">
                Available FRC <span className="field-optional">(opsional)</span>
              </label>
              <input
                id="modal-avail-frc"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="Sama dgn Komputer"
                value={availFrc}
                onChange={(e) => setAvailFrc(e.target.value)}
                disabled={savingNew}
              />
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onClose()}
              disabled={savingNew}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingNew}
            >
              {savingNew ? 'Menyimpan…' : 'Simpan Barang'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ItemTab({
  items,
  checks = [],
  stockHistory = [],
  userEmail = 'Pengguna',
  today,
  loading,
  onAddItem,
  onUpdateItemStock,
  onDeleteItem,
  onLinkBarcode,
  onSetItemPegangan,
  onGoToPengaturan,
  onJumpToCheckItem,
}) {
  const [peganganFilter, setPeganganFilter] = useState('semua');
  const [search, setSearch] = useState('');
  const [groupByGrup, setGroupByGrup] = useState(true);
  const [openItemId, setOpenItemId] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [historyItem, setHistoryItem] = useState(null);
  const [noticeMsg, setNoticeMsg] = useState('');

  // State edit stok, grup & pegangan item
  const [editingId, setEditingId] = useState(null);
  const [editPkg, setEditPkg] = useState('');
  const [editFrc, setEditFrc] = useState('');
  const [editAvailPkg, setEditAvailPkg] = useState('');
  const [editAvailFrc, setEditAvailFrc] = useState('');
  const [editGrup, setEditGrup] = useState('');
  const [editPegangan, setEditPegangan] = useState(false);
  const [editIsiPerPkg, setEditIsiPerPkg] = useState('');
  const [editInitialIsiPerPkg, setEditInitialIsiPerPkg] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // State toggle pegangan per item
  const [togglingPeganganIds, setTogglingPeganganIds] = useState({});
  const [peganganItemErrors, setPeganganItemErrors] = useState({});

  // State konfirmasi hapus & lepas barcode
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [itemActionError, setItemActionError] = useState('');
  const [confirmUnlinkId, setConfirmUnlinkId] = useState(null);
  const [unlinkingId, setUnlinkingId] = useState(null);

  const collapse = useSessionCollapseMap(COLLAPSE_STORAGE_KEY);

  // Map status cek hari ini per item untuk kolom Status
  const todayStatusByItem = useMemo(() => {
    const map = new Map();
    for (const chk of checks) {
      if (String(chk.check_date || '').slice(0, 10) !== today) continue;
      if (map.has(chk.item_id)) continue;
      const st = getCheckStatus(
        chk.phys_pkg,
        chk.phys_frc,
        chk.sys_pkg,
        chk.sys_frc
      );
      map.set(chk.item_id, st);
    }
    return map;
  }, [checks, today]);

  const peganganCount = useMemo(() => getPeganganItems(items).length, [items]);
  const nonPeganganCount = items.length - peganganCount;

  const peganganFilteredItems = useMemo(
    () => filterPegangan(items, peganganFilter),
    [items, peganganFilter]
  );

  const query = search.trim().toLowerCase();
  const filteredItems = useMemo(() => {
    if (!query) return peganganFilteredItems;
    return peganganFilteredItems.filter((item) => {
      const grupLbl = formatGrupLabel(item.grup).toLowerCase();
      return (
        item.name.toLowerCase().includes(query) ||
        (item.code && item.code.toLowerCase().includes(query)) ||
        (item.grup && item.grup.toLowerCase().includes(query)) ||
        grupLbl.includes(query) ||
        (item.barcode && item.barcode.toLowerCase().includes(query))
      );
    });
  }, [peganganFilteredItems, query]);

  // Kelompokkan daftar barang berdasarkan grup agar bisa dilipat
  const groupedItems = useMemo(() => {
    const map = new Map();
    for (const item of filteredItems) {
      const key = normalizeGrupCode(item.grup) || '__NONE__';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    return Array.from(map.entries())
      .sort((a, b) => {
        if (a[0] === '__NONE__') return 1;
        if (b[0] === '__NONE__') return -1;
        if (a[0] === 'RBT') return 1;
        if (b[0] === 'RBT') return -1;
        return a[0].localeCompare(b[0], 'id', { numeric: true });
      })
      .map(([key, list]) => ({
        key,
        label: key === '__NONE__' ? 'Tanpa Grup' : formatGrupLabel(key),
        items: list,
      }));
  }, [filteredItems]);

  function toggleRowOpen(itemId) {
    setOpenItemId((prev) => {
      const next = prev === itemId ? null : itemId;
      if (next !== editingId) {
        setEditingId(null);
        setEditError('');
      }
      if (next !== confirmDeleteId) setConfirmDeleteId(null);
      if (next !== confirmUnlinkId) setConfirmUnlinkId(null);
      return next;
    });
  }

  function startEdit(item) {
    setOpenItemId(item.id);
    setConfirmDeleteId(null);
    setConfirmUnlinkId(null);
    setItemActionError('');
    setEditError('');
    setEditingId(item.id);
    setEditPkg(String(item.sys_pkg ?? 0));
    setEditFrc(String(item.sys_frc ?? 0));
    setEditAvailPkg(String(item.avail_pkg ?? 0));
    setEditAvailFrc(String(item.avail_frc ?? 0));
    setEditGrup(normalizeGrupCode(item.grup) || '');
    setEditPegangan(isPegangan(item));
    const currentIsi = getIsiPerPkg(item.code, item);
    const initialIsiStr = currentIsi !== null ? String(currentIsi) : '';
    setEditIsiPerPkg(initialIsiStr);
    setEditInitialIsiPerPkg(initialIsiStr);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditError('');
  }

  async function handleSaveEdit(item) {
    setEditError('');
    const pkgParsed = parseNonNegInt(editPkg, 0);
    if (!pkgParsed.ok) {
      setEditError(`Stok Komputer PKG: ${pkgParsed.error}`);
      return;
    }
    const frcParsed = parseNonNegInt(editFrc, 0);
    if (!frcParsed.ok) {
      setEditError(`Stok Komputer FRC: ${frcParsed.error}`);
      return;
    }
    const availPkgParsed = parseNonNegInt(editAvailPkg, 0);
    if (!availPkgParsed.ok) {
      setEditError(`Available PKG: ${availPkgParsed.error}`);
      return;
    }
    const availFrcParsed = parseNonNegInt(editAvailFrc, 0);
    if (!availFrcParsed.ok) {
      setEditError(`Available FRC: ${availFrcParsed.error}`);
      return;
    }

    const itemCode = String(item?.code ?? '').trim();
    const trimmedIsi = String(editIsiPerPkg ?? '').trim();
    let parsedIsiValue = null;
    if (itemCode && trimmedIsi !== '') {
      const isiParsed = parseNonNegInt(trimmedIsi, 0);
      if (!isiParsed.ok) {
        setEditError(`Isi per PKG (FRC): ${isiParsed.error}`);
        return;
      }
      parsedIsiValue = isiParsed.value > 0 ? isiParsed.value : null;
    }

    setSavingEdit(true);
    const result = await onUpdateItemStock(item.id, {
      sys_pkg: pkgParsed.value,
      sys_frc: frcParsed.value,
      avail_pkg: availPkgParsed.value,
      avail_frc: availFrcParsed.value,
      grup: editGrup || null,
      pegangan: editPegangan,
    });
    setSavingEdit(false);

    if (result?.error) {
      setEditError(result.error);
      return;
    }

    if (itemCode && trimmedIsi !== editInitialIsiPerPkg) {
      setIsiPerPkgOverride(itemCode, parsedIsiValue);
    }

    setEditingId(null);
    setNoticeMsg('Perubahan stok & grup berhasil disimpan.');
  }

  async function handleToggleItemPegangan(item) {
    if (!onSetItemPegangan || togglingPeganganIds[item.id]) return;
    const nextValue = !isPegangan(item);

    setPeganganItemErrors((prev) => {
      if (!prev[item.id]) return prev;
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    setTogglingPeganganIds((prev) => ({ ...prev, [item.id]: true }));

    try {
      const res = await onSetItemPegangan(item.id, nextValue);
      if (res?.error) {
        setPeganganItemErrors((prev) => ({ ...prev, [item.id]: res.error }));
      }
    } catch (err) {
      setPeganganItemErrors((prev) => ({
        ...prev,
        [item.id]: `Gagal ubah pegangan: ${err?.message || 'terjadi kesalahan'}`,
      }));
    } finally {
      setTogglingPeganganIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  }

  async function handleConfirmDelete(itemId) {
    setItemActionError('');
    setDeletingId(itemId);
    const result = await onDeleteItem(itemId);
    setDeletingId(null);

    if (result?.error) {
      setItemActionError(result.error);
      return;
    }

    setConfirmDeleteId(null);
    if (openItemId === itemId) setOpenItemId(null);
  }

  async function handleConfirmUnlinkBarcode(itemId) {
    if (!onLinkBarcode) return;
    setItemActionError('');
    setUnlinkingId(itemId);
    const result = await onLinkBarcode(itemId, null);
    setUnlinkingId(null);

    if (result?.error) {
      setItemActionError(result.error);
      return;
    }

    setConfirmUnlinkId(null);
  }

  const [pendingScanJump, setPendingScanJump] = useState(null);

  useEffect(() => {
    if (!pendingScanJump) return undefined;
    const itemId = pendingScanJump.itemId;
    return scrollToItemVerified(() => {
      const isDesktop =
        typeof window !== 'undefined' && window.innerWidth >= 960;
      return (
        (isDesktop
          ? document.getElementById(`item-table-row-${itemId}`)
          : null) || document.getElementById(`item-row-${itemId}`)
      );
    });
  }, [pendingScanJump]);

  function handleFoundScan({ item }) {
    if (!item) return;
    setSearch('');
    setPeganganFilter('semua');
    const gKey = normalizeGrupCode(item.grup) || '__NONE__';
    collapse.setOpen(gKey, true);
    setOpenItemId(item.id);
    setNoticeMsg(`Ketemu hasil scan: ${item.name}`);
    setPendingScanJump({ itemId: item.id, seq: Date.now() });
  }

  const renderItemDetail = (item) => {
    const itemIsPegangan = isPegangan(item);
    const isTogglingPegangan = Boolean(togglingPeganganIds[item.id]);
    const peganganErr = peganganItemErrors[item.id] || '';
    const isEditing = editingId === item.id;
    const isConfirmingDelete = confirmDeleteId === item.id;
    const isDeleting = deletingId === item.id;
    const isConfirmingUnlink = confirmUnlinkId === item.id;
    const isUnlinking = unlinkingId === item.id;
    const hasItemCode = Boolean(String(item.code ?? '').trim());
    const itemOut = getItemOut(
      item.sys_pkg,
      item.sys_frc,
      item.avail_pkg,
      item.avail_frc,
      getIsiPerPkg(item.code, item)
    );

    return (
      <div className="row-detail stack-sm">
        <div className="row-detail-meta">
          {item.code && <span className="code-pill">Kode: {item.code}</span>}
          <span className="grup-pill">{formatGrupLabel(item.grup)}</span>
          {itemIsPegangan && (
            <span className="badge badge-primary">Item Pegangan</span>
          )}
          {item.barcode && (
            <span className="barcode-pill num">Barcode: {item.barcode}</span>
          )}
        </div>

        <div className="stock-strip num">
          <div className="stock-strip-cell">
            <span className="stock-strip-label">Stok Komputer</span>
            <strong className="stock-strip-val">
              {item.sys_pkg ?? 0} PKG · {item.sys_frc ?? 0} FRC
            </strong>
          </div>
          <div className="stock-strip-cell">
            <span className="stock-strip-label">Stok Available</span>
            <strong className="stock-strip-val">
              {item.avail_pkg ?? 0} PKG · {item.avail_frc ?? 0} FRC
            </strong>
          </div>
          <div className="stock-strip-cell">
            <span className="stock-strip-label">Keluar</span>
            <strong
              className={`stock-strip-val ${
                itemOut.isNegative
                  ? 'stock-out-neg'
                  : itemOut.hasOutgoing
                    ? 'stock-out-pos'
                    : 'stock-out-zero'
              }`}
            >
              {itemOut.pkg} PKG · {itemOut.frc} FRC
            </strong>
          </div>
        </div>

        {peganganErr && (
          <div className="alert alert-error" role="alert">
            {peganganErr}
          </div>
        )}

        {isEditing ? (
          <div className="inline-panel stack-sm">
            <p className="inline-panel-title">Edit Stok, Grup &amp; Pegangan</p>
            {editError && (
              <div className="alert alert-error" role="alert">
                {editError}
              </div>
            )}
            <label
              className="checkbox-row"
              htmlFor={`edit-pegangan-${item.id}`}
            >
              <input
                id={`edit-pegangan-${item.id}`}
                type="checkbox"
                checked={editPegangan}
                onChange={(e) => setEditPegangan(e.target.checked)}
                disabled={savingEdit}
              />
              <span>Item Pegangan (masuk jadwal cek saya)</span>
            </label>
            <div className="field">
              <label htmlFor={`edit-grup-${item.id}`}>Grup Cek</label>
              <select
                id={`edit-grup-${item.id}`}
                value={editGrup}
                onChange={(e) => setEditGrup(e.target.value)}
                disabled={savingEdit}
              >
                <option value="">Tanpa Grup</option>
                {ALL_GRUP_OPTIONS.map((gLabel) => (
                  <option key={gLabel} value={gLabel}>
                    {formatGrupLabel(gLabel)}
                  </option>
                ))}
                <option value={GRUP_RBT}>{formatGrupLabel(GRUP_RBT)}</option>
              </select>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor={`edit-pkg-${item.id}`}>Stok Komputer PKG</label>
                <input
                  id={`edit-pkg-${item.id}`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={editPkg}
                  onChange={(e) => setEditPkg(e.target.value)}
                  disabled={savingEdit}
                />
              </div>
              <div className="field">
                <label htmlFor={`edit-frc-${item.id}`}>Stok Komputer FRC</label>
                <input
                  id={`edit-frc-${item.id}`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={editFrc}
                  onChange={(e) => setEditFrc(e.target.value)}
                  disabled={savingEdit}
                />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor={`edit-avail-pkg-${item.id}`}>
                  Available PKG
                </label>
                <input
                  id={`edit-avail-pkg-${item.id}`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={editAvailPkg}
                  onChange={(e) => setEditAvailPkg(e.target.value)}
                  disabled={savingEdit}
                />
              </div>
              <div className="field">
                <label htmlFor={`edit-avail-frc-${item.id}`}>
                  Available FRC
                </label>
                <input
                  id={`edit-avail-frc-${item.id}`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={editAvailFrc}
                  onChange={(e) => setEditAvailFrc(e.target.value)}
                  disabled={savingEdit}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor={`edit-isi-pkg-${item.id}`}>
                Isi per PKG (FRC){' '}
                <span className="field-optional">(opsional)</span>
              </label>
              <input
                id={`edit-isi-pkg-${item.id}`}
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder={
                  hasItemCode
                    ? 'Kosongkan untuk pakai bawaan'
                    : 'Butuh kode barang'
                }
                value={editIsiPerPkg}
                onChange={(e) => setEditIsiPerPkg(e.target.value)}
                disabled={savingEdit || !hasItemCode}
              />
              <p className="muted-text small-note">
                {hasItemCode
                  ? 'Disimpan lokal di perangkat ini. Kosongkan untuk pakai bawaan atau hapus pengaturan khusus.'
                  : 'Item belum memiliki kode barang sehingga isi per PKG tidak bisa disimpan.'}
              </p>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={cancelEdit}
                disabled={savingEdit}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleSaveEdit(item)}
                disabled={savingEdit}
              >
                {savingEdit ? 'Menyimpan…' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        ) : isConfirmingDelete ? (
          <div className="inline-panel inline-panel-danger stack-sm">
            <p className="inline-panel-title">
              Hapus barang &ldquo;{item.name}&rdquo;?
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
                onClick={() => handleConfirmDelete(item.id)}
                disabled={isDeleting}
              >
                {isDeleting ? 'Menghapus…' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        ) : isConfirmingUnlink ? (
          <div className="inline-panel stack-sm">
            <p className="inline-panel-title">
              Lepas barcode <span className="num">{item.barcode}</span> dari
              barang ini?
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmUnlinkId(null)}
                disabled={isUnlinking}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleConfirmUnlinkBarcode(item.id)}
                disabled={isUnlinking}
              >
                {isUnlinking ? 'Melepas…' : 'Ya, Lepas'}
              </button>
            </div>
          </div>
        ) : (
          <div className="btn-row">
            {onJumpToCheckItem && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onJumpToCheckItem(item.id)}
              >
                Cek Hari Ini
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => startEdit(item)}
            >
              Edit Stok &amp; Grup
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => setHistoryItem(item)}
            >
              <ClockHistoryIcon size={15} />
              <span>Riwayat</span>
            </button>
            {onSetItemPegangan && (
              <button
                type="button"
                className={`btn btn-sm ${
                  itemIsPegangan
                    ? 'btn-pegangan-release'
                    : 'btn-pegangan-mark'
                }`}
                onClick={() => handleToggleItemPegangan(item)}
                disabled={isTogglingPegangan}
              >
                {isTogglingPegangan
                  ? '…'
                  : itemIsPegangan
                    ? 'Lepas Pegangan'
                    : 'Tandai Pegangan'}
              </button>
            )}
            {item.barcode && onLinkBarcode && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEditingId(null);
                  setConfirmDeleteId(null);
                  setConfirmUnlinkId(item.id);
                }}
              >
                Lepas Barcode
              </button>
            )}
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => {
                setEditingId(null);
                setConfirmUnlinkId(null);
                setConfirmDeleteId(item.id);
              }}
            >
              Hapus
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderItemCollection = (list) => (
    <>
      {/* Mobile: 1-line compact rows (10-12 items per screen) */}
      <div className="mobile-list-wrap">
        <div className="compact-list">
          {list.map((item) => {
            const isOpen = openItemId === item.id;
            const todaySt = todayStatusByItem.get(item.id) || null;
            return (
              <article
                key={item.id}
                id={`item-row-${item.id}`}
                className={`compact-row ${isOpen ? 'is-open' : ''}`}
              >
                <button
                  type="button"
                  className="row-trigger"
                  aria-expanded={isOpen}
                  aria-controls={`item-detail-${item.id}`}
                  onClick={() => toggleRowOpen(item.id)}
                >
                  <span className="row-main">
                    <span className="row-name">{item.name}</span>
                    {item.code && (
                      <span className="row-inline-code">{item.code}</span>
                    )}
                  </span>

                  <span className="row-right">
                    <span className="row-stock-pair num">
                      <span className="stock-unit-box">
                        <span className="stock-unit-num">
                          {item.sys_pkg ?? 0}
                        </span>
                        <span className="stock-unit-lbl">PKG</span>
                      </span>
                      <span className="stock-unit-box">
                        <span className="stock-unit-num">
                          {item.sys_frc ?? 0}
                        </span>
                        <span className="stock-unit-lbl">FRC</span>
                      </span>
                    </span>
                    {todaySt && (
                      <span
                        className={`badge badge-compact badge-${todaySt.type}`}
                        title={todaySt.label}
                      >
                        {getStatusShortLabel(todaySt)}
                      </span>
                    )}
                    <ChevronIcon open={isOpen} size={15} />
                  </span>
                </button>

                <SmoothCollapse open={isOpen} id={`item-detail-${item.id}`}>
                  {renderItemDetail(item)}
                </SmoothCollapse>
              </article>
            );
          })}
        </div>
      </div>

      {/* Desktop: Clean Full-Width Table (Kode | Nama | Grup | PKG | FRC | Status | Aksi) */}
      <div className="desktop-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '115px' }}>Kode</th>
              <th>Nama Barang</th>
              <th style={{ width: '130px' }}>Grup</th>
              <th className="col-num" style={{ width: '105px' }}>
                Stok PKG
              </th>
              <th className="col-num" style={{ width: '105px' }}>
                Stok FRC
              </th>
              <th className="col-status" style={{ width: '125px' }}>
                Status Hari Ini
              </th>
              <th className="col-actions" style={{ width: '175px' }}>
                Aksi
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map((item) => {
              const isOpen = openItemId === item.id;
              const todaySt = todayStatusByItem.get(item.id) || null;
              return (
                <React.Fragment key={item.id}>
                  <tr
                    id={`item-table-row-${item.id}`}
                    className={isOpen ? 'is-row-open' : ''}
                  >
                    <td>
                      {item.code ? (
                        <span className="code-pill">{item.code}</span>
                      ) : (
                        <span className="muted-text">-</span>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{item.name}</div>
                      <div className="small-note muted-text">
                        {isPegangan(item) ? 'Item Pegangan' : ''}
                        {isPegangan(item) && item.barcode ? ' · ' : ''}
                        {item.barcode ? `Barcode: ${item.barcode}` : ''}
                      </div>
                    </td>
                    <td>
                      <span className="grup-pill">
                        {formatGrupShort(item.grup)}
                      </span>
                    </td>
                    <td className="col-num">
                      <span className="table-stock-num">{item.sys_pkg ?? 0}</span>
                      <span className="table-stock-unit">PKG</span>
                    </td>
                    <td className="col-num">
                      <span className="table-stock-num">{item.sys_frc ?? 0}</span>
                      <span className="table-stock-unit">FRC</span>
                    </td>
                    <td className="col-status">
                      {todaySt ? (
                        <span className={`badge badge-${todaySt.type}`}>
                          {todaySt.label}
                        </span>
                      ) : (
                        <span className="badge badge-belum">Belum</span>
                      )}
                    </td>
                    <td className="col-actions">
                      <div
                        style={{
                          display: 'inline-flex',
                          gap: 6,
                          justifyContent: 'flex-end',
                        }}
                      >
                        <button
                          type="button"
                          className="btn btn-soft btn-xs"
                          onClick={() => setHistoryItem(item)}
                          title="Lihat riwayat perubahan stok"
                        >
                          Riwayat
                        </button>
                        <button
                          type="button"
                          className={`btn btn-xs ${
                            isOpen ? 'btn-primary' : 'btn-secondary'
                          }`}
                          onClick={() => toggleRowOpen(item.id)}
                        >
                          {isOpen ? 'Tutup' : 'Kelola'}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="table-detail-row">
                      <td colSpan={7}>{renderItemDetail(item)}</td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );

  return (
    <div className="tab-view">
      {/* Sticky Search + Quick Actions — langsung menuju daftar barang! */}
      <div className="tab-sticky-bar">
        <div className="sticky-action-row">
          <div className="sticky-search-field">
            <div className="search-input-wrap">
              <span className="search-input-icon">
                <SearchIcon size={16} />
              </span>
              <input
                type="search"
                placeholder="Cari nama barang, kode, grup, barcode…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari barang di daftar item"
                autoComplete="off"
              />
              {search && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearch('')}
                  aria-label="Hapus pencarian"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <BarcodeScanner
            items={items}
            onFoundItem={handleFoundScan}
            onLinkBarcode={onLinkBarcode}
            buttonLabel="Scan"
            compact
            disabled={loading && items.length === 0}
          />

          <button
            type="button"
            className="btn btn-primary btn-scan-compact"
            onClick={() => setShowAddModal(true)}
            aria-label="Tambah barang baru"
          >
            <PlusIcon size={16} />
            <span>Tambah</span>
          </button>
        </div>

        <div className="filter-controls-row">
          <div
            className="quick-chip-bar"
            role="group"
            aria-label="Filter item pegangan"
          >
            {[
              { id: 'semua', label: 'Semua', count: items.length },
              { id: 'pegangan', label: 'Item Pegangan', count: peganganCount },
              { id: 'bukan', label: 'Bukan Pegangan', count: nonPeganganCount },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`quick-chip ${
                  peganganFilter === opt.id ? 'active' : ''
                }`}
                aria-pressed={peganganFilter === opt.id}
                onClick={() => setPeganganFilter(opt.id)}
              >
                <span>{opt.label}</span>
                <span className="quick-chip-count num">{opt.count}</span>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <label className={`hide-pas-toggle ${groupByGrup ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={groupByGrup}
                onChange={(e) => setGroupByGrup(e.target.checked)}
              />
              <span>Per Grup</span>
            </label>
            {onGoToPengaturan && (
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => onGoToPengaturan('import')}
                title="Buka Import, Atur Grup, Pegangan, dan Laporan di Pengaturan"
              >
                <PengaturanIcon size={14} />
                <span>Import &amp; Grup</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {noticeMsg && (
        <div className="alert alert-success alert-dismissible" role="status">
          <span>{noticeMsg}</span>
          <button
            type="button"
            className="btn-inline-close"
            onClick={() => setNoticeMsg('')}
          >
            Tutup
          </button>
        </div>
      )}

      {itemActionError && (
        <div className="alert alert-error" role="alert">
          {itemActionError}
        </div>
      )}

      {/* Daftar Barang Langsung */}
      {loading && items.length === 0 ? (
        <div className="card empty-state">
          <p className="muted-text">Memuat daftar barang…</p>
        </div>
      ) : items.length === 0 ? (
        <div className="card empty-state stack-md">
          <div>
            <p className="empty-title">Belum ada barang terdaftar</p>
            <p className="muted-text">
              Tambah barang manual lewat tombol <strong>+ Tambah</strong> atau
              import massal lewat menu <strong>Pengaturan</strong>.
            </p>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowAddModal(true)}
            >
              + Tambah Barang
            </button>
            {onGoToPengaturan && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onGoToPengaturan('import')}
              >
                Import PDF / CSV
              </button>
            )}
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="card empty-state">
          <p className="empty-title">Barang tidak ditemukan</p>
          <p className="muted-text">
            Coba ubah kata kunci pencarian atau ganti filter.
          </p>
        </div>
      ) : groupByGrup && groupedItems.length > 1 ? (
        <div className="stack-xs">
          {groupedItems.map((grp, idx) => {
            const defaultOpen = query.length > 0 || idx < 2;
            const isOpen =
              query.length > 0 || collapse.getOpen(grp.key, defaultOpen);
            return (
              <CollapsibleSection
                key={grp.key}
                title={grp.label}
                count={grp.items.length}
                open={isOpen}
                onToggle={() => collapse.toggle(grp.key, isOpen)}
              >
                {renderItemCollection(grp.items)}
              </CollapsibleSection>
            );
          })}
        </div>
      ) : (
        <section className="compact-list-card">
          {renderItemCollection(filteredItems)}
        </section>
      )}

      {showAddModal && (
        <AddItemModal
          onAddItem={onAddItem}
          onClose={(msg) => {
            setShowAddModal(false);
            if (typeof msg === 'string' && msg) setNoticeMsg(msg);
          }}
        />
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
