import { NextRequest, NextResponse } from "next/server";
import { requireStaffAuth } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    return NextResponse.json({ user: auth.employee });
  } catch (error) {
    console.error("Failed to fetch current user", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
