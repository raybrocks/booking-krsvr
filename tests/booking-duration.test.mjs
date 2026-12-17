import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampBookingDuration,
  DURATION_DELTA_STEPS,
  findOverlappingBookings,
  formatBookingTimeRange,
  isValidBookingDuration,
  MAX_BOOKING_DURATION_MINUTES,
  MIN_BOOKING_DURATION_MINUTES,
} from "../lib/booking-duration.ts";

describe("booking-duration helpers", () => {
  it("exposes expected bounds and quick delta steps", () => {
    assert.equal(MIN_BOOKING_DURATION_MINUTES, 15);
    assert.equal(MAX_BOOKING_DURATION_MINUTES, 720);
    assert.deepEqual([...DURATION_DELTA_STEPS], [-30, -15, 15, 30, 60, 90]);
  });

  it("clamps and validates minute durations accurately", () => {
    assert.equal(clampBookingDuration(5), 15);
    assert.equal(clampBookingDuration(15), 15);
    assert.equal(clampBookingDuration(135.4), 135);
    assert.equal(clampBookingDuration(135.6), 136);
    assert.equal(clampBookingDuration(900), 720);
    assert.equal(clampBookingDuration(Number.NaN), 90);

    assert.equal(isValidBookingDuration(15), true);
    assert.equal(isValidBookingDuration(135), true);
    assert.equal(isValidBookingDuration(720), true);
    assert.equal(isValidBookingDuration(14), false);
    assert.equal(isValidBookingDuration(721), false);
    assert.equal(isValidBookingDuration(90.5), false);
    assert.equal(isValidBookingDuration("90"), false);
  });

  it("formats time ranges including midnight rollover", () => {
    assert.equal(formatBookingTimeRange("11:30", 90), "11:30–13:00");
    assert.equal(formatBookingTimeRange("11:30", 135), "11:30–13:45");
    assert.equal(formatBookingTimeRange("23:00", 120), "23:00–01:00");
    assert.equal(formatBookingTimeRange("", 90), "");
  });

  it("detects overlapping bookings while ignoring adjacent slots", () => {
    const dayBookings = [
      {
        id: "b-main",
        time: "11:30",
        duration: 90,
        status: "confirmed",
        companyName: "Blåkors vgs Øvrebø",
      },
      {
        id: "b-shadow",
        time: "13:00",
        duration: 90,
        status: "confirmed",
        parentBookingId: "b-main",
        bookingType: "system",
        email: "system@sperret",
      },
      {
        id: "b-next",
        time: "13:30",
        duration: 90,
        status: "confirmed",
        firstName: "Ola",
        lastName: "Nordmann",
      },
      {
        id: "b-system",
        time: "15:30",
        duration: 90,
        status: "confirmed",
        bookingType: "system",
        email: "system@sperret",
        internalNotes: "Privat bursdagsfeiring på huset",
      },
    ];

    // Extending b-main from 90 to 120 min (11:30-13:30) does NOT overlap 13:30 (adjacent)
    // and ignores its own shadow block b-shadow
    const adjacent = findOverlappingBookings(
      { id: "b-main", time: "11:30", duration: 120 },
      dayBookings
    );
    assert.equal(adjacent.length, 0);

    // Extending b-main to 135 min (11:30-13:45) overlaps b-next (13:30-15:00)
    const oneConflict = findOverlappingBookings(
      { id: "b-main", time: "11:30", duration: 135 },
      dayBookings
    );
    assert.equal(oneConflict.length, 1);
    assert.equal(oneConflict[0].id, "b-next");
    assert.equal(oneConflict[0].time, "13:30");
    assert.equal(oneConflict[0].endTime, "15:00");
    assert.equal(oneConflict[0].label, "Ola Nordmann");
    assert.equal(oneConflict[0].isSystem, false);

    // Extending b-main to 300 min (11:30-16:30) hits both b-next and b-system chronologically
    const twoConflicts = findOverlappingBookings(
      { id: "b-main", time: "11:30", duration: 300 },
      dayBookings
    );
    assert.equal(twoConflicts.length, 2);
    assert.equal(twoConflicts[0].id, "b-next");
    assert.equal(twoConflicts[1].id, "b-system");
    assert.equal(twoConflicts[1].isSystem, true);
    assert.equal(twoConflicts[1].label, "Sperret tid (Privat bursdagsfeiring på huset)");
  });

  it("ignores cancelled, terminated, and expired pending bookings (>15m)", () => {
    const nowMs = Date.UTC(2026, 11, 17, 12, 0, 0);
    const bookings = [
      {
        id: "cancelled-1",
        time: "12:00",
        duration: 90,
        status: "cancelled",
        firstName: "Avbestilt",
        lastName: "Kunde",
      },
      {
        id: "terminated-1",
        time: "12:00",
        duration: 90,
        status: "TERMINATED",
        firstName: "Avbrutt",
        lastName: "Kunde",
      },
      {
        id: "expired-pending",
        time: "12:30",
        duration: 90,
        status: "pending",
        createdAt: new Date(nowMs - 20 * 60 * 1000).toISOString(),
        firstName: "Utløpt",
        lastName: "Vipps",
      },
      {
        id: "fresh-pending",
        time: "13:00",
        duration: 90,
        status: "pending",
        createdAt: new Date(nowMs - 5 * 60 * 1000).toISOString(),
        firstName: "Aktiv",
        lastName: "Reservasjon",
      },
    ];

    const conflicts = findOverlappingBookings(
      { time: "11:30", duration: 150 }, // 11:30-14:00
      bookings,
      { nowMs }
    );

    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].id, "fresh-pending");
  });
});
