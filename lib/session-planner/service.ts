import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isSystemBlockedBooking } from "@/lib/booking-utils";
import { getTodayOslo } from "@/lib/settings";
import {
  changeSquadCount,
  createDefaultManualArrangementTeams,
  createDefaultPlayerTeams,
  DISABLED_HEADSETS_SETTING_KEY,
  isManualArrangementExperience,
  migratePlayerTeamsToStableIds,
  normalizeDisabledHeadsets,
  normalizePlayerTeams,
  type HeadsetId,
  type PlayerTeamsConfig,
} from "@/lib/tactical-arena";
import { normalizeTacticalCatalog } from "./catalog";
import {
  buildSourceSnapshot,
  computeSourceFingerprint,
  diffSourceSnapshots,
} from "./fingerprint";
import { generateSessionProposals } from "./recommendations";
import {
  buildSessionPlan,
  resolveDynamicPlayoffsInPlan,
  revalidateSessionPlan,
} from "./scheduler";
import {
  TACTICAL_ARENA_CATALOG_SETTING_KEY,
  type MatchScheduleDraft,
  type PlanningPriority,
  type PlayoffMatchResolution,
  type ScheduledBreakInput,
  type SessionPlanResult,
  type SessionProposalCard,
  type SourceDiffResult,
  type SourceSnapshot,
  type TacticalArenaCatalog,
  type TournamentFormat,
  type ValidationIssue,
} from "./types";

export type SessionPlanStatus = "draft" | "ready" | "archived";

const VALID_PLAN_STATUSES = new Set<SessionPlanStatus>(["draft", "ready", "archived"]);
const VALID_FORMATS = new Set<TournamentFormat>([
  "fixed_duel",
  "round_robin",
  "double_round_robin",
  "reduced_round_robin",
  "group_stage",
  "group_stage_finals",
  "knockout_placement",
]);

export interface BookingRowForPlanner {
  id: string;
  experienceId: string;
  date: string;
  time: string;
  players: number;
  duration: number | null;
  status: string;
  bookingType: string;
  paymentType: string;
  email: string;
  firstName: string;
  lastName: string;
  companyName?: string | null;
  parentBookingId: string | null;
  internalNotes: string | null;
  playerNames: string[];
  playerTeams: unknown;
  experience?: { id?: string; name?: string | null; nameEn?: string | null } | null;
}

export interface SessionPlanRow {
  id: string;
  bookingId: string;
  version: number;
  status: string;
  schemaVersion: number;
  sourceFingerprint: string;
  config: unknown;
  planData: unknown;
  createdByEmail: string | null;
  updatedByEmail: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionPlanConfigPayload {
  format: TournamentFormat;
  squadCount?: number;
  matchDurationMinutes?: number;
  briefingMinutes?: number;
  closingBufferMinutes?: number;
  sameHeadsetTransitionMinutes?: number;
  swapHeadsetTransitionMinutes?: number;
  targetRoundsPerSquad?: number;
  duelMatchCount?: number;
  groupCount?: number;
  includeThirdPlace?: boolean;
  minPlayTimeMinutes?: number;
  hardMinPlayTimeMinutes?: number;
  allowMinPlayTimeDeviation?: boolean;
  planningPriority?: PlanningPriority;
  allowOptionalBonuses?: boolean;
  preferredMapId?: string;
  secondSeriesMapId?: string;
  preferredGameModeId?: string;
  breaks?: ScheduledBreakInput[];
}

export interface SaveSessionPlanPayload {
  expectedVersion?: number | null;
  status?: string;
  clientSourceFingerprint?: string | null;
  clientCatalogVersion?: number | null;
  applySquadCountToBooking?: boolean;
  config: SessionPlanConfigPayload;
  customMatches?: MatchScheduleDraft[];
  playoffResolutions?: Record<string, PlayoffMatchResolution>;
}

export interface SessionPlannerTx {
  booking: {
    findUnique(args: {
      where: { id: string };
      include?: { experience?: { select: { id: boolean; name: boolean; nameEn: boolean } } };
    }): Promise<BookingRowForPlanner | null>;
    update(args: {
      where: { id: string };
      data: { playerTeams: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput };
      include?: { experience?: { select: { id: boolean; name: boolean; nameEn: boolean } } };
    }): Promise<BookingRowForPlanner>;
  };
  setting: {
    findUnique(args: { where: { key: string } }): Promise<{ key: string; value: unknown } | null>;
  };
  sessionPlan: {
    findUnique(args: { where: { bookingId: string } }): Promise<SessionPlanRow | null>;
    create(args: { data: Record<string, unknown> }): Promise<SessionPlanRow>;
    updateMany(args: {
      where: { bookingId: string; version?: number };
      data: Record<string, unknown>;
    }): Promise<{ count: number }>;
    deleteMany(args: {
      where: { bookingId: string; version?: number };
    }): Promise<{ count: number }>;
  };
}

export interface SessionPlannerDb extends SessionPlannerTx {
  sessionPlan: SessionPlannerTx["sessionPlan"] & {
    findMany(args: {
      select: {
        bookingId: true;
        id: true;
        version: true;
        status: true;
        sourceFingerprint: true;
        updatedAt: true;
        config: true;
        planData: true;
      };
    }): Promise<
      Array<{
        bookingId: string;
        id: string;
        version: number;
        status: string;
        sourceFingerprint: string;
        updatedAt: Date;
        config: unknown;
        planData: unknown;
      }>
    >;
  };
  $transaction<T>(fn: (tx: SessionPlannerTx) => Promise<T>): Promise<T>;
}

export interface SessionPlanSummary {
  id: string;
  version: number;
  status: SessionPlanStatus;
  format: TournamentFormat | null;
  isStale: boolean;
  matchCount: number;
  hasErrors: boolean;
  updatedAt: string;
  playerHeadsets?: Record<number, { fixedHeadset: HeadsetId | null; isRotating: boolean }>;
  fixedHeadsetPlayerCount?: number;
  rotatingPlayerCount?: number;
}

export interface GetSessionPlanResponse {
  booking: {
    id: string;
    date: string;
    time: string;
    duration: number;
    players: number;
    firstName: string;
    lastName: string;
    companyName: string | null;
    playerNames: string[];
    playerTeams: PlayerTeamsConfig | null;
    experienceId: string;
    experienceName: string;
  };
  isHistorical: boolean;
  disabledHeadsets: HeadsetId[];
  catalog: TacticalArenaCatalog;
  sourceSnapshot: SourceSnapshot;
  sourceFingerprint: string;
  proposals: SessionProposalCard[];
  sessionPlan: {
    id: string;
    version: number;
    status: SessionPlanStatus;
    schemaVersion: number;
    sourceFingerprint: string;
    createdByEmail: string | null;
    updatedByEmail: string | null;
    createdAt: string;
    updatedAt: string;
    isStale: boolean;
    sourceDiff: SourceDiffResult;
    config: SessionPlanConfigPayload;
    planData: SessionPlanResult;
  } | null;
}

export type SessionPlanServiceResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string; code: string; details?: Record<string, unknown> };

function isPrismaMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  return code === "P2021" || code === "P2022";
}

function isPrismaUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  return (err as { code?: string }).code === "P2002";
}

class ConcurrentSourceRaceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, error: string, code: string, details?: Record<string, unknown>) {
    super(error);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildEffectiveTeamsForBooking(
  booking: BookingRowForPlanner,
  overrideSquadCount?: number
): PlayerTeamsConfig {
  const effectivePlayers = Math.max(booking.players || 0, booking.playerNames?.length || 0);
  const existing = normalizePlayerTeams(booking.playerTeams, effectivePlayers);

  if (existing) {
    if (overrideSquadCount && overrideSquadCount !== existing.squadCount) {
      return migratePlayerTeamsToStableIds(
        changeSquadCount(existing, overrideSquadCount, effectivePlayers, { rebalance: true }),
        effectivePlayers
      );
    }
    return existing;
  }

  const sqCount = overrideSquadCount ?? 2;
  const base = isManualArrangementExperience(booking.experience, booking.experienceId)
    ? createDefaultManualArrangementTeams(effectivePlayers, {
        enabled: true,
        readyForRoster: false,
        squadCount: sqCount,
      })
    : createDefaultPlayerTeams(effectivePlayers, sqCount);
  return migratePlayerTeamsToStableIds(base, effectivePlayers);
}

function sanitizeConfigPayload(raw: unknown): SessionPlanConfigPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  const format = typeof c.format === "string" ? (c.format as TournamentFormat) : "reduced_round_robin";
  if (!VALID_FORMATS.has(format)) return null;

  const numOpt = (v: unknown, min: number, max: number): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : undefined;

  const priority: PlanningPriority =
    c.planningPriority === "max_playtime" ||
    c.planningPriority === "tournament_experience" ||
    c.planningPriority === "social_simple"
      ? c.planningPriority
      : "balanced";

  const breaks: ScheduledBreakInput[] | undefined = Array.isArray(c.breaks)
    ? c.breaks
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
        .map((b, idx) => ({
          id: typeof b.id === "string" && b.id.trim() ? b.id.trim().slice(0, 64) : `brk_${idx + 1}`,
          title: typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 120) : "Pause",
          afterMatchOrder:
            typeof b.afterMatchOrder === "number" && Number.isFinite(b.afterMatchOrder)
              ? Math.max(0, Math.round(b.afterMatchOrder))
              : undefined,
          durationMinutes:
            typeof b.durationMinutes === "number" && Number.isFinite(b.durationMinutes)
              ? Math.max(1, Math.min(240, Math.round(b.durationMinutes)))
              : 15,
          allowsHeadsetPrep: Boolean(b.allowsHeadsetPrep),
        }))
    : undefined;

  return {
    format,
    squadCount: numOpt(c.squadCount, 2, 20),
    matchDurationMinutes: numOpt(c.matchDurationMinutes, 3, 60),
    briefingMinutes: numOpt(c.briefingMinutes, 0, 90),
    closingBufferMinutes: numOpt(c.closingBufferMinutes, 0, 90),
    sameHeadsetTransitionMinutes: numOpt(c.sameHeadsetTransitionMinutes, 0, 30),
    swapHeadsetTransitionMinutes: numOpt(c.swapHeadsetTransitionMinutes, 0, 30),
    targetRoundsPerSquad: numOpt(c.targetRoundsPerSquad, 1, 19),
    duelMatchCount: numOpt(c.duelMatchCount, 1, 20),
    groupCount: numOpt(c.groupCount, 2, 6),
    includeThirdPlace: typeof c.includeThirdPlace === "boolean" ? c.includeThirdPlace : undefined,
    minPlayTimeMinutes: numOpt(c.minPlayTimeMinutes, 0, 240),
    hardMinPlayTimeMinutes: numOpt(c.hardMinPlayTimeMinutes, 0, 240),
    allowMinPlayTimeDeviation:
      typeof c.allowMinPlayTimeDeviation === "boolean" ? c.allowMinPlayTimeDeviation : undefined,
    planningPriority: priority,
    allowOptionalBonuses:
      typeof c.allowOptionalBonuses === "boolean" ? c.allowOptionalBonuses : undefined,
    preferredMapId: typeof c.preferredMapId === "string" ? c.preferredMapId.trim() : undefined,
    secondSeriesMapId:
      typeof c.secondSeriesMapId === "string" ? c.secondSeriesMapId.trim() : undefined,
    preferredGameModeId:
      typeof c.preferredGameModeId === "string" ? c.preferredGameModeId.trim() : undefined,
    ...(breaks ? { breaks } : {}),
  };
}

export async function getSessionPlanForBooking(
  bookingId: string,
  db: SessionPlannerDb = prisma
): Promise<SessionPlanServiceResult<GetSessionPlanResponse>> {
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    include: { experience: { select: { id: true, name: true, nameEn: true } } },
  });

  if (!booking) {
    return { ok: false, status: 404, error: "Finner ikke booking.", code: "BOOKING_NOT_FOUND" };
  }

  if (isSystemBlockedBooking(booking)) {
    return {
      ok: false,
      status: 400,
      error: "Skyggebookinger og systemblokkerte bolker kan ikke ha egen Session Plan.",
      code: "SYSTEM_BOOKING_NOT_ALLOWED",
    };
  }

  const [disabledRow, catalogRow] = await Promise.all([
    db.setting.findUnique({ where: { key: DISABLED_HEADSETS_SETTING_KEY } }),
    db.setting.findUnique({ where: { key: TACTICAL_ARENA_CATALOG_SETTING_KEY } }),
  ]);

  let existingPlan: SessionPlanRow | null = null;
  try {
    existingPlan = await db.sessionPlan.findUnique({ where: { bookingId } });
  } catch (err) {
    if (isPrismaMissingTableError(err)) {
      return {
        ok: false,
        status: 503,
        error: "SessionPlan-tabellen er ikke migrert i databasen ennå (kjør prisma/sql/session_plan.sql).",
        code: "SESSION_PLAN_TABLE_MISSING",
      };
    }
    throw err;
  }

  const disabledHeadsets = normalizeDisabledHeadsets(disabledRow?.value);
  const catalog = normalizeTacticalCatalog(catalogRow?.value);
  const effectivePlayers = Math.max(booking.players || 0, booking.playerNames?.length || 0);
  const effectiveTeams = normalizePlayerTeams(booking.playerTeams, effectivePlayers);
  const durationMinutes = Math.max(30, booking.duration || 90);
  const isHistorical = booking.date < getTodayOslo();

  const sourceSnapshot = buildSourceSnapshot({
    playerNames: booking.playerNames || [],
    playerTeams: effectiveTeams,
    playerCount: effectivePlayers,
    disabledHeadsets,
    bookingDate: booking.date,
    bookingStartTime: booking.time,
    bookingDurationMinutes: durationMinutes,
  });
  const sourceFingerprint = computeSourceFingerprint(sourceSnapshot);

  const proposals = generateSessionProposals({
    playerNames: booking.playerNames || [],
    playerCount: effectivePlayers,
    playerTeams: effectiveTeams,
    disabledHeadsets,
    bookingDurationMinutes: durationMinutes,
    bookingStartTime: booking.time,
    bookingDate: booking.date,
    catalog,
    maxProposals: 4,
  });

  let formattedPlan: GetSessionPlanResponse["sessionPlan"] = null;
  if (existingPlan) {
    const savedConfig = sanitizeConfigPayload(existingPlan.config) ?? {
      format: "reduced_round_robin",
    };
    const savedPlanRaw = (existingPlan.planData || {}) as Partial<SessionPlanResult>;
    const savedMatches = Array.isArray(savedPlanRaw.matches) ? savedPlanRaw.matches : [];
    const savedSnapshot = savedPlanRaw.sourceSnapshot;

    const sourceDiff: SourceDiffResult = savedSnapshot
      ? diffSourceSnapshots(savedSnapshot, sourceSnapshot)
      : {
          isStale: existingPlan.sourceFingerprint !== sourceFingerprint,
          hasStructuralChanges: existingPlan.sourceFingerprint !== sourceFingerprint,
          hasCosmeticChanges: false,
          structuralReasons:
            existingPlan.sourceFingerprint !== sourceFingerprint
              ? ["Kildedata er endret siden planen ble lagret."]
              : [],
          cosmeticReasons: [],
          warnings: [],
        };

    const teamsForRevalidation = buildEffectiveTeamsForBooking(booking, savedConfig.squadCount);
    const revalidated: SessionPlanResult =
      savedMatches.length > 0
        ? revalidateSessionPlan(
            {
              format: savedConfig.format,
              matches: savedMatches,
              breaks: Array.isArray(savedPlanRaw.breaks) ? savedPlanRaw.breaks : [],
              timing: savedPlanRaw.timing ?? {
                bookingDurationMinutes: durationMinutes,
                bookingStartTime: booking.time,
                bookingDate: booking.date,
                matchDurationMinutes: savedConfig.matchDurationMinutes ?? 10,
                briefingMinutes: savedConfig.briefingMinutes ?? (durationMinutes <= 95 ? 12 : 15),
                closingBufferMinutes: savedConfig.closingBufferMinutes ?? 10,
                sameHeadsetTransitionMinutes: savedConfig.sameHeadsetTransitionMinutes ?? 3,
                swapHeadsetTransitionMinutes: savedConfig.swapHeadsetTransitionMinutes ?? 8,
              },
              catalogSnapshot: savedPlanRaw.catalogSnapshot ?? {
                version: catalog.version,
                defaultMapId: catalog.maps.find((m) => m.isDefault)?.id || "",
                mapsById: {},
                modesById: {},
              },
            },
            {
              playerNames: booking.playerNames || [],
              playerCount: effectivePlayers,
              playerTeams: teamsForRevalidation,
              disabledHeadsets,
              bookingDurationMinutes: durationMinutes,
              bookingStartTime: booking.time,
              bookingDate: booking.date,
              isPastOrHistoricalPlan: isHistorical,
              matchDurationMinutes: savedConfig.matchDurationMinutes,
              briefingMinutes: savedConfig.briefingMinutes,
              closingBufferMinutes: savedConfig.closingBufferMinutes,
              sameHeadsetTransitionMinutes: savedConfig.sameHeadsetTransitionMinutes,
              swapHeadsetTransitionMinutes: savedConfig.swapHeadsetTransitionMinutes,
              targetRoundsPerSquad: savedConfig.targetRoundsPerSquad,
              duelMatchCount: savedConfig.duelMatchCount,
              groupCount: savedConfig.groupCount,
              includeThirdPlace: savedConfig.includeThirdPlace,
              minPlayTimeMinutes: savedConfig.minPlayTimeMinutes,
              hardMinPlayTimeMinutes: savedConfig.hardMinPlayTimeMinutes,
              allowMinPlayTimeDeviation: savedConfig.allowMinPlayTimeDeviation,
              planningPriority: savedConfig.planningPriority,
              allowOptionalBonuses: savedConfig.allowOptionalBonuses,
              preferredMapId: savedConfig.preferredMapId,
              secondSeriesMapId: savedConfig.secondSeriesMapId,
              preferredGameModeId: savedConfig.preferredGameModeId,
              breaks: savedConfig.breaks,
              catalog,
            }
          )
        : buildSessionPlan({
            playerNames: booking.playerNames || [],
            playerCount: effectivePlayers,
            playerTeams: teamsForRevalidation,
            disabledHeadsets,
            bookingDurationMinutes: durationMinutes,
            bookingStartTime: booking.time,
            bookingDate: booking.date,
            isPastOrHistoricalPlan: isHistorical,
            ...savedConfig,
            catalog,
          });

    const isStale = existingPlan.sourceFingerprint !== sourceFingerprint || sourceDiff.isStale;
    const statusVal: SessionPlanStatus = VALID_PLAN_STATUSES.has(
      existingPlan.status as SessionPlanStatus
    )
      ? (existingPlan.status as SessionPlanStatus)
      : "draft";

    formattedPlan = {
      id: existingPlan.id,
      version: existingPlan.version,
      status: statusVal,
      schemaVersion: existingPlan.schemaVersion,
      sourceFingerprint: existingPlan.sourceFingerprint,
      createdByEmail: existingPlan.createdByEmail,
      updatedByEmail: existingPlan.updatedByEmail,
      createdAt: existingPlan.createdAt.toISOString(),
      updatedAt: existingPlan.updatedAt.toISOString(),
      isStale,
      sourceDiff: { ...sourceDiff, isStale },
      config: savedConfig,
      planData: isHistorical && savedMatches.length > 0 ? { ...revalidated, issues: revalidated.issues } : revalidated,
    };
  }

  return {
    ok: true,
    status: 200,
    data: {
      booking: {
        id: booking.id,
        date: booking.date,
        time: booking.time,
        duration: durationMinutes,
        players: booking.players,
        firstName: booking.firstName || "",
        lastName: booking.lastName || "",
        companyName: booking.companyName ?? null,
        playerNames: booking.playerNames || [],
        playerTeams: effectiveTeams,
        experienceId: booking.experienceId,
        experienceName: booking.experience?.name || booking.experienceId,
      },
      isHistorical,
      disabledHeadsets,
      catalog,
      sourceSnapshot,
      sourceFingerprint,
      proposals,
      sessionPlan: formattedPlan,
    },
  };
}

export async function saveSessionPlanForBooking(
  bookingId: string,
  payload: SaveSessionPlanPayload,
  actorEmail: string,
  db: SessionPlannerDb = prisma
): Promise<
  SessionPlanServiceResult<{
    id: string;
    version: number;
    status: SessionPlanStatus;
    schemaVersion: number;
    sourceFingerprint: string;
    updatedAt: string;
    config: SessionPlanConfigPayload;
    planData: SessionPlanResult;
    issues: ValidationIssue[];
    bookingPlayerTeamsUpdated: boolean;
  }>
> {
  const targetStatus = (payload.status || "draft") as SessionPlanStatus;
  if (!VALID_PLAN_STATUSES.has(targetStatus)) {
    return {
      ok: false,
      status: 400,
      error: "Ugyldig status for SessionPlan (må være 'draft', 'ready' eller 'archived').",
      code: "INVALID_STATUS",
    };
  }

  const cleanConfig = sanitizeConfigPayload(payload.config);
  if (!cleanConfig) {
    return {
      ok: false,
      status: 400,
      error: "Ugyldig SessionPlan-konfigurasjon eller turneringsformat.",
      code: "INVALID_CONFIG",
    };
  }

  const expectedVersion =
    typeof payload.expectedVersion === "number" && Number.isInteger(payload.expectedVersion)
      ? payload.expectedVersion
      : null;

  try {
    return await db.$transaction(async (tx) => {
      let booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: { experience: { select: { id: true, name: true, nameEn: true } } },
      });

      if (!booking) {
        return { ok: false, status: 404, error: "Finner ikke booking.", code: "BOOKING_NOT_FOUND" };
      }

      if (isSystemBlockedBooking(booking)) {
        return {
          ok: false,
          status: 400,
          error: "Skyggebookinger og systemblokkerte bolker kan ikke ha egen Session Plan.",
          code: "SYSTEM_BOOKING_NOT_ALLOWED",
        };
      }

      const [disabledRow, catalogRow, existingPlan] = await Promise.all([
        tx.setting.findUnique({ where: { key: DISABLED_HEADSETS_SETTING_KEY } }),
        tx.setting.findUnique({ where: { key: TACTICAL_ARENA_CATALOG_SETTING_KEY } }),
        tx.sessionPlan.findUnique({ where: { bookingId } }),
      ]);

      // Optimistic concurrency presence checks BEFORE expensive recalculation
      if (existingPlan) {
        if (expectedVersion === null || expectedVersion < 1) {
          return {
            ok: false,
            status: 409,
            error: "En annen gamemaster har allerede opprettet en Session Plan for denne bookingen.",
            code: "CONCURRENT_CREATE_CONFLICT",
            details: {
              currentVersion: existingPlan.version,
              updatedByEmail: existingPlan.updatedByEmail,
            },
          };
        }
        if (existingPlan.version !== expectedVersion) {
          return {
            ok: false,
            status: 409,
            error: `Session Plan ble oppdatert av ${existingPlan.updatedByEmail || "en annen bruker"} (versjon ${existingPlan.version}). Last inn på nytt før lagring.`,
            code: "VERSION_CONFLICT",
            details: {
              currentVersion: existingPlan.version,
              expectedVersion,
              updatedByEmail: existingPlan.updatedByEmail,
            },
          };
        }
      } else if (expectedVersion !== null && expectedVersion > 0) {
        return {
          ok: false,
          status: 409,
          error: "Session Plan ble slettet av en annen gamemaster før endringene dine kunne lagres.",
          code: "PLAN_DELETED_CONFLICT",
        };
      }

      const disabledHeadsets = normalizeDisabledHeadsets(disabledRow?.value);
      const catalog = normalizeTacticalCatalog(catalogRow?.value);
      const durationMinutes = Math.max(30, booking.duration || 90);
      const effectivePlayers = Math.max(booking.players || 0, booking.playerNames?.length || 0);
      const isHistorical = booking.date < getTodayOslo();

      // Always verify against the booking's sourceFingerprint BEFORE optional squad sync if client passed a stale fingerprint
      const currentSnapshot = buildSourceSnapshot({
        playerNames: booking.playerNames || [],
        playerTeams: normalizePlayerTeams(booking.playerTeams, effectivePlayers),
        playerCount: effectivePlayers,
        disabledHeadsets,
        bookingDate: booking.date,
        bookingStartTime: booking.time,
        bookingDurationMinutes: durationMinutes,
      });
      const currentFingerprint = computeSourceFingerprint(currentSnapshot);

      if (
        payload.clientCatalogVersion !== undefined &&
        payload.clientCatalogVersion !== null &&
        payload.clientCatalogVersion !== catalog.version
      ) {
        return {
          ok: false,
          status: 409,
          error: "Tactical Arena-katalogen har endret seg mens planen ble redigert. Oppdater og kontroller planen før lagring.",
          code: "CATALOG_CHANGED_CONFLICT",
          details: {
            expectedCatalogVersion: payload.clientCatalogVersion,
            currentCatalogVersion: catalog.version,
          },
        };
      }

      if (
        payload.clientSourceFingerprint &&
        payload.clientSourceFingerprint !== currentFingerprint
      ) {
        return {
          ok: false,
          status: 409,
          error: "Booking eller headsetstatus har endret seg mens planen ble redigert. Oppdater og kontroller planen før lagring.",
          code: "SOURCE_CHANGED_CONFLICT",
          details: {
            expectedSourceFingerprint: payload.clientSourceFingerprint,
            currentSourceFingerprint: currentFingerprint,
          },
        };
      }

      // Single-source-of-truth squad sync: optionally transfer chosen squadCount to Booking.playerTeams
      let bookingPlayerTeamsUpdated = false;
      let plannerTeams: PlayerTeamsConfig;
      if (payload.applySquadCountToBooking && cleanConfig.squadCount) {
        const syncedTeams = buildEffectiveTeamsForBooking(booking, cleanConfig.squadCount);
        booking = await tx.booking.update({
          where: { id: bookingId },
          data: { playerTeams: syncedTeams as unknown as Prisma.InputJsonValue },
          include: { experience: { select: { id: true, name: true, nameEn: true } } },
        });
        plannerTeams = syncedTeams;
        bookingPlayerTeamsUpdated = true;
      } else {
        plannerTeams = buildEffectiveTeamsForBooking(booking, cleanConfig.squadCount);
      }

      // Server ALWAYS recomputes schedule, metrics, fingerprint, and validation issues cleanly (never trusts client values)
      let computedPlan = buildSessionPlan({
        playerNames: booking.playerNames || [],
        playerCount: effectivePlayers,
        playerTeams: plannerTeams,
        disabledHeadsets,
        bookingDurationMinutes: durationMinutes,
        bookingStartTime: booking.time,
        bookingDate: booking.date,
        isPastOrHistoricalPlan: isHistorical,
        format: cleanConfig.format,
        matchDurationMinutes: cleanConfig.matchDurationMinutes,
        briefingMinutes: cleanConfig.briefingMinutes,
        closingBufferMinutes: cleanConfig.closingBufferMinutes,
        sameHeadsetTransitionMinutes: cleanConfig.sameHeadsetTransitionMinutes,
        swapHeadsetTransitionMinutes: cleanConfig.swapHeadsetTransitionMinutes,
        targetRoundsPerSquad: cleanConfig.targetRoundsPerSquad,
        duelMatchCount: cleanConfig.duelMatchCount,
        groupCount: cleanConfig.groupCount,
        includeThirdPlace: cleanConfig.includeThirdPlace,
        minPlayTimeMinutes: cleanConfig.minPlayTimeMinutes,
        hardMinPlayTimeMinutes: cleanConfig.hardMinPlayTimeMinutes,
        allowMinPlayTimeDeviation: cleanConfig.allowMinPlayTimeDeviation,
        planningPriority: cleanConfig.planningPriority,
        allowOptionalBonuses: cleanConfig.allowOptionalBonuses,
        breaks: cleanConfig.breaks,
        catalog,
        preferredMapId: cleanConfig.preferredMapId,
        secondSeriesMapId: cleanConfig.secondSeriesMapId,
        preferredGameModeId: cleanConfig.preferredGameModeId,
        customMatches:
          Array.isArray(payload.customMatches) && payload.customMatches.length > 0
            ? payload.customMatches
            : undefined,
      });

      if (payload.playoffResolutions && Object.keys(payload.playoffResolutions).length > 0) {
        computedPlan = resolveDynamicPlayoffsInPlan(computedPlan, payload.playoffResolutions, {
          disabledHeadsets,
          catalog,
        });
      }

      if (targetStatus === "ready" && computedPlan.hasErrors) {
        return {
          ok: false,
          status: 422,
          error: "Planen inneholder valideringsfeil eller utestående konflikter og kan ikke markeres som klar.",
          code: "PLAN_VALIDATION_FAILED",
          details: { issues: computedPlan.issues },
        };
      }

      // Compute final sourceFingerprint over persisted booking state
      const persistedSnapshot = buildSourceSnapshot({
        playerNames: booking.playerNames || [],
        playerTeams: normalizePlayerTeams(booking.playerTeams, effectivePlayers),
        playerCount: effectivePlayers,
        disabledHeadsets,
        bookingDate: booking.date,
        bookingStartTime: booking.time,
        bookingDurationMinutes: durationMinutes,
      });
      const persistedFingerprint = computeSourceFingerprint(persistedSnapshot);

      const finalConfig: SessionPlanConfigPayload = {
        ...cleanConfig,
        squadCount: computedPlan.metrics.squadCount,
        matchDurationMinutes: computedPlan.timing.matchDurationMinutes,
        briefingMinutes: computedPlan.timing.briefingMinutes,
        closingBufferMinutes: computedPlan.timing.closingBufferMinutes,
        sameHeadsetTransitionMinutes: computedPlan.timing.sameHeadsetTransitionMinutes,
        swapHeadsetTransitionMinutes: computedPlan.timing.swapHeadsetTransitionMinutes,
      };

      const verifyPostWriteConsistency = async () => {
        const [postBooking, postDisabledRow, postCatalogRow] = await Promise.all([
          tx.booking.findUnique({
            where: { id: bookingId },
            include: { experience: { select: { id: true, name: true, nameEn: true } } },
          }),
          tx.setting.findUnique({ where: { key: DISABLED_HEADSETS_SETTING_KEY } }),
          tx.setting.findUnique({ where: { key: TACTICAL_ARENA_CATALOG_SETTING_KEY } }),
        ]);

        if (!postBooking || isSystemBlockedBooking(postBooking)) {
          throw new ConcurrentSourceRaceError(
            409,
            "Bookingen ble endret eller slettet av en annen bruker under lagring.",
            "BOOKING_CHANGED_CONFLICT"
          );
        }

        const postDisabled = normalizeDisabledHeadsets(postDisabledRow?.value);
        const postCatalog = normalizeTacticalCatalog(postCatalogRow?.value);
        const postDuration = Math.max(30, postBooking.duration || 90);
        const postPlayers = Math.max(
          postBooking.players || 0,
          postBooking.playerNames?.length || 0
        );
        const postSnapshot = buildSourceSnapshot({
          playerNames: postBooking.playerNames || [],
          playerTeams: normalizePlayerTeams(postBooking.playerTeams, postPlayers),
          playerCount: postPlayers,
          disabledHeadsets: postDisabled,
          bookingDate: postBooking.date,
          bookingStartTime: postBooking.time,
          bookingDurationMinutes: postDuration,
        });
        const postFingerprint = computeSourceFingerprint(postSnapshot);

        if (postFingerprint !== persistedFingerprint) {
          throw new ConcurrentSourceRaceError(
            409,
            "Booking eller headsetstatus endret seg mens planen ble lagret. Last inn og kontroller planen før ny lagring.",
            "SOURCE_CHANGED_CONFLICT",
            {
              expectedSourceFingerprint: persistedFingerprint,
              currentSourceFingerprint: postFingerprint,
            }
          );
        }

        if (postCatalog.version !== catalog.version) {
          throw new ConcurrentSourceRaceError(
            409,
            "Tactical Arena-katalogen ble oppdatert mens planen ble lagret. Last inn og kontroller planen før ny lagring.",
            "CATALOG_CHANGED_CONFLICT",
            {
              expectedCatalogVersion: catalog.version,
              currentCatalogVersion: postCatalog.version,
            }
          );
        }
      };

      if (existingPlan) {
        // Atomic DB-level optimistic concurrency update: only succeeds if version matches expectedVersion
        const updateRes = await tx.sessionPlan.updateMany({
          where: {
            bookingId,
            version: expectedVersion!,
          },
          data: {
            version: { increment: 1 },
            status: targetStatus,
            schemaVersion: 1,
            sourceFingerprint: persistedFingerprint,
            config: finalConfig as unknown as Prisma.InputJsonValue,
            planData: computedPlan as unknown as Prisma.InputJsonValue,
            updatedByEmail: actorEmail,
          },
        });

        if (updateRes.count === 0) {
          const latest = await tx.sessionPlan.findUnique({ where: { bookingId } });
          if (!latest) {
            return {
              ok: false,
              status: 409,
              error: "Session Plan ble slettet av en annen gamemaster før endringene dine kunne lagres.",
              code: "PLAN_DELETED_CONFLICT",
            };
          }
          return {
            ok: false,
            status: 409,
            error: "Samtidig oppdatering oppdaget. Last inn Session Plan på nytt før lagring.",
            code: "VERSION_CONFLICT",
            details: {
              currentVersion: latest.version,
              updatedByEmail: latest.updatedByEmail,
            },
          };
        }

        await verifyPostWriteConsistency();
        const freshSaved = await tx.sessionPlan.findUnique({ where: { bookingId } });
        return {
          ok: true,
          status: 200,
          data: {
            id: freshSaved?.id || existingPlan.id,
            version: freshSaved?.version ?? expectedVersion! + 1,
            status: targetStatus,
            schemaVersion: 1,
            sourceFingerprint: persistedFingerprint,
            updatedAt: (freshSaved?.updatedAt || new Date()).toISOString(),
            config: finalConfig,
            planData: computedPlan,
            issues: computedPlan.issues,
            bookingPlayerTeamsUpdated,
          },
        };
      }

      // First creation: protect against simultaneous creation via unique constraint on bookingId (P2002)
      try {
        const created = await tx.sessionPlan.create({
          data: {
            bookingId,
            version: 1,
            status: targetStatus,
            schemaVersion: 1,
            sourceFingerprint: persistedFingerprint,
            config: finalConfig as unknown as Prisma.InputJsonValue,
            planData: computedPlan as unknown as Prisma.InputJsonValue,
            createdByEmail: actorEmail,
            updatedByEmail: actorEmail,
          },
        });

        await verifyPostWriteConsistency();

        return {
          ok: true,
          status: 201,
          data: {
            id: created.id,
            version: created.version,
            status: targetStatus,
            schemaVersion: created.schemaVersion,
            sourceFingerprint: created.sourceFingerprint,
            updatedAt: created.updatedAt.toISOString(),
            config: finalConfig,
            planData: computedPlan,
            issues: computedPlan.issues,
            bookingPlayerTeamsUpdated,
          },
        };
      } catch (createErr) {
        if (createErr instanceof ConcurrentSourceRaceError) {
          throw createErr;
        }
        if (isPrismaUniqueViolation(createErr)) {
          return {
            ok: false,
            status: 409,
            error: "En annen gamemaster opprettet nettopp den første planen for denne bookingen.",
            code: "CONCURRENT_CREATE_CONFLICT",
          };
        }
        throw createErr;
      }
    });
  } catch (err) {
    if (err instanceof ConcurrentSourceRaceError) {
      return {
        ok: false,
        status: err.status,
        error: err.message,
        code: err.code,
        details: err.details,
      };
    }
    if (isPrismaMissingTableError(err)) {
      return {
        ok: false,
        status: 503,
        error: "SessionPlan-tabellen er ikke migrert i databasen ennå (kjør prisma/sql/session_plan.sql).",
        code: "SESSION_PLAN_TABLE_MISSING",
      };
    }
    throw err;
  }
}

export async function deleteSessionPlanForBooking(
  bookingId: string,
  options: { expectedVersion?: number | null; archive?: boolean },
  actorEmail: string,
  db: SessionPlannerDb = prisma
): Promise<
  SessionPlanServiceResult<{
    deleted?: boolean;
    archived?: boolean;
    version?: number;
  }>
> {
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    include: { experience: { select: { id: true, name: true, nameEn: true } } },
  });

  if (!booking) {
    return { ok: false, status: 404, error: "Finner ikke booking.", code: "BOOKING_NOT_FOUND" };
  }
  if (isSystemBlockedBooking(booking)) {
    return {
      ok: false,
      status: 400,
      error: "Skyggebookinger og systemblokkerte bolker kan ikke ha Session Plan.",
      code: "SYSTEM_BOOKING_NOT_ALLOWED",
    };
  }

  const expectedVersion =
    typeof options.expectedVersion === "number" && Number.isInteger(options.expectedVersion)
      ? options.expectedVersion
      : undefined;

  try {
    return await db.$transaction(async (tx) => {
      if (options.archive) {
        const res = await tx.sessionPlan.updateMany({
          where: {
            bookingId,
            ...(expectedVersion !== undefined ? { version: expectedVersion } : {}),
          },
          data: {
            status: "archived",
            version: { increment: 1 },
            updatedByEmail: actorEmail,
          },
        });

        if (res.count === 0) {
          const latest = await tx.sessionPlan.findUnique({ where: { bookingId } });
          if (!latest) {
            return { ok: false, status: 404, error: "Finner ikke Session Plan.", code: "SESSION_PLAN_NOT_FOUND" };
          }
          return {
            ok: false,
            status: 409,
            error: `Session Plan ble endret av ${latest.updatedByEmail || "en annen bruker"} (versjon ${latest.version}).`,
            code: "VERSION_CONFLICT",
            details: { currentVersion: latest.version },
          };
        }

        const updated = await tx.sessionPlan.findUnique({ where: { bookingId } });
        return {
          ok: true,
          status: 200,
          data: { archived: true, version: updated?.version },
        };
      }

      const res = await tx.sessionPlan.deleteMany({
        where: {
          bookingId,
          ...(expectedVersion !== undefined ? { version: expectedVersion } : {}),
        },
      });

      if (res.count === 0) {
        const latest = await tx.sessionPlan.findUnique({ where: { bookingId } });
        if (!latest) {
          return { ok: false, status: 404, error: "Finner ikke Session Plan.", code: "SESSION_PLAN_NOT_FOUND" };
        }
        return {
          ok: false,
          status: 409,
          error: `Session Plan ble endret av ${latest.updatedByEmail || "en annen bruker"} før sletting (versjon ${latest.version}).`,
          code: "VERSION_CONFLICT",
          details: { currentVersion: latest.version },
        };
      }

      return {
        ok: true,
        status: 200,
        data: { deleted: true },
      };
    });
  } catch (err) {
    if (isPrismaMissingTableError(err)) {
      return {
        ok: false,
        status: 503,
        error: "SessionPlan-tabellen er ikke migrert i databasen ennå.",
        code: "SESSION_PLAN_TABLE_MISSING",
      };
    }
    throw err;
  }
}

/**
 * Loads lightweight SessionPlan summaries for `GET /api/admin/bookings`.
 * Returns an empty map cleanly if the SessionPlan SQL migration has not yet run.
 */
export async function loadSessionPlanSummariesMap(
  bookings: BookingRowForPlanner[],
  disabledHeadsets: HeadsetId[],
  db: SessionPlannerDb = prisma
): Promise<Map<string, SessionPlanSummary>> {
  const summaries = new Map<string, SessionPlanSummary>();

  let rows: Array<{
    bookingId: string;
    id: string;
    version: number;
    status: string;
    sourceFingerprint: string;
    updatedAt: Date;
    config: unknown;
    planData: unknown;
  }> = [];

  try {
    rows = await db.sessionPlan.findMany({
      select: {
        bookingId: true,
        id: true,
        version: true,
        status: true,
        sourceFingerprint: true,
        updatedAt: true,
        config: true,
        planData: true,
      },
    });
  } catch (err) {
    if (isPrismaMissingTableError(err)) {
      return summaries;
    }
    throw err;
  }

  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  for (const row of rows) {
    const b = bookingById.get(row.bookingId);
    let isStale = false;
    if (b) {
      const effectivePlayers = Math.max(b.players || 0, b.playerNames?.length || 0);
      const snap = buildSourceSnapshot({
        playerNames: b.playerNames || [],
        playerTeams: normalizePlayerTeams(b.playerTeams, effectivePlayers),
        playerCount: effectivePlayers,
        disabledHeadsets,
        bookingDate: b.date,
        bookingStartTime: b.time,
        bookingDurationMinutes: Math.max(30, b.duration || 90),
      });
      isStale = computeSourceFingerprint(snap) !== row.sourceFingerprint;
    }

    const cfg = (row.config || {}) as { format?: TournamentFormat };
    const pData = (row.planData || {}) as {
      hasErrors?: boolean;
      matches?: unknown[];
      playerSummaries?: Array<{
        playerIndex?: number;
        fixedHeadset?: HeadsetId | null;
        isRotating?: boolean;
      }>;
      metrics?: {
        headsetMetrics?: {
          fixedHeadsetPlayerCount?: number;
          rotatingPlayerCount?: number;
        };
      };
    };
    const status: SessionPlanStatus = VALID_PLAN_STATUSES.has(row.status as SessionPlanStatus)
      ? (row.status as SessionPlanStatus)
      : "draft";
    const hasErrors = Boolean(pData.hasErrors);

    let playerHeadsets:
      | Record<number, { fixedHeadset: HeadsetId | null; isRotating: boolean }>
      | undefined;
    let fixedHeadsetPlayerCount: number | undefined;
    let rotatingPlayerCount: number | undefined;

    if (status !== "archived" && !isStale && !hasErrors && Array.isArray(pData.playerSummaries)) {
      const map: Record<number, { fixedHeadset: HeadsetId | null; isRotating: boolean }> = {};
      for (const ps of pData.playerSummaries) {
        if (typeof ps?.playerIndex === "number" && Number.isInteger(ps.playerIndex)) {
          map[ps.playerIndex] = {
            fixedHeadset: ps.fixedHeadset ?? null,
            isRotating: Boolean(ps.isRotating),
          };
        }
      }
      if (Object.keys(map).length > 0) {
        playerHeadsets = map;
        fixedHeadsetPlayerCount = pData.metrics?.headsetMetrics?.fixedHeadsetPlayerCount;
        rotatingPlayerCount = pData.metrics?.headsetMetrics?.rotatingPlayerCount;
      }
    }

    summaries.set(row.bookingId, {
      id: row.id,
      version: row.version,
      status,
      format: cfg.format && VALID_FORMATS.has(cfg.format) ? cfg.format : null,
      isStale,
      matchCount: Array.isArray(pData.matches) ? pData.matches.length : 0,
      hasErrors,
      updatedAt: row.updatedAt.toISOString(),
      ...(playerHeadsets ? { playerHeadsets } : {}),
      ...(typeof fixedHeadsetPlayerCount === "number" ? { fixedHeadsetPlayerCount } : {}),
      ...(typeof rotatingPlayerCount === "number" ? { rotatingPlayerCount } : {}),
    });
  }

  return summaries;
}
