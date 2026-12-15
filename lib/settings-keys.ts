export const CLOSED_DAY_NOTES_SETTING_KEY = 'closed_day_notes';
export const DISABLED_HEADSETS_SETTING_KEY = 'disabled_headsets';
export const NEWSLETTER_DRAFTS_SETTING_KEY = 'newsletter_drafts';
export const TACTICAL_ARENA_CATALOG_SETTING_KEY = 'tactical_arena_catalog';
export const PUBLIC_SETTING_KEYS = new Set<string>(['general', 'pricing']);
export const CLOSED_REASON_MAX_LENGTH = 240;

export function isPublicSettingKey(key: string): boolean {
  return PUBLIC_SETTING_KEYS.has(key);
}
