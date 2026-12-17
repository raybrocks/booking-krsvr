"use client";

import React, { useState, useEffect, useRef } from "react";
import { 
  X, 
  Loader2, 
  Users, 
  Calendar, 
  Clock, 
  Mail, 
  Phone, 
  Building2, 
  Gamepad2, 
  Save, 
  Plus, 
  Minus, 
  RotateCcw,
  Tag,
  Lock,
  Copy,
  Check,
  Gift,
  AlertTriangle,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import RedeemBookingGiftCardModal from "./RedeemBookingGiftCardModal";
import TacticalSquadEditor from "./TacticalSquadEditor";
import DurationPicker from "./DurationPicker";
import type { DurationConflict } from "@/lib/booking-duration";
import {
  MAX_SQUAD_COUNT,
  PlayerTeamsConfig,
  buildTacticalArenaExportJson,
  buildTacticalArenaExportResult,
  createDefaultManualArrangementTeams,
  createDefaultPlayerTeams,
  isManualArrangementExperience,
  isSquadModuleEnabled,
  isTacticalArenaExperience,
  normalizePlayerTeams,
  resizePlayerTeams,
} from "@/lib/tactical-arena";

export interface ExperienceItem {
  id: string;
  name?: string;
  title?: string;
  maxPlayers?: number;
  type?: string;
  duration?: number;
}

interface EditBookingModalProps {
  booking: any | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedBooking: any) => Promise<void> | void;
  onOpenSessionPlanner?: (bookingId: string) => void;
  experiences: ExperienceItem[];
  pricingTiers?: Record<string, number>;
  disabledHeadsets?: string[];
}

const DEFAULT_PRICING_TIERS: Record<string, number> = {
  "1": 460,
  "2": 460,
  "3": 395,
  "4": 395,
  "5": 385,
  "6": 385,
  "7": 385,
  "8": 375,
};

function getTierPricePerPerson(count: number, tiers: Record<string, number>): number {
  const validCount = Math.max(1, count || 1);
  if (validCount === 1) return Number(tiers["1"] ?? tiers["2"] ?? 460);
  const tierKey = validCount >= 8 ? "8" : validCount.toString();
  return Number(tiers[tierKey] ?? 375);
}

export default function EditBookingModal({
  booking,
  isOpen,
  onClose,
  onSave,
  onOpenSessionPlanner,
  experiences,
  pricingTiers = DEFAULT_PRICING_TIERS,
  disabledHeadsets = [],
}: EditBookingModalProps) {
  const [saving, setSaving] = useState(false);

  // Customer Details Form State
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [bookingType, setBookingType] = useState<"private" | "corporate">("private");
  const [companyName, setCompanyName] = useState("");
  const [internalNotes, setInternalNotes] = useState("");

  // Experience & Booking Details State
  const [experienceId, setExperienceId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState(90);
  const [overlapConflicts, setOverlapConflicts] = useState<DurationConflict[]>([]);

  // Players & Names State
  const [players, setPlayers] = useState(1);
  const [playerNames, setPlayerNames] = useState<string[]>([]);
  const [playerTeams, setPlayerTeams] = useState<PlayerTeamsConfig | null>(null);
  const [manualSquadsEnabled, setManualSquadsEnabled] = useState(false);
  const [manualReadyForRoster, setManualReadyForRoster] = useState(false);
  const [sendRosterReadyOnSave, setSendRosterReadyOnSave] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [showStalePlanExportAlert, setShowStalePlanExportAlert] = useState(false);

  const selectedExpObj = experiences.find((e) => e.id === experienceId) || booking?.experience;
  const isNativeTacticalArena = isTacticalArenaExperience(selectedExpObj, experienceId);
  const isManualArrangement = isManualArrangementExperience(selectedExpObj, experienceId);
  const isTacticalArena = isNativeTacticalArena || (isManualArrangement && manualSquadsEnabled);

  const copyPayloadToClipboard = async (
    exportData: Array<{ displayName: string; squad?: string; preferredHeadset?: string }>,
    validNamesCount: number
  ) => {
    const jsonOutput = JSON.stringify(exportData, null, 2);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(jsonOutput);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = jsonOutput;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopiedJson(true);
      toast.success(`Kopierte ${validNamesCount} navn i JSON-format!`);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch (err) {
      console.error("Feil ved kopiering:", err);
      toast.error("Kunne ikke kopiere til utklippstavle");
    }
  };

  const hasUnsavedPlanSourceEdits = Boolean(
    booking?.sessionPlan &&
      booking.sessionPlan.status !== "archived" &&
      (players !== Number(booking.players || 1) ||
        date !== (booking.date || "") ||
        time !== (booking.time || "") ||
        duration !== Number(booking.duration || 90) ||
        JSON.stringify(playerNames) !== JSON.stringify(booking.playerNames || []))
  );

  const handleCopyPlayerNamesJson = async () => {
    const validNames = (playerNames || [])
      .map((n) => (n || "").trim())
      .filter((n) => n.length > 0);

    if (validNames.length === 0) {
      toast.error("Ingen navn å kopiere");
      return;
    }

    const spSummary = booking?.sessionPlan;
    if (isTacticalArena && spSummary && spSummary.status !== "archived") {
      if (spSummary.isStale || spSummary.hasErrors || hasUnsavedPlanSourceEdits) {
        setShowStalePlanExportAlert(true);
        return;
      }

      try {
        const res = await fetch(`/api/admin/bookings/${booking.id}/session-plan?t=${Date.now()}`);
        if (res.ok) {
          const spPayload = await res.json();
          const sp = spPayload?.sessionPlan;
          if (sp && sp.status !== "archived") {
            if (sp.isStale || sp.planData?.hasErrors) {
              setShowStalePlanExportAlert(true);
              return;
            }
            const spExport = buildTacticalArenaExportResult(
              playerNames,
              playerTeams,
              disabledHeadsets,
              {
                sessionPlan: {
                  isStale: sp.isStale,
                  hasErrors: Boolean(sp.planData?.hasErrors),
                  warnings: sp.planData?.warnings || [],
                  players: (sp.planData?.playerSummaries || []).map((ps: any) => ({
                    playerId: ps.playerId,
                    playerIndex: ps.playerIndex,
                    displayName: ps.displayName,
                    squadIndex: ps.squadIndex,
                    squad: ps.squadName,
                    fixedHeadset: ps.fixedHeadset,
                    isRotating: ps.isRotating,
                  })),
                },
              }
            );
            if (!spExport.blocked && spExport.players.length > 0) {
              await copyPayloadToClipboard(spExport.players, spExport.players.length);
              return;
            }
          }
        }
      } catch (err) {
        console.error("Failed to load SessionPlan JSON export from EditBookingModal:", err);
      }
    }

    const exportData = isTacticalArena
      ? buildTacticalArenaExportJson(playerNames, playerTeams, disabledHeadsets)
      : validNames.map((name) => ({ displayName: name }));

    await copyPayloadToClipboard(exportData, validNames.length);
  };

  // Price & Payment State
  const [totalPrice, setTotalPrice] = useState<number>(0);
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [giftCardCode, setGiftCardCode] = useState<string>("");
  const [giftCardAmount, setGiftCardAmount] = useState<number>(0);
  const [showRedeemGiftCardModal, setShowRedeemGiftCardModal] = useState(false);

  // Email Notification State
  const [sendConfirmation, setSendConfirmation] = useState(true);
  const [customEmailText, setCustomEmailText] = useState("");
  const [showCustomEmailInput, setShowCustomEmailInput] = useState(false);

  const initializedBookingId = useRef<string | null>(null);

  // Initialize form ONLY when modal opens for a new booking ID
  useEffect(() => {
    if (isOpen && booking && booking.id !== initializedBookingId.current) {
      initializedBookingId.current = booking.id;
      setFirstName(booking.firstName || "");
      setLastName(booking.lastName || "");
      setEmail(booking.email || "");
      setPhone(booking.phone || "");
      setBookingType(booking.bookingType === "corporate" ? "corporate" : "private");
      setCompanyName(booking.companyName || "");
      setInternalNotes(booking.internalNotes || "");

      const initExpId = booking.experienceId || (experiences[0]?.id || "");
      setExperienceId(initExpId);
      setDate(booking.date || "");
      setTime(booking.time || "");
      setDuration(booking.duration || 90);

      const pCount = Math.max(1, Number(booking.players) || 1);
      setPlayers(pCount);

      // Pad player names array to match players count
      const existingNames = Array.isArray(booking.playerNames) ? [...booking.playerNames] : [];
      while (existingNames.length < pCount) {
        existingNames.push("");
      }
      setPlayerNames(existingNames);

      const initExp = experiences.find((e) => e.id === initExpId) || booking.experience;
      if (isTacticalArenaExperience(initExp, initExpId)) {
        const normalized = normalizePlayerTeams(booking.playerTeams, pCount);
        setManualSquadsEnabled(true);
        setManualReadyForRoster(true);
        setPlayerTeams(normalized || createDefaultPlayerTeams(pCount, 2));
      } else if (isManualArrangementExperience(initExp, initExpId)) {
        const enabled = isSquadModuleEnabled(initExp, initExpId, booking.playerTeams);
        setManualSquadsEnabled(enabled);
        if (enabled) {
          const normalized = normalizePlayerTeams(booking.playerTeams, pCount);
          setManualReadyForRoster(normalized?.readyForRoster === true);
          setPlayerTeams(
            normalized ||
              createDefaultManualArrangementTeams(pCount, {
                enabled: true,
                readyForRoster: false,
                squadCount: 2,
              })
          );
        } else {
          setManualReadyForRoster(false);
          setPlayerTeams(null);
        }
      } else {
        setManualSquadsEnabled(false);
        setManualReadyForRoster(false);
        setPlayerTeams(null);
      }

      setTotalPrice(Number(booking.totalPrice) || 0);
      setAmountPaid(Number(booking.amountPaid) || 0);
      setGiftCardCode(booking.giftCardCode || "");
      setGiftCardAmount(Number(booking.giftCardAmount) || 0);

      setSendConfirmation(true);
      setSendRosterReadyOnSave(false);
      setCustomEmailText("");
      setShowCustomEmailInput(false);
      setShowStalePlanExportAlert(false);
      setOverlapConflicts([]);
    } else if (!isOpen) {
      initializedBookingId.current = null;
    }
  }, [isOpen, booking, experiences]);

  if (!isOpen || !booking) return null;

  // Handler for changing player count
  const handlePlayerCountChange = (newCount: number) => {
    const validCount = Math.max(1, Math.min(64, newCount));
    const previousPlayers = Math.max(1, players);
    setPlayers(validCount);

    // Adjust player names array
    setPlayerNames((prev) => {
      const next = [...prev];
      if (validCount > next.length) {
        while (next.length < validCount) {
          next.push("");
        }
      } else if (validCount < next.length) {
        next.splice(validCount);
      }
      return next;
    });

    if (isTacticalArena) {
      setPlayerTeams((prev) => resizePlayerTeams(prev, validCount));
    }

    const prevTierPerPerson = getTierPricePerPerson(previousPlayers, pricingTiers);
    const wasFollowingGlobalTier = totalPrice === 0 || Math.round(totalPrice) === Math.round(prevTierPerPerson * previousPlayers);

    if (wasFollowingGlobalTier) {
      const newTierPerPerson = getTierPricePerPerson(validCount, pricingTiers);
      setTotalPrice(newTierPerPerson * validCount);
    } else {
      // Keep custom price per person proportional
      const customPerPerson = totalPrice / previousPlayers;
      setTotalPrice(Math.round(customPerPerson * validCount));
    }
  };

  const handlePlayerNameChange = (index: number, val: string) => {
    setPlayerNames((prev) => {
      const next = [...prev];
      next[index] = val;
      return next;
    });
  };

  const handleApplyTierPricing = () => {
    const perPerson = getTierPricePerPerson(players, pricingTiers);
    const calculated = perPerson * players;
    setTotalPrice(calculated);
    toast.success(`Totalpris satt til ${calculated} NOK (${perPerson} kr/pers)`);
  };

  const effectiveGiftCardUsed = giftCardCode.trim() ? Math.min(totalPrice, Math.max(0, Number(giftCardAmount) || 0)) : 0;
  const settledAmount = Math.max(amountPaid, effectiveGiftCardUsed);
  const remainingPrice = Math.max(0, totalPrice - settledAmount);

  const saveBooking = async (allowOverlap = false) => {
    if (!firstName.trim()) {
      toast.error("Vennligst oppgi fornavn.");
      return;
    }
    if (!experienceId) {
      toast.error("Vennligst velg opplevelse.");
      return;
    }

    setSaving(true);
    try {
      let resolvedPlayerTeams: PlayerTeamsConfig | null = null;
      if (isNativeTacticalArena) {
        resolvedPlayerTeams = playerTeams;
      } else if (isManualArrangement) {
        if (manualSquadsEnabled) {
          const base =
            playerTeams ||
            createDefaultManualArrangementTeams(players, {
              enabled: true,
              readyForRoster: manualReadyForRoster,
              squadCount: 2,
            });
          resolvedPlayerTeams = {
            ...base,
            enabled: true,
            readyForRoster: manualReadyForRoster,
          };
        } else {
          const base =
            playerTeams ||
            createDefaultManualArrangementTeams(players, {
              enabled: false,
              readyForRoster: false,
              squadCount: 2,
            });
          resolvedPlayerTeams = {
            ...base,
            enabled: false,
            readyForRoster: false,
          };
        }
      }

      const payload = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        bookingType,
        companyName: bookingType === "corporate" ? companyName.trim() : null,
        internalNotes: internalNotes.trim() || null,
        experienceId,
        date,
        time,
        duration: Number(duration) || 90,
        allowOverlap,
        players: Number(players) || 1,
        playerNames: playerNames.map((n) => n.trim()),
        playerTeams: resolvedPlayerTeams,
        totalPrice: Number(totalPrice) || 0,
        giftCardCode: giftCardCode.trim() ? giftCardCode.trim().toUpperCase() : null,
        giftCardAmount: giftCardCode.trim() ? Math.max(0, Number(giftCardAmount) || 0) : 0,
        sendConfirmation,
        sendRosterReadyEmail: Boolean(
          isManualArrangement &&
            manualSquadsEnabled &&
            manualReadyForRoster &&
            sendRosterReadyOnSave
        ),
        customEmailText: showCustomEmailInput ? customEmailText.trim() : "",
      };

      const res = await fetch(`/api/admin/bookings/${booking.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json();
        if (res.status === 409 && errData?.requiresOverride && Array.isArray(errData.conflicts)) {
          setOverlapConflicts(errData.conflicts);
          return;
        }
        throw new Error(errData.error || "Kunne ikke oppdatere booking");
      }

      const updated = await res.json();
      setOverlapConflicts([]);
      await onSave(updated);
      toast.success(sendConfirmation && email ? "Booking oppdatert og bekreftelse sendt til kunden!" : "Booking ble oppdatert!");
      onClose();
    } catch (err: any) {
      console.error("Error saving booking:", err);
      toast.error(err.message || "Feil ved lagring av booking");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveBooking(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-black/70 backdrop-blur-[2px] overflow-y-auto">
      <div 
        className="relative w-full max-w-3xl bg-[#141417] border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="apple-chrome flex items-center justify-between px-6 py-4 border-b border-white/[0.08] sticky top-0 z-10">
          <div>
            <h2 className="apple-display text-lg font-semibold text-white flex items-center gap-2">
              Rediger booking
              <span className="text-xs font-mono font-normal text-zinc-400 bg-white/[0.06] px-2 py-0.5 rounded-md">
                #{booking.id.substring(0, 8)}
              </span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Endre kundedetaljer, opplevelse, deltakere, navneliste og pris.
            </p>
          </div>
          <button
            onClick={onClose}
            className="apple-press p-2 text-zinc-400 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] rounded-full transition-colors"
            title="Lukk"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto flex-1 text-sm">
          {/* Section 1: Kundeinformasjon */}
          <div className="space-y-3">
            <h3 className="text-xs uppercase tracking-wider font-semibold text-zinc-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Kundeinformasjon
            </h3>
            
            {/* Kundetype Toggle */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setBookingType("private")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  bookingType === "private" 
                    ? "bg-white text-black shadow-sm" 
                    : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
                }`}
              >
                Privatperson
              </button>
              <button
                type="button"
                onClick={() => setBookingType("corporate")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  bookingType === "corporate" 
                    ? "bg-white text-black shadow-sm" 
                    : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
                }`}
              >
                Bedrift
              </button>
            </div>

            {bookingType === "corporate" && (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Bedriftsnavn
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Bedrift AS"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-white focus:outline-none focus:border-white/35"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Fornavn *
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-white/35"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Etternavn
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-white/35"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  E-postadresse
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-white focus:outline-none focus:border-white/35"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Telefon
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-white focus:outline-none focus:border-white/35"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Interne notater / Kommentarer
              </label>
              <textarea
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="F.eks. spesielle ønsker, matservering, firmaavtale..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-white/35"
              />
            </div>
          </div>

          <hr className="border-zinc-800/80" />

          {/* Section 2: Opplevelse, Dato & Tid */}
          <div className="space-y-3">
            <h3 className="text-xs uppercase tracking-wider font-semibold text-zinc-300 flex items-center gap-1.5">
              <Gamepad2 className="w-3.5 h-3.5" />
              Opplevelse, Dato & Tid
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Valgt Opplevelse *
                </label>
                <select
                  value={experienceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setExperienceId(nextId);
                    const nextExp = experiences.find((ex) => ex.id === nextId);
                    if (isTacticalArenaExperience(nextExp, nextId)) {
                      setManualSquadsEnabled(true);
                      setManualReadyForRoster(true);
                      setPlayerTeams((prev) =>
                        prev ? resizePlayerTeams(prev, players) : createDefaultPlayerTeams(players, 2)
                      );
                    } else if (isManualArrangementExperience(nextExp, nextId)) {
                      setManualSquadsEnabled(true);
                      setManualReadyForRoster(false);
                      setPlayerTeams((prev) =>
                        prev
                          ? {
                              ...resizePlayerTeams(prev, players),
                              enabled: true,
                              readyForRoster: false,
                            }
                          : createDefaultManualArrangementTeams(players, {
                              enabled: true,
                              readyForRoster: false,
                              squadCount: 2,
                            })
                      );
                    } else {
                      setManualSquadsEnabled(false);
                      setManualReadyForRoster(false);
                      setPlayerTeams(null);
                    }
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-white/35 cursor-pointer"
                >
                  <optgroup label="Arrangementer & Pakker (Manuell)">
                    <option value="teambuilding" className="bg-zinc-900 font-medium">Teambuilding</option>
                    <option value="bursdag" className="bg-zinc-900 font-medium">Bursdag</option>
                    <option value="utdrikningslag" className="bg-zinc-900 font-medium">Utdrikningslag</option>
                    <option value="julebord" className="bg-zinc-900 font-medium">Julebord</option>
                    <option value="vr-on-site" className="bg-zinc-900 font-medium">VR On-Site</option>
                    <option value="arrangement" className="bg-zinc-900 font-medium">Arrangement</option>
                  </optgroup>
                  <optgroup label="Spill & Aktiviteter">
                    {experiences.filter(exp => exp.type !== "System" && !["teambuilding", "bursdag", "utdrikningslag", "julebord", "vr-on-site", "arrangement", "system-slot-block"].includes(exp.id)).map((exp) => (
                      <option key={exp.id} value={exp.id} className="bg-zinc-900">
                        {exp.title || exp.name || exp.id} {exp.maxPlayers ? `(Maks ${exp.maxPlayers} pers)` : ""}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Dato
                </label>
                <div className="flex items-center gap-2 w-full min-w-0 h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                  <Calendar className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      if (overlapConflicts.length > 0) setOverlapConflicts([]);
                    }}
                    className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Starttid
                </label>
                <div className="flex items-center gap-2 w-full min-w-0 h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                  <Clock className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                  <input
                    type="text"
                    value={time}
                    placeholder="12:00"
                    onChange={(e) => {
                      setTime(e.target.value);
                      if (overlapConflicts.length > 0) setOverlapConflicts([]);
                    }}
                    className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Varighet (minutter)
                </label>
                <DurationPicker
                  value={duration}
                  onChange={(nextMins) => {
                    setDuration(nextMins);
                    if (overlapConflicts.length > 0) setOverlapConflicts([]);
                  }}
                  startTime={time}
                  disabled={saving}
                />
              </div>
            </div>
          </div>

          <hr className="border-zinc-800/80" />

          {/* Section 3: Antall Spillere & Navneliste */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs uppercase tracking-wider font-semibold text-zinc-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                Deltakere & Navneliste
              </h3>
              <div className="flex items-center gap-2">
                {playerNames.filter((n) => (n || "").trim().length > 0).length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopyPlayerNamesJson}
                    className="text-[11px] font-medium text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/80 px-2 py-0.5 rounded flex items-center gap-1 transition-all shadow-sm active:scale-95"
                    title="Kopier navneliste i JSON-format"
                  >
                    {copiedJson ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400 font-semibold">Kopiert JSON!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-zinc-400" />
                        <span>Kopier JSON</span>
                      </>
                    )}
                  </button>
                )}
                <span className="text-xs text-zinc-400">
                  {playerNames.filter((n) => (n || "").trim().length > 0).length} av {players} navn registrert
                </span>
              </div>
            </div>

            {showStalePlanExportAlert && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start gap-2 text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Øktplanen er utdatert, har konflikter eller ulagrede endringer</div>
                    <p className="text-amber-100/85 mt-0.5">
                      Lagre/revalider i Session Planner før XRcade-eksport, eller velg eksplisitt standardeksport uten øktplan.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenSessionPlanner && booking?.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowStalePlanExportAlert(false);
                        onOpenSessionPlanner(booking.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-black font-semibold cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Åpne Session Planner & revalider</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      setShowStalePlanExportAlert(false);
                      const fallback = buildTacticalArenaExportResult(
                        playerNames,
                        playerTeams,
                        disabledHeadsets,
                        {
                          sessionPlan: {
                            isStale: true,
                            hasErrors: Boolean(booking?.sessionPlan?.hasErrors),
                            players: [],
                          },
                          allowFallbackOnInvalidPlan: true,
                        }
                      );
                      await copyPayloadToClipboard(fallback.players, fallback.players.length);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-100 font-medium cursor-pointer"
                  >
                    Bruk enkel standardeksport uten øktplan
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStalePlanExportAlert(false)}
                    className="px-2 py-1 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Avbryt
                  </button>
                </div>
              </div>
            )}

            {/* Players Stepper */}
            <div className="flex items-center gap-4 bg-zinc-950/70 p-3.5 rounded-xl border border-zinc-800">
              <span className="text-xs font-medium text-zinc-300">Antall spillere:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePlayerCountChange(players - 1)}
                  disabled={players <= 1}
                  className="w-8 h-8 flex items-center justify-center bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none text-white rounded-lg border border-zinc-700 transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center font-bold text-base text-white">
                  {players}
                </span>
                <button
                  type="button"
                  onClick={() => handlePlayerCountChange(players + 1)}
                  disabled={players >= 64}
                  className="w-8 h-8 flex items-center justify-center bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none text-white rounded-lg border border-zinc-700 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <span className="text-xs text-zinc-500 italic ml-auto hidden sm:inline">
                Endring av antall justerer automatisk restpris.
              </span>
            </div>

            {isManualArrangement && (
              <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualSquadsEnabled}
                    onChange={(e) => {
                      const nextEnabled = e.target.checked;
                      setManualSquadsEnabled(nextEnabled);
                      if (nextEnabled) {
                        setPlayerTeams((prev) =>
                          prev
                            ? { ...resizePlayerTeams(prev, players), enabled: true }
                            : createDefaultManualArrangementTeams(players, {
                                enabled: true,
                                readyForRoster: manualReadyForRoster,
                                squadCount: 2,
                              })
                        );
                      } else {
                        setManualReadyForRoster(false);
                        setSendRosterReadyOnSave(false);
                      }
                    }}
                    className="mt-0.5 w-4 h-4 accent-white rounded border-zinc-700 bg-zinc-900 cursor-pointer shrink-0"
                  />
                  <div>
                    <span className="text-xs font-medium text-zinc-200 block">
                      Aktiver laginndeling (Tactical Arena)
                    </span>
                    <span className="text-[11px] text-zinc-400 block mt-0.5">
                      Lar dere dele inn i lag (2–20 lag) og eksportere JSON med VR1–VR10 headset.
                    </span>
                  </div>
                </label>

                {manualSquadsEnabled && (
                  <label className="flex items-start gap-2.5 cursor-pointer pt-2 border-t border-zinc-800/70">
                    <input
                      type="checkbox"
                      checked={manualReadyForRoster}
                      onChange={(e) => {
                        const nextReady = e.target.checked;
                        setManualReadyForRoster(nextReady);
                        setPlayerTeams((prev) => ({
                          ...(prev
                            ? resizePlayerTeams(prev, players)
                            : createDefaultManualArrangementTeams(players)),
                          enabled: true,
                          readyForRoster: nextReady,
                        }));
                        if (!nextReady) setSendRosterReadyOnSave(false);
                      }}
                      className="mt-0.5 w-4 h-4 accent-white rounded border-zinc-700 bg-zinc-900 cursor-pointer shrink-0"
                    />
                    <div>
                      <span className="text-xs font-medium text-zinc-200 block">
                        Klar for navneliste og laginndeling (åpen for kunde)
                      </span>
                      <span className="text-[11px] text-zinc-400 block mt-0.5">
                        Når denne er på, kan kunden fylle ut spillernavn og fordele spillere på valgt antall lag.
                      </span>
                    </div>
                  </label>
                )}
              </div>
            )}

            {/* Player Names Input List or Tactical Squad Editor */}
            {isTacticalArena ? (
              <div className="max-h-96 overflow-y-auto pr-1">
                <TacticalSquadEditor
                  variant="admin"
                  locale="no"
                  players={players}
                  playerNames={playerNames}
                  onPlayerNamesChange={setPlayerNames}
                  playerTeams={playerTeams}
                  onPlayerTeamsChange={setPlayerTeams}
                  leadBookerFirstName={firstName}
                  maxSquadCount={isManualArrangement ? MAX_SQUAD_COUNT : 3}
                  disabledHeadsets={disabledHeadsets}
                  sessionPlanHeadsets={
                    booking?.sessionPlan &&
                    booking.sessionPlan.status !== "archived" &&
                    !booking.sessionPlan.isStale &&
                    !booking.sessionPlan.hasErrors &&
                    !hasUnsavedPlanSourceEdits
                      ? booking.sessionPlan.playerHeadsets
                      : undefined
                  }
                  sessionPlanVersion={booking?.sessionPlan?.version}
                />
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {Array.from({ length: players }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs font-medium text-zinc-500 w-16 text-right">
                      Spiller {idx + 1}:
                    </span>
                    <input
                      type="text"
                      value={playerNames[idx] || ""}
                      onChange={(e) => handlePlayerNameChange(idx, e.target.value)}
                      placeholder={`Fornavn på deltaker ${idx + 1}...`}
                      className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-base sm:text-xs text-white focus:outline-none focus:border-white/35"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <hr className="border-zinc-800/80" />

          {/* Section 4: Pris & Restbeløp */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs uppercase tracking-wider font-semibold text-zinc-300 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5" />
                Prisberegning & Restpris
              </h3>
              <button
                type="button"
                onClick={handleApplyTierPricing}
                className="text-xs text-zinc-200 hover:text-white flex items-center gap-1 transition-colors"
                title="Beregn pris etter standard tabell"
              >
                <RotateCcw className="w-3 h-3" />
                Kalkuler fra prisstige
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-zinc-950/70 p-4 rounded-xl border border-zinc-800">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Pris per pers (NOK)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={players > 0 ? Math.round((totalPrice / players) * 100) / 100 : 0}
                  onChange={(e) => {
                    const perPers = Math.max(0, Number(e.target.value) || 0);
                    setTotalPrice(Math.round(perPers * Math.max(1, players)));
                  }}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm font-bold text-white focus:outline-none focus:border-white/35"
                />
                <span className="text-[10px] text-zinc-500 mt-1 block">
                  Global: {getTierPricePerPerson(players, pricingTiers)} kr/pers
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Totalpris (NOK)
                </label>
                <input
                  type="number"
                  min="0"
                  value={totalPrice}
                  onChange={(e) => setTotalPrice(Number(e.target.value))}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm font-bold text-white focus:outline-none focus:border-white/35"
                />
                <span className="text-[10px] text-zinc-500 mt-1 block">
                  {players} pers × {players > 0 ? Math.round(totalPrice / players) : 0} kr
                </span>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-400 mb-1 flex items-center justify-between">
                  <span>Innbetalt beløp (NOK)</span>
                  <span className="text-[10px] text-zinc-500 font-normal flex items-center gap-1">
                    <Lock className="w-3 h-3 text-zinc-500" /> Låst
                  </span>
                </label>
                <div className="w-full bg-zinc-950/80 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm font-bold text-emerald-400 flex items-center justify-between">
                  <span>{amountPaid} NOK</span>
                  <span className="text-[10px] text-zinc-500 font-normal">
                    {effectiveGiftCardUsed > 0
                      ? `Gavekort ${effectiveGiftCardUsed} + ${Math.max(0, amountPaid - effectiveGiftCardUsed)}`
                      : amountPaid > 0
                      ? "Vipps / Kort"
                      : "0 NOK"}
                  </span>
                </div>
                <span className="text-[10px] text-zinc-500 mt-1 block">
                  Registrert via betalingsløsning
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Gjenstående restpris
                </label>
                <div className={`px-3 py-1.5 rounded-lg border text-sm font-bold flex items-center justify-between ${
                  remainingPrice === 0 
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                }`}>
                  <span>{remainingPrice} NOK</span>
                  <span className="text-[10px] font-normal uppercase">
                    {remainingPrice === 0 ? "Oppgjort" : "Gjenstår"}
                  </span>
                </div>
                <span className="text-[10px] text-zinc-500 mt-1 block">
                  {remainingPrice > 0 ? (booking.paymentType === 'terminal' ? "Betales i kortterminal ved ankomst" : "Betales ved oppmøte") : "Fullt betalt"}
                </span>

                {['terminal', 'manual'].includes(booking.paymentType) && remainingPrice > 0 && booking.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm(`Bekreft at kunden har betalt ${remainingPrice} NOK i kortterminalen.`)) return;
                      try {
                        const res = await fetch(`/api/admin/bookings/${booking.id}/mark-paid`, { method: 'POST' });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Feil ved registrering');
                        const paidAmount = Number(data.booking?.amountPaid ?? booking.totalPrice ?? totalPrice);
                        setAmountPaid(paidAmount);
                        await onSave({
                          ...booking,
                          ...(data.booking || {}),
                          amountPaid: paidAmount,
                          status: data.booking?.status || 'confirmed',
                          paymentType: data.booking?.paymentType || 'terminal',
                          vippsStatus: 'TERMINAL_BETALT',
                        });
                        toast.success(data.message || "Markert som betalt i terminal!");
                      } catch (e: any) {
                        toast.error(e.message);
                      }
                    }}
                    className="mt-2 w-full py-1.5 px-3 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-medium transition-colors text-center cursor-pointer"
                  >
                    ✓ Registrer betalt i terminal ({remainingPrice} NOK)
                  </button>
                )}

                {remainingPrice > 0 && booking.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => setShowRedeemGiftCardModal(true)}
                    className="mt-2 w-full py-1.5 px-3 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-medium transition-colors text-center cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    Trekk gavekort direkte
                  </button>
                )}
              </div>
            </div>

            {/* Gavekortkobling (hvis gavekort ble brukt eller skal registreres) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-zinc-950/50 p-3.5 rounded-xl border border-zinc-800/80">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Gavekortkode (valgfritt)
                </label>
                <input
                  type="text"
                  value={giftCardCode}
                  onChange={(e) => setGiftCardCode(e.target.value.toUpperCase())}
                  placeholder="F.eks. KRS-C956-B7K5"
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-white/35"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Gavekortbeløp brukt (NOK)
                </label>
                <input
                  type="number"
                  min="0"
                  value={giftCardAmount}
                  onChange={(e) => setGiftCardAmount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-white/35"
                />
              </div>
            </div>
          </div>

          <hr className="border-zinc-800/80" />

          {/* Section 5: E-postbekreftelse */}
          <div className="p-4 bg-zinc-950/70 rounded-xl border border-zinc-800 space-y-3">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                id="sendConfirmation"
                checked={sendConfirmation}
                onChange={(e) => setSendConfirmation(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-zinc-700 bg-zinc-900 accent-white text-white focus:ring-white/30 cursor-pointer"
              />
              <div className="flex-1">
                <label htmlFor="sendConfirmation" className="text-xs font-medium text-zinc-200 cursor-pointer select-none flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-zinc-300" />
                  Send oppdatert bekreftelse på e-post til kunden
                </label>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Sender automatisk en oppdatert bekreftelse til <span className="text-zinc-200 font-mono">{email || "kunden"}</span> med ny dato, tidspunkt, opplevelse og navneliste.
                </p>
              </div>
            </div>

                {sendConfirmation && (
                  <div className="pt-2 pl-7 border-t border-zinc-800/60">
                    {!showCustomEmailInput ? (
                      <button
                        type="button"
                        onClick={() => setShowCustomEmailInput(true)}
                        className="text-xs text-zinc-200 hover:text-white transition-colors underline decoration-dotted underline-offset-2"
                      >
                        + Legg til personlig melding i e-posten (valgfritt)
                      </button>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-medium text-zinc-300">
                            Personlig melding i e-posten:
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setShowCustomEmailInput(false);
                              setCustomEmailText("");
                            }}
                            className="text-[11px] text-zinc-500 hover:text-zinc-300"
                          >
                            Fjern melding
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={customEmailText}
                          onChange={(e) => setCustomEmailText(e.target.value)}
                          placeholder="F.eks: Hei! Vi har nå flyttet bookingen deres til ny dato som avtalt..."
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-2.5 text-base sm:text-xs text-white focus:outline-none focus:border-white/35"
                        />
                      </div>
                    )}
                  </div>
                )}

                {isManualArrangement && manualSquadsEnabled && manualReadyForRoster && email && (
                  <div className="pt-2 border-t border-zinc-800/60 flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="sendRosterReadyOnSave"
                      checked={sendRosterReadyOnSave}
                      onChange={(e) => setSendRosterReadyOnSave(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-zinc-700 bg-zinc-900 accent-white cursor-pointer"
                    />
                    <label htmlFor="sendRosterReadyOnSave" className="text-xs text-zinc-200 cursor-pointer select-none">
                      Send også egen e-post til kunden om at navneliste og laginndeling ({playerTeams?.squadCount ?? 2} lag) er klar
                    </label>
                  </div>
                )}
              </div>

          {/* Overlap Conflict Warning */}
          {overlapConflicts.length > 0 && (
            <div className="rounded-2xl bg-amber-500/12 border border-amber-500/30 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold">
                    Valgt tidspunkt og varighet overlapper med:
                  </p>
                  <ul className="space-y-0.5 text-[11px] text-amber-100/90 tabular-nums">
                    {overlapConflicts.map((c) => (
                      <li key={c.id}>
                        {c.time}–{c.endTime} · {c.label}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setOverlapConflicts([])}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
                >
                  Avbryt
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveBooking(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Lagre likevel
                </button>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-4 flex items-center justify-end gap-3 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-semibold border border-zinc-700 transition-colors"
            >
              Avbryt
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-white hover:bg-zinc-200 disabled:opacity-50 text-black rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-sm"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Lagrer...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Lagre endringer
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <RedeemBookingGiftCardModal
        booking={{
          ...booking,
          totalPrice,
          amountPaid,
          giftCardCode,
          giftCardAmount,
        }}
        isOpen={showRedeemGiftCardModal}
        onClose={() => setShowRedeemGiftCardModal(false)}
        onRedeemed={async (updated) => {
          setGiftCardCode(updated.giftCardCode || "");
          setGiftCardAmount(Number(updated.giftCardAmount) || 0);
          setAmountPaid(Number(updated.amountPaid) || 0);
          await onSave(updated);
        }}
      />
    </div>
  );
}
