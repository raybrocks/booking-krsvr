"use client";

import React, { useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Loader2, Calendar as CalendarIcon, Clock, AlertTriangle, ArrowRight, XCircle, Info, Users, Plus, Minus, CheckCircle2, Save } from 'lucide-react';
import { format, differenceInHours } from 'date-fns';
import { nb, enUS } from "date-fns/locale";
import { toast } from "sonner";
import { Calendar } from "@/components/ui/calendar";
import { localizeExperience } from "@/lib/i18n";
import {
  getAvailableTimesForDate,
  getBlockedSlotsForDate,
  normalizeGeneralSettings,
} from "@/lib/opening-hours";
import {
  MAX_SQUAD_COUNT,
  PlayerTeamsConfig,
  TACTICAL_ARENA_ONLINE_MAX_PLAYERS,
  createDefaultPlayerTeams,
  isManualArrangementAwaitingPrep,
  isManualArrangementExperience,
  isRosterSquadEditorReady,
  isTacticalArenaExperience,
  normalizePlayerTeams,
  resizePlayerTeams,
} from "@/lib/tactical-arena";
import TacticalSquadEditor from "@/components/TacticalSquadEditor";

export default function ManageBookingClient({
  bookingId,
  locale = "no",
}: {
  bookingId: string;
  locale?: "no" | "en";
}) {
  const isEn = locale === "en";
  const dateLocale = isEn ? enUS : nb;
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [booking, setBooking] = useState<any>(null);
  
  // Player names & participant state
  const [playerCount, setPlayerCount] = useState<number>(1);
  const [namesList, setNamesList] = useState<string[]>([]);
  const [playerTeams, setPlayerTeams] = useState<PlayerTeamsConfig | null>(null);
  const [isSavingNames, setIsSavingNames] = useState(false);

  const [experiences, setExperiences] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [bookedDates, setBookedDates] = useState<string[]>([]);
  
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [selectedTime, setSelectedTime] = useState<string>("");
  const [selectedExperienceId, setSelectedExperienceId] = useState<string>("");
  
  const [availableTimes, setAvailableTimes] = useState<string[]>([]);
  const [bookedTimesForDate, setBookedTimesForDate] = useState<string[]>([]);
  
  const [isUpdating, setIsUpdating] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    if (!token) {
      setError(isEn ? "Missing security token in URL." : "Mangler sikkerhetstoken i URL.");
      setLoading(false);
      return;
    }

    async function loadInitialData() {
      try {
        const [bookingRes, expRes, settingsRes, datesRes] = await Promise.all([
          fetch(`/api/booking/${bookingId}/manage?token=${token}`),
          fetch('/api/experiences?active_only=true'),
          fetch('/api/settings'),
          fetch('/api/booking/dates')
        ]);

        if (!bookingRes.ok) {
          const errData = await bookingRes.json();
          throw new Error(errData.error || "Failed to fetch booking");
        }

        const bData = await bookingRes.json();
        setBooking(bData);
        setSelectedExperienceId(bData.experienceId);
        
        // Initialize player names & Tactical Arena teams
        const pCount = bData.players || 1;
        setPlayerCount(pCount);
        const existingNames = Array.isArray(bData.playerNames) ? [...bData.playerNames] : [];
        while (existingNames.length < pCount) {
          existingNames.push("");
        }
        setNamesList(existingNames);
        if (isRosterSquadEditorReady(bData.experience, bData.experienceId, bData.playerTeams)) {
          const normalized = normalizePlayerTeams(bData.playerTeams, pCount);
          setPlayerTeams(normalized || createDefaultPlayerTeams(pCount, 2));
        } else {
          setPlayerTeams(null);
        }

        // Initialize date if it's in the future
        const bDate = new Date(`${bData.date}T00:00:00`);
        if (bDate >= new Date(new Date().setHours(0,0,0,0))) {
          setSelectedDate(bDate);
          setSelectedTime(bData.time);
        }

        if (expRes.ok) setExperiences(await expRes.json());
        if (settingsRes.ok) {
          const sData = await settingsRes.json();
          if (sData.general) setSettings(normalizeGeneralSettings(sData.general));
        }
        if (datesRes.ok) setBookedDates(await datesRes.json());
        
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    
    loadInitialData();
  }, [bookingId, token, isEn]);

  useEffect(() => {
    async function updateAvailableTimes() {
      if (!selectedDate || !settings) return;
      
      const dateString = format(selectedDate, "yyyy-MM-dd");
      
      // Calculate times based on seasonal schedule + date overrides
      let times = getAvailableTimesForDate(dateString, settings);
      
      // Filter out past times for today
      const today = new Date();
      if (dateString === format(today, "yyyy-MM-dd")) {
        const currentHour = today.getHours();
        const currentMinute = today.getMinutes();
        times = times.filter(t => {
          const [h, m] = t.split(':').map(Number);
          return h > currentHour || (h === currentHour && m > currentMinute);
        });
      }
      
      setAvailableTimes(times);

      // Fetch booked times
      try {
        const res = await fetch(`/api/booking?date=${dateString}`);
        if (res.ok) {
          const bTimes = await res.json();
          setBookedTimesForDate(
            getBlockedSlotsForDate(times, bTimes, {
              excludeBookingId: bookingId,
              ignoreExpiredPending: false,
            })
          );
        }
      } catch (e) {
        console.error("Failed to fetch booked times", e);
      }
    }

    updateAvailableTimes();
  }, [selectedDate, settings, bookingId]);

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="w-10 h-10 animate-spin text-[#9C39FF]" /></div>;
  if (error) return <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-6 rounded-2xl text-center"><AlertTriangle className="w-8 h-8 mx-auto mb-3" />{error}</div>;
  if (!booking) return null;

  if (booking.status === 'cancelled' || booking.status === 'terminated') {
    return (
      <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-2xl text-center">
        <XCircle className="w-12 h-12 text-zinc-500 mx-auto mb-4" />
        <h2 className="text-2xl font-light mb-2">
          {isEn ? "This booking has been cancelled" : "Denne bookingen er kansellert"}
        </h2>
        <p className="text-zinc-400">
          {isEn
            ? "You can no longer modify this booking. Please contact us at post@krsvr.no if you have any questions."
            : "Du kan ikke lenger endre denne bookingen. Kontakt oss hvis du har spørsmål."}
        </p>
      </div>
    );
  }

  const bookingDateObj = new Date(`${booking.date}T${booking.time}`);
  const hoursUntil = differenceInHours(bookingDateObj, new Date());
  const isTooLate = hoursUntil < 48;

  const handleUpdate = async () => {
    if (!selectedDate || !selectedTime || !selectedExperienceId) return;
    
    setIsUpdating(true);
    try {
      const res = await fetch(`/api/booking/${bookingId}/manage?token=${token}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: format(selectedDate, "yyyy-MM-dd"),
          time: selectedTime,
          experienceId: selectedExperienceId
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || (isEn ? "Failed to update booking" : "Klarte ikke å oppdatere"));
      }

      toast.success(isEn ? "Your booking has been updated!" : "Bookingen din er oppdatert!");
      // Reload page to reflect changes
      window.location.reload();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCancel = async () => {
    const confirmMsg = isEn
      ? (booking?.amountPaid || 0) > 0
        ? "Are you sure you want to cancel your booking? Refunds are processed in accordance with our cancellation policy (at least 48 hours before your scheduled session)."
        : "Are you sure you want to cancel your booking?"
      : (booking?.amountPaid || 0) > 0
      ? "Er du sikker på at du vil kansellere bookingen? Eventuell refusjon behandles i henhold til våre avbestillingsregler (senest 48 timer før aktiviteten)."
      : "Er du sikker på at du vil kansellere bookingen?";
    if (!confirm(confirmMsg)) return;
    
    setIsCancelling(true);
    try {
      const res = await fetch(`/api/booking/${bookingId}/manage?token=${token}`, {
        method: 'DELETE'
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || (isEn ? "Failed to cancel booking" : "Klarte ikke å kansellere"));
      }

      toast.success(isEn ? "Booking cancelled" : "Bookingen er kansellert");
      window.location.reload();
    } catch (e: any) {
      toast.error(e.message);
      setIsCancelling(false);
    }
  };

  const isTacticalArena = isTacticalArenaExperience(booking?.experience, booking?.experienceId);
  const isManualArrangement = isManualArrangementExperience(booking?.experience, booking?.experienceId);
  const awaitingPrep = isManualArrangementAwaitingPrep(
    booking?.experience,
    booking?.experienceId,
    booking?.playerTeams
  );
  const squadEditorReady = isRosterSquadEditorReady(
    booking?.experience,
    booking?.experienceId,
    booking?.playerTeams
  );
  const maxSelfServicePlayers = isManualArrangement
    ? Math.max(64, booking?.experience?.maxPlayers || 64, booking?.players || 1)
    : isTacticalArena
    ? Math.max(TACTICAL_ARENA_ONLINE_MAX_PLAYERS, booking?.players || TACTICAL_ARENA_ONLINE_MAX_PLAYERS)
    : booking?.experience?.maxPlayers || 10;

  const handlePlayerCountChange = (newCount: number) => {
    if (newCount < 1) return;
    const max = maxSelfServicePlayers;
    if (newCount > max) {
      toast.error(
        isEn
          ? `Maximum capacity for self-service booking is ${max} players.`
          : `Maksimal kapasitet for selvbetjent booking er ${max} personer.`
      );
      return;
    }
    setPlayerCount(newCount);
    setNamesList(prev => {
      const updated = [...prev];
      while (updated.length < newCount) {
        updated.push("");
      }
      return updated.slice(0, newCount);
    });
    if (squadEditorReady) {
      setPlayerTeams((prev) => resizePlayerTeams(prev, newCount));
    }
  };

  const handleNameChange = (index: number, value: string) => {
    setNamesList(prev => {
      const updated = [...prev];
      updated[index] = value;
      return updated;
    });
  };

  const handleSaveNames = async () => {
    setIsSavingNames(true);
    try {
      const payload = awaitingPrep
        ? { players: playerCount }
        : {
            playerNames: namesList,
            players: playerCount,
            ...(squadEditorReady ? { playerTeams } : {}),
          };

      const res = await fetch(`/api/booking/${bookingId}/manage?token=${token}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || (isEn ? "Failed to save player names" : "Klarte ikke å lagre navneliste"));
      }

      const updated = await res.json();
      setBooking(updated);
      setPlayerCount(updated.players);
      if (isRosterSquadEditorReady(updated.experience, updated.experienceId, updated.playerTeams)) {
        const updatedNames = Array.isArray(updated.playerNames) ? [...updated.playerNames] : [];
        while (updatedNames.length < updated.players) {
          updatedNames.push("");
        }
        setNamesList(updatedNames);
        setPlayerTeams(
          normalizePlayerTeams(updated.playerTeams, updated.players) ||
            createDefaultPlayerTeams(updated.players, 2)
        );
      }
      toast.success(
        awaitingPrep
          ? isEn
            ? "Participant count saved!"
            : "Deltakerantall er lagret!"
          : isEn
          ? "Player names and count saved!"
          : "Navneliste og spillere er lagret!"
      );
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setIsSavingNames(false);
    }
  };

  const selectedDateString = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
  const preserveOriginalTime =
    Boolean(selectedDateString && selectedDateString === booking.date && booking.time) &&
    !availableTimes.includes(booking.time);
  const allDisplayTimes = Array.from(
    new Set([
      ...availableTimes,
      ...bookedTimesForDate,
      ...(preserveOriginalTime ? [booking.time] : []),
    ])
  ).sort();
  const localizedCurrentExp = booking.experience ? localizeExperience(booking.experience, locale) : null;

  return (
    <div className="space-y-8">
      {/* Current Info */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 md:p-8">
        <h2 className="text-xl font-medium mb-6">
          {isEn ? "Your Current Booking" : "Din Nåværende Booking"}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <p className="text-sm text-zinc-500 mb-1">{isEn ? "Name" : "Navn"}</p>
            <p className="font-medium">{booking.firstName} {booking.lastName}</p>
          </div>
          <div>
            <p className="text-sm text-zinc-500 mb-1">{isEn ? "Experience" : "Opplevelse"}</p>
            <p className="font-medium">{localizedCurrentExp?.name || "VR Experience"}</p>
          </div>
          <div>
            <p className="text-sm text-zinc-500 mb-1">{isEn ? "Date & Time" : "Dato og Tid"}</p>
            <p className="font-medium">
              {format(new Date(booking.date), isEn ? "MMMM dd, yyyy" : "dd. MMMM yyyy", { locale: dateLocale })}{" "}
              {isEn ? "at" : "kl"} {booking.time}
            </p>
          </div>
          <div>
            <p className="text-sm text-zinc-500 mb-1">{isEn ? "Players" : "Antall personer"}</p>
            <p className="font-medium">
              {booking.players} {isEn ? "players" : "personer"}
            </p>
          </div>
        </div>
      </div>

      {/* Navneliste & Juster Spillere Seksjon */}
      <div className="bg-zinc-900 border border-[#9C39FF]/40 rounded-2xl p-6 md:p-8 shadow-lg shadow-[#9C39FF]/5 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-5 h-5 text-[#9C39FF]" />
              <h2 className="text-xl font-medium text-white">
                {isEn ? "Player Names & Participant Count" : "Navneliste & Justering av Spillere"}
              </h2>
            </div>
            <p className="text-xs text-zinc-400 max-w-xl leading-relaxed">
              {awaitingPrep
                ? isEn
                  ? "You can adjust the number of participants here. Our gamemaster is currently preparing the team setup based on your group size and duration, and will open the player list shortly."
                  : "Du kan justere antall deltakere opp eller ned her. Spillverten setter snart opp antall lag tilpasset gruppen og varigheten, og åpner for utfylling av navneliste."
                : isEn
                ? "Enter first names or nicknames for all participants so we can prepare the VR headsets before your arrival. You can also adjust the number of players if needed."
                : "Legg inn fornavn/kallenavn på alle deltakerne slik at vi kan klargjøre VR-headsettene og opplegget før dere ankommer. Du kan også justere antall spillere ved behov."}
            </p>
          </div>

          {/* Antall spillere stepper */}
          <div className="flex items-center gap-3 bg-zinc-950 px-4 py-2 rounded-xl border border-zinc-800">
            <span className="text-xs text-zinc-400">{isEn ? "Players:" : "Antall:"}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePlayerCountChange(playerCount - 1)}
                disabled={playerCount <= 1 || isSavingNames}
                className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 flex items-center justify-center text-white transition-colors"
                title={isEn ? "Decrease players" : "Reduser antall"}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-semibold text-white min-w-[24px] text-center">{playerCount}</span>
              <button
                type="button"
                onClick={() => handlePlayerCountChange(playerCount + 1)}
                disabled={playerCount >= maxSelfServicePlayers || isSavingNames}
                className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 flex items-center justify-center text-white transition-colors"
                title={isEn ? "Increase players" : "Øk antall"}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Dynamic Name Inputs Grid or Tactical Arena Squad Editor */}
        <div className="space-y-4">
          {awaitingPrep ? (
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 sm:p-5 flex gap-3.5 items-start">
              <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-amber-300">
                  {isEn
                    ? "Team setup is being prepared by our gamemaster"
                    : "Navneliste og laginndeling klargjøres av spillvert"}
                </p>
                <p className="text-xs text-amber-200/80 leading-relaxed">
                  {isEn
                    ? "As soon as we have configured the number of teams for your tournament (at least 3 days before arrival), you will be able to enter player names and divide into teams here."
                    : "Så snart vi har satt opp antall lag for turneringen deres (senest 3 dager før oppmøte), åpnes dette feltet slik at dere kan legge inn fornavn og fordele deltakere på lag."}
                </p>
              </div>
            </div>
          ) : squadEditorReady ? (
            <div className="space-y-4">
              {isManualArrangement && (
                <div
                  className={`rounded-xl p-3.5 flex items-start gap-3 text-xs leading-relaxed transition-colors ${
                    playerCount !== booking.players
                      ? "bg-amber-500/10 border border-amber-500/25 text-amber-200/90"
                      : "bg-zinc-950/70 border border-zinc-800 text-zinc-400"
                  }`}
                >
                  <Info
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      playerCount !== booking.players ? "text-amber-400" : "text-zinc-500"
                    }`}
                  />
                  <p>
                    <strong
                      className={
                        playerCount !== booking.players
                          ? "text-amber-300 font-medium"
                          : "text-zinc-300 font-medium"
                      }
                    >
                      {isEn ? "Changing participant count:" : "Endring av antall deltakere:"}
                    </strong>{" "}
                    {isEn
                      ? "If the number of participants changes, we may adjust the number of teams to ensure the smoothest rotation on our VR headsets."
                      : "Dersom antallet deltakere endres, kan det hende vi justerer antall lag slik at gruppen får best mulig flyt og rullering på VR-headsettene."}
                  </p>
                </div>
              )}
              <TacticalSquadEditor
                variant="public"
                locale={locale}
                players={playerCount}
                playerNames={namesList}
                onPlayerNamesChange={setNamesList}
                playerTeams={playerTeams}
                onPlayerTeamsChange={setPlayerTeams}
                leadBookerFirstName={booking.firstName}
                lockSquadCount={isManualArrangement}
                maxSquadCount={isManualArrangement ? MAX_SQUAD_COUNT : 3}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: playerCount }).map((_, idx) => (
                <div key={idx} className="space-y-1">
                  <label className="text-xs text-zinc-400 block font-medium">
                    {isEn
                      ? `Player ${idx + 1} ${idx === 0 ? "(Lead Booker)" : ""}`
                      : `Spiller ${idx + 1} ${idx === 0 ? "(Hovedbestiller)" : ""}`}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      isEn
                        ? idx === 0
                          ? `${booking.firstName} (or nickname)`
                          : `Name of player ${idx + 1}`
                        : idx === 0
                        ? `${booking.firstName} (eller kallenavn)`
                        : `Navn på spiller ${idx + 1}`
                    }
                    value={namesList[idx] || ""}
                    onChange={(e) => handleNameChange(idx, e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-[#9C39FF] transition-colors"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-zinc-800/80">
            <p className="text-xs text-zinc-500">
              {awaitingPrep
                ? isEn
                  ? `${playerCount} participants selected.`
                  : `${playerCount} deltakere valgt.`
                : isEn
                ? `${namesList.filter((n) => n && n.trim()).length} of ${playerCount} names filled in.`
                : `${namesList.filter((n) => n && n.trim()).length} av ${playerCount} navn er fylt ut.`}
            </p>
            <button
              onClick={handleSaveNames}
              disabled={isSavingNames}
              className="flex items-center gap-2 bg-[#9C39FF] hover:bg-[#8b32e6] text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-md shadow-[#9C39FF]/20 disabled:opacity-50"
            >
              {isSavingNames ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {awaitingPrep
                ? isEn
                  ? "Save Participant Count"
                  : "Lagre antall deltakere"
                : isEn
                ? "Save Player List"
                : "Lagre navneliste"}
            </button>
          </div>
        </div>
      </div>

      {isManualArrangement ? (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex gap-4">
          <Info className="w-6 h-6 text-zinc-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h3 className="text-lg font-medium text-white">
              {isEn ? "Schedule Changes or Cancellation" : "Endring av tidspunkt, opplegg eller avbestilling"}
            </h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              {isEn
                ? "This is a tailored group arrangement. If you need to adjust the date, time, duration, or cancel your booking, please contact us directly at post@krsvr.no or +47 40 82 83 02."
                : "Dette er et tilrettelagt gruppearrangement. Ønsker dere å endre dato, tidspunkt, varighet eller avbestille, ber vi dere ta kontakt direkte med oss på post@krsvr.no eller telefon +47 40 82 83 02."}
            </p>
          </div>
        </div>
      ) : isTooLate ? (
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-6 flex gap-4">
          <Info className="w-6 h-6 text-amber-500 shrink-0" />
          <div>
            <h3 className="text-lg font-medium text-amber-400 mb-2">
              {isEn ? "Too Late for Self-Service Time Changes" : "For sent å endre automatisk"}
            </h3>
            <p className="text-amber-200/80 mb-4">
              {isEn
                ? "There are less than 48 hours remaining before your scheduled session, so time changes or cancellations cannot be made automatically via this portal (per our terms and conditions)."
                : "Det er under 48 timer til bookingen din starter, og den kan derfor ikke endres eller kanselleres via denne portalen (ref. våre kjøpsvilkår)."}
            </p>
            <p className="text-amber-200/80">
              {isEn
                ? "Please contact us by phone (+47 40 82 83 02) or email (post@krsvr.no) if you have urgent changes."
                : "Vennligst kontakt oss på telefon eller e-post dersom du har akutte endringer."}
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 md:p-8 space-y-8">
          <h2 className="text-xl font-medium mb-4 border-b border-zinc-800 pb-4">
            {isEn ? "Change Time Slot or Experience" : "Endre Tidspunkt eller Opplevelse"}
          </h2>
          
          <div className="space-y-4">
            <h3 className="font-medium text-zinc-300">
              {isEn ? "1. Select Game / Experience" : "1. Velg Spill / Opplevelse"}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {experiences.map((rawExp) => {
                const exp = localizeExperience(rawExp, locale);
                return (
                  <button
                    key={exp.id}
                    onClick={() => setSelectedExperienceId(exp.id)}
                    className={`p-4 rounded-xl border text-left transition-all ${
                      selectedExperienceId === exp.id 
                        ? 'border-[#9C39FF] bg-[#9C39FF]/10' 
                        : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                    }`}
                  >
                    <p className="font-medium mb-1">{exp.name}</p>
                    <p className="text-xs text-zinc-500">{exp.shortDescription}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 pt-4">
            <h3 className="font-medium text-zinc-300">
              {isEn ? "2. Select New Date & Time" : "2. Velg Ny Dato og Tid"}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="w-full max-w-sm mx-auto">
                <Calendar
                  mode="single"
                  weekStartsOn={1}
                  selected={selectedDate}
                  onSelect={(date) => {
                    setSelectedDate(date);
                    setSelectedTime("");
                  }}
                  disabled={(date) => {
                    const dateString = format(date, "yyyy-MM-dd");
                    const isPast = date < new Date(new Date().setHours(0,0,0,0));
                    if (isPast) return true;
                    if (bookedDates.includes(dateString)) return false;
                    return getAvailableTimesForDate(dateString, settings).length === 0;
                  }}
                  className="rounded-xl border border-zinc-800 bg-zinc-950"
                />
              </div>

              <div>
                {selectedDate ? (
                  allDisplayTimes.length > 0 ? (
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                      {allDisplayTimes.map((time) => {
                        const isBooked = bookedTimesForDate.includes(time);
                        const isSelected = selectedTime === time;
                        const isLegacyCurrentTime = preserveOriginalTime && time === booking.time;
                        return (
                          <button
                            key={time}
                            disabled={isBooked}
                            onClick={() => setSelectedTime(time)}
                            className={`py-3 px-4 rounded-xl text-center transition-all border ${
                              isBooked 
                                ? 'opacity-30 cursor-not-allowed border-zinc-800 bg-zinc-950' 
                                : isSelected
                                  ? 'bg-[#9C39FF] text-white border-[#9C39FF]'
                                  : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-[#9C39FF]/50'
                            }`}
                          >
                            {time}{" "}
                            {isBooked ? (
                              <span className="text-[10px] block opacity-70">
                                {isEn ? "(Booked)" : "(Opptatt)"}
                              </span>
                            ) : isLegacyCurrentTime ? (
                              <span className="text-[10px] block opacity-80">
                                {isEn ? "(Current time)" : "(Nåværende tid)"}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-zinc-500 text-center py-10 bg-zinc-950 rounded-xl border border-zinc-800">
                      {isEn ? "No available times on this date." : "Ingen ledige tider på denne datoen."}
                    </p>
                  )
                ) : (
                  <p className="text-zinc-500 text-center py-10 bg-zinc-950 rounded-xl border border-zinc-800">
                    {isEn
                      ? "Please select a date in the calendar first to view available times."
                      : "Velg en dato i kalenderen først for å se ledige tider."}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-zinc-800 flex justify-end">
            <button
              onClick={handleUpdate}
              disabled={!selectedDate || !selectedTime || !selectedExperienceId || isUpdating}
              className="flex items-center gap-2 bg-[#9C39FF] text-white px-8 py-3 rounded-xl font-medium hover:bg-[#8b32e6] transition-colors disabled:opacity-50"
            >
              {isUpdating ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isEn ? (
                "Confirm New Time Slot"
              ) : (
                "Bekreft Nytt Tidspunkt"
              )}
            </button>
          </div>
        </div>
      )}

      {!isManualArrangement && !isTooLate && (
        <div className="text-center pt-10">
          <button 
            onClick={handleCancel}
            disabled={isCancelling}
            className="text-sm text-zinc-500 hover:text-red-400 transition-colors underline"
          >
            {isCancelling
              ? isEn
                ? "Cancelling..."
                : "Kansellerer..."
              : isEn
              ? "Would you rather cancel your booking? Click here."
              : "Ønsker du heller å kansellere bookingen? Klikk her."}
          </button>
        </div>
      )}
    </div>
  );
}
