import { NextRequest, NextResponse } from "next/server";
import { requireStaffAuth } from "@/lib/admin-auth";
import {
  deleteSessionPlanForBooking,
  getSessionPlanForBooking,
  saveSessionPlanForBooking,
  type SaveSessionPlanPayload,
} from "@/lib/session-planner/service";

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
  try {
    const res = await getSessionPlanForBooking(id);
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, code: res.code, ...(res.details || {}) },
        { status: res.status }
      );
    }
    return NextResponse.json(res.data, { status: res.status });
  } catch (error) {
    console.error(`GET /api/admin/bookings/${id}/session-plan error:`, error);
    return NextResponse.json(
      { error: "Kunne ikke hente Session Plan." },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  try {
    const body = (await req.json()) as SaveSessionPlanPayload;
    const res = await saveSessionPlanForBooking(id, body, auth.employee.email);
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, code: res.code, ...(res.details || {}) },
        { status: res.status }
      );
    }
    return NextResponse.json(res.data, { status: res.status });
  } catch (error) {
    console.error(`PUT /api/admin/bookings/${id}/session-plan error:`, error);
    return NextResponse.json(
      { error: "Kunne ikke lagre Session Plan." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ["admin", "gamemaster"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  try {
    const versionParam = req.nextUrl.searchParams.get("expectedVersion");
    const archiveParam = req.nextUrl.searchParams.get("archive");
    let body: { expectedVersion?: number; archive?: boolean } = {};
    try {
      body = await req.json();
    } catch {
      // Optional DELETE body
    }

    const expectedVersion =
      typeof body.expectedVersion === "number"
        ? body.expectedVersion
        : versionParam !== null && /^\d+$/.test(versionParam)
          ? Number(versionParam)
          : undefined;
    const archive = Boolean(body.archive || archiveParam === "true" || archiveParam === "1");

    const res = await deleteSessionPlanForBooking(
      id,
      { expectedVersion, archive },
      auth.employee.email
    );
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, code: res.code, ...(res.details || {}) },
        { status: res.status }
      );
    }
    return NextResponse.json(res.data, { status: res.status });
  } catch (error) {
    console.error(`DELETE /api/admin/bookings/${id}/session-plan error:`, error);
    return NextResponse.json(
      { error: "Kunne ikke slette eller arkivere Session Plan." },
      { status: 500 }
    );
  }
}
