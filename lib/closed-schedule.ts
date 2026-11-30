export const NORWEGIAN_MONTHS_SHORT = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAI',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OKT',
  'NOV',
  'DES',
];

const NORWEGIAN_WEEKDAYS_SHORT = ['SØN', 'MAN', 'TIR', 'ONS', 'TOR', 'FRE', 'LØR'];

export function getNorwegianWeekday(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  const raw = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'UTC' }).format(dt);
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
}

export function getNorwegianWeekdayShort(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return NORWEGIAN_WEEKDAYS_SHORT[dt.getUTCDay()] || '';
}

export function getDateBadgeParts(dateStr: string): {
  monthUpper: string;
  monthLower: string;
  dayNumber: string;
  year: number;
} {
  if (!dateStr || !dateStr.includes('-')) {
    return { monthUpper: '', monthLower: '', dayNumber: dateStr || '', year: 0 };
  }
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return { monthUpper: '', monthLower: '', dayNumber: dateStr, year: 0 };
  }
  const monthIdx = Math.max(0, Math.min(11, parts[1] - 1));
  const monthUpper = NORWEGIAN_MONTHS_SHORT[monthIdx] || '';
  return {
    monthUpper,
    monthLower: `${monthUpper.toLowerCase()}.`,
    dayNumber: String(parts[2]),
    year: parts[0],
  };
}

export function getIsoWeekInfo(dateStr: string, referenceYear: number): {
  key: string;
  label: string;
} | null {
  if (!dateStr || !dateStr.includes('-')) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const weekYear = dt.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return {
    key: `${weekYear}-W${week}`,
    label: weekYear !== referenceYear ? `Uke ${week} · ${weekYear}` : `Uke ${week}`,
  };
}

export function getBookingTimeRange(startTime: string, durationMinutes?: number): string {
  if (!startTime || !startTime.includes(':')) return startTime || '';
  const [hoursStr, minutesStr] = startTime.split(':');
  const hours = parseInt(hoursStr, 10);
  const minutes = parseInt(minutesStr, 10);
  if (isNaN(hours) || isNaN(minutes)) return startTime;

  const duration = durationMinutes || 90;
  const totalMinutes = hours * 60 + minutes + duration;
  const endHours = Math.floor(totalMinutes / 60) % 24;
  const endMinutes = totalMinutes % 60;

  const endTime = `${String(endHours).padStart(2, '0')}:${String(endMinutes).padStart(2, '0')}`;
  return `${startTime}–${endTime}`;
}

function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr || !timeStr.includes(':')) return null;
  const [hStr, mStr] = timeStr.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function formatMinutesToTime(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function addDaysUtc(dateStr: string, days: number): string {
  const parts = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return dt.toISOString().slice(0, 10);
}

function isStandaloneManualSlotBlock(booking: any): boolean {
  if (!booking || booking.status === 'cancelled' || booking.status === 'terminated') return false;
  if (booking.parentBookingId) return false;
  const email = String(booking.email || '').toLowerCase();
  return (
    booking.experienceId === 'system-slot-block' ||
    (booking.bookingType === 'system' && email.includes('system@sperret'))
  );
}

export interface ClosedScheduleItem {
  id: string;
  kind: 'closed_days' | 'closed_slots';
  startDate: string;
  endDate: string;
  sortTime: string;
  dayCount: number;
  slotCount: number;
  weekdayBadge: string;
  monthBadge: string;
  dayBadge: string;
  timeBadge: string;
  title: string;
  metaLine: string;
  detailLine: string;
  searchableText: string;
}

/**
 * Builds deduplicated, merged "Stengt for booking" schedule entries from:
 * 1) Consecutive full closed days in `specialHours` (arrays with length 0)
 * 2) Standalone manual slot blocks per date (merging adjacent slots on the same date)
 */
export function buildClosedScheduleItems({
  bookings,
  specialHours,
  todayStr,
}: {
  bookings: any[];
  specialHours: Record<string, string[]> | null | undefined;
  todayStr: string;
}): ClosedScheduleItem[] {
  const items: ClosedScheduleItem[] = [];
  const fullClosedDateSet = new Set<string>();

  // 1. Collect & merge consecutive full closed days (`specialHours[date] === []`)
  const closedDayDates = Object.entries(specialHours || {})
    .filter(([date, times]) => date >= todayStr && Array.isArray(times) && times.length === 0)
    .map(([date]) => date)
    .sort();

  const daySpans: Array<{ start: string; end: string; count: number }> = [];
  for (const date of closedDayDates) {
    fullClosedDateSet.add(date);
    const last = daySpans[daySpans.length - 1];
    if (last && addDaysUtc(last.end, 1) === date) {
      last.end = date;
      last.count += 1;
    } else {
      daySpans.push({ start: date, end: date, count: 1 });
    }
  }

  for (const span of daySpans) {
    const startParts = getDateBadgeParts(span.start);
    const endParts = getDateBadgeParts(span.end);
    const startWeekday = getNorwegianWeekday(span.start);
    const endWeekday = getNorwegianWeekday(span.end);

    if (span.count === 1) {
      const searchParts = [
        'stengt for booking',
        'stengt hele dagen',
        'sperret',
        'ferie',
        span.start,
        startWeekday,
        startParts.monthUpper,
      ];
      items.push({
        id: `closed-day-${span.start}`,
        kind: 'closed_days',
        startDate: span.start,
        endDate: span.end,
        sortTime: '00:00',
        dayCount: 1,
        slotCount: 0,
        weekdayBadge: startWeekday.toUpperCase(),
        monthBadge: startParts.monthUpper,
        dayBadge: startParts.dayNumber,
        timeBadge: 'Hele dagen',
        title: 'Stengt for booking',
        metaLine: 'Hele dagen',
        detailLine: 'Stengt i åpningstider / unntaksdato',
        searchableText: searchParts.join(' ').toLowerCase(),
      });
    } else {
      const sameMonth =
        startParts.monthUpper === endParts.monthUpper && startParts.year === endParts.year;
      const monthBadge = sameMonth
        ? startParts.monthUpper
        : `${startParts.monthUpper}–${endParts.monthUpper}`;
      const weekdayBadge = `${getNorwegianWeekdayShort(span.start)}–${getNorwegianWeekdayShort(span.end)}`;
      const dayBadge = `${startParts.dayNumber}–${endParts.dayNumber}`;
      const yearSuffix =
        endParts.year && endParts.year !== startParts.year
          ? ` ${endParts.year}`
          : '';
      const spanDescription = `${startWeekday} ${startParts.dayNumber}. ${startParts.monthLower} – ${endWeekday} ${endParts.dayNumber}. ${endParts.monthLower}${yearSuffix}`;

      const searchParts = [
        'stengt for booking',
        'stengt hele dagen',
        'sperret',
        'ferie',
        `${span.count} dager`,
        span.start,
        span.end,
        spanDescription,
        startParts.monthUpper,
        endParts.monthUpper,
      ];

      items.push({
        id: `closed-days-${span.start}-${span.end}`,
        kind: 'closed_days',
        startDate: span.start,
        endDate: span.end,
        sortTime: '00:00',
        dayCount: span.count,
        slotCount: 0,
        weekdayBadge,
        monthBadge,
        dayBadge,
        timeBadge: 'Hele dagen',
        title: 'Stengt for booking',
        metaLine: `${span.count} dager`,
        detailLine: `${spanDescription} · Stengt i åpningstider`,
        searchableText: searchParts.join(' ').toLowerCase(),
      });
    }
  }

  // 2. Collect & merge manual slot blocks per date (skip dates already fully closed)
  const slotsByDate = new Map<string, Array<{ startMin: number; endMin: number; startStr: string }>>();
  for (const booking of bookings || []) {
    if (!booking?.date || booking.date < todayStr) continue;
    if (fullClosedDateSet.has(booking.date)) continue;
    if (!isStandaloneManualSlotBlock(booking)) continue;

    const startMin = parseTimeToMinutes(booking.time);
    if (startMin === null) continue;
    const duration = Number(booking.duration || 90);
    const entry = slotsByDate.get(booking.date) || [];
    entry.push({ startMin, endMin: startMin + duration, startStr: booking.time });
    slotsByDate.set(booking.date, entry);
  }

  for (const [date, rawSlots] of Array.from(slotsByDate.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const sorted = [...rawSlots].sort((a, b) => a.startMin - b.startMin);
    const mergedRanges: Array<{ startMin: number; endMin: number }> = [];
    for (const slot of sorted) {
      const last = mergedRanges[mergedRanges.length - 1];
      if (last && slot.startMin <= last.endMin) {
        last.endMin = Math.max(last.endMin, slot.endMin);
      } else {
        mergedRanges.push({ startMin: slot.startMin, endMin: slot.endMin });
      }
    }

    const formattedRanges = mergedRanges.map(
      (r) => `${formatMinutesToTime(r.startMin)}–${formatMinutesToTime(r.endMin)}`
    );
    const parts = getDateBadgeParts(date);
    const weekday = getNorwegianWeekday(date);
    const slotCount = sorted.length;
    const isSingleSpan = formattedRanges.length === 1;
    const timeBadge = isSingleSpan ? formattedRanges[0] : `${formattedRanges.length} bolker`;
    const metaLine = slotCount === 1 ? '1 sperret økt' : `${slotCount} sperrede økter`;
    const detailLine = isSingleSpan
      ? 'Manuelt sperret for booking'
      : `${formattedRanges.join(', ')} · Manuelt sperret`;

    const searchParts = [
      'stengt for booking',
      'manuelt sperret',
      'sperret',
      date,
      weekday,
      parts.monthUpper,
      metaLine,
      ...formattedRanges,
    ];

    items.push({
      id: `closed-slots-${date}`,
      kind: 'closed_slots',
      startDate: date,
      endDate: date,
      sortTime: sorted[0].startStr,
      dayCount: 1,
      slotCount,
      weekdayBadge: weekday.toUpperCase(),
      monthBadge: parts.monthUpper,
      dayBadge: parts.dayNumber,
      timeBadge,
      title: 'Stengt for booking',
      metaLine,
      detailLine,
      searchableText: searchParts.join(' ').toLowerCase(),
    });
  }

  return items;
}
