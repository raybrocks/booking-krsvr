"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  Wine,
  Gamepad2,
} from "lucide-react";
import { toast } from "sonner";
import {
  NYTTARS_LOUNGE_AGE_LIMIT,
  NYTTARS_LOUNGE_DEPOSIT_PRICE,
  NYTTARS_LOUNGE_MAX_PLAYERS,
  NYTTARS_LOUNGE_MIN_PLAYERS,
  NYTTARS_LOUNGE_REMAINING_AFTER_DEPOSIT,
  NYTTARS_LOUNGE_TOTAL_PRICE,
  type NyttarsLoungePaymentPlan,
  type NyttarsLoungeStatus,
} from "@/lib/nyttars-lounge";
import {
  TournamentCardReveal,
  TournamentIntroReveal,
} from "@/components/TournamentScrollReveal";

interface NyttarsLoungeClientProps {
  initialStatus: NyttarsLoungeStatus;
}

export default function NyttarsLoungeClient({
  initialStatus,
}: NyttarsLoungeClientProps) {
  const [status, setStatus] = useState<NyttarsLoungeStatus>(initialStatus);

  // Booking form state
  const [players, setPlayers] = useState<number>(20);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [paymentPlan, setPaymentPlan] =
    useState<NyttarsLoungePaymentPlan>("deposit");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedNewsletter, setAcceptedNewsletter] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Waitlist form state
  const [wlName, setWlName] = useState("");
  const [wlEmail, setWlEmail] = useState("");
  const [wlPhone, setWlPhone] = useState("");
  const [wlPlayers, setWlPlayers] = useState<number>(20);
  const [wlNote, setWlNote] = useState("");
  const [wlSubmitting, setWlSubmitting] = useState(false);
  const [wlDone, setWlDone] = useState(false);

  const vippsAmountNow =
    paymentPlan === "deposit"
      ? NYTTARS_LOUNGE_DEPOSIT_PRICE
      : NYTTARS_LOUNGE_TOTAL_PRICE;

  const adjustPlayers = (
    current: number,
    delta: number,
    setter: (n: number) => void
  ) => {
    const next = Math.min(
      NYTTARS_LOUNGE_MAX_PLAYERS,
      Math.max(NYTTARS_LOUNGE_MIN_PLAYERS, current + delta)
    );
    setter(next);
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      toast.error(
        "Bekreft vilkårene før du fortsetter til betaling."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/nyttars-lounge/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          phone,
          players,
          paymentPlan,
          note,
          acceptedTerms,
          acceptedNewsletter,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 409 && data?.code === "SOLD_OUT") {
        setStatus((prev) => ({ ...prev, available: false, isSoldOut: true }));
        toast.error(
          data.error ||
            "Nyttårsloungen er dessverre allerede reservert. Du kan sette deg på venteliste."
        );
        return;
      }

      if (!res.ok || !data?.redirectUrl) {
        toast.error(data?.error || "Kunne ikke starte bestilling. Prøv igjen.");
        return;
      }

      window.location.href = data.redirectUrl;
    } catch {
      toast.error("Nettverksfeil ved bestilling. Prøv igjen.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWlSubmitting(true);
    try {
      const res = await fetch("/api/nyttars-lounge/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: wlName,
          email: wlEmail,
          phone: wlPhone,
          players: wlPlayers,
          note: wlNote,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data?.error || "Kunne ikke registrere på venteliste. Prøv igjen."
        );
        return;
      }
      setWlDone(true);
      toast.success("Du står nå på ventelisten.");
    } catch {
      toast.error("Nettverksfeil ved registrering. Prøv igjen.");
    } finally {
      setWlSubmitting(false);
    }
  };

  return (
    <div
      id="reserver"
      className="scroll-mt-24 max-w-4xl mx-auto px-4 pt-10 sm:pt-14 space-y-6 sm:space-y-8"
    >
      <TournamentIntroReveal>
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#F7D774]/35 bg-[#F7D774]/10 text-[#F7D774] text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {status.isSoldOut
                ? "Reservert · Venteliste åpen"
                : status.isPastDeadline
                  ? "Bestillingsfrist utløpt"
                  : "Kun 1 gruppe · Ledig"}
            </span>
          </div>
          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
            Lei hele KRS VR Arena eksklusivt på nyttårsaften fra kl. 21:00 til 01:00. Dere får hele arkaden på 300 kvm for dere selv med egen gamemaster, fritt VR-spill og åpen bar gjennom kvelden.
          </p>
        </div>
      </TournamentIntroReveal>

      {/* Key details card */}
      <TournamentCardReveal>
        <section className="rounded-3xl bg-[#111114] border border-[#F7D774]/25 overflow-hidden shadow-[0_0_50px_rgba(247,215,116,0.06)]">
          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
              <div className="space-y-2">
                <h2 className="text-2xl sm:text-3xl font-light tracking-tight text-white">
                  Privat nyttårsfest i hele arkaden
                </h2>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-zinc-300 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#F7D774]" />
                    Torsdag 31. desember 2026
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#F7D774]" />
                    kl. 21:00–01:00
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#F7D774]" />
                    Passer for {NYTTARS_LOUNGE_MIN_PLAYERS}–{NYTTARS_LOUNGE_MAX_PLAYERS} personer
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#F7D774]" />
                    Industrigata 12, Lund
                  </span>
                </div>
              </div>

              <div className="sm:text-right shrink-0">
                <div className="text-2xl sm:text-3xl font-semibold text-[#F7D774] tabular-nums">
                  {NYTTARS_LOUNGE_TOTAL_PRICE.toLocaleString("nb-NO")} kr
                </div>
                <div className="text-xs text-zinc-400">
                  inkl. mva · fast pris for hele gruppen
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-1.5">
                <Gamepad2 className="w-4 h-4 text-[#F7D774]" />
                <h3 className="text-sm font-medium text-white">
                  Fritt VR-spill & gamemaster
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Opptil 10 spillere spiller samtidig i arenaen med rullering, mens resten slapper av i loungen og følger med på storskjerm.
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-1.5">
                <Wine className="w-4 h-4 text-[#F7D774]" />
                <h3 className="text-sm font-medium text-white">
                  Åpen bar hele kvelden
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Baren er åpen for kjøp av øl, cider, vin og bobler. Det er ikke tillatt å ta med medbrakt mat og drikke.
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-1.5">
                <ShieldCheck className="w-4 h-4 text-[#F7D774]" />
                <h3 className="text-sm font-medium text-white">
                  Aldersgrense {NYTTARS_LOUNGE_AGE_LIMIT} & frist
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Arrangementet har 20 års aldersgrense. Bestillingsfrist er onsdag 30. desember kl. 23:59. Vi benytter kostbart VR-utstyr, og personer som er overstadig beruset kan nektes VR-spill.
                </p>
              </div>
            </div>
          </div>
        </section>
      </TournamentCardReveal>

      {/* Action section: Available booking form OR Sold-out waitlist OR Past deadline */}
      <TournamentCardReveal>
        {status.isSoldOut ? (
          <section className="rounded-3xl bg-[#111114] border border-[#F7D774]/30 p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-medium">
                Utsolgt · Venteliste åpen
              </span>
              <h2 className="text-2xl font-light text-white">
                Nyttårsloungen er reservert
              </h2>
              <p className="text-sm text-zinc-300 max-w-2xl">
                En annen gruppe har allerede reservert hele arkaden nyttårsaften kl. 21:00–01:00. Sett deg gjerne på venteliste under, så tar vi kontakt dersom kvelden blir ledig.
              </p>
            </div>

            {wlDone ? (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-5 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-white">
                    Du står nå på ventelisten
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-300">
                    Vi har sendt en bekreftelse til {wlEmail} og gir deg beskjed hvis kvelden åpner seg.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleWaitlistSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">Navn *</span>
                    <input
                      type="text"
                      required
                      value={wlName}
                      onChange={(e) => setWlName(e.target.value)}
                      placeholder="Fullt navn"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">Telefon *</span>
                    <input
                      type="tel"
                      required
                      value={wlPhone}
                      onChange={(e) => setWlPhone(e.target.value)}
                      placeholder="8 siffer"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300">E-post *</span>
                    <input
                      type="email"
                      required
                      value={wlEmail}
                      onChange={(e) => setWlEmail(e.target.value)}
                      placeholder="navn@eksempel.no"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                    />
                  </label>
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-zinc-300 block">
                      Antall personer ({NYTTARS_LOUNGE_MIN_PLAYERS}–{NYTTARS_LOUNGE_MAX_PLAYERS})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => adjustPlayers(wlPlayers, -1, setWlPlayers)}
                        disabled={wlPlayers <= NYTTARS_LOUNGE_MIN_PLAYERS}
                        className="h-10 w-10 rounded-xl border border-zinc-800 bg-zinc-950 hover:border-[#F7D774]/60 disabled:opacity-40 flex items-center justify-center text-white cursor-pointer"
                        aria-label="Færre personer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="flex-1 h-10 rounded-xl border border-zinc-800 bg-zinc-950 flex items-center justify-center text-base sm:text-sm font-medium text-white tabular-nums">
                        {wlPlayers} personer
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustPlayers(wlPlayers, 1, setWlPlayers)}
                        disabled={wlPlayers >= NYTTARS_LOUNGE_MAX_PLAYERS}
                        className="h-10 w-10 rounded-xl border border-zinc-800 bg-zinc-950 hover:border-[#F7D774]/60 disabled:opacity-40 flex items-center justify-center text-white cursor-pointer"
                        aria-label="Flere personer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">
                    Melding (valgfritt)
                  </span>
                  <textarea
                    rows={3}
                    value={wlNote}
                    onChange={(e) => setWlNote(e.target.value)}
                    placeholder="Kort beskjed om gruppen eller ønsker"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                  />
                </label>

                <button
                  type="submit"
                  disabled={wlSubmitting}
                  className="w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-[#C89B2D] via-[#F7D774] to-[#E0B94E] hover:brightness-105 disabled:opacity-50 text-[#0A0906] text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  {wlSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Sett oss på venteliste</span>
                </button>
              </form>
            )}
          </section>
        ) : status.isPastDeadline ? (
          <section className="rounded-3xl bg-[#111114] border border-white/10 p-6 sm:p-8 space-y-4">
            <h2 className="text-2xl font-light text-white">
              Bestillingsfristen er utløpt
            </h2>
            <p className="text-sm text-zinc-300 max-w-xl">
              Online bestilling av Nyttårslounge stengte 30. desember kl. 23:59. Ta gjerne kontakt hvis dere lurer på siste-liten tilgjengelighet.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/kontakt"
                className="inline-flex items-center px-5 py-2.5 rounded-full bg-[#F7D774] text-[#0A0906] text-sm font-semibold hover:brightness-105 transition-all"
              >
                Kontakt oss
              </Link>
              <a
                href="tel:+4740828302"
                className="inline-flex items-center px-5 py-2.5 rounded-full border border-zinc-700 text-zinc-200 hover:bg-zinc-800 text-sm font-medium transition-colors"
              >
                Ring +47 408 28 302
              </a>
            </div>
          </section>
        ) : (
          <form
            onSubmit={handleBookingSubmit}
            className="rounded-3xl bg-[#111114] border border-[#F7D774]/30 p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-1">
              <h2 className="text-2xl font-light text-white">
                Reserver Nyttårslounge
              </h2>
              <p className="text-sm text-zinc-400">
                Velg mellom å forhåndsbetale hele beløpet eller sikre kvelden med reservasjonsgebyr på 2 000 kr via Vipps.
              </p>
            </div>

            {/* Guest count */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-300">
                  Omtrentlig antall gjester ({NYTTARS_LOUNGE_MIN_PLAYERS}–{NYTTARS_LOUNGE_MAX_PLAYERS} personer)
                </span>
                <span className="text-xs text-[#F7D774]">
                  Samme fastpris uansett antall
                </span>
              </div>
              <div className="flex items-center gap-3 max-w-xs">
                <button
                  type="button"
                  onClick={() => adjustPlayers(players, -1, setPlayers)}
                  disabled={players <= NYTTARS_LOUNGE_MIN_PLAYERS}
                  className="h-11 w-11 rounded-xl border border-zinc-800 bg-zinc-950 hover:border-[#F7D774]/60 disabled:opacity-40 flex items-center justify-center text-white cursor-pointer"
                  aria-label="Færre personer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="flex-1 h-11 rounded-xl border border-zinc-800 bg-zinc-950 flex items-center justify-center text-base font-medium text-white tabular-nums">
                  {players} personer
                </span>
                <button
                  type="button"
                  onClick={() => adjustPlayers(players, 1, setPlayers)}
                  disabled={players >= NYTTARS_LOUNGE_MAX_PLAYERS}
                  className="h-11 w-11 rounded-xl border border-zinc-800 bg-zinc-950 hover:border-[#F7D774]/60 disabled:opacity-40 flex items-center justify-center text-white cursor-pointer"
                  aria-label="Flere personer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Payment plan radio cards */}
            <div className="space-y-2.5">
              <span className="text-xs font-medium text-zinc-300 block">
                Betaling via Vipps
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentPlan("deposit")}
                  aria-pressed={paymentPlan === "deposit"}
                  className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    paymentPlan === "deposit"
                      ? "border-[#F7D774] bg-[#F7D774]/12 shadow-[0_0_24px_rgba(247,215,116,0.14)]"
                      : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      Reservasjonsgebyr
                    </span>
                    <span className="text-sm font-bold text-[#F7D774] tabular-nums">
                      {NYTTARS_LOUNGE_DEPOSIT_PRICE.toLocaleString("nb-NO")} kr nå
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                    Restbeløp på{" "}
                    <strong className="text-zinc-200 tabular-nums">
                      {NYTTARS_LOUNGE_REMAINING_AFTER_DEPOSIT.toLocaleString("nb-NO")} kr
                    </strong>{" "}
                    betales i kortterminal ved oppmøte. Reservasjonsgebyret er ikke-refunderbart.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentPlan("full")}
                  aria-pressed={paymentPlan === "full"}
                  className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    paymentPlan === "full"
                      ? "border-[#F7D774] bg-[#F7D774]/12 shadow-[0_0_24px_rgba(247,215,116,0.14)]"
                      : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      Forhåndsbetal alt
                    </span>
                    <span className="text-sm font-bold text-[#F7D774] tabular-nums">
                      {NYTTARS_LOUNGE_TOTAL_PRICE.toLocaleString("nb-NO")} kr nå
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                    Hele leien gjøres opp med Vipps nå (inkl. mva), så er alt klart ved ankomst.
                  </p>
                </button>
              </div>
            </div>

            {/* Contact fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Fornavn *</span>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Fornavn"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Etternavn *</span>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Etternavn"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">E-post *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="navn@eksempel.no"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Telefon *</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="8 siffer"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">
                Ønsker eller kommentar (valgfritt)
              </span>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="F.eks. ønsker om musikk, bar eller pizza"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-[#F7D774] focus:outline-none px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-600"
              />
            </label>

            {/* Terms & newsletter */}
            <div className="space-y-3 pt-1">
              <label className="flex items-start gap-3 text-xs text-zinc-300 cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#F7D774] rounded cursor-pointer shrink-0"
                />
                <span>
                  Jeg godtar{" "}
                  <Link
                    href="/vilkar"
                    target="_blank"
                    className="text-[#F7D774] underline"
                  >
                    vilkårene
                  </Link>{" "}
                  og bekrefter at gruppen er 20+, at medbrakt mat og drikke ikke er tillatt, at reservasjonsgebyret på 2 000 kr er ikke-refunderbart, samt at vi benytter kostbart VR-utstyr og at personer som er overstadig beruset kan nektes VR-spill.
                </span>
              </label>

              <label className="flex items-start gap-3 text-xs text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedNewsletter}
                  onChange={(e) => setAcceptedNewsletter(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#F7D774] rounded cursor-pointer shrink-0"
                />
                <span>Ja, send meg gjerne informasjon om kommende arrangementer og nyheter.</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-[#C89B2D] via-[#F7D774] to-[#E0B94E] hover:brightness-105 disabled:opacity-50 text-[#0A0906] text-sm sm:text-base font-semibold flex items-center justify-center gap-2 shadow-[0_0_28px_rgba(247,215,116,0.28)] transition-all cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                Betal {vippsAmountNow.toLocaleString("nb-NO")} kr med Vipps og reserver
              </span>
            </button>

            <p className="text-center text-xs text-zinc-400">
              Møt presist for å ikke miste spilletid. Bestillingsfrist: 30. desember kl. 23:59.
            </p>
          </form>
        )}
      </TournamentCardReveal>
    </div>
  );
}
