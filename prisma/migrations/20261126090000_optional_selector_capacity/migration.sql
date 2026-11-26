-- A NULL capacity means "automatic": the selector takes as many candidates as needed.
ALTER TABLE "event_selectors"
  ALTER COLUMN "target_candidates" DROP DEFAULT,
  ALTER COLUMN "target_candidates" DROP NOT NULL;
