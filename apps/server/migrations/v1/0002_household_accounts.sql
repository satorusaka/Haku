ALTER TABLE haku_v1.schema_identity ADD COLUMN serving_role name;
UPDATE haku_v1.schema_identity
SET serving_role = current_setting('haku_v1.serving_role')::name
WHERE singleton;
ALTER TABLE haku_v1.schema_identity ALTER COLUMN serving_role SET NOT NULL;

CREATE TABLE haku_v1.accounts (
  id uuid PRIMARY KEY,
  username text NOT NULL CHECK (char_length(username) BETWEEN 1 AND 64 AND username = btrim(username)),
  username_key text NOT NULL UNIQUE,
  password_hash text NOT NULL CHECK (char_length(password_hash) BETWEEN 1 AND 512),
  enabled boolean NOT NULL DEFAULT true,
  UNIQUE (id, enabled)
);

CREATE TABLE haku_v1.spaces (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120 AND name = btrim(name)),
  archived boolean NOT NULL DEFAULT false,
  UNIQUE (id, archived)
);

CREATE TABLE haku_v1.installation (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  owner_user_id uuid,
  default_space_id uuid,
  owner_enabled boolean GENERATED ALWAYS AS (true) STORED,
  default_space_archived boolean GENERATED ALWAYS AS (false) STORED,
  CHECK ((owner_user_id IS NULL) = (default_space_id IS NULL)),
  FOREIGN KEY (owner_user_id, owner_enabled) REFERENCES haku_v1.accounts (id, enabled),
  FOREIGN KEY (default_space_id, default_space_archived) REFERENCES haku_v1.spaces (id, archived)
);

INSERT INTO haku_v1.installation DEFAULT VALUES;

CREATE TABLE haku_v1.space_memberships (
  account_id uuid NOT NULL REFERENCES haku_v1.accounts (id),
  space_id uuid NOT NULL REFERENCES haku_v1.spaces (id),
  PRIMARY KEY (account_id, space_id)
);

CREATE INDEX space_memberships_space_idx ON haku_v1.space_memberships (space_id, account_id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT (id, enabled), INSERT (id, username, username_key, password_hash) ON haku_v1.accounts TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT (id, name) ON haku_v1.spaces TO %I', serving_role);
  EXECUTE format('GRANT SELECT, UPDATE (owner_user_id, default_space_id) ON haku_v1.installation TO %I', serving_role);
  EXECUTE format('GRANT SELECT ON haku_v1.space_memberships TO %I', serving_role);
END
$grant$;
