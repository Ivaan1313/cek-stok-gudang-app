const DEFAULT_MAX_SIDE = 1280;
const DEFAULT_QUALITY = 0.78;
const FAST_TARGET_BYTES = 550 * 1024; // ~550 KB target agar upload cepat di jaringan gudang
const FALLBACK_QUALITY = 0.62;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Hitung dimensi target agar sisi terpanjang tidak melebihi maxSide
 * sambil menjaga rasio aspek asli.
 */
export function computeResizedDimensions(
  width,
  height,
  maxSide = DEFAULT_MAX_SIDE
) {
  const w = Math.max(1, Math.round(Number(width) || 1));
  const h = Math.max(1, Math.round(Number(height) || 1));
  const limit = Math.max(1, Math.round(Number(maxSide) || DEFAULT_MAX_SIDE));
  const longest = Math.max(w, h);
  if (longest <= limit) {
    return { width: w, height: h };
  }
  const scale = limit / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/**
 * Format ukuran berkas ringkas dalam Bahasa Indonesia (KB / MB).
 */
export function formatFileSizeID(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 KB';
  if (num < 1024 * 1024) {
    const kb = Math.max(1, Math.round(num / 1024));
    return `${kb} KB`;
  }
  const mb = (num / (1024 * 1024)).toFixed(1).replace('.', ',');
  return `${mb} MB`;
}

function loadImageElement(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('File foto tidak dapat dibaca. Pilih gambar JPG/PNG/WebP.'));
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('Browser tidak mendukung kompresi foto.'));
      return;
    }
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal memproses foto menjadi JPEG.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Resize dan kompres gambar di browser ke JPEG (maks sisi 1600px, kualitas ~0.82).
 * Mengembalikan { blob, previewUrl, sizeBytes, width, height, contentType }.
 * Pemanggil bertanggung jawab memanggil URL.revokeObjectURL(previewUrl).
 */
export async function compressImageToJpeg(
  file,
  {
    maxSide = DEFAULT_MAX_SIDE,
    quality = DEFAULT_QUALITY,
    maxBytes = DEFAULT_MAX_BYTES,
  } = {}
) {
  if (!file) {
    throw new Error('Tidak ada file foto yang dipilih.');
  }

  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('File yang dipilih bukan gambar. Pilih foto JPG, PNG, atau WebP.');
  }

  const sourceUrl = URL.createObjectURL(file);
  let img;
  try {
    img = await loadImageElement(sourceUrl);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) {
    throw new Error('Dimensi foto tidak valid. Coba pilih foto lain.');
  }

  const { width, height } = computeResizedDimensions(
    naturalW,
    naturalH,
    maxSide
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menyiapkan kanvas kompresi foto.');
  }

  // Latar putih agar gambar PNG/WebP transparan tidak berubah jadi hitam saat jadi JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let blob = await canvasToJpegBlob(canvas, quality);

  if (blob.size > FAST_TARGET_BYTES && quality > FALLBACK_QUALITY) {
    const smallerBlob = await canvasToJpegBlob(canvas, FALLBACK_QUALITY);
    if (smallerBlob.size < blob.size) {
      blob = smallerBlob;
    }
  }

  if (blob.size > maxBytes) {
    throw new Error(
      `Ukuran foto hasil kompres (${formatFileSizeID(blob.size)}) masih melebihi batas 5 MB. Coba ambil foto lain.`
    );
  }

  const originalSizeBytes = Number(file.size) || blob.size;
  const savedPercent =
    originalSizeBytes > blob.size
      ? Math.round(((originalSizeBytes - blob.size) / originalSizeBytes) * 100)
      : 0;

  const previewUrl = URL.createObjectURL(blob);

  return {
    blob,
    previewUrl,
    sizeBytes: blob.size,
    originalSizeBytes,
    savedPercent,
    width,
    height,
    contentType: 'image/jpeg',
  };
}
