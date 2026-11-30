-- ADR-025: resources are server-wide. Shares go away, and the Owner can disable individual resources instead.
-- A non-null enablement ID means the resource is enabled. Re-enabling issues a new ID, so commands accepted before
-- a disable cannot be revived.
ALTER TABLE haku_v1.resources
  ADD COLUMN enablement_id uuid DEFAULT gen_random_uuid(),
  ADD COLUMN disabled_at timestamptz;
UPDATE haku_v1.resources SET enablement_id = gen_random_uuid() WHERE enablement_id IS NULL;

-- Queued commands were authorized by a share. They keep their authority through the resource's enablement ID.
ALTER TABLE haku_v1.runtime_commands DROP CONSTRAINT pending_command_authority, ADD COLUMN enablement_id uuid;
UPDATE haku_v1.runtime_commands AS command SET enablement_id = resource.enablement_id
FROM haku_v1.resources AS resource
WHERE resource.id = command.resource_id AND command.status IN ('accepted', 'dispatching');
UPDATE haku_v1.runtime_commands SET status = CASE status WHEN 'dispatching' THEN 'unknown' ELSE 'canceled' END
WHERE status IN ('accepted', 'dispatching') AND enablement_id IS NULL;
ALTER TABLE haku_v1.runtime_commands DROP COLUMN share_id,
  ADD CONSTRAINT pending_command_authority CHECK (
    status NOT IN ('accepted', 'dispatching') OR (enablement_id IS NOT NULL AND write_policy_id IS NOT NULL)
  );

-- Context rules (removed by HAK-105) now depend on the resource being enabled rather than shared.
DROP INDEX haku_v1.context_activations_by_share;
ALTER TABLE haku_v1.context_rule_activations DROP COLUMN share_id;

CREATE OR REPLACE FUNCTION haku_v1.invalidate_context_source() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  DELETE FROM haku_v1.context_rule_activations AS active
  USING haku_v1.context_rule_versions AS definition
  WHERE active.resource_id = NEW.id AND definition.rule_id = active.rule_id AND definition.version = active.version
    AND (NEW.retired_at IS NOT NULL OR NEW.enablement_id IS NULL OR NOT (definition.capability = ANY(NEW.capabilities)));
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION haku_v1.invalidate_context_source() FROM PUBLIC;

DROP TRIGGER disable_context_when_source_changes ON haku_v1.resources;
CREATE TRIGGER disable_context_when_source_changes
AFTER UPDATE OF capabilities, retired_at, enablement_id ON haku_v1.resources
FOR EACH ROW
WHEN (OLD.capabilities IS DISTINCT FROM NEW.capabilities OR OLD.retired_at IS DISTINCT FROM NEW.retired_at
  OR OLD.enablement_id IS DISTINCT FROM NEW.enablement_id)
EXECUTE FUNCTION haku_v1.invalidate_context_source();

DROP TABLE haku_v1.resource_shares;
CREATE INDEX resources_enabled_by_label ON haku_v1.resources (label, id) WHERE retired_at IS NULL AND enablement_id IS NOT NULL;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (enablement_id, disabled_at) ON haku_v1.resources TO %I', serving_role);
  EXECUTE format('GRANT INSERT (enablement_id) ON haku_v1.runtime_commands TO %I', serving_role);
END
$grant$;
