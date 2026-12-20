-- Turneringsmodul (Steg 1) – Transaksjonell, idempotent SQL-migrering, RLS og privilegier
-- Verifisert databasearkitektur mot produksjon (krsvr / postgres):
--   * Prisma (DATABASE_URL / DIRECT_URL) kjører som PostgreSQL-eierrollen `postgres`.
--   * Supabase Data API (PostgREST) benytter `anon`, `authenticated` og `service_role`.
--   * Supabase har default table ACLs i `public` som gir `anon` og `authenticated` rettigheter
--     på nye tabeller automatisk ved CREATE TABLE. Derfor kjøres hele migreringen inne i én
--     atomisk `begin; ... commit;`-transaksjon med umiddelbar REVOKE + ENABLE ROW LEVEL SECURITY.
--   * `Tournament` og `TournamentRegistration` skal ALDRI være direkte tilgjengelige for
--     `public`, `anon` eller `authenticated` via Supabase Data API (beskytter lagkapteiners
--     e-post, telefon og `manageToken`). All tilgang går gjennom Next.js API-ruter.
--
-- OBS: Ikke kjør mot produksjon uten eksplisitt godkjenning fra systemeier.

begin;

create table if not exists public."Tournament" (
  "id" text not null,
  "slug" text not null,
  "title" text not null,
  "subtitle" text,
  "bannerImage" text,
  "description" text not null,
  "practicalInfo" text,
  "date" text not null,
  "time" text not null,
  "duration" integer not null default 180,
  "experienceId" text not null default 'tactical-arena',
  "ageLimit" text,
  "minPlayersPerTeam" integer not null default 3,
  "maxPlayersPerTeam" integer not null default 4,
  "maxTeams" integer not null default 8,
  "pricingMode" text not null default 'per_player',
  "priceAmount" double precision not null default 375,
  "allowVipps" boolean not null default true,
  "allowTerminal" boolean not null default true,
  "showPublicTeams" boolean not null default true,
  "allowWaitlist" boolean not null default true,
  "status" text not null default 'draft',
  "bookingId" text,
  "createdAt" timestamp(3) without time zone not null default current_timestamp,
  "updatedAt" timestamp(3) without time zone not null default current_timestamp,
  constraint "Tournament_pkey" primary key ("id")
);

create unique index if not exists "Tournament_slug_key"
  on public."Tournament"("slug");

create unique index if not exists "Tournament_bookingId_key"
  on public."Tournament"("bookingId");

create index if not exists "Tournament_status_idx"
  on public."Tournament"("status");

create index if not exists "Tournament_date_idx"
  on public."Tournament"("date");

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'Tournament_experienceId_fkey'
      and conrelid = 'public."Tournament"'::regclass
  ) then
    alter table public."Tournament"
      add constraint "Tournament_experienceId_fkey"
      foreign key ("experienceId")
      references public."Experience"("id")
      on delete restrict
      on update cascade;
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'Tournament_bookingId_fkey'
      and conrelid = 'public."Tournament"'::regclass
  ) then
    alter table public."Tournament"
      add constraint "Tournament_bookingId_fkey"
      foreign key ("bookingId")
      references public."Booking"("id")
      on delete set null
      on update cascade;
  end if;
end
$$;

create table if not exists public."TournamentRegistration" (
  "id" text not null,
  "tournamentId" text not null,
  "teamName" text not null,
  "players" integer not null,
  "playerNames" text[] not null default array[]::text[],
  "playerBirthYears" text[] not null default array[]::text[],
  "captainName" text not null,
  "captainEmail" text not null,
  "captainPhone" text not null,
  "note" text,
  "status" text not null default 'confirmed',
  "paymentType" text not null default 'terminal',
  "totalPrice" double precision not null,
  "amountPaid" double precision not null default 0,
  "paymentRef" text,
  "isPaid" boolean not null default false,
  "paidAt" timestamp(3) without time zone,
  "manageToken" text not null,
  "acceptedTerms" boolean not null default true,
  "acceptedNewsletter" boolean not null default false,
  "createdAt" timestamp(3) without time zone not null default current_timestamp,
  "updatedAt" timestamp(3) without time zone not null default current_timestamp,
  constraint "TournamentRegistration_pkey" primary key ("id")
);

create unique index if not exists "TournamentRegistration_manageToken_key"
  on public."TournamentRegistration"("manageToken");

create index if not exists "TournamentRegistration_tournamentId_status_idx"
  on public."TournamentRegistration"("tournamentId", "status");

create index if not exists "TournamentRegistration_paymentRef_idx"
  on public."TournamentRegistration"("paymentRef");

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'TournamentRegistration_tournamentId_fkey'
      and conrelid = 'public."TournamentRegistration"'::regclass
  ) then
    alter table public."TournamentRegistration"
      add constraint "TournamentRegistration_tournamentId_fkey"
      foreign key ("tournamentId")
      references public."Tournament"("id")
      on delete cascade
      on update cascade;
  end if;
end
$$;

alter table public."Receipt"
  add column if not exists "tournamentRegistrationId" text;

create index if not exists "Receipt_tournamentRegistrationId_idx"
  on public."Receipt"("tournamentRegistrationId");

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'Receipt_tournamentRegistrationId_fkey'
      and conrelid = 'public."Receipt"'::regclass
  ) then
    alter table public."Receipt"
      add constraint "Receipt_tournamentRegistrationId_fkey"
      foreign key ("tournamentRegistrationId")
      references public."TournamentRegistration"("id")
      on delete set null
      on update cascade;
  end if;
end
$$;

-- Fjern alle direkte og arvede/default privilegier fra public / anon / authenticated
revoke all on table public."Tournament" from public;
revoke all on table public."Tournament" from anon;
revoke all on table public."Tournament" from authenticated;

revoke all on table public."TournamentRegistration" from public;
revoke all on table public."TournamentRegistration" from anon;
revoke all on table public."TournamentRegistration" from authenticated;

-- Tillat kun server-side roller (`postgres` for Prisma, `service_role` for admin-operasjoner)
grant all on table public."Tournament" to postgres;
grant select, insert, update, delete on table public."Tournament" to service_role;

grant all on table public."TournamentRegistration" to postgres;
grant select, insert, update, delete on table public."TournamentRegistration" to service_role;

-- Aktiver Row Level Security (uten FORCE slik at tabell-eier postgres/Prisma opererer uavhengig)
alter table public."Tournament" enable row level security;
alter table public."TournamentRegistration" enable row level security;

drop policy if exists "Service role can manage Tournament" on public."Tournament";
create policy "Service role can manage Tournament"
  on public."Tournament"
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "Service role can manage TournamentRegistration" on public."TournamentRegistration";
create policy "Service role can manage TournamentRegistration"
  on public."TournamentRegistration"
  for all
  to service_role
  using (true)
  with check (true);

commit;

-- ============================================================================
-- VERIFISERING ETTER MIGRERING:
-- ============================================================================
-- select relname, relrowsecurity, relforcerowsecurity
--   from pg_class
--   where relnamespace = 'public'::regnamespace
--     and relname in ('Tournament', 'TournamentRegistration');
--
-- select table_name, grantee, privilege_type
--   from information_schema.role_table_grants
--   where table_schema = 'public'
--     and table_name in ('Tournament', 'TournamentRegistration')
--   order by table_name, grantee, privilege_type;
--
-- select column_name, data_type
--   from information_schema.columns
--   where table_schema = 'public'
--     and table_name = 'Receipt'
--     and column_name = 'tournamentRegistrationId';
--
-- ============================================================================
-- ROLLBACK (KUN ved akutt tilbakerulling — ADVARSEL: turneringsdata slettes!):
-- ============================================================================
-- begin;
--   alter table public."Receipt" drop constraint if exists "Receipt_tournamentRegistrationId_fkey";
--   drop index if exists "Receipt_tournamentRegistrationId_idx";
--   alter table public."Receipt" drop column if exists "tournamentRegistrationId";
--   drop policy if exists "Service role can manage TournamentRegistration" on public."TournamentRegistration";
--   drop policy if exists "Service role can manage Tournament" on public."Tournament";
--   drop table if exists public."TournamentRegistration";
--   drop table if exists public."Tournament";
-- commit;
