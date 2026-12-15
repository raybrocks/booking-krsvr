import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/admin-auth";
import {
  cleanupGeneralSettings,
  isPublicSettingKey,
} from "@/lib/settings";
import {
  normalizeGeneralSettings,
  normalizeSeasonalPeriods,
  validateAllSeasonalPeriods,
} from "@/lib/opening-hours";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params;
  if (!isPublicSettingKey(key)) {
    return NextResponse.json({ error: "Forbidden setting key" }, { status: 403 });
  }

  try {
    const setting = await prisma.setting.findUnique({
      where: { key },
    });

    if (!setting) {
      return NextResponse.json({ value: null });
    }

    const value =
      key === "general" ? cleanupGeneralSettings(setting.value) : setting.value;

    return NextResponse.json(value);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch setting" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ key: string }> }
) {
  const auth = await requireStaffAuth(req, { allowedRoles: ["admin"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { key } = await params;
  if (!isPublicSettingKey(key)) {
    return NextResponse.json({ error: "Forbidden setting key" }, { status: 403 });
  }

  try {
    const data = await req.json();
    let valueToStore = data;

    if (key === "general" && data && typeof data === "object") {
      const rawPeriods = normalizeSeasonalPeriods((data as any).seasonalPeriods);
      const validation = validateAllSeasonalPeriods(rawPeriods);
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
      valueToStore = normalizeGeneralSettings(data as Record<string, any>);
    }

    await prisma.setting.upsert({
      where: { key },
      update: { value: valueToStore },
      create: { key, value: valueToStore },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Failed to update setting" }, { status: 500 });
  }
}
