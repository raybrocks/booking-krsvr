import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/admin-auth";
import { canManageEmployeeResource } from "@/lib/admin-auth-core";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const shift = await prisma.shiftAvailability.findUnique({ where: { id } });
    if (!shift) {
      return NextResponse.json({ error: "Vakt ikke funnet" }, { status: 404 });
    }

    if (!canManageEmployeeResource(auth.employee, shift.employeeId)) {
      return NextResponse.json(
        { error: "Du kan kun slette dine egne vakter." },
        { status: 403 }
      );
    }

    await prisma.shiftAvailability.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to delete shift", error);
    return NextResponse.json(
      { error: "Failed to delete shift", details: error.message },
      { status: 500 }
    );
  }
}
