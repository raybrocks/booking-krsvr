import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sanitizePublicTournament } from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanSlug = (slug || '').trim().toLowerCase();
    if (!cleanSlug) {
      return NextResponse.json({ error: 'Turnering mangler' }, { status: 400 });
    }

    const tournament = await prisma.tournament.findUnique({
      where: { slug: cleanSlug },
      include: {
        experience: { select: { id: true, name: true, nameEn: true, picture: true } },
        registrations: {
          where: { status: { in: ['confirmed', 'pending_payment', 'waitlist'] } },
          select: {
            id: true,
            teamName: true,
            players: true,
            status: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!tournament || tournament.status === 'draft') {
      return NextResponse.json({ error: 'Turnering ikke funnet' }, { status: 404 });
    }

    return NextResponse.json(
      sanitizePublicTournament(tournament, tournament.registrations)
    );
  } catch (error) {
    console.error('Failed to fetch tournament detail:', error);
    return NextResponse.json(
      { error: 'Kunne ikke hente turnering' },
      { status: 500 }
    );
  }
}
