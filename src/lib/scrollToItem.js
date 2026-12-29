/**
 * Scroll ke elemen item hasil scan dan pastikan benar-benar terlihat.
 *
 * Kenapa tidak cukup scrollIntoView sekali: bagian daftar dan form cek
 * membuka dengan animasi lipatan (~170ms). Scroll yang jalan sebelum
 * animasi selesai menghitung posisi tujuan dari layout lama, lalu item
 * terdorong turun saat lipatan terbuka dan halaman berhenti di tempat
 * yang salah — pengguna terpaksa scroll manual mencari itemnya.
 *
 * Jadi: tunggu lipatan selesai, scroll, fokus input, lalu verifikasi
 * sekali lagi (keyboard HP yang baru terbuka juga mengubah tinggi
 * viewport) dan koreksi bila item/input belum terlihat.
 *
 * getElement/getInput dipanggil ulang tiap percobaan karena elemen bisa
 * baru ter-render sesudah filter/lipatan dibuka.
 * Mengembalikan fungsi cleanup untuk membatalkan timer.
 */
export function scrollToItemVerified(getElement, getInput = null) {
  if (typeof window === 'undefined') return () => {};

  let cancelled = false;
  const timers = [];

  const viewportHeight = () =>
    window.visualViewport?.height || window.innerHeight;

  const isVisible = (el) => {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (rect.height === 0) return false;
    // Sisakan ruang untuk bar nempel di atas dan tab bawah.
    return rect.top >= 64 && rect.bottom <= viewportHeight() - 8;
  };

  const attempt = (behavior) => {
    if (cancelled) return;
    const el = getElement();
    if (!el) return;
    const input = getInput ? getInput() : null;
    if (!isVisible(el) || (input && !isVisible(input))) {
      el.scrollIntoView({ behavior, block: 'center' });
    }
    if (input && document.activeElement !== input) {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
    }
  };

  // 1) Sesudah animasi lipatan (170ms) selesai: lompat langsung.
  timers.push(setTimeout(() => attempt('auto'), 240));
  // 2) Verifikasi sesudah keyboard HP terbuka / layout menetap.
  timers.push(setTimeout(() => attempt('auto'), 700));

  return () => {
    cancelled = true;
    for (const t of timers) clearTimeout(t);
  };
}
