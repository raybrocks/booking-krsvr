import { NextRequest, NextResponse } from "next/server";
import { requireStaffAuth } from "@/lib/admin-auth";
import { getTacticalCatalog, saveTacticalCatalog } from "@/lib/session-planner/catalog-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const catalog = await getTacticalCatalog();
    return NextResponse.json({ catalog });
  } catch (error) {
    console.error("GET /api/admin/tactical-catalog error:", error);
    return NextResponse.json(
      { error: "Kunne ikke hente Tactical Arena-katalogen." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const rawCatalog = body && typeof body === "object" && "catalog" in body ? body.catalog : body;
    const result = await saveTacticalCatalog(rawCatalog);

    if (!result.ok) {
      return NextResponse.json(
        { error: result.errors[0] || "Ugyldig katalogdata.", errors: result.errors },
        { status: result.status }
      );
    }

    return NextResponse.json({ catalog: result.catalog });
  } catch (error) {
    console.error("PUT /api/admin/tactical-catalog error:", error);
    return NextResponse.json(
      { error: "Kunne ikke lagre Tactical Arena-katalogen." },
      { status: 500 }
    );
  }
}
