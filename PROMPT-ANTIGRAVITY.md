Bangun aplikasi web v1 "Cek Stok Gudang" di direktori ini (workspace saat ini). Kamu developer-nya, tulis semua kode.

Stack: Vite + React (JavaScript, bukan TypeScript), @supabase/supabase-js. Tanpa router library, tanpa UI library, CSS sendiri di src/index.css. Mobile-first, tombol besar (min-height 48px), Bahasa Indonesia santai.

Backend Supabase sudah ada, tabel:
- items: id uuid, user_id uuid default auth.uid(), code text, name text, sys_pkg int, sys_frc int, created_at
- checks: id uuid, user_id, item_id uuid FK items, check_date date, phys_pkg int, phys_frc int, sys_pkg int, sys_frc int, unique(user_id,item_id,check_date)
- turun_barang: id uuid, user_id, item_name text, qty_pkg int, qty_frc int, sender text, ls_number text, note_date date
RLS aktif: user hanya akses data sendiri. JANGAN kirim user_id dari client (default auth.uid() yang mengisi).

Env: VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY dari import.meta.env. Buat .env.example. JANGAN hardcode key.

Fitur wajib:
1. Auth email+password Supabase: daftar (signUp), masuk (signInWithPassword), keluar. Kalau belum login tampil halaman masuk/daftar sederhana + penjelasan singkat aplikasi buat orang gudang/admin stok/pemilik toko. Tangani kasus signUp butuh konfirmasi email: tampilkan pesan "cek email buat konfirmasi, lalu masuk".
2. Tab bawah besar: Hari Ini | Item | Turun Barang | Riwayat.
3. Tab Item: daftar item user (code, name, stok komputer PKG/FRC), form tambah item (kode opsional, nama wajib, stok komputer PKG & FRC angka), edit stok komputer, hapus item (konfirmasi).
4. Tab Hari Ini: daftar item buat dicek hari ini. Tiap item: nama+kode, stok komputer, input fisik PKG/FRC besar, tombol Simpan. Sesudah simpan tampil status: Pas / Minus x/y / Lebih x/y (fisik dikurangi komputer per PKG dan FRC apa adanya). Item yang sudah dicek hari ini ditandai dan bisa dikoreksi (upsert checks onConflict user_id,item_id,check_date). Di atas: bagian "Prioritas cek ulang" = item yang cek terakhirnya sebelum hari ini selisih (fisik != komputer snapshot) dan belum dicek hari ini, sebut selisih kemarinnya.
5. Tab Turun Barang: form catat (nama item, jumlah PKG/FRC, pengirim, nomor LS), daftar catatan terbaru, hapus catatan.
6. Tab Riwayat: daftar cek per tanggal terbaru dulu, tiap baris tanggal, nama item, komputer vs fisik, status Pas/Minus/Lebih.
7. Keadaan kosong yang ramah di tiap tab. Loading state sederhana. Pesan error ditampilkan apa adanya dalam Bahasa Indonesia.
8. index.html: title "Cek Stok Gudang", lang="id", meta viewport, theme-color.
9. README.md singkat: cara jalan lokal, env yang dibutuhkan, fitur.
10. package.json scripts dev/build/preview. Pastikan `npm install` lalu `npm run build` lolos. Jalankan build sendiri dan perbaiki error sampai lolos.

Jangan pakai data contoh perusahaan mana pun. Jangan klaim penghasilan. Selesai: laporkan file yang dibuat dan hasil build.
