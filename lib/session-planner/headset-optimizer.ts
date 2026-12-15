import { ALL_HEADSETS, normalizeDisabledHeadsets, type HeadsetId } from "../tactical-arena";
import type {
  HeadsetOptimizationMetrics,
  MatchParticipantRef,
  MatchScheduleDraft,
  PlannerPlayer,
  PlannerSquad,
  ValidationIssue,
} from "./types";

export interface MatchRosterInfo {
  matchId: string;
  isDynamicPlayoff: boolean;
  candidateHomeSquadIndices: number[];
  candidateAwaySquadIndices: number[];
  homeActivePlayerIds: string[];
  awayActivePlayerIds: string[];
  homeBenchedPlayerIds: string[];
  awayBenchedPlayerIds: string[];
}

export interface OptimizedHeadsetMatchResult {
  matchId: string;
  headsetAssignments: Record<string, HeadsetId>;
  isDynamicPlayoff: boolean;
  candidateHomeSquadIndices: number[];
  candidateAwaySquadIndices: number[];
  requiresLiveHeadsetReassignment: boolean;
}

export interface HeadsetOptimizationOutput {
  activeHeadsets: HeadsetId[];
  perMatch: Record<string, OptimizedHeadsetMatchResult>;
  playerHeadsetSummaries: Record<
    string,
    {
      fixedHeadset: HeadsetId | null;
      isRotating: boolean;
      requiresManualXrcadeAssignment: boolean;
      perMatchHeadsets: Record<string, HeadsetId>;
      headsetSwitchCount: number;
    }
  >;
  metrics: HeadsetOptimizationMetrics;
  issues: ValidationIssue[];
}

function resolveParticipantCandidates(
  ref: MatchParticipantRef,
  squadsByGroup: Map<string, number[]>,
  matchCandidatesById: Map<string, number[]>
): { squadIndices: number[]; isDynamic: boolean } {
  if (ref.kind === "squad" && typeof ref.squadIndex === "number") {
    return { squadIndices: [ref.squadIndex], isDynamic: false };
  }
  if (ref.kind === "placement" && ref.groupId) {
    return {
      squadIndices: squadsByGroup.get(ref.groupId) || [],
      isDynamic: true,
    };
  }
  if ((ref.kind === "winner" || ref.kind === "loser") && ref.sourceMatchId) {
    return {
      squadIndices: matchCandidatesById.get(ref.sourceMatchId) || [],
      isDynamic: true,
    };
  }
  return { squadIndices: [], isDynamic: true };
}

export function resolveMatchCandidateSquads(
  matches: MatchScheduleDraft[],
  squads: PlannerSquad[],
  squadGroups: Record<number, string>
): Map<string, { candidateHomeSquadIndices: number[]; candidateAwaySquadIndices: number[]; isDynamicPlayoff: boolean }> {
  const squadsByGroup = new Map<string, number[]>();
  for (const sq of squads) {
    const gid = sq.groupId || squadGroups[sq.squadIndex];
    if (!gid) continue;
    const arr = squadsByGroup.get(gid) || [];
    arr.push(sq.squadIndex);
    squadsByGroup.set(gid, arr);
  }

  const matchUnionCandidates = new Map<string, number[]>();
  const resolved = new Map<
    string,
    { candidateHomeSquadIndices: number[]; candidateAwaySquadIndices: number[]; isDynamicPlayoff: boolean }
  >();

  for (const m of matches) {
    const homeRes = resolveParticipantCandidates(m.home, squadsByGroup, matchUnionCandidates);
    const awayRes = resolveParticipantCandidates(m.away, squadsByGroup, matchUnionCandidates);
    const union = Array.from(new Set([...homeRes.squadIndices, ...awayRes.squadIndices]));
    matchUnionCandidates.set(m.id, union);
    resolved.set(m.id, {
      candidateHomeSquadIndices: homeRes.squadIndices,
      candidateAwaySquadIndices: awayRes.squadIndices,
      isDynamicPlayoff: homeRes.isDynamic || awayRes.isDynamic,
    });
  }

  return resolved;
}

/**
 * Deterministic, bounded-runtime polynomial headset optimizer (O(V^2 + M * K)).
 * Respects hard constraints first, then minimizes rotating players, XRcade manual edits,
 * physical headset switches, and active headset footprint (preserving reserves).
 */
export function optimizeHeadsets(params: {
  players: PlannerPlayer[];
  squads: PlannerSquad[];
  matches: MatchScheduleDraft[];
  matchRosters: Record<string, MatchRosterInfo>;
  disabledHeadsets?: string[];
}): HeadsetOptimizationOutput {
  const { players, squads, matches, matchRosters, disabledHeadsets = [] } = params;
  const disabledSet = new Set(normalizeDisabledHeadsets(disabledHeadsets));
  const activeHeadsets = ALL_HEADSETS.filter((h) => !disabledSet.has(h));
  const K = activeHeadsets.length;

  const issues: ValidationIssue[] = [];
  const playerById = new Map(players.map((p) => [p.playerId, p]));
  const squadByIndex = new Map(squads.map((s) => [s.squadIndex, s]));

  if (K === 0) {
    issues.push({
      severity: "error",
      code: "NO_ACTIVE_HEADSETS",
      message: "Ingen aktive VR-headset er tilgjengelige. Minst ett headset må være i drift.",
    });
  } else if (K === 1 && matches.length > 0) {
    issues.push({
      severity: "error",
      code: "INSUFFICIENT_ACTIVE_HEADSETS",
      message:
        "Minst 2 aktive VR-headset kreves for å gjennomføre en lagkamp (kun 1 aktivt headset).",
    });
  }

  // 1. Build conflict graph across all static matches (players active in the same match conflict)
  const neighbors = new Map<string, Set<string>>();
  const activeInStaticMatches = new Set<string>();
  const staticMatchActiveSets: Array<{ matchId: string; order: number; activeIds: string[] }> = [];

  for (const p of players) {
    neighbors.set(p.playerId, new Set());
  }

  for (const m of matches) {
    const roster = matchRosters[m.id];
    if (!roster || roster.isDynamicPlayoff) continue;
    const activeIds = [...roster.homeActivePlayerIds, ...roster.awayActivePlayerIds];
    staticMatchActiveSets.push({ matchId: m.id, order: m.order, activeIds });

    for (const id of activeIds) {
      activeInStaticMatches.add(id);
    }
    for (let i = 0; i < activeIds.length; i++) {
      for (let j = i + 1; j < activeIds.length; j++) {
        const a = activeIds[i];
        const b = activeIds[j];
        if (a === b) continue;
        neighbors.get(a)?.add(b);
        neighbors.get(b)?.add(a);
      }
    }
  }

  // 2. Assign fixed colors to manual "fixed" locks first, checking for hard conflicts
  const colorByPlayer = new Map<string, number>();
  const usedColorIndices = new Set<number>();

  const manualFixedPlayers = players
    .filter((p) => p.manualOverride === "fixed" && activeInStaticMatches.has(p.playerId))
    .sort((a, b) => (neighbors.get(b.playerId)?.size || 0) - (neighbors.get(a.playerId)?.size || 0));

  for (const p of manualFixedPlayers) {
    const adj = neighbors.get(p.playerId) || new Set<string>();
    const forbiddenColors = new Set<number>();
    for (const nId of adj) {
      const c = colorByPlayer.get(nId);
      if (c !== undefined) forbiddenColors.add(c);
    }

    // Prefer already-used color index for non-conflicting sharing, then lowest unused
    let chosenColor: number | undefined;
    for (let c = 0; c < K; c++) {
      if (!forbiddenColors.has(c) && usedColorIndices.has(c)) {
        chosenColor = c;
        break;
      }
    }
    if (chosenColor === undefined) {
      for (let c = 0; c < K; c++) {
        if (!forbiddenColors.has(c)) {
          chosenColor = c;
          break;
        }
      }
    }

    if (chosenColor !== undefined) {
      colorByPlayer.set(p.playerId, chosenColor);
      usedColorIndices.add(chosenColor);
    } else {
      issues.push({
        severity: "error",
        code: "MANUAL_FIXED_HEADSET_CONFLICT",
        playerId: p.playerId,
        message: `${p.displayName} er manuelt låst til fast headset, men alle ${K} aktive headset er allerede opptatt av samtidige spillere med fast headset.`,
      });
    }
  }

  // Also check if two manual-fixed players on different squads could meet in any dynamic playoff match
  const manualFixedBySquad = new Map<number, PlannerPlayer[]>();
  for (const p of players) {
    if (p.manualOverride !== "fixed") continue;
    const arr = manualFixedBySquad.get(p.squadIndex) || [];
    arr.push(p);
    manualFixedBySquad.set(p.squadIndex, arr);
  }
  for (const m of matches) {
    const roster = matchRosters[m.id];
    if (!roster || !roster.isDynamicPlayoff) continue;
    for (const hSq of roster.candidateHomeSquadIndices) {
      for (const aSq of roster.candidateAwaySquadIndices) {
        if (hSq === aSq) continue;
        const totalManualFixed =
          (manualFixedBySquad.get(hSq)?.length || 0) + (manualFixedBySquad.get(aSq)?.length || 0);
        if (totalManualFixed > K) {
          issues.push({
            severity: "warning",
            code: "DYNAMIC_PLAYOFF_MANUAL_FIXED_EXCEEDS_CAPACITY",
            matchId: m.id,
            message: `${m.title}: Dersom disse lagene møtes i sluttspillet vil manuelt låste faste headset overstige ${K} aktive headset.`,
          });
        }
      }
    }
  }

  // 3. DSATUR greedy graph coloring on remaining eligible players using O(1) bitmask saturation
  //    Eligible: active in >= 1 static match, NOT manually marked "rotating", NOT already colored.
  const remainingEligible: string[] = players
    .filter(
      (p) =>
        activeInStaticMatches.has(p.playerId) &&
        p.manualOverride !== "rotating" &&
        !colorByPlayer.has(p.playerId)
    )
    .map((p) => p.playerId);

  // Track forbidden color bitmask for every player incrementally when any neighbor is colored
  const forbiddenMaskByPlayer = new Map<string, number>();
  const satCountByPlayer = new Map<string, number>();
  for (const pid of remainingEligible) {
    let mask = 0;
    const adj = neighbors.get(pid);
    if (adj) {
      for (const nId of adj) {
        const c = colorByPlayer.get(nId);
        if (c !== undefined) mask |= 1 << c;
      }
    }
    forbiddenMaskByPlayer.set(pid, mask);
    let bits = mask;
    let cnt = 0;
    while (bits) {
      cnt += bits & 1;
      bits >>>= 1;
    }
    satCountByPlayer.set(pid, cnt);
  }

  let usedColorMask = 0;
  for (const c of usedColorIndices) {
    usedColorMask |= 1 << c;
  }

  const eligibleSet = new Set<string>(remainingEligible);

  // Track players whose manual "fixed" conflicted or who cannot fit into K colors cleanly
  const uncoloredRotating = new Set<string>(
    players.filter((p) => p.manualOverride === "rotating").map((p) => p.playerId)
  );

  while (eligibleSet.size > 0 && K > 0) {
    let bestId: string | null = null;
    let bestSat = -1;
    let bestDeg = -1;
    let bestPlayerIdx = 0;

    for (const pid of eligibleSet) {
      const sat = satCountByPlayer.get(pid) || 0;
      const deg = neighbors.get(pid)?.size || 0;
      const pIdx = playerById.get(pid)?.playerIndex ?? 0;
      if (
        bestId === null ||
        sat > bestSat ||
        (sat === bestSat && deg > bestDeg) ||
        (sat === bestSat && deg === bestDeg && pIdx < bestPlayerIdx)
      ) {
        bestId = pid;
        bestSat = sat;
        bestDeg = deg;
        bestPlayerIdx = pIdx;
      }
    }

    if (!bestId) break;
    eligibleSet.delete(bestId);

    const forbiddenMask = forbiddenMaskByPlayer.get(bestId) || 0;

    // Choose color maximizing reuse of already-active headsets first (Priority 1 + Priority 4)
    let chosenColor: number | undefined;
    for (let c = 0; c < K; c++) {
      const bit = 1 << c;
      if ((forbiddenMask & bit) === 0 && (usedColorMask & bit) !== 0) {
        chosenColor = c;
        break;
      }
    }
    if (chosenColor === undefined) {
      for (let c = 0; c < K; c++) {
        const bit = 1 << c;
        if ((forbiddenMask & bit) === 0) {
          chosenColor = c;
          break;
        }
      }
    }

    if (chosenColor !== undefined) {
      colorByPlayer.set(bestId, chosenColor);
      usedColorIndices.add(chosenColor);
      const colorBit = 1 << chosenColor;
      usedColorMask |= colorBit;
      const adj = neighbors.get(bestId);
      if (adj) {
        for (const nId of adj) {
          if (!eligibleSet.has(nId)) continue;
          const prevMask = forbiddenMaskByPlayer.get(nId) || 0;
          if ((prevMask & colorBit) === 0) {
            forbiddenMaskByPlayer.set(nId, prevMask | colorBit);
            satCountByPlayer.set(nId, (satCountByPlayer.get(nId) || 0) + 1);
          }
        }
      }
    } else {
      uncoloredRotating.add(bestId);
    }
  }

  // 4. Chronological per-match assignment:
  //    - Assign colored fixed players first in every static match.
  //    - Assign uncolored/rotating active players while minimizing headset switches (Priority 3)
  //      and respecting reserve headsets (Priority 4).
  const perMatch: Record<string, OptimizedHeadsetMatchResult> = {};
  const lastHeadsetByPlayer = new Map<string, HeadsetId>();
  const playerMatchHeadsets = new Map<string, Record<string, HeadsetId>>();
  const playerSwitchCounts = new Map<string, number>();
  const allUsedHeadsetsEver = new Set<HeadsetId>();

  for (const p of players) {
    playerMatchHeadsets.set(p.playerId, {});
    playerSwitchCounts.set(p.playerId, 0);
  }

  for (const m of matches) {
    const roster = matchRosters[m.id];
    if (!roster) continue;

    if (roster.isDynamicPlayoff) {
      // Dynamic playoff: verify if ANY possible candidate matchup conflicts on fixed headsets
      // or involves rotating/missing-info players. Never assume group winners.
      let conflictOrUnknown = false;
      const reasonNotes: string[] = [];

      for (const hSqIdx of roster.candidateHomeSquadIndices) {
        const hSq = squadByIndex.get(hSqIdx);
        if (!hSq) continue;
        for (const aSqIdx of roster.candidateAwaySquadIndices) {
          if (hSqIdx === aSqIdx) continue;
          const aSq = squadByIndex.get(aSqIdx);
          if (!aSq) continue;

          // Check capacity and headset overlap for this hypothetical pairing
          const hPlayers = hSq.playerIds.slice(0, 5);
          const aPlayers = aSq.playerIds.slice(0, 5);
          const combined = [...hPlayers, ...aPlayers];
          const seenColors = new Set<number>();

          if (combined.length > K) {
            conflictOrUnknown = true;
            reasonNotes.push(`${hSq.name} vs ${aSq.name} krever ${combined.length} aktive headset.`);
            break;
          }

          for (const pid of combined) {
            const pObj = playerById.get(pid);
            if (!pObj || pObj.manualOverride === "rotating") {
              conflictOrUnknown = true;
              break;
            }
            const c = colorByPlayer.get(pid);
            if (c === undefined) {
              conflictOrUnknown = true;
              break;
            }
            if (seenColors.has(c)) {
              conflictOrUnknown = true;
              break;
            }
            seenColors.add(c);
          }
          if (conflictOrUnknown) break;
        }
        if (conflictOrUnknown) break;
      }

      // Check whether every candidate squad itself is unambiguous (size 1) or multi-candidate dynamic
      const isCandidatePoolAmbiguous =
        roster.candidateHomeSquadIndices.length !== 1 || roster.candidateAwaySquadIndices.length !== 1;

      // Even if non-conflicting, if there is >1 candidate squad on a side, gamemaster sees explicit dynamic playoff handling
      const requiresLive = conflictOrUnknown || isCandidatePoolAmbiguous;
      const assignmentsForMatch: Record<string, HeadsetId> = {};

      if (!conflictOrUnknown && roster.candidateHomeSquadIndices.length === 1 && roster.candidateAwaySquadIndices.length === 1) {
        const hSq = squadByIndex.get(roster.candidateHomeSquadIndices[0]);
        const aSq = squadByIndex.get(roster.candidateAwaySquadIndices[0]);
        for (const pid of [...(hSq?.playerIds || []), ...(aSq?.playerIds || [])]) {
          const c = colorByPlayer.get(pid);
          if (c !== undefined && activeHeadsets[c]) {
            assignmentsForMatch[pid] = activeHeadsets[c];
          }
        }
      } else {
        issues.push({
          severity: "info",
          code: "DYNAMIC_PLAYOFF_LIVE_HEADSET_CHECK",
          matchId: m.id,
          message:
            reasonNotes[0] ||
            `${m.title}: Deltakerlagene avklares etter foregående kamper — headsetfordeling bekreftes live før kampstart.`,
        });
      }

      perMatch[m.id] = {
        matchId: m.id,
        headsetAssignments: assignmentsForMatch,
        isDynamicPlayoff: true,
        candidateHomeSquadIndices: roster.candidateHomeSquadIndices,
        candidateAwaySquadIndices: roster.candidateAwaySquadIndices,
        requiresLiveHeadsetReassignment: requiresLive,
      };
      continue;
    }

    // Static match
    const activeIds = [...roster.homeActivePlayerIds, ...roster.awayActivePlayerIds];
    const assignmentsForMatch: Record<string, HeadsetId> = {};
    const usedInMatch = new Set<HeadsetId>();
    const remainingPlayers: string[] = [];

    // 4a. Lock fixed-color players
    for (const pid of activeIds) {
      const c = colorByPlayer.get(pid);
      if (c !== undefined && activeHeadsets[c] && !usedInMatch.has(activeHeadsets[c])) {
        const headset = activeHeadsets[c];
        assignmentsForMatch[pid] = headset;
        usedInMatch.add(headset);
        allUsedHeadsetsEver.add(headset);
      } else {
        remainingPlayers.push(pid);
      }
    }

    // 4b. Assign remaining players, keeping last headset if available to minimize switches
    const stillUnassigned: string[] = [];
    for (const pid of remainingPlayers) {
      const prev = lastHeadsetByPlayer.get(pid);
      if (prev && !usedInMatch.has(prev)) {
        assignmentsForMatch[pid] = prev;
        usedInMatch.add(prev);
        allUsedHeadsetsEver.add(prev);
      } else {
        stillUnassigned.push(pid);
      }
    }

    // 4c. Remaining players pick an available headset: prefer headsets already active in earlier matches first (preserve reserves)
    const availablePool = activeHeadsets.filter((h) => !usedInMatch.has(h));
    availablePool.sort((a, b) => {
      const aUsed = allUsedHeadsetsEver.has(a) ? 0 : 1;
      const bUsed = allUsedHeadsetsEver.has(b) ? 0 : 1;
      if (aUsed !== bUsed) return aUsed - bUsed;
      return activeHeadsets.indexOf(a) - activeHeadsets.indexOf(b);
    });

    for (const pid of stillUnassigned) {
      const nextHeadset = availablePool.shift();
      if (!nextHeadset) {
        issues.push({
          severity: "error",
          code: "INSUFFICIENT_HEADSETS_FOR_MATCH",
          matchId: m.id,
          playerId: pid,
          message: `Kamp ${m.order}: Ikke nok aktive headset (${K}) til alle ${activeIds.length} aktive spillere.`,
        });
        continue;
      }
      assignmentsForMatch[pid] = nextHeadset;
      usedInMatch.add(nextHeadset);
      allUsedHeadsetsEver.add(nextHeadset);
    }

    // Update per-player history and switch count
    for (const [pid, headset] of Object.entries(assignmentsForMatch)) {
      const mapForPlayer = playerMatchHeadsets.get(pid)!;
      mapForPlayer[m.id] = headset;
      const prev = lastHeadsetByPlayer.get(pid);
      if (prev && prev !== headset) {
        playerSwitchCounts.set(pid, (playerSwitchCounts.get(pid) || 0) + 1);
      }
      lastHeadsetByPlayer.set(pid, headset);
    }

    perMatch[m.id] = {
      matchId: m.id,
      headsetAssignments: assignmentsForMatch,
      isDynamicPlayoff: false,
      candidateHomeSquadIndices: roster.candidateHomeSquadIndices,
      candidateAwaySquadIndices: roster.candidateAwaySquadIndices,
      requiresLiveHeadsetReassignment: false,
    };
  }

  // 5. Finalize player summaries & 5 distinct metrics
  //    Rule (Justering 1): A player is fixed ONLY if not manually "rotating" AND uses the
  //    exact same headset across ALL their scheduled matches (and has a colored assignment).
  //    Also verify no conflict across fixed players in the same static match.
  const playerHeadsetSummaries: HeadsetOptimizationOutput["playerHeadsetSummaries"] = {};
  let fixedHeadsetPlayerCount = 0;
  let rotatingPlayerCount = 0;
  let totalHeadsetSwitchesCount = 0;
  let xrcadeManualAssignmentsCount = 0;

  for (const p of players) {
    const perMatchMap = playerMatchHeadsets.get(p.playerId) || {};
    const matchHeadsets = Object.values(perMatchMap);
    const distinctHeadsets = Array.from(new Set(matchHeadsets));
    const switchCount = playerSwitchCounts.get(p.playerId) || 0;
    totalHeadsetSwitchesCount += switchCount;

    const assignedColorIdx = colorByPlayer.get(p.playerId);
    const coloredHeadset = assignedColorIdx !== undefined ? activeHeadsets[assignedColorIdx] || null : null;

    const isRotating = p.manualOverride === "rotating" || distinctHeadsets.length > 1;

    let fixedHeadset: HeadsetId | null = null;
    if (!isRotating && distinctHeadsets.length === 1) {
      fixedHeadset = distinctHeadsets[0];
    }

    if (matchHeadsets.length > 0) {
      if (isRotating) {
        rotatingPlayerCount += 1;
        xrcadeManualAssignmentsCount += matchHeadsets.length;
      } else if (fixedHeadset) {
        fixedHeadsetPlayerCount += 1;
      }
    }

    playerHeadsetSummaries[p.playerId] = {
      fixedHeadset,
      isRotating,
      requiresManualXrcadeAssignment: isRotating,
      perMatchHeadsets: perMatchMap,
      headsetSwitchCount: switchCount,
    };
  }

  const uniqueHeadsetsInUseCount = allUsedHeadsetsEver.size;
  const reserveHeadsetCount = Math.max(0, K - uniqueHeadsetsInUseCount);

  return {
    activeHeadsets,
    perMatch,
    playerHeadsetSummaries,
    metrics: {
      fixedHeadsetPlayerCount,
      uniqueHeadsetsInUseCount,
      rotatingPlayerCount,
      totalHeadsetSwitchesCount,
      xrcadeManualAssignmentsCount,
      reserveHeadsetCount,
    },
    issues,
  };
}

export function formatActiveHeadsetSet(headsets: HeadsetId[]): string {
  return headsets.join(", ");
}

/**
 * Assigns headsets for a single match (e.g., when a dynamic playoff match's finalists
 * become known at runtime), preserving each player's fixed/previous headset when conflict-free
 * and avoiding disabled headsets without modifying earlier matches.
 */
export function assignSingleMatchHeadsets(params: {
  matchId: string;
  matchOrder: number;
  matchTitle: string;
  homeActivePlayerIds: string[];
  awayActivePlayerIds: string[];
  activeHeadsets: HeadsetId[];
  preferredHeadsetsByPlayer?: Record<string, HeadsetId | null | undefined>;
  manualFixedPlayerIds?: Set<string>;
  allUsedHeadsetsSoFar?: Set<HeadsetId>;
}): {
  headsetAssignments: Record<string, HeadsetId>;
  issues: ValidationIssue[];
} {
  const {
    matchId,
    matchOrder,
    matchTitle,
    homeActivePlayerIds,
    awayActivePlayerIds,
    activeHeadsets,
    preferredHeadsetsByPlayer = {},
    manualFixedPlayerIds,
    allUsedHeadsetsSoFar,
  } = params;

  const activeSet = new Set<HeadsetId>(activeHeadsets);
  const usedInMatch = new Set<HeadsetId>();
  const headsetAssignments: Record<string, HeadsetId> = {};
  const issues: ValidationIssue[] = [];
  const combined = [...homeActivePlayerIds, ...awayActivePlayerIds];
  const needsFallback: string[] = [];

  if (activeHeadsets.length < 2) {
    issues.push({
      severity: "error",
      code: activeHeadsets.length === 0 ? "NO_ACTIVE_HEADSETS" : "INSUFFICIENT_ACTIVE_HEADSETS",
      matchId,
      message: `Kamp ${matchOrder} («${matchTitle}»): Minst 2 aktive headset kreves for lagkamp.`,
    });
    return { headsetAssignments, issues };
  }

  // Pass 1: Lock players whose manual override or previous fixed/last headset is available
  // Prioritize manually locked players first, then other players with a preferred headset
  const prioritized = [...combined].sort((a, b) => {
    const aManual = manualFixedPlayerIds?.has(a) ? 0 : 1;
    const bManual = manualFixedPlayerIds?.has(b) ? 0 : 1;
    return aManual - bManual;
  });

  for (const pid of prioritized) {
    const pref = preferredHeadsetsByPlayer[pid];
    if (pref && activeSet.has(pref) && !usedInMatch.has(pref)) {
      headsetAssignments[pid] = pref;
      usedInMatch.add(pref);
    } else {
      needsFallback.push(pid);
    }
  }

  // Pass 2: Assign remaining active players from unused active headsets (prefer already-used units to preserve reserves)
  const remainingPool = activeHeadsets.filter((h) => !usedInMatch.has(h));
  remainingPool.sort((a, b) => {
    if (allUsedHeadsetsSoFar) {
      const aUsed = allUsedHeadsetsSoFar.has(a) ? 0 : 1;
      const bUsed = allUsedHeadsetsSoFar.has(b) ? 0 : 1;
      if (aUsed !== bUsed) return aUsed - bUsed;
    }
    return activeHeadsets.indexOf(a) - activeHeadsets.indexOf(b);
  });

  for (const pid of needsFallback) {
    const nextHs = remainingPool.shift();
    if (!nextHs) {
      issues.push({
        severity: "error",
        code: "INSUFFICIENT_HEADSETS_FOR_MATCH",
        matchId,
        playerId: pid,
        message: `Kamp ${matchOrder} («${matchTitle}»): Ikke nok aktive headset (${activeHeadsets.length}) til ${combined.length} spillere.`,
      });
      continue;
    }
    headsetAssignments[pid] = nextHs;
    usedInMatch.add(nextHs);
  }

  return { headsetAssignments, issues };
}

/**
 * Checks whether a previously exported fixed-headset map has any collisions or
 * references disabled headsets against a match list before re-optimization.
 */
export function findFixedHeadsetConflicts(params: {
  matches: MatchScheduleDraft[];
  squads: PlannerSquad[];
  fixedHeadsetByPlayerId: Record<string, HeadsetId | null | undefined>;
  disabledHeadsets?: string[];
}): ValidationIssue[] {
  const { matches, squads, fixedHeadsetByPlayerId, disabledHeadsets = [] } = params;
  const squadByIdx = new Map(squads.map((s) => [s.squadIndex, s]));
  const disabledSet = new Set<string>(normalizeDisabledHeadsets(disabledHeadsets));
  const issues: ValidationIssue[] = [];

  for (const m of matches) {
    if (m.home.kind !== "squad" || m.away.kind !== "squad") continue;
    if (typeof m.home.squadIndex !== "number" || typeof m.away.squadIndex !== "number") continue;

    const homeIds =
      Array.isArray(m.homeActivePlayerIds) && m.homeActivePlayerIds.length > 0
        ? m.homeActivePlayerIds
        : (squadByIdx.get(m.home.squadIndex)?.playerIds || []).slice(0, 5);
    const awayIds =
      Array.isArray(m.awayActivePlayerIds) && m.awayActivePlayerIds.length > 0
        ? m.awayActivePlayerIds
        : (squadByIdx.get(m.away.squadIndex)?.playerIds || []).slice(0, 5);

    const usedBy = new Map<HeadsetId, string>();
    for (const pid of [...homeIds, ...awayIds]) {
      const hs = fixedHeadsetByPlayerId[pid];
      if (!hs) continue;
      if (disabledSet.has(hs)) {
        issues.push({
          severity: "error",
          code: "DISABLED_HEADSET_CONFLICT",
          matchId: m.id,
          playerId: pid,
          message: `Kamp ${m.order} («${m.title}»): Headset ${hs} tildelt ${pid} er markert ute av drift.`,
        });
      }
      const prev = usedBy.get(hs);
      if (prev && prev !== pid) {
        issues.push({
          severity: "error",
          code: "EXISTING_HEADSET_CONFLICT",
          matchId: m.id,
          playerId: pid,
          message: `Kamp ${m.order} («${m.title}»): Headset ${hs} er tildelt både ${prev} og ${pid} samtidig.`,
        });
      } else {
        usedBy.set(hs, pid);
      }
    }
  }

  return issues;
}
