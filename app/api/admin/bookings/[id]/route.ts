import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sendBookingCancellationEmail, sendBookingConfirmationEmail, sendRosterReadyEmail } from '@/lib/email';
import { sendBookingChangePushNotification } from '@/lib/push';
import {
  isManualArrangementExperience,
  isTacticalArenaExperience,
  normalizePlayerTeams,
} from '@/lib/tactical-arena';
import { requireStaffAuth } from '@/lib/admin-auth';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { id } = await params;
  try {
    const data = await req.json();
    
    // Check for notification flags
    const sendConfirmation = !!data.sendConfirmation;
    const shouldSendRosterReadyEmail = !!data.sendRosterReadyEmail;
    const isSilent = !!data.silent;
    const customEmailText = typeof data.customEmailText === 'string' ? data.customEmailText.trim() : '';
    if ('sendConfirmation' in data) delete data.sendConfirmation;
    if ('sendRosterReadyEmail' in data) delete data.sendRosterReadyEmail;
    if ('silent' in data) delete data.silent;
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
    if (data.duration !== undefined) data.duration = parseInt(data.duration, 10) || 90;
    if (data.amountPaid !== undefined) delete data.amountPaid;
    if (data.playerNames && Array.isArray(data.playerNames)) {
      data.playerNames = data.playerNames.map((n: any) => String(n || '').trim());
    }

    const existingBooking = await prisma.booking.findUnique({
      where: { id: id },
      include: { experience: true }
    });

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
        const normalized = normalizePlayerTeams(data.playerTeams, effectivePlayers);
        const existingNormalized = normalizePlayerTeams(existingBooking?.playerTeams, existingBooking?.players || effectivePlayers);
        if (normalized) {
          if (!normalized.prepReminderDates && existingNormalized?.prepReminderDates) {
            normalized.prepReminderDates = existingNormalized.prepReminderDates;
          }
          data.playerTeams = normalized;
        } else {
          data.playerTeams = Prisma.JsonNull;
        }
      }
    }

    const updatedBooking = await prisma.booking.update({
      where: { id: id },
      data,
      include: { experience: true }
    });

    // Cascade status and details to shadow bookings 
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
  } catch (error) {
    console.error("Failed to update booking:", error);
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
