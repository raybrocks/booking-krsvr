export type StaffRole = "admin" | "gamemaster";

export interface StaffEmployeeRecord {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  hourlyRate?: number | null;
  eveningSupplement?: number | null;
}

export const PRIMARY_ADMIN_EMAIL = "post@krsvr.no";

export function normalizeEmployeeRole(raw: unknown): StaffRole {
  return typeof raw === "string" && raw.trim().toLowerCase() === "gamemaster"
    ? "gamemaster"
    : "admin";
}

/**
 * Checks whether an employee can manage another employee's shift or time-entry resource.
 */
export function canManageEmployeeResource(
  actor: Pick<StaffEmployeeRecord, "id" | "role">,
  targetEmployeeId: string
): boolean {
  return normalizeEmployeeRole(actor.role) === "admin" || actor.id === targetEmployeeId;
}

export type StaffAccessResult =
  | { ok: true; employee: StaffEmployeeRecord }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Evaluates whether an authenticated email + Employee record grants staff access.
 * Deactivated Employee rows (including primary admin if explicitly deactivated) are always rejected.
 */
export function evaluateStaffAccess(
  email: string | null | undefined,
  employee: StaffEmployeeRecord | null,
  allowedRoles: StaffRole[] = ["admin", "gamemaster"]
): StaffAccessResult {
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalizedEmail) {
    return { ok: false, status: 401, error: "Not authenticated" };
  }

  if (employee) {
    if (!employee.isActive) {
      return {
        ok: false,
        status: 403,
        error: "Kontoen din er deaktivert. Kontakt administrator.",
      };
    }

    const role = normalizeEmployeeRole(employee.role);
    if (!allowedRoles.includes(role)) {
      return {
        ok: false,
        status: 403,
        error: "Du har ikke tilstrekkelige rettigheter til denne handlingen.",
      };
    }

    return {
      ok: true,
      employee: {
        ...employee,
        role,
      },
    };
  }

  // Fallback only if primary admin has not yet been seeded into Employee table
  if (normalizedEmail === PRIMARY_ADMIN_EMAIL && allowedRoles.includes("admin")) {
    return {
      ok: true,
      employee: {
        id: "primary-admin",
        email: PRIMARY_ADMIN_EMAIL,
        name: "Raymond",
        role: "admin",
        isActive: true,
        hourlyRate: null,
        eveningSupplement: null,
      },
    };
  }

  return { ok: false, status: 403, error: "Access denied" };
}
