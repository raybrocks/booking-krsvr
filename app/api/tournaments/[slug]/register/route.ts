import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getVippsAccessToken, getVippsConfig } from '@/lib/vipps';
import { sendAdminPushNotification } from '@/lib/push';
import { syncTournamentLinkedBooking } from '@/lib/tournament-service';
import {
  calculateTournamentTeamPrice,
  isActivePendingReservation,
  validateRegistrationInput,
} from '@/lib/tournaments';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanSlug = (slug || '').trim().toLowerCase();
    if (!cleanSlug) {
      return NextResponse.json({ error: 'Turnering mangler' }, { status: 400 });
    }

    const body = await req.json();

    const tournament = await prisma.tournament.findUnique({
      where: { slug: cleanSlug },
    });

    if (!tournament || tournament.status === 'draft') {
      return NextResponse.json({ error: 'Turnering ikke funnet.' }, { status: 404 });
    }

    if (tournament.status !== 'open') {
      return NextResponse.json(
        { error: 'Påmeldingen til denne turneringen er stengt.' },
        { status: 409 }
      );
    }

    const validated = validateRegistrationInput(body || {}, tournament);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const input = validated.data;
    const totalPrice = calculateTournamentTeamPrice(
      tournament.pricingMode,
      tournament.priceAmount,
      input.players
    );
    const manageToken = crypto.randomBytes(32).toString('hex');

    // Serialize registration checks for this tournament inside a row-locked transaction
    const txOutcome = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${tournament.id} FOR UPDATE`;

      const existingRegs = await tx.tournamentRegistration.findMany({
        where: {
          tournamentId: tournament.id,
          status: { in: ['confirmed', 'pending_payment', 'waitlist'] },
        },
        select: {
          id: true,
          teamName: true,
          status: true,
          createdAt: true,
        },
      });

      const nowMs = Date.now();
      const lowerTeam = input.teamName.toLowerCase();
      const duplicateTeam = existingRegs.find((r) => {
        if (r.teamName.trim().toLowerCase() !== lowerTeam) return false;
        if (r.status === 'pending_payment') {
          return isActivePendingReservation(r, nowMs);
        }
        return true;
      });

      if (duplicateTeam) {
        return {
          kind: 'error' as const,
          status: 409,
          error: `Lagnavnet «${input.teamName}» er allerede påmeldt i denne turneringen. Velg et annet lagnavn.`,
        };
      }

      const activeReservedCount = existingRegs.filter(
        (r) => r.status === 'confirmed' || isActivePendingReservation(r, nowMs)
      ).length;

      const isFull = activeReservedCount >= tournament.maxTeams;
      if (isFull && !tournament.allowWaitlist) {
        return {
          kind: 'error' as const,
          status: 409,
          error: 'Turneringen er dessverre fullbooket.',
        };
      }

      const effectivePaymentType =
        isFull || totalPrice <= 0 ? 'terminal' : input.paymentType;

      const initialStatus = isFull
        ? 'waitlist'
        : effectivePaymentType === 'vipps'
          ? 'pending_payment'
          : 'confirmed';

      const created = await tx.tournamentRegistration.create({
        data: {
          tournamentId: tournament.id,
          teamName: input.teamName,
          players: input.players,
          playerNames: input.playerNames,
          playerBirthYears: input.playerBirthYears,
          captainName: input.captainName,
          captainEmail: input.captainEmail,
          captainPhone: input.captainPhone,
          note: input.note,
          status: initialStatus,
          paymentType: effectivePaymentType,
          totalPrice,
          amountPaid: 0,
          isPaid: false,
          manageToken,
          acceptedTerms: input.acceptedTerms,
          acceptedNewsletter: input.acceptedNewsletter,
        },
      });

      return {
        kind: 'created' as const,
        registration: created,
        initialStatus,
        effectivePaymentType,
      };
    });

    if (txOutcome.kind === 'error') {
      return NextResponse.json({ error: txOutcome.error }, { status: txOutcome.status });
    }

    const { registration, initialStatus, effectivePaymentType } = txOutcome;

    // Waitlist or Terminal / 0 kr confirmed registrations finish immediately without Vipps redirect
    if (initialStatus !== 'pending_payment') {
      if (initialStatus === 'confirmed') {
        await syncTournamentLinkedBooking(tournament.id);
      }

      try {
        const { sendTournamentRegistrationEmail } = await import('@/lib/email');
        await sendTournamentRegistrationEmail(registration.captainEmail, {
          registrationId: registration.id,
          manageToken: registration.manageToken,
          captainName: registration.captainName,
          tournamentTitle: tournament.title,
          date: tournament.date,
          time: tournament.time,
          duration: tournament.duration,
          teamName: registration.teamName,
          players: registration.players,
          playerNames: registration.playerNames,
          status: initialStatus === 'waitlist' ? 'waitlist' : 'confirmed',
          paymentType: registration.paymentType,
          totalPrice: registration.totalPrice,
          amountPaid: registration.amountPaid,
          isPaid: registration.isPaid,
        });
      } catch (emailErr) {
        console.error('Failed to send tournament confirmation email:', emailErr);
      }

      if (input.acceptedNewsletter) {
        const parts = input.captainName.split(/\s+/);
        const firstName = parts[0] || input.captainName;
        const lastName = parts.slice(1).join(' ');
        import('@/lib/email')
          .then(({ addContactToNewsletter }) =>
            addContactToNewsletter(input.captainEmail, firstName, lastName)
          )
          .catch((e) => console.error('Tournament newsletter sync failed:', e));
      }

      try {
        await sendAdminPushNotification({
          title:
            initialStatus === 'waitlist'
              ? `Venteliste: ${registration.teamName}`
              : `Nytt lag påmeldt: ${registration.teamName}`,
          body: `${tournament.title} · ${registration.players} spillere · ${
            initialStatus === 'waitlist' ? 'Venteliste' : 'Betaler ved oppmøte'
          }`,
          url: '/admin?tab=tournaments',
          tag: `tournament-reg-${registration.id}`,
        });
      } catch (pushErr) {
        console.error('Failed to send admin push notification on tournament registration:', pushErr);
      }

      return NextResponse.json(
        {
          success: true,
          status: initialStatus,
          paymentType: effectivePaymentType,
          registrationId: registration.id,
          manageToken: registration.manageToken,
          totalPrice: registration.totalPrice,
        },
        { status: 201 }
      );
    }

    // Vipps ePayment v1 checkout session
    let config;
    try {
      config = getVippsConfig();
    } catch {
      await prisma.tournamentRegistration.update({
        where: { id: registration.id },
        data: { status: 'cancelled' },
      });
      return NextResponse.json(
        { error: 'Betalingsløsningen er ikke konfigurert.' },
        { status: 500 }
      );
    }

    const protocol = req.headers.get('x-forwarded-proto') || 'https';
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    let appBaseUrl =
      process.env.NEXT_PUBLIC_BASE_URL || (host ? `${protocol}://${host}` : 'https://www.krsvr.no');
    appBaseUrl = appBaseUrl.replace(/\/$/, '');
    if (appBaseUrl === 'https://krsvr.no' || appBaseUrl === 'http://krsvr.no') {
      appBaseUrl = 'https://www.krsvr.no';
    }
    if (appBaseUrl.startsWith('http://')) {
      appBaseUrl = appBaseUrl.replace('http://', 'https://');
    }
    if (appBaseUrl.includes('localhost')) {
      appBaseUrl = 'https://www.krsvr.no';
    }

    let accessToken: string;
    try {
      accessToken = await getVippsAccessToken();
    } catch (err) {
      console.error('Vipps Token Error for tournament registration:', err);
      await prisma.tournamentRegistration.update({
        where: { id: registration.id },
        data: { status: 'cancelled' },
      });
      return NextResponse.json(
        { error: 'Kunne ikke kontakte Vipps akkurat nå.' },
        { status: 500 }
      );
    }

    const vippsReference = `TRN-${registration.id}`.slice(0, 50);
    await prisma.tournamentRegistration.update({
      where: { id: registration.id },
      data: { paymentRef: vippsReference },
    });

    const cleanPhone = input.captainPhone.replace(/\D/g, '');
    let msisdn = '';
    if (cleanPhone.length === 8) msisdn = `47${cleanPhone}`;
    else if (cleanPhone.startsWith('47') && cleanPhone.length === 10) msisdn = cleanPhone;
    else if (cleanPhone.length > 8) msisdn = cleanPhone;

    const customerObj =
      msisdn && /^\d{8,15}$/.test(msisdn) ? { phoneNumber: msisdn } : undefined;
    const amountInOre = Math.round(totalPrice * 100);
    const returnUrl = `${appBaseUrl}/turnering/${encodeURIComponent(
      tournament.slug
    )}/kvittering?ref=${encodeURIComponent(registration.id)}`;

    const epaymentRes = await fetch(`${config.baseUrl}/epayment/v1/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        'Ocp-Apim-Subscription-Key': config.subscriptionKey,
        'Merchant-Serial-Number': config.merchantSerialNumber,
        Authorization: `Bearer ${accessToken}`,
        'Idempotency-Key': vippsReference,
        'Vipps-System-Name': 'KrsVRArena',
        'Vipps-System-Version': '1.0.0',
        'Vipps-System-Plugin-Name': 'KrsVRArena-Tournament',
        'Vipps-System-Plugin-Version': '1.0.0',
      },
      body: JSON.stringify({
        amount: {
          currency: 'NOK',
          value: amountInOre,
        },
        paymentMethod: {
          type: 'WALLET',
        },
        ...(customerObj ? { customer: customerObj } : {}),
        reference: vippsReference,
        userFlow: 'WEB_REDIRECT',
        returnUrl,
        paymentDescription: `KRS VR Arena - ${tournament.title} (${registration.teamName})`.slice(
          0,
          100
        ),
      }),
    });

    if (!epaymentRes.ok) {
      const errText = await epaymentRes.text();
      console.error('Vipps create tournament payment error:', errText);
      await prisma.tournamentRegistration.update({
        where: { id: registration.id },
        data: { status: 'cancelled' },
      });
      return NextResponse.json(
        { error: 'Kunne ikke opprette Vipps-betaling.' },
        { status: 500 }
      );
    }

    const paymentData = await epaymentRes.json();

    return NextResponse.json(
      {
        success: true,
        status: 'pending_payment',
        paymentType: 'vipps',
        registrationId: registration.id,
        redirectUrl: paymentData.redirectUrl,
        reference: paymentData.reference,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Tournament registration error:', error);
    return NextResponse.json(
      { error: 'En feil oppstod ved påmelding' },
      { status: 500 }
    );
  }
}
