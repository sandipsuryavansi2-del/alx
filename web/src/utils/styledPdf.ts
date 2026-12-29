import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { triggerDownload } from './audioWav';

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.92, 0.28, 0.6];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

// Sanitize text for Helvetica/Courier WinAnsi encoding (replaces non-WinAnsi glyphs cleanly)
function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!word) continue;
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export interface StyledPdfOptions {
  title: string;
  subtitle: string;
  content: string;
  primaryHex: string;
  accentHex: string;
  filename: string;
}

export async function generateStyledPdf(opts: StyledPdfOptions): Promise<void> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);

  const [pr, pg, pb] = hexToRgb01(opts.primaryHex);
  const [ar, ag, ab] = hexToRgb01(opts.accentHex);

  const pageWidth = 595;
  const pageHeight = 842;
  const marginX = 48;
  const maxWidth = pageWidth - marginX * 2;

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 44;

  // Styled Top Header Card
  page.drawRectangle({
    x: 0,
    y: pageHeight - 92,
    width: pageWidth,
    height: 92,
    color: rgb(0.06, 0.06, 0.11),
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - 95,
    width: pageWidth,
    height: 3,
    color: rgb(pr, pg, pb),
  });
  page.drawText(sanitizeWinAnsi(opts.title).slice(0, 62), {
    x: marginX,
    y: pageHeight - 46,
    size: 17,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizeWinAnsi(opts.subtitle).slice(0, 88), {
    x: marginX,
    y: pageHeight - 70,
    size: 10,
    font: fontRegular,
    color: rgb(0.75, 0.8, 0.9),
  });

  y = pageHeight - 124;

  const ensureSpace = (needed: number) => {
    if (y - needed < 56) {
      page = doc.addPage([pageWidth, pageHeight]);
      // Subtle top accent line on subsequent pages
      page.drawRectangle({
        x: 0,
        y: pageHeight - 4,
        width: pageWidth,
        height: 4,
        color: rgb(ar, ag, ab),
      });
      y = pageHeight - 54;
    }
  };

  const segments = opts.content.split(/(```[\s\S]*?```)/g);

  for (const seg of segments) {
    if (seg.startsWith('```') && seg.endsWith('```')) {
      const rawLines = seg.slice(3, -3).split('\n');
      const lang = rawLines[0]?.trim() || 'code';
      const codeLines = (lang ? rawLines.slice(1) : rawLines)
        .flatMap((l) => wrapText(sanitizeWinAnsi(l), 74));

      const blockHeight = Math.min(540, codeLines.length * 13 + 28);
      ensureSpace(blockHeight + 12);

      page.drawRectangle({
        x: marginX,
        y: y - blockHeight + 12,
        width: maxWidth,
        height: blockHeight,
        color: rgb(0.09, 0.1, 0.16),
        borderColor: rgb(ar, ag, ab),
        borderWidth: 0.8,
      });

      page.drawText(sanitizeWinAnsi(lang.toUpperCase()), {
        x: marginX + 12,
        y: y - 4,
        size: 8.5,
        font: fontBold,
        color: rgb(ar, ag, ab),
      });
      y -= 18;

      for (const cl of codeLines) {
        if (y < 64) {
          ensureSpace(32);
        }
        page.drawText(cl, {
          x: marginX + 12,
          y,
          size: 9.2,
          font: fontMono,
          color: rgb(0.9, 0.94, 1),
        });
        y -= 13;
      }
      y -= 14;
      continue;
    }

    const lines = seg.split('\n');
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        y -= 8;
        continue;
      }

      if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
        const cleanHeading = sanitizeWinAnsi(trimmed.replace(/^#{1,3}\s+/, '').replace(/\*\*/g, ''));
        const isH1 = trimmed.startsWith('# ');
        const fontSize = isH1 ? 14 : 12;
        const wrapped = wrapText(cleanHeading, 68);
        ensureSpace(wrapped.length * 18 + 10);
        y -= 4;
        for (const wl of wrapped) {
          page.drawText(wl, {
            x: marginX,
            y,
            size: fontSize,
            font: fontBold,
            color: rgb(pr, pg, pb),
          });
          y -= 18;
        }
        y -= 2;
      } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        const cleanBullet = sanitizeWinAnsi(trimmed.slice(2).replace(/\*\*/g, ''));
        const wrapped = wrapText(cleanBullet, 74);
        ensureSpace(wrapped.length * 15 + 4);
        wrapped.forEach((wl, idx) => {
          if (idx === 0) {
            page.drawCircle({
              x: marginX + 6,
              y: y + 3.5,
              size: 2.2,
              color: rgb(pr, pg, pb),
            });
          }
          page.drawText(wl, {
            x: marginX + 16,
            y,
            size: 10.5,
            font: fontRegular,
            color: rgb(0.14, 0.16, 0.22),
          });
          y -= 15;
        });
      } else {
        const cleanPara = sanitizeWinAnsi(trimmed.replace(/\*\*/g, '').replace(/`/g, ''));
        const wrapped = wrapText(cleanPara, 80);
        for (const wl of wrapped) {
          ensureSpace(16);
          page.drawText(wl, {
            x: marginX,
            y,
            size: 10.5,
            font: fontRegular,
            color: rgb(0.14, 0.16, 0.22),
          });
          y -= 15;
        }
      }
    }
  }

  // Add subtle footer with page numbering across all pages
  const allPages = doc.getPages();
  allPages.forEach((pgItem, idx) => {
    pgItem.drawLine({
      start: { x: marginX, y: 36 },
      end: { x: pageWidth - marginX, y: 36 },
      thickness: 0.5,
      color: rgb(0.84, 0.86, 0.9),
    });
    pgItem.drawText(
      `Generated by ${sanitizeWinAnsi(opts.title)}  |  Page ${idx + 1} of ${allPages.length}`,
      {
        x: marginX,
        y: 22,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.45, 0.5, 0.58),
      }
    );
  });

  const bytes = await doc.save();
  triggerDownload(
    new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    opts.filename.endsWith('.pdf') ? opts.filename : `${opts.filename}.pdf`
  );
}
