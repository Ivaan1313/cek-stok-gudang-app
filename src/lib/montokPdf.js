import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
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

  let pdf = null;
  try {
    pdf = await loadingTask.promise;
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
    if (pdf) {
      await pdf.destroy();
    }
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
