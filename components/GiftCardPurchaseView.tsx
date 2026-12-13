"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { toast } from 'sonner';
import {
  Users,
  Gift,
  Mail,
  Clock,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  ArrowRight,
  Image as ImageIcon,
  Calendar,
} from 'lucide-react';
import {
  GIFT_CARD_PRESETS,
  calculateTotalPriceForPersons,
  getPricePerPerson,
} from '@/lib/pricing';
import {
  buildOsloHourlyDate,
  computeGiftCardExpiry,
  formatOsloDate,
  formatOsloDateTime,
  getAvailableOsloHoursForDate,
  getOsloDateBounds,
  getOsloParts,
} from '@/lib/giftcard-schedule';
import GiftCardVisual from '@/components/GiftCardVisual';

type DeliveryMode = 'recipient_email' | 'self';
type ScheduleMode = 'now' | 'scheduled';
type PreviewTab = 'email' | 'photo';

export default function GiftCardPurchaseView() {
  const formRef = useRef<HTMLFormElement | null>(null);

  // Step 1: Players
  const [selectedPersons, setSelectedPersons] = useState<number>(4);
  const [isCustomPersons, setIsCustomPersons] = useState<boolean>(false);
  const [customPersonsInput, setCustomPersonsInput] = useState<string>('4');

  // Step 2: Greeting
  const [recipientName, setRecipientName] = useState<string>('');
  const [senderName, setSenderName] = useState<string>('');
  const [greetingMessage, setGreetingMessage] = useState<string>('');

  // Step 3: Delivery & Buyer Info
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('recipient_email');
  const [recipientEmail, setRecipientEmail] = useState<string>('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('now');
  const [scheduleDate, setScheduleDate] = useState<string>('');
  const [scheduleHour, setScheduleHour] = useState<number>(12);

  const [buyerName, setBuyerName] = useState<string>('');
  const [buyerEmail, setBuyerEmail] = useState<string>('');
  const [buyerPhone, setBuyerPhone] = useState<string>('');

  // Preview & Submit
  const [previewTab, setPreviewTab] = useState<PreviewTab>('email');
  const [loading, setLoading] = useState<boolean>(false);
  const [clientNow, setClientNow] = useState<Date | null>(null);

  useEffect(() => {
    const now = new Date();
    setClientNow(now);
    const todayParts = getOsloParts(now);
    const todayHours = getAvailableOsloHoursForDate(todayParts.dateStr, now);
    if (todayHours.length > 0) {
      setScheduleDate(todayParts.dateStr);
      setScheduleHour(todayHours[0]);
    } else {
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const tomorrowStr = getOsloParts(tomorrow).dateStr;
      const tomorrowHours = getAvailableOsloHoursForDate(tomorrowStr, now);
      setScheduleDate(tomorrowStr);
      setScheduleHour(tomorrowHours[0] ?? 9);
    }
  }, []);

  const dateBounds = useMemo(
    () => (clientNow ? getOsloDateBounds(clientNow) : { minDate: '', maxDate: '' }),
    [clientNow]
  );

  const availableHours = useMemo(() => {
    if (!clientNow || !scheduleDate) return [9, 12, 15, 18];
    return getAvailableOsloHoursForDate(scheduleDate, clientNow);
  }, [clientNow, scheduleDate]);

  useEffect(() => {
    if (availableHours.length > 0 && !availableHours.includes(scheduleHour)) {
      setScheduleHour(availableHours[0]);
    }
  }, [availableHours, scheduleHour]);

  const scheduledDateObj = useMemo(() => {
    if (
      deliveryMode !== 'recipient_email' ||
      scheduleMode !== 'scheduled' ||
      !scheduleDate ||
      !availableHours.includes(scheduleHour)
    ) {
      return null;
    }
    try {
      return buildOsloHourlyDate(scheduleDate, scheduleHour);
    } catch {
      return null;
    }
  }, [deliveryMode, scheduleMode, scheduleDate, scheduleHour, availableHours]);

  const activePersons = isCustomPersons
    ? Math.max(1, Math.min(10, parseInt(customPersonsInput, 10) || 1))
    : selectedPersons;

  const totalPrice = calculateTotalPriceForPersons(activePersons);
  const pricePerPerson = getPricePerPerson(activePersons);
  const formattedTotal = Math.round(totalPrice).toLocaleString('nb-NO');

  const previewExpiryLabel = useMemo(() => {
    if (!clientNow) return '12 måneder';
    const base = scheduledDateObj || clientNow;
    return formatOsloDate(computeGiftCardExpiry(base), 'no');
  }, [clientNow, scheduledDateObj]);

  const scheduledDisplayLabel = useMemo(() => {
    if (!scheduledDateObj) return null;
    return formatOsloDateTime(scheduledDateObj, 'no');
  }, [scheduledDateObj]);

  const handleSelectPreset = (persons: number) => {
    setIsCustomPersons(false);
    setSelectedPersons(persons);
    setCustomPersonsInput(persons.toString());
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '');
    setCustomPersonsInput(val);
    const parsed = parseInt(val, 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= 10) {
      setSelectedPersons(parsed);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (deliveryMode === 'recipient_email') {
      if (!recipientEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim())) {
        toast.error('Oppgi en gyldig e-postadresse til mottakeren.');
        return;
      }
      if (scheduleMode === 'scheduled' && !scheduledDateObj) {
        toast.error('Velg en gyldig dato og klokkeslett for utsendelse.');
        return;
      }
    }

    if (!buyerName.trim()) {
      toast.error('Vennligst oppgi ditt navn.');
      return;
    }
    if (!buyerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail.trim())) {
      toast.error('Vennligst oppgi en gyldig e-postadresse for kvittering.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/gift-cards/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetPersons: activePersons,
          buyerName: buyerName.trim(),
          buyerEmail: buyerEmail.trim(),
          buyerPhone: buyerPhone.trim() || null,
          recipientName: recipientName.trim() || null,
          senderName: senderName.trim() || null,
          greetingMessage: greetingMessage.trim() || null,
          deliveryMode,
          recipientEmail: deliveryMode === 'recipient_email' ? recipientEmail.trim() : null,
          scheduledSendAt:
            deliveryMode === 'recipient_email' && scheduleMode === 'scheduled' && scheduledDateObj
              ? scheduledDateObj.toISOString()
              : null,
          locale: 'no',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.checkoutUrl) {
        throw new Error(data.error || 'Kunne ikke starte betalingen');
      }

      window.location.href = data.checkoutUrl;
    } catch (err: any) {
      console.error('Gift card checkout error:', err);
      toast.error(err.message || 'Noe gikk galt under opprettelse av gavekortet.');
      setLoading(false);
    }
  };

  const displaySenderForEmail =
    senderName.trim() || buyerName.trim() || 'Ditt navn';
  const displayRecipientForEmail = recipientName.trim() || 'mottaker';

  return (
    <div className="relative min-h-screen bg-[#070709] text-zinc-100 pt-10 pb-28 lg:pb-16 px-4 sm:px-6 lg:px-8 overflow-x-hidden">
      {/* Subtle warm gold ambient wash (no neon glow) */}
      <div
        className="pointer-events-none absolute top-0 inset-x-0 h-[460px]"
        style={{
          background:
            'radial-gradient(ellipse 70% 55% at 50% 0%, rgba(201, 164, 92, 0.11) 0%, rgba(7, 7, 9, 0) 100%)',
        }}
      />

      <div className="relative max-w-6xl mx-auto">
        {/* Clean Editorial Header */}
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
          <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-[0.22em] bg-[#121216] text-[#D4AF37] border border-[#C9A45C]/30 mb-5">
            Gavekort &middot; KRS VR Arena
          </span>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#FAF6EE] leading-[1.12] mb-4">
            Den beste gaven man kan gi er{' '}
            <span className="text-[#E5C77B]">opplevelser sammen.</span>
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
            Velg antall spillere, legg til en personlig hilsen og bestem om gavekortet skal sendes direkte på e-post eller lastes ned som fotokort for print.
          </p>
        </div>

        {/* Main 2-column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
          {/* Left Form (7 cols) */}
          <form
            ref={formRef}
            onSubmit={handleSubmit}
            className="lg:col-span-7 space-y-10 sm:space-y-12"
          >
            {/* STEP 1: Players */}
            <section className="bg-[#101014] border border-zinc-800/90 rounded-2xl p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#C9A45C]/15 border border-[#C9A45C]/45 text-[#E5C77B] text-xs font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <h2 className="text-base sm:text-lg font-semibold text-[#FAF6EE]">
                    Velg antall spillere
                  </h2>
                </div>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {pricePerPerson} kr / person
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {GIFT_CARD_PRESETS.map((preset) => {
                  const isSelected = !isCustomPersons && selectedPersons === preset.persons;
                  return (
                    <button
                      key={preset.persons}
                      type="button"
                      onClick={() => handleSelectPreset(preset.persons)}
                      className={`relative flex flex-col p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#C9A45C]/10 border-[#C9A45C] shadow-[0_0_0_1px_rgba(201,164,92,0.35)]'
                          : 'bg-[#16161B] border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      {preset.isPopular && (
                        <span className="absolute -top-2 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#181510] text-[#E5C77B] border border-[#C9A45C]/45">
                          Populær
                        </span>
                      )}
                      <span className="text-sm font-semibold text-[#FAF6EE]">{preset.label}</span>
                      <span className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                        {preset.pricePerPerson} kr/pers
                      </span>
                      <span className="text-base font-bold text-[#E5C77B] mt-2 tabular-nums">
                        {preset.totalPrice.toLocaleString('nb-NO')} kr
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setIsCustomPersons(!isCustomPersons)}
                  className="text-xs text-zinc-400 hover:text-[#E5C77B] underline underline-offset-4 cursor-pointer transition-colors"
                >
                  {isCustomPersons
                    ? 'Bruk forhåndsvalgte pakker'
                    : 'Velg annet antall (1–10 personer)'}
                </button>
                {isCustomPersons && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={customPersonsInput}
                      onChange={handleCustomChange}
                      className="w-16 px-2.5 py-1.5 rounded-lg bg-[#16161B] border border-zinc-700 text-center font-semibold text-white focus:outline-none focus:border-[#C9A45C]"
                    />
                    <span className="text-xs text-zinc-400">personer</span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-zinc-500 mt-3 leading-relaxed">
                Blir gruppen større ved booking, betaler de kun differansen ved utsjekk eller i arenaen. Blir de færre, blir restbeløpet stående på koden. (1-personers gavekort brukes som delbetaling ved booking av 2+ spillere.)
              </p>
            </section>

            {/* STEP 2: Greeting (Glede-inspired stacked input container) */}
            <section className="bg-[#101014] border border-zinc-800/90 rounded-2xl p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#C9A45C]/15 border border-[#C9A45C]/45 text-[#E5C77B] text-xs font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <h2 className="text-base sm:text-lg font-semibold text-[#FAF6EE]">
                    Lag hilsen
                  </h2>
                </div>
                <span className="text-xs text-zinc-500">Valgfritt</span>
              </div>

              <div className="rounded-xl bg-[#15151A] border border-zinc-800 overflow-hidden divide-y divide-zinc-800/80">
                <div className="px-4 py-3">
                  <label htmlFor="gc-recipient-name" className="block text-xs font-medium text-zinc-400 mb-1">
                    Til
                  </label>
                  <input
                    id="gc-recipient-name"
                    type="text"
                    placeholder="Navn eller kallenavn"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#FAF6EE] placeholder-zinc-600 focus:outline-none"
                  />
                </div>

                <div className="px-4 py-3">
                  <label htmlFor="gc-sender-name" className="block text-xs font-medium text-zinc-400 mb-1">
                    Fra
                  </label>
                  <input
                    id="gc-sender-name"
                    type="text"
                    placeholder="Ditt navn"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#FAF6EE] placeholder-zinc-600 focus:outline-none"
                  />
                </div>

                <div className="px-4 py-3">
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="gc-greeting-msg" className="block text-xs font-medium text-zinc-400">
                      Personlig hilsen
                    </label>
                    <span className="text-[11px] text-zinc-500 tabular-nums">
                      {greetingMessage.length}/250
                    </span>
                  </div>
                  <textarea
                    id="gc-greeting-msg"
                    rows={3}
                    maxLength={250}
                    placeholder="Skriv en personlig hilsen som vises på gavekortet..."
                    value={greetingMessage}
                    onChange={(e) => setGreetingMessage(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#FAF6EE] placeholder-zinc-600 focus:outline-none resize-none leading-relaxed"
                  />
                </div>
              </div>
            </section>

            {/* STEP 3: Delivery & Buyer Info */}
            <section className="bg-[#101014] border border-zinc-800/90 rounded-2xl p-5 sm:p-7 space-y-6">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-[#C9A45C]/15 border border-[#C9A45C]/45 text-[#E5C77B] text-xs font-semibold flex items-center justify-center shrink-0">
                  3
                </span>
                <h2 className="text-base sm:text-lg font-semibold text-[#FAF6EE]">
                  Velg levering
                </h2>
              </div>

              {/* Delivery Mode Pills */}
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeliveryMode('recipient_email')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium border transition-all cursor-pointer ${
                    deliveryMode === 'recipient_email'
                      ? 'bg-[#C9A45C]/15 border-[#C9A45C] text-[#FAF6EE]'
                      : 'bg-[#16161B] border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <Mail size={15} className={deliveryMode === 'recipient_email' ? 'text-[#E5C77B]' : ''} />
                  Send på e-post til mottaker
                </button>

                <button
                  type="button"
                  onClick={() => setDeliveryMode('self')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium border transition-all cursor-pointer ${
                    deliveryMode === 'self'
                      ? 'bg-[#C9A45C]/15 border-[#C9A45C] text-[#FAF6EE]'
                      : 'bg-[#16161B] border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <Gift size={15} className={deliveryMode === 'self' ? 'text-[#E5C77B]' : ''} />
                  Jeg gir den selv
                </button>
              </div>

              {/* Delivery Specific Panel */}
              {deliveryMode === 'recipient_email' ? (
                <div className="rounded-xl bg-[#15151A] border border-zinc-800 overflow-hidden divide-y divide-zinc-800/80">
                  <div className="px-4 py-3.5">
                    <label htmlFor="gc-recipient-email" className="block text-xs font-medium text-zinc-400 mb-1.5">
                      Mottakerens e-postadresse *
                    </label>
                    <input
                      id="gc-recipient-email"
                      type="email"
                      required
                      placeholder="navn@epost.no"
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      className="w-full bg-transparent text-sm text-[#FAF6EE] placeholder-zinc-600 focus:outline-none"
                    />
                  </div>

                  <div className="px-4 py-3.5 space-y-3">
                    <span className="block text-xs font-medium text-zinc-400">
                      Når skal gaven sendes?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setScheduleMode('now')}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                          scheduleMode === 'now'
                            ? 'bg-[#C9A45C]/15 border-[#C9A45C] text-[#FAF6EE]'
                            : 'bg-[#101014] border-zinc-800 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        <CheckCircle2 size={13} className={scheduleMode === 'now' ? 'text-[#E5C77B]' : 'hidden'} />
                        Nå
                      </button>

                      <button
                        type="button"
                        onClick={() => setScheduleMode('scheduled')}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                          scheduleMode === 'scheduled'
                            ? 'bg-[#C9A45C]/15 border-[#C9A45C] text-[#FAF6EE]'
                            : 'bg-[#101014] border-zinc-800 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        <Calendar size={13} className={scheduleMode === 'scheduled' ? 'text-[#E5C77B]' : ''} />
                        Velg dato og tid
                      </button>
                    </div>

                    {scheduleMode === 'scheduled' && (
                      <div className="pt-2 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                          <div className="min-w-0">
                            <label htmlFor="gc-schedule-date" className="block text-[11px] text-zinc-400 mb-1">
                              Dato (inntil 30 dager frem)
                            </label>
                            <input
                              id="gc-schedule-date"
                              type="date"
                              min={dateBounds.minDate}
                              max={dateBounds.maxDate}
                              value={scheduleDate}
                              onChange={(e) => setScheduleDate(e.target.value)}
                              className="w-full min-w-0 max-w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#101014] border border-zinc-700 text-base sm:text-sm text-[#FAF6EE] focus:outline-none focus:border-[#C9A45C]"
                            />
                          </div>
                          <div className="min-w-0">
                            <label htmlFor="gc-schedule-hour" className="block text-[11px] text-zinc-400 mb-1">
                              Klokkeslett (norsk tid)
                            </label>
                            <select
                              id="gc-schedule-hour"
                              value={scheduleHour}
                              onChange={(e) => setScheduleHour(Number(e.target.value))}
                              className="w-full px-3 py-2 rounded-lg bg-[#101014] border border-zinc-700 text-sm text-[#FAF6EE] focus:outline-none focus:border-[#C9A45C]"
                            >
                              {availableHours.map((h) => (
                                <option key={h} value={h}>
                                  kl. {String(h).padStart(2, '0')}:00
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {scheduledDisplayLabel && (
                          <p className="text-xs text-[#E5C77B] bg-[#C9A45C]/10 border border-[#C9A45C]/30 rounded-lg px-3 py-2">
                            Gaven sendes automatisk <strong>{scheduledDisplayLabel}</strong>. Gyldig i 12 måneder fra denne datoen (til {previewExpiryLabel}).
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#15151A] border border-zinc-800 px-4 py-3.5 text-xs text-zinc-300 leading-relaxed">
                  Gavekortet sendes umiddelbart til din egen e-post etter betaling. Du får lenke til både høyoppløselig <strong>fotokort-PNG (10 × 15 cm, 300 DPI)</strong> for utskrift på fotobutikk og utskriftsvennlig A4-visning.
                </div>
              )}

              {/* Buyer Receipt Fields */}
              <div className="pt-4 border-t border-zinc-800/80 space-y-3">
                <span className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                  {deliveryMode === 'recipient_email'
                    ? 'Dine opplysninger (kjøpskvittering og kopi sendes hit)'
                    : 'Dine opplysninger (gavekort og kvittering sendes hit)'}
                </span>

                <div className="rounded-xl bg-[#15151A] border border-zinc-800 overflow-hidden divide-y divide-zinc-800/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800/80">
                    <div className="px-4 py-3">
                      <label htmlFor="gc-buyer-name" className="block text-xs font-medium text-zinc-400 mb-1">
                        Ditt fulle navn *
                      </label>
                      <input
                        id="gc-buyer-name"
                        type="text"
                        required
                        placeholder="Ola Nordmann"
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        className="w-full bg-transparent text-sm text-[#FAF6EE] placeholder-zinc-600 focus:outline-none"
                      />
                    </div>
                    <div className="px-4 py-3">
                      <label htmlFor="gc-buyer-email" className="block text-xs font-medium text-zinc-400 mb-1">
                        Din e-post *
                      </label>
                      <input
                        id="gc-buyer-email"
                        type="email"
                        required
                        placeholder="ola@eksempel.no"
                        value={buyerEmail}
                        onChange={(e) => setBuyerEmail(e.target.value)}
                        className="w-full bg-transparent text-sm text-[#FAF6EE] placeholder-zinc-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <label htmlFor="gc-buyer-phone" className="block text-xs font-medium text-zinc-400 mb-1">
                      Mobilnummer (valgfritt)
                    </label>
                    <input
                      id="gc-buyer-phone"
                      type="tel"
                      placeholder="+47 900 00 000"
                      value={buyerPhone}
                      onChange={(e) => setBuyerPhone(e.target.value)}
                      className="w-full bg-transparent text-sm text-[#FAF6EE] placeholder-zinc-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Summary & Payment */}
            <section className="bg-[#101014] border border-zinc-800/90 rounded-2xl p-5 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-zinc-800/80">
                <div>
                  <h2 className="text-base font-semibold text-[#FAF6EE]">Oppsummering</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {activePersons} {activePersons === 1 ? 'person' : 'personer'} &middot;{' '}
                    {deliveryMode === 'recipient_email'
                      ? scheduleMode === 'scheduled' && scheduledDisplayLabel
                        ? `E-post til mottaker (${scheduledDisplayLabel})`
                        : 'E-post til mottaker nå'
                      : 'Sendes til din e-post'}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-zinc-400 block">Totalt</span>
                  <span className="text-2xl font-semibold text-[#E5C77B] tabular-nums">
                    {formattedTotal} kr
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 px-6 rounded-full bg-[#D4AF37] hover:bg-[#E0BE52] text-[#09090B] font-semibold text-sm sm:text-base tracking-wide transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={18} />
                    Klargjør betaling med Vipps...
                  </>
                ) : (
                  <>
                    <span>Fortsett til betaling med Vipps &middot; {formattedTotal} kr</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>

              <p className="text-center text-xs text-zinc-500 flex items-center justify-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
                <span>
                  Trygg betaling via Vipps ePayment. Du får alltid umiddelbar kjøpskvittering og nedlastingslenke på e-post.
                </span>
              </p>
            </section>
          </form>

          {/* Right Column: Live Mockup Preview (5 cols) */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-8">
            <div className="space-y-4">
              <div className="flex flex-col gap-3">
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                  Forhåndsvisning
                </span>

                <div className="grid grid-cols-2 sm:inline-flex sm:w-auto rounded-full bg-[#111115] border border-zinc-800 p-1">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('email')}
                    className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      previewTab === 'email'
                        ? 'bg-[#C9A45C] text-[#09090B]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Mail size={13} />
                    E-post
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('photo')}
                    className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      previewTab === 'photo'
                        ? 'bg-[#C9A45C] text-[#09090B]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <ImageIcon size={13} />
                    Fotokort 10 × 15 cm
                  </button>
                </div>
              </div>

              {previewTab === 'email' ? (
                <div className="rounded-2xl border border-zinc-800 bg-[#F4F4F6] text-zinc-900 overflow-hidden shadow-2xl">
                  {/* Email client chrome */}
                  <div className="bg-zinc-900 text-zinc-300 px-4 py-2.5 border-b border-zinc-800 text-[11px] space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                        <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                        <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                        <span className="ml-2 text-zinc-400 font-medium">
                          Forhåndsvisning av e-post
                        </span>
                      </div>
                      {deliveryMode === 'recipient_email' && scheduledDisplayLabel && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#C9A45C]/15 text-[#E5C77B] border border-[#C9A45C]/30">
                          {scheduledDisplayLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-zinc-400 truncate">
                      <span className="text-zinc-500">Til:</span>{' '}
                      {deliveryMode === 'recipient_email'
                        ? recipientEmail.trim() || 'mottaker@epost.no'
                        : buyerEmail.trim() || 'din@epost.no'}
                    </div>
                    <div className="text-zinc-200 font-medium truncate">
                      <span className="text-zinc-500 font-normal">Emne:</span>{' '}
                      {deliveryMode === 'recipient_email'
                        ? `Du har fått et gavekort fra ${displaySenderForEmail} – KRS VR Arena`
                        : 'Ditt gavekort fra KRS VR Arena'}
                    </div>
                  </div>

                  {/* Email body */}
                  <div className="bg-white p-4 sm:p-5 space-y-4">
                    <div className="pb-3 border-b border-zinc-100">
                      <Image
                        src="/krsvrarena_logo_sort.png"
                        alt="KRS VR Arena"
                        width={2500}
                        height={1289}
                        className="h-6 w-auto object-contain"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-zinc-900">
                        {deliveryMode === 'recipient_email'
                          ? 'Du har fått et gavekort'
                          : 'Ditt gavekort fra KRS VR Arena'}
                      </h3>
                      <p className="text-xs text-zinc-600 leading-relaxed">
                        {deliveryMode === 'recipient_email'
                          ? `Hei ${displayRecipientForEmail}, ${displaySenderForEmail} har sendt deg et gavekort på opplevelser sammen hos KRS VR Arena i Kristiansand.`
                          : 'Gavekortet er klart nedenfor og kan videresendes på e-post eller lastes ned for utskrift på fotobutikk.'}
                      </p>
                    </div>

                    <GiftCardVisual
                      compact
                      isPreviewPlaceholder
                      targetPersons={activePersons}
                      amount={totalPrice}
                      recipientName={recipientName}
                      senderName={senderName}
                      greetingMessage={greetingMessage}
                      expiresAtLabel={previewExpiryLabel}
                    />

                    <div className="text-center pt-1 pb-1">
                      <span className="inline-block px-5 py-2 rounded-full bg-[#111114] border border-[#C9A45C] text-[#E5C77B] text-xs font-semibold">
                        {deliveryMode === 'recipient_email'
                          ? 'Book din opplevelse'
                          : 'Last ned fotokort (10 × 15 cm PNG)'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <GiftCardVisual
                    isPreviewPlaceholder
                    targetPersons={activePersons}
                    amount={totalPrice}
                    recipientName={recipientName}
                    senderName={senderName}
                    greetingMessage={greetingMessage}
                    expiresAtLabel={previewExpiryLabel}
                  />
                  <p className="text-[11px] text-zinc-400 leading-relaxed px-1">
                    Etter betaling kan du laste ned gavekortet som høyoppløselig PNG (<strong className="text-zinc-200">1800 × 1200 px &middot; 300 DPI</strong>) tilpasset 10 × 15 cm utskrift på fotobutikk, med trygg beskjæringsmargin rundt gullrammen.
                  </p>
                </div>
              )}
            </div>

            {/* Compact Info Card */}
            <div className="bg-[#101014] border border-zinc-800/80 rounded-2xl p-5 space-y-3">
              <div className="flex items-start gap-3 text-xs text-zinc-300">
                <CheckCircle2 size={15} className="text-[#C9A45C] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#FAF6EE]">Valgfri opplevelse:</strong> Kan brukes på alle VR Escape Rooms, action- og strategispill hos KRS VR Arena på Lund.
                </span>
              </div>
              <div className="flex items-start gap-3 text-xs text-zinc-300">
                <Clock size={15} className="text-[#C9A45C] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#FAF6EE]">12 måneders gyldighet:</strong> Regnes fra valgt utsendelsesdato slik at mottaker får hele året på seg.
                </span>
              </div>
              <div className="flex items-start gap-3 text-xs text-zinc-300">
                <Users size={15} className="text-[#C9A45C] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#FAF6EE]">Fleksibel gruppestørrelse:</strong> Blir dere flere betales kun differansen; blir dere færre beholdes restbeløpet på koden.
                </span>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile Sticky Payment Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-800/90 bg-[#0A0A0D]/95 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <span className="text-[11px] text-zinc-400 block leading-tight">Totalt</span>
          <span className="text-base font-semibold text-[#E5C77B] tabular-nums">
            {formattedTotal} kr
          </span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => formRef.current?.requestSubmit()}
          className="flex-1 max-w-[260px] py-3 px-5 rounded-full bg-[#D4AF37] hover:bg-[#E0BE52] text-[#09090B] font-semibold text-sm flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="animate-spin" size={16} />
              Klargjør...
            </>
          ) : (
            <>
              <span>Fortsett til betaling</span>
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
