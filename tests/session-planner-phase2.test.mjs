import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { evaluateStaffAccess } from "../lib/admin-auth-core.ts";
import { isPublicSettingKey } from "../lib/settings-keys.ts";
import {
  DEFAULT_TACTICAL_ARENA_CATALOG,
  TACTICAL_ARENA_CATALOG_SETTING_KEY,
} from "../lib/session-planner/index.ts";
import { getTacticalCatalog, saveTacticalCatalog } from "../lib/session-planner/catalog-service.ts";
import {
  deleteSessionPlanForBooking,
  getSessionPlanForBooking,
  loadSessionPlanSummariesMap,
  saveSessionPlanForBooking,
} from "../lib/session-planner/service.ts";
import {
  createDefaultPlayerTeams,
  mergeAdminPlayerTeamsPreservingIds,
  migratePlayerTeamsToStableIds,
  sanitizeCustomerPlayerTeams,
} from "../lib/tactical-arena.ts";

const ROOT = process.cwd();

function createMockSessionPlannerDb(initialBooking) {
  const bookings = new Map([[initialBooking.id, structuredClone(initialBooking)]]);
  const settings = new Map([
    ["disabled_headsets", { key: "disabled_headsets", value: [] }],
    [TACTICAL_ARENA_CATALOG_SETTING_KEY, { key: TACTICAL_ARENA_CATALOG_SETTING_KEY, value: DEFAULT_TACTICAL_ARENA_CATALOG }],
  ]);
  const plans = new Map(); // bookingId -> SessionPlanRow
  let simulateUniqueViolationOnce = false;
  let simulateConcurrentVersionBumpOnNextUpdate = false;
  let simulateDuringSaveMutation = null;

  const makeTx = () => ({
    booking: {
      async findUnique({ where }) {
        const b = bookings.get(where.id);
        return b ? structuredClone(b) : null;
      },
      async update({ where, data }) {
        const b = bookings.get(where.id);
        if (!b) throw new Error("Not found");
        Object.assign(b, data);
        return structuredClone(b);
      },
    },
    setting: {
      async findUnique({ where }) {
        const s = settings.get(where.key);
        return s ? structuredClone(s) : null;
      },
      async upsert({ where, update, create }) {
        const next = settings.has(where.key)
          ? { key: where.key, value: update.value }
          : { key: create.key, value: create.value };
        settings.set(where.key, structuredClone(next));
        return structuredClone(next);
      },
    },
    sessionPlan: {
      async findUnique({ where }) {
        const p = plans.get(where.bookingId);
        return p ? structuredClone(p) : null;
      },
      async create({ data }) {
        if (simulateUniqueViolationOnce || plans.has(data.bookingId)) {
          simulateUniqueViolationOnce = false;
          const err = new Error("Unique violation");
          err.code = "P2002";
          throw err;
        }
        const now = new Date();
        const row = {
          id: `sp_${data.bookingId}`,
          ...structuredClone(data),
          createdAt: now,
          updatedAt: now,
        };
        plans.set(data.bookingId, row);
        if (simulateDuringSaveMutation) {
          const fn = simulateDuringSaveMutation;
          simulateDuringSaveMutation = null;
          fn({ bookings, settings, plans });
        }
        return structuredClone(row);
      },
      async updateMany({ where, data }) {
        const existing = plans.get(where.bookingId);
        if (!existing) return { count: 0 };
        if (simulateConcurrentVersionBumpOnNextUpdate) {
          simulateConcurrentVersionBumpOnNextUpdate = false;
          existing.version += 1;
          existing.updatedByEmail = "other-gm@krsvr.no";
        }
        if (where.version !== undefined && existing.version !== where.version) {
          return { count: 0 };
        }
        const nextVersion =
          data.version && typeof data.version === "object" && "increment" in data.version
            ? existing.version + data.version.increment
            : existing.version;
        Object.assign(existing, data, { version: nextVersion, updatedAt: new Date() });
        if (simulateDuringSaveMutation) {
          const fn = simulateDuringSaveMutation;
          simulateDuringSaveMutation = null;
          fn({ bookings, settings, plans });
        }
        return { count: 1 };
      },
      async deleteMany({ where }) {
        const existing = plans.get(where.bookingId);
        if (!existing) return { count: 0 };
        if (where.version !== undefined && existing.version !== where.version) {
          return { count: 0 };
        }
        plans.delete(where.bookingId);
        return { count: 1 };
      },
    },
  });

  const tx = makeTx();
  return {
    booking: tx.booking,
    setting: tx.setting,
    sessionPlan: {
      ...tx.sessionPlan,
      async findMany() {
        return Array.from(plans.values()).map((p) => structuredClone(p));
      },
    },
    async $transaction(fn) {
      const plansBackup = structuredClone(Array.from(plans.entries()));
      const bookingsBackup = structuredClone(Array.from(bookings.entries()));
      try {
        return await fn(makeTx());
      } catch (err) {
        plans.clear();
        for (const [k, v] of plansBackup) plans.set(k, v);
        bookings.clear();
        for (const [k, v] of bookingsBackup) bookings.set(k, v);
        throw err;
      }
    },
    _controls: {
      setBooking(b) {
        bookings.set(b.id, structuredClone(b));
      },
      setSetting(key, value) {
        settings.set(key, { key, value: structuredClone(value) });
      },
      triggerUniqueViolationOnNextCreate() {
        simulateUniqueViolationOnce = true;
      },
      triggerConcurrentBumpOnNextUpdate() {
        simulateConcurrentVersionBumpOnNextUpdate = true;
      },
      triggerMutationDuringNextSave(fn) {
        simulateDuringSaveMutation = fn;
      },
    },
  };
}

describe("Session Planner Fase 2 – DB/RLS, RBAC, Concurrency & Spiller-ID integrasjon", () => {
  it("Scenario H & SQL: prisma/sql/session_plan.sql sperrer anon/authenticated fullstendig og gir kun service_role + postgres tilgang", () => {
    const sql = fs.readFileSync(path.join(ROOT, "prisma/sql/session_plan.sql"), "utf8");
    assert.match(sql, /revoke all on table public\."SessionPlan" from public;/i);
    assert.match(sql, /revoke all on table public\."SessionPlan" from anon;/i);
    assert.match(sql, /revoke all on table public\."SessionPlan" from authenticated;/i);
    assert.match(sql, /grant select, insert, update, delete on table public\."SessionPlan" to service_role;/i);
    assert.match(sql, /grant all on table public\."SessionPlan" to postgres;/i);
    assert.match(sql, /alter table public\."SessionPlan" enable row level security;/i);
    assert.doesNotMatch(sql, /to\s+(anon|authenticated|public)\s+(using|with check)/i);
    assert.match(sql, /to\s+service_role\s+using\s*\(true\)\s+with check\s*\(true\)/i);

    // RBAC: admin & active gamemaster allowed, deactivated/missing Employee rejected (Scenario H / K)
    const activeAdmin = { id: "1", email: "a@krsvr.no", name: "Admin", role: "admin", isActive: true };
    const activeGm = { id: "2", email: "gm@krsvr.no", name: "GM", role: "gamemaster", isActive: true };
    const inactiveGm = { id: "3", email: "old@krsvr.no", name: "Old", role: "gamemaster", isActive: false };

    assert.equal(evaluateStaffAccess("a@krsvr.no", activeAdmin, ["admin", "gamemaster"]).ok, true);
    assert.equal(evaluateStaffAccess("gm@krsvr.no", activeGm, ["admin", "gamemaster"]).ok, true);
    assert.equal(evaluateStaffAccess("old@krsvr.no", inactiveGm, ["admin", "gamemaster"]).status, 403);
    assert.equal(evaluateStaffAccess("random@example.com", null, ["admin", "gamemaster"]).status, 403);

    // Public settings API must never expose tactical_arena_catalog
    assert.equal(isPublicSettingKey(TACTICAL_ARENA_CATALOG_SETTING_KEY), false);
  });

  it("Scenario K: Tactical Arena-katalog API-service validerer game modes, requiresEqualTeamSizes og inaktiv Domination", async () => {
    const mockDb = createMockSessionPlannerDb({
      id: "bk_1",
      experienceId: "teambuilding",
      date: "2099-05-01",
      time: "14:00",
      players: 14,
      duration: 90,
      status: "confirmed",
      bookingType: "corporate",
      paymentType: "manual",
      email: "kunde@firma.no",
      firstName: "Ola",
      lastName: "Nordmann",
      parentBookingId: null,
      internalNotes: null,
      playerNames: [],
      playerTeams: null,
      experience: { id: "teambuilding", name: "Teambuilding" },
    });

    const initialCat = await getTacticalCatalog(mockDb);
    assert.equal(initialCat.gameModes.find((m) => m.id === "mode_domination")?.isActive, false);
    assert.equal(initialCat.gameModes.find((m) => m.id === "mode_ctf")?.requiresEqualTeamSizes, true);

    // Invalid catalog (0 active competitive modes) rejected with 400
    const badRes = await saveTacticalCatalog(
      {
        ...initialCat,
        gameModes: initialCat.gameModes.map((m) => ({ ...m, isActive: false })),
      },
      mockDb
    );
    assert.equal(badRes.ok, false);
    assert.equal(badRes.status, 400);

    // Adding a custom active map + toggling Domination active succeeds
    const goodRes = await saveTacticalCatalog(
      {
        ...initialCat,
        gameModes: initialCat.gameModes.map((m) =>
          m.id === "mode_domination" ? { ...m, isActive: true } : m
        ),
        maps: [
          ...initialCat.maps,
          {
            id: "map_neon",
            name: "Neon Rooftop",
            isActive: true,
            isDefault: false,
            sortOrder: 3,
            supportedModeIds: ["mode_tdm", "mode_ctf"],
          },
        ],
      },
      mockDb
    );
    assert.equal(goodRes.ok, true);
    const reloaded = await getTacticalCatalog(mockDb);
    assert.ok(reloaded.maps.some((m) => m.id === "map_neon"));
    assert.equal(reloaded.gameModes.find((m) => m.id === "mode_domination")?.isActive, true);
  });

  it("SessionPlan service: skyggebooking avvises, server recomputer plan (stoler ikke på klient), atomisk 409-konflikt og summary-liste", async () => {
    const shadowDb = createMockSessionPlannerDb({
      id: "bk_shadow",
      experienceId: "teambuilding",
      date: "2099-05-01",
      time: "15:30",
      players: 0,
      duration: 90,
      status: "confirmed",
      bookingType: "system",
      paymentType: "system",
      email: "system@sperret",
      firstName: "Sperret",
      lastName: "(Tilbehør)",
      parentBookingId: "bk_main",
      internalNotes: "Auto-generert tids-blokk",
      playerNames: [],
      playerTeams: null,
      experience: { id: "teambuilding", name: "Teambuilding" },
    });
    const shadowRes = await getSessionPlanForBooking("bk_shadow", shadowDb);
    assert.equal(shadowRes.ok, false);
    assert.equal(shadowRes.status, 400);
    assert.equal(shadowRes.code, "SYSTEM_BOOKING_NOT_ALLOWED");

    const mainBooking = {
      id: "bk_main",
      experienceId: "teambuilding",
      date: "2099-06-15",
      time: "14:00",
      players: 14,
      duration: 90,
      status: "confirmed",
      bookingType: "corporate",
      paymentType: "manual",
      email: "kunde@firma.no",
      firstName: "Kari",
      lastName: "Hansen",
      parentBookingId: null,
      internalNotes: null,
      playerNames: [],
      playerTeams: null,
      experience: { id: "teambuilding", name: "Teambuilding" },
    };
    const db = createMockSessionPlannerDb(mainBooking);

    // 1) Pre-roster proposals generate cleanly before names are entered
    const preGet = await getSessionPlanForBooking("bk_main", db);
    assert.equal(preGet.ok, true);
    assert.ok(preGet.data.proposals.length >= 2);
    assert.equal(preGet.data.sessionPlan, null);

    // 2) Concurrent first create (P2002) returns 409
    db._controls.triggerUniqueViolationOnNextCreate();
    const raceCreate = await saveSessionPlanForBooking(
      "bk_main",
      {
        status: "draft",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm1@krsvr.no",
      db
    );
    assert.equal(raceCreate.ok, false);
    assert.equal(raceCreate.status, 409);
    assert.equal(raceCreate.code, "CONCURRENT_CREATE_CONFLICT");

    // 3) Create draft and sync squadCount = 4 cleanly onto Booking.playerTeams
    const created = await saveSessionPlanForBooking(
      "bk_main",
      {
        status: "draft",
        applySquadCountToBooking: true,
        config: {
          format: "reduced_round_robin",
          squadCount: 4,
          matchDurationMinutes: 10,
          targetRoundsPerSquad: 2,
          hardMinPlayTimeMinutes: 30, // 14p / 4sq / 4 matches only gives 20 min!
        },
      },
      "gm1@krsvr.no",
      db
    );
    assert.equal(created.ok, true);
    assert.equal(created.status, 201);
    assert.equal(created.data.version, 1);
    assert.equal(created.data.bookingPlayerTeamsUpdated, true);

    const updatedMainBooking = await db.booking.findUnique({ where: { id: "bk_main" } });
    assert.equal(updatedMainBooking.playerTeams.squadCount, 4);
    assert.equal(updatedMainBooking.playerTeams.playerIds.length, 14);

    // 4) Trying to mark 'ready' when hardMinPlayTimeMinutes (30 > 20) fails MUST be rejected (422)
    const invalidReady = await saveSessionPlanForBooking(
      "bk_main",
      {
        expectedVersion: 1,
        status: "ready",
        config: {
          format: "reduced_round_robin",
          squadCount: 4,
          matchDurationMinutes: 10,
          targetRoundsPerSquad: 2,
          hardMinPlayTimeMinutes: 30,
        },
      },
      "gm1@krsvr.no",
      db
    );
    assert.equal(invalidReady.ok, false);
    assert.equal(invalidReady.status, 422);

    // 5) Valid ready save -> version 2
    const validReady = await saveSessionPlanForBooking(
      "bk_main",
      {
        expectedVersion: 1,
        status: "ready",
        config: {
          format: "reduced_round_robin",
          squadCount: 4,
          matchDurationMinutes: 10,
          targetRoundsPerSquad: 2,
          minPlayTimeMinutes: 20,
        },
      },
      "gm1@krsvr.no",
      db
    );
    assert.equal(validReady.ok, true);
    assert.equal(validReady.data.version, 2);

    const validSummaryMap = await loadSessionPlanSummariesMap([updatedMainBooking], [], db);
    const validSummary = validSummaryMap.get("bk_main");
    assert.ok(validSummary.playerHeadsets && Object.keys(validSummary.playerHeadsets).length === 14);
    assert.equal(validSummary.fixedHeadsetPlayerCount, 14);
    assert.equal(validSummary.rotatingPlayerCount, 0);

    // 6) Atomic DB-level optimistic concurrency catches race bump -> 409 Conflict
    db._controls.triggerConcurrentBumpOnNextUpdate();
    const staleUpdate = await saveSessionPlanForBooking(
      "bk_main",
      {
        expectedVersion: 2,
        status: "draft",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm2@krsvr.no",
      db
    );
    assert.equal(staleUpdate.ok, false);
    assert.equal(staleUpdate.status, 409);
    assert.equal(staleUpdate.code, "VERSION_CONFLICT");

    // 7) Headset change in Settings triggers clientSourceFingerprint 409 AND stale summary in GET bookings
    db._controls.setSetting("disabled_headsets", ["VR10"]);
    const sourceChangedSave = await saveSessionPlanForBooking(
      "bk_main",
      {
        expectedVersion: 3,
        clientSourceFingerprint: validReady.data.sourceFingerprint,
        status: "ready",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm1@krsvr.no",
      db
    );
    assert.equal(sourceChangedSave.ok, false);
    assert.equal(sourceChangedSave.status, 409);
    assert.equal(sourceChangedSave.code, "SOURCE_CHANGED_CONFLICT");

    const summaryMap = await loadSessionPlanSummariesMap([updatedMainBooking], ["VR10"], db);
    const summary = summaryMap.get("bk_main");
    assert.equal(summary.isStale, true);
    assert.equal(summary.version, 3);
    assert.equal(summary.playerHeadsets, undefined);

    // 8) Conditional delete with stale version fails with 409; matching version succeeds; saving deleted plan fails with 409 PLAN_DELETED_CONFLICT
    const badDelete = await deleteSessionPlanForBooking("bk_main", { expectedVersion: 1 }, "gm1@krsvr.no", db);
    assert.equal(badDelete.ok, false);
    assert.equal(badDelete.status, 409);

    const goodDelete = await deleteSessionPlanForBooking("bk_main", { expectedVersion: 3 }, "gm1@krsvr.no", db);
    assert.equal(goodDelete.ok, true);

    const saveDeleted = await saveSessionPlanForBooking(
      "bk_main",
      {
        expectedVersion: 3,
        status: "draft",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm1@krsvr.no",
      db
    );
    assert.equal(saveDeleted.ok, false);
    assert.equal(saveDeleted.status, 409);
    assert.equal(saveDeleted.code, "PLAN_DELETED_CONFLICT");
  });

  it("Integrasjon spillerdata: kundens manage-endepunkt kan ikke endre headsetOverrides og playerIds bevares", () => {
    const names = ["Ida", "Håvard", "Jørgen", "Lene"];
    const base = migratePlayerTeamsToStableIds(
      {
        ...createDefaultPlayerTeams(4, 2),
        enabled: true,
        readyForRoster: true,
        prepReminderDates: ["2026-12-10"],
      },
      4
    );
    const havardId = base.playerIds[1];
    base.headsetOverrides = { [havardId]: "rotating" };

    // Customer submits forged headsetOverrides & squadCount=4 & drops blank slot 0
    const sanitized = sanitizeCustomerPlayerTeams(
      base,
      {
        squadCount: 4,
        readyForRoster: false,
        assignments: [0, 1, 0, 1],
        squadNames: ["Ulv", "Rev"],
        headsetOverrides: { [base.playerIds[2]]: "fixed" }, // Malicious customer attempt!
        prepReminderDates: [],
      },
      ["", "Håvard", "Jørgen", "Lene"],
      { isManualArrangement: true, playerCount: 4 }
    );

    assert.equal(sanitized.playerNames.length, 3);
    assert.equal(sanitized.playerTeams.squadCount, 2); // Admin squadCount locked!
    assert.equal(sanitized.playerTeams.readyForRoster, true);
    assert.deepEqual(sanitized.playerTeams.prepReminderDates, ["2026-12-10"]);
    assert.equal(sanitized.playerTeams.playerIds[0], havardId);
    assert.equal(sanitized.playerTeams.headsetOverrides[havardId], "rotating");
    assert.equal(sanitized.playerTeams.headsetOverrides[base.playerIds[2]], undefined);

    // Admin update merges legacy booking cleanly onto stable playerIds
    const legacy = {
      squadCount: 2,
      squadNames: ["A", "B"],
      assignments: [0, 1],
      headsetOverrides: { "1": "rotating" },
    };
    const merged = mergeAdminPlayerTeamsPreservingIds(legacy, legacy, 2);
    assert.equal(merged.playerIds.length, 2);
    assert.equal(merged.headsetOverrides[merged.playerIds[1]], "rotating");
  });

  it("Samtidig kildeendring UNDER lagring rulles tilbake atomisk med 409 (booking, headset, katalog, sletting)", async () => {
    const db = createMockSessionPlannerDb({
      id: "bk_race",
      experienceId: "teambuilding",
      date: "2099-09-01",
      time: "17:00",
      players: 14,
      duration: 90,
      status: "confirmed",
      bookingType: "corporate",
      paymentType: "manual",
      email: "race@example.com",
      firstName: "Race",
      lastName: "Tester",
      parentBookingId: null,
      internalNotes: null,
      playerNames: [],
      playerTeams: null,
      experience: { id: "teambuilding", name: "Teambuilding" },
    });

    // 1) Concurrent disabled_headsets change DURING initial create rolls back SessionPlan completely
    db._controls.triggerMutationDuringNextSave(({ settings }) => {
      settings.set("disabled_headsets", { key: "disabled_headsets", value: ["VR9"] });
    });
    const hsRace = await saveSessionPlanForBooking(
      "bk_race",
      {
        status: "ready",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm@krsvr.no",
      db
    );
    assert.equal(hsRace.ok, false);
    assert.equal(hsRace.status, 409);
    assert.equal(hsRace.code, "SOURCE_CHANGED_CONFLICT");
    assert.equal(await db.sessionPlan.findUnique({ where: { bookingId: "bk_race" } }), null);

    // Reset headset, create clean v1
    db._controls.setSetting("disabled_headsets", []);
    const created = await saveSessionPlanForBooking(
      "bk_race",
      {
        status: "ready",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm@krsvr.no",
      db
    );
    assert.equal(created.ok, true);
    assert.equal(created.data.version, 1);

    // 2) Concurrent Booking.players update DURING save rolls back v2 update
    db._controls.triggerMutationDuringNextSave(({ bookings }) => {
      const b = bookings.get("bk_race");
      bookings.set("bk_race", { ...b, players: 20 });
    });
    const bkRace = await saveSessionPlanForBooking(
      "bk_race",
      {
        expectedVersion: 1,
        status: "ready",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm@krsvr.no",
      db
    );
    assert.equal(bkRace.ok, false);
    assert.equal(bkRace.status, 409);
    assert.equal(bkRace.code, "SOURCE_CHANGED_CONFLICT");
    const rowAfterBkRace = await db.sessionPlan.findUnique({ where: { bookingId: "bk_race" } });
    assert.equal(rowAfterBkRace.version, 1);

    // 3) Stale clientCatalogVersion OR catalog bump DURING save returns 409 CATALOG_CHANGED_CONFLICT
    const catBump = await saveTacticalCatalog(
      {
        ...DEFAULT_TACTICAL_ARENA_CATALOG,
        maps: [
          ...DEFAULT_TACTICAL_ARENA_CATALOG.maps,
          {
            id: "map_arena2",
            name: "Arena 2",
            isActive: true,
            isDefault: false,
            sortOrder: 3,
            supportedModeIds: ["mode_tdm"],
          },
        ],
      },
      db
    );
    assert.equal(catBump.ok, true);
    assert.equal(catBump.catalog.version, 2);

    const staleCatSave = await saveSessionPlanForBooking(
      "bk_race",
      {
        expectedVersion: 1,
        clientCatalogVersion: 1,
        status: "ready",
        config: { format: "reduced_round_robin", squadCount: 4, matchDurationMinutes: 10 },
      },
      "gm@krsvr.no",
      db
    );
    assert.equal(staleCatSave.ok, false);
    assert.equal(staleCatSave.status, 409);
    assert.equal(staleCatSave.code, "CATALOG_CHANGED_CONFLICT");
  });
});
