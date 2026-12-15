import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  CLOSED_DAY_NOTES_SETTING_KEY,
  CLOSED_REASON_MAX_LENGTH,
  getTodayOslo,
  normalizeClosedDayNotes,
} from '@/lib/settings';
import { isValidDateString } from '@/lib/opening-hours';
import { requireStaffAuth } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

function pruneExpiredNotes(notes: Record<string, string>, today: string): {
  activeNotes: Record<string, string>;
  hadExpired: boolean;
} {
  const activeNotes: Record<string, string> = {};
  let hadExpired = false;
  for (const [dateKey, reason] of Object.entries(notes)) {
    if (dateKey < today) {
      hadExpired = true;
    } else {
      activeNotes[dateKey] = reason;
    }
  }
  return { activeNotes, hadExpired };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const setting = await prisma.setting.findUnique({
      where: { key: CLOSED_DAY_NOTES_SETTING_KEY },
    });

    const normalized = normalizeClosedDayNotes(setting?.value);
    const today = getTodayOslo();
    const { activeNotes, hadExpired } = pruneExpiredNotes(normalized, today);

    if (hadExpired && setting) {
      prisma.setting
        .update({
          where: { key: CLOSED_DAY_NOTES_SETTING_KEY },
          data: { value: activeNotes },
        })
        .catch((err: unknown) => {
          console.error('Failed to prune expired closed_day_notes:', err);
        });
    }

    return NextResponse.json({ notes: activeNotes });
  } catch (error) {
    console.error('GET /api/admin/closed-notes error:', error);
    return NextResponse.json({ error: 'Kunne ikke hente årsakskommentarer' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = await req.json();
    const kind = body?.kind;
    const rawReason = typeof body?.reason === 'string' ? body.reason : '';
    const trimmedReason = rawReason.trim().slice(0, CLOSED_REASON_MAX_LENGTH);

    if (kind === 'closed_days') {
      const rawDates: unknown[] = Array.isArray(body?.dates) ? body.dates : [];
      const validDates: string[] = Array.from(
        new Set(rawDates.filter((d): d is string => isValidDateString(d)))
      );

      if (validDates.length === 0) {
        return NextResponse.json(
          { error: 'Minst én gyldig dato kreves' },
          { status: 400 }
        );
      }

      const existing = await prisma.setting.findUnique({
        where: { key: CLOSED_DAY_NOTES_SETTING_KEY },
      });
      const today = getTodayOslo();
      const { activeNotes } = pruneExpiredNotes(
        normalizeClosedDayNotes(existing?.value),
        today
      );

      const nextNotes: Record<string, string> = { ...activeNotes };
      for (const dateStr of validDates) {
        if (trimmedReason) {
          nextNotes[dateStr] = trimmedReason;
        } else {
          delete nextNotes[dateStr];
        }
      }

      await prisma.setting.upsert({
        where: { key: CLOSED_DAY_NOTES_SETTING_KEY },
        update: { value: nextNotes },
        create: { key: CLOSED_DAY_NOTES_SETTING_KEY, value: nextNotes },
      });

      return NextResponse.json({
        success: true,
        kind: 'closed_days',
        dates: validDates,
        reason: trimmedReason,
        notes: nextNotes,
      });
    }

    if (kind === 'closed_slots') {
      const rawBookingIds: unknown[] = Array.isArray(body?.bookingIds) ? body.bookingIds : [];
      const bookingIds: string[] = Array.from(
        new Set(
          rawBookingIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim())
        )
      );

      if (bookingIds.length === 0) {
        return NextResponse.json(
          { error: 'Minst én sperret økt kreves' },
          { status: 400 }
        );
      }

      const result = await prisma.booking.updateMany({
        where: {
          id: { in: bookingIds },
          parentBookingId: null,
          OR: [
            { experienceId: 'system-slot-block' },
            {
              bookingType: 'system',
              email: { contains: 'system@sperret', mode: 'insensitive' },
            },
          ],
        },
        data: {
          internalNotes: trimmedReason || null,
        },
      });

      return NextResponse.json({
        success: true,
        kind: 'closed_slots',
        bookingIds,
        reason: trimmedReason,
        updatedCount: result.count,
      });
    }

    return NextResponse.json({ error: 'Ugyldig type for kommentar' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/admin/closed-notes error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke lagre årsakskommentar' },
      { status: 500 }
    );
  }
}
