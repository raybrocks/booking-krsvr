import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSupabaseAdminConfigured } from "@/lib/supabase";
import { requireStaffAuth, resolveAppOrigin } from "@/lib/admin-auth";
import { resendEmployeeInviteFlow } from "@/lib/employee-invite";
import { getEmployeeInviteDeps } from "@/lib/employee-invite-server";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    const employee = await prisma.employee.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
      },
    });

    if (!employee) {
      return NextResponse.json({ error: "Ansatt ikke funnet." }, { status: 404 });
    }

    const { authAdmin, sendEmail } = getEmployeeInviteDeps();
    const result = await resendEmployeeInviteFlow(
      { authAdmin, sendEmail },
      {
        employee,
        baseUrl: resolveAppOrigin(req),
      }
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      success: true,
      linkType: result.linkType,
      existingAuthUser: result.existingAuthUser,
    });
  } catch (error: any) {
    console.error("Failed to resend employee invite", error?.message || error);
    return NextResponse.json(
      { error: "Kunne ikke sende ny invitasjon." },
      { status: 500 }
    );
  }
}
