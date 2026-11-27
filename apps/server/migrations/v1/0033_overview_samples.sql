-- Five-minute samples of fleet health for the Owner Overview. Kept for 30 days (about 8,600 rows).
CREATE TABLE haku_v1.overview_samples (
  at timestamptz PRIMARY KEY DEFAULT statement_timestamp(),
  displays_total integer NOT NULL CHECK (displays_total >= 0),
  displays_online integer NOT NULL CHECK (displays_online BETWEEN 0 AND displays_total),
  integrations_total integer NOT NULL CHECK (integrations_total >= 0),
  integrations_ready integer NOT NULL CHECK (integrations_ready BETWEEN 0 AND integrations_total),
  resources_ready integer NOT NULL CHECK (resources_ready >= 0),
  resources_stale integer NOT NULL CHECK (resources_stale >= 0),
  resources_unavailable integer NOT NULL CHECK (resources_unavailable >= 0)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.overview_samples TO %I', serving_role);
END
$grant$;
