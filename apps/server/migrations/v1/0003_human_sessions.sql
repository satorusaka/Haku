CREATE TABLE haku_v1.human_sessions (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES haku_v1.accounts (id),
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  CHECK (created_at <= last_seen_at AND last_seen_at <= expires_at)
);

CREATE INDEX human_sessions_account_idx ON haku_v1.human_sessions (account_id, created_at DESC, id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT (username, username_key, password_hash) ON haku_v1.accounts TO %I', serving_role);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (id, account_id, token_digest), UPDATE (last_seen_at) ON haku_v1.human_sessions TO %I', serving_role);
END
$grant$;
