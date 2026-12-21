import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Clock, Crosshair, Trophy, Users, ArrowRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { formatBookingTimeRange } from '@/lib/booking-duration';
import { TACTICAL_ARENA_EXPERIENCE_ID } from '@/lib/tactical-arena';
import {
  formatPlayersPerTeamRange,
  sanitizePublicTournament,
} from '@/lib/tournaments';
import TournamentExpandableDescription from '@/components/TournamentExpandableDescription';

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

const MONTHS_NO = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAI',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OKT',
  'NOV',
  'DES',
];

function getNorwegianDateParts(dateStr: string): { monthShort: string; day: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { monthShort: '', day: dateStr };
  }
  const [, mStr, dStr] = dateStr.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return {
    monthShort: MONTHS_NO[monthIdx] || mStr,
    day: String(Number(dStr)),
  };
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
    <main className="min-h-screen bg-[#08080A] text-white pb-24">
      <section className="relative w-full h-[250px] sm:h-[340px] md:h-[380px] overflow-hidden bg-zinc-950">
        {heroGameImage && (
          <>
            <img
              src={heroGameImage}
              alt="Tactical Arena hos KRS VR Arena"
              className="absolute inset-0 w-full h-full object-cover object-[center_20%]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-[#08080A]/55 via-35% to-transparent" />
          </>
        )}
        <div className="relative h-full max-w-4xl mx-auto px-4 pb-4 sm:pb-6 flex items-end">
          <h1 className="text-3xl sm:text-5xl md:text-[54px] font-semibold tracking-[0.05em] uppercase text-white leading-[1.06] [text-shadow:0_2px_18px_rgba(0,0,0,0.9),0_1px_3px_rgba(0,0,0,0.95)]">
            <span className="block">TACTICAL ARENA</span>
            <span className="block text-[#c48fff]">TURNERINGER</span>
          </h1>
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-4 pt-3 sm:pt-4 space-y-6 sm:space-y-8">
        <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-2xl">
          Still med eget lag i trådløs Free-Roam VR på Lund i Kristiansand. Flere kamper mot ulike motstandere, direkte poengtavle i loungen og kåring av vinnerlag.
        </p>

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
              const vsBadge =
                t.minPlayersPerTeam === t.maxPlayersPerTeam &&
                t.minPlayersPerTeam >= 1 &&
                t.minPlayersPerTeam <= 5
                  ? `${t.minPlayersPerTeam} vs ${t.minPlayersPerTeam}`
                  : null;
              const showSubtitle =
                Boolean(t.subtitle) &&
                t.subtitle!.trim().toLowerCase() !== playersLabel.toLowerCase();
              const dateParts = getNorwegianDateParts(t.date);
              return (
                <article
                  key={t.id}
                  className="group rounded-3xl bg-[#111114] border border-white/10 hover:border-[#9C39FF]/60 overflow-hidden transition-colors"
                >
                  <Link href={`/turnering/${t.slug}`} className="block">
                    <div className="flex items-center justify-between px-5 py-3 sm:px-6 bg-[#141418] border-b border-white/[0.08]">
                      <div className="flex flex-col items-center justify-center min-w-[2.5rem] leading-none">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                          {dateParts.monthShort}
                        </span>
                        <span className="text-2xl font-bold text-white tabular-nums mt-0.5">
                          {dateParts.day}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-medium text-zinc-100 tabular-nums">
                        <Clock className="w-4 h-4 text-[#c48fff]" />
                        kl. {formatBookingTimeRange(t.time, t.duration)}
                      </span>
                    </div>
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
                  </Link>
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
                              : `Kun ${t.spotsLeft} ${t.spotsLeft === 1 ? 'lagplass' : 'lagplasser'} igjen`}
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
                        {vsBadge && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-full bg-white/[0.08] text-zinc-100 tabular-nums">
                            <Users className="w-3 h-3 text-[#c48fff]" />
                            <span>{vsBadge}</span>
                          </span>
                        )}
                      </div>

                      <h2 className="text-2xl font-medium text-white">
                        <Link
                          href={`/turnering/${t.slug}`}
                          className="hover:text-[#c48fff] transition-colors"
                        >
                          {t.title}
                        </Link>
                      </h2>
                      {showSubtitle && (
                        <p className="text-sm text-zinc-300">{t.subtitle}</p>
                      )}
                      <TournamentExpandableDescription text={t.description} />

                      {!vsBadge && (
                        <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-zinc-300 tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-zinc-400" />
                            {playersLabel}
                          </span>
                        </div>
                      )}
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
                      <Link
                        href={`/turnering/${t.slug}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9C39FF] hover:bg-[#8b32e6] text-white text-xs sm:text-sm font-medium transition-colors active:scale-[0.96]"
                      >
                        <span>{isOpen ? 'Meld på lag' : 'Se detaljer'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
