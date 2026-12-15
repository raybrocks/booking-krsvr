-- Session Planner (Fase 2) – Transaksjonell, idempotent SQL-migrering, RLS og privilegier
-- Verifisert databasearkitektur mot produksjon (krsvr / postgres):
--   * Prisma (DATABASE_URL / DIRECT_URL) kjører som PostgreSQL-eierrollen `postgres`.
--   * Supabase Data API (PostgREST) benytter `anon`, `authenticated` og `service_role`.
--   * Supabase har default table ACLs i `public` som gir `anon` og `authenticated` rettigheter
--     på nye tabeller automatisk ved CREATE TABLE. Derfor kjøres hele migreringen inne i én
--     atomisk `begin; ... commit;`-transaksjon med umiddelbar REVOKE + ENABLE ROW LEVEL SECURITY.
--   * `SessionPlan` skal ALDRI være direkte tilgjengelig for `public`, `anon` eller `authenticated`.
--   * All tilgang går utelukkende via autoriserte Next.js API-ruter (`requireStaffAuth()` + Prisma).
--
-- OBS: Ikke kjør mot produksjon uten eksplisitt godkjenning fra systemeier.

begin;

create table if not exists public."SessionPlan" (
  "id" text not null,
  "bookingId" text not null,
  "version" integer not null default 1,
  "status" text not null default 'draft',
  "schemaVersion" integer not null default 1,
  "sourceFingerprint" text not null,
  "config" jsonb not null,
  "planData" jsonb not null,
  "createdByEmail" text,
  "updatedByEmail" text,
  "createdAt" timestamp(3) without time zone not null default current_timestamp,
  "updatedAt" timestamp(3) without time zone not null default current_timestamp,
  constraint "SessionPlan_pkey" primary key ("id")
);

create unique index if not exists "SessionPlan_bookingId_key"
  on public."SessionPlan"("bookingId");

create index if not exists "SessionPlan_status_idx"
  on public."SessionPlan"("status");

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'SessionPlan_bookingId_fkey'
      and conrelid = 'public."SessionPlan"'::regclass
  ) then
    alter table public."SessionPlan"
      add constraint "SessionPlan_bookingId_fkey"
      foreign key ("bookingId")
      references public."Booking"("id")
      on delete cascade
      on update cascade;
  end if;
end
$$;

-- Fjern alle direkte og arvede/default privilegier fra public / anon / authenticated
revoke all on table public."SessionPlan" from public;
revoke all on table public."SessionPlan" from anon;
revoke all on table public."SessionPlan" from authenticated;

-- Tillat kun server-side roller (`postgres` for Prisma, `service_role` for admin-operasjoner)
grant all on table public."SessionPlan" to postgres;
grant select, insert, update, delete on table public."SessionPlan" to service_role;

-- Aktiver Row Level Security (uten FORCE slik at tabell-eier postgres/Prisma opererer uavhengig)
alter table public."SessionPlan" enable row level security;

-- Ingen policies for `anon` eller `authenticated` -> PostgREST Data API avviser alle kall med disse rollene.
drop policy if exists "Service role can manage SessionPlan" on public."SessionPlan";
create policy "Service role can manage SessionPlan"
  on public."SessionPlan"
  for all
  to service_role
  using (true)
  with check (true);

commit;

-- ============================================================================
-- VERIFISERING ETTER MIGRERING (kjør etter godkjent kjøring):
-- ============================================================================
-- select relname, relrowsecurity, relforcerowsecurity
--   from pg_class
--   where relnamespace = 'public'::regnamespace and relname = 'SessionPlan';
--
-- select grantee, privilege_type
--   from information_schema.role_table_grants
--   where table_schema = 'public' and table_name = 'SessionPlan'
--   order by grantee, privilege_type;
--
-- select policyname, roles, cmd
--   from pg_policies
--   where schemaname = 'public' and tablename = 'SessionPlan';
--
-- select indexname, indexdef
--   from pg_indexes
--   where schemaname = 'public' and tablename = 'SessionPlan';
--
-- select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--   where conrelid = 'public."SessionPlan"'::regclass;
--
-- ============================================================================
-- ROLLBACK (KUN ved akutt tilbakerulling — ADVARSEL: all data i SessionPlan slettes permanent!):
-- ============================================================================
-- begin;
--   drop policy if exists "Service role can manage SessionPlan" on public."SessionPlan";
--   drop table if exists public."SessionPlan";
-- commit;
