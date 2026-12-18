import React from 'react';
import { Resend } from 'resend';
import { render } from '@react-email/components';
import { prisma } from './prisma';
import { BookingConfirmationEmail } from '@/components/emails/BookingConfirmationEmail';
import { NameListReminderEmail } from '@/components/emails/NameListReminderEmail';
import { BookingCancellationEmail } from '@/components/emails/BookingCancellationEmail';
import { RefundReceiptEmail } from '@/components/emails/RefundReceiptEmail';
import { AdminNewBookingEmail } from '@/components/emails/AdminNewBookingEmail';
import { AdminBookingUpdateEmail } from '@/components/emails/AdminBookingUpdateEmail';
import { AdminBookingCancellationEmail } from '@/components/emails/AdminBookingCancellationEmail';
import { AdminNameListReminderEmail } from '@/components/emails/AdminNameListReminderEmail';
import { EmployeeInviteEmail } from '@/components/emails/EmployeeInviteEmail';
import { ReviewRequestEmail } from '@/components/emails/ReviewRequestEmail';
import { AdminReviewRequestReceiptEmail } from '@/components/emails/AdminReviewRequestReceiptEmail';
import { GiftCardCustomerEmail } from '@/components/emails/GiftCardCustomerEmail';
import { GiftCardBuyerReceiptEmail } from '@/components/emails/GiftCardBuyerReceiptEmail';
import { AdminNewGiftCardEmail } from '@/components/emails/AdminNewGiftCardEmail';
import { RosterReadyEmail } from '@/components/emails/RosterReadyEmail';
import { TournamentRegistrationEmail } from '@/components/emails/TournamentRegistrationEmail';
import { TournamentCancellationEmail } from '@/components/emails/TournamentCancellationEmail';
import { formatOsloDate, formatOsloDateTime } from '@/lib/giftcard-schedule';
import { isRosterSquadEditorReady, normalizePlayerTeams } from '@/lib/tactical-arena';

const resend = new Resend(process.env.RESEND_API_KEY);

async function getAdminEmail() {
  try {
    const settingsDoc = await prisma.setting.findUnique({
      where: { key: 'general' }
    });
    if (settingsDoc && settingsDoc.value) {
      const settingsData = settingsDoc.value as any;
      if (settingsData && settingsData.adminEmail) {
        return settingsData.adminEmail;
      }
    }
  } catch (e) {
    console.error("Failed to fetch admin email", e);
  }
  return "post@krsvr.no";
}

export async function sendEmail(
  to: string, 
  bookingDetails: any,
  _experienceDetails: any,
  _generalSettings: any
) {
  return sendBookingConfirmationEmail(to, bookingDetails, "");
}

export async function sendBookingConfirmationEmail(
  to: string, 
  bookingDetails: any,
  customText: string = "",
  options?: { subject?: string; isUpdate?: boolean }
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Email not sent.");
    return null;
  }

  const adminEmail = await getAdminEmail();
  let { id, manageToken, firstName, lastName, date, time, players, totalPrice, amountPaid, experienceId, paymentType, discountCode, giftCardCode, giftCardAmount, locale } = bookingDetails;
  const isEn = locale === 'en';
  
  if (!manageToken && id) {
    const crypto = await import('crypto');
    manageToken = crypto.randomBytes(32).toString('hex');
    try {
      await prisma.booking.update({
        where: { id },
        data: { manageToken }
      });
    } catch (e) {
      console.error("Failed to set manageToken on booking:", e);
    }
  }

  const manageUrl = isEn
    ? `https://krsvr.no/en/booking/manage/${id}?token=${manageToken}`
    : `https://krsvr.no/booking/manage/${id}?token=${manageToken}`;
  
  let experienceTitle = "VR Experience";
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp) {
        experienceTitle = (isEn && exp.nameEn) ? exp.nameEn : (exp.name || "VR Experience");
      }
    } catch (e) {
      console.error("Error fetching experience title:", e);
    }
  }

  const isUpdate = !!options?.isUpdate;
  const defaultSubject = isEn
    ? (isUpdate ? 'Updated Booking Confirmation - KRS VR Arena' : 'Booking Confirmation & Receipt - KRS VR Arena')
    : (isUpdate ? 'Oppdatert bestillingsbekreftelse - KRS VR Arena' : 'Bestillingsbekreftelse og kvittering - KRS VR Arena');
  const emailSubject = options?.subject || defaultSubject;

  try {
    const html = await render(
      React.createElement(BookingConfirmationEmail, {
        firstName,
        lastName,
        experienceTitle,
        date,
        time,
        players: Number(players) || 1,
        totalPrice: Number(totalPrice) || 0,
        amountPaid: Number(amountPaid) || 0,
        paymentType,
        discountCode: discountCode || null,
        giftCardCode: giftCardCode || null,
        giftCardAmount: Number(giftCardAmount) || 0,
        manageUrl,
        customText,
        adminEmail,
        isUpdate,
        locale: isEn ? 'en' : 'no',
      })
    );

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to,
      replyTo: adminEmail,
      subject: emailSubject,
      html,
    });
    
    if (error) {
      console.error("Resend API returned an error:", error);
      return null;
    }
    
    // Automatisk synkroniser kunden til Resend Contacts (Audience + Segment)
    addContactToNewsletter(to, firstName, lastName).catch((err) => {
      console.error("Auto-sync contact to Resend failed in sendBookingConfirmationEmail:", err);
    });

    return data;
  } catch (error) {
    console.error("Failed to send booking confirmation email:", error);
    return null;
  }
}

export async function sendNameListDailyReminderEmail(bookingDetails: any) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Reminder email not sent.");
    return null;
  }

  const adminEmail = await getAdminEmail();
  let { id, manageToken, firstName, lastName, date, time, players, email, experienceId, locale } = bookingDetails;
  const isEn = locale === 'en';
  
  if (!manageToken && id) {
    const crypto = await import('crypto');
    manageToken = crypto.randomBytes(32).toString('hex');
    try {
      await prisma.booking.update({
        where: { id },
        data: { manageToken }
      });
    } catch (e) {
      console.error("Failed to set manageToken on booking in reminder:", e);
    }
  }

  const manageUrl = isEn
    ? `https://krsvr.no/en/booking/manage/${id}?token=${manageToken}`
    : `https://krsvr.no/booking/manage/${id}?token=${manageToken}`;
  
  let experienceTitle = "VR Experience";
  let expObj: any = bookingDetails.experience || null;
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp) {
        expObj = exp;
        experienceTitle = (isEn && exp.nameEn) ? exp.nameEn : (exp.name || "VR Experience");
      }
    } catch (e) {}
  }

  let squadCount: number | undefined = undefined;
  if (isRosterSquadEditorReady(expObj, experienceId, bookingDetails.playerTeams)) {
    const normalizedTeams = normalizePlayerTeams(bookingDetails.playerTeams, Number(players) || 1);
    squadCount = normalizedTeams?.squadCount ?? 2;
  }

  try {
    const html = await render(
      React.createElement(NameListReminderEmail, {
        firstName,
        lastName,
        experienceTitle,
        date,
        time,
        players: Number(players) || 1,
        squadCount,
        manageUrl,
        adminEmail,
        locale: isEn ? 'en' : 'no',
      })
    );

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to: email,
      replyTo: adminEmail,
      subject: isEn
        ? `Reminder: Player list for your VR experience on ${date} at ${time}`
        : `Påminnelse: Vi trenger navneliste til deres opplevelse den ${date} kl. ${time}`,
      html,
    });
    
    if (error) {
      console.error("Resend reminder error:", error);
      return null;
    }
    
    return data;
  } catch (error) {
    console.error("Failed to send reminder email:", error);
    return null;
  }
}

export async function sendRosterReadyEmail(bookingDetails: any) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Roster ready email not sent.");
    return null;
  }

  const adminEmail = await getAdminEmail();
  let { id, manageToken, firstName, lastName, date, time, players, email, experienceId, locale, playerTeams } = bookingDetails;
  if (!email || email === 'ingen@epost.no' || String(email).includes('system@sperret')) {
    return null;
  }

  const isEn = locale === 'en';

  if (!manageToken && id) {
    const crypto = await import('crypto');
    manageToken = crypto.randomBytes(32).toString('hex');
    try {
      await prisma.booking.update({
        where: { id },
        data: { manageToken },
      });
    } catch (e) {
      console.error("Failed to set manageToken on booking in sendRosterReadyEmail:", e);
    }
  }

  const manageUrl = isEn
    ? `https://krsvr.no/en/booking/manage/${id}?token=${manageToken}`
    : `https://krsvr.no/booking/manage/${id}?token=${manageToken}`;

  let experienceTitle = bookingDetails.experience?.name || "Arrangement";
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp) {
        experienceTitle = (isEn && exp.nameEn) ? exp.nameEn : (exp.name || experienceTitle);
      }
    } catch (e) {}
  }

  const normalizedTeams = normalizePlayerTeams(playerTeams, Number(players) || 1);
  const squadCount = normalizedTeams?.squadCount ?? 2;

  try {
    const html = await render(
      React.createElement(RosterReadyEmail, {
        firstName,
        lastName,
        experienceTitle,
        date,
        time,
        players: Number(players) || 1,
        squadCount,
        manageUrl,
        adminEmail,
        locale: isEn ? 'en' : 'no',
      })
    );

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to: email,
      replyTo: adminEmail,
      subject: isEn
        ? `Player list and team setup ready for ${date} at ${time}`
        : `Laginndeling og navneliste er klar: ${experienceTitle} den ${date} kl. ${time}`,
      html,
    });

    if (error) {
      console.error("Resend roster ready email error:", error);
      return null;
    }

    return data;
  } catch (error) {
    console.error("Failed to send roster ready email:", error);
    return null;
  }
}

export async function sendBookingCancellationEmail(
  to: string,
  bookingDetails: any,
  amountRefunded?: number
) {
  if (!process.env.RESEND_API_KEY) return null;
  const adminEmail = await getAdminEmail();
  const { firstName, lastName, date, time, experienceId, locale } = bookingDetails;
  const isEn = locale === 'en';

  let experienceTitle = "VR Experience";
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp) {
        experienceTitle = (isEn && exp.nameEn) ? exp.nameEn : (exp.name || "VR Experience");
      }
    } catch (e) {}
  }

  try {
    const html = await render(
      React.createElement(BookingCancellationEmail, {
        firstName,
        lastName,
        experienceTitle,
        date,
        time,
        amountRefunded,
        adminEmail,
        locale: isEn ? 'en' : 'no',
      })
    );

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to,
      replyTo: adminEmail,
      subject: isEn ? 'Booking Cancellation - KRS VR Arena' : 'Kansellering av booking - KRS VR Arena',
      html,
    });
    
    if (error) console.error("Resend cancellation error:", error);
    return data;
  } catch (error) {
    console.error("Failed to send cancellation email:", error);
    return null;
  }
}

export async function sendRefundReceiptEmail(
  to: string,
  refundDetails: any
) {
  if (!process.env.RESEND_API_KEY) return null;
  const adminEmail = await getAdminEmail();
  const { booking, refundAmount, receiptId, firstName, lastName, paymentRef, date, time } = refundDetails;

  const fName = firstName || booking?.firstName || 'Kunde';
  const lName = lastName || booking?.lastName || '';
  const d = date || booking?.date || '';
  const t = time || booking?.time || '';
  const ref = paymentRef || receiptId || booking?.paymentId || 'Vipps Refusjon';
  const amount = Number(refundAmount) || 0;

  try {
    const html = await render(
      React.createElement(RefundReceiptEmail, {
        firstName: fName,
        lastName: lName,
        refundAmount: amount,
        paymentRef: ref,
        date: d,
        time: t,
        adminEmail,
      })
    );

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to,
      replyTo: adminEmail,
      subject: `Kvittering for refusjon - KRS VR Arena`,
      html,
    });
    
    if (error) {
      console.error("Resend error on refund email:", error);
      return null;
    }
    return data;
  } catch (error) {
    console.error("Failed to send refund email:", error);
    return null;
  }
}

export async function sendAdminNewBookingNotification(bookingDetails: any) {
  if (!process.env.RESEND_API_KEY) return null;
  const adminEmail = await getAdminEmail();
  const { firstName, lastName, email, phone, date, time, players, totalPrice, amountPaid, paymentType, discountCode, giftCardCode, giftCardAmount, bookingType, companyName, internalNotes, experienceId } = bookingDetails;
  
  let experienceTitle = "VR Experience";
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp && exp.name) experienceTitle = exp.name;
    } catch (e) {}
  }

  const isTerminal = paymentType === 'terminal' || (amountPaid === 0 && (totalPrice || 0) > 0);

  try {
    const html = await render(
      React.createElement(AdminNewBookingEmail, {
        firstName,
        lastName,
        email,
        phone,
        experienceTitle,
        date,
        time,
        players: Number(players) || 1,
        totalPrice: Number(totalPrice) || 0,
        amountPaid: Number(amountPaid) || 0,
        paymentType,
        discountCode: discountCode || null,
        giftCardCode: giftCardCode || null,
        giftCardAmount: Number(giftCardAmount) || 0,
        bookingType,
        companyName,
        internalNotes,
        adminEmail,
      })
    );

    const subjectPrefix = isTerminal ? 'Ny booking (Kortterminal - ubetalt)' : 'Ny booking registrert';
    const discountSuffix = discountCode ? ` [Rabattkode: ${discountCode}]` : '';

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena Admin <booking@donotreply.krsvr.no>',
      to: adminEmail,
      subject: `${subjectPrefix}: ${date} kl ${time} - ${firstName} ${lastName}${discountSuffix}`,
      html,
    });
    
    if (error) console.error("Admin resend error:", error);
    return data;
  } catch (err) {
    console.error("Failed to send admin email:", err);
    return null;
  }
}

export async function sendAdminBookingUpdateNotification(
  bookingDetails: any,
  changes?: {
    timeChanged?: boolean;
    experienceChanged?: boolean;
    playersChanged?: boolean;
    namesUpdated?: boolean;
    oldDate?: string;
    oldTime?: string;
    oldPlayers?: number;
    oldExperienceName?: string;
  }
) {
  if (!process.env.RESEND_API_KEY) return null;
  const adminEmail = await getAdminEmail();
  const { firstName, lastName, email, date, time, players, experienceId, playerNames } = bookingDetails;
  
  let experienceTitle: string | undefined;
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp && exp.name) experienceTitle = exp.name;
    } catch (e) {}
  }

  const timeChanged = Boolean(changes?.timeChanged);
  const playersChanged = Boolean(changes?.playersChanged);
  const namesUpdated = Boolean(changes?.namesUpdated);

  let changeType: 'time' | 'players' | 'names' | 'names_and_players' | 'multiple' = 'time';
  let subject = `Booking oppdatert av kunde: ${firstName} ${lastName}`;

  if (namesUpdated && !timeChanged && !playersChanged) {
    changeType = 'names';
    subject = `Navneliste oppdatert av kunde: ${firstName} ${lastName} (${date} kl ${time})`;
  } else if (namesUpdated && playersChanged && !timeChanged) {
    changeType = 'names_and_players';
    subject = `Navneliste og deltakere oppdatert: ${firstName} ${lastName} (${players} pers)`;
  } else if (playersChanged && !timeChanged && !namesUpdated) {
    changeType = 'players';
    subject = `Deltakerantall endret av kunde: ${firstName} ${lastName} (${players} pers)`;
  } else if (timeChanged) {
    changeType = 'time';
    subject = `Tidspunkt endret av kunde: ${firstName} ${lastName} (${date} kl ${time})`;
  } else if (changes?.experienceChanged && !timeChanged) {
    changeType = 'multiple';
    subject = `Opplevelse endret av kunde: ${firstName} ${lastName} (${experienceTitle || 'VR'})`;
  }

  try {
    const html = await render(
      React.createElement(AdminBookingUpdateEmail, {
        firstName,
        lastName,
        email,
        date,
        time,
        oldDate: changes?.oldDate,
        oldTime: changes?.oldTime,
        players: players ? Number(players) : undefined,
        oldPlayers: changes?.oldPlayers ? Number(changes.oldPlayers) : undefined,
        experienceTitle,
        oldExperienceTitle: changes?.oldExperienceName,
        playerNames: Array.isArray(playerNames) ? playerNames : undefined,
        changeType,
        adminEmail,
      })
    );

    await resend.emails.send({
      from: 'KRS VR Arena Admin <booking@donotreply.krsvr.no>',
      to: adminEmail,
      subject,
      html,
    });
  } catch (err) {
    console.error("Failed to send admin update email:", err);
  }
}

export async function sendAdminBookingCancellationNotification(bookingDetails: any) {
  if (!process.env.RESEND_API_KEY) return null;
  const adminEmail = await getAdminEmail();
  const { firstName, lastName, email, date, time, amountPaid, experienceId } = bookingDetails;
  
  let experienceTitle: string | undefined;
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp && exp.name) experienceTitle = exp.name;
    } catch (e) {}
  }

  try {
    const html = await render(
      React.createElement(AdminBookingCancellationEmail, {
        firstName,
        lastName,
        email,
        date,
        time,
        experienceTitle,
        amountPaid: amountPaid ? Number(amountPaid) : undefined,
        adminEmail,
      })
    );

    await resend.emails.send({
      from: 'KRS VR Arena Admin <booking@donotreply.krsvr.no>',
      to: adminEmail,
      subject: `Booking kansellert av kunde: ${firstName} ${lastName}`,
      html,
    });
  } catch (err) {
    console.error("Failed to send admin cancellation email:", err);
  }
}

export async function sendAdminNameListReminderNotification(
  bookingDetails: any,
  meta?: { validNamesCount?: number; reminderCount?: number }
) {
  if (!process.env.RESEND_API_KEY) return null;
  const adminEmail = await getAdminEmail();
  const { firstName, lastName, email, phone, date, time, players, bookingType, companyName, experienceId, playerNames, reminderCount: bookingReminderCount } = bookingDetails;
  
  let experienceTitle: string | undefined;
  if (experienceId) {
    try {
      const exp = await prisma.experience.findUnique({ where: { id: experienceId } });
      if (exp && exp.name) experienceTitle = exp.name;
    } catch (e) {}
  }

  const validNamesCount = meta?.validNamesCount !== undefined 
    ? meta.validNamesCount 
    : (playerNames || []).filter((n: string) => n && n.trim().length > 0).length;
    
  const reminderNumber = meta?.reminderCount !== undefined
    ? meta.reminderCount
    : (bookingReminderCount || 1);

  try {
    const html = await render(
      React.createElement(AdminNameListReminderEmail, {
        firstName,
        lastName,
        email,
        phone,
        date,
        time,
        players: Number(players) || 1,
        validNamesCount,
        reminderCount: reminderNumber,
        experienceTitle,
        bookingType,
        companyName,
        adminEmail,
      })
    );

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena Admin <booking@donotreply.krsvr.no>',
      to: adminEmail,
      subject: `Kunde purret for navneliste: ${firstName} ${lastName} (${date} kl ${time})`,
      html,
    });

    if (error) console.error("Admin name list reminder resend error:", error);
    return data;
  } catch (err) {
    console.error("Failed to send admin name list reminder notification:", err);
    return null;
  }
}

export interface WeeklySummaryReportData {
  pastWeek: {
    periodLabel: string;
    completedBookingsCount: number;
    totalPlayers: number;
    avgGroupSize: number | string;
    vippsPaid: number;
    terminalPaid?: number;
    giftCardUsed?: number;
    goodwillUsed?: number;
    expectedCash: number;
    totalEstimatedRevenue: number;
    cancelledCount: number;
    popularExperiences: { name: string; count: number }[];
  };
  upcomingWeek: {
    periodLabel: string;
    bookingCount: number;
    totalPlayers: number;
    vippsPaid: number;
    terminalPaid?: number;
    giftCardUsed?: number;
    goodwillUsed?: number;
    expectedCash: number;
    totalEstimatedRevenue: number;
    bookings: Array<{
      id?: string;
      dateNice: string;
      time: string;
      duration?: number;
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      players: number;
      experienceName: string;
      bookingType: string;
      paymentType: string;
      totalPrice: number;
      amountPaid: number;
      remainingCash?: number;
      discountCode?: string | null;
      giftCardCode?: string | null;
      giftCardAmount?: number;
      staffName?: string;
      staffId?: string;
    }>;
  };
}

export async function sendWeeklyAdminSummary(
  firstArg: string | WeeklySummaryReportData,
  secondArg?: WeeklySummaryReportData | string
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Weekly summary email not sent.");
    return null;
  }

  let reportData: WeeklySummaryReportData;
  let recipientOverride: string | undefined;

  if (typeof firstArg === 'string') {
    recipientOverride = firstArg || undefined;
    reportData = secondArg as WeeklySummaryReportData;
  } else {
    reportData = firstArg;
    recipientOverride = secondArg as string | undefined;
  }

  const adminEmail = await getAdminEmail();
  const recipient = recipientOverride || adminEmail;
  const { pastWeek, upcomingWeek } = reportData;

  const experienceListHtml = (pastWeek.popularExperiences || [])
    .map(exp => `<li style="margin-bottom: 4px; color: #374151;">${exp.name}: <strong>${exp.count} stk</strong></li>`)
    .join('');

  const upcomingRowsHtml = (upcomingWeek.bookings || [])
    .map((b) => {
      const remaining = typeof b.remainingCash === 'number'
        ? b.remainingCash
        : Math.max(0, (b.totalPrice || 0) - Math.max(b.amountPaid || 0, b.giftCardAmount || 0));
      const statusBadge = remaining === 0
        ? `<span style="color: #059669; font-weight: 600;">Betalt</span>`
        : `<span style="color: #b45309; font-weight: 600;">Gjenstår ${remaining.toLocaleString('no-NO')} kr</span>`;
      const extras = [
        b.discountCode ? `Rabatt: ${b.discountCode}` : '',
        b.giftCardCode ? `Gavekort: ${b.giftCardCode}` : '',
      ].filter(Boolean).join(' &bull; ');

      return `
      <div style="background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 16px; margin-bottom: 8px;">
        <div style="font-weight: 600; font-size: 14px; color: #111827;">
          ${b.dateNice} kl. ${b.time} &bull; ${b.experienceName}
        </div>
        <div style="font-size: 13px; color: #4b5563; margin-top: 4px;">
          ${b.firstName} ${b.lastName} (${b.players} pers) &bull; ${b.phone} &bull; <span style="color: #7c3aed;">${b.paymentType}</span> &bull; ${statusBadge}
        </div>
        ${extras ? `<div style="font-size: 12px; color: #6b7280; margin-top: 3px;">${extras}</div>` : ''}
      </div>
    `;
    }).join('');

  const html = `
    <!DOCTYPE html>
    <html lang="no">
    <head><meta charset="utf-8"/></head>
    <body style="background-color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 32px 12px;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
        <div style="padding: 28px 32px 20px 32px; border-bottom: 1px solid #f0f0f2;">
          <img src="https://krsvr.no/krsvrarena_logo_sort.png" alt="KRS VR ARENA" width="140" style="display: block; max-width: 140px; height: auto;" />
        </div>
        <div style="padding: 32px; color: #1f2937;">
          <h1 style="font-size: 20px; font-weight: 700; color: #111827; margin: 0 0 16px 0;">Ukentlig oppsummering og vaktplan</h1>
          <p style="font-size: 14px; line-height: 1.5; color: #374151;">Her er oppsummeringen for perioden ${pastWeek.periodLabel} og planlagte bookinger for neste uke.</p>
          
          <h2 style="font-size: 15px; font-weight: 600; color: #111827; margin: 24px 0 8px 0; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px;">Forrige uke (${pastWeek.periodLabel})</h2>
          <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px; font-size: 13.5px; color: #374151;">
            <p style="margin: 4px 0;"><strong>Gjennomførte bookinger:</strong> ${pastWeek.completedBookingsCount} (${pastWeek.totalPlayers} spillere)</p>
            <p style="margin: 4px 0;"><strong>Estimert total bookingverdi (ca.):</strong> NOK ${pastWeek.totalEstimatedRevenue.toLocaleString('no-NO')}</p>
            <p style="margin: 4px 0;"><strong>Hvorav Vipps (nettbutikk):</strong> NOK ${pastWeek.vippsPaid.toLocaleString('no-NO')}</p>
            <p style="margin: 4px 0;"><strong>Hvorav antatt oppgjør i arena / kortterminal (ca.):</strong> NOK ${(pastWeek.terminalPaid || 0).toLocaleString('no-NO')}</p>
            ${(pastWeek.giftCardUsed || 0) > 0 ? `<p style="margin: 4px 0;"><strong>Hvorav innløst gavekort (solgt):</strong> NOK ${(pastWeek.giftCardUsed || 0).toLocaleString('no-NO')}</p>` : ''}
            ${(pastWeek.goodwillUsed || 0) > 0 ? `<p style="margin: 4px 0; color: #6b7280;"><strong>Goodwill / kompensasjon benyttet (0 kr omsetning):</strong> NOK ${(pastWeek.goodwillUsed || 0).toLocaleString('no-NO')}</p>` : ''}
            <p style="margin: 4px 0;"><strong>Hvorav utestående / ikke markert oppgjort:</strong> NOK ${pastWeek.expectedCash.toLocaleString('no-NO')}</p>
            <p style="margin: 8px 0 0 0; font-size: 12px; color: #6b7280; line-height: 1.4;">Merk: Tall utenom Vipps-nettbutikk er estimater ut fra registrerte bookinger. Faktisk innslag i kassa kan avvike ved f.eks. endret antall oppmøtte, rabatter eller justeringer på stedet.</p>
          </div>

          ${experienceListHtml ? `
            <p style="font-size: 13px; font-weight: 600; margin: 12px 0 6px 0; color: #374151;">Mest spilte opplevelser:</p>
            <ul style="margin: 0 0 16px 0; padding-left: 20px; font-size: 13px;">${experienceListHtml}</ul>
          ` : ''}

          <h2 style="font-size: 15px; font-weight: 600; color: #111827; margin: 24px 0 8px 0; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px;">Kommende uke (${upcomingWeek.periodLabel})</h2>
          <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 16px; margin-bottom: 12px; font-size: 13.5px; color: #374151;">
            <p style="margin: 3px 0;"><strong>Planlagte bookinger:</strong> ${upcomingWeek.bookingCount} (${upcomingWeek.totalPlayers} spillere)</p>
            <p style="margin: 3px 0;"><strong>Estimert bookingverdi (ca.):</strong> NOK ${upcomingWeek.totalEstimatedRevenue.toLocaleString('no-NO')}</p>
            <p style="margin: 3px 0;"><strong>Allerede forhåndsbetalt / registrert (Vipps / gavekort):</strong> NOK ${(upcomingWeek.vippsPaid + (upcomingWeek.giftCardUsed || 0) + (upcomingWeek.terminalPaid || 0)).toLocaleString('no-NO')}</p>
            <p style="margin: 3px 0;"><strong>Antatt gjenværende ved oppmøte / faktura (ca.):</strong> NOK ${upcomingWeek.expectedCash.toLocaleString('no-NO')}</p>
          </div>
          ${upcomingRowsHtml || '<p style="font-size: 13px; color: #9ca3af; font-style: italic;">Ingen bookinger registrert for kommende uke enda.</p>'}

          <div style="text-align: center; margin-top: 28px;">
            <a href="https://krsvr.no/admin" style="background: #7c3aed; color: #ffffff; padding: 11px 22px; border-radius: 8px; text-decoration: none; font-size: 13px; font-weight: 600; display: inline-block;">Åpne Admin Dashboard &rarr;</a>
          </div>
        </div>
        <div style="background-color: #fafbfc; padding: 20px 24px; text-align: center; border-top: 1px solid #f1f2f4; font-size: 12px; color: #6b7280;">
          <strong>Krs VR Arena AS</strong> &bull; Industrigata 12, 4632 Kristiansand &bull; <a href="mailto:post@krsvr.no" style="color: #7c3aed;">post@krsvr.no</a>
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena Admin <booking@donotreply.krsvr.no>',
      to: recipient,
      subject: `Ukentlig oppsummering og vaktplan (${pastWeek.periodLabel})`,
      html,
    });

    if (error) console.error("Admin resend error in weekly summary:", error);
    return data;
  } catch (err) {
    console.error("Failed to send admin weekly summary email:", err);
    return null;
  }
}

export async function sendEmployeeInviteEmail(
  to: string,
  name: string,
  inviteUrl: string,
  mode: 'invite' | 'recovery' = 'invite'
): Promise<{ ok: boolean; error?: string }> {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Employee invite email not sent.");
    return { ok: false, error: "RESEND_API_KEY mangler." };
  }

  const adminEmail = await getAdminEmail();
  const subject =
    mode === 'recovery'
      ? 'Tilbakestill passord – KRS VR Arena Admin'
      : 'Du har blitt invitert som ansatt hos KRS VR Arena';

  try {
    const html = await render(
      React.createElement(EmployeeInviteEmail, {
        name,
        inviteUrl,
        mode,
        adminEmail,
      })
    );

    const { error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to,
      replyTo: adminEmail,
      subject,
      html,
    });
    if (error) {
      console.error("Resend employee auth email error:", error.message || "Unknown error");
      return { ok: false, error: error.message || "E-postutsending feilet." };
    }
    return { ok: true };
  } catch (err: any) {
    console.error("Failed to send employee auth email:", err?.message || "Unknown error");
    return { ok: false, error: err?.message || "Kunne ikke sende e-post." };
  }
}

export const DEFAULT_RESEND_SEGMENT_ID = "415f5f22-314b-4144-96da-88b71d84e379";

/**
 * Lagrer/synkroniserer en booking-kunde i Resend Contacts (Audience + Segment).
 * Standard segment: 415f5f22-314b-4144-96da-88b71d84e379 (General)
 */
export async function addContactToNewsletter(
  email: string, 
  firstName?: string | null, 
  lastName?: string | null,
  segmentIdOverride?: string
) {
  if (!email || !email.includes('@')) {
    return null;
  }

  const cleanEmail = email.trim().toLowerCase();
  if (
    cleanEmail === 'ingen@epost.no' || 
    cleanEmail.includes('system@sperret') || 
    cleanEmail.endsWith('@test.local')
  ) {
    return null;
  }

  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Contact not added to Resend.");
    return null;
  }
  
  const segmentId = segmentIdOverride || process.env.RESEND_SEGMENT_ID || DEFAULT_RESEND_SEGMENT_ID;
  
  try {
    const res = await resend.contacts.create({
      email: cleanEmail,
      firstName: (firstName || '').trim(),
      lastName: (lastName || '').trim(),
      unsubscribed: false,
      segments: [
        { id: segmentId }
      ]
    });

    if (res.error) {
      console.warn("Resend create contact notice, attempting fallback segment add:", res.error);
      // Dersom kontakten allerede finnes, knytter vi den direkte til segmentet
      await resend.contacts.segments.add({
        email: cleanEmail,
        segmentId,
      }).catch((e) => console.error("Fallback resend segments.add error:", e));

      if (firstName || lastName) {
        await resend.contacts.update({
          email: cleanEmail,
          firstName: (firstName || '').trim(),
          lastName: (lastName || '').trim(),
        }).catch(() => {});
      }
    } else {
      console.log(`Contact ${cleanEmail} successfully saved to Resend segment ${segmentId}`);
    }

    return res;
  } catch (error) {
    console.error("Failed to add contact to Resend:", error);
    return null;
  }
}

export const syncBookingContactToResend = addContactToNewsletter;

export async function sendReviewRequestEmail(
  to: string,
  bookingDetails: {
    firstName: string;
    lastName?: string;
    date?: string;
  },
  options: {
    platform: 'tripadvisor' | 'google' | 'both';
    language: 'no' | 'en';
    personalNote?: string;
  }
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Email not sent.");
    return null;
  }

  const adminEmail = await getAdminEmail();
  const { firstName, lastName, date } = bookingDetails;
  const { platform, language, personalNote } = options;

  const isEn = language === 'en';
  const emailSubject = isEn
    ? 'Thank you for visiting KRS VR Arena'
    : 'Takk for besøket hos oss i KRS VR Arena';

  try {
    const html = await render(
      React.createElement(ReviewRequestEmail, {
        firstName,
        date,
        platform,
        language,
        personalNote,
        adminEmail,
      })
    );

    // 1. Send e-post til gjesten
    const data = await resend.emails.send({
      from: 'KRS VR Arena <post@krsvr.no>',
      to: [to],
      replyTo: adminEmail,
      subject: emailSubject,
      html: html,
    });

    // 2. Send alltid en kvittering til admin post@krsvr.no med kopi av mailen
    try {
      const sentAt = new Intl.DateTimeFormat('no-NO', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Europe/Oslo',
      }).format(new Date());

      const fullName = [firstName, lastName].filter(Boolean).join(' ') || firstName || 'Gjest';

      const adminReceiptHtml = await render(
        React.createElement(AdminReviewRequestReceiptEmail, {
          recipientName: fullName,
          recipientEmail: to,
          date,
          platform,
          language,
          personalNote,
          sentAt,
          adminEmail,
        })
      );

      // Sørg for at post@krsvr.no alltid mottar kvitteringen
      const adminRecipients = Array.from(new Set(['post@krsvr.no', adminEmail]));

      await resend.emails.send({
        from: 'KRS VR Arena Admin <booking@donotreply.krsvr.no>',
        to: adminRecipients,
        replyTo: to,
        subject: `Kvittering: Forespørsel om omtale sendt til ${fullName}`,
        html: adminReceiptHtml,
      });
    } catch (receiptErr) {
      console.error("Failed to send admin receipt for review request email:", receiptErr);
    }

    return data;
  } catch (error) {
    console.error("Error sending review request email:", error);
    return null;
  }
}

export async function sendGiftCardCustomerEmail(
  to: string,
  giftCard: any,
  options?: {
    variant?: 'self' | 'recipient';
    scheduledAt?: string;
    skipNewsletterSync?: boolean;
  }
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Gift card email not sent.");
    return null;
  }

  try {
    const adminEmail = await getAdminEmail();
    const locale: 'no' | 'en' = giftCard.locale === 'en' ? 'en' : 'no';
    const variant = options?.variant ?? 'self';
    const expiryFormatted = formatOsloDate(giftCard.expiresAt, locale);
    const senderLabel = (giftCard.senderName || giftCard.buyerName || '').trim();

    const html = await render(
      React.createElement(GiftCardCustomerEmail, {
        buyerName: giftCard.buyerName,
        code: giftCard.code,
        initialAmount: giftCard.initialAmount,
        targetPersons: giftCard.targetPersons,
        expiresAt: expiryFormatted,
        recipientName: giftCard.recipientName,
        senderName: giftCard.senderName,
        greetingMessage: giftCard.greetingMessage,
        variant,
        imageDownloadUrl: `https://www.krsvr.no/api/gift-cards/image/${giftCard.code}?download=1`,
        printUrl: `https://www.krsvr.no/gavekort/print/${giftCard.code}`,
        bookingUrl: locale === 'en' ? 'https://www.krsvr.no/en/booking' : 'https://www.krsvr.no/booking',
        locale,
      })
    );

    const subject =
      variant === 'recipient'
        ? locale === 'en'
          ? `You received a gift card${senderLabel ? ` from ${senderLabel}` : ''} – KRS VR Arena`
          : `Du har fått et gavekort${senderLabel ? ` fra ${senderLabel}` : ''} – KRS VR Arena`
        : locale === 'en'
          ? `Your gift card from KRS VR Arena (${giftCard.code})`
          : `Ditt gavekort fra KRS VR Arena (${giftCard.code})`;

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to,
      replyTo: adminEmail,
      subject,
      html,
      ...(options?.scheduledAt ? { scheduledAt: options.scheduledAt } : {}),
    });

    if (error) {
      console.error("Resend error sending gift card email:", error);
      return null;
    }

    if (variant === 'self' && !options?.skipNewsletterSync) {
      addContactToNewsletter(to, giftCard.buyerName, '').catch((err) => {
        console.error("Auto-sync contact to Resend failed in sendGiftCardCustomerEmail:", err);
      });
    }

    return data;
  } catch (error) {
    console.error("Failed to send gift card customer email:", error);
    return null;
  }
}

export async function sendGiftCardBuyerReceiptEmail(
  to: string,
  giftCard: any,
  options?: { scheduledSendAt?: Date | null }
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Buyer receipt email not sent.");
    return null;
  }

  try {
    const adminEmail = await getAdminEmail();
    const locale: 'no' | 'en' = giftCard.locale === 'en' ? 'en' : 'no';
    const expiryFormatted = formatOsloDate(giftCard.expiresAt, locale);
    const effectiveSchedule = options?.scheduledSendAt ?? null;
    const scheduledSendLabel =
      effectiveSchedule && effectiveSchedule.getTime() > Date.now() + 60 * 1000
        ? formatOsloDateTime(effectiveSchedule, locale)
        : null;

    const html = await render(
      React.createElement(GiftCardBuyerReceiptEmail, {
        buyerName: giftCard.buyerName,
        code: giftCard.code,
        initialAmount: giftCard.initialAmount,
        targetPersons: giftCard.targetPersons,
        expiresAt: expiryFormatted,
        recipientEmail: giftCard.recipientEmail,
        recipientName: giftCard.recipientName,
        senderName: giftCard.senderName,
        greetingMessage: giftCard.greetingMessage,
        scheduledSendLabel,
        paymentRef: giftCard.paymentRef,
        imageDownloadUrl: `https://www.krsvr.no/api/gift-cards/image/${giftCard.code}?download=1`,
        printUrl: `https://www.krsvr.no/gavekort/print/${giftCard.code}`,
        locale,
      })
    );

    const subject =
      locale === 'en'
        ? `Gift card order receipt (${giftCard.code}) – KRS VR Arena`
        : `Kvittering for gavekort (${giftCard.code}) – KRS VR Arena`;

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena <booking@donotreply.krsvr.no>',
      to,
      replyTo: adminEmail,
      subject,
      html,
    });

    if (error) {
      console.error("Resend error sending buyer receipt email:", error);
      return null;
    }

    addContactToNewsletter(to, giftCard.buyerName, '').catch((err) => {
      console.error("Auto-sync contact to Resend failed in sendGiftCardBuyerReceiptEmail:", err);
    });

    return data;
  } catch (error) {
    console.error("Failed to send gift card buyer receipt email:", error);
    return null;
  }
}

export async function sendAdminNewGiftCardEmail(giftCard: any) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set. Admin gift card email not sent.");
    return null;
  }

  try {
    const adminEmail = await getAdminEmail();
    const adminRecipients = Array.from(new Set(['post@krsvr.no', adminEmail]));
    const expiryFormatted = formatOsloDate(giftCard.expiresAt, 'no');
    const scheduledSendAtFormatted = giftCard.scheduledSendAt
      ? formatOsloDateTime(giftCard.scheduledSendAt, 'no')
      : null;

    const html = await render(
      React.createElement(AdminNewGiftCardEmail, {
        buyerName: giftCard.buyerName,
        buyerEmail: giftCard.buyerEmail,
        buyerPhone: giftCard.buyerPhone,
        code: giftCard.code,
        initialAmount: giftCard.initialAmount,
        targetPersons: giftCard.targetPersons,
        expiresAt: expiryFormatted,
        recipientName: giftCard.recipientName,
        senderName: giftCard.senderName,
        greetingMessage: giftCard.greetingMessage,
        paymentRef: giftCard.paymentRef,
        deliveryMode: giftCard.deliveryMode || 'self',
        recipientEmail: giftCard.recipientEmail || null,
        scheduledSendAtFormatted,
        adminUrl: 'https://www.krsvr.no/admin?tab=giftcards',
      })
    );

    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena Admin <booking@donotreply.krsvr.no>',
      to: adminRecipients,
      replyTo: giftCard.buyerEmail,
      subject: `Nytt gavekort solgt: ${giftCard.buyerName} (${giftCard.initialAmount} kr)`,
      html,
    });

    if (error) {
      console.error("Resend error sending admin gift card email:", error);
      return null;
    }

    return data;
  } catch (error) {
    console.error("Failed to send admin gift card email:", error);
    return null;
  }
}

async function sendAccountingVoucherPdfEmail(params: {
  to: string;
  subject: string;
  html: string;
  filename: string;
  pdfBuffer: Buffer;
}): Promise<{ id: string | null; error: string | null }> {
  if (!process.env.RESEND_API_KEY) {
    return { id: null, error: 'RESEND_API_KEY is not set' };
  }

  try {
    const { data, error } = await resend.emails.send({
      from: 'KRS VR Arena Regnskap <booking@donotreply.krsvr.no>',
      to: params.to,
      subject: params.subject,
      html: params.html,
      attachments: [
        {
          filename: params.filename,
          content: params.pdfBuffer,
        },
      ],
    });

    if (error) {
      return { id: null, error: error.message || JSON.stringify(error) };
    }
    return { id: data?.id || null, error: null };
  } catch (err: any) {
    return { id: null, error: err?.message || 'Unknown Resend error' };
  }
}

export async function sendDailySettlementVoucherEmail(params: {
  to: string;
  day: {
    settlementCode: string;
    date: string;
    firstReceiptNumber: string;
    lastReceiptNumber: string;
    receiptCount: number;
    paymentCount: number;
    refundCount: number;
    grossSales: number;
    refunds: number;
    netTurnover: number;
    revenue0Vat: number;
    revenue12VatBasis: number;
    revenue25VatBasis: number;
    revenueOtherVatBasis: number;
    outgoingVat: number;
    bookingSummary?: {
      count: number;
      netTurnover: number;
      outgoingVat: number;
    };
    giftCardSummary?: {
      count: number;
      netTurnover: number;
    };
    vippsFee: number;
    estimatedVippsPayout: number;
  };
  pdfBuffer: Buffer;
}): Promise<{ id: string | null; error: string | null }> {
  const { to, day, pdfBuffer } = params;
  const filename = `Dagsoppgjor_${day.settlementCode}_${day.date}.pdf`;
  const fmt = (n: number) =>
    Number(n || 0).toLocaleString('nb-NO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const taxableBasis =
    Number(day.revenue12VatBasis || 0) +
    Number(day.revenue25VatBasis || 0) +
    Number(day.revenueOtherVatBasis || 0);
  const bSum = day.bookingSummary || {
    count: day.receiptCount,
    netTurnover: day.netTurnover,
    outgoingVat: day.outgoingVat,
  };
  const gSum = day.giftCardSummary || {
    count: 0,
    netTurnover: 0,
  };
  const isVatDay = day.outgoingVat > 0 || taxableBasis > 0;
  const accountLabel = isVatDay ? 'KTO 3050, 12 % MVA' : 'KTO 3220, 0 % MVA';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; max-width: 600px; line-height: 1.5;">
      <h2 style="margin: 0 0 8px 0; font-size: 18px;">Vipps Dagsoppgjør ${day.settlementCode} (${day.date})</h2>
      <p style="margin: 0 0 12px 0; font-size: 13px; color: #4b5563;">
        Krs VR Arena AS · Org.nr 936 318 878${day.outgoingVat > 0 || taxableBasis > 0 ? ' MVA' : ''} · Betalingsløsning: VIPPS (Nettbutikk)
      </p>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 14px;">
        <tr><td style="padding: 4px 0; color: #4b5563;">Kvitteringsserie:</td><td style="padding: 4px 0; text-align: right; font-weight: 600;">${day.firstReceiptNumber} – ${day.lastReceiptNumber} (${day.receiptCount} bilag)</td></tr>
        <tr><td style="padding: 4px 0; color: #4b5563;">Brutto salg / Refusjon:</td><td style="padding: 4px 0; text-align: right;">${fmt(day.grossSales)} kr / ${fmt(day.refunds)} kr</td></tr>
        <tr><td style="padding: 4px 0; color: #4b5563;">Omsetning 0 % MVA:</td><td style="padding: 4px 0; text-align: right;">${fmt(day.revenue0Vat)} kr</td></tr>
        <tr><td style="padding: 4px 0; color: #4b5563;">MVA-pliktig grunnlag (12 %):</td><td style="padding: 4px 0; text-align: right;">${fmt(taxableBasis)} kr</td></tr>
        <tr><td style="padding: 4px 0; color: #4b5563;">Utgående MVA:</td><td style="padding: 4px 0; text-align: right;">${fmt(day.outgoingVat)} kr</td></tr>
        <tr style="border-top: 1px solid #d1d5db;"><td style="padding: 6px 0; font-weight: 700;">Dagens sum netto (inkl. MVA):</td><td style="padding: 6px 0; text-align: right; font-weight: 700;">${fmt(day.netTurnover)} kr</td></tr>
        <tr><td style="padding: 8px 0 4px 0; font-weight: 600; color: #111827;" colspan="2">Konteringsoppsummering (Fiken):</td></tr>
        <tr><td style="padding: 3px 0; color: #4b5563;">&bull; VR-opplevelser / Bookinger (${accountLabel}, ${bSum.count} stk):</td><td style="padding: 3px 0; text-align: right; font-weight: 600;">${fmt(bSum.netTurnover)} kr</td></tr>
        <tr><td style="padding: 3px 0; color: #4b5563;">&bull; Salg av gavekort (${accountLabel}, ${gSum.count} stk):</td><td style="padding: 3px 0; text-align: right; font-weight: 600;">${fmt(gSum.netTurnover)} kr</td></tr>
        <tr style="border-top: 1px solid #e5e7eb;"><td style="padding: 6px 0 4px 0; color: #4b5563;">Støttelinje Vipps-gebyr (KTO 7770):</td><td style="padding: 6px 0 4px 0; text-align: right;">${fmt(day.vippsFee)} kr</td></tr>
        <tr><td style="padding: 4px 0; color: #4b5563;">Estimert netto utbetaling fra Vipps:</td><td style="padding: 4px 0; text-align: right;">${fmt(day.estimatedVippsPayout)} kr</td></tr>
      </table>
      <p style="margin: 0; font-size: 12px; color: #6b7280;">
        Fullstendig regnskapsbilag ligger vedlagt som PDF (${filename}). Bank og kortgebyrer føres mot KTO 7770 Bank- og kortgebyrer.
      </p>
    </div>
  `;

  return sendAccountingVoucherPdfEmail({
    to,
    subject: `Vipps Dagsoppgjør ${day.settlementCode} (${day.date}) – Krs VR Arena AS`,
    html,
    filename,
    pdfBuffer,
  });
}

function escapeHtmlBasic(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Sends a calm admin alert to `post@krsvr.no` (via `getAdminEmail()`) ONLY when
 * automatic Fiken booking needs manual review (<= 0 kr special day) or encounters an error.
 */
export async function sendDailySettlementAdminAlertEmail(params: {
  kind: 'special_day' | 'fiken_error';
  day: {
    settlementCode: string;
    date: string;
    firstReceiptNumber: string;
    lastReceiptNumber: string;
    receiptCount: number;
    grossSales: number;
    refunds: number;
    netTurnover: number;
    outgoingVat: number;
  };
  reason: string;
  sentToInbox?: boolean;
  inboxEmail?: string | null;
  pdfBuffer: Buffer;
}): Promise<{ id: string | null; error: string | null }> {
  const { kind, day, reason, sentToInbox = false, inboxEmail, pdfBuffer } = params;
  const adminEmail = await getAdminEmail();
  const filename = `Dagsoppgjor_${day.settlementCode}_${day.date}.pdf`;
  const fmt = (n: number) =>
    Number(n || 0).toLocaleString('nb-NO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const isSpecialDay = kind === 'special_day';
  const subject = isSpecialDay
    ? `Krever manuell håndtering i Fiken: ${day.settlementCode} (${day.date})`
    : `Feil ved automatisk Fiken-bokføring: ${day.settlementCode} (${day.date})`;

  const heading = isSpecialDay
    ? `Spesialdag i dagsoppgjøret (${day.settlementCode})`
    : `Automatisk bokføring i Fiken feilet (${day.settlementCode})`;

  const inboxStatusText = sentToInbox && inboxEmail
    ? `Dagsoppgjøret er samtidig sendt til Fiken Innboks (${escapeHtmlBasic(inboxEmail)}) slik at du kan behandle det direkte derfra.`
    : `Bilaget er lagt ved denne e-posten som PDF (${escapeHtmlBasic(filename)}).`;

  const html = `
    <!DOCTYPE html>
    <html lang="no">
    <head><meta charset="utf-8"/></head>
    <body style="background-color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 28px 12px;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
        <div style="padding: 24px 28px 18px 28px; border-bottom: 1px solid #f0f0f2;">
          <img src="https://krsvr.no/krsvrarena_logo_sort.png" alt="KRS VR ARENA" width="140" style="display: block; max-width: 140px; height: auto;" />
        </div>
        <div style="padding: 28px; color: #1f2937; font-size: 14px; line-height: 1.55;">
          <h1 style="font-size: 18px; font-weight: 700; color: #111827; margin: 0 0 12px 0;">${heading}</h1>
          <p style="margin: 0 0 14px 0; color: #374151;">${escapeHtmlBasic(reason)}</p>
          <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px; font-size: 13px;">
            <p style="margin: 3px 0;"><strong>Dagsoppgjør:</strong> ${escapeHtmlBasic(day.settlementCode)} (${escapeHtmlBasic(day.date)})</p>
            <p style="margin: 3px 0;"><strong>Kvitteringsserie:</strong> ${escapeHtmlBasic(day.firstReceiptNumber)} – ${escapeHtmlBasic(day.lastReceiptNumber)} (${day.receiptCount} bilag)</p>
            <p style="margin: 3px 0;"><strong>Brutto salg / Refusjon:</strong> ${fmt(day.grossSales)} kr / ${fmt(day.refunds)} kr</p>
            <p style="margin: 3px 0;"><strong>Dagens sum netto (inkl. MVA):</strong> ${fmt(day.netTurnover)} kr (MVA: ${fmt(day.outgoingVat)} kr)</p>
          </div>
          <p style="margin: 0 0 16px 0; font-size: 13px; color: #4b5563;">${inboxStatusText}</p>
          <a href="https://krsvr.no/admin" style="display: inline-block; background: #111827; color: #ffffff; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-size: 13px; font-weight: 600;">Åpne Admin Dashboard</a>
        </div>
        <div style="background-color: #fafbfc; padding: 16px 24px; text-align: center; border-top: 1px solid #f1f2f4; font-size: 12px; color: #6b7280;">
          <strong>Krs VR Arena AS</strong> &bull; Automatisk regnskapskontroll
        </div>
      </div>
    </body>
    </html>
  `;

  return sendAccountingVoucherPdfEmail({
    to: adminEmail,
    subject,
    html,
    filename,
    pdfBuffer,
  });
}

export async function sendTournamentRegistrationEmail(
  to: string,
  params: {
    registrationId: string;
    manageToken: string;
    captainName: string;
    tournamentTitle: string;
    date: string;
    time: string;
    duration: number;
    teamName: string;
    players: number;
    playerNames: string[];
    status: 'confirmed' | 'waitlist';
    paymentType: string;
    totalPrice: number;
    amountPaid: number;
    isPaid: boolean;
  }
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set. Tournament email not sent.');
    return null;
  }
  if (!to || !to.includes('@')) return null;

  try {
    const adminEmail = await getAdminEmail();
    const manageUrl = `https://www.krsvr.no/turnering/manage/${params.registrationId}?token=${params.manageToken}`;
    const html = await render(
      React.createElement(TournamentRegistrationEmail, {
        captainName: params.captainName,
        tournamentTitle: params.tournamentTitle,
        date: params.date,
        time: params.time,
        duration: params.duration,
        teamName: params.teamName,
        players: params.players,
        playerNames: params.playerNames,
        status: params.status,
        paymentType: params.paymentType,
        totalPrice: params.totalPrice,
        amountPaid: params.amountPaid,
        isPaid: params.isPaid,
        manageUrl,
        adminEmail,
      })
    );

    const subject =
      params.status === 'waitlist'
        ? `Venteliste: ${params.tournamentTitle} – ${params.teamName}`
        : `Påmeldingsbekreftelse: ${params.tournamentTitle} – ${params.teamName}`;

    return await resend.emails.send({
      from: 'KRS VR Arena <post@krsvr.no>',
      to: [to],
      replyTo: adminEmail,
      subject,
      html,
    });
  } catch (err) {
    console.error('Failed to send tournament registration email:', err);
    return null;
  }
}

export async function sendTournamentCancellationEmail(
  to: string,
  params: {
    captainName: string;
    tournamentTitle: string;
    teamName: string;
    date: string;
    time: string;
    amountRefunded?: number;
  }
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set. Tournament cancellation email not sent.');
    return null;
  }
  if (!to || !to.includes('@')) return null;

  try {
    const adminEmail = await getAdminEmail();
    const html = await render(
      React.createElement(TournamentCancellationEmail, {
        captainName: params.captainName,
        tournamentTitle: params.tournamentTitle,
        teamName: params.teamName,
        date: params.date,
        time: params.time,
        amountRefunded: params.amountRefunded,
        adminEmail,
      })
    );

    return await resend.emails.send({
      from: 'KRS VR Arena <post@krsvr.no>',
      to: [to],
      replyTo: adminEmail,
      subject: `Avmelding fra ${params.tournamentTitle} – ${params.teamName}`,
      html,
    });
  } catch (err) {
    console.error('Failed to send tournament cancellation email:', err);
    return null;
  }
}



