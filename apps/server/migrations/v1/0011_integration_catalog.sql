CREATE TABLE haku_v1.integrations (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  kind text NOT NULL CHECK (kind IN ('home-assistant', 'external')),
  endpoint text NOT NULL CHECK (char_length(endpoint) BETWEEN 1 AND 2048),
  secret_envelope text NOT NULL CHECK (secret_envelope LIKE 'v1.%' AND octet_length(secret_envelope) <= 21900),
  enabled boolean NOT NULL DEFAULT true,
  connection_generation uuid,
  catalog_sequence bigint NOT NULL DEFAULT 0 CHECK (catalog_sequence BETWEEN 0 AND 9007199254740991),
  CHECK (catalog_sequence = 0 OR connection_generation IS NOT NULL)
);

CREATE TABLE haku_v1.resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES haku_v1.integrations (id),
  external_key text NOT NULL CHECK (octet_length(external_key) BETWEEN 1 AND 128),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  capabilities text[] NOT NULL CHECK (cardinality(capabilities) BETWEEN 1 AND 16),
  retired_at timestamptz
);

CREATE UNIQUE INDEX resource_live_provider_key ON haku_v1.resources (integration_id, external_key)
  WHERE retired_at IS NULL;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT (id, name, kind, endpoint, secret_envelope),
    UPDATE (connection_generation, catalog_sequence) ON haku_v1.integrations TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT (integration_id, external_key, label, capabilities),
    UPDATE (label, capabilities, retired_at) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
