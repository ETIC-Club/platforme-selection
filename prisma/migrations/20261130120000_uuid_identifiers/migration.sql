BEGIN;

CREATE TEMP TABLE uuid_keys (table_name TEXT NOT NULL, old_id TEXT NOT NULL, new_id UUID NOT NULL DEFAULT gen_random_uuid(), PRIMARY KEY (table_name, old_id)) ON COMMIT DROP;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'users', id::text FROM users;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'events', id::text FROM events;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'event_field_visibility', id::text FROM event_field_visibility;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'candidates', id::text FROM candidates;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'event_selectors', id::text FROM event_selectors;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'assignments', id::text FROM assignments;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'evaluations', id::text FROM evaluations;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'evaluation_history', id::text FROM evaluation_history;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'logs', id::text FROM logs;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'exports', id::text FROM exports;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'event_comments', id::text FROM event_comments;

INSERT INTO uuid_keys (table_name, old_id) SELECT 'import_batches', id::text FROM import_batches;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', created_by::text FROM events WHERE created_by IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'events', event_id::text FROM event_field_visibility WHERE event_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'events', event_id::text FROM candidates WHERE event_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'import_batches', import_id::text FROM candidates WHERE import_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'events', event_id::text FROM event_selectors WHERE event_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', user_id::text FROM event_selectors WHERE user_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', added_by::text FROM event_selectors WHERE added_by IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'candidates', candidate_id::text FROM assignments WHERE candidate_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'event_selectors', event_selector_id::text FROM assignments WHERE event_selector_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', assigned_by::text FROM assignments WHERE assigned_by IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'assignments', assignment_id::text FROM evaluations WHERE assignment_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'evaluations', evaluation_id::text FROM evaluation_history WHERE evaluation_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', modified_by::text FROM evaluation_history WHERE modified_by IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', user_id::text FROM logs WHERE user_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'events', event_id::text FROM exports WHERE event_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', exported_by::text FROM exports WHERE exported_by IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'events', event_id::text FROM event_comments WHERE event_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', user_id::text FROM event_comments WHERE user_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'events', event_id::text FROM import_batches WHERE event_id IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT 'users', imported_by::text FROM import_batches WHERE imported_by IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO uuid_keys (table_name, old_id) SELECT DISTINCT CASE entity_type WHEN 'User' THEN 'users' WHEN 'Event' THEN 'events' WHEN 'EventFieldVisibility' THEN 'event_field_visibility' WHEN 'Candidate' THEN 'candidates' WHEN 'EventSelector' THEN 'event_selectors' WHEN 'Assignment' THEN 'assignments' WHEN 'Evaluation' THEN 'evaluations' WHEN 'EvaluationHistory' THEN 'evaluation_history' WHEN 'Log' THEN 'logs' WHEN 'Export' THEN 'exports' WHEN 'EventComment' THEN 'event_comments' WHEN 'ImportBatch' THEN 'import_batches' ELSE 'entity:' || COALESCE(entity_type, 'unknown') END, entity_id::text FROM logs WHERE entity_id IS NOT NULL ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.uuid_key(tbl TEXT, old TEXT) RETURNS UUID LANGUAGE plpgsql STABLE STRICT AS $$
DECLARE result UUID;
BEGIN
 SELECT new_id INTO result FROM uuid_keys WHERE table_name = tbl AND old_id = old;
 IF result IS NULL THEN RAISE EXCEPTION 'Missing UUID mapping for %.%', tbl, old; END IF;
 RETURN result;
END $$;

CREATE TEMP TABLE uuid_foreign_keys ON COMMIT DROP AS
SELECT conrelid::regclass AS tbl, conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace;
DO $$ DECLARE fk RECORD; BEGIN
 FOR fk IN SELECT * FROM uuid_foreign_keys LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.tbl, fk.conname); END LOOP;
END $$;

ALTER TABLE logs ALTER COLUMN entity_id TYPE UUID USING pg_temp.uuid_key(CASE entity_type WHEN 'User' THEN 'users' WHEN 'Event' THEN 'events' WHEN 'EventFieldVisibility' THEN 'event_field_visibility' WHEN 'Candidate' THEN 'candidates' WHEN 'EventSelector' THEN 'event_selectors' WHEN 'Assignment' THEN 'assignments' WHEN 'Evaluation' THEN 'evaluations' WHEN 'EvaluationHistory' THEN 'evaluation_history' WHEN 'Log' THEN 'logs' WHEN 'Export' THEN 'exports' WHEN 'EventComment' THEN 'event_comments' WHEN 'ImportBatch' THEN 'import_batches' ELSE 'entity:' || COALESCE(entity_type, 'unknown') END, entity_id::text);

ALTER TABLE users ALTER COLUMN id DROP DEFAULT;

ALTER TABLE users ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('users', id::text);

ALTER TABLE events ALTER COLUMN id DROP DEFAULT;

ALTER TABLE events ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('events', id::text);

ALTER TABLE events ALTER COLUMN created_by TYPE UUID USING pg_temp.uuid_key('users', created_by::text);

ALTER TABLE event_field_visibility ALTER COLUMN id DROP DEFAULT;

ALTER TABLE event_field_visibility ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('event_field_visibility', id::text);

ALTER TABLE event_field_visibility ALTER COLUMN event_id TYPE UUID USING pg_temp.uuid_key('events', event_id::text);

ALTER TABLE candidates ALTER COLUMN id DROP DEFAULT;

ALTER TABLE candidates ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('candidates', id::text);

ALTER TABLE candidates ALTER COLUMN event_id TYPE UUID USING pg_temp.uuid_key('events', event_id::text);

ALTER TABLE candidates ALTER COLUMN import_id TYPE UUID USING pg_temp.uuid_key('import_batches', import_id::text);

ALTER TABLE event_selectors ALTER COLUMN id DROP DEFAULT;

ALTER TABLE event_selectors ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('event_selectors', id::text);

ALTER TABLE event_selectors ALTER COLUMN event_id TYPE UUID USING pg_temp.uuid_key('events', event_id::text);

ALTER TABLE event_selectors ALTER COLUMN user_id TYPE UUID USING pg_temp.uuid_key('users', user_id::text);

ALTER TABLE event_selectors ALTER COLUMN added_by TYPE UUID USING pg_temp.uuid_key('users', added_by::text);

ALTER TABLE assignments ALTER COLUMN id DROP DEFAULT;

ALTER TABLE assignments ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('assignments', id::text);

ALTER TABLE assignments ALTER COLUMN candidate_id TYPE UUID USING pg_temp.uuid_key('candidates', candidate_id::text);

ALTER TABLE assignments ALTER COLUMN event_selector_id TYPE UUID USING pg_temp.uuid_key('event_selectors', event_selector_id::text);

ALTER TABLE assignments ALTER COLUMN assigned_by TYPE UUID USING pg_temp.uuid_key('users', assigned_by::text);

ALTER TABLE evaluations ALTER COLUMN id DROP DEFAULT;

ALTER TABLE evaluations ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('evaluations', id::text);

ALTER TABLE evaluations ALTER COLUMN assignment_id TYPE UUID USING pg_temp.uuid_key('assignments', assignment_id::text);

ALTER TABLE evaluation_history ALTER COLUMN id DROP DEFAULT;

ALTER TABLE evaluation_history ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('evaluation_history', id::text);

ALTER TABLE evaluation_history ALTER COLUMN evaluation_id TYPE UUID USING pg_temp.uuid_key('evaluations', evaluation_id::text);

ALTER TABLE evaluation_history ALTER COLUMN modified_by TYPE UUID USING pg_temp.uuid_key('users', modified_by::text);

ALTER TABLE logs ALTER COLUMN id DROP DEFAULT;

ALTER TABLE logs ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('logs', id::text);

ALTER TABLE logs ALTER COLUMN user_id TYPE UUID USING pg_temp.uuid_key('users', user_id::text);

ALTER TABLE exports ALTER COLUMN id DROP DEFAULT;

ALTER TABLE exports ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('exports', id::text);

ALTER TABLE exports ALTER COLUMN event_id TYPE UUID USING pg_temp.uuid_key('events', event_id::text);

ALTER TABLE exports ALTER COLUMN exported_by TYPE UUID USING pg_temp.uuid_key('users', exported_by::text);

ALTER TABLE event_comments ALTER COLUMN id DROP DEFAULT;

ALTER TABLE event_comments ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('event_comments', id::text);

ALTER TABLE event_comments ALTER COLUMN event_id TYPE UUID USING pg_temp.uuid_key('events', event_id::text);

ALTER TABLE event_comments ALTER COLUMN user_id TYPE UUID USING pg_temp.uuid_key('users', user_id::text);

ALTER TABLE import_batches ALTER COLUMN id DROP DEFAULT;

ALTER TABLE import_batches ALTER COLUMN id TYPE UUID USING pg_temp.uuid_key('import_batches', id::text);

ALTER TABLE import_batches ALTER COLUMN event_id TYPE UUID USING pg_temp.uuid_key('events', event_id::text);

ALTER TABLE import_batches ALTER COLUMN imported_by TYPE UUID USING pg_temp.uuid_key('users', imported_by::text);

DO $$ DECLARE fk RECORD; BEGIN
 FOR fk IN SELECT * FROM uuid_foreign_keys LOOP EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', fk.tbl, fk.conname, fk.definition); END LOOP;
END $$;

CREATE FUNCTION pg_temp.uuid_details(value JSONB) RETURNS JSONB LANGUAGE plpgsql STABLE AS $$
DECLARE k TEXT; v JSONB; tbl TEXT; replacement UUID; result JSONB;
BEGIN
 IF jsonb_typeof(value) = 'object' THEN
  result := '{}'::jsonb;
  FOR k, v IN SELECT * FROM jsonb_each(value) LOOP
   tbl := CASE k WHEN 'eventId' THEN 'events' WHEN 'userId' THEN 'users' WHEN 'candidateId' THEN 'candidates' WHEN 'eventSelectorId' THEN 'event_selectors' WHEN 'assignmentId' THEN 'assignments' WHEN 'evaluationId' THEN 'evaluations' WHEN 'createdBy' THEN 'users' WHEN 'addedBy' THEN 'users' WHEN 'assignedBy' THEN 'users' WHEN 'modifiedBy' THEN 'users' WHEN 'exportedBy' THEN 'users' WHEN 'importedBy' THEN 'users' WHEN 'importId' THEN 'import_batches' WHEN 'selectorId' THEN 'event_selectors' WHEN 'exportId' THEN 'exports' ELSE NULL END; replacement := NULL;
   IF tbl IS NOT NULL AND jsonb_typeof(v) IN ('number', 'string') THEN
    SELECT new_id INTO replacement FROM uuid_keys WHERE table_name = tbl AND old_id = v #>> '{}';
   END IF;
   result := result || jsonb_build_object(k, CASE WHEN replacement IS NOT NULL THEN to_jsonb(replacement) ELSE pg_temp.uuid_details(v) END);
  END LOOP;
  RETURN result;
 ELSIF jsonb_typeof(value) = 'array' THEN
  SELECT COALESCE(jsonb_agg(pg_temp.uuid_details(item) ORDER BY ordinal), '[]'::jsonb) INTO result FROM jsonb_array_elements(value) WITH ORDINALITY AS a(item, ordinal);
  RETURN result;
 END IF;
 RETURN value;
END $$;
UPDATE logs SET details = pg_temp.uuid_details(details) WHERE details IS NOT NULL;

COMMIT;
