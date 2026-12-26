"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import DurationPicker from "./DurationPicker";
import {
  formatBookingTimeRange,
  type DurationConflict,
} from "@/lib/booking-duration";
import {
  isTacticalArenaExperience,
  TACTICAL_ARENA_EXPERIENCE_ID,
} from "@/lib/tactical-arena";
import {
  calculateAgeFromBirthYear,
  formatPlayersPerTeamRange,
  slugifyTournamentTitle,
  summarizeTournamentAges,
} from "@/lib/tournaments";

interface TournamentRegistrationItem {
  id: string;
  tournamentId: string;
  teamName: string;
  players: number;
  playerNames: string[];
  playerBirthYears?: string[];
  captainName: string;
  captainEmail: string;
  captainPhone: string;
  note: string | null;
  status: string;
  paymentType: string;
  totalPrice: number;
  amountPaid: number;
  paymentRef: string | null;
  isPaid: boolean;
  paidAt: string | null;
  manageToken: string;
  createdAt: string;
}

interface TournamentItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  bannerImage: string | null;
  description: string;
  practicalInfo: string | null;
  date: string;
  time: string;
  duration: number;
  experienceId: string;
  ageLimit: string | null;
  minPlayersPerTeam: number;
  maxPlayersPerTeam: number;
  maxTeams: number;
  pricingMode: string;
  priceAmount: number;
  allowVipps: boolean;
  allowTerminal: boolean;
  showPublicTeams: boolean;
  allowWaitlist: boolean;
  status: string;
  bookingId: string | null;
  experience?: { id: string; name: string; nameEn?: string | null } | null;
  booking?: {
    id: string;
    date: string;
    time: string;
    duration: number;
    status: string;
    sessionPlan?: { id: string; version: number; status: string } | null;
  } | null;
  registrations: TournamentRegistrationItem[];
  stats: {
    confirmedTeams: number;
    waitlistTeams: number;
    activePendingTeams: number;
    confirmedPlayers: number;
    spotsLeft: number;
    totalExpectedRevenue: number;
    totalPaidAmount: number;
  };
}

interface TournamentsManagerProps {
  experiences: any[];
  currentUserRole?: string;
  onOpenSessionPlanner: (bookingId: string) => void;
  onRefreshBookings: () => void;
}

const TOURNAMENT_STATUS_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  draft: {
    label: "Utkast",
    badgeClass: "bg-white/[0.08] text-zinc-300 border-white/[0.1]",
  },
  open: {
    label: "Åpen for påmelding",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
  },
  closed: {
    label: "Påmelding stengt",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/25",
  },
  completed: {
    label: "Fullført",
    badgeClass: "bg-white/[0.08] text-zinc-200 border-white/[0.1]",
  },
  cancelled: {
    label: "Avlyst",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/25",
  },
};

const REG_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  confirmed: {
    label: "Bekreftet",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
  },
  pending_payment: {
    label: "Venter på Vipps",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/25",
  },
  waitlist: {
    label: "Venteliste",
    badgeClass: "bg-amber-500/15 text-amber-200 border-amber-500/25",
  },
  cancelled: {
    label: "Avmeldt",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/25",
  },
};

function formatDateNo(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-");
  return `${d}.${m}.${y}`;
}

export default function TournamentsManager({
  experiences,
  currentUserRole = "gamemaster",
  onOpenSessionPlanner,
  onRefreshBookings,
}: TournamentsManagerProps) {
  const isAdmin = currentUserRole?.trim().toLowerCase() === "admin";
  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [regFilter, setRegFilter] = useState<"confirmed" | "waitlist" | "cancelled" | "all">(
    "confirmed"
  );

  // Create / Edit Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingTournament, setEditingTournament] = useState<TournamentItem | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [overlapConflicts, setOverlapConflicts] = useState<DurationConflict[]>([]);
  const [deletingTournamentId, setDeletingTournamentId] = useState<string | null>(null);
  const [modalConfirmDelete, setModalConfirmDelete] = useState(false);

  const defaultExperienceId = useMemo(() => {
    const tac = experiences.find((e) => isTacticalArenaExperience(e, e.id));
    return tac?.id || TACTICAL_ARENA_EXPERIENCE_ID;
  }, [experiences]);

  const [formState, setFormState] = useState({
    title: "",
    slug: "",
    subtitle: "",
    bannerImage: "",
    description: "",
    practicalInfo: "",
    date: "2026-12-26",
    time: "16:00",
    duration: 180,
    experienceId: defaultExperienceId,
    ageLimit: "12+",
    minPlayersPerTeam: 3,
    maxPlayersPerTeam: 4,
    maxTeams: 8,
    pricingMode: "per_player" as "per_player" | "per_team",
    priceAmount: 375,
    allowVipps: true,
    allowTerminal: true,
    showPublicTeams: true,
    allowWaitlist: true,
    status: "open",
  });

  // Inline team editor & confirmation states
  const [editingRegId, setEditingRegId] = useState<string | null>(null);
  const [regDraft, setRegDraft] = useState<{
    teamName: string;
    players: number;
    playerNames: string[];
    playerBirthYears: string[];
    captainName: string;
    captainEmail: string;
    captainPhone: string;
    note: string;
    totalPrice: number;
  } | null>(null);
  const [savingRegId, setSavingRegId] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    kind: "terminal" | "cancel_reg" | "promote_override" | "refund" | "delete_tournament";
    targetId: string;
    refundAmount?: string;
  } | null>(null);
  const [copiedSlugId, setCopiedSlugId] = useState<string | null>(null);

  const fetchTournaments = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/tournaments?t=${Date.now()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Kunne ikke hente turneringer");
        return;
      }
      const data: TournamentItem[] = await res.json();
      setTournaments(data);
      setSelectedId((prev) => {
        if (prev && data.some((t) => t.id === prev)) return prev;
        return data[0]?.id ?? null;
      });
    } catch {
      toast.error("Nettverksfeil ved henting av turneringer");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTournaments();
  }, [fetchTournaments]);

  const selectedTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedId) ?? null,
    [tournaments, selectedId]
  );

  const openCreateModal = () => {
    setEditingTournament(null);
    setSlugTouched(false);
    setOverlapConflicts([]);
    setModalConfirmDelete(false);
    setFormState({
      title: "",
      slug: "",
      subtitle: "3–4 spillere per lag",
      bannerImage: "",
      description:
        "Meld på laget ditt til en sosial og fartsfylt VR-turnering i Tactical Arena. Alle møter flere lag, og mellom kampene følger dere poengtavlen direkte fra loungen.",
      practicalInfo: "Møt presist 10 minutter før start i Industrigata 12, Kristiansand.",
      date: "2026-12-26",
      time: "16:00",
      duration: 180,
      experienceId: defaultExperienceId,
      ageLimit: "12+",
      minPlayersPerTeam: 3,
      maxPlayersPerTeam: 4,
      maxTeams: 8,
      pricingMode: "per_player",
      priceAmount: 375,
      allowVipps: true,
      allowTerminal: true,
      showPublicTeams: true,
      allowWaitlist: true,
      status: "open",
    });
    setFormOpen(true);
  };

  const openEditModal = (t: TournamentItem) => {
    setEditingTournament(t);
    setSlugTouched(true);
    setOverlapConflicts([]);
    setModalConfirmDelete(false);
    setFormState({
      title: t.title,
      slug: t.slug,
      subtitle: t.subtitle || "",
      bannerImage: t.bannerImage || "",
      description: t.description,
      practicalInfo: t.practicalInfo || "",
      date: t.date,
      time: t.time,
      duration: t.duration || 180,
      experienceId: t.experienceId || defaultExperienceId,
      ageLimit: t.ageLimit || "",
      minPlayersPerTeam: t.minPlayersPerTeam,
      maxPlayersPerTeam: t.maxPlayersPerTeam,
      maxTeams: t.maxTeams,
      pricingMode: t.pricingMode === "per_team" ? "per_team" : "per_player",
      priceAmount: t.priceAmount,
      allowVipps: t.allowVipps,
      allowTerminal: t.allowTerminal,
      showPublicTeams: t.showPublicTeams,
      allowWaitlist: t.allowWaitlist,
      status: t.status,
    });
    setFormOpen(true);
  };

  const saveTournamentForm = async (allowOverlap = false) => {
    setSavingForm(true);
    try {
      const url = editingTournament
        ? `/api/admin/tournaments/${editingTournament.id}`
        : "/api/admin/tournaments";
      const method = editingTournament ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formState,
          allowOverlap,
        }),
      });
      const data = await res.json();

      if (res.status === 409 && data?.requiresOverride && Array.isArray(data.conflicts)) {
        setOverlapConflicts(data.conflicts);
        return;
      }

      if (!res.ok) {
        toast.error(data.error || "Kunne ikke lagre turnering");
        return;
      }

      toast.success(editingTournament ? "Turnering oppdatert!" : "Turnering opprettet!");
      setFormOpen(false);
      setOverlapConflicts([]);
      if (data.tournament?.id) {
        setSelectedId(data.tournament.id);
      }
      await fetchTournaments();
      onRefreshBookings();
    } catch {
      toast.error("Nettverksfeil ved lagring av turnering");
    } finally {
      setSavingForm(false);
    }
  };

  const handleBannerUpload = async (file: File) => {
    setUploadingBanner(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("pathPrefix", "tournaments");
      const res = await fetch("/api/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        toast.error(data?.error || "Kunne ikke laste opp bannerbilde");
        return;
      }
      setFormState((prev) => ({ ...prev, bannerImage: data.url }));
      toast.success("Bannerbilde lastet opp!");
    } catch {
      toast.error("Nettverksfeil ved opplasting av bannerbilde");
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleQuickStatusChange = async (t: TournamentItem, nextStatus: string) => {
    if (nextStatus === "open" && !t.bannerImage) {
      toast.error("Last opp et bannerbilde før du åpner turneringen for påmelding.");
      openEditModal(t);
      return;
    }
    try {
      const res = await fetch(`/api/admin/tournaments/${t.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, allowOverlap: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Kunne ikke endre status");
        return;
      }
      toast.success(
        `Status oppdatert til ${TOURNAMENT_STATUS_META[nextStatus]?.label || nextStatus}`
      );
      await fetchTournaments();
      onRefreshBookings();
    } catch {
      toast.error("Nettverksfeil");
    }
  };

  const handleDeleteTournament = async (t: TournamentItem) => {
    setDeletingTournamentId(t.id);
    try {
      const res = await fetch(`/api/admin/tournaments/${t.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Kunne ikke slette turnering");
        return;
      }
      toast.success("Turnering slettet");
      setConfirmState(null);
      setModalConfirmDelete(false);
      setFormOpen(false);
      setEditingTournament(null);
      setSelectedId((prev) => (prev === t.id ? null : prev));
      await fetchTournaments();
      onRefreshBookings();
    } catch {
      toast.error("Nettverksfeil");
    } finally {
      setDeletingTournamentId(null);
    }
  };

  const copyRegistrationLink = async (t: TournamentItem) => {
    const origin =
      typeof window !== "undefined" && window.location.origin
        ? window.location.origin
        : "https://www.krsvr.no";
    const url = `${origin}/turnering/${t.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlugId(t.id);
      toast.success("Påmeldingslenke kopiert!");
      setTimeout(() => setCopiedSlugId(null), 2000);
    } catch {
      toast.error("Kunne ikke kopiere lenke");
    }
  };

  const startEditingReg = (reg: TournamentRegistrationItem) => {
    setEditingRegId(reg.id);
    setRegDraft({
      teamName: reg.teamName,
      players: reg.players,
      playerNames: Array.from({ length: reg.players }, (_, idx) => reg.playerNames[idx] || ""),
      playerBirthYears: Array.from(
        { length: reg.players },
        (_, idx) => reg.playerBirthYears?.[idx] || ""
      ),
      captainName: reg.captainName,
      captainEmail: reg.captainEmail,
      captainPhone: reg.captainPhone,
      note: reg.note || "",
      totalPrice: reg.totalPrice,
    });
  };

  const saveRegDraft = async (tournamentId: string, regId: string) => {
    if (!regDraft) return;
    setSavingRegId(regId);
    try {
      const res = await fetch(
        `/api/admin/tournaments/${tournamentId}/registrations/${regId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamName: regDraft.teamName,
            players: regDraft.players,
            playerNames: regDraft.playerNames,
            playerBirthYears: regDraft.playerBirthYears,
            captainName: regDraft.captainName,
            captainEmail: regDraft.captainEmail,
            captainPhone: regDraft.captainPhone,
            note: regDraft.note,
            totalPrice: regDraft.totalPrice,
            recalculatePrice: false,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Kunne ikke oppdatere lag");
        return;
      }
      toast.success("Lag oppdatert og synkronisert!");
      setEditingRegId(null);
      setRegDraft(null);
      await fetchTournaments();
      onRefreshBookings();
    } catch {
      toast.error("Nettverksfeil");
    } finally {
      setSavingRegId(null);
    }
  };

  const patchRegistration = async (
    tournamentId: string,
    regId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setSavingRegId(regId);
    try {
      const res = await fetch(
        `/api/admin/tournaments/${tournamentId}/registrations/${regId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (res.status === 409 && data?.requiresOverride) {
        setConfirmState({ kind: "promote_override", targetId: regId });
        return;
      }
      if (!res.ok) {
        toast.error(data.error || "Handlingen feilet");
        return;
      }
      toast.success(successMsg);
      setConfirmState(null);
      await fetchTournaments();
      onRefreshBookings();
    } catch {
      toast.error("Nettverksfeil");
    } finally {
      setSavingRegId(null);
    }
  };

  const handleVippsRefund = async (tournamentId: string, regId: string, amountStr: string) => {
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Oppgi gyldig refusjonsbeløp");
      return;
    }
    setSavingRegId(regId);
    try {
      const res = await fetch(
        `/api/admin/tournaments/${tournamentId}/registrations/${regId}/refund`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Refusjon feilet");
        return;
      }
      toast.success(data.message || "Refusjon fullført!");
      setConfirmState(null);
      await fetchTournaments();
      onRefreshBookings();
    } catch {
      toast.error("Nettverksfeil ved refusjon");
    } finally {
      setSavingRegId(null);
    }
  };

  const copyPlain = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} kopiert`);
    } catch {
      toast.error("Kunne ikke kopiere");
    }
  };

  const filteredRegistrations = useMemo(() => {
    if (!selectedTournament) return [];
    const regs = selectedTournament.registrations || [];
    if (regFilter === "all") return regs;
    if (regFilter === "confirmed") {
      return regs.filter((r) => r.status === "confirmed" || r.status === "pending_payment");
    }
    return regs.filter((r) => r.status === regFilter);
  }, [selectedTournament, regFilter]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[260px]">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs sm:text-sm text-zinc-400">
            Åpne turneringer der lag melder seg på selv. Bekreftede lag synkroniseres automatisk til kalenderen og Session Planner.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchTournaments}
            className="apple-press p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 cursor-pointer"
            title="Oppdater"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="apple-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ny turnering</span>
          </button>
        </div>
      </div>

      {tournaments.length === 0 ? (
        <div className="apple-surface rounded-2xl p-8 text-center space-y-3">
          <Trophy className="w-8 h-8 text-zinc-500 mx-auto" />
          <h3 className="text-base font-semibold text-white">Ingen turneringer opprettet ennå</h3>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto">
            Opprett for eksempel «2. juledag VR-turnering», velg min–maks spillere per lag (f.eks. 3–4), og del påmeldingslenken direkte med kundene.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="apple-press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Opprett første turnering</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-5 items-start">
          {/* Tournament Selector List */}
          <div className="space-y-2">
            {tournaments.map((t) => {
              const isSelected = t.id === selectedTournament?.id;
              const statusMeta = TOURNAMENT_STATUS_META[t.status] || TOURNAMENT_STATUS_META.draft;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    setEditingRegId(null);
                    setConfirmState(null);
                  }}
                  className={`w-full text-left rounded-2xl p-3.5 border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-white/[0.1] border-white/25"
                      : "apple-surface border-white/[0.06] hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-sm text-white leading-snug">
                      {t.title}
                    </span>
                    <span
                      className={`shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-md border ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 tabular-nums">
                    <span>
                      {formatDateNo(t.date)} · kl. {t.time}
                    </span>
                    <span>·</span>
                    <span>
                      {t.stats.confirmedTeams}/{t.maxTeams} lag
                    </span>
                    <span>·</span>
                    <span>{t.stats.confirmedPlayers} pers</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Tournament Detail Workspace */}
          {selectedTournament && (
            <div className="space-y-5 min-w-0">
              {/* Tournament Header Card */}
              <div className="apple-surface rounded-2xl p-4 sm:p-5 space-y-4">
                {selectedTournament.bannerImage ? (
                  <div className="rounded-xl overflow-hidden border border-white/[0.08] bg-zinc-950 aspect-[21/9] max-h-[200px] w-full">
                    <img
                      src={selectedTournament.bannerImage}
                      alt={selectedTournament.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : selectedTournament.status === "draft" ? (
                  <div className="rounded-xl border border-dashed border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-200">
                    <span className="inline-flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 shrink-0 text-amber-300" />
                      <span>Mangler bannerbilde – må lastes opp før turneringen kan åpnes.</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedTournament)}
                      className="apple-press shrink-0 px-2.5 py-1 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-white font-medium cursor-pointer"
                    >
                      Last opp
                    </button>
                  </div>
                ) : null}

                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="apple-display text-lg sm:text-xl font-semibold text-white">
                        {selectedTournament.title}
                      </h3>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                          (
                            TOURNAMENT_STATUS_META[selectedTournament.status] ||
                            TOURNAMENT_STATUS_META.draft
                          ).badgeClass
                        }`}
                      >
                        {
                          (
                            TOURNAMENT_STATUS_META[selectedTournament.status] ||
                            TOURNAMENT_STATUS_META.draft
                          ).label
                        }
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 tabular-nums">
                      {formatDateNo(selectedTournament.date)} · kl.{" "}
                      {formatBookingTimeRange(
                        selectedTournament.time,
                        selectedTournament.duration
                      )}{" "}
                      ·{" "}
                      {formatPlayersPerTeamRange(
                        selectedTournament.minPlayersPerTeam,
                        selectedTournament.maxPlayersPerTeam
                      )}{" "}
                      spillere/lag ·{" "}
                      {selectedTournament.priceAmount.toLocaleString("nb-NO")} kr{" "}
                      {selectedTournament.pricingMode === "per_team" ? "per lag" : "per spiller"}
                    </p>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {selectedTournament.bookingId && (
                      <button
                        type="button"
                        onClick={() => onOpenSessionPlanner(selectedTournament.bookingId!)}
                        className="apple-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        <span>Åpne i Session Planner</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => copyRegistrationLink(selectedTournament)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-medium cursor-pointer"
                    >
                      {copiedSlugId === selectedTournament.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Kopiert</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Kopier lenke</span>
                        </>
                      )}
                    </button>

                    <a
                      href={`/turnering/${selectedTournament.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="apple-press inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-xs font-medium"
                      title={
                        selectedTournament.status === "draft"
                          ? "Forhåndsvis utkast (kun synlig for innloggede ansatte)"
                          : "Åpne offentlig påmeldingsside"
                      }
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {selectedTournament.status === "draft" && <span>Forhåndsvis</span>}
                    </a>

                    <button
                      type="button"
                      onClick={() => openEditModal(selectedTournament)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Rediger</span>
                    </button>
                  </div>
                </div>

                {/* Status Shortcuts & Delete */}
                <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedTournament.status !== "open" && (
                      <button
                        type="button"
                        onClick={() => handleQuickStatusChange(selectedTournament, "open")}
                        className="apple-press px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-[11px] font-medium cursor-pointer"
                      >
                        Åpne påmelding
                      </button>
                    )}
                    {selectedTournament.status === "open" && (
                      <button
                        type="button"
                        onClick={() => handleQuickStatusChange(selectedTournament, "closed")}
                        className="apple-press px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-[11px] font-medium cursor-pointer"
                      >
                        Steng påmelding
                      </button>
                    )}
                    {selectedTournament.booking?.sessionPlan && (
                      <span className="text-[11px] text-zinc-400 px-2">
                        Øktplan v{selectedTournament.booking.sessionPlan.version} ({selectedTournament.booking.sessionPlan.status === "ready" ? "klar" : "utkast"})
                      </span>
                    )}
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState((prev) =>
                          prev?.kind === "delete_tournament" &&
                          prev.targetId === selectedTournament.id
                            ? null
                            : {
                                kind: "delete_tournament",
                                targetId: selectedTournament.id,
                              }
                        )
                      }
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-300 text-xs font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Slett turnering</span>
                    </button>
                  )}
                </div>

                {isAdmin &&
                  confirmState?.kind === "delete_tournament" &&
                  confirmState.targetId === selectedTournament.id && (
                    <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 text-xs text-red-200">
                        <p>
                          Slette «<strong className="text-white">{selectedTournament.title}</strong>» permanent? Dette fjerner også den koblede kalendersperringen.
                        </p>
                        {selectedTournament.registrations.length > 0 && (
                          <p className="text-[11px] text-red-200/80">
                            Ubetalte påmeldinger slettes også. Turneringer med bokførte Vipps-kvitteringer kan ikke slettes.
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmState(null)}
                          className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs cursor-pointer"
                        >
                          Avbryt
                        </button>
                        <button
                          type="button"
                          disabled={deletingTournamentId === selectedTournament.id}
                          onClick={() => handleDeleteTournament(selectedTournament)}
                          className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                        >
                          {deletingTournamentId === selectedTournament.id && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>Bekreft slett</span>
                        </button>
                      </div>
                    </div>
                  )}

                {/* KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-zinc-400">Bekreftede lag</div>
                    <div className="text-base font-semibold text-white tabular-nums mt-0.5">
                      {selectedTournament.stats.confirmedTeams} / {selectedTournament.maxTeams}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-zinc-400">Spillere totalt</div>
                    <div className="text-base font-semibold text-white tabular-nums mt-0.5">
                      {selectedTournament.stats.confirmedPlayers}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-zinc-400">Venteliste</div>
                    <div className="text-base font-semibold text-white tabular-nums mt-0.5">
                      {selectedTournament.stats.waitlistTeams}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-zinc-400">Betalt / Forventet</div>
                    <div className="text-sm sm:text-base font-semibold text-white tabular-nums mt-0.5 truncate">
                      {selectedTournament.stats.totalPaidAmount.toLocaleString("nb-NO")} /{" "}
                      {selectedTournament.stats.totalExpectedRevenue.toLocaleString("nb-NO")} kr
                    </div>
                  </div>
                </div>

                {(() => {
                  const ageSummary = summarizeTournamentAges(
                    selectedTournament.registrations || [],
                    selectedTournament.date
                  );
                  if (ageSummary.count === 0) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2 text-xs">
                      <span className="text-zinc-400">Alder (bekreftede):</span>
                      <span className="font-semibold text-white tabular-nums">
                        {ageSummary.minAge === ageSummary.maxAge
                          ? `${ageSummary.minAge} år`
                          : `${ageSummary.minAge}–${ageSummary.maxAge} år`}
                      </span>
                      {ageSummary.under18Count > 0 ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/25 font-medium tabular-nums">
                          {ageSummary.under18Count} under 18 år
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 font-medium">
                          Alle registrerte 18+
                        </span>
                      )}
                      <span className="text-zinc-500 tabular-nums">
                        ({ageSummary.count} av {selectedTournament.stats.confirmedPlayers} registrert)
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* Filter Pills for Registrations */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/[0.05]">
                  {[
                    {
                      id: "confirmed" as const,
                      label: `Bekreftede (${selectedTournament.stats.confirmedTeams + selectedTournament.stats.activePendingTeams})`,
                    },
                    {
                      id: "waitlist" as const,
                      label: `Venteliste (${selectedTournament.stats.waitlistTeams})`,
                    },
                    {
                      id: "cancelled" as const,
                      label: `Avmeldte (${selectedTournament.registrations.filter((r) => r.status === "cancelled").length})`,
                    },
                    {
                      id: "all" as const,
                      label: `Alle (${selectedTournament.registrations.length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRegFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        regFilter === tab.id
                          ? "bg-white text-black font-semibold"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Registered Teams List */}
              {filteredRegistrations.length === 0 ? (
                <div className="apple-surface rounded-2xl p-6 text-center text-xs sm:text-sm text-zinc-400">
                  Ingen påmeldinger i denne visningen ennå.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredRegistrations.map((reg) => {
                    const regStatusMeta = REG_STATUS_META[reg.status] || REG_STATUS_META.confirmed;
                    const isEditing = editingRegId === reg.id && regDraft;
                    const isBusy = savingRegId === reg.id;
                    const filledNames = (reg.playerNames || []).filter((n) => n.trim().length > 0);

                    return (
                      <div
                        key={reg.id}
                        className="apple-surface rounded-2xl p-4 space-y-3 border border-white/[0.06]"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-semibold text-white">
                                {reg.teamName}
                              </span>
                              <span
                                className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${regStatusMeta.badgeClass}`}
                              >
                                {regStatusMeta.label}
                              </span>
                              <span className="text-xs text-zinc-400 tabular-nums">
                                {reg.players} spillere
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                              <span className="text-zinc-200">{reg.captainName}</span>
                              <button
                                type="button"
                                onClick={() => copyPlain("E-post", reg.captainEmail)}
                                className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                              >
                                <Mail className="w-3 h-3" />
                                <span>{reg.captainEmail}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => copyPlain("Telefon", reg.captainPhone)}
                                className="inline-flex items-center gap-1 hover:text-white tabular-nums cursor-pointer"
                              >
                                <Phone className="w-3 h-3" />
                                <span>{reg.captainPhone}</span>
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-col sm:items-end gap-1 shrink-0">
                            <div className="text-sm font-semibold text-white tabular-nums">
                              {reg.totalPrice.toLocaleString("nb-NO")} kr
                            </div>
                            <span
                              className={`text-[11px] font-medium ${
                                reg.isPaid
                                  ? "text-emerald-300"
                                  : reg.paymentType === "vipps"
                                    ? "text-amber-300"
                                    : "text-zinc-400"
                              }`}
                            >
                              {reg.isPaid
                                ? reg.paymentType === "vipps"
                                  ? `Betalt (Vipps · ${reg.amountPaid} kr)`
                                  : "Betalt i terminal"
                                : reg.paymentType === "vipps"
                                  ? "Venter på Vipps"
                                  : "Betales ved oppmøte"}
                            </span>
                          </div>
                        </div>

                        {/* Player Names & Note */}
                        {!isEditing && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {Array.from({ length: reg.players }, (_, idx) => {
                                const name = reg.playerNames?.[idx]?.trim();
                                const birthYear = reg.playerBirthYears?.[idx]?.trim();
                                const age = calculateAgeFromBirthYear(
                                  birthYear,
                                  selectedTournament.date
                                );
                                return (
                                  <span
                                    key={idx}
                                    title={birthYear ? `Født ${birthYear}` : undefined}
                                    className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 ${
                                      name
                                        ? "bg-white/[0.07] text-zinc-100"
                                        : "bg-white/[0.03] text-zinc-500 italic"
                                    }`}
                                  >
                                    <span>{name || `Spiller ${idx + 1} (ikke utfylt)`}</span>
                                    {age !== null && (
                                      <span
                                        className={`tabular-nums not-italic ${
                                          age < 18
                                            ? "text-amber-300 font-medium"
                                            : "text-zinc-400"
                                        }`}
                                      >
                                        · {age} år
                                      </span>
                                    )}
                                  </span>
                                );
                              })}
                              {filledNames.length === 0 && (
                                <span className="text-[11px] text-zinc-500 self-center">
                                  Kaptein kan legge inn navn via egen lenke
                                </span>
                              )}
                            </div>
                            {reg.note && (
                              <p className="text-xs text-zinc-300 bg-white/[0.03] rounded-xl px-3 py-2">
                                Notat: {reg.note}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Inline Registration Editor */}
                        {isEditing && regDraft && (
                          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] text-zinc-400 mb-1">
                                  Lagnavn
                                </label>
                                <input
                                  type="text"
                                  value={regDraft.teamName}
                                  onChange={(e) =>
                                    setRegDraft({ ...regDraft, teamName: e.target.value })
                                  }
                                  className="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">
                                  Spillere
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={12}
                                  value={regDraft.players}
                                  onChange={(e) => {
                                    const nextCnt = Math.max(
                                      1,
                                      Math.min(12, Math.round(Number(e.target.value) || 1))
                                    );
                                    setRegDraft({
                                      ...regDraft,
                                      players: nextCnt,
                                      playerNames: Array.from(
                                        { length: nextCnt },
                                        (_, i) => regDraft.playerNames[i] || ""
                                      ),
                                      playerBirthYears: Array.from(
                                        { length: nextCnt },
                                        (_, i) => regDraft.playerBirthYears[i] || ""
                                      ),
                                    });
                                  }}
                                  className="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-2">
                              {regDraft.playerNames.map((pname, idx) => (
                                <div key={idx} className="flex gap-2">
                                  <input
                                    type="text"
                                    value={pname}
                                    placeholder={`Spiller ${idx + 1}`}
                                    onChange={(e) => {
                                      const copy = [...regDraft.playerNames];
                                      copy[idx] = e.target.value;
                                      setRegDraft({ ...regDraft, playerNames: copy });
                                    }}
                                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500"
                                  />
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]{4}"
                                    maxLength={4}
                                    value={regDraft.playerBirthYears[idx] || ""}
                                    placeholder="Fødselsår"
                                    aria-label={`Fødselsår spiller ${idx + 1}`}
                                    onChange={(e) => {
                                      const digits = e.target.value
                                        .replace(/\D/g, "")
                                        .slice(0, 4);
                                      const copy = [...regDraft.playerBirthYears];
                                      copy[idx] = digits;
                                      setRegDraft({ ...regDraft, playerBirthYears: copy });
                                    }}
                                    className="w-28 shrink-0 px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 tabular-nums"
                                  />
                                </div>
                              ))}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                value={regDraft.captainName}
                                placeholder="Kaptein"
                                onChange={(e) =>
                                  setRegDraft({ ...regDraft, captainName: e.target.value })
                                }
                                className="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                              />
                              <input
                                type="email"
                                value={regDraft.captainEmail}
                                placeholder="E-post"
                                onChange={(e) =>
                                  setRegDraft({ ...regDraft, captainEmail: e.target.value })
                                }
                                className="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                              />
                              <input
                                type="text"
                                value={regDraft.captainPhone}
                                placeholder="Telefon"
                                onChange={(e) =>
                                  setRegDraft({ ...regDraft, captainPhone: e.target.value })
                                }
                                className="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-2">
                                <label className="text-xs text-zinc-400">Pris (kr):</label>
                                <input
                                  type="number"
                                  min={0}
                                  value={regDraft.totalPrice}
                                  onChange={(e) =>
                                    setRegDraft({
                                      ...regDraft,
                                      totalPrice: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="w-28 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums"
                                />
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRegId(null);
                                    setRegDraft(null);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-white/[0.07] text-xs text-zinc-300 cursor-pointer"
                                >
                                  Avbryt
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => saveRegDraft(selectedTournament.id, reg.id)}
                                  className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                  Lagre lag
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Inline Confirm Panels for Team Actions */}
                        {confirmState?.targetId === reg.id &&
                          confirmState.kind === "terminal" && (
                            <div className="rounded-xl bg-white/[0.05] border border-white/12 p-3 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-zinc-200">
                                Bekreft at <strong className="text-white">{reg.teamName}</strong> har betalt{" "}
                                <strong className="text-white">{reg.totalPrice} kr</strong> i kortterminal?
                              </span>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmState(null)}
                                  className="px-2.5 py-1 rounded-lg bg-white/[0.08] text-xs text-zinc-300 cursor-pointer"
                                >
                                  Avbryt
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    patchRegistration(
                                      selectedTournament.id,
                                      reg.id,
                                      { markTerminalPaid: true },
                                      "Registrert betalt i terminal"
                                    )
                                  }
                                  className="px-3 py-1 rounded-lg bg-white text-black text-xs font-semibold cursor-pointer"
                                >
                                  Bekreft betalt
                                </button>
                              </div>
                            </div>
                          )}

                        {confirmState?.targetId === reg.id &&
                          confirmState.kind === "promote_override" && (
                            <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-amber-200">
                                Turneringen har allerede maks antall lag ({selectedTournament.maxTeams}). Rykke opp{" "}
                                <strong className="text-white">{reg.teamName}</strong> likevel?
                              </span>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmState(null)}
                                  className="px-2.5 py-1 rounded-lg bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
                                >
                                  Avbryt
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    patchRegistration(
                                      selectedTournament.id,
                                      reg.id,
                                      { status: "confirmed", allowExceedMax: true },
                                      `${reg.teamName} er flyttet til bekreftet plass!`
                                    )
                                  }
                                  className="px-3 py-1 rounded-lg bg-amber-400 text-black text-xs font-semibold cursor-pointer"
                                >
                                  Bekreft ekstra lag
                                </button>
                              </div>
                            </div>
                          )}

                        {confirmState?.targetId === reg.id &&
                          confirmState.kind === "cancel_reg" && (
                            <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-red-200">
                                Melde av <strong className="text-white">{reg.teamName}</strong> og sende avmeldingsbekreftelse til kaptein?
                              </span>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmState(null)}
                                  className="px-2.5 py-1 rounded-lg bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
                                >
                                  Avbryt
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    patchRegistration(
                                      selectedTournament.id,
                                      reg.id,
                                      { status: "cancelled" },
                                      `${reg.teamName} er avmeldt`
                                    )
                                  }
                                  className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Bekreft avmelding
                                </button>
                              </div>
                            </div>
                          )}

                        {confirmState?.targetId === reg.id &&
                          confirmState.kind === "refund" && (
                            <div className="rounded-xl bg-white/[0.05] border border-white/12 p-3 space-y-2.5">
                              <div className="text-xs text-zinc-200">
                                Refunder Vipps-betaling for <strong className="text-white">{reg.teamName}</strong> (NOK):
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="number"
                                  min={1}
                                  max={reg.amountPaid}
                                  value={confirmState.refundAmount ?? String(reg.amountPaid)}
                                  onChange={(e) =>
                                    setConfirmState({
                                      ...confirmState,
                                      refundAmount: e.target.value,
                                    })
                                  }
                                  className="w-36 px-3 py-1.5 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => setConfirmState(null)}
                                  className="px-3 py-1.5 rounded-lg bg-white/[0.08] text-xs text-zinc-300 cursor-pointer"
                                >
                                  Avbryt
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleVippsRefund(
                                      selectedTournament.id,
                                      reg.id,
                                      confirmState.refundAmount ?? String(reg.amountPaid)
                                    )
                                  }
                                  className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Bekreft refusjon
                                </button>
                              </div>
                            </div>
                          )}

                        {/* Team Action Row */}
                        {!isEditing && reg.status !== "cancelled" && (
                          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditingReg(reg)}
                              className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3 text-zinc-400" />
                              <span>Rediger lag</span>
                            </button>

                            {reg.status === "waitlist" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  patchRegistration(
                                    selectedTournament.id,
                                    reg.id,
                                    { status: "confirmed" },
                                    `${reg.teamName} er flyttet til bekreftet plass!`
                                  )
                                }
                                className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                                <span>Rykk opp til bekreftet</span>
                              </button>
                            )}

                            {reg.status === "confirmed" && !reg.isPaid && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({ kind: "terminal", targetId: reg.id })
                                }
                                className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Betalt i terminal</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                patchRegistration(
                                  selectedTournament.id,
                                  reg.id,
                                  { resendConfirmation: true },
                                  `Bekreftelse sendt på nytt til ${reg.captainEmail}`
                                )
                              }
                              className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                            >
                              <Mail className="w-3 h-3 text-zinc-400" />
                              <span>Send bekreftelse</span>
                            </button>

                            {isAdmin &&
                              reg.paymentType === "vipps" &&
                              reg.isPaid &&
                              reg.amountPaid > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmState({
                                      kind: "refund",
                                      targetId: reg.id,
                                      refundAmount: String(reg.amountPaid),
                                    })
                                  }
                                  className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                                >
                                  <span>Refunder via Vipps</span>
                                </button>
                              )}

                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({ kind: "cancel_reg", targetId: reg.id })
                              }
                              className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-red-500/15 text-zinc-300 hover:text-red-200 text-xs font-medium ml-auto cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Avmeld</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Tournament Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-[#141417] border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
            <div className="apple-chrome px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <h2 className="apple-display text-lg font-semibold text-white">
                {editingTournament ? "Rediger turnering" : "Ny turnering"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setModalConfirmDelete(false);
                }}
                className="apple-press p-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveTournamentForm(false);
              }}
              className="flex-1 overflow-y-auto px-5 py-5 space-y-4 text-sm"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Tittel *</label>
                  <input
                    type="text"
                    required
                    value={formState.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormState((prev) => ({
                        ...prev,
                        title: val,
                        slug: !slugTouched ? slugifyTournamentTitle(val) : prev.slug,
                      }));
                    }}
                    placeholder="F.eks. 2. juledag VR-turnering"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">URL-slug *</label>
                  <input
                    type="text"
                    required
                    value={formState.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setFormState({ ...formState, slug: e.target.value.toLowerCase() });
                    }}
                    placeholder="2-juledag-2026"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white font-mono"
                  />
                </div>
              </div>

              {/* Bannerbilde */}
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-zinc-400" />
                    <span>
                      Bannerbilde {formState.status === "open" ? "*" : "(påkrevd ved publisering)"}
                    </span>
                  </label>
                  {formState.bannerImage && (
                    <button
                      type="button"
                      onClick={() => setFormState({ ...formState, bannerImage: "" })}
                      className="text-[11px] text-zinc-400 hover:text-red-300 cursor-pointer"
                    >
                      Fjern bilde
                    </button>
                  )}
                </div>

                {formState.bannerImage ? (
                  <div className="space-y-2.5">
                    <div className="relative rounded-xl overflow-hidden border border-white/[0.1] bg-zinc-950 aspect-[16/9] max-h-[220px] w-full">
                      <img
                        src={formState.bannerImage}
                        alt="Forhåndsvisning av bannerbilde"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <label className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer">
                      {uploadingBanner ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      <span>{uploadingBanner ? "Laster opp..." : "Bytt bilde"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingBanner}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleBannerUpload(file);
                          }
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 hover:border-white/30 bg-black/40 px-4 py-6 text-center cursor-pointer transition-colors">
                    {uploadingBanner ? (
                      <Loader2 className="w-6 h-6 animate-spin text-zinc-300" />
                    ) : (
                      <Upload className="w-6 h-6 text-zinc-400" />
                    )}
                    <div className="text-xs font-medium text-zinc-200">
                      {uploadingBanner ? "Laster opp bannerbilde..." : "Klikk for å laste opp bannerbilde"}
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingBanner}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleBannerUpload(file);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}

                <p className="text-[11px] text-zinc-500">
                  Anbefalt format: 16:9 / Facebook-arrangement (f.eks. 1920×1005 px). Brukes også som forhåndsvisning ved deling på Facebook.
                </p>

                <input
                  type="text"
                  value={formState.bannerImage}
                  onChange={(e) => setFormState({ ...formState, bannerImage: e.target.value })}
                  placeholder="Eller lim inn direkte bilde-URL (https://...)"
                  className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Undertittel</label>
                  <input
                    type="text"
                    value={formState.subtitle}
                    onChange={(e) => setFormState({ ...formState, subtitle: e.target.value })}
                    placeholder="F.eks. 3–4 spillere per lag · Åpen påmelding"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Aldersgrense</label>
                  <input
                    type="text"
                    value={formState.ageLimit}
                    onChange={(e) => setFormState({ ...formState, ageLimit: e.target.value })}
                    placeholder="F.eks. 12+"
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Beskrivelse *</label>
                <textarea
                  rows={3}
                  required
                  value={formState.description}
                  onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white resize-y"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Praktisk informasjon / Premier / Servering</label>
                <textarea
                  rows={2}
                  value={formState.practicalInfo}
                  onChange={(e) => setFormState({ ...formState, practicalInfo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Dato *</label>
                  <div className="flex items-center gap-2 h-10 px-3 rounded-xl bg-black/60 border border-white/10">
                    <Calendar className="w-4 h-4 text-zinc-400 shrink-0" />
                    <input
                      type="date"
                      required
                      value={formState.date}
                      onChange={(e) => {
                        setFormState({ ...formState, date: e.target.value });
                        setOverlapConflicts([]);
                      }}
                      className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-white outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Starttid *</label>
                  <div className="flex items-center gap-2 h-10 px-3 rounded-xl bg-black/60 border border-white/10">
                    <Clock className="w-4 h-4 text-zinc-400 shrink-0" />
                    <input
                      type="time"
                      required
                      value={formState.time}
                      onChange={(e) => {
                        setFormState({ ...formState, time: e.target.value });
                        setOverlapConflicts([]);
                      }}
                      className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-white outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Varighet (minutter)</label>
                <DurationPicker
                  value={formState.duration}
                  onChange={(nextMins) => {
                    setFormState({ ...formState, duration: nextMins });
                    setOverlapConflicts([]);
                  }}
                  startTime={formState.time}
                  disabled={savingForm}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Min spillere/lag</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formState.minPlayersPerTeam}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        minPlayersPerTeam: Number(e.target.value) || 1,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Maks spillere/lag</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={formState.maxPlayersPerTeam}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        maxPlayersPerTeam: Number(e.target.value) || 4,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Maks antall lag</label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={formState.maxTeams}
                    onChange={(e) =>
                      setFormState({ ...formState, maxTeams: Number(e.target.value) || 8 })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Prismodell</label>
                  <select
                    value={formState.pricingMode}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        pricingMode: e.target.value === "per_team" ? "per_team" : "per_player",
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                  >
                    <option value="per_player">Per spiller</option>
                    <option value="per_team">Fast lagpris</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Beløp (NOK)</label>
                  <input
                    type="number"
                    min={0}
                    value={formState.priceAmount}
                    onChange={(e) =>
                      setFormState({ ...formState, priceAmount: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Status</label>
                  <select
                    value={formState.status}
                    onChange={(e) => setFormState({ ...formState, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white"
                  >
                    <option value="draft">Utkast (skjult)</option>
                    <option value="open">Åpen for påmelding</option>
                    <option value="closed">Påmelding stengt</option>
                    <option value="completed">Fullført</option>
                    <option value="cancelled">Avlyst</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {[
                  { key: "allowVipps" as const, label: "Tillat betaling med Vipps på nett" },
                  { key: "allowTerminal" as const, label: "Tillat betaling ved oppmøte i arenaen" },
                  { key: "showPublicTeams" as const, label: "Vis påmeldte lagnavn offentlig" },
                  { key: "allowWaitlist" as const, label: "Aktiver venteliste når fullt" },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07] text-xs text-zinc-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={formState[opt.key]}
                      onChange={(e) =>
                        setFormState({ ...formState, [opt.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-white rounded cursor-pointer"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {overlapConflicts.length > 0 && (
                <div className="rounded-2xl bg-amber-500/12 border border-amber-500/30 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">Tidspunktet overlapper med eksisterende booking/sperring:</p>
                      <ul className="space-y-0.5 text-[11px] text-amber-100/90 tabular-nums">
                        {overlapConflicts.map((c) => (
                          <li key={c.id}>
                            {c.time}–{c.endTime} · {c.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setOverlapConflicts([])}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
                    >
                      Avbryt
                    </button>
                    <button
                      type="button"
                      disabled={savingForm}
                      onClick={() => saveTournamentForm(true)}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-semibold cursor-pointer"
                    >
                      Lagre likevel
                    </button>
                  </div>
                </div>
              )}

              {editingTournament && isAdmin && modalConfirmDelete && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs text-red-200">
                    <p>
                      Slette «<strong className="text-white">{editingTournament.title}</strong>» permanent? Dette fjerner også den koblede kalendersperringen.
                    </p>
                    {editingTournament.registrations.length > 0 && (
                      <p className="text-[11px] text-red-200/80">
                        Ubetalte påmeldinger slettes også. Turneringer med bokførte Vipps-kvitteringer kan ikke slettes.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setModalConfirmDelete(false)}
                      className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs cursor-pointer"
                    >
                      Avbryt
                    </button>
                    <button
                      type="button"
                      disabled={deletingTournamentId === editingTournament.id}
                      onClick={() => handleDeleteTournament(editingTournament)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                    >
                      {deletingTournamentId === editingTournament.id && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Bekreft slett</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <div>
                  {editingTournament && isAdmin && (
                    <button
                      type="button"
                      disabled={deletingTournamentId === editingTournament.id}
                      onClick={() => setModalConfirmDelete((prev) => !prev)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-300 text-xs font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Slett turnering</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      setModalConfirmDelete(false);
                    }}
                    className="apple-press px-4 py-2 rounded-xl bg-white/[0.07] text-xs text-zinc-300 cursor-pointer"
                  >
                    Avbryt
                  </button>
                  <button
                    type="submit"
                    disabled={savingForm || deletingTournamentId === editingTournament?.id}
                    className="apple-press px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingForm && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {editingTournament ? "Lagre endringer" : "Opprett turnering"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
