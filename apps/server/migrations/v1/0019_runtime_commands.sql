ALTER TABLE haku_v1.display_pairings ADD CONSTRAINT runtime_pairing_identity UNIQUE (id, display_id);

CREATE TABLE haku_v1.runtime_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pairing_id uuid NOT NULL,
  command_id uuid NOT NULL,
  display_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  input_key text NOT NULL CHECK (input_key ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$'),
  grant_id uuid NOT NULL,
  generation uuid NOT NULL,
  resource_id uuid NOT NULL REFERENCES haku_v1.resources (id),
  desired_power boolean NOT NULL,
  status text NOT NULL DEFAULT 'accepted'
    CHECK (status IN ('accepted', 'dispatching', 'confirmed', 'different', 'failed', 'unknown', 'canceled')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp() + interval '8 seconds',
  FOREIGN KEY (pairing_id, display_id) REFERENCES haku_v1.display_pairings (id, display_id),
  FOREIGN KEY (display_id, revision_id, instance_id, input_key)
    REFERENCES haku_v1.display_revision_bindings (display_id, revision_id, instance_id, input_key),
  UNIQUE (pairing_id, command_id),
  CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX one_pending_command_per_resource ON haku_v1.runtime_commands (resource_id)
  WHERE status IN ('accepted', 'dispatching');
CREATE INDEX runtime_commands_pending ON haku_v1.runtime_commands (created_at, id)
  WHERE status IN ('accepted', 'dispatching');
CREATE INDEX runtime_commands_created ON haku_v1.runtime_commands (created_at, id);
CREATE INDEX runtime_commands_pairing_created ON haku_v1.runtime_commands (pairing_id, created_at);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, UPDATE (status), INSERT (pairing_id, command_id, display_id, revision_id,
    instance_id, input_key, grant_id, generation, resource_id, desired_power) ON haku_v1.runtime_commands TO %I', serving_role);
END
$grant$;
