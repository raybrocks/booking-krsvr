import { parseTimeToMinutes } from "./opening-hours";

export const MIN_BOOKING_DURATION_MINUTES = 15;
export const MAX_BOOKING_DURATION_MINUTES = 720;
export const DURATION_DELTA_STEPS = [-30, -15, 15, 30, 60, 90] as const;

const PENDING_EXPIRY_MS = 15 * 60 * 1000;

export interface DurationConflict {
  id: string;
  time: string;
  endTime: string;
  duration: number;
  label: string;
  isSystem: boolean;
}

export interface BookingOverlapCandidate {
  id: string;
  time?: string | null;
  duration?: number | null;
  status?: string | null;
  createdAt?: string | Date | null;
  parentBookingId?: string | null;
  bookingType?: string | null;
  paymentType?: string | null;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  internalNotes?: string | null;
  experienceId?: string | null;
}

/**
 * Checks whether a value is a whole number of minutes within [15, 720].
 */
export function isValidBookingDuration(minutes: unknown): minutes is number {
  return (
    typeof minutes === "number" &&
    Number.isInteger(minutes) &&
    minutes >= MIN_BOOKING_DURATION_MINUTES &&
    minutes <= MAX_BOOKING_DURATION_MINUTES
  );
}

/**
 * Clamps any numeric minute input to an integer inside [15, 720].
 */
export function clampBookingDuration(minutes: number): number {
  if (!Number.isFinite(minutes)) return 90;
  return Math.min(
    MAX_BOOKING_DURATION_MINUTES,
    Math.max(MIN_BOOKING_DURATION_MINUTES, Math.round(minutes))
  );
}

function formatMinutesAsClock(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Formats a booking's time range as "HH:MM–HH:MM", wrapping cleanly past midnight.
 */
export function formatBookingTimeRange(startTime: string, durationMinutes: number): string {
  const trimmed = (startTime || "").trim();
  const startMins = parseTimeToMinutes(trimmed);
  if (startMins === null) return trimmed;
  const safeDuration = clampBookingDuration(durationMinutes);
  return `${formatMinutesAsClock(startMins)}–${formatMinutesAsClock(startMins + safeDuration)}`;
}

function buildConflictLabel(b: BookingOverlapCandidate, isSystem: boolean): string {
  if (isSystem) {
    const notes = (b.internalNotes || "").trim();
    if (
      notes &&
      !notes.startsWith("Auto-generert tids-blokk") &&
      notes !== "Manuelt sperret i admin"
    ) {
      const compact = notes.replace(/\s+/g, " ");
      const shortReason = compact.length > 45 ? `${compact.slice(0, 42)}…` : compact;
      return `Sperret tid (${shortReason})`;
    }
    return "Sperret tid";
  }

  const company = (b.companyName || "").trim();
  if (company) return company;

  const fullName = `${b.firstName || ""} ${b.lastName || ""}`.trim();
  if (fullName) return fullName;

  return "Booking";
}

/**
 * Returns active bookings/blocks on the same date that overlap [target.time, target.time + target.duration).
 * Adjacent slots (e.g. ending at 13:30 when the next starts at 13:30) do not overlap.
 */
export function findOverlappingBookings(
  target: { id?: string; time: string; duration: number },
  bookingsOnDate: BookingOverlapCandidate[],
  options?: { nowMs?: number }
): DurationConflict[] {
  const targetStart = parseTimeToMinutes((target.time || "").trim());
  if (targetStart === null) return [];

  const targetDuration = clampBookingDuration(target.duration);
  const targetEnd = targetStart + targetDuration;
  const nowMs = options?.nowMs ?? Date.now();

  const conflicts: DurationConflict[] = [];

  for (const b of bookingsOnDate) {
    if (!b || !b.time) continue;
    if (target.id && (b.id === target.id || b.parentBookingId === target.id)) continue;

    const statusLower = (b.status || "").toLowerCase();
    if (statusLower === "cancelled" || statusLower === "terminated") continue;

    if (statusLower === "pending" && b.createdAt) {
      const createdMs =
        b.createdAt instanceof Date
          ? b.createdAt.getTime()
          : new Date(b.createdAt).getTime();
      if (!Number.isNaN(createdMs) && nowMs - createdMs > PENDING_EXPIRY_MS) {
        continue;
      }
    }

    const trimmedTime = b.time.trim();
    const bStart = parseTimeToMinutes(trimmedTime);
    if (bStart === null) continue;

    const bDuration = Number(b.duration) || 90;
    const bEnd = bStart + bDuration;

    if (bStart < targetEnd && targetStart < bEnd) {
      const isSystem =
        b.bookingType === "system" ||
        b.paymentType === "system" ||
        (b.email || "").toLowerCase().includes("system@sperret") ||
        b.experienceId === "system-slot-block";

      conflicts.push({
        id: b.id,
        time: formatMinutesAsClock(bStart),
        endTime: formatMinutesAsClock(bEnd),
        duration: bDuration,
        label: buildConflictLabel(b, isSystem),
        isSystem,
      });
    }
  }

  return conflicts.sort((a, b) => {
    const aMin = parseTimeToMinutes(a.time) ?? 0;
    const bMin = parseTimeToMinutes(b.time) ?? 0;
    if (aMin !== bMin) return aMin - bMin;
    return a.id.localeCompare(b.id);
  });
}
