"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion, PanInfo } from "motion/react";
import {
  X,
  Pencil,
  Mail,
  Phone,
  Copy,
  Check,
  Star,
  Gift,
  Trash2,
  XCircle,
  Loader2,
  Plus,
  Minus,
  CheckCircle2,
  FileText,
  RectangleGoggles,
  Users,
  Shuffle,
  Scale,
  Trophy,
  AlertTriangle,
  MoreHorizontal,
  ChevronDown,
  SlidersHorizontal,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { getBookingPaymentBreakdown, getPaymentDisplayFlags } from "@/lib/booking-utils";
import type { DurationConflict } from "@/lib/booking-duration";
import { FORMAT_LABELS, type TournamentFormat } from "@/lib/session-planner";
import DurationPicker from "./DurationPicker";
import {
  ALL_HEADSETS,
  MAX_SQUAD_COUNT,
  MIN_SQUAD_COUNT,
  PlayerTeamsConfig,
  buildTacticalArenaAssignments,
  changeSquadCount,
  clampSquadCount,
  createDefaultManualArrangementTeams,
  createDefaultPlayerTeams,
  getDefaultSquadName,
  isManualArrangementAwaitingPrep,
  isManualArrangementExperience,
  isSquadModuleEnabled,
  normalizeDisabledHeadsets,
  normalizePlayerTeams,
  randomizePlayerTeams,
  rebalancePlayerTeams,
  togglePlayerHeadsetOverride,
} from "@/lib/tactical-arena";

interface BookingInspectorSheetProps {
  booking: any | null;
  experienceName: string;
  weekday: string;
  formattedDate: string;
  timeRange: string;
  isEligibleForReview: boolean;
  resendingEmail: boolean;
  copiedAll: boolean;
  copiedNameKey: string | null;
  disabledHeadsets?: string[];
  onToggleHeadset?: (headsetId: string) => void;
  onUpdatePlayerTeams?: (
    bookingId: string,
    nextPlayerTeams: PlayerTeamsConfig | null,
    options?: { sendRosterReadyEmail?: boolean; silent?: boolean }
  ) => Promise<boolean>;
  onOpenSessionPlanner?: (booking: any) => void;
  onClose: () => void;
  onEditFull: (booking: any) => void;
  onCopyAllNames: (bookingId: string, names: string[], booking?: any) => void;
  onCopySingleName: (key: string, name: string) => void;
  onCopyText: (label: string, text: string) => void;
  onResendConfirmation: (booking: any) => void;
  onOpenReviewModal: (booking: any) => void;
  onUpdateDuration: (
    id: string,
    nextDuration: number,
    options?: { allowOverlap?: boolean }
  ) => Promise<{ ok: boolean; conflicts?: DurationConflict[]; error?: string }>;
  onUpdateStatus: (id: string, newStatus: string) => Promise<void>;
  onSaveNote: (id: string, note: string) => Promise<boolean>;
  onMarkTerminalPaid: (id: string) => Promise<void>;
  onOpenRedeemGiftCard: (booking: any) => void;
  onOpenFikenInvoiceDraft: (booking: any) => void;
  onVippsAction: (bookingId: string, action: "capture" | "cancel" | "refund", amount?: number) => Promise<void>;
  onDeleteBooking: (id: string) => Promise<void>;
}

const STATUS_OPTIONS = [
  { value: "pending", label: "Venter", dotClass: "bg-amber-400", pillClass: "bg-amber-500/15 text-amber-200 border-amber-500/25" },
  { value: "confirmed", label: "Bekreftet", dotClass: "bg-emerald-400", pillClass: "bg-emerald-500/15 text-emerald-200 border-emerald-500/25" },
  { value: "cancelled", label: "Avbestilt", dotClass: "bg-red-400", pillClass: "bg-red-500/15 text-red-200 border-red-500/25" },
] as const;

export default function BookingInspectorSheet(props: BookingInspectorSheetProps) {
  return (
    <AnimatePresence>
      {props.booking && (
        <BookingInspectorContent
          key={props.booking.id}
          {...props}
          booking={props.booking}
        />
      )}
    </AnimatePresence>
  );
}

function BookingInspectorContent({
  booking,
  experienceName,
  weekday,
  formattedDate,
  timeRange,
  isEligibleForReview,
  resendingEmail,
  copiedAll,
  copiedNameKey,
  disabledHeadsets = [],
  onToggleHeadset,
  onUpdatePlayerTeams,
  onOpenSessionPlanner,
  onClose,
  onEditFull,
  onCopyAllNames,
  onCopySingleName,
  onCopyText,
  onResendConfirmation,
  onOpenReviewModal,
  onUpdateDuration,
  onUpdateStatus,
  onSaveNote,
  onMarkTerminalPaid,
  onOpenRedeemGiftCard,
  onOpenFikenInvoiceDraft,
  onVippsAction,
  onDeleteBooking,
}: Omit<BookingInspectorSheetProps, "booking"> & { booking: any }) {
  const shouldReduceMotion = useReducedMotion();
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const breakdown = getBookingPaymentBreakdown(booking);
  const [confirmAction, setConfirmAction] = useState<null | "terminal" | "resend" | "cancel" | "delete" | "refund">(null);
  const [refundAmountInput, setRefundAmountInput] = useState(() => String(breakdown.vippsPaid || booking.totalPrice || 0));
  const [noteDraft, setNoteDraft] = useState(() => booking.internalNotes || "");
  const [savingNote, setSavingNote] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [prepBusy, setPrepBusy] = useState(false);

  // Progressive disclosure & header menus
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [durationMenuOpen, setDurationMenuOpen] = useState(false);
  const [durationDraft, setDurationDraft] = useState(() => booking.duration || 90);
  const [durationConflicts, setDurationConflicts] = useState<DurationConflict[]>([]);
  const [savingDuration, setSavingDuration] = useState(false);
  const [showHeadsetControls, setShowHeadsetControls] = useState(false);
  const [showRosterTools, setShowRosterTools] = useState(false);
  const [showSquadSetup, setShowSquadSetup] = useState(false);

  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);
  const durationMenuRef = useRef<HTMLDivElement | null>(null);

  const syncedSquadCount =
    normalizePlayerTeams(booking.playerTeams, booking.players || 1)?.squadCount ?? 2;
  const [prepSquadDraft, setPrepSquadDraft] = useState<{ base: number; value: number } | null>(
    null
  );
  const prepSquadCount =
    prepSquadDraft && prepSquadDraft.base === syncedSquadCount
      ? prepSquadDraft.value
      : syncedSquadCount;
  const setPrepSquadCount = (updater: number | ((prev: number) => number)) => {
    setPrepSquadDraft((prevDraft) => {
      const current =
        prevDraft && prevDraft.base === syncedSquadCount ? prevDraft.value : syncedSquadCount;
      const nextVal = typeof updater === "function" ? updater(current) : updater;
      return { base: syncedSquadCount, value: nextVal };
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (moreMenuOpen || statusMenuOpen || durationMenuOpen || confirmAction !== null) {
        e.stopPropagation();
        setMoreMenuOpen(false);
        setStatusMenuOpen(false);
        setDurationMenuOpen(false);
        setDurationConflicts([]);
        setConfirmAction(null);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, moreMenuOpen, statusMenuOpen, durationMenuOpen, confirmAction]);

  useEffect(() => {
    if (!moreMenuOpen && !statusMenuOpen && !durationMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (moreMenuOpen && moreMenuRef.current && target && !moreMenuRef.current.contains(target)) {
        setMoreMenuOpen(false);
      }
      if (statusMenuOpen && statusMenuRef.current && target && !statusMenuRef.current.contains(target)) {
        setStatusMenuOpen(false);
      }
      if (durationMenuOpen && durationMenuRef.current && target && !durationMenuRef.current.contains(target)) {
        setDurationMenuOpen(false);
        setDurationConflicts([]);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [moreMenuOpen, statusMenuOpen, durationMenuOpen]);

  const openDurationPopover = () => {
    setMoreMenuOpen(false);
    setStatusMenuOpen(false);
    setDurationDraft(booking.duration || 90);
    setDurationConflicts([]);
    setDurationMenuOpen(true);
  };

  const handleSaveDuration = async (allowOverlap = false) => {
    setSavingDuration(true);
    const res = await onUpdateDuration(booking.id, durationDraft, { allowOverlap });
    setSavingDuration(false);
    if (res.ok) {
      setDurationConflicts([]);
      setDurationMenuOpen(false);
    } else if (res.conflicts && res.conflicts.length > 0) {
      setDurationConflicts(res.conflicts);
    }
  };

  const handleMobileDragEnd = (_: any, info: PanInfo) => {
    if (info.velocity.y > 420 || info.offset.y > 110) {
      onClose();
    }
  };

  const {
    totalPrice,
    netRevenue,
    paidGiftCardUsed,
    goodwillGiftCardUsed,
    giftCardUsed,
    vippsPaid,
    terminalPaid,
    remaining,
    status,
    isTerminal,
    isPending,
    isRefunded,
  } = breakdown;

  const {
    isAuthorizedUncaptured,
    isCancelledUnpaid,
    isFree,
    isFullySettled,
  } = getPaymentDisplayFlags(breakdown, booking.createdAt);

  const isSystem = booking.bookingType === "system" || booking.email?.includes("system@sperret");
  const validNames: string[] = (booking.playerNames || []).filter((n: string) => n && n.trim() !== "");
  const expContext = booking.experience || { id: booking.experienceId, name: experienceName };
  const isManualArrangement = isManualArrangementExperience(expContext, booking.experienceId);
  const isTacticalArena = isSquadModuleEnabled(expContext, booking.experienceId, booking.playerTeams);
  const awaitingPrep = isManualArrangementAwaitingPrep(expContext, booking.experienceId, booking.playerTeams);
  const currentNormalizedTeams = normalizePlayerTeams(
    booking.playerTeams,
    Math.max(booking.players || 1, (booking.playerNames || []).length)
  );
  const normalizedDisabled = normalizeDisabledHeadsets(disabledHeadsets);
  const availableHeadsetCount = ALL_HEADSETS.length - normalizedDisabled.length;
  const activePlanSummary =
    booking.sessionPlan &&
    booking.sessionPlan.status !== "archived" &&
    !booking.sessionPlan.isStale &&
    !booking.sessionPlan.hasErrors &&
    booking.sessionPlan.playerHeadsets
      ? booking.sessionPlan
      : null;

  const rawTacticalAssignments =
    isTacticalArena && validNames.length > 0
      ? buildTacticalArenaAssignments(
          booking.playerNames || [],
          booking.playerTeams,
          disabledHeadsets
        )
      : [];

  const tacticalAssignments = activePlanSummary?.playerHeadsets
    ? rawTacticalAssignments.map((p) => {
        const override = activePlanSummary.playerHeadsets?.[p.playerIndex];
        if (!override) return p;
        return {
          ...p,
          preferredHeadset: override.fixedHeadset,
          isRotating: override.isRotating || !override.fixedHeadset,
        };
      })
    : rawTacticalAssignments;

  const fixedHeadsetCount = activePlanSummary
    ? (activePlanSummary.fixedHeadsetPlayerCount ??
        tacticalAssignments.filter((a) => !a.isRotating).length)
    : tacticalAssignments.filter((a) => !a.isRotating).length;
  const rotatingHeadsetCount = activePlanSummary
    ? (activePlanSummary.rotatingPlayerCount ??
        tacticalAssignments.filter((a) => a.isRotating).length)
    : tacticalAssignments.filter((a) => a.isRotating).length;

  const canTogglePerPlayerHeadset = Boolean(
    isTacticalArena &&
      onUpdatePlayerTeams &&
      currentNormalizedTeams &&
      currentNormalizedTeams.squadCount >= 3 &&
      tacticalAssignments.length > 0
  );

  const displaySquadCount = currentNormalizedTeams?.squadCount ?? 2;
  const tacticalSquadGroups: Array<{ squad: string; members: typeof tacticalAssignments }> =
    isTacticalArena && tacticalAssignments.length > 0
      ? Array.from({ length: displaySquadCount }, (_, sIdx) => ({
          squad:
            (currentNormalizedTeams?.squadNames?.[sIdx] || "").trim() ||
            getDefaultSquadName(sIdx),
          members: tacticalAssignments.filter((m) => m.squadIndex === sIdx),
        }))
      : [];

  const canCaptureOrCancel = isAuthorizedUncaptured;
  const canRefund =
    ["vipps", "reservation", "full"].includes(booking.paymentType) &&
    vippsPaid > 0 &&
    status === "CAPTURED" &&
    !isPending;
  const canMarkTerminalPaid = isTerminal && remaining > 0 && booking.status !== "cancelled";

  let paymentHeadline = `Gjenstår: ${remaining.toLocaleString("nb-NO")} kr`;
  let paymentAccentClass = "text-amber-300";
  let paymentPillClass = "bg-amber-500/15 text-amber-200 border-amber-500/25";
  if (isRefunded) {
    paymentHeadline = "Refundert via Vipps";
    paymentAccentClass = "text-zinc-300";
    paymentPillClass = "bg-white/[0.06] text-zinc-300 border-white/[0.08]";
  } else if (isCancelledUnpaid) {
    paymentHeadline = "Avbrutt / Ikke betalt";
    paymentAccentClass = "text-zinc-400";
    paymentPillClass = "bg-white/[0.05] text-zinc-400 border-white/[0.08]";
  } else if (isAuthorizedUncaptured) {
    paymentHeadline = "Reservert i Vipps (må trekkes)";
    paymentAccentClass = "text-amber-300";
    paymentPillClass = "bg-amber-500/15 text-amber-200 border-amber-500/25";
  } else if (isPending) {
    paymentHeadline = "Venter på betaling fra kunde";
    paymentAccentClass = "text-amber-300";
    paymentPillClass = "bg-amber-500/15 text-amber-200 border-amber-500/25";
  } else if (isFree) {
    paymentHeadline = "0 kr";
    paymentAccentClass = "text-zinc-400";
    paymentPillClass = "bg-white/[0.05] text-zinc-400 border-white/[0.08]";
  } else if (isFullySettled) {
    if (giftCardUsed > 0 && terminalPaid > 0) paymentHeadline = "Oppgjort (Gavekort + Terminal)";
    else if (giftCardUsed > 0 && vippsPaid > 0) paymentHeadline = "Oppgjort (Gavekort + Webshop)";
    else if (giftCardUsed >= totalPrice) paymentHeadline = "Betalt med gavekort";
    else if (isTerminal) paymentHeadline = "Oppgjort (Kortterminal)";
    else paymentHeadline = "Forhåndsbetalt (Webshop)";
    paymentAccentClass = "text-white";
    paymentPillClass = "bg-emerald-500/12 text-emerald-200 border-emerald-500/25";
  } else if (isTerminal) {
    paymentHeadline = `Betales i arena · ${remaining.toLocaleString("nb-NO")} kr`;
    paymentAccentClass = "text-zinc-200";
    paymentPillClass = "bg-white/[0.07] text-zinc-200 border-white/[0.1]";
  }

  const noteDirty = noteDraft.trim() !== (booking.internalNotes || "").trim();

  const handleSaveNoteSubmit = async () => {
    setSavingNote(true);
    await onSaveNote(booking.id, noteDraft.trim());
    setSavingNote(false);
  };

  const hasSentReview = !!booking.reviewEmailSentAt;
  const reviewPlatformLabel =
    booking.reviewEmailType === "tripadvisor"
      ? "TripAdvisor"
      : booking.reviewEmailType === "google"
      ? "Google"
      : "Begge";

  const currentStatusOption =
    STATUS_OPTIONS.find((opt) => opt.value === booking.status) ?? STATUS_OPTIONS[1];

  const primaryTitle = !isSystem
    ? booking.companyName?.trim() ||
      `${booking.firstName || ""} ${booking.lastName || ""}`.trim() ||
      experienceName
    : experienceName;

  const customerFullName = `${booking.firstName || ""} ${booking.lastName || ""}`.trim();
  const hasValidEmail = Boolean(booking.email && booking.email !== "ingen@epost.no");

  const sessionPlanMeta = booking.sessionPlan;
  const sessionPlanFormatLabel =
    sessionPlanMeta?.format && FORMAT_LABELS[sessionPlanMeta.format as TournamentFormat]
      ? FORMAT_LABELS[sessionPlanMeta.format as TournamentFormat]
      : null;

  const renderSquadCountControls = () => (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-300 font-medium">Antall lag i turnering</span>
        <span className="text-[11px] text-zinc-400 tabular-nums">
          ca. {Math.max(1, Math.round((booking.players || 1) / Math.max(1, prepSquadCount)))} pers/lag
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {[2, 3, 4].map((cnt) => (
          <button
            key={cnt}
            type="button"
            onClick={() => setPrepSquadCount(cnt)}
            className={`apple-press px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              prepSquadCount === cnt
                ? "bg-white text-black font-semibold"
                : "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
            }`}
          >
            {cnt} lag
          </button>
        ))}
        <div className="inline-flex items-center rounded-lg bg-white/[0.05] p-0.5 gap-1">
          <button
            type="button"
            onClick={() =>
              setPrepSquadCount((p) => clampSquadCount(p - 1, MAX_SQUAD_COUNT))
            }
            disabled={prepSquadCount <= MIN_SQUAD_COUNT}
            aria-label="Færre lag"
            className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-300 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="text-xs font-semibold tabular-nums text-white px-1 min-w-[2.5rem] text-center">
            {prepSquadCount} lag
          </span>
          <button
            type="button"
            onClick={() =>
              setPrepSquadCount((p) => clampSquadCount(p + 1, MAX_SQUAD_COUNT))
            }
            disabled={prepSquadCount >= MAX_SQUAD_COUNT}
            aria-label="Flere lag"
            className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-300 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>
    </>
  );

  const sendRosterLink = async () => {
    if (!onUpdatePlayerTeams) return;
    setPrepBusy(true);
    const base =
      currentNormalizedTeams ||
      createDefaultManualArrangementTeams(booking.players || 1, {
        enabled: true,
        readyForRoster: true,
        squadCount: prepSquadCount,
      });
    await onUpdatePlayerTeams(
      booking.id,
      { ...base, enabled: true, readyForRoster: true },
      { sendRosterReadyEmail: true, silent: true }
    );
    setPrepBusy(false);
  };

  const setSquadPrepStatus = async (opts: { enabled: boolean; readyForRoster: boolean }) => {
    if (!onUpdatePlayerTeams) return;
    setPrepBusy(true);
    const base =
      currentNormalizedTeams || createDefaultManualArrangementTeams(booking.players || 1);
    await onUpdatePlayerTeams(
      booking.id,
      { ...base, enabled: opts.enabled, readyForRoster: opts.readyForRoster },
      { silent: false }
    );
    setPrepBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 lg:p-6">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-[3px]"
      />

      {/* Centered Desktop Workspace / Mobile Bottom Sheet */}
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={`Bookingdetaljer for ${primaryTitle}`}
        initial={
          shouldReduceMotion
            ? { opacity: 0 }
            : isMobileViewport
            ? { opacity: 0, y: 48 }
            : { opacity: 0, y: 16, scale: 0.99 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1 }
            : { opacity: 1, x: 0, y: 0, scale: 1 }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0 }
            : isMobileViewport
            ? { opacity: 0, y: 48 }
            : { opacity: 0, y: 16, scale: 0.99 }
        }
        transition={{ type: "spring", bounce: 0, duration: 0.3 }}
        drag={!shouldReduceMotion && isMobileViewport ? "y" : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.45 }}
        onDragEnd={isMobileViewport ? handleMobileDragEnd : undefined}
        className={`relative z-10 w-full ${
          isSystem ? "md:max-w-[560px]" : "md:max-w-[1040px]"
        } max-h-[92dvh] md:max-h-[90vh] bg-[#111114] border-t md:border border-white/10 rounded-t-3xl md:rounded-3xl shadow-2xl flex flex-col overflow-hidden`}
      >
        {/* Mobile Drag Grabber */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0 cursor-grab active:cursor-grabbing">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Sticky Workspace Header */}
        <header className="apple-chrome relative px-4 sm:px-6 py-4 border-b border-white/[0.08] shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="apple-display text-lg sm:text-xl font-semibold text-white truncate">
                {primaryTitle}
              </h2>
              <div className="text-xs text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                {!isSystem && (
                  <>
                    <span className="text-zinc-200 font-medium">{experienceName}</span>
                    <span>·</span>
                  </>
                )}
                <span>
                  {weekday} {formattedDate}
                </span>
                <span>·</span>
                <span className="text-zinc-200">{timeRange}</span>
                <span>({booking.duration || 90} min)</span>
                {!isSystem && (
                  <>
                    <span>·</span>
                    <span>
                      {booking.players} {booking.players === 1 ? "spiller" : "spillere"}
                    </span>
                  </>
                )}
                <span>·</span>
                <span className="font-mono text-zinc-500">#{booking.id.substring(0, 8)}</span>
              </div>
            </div>

            {/* Right Header Controls: Rediger + Overflow Menu + Close */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onEditFull(booking)}
                className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-medium cursor-pointer"
                title="Rediger spill, tidspunkt, deltakere & pris"
              >
                <Pencil className="w-3.5 h-3.5 text-zinc-300" />
                <span className="hidden sm:inline">Rediger</span>
              </button>

              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setStatusMenuOpen(false);
                    setDurationMenuOpen(false);
                    setMoreMenuOpen((prev) => !prev);
                  }}
                  aria-label="Flere handlinger"
                  aria-expanded={moreMenuOpen}
                  className={`apple-press p-2 rounded-xl border transition-colors cursor-pointer ${
                    moreMenuOpen
                      ? "bg-white/[0.16] border-white/20 text-white"
                      : "bg-white/[0.06] hover:bg-white/[0.12] border-transparent text-zinc-300 hover:text-white"
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {moreMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-[#1a1a1f] border border-white/12 shadow-2xl p-1.5 z-40 text-xs">
                    {booking.status !== "cancelled" && (
                      <div className="pb-1 mb-1 border-b border-white/[0.07]">
                        <button
                          type="button"
                          onClick={openDurationPopover}
                          className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-200 hover:bg-white/[0.08] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Endre varighet</span>
                          </span>
                          <span className="tabular-nums text-zinc-400">{booking.duration || 90} min</span>
                        </button>
                      </div>
                    )}

                    {!isSystem && booking.email && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setConfirmAction("resend");
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-200 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Send bekreftelse på nytt</span>
                      </button>
                    )}

                    {!isSystem && isManualArrangement && onUpdatePlayerTeams && (
                      <div className="py-1 my-1 border-t border-white/[0.07]">
                        <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                          Laginndeling
                        </div>
                        {isTacticalArena && !awaitingPrep ? (
                          <>
                            {hasValidEmail && (
                              <button
                                type="button"
                                disabled={prepBusy}
                                onClick={async () => {
                                  setMoreMenuOpen(false);
                                  await sendRosterLink();
                                }}
                                className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-200 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
                              >
                                <Mail className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Send navneliste-lenke på e-post</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={prepBusy}
                              onClick={async () => {
                                setMoreMenuOpen(false);
                                await setSquadPrepStatus({ enabled: true, readyForRoster: false });
                              }}
                              className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-200 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
                            >
                              <Clock className="w-3.5 h-3.5 text-zinc-400" />
                              <span>Sett tilbake til venter</span>
                            </button>
                            <button
                              type="button"
                              disabled={prepBusy}
                              onClick={async () => {
                                setMoreMenuOpen(false);
                                await setSquadPrepStatus({ enabled: false, readyForRoster: false });
                              }}
                              className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-300 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5 text-zinc-400" />
                              <span>Slå av laginndeling</span>
                            </button>
                          </>
                        ) : !isTacticalArena ? (
                          <button
                            type="button"
                            disabled={prepBusy}
                            onClick={async () => {
                              setMoreMenuOpen(false);
                              setPrepBusy(true);
                              await onUpdatePlayerTeams(
                                booking.id,
                                createDefaultManualArrangementTeams(booking.players || 1, {
                                  enabled: true,
                                  readyForRoster: false,
                                  squadCount: 2,
                                }),
                                { silent: false }
                              );
                              setPrepBusy(false);
                            }}
                            className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-200 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Aktiver laginndeling</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={prepBusy}
                            onClick={async () => {
                              setMoreMenuOpen(false);
                              await setSquadPrepStatus({ enabled: false, readyForRoster: false });
                            }}
                            className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-300 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Slå av laginndeling</span>
                          </button>
                        )}
                      </div>
                    )}

                    <div className="pt-1 mt-1 border-t border-white/[0.07]">
                      {booking.status !== "cancelled" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setConfirmAction("cancel");
                          }}
                          className="w-full px-2.5 py-2 rounded-xl text-left text-zinc-200 hover:bg-red-500/15 hover:text-red-200 flex items-center gap-2 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Avbestill booking</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setConfirmAction("delete");
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left text-red-300 hover:bg-red-500/20 flex items-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Slett booking permanent</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Lukk detaljer"
                className="apple-press p-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Compact Status & Overview Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Dropdown Pill */}
            <div ref={statusMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setDurationMenuOpen(false);
                  setStatusMenuOpen((prev) => !prev);
                }}
                aria-expanded={statusMenuOpen}
                className={`apple-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${currentStatusOption.pillClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${currentStatusOption.dotClass}`} />
                <span>{currentStatusOption.label}</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {statusMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-44 rounded-xl bg-[#1a1a1f] border border-white/12 shadow-2xl p-1 z-40">
                  {STATUS_OPTIONS.map((opt) => {
                    const active = booking.status === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={async () => {
                          setStatusMenuOpen(false);
                          if (!active) {
                            await onUpdateStatus(booking.id, opt.value);
                          }
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-xs text-left flex items-center justify-between gap-2 cursor-pointer ${
                          active
                            ? "bg-white/[0.1] text-white font-semibold"
                            : "text-zinc-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                          {opt.label}
                        </span>
                        {active && <Check className="w-3 h-3 text-zinc-300" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Duration Popover Pill */}
            {booking.status !== "cancelled" && (
              <div ref={durationMenuRef} className="sm:relative">
                <button
                  type="button"
                  onClick={() => {
                    if (durationMenuOpen) {
                      setDurationMenuOpen(false);
                      setDurationConflicts([]);
                    } else {
                      openDurationPopover();
                    }
                  }}
                  aria-expanded={durationMenuOpen}
                  className={`apple-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium tabular-nums cursor-pointer transition-colors ${
                    durationMenuOpen
                      ? "bg-white/[0.15] border-white/25 text-white"
                      : "bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.09] text-zinc-200"
                  }`}
                >
                  <Clock className="w-3 h-3 text-zinc-400" />
                  <span>{booking.duration || 90} min</span>
                  <ChevronDown className="w-3 h-3 opacity-75" />
                </button>

                {durationMenuOpen && (
                  <div className="absolute left-4 right-4 sm:left-0 sm:right-auto top-full mt-1.5 sm:w-[356px] rounded-2xl bg-[#1a1a1f] border border-white/14 shadow-2xl p-4 z-50 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">Endre varighet</span>
                      <span className="text-[11px] text-zinc-400 tabular-nums">
                        Nå: {booking.duration || 90} min
                      </span>
                    </div>

                    <DurationPicker
                      value={durationDraft}
                      onChange={(nextMins) => {
                        setDurationDraft(nextMins);
                        if (durationConflicts.length > 0) setDurationConflicts([]);
                      }}
                      startTime={booking.time}
                      disabled={savingDuration}
                      compact
                    />

                    {durationConflicts.length > 0 ? (
                      <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 p-3 space-y-2">
                        <div className="flex items-start gap-2 text-xs text-amber-200">
                          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                          <div className="space-y-1 min-w-0">
                            <p className="font-semibold">Overlapper med annen booking eller sperret tid:</p>
                            <ul className="space-y-0.5 text-[11px] text-amber-100/90 tabular-nums">
                              {durationConflicts.map((c) => (
                                <li key={c.id} className="truncate">
                                  {c.time}–{c.endTime} · {c.label}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingDuration}
                            onClick={() => {
                              setDurationConflicts([]);
                              setDurationMenuOpen(false);
                            }}
                            className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
                          >
                            Avbryt
                          </button>
                          <button
                            type="button"
                            disabled={savingDuration}
                            onClick={() => handleSaveDuration(true)}
                            className="apple-press px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {savingDuration && <Loader2 className="w-3 h-3 animate-spin" />}
                            Lagre likevel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/[0.07]">
                        <button
                          type="button"
                          disabled={savingDuration}
                          onClick={() => {
                            setDurationConflicts([]);
                            setDurationMenuOpen(false);
                          }}
                          className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs text-zinc-300 cursor-pointer"
                        >
                          Avbryt
                        </button>
                        <button
                          type="button"
                          disabled={savingDuration || durationDraft === (booking.duration || 90)}
                          onClick={() => handleSaveDuration(false)}
                          className="apple-press px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {savingDuration && <Loader2 className="w-3 h-3 animate-spin" />}
                          Lagre
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Session Plan Pill */}
            {!isSystem &&
              (isManualArrangement || isTacticalArena) &&
              sessionPlanMeta &&
              sessionPlanMeta.status !== "archived" && (
                <button
                  type="button"
                  disabled={!onOpenSessionPlanner}
                  onClick={() => onOpenSessionPlanner?.(booking)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                    onOpenSessionPlanner ? "apple-press cursor-pointer" : "cursor-default"
                  } ${
                    sessionPlanMeta.isStale
                      ? "bg-amber-500/15 text-amber-200 border-amber-500/25"
                      : sessionPlanMeta.hasErrors
                        ? "bg-red-500/15 text-red-200 border-red-500/25"
                        : sessionPlanMeta.status === "ready"
                          ? "bg-emerald-500/15 text-emerald-200 border-emerald-500/25"
                          : "bg-white/[0.07] text-zinc-200 border-white/[0.1]"
                  }`}
                >
                  <Trophy className="w-3 h-3" />
                  <span>
                    {sessionPlanMeta.isStale
                      ? `Utdatert · v${sessionPlanMeta.version}`
                      : sessionPlanMeta.hasErrors
                        ? "Konflikt i plan"
                        : sessionPlanMeta.status === "ready"
                          ? `Plan klar · v${sessionPlanMeta.version}`
                          : `Utkast · v${sessionPlanMeta.version}`}
                  </span>
                </button>
              )}

            {/* Headset Availability Pill */}
            {!isSystem && isTacticalArena && (
              <button
                type="button"
                disabled={!onToggleHeadset}
                onClick={() => onToggleHeadset && setShowHeadsetControls((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium tabular-nums ${
                  onToggleHeadset ? "apple-press cursor-pointer" : "cursor-default"
                } ${
                  normalizedDisabled.length > 0
                    ? "bg-amber-500/12 text-amber-200 border-amber-500/25"
                    : "bg-white/[0.06] text-zinc-300 border-white/[0.08]"
                }`}
              >
                <RectangleGoggles className="w-3 h-3" />
                <span>
                  {availableHeadsetCount}/10 headset
                  {normalizedDisabled.length > 0 ? ` · ${normalizedDisabled.join(", ")} ute` : ""}
                </span>
              </button>
            )}

            {/* Payment Overview Pill */}
            {!isSystem && (
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11px] font-medium ${paymentPillClass}`}
              >
                {paymentHeadline}
              </span>
            )}
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-5 space-y-5 text-sm">
          {/* Top Inline Confirmation Banner (triggered from overflow menu) */}
          {confirmAction === "resend" && (
            <div className="apple-surface-raised rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 border border-white/10">
              <span className="text-xs text-zinc-200">
                Sende bookingbekreftelse på nytt til <strong className="text-white">{booking.email}</strong>?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.07] text-xs text-zinc-300 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="button"
                  disabled={resendingEmail}
                  onClick={() => {
                    setConfirmAction(null);
                    onResendConfirmation(booking);
                  }}
                  className="apple-press px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-xs font-semibold text-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {resendingEmail && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Send nå
                </button>
              </div>
            </div>
          )}

          {confirmAction === "cancel" && (
            <div className="apple-surface-raised rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 border border-red-500/25">
              <span className="text-xs text-zinc-200">
                Sett bookingen for <strong className="text-white">{primaryTitle}</strong> som avbestilt?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.07] text-xs text-zinc-300 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateStatus(booking.id, "cancelled");
                    setConfirmAction(null);
                  }}
                  className="apple-press px-3.5 py-1.5 rounded-lg bg-red-500/85 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Avbestill booking
                </button>
              </div>
            </div>
          )}

          {confirmAction === "delete" && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-red-200">
                Slette bookingen for <strong className="text-white">{primaryTitle}</strong> permanent? Dette kan ikke angres.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    await onDeleteBooking(booking.id);
                    setBusyAction(false);
                    setConfirmAction(null);
                    onClose();
                  }}
                  className="apple-press px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Slett permanent
                </button>
              </div>
            </div>
          )}

          {isSystem ? (
            /* System-blocked slot: clean single column */
            <div className="space-y-4">
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium text-zinc-400">Årsak / internt notat</h3>
                  {noteDirty && (
                    <button
                      type="button"
                      disabled={savingNote}
                      onClick={handleSaveNoteSubmit}
                      className="apple-press px-2.5 py-1 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                    >
                      {savingNote ? "Lagrer..." : "Lagre notat"}
                    </button>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Legg til intern årsak eller beskjed..."
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#141417] border border-white/[0.07] text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/35 resize-none"
                />
              </section>
            </div>
          ) : (
            /* 2-Column Desktop Workspace */
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
              {/* LEFT COLUMN: Drift, Øktplan & Lag/Navneliste */}
              <div className="space-y-5 min-w-0">
                {/* 1. Prominent Prep Card ONLY when awaiting initial squad setup */}
                {isManualArrangement && awaitingPrep && isTacticalArena && onUpdatePlayerTeams && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Laginndeling & klargjøring</span>
                      </h3>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300">
                        Venter på klargjøring
                      </span>
                    </div>

                    <div className="apple-surface rounded-2xl p-4 space-y-3">
                      {renderSquadCountControls()}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={prepBusy || !hasValidEmail}
                          onClick={async () => {
                            setPrepBusy(true);
                            const nextTeams = changeSquadCount(
                              currentNormalizedTeams,
                              prepSquadCount,
                              Math.max(booking.players || 1, (booking.playerNames || []).length),
                              { rebalance: validNames.length === 0 }
                            );
                            await onUpdatePlayerTeams(
                              booking.id,
                              {
                                ...nextTeams,
                                enabled: true,
                                readyForRoster: true,
                              },
                              { sendRosterReadyEmail: true, silent: true }
                            );
                            setPrepBusy(false);
                          }}
                          className="apple-press py-2 px-3 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                        >
                          {prepBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5" />
                          )}
                          <span>Merk klar & send e-post</span>
                        </button>
                        <button
                          type="button"
                          disabled={prepBusy}
                          onClick={async () => {
                            setPrepBusy(true);
                            const nextTeams = changeSquadCount(
                              currentNormalizedTeams,
                              prepSquadCount,
                              Math.max(booking.players || 1, (booking.playerNames || []).length),
                              { rebalance: validNames.length === 0 }
                            );
                            await onUpdatePlayerTeams(
                              booking.id,
                              {
                                ...nextTeams,
                                enabled: true,
                                readyForRoster: true,
                              },
                              { sendRosterReadyEmail: false, silent: false }
                            );
                            setPrepBusy(false);
                          }}
                          className="apple-press py-2 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-medium disabled:opacity-40 cursor-pointer"
                        >
                          Merk klar (uten e-post)
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                {/* 2. Øktplan (Session Planner) */}
                {(isManualArrangement || isTacticalArena) && onOpenSessionPlanner && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                        <Trophy className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Øktplan</span>
                        {sessionPlanFormatLabel && sessionPlanMeta?.status !== "archived" && (
                          <span className="text-zinc-500">· {sessionPlanFormatLabel}</span>
                        )}
                      </h3>
                      {(() => {
                        const sp = sessionPlanMeta;
                        if (!sp || sp.status === "archived") {
                          return (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-white/[0.06] text-zinc-400">
                              Ikke planlagt
                            </span>
                          );
                        }
                        if (sp.isStale) {
                          return (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300">
                              Utdatert · {sp.matchCount} kamper
                            </span>
                          );
                        }
                        if (sp.hasErrors) {
                          return (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-red-500/15 text-red-300">
                              Konflikt i plan
                            </span>
                          );
                        }
                        if (sp.status === "ready") {
                          return (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300">
                              Plan klar · {sp.matchCount} kamper
                            </span>
                          );
                        }
                        return (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-white/[0.08] text-zinc-200">
                            Utkast · {sp.matchCount} kamper
                          </span>
                        );
                      })()}
                    </div>

                    <div className="apple-surface rounded-2xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-zinc-400 leading-relaxed min-w-0">
                          {sessionPlanMeta?.isStale ? (
                            <span className="text-amber-200 flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              <span>Booking eller headset er endret. Revalider planen før spillstart.</span>
                            </span>
                          ) : sessionPlanMeta && sessionPlanMeta.status !== "archived" ? (
                            <span className="text-zinc-300">
                              Lagret øktplan (v{sessionPlanMeta.version})
                              {activePlanSummary && tacticalAssignments.length > 0 && (
                                <span className="text-zinc-400">
                                  {" "}· {fixedHeadsetCount} faste · {rotatingHeadsetCount} rullerende
                                </span>
                              )}
                            </span>
                          ) : (
                            <span>
                              Planlegg format, kamper, pauser og headsetfordeling før eller etter navneliste.
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenSessionPlanner(booking)}
                          className="apple-press shrink-0 px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                        >
                          {sessionPlanMeta?.isStale
                            ? "Revalider"
                            : sessionPlanMeta && sessionPlanMeta.status !== "archived"
                              ? "Åpne øktplan"
                              : "Planlegg økt"}
                        </button>
                      </div>

                      {sessionPlanMeta && sessionPlanMeta.status !== "archived" && (
                        <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                          {(() => {
                            const sp = sessionPlanMeta;
                            const isPast =
                              typeof booking.date === "string" &&
                              booking.date <
                                new Intl.DateTimeFormat("sv-SE", {
                                  timeZone: "Europe/Oslo",
                                }).format(new Date());
                            const pdfBlocked =
                              Boolean(sp.hasErrors) || (!isPast && Boolean(sp.isStale));

                            if (pdfBlocked) {
                              return (
                                <span className="text-[11px] text-amber-300">
                                  PDF-eksport er sperret til planen er revalidert og uten konflikter.
                                </span>
                              );
                            }

                            return (
                              <>
                                <a
                                  href={`/api/admin/bookings/${booking.id}/session-plan/pdf?type=schedule&version=${sp.version}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-zinc-100 text-xs font-medium"
                                >
                                  <FileText className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Kampplan PDF</span>
                                </a>
                                <a
                                  href={`/api/admin/bookings/${booking.id}/session-plan/pdf?type=roster&version=${sp.version}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-zinc-100 text-xs font-medium"
                                >
                                  <RectangleGoggles className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Lagoppstilling PDF</span>
                                </a>
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* 3. Lag & Navneliste */}
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-medium text-zinc-400">
                      Lag & navneliste ({validNames.length}/{booking.players})
                    </h3>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isTacticalArena && onToggleHeadset && (
                        <button
                          type="button"
                          onClick={() => setShowHeadsetControls((prev) => !prev)}
                          className={`apple-press inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                            showHeadsetControls
                              ? "bg-white/[0.14] border-white/20 text-white"
                              : normalizedDisabled.length > 0
                                ? "bg-amber-500/12 border-amber-500/25 text-amber-200 hover:bg-amber-500/20"
                                : "bg-white/[0.06] border-transparent text-zinc-300 hover:bg-white/[0.12]"
                          }`}
                        >
                          <RectangleGoggles className="w-3.5 h-3.5" />
                          <span className="tabular-nums">Headset {availableHeadsetCount}/10</span>
                        </button>
                      )}

                      {isTacticalArena && onUpdatePlayerTeams && validNames.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowRosterTools((prev) => !prev)}
                          className={`apple-press inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                            showRosterTools
                              ? "bg-white/[0.14] border-white/20 text-white"
                              : "bg-white/[0.06] border-transparent text-zinc-300 hover:bg-white/[0.12]"
                          }`}
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>Rediger lag</span>
                        </button>
                      )}

                      {validNames.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onCopyAllNames(booking.id, booking.playerNames || validNames, booking)}
                          className="apple-press inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 cursor-pointer"
                        >
                          {copiedAll ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-300">Kopiert</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-zinc-400" />
                              <span>{isTacticalArena ? "Kopier JSON" : "Kopier alle"}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Collapsible Headset Availability Grid */}
                  {isTacticalArena && onToggleHeadset && showHeadsetControls && (
                    <div className="apple-surface rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <RectangleGoggles className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Headset i drift (trykk for å markere defekt)</span>
                        </span>
                        <span className="tabular-nums text-zinc-300">
                          {availableHeadsetCount}/{ALL_HEADSETS.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {ALL_HEADSETS.map((hs) => {
                          const isDisabled = disabledHeadsets.includes(hs);
                          return (
                            <button
                              key={hs}
                              type="button"
                              onClick={() => onToggleHeadset(hs)}
                              className={`apple-press px-2 py-1.5 rounded-lg text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                                isDisabled
                                  ? "bg-red-500/15 border-red-500/40 text-red-300 line-through"
                                  : "bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-zinc-200"
                              }`}
                            >
                              {hs}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Main Roster Surface */}
                  <div className="apple-surface rounded-2xl p-4 space-y-3.5">
                    {/* Collapsible Roster Edit Controls */}
                    {isTacticalArena &&
                      validNames.length > 0 &&
                      onUpdatePlayerTeams &&
                      showRosterTools && (
                        <div className="pb-3 border-b border-white/[0.07] space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={prepBusy}
                                onClick={async () => {
                                  setPrepBusy(true);
                                  const effCount = Math.max(
                                    booking.players || 1,
                                    (booking.playerNames || []).length
                                  );
                                  const base =
                                    currentNormalizedTeams ||
                                    createDefaultPlayerTeams(effCount, displaySquadCount);
                                  await onUpdatePlayerTeams(
                                    booking.id,
                                    rebalancePlayerTeams(effCount, base),
                                    { silent: false }
                                  );
                                  setPrepBusy(false);
                                }}
                                className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs font-medium disabled:opacity-40 cursor-pointer"
                              >
                                <Scale className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Fordel jevnt</span>
                              </button>
                              <button
                                type="button"
                                disabled={prepBusy}
                                onClick={async () => {
                                  setPrepBusy(true);
                                  const effCount = Math.max(
                                    booking.players || 1,
                                    (booking.playerNames || []).length
                                  );
                                  const base =
                                    currentNormalizedTeams ||
                                    createDefaultPlayerTeams(effCount, displaySquadCount);
                                  await onUpdatePlayerTeams(
                                    booking.id,
                                    randomizePlayerTeams(effCount, base),
                                    { silent: false }
                                  );
                                  setPrepBusy(false);
                                }}
                                className="apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs font-medium disabled:opacity-40 cursor-pointer"
                              >
                                <Shuffle className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Trekk tilfeldig</span>
                              </button>
                            </div>
                            {canTogglePerPlayerHeadset && (
                              <span className="tabular-nums text-[11px] text-zinc-300">
                                {fixedHeadsetCount} faste · {rotatingHeadsetCount} rull.
                              </span>
                            )}
                          </div>
                          {canTogglePerPlayerHeadset && (
                            <p className="text-[11px] text-zinc-400">
                              {activePlanSummary
                                ? "Trykk på VR-merke per spiller for manuell overstyring (krever revalidering av øktplan)."
                                : "Trykk på VR-merke per spiller for å bytte mellom fast headset og rullering."}
                            </p>
                          )}
                        </div>
                      )}

                    {validNames.length > 0 ? (
                      isTacticalArena && tacticalSquadGroups.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {tacticalSquadGroups.map((group) => (
                            <div
                              key={group.squad}
                              className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-3 space-y-2 min-w-0"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 pb-1.5 border-b border-white/[0.06]">
                                <span className="font-semibold uppercase tracking-wider text-zinc-200 truncate">
                                  {group.squad}
                                </span>
                                <span className="tabular-nums shrink-0">
                                  {group.members.length} {group.members.length === 1 ? "spiller" : "spillere"}
                                </span>
                              </div>
                              {group.members.length === 0 ? (
                                <p className="text-[11px] text-zinc-500 italic py-1">
                                  Ingen spillere tildelt ennå
                                </p>
                              ) : (
                                <div className="space-y-1">
                                  {group.members.map((player, idx) => {
                                    const key = `insp-tac-${booking.id}-${group.squad}-${idx}`;
                                    const isCopied = copiedNameKey === key;
                                    return (
                                      <div
                                        key={key}
                                        className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 transition-colors ${
                                          isCopied
                                            ? "bg-emerald-500/15 text-emerald-200"
                                            : "hover:bg-white/[0.04] text-zinc-100"
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => onCopySingleName(key, player.displayName)}
                                          title={`Klikk for å kopiere «${player.displayName}»`}
                                          className="flex-1 min-w-0 text-left text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                                        >
                                          <span className="truncate">{player.displayName}</span>
                                          {isCopied && (
                                            <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                                          )}
                                        </button>

                                        {showRosterTools && canTogglePerPlayerHeadset ? (
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              if (!onUpdatePlayerTeams || !currentNormalizedTeams) return;
                                              const res = togglePlayerHeadsetOverride(
                                                currentNormalizedTeams,
                                                player.playerIndex,
                                                booking.playerNames || [],
                                                disabledHeadsets,
                                                booking.players || validNames.length
                                              );
                                              if (res.limitReached) {
                                                toast.error(
                                                  `Alle ${availableHeadsetCount} aktive VR-headset er allerede tildelt.`
                                                );
                                                return;
                                              }
                                              await onUpdatePlayerTeams(booking.id, res.playerTeams, {
                                                silent: true,
                                              });
                                            }}
                                            title={
                                              player.preferredHeadset
                                                ? `${player.preferredHeadset} · klikk for å sette til rullerer`
                                                : "Rullerer · klikk for fast headset"
                                            }
                                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono transition-colors cursor-pointer ${
                                              player.preferredHeadset
                                                ? "bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 border border-white/10"
                                                : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/25"
                                            }`}
                                          >
                                            {player.preferredHeadset || "Rullerer"}
                                          </button>
                                        ) : (
                                          <span
                                            className={`shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                              player.preferredHeadset
                                                ? "bg-white/[0.06] text-zinc-300"
                                                : "bg-amber-500/15 text-amber-300"
                                            }`}
                                          >
                                            {player.preferredHeadset || "Rullerer"}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {validNames.map((name, idx) => {
                            const key = `insp-${booking.id}-${idx}`;
                            const isCopied = copiedNameKey === key;
                            const cleanName = name.trim();
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => onCopySingleName(key, cleanName)}
                                title={`Klikk for å kopiere «${cleanName}»`}
                                className={`apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                                  isCopied
                                    ? "bg-emerald-500/20 text-emerald-200"
                                    : "bg-white/[0.07] hover:bg-white/[0.13] text-zinc-100"
                                }`}
                              >
                                <span>{cleanName}</span>
                                {isCopied && <Check className="w-3 h-3 text-emerald-400" />}
                              </button>
                            );
                          })}
                        </div>
                      )
                    ) : (
                      <p className="text-xs text-amber-300">
                        Ingen spillernavn registrert ennå ({booking.reminderCount > 0 ? `${booking.reminderCount}x purret` : "ikke purret"}).
                      </p>
                    )}

                    {/* Compact Squad Setup Footer when arrangement is already ready or disabled */}
                    {isManualArrangement && onUpdatePlayerTeams && !awaitingPrep && (
                      <div className="pt-3 border-t border-white/[0.06] space-y-3">
                        {!isTacticalArena ? (
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-zinc-400">Laginndeling er slått av</span>
                            <button
                              type="button"
                              disabled={prepBusy}
                              onClick={async () => {
                                setPrepBusy(true);
                                await onUpdatePlayerTeams(
                                  booking.id,
                                  createDefaultManualArrangementTeams(booking.players || 1, {
                                    enabled: true,
                                    readyForRoster: false,
                                    squadCount: 2,
                                  }),
                                  { silent: false }
                                );
                                setPrepBusy(false);
                              }}
                              className="apple-press px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs font-medium cursor-pointer"
                            >
                              Aktiver laginndeling
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 text-zinc-300">
                                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                                <span>
                                  Laginndeling: <strong className="text-white">Klar · {displaySquadCount} lag</strong>
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {hasValidEmail && (
                                  <button
                                    type="button"
                                    disabled={prepBusy}
                                    onClick={sendRosterLink}
                                    className="apple-press px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Mail className="w-3 h-3 text-zinc-400" />
                                    <span>Send lenke</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setShowSquadSetup((prev) => !prev)}
                                  className="apple-press px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-[11px] font-medium cursor-pointer"
                                >
                                  {showSquadSetup ? "Skjul oppsett" : "Endre oppsett"}
                                </button>
                              </div>
                            </div>

                            {showSquadSetup && (
                              <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 space-y-2.5">
                                {renderSquadCountControls()}
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                                    <button
                                      type="button"
                                      disabled={prepBusy}
                                      onClick={() => setSquadPrepStatus({ enabled: true, readyForRoster: false })}
                                      className="hover:text-zinc-300 cursor-pointer"
                                    >
                                      Sett tilbake til venter
                                    </button>
                                    <button
                                      type="button"
                                      disabled={prepBusy}
                                      onClick={() => setSquadPrepStatus({ enabled: false, readyForRoster: false })}
                                      className="hover:text-zinc-300 cursor-pointer"
                                    >
                                      Slå av laginndeling
                                    </button>
                                  </div>
                                  {prepSquadCount !== displaySquadCount && (
                                    <button
                                      type="button"
                                      disabled={prepBusy}
                                      onClick={async () => {
                                        setPrepBusy(true);
                                        const nextTeams = changeSquadCount(
                                          currentNormalizedTeams,
                                          prepSquadCount,
                                          Math.max(
                                            booking.players || 1,
                                            (booking.playerNames || []).length
                                          ),
                                          { rebalance: validNames.length === 0 }
                                        );
                                        await onUpdatePlayerTeams(
                                          booking.id,
                                          { ...nextTeams, enabled: true, readyForRoster: true },
                                          { silent: false }
                                        );
                                        setPrepBusy(false);
                                      }}
                                      className="apple-press px-3 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                                    >
                                      Oppdater til {prepSquadCount} lag
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* RIGHT SIDEBAR: Internt notat, Kunde & Betaling */}
              <div className="space-y-5 min-w-0">
                {/* 1. Internt notat (always visible immediately on arrival) */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-medium text-zinc-400">Internt notat</h3>
                    {noteDirty && (
                      <button
                        type="button"
                        disabled={savingNote}
                        onClick={handleSaveNoteSubmit}
                        className="apple-press px-2.5 py-1 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                      >
                        {savingNote ? "Lagrer..." : "Lagre notat"}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Legg til intern beskjed til spillvert..."
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#141417] border border-white/[0.07] text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/35 resize-none"
                  />
                </section>

                {/* 2. Kunde & kontakt */}
                <section className="space-y-2">
                  <h3 className="text-xs font-medium text-zinc-400">Kunde & kontakt</h3>
                  <div className="apple-surface rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                    <div className="px-4 py-3 flex items-center justify-between gap-2">
                      <span className="text-zinc-400 text-xs shrink-0">Kontakt</span>
                      <div className="flex items-center gap-2 text-right min-w-0">
                        {booking.bookingType === "corporate" && booking.companyName && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-white/[0.08] text-zinc-200 shrink-0">
                            Bedrift
                          </span>
                        )}
                        <span className="text-white font-medium text-xs sm:text-sm truncate">
                          {customerFullName || primaryTitle}
                        </span>
                      </div>
                    </div>

                    {booking.companyName && customerFullName && (
                      <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-zinc-400 text-xs shrink-0">Firma / gruppe</span>
                        <span className="text-zinc-200 text-xs sm:text-sm truncate text-right">
                          {booking.companyName}
                        </span>
                      </div>
                    )}

                    {booking.email && (
                      <button
                        type="button"
                        onClick={() => onCopyText("E-post", booking.email)}
                        className="apple-press w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] cursor-pointer"
                      >
                        <span className="text-zinc-400 text-xs flex items-center gap-1.5 shrink-0">
                          <Mail className="w-3.5 h-3.5" /> E-post
                        </span>
                        <span className="text-zinc-200 text-xs sm:text-sm truncate">{booking.email}</span>
                      </button>
                    )}

                    {booking.phone && (
                      <button
                        type="button"
                        onClick={() => onCopyText("Telefon", booking.phone)}
                        className="apple-press w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] cursor-pointer"
                      >
                        <span className="text-zinc-400 text-xs flex items-center gap-1.5 shrink-0">
                          <Phone className="w-3.5 h-3.5" /> Telefon
                        </span>
                        <span className="text-zinc-200 text-xs sm:text-sm tabular-nums">{booking.phone}</span>
                      </button>
                    )}
                  </div>

                  {isEligibleForReview && (
                    <button
                      type="button"
                      onClick={() => onOpenReviewModal(booking)}
                      className="apple-press w-full py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Star className={`w-3.5 h-3.5 ${hasSentReview ? "fill-emerald-400 text-emerald-400" : "text-zinc-400"}`} />
                      <span>{hasSentReview ? `Omtale sendt (${reviewPlatformLabel})` : "Be om omtale"}</span>
                    </button>
                  )}
                </section>

                {/* 3. Betaling & oppgjør */}
                <section className="space-y-2.5">
                  <h3 className="text-xs font-medium text-zinc-400">Betaling & oppgjør</h3>
                  <div className="apple-surface rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                    <div className="px-4 py-3 flex items-center justify-between gap-2">
                      <span className="text-xs text-zinc-400">Status</span>
                      <span className={`text-xs font-semibold text-right ${paymentAccentClass}`}>
                        {paymentHeadline}
                      </span>
                    </div>
                    <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Totalt</span>
                      <span className="text-white font-medium tabular-nums">
                        {totalPrice.toLocaleString("nb-NO")} NOK
                        {goodwillGiftCardUsed > 0 && (
                          <span className="text-zinc-400 font-normal"> (oms. {netRevenue} NOK)</span>
                        )}
                      </span>
                    </div>
                    {vippsPaid > 0 && (
                      <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Forhåndsbetalt (Webshop)</span>
                        <span className="text-zinc-100 tabular-nums">{vippsPaid.toLocaleString("nb-NO")} NOK</span>
                      </div>
                    )}
                    {terminalPaid > 0 && (
                      <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Kortterminal (arena)</span>
                        <span className="text-zinc-100 tabular-nums">{terminalPaid.toLocaleString("nb-NO")} NOK</span>
                      </div>
                    )}
                    {paidGiftCardUsed > 0 && (
                      <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Gavekort innløst</span>
                        <span className="text-zinc-100 tabular-nums">{paidGiftCardUsed.toLocaleString("nb-NO")} NOK</span>
                      </div>
                    )}
                    {goodwillGiftCardUsed > 0 && (
                      <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Goodwill-gavekort</span>
                        <span className="text-zinc-300 tabular-nums">{goodwillGiftCardUsed.toLocaleString("nb-NO")} NOK (0 kr oms.)</span>
                      </div>
                    )}
                    {booking.discountCode && (
                      <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Rabattkode</span>
                        <span className="font-mono text-zinc-200">{booking.discountCode}</span>
                      </div>
                    )}
                    {booking.giftCardCode && (
                      <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Gavekortkode</span>
                        <span className="font-mono text-zinc-200">{booking.giftCardCode}</span>
                      </div>
                    )}
                  </div>

                  {/* Contextual Payment Actions */}
                  {canMarkTerminalPaid && (
                    confirmAction === "terminal" ? (
                      <div className="apple-surface-raised rounded-xl p-3 space-y-2.5">
                        <p className="text-xs text-zinc-200">
                          Bekreft at kunden har betalt <strong className="text-white tabular-nums">{remaining} NOK</strong> i arenaens kortterminal:
                        </p>
                        <div className="flex gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.07] text-xs text-zinc-300 cursor-pointer"
                          >
                            Avbryt
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={async () => {
                              setBusyAction(true);
                              await onMarkTerminalPaid(booking.id);
                              setBusyAction(false);
                              setConfirmAction(null);
                            }}
                            className="apple-press px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-xs font-semibold text-black inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {busyAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            Bekreft betalt i terminal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmAction("terminal")}
                        className="apple-press w-full py-2.5 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Registrer betalt i terminal ({remaining} kr)</span>
                      </button>
                    )
                  )}

                  <div className="flex flex-wrap gap-2">
                    {booking.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={() => onOpenFikenInvoiceDraft(booking)}
                        className={`apple-press flex-1 py-2 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                          booking.bookingType === "corporate"
                            ? "bg-white/[0.12] hover:bg-white/[0.18] text-white"
                            : "bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200"
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 text-zinc-300" />
                        <span>Faktura i Fiken</span>
                      </button>
                    )}

                    {remaining > 0 && booking.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={() => onOpenRedeemGiftCard(booking)}
                        className="apple-press flex-1 py-2 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Gift className="w-3.5 h-3.5 text-zinc-300" />
                        <span>Trekk gavekort</span>
                      </button>
                    )}

                    {canCaptureOrCancel && (
                      <>
                        <button
                          type="button"
                          onClick={() => onVippsAction(booking.id, "capture", booking.totalPrice)}
                          className="apple-press flex-1 py-2 px-3 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                        >
                          Fullfør trekk (Capture)
                        </button>
                        <button
                          type="button"
                          onClick={() => onVippsAction(booking.id, "cancel")}
                          className="apple-press py-2 px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-200 text-xs font-medium cursor-pointer"
                        >
                          Frigi reservasjon
                        </button>
                      </>
                    )}

                    {canRefund && confirmAction !== "refund" && (
                      <button
                        type="button"
                        onClick={() => setConfirmAction("refund")}
                        className="apple-press flex-1 py-2 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                      >
                        Refunder via Vipps
                      </button>
                    )}
                  </div>

                  {canRefund && confirmAction === "refund" && (
                    <div className="apple-surface-raised rounded-xl p-3.5 space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1">
                          Refusjonsbeløp (NOK)
                        </label>
                        <p className="text-[11px] text-zinc-400 mb-2">
                          Sender automatisk refusjonskvittering til {booking.email}.
                        </p>
                        <input
                          type="number"
                          min="1"
                          max={vippsPaid}
                          step="any"
                          value={refundAmountInput}
                          onChange={(e) => setRefundAmountInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-base sm:text-sm text-white tabular-nums focus:outline-none focus:border-white/35"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="apple-press px-3 py-1.5 rounded-lg bg-white/[0.07] text-xs text-zinc-300 cursor-pointer"
                        >
                          Avbryt
                        </button>
                        <button
                          type="button"
                          disabled={busyAction || !(Number(refundAmountInput) > 0)}
                          onClick={async () => {
                            const amt = Number(refundAmountInput);
                            if (!(amt > 0)) return;
                            setBusyAction(true);
                            await onVippsAction(booking.id, "refund", amt);
                            setBusyAction(false);
                            setConfirmAction(null);
                          }}
                          className="apple-press px-3.5 py-1.5 rounded-lg bg-red-500/80 hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          Bekreft refusjon
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
