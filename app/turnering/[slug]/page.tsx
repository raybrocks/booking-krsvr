import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { sanitizePublicTournament } from '@/lib/tournaments';
import TournamentRegisterClient from '@/components/TournamentRegisterClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const cleanSlug = (slug || '').trim().toLowerCase();
  const t = await prisma.tournament.findUnique({
    where: { slug: cleanSlug },
    select: { title: true, description: true, status: true, slug: true },
  });

  if (!t || t.status === 'draft') {
    return {
      title: 'Turnering ikke funnet',
    };
  }

  return {
    title: t.title,
    description: t.description.slice(0, 155),
    alternates: {
      canonical: `https://www.krsvr.no/turnering/${t.slug}`,
    },
    openGraph: {
      title: `${t.title} | KRS VR Arena`,
      description: t.description.slice(0, 155),
      url: `https://www.krsvr.no/turnering/${t.slug}`,
      siteName: 'KRS VR Arena',
      locale: 'nb_NO',
      type: 'website',
    },
  };
}

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cleanSlug = (slug || '').trim().toLowerCase();

  const tournament = await prisma.tournament.findUnique({
    where: { slug: cleanSlug },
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
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!tournament || tournament.status === 'draft') {
    notFound();
  }

  const publicTournament = sanitizePublicTournament(
    tournament,
    tournament.registrations
  );

  return (
    <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
      <div className="max-w-5xl mx-auto mb-6">
        <Link
          href="/turnering"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Alle turneringer</span>
        </Link>
      </div>
      <TournamentRegisterClient initialTournament={publicTournament} />
    </main>
  );
}
