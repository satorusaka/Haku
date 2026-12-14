-- Runtime module storage (ADR-041, HAK-211): the small key-value store a sandboxed runtime module keeps for its
-- connection, such as a day's bus stop list. Values are sealed by the server, so a database dump doesn't reveal what a
-- module cached, such as a session token. Deleted with the connection when it is retired.
CREATE TABLE haku_v1.runtime_module_store (
  integration_id uuid NOT NULL REFERENCES haku_v1.integrations (id) ON DELETE CASCADE,
  key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 128),
  envelope text NOT NULL CHECK (envelope LIKE 'v1.%' AND octet_length(envelope) <= 23000000),
  bytes integer NOT NULL CHECK (bytes BETWEEN 0 AND 16777216),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (integration_id, key)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE (envelope, bytes, updated_at), DELETE ON haku_v1.runtime_module_store TO %I', serving_role);
END
$grant$;
