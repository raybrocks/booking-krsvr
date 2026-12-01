export type SeasonKey = "low" | "high";

export type WeeklyHoursMap = Record<string, string[]>;

export type SeasonalSchedules = {
  low: WeeklyHoursMap;
  high: WeeklyHoursMap;
};

export type SeasonalPeriod = {
  id: string;
  startDate: string; // YYYY-MM-DD (inclusive)
  endDate: string; // YYYY-MM-DD (inclusive)
  season: SeasonKey;
  label?: string;
};

export type GeneralSettingsLike = {
  openingHours?: WeeklyHoursMap;
  specialHours?: Record<string, string[]>;
  seasonalSchedules?: Partial<SeasonalSchedules>;
  seasonalPeriods?: SeasonalPeriod[];
  [key: string]: any;
};

export type NormalizedGeneralSettings<T extends Record<string, any> = Record<string, any>> = T & {
  openingHours: WeeklyHoursMap;
  specialHours: Record<string, string[]>;
  seasonalSchedules: SeasonalSchedules;
  seasonalPeriods: SeasonalPeriod[];
};

export const WEEKDAY_KEYS = ["0", "1", "2", "3", "4", "5", "6"] as const;

export const DEFAULT_WEEKLY_HOURS: WeeklyHoursMap = {
  "0": [],
  "1": [],
  "2": [],
  "3": [],
  "4": [],
  "5": [],
  "6": [],
};

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function sanitizeTimeList(times: unknown): string[] {
  if (!Array.isArray(times)) return [];
  const cleaned = times
    .map((t) => (typeof t === "string" ? t.trim() : ""))
    .filter((t) => t.length > 0);
  return Array.from(new Set(cleaned)).sort();
}

export function cloneAndSanitizeWeeklyHours(source?: WeeklyHoursMap | null): WeeklyHoursMap {
  const result: WeeklyHoursMap = {};
  for (const key of WEEKDAY_KEYS) {
    result[key] = sanitizeTimeList(source?.[key]);
  }
  return result;
}

export function formatDateRangeNo(startDate: string, endDate: string): string {
  const fmt = (d: string) => {
    if (!isValidDateString(d)) return d;
    const [y, m, day] = d.split("-");
    return `${day}.${m}.${y}`;
  };
  return startDate === endDate ? fmt(startDate) : `${fmt(startDate)}–${fmt(endDate)}`;
}

export function normalizeSeasonalPeriods(periods: unknown): SeasonalPeriod[] {
  if (!Array.isArray(periods)) return [];
  const normalized: SeasonalPeriod[] = [];
  for (let i = 0; i < periods.length; i++) {
    const raw = periods[i];
    if (!raw || typeof raw !== "object") continue;
    const startDate = typeof (raw as any).startDate === "string" ? (raw as any).startDate.trim() : "";
    const endDate = typeof (raw as any).endDate === "string" ? (raw as any).endDate.trim() : "";
    const season: SeasonKey = (raw as any).season === "high" ? "high" : "low";
    const id =
      typeof (raw as any).id === "string" && (raw as any).id.trim().length > 0
        ? (raw as any).id.trim()
        : `period-${i}-${startDate}-${endDate}`;
    const rawLabel = typeof (raw as any).label === "string" ? (raw as any).label.trim() : "";
    if (!startDate || !endDate) continue;
    normalized.push({
      id,
      startDate,
      endDate,
      season,
      ...(rawLabel ? { label: rawLabel } : {}),
    });
  }
  return normalized.sort((a, b) => {
    const byStart = a.startDate.localeCompare(b.startDate);
    if (byStart !== 0) return byStart;
    return a.endDate.localeCompare(b.endDate);
  });
}

/**
 * Normalizes `Setting (key = 'general')` so `seasonalSchedules.low`, `seasonalSchedules.high`,
 * `seasonalPeriods`, `specialHours`, and legacy `openingHours` are always consistent.
 * Legacy `openingHours` stays synchronized with `seasonalSchedules.low`.
 */
export function normalizeGeneralSettings<T extends Record<string, any>>(
  general?: T | null
): NormalizedGeneralSettings<T> {
  const base = (general && typeof general === "object" ? { ...general } : {}) as T;
  const legacyOpeningHours = cloneAndSanitizeWeeklyHours(
    (base as GeneralSettingsLike).openingHours || DEFAULT_WEEKLY_HOURS
  );

  const rawSeasonal = (base as GeneralSettingsLike).seasonalSchedules;
  const low =
    rawSeasonal && typeof rawSeasonal === "object" && rawSeasonal.low
      ? cloneAndSanitizeWeeklyHours(rawSeasonal.low)
      : cloneAndSanitizeWeeklyHours(legacyOpeningHours);

  const high =
    rawSeasonal && typeof rawSeasonal === "object" && rawSeasonal.high
      ? cloneAndSanitizeWeeklyHours(rawSeasonal.high)
      : cloneAndSanitizeWeeklyHours(low);

  const rawSpecial = (base as GeneralSettingsLike).specialHours;
  const specialHours: Record<string, string[]> = {};
  if (rawSpecial && typeof rawSpecial === "object") {
    for (const dateKey of Object.keys(rawSpecial)) {
      specialHours[dateKey] = sanitizeTimeList(rawSpecial[dateKey]);
    }
  }

  const seasonalPeriods = normalizeSeasonalPeriods(
    (base as GeneralSettingsLike).seasonalPeriods
  );

  return {
    ...base,
    openingHours: cloneAndSanitizeWeeklyHours(low),
    specialHours,
    seasonalSchedules: {
      low,
      high,
    },
    seasonalPeriods,
  };
}

export function getScheduleWeekdayKey(dateStr: string): string {
  if (!isValidDateString(dateStr)) return "0";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return String(dt.getUTCDay());
}

export function findMatchingSeasonalPeriod(
  dateStr: string,
  general?: GeneralSettingsLike | null
): SeasonalPeriod | null {
  if (!isValidDateString(dateStr) || !general) return null;
  const periods = normalizeSeasonalPeriods(general.seasonalPeriods);
  for (const period of periods) {
    if (period.startDate <= dateStr && dateStr <= period.endDate) {
      return period;
    }
  }
  return null;
}

export function getSeasonForDate(
  dateStr: string,
  general?: GeneralSettingsLike | null
): SeasonKey {
  const match = findMatchingSeasonalPeriod(dateStr, general);
  return match ? match.season : "low";
}

/**
 * Returns the weekly start times for `dateStr` from its resolved season (`high` or `low`),
 * ignoring any `specialHours` date override.
 */
export function getWeeklyTimesForDate(
  dateStr: string,
  general?: GeneralSettingsLike | null
): string[] {
  if (!general || !isValidDateString(dateStr)) return [];
  const normalized = normalizeGeneralSettings(general);
  const season = getSeasonForDate(dateStr, normalized);
  const weekdayKey = getScheduleWeekdayKey(dateStr);
  return [...(normalized.seasonalSchedules[season]?.[weekdayKey] || [])];
}

/**
 * Resolves available start times for `dateStr`.
 * Priority:
 * 1. `specialHours[dateStr]` if present (including `[]` for manually closed dates, even in high season)
 * 2. Matching inclusive `seasonalPeriods` -> `seasonalSchedules[period.season][weekday]`
 * 3. Default `low` season -> `seasonalSchedules.low[weekday]` (synced with `openingHours`)
 */
export function getAvailableTimesForDate(
  dateStr: string,
  general?: GeneralSettingsLike | null
): string[] {
  if (!general || !isValidDateString(dateStr)) return [];
  if (
    general.specialHours &&
    Object.prototype.hasOwnProperty.call(general.specialHours, dateStr)
  ) {
    return sanitizeTimeList(general.specialHours[dateStr]);
  }
  return getWeeklyTimesForDate(dateStr, general);
}

export function hasSpecialHoursOverride(
  dateStr: string,
  general?: GeneralSettingsLike | null
): boolean {
  return Boolean(
    general?.specialHours &&
      Object.prototype.hasOwnProperty.call(general.specialHours, dateStr)
  );
}

export type PeriodValidationResult =
  | { valid: true }
  | { valid: false; error: string; conflictingPeriod?: SeasonalPeriod };

export function validateSeasonalPeriod(
  candidate: {
    startDate: string;
    endDate: string;
    season: SeasonKey;
    label?: string;
  },
  existingPeriods: SeasonalPeriod[],
  excludeId?: string
): PeriodValidationResult {
  const startDate = candidate.startDate?.trim();
  const endDate = candidate.endDate?.trim();

  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    return {
      valid: false,
      error: "Velg gyldig fra-dato og til-dato.",
    };
  }

  if (endDate < startDate) {
    return {
      valid: false,
      error: "Til-dato kan ikke være tidligere enn fra-dato.",
    };
  }

  if (candidate.season !== "low" && candidate.season !== "high") {
    return {
      valid: false,
      error: "Velg en gyldig ukeplan (Lavsesong eller Høysesong).",
    };
  }

  for (const existing of existingPeriods) {
    if (excludeId && existing.id === excludeId) continue;
    if (startDate <= existing.endDate && existing.startDate <= endDate) {
      const seasonLabel = existing.season === "high" ? "Høysesong" : "Lavsesong";
      const periodName = existing.label ? `«${existing.label}» (${seasonLabel})` : seasonLabel;
      return {
        valid: false,
        error: `Perioden overlapper med ${periodName} (${formatDateRangeNo(existing.startDate, existing.endDate)}). Rediger eller forkort en av periodene slik at ingen datoer overlapper.`,
        conflictingPeriod: existing,
      };
    }
  }

  return { valid: true };
}

export function validateAllSeasonalPeriods(
  periods: SeasonalPeriod[]
): PeriodValidationResult {
  const checked: SeasonalPeriod[] = [];
  for (const period of periods) {
    const res = validateSeasonalPeriod(period, checked);
    if (!res.valid) {
      return res;
    }
    checked.push(period);
  }
  return { valid: true };
}

export function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr || typeof timeStr !== "string" || !timeStr.includes(":")) return null;
  const [hStr, mStr] = timeStr.trim().split(":");
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

export function getBlockedSlotsForDate(
  candidateSlots: string[],
  bookingsOnDate: Array<{
    id?: string;
    time?: string | null;
    duration?: number | null;
    status?: string | null;
    createdAt?: string | Date | null;
  }>,
  options?: {
    excludeBookingId?: string;
    ignoreExpiredPending?: boolean;
  }
): string[] {
  const blocked = new Set<string>();
  const now = Date.now();
  const ignoreExpiredPending = options?.ignoreExpiredPending ?? true;

  for (const b of bookingsOnDate) {
    if (!b || !b.time) continue;
    if (options?.excludeBookingId && b.id === options.excludeBookingId) continue;

    const statusLower = (b.status || "").toLowerCase();
    if (statusLower === "cancelled" || statusLower === "terminated") continue;

    if (ignoreExpiredPending && statusLower === "pending" && b.createdAt) {
      const createdMs =
        b.createdAt instanceof Date
          ? b.createdAt.getTime()
          : new Date(b.createdAt).getTime();
      if (!isNaN(createdMs) && now - createdMs > 15 * 60 * 1000) {
        continue;
      }
    }

    const bookingTimeTrimmed = b.time.trim();
    blocked.add(bookingTimeTrimmed);

    const bStart = parseTimeToMinutes(bookingTimeTrimmed);
    if (bStart === null) continue;
    const bDuration = Number(b.duration) || 90;
    const bEnd = bStart + bDuration;

    for (const slot of candidateSlots) {
      const slotTrimmed = slot.trim();
      const slotStart = parseTimeToMinutes(slotTrimmed);
      if (slotStart === null) continue;
      const slotEnd = slotStart + 90;
      if (slotStart < bEnd && bStart < slotEnd) {
        blocked.add(slotTrimmed);
      }
    }
  }

  return Array.from(blocked);
}
