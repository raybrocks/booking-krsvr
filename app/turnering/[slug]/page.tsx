import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Eye } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { requireStaffAuth } from '@/lib/admin-auth';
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
    select: {
      title: true,
      description: true,
      bannerImage: true,
      status: true,
      slug: true,
    },
  });

  if (!t || t.status === 'draft') {
    return {
      title: 'Turnering ikke funnet',
      robots: { index: false, follow: false },
    };
  }

  return {
    title: t.title,
    description: t.description.slice(0, 155),
    ...(t.status === 'archived'
      ? { robots: { index: false, follow: false } }
      : {}),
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
      ...(t.bannerImage
        ? {
            images: [
              {
                url: t.bannerImage,
                width: 1200,
                height: 630,
                alt: t.title,
              },
            ],
          }
        : {}),
    },
    ...(t.bannerImage
      ? {
          twitter: {
            card: 'summary_large_image',
            title: `${t.title} | KRS VR Arena`,
            description: t.description.slice(0, 155),
            images: [t.bannerImage],
          },
        }
      : {}),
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

  if (!tournament) {
    notFound();
  }

  let isDraftPreview = false;
  if (tournament.status === 'draft') {
    const staff = await requireStaffAuth();
    if (!staff.ok) {
      notFound();
    }
    isDraftPreview = true;
  }

  const publicTournament = sanitizePublicTournament(
    tournament,
    tournament.registrations
  );

  return (
    <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
      <div className="max-w-5xl mx-auto mb-6 space-y-4">
        <Link
          href="/turnering"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Alle turneringer</span>
        </Link>
        {isDraftPreview && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/12 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-amber-100">
            <Eye className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              Forhåndsvisning av utkast – kun synlig for innloggede ansatte. Siden returnerer 404 for vanlige besøkende og indekseres ikke før status settes til Åpen for påmelding.
            </span>
          </div>
        )}
      </div>
      <TournamentRegisterClient
        initialTournament={publicTournament}
        isDraftPreview={isDraftPreview}
      />
    </main>
  );
}
