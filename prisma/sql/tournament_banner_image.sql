BEGIN;

ALTER TABLE public."Tournament"
  ADD COLUMN IF NOT EXISTS "bannerImage" TEXT;

COMMIT;
