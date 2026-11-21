CREATE TABLE haku_v1.audit_history (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT statement_timestamp(),
  actor_type text NOT NULL CHECK (actor_type IN ('owner', 'editor', 'pairing', 'rule', 'integration', 'system')),
  actor_id uuid,
  action text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.-]{0,119}$'),
  target_ids uuid[] NOT NULL CHECK (cardinality(target_ids) <= 32),
  result text NOT NULL CHECK (result ~ '^[a-z][a-z0-9_.-]{0,99}$'),
  request_id uuid NOT NULL
);

CREATE INDEX audit_history_by_time ON haku_v1.audit_history (at, sequence);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT (actor_type, actor_id, action, target_ids, result, request_id)
    ON haku_v1.audit_history TO %I', serving_role);
END
$grant$;
