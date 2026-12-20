import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar, Clock, MapPin, Trophy, Users, ArrowRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import {
  formatPlayersPerTeamRange,
  sanitizePublicTournament,
} from '@/lib/tournaments';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Åpne VR-turneringer i Kristiansand',
  description:
    'Meld på laget ditt til åpne VR-turneringer hos KRS VR Arena på Lund i Kristiansand. Se datoer, ledige plasser og meld på lag direkte på nett.',
  alternates: {
    canonical: 'https://www.krsvr.no/turnering',
  },
  openGraph: {
    title: 'Åpne VR-turneringer i Kristiansand | KRS VR Arena',
    description:
      'Meld på laget ditt til åpne VR-turneringer hos KRS VR Arena på Lund i Kristiansand.',
    url: 'https://www.krsvr.no/turnering',
    siteName: 'KRS VR Arena',
    locale: 'nb_NO',
    type: 'website',
  },
};

function formatDateNo(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
}

export default async function TournamentsOverviewPage() {
  const raw = await prisma.tournament.findMany({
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

  const tournaments = raw.map((t) => sanitizePublicTournament(t, t.registrations));

  return (
    <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
      <div className="max-w-4xl mx-auto space-y-10">
        <div className="space-y-3 text-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs font-medium text-zinc-200">
            <Trophy className="w-3.5 h-3.5 text-[#c48fff]" />
            <span>KRS VR Arena · Turneringer</span>
          </span>
          <h1 className="text-3xl sm:text-5xl font-light tracking-tight text-white">
            Åpne VR-turneringer
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto">
            Samle venner, familie eller kolleger og meld på eget lag til våre åpne turneringer på Lund i Kristiansand.
          </p>
        </div>

        {tournaments.length === 0 ? (
          <div className="rounded-3xl bg-[#111114] border border-white/10 p-8 sm:p-10 text-center space-y-4">
            <Trophy className="w-9 h-9 text-zinc-500 mx-auto" />
            <h2 className="text-xl font-medium text-white">
              Ingen åpne turneringer akkurat nå
            </h2>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Vi legger fortløpende ut nye turneringer i ferier og helger. I mellomtiden kan dere booke vanlig spilletid eller sende en gruppeforespørsel.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href="/booking"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] text-white text-sm font-medium transition-colors"
              >
                <span>Book spilletid</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/kontakt"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-sm font-medium transition-colors"
              >
                <span>Send forespørsel</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5">
            {tournaments.map((t) => {
              const isOpen = t.status === 'open';
              return (
                <Link
                  key={t.id}
                  href={`/turnering/${t.slug}`}
                  className="group block rounded-3xl bg-[#111114] border border-white/10 hover:border-[#9C39FF]/60 overflow-hidden transition-colors"
                >
                  {t.bannerImage && (
                    <div className="relative aspect-[16/9] sm:aspect-[21/9] max-h-[240px] w-full overflow-hidden bg-zinc-950">
                      <img
                        src={t.bannerImage}
                        alt={t.title}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/15 to-transparent" />
                    </div>
                  )}
                  <div className="p-6 sm:p-7 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                            !isOpen
                              ? 'bg-zinc-800 text-zinc-300'
                              : t.isFull
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          }`}
                        >
                          {!isOpen
                            ? 'Påmelding stengt'
                            : t.isFull
                              ? t.allowWaitlist
                                ? 'Fullt · Venteliste åpen'
                                : 'Fullbooket'
                              : `${t.spotsLeft} av ${t.maxTeams} lagplasser ledig`}
                        </span>
                        {t.ageLimit && (
                          <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                            Aldersgrense {t.ageLimit}
                          </span>
                        )}
                      </div>

                      <h2 className="text-2xl font-medium text-white group-hover:text-[#c48fff] transition-colors">
                        {t.title}
                      </h2>
                      {t.subtitle && (
                        <p className="text-sm text-zinc-300">{t.subtitle}</p>
                      )}
                      <p className="text-sm text-zinc-400 line-clamp-2 max-w-2xl">
                        {t.description}
                      </p>

                      <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-zinc-300 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-zinc-400" />
                          {formatDateNo(t.date)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-zinc-400" />
                          kl. {t.time} ({t.duration} min)
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-zinc-400" />
                          {formatPlayersPerTeamRange(
                            t.minPlayersPerTeam,
                            t.maxPlayersPerTeam
                          )}{' '}
                          spillere per lag
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-zinc-400" />
                          Lund, Kristiansand
                        </span>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0">
                      <div className="text-left sm:text-right">
                        <div className="text-lg font-semibold text-white tabular-nums">
                          {t.priceAmount.toLocaleString('nb-NO')} kr
                        </div>
                        <div className="text-xs text-zinc-400">
                          {t.pricingMode === 'per_team' ? 'per lag' : 'per spiller'}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9C39FF] group-hover:bg-[#8b32e6] text-white text-xs sm:text-sm font-medium transition-colors">
                        <span>{isOpen ? 'Se info & meld på lag' : 'Se detaljer'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
