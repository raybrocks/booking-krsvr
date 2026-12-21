"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Crosshair } from "lucide-react";
import { formatBookingTimeRange } from "@/lib/booking-duration";

interface PublicTournamentSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  date: string;
  time: string;
  duration: number;
  spotsLeft: number;
  maxTeams: number;
  isFull: boolean;
  allowWaitlist: boolean;
  status: string;
  pricingMode: "per_player" | "per_team";
  priceAmount: number;
}

function formatDateNb(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}`;
}

export default function OpenTournamentBanner({
  locale,
}: {
  locale?: string;
}) {
  const [tournament, setTournament] =
    useState<PublicTournamentSummary | null>(null);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (locale !== "no") return;

    let cancelled = false;
    fetch("/api/tournaments", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then((items: unknown) => {
        if (cancelled || !Array.isArray(items)) return;
        const openItems = (items as PublicTournamentSummary[]).filter(
          (t) => t.status === "open" && (!t.isFull || t.allowWaitlist)
        );
        if (openItems.length > 0) {
          setCount(openItems.length);
          setTournament(openItems[0]);
        }
      })
      .catch(() => {
        // Ignore network errors silently so the homepage stays unaffected
      });

    return () => {
      cancelled = true;
    };
  }, [locale]);

  if (locale !== "no" || !tournament) return null;

  const targetHref =
    count > 1 ? "/turnering" : `/turnering/${tournament.slug}`;

  const availabilityLabel = tournament.isFull
    ? "Venteliste åpen"
    : `Kun ${tournament.spotsLeft} ${
        tournament.spotsLeft === 1 ? "lagplass" : "lagplasser"
      } igjen`;

  return (
    <div className="pt-2 flex justify-center">
      <Link
        href={targetHref}
        className="group inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-[#9C39FF]/35 bg-[#111114]/90 hover:bg-[#17171d] hover:border-[#9C39FF]/60 px-4 py-2 text-xs sm:text-sm text-zinc-200 transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 text-[#c78cff] font-medium">
          <Crosshair className="w-3.5 h-3.5" strokeWidth={1.75} />
          {count > 1 ? "Tactical Arena" : "Åpen lagturnering"}
        </span>
        <span className="text-zinc-600 hidden sm:inline">•</span>
        {count > 1 ? (
          <span className="font-medium text-white">
            {count} åpne lagturneringer
          </span>
        ) : (
          <>
            <span className="font-medium text-white">
              {tournament.title} ({formatDateNb(tournament.date)} kl.{" "}
              {formatBookingTimeRange(tournament.time, tournament.duration)})
            </span>
            <span className="text-zinc-400">— {availabilityLabel}</span>
          </>
        )}
        <span className="inline-flex items-center gap-1 text-[#c78cff] motion-safe:group-hover:translate-x-0.5 motion-safe:transition-transform font-medium">
          {count > 1 ? "Se turneringer" : "Meld på lag"}
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </Link>
    </div>
  );
}
