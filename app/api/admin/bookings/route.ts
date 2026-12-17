import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import crypto from 'crypto';
import {
  DISABLED_HEADSETS_SETTING_KEY,
  createDefaultManualArrangementTeams,
  isManualArrangementExperience,
  isTacticalArenaExperience,
  migratePlayerTeamsToStableIds,
  normalizeDisabledHeadsets,
  normalizePlayerTeams,
} from '@/lib/tactical-arena';
import { requireStaffAuth } from '@/lib/admin-auth';
import { clampBookingDuration, findOverlappingBookings } from '@/lib/booking-duration';
import { loadSessionPlanSummariesMap } from '@/lib/session-planner/service';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const [bookings, receipts, webhookLogs, disabledSetting] = await Promise.all([
      prisma.booking.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          experience: {
            select: { name: true }
          },
          giftCardRedemptions: {
            include: {
              giftCard: {
                select: { code: true, paymentType: true }
              }
            }
          }
        }
      }),
      prisma.receipt.findMany({
        where: {
          status: { in: ['CAPTURED', 'REFUNDED'] },
          type: { in: ['payment', 'refund'] },
          NOT: { paymentRef: { startsWith: 'terminal-' } },
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.webhookLog.findMany({
        select: {
          reference: true,
          event: true,
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.setting.findUnique({
        where: { key: DISABLED_HEADSETS_SETTING_KEY },
      }),
    ]);

    const disabledHeadsets = normalizeDisabledHeadsets(disabledSetting?.value);
    const sessionPlanSummaries = await loadSessionPlanSummariesMap(
      bookings as any,
      disabledHeadsets
    );

    // Group accounting receipts per bookingId / paymentRef
    const receiptsByKey = new Map<string, typeof receipts>();
    const pushReceipt = (key: string, r: typeof receipts[0]) => {
      const list = receiptsByKey.get(key) || [];
      list.push(r);
      receiptsByKey.set(key, list);
    };

    receipts.forEach((r) => {
      if (r.bookingId) pushReceipt(r.bookingId, r);
      if (r.paymentRef && r.paymentRef !== r.bookingId) pushReceipt(r.paymentRef, r);
    });

    // Group technical Vipps webhook events per reference for uncaptured/failed payment diagnostics
    const eventsByRef = new Map<string, string[]>();
    webhookLogs.forEach((w) => {
      if (!w.reference) return;
      const list = eventsByRef.get(w.reference) || [];
      list.push((w.event || '').toUpperCase());
      eventsByRef.set(w.reference, list);
    });

    // Formatting for frontend compatibility
    const formattedBookings = bookings.map((b) => {
      const bookingReceipts = [
        ...(receiptsByKey.get(b.id) || []),
        ...(b.paymentRef && b.paymentRef !== b.id ? receiptsByKey.get(b.paymentRef) || [] : []),
      ];

      const activeRef = b.paymentRef || b.id;
      const refEvents = eventsByRef.get(activeRef) || [];

      let vippsStatus: string | null = null;
      let vippsAmount = 0;

      const refundReceipt = bookingReceipts.find((r) =>
        (r.status || '').toUpperCase().includes('REFUND')
      );
      const capturedReceipt = bookingReceipts.find(
        (r) => (r.status || '').toUpperCase() === 'CAPTURED'
      );

      const hasAuthorizedWebhook = refEvents.some((ev) => ev.includes('AUTHORIZED'));
      const failedWebhookEvent = refEvents.find((ev) =>
        ev.includes('EXPIRED') ||
        ev.includes('ABORTED') ||
        ev.includes('CANCELLED') ||
        ev.includes('TERMINATED') ||
        ev.includes('ADMIN_CANCEL_RESERVATION')
      );

      if (b.paymentType === 'terminal') {
        if ((b.amountPaid || 0) >= (b.totalPrice || 0) && (b.totalPrice || 0) > 0) {
          vippsStatus = 'TERMINAL_BETALT';
          vippsAmount = Math.round((b.amountPaid || 0) * 100);
        } else {
          vippsStatus = 'TERMINAL_VENTER';
          vippsAmount = 0;
        }
      } else if (refundReceipt && (b.amountPaid || 0) === 0) {
        vippsStatus = 'REFUNDED';
        vippsAmount = Math.round(Math.abs(refundReceipt.amount) * 100);
      } else if (capturedReceipt) {
        vippsStatus = 'CAPTURED';
        vippsAmount = Math.round(capturedReceipt.amount * 100);
      } else if (['reservation', 'full', 'vipps'].includes(b.paymentType)) {
        if (b.status === 'confirmed' && (b.amountPaid || 0) > 0) {
          vippsStatus = 'CAPTURED';
          vippsAmount = Math.round((b.amountPaid || 0) * 100);
        } else if (hasAuthorizedWebhook && !failedWebhookEvent && b.status !== 'cancelled') {
          vippsStatus = 'AUTHORIZED';
          vippsAmount = Math.round((b.totalPrice || 0) * 100);
        } else if (b.status === 'cancelled' || failedWebhookEvent) {
          if (failedWebhookEvent?.includes('EXPIRED')) vippsStatus = 'EXPIRED';
          else if (failedWebhookEvent?.includes('ABORTED')) vippsStatus = 'ABORTED';
          else vippsStatus = 'CANCELLED';
          vippsAmount = 0;
        } else {
          vippsStatus = 'VENTER_PAA_BETALING';
          vippsAmount = 0;
        }
      } else if (['manual', 'system'].includes(b.paymentType) || (b.amountPaid || 0) === 0) {
        vippsStatus = 'MANUELL';
        vippsAmount = 0;
      }

      return {
        ...b,
        experienceName: b.experience?.name || b.experienceId,
        vippsStatus,
        vippsAmount,
        sessionPlan: sessionPlanSummaries.get(b.id) ?? null,
      };
    });

    return NextResponse.json(formattedBookings);
  } catch (error) {
    console.error("Failed to fetch admin bookings", error);
    return NextResponse.json({ error: 'Failed to fetch bookings' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const data = await req.json();

    // Ensure arrangement experience exists if one of the manual arrangements is selected
    const manualArrangements: Record<string, string> = {
      teambuilding: "Teambuilding",
      bursdag: "Bursdag",
      utdrikningslag: "Utdrikningslag",
      julebord: "Julebord",
      "vr-on-site": "VR On-Site",
      arrangement: "Arrangement",
    };

    if (data.experienceId && manualArrangements[data.experienceId]) {
      await prisma.experience.upsert({
        where: { id: data.experienceId },
        update: { name: manualArrangements[data.experienceId] },
        create: {
          id: data.experienceId,
          name: manualArrangements[data.experienceId],
          shortDescription: `${manualArrangements[data.experienceId]} i regi av KRS VR Arena`,
          type: "Arrangement",
          isActive: false,
          maxPlayers: 64,
        }
      });
    }

    const allowOverlap = Boolean(data.allowOverlap);
    const resolvedDuration = clampBookingDuration(Number(data.duration) || 90);

    // Check if main timeslot is booked
    const existing = await prisma.booking.findUnique({
      where: {
        experienceId_date_time: {
          experienceId: data.experienceId,
          date: data.date,
          time: data.time
        }
      }
    });

    if (existing && existing.status !== 'cancelled') {
        return NextResponse.json({ error: 'Valgt tidspunkt er allerede booket.' }, { status: 400 });
    }

    // Check exact minute overlap across the whole date
    const dayBookings = await prisma.booking.findMany({
      where: { date: data.date },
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
      { time: data.time, duration: resolvedDuration },
      dayBookings
    );

    if (conflicts.length > 0 && !allowOverlap) {
      return NextResponse.json(
        {
          error: 'Valgt tidspunkt og varighet overlapper med en annen booking eller sperret tid.',
          requiresOverride: true,
          conflicts,
        },
        { status: 409 }
      );
    }

    // Check if additional timeslots are booked (legacy shadowTimes if provided)
    if (Array.isArray(data.shadowTimes) && data.shadowTimes.length > 0) {
       for (const shadowTime of data.shadowTimes) {
          const shadowExisting = await prisma.booking.findUnique({
             where: {
               experienceId_date_time: {
                 experienceId: data.experienceId,
                 date: data.date,
                 time: shadowTime
               }
             }
          });
          if (shadowExisting && shadowExisting.status !== 'cancelled') {
             return NextResponse.json({ error: `Tidspunkt ${shadowTime} er dessverre allerede booket. Kan ikke utvide så lenge.` }, { status: 400 });
          }
       }
    }

    // 1. Delete existing if cancelled, to allow overwrite
    if (existing && existing.status === 'cancelled') {
       await prisma.booking.delete({ where: { id: existing.id }});
    }

    // 2. Create the main booking
    const targetExp = await prisma.experience.findUnique({
      where: { id: data.experienceId },
      select: { id: true, name: true, nameEn: true },
    });
    const isTactical = isTacticalArenaExperience(targetExp, data.experienceId);
    const isManual = isManualArrangementExperience(targetExp, data.experienceId);
    const effectivePlayers = Number(data.players) || 1;
    let resolvedPlayerTeams: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput = Prisma.JsonNull;

    if (isTactical) {
      const normalized = data.playerTeams
        ? normalizePlayerTeams(data.playerTeams, effectivePlayers)
        : null;
      resolvedPlayerTeams = normalized
        ? (migratePlayerTeamsToStableIds(normalized, effectivePlayers) as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;
    } else if (isManual) {
      if (data.playerTeams && typeof data.playerTeams === 'object' && !Array.isArray(data.playerTeams)) {
        const normalized = normalizePlayerTeams(data.playerTeams, effectivePlayers);
        const teams = normalized ?? createDefaultManualArrangementTeams(effectivePlayers);
        resolvedPlayerTeams = migratePlayerTeamsToStableIds(teams, effectivePlayers) as unknown as Prisma.InputJsonValue;
      } else {
        const defaultManual = createDefaultManualArrangementTeams(effectivePlayers, {
          enabled: true,
          readyForRoster: false,
          squadCount: 2,
        });
        resolvedPlayerTeams = migratePlayerTeamsToStableIds(defaultManual, effectivePlayers) as unknown as Prisma.InputJsonValue;
      }
    }

    const booking = await prisma.booking.create({
      data: {
        experienceId: data.experienceId,
        date: data.date,
        time: data.time,
        players: effectivePlayers,
        firstName: data.firstName || 'Manuell',
        lastName: data.lastName || 'Booking',
        playerNames: data.playerNames || [],
        playerTeams: resolvedPlayerTeams,
        email: data.email || 'ingen@epost.no',
        phone: data.phone || '',
        acceptedTerms: true,
        acceptedNewsletter: data.subscribeNewsletter || false,
        paymentType: data.paymentType || 'manual',
        totalPrice: data.totalPrice || 0,
        amountPaid: data.amountPaid || 0,
        status: data.status || 'confirmed',
        discountCode: null,
        bookingType: data.bookingType || 'private',
        companyName: data.companyName,
        internalNotes: data.internalNotes,
        duration: resolvedDuration,
        manageToken: crypto.randomBytes(32).toString('hex'),
      }
    });

    // 3. Create shadow bookings if they are blocking additional timeslots
    if (data.shadowTimes && data.shadowTimes.length > 0) {
        for (const shadowTime of data.shadowTimes) {
           // delete if there's a cancelled one blocking
           const shadowExisting = await prisma.booking.findUnique({
              where: {
                experienceId_date_time: {
                  experienceId: data.experienceId,
                  date: data.date,
                  time: shadowTime
                }
              }
           });
           if (shadowExisting && shadowExisting.status === 'cancelled') {
              await prisma.booking.delete({ where: { id: shadowExisting.id }});
           }

           await prisma.booking.create({
              data: {
                experienceId: data.experienceId,
                date: data.date,
                time: shadowTime,
                players: 0,
                firstName: 'Sperret',
                lastName: `(Tilbehør til booking ${data.time})`,
                email: 'system@sperret',
                phone: '',
                acceptedTerms: true,
                paymentType: 'system',
                totalPrice: 0,
                status: 'confirmed',
                bookingType: 'system',
                duration: 90,
                parentBookingId: booking.id,
                internalNotes: `Auto-generert tids-blokk for Hovedbooking ${booking.id}`
              }
           });
        }
    }

    // 4. Send Confirmation Email if requested
    if (data.sendConfirmation && booking.email && booking.email !== 'ingen@epost.no') {
       const { sendBookingConfirmationEmail } = await import('@/lib/email');
       const customText = data.customEmailText || "";
       await sendBookingConfirmationEmail(booking.email, booking, customText);
    }

    // 5. Alltid synkroniser kunde til Resend (Audience + Segment 415f5f22-314b-4144-96da-88b71d84e379)
    if (booking.email && booking.email !== 'ingen@epost.no') {
       const { addContactToNewsletter } = await import('@/lib/email');
       await addContactToNewsletter(booking.email, booking.firstName, booking.lastName).catch((err) =>
         console.error("Failed to sync contact to Resend in admin booking creation:", err)
       );
    }

    return NextResponse.json({ success: true, booking });
  } catch (error: any) {
    console.error("Admin booking creation failed:", error);
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'En av tidene er allerede booket.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Failed to create booking', details: error.message }, { status: 500 });
  }
}

