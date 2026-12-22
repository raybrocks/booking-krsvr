import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSupabaseAdminConfigured } from "@/lib/supabase";
import { requireStaffAuth, resolveAppOrigin } from "@/lib/admin-auth";
import { normalizeEmployeeRole } from "@/lib/admin-auth-core";
import {
  classifyEmployeeAuthStatus,
  createEmployeeWithInviteFlow,
  listAllAuthUsers,
} from "@/lib/employee-invite";
import { getEmployeeInviteDeps } from "@/lib/employee-invite-server";
import { parseOptionalPayRate } from "@/lib/payroll";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const employees = await prisma.employee.findMany({
      orderBy: { createdAt: "desc" },
    });

    const authUserMap = new Map<string, Awaited<ReturnType<typeof listAllAuthUsers>>[number]>();
    if (isSupabaseAdminConfigured()) {
      try {
        const { authAdmin } = getEmployeeInviteDeps();
        const users = await listAllAuthUsers(authAdmin);
        for (const u of users) {
          if (u.email) {
            authUserMap.set(u.email.trim().toLowerCase(), u);
          }
        }
      } catch (e) {
        console.error("Failed to fetch Supabase Auth users", e);
      }
    }

    const enriched = employees.map((emp) => {
      const authUser = authUserMap.get(emp.email.trim().toLowerCase()) || null;
      return {
        ...emp,
        lastLogin: authUser?.last_sign_in_at || null,
        invitedAt: authUser?.invited_at || null,
        emailConfirmedAt: authUser?.email_confirmed_at || null,
        authStatus: classifyEmployeeAuthStatus(authUser),
      };
    });

    return NextResponse.json(enriched);
  } catch (error) {
    console.error("Failed to fetch employees", error);
    return NextResponse.json({ error: "Failed to fetch employees" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: "Supabase service-role-nøkkel mangler på serveren." },
        { status: 500 }
      );
    }

    const data = await req.json();
    const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const role = normalizeEmployeeRole(data.role);

    if (!email || !name) {
      return NextResponse.json({ error: "Navn og e-post må fylles ut." }, { status: 400 });
    }

    const hourlyRateRes = parseOptionalPayRate(data.hourlyRate, "Timelønn");
    if (!hourlyRateRes.ok) {
      return NextResponse.json({ error: hourlyRateRes.error }, { status: 400 });
    }
    const eveningSuppRes = parseOptionalPayRate(
      data.eveningSupplement,
      "Kvelds-/søndagstillegg"
    );
    if (!eveningSuppRes.ok) {
      return NextResponse.json({ error: eveningSuppRes.error }, { status: 400 });
    }

    const result = await createEmployeeWithInviteFlow(getEmployeeInviteDeps(), {
      email,
      name,
      role,
      baseUrl: resolveAppOrigin(req),
      hourlyRate: hourlyRateRes.value,
      eveningSupplement: eveningSuppRes.value,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      {
        success: true,
        employee: result.employee,
        inviteStatus: result.inviteStatus,
        linkType: result.linkType,
        existingAuthUser: result.existingAuthUser,
        warning: result.warning,
      },
      { status: result.status }
    );
  } catch (error: any) {
    console.error("Failed to create employee", error?.message || error);
    return NextResponse.json({ error: "Kunne ikke opprette ansatt." }, { status: 500 });
  }
}
