import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_HEADSETS,
  buildTacticalArenaExportJson,
  buildTacticalArenaExportResult,
  compactPlayerNamesAndTeams,
  createDefaultPlayerTeams,
  migratePlayerTeamsToStableIds,
  togglePlayerHeadsetOverride,
} from "../lib/tactical-arena.ts";
import {
  buildSessionPlan,
  buildSourceSnapshot,
  computeSourceFingerprint,
  computeSquadRestMetrics,
  DEFAULT_TACTICAL_ARENA_CATALOG,
  diffSourceSnapshots,
  findFixedHeadsetConflicts,
  generateSessionProposals,
  normalizeTacticalCatalog,
  resolveDynamicPlayoffsInPlan,
  revalidateSessionPlan,
  SESSION_PLANNER_DEFAULTS,
  validateTacticalCatalog,
} from "../lib/session-planner/index.ts";

function makePlayers(count, squadCount, customAssignments) {
  const names = Array.from({ length: count }, (_, i) => `Spiller ${i + 1}`);
  const base = createDefaultPlayerTeams(count, squadCount);
  const teams = migratePlayerTeamsToStableIds(
    {
      ...base,
      ...(customAssignments ? { assignments: customAssignments } : {}),
    },
    count
  );
  return { names, teams };
}

function assertNoSimultaneousHeadsetConflicts(plan) {
  for (const m of plan.matches) {
    if (m.isDynamicPlayoff) continue;
    const seen = new Map();
    const activeIds = [...m.homeActivePlayerIds, ...m.awayActivePlayerIds];
    for (const pid of activeIds) {
      const hs = m.headsetAssignments[pid];
      assert.ok(hs, `Expected headset assignment for player ${pid} in match ${m.id}`);
      assert.equal(
        seen.has(hs),
        false,
        `Duplicate headset ${hs} in match ${m.id} (${seen.get(hs)} vs ${pid})`
      );
      seen.set(hs, pid);
    }
    assert.ok(
      m.homeActivePlayerIds.length <= SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH,
      `Home active count ${m.homeActivePlayerIds.length} exceeds 5 in ${m.id}`
    );
    assert.ok(
      m.awayActivePlayerIds.length <= SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH,
      `Away active count ${m.awayActivePlayerIds.length} exceeds 5 in ${m.id}`
    );
    assert.ok(
      activeIds.length <= Math.min(plan.metrics.activeHeadsetCount, 10),
      `Total active ${activeIds.length} exceeds concurrent limit in ${m.id}`
    );
  }
}

describe("Session Planner Fase 1 – Regresjonsscenarier og kjernefunksjoner", () => {
  it("Scenario A: 9 deltakere, 3 lag à 3, 9 headset, 90 min, double_round_robin (6×8 min)", () => {
    const { names, teams } = makePlayers(9, 3, [0, 0, 0, 1, 1, 1, 2, 2, 2]);
    const plan = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      disabledHeadsets: ["VR10"],
      bookingDurationMinutes: 90,
      bookingStartTime: "18:00",
      format: "double_round_robin",
      matchDurationMinutes: 8,
    });

    assert.equal(plan.hasErrors, false, `Unexpected errors: ${plan.warnings.join("; ")}`);
    assert.equal(plan.matches.length, 6);
    assert.equal(plan.metrics.minPlayMinutes, 32);
    assert.equal(plan.metrics.maxPlayMinutes, 32);
    assert.equal(plan.metrics.avgPlayMinutes, 32);
    assert.equal(plan.metrics.headsetMetrics.fixedHeadsetPlayerCount, 9);
    assert.equal(plan.metrics.headsetMetrics.rotatingPlayerCount, 0);
    assert.ok(plan.metrics.estimatedEndOffsetMinutes <= 90);
    assertNoSimultaneousHeadsetConflicts(plan);

    for (const s of plan.playerSummaries) {
      assert.equal(s.guaranteedPlayMinutes, 32);
      assert.ok(s.fixedHeadset && s.fixedHeadset !== "VR10");
    }
  });

  it("Scenario B: 14 deltakere, 4 lag (3/3/4/4), 9 headset, 90 min, reduced_round_robin med delte faste headset", () => {
    // Squads: 0=3, 1=3, 2=4, 3=4
    const assignments = [0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3];
    const { names, teams } = makePlayers(14, 4, assignments);
    const plan = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      disabledHeadsets: ["VR8"],
      bookingDurationMinutes: 90,
      format: "reduced_round_robin",
      matchDurationMinutes: 10,
      targetRoundsPerSquad: 2,
    });

    assert.equal(plan.hasErrors, false, `Unexpected errors: ${plan.warnings.join("; ")}`);
    assert.equal(plan.matches.length, 4);
    assert.equal(plan.metrics.minPlayMinutes, 20);
    assert.equal(plan.metrics.maxPlayMinutes, 20);
    assert.equal(plan.metrics.headsetMetrics.fixedHeadsetPlayerCount, 14);
    assert.equal(plan.metrics.headsetMetrics.rotatingPlayerCount, 0);
    assert.equal(plan.metrics.headsetMetrics.xrcadeManualAssignmentsCount, 0);
    assert.ok(plan.metrics.estimatedEndOffsetMinutes <= 90);
    assertNoSimultaneousHeadsetConflicts(plan);

    // JSON export emits preferredHeadset for all 14 (with non-conflicting duplicates!) and omits VR8
    const exported = buildTacticalArenaExportJson(names, teams, ["VR8"], {
      sessionPlan: {
        isStale: false,
        hasErrors: plan.hasErrors,
        warnings: plan.warnings,
        players: plan.playerSummaries,
      },
    });
    assert.equal(exported.length, 14);
    const headsets = exported.map((p) => p.preferredHeadset);
    assert.ok(headsets.every((h) => typeof h === "string" && h !== "VR8"));
    assert.ok(new Set(headsets).size <= 9, "Should use at most 9 distinct headsets");
    assert.ok(new Set(headsets).size < 14, "Must allow duplicate preferredHeadset across non-overlapping matches");
  });

  it("Scenario C: 20 deltakere, 4 lag à 5, 10 headset, 180 min, full Round Robin (6×10 min)", () => {
    const { names, teams } = makePlayers(20, 4);
    const plan = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      disabledHeadsets: [],
      bookingDurationMinutes: 180,
      format: "round_robin",
      matchDurationMinutes: 10,
    });

    assert.equal(plan.hasErrors, false, `Unexpected errors: ${plan.warnings.join("; ")}`);
    assert.equal(plan.matches.length, 6);
    assert.equal(plan.metrics.minPlayMinutes, 30);
    assert.equal(plan.metrics.maxPlayMinutes, 30);
    assert.equal(plan.metrics.headsetMetrics.uniqueHeadsetsInUseCount, 10);
    assert.equal(plan.metrics.headsetMetrics.reserveHeadsetCount, 0);
    assert.ok(plan.metrics.headsetMetrics.rotatingPlayerCount > 0);
    assertNoSimultaneousHeadsetConflicts(plan);
  });

  it("Scenario D: 30 deltakere, 6 lag à 5, 10 headset, 180 min, Group Stage + Finals med dynamisk sluttspill", () => {
    const { names, teams } = makePlayers(30, 6);
    const plan = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      disabledHeadsets: [],
      bookingDurationMinutes: 180,
      format: "group_stage_finals",
      matchDurationMinutes: 10,
      groupCount: 2,
      includeThirdPlace: true,
    });

    assert.equal(plan.hasErrors, false, `Unexpected errors: ${plan.warnings.join("; ")}`);
    assert.equal(plan.matches.length, 8); // 6 group matches + bronze + final
    assert.equal(plan.metrics.minPlayMinutes, 20);
    // Bronze Final & Grand Final are mutually exclusive: max extra = 10 min => potentialMax = 30 min
    assert.equal(plan.metrics.potentialMaxPlayMinutes, 30);

    const groupMatches = plan.matches.filter((m) => m.stage === "group");
    const playoffMatches = plan.matches.filter((m) => m.stage === "third_place" || m.stage === "final");
    assert.equal(groupMatches.length, 6);
    assert.equal(playoffMatches.length, 2);

    for (const pm of playoffMatches) {
      assert.equal(pm.isDynamicPlayoff, true);
      assert.equal(pm.requiresLiveHeadsetReassignment, true);
      assert.deepEqual(pm.headsetAssignments, {});
    }
    assertNoSimultaneousHeadsetConflicts(plan);
  });

  it("Scenario E: 9 deltakere, 2 lag (4/5), 9 headset, ingen innbyttere og 50 min spilletid", () => {
    const assignments = [0, 0, 0, 0, 1, 1, 1, 1, 1];
    const { names, teams } = makePlayers(9, 2, assignments);
    const plan = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      disabledHeadsets: ["VR10"],
      bookingDurationMinutes: 120,
      format: "fixed_duel",
      matchDurationMinutes: 10,
      duelMatchCount: 5,
    });

    assert.equal(plan.hasErrors, false, `Unexpected errors: ${plan.warnings.join("; ")}`);
    assert.equal(plan.matches.length, 5);
    assert.equal(plan.metrics.minPlayMinutes, 50);
    assert.equal(plan.metrics.maxPlayMinutes, 50);
    assert.equal(plan.metrics.headsetMetrics.fixedHeadsetPlayerCount, 9);
    assert.equal(plan.metrics.headsetMetrics.rotatingPlayerCount, 0);
    for (const s of plan.playerSummaries) {
      assert.equal(s.benchedMatchIds.length, 0);
    }
    assertNoSimultaneousHeadsetConflicts(plan);
  });

  it("Scenario F: Rullerende spiller med ulike headset per kamp utelater preferredHeadset og krever manuell XRcade-tildeling", () => {
    // 20 players in 4 squads of 5, 10 headsets, round robin => rotating players switch headsets across matches
    const { names, teams } = makePlayers(20, 4);
    const plan = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      bookingDurationMinutes: 180,
      format: "round_robin",
      matchDurationMinutes: 10,
    });

    const multiHeadsetPlayer = plan.playerSummaries.find(
      (s) => Object.keys(new Set(Object.values(s.perMatchHeadsets))).length >= 0 && new Set(Object.values(s.perMatchHeadsets)).size > 1
    );
    assert.ok(multiHeadsetPlayer, "Expected at least one rotating player using >1 headset across matches");
    assert.equal(multiHeadsetPlayer.fixedHeadset, null);
    assert.equal(multiHeadsetPlayer.isRotating, true);
    assert.equal(multiHeadsetPlayer.requiresManualXrcadeAssignment, true);

    // Ensure JSON omits preferredHeadset for rotating player and includes it for fixed players
    const exported = buildTacticalArenaExportJson(names, teams, [], {
      sessionPlan: {
        isStale: false,
        hasErrors: plan.hasErrors,
        warnings: plan.warnings,
        players: plan.playerSummaries,
      },
    });
    const exportedRotating = exported[multiHeadsetPlayer.playerIndex];
    assert.equal(Object.prototype.hasOwnProperty.call(exportedRotating, "preferredHeadset"), false);

    // Stale or erroneous plan must block silent export unless explicitly overridden
    const blockedRes = buildTacticalArenaExportResult(names, teams, [], {
      sessionPlan: {
        isStale: true,
        hasErrors: false,
        players: plan.playerSummaries,
      },
    });
    assert.equal(blockedRes.blocked, true);
    assert.throws(() =>
      buildTacticalArenaExportJson(names, teams, [], {
        sessionPlan: { isStale: true, hasErrors: false, players: plan.playerSummaries },
      })
    );
    const fallbackRes = buildTacticalArenaExportResult(names, teams, [], {
      sessionPlan: { isStale: true, hasErrors: false, players: plan.playerSummaries },
      allowFallbackOnInvalidPlan: true,
    });
    assert.equal(fallbackRes.blocked, false);
    assert.equal(fallbackRes.source, "legacy");
  });

  it("Scenario G: Delte headset som blir ugyldige når gamemaster legger inn møtekamp oppdages ved revalidering", () => {
    const assignments = [0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3];
    const base = makePlayers(14, 4, assignments);

    // 4 matches (0v1, 2v3, 0v2, 1v3) with 9 headsets (VR10 disabled): Squad 0 and Squad 3 never meet,
    // so players in Squad 0 and Squad 3 cleanly share the same fixed headset (e.g. VR1) in JSON!
    const plan1 = buildSessionPlan({
      playerNames: base.names,
      playerTeams: base.teams,
      disabledHeadsets: ["VR10"],
      bookingDurationMinutes: 120,
      format: "reduced_round_robin",
      matchDurationMinutes: 10,
      targetRoundsPerSquad: 2,
    });
    assert.equal(plan1.hasErrors, false);
    assert.equal(plan1.metrics.headsetMetrics.rotatingPlayerCount, 0);

    const fixedMap = {};
    for (const s of plan1.playerSummaries) {
      fixedMap[s.playerId] = s.fixedHeadset;
    }
    const sq0Player = plan1.playerSummaries.find((s) => s.squadIndex === 0);
    const sq3Shared = plan1.playerSummaries.find(
      (s) => s.squadIndex === 3 && s.fixedHeadset === sq0Player.fixedHeadset
    );
    assert.ok(sq3Shared, "Expected shared fixed headset between non-meeting Squad 0 and Squad 3");

    // Gamemaster adds a match where Squad 0 and Squad 3 meet
    const extraMatch = {
      ...plan1.matches[0],
      id: "m_extra_0v3",
      order: plan1.matches.length + 1,
      title: "Ekstrakamp Lag 1 vs Lag 4",
      home: { kind: "squad", squadIndex: 0, label: plan1.squads[0].name },
      away: { kind: "squad", squadIndex: 3, label: plan1.squads[3].name },
      homeActivePlayerIds: undefined,
      awayActivePlayerIds: undefined,
    };

    // 1) Old fixed assignments collide directly on shared headset before plan can be kept valid
    const priorConflicts = findFixedHeadsetConflicts({
      matches: [...plan1.matches, extraMatch],
      squads: plan1.squads,
      fixedHeadsetByPlayerId: fixedMap,
    });
    assert.ok(
      priorConflicts.some((i) => i.code === "EXISTING_HEADSET_CONFLICT" && i.severity === "error")
    );

    // 2) Revalidating re-solves cleanly across 9 headsets (now > 0 rotating because {0,2,3}=11 > 9),
    //    OR emits MANUAL_FIXED_HEADSET_CONFLICT if all 11 players in {0,2,3} are locked to fixed.
    const revalidated = revalidateSessionPlan(
      { ...plan1, matches: [...plan1.matches, extraMatch] },
      {
        playerNames: base.names,
        playerTeams: base.teams,
        disabledHeadsets: ["VR10"],
        bookingDurationMinutes: 120,
      }
    );
    assert.equal(revalidated.hasErrors, false);
    assert.ok(revalidated.metrics.headsetMetrics.rotatingPlayerCount > 0);
    assertNoSimultaneousHeadsetConflicts(revalidated);

    const allInTriangleLocked = {};
    plan1.players
      .filter((p) => p.squadIndex === 0 || p.squadIndex === 2 || p.squadIndex === 3)
      .forEach((p) => {
        allInTriangleLocked[p.playerId] = "fixed";
      });
    const conflictPlan = revalidateSessionPlan(
      { ...plan1, matches: [...plan1.matches, extraMatch] },
      {
        playerNames: base.names,
        playerTeams: { ...base.teams, headsetOverrides: allInTriangleLocked },
        disabledHeadsets: ["VR10"],
        bookingDurationMinutes: 120,
      }
    );
    assert.equal(conflictPlan.hasErrors, true);
    assert.ok(
      conflictPlan.issues.some((i) => i.code === "MANUAL_FIXED_HEADSET_CONFLICT" && i.severity === "error")
    );
  });

  it("Scenario I: 64 deltakere og opptil 20 lag håndteres raskt (< 100 ms) uten ugyldige planer", () => {
    const { names, teams } = makePlayers(64, 16);
    const t0 = performance.now();
    const proposals = generateSessionProposals({
      playerNames: names,
      playerCount: 64,
      playerTeams: teams,
      bookingDurationMinutes: 180,
      bookingStartTime: "16:00",
      minPlayTimeMinutes: 10,
    });
    const elapsedMs = performance.now() - t0;

    assert.ok(elapsedMs < 100, `Proposal generation for 64 players took ${elapsedMs.toFixed(1)} ms`);
    assert.ok(proposals.length >= 2);
    assert.equal(proposals[0].isRecommended, true);
    assert.equal(proposals[0].plan.hasErrors, false);
    assertNoSimultaneousHeadsetConflicts(proposals[0].plan);

    // Unrealistic requirement (64 players, 60 min each in 90 min) flags explicit errors
    const impossible = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      bookingDurationMinutes: 90,
      format: "group_stage_finals",
      matchDurationMinutes: 15,
      minPlayTimeMinutes: 60,
    });
    assert.equal(impossible.hasErrors, true);
    assert.ok(impossible.issues.some((i) => i.code === "BOOKING_TIME_EXCEEDED"));
  });

  it("Scenario J: Stabile playerIds bevarer manuelle headset-overstyringer ved navnebytte, omsortering og sourceSnapshot diff", () => {
    const names = ["Ola", "Kari", "Per", "Anne", "Lise", "Mads"];
    let teams = migratePlayerTeamsToStableIds(createDefaultPlayerTeams(6, 3), 6);
    const kariId = teams.playerIds[1];

    // Toggle Kari (index 1) to rotating via playerId
    const toggled = togglePlayerHeadsetOverride(teams, 1, names, [], 6);
    teams = toggled.playerTeams;
    assert.equal(teams.headsetOverrides[kariId], "rotating");

    // Simulate blank slot compaction removing index 0 (Ola left) -> Kari moves from index 1 to index 0!
    const compacted = compactPlayerNamesAndTeams(["", "Kari", "Per", "Anne", "Lise", "Mads"], teams);
    assert.equal(compacted.playerNames[0], "Kari");
    assert.equal(compacted.playerTeams.playerIds[0], kariId);
    assert.equal(compacted.playerTeams.headsetOverrides[kariId], "rotating");

    // Cosmetic change (renaming squad or fixing typo on same playerId) should NOT mark stale
    const snap1 = buildSourceSnapshot({
      playerNames: ["Kari", "Per", "Anne", "Lise", "Mads"],
      playerTeams: compacted.playerTeams,
      bookingDurationMinutes: 90,
    });
    const renamedSquadTeams = {
      ...compacted.playerTeams,
      squadNames: ["Lyn", "Torden", "Storm"],
    };
    const snap2 = buildSourceSnapshot({
      playerNames: ["Kari N.", "Per", "Anne", "Lise", "Mads"],
      playerTeams: renamedSquadTeams,
      bookingDurationMinutes: 90,
    });
    const diffCosmetic = diffSourceSnapshots(snap1, snap2);
    assert.equal(diffCosmetic.isStale, false);
    assert.equal(diffCosmetic.hasCosmeticChanges, true);

    // Structural change (disabling VR1) MUST mark stale
    const snap3 = buildSourceSnapshot({
      playerNames: ["Kari N.", "Per", "Anne", "Lise", "Mads"],
      playerTeams: renamedSquadTeams,
      disabledHeadsets: ["VR1"],
      bookingDurationMinutes: 90,
    });
    const diffStructural = diffSourceSnapshots(snap1, snap3);
    assert.equal(diffStructural.isStale, true);
    assert.equal(diffStructural.hasStructuralChanges, true);
    assert.notEqual(computeSourceFingerprint(snap1), computeSourceFingerprint(snap3));
  });

  it("Scenario K: Dynamisk map- og game mode-katalog (competitive vs co-op, deaktivering og historikk)", () => {
    const catalog = normalizeTacticalCatalog(DEFAULT_TACTICAL_ARENA_CATALOG);
    assert.equal(validateTacticalCatalog(catalog).valid, true);

    // Add new arena map at runtime without code deploy
    const extendedCatalog = normalizeTacticalCatalog({
      ...catalog,
      version: 2,
      maps: [
        ...catalog.maps,
        {
          id: "map_hangar",
          name: "Hangar 42",
          isActive: true,
          isDefault: false,
          sortOrder: 3,
          supportedModeIds: ["mode_tdm", "mode_domination"],
        },
      ],
    });

    const { names, teams } = makePlayers(8, 2);
    const plan = buildSessionPlan({
      playerNames: names,
      playerTeams: teams,
      bookingDurationMinutes: 90,
      format: "fixed_duel",
      catalog: extendedCatalog,
      preferredMapId: "map_hangar",
    });

    assert.equal(plan.hasErrors, false);
    assert.ok(plan.matches.every((m) => m.mapName === "Hangar 42"));
    // Co-op Survival must never be selected automatically for competitive matches
    assert.ok(plan.matches.every((m) => m.gameModeId !== "mode_coop_survival"));

    // Deactivating Hangar 42 triggers warning on future plans, but keeps snapshot intact cleanly on past plans
    const deactivatedCatalog = normalizeTacticalCatalog({
      ...extendedCatalog,
      maps: extendedCatalog.maps.map((m) =>
        m.id === "map_hangar" ? { ...m, isActive: false } : m
      ),
    });

    const futureCheck = revalidateSessionPlan(plan, {
      playerNames: names,
      playerTeams: teams,
      bookingDurationMinutes: 90,
      catalog: deactivatedCatalog,
      isPastOrHistoricalPlan: false,
    });
    assert.ok(futureCheck.issues.some((i) => i.code === "MAP_DEACTIVATED" && i.severity === "warning"));
    assert.equal(futureCheck.matches[0].mapName, "Hangar 42");

    const historicalCheck = revalidateSessionPlan(plan, {
      playerNames: names,
      playerTeams: teams,
      bookingDurationMinutes: 90,
      catalog: deactivatedCatalog,
      isPastOrHistoricalPlan: true,
    });
    assert.ok(historicalCheck.issues.some((i) => i.code === "MAP_DEACTIVATED" && i.severity === "info"));

    // Incompatible map + mode combination (Blaze does not support Co-op Survival) triggers error
    const invalidMatch = {
      ...plan.matches[0],
      mapId: "map_blaze",
      mapName: "Blaze",
      gameModeId: "mode_coop_survival",
      gameModeName: "Co-op Survival",
    };
    const invalidPairPlan = revalidateSessionPlan(
      { ...plan, matches: [invalidMatch] },
      {
        playerNames: names,
        playerTeams: teams,
        bookingDurationMinutes: 90,
        catalog,
      }
    );
    assert.equal(invalidPairPlan.hasErrors, true);
    assert.ok(invalidPairPlan.issues.some((i) => i.code === "INCOMPATIBLE_MAP_MODE_PAIR"));
  });

  it("Justering 4 & 5 & 7: 12 spillere (2×6), matematisk urettferdig Reduced RR, navneløs booking og matpause", () => {
    // 12 players, 2 squads of 6, 5×10 min, 10 headsets => min 40, avg 41.7, max 50
    const { names: n12, teams: t12 } = makePlayers(12, 2);
    const plan12 = buildSessionPlan({
      playerNames: n12,
      playerTeams: t12,
      bookingDurationMinutes: 120,
      format: "fixed_duel",
      matchDurationMinutes: 10,
      duelMatchCount: 5,
    });
    assert.equal(plan12.hasErrors, false);
    assert.equal(plan12.metrics.minPlayMinutes, 40);
    assert.equal(plan12.metrics.avgPlayMinutes, 41.7);
    assert.equal(plan12.metrics.maxPlayMinutes, 50);

    // Unfair odd parity: 5 squads × 3 matches per squad = 15 (odd)
    const { names: n15, teams: t15 } = makePlayers(15, 5);
    const unfair = buildSessionPlan({
      playerNames: n15,
      playerTeams: t15,
      bookingDurationMinutes: 180,
      format: "reduced_round_robin",
      targetRoundsPerSquad: 3,
    });
    assert.equal(unfair.hasErrors, true);
    assert.ok(unfair.issues.some((i) => i.code === "UNFAIR_REDUCED_ROUND_ROBIN"));

    // Works BEFORE customer fills in player names + honors social break without over-stuffing
    const preRosterProposals = generateSessionProposals({
      playerNames: [],
      playerCount: 16,
      bookingDurationMinutes: 180,
      breaks: [{ id: "food", title: "Pizzapause", afterMatchOrder: 2, durationMinutes: 30 }],
    });
    assert.ok(preRosterProposals.length > 0);
    assert.equal(preRosterProposals[0].plan.players.length, 16);
    assert.equal(preRosterProposals[0].plan.metrics.totalBreakMinutes, 30);

    // Backward compatibility: legacy 3-arg export works unchanged
    const legacyJson = buildTacticalArenaExportJson(["Ida", "Lene"], createDefaultPlayerTeams(2, 2), []);
    assert.deepEqual(legacyJson, [
      { displayName: "Ida", squad: "ALFA", preferredHeadset: ALL_HEADSETS[0] },
      { displayName: "Lene", squad: "BRAVO", preferredHeadset: ALL_HEADSETS[1] },
    ]);
  });

  it("Akseptansetest-fikser & Seksjon 3 kvalitetskontroller", () => {
    // 1) Kun 1 aktivt headset skal avvises med INSUFFICIENT_ACTIVE_HEADSETS og ikke anbefales
    const oneHsProposals = generateSessionProposals({
      playerCount: 8,
      bookingDurationMinutes: 90,
      disabledHeadsets: ["VR2", "VR3", "VR4", "VR5", "VR6", "VR7", "VR8", "VR9", "VR10"],
    });
    assert.ok(oneHsProposals.length > 0);
    assert.equal(oneHsProposals[0].isRecommended, false);
    assert.equal(oneHsProposals[0].plan.hasErrors, true);
    assert.ok(oneHsProposals[0].plan.issues.some((i) => i.code === "INSUFFICIENT_ACTIVE_HEADSETS"));

    // 2) Spillere med 0 planlagte kamper skal ikke få status som fast headset
    const { names: n10, teams: t10 } = makePlayers(10, 2);
    const zeroMatchPlan = buildSessionPlan({
      playerNames: n10,
      playerTeams: t10,
      bookingDurationMinutes: 90,
      format: "fixed_duel",
      customMatches: [],
    });
    assert.equal(zeroMatchPlan.metrics.headsetMetrics.fixedHeadsetPlayerCount, 0);
    assert.ok(zeroMatchPlan.playerSummaries.every((s) => s.fixedHeadset === null && s.isRotating === false));

    // 3) Manuelt markert "rotating" utelater preferredHeadset selv om spilleren får samme headset i alle kamper
    const { names: n6, teams: t6 } = makePlayers(6, 2);
    const teamsWithRot = { ...t6, headsetOverrides: { [t6.playerIds[0]]: "rotating" } };
    const rotPlan = buildSessionPlan({
      playerNames: n6,
      playerTeams: teamsWithRot,
      bookingDurationMinutes: 90,
      format: "fixed_duel",
      duelMatchCount: 3,
    });
    assert.equal(rotPlan.playerSummaries[0].isRotating, true);
    assert.equal(rotPlan.playerSummaries[0].fixedHeadset, null);
    const rotJson = buildTacticalArenaExportJson(n6, teamsWithRot, [], {
      sessionPlan: { isStale: false, hasErrors: false, players: rotPlan.playerSummaries },
    });
    assert.equal(Object.prototype.hasOwnProperty.call(rotJson[0], "preferredHeadset"), false);

    // 4) Valgfrie statiske kamper (!isMandatory) inkluderes IKKE i garantert minPlayMinutes
    const mandatoryDraft = rotPlan.matches.slice(0, 2).map((m) => ({ ...m, isMandatory: true }));
    const optionalDraft = { ...rotPlan.matches[2], id: "m_bonus_opt", order: 3, isMandatory: false };
    const optPlan = buildSessionPlan({
      playerNames: n6,
      playerTeams: t6,
      bookingDurationMinutes: 90,
      format: "fixed_duel",
      customMatches: [...mandatoryDraft, optionalDraft],
    });
    assert.equal(optPlan.metrics.minPlayMinutes, 20);
    assert.equal(optPlan.metrics.potentialMaxPlayMinutes, 30);

    // 5) Ankomstpause (afterMatchOrder: 0) starter kl. 17:00 før briefing (17:40–17:55) og Kamp 1 (17:55)
    const { names: n11, teams: t11 } = makePlayers(11, 3, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2]);
    const arrivalPlan = buildSessionPlan({
      playerNames: n11,
      playerTeams: t11,
      bookingDurationMinutes: 180,
      bookingStartTime: "17:00",
      format: "double_round_robin",
      matchDurationMinutes: 7,
      breaks: [{ id: "pizza", title: "Pizza ved ankomst", afterMatchOrder: 0, durationMinutes: 40 }],
    });
    assert.equal(arrivalPlan.breaks[0].startTimeLabel, "17:00");
    assert.equal(arrivalPlan.breaks[0].endTimeLabel, "17:40");
    assert.equal(arrivalPlan.matches[0].startTimeLabel, "17:55");
    assert.equal(arrivalPlan.matches[0].endTimeLabel, "18:02");

    // 6) resolveDynamicPlayoffsInPlan løser finale/bronsefinale for faktiske lag uten å endre puljekampene
    const { names: n30, teams: t30 } = makePlayers(30, 6);
    const groupPlan = buildSessionPlan({
      playerNames: n30,
      playerTeams: t30,
      bookingDurationMinutes: 180,
      bookingStartTime: "09:00",
      briefingMinutes: 20,
      format: "group_stage_finals",
      matchDurationMinutes: 10,
      groupCount: 2,
      includeThirdPlace: true,
    });
    const beforeGroupSnapshot = JSON.stringify(groupPlan.matches.slice(0, 6));
    const resolvedGroupPlan = resolveDynamicPlayoffsInPlan(groupPlan, {
      m_bronze_final: { homeSquadIndex: 2, awaySquadIndex: 3 },
      m_grand_final: { homeSquadIndex: 0, awaySquadIndex: 1 },
    });
    assert.equal(resolvedGroupPlan.hasErrors, false);
    assert.equal(JSON.stringify(resolvedGroupPlan.matches.slice(0, 6)), beforeGroupSnapshot);
    assert.equal(resolvedGroupPlan.matches[6].isDynamicPlayoff, false);
    assert.equal(resolvedGroupPlan.matches[7].isDynamicPlayoff, false);
    assert.equal(Object.keys(resolvedGroupPlan.matches[6].headsetAssignments).length, 10);
    assert.equal(Object.keys(resolvedGroupPlan.matches[7].headsetAssignments).length, 10);

    // 7) findFixedHeadsetConflicts fanger opp headset markert ute av drift + deterministiske identiske input
    const disConflicts = findFixedHeadsetConflicts({
      matches: rotPlan.matches,
      squads: rotPlan.squads,
      fixedHeadsetByPlayerId: Object.fromEntries(
        rotPlan.playerSummaries.map((s) => [s.playerId, s.fixedHeadset])
      ),
      disabledHeadsets: [rotPlan.playerSummaries[1].fixedHeadset],
    });
    assert.ok(disConflicts.some((i) => i.code === "DISABLED_HEADSET_CONFLICT"));

    const detA = buildSessionPlan({
      playerNames: n30,
      playerTeams: t30,
      bookingDurationMinutes: 180,
      format: "group_stage_finals",
    });
    const detB = buildSessionPlan({
      playerNames: n30,
      playerTeams: t30,
      bookingDurationMinutes: 180,
      format: "group_stage_finals",
    });
    assert.deepEqual(detA, detB);

    // 8) Anbefalingsmotoren leverer reelt ulike turneringsformater i Topp 3 når flere formater er gyldige
    const diverseProps = generateSessionProposals({
      playerCount: 20,
      bookingDurationMinutes: 180,
      maxProposals: 3,
    });
    assert.equal(diverseProps.length, 3);
    assert.equal(new Set(diverseProps.map((p) => p.format)).size, 3);

    // 9) Manuell rekkefølge som bryter sluttspillavhengighet oppdages
    const swappedOrder = [...groupPlan.matches.slice(7, 8), ...groupPlan.matches.slice(0, 7)];
    const invalidOrderPlan = revalidateSessionPlan(
      { ...groupPlan, matches: swappedOrder },
      { playerNames: n30, playerTeams: t30, bookingDurationMinutes: 180, briefingMinutes: 20 }
    );
    assert.equal(invalidOrderPlan.hasErrors, true);
    assert.ok(invalidOrderPlan.issues.some((i) => i.code === "INVALID_MATCH_DEPENDENCY_ORDER"));
  });

  it("Operative presiseringer: TDM default, inaktiv Domination, CTF requiresEqualTeamSizes, planningPriority, hard min spilletid og knockout-plassering", () => {
    // 1) Standardkatalog: TDM aktiv (equal=false), CTF aktiv (equal=true), Domination INAKTIV
    const defaultCat = normalizeTacticalCatalog(DEFAULT_TACTICAL_ARENA_CATALOG);
    const domMode = defaultCat.gameModes.find((m) => m.id === "mode_domination");
    const ctfMode = defaultCat.gameModes.find((m) => m.id === "mode_ctf");
    const tdmMode = defaultCat.gameModes.find((m) => m.id === "mode_tdm");
    assert.equal(domMode?.isActive, false);
    assert.equal(ctfMode?.requiresEqualTeamSizes, true);
    assert.equal(tdmMode?.requiresEqualTeamSizes, false);

    // 2) Automatisk turnering foretrekker TDM konsekvent (ingen auto-rotasjon til CTF/Domination),
    //    og støtter Blaze i 1. serie + De Dust i 2. serie ved double_round_robin
    const { names: n11, teams: t11 } = makePlayers(11, 3, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2]);
    const doubleSeriesPlan = buildSessionPlan({
      playerNames: n11,
      playerTeams: t11,
      bookingDurationMinutes: 180,
      format: "double_round_robin",
      matchDurationMinutes: 7,
      preferredMapId: "map_blaze",
      secondSeriesMapId: "map_de_dust",
    });
    assert.equal(doubleSeriesPlan.hasErrors, false);
    assert.ok(doubleSeriesPlan.matches.every((m) => m.gameModeId === "mode_tdm"));
    assert.ok(doubleSeriesPlan.matches.slice(0, 3).every((m) => m.mapId === "map_blaze"));
    assert.ok(doubleSeriesPlan.matches.slice(3, 6).every((m) => m.mapId === "map_de_dust"));

    // 3) CTF (requiresEqualTeamSizes=true) avvises ved ujevne aktive lag (3v4 / 4v5),
    //    men godtas når aktive spillere i kampen er like mange (f.eks. 5v5 med innbytte på 6v5)
    const unequalCustom = doubleSeriesPlan.matches.map((m, idx) =>
      idx === 0
        ? {
            ...m,
            home: { kind: "squad", squadIndex: 0, label: "ALFA" }, // 4 active
            away: { kind: "squad", squadIndex: 2, label: "CHARLIE" }, // 3 active
            gameModeId: "mode_ctf",
            gameModeName: "Capture the Flag (CTF)",
          }
        : m
    );
    const unequalCtfPlan = revalidateSessionPlan(
      { ...doubleSeriesPlan, matches: unequalCustom },
      { playerNames: n11, playerTeams: t11, bookingDurationMinutes: 180 }
    );
    assert.equal(unequalCtfPlan.hasErrors, true);
    assert.ok(unequalCtfPlan.issues.some((i) => i.code === "UNEQUAL_TEAMS_FOR_MODE"));

    // 11 players in 2 squads (6 vs 5) with 10 headsets => active players are 5v5! CTF IS allowed.
    const { names: n11_2, teams: t11_2 } = makePlayers(11, 2, [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
    const equalActivePlan = buildSessionPlan({
      playerNames: n11_2,
      playerTeams: t11_2,
      bookingDurationMinutes: 120,
      format: "fixed_duel",
      preferredGameModeId: "mode_ctf",
    });
    assert.equal(equalActivePlan.hasErrors, false);
    assert.ok(equalActivePlan.matches.every((m) => m.gameModeId === "mode_ctf"));

    // 4) Dynamisk sluttspill med CTF avvises hvis faktiske finalister har ujevne aktive lag (4v5)
    const { names: n18, teams: t18 } = makePlayers(
      18,
      4,
      [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3]
    );
    const groupDyn = buildSessionPlan({
      playerNames: n18,
      playerTeams: t18,
      bookingDurationMinutes: 180,
      format: "group_stage_finals",
      groupCount: 2,
      includeThirdPlace: true,
    });
    // Patch Grand Final to CTF, then resolve with unequal active squads (Lag 0=4 vs Lag 3=5)
    const patchedForCtfFinal = {
      ...groupDyn,
      matches: groupDyn.matches.map((m) =>
        m.id === "m_grand_final"
          ? { ...m, gameModeId: "mode_ctf", gameModeName: "Capture the Flag (CTF)" }
          : m
      ),
    };
    const ctfPlayoffResolved = resolveDynamicPlayoffsInPlan(
      patchedForCtfFinal,
      {
        m_bronze_final: { homeSquadIndex: 0, awaySquadIndex: 1 },
        m_grand_final: { homeSquadIndex: 0, awaySquadIndex: 3 },
      },
      { catalog: defaultCat }
    );
    assert.equal(ctfPlayoffResolved.hasErrors, true);
    assert.ok(ctfPlayoffResolved.issues.some((i) => i.code === "UNEQUAL_TEAMS_FOR_MODE"));

    // 5) resolveDynamicPlayoffsInPlan rapporterer playoffXrcadeOverrides også for tidligere faste spillere som bytter headset i finalen
    const { names: n30, teams: t30 } = makePlayers(30, 6);
    const s6Plan = buildSessionPlan({
      playerNames: n30,
      playerTeams: t30,
      bookingDurationMinutes: 180,
      format: "group_stage_finals",
      groupCount: 2,
      includeThirdPlace: true,
    });
    const s6Resolved = resolveDynamicPlayoffsInPlan(s6Plan, {
      m_bronze_final: { homeSquadIndex: 2, awaySquadIndex: 3 },
      m_grand_final: { homeSquadIndex: 0, awaySquadIndex: 1 }, // Lag 0 & Lag 1 shared VR1..VR5 in separate groups -> Lag 1 must override in final!
    });
    assert.ok(Array.isArray(s6Resolved.playoffXrcadeOverrides));
    assert.ok(
      s6Resolved.playoffXrcadeOverrides.some((ov) => ov.reason === "fixed_headset_changed"),
      "Expected fixed_headset_changed override when two fixed group players collide in final"
    );

    // 6) planningPriority: max_playtime / tournament_experience vs social_simple for 20p 180m
    const socialProps = generateSessionProposals({
      playerCount: 20,
      bookingDurationMinutes: 180,
      planningPriority: "social_simple",
      maxProposals: 3,
    });
    const tourneyProps = generateSessionProposals({
      playerCount: 20,
      bookingDurationMinutes: 180,
      planningPriority: "tournament_experience",
      maxProposals: 3,
    });
    assert.equal(socialProps[0].format, "reduced_round_robin");
    assert.equal(tourneyProps[0].format, "round_robin");

    // 7) Ønsket vs absolutt minPlayTime: hardMinPlayTimeMinutes gir error uten godkjent avvik, warning med godkjenning
    const { names: n9, teams: t9 } = makePlayers(9, 3);
    const blockedHardMin = buildSessionPlan({
      playerNames: n9,
      playerTeams: t9,
      bookingDurationMinutes: 90,
      format: "round_robin",
      matchDurationMinutes: 8, // 16 min per player
      hardMinPlayTimeMinutes: 25,
    });
    assert.equal(blockedHardMin.hasErrors, true);
    assert.ok(blockedHardMin.issues.some((i) => i.code === "BELOW_HARD_MIN_PLAYTIME"));

    const approvedHardMin = buildSessionPlan({
      playerNames: n9,
      playerTeams: t9,
      bookingDurationMinutes: 90,
      format: "round_robin",
      matchDurationMinutes: 8,
      hardMinPlayTimeMinutes: 25,
      allowMinPlayTimeDeviation: true,
    });
    assert.equal(approvedHardMin.hasErrors, false);
    assert.ok(approvedHardMin.issues.some((i) => i.code === "APPROVED_MIN_PLAYTIME_DEVIATION"));

    // 8) Knockout med obligatoriske plasseringskamper (4 lag à 3 = 12 pers):
    //    Alle spiller 1 åpningskamp (10m) + garantert 1 plasserings-/finalekamp (10m) => minPlay = 20m!
    const { names: n12_4, teams: t12_4 } = makePlayers(12, 4);
    const koPlan = buildSessionPlan({
      playerNames: n12_4,
      playerTeams: t12_4,
      bookingDurationMinutes: 120,
      format: "knockout_placement",
      matchDurationMinutes: 10,
      includeThirdPlace: true,
    });
    assert.equal(koPlan.hasErrors, false);
    assert.equal(koPlan.metrics.minPlayMinutes, 20);
    assert.equal(koPlan.metrics.potentialMaxPlayMinutes, 20);
    assert.ok(koPlan.metrics.extraFreeMinutes >= 0);
    assert.equal(typeof koPlan.metrics.totalPhysicalHandoversCount, "number");
  });

  it("Fase 3 Krav 5 & 8: Naturlig hvile (computeSquadRestMetrics) og alle 7 representative arrangementsscenarier", () => {
    const { names: n7, teams: t7 } = makePlayers(7, 2);
    const plan7 = buildSessionPlan({
      playerNames: n7,
      playerTeams: t7,
      bookingDurationMinutes: 120,
      format: "fixed_duel",
      matchDurationMinutes: 10,
      duelMatchCount: 5,
    });
    assert.equal(plan7.hasErrors, false);
    const rest2 = computeSquadRestMetrics(plan7);
    assert.equal(rest2.hasNaturalSquadRotation, false);
    assert.equal(rest2.typicalNaturalRestMinutes, 0);

    const { names: n9, teams: t9 } = makePlayers(9, 3);
    const plan9 = buildSessionPlan({
      playerNames: n9,
      playerTeams: t9,
      bookingDurationMinutes: 90,
      format: "double_round_robin",
      matchDurationMinutes: 8,
    });
    assert.equal(plan9.hasErrors, false);
    const rest3 = computeSquadRestMetrics(plan9);
    assert.equal(rest3.hasNaturalSquadRotation, true);
    assert.ok(rest3.typicalNaturalRestMinutes > 0);
    assert.equal(rest3.avgRestBetweenOwnMatchesMinutes, rest3.typicalNaturalRestMinutes);
    assert.ok(rest3.minRestBetweenOwnMatchesMinutes <= rest3.avgRestBetweenOwnMatchesMinutes);
    assert.ok(rest3.maxRestBetweenOwnMatchesMinutes >= rest3.avgRestBetweenOwnMatchesMinutes);
    assert.equal(rest3.maxConsecutiveMatchesForAnySquad, 2);
    assert.equal(rest3.squadsWithBackToBackCount, 3);

    const scenarios = [
      { label: "7 pers / 120 min", playerCount: 7, bookingDurationMinutes: 120 },
      { label: "9 pers / 90 min", playerCount: 9, bookingDurationMinutes: 90, preferredMatchDurationMinutes: 8 },
      {
        label: "11 pers / 180 min / pizza",
        playerCount: 11,
        bookingDurationMinutes: 180,
        breaks: [{ id: "pizza", title: "Pizza", afterMatchOrder: 0, durationMinutes: 30, allowsHeadsetPrep: true }],
      },
      { label: "14 pers / 90 min / 9 headset", playerCount: 14, bookingDurationMinutes: 90, disabledHeadsets: ["VR10"] },
      { label: "20 pers / 180 min", playerCount: 20, bookingDurationMinutes: 180 },
      { label: "30 pers / 180 min / puljer+finale", playerCount: 30, bookingDurationMinutes: 180 },
      { label: "64 pers / 180 min", playerCount: 64, bookingDurationMinutes: 180 },
    ];

    for (const sc of scenarios) {
      const props = generateSessionProposals({
        playerCount: sc.playerCount,
        bookingDurationMinutes: sc.bookingDurationMinutes,
        disabledHeadsets: sc.disabledHeadsets,
        preferredMatchDurationMinutes: sc.preferredMatchDurationMinutes,
        breaks: sc.breaks,
        maxProposals: 4,
      });
      assert.ok(props.length >= 1, `${sc.label}: expected at least 1 proposal`);
      assert.equal(props[0].plan.hasErrors, false, `${sc.label}: best proposal should have no errors`);
    }
  });
});
