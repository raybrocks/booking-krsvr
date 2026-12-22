"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { formatBookingTimeRange } from "@/lib/booking-duration";
import {
  calculateTournamentTeamPrice,
  formatPlayersPerTeamRange,
  type PublicTournamentDetail,
} from "@/lib/tournaments";

interface TournamentRegisterClientProps {
  initialTournament: PublicTournamentDetail;
  isDraftPreview?: boolean;
}

function formatDateNo(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-");
  return `${d}.${m}.${y}`;
}

export default function TournamentRegisterClient({
  initialTournament,
  isDraftPreview = false,
}: TournamentRegisterClientProps) {
  const [tournament, setTournament] = useState<PublicTournamentDetail>(initialTournament);
  const [teamName, setTeamName] = useState("");
  const [players, setPlayers] = useState<number>(initialTournament.minPlayersPerTeam);
  const [playerNames, setPlayerNames] = useState<string[]>(() =>
    Array.from({ length: initialTournament.minPlayersPerTeam }, () => "")
  );
  const [playerBirthYears, setPlayerBirthYears] = useState<string[]>(() =>
    Array.from({ length: initialTournament.minPlayersPerTeam }, () => "")
  );
  const [captainName, setCaptainName] = useState("");
  const [captainEmail, setCaptainEmail] = useState("");
  const [captainPhone, setCaptainPhone] = useState("");
  const [note, setNote] = useState("");
  const [paymentType, setPaymentType] = useState<"vipps" | "terminal">(
    initialTournament.allowVipps ? "vipps" : "terminal"
  );
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedNewsletter, setAcceptedNewsletter] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<{
    status: "confirmed" | "waitlist";
    registrationId: string;
    manageToken: string;
    teamName: string;
    players: number;
    totalPrice: number;
    paymentType: string;
  } | null>(null);

  const playerCountOptions = useMemo(() => {
    const opts: number[] = [];
    for (
      let c = tournament.minPlayersPerTeam;
      c <= tournament.maxPlayersPerTeam;
      c++
    ) {
      opts.push(c);
    }
    return opts;
  }, [tournament.minPlayersPerTeam, tournament.maxPlayersPerTeam]);

  const totalPrice = useMemo(
    () =>
      calculateTournamentTeamPrice(
        tournament.pricingMode,
        tournament.priceAmount,
        players
      ),
    [tournament.pricingMode, tournament.priceAmount, players]
  );

  const handlePlayersChange = (nextCount: number) => {
    setPlayers(nextCount);
    setPlayerNames((prev) =>
      Array.from({ length: nextCount }, (_, idx) => prev[idx] || "")
    );
    setPlayerBirthYears((prev) =>
      Array.from({ length: nextCount }, (_, idx) => prev[idx] || "")
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDraftPreview) {
      toast.info("Forhåndsvisning av utkast – åpne turneringen i admin for å ta imot påmeldinger.");
      return;
    }
    setSubmitError(null);
    setSubmitting(true);

    try {
      const res = await fetch(`/api/tournaments/${tournament.slug}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamName,
          players,
          playerNames,
          playerBirthYears,
          captainName,
          captainEmail,
          captainPhone,
          note,
          paymentType,
          acceptedTerms,
          acceptedNewsletter,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Kunne ikke fullføre påmeldingen.");
        return;
      }

      if (data.paymentType === "vipps" && data.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }

      setCompletedResult({
        status: data.status === "waitlist" ? "waitlist" : "confirmed",
        registrationId: data.registrationId,
        manageToken: data.manageToken,
        teamName: teamName.trim(),
        players,
        totalPrice: data.totalPrice ?? totalPrice,
        paymentType: data.paymentType || "terminal",
      });
      toast.success(
        data.status === "waitlist"
          ? "Laget ditt er registrert på ventelisten."
          : "Laget ditt er påmeldt!"
      );

      // Refresh public tournament spots/team list
      const refreshRes = await fetch(`/api/tournaments/${tournament.slug}?t=${Date.now()}`);
      if (refreshRes.ok) {
        setTournament(await refreshRes.json());
      }
    } catch {
      setSubmitError("Nettverksfeil. Vennligst prøv igjen.");
    } finally {
      setSubmitting(false);
    }
  };

  const isOpen = tournament.status === "open";
  const canRegister = isOpen && (!tournament.isFull || tournament.allowWaitlist);
  const playersRangeLabel = `${formatPlayersPerTeamRange(
    tournament.minPlayersPerTeam,
    tournament.maxPlayersPerTeam
  )} spillere per lag`;
  const vsBadge =
    tournament.minPlayersPerTeam === tournament.maxPlayersPerTeam &&
    tournament.minPlayersPerTeam >= 1 &&
    tournament.minPlayersPerTeam <= 5
      ? `${tournament.minPlayersPerTeam} vs ${tournament.minPlayersPerTeam}`
      : null;
  const showSubtitle =
    Boolean(tournament.subtitle) &&
    tournament.subtitle!.trim().toLowerCase() !== playersRangeLabel.toLowerCase();

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* Header Hero Card */}
      <div className="rounded-3xl bg-[#111114] border border-white/10 overflow-hidden">
        {tournament.bannerImage ? (
          <div className="relative w-full aspect-[16/9] sm:aspect-[21/9] max-h-[380px] bg-zinc-950 overflow-hidden">
            <img
              src={tournament.bannerImage}
              alt={tournament.title}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/20 to-transparent" />
          </div>
        ) : isDraftPreview ? (
          <div className="w-full aspect-[21/9] max-h-[220px] bg-zinc-950/80 border-b border-dashed border-amber-500/35 flex items-center justify-center px-6 text-center">
            <p className="text-xs sm:text-sm text-amber-200/90">
              Ingen bannerbilde lastet opp ennå – last opp i admin før du åpner for påmelding.
            </p>
          </div>
        ) : null}

        <div className="p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
              isDraftPreview
                ? "bg-amber-500/15 border-amber-500/30 text-amber-200"
                : !isOpen
                  ? "bg-zinc-800 border-zinc-700 text-zinc-300"
                  : tournament.isFull
                    ? "bg-amber-500/15 border-amber-500/30 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-500/30 text-emerald-200"
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>
              {isDraftPreview
                ? "Utkast · Forhåndsvisning"
                : !isOpen
                  ? "Påmelding stengt"
                  : tournament.isFull
                    ? tournament.allowWaitlist
                      ? "Turneringen er full · Venteliste åpen"
                      : "Turneringen er fullbooket"
                    : `Kun ${tournament.spotsLeft} ${tournament.spotsLeft === 1 ? "lagplass" : "lagplasser"} igjen`}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] text-xs text-zinc-200">
            <Crosshair className="w-3.5 h-3.5 text-[#c48fff]" strokeWidth={1.75} />
            <span>{tournament.experienceName}</span>
          </span>
          {tournament.ageLimit && (
            <span className="px-3 py-1 rounded-full bg-white/[0.06] text-xs text-zinc-300">
              Aldersgrense {tournament.ageLimit}
            </span>
          )}
          {vsBadge && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] text-xs font-medium text-zinc-100 tabular-nums">
              <Users className="w-3.5 h-3.5 text-[#c48fff]" />
              <span>{vsBadge}</span>
            </span>
          )}
        </div>

        <h1 className="text-3xl sm:text-4xl font-light tracking-tight text-white">
          {tournament.title}
        </h1>
        {showSubtitle && (
          <p className="text-base text-zinc-300">{tournament.subtitle}</p>
        )}

        <div className="pt-1 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-zinc-300 tabular-nums">
          <span className="inline-flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#c48fff]" />
            {formatDateNo(tournament.date)}
          </span>
          <span className="inline-flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#c48fff]" />
            kl. {formatBookingTimeRange(tournament.time, tournament.duration)}
          </span>
          <span className="inline-flex items-center gap-2">
            <Users className="w-4 h-4 text-[#c48fff]" />
            {playersRangeLabel}
          </span>
          <span className="inline-flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#c48fff]" />
            Industrigata 12, 4632 Kristiansand
          </span>
        </div>
        </div>
      </div>

      {/* Tournament Description (placed above registration form) */}
      <div className="rounded-3xl bg-[#111114] border border-white/10 p-6 sm:p-8 space-y-3">
        <h2 className="text-base font-semibold text-white">Om turneringen</h2>
        <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line max-w-3xl">
          {tournament.description}
        </p>
        {tournament.practicalInfo && (
          <div className="pt-3 border-t border-white/[0.08] space-y-1">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Praktisk info
            </h3>
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line max-w-3xl">
              {tournament.practicalInfo}
            </p>
          </div>
        )}
        <div className="pt-3 border-t border-white/[0.08] flex items-start gap-2 text-xs text-zinc-400">
          <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
          <span>Møt presist for å ikke miste spilletid.</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_380px] gap-6 items-start">
        {/* Main Column: Registration Form or Confirmation */}
        <div className="space-y-6">
          {completedResult ? (
            <div className="rounded-3xl bg-[#111114] border border-emerald-500/30 p-6 sm:p-8 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h2 className="text-2xl font-medium text-white">
                    {completedResult.status === "waitlist"
                      ? "Laget står nå på venteliste"
                      : "Påmelding bekreftet"}
                  </h2>
                  <p className="text-sm text-zinc-300">
                    {completedResult.status === "waitlist"
                      ? `Vi har registrert ${completedResult.teamName} (${completedResult.players} spillere) på ventelisten for ${tournament.title}, og sendt en bekreftelse til ${captainEmail}.`
                      : `Laget ${completedResult.teamName} (${completedResult.players} spillere) er påmeldt til ${tournament.title}. Bekreftelse og redigeringslenke er sendt til ${captainEmail}.`}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Lagnavn</span>
                  <span className="font-medium text-white">{completedResult.teamName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Antall spillere</span>
                  <span className="text-zinc-200 tabular-nums">{completedResult.players}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Totalpris</span>
                  <span className="font-semibold text-white tabular-nums">
                    {completedResult.totalPrice.toLocaleString("nb-NO")} kr{" "}
                    {completedResult.status === "waitlist"
                      ? "(betales først ved bekreftet plass)"
                      : "(betales ved oppmøte i arenaen)"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <Link
                  href={`/turnering/manage/${completedResult.registrationId}?token=${completedResult.manageToken}`}
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] text-white text-sm font-medium transition-colors"
                >
                  Administrer lag og spillernavn →
                </Link>
              </div>
            </div>
          ) : !(canRegister || isDraftPreview) ? (
            <div className="rounded-3xl bg-[#111114] border border-white/10 p-6 sm:p-8 space-y-4">
              <h2 className="text-xl font-medium text-white">
                {isOpen ? "Turneringen er fullbooket" : "Påmeldingen er stengt"}
              </h2>
              <p className="text-sm text-zinc-400">
                Det er dessverre ikke mulig å melde på flere lag til denne turneringen. Ta gjerne kontakt med oss dersom dere ønsker å booke en egen økt.
              </p>
              <Link
                href="/booking"
                className="inline-flex items-center px-5 py-2.5 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] text-white text-sm font-medium"
              >
                Gå til vanlig booking
              </Link>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="rounded-3xl bg-[#111114] border border-white/10 p-6 sm:p-8 space-y-6"
            >
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-medium text-white">
                  {tournament.isFull ? "Sett laget på venteliste" : "Meld på lag"}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400">
                  Fyll ut lagnavn, antall spillere og kontaktinfo til lagkapteinen. Spillernavn kan fylles inn nå eller legges til senere via lenken i bekreftelsen.
                </p>
              </div>

              {submitError && (
                <div className="rounded-2xl bg-red-500/12 border border-red-500/30 p-3.5 flex items-start gap-2.5 text-sm text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Team Name & Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Lagnavn *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={50}
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="F.eks. Neon Phantoms"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Antall spillere på laget *
                  </label>
                  <select
                    value={players}
                    onChange={(e) => handlePlayersChange(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#9C39FF]"
                  >
                    {playerCountOptions.map((count) => {
                      const p = calculateTournamentTeamPrice(
                        tournament.pricingMode,
                        tournament.priceAmount,
                        count
                      );
                      return (
                        <option key={count} value={count} className="bg-zinc-900">
                          {count} spillere ({p.toLocaleString("nb-NO")} kr totalt)
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Optional Player Names & Birth Years */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-zinc-300">
                    Spillere – fornavn og fødselsår (valgfritt nå)
                  </label>
                  <span className="text-[11px] text-zinc-500">
                    Kan endres senere via e-postlenke
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  {playerNames.map((name, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => {
                          const next = [...playerNames];
                          next[idx] = e.target.value;
                          setPlayerNames(next);
                        }}
                        placeholder={`Spiller ${idx + 1}${idx === 0 ? " (kaptein)" : ""}`}
                        className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{4}"
                        maxLength={4}
                        value={playerBirthYears[idx] ?? ""}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                          const next = [...playerBirthYears];
                          next[idx] = digits;
                          setPlayerBirthYears(next);
                        }}
                        placeholder="Fødselsår"
                        aria-label={`Fødselsår spiller ${idx + 1}`}
                        required={name.trim().length > 0}
                        className="w-28 shrink-0 px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 tabular-nums focus:outline-none focus:border-[#9C39FF]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Captain Contact */}
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <h3 className="text-sm font-medium text-white">Lagkaptein / Kontaktperson</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Fullt navn *</label>
                    <input
                      type="text"
                      required
                      value={captainName}
                      onChange={(e) => setCaptainName(e.target.value)}
                      placeholder="Ola Nordmann"
                      className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">E-post *</label>
                    <input
                      type="email"
                      required
                      value={captainEmail}
                      onChange={(e) => setCaptainEmail(e.target.value)}
                      placeholder="ola@eksempel.no"
                      className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Telefon *</label>
                    <input
                      type="tel"
                      required
                      value={captainPhone}
                      onChange={(e) => setCaptainPhone(e.target.value)}
                      placeholder="900 00 000"
                      className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Kommentar til spillvert (valgfritt)
                  </label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Eventuelle spørsmål eller ønsker..."
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF] resize-none"
                  />
                </div>
              </div>

              {/* Payment Method */}
              {!tournament.isFull && totalPrice > 0 && (
                <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-white">Betaling</h3>
                    <span className="text-sm font-semibold text-white tabular-nums">
                      Totalt: {totalPrice.toLocaleString("nb-NO")} kr
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {tournament.allowVipps && (
                      <button
                        type="button"
                        onClick={() => setPaymentType("vipps")}
                        className={`text-left rounded-2xl p-3.5 border transition-colors cursor-pointer ${
                          paymentType === "vipps"
                            ? "bg-[#ff5b24]/15 border-[#ff5b24] text-white"
                            : "bg-white/[0.03] border-white/10 text-zinc-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="font-semibold text-sm">Betal nå med Vipps</div>
                        <div className="text-xs text-zinc-400 mt-0.5">
                          Forhåndsbetal samlet for laget
                        </div>
                      </button>
                    )}
                    {tournament.allowTerminal && (
                      <button
                        type="button"
                        onClick={() => setPaymentType("terminal")}
                        className={`text-left rounded-2xl p-3.5 border transition-colors cursor-pointer ${
                          paymentType === "terminal"
                            ? "bg-[#9C39FF]/15 border-[#9C39FF] text-white"
                            : "bg-white/[0.03] border-white/10 text-zinc-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="font-semibold text-sm">Betal ved oppmøte</div>
                        <div className="text-xs text-zinc-400 mt-0.5">
                          Kortterminal / Apple Pay i arenaen
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Consent */}
              <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                <label className="flex items-start gap-3 text-xs sm:text-sm text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#9C39FF] rounded cursor-pointer"
                  />
                  <span>
                    Jeg bekrefter at jeg har lest og godtar{" "}
                    <Link href="/vilkar" target="_blank" className="text-[#c48fff] underline">
                      vilkårene
                    </Link>{" "}
                    (gratis avmelding inntil 48 timer før turneringsstart).
                  </span>
                </label>

                <label className="flex items-start gap-3 text-xs text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedNewsletter}
                    onChange={(e) => setAcceptedNewsletter(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#9C39FF] rounded cursor-pointer"
                  />
                  <span>Ja, send meg gjerne informasjon om kommende turneringer og nyheter.</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting || isDraftPreview}
                className="w-full py-3.5 px-6 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm sm:text-base font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isDraftPreview
                    ? "Forhåndsvisning (utkast)"
                    : tournament.isFull
                      ? "Sett laget på venteliste"
                      : paymentType === "vipps" && totalPrice > 0
                        ? `Meld på lag og betal med Vipps (${totalPrice.toLocaleString("nb-NO")} kr)`
                        : `Bekreft lagpåmelding (${totalPrice.toLocaleString("nb-NO")} kr ved oppmøte)`}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* Side Column: Experience Info & Public Team List */}
        <aside className="space-y-5">
          {tournament.experiencePicture && (
            <div className="rounded-3xl bg-[#111114] border border-white/10 overflow-hidden">
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-950">
                <img
                  src={tournament.experiencePicture}
                  alt={tournament.experienceName}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/20 to-transparent" />
              </div>
              <div className="p-5 space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-sm font-medium text-white">
                  <Crosshair className="w-4 h-4 text-[#c48fff]" strokeWidth={1.75} />
                  <span>{tournament.experienceName}</span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  Trådløs Free-Roam lagkamp på 143 kvm spillflate der hele laget beveger seg fritt, tar dekning og samarbeider direkte mot motstanderlaget.
                </p>
                <Link
                  href="/vr-opplevelser/action-strategi/tactical-arena"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#c48fff] hover:text-white transition-colors"
                >
                  <span>Les mer om Tactical Arena</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}

          {tournament.showPublicTeams && (
            <div className="rounded-3xl bg-[#111114] border border-white/10 p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">Påmeldte lag</h2>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {tournament.confirmedTeamCount} / {tournament.maxTeams}
                </span>
              </div>

              {tournament.publicTeams.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Ingen lag bekreftet ennå – vær de første til å melde dere på.
                </p>
              ) : (
                <ul className="space-y-2">
                  {tournament.publicTeams.map((team, idx) => (
                    <li
                      key={team.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-sm"
                    >
                      <span className="text-zinc-100 font-medium truncate">
                        <span className="text-zinc-500 mr-2 tabular-nums">{idx + 1}.</span>
                        {team.teamName}
                      </span>
                      <span className="text-xs text-zinc-400 shrink-0 tabular-nums">
                        {team.players} spillere
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
