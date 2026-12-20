import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaffAuth } from '@/lib/admin-auth';
import { syncTournamentLinkedBooking } from '@/lib/tournament-service';
import {
  calculateTournamentTeamPrice,
  normalizeAndValidateBirthYears,
  TOURNAMENT_STATUSES,
  type TournamentRegistrationStatus,
} from '@/lib/tournaments';

const VALID_REG_STATUSES = new Set<TournamentRegistrationStatus>([
  'pending_payment',
  'confirmed',
  'waitlist',
  'cancelled',
]);

// Unused import prevention — keep schema values consistent
void TOURNAMENT_STATUSES;

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; regId: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id, regId } = await params;

  try {
    const reg = await prisma.tournamentRegistration.findFirst({
      where: { id: regId, tournamentId: id },
      include: { tournament: true },
    });

    if (!reg) {
      return NextResponse.json({ error: 'Lagpåmelding ikke funnet' }, { status: 404 });
    }

    const body = await req.json();

    // 0. Resend confirmation email manually from admin
    if (body?.resendConfirmation === true) {
      const { sendTournamentRegistrationEmail } = await import('@/lib/email');
      await sendTournamentRegistrationEmail(reg.captainEmail, {
        registrationId: reg.id,
        manageToken: reg.manageToken,
        captainName: reg.captainName,
        tournamentTitle: reg.tournament.title,
        date: reg.tournament.date,
        time: reg.tournament.time,
        duration: reg.tournament.duration,
        teamName: reg.teamName,
        players: reg.players,
        playerNames: reg.playerNames,
        status: reg.status === 'waitlist' ? 'waitlist' : 'confirmed',
        paymentType: reg.paymentType,
        totalPrice: reg.totalPrice,
        amountPaid: reg.amountPaid,
        isPaid: reg.isPaid,
      });
      return NextResponse.json({ success: true, registration: reg });
    }

    // 1. Operational terminal payment marker (NEVER writes to Receipt accounting ledger)
    if (body?.markTerminalPaid === true) {
      if (reg.status === 'cancelled') {
        return NextResponse.json(
          { error: 'Kan ikke markere et avmeldt lag som betalt.' },
          { status: 400 }
        );
      }

      const updated = await prisma.tournamentRegistration.update({
        where: { id: reg.id },
        data: {
          amountPaid: reg.totalPrice,
          isPaid: true,
          paidAt: reg.paidAt || new Date(),
          paymentType: reg.paymentType === 'vipps' ? 'vipps' : 'terminal',
          status: reg.status === 'pending_payment' ? 'confirmed' : reg.status,
        },
      });

      if (updated.status === 'confirmed') {
        await syncTournamentLinkedBooking(reg.tournamentId);
      }

      return NextResponse.json({ success: true, registration: updated });
    }

    // 2. General registration edits (teamName, players, playerNames, captain details, status)
    const nextTeamName =
      typeof body.teamName === 'string' && body.teamName.trim()
        ? body.teamName.trim().slice(0, 50)
        : reg.teamName;

    if (nextTeamName.toLowerCase() !== reg.teamName.trim().toLowerCase()) {
      const collision = await prisma.tournamentRegistration.findFirst({
        where: {
          tournamentId: reg.tournamentId,
          id: { not: reg.id },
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

    let nextPlayers = reg.players;
    let nextTotalPrice = reg.totalPrice;

    if (body.players !== undefined) {
      const parsedPlayers = Math.round(Number(body.players));
      if (!Number.isInteger(parsedPlayers) || parsedPlayers < 1 || parsedPlayers > 12) {
        return NextResponse.json(
          { error: 'Antall spillere må være mellom 1 og 12.' },
          { status: 400 }
        );
      }
      nextPlayers = parsedPlayers;
      if (body.recalculatePrice !== false && !reg.isPaid) {
        nextTotalPrice = calculateTournamentTeamPrice(
          reg.tournament.pricingMode,
          reg.tournament.priceAmount,
          nextPlayers
        );
      }
    }

    if (body.totalPrice !== undefined && Number.isFinite(Number(body.totalPrice))) {
      nextTotalPrice = Math.max(0, Math.round(Number(body.totalPrice)));
    }

    const rawNames = Array.isArray(body.playerNames) ? body.playerNames : reg.playerNames;
    const nextPlayerNames = Array.from({ length: nextPlayers }, (_, idx) =>
      typeof rawNames[idx] === 'string' ? rawNames[idx].trim().slice(0, 60) : ''
    );

    const birthYearsResult = normalizeAndValidateBirthYears(
      body.playerBirthYears !== undefined
        ? body.playerBirthYears
        : reg.playerBirthYears,
      nextPlayers,
      nextPlayerNames,
      { requireWhenNamed: false }
    );
    if (!birthYearsResult.ok) {
      return NextResponse.json({ error: birthYearsResult.error }, { status: 400 });
    }
    const nextBirthYears = birthYearsResult.data;

    let nextStatus = reg.status as TournamentRegistrationStatus;
    if (typeof body.status === 'string') {
      const candidate = body.status.trim() as TournamentRegistrationStatus;
      if (!VALID_REG_STATUSES.has(candidate)) {
        return NextResponse.json({ error: 'Ugyldig påmeldingsstatus.' }, { status: 400 });
      }
      if (
        candidate === 'confirmed' &&
        reg.status !== 'confirmed' &&
        !Boolean(body.allowExceedMax)
      ) {
        const currentConfirmedCount = await prisma.tournamentRegistration.count({
          where: {
            tournamentId: reg.tournamentId,
            status: 'confirmed',
            id: { not: reg.id },
          },
        });
        if (currentConfirmedCount >= reg.tournament.maxTeams) {
          return NextResponse.json(
            {
              error: `Turneringen har allerede ${currentConfirmedCount}/${reg.tournament.maxTeams} bekreftede lag. Send allowExceedMax: true for å bekrefte ekstra lag.`,
              requiresOverride: true,
            },
            { status: 409 }
          );
        }
      }
      nextStatus = candidate;
    }

    const updated = await prisma.tournamentRegistration.update({
      where: { id: reg.id },
      data: {
        teamName: nextTeamName,
        players: nextPlayers,
        playerNames: nextPlayerNames,
        playerBirthYears: nextBirthYears,
        captainName:
          typeof body.captainName === 'string' && body.captainName.trim()
            ? body.captainName.trim()
            : reg.captainName,
        captainEmail:
          typeof body.captainEmail === 'string' && body.captainEmail.trim()
            ? body.captainEmail.trim().toLowerCase()
            : reg.captainEmail,
        captainPhone:
          typeof body.captainPhone === 'string'
            ? body.captainPhone.trim()
            : reg.captainPhone,
        note:
          body.note !== undefined
            ? typeof body.note === 'string' && body.note.trim()
              ? body.note.trim().slice(0, 500)
              : null
            : reg.note,
        totalPrice: nextTotalPrice,
        status: nextStatus,
      },
    });

    await syncTournamentLinkedBooking(reg.tournamentId);

    if (reg.status !== 'confirmed' && nextStatus === 'confirmed') {
      try {
        const { sendTournamentRegistrationEmail } = await import('@/lib/email');
        await sendTournamentRegistrationEmail(updated.captainEmail, {
          registrationId: updated.id,
          manageToken: updated.manageToken,
          captainName: updated.captainName,
          tournamentTitle: reg.tournament.title,
          date: reg.tournament.date,
          time: reg.tournament.time,
          duration: reg.tournament.duration,
          teamName: updated.teamName,
          players: updated.players,
          playerNames: updated.playerNames,
          status: 'confirmed',
          paymentType: updated.paymentType,
          totalPrice: updated.totalPrice,
          amountPaid: updated.amountPaid,
          isPaid: updated.isPaid,
        });
      } catch (emailErr) {
        console.error('Failed to send promotion confirmation email:', emailErr);
      }
    } else if (reg.status !== 'cancelled' && nextStatus === 'cancelled') {
      try {
        const { sendTournamentCancellationEmail } = await import('@/lib/email');
        await sendTournamentCancellationEmail(updated.captainEmail, {
          captainName: updated.captainName,
          tournamentTitle: reg.tournament.title,
          teamName: updated.teamName,
          date: reg.tournament.date,
          time: reg.tournament.time,
        });
      } catch (emailErr) {
        console.error('Failed to send admin cancellation email:', emailErr);
      }
    }

    return NextResponse.json({ success: true, registration: updated });
  } catch (error) {
    console.error('Failed to update tournament registration in admin:', error);
    return NextResponse.json(
      { error: 'Kunne ikke oppdatere lagpåmelding' },
      { status: 500 }
    );
  }
}
