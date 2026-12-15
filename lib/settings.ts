import { prisma } from './prisma';
import { isValidDateString, normalizeGeneralSettings } from './opening-hours';
import { CLOSED_REASON_MAX_LENGTH } from './settings-keys';

export {
  CLOSED_DAY_NOTES_SETTING_KEY,
  CLOSED_REASON_MAX_LENGTH,
  DISABLED_HEADSETS_SETTING_KEY,
  NEWSLETTER_DRAFTS_SETTING_KEY,
  PUBLIC_SETTING_KEYS,
  TACTICAL_ARENA_CATALOG_SETTING_KEY,
  isPublicSettingKey,
} from './settings-keys';

/**
 * Normaliserer dato -> årsak-kart for hele stengte dager.
 * Beholder kun gyldige YYYY-MM-DD-nøkler og ikke-tomme, trimmede strenger (maks 240 tegn).
 */
export function normalizeClosedDayNotes(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [dateKey, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidDateString(dateKey)) continue;
    if (typeof value !== 'string') continue;
    const trimmed = value.trim().slice(0, CLOSED_REASON_MAX_LENGTH);
    if (trimmed.length > 0) {
      result[dateKey] = trimmed;
    }
  }
  return result;
}

/**
 * Returnerer dagens dato i formatet 'YYYY-MM-DD' i norsk tidssone (Europe/Oslo).
 */
export function getTodayOslo(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Oslo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

/**
 * Sjekker om generalSettings har unntaksdatoer i specialHours som er eldre enn i dag.
 * Dersom utgåtte datoer finnes, filtreres de ut og databasen oppdateres asynkront i bakgrunnen.
 * Dagens dato, alle fremtidige datoer, sesongplaner og sesongperioder forblir bevart.
 */
export function cleanupGeneralSettings(generalValue: any): any {
  if (!generalValue || typeof generalValue !== 'object') {
    return generalValue;
  }

  const normalized = normalizeGeneralSettings(generalValue);
  const specialHours = normalized.specialHours;
  if (!specialHours || typeof specialHours !== 'object') {
    return normalized;
  }

  const today = getTodayOslo();
  const dateKeys = Object.keys(specialHours);

  // Finn datoer som er strengt eldre enn i dag
  const expiredDates = dateKeys.filter(dateKey => dateKey < today);
  if (expiredDates.length === 0) {
    return normalized;
  }

  // Lag et nytt specialHours-objekt kun med dagens dato og fremtidige datoer
  const cleanedSpecialHours: Record<string, string[]> = {};
  for (const dateKey of dateKeys) {
    if (dateKey >= today) {
      cleanedSpecialHours[dateKey] = specialHours[dateKey];
    }
  }

  const updatedGeneral = {
    ...normalized,
    specialHours: cleanedSpecialHours,
  };

  // Asynkron lagring til databasen i bakgrunnen uten å forsinke API-responsen
  prisma.setting.update({
    where: { key: 'general' },
    data: { value: updatedGeneral },
  }).catch((err: any) => {
    console.error("Feil ved automatisk opprydding av utgåtte unntaksdatoer i DB:", err);
  });

  return updatedGeneral;
}
