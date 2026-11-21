CREATE TABLE haku_v1.context_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES haku_v1.integrations (id),
  provider_instance_id uuid NOT NULL,
  provider_event_id uuid NOT NULL,
  generation uuid NOT NULL,
  resource_id uuid NOT NULL REFERENCES haku_v1.resources (id),
  capability text NOT NULL CHECK (capability IN ('light.power.v1', 'sensor.number.v1')),
  event_name text NOT NULL CHECK (event_name = 'changed'),
  value jsonb NOT NULL CHECK (jsonb_typeof(value) = 'object' AND octet_length(value::text) <= 512),
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp() + interval '10 seconds',
  finished_at timestamptz,
  UNIQUE (integration_id, provider_instance_id, provider_event_id),
  CHECK (expires_at > received_at)
);

CREATE TABLE haku_v1.context_event_jobs (
  event_id uuid NOT NULL REFERENCES haku_v1.context_events (id) ON DELETE CASCADE,
  activation_id uuid NOT NULL,
  rule_id uuid NOT NULL,
  rule_version integer NOT NULL,
  display_id uuid NOT NULL REFERENCES haku_v1.displays (id),
  PRIMARY KEY (event_id, rule_id),
  FOREIGN KEY (rule_id, rule_version) REFERENCES haku_v1.context_rule_versions (rule_id, version)
);

CREATE INDEX context_events_received ON haku_v1.context_events (received_at, id);
CREATE INDEX context_events_pending ON haku_v1.context_events (expires_at, id) WHERE finished_at IS NULL;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT (integration_id, provider_instance_id, provider_event_id, generation,
    resource_id, capability, event_name, value, occurred_at) ON haku_v1.context_events TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT ON haku_v1.context_event_jobs TO %I', serving_role);
END
$grant$;
