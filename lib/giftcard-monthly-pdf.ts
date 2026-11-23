import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage } from 'pdf-lib';
import type { StoreSettings } from '@prisma/client';
import type { GiftCardMonthlySummary } from '@/lib/giftcard-monthly';

const PAGE_WIDTH = 595.28; // A4 portrait
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 38;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 519.28 pt
const BOTTOM_SAFE_Y = 58;

function safePdfText(input: unknown): string {
  return String(input ?? '')
    .replace(/\u2212/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014]/g, '');
}

function fmtNok(value: number | null | undefined): string {
  const num = Number(value || 0);
  const formatted = num.toLocaleString('nb-NO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safePdfText(formatted);
}

function truncateToWidth(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const clean = safePdfText(text);
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

function drawRightText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color = rgb(0.1, 0.12, 0.16)
) {
  const clean = safePdfText(text);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: rightX - w, y, size, font, color });
}

interface ColSpec {
  label: string;
  width: number;
  align: 'left' | 'right';
}

const TABLE_COLS: ColSpec[] = [
  { label: 'Dato', width: 56, align: 'left' },
  { label: 'Kl.', width: 40, align: 'left' },
  { label: 'Gavekortkode', width: 78, align: 'left' },
  { label: 'Kunde / Opplevelse', width: 147, align: 'left' },
  { label: 'MVA', width: 28, align: 'right' },
  { label: 'Grunnlag', width: 58, align: 'right' },
  { label: 'Utg. MVA', width: 52, align: 'right' },
  { label: 'Beløp', width: 60, align: 'right' },
];
// Total = 56 + 40 + 78 + 147 + 28 + 58 + 52 + 60 = 519 pt

/**
 * Generates an accounting-grade A4 PDF document for a monthly gift card redemption report (`GK-xxx`).
 */
export async function generateGiftCardMonthlyPdfBuffer(
  monthData: GiftCardMonthlySummary,
  storeSettings?: Pick<StoreSettings, 'vatThresholdPassedDate'> | null
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const codeLabel = monthData.reportCode || `MND-${monthData.month}`;
  doc.setTitle(safePdfText(`Gavekort Innløsningsrapport ${codeLabel} (${monthData.month}) - Krs VR Arena AS`));
  doc.setAuthor('Krs VR Arena AS');
  doc.setSubject(safePdfText(`Månedlig innløsningsbilag gavekort ${monthData.month}`));
  doc.setCreator('Krs VR Arena Regnskap');

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);
  const fontMonoBold = await doc.embedFont(StandardFonts.CourierBold);

  const darkText = rgb(0.08, 0.1, 0.14);
  const mutedText = rgb(0.38, 0.42, 0.48);
  const borderLight = rgb(0.84, 0.86, 0.89);
  const borderDark = rgb(0.15, 0.18, 0.24);
  const bgSoft = rgb(0.96, 0.97, 0.98);
  const bgSupport = rgb(0.95, 0.96, 0.98);

  const thresholdDate = storeSettings?.vatThresholdPassedDate?.trim() || '';
  const hasVatActivity =
    Math.abs(monthData.outgoingVat || 0) > 0 ||
    Math.abs(monthData.revenue12VatBasis || 0) > 0 ||
    Boolean(thresholdDate && monthData.periodEndDate >= thresholdDate);

  const orgNrText = `Org.nr 936 318 878${hasVatActivity ? ' MVA' : ''}`;

  const generatedStamp = safePdfText(
    new Intl.DateTimeFormat('nb-NO', {
      timeZone: 'Europe/Oslo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date())
  );

  const pages: PDFPage[] = [];
  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pages.push(page);
  let y = PAGE_HEIGHT - 40;

  // --- HEADER ---
  page.drawText(safePdfText(`GAVEKORT INNLØSNINGSRAPPORT ${codeLabel}`), {
    x: MARGIN_X,
    y,
    size: 16,
    font: fontBold,
    color: darkText,
  });

  drawRightText(page, 'Krs VR Arena AS', PAGE_WIDTH - MARGIN_X, y + 2, fontBold, 11, darkText);
  y -= 14;

  page.drawText(safePdfText(`Månedlig oppgjør for innløste betalte gavekort (${monthData.month})`), {
    x: MARGIN_X,
    y,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  drawRightText(
    page,
    `${orgNrText} - Industrigata 12, 4632 Kristiansand`,
    PAGE_WIDTH - MARGIN_X,
    y,
    fontRegular,
    8,
    mutedText
  );
  y -= 10;

  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1.5,
    color: borderDark,
  });
  y -= 14;

  // --- METADATA BOX ---
  const metaHeight = 46;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - metaHeight,
    width: CONTENT_WIDTH,
    height: metaHeight,
    color: bgSoft,
    borderColor: borderLight,
    borderWidth: 0.75,
  });

  const metaCellW = CONTENT_WIDTH / 4;
  const drawMetaCell = (idx: number, label: string, val: string, sub?: string) => {
    const cx = MARGIN_X + idx * metaCellW + 10;
    page.drawText(safePdfText(label.toUpperCase()), {
      x: cx,
      y: y - 13,
      size: 7,
      font: fontBold,
      color: mutedText,
    });
    page.drawText(safePdfText(val), {
      x: cx,
      y: y - 26,
      size: 10.5,
      font: fontBold,
      color: darkText,
    });
    if (sub) {
      page.drawText(safePdfText(sub), {
        x: cx,
        y: y - 38,
        size: 7.2,
        font: fontRegular,
        color: mutedText,
      });
    }
  };

  drawMetaCell(0, 'Rapportnr.', codeLabel, `Periode: ${monthData.month} (Oslo)`);
  drawMetaCell(1, 'Bilagsdato', monthData.periodEndDate, 'Siste dag i måneden');
  drawMetaCell(
    2,
    'Betalte innløsninger',
    `${monthData.paidRedemptionCount} stk`,
    `Goodwill (utelatt): ${monthData.goodwillRedemptionCount} stk`
  );
  drawMetaCell(
    3,
    'Innløst sum inkl. MVA',
    `${fmtNok(monthData.paidTotalAmount)} kr`,
    `Utg. MVA: ${fmtNok(monthData.outgoingVat)} kr`
  );

  y -= metaHeight + 12;

  // --- VAT & BOOKKEEPING SUMMARY BOX ---
  const vatBoxHeight = 68;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - vatBoxHeight,
    width: CONTENT_WIDTH,
    height: vatBoxHeight,
    color: rgb(1, 1, 1),
    borderColor: borderLight,
    borderWidth: 0.75,
  });

  page.drawText(safePdfText('INNTEKTS- OG MVA-SPESIFIKASJON FOR INNLØSTE BETALTE GAVEKORT'), {
    x: MARGIN_X + 10,
    y: y - 13,
    size: 7.5,
    font: fontBold,
    color: mutedText,
  });

  const vatColW = CONTENT_WIDTH / 3;
  const drawSummaryLine = (colIdx: number, rowOffset: number, label: string, value: string) => {
    const lx = MARGIN_X + colIdx * vatColW + 10;
    const ly = y - 28 - rowOffset * 14;
    page.drawText(safePdfText(label), {
      x: lx,
      y: ly,
      size: 8.2,
      font: fontRegular,
      color: mutedText,
    });
    drawRightText(page, value, lx + vatColW - 22, ly, fontMonoBold, 8.5, darkText);
  };

  drawSummaryLine(0, 0, 'Innløst 0 % MVA:', `${fmtNok(monthData.revenue0VatBasis)} kr`);
  drawSummaryLine(0, 1, 'Solgt (0 % MVA i mnd):', `${fmtNok(monthData.soldPaidAmount)} kr`);
  drawSummaryLine(1, 0, 'MVA-pliktig gr.l. (12 %):', `${fmtNok(monthData.revenue12VatBasis)} kr`);
  drawSummaryLine(1, 1, 'Utgående MVA (12 %):', `${fmtNok(monthData.outgoingVat)} kr`);
  drawSummaryLine(2, 0, 'Sum betalte innløsninger:', `${fmtNok(monthData.paidTotalAmount)} kr`);
  drawSummaryLine(2, 1, 'Goodwill (ikke inntekt):', `${fmtNok(monthData.goodwillTotalAmount)} kr`);

  page.drawText(
    safePdfText(
      'Fiken-kontering (Fri postering): Debet 2900/2970 Gavekortgjeld (sum inkl. MVA) -> Kredit 3050 Salgsinntekt tjenester (12 % MVA)'
    ),
    {
      x: MARGIN_X + 10,
      y: y - 59,
      size: 7.3,
      font: fontBold,
      color: darkText,
    }
  );

  y -= vatBoxHeight + 14;

  // --- TABLE HEADER ---
  const paidRedemptions = monthData.redemptions.filter((r) => r.isPaidGiftCard);
  page.drawText(safePdfText(`SPESIFIKASJON AV BETALTE INNLØSNINGER (${paidRedemptions.length} stk)`), {
    x: MARGIN_X,
    y,
    size: 8,
    font: fontBold,
    color: darkText,
  });
  y -= 8;

  const drawTableHeader = (targetPage: PDFPage, topY: number): number => {
    const h = 18;
    targetPage.drawRectangle({
      x: MARGIN_X,
      y: topY - h,
      width: CONTENT_WIDTH,
      height: h,
      color: bgSoft,
      borderColor: borderDark,
      borderWidth: 0.75,
    });
    let cx = MARGIN_X;
    for (const col of TABLE_COLS) {
      if (col.align === 'right') {
        drawRightText(
          targetPage,
          col.label,
          cx + col.width - 4,
          topY - 12,
          fontBold,
          7.3,
          darkText
        );
      } else {
        targetPage.drawText(safePdfText(col.label), {
          x: cx + 4,
          y: topY - 12,
          size: 7.3,
          font: fontBold,
          color: darkText,
        });
      }
      cx += col.width;
    }
    return topY - h;
  };

  y = drawTableHeader(page, y);

  const rowHeight = 19;
  for (let i = 0; i < paidRedemptions.length; i++) {
    const r = paidRedemptions[i];
    if (y - rowHeight < BOTTOM_SAFE_Y + 28) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      pages.push(page);
      y = PAGE_HEIGHT - 42;
      page.drawText(
        safePdfText(`GAVEKORT INNLØSNINGSRAPPORT ${codeLabel} (${monthData.month}) - Fortsettelse`),
        {
          x: MARGIN_X,
          y,
          size: 9.5,
          font: fontBold,
          color: darkText,
        }
      );
      y -= 12;
      y = drawTableHeader(page, y);
    }

    if (i % 2 === 1) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowHeight + 4,
        width: CONTENT_WIDTH,
        height: rowHeight,
        color: rgb(0.985, 0.985, 0.99),
      });
    }

    const descText = truncateToWidth(
      `${r.customerName} · ${r.experienceName}`,
      fontRegular,
      7.4,
      TABLE_COLS[3].width - 8
    );

    const rowY = y - 9.5;
    let curX = MARGIN_X;

    page.drawText(safePdfText(r.osloDate), {
      x: curX + 4,
      y: rowY,
      size: 7.3,
      font: fontMono,
      color: darkText,
    });
    curX += TABLE_COLS[0].width;

    page.drawText(safePdfText(r.osloTime), {
      x: curX + 4,
      y: rowY,
      size: 7.2,
      font: fontMono,
      color: darkText,
    });
    curX += TABLE_COLS[1].width;

    page.drawText(safePdfText(r.giftCardCode), {
      x: curX + 4,
      y: rowY,
      size: 7.3,
      font: fontMonoBold,
      color: darkText,
    });
    curX += TABLE_COLS[2].width;

    page.drawText(descText, {
      x: curX + 4,
      y: rowY,
      size: 7.3,
      font: fontRegular,
      color: darkText,
    });
    curX += TABLE_COLS[3].width;

    drawRightText(
      page,
      `${r.vatRatePercent}%`,
      curX + TABLE_COLS[4].width - 4,
      rowY,
      fontMono,
      7.3,
      darkText
    );
    curX += TABLE_COLS[4].width;

    drawRightText(
      page,
      fmtNok(r.netAmount),
      curX + TABLE_COLS[5].width - 4,
      rowY,
      fontMono,
      7.3,
      darkText
    );
    curX += TABLE_COLS[5].width;

    drawRightText(
      page,
      fmtNok(r.vatAmount),
      curX + TABLE_COLS[6].width - 4,
      rowY,
      fontMono,
      7.3,
      darkText
    );
    curX += TABLE_COLS[6].width;

    drawRightText(
      page,
      fmtNok(r.amount),
      curX + TABLE_COLS[7].width - 4,
      rowY,
      fontMonoBold,
      7.4,
      darkText
    );

    page.drawLine({
      start: { x: MARGIN_X, y: y - rowHeight + 4 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: y - rowHeight + 4 },
      thickness: 0.4,
      color: borderLight,
    });

    y -= rowHeight;
  }

  // --- TOTALS FOOTER ---
  if (y - 24 < BOTTOM_SAFE_Y) {
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(page);
    y = PAGE_HEIGHT - 60;
  }

  page.drawRectangle({
    x: MARGIN_X,
    y: y - 18,
    width: CONTENT_WIDTH,
    height: 20,
    color: bgSoft,
    borderColor: borderDark,
    borderWidth: 0.9,
  });

  const totY = y - 11;
  page.drawText(safePdfText(`Sum ${codeLabel} (${monthData.month})`), {
    x: MARGIN_X + 6,
    y: totY,
    size: 8,
    font: fontBold,
    color: darkText,
  });

  const grunnlagsColRight =
    MARGIN_X +
    TABLE_COLS[0].width +
    TABLE_COLS[1].width +
    TABLE_COLS[2].width +
    TABLE_COLS[3].width +
    TABLE_COLS[4].width +
    TABLE_COLS[5].width;
  const vatColRight = grunnlagsColRight + TABLE_COLS[6].width;
  const amountColRight = vatColRight + TABLE_COLS[7].width;

  const totalBasis = Number(monthData.revenue0VatBasis || 0) + Number(monthData.revenue12VatBasis || 0);
  drawRightText(page, fmtNok(totalBasis), grunnlagsColRight - 4, totY, fontMonoBold, 7.8, darkText);
  drawRightText(page, fmtNok(monthData.outgoingVat), vatColRight - 4, totY, fontMonoBold, 7.8, darkText);
  drawRightText(page, fmtNok(monthData.paidTotalAmount), amountColRight - 4, totY, fontMonoBold, 7.8, darkText);

  // --- RECONCILIATION SUPPORT BOX ---
  y -= 36;
  const supportH = 54;
  if (y - supportH < BOTTOM_SAFE_Y) {
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(page);
    y = PAGE_HEIGHT - 50;
  }

  page.drawRectangle({
    x: MARGIN_X,
    y: y - supportH,
    width: CONTENT_WIDTH,
    height: supportH,
    color: bgSupport,
    borderColor: borderLight,
    borderWidth: 0.75,
  });

  page.drawText(safePdfText('AVSTEMMINGSNOTAT (IKKE BOKFØRT HER)'), {
    x: MARGIN_X + 10,
    y: y - 14,
    size: 8,
    font: fontBold,
    color: darkText,
  });

  page.drawText(
    safePdfText(
      `Solgte betalte gavekort i ${monthData.month} (0 % MVA i dagsoppgjør): ${monthData.soldPaidCount} stk · ${fmtNok(monthData.soldPaidAmount)} kr`
    ),
    {
      x: MARGIN_X + 10,
      y: y - 28,
      size: 7.5,
      font: fontRegular,
      color: mutedText,
    }
  );

  page.drawText(
    safePdfText(
      `Goodwill-/gratisgavekort innløst i ${monthData.month} (ikke avgiftspliktig/ikke inntekt): ${monthData.goodwillRedemptionCount} stk · ${fmtNok(monthData.goodwillTotalAmount)} kr`
    ),
    {
      x: MARGIN_X + 10,
      y: y - 41,
      size: 7.5,
      font: fontRegular,
      color: mutedText,
    }
  );

  const totalPages = pages.length;
  for (let pIdx = 0; pIdx < totalPages; pIdx++) {
    const p = pages[pIdx];
    p.drawLine({
      start: { x: MARGIN_X, y: 34 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: 34 },
      thickness: 0.5,
      color: borderLight,
    });
    p.drawText(
      safePdfText(
        `Gavekort innløsning (${codeLabel} · ${monthData.month}) · Krs VR Arena AS · Generert ${generatedStamp}`
      ),
      {
        x: MARGIN_X,
        y: 22,
        size: 7,
        font: fontRegular,
        color: mutedText,
      }
    );
    drawRightText(p, `Side ${pIdx + 1} av ${totalPages}`, PAGE_WIDTH - MARGIN_X, 22, fontRegular, 7, mutedText);
  }

  const pdfBytes = await doc.save();
  return Buffer.from(pdfBytes);
}
