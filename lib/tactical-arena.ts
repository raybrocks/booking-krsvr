export const ALL_HEADSETS = [
  "VR1",
  "VR2",
  "VR3",
  "VR4",
  "VR5",
  "VR6",
  "VR7",
  "VR8",
  "VR9",
  "VR10",
] as const;

export type HeadsetId = (typeof ALL_HEADSETS)[number];

export const DEFAULT_SQUAD_NAMES = [
  "ALFA",
  "BRAVO",
  "CHARLIE",
  "DELTA",
  "ECHO",
  "FOXTROT",
  "GOLF",
  "HOTEL",
  "INDIA",
  "JULIET",
  "KILO",
  "LIMA",
] as const;

export const DISABLED_HEADSETS_SETTING_KEY = "disabled_headsets";
export const TACTICAL_ARENA_EXPERIENCE_ID = "ztiASgjjGIQsoUXCdNIk";
export const TACTICAL_ARENA_ONLINE_MAX_PLAYERS = 12;

export const MANUAL_ARRANGEMENT_IDS = [
  "teambuilding",
  "bursdag",
  "utdrikningslag",
  "julebord",
  "vr-on-site",
  "arrangement",
] as const;

export const MIN_SQUAD_COUNT = 2;
export const MAX_SQUAD_COUNT = 20;

export type TacticalSquadCount = number;
export type PlayerHeadsetOverride = "fixed" | "rotating";

export type PlayerTeamsConfig = {
  enabled?: boolean;
  readyForRoster?: boolean;
  squadCount: number;
  squadNames: string[];
  assignments: number[];
  /** Stabile spiller-ID-er 1:1 med spillerplasser for å hindre index-drift ved omsortering/redigering */
  playerIds?: string[];
  headsetOverrides?: Record<string, PlayerHeadsetOverride>;
  prepReminderDates?: string[];
};

export function getDefaultSquadName(index: number): string {
  if (index >= 0 && index < DEFAULT_SQUAD_NAMES.length) {
    return DEFAULT_SQUAD_NAMES[index];
  }
  return `LAG ${index + 1}`;
}

export function clampSquadCount(raw: unknown, maxCount: number = MAX_SQUAD_COUNT): number {
  const safeMax = Math.max(MIN_SQUAD_COUNT, Math.min(MAX_SQUAD_COUNT, Math.floor(maxCount) || MAX_SQUAD_COUNT));
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return MIN_SQUAD_COUNT;
  return Math.max(MIN_SQUAD_COUNT, Math.min(safeMax, Math.floor(num)));
}

export type TacticalArenaExportPlayer = {
  displayName: string;
  squad: string;
  preferredHeadset?: string;
};

export type TacticalArenaAssignedPlayer = TacticalArenaExportPlayer & {
  playerIndex: number;
  playerId?: string;
  squadIndex: number;
  isRotating: boolean;
};

export type SessionPlanPlayerExportAssignment = {
  playerIndex?: number;
  playerId?: string;
  displayName?: string;
  squadIndex?: number;
  squad?: string;
  fixedHeadset?: string | null;
  isRotating: boolean;
};

export type SessionPlanExportInput = {
  isStale: boolean;
  hasErrors: boolean;
  warnings?: string[];
  players: SessionPlanPlayerExportAssignment[];
};

export type TacticalArenaExportOptions = {
  sessionPlan?: SessionPlanExportInput | null;
  /** Må settes eksplisitt true dersom admin velger gammel eksportlogikk når SessionPlan er utdatert/ugyldig */
  allowFallbackOnInvalidPlan?: boolean;
};

export type TacticalArenaExportResult = {
  players: TacticalArenaExportPlayer[];
  source: "session_plan" | "legacy";
  blocked: boolean;
  warnings: string[];
};

type ExperienceLike = {
  id?: string | null;
  name?: string | null;
  nameEn?: string | null;
  title?: string | null;
};

/**
 * Returns true if the booking or experience refers to Tactical Arena.
 */
export function isTacticalArenaExperience(
  exp?: ExperienceLike | null,
  experienceId?: string | null
): boolean {
  const id = (exp?.id || experienceId || "").trim();
  if (id === TACTICAL_ARENA_EXPERIENCE_ID) return true;
  const candidates = [exp?.name, exp?.nameEn, exp?.title];
  return candidates.some(
    (c) => typeof c === "string" && c.toLowerCase().includes("tactical arena")
  );
}

/**
 * Returns true if the booking or experience is one of the 6 manual arrangement types.
 */
export function isManualArrangementExperience(
  exp?: ExperienceLike | null,
  experienceId?: string | null
): boolean {
  const id = (exp?.id || experienceId || "").trim();
  return (MANUAL_ARRANGEMENT_IDS as readonly string[]).includes(id);
}

/**
 * Single source of truth for whether the Tactical Arena squad & headset module
 * is active on a booking.
 * - Always true for Tactical Arena.
 * - For the 6 manual arrangement types: true only when `rawTeams.enabled === true`
 *   (legacy rows with `playerTeams === null` return false unless enabled in admin).
 */
export function isSquadModuleEnabled(
  exp?: ExperienceLike | null,
  experienceId?: string | null,
  rawTeams?: unknown
): boolean {
  if (isTacticalArenaExperience(exp, experienceId)) return true;
  if (!isManualArrangementExperience(exp, experienceId)) return false;
  if (!rawTeams || typeof rawTeams !== "object" || Array.isArray(rawTeams)) {
    return false;
  }
  return (rawTeams as Record<string, unknown>).enabled === true;
}

/**
 * Returns true when a manual arrangement has squad mode active and is still waiting
 * for admin to configure squad count and mark it ready for the customer.
 */
export function isManualArrangementAwaitingPrep(
  exp?: ExperienceLike | null,
  experienceId?: string | null,
  rawTeams?: unknown
): boolean {
  if (!isManualArrangementExperience(exp, experienceId)) return false;
  if (!isSquadModuleEnabled(exp, experienceId, rawTeams)) return false;
  return (rawTeams as Record<string, unknown>).readyForRoster !== true;
}

/**
 * Returns true when the customer-facing or full squad editor should be shown
 * for a booking (always true for Tactical Arena; true for manual arrangements once
 * `enabled === true && readyForRoster === true`).
 */
export function isRosterSquadEditorReady(
  exp?: ExperienceLike | null,
  experienceId?: string | null,
  rawTeams?: unknown
): boolean {
  if (isTacticalArenaExperience(exp, experienceId)) return true;
  if (!isManualArrangementExperience(exp, experienceId)) return false;
  if (!isSquadModuleEnabled(exp, experienceId, rawTeams)) return false;
  return (rawTeams as Record<string, unknown>).readyForRoster === true;
}

export function createDefaultManualArrangementTeams(
  playerCount: number,
  options?: {
    enabled?: boolean;
    readyForRoster?: boolean;
    squadCount?: number;
  }
): PlayerTeamsConfig {
  const squadCount = clampSquadCount(options?.squadCount ?? 2);
  const squadNames = Array.from({ length: squadCount }, (_, i) => getDefaultSquadName(i));
  return {
    enabled: options?.enabled ?? true,
    readyForRoster: options?.readyForRoster ?? false,
    squadCount,
    squadNames,
    assignments: getBalancedContiguousAssignments(playerCount, squadCount),
  };
}

/**
 * Normalizes a list of disabled headset IDs against VR1–VR10 in canonical order.
 */
export function normalizeDisabledHeadsets(raw: unknown): HeadsetId[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const upper = item.trim().toUpperCase();
    if ((ALL_HEADSETS as readonly string[]).includes(upper)) {
      set.add(upper);
    }
  }
  return ALL_HEADSETS.filter((h) => set.has(h));
}

function getBalancedContiguousAssignments(
  count: number,
  squadCount: TacticalSquadCount
): number[] {
  const safeCount = Math.max(0, count);
  const assignments: number[] = [];
  if (safeCount === 0) return assignments;

  const baseSize = Math.floor(safeCount / squadCount);
  const remainder = safeCount % squadCount;
  for (let s = 0; s < squadCount; s++) {
    const target = baseSize + (s < remainder ? 1 : 0);
    for (let k = 0; k < target; k++) {
      assignments.push(s);
    }
  }
  return assignments;
}

function pickSmallestSquad(assignments: number[], squadCount: TacticalSquadCount): number {
  const counts = Array.from({ length: squadCount }, () => 0);
  for (const a of assignments) {
    if (a >= 0 && a < squadCount) counts[a]++;
  }
  let bestIdx = 0;
  for (let s = 1; s < squadCount; s++) {
    if (counts[s] < counts[bestIdx]) bestIdx = s;
  }
  return bestIdx;
}

/**
 * Creates default balanced squad configuration for `playerCount` players.
 */
export function createDefaultPlayerTeams(
  playerCount: number,
  squadCount: TacticalSquadCount = 2
): PlayerTeamsConfig {
  const safeSquadCount = clampSquadCount(squadCount);
  return {
    squadCount: safeSquadCount,
    squadNames: Array.from({ length: safeSquadCount }, (_, i) => getDefaultSquadName(i)),
    assignments: getBalancedContiguousAssignments(playerCount, safeSquadCount),
  };
}

function sanitizeSquadNames(
  rawNames: unknown,
  squadCount: TacticalSquadCount
): string[] {
  const result: string[] = [];
  const arr = Array.isArray(rawNames) ? rawNames : [];
  for (let i = 0; i < squadCount; i++) {
    const raw = arr[i];
    const trimmed = typeof raw === "string" ? raw.trim().slice(0, 24) : "";
    result.push(trimmed || getDefaultSquadName(i));
  }
  return result;
}

function generateStablePlayerId(): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) {
    return `pl_${randomUuid.replace(/-/g, "").slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36).slice(-4);
  return `pl_${time}${rand}`;
}

/**
 * Ensures a unique stable `playerId` array of length `playerCount`, preserving valid existing IDs.
 */
export function ensurePlayerIds(existing: unknown, playerCount: number): string[] {
  const safeCount = Math.max(0, playerCount);
  const rawArr = Array.isArray(existing) ? existing : [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (let i = 0; i < safeCount; i++) {
    const candidate = typeof rawArr[i] === "string" ? rawArr[i].trim() : "";
    if (candidate && candidate.length <= 64 && !seen.has(candidate)) {
      seen.add(candidate);
      result.push(candidate);
    } else {
      let fresh = generateStablePlayerId();
      while (seen.has(fresh)) {
        fresh = generateStablePlayerId();
      }
      seen.add(fresh);
      result.push(fresh);
    }
  }

  return result;
}

/**
 * Resolves manual headset override for a player, checking `playerId` key first and
 * falling back to legacy numeric index string `"0"`.
 */
export function resolvePlayerHeadsetOverride(
  overrides: Record<string, PlayerHeadsetOverride> | undefined,
  playerIndex: number,
  playerId?: string
): PlayerHeadsetOverride | undefined {
  if (!overrides) return undefined;
  if (playerId) {
    const byId = overrides[playerId];
    if (byId === "fixed" || byId === "rotating") return byId;
  }
  const byIdx = overrides[String(playerIndex)];
  if (byIdx === "fixed" || byIdx === "rotating") return byIdx;
  return undefined;
}

/**
 * Ensures `playerIds` is populated on `PlayerTeamsConfig` and migrates any legacy
 * numeric-index `headsetOverrides` keys onto their matching `playerId`.
 */
export function migratePlayerTeamsToStableIds(
  current: PlayerTeamsConfig | null | undefined,
  playerCount: number
): PlayerTeamsConfig {
  const safeCount = Math.max(0, playerCount);
  const base = normalizePlayerTeams(current, safeCount) || createDefaultPlayerTeams(safeCount, 2);
  const playerIds = ensurePlayerIds(base.playerIds, safeCount);
  const nextOverrides: Record<string, PlayerHeadsetOverride> = {};

  if (base.headsetOverrides) {
    const validIds = new Set(playerIds);
    for (const [key, val] of Object.entries(base.headsetOverrides)) {
      if (val !== "fixed" && val !== "rotating") continue;
      if (validIds.has(key)) {
        nextOverrides[key] = val;
        continue;
      }
      if (/^\d+$/.test(key)) {
        const idx = Number(key);
        if (idx >= 0 && idx < safeCount && !nextOverrides[playerIds[idx]]) {
          nextOverrides[playerIds[idx]] = val;
        }
      }
    }
  }

  const migrated: PlayerTeamsConfig = {
    ...base,
    playerIds,
  };
  if (Object.keys(nextOverrides).length > 0) {
    migrated.headsetOverrides = nextOverrides;
  } else {
    delete migrated.headsetOverrides;
  }
  return migrated;
}

function sanitizeHeadsetOverrides(
  rawOverrides: unknown,
  playerCount: number,
  playerIds?: string[]
): Record<string, PlayerHeadsetOverride> | undefined {
  if (!rawOverrides || typeof rawOverrides !== "object" || Array.isArray(rawOverrides)) {
    return undefined;
  }
  const validIdSet = playerIds ? new Set(playerIds) : null;
  const clean: Record<string, PlayerHeadsetOverride> = {};
  for (const [key, val] of Object.entries(rawOverrides as Record<string, unknown>)) {
    if (val !== "fixed" && val !== "rotating") continue;
    if (validIdSet && validIdSet.has(key)) {
      clean[key] = val;
      continue;
    }
    if (/^\d+$/.test(key)) {
      const idx = Number(key);
      if (Number.isInteger(idx) && idx >= 0 && idx < playerCount) {
        clean[String(idx)] = val;
      }
    }
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function sanitizePrepReminderDates(rawDates: unknown): string[] | undefined {
  if (!Array.isArray(rawDates)) return undefined;
  const set = new Set<string>();
  for (const d of rawDates) {
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) {
      set.add(d.trim());
    }
  }
  const list = Array.from(set).sort();
  return list.length > 0 ? list : undefined;
}

function attachTeamMetadata(
  base: PlayerTeamsConfig,
  source: Record<string, unknown> | PlayerTeamsConfig | null | undefined,
  playerCount: number
): PlayerTeamsConfig {
  const result: PlayerTeamsConfig = { ...base };
  if (source && typeof source === "object") {
    const src = source as Record<string, unknown>;
    if (typeof src.enabled === "boolean") {
      result.enabled = src.enabled;
    }
    if (typeof src.readyForRoster === "boolean") {
      result.readyForRoster = src.readyForRoster;
    }
    let syncedPlayerIds: string[] | undefined;
    if (Array.isArray(src.playerIds)) {
      syncedPlayerIds = ensurePlayerIds(src.playerIds, playerCount);
      result.playerIds = syncedPlayerIds;
    }
    const overrides = sanitizeHeadsetOverrides(src.headsetOverrides, playerCount, syncedPlayerIds);
    if (overrides) {
      result.headsetOverrides = overrides;
    }
    const prepDates = sanitizePrepReminderDates(src.prepReminderDates);
    if (prepDates) {
      result.prepReminderDates = prepDates;
    }
  }
  return result;
}

/**
 * Validates and normalizes `playerTeams` JSON for a given `playerCount`.
 * Returns null if `raw` is empty or not an object.
 */
export function normalizePlayerTeams(
  raw: unknown,
  playerCount: number
): PlayerTeamsConfig | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const squadCount = clampSquadCount(obj.squadCount);
  const squadNames = sanitizeSquadNames(obj.squadNames, squadCount);
  const safeCount = Math.max(0, playerCount);

  const rawAssignments = Array.isArray(obj.assignments) ? obj.assignments : [];
  const assignments: number[] = [];

  for (let i = 0; i < safeCount; i++) {
    const val = rawAssignments[i];
    if (typeof val === "number" && Number.isInteger(val) && val >= 0 && val < squadCount) {
      assignments.push(val);
    } else {
      assignments.push(pickSmallestSquad(assignments, squadCount));
    }
  }

  return attachTeamMetadata(
    {
      squadCount,
      squadNames,
      assignments,
    },
    obj,
    safeCount
  );
}

/**
 * Resizes an existing squad configuration when player count changes,
 * keeping existing squad names, metadata, and assignments intact and balancing new slots.
 */
export function resizePlayerTeams(
  current: PlayerTeamsConfig | null | undefined,
  newCount: number
): PlayerTeamsConfig {
  const safeCount = Math.max(0, newCount);
  if (!current) {
    return createDefaultPlayerTeams(safeCount, 2);
  }
  const squadCount = clampSquadCount(current.squadCount);
  const squadNames = sanitizeSquadNames(current.squadNames, squadCount);
  const nextAssignments = (Array.isArray(current.assignments) ? current.assignments : [])
    .slice(0, safeCount)
    .map((v) => (v >= 0 && v < squadCount ? v : 0));

  while (nextAssignments.length < safeCount) {
    nextAssignments.push(pickSmallestSquad(nextAssignments, squadCount));
  }

  return attachTeamMetadata(
    {
      squadCount,
      squadNames,
      assignments: nextAssignments,
    },
    current,
    safeCount
  );
}

/**
 * Re-balances all `playerCount` players evenly across existing squads (preserving
 * `squadCount`, `squadNames`, and metadata flags).
 */
export function rebalancePlayerTeams(
  playerCount: number,
  current?: PlayerTeamsConfig | null
): PlayerTeamsConfig {
  const safeCount = Math.max(0, playerCount);
  const squadCount = clampSquadCount(current?.squadCount);
  const squadNames = sanitizeSquadNames(current?.squadNames, squadCount);

  return attachTeamMetadata(
    {
      squadCount,
      squadNames,
      assignments: getBalancedContiguousAssignments(safeCount, squadCount),
    },
    current,
    safeCount
  );
}

/**
 * Changes squad count (2..20) while preserving squad names, metadata, and redistributing
 * players cleanly if any player was assigned to a removed squad (or rebalancing evenly when `options.rebalance` is true).
 */
export function changeSquadCount(
  current: PlayerTeamsConfig | null | undefined,
  nextSquadCountRaw: TacticalSquadCount,
  playerCount: number,
  options?: { rebalance?: boolean }
): PlayerTeamsConfig {
  const nextSquadCount = clampSquadCount(nextSquadCountRaw);
  const safeCount = Math.max(0, playerCount);
  const baseNames = Array.isArray(current?.squadNames) ? current.squadNames : [];
  const squadNames: string[] = [];
  for (let i = 0; i < nextSquadCount; i++) {
    const existing = typeof baseNames[i] === "string" ? baseNames[i].trim().slice(0, 24) : "";
    squadNames.push(existing || getDefaultSquadName(i));
  }

  let nextAssignments: number[];
  if (options?.rebalance) {
    nextAssignments = getBalancedContiguousAssignments(safeCount, nextSquadCount);
  } else {
    const prevAssignments = Array.isArray(current?.assignments) ? current.assignments : [];
    nextAssignments = [];
    for (let i = 0; i < safeCount; i++) {
      const prev = prevAssignments[i];
      if (typeof prev === "number" && prev >= 0 && prev < nextSquadCount) {
        nextAssignments.push(prev);
      } else {
        nextAssignments.push(pickSmallestSquad(nextAssignments, nextSquadCount));
      }
    }
  }

  return attachTeamMetadata(
    {
      squadCount: nextSquadCount,
      squadNames,
      assignments: nextAssignments,
    },
    current,
    safeCount
  );
}

/**
 * Randomly distributes all `playerCount` players evenly across the configured squads
 * using Fisher-Yates shuffle while preserving squadCount, custom squadNames, and metadata.
 */
export function randomizePlayerTeams(
  playerCount: number,
  current?: PlayerTeamsConfig | null
): PlayerTeamsConfig {
  const safeCount = Math.max(0, playerCount);
  const squadCount = clampSquadCount(current?.squadCount);
  const squadNames = sanitizeSquadNames(current?.squadNames, squadCount);

  const indices = Array.from({ length: safeCount }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  const assignments = Array.from({ length: safeCount }, () => 0);
  indices.forEach((playerIdx, orderIdx) => {
    assignments[playerIdx] = orderIdx % squadCount;
  });

  return attachTeamMetadata(
    {
      squadCount,
      squadNames,
      assignments,
    },
    current,
    safeCount
  );
}

/**
 * Trims player names, removes empty entries, keeps squad assignments and headsetOverrides aligned
 * with the surviving named players, and preserves booking metadata flags.
 */
export function compactPlayerNamesAndTeams(
  rawNames: string[],
  rawTeams: unknown
): { playerNames: string[]; playerTeams: PlayerTeamsConfig | null } {
  const normalizedInputNames = Array.isArray(rawNames) ? rawNames : [];
  const normalizedTeams = normalizePlayerTeams(rawTeams, normalizedInputNames.length);
  const hasExplicitIds = Boolean(normalizedTeams?.playerIds);

  const playerNames: string[] = [];
  const compactedAssignments: number[] = [];
  const compactedPlayerIds: string[] = [];
  const compactedOverrides: Record<string, PlayerHeadsetOverride> = {};

  for (let i = 0; i < normalizedInputNames.length; i++) {
    const trimmed = typeof normalizedInputNames[i] === "string" ? normalizedInputNames[i].trim() : "";
    if (!trimmed) continue;
    const newIndex = playerNames.length;
    playerNames.push(trimmed);
    if (normalizedTeams) {
      compactedAssignments.push(normalizedTeams.assignments[i] ?? 0);
      const pid = normalizedTeams.playerIds?.[i];
      if (hasExplicitIds && pid) {
        compactedPlayerIds.push(pid);
      }
      const ov = resolvePlayerHeadsetOverride(normalizedTeams.headsetOverrides, i, pid);
      if (ov) {
        if (hasExplicitIds && pid) {
          compactedOverrides[pid] = ov;
        } else {
          compactedOverrides[String(newIndex)] = ov;
        }
      }
    }
  }

  if (!normalizedTeams) {
    return { playerNames, playerTeams: null };
  }

  return {
    playerNames,
    playerTeams: normalizePlayerTeams(
      {
        enabled: normalizedTeams.enabled,
        readyForRoster: normalizedTeams.readyForRoster,
        prepReminderDates: normalizedTeams.prepReminderDates,
        squadCount: normalizedTeams.squadCount,
        squadNames: normalizedTeams.squadNames,
        assignments: compactedAssignments,
        ...(hasExplicitIds ? { playerIds: compactedPlayerIds } : {}),
        headsetOverrides: compactedOverrides,
      },
      playerNames.length
    ),
  };
}

/**
 * Computes deterministic Tactical Arena squad ordering and VR1–VR10 headset assignments.
 * - Falls back to evenly splitting players across ALFA / BRAVO if `playerTeams` is missing.
 * - Skips headsets listed in `disabledHeadsets`.
 * - For 2 squads: assigns fixed headsets up to `availableCount`; when overflowing, removes fixed
 *   headsets from the trailing player(s) of the largest squad(s) repeatedly.
 * - For 3+ squads:
 *   - If total named players <= `availableCount`, players default to fixed headsets unless overridden to `"rotating"`.
 *   - If total named players > `availableCount`, all players default to rotating unless overridden to `"fixed"`.
 */
export function buildTacticalArenaAssignments(
  rawNames: string[],
  rawTeams?: PlayerTeamsConfig | null,
  disabledHeadsets: string[] = []
): TacticalArenaAssignedPlayer[] {
  const validPlayers: Array<{ playerIndex: number; displayName: string; rawIdx: number }> = [];
  const safeNames = Array.isArray(rawNames) ? rawNames : [];
  for (let i = 0; i < safeNames.length; i++) {
    const clean = typeof safeNames[i] === "string" ? safeNames[i].trim() : "";
    if (clean.length > 0) {
      validPlayers.push({
        playerIndex: validPlayers.length,
        rawIdx: i,
        displayName: clean,
      });
    }
  }

  if (validPlayers.length === 0) return [];

  const normalized = normalizePlayerTeams(rawTeams, Math.max(safeNames.length, validPlayers.length));
  const fallback = createDefaultPlayerTeams(validPlayers.length, 2);

  const squadCount: TacticalSquadCount = normalized ? normalized.squadCount : 2;
  const squadNames = normalized ? normalized.squadNames : fallback.squadNames;

  const grouped: Array<
    Array<{ playerIndex: number; playerId?: string; displayName: string; squadIndex: number }>
  > = Array.from({ length: squadCount }, () => []);

  validPlayers.forEach((p, validPos) => {
    const sIdx = normalized
      ? normalized.assignments[p.rawIdx] ?? (validPos % squadCount)
      : fallback.assignments[validPos] ?? 0;
    const clampedIdx = sIdx >= 0 && sIdx < squadCount ? sIdx : 0;
    grouped[clampedIdx].push({
      playerIndex: p.rawIdx,
      playerId: normalized?.playerIds?.[p.rawIdx],
      displayName: p.displayName,
      squadIndex: clampedIdx,
    });
  });

  const disabledSet = new Set<string>(normalizeDisabledHeadsets(disabledHeadsets));
  const availableHeadsets = ALL_HEADSETS.filter((h) => !disabledSet.has(h));
  const availableCount = availableHeadsets.length;

  const result: TacticalArenaAssignedPlayer[] = [];
  let headsetCursor = 0;

  if (squadCount >= 3) {
    const defaultIsFixed = validPlayers.length <= availableCount;
    const overrides = normalized?.headsetOverrides || {};

    for (let s = 0; s < squadCount; s++) {
      const members = grouped[s];
      const squadLabel = (squadNames[s] || getDefaultSquadName(s)).trim() || getDefaultSquadName(s);

      members.forEach((member) => {
        const ov = resolvePlayerHeadsetOverride(overrides, member.playerIndex, member.playerId);
        const wantsFixed = ov === "fixed" ? true : ov === "rotating" ? false : defaultIsFixed;
        const hasFixedHeadset = wantsFixed && headsetCursor < availableHeadsets.length;
        if (hasFixedHeadset) {
          const headset = availableHeadsets[headsetCursor++];
          result.push({
            playerIndex: member.playerIndex,
            ...(member.playerId ? { playerId: member.playerId } : {}),
            squadIndex: s,
            displayName: member.displayName,
            squad: squadLabel,
            preferredHeadset: headset,
            isRotating: false,
          });
        } else {
          result.push({
            playerIndex: member.playerIndex,
            ...(member.playerId ? { playerId: member.playerId } : {}),
            squadIndex: s,
            displayName: member.displayName,
            squad: squadLabel,
            isRotating: true,
          });
        }
      });
    }

    return result;
  }

  // 2 squads: Determine how many players per squad get a fixed headset.
  // If total players > availableCount, repeatedly take away fixed headset from the
  // last player of whichever squad currently has the most fixed players.
  const fixedCounts = grouped.map((g) => g.length);
  let totalFixed = fixedCounts.reduce((sum, n) => sum + n, 0);

  while (totalFixed > availableCount) {
    let largestSquad = -1;
    for (let s = 0; s < squadCount; s++) {
      if (fixedCounts[s] > 0 && (largestSquad === -1 || fixedCounts[s] > fixedCounts[largestSquad])) {
        largestSquad = s;
      }
    }
    if (largestSquad === -1) break;
    fixedCounts[largestSquad] -= 1;
    totalFixed -= 1;
  }

  for (let s = 0; s < squadCount; s++) {
    const members = grouped[s];
    const fixedInSquad = fixedCounts[s];
    const squadLabel = (squadNames[s] || getDefaultSquadName(s)).trim() || getDefaultSquadName(s);

    members.forEach((member, memberPos) => {
      const hasFixedHeadset = memberPos < fixedInSquad && headsetCursor < availableHeadsets.length;
      if (hasFixedHeadset) {
        const headset = availableHeadsets[headsetCursor++];
        result.push({
          playerIndex: member.playerIndex,
          ...(member.playerId ? { playerId: member.playerId } : {}),
          squadIndex: s,
          displayName: member.displayName,
          squad: squadLabel,
          preferredHeadset: headset,
          isRotating: false,
        });
      } else {
        result.push({
          playerIndex: member.playerIndex,
          ...(member.playerId ? { playerId: member.playerId } : {}),
          squadIndex: s,
          displayName: member.displayName,
          squad: squadLabel,
          isRotating: true,
        });
      }
    });
  }

  return result;
}

/**
 * Toggles a single player between fixed headset and rotating (intended for 3+ squads).
 * Returns `{ playerTeams, limitReached }` so admin UI can prevent exceeding active headsets.
 */
export function togglePlayerHeadsetOverride(
  current: PlayerTeamsConfig | null | undefined,
  playerIndex: number,
  rawNames: string[],
  disabledHeadsets: string[],
  playerCount: number
): { playerTeams: PlayerTeamsConfig; limitReached: boolean; nextMode: PlayerHeadsetOverride } {
  const safeCount = Math.max(playerCount, Array.isArray(rawNames) ? rawNames.length : 0, playerIndex + 1);
  const base = normalizePlayerTeams(current, safeCount) || createDefaultPlayerTeams(safeCount, 3);
  const assignments = buildTacticalArenaAssignments(rawNames, base, disabledHeadsets);
  const availableCount = ALL_HEADSETS.length - normalizeDisabledHeadsets(disabledHeadsets).length;
  const namedCount = assignments.length;
  const defaultIsFixed = namedCount <= availableCount;

  const targetEntry = assignments.find((a) => a.playerIndex === playerIndex);
  const currentlyFixed = targetEntry ? !targetEntry.isRotating : defaultIsFixed;
  const nextMode: PlayerHeadsetOverride = currentlyFixed ? "rotating" : "fixed";

  if (nextMode === "fixed") {
    const currentlyAllocated = assignments.filter((a) => !a.isRotating).length;
    if (currentlyAllocated >= availableCount) {
      return {
        playerTeams: base,
        limitReached: true,
        nextMode: "rotating",
      };
    }
  }

  const nextOverrides: Record<string, PlayerHeadsetOverride> = {
    ...(base.headsetOverrides || {}),
  };
  const playerId = base.playerIds?.[playerIndex];
  const overrideKey = playerId || String(playerIndex);
  if (playerId) {
    delete nextOverrides[String(playerIndex)];
  }
  const defaultMode: PlayerHeadsetOverride = defaultIsFixed ? "fixed" : "rotating";
  if (nextMode === defaultMode) {
    delete nextOverrides[overrideKey];
  } else {
    nextOverrides[overrideKey] = nextMode;
  }

  const updated = attachTeamMetadata(
    {
      squadCount: base.squadCount,
      squadNames: base.squadNames,
      assignments: base.assignments,
    },
    {
      ...base,
      headsetOverrides: nextOverrides,
    },
    safeCount
  );

  // Clean out headsetOverrides completely if empty
  if (Object.keys(nextOverrides).length === 0) {
    delete updated.headsetOverrides;
  }

  return {
    playerTeams: updated,
    limitReached: false,
    nextMode,
  };
}

function mapLegacyAssignmentsToExport(
  rawNames: string[],
  rawTeams?: PlayerTeamsConfig | null,
  disabledHeadsets: string[] = []
): TacticalArenaExportPlayer[] {
  return buildTacticalArenaAssignments(rawNames, rawTeams, disabledHeadsets).map((p) => {
    if (p.preferredHeadset) {
      return {
        displayName: p.displayName,
        squad: p.squad,
        preferredHeadset: p.preferredHeadset,
      };
    }
    return {
      displayName: p.displayName,
      squad: p.squad,
    };
  });
}

/**
 * Generates export result with explicit validation status for SessionPlan integration.
 * - When a valid `sessionPlan` is passed, fixed players (including non-overlapping players
 *   sharing a fixed headset) emit `preferredHeadset`, while rotating players omit it.
 * - When `sessionPlan` is stale or contains errors, export is blocked unless
 *   `allowFallbackOnInvalidPlan: true` is explicitly set.
 */
export function buildTacticalArenaExportResult(
  rawNames: string[],
  rawTeams?: PlayerTeamsConfig | null,
  disabledHeadsets: string[] = [],
  options?: TacticalArenaExportOptions
): TacticalArenaExportResult {
  const sessionPlan = options?.sessionPlan;
  if (!sessionPlan) {
    return {
      players: mapLegacyAssignmentsToExport(rawNames, rawTeams, disabledHeadsets),
      source: "legacy",
      blocked: false,
      warnings: [],
    };
  }

  const planWarnings = Array.isArray(sessionPlan.warnings) ? [...sessionPlan.warnings] : [];
  if (sessionPlan.isStale || sessionPlan.hasErrors) {
    const reason = sessionPlan.isStale
      ? "Session Plan er utdatert og må revalideres før eksport, eller eksporter med eksisterende standardlogikk."
      : "Session Plan inneholder konflikter og må rettes før eksport, eller eksporter med eksisterende standardlogikk.";
    const warnings = planWarnings.includes(reason) ? planWarnings : [reason, ...planWarnings];

    if (options?.allowFallbackOnInvalidPlan) {
      return {
        players: mapLegacyAssignmentsToExport(rawNames, rawTeams, disabledHeadsets),
        source: "legacy",
        blocked: false,
        warnings,
      };
    }

    return {
      players: [],
      source: "session_plan",
      blocked: true,
      warnings,
    };
  }

  const disabledSet = new Set<string>(normalizeDisabledHeadsets(disabledHeadsets));
  const safeNames = Array.isArray(rawNames) ? rawNames : [];
  const normalizedTeams = normalizePlayerTeams(rawTeams, safeNames.length);
  const squadNames = normalizedTeams?.squadNames || [];

  const players: TacticalArenaExportPlayer[] = sessionPlan.players
    .map((entry) => {
      const idx = typeof entry.playerIndex === "number" ? entry.playerIndex : -1;
      const fallbackName = idx >= 0 && typeof safeNames[idx] === "string" ? safeNames[idx].trim() : "";
      const displayName = (entry.displayName || fallbackName).trim();
      if (!displayName) return null;

      const sIdx =
        typeof entry.squadIndex === "number"
          ? entry.squadIndex
          : idx >= 0 && normalizedTeams
            ? normalizedTeams.assignments[idx] ?? 0
            : 0;
      const squad = (entry.squad || squadNames[sIdx] || getDefaultSquadName(sIdx)).trim();

      const candidateHeadset =
        !entry.isRotating && typeof entry.fixedHeadset === "string"
          ? entry.fixedHeadset.trim().toUpperCase()
          : "";
      const hasValidFixedHeadset =
        candidateHeadset.length > 0 &&
        (ALL_HEADSETS as readonly string[]).includes(candidateHeadset) &&
        !disabledSet.has(candidateHeadset);

      if (hasValidFixedHeadset) {
        return {
          displayName,
          squad,
          preferredHeadset: candidateHeadset,
        };
      }
      return {
        displayName,
        squad,
      };
    })
    .filter((item): item is TacticalArenaExportPlayer => item !== null);

  return {
    players,
    source: "session_plan",
    blocked: false,
    warnings: planWarnings,
  };
}

/**
 * Generates clean JSON export array for Tactical Arena Manager import.
 * Rotating players omit `preferredHeadset` completely.
 * Throws if an invalid/stale `sessionPlan` is supplied without `allowFallbackOnInvalidPlan: true`.
 */
export function buildTacticalArenaExportJson(
  rawNames: string[],
  rawTeams?: PlayerTeamsConfig | null,
  disabledHeadsets: string[] = [],
  options?: TacticalArenaExportOptions
): TacticalArenaExportPlayer[] {
  const result = buildTacticalArenaExportResult(rawNames, rawTeams, disabledHeadsets, options);
  if (result.blocked) {
    throw new Error(
      result.warnings[0] || "Session Plan er utdatert eller ugyldig og kan ikke eksporteres stille."
    );
  }
  return result.players;
}

/**
 * Merges incoming admin `playerTeams` updates with existing booking state so stable `playerIds`,
 * migrated `headsetOverrides`, and `prepReminderDates` are consistently preserved.
 */
export function mergeAdminPlayerTeamsPreservingIds(
  existingRaw: unknown,
  incomingRaw: unknown,
  playerCount: number
): PlayerTeamsConfig | null {
  if (incomingRaw === null) return null;
  const safeCount = Math.max(0, playerCount);
  const existingNorm = normalizePlayerTeams(existingRaw, safeCount);
  const incomingNorm = normalizePlayerTeams(incomingRaw, safeCount);
  if (!incomingNorm) return null;

  const basePlayerIds = ensurePlayerIds(
    incomingNorm.playerIds || existingNorm?.playerIds,
    safeCount
  );
  const merged = migratePlayerTeamsToStableIds(
    {
      ...incomingNorm,
      playerIds: basePlayerIds,
      prepReminderDates: incomingNorm.prepReminderDates ?? existingNorm?.prepReminderDates,
    },
    safeCount
  );
  return merged;
}

/**
 * Sanitizes customer-submitted `playerTeams` updates (from public `/api/booking/[id]/manage`):
 * - Strips any client-supplied `headsetOverrides` or `prepReminderDates` so customers cannot tamper with internal headset locks.
 * - For manual arrangements, also locks admin-controlled `enabled`, `readyForRoster`, and `squadCount`.
 * - Preserves server-owned `playerIds`, `headsetOverrides`, and `prepReminderDates` aligned via compaction.
 */
export function sanitizeCustomerPlayerTeams(
  existingRaw: unknown,
  incomingRaw: unknown,
  rawNames: string[],
  options: {
    isManualArrangement: boolean;
    playerCount: number;
  }
): { playerNames: string[]; playerTeams: PlayerTeamsConfig | null } {
  const safeNames = Array.isArray(rawNames) ? rawNames : [];
  const maxCount = Math.max(safeNames.length, options.playerCount, 0);
  const existingMigrated = normalizePlayerTeams(existingRaw, maxCount)
    ? migratePlayerTeamsToStableIds(normalizePlayerTeams(existingRaw, maxCount), maxCount)
    : null;

  const rawObj =
    incomingRaw && typeof incomingRaw === "object" && !Array.isArray(incomingRaw)
      ? (incomingRaw as Record<string, unknown>)
      : {};

  // Allow customer playerIds only if they are a permutation/subset of existing IDs
  const allowedExistingIds = new Set(existingMigrated?.playerIds || []);
  let nextPlayerIds: string[] | undefined = existingMigrated?.playerIds;
  if (Array.isArray(rawObj.playerIds) && allowedExistingIds.size > 0) {
    const incomingIds = rawObj.playerIds.map((id, i) => {
      const clean = typeof id === "string" ? id.trim() : "";
      if (clean && allowedExistingIds.has(clean)) return clean;
      return existingMigrated?.playerIds?.[i] || "";
    });
    nextPlayerIds = ensurePlayerIds(incomingIds, maxCount);
  } else if (existingMigrated?.playerIds) {
    nextPlayerIds = ensurePlayerIds(existingMigrated.playerIds, maxCount);
  }

  const sanitizedInput: Record<string, unknown> = {
    squadNames: rawObj.squadNames,
    assignments: rawObj.assignments,
    squadCount: options.isManualArrangement
      ? existingMigrated?.squadCount ?? 2
      : rawObj.squadCount ?? existingMigrated?.squadCount ?? 2,
    ...(options.isManualArrangement
      ? { enabled: true, readyForRoster: true }
      : {
          ...(typeof existingMigrated?.enabled === "boolean"
            ? { enabled: existingMigrated.enabled }
            : {}),
          ...(typeof existingMigrated?.readyForRoster === "boolean"
            ? { readyForRoster: existingMigrated.readyForRoster }
            : {}),
        }),
    ...(nextPlayerIds ? { playerIds: nextPlayerIds } : {}),
    ...(existingMigrated?.headsetOverrides
      ? { headsetOverrides: existingMigrated.headsetOverrides }
      : {}),
    ...(existingMigrated?.prepReminderDates
      ? { prepReminderDates: existingMigrated.prepReminderDates }
      : {}),
  };

  return compactPlayerNamesAndTeams(safeNames, sanitizedInput);
}
