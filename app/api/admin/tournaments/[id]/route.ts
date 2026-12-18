import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaffAuth } from '@/lib/admin-auth';
import { findOverlappingBookings } from '@/lib/booking-duration';
import {
  resolveTournamentExperienceId,
  syncTournamentLinkedBooking,
} from '@/lib/tournament-service';
import { validateTournamentInput } from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const tournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        experience: { select: { id: true, name: true, nameEn: true } },
        booking: {
          include: {
            sessionPlan: {
              select: { id: true, version: true, status: true },
            },
          },
        },
        registrations: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!tournament) {
      return NextResponse.json({ error: 'Turnering ikke funnet' }, { status: 404 });
    }

    return NextResponse.json(tournament);
  } catch (error) {
    console.error('Failed to fetch admin tournament:', error);
    return NextResponse.json({ error: 'Kunne ikke hente turnering' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.tournament.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Turnering ikke funnet' }, { status: 404 });
    }

    const body = await req.json();
    const validated = validateTournamentInput({ ...existing, ...body });
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const input = validated.data;
    const allowOverlap = Boolean(body?.allowOverlap);

    if (input.slug !== existing.slug) {
      const slugTaken = await prisma.tournament.findFirst({
        where: { slug: input.slug, id: { not: id } },
        select: { id: true },
      });
      if (slugTaken) {
        return NextResponse.json(
          { error: `URL-slugen «${input.slug}» er allerede i bruk.` },
          { status: 409 }
        );
      }
    }

    const experienceId = await resolveTournamentExperienceId(input.experienceId);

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
        {
          id: existing.bookingId ?? undefined,
          time: input.time,
          duration: input.duration,
        },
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

    const updated = await prisma.tournament.update({
      where: { id },
      data: {
        ...input,
        experienceId,
      },
    });

    try {
      await syncTournamentLinkedBooking(updated.id);
    } catch (syncErr: any) {
      // Revert to previous state if linked booking couldn't claim the slot
      await prisma.tournament.update({
        where: { id },
        data: {
          date: existing.date,
          time: existing.time,
          duration: existing.duration,
          experienceId: existing.experienceId,
          status: existing.status,
        },
      });
      return NextResponse.json(
        { error: syncErr?.message || 'Kunne ikke oppdatere koblet kalenderbooking.' },
        { status: 409 }
      );
    }

    const refreshed = await prisma.tournament.findUnique({
      where: { id },
      include: {
        experience: { select: { id: true, name: true, nameEn: true } },
        registrations: { orderBy: { createdAt: 'asc' } },
      },
    });

    return NextResponse.json({ success: true, tournament: refreshed });
  } catch (error) {
    console.error('Failed to update admin tournament:', error);
    return NextResponse.json({ error: 'Kunne ikke oppdatere turnering' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const tournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        registrations: {
          select: { id: true },
        },
      },
    });

    if (!tournament) {
      return NextResponse.json({ error: 'Turnering ikke funnet' }, { status: 404 });
    }

    const regIds = tournament.registrations.map((r) => r.id);
    if (regIds.length > 0) {
      const paidReceiptCount = await prisma.receipt.count({
        where: {
          tournamentRegistrationId: { in: regIds },
          status: { in: ['CAPTURED', 'REFUNDED'] },
        },
      });

      if (paidReceiptCount > 0) {
        return NextResponse.json(
          {
            error:
              'Kan ikke slette en turnering som har bokførte Vipps-kvitteringer. Sett status til «Avlyst» eller «Fullført» i stedet.',
          },
          { status: 400 }
        );
      }
    }

    const linkedBookingId = tournament.bookingId;

    await prisma.tournament.delete({ where: { id } });

    if (linkedBookingId) {
      await prisma.booking.deleteMany({ where: { parentBookingId: linkedBookingId } });
      await prisma.booking.deleteMany({ where: { id: linkedBookingId } });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete tournament:', error);
    return NextResponse.json({ error: 'Kunne ikke slette turnering' }, { status: 500 });
  }
}
