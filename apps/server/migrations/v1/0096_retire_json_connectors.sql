-- HAK-235: HTTP JSON connectors are retired. An extension module (ADR-041) reads a JSON endpoint and does more.
-- Any JSON connection is retired as 0085 retired calendar sets: its resources show as unavailable on displays, and
-- Studio no longer lists it. The Owner adds the extension's module, or another integration, in its place.
UPDATE haku_v1.resources SET retired_at = statement_timestamp()
  WHERE retired_at IS NULL AND integration_id IN (SELECT id FROM haku_v1.integrations WHERE kind = 'http-json');
UPDATE haku_v1.integrations SET enabled = false, write_policy_id = NULL, status = 'disabled', retired_at = statement_timestamp(),
    secret_envelope = NULL, connection_generation = NULL, catalog_sequence = 0
  WHERE kind = 'http-json' AND retired_at IS NULL;
ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_kind;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_kind
  CHECK (kind IN ('home-assistant', 'external') OR (kind IN ('calendar-sets', 'http-json') AND retired_at IS NOT NULL));
-- Only JSON connections could reach a private address without a module's declared device.
ALTER TABLE haku_v1.integrations DROP COLUMN allow_private_endpoint;

-- Installed releases keep their widgets; their connector is dropped, so the stored manifest still reads.
UPDATE haku_v1.extension_releases SET manifest = manifest - 'connector' WHERE manifest ? 'connector';
ALTER TABLE haku_v1.extension_releases DROP COLUMN connector;
