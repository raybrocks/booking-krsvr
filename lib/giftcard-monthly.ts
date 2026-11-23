import { prisma } from '@/lib/prisma';
import {
  computeReceiptVat,
  getStoreSettings,
  resolveEffectiveVatRate,
} from '@/lib/store-settings';

export interface GiftCardMonthlyRedemptionEntry {
  id: string;
  giftCardId: string;
  giftCardCode: string;
  giftCardPaymentType: string;
  isPaidGiftCard: boolean;
  bookingId: string | null;
  customerName: string;
  experienceName: string;
  channel: string;
  note: string | null;
  osloMonth: string; // YYYY-MM
  osloDate: string; // YYYY-MM-DD
  osloTime: string; // HH:MM:SS
  createdAt: string;
  amount: number;
  vatRatePercent: number;
  netAmount: number;
  vatAmount: number;
}

export interface GiftCardMonthlySummary {
  month: string; // YYYY-MM (Europe/Oslo)
  periodEndDate: string; // YYYY-MM-DD (last day of month)
  reportNumber: number; // 0 if no paid redemptions; 101+ otherwise
  reportCode: string; // '' if no paid redemptions; 'GK-101'+ otherwise
  paidRedemptionCount: number;
  paidTotalAmount: number; // Innløst betalte gavekort inkl. MVA
  revenue0VatBasis: number; // Grunnlag 0 % MVA (før vatThresholdPassedDate)
  revenue12VatBasis: number; // Grunnlag 12 % MVA
  outgoingVat: number; // Utgående MVA (12 %)
  goodwillRedemptionCount: number;
  goodwillTotalAmount: number;
  soldPaidCount: number;
  soldPaidAmount: number;
  redemptions: GiftCardMonthlyRedemptionEntry[];
}

export interface GiftCardMonthlyReport {
  months: GiftCardMonthlySummary[]; // Chronological ascending
  summary: {
    totalMonthsWithPaidRedemptions: number;
    totalPaidRedemptionCount: number;
    totalPaidRedeemedAmount: number;
    totalRevenue0VatBasis: number;
    totalRevenue12VatBasis: number;
    totalOutgoingVat: number;
    totalGoodwillRedemptionCount: number;
    totalGoodwillRedeemedAmount: number;
    totalSoldPaidCount: number;
    totalSoldPaidAmount: number;
  };
}

function roundOre(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function formatReportCode(num: number): string {
  return num > 0 ? `GK-${num}` : '';
}

export function isValidIsoMonth(monthStr: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return false;
  const [, m] = monthStr.split('-').map(Number);
  return m >= 1 && m <= 12;
}

export function getLastDayOfMonth(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${monthStr}-${String(lastDay).padStart(2, '0')}`;
}

export function formatOsloParts(dateInput: Date | string): {
  osloMonth: string;
  osloDate: string;
  osloTime: string;
} {
  const d = new Date(dateInput);
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Oslo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const map: Record<string, string> = {};
  parts.forEach((p) => {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  });

  const osloDate = `${map.year}-${map.month}-${map.day}`;
  const osloMonth = `${map.year}-${map.month}`;
  const osloTime = `${map.hour}:${map.minute}:${map.second}`;
  return { osloMonth, osloDate, osloTime };
}

export function getCurrentOsloMonth(): string {
  return formatOsloParts(new Date()).osloMonth;
}

/**
 * Builds the monthly gift card redemption & reconciliation report grouped in Europe/Oslo.
 * Only paid gift cards (`isPaid === true && paymentType !== 'goodwill'`) count toward
 * taxable/revenue voucher postings (`GK-101`, `GK-102`, ...).
 */
export async function getMonthlyGiftCardReport(): Promise<GiftCardMonthlyReport> {
  const [redemptions, paidGiftCards, storeSettings] = await Promise.all([
    prisma.giftCardRedemption.findMany({
      include: {
        giftCard: true,
        booking: {
          include: {
            experience: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.giftCard.findMany({
      where: {
        isPaid: true,
        paymentType: { not: 'goodwill' },
      },
      select: {
        id: true,
        initialAmount: true,
        paidAt: true,
        createdAt: true,
      },
    }),
    getStoreSettings(),
  ]);

  const monthMap = new Map<string, GiftCardMonthlySummary>();

  const getOrCreateMonth = (month: string): GiftCardMonthlySummary => {
    const existing = monthMap.get(month);
    if (existing) return existing;
    const created: GiftCardMonthlySummary = {
      month,
      periodEndDate: getLastDayOfMonth(month),
      reportNumber: 0,
      reportCode: '',
      paidRedemptionCount: 0,
      paidTotalAmount: 0,
      revenue0VatBasis: 0,
      revenue12VatBasis: 0,
      outgoingVat: 0,
      goodwillRedemptionCount: 0,
      goodwillTotalAmount: 0,
      soldPaidCount: 0,
      soldPaidAmount: 0,
      redemptions: [],
    };
    monthMap.set(month, created);
    return created;
  };

  for (const gc of paidGiftCards) {
    const saleTimestamp = gc.paidAt || gc.createdAt;
    const { osloMonth } = formatOsloParts(saleTimestamp);
    const bucket = getOrCreateMonth(osloMonth);
    bucket.soldPaidCount += 1;
    bucket.soldPaidAmount = roundOre(bucket.soldPaidAmount + Number(gc.initialAmount || 0));
  }

  for (const r of redemptions) {
    const { osloMonth, osloDate, osloTime } = formatOsloParts(r.createdAt);
    const bucket = getOrCreateMonth(osloMonth);
    const amount = roundOre(Number(r.amount || 0));
    const paymentType = r.giftCard?.paymentType || 'unknown';
    const isPaidGiftCard = Boolean(r.giftCard?.isPaid && paymentType !== 'goodwill');

    const vatRatePercent = isPaidGiftCard
      ? resolveEffectiveVatRate(storeSettings, osloDate)
      : 0;
    const vatSplit = isPaidGiftCard
      ? computeReceiptVat(amount, vatRatePercent)
      : { vatRate: 0, vatAmount: 0, netAmount: 0 };

    const customerName = r.booking
      ? `${r.booking.firstName || ''} ${r.booking.lastName || ''}`.trim() ||
        r.giftCard?.buyerName ||
        'Kunde'
      : r.giftCard?.recipientName || r.giftCard?.buyerName || 'Gavekortkunde';

    const experienceName = r.booking?.experience?.name || (r.bookingId ? 'VR Opplevelse' : 'Manuell innløsning');

    const entry: GiftCardMonthlyRedemptionEntry = {
      id: r.id,
      giftCardId: r.giftCardId,
      giftCardCode: r.giftCard?.code || '',
      giftCardPaymentType: paymentType,
      isPaidGiftCard,
      bookingId: r.bookingId || null,
      customerName,
      experienceName,
      channel: r.channel,
      note: r.note || null,
      osloMonth,
      osloDate,
      osloTime,
      createdAt: new Date(r.createdAt).toISOString(),
      amount,
      vatRatePercent: vatSplit.vatRate,
      netAmount: vatSplit.netAmount,
      vatAmount: vatSplit.vatAmount,
    };

    bucket.redemptions.push(entry);

    if (isPaidGiftCard) {
      bucket.paidRedemptionCount += 1;
      bucket.paidTotalAmount = roundOre(bucket.paidTotalAmount + amount);
      if (vatSplit.vatRate === 0) {
        bucket.revenue0VatBasis = roundOre(bucket.revenue0VatBasis + vatSplit.netAmount);
      } else {
        bucket.revenue12VatBasis = roundOre(bucket.revenue12VatBasis + vatSplit.netAmount);
        bucket.outgoingVat = roundOre(bucket.outgoingVat + vatSplit.vatAmount);
      }
    } else {
      bucket.goodwillRedemptionCount += 1;
      bucket.goodwillTotalAmount = roundOre(bucket.goodwillTotalAmount + amount);
    }
  }

  const months = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  let nextReportNum = 101;
  let totalPaidRedemptionCount = 0;
  let totalPaidRedeemedAmount = 0;
  let totalRevenue0VatBasis = 0;
  let totalRevenue12VatBasis = 0;
  let totalOutgoingVat = 0;
  let totalGoodwillRedemptionCount = 0;
  let totalGoodwillRedeemedAmount = 0;
  let totalSoldPaidCount = 0;
  let totalSoldPaidAmount = 0;

  for (const m of months) {
    if (m.paidRedemptionCount > 0) {
      m.reportNumber = nextReportNum;
      m.reportCode = formatReportCode(nextReportNum);
      nextReportNum += 1;
    }
    totalPaidRedemptionCount += m.paidRedemptionCount;
    totalPaidRedeemedAmount = roundOre(totalPaidRedeemedAmount + m.paidTotalAmount);
    totalRevenue0VatBasis = roundOre(totalRevenue0VatBasis + m.revenue0VatBasis);
    totalRevenue12VatBasis = roundOre(totalRevenue12VatBasis + m.revenue12VatBasis);
    totalOutgoingVat = roundOre(totalOutgoingVat + m.outgoingVat);
    totalGoodwillRedemptionCount += m.goodwillRedemptionCount;
    totalGoodwillRedeemedAmount = roundOre(totalGoodwillRedeemedAmount + m.goodwillTotalAmount);
    totalSoldPaidCount += m.soldPaidCount;
    totalSoldPaidAmount = roundOre(totalSoldPaidAmount + m.soldPaidAmount);
  }

  return {
    months,
    summary: {
      totalMonthsWithPaidRedemptions: nextReportNum - 101,
      totalPaidRedemptionCount,
      totalPaidRedeemedAmount,
      totalRevenue0VatBasis,
      totalRevenue12VatBasis,
      totalOutgoingVat,
      totalGoodwillRedemptionCount,
      totalGoodwillRedeemedAmount,
      totalSoldPaidCount,
      totalSoldPaidAmount,
    },
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatNokCsv(value: number): string {
  return Number(value || 0).toFixed(2).replace('.', ',');
}

export function generateGiftCardMonthlySummaryCsv(report: GiftCardMonthlyReport): string {
  const headers = [
    'Rapportnr.',
    'Måned (Oslo)',
    'Bilagsdato (månedslutt)',
    'Antall betalte innløsninger',
    'Innløst 0 % MVA (NOK)',
    'MVA-pliktig grunnlag 12 % (NOK)',
    'Utgående MVA 12 % (NOK)',
    'Sum innløst inkl. MVA (NOK)',
    'Goodwill innløsninger (antall)',
    'Goodwill beløp (NOK, ikke inntekt)',
    'Solgte betalte gavekort i måneden (antall)',
    'Solgte betalte gavekort 0 % MVA (NOK)',
  ];

  const rows = report.months.map((m) => [
    m.reportCode || '-',
    m.month,
    m.periodEndDate,
    m.paidRedemptionCount,
    formatNokCsv(m.revenue0VatBasis),
    formatNokCsv(m.revenue12VatBasis),
    formatNokCsv(m.outgoingVat),
    formatNokCsv(m.paidTotalAmount),
    m.goodwillRedemptionCount,
    formatNokCsv(m.goodwillTotalAmount),
    m.soldPaidCount,
    formatNokCsv(m.soldPaidAmount),
  ]);

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(';'));
  return '\uFEFF' + lines.join('\r\n');
}

export function generateGiftCardRedemptionsCsv(
  report: GiftCardMonthlyReport,
  targetMonth?: string | null
): string {
  const headers = [
    'Rapportnr.',
    'Måned',
    'Dato (Oslo)',
    'Klokkeslett (Oslo)',
    'Gavekortkode',
    'Betalingstype',
    'Avgiftspliktig',
    'Kunde',
    'Opplevelse / Merknad',
    'MVA-sats (%)',
    'Grunnlag (NOK)',
    'Utgående MVA (NOK)',
    'Innløst beløp inkl. MVA (NOK)',
    'Booking ID',
  ];

  const sourceMonths = targetMonth
    ? report.months.filter((m) => m.month === targetMonth)
    : report.months;

  const rows: (string | number)[][] = [];
  for (const m of sourceMonths) {
    for (const r of m.redemptions) {
      rows.push([
        m.reportCode || '-',
        m.month,
        r.osloDate,
        r.osloTime,
        r.giftCardCode,
        r.giftCardPaymentType,
        r.isPaidGiftCard ? 'JA' : 'NEI (Goodwill)',
        r.customerName,
        r.note ? `${r.experienceName} · ${r.note}` : r.experienceName,
        r.vatRatePercent,
        formatNokCsv(r.netAmount),
        formatNokCsv(r.vatAmount),
        formatNokCsv(r.amount),
        r.bookingId || '',
      ]);
    }
  }

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(';'));
  return '\uFEFF' + lines.join('\r\n');
}
