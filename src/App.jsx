import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  formatErrorID,
  getCheckStatus,
  getTodayDateStr,
} from './lib/format';
import AuthPage from './components/AuthPage';
import HariIniTab from './components/HariIniTab';
import ItemTab from './components/ItemTab';
import TurunBarangTab from './components/TurunBarangTab';
import RiwayatTab from './components/RiwayatTab';

const TABS = [
  { id: 'hari_ini', label: 'Hari Ini' },
  { id: 'item', label: 'Item' },
  { id: 'turun_barang', label: 'Turun Barang' },
  { id: 'riwayat', label: 'Riwayat' },
];

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);

  const [activeTab, setActiveTab] = useState('hari_ini');
  const [items, setItems] = useState([]);
  const [checks, setChecks] = useState([]);
  const [turunBarang, setTurunBarang] = useState([]);

  const [dataLoading, setDataLoading] = useState(false);
  const [globalError, setGlobalError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const today = getTodayDateStr();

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
        setTurunBarang([]);
        setGlobalError('');
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const loadAllData = useCallback(async () => {
    if (!supabase || !session) return;

    setDataLoading(true);
    setGlobalError('');

    try {
      const [itemsRes, checksRes, turunRes] = await Promise.all([
        supabase
          .from('items')
          .select('id, code, name, sys_pkg, sys_frc, created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('checks')
          .select('id, item_id, check_date, phys_pkg, phys_frc, sys_pkg, sys_frc')
          .order('check_date', { ascending: false })
          .order('id', { ascending: false }),
        supabase
          .from('turun_barang')
          .select('id, item_name, qty_pkg, qty_frc, sender, ls_number, note_date')
          .order('note_date', { ascending: false })
          .order('id', { ascending: false }),
      ]);

      const firstError = itemsRes.error || checksRes.error || turunRes.error;
      if (firstError) {
        setGlobalError(formatErrorID('ambil data dari server', firstError));
      }

      if (itemsRes.data) setItems(itemsRes.data);
      if (checksRes.data) setChecks(checksRes.data);
      if (turunRes.data) setTurunBarang(turunRes.data);
    } catch (err) {
      setGlobalError(formatErrorID('ambil data', err));
    } finally {
      setDataLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      loadAllData();
    }
  }, [session, loadAllData]);

  const itemsById = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  // Hitung jumlah item prioritas buat badge di tab Hari Ini
  const priorityCount = useMemo(() => {
    const checkedToday = new Set();
    const latestPrior = new Map();

    for (const chk of checks) {
      const dateStr = String(chk.check_date || '').slice(0, 10);
      if (dateStr === today) {
        checkedToday.add(chk.item_id);
      } else if (dateStr < today) {
        const existing = latestPrior.get(chk.item_id);
        if (!existing || dateStr > String(existing.check_date).slice(0, 10)) {
          latestPrior.set(chk.item_id, chk);
        }
      }
    }

    let count = 0;
    for (const item of items) {
      if (checkedToday.has(item.id)) continue;
      const prior = latestPrior.get(item.id);
      if (
        prior &&
        getCheckStatus(
          prior.phys_pkg,
          prior.phys_frc,
          prior.sys_pkg,
          prior.sys_frc
        ).hasDiff
      ) {
        count += 1;
      }
    }
    return count;
  }, [items, checks, today]);

  async function handleSignOut() {
    if (!supabase) return;
    setSigningOut(true);
    setGlobalError('');
    const { error } = await supabase.auth.signOut();
    setSigningOut(false);
    if (error) {
      setGlobalError(formatErrorID('keluar akun', error));
    }
  }

  async function handleAddItem(payload) {
    const { data, error } = await supabase
      .from('items')
      .insert({
        code: payload.code,
        name: payload.name,
        sys_pkg: payload.sys_pkg,
        sys_frc: payload.sys_frc,
      })
      .select('id, code, name, sys_pkg, sys_frc, created_at')
      .single();

    if (error) {
      return { error: formatErrorID('tambah item', error) };
    }

    setItems((prev) => [data, ...prev]);
    return { data };
  }

  async function handleUpdateItemStock(itemId, updates) {
    const { data, error } = await supabase
      .from('items')
      .update({
        sys_pkg: updates.sys_pkg,
        sys_frc: updates.sys_frc,
      })
      .eq('id', itemId)
      .select('id, code, name, sys_pkg, sys_frc, created_at')
      .single();

    if (error) {
      return { error: formatErrorID('ubah stok komputer', error) };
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
    return { ok: true };
  }

  async function handleUpsertCheck(item, checkDate, physPkg, physFrc) {
    const { data, error } = await supabase
      .from('checks')
      .upsert(
        {
          item_id: item.id,
          check_date: checkDate,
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
      return { error: formatErrorID('simpan hasil cek', error) };
    }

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

    return { data };
  }

  async function handleAddTurunBarang(payload) {
    const { data, error } = await supabase
      .from('turun_barang')
      .insert({
        item_name: payload.item_name,
        qty_pkg: payload.qty_pkg,
        qty_frc: payload.qty_frc,
        sender: payload.sender,
        ls_number: payload.ls_number,
        note_date: payload.note_date,
      })
      .select('id, item_name, qty_pkg, qty_frc, sender, ls_number, note_date')
      .single();

    if (error) {
      return { error: formatErrorID('simpan catatan turun barang', error) };
    }

    setTurunBarang((prev) => {
      const next = [data, ...prev];
      next.sort((a, b) => {
        const da = String(a.note_date || '').slice(0, 10);
        const db = String(b.note_date || '').slice(0, 10);
        if (da !== db) return da < db ? 1 : -1;
        return 0;
      });
      return next;
    });
    return { data };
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
          <p className="muted-text">Lagi menyiapkan Cek Stok Gudang...</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <AuthPage />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-brand">
            <h1 className="topbar-title">Cek Stok Gudang</h1>
            <span className="topbar-user">{session.user?.email}</span>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-topbar"
              onClick={loadAllData}
              disabled={dataLoading}
              aria-label="Muat ulang data"
            >
              {dataLoading ? '...' : 'Muat Ulang'}
            </button>
            <button
              type="button"
              className="btn btn-topbar btn-topbar-logout"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              {signingOut ? '...' : 'Keluar'}
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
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

        {activeTab === 'hari_ini' && (
          <HariIniTab
            items={items}
            checks={checks}
            today={today}
            loading={dataLoading}
            onUpsertCheck={handleUpsertCheck}
            onGoToItems={() => setActiveTab('item')}
          />
        )}

        {activeTab === 'item' && (
          <ItemTab
            items={items}
            loading={dataLoading}
            onAddItem={handleAddItem}
            onUpdateItemStock={handleUpdateItemStock}
            onDeleteItem={handleDeleteItem}
          />
        )}

        {activeTab === 'turun_barang' && (
          <TurunBarangTab
            notes={turunBarang}
            today={today}
            loading={dataLoading}
            onAddNote={handleAddTurunBarang}
            onDeleteNote={handleDeleteTurunBarang}
          />
        )}

        {activeTab === 'riwayat' && (
          <RiwayatTab
            checks={checks}
            itemsById={itemsById}
            loading={dataLoading}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navigasi utama">
        <div className="bottom-nav-inner">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`bottom-tab ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
              >
                <span className="bottom-tab-label">
                  {tab.label}
                  {tab.id === 'hari_ini' && priorityCount > 0 && (
                    <span className="tab-dot" aria-label={`${priorityCount} prioritas`}>
                      {priorityCount}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
