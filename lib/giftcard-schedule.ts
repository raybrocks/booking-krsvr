export const GIFT_CARD_SCHEDULE_HOURS = [
  7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22,
] as const;

export const MAX_SCHEDULE_DAYS = 29;
export const MIN_SCHEDULE_LEAD_MINUTES = 15;
// Leave safety margin below Resend's strict 30-day scheduledAt ceiling for checkout latency
export const MAX_SCHEDULE_HOURS_AHEAD = MAX_SCHEDULE_DAYS * 24 + 23;

const osloPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Oslo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function getOsloParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateStr: string;
} {
  const parts = osloPartsFormatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const year = map.year;
  const month = map.month;
  const day = map.day;
  return {
    year,
    month,
    day,
    hour: map.hour,
    minute: map.minute,
    second: map.second,
    dateStr: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

/**
 * Converts a Norwegian calendar date (YYYY-MM-DD) and whole hour (0..23) in Europe/Oslo
 * to an exact UTC Date, handling both CET (UTC+1) and CEST (UTC+2).
 */
export function buildOsloHourlyDate(dateStr: string, hour: number): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!match) {
    throw new Error(`Ugyldig datoformat: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const h = Math.max(0, Math.min(23, Math.floor(hour)));

  const targetAsUtc = Date.UTC(year, month - 1, day, h, 0, 0, 0);
  let guessMs = targetAsUtc;

  for (let i = 0; i < 2; i += 1) {
    const p = getOsloParts(new Date(guessMs));
    const observedAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    const diffMs = targetAsUtc - observedAsUtc;
    guessMs += diffMs;
  }

  return new Date(guessMs);
}

export function getOsloDateBounds(now: Date = new Date()): {
  minDate: string;
  maxDate: string;
} {
  const today = getOsloParts(now).dateStr;
  const maxRef = new Date(now.getTime() + MAX_SCHEDULE_DAYS * 24 * 60 * 60 * 1000);
  const maxDate = getOsloParts(maxRef).dateStr;
  return { minDate: today, maxDate };
}

export function getAvailableOsloHoursForDate(dateStr: string, now: Date = new Date()): number[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) {
    return [];
  }
  const minAllowedMs = now.getTime() + MIN_SCHEDULE_LEAD_MINUTES * 60 * 1000;
  const maxAllowedMs = now.getTime() + MAX_SCHEDULE_HOURS_AHEAD * 60 * 60 * 1000;

  return GIFT_CARD_SCHEDULE_HOURS.filter((hour) => {
    const candidateMs = buildOsloHourlyDate(dateStr, hour).getTime();
    return candidateMs >= minAllowedMs && candidateMs <= maxAllowedMs;
  });
}

export function validateScheduledSendAt(
  isoInput: string | null | undefined,
  now: Date = new Date()
): { valid: boolean; date: Date | null; error?: string } {
  if (!isoInput) {
    return { valid: true, date: null };
  }

  const parsed = new Date(isoInput);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, date: null, error: 'Ugyldig tidspunkt for planlagt utsendelse.' };
  }

  const minAllowedMs = now.getTime() + MIN_SCHEDULE_LEAD_MINUTES * 60 * 1000;
  if (parsed.getTime() < minAllowedMs) {
    return {
      valid: false,
      date: null,
      error: 'Planlagt utsendelse må være minst 15 minutter frem i tid.',
    };
  }

  const maxAllowedMs = now.getTime() + MAX_SCHEDULE_HOURS_AHEAD * 60 * 60 * 1000;
  if (parsed.getTime() > maxAllowedMs) {
    return {
      valid: false,
      date: null,
      error: 'Planlagt utsendelse kan velges inntil 30 dager frem i tid.',
    };
  }

  return { valid: true, date: parsed };
}

export function computeGiftCardExpiry(baseDate: Date = new Date()): Date {
  const expiry = new Date(baseDate.getTime());
  expiry.setFullYear(expiry.getFullYear() + 1);
  return expiry;
}

export function formatOsloDate(date: Date | string, locale: 'no' | 'en' = 'no'): string {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleDateString(locale === 'en' ? 'en-GB' : 'nb-NO', {
    timeZone: 'Europe/Oslo',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatOsloDateTime(date: Date | string, locale: 'no' | 'en' = 'no'): string {
  const d = date instanceof Date ? date : new Date(date);
  const parts = getOsloParts(d);
  const dateLabel = formatOsloDate(d, locale);
  const hh = String(parts.hour).padStart(2, '0');
  const mm = String(parts.minute).padStart(2, '0');
  return locale === 'en' ? `${dateLabel} at ${hh}:${mm}` : `${dateLabel} kl. ${hh}:${mm}`;
}
