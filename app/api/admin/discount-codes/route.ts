import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaffAuth } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const discountCodes = await prisma.discountCode.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(discountCodes);
  } catch (error) {
    console.error("Failed to fetch discount codes", error);
    return NextResponse.json({ error: 'Failed to fetch discount codes' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const data = await req.json();
    
    // Default values mapping
    const newCode = await prisma.discountCode.create({
      data: {
        code: data.code.toUpperCase(),
        discount: parseFloat(data.discount),
        type: data.type || 'percentage',
        active: data.active !== undefined ? data.active : true,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        usageLimit: data.usageLimit ? parseInt(data.usageLimit) : null,
      }
    });
    return NextResponse.json(newCode);
  } catch (error: any) {
    console.error("Failed to create discount code", error);
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'Discount code already exists' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to create discount code' }, { status: 500 });
  }
}
