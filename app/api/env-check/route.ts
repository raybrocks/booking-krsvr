import { NextRequest, NextResponse } from "next/server";
import { requireStaffAuth } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth(req, { allowedRoles: ["admin"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  return NextResponse.json({
    hasKey: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_KEY),
  });
}
