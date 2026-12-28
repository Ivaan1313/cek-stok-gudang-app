import { useCallback, useState } from 'react';

function readCollapseMap(storageKey) {
  if (typeof window === 'undefined' || !storageKey) return {};
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'boolean') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeCollapseMap(storageKey, map) {
  if (typeof window === 'undefined' || !storageKey) return;
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Abaikan jika sessionStorage penuh atau diblokir mode privat
  }
}

/**
 * Simpan override keadaan lipatan bagian di sessionStorage selama sesi aktif.
 * Hanya menyimpan boolean UI (bukan data bisnis).
 */
export function useSessionCollapseMap(storageKey) {
  const [overrides, setOverrides] = useState(() => readCollapseMap(storageKey));

  const setOpen = useCallback(
    (sectionId, nextOpen) => {
      const key = String(sectionId);
      const val = Boolean(nextOpen);
      setOverrides((prev) => {
        if (prev[key] === val) return prev;
        const next = { ...prev, [key]: val };
        writeCollapseMap(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const clearOverride = useCallback(
    (sectionId) => {
      const key = String(sectionId);
      setOverrides((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        writeCollapseMap(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const getOpen = useCallback(
    (sectionId, defaultOpen) => {
      const key = String(sectionId);
      if (key in overrides) {
        return overrides[key];
      }
      return Boolean(defaultOpen);
    },
    [overrides]
  );

  const toggle = useCallback(
    (sectionId, currentOpen) => {
      setOpen(sectionId, !currentOpen);
    },
    [setOpen]
  );

  return {
    overrides,
    getOpen,
    setOpen,
    toggle,
    clearOverride,
  };
}
