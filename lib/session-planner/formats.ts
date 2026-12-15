import { pickMapAndModeForMatch } from "./catalog";
import type {
  MatchParticipantRef,
  MatchScheduleDraft,
  PlannerSquad,
  TacticalArenaCatalog,
  TournamentFormat,
  ValidationIssue,
} from "./types";

export interface FormatGenerationOptions {
  format: TournamentFormat;
  squads: PlannerSquad[];
  matchDurationMinutes: number;
  catalog: TacticalArenaCatalog;
  preferredMapId?: string;
  secondSeriesMapId?: string;
  preferredGameModeId?: string;
  targetRoundsPerSquad?: number;
  groupCount?: number;
  includeThirdPlace?: boolean;
  duelMatchCount?: number;
  allowOptionalBonuses?: boolean;
}

export interface FormatGenerationResult {
  matches: MatchScheduleDraft[];
  squadGroups: Record<number, string>;
  issues: ValidationIssue[];
  suggestedAlternatives: string[];
  isValid: boolean;
}

function makeSquadRef(squad: PlannerSquad): MatchParticipantRef {
  return {
    kind: "squad",
    squadIndex: squad.squadIndex,
    label: squad.name,
  };
}

function buildRoundRobinPairings(squadIndices: number[]): Array<Array<[number, number]>> {
  const n = squadIndices.length;
  if (n < 2) return [];

  // Special canonical round ordering for 4 squads matching Scenario B & Justering 4:
  // Round 1: 0v1, 2v3; Round 2: 0v2, 1v3; Round 3: 0v3, 1v2
  if (n === 4) {
    return [
      [
        [squadIndices[0], squadIndices[1]],
        [squadIndices[2], squadIndices[3]],
      ],
      [
        [squadIndices[0], squadIndices[2]],
        [squadIndices[1], squadIndices[3]],
      ],
      [
        [squadIndices[0], squadIndices[3]],
        [squadIndices[1], squadIndices[2]],
      ],
    ];
  }

  // Standard circle method (Berger rotation)
  const list = [...squadIndices];
  const hasBye = list.length % 2 === 1;
  if (hasBye) list.push(-1);

  const m = list.length;
  const totalRounds = m - 1;
  const rounds: Array<Array<[number, number]>> = [];

  for (let r = 0; r < totalRounds; r++) {
    const roundPairs: Array<[number, number]> = [];
    for (let i = 0; i < m / 2; i++) {
      const a = list[i];
      const b = list[m - 1 - i];
      if (a !== -1 && b !== -1) {
        roundPairs.push(r % 2 === 0 ? [a, b] : [b, a]);
      }
    }
    rounds.push(roundPairs);

    // Rotate everything except index 0
    const fixed = list[0];
    const last = list[m - 1];
    const middle = list.slice(1, m - 1);
    list.splice(0, list.length, fixed, last, ...middle);
  }

  return rounds;
}

/**
 * Generates an equitable regular match set where every squad gets exact `roundsPerSquad` matches
 * when mathematically feasible (`squadCount >= 4`, `(squadCount * roundsPerSquad) % 2 === 0`).
 */
function buildRegularReducedRounds(
  squadIndices: number[],
  roundsPerSquad: number
): Array<[number, number]> {
  const n = squadIndices.length;
  if (n % 2 === 0) {
    const allRounds = buildRoundRobinPairings(squadIndices);
    const chosen = allRounds.slice(0, roundsPerSquad);
    return chosen.flat();
  }

  // n is odd, roundsPerSquad must be even (2 * k)
  const k = Math.floor(roundsPerSquad / 2);
  const edges: Array<[number, number]> = [];
  for (let step = 1; step <= k; step++) {
    // Walk through cycle in interleaved steps to avoid back-to-back matches when possible
    const visited = new Set<string>();
    for (let start = 0; start < n; start++) {
      const a = squadIndices[start];
      const b = squadIndices[(start + step) % n];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!visited.has(key)) {
        visited.add(key);
        edges.push([a, b]);
      }
    }
  }

  // Reorder edges greedily so consecutive matches don't reuse the same squad back-to-back
  const remaining = [...edges];
  const ordered: Array<[number, number]> = [];
  let lastPair: [number, number] | null = null;

  while (remaining.length > 0) {
    let pickIdx = remaining.findIndex(
      ([a, b]) => !lastPair || (a !== lastPair[0] && a !== lastPair[1] && b !== lastPair[0] && b !== lastPair[1])
    );
    if (pickIdx === -1) pickIdx = 0;
    const [picked] = remaining.splice(pickIdx, 1);
    ordered.push(picked);
    lastPair = picked;
  }

  return ordered;
}

function partitionIntoGroups(
  squads: PlannerSquad[],
  requestedGroupCount?: number
): Array<{ groupId: string; label: string; squads: PlannerSquad[] }> {
  const n = squads.length;
  const maxGroups = Math.max(2, Math.floor(n / 2));
  const rawCount = requestedGroupCount ?? (n >= 12 ? Math.min(4, Math.floor(n / 3)) : 2);
  const groupCount = Math.min(maxGroups, Math.max(2, rawCount));

  const groups: Array<{ groupId: string; label: string; squads: PlannerSquad[] }> = Array.from(
    { length: groupCount },
    (_, idx) => ({
      groupId: `G${idx + 1}`,
      label: `Pulje ${String.fromCharCode(65 + idx)}`,
      squads: [],
    })
  );

  squads.forEach((sq, idx) => {
    groups[idx % groupCount].squads.push(sq);
  });

  return groups;
}

export function generateTournamentMatches(options: FormatGenerationOptions): FormatGenerationResult {
  const {
    format,
    squads,
    matchDurationMinutes,
    catalog,
    preferredMapId,
    secondSeriesMapId,
    preferredGameModeId,
    targetRoundsPerSquad,
    groupCount,
    includeThirdPlace = true,
    duelMatchCount = 4,
    allowOptionalBonuses = true,
  } = options;

  const issues: ValidationIssue[] = [];
  const suggestedAlternatives: string[] = [];
  const squadGroups: Record<number, string> = {};
  const matches: MatchScheduleDraft[] = [];

  if (squads.length < 2) {
    issues.push({
      severity: "error",
      code: "TOO_FEW_SQUADS",
      message: "Turneringsplanen krever minst 2 lag.",
    });
    return { matches, squadGroups, issues, suggestedAlternatives, isValid: false };
  }

  const assignMapAndMode = (
    idx: number,
    overrideMapId?: string,
    homeActiveCount?: number,
    awayActiveCount?: number
  ) => {
    const { map, gameMode } = pickMapAndModeForMatch(catalog, idx, {
      preferredMapId: overrideMapId || preferredMapId,
      preferredGameModeId,
      competitiveOnly: true,
      homeActiveCount,
      awayActiveCount,
    });
    return {
      mapId: map?.id,
      mapName: map?.name,
      gameModeId: gameMode?.id,
      gameModeName: gameMode?.name,
      gameModeCategory: gameMode?.category,
    };
  };

  const pushMatch = (
    draft: Omit<
      MatchScheduleDraft,
      "order" | "mapId" | "mapName" | "gameModeId" | "gameModeName" | "gameModeCategory"
    >,
    overrideMapId?: string
  ) => {
    const idx = matches.length;
    const hCount =
      typeof draft.home.squadIndex === "number"
        ? Math.min(5, squads[draft.home.squadIndex]?.playerIds.length ?? 0)
        : undefined;
    const aCount =
      typeof draft.away.squadIndex === "number"
        ? Math.min(5, squads[draft.away.squadIndex]?.playerIds.length ?? 0)
        : undefined;
    const mapAndMode = assignMapAndMode(idx, overrideMapId, hCount, aCount);
    matches.push({
      ...draft,
      order: idx + 1,
      ...mapAndMode,
    });
  };

  if (format === "fixed_duel") {
    if (squads.length !== 2) {
      issues.push({
        severity: "warning",
        code: "FIXED_DUEL_NEEDS_TWO_SQUADS",
        message: `Fast lagduell bruker de to første lagene, men bookingen har ${squads.length} lag. Vurder Alle mot alle eller Redusert serie.`,
      });
    }
    const rounds = Math.max(1, Math.min(12, Math.round(duelMatchCount)));
    for (let i = 0; i < rounds; i++) {
      const home = i % 2 === 0 ? squads[0] : squads[1];
      const away = i % 2 === 0 ? squads[1] : squads[0];
      pushMatch({
        id: `m_duel_${i + 1}`,
        stage: "regular",
        title: `Kamp ${i + 1}`,
        home: makeSquadRef(home),
        away: makeSquadRef(away),
        durationMinutes: matchDurationMinutes,
        dependsOnMatchIds: [],
        isMandatory: true,
      });
    }
    return { matches, squadGroups, issues, suggestedAlternatives, isValid: true };
  }

  if (format === "round_robin" || format === "double_round_robin") {
    const rounds = buildRoundRobinPairings(squads.map((s) => s.squadIndex));
    const cycles = format === "double_round_robin" ? 2 : 1;

    for (let c = 0; c < cycles; c++) {
      const cycleMapId =
        c === 1 && cycles > 1 && secondSeriesMapId ? secondSeriesMapId : preferredMapId;
      rounds.forEach((roundPairs, rIdx) => {
        roundPairs.forEach(([aIdx, bIdx]) => {
          const home = c % 2 === 0 ? squads[aIdx] : squads[bIdx];
          const away = c % 2 === 0 ? squads[bIdx] : squads[aIdx];
          pushMatch(
            {
              id: `m_rr_c${c + 1}_r${rIdx + 1}_${home.squadIndex}v${away.squadIndex}`,
              stage: "regular",
              title:
                cycles > 1
                  ? `Runde ${rIdx + 1} (${c === 0 ? "1. møte" : "retur"})`
                  : `Runde ${rIdx + 1}`,
              home: makeSquadRef(home),
              away: makeSquadRef(away),
              durationMinutes: matchDurationMinutes,
              dependsOnMatchIds: [],
              isMandatory: true,
            },
            cycleMapId
          );
        });
      });
    }

    return { matches, squadGroups, issues, suggestedAlternatives, isValid: true };
  }

  if (format === "reduced_round_robin") {
    const n = squads.length;
    const requestedR = targetRoundsPerSquad ?? Math.min(n - 1, 2);

    if (n < 4) {
      issues.push({
        severity: "error",
        code: "REDUCED_RR_MIN_4_SQUADS",
        message: "Redusert serie krever minst 4 lag. Bruk Alle mot alle eller Dobbel serie for 2–3 lag.",
      });
      suggestedAlternatives.push("Alle mot alle");
      suggestedAlternatives.push("Dobbel serie");
      return { matches, squadGroups, issues, suggestedAlternatives, isValid: false };
    }

    if (requestedR < 1 || requestedR >= n) {
      issues.push({
        severity: "error",
        code: "REDUCED_RR_INVALID_ROUNDS",
        message: `Ønsket antall kamper per lag (${requestedR}) må være mellom 1 og ${n - 1} for ${n} lag.`,
      });
      suggestedAlternatives.push(`Redusert serie med ${Math.max(1, Math.min(n - 1, 2))} kamper per lag`);
      suggestedAlternatives.push("Alle mot alle");
      return { matches, squadGroups, issues, suggestedAlternatives, isValid: false };
    }

    if ((n * requestedR) % 2 !== 0) {
      const lower = Math.max(1, requestedR - 1);
      const upper = Math.min(n - 1, requestedR + 1);
      issues.push({
        severity: "error",
        code: "UNFAIR_REDUCED_ROUND_ROBIN",
        message: `Med ${n} lag kan ikke alle lag få nøyaktig ${requestedR} kamper fordi ${n} × ${requestedR} = ${n * requestedR} ikke er et partall.`,
      });
      if (lower >= 1 && (n * lower) % 2 === 0) {
        suggestedAlternatives.push(`${lower} kamper per lag (${(n * lower) / 2} kamper totalt)`);
      }
      if (upper < n && (n * upper) % 2 === 0) {
        suggestedAlternatives.push(`${upper} kamper per lag (${(n * upper) / 2} kamper totalt)`);
      }
      suggestedAlternatives.push(`Alle mot alle (${n - 1} kamper per lag)`);
      return { matches, squadGroups, issues, suggestedAlternatives, isValid: false };
    }

    const pairs = buildRegularReducedRounds(
      squads.map((s) => s.squadIndex),
      requestedR
    );
    pairs.forEach(([aIdx, bIdx], idx) => {
      const home = squads[aIdx];
      const away = squads[bIdx];
      pushMatch({
        id: `m_rrr_${idx + 1}_${home.squadIndex}v${away.squadIndex}`,
        stage: "regular",
        title: `Kamp ${idx + 1}`,
        home: makeSquadRef(home),
        away: makeSquadRef(away),
        durationMinutes: matchDurationMinutes,
        dependsOnMatchIds: [],
        isMandatory: true,
      });
    });

    return { matches, squadGroups, issues, suggestedAlternatives, isValid: true };
  }

  if (format === "group_stage" || format === "group_stage_finals") {
    if (squads.length < 4) {
      issues.push({
        severity: "error",
        code: "GROUP_STAGE_MIN_4_SQUADS",
        message: "Puljespill krever minst 4 lag (minst 2 lag per pulje).",
      });
      suggestedAlternatives.push("Alle mot alle");
      return { matches, squadGroups, issues, suggestedAlternatives, isValid: false };
    }

    const groups = partitionIntoGroups(squads, groupCount);
    const groupMatchIdsByGroup = new Map<string, string[]>();
    const groupRoundsByGroup = new Map<string, Array<Array<[number, number]>>>();

    groups.forEach((g) => {
      g.squads.forEach((sq) => {
        squadGroups[sq.squadIndex] = g.groupId;
      });
      groupRoundsByGroup.set(
        g.groupId,
        buildRoundRobinPairings(g.squads.map((s) => s.squadIndex))
      );
      groupMatchIdsByGroup.set(g.groupId, []);
    });

    // Interleave rounds across groups (Group A R1, Group B R1, Group A R2...) for natural rest
    const maxRounds = Math.max(
      ...Array.from(groupRoundsByGroup.values()).map((r) => r.length)
    );
    for (let r = 0; r < maxRounds; r++) {
      for (const g of groups) {
        const roundPairs = groupRoundsByGroup.get(g.groupId)?.[r] || [];
        for (const [aIdx, bIdx] of roundPairs) {
          const id = `m_${g.groupId}_r${r + 1}_${aIdx}v${bIdx}`;
          groupMatchIdsByGroup.get(g.groupId)!.push(id);
          pushMatch({
            id,
            stage: "group",
            groupId: g.groupId,
            title: `${g.label} · Runde ${r + 1}`,
            home: makeSquadRef(squads[aIdx]),
            away: makeSquadRef(squads[bIdx]),
            durationMinutes: matchDurationMinutes,
            dependsOnMatchIds: [],
            isMandatory: true,
          });
        }
      }
    }

    if (format === "group_stage_finals") {
      if (groups.length === 2) {
        const g1 = groups[0];
        const g2 = groups[1];
        const allGroupDeps = [
          ...(groupMatchIdsByGroup.get(g1.groupId) || []),
          ...(groupMatchIdsByGroup.get(g2.groupId) || []),
        ];

        if (includeThirdPlace && g1.squads.length >= 2 && g2.squads.length >= 2) {
          pushMatch({
            id: "m_bronze_final",
            stage: "third_place",
            title: "Bronsefinale",
            home: {
              kind: "placement",
              groupId: g1.groupId,
              place: 2,
              label: `Nr. 2 ${g1.label}`,
            },
            away: {
              kind: "placement",
              groupId: g2.groupId,
              place: 2,
              label: `Nr. 2 ${g2.label}`,
            },
            durationMinutes: matchDurationMinutes,
            dependsOnMatchIds: allGroupDeps,
            isMandatory: !allowOptionalBonuses ? true : false,
          });
        }

        pushMatch({
          id: "m_grand_final",
          stage: "final",
          title: "Finale",
          home: {
            kind: "placement",
            groupId: g1.groupId,
            place: 1,
            label: `Vinner ${g1.label}`,
          },
          away: {
            kind: "placement",
            groupId: g2.groupId,
            place: 1,
            label: `Vinner ${g2.label}`,
          },
          durationMinutes: matchDurationMinutes,
          dependsOnMatchIds: allGroupDeps,
          isMandatory: !allowOptionalBonuses ? true : false,
        });
      } else {
        // 3 or 4 groups: Top 4 qualify for Semifinals + Bronze + Final
        const allGroupDeps = Array.from(groupMatchIdsByGroup.values()).flat();
        const semi1Id = "m_semifinal_1";
        const semi2Id = "m_semifinal_2";

        pushMatch({
          id: semi1Id,
          stage: "semifinal",
          title: "Semifinale 1",
          home: {
            kind: "placement",
            groupId: groups[0].groupId,
            place: 1,
            label: `Vinner ${groups[0].label}`,
          },
          away: {
            kind: "placement",
            groupId: groups[1].groupId,
            place: 1,
            label: `Vinner ${groups[1].label}`,
          },
          durationMinutes: matchDurationMinutes,
          dependsOnMatchIds: allGroupDeps,
          isMandatory: !allowOptionalBonuses ? true : false,
        });

        const semi2HomeGroup = groups[2] || groups[0];
        const semi2AwayGroup = groups[3] || groups[1];
        const semi2HomePlace = groups[2] ? 1 : 2;
        const semi2AwayPlace = groups[3] ? 1 : 2;

        pushMatch({
          id: semi2Id,
          stage: "semifinal",
          title: "Semifinale 2",
          home: {
            kind: "placement",
            groupId: semi2HomeGroup.groupId,
            place: semi2HomePlace,
            label: `${semi2HomePlace === 1 ? "Vinner" : "Nr. 2"} ${semi2HomeGroup.label}`,
          },
          away: {
            kind: "placement",
            groupId: semi2AwayGroup.groupId,
            place: semi2AwayPlace,
            label: `${semi2AwayPlace === 1 ? "Vinner" : "Nr. 2"} ${semi2AwayGroup.label}`,
          },
          durationMinutes: matchDurationMinutes,
          dependsOnMatchIds: allGroupDeps,
          isMandatory: !allowOptionalBonuses ? true : false,
        });

        if (includeThirdPlace) {
          pushMatch({
            id: "m_bronze_final",
            stage: "third_place",
            title: "Bronsefinale",
            home: {
              kind: "loser",
              sourceMatchId: semi1Id,
              label: "Taper SF1",
            },
            away: {
              kind: "loser",
              sourceMatchId: semi2Id,
              label: "Taper SF2",
            },
            durationMinutes: matchDurationMinutes,
            dependsOnMatchIds: [semi1Id, semi2Id],
            isMandatory: !allowOptionalBonuses ? true : false,
          });
        }

        pushMatch({
          id: "m_grand_final",
          stage: "final",
          title: "Finale",
          home: {
            kind: "winner",
            sourceMatchId: semi1Id,
            label: "Vinner SF1",
          },
          away: {
            kind: "winner",
            sourceMatchId: semi2Id,
            label: "Vinner SF2",
          },
          durationMinutes: matchDurationMinutes,
          dependsOnMatchIds: [semi1Id, semi2Id],
          isMandatory: !allowOptionalBonuses ? true : false,
        });
      }
    }

    return { matches, squadGroups, issues, suggestedAlternatives, isValid: true };
  }

  // knockout_placement: Clean placement cup (supports 4..20 squads via opening pairs + bracket/placement)
  if (squads.length < 4) {
    issues.push({
      severity: "error",
      code: "KNOCKOUT_MIN_4_SQUADS",
      message: "Sluttspill med plasseringskamper krever minst 4 lag.",
    });
    suggestedAlternatives.push("Alle mot alle");
    return { matches, squadGroups, issues, suggestedAlternatives, isValid: false };
  }

  // Pair squads cleanly in opening round (if odd squad count, last squad receives bye to placement/next round)
  const openingMatchIds: string[] = [];
  const openingPairCount = Math.floor(squads.length / 2);
  for (let p = 0; p < openingPairCount; p++) {
    const home = squads[p * 2];
    const away = squads[p * 2 + 1];
    const id = `m_ko_r1_${p + 1}`;
    openingMatchIds.push(id);
    pushMatch({
      id,
      stage: openingPairCount === 2 ? "semifinal" : "placement",
      title: openingPairCount === 2 ? `Semifinale ${p + 1}` : `Åpningskamp ${p + 1}`,
      home: makeSquadRef(home),
      away: makeSquadRef(away),
      durationMinutes: matchDurationMinutes,
      dependsOnMatchIds: [],
      isMandatory: true,
    });
  }

  if (openingMatchIds.length === 2) {
    // Classic 4-team (or 5-team with 1 bye) bracket: 2 semis + optional bronze + final
    const sf1 = openingMatchIds[0];
    const sf2 = openingMatchIds[1];
    if (includeThirdPlace) {
      pushMatch({
        id: "m_ko_third_place",
        stage: "third_place",
        title: "Plasseringskamp (3. plass)",
        home: { kind: "loser", sourceMatchId: sf1, label: "Taper kamp 1" },
        away: { kind: "loser", sourceMatchId: sf2, label: "Taper kamp 2" },
        durationMinutes: matchDurationMinutes,
        dependsOnMatchIds: [sf1, sf2],
        isMandatory: true,
      });
    }
    pushMatch({
      id: "m_ko_final",
      stage: "final",
      title: "Finale",
      home: { kind: "winner", sourceMatchId: sf1, label: "Vinner kamp 1" },
      away: { kind: "winner", sourceMatchId: sf2, label: "Vinner kamp 2" },
      durationMinutes: matchDurationMinutes,
      dependsOnMatchIds: [sf1, sf2],
      isMandatory: true,
    });
  } else {
    // 6..20 squads: Winners advance pairwise + losers play pairwise placement matches
    const semifinalIds: string[] = [];
    for (let i = 0; i + 1 < openingMatchIds.length; i += 2) {
      const mA = openingMatchIds[i];
      const mB = openingMatchIds[i + 1];
      const loserId = `m_ko_place_${i / 2 + 1}`;
      pushMatch({
        id: loserId,
        stage: "placement",
        title: `Plasseringskamp ${i / 2 + 1}`,
        home: { kind: "loser", sourceMatchId: mA, label: `Taper åpningskamp ${i + 1}` },
        away: { kind: "loser", sourceMatchId: mB, label: `Taper åpningskamp ${i + 2}` },
        durationMinutes: matchDurationMinutes,
        dependsOnMatchIds: [mA, mB],
        isMandatory: !allowOptionalBonuses ? true : false,
      });

      const winId = `m_ko_adv_${i / 2 + 1}`;
      semifinalIds.push(winId);
      pushMatch({
        id: winId,
        stage: openingMatchIds.length === 4 ? "semifinal" : "placement",
        title: openingMatchIds.length === 4 ? `Semifinale ${i / 2 + 1}` : `Hovedrunde ${i / 2 + 1}`,
        home: { kind: "winner", sourceMatchId: mA, label: `Vinner åpningskamp ${i + 1}` },
        away: { kind: "winner", sourceMatchId: mB, label: `Vinner åpningskamp ${i + 2}` },
        durationMinutes: matchDurationMinutes,
        dependsOnMatchIds: [mA, mB],
        isMandatory: true,
      });
    }

    if (semifinalIds.length >= 2) {
      const topA = semifinalIds[0];
      const topB = semifinalIds[1];
      if (includeThirdPlace) {
        pushMatch({
          id: "m_ko_third_place",
          stage: "third_place",
          title: "Bronsefinale",
          home: { kind: "loser", sourceMatchId: topA, label: "Taper SF1" },
          away: { kind: "loser", sourceMatchId: topB, label: "Taper SF2" },
          durationMinutes: matchDurationMinutes,
          dependsOnMatchIds: [topA, topB],
          isMandatory: !allowOptionalBonuses ? true : false,
        });
      }
      pushMatch({
        id: "m_ko_final",
        stage: "final",
        title: "Finale",
        home: { kind: "winner", sourceMatchId: topA, label: "Vinner SF1" },
        away: { kind: "winner", sourceMatchId: topB, label: "Vinner SF2" },
        durationMinutes: matchDurationMinutes,
        dependsOnMatchIds: [topA, topB],
        isMandatory: !allowOptionalBonuses ? true : false,
      });
    }
  }

  return { matches, squadGroups, issues, suggestedAlternatives, isValid: true };
}
