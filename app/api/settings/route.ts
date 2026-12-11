import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { cleanupGeneralSettings, CLOSED_DAY_NOTES_SETTING_KEY, DISABLED_HEADSETS_SETTING_KEY } from '@/lib/settings';
import {
  normalizeGeneralSettings,
  normalizeSeasonalPeriods,
  validateAllSeasonalPeriods,
} from '@/lib/opening-hours';

export const dynamic = "force-dynamic";

function prepareSettingValue(key: string, value: unknown): { ok: true; value: any } | { ok: false; error: string } {
  if (key !== 'general' || !value || typeof value !== 'object') {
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

export async function GET(req: NextRequest) {
  try {
    const settings = await prisma.setting.findMany();
    const result = settings.reduce((acc, setting) => {
      if (
        setting.key === CLOSED_DAY_NOTES_SETTING_KEY ||
        setting.key === DISABLED_HEADSETS_SETTING_KEY
      ) {
        return acc;
      }
      acc[setting.key] = setting.key === 'general' 
        ? cleanupGeneralSettings(setting.value) 
        : setting.value;
      return acc;
    }, {} as Record<string, any>);
    
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch settings' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const data = await req.json();
    
    // Check if it's the { key, value } format used by SettingsManager
    if (data.key !== undefined && data.value !== undefined) {
      if (
        data.key === CLOSED_DAY_NOTES_SETTING_KEY ||
        data.key === DISABLED_HEADSETS_SETTING_KEY
      ) {
        return NextResponse.json({ error: 'Forbidden setting key' }, { status: 403 });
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
      // Process top-level keys as individual settings
      if (
        Object.prototype.hasOwnProperty.call(data, CLOSED_DAY_NOTES_SETTING_KEY) ||
        Object.prototype.hasOwnProperty.call(data, DISABLED_HEADSETS_SETTING_KEY)
      ) {
        return NextResponse.json({ error: 'Forbidden setting key' }, { status: 403 });
      }
      for (const [key, value] of Object.entries(data)) {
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
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
