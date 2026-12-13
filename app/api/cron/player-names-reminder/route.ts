import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendNameListDailyReminderEmail, sendAdminNameListReminderNotification } from '@/lib/email';
import { sendAdminPushNotification } from '@/lib/push';
import {
  createDefaultManualArrangementTeams,
  isManualArrangementAwaitingPrep,
  normalizePlayerTeams,
} from '@/lib/tactical-arena';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

function getOsloTodayYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Oslo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export async function GET(request: Request) {
  try {
    // 0. Verify Vercel Cron Request
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    // 1. Fetch settings to get configured reminder days
    let reminderDays = 3;
    try {
      const settingsDoc = await prisma.setting.findUnique({
        where: { key: 'general' }
      });
      if (settingsDoc && settingsDoc.value) {
        const val = settingsDoc.value as any;
        if (typeof val.nameListReminderDays === 'number' && val.nameListReminderDays > 0) {
          reminderDays = val.nameListReminderDays;
        }
      }
    } catch (e) {
      console.error("Failed to fetch settings for player names reminder:", e);
    }

    // 2. Determine dates in YYYY-MM-DD (Europe/Oslo)
    const todayStr = getOsloTodayYmd();
    const targetDateStr = addDaysToYmd(todayStr, reminderDays);
    const prepMaxDateStr = addDaysToYmd(todayStr, Math.max(5, reminderDays));

    // 3. Find all active bookings within the window (0..max(5, reminderDays))
    const candidates = await prisma.booking.findMany({
      where: {
        status: { in: ['confirmed', 'paid', 'completed'] },
        players: { gt: 0 },
        date: {
          gte: todayStr,
          lte: prepMaxDateStr,
        },
        parentBookingId: null, // exclude shadow blocks
      },
      include: {
        experience: true
      },
      orderBy: {
        date: 'asc'
      }
    });

    const sentTo: any[] = [];
    const skipped: any[] = [];
    const adminPrepPushes: any[] = [];

    for (const booking of candidates) {
      const daysUntil = diffDaysYmd(todayStr, booking.date);
      const awaitingPrep = isManualArrangementAwaitingPrep(
        booking.experience,
        booking.experienceId,
        booking.playerTeams
      );

      // Part A: Admin prep push reminders for manual arrangements not yet marked ready
      // Fires at 5 days before, 4 days before, and urgent at <= 3 days before
      if (awaitingPrep && daysUntil >= 0 && daysUntil <= 5) {
        const existingTeams =
          normalizePlayerTeams(booking.playerTeams, booking.players || 1) ||
          createDefaultManualArrangementTeams(booking.players || 1, {
            enabled: true,
            readyForRoster: false,
            squadCount: 2,
          });

        const alreadyPushedToday = Boolean(existingTeams.prepReminderDates?.includes(todayStr));
        if (!alreadyPushedToday) {
          const customerLabel = booking.companyName
            ? `${booking.companyName} (${booking.firstName} ${booking.lastName})`.trim()
            : `${booking.firstName} ${booking.lastName}`.trim();
          const expLabel = booking.experience?.name || booking.experienceId;
          const isUrgent = daysUntil <= 3;

          const dayText =
            daysUntil === 0
              ? 'i dag'
              : daysUntil === 1
              ? 'i morgen'
              : `${daysUntil} dager igjen`;

          const title = isUrgent
            ? `Haster – sett opp laginndeling (${dayText}): ${customerLabel}`
            : `Klargjør laginndeling (${dayText}): ${customerLabel}`;

          const body = isUrgent
            ? `${expLabel} · ${booking.date} kl. ${booking.time} · ${booking.players} pers (${booking.duration || 90} min). Kundepurring holdes tilbake til du setter antall lag og merker klar.`
            : `${expLabel} · ${booking.date} kl. ${booking.time} · ${booking.players} pers (${booking.duration || 90} min). Vurder antall lag og merk klar for navneliste.`;

          try {
            await sendAdminPushNotification({
              type: 'booking_names',
              title,
              body,
              url: `/admin?search=${encodeURIComponent(booking.companyName || booking.firstName || customerLabel)}`,
              tag: `booking-prep-${booking.id}-${todayStr}`,
              bookingId: booking.id,
            });

            const nextPrepDates = Array.from(
              new Set([...(existingTeams.prepReminderDates || []), todayStr])
            ).sort();

            await prisma.booking.update({
              where: { id: booking.id },
              data: {
                playerTeams: {
                  ...existingTeams,
                  enabled: true,
                  readyForRoster: false,
                  prepReminderDates: nextPrepDates,
                },
              },
            });

            adminPrepPushes.push({
              id: booking.id,
              daysUntil,
              urgent: isUrgent,
              name: customerLabel,
              date: booking.date,
              time: booking.time,
            });
          } catch (pushErr) {
            console.error(`Failed to send prep push for booking ${booking.id}:`, pushErr);
          }
        }
      }

      // Customer name list reminder only applies within `reminderDays` (default 3 days)
      if (booking.date > targetDateStr) {
        continue;
      }

      // Hold back customer reminder if manual arrangement is not yet marked ready by admin
      if (awaitingPrep) {
        skipped.push({ id: booking.id, reason: 'Manual arrangement awaiting admin squad prep' });
        continue;
      }

      // Ignore invalid or internal emails
      if (!booking.email || booking.email === 'ingen@epost.no' || booking.email.includes('@sperret')) {
        skipped.push({ id: booking.id, reason: 'No valid email' });
        continue;
      }

      // Check player names count
      const validNames = (booking.playerNames || []).filter(n => n && n.trim().length > 0);
      const isMissingNames = validNames.length < booking.players;

      if (!isMissingNames) {
        skipped.push({ id: booking.id, reason: 'Names already complete', namesCount: validNames.length, players: booking.players });
        continue;
      }

      // Check if already reminded today
      if (booking.lastReminderDate === todayStr) {
        skipped.push({ id: booking.id, reason: 'Already reminded today', lastReminderDate: booking.lastReminderDate });
        continue;
      }

      // Ensure manageToken exists
      let token = booking.manageToken;
      if (!token) {
        token = crypto.randomBytes(32).toString('hex');
        await prisma.booking.update({
          where: { id: booking.id },
          data: { manageToken: token }
        });
        booking.manageToken = token;
      }

      // Send reminder email
      const emailResult = await sendNameListDailyReminderEmail(booking);

      if (emailResult) {
        const newReminderCount = (booking.reminderCount || 0) + 1;

        // Update booking lastReminderDate and reminderCount
        await prisma.booking.update({
          where: { id: booking.id },
          data: {
            lastReminderDate: todayStr,
            reminderCount: { increment: 1 }
          }
        });

        // Send confirmation/notification to admin
        try {
          await sendAdminNameListReminderNotification(booking, {
            validNamesCount: validNames.length,
            reminderCount: newReminderCount
          });
        } catch (adminErr) {
          console.error("Failed to send admin notification for player names reminder:", adminErr);
        }

        sentTo.push({
          id: booking.id,
          name: `${booking.firstName} ${booking.lastName}`,
          email: booking.email,
          date: booking.date,
          time: booking.time,
          players: booking.players,
          namesCount: validNames.length,
          reminderCount: newReminderCount
        });
      } else {
        skipped.push({ id: booking.id, reason: 'Email send failed' });
      }
    }

    return NextResponse.json({
      success: true,
      today: todayStr,
      targetDate: targetDateStr,
      reminderDays,
      totalCandidates: candidates.length,
      adminPrepPushCount: adminPrepPushes.length,
      adminPrepPushes,
      sentCount: sentTo.length,
      sentTo,
      skippedCount: skipped.length,
      skipped
    });
  } catch (error: any) {
    console.error("Player names reminder cron error:", error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
