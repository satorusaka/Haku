-- HAK-513: before an update switches an extension's code, Haku copies each of its connections' module stores, so a
-- rollback brings back the data the older code wrote. One snapshot per connection, kept until the next update. The
-- envelopes are copied as sealed (they are bound to the connection and entry key, not to the version).
CREATE TABLE haku_v1.runtime_module_store_snapshots (
  integration_id uuid NOT NULL REFERENCES haku_v1.integrations (id) ON DELETE CASCADE,
  from_version text NOT NULL,
  key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 128),
  envelope text NOT NULL CHECK (envelope LIKE 'v1.%' AND octet_length(envelope) <= 23000000),
  bytes integer NOT NULL CHECK (bytes BETWEEN 0 AND 16777216),
  taken_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (integration_id, key)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.runtime_module_store_snapshots TO %I', serving_role);
END
$grant$;
