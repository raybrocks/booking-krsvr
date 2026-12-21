import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar, Clock, Crosshair, Trophy, Users, ArrowRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { formatBookingTimeRange } from '@/lib/booking-duration';
import { TACTICAL_ARENA_EXPERIENCE_ID } from '@/lib/tactical-arena';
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
      },
    },
    orderBy: [{ date: 'asc' }, { time: 'asc' }],
  });

  const tournaments = raw.map((t) => sanitizePublicTournament(t, t.registrations));

  let heroGameImage =
    tournaments.find((t) => t.experiencePicture)?.experiencePicture ?? null;
  if (!heroGameImage) {
    const tac = await prisma.experience.findUnique({
      where: { id: TACTICAL_ARENA_EXPERIENCE_ID },
      select: { picture: true },
    });
    heroGameImage = tac?.picture ?? null;
  }

  return (
    <main className="min-h-screen bg-[#08080A] text-white pt-24 pb-24 px-4">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#111114]">
          {heroGameImage && (
            <>
              <img
                src={heroGameImage}
                alt="Tactical Arena hos KRS VR Arena"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-40"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/75 to-[#111114]/40 sm:bg-gradient-to-r sm:from-[#111114] sm:via-[#111114]/85 sm:to-[#111114]/25" />
            </>
          )}
          <div className="relative p-6 sm:p-10 space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#c48fff]">
              <Crosshair className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tactical Arena · Lund, Kristiansand</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-light tracking-tight text-white">
              Åpne lagturneringer
            </h1>
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              Still med eget lag i trådløs Free-Roam VR. Flere kamper mot ulike motstandere, direkte poengtavle i loungen og kåring av vinnerlag.
            </p>
          </div>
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
              const playersLabel = `${formatPlayersPerTeamRange(
                t.minPlayersPerTeam,
                t.maxPlayersPerTeam
              )} spillere per lag`;
              const showSubtitle =
                Boolean(t.subtitle) &&
                t.subtitle!.trim().toLowerCase() !== playersLabel.toLowerCase();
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
                        className="w-full h-full object-cover motion-safe:group-hover:scale-[1.02] motion-safe:transition-transform motion-safe:duration-300"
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
                        <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-200">
                          <Crosshair className="w-3 h-3 text-[#c48fff]" strokeWidth={1.75} />
                          <span>{t.experienceName}</span>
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
                      {showSubtitle && (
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
                          kl. {formatBookingTimeRange(t.time, t.duration)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-zinc-400" />
                          {playersLabel}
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
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9C39FF] group-hover:bg-[#8b32e6] text-white text-xs sm:text-sm font-medium transition-colors active:scale-[0.96]">
                        <span>{isOpen ? 'Meld på lag' : 'Se detaljer'}</span>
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
