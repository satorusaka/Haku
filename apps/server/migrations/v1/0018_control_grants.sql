ALTER TABLE haku_v1.displays ADD CONSTRAINT display_space_identity UNIQUE (id, space_id);
ALTER TABLE haku_v1.resource_shares ADD CONSTRAINT resource_share_identity UNIQUE (space_id, resource_id, id);

CREATE TABLE haku_v1.control_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_id uuid NOT NULL,
  space_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  input_key text NOT NULL CHECK (input_key ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$'),
  resource_id uuid NOT NULL,
  share_id uuid NOT NULL,
  capability text NOT NULL CHECK (char_length(capability) BETWEEN 1 AND 100),
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
  action_contract text NOT NULL CHECK (char_length(action_contract) BETWEEN 1 AND 128),
  approved_by uuid NOT NULL REFERENCES haku_v1.accounts (id),
  approved_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY (display_id, space_id) REFERENCES haku_v1.displays (id, space_id),
  FOREIGN KEY (space_id, resource_id, share_id) REFERENCES haku_v1.resource_shares (space_id, resource_id, id) ON DELETE CASCADE,
  UNIQUE (display_id, instance_id, input_key, resource_id, capability, action)
);

CREATE INDEX control_grants_by_display ON haku_v1.control_grants (display_id, id);
CREATE INDEX control_grants_by_share ON haku_v1.control_grants (space_id, resource_id, share_id);
CREATE INDEX control_grants_by_resource ON haku_v1.control_grants (resource_id);

CREATE FUNCTION haku_v1.invalidate_resource_controls() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  DELETE FROM haku_v1.control_grants
  WHERE resource_id = NEW.id AND (NEW.retired_at IS NOT NULL OR NOT (capability = ANY(NEW.capabilities)));
  RETURN NULL;
END
$function$;

CREATE TRIGGER revoke_controls_when_resource_changes
AFTER UPDATE OF capabilities, retired_at ON haku_v1.resources
FOR EACH ROW
WHEN (OLD.capabilities IS DISTINCT FROM NEW.capabilities OR OLD.retired_at IS DISTINCT FROM NEW.retired_at)
EXECUTE FUNCTION haku_v1.invalidate_resource_controls();

REVOKE ALL ON FUNCTION haku_v1.invalidate_resource_controls() FROM PUBLIC;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT (display_id, space_id, instance_id, input_key,
    resource_id, share_id, capability, action, action_contract, approved_by) ON haku_v1.control_grants TO %I', serving_role);
END
$grant$;
