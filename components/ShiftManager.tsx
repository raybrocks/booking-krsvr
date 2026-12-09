"use client";

import React, { useState, useEffect } from "react";
import { Loader2, Calendar as CalendarIcon, Clock, Plus, Trash2, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";

function formatDateShort(dateStr: string | Date) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = String(d.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
}

export default function ShiftManager() {
  const [view, setView] = useState<'availability' | 'timetracking'>('availability');
  
  const [shifts, setShifts] = useState<any[]>([]);
  const [timeEntries, setTimeEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);

  // Form state for Availability
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  
  // Form state for Time Tracking
  const [timeNote, setTimeNote] = useState("");
  
  // Summary offsets
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function fetchData() {
    setLoading(true);
    try {
      const [meRes, shiftsRes, timeRes] = await Promise.all([
        fetch('/api/admin/me'),
        fetch('/api/admin/shifts'),
        fetch('/api/admin/time-entries')
      ]);

      if (meRes.ok) {
        const data = await meRes.json();
        setCurrentUser(data.user);
      }
      
      if (shiftsRes.ok) {
        const data = await shiftsRes.json();
        setShifts(data);
      }
      
      if (timeRes.ok) {
        const data = await timeRes.json();
        setTimeEntries(data);
      }
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line
    fetchData();
  }, []);

  // --- Availability Logic ---
  const handleRegisterAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeId: currentUser.id, date, startTime, endTime })
      });
      if (res.ok) {
        setDate(""); setStartTime(""); setEndTime("");
        toast.success("Tilgjengelighet registrert");
        await fetchData();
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
      const res = await fetch(`/api/admin/shifts/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        toast.success("Tilgjengelighet slettet");
        await fetchData();
      } else {
        toast.error("Kunne ikke slette tilgjengelighet");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved sletting");
    }
  };

  // --- Time Tracking Logic ---
  const handleLogTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/time-entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, startTime, endTime, note: timeNote })
      });
      if (res.ok) {
        setDate(""); setStartTime(""); setEndTime(""); setTimeNote("");
        toast.success("Timer lagret");
        await fetchData();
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
      const res = await fetch(`/api/admin/time-entries/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        toast.success("Timeføring slettet");
        await fetchData();
      } else {
        toast.error("Kunne ikke slette timeføring");
      }
    } catch (e) {
      console.error(e);
      toast.error("Feil ved sletting");
    }
  };

  // --- Summary Calculations ---
  // Helper to get ISO week string
  const getWeekNumber = (d: Date) => {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(),0,1));
    return Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1)/7);
  };

  const now = new Date();

  const getDisplayWeek = (date: Date, offset: number) => {
    const targetDate = new Date(date);
    targetDate.setDate(targetDate.getDate() + (offset * 7));
    const year = targetDate.getFullYear();
    // Special case for ISO weeks where Jan 1 might belong to previous year's week
    const dayNum = targetDate.getUTCDay() || 7;
    targetDate.setUTCDate(targetDate.getUTCDate() + 4 - dayNum);
    const isoYear = targetDate.getUTCFullYear();
    return { week: getWeekNumber(new Date(targetDate)), year: isoYear };
  };

  const getDisplayMonth = (date: Date, offset: number) => {
    const targetDate = new Date(date.getFullYear(), date.getMonth() + offset, 1);
    return {
      month: targetDate.getMonth(),
      year: targetDate.getFullYear(),
      monthName: targetDate.toLocaleString('no-NO', { month: 'long' })
    };
  };

  const displayWeekData = getDisplayWeek(now, weekOffset);
  const displayMonthData = getDisplayMonth(now, monthOffset);

  let weekHours = 0;
  let weekEvening = 0;
  let monthHours = 0;
  let monthEvening = 0;

  timeEntries.forEach(entry => {
    const isMine = currentUser?.id === entry.employeeId;
    const isManager = currentUser?.email === 'post@krsvr.no';
    
    if (isMine || isManager) {
      const d = new Date(entry.date);
      const w = getWeekNumber(d);
      
      const dDayNum = d.getUTCDay() || 7;
      const dTarget = new Date(d);
      dTarget.setUTCDate(dTarget.getUTCDate() + 4 - dDayNum);
      const isoYear = dTarget.getUTCFullYear();
      
      if (isoYear === displayWeekData.year && w === displayWeekData.week) {
        weekHours += entry.hours;
        weekEvening += entry.eveningHours;
      }
      
      if (d.getFullYear() === displayMonthData.year && d.getMonth() === displayMonthData.month) {
        monthHours += entry.hours;
        monthEvening += entry.eveningHours;
      }
    }
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-300" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      {/* View Toggle */}
      <div
        role="group"
        aria-label="Velg visning for vakter og timeføring"
        className="grid grid-cols-2 sm:inline-flex rounded-full bg-[#111114] border border-white/[0.1] p-1 w-full sm:w-auto gap-1"
      >
        <button
          type="button"
          onClick={() => setView('availability')}
          className={`apple-press px-4 py-2 sm:py-1.5 rounded-full text-xs sm:text-sm transition-all cursor-pointer ${
            view === 'availability'
              ? 'bg-white text-black font-semibold shadow-sm'
              : 'text-zinc-400 hover:text-white font-medium'
          }`}
        >
          Tilgjengelighet
        </button>
        <button
          type="button"
          onClick={() => setView('timetracking')}
          className={`apple-press px-4 py-2 sm:py-1.5 rounded-full text-xs sm:text-sm transition-all cursor-pointer ${
            view === 'timetracking'
              ? 'bg-white text-black font-semibold shadow-sm'
              : 'text-zinc-400 hover:text-white font-medium'
          }`}
        >
          Timeføring
        </button>
      </div>

      {view === 'availability' && (
        <>
          <div className="apple-surface rounded-2xl p-4 sm:p-6 max-w-full overflow-hidden">
            <h2 className="text-lg font-medium text-white mb-4">Registrer Tilgjengelighet</h2>
            <form onSubmit={handleRegisterAvailability} className="flex flex-col md:flex-row gap-4 md:items-end w-full max-w-full min-w-0">
              <div className="flex-1 w-full min-w-0 space-y-1.5">
                <label className="text-xs sm:text-sm text-zinc-400">Dato</label>
                <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.08] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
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
                  <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.08] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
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
                  <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.08] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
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
                className="apple-press w-full md:w-auto px-6 py-2.5 bg-white text-black text-sm font-semibold rounded-xl hover:bg-zinc-200 transition-colors disabled:opacity-50 flex-shrink-0 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : <span className="flex items-center justify-center gap-2"><Plus className="w-4 h-4"/> Legg til</span>}
              </button>
            </form>
          </div>

          <div className="mt-6">
            <h3 className="text-md font-medium text-zinc-300 mb-3">Registrert Tilgjengelighet</h3>

            {/* Mobile Cards (md:hidden) */}
            <div className="md:hidden space-y-2.5">
              {shifts.length === 0 ? (
                <div className="apple-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                  Ingen tilgjengelighet registrert.
                </div>
              ) : (
                shifts.map((shift) => {
                  const isMine = currentUser?.id === shift.employeeId;
                  return (
                    <div key={shift.id} className="apple-surface-card rounded-2xl p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-mono font-semibold text-white tabular-nums">
                            {formatDateShort(shift.date)}
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-200 font-medium tabular-nums">
                            {shift.startTime}–{shift.endTime}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-zinc-300 shrink-0">
                            {shift.employee?.name?.charAt(0).toUpperCase()}
                          </div>
                          <span className={`text-xs truncate ${isMine ? "text-white font-semibold" : "text-zinc-300"}`}>
                            {shift.employee?.name} {isMine && "(Deg)"}
                          </span>
                        </div>
                      </div>

                      {(isMine || currentUser?.email === 'post@krsvr.no') && (
                        <div className="shrink-0">
                          {confirmDeleteId === shift.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button type="button" onClick={() => setConfirmDeleteId(null)} className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-white/[0.08] text-zinc-300">Avbryt</button>
                              <button type="button" onClick={() => handleDeleteAvailability(shift.id)} className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-red-500/80 text-white font-medium">Slett</button>
                            </div>
                          ) : (
                            <button type="button" onClick={() => setConfirmDeleteId(shift.id)} className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-xl transition-colors" title="Slett">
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

            {/* Desktop Table (hidden md:block) */}
            <div className="hidden md:block apple-surface rounded-2xl overflow-hidden w-full">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-zinc-900 shadow-[0_1px_0_0_#27272a] text-zinc-400">
                    <tr>
                      <th className="px-6 py-4 font-medium">Dato</th>
                      <th className="px-6 py-4 font-medium">Tidsrom</th>
                      <th className="px-6 py-4 font-medium">Ansatt</th>
                      <th className="px-6 py-4 font-medium text-right">Handling</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/50">
                    {shifts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-6 py-12 text-center text-zinc-400 font-medium">Ingen tilgjengelighet registrert.</td>
                      </tr>
                    ) : (
                      shifts.map((shift) => {
                        const isMine = currentUser?.id === shift.employeeId;
                        return (
                          <tr key={shift.id} className="hover:bg-zinc-800/20 transition-colors">
                            <td className="px-6 py-4 text-zinc-300 font-mono text-sm tabular-nums">
                              {formatDateShort(shift.date)}
                            </td>
                            <td className="px-6 py-4 text-zinc-200 font-medium tabular-nums">{shift.startTime} - {shift.endTime}</td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-400">
                                  {shift.employee?.name?.charAt(0).toUpperCase()}
                                </div>
                                <span className={isMine ? "text-white font-semibold" : "text-zinc-300"}>
                                  {shift.employee?.name} {isMine && "(Deg)"}
                                </span>
                              </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                              {(isMine || currentUser?.email === 'post@krsvr.no') && (
                                confirmDeleteId === shift.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button type="button" onClick={() => setConfirmDeleteId(null)} className="apple-press px-2 py-1 text-xs rounded-md bg-white/[0.08] text-zinc-300">Avbryt</button>
                                    <button type="button" onClick={() => handleDeleteAvailability(shift.id)} className="apple-press px-2.5 py-1 text-xs rounded-md bg-red-500/80 text-white font-medium">Slett</button>
                                  </div>
                                ) : (
                                  <button type="button" onClick={() => setConfirmDeleteId(shift.id)} className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-lg transition-colors" title="Slett">
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )
                              )}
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

      {view === 'timetracking' && (
        <>
          <div className="apple-surface rounded-2xl p-4 sm:p-6 max-w-full overflow-hidden">
            <h2 className="text-lg font-medium text-white mb-4">Timeføring</h2>
            <form onSubmit={handleLogTime} className="flex flex-col gap-4 w-full max-w-full">
              <div className="flex flex-col md:flex-row gap-4 md:items-end w-full max-w-full min-w-0">
                <div className="flex-1 w-full min-w-0 space-y-1.5">
                  <label className="text-xs sm:text-sm text-zinc-400">Dato</label>
                  <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.08] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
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
                    <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.08] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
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
                    <div className="flex items-center gap-2 w-full min-w-0 h-11 bg-black/50 border border-white/[0.08] rounded-xl px-3 overflow-hidden focus-within:border-white/35 transition-colors">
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
              </div>
              <div className="flex flex-col md:flex-row gap-4 md:items-end w-full max-w-full">
                <div className="flex-1 w-full min-w-0 space-y-1.5">
                  <label className="text-xs sm:text-sm text-zinc-400">Kommentar (valgfri)</label>
                  <div className="relative w-full">
                    <FileText className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                    <input 
                      type="text" 
                      placeholder="F.eks. Låsevakt, ryddet opp etter event..." 
                      value={timeNote} 
                      onChange={(e) => setTimeNote(e.target.value)} 
                      className="w-full box-border block bg-black/50 border border-white/[0.08] rounded-xl pl-10 pr-3 py-2 text-base sm:text-sm text-white focus:outline-none focus:border-white/35" 
                    />
                  </div>
                </div>
                <button 
                  type="submit" 
                  disabled={submitting} 
                  className="apple-press w-full md:w-auto px-6 py-2.5 bg-white text-black text-sm font-semibold rounded-xl hover:bg-zinc-200 transition-colors disabled:opacity-50 flex-shrink-0 cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : <span className="flex items-center justify-center gap-2"><Plus className="w-4 h-4"/> Lagre Timer</span>}
                </button>
              </div>
            </form>
          </div>

          <div className="mt-6">
            <h3 className="text-md font-medium text-zinc-300 mb-3">Timeliste / Registrerte timer</h3>

            {/* Mobile Cards (md:hidden) */}
            <div className="md:hidden space-y-2.5">
              {timeEntries.length === 0 ? (
                <div className="apple-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                  Ingen timer registrert.
                </div>
              ) : (
                timeEntries.map((entry) => {
                  const isMine = currentUser?.id === entry.employeeId;
                  return (
                    <div key={entry.id} className="apple-surface-card rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm min-w-0">
                          <span className="font-mono font-semibold text-white tabular-nums">
                            {formatDateShort(entry.date)}
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-200 font-medium tabular-nums">
                            {entry.startTime}–{entry.endTime}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-semibold text-sm text-white tabular-nums">
                            {entry.hours}t
                          </span>
                          {entry.eveningHours > 0 && (
                            <span className="text-[11px] text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded tabular-nums">
                              +{entry.eveningHours}t
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`text-xs truncate ${isMine ? "text-white font-semibold" : "text-zinc-300"}`}>
                            {entry.employee?.name}
                          </div>
                          {entry.note && (
                            <div className="text-xs text-zinc-400 truncate mt-0.5">
                              {entry.note}
                            </div>
                          )}
                        </div>

                        {(isMine || currentUser?.email === 'post@krsvr.no') && (
                          <div className="shrink-0">
                            {confirmDeleteId === entry.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button type="button" onClick={() => setConfirmDeleteId(null)} className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-white/[0.08] text-zinc-300">Avbryt</button>
                                <button type="button" onClick={() => handleDeleteTimeEntry(entry.id)} className="apple-press px-2.5 py-1.5 text-xs rounded-lg bg-red-500/80 text-white font-medium">Slett</button>
                              </div>
                            ) : (
                              <button type="button" onClick={() => setConfirmDeleteId(entry.id)} className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-xl transition-colors" title="Slett">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table (hidden md:block) */}
            <div className="hidden md:block apple-surface rounded-2xl overflow-hidden w-full">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-zinc-900 shadow-[0_1px_0_0_#27272a] text-zinc-400">
                    <tr>
                      <th className="px-6 py-4 font-medium">Dato</th>
                      <th className="px-6 py-4 font-medium">Tidsrom</th>
                      <th className="px-6 py-4 font-medium">Timer</th>
                      <th className="px-6 py-4 font-medium">Ansatt</th>
                      <th className="px-6 py-4 font-medium">Kommentar</th>
                      <th className="px-6 py-4 font-medium text-right">Handling</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/50">
                    {timeEntries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-12 text-center text-zinc-400 font-medium">Ingen timer registrert.</td>
                      </tr>
                    ) : (
                      timeEntries.map((entry) => {
                        const isMine = currentUser?.id === entry.employeeId;
                        return (
                          <tr key={entry.id} className="hover:bg-zinc-800/20 transition-colors">
                            <td className="px-6 py-4 text-zinc-300 font-mono text-sm tabular-nums">
                              {formatDateShort(entry.date)}
                            </td>
                            <td className="px-6 py-4 text-zinc-200 font-medium tabular-nums">{entry.startTime} - {entry.endTime}</td>
                            <td className="px-6 py-4 tabular-nums">
                              <span className="font-bold text-white">{entry.hours}t</span>
                              {entry.eveningHours > 0 && (
                                <span className="ml-2 text-xs text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded">
                                  +{entry.eveningHours}t
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <span className={isMine ? "text-white font-semibold" : "text-zinc-300"}>
                                {entry.employee?.name}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-zinc-400 max-w-[180px] truncate" title={entry.note}>
                              {entry.note || "-"}
                            </td>
                            <td className="px-6 py-4 text-right">
                              {(isMine || currentUser?.email === 'post@krsvr.no') && (
                                confirmDeleteId === entry.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button type="button" onClick={() => setConfirmDeleteId(null)} className="apple-press px-2 py-1 text-xs rounded-md bg-white/[0.08] text-zinc-300">Avbryt</button>
                                    <button type="button" onClick={() => handleDeleteTimeEntry(entry.id)} className="apple-press px-2.5 py-1 text-xs rounded-md bg-red-500/80 text-white font-medium">Slett</button>
                                  </div>
                                ) : (
                                  <button type="button" onClick={() => setConfirmDeleteId(entry.id)} className="apple-press p-2 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-lg transition-colors" title="Slett">
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )
                              )}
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
          
          {/* Summary Section */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
            <div className="apple-surface rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-zinc-400 text-sm font-medium">Ukesoversikt (Uke {displayWeekData.week}{displayWeekData.year !== (new Date()).getFullYear() ? ` ${displayWeekData.year}` : ''})</h3>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setWeekOffset(prev => prev - 1)} className="apple-press p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10"><ChevronLeft className="w-4 h-4"/></button>
                  <button type="button" onClick={() => setWeekOffset(0)} className="apple-press text-xs font-medium text-zinc-400 hover:text-white px-2 py-1.5">I dag</button>
                  <button type="button" onClick={() => setWeekOffset(prev => prev + 1)} className="apple-press p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10"><ChevronRight className="w-4 h-4"/></button>
                </div>
              </div>
              <div className="flex items-end gap-3">
                <span className="apple-display text-3xl font-semibold text-white tabular-nums">{weekHours.toFixed(1)}t</span>
                {weekEvening > 0 && (
                  <span className="text-sm font-medium text-zinc-400 mb-1">
                    Hvorav {weekEvening.toFixed(1)}t kveldstillegg
                  </span>
                )}
              </div>
            </div>
            
            <div className="apple-surface rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-zinc-400 text-sm font-medium capitalize">Månedsoversikt ({displayMonthData.monthName} {displayMonthData.year})</h3>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setMonthOffset(prev => prev - 1)} className="apple-press p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10"><ChevronLeft className="w-4 h-4"/></button>
                  <button type="button" onClick={() => setMonthOffset(0)} className="apple-press text-xs font-medium text-zinc-400 hover:text-white px-2 py-1.5">I dag</button>
                  <button type="button" onClick={() => setMonthOffset(prev => prev + 1)} className="apple-press p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10"><ChevronRight className="w-4 h-4"/></button>
                </div>
              </div>
              <div className="flex items-end gap-3">
                <span className="apple-display text-3xl font-semibold text-white tabular-nums">{monthHours.toFixed(1)}t</span>
                {monthEvening > 0 && (
                  <span className="text-sm font-medium text-zinc-400 mb-1">
                    Hvorav {monthEvening.toFixed(1)}t kveldstillegg
                  </span>
                )}
              </div>
            </div>
          </div>
        </>
      )}

    </div>
  );
}
