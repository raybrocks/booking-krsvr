import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildLinkedBookingTeamsPayload,
  calculateAgeFromBirthYear,
  calculateTournamentTeamPrice,
  canCaptainSelfManageCancellation,
  formatPlayersPerTeamRange,
  isActivePendingReservation,
  normalizeAndValidateBirthYears,
  sanitizePublicTournament,
  slugifyTournamentTitle,
  summarizeTournamentAges,
  validateRegistrationInput,
  validateTournamentInput,
} from "../lib/tournaments.ts";

const ROOT = process.cwd();

describe("Tournament domain & privacy helpers", () => {
  it("slugifies Norwegian titles cleanly", () => {
    assert.equal(slugifyTournamentTitle("2. juledag VR-turnering!"), "2-juledag-vr-turnering");
    assert.equal(slugifyTournamentTitle("Påske & Sørlands-cup æøå"), "paaske-sorlands-cup-aeoaa");
    assert.equal(slugifyTournamentTitle("   "), "turnering");
  });

  it("calculates prices accurately for per_player and per_team modes", () => {
    assert.equal(calculateTournamentTeamPrice("per_player", 375, 3), 1125);
    assert.equal(calculateTournamentTeamPrice("per_player", 375, 4), 1500);
    assert.equal(calculateTournamentTeamPrice("per_team", 1400, 3), 1400);
    assert.equal(calculateTournamentTeamPrice("per_team", 1400, 4), 1400);
    assert.equal(formatPlayersPerTeamRange(4, 4), "4");
    assert.equal(formatPlayersPerTeamRange(3, 4), "3–4");
  });

  it("enforces 48-hour Oslo timezone cancellation cutoff for captains", () => {
    // Tournament starts 2026-12-26 16:00 Europe/Oslo (UTC+1 = 15:00Z)
    const before48h = Date.UTC(2026, 11, 24, 14, 59, 0); // 48h 01m before
    const exact48h = Date.UTC(2026, 11, 24, 15, 0, 0); // 48h 00m before
    const inside48h = Date.UTC(2026, 11, 24, 15, 1, 0); // 47h 59m before

    assert.equal(canCaptainSelfManageCancellation("2026-12-26", "16:00", before48h), true);
    assert.equal(canCaptainSelfManageCancellation("2026-12-26", "16:00", exact48h), true);
    assert.equal(canCaptainSelfManageCancellation("2026-12-26", "16:00", inside48h), false);
  });

  it("builds linked Booking playerNames and playerTeams with stable playerIds and preserved overrides", () => {
    const registrations = [
      {
        id: "regA",
        teamName: "Team Snø",
        players: 3,
        playerNames: ["Ola", "Kari", ""],
        status: "confirmed",
        createdAt: "2026-12-20T10:00:00Z",
      },
      {
        id: "regWait",
        teamName: "Venteliste Lag",
        players: 4,
        playerNames: ["Ikke Med"],
        status: "waitlist",
        createdAt: "2026-12-20T10:05:00Z",
      },
      {
        id: "regCancelled",
        teamName: "Avmeldt Lag",
        players: 3,
        playerNames: ["Borte"],
        status: "cancelled",
        createdAt: "2026-12-20T10:10:00Z",
      },
      {
        id: "regB",
        teamName: "Julekule",
        players: 4,
        playerNames: ["Per", "Pål", "Espen", "Askeladden"],
        status: "confirmed",
        createdAt: "2026-12-20T10:15:00Z",
      },
    ];

    const payload = buildLinkedBookingTeamsPayload(registrations, {
      squadCount: 2,
      squadNames: ["Team Snø", "Julekule"],
      assignments: [0, 0, 0, 1, 1, 1, 1],
      playerIds: ["trn_regA_p0", "trn_regA_p1", "trn_regA_p2"],
      headsetOverrides: {
        trn_regA_p0: "fixed",
        trn_regCancelled_p0: "rotating", // should be pruned
      },
    });

    assert.equal(payload.totalPlayers, 7);
    assert.deepEqual(payload.playerNames, [
      "Ola",
      "Kari",
      "Team Snø #3",
      "Per",
      "Pål",
      "Espen",
      "Askeladden",
    ]);
    assert.equal(payload.playerTeams.squadCount, 2);
    assert.deepEqual(payload.playerTeams.squadNames, ["Team Snø", "Julekule"]);
    assert.deepEqual(payload.playerTeams.assignments, [0, 0, 0, 1, 1, 1, 1]);
    assert.deepEqual(payload.playerTeams.playerIds, [
      "trn_regA_p0",
      "trn_regA_p1",
      "trn_regA_p2",
      "trn_regB_p0",
      "trn_regB_p1",
      "trn_regB_p2",
      "trn_regB_p3",
    ]);
    assert.deepEqual(payload.playerTeams.headsetOverrides, {
      trn_regA_p0: "fixed",
    });
  });

  it("sanitizes public tournament output without exposing PII or tokens and counts active holds accurately", () => {
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const tournament = {
      id: "trn1",
      slug: "2-juledag-2026",
      title: "2. juledag VR-turnering",
      subtitle: "3–4 spillere per lag",
      description: "Åpen turnering for venner og familier.",
      practicalInfo: null,
      date: "2026-12-26",
      time: "16:00",
      duration: 180,
      experienceId: "tactical-arena",
      ageLimit: "12+",
      minPlayersPerTeam: 3,
      maxPlayersPerTeam: 4,
      maxTeams: 3,
      pricingMode: "per_player",
      priceAmount: 375,
      allowVipps: true,
      allowTerminal: true,
      showPublicTeams: true,
      allowWaitlist: true,
      status: "open",
    };

    const regs = [
      {
        id: "r1",
        teamName: "Team Ribbe",
        players: 4,
        playerBirthYears: ["1995", "2008", "2001", "1999"],
        captainName: "Hemmelig Kaptein",
        captainEmail: "kaptein@example.com",
        captainPhone: "99887766",
        manageToken: "secret-token-1",
        status: "confirmed",
        createdAt: new Date(nowMs - 60 * 60 * 1000).toISOString(),
      },
      {
        id: "r2",
        teamName: "Fresh Vipps",
        players: 3,
        captainEmail: "vipps@example.com",
        manageToken: "secret-token-2",
        status: "pending_payment",
        createdAt: new Date(nowMs - 5 * 60 * 1000).toISOString(), // still held
      },
      {
        id: "r3",
        teamName: "Expired Vipps",
        players: 3,
        status: "pending_payment",
        createdAt: new Date(nowMs - 20 * 60 * 1000).toISOString(), // expired > 15m
      },
      {
        id: "r4",
        teamName: "Waitlist Crew",
        players: 4,
        status: "waitlist",
        createdAt: new Date(nowMs - 10 * 60 * 1000).toISOString(),
      },
    ];

    assert.equal(isActivePendingReservation(regs[1], nowMs), true);
    assert.equal(isActivePendingReservation(regs[2], nowMs), false);

    const publicDto = sanitizePublicTournament(tournament, regs, nowMs);
    assert.equal(publicDto.confirmedTeamCount, 1);
    assert.equal(publicDto.bannerImage, null);

    const publicWithBanner = sanitizePublicTournament(
      { ...tournament, bannerImage: "https://example.com/banner.jpg" },
      regs,
      nowMs
    );
    assert.equal(publicWithBanner.bannerImage, "https://example.com/banner.jpg");
    assert.equal(publicDto.activeReservedCount, 2);
    assert.equal(publicDto.spotsLeft, 1);
    assert.equal(publicDto.waitlistCount, 1);
    assert.equal(publicDto.isFull, false);
    assert.deepEqual(publicDto.publicTeams, [{ id: "r1", teamName: "Team Ribbe", players: 4 }]);

    const serialized = JSON.stringify(publicDto);
    assert.equal(serialized.includes("kaptein@example.com"), false);
    assert.equal(serialized.includes("99887766"), false);
    assert.equal(serialized.includes("secret-token"), false);
    assert.equal(serialized.includes("1995"), false);
    assert.equal(serialized.includes("playerBirthYears"), false);

    const hiddenTeamsDto = sanitizePublicTournament(
      { ...tournament, showPublicTeams: false },
      regs,
      nowMs
    );
    assert.deepEqual(hiddenTeamsDto.publicTeams, []);
  });

  it("validates tournament and registration payloads strictly", () => {
    const tBad = validateTournamentInput({
      title: "AB",
      description: "Test",
      date: "2026-12-26",
      time: "16:00",
      allowVipps: false,
      allowTerminal: false,
    });
    assert.equal(tBad.ok, false);

    const tGood = validateTournamentInput({
      title: "2. juledag Cup",
      description: "Stor turnering",
      date: "2026-12-26",
      time: "9:30",
      minPlayersPerTeam: 3,
      maxPlayersPerTeam: 4,
      maxTeams: 8,
      pricingMode: "per_player",
      priceAmount: 375,
    });
    assert.equal(tGood.ok, true);
    if (tGood.ok) {
      assert.equal(tGood.data.time, "09:30");
      assert.equal(tGood.data.slug, "2-juledag-cup");
      assert.equal(tGood.data.bannerImage, null);
    }

    const tOpenNoBanner = validateTournamentInput({
      title: "2. juledag Cup",
      description: "Stor turnering",
      date: "2026-12-26",
      time: "16:00",
      status: "open",
    });
    assert.equal(tOpenNoBanner.ok, false);

    const tBadBanner = validateTournamentInput({
      title: "2. juledag Cup",
      description: "Stor turnering",
      date: "2026-12-26",
      time: "16:00",
      bannerImage: "javascript:alert(1)",
      status: "draft",
    });
    assert.equal(tBadBanner.ok, false);

    const tOpenWithBanner = validateTournamentInput({
      title: "2. juledag Cup",
      description: "Stor turnering",
      date: "2026-12-26",
      time: "16:00",
      priceAmount: 375,
      bannerImage: "https://example.supabase.co/storage/v1/object/public/krsvr-images/tournaments/banner.jpg",
      status: "open",
    });
    assert.equal(tOpenWithBanner.ok, true);

    const tOpenWithRelativeBanner = validateTournamentInput({
      title: "2. juledag Cup",
      description: "Stor turnering",
      date: "2026-12-26",
      time: "16:00",
      priceAmount: 375,
      bannerImage: "/images/turnering-banner.jpg",
      status: "open",
    });
    assert.equal(tOpenWithRelativeBanner.ok, true);

    const rBadSize = validateRegistrationInput(
      {
        teamName: "Lag A",
        players: 5,
        captainName: "Ola",
        captainEmail: "ola@example.com",
        captainPhone: "12345678",
        acceptedTerms: true,
      },
      { minPlayersPerTeam: 3, maxPlayersPerTeam: 4, allowVipps: true, allowTerminal: true }
    );
    assert.equal(rBadSize.ok, false);

    const rMissingYear = validateRegistrationInput(
      {
        teamName: "Neon Phantoms",
        players: 3,
        playerNames: ["Ola", "Kari", ""],
        playerBirthYears: ["2000", "", ""],
        captainName: "Ola",
        captainEmail: "ola@example.com",
        captainPhone: "12345678",
        acceptedTerms: true,
      },
      { minPlayersPerTeam: 3, maxPlayersPerTeam: 4, allowVipps: true, allowTerminal: true }
    );
    assert.equal(rMissingYear.ok, false);

    const rValidWithYears = validateRegistrationInput(
      {
        teamName: "Neon Phantoms",
        players: 3,
        playerNames: ["Ola", "Kari", ""],
        playerBirthYears: ["2000", "2010", ""],
        captainName: "Ola",
        captainEmail: "ola@example.com",
        captainPhone: "12345678",
        acceptedTerms: true,
      },
      { minPlayersPerTeam: 3, maxPlayersPerTeam: 4, allowVipps: true, allowTerminal: true }
    );
    assert.equal(rValidWithYears.ok, true);
    if (rValidWithYears.ok) {
      assert.deepEqual(rValidWithYears.data.playerBirthYears, ["2000", "2010", ""]);
    }
  });

  it("validates birth years and computes player ages and tournament summary", () => {
    const okYears = normalizeAndValidateBirthYears(
      ["1998", 2009, ""],
      3,
      ["Ola", "Kari", ""],
      { requireWhenNamed: true, referenceYear: 2026 }
    );
    assert.equal(okYears.ok, true);
    if (okYears.ok) {
      assert.deepEqual(okYears.data, ["1998", "2009", ""]);
    }

    const shortYear = normalizeAndValidateBirthYears(["98"], 1, ["Ola"], {
      referenceYear: 2026,
    });
    assert.equal(shortYear.ok, false);

    const futureYear = normalizeAndValidateBirthYears(["2030"], 1, ["Ola"], {
      referenceYear: 2026,
    });
    assert.equal(futureYear.ok, false);

    const tooOldYear = normalizeAndValidateBirthYears(["1910"], 1, ["Ola"], {
      referenceYear: 2026,
    });
    assert.equal(tooOldYear.ok, false);

    const namedMissingAllowed = normalizeAndValidateBirthYears(
      [""],
      1,
      ["Ola"],
      { requireWhenNamed: false, referenceYear: 2026 }
    );
    assert.equal(namedMissingAllowed.ok, true);

    assert.equal(calculateAgeFromBirthYear("2000", "2026-12-26"), 26);
    assert.equal(calculateAgeFromBirthYear("2010", 2026), 16);
    assert.equal(calculateAgeFromBirthYear("99", "2026-12-26"), null);
    assert.equal(calculateAgeFromBirthYear("", "2026-12-26"), null);

    const summary = summarizeTournamentAges(
      [
        { status: "confirmed", playerBirthYears: ["2000", "2010", ""] },
        { status: "confirmed", playerBirthYears: ["1994"] },
        { status: "waitlist", playerBirthYears: ["2015"] },
        { status: "cancelled", playerBirthYears: ["2016"] },
      ],
      "2026-12-26"
    );
    assert.deepEqual(summary, {
      count: 3,
      minAge: 16,
      maxAge: 32,
      under18Count: 1,
      allAdult: false,
    });

    const allAdultSummary = summarizeTournamentAges(
      [{ status: "confirmed", playerBirthYears: ["2000", "1998"] }],
      "2026-12-26"
    );
    assert.deepEqual(allAdultSummary, {
      count: 2,
      minAge: 26,
      maxAge: 28,
      under18Count: 0,
      allAdult: true,
    });
  });
});

describe("Tournament SQL security & API RBAC guards", () => {
  it("enforces RLS and revokes anon/authenticated privileges in prisma/sql/tournaments.sql", () => {
    const sql = fs.readFileSync(path.join(ROOT, "prisma/sql/tournaments.sql"), "utf8");
    assert.match(sql, /revoke all on table public\."Tournament" from public;/i);
    assert.match(sql, /revoke all on table public\."Tournament" from anon;/i);
    assert.match(sql, /revoke all on table public\."Tournament" from authenticated;/i);
    assert.match(sql, /revoke all on table public\."TournamentRegistration" from public;/i);
    assert.match(sql, /revoke all on table public\."TournamentRegistration" from anon;/i);
    assert.match(sql, /revoke all on table public\."TournamentRegistration" from authenticated;/i);
    assert.match(sql, /alter table public\."Tournament" enable row level security;/i);
    assert.match(sql, /alter table public\."TournamentRegistration" enable row level security;/i);
  });

  it("protects all admin tournament routes with requireStaffAuth", () => {
    const adminFiles = [
      "app/api/admin/tournaments/route.ts",
      "app/api/admin/tournaments/[id]/route.ts",
      "app/api/admin/tournaments/[id]/registrations/[regId]/route.ts",
      "app/api/admin/tournaments/[id]/registrations/[regId]/refund/route.ts",
    ];
    for (const rel of adminFiles) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.match(src, /requireStaffAuth\(/, `${rel} must call requireStaffAuth`);
    }
    const refundSrc = fs.readFileSync(
      path.join(ROOT, "app/api/admin/tournaments/[id]/registrations/[regId]/refund/route.ts"),
      "utf8"
    );
    assert.match(refundSrc, /allowedRoles:\s*\['admin'\]/);
  });
});
