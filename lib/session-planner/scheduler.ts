import {
  ALL_HEADSETS,
  createDefaultPlayerTeams,
  normalizeDisabledHeadsets,
  normalizePlayerTeams,
  resolvePlayerHeadsetOverride,
  type HeadsetId,
} from "../tactical-arena";
import { normalizeTacticalCatalog, validateMatchesAgainstCatalog } from "./catalog";
import { buildSourceSnapshot, computeSourceFingerprint } from "./fingerprint";
import { generateTournamentMatches } from "./formats";
import {
  assignSingleMatchHeadsets,
  optimizeHeadsets,
  resolveMatchCandidateSquads,
  type MatchRosterInfo,
} from "./headset-optimizer";
import {
  FORMAT_LABELS,
  SESSION_PLANNER_DEFAULTS,
  type MatchScheduleDraft,
  type MatchScheduleEntry,
  type PlannerPlayer,
  type PlannerSquad,
  type PlayerPlayTimeSummary,
  type PlayoffMatchResolution,
  type ScheduledBreakEntry,
  type ScheduledBreakInput,
  type SessionPlanInput,
  type SessionPlanResult,
  type TimingConfig,
  type ValidationIssue,
} from "./types";

function formatOffsetToClock(startTime: string | undefined, offsetMinutes: number): string | undefined {
  if (!startTime) return undefined;
  const match = /^(\d{1,2}):(\d{2})$/.exec(startTime.trim());
  if (!match) return undefined;
  const startH = Number(match[1]);
  const startM = Number(match[2]);
  if (!Number.isFinite(startH) || !Number.isFinite(startM)) return undefined;
  const total = startH * 60 + startM + Math.round(offsetMinutes);
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hh = Math.floor(wrapped / 60)
    .toString()
    .padStart(2, "0");
  const mm = (wrapped % 60).toString().padStart(2, "0");
  return `${hh}:${mm}`;
}

function chooseBalancedActiveCounts(
  homeSquadSize: number,
  awaySquadSize: number,
  maxActiveHeadsets: number,
  matchOrder: number
): { homeCap: number; awayCap: number } {
  const maxPerTeam = SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH;
  const maxConcurrent = Math.min(
    maxActiveHeadsets,
    SESSION_PLANNER_DEFAULTS.MAX_CONCURRENT_PLAYERS
  );

  let homeCap = Math.min(homeSquadSize, maxPerTeam);
  let awayCap = Math.min(awaySquadSize, maxPerTeam);

  while (homeCap + awayCap > maxConcurrent) {
    if (homeCap > awayCap) {
      homeCap -= 1;
    } else if (awayCap > homeCap) {
      awayCap -= 1;
    } else {
      if (matchOrder % 2 === 1) {
        homeCap -= 1;
      } else {
        awayCap -= 1;
      }
    }
  }

  return {
    homeCap: Math.max(0, homeCap),
    awayCap: Math.max(0, awayCap),
  };
}

function selectFairSquadPlayers(
  squadPlayerIds: string[],
  cap: number,
  playedCounts: Map<string, number>,
  playerIndexById: Map<string, number>
): { activeIds: string[]; benchedIds: string[] } {
  if (squadPlayerIds.length <= cap) {
    return {
      activeIds: [...squadPlayerIds],
      benchedIds: [],
    };
  }

  const sorted = [...squadPlayerIds].sort((a, b) => {
    const cA = playedCounts.get(a) || 0;
    const cB = playedCounts.get(b) || 0;
    if (cA !== cB) return cA - cB;
    return (playerIndexById.get(a) || 0) - (playerIndexById.get(b) || 0);
  });

  const chosenSet = new Set(sorted.slice(0, cap));
  // Preserve original roster ordering in output arrays for readability
  const activeIds = squadPlayerIds.filter((id) => chosenSet.has(id));
  const benchedIds = squadPlayerIds.filter((id) => !chosenSet.has(id));
  return { activeIds, benchedIds };
}

export function buildSessionPlan(input: SessionPlanInput): SessionPlanResult {
  const catalog = normalizeTacticalCatalog(input.catalog);
  const disabledHeadsets = normalizeDisabledHeadsets(input.disabledHeadsets);
  const disabledSet = new Set(disabledHeadsets);
  const activeHeadsets = ALL_HEADSETS.filter((h) => !disabledSet.has(h));

  const sourceSnapshot = buildSourceSnapshot({
    playerNames: input.playerNames,
    playerTeams: input.playerTeams,
    playerCount: input.playerCount,
    disabledHeadsets,
    bookingDate: input.bookingDate,
    bookingStartTime: input.bookingStartTime,
    bookingDurationMinutes: input.bookingDurationMinutes,
  });
  const sourceFingerprint = computeSourceFingerprint(sourceSnapshot);

  const issues: ValidationIssue[] = [];
  if (sourceSnapshot.playerCount === 0) {
    issues.push({
      severity: "error",
      code: "NO_PLAYERS",
      message: "Bookingen må ha minst én deltaker for å planlegge en sesjon.",
    });
  }
  if (sourceSnapshot.playerCount > SESSION_PLANNER_DEFAULTS.MAX_TOTAL_PLAYERS) {
    issues.push({
      severity: "error",
      code: "MAX_PLAYERS_EXCEEDED",
      message: `Session Planner støtter maksimalt ${SESSION_PLANNER_DEFAULTS.MAX_TOTAL_PLAYERS} deltakere (mottok ${sourceSnapshot.playerCount}).`,
    });
  }
  if (
    sourceSnapshot.squadCount < SESSION_PLANNER_DEFAULTS.MIN_SQUADS ||
    sourceSnapshot.squadCount > SESSION_PLANNER_DEFAULTS.MAX_SQUADS
  ) {
    issues.push({
      severity: "error",
      code: "SQUAD_COUNT_OUT_OF_RANGE",
      message: `Antall lag må være mellom ${SESSION_PLANNER_DEFAULTS.MIN_SQUADS} og ${SESSION_PLANNER_DEFAULTS.MAX_SQUADS}.`,
    });
  }

  const normalizedTeams =
    normalizePlayerTeams(input.playerTeams, sourceSnapshot.playerCount) ||
    createDefaultPlayerTeams(sourceSnapshot.playerCount, sourceSnapshot.squadCount);

  const players: PlannerPlayer[] = sourceSnapshot.playerIds.map((pid, idx) => {
    const sqIdx = normalizedTeams.assignments[idx] ?? 0;
    const sqName = normalizedTeams.squadNames[sqIdx] || `Lag ${sqIdx + 1}`;
    const manualOverride = resolvePlayerHeadsetOverride(
      normalizedTeams.headsetOverrides,
      idx,
      sourceSnapshot.hasLegacyMissingPlayerIds ? undefined : pid
    );
    return {
      playerId: pid,
      playerIndex: idx,
      displayName: sourceSnapshot.playerNames[idx],
      squadIndex: sqIdx,
      squadName: sqName,
      ...(manualOverride ? { manualOverride } : {}),
    };
  });

  const playerIndexById = new Map(players.map((p) => [p.playerId, p.playerIndex]));

  const squads: PlannerSquad[] = Array.from({ length: sourceSnapshot.squadCount }, (_, sqIdx) => ({
    squadIndex: sqIdx,
    name: sourceSnapshot.squadNames[sqIdx] || `Lag ${sqIdx + 1}`,
    playerIds: players.filter((p) => p.squadIndex === sqIdx).map((p) => p.playerId),
  }));

  const bookingDurationMinutes = Math.max(30, Math.round(input.bookingDurationMinutes));
  const defaultBriefing =
    bookingDurationMinutes <= 95
      ? SESSION_PLANNER_DEFAULTS.BRIEFING_90_MINUTES
      : SESSION_PLANNER_DEFAULTS.BRIEFING_LONG_MINUTES;

  const timing: TimingConfig = {
    bookingDurationMinutes,
    bookingStartTime: input.bookingStartTime,
    bookingDate: input.bookingDate,
    matchDurationMinutes:
      input.matchDurationMinutes ?? SESSION_PLANNER_DEFAULTS.MATCH_DURATION_MINUTES,
    briefingMinutes: input.briefingMinutes ?? defaultBriefing,
    closingBufferMinutes:
      input.closingBufferMinutes ?? SESSION_PLANNER_DEFAULTS.CLOSING_BUFFER_MINUTES,
    sameHeadsetTransitionMinutes:
      input.sameHeadsetTransitionMinutes ??
      SESSION_PLANNER_DEFAULTS.TRANSITION_SAME_HEADSETS_MINUTES,
    swapHeadsetTransitionMinutes:
      input.swapHeadsetTransitionMinutes ??
      SESSION_PLANNER_DEFAULTS.TRANSITION_SWAP_HEADSETS_MINUTES,
  };

  let draftMatches: MatchScheduleDraft[];
  let squadGroups: Record<number, string> = {};

  if (Array.isArray(input.customMatches)) {
    draftMatches = input.customMatches.map((m, idx) => ({
      ...m,
      order: idx + 1,
      durationMinutes: Math.max(1, Math.round(m.durationMinutes || timing.matchDurationMinutes)),
    }));
    // Recover squadGroups if groupId exists on customMatches
    for (const m of draftMatches) {
      if (m.groupId) {
        if (typeof m.home.squadIndex === "number") squadGroups[m.home.squadIndex] = m.groupId;
        if (typeof m.away.squadIndex === "number") squadGroups[m.away.squadIndex] = m.groupId;
      }
    }
  } else {
    const generated = generateTournamentMatches({
      format: input.format,
      squads,
      matchDurationMinutes: timing.matchDurationMinutes,
      catalog,
      preferredMapId: input.preferredMapId,
      secondSeriesMapId: input.secondSeriesMapId,
      preferredGameModeId: input.preferredGameModeId,
      targetRoundsPerSquad: input.targetRoundsPerSquad,
      duelMatchCount: input.duelMatchCount,
      groupCount: input.groupCount,
      includeThirdPlace: input.includeThirdPlace,
      allowOptionalBonuses: input.allowOptionalBonuses,
    });
    draftMatches = generated.matches;
    squadGroups = generated.squadGroups;
    issues.push(...generated.issues);
  }

  // Propagate groupId onto PlannerSquads
  for (const sq of squads) {
    if (squadGroups[sq.squadIndex]) {
      sq.groupId = squadGroups[sq.squadIndex];
    }
  }

  // Validate match dependencies (if gamemaster manually reordered playoff matches)
  const orderByMatchId = new Map(draftMatches.map((m) => [m.id, m.order]));
  for (const m of draftMatches) {
    for (const depId of m.dependsOnMatchIds || []) {
      const depOrder = orderByMatchId.get(depId);
      if (depOrder === undefined) {
        issues.push({
          severity: "error",
          code: "MISSING_DEPENDENCY_MATCH",
          matchId: m.id,
          message: `Kamp ${m.order} («${m.title}») avhenger av en kamp (${depId}) som er fjernet.`,
        });
      } else if (depOrder >= m.order) {
        issues.push({
          severity: "error",
          code: "INVALID_MATCH_DEPENDENCY_ORDER",
          matchId: m.id,
          message: `Kamp ${m.order} («${m.title}») kan ikke spilles før avhengig kamp ${depOrder}.`,
        });
      }
    }
  }

  // Resolve dynamic candidates and per-match active/benched players
  const candidateMap = resolveMatchCandidateSquads(draftMatches, squads, squadGroups);
  const matchRosters: Record<string, MatchRosterInfo> = {};
  const guaranteedPlayedCounts = new Map<string, number>();
  const rotationPlayedCounts = new Map<string, number>();
  const benchedMatchIdsByPlayer = new Map<string, string[]>();
  for (const p of players) {
    guaranteedPlayedCounts.set(p.playerId, 0);
    rotationPlayedCounts.set(p.playerId, 0);
    benchedMatchIdsByPlayer.set(p.playerId, []);
  }

  for (const m of draftMatches) {
    const candidateInfo = candidateMap.get(m.id) || {
      candidateHomeSquadIndices: [],
      candidateAwaySquadIndices: [],
      isDynamicPlayoff: false,
    };

    if (candidateInfo.isDynamicPlayoff) {
      matchRosters[m.id] = {
        matchId: m.id,
        isDynamicPlayoff: true,
        candidateHomeSquadIndices: candidateInfo.candidateHomeSquadIndices,
        candidateAwaySquadIndices: candidateInfo.candidateAwaySquadIndices,
        homeActivePlayerIds: [],
        awayActivePlayerIds: [],
        homeBenchedPlayerIds: [],
        awayBenchedPlayerIds: [],
      };
      continue;
    }

    const homeSqIdx = m.home.squadIndex ?? 0;
    const awaySqIdx = m.away.squadIndex ?? 1;
    const homeSq = squads[homeSqIdx];
    const awaySq = squads[awaySqIdx];
    const homeRosterAll = homeSq?.playerIds || [];
    const awayRosterAll = awaySq?.playerIds || [];

    const maxConcurrentAllowed = Math.min(
      activeHeadsets.length,
      SESSION_PLANNER_DEFAULTS.MAX_CONCURRENT_PLAYERS
    );

    let homeActive: string[];
    let homeBenched: string[];
    let awayActive: string[];
    let awayBenched: string[];

    const homeRosterSet = new Set(homeRosterAll);
    const awayRosterSet = new Set(awayRosterAll);
    const validCustomHome =
      Array.isArray(m.homeActivePlayerIds) &&
      m.homeActivePlayerIds.length > 0 &&
      m.homeActivePlayerIds.every((id) => homeRosterSet.has(id));
    const validCustomAway =
      Array.isArray(m.awayActivePlayerIds) &&
      m.awayActivePlayerIds.length > 0 &&
      m.awayActivePlayerIds.every((id) => awayRosterSet.has(id));

    if (validCustomHome && validCustomAway) {
      homeActive = [...m.homeActivePlayerIds!];
      awayActive = [...m.awayActivePlayerIds!];
      const hSet = new Set(homeActive);
      const aSet = new Set(awayActive);
      homeBenched = homeRosterAll.filter((id) => !hSet.has(id));
      awayBenched = awayRosterAll.filter((id) => !aSet.has(id));

      if (homeActive.length > SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH) {
        issues.push({
          severity: "error",
          code: "MAX_TEAM_SIZE_EXCEEDED",
          matchId: m.id,
          message: `Kamp ${m.order}: Hjemmelag har ${homeActive.length} aktive spillere (maks ${SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH}).`,
        });
      }
      if (awayActive.length > SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH) {
        issues.push({
          severity: "error",
          code: "MAX_TEAM_SIZE_EXCEEDED",
          matchId: m.id,
          message: `Kamp ${m.order}: Bortelag har ${awayActive.length} aktive spillere (maks ${SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH}).`,
        });
      }
      if (homeActive.length + awayActive.length > maxConcurrentAllowed) {
        issues.push({
          severity: "error",
          code: "MAX_CONCURRENT_PLAYERS_EXCEEDED",
          matchId: m.id,
          message: `Kamp ${m.order}: Totalt ${homeActive.length + awayActive.length} aktive spillere overstiger kapasitet (${maxConcurrentAllowed}).`,
        });
      }
    } else {
      const { homeCap, awayCap } = chooseBalancedActiveCounts(
        homeRosterAll.length,
        awayRosterAll.length,
        activeHeadsets.length,
        m.order
      );
      const hSel = selectFairSquadPlayers(
        homeRosterAll,
        homeCap,
        rotationPlayedCounts,
        playerIndexById
      );
      const aSel = selectFairSquadPlayers(
        awayRosterAll,
        awayCap,
        rotationPlayedCounts,
        playerIndexById
      );
      homeActive = hSel.activeIds;
      homeBenched = hSel.benchedIds;
      awayActive = aSel.activeIds;
      awayBenched = aSel.benchedIds;
    }

    for (const pid of [...homeActive, ...awayActive]) {
      rotationPlayedCounts.set(pid, (rotationPlayedCounts.get(pid) || 0) + 1);
      if (m.isMandatory) {
        guaranteedPlayedCounts.set(pid, (guaranteedPlayedCounts.get(pid) || 0) + 1);
      }
    }
    for (const pid of [...homeBenched, ...awayBenched]) {
      benchedMatchIdsByPlayer.get(pid)?.push(m.id);
    }

    matchRosters[m.id] = {
      matchId: m.id,
      isDynamicPlayoff: false,
      candidateHomeSquadIndices: [homeSqIdx],
      candidateAwaySquadIndices: [awaySqIdx],
      homeActivePlayerIds: homeActive,
      awayActivePlayerIds: awayActive,
      homeBenchedPlayerIds: homeBenched,
      awayBenchedPlayerIds: awayBenched,
    };
  }

  // Build active counts per concrete match so requiresEqualTeamSizes validates actual active players
  const activeCountsByMatchId: Record<string, { homeActive: number; awayActive: number }> = {};
  for (const [mId, roster] of Object.entries(matchRosters)) {
    if (!roster.isDynamicPlayoff) {
      activeCountsByMatchId[mId] = {
        homeActive: roster.homeActivePlayerIds.length,
        awayActive: roster.awayActivePlayerIds.length,
      };
    }
  }

  // Validate catalog compatibility, deactivated map/mode warnings, and equal-team-size modes
  issues.push(
    ...validateMatchesAgainstCatalog(draftMatches, catalog, {
      isPastOrHistoricalPlan: input.isPastOrHistoricalPlan,
      activeCountsByMatchId,
    })
  );

  // Run deterministic headset optimization
  const headsetResult = optimizeHeadsets({
    players,
    squads,
    matches: draftMatches,
    matchRosters,
    disabledHeadsets,
  });
  issues.push(...headsetResult.issues);

  // Schedule timeline with breaks and physical handover-aware transition durations
  const breaksInput: ScheduledBreakInput[] = Array.isArray(input.breaks) ? input.breaks : [];
  const scheduledBreaks: ScheduledBreakEntry[] = [];
  let cursorMinutes = 0;
  let totalGameplayMinutes = 0;
  let totalBreakMinutes = 0;

  // 1) Arrival breaks (afterMatchOrder === 0) occur at start (0 min) BEFORE briefing
  const arrivalBreaks = breaksInput.filter((b) => (b.afterMatchOrder ?? -1) === 0);
  for (const brk of arrivalBreaks) {
    const dur = Math.max(0, Math.round(brk.durationMinutes));
    const startOff = cursorMinutes;
    const endOff = startOff + dur;
    scheduledBreaks.push({
      ...brk,
      durationMinutes: dur,
      beforeMatchOrder: draftMatches.length > 0 ? draftMatches[0].order : undefined,
      startOffsetMinutes: startOff,
      endOffsetMinutes: endOff,
      startTimeLabel: formatOffsetToClock(timing.bookingStartTime, startOff),
      endTimeLabel: formatOffsetToClock(timing.bookingStartTime, endOff),
    });
    cursorMinutes = endOff;
    totalBreakMinutes += dur;
  }

  // Briefing runs after arrival breaks, right before Match 1
  cursorMinutes += timing.briefingMinutes;
  let totalTransitionMinutes = timing.briefingMinutes;

  const matchesOut: MatchScheduleEntry[] = [];
  let prevMatchHeadsetToPlayer: Record<HeadsetId, string> = {} as Record<HeadsetId, string>;
  let prevMatchPlayerToHeadset: Record<string, HeadsetId> = {};
  let prevWasDynamic = false;

  draftMatches.forEach((draft, idx) => {
    const roster = matchRosters[draft.id];
    const opt = headsetResult.perMatch[draft.id];

    // Insert mid-tournament breaks scheduled after a completed match (> 0)
    let hadPrepBreak = false;
    const prevOrder = idx > 0 ? draftMatches[idx - 1].order : -1;
    const breaksHere =
      prevOrder > 0
        ? breaksInput.filter((b) => (b.afterMatchOrder ?? -1) === prevOrder)
        : [];

    for (const brk of breaksHere) {
      const dur = Math.max(0, Math.round(brk.durationMinutes));
      const startOff = cursorMinutes;
      const endOff = startOff + dur;
      scheduledBreaks.push({
        ...brk,
        durationMinutes: dur,
        beforeMatchOrder: draft.order,
        startOffsetMinutes: startOff,
        endOffsetMinutes: endOff,
        startTimeLabel: formatOffsetToClock(timing.bookingStartTime, startOff),
        endTimeLabel: formatOffsetToClock(timing.bookingStartTime, endOff),
      });
      cursorMinutes = endOff;
      totalBreakMinutes += dur;
      if (brk.allowsHeadsetPrep) hadPrepBreak = true;
    }

    // Invert opt.headsetAssignments (playerId -> HeadsetId) to (HeadsetId -> playerId)
    const currHeadsetToPlayer: Record<string, string> = {};
    for (const [pid, hs] of Object.entries(opt?.headsetAssignments || {})) {
      currHeadsetToPlayer[hs] = pid;
    }

    let transitionBefore = 0;
    let transitionReason: MatchScheduleEntry["transitionReason"] = "briefing";
    let handoverCount = 0;

    if (idx === 0) {
      // Briefing already placed before match 1; no extra swap needed before first match
      transitionBefore = timing.briefingMinutes;
      transitionReason = "briefing";
    } else {
      if (opt?.isDynamicPlayoff || prevWasDynamic) {
        handoverCount = activeHeadsets.length;
      } else {
        for (const [hs, currPid] of Object.entries(currHeadsetToPlayer)) {
          const prevOwnerOfHeadset = prevMatchHeadsetToPlayer[hs as HeadsetId];
          const prevHeadsetOfPlayer = prevMatchPlayerToHeadset[currPid];
          // Physical handover only happens when a headset worn in previous match passes to a
          // different player, OR a player switches from one physical headset to another.
          if (
            (prevOwnerOfHeadset !== undefined && prevOwnerOfHeadset !== currPid) ||
            (prevHeadsetOfPlayer !== undefined && prevHeadsetOfPlayer !== hs)
          ) {
            handoverCount += 1;
          }
        }
      }

      if (handoverCount === 0) {
        transitionBefore = timing.sameHeadsetTransitionMinutes;
        transitionReason = "same_headsets";
      } else if (hadPrepBreak) {
        // Food/social pause does not cover full headset prep unless explicitly marked allowsHeadsetPrep
        transitionBefore = timing.sameHeadsetTransitionMinutes;
        transitionReason = "partial_swap";
      } else {
        transitionBefore = timing.swapHeadsetTransitionMinutes;
        transitionReason = "full_swap";
      }

      cursorMinutes += transitionBefore;
      totalTransitionMinutes += transitionBefore;
    }

    const startOffset = cursorMinutes;
    const endOffset = startOffset + draft.durationMinutes;
    cursorMinutes = endOffset;
    totalGameplayMinutes += draft.durationMinutes;

    matchesOut.push({
      ...draft,
      startOffsetMinutes: startOffset,
      endOffsetMinutes: endOffset,
      startTimeLabel: formatOffsetToClock(timing.bookingStartTime, startOffset),
      endTimeLabel: formatOffsetToClock(timing.bookingStartTime, endOffset),
      transitionBeforeMinutes: transitionBefore,
      transitionReason,
      handoverHeadsetCount: handoverCount,
      homeActivePlayerIds: roster.homeActivePlayerIds,
      awayActivePlayerIds: roster.awayActivePlayerIds,
      homeBenchedPlayerIds: roster.homeBenchedPlayerIds,
      awayBenchedPlayerIds: roster.awayBenchedPlayerIds,
      headsetAssignments: opt?.headsetAssignments || {},
      isDynamicPlayoff: opt?.isDynamicPlayoff ?? false,
      candidateHomeSquadIndices: roster.candidateHomeSquadIndices,
      candidateAwaySquadIndices: roster.candidateAwaySquadIndices,
      requiresLiveHeadsetReassignment: opt?.requiresLiveHeadsetReassignment ?? false,
    });

    prevMatchHeadsetToPlayer = currHeadsetToPlayer as Record<HeadsetId, string>;
    prevMatchPlayerToHeadset = { ...(opt?.headsetAssignments || {}) };
    prevWasDynamic = Boolean(opt?.isDynamicPlayoff);
  });

  // Trailing breaks scheduled after the final match
  const lastOrder = draftMatches.length > 0 ? draftMatches[draftMatches.length - 1].order : 0;
  for (const brk of breaksInput.filter((b) => (b.afterMatchOrder ?? -1) >= lastOrder && lastOrder > 0)) {
    const dur = Math.max(0, Math.round(brk.durationMinutes));
    const startOff = cursorMinutes;
    const endOff = startOff + dur;
    scheduledBreaks.push({
      ...brk,
      durationMinutes: dur,
      startOffsetMinutes: startOff,
      endOffsetMinutes: endOff,
      startTimeLabel: formatOffsetToClock(timing.bookingStartTime, startOff),
      endTimeLabel: formatOffsetToClock(timing.bookingStartTime, endOff),
    });
    cursorMinutes = endOff;
    totalBreakMinutes += dur;
  }

  const usedTotalMinutes = cursorMinutes + timing.closingBufferMinutes;
  const remainingBufferMinutes = timing.bookingDurationMinutes - cursorMinutes;

  if (remainingBufferMinutes < 0) {
    issues.push({
      severity: "error",
      code: "BOOKING_TIME_EXCEEDED",
      message: `Planen slutter etter ${cursorMinutes} min (booking er ${timing.bookingDurationMinutes} min, mangler ${Math.abs(remainingBufferMinutes)} min før ${timing.closingBufferMinutes} min avslutningsbuffer).`,
    });
  } else if (remainingBufferMinutes < timing.closingBufferMinutes) {
    issues.push({
      severity: "warning",
      code: "LOW_CLOSING_BUFFER",
      message: `Sikkerhetsbuffer ved avslutning er kun ${remainingBufferMinutes} min (anbefalt minimum ${timing.closingBufferMinutes} min).`,
    });
  }

  // Check consecutive continuous play per squad without break
  const continuousStreakBySquad = new Map<number, number>();
  let previousBlockHadBreak = false;
  for (let i = 0; i < matchesOut.length; i++) {
    const m = matchesOut[i];
    if (m.isDynamicPlayoff) continue;
    const hSq = m.home.squadIndex;
    const aSq = m.away.squadIndex;
    const hadBreakBefore = scheduledBreaks.some((b) => b.beforeMatchOrder === m.order);
    if (hadBreakBefore || previousBlockHadBreak) {
      continuousStreakBySquad.clear();
    }
    previousBlockHadBreak = false;

    for (const sq of squads) {
      if (sq.squadIndex === hSq || sq.squadIndex === aSq) {
        const nextStreak = (continuousStreakBySquad.get(sq.squadIndex) || 0) + m.durationMinutes;
        continuousStreakBySquad.set(sq.squadIndex, nextStreak);
        if (nextStreak > SESSION_PLANNER_DEFAULTS.RECOMMENDED_MAX_CONTINUOUS_PLAY_MINUTES) {
          issues.push({
            severity: "warning",
            code: "LONG_CONTINUOUS_PLAY_STREAK",
            matchId: m.id,
            squadIndex: sq.squadIndex,
            message: `${sq.name} spiller ${nextStreak} min sammenhengende ved kamp ${m.order} uten pause.`,
          });
        }
      } else {
        continuousStreakBySquad.set(sq.squadIndex, 0);
      }
    }
  }

  // Compute guaranteed vs potential individual play time per player.
  // - Guaranteed: static mandatory matches the player is active in, PLUS mandatory
  //   knockout/placement tiers where both winner and loser advance to a mandatory follow-up match.
  // - Potential: optional matches (!isMandatory) and conditional playoff branches,
  //   deduplicating mutually exclusive placement/knockout branches.
  const guaranteedMinutesByPlayer = new Map<string, number>();
  const potentialBranchByPlayer = new Map<string, Map<string, { count: number; maxDur: number }>>();
  for (const p of players) {
    guaranteedMinutesByPlayer.set(p.playerId, 0);
    potentialBranchByPlayer.set(p.playerId, new Map());
  }

  // Detect source matches whose winner AND loser both feed into mandatory dynamic matches
  const mandatoryDynamicOutcomesBySource = new Map<
    string,
    { winMatch?: MatchScheduleEntry; loseMatch?: MatchScheduleEntry }
  >();
  for (const m of matchesOut) {
    if (!m.isDynamicPlayoff || !m.isMandatory) continue;
    for (const ref of [m.home, m.away]) {
      if ((ref.kind === "winner" || ref.kind === "loser") && ref.sourceMatchId) {
        const entry = mandatoryDynamicOutcomesBySource.get(ref.sourceMatchId) || {};
        if (ref.kind === "winner") entry.winMatch = m;
        if (ref.kind === "loser") entry.loseMatch = m;
        mandatoryDynamicOutcomesBySource.set(ref.sourceMatchId, entry);
      }
    }
  }

  const guaranteedDynamicCoveredMatchIds = new Set<string>();
  const guaranteedDynamicBySquad = new Map<number, { count: number; minDur: number; maxDur: number }>();

  for (const [sourceId, outcomes] of mandatoryDynamicOutcomesBySource.entries()) {
    if (!outcomes.winMatch || !outcomes.loseMatch) continue;
    const srcMatch = matchesOut.find((x) => x.id === sourceId);
    if (!srcMatch) continue;
    const minDur = Math.min(outcomes.winMatch.durationMinutes, outcomes.loseMatch.durationMinutes);
    const maxDur = Math.max(outcomes.winMatch.durationMinutes, outcomes.loseMatch.durationMinutes);

    const maxConcurrentAllowed = Math.min(
      activeHeadsets.length,
      SESSION_PLANNER_DEFAULTS.MAX_CONCURRENT_PLAYERS
    );
    const candidates = Array.from(
      new Set([...srcMatch.candidateHomeSquadIndices, ...srcMatch.candidateAwaySquadIndices])
    );

    // Confirm no candidate squad will sit players out in those follow-up matches
    const maxPairSum = Math.max(
      ...candidates.map((sqIdx) => (squads[sqIdx]?.playerIds.length ?? 0) * 2),
      0
    );
    const allPlayEveryMatch =
      candidates.every(
        (sqIdx) =>
          (squads[sqIdx]?.playerIds.length ?? 0) <=
          SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH
      ) && maxPairSum <= maxConcurrentAllowed;

    if (allPlayEveryMatch) {
      guaranteedDynamicCoveredMatchIds.add(outcomes.winMatch.id);
      guaranteedDynamicCoveredMatchIds.add(outcomes.loseMatch.id);
      for (const sqIdx of candidates) {
        const prev = guaranteedDynamicBySquad.get(sqIdx) || { count: 0, minDur: 0, maxDur: 0 };
        guaranteedDynamicBySquad.set(sqIdx, {
          count: prev.count + 1,
          minDur: prev.minDur + minDur,
          maxDur: prev.maxDur + maxDur,
        });
      }
    }
  }

  for (const p of players) {
    const dynGuar = guaranteedDynamicBySquad.get(p.squadIndex);
    if (dynGuar) {
      guaranteedPlayedCounts.set(p.playerId, (guaranteedPlayedCounts.get(p.playerId) || 0) + dynGuar.count);
      guaranteedMinutesByPlayer.set(
        p.playerId,
        (guaranteedMinutesByPlayer.get(p.playerId) || 0) + dynGuar.minDur
      );
      if (dynGuar.maxDur > dynGuar.minDur) {
        potentialBranchByPlayer
          .get(p.playerId)!
          .set("mandatory_placement_diff", { count: 0, maxDur: dynGuar.maxDur - dynGuar.minDur });
      }
    }
  }

  for (const m of matchesOut) {
    if (!m.isDynamicPlayoff && m.isMandatory) {
      for (const pid of [...(m.homeActivePlayerIds || []), ...(m.awayActivePlayerIds || [])]) {
        guaranteedMinutesByPlayer.set(
          pid,
          (guaranteedMinutesByPlayer.get(pid) || 0) + m.durationMinutes
        );
      }
      continue;
    }

    if (!m.isDynamicPlayoff && !m.isMandatory) {
      for (const pid of [...(m.homeActivePlayerIds || []), ...(m.awayActivePlayerIds || [])]) {
        const branches = potentialBranchByPlayer.get(pid);
        if (branches) {
          branches.set(`opt_${m.id}`, { count: 1, maxDur: m.durationMinutes });
        }
      }
      continue;
    }

    if (guaranteedDynamicCoveredMatchIds.has(m.id)) {
      continue;
    }

    // Dynamic playoff match: assign mutually exclusive branch key so Bronze vs Final
    // (or Winner vs Loser sibling branches) never double-count for the same squad.
    const branchKey =
      m.stage === "third_place" || m.stage === "final"
        ? "finals_tier"
        : m.stage === "semifinal"
          ? "semifinals_tier"
          : `dyn_${m.id}`;

    const candidateSquads = new Set([
      ...m.candidateHomeSquadIndices,
      ...m.candidateAwaySquadIndices,
    ]);
    for (const p of players) {
      if (candidateSquads.has(p.squadIndex)) {
        const branches = potentialBranchByPlayer.get(p.playerId)!;
        const prev = branches.get(branchKey);
        if (!prev || m.durationMinutes > prev.maxDur) {
          branches.set(branchKey, { count: 1, maxDur: m.durationMinutes });
        }
      }
    }
  }

  const playerSummaries: PlayerPlayTimeSummary[] = players.map((p) => {
    const hsSummary = headsetResult.playerHeadsetSummaries[p.playerId] || {
      fixedHeadset: null,
      isRotating: false,
      requiresManualXrcadeAssignment: false,
      perMatchHeadsets: {},
      headsetSwitchCount: 0,
    };
    const guaranteedMin = guaranteedMinutesByPlayer.get(p.playerId) || 0;
    const guaranteedCount = guaranteedPlayedCounts.get(p.playerId) || 0;
    const branches = potentialBranchByPlayer.get(p.playerId);
    let extraCount = 0;
    let extraMin = 0;
    if (branches) {
      for (const b of branches.values()) {
        extraCount += b.count;
        extraMin += b.maxDur;
      }
    }

    return {
      playerId: p.playerId,
      playerIndex: p.playerIndex,
      displayName: p.displayName,
      squadIndex: p.squadIndex,
      squadName: p.squadName,
      guaranteedMatchCount: guaranteedCount,
      guaranteedPlayMinutes: guaranteedMin,
      potentialExtraMatchCount: extraCount,
      potentialMaxPlayMinutes: guaranteedMin + extraMin,
      fixedHeadset: hsSummary.fixedHeadset,
      isRotating: hsSummary.isRotating,
      requiresManualXrcadeAssignment: hsSummary.requiresManualXrcadeAssignment,
      perMatchHeadsets: hsSummary.perMatchHeadsets,
      benchedMatchIds: benchedMatchIdsByPlayer.get(p.playerId) || [],
      headsetSwitchCount: hsSummary.headsetSwitchCount,
    };
  });

  const guaranteedMinutesList = playerSummaries.map((s) => s.guaranteedPlayMinutes);
  const potentialMaxList = playerSummaries.map((s) => s.potentialMaxPlayMinutes);
  const minPlayMinutes =
    guaranteedMinutesList.length > 0 ? Math.min(...guaranteedMinutesList) : 0;
  const maxPlayMinutes =
    guaranteedMinutesList.length > 0 ? Math.max(...guaranteedMinutesList) : 0;
  const avgPlayMinutes =
    guaranteedMinutesList.length > 0
      ? Math.round(
          (guaranteedMinutesList.reduce((acc, v) => acc + v, 0) / guaranteedMinutesList.length) *
            10
        ) / 10
      : 0;
  const potentialMaxPlayMinutes =
    potentialMaxList.length > 0 ? Math.max(...potentialMaxList) : 0;

  if (
    typeof input.hardMinPlayTimeMinutes === "number" &&
    input.hardMinPlayTimeMinutes > 0 &&
    minPlayMinutes < input.hardMinPlayTimeMinutes
  ) {
    if (input.allowMinPlayTimeDeviation) {
      issues.push({
        severity: "warning",
        code: "APPROVED_MIN_PLAYTIME_DEVIATION",
        message: `Garantert minimumsspilletid er ${minPlayMinutes} min (under absolutt krav på ${input.hardMinPlayTimeMinutes} min — avvik godkjent).`,
      });
    } else {
      issues.push({
        severity: "error",
        code: "BELOW_HARD_MIN_PLAYTIME",
        message: `Garantert minimumsspilletid (${minPlayMinutes} min) oppfyller ikke absolutt minstekrav (${input.hardMinPlayTimeMinutes} min).`,
      });
    }
  } else if (
    typeof input.minPlayTimeMinutes === "number" &&
    input.minPlayTimeMinutes > 0 &&
    minPlayMinutes < input.minPlayTimeMinutes
  ) {
    issues.push({
      severity: "warning",
      code: "BELOW_DESIRED_MIN_PLAYTIME",
      message: `Garantert minimumsspilletid er ${minPlayMinutes} min per person (ønsket ${input.minPlayTimeMinutes} min).`,
    });
  }

  // Deduplicate identical messages while keeping exact metadata
  const hasErrors = issues.some((i) => i.severity === "error");
  const warnings = Array.from(
    new Set(issues.filter((i) => i.severity === "warning" || i.severity === "error").map((i) => i.message))
  );

  const mapsById: Record<string, { name: string; isActive: boolean }> = {};
  for (const m of catalog.maps) {
    mapsById[m.id] = { name: m.name, isActive: m.isActive };
  }
  const modesById: Record<
    string,
    {
      name: string;
      code: string;
      category: "competitive" | "cooperative";
      isActive: boolean;
      requiresEqualTeamSizes: boolean;
    }
  > = {};
  for (const gm of catalog.gameModes) {
    modesById[gm.id] = {
      name: gm.name,
      code: gm.code,
      category: gm.category,
      isActive: gm.isActive,
      requiresEqualTeamSizes: gm.requiresEqualTeamSizes,
    };
  }

  const extraFreeMinutes = Math.max(0, remainingBufferMinutes - timing.closingBufferMinutes);
  const totalPhysicalHandoversCount = matchesOut.reduce(
    (sum, m) => sum + m.handoverHeadsetCount,
    0
  );

  return {
    format: input.format,
    formatLabel: FORMAT_LABELS[input.format],
    timing,
    squads,
    players,
    matches: matchesOut,
    breaks: scheduledBreaks,
    playerSummaries,
    metrics: {
      playerCount: sourceSnapshot.playerCount,
      squadCount: sourceSnapshot.squadCount,
      squadSizes: squads.map((s) => s.playerIds.length),
      activeHeadsetCount: activeHeadsets.length,
      activeHeadsets,
      matchCount: matchesOut.length,
      mandatoryMatchCount: matchesOut.filter((m) => m.isMandatory).length,
      optionalMatchCount: matchesOut.filter((m) => !m.isMandatory).length,
      totalGameplayMinutes,
      totalTransitionMinutes,
      totalBreakMinutes,
      usedTotalMinutes,
      remainingBufferMinutes,
      extraFreeMinutes,
      totalPhysicalHandoversCount,
      estimatedEndOffsetMinutes: cursorMinutes,
      estimatedEndTime: formatOffsetToClock(timing.bookingStartTime, cursorMinutes),
      minPlayMinutes,
      avgPlayMinutes,
      maxPlayMinutes,
      potentialMaxPlayMinutes,
      headsetMetrics: headsetResult.metrics,
    },
    issues,
    hasErrors,
    warnings,
    sourceSnapshot,
    sourceFingerprint,
    configSummary: {
      planningPriority: input.planningPriority ?? "balanced",
      ...(input.minPlayTimeMinutes !== undefined
        ? { minPlayTimeMinutes: input.minPlayTimeMinutes }
        : {}),
      ...(input.hardMinPlayTimeMinutes !== undefined
        ? { hardMinPlayTimeMinutes: input.hardMinPlayTimeMinutes }
        : {}),
      ...(input.allowMinPlayTimeDeviation !== undefined
        ? { allowMinPlayTimeDeviation: input.allowMinPlayTimeDeviation }
        : {}),
      ...(input.secondSeriesMapId ? { secondSeriesMapId: input.secondSeriesMapId } : {}),
    },
    catalogSnapshot: {
      version: catalog.version,
      defaultMapId: catalog.maps.find((m) => m.isDefault)?.id || catalog.maps[0]?.id || "",
      mapsById,
      modesById,
    },
  };
}

/**
 * Revalidates an existing SessionPlan against fresh booking/roster/headset/catalog inputs.
 * Refreshes active rosters, headset optimization, and timeline without discarding valid
 * manual edits (`customMatches` order, map/mode selections, or match durations).
 */
export function revalidateSessionPlan(
  plan: Pick<
    SessionPlanResult,
    | "format"
    | "matches"
    | "breaks"
    | "timing"
    | "catalogSnapshot"
  >,
  freshInput: Omit<SessionPlanInput, "format" | "customMatches">
): SessionPlanResult {
  const rebuilt = buildSessionPlan({
    ...freshInput,
    format: plan.format,
    matchDurationMinutes: freshInput.matchDurationMinutes ?? plan.timing.matchDurationMinutes,
    briefingMinutes: freshInput.briefingMinutes ?? plan.timing.briefingMinutes,
    closingBufferMinutes: freshInput.closingBufferMinutes ?? plan.timing.closingBufferMinutes,
    sameHeadsetTransitionMinutes:
      freshInput.sameHeadsetTransitionMinutes ?? plan.timing.sameHeadsetTransitionMinutes,
    swapHeadsetTransitionMinutes:
      freshInput.swapHeadsetTransitionMinutes ?? plan.timing.swapHeadsetTransitionMinutes,
    breaks:
      freshInput.breaks ??
      plan.breaks.map((b) => ({
        id: b.id,
        title: b.title,
        afterMatchOrder: b.afterMatchOrder,
        durationMinutes: b.durationMinutes,
        allowsHeadsetPrep: b.allowsHeadsetPrep,
      })),
    customMatches: plan.matches.map((m) => ({
      id: m.id,
      order: m.order,
      stage: m.stage,
      groupId: m.groupId,
      title: m.title,
      home: m.home,
      away: m.away,
      durationMinutes: m.durationMinutes,
      mapId: m.mapId,
      mapName: m.mapName,
      gameModeId: m.gameModeId,
      gameModeName: m.gameModeName,
      gameModeCategory: m.gameModeCategory,
      dependsOnMatchIds: m.dependsOnMatchIds,
      isMandatory: m.isMandatory,
      homeActivePlayerIds: m.homeActivePlayerIds,
      awayActivePlayerIds: m.awayActivePlayerIds,
    })),
  });

  return rebuilt;
}

/**
 * Resolves dynamic playoff matches once qualifying teams are known WITHOUT regenerating
 * or modifying headsets/rosters/timestamps of any earlier completed/static matches.
 */
export function resolveDynamicPlayoffsInPlan(
  plan: SessionPlanResult,
  resolutions: Record<string, PlayoffMatchResolution>,
  options?: { disabledHeadsets?: string[]; catalog?: import("./types").TacticalArenaCatalog | null }
): SessionPlanResult {
  const disabledSet = new Set(
    normalizeDisabledHeadsets(options?.disabledHeadsets ?? plan.sourceSnapshot.disabledHeadsets)
  );
  const activeHeadsets = ALL_HEADSETS.filter((h) => !disabledSet.has(h));
  const playerById = new Map(plan.players.map((p) => [p.playerId, p]));
  const squadByIdx = new Map(plan.squads.map((s) => [s.squadIndex, s]));
  const manualFixedPlayerIds = new Set(
    plan.players.filter((p) => p.manualOverride === "fixed").map((p) => p.playerId)
  );

  const playedCounts = new Map<string, number>();
  const lastHeadsetByPlayer: Record<string, HeadsetId | undefined> = {};
  const allUsedHeadsetsSoFar = new Set<HeadsetId>();

  for (const p of plan.players) {
    playedCounts.set(p.playerId, 0);
  }
  for (const m of plan.matches) {
    if (resolutions[m.id] || m.isDynamicPlayoff) continue;
    for (const pid of [...(m.homeActivePlayerIds || []), ...(m.awayActivePlayerIds || [])]) {
      playedCounts.set(pid, (playedCounts.get(pid) || 0) + 1);
    }
    for (const [pid, hs] of Object.entries(m.headsetAssignments || {})) {
      lastHeadsetByPlayer[pid] = hs;
      allUsedHeadsetsSoFar.add(hs);
    }
  }

  // Carry original imported fixed headset before playoffs so XRcade overrides are explicit
  const summaryById = new Map(plan.playerSummaries.map((s) => [s.playerId, s]));
  const extraIssues: ValidationIssue[] = [];
  const allPlayoffOverrides: import("./types").PlayoffXrcadeOverride[] = [];

  const updatedMatches: MatchScheduleEntry[] = plan.matches.map((m) => {
    const res = resolutions[m.id];
    if (!res) {
      // Freeze non-resolved earlier matches unchanged
      return m;
    }

    const homeSq = squadByIdx.get(res.homeSquadIndex);
    const awaySq = squadByIdx.get(res.awaySquadIndex);
    if (!homeSq || !awaySq || res.homeSquadIndex === res.awaySquadIndex) {
      extraIssues.push({
        severity: "error",
        code: "INVALID_PLAYOFF_RESOLUTION",
        matchId: m.id,
        message: `Kamp ${m.order} («${m.title}»): Ugyldig lagvalg for sluttspilloppgjør.`,
      });
      return m;
    }

    const { homeCap, awayCap } = chooseBalancedActiveCounts(
      homeSq.playerIds.length,
      awaySq.playerIds.length,
      activeHeadsets.length,
      m.order
    );
    const idxMap = new Map(plan.players.map((p) => [p.playerId, p.playerIndex]));
    const hSel = selectFairSquadPlayers(homeSq.playerIds, homeCap, playedCounts, idxMap);
    const aSel = selectFairSquadPlayers(awaySq.playerIds, awayCap, playedCounts, idxMap);

    const preferredByPlayer: Record<string, HeadsetId | null | undefined> = {};
    for (const pid of [...hSel.activeIds, ...aSel.activeIds]) {
      const pObj = playerById.get(pid);
      if (pObj?.manualOverride === "rotating") {
        preferredByPlayer[pid] = lastHeadsetByPlayer[pid] || null;
      } else {
        preferredByPlayer[pid] =
          summaryById.get(pid)?.fixedHeadset || lastHeadsetByPlayer[pid] || null;
      }
    }

    const assigned = assignSingleMatchHeadsets({
      matchId: m.id,
      matchOrder: m.order,
      matchTitle: m.title,
      homeActivePlayerIds: hSel.activeIds,
      awayActivePlayerIds: aSel.activeIds,
      activeHeadsets,
      preferredHeadsetsByPlayer: preferredByPlayer,
      manualFixedPlayerIds,
      allUsedHeadsetsSoFar,
    });
    extraIssues.push(...assigned.issues);

    const matchOverrides: import("./types").PlayoffXrcadeOverride[] = [];
    for (const pid of [...hSel.activeIds, ...aSel.activeIds]) {
      playedCounts.set(pid, (playedCounts.get(pid) || 0) + 1);
      const assignedHs = assigned.headsetAssignments[pid];
      if (assignedHs) {
        lastHeadsetByPlayer[pid] = assignedHs;
        allUsedHeadsetsSoFar.add(assignedHs);

        const origSummary = summaryById.get(pid);
        const origFixed = origSummary?.isRotating ? null : origSummary?.fixedHeadset ?? null;
        if (origFixed === null || origFixed !== assignedHs) {
          const pObj = playerById.get(pid);
          const ov: import("./types").PlayoffXrcadeOverride = {
            matchId: m.id,
            matchOrder: m.order,
            matchTitle: m.title,
            playerId: pid,
            displayName: pObj?.displayName || pid,
            squadName: pObj?.squadName || "",
            originalImportedHeadset: origFixed,
            assignedPlayoffHeadset: assignedHs,
            reason: origFixed === null ? "previously_rotating" : "fixed_headset_changed",
          };
          matchOverrides.push(ov);
          allPlayoffOverrides.push(ov);
        }
      }
    }

    // Check equal-team-size requirement (e.g. CTF) against resolved finalists' active players
    const modeSnap = m.gameModeId ? plan.catalogSnapshot.modesById[m.gameModeId] : undefined;
    const modeFromCatalog = options?.catalog?.gameModes.find((gm) => gm.id === m.gameModeId);
    const requiresEqual =
      modeFromCatalog?.requiresEqualTeamSizes ?? modeSnap?.requiresEqualTeamSizes ?? false;
    if (requiresEqual && hSel.activeIds.length !== aSel.activeIds.length) {
      extraIssues.push({
        severity: "error",
        code: "UNEQUAL_TEAMS_FOR_MODE",
        matchId: m.id,
        message: `Kamp ${m.order} («${m.gameModeName || m.gameModeId}»): Krever like store aktive lag, men sluttspillkampen har ${hSel.activeIds.length} mot ${aSel.activeIds.length} spillere.`,
      });
    }

    return {
      ...m,
      home: { kind: "squad", squadIndex: homeSq.squadIndex, label: homeSq.name },
      away: { kind: "squad", squadIndex: awaySq.squadIndex, label: awaySq.name },
      homeActivePlayerIds: hSel.activeIds,
      awayActivePlayerIds: aSel.activeIds,
      homeBenchedPlayerIds: hSel.benchedIds,
      awayBenchedPlayerIds: aSel.benchedIds,
      headsetAssignments: assigned.headsetAssignments,
      isDynamicPlayoff: false,
      candidateHomeSquadIndices: [homeSq.squadIndex],
      candidateAwaySquadIndices: [awaySq.squadIndex],
      requiresLiveHeadsetReassignment: false,
      playoffXrcadeOverrides: matchOverrides,
    };
  });

  // Recompute per-player summaries and headset metrics across updatedMatches
  const perMatchByPlayer = new Map<string, Record<string, HeadsetId>>();
  const prevHeadsetByPlayer = new Map<string, HeadsetId>();
  const switchCountByPlayer = new Map<string, number>();
  const benchedByPlayer = new Map<string, string[]>();
  const usedOverall = new Set<HeadsetId>();

  for (const p of plan.players) {
    perMatchByPlayer.set(p.playerId, {});
    switchCountByPlayer.set(p.playerId, 0);
    benchedByPlayer.set(p.playerId, []);
  }

  for (const m of updatedMatches) {
    if (m.isDynamicPlayoff) continue;
    for (const [pid, hs] of Object.entries(m.headsetAssignments || {})) {
      perMatchByPlayer.get(pid)![m.id] = hs;
      usedOverall.add(hs);
      const prev = prevHeadsetByPlayer.get(pid);
      if (prev && prev !== hs) {
        switchCountByPlayer.set(pid, (switchCountByPlayer.get(pid) || 0) + 1);
      }
      prevHeadsetByPlayer.set(pid, hs);
    }
    for (const pid of [...m.homeBenchedPlayerIds, ...m.awayBenchedPlayerIds]) {
      benchedByPlayer.get(pid)?.push(m.id);
    }
  }

  let fixedHeadsetPlayerCount = 0;
  let rotatingPlayerCount = 0;
  let totalHeadsetSwitchesCount = 0;
  let xrcadeManualAssignmentsCount = 0;

  const updatedSummaries: PlayerPlayTimeSummary[] = plan.playerSummaries.map((prev) => {
    const pObj = playerById.get(prev.playerId);
    const perMatch = perMatchByPlayer.get(prev.playerId) || {};
    const hsList = Object.values(perMatch);
    const distinct = Array.from(new Set(hsList));
    const sw = switchCountByPlayer.get(prev.playerId) || 0;
    totalHeadsetSwitchesCount += sw;

    const isRotating = pObj?.manualOverride === "rotating" || distinct.length > 1;
    const fixedHeadset = !isRotating && distinct.length === 1 ? distinct[0] : null;

    if (hsList.length > 0) {
      if (isRotating) {
        rotatingPlayerCount += 1;
        xrcadeManualAssignmentsCount += hsList.length;
      } else if (fixedHeadset) {
        fixedHeadsetPlayerCount += 1;
      }
    }

    return {
      ...prev,
      fixedHeadset,
      isRotating,
      requiresManualXrcadeAssignment: isRotating,
      perMatchHeadsets: perMatch,
      benchedMatchIds: benchedByPlayer.get(prev.playerId) || [],
      headsetSwitchCount: sw,
    };
  });

  const keptIssues = plan.issues.filter(
    (i) =>
      i.code !== "DYNAMIC_PLAYOFF_LIVE_HEADSET_CHECK" ||
      !resolutions[i.matchId || ""]
  );
  const allIssues = [...keptIssues, ...extraIssues];
  const hasErrors = allIssues.some((i) => i.severity === "error");
  const warnings = Array.from(
    new Set(allIssues.filter((i) => i.severity === "warning" || i.severity === "error").map((i) => i.message))
  );

  return {
    ...plan,
    matches: updatedMatches,
    playerSummaries: updatedSummaries,
    playoffXrcadeOverrides: allPlayoffOverrides,
    metrics: {
      ...plan.metrics,
      headsetMetrics: {
        fixedHeadsetPlayerCount,
        uniqueHeadsetsInUseCount: usedOverall.size,
        rotatingPlayerCount,
        totalHeadsetSwitchesCount,
        xrcadeManualAssignmentsCount,
        reserveHeadsetCount: Math.max(0, activeHeadsets.length - usedOverall.size),
      },
    },
    issues: allIssues,
    hasErrors,
    warnings,
  };
}
