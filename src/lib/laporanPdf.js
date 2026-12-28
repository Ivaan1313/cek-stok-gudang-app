/**
 * Generator PDF 1.4 murni (tanpa dependensi eksternal) untuk Laporan Cek Stok Gudang.
 * - Ukuran kertas: A4 Portrait (595.28 x 841.89 pt) dengan margin aman.
 * - Font bawaan PDF: Helvetica & Helvetica-Bold (WinAnsiEncoding) dengan tabel lebar karakter AFM
 *   agar teks panjang terpotong/terbungkus rapi dengan ellipsis dan tidak pernah meluber keluar kolom.
 * - Halaman baru otomatis, header tabel berulang di halaman baru, serta header & footer nomor halaman.
 * - Murni menghasilkan Uint8Array sehingga bisa diuji langsung di Node maupun dijalankan di Chrome Android.
 */

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 36;
const MARGIN_TOP = 38;
const MARGIN_BOTTOM = 42;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 523.28 pt
const RUNNING_HEADER_H = 22;

// Lebar karakter AFM (dalam 1/1000 em) untuk ASCII 32..126
const HELV_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

const HELV_BOLD_WIDTHS = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

// Palet warna cetak profesional (monokrom tinta gelap + aksen status tenang & tajam)
const COLORS = {
  ink: [0.09, 0.09, 0.11],
  inkSoft: [0.28, 0.29, 0.33],
  muted: [0.45, 0.46, 0.51],
  rule: [0.82, 0.83, 0.86],
  ruleDark: [0.16, 0.17, 0.2],
  headerBg: [0.13, 0.14, 0.17],
  headerText: [1, 1, 1],
  zebraBg: [0.965, 0.968, 0.975],
  cardBg: [0.96, 0.965, 0.972],
  subtotalBg: [0.92, 0.928, 0.942],
  totalBg: [0.16, 0.17, 0.2],
  totalText: [1, 1, 1],
  pas: [0.09, 0.44, 0.23],
  minus: [0.68, 0.12, 0.16],
  lebih: [0.62, 0.4, 0.04],
  campuran: [0.66, 0.29, 0.06],
  white: [1, 1, 1],
};

// Pemetaan karakter Unicode umum ke ASCII/WinAnsi aman
const CHAR_MAP = new Map([
  ['\u2018', "'"],
  ['\u2019', "'"],
  ['\u201C', '"'],
  ['\u201D', '"'],
  ['\u2013', '-'],
  ['\u2014', '-'],
  ['\u2026', '...'],
  ['\u00A0', ' '],
  ['\u00B7', '.'],
  ['\u2022', '-'],
  ['\u00D7', 'x'],
  ['\u00F7', '/'],
]);

function normalizePdfText(raw) {
  if (raw === null || raw === undefined) return '';
  let out = '';
  const str = String(raw).replace(/\r?\n/g, ' ').replace(/\t/g, ' ');
  for (const ch of str) {
    if (CHAR_MAP.has(ch)) {
      out += CHAR_MAP.get(ch);
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code >= 160 && code <= 255) {
      out += ch;
    } else if (code > 255) {
      // Coba pisahkan diakritik latin (mis. é -> e)
      const base = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      if (base && base.charCodeAt(0) >= 32 && base.charCodeAt(0) <= 126) {
        out += base[0];
      } else {
        out += '?';
      }
    }
  }
  return out;
}

function charWidth(code, bold) {
  const table = bold ? HELV_BOLD_WIDTHS : HELV_WIDTHS;
  if (code >= 32 && code <= 126) {
    return table[code - 32];
  }
  return bold ? 580 : 556;
}

function measureTextWidth(text, fontSize, bold = false) {
  const clean = normalizePdfText(text);
  let sum = 0;
  for (let i = 0; i < clean.length; i += 1) {
    sum += charWidth(clean.charCodeAt(i), bold);
  }
  return (sum / 1000) * fontSize;
}

function truncateWithEllipsis(text, maxWidth, fontSize, bold = false) {
  const clean = normalizePdfText(text).trim();
  if (!clean) return '';
  if (measureTextWidth(clean, fontSize, bold) <= maxWidth) {
    return clean;
  }
  const ellipsis = '...';
  const ellW = measureTextWidth(ellipsis, fontSize, bold);
  if (maxWidth <= ellW) {
    return '.';
  }
  let acc = '';
  let w = 0;
  const limit = maxWidth - ellW;
  for (let i = 0; i < clean.length; i += 1) {
    const cw = (charWidth(clean.charCodeAt(i), bold) / 1000) * fontSize;
    if (w + cw > limit) break;
    acc += clean[i];
    w += cw;
  }
  return acc.trimEnd() + ellipsis;
}

function wrapTextLines(text, maxWidth, fontSize, bold = false, maxLines = 2) {
  const clean = normalizePdfText(text).trim().replace(/\s+/g, ' ');
  if (!clean) return [''];
  if (maxLines <= 1 || measureTextWidth(clean, fontSize, bold) <= maxWidth) {
    return [truncateWithEllipsis(clean, maxWidth, fontSize, bold)];
  }

  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;

    if (measureTextWidth(candidate, fontSize, bold) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (lines.length === maxLines - 1) {
      const rest = current ? `${current} ${words.slice(i).join(' ')}` : words.slice(i).join(' ');
      lines.push(truncateWithEllipsis(rest, maxWidth, fontSize, bold));
      return lines;
    }

    if (current) {
      lines.push(current);
      if (measureTextWidth(word, fontSize, bold) <= maxWidth) {
        current = word;
      } else {
        // Kata tunggal sangat panjang: pecah per karakter
        let chunk = '';
        let rem = word;
        while (rem.length > 0) {
          let cut = 0;
          let w = 0;
          while (cut < rem.length) {
            const cw = (charWidth(rem.charCodeAt(cut), bold) / 1000) * fontSize;
            if (w + cw > maxWidth && cut > 0) break;
            w += cw;
            cut += 1;
          }
          chunk = rem.slice(0, cut);
          rem = rem.slice(cut);
          if (rem.length > 0 && lines.length < maxLines - 1) {
            lines.push(chunk);
          } else {
            const tail =
              rem.length > 0 || i + 1 < words.length
                ? `${chunk}${rem}${i + 1 < words.length ? ' ' + words.slice(i + 1).join(' ') : ''}`
                : chunk;
            if (lines.length === maxLines - 1) {
              lines.push(truncateWithEllipsis(tail, maxWidth, fontSize, bold));
              return lines;
            }
            current = chunk;
            break;
          }
        }
      }
    } else {
      // Baris pertama dimulai kata tunggal lebih lebar dari maxWidth
      let cut = 0;
      let w = 0;
      while (cut < word.length) {
        const cw = (charWidth(word.charCodeAt(cut), bold) / 1000) * fontSize;
        if (w + cw > maxWidth && cut > 0) break;
        w += cw;
        cut += 1;
      }
      lines.push(word.slice(0, cut));
      const leftover = word.slice(cut);
      const restWords = words.slice(i + 1);
      const rest = leftover
        ? restWords.length > 0
          ? `${leftover} ${restWords.join(' ')}`
          : leftover
        : restWords.join(' ');
      if (lines.length === maxLines - 1) {
        lines.push(truncateWithEllipsis(rest, maxWidth, fontSize, bold));
        return lines;
      }
      current = leftover;
    }
  }

  if (current) {
    lines.push(truncateWithEllipsis(current, maxWidth, fontSize, bold));
  }
  return lines.slice(0, maxLines);
}

function escapePdfLiteral(text) {
  const clean = normalizePdfText(text);
  let out = '';
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const code = ch.charCodeAt(0);
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += `\\${ch}`;
    } else if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code >= 160 && code <= 255) {
      out += `\\${code.toString(8).padStart(3, '0')}`;
    } else {
      out += '?';
    }
  }
  return out;
}

function n(val) {
  return Number(val).toFixed(2);
}

function rgbFill(c) {
  return `${n(c[0])} ${n(c[1])} ${n(c[2])} rg`;
}

function rgbStroke(c) {
  return `${n(c[0])} ${n(c[1])} ${n(c[2])} RG`;
}

function stringToLatin1Bytes(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    bytes[i] = str.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Composer halaman PDF berbasis koordinat atas-ke-bawah (top = 0..PAGE_H)
 * yang otomatis menerjemahkan ke sistem koordinat bawah-ke-atas PDF.
 */
class PdfDocBuilder {
  constructor({ headerTitle, periodText }) {
    this.headerTitle = headerTitle;
    this.periodText = periodText;
    this.pages = [];
    this.currentOps = null;
    this.cursorY = MARGIN_TOP;
    this.newPage(true);
  }

  get bottomLimit() {
    return PAGE_H - MARGIN_BOTTOM;
  }

  get remainingHeight() {
    return this.bottomLimit - this.cursorY;
  }

  newPage(isFirst = false) {
    this.currentOps = [];
    this.pages.push(this.currentOps);

    if (isFirst) {
      this.cursorY = MARGIN_TOP;
    } else {
      this.cursorY = MARGIN_TOP + RUNNING_HEADER_H;
      // Running header halus untuk halaman 2 dst
      const lineY = MARGIN_TOP + 13;
      this.drawText(this.headerTitle, MARGIN_X, MARGIN_TOP + 8, {
        size: 8.5,
        bold: true,
        color: COLORS.inkSoft,
      });
      this.drawText(this.periodText, MARGIN_X + CONTENT_W, MARGIN_TOP + 8, {
        size: 8.5,
        align: 'right',
        color: COLORS.muted,
      });
      this.drawLine(MARGIN_X, lineY, MARGIN_X + CONTENT_W, lineY, {
        color: COLORS.rule,
        width: 0.6,
      });
    }
  }

  ensureSpace(neededHeight, onNewPage = null) {
    if (this.cursorY + neededHeight > this.bottomLimit) {
      this.newPage(false);
      if (typeof onNewPage === 'function') {
        onNewPage();
      }
      return true;
    }
    return false;
  }

  drawRect(x, topY, w, h, { fill = null, stroke = null, lineWidth = 0.5 } = {}) {
    const pdfY = PAGE_H - topY - h;
    if (fill && stroke) {
      this.currentOps.push(
        `${rgbFill(fill)} ${rgbStroke(stroke)} ${n(lineWidth)} w ${n(x)} ${n(pdfY)} ${n(w)} ${n(h)} re B`
      );
    } else if (fill) {
      this.currentOps.push(
        `${rgbFill(fill)} ${n(x)} ${n(pdfY)} ${n(w)} ${n(h)} re f`
      );
    } else if (stroke) {
      this.currentOps.push(
        `${rgbStroke(stroke)} ${n(lineWidth)} w ${n(x)} ${n(pdfY)} ${n(w)} ${n(h)} re S`
      );
    }
  }

  drawLine(x1, topY1, x2, topY2, { color = COLORS.rule, width = 0.5 } = {}) {
    const y1 = PAGE_H - topY1;
    const y2 = PAGE_H - topY2;
    this.currentOps.push(
      `${rgbStroke(color)} ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`
    );
  }

  drawText(
    text,
    x,
    baselineTopY,
    { size = 9, bold = false, color = COLORS.ink, align = 'left' } = {}
  ) {
    const clean = normalizePdfText(text);
    if (!clean) return;
    const width = measureTextWidth(clean, size, bold);
    let drawX = x;
    if (align === 'right') {
      drawX = x - width;
    } else if (align === 'center') {
      drawX = x - width / 2;
    }
    const pdfY = PAGE_H - baselineTopY;
    const fontKey = bold ? '/F2' : '/F1';
    this.currentOps.push(
      `BT ${fontKey} ${n(size)} Tf ${rgbFill(color)} 1 0 0 1 ${n(drawX)} ${n(pdfY)} Tm (${escapePdfLiteral(clean)}) Tj ET`
    );
  }

  drawSectionTitle(title, subtitle = '') {
    this.ensureSpace(subtitle ? 36 : 26);
    this.cursorY += 4;
    this.drawRect(MARGIN_X, this.cursorY, 3, 13, { fill: COLORS.ruleDark });
    this.drawText(title, MARGIN_X + 9, this.cursorY + 10.5, {
      size: 11,
      bold: true,
      color: COLORS.ink,
    });
    if (subtitle) {
      this.drawText(subtitle, MARGIN_X + CONTENT_W, this.cursorY + 10, {
        size: 8.5,
        align: 'right',
        color: COLORS.muted,
      });
    }
    this.cursorY += 18;
  }

  drawSubTitle(title) {
    this.ensureSpace(22);
    this.drawText(title, MARGIN_X, this.cursorY + 10, {
      size: 9.5,
      bold: true,
      color: COLORS.inkSoft,
    });
    this.cursorY += 15;
  }

  drawEmptyBox(message) {
    const h = 24;
    this.ensureSpace(h + 6);
    this.drawRect(MARGIN_X, this.cursorY, CONTENT_W, h, {
      fill: COLORS.cardBg,
      stroke: COLORS.rule,
      lineWidth: 0.6,
    });
    this.drawText(message, MARGIN_X + 10, this.cursorY + 15, {
      size: 8.5,
      color: COLORS.muted,
    });
    this.cursorY += h + 10;
  }

  drawTableHeader(columns) {
    const headerH = 20;
    this.drawRect(MARGIN_X, this.cursorY, CONTENT_W, headerH, {
      fill: COLORS.headerBg,
    });

    let colX = MARGIN_X;
    for (const col of columns) {
      const pad = 5;
      const textX =
        col.align === 'right'
          ? colX + col.width - pad
          : col.align === 'center'
            ? colX + col.width / 2
            : colX + pad;
      const label = truncateWithEllipsis(col.label, col.width - pad * 2, 8, true);
      this.drawText(label, textX, this.cursorY + 13, {
        size: 8,
        bold: true,
        color: COLORS.headerText,
        align: col.align || 'left',
      });
      colX += col.width;
    }
    this.cursorY += headerH;
  }

  /**
   * Render tabel multi-halaman dengan header otomatis berulang pada halaman baru.
   */
  drawTable({ columns, rows, continuationTitle = '' }) {
    const fontSize = 8.2;
    const lineHeight = 10.5;
    const padX = 5;
    const padY = 4.5;

    // Pastikan header + minimal 1 baris muat sebelum mulai tabel
    this.ensureSpace(44);
    this.drawTableHeader(columns);

    let dataRowIdx = 0;

    for (const row of rows) {
      if (row.kind === 'note') {
        const noteFontSize = 7.8;
        const noteLineHeight = 10;
        const usableW = Math.max(20, CONTENT_W - padX * 2);
        const lines = wrapTextLines(
          row.text ?? '',
          usableW,
          noteFontSize,
          false,
          3
        );
        const rowH = Math.max(17, lines.length * noteLineHeight + padY * 2 - 2);

        this.ensureSpace(rowH, () => {
          if (continuationTitle) {
            this.drawText(
              `${continuationTitle} (lanjutan)`,
              MARGIN_X,
              this.cursorY + 9,
              {
                size: 8.5,
                bold: true,
                color: COLORS.muted,
              }
            );
            this.cursorY += 13;
          }
          this.drawTableHeader(columns);
        });

        this.drawRect(MARGIN_X, this.cursorY, CONTENT_W, rowH, {
          fill: COLORS.cardBg,
        });
        this.drawLine(
          MARGIN_X,
          this.cursorY + rowH,
          MARGIN_X + CONTENT_W,
          this.cursorY + rowH,
          { color: COLORS.ruleDark, width: 0.5 }
        );
        this.drawLine(MARGIN_X, this.cursorY, MARGIN_X, this.cursorY + rowH, {
          color: COLORS.rule,
          width: 0.4,
        });
        this.drawLine(
          MARGIN_X + CONTENT_W,
          this.cursorY,
          MARGIN_X + CONTENT_W,
          this.cursorY + rowH,
          { color: COLORS.rule, width: 0.4 }
        );

        const blockH = lines.length * noteLineHeight;
        const startBaseline =
          this.cursorY + (rowH - blockH) / 2 + noteFontSize * 0.85;

        for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
          this.drawText(
            lines[lineIdx],
            MARGIN_X + padX,
            startBaseline + lineIdx * noteLineHeight,
            {
              size: noteFontSize,
              bold: false,
              color: COLORS.inkSoft,
              align: 'left',
            }
          );
        }

        this.cursorY += rowH;
        continue;
      }

      const isTotal = row.kind === 'total';
      const isSubtotal = row.kind === 'subtotal';
      const rowBold = Boolean(row.bold || isTotal || isSubtotal);

      // Hitung baris teks terbungkus untuk tiap sel
      const preparedCells = columns.map((col, idx) => {
        const rawCell = row.cells[idx];
        const cellObj =
          rawCell && typeof rawCell === 'object'
            ? rawCell
            : { text: rawCell };
        const cellBold =
          cellObj.bold !== undefined ? Boolean(cellObj.bold) : rowBold;
        const maxLines = col.maxLines || 1;
        const usableW = Math.max(8, col.width - padX * 2);
        const lines = wrapTextLines(
          cellObj.text ?? '',
          usableW,
          fontSize,
          cellBold,
          maxLines
        );
        return {
          lines,
          bold: cellBold,
          color:
            cellObj.color ||
            (isTotal ? COLORS.totalText : COLORS.ink),
          align: cellObj.align || col.align || 'left',
        };
      });

      const maxLineCount = Math.max(
        1,
        ...preparedCells.map((c) => c.lines.length)
      );
      const rowH = Math.max(18, maxLineCount * lineHeight + padY * 2 - 1.5);

      this.ensureSpace(rowH, () => {
        if (continuationTitle) {
          this.drawText(
            `${continuationTitle} (lanjutan)`,
            MARGIN_X,
            this.cursorY + 9,
            {
              size: 8.5,
              bold: true,
              color: COLORS.muted,
            }
          );
          this.cursorY += 13;
        }
        this.drawTableHeader(columns);
      });

      let fill = null;
      if (isTotal) {
        fill = COLORS.totalBg;
      } else if (isSubtotal) {
        fill = COLORS.subtotalBg;
      } else if (dataRowIdx % 2 === 1) {
        fill = COLORS.zebraBg;
      }

      if (fill) {
        this.drawRect(MARGIN_X, this.cursorY, CONTENT_W, rowH, { fill });
      }

      // Garis tepi bawah & kiri/kanan tabel
      this.drawLine(
        MARGIN_X,
        this.cursorY + rowH,
        MARGIN_X + CONTENT_W,
        this.cursorY + rowH,
        {
          color: isSubtotal || isTotal ? COLORS.ruleDark : COLORS.rule,
          width: isSubtotal || isTotal ? 0.6 : 0.4,
        }
      );
      this.drawLine(MARGIN_X, this.cursorY, MARGIN_X, this.cursorY + rowH, {
        color: COLORS.rule,
        width: 0.4,
      });
      this.drawLine(
        MARGIN_X + CONTENT_W,
        this.cursorY,
        MARGIN_X + CONTENT_W,
        this.cursorY + rowH,
        {
          color: COLORS.rule,
          width: 0.4,
        }
      );

      let colX = MARGIN_X;
      for (let i = 0; i < columns.length; i += 1) {
        const col = columns[i];
        const cell = preparedCells[i];
        const textX =
          cell.align === 'right'
            ? colX + col.width - padX
            : cell.align === 'center'
              ? colX + col.width / 2
              : colX + padX;

        const blockH = cell.lines.length * lineHeight;
        const startBaseline =
          this.cursorY + (rowH - blockH) / 2 + fontSize * 0.85;

        for (let lineIdx = 0; lineIdx < cell.lines.length; lineIdx += 1) {
          this.drawText(
            cell.lines[lineIdx],
            textX,
            startBaseline + lineIdx * lineHeight,
            {
              size: fontSize,
              bold: cell.bold,
              color: cell.color,
              align: cell.align,
            }
          );
        }

        colX += col.width;
      }

      if (!isSubtotal && !isTotal) {
        dataRowIdx += 1;
      }
      this.cursorY += rowH;
    }

    this.cursorY += 10;
  }

  /**
   * Tambahkan footer halaman ("Halaman X dari Y") pada semua halaman
   * lalu susun binary PDF 1.4 lengkap beserta tabel xref.
   */
  toUint8Array({ title = 'Laporan Cek Stok Gudang', createdDateStr = '' } = {}) {
    const totalPages = this.pages.length;

    // Tambahkan footer ke setiap halaman
    const footerLineY = PAGE_H - MARGIN_BOTTOM + 12;
    const footerTextY = PAGE_H - MARGIN_BOTTOM + 24;

    for (let i = 0; i < totalPages; i += 1) {
      this.currentOps = this.pages[i];
      this.drawLine(
        MARGIN_X,
        footerLineY,
        MARGIN_X + CONTENT_W,
        footerLineY,
        { color: COLORS.rule, width: 0.5 }
      );
      this.drawText('Cek Stok Gudang', MARGIN_X, footerTextY, {
        size: 8,
        color: COLORS.muted,
      });
      this.drawText(
        `Halaman ${i + 1} dari ${totalPages}`,
        MARGIN_X + CONTENT_W,
        footerTextY,
        {
          size: 8,
          bold: true,
          color: COLORS.inkSoft,
          align: 'right',
        }
      );
    }

    // Susun objek PDF 1.4:
    // 1: Catalog
    // 2: Pages
    // 3: Font Helvetica (/F1)
    // 4: Font Helvetica-Bold (/F2)
    // 5: Info
    // 6..(6 + 2*N - 1): pasangan Page & Content stream
    const objects = [];
    const pageObjNums = [];

    for (let i = 0; i < totalPages; i += 1) {
      pageObjNums.push(6 + i * 2);
    }

    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objects.push(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
    );
    objects.push(
      '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
    );
    objects.push(
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
    );

    const safeDate = String(createdDateStr || '').replace(/[^0-9]/g, '').slice(0, 8);
    const creationDatePdf = safeDate.length === 8 ? `D:${safeDate}000000Z` : '';
    const infoParts = [
      `/Title (${escapePdfLiteral(title)})`,
      `/Creator (Cek Stok Gudang)`,
      `/Producer (Cek Stok Gudang PDF Engine)`,
    ];
    if (creationDatePdf) {
      infoParts.push(`/CreationDate (${creationDatePdf})`);
    }
    objects.push(`5 0 obj\n<< ${infoParts.join(' ')} >>\nendobj\n`);

    for (let i = 0; i < totalPages; i += 1) {
      const pageObjNum = 6 + i * 2;
      const contentObjNum = pageObjNum + 1;
      const streamBody = this.pages[i].join('\n') + '\n';
      const streamLength = streamBody.length;

      objects.push(
        `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(PAGE_W)} ${n(PAGE_H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
      );
      objects.push(
        `${contentObjNum} 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamBody}endstream\nendobj\n`
      );
    }

    // Header biner standar PDF 1.4
    const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const parts = [stringToLatin1Bytes(header)];
    const offsets = [0]; // objek 0 (free)
    let cursorOffset = parts[0].length;

    for (const objStr of objects) {
      offsets.push(cursorOffset);
      const objBytes = stringToLatin1Bytes(objStr);
      parts.push(objBytes);
      cursorOffset += objBytes.length;
    }

    const xrefOffset = cursorOffset;
    const xrefLines = [
      'xref',
      `0 ${offsets.length}`,
      '0000000000 65535 f ',
    ];
    for (let i = 1; i < offsets.length; i += 1) {
      xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
    }
    const trailer =
      `${xrefLines.join('\n')}\n` +
      `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 5 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`;

    const trailerBytes = stringToLatin1Bytes(trailer);
    parts.push(trailerBytes);

    const totalLen = parts.reduce((acc, buf) => acc + buf.length, 0);
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const buf of parts) {
      out.set(buf, pos);
      pos += buf.length;
    }

    return out;
  }
}

function getStatusColor(statusType) {
  if (statusType === 'minus') return COLORS.minus;
  if (statusType === 'lebih') return COLORS.lebih;
  if (statusType === 'selisih') return COLORS.campuran;
  return COLORS.pas;
}

/**
 * Bangun file PDF (Uint8Array) lengkap dari model hasil buildLaporanModel().
 */
export function buildLaporanPdfBytes(model) {
  const {
    meta,
    summary,
    selisihRows,
    turunPerPengirim,
    turunPerLs,
    turunTotal,
    tertinggalRows,
  } = model;

  const grupSuffix =
    meta.grupFilter && meta.grupFilter !== 'ALL'
      ? ` | Grup: ${meta.grupFilterLabel || meta.grupFilter}`
      : '';
  const periodText = `Periode: ${meta.startDateLabel} s.d. ${meta.endDateLabel}${grupSuffix}`;
  const doc = new PdfDocBuilder({
    headerTitle: meta.title,
    periodText,
  });

  // === KOP LAPORAN ===
  doc.drawRect(MARGIN_X, doc.cursorY, CONTENT_W, 3, { fill: COLORS.ruleDark });
  doc.cursorY += 16;

  doc.drawText(meta.title, MARGIN_X, doc.cursorY + 6, {
    size: 16,
    bold: true,
    color: COLORS.ink,
  });
  doc.drawText(`Dibuat: ${meta.generatedDateLabel}`, MARGIN_X + CONTENT_W, doc.cursorY + 4, {
    size: 8.5,
    color: COLORS.muted,
    align: 'right',
  });
  doc.cursorY += 19;

  doc.drawText(
    `Rentang Tanggal: ${meta.startDateLabel} s.d. ${meta.endDateLabel}${grupSuffix}`,
    MARGIN_X,
    doc.cursorY,
    {
      size: 9.5,
      bold: true,
      color: COLORS.inkSoft,
    }
  );
  doc.cursorY += 8;

  doc.drawLine(MARGIN_X, doc.cursorY, MARGIN_X + CONTENT_W, doc.cursorY, {
    color: COLORS.rule,
    width: 0.7,
  });
  doc.cursorY += 12;

  // === RINGKASAN EKSEKUTIF ===
  const kpiCards = [
    { label: 'Total Cek', value: String(summary.totalCek), color: COLORS.ink },
    { label: 'Pas', value: String(summary.pasCount), color: COLORS.pas },
    { label: 'Minus', value: String(summary.minusCount), color: COLORS.minus },
    { label: 'Lebih', value: String(summary.lebihCount), color: COLORS.lebih },
  ];
  if (summary.campuranCount > 0) {
    kpiCards.push({
      label: 'Campuran',
      value: String(summary.campuranCount),
      color: COLORS.campuran,
    });
  }

  const gap = 8;
  const cardW = (CONTENT_W - gap * (kpiCards.length - 1)) / kpiCards.length;
  const cardH = 42;

  for (let i = 0; i < kpiCards.length; i += 1) {
    const card = kpiCards[i];
    const x = MARGIN_X + i * (cardW + gap);
    doc.drawRect(x, doc.cursorY, cardW, cardH, {
      fill: COLORS.cardBg,
      stroke: COLORS.rule,
      lineWidth: 0.6,
    });
    doc.drawText(card.label, x + 9, doc.cursorY + 13, {
      size: 8,
      bold: true,
      color: COLORS.muted,
    });
    doc.drawText(card.value, x + 9, doc.cursorY + 32, {
      size: 16,
      bold: true,
      color: card.color,
    });
  }
  doc.cursorY += cardH + 8;

  // Baris ringkasan sekunder (Turun Barang & Item Tertinggal)
  const metaBarH = 22;
  doc.drawRect(MARGIN_X, doc.cursorY, CONTENT_W, metaBarH, {
    fill: COLORS.white,
    stroke: COLORS.rule,
    lineWidth: 0.6,
  });
  const turunSummaryText =
    turunTotal.rowCount > 0
      ? `Turun Barang: ${turunTotal.lsCount} LS (${turunTotal.rowCount} baris) | Total ${turunTotal.totalPkg} PKG / ${turunTotal.totalFrc} FRC`
      : 'Turun Barang: Tidak ada catatan';
  doc.drawText(turunSummaryText, MARGIN_X + 9, doc.cursorY + 14, {
    size: 8.3,
    bold: true,
    color: COLORS.inkSoft,
  });
  doc.drawText(
    `Tertinggal (>${meta.batasTertinggal} hr): ${summary.tertinggalCount} item`,
    MARGIN_X + CONTENT_W - 9,
    doc.cursorY + 14,
    {
      size: 8.3,
      bold: true,
      color: summary.tertinggalCount > 0 ? COLORS.campuran : COLORS.pas,
      align: 'right',
    }
  );
  doc.cursorY += metaBarH + 14;

  // === BAGIAN 1: DAFTAR SELISIH STOK ===
  doc.drawSectionTitle(
    '1. Daftar Selisih Stok',
    `${selisihRows.length} baris selisih dari ${summary.totalCek} cek`
  );

  if (selisihRows.length === 0) {
    doc.drawEmptyBox(
      summary.totalCek === 0
        ? 'Belum ada catatan cek stok pada rentang tanggal ini.'
        : 'Tidak ada selisih stok pada rentang tanggal ini (semua cek pas).'
    );
  } else {
    const selisihColumns = [
      { label: 'Tanggal', width: 64, align: 'left', maxLines: 1 },
      { label: 'Kode', width: 62, align: 'left', maxLines: 1 },
      { label: 'Nama Item', width: 179.28, align: 'left', maxLines: 2 },
      { label: 'Komp (P/F)', width: 62, align: 'right', maxLines: 1 },
      { label: 'Fisik (P/F)', width: 62, align: 'right', maxLines: 1 },
      { label: 'Selisih', width: 94, align: 'right', maxLines: 1 },
    ];

    const tableRows = selisihRows.map((row) => ({
      cells: [
        row.dateLabel,
        row.code || '-',
        row.name,
        `${row.sysPkg}/${row.sysFrc}`,
        `${row.physPkg}/${row.physFrc}`,
        {
          text: row.statusLabel,
          bold: true,
          color: getStatusColor(row.statusType),
        },
      ],
    }));

    doc.drawTable({
      columns: selisihColumns,
      rows: tableRows,
      continuationTitle: '1. Daftar Selisih Stok',
    });
  }

  // === BAGIAN 2: TURUN BARANG ===
  doc.drawSectionTitle(
    '2. Turun Barang',
    turunTotal.rowCount > 0
      ? `${turunTotal.lsCount} LS | ${turunTotal.totalPkg} PKG / ${turunTotal.totalFrc} FRC`
      : 'Tidak ada data'
  );

  if (turunPerLs.length === 0) {
    doc.drawEmptyBox('Tidak ada catatan turun barang pada rentang tanggal ini.');
  } else {
    // 2a. Ringkasan per pengirim
    doc.drawSubTitle('Ringkasan per Pengirim');
    const pengirimColumns = [
      { label: 'Pengirim', width: 251.28, align: 'left', maxLines: 2 },
      { label: 'Jumlah LS', width: 68, align: 'right', maxLines: 1 },
      { label: 'Baris', width: 60, align: 'right', maxLines: 1 },
      { label: 'Total PKG', width: 72, align: 'right', maxLines: 1 },
      { label: 'Total FRC', width: 72, align: 'right', maxLines: 1 },
    ];

    const pengirimRows = turunPerPengirim.map((s) => ({
      cells: [
        s.senderLabel,
        String(s.lsCount),
        String(s.rowCount),
        String(s.totalPkg),
        String(s.totalFrc),
      ],
    }));

    pengirimRows.push({
      kind: 'total',
      cells: [
        'Total Keseluruhan',
        String(turunTotal.lsCount),
        String(turunTotal.rowCount),
        String(turunTotal.totalPkg),
        String(turunTotal.totalFrc),
      ],
    });

    doc.drawTable({
      columns: pengirimColumns,
      rows: pengirimRows,
      continuationTitle: '2. Turun Barang - Ringkasan per Pengirim',
    });

    // 2b. Rincian per LS dengan subtotal per LS & total keseluruhan
    doc.drawSubTitle('Rincian per LS');
    const lsColumns = [
      { label: 'Tanggal', width: 62, align: 'left', maxLines: 1 },
      { label: 'Nomor LS', width: 82, align: 'left', maxLines: 2 },
      { label: 'Pengirim', width: 96, align: 'left', maxLines: 2 },
      { label: 'Nama Item', width: 179.28, align: 'left', maxLines: 2 },
      { label: 'PKG', width: 52, align: 'right', maxLines: 1 },
      { label: 'FRC', width: 52, align: 'right', maxLines: 1 },
    ];

    const lsRows = [];
    for (const group of turunPerLs) {
      for (const note of group.notes) {
        lsRows.push({
          cells: [
            group.dateLabel,
            group.lsLabel,
            group.senderLabel,
            note.itemName,
            String(note.qtyPkg),
            String(note.qtyFrc),
          ],
        });
      }
      lsRows.push({
        kind: 'subtotal',
        cells: [
          '',
          `Subtotal ${group.lsLabel}`,
          group.senderLabel,
          `${group.itemCount} item`,
          String(group.totalPkg),
          String(group.totalFrc),
        ],
      });
      if (group.catatan) {
        lsRows.push({
          kind: 'note',
          text: `Catatan (${group.lsLabel}): ${group.catatan}`,
        });
      }
    }

    lsRows.push({
      kind: 'total',
      cells: [
        '',
        'Total Keseluruhan',
        `${turunTotal.lsCount} LS`,
        `${turunTotal.rowCount} item`,
        String(turunTotal.totalPkg),
        String(turunTotal.totalFrc),
      ],
    });

    doc.drawTable({
      columns: lsColumns,
      rows: lsRows,
      continuationTitle: '2. Turun Barang - Rincian per LS',
    });
  }

  // === BAGIAN 3: ITEM BELUM DICEK / TERTINGGAL ===
  doc.drawSectionTitle(
    `3. Item Belum Dicek / Tertinggal (>${meta.batasTertinggal} Hari)`,
    `${tertinggalRows.length} item dari ${meta.scopeCount} cakupan cek`
  );

  if (tertinggalRows.length === 0) {
    doc.drawEmptyBox(
      'Tidak ada item tertinggal atau belum pernah dicek sampai akhir rentang ini.'
    );
  } else {
    const tertinggalColumns = [
      { label: 'Kode', width: 76, align: 'left', maxLines: 1 },
      { label: 'Nama Item', width: 263.28, align: 'left', maxLines: 2 },
      { label: 'Grup', width: 54, align: 'center', maxLines: 1 },
      { label: 'Cek Terakhir', width: 130, align: 'right', maxLines: 1 },
    ];

    const tertinggalTableRows = tertinggalRows.map((item) => ({
      cells: [
        item.code || '-',
        item.name,
        item.grup || '-',
        item.lastCheckDate === null
          ? { text: item.lastCheckLabel, bold: true, color: COLORS.minus }
          : `${item.lastCheckLabel} (${item.daysSince} hr)`,
      ],
    }));

    doc.drawTable({
      columns: tertinggalColumns,
      rows: tertinggalTableRows,
      continuationTitle: '3. Item Belum Dicek / Tertinggal',
    });
  }

  return doc.toUint8Array({
    title: meta.title,
    createdDateStr: meta.generatedDate,
  });
}
