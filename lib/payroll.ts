export interface PayrollEmployeeLike {
  id: string;
  name: string;
  email?: string;
  role?: string;
  isActive?: boolean;
  hourlyRate?: number | null;
  eveningSupplement?: number | null;
}

export interface PayrollTimeEntryLike {
  id: string;
  employeeId: string;
  date: string; // "YYYY-MM-DD"
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  hours: number;
  eveningHours: number;
  note?: string | null;
  invoicedAt?: string | Date | null;
  employee?: PayrollEmployeeLike | null;
}

export type ParsePayRateResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

const MAX_PAY_RATE = 100000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Parses an optional NOK hourly rate or supplement.
 * Accepts number or string with comma/dot decimals (e.g. "230", "230,50").
 * Empty / null / undefined resolves to null.
 */
export function parseOptionalPayRate(raw: unknown, fieldLabel = "Sats"): ParsePayRateResult {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return { ok: false, error: `${fieldLabel} må være et gyldig tall.` };
    }
    if (raw < 0) {
      return { ok: false, error: `${fieldLabel} kan ikke være negativ.` };
    }
    if (raw > MAX_PAY_RATE) {
      return { ok: false, error: `${fieldLabel} kan ikke være høyere enn ${MAX_PAY_RATE} kr/t.` };
    }
    return { ok: true, value: round2(raw) };
  }
  if (typeof raw === "string") {
    const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
    if (!cleaned) {
      return { ok: true, value: null };
    }
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
      return { ok: false, error: `${fieldLabel} må være et gyldig tall (f.eks. 230 eller 230,50).` };
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      return { ok: false, error: `${fieldLabel} må være et gyldig tall.` };
    }
    if (parsed < 0) {
      return { ok: false, error: `${fieldLabel} kan ikke være negativ.` };
    }
    if (parsed > MAX_PAY_RATE) {
      return { ok: false, error: `${fieldLabel} kan ikke være høyere enn ${MAX_PAY_RATE} kr/t.` };
    }
    return { ok: true, value: round2(parsed) };
  }
  return { ok: false, error: `${fieldLabel} må være et gyldig tall.` };
}

export function isValidIsoDate(dateStr: unknown): dateStr is string {
  if (typeof dateStr !== "string" || !DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTimeString(timeStr: unknown): timeStr is string {
  return typeof timeStr === "string" && TIME_RE.test(timeStr);
}

/**
 * Calculates shift duration and evening/Sunday supplement hours.
 * Timezone-safe: parses YYYY-MM-DD at 12:00 UTC to determine Sunday accurately.
 * - Sundays: all hours qualify for evening/Sunday supplement.
 * - Mon–Sat: hours after 18:00 qualify (supports shifts crossing midnight).
 */
export function calculateShiftHours(
  startTime: string,
  endTime: string,
  dateStr: string
): { totalHours: number; eveningHours: number } {
  const [sH, sM] = startTime.split(":").map(Number);
  const [eH, eM] = endTime.split(":").map(Number);

  const startDecimal = sH + sM / 60;
  let endDecimal = eH + eM / 60;

  if (endDecimal <= startDecimal) {
    endDecimal += 24;
  }

  const totalHours = endDecimal - startDecimal;
  const datePart = dateStr.slice(0, 10);
  const isSunday = new Date(`${datePart}T12:00:00Z`).getUTCDay() === 0;
  let eveningHours = 0;

  if (isSunday) {
    eveningHours = totalHours;
  } else {
    const eveningStart = 18;
    const overlapStart = Math.max(startDecimal, eveningStart);
    if (endDecimal > overlapStart) {
      eveningHours = endDecimal - overlapStart;
    }
  }

  return {
    totalHours: round2(totalHours),
    eveningHours: round2(eveningHours),
  };
}

export interface EntryPayBreakdown {
  hasPayRate: boolean;
  basePay: number | null;
  supplementPay: number | null;
  totalPay: number | null;
}

export function calculateEntryPay(
  hours: number,
  eveningHours: number,
  hourlyRate: number | null | undefined,
  eveningSupplement: number | null | undefined
): EntryPayBreakdown {
  if (hourlyRate === null || hourlyRate === undefined || !Number.isFinite(hourlyRate)) {
    return {
      hasPayRate: false,
      basePay: null,
      supplementPay: null,
      totalPay: null,
    };
  }
  const safeSupp =
    eveningSupplement !== null && eveningSupplement !== undefined && Number.isFinite(eveningSupplement)
      ? eveningSupplement
      : 0;
  const basePay = round2(hours * hourlyRate);
  const supplementPay = round2(eveningHours * safeSupp);
  return {
    hasPayRate: true,
    basePay,
    supplementPay,
    totalPay: round2(basePay + supplementPay),
  };
}

/**
 * Returns ISO-8601 week number and week-year for a YYYY-MM-DD date string using UTC math.
 */
export function getIsoWeekAndYear(dateStr: string): { week: number; year: number } {
  const datePart = dateStr.slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const isoYear = dt.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: isoYear };
}

const MONTH_NAMES_NO = [
  "januar",
  "februar",
  "mars",
  "april",
  "mai",
  "juni",
  "juli",
  "august",
  "september",
  "oktober",
  "november",
  "desember",
];

const MONTH_SHORT_NO = [
  "jan",
  "feb",
  "mar",
  "apr",
  "mai",
  "jun",
  "jul",
  "aug",
  "sep",
  "okt",
  "nov",
  "des",
];

/**
 * Returns start/end YYYY-MM-DD strings (Mon..Sun) and a Norwegian display range for an ISO week.
 */
export function getIsoWeekDateRange(
  isoYear: number,
  week: number
): { start: string; end: string; label: string } {
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Day - 1));

  const monday = new Date(week1Monday);
  monday.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const fmtIso = (dt: Date) => dt.toISOString().slice(0, 10);
  const fmtShort = (dt: Date) =>
    `${dt.getUTCDate()}. ${MONTH_SHORT_NO[dt.getUTCMonth()]}`;

  return {
    start: fmtIso(monday),
    end: fmtIso(sunday),
    label: `${fmtShort(monday)} – ${fmtShort(sunday)}`,
  };
}

export function getMonthInfo(
  year: number,
  monthIndex0: number
): {
  year: number;
  monthIndex0: number;
  monthName: string;
  label: string;
  start: string;
  end: string;
} {
  const normalized = new Date(Date.UTC(year, monthIndex0, 1));
  const y = normalized.getUTCFullYear();
  const m = normalized.getUTCMonth();
  const monthName = MONTH_NAMES_NO[m];
  const capitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const mm = String(m + 1).padStart(2, "0");
  return {
    year: y,
    monthIndex0: m,
    monthName: capitalized,
    label: `${capitalized} ${y}`,
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export interface EmployeePayrollSummary {
  employeeId: string;
  name: string;
  email: string;
  hourlyRate: number | null;
  eveningSupplement: number | null;
  hasPayRate: boolean;
  shiftCount: number;
  hours: number;
  eveningHours: number;
  basePay: number;
  supplementPay: number;
  totalPay: number;
  invoicedShiftCount: number;
  invoicedHours: number;
  invoicedPay: number;
  unpaidShiftCount: number;
  unpaidHours: number;
  unpaidEveningHours: number;
  unpaidPay: number;
}

export interface PayrollSummaryResult {
  employees: EmployeePayrollSummary[];
  totals: {
    shiftCount: number;
    hours: number;
    eveningHours: number;
    basePay: number;
    supplementPay: number;
    totalPay: number;
    invoicedShiftCount: number;
    invoicedHours: number;
    invoicedPay: number;
    unpaidShiftCount: number;
    unpaidHours: number;
    unpaidEveningHours: number;
    unpaidPay: number;
    hasAnyPayRate: boolean;
    missingRateEmployeeCount: number;
  };
}

export function summarizePayrollByEmployee(
  entries: PayrollTimeEntryLike[]
): PayrollSummaryResult {
  const byEmployee = new Map<string, EmployeePayrollSummary>();

  for (const entry of entries) {
    const emp = entry.employee;
    const empId = entry.employeeId;
    let row = byEmployee.get(empId);
    if (!row) {
      const hourlyRate =
        emp?.hourlyRate !== null && emp?.hourlyRate !== undefined && Number.isFinite(emp.hourlyRate)
          ? emp.hourlyRate
          : null;
      const eveningSupplement =
        emp?.eveningSupplement !== null &&
        emp?.eveningSupplement !== undefined &&
        Number.isFinite(emp.eveningSupplement)
          ? emp.eveningSupplement
          : null;
      row = {
        employeeId: empId,
        name: emp?.name || "Ukjent ansatt",
        email: emp?.email || "",
        hourlyRate,
        eveningSupplement,
        hasPayRate: hourlyRate !== null,
        shiftCount: 0,
        hours: 0,
        eveningHours: 0,
        basePay: 0,
        supplementPay: 0,
        totalPay: 0,
        invoicedShiftCount: 0,
        invoicedHours: 0,
        invoicedPay: 0,
        unpaidShiftCount: 0,
        unpaidHours: 0,
        unpaidEveningHours: 0,
        unpaidPay: 0,
      };
      byEmployee.set(empId, row);
    }

    const hrs = Number(entry.hours) || 0;
    const eve = Number(entry.eveningHours) || 0;
    const pay = calculateEntryPay(hrs, eve, row.hourlyRate, row.eveningSupplement);
    const isInvoiced = Boolean(entry.invoicedAt);

    row.shiftCount += 1;
    row.hours += hrs;
    row.eveningHours += eve;

    if (pay.hasPayRate && pay.basePay !== null && pay.supplementPay !== null && pay.totalPay !== null) {
      row.basePay += pay.basePay;
      row.supplementPay += pay.supplementPay;
      row.totalPay += pay.totalPay;
      if (isInvoiced) {
        row.invoicedPay += pay.totalPay;
      } else {
        row.unpaidPay += pay.totalPay;
      }
    }

    if (isInvoiced) {
      row.invoicedShiftCount += 1;
      row.invoicedHours += hrs;
    } else {
      row.unpaidShiftCount += 1;
      row.unpaidHours += hrs;
      row.unpaidEveningHours += eve;
    }
  }

  const employees = Array.from(byEmployee.values()).map((r) => ({
    ...r,
    hours: round2(r.hours),
    eveningHours: round2(r.eveningHours),
    basePay: round2(r.basePay),
    supplementPay: round2(r.supplementPay),
    totalPay: round2(r.totalPay),
    invoicedHours: round2(r.invoicedHours),
    invoicedPay: round2(r.invoicedPay),
    unpaidHours: round2(r.unpaidHours),
    unpaidEveningHours: round2(r.unpaidEveningHours),
    unpaidPay: round2(r.unpaidPay),
  }));

  employees.sort((a, b) => {
    if (b.unpaidPay !== a.unpaidPay) return b.unpaidPay - a.unpaidPay;
    if (b.totalPay !== a.totalPay) return b.totalPay - a.totalPay;
    if (b.hours !== a.hours) return b.hours - a.hours;
    return a.name.localeCompare(b.name, "nb");
  });

  const totals = employees.reduce(
    (acc, r) => {
      acc.shiftCount += r.shiftCount;
      acc.hours += r.hours;
      acc.eveningHours += r.eveningHours;
      acc.basePay += r.basePay;
      acc.supplementPay += r.supplementPay;
      acc.totalPay += r.totalPay;
      acc.invoicedShiftCount += r.invoicedShiftCount;
      acc.invoicedHours += r.invoicedHours;
      acc.invoicedPay += r.invoicedPay;
      acc.unpaidShiftCount += r.unpaidShiftCount;
      acc.unpaidHours += r.unpaidHours;
      acc.unpaidEveningHours += r.unpaidEveningHours;
      acc.unpaidPay += r.unpaidPay;
      if (r.hasPayRate) acc.hasAnyPayRate = true;
      else acc.missingRateEmployeeCount += 1;
      return acc;
    },
    {
      shiftCount: 0,
      hours: 0,
      eveningHours: 0,
      basePay: 0,
      supplementPay: 0,
      totalPay: 0,
      invoicedShiftCount: 0,
      invoicedHours: 0,
      invoicedPay: 0,
      unpaidShiftCount: 0,
      unpaidHours: 0,
      unpaidEveningHours: 0,
      unpaidPay: 0,
      hasAnyPayRate: false,
      missingRateEmployeeCount: 0,
    }
  );

  return {
    employees,
    totals: {
      ...totals,
      hours: round2(totals.hours),
      eveningHours: round2(totals.eveningHours),
      basePay: round2(totals.basePay),
      supplementPay: round2(totals.supplementPay),
      totalPay: round2(totals.totalPay),
      invoicedHours: round2(totals.invoicedHours),
      invoicedPay: round2(totals.invoicedPay),
      unpaidHours: round2(totals.unpaidHours),
      unpaidEveningHours: round2(totals.unpaidEveningHours),
      unpaidPay: round2(totals.unpaidPay),
    },
  };
}

const nokFormatter = new Intl.NumberFormat("nb-NO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const nokIntFormatter = new Intl.NumberFormat("nb-NO", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const hoursFormatter = new Intl.NumberFormat("nb-NO", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatNok(amount: number): string {
  return `${nokFormatter.format(amount)} kr`;
}

export function formatRateNok(rate: number): string {
  return `${nokIntFormatter.format(rate)} kr/t`;
}

export function formatHours(hours: number): string {
  return `${hoursFormatter.format(hours)} t`;
}

export function formatShortDateNo(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return "";
  if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [y, m, d] = dateStr.slice(0, 10).split("-");
    return `${d}.${m}.${y.slice(-2)}`;
  }
  const dt = new Date(dateStr);
  const d = String(dt.getDate()).padStart(2, "0");
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const y = String(dt.getFullYear()).slice(-2);
  return `${d}.${m}.${y}`;
}
