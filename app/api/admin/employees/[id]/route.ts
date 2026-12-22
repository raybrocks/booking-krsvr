import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSupabaseAdminConfigured, supabaseAdmin } from "@/lib/supabase";
import { requireStaffAuth } from "@/lib/admin-auth";
import { PRIMARY_ADMIN_EMAIL, normalizeEmployeeRole } from "@/lib/admin-auth-core";
import { findAuthUserByEmail } from "@/lib/employee-invite";
import { getEmployeeInviteDeps } from "@/lib/employee-invite-server";
import { parseOptionalPayRate } from "@/lib/payroll";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const employee = await prisma.employee.findUnique({ where: { id } });
    if (!employee) {
      return NextResponse.json({ error: "Ansatt ikke funnet." }, { status: 404 });
    }

    if (employee.email.toLowerCase() === PRIMARY_ADMIN_EMAIL) {
      return NextResponse.json(
        { error: "Hovedkontoen kan ikke slettes." },
        { status: 400 }
      );
    }

    if (employee.email.toLowerCase() === auth.employee.email.toLowerCase()) {
      return NextResponse.json(
        { error: "Du kan ikke slette din egen innloggede konto." },
        { status: 400 }
      );
    }

    await prisma.employee.delete({ where: { id } });

    if (isSupabaseAdminConfigured()) {
      try {
        const { authAdmin } = getEmployeeInviteDeps();
        const authUser = await findAuthUserByEmail(authAdmin, employee.email);
        if (authUser) {
          await supabaseAdmin.auth.admin.deleteUser(authUser.id);
        }
      } catch (authErr) {
        console.error("Failed to delete employee from Supabase Auth", authErr);
      }
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to delete employee", error?.message || error);
    return NextResponse.json({ error: "Kunne ikke slette ansatt." }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Ansatt ikke funnet." }, { status: 404 });
    }

    const data = await req.json();
    const isPrimary = existing.email.toLowerCase() === PRIMARY_ADMIN_EMAIL;
    const isSelf = existing.email.toLowerCase() === auth.employee.email.toLowerCase();

    const nextIsActive =
      typeof data.isActive === "boolean" ? data.isActive : existing.isActive;
    const nextRole =
      data.role !== undefined ? normalizeEmployeeRole(data.role) : existing.role;
    const nextName =
      typeof data.name === "string" && data.name.trim().length > 0
        ? data.name.trim()
        : existing.name;

    let nextHourlyRate = existing.hourlyRate;
    if (Object.prototype.hasOwnProperty.call(data, "hourlyRate")) {
      const parsed = parseOptionalPayRate(data.hourlyRate, "Timelønn");
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      nextHourlyRate = parsed.value;
    }

    let nextEveningSupplement = existing.eveningSupplement;
    if (Object.prototype.hasOwnProperty.call(data, "eveningSupplement")) {
      const parsed = parseOptionalPayRate(data.eveningSupplement, "Kvelds-/søndagstillegg");
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      nextEveningSupplement = parsed.value;
    }

    if ((isPrimary || isSelf) && (!nextIsActive || nextRole !== "admin")) {
      return NextResponse.json(
        {
          error: isPrimary
            ? "Hovedkontoen kan ikke deaktiveres eller miste admin-rolle."
            : "Du kan ikke deaktivere eller nedgradere din egen innloggede konto.",
        },
        { status: 400 }
      );
    }

    const updated = await prisma.employee.update({
      where: { id },
      data: {
        name: nextName,
        role: nextRole,
        isActive: nextIsActive,
        hourlyRate: nextHourlyRate,
        eveningSupplement: nextEveningSupplement,
      },
    });

    // Defense in depth: sync ban status in Supabase Auth when toggling active flag
    if (typeof data.isActive === "boolean" && isSupabaseAdminConfigured()) {
      try {
        const { authAdmin } = getEmployeeInviteDeps();
        const authUser = await findAuthUserByEmail(authAdmin, existing.email);
        if (authUser) {
          await supabaseAdmin.auth.admin.updateUserById(authUser.id, {
            ban_duration: nextIsActive ? "none" : "876000h",
          });
        }
      } catch (authErr) {
        console.error("Failed to sync employee ban status in Supabase Auth", authErr);
      }
    }

    return NextResponse.json({ success: true, employee: updated });
  } catch (error: any) {
    console.error("Failed to update employee", error?.message || error);
    return NextResponse.json({ error: "Kunne ikke oppdatere ansatt." }, { status: 500 });
  }
}
