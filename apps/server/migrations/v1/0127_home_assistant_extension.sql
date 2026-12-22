-- HAK-573: the server moves a Home Assistant connection to the bundled extension that replaces the built-in one, and
-- back, in place: its resources, widgets, settings and controls stay as they are.
DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (kind, extension_id, provider_instance_id) ON haku_v1.integrations TO %I', serving_role);
  EXECUTE format('GRANT DELETE ON haku_v1.integration_grants TO %I', serving_role);
END
$grant$;
