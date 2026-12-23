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

-- The column's missing grant used to keep a connection on the provider it was made for. That still holds: only a move
-- between the built-in connection and the extension, or a connection with none recorded, may set another.
CREATE FUNCTION haku_v1.keep_provider_instance() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $function$
BEGIN
  RAISE EXCEPTION 'A connection stays with its provider' USING ERRCODE = 'insufficient_privilege';
END
$function$;
CREATE TRIGGER integrations_keep_provider_instance BEFORE UPDATE OF provider_instance_id ON haku_v1.integrations
  FOR EACH ROW WHEN (OLD.provider_instance_id IS NOT NULL AND NEW.provider_instance_id IS DISTINCT FROM OLD.provider_instance_id
    AND NEW.kind = OLD.kind AND NEW.extension_id IS NOT DISTINCT FROM OLD.extension_id)
  EXECUTE FUNCTION haku_v1.keep_provider_instance();
