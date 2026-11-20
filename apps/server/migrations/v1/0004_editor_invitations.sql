CREATE TABLE haku_v1.editor_invitations (
  id uuid PRIMARY KEY,
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp() + interval '24 hours'
);

CREATE INDEX editor_invitations_expiry_idx ON haku_v1.editor_invitations (expires_at);

CREATE TABLE haku_v1.editor_invitation_spaces (
  invitation_id uuid NOT NULL REFERENCES haku_v1.editor_invitations (id) ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES haku_v1.spaces (id),
  PRIMARY KEY (invitation_id, space_id)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT (id, token_digest), UPDATE (expires_at) ON haku_v1.editor_invitations TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT ON haku_v1.editor_invitation_spaces TO %I', serving_role);
  EXECUTE format('GRANT INSERT ON haku_v1.space_memberships TO %I', serving_role);
END
$grant$;
