-- Calendar sets (HA round-out, part 3): an Owner-made, server-wide list of calendars from any integration, merged by
-- the server into one calendar.events.v1 report. The sets are the resources of one built-in connection of kind
-- 'calendar-sets', so widgets bind them like any other resource; the connection's session merges its sources' reports.
DO $kind$
DECLARE
  existing name;
BEGIN
  SELECT conname INTO existing FROM pg_constraint
  WHERE conrelid = 'haku_v1.integrations'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE 'CHECK ((kind = ANY (ARRAY[''home-assistant''::text, ''external''::text, ''http-json''::text])))';
  IF existing IS NULL THEN
    RAISE EXCEPTION 'The integration kind check was not found.';
  END IF;
  EXECUTE format('ALTER TABLE haku_v1.integrations DROP CONSTRAINT %I', existing);
END
$kind$;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_kind
  CHECK (kind IN ('home-assistant', 'external', 'http-json', 'calendar-sets'));
-- There is one calendar-sets connection, and it never writes to devices.
CREATE UNIQUE INDEX one_calendar_sets_integration ON haku_v1.integrations (kind) WHERE kind = 'calendar-sets' AND retired_at IS NULL;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT calendar_sets_read_only CHECK (kind <> 'calendar-sets' OR write_policy_id IS NULL);

CREATE TABLE haku_v1.calendar_sets (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- A set's calendars in order; the position picks each calendar's colour on the display.
CREATE TABLE haku_v1.calendar_set_sources (
  set_id uuid NOT NULL REFERENCES haku_v1.calendar_sets (id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 7),
  resource_id uuid NOT NULL REFERENCES haku_v1.resources (id),
  PRIMARY KEY (set_id, position),
  UNIQUE (set_id, resource_id)
);
CREATE INDEX calendar_set_source_resource ON haku_v1.calendar_set_sources (resource_id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE (name), DELETE ON haku_v1.calendar_sets TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.calendar_set_sources TO %I', serving_role);
END
$grant$;
