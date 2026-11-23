-- Supabase Data API GRANTs, RLS & table creation for GiftCardMonthlyDispatch
-- Required per .agents/AGENTS.md for all newly created tables in public schema.

create table if not exists public."GiftCardMonthlyDispatch" (
  "id" text not null primary key,
  "month" text not null unique,
  "reportNumber" integer not null,
  "reportCode" text not null,
  "redemptionCount" integer not null,
  "totalRedeemedAmount" double precision not null,
  "revenue0VatBasis" double precision not null default 0,
  "revenue12VatBasis" double precision not null default 0,
  "outgoingVat" double precision not null default 0,
  "recipientEmail" text not null,
  "resendEmailId" text,
  "status" text not null default 'sent',
  "errorMessage" text,
  "sentAt" timestamp(3) without time zone not null default current_timestamp,
  "createdAt" timestamp(3) without time zone not null default current_timestamp,
  "updatedAt" timestamp(3) without time zone not null default current_timestamp
);

revoke all on table public."GiftCardMonthlyDispatch" from anon;
grant select, insert, update, delete on table public."GiftCardMonthlyDispatch" to authenticated;
grant select, insert, update, delete on table public."GiftCardMonthlyDispatch" to service_role;

alter table public."GiftCardMonthlyDispatch" enable row level security;

drop policy if exists "Authenticated users can manage GiftCardMonthlyDispatch" on public."GiftCardMonthlyDispatch";
create policy "Authenticated users can manage GiftCardMonthlyDispatch"
  on public."GiftCardMonthlyDispatch"
  for all
  to authenticated
  using (true)
  with check (true);
