ALTER TABLE "assignments" ADD COLUMN "lease_expires_at" TIMESTAMP(3), ADD COLUMN "lease_token" TEXT;
CREATE INDEX "assignments_event_selector_id_lease_expires_at_idx" ON "assignments"("event_selector_id", "lease_expires_at");
-- Return unfinished preallocations to the shared queue; retain every completed review and its history.
DELETE FROM "assignments" a WHERE NOT EXISTS (
  SELECT 1 FROM "evaluations" e WHERE e.assignment_id = a.id AND e.decision IS NOT NULL
);
