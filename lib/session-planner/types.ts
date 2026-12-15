import type {
  HeadsetId,
  PlayerHeadsetOverride,
  PlayerTeamsConfig,
} from "../tactical-arena";

export type TournamentFormat =
  | "fixed_duel"
  | "round_robin"
  | "double_round_robin"
  | "reduced_round_robin"
  | "group_stage"
  | "group_stage_finals"
  | "knockout_placement";

export type GameModeCategory = "competitive" | "cooperative";

export type PlanningPriority =
  | "balanced"
  | "max_playtime"
  | "tournament_experience"
  | "social_simple";

export const PLANNING_PRIORITY_LABELS: Record<PlanningPriority, string> = {
  balanced: "Balansert (standard)",
  max_playtime: "Mest mulig spilletid",
  tournament_experience: "Turneringsopplevelse",
  social_simple: "Sosialt arrangement / enkel logistikk",
};

export interface TacticalGameMode {
  id: string;
  code: string;
  name: string;
  category: GameModeCategory;
  isActive: boolean;
  requiresEqualTeamSizes: boolean;
  sortOrder: number;
}

export interface TacticalMap {
  id: string;
  name: string;
  isActive: boolean;
  isDefault: boolean;
  sortOrder: number;
  supportedModeIds: string[];
}

export interface TacticalArenaCatalog {
  version: number;
  maps: TacticalMap[];
  gameModes: TacticalGameMode[];
}

export const TACTICAL_ARENA_CATALOG_SETTING_KEY = "tactical_arena_catalog";

export const SESSION_PLANNER_DEFAULTS = {
  MATCH_DURATION_MINUTES: 10,
  QUICK_MATCH_DURATIONS: [5, 7, 8, 10, 15] as readonly number[],
  BRIEFING_90_MINUTES: 12,
  BRIEFING_LONG_MINUTES: 15,
  TRANSITION_SAME_HEADSETS_MINUTES: 3,
  TRANSITION_SWAP_HEADSETS_MINUTES: 8,
  CLOSING_BUFFER_MINUTES: 10,
  SYSTEM_SWITCH_MINUTES: 10,
  MAX_PLAYERS_PER_TEAM_IN_MATCH: 5,
  MAX_CONCURRENT_PLAYERS: 10,
  MAX_TOTAL_PLAYERS: 64,
  MIN_SQUADS: 2,
  MAX_SQUADS: 20,
  MIN_PLAY_TIME_DEFAULT_MINUTES: 20,
  RECOMMENDED_MAX_CONTINUOUS_PLAY_MINUTES: 30,
  PARTIAL_HANDOVER_THRESHOLD_RATIO: 0.4,
} as const;

export const FORMAT_LABELS: Record<TournamentFormat, string> = {
  fixed_duel: "Fast lagduell",
  round_robin: "Alle mot alle",
  double_round_robin: "Dobbel serie",
  reduced_round_robin: "Redusert serie",
  group_stage: "Puljespill",
  group_stage_finals: "Puljespill + Finale",
  knockout_placement: "Sluttspill med plasseringskamper",
};

export interface PlannerPlayer {
  playerId: string;
  playerIndex: number;
  displayName: string;
  squadIndex: number;
  squadName: string;
  manualOverride?: PlayerHeadsetOverride;
}

export interface PlannerSquad {
  squadIndex: number;
  name: string;
  playerIds: string[];
  groupId?: string;
}

export interface MatchParticipantRef {
  kind: "squad" | "placement" | "winner" | "loser";
  squadIndex?: number;
  groupId?: string;
  place?: number;
  sourceMatchId?: string;
  label: string;
}

export interface ScheduledBreakInput {
  id: string;
  title: string;
  afterMatchOrder?: number;
  durationMinutes: number;
  allowsHeadsetPrep?: boolean;
}

export interface MatchScheduleDraft {
  id: string;
  order: number;
  stage: "group" | "semifinal" | "third_place" | "final" | "placement" | "regular";
  groupId?: string;
  title: string;
  home: MatchParticipantRef;
  away: MatchParticipantRef;
  durationMinutes: number;
  mapId?: string;
  mapName?: string;
  gameModeId?: string;
  gameModeName?: string;
  gameModeCategory?: GameModeCategory;
  dependsOnMatchIds: string[];
  isMandatory: boolean;
  homeActivePlayerIds?: string[];
  awayActivePlayerIds?: string[];
}

export interface PlayoffXrcadeOverride {
  matchId: string;
  matchOrder: number;
  matchTitle: string;
  playerId: string;
  displayName: string;
  squadName: string;
  originalImportedHeadset: HeadsetId | null;
  assignedPlayoffHeadset: HeadsetId;
  reason: "previously_rotating" | "fixed_headset_changed";
}

export interface MatchScheduleEntry extends MatchScheduleDraft {
  startOffsetMinutes: number;
  endOffsetMinutes: number;
  startTimeLabel?: string;
  endTimeLabel?: string;
  transitionBeforeMinutes: number;
  transitionReason: "briefing" | "same_headsets" | "partial_swap" | "full_swap" | "system_switch";
  handoverHeadsetCount: number;
  homeBenchedPlayerIds: string[];
  awayBenchedPlayerIds: string[];
  headsetAssignments: Record<string, HeadsetId>;
  isDynamicPlayoff: boolean;
  candidateHomeSquadIndices: number[];
  candidateAwaySquadIndices: number[];
  requiresLiveHeadsetReassignment: boolean;
  playoffXrcadeOverrides?: PlayoffXrcadeOverride[];
}

export interface ScheduledBreakEntry extends ScheduledBreakInput {
  startOffsetMinutes: number;
  endOffsetMinutes: number;
  startTimeLabel?: string;
  endTimeLabel?: string;
  beforeMatchOrder?: number;
}

export interface PlayerPlayTimeSummary {
  playerId: string;
  playerIndex: number;
  displayName: string;
  squadIndex: number;
  squadName: string;
  guaranteedMatchCount: number;
  guaranteedPlayMinutes: number;
  potentialExtraMatchCount: number;
  potentialMaxPlayMinutes: number;
  fixedHeadset: HeadsetId | null;
  isRotating: boolean;
  requiresManualXrcadeAssignment: boolean;
  perMatchHeadsets: Record<string, HeadsetId>;
  benchedMatchIds: string[];
  headsetSwitchCount: number;
}

export interface HeadsetOptimizationMetrics {
  fixedHeadsetPlayerCount: number;
  uniqueHeadsetsInUseCount: number;
  rotatingPlayerCount: number;
  totalHeadsetSwitchesCount: number;
  xrcadeManualAssignmentsCount: number;
  reserveHeadsetCount: number;
}

export interface ValidationIssue {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  matchId?: string;
  playerId?: string;
  squadIndex?: number;
}

export interface TimingConfig {
  bookingDurationMinutes: number;
  bookingStartTime?: string;
  bookingDate?: string;
  matchDurationMinutes: number;
  briefingMinutes: number;
  closingBufferMinutes: number;
  sameHeadsetTransitionMinutes: number;
  swapHeadsetTransitionMinutes: number;
  requiresCalibrationSystemSwitch?: boolean;
  systemSwitchMinutes?: number;
}

export interface SessionPlanMetrics {
  playerCount: number;
  squadCount: number;
  squadSizes: number[];
  activeHeadsetCount: number;
  activeHeadsets: HeadsetId[];
  matchCount: number;
  mandatoryMatchCount: number;
  optionalMatchCount: number;
  totalGameplayMinutes: number;
  totalTransitionMinutes: number;
  totalBreakMinutes: number;
  usedTotalMinutes: number;
  remainingBufferMinutes: number;
  extraFreeMinutes: number;
  totalPhysicalHandoversCount: number;
  estimatedEndOffsetMinutes: number;
  estimatedEndTime?: string;
  minPlayMinutes: number;
  avgPlayMinutes: number;
  maxPlayMinutes: number;
  potentialMaxPlayMinutes: number;
  headsetMetrics: HeadsetOptimizationMetrics;
}

export interface SourceSnapshot {
  playerCount: number;
  playerNames: string[];
  playerIds: string[];
  hasLegacyMissingPlayerIds: boolean;
  squadCount: number;
  squadNames: string[];
  assignments: number[];
  headsetOverrides: Record<string, PlayerHeadsetOverride>;
  disabledHeadsets: HeadsetId[];
  bookingDate: string | null;
  bookingStartTime: string | null;
  bookingDurationMinutes: number;
}

export interface SourceDiffResult {
  isStale: boolean;
  hasStructuralChanges: boolean;
  hasCosmeticChanges: boolean;
  structuralReasons: string[];
  cosmeticReasons: string[];
  warnings: string[];
}

export interface SessionPlanInput {
  playerNames: string[];
  playerTeams?: PlayerTeamsConfig | null;
  playerCount?: number;
  disabledHeadsets?: string[];
  bookingDurationMinutes: number;
  bookingStartTime?: string;
  bookingDate?: string;
  isPastOrHistoricalPlan?: boolean;
  format: TournamentFormat;
  matchDurationMinutes?: number;
  briefingMinutes?: number;
  closingBufferMinutes?: number;
  sameHeadsetTransitionMinutes?: number;
  swapHeadsetTransitionMinutes?: number;
  targetRoundsPerSquad?: number;
  duelMatchCount?: number;
  minPlayTimeMinutes?: number;
  hardMinPlayTimeMinutes?: number;
  allowMinPlayTimeDeviation?: boolean;
  planningPriority?: PlanningPriority;
  allowOptionalBonuses?: boolean;
  breaks?: ScheduledBreakInput[];
  catalog?: TacticalArenaCatalog | null;
  preferredMapId?: string;
  secondSeriesMapId?: string;
  preferredGameModeId?: string;
  customMatches?: MatchScheduleDraft[];
  groupCount?: number;
  includeThirdPlace?: boolean;
  placementBracketSize?: number;
}

export interface SessionPlanResult {
  format: TournamentFormat;
  formatLabel: string;
  timing: TimingConfig;
  squads: PlannerSquad[];
  players: PlannerPlayer[];
  matches: MatchScheduleEntry[];
  breaks: ScheduledBreakEntry[];
  playerSummaries: PlayerPlayTimeSummary[];
  metrics: SessionPlanMetrics;
  issues: ValidationIssue[];
  hasErrors: boolean;
  warnings: string[];
  sourceSnapshot: SourceSnapshot;
  sourceFingerprint: string;
  playoffXrcadeOverrides?: PlayoffXrcadeOverride[];
  configSummary?: {
    planningPriority: PlanningPriority;
    minPlayTimeMinutes?: number;
    hardMinPlayTimeMinutes?: number;
    allowMinPlayTimeDeviation?: boolean;
    secondSeriesMapId?: string;
  };
  catalogSnapshot: {
    version: number;
    defaultMapId: string;
    mapsById: Record<string, { name: string; isActive: boolean }>;
    modesById: Record<
      string,
      {
        name: string;
        code: string;
        category: GameModeCategory;
        isActive: boolean;
        requiresEqualTeamSizes: boolean;
      }
    >;
  };
}

export interface SessionProposalCard {
  id: string;
  format: TournamentFormat;
  formatLabel: string;
  squadCount: number;
  squadSizes: number[];
  matchCount: number;
  matchDurationMinutes: number;
  guaranteedMinPlayMinutes: number;
  avgPlayMinutes: number;
  estimatedEndOffsetMinutes: number;
  estimatedEndTime?: string;
  safetyBufferMinutes: number;
  fixedHeadsetPlayerCount: number;
  rotatingPlayerCount: number;
  xrcadeManualAssignmentsCount: number;
  warnings: string[];
  isRecommended: boolean;
  score: number;
  reasonSummary: string;
  plan: SessionPlanResult;
}

export interface PlayoffMatchResolution {
  homeSquadIndex: number;
  awaySquadIndex: number;
}

export interface ProposalGenerationOptions {
  playerNames?: string[];
  playerCount: number;
  playerTeams?: PlayerTeamsConfig | null;
  disabledHeadsets?: string[];
  bookingDurationMinutes: number;
  bookingStartTime?: string;
  bookingDate?: string;
  briefingMinutes?: number;
  closingBufferMinutes?: number;
  minPlayTimeMinutes?: number;
  hardMinPlayTimeMinutes?: number;
  allowMinPlayTimeDeviation?: boolean;
  planningPriority?: PlanningPriority;
  preferredMatchDurationMinutes?: number;
  breaks?: ScheduledBreakInput[];
  catalog?: TacticalArenaCatalog | null;
  preferredMapId?: string;
  preferredGameModeId?: string;
  maxProposals?: number;
}
