import { clampBookingDuration } from "./booking-duration";
import { parseTimeToMinutes } from "./opening-hours";
import {
  clampSquadCount,
  getDefaultSquadName,
  type PlayerHeadsetOverride,
  type PlayerTeamsConfig,
} from "./tactical-arena";

export type TournamentStatus = "draft" | "open" | "closed" | "completed" | "cancelled";
export type TournamentRegistrationStatus =
  | "pending_payment"
  | "confirmed"
  | "waitlist"
  | "cancelled";
export type TournamentPricingMode = "per_player" | "per_team";
export type TournamentPaymentType = "vipps" | "terminal";

export const TOURNAMENT_STATUSES = [
  "draft",
  "open",
  "closed",
  "completed",
  "cancelled",
] as const;

export const TOURNAMENT_PRICING_MODES = ["per_player", "per_team"] as const;

const PENDING_RESERVATION_EXPIRY_MS = 15 * 60 * 1000;
const CAPTAIN_CANCEL_CUTOFF_MS = 48 * 60 * 60 * 1000;

export interface TournamentLike {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  bannerImage?: string | null;
  description: string;
  practicalInfo?: string | null;
  date: string;
  time: string;
  duration: number;
  experienceId: string;
  ageLimit?: string | null;
  minPlayersPerTeam: number;
  maxPlayersPerTeam: number;
  maxTeams: number;
  pricingMode: string;
  priceAmount: number;
  allowVipps: boolean;
  allowTerminal: boolean;
  showPublicTeams: boolean;
  allowWaitlist: boolean;
  status: string;
  bookingId?: string | null;
  experience?: {
    id?: string;
    name?: string | null;
    nameEn?: string | null;
    picture?: string | null;
  } | null;
}

export interface TournamentRegistrationLike {
  id: string;
  tournamentId?: string;
  teamName: string;
  players: number;
  playerNames?: string[];
  captainName?: string;
  captainEmail?: string;
  captainPhone?: string;
  note?: string | null;
  status: string;
  paymentType?: string;
  totalPrice?: number;
  amountPaid?: number;
  paymentRef?: string | null;
  isPaid?: boolean;
  paidAt?: Date | string | null;
  manageToken?: string;
  createdAt: Date | string;
}

export interface PublicTournamentTeam {
  id: string;
  teamName: string;
  players: number;
}

export interface PublicTournamentSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  bannerImage: string | null;
  description: string;
  practicalInfo: string | null;
  date: string;
  time: string;
  duration: number;
  experienceId: string;
  experienceName: string;
  experiencePicture: string | null;
  ageLimit: string | null;
  minPlayersPerTeam: number;
  maxPlayersPerTeam: number;
  maxTeams: number;
  pricingMode: TournamentPricingMode;
  priceAmount: number;
  allowVipps: boolean;
  allowTerminal: boolean;
  showPublicTeams: boolean;
  allowWaitlist: boolean;
  status: TournamentStatus;
  confirmedTeamCount: number;
  activeReservedCount: number;
  spotsLeft: number;
  waitlistCount: number;
  isFull: boolean;
}

export interface PublicTournamentDetail extends PublicTournamentSummary {
  publicTeams: PublicTournamentTeam[];
}

export interface LinkedBookingSyncPayload {
  totalPlayers: number;
  playerNames: string[];
  playerTeams: PlayerTeamsConfig;
}

/**
 * Converts a Norwegian title into a clean URL slug.
 */
export function slugifyTournamentTitle(input: string): string {
  const normalized = (input || "")
    .trim()
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "aa")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return normalized || "turnering";
}

export function formatPlayersPerTeamRange(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`;
}

/**
 * Calculates total NOK price for one registered team.
 */
export function calculateTournamentTeamPrice(
  pricingMode: string,
  priceAmount: number,
  players: number
): number {
  const safePrice = Number.isFinite(priceAmount) && priceAmount > 0 ? priceAmount : 0;
  const safePlayers = Math.max(1, Math.round(Number(players) || 1));
  if (pricingMode === "per_team") {
    return Math.round(safePrice);
  }
  return Math.round(safePrice * safePlayers);
}

/**
 * Returns true if a pending Vipps checkout reservation is still within the 15-minute hold window.
 */
export function isActivePendingReservation(
  reg: { status: string; createdAt: Date | string },
  nowMs: number = Date.now()
): boolean {
  if (reg.status !== "pending_payment") return false;
  const createdMs =
    reg.createdAt instanceof Date
      ? reg.createdAt.getTime()
      : new Date(reg.createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs <= PENDING_RESERVATION_EXPIRY_MS;
}

/**
 * Converts an Oslo local YYYY-MM-DD + HH:MM timestamp to UTC milliseconds accurately.
 */
function parseOsloDateTimeMs(dateStr: string, timeStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test((dateStr || "").trim())) return null;
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec((timeStr || "").trim());
  if (!timeMatch) return null;

  const [y, m, d] = dateStr.trim().split("-").map(Number);
  const hh = Number(timeMatch[1]);
  const mm = Number(timeMatch[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;

  // Approximate in UTC, then adjust using Intl Oslo wall-clock offset (handles CET/CEST DST)
  const approxUtc = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Oslo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(approxUtc));

  const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const osloAtApprox = Date.UTC(
    getPart("year"),
    getPart("month") - 1,
    getPart("day"),
    getPart("hour") % 24,
    getPart("minute"),
    0,
    0
  );
  const offsetMs = osloAtApprox - approxUtc;
  return approxUtc - offsetMs;
}

/**
 * Team captain can self-cancel until 48 hours before tournament start (Oslo time).
 */
export function canCaptainSelfManageCancellation(
  dateStr: string,
  timeStr: string,
  nowMs: number = Date.now()
): boolean {
  const startMs = parseOsloDateTimeMs(dateStr, timeStr);
  if (startMs === null) return false;
  return startMs - nowMs >= CAPTAIN_CANCEL_CUTOFF_MS;
}

/**
 * Builds the linked Booking's `playerNames` and `playerTeams` payload from confirmed registrations,
 * using deterministic player IDs (`trn_<regId>_p<slot>`) so Session Planner overrides remain stable
 * across team additions/cancellations.
 */
export function buildLinkedBookingTeamsPayload(
  registrations: TournamentRegistrationLike[],
  existingPlayerTeams?: PlayerTeamsConfig | null
): LinkedBookingSyncPayload {
  const confirmed = [...registrations]
    .filter((r) => r.status === "confirmed")
    .sort((a, b) => {
      const aTime = new Date(a.createdAt).getTime();
      const bTime = new Date(b.createdAt).getTime();
      if (aTime !== bTime) return aTime - bTime;
      return a.id.localeCompare(b.id);
    });

  const squadCount = clampSquadCount(confirmed.length);
  const squadNames: string[] = [];
  const assignments: number[] = [];
  const playerIds: string[] = [];
  const playerNames: string[] = [];

  for (let sIdx = 0; sIdx < squadCount; sIdx++) {
    const reg = confirmed[sIdx];
    if (!reg) {
      squadNames.push(getDefaultSquadName(sIdx));
      continue;
    }

    const cleanTeamName = reg.teamName.trim() || getDefaultSquadName(sIdx);
    squadNames.push(cleanTeamName);

    const safePlayers = Math.max(1, Math.round(Number(reg.players) || 1));
    const rawNames = Array.isArray(reg.playerNames) ? reg.playerNames : [];

    for (let p = 0; p < safePlayers; p++) {
      const cleanName = typeof rawNames[p] === "string" ? rawNames[p].trim() : "";
      playerNames.push(cleanName || `${cleanTeamName} #${p + 1}`);
      assignments.push(sIdx);
      playerIds.push(`trn_${reg.id}_p${p}`);
    }
  }

  const preservedOverrides: Record<string, PlayerHeadsetOverride> = {};
  if (existingPlayerTeams?.headsetOverrides) {
    const activeIdSet = new Set(playerIds);
    for (const [key, val] of Object.entries(existingPlayerTeams.headsetOverrides)) {
      if (activeIdSet.has(key) && (val === "fixed" || val === "rotating")) {
        preservedOverrides[key] = val;
      }
    }
  }

  return {
    totalPlayers: playerNames.length,
    playerNames,
    playerTeams: {
      enabled: true,
      readyForRoster: true,
      squadCount,
      squadNames,
      assignments,
      playerIds,
      ...(Object.keys(preservedOverrides).length > 0
        ? { headsetOverrides: preservedOverrides }
        : {}),
    },
  };
}

/**
 * Strips all private fields (captainEmail, captainPhone, manageToken, paymentRef, amounts)
 * from a tournament and its registrations for public API consumption.
 */
export function sanitizePublicTournament(
  tournament: TournamentLike,
  registrations: TournamentRegistrationLike[],
  nowMs: number = Date.now()
): PublicTournamentDetail {
  const confirmed = registrations
    .filter((r) => r.status === "confirmed")
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const activePending = registrations.filter((r) =>
    isActivePendingReservation(r, nowMs)
  );
  const waitlist = registrations.filter((r) => r.status === "waitlist");

  const confirmedTeamCount = confirmed.length;
  const activeReservedCount = confirmedTeamCount + activePending.length;
  const maxTeams = Math.max(1, Math.round(Number(tournament.maxTeams) || 1));
  const spotsLeft = Math.max(0, maxTeams - activeReservedCount);
  const isFull = spotsLeft <= 0;

  const publicTeams: PublicTournamentTeam[] = tournament.showPublicTeams
    ? confirmed.map((r) => ({
        id: r.id,
        teamName: r.teamName,
        players: r.players,
      }))
    : [];

  return {
    id: tournament.id,
    slug: tournament.slug,
    title: tournament.title,
    subtitle: tournament.subtitle ?? null,
    bannerImage: tournament.bannerImage ?? null,
    description: tournament.description,
    practicalInfo: tournament.practicalInfo ?? null,
    date: tournament.date,
    time: tournament.time,
    duration: Number(tournament.duration) || 180,
    experienceId: tournament.experienceId,
    experienceName: tournament.experience?.name || "Tactical Arena",
    experiencePicture: tournament.experience?.picture ?? null,
    ageLimit: tournament.ageLimit ?? null,
    minPlayersPerTeam: Number(tournament.minPlayersPerTeam) || 3,
    maxPlayersPerTeam: Number(tournament.maxPlayersPerTeam) || 4,
    maxTeams,
    pricingMode:
      tournament.pricingMode === "per_team" ? "per_team" : "per_player",
    priceAmount: Number(tournament.priceAmount) || 0,
    allowVipps: Boolean(tournament.allowVipps),
    allowTerminal: Boolean(tournament.allowTerminal),
    showPublicTeams: Boolean(tournament.showPublicTeams),
    allowWaitlist: Boolean(tournament.allowWaitlist),
    status: (TOURNAMENT_STATUSES as readonly string[]).includes(tournament.status)
      ? (tournament.status as TournamentStatus)
      : "draft",
    confirmedTeamCount,
    activeReservedCount,
    spotsLeft,
    waitlistCount: waitlist.length,
    isFull,
    publicTeams,
  };
}

export interface ValidatedTournamentInput {
  title: string;
  slug: string;
  subtitle: string | null;
  bannerImage: string | null;
  description: string;
  practicalInfo: string | null;
  date: string;
  time: string;
  duration: number;
  experienceId: string;
  ageLimit: string | null;
  minPlayersPerTeam: number;
  maxPlayersPerTeam: number;
  maxTeams: number;
  pricingMode: TournamentPricingMode;
  priceAmount: number;
  allowVipps: boolean;
  allowTerminal: boolean;
  showPublicTeams: boolean;
  allowWaitlist: boolean;
  status: TournamentStatus;
}

export function validateTournamentInput(
  body: Record<string, unknown>
): { ok: true; data: ValidatedTournamentInput } | { ok: false; error: string } {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3) {
    return { ok: false, error: "Turneringstittel må være minst 3 tegn." };
  }

  const rawSlug = typeof body.slug === "string" && body.slug.trim() ? body.slug : title;
  const slug = slugifyTournamentTitle(rawSlug);
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return { ok: false, error: "Slug kan kun inneholde små bokstaver, tall og bindestrek." };
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!description) {
    return { ok: false, error: "Beskrivelse er påkrevd." };
  }

  const date = typeof body.date === "string" ? body.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: "Oppgi en gyldig dato (YYYY-MM-DD)." };
  }

  const time = typeof body.time === "string" ? body.time.trim() : "";
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { ok: false, error: "Oppgi et gyldig starttidspunkt (HH:MM)." };
  }
  const [hh, mm] = time.split(":");
  const normalizedTime = `${hh.padStart(2, "0")}:${mm}`;

  const duration = clampBookingDuration(Number(body.duration) || 180);
  const minPlayersPerTeam = Math.max(1, Math.min(10, Math.round(Number(body.minPlayersPerTeam) || 3)));
  const maxPlayersPerTeam = Math.max(
    minPlayersPerTeam,
    Math.min(12, Math.round(Number(body.maxPlayersPerTeam) || 4))
  );
  const maxTeams = Math.max(2, Math.min(20, Math.round(Number(body.maxTeams) || 8)));

  const pricingMode: TournamentPricingMode =
    body.pricingMode === "per_team" ? "per_team" : "per_player";
  const priceAmount = Number(body.priceAmount);
  if (!Number.isFinite(priceAmount) || priceAmount < 0) {
    return { ok: false, error: "Oppgi en gyldig pris (0 eller høyere)." };
  }

  const allowVipps = body.allowVipps !== undefined ? Boolean(body.allowVipps) : true;
  const allowTerminal = body.allowTerminal !== undefined ? Boolean(body.allowTerminal) : true;
  if (!allowVipps && !allowTerminal) {
    return { ok: false, error: "Minst én betalingsmåte (Vipps eller Kortterminal) må være aktiv." };
  }

  const rawBanner =
    typeof body.bannerImage === "string" ? body.bannerImage.trim() : "";
  let bannerImage: string | null = null;
  if (rawBanner) {
    const validScheme =
      rawBanner.startsWith("https://") ||
      rawBanner.startsWith("http://") ||
      rawBanner.startsWith("/");
    if (!validScheme || rawBanner.length > 1000) {
      return { ok: false, error: "Ugyldig bilde-URL for bannerbilde." };
    }
    bannerImage = rawBanner;
  }

  const rawStatus = typeof body.status === "string" ? body.status.trim() : "draft";
  const status: TournamentStatus = (TOURNAMENT_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as TournamentStatus)
    : "draft";

  if (status === "open" && !bannerImage) {
    return {
      ok: false,
      error: "Last opp et bannerbilde før du åpner turneringen for påmelding.",
    };
  }

  const experienceId =
    typeof body.experienceId === "string" && body.experienceId.trim()
      ? body.experienceId.trim()
      : "tactical-arena";

  return {
    ok: true,
    data: {
      title,
      slug,
      subtitle: typeof body.subtitle === "string" && body.subtitle.trim() ? body.subtitle.trim() : null,
      bannerImage,
      description,
      practicalInfo:
        typeof body.practicalInfo === "string" && body.practicalInfo.trim()
          ? body.practicalInfo.trim()
          : null,
      date,
      time: normalizedTime,
      duration,
      experienceId,
      ageLimit: typeof body.ageLimit === "string" && body.ageLimit.trim() ? body.ageLimit.trim() : null,
      minPlayersPerTeam,
      maxPlayersPerTeam,
      maxTeams,
      pricingMode,
      priceAmount: Math.round(priceAmount),
      allowVipps,
      allowTerminal,
      showPublicTeams: body.showPublicTeams !== undefined ? Boolean(body.showPublicTeams) : true,
      allowWaitlist: body.allowWaitlist !== undefined ? Boolean(body.allowWaitlist) : true,
      status,
    },
  };
}

export interface ValidatedRegistrationInput {
  teamName: string;
  players: number;
  playerNames: string[];
  playerBirthYears: string[];
  captainName: string;
  captainEmail: string;
  captainPhone: string;
  note: string | null;
  paymentType: TournamentPaymentType;
  acceptedTerms: boolean;
  acceptedNewsletter: boolean;
}

export function normalizeAndValidateBirthYears(
  rawYears: unknown,
  players: number,
  playerNames?: string[],
  options?: { requireWhenNamed?: boolean; referenceYear?: number }
): { ok: true; data: string[] } | { ok: false; error: string } {
  const refYear = options?.referenceYear ?? new Date().getFullYear();
  const requireWhenNamed = options?.requireWhenNamed ?? false;
  const arr = Array.isArray(rawYears) ? rawYears : [];
  const result: string[] = [];

  for (let idx = 0; idx < players; idx++) {
    const rawVal = arr[idx];
    const trimmed =
      typeof rawVal === "string"
        ? rawVal.trim()
        : typeof rawVal === "number" && Number.isFinite(rawVal)
          ? String(Math.round(rawVal))
          : "";

    if (!trimmed) {
      const playerName = playerNames?.[idx]?.trim();
      if (requireWhenNamed && playerName) {
        return {
          ok: false,
          error: `Oppgi 4-sifret fødselsår for ${playerName}.`,
        };
      }
      result.push("");
      continue;
    }

    if (!/^\d{4}$/.test(trimmed)) {
      return {
        ok: false,
        error: "Fødselsår må være 4 siffer (f.eks. 1998).",
      };
    }

    const yearNum = Number(trimmed);
    if (yearNum < 1920 || yearNum > refYear) {
      return {
        ok: false,
        error: `Ugyldig fødselsår (${yearNum}).`,
      };
    }

    result.push(trimmed);
  }

  return { ok: true, data: result };
}

export function calculateAgeFromBirthYear(
  birthYear: string | null | undefined,
  referenceDateOrYear?: string | number
): number | null {
  if (!birthYear) return null;
  const trimmed = String(birthYear).trim();
  if (!/^\d{4}$/.test(trimmed)) return null;
  const year = Number(trimmed);

  let refYear: number;
  if (typeof referenceDateOrYear === "number" && Number.isFinite(referenceDateOrYear)) {
    refYear = Math.round(referenceDateOrYear);
  } else if (
    typeof referenceDateOrYear === "string" &&
    /^\d{4}/.test(referenceDateOrYear.trim())
  ) {
    refYear = Number(referenceDateOrYear.trim().slice(0, 4));
  } else {
    refYear = new Date().getFullYear();
  }

  const age = refYear - year;
  if (age < 0 || age > 120) return null;
  return age;
}

export function summarizeTournamentAges(
  registrations: Array<{ status: string; playerBirthYears?: string[] }>,
  referenceDate?: string
): {
  count: number;
  minAge: number | null;
  maxAge: number | null;
  under18Count: number;
  allAdult: boolean;
} {
  let count = 0;
  let minAge: number | null = null;
  let maxAge: number | null = null;
  let under18Count = 0;

  for (const reg of registrations) {
    if (reg.status !== "confirmed") continue;
    for (const rawYear of reg.playerBirthYears || []) {
      const age = calculateAgeFromBirthYear(rawYear, referenceDate);
      if (age === null) continue;
      count++;
      if (minAge === null || age < minAge) minAge = age;
      if (maxAge === null || age > maxAge) maxAge = age;
      if (age < 18) under18Count++;
    }
  }

  return {
    count,
    minAge,
    maxAge,
    under18Count,
    allAdult: count > 0 && under18Count === 0,
  };
}

export function validateRegistrationInput(
  body: Record<string, unknown>,
  tournament: {
    minPlayersPerTeam: number;
    maxPlayersPerTeam: number;
    allowVipps: boolean;
    allowTerminal: boolean;
  }
): { ok: true; data: ValidatedRegistrationInput } | { ok: false; error: string } {
  const teamName = typeof body.teamName === "string" ? body.teamName.trim() : "";
  if (teamName.length < 2 || teamName.length > 50) {
    return { ok: false, error: "Lagnavn må være mellom 2 og 50 tegn." };
  }

  const players = Math.round(Number(body.players));
  if (
    !Number.isInteger(players) ||
    players < tournament.minPlayersPerTeam ||
    players > tournament.maxPlayersPerTeam
  ) {
    return {
      ok: false,
      error:
        tournament.minPlayersPerTeam === tournament.maxPlayersPerTeam
          ? `Antall spillere på laget må være ${tournament.minPlayersPerTeam}.`
          : `Antall spillere på laget må være mellom ${tournament.minPlayersPerTeam} og ${tournament.maxPlayersPerTeam}.`,
    };
  }

  const rawNames = Array.isArray(body.playerNames) ? body.playerNames : [];
  const playerNames = Array.from({ length: players }, (_, idx) =>
    typeof rawNames[idx] === "string" ? rawNames[idx].trim().slice(0, 60) : ""
  );

  const birthYearsResult = normalizeAndValidateBirthYears(
    body.playerBirthYears,
    players,
    playerNames,
    { requireWhenNamed: true }
  );
  if (!birthYearsResult.ok) {
    return { ok: false, error: birthYearsResult.error };
  }
  const playerBirthYears = birthYearsResult.data;

  const captainName = typeof body.captainName === "string" ? body.captainName.trim() : "";
  if (captainName.length < 2) {
    return { ok: false, error: "Oppgi navn på lagkaptein / kontaktperson." };
  }

  const captainEmail =
    typeof body.captainEmail === "string" ? body.captainEmail.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(captainEmail)) {
    return { ok: false, error: "Oppgi en gyldig e-postadresse." };
  }

  const captainPhone = typeof body.captainPhone === "string" ? body.captainPhone.trim() : "";
  const phoneDigits = captainPhone.replace(/\D/g, "");
  if (phoneDigits.length < 8) {
    return { ok: false, error: "Oppgi et gyldig telefonnummer (minst 8 siffer)." };
  }

  const acceptedTerms = body.acceptedTerms === true;
  if (!acceptedTerms) {
    return { ok: false, error: "Du må godta vilkårene for å melde på laget." };
  }

  const requestedPayment: TournamentPaymentType =
    body.paymentType === "vipps" ? "vipps" : "terminal";
  let paymentType: TournamentPaymentType = requestedPayment;
  if (paymentType === "vipps" && !tournament.allowVipps) {
    if (tournament.allowTerminal) paymentType = "terminal";
    else return { ok: false, error: "Ingen gyldig betalingsmåte er aktiv for turneringen." };
  }
  if (paymentType === "terminal" && !tournament.allowTerminal) {
    if (tournament.allowVipps) paymentType = "vipps";
    else return { ok: false, error: "Ingen gyldig betalingsmåte er aktiv for turneringen." };
  }

  const note =
    typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;

  return {
    ok: true,
    data: {
      teamName,
      players,
      playerNames,
      playerBirthYears,
      captainName,
      captainEmail,
      captainPhone,
      note,
      paymentType,
      acceptedTerms,
      acceptedNewsletter: Boolean(body.acceptedNewsletter),
    },
  };
}

export type BookingDayScheduleItem =
  | {
      kind: "slot";
      time: string;
      isBooked: boolean;
      sortMinutes: number;
    }
  | {
      kind: "tournament";
      tournament: PublicTournamentSummary;
      sortMinutes: number;
    };

/**
 * Checks whether a tournament is open for customer action in the booking calendar.
 */
export function isTournamentActionable(
  tournament: Pick<PublicTournamentSummary, "status" | "isFull" | "allowWaitlist">
): boolean {
  return tournament.status === "open" && (!tournament.isFull || tournament.allowWaitlist);
}

/**
 * Merges regular booking slots and open tournaments for a single date into one
 * chronological schedule, hiding booked slots already covered by an open tournament.
 */
export function buildBookingDaySchedule(
  availableTimes: string[],
  bookedTimes: string[],
  tournamentsForDate: PublicTournamentSummary[]
): BookingDayScheduleItem[] {
  const openTournaments = tournamentsForDate.filter((t) => t.status === "open");
  const tournamentWindows = openTournaments
    .map((t) => {
      const start = parseTimeToMinutes(t.time);
      if (start === null) return null;
      const duration = clampBookingDuration(t.duration || 90);
      return { tournament: t, start, end: start + duration };
    })
    .filter(
      (
        w
      ): w is { tournament: PublicTournamentSummary; start: number; end: number } =>
        w !== null
    );

  const bookedSet = new Set(
    bookedTimes.map((t) => (typeof t === "string" ? t.trim() : String(t)))
  );
  const allSlotTimes = Array.from(
    new Set(
      [...availableTimes, ...bookedTimes].map((t) =>
        typeof t === "string" ? t.trim() : String(t)
      )
    )
  ).filter(Boolean);

  const items: BookingDayScheduleItem[] = [];

  for (const timeStr of allSlotTimes) {
    const isBooked = bookedSet.has(timeStr);
    const slotStart = parseTimeToMinutes(timeStr);
    const slotMinutes = slotStart ?? 0;

    // Suppress booked blocks that overlap with an open tournament shown inline
    if (isBooked && slotStart !== null && tournamentWindows.length > 0) {
      const slotEnd = slotStart + 90;
      const coveredByTournament = tournamentWindows.some(
        (w) => slotStart < w.end && w.start < slotEnd
      );
      if (coveredByTournament) continue;
    }

    items.push({
      kind: "slot",
      time: timeStr,
      isBooked,
      sortMinutes: slotMinutes,
    });
  }

  for (const w of tournamentWindows) {
    items.push({
      kind: "tournament",
      tournament: w.tournament,
      sortMinutes: w.start,
    });
  }

  items.sort((a, b) => {
    if (a.sortMinutes !== b.sortMinutes) return a.sortMinutes - b.sortMinutes;
    if (a.kind === b.kind) return 0;
    return a.kind === "tournament" ? -1 : 1;
  });

  return items;
}
