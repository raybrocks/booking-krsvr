import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getAvailableTimesForDate,
  getBlockedSlotsForDate,
  getSeasonForDate,
  getWeeklyTimesForDate,
  normalizeGeneralSettings,
  validateAllSeasonalPeriods,
  validateSeasonalPeriod,
} from "../lib/opening-hours.ts";

function createTestSettings(overrides) {
  return normalizeGeneralSettings({
    openingHours: {
      "0": ["11:00", "12:30", "14:00", "15:30", "17:00"],
      "1": ["10:30", "12:00", "13:30", "15:00"],
      "2": ["10:30", "12:00", "13:30", "15:00"],
      "3": ["10:30", "12:00", "13:30", "15:00"],
      "4": ["10:30", "12:00", "13:30", "15:00"],
      "5": ["11:00", "12:30", "14:00", "15:30", "17:00", "18:30", "20:00", "21:30"],
      "6": ["11:00", "12:30", "14:00", "15:30", "17:00", "18:30", "20:00", "21:30"],
    },
    seasonalSchedules: {
      low: {
        "0": ["11:00", "12:30", "14:00", "15:30", "17:00"],
        "1": ["10:30", "12:00", "13:30", "15:00"],
        "2": ["10:30", "12:00", "13:30", "15:00"],
        "3": ["10:30", "12:00", "13:30", "15:00"],
        "4": ["10:30", "12:00", "13:30", "15:00"],
        "5": ["11:00", "12:30", "14:00", "15:30", "17:00", "18:30", "20:00", "21:30"],
        "6": ["11:00", "12:30", "14:00", "15:30", "17:00", "18:30", "20:00", "21:30"],
      },
      high: {
        "0": ["11:00", "12:30", "14:00", "15:30", "17:00", "18:30", "20:00"],
        "1": ["10:30", "12:00", "13:30", "15:00", "20:15"],
        "2": ["10:30", "12:00", "13:30", "15:00", "20:15"],
        "3": ["10:30", "12:00", "13:30", "15:00", "20:15"],
        "4": ["10:30", "12:00", "13:30", "15:00", "20:15"],
        "5": ["11:00", "12:30", "14:00", "15:30", "17:00", "18:30", "20:00", "21:30"],
        "6": ["11:00", "12:30", "14:00", "15:30", "17:00", "18:30", "20:00", "21:30"],
      },
    },
    seasonalPeriods: [
      {
        id: "sommer-2026",
        startDate: "2026-07-07", // Tirsdag (første dag i periode)
        endDate: "2026-07-15",   // Onsdag (siste dag i periode)
        season: "high",
        label: "Sommerferie uten dans",
      },
    ],
    specialHours: {},
    ...(overrides || {}),
  });
}

describe("Sesongstyrte åpningstider", () => {
  it("initialiserer Lavsesong og Høysesong fra legacy openingHours uten endringer", () => {
    const legacy = {
      openingHours: {
        "0": ["11:00"],
        "1": ["10:30", "20:15"],
        "2": ["10:30", "20:15"],
        "3": ["10:30", "20:15"],
        "4": ["10:30"],
        "5": ["11:00"],
        "6": ["11:00"],
      },
      specialHours: { "2026-12-17": [] },
    };

    const normalized = normalizeGeneralSettings(legacy);
    assert.deepEqual(normalized.seasonalSchedules.low["2"], ["10:30", "20:15"]);
    assert.deepEqual(normalized.seasonalSchedules.high["2"], ["10:30", "20:15"]);
    assert.deepEqual(normalized.openingHours["2"], ["10:30", "20:15"]);
    assert.deepEqual(normalized.seasonalPeriods, []);
    assert.deepEqual(normalized.specialHours["2026-12-17"], []);
  });

  it("åpner 20:15 på tirsdager og onsdager i høysesong når ledig, og faller tilbake til lavsesong utenfor perioden", () => {
    const settings = createTestSettings();

    // Før perioden (mandag 2026-07-06): lavsesong -> ingen 20:15
    assert.equal(getSeasonForDate("2026-07-06", settings), "low");
    assert.equal(getAvailableTimesForDate("2026-07-06", settings).includes("20:15"), false);

    // Første dag i perioden (tirsdag 2026-07-07): høysesong -> 20:15 tilgjengelig
    assert.equal(getSeasonForDate("2026-07-07", settings), "high");
    assert.equal(getAvailableTimesForDate("2026-07-07", settings).includes("20:15"), true);

    // Midt i perioden (onsdag 2026-07-08): høysesong -> 20:15 tilgjengelig
    assert.equal(getSeasonForDate("2026-07-08", settings), "high");
    assert.equal(getAvailableTimesForDate("2026-07-08", settings).includes("20:15"), true);

    // Siste dag i perioden (onsdag 2026-07-15, inkludert): høysesong -> 20:15 tilgjengelig
    assert.equal(getSeasonForDate("2026-07-15", settings), "high");
    assert.equal(getAvailableTimesForDate("2026-07-15", settings).includes("20:15"), true);

    // Dagen etter perioden & neste tirsdag/onsdag: tilbake til lavsesong
    assert.equal(getSeasonForDate("2026-07-16", settings), "low");
    assert.equal(getAvailableTimesForDate("2026-07-16", settings).includes("20:15"), false);
    assert.equal(getSeasonForDate("2026-07-21", settings), "low");
    assert.equal(getAvailableTimesForDate("2026-07-21", settings).includes("20:15"), false);
    assert.equal(getSeasonForDate("2026-07-22", settings), "low");
    assert.equal(getAvailableTimesForDate("2026-07-22", settings).includes("20:15"), false);
  });

  it("prioriterer datounntak (specialHours) over høysesong og holder manuelt stengte dager stengt", () => {
    const settings = createTestSettings({
      specialHours: {
        "2026-07-08": [], // Manuelt stengt onsdag midt i høysesongen
        "2026-07-14": ["13:00", "17:00"], // Egendefinerte tider tirsdag i høysesongen
      },
    });

    // Manuelt stengt dato er stengt selv i høysesong
    assert.equal(getSeasonForDate("2026-07-08", settings), "high");
    assert.deepEqual(getAvailableTimesForDate("2026-07-08", settings), []);
    // Underliggende sesongukeplan beholdes fortsatt for tilbakestilling/admin
    assert.equal(getWeeklyTimesForDate("2026-07-08", settings).includes("20:15"), true);

    // Egendefinerte tider overstyrer høysesong
    assert.deepEqual(getAvailableTimesForDate("2026-07-14", settings), ["13:00", "17:00"]);
  });

  it("markerer sperrede og bookede tider (inkl. 20:15 og varighetsoverlapp) som utilgjengelige", () => {
    const settings = createTestSettings();
    const openSlots = getAvailableTimesForDate("2026-07-07", settings);

    // System-sperring på 20:15 og kunde-booking på 15:00
    const blockedBySystemAndCustomer = getBlockedSlotsForDate(openSlots, [
      { id: "b1", time: "15:00", duration: 90, status: "confirmed" },
      { id: "sys1", time: "20:15", duration: 90, status: "confirmed" },
    ]);
    assert.equal(blockedBySystemAndCustomer.includes("15:00"), true);
    assert.equal(blockedBySystemAndCustomer.includes("20:15"), true);
    assert.equal(blockedBySystemAndCustomer.includes("13:30"), false);

    // Utløpt pending (> 15 min) frigjør 20:15, mens et 180-min event fra 19:00 blokkerer 20:15
    const oldDate = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const afterExpiredPending = getBlockedSlotsForDate(openSlots, [
      { id: "old1", time: "20:15", duration: 90, status: "pending", createdAt: oldDate },
    ]);
    assert.equal(afterExpiredPending.includes("20:15"), false);

    const blockedByOverlap = getBlockedSlotsForDate(openSlots, [
      { id: "evt1", time: "19:00", duration: 180, status: "confirmed" },
    ]);
    assert.equal(blockedByOverlap.includes("20:15"), true);
  });

  it("avviser overlappende sesongperioder og ugyldig datorekkefølge, men godtar tilstøtende perioder", () => {
    const existing = [
      { id: "p1", startDate: "2026-07-07", endDate: "2026-07-15", season: "high", label: "Sommer" },
    ];

    // Samme sluttdato / første dag overlapper (begge datoer inngår)
    const overlapEdge = validateSeasonalPeriod(
      { startDate: "2026-07-15", endDate: "2026-07-20", season: "low" },
      existing
    );
    assert.equal(overlapEdge.valid, false);
    assert.match(overlapEdge.error, /overlapper/i);

    // Delvis overlapp i start
    const overlapStart = validateSeasonalPeriod(
      { startDate: "2026-07-01", endDate: "2026-07-08", season: "high" },
      existing
    );
    assert.equal(overlapStart.valid, false);

    // Til-dato før fra-dato
    const reversedDates = validateSeasonalPeriod(
      { startDate: "2026-08-10", endDate: "2026-08-05", season: "high" },
      existing
    );
    assert.equal(reversedDates.valid, false);
    assert.match(reversedDates.error, /tidligere enn fra-dato/i);

    // Tilstøtende dagen etter (2026-07-16..2026-07-20) skal godtas
    const adjacent = validateSeasonalPeriod(
      { startDate: "2026-07-16", endDate: "2026-07-20", season: "low" },
      existing
    );
    assert.equal(adjacent.valid, true);

    // Redigering av egen periode med excludeId skal godtas
    const editSelf = validateSeasonalPeriod(
      { startDate: "2026-07-06", endDate: "2026-07-16", season: "high" },
      existing,
      "p1"
    );
    assert.equal(editSelf.valid, true);

    // Samlet validering av periodeliste med overlapp
    const bulkInvalid = validateAllSeasonalPeriods([
      ...existing,
      { id: "p2", startDate: "2026-07-10", endDate: "2026-07-12", season: "low" },
    ]);
    assert.equal(bulkInvalid.valid, false);
  });

  it("ivaretar eksisterende booking-håndtering selv om en sesongendring fjerner booket starttid fra kalenderen", () => {
    const afterSeasonRemoval = createTestSettings({ seasonalPeriods: [] }); // nå kun lavsesong uten 20:15
    const availableForNew = getAvailableTimesForDate("2026-07-07", afterSeasonRemoval);
    assert.equal(availableForNew.includes("20:15"), false);

    // ManageBookingClient: beholder original tid synlig for samme bookingdato når excludeBookingId brukes
    const existingBooking = { id: "bk-2015", date: "2026-07-07", time: "20:15", duration: 90, status: "confirmed" };
    const blockedByOthers = getBlockedSlotsForDate(availableForNew, [existingBooking], {
      excludeBookingId: existingBooking.id,
      ignoreExpiredPending: false,
    });
    const preserveOriginal = !availableForNew.includes(existingBooking.time);
    const displayTimes = Array.from(
      new Set([...availableForNew, ...blockedByOthers, ...(preserveOriginal ? [existingBooking.time] : [])])
    ).sort();

    assert.equal(displayTimes.includes("20:15"), true);
    assert.equal(blockedByOthers.includes("20:15"), false);
  });
});
