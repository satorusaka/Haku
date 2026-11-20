ALTER TABLE haku_v1.integrations
  ADD COLUMN provider_instance_id uuid,
  ADD COLUMN configuration_version bigint NOT NULL DEFAULT 0 CHECK (configuration_version >= 0);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (provider_instance_id),
    UPDATE (name, endpoint, secret_envelope, configuration_version) ON haku_v1.integrations TO %I', serving_role);
END
$grant$;
