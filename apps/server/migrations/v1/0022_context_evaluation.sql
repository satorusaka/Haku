CREATE TABLE haku_v1.context_rule_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  rule_id uuid NOT NULL,
  rule_version integer NOT NULL,
  at timestamptz NOT NULL DEFAULT statement_timestamp(),
  outcome text NOT NULL CHECK (outcome IN ('applied', 'skipped', 'expired', 'superseded', 'failed')),
  reason text CHECK (char_length(reason) BETWEEN 1 AND 120),
  FOREIGN KEY (rule_id, rule_version) REFERENCES haku_v1.context_rule_versions (rule_id, version),
  UNIQUE (event_id, rule_id)
);

CREATE INDEX context_runs_by_rule ON haku_v1.context_rule_runs (rule_id, at DESC, id DESC);
CREATE INDEX context_runs_by_age ON haku_v1.context_rule_runs (at, id);

ALTER TABLE haku_v1.context_rule_activations ADD CONSTRAINT context_activation_display UNIQUE (id, display_id);

CREATE TABLE haku_v1.context_navigation_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_id uuid NOT NULL UNIQUE,
  activation_id uuid NOT NULL,
  event_id uuid NOT NULL REFERENCES haku_v1.context_events (id) ON DELETE CASCADE,
  revision_id uuid NOT NULL,
  page_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (activation_id, display_id) REFERENCES haku_v1.context_rule_activations (id, display_id) ON DELETE CASCADE,
  FOREIGN KEY (display_id, revision_id) REFERENCES haku_v1.display_revisions (display_id, id)
);

CREATE INDEX context_intents_by_expiry ON haku_v1.context_navigation_intents (expires_at);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (finished_at) ON haku_v1.context_events TO %I', serving_role);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (event_id, rule_id, rule_version, outcome, reason) ON haku_v1.context_rule_runs TO %I', serving_role);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (display_id, activation_id, event_id, revision_id, page_id, expires_at)
    ON haku_v1.context_navigation_intents TO %I', serving_role);
END
$grant$;
