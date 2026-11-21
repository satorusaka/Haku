ALTER TABLE haku_v1.widget_definitions ADD COLUMN previous_version_id uuid;
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT previous_version_belongs_to_definition
  FOREIGN KEY (id, previous_version_id) REFERENCES haku_v1.widget_versions (definition_id, id);

CREATE TABLE haku_v1.widget_version_releases (
  definition_id uuid NOT NULL REFERENCES haku_v1.widget_definitions (id),
  release text NOT NULL CHECK (char_length(release) BETWEEN 1 AND 64),
  PRIMARY KEY (definition_id, release)
);

INSERT INTO haku_v1.widget_version_releases (definition_id, release)
  SELECT definition_id, release FROM haku_v1.widget_versions;

ALTER TABLE haku_v1.display_revision_widgets DROP CONSTRAINT display_revision_widgets_display_id_revision_id_fkey;
ALTER TABLE haku_v1.display_revision_widgets ADD CONSTRAINT revision_widgets_revision_fk
  FOREIGN KEY (display_id, revision_id) REFERENCES haku_v1.display_revisions (display_id, id) ON DELETE CASCADE;
DO $binding$
DECLARE
  existing name;
BEGIN
  SELECT conname INTO STRICT existing FROM pg_constraint
    WHERE contype = 'f'
      AND conrelid = 'haku_v1.display_revision_bindings'::regclass
      AND confrelid = 'haku_v1.display_revision_widgets'::regclass;
  EXECUTE format('ALTER TABLE haku_v1.display_revision_bindings DROP CONSTRAINT %I', existing);
END
$binding$;
ALTER TABLE haku_v1.display_revision_bindings ADD CONSTRAINT revision_bindings_widget_fk
  FOREIGN KEY (display_id, revision_id, instance_id)
    REFERENCES haku_v1.display_revision_widgets (display_id, revision_id, instance_id) ON DELETE CASCADE;

CREATE INDEX display_revisions_by_age ON haku_v1.display_revisions (display_id, published_at DESC, id DESC);
CREATE INDEX revision_widgets_by_version ON haku_v1.display_revision_widgets (definition_id, version_id);
CREATE INDEX runtime_commands_by_revision ON haku_v1.runtime_commands (display_id, revision_id);
CREATE INDEX widget_versions_by_age ON haku_v1.widget_versions (definition_id, created_at DESC, id DESC);
CREATE INDEX human_sessions_by_expiry ON haku_v1.human_sessions (expires_at, id);
CREATE INDEX human_sessions_by_activity ON haku_v1.human_sessions (last_seen_at, id);

CREATE FUNCTION haku_v1.prune_history() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog
AS $prune$
BEGIN
  WITH expired AS (
    SELECT id FROM haku_v1.human_sessions
    WHERE expires_at <= statement_timestamp() OR last_seen_at <= statement_timestamp() - interval '12 hours'
    ORDER BY expires_at, id LIMIT 100 FOR UPDATE SKIP LOCKED
  )
  DELETE FROM haku_v1.human_sessions AS session USING expired WHERE session.id = expired.id;

  WITH ranked AS (
    SELECT display_id, id, row_number() OVER (PARTITION BY display_id ORDER BY published_at DESC, id DESC) AS position
    FROM haku_v1.display_revisions
  ), obsolete AS (
    SELECT revision.display_id, revision.id
    FROM ranked
    JOIN haku_v1.display_revisions AS revision USING (display_id, id)
    JOIN haku_v1.displays AS display ON display.id = revision.display_id
    WHERE ranked.position > 20
      AND (ranked.position > 200 OR revision.published_at < statement_timestamp() - interval '30 days')
      AND display.active_revision_id IS DISTINCT FROM revision.id
      AND NOT EXISTS (SELECT 1 FROM haku_v1.runtime_commands AS cmd
        WHERE (cmd.display_id, cmd.revision_id) = (revision.display_id, revision.id))
      AND NOT EXISTS (SELECT 1 FROM haku_v1.context_navigation_intents AS intent
        WHERE (intent.display_id, intent.revision_id) = (revision.display_id, revision.id))
      AND NOT EXISTS (SELECT 1 FROM haku_v1.context_manual_navigation AS nav
        WHERE (nav.display_id, nav.revision_id) = (revision.display_id, revision.id))
    ORDER BY revision.published_at, revision.display_id, revision.id LIMIT 50 FOR UPDATE OF revision SKIP LOCKED
  )
  DELETE FROM haku_v1.display_revisions AS revision USING obsolete
    WHERE (revision.display_id, revision.id) = (obsolete.display_id, obsolete.id);

  WITH ranked AS (
    SELECT definition_id, id, row_number() OVER (PARTITION BY definition_id ORDER BY created_at DESC, id DESC) AS position
    FROM haku_v1.widget_versions
  ), obsolete AS (
    SELECT version.definition_id, version.id
    FROM ranked
    JOIN haku_v1.widget_versions AS version USING (definition_id, id)
    JOIN haku_v1.widget_definitions AS definition ON definition.id = version.definition_id
    WHERE ranked.position > 10
      AND (ranked.position > 128 OR version.created_at < statement_timestamp() - interval '90 days')
      AND definition.active_version_id IS DISTINCT FROM version.id
      AND definition.previous_version_id IS DISTINCT FROM version.id
      AND NOT EXISTS (SELECT 1 FROM haku_v1.display_revision_widgets AS widget
        WHERE (widget.definition_id, widget.version_id) = (version.definition_id, version.id))
    ORDER BY definition.id, version.created_at, version.id LIMIT 50 FOR UPDATE OF definition SKIP LOCKED
  )
  DELETE FROM haku_v1.widget_versions AS version USING obsolete
    WHERE (version.definition_id, version.id) = (obsolete.definition_id, obsolete.id);
END
$prune$;

REVOKE ALL ON FUNCTION haku_v1.prune_history() FROM PUBLIC;
DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT EXECUTE ON FUNCTION haku_v1.prune_history() TO %I', serving_role);
  EXECUTE format('GRANT INSERT, SELECT ON haku_v1.widget_version_releases TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (previous_version_id) ON haku_v1.widget_definitions TO %I', serving_role);
END
$grant$;
