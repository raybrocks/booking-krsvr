import { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { prisma } from "@/lib/prisma";
import {
  evaluateStaffAccess,
  type StaffEmployeeRecord,
  type StaffRole,
} from "@/lib/admin-auth-core";

export type StaffAuthResult =
  | { ok: true; user: User; employee: StaffEmployeeRecord }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Verifies a valid Supabase session (cookie or Bearer token) and an active Employee row.
 */
export async function requireStaffAuth(
  req?: Request | NextRequest,
  options?: { allowedRoles?: StaffRole[] }
): Promise<StaffAuthResult> {
  const authHeader = req?.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.substring(7)
    : undefined;
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // Readonly in route-handler guard checks
        },
      },
    }
  );

  const {
    data: { user },
  } = await (bearerToken ? supabase.auth.getUser(bearerToken) : supabase.auth.getUser());

  if (!user || !user.email) {
    return { ok: false, status: 401, error: "Not authenticated" };
  }

  const employee = await prisma.employee.findUnique({
    where: { email: user.email.toLowerCase() },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      hourlyRate: true,
      eveningSupplement: true,
    },
  });

  const access = evaluateStaffAccess(user.email, employee, options?.allowedRoles);
  if (!access.ok) {
    return access;
  }

  return {
    ok: true,
    user,
    employee: access.employee,
  };
}

/**
 * Resolves the canonical application origin without trusting arbitrary Host headers in production.
 */
export function resolveAppOrigin(req: NextRequest): string {
  const configured =
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  const origin = req.nextUrl.origin;
  const isLocal =
    origin.startsWith("http://localhost:") ||
    origin.startsWith("http://127.0.0.1:") ||
    origin === "http://localhost" ||
    origin === "http://127.0.0.1";

  if (process.env.NODE_ENV === "production" && !isLocal) {
    return "https://www.krsvr.no";
  }

  return origin;
}
