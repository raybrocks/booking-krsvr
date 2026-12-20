BEGIN;

ALTER TABLE public."TournamentRegistration"
  ADD COLUMN IF NOT EXISTS "playerBirthYears" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

COMMIT;
