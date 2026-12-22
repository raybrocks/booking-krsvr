import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/admin-auth";
import { normalizeEmployeeRole } from "@/lib/admin-auth-core";
import { isValidIsoDate } from "@/lib/payroll";

export async function PATCH(request: Request) {
  try {
    const auth = await requireStaffAuth(request, { allowedRoles: ["admin", "gamemaster"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const data = await request.json();
    if (typeof data.invoiced !== "boolean") {
      return NextResponse.json(
        { error: "Feltet 'invoiced' må være true eller false." },
        { status: 400 }
      );
    }

    const isAdmin = normalizeEmployeeRole(auth.employee.role) === "admin";
    const requestedEmployeeId =
      typeof data.employeeId === "string" && data.employeeId.trim()
        ? data.employeeId.trim()
        : undefined;

    if (!isAdmin && requestedEmployeeId && requestedEmployeeId !== auth.employee.id) {
      return NextResponse.json(
        { error: "Du kan kun oppdatere faktureringsstatus på egne timer." },
        { status: 403 }
      );
    }

    const entryIds: string[] = Array.isArray(data.entryIds)
      ? data.entryIds.filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0)
      : [];

    const fromDate =
      typeof data.fromDate === "string" && data.fromDate.trim() ? data.fromDate.trim() : undefined;
    const throughDate =
      typeof data.throughDate === "string" && data.throughDate.trim()
        ? data.throughDate.trim()
        : undefined;

    if (fromDate && !isValidIsoDate(fromDate)) {
      return NextResponse.json({ error: "Ugyldig fra-dato." }, { status: 400 });
    }
    if (throughDate && !isValidIsoDate(throughDate)) {
      return NextResponse.json({ error: "Ugyldig til-dato." }, { status: 400 });
    }
    if (fromDate && throughDate && fromDate > throughDate) {
      return NextResponse.json(
        { error: "Fra-dato kan ikke være etter til-dato." },
        { status: 400 }
      );
    }

    const where: Prisma.TimeEntryWhereInput = {};

    if (entryIds.length > 0) {
      where.id = { in: entryIds };
      if (!isAdmin) {
        where.employeeId = auth.employee.id;
      } else if (requestedEmployeeId) {
        where.employeeId = requestedEmployeeId;
      }
    } else {
      const targetEmployeeId = isAdmin ? requestedEmployeeId || auth.employee.id : auth.employee.id;
      if (targetEmployeeId === "primary-admin") {
        return NextResponse.json(
          { error: "Velg en ansatt for å oppdatere faktureringsstatus." },
          { status: 400 }
        );
      }
      where.employeeId = targetEmployeeId;

      if (!fromDate && !throughDate) {
        return NextResponse.json(
          { error: "Oppgi minst én dato eller velg spesifikke skift." },
          { status: 400 }
        );
      }

      const dateFilter: Prisma.StringFilter = {};
      if (fromDate) dateFilter.gte = fromDate;
      if (throughDate) dateFilter.lte = throughDate;
      where.date = dateFilter;
    }

    // Kun endre rader som faktisk skifter tilstand, så eksisterende invoicedAt-datoer bevares
    if (data.invoiced) {
      where.invoicedAt = null;
    } else {
      where.invoicedAt = { not: null };
    }

    const result = await prisma.timeEntry.updateMany({
      where,
      data: {
        invoicedAt: data.invoiced ? new Date() : null,
      },
    });

    return NextResponse.json({
      success: true,
      updatedCount: result.count,
    });
  } catch (error: unknown) {
    console.error("Failed to bulk update time entries:", error);
    const message = error instanceof Error ? error.message : "Failed to update time entries";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
