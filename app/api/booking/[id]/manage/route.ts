import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { differenceInHours } from 'date-fns';
import { sendBookingCancellationEmail, sendAdminBookingUpdateNotification, sendAdminBookingCancellationNotification } from '@/lib/email';
import { sendBookingChangePushNotification } from '@/lib/push';
import { getAvailableTimesForDate, getBlockedSlotsForDate } from '@/lib/opening-hours';
import {
  compactPlayerNamesAndTeams,
  isManualArrangementAwaitingPrep,
  isManualArrangementExperience,
  isRosterSquadEditorReady,
  isTacticalArenaExperience,
  normalizePlayerTeams,
  resizePlayerTeams,
} from '@/lib/tactical-arena';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = req.nextUrl.searchParams.get('token');

  if (!token) {
    return NextResponse.json({ error: 'Missing token' }, { status: 401 });
  }

  try {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { experience: true }
    });

    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    if (booking.manageToken !== token) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 403 });
    }

    return NextResponse.json(booking);
  } catch (error) {
    console.error("Failed to fetch booking for manage:", error);
    return NextResponse.json({ error: 'Failed to fetch booking' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = req.nextUrl.searchParams.get('token');

  if (!token) {
    return NextResponse.json({ error: 'Missing token' }, { status: 401 });
  }

  try {
    const booking = await prisma.booking.findUnique({ 
      where: { id },
      include: { experience: true }
    });

    if (!booking || booking.manageToken !== token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const data = await req.json();
    const updateData: any = {};

    const isCurrentlyTactical = isTacticalArenaExperience(booking.experience, booking.experienceId);
    const isManualArrangement = isManualArrangementExperience(booking.experience, booking.experienceId);
    const awaitingPrep = isManualArrangementAwaitingPrep(
      booking.experience,
      booking.experienceId,
      booking.playerTeams
    );
    const squadReady = isRosterSquadEditorReady(
      booking.experience,
      booking.experienceId,
      booking.playerTeams
    );

    // 1. Handling Player Names, Teams & Players count updates
    if (
      data.playerNames !== undefined ||
      data.players !== undefined ||
      data.playerTeams !== undefined
    ) {
      if (data.players !== undefined && typeof data.players === 'number' && data.players > 0) {
        const maxAllowed = isManualArrangement
          ? Math.max(64, booking.experience?.maxPlayers || 64, booking.players || 1)
          : isCurrentlyTactical
          ? Math.max(12, booking.players || 12)
          : Math.max(booking.experience?.maxPlayers || 10, booking.players || 1);
        const newPlayers = Math.max(1, Math.min(maxAllowed, Math.floor(data.players)));
        updateData.players = newPlayers;

        // Recalculate total price proportionally if price per player is calculable
        if (booking.players > 0 && booking.totalPrice > 0) {
          const pricePerPlayer = booking.totalPrice / booking.players;
          updateData.totalPrice = Math.round(pricePerPlayer * newPlayers);
        }
      }

      if (awaitingPrep) {
        // Manual arrangement not yet marked ready: only allow adjusting participant count;
        // block customer roster/squad writes until admin configures squadCount and marks ready.
        const nextCount = updateData.players ?? booking.players ?? 1;
        const existingNormalized = normalizePlayerTeams(
          booking.playerTeams,
          Math.max(nextCount, booking.players || 1)
        );
        if (existingNormalized) {
          updateData.playerTeams = resizePlayerTeams(
            {
              ...existingNormalized,
              enabled: true,
              readyForRoster: false,
            },
            nextCount
          );
        }
      } else if (squadReady && data.playerTeams !== undefined) {
        const rawNames = Array.isArray(data.playerNames)
          ? data.playerNames
          : Array.isArray(booking.playerNames)
          ? booking.playerNames
          : [];
        const existingNormalized = normalizePlayerTeams(
          booking.playerTeams,
          Math.max(rawNames.length, booking.players || 1)
        );

        let sanitizedTeamsInput: unknown = data.playerTeams;
        if (isManualArrangement && data.playerTeams && typeof data.playerTeams === 'object' && !Array.isArray(data.playerTeams)) {
          // Enforce admin-controlled fields so customer cannot alter squadCount, readyForRoster, or headsetOverrides
          const rawInputObj = data.playerTeams as Record<string, unknown>;
          sanitizedTeamsInput = {
            ...rawInputObj,
            enabled: true,
            readyForRoster: true,
            squadCount: existingNormalized?.squadCount ?? 2,
            headsetOverrides: existingNormalized?.headsetOverrides,
            prepReminderDates: existingNormalized?.prepReminderDates,
          };
        }

        const compacted = compactPlayerNamesAndTeams(rawNames, sanitizedTeamsInput);
        updateData.playerNames = compacted.playerNames;
        updateData.playerTeams = compacted.playerTeams ?? Prisma.JsonNull;
      } else if (Array.isArray(data.playerNames)) {
        const cleanedNames = data.playerNames
          .map((n: any) => (typeof n === 'string' ? n.trim() : ''))
          .filter(Boolean);
        updateData.playerNames = cleanedNames;
        if (squadReady && booking.playerTeams) {
          const existingNormalized = normalizePlayerTeams(
            booking.playerTeams,
            Math.max(cleanedNames.length, booking.players || 0)
          );
          if (existingNormalized) {
            updateData.playerTeams = resizePlayerTeams(existingNormalized, cleanedNames.length);
          }
        }
      } else if (squadReady && booking.playerTeams && typeof updateData.players === 'number') {
        const existingNormalized = normalizePlayerTeams(
          booking.playerTeams,
          Math.max(booking.playerNames?.length || 0, updateData.players)
        );
        if (existingNormalized) {
          updateData.playerTeams = resizePlayerTeams(existingNormalized, updateData.players);
        }
      }
    }

    // 2. Handling Rescheduling (Date, Time, Experience)
    if (data.date || data.time || data.experienceId) {
      const targetDate = typeof data.date === 'string' ? data.date.trim() : booking.date;
      const targetTime = typeof data.time === 'string' ? data.time.trim() : booking.time;
      const targetExperienceId = data.experienceId || booking.experienceId;

      if (targetDate !== booking.date || targetTime !== booking.time || targetExperienceId !== booking.experienceId) {
        if (isManualArrangement) {
          return NextResponse.json(
            {
              error:
                booking.locale === 'en'
                  ? 'Date, time, and experience for manual group arrangements cannot be changed automatically here. Please contact post@krsvr.no or +47 40 82 83 02.'
                  : 'Tidspunkt og opplegg for manuelle gruppearrangementer kan ikke endres automatisk her. Ta kontakt på post@krsvr.no eller +47 40 82 83 02.',
            },
            { status: 403 }
          );
        }

        const bookingDate = new Date(`${booking.date}T${booking.time}`);
        const hoursDifference = differenceInHours(bookingDate, new Date());
        
        if (hoursDifference < 48) {
          return NextResponse.json({ error: 'Det er for sent å endre tidspunkt/opplevelse automatisk (under 48 timer). Ta kontakt med oss.' }, { status: 400 });
        }

        // Only validate calendar opening hours & overlaps when actually changing date or start time.
        // Changing experience while keeping an already-booked slot remains allowed even if a season change removed that slot.
        if (targetDate !== booking.date || targetTime !== booking.time) {
          const generalSetting = await prisma.setting.findUnique({
            where: { key: 'general' },
          });
          if (generalSetting?.value) {
            const openTimes = getAvailableTimesForDate(targetDate, generalSetting.value as any);
            if (!openTimes.includes(targetTime)) {
              return NextResponse.json(
                { error: 'Valgt dato eller klokkeslett er ikke tilgjengelig i gjeldende åpningstider.' },
                { status: 400 }
              );
            }
          }

          const dayBookings = await prisma.booking.findMany({
            where: { date: targetDate },
            select: {
              id: true,
              time: true,
              duration: true,
              status: true,
              createdAt: true,
            },
          });
          const blockedSlots = getBlockedSlotsForDate([targetTime], dayBookings, {
            excludeBookingId: id,
            ignoreExpiredPending: false,
          });
          if (blockedSlots.includes(targetTime)) {
            return NextResponse.json({ error: 'Tidspunktet er sperret eller allerede booket.' }, { status: 409 });
          }
        }

        // Check if exact experience/date/time slot is available
        const existing = await prisma.booking.findUnique({
          where: {
            experienceId_date_time: {
              experienceId: targetExperienceId,
              date: targetDate,
              time: targetTime
            }
          }
        });

        if (existing && existing.id !== id && existing.status !== 'cancelled' && existing.status !== 'terminated') {
          return NextResponse.json({ error: 'Tidspunktet er allerede booket.' }, { status: 409 });
        }

        updateData.date = targetDate;
        updateData.time = targetTime;
        updateData.experienceId = targetExperienceId;

        if (targetExperienceId !== booking.experienceId) {
          const nextExp = await prisma.experience.findUnique({
            where: { id: targetExperienceId },
            select: { id: true, name: true, nameEn: true },
          });
          if (!isTacticalArenaExperience(nextExp, targetExperienceId)) {
            updateData.playerTeams = Prisma.JsonNull;
          }
        }
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'Ingen endringer spesifisert' }, { status: 400 });
    }

    const timeChanged = Boolean(
      (updateData.date && updateData.date !== booking.date) ||
      (updateData.time && updateData.time !== booking.time)
    );
    const experienceChanged = Boolean(
      updateData.experienceId && updateData.experienceId !== booking.experienceId
    );
    const playersChanged = Boolean(
      updateData.players !== undefined && updateData.players !== booking.players
    );
    const namesUpdated = Boolean(updateData.playerNames !== undefined);

    const changes = {
      timeChanged,
      experienceChanged,
      playersChanged,
      namesUpdated,
      oldDate: booking.date,
      oldTime: booking.time,
      oldPlayers: booking.players,
      oldExperienceName: booking.experience?.name,
    };

    const updated = await prisma.booking.update({
      where: { id },
      data: updateData,
      include: { experience: true }
    });
    
    await sendAdminBookingUpdateNotification(updated, changes);

    try {
      await sendBookingChangePushNotification({
        booking: updated,
        changes,
        source: 'customer',
      });
    } catch (pushErr) {
      console.error("Failed to send booking update push notification:", pushErr);
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Failed to update booking:", error);
    return NextResponse.json({ error: 'Failed to update booking' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = req.nextUrl.searchParams.get('token');

  if (!token) {
    return NextResponse.json({ error: 'Missing token' }, { status: 401 });
  }

  try {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { experience: true }
    });

    if (!booking || booking.manageToken !== token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    if (isManualArrangementExperience(booking.experience, booking.experienceId)) {
      return NextResponse.json(
        {
          error:
            booking.locale === 'en'
              ? 'Manual group arrangements cannot be cancelled automatically here. Please contact post@krsvr.no or +47 40 82 83 02.'
              : 'Manuelle gruppearrangementer kan ikke kanselleres automatisk her. Ta kontakt på post@krsvr.no eller +47 40 82 83 02.',
        },
        { status: 403 }
      );
    }

    const bookingDate = new Date(`${booking.date}T${booking.time}`);
    const hoursDifference = differenceInHours(bookingDate, new Date());
    
    if (hoursDifference < 48) {
      return NextResponse.json({ error: 'Det er for sent å kansellere bookingen automatisk (under 48 timer). Ta kontakt med oss.' }, { status: 400 });
    }

    const updated = await prisma.booking.update({
      where: { id },
      data: { status: 'cancelled' }
    });

    // Tilbakefør eventuell gavekortsaldo automatisk
    try {
      const { restoreGiftCardBalanceForBooking } = await import('@/lib/giftcard');
      await restoreGiftCardBalanceForBooking(id);
    } catch (gcErr) {
      console.error("Failed to restore gift card balance on cancellation:", gcErr);
    }

    // Send cancellation email
    await sendBookingCancellationEmail(booking.email, booking);
    await sendAdminBookingCancellationNotification(booking);

    try {
      await sendBookingChangePushNotification({
        booking: { ...booking, status: 'cancelled' },
        changes: { cancelled: true },
        source: 'customer',
      });
    } catch (pushErr) {
      console.error("Failed to send booking cancellation push notification:", pushErr);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to cancel booking:", error);
    return NextResponse.json({ error: 'Failed to cancel booking' }, { status: 500 });
  }
}
