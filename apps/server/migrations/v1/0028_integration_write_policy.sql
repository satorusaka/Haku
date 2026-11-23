-- A non-null policy ID permits writes. Enabling after a revocation issues a new ID.
ALTER TABLE haku_v1.integrations ADD COLUMN write_policy_id uuid;

ALTER TABLE haku_v1.display_revision_bindings ADD COLUMN power_control boolean NOT NULL DEFAULT false;
UPDATE haku_v1.display_revision_bindings AS binding
SET power_control = true
FROM haku_v1.display_revision_widgets AS widget
JOIN haku_v1.widget_versions AS version ON version.id = widget.version_id
WHERE (widget.display_id, widget.revision_id, widget.instance_id) = (binding.display_id, binding.revision_id, binding.instance_id)
  AND version.artifact -> 'inputs' ->> binding.input_key = 'light.power.v1'
  AND jsonb_path_exists(version.artifact,
    '$.root.** ? (@.type == "powerControl" && @.input == $input && @.action == "setPower")',
    jsonb_build_object('input', binding.input_key));

-- Retain outcomes for idempotent retries, without deriving authority from legacy grants.
UPDATE haku_v1.runtime_commands
SET status = CASE status WHEN 'dispatching' THEN 'unknown' ELSE 'canceled' END
WHERE status IN ('accepted', 'dispatching');
ALTER TABLE haku_v1.runtime_commands DROP COLUMN grant_id,
  ADD COLUMN share_id uuid, ADD COLUMN write_policy_id uuid,
  ADD CONSTRAINT pending_command_authority CHECK (
    status NOT IN ('accepted', 'dispatching') OR (share_id IS NOT NULL AND write_policy_id IS NOT NULL)
  );

DROP TRIGGER revoke_controls_when_resource_changes ON haku_v1.resources;
DROP FUNCTION haku_v1.invalidate_resource_controls();
DROP TABLE haku_v1.control_grants;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (write_policy_id) ON haku_v1.integrations TO %I', serving_role);
  EXECUTE format('GRANT INSERT (share_id, write_policy_id) ON haku_v1.runtime_commands TO %I', serving_role);
END
$grant$;
