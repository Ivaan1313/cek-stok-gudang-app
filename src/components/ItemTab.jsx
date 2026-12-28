import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDateID,
  formatPkgFrc,
  formatTodayLongID,
  getItemOut,
  getTodayDateStr,
  parseNonNegInt,
} from '../lib/format';
import {
  DEFAULT_JUMLAH_GRUP,
  GRUP_RBT,
  MAX_JUMLAH_GRUP,
  MIN_JUMLAH_GRUP,
  bagiGrup,
  daftarGrup,
  grupHariKerjaBerikutnya,
  hitungGrupHariIni,
  isAkhirPekan,
  isRbtGrup,
  isSenin,
  normalizeGrupCode,
  normalizeJumlahGrup,
  parseGrupNomor,
} from '../lib/grup';
import {
  analisisTandaiKode,
  filterPegangan,
  getItemCekScope,
  getPeganganItems,
  isModePegangan,
  isPegangan,
  parseDaftarKode,
} from '../lib/pegangan';

const PREVIEW_LIMIT = 15;
const MISSING_CODES_LIMIT = 15;
const ALL_GRUP_OPTIONS = daftarGrup(MAX_JUMLAH_GRUP);
const JUMLAH_GRUP_CHOICES = Array.from(
  { length: MAX_JUMLAH_GRUP - MIN_JUMLAH_GRUP + 1 },
  (_, idx) => MIN_JUMLAH_GRUP + idx
);

export default function ItemTab({
  items,
  today,
  settings,
  loading,
  onAddItem,
  onUpdateItemStock,
  onDeleteItem,
  onImportMontok,
  onLinkBarcode,
  onSaveSettings,
  onBagiGrup,
  onSetItemPegangan,
  onBulkSetPegangan,
}) {
  const effectiveToday = today || getTodayDateStr();
  const safeJumlahGrupSetting = normalizeJumlahGrup(
    settings?.jumlah_grup ?? DEFAULT_JUMLAH_GRUP
  );
  const safeAnchorGrupSetting = Math.min(
    safeJumlahGrupSetting,
    Math.max(1, parseGrupNomor(settings?.anchor_grup, 1))
  );
  const safeAnchorDateSetting = settings?.anchor_date || null;

  // State Grup Cek Bergilir
  const [selectedJumlahGrup, setSelectedJumlahGrup] = useState(
    safeJumlahGrupSetting
  );
  const [grupPreview, setGrupPreview] = useState(null);
  const [savingBagiGrup, setSavingBagiGrup] = useState(false);
  const [bagiGrupError, setBagiGrupError] = useState('');
  const [bagiGrupResult, setBagiGrupResult] = useState(null);

  // State pengaturan rotasi (anchor)
  const [anchorDateInput, setAnchorDateInput] = useState(
    safeAnchorDateSetting || effectiveToday
  );
  const [anchorGrupInput, setAnchorGrupInput] = useState(
    String(safeAnchorGrupSetting)
  );
  const [savingRotation, setSavingRotation] = useState(false);
  const [rotationError, setRotationError] = useState('');
  const [rotationSuccess, setRotationSuccess] = useState('');

  useEffect(() => {
    setSelectedJumlahGrup(safeJumlahGrupSetting);
  }, [safeJumlahGrupSetting]);

  useEffect(() => {
    setAnchorDateInput(safeAnchorDateSetting || effectiveToday);
    setAnchorGrupInput(String(safeAnchorGrupSetting));
  }, [safeAnchorDateSetting, safeAnchorGrupSetting, effectiveToday]);
  // State Import MONTOK PDF
  const pdfInputRef = useRef(null);
  const [parsingPdf, setParsingPdf] = useState(false);
  const [importingMontok, setImportingMontok] = useState(false);
  const [montokError, setMontokError] = useState('');
  const [montokResult, setMontokResult] = useState(null);
  const [montokPreview, setMontokPreview] = useState(null);
  const [includeNewItems, setIncludeNewItems] = useState(false);
  const [showAllPreview, setShowAllPreview] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [newGrup, setNewGrup] = useState('');
  const [newPegangan, setNewPegangan] = useState(false);
  const [sysPkg, setSysPkg] = useState('');
  const [sysFrc, setSysFrc] = useState('');
  const [availPkg, setAvailPkg] = useState('');
  const [availFrc, setAvailFrc] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  // State Item Pegangan (tandai massal dari daftar kode)
  const [bulkKodeText, setBulkKodeText] = useState('');
  const [bulkPreviewCodes, setBulkPreviewCodes] = useState(null);
  const [showAllMissingCodes, setShowAllMissingCodes] = useState(false);
  const [savingBulkPegangan, setSavingBulkPegangan] = useState(false);
  const [bulkPeganganError, setBulkPeganganError] = useState('');
  const [bulkPeganganResult, setBulkPeganganResult] = useState(null);

  // Filter & pencarian Daftar Item
  const [peganganFilter, setPeganganFilter] = useState('semua');
  const [search, setSearch] = useState('');

  // State edit stok, grup & pegangan item
  const [editingId, setEditingId] = useState(null);
  const [editPkg, setEditPkg] = useState('');
  const [editFrc, setEditFrc] = useState('');
  const [editAvailPkg, setEditAvailPkg] = useState('');
  const [editAvailFrc, setEditAvailFrc] = useState('');
  const [editGrup, setEditGrup] = useState('');
  const [editPegangan, setEditPegangan] = useState(false);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // State toggle pegangan per item
  const [togglingPeganganIds, setTogglingPeganganIds] = useState({});
  const [peganganItemErrors, setPeganganItemErrors] = useState({});

  // State konfirmasi hapus per item
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [itemActionError, setItemActionError] = useState('');

  // State lepas barcode per item
  const [confirmUnlinkId, setConfirmUnlinkId] = useState(null);
  const [unlinkingId, setUnlinkingId] = useState(null);

  // Cakupan Item Pegangan
  const peganganItems = useMemo(() => getPeganganItems(items), [items]);
  const peganganCount = peganganItems.length;
  const nonPeganganCount = items.length - peganganCount;
  const modePegangan = useMemo(() => isModePegangan(items), [items]);
  const cekScopeItems = useMemo(() => getItemCekScope(items), [items]);
  const rbtScopeCount = useMemo(
    () => cekScopeItems.filter((it) => isRbtGrup(it.grup)).length,
    [cekScopeItems]
  );
  const nonRbtScopeCount = cekScopeItems.length - rbtScopeCount;

  const scopeSignature = useMemo(
    () =>
      cekScopeItems
        .map((it) => `${it.id}:${isRbtGrup(it.grup) ? 'R' : 'G'}`)
        .join(','),
    [cekScopeItems]
  );

  // Bersihkan pratinjau pembagian grup jika cakupan item berubah
  useEffect(() => {
    setGrupPreview(null);
  }, [scopeSignature]);

  // Pratinjau analisis tandai pegangan dari daftar kode
  const bulkAnalysis = useMemo(() => {
    if (!bulkPreviewCodes) return null;
    return analisisTandaiKode(items, bulkPreviewCodes);
  }, [items, bulkPreviewCodes]);

  // Ringkasan distribusi grup item dalam cakupan cek saat ini
  const grupDistribution = useMemo(() => {
    const counts = new Map();
    for (const g of daftarGrup(safeJumlahGrupSetting)) {
      counts.set(g, 0);
    }
    let rbtCount = 0;
    let unassignedCount = 0;

    for (const item of cekScopeItems) {
      const gCode = normalizeGrupCode(item.grup);
      if (gCode === GRUP_RBT) {
        rbtCount += 1;
      } else if (gCode) {
        counts.set(gCode, (counts.get(gCode) || 0) + 1);
      } else {
        unassignedCount += 1;
      }
    }

    const entries = Array.from(counts.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'id', { numeric: true })
    );

    return { entries, rbtCount, unassignedCount };
  }, [cekScopeItems, safeJumlahGrupSetting]);

  // Grup hari ini menurut pengaturan tersimpan
  const todayIsWeekend = isAkhirPekan(effectiveToday);
  const todayIsMonday = !todayIsWeekend && isSenin(effectiveToday);
  const todayGrupCurrent = useMemo(
    () =>
      hitungGrupHariIni(
        effectiveToday,
        safeAnchorDateSetting,
        safeAnchorGrupSetting,
        safeJumlahGrupSetting
      ),
    [
      effectiveToday,
      safeAnchorDateSetting,
      safeAnchorGrupSetting,
      safeJumlahGrupSetting,
    ]
  );

  const nextWorkdayCurrent = useMemo(
    () =>
      grupHariKerjaBerikutnya(
        effectiveToday,
        safeAnchorDateSetting,
        safeAnchorGrupSetting,
        safeJumlahGrupSetting
      ),
    [
      effectiveToday,
      safeAnchorDateSetting,
      safeAnchorGrupSetting,
      safeJumlahGrupSetting,
    ]
  );

  // Ringkasan pratinjau pembagian grup otomatis
  const grupPreviewSummary = useMemo(() => {
    if (!grupPreview) return null;
    const grouped = new Map();
    for (const g of daftarGrup(grupPreview.jumlahGrup)) {
      grouped.set(g, []);
    }
    for (const entry of grupPreview.assignments) {
      const list = grouped.get(entry.grup);
      if (list) list.push(entry.item);
    }
    return Array.from(grouped.entries()).map(([grup, list]) => ({
      grup,
      count: list.length,
      samples: list.slice(0, 4),
    }));
  }, [grupPreview]);

  function handlePreviewBagiGrup() {
    if (nonRbtScopeCount === 0 || savingBagiGrup) return;
    setBagiGrupError('');
    setBagiGrupResult(null);
    const assignments = bagiGrup(cekScopeItems, selectedJumlahGrup);
    setGrupPreview({
      jumlahGrup: selectedJumlahGrup,
      assignments,
      rbtExcludedCount: rbtScopeCount,
    });
  }

  function handlePreviewBulkPegangan() {
    if (savingBulkPegangan) return;
    setBulkPeganganError('');
    setBulkPeganganResult(null);
    const parsedCodes = parseDaftarKode(bulkKodeText);
    if (parsedCodes.length === 0) {
      setBulkPreviewCodes(null);
      setBulkPeganganError('Masukkan minimal satu kode item dulu ya.');
      return;
    }
    setBulkPreviewCodes(parsedCodes);
    setShowAllMissingCodes(false);
  }

  function handleCancelBulkPegangan() {
    if (savingBulkPegangan) return;
    setBulkPreviewCodes(null);
    setBulkPeganganError('');
    setShowAllMissingCodes(false);
  }

  async function handleConfirmBulkPegangan() {
    if (!bulkAnalysis || !onBulkSetPegangan || savingBulkPegangan) return;
    const idsToMark = bulkAnalysis.toMarkItems.map((it) => it.id);
    if (idsToMark.length === 0) return;

    setBulkPeganganError('');
    setBulkPeganganResult(null);
    setSavingBulkPegangan(true);
    try {
      const res = await onBulkSetPegangan(idsToMark, true);
      setBulkPeganganResult({
        ...res,
        requestedCount: idsToMark.length,
        alreadyPeganganCount: bulkAnalysis.alreadyPeganganItems.length,
        missingCount: bulkAnalysis.missingCodes.length,
      });

      const hasFailure =
        res.failedCount > 0 || (res.errors && res.errors.length > 0);
      if (res.updatedCount > 0 || !hasFailure) {
        setBulkPreviewCodes(null);
        setShowAllMissingCodes(false);
      }
      if (!hasFailure) {
        setBulkKodeText('');
      }
    } catch (err) {
      setBulkPeganganError(
        `Gagal menandai item pegangan: ${err?.message || 'terjadi kesalahan'}`
      );
    } finally {
      setSavingBulkPegangan(false);
    }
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
        [item.id]: `Gagal ubah status pegangan: ${err?.message || 'terjadi kesalahan'}`,
      }));
    } finally {
      setTogglingPeganganIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  }

  function handleCancelBagiGrup() {
    if (savingBagiGrup) return;
    setGrupPreview(null);
    setBagiGrupError('');
  }

  async function handleConfirmBagiGrup() {
    if (!grupPreview || !onBagiGrup || savingBagiGrup) return;
    setBagiGrupError('');
    setBagiGrupResult(null);
    setSavingBagiGrup(true);
    try {
      const res = await onBagiGrup(
        grupPreview.assignments,
        grupPreview.jumlahGrup
      );
      setBagiGrupResult({
        ...res,
        jumlahGrup: grupPreview.jumlahGrup,
        anchorDate: effectiveToday,
      });
      if (res.updatedCount > 0 || res.failedCount === 0) {
        setGrupPreview(null);
      }
    } catch (err) {
      setBagiGrupError(
        `Gagal menyimpan pembagian grup: ${err?.message || 'terjadi kesalahan'}`
      );
    } finally {
      setSavingBagiGrup(false);
    }
  }

  async function handleSaveRotationSubmit(e) {
    e.preventDefault();
    if (!onSaveSettings || savingRotation) return;
    setRotationError('');
    setRotationSuccess('');

    if (!anchorDateInput) {
      setRotationError('Pilih tanggal anchor dulu ya.');
      return;
    }

    const parsedAnchorGrup = parseGrupNomor(anchorGrupInput, 1);
    if (parsedAnchorGrup < 1 || parsedAnchorGrup > safeJumlahGrupSetting) {
      setRotationError(
        `Grup anchor harus antara G1 sampai G${safeJumlahGrupSetting}.`
      );
      return;
    }

    setSavingRotation(true);
    const res = await onSaveSettings({
      anchor_date: anchorDateInput,
      anchor_grup: parsedAnchorGrup,
    });
    setSavingRotation(false);

    if (res?.error) {
      setRotationError(res.error);
      return;
    }

    const updatedTodayGrup = hitungGrupHariIni(
      effectiveToday,
      anchorDateInput,
      parsedAnchorGrup,
      safeJumlahGrupSetting
    );
    const nextInfo = grupHariKerjaBerikutnya(
      effectiveToday,
      anchorDateInput,
      parsedAnchorGrup,
      safeJumlahGrupSetting
    );

    if (updatedTodayGrup) {
      setRotationSuccess(
        `Pengaturan rotasi tersimpan! Grup hari ini: ${updatedTodayGrup}.`
      );
    } else if (nextInfo) {
      setRotationSuccess(
        `Pengaturan rotasi tersimpan! Hari ini akhir pekan — hari kerja berikutnya (${formatDateID(nextInfo.tanggal)}): ${nextInfo.grup}.`
      );
    } else {
      setRotationSuccess('Pengaturan rotasi berhasil disimpan.');
    }
  }

  // Hitung pratinjau MONTOK terhadap daftar item saat ini
  const previewAnalysis = useMemo(() => {
    if (!montokPreview) return null;

    const existingByCode = new Map();
    for (const item of items) {
      if (!item.code) continue;
      const list = existingByCode.get(item.code);
      if (list) {
        list.push(item);
      } else {
        existingByCode.set(item.code, [item]);
      }
    }

    const rows = [];
    const matchedRows = [];
    const newRows = [];
    let negativeCount = 0;

    for (const parsed of montokPreview.items) {
      const existingMatches = existingByCode.get(parsed.code) || [];
      const isMatched = existingMatches.length > 0;
      const safePkg = Math.max(0, parsed.onhandPkg);
      const safeFrc = Math.max(0, parsed.onhandFrc);
      const rawAvailPkg = parsed.availPkg ?? 0;
      const rawAvailFrc = parsed.availFrc ?? 0;
      const safeAvailPkg = Math.max(0, rawAvailPkg);
      const safeAvailFrc = Math.max(0, rawAvailFrc);
      const negativeOnHand =
        parsed.negativePkg || parsed.onhandPkg < 0 || parsed.onhandFrc < 0;
      const negativeAvail = rawAvailPkg < 0 || rawAvailFrc < 0;

      if (negativeOnHand || negativeAvail) {
        negativeCount += 1;
      }

      const row = {
        ...parsed,
        availPkg: rawAvailPkg,
        availFrc: rawAvailFrc,
        isMatched,
        existingMatches,
        safePkg,
        safeFrc,
        safeAvailPkg,
        safeAvailFrc,
        negativeOnHand,
        negativeAvail,
      };
      rows.push(row);
      if (isMatched) {
        matchedRows.push(row);
      } else {
        newRows.push(row);
      }
    }

    return {
      rows,
      matchedRows,
      newRows,
      totalCount: rows.length,
      matchedCount: matchedRows.length,
      newCount: newRows.length,
      negativeCount,
    };
  }, [montokPreview, items]);

  function handlePickPdfClick() {
    if (parsingPdf || importingMontok) return;
    pdfInputRef.current?.click();
  }

  async function handlePdfFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMontokError('');
    setMontokResult(null);

    const lowerName = (file.name || '').toLowerCase();
    const isPdfType = file.type === 'application/pdf';
    const isPdfName = lowerName.endsWith('.pdf');

    if (!isPdfType && !isPdfName) {
      setMontokPreview(null);
      setMontokError(
        'File yang dipilih bukan PDF. Pilih file laporan MONTOK berformat .pdf ya.'
      );
      return;
    }

    setParsingPdf(true);
    try {
      const { parseMontokPdfFile } = await import('../lib/montokPdf');
      const { items: parsedItems } = await parseMontokPdfFile(file);

      if (!parsedItems || parsedItems.length === 0) {
        setMontokPreview(null);
        setMontokError(
          'Nggak ada baris item MONTOK yang terbaca dari file ini. Pastikan PDF yang dipilih benar-benar laporan MONITORING STOCK.'
        );
        return;
      }

      setMontokPreview({
        fileName: file.name,
        items: parsedItems,
      });
      setIncludeNewItems(false);
      setShowAllPreview(false);
    } catch (err) {
      setMontokPreview(null);
      if (err?.name === 'PasswordException') {
        setMontokError(
          'File PDF dikunci password, jadi nggak bisa dibaca. Buka kuncinya dulu lalu coba lagi ya.'
        );
      } else if (err?.name === 'InvalidPDFException') {
        setMontokError(
          'File ini bukan PDF yang valid atau isinya rusak. Coba pilih file MONTOK aslinya lagi ya.'
        );
      } else {
        // Tampilkan detail error aslinya biar penyebabnya jelas, bukan
        // menyalahkan file-nya padahal yang gagal bisa jadi browsernya.
        const detail = err?.message ? ` (${err.message})` : '';
        setMontokError(
          `Gagal membaca PDF di browser ini${detail}. Coba muat ulang halaman lalu pilih filenya lagi; kalau tetap gagal, kabari detail error ini.`
        );
      }
    } finally {
      setParsingPdf(false);
    }
  }

  function handleCancelMontok() {
    if (importingMontok) return;
    setMontokPreview(null);
    setMontokError('');
    setIncludeNewItems(false);
    setShowAllPreview(false);
  }

  async function handleConfirmMontokImport() {
    if (!previewAnalysis || !onImportMontok || importingMontok) return;

    const updates = [];
    for (const row of previewAnalysis.matchedRows) {
      for (const existing of row.existingMatches) {
        updates.push({
          id: existing.id,
          code: row.code,
          name: existing.name,
          sys_pkg: row.safePkg,
          sys_frc: row.safeFrc,
          avail_pkg: row.safeAvailPkg,
          avail_frc: row.safeAvailFrc,
        });
      }
    }

    const inserts = includeNewItems
      ? previewAnalysis.newRows.map((row) => ({
          code: row.code,
          name: row.name,
          sys_pkg: row.safePkg,
          sys_frc: row.safeFrc,
          avail_pkg: row.safeAvailPkg,
          avail_frc: row.safeAvailFrc,
        }))
      : [];

    if (updates.length === 0 && inserts.length === 0) {
      setMontokError(
        'Belum ada item yang akan diubah. Centang "Tambahkan item baru juga" kalau mau memasukkan item baru.'
      );
      return;
    }

    setMontokError('');
    setMontokResult(null);
    setImportingMontok(true);

    try {
      const res = await onImportMontok({ updates, inserts });
      setMontokResult(res);

      const hasSuccess = res.updatedCount > 0 || res.insertedCount > 0;
      const hasFailure =
        res.updateFailedCount > 0 ||
        res.insertFailedCount > 0 ||
        (res.errors && res.errors.length > 0);

      if (!hasFailure || hasSuccess) {
        setMontokPreview(null);
        setIncludeNewItems(false);
        setShowAllPreview(false);
      }
    } catch (err) {
      setMontokError(
        `Gagal menjalankan import MONTOK: ${err?.message || 'terjadi kesalahan'}`
      );
    } finally {
      setImportingMontok(false);
    }
  }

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
      setFormError(`Stok OnHand/Komputer PKG: ${pkgParsed.error}`);
      return;
    }

    const frcParsed = parseNonNegInt(sysFrc, 0);
    if (!frcParsed.ok) {
      setFormError(`Stok OnHand/Komputer FRC: ${frcParsed.error}`);
      return;
    }

    const availPkgParsed = parseNonNegInt(availPkg, 0);
    if (!availPkgParsed.ok) {
      setFormError(`Stok Available PKG: ${availPkgParsed.error}`);
      return;
    }

    const availFrcParsed = parseNonNegInt(availFrc, 0);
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

    if (result.error) {
      setFormError(result.error);
      return;
    }

    setCode('');
    setName('');
    setNewGrup('');
    setNewPegangan(false);
    setSysPkg('');
    setSysFrc('');
    setAvailPkg('');
    setAvailFrc('');
    setFormSuccess(`Item "${cleanName}" berhasil ditambah.`);
  }

  function startEdit(item) {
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
  }

  function cancelEdit() {
    setEditingId(null);
    setEditError('');
  }

  async function handleSaveEdit(itemId) {
    setEditError('');
    const pkgParsed = parseNonNegInt(editPkg, 0);
    if (!pkgParsed.ok) {
      setEditError(`OnHand/Komputer PKG: ${pkgParsed.error}`);
      return;
    }
    const frcParsed = parseNonNegInt(editFrc, 0);
    if (!frcParsed.ok) {
      setEditError(`OnHand/Komputer FRC: ${frcParsed.error}`);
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

    setSavingEdit(true);
    const result = await onUpdateItemStock(itemId, {
      sys_pkg: pkgParsed.value,
      sys_frc: frcParsed.value,
      avail_pkg: availPkgParsed.value,
      avail_frc: availFrcParsed.value,
      grup: editGrup || null,
      pegangan: editPegangan,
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

  const peganganFilteredItems = useMemo(
    () => filterPegangan(items, peganganFilter),
    [items, peganganFilter]
  );

  const query = search.trim().toLowerCase();
  const filteredItems = query
    ? peganganFilteredItems.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          (item.code && item.code.toLowerCase().includes(query)) ||
          (item.grup && item.grup.toLowerCase().includes(query)) ||
          (item.barcode && item.barcode.toLowerCase().includes(query))
      )
    : peganganFilteredItems;

  const isDaftarFiltered = peganganFilter !== 'semua' || query.length > 0;

  const visibleMissingCodes = bulkAnalysis
    ? showAllMissingCodes
      ? bulkAnalysis.missingCodes
      : bulkAnalysis.missingCodes.slice(0, MISSING_CODES_LIMIT)
    : [];
  const hiddenMissingCount = bulkAnalysis
    ? Math.max(0, bulkAnalysis.missingCodes.length - visibleMissingCodes.length)
    : 0;

  const canConfirmMontok =
    Boolean(previewAnalysis) &&
    !parsingPdf &&
    !importingMontok &&
    (previewAnalysis.matchedCount > 0 ||
      (includeNewItems && previewAnalysis.newCount > 0));

  const visiblePreviewRows = previewAnalysis
    ? showAllPreview
      ? previewAnalysis.rows
      : previewAnalysis.rows.slice(0, PREVIEW_LIMIT)
    : [];
  const hiddenPreviewCount = previewAnalysis
    ? Math.max(0, previewAnalysis.rows.length - visiblePreviewRows.length)
    : 0;

  return (
    <div className="stack-lg">
      <section className="card stack-md">
        <div>
          <h2 className="section-title">Import MONTOK</h2>
          <p className="muted-text">
            Pilih file PDF laporan MONITORING STOCK (MONTOK) buat update stok
            OnHand/Komputer dan Available secara otomatis. Kamu bakal lihat
            pratinjau dulu sebelum data berubah.
          </p>
        </div>

        <input
          ref={pdfInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only-input"
          onChange={handlePdfFileChange}
          disabled={parsingPdf || importingMontok}
          aria-label="Pilih file PDF MONTOK"
        />

        <button
          type="button"
          className={`btn btn-block ${
            previewAnalysis ? 'btn-secondary' : 'btn-primary'
          }`}
          onClick={handlePickPdfClick}
          disabled={parsingPdf || importingMontok}
        >
          {parsingPdf
            ? 'Lagi membaca PDF MONTOK...'
            : previewAnalysis
              ? 'Pilih File PDF Lain'
              : 'Pilih File PDF MONTOK'}
        </button>

        {montokError && (
          <div className="alert alert-error" role="alert">
            {montokError}
          </div>
        )}

        {montokResult && (() => {
          const totalFailed =
            montokResult.updateFailedCount + montokResult.insertFailedCount;
          const hasErrors =
            totalFailed > 0 ||
            (montokResult.errors && montokResult.errors.length > 0);
          const hasSuccess =
            montokResult.updatedCount > 0 || montokResult.insertedCount > 0;
          const alertClass = !hasErrors
            ? 'alert-success'
            : hasSuccess
              ? 'alert-warn'
              : 'alert-error';

          return (
            <div
              className={`alert ${alertClass} stack-sm`}
              role={hasErrors ? 'alert' : 'status'}
            >
              <div>
                <strong>
                  {!hasErrors
                    ? 'Import MONTOK selesai!'
                    : hasSuccess
                      ? 'Import MONTOK selesai sebagian'
                      : 'Import MONTOK gagal'}
                </strong>
                <div>
                  Berhasil update: <strong>{montokResult.updatedCount}</strong>{' '}
                  item
                  {montokResult.updateFailedCount > 0 && (
                    <> (gagal update: {montokResult.updateFailedCount})</>
                  )}
                  {' · '}
                  Item baru ditambah:{' '}
                  <strong>{montokResult.insertedCount}</strong>
                  {montokResult.insertFailedCount > 0 && (
                    <> (gagal tambah: {montokResult.insertFailedCount})</>
                  )}
                </div>
              </div>

              {montokResult.errors && montokResult.errors.length > 0 && (
                <ul className="montok-error-list">
                  {montokResult.errors.slice(0, 3).map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                  {montokResult.errors.length > 3 && (
                    <li>
                      ...dan {montokResult.errors.length - 3} error lainnya.
                    </li>
                  )}
                </ul>
              )}
            </div>
          );
        })()}

        {previewAnalysis && (
          <div className="inline-panel stack-md">
            <div className="stack-sm">
              <p className="inline-panel-title">
                Pratinjau: {montokPreview.fileName}
              </p>
              <p className="muted-text small-note">
                Stok OnHand/Komputer dan Available ikut diupdate dari MONTOK.
              </p>

              <div className="montok-stats-grid">
                <div className="montok-stat-box">
                  <span className="montok-stat-label">Terbaca di PDF</span>
                  <strong className="montok-stat-val num">
                    {previewAnalysis.totalCount}
                  </strong>
                </div>
                <div className="montok-stat-box">
                  <span className="montok-stat-label">Kode cocok</span>
                  <strong className="montok-stat-val num">
                    {previewAnalysis.matchedCount}
                  </strong>
                </div>
                <div className="montok-stat-box">
                  <span className="montok-stat-label">Item baru</span>
                  <strong className="montok-stat-val num">
                    {previewAnalysis.newCount}
                  </strong>
                </div>
                <div className="montok-stat-box">
                  <span className="montok-stat-label">Negatif (jadi 0)</span>
                  <strong className="montok-stat-val num">
                    {previewAnalysis.negativeCount}
                  </strong>
                </div>
              </div>

              {previewAnalysis.negativeCount > 0 && (
                <div className="alert alert-warn" role="note">
                  Ada <strong>{previewAnalysis.negativeCount}</strong> item
                  dengan stok OnHand atau Available negatif di PDF. Saat
                  disimpan, nilai negatif otomatis diubah jadi{' '}
                  <strong>0</strong>.
                </div>
              )}
            </div>

            <div className="montok-preview-list">
              {visiblePreviewRows.map((row) => (
                <div key={row.code} className="montok-preview-row">
                  <div className="montok-preview-head">
                    <div className="montok-preview-ident">
                      <span className="code-pill">{row.code}</span>
                      <span className="montok-preview-name">{row.name}</span>
                    </div>
                    <span
                      className={`badge ${
                        row.isMatched ? 'badge-pas' : 'badge-lebih'
                      }`}
                    >
                      {row.isMatched ? 'Cocok' : 'Baru'}
                    </span>
                  </div>
                  <div className="montok-preview-stocks num">
                    <div className="montok-preview-stock">
                      OnHand:{' '}
                      <strong>
                        {row.onhandPkg} PKG / {row.onhandFrc} FRC
                      </strong>
                      {row.negativeOnHand && (
                        <span className="montok-neg-note">
                          {' '}
                          (disimpan {row.safePkg} PKG / {row.safeFrc} FRC)
                        </span>
                      )}
                    </div>
                    <div className="montok-preview-stock">
                      Available:{' '}
                      <strong>
                        {row.availPkg} PKG / {row.availFrc} FRC
                      </strong>
                      {row.negativeAvail && (
                        <span className="montok-neg-note">
                          {' '}
                          (disimpan {row.safeAvailPkg} PKG / {row.safeAvailFrc}{' '}
                          FRC)
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {previewAnalysis.rows.length > PREVIEW_LIMIT && (
              <div className="montok-more-row">
                <span className="muted-text small-note">
                  {hiddenPreviewCount > 0
                    ? `Menampilkan ${visiblePreviewRows.length} dari ${previewAnalysis.totalCount} item (+${hiddenPreviewCount} item lainnya)`
                    : `Menampilkan semua ${previewAnalysis.totalCount} item`}
                </span>
                <button
                  type="button"
                  className="btn-text-link"
                  onClick={() => setShowAllPreview((v) => !v)}
                  disabled={importingMontok}
                >
                  {hiddenPreviewCount > 0 ? 'Lihat semua' : 'Ringkas'}
                </button>
              </div>
            )}

            <label className="checkbox-row" htmlFor="montok-include-new">
              <input
                id="montok-include-new"
                type="checkbox"
                checked={includeNewItems}
                onChange={(e) => setIncludeNewItems(e.target.checked)}
                disabled={importingMontok || previewAnalysis.newCount === 0}
              />
              <span>
                Tambahkan item baru juga ({previewAnalysis.newCount} item)
              </span>
            </label>

            {previewAnalysis.matchedCount === 0 &&
              !includeNewItems &&
              previewAnalysis.newCount > 0 && (
                <div className="alert alert-info" role="note">
                  Belum ada kode yang cocok dengan daftar item kamu sekarang.
                  Centang <strong>Tambahkan item baru juga</strong> kalau mau
                  langsung tambah item dari PDF ini.
                </div>
              )}

            <div className="stack-sm">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={handleConfirmMontokImport}
                disabled={!canConfirmMontok}
              >
                {importingMontok
                  ? 'Lagi update stok...'
                  : 'Update Stok dari MONTOK'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={handleCancelMontok}
                disabled={importingMontok}
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card pegangan-card stack-md">
        <div className="stack-sm">
          <div className="section-head">
            <h2 className="section-title">Item Pegangan</h2>
            <span
              className={`badge ${
                modePegangan ? 'badge-pegangan-active' : 'badge-done'
              }`}
            >
              {modePegangan ? 'Mode Pegangan Aktif' : 'Mode Lama'}
            </span>
          </div>

          {modePegangan ? (
            <div className="pegangan-mode-box pegangan-mode-box-active">
              <div className="pegangan-mode-count num">
                <strong>{peganganCount}</strong> item pegangan dari{' '}
                <strong>{items.length}</strong> total item
              </div>
              <p className="muted-text small-note">
                Grup Cek Bergilir dan daftar wajib di tab Hari Ini hanya
                menghitung item pegangan. Item bukan pegangan (
                <span className="num">{nonPeganganCount}</span> item) tetap bisa
                dicari atau discan barcode di luar daftar.
              </p>
            </div>
          ) : (
            <div className="pegangan-mode-box">
              <div className="pegangan-mode-count">
                Belum ada item pegangan (mode lama aktif)
              </div>
              <p className="muted-text small-note">
                Saat ini semua <strong className="num">{items.length}</strong>{' '}
                item dipakai untuk Grup Cek Bergilir dan tab Hari Ini. Begitu
                minimal 1 item ditandai sebagai pegangan, daftar wajib otomatis
                fokus ke item pegangan saja.
              </p>
            </div>
          )}
        </div>

        <hr className="grup-divider" />

        <div className="stack-sm">
          <div>
            <h3 className="grup-section-subtitle">Tandai dari daftar kode</h3>
            <p className="muted-text small-note">
              Tempel daftar kode item (pisahkan dengan baris baru, koma, titik
              koma, tab, atau spasi). Cek pratinjau dulu sebelum data diubah.
            </p>
          </div>

          <div className="field">
            <label htmlFor="bulk-pegangan-codes">Daftar Kode Item</label>
            <textarea
              id="bulk-pegangan-codes"
              className="bulk-code-textarea"
              rows={5}
              placeholder={'Contoh:\nSKU-001\nSKU-002, SKU-003'}
              value={bulkKodeText}
              onChange={(e) => {
                setBulkKodeText(e.target.value);
                if (bulkPeganganError) setBulkPeganganError('');
              }}
              disabled={savingBulkPegangan}
            />
          </div>

          <button
            type="button"
            className={`btn btn-block ${
              bulkAnalysis ? 'btn-secondary' : 'btn-primary'
            }`}
            onClick={handlePreviewBulkPegangan}
            disabled={savingBulkPegangan || bulkKodeText.trim().length === 0}
          >
            {bulkAnalysis ? 'Perbarui Pratinjau' : 'Lihat Pratinjau'}
          </button>

          {bulkPeganganError && (
            <div className="alert alert-error" role="alert">
              {bulkPeganganError}
            </div>
          )}

          {bulkPeganganResult && (() => {
            const hasErrors =
              bulkPeganganResult.failedCount > 0 ||
              (bulkPeganganResult.errors &&
                bulkPeganganResult.errors.length > 0);
            const alertClass = !hasErrors
              ? 'alert-success'
              : bulkPeganganResult.updatedCount > 0
                ? 'alert-warn'
                : 'alert-error';
            return (
              <div
                className={`alert ${alertClass} stack-sm`}
                role={hasErrors ? 'alert' : 'status'}
              >
                <div>
                  <strong>
                    {!hasErrors
                      ? 'Item pegangan berhasil ditandai!'
                      : bulkPeganganResult.updatedCount > 0
                        ? 'Tandai item pegangan selesai sebagian'
                        : 'Gagal menandai item pegangan'}
                  </strong>
                  <div>
                    Berhasil ditandai:{' '}
                    <strong className="num">
                      {bulkPeganganResult.updatedCount}
                    </strong>{' '}
                    item
                    {bulkPeganganResult.failedCount > 0 && (
                      <>
                        {' '}
                        (gagal:{' '}
                        <strong className="num">
                          {bulkPeganganResult.failedCount}
                        </strong>
                        )
                      </>
                    )}
                    {bulkPeganganResult.alreadyPeganganCount > 0 && (
                      <>
                        {' '}
                        · sudah pegangan:{' '}
                        <span className="num">
                          {bulkPeganganResult.alreadyPeganganCount}
                        </span>
                      </>
                    )}
                    {bulkPeganganResult.missingCount > 0 && (
                      <>
                        {' '}
                        · tidak ditemukan:{' '}
                        <span className="num">
                          {bulkPeganganResult.missingCount}
                        </span>
                      </>
                    )}
                    .
                  </div>
                </div>
                {bulkPeganganResult.errors &&
                  bulkPeganganResult.errors.length > 0 && (
                    <ul className="montok-error-list">
                      {bulkPeganganResult.errors.slice(0, 3).map((msg, idx) => (
                        <li key={idx}>{msg}</li>
                      ))}
                      {bulkPeganganResult.errors.length > 3 && (
                        <li>
                          ...dan {bulkPeganganResult.errors.length - 3} error
                          lainnya.
                        </li>
                      )}
                    </ul>
                  )}
              </div>
            );
          })()}

          {bulkAnalysis && (
            <div className="inline-panel stack-md">
              <div className="stack-sm">
                <p className="inline-panel-title">
                  Pratinjau Tandai Item Pegangan
                </p>
                <p className="muted-text small-note">
                  Belum ada data yang berubah. Periksa ringkasan di bawah lalu
                  konfirmasi untuk menandai item.
                </p>

                <div className="montok-stats-grid">
                  <div className="montok-stat-box">
                    <span className="montok-stat-label">Kode unik</span>
                    <strong className="montok-stat-val num">
                      {bulkAnalysis.codes.length}
                    </strong>
                  </div>
                  <div className="montok-stat-box">
                    <span className="montok-stat-label">Item cocok</span>
                    <strong className="montok-stat-val num">
                      {bulkAnalysis.matchedItems.length}
                    </strong>
                    {bulkAnalysis.matchedItems.length >
                      bulkAnalysis.matchedCodes.length && (
                      <span className="muted-text small-note">
                        dari {bulkAnalysis.matchedCodes.length} kode cocok
                      </span>
                    )}
                  </div>
                  <div className="montok-stat-box">
                    <span className="montok-stat-label">Sudah pegangan</span>
                    <strong className="montok-stat-val num">
                      {bulkAnalysis.alreadyPeganganItems.length}
                    </strong>
                  </div>
                  <div className="montok-stat-box pegangan-stat-highlight">
                    <span className="montok-stat-label">Akan ditandai</span>
                    <strong className="montok-stat-val num">
                      {bulkAnalysis.toMarkItems.length}
                    </strong>
                  </div>
                </div>

                {bulkAnalysis.missingCodes.length > 0 && (
                  <div className="pegangan-missing-box stack-sm">
                    <div className="pegangan-missing-head">
                      <strong>
                        Kode tidak ditemukan ({bulkAnalysis.missingCodes.length}
                        )
                      </strong>
                    </div>
                    <div className="pegangan-missing-chips">
                      {visibleMissingCodes.map((missingCode) => (
                        <span
                          key={missingCode}
                          className="code-pill pegangan-missing-pill"
                        >
                          {missingCode}
                        </span>
                      ))}
                    </div>
                    {bulkAnalysis.missingCodes.length > MISSING_CODES_LIMIT && (
                      <div className="montok-more-row">
                        <span className="muted-text small-note">
                          {hiddenMissingCount > 0
                            ? `Menampilkan ${visibleMissingCodes.length} dari ${bulkAnalysis.missingCodes.length} kode (+${hiddenMissingCount} lainnya)`
                            : `Menampilkan semua ${bulkAnalysis.missingCodes.length} kode`}
                        </span>
                        <button
                          type="button"
                          className="btn-text-link"
                          onClick={() => setShowAllMissingCodes((v) => !v)}
                          disabled={savingBulkPegangan}
                        >
                          {hiddenMissingCount > 0 ? 'Lihat semua' : 'Ringkas'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {bulkAnalysis.toMarkItems.length === 0 && (
                  <div className="alert alert-info" role="note">
                    {bulkAnalysis.alreadyPeganganItems.length > 0
                      ? 'Semua item yang cocok sudah berstatus Pegangan, jadi belum ada item baru yang perlu ditandai.'
                      : 'Tidak ada kode yang cocok dengan daftar item saat ini.'}
                  </div>
                )}
              </div>

              <div className="stack-sm">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={handleConfirmBulkPegangan}
                  disabled={
                    savingBulkPegangan || bulkAnalysis.toMarkItems.length === 0
                  }
                >
                  {savingBulkPegangan
                    ? 'Lagi menandai item...'
                    : `Tandai ${bulkAnalysis.toMarkItems.length} Item`}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={handleCancelBulkPegangan}
                  disabled={savingBulkPegangan}
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="card grup-card stack-md">
        <div>
          <h2 className="section-title">Grup Cek Bergilir</h2>
          <p className="muted-text">
            {modePegangan ? (
              <>
                Cakupan aktif:{' '}
                <strong className="num">{cekScopeItems.length}</strong> item
                pegangan (dari total{' '}
                <strong className="num">{items.length}</strong> item). Pembagian
                grup hanya mengatur item pegangan non-RBT dan tidak mengubah
                grup item bukan pegangan maupun item RBT.
              </>
            ) : (
              <>
                Cakupan aktif: semua{' '}
                <strong className="num">{cekScopeItems.length}</strong> item
                (mode lama, karena belum ada item pegangan). Bagi item non-RBT
                ke beberapa grup supaya tiap hari kerja (Senin–Jumat) cukup cek
                1 grup secara bergilir. Item RBT tetap RBT (khusus Senin).
              </>
            )}
          </p>
        </div>

        <div className="grup-status-box">
          <div className="grup-status-label">
            Jadwal hari ini ({formatTodayLongID(effectiveToday)}):
          </div>
          {todayIsWeekend ? (
            <div className="grup-status-value">
              Libur (akhir pekan)
              {nextWorkdayCurrent && (
                <span className="grup-status-sub">
                  {' '}
                  — hari kerja berikutnya ({formatDateID(nextWorkdayCurrent.tanggal)}
                  ): <strong>{nextWorkdayCurrent.grup}</strong>
                </span>
              )}
            </div>
          ) : (
            <div className="grup-status-value">
              <span className="grup-pill grup-pill-lg">
                {todayGrupCurrent || 'G1'}
              </span>
              {todayIsMonday && rbtScopeCount > 0 && (
                <span className="grup-pill grup-pill-lg grup-pill-rbt-lg">
                  + RBT
                </span>
              )}
              <span className="grup-status-sub">
                {safeAnchorDateSetting
                  ? `Anchor: ${formatDateID(safeAnchorDateSetting)} = G${safeAnchorGrupSetting} (${safeJumlahGrupSetting} grup)`
                  : `Belum ada tanggal anchor (default hari ini = G1, ${safeJumlahGrupSetting} grup)`}
              </span>
            </div>
          )}
        </div>

        <div className="stack-sm">
          <span className="grup-sublabel">
            Jumlah item per grup saat ini (
            {modePegangan
              ? `${cekScopeItems.length} item pegangan`
              : `semua ${cekScopeItems.length} item`}
            ):
          </span>
          <div className="grup-summary-chips">
            {grupDistribution.entries.map(([grupLabel, count]) => (
              <div key={grupLabel} className="grup-summary-chip">
                <span className="grup-pill">{grupLabel}</span>
                <strong className="num">{count}</strong>
              </div>
            ))}
            <div className="grup-summary-chip grup-summary-chip-rbt">
              <span className="grup-pill grup-pill-rbt">RBT</span>
              <span className="grup-chip-sub">Senin</span>
              <strong className="num">{grupDistribution.rbtCount}</strong>
            </div>
            <div className="grup-summary-chip grup-summary-chip-muted">
              <span>Belum ada grup</span>
              <strong className="num">{grupDistribution.unassignedCount}</strong>
            </div>
          </div>
        </div>

        <div className="stack-sm">
          <span className="grup-sublabel">Pilih jumlah grup (2–7):</span>
          <div
            className="grup-count-selector"
            role="group"
            aria-label="Pilih jumlah grup cek bergilir"
          >
            {JUMLAH_GRUP_CHOICES.map((num) => (
              <button
                key={num}
                type="button"
                className={`grup-count-btn num ${
                  selectedJumlahGrup === num ? 'active' : ''
                }`}
                aria-pressed={selectedJumlahGrup === num}
                onClick={() => {
                  setSelectedJumlahGrup(num);
                  setGrupPreview(null);
                  setBagiGrupError('');
                }}
                disabled={savingBagiGrup}
              >
                {num}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className={`btn btn-block ${
            grupPreview ? 'btn-secondary' : 'btn-primary'
          }`}
          onClick={handlePreviewBagiGrup}
          disabled={nonRbtScopeCount === 0 || savingBagiGrup}
        >
          {cekScopeItems.length === 0
            ? 'Tambah Item Dulu untuk Bagi Grup'
            : nonRbtScopeCount === 0
              ? 'Semua Item dalam Scope Berstatus RBT'
              : grupPreview
                ? `Buat Ulang Pratinjau (${selectedJumlahGrup} Grup)`
                : modePegangan
                  ? `Bagi Grup Otomatis (${nonRbtScopeCount} Item Pegangan${rbtScopeCount > 0 ? ' Non-RBT' : ''})`
                  : rbtScopeCount > 0
                    ? `Bagi Grup Otomatis (${nonRbtScopeCount} Item Non-RBT)`
                    : 'Bagi Grup Otomatis'}
        </button>

        {bagiGrupError && (
          <div className="alert alert-error" role="alert">
            {bagiGrupError}
          </div>
        )}

        {bagiGrupResult && (() => {
          const hasErrors =
            bagiGrupResult.failedCount > 0 ||
            (bagiGrupResult.errors && bagiGrupResult.errors.length > 0);
          const alertClass = !hasErrors
            ? 'alert-success'
            : bagiGrupResult.updatedCount > 0
              ? 'alert-warn'
              : 'alert-error';
          const nextAfterSave = grupHariKerjaBerikutnya(
            bagiGrupResult.anchorDate,
            bagiGrupResult.anchorDate,
            1,
            bagiGrupResult.jumlahGrup
          );
          return (
            <div
              className={`alert ${alertClass} stack-sm`}
              role={hasErrors ? 'alert' : 'status'}
            >
              <div>
                <strong>
                  {!hasErrors
                    ? 'Pembagian grup tersimpan!'
                    : bagiGrupResult.updatedCount > 0
                      ? 'Pembagian grup tersimpan sebagian'
                      : 'Gagal menyimpan pembagian grup'}
                </strong>
                <div>
                  Berhasil diatur:{' '}
                  <strong>{bagiGrupResult.updatedCount}</strong> item ke{' '}
                  <strong>{bagiGrupResult.jumlahGrup} grup</strong>
                  {bagiGrupResult.failedCount > 0 && (
                    <> (gagal: {bagiGrupResult.failedCount})</>
                  )}
                  .
                </div>
                {bagiGrupResult.updatedCount > 0 && (
                  <div className="small-note">
                    Rotasi dimulai: hari ini (
                    {formatDateID(bagiGrupResult.anchorDate)}) ={' '}
                    <strong>G1</strong>
                    {nextAfterSave && (
                      <>
                        , hari kerja berikutnya (
                        {formatDateID(nextAfterSave.tanggal)}) ={' '}
                        <strong>{nextAfterSave.grup}</strong>, dst.
                      </>
                    )}
                  </div>
                )}
              </div>
              {bagiGrupResult.errors && bagiGrupResult.errors.length > 0 && (
                <ul className="montok-error-list">
                  {bagiGrupResult.errors.slice(0, 3).map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                  {bagiGrupResult.errors.length > 3 && (
                    <li>
                      ...dan {bagiGrupResult.errors.length - 3} error lainnya.
                    </li>
                  )}
                </ul>
              )}
            </div>
          );
        })()}

        {grupPreview && grupPreviewSummary && (
          <div className="inline-panel stack-md">
            <div>
              <p className="inline-panel-title">
                Pratinjau Pembagian ({grupPreview.jumlahGrup} Grup ·{' '}
                {grupPreview.assignments.length}{' '}
                {modePegangan ? 'Item Pegangan' : 'Item'})
              </p>
              <p className="muted-text small-note">
                Belum ada data yang berubah. Urutan mengikuti kode item lalu
                nama item.
                {modePegangan &&
                  ' Grup item bukan pegangan tidak akan diubah.'}
                {grupPreview.rbtExcludedCount > 0 &&
                  ` ${grupPreview.rbtExcludedCount} item RBT tetap RBT dan tidak ikut dibagi.`}{' '}
                Kalau disimpan, hari ini ditetapkan sebagai <strong>G1</strong>.
              </p>
            </div>

            <div className="grup-preview-list">
              {grupPreviewSummary.map((group) => (
                <div key={group.grup} className="grup-preview-card">
                  <div className="grup-preview-head">
                    <span className="grup-pill">{group.grup}</span>
                    <strong className="num">{group.count} item</strong>
                  </div>
                  {group.samples.length > 0 ? (
                    <ul className="grup-preview-samples">
                      {group.samples.map((sample) => (
                        <li key={sample.id}>
                          {sample.code ? `${sample.code} — ` : ''}
                          {sample.name}
                        </li>
                      ))}
                      {group.count > group.samples.length && (
                        <li className="grup-preview-more">
                          ...dan {group.count - group.samples.length} item
                          lainnya
                        </li>
                      )}
                    </ul>
                  ) : (
                    <p className="muted-text small-note">Belum ada item.</p>
                  )}
                </div>
              ))}
            </div>

            <div className="stack-sm">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={handleConfirmBagiGrup}
                disabled={savingBagiGrup}
              >
                {savingBagiGrup
                  ? 'Lagi menyimpan pembagian...'
                  : 'Simpan Pembagian'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={handleCancelBagiGrup}
                disabled={savingBagiGrup}
              >
                Batal
              </button>
            </div>
          </div>
        )}

        <hr className="grup-divider" />

        <form onSubmit={handleSaveRotationSubmit} className="stack-sm" noValidate>
          <div>
            <h3 className="grup-section-subtitle">Pengaturan Rotasi (Anchor)</h3>
            <p className="muted-text small-note">
              Geser jadwal rotasi dengan memilih satu tanggal acuan (anchor) dan
              grup yang berlaku pada tanggal itu.
            </p>
          </div>

          {rotationError && (
            <div className="alert alert-error" role="alert">
              {rotationError}
            </div>
          )}
          {rotationSuccess && (
            <div className="alert alert-success" role="status">
              {rotationSuccess}
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label htmlFor="anchor-date-input">Tanggal Anchor</label>
              <input
                id="anchor-date-input"
                type="date"
                value={anchorDateInput}
                onChange={(e) => {
                  setAnchorDateInput(e.target.value);
                  setRotationSuccess('');
                  setRotationError('');
                }}
                disabled={savingRotation}
              />
            </div>

            <div className="field">
              <label htmlFor="anchor-grup-select">Grup di Tanggal Itu</label>
              <select
                id="anchor-grup-select"
                value={anchorGrupInput}
                onChange={(e) => {
                  setAnchorGrupInput(e.target.value);
                  setRotationSuccess('');
                  setRotationError('');
                }}
                disabled={savingRotation}
              >
                {daftarGrup(safeJumlahGrupSetting).map((gLabel, idx) => (
                  <option key={gLabel} value={String(idx + 1)}>
                    {gLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-secondary btn-block"
            disabled={savingRotation}
          >
            {savingRotation
              ? 'Menyimpan pengaturan...'
              : 'Simpan Pengaturan Rotasi'}
          </button>
        </form>
      </section>

      <section className="card">
        <h2 className="section-title">Tambah Item Baru</h2>
        <p className="muted-text">
          Masukkan daftar barang beserta stok OnHand/Komputer dan Available
          sekarang (satuan PKG dan FRC).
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

          <div className="field">
            <label htmlFor="item-grup">Grup Cek Bergilir (opsional)</label>
            <select
              id="item-grup"
              value={newGrup}
              onChange={(e) => setNewGrup(e.target.value)}
              disabled={savingNew}
            >
              <option value="">Belum ada grup</option>
              {ALL_GRUP_OPTIONS.map((gLabel) => (
                <option key={gLabel} value={gLabel}>
                  {gLabel}
                </option>
              ))}
              <option value={GRUP_RBT}>RBT (khusus Senin)</option>
            </select>
          </div>

          <label className="checkbox-row" htmlFor="item-new-pegangan">
            <input
              id="item-new-pegangan"
              type="checkbox"
              checked={newPegangan}
              onChange={(e) => setNewPegangan(e.target.checked)}
              disabled={savingNew}
            />
            <span>Item pegangan</span>
          </label>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="item-sys-pkg">OnHand/Komp. PKG</label>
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
              <label htmlFor="item-sys-frc">OnHand/Komp. FRC</label>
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

          <div className="grid-2">
            <div className="field">
              <label htmlFor="item-avail-pkg">Available PKG (opsional)</label>
              <input
                id="item-avail-pkg"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="0"
                value={availPkg}
                onChange={(e) => setAvailPkg(e.target.value)}
                disabled={savingNew}
              />
            </div>

            <div className="field">
              <label htmlFor="item-avail-frc">Available FRC (opsional)</label>
              <input
                id="item-avail-frc"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="0"
                value={availFrc}
                onChange={(e) => setAvailFrc(e.target.value)}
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
          <h2 className="section-title">
            Daftar Item (
            {isDaftarFiltered
              ? `${filteredItems.length} dari ${items.length}`
              : items.length}
            )
          </h2>
        </div>

        {items.length > 0 && (
          <div className="stack-sm">
            <div
              className="pegangan-filter-bar"
              role="group"
              aria-label="Filter item pegangan"
              style={{
                '--active-index':
                  peganganFilter === 'semua'
                    ? 0
                    : peganganFilter === 'pegangan'
                      ? 1
                      : 2,
                '--segment-count': 3,
              }}
            >
              {[
                { id: 'semua', label: 'Semua', count: items.length },
                { id: 'pegangan', label: 'Pegangan', count: peganganCount },
                {
                  id: 'bukan',
                  label: 'Bukan Pegangan',
                  count: nonPeganganCount,
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`pegangan-filter-btn ${
                    peganganFilter === opt.id ? 'active' : ''
                  }`}
                  aria-pressed={peganganFilter === opt.id}
                  onClick={() => setPeganganFilter(opt.id)}
                >
                  <span>{opt.label}</span>
                  <span className="pegangan-filter-count num">{opt.count}</span>
                </button>
              ))}
            </div>

            <div className="field">
              <input
                type="search"
                placeholder="Cari nama, kode, grup, atau barcode item..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari item"
              />
            </div>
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
              {peganganFilter !== 'semua' && !query
                ? 'Belum ada item yang cocok dengan filter ini.'
                : 'Coba ubah filter atau kata kunci lain buat nyari barangnya.'}
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            {filteredItems.map((item) => {
              const itemIsPegangan = isPegangan(item);
              const isTogglingPegangan = Boolean(togglingPeganganIds[item.id]);
              const peganganErr = peganganItemErrors[item.id] || '';
              const isEditing = editingId === item.id;
              const isConfirmingDelete = confirmDeleteId === item.id;
              const isDeleting = deletingId === item.id;
              const isConfirmingUnlink = confirmUnlinkId === item.id;
              const isUnlinking = unlinkingId === item.id;
              const itemOut = getItemOut(
                item.sys_pkg,
                item.sys_frc,
                item.avail_pkg,
                item.avail_frc
              );

              return (
                <article
                  key={item.id}
                  className={`card item-card ${
                    itemIsPegangan ? 'item-card-pegangan' : ''
                  }`}
                >
                  <div className="item-card-top">
                    <div className="item-identity">
                      <h3 className="item-name">{item.name}</h3>
                      {(itemIsPegangan ||
                        item.grup ||
                        item.code ||
                        item.barcode) && (
                        <div className="item-meta-pills">
                          {itemIsPegangan && (
                            <span className="pegangan-pill">Pegangan</span>
                          )}
                          {item.grup && (
                            <span
                              className={`grup-pill ${
                                isRbtGrup(item.grup) ? 'grup-pill-rbt' : ''
                              }`}
                            >
                              {item.grup}
                            </span>
                          )}
                          {item.code && (
                            <span className="code-pill">{item.code}</span>
                          )}
                          {item.barcode && (
                            <span className="barcode-pill num">
                              Barcode: {item.barcode}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="stock-summary-box">
                    <div className="stock-summary-row">
                      <span className="stock-summary-label">
                        OnHand/Komputer
                      </span>
                      <strong className="stock-summary-val num">
                        {formatPkgFrc(item.sys_pkg, item.sys_frc)}
                      </strong>
                    </div>
                    <div className="stock-summary-row">
                      <span className="stock-summary-label">Available</span>
                      <strong className="stock-summary-val num">
                        {formatPkgFrc(item.avail_pkg, item.avail_frc)}
                      </strong>
                    </div>
                    <div className="stock-summary-row stock-summary-row-out">
                      <span className="stock-summary-label">Item Keluar</span>
                      <strong
                        className={`stock-summary-val num ${
                          itemOut.isNegative
                            ? 'stock-out-neg'
                            : itemOut.hasOutgoing
                              ? 'stock-out-pos'
                              : 'stock-out-zero'
                        }`}
                      >
                        {formatPkgFrc(itemOut.pkg, itemOut.frc)}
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
                      <p className="inline-panel-title">
                        Edit Stok, Grup &amp; Pegangan
                      </p>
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
                        <span>Item pegangan</span>
                      </label>
                      <div className="field">
                        <label htmlFor={`edit-grup-${item.id}`}>Grup</label>
                        <select
                          id={`edit-grup-${item.id}`}
                          value={editGrup}
                          onChange={(e) => setEditGrup(e.target.value)}
                          disabled={savingEdit}
                        >
                          <option value="">Belum ada grup</option>
                          {ALL_GRUP_OPTIONS.map((gLabel) => (
                            <option key={gLabel} value={gLabel}>
                              {gLabel}
                            </option>
                          ))}
                          <option value={GRUP_RBT}>RBT (khusus Senin)</option>
                        </select>
                      </div>
                      <div className="grid-2">
                        <div className="field">
                          <label htmlFor={`edit-pkg-${item.id}`}>
                            OnHand/Komp. PKG
                          </label>
                          <input
                            id={`edit-pkg-${item.id}`}
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={editPkg}
                            onChange={(e) => setEditPkg(e.target.value)}
                            disabled={savingEdit}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`edit-frc-${item.id}`}>
                            OnHand/Komp. FRC
                          </label>
                          <input
                            id={`edit-frc-${item.id}`}
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={editFrc}
                            onChange={(e) => setEditFrc(e.target.value)}
                            disabled={savingEdit}
                          />
                        </div>
                      </div>
                      <div className="grid-2">
                        <div className="field">
                          <label htmlFor={`edit-avail-pkg-${item.id}`}>
                            Available PKG (opsional)
                          </label>
                          <input
                            id={`edit-avail-pkg-${item.id}`}
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={editAvailPkg}
                            onChange={(e) => setEditAvailPkg(e.target.value)}
                            disabled={savingEdit}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`edit-avail-frc-${item.id}`}>
                            Available FRC (opsional)
                          </label>
                          <input
                            id={`edit-avail-frc-${item.id}`}
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={editAvailFrc}
                            onChange={(e) => setEditAvailFrc(e.target.value)}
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
                          {savingEdit ? 'Menyimpan...' : 'Simpan'}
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
                  ) : isConfirmingUnlink ? (
                    <div className="inline-panel stack-sm">
                      <p className="inline-panel-title">
                        Lepas barcode <span className="num">{item.barcode}</span>{' '}
                        dari &ldquo;{item.name}&rdquo;?
                      </p>
                      <p className="muted-text small-note">
                        Nanti barcode ini bisa ditautkan ulang kapan saja lewat
                        Scan Barcode.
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
                          {isUnlinking ? 'Melepas...' : 'Ya, Lepas'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="stack-sm">
                      {onSetItemPegangan && (
                        <button
                          type="button"
                          className={`btn btn-block ${
                            itemIsPegangan
                              ? 'btn-pegangan-release'
                              : 'btn-pegangan-mark'
                          }`}
                          onClick={() => handleToggleItemPegangan(item)}
                          disabled={isTogglingPegangan}
                        >
                          {isTogglingPegangan
                            ? 'Menyimpan...'
                            : itemIsPegangan
                              ? 'Lepas Pegangan'
                              : 'Tandai Pegangan'}
                        </button>
                      )}
                      <div className="btn-row">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => startEdit(item)}
                        >
                          Edit Stok &amp; Grup
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-outline"
                          onClick={() => {
                            setEditingId(null);
                            setConfirmUnlinkId(null);
                            setItemActionError('');
                            setConfirmDeleteId(item.id);
                          }}
                        >
                          Hapus
                        </button>
                      </div>
                      {item.barcode && onLinkBarcode && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-block btn-unlink-barcode"
                          onClick={() => {
                            setEditingId(null);
                            setConfirmDeleteId(null);
                            setItemActionError('');
                            setConfirmUnlinkId(item.id);
                          }}
                        >
                          Lepas Barcode
                        </button>
                      )}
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
