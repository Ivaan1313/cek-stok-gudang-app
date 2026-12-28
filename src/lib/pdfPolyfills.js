// Polyfill kecil buat API baru yang dipakai pdf.js tapi belum tentu ada di
// Chrome Android lama. Harus di-import sebelum pdfjs-dist.
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function withResolvers() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

if (typeof Promise.try !== 'function') {
  Promise.try = function tryPromise(fn, ...args) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}
