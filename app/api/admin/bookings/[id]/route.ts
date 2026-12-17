import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sendBookingCancellationEmail, sendBookingConfirmationEmail, sendRosterReadyEmail } from '@/lib/email';
import { sendBookingChangePushNotification } from '@/lib/push';
import {
  isManualArrangementExperience,
  isTacticalArenaExperience,
  mergeAdminPlayerTeamsPreservingIds,
} from '@/lib/tactical-arena';
import { requireStaffAuth } from '@/lib/admin-auth';
import { clampBookingDuration, findOverlappingBookings } from '@/lib/booking-duration';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { id } = await params;
  try {
    const data = await req.json();
    
    // Check for notification & overlap flags
    const sendConfirmation = !!data.sendConfirmation;
    const shouldSendRosterReadyEmail = !!data.sendRosterReadyEmail;
    const isSilent = !!data.silent;
    const allowOverlap = Boolean(data.allowOverlap);
    const customEmailText = typeof data.customEmailText === 'string' ? data.customEmailText.trim() : '';
    if ('sendConfirmation' in data) delete data.sendConfirmation;
    if ('sendRosterReadyEmail' in data) delete data.sendRosterReadyEmail;
    if ('silent' in data) delete data.silent;
    if ('allowOverlap' in data) delete data.allowOverlap;
    if ('customEmailText' in data) delete data.customEmailText;

    // Remove complex or read-only fields
    if (data.id) delete data.id;
    if (data.experience) delete data.experience;
    if (data.experienceName) delete data.experienceName;
    if (data.createdAt) delete data.createdAt;
    if (data.updatedAt) delete data.updatedAt;

    // Type casting
    if (data.players !== undefined) data.players = parseInt(data.players, 10) || 1;
    if (data.totalPrice !== undefined) data.totalPrice = parseFloat(data.totalPrice) || 0;
    if (data.duration !== undefined) data.duration = clampBookingDuration(Number(data.duration));
    if (data.amountPaid !== undefined) delete data.amountPaid;
    if (data.playerNames && Array.isArray(data.playerNames)) {
      data.playerNames = data.playerNames.map((n: any) => String(n || '').trim());
    }

    const existingBooking = await prisma.booking.findUnique({
      where: { id: id },
      include: { experience: true }
    });

    if (!existingBooking) {
      return NextResponse.json({ error: 'Finner ikke booking' }, { status: 404 });
    }

    const targetDate = typeof data.date === 'string' ? data.date.trim() : existingBooking.date;
    const targetTime = typeof data.time === 'string' ? data.time.trim() : existingBooking.time;
    const targetDuration = data.duration !== undefined ? data.duration : (existingBooking.duration || 90);
    const targetStatus = (typeof data.status === 'string' ? data.status : existingBooking.status).toLowerCase();
    const scheduleChanged =
      targetDate !== existingBooking.date ||
      targetTime !== existingBooking.time ||
      targetDuration !== (existingBooking.duration || 90);

    if (
      scheduleChanged &&
      targetStatus !== 'cancelled' &&
      targetStatus !== 'terminated' &&
      !existingBooking.parentBookingId
    ) {
      const dayBookings = await prisma.booking.findMany({
        where: { date: targetDate },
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
        { id: existingBooking.id, time: targetTime, duration: targetDuration },
        dayBookings
      );
      if (conflicts.length > 0 && !allowOverlap) {
        return NextResponse.json(
          {
            error: 'Valgt tidspunkt/varighet overlapper med en annen booking eller sperret tid.',
            requiresOverride: true,
            conflicts,
          },
          { status: 409 }
        );
      }
    }

    const targetExperienceId = data.experienceId || existingBooking?.experienceId;
    const targetExperience =
      targetExperienceId && targetExperienceId !== existingBooking?.experienceId
        ? await prisma.experience.findUnique({
            where: { id: targetExperienceId },
            select: { id: true, name: true, nameEn: true },
          })
        : existingBooking?.experience;
    const targetIsTactical = isTacticalArenaExperience(targetExperience, targetExperienceId);
    const targetIsManual = isManualArrangementExperience(targetExperience, targetExperienceId);

    if (!targetIsTactical && !targetIsManual) {
      data.playerTeams = Prisma.JsonNull;
    } else if (data.playerTeams !== undefined) {
      const effectivePlayers =
        data.players ?? existingBooking?.players ?? (Array.isArray(data.playerNames) ? data.playerNames.length : 1);
      if (data.playerTeams === null) {
        data.playerTeams = Prisma.JsonNull;
      } else {
        const merged = mergeAdminPlayerTeamsPreservingIds(
          existingBooking?.playerTeams,
          data.playerTeams,
          effectivePlayers
        );
        data.playerTeams = merged ?? Prisma.JsonNull;
      }
    }

    const updatedBooking = await prisma.booking.update({
      where: { id: id },
      data,
      include: { experience: true }
    });

    // When schedule or duration changes on a main booking, remove legacy shadow blocks
    // so booking.duration stays the single source of truth.
    if (scheduleChanged && !existingBooking.parentBookingId) {
      await prisma.booking.deleteMany({
        where: { parentBookingId: id },
      });
    } else {
      // Cascade status and details to remaining shadow bookings (if any)
      const shadowUpdate: any = {};
      if (data.status) shadowUpdate.status = data.status;
      if (data.experienceId) shadowUpdate.experienceId = data.experienceId;
      if (data.date) shadowUpdate.date = data.date;

      if (Object.keys(shadowUpdate).length > 0) {
        await prisma.booking.updateMany({
          where: { parentBookingId: id },
          data: shadowUpdate
        });
      }
    }

    if (data.status === 'cancelled') {
      try {
        const { restoreGiftCardBalanceForBooking } = await import('@/lib/giftcard');
        await restoreGiftCardBalanceForBooking(id);
      } catch (gcErr) {
        console.error("Failed to restore gift card balance on admin cancellation:", gcErr);
      }
      await sendBookingCancellationEmail(updatedBooking.email, updatedBooking);
    } else if (sendConfirmation && updatedBooking.email && !updatedBooking.email.includes('system@sperret')) {
      await sendBookingConfirmationEmail(
        updatedBooking.email,
        updatedBooking,
        customEmailText,
        { isUpdate: true }
      );
    }

    if (
      shouldSendRosterReadyEmail &&
      updatedBooking.status !== 'cancelled' &&
      updatedBooking.email &&
      updatedBooking.email !== 'ingen@epost.no' &&
      !updatedBooking.email.includes('system@sperret')
    ) {
      try {
        await sendRosterReadyEmail(updatedBooking);
      } catch (rosterEmailErr) {
        console.error("Failed to send roster ready email:", rosterEmailErr);
      }
    }

    // Dispatch push notification on admin booking update/cancellation
    const isCancelled = Boolean(data.status === 'cancelled' && existingBooking?.status !== 'cancelled');
    const timeChanged = Boolean(
      (existingBooking && data.date && data.date !== existingBooking.date) ||
      (existingBooking && data.time && data.time !== existingBooking.time)
    );
    const experienceChanged = Boolean(
      existingBooking && data.experienceId && data.experienceId !== existingBooking.experienceId
    );
    const playersChanged = Boolean(
      existingBooking && data.players !== undefined && data.players !== existingBooking.players
    );
    const oldNamesJson = JSON.stringify((existingBooking?.playerNames || []).map((n: any) => String(n || '').trim()));
    const newNamesJson = JSON.stringify((updatedBooking?.playerNames || []).map((n: any) => String(n || '').trim()));
    const namesUpdated = Boolean(oldNamesJson !== newNamesJson);

    if (!isSilent && (isCancelled || timeChanged || experienceChanged || playersChanged || namesUpdated)) {
      try {
        await sendBookingChangePushNotification({
          booking: updatedBooking,
          changes: {
            cancelled: isCancelled,
            timeChanged,
            experienceChanged,
            playersChanged,
            namesUpdated,
            oldDate: existingBooking?.date,
            oldTime: existingBooking?.time,
            oldPlayers: existingBooking?.players,
            oldExperienceName: existingBooking?.experience?.name,
          },
          source: 'admin',
        });
      } catch (pushErr) {
        console.error("Failed to send admin push notification on booking edit:", pushErr);
      }
    }
    
    return NextResponse.json(updatedBooking);
  } catch (error: any) {
    console.error("Failed to update booking:", error);
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { error: 'Det finnes allerede en booking på akkurat dette tidspunktet for samme opplevelse.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Failed to update booking' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { id } = await params;
  try {
    const existingBooking = await prisma.booking.findUnique({
      where: { id: id },
      include: { experience: true }
    });

    // Delete child bookings first
    await prisma.booking.deleteMany({
      where: { parentBookingId: id }
    });

    await prisma.booking.delete({
      where: { id: id },
    });

    if (existingBooking) {
      try {
        const { restoreGiftCardBalanceForBooking } = await import('@/lib/giftcard');
        await restoreGiftCardBalanceForBooking(id);
      } catch (gcErr) {
        console.error("Failed to restore gift card balance on admin deletion:", gcErr);
      }

      try {
        await sendBookingChangePushNotification({
          booking: { ...existingBooking, status: 'cancelled' },
          changes: { cancelled: true },
          source: 'admin',
        });
      } catch (pushErr) {
        console.error("Failed to send admin push notification on booking delete:", pushErr);
      }
    }
    
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to delete booking' }, { status: 500 });
  }
}
