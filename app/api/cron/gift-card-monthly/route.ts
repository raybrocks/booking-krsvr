import { NextResponse } from 'next/server';
import { dispatchPendingGiftCardMonthsForCron } from '@/lib/giftcard-monthly-dispatch';

export const dynamic = 'force-dynamic';

/**
 * Month-end Vercel Cron (`15 1 1 * *` UTC = 02:15 CET / 03:15 CEST on the 1st of each month)
 * Automatically sends a monthly PDF voucher of paid gift card redemptions for closed Oslo months
 * to `StoreSettings.voucherEmail` — ONLY when paid redemptions occurred in that month.
 */
export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    const summary = await dispatchPendingGiftCardMonthsForCron();
    return NextResponse.json({
      success: true,
      ...summary,
    });
  } catch (error: any) {
    console.error('Error in gift-card-monthly cron:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
