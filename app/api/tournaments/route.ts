import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sanitizePublicTournament } from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const tournaments = await prisma.tournament.findMany({
      where: {
        status: { in: ['open', 'closed'] },
      },
      include: {
        experience: { select: { id: true, name: true, nameEn: true } },
        registrations: {
          where: { status: { in: ['confirmed', 'pending_payment', 'waitlist'] } },
          select: {
            id: true,
            teamName: true,
            players: true,
            status: true,
            createdAt: true,
          },
        },
      },
      orderBy: [{ date: 'asc' }, { time: 'asc' }],
    });

    const sanitized = tournaments.map((t) =>
      sanitizePublicTournament(t, t.registrations)
    );

    return NextResponse.json(sanitized);
  } catch (error) {
    console.error('Failed to fetch public tournaments:', error);
    return NextResponse.json(
      { error: 'Kunne ikke hente turneringer' },
      { status: 500 }
    );
  }
}
