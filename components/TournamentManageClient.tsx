"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { formatBookingTimeRange } from "@/lib/booking-duration";
import { formatPlayersPerTeamRange } from "@/lib/tournaments";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Minus,
  Plus,
  Save,
  Trash2,
  Users,
} from "lucide-react";

interface ManageResponse {
  registration: {
    id: string;
    teamName: string;
    players: number;
    playerNames: string[];
    playerBirthYears?: string[];
    captainName: string;
    captainEmail: string;
    captainPhone: string;
    note: string;
    status: string;
    paymentType: string;
    totalPrice: number;
    amountPaid: number;
    isPaid: boolean;
  };
  tournament: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    date: string;
    time: string;
    duration: number;
    experienceName: string;
    minPlayersPerTeam: number;
    maxPlayersPerTeam: number;
    pricingMode: "per_player" | "per_team";
    priceAmount: number;
    status: string;
  };
  canCancel: boolean;
  canChangePlayers: boolean;
  isVippsPaid: boolean;
}

function formatDateNb(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function statusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "confirmed":
      return {
        label: "Bekreftet plass",
        className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    case "waitlist":
      return {
        label: "Venteliste",
        className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      };
    case "cancelled":
      return {
        label: "Avmeldt",
        className: "bg-red-500/15 text-red-300 border-red-500/30",
      };
    default:
      return {
        label: "Avventer bekreftelse",
        className: "bg-zinc-800 text-zinc-300 border-white/10",
      };
  }
}

export default function TournamentManageClient() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const id = typeof params?.id === "string" ? params.id : "";
  const token = searchParams.get("token") ?? "";

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ManageResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [teamName, setTeamName] = useState("");
  const [players, setPlayers] = useState(3);
  const [playerNames, setPlayerNames] = useState<string[]>([]);
  const [playerBirthYears, setPlayerBirthYears] = useState<string[]>([]);
  const [note, setNote] = useState("");

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const loadRegistration = useCallback(async () => {
    if (!id || !token) {
      setLoading(false);
      setLoadError("Ugyldig eller manglende administrasjonslenke.");
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/tournaments/manage/${encodeURIComponent(id)}?token=${encodeURIComponent(
          token
        )}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || "Fant ikke påmeldingen.");
        return;
      }

      const typed = json as ManageResponse;
      setData(typed);
      setTeamName(typed.registration.teamName);
      setPlayers(typed.registration.players);
      const names = Array.from({ length: typed.registration.players }, (_, i) => {
        return typed.registration.playerNames[i] ?? "";
      });
      setPlayerNames(names);
      const years = Array.from({ length: typed.registration.players }, (_, i) => {
        return typed.registration.playerBirthYears?.[i] ?? "";
      });
      setPlayerBirthYears(years);
      setNote(typed.registration.note ?? "");
    } catch {
      setLoadError("Kunne ikke hente lagdetaljer akkurat nå.");
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    void loadRegistration();
  }, [loadRegistration]);

  const handlePlayersChange = (nextCount: number) => {
    if (!data || !data.canChangePlayers) return;
    const bounded = Math.max(
      data.tournament.minPlayersPerTeam,
      Math.min(data.tournament.maxPlayersPerTeam, nextCount)
    );
    setPlayers(bounded);
    setPlayerNames((prev) =>
      Array.from({ length: bounded }, (_, idx) => prev[idx] ?? "")
    );
    setPlayerBirthYears((prev) =>
      Array.from({ length: bounded }, (_, idx) => prev[idx] ?? "")
    );
  };

  const handlePlayerNameChange = (idx: number, val: string) => {
    setPlayerNames((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;

    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const payload: {
        teamName: string;
        players?: number;
        playerNames: string[];
        playerBirthYears: string[];
        note: string;
      } = {
        teamName: teamName.trim(),
        playerNames: playerNames.map((n) => n.trim()),
        playerBirthYears: playerBirthYears.map((y) => y.trim()),
        note: note.trim(),
      };
      if (data.canChangePlayers) {
        payload.players = players;
      }

      const res = await fetch(
        `/api/tournaments/manage/${encodeURIComponent(id)}?token=${encodeURIComponent(
          token
        )}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setSaveError(json.error || "Kunne ikke lagre endringene.");
        return;
      }

      setSaveMessage("Endringene er lagret.");
      await loadRegistration();
    } catch {
      setSaveError("Noe gikk galt under lagring.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelTeam = async () => {
    if (!data) return;
    setCancelling(true);
    setSaveError(null);
    try {
      const res = await fetch(
        `/api/tournaments/manage/${encodeURIComponent(id)}?token=${encodeURIComponent(
          token
        )}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) {
        setSaveError(json.error || "Kunne ikke melde av laget.");
        return;
      }
      setConfirmCancel(false);
      await loadRegistration();
    } catch {
      setSaveError("Kunne ikke gjennomføre avmeldingen.");
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
        <div className="max-w-2xl mx-auto rounded-3xl border border-white/10 bg-[#111114] p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#9C39FF] mx-auto" />
          <p className="text-sm text-zinc-400">Henter laginformasjon...</p>
        </div>
      </main>
    );
  }

  if (loadError || !data) {
    return (
      <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
        <div className="max-w-2xl mx-auto rounded-3xl border border-white/10 bg-[#111114] p-8 space-y-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-xl font-semibold">Fant ikke laget</h1>
              <p className="text-sm text-zinc-400 mt-1">
                {loadError || "Lenken er ugyldig eller utløpt."}
              </p>
            </div>
          </div>
          <Link
            href="/turnering"
            className="inline-flex items-center gap-2 text-sm text-[#c78cff] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Se turneringer
          </Link>
        </div>
      </main>
    );
  }

  const { registration, tournament, canCancel, canChangePlayers, isVippsPaid } =
    data;
  const badge = statusBadge(registration.status);
  const isCancelled = registration.status === "cancelled";

  const previewTotalPrice =
    tournament.pricingMode === "per_team"
      ? tournament.priceAmount
      : tournament.priceAmount * players;

  return (
    <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <Link
          href={`/turnering/${tournament.slug}`}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Tilbake til {tournament.title}
        </Link>

        <div className="rounded-3xl border border-white/10 bg-[#111114] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <span
                className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${badge.className}`}
              >
                {badge.label}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold mt-3">
                {registration.teamName}
              </h1>
              <p className="text-sm text-zinc-400 mt-1">{tournament.title}</p>
            </div>
            <div className="text-sm text-zinc-300 space-y-1 sm:text-right">
              <div className="inline-flex sm:justify-end items-center gap-1.5">
                <Calendar className="w-4 h-4 text-zinc-400" />
                {formatDateNb(tournament.date)}
              </div>
              <div className="flex sm:justify-end items-center gap-1.5">
                <Clock className="w-4 h-4 text-zinc-400" />
                kl. {formatBookingTimeRange(tournament.time, tournament.duration)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#08080A] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm">
            <div>
              <p className="text-zinc-400">Betaling</p>
              <p className="font-medium text-white mt-0.5">
                {registration.isPaid
                  ? `Betalt (${registration.amountPaid} kr)`
                  : registration.status === "waitlist"
                  ? "Betales dersom dere får plass"
                  : `Betales ved oppmøte (${previewTotalPrice} kr)`}
              </p>
            </div>
            <div className="text-zinc-400 sm:text-right">
              <p>Lagleder</p>
              <p className="text-zinc-200 mt-0.5">{registration.captainName}</p>
            </div>
          </div>

          {isCancelled ? (
            <div className="rounded-2xl border border-red-500/25 bg-red-500/10 p-5 text-sm text-red-200 space-y-2">
              <p className="font-medium">Dette laget er avmeldt turneringen.</p>
              <p className="text-red-200/80">
                Ønsker dere å melde på et lag på nytt, kan dere registrere dere via
                turneringssiden dersom det fortsatt er ledige plasser.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-5">
              <div>
                <label
                  htmlFor="manage-team-name"
                  className="block text-sm font-medium text-zinc-300 mb-2"
                >
                  Lagnavn
                </label>
                <input
                  id="manage-team-name"
                  type="text"
                  required
                  maxLength={40}
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="w-full rounded-xl bg-[#08080A] border border-white/15 px-4 py-3 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-zinc-300 inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-zinc-400" />
                    Antall spillere på laget
                  </span>
                  <span className="text-xs text-zinc-400">
                    {formatPlayersPerTeamRange(
                      tournament.minPlayersPerTeam,
                      tournament.maxPlayersPerTeam
                    )}{" "}
                    spillere
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={
                      !canChangePlayers ||
                      players <= tournament.minPlayersPerTeam
                    }
                    onClick={() => handlePlayersChange(players - 1)}
                    className="w-11 h-11 rounded-xl border border-white/15 bg-[#08080A] flex items-center justify-center text-white disabled:opacity-40 hover:bg-white/5 transition-colors"
                    aria-label="Reduser antall spillere"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <div className="px-5 py-2.5 rounded-xl border border-white/10 bg-[#08080A] text-base sm:text-sm font-semibold min-w-[110px] text-center">
                    {players} spillere
                  </div>
                  <button
                    type="button"
                    disabled={
                      !canChangePlayers ||
                      players >= tournament.maxPlayersPerTeam
                    }
                    onClick={() => handlePlayersChange(players + 1)}
                    className="w-11 h-11 rounded-xl border border-white/15 bg-[#08080A] flex items-center justify-center text-white disabled:opacity-40 hover:bg-white/5 transition-colors"
                    aria-label="Øk antall spillere"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {isVippsPaid && (
                  <p className="text-xs text-zinc-400 mt-2">
                    Antall spillere er låst fordi påmeldingen allerede er betalt med
                    Vipps. Ta kontakt med oss dersom dere ønsker å endre antall.
                  </p>
                )}
              </div>

              <div className="space-y-3">
                <label className="block text-sm font-medium text-zinc-300">
                  Spillernavn og fødselsår (brukes i kampsystemet)
                </label>
                <div className="grid grid-cols-1 gap-3">
                  {playerNames.map((name, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        value={name}
                        maxLength={40}
                        placeholder={`Spiller ${idx + 1}`}
                        onChange={(e) => handlePlayerNameChange(idx, e.target.value)}
                        className="flex-1 min-w-0 rounded-xl bg-[#08080A] border border-white/15 px-4 py-3 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{4}"
                        maxLength={4}
                        value={playerBirthYears[idx] ?? ""}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                          setPlayerBirthYears((prev) => {
                            const next = [...prev];
                            next[idx] = digits;
                            return next;
                          });
                        }}
                        placeholder="Fødselsår"
                        aria-label={`Fødselsår spiller ${idx + 1}`}
                        required={name.trim().length > 0}
                        className="w-28 shrink-0 rounded-xl bg-[#08080A] border border-white/15 px-3 py-3 text-base sm:text-sm text-white placeholder:text-zinc-500 tabular-nums focus:outline-none focus:border-[#9C39FF]"
                      />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-zinc-500">
                  Dere kan oppdatere navn helt frem til oppmøte. Møt presist for å
                  ikke miste spilletid.
                </p>
              </div>

              <div>
                <label
                  htmlFor="manage-team-note"
                  className="block text-sm font-medium text-zinc-300 mb-2"
                >
                  Kommentar til arenaen (valgfritt)
                </label>
                <textarea
                  id="manage-team-note"
                  rows={2}
                  maxLength={400}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl bg-[#08080A] border border-white/15 px-4 py-3 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
                />
              </div>

              {saveError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {saveError}
                </div>
              )}

              {saveMessage && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {saveMessage}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Lagre endringer
                </button>

                {canCancel && !confirmCancel && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-red-500/30 text-red-300 hover:bg-red-500/10 text-sm transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    Meld av laget
                  </button>
                )}
              </div>

              {canCancel && confirmCancel && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 space-y-3">
                  <p className="text-sm text-red-100">
                    Er du sikker på at du vil melde av {registration.teamName}?
                    Plassen frigjøres umiddelbart til andre lag.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => void handleCancelTeam()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-medium transition-colors"
                    >
                      {cancelling && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      Bekreft avmelding
                    </button>
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => setConfirmCancel(false)}
                      className="px-4 py-2 rounded-full border border-white/15 text-sm text-zinc-200 hover:bg-white/5 transition-colors"
                    >
                      Avbryt
                    </button>
                  </div>
                </div>
              )}

              {!canCancel && !isCancelled && (
                <p className="text-xs text-zinc-500 pt-1">
                  {isVippsPaid
                    ? "Forhåndsbetalte lag meldes av ved å kontakte KRS VR Arena slik at vi kan ordne eventuell refusjon."
                    : "Selvbetjent avmelding stenger 48 timer før turneringsstart. Ta kontakt på post@krsvr.no ved behov."}
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
