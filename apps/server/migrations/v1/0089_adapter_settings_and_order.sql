-- Extension adapter settings (ADR-016 amendment, 14 December 2026): the values an Owner enters for an external adapter
-- linked to an extension that declares adapter settings, such as a service's API key, sealed like the connection's
-- token. Cleared with it when the connection is retired. And a resource's place in pickers when its adapter sends one,
-- such as bus stops nearest first.
ALTER TABLE haku_v1.integrations
  ADD COLUMN settings_envelope text CHECK (settings_envelope LIKE 'v1.%' AND octet_length(settings_envelope) <= 21900),
  ADD CONSTRAINT integration_retired_settings CHECK (retired_at IS NULL OR settings_envelope IS NULL);
ALTER TABLE haku_v1.resources
  ADD COLUMN catalog_order integer CHECK (catalog_order BETWEEN 0 AND 1999);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (settings_envelope), UPDATE (settings_envelope) ON haku_v1.integrations TO %I', serving_role);
  EXECUTE format('GRANT INSERT (catalog_order), UPDATE (catalog_order) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
