-- HAK-522: external WebSocket adapters are retired. Extension code (ADR-041) reads a service or a device instead,
-- through a small agent on the household's network where one is needed. Any adapter connection is retired as 0096
-- retired JSON connections: its resources show as unavailable on displays, and Studio no longer lists it.
UPDATE haku_v1.resources SET retired_at = statement_timestamp()
  WHERE retired_at IS NULL AND integration_id IN (SELECT id FROM haku_v1.integrations WHERE kind = 'adapter');
UPDATE haku_v1.integrations SET enabled = false, write_policy_id = NULL, status = 'disabled', retired_at = statement_timestamp(),
    secret_envelope = NULL, settings_envelope = NULL, runtime_oauth = NULL, connection_generation = NULL, catalog_sequence = 0
  WHERE kind = 'adapter' AND retired_at IS NULL;
ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_kind;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_kind
  CHECK (kind IN ('home-assistant', 'extension') OR (kind IN ('calendar-sets', 'http-json', 'adapter') AND retired_at IS NOT NULL));
