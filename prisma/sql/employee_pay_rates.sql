-- Ansatte lønnssatser, fakturert-status på timeføring og RLS-sikring av Employee / TimeEntry
-- Transaksjonell, idempotent migrering etter samme mønster som prisma/sql/session_plan.sql.
--   * Prisma (DATABASE_URL / DIRECT_URL) kjører som PostgreSQL-eierrollen `postgres`.
--   * Supabase Data API (PostgREST) benytter `anon`, `authenticated` og `service_role`.
--   * Ingen direkte tilgang for `public`, `anon` eller `authenticated` til Employee eller TimeEntry.

begin;

-- 1. Nye valgfrie lønnsfelt på Employee
alter table public."Employee"
  add column if not exists "hourlyRate" double precision,
  add column if not exists "eveningSupplement" double precision;

-- 2. Fakturert-tidspunkt på TimeEntry (null = utestående)
alter table public."TimeEntry"
  add column if not exists "invoicedAt" timestamp(3) without time zone;

-- 3. Sikre Employee mot direkte Supabase Data API-tilgang
revoke all on table public."Employee" from public;
revoke all on table public."Employee" from anon;
revoke all on table public."Employee" from authenticated;

grant all on table public."Employee" to postgres;
grant select, insert, update, delete on table public."Employee" to service_role;

alter table public."Employee" enable row level security;

drop policy if exists "Service role can manage Employee" on public."Employee";
create policy "Service role can manage Employee"
  on public."Employee"
  for all
  to service_role
  using (true)
  with check (true);

-- 4. Sikre TimeEntry mot direkte Supabase Data API-tilgang
revoke all on table public."TimeEntry" from public;
revoke all on table public."TimeEntry" from anon;
revoke all on table public."TimeEntry" from authenticated;

grant all on table public."TimeEntry" to postgres;
grant select, insert, update, delete on table public."TimeEntry" to service_role;

alter table public."TimeEntry" enable row level security;

drop policy if exists "Service role can manage TimeEntry" on public."TimeEntry";
create policy "Service role can manage TimeEntry"
  on public."TimeEntry"
  for all
  to service_role
  using (true)
  with check (true);

commit;
