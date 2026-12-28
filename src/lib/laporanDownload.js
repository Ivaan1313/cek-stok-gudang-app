/**
 * Utilitas unduh Blob yang andal di desktop dan Chrome Android.
 * Penundaan revokeObjectURL mencegah unduhan terputus saat Chrome Android
 * membaca Blob secara asinkron sesudah klik tautan.
 */
export function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 15000);
}
