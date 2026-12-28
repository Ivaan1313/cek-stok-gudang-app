import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatErrorID } from '../lib/format';
import InstallAppBanner from './InstallAppBanner';

export default function AuthPage() {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Email wajib diisi ya.');
      return;
    }
    if (!password) {
      setErrorMsg('Password wajib diisi ya.');
      return;
    }
    if (mode === 'register' && password.length < 6) {
      setErrorMsg('Password minimal 6 karakter ya.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorMsg(formatErrorID('masuk', error));
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorMsg(formatErrorID('daftar', error));
        } else if (
          data?.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setInfoMsg(
            'Email ini sepertinya sudah terdaftar. Langsung masuk aja, atau cek email konfirmasi kalau belum aktif.'
          );
          setMode('login');
        } else if (data?.user && !data?.session) {
          setInfoMsg(
            'Pendaftaran berhasil! Cek email buat konfirmasi, lalu masuk.'
          );
          setPassword('');
          setMode('login');
        }
      }
    } catch (err) {
      setErrorMsg(formatErrorID(mode === 'login' ? 'masuk' : 'daftar', err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-container">
        <div className="auth-hero">
          <div className="brand-badge">GUDANG &bull; STOK HARIAN</div>
          <h1 className="auth-title">Cek Stok Gudang</h1>
          <p className="auth-desc">
            Alat bantu sederhana buat orang gudang, admin stok, dan pemilik toko.
            Hitung stok fisik PKG &amp; FRC langsung dari HP, langsung tahu mana
            yang pas atau selisih, dan catat barang turun tanpa ribet.
          </p>
          <ul className="auth-highlights">
            <li>Cek fisik harian cepat &amp; otomatis tandai barang prioritas selisih</li>
            <li>Catat barang turun lengkap sama pengirim &amp; nomor LS</li>
            <li>Data aman per akun, cuma kamu yang bisa lihat</li>
          </ul>
        </div>

        <div className="card auth-card">
          <div
            className="segmented"
            role="tablist"
            aria-label="Pilih mode akun"
            style={{
              '--active-index': mode === 'login' ? 0 : 1,
              '--segment-count': 2,
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`segmented-btn ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`segmented-btn ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setErrorMsg('');
                setInfoMsg('');
              }}
            >
              Daftar Baru
            </button>
          </div>

          {infoMsg && (
            <div className="alert alert-info" role="status">
              {infoMsg}
            </div>
          )}

          {errorMsg && (
            <div className="alert alert-error" role="alert">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="stack-md" noValidate>
            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                placeholder={
                  mode === 'register' ? 'Minimal 6 karakter' : 'Masukkan password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={submitting}
            >
              {submitting
                ? mode === 'login'
                  ? 'Lagi masuk...'
                  : 'Lagi mendaftar...'
                : mode === 'login'
                  ? 'Masuk'
                  : 'Daftar Akun'}
            </button>
          </form>
        </div>

        <InstallAppBanner variant="auth" />
      </div>
    </div>
  );
}
