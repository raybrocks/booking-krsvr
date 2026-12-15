import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { canManageEmployeeResource } from "../lib/admin-auth-core.ts";
import {
  CLOSED_DAY_NOTES_SETTING_KEY,
  DISABLED_HEADSETS_SETTING_KEY,
  NEWSLETTER_DRAFTS_SETTING_KEY,
  PUBLIC_SETTING_KEYS,
  TACTICAL_ARENA_CATALOG_SETTING_KEY,
  isPublicSettingKey,
} from "../lib/settings-keys.ts";

const ROOT = process.cwd();

function collectRouteFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectRouteFiles(full));
    } else if (entry.name === "route.ts") {
      results.push(full);
    }
  }
  return results.sort();
}

describe("Public settings allowlist (P0)", () => {
  it("allows only general and pricing publicly and blocks all internal keys", () => {
    assert.deepEqual(Array.from(PUBLIC_SETTING_KEYS).sort(), ["general", "pricing"]);
    assert.equal(isPublicSettingKey("general"), true);
    assert.equal(isPublicSettingKey("pricing"), true);

    assert.equal(isPublicSettingKey(CLOSED_DAY_NOTES_SETTING_KEY), false);
    assert.equal(isPublicSettingKey(DISABLED_HEADSETS_SETTING_KEY), false);
    assert.equal(isPublicSettingKey(NEWSLETTER_DRAFTS_SETTING_KEY), false);
    assert.equal(isPublicSettingKey(TACTICAL_ARENA_CATALOG_SETTING_KEY), false);
    assert.equal(isPublicSettingKey("arbitrary_new_internal_key"), false);
  });

  it("enforces requireStaffAuth(['admin']) and allowlist on PUT /api/settings and POST /api/settings/[key]", () => {
    const settingsRoute = fs.readFileSync(
      path.join(ROOT, "app/api/settings/route.ts"),
      "utf8"
    );
    const settingsKeyRoute = fs.readFileSync(
      path.join(ROOT, "app/api/settings/[key]/route.ts"),
      "utf8"
    );

    assert.match(
      settingsRoute,
      /requireStaffAuth\(req,\s*\{\s*allowedRoles:\s*\["admin"\]\s*\}\)/
    );
    assert.match(settingsRoute, /isPublicSettingKey/);

    assert.match(
      settingsKeyRoute,
      /requireStaffAuth\(req,\s*\{\s*allowedRoles:\s*\["admin"\]\s*\}\)/
    );
    assert.match(settingsKeyRoute, /isPublicSettingKey/);
  });
});

describe("Employee resource ownership (shifts & time entries)", () => {
  it("restricts gamemaster to own employeeId while allowing admin for all", () => {
    const admin = { id: "emp_admin", role: "admin" };
    const gm = { id: "emp_gm1", role: "gamemaster" };

    assert.equal(canManageEmployeeResource(admin, "emp_gm1"), true);
    assert.equal(canManageEmployeeResource(admin, "emp_gm2"), true);
    assert.equal(canManageEmployeeResource(gm, "emp_gm1"), true);
    assert.equal(canManageEmployeeResource(gm, "emp_gm2"), false);
  });
});

describe("RBAC guard coverage across all /api/admin/* and privileged routes", () => {
  it("ensures 100% of /api/admin/*/route.ts files enforce requireStaffAuth", () => {
    const adminRoutes = collectRouteFiles(path.join(ROOT, "app/api/admin"));
    assert.ok(adminRoutes.length >= 35, `Expected >= 35 admin routes, got ${adminRoutes.length}`);

    for (const filePath of adminRoutes) {
      const content = fs.readFileSync(filePath, "utf8");
      const rel = path.relative(ROOT, filePath);
      assert.match(
        content,
        /requireStaffAuth\(/,
        `Missing requireStaffAuth() call in ${rel}`
      );
    }
  });

  it("enforces admin-only allowedRoles on finance, Fiken, employees, settings, and Vipps admin endpoints", () => {
    const adminOnlyFiles = [
      "app/api/admin/employees/route.ts",
      "app/api/admin/employees/[id]/route.ts",
      "app/api/admin/employees/[id]/resend-invite/route.ts",
      "app/api/admin/fiken/customers/route.ts",
      "app/api/admin/fiken/invoice-draft/route.ts",
      "app/api/admin/receipts/route.ts",
      "app/api/admin/receipts/daily-summary/route.ts",
      "app/api/admin/settings/route.ts",
      "app/api/vipps/refund/route.ts",
      "app/api/vipps/capture/route.ts",
      "app/api/vipps/cancel/route.ts",
      "app/api/vipps/get-webhooks/route.ts",
      "app/api/vipps/register-webhook/route.ts",
      "app/api/debug-vipps/route.ts",
      "app/api/env-check/route.ts",
    ];

    for (const rel of adminOnlyFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.match(
        content,
        /allowedRoles:\s*\[\s*['"]admin['"]\s*\]/,
        `Expected admin-only allowedRoles in ${rel}`
      );
      assert.doesNotMatch(
        content,
        /allowedRoles:\s*\[[^\]]*gamemaster/,
        `Unexpected gamemaster role in admin-only route ${rel}`
      );
    }
  });

  it("allows both admin and gamemaster on operative routes, discount codes, newsletter drafts/preview, and CMS writes", () => {
    const staffAllowedFiles = [
      "app/api/admin/bookings/route.ts",
      "app/api/admin/bookings/[id]/route.ts",
      "app/api/admin/bookings/[id]/session-plan/route.ts",
      "app/api/admin/bookings/[id]/session-plan/pdf/route.ts",
      "app/api/admin/tactical-catalog/route.ts",
      "app/api/admin/headsets/route.ts",
      "app/api/admin/closed-notes/route.ts",
      "app/api/admin/slots/toggle-block/route.ts",
      "app/api/admin/discount-codes/route.ts",
      "app/api/admin/discount-codes/[id]/route.ts",
      "app/api/admin/newsletter/drafts/route.ts",
      "app/api/admin/newsletter/preview/route.ts",
      "app/api/experiences/route.ts",
      "app/api/experiences/[id]/route.ts",
      "app/api/experience-types/route.ts",
      "app/api/experience-types/[id]/route.ts",
      "app/api/testimonials/route.ts",
      "app/api/testimonials/[id]/route.ts",
      "app/api/upload/route.ts",
    ];

    for (const rel of staffAllowedFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.match(
        content,
        /allowedRoles:\s*\[\s*['"]admin['"]\s*,\s*['"]gamemaster['"]\s*\]/,
        `Expected ['admin', 'gamemaster'] allowedRoles in ${rel}`
      );
    }
  });

  it("protects CSV/all customer export in newsletter/subscribers for admin only while keeping newsletter opt-in/sync open to gamemaster", () => {
    const content = fs.readFileSync(
      path.join(ROOT, "app/api/admin/newsletter/subscribers/route.ts"),
      "utf8"
    );
    assert.match(content, /isListExport\s*\?\s*\['admin'\]\s*:\s*\['admin',\s*'gamemaster'\]/);
  });
});
