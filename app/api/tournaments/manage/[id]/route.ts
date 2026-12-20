import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendAdminPushNotification } from '@/lib/push';
import { syncTournamentLinkedBooking } from '@/lib/tournament-service';
import {
  calculateTournamentTeamPrice,
  canCaptainSelfManageCancellation,
  normalizeAndValidateBirthYears,
} from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

function tokensMatch(expected: string | null | undefined, provided: string | null): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getToken(req: NextRequest): string | null {
  return (
    req.nextUrl.searchParams.get('token')?.trim() ||
    req.headers.get('x-manage-token')?.trim() ||
    null
  );
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const token = getToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Mangler tilgangstoken' }, { status: 401 });
    }

    const registration = await prisma.tournamentRegistration.findUnique({
      where: { id },
      include: {
        tournament: {
          include: {
            experience: { select: { id: true, name: true, nameEn: true } },
          },
        },
      },
    });

    if (!registration) {
      return NextResponse.json({ error: 'Påmelding ikke funnet' }, { status: 404 });
    }

    if (!tokensMatch(registration.manageToken, token)) {
      return NextResponse.json({ error: 'Ugyldig lenke eller token' }, { status: 403 });
    }

    const canCancel =
      registration.status !== 'cancelled' &&
      !registration.isPaid &&
      registration.paymentType !== 'vipps' &&
      canCaptainSelfManageCancellation(
        registration.tournament.date,
        registration.tournament.time
      );

    const canChangePlayers =
      registration.status !== 'cancelled' &&
      !registration.isPaid &&
      registration.paymentType !== 'vipps';

    return NextResponse.json({
      registration: {
        id: registration.id,
        teamName: registration.teamName,
        players: registration.players,
        playerNames: registration.playerNames,
        playerBirthYears: registration.playerBirthYears || [],
        captainName: registration.captainName,
        captainEmail: registration.captainEmail,
        captainPhone: registration.captainPhone,
        note: registration.note,
        status: registration.status,
        paymentType: registration.paymentType,
        totalPrice: registration.totalPrice,
        amountPaid: registration.amountPaid,
        isPaid: registration.isPaid,
      },
      tournament: {
        id: registration.tournament.id,
        slug: registration.tournament.slug,
        title: registration.tournament.title,
        subtitle: registration.tournament.subtitle,
        date: registration.tournament.date,
        time: registration.tournament.time,
        duration: registration.tournament.duration,
        experienceName: registration.tournament.experience?.name || 'Tactical Arena',
        minPlayersPerTeam: registration.tournament.minPlayersPerTeam,
        maxPlayersPerTeam: registration.tournament.maxPlayersPerTeam,
        pricingMode: registration.tournament.pricingMode,
        priceAmount: registration.tournament.priceAmount,
        status: registration.tournament.status,
      },
      canCancel,
      canChangePlayers,
      isVippsPaid: Boolean(registration.isPaid && registration.paymentType === 'vipps'),
    });
  } catch (error) {
    console.error('Failed to fetch tournament manage registration:', error);
    return NextResponse.json({ error: 'Kunne ikke hente lagpåmelding' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const token = getToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Mangler tilgangstoken' }, { status: 401 });
    }

    const registration = await prisma.tournamentRegistration.findUnique({
      where: { id },
      include: { tournament: true },
    });

    if (!registration) {
      return NextResponse.json({ error: 'Påmelding ikke funnet' }, { status: 404 });
    }

    if (!tokensMatch(registration.manageToken, token)) {
      return NextResponse.json({ error: 'Ugyldig lenke eller token' }, { status: 403 });
    }

    if (registration.status === 'cancelled') {
      return NextResponse.json(
        { error: 'Denne påmeldingen er avmeldt og kan ikke endres.' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const nextTeamName =
      typeof body.teamName === 'string' ? body.teamName.trim() : registration.teamName;
    if (nextTeamName.length < 2 || nextTeamName.length > 50) {
      return NextResponse.json(
        { error: 'Lagnavn må være mellom 2 og 50 tegn.' },
        { status: 400 }
      );
    }

    // Check unique team name among active registrations in the same tournament
    if (nextTeamName.toLowerCase() !== registration.teamName.trim().toLowerCase()) {
      const collision = await prisma.tournamentRegistration.findFirst({
        where: {
          tournamentId: registration.tournamentId,
          id: { not: registration.id },
          status: { in: ['confirmed', 'pending_payment', 'waitlist'] },
          teamName: { equals: nextTeamName, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (collision) {
        return NextResponse.json(
          { error: `Lagnavnet «${nextTeamName}» er allerede i bruk i denne turneringen.` },
          { status: 409 }
        );
      }
    }

    let nextPlayers = registration.players;
    let nextTotalPrice = registration.totalPrice;

    if (body.players !== undefined && Number(body.players) !== registration.players) {
      if (registration.isPaid || registration.paymentType === 'vipps') {
        return NextResponse.json(
          {
            error:
              'Antall spillere kan ikke endres her fordi laget er betalt med Vipps. Kontakt arenaen for endring.',
          },
          { status: 400 }
        );
      }
      const requestedPlayers = Math.round(Number(body.players));
      if (
        !Number.isInteger(requestedPlayers) ||
        requestedPlayers < registration.tournament.minPlayersPerTeam ||
        requestedPlayers > registration.tournament.maxPlayersPerTeam
      ) {
        return NextResponse.json(
          {
            error:
              registration.tournament.minPlayersPerTeam ===
              registration.tournament.maxPlayersPerTeam
                ? `Antall spillere må være ${registration.tournament.minPlayersPerTeam}.`
                : `Antall spillere må være mellom ${registration.tournament.minPlayersPerTeam} og ${registration.tournament.maxPlayersPerTeam}.`,
          },
          { status: 400 }
        );
      }
      nextPlayers = requestedPlayers;
      nextTotalPrice = calculateTournamentTeamPrice(
        registration.tournament.pricingMode,
        registration.tournament.priceAmount,
        nextPlayers
      );
    }

    const rawNames = Array.isArray(body.playerNames)
      ? body.playerNames
      : registration.playerNames;
    const nextPlayerNames = Array.from({ length: nextPlayers }, (_, idx) =>
      typeof rawNames[idx] === 'string' ? rawNames[idx].trim().slice(0, 60) : ''
    );

    const birthYearsResult = normalizeAndValidateBirthYears(
      body.playerBirthYears !== undefined
        ? body.playerBirthYears
        : registration.playerBirthYears,
      nextPlayers,
      nextPlayerNames,
      { requireWhenNamed: true }
    );
    if (!birthYearsResult.ok) {
      return NextResponse.json({ error: birthYearsResult.error }, { status: 400 });
    }
    const nextBirthYears = birthYearsResult.data;

    const updated = await prisma.tournamentRegistration.update({
      where: { id: registration.id },
      data: {
        teamName: nextTeamName,
        players: nextPlayers,
        playerNames: nextPlayerNames,
        playerBirthYears: nextBirthYears,
        totalPrice: nextTotalPrice,
        note:
          body.note !== undefined
            ? typeof body.note === 'string' && body.note.trim()
              ? body.note.trim().slice(0, 500)
              : null
            : registration.note,
      },
    });

    if (updated.status === 'confirmed') {
      await syncTournamentLinkedBooking(registration.tournamentId);
    }

    return NextResponse.json({
      success: true,
      registration: {
        id: updated.id,
        teamName: updated.teamName,
        players: updated.players,
        playerNames: updated.playerNames,
        playerBirthYears: updated.playerBirthYears,
        note: updated.note,
        totalPrice: updated.totalPrice,
      },
    });
  } catch (error) {
    console.error('Failed to update tournament registration:', error);
    return NextResponse.json({ error: 'Kunne ikke lagre endringer' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const token = getToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Mangler tilgangstoken' }, { status: 401 });
    }

    const registration = await prisma.tournamentRegistration.findUnique({
      where: { id },
      include: { tournament: true },
    });

    if (!registration) {
      return NextResponse.json({ error: 'Påmelding ikke funnet' }, { status: 404 });
    }

    if (!tokensMatch(registration.manageToken, token)) {
      return NextResponse.json({ error: 'Ugyldig lenke eller token' }, { status: 403 });
    }

    if (registration.status === 'cancelled') {
      return NextResponse.json({ success: true, alreadyCancelled: true });
    }

    if (registration.isPaid && registration.paymentType === 'vipps') {
      return NextResponse.json(
        {
          error:
            'Laget er forhåndsbetalt med Vipps. Ta kontakt med post@krsvr.no eller +47 40 82 83 02 for avmelding og refusjon.',
        },
        { status: 400 }
      );
    }

    if (
      !canCaptainSelfManageCancellation(
        registration.tournament.date,
        registration.tournament.time
      )
    ) {
      return NextResponse.json(
        {
          error:
            'Selvbetjent avmelding må skje minst 48 timer før turneringsstart. Ta kontakt med arenaen på +47 40 82 83 02.',
        },
        { status: 400 }
      );
    }

    await prisma.tournamentRegistration.update({
      where: { id: registration.id },
      data: { status: 'cancelled' },
    });

    if (registration.status === 'confirmed') {
      await syncTournamentLinkedBooking(registration.tournamentId);
    }

    try {
      const { sendTournamentCancellationEmail } = await import('@/lib/email');
      await sendTournamentCancellationEmail(registration.captainEmail, {
        captainName: registration.captainName,
        tournamentTitle: registration.tournament.title,
        teamName: registration.teamName,
        date: registration.tournament.date,
        time: registration.tournament.time,
      });
    } catch (emailErr) {
      console.error('Failed to send tournament cancellation email:', emailErr);
    }

    try {
      await sendAdminPushNotification({
        title: `Lag avmeldt: ${registration.teamName}`,
        body: `${registration.tournament.title} · Avmeldt av lagkaptein`,
        url: '/admin?tab=tournaments',
        tag: `tournament-cancel-${registration.id}`,
      });
    } catch (pushErr) {
      console.error('Failed to send push on captain tournament cancellation:', pushErr);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to cancel tournament registration:', error);
    return NextResponse.json({ error: 'Kunne ikke melde av laget' }, { status: 500 });
  }
}
