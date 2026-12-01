-- Supabase Data API GRANTs, RLS & table creation for AdminNotificationLog
-- Required per .agents/AGENTS.md for all newly created tables in public schema.

create table if not exists public."AdminNotificationLog" (
  "id" text not null primary key,
  "type" text not null default 'info',
  "title" text not null,
  "body" text not null,
  "url" text,
  "tag" text,
  "bookingId" text,
  "sentCount" integer not null default 0,
  "failedCount" integer not null default 0,
  "isRead" boolean not null default false,
  "readAt" timestamp(3) without time zone,
  "createdAt" timestamp(3) without time zone not null default current_timestamp
);

create index if not exists "AdminNotificationLog_createdAt_idx" on public."AdminNotificationLog"("createdAt");
create index if not exists "AdminNotificationLog_isRead_idx" on public."AdminNotificationLog"("isRead");
create index if not exists "AdminNotificationLog_type_idx" on public."AdminNotificationLog"("type");

revoke all on table public."AdminNotificationLog" from anon;
grant select, insert, update, delete on table public."AdminNotificationLog" to authenticated;
grant select, insert, update, delete on table public."AdminNotificationLog" to service_role;

alter table public."AdminNotificationLog" enable row level security;

drop policy if exists "Authenticated users can manage AdminNotificationLog" on public."AdminNotificationLog";
create policy "Authenticated users can manage AdminNotificationLog"
  on public."AdminNotificationLog"
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Service role can manage AdminNotificationLog" on public."AdminNotificationLog";
create policy "Service role can manage AdminNotificationLog"
  on public."AdminNotificationLog"
  for all
  to service_role
  using (true)
  with check (true);

-- Engangs-backfill av de siste reelle hendelsene (markert som lest)
insert into public."AdminNotificationLog" (
  "id", "type", "title", "body", "url", "tag", "bookingId", "sentCount", "failedCount", "isRead", "readAt", "createdAt"
)
select
  'seed-bk-' || b."id",
  case when lower(b."status") = 'cancelled' then 'booking_cancelled' else 'booking_new' end,
  case
    when lower(b."status") = 'cancelled' then 'Booking kansellert: ' || trim(coalesce(b."firstName", '') || ' ' || coalesce(b."lastName", ''))
    else 'Ny booking: ' || trim(coalesce(b."firstName", '') || ' ' || coalesce(b."lastName", '')) ||
      case
        when b."paymentType" = 'terminal' then ' (Betales i arena)'
        else ' (' || round(coalesce(b."totalPrice", 0))::text || ' kr)'
      end
  end,
  coalesce(e."name", 'VR Opplevelse') || ' • ' || b."date" || ' kl. ' || b."time" || ' • ' || b."players"::text || case when b."players" = 1 then ' spiller' else ' spillere' end,
  '/admin',
  'seed-booking-' || b."id",
  b."id",
  0,
  0,
  true,
  current_timestamp,
  b."createdAt"
from public."Booking" b
left join public."Experience" e on e."id" = b."experienceId"
where coalesce(b."bookingType", '') <> 'system'
  and coalesce(b."email", '') not like '%system@sperret%'
  and coalesce(b."experienceId", '') <> 'system-slot-block'
  and lower(b."status") in ('confirmed', 'completed', 'cancelled')
  and b."createdAt" >= current_timestamp - interval '30 days'
order by b."createdAt" desc
limit 20
on conflict ("id") do nothing;

insert into public."AdminNotificationLog" (
  "id", "type", "title", "body", "url", "tag", "sentCount", "failedCount", "isRead", "readAt", "createdAt"
)
select
  'seed-inq-' || c."id",
  'inquiry',
  'Ny henvendelse: ' || c."name",
  left(regexp_replace(coalesce(nullif(concat_ws(' · ', c."eventType", c."peopleCount", c."date"), ''), c."message", 'Henvendelse mottatt'), '\s+', ' ', 'g'), 120),
  '/admin?tab=inquiries',
  'seed-inquiry-' || c."id",
  0,
  0,
  true,
  current_timestamp,
  c."createdAt"
from public."ContactInquiry" c
where c."createdAt" >= current_timestamp - interval '30 days'
order by c."createdAt" desc
limit 10
on conflict ("id") do nothing;

insert into public."AdminNotificationLog" (
  "id", "type", "title", "body", "url", "tag", "sentCount", "failedCount", "isRead", "readAt", "createdAt"
)
select
  'seed-gc-' || g."id",
  'giftcard',
  'Nytt gavekort solgt: ' || g."buyerName",
  g."targetPersons"::text || ' pers (' || round(g."initialAmount")::text || ' kr) · Kode: ' || g."code",
  '/admin?tab=giftcards&search=' || g."code",
  'seed-giftcard-' || g."id",
  0,
  0,
  true,
  current_timestamp,
  g."createdAt"
from public."GiftCard" g
where g."isPaid" = true
  and g."createdAt" >= current_timestamp - interval '30 days'
order by g."createdAt" desc
limit 10
on conflict ("id") do nothing;
