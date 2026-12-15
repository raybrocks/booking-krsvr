import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/admin-auth";
import { canManageEmployeeResource } from "@/lib/admin-auth-core";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffAuth(request, { allowedRoles: ["admin", "gamemaster"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;

    // Sjekk om timeføringen eksisterer
    const entry = await prisma.timeEntry.findUnique({
      where: { id },
      include: { employee: true },
    });

    if (!entry) {
      return NextResponse.json({ error: "Time entry not found" }, { status: 404 });
    }

    if (!canManageEmployeeResource(auth.employee, entry.employeeId)) {
      return NextResponse.json(
        { error: "You can only delete your own time entries" },
        { status: 403 }
      );
    }

    await prisma.timeEntry.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to delete time entry:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
