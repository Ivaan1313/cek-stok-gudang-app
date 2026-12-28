// Pakai legacy build pdf.js: build modern butuh API browser sangat baru
// (Promise.withResolvers, Promise.try, Math.sumPrecise, Float16Array, dll)
// yang belum tentu ada di Chrome Android pengguna. Legacy build membawa
// polyfill-nya sendiri, termasuk di dalam worker.
import './pdfPolyfills';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { groupPdfTextItemsToLines, parseMontokText } from './montok';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Ekstrak teks dari file PDF MONTOK per halaman memakai posisi (x, y).
 */
export async function extractTextFromPdfFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
  });

  try {
    const pdf = await loadingTask.promise;
    const allLines = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const pageLines = groupPdfTextItemsToLines(textContent.items);
        for (const line of pageLines) {
          allLines.push(line);
        }
      } finally {
        page.cleanup();
      }
    }

    return allLines.join('\n');
  } finally {
    // pdf.js v6: destroy() ada di loading task, bukan di PDFDocumentProxy.
    // Memanggil pdf.destroy() melempar TypeError dan menutupi hasil sukses.
    await loadingTask.destroy();
  }
}

/**
 * Parse file PDF MONTOK di browser dan kembalikan hasil parseMontokText.
 */
export async function parseMontokPdfFile(file) {
  const text = await extractTextFromPdfFile(file);
  return {
    text,
    items: parseMontokText(text),
  };
}
