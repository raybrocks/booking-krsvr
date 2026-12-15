import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  DISABLED_HEADSETS_SETTING_KEY,
  normalizeDisabledHeadsets,
} from '@/lib/tactical-arena';
import { requireStaffAuth } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const setting = await prisma.setting.findUnique({
      where: { key: DISABLED_HEADSETS_SETTING_KEY },
    });
    return NextResponse.json({
      disabledHeadsets: normalizeDisabledHeadsets(setting?.value),
    });
  } catch (error) {
    console.error('GET /api/admin/headsets error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke hente headset-status' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = await req.json();
    const disabledHeadsets = normalizeDisabledHeadsets(body?.disabledHeadsets);

    await prisma.setting.upsert({
      where: { key: DISABLED_HEADSETS_SETTING_KEY },
      update: { value: disabledHeadsets },
      create: { key: DISABLED_HEADSETS_SETTING_KEY, value: disabledHeadsets },
    });

    return NextResponse.json({ disabledHeadsets });
  } catch (error) {
    console.error('PUT /api/admin/headsets error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke lagre headset-status' },
      { status: 500 }
    );
  }
}
