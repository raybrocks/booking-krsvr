import type { SessionPlanResult } from "./types";

export interface SquadRestSummary {
  squadIndex: number;
  squadName: string;
  maxConsecutiveMatches: number;
  maxContinuousPlayMinutes: number;
  avgRestBetweenOwnMatchesMinutes: number;
}

export interface SessionRestMetrics {
  hasNaturalSquadRotation: boolean;
  maxConsecutiveMatchesForAnySquad: number;
  maxContinuousPlayMinutesForAnySquad: number;
  minRestBetweenOwnMatchesMinutes: number;
  maxRestBetweenOwnMatchesMinutes: number;
  avgRestBetweenOwnMatchesMinutes: number;
  typicalNaturalRestMinutes: number;
  squadsWithBackToBackCount: number;
  perSquad: SquadRestSummary[];
}

/**
 * Computes per-squad consecutive match streaks and natural rotation rest intervals
 * without modifying scheduling defaults or introducing separate intensity logic.
 */
export function computeSquadRestMetrics(plan: SessionPlanResult): SessionRestMetrics {
  const orderedMatches = [...(plan.matches || [])].sort((a, b) => a.order - b.order);
  const squads = plan.squads || [];
  const hasNaturalSquadRotation = (plan.metrics?.squadCount ?? squads.length) >= 3;

  const restSamples: number[] = [];
  const perSquad: SquadRestSummary[] = squads.map((squad) => {
    const squadMatches: Array<{ idx: number; start: number; end: number; dur: number }> = [];

    orderedMatches.forEach((m, idx) => {
      const homeResolved =
        m.home.kind === "squad" && typeof m.home.squadIndex === "number"
          ? m.home.squadIndex
          : m.candidateHomeSquadIndices.length === 1
            ? m.candidateHomeSquadIndices[0]
            : null;
      const awayResolved =
        m.away.kind === "squad" && typeof m.away.squadIndex === "number"
          ? m.away.squadIndex
          : m.candidateAwaySquadIndices.length === 1
            ? m.candidateAwaySquadIndices[0]
            : null;

      if (homeResolved === squad.squadIndex || awayResolved === squad.squadIndex) {
        squadMatches.push({
          idx,
          start: m.startOffsetMinutes,
          end: m.endOffsetMinutes,
          dur: m.durationMinutes,
        });
      }
    });

    let maxConsecutive = 0;
    let maxContinuousMinutes = 0;
    let curConsecutive = 0;
    let curContinuousMinutes = 0;
    const squadRestGaps: number[] = [];

    for (let i = 0; i < squadMatches.length; i++) {
      const cur = squadMatches[i];
      if (i === 0) {
        curConsecutive = 1;
        curContinuousMinutes = cur.dur;
      } else {
        const prev = squadMatches[i - 1];
        const hasMatchInBetween = cur.idx - prev.idx > 1;
        const hasLongBreakInBetween = (plan.breaks || []).some(
          (b) => b.startOffsetMinutes >= prev.end && b.endOffsetMinutes <= cur.start && b.durationMinutes >= 5
        );

        if (!hasMatchInBetween && !hasLongBreakInBetween) {
          curConsecutive += 1;
          curContinuousMinutes += cur.dur;
        } else {
          curConsecutive = 1;
          curContinuousMinutes = cur.dur;
        }

        if (hasMatchInBetween) {
          const restMinutes = Math.max(0, Math.round(cur.start - prev.end));
          squadRestGaps.push(restMinutes);
          restSamples.push(restMinutes);
        } else {
          // Include all consecutive own-match intervals (incl. back-to-back transition/break gap)
          const gapMinutes = Math.max(0, Math.round(cur.start - prev.end));
          squadRestGaps.push(gapMinutes);
          restSamples.push(gapMinutes);
        }
      }

      if (curConsecutive > maxConsecutive) {
        maxConsecutive = curConsecutive;
      }
      if (curContinuousMinutes > maxContinuousMinutes) {
        maxContinuousMinutes = curContinuousMinutes;
      }
    }

    const avgRest =
      squadRestGaps.length > 0
        ? Math.round(squadRestGaps.reduce((s, v) => s + v, 0) / squadRestGaps.length)
        : 0;

    return {
      squadIndex: squad.squadIndex,
      squadName: squad.name,
      maxConsecutiveMatches: maxConsecutive,
      maxContinuousPlayMinutes: maxContinuousMinutes,
      avgRestBetweenOwnMatchesMinutes: avgRest,
    };
  });

  const maxConsecutiveMatchesForAnySquad = perSquad.reduce(
    (max, s) => Math.max(max, s.maxConsecutiveMatches),
    0
  );
  const maxContinuousPlayMinutesForAnySquad = perSquad.reduce(
    (max, s) => Math.max(max, s.maxContinuousPlayMinutes),
    0
  );
  const avgRestBetweenOwnMatchesMinutes =
    hasNaturalSquadRotation && restSamples.length > 0
      ? Math.round(restSamples.reduce((s, v) => s + v, 0) / restSamples.length)
      : 0;
  const minRestBetweenOwnMatchesMinutes =
    hasNaturalSquadRotation && restSamples.length > 0 ? Math.min(...restSamples) : 0;
  const maxRestBetweenOwnMatchesMinutes =
    hasNaturalSquadRotation && restSamples.length > 0 ? Math.max(...restSamples) : 0;
  const squadsWithBackToBackCount = perSquad.filter((s) => s.maxConsecutiveMatches > 1).length;

  return {
    hasNaturalSquadRotation,
    maxConsecutiveMatchesForAnySquad,
    maxContinuousPlayMinutesForAnySquad,
    minRestBetweenOwnMatchesMinutes,
    maxRestBetweenOwnMatchesMinutes,
    avgRestBetweenOwnMatchesMinutes,
    typicalNaturalRestMinutes: avgRestBetweenOwnMatchesMinutes,
    squadsWithBackToBackCount,
    perSquad,
  };
}
