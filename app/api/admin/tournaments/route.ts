import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaffAuth } from '@/lib/admin-auth';
import { findOverlappingBookings } from '@/lib/booking-duration';
import {
  resolveTournamentExperienceId,
  syncTournamentLinkedBooking,
} from '@/lib/tournament-service';
import {
  isActivePendingReservation,
  validateTournamentInput,
} from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const tournaments = await prisma.tournament.findMany({
      include: {
        experience: { select: { id: true, name: true, nameEn: true } },
        booking: {
          select: {
            id: true,
            date: true,
            time: true,
            duration: true,
            status: true,
            sessionPlan: {
              select: {
                id: true,
                version: true,
                status: true,
              },
            },
          },
        },
        registrations: {
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: [{ date: 'desc' }, { time: 'desc' }],
    });

    const nowMs = Date.now();
    const enriched = tournaments.map((t) => {
      const confirmed = t.registrations.filter((r) => r.status === 'confirmed');
      const waitlist = t.registrations.filter((r) => r.status === 'waitlist');
      const activePending = t.registrations.filter((r) =>
        isActivePendingReservation(r, nowMs)
      );
      const confirmedPlayers = confirmed.reduce((sum, r) => sum + (r.players || 0), 0);
      const totalExpectedRevenue = confirmed.reduce(
        (sum, r) => sum + (r.totalPrice || 0),
        0
      );
      const totalPaidAmount = confirmed.reduce(
        (sum, r) => sum + (r.isPaid ? r.amountPaid || r.totalPrice || 0 : 0),
        0
      );

      return {
        ...t,
        stats: {
          confirmedTeams: confirmed.length,
          waitlistTeams: waitlist.length,
          activePendingTeams: activePending.length,
          confirmedPlayers,
          spotsLeft: Math.max(0, t.maxTeams - confirmed.length - activePending.length),
          totalExpectedRevenue,
          totalPaidAmount,
        },
      };
    });

    return NextResponse.json(enriched);
  } catch (error) {
    console.error('Failed to fetch admin tournaments:', error);
    return NextResponse.json(
      { error: 'Kunne ikke hente turneringer' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const validated = validateTournamentInput(body || {});
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const input = validated.data;
    const allowOverlap = Boolean(body?.allowOverlap);

    const existingSlug = await prisma.tournament.findUnique({
      where: { slug: input.slug },
      select: { id: true },
    });
    if (existingSlug) {
      return NextResponse.json(
        { error: `URL-slugen «${input.slug}» er allerede i bruk. Velg en annen slug.` },
        { status: 409 }
      );
    }

    const experienceId = await resolveTournamentExperienceId(input.experienceId);

    // When publishing directly, check calendar overlaps unless admin explicitly overrides
    if (['open', 'closed', 'completed'].includes(input.status) && !allowOverlap) {
      const dayBookings = await prisma.booking.findMany({
        where: { date: input.date },
        select: {
          id: true,
          time: true,
          duration: true,
          status: true,
          createdAt: true,
          parentBookingId: true,
          bookingType: true,
          paymentType: true,
          email: true,
          firstName: true,
          lastName: true,
          companyName: true,
          internalNotes: true,
          experienceId: true,
        },
      });
      const conflicts = findOverlappingBookings(
        { time: input.time, duration: input.duration },
        dayBookings
      );
      if (conflicts.length > 0) {
        return NextResponse.json(
          {
            error: 'Tidspunktet overlapper med eksisterende booking eller sperret tid.',
            requiresOverride: true,
            conflicts,
          },
          { status: 409 }
        );
      }
    }

    const created = await prisma.tournament.create({
      data: {
        ...input,
        experienceId,
      },
    });

    try {
      await syncTournamentLinkedBooking(created.id);
    } catch (syncErr: any) {
      // Roll back created tournament if linked booking failed on exact slot uniqueness
      await prisma.tournament.delete({ where: { id: created.id } }).catch(() => {});
      return NextResponse.json(
        { error: syncErr?.message || 'Kunne ikke koble turneringen til kalenderen.' },
        { status: 409 }
      );
    }

    const full = await prisma.tournament.findUnique({
      where: { id: created.id },
      include: {
        experience: { select: { id: true, name: true, nameEn: true } },
        registrations: true,
      },
    });

    return NextResponse.json({ success: true, tournament: full }, { status: 201 });
  } catch (error) {
    console.error('Failed to create admin tournament:', error);
    return NextResponse.json(
      { error: 'Kunne ikke opprette turnering' },
      { status: 500 }
    );
  }
}
