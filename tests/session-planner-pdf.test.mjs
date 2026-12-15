import { describe, it } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { PDFDocument } from "pdf-lib";
import {
  buildSessionPlan,
  DEFAULT_TACTICAL_ARENA_CATALOG,
  resolveDynamicPlayoffsInPlan,
  TACTICAL_ARENA_CATALOG_SETTING_KEY,
} from "../lib/session-planner/index.ts";
import {
  generateRosterHeadsetPdfBuffer,
  generateSchedulePdfBuffer,
} from "../lib/session-planner/pdf-export.ts";
import { buildSessionPlanPdfPayload } from "../lib/session-planner/pdf-handler.ts";
import { saveSessionPlanForBooking } from "../lib/session-planner/service.ts";
import {
  buildTacticalArenaExportResult,
  createDefaultPlayerTeams,
} from "../lib/tactical-arena.ts";

function makeBooking(players, duration, names, squadCount, squadNames) {
  const baseTeams = createDefaultPlayerTeams(players, squadCount);
  if (squadNames) {
    baseTeams.squadNames = squadNames;
  }
  return {
    id: `bk_pdf_${players}`,
    experienceId: "teambuilding",
    date: "2099-11-20",
    time: "17:00",
    players,
    duration,
    firstName: "Åse-Linn",
    lastName: "Ødegård",
    companyName: "Sørlandet Teknologi & Rådgivning AS",
    experienceName: "Teambuilding",
    playerNames: names,
    playerTeams: baseTeams,
  };
}

/**
 * Inflates compressed PDF content streams (skipping raw raster image streams)
 * and decodes pdf-lib `<HEX> Tj` and `(ASCII) Tj` text operators into readable text.
 */
function extractPdfRawStrings(buffer) {
  const raw = buffer.toString("latin1");
  const lines = [];
  const regex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = regex.exec(raw)) !== null) {
    const chunk = Buffer.from(match[1], "latin1");
    let decoded;
    try {
      decoded = zlib.inflateSync(chunk).toString("latin1");
    } catch {
      decoded = chunk.toString("latin1");
    }
    if (!decoded.includes("BT") || !decoded.includes("Tj")) continue;

    // Decode <HEX> Tj literals (pdf-lib StandardFonts format)
    for (const hexMatch of decoded.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
      lines.push(Buffer.from(hexMatch[1], "hex").toString("latin1"));
    }
    // Decode (escaped) Tj literals
    for (const txtMatch of decoded.matchAll(/\(([^)]*)\)\s*Tj/g)) {
      lines.push(txtMatch[1]);
    }
  }
  return lines.join("\n");
}

function makePdfHandlerMockDb(initialBooking) {
  const bookings = new Map([[initialBooking.id, structuredClone(initialBooking)]]);
  const settings = new Map([
    ["disabled_headsets", { key: "disabled_headsets", value: [] }],
    [
      TACTICAL_ARENA_CATALOG_SETTING_KEY,
      { key: TACTICAL_ARENA_CATALOG_SETTING_KEY, value: DEFAULT_TACTICAL_ARENA_CATALOG },
    ],
  ]);
  const plans = new Map();

  const makeTx = () => ({
    booking: {
      async findUnique({ where }) {
        const b = bookings.get(where.id);
        return b ? structuredClone(b) : null;
      },
      async update({ where, data }) {
        const b = bookings.get(where.id);
        Object.assign(b, data);
        return structuredClone(b);
      },
    },
    setting: {
      async findUnique({ where }) {
        const s = settings.get(where.key);
        return s ? structuredClone(s) : null;
      },
    },
    sessionPlan: {
      async findUnique({ where }) {
        const p = plans.get(where.bookingId);
        return p ? structuredClone(p) : null;
      },
      async create({ data }) {
        const now = new Date();
        const row = { id: `sp_${data.bookingId}`, ...structuredClone(data), createdAt: now, updatedAt: now };
        plans.set(data.bookingId, row);
        return structuredClone(row);
      },
      async updateMany({ where, data }) {
        const existing = plans.get(where.bookingId);
        if (!existing || (where.version !== undefined && existing.version !== where.version)) {
          return { count: 0 };
        }
        const nextVersion = existing.version + (data.version?.increment || 0);
        Object.assign(existing, data, { version: nextVersion, updatedAt: new Date() });
        return { count: 1 };
      },
      async deleteMany({ where }) {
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
      return fn(makeTx());
    },
    _controls: {
      setBooking(b) {
        bookings.set(b.id, structuredClone(b));
      },
      setSetting(key, val) {
        settings.set(key, { key, value: structuredClone(val) });
      },
      setPlanStatus(bookingId, status) {
        const p = plans.get(bookingId);
        if (p) p.status = status;
      },
    },
  };
}

describe("Session Planner Fase 4 – PDF-generering, A4-paginering og sikker eksport", () => {
  it("Genererer gyldige A4 Kampplan- og Lagoppstilling-PDF-er for alle 7 representative scenarier inkl. norske tegn, lange navn og flersidig 64-pers", async () => {
    const scenarios = [
      {
        name: "7 pers / 2 lag",
        players: 7,
        duration: 120,
        squads: 2,
        squadNames: ["Fjelløven A", "Kystulv B"],
        names: [
          "Øystein Åsland",
          "Åshild Ærlig-Jensen",
          "Sølve Bråthen",
          "Knut-Erik Vestergaard",
          "Ingrid Løvås",
          "Bjørn-Håkon Nordø",
          "Maren Sørstrøm",
        ],
        format: "fixed_duel",
        matchDurationMinutes: 10,
      },
      {
        name: "9 pers / 3 lag",
        players: 9,
        duration: 90,
        squads: 3,
        names: Array.from({ length: 9 }, (_, i) => `Spiller-${i + 1} Øst`),
        format: "double_round_robin",
        matchDurationMinutes: 8,
      },
      {
        name: "11 pers / rullerende + pizzapause",
        players: 11,
        duration: 180,
        squads: 3,
        names: Array.from({ length: 11 }, (_, i) => `Deltaker ${i + 1}`),
        format: "double_round_robin",
        matchDurationMinutes: 7,
        breaks: [{ id: "pizza", title: "Pizzapause i lounge", afterMatchOrder: 0, durationMinutes: 40, allowsHeadsetPrep: true }],
      },
      {
        name: "14 pers / delte faste headset (9 aktive)",
        players: 14,
        duration: 90,
        squads: 4,
        disabledHeadsets: ["VR10"],
        names: Array.from({ length: 14 }, (_, i) => `Lagspiller ${i + 1}`),
        format: "reduced_round_robin",
        targetRoundsPerSquad: 2,
        matchDurationMinutes: 10,
      },
      {
        name: "20 pers / full Round Robin",
        players: 20,
        duration: 180,
        squads: 4,
        names: Array.from({ length: 20 }, (_, i) => `Utøver ${i + 1}`),
        format: "round_robin",
        matchDurationMinutes: 10,
      },
      {
        name: "30 pers / puljespill + dynamisk sluttspill",
        players: 30,
        duration: 180,
        squads: 6,
        names: Array.from({ length: 30 }, (_, i) => `Turnering ${i + 1}`),
        format: "group_stage_finals",
        groupCount: 2,
        includeThirdPlace: true,
        matchDurationMinutes: 10,
      },
      {
        name: "64 pers / 16 lag flersidig",
        players: 64,
        duration: 180,
        squads: 16,
        names: Array.from({ length: 64 }, (_, i) => `Bedriftsdeltaker Nummer ${i + 1} Eksempelnavn`),
        format: "reduced_round_robin",
        targetRoundsPerSquad: 1,
        matchDurationMinutes: 10,
      },
    ];

    for (const sc of scenarios) {
      const booking = makeBooking(sc.players, sc.duration, sc.names, sc.squads, sc.squadNames);
      const plan = buildSessionPlan({
        playerNames: booking.playerNames,
        playerTeams: booking.playerTeams,
        disabledHeadsets: sc.disabledHeadsets || [],
        bookingDurationMinutes: sc.duration,
        bookingStartTime: booking.time,
        bookingDate: booking.date,
        format: sc.format,
        matchDurationMinutes: sc.matchDurationMinutes,
        targetRoundsPerSquad: sc.targetRoundsPerSquad,
        groupCount: sc.groupCount,
        includeThirdPlace: sc.includeThirdPlace,
        breaks: sc.breaks,
      });
      assert.equal(plan.hasErrors, false, `${sc.name}: unexpected plan error`);

      const [schedBuf, rosterBuf] = await Promise.all([
        generateSchedulePdfBuffer({ booking, plan, version: 1 }),
        generateRosterHeadsetPdfBuffer({ booking, plan, version: 1 }),
      ]);

      assert.equal(schedBuf.subarray(0, 5).toString("ascii"), "%PDF-");
      assert.equal(rosterBuf.subarray(0, 5).toString("ascii"), "%PDF-");

      const schedDoc = await PDFDocument.load(schedBuf);
      const rosterDoc = await PDFDocument.load(rosterBuf);
      const sPage0 = schedDoc.getPage(0).getSize();
      const rPage0 = rosterDoc.getPage(0).getSize();
      assert.ok(Math.abs(sPage0.width - 595.28) < 1 && Math.abs(sPage0.height - 841.89) < 1);
      assert.ok(Math.abs(rPage0.width - 595.28) < 1 && Math.abs(rPage0.height - 841.89) < 1);

      if (sc.players === 64) {
        assert.ok(rosterDoc.getPageCount() >= 2, "64-player roster PDF must paginate onto >= 2 A4 pages");
      }

      // Schedule PDF is a customer wall poster: must NEVER contain internal buffers/XRcade or full player rosters
      const schedStreamText = extractPdfRawStrings(schedBuf);
      assert.doesNotMatch(schedStreamText, /XRcade/i);
      assert.doesNotMatch(schedStreamText, /sikkerhetsbuffer/i);
      assert.doesNotMatch(schedStreamText, /RULLERER/i);
      assert.doesNotMatch(schedStreamText, /LAGOVERSIKT/);
      assert.doesNotMatch(schedStreamText, new RegExp(sc.names[0]));
      assert.match(schedStreamText, /4632 Kristiansand/);
      if (sc.players === 30) {
        assert.match(schedStreamText, /PULJEINNDELING/);
        assert.match(schedStreamText, /BRONSEFINALE/);
        assert.match(schedStreamText, /FINALE/);
      }

      // Roster PDF headset data matches XRcade export 1:1
      const rosterStreamText = extractPdfRawStrings(rosterBuf);
      assert.match(rosterStreamText, /4632 Kristiansand/);
      assert.match(schedStreamText, /Sørlandet Teknologi & Rådgivning AS/);
      assert.doesNotMatch(schedStreamText, /Åse-Linn Ødegård/);
      assert.doesNotMatch(rosterStreamText, /Åse-Linn Ødegård/);
      const jsonExport = buildTacticalArenaExportResult(
        booking.playerNames,
        booking.playerTeams,
        sc.disabledHeadsets || [],
        {
          sessionPlan: {
            isStale: false,
            hasErrors: plan.hasErrors,
            players: plan.playerSummaries.map((ps) => ({
              playerId: ps.playerId,
              playerIndex: ps.playerIndex,
              displayName: ps.displayName,
              squadIndex: ps.squadIndex,
              squad: ps.squadName,
              fixedHeadset: ps.fixedHeadset,
              isRotating: ps.isRotating,
            })),
          },
        }
      );
      assert.equal(jsonExport.blocked, false);
      if (sc.players === 14) {
        assert.ok(jsonExport.players.every((p) => Boolean(p.preferredHeadset)));
        assert.match(rosterStreamText, /delt fast/);
      }
      if (sc.players === 11 || sc.players === 20) {
        assert.match(rosterStreamText, /RULLERER/);
      }
    }
  });

  it("Dynamisk sluttspill (før vs etter finalistene settes), valgfrie kamper og innbyttere gjengis korrekt i begge PDF-er", async () => {
    const names = Array.from({ length: 18 }, (_, i) => `Spiller ${i + 1}`);
    const booking = makeBooking(18, 180, names, 4);
    const unresolvedPlan = buildSessionPlan({
      playerNames: names,
      playerTeams: booking.playerTeams,
      bookingDurationMinutes: 180,
      bookingStartTime: "16:00",
      bookingDate: "2099-12-01",
      format: "group_stage_finals",
      groupCount: 2,
      includeThirdPlace: true,
    });

    const schedBuf = await generateSchedulePdfBuffer({ booking, plan: unresolvedPlan, version: 2 });
    const rosterUnresolved = await generateRosterHeadsetPdfBuffer({ booking, plan: unresolvedPlan, version: 2 });

    const schedText = extractPdfRawStrings(schedBuf);
    assert.match(schedText, /Valgfri kamp/);
    assert.match(schedText, /PULJEINNDELING/);
    assert.match(schedText, /BRONSEFINALE/);
    assert.match(schedText, /FINALE/);
    assert.doesNotMatch(schedText, /Spiller 1/);
    const unresolvedRosterText = extractPdfRawStrings(rosterUnresolved);
    assert.match(unresolvedRosterText, /Dynamisk sluttspill/);
    assert.match(unresolvedRosterText, /i puljespill/);

    const resolvedPlan = resolveDynamicPlayoffsInPlan(unresolvedPlan, {
      m_bronze_final: { homeSquadIndex: 2, awaySquadIndex: 3 },
      m_grand_final: { homeSquadIndex: 0, awaySquadIndex: 1 },
    });
    const rosterResolved = await generateRosterHeadsetPdfBuffer({ booking, plan: resolvedPlan, version: 3 });
    assert.match(extractPdfRawStrings(rosterResolved), /ENDRET I SLUTTSPILL/);
  });

  it("PDF API-handler blokkerer ugyldig type, arkivert plan, versjonsavvik og utdatert plan (409), men tillater historisk snapshot", async () => {
    const booking = makeBooking(
      14,
      90,
      Array.from({ length: 14 }, (_, i) => `Navn ${i + 1}`),
      4
    );
    booking.email = "pdf-handler@example.invalid";
    booking.status = "confirmed";
    booking.bookingType = "corporate";
    booking.paymentType = "manual";
    booking.parentBookingId = null;
    booking.internalNotes = null;

    const db = makePdfHandlerMockDb(booking);

    // 400 on invalid type
    const badType = await buildSessionPlanPdfPayload(booking.id, { type: "scoreboard" }, db);
    assert.equal(badType.ok, false);
    assert.equal(badType.status, 400);

    // 404 before SessionPlan exists
    const missingPlan = await buildSessionPlanPdfPayload(booking.id, { type: "schedule" }, db);
    assert.equal(missingPlan.ok, false);
    assert.equal(missingPlan.status, 404);

    // Save valid plan v1
    const saved = await saveSessionPlanForBooking(
      booking.id,
      {
        status: "ready",
        config: { format: "reduced_round_robin", squadCount: 4, targetRoundsPerSquad: 2, matchDurationMinutes: 10 },
      },
      "gm@krsvr.no",
      db
    );
    assert.equal(saved.ok, true);

    // 200 valid PDFs when up-to-date
    const okSched = await buildSessionPlanPdfPayload(booking.id, { type: "schedule", expectedVersion: 1 }, db);
    const okRoster = await buildSessionPlanPdfPayload(booking.id, { type: "roster", expectedVersion: 1 }, db);
    assert.equal(okSched.ok, true);
    assert.equal(okRoster.ok, true);
    assert.equal(okSched.buffer.subarray(0, 5).toString("ascii"), "%PDF-");

    // 409 on version mismatch
    const wrongVer = await buildSessionPlanPdfPayload(booking.id, { type: "schedule", expectedVersion: 99 }, db);
    assert.equal(wrongVer.ok, false);
    assert.equal(wrongVer.status, 409);
    assert.equal(wrongVer.code, "VERSION_MISMATCH");

    // Mutate disabled_headsets -> non-historical plan becomes stale -> 409 PLAN_STALE_OR_INVALID
    db._controls.setSetting("disabled_headsets", ["VR10"]);
    const staleBlocked = await buildSessionPlanPdfPayload(booking.id, { type: "schedule" }, db);
    assert.equal(staleBlocked.ok, false);
    assert.equal(staleBlocked.status, 409);
    assert.equal(staleBlocked.code, "PLAN_STALE_OR_INVALID");

    // Historical booking snapshot IS still exportable even if today's headsets changed
    db._controls.setBooking({ ...booking, date: "2020-01-15" });
    const histOk = await buildSessionPlanPdfPayload(booking.id, { type: "roster" }, db);
    assert.equal(histOk.ok, true);

    // Archived plan -> 409 PLAN_ARCHIVED
    db._controls.setPlanStatus(booking.id, "archived");
    const archivedBlocked = await buildSessionPlanPdfPayload(booking.id, { type: "schedule" }, db);
    assert.equal(archivedBlocked.ok, false);
    assert.equal(archivedBlocked.status, 409);
    assert.equal(archivedBlocked.code, "PLAN_ARCHIVED");
  });
});
