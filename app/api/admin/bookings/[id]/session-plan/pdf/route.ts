import { NextRequest, NextResponse } from "next/server";
import { requireStaffAuth } from "@/lib/admin-auth";
import { buildSessionPlanPdfPayload } from "@/lib/session-planner/pdf-handler";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type");
  const versionRaw = sp.get("version");
  const download = sp.get("download") === "1" || sp.get("download") === "true";

  const expectedVersion =
    versionRaw !== null && /^\d+$/.test(versionRaw.trim())
      ? Number(versionRaw.trim())
      : null;

  try {
    const result = await buildSessionPlanPdfPayload(id, { type, expectedVersion });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    const disposition = download ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${result.filename}"`,
        "Cache-Control": "no-store, max-age=0",
        "X-Session-Plan-Version": String(result.version),
      },
    });
  } catch (error) {
    console.error(`GET /api/admin/bookings/${id}/session-plan/pdf error:`, error);
    return NextResponse.json(
      { error: "Kunne ikke generere Session Plan PDF." },
      { status: 500 }
    );
  }
}
