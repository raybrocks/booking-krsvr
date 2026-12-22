import { useState, useEffect, useMemo } from "react";
import { format, isSameDay } from "date-fns";
import { toast } from "sonner";
import { localizeExperience } from "@/lib/i18n";
import { isVippsTestExperience } from "@/lib/experiences";
import {
  PlayerTeamsConfig,
  createDefaultPlayerTeams,
  isTacticalArenaExperience,
  resizePlayerTeams,
} from "@/lib/tactical-arena";
import {
  type PublicTournamentSummary,
} from "@/lib/tournaments";
import { type NyttarsLoungeStatus } from "@/lib/nyttars-lounge";
import {
  SeasonalPeriod,
  SeasonalSchedules,
  getAvailableTimesForDate,
  getBlockedSlotsForDate,
  normalizeGeneralSettings,
} from "@/lib/opening-hours";

export type Experience = {
  id: string;
  name: string;
  nameEn?: string;
  subName?: string;
  subNameEn?: string;
  shortDescription: string;
  shortDescriptionEn?: string;
  picture: string;
  images?: string[];
  type: string;
  displayType?: string;
  age: string;
  difficulty: string;
  difficultyEn?: string;
  maxPlayers: number;
  pricing: Record<string, number>;
  isActive: boolean;
  isNew?: boolean;
  order?: number;
  familyFriendly?: boolean;
  teambuilding?: boolean;
  party?: boolean;
  jumpScare?: boolean;
  duration?: string;
  tags?: string[];
  languages?: string[];
  suitableFor?: string[];
  suitableForEn?: string[];
};

export type Settings = {
  openingHours: Record<string, string[]>;
  specialHours?: Record<string, string[]>;
  seasonalSchedules?: SeasonalSchedules;
  seasonalPeriods?: SeasonalPeriod[];
  reservationFee: number;
  termsContent?: string;
  bookingsClosed?: boolean;
};

export function useBookingFlow(locale: "no" | "en" = "no") {
  const isEn = locale === "en";
  const [step, setStep] = useState(1);
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);

  // Booking State
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [selectedTime, setSelectedTime] = useState<string>("");
  const [players, setPlayers] = useState<number>(5);
  const [playerNames, setPlayerNames] = useState<string[]>(Array(5).fill(""));
  const [playerTeams, setPlayerTeams] = useState<PlayerTeamsConfig | null>(null);
  const [selectedExperience, setSelectedExperience] = useState<Experience | null>(null);
  const [filterType, setFilterType] = useState<string>("All");
  
  // Personal Info
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  
  // Terms
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedNewsletter, setAcceptedNewsletter] = useState(false);
  
  // Payment: Default to "terminal" (Pay on arrival) for international/English users
  const [paymentType, setPaymentType] = useState<"vipps" | "terminal">(isEn ? "terminal" : "vipps");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingComplete, setBookingComplete] = useState(false);
  
  // Discount Code
  const [discountCodeInput, setDiscountCodeInput] = useState("");
  const [appliedDiscount, setAppliedDiscount] = useState<{ code: string; discount: number; type: string } | null>(null);
  const [validatingDiscount, setValidatingDiscount] = useState(false);
  const [discountError, setDiscountError] = useState("");
  const [discountMessage, setDiscountMessage] = useState("");

  // Gift Card
  const [giftCardCodeInput, setGiftCardCodeInput] = useState("");
  const [appliedGiftCard, setAppliedGiftCard] = useState<{
    id: string;
    code: string;
    balance: number;
    initialAmount: number;
    targetPersons: number;
  } | null>(null);
  const [validatingGiftCard, setValidatingGiftCard] = useState(false);
  const [giftCardError, setGiftCardError] = useState("");
  const [giftCardMessage, setGiftCardMessage] = useState("");
  
  // Global Pricing State
  const [globalPricing, setGlobalPricing] = useState<Record<string, number>>({
    "2": 460, "3": 395, "4": 395, "5": 385, "6": 385, "7": 385, "8": 375
  });
  
  // Booked Times & Public Tournaments
  const [rawBookingsForDate, setRawBookingsForDate] = useState<any[]>([]);
  const [loadingTimes, setLoadingTimes] = useState(false);
  const [bookedDates, setBookedDates] = useState<string[]>([]);
  const [publicTournaments, setPublicTournaments] = useState<PublicTournamentSummary[]>([]);
  const [nyttarsLoungeStatus, setNyttarsLoungeStatus] = useState<NyttarsLoungeStatus | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const timestamp = new Date().getTime();
        const params =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search)
            : null;
        const preselectedId =
          params?.get("opplevelse") || params?.get("experience") || null;
        let allowVippsTest =
          params?.get("vipps_test") === "1" ||
          preselectedId === "test-vipps-game";
        const expApiUrl = allowVippsTest
          ? `/api/experiences?active_only=true&include_test=true&t=${timestamp}`
          : `/api/experiences?active_only=true&t=${timestamp}`;

        const [expRes, settingsRes, datesRes, tournamentsRes, nyeRes] = await Promise.all([
          fetch(expApiUrl),
          fetch(`/api/settings?t=${timestamp}`),
          fetch(`/api/booking/dates?t=${timestamp}`),
          fetch(`/api/tournaments?t=${timestamp}`).catch(() => null),
          fetch(`/api/nyttars-lounge/status?t=${timestamp}`).catch(() => null),
        ]);
        
        if (expRes.ok) {
           const expData = await expRes.json();
           const allLocalizedExps: Experience[] = expData.map((e: any) => localizeExperience(e, locale));

           // Preselect experience if ?opplevelse= or ?experience= is in URL
           if (preselectedId) {
             const found = allLocalizedExps.find((e) => e.id === preselectedId);
             if (found) {
               setSelectedExperience(found);
               if (isVippsTestExperience(found)) {
                 allowVippsTest = true;
               }
             }
           }

           const visibleExps = allowVippsTest
             ? allLocalizedExps
             : allLocalizedExps.filter((e) => !isVippsTestExperience(e));
           setExperiences(visibleExps);
        }
        
        if (settingsRes.ok) {
           const settingsData = await settingsRes.json();
           if (settingsData.general) {
             setSettings(normalizeGeneralSettings(settingsData.general) as Settings);
           }
           if (settingsData.pricing && settingsData.pricing.pricing) {
             setGlobalPricing(settingsData.pricing.pricing);
           } else if (settingsData.pricing) {
             setGlobalPricing(settingsData.pricing);
           }
         }
         
         if (datesRes.ok) {
           const datesData = await datesRes.json();
           setBookedDates(datesData);
         }

         if (tournamentsRes && tournamentsRes.ok) {
           const tData = await tournamentsRes.json();
           if (Array.isArray(tData)) {
             setPublicTournaments(tData);
           }
         }

         if (nyeRes && nyeRes.ok) {
           const nyeData = await nyeRes.json();
           if (nyeData && typeof nyeData.isVisibleInCalendar === "boolean") {
             setNyttarsLoungeStatus(nyeData);
           }
         }
      } catch (error) {
        console.error("Failed to load data", error);
        toast.error(isEn ? "Failed to load booking data. Please try again later." : "Kunne ikke laste bookingdata. Prøv igjen.");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [locale, isEn]);

  useEffect(() => {
    let cancelled = false;
    async function fetchBookedTimes() {
      if (!selectedDate) {
        setRawBookingsForDate([]);
        return;
      }
      setLoadingTimes(true);
      try {
        const dateString = format(selectedDate, "yyyy-MM-dd");
        const response = await fetch(`/api/booking?date=${dateString}`);
        if (!response.ok) throw new Error('Failed to fetch booked times');
        const existingBookings = await response.json();
        if (cancelled) return;
        
        const now = Date.now();
        const activeBookings = existingBookings.filter((b: any) => {
          if (
            b.status?.toLowerCase() === "terminated" || 
            b.status?.toLowerCase() === "cancelled" ||
            b.status === "TERMINATED" || 
            b.status === "CANCELLED"
          ) return false;
          
          if (b.status?.toLowerCase() === "pending" && b.createdAt) {
            let createdAtMs = now;
            if (typeof b.createdAt === 'string') {
               createdAtMs = new Date(b.createdAt).getTime();
            }
            if (now - createdAtMs > 15 * 60 * 1000) return false;
          }
          return true;
        });
        
        setRawBookingsForDate(activeBookings);
      } catch (error) {
        if (!cancelled) console.error("Failed to fetch booked times", error);
      } finally {
        if (!cancelled) setLoadingTimes(false);
      }
    }
    fetchBookedTimes();
    return () => {
      cancelled = true;
    };
  }, [selectedDate]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  useEffect(() => {
    setPlayerNames((prev) => {
      if (prev.length === players) return prev;
      if (prev.length < players) {
        return [...prev, ...Array(players - prev.length).fill("")];
      }
      return prev.slice(0, players);
    });
    if (isTacticalArenaExperience(selectedExperience)) {
      setPlayerTeams((prev) =>
        prev ? resizePlayerTeams(prev, players) : createDefaultPlayerTeams(players, 2)
      );
    } else {
      setPlayerTeams(null);
    }
    if (selectedExperience && selectedExperience.maxPlayers < players) {
      setSelectedExperience(null);
    }
  }, [players, selectedExperience]);

  const availableTimes = useMemo(() => {
    if (!selectedDate || !settings) return [];
    const dateString = format(selectedDate, "yyyy-MM-dd");
    return getAvailableTimesForDate(dateString, settings);
  }, [selectedDate, settings]);

  const bookedTimes = useMemo(() => {
    if (!selectedDate) return [];
    return getBlockedSlotsForDate(availableTimes, rawBookingsForDate, {
      ignoreExpiredPending: true,
    });
  }, [selectedDate, availableTimes, rawBookingsForDate]);

  useEffect(() => {
    setSelectedTime(prev => (prev && bookedTimes.includes(prev.trim()) ? "" : prev));
  }, [bookedTimes]);

  const isVippsTest = selectedExperience?.type && selectedExperience.type.toLowerCase() === "vipps test";
  const basePricePerPerson = globalPricing[players > 8 ? "8" : players.toString()] || 0;
  const pricePerPerson = isVippsTest ? 2 : basePricePerPerson;
  const rawTotalPrice = isVippsTest ? 2 : (selectedExperience ? basePricePerPerson * players : 0);

  let discountAmount = 0;
  if (!isVippsTest && appliedDiscount) {
    if (appliedDiscount.type === "percentage") {
      discountAmount = (rawTotalPrice * appliedDiscount.discount) / 100;
    } else if (appliedDiscount.type === "fixed_per_person") {
      discountAmount = appliedDiscount.discount * players;
    } else {
      discountAmount = appliedDiscount.discount;
    }
    if (discountAmount > rawTotalPrice) discountAmount = rawTotalPrice;
  }
  const priceAfterDiscount = Math.max(0, rawTotalPrice - discountAmount);

  let giftCardDeduction = 0;
  if (!isVippsTest && appliedGiftCard) {
    giftCardDeduction = Math.min(priceAfterDiscount, appliedGiftCard.balance);
  }
  const totalPrice = priceAfterDiscount - giftCardDeduction;
  const amountToPay = isVippsTest ? 2 : (paymentType === "vipps" ? totalPrice : 0);

  const handleApplyDiscount = async () => {
    const code = discountCodeInput.trim();
    if (!code) return;
    setValidatingDiscount(true);
    setDiscountError("");
    setDiscountMessage("");
    try {
      const res = await fetch("/api/discount-codes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Hvis kunden skrev inn et gavekort i rabattkode-feltet, gjenkjenn det sømløst!
        try {
          const gcRes = await fetch("/api/gift-cards/validate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: code.toUpperCase() }),
          });
          const gcData = await gcRes.json();
          if (gcRes.ok && gcData.isValid && gcData.giftCard) {
            setAppliedGiftCard(gcData.giftCard);
            setGiftCardError("");
            setGiftCardMessage(
              isEn
                ? `Gift card recognized & applied! Balance: ${gcData.giftCard.balance} NOK`
                : `Gavekort gjenkjent og lagt til! Saldo: ${gcData.giftCard.balance} kr`
            );
            setDiscountCodeInput("");
            setDiscountError("");
            return;
          }
        } catch {}

        setDiscountError(data.error || (isEn ? "Invalid discount code" : "Ugyldig rabattkode"));
        setAppliedDiscount(null);
      } else {
        setAppliedDiscount(data);
        setDiscountMessage(
          isEn
            ? `Discount code applied! (-${data.type === 'percentage' ? data.discount + '%' : data.discount + ' NOK'})`
            : `Rabattkode lagt til! (-${data.type === 'percentage' ? data.discount + '%' : data.discount + ' kr'})`
        );
        setDiscountCodeInput("");
      }
    } catch {
      setDiscountError(isEn ? "Could not validate discount code" : "Kunne ikke validere rabattkode");
    } finally {
      setValidatingDiscount(false);
    }
  };

  const handleApplyGiftCard = async () => {
    const code = giftCardCodeInput.trim();
    if (!code) return;
    setValidatingGiftCard(true);
    setGiftCardError("");
    setGiftCardMessage("");
    try {
      const res = await fetch("/api/gift-cards/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.isValid) {
        // Hvis kunden skrev inn en vanlig rabattkode i gavekort-feltet, gjenkjenn den automatisk
        try {
          const discRes = await fetch("/api/discount-codes/validate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
          });
          const discData = await discRes.json();
          if (discRes.ok && discData?.code) {
            setAppliedDiscount(discData);
            setDiscountError("");
            setDiscountMessage(
              isEn
                ? `Discount code applied! (-${discData.type === 'percentage' ? discData.discount + '%' : discData.discount + ' NOK'})`
                : `Rabattkode gjenkjent og lagt til! (-${discData.type === 'percentage' ? discData.discount + '%' : discData.discount + ' kr'})`
            );
            setGiftCardCodeInput("");
            setGiftCardError("");
            return;
          }
        } catch {}

        setGiftCardError(data.error || (isEn ? "Invalid gift card" : "Ugyldig gavekortkode"));
        setAppliedGiftCard(null);
      } else {
        setAppliedGiftCard(data.giftCard);
        setGiftCardMessage(
          isEn
            ? `Gift card applied! Balance: ${data.giftCard.balance} NOK`
            : `Gavekort lagt til! Saldo: ${data.giftCard.balance} kr`
        );
        setGiftCardCodeInput("");
      }
    } catch {
      setGiftCardError(isEn ? "Could not validate gift card" : "Kunne ikke validere gavekort");
    } finally {
      setValidatingGiftCard(false);
    }
  };

  const handleRemoveGiftCard = () => {
    setAppliedGiftCard(null);
    setGiftCardMessage("");
    setGiftCardError("");
  };

  const handleNext = () => {
    if (step === 1 && (!selectedDate || !selectedTime)) {
      return toast.error(isEn ? "Please select a date and time." : "Vennligst velg dato og tid.");
    }
    if (step === 3 && !selectedExperience) {
      return toast.error(isEn ? "Please select an experience." : "Vennligst velg en opplevelse.");
    }
    if (step === 4) {
      if (!firstName || !lastName || !email || !phone) {
        return toast.error(isEn ? "Please fill in all required fields." : "Vennligst fyll inn alle felter.");
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return toast.error(isEn ? "Please enter a valid email address." : "Vennligst skriv inn en gyldig e-postadresse.");
      }
      const digitCount = phone.replace(/\D/g, '').length;
      if (digitCount < 8) {
        return toast.error(isEn ? "Phone number must contain at least 8 digits." : "Telefonnummeret må inneholde minst 8 siffer.");
      }
    }
    if (step === 5 && !acceptedTerms) {
      return toast.error(isEn ? "Please accept the terms and conditions." : "Du må godta vilkårene.");
    }
    setStep(s => s + 1);
  };

  const handleBack = () => setStep(s => s - 1);

  const handleSubmit = async () => {
    if (!selectedDate || !selectedTime || !selectedExperience) return;
    setIsSubmitting(true);
    try {
      const bookingResponse = await fetch('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          experienceId: selectedExperience.id,
          date: format(selectedDate, "yyyy-MM-dd"),
          time: selectedTime,
          players,
          playerNames: playerNames.slice(0, players),
          playerTeams: isTacticalArenaExperience(selectedExperience) ? playerTeams : null,
          firstName, lastName, email, phone,
          internalNotes: customerNote.trim() !== '' ? customerNote : undefined,
          acceptedTerms, acceptedNewsletter,
          paymentType,
          totalPrice: priceAfterDiscount,
          giftCardCode: appliedGiftCard?.code || null,
          giftCardAmount: giftCardDeduction,
          amountPaid: 0,
          status: "pending",
          discountCode: appliedDiscount?.code,
          locale,
        })
      });

      const bookingData = await bookingResponse.json();
      if (!bookingResponse.ok) throw new Error(bookingData.error || 'Failed to create pending booking');
      
      const bookingId = bookingData.id;

      if (amountToPay === 0) {
        const confirmZeroRes = await fetch('/api/booking/confirm-zero', {
           method: 'POST',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ bookingId, locale })
        });
        if (!confirmZeroRes.ok) throw new Error('Kunne ikke bekrefte 0 kr booking');
        const returnUrl = `/checkout/return?reference=${bookingId}${isEn ? "&lang=en" : ""}`;
        if (window.top) window.top.location.href = returnUrl;
        else window.location.href = returnUrl;
        return;
      }

      const response = await fetch('/api/vipps/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId, amount: amountToPay,
          description: `Booking: ${selectedExperience.name} for ${players} players`,
          locale,
          phone,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.checkoutUrl) throw new Error(data.error || 'Failed to initialize payment');

      if (window.top) window.top.location.href = data.checkoutUrl;
      else window.location.href = data.checkoutUrl;
      
    } catch (error) {
      console.error("Booking failed", error);
      toast.error(isEn ? "Booking submission failed. Please try again." : "Betalingsinitialisering feilet. Vennligst prøv igjen.");
      setIsSubmitting(false);
    }
  };

  const effectiveBookedTimes = useMemo(() => {
    const timeToMinutes = (t: string) => {
      if (!t || !t.includes(':')) return 0;
      const [h, m] = t.split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    };

    const blocked = new Set<string>();

    // 1. Direct booking times & overlapping slots based on duration
    rawBookingsForDate.forEach((b: any) => {
      if (b.time) blocked.add(b.time.trim());

      const bStart = timeToMinutes(b.time);
      const bDuration = Number(b.duration) || 90;
      const bEnd = bStart + bDuration;

      availableTimes.forEach(slot => {
        const slotStart = timeToMinutes(slot);
        const slotEnd = slotStart + 90;
        if (slotStart < bEnd && bStart < slotEnd) {
          blocked.add(slot.trim());
        }
      });
    });

    // 2. If selected date is today, block past timeslots
    if (selectedDate && isSameDay(selectedDate, new Date())) {
      const currentHour = new Date().getHours();
      const currentMinute = new Date().getMinutes();
      availableTimes.forEach(t => {
        const [h, m] = t.split(':').map(Number);
        if (h < currentHour || (h === currentHour && m <= currentMinute)) {
          blocked.add(t.trim());
        }
      });
    }

    return Array.from(blocked);
  }, [rawBookingsForDate, selectedDate, availableTimes]);

  const openTournaments = useMemo(() => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    return publicTournaments.filter(
      (t) => t.status === "open" && t.date >= todayStr
    );
  }, [publicTournaments]);

  const tournamentDates = useMemo(() => {
    return Array.from(new Set(openTournaments.map((t) => t.date))).sort();
  }, [openTournaments]);

  const tournamentsForSelectedDate = useMemo(() => {
    if (!selectedDate) return [];
    const dateString = format(selectedDate, "yyyy-MM-dd");
    return openTournaments
      .filter((t) => t.date === dateString)
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [selectedDate, openTournaments]);

  return {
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
    globalPricing, bookedTimes: effectiveBookedTimes, loadingTimes, availableTimes, bookedDates,
    openTournaments, tournamentDates, tournamentsForSelectedDate, nyttarsLoungeStatus,
    isVippsTest, pricePerPerson, rawTotalPrice, discountAmount, totalPrice, amountToPay,
    handleApplyDiscount, handleNext, handleBack, handleSubmit
  };
}
