import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/admin-auth";
import { canManageEmployeeResource } from "@/lib/admin-auth-core";

const TIME_ENTRY_EMPLOYEE_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  hourlyRate: true,
  eveningSupplement: true,
} as const;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffAuth(request, { allowedRoles: ["admin", "gamemaster"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const entry = await prisma.timeEntry.findUnique({
      where: { id },
      select: { id: true, employeeId: true },
    });

    if (!entry) {
      return NextResponse.json({ error: "Timeføring ikke funnet." }, { status: 404 });
    }

    if (!canManageEmployeeResource(auth.employee, entry.employeeId)) {
      return NextResponse.json(
        { error: "Du kan kun oppdatere egne timeføringer." },
        { status: 403 }
      );
    }

    const data = await request.json();
    if (typeof data.invoiced !== "boolean") {
      return NextResponse.json(
        { error: "Feltet 'invoiced' må være true eller false." },
        { status: 400 }
      );
    }

    const updated = await prisma.timeEntry.update({
      where: { id },
      data: {
        invoicedAt: data.invoiced ? new Date() : null,
      },
      include: { employee: { select: TIME_ENTRY_EMPLOYEE_SELECT } },
    });

    return NextResponse.json({ success: true, entry: updated });
  } catch (error: unknown) {
    console.error("Failed to update time entry:", error);
    const message = error instanceof Error ? error.message : "Failed to update time entry";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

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

    const entry = await prisma.timeEntry.findUnique({
      where: { id },
      select: { id: true, employeeId: true },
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
  } catch (error: unknown) {
    console.error("Failed to delete time entry:", error);
    const message = error instanceof Error ? error.message : "Failed to delete time entry";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
