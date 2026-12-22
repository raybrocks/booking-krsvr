import React from "react";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import {
  NYTTARS_LOUNGE_DATE,
  NYTTARS_LOUNGE_DEADLINE_ISO,
  hasActiveNyttarsLoungeOverlap,
  isNyttarsLoungePastDeadline,
  isNyttarsLoungeVisibleInCalendar,
  type NyttarsLoungeStatus,
} from "@/lib/nyttars-lounge";
import NyttarsLoungeHero from "@/components/NyttarsLoungeHero";
import NyttarsLoungeClient from "@/components/NyttarsLoungeClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Nyttårslounge på nyttårsaften – Privat leie av hele arkaden",
  description:
    "Lei hele KRS VR Arena på Lund i Kristiansand nyttårsaften kl. 21:00–01:00. Passer for 15–40 personer (20+) med gamemaster, fritt VR-spill og åpen bar.",
  alternates: {
    canonical: "https://www.krsvr.no/nyttars-lounge",
  },
  openGraph: {
    title: "Nyttårslounge på nyttårsaften | KRS VR Arena",
    description:
      "Privat leie av hele arkaden 31. desember kl. 21:00–01:00 for 15–40 personer (20+) inkl. gamemaster, fritt VR-spill og åpen bar.",
    url: "https://www.krsvr.no/nyttars-lounge",
    siteName: "KRS VR Arena",
    locale: "nb_NO",
    type: "website",
    images: [
      {
        url: "https://www.krsvr.no/images/nyttars-lounge-hero.jpg",
        width: 1920,
        height: 1080,
        alt: "Nyttårslounge hos KRS VR Arena",
      },
    ],
  },
};

export default async function NyttarsLoungePage() {
  let isSoldOut = false;
  try {
    const bookings = await prisma.booking.findMany({
      where: { date: NYTTARS_LOUNGE_DATE },
      select: {
        time: true,
        duration: true,
        status: true,
        createdAt: true,
      },
    });
    isSoldOut = hasActiveNyttarsLoungeOverlap(bookings);
  } catch (err) {
    console.error("Failed to load Nyttårslounge bookings:", err);
  }

  const isPastDeadline = isNyttarsLoungePastDeadline();
  const initialStatus: NyttarsLoungeStatus = {
    available: !isSoldOut && !isPastDeadline,
    isSoldOut,
    isPastDeadline,
    isVisibleInCalendar: isNyttarsLoungeVisibleInCalendar(),
    deadlineIso: NYTTARS_LOUNGE_DEADLINE_ISO,
  };

  return (
    <main className="min-h-screen bg-[#08080A] text-white pb-24">
      <NyttarsLoungeHero />
      <NyttarsLoungeClient initialStatus={initialStatus} />
    </main>
  );
}
