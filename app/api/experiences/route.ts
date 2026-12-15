import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isVippsTestExperience } from '@/lib/experiences';
import { requireStaffAuth } from '@/lib/admin-auth';

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const activeOnly = searchParams.get('active_only') === 'true';
    const includeTest = searchParams.get('include_test') === 'true';

    const experiences = await prisma.experience.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      orderBy: { order: 'asc' },
      include: { experienceType: true }
    });

    const filtered = includeTest
      ? experiences
      : experiences.filter((e) => !isVippsTestExperience(e));

    return NextResponse.json(filtered);
  } catch (error) {
    console.error("GET /api/experiences ERROR:", error);
    return NextResponse.json({ error: 'Failed to fetch experiences', details: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const data = await req.json();
    
    // Ensure order is provided, otherwise get max and add 1
    if (data.order === undefined) {
      const highestOrder = await prisma.experience.findFirst({
        orderBy: { order: 'desc' },
      });
      data.order = highestOrder ? highestOrder.order + 1 : 1;
    }
    
    if (data.experienceType) delete data.experienceType;
    if (data.id) delete data.id;
    if (data.description) delete data.description;
    if (data.detailedDescription) delete data.detailedDescription;
    
    const newExperience = await prisma.experience.create({
      data,
    });
    
    return NextResponse.json(newExperience, { status: 201 });
  } catch (error) {
    console.error("Failed to create experience", error);
    return NextResponse.json({ error: 'Failed to create experience' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const data = await req.json();
    if (!Array.isArray(data)) {
      return NextResponse.json({ error: 'Expected an array of updates' }, { status: 400 });
    }

    // For batch updates like ordering
    const updates = data.map((exp: any) => 
      prisma.experience.update({
        where: { id: exp.id },
        data: { order: exp.order }
      })
    );
    
    await prisma.$transaction(updates);
    
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to batch update experiences' }, { status: 500 });
  }
}
