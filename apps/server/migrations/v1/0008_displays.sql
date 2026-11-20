CREATE TABLE haku_v1.displays (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL REFERENCES haku_v1.spaces (id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120 AND name = btrim(name)),
  active_revision_id uuid,
  last_seen_at timestamptz,
  archived boolean NOT NULL DEFAULT false,
  required_space_archive_state boolean GENERATED ALWAYS AS (CASE WHEN NOT archived THEN false END) STORED,
  CONSTRAINT active_display_requires_active_space FOREIGN KEY (space_id, required_space_archive_state)
    REFERENCES haku_v1.spaces (id, archived)
);

CREATE INDEX active_displays_space_idx ON haku_v1.displays (space_id, id) WHERE NOT archived;

CREATE TABLE haku_v1.display_drafts (
  display_id uuid PRIMARY KEY REFERENCES haku_v1.displays (id),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object')
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT (id, space_id, name), UPDATE (name, archived) ON haku_v1.displays TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT (display_id, document) ON haku_v1.display_drafts TO %I', serving_role);
END
$grant$;
