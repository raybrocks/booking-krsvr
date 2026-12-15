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

export const dynamic = "force-dynamic";

function prepareSettingValue(
  key: string,
  value: unknown
): { ok: true; value: any } | { ok: false; error: string } {
  if (key !== "general" || !value || typeof value !== "object") {
    return { ok: true, value };
  }

  const rawPeriods = normalizeSeasonalPeriods((value as any).seasonalPeriods);
  const validation = validateAllSeasonalPeriods(rawPeriods);
  if (!validation.valid) {
    return { ok: false, error: validation.error };
  }

  return {
    ok: true,
    value: normalizeGeneralSettings(value as Record<string, any>),
  };
}

export async function GET() {
  try {
    const settings = await prisma.setting.findMany();
    const result = settings.reduce((acc, setting) => {
      if (!isPublicSettingKey(setting.key)) {
        return acc;
      }
      acc[setting.key] =
        setting.key === "general"
          ? cleanupGeneralSettings(setting.value)
          : setting.value;
      return acc;
    }, {} as Record<string, any>);

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch settings" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ["admin"] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const data = await req.json();

    // Check if it's the { key, value } format used by SettingsManager
    if (data.key !== undefined && data.value !== undefined) {
      if (typeof data.key !== "string" || !isPublicSettingKey(data.key)) {
        return NextResponse.json({ error: "Forbidden setting key" }, { status: 403 });
      }
      const prepared = prepareSettingValue(data.key, data.value);
      if (!prepared.ok) {
        return NextResponse.json({ error: prepared.error }, { status: 400 });
      }
      await prisma.setting.upsert({
        where: { key: data.key },
        update: { value: prepared.value as any },
        create: { key: data.key, value: prepared.value as any },
      });
    } else {
      const entries = Object.entries(data || {});
      for (const [key] of entries) {
        if (!isPublicSettingKey(key)) {
          return NextResponse.json({ error: "Forbidden setting key" }, { status: 403 });
        }
      }
      for (const [key, value] of entries) {
        const prepared = prepareSettingValue(key, value);
        if (!prepared.ok) {
          return NextResponse.json({ error: prepared.error }, { status: 400 });
        }
        await prisma.setting.upsert({
          where: { key },
          update: { value: prepared.value as any },
          create: { key, value: prepared.value as any },
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PUT /api/settings error", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
