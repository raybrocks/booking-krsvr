import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/admin-auth";
import { normalizeEmployeeRole } from "@/lib/admin-auth-core";
import {
  calculateShiftHours,
  isValidIsoDate,
  isValidTimeString,
} from "@/lib/payroll";

const TIME_ENTRY_EMPLOYEE_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  hourlyRate: true,
  eveningSupplement: true,
} as const;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const isAdmin = normalizeEmployeeRole(auth.employee.role) === "admin";
    const entries = isAdmin
      ? await prisma.timeEntry.findMany({
          include: { employee: { select: TIME_ENTRY_EMPLOYEE_SELECT } },
          orderBy: [{ date: "desc" }, { startTime: "desc" }],
        })
      : await prisma.timeEntry.findMany({
          where: { employeeId: auth.employee.id },
          include: { employee: { select: TIME_ENTRY_EMPLOYEE_SELECT } },
          orderBy: [{ date: "desc" }, { startTime: "desc" }],
        });

    return NextResponse.json(entries);
  } catch (error: unknown) {
    console.error("Failed to fetch time entries:", error);
    const message = error instanceof Error ? error.message : "Failed to fetch time entries";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireStaffAuth(request, { allowedRoles: ["admin", "gamemaster"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    if (auth.employee.id === "primary-admin") {
      return NextResponse.json(
        { error: "Only registered employees can log hours." },
        { status: 403 }
      );
    }

    const data = await request.json();
    const { date, startTime, endTime, note } = data;

    if (!isValidIsoDate(date)) {
      return NextResponse.json({ error: "Ugyldig datoformat." }, { status: 400 });
    }
    if (!isValidTimeString(startTime) || !isValidTimeString(endTime)) {
      return NextResponse.json({ error: "Ugyldig klokkeslett." }, { status: 400 });
    }

    const { totalHours, eveningHours } = calculateShiftHours(startTime, endTime, date);

    const timeEntry = await prisma.timeEntry.create({
      data: {
        employeeId: auth.employee.id,
        date,
        startTime,
        endTime,
        hours: totalHours,
        eveningHours,
        note: typeof note === "string" ? note.trim() : "",
      },
      include: { employee: { select: TIME_ENTRY_EMPLOYEE_SELECT } },
    });

    return NextResponse.json(timeEntry);
  } catch (error: unknown) {
    console.error("Failed to create time entry:", error);
    const message = error instanceof Error ? error.message : "Failed to create time entry";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
