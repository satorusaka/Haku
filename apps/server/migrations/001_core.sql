CREATE TABLE haku_owner (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  username text NOT NULL,
  password_hash text NOT NULL,
  oidc_issuer text,
  oidc_subject text,
  CHECK ((oidc_issuer IS NULL) = (oidc_subject IS NULL))
);
CREATE TABLE haku_owner_session (
  token_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE TABLE haku_display (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  draft jsonb NOT NULL,
  draft_version integer NOT NULL DEFAULT 0 CHECK (draft_version >= 0),
  active_revision_id uuid,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE haku_revision (
  display_id uuid NOT NULL REFERENCES haku_display(id),
  id uuid NOT NULL,
  document jsonb NOT NULL,
  PRIMARY KEY (display_id, id)
);
ALTER TABLE haku_display ADD CONSTRAINT haku_active_revision
  FOREIGN KEY (id, active_revision_id) REFERENCES haku_revision(display_id, id);
CREATE TABLE haku_pairing (
  display_id uuid NOT NULL REFERENCES haku_display(id),
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  revoked_at timestamptz
);
CREATE UNIQUE INDEX haku_one_active_pairing ON haku_pairing(display_id) WHERE revoked_at IS NULL;
CREATE TABLE haku_pairing_link (
  display_id uuid PRIMARY KEY REFERENCES haku_display(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE haku_control_grant (
  display_id uuid NOT NULL REFERENCES haku_display(id),
  instance_id text NOT NULL,
  resource_id text NOT NULL,
  action text NOT NULL CHECK (action = 'setPower'),
  PRIMARY KEY (display_id, instance_id, resource_id, action)
);
CREATE TABLE haku_integration (
  slot integer PRIMARY KEY DEFAULT 1 CHECK (slot = 1),
  id uuid NOT NULL UNIQUE,
  endpoint text NOT NULL,
  secret text NOT NULL
);
CREATE TABLE haku_light_resource (
  id text PRIMARY KEY,
  integration_id uuid NOT NULL REFERENCES haku_integration(id) ON DELETE CASCADE,
  entity_id text NOT NULL,
  label text NOT NULL,
  UNIQUE (integration_id, entity_id)
);
