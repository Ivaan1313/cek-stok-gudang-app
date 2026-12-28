import { BrowserCodeReader, BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

const SUPPORTED_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.CODE_128,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_39,
  BarcodeFormat.ITF,
];

function createHints(tryHarder = true) {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
  if (tryHarder) {
    hints.set(DecodeHintType.TRY_HARDER, true);
  }
  return hints;
}

export function createLiveReader() {
  return new BrowserMultiFormatReader(createHints(true), {
    delayBetweenScanAttempts: 200,
    delayBetweenScanSuccess: 1000,
  });
}

export function stopStreamTracks(stream, videoEl) {
  if (stream && typeof stream.getTracks === 'function') {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // abaikan error saat hentikan track
      }
    }
  }

  if (videoEl) {
    const srcStream = videoEl.srcObject;
    if (srcStream && typeof srcStream.getTracks === 'function') {
      for (const track of srcStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // abaikan
        }
      }
    }
    try {
      videoEl.pause();
    } catch {
      // abaikan
    }
    videoEl.srcObject = null;
  }

  try {
    BrowserCodeReader.releaseAllStreams();
  } catch {
    // abaikan
  }
}

export async function requestRearCameraStream() {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    const err = new Error('Browser tidak menyediakan akses kamera (getUserMedia).');
    err.name = 'UnsupportedError';
    throw err;
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (err) {
    // Fallback constraints sederhana jika resolusi/facingMode tidak cocok
    if (err?.name === 'OverconstrainedError' || err?.name === 'ConstraintNotSatisfiedError') {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
    }
    throw err;
  }
}

export function formatCameraErrorID(err) {
  const name = err?.name || '';
  const msg = err?.message || '';
  const lower = `${name} ${msg}`.toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    lower.includes('permission') ||
    lower.includes('denied') ||
    lower.includes('not allowed')
  ) {
    return 'Kamera nggak bisa dibuka (izin ditolak/diblokir browser). Pakai Foto Barcode di bawah aja, itu pakai kamera bawaan HP.';
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Kamera nggak terdeteksi di perangkat ini. Pakai Foto Barcode di bawah aja buat pilih atau jepret foto barcode.';
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Kamera lagi dipakai aplikasi lain atau nggak bisa diakses sekarang. Pakai Foto Barcode di bawah aja ya.';
  }

  if (name === 'UnsupportedError') {
    return 'Browser ini nggak mendukung kamera langsung di halaman web (atau butuh HTTPS). Pakai Foto Barcode di bawah aja, itu pakai kamera bawaan HP.';
  }

  const detail = msg ? ` (${msg})` : '';
  return `Kamera nggak bisa dibuka${detail}. Pakai Foto Barcode di bawah aja, itu pakai kamera bawaan HP.`;
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ img, url });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gambar gagal dimuat browser'));
    };
    img.src = url;
  });
}

function drawToCanvas(img, { maxDim, rotate90 = false, cropFraction = 1 }) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const cropW = Math.max(1, Math.round(srcW * cropFraction));
  const cropH = Math.max(1, Math.round(srcH * cropFraction));
  const sx = Math.round((srcW - cropW) / 2);
  const sy = Math.round((srcH - cropH) / 2);

  const longest = Math.max(cropW, cropH);
  const scale = maxDim && longest > maxDim ? maxDim / longest : 1;
  const drawW = Math.max(1, Math.round(cropW * scale));
  const drawH = Math.max(1, Math.round(cropH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = rotate90 ? drawH : drawW;
  canvas.height = rotate90 ? drawW : drawH;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (rotate90) {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, sx, sy, cropW, cropH, -drawW / 2, -drawH / 2, drawW, drawH);
  } else {
    ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, drawW, drawH);
  }

  return canvas;
}

/**
 * Decode barcode dari file foto (EAN-13, Code128, QR, dll).
 * Mencoba beberapa ukuran & orientasi agar foto HP resolusi besar lebih mudah terbaca.
 */
export async function decodeBarcodeFromPhotoFile(file) {
  const { img, url } = await loadImageFromFile(file);
  const reader = new BrowserMultiFormatReader(createHints(true));

  try {
    const attempts = [
      { maxDim: 1400, rotate90: false, cropFraction: 1 },
      { maxDim: 1400, rotate90: true, cropFraction: 1 },
      { maxDim: 1200, rotate90: false, cropFraction: 0.65 },
      { maxDim: 1200, rotate90: true, cropFraction: 0.65 },
      { maxDim: 2200, rotate90: false, cropFraction: 1 },
    ];

    let lastErr = null;

    for (const opts of attempts) {
      try {
        const canvas = drawToCanvas(img, opts);
        const result = reader.decodeFromCanvas(canvas);
        const text = result?.getText ? String(result.getText()).trim() : '';
        if (text) {
          return text;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr || new Error('NotFoundException');
  } finally {
    URL.revokeObjectURL(url);
  }
}
