import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getStoreSettings } from '@/lib/store-settings';
import {
  generateGiftCardMonthlySummaryCsv,
  generateGiftCardRedemptionsCsv,
  getMonthlyGiftCardReport,
  isValidIsoMonth,
} from '@/lib/giftcard-monthly';
import { generateGiftCardMonthlyPdfBuffer } from '@/lib/giftcard-monthly-pdf';
import { dispatchGiftCardMonthlyReport } from '@/lib/giftcard-monthly-dispatch';

export const dynamic = 'force-dynamic';

/**
 * Monthly gift card redemption report grouped in Europe/Oslo timezone.
 * Supports JSON (default), semicolon-delimited UTF-8 CSV (`?format=csv`),
 * and accounting A4 PDF (`?format=pdf&month=YYYY-MM`).
 */
export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const format = (searchParams.get('format') || 'json').toLowerCase();
    const scope = (searchParams.get('scope') || 'monthly').toLowerCase();
    const monthParam = searchParams.get('month');
    const validMonth = monthParam && isValidIsoMonth(monthParam) ? monthParam : null;

    const [report, dispatches, storeSettings] = await Promise.all([
      getMonthlyGiftCardReport(),
      prisma.giftCardMonthlyDispatch.findMany({
        orderBy: { month: 'asc' },
      }),
      getStoreSettings(),
    ]);

    if (format === 'pdf') {
      if (!validMonth) {
        return NextResponse.json(
          { error: 'Mangler gyldig month-parameter (YYYY-MM) for PDF' },
          { status: 400 }
        );
      }
      const targetMonth = report.months.find((m) => m.month === validMonth);
      if (!targetMonth || targetMonth.paidRedemptionCount === 0) {
        return NextResponse.json(
          { error: `Fant ingen betalte gavekortinnløsninger for måned ${validMonth}` },
          { status: 404 }
        );
      }

      const pdfBuffer = await generateGiftCardMonthlyPdfBuffer(targetMonth, storeSettings);
      const code = targetMonth.reportCode || `MND-${targetMonth.month}`;
      const filename = `Gavekort_Innlosning_${code}_${targetMonth.month}.pdf`;

      return new NextResponse(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (format === 'csv') {
      const wantsRedemptions = scope === 'redemptions' || Boolean(validMonth);
      const csvContent = wantsRedemptions
        ? generateGiftCardRedemptionsCsv(report, validMonth)
        : generateGiftCardMonthlySummaryCsv(report);

      const todayStr = new Date().toISOString().split('T')[0];
      const filename = validMonth
        ? `gavekort-innlosninger-${validMonth}.csv`
        : wantsRedemptions
        ? `gavekort-enkeltinnlosninger-${todayStr}.csv`
        : `gavekort-manedsrapport-${todayStr}.csv`;

      return new NextResponse(csvContent, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const selectedMonth = validMonth
      ? report.months.find((m) => m.month === validMonth) || null
      : null;

    return NextResponse.json({
      ...report,
      dispatches,
      voucherEmail: storeSettings.voucherEmail || null,
      ...(validMonth ? { selectedMonth } : {}),
    });
  } catch (error) {
    console.error('Failed to build monthly gift card report:', error);
    return NextResponse.json(
      { error: 'Kunne ikke generere månedlig gavekortrapport' },
      { status: 500 }
    );
  }
}

/**
 * Manually dispatches (or resends) a monthly gift card redemption PDF to `StoreSettings.voucherEmail`.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const month = typeof body?.month === 'string' ? body.month.trim() : '';
    const forceResend = Boolean(body?.forceResend);

    if (!month) {
      return NextResponse.json({ error: 'Måned mangler (YYYY-MM)' }, { status: 400 });
    }

    const result = await dispatchGiftCardMonthlyReport({ month, forceResend });
    if (result.status === 'failed' || result.status === 'skipped') {
      return NextResponse.json(
        { error: result.reason || 'Sending feilet eller hoppet over', result },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error('POST /api/admin/gift-cards/monthly-summary error:', error);
    return NextResponse.json(
      { error: error?.message || 'Kunne ikke sende gavekortrapport' },
      { status: 500 }
    );
  }
}
