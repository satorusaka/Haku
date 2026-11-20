CREATE TABLE haku_v1.display_revisions (
  display_id uuid NOT NULL REFERENCES haku_v1.displays (id),
  id uuid NOT NULL,
  format_version integer NOT NULL CHECK (format_version > 0),
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
  published_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (display_id, id)
);

ALTER TABLE haku_v1.displays ADD CONSTRAINT active_revision_belongs_to_display
  FOREIGN KEY (id, active_revision_id) REFERENCES haku_v1.display_revisions (display_id, id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (version, document) ON haku_v1.display_drafts TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT (display_id, id, format_version, document) ON haku_v1.display_revisions TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (active_revision_id) ON haku_v1.displays TO %I', serving_role);
END
$grant$;
