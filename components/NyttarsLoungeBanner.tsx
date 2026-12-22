"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import {
  isNyttarsLoungeVisibleInCalendar,
  type NyttarsLoungeStatus,
} from "@/lib/nyttars-lounge";

export default function NyttarsLoungeBanner({
  locale,
}: {
  locale?: string;
}) {
  const [status, setStatus] = useState<NyttarsLoungeStatus | null>(null);
  const [visibleFallback] = useState(() => isNyttarsLoungeVisibleInCalendar());

  useEffect(() => {
    if (locale !== "no" || !visibleFallback) return;

    let cancelled = false;
    fetch("/api/nyttars-lounge/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NyttarsLoungeStatus | null) => {
        if (cancelled || !data) return;
        setStatus(data);
      })
      .catch(() => {
        // Ignore network errors silently so the homepage stays unaffected
      });

    return () => {
      cancelled = true;
    };
  }, [locale, visibleFallback]);

  if (locale !== "no") return null;
  if (!visibleFallback) return null;
  if (status && !status.isVisibleInCalendar) return null;

  const isSoldOut = Boolean(status?.isSoldOut);
  const isPastDeadline = Boolean(status?.isPastDeadline);

  const description = isSoldOut
    ? "31. des utsolgt – venteliste åpen"
    : isPastDeadline
    ? "Privat leie 31. des (21:00–01:00)"
    : "Privat leie av hele arkaden 31. des";

  const ctaLabel = isSoldOut
    ? "Sett deg på venteliste"
    : isPastDeadline
    ? "Se detaljer"
    : "Les mer";

  return (
    <div className="flex justify-center">
      <Link
        href="/nyttars-lounge"
        className="group inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-[#F7D774]/45 bg-gradient-to-r from-[#1a1508]/95 via-[#111114]/95 to-[#1a1508]/95 hover:border-[#F7D774]/80 hover:from-[#261e0a]/95 hover:to-[#261e0a]/95 shadow-[0_0_20px_rgba(247,215,116,0.12)] px-4 py-2 text-xs sm:text-sm text-zinc-200 transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 text-[#F7D774] font-medium">
          <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
          Nyttårslounge
        </span>
        <span className="text-[#F7D774]/40 hidden sm:inline">•</span>
        <span className="font-medium text-white">{description}</span>
        <span className="inline-flex items-center gap-1 text-[#F7D774] motion-safe:group-hover:translate-x-0.5 motion-safe:transition-transform font-medium">
          {ctaLabel}
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </Link>
    </div>
  );
}
