# Cek Stok Gudang

Aplikasi web mobile-first buat bantu orang gudang, admin stok, dan pemilik toko ngecek stok fisik harian, nyatet barang turun, dan mantau selisih stok tanpa ribet.

## Fitur

- **Masuk & Daftar**: Akun pakai email + password lewat Supabase Auth (tiap user cuma bisa lihat datanya sendiri).
- **Hari Ini**: Cek stok fisik harian per item (satuan PKG & FRC), langsung ketahuan **Pas**, **Minus**, atau **Lebih**. Item yang kemarinnya selisih otomatis naik ke bagian **Prioritas cek ulang**.
- **Item**: Daftar barang beserta kode (opsional) dan stok komputer (PKG/FRC). Bisa tambah, edit stok komputer, dan hapus item.
- **Turun Barang**: Catat barang masuk/turun lengkap dengan jumlah PKG/FRC, pengirim, nomor LS, dan tanggal.
- **Riwayat**: Rekap hasil cek stok per tanggal dari yang paling baru, lengkap dengan perbandingan komputer vs fisik dan status selisihnya.
- **Laporan PDF & Excel (CSV)**: Di dalam tab Riwayat, unduh laporan selisih stok, ringkasan & rincian turun barang per LS/pengirim, serta daftar item tertinggal sesuai rentang tanggal pilihan dalam format PDF A4 siap kirim atau CSV siap buka di Excel.

## Env yang Dibutuhkan

Salin file `.env.example` jadi `.env`, lalu isi kredensial proyek Supabase kamu:

```env
VITE_SUPABASE_URL=https://project-kamu.supabase.co
VITE_SUPABASE_ANON_KEY=anon-key-supabase-kamu
```

## Cara Jalan Lokal

```bash
npm install
npm run dev
```

Untuk build produksi dan preview lokal:

```bash
npm run build
npm run preview
```
