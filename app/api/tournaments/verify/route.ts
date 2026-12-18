import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ensureVippsCaptured, getVippsAccessToken } from '@/lib/vipps';
import { confirmPaidTournamentRegistrationAtomically } from '@/lib/tournament-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const ref = req.nextUrl.searchParams.get('ref')?.trim();
    if (!ref) {
      return NextResponse.json({ error: 'Mangler referanse' }, { status: 400 });
    }

    const registration = await prisma.tournamentRegistration.findFirst({
      where: {
        OR: [{ id: ref }, { paymentRef: ref }, { paymentRef: `TRN-${ref}` }],
      },
      include: {
        tournament: {
          select: {
            id: true,
            slug: true,
            title: true,
            date: true,
            time: true,
            duration: true,
          },
        },
      },
    });

    if (!registration) {
      return NextResponse.json({ error: 'Påmelding ikke funnet' }, { status: 404 });
    }

    const sanitizeResult = (reg: typeof registration) => ({
      id: reg.id,
      teamName: reg.teamName,
      players: reg.players,
      playerNames: reg.playerNames,
      status: reg.status,
      paymentType: reg.paymentType,
      totalPrice: reg.totalPrice,
      amountPaid: reg.amountPaid,
      isPaid: reg.isPaid,
      manageToken: reg.manageToken,
      tournament: reg.tournament,
    });

    if (registration.status === 'confirmed' && registration.isPaid) {
      return NextResponse.json({
        success: true,
        alreadyConfirmed: true,
        registration: sanitizeResult(registration),
      });
    }

    const vippsRef = registration.paymentRef || `TRN-${registration.id}`;
    const accessToken = await getVippsAccessToken();
    const summary = await ensureVippsCaptured(vippsRef, accessToken);

    if (summary.capturedOre > 0) {
      const { registration: confirmed } = await confirmPaidTournamentRegistrationAtomically({
        registrationId: registration.id,
        vippsRef,
        capturedOre: summary.capturedOre,
        netCapturedOre: summary.netCapturedOre,
      });

      return NextResponse.json({
        success: true,
        registration: {
          id: confirmed.id,
          teamName: confirmed.teamName,
          players: confirmed.players,
          playerNames: confirmed.playerNames,
          status: confirmed.status,
          paymentType: confirmed.paymentType,
          totalPrice: confirmed.totalPrice,
          amountPaid: confirmed.amountPaid,
          isPaid: confirmed.isPaid,
          manageToken: confirmed.manageToken,
          tournament: {
            id: confirmed.tournament.id,
            slug: confirmed.tournament.slug,
            title: confirmed.tournament.title,
            date: confirmed.tournament.date,
            time: confirmed.tournament.time,
            duration: confirmed.tournament.duration,
          },
        },
      });
    }

    return NextResponse.json(
      {
        success: false,
        status: summary.normalizedStatus,
        error: `Betalingen kunne ikke bekreftes. Vipps-status er: ${summary.normalizedStatus}`,
      },
      { status: 400 }
    );
  } catch (error) {
    console.error('Tournament verify error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke verifisere betalingen' },
      { status: 500 }
    );
  }
}
