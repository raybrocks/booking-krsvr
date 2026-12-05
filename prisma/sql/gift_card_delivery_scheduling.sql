-- Add email delivery mode, recipient email, and scheduled send tracking on GiftCard
alter table public."GiftCard"
  add column if not exists "deliveryMode" text not null default 'self',
  add column if not exists "recipientEmail" text,
  add column if not exists "scheduledSendAt" timestamp(3),
  add column if not exists "recipientEmailSentAt" timestamp(3),
  add column if not exists "resendScheduledEmailId" text;

create index if not exists "GiftCard_recipientEmail_idx"
  on public."GiftCard" ("recipientEmail");
