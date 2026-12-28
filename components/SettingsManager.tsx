"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Loader2, Plus, Trash2, Save, Calendar as CalendarIcon, AlertTriangle, Lock, Unlock, Users, RotateCcw, X, ShieldAlert, Pencil, Clock, Copy, Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { format, addDays } from "date-fns";
import { nb } from "date-fns/locale";
import DiscountCodesManager from "./DiscountCodesManager";
import EmailPreviewClient from "./EmailPreviewClient";
import AdminPushNotificationManager from "./AdminPushNotificationManager";
import VatSettingsControl from "./VatSettingsControl";
import TacticalCatalogManager from "./TacticalCatalogManager";
import {
  SeasonKey,
  SeasonalPeriod,
  formatDateRangeNo,
  getSeasonForDate,
  getWeeklyTimesForDate,
  normalizeGeneralSettings,
  parseTimeToMinutes,
  validateSeasonalPeriod,
} from "@/lib/opening-hours";

function getNextSuggestedTimeSlot(existingTimes: string[]): string {
  const existingSet = new Set(existingTimes.map((t) => t.trim()));

  // Preferred step: +90 minutes after the latest slot before late night
  const minutesList = existingTimes
    .map((t) => parseTimeToMinutes(t))
    .filter((m): m is number => m !== null)
    .sort((a, b) => a - b);

  if (minutesList.length > 0) {
    const candidateMins = minutesList[minutesList.length - 1] + 90;
    if (candidateMins <= 23 * 60 + 30) {
      const h = String(Math.floor(candidateMins / 60)).padStart(2, "0");
      const m = String(candidateMins % 60).padStart(2, "0");
      const candidate = `${h}:${m}`;
      if (!existingSet.has(candidate)) return candidate;
    }
  }

  const preferredOrder = [
    "12:00",
    "16:30",
    "17:00",
    "18:30",
    "20:00",
    "20:15",
    "21:30",
    "10:30",
    "13:30",
    "15:00",
  ];
  for (const candidate of preferredOrder) {
    if (!existingSet.has(candidate)) return candidate;
  }

  for (let mins = 8 * 60; mins <= 23 * 60 + 45; mins += 15) {
    const h = String(Math.floor(mins / 60)).padStart(2, "0");
    const m = String(mins % 60).padStart(2, "0");
    const candidate = `${h}:${m}`;
    if (!existingSet.has(candidate)) return candidate;
  }

  return "12:00";
}

type SettingsSubTab = "hours" | "general" | "tactical" | "push" | "discounts" | "emails";

const VALID_SETTINGS_SUBTABS: SettingsSubTab[] = [
  "hours",
  "general",
  "tactical",
  "push",
  "discounts",
  "emails",
];

export default function SettingsManager({
  initialSubTab = "hours",
}: {
  initialSubTab?: SettingsSubTab;
} = {}) {
  const [activeSettingsTab, setActiveSettingsTabState] = useState<SettingsSubTab>(initialSubTab);
  const prevInitialSubTabRef = useRef(initialSubTab);

  const setActiveSettingsTab = useCallback((subTab: SettingsSubTab) => {
    setActiveSettingsTabState(subTab);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (subTab === "hours") {
      url.searchParams.delete("subtab");
    } else {
      url.searchParams.set("subtab", subTab);
    }
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, []);

  useEffect(() => {
    if (prevInitialSubTabRef.current !== initialSubTab) {
      prevInitialSubTabRef.current = initialSubTab;
      setActiveSettingsTab(initialSubTab);
    }
  }, [initialSubTab, setActiveSettingsTab]);

  useEffect(() => {
    const syncSubTabFromUrl = () => {
      if (typeof window === "undefined") return;
      const subParam = new URLSearchParams(window.location.search).get("subtab");
      if (subParam && VALID_SETTINGS_SUBTABS.includes(subParam as SettingsSubTab)) {
        setActiveSettingsTabState(subParam as SettingsSubTab);
      } else {
        setActiveSettingsTabState("hours");
      }
    };
    syncSubTabFromUrl();
    window.addEventListener("popstate", syncSubTabFromUrl);
    return () => window.removeEventListener("popstate", syncSubTabFromUrl);
  }, []);
  const [settings, setSettings] = useState<any>(null);
  const [voucherEmail, setVoucherEmail] = useState<string>("krs-vr-arena-as@bilag.fiken.no");
  const [savedVoucherEmail, setSavedVoucherEmail] = useState<string>("krs-vr-arena-as@bilag.fiken.no");
  const [savingVoucherEmail, setSavingVoucherEmail] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newOverrideDate, setNewOverrideDate] = useState("");
  
  // Real-time bookings lookup for special dates
  const [dateBookings, setDateBookings] = useState<Record<string, any[]>>({});
  const [togglingSlot, setTogglingSlot] = useState<string | null>(null);

  // Modal states for adding multiple times to a special date
  const [addingTimeToDate, setAddingTimeToDate] = useState<string | null>(null);
  const [newTimeSlots, setNewTimeSlots] = useState<string[]>(["", "", "", "", ""]);

  // Modal state for editing an existing time slot
  const [editingSlot, setEditingSlot] = useState<{
    date: string;
    timeIndex: number;
    oldTime: string;
    newTime: string;
  } | null>(null);

  // Modal state for duplicating times from one date to other date(s)
  const [duplicateSourceDate, setDuplicateSourceDate] = useState<string | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<"specific" | "range">("specific");
  const [targetDates, setTargetDates] = useState<string[]>([]);
  const [targetDateInput, setTargetDateInput] = useState<string>("");
  const [targetRangeStart, setTargetRangeStart] = useState<string>("");
  const [targetRangeEnd, setTargetRangeEnd] = useState<string>("");
  const [duplicateMergeStrategy, setDuplicateMergeStrategy] = useState<"overwrite" | "merge">("overwrite");
  
  // Vacation Mode & Closed Day Notes States
  const [vacationStart, setVacationStart] = useState("");
  const [vacationEnd, setVacationEnd] = useState("");
  const [vacationReason, setVacationReason] = useState("");
  const [vacationWarning, setVacationWarning] = useState<any[] | null>(null);
  const [applyingVacation, setApplyingVacation] = useState(false);
  const [closedDayNotes, setClosedDayNotes] = useState<Record<string, string>>({});
  const [closedDayNoteDrafts, setClosedDayNoteDrafts] = useState<Record<string, string>>({});
  const [savingClosedDayNote, setSavingClosedDayNote] = useState<string | null>(null);

  // Seasonal schedules & periods states
  const [activeSeasonTab, setActiveSeasonTab] = useState<SeasonKey>("low");
  const [weeklyPlansOpen, setWeeklyPlansOpen] = useState(false);
  const [newPeriodStart, setNewPeriodStart] = useState("");
  const [newPeriodEnd, setNewPeriodEnd] = useState("");
  const [newPeriodSeason, setNewPeriodSeason] = useState<SeasonKey>("high");
  const [newPeriodLabel, setNewPeriodLabel] = useState("");
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [editingPeriod, setEditingPeriod] = useState<SeasonalPeriod | null>(null);
  const [editPeriodError, setEditPeriodError] = useState<string | null>(null);

  const daysOfWeek = [
    { name: "Mandag", index: "1" },
    { name: "Tirsdag", index: "2" },
    { name: "Onsdag", index: "3" },
    { name: "Torsdag", index: "4" },
    { name: "Fredag", index: "5" },
    { name: "Lørdag", index: "6" },
    { name: "Søndag", index: "0" }
  ];

  const fetchBookingsForDates = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/bookings');
      if (res.ok) {
        const allBookings = await res.json();
        const map: Record<string, any[]> = {};
        allBookings.forEach((b: any) => {
          if (b.status !== 'cancelled' && b.status !== 'terminated') {
            if (!map[b.date]) map[b.date] = [];
            map[b.date].push(b);
          }
        });
        setDateBookings(map);
      }
    } catch (e) {
      console.error("Failed to fetch bookings for dates:", e);
    }
  }, []);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const [generalRes, adminRes, closedNotesRes] = await Promise.all([
          fetch('/api/settings'),
          fetch('/api/admin/settings?t=' + Date.now()),
          fetch('/api/admin/closed-notes'),
        ]);
        if (generalRes.ok) {
          const data = await generalRes.json();
          if (data.general) {
            setSettings(normalizeGeneralSettings(data.general));
          } else {
            // Default settings if missing
            setSettings(
              normalizeGeneralSettings({
                openingHours: {
                  "0": [], "1": ["16:00", "17:30", "19:00", "20:30"],
                  "2": ["16:00", "17:30", "19:00", "20:30"], "3": ["16:00", "17:30", "19:00", "20:30"],
                  "4": ["16:00", "17:30", "19:00", "20:30"], "5": ["14:00", "15:30", "17:00", "18:30", "20:00", "21:30"],
                  "6": ["12:00", "13:30", "15:00", "16:30", "18:00", "19:30", "21:00"]
                },
                specialHours: {},
                seasonalPeriods: [],
                reservationFee: 500,
                adminEmail: "post@krsvr.no"
              })
            );
          }
        }
        if (adminRes.ok) {
          const adminData = await adminRes.json();
          const email = adminData.voucherEmail ?? "";
          setVoucherEmail(email);
          setSavedVoucherEmail(email);
        }
        if (closedNotesRes.ok) {
          const notesData = await closedNotesRes.json();
          const notesMap =
            notesData?.notes && typeof notesData.notes === "object"
              ? notesData.notes
              : {};
          setClosedDayNotes(notesMap);
          setClosedDayNoteDrafts(notesMap);
        }
      } catch (err) {
        console.error("Failed to load settings from API", err);
      }
      setLoading(false);
      fetchBookingsForDates();
    };
    fetchSettings();
  }, [fetchBookingsForDates]);

  const saveVoucherEmail = async (suppressToast: boolean = false): Promise<boolean> => {
    setSavingVoucherEmail(true);
    try {
      const trimmed = voucherEmail.trim();
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voucherEmail: trimmed || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Kunne ikke lagre bilags-e-post");
      }
      const persisted = data.voucherEmail ?? "";
      setVoucherEmail(persisted);
      setSavedVoucherEmail(persisted);
      if (!suppressToast) {
        toast.success("E-postadresse for bilag lagret!");
      }
      return true;
    } catch (error: any) {
      toast.error(error?.message || "Kunne ikke lagre bilags-e-post");
      return false;
    } finally {
      setSavingVoucherEmail(false);
    }
  };

  const handleSave = async (explicitSettings?: any, suppressToast: boolean = false) => {
    setSaving(true);
    try {
      const settingsToSave = normalizeGeneralSettings(
        explicitSettings ? { ...explicitSettings } : { ...settings }
      );

      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'general', value: settingsToSave })
      });
      
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || "Failed to save settings");
      }

      if (!explicitSettings && voucherEmail.trim() !== savedVoucherEmail.trim()) {
        const ok = await saveVoucherEmail(true);
        if (!ok) {
          return false;
        }
      }
      
      setSettings(settingsToSave);
      if (!suppressToast) {
        toast.success("Innstillinger lagret!");
      }
      return true;
    } catch (error: any) {
      console.error("Error saving settings:", error);
      toast.error(error?.message || "Kunne ikke lagre innstillinger");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addTimeSlot = async (dayIndex: string) => {
    const normalized = normalizeGeneralSettings(settings);
    const currentDayTimes = normalized.seasonalSchedules[activeSeasonTab]?.[dayIndex] || [];
    const nextSlot = getNextSuggestedTimeSlot(currentDayTimes);

    const updatedSeasonSchedule = {
      ...normalized.seasonalSchedules[activeSeasonTab],
      [dayIndex]: [...currentDayTimes, nextSlot].sort(),
    };
    const newSettings = normalizeGeneralSettings({
      ...normalized,
      seasonalSchedules: {
        ...normalized.seasonalSchedules,
        [activeSeasonTab]: updatedSeasonSchedule,
      },
    });
    setSettings(newSettings);
    const ok = await handleSave(newSettings, true);
    if (ok) {
      toast.success(`Lagt til ${nextSlot} i ${activeSeasonTab === "high" ? "Høysesong" : "Lavsesong"}`);
    }
  };

  const removeTimeSlot = async (dayIndex: string, timeIndex: number) => {
    const baseSchedules = settings?.seasonalSchedules || {
      low: settings?.openingHours || {},
      high: settings?.openingHours || {},
    };
    const currentDayTimes = [...(baseSchedules[activeSeasonTab]?.[dayIndex] || [])];
    currentDayTimes.splice(timeIndex, 1);
    const newSettings = normalizeGeneralSettings({
      ...settings,
      seasonalSchedules: {
        ...baseSchedules,
        [activeSeasonTab]: {
          ...baseSchedules[activeSeasonTab],
          [dayIndex]: currentDayTimes,
        },
      },
    });
    setSettings(newSettings);
    const ok = await handleSave(newSettings, true);
    if (ok) {
      toast.success(`Fjernet klokkeslett fra ${activeSeasonTab === "high" ? "Høysesong" : "Lavsesong"}`);
    }
  };

  const updateTimeSlot = (dayIndex: string, timeIndex: number, value: string) => {
    const baseSchedules = settings?.seasonalSchedules || {
      low: settings?.openingHours || {},
      high: settings?.openingHours || {},
    };
    const currentDayTimes = [...(baseSchedules[activeSeasonTab]?.[dayIndex] || [])];
    currentDayTimes[timeIndex] = value;
    const updatedSeasonalSchedules = {
      ...baseSchedules,
      [activeSeasonTab]: {
        ...baseSchedules[activeSeasonTab],
        [dayIndex]: currentDayTimes,
      },
    };
    setSettings({
      ...settings,
      seasonalSchedules: updatedSeasonalSchedules,
      openingHours:
        activeSeasonTab === "low"
          ? updatedSeasonalSchedules.low
          : settings?.openingHours,
    });
  };

  const handleBlurTimeSlot = async () => {
    const normalized = normalizeGeneralSettings(settings);
    const ok = await handleSave(normalized, true);
    if (ok) {
      toast.success(`Oppdatert klokkeslett i ${activeSeasonTab === "high" ? "Høysesong" : "Lavsesong"}`);
    }
  };

  const handleCopySeasonSchedule = async (source: SeasonKey, target: SeasonKey) => {
    const sourceLabel = source === "high" ? "Høysesong" : "Lavsesong";
    const targetLabel = target === "high" ? "Høysesong" : "Lavsesong";
    if (!window.confirm(`Vil du kopiere alle tider fra ${sourceLabel} til ${targetLabel}? Dette erstatter tidene i ${targetLabel}.`)) {
      return;
    }
    const normalized = normalizeGeneralSettings(settings);
    const copied = JSON.parse(JSON.stringify(normalized.seasonalSchedules[source]));
    const newSettings = normalizeGeneralSettings({
      ...normalized,
      seasonalSchedules: {
        ...normalized.seasonalSchedules,
        [target]: copied,
      },
    });
    setSettings(newSettings);
    const ok = await handleSave(newSettings, true);
    if (ok) {
      toast.success(`Kopierte ukeplan fra ${sourceLabel} til ${targetLabel}`);
    }
  };

  // Seasonal Periods Handlers
  const handleAddSeasonalPeriod = async () => {
    setPeriodError(null);
    const normalized = normalizeGeneralSettings(settings);
    const existingPeriods = normalized.seasonalPeriods || [];
    const candidate = {
      startDate: newPeriodStart,
      endDate: newPeriodEnd,
      season: newPeriodSeason,
      label: newPeriodLabel.trim() || undefined,
    };

    const validation = validateSeasonalPeriod(candidate, existingPeriods);
    if (!validation.valid) {
      setPeriodError(validation.error);
      toast.error(validation.error);
      return;
    }

    const createdPeriod: SeasonalPeriod = {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `period-${Date.now()}`,
      ...candidate,
    };

    const newSettings = normalizeGeneralSettings({
      ...normalized,
      seasonalPeriods: [...existingPeriods, createdPeriod],
    });

    const ok = await handleSave(newSettings, true);
    if (ok) {
      setNewPeriodStart("");
      setNewPeriodEnd("");
      setNewPeriodLabel("");
      setPeriodError(null);
      toast.success("Sesongperiode lagt til!");
    }
  };

  const handleSaveEditedPeriod = async () => {
    if (!editingPeriod) return;
    setEditPeriodError(null);
    const normalized = normalizeGeneralSettings(settings);
    const existingPeriods = normalized.seasonalPeriods || [];

    const candidate = {
      startDate: editingPeriod.startDate,
      endDate: editingPeriod.endDate,
      season: editingPeriod.season,
      label: editingPeriod.label?.trim() || undefined,
    };

    const validation = validateSeasonalPeriod(candidate, existingPeriods, editingPeriod.id);
    if (!validation.valid) {
      setEditPeriodError(validation.error);
      toast.error(validation.error);
      return;
    }

    const updatedPeriods = existingPeriods.map((p: SeasonalPeriod) =>
      p.id === editingPeriod.id ? { ...p, ...candidate } : p
    );

    const newSettings = normalizeGeneralSettings({
      ...normalized,
      seasonalPeriods: updatedPeriods,
    });

    const ok = await handleSave(newSettings, true);
    if (ok) {
      setEditingPeriod(null);
      setEditPeriodError(null);
      toast.success("Sesongperiode oppdatert!");
    }
  };

  const handleDeleteSeasonalPeriod = async (periodId: string) => {
    const normalized = normalizeGeneralSettings(settings);
    const target = normalized.seasonalPeriods.find((p: SeasonalPeriod) => p.id === periodId);
    if (!target) return;
    if (!window.confirm(`Er du sikker på at du vil slette perioden ${formatDateRangeNo(target.startDate, target.endDate)}?`)) {
      return;
    }
    const newSettings = normalizeGeneralSettings({
      ...normalized,
      seasonalPeriods: normalized.seasonalPeriods.filter((p: SeasonalPeriod) => p.id !== periodId),
    });
    const ok = await handleSave(newSettings, true);
    if (ok) {
      if (editingPeriod?.id === periodId) {
        setEditingPeriod(null);
        setEditPeriodError(null);
      }
      toast.success("Sesongperiode slettet.");
    }
  };

  // Special Hours Handlers
  const addOverrideDate = async () => {
    if (!newOverrideDate) return;
    const newSettings = normalizeGeneralSettings({ ...settings });
    if (!newSettings.specialHours) newSettings.specialHours = {};

    // Initialize with active seasonal hours for that specific date
    const activeTimesForDate = getWeeklyTimesForDate(newOverrideDate, newSettings);
    newSettings.specialHours[newOverrideDate] = [...activeTimesForDate];

    const addedDate = newOverrideDate;
    setSettings(newSettings);
    setNewOverrideDate("");
    await handleSave(newSettings, true);
    fetchBookingsForDates();
    toast.success(`La til unntaksdato ${addedDate}`);
  };

  const saveClosedDayNotes = async (
    dates: string[],
    reason: string,
    suppressToast: boolean = false
  ): Promise<boolean> => {
    if (dates.length === 0) return true;
    const singleKey = dates.length === 1 ? dates[0] : "__bulk__";
    setSavingClosedDayNote(singleKey);
    try {
      const trimmed = reason.trim();
      const res = await fetch('/api/admin/closed-notes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'closed_days',
          dates,
          reason: trimmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Kunne ikke lagre årsak");
      }
      if (data?.notes && typeof data.notes === "object") {
        setClosedDayNotes(data.notes);
        setClosedDayNoteDrafts((prev) => {
          const next = { ...prev };
          dates.forEach((d) => {
            if (trimmed) next[d] = trimmed;
            else delete next[d];
          });
          return next;
        });
      }
      if (!suppressToast) {
        toast.success(trimmed ? "Årsak lagret!" : "Årsak fjernet!");
      }
      return true;
    } catch (error: any) {
      if (!suppressToast) {
        toast.error(error?.message || "Kunne ikke lagre årsak");
      }
      return false;
    } finally {
      setSavingClosedDayNote(null);
    }
  };

  const removeOverrideDate = async (date: string) => {
    if (!window.confirm(`Er du sikker på at du vil fjerne unntaksdatoen ${date}?`)) return;
    const newSettings = { ...settings };
    delete newSettings.specialHours[date];
    setSettings(newSettings);
    await handleSave(newSettings, true);
    if (closedDayNotes[date]) {
      await saveClosedDayNotes([date], "", true);
    }
    toast.success(`Fjernet unntaksdato ${date}.`);
  };

  const openAddTimeModal = (date: string) => {
    setAddingTimeToDate(date);
    setNewTimeSlots(["", "", "", "", ""]);
  };

  const handleFill90MinIntervals = () => {
    const startTime = newTimeSlots.find(t => t.trim().length > 0) || "10:30";
    const [hStr, mStr] = startTime.split(":");
    let totalMins = (parseInt(hStr, 10) || 10) * 60 + (parseInt(mStr, 10) || 0);

    const generated: string[] = [];
    for (let i = 0; i < newTimeSlots.length; i++) {
      const mins = totalMins + i * 90;
      const hours = Math.floor(mins / 60) % 24;
      const remainingMins = mins % 60;
      generated.push(`${String(hours).padStart(2, "0")}:${String(remainingMins).padStart(2, "0")}`);
    }
    setNewTimeSlots(generated);
  };

  const handleAddField = () => {
    setNewTimeSlots(prev => [...prev, ""]);
  };

  const handleSaveNewTimes = async () => {
    if (!addingTimeToDate) return;

    const validTimes = newTimeSlots
      .map(t => t.trim())
      .filter(t => t.length > 0);

    if (validTimes.length === 0) {
      toast.error("Vennligst fyll ut minst ett klokkeslett.");
      return;
    }

    const existing: string[] = settings.specialHours?.[addingTimeToDate] || [];
    const alreadyExist = validTimes.filter(t => existing.includes(t));
    const toAdd = Array.from(new Set(validTimes.filter(t => !existing.includes(t))));

    if (toAdd.length === 0) {
      toast.error(
        alreadyExist.length > 0 
          ? `Alle de oppgitte tidspunktene (${alreadyExist.join(", ")}) finnes allerede på denne datoen.`
          : "Ingen nye tidspunkter å legge til."
      );
      return;
    }

    const updatedTimes = Array.from(new Set([...existing, ...toAdd])).sort();
    const newSettings = {
      ...settings,
      specialHours: {
        ...(settings.specialHours || {}),
        [addingTimeToDate]: updatedTimes
      }
    };

    setSettings(newSettings);
    setAddingTimeToDate(null);
    await handleSave(newSettings, true);
    toast.success(`La til ${toAdd.length} nye klokkeslett for ${addingTimeToDate}!`);
  };

  const handleSaveEditSlot = async () => {
    if (!editingSlot || !editingSlot.newTime) return;
    const { date, timeIndex, oldTime, newTime } = editingSlot;
    const trimmedNew = newTime.trim();

    if (!trimmedNew) {
      toast.error("Vennligst oppgi et gyldig klokkeslett.");
      return;
    }

    if (oldTime === trimmedNew) {
      setEditingSlot(null);
      return;
    }

    const currentTimes = [...(settings.specialHours?.[date] || [])];
    if (currentTimes.includes(trimmedNew) && currentTimes[timeIndex] !== trimmedNew) {
      toast.error(`Klokkeslettet ${trimmedNew} finnes allerede på denne datoen.`);
      return;
    }

    currentTimes[timeIndex] = trimmedNew;
    currentTimes.sort();

    const newSettings = {
      ...settings,
      specialHours: {
        ...(settings.specialHours || {}),
        [date]: currentTimes
      }
    };

    setSettings(newSettings);
    setEditingSlot(null);
    await handleSave(newSettings, true);
    toast.success(`Endret klokkeslett fra ${oldTime} til ${trimmedNew}!`);
  };

  const removeSpecialTimeSlot = async (date: string, timeIndex: number) => {
    const timeToRemove = settings.specialHours?.[date]?.[timeIndex];
    const newSettings = { ...settings };
    if (newSettings.specialHours?.[date]) {
      newSettings.specialHours[date].splice(timeIndex, 1);
    }
    setSettings(newSettings);
    await handleSave(newSettings, true);
    toast.success(`Fjernet klokkeslett ${timeToRemove || ''}.`);
  };

  const resetSpecialHoursToDefault = async (date: string) => {
    const defaultHours = getWeeklyTimesForDate(date, settings);
    const activeSeason = getSeasonForDate(date, settings);
    const newSettings = normalizeGeneralSettings({
      ...settings,
      specialHours: {
        ...(settings.specialHours || {}),
        [date]: defaultHours,
      },
    });
    setSettings(newSettings);
    await handleSave(newSettings, true);
    if (closedDayNotes[date]) {
      await saveClosedDayNotes([date], "", true);
    }
    toast.success(
      `Tilbakestilt til gjeldende ukeplan (${activeSeason === "high" ? "Høysesong" : "Lavsesong"}).`
    );
  };

  const openDuplicateModal = (sourceDate: string) => {
    setDuplicateSourceDate(sourceDate);
    setDuplicateMode("specific");
    setTargetDates([]);
    const nextDay = format(addDays(new Date(sourceDate + "T12:00:00"), 1), "yyyy-MM-dd");
    setTargetDateInput(nextDay);
    setTargetRangeStart(nextDay);
    setTargetRangeEnd(format(addDays(new Date(sourceDate + "T12:00:00"), 5), "yyyy-MM-dd"));
    setDuplicateMergeStrategy("overwrite");
  };

  const handleAddTargetDate = (dateToAdd?: string) => {
    const val = (dateToAdd || targetDateInput).trim();
    if (!val) return;
    if (val === duplicateSourceDate) {
      toast.error("Kan ikke duplisere til samme dato som kilden.");
      return;
    }
    if (!targetDates.includes(val)) {
      setTargetDates(prev => [...prev, val].sort());
      setTargetDateInput("");
    } else {
      toast.error("Datoen er allerede lagt til i listen.");
    }
  };

  const handleRemoveTargetDate = (dateToRemove: string) => {
    setTargetDates(prev => prev.filter(d => d !== dateToRemove));
  };

  const handleAddNextDayPreset = () => {
    if (!duplicateSourceDate) return;
    const nextDay = format(addDays(new Date(duplicateSourceDate + "T12:00:00"), 1), "yyyy-MM-dd");
    handleAddTargetDate(nextDay);
  };

  const handleAddNextWeekSameDayPreset = () => {
    if (!duplicateSourceDate) return;
    const nextWeek = format(addDays(new Date(duplicateSourceDate + "T12:00:00"), 7), "yyyy-MM-dd");
    handleAddTargetDate(nextWeek);
  };

  const handleExecuteDuplicate = async () => {
    if (!duplicateSourceDate) return;
    const sourceTimes = settings.specialHours?.[duplicateSourceDate] || [];
    if (sourceTimes.length === 0) {
      toast.error("Kildedatoen har ingen klokkeslett å duplisere.");
      return;
    }

    let finalTargetDates: string[] = [];
    if (duplicateMode === "specific") {
      finalTargetDates = [...targetDates];
      if (targetDateInput && !finalTargetDates.includes(targetDateInput) && targetDateInput !== duplicateSourceDate) {
        finalTargetDates.push(targetDateInput);
      }
    } else {
      if (!targetRangeStart || !targetRangeEnd) {
        toast.error("Vennligst oppgi både fra- og til-dato for intervallet.");
        return;
      }
      if (targetRangeStart > targetRangeEnd) {
        toast.error("Fra-dato må være før eller lik til-dato.");
        return;
      }
      let curr = new Date(targetRangeStart + "T12:00:00");
      const end = new Date(targetRangeEnd + "T12:00:00");
      while (curr <= end) {
        const dStr = format(curr, "yyyy-MM-dd");
        if (dStr !== duplicateSourceDate && !finalTargetDates.includes(dStr)) {
          finalTargetDates.push(dStr);
        }
        curr = addDays(curr, 1);
      }
    }

    if (finalTargetDates.length === 0) {
      toast.error("Vennligst velg minst én måldato.");
      return;
    }

    const newSettings = {
      ...settings,
      specialHours: {
        ...(settings.specialHours || {})
      }
    };

    finalTargetDates.forEach(tDate => {
      if (duplicateMergeStrategy === "overwrite" || !newSettings.specialHours[tDate]) {
        newSettings.specialHours[tDate] = [...sourceTimes];
      } else {
        newSettings.specialHours[tDate] = Array.from(
          new Set([...(newSettings.specialHours[tDate] || []), ...sourceTimes])
        ).sort();
      }
    });

    setSettings(newSettings);
    setDuplicateSourceDate(null);
    await handleSave(newSettings, true);
    fetchBookingsForDates();
    toast.success(`Dupliserte ${sourceTimes.length} klokkeslett til ${finalTargetDates.length} dato(er)!`);
  };

  const handleToggleSlotBlock = async (date: string, time: string, isBlocked: boolean) => {
    const slotKey = `${date}-${time}`;
    setTogglingSlot(slotKey);
    const newBlockState = !isBlocked;

    // Optimistic update
    setDateBookings(prev => {
      const list = prev[date] ? [...prev[date]] : [];
      if (newBlockState) {
        list.push({
          date,
          time,
          bookingType: 'system',
          firstName: 'Sperret',
          status: 'confirmed'
        });
      } else {
        const filtered = list.filter(b => !(b.time === time && (b.bookingType === 'system' || b.email?.includes('system@sperret') || b.firstName === 'Sperret')));
        return { ...prev, [date]: filtered };
      }
      return { ...prev, [date]: list };
    });

    try {
      const res = await fetch('/api/admin/slots/toggle-block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date,
          time,
          block: newBlockState
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Klarte ikke å endre slot-status");
      }

      toast.success(newBlockState ? `Kl ${time} er nå sperret (opptatt i kalender)` : `Kl ${time} er nå åpnet og ledig`);
      fetchBookingsForDates();
    } catch (e: any) {
      toast.error(e.message);
      fetchBookingsForDates();
    } finally {
      setTogglingSlot(null);
    }
  };

  const handleBulkSlotBlock = async (date: string, times: string[], block: boolean) => {
    try {
      const res = await fetch('/api/admin/slots/toggle-block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date,
          times,
          block
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Klarte ikke å endre tider");
      }

      toast.success(block ? `Alle tider den ${date} er nå sperret` : `Alle tider den ${date} er nå åpnet`);
      fetchBookingsForDates();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleApplyVacation = async (force: boolean = false) => {
    if (!vacationStart || !vacationEnd) return;
    if (vacationStart > vacationEnd) {
      toast.error("Start date must be before end date");
      return;
    }

    setApplyingVacation(true);
    
    try {
      if (!force) {
        // Check for conflicting bookings
        const qRes = await fetch(`/api/admin/bookings`);
        if (qRes.ok) {
          const allBookings = await qRes.json();
          const conflictingBookings = allBookings.filter((b: any) => {
            return b.status !== "cancelled" && b.date >= vacationStart && b.date <= vacationEnd;
          });

          if (conflictingBookings.length > 0) {
            setVacationWarning(conflictingBookings);
            setApplyingVacation(false);
            return;
          }
        }
      }

      // Apply vacation
      const newSettings = { ...settings };
      if (!newSettings.specialHours) newSettings.specialHours = {};
      
      let currentDate = new Date(vacationStart);
      const endDate = new Date(vacationEnd);
      const appliedDates: string[] = [];
      
      while (currentDate <= endDate) {
        const dateStr = format(currentDate, "yyyy-MM-dd");
        newSettings.specialHours[dateStr] = [];
        appliedDates.push(dateStr);
        currentDate = addDays(currentDate, 1);
      }

      const trimmedVacationReason = vacationReason.trim();
      
      setSettings(newSettings);
      setVacationStart("");
      setVacationEnd("");
      setVacationReason("");
      setVacationWarning(null);
      await handleSave(newSettings, true);
      if (trimmedVacationReason && appliedDates.length > 0) {
        await saveClosedDayNotes(appliedDates, trimmedVacationReason, true);
      }
      fetchBookingsForDates();
      toast.success("Feriemodus er aktivert og lagret!");
    } catch (error) {
      console.error("Error applying vacation:", error);
      toast.error("Kunne ikke aktivere feriemodus");
    }
    setApplyingVacation(false);
  };

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-zinc-300" /></div>;
  }

  const specialDates = Object.keys(settings.specialHours || {}).sort();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4 border-b border-white/[0.08]">
        <button 
          onClick={() => setActiveSettingsTab("hours")} 
          className={`apple-press px-3.5 py-1.5 rounded-full text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeSettingsTab === 'hours' ? 'bg-white text-black font-semibold shadow-sm' : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200 font-medium'}`}
        >
          Åpningstider
        </button>
        <button 
          onClick={() => setActiveSettingsTab("general")} 
          className={`apple-press px-3.5 py-1.5 rounded-full text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeSettingsTab === 'general' ? 'bg-white text-black font-semibold shadow-sm' : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200 font-medium'}`}
        >
          Generelle Innstillinger
        </button>
        <button 
          onClick={() => setActiveSettingsTab("tactical")} 
          className={`apple-press px-3.5 py-1.5 rounded-full text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeSettingsTab === 'tactical' ? 'bg-white text-black font-semibold shadow-sm' : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200 font-medium'}`}
        >
          Tactical Arena
        </button>
        <button 
          onClick={() => setActiveSettingsTab("push")} 
          className={`apple-press px-3.5 py-1.5 rounded-full text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeSettingsTab === 'push' ? 'bg-white text-black font-semibold shadow-sm' : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200 font-medium'}`}
        >
          Push-varsler
        </button>
        <button 
          onClick={() => setActiveSettingsTab("discounts")} 
          className={`apple-press px-3.5 py-1.5 rounded-full text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeSettingsTab === 'discounts' ? 'bg-white text-black font-semibold shadow-sm' : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200 font-medium'}`}
        >
          Rabattkoder
        </button>
        <button 
          onClick={() => setActiveSettingsTab("emails")} 
          className={`apple-press px-3.5 py-1.5 rounded-full text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${activeSettingsTab === 'emails' ? 'bg-white text-black font-semibold shadow-sm' : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200 font-medium'}`}
        >
          E-postmaler
        </button>
      </div>

      {(activeSettingsTab === "general" || activeSettingsTab === "hours") && (
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-light text-white">
                {activeSettingsTab === "hours" ? "Åpningstider" : "Generelle Innstillinger"}
              </h2>
              <p className="text-zinc-400 text-xs sm:text-sm">
                {activeSettingsTab === "hours" ? "Administrer faste og spesielle åpningstider for arenaen." : "Administrer kontaktinfo, vilkår og sikkerhetsfunksjoner."}
              </p>
            </div>
            {activeSettingsTab === "general" ? (
              <button 
                onClick={() => handleSave()}
                disabled={saving}
                className="apple-press self-start sm:self-auto flex items-center gap-2 bg-white text-black px-4 py-2 rounded-full hover:bg-zinc-200 transition-colors disabled:opacity-50 text-xs sm:text-sm font-semibold shrink-0 cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Lagre Endringer
              </button>
            ) : (
              <div className="self-start sm:self-auto flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs shadow-sm shrink-0">
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-300" />
                    <span className="text-zinc-200 font-medium">Lagrer endringer...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-zinc-400 font-medium">Endringer lagres automatisk</span>
                  </>
                )}
              </div>
            )}
          </div>

          {activeSettingsTab === "general" && (
            <div className="apple-surface rounded-2xl p-4 sm:p-6 w-full max-w-full overflow-hidden">
                <VatSettingsControl />

                <div className="mb-6 bg-red-950/20 border border-red-900/50 p-6 rounded-2xl">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-medium text-red-400 mb-1">Nødbryter for booking (Steng nettbooking)</h3>
              <p className="text-sm text-zinc-400">Når denne er aktivert, blir bekreftelsesknappen i bookingflyten erstattet av en beskjed om at nettbooking midlertidig er stengt. Bruk denne for å stanse alle nye reservasjoner umiddelbart.</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer ml-4 shrink-0">
              <input 
                type="checkbox" 
                className="sr-only peer" 
                checked={settings.bookingsClosed || false}
                onChange={async (e) => {
                  const newValue = e.target.checked;
                  const newSettings = {...settings, bookingsClosed: newValue};
                  setSettings(newSettings);
                  
                  // Auto-save emergency switch to ensure it takes effect immediately
                  try {
                    await fetch('/api/settings', {
                      method: 'PUT',
                      headers: {'Content-Type': 'application/json'},
                      body: JSON.stringify({ key: 'general', value: newSettings })
                    });
                    toast.success(newValue ? "Nettbooking er nå STENGT" : "Nettbooking er nå ÅPEN");
                  } catch (error) {
                    console.error("Error saving emergency switch:", error);
                    toast.error("Kunne ikke oppdatere nødbryteren");
                  }
                }}
              />
              <div className="w-14 h-7 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-red-500"></div>
            </label>
          </div>
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium text-zinc-300 mb-2">Administrator e-post</label>
          <p className="text-zinc-400 text-xs mb-2">Denne adressen mottar henvendelser fra kontaktskjema og varsler om nye bookinger, og vises i bunnteksten på nettsiden.</p>
          <input 
            type="email"
            value={settings.adminEmail || "post@krsvr.no"} 
            onChange={(e) => setSettings({...settings, adminEmail: e.target.value})} 
            placeholder="post@krsvr.no"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-white focus:outline-none focus:border-white/35"
          />
        </div>

        <div className="mb-6">
          <label htmlFor="voucher-email-input" className="block text-sm font-medium text-zinc-300 mb-2">E-postadresse for bilag (regnskap / dagsoppgjør)</label>
          <p className="text-zinc-400 text-xs mb-2">E-postadresse som bilag og dagsoppgjør skal sendes til (for eksempel Fiken bilagsinnboks).</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="voucher-email-input"
              type="email"
              value={voucherEmail}
              onChange={(e) => setVoucherEmail(e.target.value)}
              placeholder="krs-vr-arena-as@bilag.fiken.no"
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-white focus:outline-none focus:border-white/35"
            />
            <button
              type="button"
              onClick={() => saveVoucherEmail(false)}
              disabled={savingVoucherEmail || voucherEmail.trim() === savedVoucherEmail.trim()}
              className="px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-medium text-white border border-zinc-700 disabled:opacity-50 transition-colors shrink-0"
            >
              {savingVoucherEmail ? "Lagrer..." : "Lagre bilags-e-post"}
            </button>
          </div>
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium text-zinc-300 mb-2">Påminnelse om Navneliste (Dager før ankomst)</label>
          <p className="text-zinc-400 text-xs mb-2">Hvor mange dager før arrangementsdatoen den daglige påminnelsesjobben skal begynne å purre kunden på e-post dersom navnelisten ikke er registrert (standard: 3 dager).</p>
          <input 
            type="number"
            min="1"
            max="30"
            value={settings.nameListReminderDays ?? 3} 
            onChange={(e) => setSettings({...settings, nameListReminderDays: parseInt(e.target.value, 10) || 3})} 
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-white focus:outline-none focus:border-white/35"
          />
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium text-zinc-300 mb-2">Tekst i bestillingsbekreftelse (e-post)</label>
          <p className="text-zinc-400 text-xs mb-2">Valgfri melding som tas med i bekreftelsen og kvitteringen som sendes til kunden på e-post.</p>
          <textarea 
            value={settings.bookingConfirmationText || ""} 
            onChange={(e) => setSettings({...settings, bookingConfirmationText: e.target.value})} 
            placeholder="Skriv eventuell tilleggstekst til bestillingsbekreftelsen..."
            className="w-full h-32 bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-white focus:outline-none focus:border-white/35"
          />
        </div>

        <div className="mb-8">
          <label className="block text-sm font-medium text-zinc-300 mb-2">Vilkår for bruk (vises i booking steg 5)</label>
          <textarea 
            value={settings.termsContent || ""} 
            onChange={(e) => setSettings({...settings, termsContent: e.target.value})} 
            placeholder="Skriv vilkår og betingelser her..."
            className="w-full h-64 bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-white focus:outline-none focus:border-white/35"
          />
        </div>
            </div>
          )}

          {activeSettingsTab === "hours" && (
            <div className="space-y-6 w-full max-w-full">
              {/* Panel 1: Faste åpningstider (ukeplaner) */}
              {(() => {
                const todaySeason = getSeasonForDate(format(new Date(), "yyyy-MM-dd"), settings);
                return (
                  <section className="apple-surface rounded-2xl p-4 sm:p-6 w-full max-w-full overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={weeklyPlansOpen}
                      onClick={() => setWeeklyPlansOpen((prev) => !prev)}
                      className="w-full flex items-center justify-between gap-4 text-left cursor-pointer group"
                    >
                      <div className="min-w-0">
                        <h3 className="text-base sm:text-lg font-medium text-white flex flex-wrap items-center gap-2">
                          <Clock className="w-4 h-4 text-zinc-400 shrink-0" />
                          <span>Faste åpningstider (ukeplaner)</span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                              todaySeason === "high"
                                ? "bg-white/[0.12] text-white border-white/25"
                                : "bg-zinc-900 text-zinc-300 border-zinc-700"
                            }`}
                          >
                            Aktiv i dag: {todaySeason === "high" ? "Høysesong" : "Lavsesong"}
                          </span>
                        </h3>
                        <p className="text-xs text-zinc-400 mt-1">
                          Rediger starttider for Lavsesong (standard hele året) og Høysesong (brukes i valgte perioder).
                        </p>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 group-hover:text-white transition-colors">
                        <span className="hidden sm:inline">{weeklyPlansOpen ? "Skjul" : "Vis"}</span>
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            weeklyPlansOpen ? "rotate-180" : ""
                          }`}
                        />
                      </span>
                    </button>

                    {weeklyPlansOpen && (
                      <div className="mt-5 pt-5 border-t border-white/[0.08] space-y-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex rounded-xl bg-zinc-950 border border-zinc-800 p-1">
                            <button
                              type="button"
                              onClick={() => setActiveSeasonTab("low")}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                                activeSeasonTab === "low"
                                  ? "bg-zinc-800 text-white"
                                  : "text-zinc-400 hover:text-zinc-200"
                              }`}
                            >
                              Lavsesong (Standard)
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveSeasonTab("high")}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                                activeSeasonTab === "high"
                                  ? "bg-white/[0.14] text-white border border-white/35"
                                  : "text-zinc-400 hover:text-zinc-200"
                              }`}
                            >
                              Høysesong
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopySeasonSchedule(
                                activeSeasonTab === "low" ? "high" : "low",
                                activeSeasonTab
                              )
                            }
                            className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-2 rounded-lg transition-colors cursor-pointer"
                            title={
                              activeSeasonTab === "low"
                                ? "Kopier tider fra Høysesong til Lavsesong"
                                : "Kopier tider fra Lavsesong til Høysesong"
                            }
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {activeSeasonTab === "low" ? "Kopier fra Høysesong" : "Kopier fra Lavsesong"}
                          </button>
                        </div>

                        <div className="divide-y divide-white/[0.06]">
                          {daysOfWeek.map(({ name: day, index: dayIndex }) => {
                            const activeSchedule =
                              settings.seasonalSchedules?.[activeSeasonTab] || settings.openingHours || {};
                            const times = activeSchedule[dayIndex] || [];

                            return (
                              <div
                                key={day}
                                className="py-3.5 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-start gap-3 md:gap-4"
                              >
                                <div className="w-32 font-medium text-zinc-300 pt-2">{day}</div>
                                <div className="flex-1 flex flex-wrap gap-3">
                                  {times.map((time: string, tIndex: number) => (
                                    <div key={tIndex} className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-lg p-1">
                                      <input
                                        type="time"
                                        value={time}
                                        onChange={(e) => updateTimeSlot(dayIndex, tIndex, e.target.value)}
                                        onBlur={handleBlurTimeSlot}
                                        className="w-auto min-w-[5.5rem] bg-transparent text-base sm:text-sm text-white px-2 py-1 focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => removeTimeSlot(dayIndex, tIndex)}
                                        className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-red-400/10 rounded-md transition-colors cursor-pointer"
                                        title="Fjern tidspunkt"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => addTimeSlot(dayIndex)}
                                    className="flex items-center gap-1 text-sm bg-zinc-800/50 hover:bg-zinc-800 text-zinc-300 px-3 py-2 rounded-lg transition-colors border border-dashed border-zinc-700 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" /> Legg til tid
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* Panel 2: Sesongperioder */}
              <section className="apple-surface rounded-2xl p-4 sm:p-6 w-full max-w-full overflow-hidden space-y-5">
                <div>
                  <h3 className="text-base sm:text-lg font-medium text-white flex flex-wrap items-center gap-2">
                    <CalendarIcon className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span>Sesongperioder</span>
                    {(settings.seasonalPeriods?.length || 0) > 0 && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/[0.08] text-zinc-300 border border-white/[0.1] tabular-nums">
                        {settings.seasonalPeriods.length}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Datoer som ikke faller innenfor en periode bruker automatisk Lavsesong. Begge datoene (fra og til) inngår i perioden, og datounntak lenger ned har alltid prioritet over ukeplanen.
                  </p>
                </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end min-w-0">
            <div className="min-w-0">
              <label className="block text-xs text-zinc-400 mb-1">Fra dato (inkludert)</label>
              <input
                type="date"
                value={newPeriodStart}
                onChange={(e) => {
                  setNewPeriodStart(e.target.value);
                  setPeriodError(null);
                }}
                className="w-full min-w-0 max-w-full box-border bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs text-zinc-400 mb-1">Til dato (inkludert)</label>
              <input
                type="date"
                value={newPeriodEnd}
                onChange={(e) => {
                  setNewPeriodEnd(e.target.value);
                  setPeriodError(null);
                }}
                className="w-full min-w-0 max-w-full box-border bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs text-zinc-400 mb-1">Ukeplan</label>
              <select
                value={newPeriodSeason}
                onChange={(e) => setNewPeriodSeason(e.target.value as SeasonKey)}
                className="w-full min-w-0 max-w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
              >
                <option value="high">Høysesong</option>
                <option value="low">Lavsesong</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-xs text-zinc-400 mb-1">Navn / notat (valgfritt)</label>
              <input
                type="text"
                value={newPeriodLabel}
                onChange={(e) => setNewPeriodLabel(e.target.value)}
                placeholder="F.eks. Høstferie"
                className="w-full min-w-0 max-w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
              />
            </div>
            <button
              type="button"
              onClick={handleAddSeasonalPeriod}
              disabled={!newPeriodStart || !newPeriodEnd || saving}
              className="flex items-center justify-center gap-2 bg-white hover:bg-zinc-200 text-black px-4 py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-50 h-[40px]"
            >
              <Plus className="w-4 h-4" /> Legg til periode
            </button>
          </div>

          {periodError && (
            <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl text-sm text-red-300 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{periodError}</span>
            </div>
          )}

          {(!settings.seasonalPeriods || settings.seasonalPeriods.length === 0) ? (
            <div className="text-xs text-zinc-500 italic p-4 bg-zinc-950/40 rounded-xl border border-zinc-800/80 text-center">
              Ingen sesongperioder lagt inn enda. Alle datoer bruker Lavsesong som standard.
            </div>
          ) : (
            <div className="space-y-2.5">
              {(settings.seasonalPeriods as SeasonalPeriod[]).map((period) => {
                const todayStr = format(new Date(), "yyyy-MM-dd");
                const isActiveNow = period.startDate <= todayStr && todayStr <= period.endDate;
                const isExpired = period.endDate < todayStr;
                const isEditingThis = editingPeriod?.id === period.id;

                if (isEditingThis && editingPeriod) {
                  return (
                    <div
                      key={period.id}
                      className="p-4 bg-zinc-950 border border-white/30 rounded-xl space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
                        <div className="min-w-0">
                          <label className="block text-[11px] text-zinc-400 mb-1">Fra dato</label>
                          <input
                            type="date"
                            value={editingPeriod.startDate}
                            onChange={(e) => {
                              setEditingPeriod({ ...editingPeriod, startDate: e.target.value });
                              setEditPeriodError(null);
                            }}
                            className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="block text-[11px] text-zinc-400 mb-1">Til dato</label>
                          <input
                            type="date"
                            value={editingPeriod.endDate}
                            onChange={(e) => {
                              setEditingPeriod({ ...editingPeriod, endDate: e.target.value });
                              setEditPeriodError(null);
                            }}
                            className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">Ukeplan</label>
                          <select
                            value={editingPeriod.season}
                            onChange={(e) =>
                              setEditingPeriod({
                                ...editingPeriod,
                                season: e.target.value as SeasonKey,
                              })
                            }
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                          >
                            <option value="high">Høysesong</option>
                            <option value="low">Lavsesong</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">Navn / notat</label>
                          <input
                            type="text"
                            value={editingPeriod.label || ""}
                            onChange={(e) =>
                              setEditingPeriod({ ...editingPeriod, label: e.target.value })
                            }
                            placeholder="Valgfritt navn"
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                          />
                        </div>
                      </div>
                      {editPeriodError && (
                        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                          <span>{editPeriodError}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPeriod(null);
                            setEditPeriodError(null);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white bg-zinc-900 border border-zinc-800"
                        >
                          Avbryt
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveEditedPeriod}
                          disabled={saving}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-zinc-200 text-black disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" /> Lagre endring
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={period.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border ${
                      isActiveNow
                        ? "bg-zinc-950/90 border-white/30"
                        : isExpired
                        ? "bg-zinc-950/40 border-zinc-800/60 opacity-75"
                        : "bg-zinc-950/70 border-zinc-800"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                          period.season === "high"
                            ? "bg-white/[0.14] text-white border border-white/35"
                            : "bg-zinc-800 text-zinc-300 border border-zinc-700"
                        }`}
                      >
                        {period.season === "high" ? "Høysesong" : "Lavsesong"}
                      </span>
                      <span className="text-sm font-mono text-zinc-200">
                        {formatDateRangeNo(period.startDate, period.endDate)}
                      </span>
                      {period.label && (
                        <span className="text-sm text-zinc-400">· {period.label}</span>
                      )}
                      {isActiveNow && (
                        <span className="text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                          Aktiv nå
                        </span>
                      )}
                      {isExpired && (
                        <span className="text-[11px] text-zinc-500 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-full">
                          Utløpt
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPeriod({ ...period });
                          setEditPeriodError(null);
                        }}
                        className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors"
                        title="Rediger periode"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSeasonalPeriod(period.id)}
                        className="p-2 text-zinc-500 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                        title="Fjern periode"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
              </section>

              {/* Panel 3: Spesielle datoer og unntak */}
              <section className="apple-surface rounded-2xl p-4 sm:p-6 w-full max-w-full overflow-hidden space-y-5">
                <div>
                  <h3 className="text-base sm:text-lg font-medium text-white flex flex-wrap items-center gap-2">
                    <CalendarIcon className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span>Spesielle datoer og unntak</span>
                    {specialDates.length > 0 && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/[0.08] text-zinc-300 border border-white/[0.1] tabular-nums">
                        {specialDates.length}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Overstyr åpningstider for enkeltdatoer (f.eks. helligdager eller ferier). For å stenge en hel dag, legg til datoen og fjern alle tidspunkter.
                  </p>
                </div>

        <div className="flex flex-col sm:flex-row gap-3 min-w-0">
          <input 
            type="date" 
            value={newOverrideDate}
            onChange={(e) => setNewOverrideDate(e.target.value)}
            className="w-full sm:w-auto min-w-0 max-w-full box-border bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
          />
          <button 
            onClick={addOverrideDate}
            disabled={!newOverrideDate}
            className="flex items-center justify-center gap-2 bg-zinc-800 text-white px-4 py-2 rounded-xl hover:bg-zinc-700 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Legg til unntaksdato
          </button>
        </div>

        <div className="p-4 sm:p-5 bg-zinc-950/50 border border-white/[0.08] rounded-xl">
          <h4 className="text-md font-medium text-zinc-200 mb-2 flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-zinc-300" /> Feriemodus (steng datointervall)
          </h4>
          <p className="text-sm text-zinc-400 mb-4">Steng alle bookingtider mellom to datoer.</p>
          
          <div className="flex flex-col sm:flex-row flex-wrap gap-4 items-stretch sm:items-end min-w-0">
            <div className="w-full sm:w-auto min-w-0">
              <label className="block text-xs text-zinc-500 mb-1">Fra og med</label>
              <input 
                type="date" 
                value={vacationStart}
                onChange={(e) => setVacationStart(e.target.value)}
                className="w-full sm:w-auto min-w-0 max-w-full box-border bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
              />
            </div>
            <div className="w-full sm:w-auto min-w-0">
              <label className="block text-xs text-zinc-500 mb-1">Til og med</label>
              <input 
                type="date" 
                value={vacationEnd}
                onChange={(e) => setVacationEnd(e.target.value)}
                className="w-full sm:w-auto min-w-0 max-w-full box-border bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
              />
            </div>
            <div className="w-full sm:flex-1 sm:min-w-[200px]">
              <label className="block text-xs text-zinc-500 mb-1">Årsak (valgfritt)</label>
              <input
                type="text"
                value={vacationReason}
                onChange={(e) => setVacationReason(e.target.value)}
                maxLength={240}
                placeholder="F.eks. Juleferie"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
              />
            </div>
            <button 
              onClick={() => handleApplyVacation(false)}
              disabled={!vacationStart || !vacationEnd || applyingVacation}
              className="flex items-center justify-center gap-2 bg-zinc-800 text-white px-4 py-2 rounded-xl hover:bg-zinc-700 transition-colors disabled:opacity-50 h-[42px]"
            >
              {applyingVacation ? <Loader2 className="w-4 h-4 animate-spin" /> : "Aktiver feriemodus"}
            </button>
          </div>

          {vacationWarning && (
            <div className="mt-4 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl">
              <h5 className="text-amber-400 font-medium mb-2 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Advarsel: Aktive bookinger funnet
              </h5>
              <p className="text-sm text-amber-200/70 mb-4">
                Det finnes {vacationWarning.length} aktiv(e) booking(er) i denne perioden. Aktivering av feriemodus vil stenge tidspunktene, men du må manuelt kansellere disse bookingene og varsle kundene.
              </p>
              <div className="flex gap-3">
                <button 
                  onClick={() => handleApplyVacation(true)}
                  className="bg-amber-500/20 text-amber-400 px-4 py-2 rounded-lg text-sm font-medium hover:bg-amber-500/30 transition-colors"
                >
                  Aktiver likevel
                </button>
                <button 
                  onClick={() => setVacationWarning(null)}
                  className="bg-zinc-800 text-zinc-300 px-4 py-2 rounded-lg text-sm font-medium hover:bg-zinc-700 transition-colors"
                >
                  Avbryt
                </button>
              </div>
            </div>
          )}
        </div>

        {specialDates.length === 0 ? (
          <div className="text-sm text-zinc-500 italic p-6 bg-zinc-950/40 rounded-xl border border-zinc-800 text-center">
            Ingen unntaksdatoer opprettet enda. Velg en dato ovenfor for å overstyre åpningstider eller sperre tidspunkter.
          </div>
        ) : (
          <div className="space-y-6">
            {specialDates.map((date) => {
              const times = settings.specialHours[date] || [];
              const dateObj = new Date(date);
              const formattedDate = format(dateObj, "EEEE d. MMMM yyyy", { locale: nb });
              const dayBookings = dateBookings[date] || [];

              // Determine slot statuses
              const blockedTimes = times.filter((t: string) => {
                const b = dayBookings.find(bk => bk.time === t);
                return b && (b.bookingType === 'system' || b.email?.includes('system@sperret') || b.firstName === 'Sperret');
              });
              const customerBookedTimes = times.filter((t: string) => {
                const b = dayBookings.find(bk => bk.time === t);
                return b && b.bookingType !== 'system' && !b.email?.includes('system@sperret') && b.firstName !== 'Sperret';
              });
              const availableTimes = times.filter((t: string) => !blockedTimes.includes(t) && !customerBookedTimes.includes(t));

              return (
                <div key={date} className="p-5 bg-zinc-950/60 rounded-2xl border border-zinc-800 hover:border-white/25 transition-all space-y-4">
                  {/* Date Header & Quick Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-3.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <CalendarIcon className="w-4 h-4 text-zinc-300" />
                        <span className="font-semibold text-white text-base capitalize">{formattedDate}</span>
                        <span className="text-xs text-zinc-500 font-mono">({date})</span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">
                        {times.length === 0 ? (
                          <span className="text-red-400 font-medium">Stengt hele dagen</span>
                        ) : (
                          <span>
                            <strong className="text-emerald-400">{availableTimes.length} ledige</strong>
                            {blockedTimes.length > 0 && <span className="text-red-400 font-medium">, {blockedTimes.length} sperret</span>}
                            {customerBookedTimes.length > 0 && <span className="text-blue-400 font-medium">, {customerBookedTimes.length} kundebooket</span>}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {times.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openDuplicateModal(date)}
                          className="text-xs bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 hover:text-white border border-white/[0.14] px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 font-medium shadow-sm cursor-pointer"
                          title="Dupliser disse klokkeslettene til en annen dato eller flere datoer"
                        >
                          <Copy className="w-3.5 h-3.5" /> Dupliser tider
                        </button>
                      )}

                      {times.length > 0 && availableTimes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleBulkSlotBlock(date, availableTimes, true)}
                          className="text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1 font-medium"
                          title="Sperr alle gjenværende ledige tider på denne datoen"
                        >
                          <Lock className="w-3 h-3" /> Sperr alle ledige
                        </button>
                      )}

                      {times.length > 0 && blockedTimes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleBulkSlotBlock(date, blockedTimes, false)}
                          className="text-xs bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1 font-medium"
                          title="Åpne alle sperrede tider på denne datoen"
                        >
                          <Unlock className="w-3 h-3" /> Åpne alle sperrede
                        </button>
                      )}

                      {times.length === 0 && (
                        <button
                          type="button"
                          onClick={() => resetSpecialHoursToDefault(date)}
                          className="text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1 font-medium"
                        >
                          <RotateCcw className="w-3 h-3" /> Gjenopprett åpningstider
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => removeOverrideDate(date)}
                        className="text-xs text-zinc-500 hover:text-red-400 px-2.5 py-1.5 rounded transition-colors ml-auto underline decoration-dotted"
                        title="Fjern unntaksdato helt fra listen"
                      >
                        Slett unntaksdato
                      </button>
                    </div>
                  </div>

                  {/* Visual Slot Grid */}
                  <div className="space-y-3">
                    {times.length === 0 ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between p-3.5 bg-red-950/20 border border-red-900/40 rounded-xl text-xs text-red-300">
                          <span>🔴 Hele denne datoen er satt som stengt for bookinger.</span>
                          <button
                            type="button"
                            onClick={() => resetSpecialHoursToDefault(date)}
                            className="underline text-red-400 hover:text-red-200 font-medium"
                          >
                            Åpne ordinære timer
                          </button>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={closedDayNoteDrafts[date] ?? ""}
                            onChange={(e) =>
                              setClosedDayNoteDrafts((prev) => ({
                                ...prev,
                                [date]: e.target.value,
                              }))
                            }
                            maxLength={240}
                            placeholder="Årsak (valgfritt, f.eks. Julaften)"
                            className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              saveClosedDayNotes([date], closedDayNoteDrafts[date] ?? "")
                            }
                            disabled={
                              savingClosedDayNote === date ||
                              (closedDayNoteDrafts[date] ?? "").trim() ===
                                (closedDayNotes[date] ?? "").trim()
                            }
                            className="inline-flex items-center justify-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded-xl text-xs font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none shrink-0"
                          >
                            {savingClosedDayNote === date && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            <span>Lagre årsak</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2.5 items-center">
                        {times.map((time: string, tIndex: number) => {
                          const customerBooking = dayBookings.find(bk => bk.time === time && bk.bookingType !== 'system' && !bk.email?.includes('system@sperret') && bk.firstName !== 'Sperret');
                          const isBlocked = !customerBooking && dayBookings.some(bk => bk.time === time && (bk.bookingType === 'system' || bk.email?.includes('system@sperret') || bk.firstName === 'Sperret'));
                          const isToggling = togglingSlot === `${date}-${time}`;

                          if (customerBooking) {
                            return (
                              <div
                                key={time}
                                className="flex items-center gap-2 bg-blue-950/30 border border-blue-500/40 text-blue-300 px-3 py-1.5 rounded-xl text-xs font-medium"
                                title={`Booket av ${customerBooking.firstName} ${customerBooking.lastName}`}
                              >
                                <Users className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                <span>{time}</span>
                                <span className="bg-blue-500/20 text-blue-300 text-[10px] px-1.5 py-0.5 rounded">
                                  Booket ({customerBooking.firstName})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeSpecialTimeSlot(date, tIndex)}
                                  className="p-1 text-zinc-500 hover:text-red-400 hover:bg-red-400/10 rounded transition-colors ml-1"
                                  title="Slett klokkeslett fra unntaket"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          }

                          if (isBlocked) {
                            return (
                              <div
                                key={time}
                                className="flex items-center gap-1.5 bg-red-950/30 border border-red-500/40 text-red-300 rounded-xl p-1 pr-1.5 transition-all group"
                              >
                                <button
                                  type="button"
                                  disabled={isToggling}
                                  onClick={() => handleToggleSlotBlock(date, time, true)}
                                  className="flex items-center gap-2 px-2.5 py-1 text-xs font-semibold hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer"
                                  title="Klikk for å gjøre tidspunktet LEDIG igjen"
                                >
                                  {isToggling ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5 text-red-400" />
                                  )}
                                  <span>{time}</span>
                                  <span className="bg-red-500/20 text-red-300 text-[10px] uppercase px-1.5 py-0.5 rounded font-bold">
                                    Sperret
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSlot({ date, timeIndex: tIndex, oldTime: time, newTime: time })}
                                  className="p-1 text-zinc-500 hover:text-white hover:bg-white/10 rounded transition-colors"
                                  title="Endre dette klokkeslettet"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeSpecialTimeSlot(date, tIndex)}
                                  className="p-1 text-zinc-500 hover:text-red-400 hover:bg-red-400/10 rounded transition-colors"
                                  title="Slett klokkeslett helt fra denne datoen"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          }

                          // Available slot
                          return (
                            <div
                              key={time}
                              className="flex items-center gap-1.5 bg-emerald-950/20 border border-emerald-500/30 text-emerald-300 rounded-xl p-1 pr-1.5 transition-all group hover:border-emerald-500/50"
                            >
                              <button
                                type="button"
                                disabled={isToggling}
                                onClick={() => handleToggleSlotBlock(date, time, false)}
                                className="flex items-center gap-2 px-2.5 py-1 text-xs font-semibold hover:bg-emerald-500/20 rounded-lg transition-colors cursor-pointer"
                                title="Klikk for å SPERRE dette tidspunktet"
                              >
                                {isToggling ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                                <span>{time}</span>
                                <span className="bg-emerald-500/20 text-emerald-300 text-[10px] uppercase px-1.5 py-0.5 rounded font-medium">
                                  Ledig
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSlot({ date, timeIndex: tIndex, oldTime: time, newTime: time })}
                                className="p-1 text-zinc-500 hover:text-white hover:bg-white/10 rounded transition-colors"
                                title="Endre dette klokkeslettet"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeSpecialTimeSlot(date, tIndex)}
                                className="p-1 text-zinc-500 hover:text-red-400 hover:bg-red-400/10 rounded transition-colors"
                                title="Slett klokkeslett helt fra denne datoen"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}

                        {/* Add custom time button */}
                        <button
                          type="button"
                          onClick={() => openAddTimeModal(date)}
                          className="flex items-center gap-1.5 text-xs bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 hover:text-white px-3.5 py-1.5 rounded-xl transition-all border border-dashed border-white/25 hover:border-white/40 h-[34px] font-medium shadow-sm cursor-pointer"
                          title="Åpne pop-up for å legge til nye klokkeslett"
                        >
                          <Plus className="w-3.5 h-3.5" /> Legg til tid
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
              </section>
            </div>
          )}
      </div>
    )}
      {activeSettingsTab === "tactical" && (
        <TacticalCatalogManager />
      )}
      {activeSettingsTab === "push" && (
        <AdminPushNotificationManager />
      )}
      {activeSettingsTab === "discounts" && (
        <DiscountCodesManager />
      )}
      {activeSettingsTab === "emails" && (
        <EmailPreviewClient />
      )}

      {/* Modal for adding multiple time slots */}
      {addingTimeToDate && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-md p-4 sm:p-6 shadow-2xl space-y-5 my-4 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between border-b border-zinc-800/80 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/[0.14] flex items-center justify-center text-zinc-200">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">Legg til klokkeslett</h3>
                  <p className="text-xs text-zinc-400 capitalize">
                    {format(new Date(addingTimeToDate + "T12:00:00"), "EEEE d. MMMM yyyy", { locale: nb })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddingTimeToDate(null)}
                className="text-zinc-500 hover:text-white p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                title="Lukk"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Existing slots preview */}
            {settings.specialHours?.[addingTimeToDate] && settings.specialHours[addingTimeToDate].length > 0 && (
              <div className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800/80 text-xs">
                <span className="text-zinc-400 block mb-1.5 font-medium">Allerede oppsatte tider for denne datoen:</span>
                <div className="flex flex-wrap gap-1.5">
                  {settings.specialHours[addingTimeToDate].map((t: string) => (
                    <span key={t} className="px-2 py-0.5 bg-zinc-800 text-zinc-300 rounded font-mono text-[11px]">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Fyll inn opptil 5 nye klokkeslett:</span>
                <button
                  type="button"
                  onClick={handleFill90MinIntervals}
                  className="text-xs text-zinc-200 hover:text-white font-medium transition-colors cursor-pointer"
                  title="Auto-fyll 90 minutters intervaller fra første felt (eller 10:30)"
                >
                  ⚡ Fyll 90 min intervaller
                </button>
              </div>

              {/* 5+ Input fields */}
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                {newTimeSlots.map((time, idx) => (
                  <div key={idx} className="flex items-center gap-2 min-w-0">
                    <span className="text-xs text-zinc-500 font-mono w-14 shrink-0">Felt {idx + 1}:</span>
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="time"
                        value={time}
                        onChange={(e) => {
                          const updated = [...newTimeSlots];
                          updated[idx] = e.target.value;
                          setNewTimeSlots(updated);
                        }}
                        className="w-full min-w-0 max-w-full bg-zinc-900 border border-zinc-700/80 rounded-xl px-3 py-2 text-white text-base sm:text-sm focus:outline-none focus:border-white/35 transition-colors"
                      />
                    </div>
                    {time && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = [...newTimeSlots];
                          updated[idx] = "";
                          setNewTimeSlots(updated);
                        }}
                        className="p-1.5 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 rounded-lg transition-colors"
                        title="Tøm dette feltet"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={handleAddField}
                  className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Legg til ett felt til
                </button>
                {newTimeSlots.some((t) => t.trim().length > 0) && (
                  <button
                    type="button"
                    onClick={() => setNewTimeSlots(["", "", "", "", ""])}
                    className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                  >
                    Tøm alle felter
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => setAddingTimeToDate(null)}
                disabled={saving}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-semibold border border-zinc-700 transition-colors"
              >
                Avbryt
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveNewTimes}
                className="px-5 py-2 bg-white hover:bg-zinc-200 disabled:opacity-50 text-black rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-sm"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Lagrer...
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    Legg til klokkeslett
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal for editing a single slot */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-sm p-4 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between border-b border-zinc-800/80 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.14] flex items-center justify-center text-zinc-200">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">Endre klokkeslett</h3>
                  <p className="text-xs text-zinc-400 capitalize">
                    {format(new Date(editingSlot.date + "T12:00:00"), "EEEE d. MMMM yyyy", { locale: nb })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="text-zinc-500 hover:text-white p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                title="Lukk"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-zinc-300 font-medium block">
                Nytt tidspunkt (erstatter <span className="font-mono text-white">{editingSlot.oldTime}</span>):
              </label>
              <input
                type="time"
                value={editingSlot.newTime}
                onChange={(e) => setEditingSlot({ ...editingSlot, newTime: e.target.value })}
                className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2.5 text-white text-base focus:outline-none focus:border-white/35"
                autoFocus
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                disabled={saving}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-semibold border border-zinc-700 transition-colors"
              >
                Avbryt
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveEditSlot}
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
                    Lagre endring
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal for duplicating times to other date(s) */}
      {duplicateSourceDate && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-lg p-4 sm:p-6 shadow-2xl space-y-5 my-4 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-zinc-800/80 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/[0.14] flex items-center justify-center text-zinc-200">
                  <Copy className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">Dupliser klokkeslett</h3>
                  <p className="text-xs text-zinc-400 capitalize">
                    Fra {format(new Date(duplicateSourceDate + "T12:00:00"), "EEEE d. MMMM yyyy", { locale: nb })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDuplicateSourceDate(null)}
                className="text-zinc-500 hover:text-white p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                title="Lukk"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Source times preview */}
            <div className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800/80 text-xs">
              <span className="text-zinc-400 block mb-1.5 font-medium">
                Klokkeslett som kopieres ({settings.specialHours?.[duplicateSourceDate]?.length || 0} tider):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(settings.specialHours?.[duplicateSourceDate] || []).map((t: string) => (
                  <span key={t} className="px-2 py-0.5 bg-zinc-800 text-zinc-200 border border-white/[0.14] rounded font-mono text-[11px]">
                    {t}
                  </span>
                ))}
              </div>
            </div>

            {/* Mode selection: specific vs range */}
            <div className="flex items-center gap-2 p-1 bg-zinc-900 rounded-xl border border-zinc-800 text-xs">
              <button
                type="button"
                onClick={() => setDuplicateMode("specific")}
                className={`flex-1 py-1.5 rounded-lg font-medium transition-all ${
                  duplicateMode === "specific"
                    ? "bg-white text-black shadow"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Velg spesifikke datoer
              </button>
              <button
                type="button"
                onClick={() => setDuplicateMode("range")}
                className={`flex-1 py-1.5 rounded-lg font-medium transition-all ${
                  duplicateMode === "range"
                    ? "bg-white text-black shadow"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Datointervall (fra - til)
              </button>
            </div>

            {duplicateMode === "specific" ? (
              <div className="space-y-3">
                <label className="text-xs text-zinc-300 font-medium block">
                  Velg måldato(er) som skal få disse tidene:
                </label>
                <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                  <input
                    type="date"
                    value={targetDateInput}
                    onChange={(e) => setTargetDateInput(e.target.value)}
                    className="flex-1 min-w-0 max-w-full min-h-[42px] bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-white text-base sm:text-sm focus:outline-none focus:border-white/35"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTargetDate()}
                    disabled={!targetDateInput}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Legg til dato
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-zinc-500">Hurtigvalg:</span>
                  <button
                    type="button"
                    onClick={handleAddNextDayPreset}
                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white rounded-lg transition-colors cursor-pointer"
                  >
                    + Neste dag
                  </button>
                  <button
                    type="button"
                    onClick={handleAddNextWeekSameDayPreset}
                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white rounded-lg transition-colors cursor-pointer"
                  >
                    + Samme ukedag neste uke
                  </button>
                </div>

                {/* Target dates list */}
                {targetDates.length > 0 ? (
                  <div className="space-y-1.5 pt-2">
                    <span className="text-xs text-zinc-400 font-medium block">
                      Valgte måldatoer ({targetDates.length}):
                    </span>
                    <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-1">
                      {targetDates.map(d => (
                        <span
                          key={d}
                          className="inline-flex items-center gap-1.5 bg-zinc-900 border border-zinc-700 text-white text-xs px-2.5 py-1 rounded-lg"
                        >
                          <span className="capitalize">{format(new Date(d + "T12:00:00"), "EEE d. MMM", { locale: nb })}</span>
                          <span className="text-zinc-500 font-mono text-[10px]">({d})</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveTargetDate(d)}
                            className="text-zinc-500 hover:text-red-400 p-0.5 rounded transition-colors ml-1"
                            title="Fjern dato"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 italic">
                    Ingen måldatoer lagt til ennå. Velg en dato ovenfor og klikk «Legg til dato».
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <label className="text-xs text-zinc-300 font-medium block">
                  Velg datointervall:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="min-w-0">
                    <span className="text-[11px] text-zinc-500 block mb-1">Fra og med:</span>
                    <input
                      type="date"
                      value={targetRangeStart}
                      onChange={(e) => setTargetRangeStart(e.target.value)}
                      className="w-full min-w-0 max-w-full min-h-[42px] bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-white text-base sm:text-sm focus:outline-none focus:border-white/35"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-zinc-500 block mb-1">Til og med:</span>
                    <input
                      type="date"
                      value={targetRangeEnd}
                      onChange={(e) => setTargetRangeEnd(e.target.value)}
                      className="w-full min-w-0 max-w-full min-h-[42px] bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-white text-base sm:text-sm focus:outline-none focus:border-white/35"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Overwrite vs merge strategy */}
            <div className="p-3 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-2 text-xs">
              <span className="text-zinc-400 block font-medium">Håndtering av eksisterende tider på måldato:</span>
              <div className="flex flex-col sm:flex-row gap-3">
                <label className="flex items-center gap-2 cursor-pointer text-zinc-200">
                  <input
                    type="radio"
                    name="mergeStrategy"
                    value="overwrite"
                    checked={duplicateMergeStrategy === "overwrite"}
                    onChange={() => setDuplicateMergeStrategy("overwrite")}
                    className="accent-white text-white focus:ring-white/30 bg-zinc-900 border-zinc-700"
                  />
                  <span>Overskriv (erstatt tider)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-zinc-200">
                  <input
                    type="radio"
                    name="mergeStrategy"
                    value="merge"
                    checked={duplicateMergeStrategy === "merge"}
                    onChange={() => setDuplicateMergeStrategy("merge")}
                    className="accent-white text-white focus:ring-white/30 bg-zinc-900 border-zinc-700"
                  />
                  <span>Slå sammen med eksisterende</span>
                </label>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => setDuplicateSourceDate(null)}
                disabled={saving}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl text-xs font-semibold border border-zinc-700 transition-colors"
              >
                Avbryt
              </button>
              <button
                type="button"
                disabled={saving || (duplicateMode === "specific" && targetDates.length === 0 && !targetDateInput) || (duplicateMode === "range" && (!targetRangeStart || !targetRangeEnd))}
                onClick={handleExecuteDuplicate}
                className="px-5 py-2 bg-white hover:bg-zinc-200 disabled:opacity-50 text-black rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-sm"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Dupliserer...
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Dupliser klokkeslett
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
