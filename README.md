# Cek Stok Gudang

Aplikasi web responsif (HP & Desktop) dengan tema terang industrial gudang untuk cek stok fisik harian, pencatatan turun barang, pelacakan selisih, dan export laporan PDF/CSV.

> Seluruh logika stok (PKG & FRC), struktur tabel database, dan koneksi Supabase tetap dipertahankan tanpa perubahan skema.

## Fitur Utama

### 1. Cek Hari Ini
- **Progres Cek Besar & Jelas**: Menampilkan capaian hari ini (misal `12 dari 40 item`), jumlah belum dicek, selisih, pas, dan prioritas/sisa.
- **Peringatan Stok Minus & Stok Rendah**: Menyorot item yang selisih minus, keluar negatif, habis, atau di bawah ambang PKG (ambang dapat diatur di Pengaturan).
- **Mode Cek Cepat**: Input angka Fisik `PKG` & `FRC` (atau 1-tap `Sama Komputer (Pas)`), simpan, lalu otomatis lanjut ke item belum dicek berikutnya.
- **Pencarian Instan & Scan Barcode**: Ketik nama, kode, grup, atau barcode untuk hasil langsung; scan barcode langsung melompat ke item dan membuka form cek stoknya.
- **Baris Ringkas Mobile & Tabel Desktop**: Di HP tampil 1 baris per item (10–12 item per layar) dengan angka `PKG` dan `FRC` berlabel jelas; di desktop tampil tabel penuh (`Kode | Nama Barang | Grup | Stok PKG | Stok FRC | Status`).
- **Filter & Sembunyikan Pas**: Filter `Semua`, `Belum`, `Selisih`, `Pas`, tombol `Sembunyikan Pas`, serta pengelompokan per grup yang bisa dilipat.

### 2. Daftar Item
- Langsung menampilkan daftar barang (tanpa tumpukan accordion alat di atasnya), dikelompokkan per grup (`Grup 1`, `Grup 2`, ..., `Grup RBT (Cek Senin)`, `Tanpa Grup`) dan dapat dilipat.
- Tambah barang cepat lewat tombol **+ Tambah**, scan barcode langsung ke item, edit stok & grup, tandai/lepas Item Pegangan, serta lihat **Riwayat Perubahan Stok** per item (siapa mengubah, kapan, dari berapa → jadi berapa).

### 3. Turun Barang
- Catat barang masuk/turun per Nomor LS, pengirim, tanggal, catatan, dan **foto bukti** dengan **kompresi foto otomatis** (menampilkan ukuran sebelum → sesudah dan persentase hemat agar upload cepat di jaringan gudang).

### 4. Riwayat & Export Laporan
- Rekap riwayat cek per tanggal dengan filter `Semua / Selisih / Pas` dan akses langsung ke riwayat perubahan per item.
- **Export Laporan PDF & CSV** dapat difilter **per tanggal dan per grup** (`Semua Grup`, `Grup 1`–`Grup 7`, `Grup RBT (Senin)`, `Tanpa Grup`).

### 5. Pengaturan & Alat
- **Import Data dengan Preview & Validasi**: Mendukung **Import CSV / Excel** (lengkap dengan unduh template CSV dan daftar **baris error** per nomor baris sebelum disimpan) serta **Import PDF MONTOK**.
- **Grup Cek Bergilir & Jadwal Rotasi (Anchor)**.
- **Item Pegangan** (tandai massal dari daftar kode).
- **Mode Offline Dasar & Sinkronisasi Otomatis**: Data terakhir di-cache lokal; hasil cek stok saat sinyal hilang tersimpan di perangkat dan otomatis disinkronkan ke Supabase saat koneksi online kembali.
- **Animasi GSAP Ringan & Presisi**: Transisi halus saat pindah tab, animasi counter progres cek hari ini, transisi item di Mode Cek Cepat, pulse sorotan hasil scan barcode, serta animasi dialog modal (menghormati `prefers-reduced-motion`).
- **Server Node.js Bawaan (`server/index.mjs`)**: Siap dijalankan untuk hosting produksi/LAN WiFi gudang (`npm run build && npm start`) lengkap dengan gzip, SPA fallback, deteksi IP LAN untuk HP gudang, serta endpoint API `/api/health`, `/api/import/validate-csv`, `/api/reports/csv`, `/api/reports/pdf`, dan `/api/stock/alerts`.

---

## Persiapan & Konfigurasi Environment

1. Pastikan **Node.js v18+** (disarankan Node.js v20 atau v22 LTS) dan `npm` sudah terpasang.
2. Salin file `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

3. Isi kredensial proyek Supabase kamu di `.env`:

```env
VITE_SUPABASE_URL=https://project-kamu.supabase.co
VITE_SUPABASE_ANON_KEY=anon-key-supabase-kamu
```

---

## Cara Menjalankan Lokal

```bash
npm install
npm run dev
```

Buka alamat yang muncul di terminal (biasanya `http://localhost:5173`).

### Build Produksi & Jalankan dengan Server Node.js

```bash
npm run build
npm start
```

Server Node.js akan aktif di `http://localhost:3000` (atau port custom lewat `PORT=8080 npm start`) dan menampilkan alamat IP LAN (mis. `http://192.168.1.10:3000`) agar bisa langsung dibuka dari HP gudang di jaringan WiFi yang sama.

Endpoint API Node.js yang tersedia:
- `GET /api/health` — Cek status server, versi Node.js, uptime, dan alamat LAN
- `POST /api/import/validate-csv` — Validasi file CSV data barang per baris di sisi server
- `POST /api/reports/csv` — Generate laporan CSV per tanggal & per grup
- `POST /api/reports/pdf` — Generate laporan PDF A4 per tanggal & per grup
- `POST /api/stock/alerts` — Analisis peringatan stok minus dan stok rendah

Untuk preview cepat Vite tanpa server API:

```bash
npm run preview
```

### Menjalankan Pengujian Otomatis (Unit + API Node.js)

```bash
npm test
```

Lihat juga [CHANGELOG.md](./CHANGELOG.md) untuk daftar lengkap perbaikan UI/UX dan fitur baru.
