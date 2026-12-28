import gsap from 'gsap';

/**
 * Utilitas animasi GSAP ringan & presisi untuk antarmuka industrial gudang.
 * - Menghormati prefers-reduced-motion
 * - Aman untuk React 18 StrictMode (selalu menggunakan gsap.context + clearProps)
 * - Durasi singkat (0.18s - 0.34s) agar tidak menghambat kerja cepat di gudang
 */

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Transisi masuk tab / konten utama secara halus.
 */
export function animateTabEnter(container) {
  if (!container || prefersReducedMotion()) return () => {};
  const ctx = gsap.context(() => {
    gsap.fromTo(
      container,
      { opacity: 0, y: 8 },
      {
        opacity: 1,
        y: 0,
        duration: 0.22,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      }
    );
  }, container);
  return () => ctx.revert();
}

/**
 * Animasi masuk kartu / daftar item dengan stagger ringan.
 */
export function animateStaggerList(container, selector, { y = 10, stagger = 0.035 } = {}) {
  if (!container || prefersReducedMotion()) return () => {};
  const ctx = gsap.context(() => {
    const targets = container.querySelectorAll(selector);
    if (!targets || targets.length === 0) return;
    gsap.fromTo(
      targets,
      { opacity: 0, y },
      {
        opacity: 1,
        y: 0,
        duration: 0.24,
        stagger: Math.min(stagger, 0.045),
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      }
    );
  }, container);
  return () => ctx.revert();
}

/**
 * Animasi masuk modal/dialog (scale + fade + lift).
 */
export function animateModalEnter(backdropEl, cardEl) {
  if (!cardEl || prefersReducedMotion()) return () => {};
  const ctx = gsap.context(() => {
    if (backdropEl) {
      gsap.fromTo(
        backdropEl,
        { opacity: 0 },
        { opacity: 1, duration: 0.18, ease: 'power1.out', clearProps: 'opacity' }
      );
    }
    gsap.fromTo(
      cardEl,
      { opacity: 0, y: 14, scale: 0.97 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.24,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      }
    );
  });
  return () => ctx.revert();
}

/**
 * Animasi angka progres (counter tween) untuk progres cek hari ini.
 */
export function animateCounter(targetEl, fromValue, toValue) {
  if (!targetEl) return () => {};
  const targetNum = Math.max(0, Math.round(Number(toValue) || 0));
  if (prefersReducedMotion()) {
    targetEl.textContent = String(targetNum);
    return () => {};
  }
  const startNum = Math.max(0, Math.round(Number(fromValue) || 0));
  const obj = { val: startNum };
  const tween = gsap.to(obj, {
    val: targetNum,
    duration: 0.42,
    ease: 'power2.out',
    onUpdate: () => {
      targetEl.textContent = String(Math.round(obj.val));
    },
  });
  return () => tween.kill();
}

/**
 * Animasi transisi saat berpindah item di Mode Cek Cepat.
 */
export function animateQuickCheckSwap(el) {
  if (!el || prefersReducedMotion()) return () => {};
  const ctx = gsap.context(() => {
    gsap.fromTo(
      el,
      { opacity: 0, x: 14 },
      {
        opacity: 1,
        x: 0,
        duration: 0.2,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      }
    );
  }, el);
  return () => ctx.revert();
}

/**
 * Pulse sorotan saat item ditemukan lewat scan barcode.
 */
export function animateScanPulse(el) {
  if (!el || prefersReducedMotion()) return () => {};
  const tween = gsap.fromTo(
    el,
    { scale: 1 },
    {
      scale: 1.012,
      duration: 0.16,
      yoyo: true,
      repeat: 1,
      ease: 'power1.inOut',
      clearProps: 'transform',
    }
  );
  return () => tween.kill();
}
