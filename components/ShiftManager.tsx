"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Loader2,
  Calendar as CalendarIcon,
  Clock,
  Plus,
  Trash2,
  FileText,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  AlertCircle,
  X,
  ReceiptText,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import {
  calculateEntryPay,
  calculateShiftHours,
  formatHours,
  formatNok,
  formatRateNok,
  formatShortDateNo,
  getIsoWeekAndYear,
  getIsoWeekDateRange,
  getMonthInfo,
  isValidIsoDate,
  isValidTimeString,
  summarizePayrollByEmployee,
  type PayrollTimeEntryLike,
} from "@/lib/payroll";

type PeriodMode = "month" | "week" | "custom" | "all";
type InvoiceFilter = "all" | "unpaid" | "invoiced";
type OpenPanel = "none" | "log" | "invoice";

interface ShiftEmployee {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  hourlyRate?: number | null;
  eveningSupplement?: number | null;
}

interface ShiftItem {
  id: string;
  employeeId: string;
  date: string;
  startTime: string;
  endTime: string;
  employee?: ShiftEmployee;
}

interface TimeEntryItem extends PayrollTimeEntryLike {
  employee?: ShiftEmployee | null;
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getFirstOfMonthIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

function shiftIsoWeek(isoYear: number, week: number, deltaWeeks: number) {
  const range = getIsoWeekDateRange(isoYear, week);
  const [y, m, d] = range.start.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaWeeks * 7));
  return getIsoWeekAndYear(dt.toISOString().slice(0, 10));
}

export default function ShiftManager() {
  const [view, setView] = useState<"availability" | "timetracking">("timetracking");
  const [openPanel, setOpenPanel] = useState<OpenPanel>("none");

  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [togglingInvoiceId, setTogglingInvoiceId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [currentUser, setCurrentUser] = useState<ShiftEmployee | null>(null);

  // Form state (Availability & Time logging)
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [timeNote, setTimeNote] = useState("");

  // Filters (Time tracking dashboard)
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [monthOffset, setMonthOffset] = useState(0);
  const [weekOffset, setWeekOffset] = useState(0);
  const [customFrom, setCustomFrom] = useState<string>(() => getFirstOfMonthIsoLocal());
  const [customTo, setCustomTo] = useState<string>(() => getTodayIsoLocal());
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>("all");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("all");

  // Bulk invoice panel state
  const [invoiceScope, setInvoiceScope] = useState<"through" | "period">("through");
  const [invoiceThroughDate, setInvoiceThroughDate] = useState<string>(() => getTodayIsoLocal());
  const [invoiceEmployeeId, setInvoiceEmployeeId] = useState<string>("");

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const isAdmin = currentUser?.role === "admin";
  const todayIso = useMemo(() => getTodayIsoLocal(), []);

  async function fetchData(options?: { silent?: boolean }) {
    if (!options?.silent) setLoading(true);
    try {
      const [meRes, shiftsRes, timeRes] = await Promise.all([
        fetch("/api/admin/me"),
        fetch("/api/admin/shifts"),
        fetch("/api/admin/time-entries"),
      ]);

      if (meRes.ok) {
        const data = await meRes.json();
        setCurrentUser(data.user);
      }

      if (shiftsRes.ok) {
        const data = await shiftsRes.json();
        setShifts(Array.isArray(data) ? data : []);
      }

      if (timeRes.ok) {
        const data = await timeRes.json();
        setTimeEntries(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error(e);
    }
    if (!options?.silent) setLoading(false);
  }

  useEffect(() => {
    fetchData();
  }, []);

  // Compute current active period bounds and label
  const activePeriod = useMemo(() => {
    const now = new Date();
    if (periodMode === "month") {
      const info = getMonthInfo(now.getFullYear(), now.getMonth() + monthOffset);
      return {
        mode: "month" as const,
        start: info.start,
        end: info.end,
        label: info.label,
        subLabel: `${formatShortDateNo(info.start)} – ${formatShortDateNo(info.end)}`,
      };
    }
    if (periodMode === "week") {
      const currentIso = getIsoWeekAndYear(todayIso);
      const target = shiftIsoWeek(currentIso.year, currentIso.week, weekOffset);
      const range = getIsoWeekDateRange(target.year, target.week);
      return {
        mode: "week" as const,
        start: range.start,
        end: range.end,
        label: `Uke ${target.week} · ${target.year}`,
        subLabel: range.label,
      };
    }
    if (periodMode === "custom") {
      const start = isValidIsoDate(customFrom) ? customFrom : null;
      const end = isValidIsoDate(customTo) ? customTo : null;
      const label =
        start && end
          ? `${formatShortDateNo(start)} – ${formatShortDateNo(end)}`
          : start
          ? `Fra ${formatShortDateNo(start)}`
          : end
          ? `T.o.m. ${formatShortDateNo(end)}`
          : "Egendefinert periode";
      return {
        mode: "custom" as const,
        start,
        end,
        label,
        subLabel: "Egendefinert periode",
      };
    }
    return {
      mode: "all" as const,
      start: null,
      end: null,
      label: "Alle perioder",
      subLabel: "Alle registrerte timer",
    };
  }, [periodMode, monthOffset, weekOffset, customFrom, customTo, todayIso]);

  // Unique employees found in time entries (for admin filter & bulk invoice picker)
  const employeeOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const entry of timeEntries) {
      if (!map.has(entry.employeeId)) {
        map.set(entry.employeeId, {
          id: entry.employeeId,
          name: entry.employee?.name || "Ukjent ansatt",
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "nb"));
  }, [timeEntries]);

  // Default bulk-invoice employee target
  const effectiveInvoiceEmployeeId = useMemo(() => {
    if (!isAdmin) return currentUser?.id || "";
    if (invoiceEmployeeId && employeeOptions.some((e) => e.id === invoiceEmployeeId)) {
      return invoiceEmployeeId;
    }
    if (selectedEmployeeId !== "all" && employeeOptions.some((e) => e.id === selectedEmployeeId)) {
      return selectedEmployeeId;
    }
    if (employeeOptions.length === 1) {
      return employeeOptions[0].id;
    }
    return currentUser?.id && employeeOptions.some((e) => e.id === currentUser.id)
      ? currentUser.id
      : employeeOptions[0]?.id || "";
  }, [isAdmin, currentUser?.id, invoiceEmployeeId, selectedEmployeeId, employeeOptions]);

  // Entries filtered by period + employee (used for payroll breakdown so invoiced/unpaid stay accurate)
  const periodAndEmployeeEntries = useMemo(() => {
    return timeEntries.filter((entry) => {
      const d = entry.date.slice(0, 10);
      if (activePeriod.start && d < activePeriod.start) return false;
      if (activePeriod.end && d > activePeriod.end) return false;
      if (isAdmin && selectedEmployeeId !== "all" && entry.employeeId !== selectedEmployeeId) {
        return false;
      }
      if (!isAdmin && currentUser?.id && entry.employeeId !== currentUser.id) {
        return false;
      }
      return true;
    });
  }, [timeEntries, activePeriod, isAdmin, selectedEmployeeId, currentUser?.id]);

  // Entries also filtered by invoice status (used for visible shift list)
  const filteredEntries = useMemo(() => {
    if (invoiceFilter === "all") return periodAndEmployeeEntries;
    if (invoiceFilter === "invoiced") {
      return periodAndEmployeeEntries.filter((e) => Boolean(e.invoicedAt));
    }
    return periodAndEmployeeEntries.filter((e) => !e.invoicedAt);
  }, [periodAndEmployeeEntries, invoiceFilter]);

  const payrollSummary = useMemo(
    () => summarizePayrollByEmployee(periodAndEmployeeEntries),
    [periodAndEmployeeEntries]
  );

  // Unpaid (uninvoiced) shifts strictly before the active period start date
  const priorUnpaid = useMemo(() => {
    if (!activePeriod.start) {
      return {
        count: 0,
        hours: 0,
        pay: 0,
        hasAnyPayRate: false,
        combinedShiftCount: 0,
        combinedHours: 0,
        combinedPay: 0,
        hasCombinedPayRate: false,
      };
    }

    const priorEntries = timeEntries.filter((entry) => {
      if (entry.invoicedAt) return false;
      const d = entry.date.slice(0, 10);
      if (d >= activePeriod.start!) return false;
      if (isAdmin && selectedEmployeeId !== "all" && entry.employeeId !== selectedEmployeeId) {
        return false;
      }
      if (!isAdmin && currentUser?.id && entry.employeeId !== currentUser.id) {
        return false;
      }
      return true;
    });

    const priorTotals = summarizePayrollByEmployee(priorEntries).totals;
    const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

    return {
      count: priorTotals.unpaidShiftCount,
      hours: priorTotals.unpaidHours,
      pay: priorTotals.unpaidPay,
      hasAnyPayRate: priorTotals.hasAnyPayRate,
      combinedShiftCount: priorTotals.unpaidShiftCount + payrollSummary.totals.unpaidShiftCount,
      combinedHours: round2(priorTotals.unpaidHours + payrollSummary.totals.unpaidHours),
      combinedPay: round2(priorTotals.unpaidPay + payrollSummary.totals.unpaidPay),
      hasCombinedPayRate: priorTotals.hasAnyPayRate || payrollSummary.totals.hasAnyPayRate,
    };
  }, [
    timeEntries,
    activePeriod.start,
    isAdmin,
    selectedEmployeeId,
    currentUser?.id,
    payrollSummary.totals.unpaidShiftCount,
    payrollSummary.totals.unpaidHours,
    payrollSummary.totals.unpaidPay,
    payrollSummary.totals.hasAnyPayRate,
  ]);

  // Live preview inside "+ Før timer" form
  const logPreview = useMemo(() => {
    if (!isValidIsoDate(date) || !isValidTimeString(startTime) || !isValidTimeString(endTime)) {
      return null;
    }
    const hrs = calculateShiftHours(startTime, endTime, date);
    const pay = calculateEntryPay(
      hrs.totalHours,
      hrs.eveningHours,
      currentUser?.hourlyRate,
      currentUser?.eveningSupplement
    );
    return { ...hrs, ...pay };
  }, [date, startTime, endTime, currentUser?.hourlyRate, currentUser?.eveningSupplement]);

  // Live preview inside "Fakturer periode" panel
  const bulkPreview = useMemo(() => {
    if (!effectiveInvoiceEmployeeId) {
      return { matchingEntries: [] as TimeEntryItem[], unpaidCount: 0, invoicedCount: 0, unpaidHours: 0, unpaidPay: 0, hasRate: false };
    }
    const matching = timeEntries.filter((entry) => {
      if (entry.employeeId !== effectiveInvoiceEmployeeId) return false;
      const d = entry.date.slice(0, 10);
      if (invoiceScope === "through") {
        if (!isValidIsoDate(invoiceThroughDate)) return false;
        return d <= invoiceThroughDate;
      }
      if (activePeriod.start && d < activePeriod.start) return false;
      if (activePeriod.end && d > activePeriod.end) return false;
      return true;
    });

    const unpaid = matching.filter((e) => !e.invoicedAt);
    const invoiced = matching.filter((e) => Boolean(e.invoicedAt));
    const unpaidSummary = summarizePayrollByEmployee(unpaid).totals;

    return {
      matchingEntries: matching,
      unpaidCount: unpaid.length,
      invoicedCount: invoiced.length,
      unpaidHours: unpaidSummary.hours,
      unpaidPay: unpaidSummary.totalPay,
      hasRate: unpaidSummary.hasAnyPayRate,
    };
  }, [
    timeEntries,
    effectiveInvoiceEmployeeId,
    invoiceScope,
    invoiceThroughDate,
    activePeriod,
  ]);

  // --- Handlers ---
  const handleRegisterAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: currentUser.id, date, startTime, endTime }),
      });
      if (res.ok) {
        setDate("");
        setStartTime("");
        setEndTime("");
        toast.success("Tilgjengelighet registrert");
        await fetchData({ silent: true });
      } else {
        const err = await res.json();
        toast.error(err.error || "Kunne ikke registrere tilgjengelighet");
      }
    } catch {
      toast.error("Feil ved lagring av tilgjengelighet");
    }
    setSubmitting(false);
  };

  const handleDeleteAvailability = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/shifts/${id}`, { method: "DELETE" });
      if (res.ok) {
        setConfirmDeleteId(null);
        toast.success("Tilgjengelighet slettet");
        await fetchData({ silent: true });
      } else {
        toast.error("Kunne ikke slette tilgjengelighet");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved sletting");
    }
  };

  const handleLogTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/time-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, startTime, endTime, note: timeNote }),
      });
      if (res.ok) {
        const created = await res.json();
        setDate("");
        setStartTime("");
        setEndTime("");
        setTimeNote("");
        setOpenPanel("none");
        toast.success(
          `Timer lagret (${formatHours(created.hours)})`
        );
        await fetchData({ silent: true });
      } else {
        const err = await res.json();
        toast.error(err.error || "Kunne ikke lagre timer");
      }
    } catch {
      toast.error("Feil ved registrering av timer");
    }
    setSubmitting(false);
  };

  const handleDeleteTimeEntry = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/time-entries/${id}`, { method: "DELETE" });
      if (res.ok) {
        setConfirmDeleteId(null);
        toast.success("Timeføring slettet");
        setTimeEntries((prev) => prev.filter((e) => e.id !== id));
      } else {
        toast.error("Kunne ikke slette timeføring");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved sletting");
    }
  };

  const handleToggleInvoiced = async (entry: TimeEntryItem) => {
    const nextInvoiced = !entry.invoicedAt;
    setTogglingInvoiceId(entry.id);
    try {
      const res = await fetch(`/api/admin/time-entries/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiced: nextInvoiced }),
      });
      const data = await res.json();
      if (res.ok && data.entry) {
        setTimeEntries((prev) =>
          prev.map((item) => (item.id === entry.id ? data.entry : item))
        );
        toast.success(
          nextInvoiced
            ? `Skift ${formatShortDateNo(entry.date)} markert som fakturert.`
            : `Skift ${formatShortDateNo(entry.date)} satt tilbake til utestående.`
        );
      } else {
        toast.error(data.error || "Kunne ikke oppdatere faktureringsstatus.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved oppdatering av faktureringsstatus.");
    } finally {
      setTogglingInvoiceId(null);
    }
  };

  const handleBulkInvoice = async (markAsInvoiced: boolean) => {
    if (!effectiveInvoiceEmployeeId) {
      toast.error("Velg en ansatt først.");
      return;
    }
    if (invoiceScope === "through" && !isValidIsoDate(invoiceThroughDate)) {
      toast.error("Velg en gyldig dato.");
      return;
    }

    setBulkBusy(true);
    try {
      const payload =
        invoiceScope === "through"
          ? {
              invoiced: markAsInvoiced,
              employeeId: effectiveInvoiceEmployeeId,
              throughDate: invoiceThroughDate,
            }
          : {
              invoiced: markAsInvoiced,
              employeeId: effectiveInvoiceEmployeeId,
              entryIds: bulkPreview.matchingEntries.map((e) => e.id),
            };

      const res = await fetch("/api/admin/time-entries/bulk-invoice", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(
          markAsInvoiced
            ? `${data.updatedCount} skift markert som fakturert.`
            : `${data.updatedCount} skift satt tilbake til utestående.`
        );
        await fetchData({ silent: true });
      } else {
        toast.error(data.error || "Kunne ikke oppdatere faktureringsstatus.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved masseoppdatering.");
    } finally {
      setBulkBusy(false);
    }
  };

  const hasActiveFilters =
    periodMode !== "all" || invoiceFilter !== "all" || selectedEmployeeId !== "all";

  const resetToAllPeriods = () => {
    setPeriodMode("all");
    setInvoiceFilter("all");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-300" />
      </div>
    );
  }

  const singleSelfSummary = !isAdmin ? payrollSummary.employees[0] || null : null;

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          role="group"
          aria-label="Velg visning for vakter og timeføring"
          className="grid grid-cols-2 sm:inline-flex rounded-full bg-[#111114] border border-white/[0.1] p-1 w-full sm:w-auto gap-1"
        >
          <button
            type="button"
            onClick={() => setView("timetracking")}
            className={`apple-press px-4 py-2 sm:py-1.5 rounded-full text-xs sm:text-sm transition-colors cursor-pointer ${
              view === "timetracking"
                ? "bg-white text-black font-semibold shadow-sm"
                : "text-zinc-400 hover:text-white font-medium"
            }`}
          >
            Timeføring
          </button>
          <button
            type="button"
            onClick={() => {
              setView("availability");
              setOpenPanel("none");
            }}
            className={`apple-press px-4 py-2 sm:py-1.5 rounded-full text-xs sm:text-sm transition-colors cursor-pointer ${
              view === "availability"
                ? "bg-white text-black font-semibold shadow-sm"
                : "text-zinc-400 hover:text-white font-medium"
            }`}
          >
            Tilgjengelighet
          </button>
        </div>

        {view === "timetracking" && (
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpenPanel((p) => (p === "invoice" ? "none" : "invoice"))}
              aria-expanded={openPanel === "invoice"}
              className={`apple-press inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs sm:text-sm font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                openPanel === "invoice"
                  ? "bg-white/[0.14] border-white/[0.25] text-white"
                  : "bg-white/[0.06] border-white/[0.1] text-zinc-200 hover:bg-white/[0.1]"
              }`}
            >
              <ReceiptText className="w-4 h-4 shrink-0" />
              <span>Fakturer periode</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenPanel((p) => (p === "log" ? "none" : "log"))}
              aria-expanded={openPanel === "log"}
              className="apple-press inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold bg-white text-black hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              {openPanel === "log" ? (
                <>
                  <X className="w-4 h-4 shrink-0" />
                  <span>Lukk</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Før timer</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* ================= AVAILABILITY VIEW ================= */}
      {view === "availability" && (
        <>
          <div className="apple-surface rounded-2xl p-4 sm:p-6 max-w-full overflow-hidden">
            <h2 className="text-lg font-medium text-white mb-4">Registrer tilgjengelighet</h2>
            <form
              onSubmit={handleRegisterAvailability}
              className="flex flex-col md:flex-row gap-4 md:items-end w-full max-w-full min-w-0"
            >
              <div className="flex-1 w-full min-w-0 space-y-1.5">
                <label className="text-xs sm:text-sm text-zinc-400">Dato</label>
                <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                  <CalendarIcon className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 w-full md:w-auto md:flex md:gap-4 min-w-0">
                <div className="min-w-0 w-full md:w-36 space-y-1.5">
                  <label className="text-xs sm:text-sm text-zinc-400">Fra (tt:mm)</label>
                  <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                    <Clock className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                    <input
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>
                <div className="min-w-0 w-full md:w-36 space-y-1.5">
                  <label className="text-xs sm:text-sm text-zinc-400">Til (tt:mm)</label>
                  <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                    <Clock className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                    <input
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="apple-press w-full md:w-auto h-11 px-6 bg-white text-black text-sm font-semibold rounded-xl hover:bg-zinc-200 transition-colors disabled:opacity-50 flex-shrink-0 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    <Plus className="w-4 h-4" /> Legg til
                  </span>
                )}
              </button>
            </form>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-medium text-zinc-300">Registrert tilgjengelighet</h3>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {shifts.length === 0 ? (
                <div className="apple-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                  Ingen tilgjengelighet registrert.
                </div>
              ) : (
                shifts.map((shift) => {
                  const isMine = currentUser?.id === shift.employeeId;
                  return (
                    <div
                      key={shift.id}
                      className="apple-surface-card rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-mono font-semibold text-white tabular-nums">
                            {formatShortDateNo(shift.date)}
                          </span>
                          <span className="text-zinc-500" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-zinc-200 font-medium tabular-nums">
                            {shift.startTime}–{shift.endTime}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-zinc-300 shrink-0">
                            {shift.employee?.name?.charAt(0).toUpperCase()}
                          </div>
                          <span
                            className={`text-xs truncate ${
                              isMine ? "text-white font-semibold" : "text-zinc-300"
                            }`}
                          >
                            {shift.employee?.name} {isMine && "(Deg)"}
                          </span>
                        </div>
                      </div>

                      {(isMine || isAdmin) && (
                        <div className="shrink-0">
                          {confirmDeleteId === shift.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-white/[0.08] text-zinc-300 cursor-pointer"
                              >
                                Avbryt
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAvailability(shift.id)}
                                className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-red-500/80 text-white font-medium cursor-pointer"
                              >
                                Slett
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(shift.id)}
                              className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-xl transition-colors cursor-pointer"
                              title="Slett"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block apple-surface rounded-2xl overflow-hidden w-full">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-zinc-900/90 shadow-[0_1px_0_0_rgba(255,255,255,0.08)] text-zinc-400">
                    <tr>
                      <th className="px-5 py-3.5 font-medium">Dato</th>
                      <th className="px-5 py-3.5 font-medium">Tidsrom</th>
                      <th className="px-5 py-3.5 font-medium">Ansatt</th>
                      <th className="px-5 py-3.5 font-medium text-right">Handling</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {shifts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-6 py-12 text-center text-zinc-400 font-medium"
                        >
                          Ingen tilgjengelighet registrert.
                        </td>
                      </tr>
                    ) : (
                      shifts.map((shift) => {
                        const isMine = currentUser?.id === shift.employeeId;
                        return (
                          <tr
                            key={shift.id}
                            className="hover:bg-white/[0.025] transition-colors"
                          >
                            <td className="px-5 py-4 text-zinc-300 font-mono text-sm tabular-nums">
                              {formatShortDateNo(shift.date)}
                            </td>
                            <td className="px-5 py-4 text-zinc-200 font-medium tabular-nums">
                              {shift.startTime}–{shift.endTime}
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-400">
                                  {shift.employee?.name?.charAt(0).toUpperCase()}
                                </div>
                                <span
                                  className={
                                    isMine ? "text-white font-semibold" : "text-zinc-300"
                                  }
                                >
                                  {shift.employee?.name} {isMine && "(Deg)"}
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-4 text-right">
                              {(isMine || isAdmin) &&
                                (confirmDeleteId === shift.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="apple-press px-2 py-1 text-xs rounded-md bg-white/[0.08] text-zinc-300 cursor-pointer"
                                    >
                                      Avbryt
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteAvailability(shift.id)}
                                      className="apple-press px-2.5 py-1 text-xs rounded-md bg-red-500/80 text-white font-medium cursor-pointer"
                                    >
                                      Slett
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(shift.id)}
                                    className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                                    title="Slett"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ))}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ================= TIME TRACKING VIEW ================= */}
      {view === "timetracking" && (
        <>
          {/* Collapsible Panel: Log New Shift */}
          {openPanel === "log" && (
            <div className="apple-surface-raised rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-medium text-white">Registrer timer</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Kvelds-/søndagstillegg beregnes automatisk etter kl. 18:00 på man–lør og hele søndagen.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenPanel("none")}
                  className="apple-press p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                  aria-label="Lukk skjema"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleLogTime} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-[1fr_150px_150px] gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <label className="text-xs sm:text-sm text-zinc-400">Dato</label>
                    <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                      <CalendarIcon className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                      <input
                        type="date"
                        required
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <label className="text-xs sm:text-sm text-zinc-400">Fra (tt:mm)</label>
                    <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                      <Clock className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                      <input
                        type="time"
                        required
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <label className="text-xs sm:text-sm text-zinc-400">Til (tt:mm)</label>
                    <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                      <Clock className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                      <input
                        type="time"
                        required
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row gap-4 md:items-end">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <label className="text-xs sm:text-sm text-zinc-400">
                      Kommentar <span className="text-zinc-500">(valgfri)</span>
                    </label>
                    <div className="relative w-full">
                      <FileText className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="F.eks. Skift, låsevakt, rydde etter event…"
                        value={timeNote}
                        onChange={(e) => setTimeNote(e.target.value)}
                        className="w-full box-border block bg-black/50 border border-white/[0.1] rounded-xl pl-10 pr-3 h-11 text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="apple-press w-full md:w-auto h-11 px-6 bg-white text-black text-sm font-semibold rounded-xl hover:bg-zinc-200 transition-colors disabled:opacity-50 flex-shrink-0 cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                    ) : (
                      <span className="flex items-center justify-center gap-2 whitespace-nowrap">
                        <Plus className="w-4 h-4" /> Lagre timer
                      </span>
                    )}
                  </button>
                </div>

                {logPreview && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-black/40 border border-white/[0.08] px-4 py-3 text-xs sm:text-sm tabular-nums">
                    <div>
                      <span className="text-zinc-500">Beregnet tid: </span>
                      <span className="text-white font-semibold">
                        {formatHours(logPreview.totalHours)}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500">Kveld/søn: </span>
                      <span className="text-amber-400 font-medium">
                        {formatHours(logPreview.eveningHours)}
                      </span>
                    </div>
                    {logPreview.hasPayRate && logPreview.totalPay !== null && (
                      <div>
                        <span className="text-zinc-500">Estimert lønn: </span>
                        <span className="text-emerald-400 font-semibold">
                          {formatNok(logPreview.totalPay)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </form>
            </div>
          )}

          {/* Collapsible Panel: Bulk Invoice Marking */}
          {openPanel === "invoice" && (
            <div className="apple-surface-raised rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-medium text-white">
                    Faktureringsmarkering
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Huk av alle skift t.o.m. en gitt dato eller for hele den valgte perioden. Utestående lønn beregnes automatisk av skift som ikke er merket som fakturert.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenPanel("none")}
                  className="apple-press p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                  aria-label="Lukk faktureringspanel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                {isAdmin && (
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs sm:text-sm text-zinc-400">Ansatt</label>
                    <select
                      value={effectiveInvoiceEmployeeId}
                      onChange={(e) => setInvoiceEmployeeId(e.target.value)}
                      className="w-full h-11 pl-3 pr-8 bg-black/50 border border-white/[0.1] rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-white/35 transition-colors"
                    >
                      {employeeOptions.length === 0 && (
                        <option value="">Ingen registrerte ansatte</option>
                      )}
                      {employeeOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1.5 min-w-0">
                  <label className="text-xs sm:text-sm text-zinc-400">Omfang</label>
                  <div className="grid grid-cols-2 rounded-xl bg-black/50 border border-white/[0.1] p-1 h-11 gap-1">
                    <button
                      type="button"
                      onClick={() => setInvoiceScope("through")}
                      className={`apple-press rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        invoiceScope === "through"
                          ? "bg-white text-black font-semibold"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      T.o.m. dato
                    </button>
                    <button
                      type="button"
                      onClick={() => setInvoiceScope("period")}
                      className={`apple-press rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        invoiceScope === "period"
                          ? "bg-white text-black font-semibold"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Valgt periode
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  {invoiceScope === "through" ? (
                    <>
                      <label className="text-xs sm:text-sm text-zinc-400">
                        Fakturert t.o.m. dato
                      </label>
                      <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
                        <CalendarIcon className="w-4 h-4 text-zinc-500 shrink-0 pointer-events-none" />
                        <input
                          type="date"
                          value={invoiceThroughDate}
                          onChange={(e) => setInvoiceThroughDate(e.target.value)}
                          className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-sm text-white focus:outline-none"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <label className="text-xs sm:text-sm text-zinc-400">Aktiv periode</label>
                      <div className="h-11 px-3.5 rounded-xl bg-black/30 border border-white/[0.08] flex items-center text-sm text-zinc-200 truncate">
                        {activePeriod.label}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl bg-black/40 border border-white/[0.08] px-4 py-3">
                <div className="text-xs sm:text-sm text-zinc-300 tabular-nums space-y-0.5">
                  <div>
                    <span className="font-semibold text-white">
                      {bulkPreview.unpaidCount} utestående
                    </span>{" "}
                    av {bulkPreview.matchingEntries.length} skift i utvalget
                    {bulkPreview.unpaidCount > 0 && (
                      <span className="text-zinc-400">
                        {" "}
                        ({formatHours(bulkPreview.unpaidHours)}
                        {bulkPreview.hasRate ? ` · ${formatNok(bulkPreview.unpaidPay)}` : ""})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {bulkPreview.invoicedCount} allerede markert som fakturert
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {bulkPreview.invoicedCount > 0 && (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkInvoice(false)}
                      className="apple-press inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-medium text-zinc-200 disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Sett som utestående ({bulkPreview.invoicedCount})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={bulkBusy || bulkPreview.unpaidCount === 0}
                    onClick={() => handleBulkInvoice(true)}
                    className="apple-press inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-500 text-black text-xs font-semibold hover:bg-emerald-400 transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    {bulkBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Marker {bulkPreview.unpaidCount} som fakturert
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Unified Filter Bar */}
          <div className="apple-surface rounded-2xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              {/* Period Mode Selector */}
              <div
                role="group"
                aria-label="Velg periodefilter"
                className="grid grid-cols-4 sm:inline-flex rounded-xl bg-black/50 border border-white/[0.08] p-1 gap-1 w-full lg:w-auto"
              >
                {(
                  [
                    { id: "month", label: "Måned" },
                    { id: "week", label: "Uke" },
                    { id: "custom", label: "Periode" },
                    { id: "all", label: "Alle" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={periodMode === item.id}
                    onClick={() => setPeriodMode(item.id)}
                    className={`apple-press px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      periodMode === item.id
                        ? "bg-white text-black font-semibold"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Right Filters: Invoice status + Admin Employee Filter */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div
                  role="group"
                  aria-label="Filtrer på fakturastatus"
                  className="grid grid-cols-3 sm:inline-flex rounded-xl bg-black/50 border border-white/[0.08] p-1 gap-1 w-full sm:w-auto"
                >
                  {(
                    [
                      { id: "all", label: "Alle" },
                      { id: "unpaid", label: "Utestående" },
                      { id: "invoiced", label: "Fakturert" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={invoiceFilter === item.id}
                      onClick={() => setInvoiceFilter(item.id)}
                      className={`apple-press px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        invoiceFilter === item.id
                          ? "bg-white/[0.14] text-white font-semibold"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {isAdmin && employeeOptions.length > 0 && (
                  <select
                    aria-label="Filtrer på ansatt"
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                    className="h-9 sm:h-[34px] pl-3 pr-8 rounded-xl bg-black/50 border border-white/[0.1] text-base sm:text-xs text-zinc-100 focus:outline-none focus:border-white/35 transition-colors sm:min-w-[165px]"
                  >
                    <option value="all">Alle ansatte</option>
                    {employeeOptions.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Active Period Navigation Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
              {(periodMode === "month" || periodMode === "week") && (
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    aria-label={periodMode === "month" ? "Forrige måned" : "Forrige uke"}
                    onClick={() =>
                      periodMode === "month"
                        ? setMonthOffset((p) => p - 1)
                        : setWeekOffset((p) => p - 1)
                    }
                    className="apple-press p-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-[140px] sm:min-w-[170px] text-center px-1">
                    <div className="text-sm font-semibold text-white tabular-nums">
                      {activePeriod.label}
                    </div>
                    <div className="text-[11px] text-zinc-500 tabular-nums">
                      {activePeriod.subLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={periodMode === "month" ? "Neste måned" : "Neste uke"}
                    onClick={() =>
                      periodMode === "month"
                        ? setMonthOffset((p) => p + 1)
                        : setWeekOffset((p) => p + 1)
                    }
                    className="apple-press p-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  {((periodMode === "month" && monthOffset !== 0) ||
                    (periodMode === "week" && weekOffset !== 0)) && (
                    <button
                      type="button"
                      onClick={() =>
                        periodMode === "month" ? setMonthOffset(0) : setWeekOffset(0)
                      }
                      className="apple-press ml-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] cursor-pointer"
                    >
                      I dag
                    </button>
                  )}
                </div>
              )}

              {periodMode === "custom" && (
                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 w-full sm:w-auto">
                  <div className="flex items-center gap-2 min-w-0 h-10 bg-black/50 border border-white/[0.1] rounded-xl px-3">
                    <span className="text-[11px] text-zinc-500 shrink-0">Fra</span>
                    <input
                      type="date"
                      value={customFrom}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-xs text-white focus:outline-none tabular-nums"
                    />
                  </div>
                  <div className="flex items-center gap-2 min-w-0 h-10 bg-black/50 border border-white/[0.1] rounded-xl px-3">
                    <span className="text-[11px] text-zinc-500 shrink-0">Til</span>
                    <input
                      type="date"
                      value={customTo}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className="flex-1 min-w-0 w-full bg-transparent text-base sm:text-xs text-white focus:outline-none tabular-nums"
                    />
                  </div>
                </div>
              )}

              {periodMode === "all" && (
                <div className="text-sm text-zinc-300">
                  Viser alle registrerte timer på tvers av perioder
                </div>
              )}

              <div className="text-xs text-zinc-500 tabular-nums ml-auto">
                {periodAndEmployeeEntries.length}{" "}
                {periodAndEmployeeEntries.length === 1 ? "skift" : "skift"} i perioden
              </div>
            </div>
          </div>

          {/* 4 Balanced KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
            <div className="apple-surface rounded-2xl p-4 sm:p-5 min-w-0">
              <div className="text-xs font-medium text-zinc-400">Totale timer</div>
              <div className="apple-display text-xl sm:text-3xl font-semibold text-white tabular-nums mt-2">
                {formatHours(payrollSummary.totals.hours)}
              </div>
              <div className="text-xs text-zinc-500 mt-1.5 tabular-nums">
                {payrollSummary.totals.shiftCount}{" "}
                {payrollSummary.totals.shiftCount === 1 ? "skift" : "skift"}
              </div>
            </div>

            <div className="apple-surface rounded-2xl p-4 sm:p-5 min-w-0">
              <div className="text-xs font-medium text-zinc-400">Kvelds-/søndagstimer</div>
              <div className="apple-display text-xl sm:text-3xl font-semibold text-white tabular-nums mt-2">
                {formatHours(payrollSummary.totals.eveningHours)}
              </div>
              <div className="text-xs text-zinc-500 mt-1.5">
                Etter kl. 18 og søndager
              </div>
            </div>

            <div className="apple-surface rounded-2xl p-4 sm:p-5 min-w-0">
              <div className="text-xs font-medium text-zinc-400">Opptjent totalt</div>
              <div className="apple-display text-xl sm:text-3xl font-semibold text-white tabular-nums mt-2">
                {payrollSummary.totals.hasAnyPayRate
                  ? formatNok(payrollSummary.totals.totalPay)
                  : payrollSummary.totals.shiftCount > 0
                  ? "Ikke satt"
                  : formatNok(0)}
              </div>
              <div className="text-[11px] sm:text-xs text-zinc-500 mt-1.5 tabular-nums leading-snug">
                {payrollSummary.totals.hasAnyPayRate
                  ? `${formatNok(payrollSummary.totals.basePay).replace(" kr", "")} + ${formatNok(
                      payrollSummary.totals.supplementPay
                    )}`
                  : "Sett sats under Ansatte"}
              </div>
            </div>

            <div
              className={`rounded-2xl p-4 sm:p-5 min-w-0 border ${
                payrollSummary.totals.unpaidPay > 0
                  ? "bg-emerald-500/[0.07] border-emerald-500/25"
                  : "apple-surface border-white/[0.07]"
              }`}
            >
              <div className="text-xs font-medium text-zinc-300 flex items-center justify-between gap-2">
                <span className="truncate">Utestående lønn</span>
                {payrollSummary.totals.unpaidShiftCount > 0 && (
                  <span className="text-[11px] font-semibold text-emerald-400 tabular-nums shrink-0 whitespace-nowrap">
                    {payrollSummary.totals.unpaidShiftCount} skift
                  </span>
                )}
              </div>
              <div
                className={`apple-display text-xl sm:text-3xl font-semibold tabular-nums mt-2 ${
                  payrollSummary.totals.unpaidPay > 0 ? "text-emerald-300" : "text-white"
                }`}
              >
                {payrollSummary.totals.hasAnyPayRate
                  ? formatNok(payrollSummary.totals.unpaidPay)
                  : payrollSummary.totals.unpaidShiftCount > 0
                  ? formatHours(payrollSummary.totals.unpaidHours)
                  : formatNok(0)}
              </div>
              <div className="text-[11px] sm:text-xs text-zinc-400 mt-1.5 tabular-nums leading-snug">
                {payrollSummary.totals.invoicedShiftCount > 0
                  ? `Fakturert: ${
                      payrollSummary.totals.hasAnyPayRate
                        ? formatNok(payrollSummary.totals.invoicedPay)
                        : formatHours(payrollSummary.totals.invoicedHours)
                    }`
                  : payrollSummary.totals.shiftCount > 0
                  ? "Ingen fakturerte ennå"
                  : "Alt er à jour"}
              </div>
            </div>
          </div>

          {/* Conditional Horizontal Carry-Over Row: Prior Unpaid Shifts */}
          {priorUnpaid.count > 0 && activePeriod.start && (
            <div className="rounded-2xl bg-amber-500/[0.06] border border-amber-500/20 p-4 sm:px-5 sm:py-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <div className="min-w-0 text-xs sm:text-sm">
                    <span className="font-semibold text-amber-200">
                      Utestående fra tidligere periode
                    </span>
                    <span className="text-amber-200/70 ml-1.5 tabular-nums">
                      (før {formatShortDateNo(activePeriod.start)})
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPeriodMode("all");
                    setInvoiceFilter("unpaid");
                  }}
                  className="apple-press inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/25 text-xs font-medium text-amber-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Vis alle utestående
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 pt-3 border-t border-amber-500/15 tabular-nums">
                <div className="flex items-baseline justify-between sm:block gap-2">
                  <div className="text-xs text-zinc-400">Før {activePeriod.label}</div>
                  <div className="flex items-baseline gap-2 sm:mt-0.5">
                    <span className="text-sm sm:text-base font-semibold text-amber-200">
                      {priorUnpaid.hasAnyPayRate
                        ? formatNok(priorUnpaid.pay)
                        : formatHours(priorUnpaid.hours)}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {priorUnpaid.count} skift · {formatHours(priorUnpaid.hours)}
                    </span>
                  </div>
                </div>

                <div className="flex items-baseline justify-between sm:block gap-2">
                  <div className="text-xs text-zinc-400">{activePeriod.label}</div>
                  <div className="flex items-baseline gap-2 sm:mt-0.5">
                    <span className="text-sm sm:text-base font-semibold text-white">
                      {payrollSummary.totals.hasAnyPayRate
                        ? formatNok(payrollSummary.totals.unpaidPay)
                        : payrollSummary.totals.unpaidShiftCount > 0
                        ? formatHours(payrollSummary.totals.unpaidHours)
                        : formatNok(0)}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {payrollSummary.totals.unpaidShiftCount} skift ·{" "}
                      {formatHours(payrollSummary.totals.unpaidHours)}
                    </span>
                  </div>
                </div>

                <div className="flex items-baseline justify-between sm:block gap-2 pt-2 border-t border-amber-500/15 sm:pt-0 sm:border-t-0 sm:text-right">
                  <div className="text-xs font-medium text-emerald-300/90">Totalt utestående</div>
                  <div className="flex items-baseline sm:justify-end gap-2 sm:mt-0.5">
                    <span className="text-sm sm:text-base font-semibold text-emerald-300">
                      {priorUnpaid.hasCombinedPayRate
                        ? formatNok(priorUnpaid.combinedPay)
                        : formatHours(priorUnpaid.combinedHours)}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {priorUnpaid.combinedShiftCount} skift ·{" "}
                      {formatHours(priorUnpaid.combinedHours)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Warning if any employee with shifts in period is missing hourly rate */}
          {payrollSummary.totals.missingRateEmployeeCount > 0 && (
            <div className="rounded-2xl bg-amber-500/[0.08] border border-amber-500/25 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {isAdmin
                  ? `${payrollSummary.totals.missingRateEmployeeCount} ansatt(e) med registrerte timer i perioden mangler timelønn. Legg inn satser under Ansatte-fanen for fullstendig lønnsberegning.`
                  : "Timelønn er ikke lagt inn på kontoen din ennå. Kontakt administrator for å få oppdatert lønnssatser."}
              </span>
            </div>
          )}

          {/* Payroll Summary Section: Admin (per employee table) vs Gamemaster (own card) */}
          {isAdmin && payrollSummary.employees.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-zinc-300">
                  Opptjent lønn per ansatt
                </h3>
                <span className="text-xs text-zinc-400 bg-white/[0.05] border border-white/[0.08] px-2.5 py-1 rounded-full tabular-nums">
                  {activePeriod.label}
                </span>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-2.5">
                {payrollSummary.employees.map((row) => {
                  const isSelected = selectedEmployeeId === row.employeeId;
                  return (
                    <button
                      key={row.employeeId}
                      type="button"
                      onClick={() =>
                        setSelectedEmployeeId((prev) =>
                          prev === row.employeeId ? "all" : row.employeeId
                        )
                      }
                      className={`w-full text-left apple-surface-card rounded-2xl p-4 space-y-3 cursor-pointer ${
                        isSelected ? "border-white/35 bg-[#1f1f24]" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {row.name}
                          </div>
                          <div className="text-xs text-zinc-500 tabular-nums mt-0.5">
                            {row.hasPayRate && row.hourlyRate !== null
                              ? `${formatRateNok(row.hourlyRate)}${
                                  row.eveningSupplement
                                    ? ` · +${formatRateNok(row.eveningSupplement)} kveld/søn`
                                    : ""
                                }`
                              : "Lønnssats ikke satt"}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] uppercase tracking-[0.05em] text-zinc-500">
                            Utestående
                          </div>
                          <div
                            className={`text-sm font-semibold tabular-nums mt-0.5 ${
                              row.unpaidPay > 0 ? "text-emerald-300" : "text-zinc-300"
                            }`}
                          >
                            {row.hasPayRate ? formatNok(row.unpaidPay) : "–"}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/[0.06] text-xs tabular-nums">
                        <div>
                          <div className="text-zinc-500">Timer</div>
                          <div className="text-zinc-200 font-medium mt-0.5">
                            {formatHours(row.hours)}
                          </div>
                        </div>
                        <div>
                          <div className="text-zinc-500">Opptjent</div>
                          <div className="text-zinc-200 font-medium mt-0.5">
                            {row.hasPayRate ? formatNok(row.totalPay) : "–"}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-zinc-500">Fakturert</div>
                          <div className="text-zinc-300 font-medium mt-0.5">
                            {row.hasPayRate ? formatNok(row.invoicedPay) : "–"}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block apple-surface rounded-2xl overflow-hidden w-full">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm whitespace-nowrap">
                    <thead className="bg-zinc-900/90 shadow-[0_1px_0_0_rgba(255,255,255,0.08)] text-zinc-400">
                      <tr>
                        <th className="px-5 py-3 font-medium">Ansatt</th>
                        <th className="px-5 py-3 font-medium text-right">Skift</th>
                        <th className="px-5 py-3 font-medium text-right">Timer</th>
                        <th className="px-5 py-3 font-medium text-right">Opptjent</th>
                        <th className="px-5 py-3 font-medium text-right">Fakturert</th>
                        <th className="px-5 py-3 font-medium text-right">Utestående</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {payrollSummary.employees.map((row) => {
                        const isSelected = selectedEmployeeId === row.employeeId;
                        return (
                          <tr
                            key={row.employeeId}
                            onClick={() =>
                              setSelectedEmployeeId((prev) =>
                                prev === row.employeeId ? "all" : row.employeeId
                              )
                            }
                            className={`transition-colors cursor-pointer ${
                              isSelected ? "bg-white/[0.06]" : "hover:bg-white/[0.025]"
                            }`}
                            title="Klikk for å filtrere på denne ansatte"
                          >
                            <td className="px-5 py-3.5">
                              <div className="font-medium text-white">{row.name}</div>
                              <div className="text-xs text-zinc-500 tabular-nums mt-0.5">
                                {row.hasPayRate && row.hourlyRate !== null
                                  ? `${formatRateNok(row.hourlyRate)}${
                                      row.eveningSupplement
                                        ? ` · +${formatRateNok(row.eveningSupplement)} kveld/søn`
                                        : ""
                                    }`
                                  : "Sats ikke satt"}
                              </div>
                            </td>
                            <td className="px-5 py-3.5 text-right text-zinc-300 tabular-nums">
                              {row.shiftCount}
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums">
                              <div className="text-zinc-100 font-medium">
                                {formatHours(row.hours)}
                              </div>
                              {row.eveningHours > 0 && (
                                <div className="text-xs text-amber-400/90 mt-0.5">
                                  {formatHours(row.eveningHours)} kveld/søn
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums">
                              {row.hasPayRate ? (
                                <>
                                  <div className="text-zinc-100 font-medium">
                                    {formatNok(row.totalPay)}
                                  </div>
                                  <div className="text-xs text-zinc-500 mt-0.5">
                                    {formatNok(row.basePay)} + {formatNok(row.supplementPay)}
                                  </div>
                                </>
                              ) : (
                                <span className="text-zinc-500 text-xs">Ikke satt</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums">
                              <div className="text-zinc-300">
                                {row.hasPayRate ? formatNok(row.invoicedPay) : "–"}
                              </div>
                              <div className="text-xs text-zinc-500 mt-0.5">
                                {row.invoicedShiftCount} skift
                              </div>
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums">
                              <div
                                className={`font-semibold ${
                                  row.unpaidPay > 0 ? "text-emerald-300" : "text-zinc-400"
                                }`}
                              >
                                {row.hasPayRate ? formatNok(row.unpaidPay) : "–"}
                              </div>
                              <div className="text-xs text-zinc-500 mt-0.5">
                                {row.unpaidShiftCount} skift
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {payrollSummary.employees.length >= 2 && (
                      <tfoot className="bg-white/[0.03] border-t border-white/[0.1]">
                        <tr className="font-semibold tabular-nums">
                          <td className="px-5 py-3 text-zinc-200">Totalt</td>
                          <td className="px-5 py-3 text-right text-zinc-200">
                            {payrollSummary.totals.shiftCount}
                          </td>
                          <td className="px-5 py-3 text-right text-white">
                            {formatHours(payrollSummary.totals.hours)}
                          </td>
                          <td className="px-5 py-3 text-right text-white">
                            {payrollSummary.totals.hasAnyPayRate
                              ? formatNok(payrollSummary.totals.totalPay)
                              : "–"}
                          </td>
                          <td className="px-5 py-3 text-right text-zinc-300">
                            {payrollSummary.totals.hasAnyPayRate
                              ? formatNok(payrollSummary.totals.invoicedPay)
                              : "–"}
                          </td>
                          <td className="px-5 py-3 text-right text-emerald-300">
                            {payrollSummary.totals.hasAnyPayRate
                              ? formatNok(payrollSummary.totals.unpaidPay)
                              : "–"}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Own Pay Summary Card for Gamemaster */}
          {!isAdmin && singleSelfSummary && singleSelfSummary.hasPayRate && (
            <div className="apple-surface rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-white">Din lønnsoversikt</h3>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {singleSelfSummary.hourlyRate !== null &&
                    formatRateNok(singleSelfSummary.hourlyRate)}
                  {singleSelfSummary.eveningSupplement
                    ? ` · +${formatRateNok(singleSelfSummary.eveningSupplement)} kveld/søn`
                    : ""}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div>
                  <div className="text-zinc-500">Grunnlønn</div>
                  <div className="text-sm font-medium text-zinc-100 mt-0.5">
                    {formatNok(singleSelfSummary.basePay)}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Kvelds-/søndagstillegg</div>
                  <div className="text-sm font-medium text-zinc-100 mt-0.5">
                    {formatNok(singleSelfSummary.supplementPay)}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Fakturert</div>
                  <div className="text-sm font-medium text-zinc-300 mt-0.5">
                    {formatNok(singleSelfSummary.invoicedPay)}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Utestående</div>
                  <div
                    className={`text-sm font-semibold mt-0.5 ${
                      singleSelfSummary.unpaidPay > 0 ? "text-emerald-300" : "text-zinc-300"
                    }`}
                  >
                    {formatNok(singleSelfSummary.unpaidPay)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Filtered Time Entries List */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-zinc-300">
                Registrerte skift
                <span className="text-zinc-500 font-normal ml-2 tabular-nums">
                  ({filteredEntries.length})
                </span>
              </h3>
              {invoiceFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setInvoiceFilter("all")}
                  className="text-xs text-zinc-400 hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Vis både fakturerte og utestående
                </button>
              )}
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {filteredEntries.length === 0 ? (
                <div className="apple-surface rounded-2xl p-8 text-center space-y-3">
                  <p className="text-sm text-zinc-400">
                    Ingen timer funnet for {activePeriod.label.toLowerCase()}
                    {invoiceFilter === "unpaid"
                      ? " (utestående)"
                      : invoiceFilter === "invoiced"
                      ? " (fakturert)"
                      : ""}
                    .
                  </p>
                  {hasActiveFilters && timeEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={resetToAllPeriods}
                      className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 cursor-pointer"
                    >
                      Vis alle perioder
                    </button>
                  )}
                </div>
              ) : (
                filteredEntries.map((entry) => {
                  const isMine = currentUser?.id === entry.employeeId;
                  const isInvoiced = Boolean(entry.invoicedAt);
                  const isBusy = togglingInvoiceId === entry.id;
                  const pay = calculateEntryPay(
                    entry.hours,
                    entry.eveningHours,
                    entry.employee?.hourlyRate,
                    entry.employee?.eveningSupplement
                  );

                  return (
                    <div key={entry.id} className="apple-surface-card rounded-2xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-mono font-semibold text-white tabular-nums">
                              {formatShortDateNo(entry.date)}
                            </span>
                            <span className="text-zinc-500" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-zinc-200 font-medium tabular-nums">
                              {entry.startTime}–{entry.endTime}
                            </span>
                          </div>
                          <div
                            className={`text-xs truncate mt-0.5 ${
                              isMine ? "text-white font-medium" : "text-zinc-400"
                            }`}
                          >
                            {entry.employee?.name}
                            {entry.note ? ` · ${entry.note}` : ""}
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-semibold text-sm text-white">
                            {formatHours(entry.hours)}
                          </div>
                          {entry.eveningHours > 0 && (
                            <div className="text-[11px] text-amber-400 mt-0.5">
                              +{formatHours(entry.eveningHours)} kveld/søn
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleInvoiced(entry)}
                          aria-pressed={isInvoiced}
                          className={`apple-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                            isInvoiced
                              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                              : "bg-white/[0.04] border-white/[0.1] text-zinc-300 hover:bg-white/[0.09]"
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isInvoiced ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-zinc-500" />
                          )}
                          <span>{isInvoiced ? "Fakturert" : "Utestående"}</span>
                        </button>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-zinc-100 tabular-nums">
                            {pay.hasPayRate && pay.totalPay !== null
                              ? formatNok(pay.totalPay)
                              : "–"}
                          </span>

                          {(isMine || isAdmin) &&
                            (confirmDeleteId === entry.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="apple-press px-2 py-1 text-xs rounded-lg bg-white/[0.08] text-zinc-300 cursor-pointer"
                                >
                                  Avbryt
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTimeEntry(entry.id)}
                                  className="apple-press px-2 py-1 text-xs rounded-lg bg-red-500/80 text-white font-medium cursor-pointer"
                                >
                                  Slett
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(entry.id)}
                                className="apple-press p-1.5 hover:bg-red-500/10 text-zinc-500 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                                title="Slett"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block apple-surface rounded-2xl overflow-hidden w-full">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-zinc-900/90 shadow-[0_1px_0_0_rgba(255,255,255,0.08)] text-zinc-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Dato</th>
                      <th className="px-5 py-3 font-medium">Tidsrom</th>
                      <th className="px-5 py-3 font-medium">Timer</th>
                      <th className="px-5 py-3 font-medium">Ansatt</th>
                      <th className="px-5 py-3 font-medium text-right">Opptjent</th>
                      <th className="px-5 py-3 font-medium">Fakturert</th>
                      <th className="px-5 py-3 font-medium">Kommentar</th>
                      <th className="px-5 py-3 font-medium text-right">Handling</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-6 py-12 text-center">
                          <div className="space-y-3">
                            <p className="text-zinc-400 font-medium">
                              Ingen timer funnet for {activePeriod.label.toLowerCase()}
                              {invoiceFilter === "unpaid"
                                ? " (utestående)"
                                : invoiceFilter === "invoiced"
                                ? " (fakturert)"
                                : ""}
                              .
                            </p>
                            {hasActiveFilters && timeEntries.length > 0 && (
                              <button
                                type="button"
                                onClick={resetToAllPeriods}
                                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 cursor-pointer"
                              >
                                Vis alle perioder
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((entry) => {
                        const isMine = currentUser?.id === entry.employeeId;
                        const isInvoiced = Boolean(entry.invoicedAt);
                        const isBusy = togglingInvoiceId === entry.id;
                        const pay = calculateEntryPay(
                          entry.hours,
                          entry.eveningHours,
                          entry.employee?.hourlyRate,
                          entry.employee?.eveningSupplement
                        );

                        return (
                          <tr
                            key={entry.id}
                            className="hover:bg-white/[0.025] transition-colors"
                          >
                            <td className="px-5 py-3.5 text-zinc-300 font-mono text-sm tabular-nums">
                              {formatShortDateNo(entry.date)}
                            </td>
                            <td className="px-5 py-3.5 text-zinc-200 font-medium tabular-nums">
                              {entry.startTime}–{entry.endTime}
                            </td>
                            <td className="px-5 py-3.5 tabular-nums">
                              <span className="font-semibold text-white">
                                {formatHours(entry.hours)}
                              </span>
                              {entry.eveningHours > 0 && (
                                <span className="ml-2 text-xs text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded">
                                  +{formatHours(entry.eveningHours)}
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <span
                                className={
                                  isMine ? "text-white font-semibold" : "text-zinc-300"
                                }
                              >
                                {entry.employee?.name}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums">
                              {pay.hasPayRate && pay.totalPay !== null ? (
                                <span className="font-medium text-zinc-100">
                                  {formatNok(pay.totalPay)}
                                </span>
                              ) : (
                                <span className="text-zinc-500 text-xs">Ikke satt</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleInvoiced(entry)}
                                aria-pressed={isInvoiced}
                                className={`apple-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                                  isInvoiced
                                    ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/15"
                                    : "bg-white/[0.04] border-white/[0.1] text-zinc-300 hover:bg-white/[0.09] hover:text-white"
                                }`}
                                title={
                                  isInvoiced
                                    ? "Klikk for å sette tilbake til utestående"
                                    : "Klikk for å markere som fakturert"
                                }
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : isInvoiced ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5 text-zinc-500" />
                                )}
                                <span>{isInvoiced ? "Fakturert" : "Utestående"}</span>
                              </button>
                            </td>
                            <td
                              className="px-5 py-3.5 text-zinc-400 max-w-[180px] truncate"
                              title={entry.note || ""}
                            >
                              {entry.note || "–"}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              {(isMine || isAdmin) &&
                                (confirmDeleteId === entry.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="apple-press px-2 py-1 text-xs rounded-md bg-white/[0.08] text-zinc-300 cursor-pointer"
                                    >
                                      Avbryt
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteTimeEntry(entry.id)}
                                      className="apple-press px-2.5 py-1 text-xs rounded-md bg-red-500/80 text-white font-medium cursor-pointer"
                                    >
                                      Slett
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(entry.id)}
                                    className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                                    title="Slett"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ))}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
