import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/admin-auth";
import { normalizeEmployeeRole } from "@/lib/admin-auth-core";

function calculateHours(startTime: string, endTime: string, dateStr: string) {
  const [sH, sM] = startTime.split(":").map(Number);
  const [eH, eM] = endTime.split(":").map(Number);

  const startDecimal = sH + sM / 60;
  let endDecimal = eH + eM / 60;

  // Håndter vakter som går over midnatt
  if (endDecimal < startDecimal) {
    endDecimal += 24;
  }

  const totalHours = endDecimal - startDecimal;

  const isSunday = new Date(dateStr).getDay() === 0;
  let eveningHours = 0;

  if (isSunday) {
    // Alt er kveldstillegg på søndager
    eveningHours = totalHours;
  } else {
    // Hverdager: tillegg etter kl 18:00
    const eveningStart = 18;
    const overlapStart = Math.max(startDecimal, eveningStart);
    const overlapEnd = endDecimal;

    if (overlapEnd > overlapStart) {
      eveningHours = overlapEnd - overlapStart;
    }
  }

  return {
    totalHours: Number(totalHours.toFixed(2)),
    eveningHours: Number(eveningHours.toFixed(2)),
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const isAdmin = normalizeEmployeeRole(auth.employee.role) === "admin";
    const entries = isAdmin
      ? await prisma.timeEntry.findMany({
          include: { employee: true },
          orderBy: [{ date: "desc" }, { startTime: "desc" }],
        })
      : await prisma.timeEntry.findMany({
          where: { employeeId: auth.employee.id },
          include: { employee: true },
          orderBy: [{ date: "desc" }, { startTime: "desc" }],
        });

    return NextResponse.json(entries);
  } catch (error: any) {
    console.error("Failed to fetch time entries:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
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
    const { totalHours, eveningHours } = calculateHours(startTime, endTime, date);

    const timeEntry = await prisma.timeEntry.create({
      data: {
        employeeId: auth.employee.id,
        date,
        startTime,
        endTime,
        hours: totalHours,
        eveningHours,
        note: note || "",
      },
    });

    return NextResponse.json(timeEntry);
  } catch (error: any) {
    console.error("Failed to create time entry:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
