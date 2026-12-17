import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendAdminPushNotification } from '@/lib/push';
import { requireStaffAuth } from '@/lib/admin-auth';
import {
  findOverlappingBookings,
  formatBookingTimeRange,
  isValidBookingDuration,
  MAX_BOOKING_DURATION_MINUTES,
  MIN_BOOKING_DURATION_MINUTES,
} from '@/lib/booking-duration';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const booking = await prisma.booking.findUnique({ where: { id } });
    if (!booking) {
      return NextResponse.json({ error: 'Finner ikke booking' }, { status: 404 });
    }

    if (booking.parentBookingId) {
      return NextResponse.json(
        { error: 'Kan ikke endre varighet direkte på en skyggebooking.' },
        { status: 400 }
      );
    }

    let body: { duration?: unknown; deltaMinutes?: unknown; allowOverlap?: unknown } = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const previousDuration = booking.duration || 90;
    let targetDuration: number | null = null;

    if (typeof body.duration === 'number') {
      targetDuration = body.duration;
    } else if (typeof body.deltaMinutes === 'number') {
      targetDuration = previousDuration + body.deltaMinutes;
    }

    if (!isValidBookingDuration(targetDuration)) {
      return NextResponse.json(
        {
          error: `Varighet må være et heltall mellom ${MIN_BOOKING_DURATION_MINUTES} og ${MAX_BOOKING_DURATION_MINUTES} minutter.`,
        },
        { status: 400 }
      );
    }

    const allowOverlap = Boolean(body.allowOverlap);

    const dayBookings = await prisma.booking.findMany({
      where: { date: booking.date },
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
      { id: booking.id, time: booking.time, duration: targetDuration },
      dayBookings
    );

    if (conflicts.length > 0 && !allowOverlap) {
      return NextResponse.json(
        {
          error: 'Ny varighet overlapper med en annen booking eller sperret tid.',
          requiresOverride: true,
          conflicts,
          proposedDuration: targetDuration,
        },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.booking.deleteMany({
        where: { parentBookingId: booking.id },
      });
      await tx.booking.update({
        where: { id: booking.id },
        data: { duration: targetDuration },
      });
    });

    const customerLabel =
      (booking.companyName || '').trim() ||
      `${booking.firstName || ''} ${booking.lastName || ''}`.trim() ||
      'Booking';
    const timeRange = formatBookingTimeRange(booking.time, targetDuration);

    try {
      await sendAdminPushNotification({
        title: `Varighet endret: ${customerLabel}`,
        body: `${previousDuration} → ${targetDuration} min (${timeRange}) · ${booking.date}`,
        url: `/admin?search=${encodeURIComponent(customerLabel)}`,
        tag: `booking-duration-${booking.id}`,
        bookingId: booking.id,
      });
    } catch (pushErr) {
      console.error('Failed to send push notification on booking duration update:', pushErr);
    }

    return NextResponse.json({
      success: true,
      previousDuration,
      newDuration: targetDuration,
      conflicts,
    });
  } catch (error) {
    console.error('Failed to update booking duration:', error);
    return NextResponse.json(
      { error: 'En feil oppstod ved oppdatering av varighet.' },
      { status: 500 }
    );
  }
}
