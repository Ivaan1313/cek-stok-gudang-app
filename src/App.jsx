import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  formatErrorID,
  formatTodayLongID,
  getTodayDateStr,
} from './lib/format';
import {
  DEFAULT_JUMLAH_GRUP,
  hitungGrupHariIni,
  normalizeGrupCode,
  normalizeJumlahGrup,
  parseGrupNomor,
} from './lib/grup';
import { getItemCekScope } from './lib/pegangan';
import { WAJIB_ALASAN_ALLOWED, hitungDaftarWajib } from './lib/wajib';
import {
  enqueueOfflineCheck,
  isBrowserOnline,
  isLikelyNetworkError,
  loadOfflineSnapshot,
  mergeOfflineChecksIntoList,
  readOfflineCheckQueue,
  removeOfflineCheckFromQueue,
  saveOfflineSnapshot,
} from './lib/offlineQueue';
import {
  appendStockHistory,
  readStockHistory,
} from './lib/stockHistory';
import {
  readLowStockThreshold,
  writeLowStockThreshold,
} from './lib/lowStock';
import { animateModalEnter, animateTabEnter } from './lib/gsapMotion';
import AuthPage from './components/AuthPage';
import HariIniTab from './components/HariIniTab';
import ItemTab from './components/ItemTab';
import TurunBarangTab from './components/TurunBarangTab';
import RiwayatTab from './components/RiwayatTab';
import PengaturanTab from './components/PengaturanTab';
import {
  HariIniIcon,
  ItemIcon,
  LogoIcon,
  PengaturanIcon,
  RefreshIcon,
  RiwayatIcon,
  TurunIcon,
} from './components/NavIcons';

const ITEMS_SELECT =
  'id, code, name, barcode, grup, pegangan, sys_pkg, sys_frc, avail_pkg, avail_frc, created_at';

const TURUN_BARANG_SELECT =
  'id, item_name, qty_pkg, qty_frc, sender, ls_number, note_date, catatan, foto_path';

const TURUN_BUKTI_BUCKET = 'turun-bukti';
const TURUN_FOTO_SIGNED_URL_TTL = 3600;

const DEFAULT_SETTINGS = {
  jumlah_grup: DEFAULT_JUMLAH_GRUP,
  anchor_date: null,
  anchor_grup: 1,
};

const TABS = [
  { id: 'hari_ini', label: 'Hari Ini', shortLabel: 'Hari Ini', title: 'Cek Hari Ini', Icon: HariIniIcon },
  { id: 'item', label: 'Daftar Item', shortLabel: 'Item', title: 'Daftar Item', Icon: ItemIcon },
  { id: 'turun_barang', label: 'Turun Barang', shortLabel: 'Turun', title: 'Turun Barang', Icon: TurunIcon },
  { id: 'riwayat', label: 'Riwayat', shortLabel: 'Riwayat', title: 'Riwayat Cek', Icon: RiwayatIcon },
  { id: 'pengaturan', label: 'Pengaturan', shortLabel: 'Atur', title: 'Pengaturan & Alat', Icon: PengaturanIcon },
];

function getInitials(email) {
  const clean = String(email || '').trim();
  if (!clean) return 'U';
  const local = clean.split('@')[0] || clean;
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);

  const [activeTab, setActiveTab] = useState('hari_ini');
  const [pengaturanFocus, setPengaturanFocus] = useState(null);

  const [items, setItems] = useState([]);
  const [checks, setChecks] = useState([]);
  const [wajibRows, setWajibRows] = useState([]);
  const [turunBarang, setTurunBarang] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [stockHistory, setStockHistory] = useState([]);
  const [lowStockThreshold, setLowStockThreshold] = useState(() =>
    readLowStockThreshold()
  );

  // Offline & Sync state
  const [isOnline, setIsOnline] = useState(() => isBrowserOnline());
  const [offlineQueue, setOfflineQueue] = useState([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');

  // Navigation / Profile popover
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [pendingCheckJumpId, setPendingCheckJumpId] = useState(null);

  const wajibRowsRef = useRef([]);
  const itemsRef = useRef([]);
  const checksRef = useRef([]);
  const syncingRef = useRef(false);
  const profileWrapRef = useRef(null);
  const profilePopoverRef = useRef(null);
  const tabStageRef = useRef(null);

  useEffect(() => {
    wajibRowsRef.current = wajibRows;
  }, [wajibRows]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    checksRef.current = checks;
  }, [checks]);

  const [dataLoading, setDataLoading] = useState(false);
  const [globalError, setGlobalError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const topbarRef = useRef(null);
  const [topbarHeight, setTopbarHeight] = useState(54);

  useEffect(() => {
    const el = topbarRef.current;
    if (!el) return;
    const update = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setTopbarHeight(h);
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [session]);

  // Close profile menu on outside click or Escape
  useEffect(() => {
    if (!profileMenuOpen) return;
    const cleanupAnim = animateModalEnter(null, profilePopoverRef.current);
    function onPointerDown(e) {
      if (profileWrapRef.current && !profileWrapRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    }
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cleanupAnim();
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen]);

  // GSAP tab transition animation
  useEffect(() => {
    return animateTabEnter(tabStageRef.current);
  }, [activeTab]);

  const today = getTodayDateStr();
  const userId = session?.user?.id || null;
  const userEmail = session?.user?.email || 'Pengguna';

  // Monitor browser online/offline status
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setGlobalError(formatErrorID('cek sesi login', error));
      }
      setSession(data?.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setAuthLoading(false);
      if (!nextSession) {
        setItems([]);
        setChecks([]);
        setWajibRows([]);
        wajibRowsRef.current = [];
        setTurunBarang([]);
        setSettings(DEFAULT_SETTINGS);
        setStockHistory([]);
        setOfflineQueue([]);
        setGlobalError('');
        setProfileMenuOpen(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load local offline snapshot, pending queue, and stock history immediately when user signs in
  useEffect(() => {
    if (!userId) return;
    const queue = readOfflineCheckQueue(userId);
    setOfflineQueue(queue);
    setStockHistory(readStockHistory(userId));

    const cached = loadOfflineSnapshot(userId);
    if (cached) {
      if (Array.isArray(cached.items) && itemsRef.current.length === 0) {
        setItems(cached.items);
      }
      if (Array.isArray(cached.checks) && checksRef.current.length === 0) {
        setChecks(mergeOfflineChecksIntoList(cached.checks, queue));
      }
      if (Array.isArray(cached.turunBarang)) {
        setTurunBarang((prev) => (prev.length === 0 ? cached.turunBarang : prev));
      }
      if (Array.isArray(cached.wajibRows)) {
        setWajibRows((prev) => (prev.length === 0 ? cached.wajibRows : prev));
      }
      if (cached.settings) {
        setSettings((prev) => prev || cached.settings);
      }
    }
  }, [userId]);

  const recordHistoryEntries = useCallback(
    (entries) => {
      if (!userId || !Array.isArray(entries) || entries.length === 0) return;
      const updated = appendStockHistory(userId, entries);
      setStockHistory(updated);
    },
    [userId]
  );

  const loadAllData = useCallback(async () => {
    if (!supabase || !session) return;
    const currentQueue = readOfflineCheckQueue(session.user.id);
    setOfflineQueue(currentQueue);

    if (!isBrowserOnline()) {
      const cached = loadOfflineSnapshot(session.user.id);
      if (cached) {
        setItems(cached.items || []);
        setChecks(mergeOfflineChecksIntoList(cached.checks || [], currentQueue));
        setTurunBarang(cached.turunBarang || []);
        setWajibRows(cached.wajibRows || []);
        if (cached.settings) setSettings(cached.settings);
      }
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setGlobalError('');

    try {
      const wajibPromise = supabase
        .from('cek_wajib')
        .select('id, item_id, tanggal, alasan')
        .eq('user_id', session.user.id)
        .order('tanggal', { ascending: false })
        .limit(2000)
        .then((res) => res)
        .catch((err) => ({ data: null, error: err }));

      const [itemsRes, checksRes, turunRes, settingsRes, wajibRes] =
        await Promise.all([
          supabase
            .from('items')
            .select(ITEMS_SELECT)
            .order('created_at', { ascending: false }),
          supabase
            .from('checks')
            .select('id, item_id, check_date, phys_pkg, phys_frc, sys_pkg, sys_frc')
            .order('check_date', { ascending: false })
            .order('id', { ascending: false }),
          supabase
            .from('turun_barang')
            .select(TURUN_BARANG_SELECT)
            .order('note_date', { ascending: false })
            .order('id', { ascending: false }),
          supabase
            .from('user_settings')
            .select('jumlah_grup, anchor_date, anchor_grup, updated_at')
            .eq('user_id', session.user.id)
            .maybeSingle(),
          wajibPromise,
        ]);

      const firstError =
        itemsRes.error || checksRes.error || turunRes.error || settingsRes.error;
      if (firstError) {
        if (!isLikelyNetworkError(firstError)) {
          setGlobalError(formatErrorID('ambil data dari server', firstError));
        }
      }

      const nextItems = itemsRes.data || itemsRef.current;
      const freshQueue = readOfflineCheckQueue(session.user.id);
      const nextChecks = checksRes.data
        ? mergeOfflineChecksIntoList(checksRes.data, freshQueue)
        : checksRef.current;
      const nextTurun = turunRes.data || [];
      const nextWajib =
        !wajibRes.error && Array.isArray(wajibRes.data) ? wajibRes.data : [];

      if (itemsRes.data) setItems(nextItems);
      if (checksRes.data) setChecks(nextChecks);
      if (turunRes.data) setTurunBarang(nextTurun);
      if (!wajibRes.error && Array.isArray(wajibRes.data)) {
        setWajibRows(nextWajib);
      } else if (wajibRes.error) {
        console.warn(
          'Tabel cek_wajib belum tersedia atau gagal dimuat:',
          wajibRes.error?.message || wajibRes.error
        );
        setWajibRows([]);
      }

      let nextSettings = DEFAULT_SETTINGS;
      if (settingsRes.data) {
        const safeJumlah = normalizeJumlahGrup(settingsRes.data.jumlah_grup);
        const safeAnchorGrup = Math.min(
          safeJumlah,
          Math.max(1, parseGrupNomor(settingsRes.data.anchor_grup, 1))
        );
        nextSettings = {
          jumlah_grup: safeJumlah,
          anchor_date: settingsRes.data.anchor_date
            ? String(settingsRes.data.anchor_date).slice(0, 10)
            : null,
          anchor_grup: safeAnchorGrup,
        };
        setSettings(nextSettings);
      } else if (!settingsRes.error) {
        setSettings(DEFAULT_SETTINGS);
      }

      if (itemsRes.data || checksRes.data) {
        saveOfflineSnapshot(session.user.id, {
          items: nextItems,
          checks: checksRes.data || [],
          turunBarang: nextTurun,
          wajibRows: nextWajib,
          settings: nextSettings,
        });
      }
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        setGlobalError(formatErrorID('ambil data', err));
      }
    } finally {
      setDataLoading(false);
    }
  }, [session]);

  const syncOfflineQueue = useCallback(async () => {
    if (!supabase || !userId || syncingRef.current) return { synced: 0, failed: 0 };
    if (!isBrowserOnline()) return { synced: 0, failed: 0 };

    const queue = readOfflineCheckQueue(userId);
    if (queue.length === 0) {
      setOfflineQueue([]);
      return { synced: 0, failed: 0 };
    }

    syncingRef.current = true;
    setSyncingOffline(true);

    let synced = 0;
    let failed = 0;
    const syncedRows = [];

    for (const entry of queue) {
      try {
        const { data, error } = await supabase
          .from('checks')
          .upsert(
            {
              item_id: entry.item_id,
              check_date: entry.check_date,
              phys_pkg: entry.phys_pkg,
              phys_frc: entry.phys_frc,
              sys_pkg: entry.sys_pkg,
              sys_frc: entry.sys_frc,
            },
            { onConflict: 'user_id,item_id,check_date' }
          )
          .select('id, item_id, check_date, phys_pkg, phys_frc, sys_pkg, sys_frc')
          .single();

        if (error) {
          failed += 1;
          if (isLikelyNetworkError(error)) break;
        } else if (data) {
          synced += 1;
          syncedRows.push(data);
          removeOfflineCheckFromQueue(userId, entry.item_id, entry.check_date);
        }
      } catch (err) {
        failed += 1;
        if (isLikelyNetworkError(err)) break;
      }
    }

    const remaining = readOfflineCheckQueue(userId);
    setOfflineQueue(remaining);

    if (syncedRows.length > 0) {
      setChecks((prev) => {
        const syncedKeySet = new Set(
          syncedRows.map(
            (r) => `${r.item_id}|${String(r.check_date).slice(0, 10)}`
          )
        );
        const filtered = prev.filter(
          (chk) =>
            !syncedKeySet.has(
              `${chk.item_id}|${String(chk.check_date).slice(0, 10)}`
            )
        );
        const next = [...syncedRows, ...filtered];
        next.sort((a, b) => {
          const da = String(a.check_date || '').slice(0, 10);
          const db = String(b.check_date || '').slice(0, 10);
          if (da !== db) return da < db ? 1 : -1;
          return 0;
        });
        return next;
      });
      setSyncNotice(
        `${synced} hasil cek offline berhasil disinkronkan ke server.`
      );
    }

    syncingRef.current = false;
    setSyncingOffline(false);
    return { synced, failed };
  }, [userId]);

  useEffect(() => {
    if (session) {
      loadAllData();
    }
  }, [session, loadAllData]);

  // Auto-sync when connection returns online
  useEffect(() => {
    if (isOnline && userId && offlineQueue.length > 0) {
      syncOfflineQueue();
    }
  }, [isOnline, userId, offlineQueue.length, syncOfflineQueue]);

  // Keep offline cache fresh whenever items or checks update
  useEffect(() => {
    if (!userId || items.length === 0) return;
    const serverOnlyChecks = checks.filter((c) => !c._offlinePending);
    saveOfflineSnapshot(userId, {
      items,
      checks: serverOnlyChecks,
      turunBarang,
      wajibRows,
      settings,
    });
  }, [userId, items, checks, turunBarang, wajibRows, settings]);

  const itemsById = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const priorityCount = useMemo(() => {
    const scopeItems = getItemCekScope(items);
    const jumlahGrup = normalizeJumlahGrup(
      settings?.jumlah_grup ?? DEFAULT_JUMLAH_GRUP
    );
    const anchorGrup = Math.min(
      jumlahGrup,
      Math.max(1, parseGrupNomor(settings?.anchor_grup, 1))
    );
    const grupHariIni = hitungGrupHariIni(
      today,
      settings?.anchor_date || null,
      anchorGrup,
      jumlahGrup
    );

    return hitungDaftarWajib({
      scopeItems,
      checks,
      wajibRows,
      today,
      grupHariIni,
    }).badgePriorityCount;
  }, [items, checks, wajibRows, today, settings]);

  const catatWajibHariIni = useCallback(
    async (rows = []) => {
      if (
        !supabase ||
        !session ||
        !isBrowserOnline() ||
        !Array.isArray(rows) ||
        rows.length === 0
      ) {
        return { data: [], skipped: true };
      }

      const existingKeys = new Set();
      for (const row of wajibRowsRef.current) {
        const key = `${row.item_id}|${String(row.tanggal || '').slice(0, 10)}|${String(row.alasan || '').trim().toLowerCase()}`;
        existingKeys.add(key);
      }

      const seenIncoming = new Set();
      const pendingRows = [];
      for (const raw of rows) {
        if (!raw || !raw.item_id) continue;
        const tanggal = String(raw.tanggal || '').trim().slice(0, 10);
        const alasan = String(raw.alasan || '').trim().toLowerCase();
        if (!tanggal || !WAJIB_ALASAN_ALLOWED.has(alasan)) continue;
        const key = `${raw.item_id}|${tanggal}|${alasan}`;
        if (seenIncoming.has(key) || existingKeys.has(key)) continue;
        seenIncoming.add(key);
        pendingRows.push({
          user_id: session.user.id,
          item_id: raw.item_id,
          tanggal,
          alasan,
        });
      }

      if (pendingRows.length === 0) {
        return { data: [], skipped: true };
      }

      const CHUNK_SIZE = 200;
      const mergedIncoming = [];

      try {
        for (let i = 0; i < pendingRows.length; i += CHUNK_SIZE) {
          const chunk = pendingRows.slice(i, i + CHUNK_SIZE);
          const { data, error } = await supabase
            .from('cek_wajib')
            .upsert(chunk, {
              onConflict: 'user_id,item_id,tanggal,alasan',
              ignoreDuplicates: true,
            })
            .select('id, item_id, tanggal, alasan');

          if (error) {
            console.warn(
              'Gagal mencatat cek_wajib hari ini:',
              error?.message || error
            );
            return { error };
          }

          const returnedByKey = new Map();
          if (Array.isArray(data)) {
            for (const row of data) {
              const key = `${row.item_id}|${String(row.tanggal || '').slice(0, 10)}|${String(row.alasan || '').trim().toLowerCase()}`;
              returnedByKey.set(key, row);
            }
          }

          for (const item of chunk) {
            const key = `${item.item_id}|${item.tanggal}|${item.alasan}`;
            const saved = returnedByKey.get(key);
            if (saved) {
              mergedIncoming.push(saved);
            } else {
              mergedIncoming.push({
                id: `local-${key}`,
                item_id: item.item_id,
                tanggal: item.tanggal,
                alasan: item.alasan,
              });
            }
          }
        }
      } catch (err) {
        console.warn('Gagal mencatat cek_wajib hari ini:', err?.message || err);
        return { error: err };
      }

      if (mergedIncoming.length > 0) {
        setWajibRows((prev) => {
          const byKey = new Map();
          for (const row of prev) {
            const key = `${row.item_id}|${String(row.tanggal || '').slice(0, 10)}|${String(row.alasan || '').trim().toLowerCase()}`;
            byKey.set(key, row);
          }
          for (const row of mergedIncoming) {
            const key = `${row.item_id}|${String(row.tanggal || '').slice(0, 10)}|${String(row.alasan || '').trim().toLowerCase()}`;
            if (!byKey.has(key)) {
              byKey.set(key, row);
            }
          }
          const next = Array.from(byKey.values());
          next.sort((a, b) => {
            const da = String(a.tanggal || '').slice(0, 10);
            const db = String(b.tanggal || '').slice(0, 10);
            if (da !== db) return da < db ? 1 : -1;
            return 0;
          });
          return next;
        });
      }

      return { data: mergedIncoming };
    },
    [session]
  );

  async function handleSignOut() {
    if (!supabase) return;
    setSigningOut(true);
    setGlobalError('');
    setProfileMenuOpen(false);
    const { error } = await supabase.auth.signOut();
    setSigningOut(false);
    if (error) {
      setGlobalError(formatErrorID('keluar akun', error));
    }
  }

  function handleUpdateLowStockThreshold(nextVal) {
    const saved = writeLowStockThreshold(nextVal);
    setLowStockThreshold(saved);
    return saved;
  }

  async function handleSaveSettings(partial) {
    if (!supabase || !session) {
      return { error: 'Koneksi Supabase belum siap.' };
    }

    const merged = { ...settings, ...partial };
    const safeJumlahGrup = normalizeJumlahGrup(merged.jumlah_grup);
    const safeAnchorGrup = Math.min(
      safeJumlahGrup,
      Math.max(1, parseGrupNomor(merged.anchor_grup, 1))
    );
    const rawAnchorDate = merged.anchor_date
      ? String(merged.anchor_date).trim().slice(0, 10)
      : null;
    const safeAnchorDate = rawAnchorDate || null;

    const { data, error } = await supabase
      .from('user_settings')
      .upsert(
        {
          user_id: session.user.id,
          jumlah_grup: safeJumlahGrup,
          anchor_date: safeAnchorDate,
          anchor_grup: safeAnchorGrup,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select('jumlah_grup, anchor_date, anchor_grup, updated_at')
      .single();

    if (error) {
      return { error: formatErrorID('simpan pengaturan grup', error) };
    }

    const nextState = {
      jumlah_grup: normalizeJumlahGrup(data.jumlah_grup),
      anchor_date: data.anchor_date ? String(data.anchor_date).slice(0, 10) : null,
      anchor_grup: Math.min(
        normalizeJumlahGrup(data.jumlah_grup),
        Math.max(1, parseGrupNomor(data.anchor_grup, 1))
      ),
    };
    setSettings(nextState);
    return { data: nextState };
  }

  async function handleBagiGrup(assignments = [], jumlahGrup) {
    if (!supabase || !session) {
      return {
        updatedCount: 0,
        failedCount: assignments.length,
        errors: ['Koneksi Supabase belum siap.'],
      };
    }

    const safeJumlahGrup = normalizeJumlahGrup(jumlahGrup);
    const updatedMap = new Map();
    const errors = [];
    let updatedCount = 0;
    let failedCount = 0;

    const UPDATE_CONCURRENCY = 10;
    for (let i = 0; i < assignments.length; i += UPDATE_CONCURRENCY) {
      const slice = assignments.slice(i, i + UPDATE_CONCURRENCY);
      const results = await Promise.all(
        slice.map(async (entry) => {
          const itemObj = entry.item || entry;
          const itemId = itemObj.id;
          const safeGrup = normalizeGrupCode(entry.grup);
          try {
            const { data, error } = await supabase
              .from('items')
              .update({ grup: safeGrup })
              .eq('id', itemId)
              .select(ITEMS_SELECT)
              .single();

            return { itemObj, data, error };
          } catch (err) {
            return { itemObj, data: null, error: err };
          }
        })
      );

      for (const { itemObj, data, error } of results) {
        if (error) {
          failedCount += 1;
          const label = itemObj.code
            ? `${itemObj.code} (${itemObj.name})`
            : itemObj.name || itemObj.id;
          errors.push(formatErrorID(`atur grup ${label}`, error));
        } else if (data) {
          updatedCount += 1;
          updatedMap.set(data.id, data);
        } else {
          failedCount += 1;
          const label = itemObj.code
            ? `${itemObj.code} (${itemObj.name})`
            : itemObj.name || itemObj.id;
          errors.push(`Gagal atur grup ${label}: data tidak ditemukan.`);
        }
      }
    }

    if (updatedMap.size > 0) {
      setItems((prev) => prev.map((it) => updatedMap.get(it.id) || it));
    }

    if (updatedCount > 0 || assignments.length === 0) {
      const settingsRes = await handleSaveSettings({
        jumlah_grup: safeJumlahGrup,
        anchor_date: today,
        anchor_grup: 1,
      });
      if (settingsRes.error) {
        errors.push(settingsRes.error);
      }
    }

    return {
      updatedCount,
      failedCount,
      errors,
    };
  }

  async function handleAddItem(payload) {
    const safeSysPkg = Math.max(0, Math.trunc(Number(payload.sys_pkg) || 0));
    const safeSysFrc = Math.max(0, Math.trunc(Number(payload.sys_frc) || 0));
    const safeAvailPkg = Math.max(0, Math.trunc(Number(payload.avail_pkg) || 0));
    const safeAvailFrc = Math.max(0, Math.trunc(Number(payload.avail_frc) || 0));
    const safeGrup = normalizeGrupCode(payload.grup);

    const { data, error } = await supabase
      .from('items')
      .insert({
        code: payload.code,
        name: payload.name,
        grup: safeGrup,
        pegangan: Boolean(payload.pegangan),
        sys_pkg: safeSysPkg,
        sys_frc: safeSysFrc,
        avail_pkg: safeAvailPkg,
        avail_frc: safeAvailFrc,
      })
      .select(ITEMS_SELECT)
      .single();

    if (error) {
      return { error: formatErrorID('tambah item', error) };
    }

    setItems((prev) => [data, ...prev]);
    recordHistoryEntries([
      {
        itemId: data.id,
        itemName: data.name,
        itemCode: data.code || '',
        action: 'tambah_item',
        actor: userEmail,
        fromPkg: null,
        fromFrc: null,
        toPkg: safeSysPkg,
        toFrc: safeSysFrc,
        note: 'Item ditambahkan dengan stok awal',
      },
    ]);
    return { data };
  }

  async function handleUpdateItemStock(itemId, updates) {
    const prevItem = itemsRef.current.find((it) => it.id === itemId) || null;
    const safeSysPkg = Math.max(0, Math.trunc(Number(updates.sys_pkg) || 0));
    const safeSysFrc = Math.max(0, Math.trunc(Number(updates.sys_frc) || 0));
    const safeAvailPkg = Math.max(0, Math.trunc(Number(updates.avail_pkg) || 0));
    const safeAvailFrc = Math.max(0, Math.trunc(Number(updates.avail_frc) || 0));

    const updatePayload = {
      sys_pkg: safeSysPkg,
      sys_frc: safeSysFrc,
      avail_pkg: safeAvailPkg,
      avail_frc: safeAvailFrc,
    };

    if ('grup' in updates) {
      updatePayload.grup = normalizeGrupCode(updates.grup);
    }

    if ('pegangan' in updates) {
      updatePayload.pegangan = Boolean(updates.pegangan);
    }

    const { data, error } = await supabase
      .from('items')
      .update(updatePayload)
      .eq('id', itemId)
      .select(ITEMS_SELECT)
      .single();

    if (error) {
      return { error: formatErrorID('ubah stok item', error) };
    }

    setItems((prev) => prev.map((it) => (it.id === itemId ? data : it)));

    if (
      !prevItem ||
      prevItem.sys_pkg !== safeSysPkg ||
      prevItem.sys_frc !== safeSysFrc ||
      prevItem.avail_pkg !== safeAvailPkg ||
      prevItem.avail_frc !== safeAvailFrc
    ) {
      recordHistoryEntries([
        {
          itemId: data.id,
          itemName: data.name,
          itemCode: data.code || '',
          action: 'edit_stok',
          actor: userEmail,
          fromPkg: prevItem ? prevItem.sys_pkg : 0,
          fromFrc: prevItem ? prevItem.sys_frc : 0,
          toPkg: safeSysPkg,
          toFrc: safeSysFrc,
          note: `Available: ${safeAvailPkg} PKG · ${safeAvailFrc} FRC`,
        },
      ]);
    }
    return { data };
  }

  async function handleSetItemPegangan(itemId, pegangan) {
    if (!supabase || !session) {
      return { error: 'Koneksi Supabase belum siap.' };
    }

    const nextValue = Boolean(pegangan);
    const { data, error } = await supabase
      .from('items')
      .update({ pegangan: nextValue })
      .eq('id', itemId)
      .select(ITEMS_SELECT)
      .single();

    if (error) {
      return {
        error: formatErrorID(
          nextValue ? 'tandai item pegangan' : 'lepas tanda pegangan',
          error
        ),
      };
    }

    setItems((prev) => prev.map((it) => (it.id === itemId ? data : it)));
    return { data };
  }

  async function handleBulkSetPegangan(itemIds = [], pegangan = true) {
    const uniqueIds = Array.from(
      new Set(
        (Array.isArray(itemIds) ? itemIds : []).filter(
          (id) => id !== null && id !== undefined && id !== ''
        )
      )
    );

    if (!supabase || !session) {
      return {
        updatedCount: 0,
        failedCount: uniqueIds.length,
        errors: ['Koneksi Supabase belum siap.'],
      };
    }

    if (uniqueIds.length === 0) {
      return {
        updatedCount: 0,
        failedCount: 0,
        errors: [],
      };
    }

    const nextValue = Boolean(pegangan);
    const CHUNK_SIZE = 100;
    const updatedMap = new Map();
    const errors = [];
    let updatedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const ids = uniqueIds.slice(i, i + CHUNK_SIZE);
      try {
        const { data, error } = await supabase
          .from('items')
          .update({ pegangan: nextValue })
          .in('id', ids)
          .select(ITEMS_SELECT);

        if (error) {
          failedCount += ids.length;
          errors.push(
            formatErrorID(
              nextValue
                ? `tandai ${ids.length} item pegangan`
                : `lepas ${ids.length} item pegangan`,
              error
            )
          );
        } else if (Array.isArray(data)) {
          updatedCount += data.length;
          for (const row of data) {
            updatedMap.set(row.id, row);
          }
          if (data.length < ids.length) {
            const missing = ids.length - data.length;
            failedCount += missing;
            errors.push(
              `${missing} item tidak ditemukan atau tidak berubah di server.`
            );
          }
        } else {
          failedCount += ids.length;
          errors.push(
            `Gagal memperbarui ${ids.length} item: respons server kosong.`
          );
        }
      } catch (err) {
        failedCount += ids.length;
        errors.push(
          formatErrorID(
            nextValue
              ? `tandai ${ids.length} item pegangan`
              : `lepas ${ids.length} item pegangan`,
            err
          )
        );
      }
    }

    if (updatedMap.size > 0) {
      setItems((prev) => prev.map((it) => updatedMap.get(it.id) || it));
    }

    return {
      updatedCount,
      failedCount,
      errors,
    };
  }

  async function handleLinkBarcode(itemId, barcode) {
    if (!supabase) {
      return { error: 'Koneksi Supabase belum siap.' };
    }

    const normalized =
      barcode === null || barcode === undefined
        ? null
        : String(barcode).trim() || null;

    const { data, error } = await supabase
      .from('items')
      .update({ barcode: normalized })
      .eq('id', itemId)
      .select(ITEMS_SELECT)
      .single();

    if (error) {
      const msgLower = String(error.message || '').toLowerCase();
      if (
        error.code === '23505' ||
        msgLower.includes('duplicate key') ||
        msgLower.includes('unique')
      ) {
        const conflict = normalized
          ? items.find(
              (it) =>
                it.id !== itemId &&
                it.barcode &&
                String(it.barcode).trim() === normalized
            )
          : null;
        const ownerNote = conflict
          ? ` yaitu "${conflict.name}"${conflict.code ? ` (${conflict.code})` : ''}`
          : '';
        return {
          error: `Barcode "${normalized}" sudah dipakai item lain${ownerNote}. Lepas dulu dari item lama di tab Daftar Item.`,
        };
      }

      return {
        error: formatErrorID(
          normalized ? 'tautkan barcode' : 'lepas barcode',
          error
        ),
      };
    }

    setItems((prev) => prev.map((it) => (it.id === itemId ? data : it)));
    return { data };
  }

  async function handleDeleteItem(itemId) {
    const { error } = await supabase.from('items').delete().eq('id', itemId);

    if (error) {
      return { error: formatErrorID('hapus item', error) };
    }

    setItems((prev) => prev.filter((it) => it.id !== itemId));
    setChecks((prev) => prev.filter((chk) => chk.item_id !== itemId));
    setWajibRows((prev) => prev.filter((row) => row.item_id !== itemId));
    return { ok: true };
  }

  async function handleImportMontok({ updates = [], inserts = [] }) {
    if (!supabase) {
      return {
        updatedCount: 0,
        updateFailedCount: updates.length,
        insertedCount: 0,
        insertFailedCount: inserts.length,
        errors: ['Koneksi Supabase belum siap.'],
      };
    }

    const prevItemsMap = new Map(itemsRef.current.map((it) => [it.id, it]));
    const updatedMap = new Map();
    const insertedRows = [];
    const historyBatch = [];
    const errors = [];
    let updatedCount = 0;
    let updateFailedCount = 0;
    let insertedCount = 0;
    let insertFailedCount = 0;

    const UPDATE_CONCURRENCY = 10;
    for (let i = 0; i < updates.length; i += UPDATE_CONCURRENCY) {
      const slice = updates.slice(i, i + UPDATE_CONCURRENCY);
      const results = await Promise.all(
        slice.map(async (entry) => {
          const safePkg = Math.max(0, Math.trunc(Number(entry.sys_pkg) || 0));
          const safeFrc = Math.max(0, Math.trunc(Number(entry.sys_frc) || 0));
          const safeAvailPkg = Math.max(
            0,
            Math.trunc(Number(entry.avail_pkg) || 0)
          );
          const safeAvailFrc = Math.max(
            0,
            Math.trunc(Number(entry.avail_frc) || 0)
          );
          const updateObj = {
            sys_pkg: safePkg,
            sys_frc: safeFrc,
            avail_pkg: safeAvailPkg,
            avail_frc: safeAvailFrc,
          };
          if (entry.grup) {
            updateObj.grup = normalizeGrupCode(entry.grup);
          }
          try {
            const { data, error } = await supabase
              .from('items')
              .update(updateObj)
              .eq('id', entry.id)
              .select(ITEMS_SELECT)
              .single();

            return { entry, data, error };
          } catch (err) {
            return { entry, data: null, error: err };
          }
        })
      );

      for (const { entry, data, error } of results) {
        if (error) {
          updateFailedCount += 1;
          const label = entry.code ? `${entry.code} (${entry.name})` : entry.name;
          errors.push(formatErrorID(`update ${label}`, error));
        } else if (data) {
          updatedCount += 1;
          updatedMap.set(data.id, data);
          const before = prevItemsMap.get(data.id);
          if (
            !before ||
            before.sys_pkg !== data.sys_pkg ||
            before.sys_frc !== data.sys_frc
          ) {
            historyBatch.push({
              itemId: data.id,
              itemName: data.name,
              itemCode: data.code || '',
              action: 'import_stok',
              actor: userEmail,
              fromPkg: before ? before.sys_pkg : 0,
              fromFrc: before ? before.sys_frc : 0,
              toPkg: data.sys_pkg,
              toFrc: data.sys_frc,
              note: 'Update stok dari import file',
            });
          }
        } else {
          updateFailedCount += 1;
          const label = entry.code ? `${entry.code} (${entry.name})` : entry.name;
          errors.push(`Gagal update ${label}: data tidak ditemukan.`);
        }
      }
    }

    const INSERT_CHUNK_SIZE = 100;
    for (let i = 0; i < inserts.length; i += INSERT_CHUNK_SIZE) {
      const slice = inserts.slice(i, i + INSERT_CHUNK_SIZE);
      const payload = slice.map((entry) => ({
        code: entry.code || null,
        name: entry.name,
        grup: entry.grup ? normalizeGrupCode(entry.grup) : null,
        sys_pkg: Math.max(0, Math.trunc(Number(entry.sys_pkg) || 0)),
        sys_frc: Math.max(0, Math.trunc(Number(entry.sys_frc) || 0)),
        avail_pkg: Math.max(0, Math.trunc(Number(entry.avail_pkg) || 0)),
        avail_frc: Math.max(0, Math.trunc(Number(entry.avail_frc) || 0)),
      }));

      try {
        const { data, error } = await supabase
          .from('items')
          .insert(payload)
          .select(ITEMS_SELECT);

        if (error) {
          insertFailedCount += slice.length;
          errors.push(formatErrorID(`tambah ${slice.length} item baru`, error));
        } else if (Array.isArray(data)) {
          insertedCount += data.length;
          for (const row of data) {
            insertedRows.push(row);
            historyBatch.push({
              itemId: row.id,
              itemName: row.name,
              itemCode: row.code || '',
              action: 'import_stok',
              actor: userEmail,
              fromPkg: null,
              fromFrc: null,
              toPkg: row.sys_pkg,
              toFrc: row.sys_frc,
              note: 'Item baru dari import file',
            });
          }
          if (data.length < slice.length) {
            const missing = slice.length - data.length;
            insertFailedCount += missing;
            errors.push(
              `${missing} item baru tidak tersimpan atau tidak dikembalikan server.`
            );
          }
        }
      } catch (err) {
        insertFailedCount += slice.length;
        errors.push(formatErrorID(`tambah ${slice.length} item baru`, err));
      }
    }

    if (historyBatch.length > 0) {
      recordHistoryEntries(historyBatch);
    }

    if (updatedMap.size > 0 || insertedRows.length > 0) {
      setItems((prev) => {
        const next = prev.map((it) => updatedMap.get(it.id) || it);
        return [...insertedRows, ...next];
      });
    }

    if (updatedCount > 0 || insertedCount > 0) {
      try {
        const { data: freshItems, error: refreshError } = await supabase
          .from('items')
          .select(ITEMS_SELECT)
          .order('created_at', { ascending: false });

        if (refreshError) {
          errors.push(formatErrorID('muat ulang daftar item', refreshError));
        } else if (freshItems) {
          setItems(freshItems);
        }
      } catch (err) {
        errors.push(formatErrorID('muat ulang daftar item', err));
      }
    }

    return {
      updatedCount,
      updateFailedCount,
      insertedCount,
      insertFailedCount,
      errors,
    };
  }

  async function handleUpsertCheck(item, checkDate, physPkg, physFrc) {
    const dateKey = String(checkDate || today).slice(0, 10);
    const prevCheckToday = checksRef.current.find(
      (chk) =>
        chk.item_id === item.id &&
        String(chk.check_date || '').slice(0, 10) === dateKey
    );

    const saveOfflineFallback = () => {
      const nextQueue = enqueueOfflineCheck(userId, {
        item_id: item.id,
        item_name: item.name,
        check_date: dateKey,
        phys_pkg: physPkg,
        phys_frc: physFrc,
        sys_pkg: item.sys_pkg,
        sys_frc: item.sys_frc,
      });
      setOfflineQueue(nextQueue);

      const offlineRow = {
        id: `offline-${item.id}-${dateKey}`,
        item_id: item.id,
        check_date: dateKey,
        phys_pkg: physPkg,
        phys_frc: physFrc,
        sys_pkg: item.sys_pkg,
        sys_frc: item.sys_frc,
        _offlinePending: true,
      };

      setChecks((prev) => {
        const next = prev.filter(
          (chk) =>
            !(
              chk.item_id === item.id &&
              String(chk.check_date || '').slice(0, 10) === dateKey
            )
        );
        next.unshift(offlineRow);
        next.sort((a, b) => {
          const da = String(a.check_date || '').slice(0, 10);
          const db = String(b.check_date || '').slice(0, 10);
          if (da !== db) return da < db ? 1 : -1;
          return 0;
        });
        return next;
      });

      recordHistoryEntries([
        {
          itemId: item.id,
          itemName: item.name,
          itemCode: item.code || '',
          action: 'cek_fisik',
          actor: userEmail,
          checkDate: dateKey,
          fromPkg: prevCheckToday ? prevCheckToday.phys_pkg : item.sys_pkg,
          fromFrc: prevCheckToday ? prevCheckToday.phys_frc : item.sys_frc,
          toPkg: physPkg,
          toFrc: physFrc,
          note: prevCheckToday
            ? 'Koreksi cek fisik (tersimpan offline di HP)'
            : 'Cek fisik (tersimpan offline di HP)',
        },
      ]);

      return { data: offlineRow, offlineQueued: true };
    };

    if (!isBrowserOnline()) {
      return saveOfflineFallback();
    }

    try {
      const { data, error } = await supabase
        .from('checks')
        .upsert(
          {
            item_id: item.id,
            check_date: dateKey,
            phys_pkg: physPkg,
            phys_frc: physFrc,
            sys_pkg: item.sys_pkg,
            sys_frc: item.sys_frc,
          },
          { onConflict: 'user_id,item_id,check_date' }
        )
        .select('id, item_id, check_date, phys_pkg, phys_frc, sys_pkg, sys_frc')
        .single();

      if (error) {
        if (isLikelyNetworkError(error)) {
          setIsOnline(false);
          return saveOfflineFallback();
        }
        return { error: formatErrorID('simpan hasil cek', error) };
      }

      // Bersihkan dari antrean offline jika sebelumnya pernah antre
      const afterRemove = removeOfflineCheckFromQueue(userId, item.id, dateKey);
      setOfflineQueue(afterRemove);

      setChecks((prev) => {
        const next = prev.filter(
          (chk) =>
            chk.id !== data.id &&
            !(
              chk.item_id === data.item_id &&
              String(chk.check_date).slice(0, 10) ===
                String(data.check_date).slice(0, 10)
            )
        );
        next.unshift(data);
        next.sort((a, b) => {
          const da = String(a.check_date).slice(0, 10);
          const db = String(b.check_date).slice(0, 10);
          if (da !== db) return da < db ? 1 : -1;
          return 0;
        });
        return next;
      });

      recordHistoryEntries([
        {
          itemId: item.id,
          itemName: item.name,
          itemCode: item.code || '',
          action: 'cek_fisik',
          actor: userEmail,
          checkDate: dateKey,
          fromPkg: prevCheckToday ? prevCheckToday.phys_pkg : item.sys_pkg,
          fromFrc: prevCheckToday ? prevCheckToday.phys_frc : item.sys_frc,
          toPkg: physPkg,
          toFrc: physFrc,
          note: prevCheckToday
            ? 'Koreksi cek fisik harian'
            : 'Cek fisik harian (Komputer → Fisik)',
        },
      ]);

      return { data };
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        setIsOnline(false);
        return saveOfflineFallback();
      }
      return { error: formatErrorID('simpan hasil cek', err) };
    }
  }

  async function handleUploadTurunFoto(blob) {
    if (!supabase || !session?.user?.id) {
      return { error: 'Sesi login belum siap untuk upload foto.' };
    }
    if (!blob) {
      return { error: 'File foto tidak ditemukan.' };
    }

    const uid = session.user.id;
    const uniqueToken =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Math.random().toString(36).slice(2, 10)}${Math.random()
            .toString(36)
            .slice(2, 10)}`;
    const path = `${uid}/${Date.now()}-${uniqueToken}.jpg`;

    try {
      const { error } = await supabase.storage
        .from(TURUN_BUKTI_BUCKET)
        .upload(path, blob, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (error) {
        return { error: formatErrorID('upload foto bukti', error) };
      }

      return { path };
    } catch (err) {
      return { error: formatErrorID('upload foto bukti', err) };
    }
  }

  const handleGetTurunFotoUrl = useCallback(async (fotoPath) => {
    const cleanPath = String(fotoPath ?? '').trim();
    if (!cleanPath) {
      return { error: 'Path foto tidak tersedia.' };
    }
    if (!supabase) {
      return { error: 'Koneksi Supabase belum siap.' };
    }

    try {
      const { data, error } = await supabase.storage
        .from(TURUN_BUKTI_BUCKET)
        .createSignedUrl(cleanPath, TURUN_FOTO_SIGNED_URL_TTL);

      if (error || !data?.signedUrl) {
        return {
          error: formatErrorID(
            'muat foto bukti',
            error || new Error('URL foto kosong')
          ),
        };
      }

      return { signedUrl: data.signedUrl };
    } catch (err) {
      return { error: formatErrorID('muat foto bukti', err) };
    }
  }, []);

  async function handleAddTurunBarangBatch(payloads = []) {
    if (!Array.isArray(payloads) || payloads.length === 0) {
      return { error: 'Daftar item turun barang masih kosong.' };
    }

    const rows = payloads.map((payload) => ({
      item_name: payload.item_name,
      qty_pkg: payload.qty_pkg,
      qty_frc: payload.qty_frc,
      sender: payload.sender,
      ls_number: payload.ls_number,
      note_date: payload.note_date,
      catatan: payload.catatan ?? null,
      foto_path: payload.foto_path ?? null,
    }));

    const { data, error } = await supabase
      .from('turun_barang')
      .insert(rows)
      .select(TURUN_BARANG_SELECT);

    if (error) {
      return { error: formatErrorID('simpan catatan turun barang', error) };
    }

    const inserted = Array.isArray(data) ? data : data ? [data] : [];

    setTurunBarang((prev) => {
      const next = [...inserted, ...prev];
      next.sort((a, b) => {
        const da = String(a.note_date || '').slice(0, 10);
        const db = String(b.note_date || '').slice(0, 10);
        if (da !== db) return da < db ? 1 : -1;
        return 0;
      });
      return next;
    });
    return { data: inserted };
  }

  async function handleDeleteTurunBarang(noteId) {
    const { error } = await supabase
      .from('turun_barang')
      .delete()
      .eq('id', noteId);

    if (error) {
      return { error: formatErrorID('hapus catatan', error) };
    }

    setTurunBarang((prev) => prev.filter((n) => n.id !== noteId));
    return { ok: true };
  }

  function handleNavigatePengaturan(section = null) {
    setPengaturanFocus(section);
    setActiveTab('pengaturan');
  }

  function handleJumpToCheckItem(itemId) {
    setPendingCheckJumpId(itemId);
    setActiveTab('hari_ini');
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="auth-shell">
        <div className="auth-container">
          <div className="card stack-md">
            <h1 className="section-title">Konfigurasi Env Belum Diisi</h1>
            <p className="muted-text">
              Salin file <code>.env.example</code> menjadi <code>.env</code> lalu
              isi <code>VITE_SUPABASE_URL</code> dan{' '}
              <code>VITE_SUPABASE_ANON_KEY</code>, setelah itu jalankan ulang
              aplikasi.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="auth-shell">
        <div className="card empty-state">
          <p className="muted-text">Menyiapkan Cek Stok Gudang…</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <AuthPage />;
  }

  const currentTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0];
  const userInitials = getInitials(userEmail);

  return (
    <div
      className="app-shell"
      style={{ '--topbar-height': `${topbarHeight}px` }}
    >
      {/* Left Sidebar (Desktop >= 960px) */}
      <aside className="desktop-sidebar" aria-label="Navigasi desktop">
        <div className="sidebar-brand">
          <div className="auth-logo-box" style={{ width: 38, height: 38 }} aria-hidden="true">
            <LogoIcon size={20} />
          </div>
          <div>
            <div className="sidebar-brand-title">Cek Stok Gudang</div>
            <div className="sidebar-brand-sub">{formatTodayLongID(today)}</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Menu utama">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const TabIcon = tab.Icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`sidebar-link ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  setPengaturanFocus(null);
                  setActiveTab(tab.id);
                }}
              >
                <span className="sidebar-link-left">
                  <TabIcon size={19} />
                  <span>{tab.label}</span>
                </span>
                {tab.id === 'hari_ini' && priorityCount > 0 && (
                  <span className="sidebar-badge num">{priorityCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {(!isOnline || offlineQueue.length > 0) && (
            <button
              type="button"
              className={`conn-pill ${
                !isOnline ? 'conn-pill-offline' : 'conn-pill-syncing'
              }`}
              onClick={() => {
                if (isOnline && offlineQueue.length > 0) syncOfflineQueue();
              }}
              style={{ width: '100%', justifyContent: 'center', padding: '7px 10px' }}
            >
              <span className="conn-dot" />
              <span>
                {!isOnline
                  ? `Offline · ${offlineQueue.length} antre`
                  : syncingOffline
                    ? 'Menyinkronkan…'
                    : `Sinkronkan (${offlineQueue.length})`}
              </span>
            </button>
          )}

          <div className="sidebar-user-box">
            <div className="profile-popover-label">Akun Aktif</div>
            <div className="sidebar-user-email" title={userEmail}>
              {userEmail}
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadAllData}
              disabled={dataLoading || !isOnline}
            >
              <RefreshIcon size={15} />
              <span>{dataLoading ? 'Memuat…' : 'Muat Ulang'}</span>
            </button>
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              {signingOut ? '…' : 'Keluar'}
            </button>
          </div>
        </div>
      </aside>

      <div className="app-body">
        {/* Streamlined Topbar */}
        <header className="topbar" ref={topbarRef}>
          <div className="topbar-inner">
            <div className="topbar-brand">
              <div className="topbar-logo-mark" aria-hidden="true">
                <LogoIcon size={18} />
              </div>
              <div className="topbar-title-group">
                <h1 className="topbar-title">{currentTabMeta.title}</h1>
                <span className="topbar-date">{formatTodayLongID(today)}</span>
              </div>
            </div>

            <div className="topbar-actions">
              {(!isOnline || offlineQueue.length > 0 || syncingOffline) && (
                <button
                  type="button"
                  className={`conn-pill ${
                    !isOnline ? 'conn-pill-offline' : 'conn-pill-syncing'
                  }`}
                  onClick={() => {
                    if (isOnline && offlineQueue.length > 0) {
                      syncOfflineQueue();
                    }
                  }}
                  title={
                    !isOnline
                      ? 'Sinyal terputus. Hasil cek tersimpan di HP dan akan otomatis sinkron saat online.'
                      : 'Klik untuk sinkronkan antrean offline sekarang'
                  }
                >
                  <span className="conn-dot" />
                  <span>
                    {!isOnline
                      ? offlineQueue.length > 0
                        ? `Offline (${offlineQueue.length})`
                        : 'Offline'
                      : syncingOffline
                        ? 'Sinkron…'
                        : `Antre ${offlineQueue.length}`}
                  </span>
                </button>
              )}

              <div className="profile-menu-wrap" ref={profileWrapRef}>
                <button
                  type="button"
                  className="profile-trigger"
                  aria-haspopup="menu"
                  aria-expanded={profileMenuOpen}
                  aria-label="Menu profil akun"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                >
                  {userInitials}
                </button>

                {profileMenuOpen && (
                  <div
                    className="profile-popover"
                    role="menu"
                    ref={profilePopoverRef}
                  >
                    <div className="profile-popover-user">
                      <div className="profile-popover-label">Masuk sebagai</div>
                      <div className="profile-popover-email">{userEmail}</div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm btn-block"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        loadAllData();
                      }}
                      disabled={dataLoading || !isOnline}
                    >
                      <RefreshIcon size={15} />
                      <span>
                        {dataLoading ? 'Memuat data…' : 'Muat Ulang Data'}
                      </span>
                    </button>

                    {offlineQueue.length > 0 && isOnline && (
                      <button
                        type="button"
                        className="btn btn-soft btn-sm btn-block"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          syncOfflineQueue();
                        }}
                        disabled={syncingOffline}
                      >
                        Sinkronkan Antrean ({offlineQueue.length})
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm btn-block"
                      onClick={handleSignOut}
                      disabled={signingOut}
                    >
                      {signingOut ? 'Keluar…' : 'Keluar Akun'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="main-content">
          {!isOnline && (
            <div className="alert alert-warn" role="status">
              <strong>Mode Offline Aktif.</strong> Sinyal terputus — hasil cek
              stok tetap tersimpan di HP dan otomatis disinkronkan saat online
              kembali.
            </div>
          )}

          {syncNotice && (
            <div className="alert alert-success alert-dismissible" role="status">
              <span>{syncNotice}</span>
              <button
                type="button"
                className="btn-inline-close"
                onClick={() => setSyncNotice('')}
              >
                Tutup
              </button>
            </div>
          )}

          {globalError && (
            <div className="alert alert-error alert-dismissible" role="alert">
              <span>{globalError}</span>
              <button
                type="button"
                className="btn-inline-close"
                onClick={() => setGlobalError('')}
              >
                Tutup
              </button>
            </div>
          )}

          <div ref={tabStageRef}>
          {activeTab === 'hari_ini' && (
            <HariIniTab
              items={items}
              checks={checks}
              wajibRows={wajibRows}
              today={today}
              settings={settings}
              loading={dataLoading}
              lowStockThreshold={lowStockThreshold}
              pendingExternalJumpId={pendingCheckJumpId}
              onClearExternalJump={() => setPendingCheckJumpId(null)}
              onRecordWajibHariIni={catatWajibHariIni}
              onUpsertCheck={handleUpsertCheck}
              onLinkBarcode={handleLinkBarcode}
              onGoToItems={() => setActiveTab('item')}
              onGoToPengaturan={handleNavigatePengaturan}
            />
          )}

          {activeTab === 'item' && (
            <ItemTab
              items={items}
              checks={checks}
              stockHistory={stockHistory}
              userEmail={userEmail}
              today={today}
              loading={dataLoading}
              onAddItem={handleAddItem}
              onUpdateItemStock={handleUpdateItemStock}
              onDeleteItem={handleDeleteItem}
              onLinkBarcode={handleLinkBarcode}
              onSetItemPegangan={handleSetItemPegangan}
              onGoToPengaturan={handleNavigatePengaturan}
              onJumpToCheckItem={handleJumpToCheckItem}
            />
          )}

          {activeTab === 'turun_barang' && (
            <TurunBarangTab
              items={items}
              notes={turunBarang}
              today={today}
              loading={dataLoading}
              onAddNotes={handleAddTurunBarangBatch}
              onDeleteNote={handleDeleteTurunBarang}
              onLinkBarcode={handleLinkBarcode}
              onUploadFoto={handleUploadTurunFoto}
              onGetFotoUrl={handleGetTurunFotoUrl}
            />
          )}

          {activeTab === 'riwayat' && (
            <RiwayatTab
              checks={checks}
              items={items}
              itemsById={itemsById}
              turunBarang={turunBarang}
              stockHistory={stockHistory}
              userEmail={userEmail}
              today={today}
              loading={dataLoading}
            />
          )}

          {activeTab === 'pengaturan' && (
            <PengaturanTab
              items={items}
              checks={checks}
              turunBarang={turunBarang}
              today={today}
              settings={settings}
              focusSection={pengaturanFocus}
              lowStockThreshold={lowStockThreshold}
              onUpdateLowStockThreshold={handleUpdateLowStockThreshold}
              isOnline={isOnline}
              offlineQueue={offlineQueue}
              syncingOffline={syncingOffline}
              onSyncOfflineQueue={syncOfflineQueue}
              onAddItem={handleAddItem}
              onImportMontok={handleImportMontok}
              onSaveSettings={handleSaveSettings}
              onBagiGrup={handleBagiGrup}
              onBulkSetPegangan={handleBulkSetPegangan}
            />
          )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation (< 960px): Outline Icons + Single-Line Label */}
      <nav className="bottom-nav" aria-label="Navigasi utama">
        <div className="bottom-nav-inner">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const TabIcon = tab.Icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`bottom-tab ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  setPengaturanFocus(null);
                  setActiveTab(tab.id);
                }}
              >
                <span className="bottom-tab-icon-wrap">
                  <TabIcon size={20} />
                  {tab.id === 'hari_ini' && priorityCount > 0 && (
                    <span
                      className="tab-dot num"
                      aria-label={`${priorityCount} prioritas`}
                    >
                      {priorityCount > 99 ? '99+' : priorityCount}
                    </span>
                  )}
                </span>
                <span className="bottom-tab-label">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
