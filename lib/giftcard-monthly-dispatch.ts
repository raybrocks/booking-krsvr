import { prisma } from '@/lib/prisma';
import { getStoreSettings } from '@/lib/store-settings';
import {
  getCurrentOsloMonth,
  getMonthlyGiftCardReport,
  isValidIsoMonth,
} from '@/lib/giftcard-monthly';
import { generateGiftCardMonthlyPdfBuffer } from '@/lib/giftcard-monthly-pdf';
import { sendGiftCardMonthlyVoucherEmail } from '@/lib/email';

/**
 * Automated month-end Vercel Cron auto-dispatches completed Oslo months from this month onward,
 * and only when paid gift card redemptions actually occurred (`paidRedemptionCount > 0`).
 */
export const AUTO_GIFT_CARD_CRON_START_MONTH = '2026-11';

export interface GiftCardMonthlyDispatchResult {
  month: string;
  reportCode: string;
  status: 'sent' | 'skipped' | 'failed';
  recipientEmail?: string;
  resendEmailId?: string | null;
  reason?: string;
}

export async function dispatchGiftCardMonthlyReport(params: {
  month: string;
  forceResend?: boolean;
  recipientOverride?: string;
}): Promise<GiftCardMonthlyDispatchResult> {
  const { month, forceResend = false, recipientOverride } = params;

  if (!isValidIsoMonth(month)) {
    return {
      month,
      reportCode: '',
      status: 'failed',
      reason: 'Ugyldig månedsformat (bruk ÅÅÅÅ-MM)',
    };
  }

  const [storeSettings, report, existingDispatch] = await Promise.all([
    getStoreSettings(),
    getMonthlyGiftCardReport(),
    prisma.giftCardMonthlyDispatch.findUnique({
      where: { month },
    }),
  ]);

  const monthData = report.months.find((m) => m.month === month);

  if (!monthData || monthData.paidRedemptionCount === 0 || monthData.paidTotalAmount <= 0) {
    return {
      month,
      reportCode: '',
      status: 'skipped',
      reason: `Ingen betalte gavekortinnløsninger i måned ${month}`,
    };
  }

  if (existingDispatch?.status === 'sent' && !forceResend) {
    return {
      month,
      reportCode: monthData.reportCode,
      status: 'skipped',
      recipientEmail: existingDispatch.recipientEmail,
      resendEmailId: existingDispatch.resendEmailId,
      reason: 'Allerede sendt til bilags-e-post',
    };
  }

  const recipient = (recipientOverride || storeSettings.voucherEmail || '').trim();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return {
      month,
      reportCode: monthData.reportCode,
      status: 'failed',
      reason: 'Mangler gyldig e-postadresse for bilag i Innstillinger',
    };
  }

  const pdfBuffer = await generateGiftCardMonthlyPdfBuffer(monthData, storeSettings);
  const sendResult = await sendGiftCardMonthlyVoucherEmail({
    to: recipient,
    monthData,
    pdfBuffer,
  });

  const sharedPayload = {
    reportNumber: monthData.reportNumber,
    reportCode: monthData.reportCode,
    redemptionCount: monthData.paidRedemptionCount,
    totalRedeemedAmount: monthData.paidTotalAmount,
    revenue0VatBasis: monthData.revenue0VatBasis,
    revenue12VatBasis: monthData.revenue12VatBasis,
    outgoingVat: monthData.outgoingVat,
    recipientEmail: recipient,
  };

  if (sendResult.error) {
    await prisma.giftCardMonthlyDispatch.upsert({
      where: { month },
      update: {
        ...sharedPayload,
        status: 'failed',
        errorMessage: sendResult.error,
      },
      create: {
        month,
        ...sharedPayload,
        status: 'failed',
        errorMessage: sendResult.error,
      },
    });

    return {
      month,
      reportCode: monthData.reportCode,
      status: 'failed',
      recipientEmail: recipient,
      reason: sendResult.error,
    };
  }

  await prisma.giftCardMonthlyDispatch.upsert({
    where: { month },
    update: {
      ...sharedPayload,
      resendEmailId: sendResult.id,
      status: 'sent',
      errorMessage: null,
      sentAt: new Date(),
    },
    create: {
      month,
      ...sharedPayload,
      resendEmailId: sendResult.id,
      status: 'sent',
      errorMessage: null,
      sentAt: new Date(),
    },
  });

  return {
    month,
    reportCode: monthData.reportCode,
    status: 'sent',
    recipientEmail: recipient,
    resendEmailId: sendResult.id,
  };
}

/**
 * Finds all closed Oslo calendar months (`month < currentMonthOslo` and `month >= AUTO_GIFT_CARD_CRON_START_MONTH`)
 * that have paid gift card redemptions (`paidRedemptionCount > 0`) and have not yet been sent.
 */
export async function dispatchPendingGiftCardMonthsForCron(): Promise<{
  currentMonthOslo: string;
  startMonth: string;
  checkedMonths: number;
  results: GiftCardMonthlyDispatchResult[];
}> {
  const currentMonthOslo = getCurrentOsloMonth();
  const [report, sentDispatches] = await Promise.all([
    getMonthlyGiftCardReport(),
    prisma.giftCardMonthlyDispatch.findMany({
      where: { status: 'sent' },
      select: { month: true },
    }),
  ]);

  const sentSet = new Set(sentDispatches.map((d) => d.month));
  const candidates = report.months.filter(
    (m) =>
      m.month >= AUTO_GIFT_CARD_CRON_START_MONTH &&
      m.month < currentMonthOslo &&
      m.paidRedemptionCount > 0 &&
      m.paidTotalAmount > 0 &&
      !sentSet.has(m.month)
  );

  const results: GiftCardMonthlyDispatchResult[] = [];
  for (const monthData of candidates) {
    const res = await dispatchGiftCardMonthlyReport({
      month: monthData.month,
      forceResend: false,
    });
    results.push(res);
  }

  return {
    currentMonthOslo,
    startMonth: AUTO_GIFT_CARD_CRON_START_MONTH,
    checkedMonths: candidates.length,
    results,
  };
}
