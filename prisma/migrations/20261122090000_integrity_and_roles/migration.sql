-- IF NOT EXISTS also supports development databases previously synchronized with db push.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "selector_type" "SelectorType";
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "event_selectors" ADD COLUMN IF NOT EXISTS "target_candidates" INTEGER NOT NULL DEFAULT 20;
UPDATE "event_selectors" SET "target_candidates" = 20 WHERE "target_candidates" IS NULL;
ALTER TABLE "event_selectors" ALTER COLUMN "target_candidates" SET NOT NULL;
DO $$ BEGIN
 IF EXISTS (SELECT lower(trim(email)) FROM users GROUP BY lower(trim(email)) HAVING count(*) > 1) THEN
  RAISE EXCEPTION 'Resolve duplicate user emails before applying this migration; no accounts were merged or deleted.';
 END IF;
 IF EXISTS (SELECT event_id, lower(trim(email)) FROM candidates WHERE email IS NOT NULL GROUP BY event_id, lower(trim(email)) HAVING count(*) > 1) THEN
  RAISE EXCEPTION 'Resolve duplicate candidate emails before applying this migration; no candidates were deleted.';
 END IF;
END $$;
UPDATE users SET email = lower(trim(email));
UPDATE candidates SET email = lower(trim(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX "users_email_normalized_key" ON "users" (lower(email));
CREATE UNIQUE INDEX "candidates_event_id_email_key" ON "candidates" (event_id, email);
CREATE UNIQUE INDEX "candidates_event_email_normalized_key" ON "candidates" (event_id, lower(email));
ALTER TABLE event_selectors ADD CONSTRAINT target_candidates_positive CHECK (target_candidates > 0);
