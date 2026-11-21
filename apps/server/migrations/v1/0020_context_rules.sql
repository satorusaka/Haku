CREATE TABLE haku_v1.context_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_id uuid NOT NULL,
  space_id uuid NOT NULL,
  current_version integer NOT NULL DEFAULT 1 CHECK (current_version > 0),
  retired boolean NOT NULL DEFAULT false,
  FOREIGN KEY (display_id, space_id) REFERENCES haku_v1.displays (id, space_id),
  UNIQUE (id, display_id, space_id),
  UNIQUE (id, current_version)
);

CREATE TABLE haku_v1.context_rule_versions (
  rule_id uuid NOT NULL REFERENCES haku_v1.context_rules (id),
  version integer NOT NULL CHECK (version > 0),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  resource_id uuid NOT NULL REFERENCES haku_v1.resources (id),
  capability text NOT NULL CHECK (capability IN ('light.power.v1', 'sensor.number.v1')),
  event_name text NOT NULL CHECK (event_name = 'changed'),
  predicate jsonb CHECK (predicate IS NULL OR jsonb_typeof(predicate) = 'object'),
  target_page_id uuid NOT NULL,
  priority integer NOT NULL CHECK (priority BETWEEN 0 AND 100),
  hold_seconds integer NOT NULL CHECK (hold_seconds BETWEEN 1 AND 300),
  PRIMARY KEY (rule_id, version),
  UNIQUE (rule_id, version, resource_id)
);

ALTER TABLE haku_v1.context_rules ADD CONSTRAINT context_current_version
  FOREIGN KEY (id, current_version) REFERENCES haku_v1.context_rule_versions (rule_id, version)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE haku_v1.context_rule_activations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL UNIQUE,
  version integer NOT NULL,
  display_id uuid NOT NULL,
  space_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  share_id uuid NOT NULL,
  FOREIGN KEY (rule_id, display_id, space_id) REFERENCES haku_v1.context_rules (id, display_id, space_id),
  FOREIGN KEY (rule_id, version) REFERENCES haku_v1.context_rules (id, current_version),
  FOREIGN KEY (rule_id, version, resource_id) REFERENCES haku_v1.context_rule_versions (rule_id, version, resource_id),
  FOREIGN KEY (space_id, resource_id, share_id) REFERENCES haku_v1.resource_shares (space_id, resource_id, id) ON DELETE CASCADE
);

CREATE INDEX context_rules_by_display ON haku_v1.context_rules (display_id, id) WHERE NOT retired;
CREATE INDEX context_activations_by_display ON haku_v1.context_rule_activations (display_id);
CREATE INDEX context_activations_by_source ON haku_v1.context_rule_activations (resource_id);
CREATE INDEX context_activations_by_share ON haku_v1.context_rule_activations (space_id, resource_id, share_id);

CREATE FUNCTION haku_v1.invalidate_context_source() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  DELETE FROM haku_v1.context_rule_activations AS active
  USING haku_v1.context_rule_versions AS definition
  WHERE active.resource_id = NEW.id AND definition.rule_id = active.rule_id AND definition.version = active.version
    AND (NEW.retired_at IS NOT NULL OR NOT (definition.capability = ANY(NEW.capabilities)));
  RETURN NULL;
END
$function$;

CREATE TRIGGER disable_context_when_source_changes
AFTER UPDATE OF capabilities, retired_at ON haku_v1.resources
FOR EACH ROW
WHEN (OLD.capabilities IS DISTINCT FROM NEW.capabilities OR OLD.retired_at IS DISTINCT FROM NEW.retired_at)
EXECUTE FUNCTION haku_v1.invalidate_context_source();

CREATE FUNCTION haku_v1.invalidate_context_target() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  DELETE FROM haku_v1.context_rule_activations AS active
  USING haku_v1.context_rule_versions AS definition
  WHERE active.display_id = NEW.id AND definition.rule_id = active.rule_id AND definition.version = active.version
    AND (NEW.archived OR NOT EXISTS (
      SELECT 1 FROM haku_v1.display_revisions AS revision,
        jsonb_array_elements(revision.document -> 'pages') AS page
      WHERE revision.display_id = NEW.id AND revision.id = NEW.active_revision_id
        AND page ->> 'id' = definition.target_page_id::text
    ));
  RETURN NULL;
END
$function$;

CREATE TRIGGER disable_context_when_target_changes
AFTER UPDATE OF active_revision_id, archived ON haku_v1.displays
FOR EACH ROW
WHEN (OLD.active_revision_id IS DISTINCT FROM NEW.active_revision_id OR OLD.archived IS DISTINCT FROM NEW.archived)
EXECUTE FUNCTION haku_v1.invalidate_context_target();

REVOKE ALL ON FUNCTION haku_v1.invalidate_context_source(), haku_v1.invalidate_context_target() FROM PUBLIC;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT (display_id, space_id), UPDATE (current_version, retired) ON haku_v1.context_rules TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT ON haku_v1.context_rule_versions TO %I', serving_role);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (rule_id, version, display_id, space_id, resource_id, share_id)
    ON haku_v1.context_rule_activations TO %I', serving_role);
END
$grant$;
