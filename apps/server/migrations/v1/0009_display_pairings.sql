CREATE TABLE haku_v1.display_pairing_links (
  display_id uuid PRIMARY KEY REFERENCES haku_v1.displays (id),
  code_digest bytea NOT NULL UNIQUE CHECK (octet_length(code_digest) = 32),
  expires_at timestamptz NOT NULL
);

CREATE TABLE haku_v1.display_pairings (
  id uuid PRIMARY KEY,
  display_id uuid NOT NULL REFERENCES haku_v1.displays (id),
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  last_seen_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  CHECK (last_seen_at >= created_at),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);

CREATE UNIQUE INDEX one_active_pairing_per_display ON haku_v1.display_pairings (display_id) WHERE revoked_at IS NULL;
CREATE INDEX display_pairing_history_idx ON haku_v1.display_pairings (display_id, id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT, UPDATE (code_digest, expires_at) ON haku_v1.display_pairing_links TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT (id, display_id, token_digest), UPDATE (last_seen_at, revoked_at) ON haku_v1.display_pairings TO %I', serving_role);
END
$grant$;
