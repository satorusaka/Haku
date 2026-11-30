-- HAK-122: extensions define capabilities (ADR-031). A release stores the definitions it ships, and the server
-- records each name the first time an extension installs it. A name keeps its owner and schema for good:
-- changing a schema needs a new .vN name.
ALTER TABLE haku_v1.extension_releases
  ADD COLUMN capabilities jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(capabilities) = 'array' AND jsonb_array_length(capabilities) <= 8);

CREATE TABLE haku_v1.extension_capabilities (
  name text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+\.v[1-9][0-9]*$' AND length(name) <= 128),
  extension_id uuid NOT NULL REFERENCES haku_v1.extensions (id),
  schema_digest text NOT NULL CHECK (schema_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON haku_v1.extension_capabilities TO %I', serving_role);
END
$grant$;
