# Daftar Perubahan (Changelog) — Cek Stok Gudang

Ringkasan lengkap perbaikan UI/UX dan penambahan fitur baru. Seluruh logika perhitungan stok (`PKG` & `FRC`), struktur database, dan koneksi Supabase tetap dipertahankan apa adanya.

## Perbaikan UI/UX

1. **Tema Terang Industrial Gudang (`src/index.css`, `index.html`, `public/manifest.webmanifest`)**
   - Mengganti tema dark glass hitam menjadi tema terang industrial: latar off-white (`#f4f5f7`), permukaan putih bersih (`#ffffff`), teks hitam pekat (`#0b1220`), dan satu aksen biru kerja (`#1d4ed8`).
   - Warna hijau, merah, dan kuning digunakan khusus untuk status selisih stok (`Pas`, `Minus`, `Lebih`, `Selisih`) dan peringatan stok.
2. **Baris Stok Ringkas 1 Baris per Item (`HariIniTab.jsx`, `ItemTab.jsx`, `RiwayatTab.jsx`)**
   - Mengganti kartu stok besar menjadi baris ringkas satu baris (~44–46px) sehingga 10–12 item terlihat langsung di layar HP.
   - Nama barang di kiri, angka stok berlabel jelas `PKG` dan `FRC` di kanan, serta badge status kecil (`Pas`, `Minus`, `Lebih`, `Belum`).
3. **Pencarian Sticky, Filter Lengkap, Sembunyikan Pas & Lipat per Grup (`HariIniTab.jsx`, `ItemTab.jsx`)**
   - Kolom pencarian menempel di atas daftar bersama tombol `Scan` barcode.
   - Filter `Semua`, `Belum`, `Selisih`, `Pas` tetap ada, ditambah toggle `Sembunyikan Pas`.
   - Daftar barang dikelompokkan per grup dan dapat dilipat/dibuka.
4. **Banner Install Aplikasi Ramping & Sekali Tampil (`InstallAppBanner.jsx`, `HariIniTab.jsx`)**
   - Tidak lagi muncul di semua tab maupun di halaman login; hanya tampil sekali di tab `Hari Ini` dalam bentuk bar ramping dan bisa ditutup permanen.
5. **Tab Item Langsung Menampilkan Daftar Barang (`ItemTab.jsx`, `PengaturanTab.jsx`)**
   - Menghapus 4 accordion alat bertumpuk di atas daftar item.
   - Memindahkan Import, Grup Cek Bergilir, Item Pegangan, Laporan, Ambang Stok Rendah, dan Sinkronisasi Offline ke tab **Pengaturan**, sementara **+ Tambah** dibuka lewat modal cepat langsung dari tab Item.
6. **Istilah UI Jelas Tanpa Singkatan Kriptik (`format.js`, seluruh tab)**
   - Menampilkan `Grup 1`–`Grup 7` (bukan `G1`), `Grup RBT (Cek Senin)` (bukan `RBT`), `Barcode: ...` (bukan `BC`), dan angka stok selalu berlabel `PKG` serta `FRC` (bukan `12/5`).
7. **Bottom Navigation Ikon Garis + Label Satu Baris (`App.jsx`, `NavIcons.jsx`, `index.css`)**
   - Navigasi bawah menggunakan ikon SVG garis bersih + label satu baris (`Hari Ini`, `Item`, `Turun`, `Riwayat`, `Atur`) dengan garis indikator biru kerja di tab aktif (tanpa pil putih raksasa).
8. **Topbar Ramping & Menu Profil (`App.jsx`)**
   - Topbar menampilkan judul halaman dan tanggal utama; email akun, tombol `Muat Ulang Data`, dan `Keluar Akun` dipindahkan ke menu profil (tombol avatar inisial di kanan atas).
9. **Layout Desktop Lebar Penuh + Sidebar Kiri + Tabel (`App.jsx`, `HariIniTab.jsx`, `ItemTab.jsx`, `RiwayatTab.jsx`, `TurunBarangTab.jsx`, `PengaturanTab.jsx`)**
   - Menghapus batas lebar `640px` pada desktop (`>= 960px`).
   - Menyediakan sidebar navigasi kiri tetap, konten lebar penuh hingga `1480px`, dan tampilan tabel terstruktur (`Kode | Nama Barang | Grup | Stok PKG | Stok FRC | Status | Aksi`).
10. **Halaman Login Ringkas & Langsung (`AuthPage.jsx`)**
    - Langsung menampilkan logo, judul, dan form Masuk/Daftar; seluruh paragraf promosi dan bullet marketing dihapus.
11. **Tipografi Lebih Besar & Tabular (`index.css`)**
    - Ukuran huruf nyaman untuk gudang terang dan angka stok tabular besar/tebal pada baris, tabel, dan input cek fisik.

## Fitur Baru yang Ditambahkan

1. **Pencarian Cepat Instan (`HariIniTab.jsx`, `ItemTab.jsx`)**: Pencarian langsung saat mengetik berdasarkan nama barang, kode, grup, dan barcode, dilengkapi tombol hapus cepat (`×`).
2. **Scan Barcode Langsung Lompat & Buka Form Cek (`HariIniTab.jsx`, `ItemTab.jsx`)**: Scan barcode langsung menutup kamera, membuka grup terkait, menyorot item, membuka form cek stok, dan memfokuskan input `Fisik PKG`.
3. **Mode Cek Cepat (`HariIniTab.jsx` — `QuickCheckModal`)**: Input angka `Fisik PKG` & `FRC` dengan pratinjau status langsung, tombol 1-tap `Sama Komputer (Pas)`, simpan lalu otomatis lanjut ke item belum dicek berikutnya.
4. **Progres Cek Hari Ini Besar & Jelas (`HariIniTab.jsx`)**: Kartu progres utama menampilkan `X dari Y item (%)`, bar progres, serta rincian angka Belum Dicek, Selisih, Sudah Pas, dan Prioritas/Sisa.
5. **Peringatan Stok Minus & Stok Rendah (`src/lib/lowStock.js`, `HariIniTab.jsx`, `PengaturanTab.jsx`)**: Panel peringatan otomatis di halaman `Hari Ini` untuk item selisih minus, keluar negatif, stok habis, dan stok rendah (ambang PKG dapat diatur di Pengaturan); ketuk item langsung lompat ke form ceknya.
6. **Riwayat Perubahan Stok per Item (`src/lib/stockHistory.js`, `ItemHistoryModal.jsx`)**: Mencatat dan menampilkan siapa mengubah, kapan (tanggal & jam), jenis perubahan (edit stok, cek fisik, import, tambah item), serta perubahan angka dari berapa → jadi berapa.
7. **Export Laporan PDF & CSV per Tanggal dan per Grup (`laporan.js`, `laporanCsv.js`, `laporanPdf.js`, `LaporanSection.jsx`)**: Menambahkan filter grup (`Semua Grup`, `Grup 1`–`Grup 7`, `Grup RBT`, `Tanpa Grup`) untuk file PDF dan CSV.
8. **Import Data dengan Preview & Validasi Error per Baris (`src/lib/importCsv.js`, `PengaturanTab.jsx`)**: Mendukung import CSV/Excel (beserta template unduh) dengan validasi baris sebelum disimpan dan daftar baris error lengkap beserta nomor baris, di samping import PDF MONTOK yang tetap berjalan.
9. **Mode Offline Dasar & Sinkronisasi Otomatis (`src/lib/offlineQueue.js`, `App.jsx`, `PengaturanTab.jsx`)**: Menyimpan cache data lokal serta mengantrekan hasil cek fisik saat sinyal hilang di HP, lalu otomatis sinkron ke Supabase saat koneksi online kembali.
10. **Kompresi Foto Otomatis Turun Barang (`src/lib/imageCompress.js`, `TurunBarangTab.jsx`)**: Optimasi ukuran JPEG otomatis (maks 1280px dengan target ukuran ringan agar upload cepat) lengkap dengan informasi perbandingan ukuran sebelum → sesudah dan persentase hemat.
11. **Animasi GSAP Industrial (`gsap`, `src/lib/gsapMotion.js`, `App.jsx`, `AuthPage.jsx`, `HariIniTab.jsx`, `ItemTab.jsx`, `ItemHistoryModal.jsx`)**: Animasi transisi tab halus, counter progres cek hari ini, stagger kartu metrik & timeline riwayat, slide perpindahan item di Mode Cek Cepat, pulse sorotan hasil scan barcode, serta animasi modal (aman untuk React 18 StrictMode dan menghormati `prefers-reduced-motion`).
12. **Server Node.js Produksi & API Utilitas (`server/index.mjs`, `vite.config.js`, `package.json`, `PengaturanTab.jsx`, `scripts/test-server.mjs`)**: Server HTTP Node.js murni (ESM) untuk melayani hasil build `dist/` lengkap dengan gzip, SPA fallback, info URL LAN WiFi gudang, panel status server di tab Pengaturan, serta endpoint `/api/health`, `/api/import/validate-csv`, `/api/reports/csv`, `/api/reports/pdf`, dan `/api/stock/alerts`.
