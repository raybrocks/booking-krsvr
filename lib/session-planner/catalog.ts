import type {
  GameModeCategory,
  MatchScheduleDraft,
  TacticalArenaCatalog,
  TacticalGameMode,
  TacticalMap,
  ValidationIssue,
} from "./types";

export const DEFAULT_GAME_MODES: TacticalGameMode[] = [
  {
    id: "mode_tdm",
    code: "TDM",
    name: "Team Deathmatch (TDM)",
    category: "competitive",
    isActive: true,
    requiresEqualTeamSizes: false,
    sortOrder: 1,
  },
  {
    id: "mode_ctf",
    code: "CTF",
    name: "Capture the Flag (CTF)",
    category: "competitive",
    isActive: true,
    requiresEqualTeamSizes: true,
    sortOrder: 2,
  },
  {
    id: "mode_domination",
    code: "DOM",
    name: "Domination",
    category: "competitive",
    isActive: false,
    requiresEqualTeamSizes: false,
    sortOrder: 3,
  },
  {
    id: "mode_coop_survival",
    code: "COOP",
    name: "Co-op Survival",
    category: "cooperative",
    isActive: true,
    requiresEqualTeamSizes: false,
    sortOrder: 4,
  },
];

export const DEFAULT_TACTICAL_MAPS: TacticalMap[] = [
  {
    id: "map_blaze",
    name: "Blaze",
    isActive: true,
    isDefault: true,
    sortOrder: 1,
    supportedModeIds: ["mode_tdm", "mode_ctf", "mode_domination"],
  },
  {
    id: "map_de_dust",
    name: "De Dust",
    isActive: true,
    isDefault: false,
    sortOrder: 2,
    supportedModeIds: ["mode_tdm", "mode_ctf", "mode_domination", "mode_coop_survival"],
  },
];

export const DEFAULT_TACTICAL_ARENA_CATALOG: TacticalArenaCatalog = {
  version: 1,
  maps: DEFAULT_TACTICAL_MAPS,
  gameModes: DEFAULT_GAME_MODES,
};

function sanitizeSlugId(value: string, prefix: string, fallbackIdx: number): string {
  const base = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base ? `${prefix}_${base}` : `${prefix}_${fallbackIdx}`;
}

export function normalizeTacticalCatalog(raw: unknown): TacticalArenaCatalog {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      version: DEFAULT_TACTICAL_ARENA_CATALOG.version,
      maps: DEFAULT_TACTICAL_MAPS.map((m) => ({
        ...m,
        supportedModeIds: [...m.supportedModeIds],
      })),
      gameModes: DEFAULT_GAME_MODES.map((gm) => ({ ...gm })),
    };
  }

  const obj = raw as Record<string, unknown>;
  const version =
    typeof obj.version === "number" && Number.isFinite(obj.version) && obj.version >= 1
      ? Math.floor(obj.version)
      : 1;

  const rawModes = Array.isArray(obj.gameModes) ? obj.gameModes : DEFAULT_GAME_MODES;
  const seenModeIds = new Set<string>();
  const gameModes: TacticalGameMode[] = [];

  rawModes.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const m = item as Record<string, unknown>;
    const name = typeof m.name === "string" ? m.name.trim() : "";
    if (!name) return;
    const idRaw = typeof m.id === "string" ? m.id.trim() : "";
    let id = idRaw || sanitizeSlugId(name, "mode", idx + 1);
    while (seenModeIds.has(id)) {
      id = `${id}_${idx + 1}`;
    }
    seenModeIds.add(id);

    const code =
      typeof m.code === "string" && m.code.trim()
        ? m.code.trim().toUpperCase().slice(0, 12)
        : name.slice(0, 6).toUpperCase();
    const category: GameModeCategory = m.category === "cooperative" ? "cooperative" : "competitive";
    const isActive = typeof m.isActive === "boolean" ? m.isActive : code !== "DOM";
    const requiresEqualTeamSizes =
      typeof m.requiresEqualTeamSizes === "boolean" ? m.requiresEqualTeamSizes : code === "CTF";
    const sortOrder =
      typeof m.sortOrder === "number" && Number.isFinite(m.sortOrder) ? m.sortOrder : idx + 1;

    gameModes.push({ id, code, name, category, isActive, requiresEqualTeamSizes, sortOrder });
  });

  if (gameModes.length === 0) {
    DEFAULT_GAME_MODES.forEach((gm) => gameModes.push({ ...gm }));
  }

  gameModes.sort((a, b) => a.sortOrder - b.sortOrder);
  const validModeIds = new Set(gameModes.map((gm) => gm.id));

  const rawMaps = Array.isArray(obj.maps) ? obj.maps : DEFAULT_TACTICAL_MAPS;
  const seenMapIds = new Set<string>();
  const maps: TacticalMap[] = [];

  rawMaps.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const m = item as Record<string, unknown>;
    const name = typeof m.name === "string" ? m.name.trim() : "";
    if (!name) return;
    const idRaw = typeof m.id === "string" ? m.id.trim() : "";
    let id = idRaw || sanitizeSlugId(name, "map", idx + 1);
    while (seenMapIds.has(id)) {
      id = `${id}_${idx + 1}`;
    }
    seenMapIds.add(id);

    const isActive = typeof m.isActive === "boolean" ? m.isActive : true;
    const isDefault = typeof m.isDefault === "boolean" ? m.isDefault : false;
    const sortOrder =
      typeof m.sortOrder === "number" && Number.isFinite(m.sortOrder) ? m.sortOrder : idx + 1;
    const supportedModeIds = Array.isArray(m.supportedModeIds)
      ? Array.from(
          new Set(
            m.supportedModeIds
              .filter((idVal): idVal is string => typeof idVal === "string")
              .map((s) => s.trim())
              .filter((s) => validModeIds.has(s))
          )
        )
      : [];

    maps.push({ id, name, isActive, isDefault, sortOrder, supportedModeIds });
  });

  if (maps.length === 0) {
    DEFAULT_TACTICAL_MAPS.forEach((mp) =>
      maps.push({ ...mp, supportedModeIds: [...mp.supportedModeIds] })
    );
  }

  maps.sort((a, b) => a.sortOrder - b.sortOrder);

  // Ensure exactly one default active map if any active map exists
  const activeMaps = maps.filter((m) => m.isActive);
  const currentDefaultActive = activeMaps.find((m) => m.isDefault);
  if (!currentDefaultActive && activeMaps.length > 0) {
    const firstActiveId = activeMaps[0].id;
    for (const map of maps) {
      map.isDefault = map.id === firstActiveId;
    }
  } else if (currentDefaultActive) {
    for (const map of maps) {
      map.isDefault = map.id === currentDefaultActive.id;
    }
  }

  return {
    version,
    maps,
    gameModes,
  };
}

export function validateTacticalCatalog(catalog: TacticalArenaCatalog): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const activeCompetitiveModes = catalog.gameModes.filter(
    (gm) => gm.isActive && gm.category === "competitive"
  );
  if (activeCompetitiveModes.length === 0) {
    errors.push("Katalogen må ha minst én aktiv konkurransemodus (competitive game mode).");
  }

  const activeMaps = catalog.maps.filter((m) => m.isActive);
  if (activeMaps.length === 0) {
    errors.push("Katalogen må ha minst ett aktivt map.");
  }

  const activeModeIdSet = new Set(catalog.gameModes.filter((gm) => gm.isActive).map((gm) => gm.id));
  for (const map of activeMaps) {
    const hasAtLeastOneActiveMode = map.supportedModeIds.some((id) => activeModeIdSet.has(id));
    if (!hasAtLeastOneActiveMode) {
      errors.push(`Det aktive mappet «${map.name}» må støtte minst én aktiv game mode.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function getActiveMaps(catalog: TacticalArenaCatalog): TacticalMap[] {
  return catalog.maps.filter((m) => m.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getSupportedModesForMap(
  catalog: TacticalArenaCatalog,
  mapId: string,
  options?: { competitiveOnly?: boolean; activeOnly?: boolean }
): TacticalGameMode[] {
  const map = catalog.maps.find((m) => m.id === mapId);
  if (!map) return [];
  const allowedIds = new Set(map.supportedModeIds);
  return catalog.gameModes
    .filter((gm) => {
      if (!allowedIds.has(gm.id)) return false;
      if (options?.activeOnly !== false && !gm.isActive) return false;
      if (options?.competitiveOnly && gm.category !== "competitive") return false;
      return true;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function isValidMapModePair(
  catalog: TacticalArenaCatalog,
  mapId: string,
  gameModeId: string,
  options?: { competitiveOnly?: boolean; activeOnly?: boolean }
): boolean {
  const map = catalog.maps.find((m) => m.id === mapId);
  if (!map) return false;
  if (options?.activeOnly !== false && !map.isActive) return false;
  if (!map.supportedModeIds.includes(gameModeId)) return false;
  const mode = catalog.gameModes.find((gm) => gm.id === gameModeId);
  if (!mode) return false;
  if (options?.activeOnly !== false && !mode.isActive) return false;
  if (options?.competitiveOnly && mode.category !== "competitive") return false;
  return true;
}

export function pickMapAndModeForMatch(
  catalog: TacticalArenaCatalog,
  matchIndex: number,
  options?: {
    preferredMapId?: string;
    preferredGameModeId?: string;
    competitiveOnly?: boolean;
    homeActiveCount?: number;
    awayActiveCount?: number;
  }
): {
  map: TacticalMap | null;
  gameMode: TacticalGameMode | null;
} {
  const competitiveOnly = options?.competitiveOnly ?? true;
  const activeMaps = getActiveMaps(catalog).filter(
    (m) => getSupportedModesForMap(catalog, m.id, { competitiveOnly, activeOnly: true }).length > 0
  );

  if (activeMaps.length === 0) {
    return { map: null, gameMode: null };
  }

  let selectedMap: TacticalMap | undefined;
  if (options?.preferredMapId) {
    selectedMap = activeMaps.find((m) => m.id === options.preferredMapId);
  }
  if (!selectedMap) {
    selectedMap = activeMaps.find((m) => m.isDefault) || activeMaps[matchIndex % activeMaps.length];
  }

  const supportedModes = getSupportedModesForMap(catalog, selectedMap.id, {
    competitiveOnly,
    activeOnly: true,
  });

  const hasKnownUnequalTeams =
    typeof options?.homeActiveCount === "number" &&
    typeof options?.awayActiveCount === "number" &&
    options.homeActiveCount !== options.awayActiveCount;

  const eligibleModes = hasKnownUnequalTeams
    ? supportedModes.filter((gm) => !gm.requiresEqualTeamSizes)
    : supportedModes;

  const candidateModes = eligibleModes.length > 0 ? eligibleModes : supportedModes;

  let selectedMode: TacticalGameMode | undefined;
  if (options?.preferredGameModeId) {
    selectedMode = candidateModes.find((gm) => gm.id === options.preferredGameModeId);
  }
  if (!selectedMode) {
    // Prefer Team Deathmatch (TDM) consistently across the entire tournament whenever supported
    selectedMode =
      candidateModes.find((gm) => gm.id === "mode_tdm" || gm.code === "TDM") || candidateModes[0];
  }

  return {
    map: selectedMap,
    gameMode: selectedMode || null,
  };
}

/**
 * Validates scheduled matches against current catalog, honoring historical snapshots
 * while emitting explicit warnings for deactivated maps/modes on future plans and
 * errors on invalid manual competitive map/mode combinations or unequal team sizes.
 */
export function validateMatchesAgainstCatalog(
  matches: MatchScheduleDraft[],
  catalog: TacticalArenaCatalog,
  options?: {
    isPastOrHistoricalPlan?: boolean;
    activeCountsByMatchId?: Record<string, { homeActive: number; awayActive: number }>;
  }
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const mapsById = new Map(catalog.maps.map((m) => [m.id, m]));
  const modesById = new Map(catalog.gameModes.map((gm) => [gm.id, gm]));

  for (const match of matches) {
    if (!match.mapId && !match.gameModeId) continue;

    const map = match.mapId ? mapsById.get(match.mapId) : undefined;
    const mode = match.gameModeId ? modesById.get(match.gameModeId) : undefined;

    if (match.mapId && !map) {
      issues.push({
        severity: options?.isPastOrHistoricalPlan ? "info" : "warning",
        code: "MAP_REMOVED_FROM_CATALOG",
        matchId: match.id,
        message: `Kamp ${match.order}: Map «${match.mapName || match.mapId}» finnes ikke lenger i katalogen.`,
      });
    } else if (map && !map.isActive) {
      issues.push({
        severity: options?.isPastOrHistoricalPlan ? "info" : "warning",
        code: "MAP_DEACTIVATED",
        matchId: match.id,
        message: `Kamp ${match.order}: Map «${match.mapName || map.name}» er deaktivert i katalogen.`,
      });
    }

    if (match.gameModeId && !mode) {
      issues.push({
        severity: options?.isPastOrHistoricalPlan ? "info" : "warning",
        code: "MODE_REMOVED_FROM_CATALOG",
        matchId: match.id,
        message: `Kamp ${match.order}: Game mode «${match.gameModeName || match.gameModeId}» finnes ikke lenger i katalogen.`,
      });
    } else if (mode && !mode.isActive) {
      issues.push({
        severity: options?.isPastOrHistoricalPlan ? "info" : "warning",
        code: "MODE_DEACTIVATED",
        matchId: match.id,
        message: `Kamp ${match.order}: Game mode «${match.gameModeName || mode.name}» er deaktivert i katalogen.`,
      });
    }

    if (map && mode && !map.supportedModeIds.includes(mode.id)) {
      issues.push({
        severity: "error",
        code: "INCOMPATIBLE_MAP_MODE_PAIR",
        matchId: match.id,
        message: `Kamp ${match.order}: «${map.name}» støtter ikke «${mode.name}».`,
      });
    }

    if (mode && mode.requiresEqualTeamSizes) {
      const countFromMap = options?.activeCountsByMatchId?.[match.id];
      const homeActive = countFromMap?.homeActive ?? match.homeActivePlayerIds?.length;
      const awayActive = countFromMap?.awayActive ?? match.awayActivePlayerIds?.length;
      const isStaticConcrete = match.home.kind === "squad" && match.away.kind === "squad";
      if (
        isStaticConcrete &&
        typeof homeActive === "number" &&
        typeof awayActive === "number" &&
        homeActive !== awayActive
      ) {
        issues.push({
          severity: "error",
          code: "UNEQUAL_TEAMS_FOR_MODE",
          matchId: match.id,
          message: `Kamp ${match.order}: «${match.gameModeName || mode.name}» krever like store aktive lag, men kampen har ${homeActive} mot ${awayActive} spillere.`,
        });
      }
    }

    if (mode && mode.category === "cooperative") {
      const isCompetitiveSquadMatch =
        match.stage !== "regular" ||
        (match.home.squadIndex !== undefined && match.away.squadIndex !== undefined);
      if (isCompetitiveSquadMatch) {
        issues.push({
          severity: "warning",
          code: "COOP_MODE_IN_VERSUS_MATCH",
          matchId: match.id,
          message: `Kamp ${match.order}: «${mode.name}» er en samarbeidsmodus (co-op) valgt på en lag-mot-lag-kamp.`,
        });
      }
    }
  }

  return issues;
}
