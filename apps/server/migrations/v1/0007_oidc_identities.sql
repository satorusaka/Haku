CREATE TABLE haku_v1.oidc_identities (
  account_id uuid PRIMARY KEY REFERENCES haku_v1.accounts (id),
  issuer text NOT NULL CHECK (char_length(issuer) BETWEEN 1 AND 2048),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
  UNIQUE (issuer, subject)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.oidc_identities TO %I', serving_role);
END
$grant$;
