-- ADR-026: Smart rotate replaces Owner-defined Context rules. The server derives signals from media and calendar
-- reports in memory, so the rules, their versions, activations, events, runs, navigation intents and recorded manual
-- navigation are removed, with the triggers that kept activations in step. Each display's Smart rotate switch is a
-- display setting (smartRotate, on by default), so it needs no column.

DROP TRIGGER disable_context_when_source_changes ON haku_v1.resources;
DROP TRIGGER disable_context_when_target_changes ON haku_v1.displays;
DROP FUNCTION haku_v1.invalidate_context_source();
DROP FUNCTION haku_v1.invalidate_context_target();

-- Revision pruning no longer waits for Context navigation.
CREATE OR REPLACE FUNCTION haku_v1.prune_history() RETURNS void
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

DROP TABLE haku_v1.context_navigation_intents, haku_v1.context_manual_navigation, haku_v1.context_rule_runs,
  haku_v1.context_event_jobs, haku_v1.context_events, haku_v1.context_rule_activations,
  haku_v1.context_rules, haku_v1.context_rule_versions;

-- The rule audit actions no longer exist.
DELETE FROM haku_v1.audit_history WHERE action IN ('rule.create', 'rule.revise', 'rule.enable', 'rule.disable', 'rule.retire');
