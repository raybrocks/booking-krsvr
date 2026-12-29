"use client";

import React, { useCallback, useEffect, useState, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  Loader2,
  Calendar as CalendarIcon,
  Clock4,
  Settings,
  Gamepad2,
  ListOrdered,
  Plus,
  Wallet,
  Menu,
  X,
  LogOut,
  MailQuestion,
  Star,
  Building2,
  Copy,
  Check,
  Bell,
  Gift,
  ChevronRight,
  Users,
  Search,
  ArrowUpDown,
  Lock,
  RectangleGoggles,
  ChevronDown,
  Trophy,
  AlertTriangle,
} from "lucide-react";
import {
  ALL_HEADSETS,
  PlayerTeamsConfig,
  buildTacticalArenaAssignments,
  buildTacticalArenaExportJson,
  buildTacticalArenaExportResult,
  isManualArrangementAwaitingPrep,
  isSquadModuleEnabled,
  normalizeDisabledHeadsets,
} from "@/lib/tactical-arena";
import type { DurationConflict } from "@/lib/booking-duration";
import { toast } from "sonner";
import { createClient } from "@/utils/supabase/client";
import SettingsManager from "./SettingsManager";
import ExperiencesManager from "./ExperiencesManager";
import TransactionsManager from "./TransactionsManager";
import ManualBookingManager, { ManualBookingInitialData } from "./ManualBookingManager";
import ShiftManager from "./ShiftManager";
import EmployeesManager from "./EmployeesManager";
import InquiriesManager, { ContactInquiryItem } from "./InquiriesManager";
import ClientsManager from "./ClientsManager";
import EditBookingModal from "./EditBookingModal";
import ReviewRequestModal from "./ReviewRequestModal";
import AdminGiftCardsTab from "./AdminGiftCardsTab";
import RedeemBookingGiftCardModal from "./RedeemBookingGiftCardModal";
import FikenInvoiceDraftModal from "./FikenInvoiceDraftModal";
import BookingInspectorSheet from "./BookingInspectorSheet";
import ClosedScheduleInspectorSheet from "./ClosedScheduleInspectorSheet";
import AdminNotificationsManager from "./AdminNotificationsManager";
import SessionPlannerModal from "./SessionPlannerModal";
import TournamentsManager from "./TournamentsManager";
import { getBookingPaymentBreakdown, getPaymentDisplayFlags } from "@/lib/booking-utils";
import {
  buildClosedScheduleItems,
  ClosedScheduleItem,
  getBookingTimeRange,
  getDateBadgeParts,
  getIsoWeekInfo,
  getNorwegianWeekday,
} from "@/lib/closed-schedule";

type AdminTab =
  | "upcoming"
  | "tournaments"
  | "archive"
  | "inquiries"
  | "notifications"
  | "experiences"
  | "clients"
  | "transactions"
  | "giftcards"
  | "settings"
  | "manual"
  | "shifts"
  | "employees";

const VALID_ADMIN_TABS: AdminTab[] = [
  "upcoming",
  "tournaments",
  "archive",
  "inquiries",
  "notifications",
  "experiences",
  "clients",
  "transactions",
  "giftcards",
  "settings",
  "manual",
  "shifts",
  "employees",
];

const playDing = () => {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;

    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(800, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(1200, context.currentTime + 0.1);

    gainNode.gain.setValueAtTime(0, context.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.5, context.currentTime + 0.05);
    gainNode.gain.exponentialRampToValueAtTime(0.01, context.currentTime + 0.5);

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);

    oscillator.start();
    oscillator.stop(context.currentTime + 0.5);
  } catch (error) {
    console.error("Error playing audio ding:", error);
  }
};

const formatDateShort = (dateStr: string) => {
  if (!dateStr) return "";
  if (dateStr.includes("-")) {
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      const year = parts[0].slice(-2);
      const month = parts[1];
      const day = parts[2];
      return `${day}.${month}.${year}`;
    }
  }
  return dateStr;
};

type ScheduleListEntry =
  | { kind: "booking"; id: string; date: string; sortTime: string; booking: any }
  | { kind: "closed"; id: string; date: string; sortTime: string; closed: ClosedScheduleItem };

type BacklogHorizon =
  | "this_week"
  | "next_week"
  | "next_30_days"
  | "this_month"
  | "next_3_months"
  | "total";

const BACKLOG_FILTERS: Array<{ id: BacklogHorizon; label: string }> = [
  { id: "this_week", label: "Denne uke" },
  { id: "next_week", label: "Neste uke" },
  { id: "next_30_days", label: "Neste 30 dager" },
  { id: "this_month", label: "Inneværende måned" },
  { id: "next_3_months", label: "3 mnd frem" },
  { id: "total", label: "Totalt" },
];

const addDaysUtcStr = (dateStr: string, days: number) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

const addMonthsUtcStr = (dateStr: string, months: number) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  const firstOfTarget = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0)
  ).getUTCDate();
  return new Date(
    Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), Math.min(d, lastDay))
  )
    .toISOString()
    .slice(0, 10);
};

const getBacklogDateBounds = (todayStr: string, horizon: BacklogHorizon) => {
  const [y, m, d] = todayStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7; // 1 (Mon) .. 7 (Sun)

  switch (horizon) {
    case "this_week":
      return {
        start: addDaysUtcStr(todayStr, 1 - dayNum),
        end: addDaysUtcStr(todayStr, 7 - dayNum),
      };
    case "next_week":
      return {
        start: addDaysUtcStr(todayStr, 8 - dayNum),
        end: addDaysUtcStr(todayStr, 14 - dayNum),
      };
    case "this_month": {
      const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      return { start: todayStr, end: monthEnd };
    }
    case "next_30_days":
      return { start: todayStr, end: addDaysUtcStr(todayStr, 30) };
    case "next_3_months":
      return { start: todayStr, end: addMonthsUtcStr(todayStr, 3) };
    case "total":
    default:
      return { start: todayStr, end: null as string | null };
  }
};

export default function AdminDashboard() {
  const shouldReduceMotion = useReducedMotion();
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTabState] = useState<AdminTab>("upcoming");

  const setActiveTab = useCallback((tab: AdminTab) => {
    setActiveTabState(tab);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (tab === "upcoming") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", tab);
    }
    if (tab !== "transactions") url.searchParams.delete("view");
    if (tab !== "settings") url.searchParams.delete("subtab");
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.pushState({ tab }, "", nextUrl);
    }
  }, []);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const isFirstLoad = useRef(true);
  const notifiedBookingIds = useRef<Set<string>>(new Set());

  // Manual booking pre-fill state, Inquiries & Notifications counts
  const [manualBookingInitialData, setManualBookingInitialData] = useState<ManualBookingInitialData | null>(null);
  const [newInquiriesCount, setNewInquiriesCount] = useState<number>(0);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [currentUserRole, setCurrentUserRole] = useState<string>("gamemaster");
  const [settingsInitialSubTab, setSettingsInitialSubTab] = useState<"hours" | "general" | "tactical" | "push" | "discounts" | "emails">("hours");

  // Sorting and Filtering State
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: "asc" | "desc" }>({
    key: "dateTime",
    direction: "asc",
  });
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [archiveTimeFilter, setArchiveTimeFilter] = useState<"upcoming" | "past">("past");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [backlogHorizon, setBacklogHorizon] = useState<BacklogHorizon>("this_week");
  const [experiencesMap, setExperiencesMap] = useState<Record<string, string>>({});
  const [experiencesList, setExperiencesList] = useState<any[]>([]);
  const [pricingTiers, setPricingTiers] = useState<Record<string, number> | undefined>(undefined);
  const [specialHours, setSpecialHours] = useState<Record<string, string[]>>({});
  const [closedDayNotes, setClosedDayNotes] = useState<Record<string, string>>({});
  const [disabledHeadsets, setDisabledHeadsets] = useState<string[]>([]);
  const [headsetPanelOpen, setHeadsetPanelOpen] = useState(false);
  const fetchDataRef = useRef<(() => Promise<void>) | null>(null);
  const didInitialTabEffectRef = useRef(false);

  // Modals & Inspector
  const [inspectedBookingId, setInspectedBookingId] = useState<string | null>(null);
  const [inspectedClosedId, setInspectedClosedId] = useState<string | null>(null);
  const [editingBooking, setEditingBooking] = useState<any | null>(null);
  const [reviewModalBooking, setReviewModalBooking] = useState<any | null>(null);
  const [redeemGiftCardBooking, setRedeemGiftCardBooking] = useState<any | null>(null);
  const [fikenInvoiceBooking, setFikenInvoiceBooking] = useState<any | null>(null);
  const [resendingEmailId, setResendingEmailId] = useState<string | null>(null);
  const [copiedBookingId, setCopiedBookingId] = useState<string | null>(null);
  const [copiedNameKey, setCopiedNameKey] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sessionPlannerBookingId, setSessionPlannerBookingId] = useState<string | null>(null);
  const [staleExportBooking, setStaleExportBooking] = useState<any | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const supabase = createClient();

  const inspectedBooking = inspectedBookingId
    ? bookings.find((b) => b.id === inspectedBookingId) || null
    : null;

  const copyTextToClipboard = async (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
  };

  const handleCopyPlainText = async (label: string, text: string) => {
    try {
      await copyTextToClipboard(text);
      toast.success(`${label} kopiert`);
    } catch {
      toast.error(`Kunne ikke kopiere ${label.toLowerCase()}`);
    }
  };

  const handleCopySingleName = async (key: string, rawName: string) => {
    const cleanName = (rawName || "").trim();
    if (!cleanName) return;
    try {
      await copyTextToClipboard(cleanName);
      setCopiedNameKey(key);
      toast.success(`Kopierte «${cleanName}»`);
      setTimeout(() => {
        setCopiedNameKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch (err) {
      console.error("Feil ved kopiering av navn:", err);
      toast.error("Kunne ikke kopiere navn");
    }
  };

  const copyExportJsonToClipboard = async (
    bookingId: string,
    exportPayload: Array<{ displayName: string; squad?: string; preferredHeadset?: string }>,
    isTactical: boolean
  ) => {
    const jsonOutput = JSON.stringify(exportPayload, null, 2);
    try {
      await copyTextToClipboard(jsonOutput);
      setCopiedBookingId(bookingId);
      if (isTactical) {
        const fixedCount = exportPayload.filter((p) => Boolean(p.preferredHeadset)).length;
        const rotatingCount = exportPayload.length - fixedCount;
        toast.success(
          rotatingCount > 0
            ? `Kopierte ${exportPayload.length} spillere for Tactical Arena (${fixedCount} faste, ${rotatingCount} rullerer)`
            : `Kopierte ${exportPayload.length} spillere for Tactical Arena`
        );
      } else {
        toast.success(`Kopierte ${exportPayload.length} navn i JSON-format`);
      }
      setTimeout(() => {
        setCopiedBookingId((prev) => (prev === bookingId ? null : prev));
      }, 2000);
    } catch (err) {
      console.error("Feil ved kopiering:", err);
      toast.error("Kunne ikke kopiere til utklippstavle");
    }
  };

  const handleCopyPlayerNames = async (bookingId: string, names: string[], bookingObj?: any) => {
    const validNames = (names || []).map((n) => (n || "").trim()).filter((n) => n.length > 0);
    if (validNames.length === 0) {
      toast.error("Ingen navn å kopiere");
      return;
    }

    const expObj = bookingObj?.experience || experiencesList.find((e) => e.id === bookingObj?.experienceId);
    const isTactical = bookingObj
      ? isSquadModuleEnabled(expObj, bookingObj.experienceId, bookingObj.playerTeams)
      : false;

    const spSummary = bookingObj?.sessionPlan;
    if (isTactical && spSummary && spSummary.status !== "archived") {
      if (spSummary.isStale || spSummary.hasErrors) {
        setStaleExportBooking(bookingObj);
        return;
      }

      try {
        const res = await fetch(`/api/admin/bookings/${bookingId}/session-plan?t=${Date.now()}`);
        if (res.ok) {
          const spPayload = await res.json();
          const sp = spPayload?.sessionPlan;
          if (sp && sp.status !== "archived") {
            if (sp.isStale || sp.planData?.hasErrors) {
              setStaleExportBooking({
                ...bookingObj,
                sessionPlan: {
                  ...spSummary,
                  isStale: sp.isStale,
                  hasErrors: Boolean(sp.planData?.hasErrors),
                },
              });
              return;
            }
            const spExport = buildTacticalArenaExportResult(
              names,
              bookingObj?.playerTeams,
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
              await copyExportJsonToClipboard(bookingId, spExport.players, true);
              return;
            }
          }
        }
      } catch (err) {
        console.error("Failed to fetch SessionPlan for JSON export:", err);
      }
    }

    const exportPayload = isTactical
      ? buildTacticalArenaExportJson(names, bookingObj?.playerTeams, disabledHeadsets)
      : validNames.map((name) => ({ displayName: name }));

    await copyExportJsonToClipboard(bookingId, exportPayload, isTactical);
  };

  const handleToggleHeadset = async (headsetId: string) => {
    const previous = disabledHeadsets;
    const isCurrentlyDisabled = previous.includes(headsetId);
    const optimistic = normalizeDisabledHeadsets(
      isCurrentlyDisabled
        ? previous.filter((h) => h !== headsetId)
        : [...previous, headsetId]
    );
    setDisabledHeadsets(optimistic);

    try {
      const res = await fetch("/api/admin/headsets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disabledHeadsets: optimistic }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setDisabledHeadsets(normalizeDisabledHeadsets(data?.disabledHeadsets));
      toast.success(
        isCurrentlyDisabled
          ? `${headsetId} satt tilbake i drift`
          : `${headsetId} markert ute av drift`
      );
    } catch (err) {
      console.error("Failed to toggle headset status:", err);
      setDisabledHeadsets(previous);
      toast.error(`Kunne ikke oppdatere status for ${headsetId}`);
    }
  };

  const handleUpdatePlayerTeams = async (
    bookingId: string,
    nextPlayerTeams: PlayerTeamsConfig | null,
    options?: { sendRosterReadyEmail?: boolean; silent?: boolean }
  ): Promise<boolean> => {
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerTeams: nextPlayerTeams,
          sendRosterReadyEmail: Boolean(options?.sendRosterReadyEmail),
          silent: options?.silent !== false,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Kunne ikke oppdatere lagoppsett");
      }
      const updated = await res.json();
      setBookings((prev) =>
        prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b))
      );
      if (options?.sendRosterReadyEmail) {
        toast.success("Lagoppsett merket klart og e-post sendt til kunden!");
      } else if (!options?.silent) {
        toast.success("Lagoppsett oppdatert");
      }
      return true;
    } catch (err: any) {
      console.error("Failed to update playerTeams:", err);
      toast.error(err?.message || "Kunne ikke oppdatere lagoppsett");
      return false;
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.reload();
  };

  const fetchNotificationsCount = async () => {
    try {
      const res = await fetch("/api/admin/notifications?summary=1&t=" + Date.now());
      if (res.ok) {
        const data = await res.json();
        if (typeof data.unreadCount === "number") {
          setUnreadNotificationsCount(data.unreadCount);
        }
      }
    } catch (e) {
      console.error("Failed to fetch notifications count:", e);
    }
  };

  const fetchInquiriesCount = async () => {
    try {
      const res = await fetch("/api/admin/inquiries?t=" + Date.now());
      if (res.ok) {
        const data = await res.json();
        const today = new Date().toISOString().split("T")[0];
        const openCount = data.filter((item: any) => {
          const isClosed =
            item.status === "booked" ||
            !!item.bookingId ||
            item.status === "rejected" ||
            (item.date && item.date < today);
          return !isClosed;
        }).length;
        setNewInquiriesCount(openCount);
      }
    } catch (e) {
      console.error("Failed to fetch inquiries count:", e);
    }
  };

  const handleCreateBookingFromInquiry = (inquiry: ContactInquiryItem) => {
    const nameParts = (inquiry.name || "").trim().split(" ");
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "";

    let playersCount = 1;
    if (inquiry.peopleCount) {
      const match = inquiry.peopleCount.match(/\d+/);
      if (match) playersCount = parseInt(match[0], 10) || 1;
    }

    let matchedExpId = "arrangement";
    const eventLower = (
      (inquiry.eventType || "") +
      " " +
      (inquiry.packageType || "") +
      " " +
      (inquiry.message || "")
    ).toLowerCase();
    if (eventLower.includes("teambuilding")) matchedExpId = "teambuilding";
    else if (eventLower.includes("bursdag")) matchedExpId = "bursdag";
    else if (eventLower.includes("utdrikningslag")) matchedExpId = "utdrikningslag";
    else if (eventLower.includes("julebord")) matchedExpId = "julebord";
    else if (eventLower.includes("on-site") || eventLower.includes("onsite")) matchedExpId = "vr-on-site";
    else if (eventLower.includes("arrangement") || eventLower.includes("firma")) matchedExpId = "arrangement";

    let duration = 90;
    if (inquiry.packageType?.includes("2,5") || inquiry.packageType?.includes("150")) duration = 150;
    else if (inquiry.packageType?.includes("2 timer") || inquiry.packageType?.includes("120")) duration = 120;
    else if (inquiry.packageType?.includes("3 timer") || inquiry.packageType?.includes("180")) duration = 180;

    const notesParts = [];
    if (inquiry.eventType) notesParts.push(`Type arrangement: ${inquiry.eventType}`);
    if (inquiry.packageType) notesParts.push(`Pakke: ${inquiry.packageType}`);
    if (inquiry.food) notesParts.push(`Matønsker: ${inquiry.food}`);
    if (inquiry.message) notesParts.push(`Kundens melding: ${inquiry.message}`);
    const internalNotes = notesParts.join("\n\n");

    setManualBookingInitialData({
      firstName,
      lastName,
      email: inquiry.email,
      phone: inquiry.phone || "",
      companyName: inquiry.companyName || "",
      bookingType: inquiry.groupType === "bedrift" || inquiry.companyName ? "corporate" : "private",
      experienceId: matchedExpId,
      date: inquiry.date || "",
      time: inquiry.time || "",
      duration,
      players: playersCount,
      internalNotes,
      inquiryId: inquiry.id,
    });
    setActiveTab("manual");
    setMobileMenuOpen(false);
    toast.info(`Forhåndsutfylte data fra ${inquiry.name}`);
  };

  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

    const syncTabFromUrl = () => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam && VALID_ADMIN_TABS.includes(tabParam as AdminTab)) {
        setActiveTabState(tabParam as AdminTab);
      } else {
        setActiveTabState("upcoming");
      }
      const searchParam = params.get("search");
      if (searchParam) {
        setSearchQuery(searchParam);
      }
    };
    syncTabFromUrl();
    window.addEventListener("popstate", syncTabFromUrl);

    let isMounted = true;
    let inFlight = false;
    let lastPollAt = 0;
    let lastStaticRefreshAt = 0;
    let meLoaded = false;

    const fetchData = async (options?: { includeStatic?: boolean; force?: boolean }) => {
      const includeStatic = options?.includeStatic === true;
      if (inFlight && !options?.force) return;
      inFlight = true;
      lastPollAt = Date.now();
      if (includeStatic) {
        lastStaticRefreshAt = lastPollAt;
      }

      try {
        const shouldFetchMe = includeStatic && !meLoaded;
        const [bookingsRes, experiencesRes, settingsRes, closedNotesRes, headsetsRes, meRes] =
          await Promise.all([
            fetch("/api/admin/bookings"),
            includeStatic ? fetch("/api/experiences?include_test=true") : Promise.resolve(null),
            includeStatic ? fetch("/api/settings") : Promise.resolve(null),
            includeStatic ? fetch("/api/admin/closed-notes") : Promise.resolve(null),
            includeStatic ? fetch("/api/admin/headsets") : Promise.resolve(null),
            shouldFetchMe ? fetch("/api/admin/me") : Promise.resolve(null),
          ]);

        if (!isMounted) return;

        if (meRes?.ok) {
          const meData = await meRes.json().catch(() => null);
          if (!isMounted) return;
          if (meData?.user?.role) {
            setCurrentUserRole(meData.user.role);
            meLoaded = true;
          }
        }

        if (bookingsRes.ok) {
          const data = await bookingsRes.json();
          if (!isMounted) return;
          setBookings(data);
          setLoading(false);

          let newlyConfirmed = false;
          let newlyConfirmedCount = 0;

          data.forEach((docData: any) => {
            const isConfirmed = docData.status === "confirmed" || docData.status === "completed";

            if (isConfirmed && !notifiedBookingIds.current.has(docData.id)) {
              notifiedBookingIds.current.add(docData.id);
              if (!isFirstLoad.current) {
                newlyConfirmed = true;
                newlyConfirmedCount++;
              }
            }
          });

          if (newlyConfirmed) {
            playDing();
            toast.success(`Ny bestilling bekreftet (${newlyConfirmedCount})`);
          }
          isFirstLoad.current = false;
        }

        if (experiencesRes?.ok) {
          const exps = await experiencesRes.json();
          if (!isMounted) return;
          setExperiencesList(exps);
          const expsMap: Record<string, string> = {};
          exps.forEach((e: any) => {
            expsMap[e.id] = e.title || e.name || e.id;
          });
          setExperiencesMap(expsMap);
        }

        if (settingsRes?.ok) {
          const sett = await settingsRes.json();
          if (!isMounted) return;
          if (sett?.pricing?.pricing) {
            setPricingTiers(sett.pricing.pricing);
          } else if (sett?.pricing && typeof sett.pricing === "object") {
            setPricingTiers(sett.pricing);
          } else if (sett?.general?.pricing) {
            setPricingTiers(sett.general.pricing);
          }
          setSpecialHours(
            sett?.general?.specialHours && typeof sett.general.specialHours === "object"
              ? sett.general.specialHours
              : {}
          );
        }

        if (closedNotesRes?.ok) {
          const notesPayload = await closedNotesRes.json();
          if (!isMounted) return;
          setClosedDayNotes(
            notesPayload?.notes && typeof notesPayload.notes === "object"
              ? notesPayload.notes
              : {}
          );
        }

        if (headsetsRes?.ok) {
          const headsetsPayload = await headsetsRes.json();
          if (!isMounted) return;
          setDisabledHeadsets(normalizeDisabledHeadsets(headsetsPayload?.disabledHeadsets));
        }

        fetchInquiriesCount();
        fetchNotificationsCount();
      } catch (error) {
        console.error("Error fetching data:", error);
        if (isMounted) setLoading(false);
      } finally {
        inFlight = false;
      }
    };

    fetchDataRef.current = () => fetchData({ includeStatic: true, force: true });
    void fetchData({ includeStatic: true });

    const intervalData = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void fetchData({ includeStatic: false });
    }, 30000);

    const intervalTime = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      setCurrentTime(Date.now());
    }, 5000);

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      setCurrentTime(now);
      if (now - lastPollAt >= 10000) {
        void fetchData({ includeStatic: now - lastStaticRefreshAt >= 120000 });
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      window.removeEventListener("popstate", syncTabFromUrl);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearInterval(intervalData);
      clearInterval(intervalTime);
    };
  }, []);

  useEffect(() => {
    if (!didInitialTabEffectRef.current) {
      didInitialTabEffectRef.current = true;
      return;
    }
    if (activeTab === "upcoming" || activeTab === "archive") {
      fetchDataRef.current?.();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "upcoming") {
      setSortConfig({ key: "dateTime", direction: "asc" });
    } else if (activeTab === "archive") {
      setSortConfig({
        key: "dateTime",
        direction: archiveTimeFilter === "upcoming" ? "asc" : "desc",
      });
    }
  }, [activeTab, archiveTimeFilter]);

  const handleVippsAction = async (
    bookingId: string,
    action: "capture" | "cancel" | "refund",
    amount?: number
  ) => {
    const loadingToastId = toast.loading(`Behandler Vipps (${action})...`);
    try {
      let res;
      if (action === "capture") {
        const amountOre = amount ? Math.round(amount * 100) : 0;
        res = await fetch("/api/vipps/capture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transactions: [{ bookingId, amount: amountOre }] }),
        });
      } else if (action === "cancel") {
        res = await fetch("/api/vipps/cancel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingId }),
        });
      } else if (action === "refund") {
        const amountOre = amount ? Math.round(amount * 100) : 0;
        res = await fetch("/api/vipps/refund", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingId, amount: amountOre }),
        });
      }

      const data = await res?.json();
      if (res?.ok) {
        toast.success(data?.message || `Vipps ${action} fullført`, { id: loadingToastId });
        setBookings((prev) =>
          prev.map((b) => {
            if (b.id === bookingId) {
              if (action === "refund") return { ...b, vippsStatus: "REFUNDED", status: "cancelled" };
              if (action === "capture")
                return { ...b, vippsStatus: "CAPTURED", status: "confirmed", amountPaid: amount || b.totalPrice };
              if (action === "cancel") return { ...b, vippsStatus: "CANCELLED", status: "cancelled", amountPaid: 0 };
            }
            return b;
          })
        );
      } else {
        toast.error(`Feil: ${data?.error || data?.message || "Ukjent feil"}`, { id: loadingToastId });
      }
    } catch (e: any) {
      toast.error(`Nettverksfeil: ${e.message}`, { id: loadingToastId });
    }
  };

  const handleMarkTerminalPaid = async (bookingId: string) => {
    const loadingToastId = toast.loading("Registrerer betaling...");
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/mark-paid`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Kunne ikke markere som betalt");
      toast.success(data.message || "Betaling registrert i kortterminal", { id: loadingToastId });
      setBookings((prev) =>
        prev.map((b) => {
          if (b.id === bookingId) {
            return {
              ...b,
              amountPaid: data.booking?.amountPaid ?? b.totalPrice,
              status: data.booking?.status || "confirmed",
              paymentType: data.booking?.paymentType || "terminal",
              vippsStatus: "TERMINAL_BETALT",
            };
          }
          return b;
        })
      );
    } catch (err: any) {
      toast.error(err.message || "Feil ved registrering av betaling", { id: loadingToastId });
    }
  };

  const updateBookingStatus = async (id: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error("Failed");
      setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status: newStatus } : b)));
      const label = newStatus === "confirmed" ? "Bekreftet" : newStatus === "pending" ? "Venter" : "Avbestilt";
      toast.success(`Status satt til ${label}`);
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error("Kunne ikke oppdatere status");
    }
  };

  const deleteBooking = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
      setBookings((prev) => prev.filter((b) => b.id !== id));
      toast.success("Booking slettet permanent");
    } catch (error) {
      console.error("Error deleting booking:", error);
      toast.error("Kunne ikke slette booking");
    }
  };

  const handleResendConfirmation = async (booking: any) => {
    if (!booking.email || booking.email.includes("system@sperret")) {
      toast.error("Ingen gyldig e-post registrert på denne bookingen");
      return;
    }

    setResendingEmailId(booking.id);
    const loadingToastId = toast.loading(`Sender bekreftelse til ${booking.email}...`);
    try {
      const res = await fetch(`/api/admin/bookings/${booking.id}/send-confirmation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isUpdate: false }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Kunne ikke sende bekreftelse");
      toast.success(data.message || `Bekreftelse sendt til ${booking.email}`, { id: loadingToastId });
    } catch (err: any) {
      toast.error(err.message || "Kunne ikke sende e-post", { id: loadingToastId });
    } finally {
      setResendingEmailId(null);
    }
  };

  const updateBookingDuration = async (
    id: string,
    nextDuration: number,
    options?: { allowOverlap?: boolean }
  ): Promise<{ ok: boolean; conflicts?: DurationConflict[]; error?: string }> => {
    try {
      const response = await fetch(`/api/admin/bookings/${id}/duration`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          duration: nextDuration,
          allowOverlap: Boolean(options?.allowOverlap),
        }),
      });
      const data = await response.json();
      if (response.status === 409 && data?.requiresOverride) {
        return {
          ok: false,
          conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
          error: data.error,
        };
      }
      if (!response.ok) {
        const msg = data.error || "Feilet ved oppdatering av varighet";
        toast.error(msg);
        return { ok: false, error: msg };
      }
      toast.success(`Varighet oppdatert til ${data.newDuration} min`);
      setBookings((prev) =>
        prev.map((b) => (b.id === id ? { ...b, duration: data.newDuration } : b))
      );
      fetchDataRef.current?.();
      return { ok: true };
    } catch {
      const msg = "Nettverksfeil oppstod.";
      toast.error(msg);
      return { ok: false, error: msg };
    }
  };

  const handleSaveNote = async (id: string, newNote: string): Promise<boolean> => {
    try {
      const response = await fetch(`/api/admin/bookings/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ internalNotes: newNote.trim() }),
      });

      if (!response.ok) {
        toast.error("Feilet ved oppdatering av kommentar");
        return false;
      } else {
        toast.success("Notat lagret");
        setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, internalNotes: newNote.trim() } : b)));
        return true;
      }
    } catch {
      toast.error("Nettverksfeil oppstod.");
      return false;
    }
  };

  const handleSaveClosedReason = async (
    item: ClosedScheduleItem,
    reason: string
  ): Promise<boolean> => {
    const trimmed = reason.trim();
    try {
      const payload =
        item.kind === "closed_days"
          ? { kind: "closed_days", dates: item.dates, reason: trimmed }
          : { kind: "closed_slots", bookingIds: item.bookingIds, reason: trimmed };

      const response = await fetch("/api/admin/closed-notes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data.error || "Kunne ikke lagre årsak");
        return false;
      }

      if (item.kind === "closed_days" && data?.notes && typeof data.notes === "object") {
        setClosedDayNotes(data.notes);
      } else if (item.kind === "closed_slots") {
        const idSet = new Set(item.bookingIds);
        setBookings((prev) =>
          prev.map((b) =>
            idSet.has(b.id) ? { ...b, internalNotes: trimmed || null } : b
          )
        );
      }

      toast.success(trimmed ? "Årsak lagret" : "Årsak fjernet");
      setInspectedClosedId(null);
      return true;
    } catch {
      toast.error("Nettverksfeil oppstod.");
      return false;
    }
  };

  const handleSort = (key: string) => {
    let direction: "asc" | "desc" = "asc";
    if (sortConfig.key === key && sortConfig.direction === "asc") {
      direction = "desc";
    }
    setSortConfig({ key, direction });
  };

  const todayYmd = React.useMemo(() => {
    const now = new Date(currentTime);
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }, [currentTime]);

  const filteredAndSortedBookings = React.useMemo(() => {
    let result = [...bookings];

    if (activeTab === "upcoming") {
      result = result.filter(
        (booking) =>
          booking.status === "confirmed" &&
          booking.date >= todayYmd &&
          booking.bookingType !== "system"
      );
    } else {
      result = result.filter((booking) => {
        if (booking.bookingType === "system") return false;
        if (dateFilter) return true;
        return archiveTimeFilter === "upcoming"
          ? booking.date >= todayYmd
          : booking.date < todayYmd;
      });
    }

    if (activeTab === "archive" && statusFilter !== "all") {
      result = result.filter((booking) => booking.status === statusFilter);
    }

    if (dateFilter) {
      result = result.filter((booking) => booking.date === dateFilter);
    }

    if (searchQuery.trim()) {
      const queryWords = searchQuery.toLowerCase().trim().split(/\s+/);
      result = result.filter((booking) => {
        const experienceTitle = booking.experienceName || experiencesMap[booking.experienceId] || "";
        const playersString = Array.isArray(booking.playerNames) ? booking.playerNames.join(" ") : "";

        const searchableText = [
          booking.companyName,
          booking.firstName,
          booking.lastName,
          `${booking.firstName} ${booking.lastName}`,
          booking.companyName ? `${booking.companyName} ${booking.firstName} ${booking.lastName}` : "",
          booking.email,
          booking.phone,
          booking.internalNotes,
          booking.id,
          booking.paymentRef,
          booking.discountCode,
          booking.giftCardCode,
          experienceTitle,
          playersString,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return queryWords.every((word) => searchableText.includes(word));
      });
    }

    result.sort((a, b) => {
      let aValue = a[sortConfig.key];
      let bValue = b[sortConfig.key];

      if (sortConfig.key === "customer") {
        aValue = (a.companyName
          ? `${a.companyName} ${a.firstName} ${a.lastName}`
          : `${a.firstName} ${a.lastName}`
        ).toLowerCase();
        bValue = (b.companyName
          ? `${b.companyName} ${b.firstName} ${b.lastName}`
          : `${b.firstName} ${b.lastName}`
        ).toLowerCase();
      } else if (sortConfig.key === "dateTime") {
        aValue = new Date(`${a.date}T${a.time}`).getTime();
        bValue = new Date(`${b.date}T${b.time}`).getTime();
      } else if (sortConfig.key === "createdAt") {
        aValue = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        bValue = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      }

      if (aValue < bValue) return sortConfig.direction === "asc" ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === "asc" ? 1 : -1;
      return 0;
    });

    return result;
  }, [
    bookings,
    sortConfig,
    statusFilter,
    dateFilter,
    searchQuery,
    activeTab,
    archiveTimeFilter,
    todayYmd,
    experiencesMap,
  ]);

  const filteredClosedItems = React.useMemo(() => {
    if (activeTab !== "upcoming") return [] as ClosedScheduleItem[];

    const now = new Date(currentTime);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;

    let closedItems = buildClosedScheduleItems({
      bookings,
      specialHours,
      closedDayNotes,
      todayStr,
    });

    if (dateFilter) {
      closedItems = closedItems.filter(
        (item) => item.startDate <= dateFilter && dateFilter <= item.endDate
      );
    }

    if (searchQuery.trim()) {
      const queryWords = searchQuery.toLowerCase().trim().split(/\s+/);
      closedItems = closedItems.filter((item) =>
        queryWords.every((word) => item.searchableText.includes(word))
      );
    }

    return closedItems;
  }, [bookings, specialHours, closedDayNotes, activeTab, currentTime, dateFilter, searchQuery]);

  const inspectedClosedItem = React.useMemo(
    () =>
      inspectedClosedId
        ? filteredClosedItems.find((item) => item.id === inspectedClosedId) || null
        : null,
    [filteredClosedItems, inspectedClosedId]
  );

  const backlogStats = React.useMemo(() => {
    const now = new Date(currentTime);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const { start, end } = getBacklogDateBounds(todayStr, backlogHorizon);

    const isWholeWeek = backlogHorizon === "this_week";
    let amount = 0;
    let count = 0;
    let players = 0;
    let prepaidAmount = 0;
    let paidAmount = 0;
    let remainingAmount = 0;

    for (const b of bookings) {
      if (b.status !== "confirmed" || !b.date || b.date < start) continue;
      if (end && b.date > end) continue;
      const p = getBookingPaymentBreakdown(b);
      if (p.isSystem || p.isCancelled || p.isRefunded) continue;

      if (isWholeWeek) {
        amount += p.netRevenue;
        count += 1;
        players += Number(b.players || 0);
        paidAmount += p.vippsPaid + p.paidGiftCardUsed + p.terminalPaid;
        remainingAmount += p.remaining;
      } else {
        if (p.remaining > 0) {
          amount += p.remaining;
          count += 1;
          players += Number(b.players || 0);
        }
        prepaidAmount += p.vippsPaid + p.paidGiftCardUsed;
      }
    }

    return {
      amount,
      count,
      players,
      prepaidAmount,
      paidAmount,
      remainingAmount,
      isWholeWeek,
    };
  }, [bookings, backlogHorizon, currentTime]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-7 h-7 animate-spin text-zinc-300" />
      </div>
    );
  }

  const summarizeEstimatedRevenue = (items: ScheduleListEntry[]) => {
    let activeBookingCount = 0;
    let estimatedRevenue = 0;
    for (const item of items) {
      if (item.kind !== "booking") continue;
      const p = getBookingPaymentBreakdown(item.booking);
      if (p.isSystem || p.isCancelled || p.isRefunded) continue;
      activeBookingCount += 1;
      estimatedRevenue += p.netRevenue;
    }
    return { activeBookingCount, estimatedRevenue };
  };

  const renderBookingCard = (booking: any) => {
    const p = getBookingPaymentBreakdown(booking);
    const nowMs = new Date(currentTime).getTime();
    const flags = getPaymentDisplayFlags(p, booking.createdAt, nowMs);
    const isExpired = flags.isPendingExpired;
    const isSystem = booking.bookingType === "system" || booking.email?.includes("system@sperret");
    const validNames: string[] = (booking.playerNames || []).filter(
      (n: string) => n && n.trim() !== ""
    );
    const isTodayOrFuture = booking.date >= new Date(currentTime).toISOString().split("T")[0];
    const missingNames = !isSystem && isTodayOrFuture && validNames.length === 0 && booking.players > 0;
    const hasPartialNames =
      !isSystem && validNames.length > 0 && validNames.length < booking.players;

    // Monochrome calm payment summary with color ONLY when action or attention is needed
    let paymentLine = "";
    let paymentTone = "text-zinc-300";
    if (p.isRefunded) {
      paymentLine = `Refundert (${p.totalPrice.toLocaleString("nb-NO")} kr)`;
      paymentTone = "text-zinc-400";
    } else if (flags.isCancelledUnpaid) {
      paymentLine = "Avbrutt / 0 kr";
      paymentTone = "text-zinc-500";
    } else if (flags.isAuthorizedUncaptured) {
      paymentLine = "Reservert (må trekkes)";
      paymentTone = "text-amber-300";
    } else if (p.isPending) {
      paymentLine = flags.isPendingExpired ? "Utløpt (ikke betalt)" : "Venter på Vipps";
      paymentTone = flags.isPendingExpired ? "text-red-300" : "text-amber-300";
    } else if (flags.isFree) {
      paymentLine = "0 kr";
      paymentTone = "text-zinc-400";
    } else if (flags.isFullySettled) {
      paymentLine = p.isTerminal
        ? `Oppgjort i terminal · ${p.totalPrice.toLocaleString("nb-NO")} kr`
        : `Forhåndsbetalt (Webshop) · ${p.totalPrice.toLocaleString("nb-NO")} kr`;
      paymentTone = "text-zinc-200";
    } else if (p.isTerminal) {
      paymentLine = `Betales i arena · ${p.remaining.toLocaleString("nb-NO")} kr`;
      paymentTone = "text-zinc-200";
    } else {
      paymentLine = `Gjenstår · ${p.remaining.toLocaleString("nb-NO")} kr`;
      paymentTone = "text-amber-300";
    }

    const expTitle = experiencesMap[booking.experienceId] || booking.experienceId;
    const expContext = booking.experience || { id: booking.experienceId, name: expTitle };
    const isTacticalBooking = isSquadModuleEnabled(
      expContext,
      booking.experienceId,
      booking.playerTeams
    );
    const isAwaitingSquadPrep = isManualArrangementAwaitingPrep(
      expContext,
      booking.experienceId,
      booking.playerTeams
    );
    const rawTacticalAssignments =
      isTacticalBooking && validNames.length > 0
        ? buildTacticalArenaAssignments(
            booking.playerNames || [],
            booking.playerTeams,
            disabledHeadsets
          )
        : [];
    const activePlanHeadsets =
      booking.sessionPlan &&
      booking.sessionPlan.status !== "archived" &&
      !booking.sessionPlan.isStale &&
      !booking.sessionPlan.hasErrors
        ? booking.sessionPlan.playerHeadsets
        : undefined;
    const tacticalAssignments = activePlanHeadsets
      ? rawTacticalAssignments.map((p) => {
          const override = activePlanHeadsets[p.playerIndex];
          if (!override) return p;
          return {
            ...p,
            preferredHeadset: override.fixedHeadset,
            isRotating: override.isRotating || !override.fixedHeadset,
          };
        })
      : rawTacticalAssignments;
    const weekday = getNorwegianWeekday(booking.date);
    const { monthUpper, dayNumber } = getDateBadgeParts(booking.date);
    const timeRange = getBookingTimeRange(booking.time, booking.duration);
    const isSelected = inspectedBookingId === booking.id;

    return (
      <div
        key={booking.id}
        role="button"
        tabIndex={0}
        data-selected={isSelected ? "true" : undefined}
        data-expired={isExpired && !isSelected ? "true" : undefined}
        onClick={() => setInspectedBookingId(booking.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setInspectedBookingId(booking.id);
          }
        }}
        className="group apple-surface-card w-full text-left rounded-2xl px-3.5 sm:px-5 py-4 cursor-pointer flex items-center gap-3.5 sm:gap-5"
      >
        {/* 1. Left Weekday + Date Badge & Time Column */}
        <div className="w-[74px] sm:w-[88px] shrink-0 flex flex-col items-center justify-center text-center">
          {weekday && (
            <span className="text-[10px] font-semibold tracking-[0.06em] uppercase text-zinc-300 leading-none">
              {weekday}
            </span>
          )}
          {monthUpper && (
            <span className="text-[10px] font-medium tracking-wider uppercase text-zinc-400 leading-none mt-1">
              {monthUpper}
            </span>
          )}
          <span className="text-[26px] sm:text-[28px] font-semibold text-white tabular-nums leading-none mt-1">
            {dayNumber}
          </span>
          <span className="text-[11px] sm:text-xs font-medium text-zinc-300 tabular-nums whitespace-nowrap mt-1">
            {timeRange}
          </span>
        </div>

        {/* 2. Content Column */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Primary Title + Players + Duration + Optional Status */}
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[15px] sm:text-base font-semibold text-white group-hover:text-zinc-200 transition-colors">
              {expTitle}
            </span>
            <span className="text-xs text-zinc-400 tabular-nums">
              {booking.players} {booking.players === 1 ? "spiller" : "spillere"} ·{" "}
              {booking.duration || 90} min
            </span>
            {booking.bookingType === "corporate" && booking.companyName && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-300">
                Bedrift
              </span>
            )}
            {isAwaitingSquadPrep && booking.status !== "cancelled" && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                Venter på lagoppsett
              </span>
            )}
            {booking.sessionPlan && booking.sessionPlan.status !== "archived" && (
              <span
                className={`text-[10px] font-medium px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
                  booking.sessionPlan.isStale
                    ? "bg-amber-500/15 text-amber-300"
                    : booking.sessionPlan.hasErrors
                      ? "bg-red-500/15 text-red-300"
                      : booking.sessionPlan.status === "ready"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-white/[0.08] text-zinc-300"
                }`}
              >
                <Trophy className="w-2.5 h-2.5" />
                <span>
                  {booking.sessionPlan.isStale
                    ? "Øktplan utdatert"
                    : booking.sessionPlan.hasErrors
                      ? "Øktplan har konflikt"
                      : booking.sessionPlan.status === "ready"
                        ? `Øktplan klar · ${booking.sessionPlan.matchCount}k`
                        : `Øktplan utkast · ${booking.sessionPlan.matchCount}k`}
                </span>
              </span>
            )}
            {booking.status === "pending" && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                Venter
              </span>
            )}
            {booking.status === "cancelled" && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-500/15 text-red-300">
                Avbestilt
              </span>
            )}
          </div>

          {/* Customer + Phone + Mobile Payment */}
          <div className="text-xs sm:text-sm text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="text-zinc-300">
              {booking.companyName
                ? `${booking.companyName} (${booking.firstName} ${booking.lastName})`
                : `${booking.firstName} ${booking.lastName}`}
            </span>
            {!isSystem && booking.phone && (
              <span className="tabular-nums">· {booking.phone}</span>
            )}
            {!isSystem && booking.email && (
              <span className="hidden sm:inline">· {booking.email}</span>
            )}
            <span className={`lg:hidden font-medium tabular-nums ${paymentTone}`}>
              · {paymentLine}
            </span>
            {booking.discountCode && (
              <span className="font-mono text-[11px] text-zinc-500">
                · {booking.discountCode}
              </span>
            )}
          </div>

          {/* Quick Arena Name Copy Strip */}
          {validNames.length > 0 ? (
            <div
              className="flex flex-wrap items-center gap-1.5 pt-1 min-w-0"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => handleCopyPlayerNames(booking.id, booking.playerNames || validNames, booking)}
                title={
                  isTacticalBooking
                    ? "Kopier spillere, lag og headset (VR1–VR10) i Tactical Arena JSON-format"
                    : "Kopier alle navn i JSON-format"
                }
                className="apple-press inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200"
              >
                {copiedBookingId === booking.id ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-300">Kopiert</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-zinc-400" />
                    <span>{isTacticalBooking ? "Kopier JSON" : "Kopier alle"}</span>
                  </>
                )}
              </button>
              {hasPartialNames && (
                <span className="text-[11px] font-medium text-amber-300">
                  ({validNames.length}/{booking.players})
                </span>
              )}
              {isTacticalBooking && tacticalAssignments.length > 0
                ? tacticalAssignments.map((player, idx) => {
                    const key = `${booking.id}-tac-${idx}`;
                    const isCopied = copiedNameKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleCopySingleName(key, player.displayName)}
                        title={`Klikk for å kopiere «${player.displayName}» (${player.squad}${player.preferredHeadset ? ` · ${player.preferredHeadset}` : " · Rullerer"})`}
                        className={`apple-press inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md transition-colors ${
                          isCopied
                            ? "bg-emerald-500/20 text-emerald-200 font-medium"
                            : "bg-white/[0.05] hover:bg-white/[0.12] text-zinc-200"
                        }`}
                      >
                        <span>{player.displayName}</span>
                        <span
                          className={`text-[10px] font-mono ${
                            player.preferredHeadset ? "text-zinc-400" : "text-amber-300"
                          }`}
                        >
                          {player.preferredHeadset ? player.preferredHeadset : "Rull"}
                        </span>
                        {isCopied && <Check className="w-2.5 h-2.5 text-emerald-400" />}
                      </button>
                    );
                  })
                : validNames.map((rawName, idx) => {
                    const cleanName = rawName.trim();
                    const key = `${booking.id}-${idx}`;
                    const isCopied = copiedNameKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleCopySingleName(key, cleanName)}
                        title={`Klikk for å kopiere «${cleanName}»`}
                        className={`apple-press inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md transition-colors ${
                          isCopied
                            ? "bg-emerald-500/20 text-emerald-200 font-medium"
                            : "bg-white/[0.05] hover:bg-white/[0.12] text-zinc-200"
                        }`}
                      >
                        <span>{cleanName}</span>
                        {isCopied && <Check className="w-2.5 h-2.5 text-emerald-400" />}
                      </button>
                    );
                  })}
            </div>
          ) : missingNames ? (
            <div className="text-[11px] font-medium text-amber-300 pt-0.5">
              Mangler navn (0/{booking.players})
              {booking.reminderCount > 0 ? ` · ${booking.reminderCount}x purret` : ""}
            </div>
          ) : null}

          {booking.internalNotes && (
            <p className="text-xs text-zinc-400 whitespace-pre-wrap break-words leading-relaxed pt-1">
              Notat: <span className="text-zinc-300">{booking.internalNotes}</span>
            </p>
          )}
        </div>

        {/* 3. Right Column: Desktop Payment Summary + Clean Chevron */}
        <div className="flex items-center gap-3 shrink-0">
          <div className={`hidden lg:block text-sm font-medium tabular-nums text-right ${paymentTone}`}>
            {paymentLine}
          </div>
          <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
        </div>
      </div>
    );
  };

  const renderClosedCard = (closed: ClosedScheduleItem) => {
    const isSelected = inspectedClosedId === closed.id;
    const hasReason = closed.reason.length > 0;

    return (
      <div
        key={closed.id}
        role="button"
        tabIndex={0}
        data-closed="true"
        data-selected={isSelected ? "true" : undefined}
        onClick={() => setInspectedClosedId(closed.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setInspectedClosedId(closed.id);
          }
        }}
        title={hasReason ? "Rediger årsakskommentar eller åpne Innstillinger" : "Legg til årsakskommentar for denne sperringen"}
        className="group apple-surface-card w-full text-left rounded-2xl px-3.5 sm:px-5 py-4 cursor-pointer flex items-center gap-3.5 sm:gap-5"
      >
        {/* 1. Left Weekday + Date Badge & Time Column */}
        <div className="w-[74px] sm:w-[88px] shrink-0 flex flex-col items-center justify-center text-center">
          {closed.weekdayBadge && (
            <span className="text-[10px] font-semibold tracking-[0.06em] uppercase text-red-200/80 leading-none">
              {closed.weekdayBadge}
            </span>
          )}
          {closed.monthBadge && (
            <span className="text-[10px] font-medium tracking-wider uppercase text-zinc-400 leading-none mt-1">
              {closed.monthBadge}
            </span>
          )}
          <span className="text-[22px] sm:text-[26px] font-semibold text-white tabular-nums leading-none mt-1 whitespace-nowrap">
            {closed.dayBadge}
          </span>
          <span className="text-[11px] sm:text-xs font-medium text-red-200/90 tabular-nums whitespace-nowrap mt-1">
            {closed.timeBadge}
          </span>
        </div>

        {/* 2. Content Column */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-[15px] sm:text-base font-semibold text-red-100 group-hover:text-white transition-colors">
              <Lock className="w-3.5 h-3.5 text-red-300 shrink-0" />
              <span>{closed.title}</span>
            </span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-500/20 text-red-200 tabular-nums">
              {closed.metaLine}
            </span>
          </div>

          {hasReason ? (
            <div className="space-y-0.5">
              <div className="text-xs sm:text-sm font-medium text-white/95">
                {closed.reason}
              </div>
              {closed.kind === "closed_days" && closed.dayCount > 1 && (
                <div className="text-xs text-zinc-400">{closed.spanDescription}</div>
              )}
            </div>
          ) : (
            <div className="text-xs sm:text-sm text-zinc-400">{closed.detailLine}</div>
          )}
        </div>

        {/* 3. Right Column: Action Hint + Chevron */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden lg:inline text-xs font-medium text-zinc-400 group-hover:text-zinc-200 transition-colors">
            {hasReason ? "Rediger årsak" : "Legg til årsak"}
          </span>
          <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
        </div>
      </div>
    );
  };

  const formatEntryCountLabel = (entries: ScheduleListEntry[]) => {
    const bookingCount = entries.filter((e) => e.kind === "booking").length;
    const closedCount = entries.length - bookingCount;
    if (closedCount === 0) {
      return `${bookingCount} ${bookingCount === 1 ? "booking" : "bookinger"}`;
    }
    const closedLabel = closedCount === 1 ? "1 stengt" : `${closedCount} stengte`;
    if (bookingCount === 0) {
      return closedLabel;
    }
    return `${bookingCount} ${bookingCount === 1 ? "booking" : "bookinger"} · ${closedLabel}`;
  };

  const renderEntryCard = (entry: ScheduleListEntry) =>
    entry.kind === "booking" ? renderBookingCard(entry.booking) : renderClosedCard(entry.closed);

  const renderScheduleRows = (entries: ScheduleListEntry[], sectionTitle?: string) => {
    const referenceYear = new Date(currentTime).getFullYear();
    const isSingleDaySection = sectionTitle === "I dag" || sectionTitle === "I morgen";
    const singleDayWeek =
      isSingleDaySection && entries.length > 0
        ? getIsoWeekInfo(entries[0].date, referenceYear)
        : null;
    const singleDaySummary = isSingleDaySection ? summarizeEstimatedRevenue(entries) : null;

    const weekGroups: Array<{ key: string; label: string; items: ScheduleListEntry[] }> = [];
    if (!isSingleDaySection) {
      for (const entry of entries) {
        const info = getIsoWeekInfo(entry.date, referenceYear);
        const key = info?.key || "other";
        const label = info?.label || "Uten dato";
        const last = weekGroups[weekGroups.length - 1];
        if (last && last.key === key) {
          last.items.push(entry);
        } else {
          weekGroups.push({ key, label, items: [entry] });
        }
      }
    }

    return (
      <section className="mb-8 last:mb-0" key={sectionTitle || "list"}>
        {sectionTitle && (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-3 px-1">
            <div className="flex flex-wrap items-baseline gap-x-2.5">
              <h2 className="apple-display text-lg font-semibold text-white">{sectionTitle}</h2>
              {singleDaySummary && singleDaySummary.activeBookingCount > 0 && (
                <span className="text-xs text-zinc-400 tabular-nums">
                  Estimert omsetning:{" "}
                  {Math.round(singleDaySummary.estimatedRevenue).toLocaleString("nb-NO")} kr
                </span>
              )}
            </div>
            <span className="text-xs text-zinc-400 tabular-nums">
              {singleDayWeek ? `${singleDayWeek.label} · ` : ""}
              {formatEntryCountLabel(entries)}
            </span>
          </div>
        )}

        {entries.length === 0 ? (
          <div className="apple-surface rounded-2xl px-5 py-10 text-center text-sm text-zinc-400">
            Ingen bookinger funnet.
          </div>
        ) : isSingleDaySection ? (
          <div className="space-y-3">{entries.map(renderEntryCard)}</div>
        ) : (
          <div className="space-y-5">
            {weekGroups.map((group) => {
              const { activeBookingCount, estimatedRevenue } = summarizeEstimatedRevenue(group.items);

              return (
                <div key={group.key} className="space-y-2.5">
                  <div className="px-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-2.5">
                      <span className="text-sm font-medium text-zinc-200 tabular-nums">
                        {group.label}
                      </span>
                      {activeBookingCount > 0 && (
                        <span className="text-xs text-zinc-400 tabular-nums">
                          Estimert omsetning:{" "}
                          {Math.round(estimatedRevenue).toLocaleString("nb-NO")} kr
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-500 tabular-nums">
                      {formatEntryCountLabel(group.items)}
                    </span>
                  </div>
                  <div className="space-y-3">{group.items.map(renderEntryCard)}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  const handleSelectTab = (tab: AdminTab, onSelect?: () => void) => {
    if (activeTab === tab) {
      if (typeof window !== "undefined") {
        window.scrollTo({
          top: 0,
          behavior: shouldReduceMotion ? "auto" : "smooth",
        });
      }
      return;
    }
    if (onSelect) {
      onSelect();
    } else {
      setActiveTab(tab);
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  };

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: AdminTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      onSelect?: () => void;
    }>;
  }> = [
    {
      title: "Daglig drift",
      items: [
        {
          id: "upcoming",
          label: "Kommende",
          icon: Clock4,
          onSelect: () => {
            setActiveTab("upcoming");
            setSortConfig({ key: "dateTime", direction: "asc" });
          },
        },
        { id: "tournaments", label: "Turneringer", icon: Trophy },
        { id: "manual", label: "Ny booking", icon: Plus },
        {
          id: "inquiries",
          label: "Forespørsler",
          icon: MailQuestion,
          badge: newInquiriesCount > 0 ? newInquiriesCount : undefined,
        },
        {
          id: "archive",
          label: "Arkiv",
          icon: ListOrdered,
          onSelect: () => {
            setActiveTab("archive");
            setSortConfig({ key: "dateTime", direction: "desc" });
          },
        },
      ],
    },
    {
      title: "Økonomi",
      items: [
        { id: "transactions", label: "Regnskap", icon: Wallet },
        { id: "giftcards", label: "Gavekort", icon: Gift },
      ],
    },
    {
      title: "Arena & Team",
      items: [
        { id: "experiences", label: "Spill", icon: Gamepad2 },
        { id: "clients", label: "Kunder", icon: Building2 },
        { id: "shifts", label: "Vakter", icon: CalendarIcon },
        { id: "employees", label: "Ansatte", icon: Users },
        {
          id: "settings",
          label: "Innstillinger",
          icon: Settings,
          onSelect: () => {
            setSettingsInitialSubTab("hours");
            setActiveTab("settings");
          },
        },
      ],
    },
  ];

  const tabTitles: Record<AdminTab, string> = {
    upcoming: "Kommende bookinger",
    tournaments: "Turneringer",
    archive: "Arkiv",
    inquiries: "Forespørsler & Arrangementer",
    notifications: "Varsler",
    manual: "Manuell booking",
    experiences: "Spill & Opplevelser",
    clients: "Bedriftskunder, Logoer & Omtaler",
    transactions: "Regnskap",
    giftcards: "Gavekort",
    shifts: "Vakter & Timeføring",
    employees: "Ansatte",
    settings: "Innstillinger",
  };

  const todayStrForReview = (() => {
    const now = new Date(currentTime);
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
  })();

  const inspectedEligibleForReview =
    !!inspectedBooking &&
    inspectedBooking.status !== "cancelled" &&
    inspectedBooking.bookingType !== "system" &&
    !inspectedBooking.email?.includes("system@sperret") &&
    inspectedBooking.date <= todayStrForReview;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-black text-white flex flex-col xl:flex-row">
      {/* Desktop Left Sidebar (Apple Finder / Mail pattern) */}
      <aside className="hidden xl:flex flex-col w-60 shrink-0 border-r border-white/[0.08] bg-[#0b0b0d] sticky top-0 h-screen px-3 py-5 justify-between">
        <div className="space-y-6 overflow-y-auto pr-1">
          <div className="px-2.5">
            <div className="text-[11px] font-semibold tracking-[0.14em] text-zinc-400 uppercase">
              KRS VR Arena
            </div>
            <div className="apple-display text-lg font-semibold text-white mt-0.5">
              Kontrollpanel
            </div>
          </div>

          <nav aria-label="Admin navigasjon" className="space-y-5">
            {navGroups.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id, item.onSelect)}
                      className={`apple-press w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                        active
                          ? "bg-white/[0.11] text-white"
                          : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className={`w-4 h-4 ${active ? "text-white" : "text-zinc-400"}`} />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}

            <div className="space-y-1 pt-1 border-t border-white/[0.06]">
              <Link
                href="/admin/newsletter"
                className="apple-press w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Star className="w-4 h-4 text-zinc-400" />
                  <span>Nyhetsbrev</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
              </Link>
            </div>
          </nav>
        </div>

        <div className="pt-3 border-t border-white/[0.08] space-y-1">
          <button
            type="button"
            onClick={() => handleSelectTab("notifications")}
            className={`apple-press w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
              activeTab === "notifications"
                ? "bg-white/[0.11] text-white"
                : "text-zinc-400 hover:text-white hover:bg-white/[0.05]"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Bell className="w-4 h-4 text-zinc-300" />
              <span>Varsler</span>
            </span>
            {unreadNotificationsCount > 0 && (
              <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-white text-black tabular-nums">
                {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="apple-press w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-red-300 hover:bg-red-500/10"
          >
            <LogOut className="w-4 h-4" />
            <span>Logg ut</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 max-w-full overflow-x-clip flex flex-col pb-24 xl:pb-16">
        {/* Sticky Translucent Mobile/Tablet Chrome + Desktop Header */}
        <header className="apple-chrome sticky top-0 z-30 border-b border-white/[0.08] px-4 sm:px-6 xl:px-8 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="xl:hidden text-[10px] font-semibold tracking-[0.14em] text-zinc-400 uppercase">
              KRS VR Arena
            </div>
            <h1 className="apple-display text-xl sm:text-2xl font-semibold text-white truncate">
              {tabTitles[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(activeTab === "upcoming" || activeTab === "archive") && (
              <button
                type="button"
                onClick={() => setActiveTab("manual")}
                className="apple-press hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-black text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ny booking</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSelectTab("notifications")}
              aria-label="Varsler og varslingslogg"
              className={`relative apple-press p-2 rounded-full transition-colors ${
                activeTab === "notifications"
                  ? "bg-white/[0.14] border border-white/35 text-white"
                  : "bg-white/[0.07] text-zinc-200 hover:bg-white/[0.12]"
              }`}
            >
              <Bell className="w-4 h-4 text-zinc-300" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-white text-black text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                  {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Åpne meny"
              className="apple-press xl:hidden p-2 rounded-full bg-white/[0.07] text-zinc-200 hover:bg-white/[0.12]"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="w-full min-w-0 max-w-6xl mx-auto px-4 sm:px-6 xl:px-8 pt-6 space-y-6">
          {(activeTab === "upcoming" || activeTab === "archive") && (
            <div className="space-y-5">
              {activeTab === "archive" && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-zinc-400 tabular-nums">
                    {filteredAndSortedBookings.length}{" "}
                    {filteredAndSortedBookings.length === 1 ? "booking" : "bookinger"}
                  </span>

                  <div
                    role="group"
                    aria-label="Filtrer arkiv på kommende eller tidligere"
                    className="inline-flex items-center rounded-full bg-[#111114] border border-white/[0.1] p-1"
                  >
                    <button
                      type="button"
                      onClick={() => setArchiveTimeFilter("upcoming")}
                      className={`apple-press rounded-full px-4 py-1.5 text-xs sm:text-sm transition-all cursor-pointer ${
                        archiveTimeFilter === "upcoming"
                          ? "bg-white text-black font-semibold shadow-sm"
                          : "text-zinc-400 hover:text-zinc-200 font-medium"
                      }`}
                    >
                      Kommende
                    </button>
                    <button
                      type="button"
                      onClick={() => setArchiveTimeFilter("past")}
                      className={`apple-press rounded-full px-4 py-1.5 text-xs sm:text-sm transition-all cursor-pointer ${
                        archiveTimeFilter === "past"
                          ? "bg-white text-black font-semibold shadow-sm"
                          : "text-zinc-400 hover:text-zinc-200 font-medium"
                      }`}
                    >
                      Tidligere
                    </button>
                  </div>
                </div>
              )}

              {/* Calm Search & Filter Bar */}
              <div className="apple-surface rounded-2xl p-3 flex flex-col md:flex-row gap-2.5 items-stretch md:items-center">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Søk navn, bedrift, e-post, tlf, kode..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-black/50 border border-white/[0.07] rounded-xl pl-9 pr-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <label className="flex items-center gap-2 min-w-0 max-w-full overflow-hidden bg-black/50 border border-white/[0.07] rounded-xl px-3 py-1.5 text-sm text-white focus-within:border-white/35">
                    <span className="text-xs text-zinc-400 shrink-0">Dato</span>
                    <input
                      type="date"
                      value={dateFilter}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDateFilter(val);
                        if (activeTab === "archive" && val) {
                          setArchiveTimeFilter(val >= todayYmd ? "upcoming" : "past");
                        }
                      }}
                      className="bg-transparent text-base sm:text-sm text-white focus:outline-none min-w-0 max-w-full"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => handleSort("dateTime")}
                    className="apple-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/50 border border-white/[0.07] text-xs font-medium text-zinc-300 hover:text-white"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Tid {sortConfig.key === "dateTime" ? (sortConfig.direction === "asc" ? "↑" : "↓") : ""}</span>
                  </button>

                  {activeTab === "archive" && (
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="bg-black/50 border border-white/[0.07] rounded-xl px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:border-white/35"
                    >
                      <option value="all">Alle statuser</option>
                      <option value="pending">Venter</option>
                      <option value="confirmed">Bekreftet</option>
                      <option value="cancelled">Avbestilt</option>
                    </select>
                  )}

                  {(searchQuery || dateFilter || (activeTab === "archive" && statusFilter !== "all")) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setDateFilter("");
                        setStatusFilter("all");
                      }}
                      className="apple-press text-xs font-medium text-zinc-300 hover:text-white px-2.5 py-2 bg-white/[0.07] rounded-xl"
                    >
                      Nullstill
                    </button>
                  )}
                </div>
              </div>

              {activeTab === "upcoming" && (
                <div className="apple-surface rounded-2xl p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-400">
                      {backlogStats.isWholeWeek
                        ? "Estimert omsetning denne uken"
                        : "Estimert backlog basert på bookinger"}
                    </div>
                    <div className="apple-display text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-1">
                      {Math.round(backlogStats.amount).toLocaleString("nb-NO")} kr
                    </div>
                    <div className="text-xs text-zinc-400 tabular-nums mt-1">
                      {backlogStats.count} {backlogStats.count === 1 ? "booking" : "bookinger"} ·{" "}
                      {backlogStats.players} spillere
                      {backlogStats.isWholeWeek ? (
                        <>
                          {backlogStats.paidAmount > 0 && (
                            <span className="text-zinc-500">
                              {" "}
                              · {Math.round(backlogStats.paidAmount).toLocaleString("nb-NO")} kr betalt
                            </span>
                          )}
                          {backlogStats.remainingAmount > 0 && (
                            <span className="text-zinc-500">
                              {" "}
                              · {Math.round(backlogStats.remainingAmount).toLocaleString("nb-NO")} kr gjenstår
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          {" "}· Ikke forhåndsbetalt
                          {backlogStats.prepaidAmount > 0 && (
                            <span className="text-zinc-500">
                              {" "}
                              · {Math.round(backlogStats.prepaidAmount).toLocaleString("nb-NO")} kr forhåndsbetalt
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    role="group"
                    aria-label="Tidsperiode for estimert backlog"
                    className="bg-black/45 border border-white/[0.06] rounded-xl p-1 flex flex-wrap gap-1 self-start xl:self-auto"
                  >
                    {BACKLOG_FILTERS.map((filter) => {
                      const active = backlogHorizon === filter.id;
                      return (
                        <button
                          key={filter.id}
                          type="button"
                          onClick={() => setBacklogHorizon(filter.id)}
                          className={`apple-press px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                            active
                              ? "bg-white/[0.12] text-white font-medium"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {filter.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === "upcoming" && (
                <div className="apple-surface rounded-2xl px-4 py-3 space-y-3">
                  <button
                    type="button"
                    onClick={() => setHeadsetPanelOpen((o) => !o)}
                    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <RectangleGoggles className="w-4 h-4 text-zinc-400 shrink-0" />
                      <span className="text-xs font-medium text-zinc-200 truncate">
                        VR-headset:{" "}
                        <span className={disabledHeadsets.length > 0 ? "text-amber-300" : "text-zinc-400"}>
                          {ALL_HEADSETS.length - disabledHeadsets.length}/{ALL_HEADSETS.length} aktive
                          {disabledHeadsets.length > 0 ? ` · ${disabledHeadsets.join(", ")} ute` : ""}
                        </span>
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${
                        headsetPanelOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {headsetPanelOpen && (
                    <div className="space-y-2 pt-1 border-t border-white/[0.06]">
                      <p className="text-[11px] text-zinc-400">
                        Trykk på et headset for å markere det ute av drift. Defekte headset hoppes over automatisk ved «Kopier JSON» for Tactical Arena.
                      </p>
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                        {ALL_HEADSETS.map((hs) => {
                          const isDisabled = disabledHeadsets.includes(hs);
                          return (
                            <button
                              key={hs}
                              type="button"
                              onClick={() => handleToggleHeadset(hs)}
                              className={`apple-press px-2 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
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
                </div>
              )}

              {(() => {
                const bookingEntries: ScheduleListEntry[] = filteredAndSortedBookings.map((booking) => ({
                  kind: "booking",
                  id: booking.id,
                  date: booking.date,
                  sortTime: booking.time || "00:00",
                  booking,
                }));

                if (activeTab === "archive") {
                  return renderScheduleRows(bookingEntries);
                }

                const now = new Date(currentTime);
                const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
                  2,
                  "0"
                )}-${String(now.getDate()).padStart(2, "0")}`;

                const tomorrow = new Date(currentTime);
                tomorrow.setDate(now.getDate() + 1);
                const tomorrowStr = `${tomorrow.getFullYear()}-${String(
                  tomorrow.getMonth() + 1
                ).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

                const closedEntries: ScheduleListEntry[] = filteredClosedItems.map((closed) => ({
                  kind: "closed",
                  id: closed.id,
                  date: closed.startDate,
                  sortTime: closed.sortTime,
                  closed,
                }));

                const mergedEntries: ScheduleListEntry[] = [...bookingEntries, ...closedEntries].sort(
                  (a, b) => {
                    const aMs = new Date(`${a.date}T${a.sortTime}`).getTime();
                    const bMs = new Date(`${b.date}T${b.sortTime}`).getTime();
                    return sortConfig.key === "dateTime" && sortConfig.direction === "desc"
                      ? bMs - aMs
                      : aMs - bMs;
                  }
                );

                const todayEntries = mergedEntries.filter((e) => e.date === todayStr);
                const tomorrowEntries = mergedEntries.filter((e) => e.date === tomorrowStr);
                const upcomingEntries = mergedEntries.filter((e) => e.date > tomorrowStr);

                return (
                  <div className="space-y-6">
                    {todayEntries.length === 0 && tomorrowEntries.length === 0 ? (
                      <div className="apple-surface rounded-2xl px-4 py-3 text-sm text-zinc-400">
                        Ingen bookinger i dag eller i morgen.
                      </div>
                    ) : (
                      <>
                        {todayEntries.length > 0 ? (
                          renderScheduleRows(todayEntries, "I dag")
                        ) : (
                          <div className="apple-surface rounded-2xl px-4 py-2.5 text-xs text-zinc-400">
                            <span className="font-medium text-zinc-200">I dag:</span> Ingen bookinger.
                          </div>
                        )}
                        {tomorrowEntries.length > 0 ? (
                          renderScheduleRows(tomorrowEntries, "I morgen")
                        ) : (
                          <div className="apple-surface rounded-2xl px-4 py-2.5 text-xs text-zinc-400">
                            <span className="font-medium text-zinc-200">I morgen:</span> Ingen bookinger.
                          </div>
                        )}
                      </>
                    )}
                    {renderScheduleRows(upcomingEntries, "Kommende")}
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === "inquiries" && (
            <InquiriesManager
              onCreateBooking={handleCreateBookingFromInquiry}
              onInquiriesUpdated={fetchInquiriesCount}
            />
          )}
          {activeTab === "notifications" && (
            <AdminNotificationsManager
              onUnreadCountChange={setUnreadNotificationsCount}
              onOpenBooking={(bookingId, url) => {
                const exists = bookings.find((b) => b.id === bookingId);
                if (exists) {
                  setInspectedBookingId(bookingId);
                  return;
                }
                if (url?.includes("tab=archive")) {
                  setActiveTab("archive");
                } else {
                  setActiveTab("upcoming");
                }
              }}
              onNavigateTab={(tab, search) => {
                if (search) setSearchQuery(search);
                if (tab === "settings") {
                  setSettingsInitialSubTab("hours");
                }
                setActiveTab(tab);
              }}
              onOpenPushSettings={() => {
                setSettingsInitialSubTab("push");
                setActiveTab("settings");
              }}
            />
          )}
          {activeTab === "experiences" && <ExperiencesManager />}
          {activeTab === "tournaments" && (
            <TournamentsManager
              experiences={experiencesList}
              currentUserRole={currentUserRole}
              onOpenSessionPlanner={(bookingId) => setSessionPlannerBookingId(bookingId)}
              onRefreshBookings={() => fetchDataRef.current?.()}
            />
          )}
          {activeTab === "clients" && <ClientsManager />}
          {activeTab === "transactions" && <TransactionsManager />}
          {activeTab === "giftcards" && <AdminGiftCardsTab />}
          {activeTab === "settings" && <SettingsManager initialSubTab={settingsInitialSubTab} />}
          {activeTab === "manual" && (
            <ManualBookingManager
              initialData={manualBookingInitialData}
              onClearInitialData={() => setManualBookingInitialData(null)}
              onBookingCreated={() => {
                fetchInquiriesCount();
        fetchNotificationsCount();
              }}
            />
          )}
          {activeTab === "shifts" && <ShiftManager />}
          {activeTab === "employees" && <EmployeesManager />}
        </main>
      </div>

      {/* Mobile Floating Liquid-Glass Bottom Dock (Apple iOS pattern) */}
      <div className="xl:hidden fixed inset-x-0 bottom-0 z-30 pointer-events-none px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.875rem)] bg-gradient-to-t from-black/80 via-black/30 to-transparent">
        <nav
          aria-label="Mobil navigasjon"
          className="pointer-events-auto apple-dock mx-auto w-full max-w-[390px] rounded-full p-1 grid grid-cols-4 gap-0.5"
        >
          <button
            type="button"
            onClick={() =>
              handleSelectTab("upcoming", () => {
                setActiveTab("upcoming");
                setSortConfig({ key: "dateTime", direction: "asc" });
              })
            }
            aria-current={activeTab === "upcoming" ? "page" : undefined}
            className={`apple-press min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-full text-[10px] leading-none tracking-[-0.01em] font-medium transition-colors duration-150 cursor-pointer ${
              activeTab === "upcoming"
                ? "bg-white/[0.13] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Clock4 className="w-[18px] h-[18px] shrink-0" strokeWidth={activeTab === "upcoming" ? 2.1 : 1.75} />
            <span className="truncate max-w-full">Kommende</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleSelectTab("archive", () => {
                setActiveTab("archive");
                setSortConfig({ key: "dateTime", direction: "desc" });
              })
            }
            aria-current={activeTab === "archive" ? "page" : undefined}
            className={`apple-press min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-full text-[10px] leading-none tracking-[-0.01em] font-medium transition-colors duration-150 cursor-pointer ${
              activeTab === "archive"
                ? "bg-white/[0.13] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ListOrdered className="w-[18px] h-[18px] shrink-0" strokeWidth={activeTab === "archive" ? 2.1 : 1.75} />
            <span className="truncate max-w-full">Arkiv</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab("inquiries")}
            aria-current={activeTab === "inquiries" ? "page" : undefined}
            className={`apple-press min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-full text-[10px] leading-none tracking-[-0.01em] font-medium transition-colors duration-150 cursor-pointer ${
              activeTab === "inquiries"
                ? "bg-white/[0.13] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <MailQuestion className="w-[18px] h-[18px] shrink-0" strokeWidth={activeTab === "inquiries" ? 2.1 : 1.75} />
              {newInquiriesCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-500 text-black text-[9.5px] font-bold flex items-center justify-center tabular-nums">
                  {newInquiriesCount}
                </span>
              )}
            </span>
            <span className="truncate max-w-full">Forespørsler</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleSelectTab("settings", () => {
                setSettingsInitialSubTab("hours");
                setActiveTab("settings");
              })
            }
            aria-current={activeTab === "settings" ? "page" : undefined}
            className={`apple-press min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-full text-[10px] leading-none tracking-[-0.01em] font-medium transition-colors duration-150 cursor-pointer ${
              activeTab === "settings"
                ? "bg-white/[0.13] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Settings className="w-[18px] h-[18px] shrink-0" strokeWidth={activeTab === "settings" ? 2.1 : 1.75} />
            <span className="truncate max-w-full">Innstillinger</span>
          </button>
        </nav>
      </div>

      {/* Mobile & Tablet Full-Height Right Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="xl:hidden fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Alle seksjoner"
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 48 }}
              animate={{ opacity: 1, x: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 48 }}
              transition={{ type: "spring", bounce: 0, duration: 0.32 }}
              className="relative z-10 w-full md:w-[360px] md:max-w-[85vw] h-full bg-[#111114] md:border-l border-white/10 shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="apple-chrome px-5 py-4 border-b border-white/[0.08] flex items-center justify-between shrink-0">
                <span className="apple-display text-lg font-semibold text-white">Alle seksjoner</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Lukk meny"
                  className="apple-press p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-zinc-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] space-y-5">
                {navGroups.map((group) => (
                  <div key={group.title} className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
                      {group.title}
                    </div>
                    <div className="apple-surface-raised rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              handleSelectTab(item.id, item.onSelect);
                              setMobileMenuOpen(false);
                            }}
                            className={`apple-press w-full flex items-center justify-between px-4 py-3 text-sm font-medium ${
                              active ? "text-white bg-white/[0.08]" : "text-zinc-200"
                            }`}
                          >
                            <span className="flex items-center gap-3">
                              <Icon className={`w-4 h-4 ${active ? "text-white" : "text-zinc-400"}`} />
                              <span>{item.label}</span>
                            </span>
                            {item.badge !== undefined ? (
                              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 tabular-nums">
                                {item.badge}
                              </span>
                            ) : (
                              <ChevronRight className="w-4 h-4 text-zinc-500" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="apple-surface-raised rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
                  <Link
                    href="/admin/newsletter"
                    onClick={() => setMobileMenuOpen(false)}
                    className="apple-press w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-zinc-200"
                  >
                    <span className="flex items-center gap-3">
                      <Star className="w-4 h-4 text-zinc-400" />
                      <span>Nyhetsbrev</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-zinc-500" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="apple-press w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-red-300"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Logg ut</span>
                  </button>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Apple Slide-in Booking Inspector / Draggable Mobile Sheet */}
      <BookingInspectorSheet
        booking={inspectedBooking}
        experienceName={
          inspectedBooking
            ? experiencesMap[inspectedBooking.experienceId] || inspectedBooking.experienceId
            : ""
        }
        weekday={inspectedBooking ? getNorwegianWeekday(inspectedBooking.date) : ""}
        formattedDate={inspectedBooking ? formatDateShort(inspectedBooking.date) : ""}
        timeRange={
          inspectedBooking ? getBookingTimeRange(inspectedBooking.time, inspectedBooking.duration) : ""
        }
        isEligibleForReview={inspectedEligibleForReview}
        resendingEmail={!!inspectedBooking && resendingEmailId === inspectedBooking.id}
        copiedAll={!!inspectedBooking && copiedBookingId === inspectedBooking.id}
        copiedNameKey={copiedNameKey}
        disabledHeadsets={disabledHeadsets}
        onToggleHeadset={handleToggleHeadset}
        onUpdatePlayerTeams={handleUpdatePlayerTeams}
        onOpenSessionPlanner={(b) => setSessionPlannerBookingId(b.id)}
        onClose={() => setInspectedBookingId(null)}
        onEditFull={(b) => setEditingBooking(b)}
        onCopyAllNames={handleCopyPlayerNames}
        onCopySingleName={handleCopySingleName}
        onCopyText={handleCopyPlainText}
        onResendConfirmation={handleResendConfirmation}
        onOpenReviewModal={(b) => setReviewModalBooking(b)}
        onUpdateDuration={updateBookingDuration}
        onUpdateStatus={updateBookingStatus}
        onSaveNote={handleSaveNote}
        onMarkTerminalPaid={handleMarkTerminalPaid}
        onOpenRedeemGiftCard={(b) => setRedeemGiftCardBooking(b)}
        onOpenFikenInvoiceDraft={(b) => setFikenInvoiceBooking(b)}
        onVippsAction={handleVippsAction}
        onDeleteBooking={deleteBooking}
      />

      {/* Closed Schedule Inspector Sheet (Add/Edit reason comment) */}
      <ClosedScheduleInspectorSheet
        item={inspectedClosedItem}
        onClose={() => setInspectedClosedId(null)}
        onSaveReason={handleSaveClosedReason}
        onOpenSettings={() => {
          setInspectedClosedId(null);
          setSettingsInitialSubTab("hours");
          setActiveTab("settings");
        }}
      />

      {/* Full Edit Booking Modal */}
      <EditBookingModal
        booking={editingBooking}
        isOpen={!!editingBooking}
        onClose={() => setEditingBooking(null)}
        onSave={(updated) => {
          setBookings((prev) =>
            prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b))
          );
          fetchDataRef.current?.();
        }}
        onOpenSessionPlanner={(id) => {
          setEditingBooking(null);
          setSessionPlannerBookingId(id);
        }}
        experiences={experiencesList}
        pricingTiers={pricingTiers}
        disabledHeadsets={disabledHeadsets}
      />

      {/* Review Request Modal */}
      <ReviewRequestModal
        booking={reviewModalBooking}
        isOpen={!!reviewModalBooking}
        onClose={() => setReviewModalBooking(null)}
        onSent={(updated) => {
          setBookings((prev) =>
            prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b))
          );
        }}
      />

      {/* Redeem Gift Card Modal */}
      <RedeemBookingGiftCardModal
        booking={redeemGiftCardBooking}
        isOpen={!!redeemGiftCardBooking}
        onClose={() => setRedeemGiftCardBooking(null)}
        onRedeemed={(updated) => {
          setBookings((prev) =>
            prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b))
          );
        }}
      />

      {/* Create Fiken Invoice Draft Modal */}
      <FikenInvoiceDraftModal
        booking={fikenInvoiceBooking}
        experienceName={
          fikenInvoiceBooking
            ? experiencesMap[fikenInvoiceBooking.experienceId] || fikenInvoiceBooking.experienceId
            : ""
        }
        isOpen={!!fikenInvoiceBooking}
        onClose={() => setFikenInvoiceBooking(null)}
      />

      {/* Session Planner Modal */}
      {(() => {
        const plannerBooking = sessionPlannerBookingId
          ? bookings.find((b) => b.id === sessionPlannerBookingId) || null
          : null;
        return (
          <SessionPlannerModal
            bookingId={sessionPlannerBookingId}
            bookingTitle={
              plannerBooking
                ? experiencesMap[plannerBooking.experienceId] || plannerBooking.experienceId
                : undefined
            }
            customerLabel={
              plannerBooking
                ? plannerBooking.companyName
                  ? `${plannerBooking.companyName} (${plannerBooking.firstName} ${plannerBooking.lastName})`
                  : `${plannerBooking.firstName} ${plannerBooking.lastName}`
                : undefined
            }
            isOpen={!!sessionPlannerBookingId}
            onClose={() => setSessionPlannerBookingId(null)}
            onPlanChanged={() => {
              fetchDataRef.current?.();
            }}
            onOpenCatalogSettings={() => {
              setSessionPlannerBookingId(null);
              setInspectedBookingId(null);
              setSettingsInitialSubTab("tactical");
              setActiveTab("settings");
            }}
          />
        );
      })()}

      {/* Stale / Invalid SessionPlan JSON Export Guard Dialog */}
      {staleExportBooking && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Utdatert eller ugyldig øktplan"
            className="apple-surface-raised w-full max-w-md rounded-3xl border border-white/15 p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-300" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-white">
                  {staleExportBooking.sessionPlan?.isStale
                    ? "Øktplanen er utdatert"
                    : "Øktplanen har uavklarte konflikter"}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Bookingen, navnelisten eller headsetstatus har endret seg etter at øktplanen ble lagret. For å unngå feil headset i XRcade bør du revalidere planen først.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const targetId = staleExportBooking.id;
                  setStaleExportBooking(null);
                  setSessionPlannerBookingId(targetId);
                }}
                className="apple-press w-full py-2.5 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Åpne Session Planner & revalider
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = staleExportBooking;
                  setStaleExportBooking(null);
                  const fallback = buildTacticalArenaExportResult(
                    target.playerNames || [],
                    target.playerTeams,
                    disabledHeadsets,
                    {
                      sessionPlan: {
                        isStale: Boolean(target.sessionPlan?.isStale),
                        hasErrors: Boolean(target.sessionPlan?.hasErrors),
                        warnings: [],
                        players: [],
                      },
                      allowFallbackOnInvalidPlan: true,
                    }
                  );
                  await copyExportJsonToClipboard(target.id, fallback.players, true);
                }}
                className="apple-press w-full py-2.5 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs sm:text-sm font-medium cursor-pointer"
              >
                Bruk enkel standardeksport uten øktplan
              </button>
              <button
                type="button"
                onClick={() => setStaleExportBooking(null)}
                className="w-full py-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Avbryt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
