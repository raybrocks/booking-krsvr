import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PRIMARY_ADMIN_EMAIL,
  evaluateStaffAccess,
  normalizeEmployeeRole,
} from "../lib/admin-auth-core.ts";
import {
  createSignedSetupToken,
  releaseNonceLock,
  tryAcquireNonceLock,
  verifySignedSetupToken,
} from "../lib/pw-setup-token.ts";
import {
  GENERIC_RESET_RESPONSE_MESSAGE,
  buildSetPasswordUrl,
  classifyEmployeeAuthStatus,
  createEmployeeWithInviteFlow,
  requestPasswordResetFlow,
  resendEmployeeInviteFlow,
  sanitizeOtpType,
  validatePasswordStrength,
} from "../lib/employee-invite.ts";

function createInMemoryHarness(seed = {}) {
  const employees = new Map();
  for (const emp of seed.employees || []) {
    employees.set(emp.email.toLowerCase(), { ...emp });
  }

  const authUsers = new Map();
  for (const user of seed.authUsers || []) {
    authUsers.set(user.id, { ...user });
  }

  let seq = 1;
  const sentEmails = [];
  const generatedLinks = [];

  const repo = {
    async findByEmail(email) {
      return employees.get(email.toLowerCase()) || null;
    },
    async create(data) {
      const record = { id: `emp_${seq++}`, ...data };
      employees.set(record.email.toLowerCase(), record);
      return record;
    },
    async deleteById(id) {
      for (const [key, emp] of employees.entries()) {
        if (emp.id === id) {
          employees.delete(key);
        }
      }
    },
  };

  const authAdmin = {
    async listUsers({ page = 1, perPage = 200 } = {}) {
      if (seed.failListUsers) {
        return { data: null, error: { message: "Auth listUsers unavailable" } };
      }
      const all = Array.from(authUsers.values());
      const start = (page - 1) * perPage;
      return {
        data: { users: all.slice(start, start + perPage) },
        error: null,
      };
    },
    async generateLink({ type, email, options }) {
      if (seed.failGenerateLink) {
        return { data: null, error: { message: "Supabase Auth rate limit" } };
      }
      const normalized = email.toLowerCase();
      let targetUser = Array.from(authUsers.values()).find(
        (u) => (u.email || "").toLowerCase() === normalized
      );
      if (!targetUser && type === "invite") {
        targetUser = {
          id: `auth_${seq++}`,
          email: normalized,
          email_confirmed_at: null,
          last_sign_in_at: null,
          invited_at: new Date().toISOString(),
        };
        authUsers.set(targetUser.id, targetUser);
      }
      if (!targetUser) {
        return { data: null, error: { message: "User not found" } };
      }
      const tokenHash = `tok_${type}_${seq++}`;
      generatedLinks.push({ type, email: normalized, options });
      return {
        data: {
          properties: {
            hashed_token: tokenHash,
            action_link: `https://example.supabase.co/auth/v1/verify?token=${tokenHash}`,
          },
          user: targetUser,
        },
        error: null,
      };
    },
    async deleteUser(id) {
      authUsers.delete(id);
      return { error: null };
    },
  };

  const sendEmail = async (to, name, inviteUrl, mode) => {
    if (seed.failEmail) {
      return { ok: false, error: "Resend rejected message" };
    }
    sentEmails.push({ to, name, inviteUrl, mode });
    return { ok: true };
  };

  return {
    employees,
    authUsers,
    sentEmails,
    generatedLinks,
    repo,
    authAdmin,
    sendEmail,
  };
}

describe("Staff access control (evaluateStaffAccess)", () => {
  it("allows active administrator and active gamemaster on staff routes", () => {
    const admin = evaluateStaffAccess(
      "admin@krsvr.no",
      { id: "1", email: "admin@krsvr.no", name: "Admin", role: "admin", isActive: true },
      ["admin", "gamemaster"]
    );
    assert.equal(admin.ok, true);

    const gm = evaluateStaffAccess(
      "gm@krsvr.no",
      { id: "2", email: "gm@krsvr.no", name: "GM", role: "gamemaster", isActive: true },
      ["admin", "gamemaster"]
    );
    assert.equal(gm.ok, true);
    if (gm.ok) {
      assert.equal(gm.employee.role, "gamemaster");
    }
  });

  it("blocks gamemaster on admin-only routes while keeping admin allowed", () => {
    const gmBlocked = evaluateStaffAccess(
      "gm@krsvr.no",
      { id: "2", email: "gm@krsvr.no", name: "GM", role: "gamemaster", isActive: true },
      ["admin"]
    );
    assert.equal(gmBlocked.ok, false);
    if (!gmBlocked.ok) {
      assert.equal(gmBlocked.status, 403);
    }
  });

  it("rejects unauthorized users without Employee row and rejects deactivated users (including primary admin)", () => {
    const unknown = evaluateStaffAccess("stranger@example.com", null);
    assert.equal(unknown.ok, false);
    if (!unknown.ok) assert.equal(unknown.status, 403);

    const deactivated = evaluateStaffAccess("gm@krsvr.no", {
      id: "2",
      email: "gm@krsvr.no",
      name: "GM",
      role: "gamemaster",
      isActive: false,
    });
    assert.equal(deactivated.ok, false);
    if (!deactivated.ok) assert.equal(deactivated.status, 403);

    const deactivatedPrimary = evaluateStaffAccess(PRIMARY_ADMIN_EMAIL, {
      id: "0",
      email: PRIMARY_ADMIN_EMAIL,
      name: "Primary",
      role: "admin",
      isActive: false,
    });
    assert.equal(deactivatedPrimary.ok, false);
    if (!deactivatedPrimary.ok) assert.equal(deactivatedPrimary.status, 403);

    const unauthenticated = evaluateStaffAccess("", null);
    assert.equal(unauthenticated.ok, false);
    if (!unauthenticated.ok) assert.equal(unauthenticated.status, 401);
  });
});

describe("Employee invite flow (Supabase Auth Admin API)", () => {
  it("creates Employee, generates one-time invite link, and dispatches Resend invite email", async () => {
    const h = createInMemoryHarness();
    const res = await createEmployeeWithInviteFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      {
        email: "NewGM@krsvr.no",
        name: "Ny Gamemaster",
        role: "gamemaster",
        baseUrl: "https://www.krsvr.no",
      }
    );

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.inviteStatus, "invite_sent");
      assert.equal(res.linkType, "invite");
      assert.equal(res.employee.role, "gamemaster");
    }
    assert.equal(h.employees.has("newgm@krsvr.no"), true);
    assert.equal(h.authUsers.size, 1);
    assert.equal(h.sentEmails.length, 1);
    assert.match(
      h.sentEmails[0].inviteUrl,
      /^https:\/\/www\.krsvr\.no\/admin\/set-password\?token_hash=tok_invite_.*&type=invite$/
    );
    assert.equal(h.sentEmails[0].inviteUrl.includes("register=true"), false);
  });

  it("preserves existing confirmed Auth user and issues a recovery link instead of deleting user", async () => {
    const h = createInMemoryHarness({
      authUsers: [
        {
          id: "auth_existing",
          email: "existing@krsvr.no",
          email_confirmed_at: "2026-10-01T10:00:00Z",
          last_sign_in_at: "2026-12-01T12:00:00Z",
        },
      ],
    });

    const res = await createEmployeeWithInviteFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      {
        email: "existing@krsvr.no",
        name: "Eksisterende",
        role: "admin",
        baseUrl: "https://www.krsvr.no",
      }
    );

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.inviteStatus, "recovery_sent");
      assert.equal(res.linkType, "recovery");
      assert.equal(res.existingAuthUser, true);
    }
    assert.equal(h.authUsers.has("auth_existing"), true);
    assert.equal(h.sentEmails[0].mode, "recovery");
  });

  it("rolls back Employee row if Supabase Auth generateLink fails (no partial state)", async () => {
    const h = createInMemoryHarness({ failGenerateLink: true });
    const res = await createEmployeeWithInviteFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      {
        email: "broken@krsvr.no",
        name: "Feilet",
        role: "gamemaster",
        baseUrl: "https://www.krsvr.no",
      }
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 502);
    }
    assert.equal(h.employees.size, 0);
    assert.equal(h.sentEmails.length, 0);
  });

  it("keeps Employee & Auth account when email delivery fails so admin can resend invite", async () => {
    const h = createInMemoryHarness({ failEmail: true });
    const res = await createEmployeeWithInviteFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      {
        email: "mailfail@krsvr.no",
        name: "Mail Feil",
        role: "admin",
        baseUrl: "https://www.krsvr.no",
      }
    );

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.inviteStatus, "email_failed");
      assert.ok(res.warning);
    }
    assert.equal(h.employees.has("mailfail@krsvr.no"), true);
    assert.equal(h.authUsers.size, 1);
  });

  it("rejects duplicate employee email with 409", async () => {
    const h = createInMemoryHarness({
      employees: [
        { id: "e1", email: "dup@krsvr.no", name: "Dup", role: "admin", isActive: true },
      ],
    });
    const res = await createEmployeeWithInviteFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      {
        email: "DUP@krsvr.no",
        name: "Dup 2",
        role: "admin",
        baseUrl: "https://www.krsvr.no",
      }
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.status, 409);
  });
});

describe("Resend invite & password reset flows", () => {
  it("replaces pending/expired unconfirmed Auth stub on resend and blocks deactivated employees", async () => {
    const h = createInMemoryHarness({
      authUsers: [
        {
          id: "auth_pending",
          email: "pending@krsvr.no",
          email_confirmed_at: null,
          last_sign_in_at: null,
          invited_at: "2026-12-01T10:00:00Z",
        },
      ],
    });

    const resent = await resendEmployeeInviteFlow(
      { authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      {
        employee: {
          id: "e_p",
          email: "pending@krsvr.no",
          name: "Pending",
          role: "gamemaster",
          isActive: true,
        },
        baseUrl: "https://www.krsvr.no",
      }
    );

    assert.equal(resent.ok, true);
    assert.equal(h.authUsers.has("auth_pending"), false);
    assert.equal(h.authUsers.size, 1);
    assert.equal(h.sentEmails[0].mode, "invite");

    const blocked = await resendEmployeeInviteFlow(
      { authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      {
        employee: {
          id: "e_inactive",
          email: "inactive@krsvr.no",
          name: "Inactive",
          role: "gamemaster",
          isActive: false,
        },
        baseUrl: "https://www.krsvr.no",
      }
    );
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.status, 400);
  });

  it("sends recovery email for active employee without leaking user existence on unknown/deactivated email", async () => {
    const h = createInMemoryHarness({
      employees: [
        { id: "e1", email: "active@krsvr.no", name: "Active", role: "admin", isActive: true },
        { id: "e2", email: "disabled@krsvr.no", name: "Disabled", role: "admin", isActive: false },
      ],
      authUsers: [
        {
          id: "a1",
          email: "active@krsvr.no",
          email_confirmed_at: "2026-12-01T10:00:00Z",
          last_sign_in_at: "2026-12-02T10:00:00Z",
        },
        {
          id: "a2",
          email: "disabled@krsvr.no",
          email_confirmed_at: "2026-12-01T10:00:00Z",
          last_sign_in_at: "2026-12-02T10:00:00Z",
        },
      ],
    });

    const okRes = await requestPasswordResetFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      { email: "active@krsvr.no", baseUrl: "https://www.krsvr.no" }
    );
    assert.equal(okRes.dispatched, true);
    assert.equal(okRes.message, GENERIC_RESET_RESPONSE_MESSAGE);
    assert.equal(h.sentEmails.length, 1);
    assert.equal(h.sentEmails[0].mode, "recovery");

    const disabledRes = await requestPasswordResetFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      { email: "disabled@krsvr.no", baseUrl: "https://www.krsvr.no" }
    );
    assert.equal(disabledRes.dispatched, false);
    assert.equal(disabledRes.message, GENERIC_RESET_RESPONSE_MESSAGE);

    const unknownRes = await requestPasswordResetFlow(
      { repo: h.repo, authAdmin: h.authAdmin, sendEmail: h.sendEmail },
      { email: "unknown@example.com", baseUrl: "https://www.krsvr.no" }
    );
    assert.equal(unknownRes.dispatched, false);
    assert.equal(unknownRes.message, GENERIC_RESET_RESPONSE_MESSAGE);
    assert.equal(h.sentEmails.length, 1);
  });

  it("validates OTP types, password strength, URL building, and auth status classification", () => {
    assert.equal(sanitizeOtpType("invite"), "invite");
    assert.equal(sanitizeOtpType("recovery"), "recovery");
    assert.equal(sanitizeOtpType("signup"), null);
    assert.equal(sanitizeOtpType("magiclink"), null);

    assert.equal(validatePasswordStrength("short").valid, false);
    assert.equal(validatePasswordStrength("validPass123").valid, true);

    assert.equal(
      buildSetPasswordUrl("https://www.krsvr.no/", "hash_123", "invite"),
      "https://www.krsvr.no/admin/set-password?token_hash=hash_123&type=invite"
    );

    assert.equal(classifyEmployeeAuthStatus(null), "missing_auth");
    assert.equal(
      classifyEmployeeAuthStatus({ id: "1", email_confirmed_at: null, last_sign_in_at: null }),
      "pending_invite"
    );
    assert.equal(
      classifyEmployeeAuthStatus({
        id: "1",
        email_confirmed_at: "2026-12-01T10:00:00Z",
        last_sign_in_at: null,
      }),
      "active"
    );
    assert.equal(normalizeEmployeeRole("gamemaster"), "gamemaster");
    assert.equal(normalizeEmployeeRole("unknown"), "admin");
  });
});

describe("Cryptographic pw_setup token verification (anti-forgery, user-binding, flow-binding, expiry, single-use, concurrency)", () => {
  const SECRET = "test-service-role-secret-value";
  const UID = "auth_user_123";
  const NONCE = "nonce_abc_123";
  const NOW = 1_765_000_000;

  it("rejects static forged cookie ('1'), tampered payload, tampered signature, and wrong secret", () => {
    const validToken = createSignedSetupToken({
      uid: UID,
      nonce: NONCE,
      exp: NOW + 900,
      flow: "invite",
      secret: SECRET,
    });

    const staticForge = verifySignedSetupToken({
      token: "1",
      expectedUid: UID,
      expectedNonce: NONCE,
      expectedFlow: "invite",
      serverExp: NOW + 900,
      nowSeconds: NOW,
      secret: SECRET,
    });
    assert.equal(staticForge.ok, false);

    const [payloadB64, sigB64] = validToken.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ uid: "attacker", nonce: NONCE, exp: NOW + 900, flow: "invite" }),
      "utf8"
    ).toString("base64url");
    assert.equal(
      verifySignedSetupToken({
        token: `${tamperedPayload}.${sigB64}`,
        expectedUid: "attacker",
        expectedNonce: NONCE,
        expectedFlow: "invite",
        serverExp: NOW + 900,
        nowSeconds: NOW,
        secret: SECRET,
      }).ok,
      false
    );

    const wrongSecret = verifySignedSetupToken({
      token: `${payloadB64}.${sigB64}`,
      expectedUid: UID,
      expectedNonce: NONCE,
      expectedFlow: "invite",
      serverExp: NOW + 900,
      nowSeconds: NOW,
      secret: "other-secret",
    });
    assert.equal(wrongSecret.ok, false);
  });

  it("enforces strict user binding and flow binding", () => {
    const token = createSignedSetupToken({
      uid: UID,
      nonce: NONCE,
      exp: NOW + 900,
      flow: "invite",
      secret: SECRET,
    });
    const uidMismatch = verifySignedSetupToken({
      token,
      expectedUid: "other_user_999",
      expectedNonce: NONCE,
      expectedFlow: "invite",
      serverExp: NOW + 900,
      nowSeconds: NOW,
      secret: SECRET,
    });
    assert.equal(uidMismatch.ok, false);
    if (!uidMismatch.ok) assert.equal(uidMismatch.reason, "uid_mismatch");

    const flowMismatch = verifySignedSetupToken({
      token,
      expectedUid: UID,
      expectedNonce: NONCE,
      expectedFlow: "recovery",
      serverExp: NOW + 900,
      nowSeconds: NOW,
      secret: SECRET,
    });
    assert.equal(flowMismatch.ok, false);
    if (!flowMismatch.ok) assert.equal(flowMismatch.reason, "flow_mismatch");
  });

  it("rejects expired tokens (both cookie exp and server app_metadata exp)", () => {
    const token = createSignedSetupToken({
      uid: UID,
      nonce: NONCE,
      exp: NOW + 900,
      flow: "recovery",
      secret: SECRET,
    });

    const expiredClock = verifySignedSetupToken({
      token,
      expectedUid: UID,
      expectedNonce: NONCE,
      expectedFlow: "recovery",
      serverExp: NOW + 900,
      nowSeconds: NOW + 901,
      secret: SECRET,
    });
    assert.equal(expiredClock.ok, false);
    if (!expiredClock.ok) assert.equal(expiredClock.reason, "expired");

    const expiredServerSide = verifySignedSetupToken({
      token,
      expectedUid: UID,
      expectedNonce: NONCE,
      expectedFlow: "recovery",
      serverExp: NOW - 1,
      nowSeconds: NOW,
      secret: SECRET,
    });
    assert.equal(expiredServerSide.ok, false);
    if (!expiredServerSide.ok) assert.equal(expiredServerSide.reason, "expired");
  });

  it("accepts valid token once, blocks replay after consume, and blocks concurrent in-flight lock reuse", () => {
    const token = createSignedSetupToken({
      uid: UID,
      nonce: NONCE,
      exp: NOW + 900,
      flow: "invite",
      secret: SECRET,
    });

    assert.equal(tryAcquireNonceLock(NONCE), true);
    assert.equal(tryAcquireNonceLock(NONCE), false);
    releaseNonceLock(NONCE);

    const first = verifySignedSetupToken({
      token,
      expectedUid: UID,
      expectedNonce: NONCE,
      expectedFlow: "invite",
      serverExp: NOW + 900,
      nowSeconds: NOW + 60,
      secret: SECRET,
    });
    assert.equal(first.ok, true);

    const replayAfterConsume = verifySignedSetupToken({
      token,
      expectedUid: UID,
      expectedNonce: null,
      expectedFlow: null,
      serverExp: null,
      nowSeconds: NOW + 61,
      secret: SECRET,
    });
    assert.equal(replayAfterConsume.ok, false);

    const replayAfterRotate = verifySignedSetupToken({
      token,
      expectedUid: UID,
      expectedNonce: "newer_nonce_xyz",
      expectedFlow: "invite",
      serverExp: NOW + 960,
      nowSeconds: NOW + 61,
      secret: SECRET,
    });
    assert.equal(replayAfterRotate.ok, false);
    if (!replayAfterRotate.ok) assert.equal(replayAfterRotate.reason, "nonce_mismatch");
  });
});
