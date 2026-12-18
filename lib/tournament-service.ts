import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { clampBookingDuration } from '@/lib/booking-duration';
import { sendAdminPushNotification } from '@/lib/push';
import { computeReceiptVat, getStoreSettings, resolveEffectiveVatRate } from '@/lib/store-settings';
import { TACTICAL_ARENA_EXPERIENCE_ID, type PlayerTeamsConfig } from '@/lib/tactical-arena';
import { buildLinkedBookingTeamsPayload } from '@/lib/tournaments';

/**
 * Resolves a valid Experience.id for a tournament, preferring the requested ID,
 * falling back to Tactical Arena, or ensuring the fallback manual arrangement row exists.
 */
export async function resolveTournamentExperienceId(requestedId?: string | null): Promise<string> {
  const cleanId = (requestedId || '').trim();
  if (cleanId) {
    const exact = await prisma.experience.findUnique({
      where: { id: cleanId },
      select: { id: true },
    });
    if (exact) return exact.id;
  }

  const tactical = await prisma.experience.findFirst({
    where: {
      OR: [
        { id: TACTICAL_ARENA_EXPERIENCE_ID },
        { id: 'tactical-arena' },
        { name: { contains: 'Tactical Arena', mode: 'insensitive' } },
      ],
    },
    select: { id: true },
  });
  if (tactical) return tactical.id;

  const fallback = await prisma.experience.upsert({
    where: { id: 'arrangement' },
    update: {},
    create: {
      id: 'arrangement',
      name: 'Arrangement',
      shortDescription: 'Arrangement i regi av KRS VR Arena',
      type: 'Arrangement',
      isActive: false,
      maxPlayers: 64,
    },
    select: { id: true },
  });

  return fallback.id;
}

/**
 * Keeps the tournament's linked master Booking synchronized with confirmed teams and schedule.
 * - Blocks the calendar slot via Booking (date, time, duration).
 * - Feeds Session Planner, XRcade JSON, and Schedule/Roster PDFs via playerNames + playerTeams.
 * - Always keeps totalPrice = 0 on the linked Booking so revenue is never double-counted.
 */
export async function syncTournamentLinkedBooking(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      registrations: {
        where: { status: 'confirmed' },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!tournament) return null;

  if (tournament.status === 'cancelled') {
    if (tournament.bookingId) {
      await prisma.booking.updateMany({
        where: { id: tournament.bookingId },
        data: { status: 'cancelled' },
      });
    }
    return null;
  }

  // While still draft without a linked booking, don't block the public calendar prematurely.
  if (tournament.status === 'draft' && !tournament.bookingId) {
    return null;
  }

  const existingBooking = tournament.bookingId
    ? await prisma.booking.findUnique({ where: { id: tournament.bookingId } })
    : null;

  const syncPayload = buildLinkedBookingTeamsPayload(
    tournament.registrations,
    (existingBooking?.playerTeams as PlayerTeamsConfig | null) ?? null
  );

  const safePlayers = Math.max(1, syncPayload.totalPlayers);
  const safeDuration = clampBookingDuration(tournament.duration);
  const targetBookingStatus = tournament.status === 'draft' ? 'cancelled' : 'confirmed';

  // Free cancelled collision on the target (experienceId, date, time) unique key if needed
  const slotOccupant = await prisma.booking.findUnique({
    where: {
      experienceId_date_time: {
        experienceId: tournament.experienceId,
        date: tournament.date,
        time: tournament.time,
      },
    },
  });

  if (slotOccupant && slotOccupant.id !== existingBooking?.id) {
    const st = (slotOccupant.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'terminated') {
      const hasFinancialHistory = await prisma.receipt.findFirst({
        where: {
          bookingId: slotOccupant.id,
          status: { in: ['CAPTURED', 'REFUNDED'] },
        },
      });
      if (hasFinancialHistory || (slotOccupant.amountPaid || 0) > 0) {
        await prisma.booking.update({
          where: { id: slotOccupant.id },
          data: { time: `${slotOccupant.time} (kansellert-${slotOccupant.id.slice(-4)})` },
        });
      } else {
        await prisma.booking.delete({ where: { id: slotOccupant.id } });
      }
    } else {
      throw new Error(
        `Tidspunktet ${tournament.date} kl. ${tournament.time} er allerede opptatt av en annen aktiv booking for denne opplevelsen.`
      );
    }
  }

  const sharedBookingData = {
    experienceId: tournament.experienceId,
    date: tournament.date,
    time: tournament.time,
    duration: safeDuration,
    players: safePlayers,
    firstName: 'Turnering',
    lastName: tournament.title,
    companyName: tournament.title,
    email: 'ingen@epost.no',
    phone: '',
    acceptedTerms: true,
    acceptedNewsletter: false,
    paymentType: 'tournament',
    totalPrice: 0,
    amountPaid: 0,
    status: targetBookingStatus,
    bookingType: 'tournament',
    internalNotes: `Koblet til turnering: ${tournament.title} (${tournament.registrations.length}/${tournament.maxTeams} bekreftede lag).`,
    playerNames: syncPayload.playerNames,
    playerTeams: syncPayload.playerTeams as unknown as Prisma.InputJsonValue,
  };

  if (existingBooking) {
    await prisma.booking.deleteMany({
      where: { parentBookingId: existingBooking.id },
    });

    const updated = await prisma.booking.update({
      where: { id: existingBooking.id },
      data: sharedBookingData,
    });
    return updated;
  }

  const created = await prisma.booking.create({
    data: {
      ...sharedBookingData,
      manageToken: crypto.randomBytes(32).toString('hex'),
    },
  });

  await prisma.tournament.update({
    where: { id: tournament.id },
    data: { bookingId: created.id },
  });

  return created;
}

/**
 * Atomically records a verified Vipps capture for a TournamentRegistration,
 * writes strictly ONE accounting Receipt (`orderType: 'tournament'`), confirms
 * the team, and synchronizes the linked master Booking.
 */
export async function confirmPaidTournamentRegistrationAtomically(params: {
  registrationId: string;
  vippsRef: string;
  capturedOre: number;
  netCapturedOre?: number;
}) {
  const { registrationId, vippsRef, capturedOre, netCapturedOre } = params;

  if (capturedOre <= 0) {
    throw new Error(
      `Refusing to confirm tournament registration ${registrationId}: capturedOre is ${capturedOre}`
    );
  }

  const capturedNok = Number((capturedOre / 100).toFixed(2));
  const effectivePaidNok =
    netCapturedOre !== undefined ? Number((netCapturedOre / 100).toFixed(2)) : capturedNok;

  const { newlyConfirmed, tournamentId } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "TournamentRegistration" WHERE id = ${registrationId} FOR UPDATE`;

    const currentReg = await tx.tournamentRegistration.findUnique({
      where: { id: registrationId },
    });

    if (!currentReg) {
      throw new Error(`TournamentRegistration ${registrationId} not found`);
    }

    const existingReceipt = await tx.receipt.findFirst({
      where: {
        tournamentRegistrationId: registrationId,
        status: 'CAPTURED',
        type: 'payment',
      },
    });

    if (!existingReceipt) {
      const storeSettings = await getStoreSettings(tx);
      const effectiveVatRate = resolveEffectiveVatRate(storeSettings);
      const vatSplit = computeReceiptVat(capturedNok, effectiveVatRate);

      await tx.receipt.create({
        data: {
          tournamentRegistrationId: registrationId,
          orderType: 'tournament',
          amount: capturedNok,
          vatRate: vatSplit.vatRate,
          vatAmount: vatSplit.vatAmount,
          netAmount: vatSplit.netAmount,
          currency: 'NOK',
          status: 'CAPTURED',
          paymentRef: vippsRef,
          type: 'payment',
        },
      });
    }

    const wasConfirmed = currentReg.status === 'confirmed' && currentReg.isPaid;

    if (!wasConfirmed) {
      await tx.tournamentRegistration.update({
        where: { id: registrationId },
        data: {
          status: 'confirmed',
          isPaid: true,
          paidAt: currentReg.paidAt || new Date(),
          amountPaid: effectivePaidNok,
          paymentRef: vippsRef,
        },
      });
    } else if ((currentReg.amountPaid || 0) < effectivePaidNok || !currentReg.paymentRef) {
      await tx.tournamentRegistration.update({
        where: { id: registrationId },
        data: {
          amountPaid: effectivePaidNok,
          paymentRef: vippsRef,
        },
      });
    }

    return {
      newlyConfirmed: !wasConfirmed,
      tournamentId: currentReg.tournamentId,
    };
  });

  await syncTournamentLinkedBooking(tournamentId);

  const confirmedReg = await prisma.tournamentRegistration.findUnique({
    where: { id: registrationId },
    include: {
      tournament: {
        include: { experience: true },
      },
    },
  });

  if (!confirmedReg) {
    throw new Error(`TournamentRegistration ${registrationId} not found after confirmation`);
  }

  if (newlyConfirmed) {
    try {
      const { sendTournamentRegistrationEmail } = await import('@/lib/email');
      await sendTournamentRegistrationEmail(confirmedReg.captainEmail, {
        registrationId: confirmedReg.id,
        manageToken: confirmedReg.manageToken,
        captainName: confirmedReg.captainName,
        tournamentTitle: confirmedReg.tournament.title,
        date: confirmedReg.tournament.date,
        time: confirmedReg.tournament.time,
        duration: confirmedReg.tournament.duration,
        teamName: confirmedReg.teamName,
        players: confirmedReg.players,
        playerNames: confirmedReg.playerNames,
        status: 'confirmed',
        paymentType: confirmedReg.paymentType,
        totalPrice: confirmedReg.totalPrice,
        amountPaid: confirmedReg.amountPaid,
        isPaid: confirmedReg.isPaid,
      });
    } catch (emailErr) {
      console.error('Failed to send tournament Vipps confirmation email:', emailErr);
    }

    try {
      await sendAdminPushNotification({
        title: `Nytt lag påmeldt: ${confirmedReg.teamName}`,
        body: `${confirmedReg.tournament.title} · ${confirmedReg.players} spillere · ${effectivePaidNok} kr (Vipps)`,
        url: '/admin?tab=tournaments',
        tag: `tournament-reg-${confirmedReg.id}`,
      });
    } catch (pushErr) {
      console.error('Failed to send admin push notification for tournament Vipps confirmation:', pushErr);
    }
  }

  return { registration: confirmedReg, newlyConfirmed };
}

/**
 * Atomically records a verified Vipps refund (credit note) for a TournamentRegistration.
 */
export async function recordTournamentVippsRefundAtomically(params: {
  registrationId: string;
  vippsRef: string;
  capturedOre: number;
  refundedOre: number;
}) {
  const { registrationId, vippsRef, capturedOre, refundedOre } = params;

  if (refundedOre <= 0) {
    return { createdReceipt: null };
  }

  const totalRefundedNok = Number((refundedOre / 100).toFixed(2));
  const netPaidNok = Math.max(0, Number(((capturedOre - refundedOre) / 100).toFixed(2)));

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "TournamentRegistration" WHERE id = ${registrationId} FOR UPDATE`;

    const currentReg = await tx.tournamentRegistration.findUnique({
      where: { id: registrationId },
    });

    if (!currentReg) {
      return { createdReceipt: null, cancelled: false, tournamentId: null as string | null };
    }

    let originalCapturedReceipt = await tx.receipt.findFirst({
      where: {
        tournamentRegistrationId: registrationId,
        status: 'CAPTURED',
        type: 'payment',
      },
    });

    if (capturedOre > 0 && !originalCapturedReceipt) {
      const capturedAmountNok = Number((capturedOre / 100).toFixed(2));
      const storeSettings = await getStoreSettings(tx);
      const effectiveVatRate = resolveEffectiveVatRate(storeSettings);
      const capturedVatSplit = computeReceiptVat(capturedAmountNok, effectiveVatRate);

      originalCapturedReceipt = await tx.receipt.create({
        data: {
          tournamentRegistrationId: registrationId,
          orderType: 'tournament',
          amount: capturedAmountNok,
          vatRate: capturedVatSplit.vatRate,
          vatAmount: capturedVatSplit.vatAmount,
          netAmount: capturedVatSplit.netAmount,
          currency: 'NOK',
          status: 'CAPTURED',
          paymentRef: vippsRef,
          type: 'payment',
        },
      });
    }

    const existingRefunds = await tx.receipt.findMany({
      where: {
        tournamentRegistrationId: registrationId,
        status: 'REFUNDED',
        type: 'refund',
      },
    });

    const alreadyRecordedRefundNok = existingRefunds.reduce(
      (sum, r) => sum + Math.abs(r.amount || 0),
      0
    );

    const deltaRefundNok = Number((totalRefundedNok - alreadyRecordedRefundNok).toFixed(2));

    let createdReceipt = null;
    if (deltaRefundNok >= 0.01) {
      let refundVatRate = originalCapturedReceipt?.vatRate;
      if (refundVatRate === undefined) {
        const fallbackSettings = await getStoreSettings(tx);
        refundVatRate = resolveEffectiveVatRate(fallbackSettings);
      }
      const refundVatSplit = computeReceiptVat(-deltaRefundNok, refundVatRate);

      createdReceipt = await tx.receipt.create({
        data: {
          tournamentRegistrationId: registrationId,
          orderType: 'tournament',
          amount: -deltaRefundNok,
          vatRate: refundVatSplit.vatRate,
          vatAmount: refundVatSplit.vatAmount,
          netAmount: refundVatSplit.netAmount,
          currency: 'NOK',
          status: 'REFUNDED',
          paymentRef: vippsRef,
          type: 'refund',
        },
      });
    }

    const nextStatus = netPaidNok === 0 ? 'cancelled' : currentReg.status;

    await tx.tournamentRegistration.update({
      where: { id: registrationId },
      data: {
        amountPaid: netPaidNok,
        isPaid: netPaidNok > 0,
        status: nextStatus,
      },
    });

    return {
      createdReceipt,
      cancelled: nextStatus === 'cancelled' && currentReg.status !== 'cancelled',
      tournamentId: currentReg.tournamentId,
    };
  });

  if (txResult.cancelled && txResult.tournamentId) {
    await syncTournamentLinkedBooking(txResult.tournamentId);
  }

  return { createdReceipt: txResult.createdReceipt };
}
