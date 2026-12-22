"use client";

import { useState, useMemo } from "react";
import { format, isSameDay } from "date-fns";
import { getAvailableTimesForDate } from "@/lib/opening-hours";
import { nb as dfNb } from "date-fns/locale";
import { nb as rdpNb, enUS as rdpEnUS } from "react-day-picker/locale";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTrigger, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Loader2, CheckCircle2, ChevronRight, ChevronLeft, Clock, Trophy, ArrowRight, Users, Crosshair, Sparkles } from "lucide-react";

import { useBookingFlow } from "@/hooks/useBookingFlow";
import { getLanguageInfo } from "@/lib/languages";
import { toApproxEur } from "@/lib/currency";
import { isTacticalArenaExperience } from "@/lib/tactical-arena";
import { formatBookingTimeRange } from "@/lib/booking-duration";
import { buildBookingDaySchedule, isTournamentActionable } from "@/lib/tournaments";
import {
  NYTTARS_LOUNGE_AGE_LIMIT,
  NYTTARS_LOUNGE_DATE,
  NYTTARS_LOUNGE_END_TIME,
  NYTTARS_LOUNGE_MAX_PLAYERS,
  NYTTARS_LOUNGE_MIN_PLAYERS,
  NYTTARS_LOUNGE_TIME,
  NYTTARS_LOUNGE_TOTAL_PRICE,
} from "@/lib/nyttars-lounge";
import TacticalSquadEditor from "@/components/TacticalSquadEditor";

const ENGLISH_TERMS_SUMMARY = `Terms & Conditions – KRS VR Arena AS

1. Booking & Capacity
Your booking reserves a 90-minute experience in the arena (including briefing, equipment setup, gameplay, and lounge time). You may adjust your player count and player names up until arrival, within the maximum capacity of your chosen experience.

2. Payment
You can pay on arrival in the arena by card (Visa, Mastercard, Apple Pay, Google Pay) or online in advance via Vipps (for Norwegian Vipps users). All prices include VAT.

3. Cancellation & Rescheduling
Cancellations or rescheduling must be made at least 48 hours prior to the booked start time via the 'Manage Booking' link in your confirmation email or by contacting post@krsvr.no / +47 40 82 83 02.

4. Arrival & Safety
Please arrive on time so you do not lose any game time. Participants must follow instructions given by the gamemaster. We use high-value VR equipment; visibly or heavily intoxicated individuals may be denied VR gameplay. Minimum age is 8 years (18+ for Zombie Shooter).`;

export default function BookingFlow({ locale = "no" }: { locale?: "no" | "en" }) {
  const isEn = locale === "en";
  const {
    step, setStep, experiences, settings, loading,
    selectedDate, setSelectedDate, selectedTime, setSelectedTime,
    players, setPlayers, playerNames, setPlayerNames, playerTeams, setPlayerTeams, selectedExperience, setSelectedExperience,
    filterType, setFilterType,
    firstName, setFirstName, lastName, setLastName, email, setEmail, phone, setPhone,
    customerNote, setCustomerNote,
    acceptedTerms, setAcceptedTerms, acceptedNewsletter, setAcceptedNewsletter,
    paymentType, setPaymentType, isSubmitting, bookingComplete,
    discountCodeInput, setDiscountCodeInput, appliedDiscount, validatingDiscount,
    discountError, discountMessage,
    giftCardCodeInput, setGiftCardCodeInput, appliedGiftCard, validatingGiftCard,
    giftCardError, giftCardMessage, handleApplyGiftCard, handleRemoveGiftCard,
    giftCardDeduction, priceAfterDiscount,
    bookedTimes, loadingTimes, availableTimes, bookedDates,
    tournamentDates, tournamentsForSelectedDate, nyttarsLoungeStatus,
    isVippsTest, pricePerPerson, rawTotalPrice, totalPrice, amountToPay,
    handleApplyDiscount, handleNext, handleBack, handleSubmit
  } = useBookingFlow(locale);

  const [showSameDayWarning, setShowSameDayWarning] = useState(false);

  const showNyttarsLoungeInCalendar = Boolean(
    nyttarsLoungeStatus?.isVisibleInCalendar
  );
  const selectedIsNyttarsEve = Boolean(
    showNyttarsLoungeInCalendar &&
      selectedDate &&
      format(selectedDate, "yyyy-MM-dd") === NYTTARS_LOUNGE_DATE
  );

  const tournamentDateObjects = useMemo(
    () =>
      tournamentDates
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .map((d) => {
          const [y, m, day] = d.split("-").map(Number);
          return new Date(y, m - 1, day);
        }),
    [tournamentDates]
  );

  const nyttarsLoungeDateObjects = useMemo(
    () => (showNyttarsLoungeInCalendar ? [new Date(2026, 11, 31)] : []),
    [showNyttarsLoungeInCalendar]
  );

  const daySchedule = useMemo(() => {
    const base = buildBookingDaySchedule(
      availableTimes,
      bookedTimes,
      tournamentsForSelectedDate
    );
    if (!selectedIsNyttarsEve) return base;
    // Replace 21:00 and later slots on New Year's Eve with the exclusive Nyttårslounge card (keep 19:30!)
    return base.filter((item) => item.sortMinutes < 21 * 60);
  }, [availableTimes, bookedTimes, tournamentsForSelectedDate, selectedIsNyttarsEve]);

  const onNextClick = () => {
    if (step === 1 && selectedDate && selectedTime) {
      const isToday = isSameDay(selectedDate, new Date());
      if (isToday) {
        setShowSameDayWarning(true);
        return;
      }
    }
    handleNext();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-white/50" />
      </div>
    );
  }

  if (bookingComplete) {
    return (
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-md mx-auto text-center py-20"
      >
        <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-green-500" />
        </div>
        <h2 className="text-3xl font-light mb-4">{isEn ? "Booking Confirmed" : "Booking Bekreftet"}</h2>
        <p className="text-zinc-300 mb-8">
          {isEn
            ? `Thank you, ${firstName}. Your VR experience is booked for ${selectedDate ? format(selectedDate, "MMMM do, yyyy") : ""} at ${selectedTime}. We have sent a confirmation email to ${email}.`
            : `Takk, ${firstName}. VR-opplevelsen er booket ${selectedDate ? format(selectedDate, "d. MMMM yyyy", { locale: dfNb }) : ""} kl. ${selectedTime}. Vi har sendt bekreftelse til ${email}.`}
        </p>
        <Button onClick={() => window.location.reload()} variant="outline" className="rounded-full border-zinc-700 hover:bg-zinc-800">
          {isEn ? "Make another booking" : "Book en ny"}
        </Button>
      </motion.div>
    );
  }

  const translateCategory = (cat: string) => {
    if (!isEn) return cat === "All" ? "Alle" : cat;
    if (cat === "All") return "All";
    if (cat === "Familie") return "Family";
    if (cat === "Action Strategi") return "Action & Strategy";
    return cat;
  };

  return (
    <div className="max-w-4xl mx-auto">
      {/* Progress Indicator */}
      <div className="flex items-center justify-between mb-12 relative">
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-[1px] bg-zinc-800 -z-10" />
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div 
            key={i}
            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors duration-500 ${
              step >= i ? "bg-[#9C39FF] text-white shadow-[0_0_15px_rgba(156,57,255,0.5)]" : "bg-zinc-900 text-zinc-500 border border-zinc-800"
            }`}
          >
            {i}
          </div>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3 }}
          className="glass-panel rounded-3xl p-6 md:p-10"
        >
          {/* STEP 1: Date & Time */}
          {step === 1 && (
            <div className="space-y-8">
              <div>
                <h2 className="text-3xl font-light tracking-tight mb-2">
                  {isEn ? "Select Date & Time" : "Velg dato & tid"}
                </h2>
                <p className="text-zinc-400">
                  {isEn ? "Choose when you would like to visit KRS VR Arena." : "Velg når dere vil besøke KRS VR Arena."}
                </p>
              </div>
              
              <div className="bg-[#9C39FF]/10 border border-[#9C39FF]/20 rounded-2xl p-4 md:p-5 text-sm text-zinc-300 space-y-3">
                {isEn ? (
                  <>
                    <p>
                      <strong>For groups of 2–10 players:</strong> <br />
                      Book directly using the calendar below (90-minute total experience). No upfront payment required — pay by card on arrival.
                    </p>
                    <p>
                      <strong>For larger groups (10–64 players):</strong> <br />
                      Explore our <Link href="/en/events" className="underline text-[#c48fff] hover:text-white">Group & Corporate Events</Link> or send a request via our <Link href="/en/contact" className="underline text-[#c48fff] hover:text-white">contact form</Link>.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>For små grupper (2-10 personer):</strong> <br />Bruk bookingmodulen under.
                    </p>
                    <p>
                      <strong>For større grupper (10-64 personer):</strong> <br />Utforsk våre arrangementssider og reserver via kontaktskjema.
                    </p>
                  </>
                )}
              </div>
              
              <div className="grid grid-cols-1 gap-10">
                <div className="w-full">
                  <Calendar
                    mode="single"
                    weekStartsOn={1}
                    locale={isEn ? rdpEnUS : rdpNb}
                    selected={selectedDate}
                    onSelect={(date) => {
                      setSelectedDate(date);
                      setSelectedTime("");
                    }}
                    modifiers={
                      tournamentDateObjects.length > 0 ||
                      nyttarsLoungeDateObjects.length > 0
                        ? {
                            ...(tournamentDateObjects.length > 0
                              ? { tournament: tournamentDateObjects }
                              : {}),
                            ...(nyttarsLoungeDateObjects.length > 0
                              ? { nyttarsLounge: nyttarsLoungeDateObjects }
                              : {}),
                          }
                        : undefined
                    }
                    modifiersClassNames={
                      tournamentDateObjects.length > 0 ||
                      nyttarsLoungeDateObjects.length > 0
                        ? {
                            ...(tournamentDateObjects.length > 0
                              ? {
                                  tournament:
                                    "after:content-[''] after:absolute after:bottom-1 after:left-1/2 after:-translate-x-1/2 after:w-1.5 after:h-1.5 after:rounded-full after:bg-[#c48fff] after:pointer-events-none after:z-20 [&[data-selected=true]]:after:bg-white",
                                }
                              : {}),
                            ...(nyttarsLoungeDateObjects.length > 0
                              ? {
                                  nyttarsLounge:
                                    "after:content-[''] after:absolute after:bottom-1 after:left-1/2 after:-translate-x-1/2 after:w-1.5 after:h-1.5 after:rounded-full after:bg-[#F7D774] after:shadow-[0_0_6px_rgba(247,215,116,0.9)] after:pointer-events-none after:z-20 [&[data-selected=true]]:after:bg-white",
                                }
                              : {}),
                          }
                        : undefined
                    }
                    disabled={(date) => {
                      const dateString = format(date, "yyyy-MM-dd");
                      const isPast = date < new Date(new Date().setHours(0,0,0,0));
                      if (isPast) return true;

                      if (showNyttarsLoungeInCalendar && dateString === NYTTARS_LOUNGE_DATE) return false;
                      if (tournamentDates.includes(dateString)) return false;
                      if (bookedDates.includes(dateString)) return false;

                      return getAvailableTimesForDate(dateString, settings).length === 0;
                    }}
                    className="rounded-2xl border border-zinc-800 p-4 bg-zinc-950 w-full mx-auto"
                  />
                  {(tournamentDateObjects.length > 0 ||
                    nyttarsLoungeDateObjects.length > 0) && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-xs text-zinc-400">
                      {tournamentDateObjects.length > 0 && (
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="inline-block w-2 h-2 rounded-full bg-[#c48fff]"
                          />
                          <span>
                            {isEn
                              ? "Date with open tournament"
                              : "Dag med åpen turnering"}
                          </span>
                        </span>
                      )}
                      {nyttarsLoungeDateObjects.length > 0 && (
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="inline-block w-2 h-2 rounded-full bg-[#F7D774] shadow-[0_0_6px_rgba(247,215,116,0.75)]"
                          />
                          <span className="text-[#F7D774]/90">
                            {isEn
                              ? "New Year's Lounge (Dec 31)"
                              : "Nyttårslounge (31. des)"}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
                
                <div>
                  <h3 className="text-lg font-medium mb-4 flex items-center gap-2">
                    <Clock className="w-5 h-5 text-zinc-400" />
                    {isEn ? "Available Times" : "Ledige tider"}
                  </h3>
                  {selectedDate ? (
                    loadingTimes ? (
                      <div className="flex items-center justify-center py-8">
                        <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />
                      </div>
                    ) : (daySchedule.length > 0 || selectedIsNyttarsEve) ? (
                      <div className="grid grid-cols-2 gap-3">
                        {daySchedule.map((item) => {
                          if (item.kind === "slot") {
                            const { time: timeStr, isBooked } = item;
                            return (
                              <button
                                key={`slot-${timeStr}`}
                                onClick={() => !isBooked && setSelectedTime(timeStr)}
                                disabled={isBooked}
                                className={`py-3 px-4 rounded-xl border text-sm font-medium transition-all ${
                                  isBooked
                                    ? "bg-zinc-900/60 border-zinc-800/80 text-zinc-400 line-through decoration-zinc-500 cursor-not-allowed"
                                    : selectedTime === timeStr
                                      ? "bg-[#9C39FF] text-white border-[#9C39FF] shadow-[0_0_15px_rgba(156,57,255,0.3)]"
                                      : "border-zinc-800 hover:border-zinc-600 text-zinc-300"
                                }`}
                              >
                                {timeStr} {isBooked && (isEn ? "(Booked)" : "(Booket)")}
                              </button>
                            );
                          }

                          const t = item.tournament;
                          const actionable = isTournamentActionable(t);
                          const timeRange = formatBookingTimeRange(t.time, t.duration);
                          const vsLabel =
                            t.minPlayersPerTeam === t.maxPlayersPerTeam &&
                            t.minPlayersPerTeam >= 1 &&
                            t.minPlayersPerTeam <= 5
                              ? `${t.minPlayersPerTeam} vs ${t.minPlayersPerTeam}`
                              : null;
                          const priceUnit =
                            t.pricingMode === "per_team"
                              ? isEn
                                ? "/team"
                                : "/lag"
                              : isEn
                                ? "/player"
                                : "/pers";
                          const badgeText = t.isFull
                            ? t.allowWaitlist
                              ? isEn
                                ? "Waitlist open"
                                : "Venteliste åpen"
                              : isEn
                                ? "Fully booked"
                                : "Fullbooket"
                            : isEn
                              ? `${t.spotsLeft} ${t.spotsLeft === 1 ? "spot" : "spots"} left`
                              : `Kun ${t.spotsLeft} ${t.spotsLeft === 1 ? "lagplass" : "lagplasser"} igjen`;
                          const badgeClass = t.isFull
                            ? t.allowWaitlist
                              ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                              : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                            : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30";

                          const cardBody = (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#c48fff] tabular-nums">
                                  <Trophy className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {isEn ? timeRange : `kl. ${timeRange}`}
                                  </span>
                                </span>
                                <span
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${badgeClass}`}
                                >
                                  {badgeText}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-end justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-white truncate">
                                    {t.title}
                                  </p>
                                  <p className="text-xs text-zinc-300 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 tabular-nums">
                                    {t.experienceName && (
                                      <span className="inline-flex items-center gap-1">
                                        <Crosshair
                                          className="w-3 h-3 text-[#c48fff]"
                                          strokeWidth={1.75}
                                        />
                                        {t.experienceName}
                                      </span>
                                    )}
                                    {vsLabel && (
                                      <span className="inline-flex items-center gap-1">
                                        <Users className="w-3 h-3 text-[#c48fff]" />
                                        {vsLabel}
                                      </span>
                                    )}
                                    <span>
                                      {t.priceAmount.toLocaleString("nb-NO")} kr
                                      {priceUnit}
                                    </span>
                                  </p>
                                </div>
                                {actionable && (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#c48fff] group-hover:text-white transition-colors shrink-0">
                                    <span>
                                      {t.isFull && t.allowWaitlist
                                        ? isEn
                                          ? "Join waitlist"
                                          : "Sett på venteliste"
                                        : isEn
                                          ? "Register team"
                                          : "Meld på lag"}
                                    </span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </span>
                                )}
                              </div>
                            </div>
                          );

                          if (!actionable) {
                            return (
                              <div
                                key={`tournament-${t.id}`}
                                className="col-span-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 text-left opacity-75"
                              >
                                {cardBody}
                              </div>
                            );
                          }

                          return (
                            <Link
                              key={`tournament-${t.id}`}
                              href={`/turnering/${t.slug}`}
                              className="group col-span-2 block rounded-xl border border-[#9C39FF]/45 bg-[#9C39FF]/12 hover:bg-[#9C39FF]/20 hover:border-[#c48fff]/75 p-3.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9C39FF]"
                            >
                              {cardBody}
                            </Link>
                          );
                        })}
                        {selectedIsNyttarsEve && nyttarsLoungeStatus && (
                          <Link
                            href="/nyttars-lounge"
                            className="group col-span-2 block rounded-xl border border-[#F7D774]/55 bg-gradient-to-br from-[#F7D774]/18 via-[#B8860B]/12 to-zinc-950/90 hover:border-[#F7D774] hover:from-[#F7D774]/24 p-4 text-left transition-all shadow-[0_0_24px_rgba(247,215,116,0.12)] hover:shadow-[0_0_32px_rgba(247,215,116,0.22)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F7D774]"
                          >
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F7D774] tabular-nums">
                                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {isEn
                                      ? `${NYTTARS_LOUNGE_TIME}–${NYTTARS_LOUNGE_END_TIME}`
                                      : `kl. ${NYTTARS_LOUNGE_TIME}–${NYTTARS_LOUNGE_END_TIME}`}
                                  </span>
                                </span>
                                <span
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                                    nyttarsLoungeStatus.isSoldOut
                                      ? "bg-amber-500/15 text-amber-200 border-amber-400/35"
                                      : nyttarsLoungeStatus.isPastDeadline
                                        ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                                        : "bg-[#F7D774]/20 text-[#FFF3C4] border-[#F7D774]/45"
                                  }`}
                                >
                                  {nyttarsLoungeStatus.isSoldOut
                                    ? isEn
                                      ? "Reserved · Waitlist"
                                      : "Utsolgt · Venteliste"
                                    : nyttarsLoungeStatus.isPastDeadline
                                      ? isEn
                                        ? "Deadline passed"
                                        : "Frist utløpt"
                                      : isEn
                                        ? "Available"
                                        : "Ledig"}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-end justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-white">
                                    {isEn
                                      ? "New Year's Lounge — Private arcade rental"
                                      : "Nyttårslounge — Privat leie av hele arkaden"}
                                  </p>
                                  <p className="text-xs text-amber-100/80 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 tabular-nums">
                                    <span>
                                      {NYTTARS_LOUNGE_MIN_PLAYERS}–{NYTTARS_LOUNGE_MAX_PLAYERS}{" "}
                                      {isEn ? "guests" : "personer"}
                                    </span>
                                    <span>{NYTTARS_LOUNGE_AGE_LIMIT}</span>
                                    <span className="font-medium text-[#F7D774]">
                                      {NYTTARS_LOUNGE_TOTAL_PRICE.toLocaleString("nb-NO")} kr
                                    </span>
                                  </p>
                                </div>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F7D774] group-hover:text-white transition-colors shrink-0">
                                  <span>
                                    {nyttarsLoungeStatus.isSoldOut
                                      ? isEn
                                        ? "Join waitlist"
                                        : "Sett på venteliste"
                                      : isEn
                                        ? "Details & reserve"
                                        : "Se detaljer & reserver"}
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </span>
                              </div>
                            </div>
                          </Link>
                        )}
                      </div>
                    ) : (
                      <p className="text-zinc-400 text-sm">
                        {isEn ? "No available time slots on this date." : "Ingen ledige tider på denne datoen."}
                      </p>
                    )
                  ) : (
                    <p className="text-zinc-400 text-sm">
                      {isEn ? "Please select a date in the calendar first." : "Vennligst velg en dato først."}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Group Size */}
          {step === 2 && (
            <div className="space-y-8 text-center max-w-lg mx-auto">
              <div>
                <h2 className="text-3xl font-light tracking-tight mb-2">
                  {isEn ? "Number of Players" : "Gruppestørrelse"}
                </h2>
                <p className="text-zinc-400">
                  {isEn ? "How many people will be playing?" : "Hvor mange skal spille?"}
                </p>
              </div>
              
              <div className="flex items-center justify-center gap-6 mb-8">
                <button 
                  onClick={() => setPlayers(Math.max(2, players - 1))}
                  className="w-12 h-12 rounded-full border border-zinc-700 flex items-center justify-center hover:bg-zinc-800 transition-colors"
                >
                  -
                </button>
                <div className="text-6xl font-light w-24">{players}</div>
                <button 
                  onClick={() => setPlayers(Math.min(12, players + 1))}
                  className="w-12 h-12 rounded-full border border-zinc-700 flex items-center justify-center hover:bg-zinc-800 transition-colors"
                >
                  +
                </button>
              </div>

              {players > 10 && (
                <div className="bg-zinc-900/80 border border-zinc-700/80 rounded-2xl p-4 text-sm text-zinc-200 max-w-md mx-auto">
                  {isEn ? (
                    <p>
                      <strong>11–12 players:</strong> Self-service online booking for 11–12 players applies exclusively to{" "}
                      <strong>Tactical Arena</strong> (up to 10 play simultaneously with smooth rotation).
                    </p>
                  ) : (
                    <p>
                      <strong>11–12 spillere:</strong> Selvbetjent nettbooking for 11–12 personer gjelder kun{" "}
                      <strong>Tactical Arena</strong> (opptil 10 spiller samtidig med rullering).
                    </p>
                  )}
                </div>
              )}

              <div className="bg-zinc-900/50 border border-[#9C39FF]/20 rounded-2xl p-6 text-center max-w-sm mx-auto mb-8 shadow-[0_0_15px_rgba(156,57,255,0.05)]">
                <div className="text-4xl font-medium text-white mb-1">
                  {pricePerPerson} {isEn ? "NOK" : "kr"}{" "}
                  <span className="text-base font-normal text-zinc-400">
                    {isEn ? "per person" : "per pers"}
                  </span>
                </div>
                {isEn && (
                  <div className="text-xs text-[#c48fff] mb-2">
                    approx. €{toApproxEur(pricePerPerson)} per person
                  </div>
                )}
                <div className="text-sm text-zinc-400 font-medium">
                  {isEn
                    ? `Total for ${players} players: ${pricePerPerson * players} NOK (approx. €${toApproxEur(pricePerPerson * players)})`
                    : `Total for ${players}: ${pricePerPerson * players} kr`}
                </div>
              </div>
              
              <div className="bg-[#9C39FF]/10 border border-[#9C39FF]/20 rounded-2xl p-4 md:p-5 text-sm text-zinc-300 space-y-3 text-left">
                {isEn ? (
                  <>
                    <p>Price per person decreases automatically for larger groups.</p>
                    <p>
                      <strong>Flexible group size:</strong> You can adjust the number of players right up until arrival. Please check the maximum player limit on your chosen game before arrival.
                    </p>
                    <p className="text-zinc-400">
                      <strong>Larger group than a game&apos;s max capacity?</strong>{" "}
                      <Link href="/en/contact" className="text-white underline underline-offset-2 hover:text-[#c48fff]">
                        Get in touch with us
                      </Link>{" "}
                      to arrange a manual booking with tournament-style rotation, where our gamemaster can recommend a duration tailored to the game and your group size.
                    </p>
                  </>
                ) : (
                  <>
                    <p>Prisene er per person og synker for større grupper.</p>
                    <p><strong>Merk:</strong> Du kan justere antall personer helt frem til spillet starter. Vennligst sjekk maks kapasitet på spillet dere velger før ankomst.</p>
                    <p className="text-zinc-400">
                      <strong>Er dere flere enn maks antall på spillet?</strong>{" "}
                      <Link href="/kontakt" className="text-white underline underline-offset-2 hover:text-[#c48fff]">
                        Ta kontakt med oss
                      </Link>{" "}
                      for å sette opp en manuell booking med rullering i turneringsformat, så foreslår vår spillvert en varighet som passer spillet og gruppestørrelsen.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: VR Experience */}
          {step === 3 && (
            <div className="space-y-8">
              <div>
                <h2 className="text-3xl font-light tracking-tight mb-2">
                  {isEn ? "Choose Your VR Experience" : "Velg VR Opplevelse"}
                </h2>
                <p className="text-zinc-400">
                  {isEn ? "Select a VR adventure for your group." : "Velg VR-eventyr for gruppen."}
                </p>
              </div>
              
              {/* Filter */}
              {experiences.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {["All", ...Array.from(new Set(experiences.map(e => e.type)))].map((type) => (
                    <button
                      key={type}
                      onClick={() => setFilterType(type)}
                      className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                        filterType === type 
                          ? "bg-[#9C39FF] text-white shadow-[0_0_10px_rgba(156,57,255,0.3)] border border-[#9C39FF]" 
                          : "bg-zinc-900/50 text-zinc-400 hover:bg-zinc-800 border border-zinc-800 hover:text-zinc-200"
                      }`}
                    >
                      {translateCategory(type)}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-10">
                {Array.from(new Set(
                  experiences
                    .filter(e => e.maxPlayers >= players)
                    .filter(e => filterType === "All" || e.type === filterType)
                    .map(e => e.type)
                )).map(category => (
                  <div key={category} className="space-y-5">
                    {/* Category Heading */}
                    <div className="border-b border-zinc-800/80 pb-2.5 pt-2">
                      <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-zinc-300">
                        {translateCategory(category)}
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-6">
                      {experiences
                        .filter(e => e.maxPlayers >= players)
                        .filter(e => e.type === category)
                        .map((exp) => (
                        <Card 
                          key={exp.id} 
                          className={`bg-transparent border cursor-pointer transition-all overflow-hidden ${
                            selectedExperience?.id === exp.id 
                              ? "border-[#9C39FF] ring-1 ring-[#9C39FF] shadow-[0_0_20px_rgba(156,57,255,0.15)]" 
                              : "border-zinc-800 hover:border-zinc-600"
                          }`}
                          onClick={() => setSelectedExperience(exp)}
                        >
                          <div className="relative h-48 w-full bg-zinc-950">
                            <Image src={exp.picture} alt={exp.name} fill className="object-cover" />
                            {exp.isNew && (
                              <div className="absolute top-3 left-3 bg-[#19EB5B] px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider text-black shadow-md">
                                {isEn ? "New" : "Nyhet"}
                              </div>
                            )}
                            <div className="absolute top-3 right-3 bg-[#9C39FF] px-3 py-1 rounded-full text-xs font-medium text-white shadow-md">
                              {exp.displayType || translateCategory(exp.type)}
                            </div>
                          </div>
                          <CardContent className="p-5">
                            <h3 className="text-xl font-medium mb-2">{exp.name}</h3>
                            <p className="text-zinc-400 text-sm mb-4 line-clamp-3 leading-relaxed">{exp.shortDescription}</p>
                            
                            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                              <span className="bg-zinc-900 px-2.5 py-1 rounded border border-zinc-800">{exp.duration || "90 min"}</span>
                              {exp.age && (
                                <span className="bg-zinc-900 px-2.5 py-1 rounded border border-zinc-800">
                                  {isEn ? `Age ${exp.age.replace("+", "")}+` : `Fra ${exp.age} år`}
                                </span>
                              )}
                              <span className="bg-zinc-900 px-2.5 py-1 rounded border border-zinc-800">
                                {isEn ? `Max ${exp.maxPlayers} players` : `Maks ${exp.maxPlayers} spillere`}
                              </span>
                              {exp.jumpScare && (
                                <span className="bg-zinc-900 px-2.5 py-1 rounded border border-zinc-800">Jump Scare</span>
                              )}
                              {exp.languages && exp.languages.length > 0 && (
                                <span
                                  className="text-zinc-400 inline-flex items-center gap-1 ml-0.5"
                                  title={`${isEn ? "Available languages" : "Tilgjengelige språk"}: ${exp.languages.join(", ")}`}
                                >
                                  🌐 {exp.languages.map((l: string) => getLanguageInfo(l).flag).join(" ")}
                                </span>
                              )}
                            </div>
                            
                            <div className="mt-5 pt-4 border-t border-zinc-800 flex justify-end">
                              <Button 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedExperience(exp);
                                    setStep(4);
                                }}
                                className="bg-[#9C39FF] hover:bg-[#8A2BE2] text-white px-7 rounded-full transition-colors"
                              >
                                {isEn ? "Select & Continue" : "Book nå"}
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {experiences
                .filter(e => e.maxPlayers >= players)
                .filter(e => filterType === "All" || e.type === filterType)
                .length === 0 && (
                <div className="text-center py-10 text-zinc-400 bg-zinc-900/30 rounded-2xl border border-zinc-800/50">
                  {isEn
                    ? `No experiences available for ${players} players with the selected filter.`
                    : `Ingen opplevelser tilgjengelig for ${players} personer med valgt filter.`}
                </div>
              )}

              <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 md:p-5 text-sm text-zinc-300">
                {isEn ? (
                  <p>
                    <strong>More people than a game&apos;s max capacity?</strong>{" "}
                    <Link href="/en/contact" className="text-white underline underline-offset-2 hover:text-[#c48fff]">
                      Contact us
                    </Link>{" "}
                    for a manual booking where players rotate in a tournament format and our gamemaster recommends a duration tailored to the game and group size.
                  </p>
                ) : (
                  <p>
                    <strong>Flere deltakere enn spillets makskapasitet?</strong>{" "}
                    <Link href="/kontakt" className="text-white underline underline-offset-2 hover:text-[#c48fff]">
                      Ta kontakt med oss
                    </Link>{" "}
                    for å sette opp en manuell booking der dere rullerer i turneringsformat og vår spillvert foreslår en varighet tilpasset spillet og gruppen.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Personal Info */}
          {step === 4 && (
            <div className={`space-y-8 mx-auto ${isTacticalArenaExperience(selectedExperience) ? "max-w-xl" : "max-w-md"}`}>
              <div>
                <h2 className="text-3xl font-light tracking-tight mb-2">
                  {isEn ? "Your Contact Details" : "Dine opplysninger"}
                </h2>
                <p className="text-zinc-400">
                  {isEn ? "Who is making this booking?" : "Hvem står på bookingen?"}
                </p>
              </div>
              
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="firstName" className="text-zinc-300">
                      {isEn ? "First Name" : "Fornavn"}
                    </Label>
                    <Input 
                      id="firstName" 
                      autoComplete="given-name"
                      value={firstName} 
                      onChange={(e) => setFirstName(e.target.value)} 
                      className="bg-zinc-900 border-zinc-800 focus-visible:ring-zinc-700"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lastName" className="text-zinc-300">
                      {isEn ? "Last Name" : "Etternavn"}
                    </Label>
                    <Input 
                      id="lastName" 
                      autoComplete="family-name"
                      value={lastName} 
                      onChange={(e) => setLastName(e.target.value)} 
                      className="bg-zinc-900 border-zinc-800 focus-visible:ring-zinc-700"
                    />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-zinc-300">
                    {isEn ? "Email Address" : "E-postadresse"}
                  </Label>
                  <Input 
                    id="email" 
                    type="email" 
                    autoComplete="email"
                    value={email} 
                    onChange={(e) => setEmail(e.target.value)} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-zinc-700"
                  />
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="phone" className="text-zinc-300">
                    {isEn ? "Mobile Phone (incl. country code)" : "Telefonnummer"}
                  </Label>
                  <Input 
                    id="phone" 
                    type="tel" 
                    autoComplete="tel"
                    placeholder={isEn ? "+49 / +31 / +47 ..." : "+47 "}
                    value={phone} 
                    onChange={(e) => setPhone(e.target.value)} 
                    className="bg-zinc-900 border-zinc-800 focus-visible:ring-zinc-700"
                  />
                </div>
              </div>

              <div className="mt-8 space-y-4">
                <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                  <h3 className="text-lg font-medium text-white mb-2">
                    {isEn ? "Who will be playing? (Optional)" : "Hvem skal spille?"}
                  </h3>
                  <p className="text-sm text-zinc-400 mb-4">
                    {isTacticalArenaExperience(selectedExperience)
                      ? isEn
                        ? "Enter first names and divide players into 2 or 3 teams (or let the computer randomize teams for you). You can also customize team names or update this later."
                        : "Fyll inn fornavn og fordel spillerne på 2 eller 3 lag – eller la datamaskinen trekke tilfeldige lag. Du kan også endre lagnavn eller oppdatere dette senere."
                      : isEn
                      ? "For faster equipment setup in the arena, feel free to enter the first names of the players. You can also add or update names later via the link in your confirmation email."
                      : "For raskere kalibrering i arenaen, ber vi deg fylle inn fornavnet på spillerne. Er ikke alle navnene klare enda? Ikke noe problem – du kan gjerne bare skrive inn et tall (f.eks. \"3\")."}
                  </p>
                  {isTacticalArenaExperience(selectedExperience) ? (
                    <TacticalSquadEditor
                      variant="public"
                      locale={locale}
                      players={players}
                      playerNames={playerNames}
                      onPlayerNamesChange={setPlayerNames}
                      playerTeams={playerTeams}
                      onPlayerTeamsChange={setPlayerTeams}
                      leadBookerFirstName={firstName}
                    />
                  ) : (
                    <div className="space-y-3">
                      {Array.from({ length: players }).map((_, i) => (
                        <div key={i} className="flex items-center gap-3">
                          <Label className="text-zinc-500 w-20">
                            {isEn ? `Player ${i + 1}` : `Spiller ${i + 1}`}
                          </Label>
                          <Input
                            placeholder={isEn ? "First name" : "Fornavn"}
                            value={playerNames[i] || ""}
                            onChange={(e) => {
                              const newNames = [...playerNames];
                              newNames[i] = e.target.value;
                              setPlayerNames(newNames);
                            }}
                            className="flex-1 bg-zinc-950 border-zinc-800 focus-visible:ring-zinc-700 text-base sm:text-sm h-9"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-8 space-y-2">
                <Label htmlFor="customerNote" className="text-zinc-300">
                  {isEn ? "Comment or note for our gamemaster (optional)" : "Kommentar til bookingen (valgfritt)"}
                </Label>
                <p className="text-sm text-zinc-400 mb-2">
                  {isEn
                    ? "Feel free to share the approximate age range, preferred language (English/German/Norwegian), or VR experience level of your group so our gamemaster can tailor your session."
                    : "Fortell oss gjerne litt om aldersspredningen og erfaringsnivået i gruppa (f.eks. om dere er erfarne gamere eller helt nybegynnere). Våre opplevelser er designet for å passe absolutt alle, men med litt info på forhånd kan vi tilpasse servicen og gi dere en enda bedre opplevelse!"}
                </p>
                <textarea
                  id="customerNote"
                  placeholder={
                    isEn
                      ? "Tell us briefly about your group, preferred language, or any special wishes..."
                      : "Skriv litt om gruppa, erfaringsnivå, eller andre beskjeder til oss..."
                  }
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  className="flex min-h-[80px] w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm ring-offset-background placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 text-white mt-2"
                />
              </div>
            </div>
          )}

          {/* STEP 5: Terms */}
          {step === 5 && (
            <div className="space-y-8 max-w-md mx-auto">
              <div>
                <h2 className="text-3xl font-light tracking-tight mb-2">
                  {isEn ? "Almost Done" : "Nesten ferdig"}
                </h2>
                <p className="text-zinc-400">
                  {isEn ? "Please review and accept our booking terms." : "Vennligst se over våre vilkår."}
                </p>
              </div>
              
              <div className="space-y-6">
                <div className="flex items-start space-x-3 bg-zinc-900 p-4 rounded-xl border border-zinc-800">
                  <Checkbox 
                    id="terms" 
                    checked={acceptedTerms} 
                    onCheckedChange={(c) => setAcceptedTerms(c as boolean)} 
                    className="mt-1 border-zinc-600 data-[state=checked]:bg-[#9C39FF] data-[state=checked]:border-[#9C39FF] data-[state=checked]:text-white"
                  />
                  <div className="space-y-2 leading-none">
                    <Label htmlFor="terms" className="text-sm font-medium leading-relaxed">
                      {isEn
                        ? "I have read and accept the terms and conditions, including the cancellation policy."
                        : "Jeg har lest og aksepterer kjøpsvilkårene, inkludert avbestillingsregler."}
                    </Label>
                    <p className="text-xs text-zinc-400">
                      {isEn
                        ? "Free cancellation up to 48 hours before your scheduled start time."
                        : "Avbestilling må skje senest 48 timer før aktiviteten."}
                    </p>
                    <Dialog>
                      <DialogTrigger className="text-[#9C39FF] text-xs hover:underline outline-none text-left mt-1">
                        {isEn ? "Read full terms & conditions" : "Les fullstendige vilkår"}
                      </DialogTrigger>
                      <DialogContent className="sm:max-w-xl max-h-[80vh] overflow-y-auto">
                        <DialogHeader tabIndex={-1} autoFocus className="outline-none">
                          <DialogTitle>{isEn ? "Terms & Conditions" : "Vilkår og betingelser"}</DialogTitle>
                        </DialogHeader>
                        <div className="mt-4 text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">
                          {isEn
                            ? ENGLISH_TERMS_SUMMARY
                            : settings?.termsContent || "Ingen vilkår tilgjengelig."}
                        </div>
                        <div className="mt-6 flex justify-between items-center pt-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              const dialog = e.currentTarget.closest('[role="dialog"]');
                              if (dialog) {
                                dialog.scrollTo({ top: 0, behavior: "smooth" });
                              }
                            }}
                            className="text-zinc-500 hover:text-white text-sm font-medium transition-colors outline-none"
                          >
                            {isEn ? "↑ Back to top" : "↑ Til toppen"}
                          </button>
                          <DialogClose className="bg-[#9C39FF] hover:bg-[#8b33e6] text-white py-2 px-6 rounded-lg text-sm font-medium transition-colors">
                            {isEn ? "Close" : "Lukk"}
                          </DialogClose>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>
                
                <div className="flex items-start space-x-3 bg-zinc-900 p-4 rounded-xl border border-zinc-800">
                  <Checkbox 
                    id="newsletter" 
                    checked={acceptedNewsletter} 
                    onCheckedChange={(c) => setAcceptedNewsletter(c as boolean)} 
                    className="mt-1 border-zinc-600 data-[state=checked]:bg-[#9C39FF] data-[state=checked]:border-[#9C39FF] data-[state=checked]:text-white"
                  />
                  <div className="space-y-1 leading-none">
                    <Label htmlFor="newsletter" className="text-sm font-medium leading-relaxed">
                      {isEn ? "Subscribe to our newsletter" : "Meld meg på nyhetsbrev"}
                    </Label>
                    <p className="text-xs text-zinc-400">
                      {isEn
                        ? "Receive occasional updates on new VR experiences and offers."
                        : "Få oppdateringer om nye VR-opplevelser og tilbud."}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 6: Checkout */}
          {step === 6 && (
            <div className="space-y-8 max-w-lg mx-auto">
              <div>
                <h2 className="text-3xl font-light tracking-tight mb-2">
                  {isEn ? "Confirm & Payment Option" : "Betaling"}
                </h2>
                <p className="text-zinc-400">
                  {isEn
                    ? "Review your booking and choose your preferred payment method."
                    : "Se over bookingen og velg betalingsmetode."}
                </p>
              </div>
              
              <div className="bg-zinc-900 rounded-2xl p-6 border border-zinc-800 space-y-4">
                <div className="flex justify-between items-center pb-4 border-b border-zinc-800">
                  <div>
                    <h3 className="font-medium">{selectedExperience?.name}</h3>
                    <p className="text-sm text-zinc-400">
                      {players} {isEn ? "Players" : "Spillere"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">{selectedDate && format(selectedDate, "MMM do")}</p>
                    <p className="text-sm text-zinc-400">{selectedTime}</p>
                  </div>
                </div>
                
                <div className="flex justify-between items-end text-lg">
                  <span className="text-zinc-300">{isEn ? "Total Price" : "Sum"}</span>
                  <div className="text-right">
                    <div className="text-sm text-zinc-500 line-through">
                      {(appliedDiscount || appliedGiftCard) && `${rawTotalPrice} NOK`}
                    </div>
                    <div className="font-medium text-white">
                      {pricePerPerson} NOK{" "}
                      <span className="text-sm font-normal text-zinc-400">
                        {isVippsTest ? (isEn ? "total" : "totalt") : "per person"}
                      </span>
                    </div>

                    {appliedGiftCard && (
                      <div className="text-xs text-emerald-400 mt-1 font-medium">
                        {isEn
                          ? `Gift card deduction: -${giftCardDeduction} NOK`
                          : `Gavekort trukket: -${giftCardDeduction} kr`}
                      </div>
                    )}

                    <div className="text-sm text-zinc-300 mt-1 font-semibold">
                      {isEn
                        ? totalPrice === 0
                          ? '0 NOK (Fully covered by gift card)'
                          : `To pay: ${totalPrice} NOK (approx. €${toApproxEur(totalPrice)})`
                        : totalPrice === 0
                        ? '0 kr (Fullt dekket av gavekort)'
                        : `Å betale: ${totalPrice} kr`}
                    </div>

                    {appliedGiftCard && appliedGiftCard.balance > giftCardDeduction && (
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {isEn
                          ? `Remaining on card after booking: ${appliedGiftCard.balance - giftCardDeduction} NOK`
                          : `Gjenstående saldo på gavekortet etter booking: ${appliedGiftCard.balance - giftCardDeduction} kr`}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Discount Code Section */}
              <div className="bg-zinc-900 rounded-2xl p-6 border border-zinc-800 space-y-4">
                <Label htmlFor="discount" className="text-zinc-300">
                  {isEn ? "Do you have a promo / discount code?" : "Har du en rabattkode?"}
                </Label>
                <div className="flex space-x-2">
                  <Input 
                    id="discount"
                    value={discountCodeInput}
                    onChange={(e) => setDiscountCodeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyDiscount();
                      }
                    }}
                    placeholder={isEn ? "Enter promo or gift card code" : "Skriv inn rabatt- eller gavekortkode"}
                    className="bg-zinc-950 border-zinc-800"
                    disabled={validatingDiscount}
                  />
                  <Button 
                    type="button"
                    onClick={handleApplyDiscount}
                    disabled={!discountCodeInput.trim() || validatingDiscount}
                    variant="secondary"
                    className="bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 cursor-pointer"
                  >
                    {validatingDiscount ? <Loader2 className="w-4 h-4 animate-spin" /> : isEn ? "Apply" : "Legg til"}
                  </Button>
                </div>
                {discountError && <p className="text-red-400 text-sm">{discountError}</p>}
                {discountMessage && <p className="text-green-400 text-sm">{discountMessage}</p>}
              </div>

              {/* Gift Card Section */}
              <div className="bg-zinc-900 rounded-2xl p-6 border border-zinc-800 space-y-4">
                <Label htmlFor="giftcard" className="text-zinc-300 flex items-center justify-between">
                  <span>{isEn ? "Do you have a gift card?" : "Har du et gavekort?"}</span>
                  {appliedGiftCard && (
                    <button
                      type="button"
                      onClick={handleRemoveGiftCard}
                      className="text-xs text-red-400 hover:underline cursor-pointer"
                    >
                      {isEn ? "Remove card" : "Fjern gavekort"}
                    </button>
                  )}
                </Label>
                {!appliedGiftCard ? (
                  <div className="flex space-x-2">
                    <Input 
                      id="giftcard"
                      value={giftCardCodeInput}
                      onChange={(e) => setGiftCardCodeInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyGiftCard();
                        }
                      }}
                      placeholder={isEn ? "e.g. KRS-7X29-M4PQ" : "f.eks. KRS-7X29-M4PQ"}
                      className="bg-zinc-950 border-zinc-800 uppercase font-mono"
                      disabled={validatingGiftCard}
                    />
                    <Button 
                      type="button"
                      onClick={handleApplyGiftCard}
                      disabled={!giftCardCodeInput.trim() || validatingGiftCard}
                      variant="secondary"
                      className="bg-[#9C39FF] hover:bg-[#8A30E0] text-white border border-[#9C39FF]/50 cursor-pointer"
                    >
                      {validatingGiftCard ? <Loader2 className="w-4 h-4 animate-spin" /> : isEn ? "Redeem" : "Bruk"}
                    </Button>
                  </div>
                ) : (
                  <div className="bg-zinc-950/80 border border-emerald-500/30 rounded-xl p-4 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-emerald-400 font-semibold uppercase tracking-wider">
                        {isEn ? "Applied Gift Card" : "Aktivt gavekort"}
                      </div>
                      <div className="text-base font-mono font-bold text-white tracking-wide">
                        {appliedGiftCard.code}
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5">
                        {isEn
                          ? `Available balance: ${appliedGiftCard.balance} NOK`
                          : `Tilgjengelig saldo: ${appliedGiftCard.balance} kr`}
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      -{giftCardDeduction} kr
                    </span>
                  </div>
                )}
                {giftCardError && <p className="text-red-400 text-sm">{giftCardError}</p>}
                {giftCardMessage && !giftCardError && <p className="text-emerald-400 text-sm">{giftCardMessage}</p>}
              </div>

              <div className="bg-zinc-900/50 rounded-xl p-4 text-sm text-zinc-300 border border-zinc-800">
                <p>
                  {isEn
                    ? "Note: You can adjust your player count and player list right up until arrival. Please arrive on time so you do not lose any game time."
                    : "Merk: Du kan justere antall personer helt frem til spillet starter. Vennligst sjekk maks kapasitet på spillet dere velger før ankomst."}
                </p>
              </div>

              <div className="space-y-4">
                <Label className="text-zinc-300">{isEn ? "Payment Method" : "Betalingsalternativ"}</Label>
                <RadioGroup value={paymentType} onValueChange={(v: "vipps" | "terminal") => setPaymentType(v)}>
                  {isEn ? (
                    <>
                      {/* On English page: Terminal / Pay on arrival is listed FIRST and pre-selected */}
                      <div 
                        className={`flex items-start justify-between p-4 rounded-xl border cursor-pointer transition-colors ${paymentType === 'terminal' ? 'border-[#9C39FF] bg-[#9C39FF]/10' : 'border-zinc-800 hover:border-zinc-700'}`} 
                        onClick={() => setPaymentType('terminal')}
                      >
                        <div className="flex items-start space-x-3">
                          <RadioGroupItem value="terminal" id="terminal" className="mt-1 border-zinc-500 text-[#9C39FF]" />
                          <div className="space-y-1">
                            <Label htmlFor="terminal" className="cursor-pointer font-medium text-white">
                              Pay on arrival in the arena (Card / Apple Pay)
                            </Label>
                            <p className="text-xs text-zinc-300">
                              Pay with Visa, Mastercard, Apple Pay, or Google Pay when you arrive
                            </p>
                            <p className="text-[11px] text-[#c48fff]">
                              Recommended for international visitors — 0 NOK upfront online
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="font-medium text-white block">0 NOK now</span>
                          <span className="text-[11px] text-zinc-400 whitespace-nowrap">
                            {totalPrice} NOK (~€{toApproxEur(totalPrice)}) at venue
                          </span>
                        </div>
                      </div>

                      <div 
                        className={`flex items-start justify-between p-4 rounded-xl border cursor-pointer transition-colors ${paymentType === 'vipps' ? 'border-[#9C39FF] bg-[#9C39FF]/10' : 'border-zinc-800 hover:border-zinc-700'}`} 
                        onClick={() => setPaymentType('vipps')}
                      >
                        <div className="flex items-start space-x-3">
                          <RadioGroupItem value="vipps" id="vipps" className="mt-1 border-zinc-500 text-[#9C39FF]" />
                          <div className="space-y-1">
                            <Label htmlFor="vipps" className="cursor-pointer font-medium text-white">
                              Pay online now with Vipps
                            </Label>
                            <p className="text-xs text-zinc-400">
                              Norwegian Vipps app users only (requires Norwegian phone number)
                            </p>
                          </div>
                        </div>
                        <span className="font-medium text-white whitespace-nowrap">{totalPrice} NOK</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div 
                        className={`flex items-start justify-between p-4 rounded-xl border cursor-pointer transition-colors ${paymentType === 'vipps' ? 'border-[#9C39FF] bg-[#9C39FF]/10' : 'border-zinc-800 hover:border-zinc-700'}`} 
                        onClick={() => setPaymentType('vipps')}
                      >
                        <div className="flex items-start space-x-3">
                          <RadioGroupItem value="vipps" id="vipps" className="mt-1 border-zinc-500 text-[#9C39FF]" />
                          <div className="space-y-1">
                            <Label htmlFor="vipps" className="cursor-pointer font-medium text-white">
                              Betal fullt oppgjør nå (Vipps)
                            </Label>
                            <p className="text-xs text-zinc-400">Rask og trygg betaling med Vipps på nett</p>
                          </div>
                        </div>
                        <span className="font-medium text-white whitespace-nowrap">{totalPrice} NOK</span>
                      </div>
                      
                      <div 
                        className={`flex items-start justify-between p-4 rounded-xl border cursor-pointer transition-colors ${paymentType === 'terminal' ? 'border-[#9C39FF] bg-[#9C39FF]/10' : 'border-zinc-800 hover:border-zinc-700'}`} 
                        onClick={() => setPaymentType('terminal')}
                      >
                        <div className="flex items-start space-x-3">
                          <RadioGroupItem value="terminal" id="terminal" className="mt-1 border-zinc-500 text-[#9C39FF]" />
                          <div className="space-y-1">
                            <Label htmlFor="terminal" className="cursor-pointer font-medium text-white">
                              Betal ved oppmøte i arenaen (Kortterminal)
                            </Label>
                            <p className="text-xs text-zinc-400">
                              Betal med bankkort, Visa, Mastercard eller Apple Pay ved ankomst
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              Passer for alle &ndash; også turister og internasjonale gjester uten Vipps
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="font-medium text-white block">0 NOK</span>
                          <span className="text-[11px] text-zinc-500 whitespace-nowrap">{totalPrice} NOK i arenaen</span>
                        </div>
                      </div>
                    </>
                  )}
                </RadioGroup>
              </div>
            </div>
          )}

          {/* Navigation */}
          <div className="mt-12 flex justify-between items-center pt-6 border-t border-zinc-800">
            <Button 
              variant="ghost" 
              onClick={handleBack} 
              disabled={step === 1 || isSubmitting}
              className="text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:text-zinc-600 disabled:opacity-60 rounded-full px-6"
            >
              <ChevronLeft className="w-4 h-4 mr-2" />
              {isEn ? "Back" : "Tilbake"}
            </Button>
            
            {step < 6 ? (
              <Button 
                onClick={onNextClick} 
                className="bg-[#9C39FF] text-white hover:bg-[#9C39FF]/90 rounded-full px-8 shadow-[0_0_20px_rgba(156,57,255,0.4)]"
              >
                {isEn ? "Continue" : "Fortsett"}
                <ChevronRight className="w-4 h-4 ml-2" />
              </Button>
            ) : settings?.bookingsClosed ? (
              <Button
                disabled
                variant="outline"
                className="border-zinc-800 bg-zinc-900/50 opacity-100 cursor-not-allowed hover:bg-zinc-900/50 hover:text-white text-zinc-300 rounded-2xl h-auto py-3 px-8 flex flex-col items-center"
              >
                <div className="font-medium">{isEn ? "Online booking temporarily closed" : "Booking midlertidig stengt"}</div>
                <div className="text-xs text-zinc-500 mt-1">{isEn ? "Email post@krsvr.no" : "Send e-post til post@krsvr.no"}</div>
              </Button>
            ) : (
              <Button 
                onClick={handleSubmit} 
                disabled={isSubmitting}
                className="bg-[#9C39FF] text-white hover:bg-[#9C39FF]/90 rounded-full px-8 shadow-[0_0_20px_rgba(156,57,255,0.4)]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    {isEn ? "Processing..." : "Behandler..."}
                  </>
                ) : amountToPay === 0 && totalPrice === 0 ? (
                  isEn
                    ? appliedGiftCard
                      ? "Confirm Booking (Covered by Gift Card)"
                      : "Confirm Booking (0 NOK)"
                    : appliedGiftCard
                    ? "Bekreft booking (Dekket av gavekort)"
                    : "Bekreft booking (0 NOK)"
                ) : paymentType === 'terminal' ? (
                  isEn
                    ? `Confirm Booking (${totalPrice} NOK at Venue)`
                    : `Bekreft booking (${totalPrice} NOK i arenaen)`
                ) : (
                  isEn ? `Pay ${amountToPay} NOK with Vipps` : `Betal ${amountToPay} NOK med Vipps`
                )}
              </Button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      <Dialog open={showSameDayWarning} onOpenChange={setShowSameDayWarning}>
        <DialogContent className="bg-zinc-950 border border-zinc-800 text-white sm:rounded-2xl max-w-md mx-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl font-light">
              {isEn ? "Same-Day Booking" : "Booking samme dag"}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4 text-zinc-300">
            <p>
              {isEn
                ? "You have selected a time slot for today. For same-day bookings, please call or send us a quick SMS beforehand so we can confirm a gamemaster is ready to welcome you."
                : "Du har valgt å booke tid på dagens dato. For bookinger samme dag må dette avklares med oss på forhånd for å bekrefte at vi kan ta imot dere."}
            </p>
            <p className="p-4 bg-zinc-900 rounded-xl border border-zinc-800 text-center text-lg">
              {isEn ? "Call or send SMS:" : "Ring eller send SMS:"} <br/>
              <strong className="text-white text-xl tracking-wide">+47 40 82 83 02</strong>
            </p>
            <p className="text-sm text-zinc-400">
              {isEn
                ? "If you have already spoken with us, click Continue to proceed with your booking."
                : "Dersom du allerede har vært i kontakt med oss, kan du trykke fortsett for å gå til neste steg i bookingen."}
            </p>
          </div>
          <div className="flex justify-end gap-3 mt-4">
            <Button variant="ghost" onClick={() => setShowSameDayWarning(false)} className="hover:bg-zinc-800 text-white rounded-full">
              {isEn ? "Cancel" : "Avbryt"}
            </Button>
            <Button 
              onClick={() => {
                setShowSameDayWarning(false);
                handleNext();
              }} 
              className="bg-[#9C39FF] text-white hover:bg-[#9C39FF]/90 rounded-full"
            >
              {isEn ? "Continue" : "Fortsett"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
