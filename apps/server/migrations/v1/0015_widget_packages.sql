CREATE TABLE haku_v1.widget_definitions (
  id uuid PRIMARY KEY,
  key text NOT NULL UNIQUE CHECK (char_length(key) <= 128 AND key ~ '^[a-z0-9]+([.-][a-z0-9]+)+$'),
  active_version_id uuid,
  retired boolean NOT NULL DEFAULT false,
  CHECK (NOT retired OR active_version_id IS NULL)
);

CREATE TABLE haku_v1.widget_versions (
  definition_id uuid NOT NULL REFERENCES haku_v1.widget_definitions (id),
  id uuid NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  release text NOT NULL CHECK (char_length(release) BETWEEN 1 AND 64),
  artifact jsonb NOT NULL CHECK (
    jsonb_typeof(artifact) = 'object'
    AND artifact ? 'formatVersion' AND artifact ? 'release'
    AND artifact->'formatVersion' = '1'::jsonb
    AND artifact->>'release' = release
  ),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (definition_id, id),
  UNIQUE (definition_id, digest),
  UNIQUE (definition_id, release)
);

ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT active_version_belongs_to_definition
  FOREIGN KEY (id, active_version_id) REFERENCES haku_v1.widget_versions (definition_id, id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT (id, key), UPDATE (active_version_id) ON haku_v1.widget_definitions TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT (definition_id, id, digest, release, artifact) ON haku_v1.widget_versions TO %I', serving_role);
END
$grant$;
