import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaffAuth } from '@/lib/admin-auth';
import {
  fetchVippsPayment,
  getVippsAccessToken,
  getVippsConfig,
} from '@/lib/vipps';
import { recordTournamentVippsRefundAtomically } from '@/lib/tournament-service';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; regId: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id, regId } = await params;

  try {
    const reg = await prisma.tournamentRegistration.findFirst({
      where: { id: regId, tournamentId: id },
    });

    if (!reg) {
      return NextResponse.json({ error: 'Lagpåmelding ikke funnet' }, { status: 404 });
    }

    if (reg.paymentType !== 'vipps' || !reg.paymentRef) {
      return NextResponse.json(
        {
          error:
            'Betalinger gjort i kasse/kortterminal skal ikke refunderes gjennom nettbutikkens Vipps-regnskap.',
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawAmount = body?.amount ?? reg.amountPaid;
    const refundAmountNok = Number(rawAmount);

    if (!Number.isFinite(refundAmountNok) || refundAmountNok <= 0) {
      return NextResponse.json({ error: 'Ugyldig refusjonsbeløp.' }, { status: 400 });
    }

    const refundAmountOre = Math.round(refundAmountNok * 100);
    const { baseUrl, subscriptionKey, merchantSerialNumber } = getVippsConfig();
    const accessToken = await getVippsAccessToken();
    const vippsRef = reg.paymentRef;
    const idempotencyKey = `trn-ref-${reg.id.slice(0, 14)}-${Date.now()}`.slice(0, 50);

    const refundResponse = await fetch(
      `${baseUrl}/epayment/v1/payments/${encodeURIComponent(vippsRef)}/refund`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'Ocp-Apim-Subscription-Key': subscriptionKey,
          'Merchant-Serial-Number': merchantSerialNumber,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          modificationAmount: {
            currency: 'NOK',
            value: refundAmountOre,
          },
        }),
      }
    );

    if (!refundResponse.ok) {
      const errText = await refundResponse.text();
      console.error('Tournament Vipps refund error:', errText);
      return NextResponse.json(
        { error: `Vipps feilet: ${errText}` },
        { status: refundResponse.status }
      );
    }

    const postSummary = await fetchVippsPayment(vippsRef, accessToken);
    const result = await recordTournamentVippsRefundAtomically({
      registrationId: reg.id,
      vippsRef,
      capturedOre: postSummary.capturedOre,
      refundedOre:
        postSummary.refundedOre > 0 ? postSummary.refundedOre : refundAmountOre,
    });

    return NextResponse.json({
      success: true,
      message: `Refusjon på ${refundAmountNok} NOK er fullført via Vipps.`,
      receipt: result.createdReceipt,
    });
  } catch (error) {
    console.error('Tournament refund route exception:', error);
    return NextResponse.json(
      { error: 'En feil oppstod ved refusjon via Vipps.' },
      { status: 500 }
    );
  }
}
