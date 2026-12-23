-- HAK-618: test builds replace each other often, so half-finished ones must not cost the Owner anything.

-- What an Owner chose for a setting or input that a test build's widget no longer has. It goes back when a later build,
-- or the published version they return to, has it again. Rows last as long as the extension's test builds.
CREATE TABLE haku_v1.extension_kept_values (
  extension_id uuid NOT NULL REFERENCES haku_v1.extensions (id) ON DELETE CASCADE,
  display_id uuid NOT NULL REFERENCES haku_v1.displays (id) ON DELETE CASCADE,
  place text NOT NULL CHECK (place IN ('published', 'draft')),
  -- The placed widget's id, with a complication's slot after a slash.
  item text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('setting', 'binding')),
  key text NOT NULL,
  value jsonb NOT NULL,
  -- The input a binding was chosen for, as an input of that name may come back asking for something else.
  input jsonb,
  PRIMARY KEY (display_id, place, item, kind, key)
);
CREATE INDEX extension_kept_values_by_extension ON haku_v1.extension_kept_values (extension_id);

-- A revision a test build made. The next switch replaces it, so an afternoon of builds doesn't push the versions the
-- Owner published out of the display's history.
ALTER TABLE haku_v1.display_revisions ADD COLUMN test_build boolean NOT NULL DEFAULT false;

-- The server can't delete revisions itself. This removes only a replaced test build's, once nothing refers to it.
CREATE FUNCTION haku_v1.drop_test_revision(target_display uuid, target_revision uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog
AS $drop$
  DELETE FROM haku_v1.display_revisions AS revision
  WHERE revision.display_id = target_display AND revision.id = target_revision AND revision.test_build
    AND NOT EXISTS (SELECT 1 FROM haku_v1.displays AS display
      WHERE display.id = revision.display_id AND display.active_revision_id = revision.id)
    AND NOT EXISTS (SELECT 1 FROM haku_v1.runtime_commands AS cmd
      WHERE (cmd.display_id, cmd.revision_id) = (revision.display_id, revision.id))
$drop$;
REVOKE ALL ON FUNCTION haku_v1.drop_test_revision(uuid, uuid) FROM PUBLIC;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON haku_v1.extension_kept_values TO %I', serving_role);
  EXECUTE format('GRANT INSERT (test_build) ON haku_v1.display_revisions TO %I', serving_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION haku_v1.drop_test_revision(uuid, uuid) TO %I', serving_role);
END
$grant$;
