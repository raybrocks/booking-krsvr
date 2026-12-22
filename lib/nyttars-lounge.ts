import { parseTimeToMinutes } from "./opening-hours";

export const NYTTARS_LOUNGE_DATE = "2026-12-31";
export const NYTTARS_LOUNGE_TIME = "21:00";
export const NYTTARS_LOUNGE_END_TIME = "01:00";
export const NYTTARS_LOUNGE_DURATION_MINUTES = 240;
export const NYTTARS_LOUNGE_TOTAL_PRICE = 20000;
export const NYTTARS_LOUNGE_DEPOSIT_PRICE = 2000;
export const NYTTARS_LOUNGE_REMAINING_AFTER_DEPOSIT =
  NYTTARS_LOUNGE_TOTAL_PRICE - NYTTARS_LOUNGE_DEPOSIT_PRICE;
export const NYTTARS_LOUNGE_MIN_PLAYERS = 15;
export const NYTTARS_LOUNGE_MAX_PLAYERS = 40;
export const NYTTARS_LOUNGE_AGE_LIMIT = "20+";
export const NYTTARS_LOUNGE_DEADLINE_ISO = "2026-12-30T23:59:59+01:00";
export const NYTTARS_LOUNGE_BOOKING_MARKER = "[NYTTARSLOUNGE]";

const NYTTARS_LOUNGE_START_MINS = 21 * 60; // 1260
const NYTTARS_LOUNGE_END_MINS = NYTTARS_LOUNGE_START_MINS + NYTTARS_LOUNGE_DURATION_MINUTES; // 1500
const PENDING_EXPIRY_MS = 15 * 60 * 1000;

export interface NyttarsLoungeStatus {
  available: boolean;
  isSoldOut: boolean;
  isPastDeadline: boolean;
  isVisibleInCalendar: boolean;
  deadlineIso: string;
}

export type NyttarsLoungePaymentPlan = "full" | "deposit";

/**
 * Returns YYYY-MM-DD in Europe/Oslo timezone for reliable Norwegian date comparisons.
 */
function getOsloDateString(now: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Oslo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value ?? "1970";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const d = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${d}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function isNyttarsLoungePastDeadline(now: Date = new Date()): boolean {
  return now.getTime() > new Date(NYTTARS_LOUNGE_DEADLINE_ISO).getTime();
}

export function isNyttarsLoungeVisibleInCalendar(now: Date = new Date()): boolean {
  return getOsloDateString(now) <= NYTTARS_LOUNGE_DATE;
}

export function isNyttarsLoungeBooking(booking: {
  internalNotes?: string | null;
  companyName?: string | null;
}): boolean {
  const notes = (booking.internalNotes || "").trim();
  if (notes.includes(NYTTARS_LOUNGE_BOOKING_MARKER)) return true;
  return (booking.companyName || "").trim().toLowerCase() === "nyttårslounge";
}

export interface NyttarsLoungeOverlapCandidate {
  time?: string | null;
  duration?: number | null;
  status?: string | null;
  createdAt?: Date | string | null;
}

/**
 * Checks whether any active confirmed or unexpired pending (<15 min) booking
 * on 2026-12-31 overlaps the Nyttårslounge window [21:00, 01:00).
 * Note: 19:30 with 90 min duration ends exactly at 21:00 (1260), so it does NOT overlap.
 */
export function hasActiveNyttarsLoungeOverlap(
  bookings: NyttarsLoungeOverlapCandidate[],
  nowMs: number = Date.now()
): boolean {
  for (const b of bookings) {
    const status = (b.status || "").toLowerCase();
    if (status === "cancelled" || status === "terminated") continue;
    if (status === "pending" && b.createdAt) {
      const createdAtMs =
        typeof b.createdAt === "string"
          ? new Date(b.createdAt).getTime()
          : b.createdAt.getTime();
      if (Number.isFinite(createdAtMs) && nowMs - createdAtMs > PENDING_EXPIRY_MS) {
        continue;
      }
    }

    const start = parseTimeToMinutes(b.time || "");
    if (start === null) continue;
    const duration = Number(b.duration) > 0 ? Number(b.duration) : 90;
    const end = start + duration;

    if (start < NYTTARS_LOUNGE_END_MINS && end > NYTTARS_LOUNGE_START_MINS) {
      return true;
    }
  }
  return false;
}
