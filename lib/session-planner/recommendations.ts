import {
  changeSquadCount,
  createDefaultPlayerTeams,
  rebalancePlayerTeams,
  type PlayerTeamsConfig,
} from "../tactical-arena";
import { normalizeTacticalCatalog } from "./catalog";
import { buildSessionPlan } from "./scheduler";
import {
  SESSION_PLANNER_DEFAULTS,
  type ProposalGenerationOptions,
  type SessionPlanResult,
  type SessionProposalCard,
  type TournamentFormat,
} from "./types";

interface CandidateSpec {
  squadCount: number;
  format: TournamentFormat;
  matchDurationMinutes: number;
  targetRoundsPerSquad?: number;
  duelMatchCount?: number;
  groupCount?: number;
  includeThirdPlace?: boolean;
}

function getCandidateSquadCounts(playerCount: number, configuredSquadCount?: number): number[] {
  const counts = new Set<number>();
  if (
    configuredSquadCount &&
    configuredSquadCount >= SESSION_PLANNER_DEFAULTS.MIN_SQUADS &&
    configuredSquadCount <= SESSION_PLANNER_DEFAULTS.MAX_SQUADS
  ) {
    counts.add(configuredSquadCount);
  }

  if (playerCount <= 10) {
    counts.add(2);
    if (playerCount >= 6) counts.add(3);
  } else if (playerCount <= 15) {
    counts.add(3);
    counts.add(4);
  } else if (playerCount <= 24) {
    counts.add(Math.max(4, Math.ceil(playerCount / 5)));
    counts.add(Math.min(6, Math.max(4, Math.ceil(playerCount / 4))));
  } else {
    const minNeededFor5PerTeam = Math.min(
      SESSION_PLANNER_DEFAULTS.MAX_SQUADS,
      Math.max(2, Math.ceil(playerCount / SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH))
    );
    const for4PerTeam = Math.min(
      SESSION_PLANNER_DEFAULTS.MAX_SQUADS,
      Math.max(minNeededFor5PerTeam, Math.ceil(playerCount / 4))
    );
    counts.add(minNeededFor5PerTeam);
    counts.add(for4PerTeam);
  }

  return Array.from(counts).sort((a, b) => a - b);
}

function scorePlan(
  plan: SessionPlanResult,
  configuredSquadCount: number | undefined,
  desiredMinPlayMinutes: number,
  preferredMatchDurationMinutes?: number,
  planningPriority: import("./types").PlanningPriority = "balanced"
): number {
  let score = 1000;

  if (plan.hasErrors) {
    score -= 600;
  }

  const buffer = plan.metrics.remainingBufferMinutes;
  const closingBuffer = plan.timing.closingBufferMinutes;
  if (buffer < 0) {
    score -= 500 + Math.abs(buffer) * 15;
  } else if (buffer < closingBuffer) {
    score -= (closingBuffer - buffer) * 20;
  } else {
    const bufferCap = planningPriority === "social_simple" ? 60 : 25;
    const bufferMult = planningPriority === "social_simple" ? 1.8 : 1.2;
    score += Math.min(buffer, bufferCap) * bufferMult;
  }

  // Playtime & fairness weights tuned cleanly per PlanningPriority (zero player-count hardcoding)
  if (plan.metrics.minPlayMinutes >= desiredMinPlayMinutes) {
    score += 120;
  } else {
    score -= (desiredMinPlayMinutes - plan.metrics.minPlayMinutes) * 8;
  }
  const spread = plan.metrics.maxPlayMinutes - plan.metrics.minPlayMinutes;
  score -= spread * 6;

  const playtimeMult =
    planningPriority === "max_playtime"
      ? 5.5
      : planningPriority === "tournament_experience"
        ? 4.0
        : planningPriority === "social_simple"
          ? 1.5
          : 3.2;
  score += Math.min(plan.metrics.avgPlayMinutes, 60) * playtimeMult;
  if (planningPriority === "max_playtime") {
    score += Math.min(plan.metrics.minPlayMinutes, 60) * 3.5;
  }

  // Format richness bonus for tournament_experience (no player-count hardcoding)
  if (planningPriority === "tournament_experience") {
    if (
      plan.format === "round_robin" ||
      plan.format === "double_round_robin" ||
      plan.format === "group_stage_finals"
    ) {
      score += 120;
    } else if (plan.format === "knockout_placement") {
      score += 55;
    }
  }

  // Respect explicit requested match duration when comparing valid options
  if (
    preferredMatchDurationMinutes &&
    plan.timing.matchDurationMinutes === preferredMatchDurationMinutes
  ) {
    score += 35;
  }

  // Headset smoothness (weight varies by priority; hard limits already enforced above)
  const rotPenalty =
    planningPriority === "social_simple"
      ? 7
      : planningPriority === "max_playtime"
        ? 1.0
        : planningPriority === "tournament_experience"
          ? 1.5
          : 3.5;
  const xrcadePenalty =
    planningPriority === "social_simple"
      ? 1.8
      : planningPriority === "max_playtime"
        ? 0.2
        : planningPriority === "tournament_experience"
          ? 0.25
          : 0.8;
  const switchPenalty =
    planningPriority === "social_simple"
      ? 2.5
      : planningPriority === "max_playtime"
        ? 0.4
        : planningPriority === "tournament_experience"
          ? 0.5
          : 1.2;

  score -= plan.metrics.headsetMetrics.rotatingPlayerCount * rotPenalty;
  score -= plan.metrics.headsetMetrics.xrcadeManualAssignmentsCount * xrcadePenalty;
  score -= plan.metrics.headsetMetrics.totalHeadsetSwitchesCount * switchPenalty;

  // Penalize warnings gently (e.g. long consecutive streaks)
  const nonInfoWarnings = plan.issues.filter((i) => i.severity === "warning").length;
  score -= nonInfoWarnings * 18;

  // Respect existing squadCount lightly on close ties
  if (configuredSquadCount && plan.metrics.squadCount === configuredSquadCount) {
    score += 12;
  }

  return Math.round(score * 10) / 10;
}

function buildReasonSummary(plan: SessionPlanResult): string {
  const parts: string[] = [];
  parts.push(`${plan.metrics.squadCount} lag`);
  parts.push(`${plan.metrics.matchCount} kamper à ${plan.timing.matchDurationMinutes} min`);
  parts.push(`min. ${plan.metrics.minPlayMinutes} min spilletid`);
  parts.push(`${plan.metrics.remainingBufferMinutes} min buffer`);
  if (plan.metrics.headsetMetrics.rotatingPlayerCount === 0) {
    parts.push("alle har fast headset");
  } else {
    parts.push(`${plan.metrics.headsetMetrics.rotatingPlayerCount} rullerende`);
  }
  return parts.join(" · ");
}

function buildTeamsForCandidateSquadCount(
  playerCount: number,
  targetSquadCount: number,
  existingTeams?: PlayerTeamsConfig | null
): PlayerTeamsConfig {
  if (existingTeams && existingTeams.squadCount === targetSquadCount) {
    return existingTeams;
  }
  if (existingTeams) {
    return changeSquadCount(existingTeams, targetSquadCount, playerCount, { rebalance: true });
  }
  return rebalancePlayerTeams(playerCount, createDefaultPlayerTeams(playerCount, targetSquadCount));
}

export function generateSessionProposals(
  options: ProposalGenerationOptions
): SessionProposalCard[] {
  const playerCount = Math.max(0, Math.round(options.playerCount));
  if (playerCount < 2 || playerCount > SESSION_PLANNER_DEFAULTS.MAX_TOTAL_PLAYERS) {
    return [];
  }

  const catalog = normalizeTacticalCatalog(options.catalog);
  const rawNames =
    Array.isArray(options.playerNames) && options.playerNames.length > 0
      ? options.playerNames
      : Array.from({ length: playerCount }, (_, i) => `Spiller ${i + 1}`);

  const configuredSquadCount = options.playerTeams?.squadCount;
  const candidateSquadCounts = getCandidateSquadCounts(playerCount, configuredSquadCount);
  const desiredMinPlay =
    options.minPlayTimeMinutes ?? SESSION_PLANNER_DEFAULTS.MIN_PLAY_TIME_DEFAULT_MINUTES;
  const planningPriority = options.planningPriority ?? "balanced";

  const baseDuration =
    options.preferredMatchDurationMinutes ?? SESSION_PLANNER_DEFAULTS.MATCH_DURATION_MINUTES;
  const defaultDurations =
    options.bookingDurationMinutes <= 95
      ? [baseDuration, 8, 10]
      : candidateSquadCounts.some((c) => c >= 14)
        ? [baseDuration, 10, 8, 7]
        : [baseDuration, 10];
  const durationsToTry = Array.from(new Set(defaultDurations));

  const specs: CandidateSpec[] = [];

  for (const sc of candidateSquadCounts) {
    for (const dur of durationsToTry) {
      if (sc === 2) {
        specs.push({ squadCount: 2, format: "fixed_duel", matchDurationMinutes: dur, duelMatchCount: 5 });
        specs.push({ squadCount: 2, format: "fixed_duel", matchDurationMinutes: dur, duelMatchCount: 4 });
        specs.push({ squadCount: 2, format: "double_round_robin", matchDurationMinutes: dur });
      } else if (sc === 3) {
        specs.push({ squadCount: 3, format: "double_round_robin", matchDurationMinutes: dur });
        specs.push({ squadCount: 3, format: "round_robin", matchDurationMinutes: dur });
      } else if (sc === 4) {
        specs.push({
          squadCount: 4,
          format: "reduced_round_robin",
          matchDurationMinutes: dur,
          targetRoundsPerSquad: 2,
        });
        specs.push({ squadCount: 4, format: "round_robin", matchDurationMinutes: dur });
        specs.push({
          squadCount: 4,
          format: "group_stage_finals",
          matchDurationMinutes: dur,
          groupCount: 2,
          includeThirdPlace: true,
        });
        specs.push({
          squadCount: 4,
          format: "knockout_placement",
          matchDurationMinutes: dur,
          includeThirdPlace: true,
        });
      } else {
        // 5..20 squads
        if ((sc * 2) % 2 === 0 && sc <= 16) {
          specs.push({
            squadCount: sc,
            format: "reduced_round_robin",
            matchDurationMinutes: dur,
            targetRoundsPerSquad: 2,
          });
        }
        if (sc % 2 === 0 && sc >= 6) {
          specs.push({
            squadCount: sc,
            format: "reduced_round_robin",
            matchDurationMinutes: dur,
            targetRoundsPerSquad: 1,
          });
        }
        if (sc <= 6 && options.bookingDurationMinutes >= 120) {
          specs.push({ squadCount: sc, format: "round_robin", matchDurationMinutes: dur });
        }
        const groups = sc >= 12 ? Math.min(4, Math.floor(sc / 3)) : 2;
        specs.push({
          squadCount: sc,
          format: "group_stage",
          matchDurationMinutes: dur,
          groupCount: groups,
        });
        specs.push({
          squadCount: sc,
          format: "group_stage_finals",
          matchDurationMinutes: dur,
          groupCount: groups,
          includeThirdPlace: true,
        });
        specs.push({
          squadCount: sc,
          format: "knockout_placement",
          matchDurationMinutes: dur,
          includeThirdPlace: true,
        });
      }
    }
  }

  const seenKeys = new Set<string>();
  const evaluated: Array<{ plan: SessionPlanResult; score: number }> = [];

  for (const spec of specs) {
    const candidateTeams = buildTeamsForCandidateSquadCount(
      playerCount,
      spec.squadCount,
      options.playerTeams
    );

    const plan = buildSessionPlan({
      playerNames: rawNames,
      playerCount,
      playerTeams: candidateTeams,
      disabledHeadsets: options.disabledHeadsets,
      bookingDurationMinutes: options.bookingDurationMinutes,
      bookingStartTime: options.bookingStartTime,
      bookingDate: options.bookingDate,
      briefingMinutes: options.briefingMinutes,
      closingBufferMinutes: options.closingBufferMinutes,
      format: spec.format,
      matchDurationMinutes: spec.matchDurationMinutes,
      targetRoundsPerSquad: spec.targetRoundsPerSquad,
      duelMatchCount: spec.duelMatchCount,
      groupCount: spec.groupCount,
      includeThirdPlace: spec.includeThirdPlace,
      minPlayTimeMinutes: desiredMinPlay,
      hardMinPlayTimeMinutes: options.hardMinPlayTimeMinutes,
      allowMinPlayTimeDeviation: options.allowMinPlayTimeDeviation,
      planningPriority,
      breaks: options.breaks,
      catalog,
      preferredMapId: options.preferredMapId,
      preferredGameModeId: options.preferredGameModeId,
    });

    const key = `${plan.format}|${plan.metrics.squadCount}|${plan.metrics.matchCount}|${plan.timing.matchDurationMinutes}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const score = scorePlan(
      plan,
      configuredSquadCount,
      desiredMinPlay,
      options.preferredMatchDurationMinutes,
      planningPriority
    );
    evaluated.push({ plan, score });
  }

  // Sort valid (no errors) before invalid, then score descending
  evaluated.sort((a, b) => {
    if (a.plan.hasErrors !== b.plan.hasErrors) {
      return a.plan.hasErrors ? 1 : -1;
    }
    return b.score - a.score;
  });

  // Diversity selection:
  // 1) Keep best candidate #1 overall.
  // 2) Fill remaining slots with genuinely distinct formats first, then distinct (format, squadCount),
  //    then remaining highest-scored valid candidates.
  const limit = Math.max(1, options.maxProposals ?? 4);
  const selected: Array<{ plan: SessionPlanResult; score: number }> = [];
  const selectedKeys = new Set<string>();
  const usedFormats = new Set<TournamentFormat>();
  const usedFormatSquadPairs = new Set<string>();

  const candidateKey = (c: { plan: SessionPlanResult }) =>
    `${c.plan.format}|${c.plan.metrics.squadCount}|${c.plan.metrics.matchCount}|${c.plan.timing.matchDurationMinutes}`;

  const pushCandidate = (c: { plan: SessionPlanResult; score: number }) => {
    selected.push(c);
    selectedKeys.add(candidateKey(c));
    usedFormats.add(c.plan.format);
    usedFormatSquadPairs.add(`${c.plan.format}|${c.plan.metrics.squadCount}`);
  };

  if (evaluated.length > 0) {
    pushCandidate(evaluated[0]);
  }

  // Pass A: distinct valid formats not yet chosen
  for (const item of evaluated) {
    if (selected.length >= limit) break;
    if (item.plan.hasErrors) continue;
    if (selectedKeys.has(candidateKey(item))) continue;
    if (!usedFormats.has(item.plan.format)) {
      pushCandidate(item);
    }
  }

  // Pass B: distinct valid (format, squadCount) pairs
  for (const item of evaluated) {
    if (selected.length >= limit) break;
    if (item.plan.hasErrors) continue;
    if (selectedKeys.has(candidateKey(item))) continue;
    const pairKey = `${item.plan.format}|${item.plan.metrics.squadCount}`;
    if (!usedFormatSquadPairs.has(pairKey)) {
      pushCandidate(item);
    }
  }

  // Pass C: remaining candidates (any valid first, then invalid fallback if < limit)
  for (const item of evaluated) {
    if (selected.length >= limit) break;
    if (selectedKeys.has(candidateKey(item))) continue;
    pushCandidate(item);
  }

  const top = selected.slice(0, limit);

  return top.map(({ plan, score }, idx) => ({
    id: `prop_${plan.format}_${plan.metrics.squadCount}sq_${plan.timing.matchDurationMinutes}m`,
    format: plan.format,
    formatLabel: plan.formatLabel,
    squadCount: plan.metrics.squadCount,
    squadSizes: plan.metrics.squadSizes,
    matchCount: plan.metrics.matchCount,
    matchDurationMinutes: plan.timing.matchDurationMinutes,
    guaranteedMinPlayMinutes: plan.metrics.minPlayMinutes,
    avgPlayMinutes: plan.metrics.avgPlayMinutes,
    estimatedEndOffsetMinutes: plan.metrics.estimatedEndOffsetMinutes,
    estimatedEndTime: plan.metrics.estimatedEndTime,
    safetyBufferMinutes: plan.metrics.remainingBufferMinutes,
    fixedHeadsetPlayerCount: plan.metrics.headsetMetrics.fixedHeadsetPlayerCount,
    rotatingPlayerCount: plan.metrics.headsetMetrics.rotatingPlayerCount,
    xrcadeManualAssignmentsCount: plan.metrics.headsetMetrics.xrcadeManualAssignmentsCount,
    warnings: plan.warnings,
    isRecommended: idx === 0 && !plan.hasErrors,
    score,
    reasonSummary: buildReasonSummary(plan),
    plan,
  }));
}
