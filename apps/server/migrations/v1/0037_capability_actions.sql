-- HAK-121: commands and bindings carry any capability action, not only light power.
-- A binding records its input's capability and the actions the widget's controls declare for that input.
ALTER TABLE haku_v1.display_revision_bindings
  ADD COLUMN capability text CHECK (capability IS NULL OR capability ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+\.v[1-9][0-9]*$'),
  ADD COLUMN actions text[] NOT NULL DEFAULT '{}' CHECK (cardinality(actions) <= 16);
UPDATE haku_v1.display_revision_bindings AS binding
SET capability = COALESCE(version.artifact -> 'inputs' -> binding.input_key ->> 'capability', version.artifact -> 'inputs' ->> binding.input_key)
FROM haku_v1.display_revision_widgets AS widget
JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
WHERE widget.display_id = binding.display_id AND widget.revision_id = binding.revision_id AND widget.instance_id = binding.instance_id
  AND jsonb_typeof(version.artifact -> 'inputs') = 'object';
UPDATE haku_v1.display_revision_bindings SET capability = 'light.power.v1', actions = ARRAY['setPower'] WHERE power_control;
ALTER TABLE haku_v1.display_revision_bindings DROP COLUMN power_control,
  ADD CONSTRAINT binding_actions_need_capability CHECK (cardinality(actions) = 0 OR capability IS NOT NULL);

-- A command names the capability, action and arguments it dispatches.
ALTER TABLE haku_v1.runtime_commands
  ADD COLUMN capability text, ADD COLUMN action text, ADD COLUMN args jsonb;
UPDATE haku_v1.runtime_commands
SET capability = 'light.power.v1', action = 'setPower', args = jsonb_build_object('isOn', desired_power);
ALTER TABLE haku_v1.runtime_commands
  ALTER COLUMN capability SET NOT NULL, ALTER COLUMN action SET NOT NULL, ALTER COLUMN args SET NOT NULL,
  DROP COLUMN desired_power,
  ADD CONSTRAINT command_action_shape CHECK (
    capability ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+\.v[1-9][0-9]*$'
    AND action ~ '^[a-z][A-Za-z0-9]{0,63}$'
    AND jsonb_typeof(args) = 'object'
    AND octet_length(args::text) <= 8192
  );

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (capability, action, args) ON haku_v1.runtime_commands TO %I', serving_role);
END
$grant$;
