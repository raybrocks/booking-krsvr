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

export const DEFAULT_SQUAD_NAMES = ["ALFA", "BRAVO", "CHARLIE"] as const;
export const DISABLED_HEADSETS_SETTING_KEY = "disabled_headsets";
export const TACTICAL_ARENA_EXPERIENCE_ID = "ztiASgjjGIQsoUXCdNIk";
export const TACTICAL_ARENA_ONLINE_MAX_PLAYERS = 12;

export type TacticalSquadCount = 2 | 3;

export type PlayerTeamsConfig = {
  squadCount: TacticalSquadCount;
  squadNames: string[];
  assignments: number[];
};

export type TacticalArenaExportPlayer = {
  displayName: string;
  squad: string;
  preferredHeadset?: string;
};

export type TacticalArenaAssignedPlayer = TacticalArenaExportPlayer & {
  playerIndex: number;
  squadIndex: number;
  isRotating: boolean;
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
  return {
    squadCount,
    squadNames: DEFAULT_SQUAD_NAMES.slice(0, squadCount).map((n) => n),
    assignments: getBalancedContiguousAssignments(playerCount, squadCount),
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
    result.push(trimmed || DEFAULT_SQUAD_NAMES[i]);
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
  const squadCount: TacticalSquadCount = obj.squadCount === 3 ? 3 : 2;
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

  return {
    squadCount,
    squadNames,
    assignments,
  };
}

/**
 * Resizes an existing squad configuration when player count changes,
 * keeping existing squad names and assignments intact and balancing new slots.
 */
export function resizePlayerTeams(
  current: PlayerTeamsConfig | null | undefined,
  newCount: number
): PlayerTeamsConfig {
  const safeCount = Math.max(0, newCount);
  if (!current) {
    return createDefaultPlayerTeams(safeCount, 2);
  }
  const squadCount: TacticalSquadCount = current.squadCount === 3 ? 3 : 2;
  const squadNames = sanitizeSquadNames(current.squadNames, squadCount);
  const nextAssignments = current.assignments
    .slice(0, safeCount)
    .map((v) => (v >= 0 && v < squadCount ? v : 0));

  while (nextAssignments.length < safeCount) {
    nextAssignments.push(pickSmallestSquad(nextAssignments, squadCount));
  }

  return {
    squadCount,
    squadNames,
    assignments: nextAssignments,
  };
}

/**
 * Changes between 2 and 3 squads while preserving squad names and redistributing
 * players cleanly if any player was assigned to the removed 3rd squad.
 */
export function changeSquadCount(
  current: PlayerTeamsConfig | null | undefined,
  nextSquadCount: TacticalSquadCount,
  playerCount: number
): PlayerTeamsConfig {
  const safeCount = Math.max(0, playerCount);
  const baseNames = Array.isArray(current?.squadNames) ? current.squadNames : [];
  const squadNames: string[] = [];
  for (let i = 0; i < nextSquadCount; i++) {
    const existing = typeof baseNames[i] === "string" ? baseNames[i].trim().slice(0, 24) : "";
    squadNames.push(existing || DEFAULT_SQUAD_NAMES[i]);
  }

  const prevAssignments = Array.isArray(current?.assignments) ? current.assignments : [];
  const nextAssignments: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    const prev = prevAssignments[i];
    if (typeof prev === "number" && prev >= 0 && prev < nextSquadCount) {
      nextAssignments.push(prev);
    } else {
      nextAssignments.push(pickSmallestSquad(nextAssignments, nextSquadCount));
    }
  }

  return {
    squadCount: nextSquadCount,
    squadNames,
    assignments: nextAssignments,
  };
}

/**
 * Randomly distributes all `playerCount` players evenly across the configured squads
 * using Fisher-Yates shuffle while preserving squadCount and custom squadNames.
 */
export function randomizePlayerTeams(
  playerCount: number,
  current?: PlayerTeamsConfig | null
): PlayerTeamsConfig {
  const safeCount = Math.max(0, playerCount);
  const squadCount: TacticalSquadCount = current?.squadCount === 3 ? 3 : 2;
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

  return {
    squadCount,
    squadNames,
    assignments,
  };
}

/**
 * Trims player names, removes empty entries, and keeps squad assignments aligned
 * with the surviving named players (used when public Manage Booking compacts blanks).
 */
export function compactPlayerNamesAndTeams(
  rawNames: string[],
  rawTeams: unknown
): { playerNames: string[]; playerTeams: PlayerTeamsConfig | null } {
  const normalizedInputNames = Array.isArray(rawNames) ? rawNames : [];
  const normalizedTeams = normalizePlayerTeams(rawTeams, normalizedInputNames.length);

  const playerNames: string[] = [];
  const compactedAssignments: number[] = [];

  for (let i = 0; i < normalizedInputNames.length; i++) {
    const trimmed = typeof normalizedInputNames[i] === "string" ? normalizedInputNames[i].trim() : "";
    if (!trimmed) continue;
    playerNames.push(trimmed);
    if (normalizedTeams) {
      compactedAssignments.push(normalizedTeams.assignments[i] ?? 0);
    }
  }

  if (!normalizedTeams) {
    return { playerNames, playerTeams: null };
  }

  return {
    playerNames,
    playerTeams: normalizePlayerTeams(
      {
        squadCount: normalizedTeams.squadCount,
        squadNames: normalizedTeams.squadNames,
        assignments: compactedAssignments,
      },
      playerNames.length
    ),
  };
}

/**
 * Computes deterministic Tactical Arena squad ordering and VR1–VR10 headset assignments.
 * - Falls back to evenly splitting players across ALFA / BRAVO if `playerTeams` is missing.
 * - Skips headsets listed in `disabledHeadsets`.
 * - When total players exceed available headsets, removes fixed headset from the trailing
 *   player(s) in the largest squad(s) repeatedly until fixed count <= available headsets.
 * - Assigns remaining available headsets sequentially in squad order (ALFA -> BRAVO -> CHARLIE).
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

  const grouped: Array<Array<{ playerIndex: number; displayName: string; squadIndex: number }>> =
    Array.from({ length: squadCount }, () => []);

  validPlayers.forEach((p, validPos) => {
    const sIdx = normalized
      ? normalized.assignments[p.rawIdx] ?? (validPos % squadCount)
      : fallback.assignments[validPos] ?? 0;
    const clampedIdx = sIdx >= 0 && sIdx < squadCount ? sIdx : 0;
    grouped[clampedIdx].push({
      playerIndex: p.rawIdx,
      displayName: p.displayName,
      squadIndex: clampedIdx,
    });
  });

  const disabledSet = new Set(normalizeDisabledHeadsets(disabledHeadsets));
  const availableHeadsets = ALL_HEADSETS.filter((h) => !disabledSet.has(h));
  const availableCount = availableHeadsets.length;

  // Determine how many players per squad get a fixed headset.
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

  const result: TacticalArenaAssignedPlayer[] = [];
  let headsetCursor = 0;

  for (let s = 0; s < squadCount; s++) {
    const members = grouped[s];
    const fixedInSquad = fixedCounts[s];
    const squadLabel = (squadNames[s] || DEFAULT_SQUAD_NAMES[s]).trim() || DEFAULT_SQUAD_NAMES[s];

    members.forEach((member, memberPos) => {
      const hasFixedHeadset = memberPos < fixedInSquad && headsetCursor < availableHeadsets.length;
      if (hasFixedHeadset) {
        const headset = availableHeadsets[headsetCursor++];
        result.push({
          playerIndex: member.playerIndex,
          squadIndex: s,
          displayName: member.displayName,
          squad: squadLabel,
          preferredHeadset: headset,
          isRotating: false,
        });
      } else {
        result.push({
          playerIndex: member.playerIndex,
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
 * Generates clean JSON export array for Tactical Arena Manager import.
 * Rotating players omit `preferredHeadset` completely.
 */
export function buildTacticalArenaExportJson(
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
