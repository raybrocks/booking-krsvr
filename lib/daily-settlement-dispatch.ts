import { prisma } from '@/lib/prisma';
import {
  buildDailySettlementReport,
  getEnrichedAccountingReceipts,
  type DailySettlementDay,
} from '@/lib/receipts';
import { getStoreSettings, isValidIsoDate } from '@/lib/store-settings';
import { getTodayOslo } from '@/lib/settings';
import { generateDailySettlementPdfBuffer } from '@/lib/daily-settlement-pdf';
import {
  sendDailySettlementAdminAlertEmail,
  sendDailySettlementVoucherEmail,
} from '@/lib/email';
import {
  bookVippsDailySettlementInFiken,
  getFikenCompanySlug,
  isFikenConfigured,
} from '@/lib/fiken';

/**
 * Automated nightly Vercel Cron only auto-processes days from this date onward,
 * keeping historical settlements under explicit staged approval.
 */
export const AUTO_CRON_START_DATE = '2026-11-16';

export interface DispatchSingleResult {
  date: string;
  settlementCode: string;
  status: 'sent' | 'skipped' | 'failed';
  mode?: 'fiken_api' | 'inbox_email';
  fikenSaleId?: string | null;
  alreadyExistedInFiken?: boolean;
  recipientEmail?: string;
  resendEmailId?: string | null;
  reason?: string;
}

async function upsertDispatchRecord(params: {
  day: DailySettlementDay;
  recipientEmail: string;
  resendEmailId: string | null;
  status: 'sent' | 'failed';
  errorMessage: string | null;
}) {
  const { day, recipientEmail, resendEmailId, status, errorMessage } = params;
  const payload = {
    settlementNumber: day.settlementNumber,
    settlementCode: day.settlementCode,
    firstReceiptNumber: day.firstReceiptNumber,
    lastReceiptNumber: day.lastReceiptNumber,
    receiptCount: day.receiptCount,
    netTurnover: day.netTurnover,
    outgoingVat: day.outgoingVat,
    vippsFee: day.vippsFee,
    recipientEmail,
    resendEmailId,
    status,
    errorMessage,
    ...(status === 'sent' ? { sentAt: new Date() } : {}),
  };

  await prisma.dailySettlementDispatch.upsert({
    where: { settlementDate: day.date },
    update: payload,
    create: {
      settlementDate: day.date,
      ...payload,
    },
  });
}

export async function dispatchDailySettlement(params: {
  date: string;
  forceResend?: boolean;
  recipientOverride?: string;
}): Promise<DispatchSingleResult> {
  const { date, forceResend = false, recipientOverride } = params;

  if (!isValidIsoDate(date)) {
    return {
      date,
      settlementCode: '',
      status: 'failed',
      reason: 'Ugyldig datoformat (bruk ÅÅÅÅ-MM-DD)',
    };
  }

  const [storeSettings, receiptsAsc, existingDispatch] = await Promise.all([
    getStoreSettings(),
    getEnrichedAccountingReceipts({ order: 'asc' }),
    prisma.dailySettlementDispatch.findUnique({
      where: { settlementDate: date },
    }),
  ]);

  const report = buildDailySettlementReport(receiptsAsc);
  const day: DailySettlementDay | undefined = report.days.find((d) => d.date === date);

  if (!day) {
    return {
      date,
      settlementCode: '',
      status: 'failed',
      reason: `Fant ingen bokføringsbilag på dato ${date}`,
    };
  }

  if (existingDispatch?.status === 'sent' && !forceResend) {
    const wasBookedViaFiken =
      String(existingDispatch.recipientEmail || '').startsWith('fiken-api:') ||
      String(existingDispatch.resendEmailId || '').startsWith('fiken-sale:');
    return {
      date,
      settlementCode: day.settlementCode,
      status: 'skipped',
      mode: wasBookedViaFiken ? 'fiken_api' : 'inbox_email',
      recipientEmail: existingDispatch.recipientEmail,
      resendEmailId: existingDispatch.resendEmailId,
      reason: wasBookedViaFiken
        ? 'Allerede bokført i Fiken'
        : 'Allerede sendt til bilags-e-post',
    };
  }

  const pdfBuffer = await generateDailySettlementPdfBuffer(day, storeSettings);
  const useFikenApi = isFikenConfigured() && !recipientOverride;

  // Branch A: Normal positive day via Fiken API v2 (books sale + attaches PDF, silent on success)
  if (useFikenApi && Number(day.netTurnover) > 0) {
    const companySlug = getFikenCompanySlug();
    try {
      const fikenResult = await bookVippsDailySettlementInFiken({ day, pdfBuffer });
      const recipientTag = `fiken-api:${fikenResult.companySlug}`;
      const saleTag = `fiken-sale:${fikenResult.saleId}`;

      await upsertDispatchRecord({
        day,
        recipientEmail: recipientTag,
        resendEmailId: saleTag,
        status: 'sent',
        errorMessage: null,
      });

      return {
        date,
        settlementCode: day.settlementCode,
        status: 'sent',
        mode: 'fiken_api',
        fikenSaleId: fikenResult.saleId,
        alreadyExistedInFiken: fikenResult.alreadyExisted,
        recipientEmail: recipientTag,
        resendEmailId: saleTag,
      };
    } catch (err: any) {
      const errMsg = err?.message || 'Ukjent feil mot Fiken API v2';
      await upsertDispatchRecord({
        day,
        recipientEmail: `fiken-api:${companySlug}`,
        resendEmailId: null,
        status: 'failed',
        errorMessage: errMsg,
      });

      await sendDailySettlementAdminAlertEmail({
        kind: 'fiken_error',
        day,
        reason: `Automatisk bokføring via Fiken API feilet: ${errMsg}. Systemet vil forsøke på nytt ved neste nattlige kjøring, eller du kan bokføre manuelt fra vedlagt PDF.`,
        sentToInbox: false,
        pdfBuffer,
      }).catch((mailErr) => {
        console.error('Failed sending Fiken error admin alert:', mailErr);
      });

      return {
        date,
        settlementCode: day.settlementCode,
        status: 'failed',
        mode: 'fiken_api',
        recipientEmail: `fiken-api:${companySlug}`,
        reason: errMsg,
      };
    }
  }

  // Branch B & C: Special day (netTurnover <= 0) or inbox-email fallback
  const recipient = (recipientOverride || storeSettings.voucherEmail || '').trim();
  const hasValidInbox = Boolean(recipient && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient));

  let sendResult: { id: string | null; error: string | null } = {
    id: null,
    error: hasValidInbox ? null : 'Mangler gyldig e-postadresse for bilag i Innstillinger',
  };

  if (hasValidInbox) {
    sendResult = await sendDailySettlementVoucherEmail({
      to: recipient,
      day,
      pdfBuffer,
    });
  }

  if (useFikenApi && Number(day.netTurnover) <= 0) {
    const specialReason =
      Number(day.netTurnover) < 0
        ? 'Ren refusjonsdag (negativ dagsum) krever manuell kreditnota / registrering i Fiken.'
        : 'Dagsoppgjør med 0,00 kr netto (salg og full refusjon samme dag) må arkiveres i Fiken Dokumenter.';

    await sendDailySettlementAdminAlertEmail({
      kind: 'special_day',
      day,
      reason: specialReason,
      sentToInbox: hasValidInbox && !sendResult.error,
      inboxEmail: hasValidInbox ? recipient : null,
      pdfBuffer,
    }).catch((mailErr) => {
      console.error('Failed sending special-day admin alert:', mailErr);
    });
  }

  if (sendResult.error) {
    await upsertDispatchRecord({
      day,
      recipientEmail: recipient || `fiken-api:${getFikenCompanySlug()}`,
      resendEmailId: null,
      status: 'failed',
      errorMessage: sendResult.error,
    });

    return {
      date,
      settlementCode: day.settlementCode,
      status: 'failed',
      mode: 'inbox_email',
      recipientEmail: recipient || undefined,
      reason: sendResult.error,
    };
  }

  await upsertDispatchRecord({
    day,
    recipientEmail: recipient,
    resendEmailId: sendResult.id,
    status: 'sent',
    errorMessage: null,
  });

  return {
    date,
    settlementCode: day.settlementCode,
    status: 'sent',
    mode: 'inbox_email',
    recipientEmail: recipient,
    resendEmailId: sendResult.id,
  };
}

/**
 * Finds all closed Oslo calendar days (`date < todayOslo` and `date >= AUTO_CRON_START_DATE`)
 * that have not yet been successfully booked/dispatched, and processes one day at a time.
 */
export async function dispatchPendingDailySettlementsForCron(): Promise<{
  todayOslo: string;
  startDate: string;
  checkedDays: number;
  results: DispatchSingleResult[];
}> {
  const todayOslo = getTodayOslo();
  const [receiptsAsc, sentDispatches] = await Promise.all([
    getEnrichedAccountingReceipts({ order: 'asc' }),
    prisma.dailySettlementDispatch.findMany({
      where: { status: 'sent' },
      select: { settlementDate: true },
    }),
  ]);

  const sentSet = new Set(sentDispatches.map((d) => d.settlementDate));
  const report = buildDailySettlementReport(receiptsAsc);
  const candidates = report.days.filter(
    (d) =>
      d.date >= AUTO_CRON_START_DATE &&
      d.date < todayOslo &&
      !sentSet.has(d.date)
  );

  const results: DispatchSingleResult[] = [];
  for (const day of candidates) {
    const res = await dispatchDailySettlement({ date: day.date, forceResend: false });
    results.push(res);
  }

  return {
    todayOslo,
    startDate: AUTO_CRON_START_DATE,
    checkedDays: candidates.length,
    results,
  };
}
