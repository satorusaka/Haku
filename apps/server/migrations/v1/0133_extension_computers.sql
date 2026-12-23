-- HAK-619: a developer's computer sends builds of one extension while `haku dev` runs there. It asks with a short code,
-- and holds its token from the start; the token does nothing until the Owner enters the code in Studio.
CREATE TABLE haku_v1.extension_computers (
  id uuid PRIMARY KEY,
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  -- Set while it waits for the Owner.
  code text UNIQUE CHECK (code ~ '^[2-9A-HJKMNP-Z]{6}$'),
  code_expires_at timestamptz,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  os text NOT NULL CHECK (char_length(os) BETWEEN 1 AND 60),
  address text NOT NULL CHECK (char_length(address) BETWEEN 1 AND 64),
  package_key text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  repository text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  approved_at timestamptz,
  last_used_at timestamptz,
  CHECK ((code IS NULL) = (code_expires_at IS NULL)),
  CHECK ((code IS NULL) = (approved_at IS NOT NULL)),
  CHECK ((approved_at IS NULL) = (last_used_at IS NULL))
);

-- The computer a test build came from, or null for a file the Owner chose.
ALTER TABLE haku_v1.extension_releases
  ADD COLUMN test_computer text CHECK (char_length(test_computer) BETWEEN 1 AND 120),
  ADD CONSTRAINT extension_test_computer CHECK (test_computer IS NULL OR test_file IS NOT NULL);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, DELETE, UPDATE (code, code_expires_at, approved_at, last_used_at) ON haku_v1.extension_computers TO %I', serving_role);
END
$grant$;
