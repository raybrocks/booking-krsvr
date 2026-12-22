import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getVippsConfig, getVippsAccessToken } from "@/lib/vipps";
import {
  NYTTARS_LOUNGE_BOOKING_MARKER,
  NYTTARS_LOUNGE_DATE,
  NYTTARS_LOUNGE_DEPOSIT_PRICE,
  NYTTARS_LOUNGE_DURATION_MINUTES,
  NYTTARS_LOUNGE_MAX_PLAYERS,
  NYTTARS_LOUNGE_MIN_PLAYERS,
  NYTTARS_LOUNGE_REMAINING_AFTER_DEPOSIT,
  NYTTARS_LOUNGE_TIME,
  NYTTARS_LOUNGE_TOTAL_PRICE,
  hasActiveNyttarsLoungeOverlap,
  isNyttarsLoungePastDeadline,
  type NyttarsLoungePaymentPlan,
} from "@/lib/nyttars-lounge";

const PENDING_EXPIRY_MS = 15 * 60 * 1000;

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(req: Request) {
  try {
    if (isNyttarsLoungePastDeadline()) {
      return NextResponse.json(
        {
          error:
            "Bestillingsfristen for Nyttårslounge (30. desember kl. 23:59) har passert.",
        },
        { status: 400 }
      );
    }

    const body = await req.json();
    const firstName =
      typeof body.firstName === "string" ? body.firstName.trim() : "";
    const lastName =
      typeof body.lastName === "string" ? body.lastName.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const phoneDigits = phone.replace(/\D/g, "");
    const players = Number(body.players);
    const paymentPlan: NyttarsLoungePaymentPlan =
      body.paymentPlan === "full" ? "full" : "deposit";
    const acceptedTerms = body.acceptedTerms === true;
    const acceptedNewsletter = Boolean(body.acceptedNewsletter);
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

    if (!firstName || !lastName) {
      return NextResponse.json(
        { error: "Oppgi både fornavn og etternavn." },
        { status: 400 }
      );
    }
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: "Oppgi en gyldig e-postadresse." },
        { status: 400 }
      );
    }
    if (phoneDigits.length < 8) {
      return NextResponse.json(
        { error: "Oppgi et gyldig telefonnummer (minst 8 siffer)." },
        { status: 400 }
      );
    }
    if (
      !Number.isInteger(players) ||
      players < NYTTARS_LOUNGE_MIN_PLAYERS ||
      players > NYTTARS_LOUNGE_MAX_PLAYERS
    ) {
      return NextResponse.json(
        {
          error: `Antall personer må være mellom ${NYTTARS_LOUNGE_MIN_PLAYERS} og ${NYTTARS_LOUNGE_MAX_PLAYERS}.`,
        },
        { status: 400 }
      );
    }
    if (!acceptedTerms) {
      return NextResponse.json(
        {
          error:
            "Du må bekrefte vilkårene (20 års aldersgrense, ingen medbrakt og ikke-refunderbart reservasjonsgebyr).",
        },
        { status: 400 }
      );
    }

    // Check Vipps configuration before creating any DB booking row
    let config;
    try {
      config = getVippsConfig();
    } catch {
      console.error("Missing Vipps credentials for Nyttårslounge checkout");
      return NextResponse.json(
        { error: "Betalingsløsningen er midlertidig utilgjengelig." },
        { status: 500 }
      );
    }

    // Check active overlaps on 2026-12-31
    const existingOnDate = await prisma.booking.findMany({
      where: { date: NYTTARS_LOUNGE_DATE },
      select: {
        id: true,
        experienceId: true,
        time: true,
        duration: true,
        status: true,
        createdAt: true,
      },
    });

    if (hasActiveNyttarsLoungeOverlap(existingOnDate)) {
      return NextResponse.json(
        {
          error:
            "Nyttårsloungen er dessverre allerede reservert. Du kan sette deg på venteliste.",
          code: "SOLD_OUT",
        },
        { status: 409 }
      );
    }

    // Pick a valid active experience (prefer Tactical Arena)
    const activeExperiences = await prisma.experience.findMany({
      where: { isActive: true },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true },
    });

    if (activeExperiences.length === 0) {
      return NextResponse.json(
        { error: "Ingen aktiv opplevelse funnet for booking." },
        { status: 500 }
      );
    }

    const tacticalExp = activeExperiences.find((e) =>
      e.name.toLowerCase().includes("tactical")
    );
    const orderedCandidates = tacticalExp
      ? [tacticalExp, ...activeExperiences.filter((e) => e.id !== tacticalExp.id)]
      : activeExperiences;

    const paymentType = paymentPlan === "deposit" ? "reservation" : "vipps";
    const vippsAmountNok =
      paymentPlan === "deposit"
        ? NYTTARS_LOUNGE_DEPOSIT_PRICE
        : NYTTARS_LOUNGE_TOTAL_PRICE;
    const planLabel =
      paymentPlan === "deposit"
        ? `Reservasjonsgebyr ${NYTTARS_LOUNGE_DEPOSIT_PRICE.toLocaleString("nb-NO")} kr (rest ${NYTTARS_LOUNGE_REMAINING_AFTER_DEPOSIT.toLocaleString("nb-NO")} kr i terminal)`
        : `Forhåndsbetaling hele beløpet (${NYTTARS_LOUNGE_TOTAL_PRICE.toLocaleString("nb-NO")} kr)`;
    const internalNotes = [
      NYTTARS_LOUNGE_BOOKING_MARKER,
      `Nyttårslounge kl. 21:00–01:00 (20+, åpen bar, ingen medbrakt).`,
      `Betalingsplan: ${planLabel}.`,
      `Ikke-refunderbart reservasjonsgebyr.`,
      note ? `Kundens kommentar: ${note}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const manageToken = crypto.randomBytes(24).toString("hex");
    const nowMs = Date.now();

    // Create or safely reuse an expired/cancelled slot row without touching receipts
    let booking: { id: string; paymentRef: string | null } | null = null;
    for (const candidate of orderedCandidates) {
      const slotRow = await prisma.booking.findUnique({
        where: {
          experienceId_date_time: {
            experienceId: candidate.id,
            date: NYTTARS_LOUNGE_DATE,
            time: NYTTARS_LOUNGE_TIME,
          },
        },
        select: {
          id: true,
          status: true,
          createdAt: true,
          paymentRef: true,
        },
      });

      if (!slotRow) {
        booking = await prisma.booking.create({
          data: {
            experienceId: candidate.id,
            date: NYTTARS_LOUNGE_DATE,
            time: NYTTARS_LOUNGE_TIME,
            duration: NYTTARS_LOUNGE_DURATION_MINUTES,
            players,
            firstName,
            lastName,
            email,
            phone,
            acceptedTerms: true,
            acceptedNewsletter,
            paymentType,
            totalPrice: NYTTARS_LOUNGE_TOTAL_PRICE,
            amountPaid: 0,
            status: "pending",
            bookingType: "arrangement",
            companyName: "Nyttårslounge",
            internalNotes,
            manageToken,
            locale: "no",
          },
          select: { id: true, paymentRef: true },
        });
        break;
      }

      const rowStatus = (slotRow.status || "").toLowerCase();
      const isExpiredPending =
        rowStatus === "pending" &&
        nowMs - new Date(slotRow.createdAt).getTime() > PENDING_EXPIRY_MS;
      const isReusable =
        rowStatus === "cancelled" ||
        rowStatus === "terminated" ||
        isExpiredPending;

      if (!isReusable) {
        return NextResponse.json(
          {
            error:
              "Nyttårsloungen er dessverre allerede reservert. Du kan sette deg på venteliste.",
            code: "SOLD_OUT",
          },
          { status: 409 }
        );
      }

      const receiptCount = await prisma.receipt.count({
        where: { bookingId: slotRow.id },
      });

      if (receiptCount === 0) {
        booking = await prisma.booking.update({
          where: { id: slotRow.id },
          data: {
            duration: NYTTARS_LOUNGE_DURATION_MINUTES,
            players,
            firstName,
            lastName,
            email,
            phone,
            acceptedTerms: true,
            acceptedNewsletter,
            paymentType,
            totalPrice: NYTTARS_LOUNGE_TOTAL_PRICE,
            amountPaid: 0,
            status: "pending",
            bookingType: "arrangement",
            companyName: "Nyttårslounge",
            internalNotes,
            manageToken,
            locale: "no",
            createdAt: new Date(),
          },
          select: { id: true, paymentRef: true },
        });
        break;
      }
      // If old cancelled row has an immutable receipt, try the next experienceId
    }

    if (!booking) {
      return NextResponse.json(
        { error: "Kunne ikke opprette reservasjon for Nyttårslounge akkurat nå." },
        { status: 409 }
      );
    }

    // Standardize returnUrl host to https://www.krsvr.no
    const protocol = req.headers.get("x-forwarded-proto") || "https";
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    let appBaseUrl =
      process.env.NEXT_PUBLIC_BASE_URL ||
      (host ? `${protocol}://${host}` : "https://www.krsvr.no");
    appBaseUrl = appBaseUrl.replace(/\/$/, "");
    if (appBaseUrl === "https://krsvr.no" || appBaseUrl === "http://krsvr.no") {
      appBaseUrl = "https://www.krsvr.no";
    }
    if (appBaseUrl.startsWith("http://")) {
      appBaseUrl = appBaseUrl.replace("http://", "https://");
    }
    if (appBaseUrl.includes("localhost")) {
      appBaseUrl = "https://www.krsvr.no";
    }

    let accessToken: string;
    try {
      accessToken = await getVippsAccessToken();
    } catch (err) {
      console.error("Vipps token error (Nyttårslounge):", err);
      await prisma.booking
        .update({ where: { id: booking.id }, data: { status: "cancelled" } })
        .catch(() => {});
      return NextResponse.json(
        { error: "Kunne ikke koble til Vipps. Prøv igjen om et øyeblikk." },
        { status: 500 }
      );
    }

    const vippsReference = booking.paymentRef
      ? `${booking.id}-${crypto.randomBytes(2).toString("hex")}`.slice(0, 50)
      : `${booking.id}-${crypto.randomBytes(2).toString("hex")}`.slice(0, 50);

    await prisma.booking.update({
      where: { id: booking.id },
      data: { paymentRef: vippsReference, amountPaid: 0 },
    });

    let customerObj: { phoneNumber: string } | undefined;
    let msisdn = "";
    if (phoneDigits.length === 8) msisdn = `47${phoneDigits}`;
    else if (phoneDigits.startsWith("47") && phoneDigits.length === 10)
      msisdn = phoneDigits;
    else if (phoneDigits.length > 8) msisdn = phoneDigits;
    if (msisdn && /^\d{8,15}$/.test(msisdn)) {
      customerObj = { phoneNumber: msisdn };
    }

    const description =
      paymentPlan === "deposit"
        ? "Nyttårslounge 31. des – Reservasjonsgebyr"
        : "Nyttårslounge 31. des – Privat leie";

    const epaymentRes = await fetch(`${config.baseUrl}/epayment/v1/payments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        client_id: config.clientId,
        client_secret: config.clientSecret,
        "Ocp-Apim-Subscription-Key": config.subscriptionKey,
        "Merchant-Serial-Number": config.merchantSerialNumber,
        Authorization: `Bearer ${accessToken}`,
        "Idempotency-Key": vippsReference,
        "Vipps-System-Name": "KrsVRArena",
        "Vipps-System-Version": "1.0.0",
        "Vipps-System-Plugin-Name": "KrsVRArena-Checkout",
        "Vipps-System-Plugin-Version": "1.0.0",
      },
      body: JSON.stringify({
        amount: {
          currency: "NOK",
          value: Math.round(vippsAmountNok * 100),
        },
        paymentMethod: { type: "WALLET" },
        ...(customerObj ? { customer: customerObj } : {}),
        reference: vippsReference,
        userFlow: "WEB_REDIRECT",
        returnUrl: `${appBaseUrl}/checkout/return?reference=${booking.id}`,
        paymentDescription: description,
      }),
    });

    const epaymentData = await epaymentRes.json().catch(() => ({}));

    if (!epaymentRes.ok || !epaymentData?.redirectUrl) {
      console.error("Vipps checkout failed (Nyttårslounge):", epaymentData);
      await prisma.booking
        .update({ where: { id: booking.id }, data: { status: "cancelled" } })
        .catch(() => {});
      return NextResponse.json(
        { error: "Kunne ikke starte Vipps-betaling. Prøv igjen." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      bookingId: booking.id,
      redirectUrl: epaymentData.redirectUrl,
    });
  } catch (error) {
    console.error("Nyttårslounge booking error:", error);
    return NextResponse.json(
      { error: "Noe gikk galt ved bestilling. Prøv igjen." },
      { status: 500 }
    );
  }
}
