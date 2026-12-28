import React, { useState } from 'react';
import { parseNonNegInt } from '../lib/format';

export default function ItemTab({
  items,
  loading,
  onAddItem,
  onUpdateItemStock,
  onDeleteItem,
}) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [sysPkg, setSysPkg] = useState('');
  const [sysFrc, setSysFrc] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const [search, setSearch] = useState('');

  // State edit stok komputer per item
  const [editingId, setEditingId] = useState(null);
  const [editPkg, setEditPkg] = useState('');
  const [editFrc, setEditFrc] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // State konfirmasi hapus per item
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [itemActionError, setItemActionError] = useState('');

  async function handleAddSubmit(e) {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Nama item wajib diisi ya.');
      return;
    }

    const pkgParsed = parseNonNegInt(sysPkg, 0);
    if (!pkgParsed.ok) {
      setFormError(`Stok komputer PKG: ${pkgParsed.error}`);
      return;
    }

    const frcParsed = parseNonNegInt(sysFrc, 0);
    if (!frcParsed.ok) {
      setFormError(`Stok komputer FRC: ${frcParsed.error}`);
      return;
    }

    setSavingNew(true);
    const result = await onAddItem({
      code: code.trim() || null,
      name: cleanName,
      sys_pkg: pkgParsed.value,
      sys_frc: frcParsed.value,
    });
    setSavingNew(false);

    if (result.error) {
      setFormError(result.error);
      return;
    }

    setCode('');
    setName('');
    setSysPkg('');
    setSysFrc('');
    setFormSuccess(`Item "${cleanName}" berhasil ditambah.`);
  }

  function startEdit(item) {
    setConfirmDeleteId(null);
    setItemActionError('');
    setEditError('');
    setEditingId(item.id);
    setEditPkg(String(item.sys_pkg ?? 0));
    setEditFrc(String(item.sys_frc ?? 0));
  }

  function cancelEdit() {
    setEditingId(null);
    setEditError('');
  }

  async function handleSaveEdit(itemId) {
    setEditError('');
    const pkgParsed = parseNonNegInt(editPkg, 0);
    if (!pkgParsed.ok) {
      setEditError(`PKG: ${pkgParsed.error}`);
      return;
    }
    const frcParsed = parseNonNegInt(editFrc, 0);
    if (!frcParsed.ok) {
      setEditError(`FRC: ${frcParsed.error}`);
      return;
    }

    setSavingEdit(true);
    const result = await onUpdateItemStock(itemId, {
      sys_pkg: pkgParsed.value,
      sys_frc: frcParsed.value,
    });
    setSavingEdit(false);

    if (result.error) {
      setEditError(result.error);
      return;
    }

    setEditingId(null);
  }

  async function handleConfirmDelete(itemId) {
    setItemActionError('');
    setDeletingId(itemId);
    const result = await onDeleteItem(itemId);
    setDeletingId(null);

    if (result.error) {
      setItemActionError(result.error);
      return;
    }

    setConfirmDeleteId(null);
  }

  const query = search.trim().toLowerCase();
  const filteredItems = query
    ? items.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          (item.code && item.code.toLowerCase().includes(query))
      )
    : items;

  return (
    <div className="stack-lg">
      <section className="card">
        <h2 className="section-title">Tambah Item Baru</h2>
        <p className="muted-text">
          Masukkan daftar barang beserta stok komputer sekarang (satuan PKG dan FRC).
        </p>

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

        <form onSubmit={handleAddSubmit} className="stack-md" noValidate>
          <div className="field">
            <label htmlFor="item-name">Nama Item *</label>
            <input
              id="item-name"
              type="text"
              placeholder="Contoh: Kardus Ukuran M"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={savingNew}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="item-code">Kode Item (opsional)</label>
            <input
              id="item-code"
              type="text"
              placeholder="Contoh: BRG-001"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={savingNew}
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="item-sys-pkg">Komputer PKG</label>
              <input
                id="item-sys-pkg"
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
              <label htmlFor="item-sys-frc">Komputer FRC</label>
              <input
                id="item-sys-frc"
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

          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={savingNew}
          >
            {savingNew ? 'Lagi menyimpan...' : 'Tambah Item'}
          </button>
        </form>
      </section>

      <section className="stack-md">
        <div className="section-head">
          <h2 className="section-title">Daftar Item ({items.length})</h2>
        </div>

        {items.length > 4 && (
          <div className="field">
            <input
              type="search"
              placeholder="Cari nama atau kode item..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Cari item"
            />
          </div>
        )}

        {itemActionError && (
          <div className="alert alert-error" role="alert">
            {itemActionError}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="card empty-state">
            <p className="muted-text">Lagi ambil daftar item...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="card empty-state">
            <p className="empty-title">Belum ada item barang</p>
            <p className="muted-text">
              Tambah item pertamamu lewat form di atas biar bisa langsung dipakai
              cek stok di tab Hari Ini.
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="card empty-state">
            <p className="empty-title">Item nggak ketemu</p>
            <p className="muted-text">
              Coba kata kunci lain buat nyari barangnya.
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            {filteredItems.map((item) => {
              const isEditing = editingId === item.id;
              const isConfirmingDelete = confirmDeleteId === item.id;
              const isDeleting = deletingId === item.id;

              return (
                <article key={item.id} className="card item-card">
                  <div className="item-card-top">
                    <div className="item-identity">
                      <h3 className="item-name">{item.name}</h3>
                      {item.code && (
                        <span className="code-pill">{item.code}</span>
                      )}
                    </div>
                    <div className="stock-pill-group">
                      <span className="stock-pill">
                        Komputer:{' '}
                        <strong>
                          {item.sys_pkg} PKG / {item.sys_frc} FRC
                        </strong>
                      </span>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="inline-panel stack-sm">
                      <p className="inline-panel-title">Edit Stok Komputer</p>
                      {editError && (
                        <div className="alert alert-error" role="alert">
                          {editError}
                        </div>
                      )}
                      <div className="grid-2">
                        <div className="field">
                          <label htmlFor={`edit-pkg-${item.id}`}>PKG</label>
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
                          <label htmlFor={`edit-frc-${item.id}`}>FRC</label>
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
                          onClick={() => handleSaveEdit(item.id)}
                          disabled={savingEdit}
                        >
                          {savingEdit ? 'Menyimpan...' : 'Simpan Stok'}
                        </button>
                      </div>
                    </div>
                  ) : isConfirmingDelete ? (
                    <div className="inline-panel inline-panel-danger stack-sm">
                      <p className="inline-panel-title">
                        Yakin mau hapus &ldquo;{item.name}&rdquo;?
                      </p>
                      <p className="muted-text">
                        Tindakan ini tidak bisa dibatalkan.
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
                          {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => startEdit(item)}
                      >
                        Edit Stok
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-outline"
                        onClick={() => {
                          setEditingId(null);
                          setItemActionError('');
                          setConfirmDeleteId(item.id);
                        }}
                      >
                        Hapus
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
