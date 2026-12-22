import { NextResponse } from "next/server";
import { Resend } from "resend";
import { prisma } from "@/lib/prisma";
import { sendAdminPushNotification } from "@/lib/push";
import {
  NYTTARS_LOUNGE_DATE,
  NYTTARS_LOUNGE_MAX_PLAYERS,
  NYTTARS_LOUNGE_MIN_PLAYERS,
  NYTTARS_LOUNGE_TIME,
} from "@/lib/nyttars-lounge";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const phoneDigits = phone.replace(/\D/g, "");
    const players = Number(body.players);
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

    if (!name) {
      return NextResponse.json({ error: "Oppgi navnet ditt." }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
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

    const message = note || "Ønsker plass på venteliste for Nyttårslounge 31. desember.";

    await prisma.contactInquiry.create({
      data: {
        formType: "nyttars_lounge_waitlist",
        name,
        email,
        phone,
        message,
        groupType: "privat",
        eventType: "Nyttårslounge Venteliste",
        peopleCount: String(players),
        date: NYTTARS_LOUNGE_DATE,
        time: NYTTARS_LOUNGE_TIME,
        status: "new",
        locale: "no",
      },
    });

    let adminEmail = "post@krsvr.no";
    try {
      const settingsDoc = await prisma.setting.findUnique({
        where: { key: "general" },
      });
      const val = settingsDoc?.value as { adminEmail?: string } | null;
      if (val?.adminEmail) adminEmail = val.adminEmail;
    } catch {
      // Fallback to post@krsvr.no
    }

    if (process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromAddress =
        process.env.RESEND_FROM_EMAIL || "KRS VR Arena <post@krsvr.no>";

      const safeName = escapeHtml(name);
      const safeEmail = escapeHtml(email);
      const safePhone = escapeHtml(phone);
      const safeMessage = escapeHtml(message);

      await Promise.allSettled([
        resend.emails.send({
          from: fromAddress,
          to: [adminEmail],
          replyTo: email,
          subject: `Venteliste Nyttårslounge: ${name} (${players} pers)`,
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #18181b; max-width: 560px; margin: 0 auto;">
              <img src="https://krsvr.no/krsvrarena_logo_sort.png" alt="KRS VR Arena" width="140" style="margin-bottom: 16px;" />
              <h2 style="margin: 0 0 12px;">Ny på venteliste – Nyttårslounge</h2>
              <p><strong>Navn:</strong> ${safeName}</p>
              <p><strong>E-post:</strong> ${safeEmail}</p>
              <p><strong>Telefon:</strong> ${safePhone}</p>
              <p><strong>Antall personer:</strong> ${players}</p>
              <p><strong>Dato:</strong> 31. desember 2026 kl. 21:00–01:00</p>
              <p><strong>Melding:</strong><br/>${safeMessage.replace(/\n/g, "<br/>")}</p>
            </div>
          `,
        }),
        resend.emails.send({
          from: fromAddress,
          to: [email],
          replyTo: adminEmail,
          subject: "Bekreftelse: Du står på venteliste til Nyttårslounge",
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #18181b; max-width: 560px; margin: 0 auto;">
              <img src="https://krsvr.no/krsvrarena_logo_sort.png" alt="KRS VR Arena" width="140" style="margin-bottom: 16px;" />
              <h2 style="margin: 0 0 12px;">Du står på venteliste</h2>
              <p>Hei ${safeName},</p>
              <p>Vi har registrert dere på ventelisten for <strong>Nyttårslounge torsdag 31. desember kl. 21:00–01:00</strong> (${players} personer).</p>
              <p>Dersom kvelden blir ledig, tar vi kontakt med deg så snart som mulig via e-post eller telefon.</p>
              <p style="margin-top: 20px;">Vennlig hilsen<br/>KRS VR Arena<br/>Industrigata 12, 4632 Kristiansand</p>
            </div>
          `,
        }),
      ]);
    }

    try {
      await sendAdminPushNotification({
        title: `Venteliste Nyttårslounge: ${name}`,
        body: `${players} personer • ${phone}`,
        url: "/admin",
        tag: `nyttars-waitlist-${Date.now()}`,
      });
    } catch (pushErr) {
      console.error("Failed to send Nyttårslounge waitlist push:", pushErr);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Nyttårslounge waitlist error:", error);
    return NextResponse.json(
      { error: "Kunne ikke registrere deg på ventelisten. Prøv igjen." },
      { status: 500 }
    );
  }
}
