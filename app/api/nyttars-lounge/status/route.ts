import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  NYTTARS_LOUNGE_DATE,
  NYTTARS_LOUNGE_DEADLINE_ISO,
  hasActiveNyttarsLoungeOverlap,
  isNyttarsLoungePastDeadline,
  isNyttarsLoungeVisibleInCalendar,
  type NyttarsLoungeStatus,
} from "@/lib/nyttars-lounge";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const bookings = await prisma.booking.findMany({
      where: { date: NYTTARS_LOUNGE_DATE },
      select: {
        time: true,
        duration: true,
        status: true,
        createdAt: true,
      },
    });

    const isSoldOut = hasActiveNyttarsLoungeOverlap(bookings);
    const isPastDeadline = isNyttarsLoungePastDeadline();
    const isVisibleInCalendar = isNyttarsLoungeVisibleInCalendar();

    const payload: NyttarsLoungeStatus = {
      available: !isSoldOut && !isPastDeadline,
      isSoldOut,
      isPastDeadline,
      isVisibleInCalendar,
      deadlineIso: NYTTARS_LOUNGE_DEADLINE_ISO,
    };

    return NextResponse.json(payload);
  } catch (error) {
    console.error("Failed to fetch Nyttårslounge status:", error);
    return NextResponse.json(
      { error: "Kunne ikke hente status for Nyttårslounge" },
      { status: 500 }
    );
  }
}
