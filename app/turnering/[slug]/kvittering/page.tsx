"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { formatBookingTimeRange } from "@/lib/booking-duration";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Settings2,
  ShieldAlert,
  Users,
} from "lucide-react";

interface VerifyResponse {
  success: boolean;
  alreadyConfirmed?: boolean;
  status?: string;
  error?: string;
  registration?: {
    id: string;
    teamName: string;
    players: number;
    playerNames: string[];
    status: string;
    paymentType: string;
    totalPrice: number;
    amountPaid: number;
    isPaid: boolean;
    manageToken: string;
    tournament: {
      id: string;
      slug: string;
      title: string;
      date: string;
      time: string;
      duration: number;
    };
  };
}

function formatDateNb(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function TournamentReceiptContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const slug = typeof params?.slug === "string" ? params.slug : "";
  const ref = searchParams.get("ref") ?? "";

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<VerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const verifyPayment = async (reference: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/tournaments/verify?ref=${encodeURIComponent(reference)}`,
        { cache: "no-store" }
      );
      const json: VerifyResponse = await res.json();
      if (!res.ok || !json.success) {
        setData(json);
        setError(
          json.error ||
            "Betalingen er ikke fullført ennå. Prøv å oppdatere om et øyeblikk."
        );
      } else {
        setData(json);
      }
    } catch {
      setError("Kunne ikke verifisere betalingen akkurat nå.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!ref) {
      setLoading(false);
      setError("Mangler betalingsreferanse.");
      return;
    }
    void verifyPayment(ref);
  }, [ref]);

  const reg = data?.registration;

  return (
    <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <Link
          href={slug ? `/turnering/${slug}` : "/turnering"}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Tilbake til turneringen
        </Link>

        {loading ? (
          <div className="rounded-3xl border border-white/10 bg-[#111114] p-8 sm:p-10 text-center space-y-4">
            <Loader2 className="w-8 h-8 animate-spin text-[#9C39FF] mx-auto" />
            <h1 className="text-xl font-semibold">Bekrefter betaling hos Vipps</h1>
            <p className="text-sm text-zinc-400">
              Vennligst vent mens vi kontrollerer påmeldingen deres.
            </p>
          </div>
        ) : reg && data?.success ? (
          <div className="rounded-3xl border border-white/10 bg-[#111114] p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-emerald-400 font-medium">
                  Påmelding bekreftet
                </p>
                <h1 className="text-2xl font-bold mt-1">
                  {reg.teamName} er påmeldt
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  {reg.tournament.title}. Vi gleder oss til å ta imot dere.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#08080A] p-5 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-zinc-400 inline-flex items-center gap-2">
                  <Calendar className="w-4 h-4" /> Dato
                </span>
                <span className="font-medium">
                  {formatDateNb(reg.tournament.date)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-zinc-400 inline-flex items-center gap-2">
                  <Clock className="w-4 h-4" /> Tidspunkt
                </span>
                <span className="font-medium">
                  kl. {formatBookingTimeRange(reg.tournament.time, reg.tournament.duration)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-zinc-400 inline-flex items-center gap-2">
                  <Users className="w-4 h-4" /> Spillere
                </span>
                <span className="font-medium">{reg.players} spillere</span>
              </div>
              <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/10">
                <span className="text-zinc-400">Betalt med Vipps</span>
                <span className="font-semibold text-white">
                  {reg.amountPaid} kr
                </span>
              </div>
            </div>

            {reg.playerNames.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-sm font-medium text-zinc-300">
                  Registrert spillerliste
                </h2>
                <div className="flex flex-wrap gap-2">
                  {reg.playerNames.map((name, idx) => (
                    <span
                      key={`${name}-${idx}`}
                      className="px-3 py-1.5 rounded-full text-xs bg-white/5 border border-white/10 text-zinc-200"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-zinc-300">
              Møt presist for å ikke miste spilletid. Dere kan oppdatere
              lagnavn og spillernavn helt frem til turneringsstart.
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <Link
                href={`/turnering/manage/${reg.id}?token=${encodeURIComponent(
                  reg.manageToken
                )}`}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] text-white text-sm font-medium transition-colors"
              >
                <Settings2 className="w-4 h-4" />
                Administrer laget
              </Link>
              <Link
                href={`/turnering/${reg.tournament.slug || slug}`}
                className="inline-flex items-center justify-center px-5 py-3 rounded-full border border-white/15 hover:bg-white/5 text-sm font-medium text-zinc-200 transition-colors"
              >
                Se turneringsside
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-white/10 bg-[#111114] p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <h1 className="text-xl font-semibold">
                  Betaling ikke bekreftet ennå
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  {error ||
                    "Betalingen ble avbrutt eller venter fortsatt på godkjenning i Vipps."}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              {ref && (
                <button
                  type="button"
                  onClick={() => void verifyPayment(ref)}
                  className="inline-flex items-center justify-center px-5 py-3 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] text-white text-sm font-medium transition-colors"
                >
                  Sjekk status på nytt
                </button>
              )}
              <Link
                href={slug ? `/turnering/${slug}` : "/turnering"}
                className="inline-flex items-center justify-center px-5 py-3 rounded-full border border-white/15 hover:bg-white/5 text-sm font-medium text-zinc-200 transition-colors"
              >
                Tilbake til påmelding
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function TournamentReceiptPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
          <div className="max-w-2xl mx-auto rounded-3xl border border-white/10 bg-[#111114] p-8 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-[#9C39FF] mx-auto" />
          </div>
        </main>
      }
    >
      <TournamentReceiptContent />
    </Suspense>
  );
}
