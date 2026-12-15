import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { FORMAT_LABELS, type SessionPlanResult } from "./types";

const PAGE_WIDTH = 595.28; // A4 portrait
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 523.28 pt
const BOTTOM_SAFE_Y = 48;

const COLORS = {
  white: rgb(1, 1, 1),
  darkText: rgb(0.08, 0.09, 0.13),
  mutedText: rgb(0.39, 0.42, 0.49),
  lightMuted: rgb(0.55, 0.58, 0.65),
  borderLight: rgb(0.85, 0.87, 0.91),
  rowAlt: rgb(0.975, 0.977, 0.986),
  purple: rgb(0.427, 0.157, 0.851), // #6D28D9
  purpleTint: rgb(0.933, 0.914, 0.996), // #EDE9FE
  purpleSoft: rgb(0.973, 0.969, 0.988), // #F8F7FC
  amberBg: rgb(0.996, 0.953, 0.84),
  amberBorder: rgb(0.84, 0.56, 0.1),
  amberText: rgb(0.56, 0.25, 0.04),
  emeraldBg: rgb(0.91, 0.975, 0.945),
  emeraldBorder: rgb(0.55, 0.82, 0.68),
  emeraldText: rgb(0.05, 0.42, 0.25),
};

let cachedLogoBytes: Uint8Array | null | undefined;

function loadSortLogoBytes(): Uint8Array | null {
  if (cachedLogoBytes !== undefined) return cachedLogoBytes;
  try {
    const logoPath = path.join(process.cwd(), "public/krsvrarena_logo_sort.png");
    if (fs.existsSync(logoPath)) {
      cachedLogoBytes = new Uint8Array(fs.readFileSync(logoPath));
      return cachedLogoBytes;
    }
  } catch {
    // Fallback to text wordmark cleanly if logo file is unreadable
  }
  cachedLogoBytes = null;
  return null;
}

/**
 * Sanitizes text for StandardFonts WinAnsi (Windows-1252) while preserving
 * Norwegian characters (Æ, Ø, Å, æ, ø, å) and en-dash.
 */
export function safePdfText(input: unknown): string {
  return String(input ?? "")
    .replace(/\u2212/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014]/g, "");
}

function wrapTextToWidth(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const clean = safePdfText(text).trim();
  if (!clean) return [""];
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      current = "";
    }
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
    } else {
      // Hard-break extra long token without spaces
      let slice = "";
      for (const ch of word) {
        const next = slice + ch;
        if (font.widthOfTextAtSize(next, size) > maxWidth && slice.length > 0) {
          lines.push(slice);
          slice = ch;
        } else {
          slice = next;
        }
      }
      current = slice;
    }
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : [clean];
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

function formatDateNo(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || "").trim());
  if (!m) return safePdfText(dateStr || "-");
  return `${m[3]}.${m[2]}.${m[1]}`;
}

function formatBookingTimeRange(startTime: string, durationMinutes: number): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((startTime || "").trim());
  if (!m) return safePdfText(startTime || "-");
  const startTotal = Number(m[1]) * 60 + Number(m[2]);
  const endTotal = (startTotal + Math.max(30, durationMinutes || 90)) % 1440;
  const hh = String(Math.floor(endTotal / 60)).padStart(2, "0");
  const mm = String(endTotal % 60).padStart(2, "0");
  return safePdfText(`${m[1].padStart(2, "0")}:${m[2]}–${hh}:${mm}`);
}

export interface SessionPlanPdfBookingInfo {
  id: string;
  date: string;
  time: string;
  duration: number;
  players: number;
  firstName: string;
  lastName: string;
  companyName?: string | null;
  experienceName?: string | null;
}

export interface SessionPlanPdfInput {
  booking: SessionPlanPdfBookingInfo;
  plan: SessionPlanResult;
  version: number;
  isHistorical?: boolean;
}

function formatCustomerLabel(b: SessionPlanPdfBookingInfo): string {
  const person = `${b.firstName || ""} ${b.lastName || ""}`.trim();
  const company = (b.companyName || "").trim();
  if (company && person) return safePdfText(`${company} (${person})`);
  return safePdfText(company || person || "Kunde");
}

async function createDocWithLogo() {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMonoBold = await doc.embedFont(StandardFonts.CourierBold);

  let logoImage: PDFImage | null = null;
  const logoBytes = loadSortLogoBytes();
  if (logoBytes) {
    try {
      logoImage = await doc.embedPng(logoBytes);
    } catch {
      logoImage = null;
    }
  }

  return { doc, fontRegular, fontBold, fontMonoBold, logoImage };
}

function drawDocumentHeader(args: {
  page: PDFPage;
  logoImage: PDFImage | null;
  fontRegular: PDFFont;
  fontBold: PDFFont;
  title: string;
  subtitleRight: string;
  customerLine: string;
  metaLine: string;
  continuation?: boolean;
}): number {
  const { page, logoImage, fontRegular, fontBold, title, subtitleRight, customerLine, metaLine, continuation } = args;

  // Top subtle purple brand rule
  page.drawRectangle({
    x: MARGIN_X,
    y: PAGE_HEIGHT - 28,
    width: CONTENT_WIDTH,
    height: 2.5,
    color: COLORS.purple,
  });

  if (logoImage) {
    const dims = logoImage.scaleToFit(126, 24);
    page.drawImage(logoImage, {
      x: MARGIN_X,
      y: PAGE_HEIGHT - 60 + (24 - dims.height) / 2,
      width: dims.width,
      height: dims.height,
    });
  } else {
    page.drawText("KRS VR ARENA", {
      x: MARGIN_X,
      y: PAGE_HEIGHT - 54,
      size: 13,
      font: fontBold,
      color: COLORS.darkText,
    });
  }

  // Title on right or aligned below
  const titleText = safePdfText(continuation ? `${title} (forts.)` : title);
  const titleW = fontBold.widthOfTextAtSize(titleText, 14);
  page.drawText(titleText, {
    x: PAGE_WIDTH - MARGIN_X - titleW,
    y: PAGE_HEIGHT - 50,
    size: 14,
    font: fontBold,
    color: COLORS.darkText,
  });

  if (subtitleRight) {
    const sub = safePdfText(subtitleRight);
    const subW = fontRegular.widthOfTextAtSize(sub, 8.5);
    page.drawText(sub, {
      x: PAGE_WIDTH - MARGIN_X - subW,
      y: PAGE_HEIGHT - 62,
      size: 8.5,
      font: fontRegular,
      color: COLORS.purple,
    });
  }

  if (continuation) {
    page.drawText(safePdfText(`${customerLine} · ${metaLine}`), {
      x: MARGIN_X,
      y: PAGE_HEIGHT - 78,
      size: 8.5,
      font: fontRegular,
      color: COLORS.mutedText,
    });
    page.drawLine({
      start: { x: MARGIN_X, y: PAGE_HEIGHT - 86 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: PAGE_HEIGHT - 86 },
      thickness: 0.75,
      color: COLORS.borderLight,
    });
    return PAGE_HEIGHT - 102;
  }

  // Customer info banner
  page.drawRectangle({
    x: MARGIN_X,
    y: PAGE_HEIGHT - 114,
    width: CONTENT_WIDTH,
    height: 40,
    color: COLORS.purpleSoft,
    borderColor: COLORS.borderLight,
    borderWidth: 0.75,
  });

  page.drawText(truncateToWidth(customerLine, fontBold, 11.5, CONTENT_WIDTH - 20), {
    x: MARGIN_X + 10,
    y: PAGE_HEIGHT - 91,
    size: 11.5,
    font: fontBold,
    color: COLORS.darkText,
  });

  page.drawText(truncateToWidth(metaLine, fontRegular, 9, CONTENT_WIDTH - 20), {
    x: MARGIN_X + 10,
    y: PAGE_HEIGHT - 106,
    size: 9,
    font: fontRegular,
    color: COLORS.mutedText,
  });

  return PAGE_HEIGHT - 130;
}

function addPageFooters(
  pages: PDFPage[],
  fontRegular: PDFFont,
  leftFooter: string
) {
  const total = pages.length;
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 34 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: 34 },
      thickness: 0.5,
      color: COLORS.borderLight,
    });
    p.drawText(safePdfText(leftFooter), {
      x: MARGIN_X,
      y: 22,
      size: 7.5,
      font: fontRegular,
      color: COLORS.lightMuted,
    });
    const rightText = safePdfText(`Side ${idx + 1} av ${total}`);
    const w = fontRegular.widthOfTextAtSize(rightText, 7.5);
    p.drawText(rightText, {
      x: PAGE_WIDTH - MARGIN_X - w,
      y: 22,
      size: 7.5,
      font: fontRegular,
      color: COLORS.lightMuted,
    });
  });
}

function getScheduleStageBadge(
  stage: string,
  order: number
): { label: string; tone: "final" | "third_place" | "semifinal" | "regular" } {
  if (stage === "final") return { label: "FINALE", tone: "final" };
  if (stage === "third_place") return { label: "BRONSEFINALE", tone: "third_place" };
  if (stage === "semifinal") return { label: "SEMIFINALE", tone: "semifinal" };
  return { label: `Kamp ${order}`, tone: "regular" };
}

/**
 * Generates the customer-facing printable Kampplan-PDF (`schedule`).
 * Physical wall-poster format: emphasizes big match clocks & team names, shows pool groupings
 * for group stages, marks Finals / Bronsefinale clearly, and omits full player name rosters
 * and internal buffers/headset logistics.
 */
export async function generateSchedulePdfBuffer(
  input: SessionPlanPdfInput
): Promise<Buffer> {
  const { booking, plan } = input;
  const { doc, fontRegular, fontBold, logoImage } = await createDocWithLogo();

  const customerLabel = formatCustomerLabel(booking);
  const dateLabel = formatDateNo(booking.date);
  const timeRange = formatBookingTimeRange(booking.time, booking.duration);
  const formatName = FORMAT_LABELS[plan.format] || plan.formatLabel;
  const metaLine = `${dateLabel} · Kl. ${timeRange} (${booking.duration} min) · ${plan.metrics.squadCount} lag · ${plan.metrics.playerCount} deltakere`;

  doc.setTitle(safePdfText(`Kampplan - ${customerLabel} (${dateLabel})`));
  doc.setAuthor("KRS VR Arena AS");
  doc.setSubject(safePdfText(`Kampplan for ${customerLabel} ${dateLabel}`));
  doc.setCreator("KRS VR Arena Session Planner");

  const pages: PDFPage[] = [];
  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pages.push(page);

  let y = drawDocumentHeader({
    page,
    logoImage,
    fontRegular,
    fontBold,
    title: "KAMPPLAN",
    subtitleRight: formatName,
    customerLine: customerLabel,
    metaLine,
  });

  // Group stage overview (team names per pool, NO individual player names)
  const groupedPools = new Map<string, string[]>();
  for (const sq of plan.squads || []) {
    if (sq.groupId) {
      const list = groupedPools.get(sq.groupId) || [];
      list.push(sq.name);
      groupedPools.set(sq.groupId, list);
    }
  }
  const hasPools = groupedPools.size > 0;
  const totalTimelineCount = (plan.breaks?.length || 0) + (plan.matches?.length || 0);
  const posterMode: "large" | "medium" | "compact" =
    totalTimelineCount <= 6 && !hasPools
      ? "large"
      : totalTimelineCount <= 10
        ? "medium"
        : "compact";

  const cols = [
    { label: "Kamp", width: 82 },
    { label: "Tid", width: 88 },
    { label: "Oppgjør / Pause", width: 148 },
    { label: "Lengde", width: 41 },
    { label: "Map", width: 54 },
    { label: "Modus", width: 110 },
  ]; // sum = 523 pt

  const headerH = posterMode === "large" ? 26 : posterMode === "medium" ? 24 : 21;
  const headerFontSize = posterMode === "large" ? 9.5 : 8.5;
  const stageFontSize = posterMode === "large" ? 9.5 : posterMode === "medium" ? 9 : 8.5;
  const clockFontSize = posterMode === "large" ? 12 : posterMode === "medium" ? 11 : 9.5;
  const matchupFontSize = posterMode === "large" ? 12.5 : posterMode === "medium" ? 11 : 9.5;
  const subFontSize = posterMode === "large" ? 9 : 8.5;
  const lineStep = posterMode === "large" ? 15 : posterMode === "medium" ? 13.5 : 12;
  const minRowH = posterMode === "large" ? 48 : posterMode === "medium" ? 36 : 26;

  const drawScheduleHeader = (targetPage: PDFPage, startY: number): number => {
    targetPage.drawRectangle({
      x: MARGIN_X,
      y: startY - headerH,
      width: CONTENT_WIDTH,
      height: headerH,
      color: COLORS.purpleTint,
      borderColor: COLORS.borderLight,
      borderWidth: 0.75,
    });
    let x = MARGIN_X;
    for (const c of cols) {
      targetPage.drawText(safePdfText(c.label), {
        x: x + 5,
        y: startY - (headerH / 2 + 3),
        size: headerFontSize,
        font: fontBold,
        color: COLORS.darkText,
      });
      x += c.width;
    }
    return startY - headerH;
  };

  const ensureSpace = (needed: number, redrawTableHeader: boolean) => {
    if (y - needed >= BOTTOM_SAFE_Y) return;
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(page);
    y = drawDocumentHeader({
      page,
      logoImage,
      fontRegular,
      fontBold,
      title: "KAMPPLAN",
      subtitleRight: formatName,
      customerLine: customerLabel,
      metaLine,
      continuation: true,
    });
    if (redrawTableHeader) {
      y = drawScheduleHeader(page, y);
    }
  };

  // Optional Group Stage Pool Summary above the schedule (for group_stage / group_stage_finals)
  if (hasPools) {
    const sortedPools = Array.from(groupedPools.entries()).sort(([a], [b]) => a.localeCompare(b));
    page.drawText("PULJEINNDELING", {
      x: MARGIN_X,
      y,
      size: 10,
      font: fontBold,
      color: COLORS.darkText,
    });
    y -= 12;

    const colGap = 10;
    const poolCardW = (CONTENT_WIDTH - colGap) / 2;
    for (let i = 0; i < sortedPools.length; i += 2) {
      const left = sortedPools[i];
      const right = sortedPools[i + 1];
      const leftLines = wrapTextToWidth(left[1].join(" · "), fontBold, 9.5, poolCardW - 16);
      const rightLines = right
        ? wrapTextToWidth(right[1].join(" · "), fontBold, 9.5, poolCardW - 16)
        : [];
      const cardH = 22 + Math.max(leftLines.length, rightLines.length, 1) * 12;
      ensureSpace(cardH + 8, false);

      const drawPoolCard = (poolEntry: [string, string[]], lines: string[], px: number) => {
        page.drawRectangle({
          x: px,
          y: y - cardH,
          width: poolCardW,
          height: cardH,
          color: COLORS.purpleSoft,
          borderColor: COLORS.borderLight,
          borderWidth: 0.7,
        });
        const poolNumMatch = /^G(\d+)$/i.exec(poolEntry[0]);
        const poolDisplayTitle = poolNumMatch
          ? `Pulje ${String.fromCharCode(64 + Number(poolNumMatch[1]))}`
          : /^Pulje\s/i.test(poolEntry[0])
            ? poolEntry[0]
            : `Pulje ${poolEntry[0]}`;
        page.drawText(safePdfText(poolDisplayTitle), {
          x: px + 8,
          y: y - 13,
          size: 8.5,
          font: fontBold,
          color: COLORS.purple,
        });
        lines.forEach((ln, li) => {
          page.drawText(safePdfText(ln), {
            x: px + 8,
            y: y - 26 - li * 12,
            size: 9.5,
            font: fontBold,
            color: COLORS.darkText,
          });
        });
      };

      drawPoolCard(left, leftLines, MARGIN_X);
      if (right) {
        drawPoolCard(right, rightLines, MARGIN_X + poolCardW + colGap);
      }
      y -= cardH + 8;
    }

    y -= 6;
  }

  // Combine matches & breaks in chronological timeline order
  type TimelineRow =
    | {
        kind: "break";
        startOffset: number;
        endOffset: number;
        nrLabel: string;
        stageTone: "break";
        timeLabel: string;
        titleLines: string[];
        hasOptionalTag: boolean;
        durationLabel: string;
        mapLabel: string;
        modeLabel: string;
      }
    | {
        kind: "match";
        startOffset: number;
        endOffset: number;
        nrLabel: string;
        stageTone: "final" | "third_place" | "semifinal" | "regular";
        timeLabel: string;
        titleLines: string[];
        hasOptionalTag: boolean;
        durationLabel: string;
        mapLabel: string;
        modeLabel: string;
        isOptional: boolean;
      };

  const timelineRows: TimelineRow[] = [];

  for (const brk of plan.breaks || []) {
    const timeLabel =
      brk.startTimeLabel && brk.endTimeLabel
        ? `${brk.startTimeLabel}–${brk.endTimeLabel}`
        : `${brk.startOffsetMinutes}–${brk.endOffsetMinutes}m`;
    timelineRows.push({
      kind: "break",
      startOffset: brk.startOffsetMinutes,
      endOffset: brk.endOffsetMinutes,
      nrLabel: "PAUSE",
      stageTone: "break",
      timeLabel: safePdfText(timeLabel),
      titleLines: wrapTextToWidth(`Pause: ${brk.title}`, fontBold, matchupFontSize, cols[2].width - 10),
      hasOptionalTag: false,
      durationLabel: `${brk.durationMinutes} min`,
      mapLabel: "-",
      modeLabel: "Fellespause",
    });
  }

  for (const m of [...(plan.matches || [])].sort((a, b) => a.order - b.order)) {
    const timeLabel =
      m.startTimeLabel && m.endTimeLabel
        ? `${m.startTimeLabel}–${m.endTimeLabel}`
        : `${m.startOffsetMinutes}–${m.endOffsetMinutes}m`;
    const badge = getScheduleStageBadge(m.stage, m.order);
    const matchup = `${m.home.label} vs ${m.away.label}`;
    const wrappedTitle = wrapTextToWidth(matchup, fontBold, matchupFontSize, cols[2].width - 10);

    timelineRows.push({
      kind: "match",
      startOffset: m.startOffsetMinutes,
      endOffset: m.endOffsetMinutes,
      nrLabel: badge.label,
      stageTone: badge.tone,
      timeLabel: safePdfText(timeLabel),
      titleLines: wrappedTitle,
      hasOptionalTag: !m.isMandatory,
      durationLabel: `${m.durationMinutes} min`,
      mapLabel: truncateToWidth(m.mapName || "-", fontRegular, subFontSize, cols[4].width - 10),
      modeLabel: truncateToWidth(m.gameModeName || "-", fontRegular, 8.5, cols[5].width - 10),
      isOptional: !m.isMandatory,
    });
  }

  timelineRows.sort((a, b) => a.startOffset - b.startOffset || a.endOffset - b.endOffset);

  y = drawScheduleHeader(page, y);

  timelineRows.forEach((row, idx) => {
    const extraOptLine = row.hasOptionalTag ? 1 : 0;
    const totalLines = row.titleLines.length + extraOptLine;
    const rowPadding = posterMode === "large" ? 20 : posterMode === "medium" ? 15 : 12;
    const rowHeight = Math.max(minRowH, rowPadding + totalLines * lineStep);
    ensureSpace(rowHeight + 4, true);

    const bg =
      row.stageTone === "break" || row.stageTone === "third_place"
        ? COLORS.amberBg
        : row.stageTone === "final"
          ? COLORS.purpleTint
          : row.kind === "match" && row.isOptional
            ? COLORS.purpleSoft
            : idx % 2 === 1
              ? COLORS.rowAlt
              : COLORS.white;

    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowHeight,
      width: CONTENT_WIDTH,
      height: rowHeight,
      color: bg,
      borderColor:
        row.stageTone === "final"
          ? COLORS.purple
          : row.stageTone === "third_place"
            ? COLORS.amberBorder
            : COLORS.borderLight,
      borderWidth: row.stageTone === "final" || row.stageTone === "third_place" ? 0.9 : 0.5,
    });

    const contentBlockH = (totalLines - 1) * lineStep;
    const firstLineY =
      y - (rowHeight - contentBlockH) / 2 - (matchupFontSize * 0.34);
    let x = MARGIN_X;

    // Col 0: Nr / Stage (BRONSEFINALE / FINALE highlighted)
    page.drawText(safePdfText(row.nrLabel), {
      x: x + 5,
      y: firstLineY,
      size: stageFontSize,
      font: fontBold,
      color:
        row.stageTone === "break" || row.stageTone === "third_place"
          ? COLORS.amberText
          : COLORS.purple,
    });
    x += cols[0].width;

    // Col 1: Tid (prominent wall-poster clock)
    page.drawText(safePdfText(row.timeLabel), {
      x: x + 5,
      y: firstLineY,
      size: clockFontSize,
      font: fontBold,
      color: COLORS.darkText,
    });
    x += cols[1].width;

    // Col 2: Oppgjør / Pause (prominent team names + optional badge)
    row.titleLines.forEach((line, lIdx) => {
      page.drawText(safePdfText(line), {
        x: x + 5,
        y: firstLineY - lIdx * lineStep,
        size: matchupFontSize,
        font: fontBold,
        color: row.stageTone === "break" ? COLORS.amberText : COLORS.darkText,
      });
    });
    if (row.hasOptionalTag) {
      page.drawText("Valgfri kamp", {
        x: x + 5,
        y: firstLineY - row.titleLines.length * lineStep,
        size: 8.5,
        font: fontBold,
        color: COLORS.purple,
      });
    }
    x += cols[2].width;

    // Col 3: Lengde
    page.drawText(safePdfText(row.durationLabel), {
      x: x + 5,
      y: firstLineY,
      size: subFontSize,
      font: fontRegular,
      color: COLORS.mutedText,
    });
    x += cols[3].width;

    // Col 4: Map
    page.drawText(safePdfText(row.mapLabel), {
      x: x + 5,
      y: firstLineY,
      size: subFontSize,
      font: fontRegular,
      color: COLORS.darkText,
    });
    x += cols[4].width;

    // Col 5: Modus
    page.drawText(safePdfText(row.modeLabel), {
      x: x + 5,
      y: firstLineY,
      size: 8.5,
      font: fontRegular,
      color: COLORS.mutedText,
    });

    y -= rowHeight;
  });

  addPageFooters(pages, fontRegular, "KRS VR Arena AS · Industrigata 12, 4632 Kristiansand · Kampplan");
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

/**
 * Generates the gamemaster operational Lagoppstilling & headset-PDF (`roster`).
 * Shows fixed vs rotating players, per-match headsets, substitutes, XRcade manual assignments,
 * and dynamic playoff resolution status/overrides.
 */
export async function generateRosterHeadsetPdfBuffer(
  input: SessionPlanPdfInput
): Promise<Buffer> {
  const { booking, plan, version } = input;
  const { doc, fontRegular, fontBold, fontMonoBold, logoImage } = await createDocWithLogo();

  const customerLabel = formatCustomerLabel(booking);
  const dateLabel = formatDateNo(booking.date);
  const timeRange = formatBookingTimeRange(booking.time, booking.duration);
  const metaLine = `${dateLabel} · Kl. ${timeRange} (${booking.duration} min) · ${plan.metrics.playerCount} deltakere · ${plan.metrics.squadCount} lag`;

  doc.setTitle(safePdfText(`Lagoppstilling & Headset - ${customerLabel} (${dateLabel})`));
  doc.setAuthor("KRS VR Arena AS");
  doc.setSubject(safePdfText(`Operativ headsetplan v${version} for ${customerLabel}`));
  doc.setCreator("KRS VR Arena Session Planner");

  const matchOrderById = new Map<string, number>();
  const orderedMatches = [...(plan.matches || [])].sort((a, b) => a.order - b.order);
  orderedMatches.forEach((m) => matchOrderById.set(m.id, m.order));

  const playerById = new Map(plan.players.map((p) => [p.playerId, p]));

  // Count how many players use each fixed headset across non-overlapping squads
  const fixedShareCounts = new Map<string, number>();
  for (const ps of plan.playerSummaries) {
    if (ps.fixedHeadset) {
      fixedShareCounts.set(ps.fixedHeadset, (fixedShareCounts.get(ps.fixedHeadset) || 0) + 1);
    }
  }

  const pages: PDFPage[] = [];
  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pages.push(page);

  let y = drawDocumentHeader({
    page,
    logoImage,
    fontRegular,
    fontBold,
    title: "LAGOPPSTILLING & HEADSET",
    subtitleRight: `Plan v${version} · ${FORMAT_LABELS[plan.format] || plan.formatLabel}`,
    customerLine: customerLabel,
    metaLine,
  });

  const ensureSpace = (needed: number, onNewPage?: () => void) => {
    if (y - needed >= BOTTOM_SAFE_Y) return;
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(page);
    y = drawDocumentHeader({
      page,
      logoImage,
      fontRegular,
      fontBold,
      title: "LAGOPPSTILLING & HEADSET",
      subtitleRight: `Plan v${version}`,
      customerLine: customerLabel,
      metaLine,
      continuation: true,
    });
    if (onNewPage) onNewPage();
  };

  // Compact operational summary strip + dynamic sizing by group size
  const isSmallRoster = plan.metrics.playerCount <= 16;
  const unresolvedPlayoffCount = orderedMatches.filter((m) => m.isDynamicPlayoff).length;
  const resolvedPlayoffOverrideCount = orderedMatches.reduce(
    (sum, m) => sum + (m.playoffXrcadeOverrides?.length || 0),
    0
  );
  const hasGroupStage = orderedMatches.some((m) => m.stage === "group");
  const knownManualCount = plan.metrics.headsetMetrics.xrcadeManualAssignmentsCount;

  const boxH = unresolvedPlayoffCount > 0 || resolvedPlayoffOverrideCount > 0 ? 46 : 38;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - boxH,
    width: CONTENT_WIDTH,
    height: boxH,
    color: COLORS.white,
    borderColor: COLORS.borderLight,
    borderWidth: 0.75,
  });

  const disabledList = plan.sourceSnapshot.disabledHeadsets || [];
  const kpis = [
    {
      label: "FASTE HEADSET",
      value: `${plan.metrics.headsetMetrics.fixedHeadsetPlayerCount} pers`,
      sub: undefined as string | undefined,
      warn: false,
    },
    {
      label: "RULLERENDE",
      value: `${plan.metrics.headsetMetrics.rotatingPlayerCount} pers`,
      sub: undefined as string | undefined,
      warn: plan.metrics.headsetMetrics.rotatingPlayerCount > 0,
    },
    {
      label: "MANUELLE XRCADE",
      value:
        unresolvedPlayoffCount > 0
          ? hasGroupStage
            ? `${knownManualCount} i puljespill`
            : `${knownManualCount} i grunnspill`
          : `${knownManualCount} tildelinger`,
      sub:
        unresolvedPlayoffCount > 0
          ? `+ ev. i sluttspill (${unresolvedPlayoffCount}k)`
          : resolvedPlayoffOverrideCount > 0
            ? `+ ${resolvedPlayoffOverrideCount} sluttspill-overst.`
            : undefined,
      warn: knownManualCount > 0 || unresolvedPlayoffCount > 0 || resolvedPlayoffOverrideCount > 0,
    },
    {
      label: "HEADSET I DRIFT",
      value:
        disabledList.length > 0
          ? `${plan.metrics.activeHeadsetCount}/10 (${disabledList.join(",")} ute)`
          : `${plan.metrics.activeHeadsetCount}/10 aktive`,
      sub: undefined as string | undefined,
      warn: disabledList.length > 0,
    },
  ];

  const kpiW = CONTENT_WIDTH / kpis.length;
  kpis.forEach((k, idx) => {
    const kx = MARGIN_X + idx * kpiW;
    if (idx > 0) {
      page.drawLine({
        start: { x: kx, y: y - boxH },
        end: { x: kx, y },
        thickness: 0.5,
        color: COLORS.borderLight,
      });
    }
    page.drawText(safePdfText(k.label), {
      x: kx + 8,
      y: y - 13,
      size: 7,
      font: fontBold,
      color: COLORS.mutedText,
    });
    page.drawText(truncateToWidth(k.value, fontBold, 9.5, kpiW - 14), {
      x: kx + 8,
      y: y - 27,
      size: 9.5,
      font: fontBold,
      color: k.warn ? COLORS.amberText : COLORS.darkText,
    });
    if (k.sub) {
      page.drawText(truncateToWidth(k.sub, fontRegular, 7.2, kpiW - 14), {
        x: kx + 8,
        y: y - 39,
        size: 7.2,
        font: fontRegular,
        color: COLORS.amberText,
      });
    }
  });

  y -= boxH + 16;

  // Section 1: Squads & Player Headset Cards (larger typography for <= 16 players)
  const playerFontSize = isSmallRoster ? 11 : 9;
  const playMetaFontSize = isSmallRoster ? 9 : 8;
  const badgeFontSize = isSmallRoster ? 9.5 : 8;
  const badgeW = isSmallRoster ? 156 : 136;
  const badgeH = isSmallRoster ? 17 : 13;
  const baseRowH = isSmallRoster ? 24 : 19;
  const detailSize = isSmallRoster ? 8.5 : 7.8;
  const detailStep = isSmallRoster ? 11.5 : 10.5;
  const squadHeaderH = isSmallRoster ? 25 : 22;
  const squadHeaderSize = isSmallRoster ? 10.5 : 9.5;

  page.drawText("1. LAGOPPSTILLING OG HEADSET PER SPILLER", {
    x: MARGIN_X,
    y,
    size: 10,
    font: fontBold,
    color: COLORS.darkText,
  });
  y -= 14;

  for (const squad of plan.squads) {
    const members = plan.playerSummaries
      .filter((ps) => ps.squadIndex === squad.squadIndex)
      .sort((a, b) => a.playerIndex - b.playerIndex);

    // Pre-calculate wrapped extra lines per player so whole squad stays intact cleanly
    const preparedRows = members.map((ps) => {
      const perMatchText = Object.entries(ps.perMatchHeadsets)
        .sort(([mA], [mB]) => (matchOrderById.get(mA) || 0) - (matchOrderById.get(mB) || 0))
        .map(([mid, hs]) => `K${matchOrderById.get(mid) || "?"}:${hs}`)
        .join("  ");
      const benchedText =
        ps.benchedMatchIds.length > 0
          ? `Benk: ${ps.benchedMatchIds.map((id) => `K${matchOrderById.get(id) || "?"}`).join(", ")}`
          : "";
      const detailString = [ps.isRotating ? perMatchText : "", benchedText].filter(Boolean).join(" · ");
      const detailLines = detailString
        ? wrapTextToWidth(detailString, fontRegular, detailSize, CONTENT_WIDTH - 24)
        : [];
      const rowHeight =
        detailLines.length > 0
          ? (isSmallRoster ? 23 : 18) + detailLines.length * detailStep
          : baseRowH;
      return { ps, detailLines, rowHeight };
    });

    const totalSquadHeight =
      squadHeaderH + preparedRows.reduce((s, r) => s + r.rowHeight, 0) + 4;

    // Keep entire squad box together on one page if it fits on an A4 page
    if (totalSquadHeight < PAGE_HEIGHT - 160) {
      ensureSpace(totalSquadHeight + 8);
    } else {
      ensureSpace(squadHeaderH + 40);
    }

    const drawSquadHeader = () => {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - squadHeaderH,
        width: CONTENT_WIDTH,
        height: squadHeaderH,
        color: COLORS.purpleTint,
        borderColor: COLORS.borderLight,
        borderWidth: 0.75,
      });
      page.drawText(
        truncateToWidth(
          `${squad.name} (${members.length} ${members.length === 1 ? "spiller" : "spillere"})`,
          fontBold,
          squadHeaderSize,
          CONTENT_WIDTH - 20
        ),
        {
          x: MARGIN_X + 8,
          y: y - (isSmallRoster ? 16.5 : 14.5),
          size: squadHeaderSize,
          font: fontBold,
          color: COLORS.purple,
        }
      );
      y -= squadHeaderH;
    };

    drawSquadHeader();

    preparedRows.forEach((row, rIdx) => {
      ensureSpace(row.rowHeight + 6, drawSquadHeader);
      const { ps, detailLines, rowHeight } = row;
      const bg = ps.isRotating
        ? COLORS.amberBg
        : rIdx % 2 === 1
          ? COLORS.rowAlt
          : COLORS.white;

      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowHeight,
        width: CONTENT_WIDTH,
        height: rowHeight,
        color: bg,
        borderColor: COLORS.borderLight,
        borderWidth: 0.5,
      });

      const lineTopY = y - (isSmallRoster ? 16 : 13);

      // Player name
      page.drawText(
        truncateToWidth(ps.displayName, fontBold, playerFontSize, 240),
        {
          x: MARGIN_X + 8,
          y: lineTopY,
          size: playerFontSize,
          font: fontBold,
          color: COLORS.darkText,
        }
      );

      // Guaranteed match count & playtime
      const playSummary = safePdfText(
        `${ps.guaranteedPlayMinutes} min (${ps.guaranteedMatchCount}k)`
      );
      const playW = fontRegular.widthOfTextAtSize(playSummary, playMetaFontSize);
      page.drawText(playSummary, {
        x: PAGE_WIDTH - MARGIN_X - badgeW - 18 - playW,
        y: lineTopY,
        size: playMetaFontSize,
        font: fontRegular,
        color: COLORS.mutedText,
      });

      // Headset badge on the right
      const badgeX = PAGE_WIDTH - MARGIN_X - badgeW - 6;
      const badgeY = y - (isSmallRoster ? 20.5 : 15.5);
      if (ps.fixedHeadset) {
        const isShared = (fixedShareCounts.get(ps.fixedHeadset) || 0) > 1;
        const badgeText = isShared
          ? `${ps.fixedHeadset} (delt fast)`
          : `${ps.fixedHeadset} (fast)`;
        page.drawRectangle({
          x: badgeX,
          y: badgeY,
          width: badgeW,
          height: badgeH,
          color: COLORS.emeraldBg,
          borderColor: COLORS.emeraldBorder,
          borderWidth: 0.5,
        });
        page.drawText(safePdfText(badgeText), {
          x: badgeX + 6,
          y: badgeY + (isSmallRoster ? 4.5 : 3.5),
          size: badgeFontSize,
          font: fontMonoBold,
          color: COLORS.emeraldText,
        });
      } else if (ps.isRotating) {
        page.drawRectangle({
          x: badgeX,
          y: badgeY,
          width: badgeW,
          height: badgeH,
          color: COLORS.white,
          borderColor: COLORS.amberBorder,
          borderWidth: 0.75,
        });
        page.drawText(safePdfText("RULLERER (manuell)"), {
          x: badgeX + 6,
          y: badgeY + (isSmallRoster ? 4.5 : 3.5),
          size: isSmallRoster ? 9 : 7.8,
          font: fontBold,
          color: COLORS.amberText,
        });
      } else {
        page.drawText(safePdfText("Ingen planlagt kamp"), {
          x: badgeX + 6,
          y: badgeY + 3.5,
          size: 7.5,
          font: fontRegular,
          color: COLORS.mutedText,
        });
      }

      // Per-match headsets / benched detail lines
      detailLines.forEach((ln, li) => {
        page.drawText(safePdfText(ln), {
          x: MARGIN_X + 14,
          y: y - (isSmallRoster ? 29 : 24) - li * detailStep,
          size: detailSize,
          font: fontMonoBold,
          color: ps.isRotating ? COLORS.amberText : COLORS.mutedText,
        });
      });

      y -= rowHeight;
    });

    y -= isSmallRoster ? 12 : 9;
  }

  // Section 2: Per-Match Manual XRcade Assignments, Substitutes & Dynamic Playoffs
  const needsMatchBreakdown =
    plan.metrics.headsetMetrics.rotatingPlayerCount > 0 ||
    orderedMatches.some(
      (m) =>
        m.isDynamicPlayoff ||
        m.homeBenchedPlayerIds.length > 0 ||
        m.awayBenchedPlayerIds.length > 0 ||
        (m.playoffXrcadeOverrides && m.playoffXrcadeOverrides.length > 0)
    );

  y -= 6;
  ensureSpace(unresolvedPlayoffCount > 0 ? 78 : 58);
  page.drawText("2. MANUELLE XRCADE-TILDELINGER, INNBYTTERE & SLUTTSPILL", {
    x: MARGIN_X,
    y,
    size: 10,
    font: fontBold,
    color: COLORS.darkText,
  });
  y -= 14;

  if (unresolvedPlayoffCount > 0 || resolvedPlayoffOverrideCount > 0) {
    const scopeLabel = hasGroupStage ? "Puljespill" : "Grunnspill";
    const calloutText =
      unresolvedPlayoffCount > 0
        ? `${scopeLabel}: ${knownManualCount} kjente manuelle XRcade-tildelinger. Dynamisk sluttspill (${unresolvedPlayoffCount} uavklarte kamper): eventuelle ytterligere tildelinger beregnes når deltakerlagene er klare.`
        : `${scopeLabel}: ${knownManualCount} manuelle XRcade-tildelinger. Avklart sluttspill: ${resolvedPlayoffOverrideCount} headset-overstyringer merket nedenfor.`;
    const calloutLines = wrapTextToWidth(calloutText, fontBold, 8, CONTENT_WIDTH - 20);
    const calloutH = 12 + calloutLines.length * 10.5;
    ensureSpace(calloutH + 10);
    page.drawRectangle({
      x: MARGIN_X,
      y: y - calloutH,
      width: CONTENT_WIDTH,
      height: calloutH,
      color: COLORS.amberBg,
      borderColor: COLORS.amberBorder,
      borderWidth: 0.6,
    });
    calloutLines.forEach((ln, li) => {
      page.drawText(safePdfText(ln), {
        x: MARGIN_X + 8,
        y: y - 12 - li * 10.5,
        size: 8,
        font: fontBold,
        color: COLORS.amberText,
      });
    });
    y -= calloutH + 8;
  }

  if (!needsMatchBreakdown) {
    page.drawRectangle({
      x: MARGIN_X,
      y: y - 26,
      width: CONTENT_WIDTH,
      height: 26,
      color: COLORS.emeraldBg,
      borderColor: COLORS.emeraldBorder,
      borderWidth: 0.6,
    });
    page.drawText(
      "Alle spillere har fast headset gjennom hele turneringen. 0 manuelle XRcade-tildelinger eller innbyttere.",
      {
        x: MARGIN_X + 8,
        y: y - 16,
        size: 8.5,
        font: fontBold,
        color: COLORS.emeraldText,
      }
    );
    y -= 32;
  } else {
    const rotatingPlayerIds = new Set(
      plan.playerSummaries.filter((ps) => ps.isRotating).map((ps) => ps.playerId)
    );

    const mCols = [
      { label: "Kamp", width: 68 },
      { label: "Oppgjør", width: 135 },
      { label: "Manuelle XRcade-tildelinger / Sluttspill", width: 220 },
      { label: "Innbyttere (benk)", width: 100 },
    ]; // sum = 523 pt

    const drawMatchTableHeader = () => {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - 18,
        width: CONTENT_WIDTH,
        height: 18,
        color: COLORS.purpleTint,
        borderColor: COLORS.borderLight,
        borderWidth: 0.75,
      });
      let x = MARGIN_X;
      for (const c of mCols) {
        page.drawText(safePdfText(c.label), {
          x: x + 5,
          y: y - 12.5,
          size: 8,
          font: fontBold,
          color: COLORS.darkText,
        });
        x += c.width;
      }
      y -= 18;
    };

    drawMatchTableHeader();

    orderedMatches.forEach((m, idx) => {
      const manualEntries = Object.entries(m.headsetAssignments || {})
        .filter(([pid]) => rotatingPlayerIds.has(pid))
        .map(([pid, hs]) => `${playerById.get(pid)?.displayName || pid} -> ${hs}`);

      const overrideEntries = (m.playoffXrcadeOverrides || []).map(
        (ov) =>
          `ENDRET I SLUTTSPILL: ${ov.displayName} -> ${ov.assignedPlayoffHeadset}${
            ov.originalImportedHeadset ? ` (import: ${ov.originalImportedHeadset})` : ""
          }`
      );

      let manualText = manualEntries.join(", ");
      if (m.isDynamicPlayoff) {
        manualText = "Dynamisk sluttspill: tildel headset når deltakerlag er klare.";
      } else if (overrideEntries.length > 0) {
        manualText = overrideEntries.join(" | ");
      }
      if (!manualText) manualText = "Alle har fast headset";

      const benchedNames = [...(m.homeBenchedPlayerIds || []), ...(m.awayBenchedPlayerIds || [])]
        .map((pid) => playerById.get(pid)?.displayName || pid)
        .join(", ");

      const hasHighlight =
        m.isDynamicPlayoff ||
        manualEntries.length > 0 ||
        (m.playoffXrcadeOverrides && m.playoffXrcadeOverrides.length > 0);
      const manualFont = hasHighlight ? fontBold : fontRegular;

      const stageTag =
        m.stage === "final"
          ? " · Finale"
          : m.stage === "third_place"
            ? " · Bronsefinale"
            : m.stage === "semifinal"
              ? " · Semifinale"
              : "";
      const kampLabel = `K${m.order}${m.startTimeLabel ? ` · ${m.startTimeLabel}` : ""}${stageTag}`;
      const kampLines = wrapTextToWidth(kampLabel, fontBold, 8, mCols[0].width - 8);
      const matchupLines = wrapTextToWidth(
        `${m.home.label} vs ${m.away.label}${!m.isMandatory ? " [Valgfri]" : ""}`,
        fontBold,
        8,
        mCols[1].width - 12
      );
      const manualLines = wrapTextToWidth(manualText, manualFont, 8, mCols[2].width - 14);
      const benchLines = wrapTextToWidth(benchedNames || "-", fontRegular, 8, mCols[3].width - 12);

      const maxLines = Math.max(
        kampLines.length,
        matchupLines.length,
        manualLines.length,
        benchLines.length,
        1
      );
      const rowH = Math.max(22, 10 + maxLines * 10.5);

      ensureSpace(rowH + 6, drawMatchTableHeader);

      const bg = hasHighlight
        ? COLORS.amberBg
        : idx % 2 === 1
          ? COLORS.rowAlt
          : COLORS.white;

      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: bg,
        borderColor: COLORS.borderLight,
        borderWidth: 0.5,
      });

      const firstY = y - 13;
      let x = MARGIN_X;

      kampLines.forEach((kl, ki) => {
        page.drawText(safePdfText(kl), {
          x: x + 5,
          y: firstY - ki * 10.5,
          size: 8,
          font: fontBold,
          color: COLORS.darkText,
        });
      });
      x += mCols[0].width;

      matchupLines.forEach((ln, li) => {
        page.drawText(safePdfText(ln), {
          x: x + 5,
          y: firstY - li * 10.5,
          size: 8,
          font: fontBold,
          color: COLORS.darkText,
        });
      });
      x += mCols[1].width;

      manualLines.forEach((ln, li) => {
        page.drawText(safePdfText(ln), {
          x: x + 5,
          y: firstY - li * 10.5,
          size: 8,
          font: hasHighlight ? fontBold : fontRegular,
          color: hasHighlight ? COLORS.amberText : COLORS.mutedText,
        });
      });
      x += mCols[2].width;

      benchLines.forEach((ln, li) => {
        page.drawText(safePdfText(ln), {
          x: x + 5,
          y: firstY - li * 10.5,
          size: 8,
          font: fontRegular,
          color: COLORS.mutedText,
        });
      });

      y -= rowH;
    });
  }

  addPageFooters(
    pages,
    fontRegular,
    `KRS VR Arena AS · Industrigata 12, 4632 Kristiansand · Lagoppstilling & headset (Plan v${version})`
  );
  const bytes = await doc.save();
  return Buffer.from(bytes);
}
