-- CSV columns become the source of truth for visible fields, and accepted
-- participants can be capped per value of one CSV column (e.g. the formation).
ALTER TABLE "events" ADD COLUMN "identity_columns" JSONB;
ALTER TABLE "events" ADD COLUMN "track_field" TEXT;
ALTER TABLE "events" ADD COLUMN "track_quotas" JSONB;
